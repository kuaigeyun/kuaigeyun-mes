"""AI 请求审计中间件：记录 AI 网关请求的 tenant/user/route/latency。

纯 ASGI 且按路径短路：只有 AI 网关路径才被包一层，其余请求原样透传（此前全站请求都要
穿过它，只为判断一次路径）。审计落库放在响应发完之后，不占用户等待时间；抛异常的请求
照旧不记。
"""

from __future__ import annotations

import time
from typing import Any, Awaitable, Callable, Optional

from loguru import logger

from core.models.ai_audit_log import AiAuditLog

_AI_PATH_PREFIX = "/api/v1/core/ai"
_LEGACY_AI_PATHS = (
    "/api/v1/core/site-settings/integrations/deepseek/completions",
)


def _is_ai_path(path: str) -> bool:
    if path.startswith(_AI_PATH_PREFIX):
        return True
    return path in _LEGACY_AI_PATHS


def _parse_capability(path: str) -> Optional[str]:
    if "/chat/completions" in path:
        return "chat"
    if "/draft/structure" in path:
        return "draft"
    if "/agent/run" in path:
        return "agent"
    if "/jobs" in path:
        return "jobs"
    if "/status" in path:
        return "status"
    return None


def _extract_identity(scope: dict[str, Any]) -> tuple[Optional[int], Optional[int]]:
    for raw_key, raw_value in scope.get("headers") or ():
        if raw_key.decode("latin-1").lower() == "x-tenant-id":
            text = raw_value.decode("latin-1").strip()
            tenant_id: Optional[int] = int(text) if text.isdigit() else None
            break
    else:
        tenant_id = None

    user_id: Optional[int] = None
    state = scope.get("state")
    if isinstance(state, dict):
        user = state.get("user")
        if user is not None and getattr(user, "id", None) is not None:
            user_id = int(user.id)
    return tenant_id, user_id


class AiAuditMiddleware:
    def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Callable, send: Callable) -> None:
        path = scope.get("path") or ""
        if scope["type"] != "http" or not _is_ai_path(path):
            await self.app(scope, receive, send)
            return

        started = time.perf_counter()
        status_code: Optional[int] = None

        async def send_wrapper(message: dict[str, Any]) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)
            if message["type"] == "http.response.body" and not message.get("more_body"):
                if status_code is not None:
                    await self._persist_audit(
                        scope=scope,
                        path=path,
                        status_code=status_code,
                        latency_ms=int((time.perf_counter() - started) * 1000),
                    )

        await self.app(scope, receive, send_wrapper)

    @staticmethod
    async def _persist_audit(
        *,
        scope: dict[str, Any],
        path: str,
        status_code: int,
        latency_ms: int,
    ) -> None:
        tenant_id, user_id = _extract_identity(scope)
        if tenant_id is None:
            return
        try:
            await AiAuditLog.create(
                tenant_id=tenant_id,
                user_id=user_id,
                route=path,
                capability=_parse_capability(path),
                latency_ms=latency_ms,
                status_code=status_code,
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("AI 审计写入失败 route={} error={}", path, exc)
