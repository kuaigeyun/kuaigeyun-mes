"""
组织可用性校验（状态 + 到期时间）。

到期后须同步 status=expired 并拒绝租户侧业务访问；平台超管 impersonation 亦同。
"""

from __future__ import annotations

import time
from contextvars import ContextVar

from fastapi import HTTPException, status

from infra.models.tenant import Tenant, TenantStatus

TENANT_EXPIRED_DETAIL = "组织已过期，请联系管理员续期"
TENANT_SUSPENDED_DETAIL = "组织已暂停，无法继续使用"
TENANT_INACTIVE_DETAIL = "组织未激活，无法继续使用"
TENANT_NOT_OPERATIONAL_DETAIL = "所属组织不可用，请重新登录"

# 同一请求内组织行只取一次：鉴权链路里「会话校验」与「租户校验」各取一次，原本是两条相同的 SQL。
# 条目带短寿命：uvicorn 每请求独立上下文，这里只是让长生命周期的任务上下文（如后台任务）不会读到旧行。
_TENANT_ROW_MEMO: ContextVar[dict[int, tuple[float, Tenant | None]] | None] = ContextVar(
    "tenant_row_request_memo",
    default=None,
)
_TENANT_ROW_MEMO_TTL_SECONDS = 5.0


def invalidate_tenant_row_memo(tenant_id: int | None = None) -> None:
    """组织行被本进程改写后调用，避免同一上下文继续读到旧行。"""
    bag = _TENANT_ROW_MEMO.get()
    if not bag:
        return
    if tenant_id is None:
        bag.clear()
    else:
        bag.pop(int(tenant_id), None)


async def load_tenant_row(tenant_id: int) -> Tenant | None:
    bag = _TENANT_ROW_MEMO.get()
    if bag is None:
        bag = {}
        _TENANT_ROW_MEMO.set(bag)
    key = int(tenant_id)
    hit = bag.get(key)
    if hit is not None and hit[0] > time.monotonic():
        return hit[1]
    tenant = await Tenant.get_or_none(id=tenant_id)
    bag[key] = (time.monotonic() + _TENANT_ROW_MEMO_TTL_SECONDS, tenant)
    return tenant


def tenant_access_denied_detail(tenant: Tenant) -> str | None:
    """返回不可用时面向用户的说明；可用则 None。"""
    if tenant.status == TenantStatus.EXPIRED:
        return TENANT_EXPIRED_DETAIL
    if tenant.status == TenantStatus.SUSPENDED:
        return TENANT_SUSPENDED_DETAIL
    if tenant.status == TenantStatus.INACTIVE:
        return TENANT_INACTIVE_DETAIL
    if tenant.status != TenantStatus.ACTIVE:
        return TENANT_NOT_OPERATIONAL_DETAIL
    return None


async def sync_tenant_expiry_status(tenant: Tenant) -> Tenant:
    """expires_at 已过且仍为 active 时，落库 expired。"""
    if tenant.status == TenantStatus.ACTIVE and tenant.expires_at is not None:
        if await tenant.is_expired():
            tenant.status = TenantStatus.EXPIRED
            await tenant.save(update_fields=["status", "updated_at"])
    return tenant


async def filter_operational_tenant_ids(tenant_ids: set[int]) -> set[int]:
    """批量筛选仍可用的组织 ID（含到期同步）。"""
    if not tenant_ids:
        return set()
    tenants = await Tenant.filter(id__in=tenant_ids).all()
    operational: set[int] = set()
    for tenant in tenants:
        await sync_tenant_expiry_status(tenant)
        if tenant_access_denied_detail(tenant) is None:
            operational.add(tenant.id)
    return operational


async def require_existing_tenant_by_id(tenant_id: int) -> Tenant:
    """仅校验组织行存在（不强制 ACTIVE）。

    供平台超管运维入口：可进入非 active 组织，但拒绝幽灵/已删组织 ID。
    """
    tenant = await load_tenant_row(tenant_id)
    if not tenant:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="组织不存在",
        )
    return tenant


async def require_operational_tenant_by_id(tenant_id: int) -> Tenant:
    """加载组织并校验可用；不可用时 403。"""
    tenant = await require_existing_tenant_by_id(tenant_id)
    await sync_tenant_expiry_status(tenant)
    detail = tenant_access_denied_detail(tenant)
    if detail:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)
    return tenant


async def require_operational_tenant_for_session(tenant_id: int) -> Tenant:
    """会话续期/鉴权：组织不可用时按 401 处理，促使前端重新登录。"""
    tenant = await load_tenant_row(tenant_id)
    if not tenant:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="会话组织已失效，请重新登录",
            headers={"WWW-Authenticate": "Bearer"},
        )
    await sync_tenant_expiry_status(tenant)
    detail = tenant_access_denied_detail(tenant)
    if detail:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=detail,
            headers={"WWW-Authenticate": "Bearer"},
        )
    return tenant
