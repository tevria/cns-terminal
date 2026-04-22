"""
Async-safe TTL in-memory cache.
Eliminates Redis as a hard dependency for single-process deployments.
Lock-protected to prevent thundering herd on concurrent fetches.
"""

import asyncio
import time
from typing import Any, Awaitable, Callable, TypeVar

T = TypeVar("T")


class TTLCache:
    def __init__(self) -> None:
        self._store: dict[str, tuple[Any, float]] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._meta_lock = asyncio.Lock()

    async def _get_lock(self, key: str) -> asyncio.Lock:
        async with self._meta_lock:
            if key not in self._locks:
                self._locks[key] = asyncio.Lock()
            return self._locks[key]

    def _is_fresh(self, key: str) -> bool:
        entry = self._store.get(key)
        return entry is not None and time.monotonic() < entry[1]

    async def get(self, key: str) -> Any | None:
        if self._is_fresh(key):
            return self._store[key][0]
        return None

    async def set(self, key: str, value: Any, ttl: float) -> None:
        self._store[key] = (value, time.monotonic() + ttl)

    async def get_or_fetch(
        self,
        key: str,
        ttl: float,
        fetcher: Callable[[], Awaitable[T]],
    ) -> T:
        """
        Cache-aside with per-key locking: only one coroutine fetches
        for a given key at a time; others await the result.
        """
        if self._is_fresh(key):
            return self._store[key][0]

        lock = await self._get_lock(key)
        async with lock:
            # Re-check after acquiring lock (another coroutine may have fetched)
            if self._is_fresh(key):
                return self._store[key][0]
            result = await fetcher()
            await self.set(key, result, ttl)
            return result

    async def invalidate(self, key: str) -> None:
        self._store.pop(key, None)

    def evict_expired(self) -> int:
        now = time.monotonic()
        expired = [k for k, (_, exp) in self._store.items() if now >= exp]
        for k in expired:
            del self._store[k]
            self._locks.pop(k, None)
        return len(expired)

    @property
    def size(self) -> int:
        now = time.monotonic()
        return sum(1 for _, (_, exp) in self._store.items() if now < exp)


cache = TTLCache()
