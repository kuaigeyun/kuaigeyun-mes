"""API 幂等中间件：幂等键落在 core_cache_entries 表，跨进程生效。

- Idempotency-Key：缓存成功 JSON 响应短时回放
- 关键路径无键：短窗内重复提交返回 409（不缓存大体，防连点）

不读请求体；显式键时读取响应流并回写（仅成功且体较小）。

状态存在缓存表而不是进程内：API 多 worker 运行时，同一请求落到不同进程也只执行一次。
抢键用 cache.add（不存在才写入），每个写请求多 2 条 SQL（抢键 + 回写结果）。
"""

from __future__ import annotations

import base64
import json
from dataclasses import dataclass
from typing import Any, Callable, Optional

from loguru import logger
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from core.security.security_signals import security_signals
from core.security.write_path_policy import (
    IDEMPOTENCY_HEADER,
    is_api_write,
    is_critical_write_path,
)
from infra.exceptions.exceptions import ConflictError, create_error_response
from infra.infrastructure.cache.cache import cache, check_cache_connection
from infra.utils.request_identity import get_request_tenant_id, get_request_user_id

_NAMESPACE = "riveredge:idem"
_INFLIGHT = "inflight"
_SOFT_DONE = "soft_done"
_RESPONSE = "response"


@dataclass
class _CachedResponse:
    status_code: int
    body: bytes
    media_type: str
    headers: dict[str, str]

    def dumps(self) -> str:
        return json.dumps(
            {
                "state": _RESPONSE,
                "status": self.status_code,
                "body": base64.b64encode(self.body).decode("ascii"),
                "media_type": self.media_type,
                "headers": self.headers,
            }
        )

    @classmethod
    def loads(cls, raw: str) -> "_CachedResponse":
        data = json.loads(raw)
        return cls(
            status_code=int(data["status"]),
            body=base64.b64decode(data["body"]),
            media_type=data["media_type"],
            headers=data["headers"],
        )


class ApiIdempotencyMiddleware(BaseHTTPMiddleware):
    def __init__(self, app):
        super().__init__(app)
        logger.info("API 幂等中间件已初始化")

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if not self._enabled():
            return await call_next(request)
        path = request.url.path or ""
        if not is_api_write(request.method, path):
            return await call_next(request)
        # 缓存层不可用时无从登记幂等键，放行请求（请求本身是否成功由后续链路决定）
        if not await check_cache_connection():
            return await call_next(request)

        tenant_id = get_request_tenant_id(request) or 0
        user_id = get_request_user_id(request) or 0
        explicit = (request.headers.get(IDEMPOTENCY_HEADER) or "").strip()
        soft_ttl = self._soft_ttl()
        explicit_ttl = self._explicit_ttl()

        mode = "none"
        cache_key: Optional[str] = None
        ttl = soft_ttl
        if explicit:
            mode = "explicit"
            cache_key = f"{_NAMESPACE}:idem:{tenant_id}:{user_id}:{explicit[:128]}"
            ttl = explicit_ttl
        elif is_critical_write_path(path) and user_id:
            mode = "soft"
            cache_key = f"{_NAMESPACE}:soft:{tenant_id}:{user_id}:{request.method}:{path}"
            ttl = soft_ttl

        if not cache_key:
            return await call_next(request)

        # 先抢键：抢到说明这是第一次提交；没抢到再看已有状态（可能是别的进程写的）
        inflight_ttl = max(ttl, 5.0)
        acquired = await cache.add(cache_key, _INFLIGHT, expire=inflight_ttl)
        if not acquired:
            state = await cache.get(cache_key)
            if state is None:
                # 键刚好过期或被上一个请求撤销：再抢一次，仍没抢到说明有请求正在处理
                acquired = await cache.add(cache_key, _INFLIGHT, expire=inflight_ttl)
            elif state == _INFLIGHT:
                security_signals.hit("idempotency_inflight", detail=path)
                return self._conflict(path, "相同请求正在处理中，请勿重复提交")
            elif state == _SOFT_DONE:
                security_signals.hit("idempotency_soft_reject", detail=path)
                return self._conflict(path, "请勿重复提交")
            else:
                cached = _CachedResponse.loads(state)
                security_signals.hit("idempotency_replay", detail=path)
                return Response(
                    content=cached.body,
                    status_code=cached.status_code,
                    media_type=cached.media_type,
                    headers={**cached.headers, "X-Idempotency-Replay": "1"},
                )
        if not acquired:
            security_signals.hit("idempotency_inflight", detail=path)
            return self._conflict(path, "相同请求正在处理中，请勿重复提交")

        try:
            response = await call_next(request)
            if not (200 <= response.status_code < 300):
                await self._release(cache_key)
                return response

            if mode == "soft":
                await cache.update(cache_key, _SOFT_DONE, expire=ttl)
                return response

            # explicit：读取响应体以便回放
            raw_b = await self._read_body(response)
            if 0 < len(raw_b) <= 256 * 1024:
                ctype = (response.headers.get("content-type") or "application/json").split(";", 1)[
                    0
                ].strip()
                hop = {
                    k: v
                    for k, v in response.headers.items()
                    if k.lower() in ("content-type", "location")
                }
                await cache.update(
                    cache_key,
                    _CachedResponse(
                        status_code=response.status_code,
                        body=raw_b,
                        media_type=ctype or "application/json",
                        headers=hop,
                    ).dumps(),
                    expire=ttl,
                )
                return Response(
                    content=raw_b,
                    status_code=response.status_code,
                    media_type=ctype or "application/json",
                    headers=dict(response.headers),
                )

            await self._release(cache_key)
            return Response(
                content=raw_b,
                status_code=response.status_code,
                media_type=response.media_type,
                headers=dict(response.headers),
            )
        except Exception:
            await self._release(cache_key)
            raise

    @staticmethod
    async def _release(cache_key: str) -> None:
        """撤销抢到的键；撤销失败只记日志，不覆盖请求本身的异常。"""
        try:
            await cache.delete(cache_key)
        except Exception as exc:
            logger.warning("幂等键撤销失败 {}: {}", cache_key, exc)

    @staticmethod
    async def _read_body(response: Response) -> bytes:
        raw = getattr(response, "body", None)
        if isinstance(raw, (bytes, bytearray)) and raw:
            return bytes(raw)
        chunks: list[bytes] = []
        iterator = getattr(response, "body_iterator", None)
        if iterator is None:
            return b""
        async for chunk in iterator:
            if isinstance(chunk, bytes):
                chunks.append(chunk)
            else:
                chunks.append(bytes(chunk))
        return b"".join(chunks)

    @staticmethod
    def _conflict(path: str, message: str) -> JSONResponse:
        exc = ConflictError(message)
        return JSONResponse(
            status_code=exc.status_code,
            content=create_error_response(exc, request_path=path),
        )

    @staticmethod
    def _enabled() -> bool:
        try:
            from infra.config.infra_config import infra_settings

            return bool(getattr(infra_settings, "API_IDEMPOTENCY_GUARD_ENABLED", True))
        except Exception:
            return True

    @staticmethod
    def _soft_ttl() -> float:
        try:
            from infra.config.infra_config import infra_settings

            return float(getattr(infra_settings, "API_IDEMPOTENCY_SOFT_TTL_SECONDS", 2.5) or 2.5)
        except Exception:
            return 2.5

    @staticmethod
    def _explicit_ttl() -> float:
        try:
            from infra.config.infra_config import infra_settings

            return float(getattr(infra_settings, "API_IDEMPOTENCY_TTL_SECONDS", 300) or 300)
        except Exception:
            return 300.0
