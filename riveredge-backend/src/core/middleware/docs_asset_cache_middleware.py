"""为 OpenAPI JSON 与本地 ReDoc 静态资源补充缓存头，减轻重复打开文档时的等待。

纯 ASGI 且按路径短路：这两个路径之外的请求原样透传，不占中间件层。
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

from starlette.datastructures import MutableHeaders

_OPENAPI_CACHE = "private, max-age=120"
_REDOC_CACHE = "public, max-age=86400, immutable"


def _cache_control_for(path: str) -> str | None:
    if path == "/openapi.json":
        return _OPENAPI_CACHE
    if path.startswith("/static/redoc/"):
        return _REDOC_CACHE
    return None


class DocsAssetCacheMiddleware:
    def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Callable, send: Callable) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        cache_control = _cache_control_for(scope.get("path") or "")
        if cache_control is None:
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.start" and message["status"] == 200:
                MutableHeaders(scope=message).setdefault("Cache-Control", cache_control)
            await send(message)

        await self.app(scope, receive, send_wrapper)
