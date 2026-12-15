"""库存调拨字段随单携带（内存桩，不依赖数据库）。

批次 3 仓储必填项：调拨明细记录行号与所调批号的生产日期 / 有效期快照；表头记录部门；
附件此前接口收了、服务没落库；明细双计量建单时没写。执行调拨按行上的调出 / 调入库位过账
（库内移位此前只按仓库过账，库位没动），双计量与批号有效期带到调入仓台账。
"""

from __future__ import annotations

from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

from apps.kuaizhizao.schemas.inventory_transfer import (
    InventoryTransferCreateWithItems,
    InventoryTransferItemInput,
    InventoryTransferItemUpdate,
    InventoryTransferUpdate,
)
from apps.kuaizhizao.services import inventory_transfer_service as ts


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.filters: List[Dict[str, Any]] = []

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()

    def select_for_update(self):
        return self

    async def first(self):
        return self.rows[0] if self.rows else None

    async def all(self):
        return list(self.rows)

    async def values_list(self, *args: Any, **kwargs: Any):
        return [getattr(row, "line_no", None) for row in self.rows]


def _material() -> SimpleNamespace:
    return SimpleNamespace(id=11, main_code="M11", code="M11", name="物料11", base_unit="个")


def _transfer_stub(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=7001,
        tenant_id=1,
        code="TR7001",
        from_warehouse_id=5,
        from_warehouse_name="一号仓",
        to_warehouse_id=6,
        to_warehouse_name="二号仓",
        status="draft",
        department_id=None,
        department_name=None,
        attachments=None,
        transfer_date=datetime(2026, 12, 6, 8, 0, 0),
        created_by=3,
    )
    base.update(overrides)
    stub = SimpleNamespace(**base)

    async def _save():
        return None

    stub.save = _save
    return stub


def _line_input(**overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        quantity=Decimal("5"),
        from_warehouse_id=5,
        to_warehouse_id=6,
    )
    base.update(overrides)
    return base


def _create_env(stack: ExitStack, *, batch_dates: Optional[Dict[Any, Any]] = None) -> Dict[str, Any]:
    stack.enter_context(patch.object(ts, "in_transaction", lambda: _FakeTx()))
    rec: Dict[str, Any] = {"lines": [], "department_calls": []}

    async def _create_header(**kwargs: Any):
        rec["header"] = dict(kwargs)
        return _transfer_stub(**{k: v for k, v in kwargs.items() if k in ("attachments", "department_id", "department_name")})

    stack.enter_context(patch.object(ts.InventoryTransfer, "create", new=_create_header))

    async def _create_line(**kwargs: Any):
        rec["lines"].append(SimpleNamespace(id=len(rec["lines"]) + 1, **kwargs))
        return rec["lines"][-1]

    stack.enter_context(patch.object(ts.InventoryTransferItem, "create", new=_create_line))
    stack.enter_context(
        patch("apps.master_data.models.material.Material.get_or_none", new=AsyncMock(return_value=_material()))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service._resolve_material_snapshot_fields",
            new=lambda material, item_data: ("M11", "物料11", "个", None),
        )
    )
    stack.enter_context(patch.object(ts.InventoryTransferItem, "filter", new=lambda *a, **k: _Rows()))
    stats_target = _transfer_stub()
    saved_stats: List[Any] = []

    async def _save_stats():
        saved_stats.append(stats_target)

    stats_target.save = _save_stats
    stack.enter_context(patch.object(ts.InventoryTransfer, "get", new=AsyncMock(return_value=stats_target)))
    stack.enter_context(
        patch.object(
            ts,
            "load_batch_date_snapshots",
            new=AsyncMock(return_value=dict(batch_dates or {})),
        )
    )

    async def _department(*, department_id: Any, staff_user_id: Any, fallback_user_id: Any) -> Dict[str, Any]:
        rec["department_calls"].append({"department_id": department_id, "fallback_user_id": fallback_user_id})
        return {"department_id": 7, "department_name": "仓储部"}

    stack.enter_context(patch.object(ts, "resolve_department_snapshot", new=_department))
    service = ts.InventoryTransferService()
    service.business_config_service.check_node_enabled = AsyncMock(return_value=True)
    service.generate_code = AsyncMock(return_value="TR7001")
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service._to_transfer_response = lambda transfer: SimpleNamespace(id=transfer.id)
    rec["service"] = service
    return rec


def test_create_numbers_lines_and_keeps_attachments_department_and_dual_quantity():
    import asyncio

    with ExitStack() as stack:
        rec = _create_env(stack)
        data = InventoryTransferCreateWithItems(
            from_warehouse_id=5,
            from_warehouse_name="一号仓",
            to_warehouse_id=6,
            to_warehouse_name="二号仓",
            transfer_date=datetime(2026, 12, 6, 8, 0, 0),
            attachments=[{"name": "a.png", "uuid": "u1"}],
            items=[
                _line_input(aux_quantity=Decimal("2"), aux_unit="箱", unit_conversion_rate=Decimal("2.5")),
                _line_input(line_no=12),
            ],
        )
        asyncio.run(rec["service"].create_inventory_transfer(1, data, created_by=3))

    assert [row.line_no for row in rec["lines"]] == [1, 12]
    # 双计量三字段此前建单时没写
    assert (rec["lines"][0].aux_quantity, rec["lines"][0].aux_unit) == (Decimal("2"), "箱")
    assert rec["lines"][0].unit_conversion_rate == Decimal("2.5")
    # 附件此前没落库
    assert rec["header"]["attachments"] == [{"name": "a.png", "uuid": "u1"}]
    assert rec["department_calls"] == [{"department_id": None, "fallback_user_id": 3}]
    assert rec["header"]["department_id"] == 7
    assert rec["header"]["department_name"] == "仓储部"


def test_create_snapshots_batch_dates_unless_line_gives_them():
    import asyncio

    with ExitStack() as stack:
        rec = _create_env(
            stack,
            batch_dates={
                (11, "B1"): (date(2026, 10, 1), date(2027, 10, 1)),
                (11, "B2"): (date(2026, 10, 2), None),
            },
        )
        data = InventoryTransferCreateWithItems(
            from_warehouse_id=5,
            from_warehouse_name="一号仓",
            to_warehouse_id=6,
            to_warehouse_name="二号仓",
            transfer_date=datetime(2026, 12, 6, 8, 0, 0),
            items=[
                _line_input(batch_no="B1"),
                _line_input(batch_no="B1", production_date=date(2026, 9, 9)),
                _line_input(batch_no="B2"),
            ],
        )
        asyncio.run(rec["service"].create_inventory_transfer(1, data, created_by=3))

    first, second, third = rec["lines"]
    assert (first.production_date, first.expiry_date) == (date(2026, 10, 1), date(2027, 10, 1))
    assert (second.production_date, second.expiry_date) == (date(2026, 9, 9), date(2027, 10, 1))
    assert (third.production_date, third.expiry_date) == (date(2026, 10, 2), None)


def test_update_saves_attachments_and_snapshots_department():
    import asyncio

    transfer = _transfer_stub(department_id=7, department_name="仓储部")
    saved: List[SimpleNamespace] = []

    async def _save():
        saved.append(transfer)

    transfer.save = _save
    with ExitStack() as stack:
        stack.enter_context(patch.object(ts, "in_transaction", lambda: _FakeTx()))
        stack.enter_context(
            patch.object(ts.InventoryTransfer, "get_or_none", new=AsyncMock(return_value=transfer))
        )
        stack.enter_context(
            patch.object(ts, "snapshot_department_field", new=AsyncMock(return_value={"department_id": 8, "department_name": "生产部"}))
        )
        service = ts.InventoryTransferService()
        service.get_user_info = AsyncMock(return_value={"name": "改单人"})
        service._to_transfer_response = lambda transfer: SimpleNamespace(id=transfer.id)
        asyncio.run(
            service.update_inventory_transfer(
                1,
                7001,
                InventoryTransferUpdate(
                    attachments=[{"name": "b.png", "uuid": "u2"}],
                    department_id=8,
                    department_name="页面传的名字",
                ),
                updated_by=4,
            )
        )

    assert transfer.attachments == [{"name": "b.png", "uuid": "u2"}]
    assert (transfer.department_id, transfer.department_name) == (8, "生产部")
    assert len(saved) == 1


def test_item_update_follows_new_batch_dates_and_dual_quantity():
    import asyncio

    item = SimpleNamespace(
        id=31,
        uuid="u31",
        transfer_id=7001,
        tenant_id=1,
        status="pending",
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
        amount=Decimal("0"),
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        quantity=Decimal("5"),
        unit_price=Decimal("0"),
        batch_no="B1",
        production_date=date(2026, 10, 1),
        expiry_date=date(2027, 10, 1),
        line_no=1,
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
        from_warehouse_id=5,
        to_warehouse_id=6,
        from_storage_area_id=None,
        from_location_id=None,
        to_storage_area_id=None,
        to_location_id=None,
    )
    saved: List[Any] = []

    async def _save():
        saved.append(item)

    item.save = _save
    with ExitStack() as stack:
        stack.enter_context(patch.object(ts, "in_transaction", lambda: _FakeTx()))
        stack.enter_context(
            patch.object(ts.InventoryTransferItem, "get_or_none", new=AsyncMock(return_value=item))
        )
        stack.enter_context(
            patch.object(
                ts.InventoryTransfer,
                "get_or_none",
                new=AsyncMock(return_value=_transfer_stub(from_warehouse_id=5, to_warehouse_id=6)),
            )
        )
        stack.enter_context(
            patch.object(
                ts.InventoryTransferItem, "filter", new=lambda *a, **k: _Rows()
            )
        )
        stats_target = _transfer_stub()

        async def _save_stats():
            return None

        stats_target.save = _save_stats
        stack.enter_context(patch.object(ts.InventoryTransfer, "get", new=AsyncMock(return_value=stats_target)))
        stack.enter_context(
            patch.object(
                ts,
                "load_batch_date_snapshots",
                new=AsyncMock(return_value={(11, "B2"): (date(2026, 10, 2), None)}),
            )
        )
        service = ts.InventoryTransferService()
        service.get_user_info = AsyncMock(return_value={"name": "改单人"})
        asyncio.run(
            service.update_inventory_transfer_item(
                1,
                31,
                InventoryTransferItemUpdate(
                    batch_no="B2",
                    aux_quantity=Decimal("3"),
                    aux_unit="箱",
                ),
                updated_by=4,
            )
        )

    # 换了批号：日期跟着新批号走（新批号没有有效期就清空）
    assert (item.batch_no, item.production_date, item.expiry_date) == ("B2", date(2026, 10, 2), None)
    assert item.aux_quantity == Decimal("3") and item.aux_unit == "箱"


def _execute_env(stack: ExitStack, items: List[Any], transfer: Any) -> Dict[str, Any]:
    stack.enter_context(
        patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch.object(ts, "reuse_or_begin_transaction", lambda: _FakeTx()))
    stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
    header_rows = _Rows([transfer])
    stack.enter_context(patch.object(ts.InventoryTransfer, "filter", new=lambda *a, **k: header_rows))
    item_rows = _Rows(items)
    stack.enter_context(patch.object(ts.InventoryTransferItem, "filter", new=lambda *a, **k: item_rows))

    class _MaterialQuery:
        async def all(self):
            return [_material()]

    stack.enter_context(patch("apps.master_data.models.material.Material.filter", new=lambda *a, **k: _MaterialQuery()))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._get_warehouse_management_flags",
            new=AsyncMock(return_value=(True, True)),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._resolve_ledger_production_date",
            new=AsyncMock(return_value=None),
        )
    )
    stack.enter_context(
        patch.object(
            ts,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(quantity=Decimal("5"), aux=Decimal("2")),
        )
    )
    stack.enter_context(
        patch.object(
            ts,
            "_inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.quantity, "base_quantity": posting.quantity, "aux_quantity_delta": posting.aux},
        )
    )
    env: Dict[str, Any] = {}
    env["decrease"] = AsyncMock(return_value=True)
    env["increase"] = AsyncMock(return_value=True)
    stack.enter_context(
        patch("apps.kuaizhizao.services.inventory_service.InventoryService.decrease_stock", new=env["decrease"])
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.inventory_service.InventoryService.increase_stock", new=env["increase"])
    )
    service = ts.InventoryTransferService()
    service.get_user_info = AsyncMock(return_value={"name": "执行人"})
    service._to_transfer_response = lambda transfer: SimpleNamespace(id=transfer.id)
    env["service"] = service
    return env


def _pending_line(line_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        quantity=Decimal("5"),
        aux_quantity=Decimal("2"),
        from_warehouse_id=5,
        to_warehouse_id=6,
        from_storage_area_id=None,
        from_location_id=None,
        from_location_code=None,
        to_storage_area_id=None,
        to_location_id=None,
        to_location_code=None,
        batch_no=None,
        production_date=None,
        expiry_date=None,
        serial_numbers=None,
        status="pending",
    )
    base.update(overrides)
    line = SimpleNamespace(**base)

    async def _save():
        return None

    line.save = _save
    return line


def test_execute_posts_by_line_locations_with_dual_quantity_and_expiry():
    """库内移位：按行上的调出 / 调入库位扣减与加账；双计量与批号有效期带到调入仓。"""
    import asyncio

    with ExitStack() as stack:
        env = _execute_env(
            stack,
            [
                _pending_line(
                    1,
                    from_storage_area_id=1,
                    from_location_id=77,
                    from_location_code="A-01",
                    to_storage_area_id=2,
                    to_location_id=88,
                    to_location_code="B-01",
                    batch_no="B1",
                    production_date=date(2026, 10, 1),
                    expiry_date=date(2027, 10, 1),
                )
            ],
            _transfer_stub(from_warehouse_id=5, to_warehouse_id=5),
        )
        asyncio.run(env["service"].execute_inventory_transfer(1, 7001, executed_by=4))

    decrease = env["decrease"].await_args.kwargs
    increase = env["increase"].await_args.kwargs
    assert (decrease["location_id"], decrease["location_code"], decrease["location_scoped"]) == (77, "A-01", True)
    assert (increase["location_id"], increase["location_code"]) == (88, "B-01")
    assert decrease["aux_quantity_delta"] == Decimal("2") and increase["aux_quantity_delta"] == Decimal("2")
    assert increase["ledger_production_date"] == date(2026, 10, 1)
    assert increase["ledger_expiry_date"] == date(2027, 10, 1)


def test_execute_without_locations_stays_warehouse_level():
    import asyncio

    with ExitStack() as stack:
        env = _execute_env(stack, [_pending_line(1)], _transfer_stub())
        asyncio.run(env["service"].execute_inventory_transfer(1, 7001, executed_by=4))

    decrease = env["decrease"].await_args.kwargs
    increase = env["increase"].await_args.kwargs
    assert decrease["location_scoped"] is False and "location_id" not in decrease
    assert "location_id" not in increase
    # 没有批号日期：台账生产日期按调拨日期
    assert increase["ledger_production_date"] == date(2026, 12, 6)
    assert increase["ledger_expiry_date"] is None


def test_item_input_schema_accepts_line_number_and_dates():
    item = InventoryTransferItemInput(
        material_id=11,
        material_code="M11",
        material_name="物料11",
        quantity=Decimal("1"),
        line_no=4,
        production_date=date(2026, 10, 1),
        expiry_date=date(2027, 10, 1),
    )
    assert item.line_no == 4 and item.production_date == date(2026, 10, 1)
