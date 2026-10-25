"""系统内下推 / 外推权限码映射回归（纯函数，无 DB）。"""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from apps.kuaizhizao.api._kuaizhizao_document_gate import (
    all_reverse_permission_codes,
    resolve_external_push_permission,
    resolve_internal_pull_permissions,
    resolve_internal_push_permissions,
    resolve_reverse_permission,
)


def test_external_push_maps_known_sources():
    assert resolve_external_push_permission("sales_order") == "kuaizhizao:sales-order:push"
    assert resolve_external_push_permission("work_order") == "kuaizhizao:work-order:push"
    assert resolve_external_push_permission("material") == "master-data:material:push"


def test_external_push_rejects_unknown_source():
    with pytest.raises(HTTPException) as exc:
        resolve_external_push_permission("unknown_type")
    assert exc.value.status_code == 403


def test_internal_push_pairs():
    assert resolve_internal_push_permissions("demand_computation", "work_order") == (
        "kuaizhizao:work-order:create",
    )
    assert resolve_internal_push_permissions("purchase_receipt", "incoming_inspection") == (
        "kuaizhizao:quality-management-incoming-inspection:create",
    )


def test_internal_push_rejects_unknown_pair():
    with pytest.raises(HTTPException):
        resolve_internal_push_permissions("sales_order", "work_order")


def test_internal_pull_and_reverse():
    assert resolve_internal_pull_permissions("demand_computation", "work_order") == (
        "kuaizhizao:plan-management-demand-computation:update",
    )
    assert resolve_reverse_permission("sales_order") == "kuaizhizao:sales-order:revoke"
    assert "kuaizhizao:work-order:revoke" in all_reverse_permission_codes()
