"""Bounded in-process dual sliding-window login rate limiter (Slice 8, T006)."""

from __future__ import annotations

import math
import threading
import time
from collections import OrderedDict, deque
from collections.abc import Callable


class LoginRateLimiter:
    """Thread-safe bounded sliding-window rate limiter keyed by client IP and canonical username."""

    def __init__(
        self,
        *,
        window_seconds: int = 60,
        ip_max_requests: int = 20,
        username_max_requests: int = 10,
        max_keys: int = 10_000,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self._window_seconds = max(1, window_seconds)
        self._ip_max_requests = max(1, ip_max_requests)
        self._username_max_requests = max(1, username_max_requests)
        self._max_keys = max(16, max_keys)
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self._ip_buckets: OrderedDict[str, deque[float]] = OrderedDict()
        self._user_buckets: OrderedDict[str, deque[float]] = OrderedDict()

    @staticmethod
    def _prune(bucket: deque[float], cutoff: float) -> None:
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def _get_or_create_bucket(
        self,
        buckets: OrderedDict[str, deque[float]],
        key: str,
        cutoff: float,
    ) -> deque[float]:
        bucket = buckets.get(key)
        if bucket is not None:
            self._prune(bucket, cutoff)
            buckets.move_to_end(key)
            return bucket

        while len(buckets) >= self._max_keys:
            buckets.popitem(last=False)
        bucket = deque()
        buckets[key] = bucket
        return bucket

    def check_and_record(self, client_ip: str, username: str) -> tuple[bool, int]:
        """Check IP and username windows; record attempt if allowed, else return Retry-After."""
        norm_ip = client_ip.strip() or "unknown"
        norm_user = username.strip().lower() or "_"
        now = self._clock()
        cutoff = now - self._window_seconds

        with self._lock:
            ip_bucket = self._get_or_create_bucket(self._ip_buckets, norm_ip, cutoff)
            user_bucket = self._get_or_create_bucket(self._user_buckets, norm_user, cutoff)

            retry_after = 0
            if len(ip_bucket) >= self._ip_max_requests:
                wait_ip = math.ceil((ip_bucket[0] + self._window_seconds) - now)
                retry_after = max(retry_after, max(1, wait_ip))
            if len(user_bucket) >= self._username_max_requests:
                wait_user = math.ceil((user_bucket[0] + self._window_seconds) - now)
                retry_after = max(retry_after, max(1, wait_user))

            if retry_after > 0:
                return False, retry_after

            ip_bucket.append(now)
            user_bucket.append(now)
            return True, 0
