"""
24/7 Background Market Scanner.

Every SCAN_INTERVAL seconds the scanner fetches fresh OHLCV data for each
watched symbol, runs the full pattern engine, and queues any high-confidence
signals that haven't been seen before as Alerts.

Alert deduplication: a signal is identified by the fingerprint
  "{asset_type}:{symbol}:{timeframe}:{signal_time}:{pattern}"
so re-scanning the same bar never creates duplicate alerts.

Thread-safe because everything runs inside the same asyncio event loop.
"""

import asyncio
import logging
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

log = logging.getLogger("quant-terminal.scanner")

SCAN_INTERVAL = 300   # seconds between full sweeps (5 min)
DEFAULT_MIN_CONF = 72  # minimum confidence to fire an alert


@dataclass
class Alert:
    id:         str
    detected:   float   # unix timestamp
    asset_type: str
    symbol:     str
    timeframe:  str
    signal:     dict[str, Any]

    def to_dict(self) -> dict:
        return {
            "id":         self.id,
            "detected":   self.detected,
            "asset_type": self.asset_type,
            "symbol":     self.symbol,
            "timeframe":  self.timeframe,
            "signal":     self.signal,
        }


class Scanner:
    def __init__(self) -> None:
        self._watchlist: list[dict]   = []
        self._seen:      set[str]     = set()
        self._alerts:    deque[Alert] = deque(maxlen=200)
        self._task:      asyncio.Task | None = None
        self._running    = False

    # ------------------------------------------------------------------
    # Watchlist management
    # ------------------------------------------------------------------

    def add(self, asset_type: str, symbol: str,
            timeframe: str = "5m", min_conf: float = DEFAULT_MIN_CONF) -> None:
        key = f"{asset_type}:{symbol}:{timeframe}"
        if any(w["key"] == key for w in self._watchlist):
            return
        self._watchlist.append({
            "key":        key,
            "asset_type": asset_type,
            "symbol":     symbol,
            "timeframe":  timeframe,
            "min_conf":   min_conf,
        })
        log.info("Scanner: watching %s", key)

    def remove(self, asset_type: str, symbol: str, timeframe: str = "5m") -> None:
        key = f"{asset_type}:{symbol}:{timeframe}"
        self._watchlist = [w for w in self._watchlist if w["key"] != key]
        log.info("Scanner: removed %s", key)

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    def start(
        self,
        fetch_fn:   Callable[..., Awaitable[list]],
        analyze_fn: Callable[[list], dict],
    ) -> None:
        if self._task and not self._task.done():
            return
        self._running = True
        self._task = asyncio.create_task(
            self._loop(fetch_fn, analyze_fn),
            name="market-scanner",
        )
        log.info("Scanner started (%d symbols, interval=%ds)",
                 len(self._watchlist), SCAN_INTERVAL)

    async def stop(self) -> None:
        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        log.info("Scanner stopped.")

    # ------------------------------------------------------------------
    # Scan loop
    # ------------------------------------------------------------------

    async def _loop(
        self,
        fetch_fn:   Callable[..., Awaitable[list]],
        analyze_fn: Callable[[list], dict],
    ) -> None:
        # Run once immediately on startup, then on interval
        while self._running:
            await self._sweep(fetch_fn, analyze_fn)
            await asyncio.sleep(SCAN_INTERVAL)

    async def _sweep(
        self,
        fetch_fn:   Callable[..., Awaitable[list]],
        analyze_fn: Callable[[list], dict],
    ) -> None:
        log.debug("Scanner sweep: %d symbols", len(self._watchlist))
        for watch in list(self._watchlist):
            try:
                candles = await fetch_fn(
                    watch["asset_type"], watch["symbol"], watch["timeframe"]
                )
                result  = analyze_fn(candles)

                new_count = 0
                for sig in result.get("signals", []):
                    if sig["confidence"] < watch["min_conf"]:
                        continue
                    fp = (
                        f'{watch["key"]}:{sig["time"]}:{sig["pattern"]}'
                        f':{sig["direction"]}'
                    )
                    if fp in self._seen:
                        continue
                    self._seen.add(fp)
                    alert = Alert(
                        id=str(uuid.uuid4()),
                        detected=time.time(),
                        asset_type=watch["asset_type"],
                        symbol=watch["symbol"],
                        timeframe=watch["timeframe"],
                        signal=sig,
                    )
                    self._alerts.appendleft(alert)
                    new_count += 1
                    log.info(
                        "ALERT  %-22s  %-32s  conf=%.0f%%",
                        watch["symbol"],
                        sig["pattern"],
                        sig["confidence"],
                    )

                if new_count:
                    log.info("Scanner: %s → %d new alerts", watch["key"], new_count)

            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.warning("Scanner error on %s: %s", watch["key"], exc)

    # ------------------------------------------------------------------
    # Query
    # ------------------------------------------------------------------

    def get_alerts(self, since: float = 0.0, limit: int = 50) -> list[dict]:
        """Return alerts newer than `since` (unix timestamp), newest first."""
        return [
            a.to_dict()
            for a in self._alerts
            if a.detected > since
        ][:limit]

    @property
    def status(self) -> dict:
        return {
            "running":      self._running and bool(self._task and not self._task.done()),
            "symbols":      [w["key"] for w in self._watchlist],
            "alerts_total": len(self._alerts),
            "scan_interval": SCAN_INTERVAL,
        }


# Module-level singleton
scanner = Scanner()
