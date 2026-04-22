"""
Unified async data ingestion layer.

Normalizes three heterogeneous data sources into a common OHLCV dict:
  • Stocks    — yfinance (sync, run in executor)
  • Crypto    — ccxt async (Binance default, zero-key for public endpoints)
  • Polymarket — Gamma Markets API + CLOB (httpx async)

Polymarket prices are probabilities ∈ [0,1] → scaled to [0,100] so the
pattern engine processes prediction contracts identically to equities.
"""

import asyncio
import logging
import time
from typing import Any

import httpx
import numpy as np
import pandas as pd
import yfinance as yf

from cache import cache
from config import get_settings

log  = logging.getLogger("quant-terminal.data")
_cfg = get_settings()

BINANCE_BASE = "https://api.binance.com/api/v3"

# ---------------------------------------------------------------------------
# Shared HTTP client (connection-pooled, long-lived)
# ---------------------------------------------------------------------------

_http: httpx.AsyncClient | None = None


def http() -> httpx.AsyncClient:
    global _http
    if _http is None or _http.is_closed:
        _http = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=5, read=15, write=5, pool=5),
            limits=httpx.Limits(max_connections=30, max_keepalive_connections=15),
            headers={"Accept": "application/json", "User-Agent": "quant-terminal/1.0"},
            http2=False,
        )
    return _http


async def close_http() -> None:
    global _http
    if _http and not _http.is_closed:
        await _http.aclose()


# ---------------------------------------------------------------------------
# No external exchange client needed — we call Binance REST directly via httpx
# ---------------------------------------------------------------------------

async def close_exchange() -> None:
    pass  # nothing to close


# ---------------------------------------------------------------------------
# OHLCV helper
# ---------------------------------------------------------------------------

def _candle(t: int | float, o, h, l, c, v) -> dict:
    return {
        "time":   int(t),
        "open":   round(float(o), 6),
        "high":   round(float(h), 6),
        "low":    round(float(l), 6),
        "close":  round(float(c), 6),
        "volume": round(float(v) if v is not None else 0.0, 4),
    }


# ---------------------------------------------------------------------------
# Timeframe maps
# ---------------------------------------------------------------------------

_YF_MAP: dict[str, tuple[str, str]] = {
    "1m":  ("5d",  "1m"),
    "5m":  ("5d",  "5m"),
    "15m": ("5d",  "15m"),
    "1h":  ("60d", "1h"),
    "4h":  ("60d", "60m"),   # yfinance has no 4h; use 1h as closest
    "1D":  ("1y",  "1d"),
}

_BINANCE_TF_MAP: dict[str, str] = {
    "1m": "1m", "5m": "5m", "15m": "15m",
    "1h": "1h", "4h": "4h", "1D":  "1d",
}

# CLOB interval param → "1d" covers last 24h at ~1min granularity,
# "max" covers ~30 days at ~10min granularity.
_POLY_CLOB_INTERVAL: dict[str, str] = {
    "1m": "1d", "5m": "1d", "15m": "1d",
    "1h": "max", "4h": "max", "1D": "max",
}
# Bucket size in seconds used to aggregate tick data into OHLCV candles.
_POLY_BUCKET: dict[str, int] = {
    "1m": 60, "5m": 300, "15m": 900,
    "1h": 3600, "4h": 14400, "1D": 86400,
}

GAMMA = "https://gamma-api.polymarket.com"
CLOB  = "https://clob.polymarket.com"


# ---------------------------------------------------------------------------
# Stocks
# ---------------------------------------------------------------------------

def _yf_download(ticker: str, period: str, interval: str) -> list[dict]:
    df = yf.download(ticker, period=period, interval=interval,
                     progress=False, auto_adjust=True, repair=True)
    if df.empty:
        return []
    df = df[["Open", "High", "Low", "Close", "Volume"]].dropna()
    result = []
    for ts, row in df.iterrows():
        result.append(_candle(
            int(pd.Timestamp(ts).timestamp()),
            row["Open"], row["High"], row["Low"], row["Close"], row["Volume"],
        ))
    return result


async def get_stock_ohlcv(ticker: str, timeframe: str = "5m") -> list[dict]:
    period, interval = _YF_MAP.get(timeframe, ("5d", "5m"))
    key = f"stock:{ticker}:{timeframe}"
    return await cache.get_or_fetch(
        key, _cfg.cache_ttl_stock,
        lambda: asyncio.get_event_loop().run_in_executor(
            None, _yf_download, ticker, period, interval
        ),
    )


# ---------------------------------------------------------------------------
# Crypto — direct Binance REST (no ccxt, avoids geo-init block)
# ---------------------------------------------------------------------------

def _bnb_symbol(symbol: str) -> str:
    """BTC/USDT → BTCUSDT"""
    return symbol.replace("/", "").replace("-", "").upper()


async def get_crypto_ohlcv(symbol: str, timeframe: str = "5m", limit: int = 300) -> list[dict]:
    tf  = _BINANCE_TF_MAP.get(timeframe, "5m")
    key = f"crypto:{symbol}:{tf}"

    async def _fetch() -> list[dict]:
        r = await http().get(
            f"{BINANCE_BASE}/klines",
            params={"symbol": _bnb_symbol(symbol), "interval": tf, "limit": limit},
        )
        r.raise_for_status()
        return [_candle(int(row[0] / 1000), row[1], row[2], row[3], row[4], row[5])
                for row in r.json()]

    return await cache.get_or_fetch(key, _cfg.cache_ttl_crypto, _fetch)


async def get_crypto_tick(symbol: str, timeframe: str = "1m") -> dict | None:
    """Latest kline candle — candle-level open/close/volume, not 24hr aggregates."""
    tf = _BINANCE_TF_MAP.get(timeframe, "1m")
    try:
        r = await http().get(
            f"{BINANCE_BASE}/klines",
            params={"symbol": _bnb_symbol(symbol), "interval": tf, "limit": 1},
        )
        r.raise_for_status()
        rows = r.json()
        if not rows:
            return None
        row = rows[0]
        return _candle(int(row[0] / 1000), float(row[1]), float(row[2]),
                       float(row[3]), float(row[4]), float(row[5]))
    except Exception as exc:
        log.debug("Tick fetch failed for %s: %s", symbol, exc)
        return None


# ---------------------------------------------------------------------------
# Polymarket
# ---------------------------------------------------------------------------

async def get_polymarket_markets(limit: int = 20) -> list[dict]:
    r = await http().get(
        f"{GAMMA}/markets",
        params={"active": "true", "closed": "false", "limit": limit,
                "order": "volume24hr", "ascending": "false"},
    )
    r.raise_for_status()
    markets = r.json()

    import json as _json

    def _parse_list(val, fallback):
        """Gamma API returns some list fields as JSON-encoded strings."""
        if val is None:
            return fallback
        if isinstance(val, list):
            return val
        if isinstance(val, str):
            try:
                parsed = _json.loads(val)
                return parsed if isinstance(parsed, list) else fallback
            except Exception:
                return fallback
        return fallback

    result = []
    for m in markets:
        tokens  = _parse_list(m.get("clobTokenIds"), [])
        prices  = _parse_list(m.get("outcomePrices"), ["0.5", "0.5"])
        try:
            yes = float(prices[0])
            no  = float(prices[1]) if len(prices) > 1 else 1.0 - yes
        except (ValueError, TypeError, IndexError):
            yes, no = 0.5, 0.5
        result.append({
            "id":        m.get("id", ""),
            "question":  m.get("question", ""),
            "slug":      m.get("slug"),
            "volume":    float(m.get("volume",    0) or 0),
            "liquidity": float(m.get("liquidity", 0) or 0),
            "yes_price": yes,
            "no_price":  no,
            "end_date":  m.get("endDate"),
            "active":    bool(m.get("active", True)),
            "token_ids": tokens,
        })
    return result


async def get_polymarket_ohlcv(token_id: str, timeframe: str = "1h") -> list[dict]:
    """
    Fetch CLOB price history and aggregate into OHLCV candles.
    Probabilities ∈ [0,1] are scaled ×100 so the pattern engine treats
    prediction markets identically to equities on a 0–100 scale.
    """
    clob_interval = _POLY_CLOB_INTERVAL.get(timeframe, "1d")
    bucket_secs   = _POLY_BUCKET.get(timeframe, 3600)
    key = f"poly:{token_id}:{timeframe}"

    async def _fetch() -> list[dict]:
        r = await http().get(
            f"{CLOB}/prices-history",
            params={"market": token_id, "interval": clob_interval},
        )
        r.raise_for_status()
        history = r.json().get("history", [])
        if not history:
            return []

        # Aggregate tick-level points into OHLCV buckets
        buckets: dict[int, dict] = {}
        for pt in history:
            price  = float(pt["p"]) * 100
            bucket = (int(pt["t"]) // bucket_secs) * bucket_secs
            if bucket not in buckets:
                buckets[bucket] = {"o": price, "h": price, "l": price, "c": price}
            else:
                b = buckets[bucket]
                b["h"] = max(b["h"], price)
                b["l"] = min(b["l"], price)
                b["c"] = price

        return [
            _candle(t, b["o"], b["h"], b["l"], b["c"], 0)
            for t, b in sorted(buckets.items())
        ]

    return await cache.get_or_fetch(key, _cfg.cache_ttl_polymarket, _fetch)


async def get_polymarket_orderbook(token_id: str) -> dict:
    r = await http().get(f"{CLOB}/book", params={"token_id": token_id})
    r.raise_for_status()
    raw = r.json()

    def _levels(side: list[dict]) -> list[dict]:
        return [
            {"price": float(lvl["price"]), "size": float(lvl["size"])}
            for lvl in (side or [])[:20]
        ]

    bids = _levels(raw.get("bids", []))
    asks = _levels(raw.get("asks", []))
    mid  = (bids[0]["price"] + asks[0]["price"]) / 2 if bids and asks else None
    sprd = (asks[0]["price"] - bids[0]["price"]) if bids and asks else None

    return {
        "token_id": token_id,
        "bids":     bids,
        "asks":     asks,
        "mid":      round(mid,  4) if mid  is not None else None,
        "spread":   round(sprd, 4) if sprd is not None else None,
    }


# ---------------------------------------------------------------------------
# Factory router
# ---------------------------------------------------------------------------

async def fetch_ohlcv(asset_type: str, symbol: str, timeframe: str = "5m") -> list[dict]:
    if asset_type == "stock":
        return await get_stock_ohlcv(symbol, timeframe)
    if asset_type == "crypto":
        return await get_crypto_ohlcv(symbol, timeframe)
    if asset_type == "polymarket":
        return await get_polymarket_ohlcv(symbol, timeframe)
    raise ValueError(f"Unknown asset_type: {asset_type!r}")


async def stream_tick(asset_type: str, symbol: str, timeframe: str = "5m") -> dict | None:
    """Single latest tick — used by the WebSocket streaming loop."""
    if asset_type == "crypto":
        return await get_crypto_tick(symbol, timeframe)
    candles = await fetch_ohlcv(asset_type, symbol, timeframe)
    return candles[-1] if candles else None
