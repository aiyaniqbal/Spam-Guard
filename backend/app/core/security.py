"""Security helpers: rate limiting, request body limits, safe paths, and security headers."""
from __future__ import annotations

import logging
import re
import time
from collections import defaultdict, deque
from pathlib import Path
from threading import Lock
from typing import Deque, Dict

from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_logger = logging.getLogger("spamguard.security")


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter per client IP."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            return True


class SecurityMiddleware:
    """Pure ASGI middleware enforcing body size limits, rate limits, and security headers."""

    def __init__(
        self,
        app: ASGIApp,
        max_body_bytes: int = 524288,
        rate_limiter: SlidingWindowRateLimiter | None = None,
        route_body_limits: Dict[str, int] | None = None,
    ) -> None:
        self.app = app
        self.max_body_bytes = max_body_bytes
        self.rate_limiter = rate_limiter
        self.route_body_limits = dict(route_body_limits or {})

    def _limit_for_path(self, path: str) -> int:
        for prefix, limit in self.route_body_limits.items():
            if path.startswith(prefix):
                return limit
        return self.max_body_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        effective_max_bytes = self._limit_for_path(path)
        headers = dict((k.lower(), v) for k, v in scope.get("headers", []))
        content_len_raw = headers.get(b"content-length")
        if content_len_raw:
            try:
                if int(content_len_raw.decode("ascii")) > effective_max_bytes:
                    resp = JSONResponse(
                        status_code=413,
                        content={"detail": f"Request payload exceeds {effective_max_bytes} bytes limit."},
                    )
                    await resp(scope, receive, send)
                    return
            except ValueError:
                resp = JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})
                await resp(scope, receive, send)
                return

        if self.rate_limiter and (
            path.startswith("/predict")
            or path.startswith("/links")
            or path.startswith("/history")
            or path.startswith("/explain")
        ):
            client = scope.get("client")
            client_ip = client[0] if client else "unknown"
            if not self.rate_limiter.allow(client_ip):
                resp = JSONResponse(
                    status_code=429,
                    content={"detail": "Rate limit exceeded. Please wait before sending more requests."},
                )
                await resp(scope, receive, send)
                return

        received_bytes = 0
        body_too_large = False

        async def limited_receive() -> Message:
            nonlocal received_bytes, body_too_large
            message = await receive()
            if message["type"] == "http.request":
                chunk = message.get("body", b"")
                received_bytes += len(chunk)
                if received_bytes > effective_max_bytes:
                    body_too_large = True
                    raise ValueError("PayloadTooLarge")
            return message

        response_started = False

        async def send_with_headers(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                raw_headers = list(message.get("headers", []))
                extra = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
                    (
                        b"content-security-policy",
                        (
                            b"default-src 'self'; "
                            b"script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; "
                            b"worker-src 'self' blob:; "
                            b"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                            b"font-src 'self' https://fonts.gstatic.com; "
                            b"img-src 'self' data: blob:; "
                            b"connect-src 'self' https://cdn.jsdelivr.net https://tessdata.projectnaptha.com blob:; "
                            b"object-src 'none'; "
                            b"base-uri 'self'; "
                            b"frame-ancestors 'none'"
                        ),
                    ),
                ]
                if path.startswith("/assets/") or path in {
                    "/", "/detect", "/batch-scan", "/history", "/analytics",
                    "/link-inspector", "/model-data", "/how-it-works", "/about",
                }:
                    extra.append((b"cache-control", b"no-cache, must-revalidate"))
                message["headers"] = raw_headers + extra
            await send(message)

        try:
            await self.app(scope, limited_receive, send_with_headers)
        except ValueError as exc:
            if body_too_large or str(exc) == "PayloadTooLarge":
                resp = JSONResponse(
                    status_code=413,
                    content={"detail": f"Request payload exceeds {effective_max_bytes} bytes limit."},
                )
                await resp(scope, receive, send_with_headers)
                return
            _logger.exception("Unhandled ValueError in request")
            if not response_started:
                safe_msg = re.sub(r"://[^@\s]+@", "://***@", str(exc))
                resp = JSONResponse(
                    status_code=500,
                    content={"detail": f"Server error (ValueError): {safe_msg[:220]}"},
                )
                await resp(scope, receive, send_with_headers)
            return
        except Exception as exc:
            _logger.exception("Unhandled ASGI error: %s", type(exc).__name__)
            if not response_started:
                safe_msg = re.sub(r"://[^@\s]+@", "://***@", str(exc))
                resp = JSONResponse(
                    status_code=500,
                    content={"detail": f"Server error ({type(exc).__name__}): {safe_msg[:220]}"},
                )
                await resp(scope, receive, send_with_headers)
            return


def safe_resolve_under(base_dir: Path, relative_path: str) -> Path:
    """Prevent path traversal outside base_dir."""
    base_resolved = base_dir.resolve()
    target = (base_resolved / relative_path).resolve()
    if base_resolved != target and base_resolved not in target.parents:
        raise ValueError("Invalid path traversal attempt.")
    return target
