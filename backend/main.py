"""
CNS Trading — FastAPI backend.

Startup lifecycle
─────────────────
  1. 24/7 scanner starts across three tiers of assets.
  2. Heartbeat task pings all WebSocket rooms every 30 s.
  3. Graceful shutdown cancels tasks and closes HTTP pool.

Watchlist tiers (all scan on 5m + 1h)
──────────────────────────────────────
  Tier 1 — Blue chips    (min_conf 75): BTC, ETH, SOL
  Tier 2 — Large alts    (min_conf 73): BNB, XRP, AVAX, LINK, MATIC
  Tier 3 — Meme / micro  (min_conf 68): DOGE, SHIB, PEPE, WIF, BONK, FLOKI, NEIRO

Routes
──────
  GET  /api/v1/health
  GET  /api/v1/analyze/{type}/{symbol}?timeframe=5m
  GET  /api/v1/ticker/{symbol}               — live bid/ask (crypto only)
  GET  /api/v1/markets/polymarket
  GET  /api/v1/orderbook/polymarket/{token}
  GET  /api/v1/alerts?since=<unix>&limit=50  — scanner alerts
  GET  /api/v1/scanner/status
  POST /api/v1/scanner/watch                 — add symbol to scanner
  DEL  /api/v1/scanner/watch                 — remove symbol
  WS   /ws/{type}/{symbol}?timeframe=5m
"""

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from cache import cache
from config import get_settings
from data_factory import (
    BINANCE_BASE,
    _bnb_symbol,
    close_exchange,
    close_http,
    fetch_ohlcv,
    get_polymarket_markets,
    get_polymarket_orderbook,
    http,
    stream_tick,
)
from engine import analyze
from scanner import scanner
from ws_manager import manager

_cfg = get_settings()
logging.basicConfig(
    level=getattr(logging, _cfg.log_level),
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
log = logging.getLogger("quant-terminal")


# ---------------------------------------------------------------------------
# Lifespan
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info("CNS Trading starting on %s:%d", _cfg.host, _cfg.effective_port)

    # ── Tiered 24/7 watchlist ──────────────────────────────────────────
    # Tier 1 — Blue chips: high-conviction signals only
    _BLUE_CHIPS = ["BTC/USDT", "ETH/USDT", "SOL/USDT"]
    for sym in _BLUE_CHIPS:
        scanner.add("crypto", sym, "5m", min_conf=75)
        scanner.add("crypto", sym, "1h", min_conf=78)

    # Tier 2 — Large-cap alts: slightly looser filter
    _LARGE_ALTS = ["BNB/USDT", "XRP/USDT", "AVAX/USDT", "LINK/USDT", "MATIC/USDT"]
    for sym in _LARGE_ALTS:
        scanner.add("crypto", sym, "5m", min_conf=73)
        scanner.add("crypto", sym, "1h", min_conf=75)

    # Tier 3 — Meme / micro-cap: volatile, lower bar to catch breakouts early
    _MEME_COINS = [
        "DOGE/USDT", "SHIB/USDT", "PEPE/USDT",
        "WIF/USDT",  "BONK/USDT", "FLOKI/USDT", "NEIRO/USDT",
    ]
    for sym in _MEME_COINS:
        scanner.add("crypto", sym, "5m", min_conf=68)
        scanner.add("crypto", sym, "1h", min_conf=70)

    scanner.start(fetch_ohlcv, analyze)

    async def _heartbeat():
        while True:
            await asyncio.sleep(30)
            await manager.ping_all()
            cache.evict_expired()

    hb = asyncio.create_task(_heartbeat(), name="heartbeat")
    yield
    hb.cancel()
    await scanner.stop()
    await close_http()
    await close_exchange()
    log.info("Shutdown complete.")


# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------

app = FastAPI(
    title="CNS Trading",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url=None,
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cfg.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Exception handlers
# ---------------------------------------------------------------------------

@app.exception_handler(ValueError)
async def value_error_handler(_, exc: ValueError):
    return JSONResponse({"error": str(exc)}, status_code=400)


@app.exception_handler(Exception)
async def generic_error_handler(_, exc: Exception):
    log.exception("Unhandled error: %s", exc)
    return JSONResponse({"error": "Internal server error"}, status_code=500)


# ---------------------------------------------------------------------------
# Market data routes
# ---------------------------------------------------------------------------

@app.get("/api/v1/health")
def health():
    return {
        "status":     "ok",
        "ws":         manager.stats,
        "cache_size": cache.size,
        "scanner":    scanner.status,
    }


@app.get("/api/v1/analyze/{asset_type}/{symbol:path}")
async def analyze_asset(
    asset_type: str,
    symbol:     str,
    timeframe:  str = Query("5m", pattern=r"^(1m|5m|15m|1h|4h|1D)$"),
):
    candles = await fetch_ohlcv(asset_type, symbol, timeframe)
    if not candles:
        raise HTTPException(404, detail=f"No data returned for {asset_type}/{symbol}")
    result = analyze(candles)
    return {"asset_type": asset_type, "symbol": symbol, "timeframe": timeframe, **result}


@app.get("/api/v1/ticker/{symbol:path}")
async def ticker(symbol: str):
    """Live bid/ask, 24-h stats from Binance public feed."""
    r = await http().get(
        f"{BINANCE_BASE}/ticker/24hr",
        params={"symbol": _bnb_symbol(symbol)},
    )
    r.raise_for_status()
    t = r.json()
    last = float(t["lastPrice"])
    bid  = float(t["bidPrice"])
    ask  = float(t["askPrice"])
    return {
        "symbol":       symbol,
        "last":         last,
        "bid":          bid,
        "ask":          ask,
        "spread":       round(ask - bid, 4),
        "spread_pct":   round((ask - bid) / max(last, 1e-9) * 100, 4),
        "change_pct":   float(t["priceChangePercent"]),
        "change_abs":   float(t["priceChange"]),
        "high_24h":     float(t["highPrice"]),
        "low_24h":      float(t["lowPrice"]),
        "volume":       float(t["volume"]),
        "quote_volume": float(t["quoteVolume"]),
        "trades_24h":   int(t["count"]),
        "open_24h":     float(t["openPrice"]),
    }


@app.get("/api/v1/markets/polymarket")
async def polymarket_markets(limit: int = Query(20, ge=1, le=100)):
    return await get_polymarket_markets(limit)


@app.get("/api/v1/orderbook/polymarket/{token_id:path}")
async def polymarket_orderbook(token_id: str):
    return await get_polymarket_orderbook(token_id)


# ---------------------------------------------------------------------------
# Scanner & Alert routes
# ---------------------------------------------------------------------------

@app.get("/api/v1/alerts")
def get_alerts(
    since: float = Query(0.0, description="Unix timestamp — return alerts newer than this"),
    limit: int   = Query(50,  ge=1, le=200),
):
    alerts = scanner.get_alerts(since=since, limit=limit)
    return {"alerts": alerts, "count": len(alerts)}


@app.get("/api/v1/scanner/status")
def scanner_status():
    return scanner.status


class WatchRequest(BaseModel):
    asset_type: str = "crypto"
    symbol:     str
    timeframe:  str = "5m"
    min_conf:   float = 72.0


@app.post("/api/v1/scanner/watch")
def watch_symbol(req: WatchRequest):
    scanner.add(req.asset_type, req.symbol, req.timeframe, req.min_conf)
    return {"status": "added", "key": f"{req.asset_type}:{req.symbol}:{req.timeframe}"}


@app.delete("/api/v1/scanner/watch")
def unwatch_symbol(asset_type: str, symbol: str, timeframe: str = "5m"):
    scanner.remove(asset_type, symbol, timeframe)
    return {"status": "removed"}


# ---------------------------------------------------------------------------
# WebSocket — real-time tick stream
# ---------------------------------------------------------------------------

@app.websocket("/ws/{asset_type}/{symbol:path}")
async def ws_stream(
    ws:         WebSocket,
    asset_type: str,
    symbol:     str,
    timeframe:  str = Query("5m"),
):
    room = manager.make_room(asset_type, symbol, timeframe)
    meta = (asset_type, symbol, timeframe)
    await manager.connect(ws, room, meta)
    manager.start_streaming(room, stream_tick)

    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await manager.disconnect(ws, room)


# ---------------------------------------------------------------------------
# SPA static file serving
# ---------------------------------------------------------------------------

_static_dir = Path(_cfg.static_dir)

if _cfg.serve_static and _static_dir.exists():
    _assets = _static_dir / "assets"
    if _assets.exists():
        app.mount("/assets", StaticFiles(directory=str(_assets)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_fallback(full_path: str):
        if full_path.startswith(("api/", "ws/")):
            return JSONResponse({"error": "Not found"}, status_code=404)
        index = _static_dir / "index.html"
        if index.exists():
            return FileResponse(str(index))
        return JSONResponse({"error": "Frontend not built"}, status_code=404)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=_cfg.host,
        port=_cfg.effective_port,
        reload=_cfg.debug,
        log_level=_cfg.log_level.lower(),
        access_log=_cfg.debug,
    )
