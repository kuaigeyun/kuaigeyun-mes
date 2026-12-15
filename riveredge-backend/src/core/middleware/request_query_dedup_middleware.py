"""请求内查询去重的上下文（纯 ASGI）：只对 GET / HEAD / OPTIONS 建立，响应结束即关闭。

去重逻辑与边界见 ``infra/infrastructure/database/request_query_dedup.py``。写请求不建上下文，
所以写路径上不存在任何缓存。
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

from infra.infrastructure.database.request_query_dedup import SAFE_METHODS
from infra.infrastructure.database import request_query_dedup


class RequestQueryDedupMiddleware:
    def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Callable, send: Callable) -> None:
        if scope["type"] != "http" or scope.get("method") not in SAFE_METHODS:
            await self.app(scope, receive, send)
            return
        request_query_dedup.begin()
        try:
            await self.app(scope, receive, send)
        finally:
            request_query_dedup.close()
