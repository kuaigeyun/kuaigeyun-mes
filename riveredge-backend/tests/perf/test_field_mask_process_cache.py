"""字段权限掩码的进程内 L1（缓存分层 L1，权限类）。

每个列表响应都要算一次字段掩码（角色、角色行、别名、策略共 4 条 SQL）。请求之间按权限版本号复用：
角色矩阵 / 角色权限 / 字段策略保存都会 bump 持有该角色的每个用户的版本号，所以版本一变就重新加载。
"""

import pytest

from core.services.authorization import permission_policy_service as policy
from core.services.authorization.permission_policy_service import PermissionPolicyService
from core.services.authorization.permission_version_service import PermissionVersionService

RESOURCE = "kuaizhizao:sales-order"
MASKS = {RESOURCE: {"total_amount": "masked"}}


def _new_request() -> None:
    """模拟下一个请求：清掉请求内 memo。"""
    policy._FIELD_MASK_REQUEST_MEMO.set(None)


@pytest.fixture
def loaded(monkeypatch) -> list:
    """替掉真正的加载（角色 / 别名 / 策略），只记次数；权限版本号用真实实现。"""
    calls: list[tuple] = []

    async def fake_load(tenant_id, user_id, *, resource=None):
        calls.append((tenant_id, user_id, resource))
        return {res: dict(cols) for res, cols in MASKS.items()}

    monkeypatch.setattr(PermissionPolicyService, "_load_user_effective_field_masks", fake_load)
    return calls


@pytest.mark.asyncio
async def test_next_request_of_same_user_loads_nothing(sqlite_models, count_sql, loaded):
    await sqlite_models("core.models.permission_version")
    async with count_sql() as first:
        await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    _new_request()
    async with count_sql() as second:
        masks = await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)

    assert masks == MASKS
    assert first.count == 1  # 只剩权限版本号那一条
    assert second.count == 0
    assert len(loaded) == 1


@pytest.mark.asyncio
async def test_permission_version_bump_reloads(sqlite_models, loaded):
    await sqlite_models("core.models.permission_version")
    await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    await PermissionVersionService.bump(tenant_id=1, user_id=99)
    _new_request()
    await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    assert len(loaded) == 2


@pytest.mark.asyncio
async def test_tenants_and_users_do_not_share_entries(sqlite_models, loaded):
    await sqlite_models("core.models.permission_version")
    for tenant_id, user_id in ((1, 99), (1, 100), (2, 99)):
        await PermissionPolicyService.get_user_effective_field_masks(tenant_id=tenant_id, user_id=user_id)
        _new_request()
    assert loaded == [(1, 99, None), (1, 100, None), (2, 99, None)]


@pytest.mark.asyncio
async def test_returned_masks_can_be_mutated_freely(sqlite_models, loaded):
    await sqlite_models("core.models.permission_version")
    first = await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    first[RESOURCE]["total_amount"] = "hidden"
    first.clear()
    _new_request()
    second = await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    assert second == MASKS


@pytest.mark.asyncio
async def test_disabled_l1_loads_every_request(sqlite_models, count_sql, loaded, monkeypatch):
    from importlib import import_module

    # 包的 __init__ 把同名实例导出成 cache，按模块名取才是模块本身
    monkeypatch.setattr(import_module("infra.infrastructure.cache.cache"), "_L1_ACCESS_TTL", 0)
    await sqlite_models("core.models.permission_version")
    await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    _new_request()
    async with count_sql() as counter:
        await PermissionPolicyService.get_user_effective_field_masks(tenant_id=1, user_id=99)
    assert counter.count == 1
    assert len(loaded) == 2
