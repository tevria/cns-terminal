"""
WebSocket Connection Manager.

Architecture:
  - Clients subscribe to a "room" keyed by (asset_type, symbol, timeframe).
  - Each room has one background streaming Task that polls the data factory
    and broadcasts ticks to all connected clients.
  - When the last client leaves a room the task is cancelled.
  - A separate heartbeat task pings all sockets every 30 s and prunes dead ones.
"""

import asyncio
import json
import logging
from collections import defaultdict
from typing import Any, Awaitable, Callable

from fastapi import WebSocket

log = logging.getLogger("quant-terminal.ws")


class ConnectionManager:

    def __init__(self) -> None:
        # room -> set of live WebSocket connections
        self._rooms: defaultdict[str, set[WebSocket]] = defaultdict(set)
        # room -> background streaming Task
        self._tasks: dict[str, asyncio.Task] = {}
        # room -> (asset_type, symbol, timeframe)
        self._room_meta: dict[str, tuple[str, str, str]] = {}

    # ------------------------------------------------------------------
    # Room ID helpers
    # ------------------------------------------------------------------

    @staticmethod
    def make_room(asset_type: str, symbol: str, timeframe: str) -> str:
        return f"{asset_type}||{symbol}||{timeframe}"

    @staticmethod
    def parse_room(room: str) -> tuple[str, str, str]:
        parts = room.split("||", 2)
        return parts[0], parts[1], parts[2]

    # ------------------------------------------------------------------
    # Connect / disconnect
    # ------------------------------------------------------------------

    async def connect(self, ws: WebSocket, room: str, meta: tuple[str, str, str]) -> None:
        await ws.accept()
        self._rooms[room].add(ws)
        self._room_meta[room] = meta
        log.debug("Client joined room %s (%d total)", room, len(self._rooms[room]))

    async def disconnect(self, ws: WebSocket, room: str) -> None:
        self._rooms[room].discard(ws)
        log.debug("Client left room %s (%d remaining)", room, len(self._rooms[room]))
        if not self._rooms[room]:
            del self._rooms[room]
            self._room_meta.pop(room, None)
            await self._cancel_task(room)

    # ------------------------------------------------------------------
    # Broadcast
    # ------------------------------------------------------------------

    async def broadcast(self, room: str, data: dict[str, Any]) -> None:
        dead: set[WebSocket] = set()
        payload = json.dumps(data)
        for ws in list(self._rooms.get(room, [])):
            try:
                await ws.send_text(payload)
            except Exception:
                dead.add(ws)
        for ws in dead:
            await self.disconnect(ws, room)

    # ------------------------------------------------------------------
    # Streaming task lifecycle
    # ------------------------------------------------------------------

    def start_streaming(
        self,
        room: str,
        tick_factory: Callable[..., Awaitable[dict | None]],
    ) -> None:
        if room in self._tasks and not self._tasks[room].done():
            return  # Already running
        asset_type, symbol, timeframe = self._room_meta[room]
        interval = 5 if asset_type == "crypto" else 15
        self._tasks[room] = asyncio.create_task(
            self._stream_loop(room, tick_factory, asset_type, symbol, timeframe, interval),
            name=f"stream:{room}",
        )

    async def _stream_loop(
        self,
        room: str,
        factory: Callable[..., Awaitable[dict | None]],
        asset_type: str,
        symbol: str,
        timeframe: str,
        interval: float,
    ) -> None:
        while room in self._rooms:
            try:
                tick = await factory(asset_type, symbol, timeframe)
                if tick:
                    await self.broadcast(room, {"type": "tick", "payload": tick})
            except asyncio.CancelledError:
                break
            except Exception as exc:
                log.warning("Stream error for %s: %s", room, exc)
            await asyncio.sleep(interval)

    async def _cancel_task(self, room: str) -> None:
        task = self._tasks.pop(room, None)
        if task and not task.done():
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

    # ------------------------------------------------------------------
    # Heartbeat — call on a 30-second interval from lifespan
    # ------------------------------------------------------------------

    async def ping_all(self) -> None:
        ping = json.dumps({"type": "ping"})
        for room in list(self._rooms):
            dead: set[WebSocket] = set()
            for ws in list(self._rooms.get(room, [])):
                try:
                    await ws.send_text(ping)
                except Exception:
                    dead.add(ws)
            for ws in dead:
                await self.disconnect(ws, room)

    # ------------------------------------------------------------------
    # Observability
    # ------------------------------------------------------------------

    @property
    def stats(self) -> dict[str, Any]:
        return {
            "rooms":            len(self._rooms),
            "total_connections": sum(len(v) for v in self._rooms.values()),
            "streaming_tasks":  sum(1 for t in self._tasks.values() if not t.done()),
        }


manager = ConnectionManager()
