"""Tiny in-memory sliding-window rate limiter (swap for Redis in multi-node deployments)."""
import time
from collections import defaultdict, deque
from fastapi import HTTPException


class RateLimiter:
    def __init__(self, limit: int, window: int):
        self.limit, self.window = limit, window
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        q = self.hits[key]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            raise HTTPException(429, "Too many attempts. Wait a minute and try again.")
        q.append(now)


login_limiter = RateLimiter(limit=8, window=60)
