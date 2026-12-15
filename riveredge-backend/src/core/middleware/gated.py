"""按请求特征给 BaseHTTPMiddleware 加闸门：不命中的请求原样透传，不进入中间件层。

规范 L1（docs/notes/core-performance-contract.md）：热路径中间件必须纯 ASGI。既有的写路径
守卫（渠道门禁、集成 Token、写限流、幂等、敏感词）只在写请求上工作，却让全站读请求也各穿
一层——每层 BaseHTTPMiddleware 约 0.13ms（本机基准 .zcode/probe/middleware_overhead.py，
弱机上成倍放大）。读请求占全站八成以上。

闸门条件取各中间件自身判断的**超集**：闸门放行的请求，中间件内部也必然直接放行，行为不变；
命中的请求照旧进入中间件，由它自己决定是否生效。
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

from core.security.write_path_policy import WRITE_METHODS


def is_api_write_scope(scope: dict[str, Any]) -> bool:
    """写请求且在 /api/ 下。各写路径中间件自身的判断都以此为前提。"""
    return scope.get("method") in WRITE_METHODS and (scope.get("path") or "").startswith("/api/")


def gated(middleware_cls: type, *, gate: Callable[[dict[str, Any]], bool]) -> type:
    """返回一个纯 ASGI 外壳：gate(scope) 为真才进入 middleware_cls，否则直接透传。"""

    class _Gated:
        def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
            self.app = app
            self._inner = middleware_cls(app)

        async def __call__(self, scope: dict[str, Any], receive: Callable, send: Callable) -> None:
            if scope["type"] == "http" and not gate(scope):
                await self.app(scope, receive, send)
                return
            await self._inner(scope, receive, send)

    _Gated.__name__ = f"Gated{middleware_cls.__name__}"
    _Gated.__qualname__ = _Gated.__name__
    _Gated.__doc__ = f"{middleware_cls.__doc__ or ''}\n\n仅 gate 命中的请求进入该中间件（core/middleware/gated.py）。"
    return _Gated
