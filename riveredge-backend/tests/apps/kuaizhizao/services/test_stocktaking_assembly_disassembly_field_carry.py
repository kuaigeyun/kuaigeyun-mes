"""盘点 / 组装 / 拆卸字段携带（内存桩，不依赖数据库）。

批次 3 仓储必填项：
- 三张单据表头记录部门（没传取制单人所在部门），附件落库；明细记录行号；
- 盘点快照行带上台账行的库位编码（定位键）、批次日期、单位、规格；完成盘点按库位调整对应台账行
  （adjust_inventory / _material_batch_adjust_set 支持 location_code）；
- 没记库位的旧盘点明细，遇到批次在本仓按库位分行记账时不再盲调，提示先补录库位；
- 组装 / 拆卸组件行记录单位 / 规格（没给取物料主数据）、仓库（没给取单头仓）与库位、副数量、批号日期快照；
  执行时按行单位换算库存单位数量、按行仓库与库位过账（此前直接拿行数量当库存数量、一律落单头仓、不带库位）。
"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from tortoise.exceptions import IntegrityError

from apps.kuaizhizao.schemas.assembly_order import (
    AssemblyOrderCreate,
    AssemblyOrderItemCreateInput,
    AssemblyOrderItemUpdate,
)
from apps.kuaizhizao.schemas.disassembly_order import (
    DisassemblyOrderCreate,
    DisassemblyOrderItemCreateInput,
    DisassemblyOrderItemUpdate,
)
from apps.kuaizhizao.schemas.stocktaking import StocktakingCreate, StocktakingItemCreate
from apps.kuaizhizao.services import assembly_order_service as asm
from apps.kuaizhizao.services import disassembly_order_service as dis
from apps.kuaizhizao.services import inventory_service as inv
from apps.kuaizhizao.services import stocktaking_service as stk
from apps.kuaizhizao.services.stocktaking_inventory_snapshot import build_inventory_snapshot
from infra.exceptions.exceptions import ValidationError


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    """最小的 filter() 替身：自身可 await，update / all / values_list / count 记录调用。"""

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

    async def all(self):
        return list(self.rows)

    async def count(self):
        return len(self.rows)

    async def values_list(self, *args: Any, **kwargs: Any):
        return [getattr(row, "line_no", None) for row in self.rows]


class _Saveable(SimpleNamespace):
    async def save(self, *args: Any, **kwargs: Any):
        return None


def _material(material_id: int, *, specification: str = "10*20", base_unit: str = "pcs") -> SimpleNamespace:
    return SimpleNamespace(
        id=material_id,
        specification=specification,
        base_unit=base_unit,
        inventory_unit=None,
        batch_managed=False,
    )


# ───────── 盘点：快照行带上库位 / 日期 / 单位 ─────────


def test_inventory_snapshot_keeps_ledger_row_identity():
    rows = [
        {
            "material_id": 11,
            "material_code": "M11",
            "material_name": "物料11",
            "material_spec": "10*20",
            "material_unit": "个",
            "warehouse_id": 5,
            "batch_no": "B1",
            "location_id": 77,
            "location_code": "A-01",
            "production_date": "2026-11-01T00:00:00+08:00",
            "expiry_date": "2027-11-01T00:00:00+08:00",
            "quantity": 8.0,
        },
        {
            "material_id": 11,
            "material_code": "M11",
            "material_name": "物料11",
            "material_spec": "10*20",
            "material_unit": "个",
            "warehouse_id": 5,
            "batch_no": "B1",
            "location_id": None,
            "location_code": "",
            "production_date": None,
            "expiry_date": None,
            "quantity": 3.0,
        },
    ]
    with patch(
        "apps.kuaizhizao.services.report_service.ReportService._load_inventory_rows",
        new=AsyncMock(return_value=rows),
    ):
        lines = asyncio.run(build_inventory_snapshot(1, 5, granularity="batch"))

    # 同一批次按库位分两行：快照行各自带库位编码（未分库位行是空串），不再合并成两行无库位的行
    assert [(line.location_id, line.location_code) for line in lines] == [(77, "A-01"), (None, "")]
    assert [line.book_quantity for line in lines] == [Decimal("8.0"), Decimal("3.0")]
    assert lines[0].production_date == date(2026, 11, 1)
    assert lines[0].expiry_date == date(2027, 11, 1)
    assert lines[0].material_unit == "个"
    assert lines[0].material_spec == "10*20"


def test_inventory_snapshot_material_granularity_has_no_location():
    rows = [
        {"material_id": 11, "material_code": "M11", "material_name": "物料11", "material_unit": "个",
         "warehouse_id": 5, "batch_no": "B1", "location_code": "A-01", "quantity": 8.0},
        {"material_id": 11, "material_code": "M11", "material_name": "物料11", "material_unit": "个",
         "warehouse_id": 5, "batch_no": "B2", "location_code": "B-01", "quantity": 2.0},
    ]
    with patch(
        "apps.kuaizhizao.services.report_service.ReportService._load_inventory_rows",
        new=AsyncMock(return_value=rows),
    ):
        lines = asyncio.run(build_inventory_snapshot(1, 5, granularity="material"))

    # 物料汇总行不对应具体台账行：库位为 None（区别于「未分库位」的空串）
    assert len(lines) == 1
    assert lines[0].location_code is None
    assert lines[0].book_quantity == Decimal("10.0")


# ───────── 盘点：建单 / 明细 / 完成盘点 ─────────


def _stocktaking_env(stack: ExitStack, *, department: Optional[Dict[str, Any]] = None):
    stack.enter_context(patch.object(stk, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(
        patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
    stack.enter_context(patch.object(stk, "reuse_or_begin_transaction", lambda: _FakeTx()))
    rec: Dict[str, Any] = {"items": [], "department_calls": []}

    async def _create(**kwargs: Any):
        rec["items"].append(dict(kwargs))
        return _Saveable(id=len(rec["items"]), **kwargs)

    stack.enter_context(patch.object(stk.StocktakingItem, "create", new=_create))
    stack.enter_context(
        patch.object(
            stk,
            "_load_document_line_materials",
            new=AsyncMock(return_value={11: _material(11), 12: _material(12)}),
        )
    )
    stack.enter_context(
        patch.object(
            stk,
            "_canonical_material_unit",
            new=AsyncMock(side_effect=lambda tenant_id, **kw: f"目录名({kw.get('unit') or '物料单位'})"),
        )
    )
    stack.enter_context(
        patch.object(stk, "_load_unit_name_lookup", new=AsyncMock(return_value=object()))
    )

    async def _department(*, department_id: Any, staff_user_id: Any, fallback_user_id: Any) -> Dict[str, Any]:
        rec["department_calls"].append(
            {"department_id": department_id, "staff_user_id": staff_user_id, "fallback_user_id": fallback_user_id}
        )
        return dict(department or {"department_id": None, "department_name": None})

    stack.enter_context(patch.object(stk, "resolve_department_snapshot", new=_department))

    service = stk.StocktakingService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service._resolve_book_quantity = AsyncMock(  # type: ignore[method-assign]
        side_effect=lambda **kwargs: kwargs["book_quantity"]
    )
    return service, rec


def test_stocktaking_create_snapshots_department_and_saves_attachments():
    with ExitStack() as stack:
        service, rec = _stocktaking_env(
            stack, department={"department_id": 2, "department_name": "仓储部"}
        )
        created: Dict[str, Any] = {}

        async def _create(**kwargs: Any):
            created.update(kwargs)
            return _Saveable(
                id=1,
                created_at=datetime(2026, 12, 6, 8, 0, 0),
                updated_at=datetime(2026, 12, 6, 8, 0, 0),
                **kwargs,
            )

        stack.enter_context(patch.object(stk.Stocktaking, "create", new=_create))
        service.business_config_service.check_node_enabled = AsyncMock(return_value=True)
        service.generate_code = AsyncMock(return_value="ST1")
        stack.enter_context(
            patch.object(stk, "_resolve_warehouse_name_by_id", new=AsyncMock(return_value="一号仓"))
        )
        data = StocktakingCreate(
            warehouse_id=5,
            stocktaking_date=datetime(2026, 12, 6, 8, 0, 0),
            attachments=[{"name": "a.pdf", "url": "u"}],
        )
        asyncio.run(service.create_stocktaking(1, data, created_by=3))

    assert rec["department_calls"] == [{"department_id": None, "staff_user_id": None, "fallback_user_id": 3}]
    assert created["department_id"] == 2
    assert created["department_name"] == "仓储部"
    # 附件此前收了但没落库
    assert created["attachments"] == [{"name": "a.pdf", "url": "u"}]


def test_stocktaking_items_carry_line_no_unit_spec_and_location():
    with ExitStack() as stack:
        service, rec = _stocktaking_env(stack)
        stocktaking = _Saveable(id=9001, warehouse_id=5)
        items = [
            StocktakingItemCreate(
                stocktaking_id=9001,
                material_id=11,
                material_code="M11",
                material_name="物料11",
                material_unit=None,
                warehouse_id=5,
                location_id=77,
                location_code="A-01",
                batch_no="B1",
                production_date=date(2026, 11, 1),
                expiry_date=date(2027, 11, 1),
                book_quantity=Decimal("8"),
            ),
            StocktakingItemCreate(
                stocktaking_id=9001,
                material_id=12,
                material_code="M12",
                material_name="物料12",
                warehouse_id=5,
                location_code="",
                book_quantity=Decimal("3"),
            ),
        ]
        line_rows = _Rows([SimpleNamespace(line_no=4)])
        stack.enter_context(
            patch.object(stk.StocktakingItem, "filter", new=lambda *a, **k: line_rows)
        )
        asyncio.run(service._create_stocktaking_items_internal(1, stocktaking, items, created_by=3))

    first, second = rec["items"]
    # 行号从已有最大行号顺延；单位取物料主数据并统一成目录名称；规格取物料主数据
    assert [first["line_no"], second["line_no"]] == [5, 6]
    assert first["material_unit"] == "目录名(物料单位)"
    assert first["material_spec"] == "10*20"
    assert first["location_id"] == 77
    assert first["location_code"] == "A-01"
    assert (first["production_date"], first["expiry_date"]) == (date(2026, 11, 1), date(2027, 11, 1))
    # 快照时未分库位的批次行：库位编码落空串（明确是无库位行）
    assert second["location_code"] == ""


def _item_stub(line_id: int = 1, **overrides: Any) -> _Saveable:
    base = dict(
        id=line_id,
        stocktaking_id=9001,
        material_id=11,
        material_code="M11",
        warehouse_id=5,
        batch_no="B1",
        book_quantity=Decimal("8"),
        actual_quantity=Decimal("6"),
        difference_quantity=Decimal("-2"),
        difference_amount=Decimal("-20"),
        unit_price=Decimal("10"),
        location_id=None,
        location_code="A-01",
        status="counted",
    )
    base.update(overrides)
    return _Saveable(**base)


def _complete_env(stack: ExitStack, items: List[Any], *, located_rows: int = 0):
    # complete_stocktaking 带 @serialize_stock_document：装饰器的事务与单据锁一并打桩
    stack.enter_context(
        patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
    stack.enter_context(patch.object(stk, "reuse_or_begin_transaction", lambda: _FakeTx()))
    stocktaking = _Saveable(
        **{
            **vars(
                _Saveable(
                    id=9001,
                    tenant_id=1,
                    uuid="u-9001",
                    code="ST9001",
                    warehouse_id=5,
                    warehouse_name="一号仓",
                    department_id=None,
                    department_name=None,
                    stocktaking_date=datetime(2026, 12, 6, 8, 0, 0),
                    stocktaking_type="full",
                    line_granularity="batch",
                    include_zero_stock=False,
                    status="in_progress",
                    total_items=len(items),
                    counted_items=len(items),
                    total_differences=0,
                    total_difference_amount=Decimal("0"),
                    remarks=None,
                    attachments=None,
                    approved_by=None,
                    approved_by_name=None,
                    approved_at=None,
                    completed_by=None,
                    completed_by_name=None,
                    completed_at=None,
                    created_by=3,
                    created_by_name="制单人",
                    updated_by=3,
                    updated_by_name="制单人",
                    created_at=datetime(2026, 12, 6, 8, 0, 0),
                    updated_at=datetime(2026, 12, 6, 8, 0, 0),
                )
            )
        }
    )
    lock_rows = _Rows([stocktaking])

    class _Lock:
        def select_for_update(self):
            return self

        async def first(self):
            return stocktaking

    stack.enter_context(patch.object(stk.Stocktaking, "filter", new=lambda *a, **k: _Lock()))
    stack.enter_context(patch.object(stk.StocktakingItem, "filter", new=lambda *a, **k: _Rows(items)))

    class _BatchQuery:
        def __init__(self):
            self.filters: Dict[str, Any] = {}

        def filter(self, **kwargs: Any):
            self.filters.update(kwargs)
            return self

        def exclude(self, **kwargs: Any):
            return self

        async def count(self):
            return located_rows

    batch_query = _BatchQuery()

    def _material_batch_filter(*args: Any, **kwargs: Any):
        batch_query.filters.update(kwargs)
        return batch_query

    stack.enter_context(
        patch("apps.master_data.models.material_batch.MaterialBatch.filter", new=_material_batch_filter)
    )
    adjust = AsyncMock(return_value=True)
    stack.enter_context(patch.object(inv.InventoryService, "adjust_inventory", new=adjust))
    # 财务成本回写不在本测试范围：require_pro_orm 抛错即跳过
    stack.enter_context(
        patch.object(stk, "require_pro_orm", new=MagicMock(side_effect=RuntimeError("pro orm off")))
    )
    service = stk.StocktakingService()
    service.get_user_info = AsyncMock(return_value={"name": "张三"})
    return service, {"adjust": adjust, "batch_query": batch_query}


def test_complete_stocktaking_adjusts_ledger_row_by_location():
    items = [_item_stub(1, location_code="A-01"), _item_stub(2, location_code="")]
    with ExitStack() as stack:
        service, rec = _complete_env(stack, items)
        asyncio.run(service.complete_stocktaking(1, 9001, completed_by=3))

    first, second = (call.kwargs for call in rec["adjust"].await_args_list)
    # 带库位的明细只调整该库位台账行；快照时未分库位的行按空串定位未分库位行
    assert first["location_code"] == "A-01"
    assert second["location_code"] == ""
    assert first["quantity"] == Decimal("6")


def test_complete_stocktaking_blocks_legacy_line_when_batch_is_split_by_location():
    with ExitStack() as stack:
        service, rec = _complete_env(stack, [_item_stub(1, location_code=None)], located_rows=2)
        with pytest.raises(ValidationError, match="未记录库位"):
            asyncio.run(service.complete_stocktaking(1, 9001, completed_by=3))

    rec["adjust"].assert_not_awaited()
    assert rec["batch_query"].filters["material_id"] == 11


def test_complete_stocktaking_legacy_line_still_adjusts_when_batch_not_location_split():
    with ExitStack() as stack:
        service, rec = _complete_env(stack, [_item_stub(1, location_code=None)], located_rows=0)
        asyncio.run(service.complete_stocktaking(1, 9001, completed_by=3))

    assert rec["adjust"].await_args.kwargs["location_code"] is None


def test_adjust_set_targets_ledger_row_by_location_code():
    captured: List[Dict[str, Any]] = []

    class _Query:
        def __init__(self, **kwargs: Any):
            captured.append(dict(kwargs))

        def select_for_update(self):
            return self

        def order_by(self, *args: Any, **kwargs: Any):
            return self

        async def first(self):
            return None

    with ExitStack() as stack:
        stack.enter_context(
            patch("apps.master_data.models.material_batch.MaterialBatch.filter", new=lambda **kwargs: _Query(**kwargs))
        )
        stack.enter_context(patch.object(inv, "in_transaction", lambda: _FakeTx()))
        stack.enter_context(
            patch(
                "apps.master_data.models.material_batch.MaterialBatch.create",
                new=AsyncMock(side_effect=IntegrityError("dup")),
            )
        )
        stack.enter_context(
            patch.object(
                inv.InventoryService, "_resolve_warehouse_name", new=AsyncMock(return_value="一号仓")
            )
        )
        material = SimpleNamespace(base_unit="个", units=None)
        stack.enter_context(
            patch(
                "apps.master_data.models.material.Material.get_or_none",
                new=AsyncMock(return_value=material),
            )
        )
        # 首次定位不到台账行 → 新增撞唯一键 → 按同一库位重新定位（仍未找到则抛出，交由调用方处理）
        with pytest.raises(IntegrityError):
            asyncio.run(
                inv.InventoryService._material_batch_adjust_set(
                    tenant_id=1,
                    material_id=11,
                    batch_no="B1",
                    quantity=Decimal("6"),
                    warehouse_id=5,
                    warehouse_name="一号仓",
                    location_code="A-01",
                )
            )

    assert captured[0]["location_code"] == "A-01"
    assert captured[1]["location_code"] == "A-01"  # 并发 insert 冲突后重新定位同一库位行


# ───────── 组装 / 拆卸 ─────────


def _order_stub(**overrides: Any) -> _Saveable:
    base = dict(
        id=7001,
        tenant_id=1,
        uuid="u-7001",
        code="ZZD7001",
        warehouse_id=5,
        warehouse_name="一号仓",
        department_id=None,
        department_name=None,
        status="draft",
        product_material_id=21,
        product_material_code="P21",
        product_material_name="成品21",
        total_quantity=Decimal("10"),
        total_items=0,
        product_batch_number=None,
        assembly_date=datetime(2026, 12, 6, 8, 0, 0),
        disassembly_date=datetime(2026, 12, 6, 8, 0, 0),
        assembly_template_id=None,
        assembly_template_code=None,
        remarks=None,
        attachments=None,
        executed_by=None,
        executed_by_name=None,
        executed_at=None,
        created_by=3,
        created_by_name="制单人",
        updated_by=3,
        updated_by_name="制单人",
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return _Saveable(**base)


def _component_line(**overrides: Any) -> _Saveable:
    base = dict(
        id=1,
        tenant_id=1,
        uuid="u-1",
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        quantity=Decimal("4"),
        unit_price=Decimal("1"),
        amount=Decimal("4"),
        aux_quantity=Decimal("2"),
        aux_unit="箱",
        unit_conversion_rate=Decimal("2"),
        batch_number="B1",
        warehouse_id=6,
        location_id=77,
        location_code="A-01",
        status="pending",
        remarks=None,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return _Saveable(**base)


_CONVERT = lambda **kwargs: SimpleNamespace(  # noqa: E731 - 测试桩
    quantity=Decimal("4"), base_quantity=Decimal("4")
)


def _component_env(stack: ExitStack, *, module: Any, order_model: Any, item_model: Any, fk_field: str):
    stack.enter_context(patch.object(module, "in_transaction", lambda: _FakeTx()))
    rec: Dict[str, Any] = {"items": [], "order": {}, "convert_calls": []}

    async def _create_item(**kwargs: Any):
        rec["items"].append(dict(kwargs))
        return _component_line(id=len(rec["items"]), **{k: v for k, v in kwargs.items() if k != "uuid"})

    stack.enter_context(patch.object(item_model, "create", new=_create_item))

    async def _create_order(**kwargs: Any):
        rec["order"] = dict(kwargs)
        return _order_stub(**{k: v for k, v in kwargs.items() if k != "uuid"})

    stack.enter_context(patch.object(order_model, "create", new=_create_order))

    async def _unit(tenant_id: int, **kwargs: Any):
        return f"目录名({kwargs.get('unit') or '物料单位'})"

    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service._canonical_material_unit", new=_unit)
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service._load_document_line_materials",
            new=AsyncMock(return_value={11: _material(11)}),
        )
    )
    # 服务模块按名字导入了这几个函数：打过账换算与物料批量加载的桩要打在服务模块的命名空间上
    stack.enter_context(
        patch.object(
            module,
            "_load_materials_by_ids",
            new=AsyncMock(return_value={11: _material(11), 21: _material(21)}),
        )
    )

    def _convert(**kwargs: Any):
        rec["convert_calls"].append(dict(kwargs))
        return _CONVERT()

    stack.enter_context(patch.object(module, "_convert_line_to_posting_quantities", new=_convert))
    stack.enter_context(
        patch.object(
            module,
            "_inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.quantity, "base_quantity": posting.base_quantity},
        )
    )
    rec["snapshots"] = []
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.assembly_line_fields.load_batch_date_snapshots",
            new=AsyncMock(
                side_effect=lambda tenant_id, keys: (
                    rec["snapshots"].append(list(keys)) or {(11, "B1"): (date(2026, 11, 1), date(2027, 11, 1))}
                )
            ),
        )
    )
    # 行仓库名称按仓库 id 解析（修改组件行时经 utils.assembly_line_fields 惰性导入）
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id",
            new=AsyncMock(side_effect=lambda tenant_id, warehouse_id, preferred_name=None: f"仓{warehouse_id}"),
        )
    )
    stack.enter_context(
        patch.object(
            module,
            "resolve_department_snapshot",
            new=AsyncMock(return_value={"department_id": 2, "department_name": "生产部"}),
        )
    )

    async def _inbound_location(
        tenant_id: int, warehouse_id: int, *, location_id: Any = None, location_code: Any = None,
        material_label: str = "", default_cache: Any = None,
    ):
        # 行上带了库位原样返回，没带按仓库给默认库位（1000 + 仓库 id）
        if location_id:
            return int(location_id), location_code or f"L{location_id}"
        return 1000 + int(warehouse_id), f"整仓-{warehouse_id}"

    stack.enter_context(
        patch.object(module, "resolve_inbound_posting_location", new=AsyncMock(side_effect=_inbound_location))
    )
    return rec


def test_assembly_order_saves_department_and_attachments_and_lines_carry_fields():
    with ExitStack() as stack:
        rec = _component_env(
            stack, module=asm, order_model=asm.AssemblyOrder, item_model=asm.AssemblyOrderItem, fk_field="assembly_order_id"
        )
        line_rows = _Rows([SimpleNamespace(line_no=2)])
        stack.enter_context(patch.object(asm.AssemblyOrderItem, "filter", new=lambda *a, **k: line_rows))
        service = asm.AssemblyOrderService()
        service.business_config_service.check_node_enabled = AsyncMock(return_value=True)
        service.generate_code = AsyncMock(return_value="ZZD1")
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})

        order_data = AssemblyOrderCreate(
            warehouse_id=5,
            warehouse_name="一号仓",
            assembly_date=datetime(2026, 12, 6, 8, 0, 0),
            product_material_id=21,
            product_material_code="P21",
            product_material_name="成品21",
            total_quantity=Decimal("10"),
            attachments=[{"name": "a.pdf", "url": "u"}],
        )
        asyncio.run(service.create_assembly_order(1, order_data, created_by=3))

        order = _order_stub()
        stack.enter_context(
            patch.object(asm.AssemblyOrder, "get_or_none", new=AsyncMock(return_value=order))
        )
        stack.enter_context(
            patch.object(asm.AssemblyOrder, "get", new=AsyncMock(return_value=order))
        )
        item_data = AssemblyOrderItemCreateInput(
            material_id=11,
            material_code="M11",
            material_name="物料11",
            quantity=Decimal("4"),
            batch_number="B1",
            warehouse_id=6,
            location_id=77,
            location_code="A-01",
            aux_quantity=Decimal("2"),
            aux_unit="箱",
            unit_conversion_rate=Decimal("2"),
        )
        asyncio.run(service.create_assembly_order_item(1, 7001, item_data, created_by=3))

    assert rec["order"]["department_id"] == 2
    assert rec["order"]["department_name"] == "生产部"
    assert rec["order"]["attachments"] == [{"name": "a.pdf", "url": "u"}]
    line = rec["items"][0]
    # 行号从已有最大行号顺延；单位 / 规格取物料主数据；仓库、库位、副数量、批号日期快照落到行上
    assert line["line_no"] == 3
    assert line["material_unit"] == "目录名(物料单位)"
    assert line["material_spec"] == "10*20"
    assert line["warehouse_id"] == 6
    assert line["location_id"] == 77
    assert line["location_code"] == "A-01"
    assert (line["aux_quantity"], line["aux_unit"]) == (Decimal("2"), "箱")
    assert (line["production_date"], line["expiry_date"]) == (date(2026, 11, 1), date(2027, 11, 1))


def test_assembly_execute_posts_by_line_unit_warehouse_and_location():
    with ExitStack() as stack:
        rec = _component_env(
            stack, module=asm, order_model=asm.AssemblyOrder, item_model=asm.AssemblyOrderItem, fk_field="assembly_order_id"
        )
        order = _order_stub()
        items = [_component_line(), _component_line(id=2, material_id=12, location_id=None, location_code=None)]
        stack.enter_context(
            patch.object(asm.AssemblyOrder, "get_or_none", new=AsyncMock(return_value=order))
        )
        stack.enter_context(
            patch.object(asm.AssemblyOrderItem, "filter", new=lambda *a, **k: _Rows(items))
        )
        decrease = AsyncMock(return_value=True)
        increase = AsyncMock(return_value=True)
        stack.enter_context(
            patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=decrease)
        )
        stack.enter_context(
            patch.object(inv.InventoryService, "_increase_stock_no_atomic", new=increase)
        )
        service = asm.AssemblyOrderService()
        service.get_user_info = AsyncMock(return_value={"name": "张三"})

        asyncio.run(service.execute_assembly_order(1, 7001, executed_by=3))

    # 行数量按行单位换算后再扣减（不再是裸行数量）
    assert rec["convert_calls"][0]["material_unit"] == "个"
    assert rec["convert_calls"][0]["item"] is items[0]
    first, second = (call.kwargs for call in decrease.await_args_list)
    # 按行仓库扣减（单头仓是 5、行是 6），带行库位；没选库位的行不带 location_id
    assert first["warehouse_id"] == 6
    assert first["from_warehouse_id"] == 6
    assert first["location_id"] == 77
    assert first["location_scoped"] is True
    assert "location_id" not in second
    assert second["location_scoped"] is False
    # 成品入单头仓；组装单表头不记库位，按入库仓默认库位收（不再落无库位维度的台账行）
    inc_kwargs = increase.await_args.kwargs
    assert inc_kwargs["warehouse_id"] == 5
    assert (inc_kwargs["location_id"], inc_kwargs["location_code"]) == (1005, "整仓-5")


def test_assembly_execute_blocks_when_line_warehouse_missing():
    with ExitStack() as stack:
        _component_env(
            stack, module=asm, order_model=asm.AssemblyOrder, item_model=asm.AssemblyOrderItem, fk_field="assembly_order_id"
        )
        stack.enter_context(
            patch.object(asm.AssemblyOrder, "get_or_none", new=AsyncMock(return_value=_order_stub()))
        )
        stack.enter_context(
            patch.object(
                asm.AssemblyOrderItem, "filter", new=lambda *a, **k: _Rows([_component_line(warehouse_id=None)])
            )
        )
        decrease = AsyncMock(return_value=True)
        stack.enter_context(
            patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=decrease)
        )
        service = asm.AssemblyOrderService()
        service.get_user_info = AsyncMock(return_value={"name": "张三"})
        with pytest.raises(ValidationError, match="未选择出库仓库"):
            asyncio.run(service.execute_assembly_order(1, 7001, executed_by=3))

    decrease.assert_not_awaited()


def test_disassembly_order_and_lines_carry_fields_and_posting_uses_line():
    with ExitStack() as stack:
        rec = _component_env(
            stack, module=dis, order_model=dis.DisassemblyOrder, item_model=dis.DisassemblyOrderItem,
            fk_field="disassembly_order_id",
        )
        stack.enter_context(
            patch.object(dis.DisassemblyOrderItem, "filter", new=lambda *a, **k: _Rows([]))
        )
        service = dis.DisassemblyOrderService()
        service.business_config_service.check_node_enabled = AsyncMock(return_value=True)
        service.generate_code = AsyncMock(return_value="CXD1")
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})

        order_data = DisassemblyOrderCreate(
            warehouse_id=5,
            warehouse_name="一号仓",
            disassembly_date=datetime(2026, 12, 6, 8, 0, 0),
            product_material_id=21,
            product_material_code="P21",
            product_material_name="成品21",
            total_quantity=Decimal("10"),
            attachments=[{"name": "b.pdf", "url": "u"}],
        )
        asyncio.run(service.create_disassembly_order(1, order_data, created_by=3))

        order = _order_stub()
        stack.enter_context(
            patch.object(dis.DisassemblyOrder, "get_or_none", new=AsyncMock(return_value=order))
        )
        stack.enter_context(
            patch.object(dis.DisassemblyOrder, "get", new=AsyncMock(return_value=order))
        )
        # 组件行没给仓库：取单头仓
        item_data = DisassemblyOrderItemCreateInput(
            material_id=11, material_code="M11", material_name="物料11", quantity=Decimal("4")
        )
        asyncio.run(service.create_disassembly_order_item(1, 7001, item_data, created_by=3))

        # 执行：组件按行仓库 / 库位加账
        items = [_component_line()]
        stack.enter_context(
            patch.object(dis.DisassemblyOrderItem, "filter", new=lambda *a, **k: _Rows(items))
        )
        decrease = AsyncMock(return_value=True)
        increase = AsyncMock(return_value=True)
        stack.enter_context(
            patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=decrease)
        )
        stack.enter_context(
            patch.object(inv.InventoryService, "_increase_stock_no_atomic", new=increase)
        )
        asyncio.run(service.execute_disassembly_order(1, 7001, executed_by=3))

    assert rec["order"]["department_id"] == 2
    assert rec["order"]["attachments"] == [{"name": "b.pdf", "url": "u"}]
    line = rec["items"][0]
    assert line["line_no"] == 1
    assert line["warehouse_id"] == 5
    assert line["warehouse_name"] == "一号仓"
    assert line["material_unit"] == "目录名(物料单位)"
    # 成品从单头仓扣减；组件按行仓库与库位加账
    assert decrease.await_args.kwargs["warehouse_id"] == 5
    increase_kwargs = increase.await_args.kwargs
    assert increase_kwargs["warehouse_id"] == 6
    assert increase_kwargs["location_id"] == 77
    assert increase_kwargs["location_code"] == "A-01"


def test_disassembly_execute_fills_default_inbound_location_on_component_lines():
    with ExitStack() as stack:
        _component_env(
            stack, module=dis, order_model=dis.DisassemblyOrder, item_model=dis.DisassemblyOrderItem,
            fk_field="disassembly_order_id",
        )
        order = _order_stub()
        order.product_material_id = 21
        # 组件行没选库位
        lines = [
            _component_line(id=1, location_id=None, location_code=None),
            _component_line(id=2, material_id=12, location_id=None, location_code=None),
        ]
        stack.enter_context(
            patch.object(dis.DisassemblyOrder, "get_or_none", new=AsyncMock(return_value=order))
        )
        stack.enter_context(
            patch.object(dis.DisassemblyOrderItem, "filter", new=lambda *a, **k: _Rows(lines))
        )
        increase = AsyncMock(return_value=True)
        stack.enter_context(
            patch.object(inv.InventoryService, "_increase_stock_no_atomic", new=increase)
        )
        stack.enter_context(
            patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=AsyncMock(return_value=True))
        )
        service = dis.DisassemblyOrderService()
        service.get_user_info = AsyncMock(return_value={"name": "张三"})

        asyncio.run(service.execute_disassembly_order(1, 7001, executed_by=3))

    # 没选库位的组件行按入库仓默认库位加账，并把库位记回行上
    first, second = (call.kwargs for call in increase.await_args_list)
    assert (first["location_id"], first["location_code"]) == (1006, "整仓-6")
    assert (second["location_id"], second["location_code"]) == (1006, "整仓-6")
    assert (lines[0].location_id, lines[0].location_code) == (1006, "整仓-6")
    assert (lines[1].location_id, lines[1].location_code) == (1006, "整仓-6")


def _stored_component_line(**overrides: Any) -> _Saveable:
    base = dict(
        assembly_order_id=7001,
        disassembly_order_id=7001,
        line_no=1,
        warehouse_name="二号仓",
        material_spec="10*20",
        production_date=None,
        expiry_date=None,
    )
    base.update(overrides)
    return _component_line(**base)


def test_assembly_update_item_warehouse_cleared_follows_header_and_drops_stale_location():
    with ExitStack() as stack:
        _component_env(
            stack, module=asm, order_model=asm.AssemblyOrder, item_model=asm.AssemblyOrderItem,
            fk_field="assembly_order_id",
        )
        stack.enter_context(
            patch.object(asm.AssemblyOrder, "get_or_none", new=AsyncMock(return_value=_order_stub()))
        )
        service = asm.AssemblyOrderService()
        service._update_order_statistics = AsyncMock()

        # 行仓库显式置空：取单头仓（与建单同一口径）；请求没带库位，原仓库的库位清掉
        cleared = _stored_component_line(id=1)
        with patch.object(asm.AssemblyOrderItem, "get_or_none", new=AsyncMock(return_value=cleared)):
            asyncio.run(
                service.update_assembly_order_item(1, 1, AssemblyOrderItemUpdate(warehouse_id=None), updated_by=3)
            )
        assert (cleared.warehouse_id, cleared.warehouse_name) == (5, "一号仓")
        assert (cleared.location_id, cleared.location_code) == (None, None)

        # 换仓库：名称按新仓库解析（不再沿用旧仓库名），库位按请求带的落
        moved = _stored_component_line(id=2)
        with patch.object(asm.AssemblyOrderItem, "get_or_none", new=AsyncMock(return_value=moved)):
            asyncio.run(
                service.update_assembly_order_item(
                    1, 2,
                    AssemblyOrderItemUpdate(warehouse_id=8, location_id=91, location_code="C-01"),
                    updated_by=3,
                )
            )
        assert (moved.warehouse_id, moved.warehouse_name) == (8, "仓8")
        assert (moved.location_id, moved.location_code) == (91, "C-01")

        # 仓库没动、请求没带名称：行上的名称快照保留
        kept = _stored_component_line(id=3)
        with patch.object(asm.AssemblyOrderItem, "get_or_none", new=AsyncMock(return_value=kept)):
            asyncio.run(
                service.update_assembly_order_item(1, 3, AssemblyOrderItemUpdate(warehouse_id=6), updated_by=3)
            )
        assert (kept.warehouse_id, kept.warehouse_name) == (6, "二号仓")


def test_disassembly_update_item_warehouse_cleared_follows_header():
    with ExitStack() as stack:
        _component_env(
            stack, module=dis, order_model=dis.DisassemblyOrder, item_model=dis.DisassemblyOrderItem,
            fk_field="disassembly_order_id",
        )
        stack.enter_context(
            patch.object(dis.DisassemblyOrder, "get_or_none", new=AsyncMock(return_value=_order_stub()))
        )
        service = dis.DisassemblyOrderService()
        service._update_order_statistics = AsyncMock()
        cleared = _stored_component_line(id=1)
        with patch.object(dis.DisassemblyOrderItem, "get_or_none", new=AsyncMock(return_value=cleared)):
            asyncio.run(
                service.update_disassembly_order_item(
                    1, 1, DisassemblyOrderItemUpdate(warehouse_id=None, location_code="D-02"), updated_by=3
                )
            )

    assert (cleared.warehouse_id, cleared.warehouse_name) == (5, "一号仓")
    # 请求带了库位：按请求落，不被清空
    assert (cleared.location_id, cleared.location_code) == (None, "D-02")
