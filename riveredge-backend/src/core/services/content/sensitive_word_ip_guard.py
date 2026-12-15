"""敏感词违规计数与封禁：按账号 ID + IP 成对判断，避免局域网误封。"""

from __future__ import annotations

from dataclasses import dataclass
from typing import ClassVar, Optional

from loguru import logger

from core.security.ttl_lru_cache import TtlLruCache
from core.utils.process_cache import register_process_cache
from infra.domain.tenant.tenant_access import load_tenant_row
from infra.exceptions.exceptions import AuthorizationError, ValidationError
from infra.infrastructure.cache.cache import access_l1_ttl, cache

MAX_STRIKES = 3
_CACHE_PREFIX = "content:sensitive_word"

# 组织「敏感词控制」开关的进程内缓存。每个带组织的写请求都要读它，原本每次回表。
# 开关属于策略类数据，与权限同寿（access_l1_ttl）；组织资料被改写时由 TenantService 失效。
_sensitive_control_l1: TtlLruCache[bool] = TtlLruCache(max_size=4096)


def invalidate_sensitive_word_control_cache(tenant_id: Optional[int] = None) -> None:
    if tenant_id is None:
        _sensitive_control_l1.clear()
    else:
        _sensitive_control_l1.delete(str(int(tenant_id)))


register_process_cache("sensitive_word_control", invalidate_sensitive_word_control_cache)


async def tenant_has_sensitive_word_control(tenant_id: Optional[int]) -> bool:
    """组织未开启敏感词控制时返回 False（含无组织）。"""
    if tenant_id is None:
        return False
    try:
        parsed = int(tenant_id)
    except (TypeError, ValueError):
        return False
    if parsed <= 0:
        return False

    hit = _sensitive_control_l1.get(str(parsed))
    if hit is not None:
        return hit
    tenant = await load_tenant_row(parsed)
    if tenant is None:
        return False  # 组织不存在不缓存：建出来之后要立刻生效
    enabled = bool(tenant.sensitive_word_enabled)
    ttl = access_l1_ttl()
    if ttl > 0:
        _sensitive_control_l1.set(str(parsed), enabled, ttl_seconds=ttl)
    return enabled


@dataclass(frozen=True)
class SensitiveWordViolationResult:
    strike_count: int
    ip_banned: bool
    message: str


class SensitiveWordIpGuardService:
    """同一账号在同一 IP 累计敏感词命中；第 3 次封禁该账号在该 IP 的登录。"""

    _instance: Optional["SensitiveWordIpGuardService"] = None
    _memory_mode: ClassVar[bool] = False
    _memory_strikes: ClassVar[dict[str, int]] = {}
    _memory_banned: ClassVar[set[str]] = set()

    @classmethod
    def instance(cls) -> "SensitiveWordIpGuardService":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    @classmethod
    def use_memory_backend(cls) -> None:
        cls._memory_mode = True
        cls._memory_strikes.clear()
        cls._memory_banned.clear()

    @classmethod
    def reset_memory_backend(cls) -> None:
        cls._memory_strikes.clear()
        cls._memory_banned.clear()

    @staticmethod
    def _normalize_ip(ip: str) -> str:
        return (ip or "").strip() or "0.0.0.0"

    @staticmethod
    def _normalize_user_id(user_id: Optional[int]) -> Optional[int]:
        if user_id is None:
            return None
        try:
            parsed = int(user_id)
        except (TypeError, ValueError):
            return None
        return parsed if parsed > 0 else None

    @staticmethod
    def _ip_token(ip: str) -> str:
        return SensitiveWordIpGuardService._normalize_ip(ip).replace(":", "_")

    @classmethod
    def _subject_key(cls, ip: str, user_id: int) -> str:
        return f"u{user_id}:{cls._ip_token(ip)}"

    @classmethod
    def _strike_key(cls, ip: str, user_id: int) -> str:
        return f"{_CACHE_PREFIX}:strike:{cls._subject_key(ip, user_id)}"

    @classmethod
    def _ban_key(cls, ip: str, user_id: int) -> str:
        return f"{_CACHE_PREFIX}:banned:{cls._subject_key(ip, user_id)}"

    async def is_banned(self, ip: str, user_id: Optional[int] = None) -> bool:
        normalized_user = self._normalize_user_id(user_id)
        if normalized_user is None:
            return False
        normalized_ip = self._normalize_ip(ip)
        subject = self._subject_key(normalized_ip, normalized_user)
        if self._memory_mode:
            return subject in self._memory_banned
        return await cache.exists(self._ban_key(normalized_ip, normalized_user))

    async def ensure_ip_allowed(self, ip: str, user_id: Optional[int] = None) -> None:
        if await self.is_banned(ip, user_id):
            raise AuthorizationError("当前账号在此网络已被封禁，无法登录或使用系统")

    async def record_violation(
        self,
        ip: str,
        *,
        field: str,
        matched: str,
        user_id: Optional[int] = None,
        tenant_id: Optional[int] = None,
        request_path: Optional[str] = None,
        content_snippet: Optional[str] = None,
    ) -> SensitiveWordViolationResult:
        normalized_ip = self._normalize_ip(ip)
        normalized_user = self._normalize_user_id(user_id)
        if normalized_user is None:
            logger.warning(
                "敏感词违规无账号身份，不累计封禁 ip={} field={} matched={}",
                normalized_ip,
                field,
                matched,
            )
            return SensitiveWordViolationResult(
                strike_count=0,
                ip_banned=False,
                message="内容包含不当用语，请修改后重试。",
            )

        strike_count = await self._increment_strike(normalized_ip, normalized_user)
        ip_banned = strike_count >= MAX_STRIKES
        if ip_banned:
            await self._ban_subject(normalized_ip, normalized_user)
            message = "内容包含不当用语，当前账号在此网络已被封禁，无法继续使用"
        else:
            message = (
                f"内容包含不当用语，请修改后重试。"
                f"这是第 {strike_count} 次违规，累计 {MAX_STRIKES} 次将封禁当前账号在此网络的访问。"
            )
        logger.warning(
            "敏感词违规 user_id={} ip={} strike={} banned={} field={} matched={}",
            normalized_user,
            normalized_ip,
            strike_count,
            ip_banned,
            field,
            matched,
        )

        parsed_tenant_id: Optional[int] = None
        if tenant_id is not None:
            try:
                parsed_tenant_id = int(tenant_id)
            except (TypeError, ValueError):
                parsed_tenant_id = None
        if parsed_tenant_id and parsed_tenant_id > 0:
            from infra.services.sensitive_word_blacklist_service import SensitiveWordBlacklistService

            await SensitiveWordBlacklistService().record_violation_event(
                tenant_id=parsed_tenant_id,
                user_id=normalized_user,
                client_ip=normalized_ip,
                request_path=(request_path or "").strip() or "-",
                field_path=field,
                matched_word=matched,
                content_snippet=content_snippet,
                strike_count=strike_count,
                ip_banned=ip_banned,
            )

        return SensitiveWordViolationResult(
            strike_count=strike_count,
            ip_banned=ip_banned,
            message=message,
        )

    async def build_validation_error(
        self,
        ip: str,
        *,
        field: str,
        matched: str,
        user_id: Optional[int] = None,
        tenant_id: Optional[int] = None,
        request_path: Optional[str] = None,
        content_snippet: Optional[str] = None,
    ) -> ValidationError:
        result = await self.record_violation(
            ip,
            field=field,
            matched=matched,
            user_id=user_id,
            tenant_id=tenant_id,
            request_path=request_path,
            content_snippet=content_snippet,
        )
        return ValidationError(
            result.message,
            details={
                "matched": matched,
                "field": field,
                "strike_count": result.strike_count,
                "ip_banned": result.ip_banned,
                "user_id": self._normalize_user_id(user_id),
            },
        )

    async def _increment_strike(self, ip: str, user_id: int) -> int:
        subject = self._subject_key(ip, user_id)
        if self._memory_mode:
            current = self._memory_strikes.get(subject, 0) + 1
            self._memory_strikes[subject] = current
            return current
        key = self._strike_key(ip, user_id)
        raw = await cache.get(key)
        current = int(raw) + 1 if raw and raw.isdigit() else 1
        await cache.set(key, str(current))
        return current

    async def _ban_subject(self, ip: str, user_id: int) -> None:
        subject = self._subject_key(ip, user_id)
        if self._memory_mode:
            self._memory_banned.add(subject)
            return
        await cache.set(self._ban_key(ip, user_id), "1")

    async def clear_subject(
        self,
        ip: str,
        user_id: int,
        tenant_id: Optional[int] = None,
    ) -> None:
        normalized_ip = self._normalize_ip(ip)
        normalized_user = self._normalize_user_id(user_id)
        if normalized_user is None:
            return
        subject = self._subject_key(normalized_ip, normalized_user)
        if self._memory_mode:
            self._memory_banned.discard(subject)
            self._memory_strikes.pop(subject, None)
            return
        await cache.delete(self._ban_key(normalized_ip, normalized_user))
        await cache.delete(self._strike_key(normalized_ip, normalized_user))
