"""字段权限 effective masks：默认 full 与显式收敛合并。"""

import asyncio
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from core.models.field_permission_policy import FieldMaskLevel, FieldPermissionPolicy
from core.services.authorization.permission_policy_service import PermissionPolicyService
from core.services.authorization.permission_version_service import PermissionVersionService
INVENTORY_RESOURCE = "kuaizhizao:warehouse-management-inventory"


@pytest.fixture(autouse=True)
def _stable_permission_version(monkeypatch):
    """字段掩码的进程内 L1 按权限版本号作键；本文件的用例不带数据库，版本号固定为 1。"""
    monkeypatch.setattr(PermissionVersionService, "get_version", AsyncMock(return_value=1))


def test_apply_single_mask_decimal_returns_zero_not_star_string():
    assert PermissionPolicyService._apply_single_mask(
        Decimal("100000.50"), FieldMaskLevel.MASKED
    ) == Decimal("0")
    assert PermissionPolicyService._apply_single_mask(
        "100000.50", FieldMaskLevel.MASKED
    ) == Decimal("0")
    assert PermissionPolicyService._apply_single_mask(42, FieldMaskLevel.MASKED) == 0
    assert PermissionPolicyService._apply_single_mask(
        "客户名称甲", FieldMaskLevel.MASKED
    ) != Decimal("0")


def test_merge_field_mask_levels_picks_strictest():
    nested: dict[str, dict[str, str]] = {
        INVENTORY_RESOURCE: {"total_amount": FieldMaskLevel.FULL},
    }
    PermissionPolicyService._merge_field_mask_levels(
        nested,
        resource=INVENTORY_RESOURCE,
        field="total_amount",
        level=FieldMaskLevel.MASKED,
    )
    assert nested[INVENTORY_RESOURCE]["total_amount"] == FieldMaskLevel.MASKED

    PermissionPolicyService._merge_field_mask_levels(
        nested,
        resource=INVENTORY_RESOURCE,
        field="total_amount",
        level=FieldMaskLevel.FULL,
    )
    assert nested[INVENTORY_RESOURCE]["total_amount"] == FieldMaskLevel.MASKED

    PermissionPolicyService._merge_field_mask_levels(
        nested,
        resource=INVENTORY_RESOURCE,
        field="total_amount",
        level=FieldMaskLevel.HIDDEN,
    )
    assert nested[INVENTORY_RESOURCE]["total_amount"] == FieldMaskLevel.HIDDEN


def test_get_user_effective_field_masks_defaults_full_without_db_rows():
    async def _run():
        with patch.object(
            PermissionPolicyService,
            "_collect_user_role_uuids",
            new=AsyncMock(return_value=["role-a"]),
        ), patch.object(
            PermissionPolicyService,
            "_load_tenant_field_alias_map",
            new=AsyncMock(return_value={}),
        ), patch.object(
            PermissionPolicyService,
            "_collect_user_granted_field_policy_resources",
            new=AsyncMock(return_value={INVENTORY_RESOURCE}),
        ), patch.object(
            FieldPermissionPolicy,
            "filter",
            return_value=MagicMock(all=AsyncMock(return_value=[])),
        ):
            return await PermissionPolicyService.get_user_effective_field_masks(
                tenant_id=1,
                user_id=99,
            )

    masks = asyncio.run(_run())
    assert masks[INVENTORY_RESOURCE]["total_amount"] == FieldMaskLevel.FULL
    assert masks[INVENTORY_RESOURCE]["amount"] == FieldMaskLevel.FULL


def test_resource_keys_from_permission_codes():
    keys = PermissionPolicyService._resource_keys_from_permission_codes(
        [
            "kuaizhizao:sales-order:read",
            "kuaizhizao:sales-order:update",
            "system:menu",
            "",
        ]
    )
    assert keys == {"kuaizhizao:sales-order"}


def test_resource_keys_with_only_display_action():
    only = PermissionPolicyService._resource_keys_with_only_display_action(
        [
            "kuaizhizao:demand:display",
            "kuaizhizao:sales-order:read",
            "kuaizhizao:sales-order:display",
            "master-data:material:update",
        ]
    )
    assert only == {"kuaizhizao:demand"}


def test_collect_user_granted_field_policy_resources_excludes_display_only():
    async def _run():
        from core.services.authorization.effective_access_service import (
            EffectiveUserAccess,
        )

        access = EffectiveUserAccess(
            user_id=1,
            tenant_id=1,
            roles=(),
            permission_codes=frozenset(
                {
                    "kuaizhizao:demand:display",
                    "kuaizhizao:sales-order:read",
                }
            ),
            role_resource_keys={"r1": frozenset({"kuaizhizao:demand", "kuaizhizao:sales-order"})},
            is_admin_bypass=False,
        )
        with patch(
            "core.services.authorization.effective_access_service.EffectiveAccessService.get",
            new=AsyncMock(return_value=access),
        ), patch.object(
            PermissionPolicyService,
            "_collect_allowed_function_resources",
            new=AsyncMock(
                return_value={"kuaizhizao:demand", "kuaizhizao:sales-order"}
            ),
        ):
            return await PermissionPolicyService._collect_user_granted_field_policy_resources(
                tenant_id=1,
                user_id=1,
            )

    resources = asyncio.run(_run())
    assert resources == {"kuaizhizao:sales-order"}


def test_get_user_effective_field_masks_resource_filter_uses_lean_grant_check():
    async def _run():
        collect_all = AsyncMock(return_value={INVENTORY_RESOURCE})
        with patch.object(
            PermissionPolicyService,
            "_collect_user_role_uuids",
            new=AsyncMock(return_value=["role-a"]),
        ), patch.object(
            PermissionPolicyService,
            "_load_tenant_field_alias_map",
            new=AsyncMock(return_value={}),
        ), patch.object(
            PermissionPolicyService,
            "_user_has_granted_function_resource",
            new=AsyncMock(return_value=True),
        ) as has_resource, patch.object(
            PermissionPolicyService,
            "_collect_user_granted_field_policy_resources",
            new=collect_all,
        ), patch.object(
            FieldPermissionPolicy,
            "filter",
            return_value=MagicMock(
                filter=MagicMock(
                    return_value=MagicMock(all=AsyncMock(return_value=[]))
                ),
                all=AsyncMock(return_value=[]),
            ),
        ):
            masks = await PermissionPolicyService.get_user_effective_field_masks(
                tenant_id=1,
                user_id=99,
                resource="kuaizhizao:sales-order",
            )
            return masks, has_resource, collect_all

    masks, has_resource, collect_all = asyncio.run(_run())
    has_resource.assert_awaited_once()
    collect_all.assert_not_awaited()
    assert "kuaizhizao:sales-order" in masks


def test_get_user_effective_field_masks_resource_filter_empty_when_ungranted():
    async def _run():
        with patch.object(
            PermissionPolicyService,
            "_collect_user_role_uuids",
            new=AsyncMock(return_value=["role-a"]),
        ), patch.object(
            PermissionPolicyService,
            "_load_tenant_field_alias_map",
            new=AsyncMock(return_value={}),
        ), patch.object(
            PermissionPolicyService,
            "_user_has_granted_function_resource",
            new=AsyncMock(return_value=False),
        ), patch.object(
            FieldPermissionPolicy,
            "filter",
            return_value=MagicMock(
                filter=MagicMock(
                    return_value=MagicMock(all=AsyncMock(return_value=[]))
                ),
                all=AsyncMock(return_value=[]),
            ),
        ):
            return await PermissionPolicyService.get_user_effective_field_masks(
                tenant_id=1,
                user_id=99,
                resource="kuaizhizao:sales-order",
            )

    masks = asyncio.run(_run())
    assert masks == {}


def test_apply_field_masks_to_resource_groups_matches_per_resource_results():
    """多资源一次脱敏（关联单据一览用）：结果与逐个资源调用完全一致，策略与别名只各取一次。"""
    masks = {
        "kuaizhizao:purchase-order": {"total_amount": FieldMaskLevel.MASKED},
        "kuaicaiwu:payable": {"total_amount": FieldMaskLevel.HIDDEN},
    }
    groups = [
        ("kuaizhizao:purchase-order", [{"id": 1, "total_amount": Decimal("120.00")}]),
        ("kuaicaiwu:payable", [{"id": 2, "total_amount": Decimal("80.00")}]),
        ("kuaizhizao:work-order", [{"id": 3, "quantity": Decimal("5")}]),
    ]

    async def _run():
        with patch.object(
            PermissionPolicyService,
            "get_user_effective_field_masks",
            new=AsyncMock(return_value=masks),
        ) as load_masks, patch.object(
            PermissionPolicyService,
            "_load_tenant_field_alias_map",
            new=AsyncMock(return_value={}),
        ) as load_aliases:
            grouped = await PermissionPolicyService.apply_field_masks_to_resource_groups(
                tenant_id=1, user_id=7, groups=groups
            )
            assert load_masks.await_count == 1 and load_aliases.await_count == 1
            per_resource = [
                await PermissionPolicyService.apply_field_masks_to_list(
                    tenant_id=1, user_id=7, resource=resource, payloads=payloads
                )
                for resource, payloads in groups
            ]
            empty = await PermissionPolicyService.apply_field_masks_to_resource_groups(
                tenant_id=1, user_id=7, groups=[]
            )
        return grouped, per_resource, empty, load_masks.await_count

    grouped, per_resource, empty, load_count = asyncio.run(_run())
    assert grouped == per_resource
    assert empty == []
    # 逐个资源调用三次：策略 3 次；一次分组调用只 1 次
    assert load_count == 4
    assert grouped[0][0]["total_amount"] == Decimal("0")
    assert grouped[1][0]["total_amount"] is None
    assert grouped[2] == groups[2][1]
