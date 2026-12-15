"""其他入库 / 其他出库字段携带（内存桩，不依赖数据库）。

批次 3 仓储必填项：两张单据的明细记录行号（没带按明细顺序）与生产日期；其他入库表头记录部门
（没传取制单人所在部门，确认时仍为空取入库人所在部门）；确认入库的台账生产日期取行上录的值。
流转口径：确认入库按「行仓库 + 行库位」加账，撤回确认与软删修复此前按表头仓库、不带库位冲减，
行仓库与表头不同或带库位时库存会冲到别处——现在三处同一口径；过账不再回退表头仓库。
"""

from __future__ import annotations

from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.kuaizhizao.schemas.warehouse import (
    OtherInboundCreate,
    OtherInboundItemCreate,
    OtherInboundItemResponse,
    OtherInboundUpdate,
    OtherOutboundCreate,
    OtherOutboundItemCreate,
    OtherOutboundItemEditLine,
    OtherOutboundItemResponse,
    OtherOutboundUpdate,
    OtherOutboundWithItemsResponse,
)
from apps.kuaizhizao.services import warehouse_service as ws
from infra.exceptions.exceptions import BusinessLogicError


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    """最小的 filter() 替身：自身可 await，update / all / values_list 记录调用。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        return len(self.rows)

    async def delete(self):
        return len(self.rows)

    async def all(self):
        return list(self.rows)

    async def values_list(self, *args: Any, **kwargs: Any):
        return [getattr(row, "line_no", None) for row in self.rows]


def _material(material_id: int = 11) -> SimpleNamespace:
    return SimpleNamespace(
        id=material_id,
        main_code=f"M{material_id}",
        code=f"M{material_id}",
        name=f"物料{material_id}",
        base_unit="个",
        batch_managed=False,
        serial_managed=False,
    )


def _header_stub(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=9001,
        tenant_id=1,
        inbound_code="OI9001",
        outbound_code="OO9001",
        reason_type="其他",
        reason_desc=None,
        warehouse_id=5,
        warehouse_name="一号仓",
        status="待入库",
        review_status="待审核",
        total_quantity=Decimal(0),
        total_amount=Decimal(0),
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
        receipt_time=None,
        receiver_id=None,
        receiver_name=None,
        department_id=None,
        department_name=None,
        notes=None,
        attachments=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.fixture
def inbound_create_env():
    """建单路径的外围依赖全部打桩；返回 (service, 记录器)。"""

    def _setup(stack: ExitStack, *, department: Optional[Dict[str, Any]] = None):
        tx = _FakeTx()
        stack.enter_context(
            patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: tx)
        )
        stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
        stack.enter_context(patch.object(ws, "reuse_or_begin_transaction", lambda: tx))
        stack.enter_context(patch.object(ws, "in_transaction", lambda: tx))

        rec: Dict[str, Any] = {"lines": [], "department_calls": []}

        async def _create(**kwargs: Any):
            rec["header"] = dict(kwargs)
            return _header_stub(**{k: v for k, v in kwargs.items() if k not in ("created_by_name", "updated_by_name")})

        stack.enter_context(patch.object(ws.OtherInbound, "create", new=_create))
        stack.enter_context(patch.object(ws.OtherInbound, "get", new=AsyncMock(return_value=_header_stub())))
        stack.enter_context(
            patch.object(ws.OtherInbound, "get_or_none", new=AsyncMock(return_value=_header_stub()))
        )
        header_rows = _Rows()
        stack.enter_context(patch.object(ws.OtherInbound, "filter", new=lambda *a, **k: header_rows))
        rec["header_rows"] = header_rows

        async def _bulk(rows: List[Any]):
            rec["lines"] = list(rows)

        stack.enter_context(patch.object(ws.OtherInboundItem, "bulk_create", new=_bulk))
        item_rows = _Rows()
        stack.enter_context(patch.object(ws.OtherInboundItem, "filter", new=lambda *a, **k: item_rows))
        rec["item_rows"] = item_rows
        stack.enter_context(
            patch.object(
                ws,
                "_load_document_line_materials",
                new=AsyncMock(return_value={11: _material(11), 12: _material(12)}),
            )
        )
        stack.enter_context(
            patch.object(ws, "_get_warehouse_policy_flags", new=AsyncMock(return_value=(False, False)))
        )
        stack.enter_context(
            patch.object(ws, "_load_active_warehouses_by_ids", new=AsyncMock(return_value={5: "一号仓", 6: "二号仓"}))
        )
        stack.enter_context(
            patch.object(ws, "_warehouse_name_from_loaded", new=lambda loaded, wh_id, name: f"仓{wh_id}")
        )
        stack.enter_context(patch.object(ws, "_resolve_line_location_into_mapping", new=AsyncMock()))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.batch_serial_helper.ensure_batch_no_for_item",
                new=AsyncMock(return_value=None),
            )
        )

        async def _department(*, department_id: Any, staff_user_id: Any, fallback_user_id: Any) -> Dict[str, Any]:
            rec["department_calls"].append(
                {"department_id": department_id, "staff_user_id": staff_user_id, "fallback_user_id": fallback_user_id}
            )
            return dict(department or {"department_id": 7, "department_name": "仓储部"})

        stack.enter_context(patch.object(ws, "resolve_department_snapshot", new=_department))
        stack.enter_context(
            patch.object(
                ws,
                "snapshot_department_field",
                new=AsyncMock(return_value={"department_id": 8, "department_name": "生产部"}),
            )
        )
        # 金蝶集成开关：整组跑时别的用例会把「已配置」留在进程缓存里，这里恒按未配置处理
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.kingdee_warehouse_write_hooks."
                "warehouse_kingdee_integration_configured",
                new=AsyncMock(return_value=False),
            )
        )

        service = ws.OtherInboundService()
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})
        service.generate_code = AsyncMock(return_value="OI9001")
        service.business_config_service.check_node_enabled = AsyncMock(return_value=True)
        return service, rec

    return _setup


def _inbound_line(material_id: int = 11, **overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        inbound_quantity=5,
        warehouse_id=5,
    )
    base.update(overrides)
    return base


# ───────── 其他入库：建单 / 保存 ─────────


def test_other_inbound_create_numbers_lines_and_keeps_production_date(inbound_create_env):
    with ExitStack() as stack:
        service, rec = inbound_create_env(stack)
        import asyncio

        data = OtherInboundCreate(
            reason_type="其他",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[
                _inbound_line(11, production_date=date(2026, 11, 20), batch_number="B1"),
                _inbound_line(12, production_date=date(2026, 11, 21)),
                _inbound_line(11),
            ],
        )
        result = asyncio.run(service.create_other_inbound(1, data, created_by=3))

    assert [row.line_no for row in rec["lines"]] == [1, 2, 3]
    assert [row.production_date for row in rec["lines"]] == [
        date(2026, 11, 20),
        date(2026, 11, 21),
        None,
    ]
    # 请求体没带行号 / 生产日期以外的快照照常落到行上
    assert rec["lines"][0].batch_number == "B1"
    assert result.total_quantity == 0


def test_other_inbound_create_honors_explicit_line_no(inbound_create_env):
    with ExitStack() as stack:
        service, rec = inbound_create_env(stack)
        import asyncio

        data = OtherInboundCreate(
            reason_type="其他",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[_inbound_line(11, line_no=30), _inbound_line(12)],
        )
        asyncio.run(service.create_other_inbound(1, data, created_by=3))

    assert [row.line_no for row in rec["lines"]] == [30, 2]


def test_other_inbound_create_department_defaults_to_creator(inbound_create_env):
    with ExitStack() as stack:
        service, rec = inbound_create_env(stack)
        import asyncio

        data = OtherInboundCreate(
            reason_type="其他",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[_inbound_line(11)],
        )
        asyncio.run(service.create_other_inbound(1, data, created_by=3))

    assert rec["department_calls"] == [{"department_id": None, "staff_user_id": None, "fallback_user_id": 3}]
    assert rec["header"]["department_id"] == 7
    assert rec["header"]["department_name"] == "仓储部"


def test_other_inbound_create_explicit_department_overrides_page_name(inbound_create_env):
    with ExitStack() as stack:
        service, rec = inbound_create_env(stack, department={"department_id": 7, "department_name": "仓储部"})
        import asyncio

        data = OtherInboundCreate(
            reason_type="其他",
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=7,
            department_name="页面传的旧名字",
            items=[_inbound_line(11)],
        )
        asyncio.run(service.create_other_inbound(1, data, created_by=3))

    assert rec["department_calls"][0]["department_id"] == 7
    # 名称以部门主数据为准，不采用页面传来的名称
    assert rec["header"]["department_id"] == 7
    assert rec["header"]["department_name"] == "仓储部"


def test_other_inbound_update_renumbers_lines_and_snapshots_department(inbound_create_env):
    with ExitStack() as stack:
        service, rec = inbound_create_env(stack)
        import asyncio

        data = OtherInboundUpdate(
            reason_type="其他",
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=8,
            department_name="页面传的名字",
            items=[_inbound_line(11, line_no=9), _inbound_line(12, production_date=date(2026, 12, 1))],
        )
        asyncio.run(service.update_other_inbound(1, 9001, data, updated_by=3))

    assert [row.line_no for row in rec["lines"]] == [9, 2]
    assert rec["lines"][1].production_date == date(2026, 12, 1)
    header_update = rec["header_rows"].updates[0]
    assert header_update["department_id"] == 8
    assert header_update["department_name"] == "生产部"


# ───────── 其他入库：冲减口径 ─────────


def _reverse_env(stack: ExitStack, items: List[Any]) -> Dict[str, Any]:
    rows = _Rows(items)
    stack.enter_context(patch.object(ws.OtherInboundItem, "filter", new=lambda *a, **k: rows))
    stack.enter_context(patch.object(ws, "_load_materials_by_ids", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(
            ws,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(quantity=Decimal("5"), base_quantity=None),
        )
    )
    stack.enter_context(
        patch.object(ws, "_inventory_posting_call_kwargs", new=lambda posting: {"quantity": posting.quantity})
    )
    decrease = AsyncMock(return_value=True)
    stack.enter_context(
        patch("apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic", new=decrease)
    )
    return {"decrease": decrease}


def _stored_line(line_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        material_id=11,
        material_code="M11",
        inbound_quantity=Decimal("5"),
        material_unit="个",
        warehouse_id=5,
        warehouse_name=None,
        location_id=None,
        location_code=None,
        batch_number="B1",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def test_reverse_uses_line_warehouse_and_location_not_header():
    import asyncio

    with ExitStack() as stack:
        env = _reverse_env(
            stack,
            [
                _stored_line(1, warehouse_id=6, location_id=77, location_code="A-01"),
                _stored_line(2, warehouse_id=5),
            ],
        )
        header = _header_stub(warehouse_id=5)
        asyncio.run(
            ws._reverse_other_inbound_stock_by_lines(
                1,
                header,
                source_type="other_inbound_revoke",
                movement_type="other_inbound_withdraw",
                operator_id=3,
                with_idempotency_key=True,
            )
        )

    assert env["decrease"].await_count == 2
    first, second = (call.kwargs for call in env["decrease"].await_args_list)
    # 行仓库与表头不同：按行仓库冲减
    assert first["warehouse_id"] == 6
    assert second["warehouse_id"] == 5
    # 选了库位的行只扣该库位台账，并带库位；没选库位的行不带 location_id
    assert first["location_id"] == 77
    assert first["location_code"] == "A-01"
    assert first["location_scoped"] is True
    assert "location_id" not in second
    assert second["location_scoped"] is False
    assert first["idempotency_key"] == "other_inbound:9001:revoke:1"


def test_reverse_without_idempotency_key_for_repair():
    import asyncio

    with ExitStack() as stack:
        env = _reverse_env(stack, [_stored_line(1)])
        asyncio.run(
            ws._reverse_other_inbound_stock_by_lines(
                1,
                _header_stub(),
                source_type="other_inbound_delete_cleanup",
                movement_type="other_outbound",
                operator_id=3,
                with_idempotency_key=False,
            )
        )

    kwargs = env["decrease"].await_args.kwargs
    assert "idempotency_key" not in kwargs
    assert "from_warehouse_id" not in kwargs
    assert kwargs["source_type"] == "other_inbound_delete_cleanup"


def test_reverse_blocks_when_line_warehouse_missing():
    import asyncio

    with ExitStack() as stack:
        env = _reverse_env(stack, [_stored_line(1, warehouse_id=None)])
        with pytest.raises(BusinessLogicError, match="未选择入库仓库"):
            asyncio.run(
                ws._reverse_other_inbound_stock_by_lines(
                    1,
                    _header_stub(),
                    source_type="other_inbound_revoke",
                    movement_type="other_inbound_withdraw",
                    operator_id=3,
                    with_idempotency_key=True,
                )
            )

    env["decrease"].assert_not_awaited()


# ───────── 其他入库：确认过账 ─────────


def _confirm_env(stack: ExitStack, items: List[Any]) -> Dict[str, Any]:
    """确认入库路径的外围依赖全部打桩；返回 service、表头 update 记录与库存加账桩。"""
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(ws, "reuse_or_begin_transaction", lambda: _FakeTx()))
    stack.enter_context(
        patch.object(ws.OtherInbound, "get_or_none", new=AsyncMock(return_value=_header_stub()))
    )
    stack.enter_context(patch.object(ws.OtherInbound, "get", new=AsyncMock(return_value=_header_stub())))
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.OtherInbound, "filter", new=lambda *a, **k: header_rows))
    item_rows = _Rows(items)
    stack.enter_context(patch.object(ws.OtherInboundItem, "filter", new=lambda *a, **k: item_rows))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub.assert_inbound_hub_capability",
            new=MagicMock(),
        )
    )
    stack.enter_context(
        patch("apps.master_data.models.material.Material.get_or_none", new=AsyncMock(return_value=None))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.batch_serial_helper.ensure_batch_no_for_item",
            new=AsyncMock(return_value=None),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.batch_serial_helper.ensure_serial_nos_for_item",
            new=AsyncMock(return_value=None),
        )
    )
    stack.enter_context(patch.object(ws, "_load_materials_by_ids", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(
            ws,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(quantity=Decimal("5"), base_quantity=None),
        )
    )
    stack.enter_context(
        patch.object(ws, "_inventory_posting_call_kwargs", new=lambda posting: {"quantity": posting.quantity})
    )
    stack.enter_context(
        patch.object(
            ws,
            "resolve_department_snapshot",
            new=AsyncMock(return_value={"department_id": 8, "department_name": "仓储部"}),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.inbound_confirm_helper.resolve_inbound_confirm_receiver",
            new=AsyncMock(return_value=(3, "张三")),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.inbound_confirm_helper.resolve_inbound_posting_business_time",
            new=lambda data, existing_time: datetime(2026, 12, 6, 9, 0, 0),
        )
    )
    increase = AsyncMock(return_value=True)
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic",
            new=increase,
        )
    )
    stack.enter_context(
        patch.object(ws, "require_finance_orm", new=MagicMock(side_effect=ImportError("stub")))
    )
    stack.enter_context(
        patch(
            "core.services.integration.document_push_silent.maybe_silent_push_after_audit",
            new=AsyncMock(return_value=None),
        )
    )
    service = ws.OtherInboundService()
    service.get_user_name = AsyncMock(return_value="张三")
    return {"service": service, "header_rows": header_rows, "increase": increase}


def test_confirm_posts_by_line_warehouse_with_line_production_date():
    import asyncio

    items = [
        _stored_line(1, warehouse_id=6, production_date=date(2026, 10, 1), expiry_date=date(2027, 10, 1)),
        _stored_line(2, warehouse_id=5),
    ]
    with ExitStack() as stack:
        env = _confirm_env(stack, items)
        asyncio.run(env["service"].confirm_inbound(1, 9001, confirmed_by=3))

    increase = env["increase"]
    header_rows = env["header_rows"]
    assert increase.await_count == 2
    first, second = (call.kwargs for call in increase.await_args_list)
    assert first["warehouse_id"] == 6
    assert second["warehouse_id"] == 5
    # 行上录了生产日期：台账生产日期用行上的；没录按入库日
    assert first["ledger_production_date"] == date(2026, 10, 1)
    assert first["ledger_expiry_date"] == date(2027, 10, 1)
    assert second["ledger_production_date"] == date(2026, 12, 6)
    # 建单时没落部门：确认时取入库人所在部门
    assert header_rows.updates[0]["department_id"] == 8
    assert header_rows.updates[0]["department_name"] == "仓储部"


def test_confirm_blocks_when_line_warehouse_missing():
    import asyncio

    with ExitStack() as stack:
        env = _confirm_env(stack, [_stored_line(1, warehouse_id=None)])
        with pytest.raises(BusinessLogicError, match="未选择入库仓库"):
            asyncio.run(env["service"].confirm_inbound(1, 9001, confirmed_by=3))

    env["increase"].assert_not_awaited()


# ───────── 其他出库 ─────────


def _outbound_create_env(stack: ExitStack) -> Dict[str, Any]:
    tx = _FakeTx()
    stack.enter_context(patch.object(ws, "in_transaction", lambda: tx))
    rec: Dict[str, Any] = {"lines": []}

    async def _create(**kwargs: Any):
        rec["header"] = dict(kwargs)
        return _header_stub(**{k: v for k, v in kwargs.items() if k not in ("created_by_name", "updated_by_name")})

    stack.enter_context(patch.object(ws.OtherOutbound, "create", new=_create))
    stack.enter_context(patch.object(ws.OtherOutbound, "get", new=AsyncMock(return_value=_header_stub())))
    stack.enter_context(patch.object(ws.OtherOutbound, "filter", new=lambda *a, **k: _Rows()))

    async def _bulk(rows: List[Any]):
        rec["lines"] = list(rows)

    stack.enter_context(patch.object(ws.OtherOutboundItem, "bulk_create", new=_bulk))
    stack.enter_context(
        patch.object(
            ws,
            "_load_document_line_materials",
            new=AsyncMock(return_value={11: _material(11), 12: _material(12)}),
        )
    )
    stack.enter_context(patch.object(ws, "_load_unit_name_lookup", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(ws, "_get_warehouse_policy_flags", new=AsyncMock(return_value=(False, False)))
    )
    stack.enter_context(
        patch.object(ws, "_load_active_warehouses_by_ids", new=AsyncMock(return_value={5: "一号仓"}))
    )
    stack.enter_context(
        patch.object(ws, "_warehouse_name_from_loaded", new=lambda loaded, wh_id, name: f"仓{wh_id}")
    )
    stack.enter_context(patch.object(ws, "_load_warehouse_params", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(ws, "load_batch_date_snapshots", new=AsyncMock(return_value={}))
    )
    rec["batch_dates"] = {}
    batch_dates_mock = AsyncMock(side_effect=lambda tenant_id, keys: _resolve_batch_dates(rec, keys))
    stack.enter_context(patch.object(ws, "load_batch_date_snapshots", new=batch_dates_mock))
    stack.enter_context(patch.object(ws, "_resolve_line_location_into_mapping", new=AsyncMock()))
    stack.enter_context(patch.object(ws, "_validate_batch_serial_policy", new=AsyncMock()))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.kingdee_warehouse_operator_utils.sync_other_outbound_picker_operator_fields",
            new=AsyncMock(),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.constants.other_outbound_type.load_and_assert_other_outbound_type_materials",
            new=AsyncMock(),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.material_unit_utils.resolve_material_inventory_unit",
            new=lambda material: "个",
        )
    )
    stack.enter_context(patch.object(ws, "_canonical_material_unit", new=AsyncMock(return_value="个")))
    service = ws.OtherOutboundService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service.generate_code = AsyncMock(return_value="OO9001")
    service.business_config_service.check_node_enabled = AsyncMock(return_value=True)
    rec["service"] = service
    return rec


def _resolve_batch_dates(rec: Dict[str, Any], keys: Any) -> Dict[Any, Any]:
    """按用例预设的批号日期表回答（只回被问到且登记了的 (物料, 批号)）。"""
    table = rec.get("batch_dates") or {}
    wanted = {(int(m), str(b).strip()) for m, b in keys if m and b}
    return {key: value for key, value in table.items() if key in wanted}


def _outbound_line(material_id: int = 11, **overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        outbound_quantity=3,
        warehouse_id=5,
    )
    base.update(overrides)
    return base


def test_other_outbound_create_numbers_lines_and_keeps_production_date():
    import asyncio

    with ExitStack() as stack:
        rec = _outbound_create_env(stack)
        data = OtherOutboundCreate(
            reason_type="样品",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[
                _outbound_line(11, production_date=date(2026, 11, 2)),
                _outbound_line(12, line_no=20),
            ],
        )
        asyncio.run(rec["service"].create_other_outbound(1, data, created_by=3))

    assert [row.line_no for row in rec["lines"]] == [1, 20]
    assert [row.production_date for row in rec["lines"]] == [date(2026, 11, 2), None]


def test_other_outbound_create_snapshots_batch_dates():
    """行上没给生产日期 / 有效期：按所发批号从批号档案取快照；请求体显式给了的不动。"""
    import asyncio

    with ExitStack() as stack:
        rec = _outbound_create_env(stack)
        rec["batch_dates"] = {
            (11, "B1"): (date(2026, 10, 1), date(2027, 10, 1)),
            (12, "B2"): (date(2026, 10, 2), None),
        }
        data = OtherOutboundCreate(
            reason_type="样品",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[
                _outbound_line(11, batch_number="B1"),
                _outbound_line(11, batch_number="B1", production_date=date(2026, 9, 9)),
                _outbound_line(12, batch_number="B2"),
            ],
        )
        asyncio.run(rec["service"].create_other_outbound(1, data, created_by=3))

    first, second, third = rec["lines"]
    assert (first.production_date, first.expiry_date) == (date(2026, 10, 1), date(2027, 10, 1))
    # 显式给的生产日期保留，有效期仍按批号补上
    assert (second.production_date, second.expiry_date) == (date(2026, 9, 9), date(2027, 10, 1))
    assert (third.production_date, third.expiry_date) == (date(2026, 10, 2), None)


def test_other_outbound_split_lines_continue_line_no():
    import asyncio

    created: List[Dict[str, Any]] = []
    stored = SimpleNamespace(
        id=1,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_spec=None,
        material_unit="个",
        unit_price=Decimal("2"),
        warehouse_id=5,
        warehouse_name="一号仓",
        location_id=None,
        location_code=None,
        expiry_date=None,
        production_date=date(2026, 11, 2),
        status="待出库",
        notes=None,
    )
    rows = _Rows([SimpleNamespace(line_no=1), SimpleNamespace(line_no=3)])

    async def _create(**kwargs: Any):
        created.append(dict(kwargs))
        return SimpleNamespace(id=99, **kwargs)

    with ExitStack() as stack:
        stack.enter_context(patch.object(ws.OtherOutboundItem, "filter", new=lambda *a, **k: rows))
        stack.enter_context(patch.object(ws.OtherOutboundItem, "get", new=AsyncMock(return_value=stored)))
        stack.enter_context(patch.object(ws.OtherOutboundItem, "create", new=_create))
        stack.enter_context(patch.object(ws, "_document_line_dual_quantity_write_kwargs", new=lambda item: {}))
        stack.enter_context(
            patch.object(
                ws,
                "load_batch_date_snapshots",
                new=AsyncMock(
                    return_value={
                        (11, "B1"): (date(2026, 10, 1), date(2027, 10, 1)),
                        (11, "B2"): (date(2026, 10, 2), None),
                    }
                ),
            )
        )
        service = ws.OtherOutboundService()
        asyncio.run(
            service._split_other_outbound_item_for_batch_allocations(
                tenant_id=1,
                outbound_id=9001,
                item=stored,
                cleaned_allocs=[("B1", Decimal("1")), ("B2", Decimal("1")), ("B3", Decimal("1"))],
                target_qty=Decimal("3"),
                item_update={},
            )
        )

    # 原行行号不动，拆出的行排在单据末尾顺延
    assert "line_no" not in rows.updates[0]
    assert [row["line_no"] for row in created] == [4, 5]
    assert [row["batch_number"] for row in created] == ["B2", "B3"]
    # 首行与拆出行的生产日期 / 有效期各按自己的批号取
    assert (rows.updates[0]["production_date"], rows.updates[0]["expiry_date"]) == (
        date(2026, 10, 1),
        date(2027, 10, 1),
    )
    assert [(row["production_date"], row["expiry_date"]) for row in created] == [
        (date(2026, 10, 2), None),
        (None, None),
    ]


def test_load_batch_date_snapshots_prefers_rows_with_dates():
    """同一批号多行：生产日期 / 有效期取有值的那行；物料或批号不匹配的行不返回。"""
    import asyncio

    from apps.kuaizhizao.utils.document_batch_snapshot import load_batch_date_snapshots

    class _Query:
        def order_by(self, *args: Any, **kwargs: Any):
            return self

        async def values_list(self, *args: Any, **kwargs: Any):
            return [
                (11, "B1", None, None),
                (11, "B1", date(2026, 10, 1), None),
                (11, "B1", None, date(2027, 10, 1)),
                (11, "B9", date(2020, 1, 1), None),
                (99, "B1", date(2020, 1, 1), None),
            ]

    with patch("apps.master_data.models.material_batch.MaterialBatch.filter", new=lambda *a, **k: _Query()):
        result = asyncio.run(load_batch_date_snapshots(1, [(11, "B1"), (11, None), (0, "B1")]))

    assert result == {(11, "B1"): (date(2026, 10, 1), date(2027, 10, 1))}


def test_other_outbound_edit_line_accepts_production_date():
    line = OtherOutboundItemEditLine(id=1, production_date=date(2026, 11, 5))
    assert line.production_date == date(2026, 11, 5)
    assert "production_date" in line.model_fields_set


def test_other_outbound_confirm_blocks_when_line_warehouse_missing():
    import asyncio

    header = _header_stub(status="待出库")
    detail = OtherOutboundWithItemsResponse.model_validate(header)
    detail.items = [
        OtherOutboundItemResponse.model_validate(
            SimpleNamespace(
                id=1,
                tenant_id=1,
                outbound_id=9001,
                created_at=header.created_at,
                updated_at=header.updated_at,
                line_no=1,
                material_id=11,
                material_code="M11",
                material_name="物料11",
                material_unit="个",
                outbound_quantity=3,
                unit_price=0,
                total_amount=0,
                warehouse_id=None,
                status="待出库",
            )
        )
    ]
    with ExitStack() as stack:
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub.assert_outbound_hub_capability",
                new=MagicMock(),
            )
        )
        service = ws.OtherOutboundService()
        service.get_other_outbound_by_id = AsyncMock(return_value=detail)
        with pytest.raises(BusinessLogicError, match="未选择出库仓库"):
            asyncio.run(service.confirm_outbound(1, 9001, confirmed_by=3))


def test_item_responses_expose_line_number():
    header = _header_stub()
    inbound_item = OtherInboundItemResponse.model_validate(
        SimpleNamespace(
            id=1,
            tenant_id=1,
            inbound_id=9001,
            created_at=header.created_at,
            updated_at=header.updated_at,
            line_no=7,
            material_id=11,
            material_code="M11",
            material_name="物料11",
            material_unit="个",
            inbound_quantity=5,
            unit_price=0,
            total_amount=0,
            warehouse_id=5,
            status="待入库",
            production_date=date(2026, 11, 20),
        )
    )
    assert inbound_item.line_no == 7
    assert inbound_item.production_date == date(2026, 11, 20)


def test_inbound_item_schema_accepts_optional_line_number():
    item = OtherInboundItemCreate(
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        inbound_quantity=5,
        warehouse_id=5,
        line_no=3,
    )
    assert item.line_no == 3
    assert OtherInboundItemCreate(
        material_id=11, material_code="M11", material_name="物料11", material_unit="个", inbound_quantity=5, warehouse_id=5
    ).line_no is None


def test_outbound_update_schema_keeps_edit_lines():
    payload = OtherOutboundUpdate(
        reason_type="样品",
        warehouse_id=5,
        warehouse_name="一号仓",
        items=[{"id": 1, "production_date": "2026-11-05"}],
    )
    assert payload.items[0].production_date == date(2026, 11, 5)
