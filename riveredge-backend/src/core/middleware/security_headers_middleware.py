"""轻量安全响应头：CSP 基线（P2-6 过渡）。httpOnly Cookie 全量迁移见交付报告。

纯 ASGI：只改响应头，不必占一层 BaseHTTPMiddleware（每层各起一个任务并把响应流转发一遍）。
规范：热路径中间件必须纯 ASGI，范例见 request_timeout_middleware.py。
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

from starlette.datastructures import MutableHeaders

_BASELINE_HEADERS: tuple[tuple[str, str], ...] = (
    # 基线 CSP：允许同源脚本/样式；不阻断现有 Vite/内联场景时放宽 style/script
    (
        "Content-Security-Policy",
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' 'unsafe-eval'; "
        "style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob: https:; "
        "font-src 'self' data:; "
        "connect-src 'self' ws: wss: https:; "
        "frame-ancestors 'self'; "
        "base-uri 'self'; "
        "form-action 'self'",
    ),
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "strict-origin-when-cross-origin"),
    ("X-Frame-Options", "SAMEORIGIN"),
)


class SecurityHeadersMiddleware:
    def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Callable, send: Callable) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for key, value in _BASELINE_HEADERS:
                    headers.setdefault(key, value)
            await send(message)

        await self.app(scope, receive, send_wrapper)
