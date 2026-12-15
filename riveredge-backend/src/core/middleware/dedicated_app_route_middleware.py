"""定制应用 API 不在冷启动导入。第一次打到 /api/v1/apps/{code} 再注册。

放在请求超时中间件外侧，导入过程不被 30 秒墙钟取消。
"""

from __future__ import annotations

_APPS_PREFIX = "/api/v1/apps/"


def dedicated_app_code_from_path(path: str) -> str | None:
    if not path.startswith(_APPS_PREFIX):
        return None
    code = path[len(_APPS_PREFIX) :].split("/", 1)[0].strip()
    return code or None


class DedicatedAppRouteMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http":
            code = dedicated_app_code_from_path(scope.get("path") or "")
            if code:
                from core.services.application.application_registry_service import (
                    ApplicationRegistryService,
                )

                if ApplicationRegistryService.dedicated_app_route_is_deferred(code):
                    await ApplicationRegistryService.ensure_dedicated_app_routes(code)
        await self.app(scope, receive, send)
