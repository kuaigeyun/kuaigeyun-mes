"""配料单 / 客户来料登记 / 叫料单字段携带（内存桩，不依赖数据库）。

批次 3 仓储必填项（五）：
- 配料单（线边备料单）：表头记录部门（没传取制单人所在部门）；明细记录行号、规格、副数量、批次日期快照，
  单位统一成目录名称；确认备料按行仓库 / 库位、按行单位换算后在同一事务里过账（此前一律用单头仓、不带库位、
  拿行数量当库存数量、逐次调用独立事务版加减库存）；详情带出由明细派生的合计数量。
- 客户来料登记：表头记录部门 / 经办人，附件落库；明细记录行号、仓库 / 库位（没给取表头仓库）、批次日期快照、
  副数量；确认入库、撤回按行仓库 / 库位、按行单位换算过账（此前一律用表头仓库、拿行数量当库存数量）。
- 叫料单：表头记录单据日期 / 部门 / 附件，明细记录行备注，单位统一成目录名称。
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

from apps.kuaizhizao.schemas.batching_order import (
    BatchingOrderConfirmItemBatch,
    BatchingOrderConfirmRequest,
    BatchingOrderCreate,
    BatchingOrderItemCreate,
    BatchingOrderUpdate,
    PullFromWorkOrderRequest,
)
from apps.kuaizhizao.schemas.customer_material_registration import (
    CustomerMaterialRegistrationCreate,
    CustomerMaterialRegistrationItemCreate,
    CustomerMaterialRegistrationUpdate,
)
from apps.kuaizhizao.schemas.material_call import (
    MaterialCallLineCreate,
    MaterialCallRequestCreate,
    MaterialCallRequestUpdate,
)
from apps.kuaizhizao.services import batching_order_service as bo
from apps.kuaizhizao.services import customer_material_registration_service as cr
from apps.kuaizhizao.services import inventory_service as inv
from apps.kuaizhizao.services import material_call_service as mc
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError
from infra.services.business_config_service import BusinessConfigService


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Saveable(SimpleNamespace):
    async def save(self, *args: Any, **kwargs: Any):
        return None


class _Rows:
    """最小的 filter() 替身：自身可 await，update / all / values_list / count 记录调用。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []

    def order_by(self, *args: Any, **kwargs: Any):
        return self

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()

    async def all(self):
        return list(self.rows)

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        return len(self.rows)

    async def count(self):
        return len(self.rows)

    async def exists(self):
        return bool(self.rows)

    async def values_list(self, *args: Any, **kwargs: Any):
        return [getattr(row, "line_no", None) for row in self.rows]


def _material(
    material_id: int,
    *,
    specification: str = "10*20",
    base_unit: str = "pcs",
    main_code: str = "M",
    name: str = "物料",
    batch_managed: bool = False,
    serial_managed: bool = False,
) -> SimpleNamespace:
    return SimpleNamespace(
        id=material_id,
        main_code=f"{main_code}{material_id}",
        name=f"{name}{material_id}",
        specification=specification,
        base_unit=base_unit,
        inventory_unit=None,
        batch_managed=batch_managed,
        serial_managed=serial_managed,
    )


class _UnitLookup:
    def __init__(self) -> None:
        self.calls: List[Any] = []

    def resolve(self, raw: Any, *, default: str = "个") -> str:
        self.calls.append(raw)
        text = str(raw or "").strip()
        return f"目录名({text})" if text else default


async def _canonical_unit(tenant_id: int, *, unit=None, material=None, default="个", unit_lookup=None) -> str:
    return unit_lookup.resolve(unit or getattr(material, "base_unit", None), default=default)


async def _batch_snapshots(tenant_id: int, keys: Any) -> Dict[Any, Any]:
    return {(11, "B1"): (date(2026, 11, 1), date(2027, 11, 1))}


async def _dept_field(department_id: Any) -> Dict[str, Any]:
    """与 snapshot_department_field 同一规则：有值名称按 id 解析，传空即清空。"""
    return {
        "department_id": department_id,
        "department_name": "按id解析" if department_id is not None else None,
    }


def _inbound_location_stub(rec: Optional[Dict[str, Any]] = None):
    """入库库位解析桩：行上带了库位原样返回，没带按仓库给默认库位（1000 + 仓库 id）。"""
    async def _resolve(
        tenant_id: int,
        warehouse_id: int,
        *,
        location_id: Any = None,
        location_code: Any = None,
        material_label: str = "",
        default_cache: Any = None,
    ):
        if rec is not None:
            rec.setdefault("loc", []).append(
                {"warehouse_id": warehouse_id, "location_id": location_id, "location_code": location_code}
            )
        if location_id:
            return int(location_id), location_code or f"L{location_id}"
        return 1000 + int(warehouse_id), f"整仓-{warehouse_id}"

    return _resolve


_CONVERT = lambda **kwargs: SimpleNamespace(  # noqa: E731 - 测试桩
    quantity=Decimal("8"), base_quantity=Decimal("8"), ledger_aux_quantity=None
)


# ───────── 配料单（线边备料单） ─────────

_LINE_FIELDS = (
    "line_no", "material_id", "material_spec", "unit", "aux_quantity", "aux_unit", "unit_conversion_rate",
    "warehouse_id", "warehouse_name", "location_id", "location_code", "batch_no", "production_date", "expiry_date",
    "required_quantity", "status",
)


def _order_stub(**overrides: Any) -> _Saveable:
    base = dict(
        id=7001,
        tenant_id=1,
        uuid="u-7001",
        code="PL7001",
        warehouse_id=5,
        warehouse_name="一号仓",
        work_order_id=8001,
        work_order_code="WO-1",
        production_plan_id=None,
        department_id=None,
        department_name=None,
        batching_date=datetime(2026, 12, 6, 8, 0, 0),
        status="draft",
        total_items=0,
        target_warehouse_id=9,
        target_warehouse_name="线边仓",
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


def _line_stub(**overrides: Any) -> _Saveable:
    base = dict(
        id=1,
        tenant_id=1,
        uuid="u-1",
        batching_order_id=7001,
        line_no=1,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_spec="10*20",
        unit="个",
        required_quantity=Decimal("4"),
        picked_quantity=Decimal("0"),
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
        warehouse_id=6,
        warehouse_name="二号仓",
        location_id=None,
        location_code=None,
        batch_no=None,
        production_date=None,
        expiry_date=None,
        status="pending",
        remarks=None,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return _Saveable(**base)


def _batching_env(stack: ExitStack):
    rec: Dict[str, Any] = {"orders": [], "lines": [], "convert_calls": [], "dept": []}
    stack.enter_context(patch.object(bo, "in_transaction", lambda: _FakeTx()))

    async def _dept_snapshot(**kwargs: Any):
        rec["dept"].append(dict(kwargs))
        return {"department_id": kwargs.get("department_id") or 99, "department_name": "生产部"}

    stack.enter_context(patch.object(bo, "resolve_department_snapshot", new=_dept_snapshot))
    stack.enter_context(
        patch.object(
            bo, "snapshot_department_field",
            new=AsyncMock(side_effect=_dept_field),
        )
    )
    # 11 启用批号管理：确认备料时行上的批号才进库存批次
    materials = {11: _material(11, batch_managed=True), 12: _material(12), 21: _material(21)}
    stack.enter_context(patch.object(bo, "_load_document_line_materials", new=AsyncMock(return_value=materials)))
    stack.enter_context(patch.object(bo, "_load_materials_by_ids", new=AsyncMock(return_value=materials)))
    lookup = _UnitLookup()
    stack.enter_context(patch.object(bo, "_load_unit_name_lookup", new=AsyncMock(return_value=lookup)))
    stack.enter_context(patch.object(bo, "_canonical_material_unit", new=_canonical_unit))
    stack.enter_context(patch.object(bo, "load_batch_date_snapshots", new=_batch_snapshots))

    def _convert(**kwargs: Any):
        rec["convert_calls"].append(dict(kwargs))
        return _CONVERT()

    stack.enter_context(patch.object(bo, "_convert_line_to_posting_quantities", new=_convert))
    stack.enter_context(
        patch.object(
            bo, "_inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.quantity, "base_quantity": posting.base_quantity},
        )
    )
    stack.enter_context(
        patch.object(bo, "resolve_inbound_posting_location", new=AsyncMock(side_effect=_inbound_location_stub(rec)))
    )

    async def _create_order(**kwargs: Any):
        rec["orders"].append(dict(kwargs))
        return _order_stub(**{k: v for k, v in kwargs.items() if k != "uuid"})

    async def _create_line(**kwargs: Any):
        rec["lines"].append(dict(kwargs))
        return _line_stub(id=len(rec["lines"]), **{k: v for k, v in kwargs.items() if k != "uuid"})

    async def _bulk_create(rows: List[Any]):
        for row in rows:
            rec["lines"].append({field: getattr(row, field, None) for field in _LINE_FIELDS})

    stack.enter_context(patch.object(bo.BatchingOrder, "create", new=_create_order))
    stack.enter_context(patch.object(bo.BatchingOrderItem, "create", new=_create_line))
    stack.enter_context(patch.object(bo.BatchingOrderItem, "bulk_create", new=_bulk_create))
    decrease = AsyncMock(return_value=True)
    increase = AsyncMock(return_value=True)
    stack.enter_context(patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=decrease))
    stack.enter_context(patch.object(inv.InventoryService, "_increase_stock_no_atomic", new=increase))
    stack.enter_context(
        patch("apps.kuaizhizao.services.document_lifecycle_service.get_document_milestones", new=AsyncMock(return_value=[]))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_lifecycle_service.get_batching_order_lifecycle",
            new=lambda order, milestones=None: {"stage": "draft"},
        )
    )
    stack.enter_context(
        patch.object(
            BusinessConfigService, "get_business_config",
            new=AsyncMock(return_value={"parameters": {"warehouse": {"fifo": False}}}),
        )
    )
    service = bo.BatchingOrderService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service.generate_code = AsyncMock(return_value="PL1")
    return service, rec, decrease, increase, lookup


def test_batching_create_saves_department_and_lines_carry_fields():
    with ExitStack() as stack:
        service, rec, *_ = _batching_env(stack)
        items = [
            BatchingOrderItemCreate(
                material_id=11, material_code="M11", material_name="物料11", required_quantity=Decimal("4"),
                warehouse_id=6, warehouse_name="二号仓", location_id=77, location_code="A-01", batch_no="B1",
                aux_quantity=Decimal("2"), aux_unit="箱", unit_conversion_rate=Decimal("2"),
            ),
            # 行上没给单位 / 规格 / 行号：取物料主数据单位与规格，行号按提交顺序
            BatchingOrderItemCreate(
                material_id=12, material_code="M12", material_name="物料12", required_quantity=Decimal("1"),
                warehouse_id=5, warehouse_name="一号仓", line_no=5,
            ),
        ]
        order_data = BatchingOrderCreate(
            warehouse_id=5, warehouse_name="一号仓", work_order_id=8001, work_order_code="WO-1",
            batching_date=datetime(2026, 12, 6, 8, 0, 0), target_warehouse_id=9, target_warehouse_name="线边仓",
            department_id=2, attachments=[{"name": "a.pdf", "url": "u"}],
        )
        asyncio.run(service.create_batching_order(1, order_data, created_by=3, items=items))

    order = rec["orders"][0]
    # 部门：传了按请求的部门 id 落快照
    assert rec["dept"][0]["department_id"] == 2
    assert order["department_id"] == 2
    assert order["attachments"] == [{"name": "a.pdf", "url": "u"}]
    first, second = rec["lines"]
    assert first["line_no"] == 1
    assert first["warehouse_id"] == 6
    assert (first["location_id"], first["location_code"]) == (77, "A-01")
    assert (first["aux_quantity"], first["aux_unit"], first["unit_conversion_rate"]) == (Decimal("2"), "箱", Decimal("2"))
    # 行上没给单位取物料基本单位并统一成目录名称；规格取物料主数据；带批号的行按批号档案补日期
    assert first["unit"] == "目录名(pcs)"
    assert first["material_spec"] == "10*20"
    assert (first["production_date"], first["expiry_date"]) == (date(2026, 11, 1), date(2027, 11, 1))
    assert second["line_no"] == 5
    assert second["material_spec"] == "10*20"


def test_batching_create_without_department_uses_creator_department():
    with ExitStack() as stack:
        service, rec, *_ = _batching_env(stack)
        order_data = BatchingOrderCreate(
            warehouse_id=5, warehouse_name="一号仓", work_order_id=8001, work_order_code="WO-1",
            batching_date=datetime(2026, 12, 6, 8, 0, 0), target_warehouse_id=9, target_warehouse_name="线边仓",
        )
        asyncio.run(service.create_batching_order(1, order_data, created_by=3, items=[]))

    # 没传部门：按制单人所在部门取
    assert rec["dept"][0] == {"department_id": None, "staff_user_id": None, "fallback_user_id": 3}
    assert rec["orders"][0]["department_id"] == 99


def test_batching_update_department_only_when_provided():
    with ExitStack() as stack:
        service, *_ = _batching_env(stack)
        order = _order_stub(department_id=2, department_name="生产部")
        stack.enter_context(patch.object(bo.BatchingOrder, "get_or_none", new=AsyncMock(return_value=order)))

        asyncio.run(service.update_batching_order(1, 7001, BatchingOrderUpdate(remarks="改备注"), updated_by=3))
        assert (order.department_id, order.department_name) == (2, "生产部")

        asyncio.run(service.update_batching_order(1, 7001, BatchingOrderUpdate(department_id=7), updated_by=3))
        assert (order.department_id, order.department_name) == (7, "按id解析")

        asyncio.run(service.update_batching_order(1, 7001, BatchingOrderUpdate(department_id=None), updated_by=3))
        assert (order.department_id, order.department_name) == (None, None)


def test_batching_confirm_posts_by_line_warehouse_location_and_unit():
    with ExitStack() as stack:
        service, rec, decrease, increase, _ = _batching_env(stack)
        order = _order_stub()
        lines = [
            _line_stub(
                id=1, warehouse_id=6, location_id=77, location_code="A-01", unit="箱",
                aux_quantity=Decimal("2"), unit_conversion_rate=Decimal("2"), batch_no="B1",
            ),
            _line_stub(id=2, material_id=12, material_code="M12", material_name="物料12", warehouse_id=5),
        ]
        stack.enter_context(patch.object(bo.BatchingOrder, "get_or_none", new=AsyncMock(return_value=order)))
        stack.enter_context(patch.object(bo.BatchingOrderItem, "filter", new=lambda *a, **k: _Rows(lines)))
        confirm = BatchingOrderConfirmRequest(item_batches=[BatchingOrderConfirmItemBatch(item_id=1, batch_no="B1")])

        asyncio.run(service.confirm_batching_order(1, 7001, executed_by=3, confirm_data=confirm))

    # 选择性确认：只动了第 1 行
    decrease.assert_awaited_once()
    dec_kwargs = decrease.await_args.kwargs
    # 按行仓库（单头仓是 5、行是 6）与行库位扣减，数量是按行单位换算后的过账数量
    assert dec_kwargs["warehouse_id"] == 6
    assert dec_kwargs["from_warehouse_id"] == 6
    assert dec_kwargs["location_id"] == 77
    assert dec_kwargs["location_scoped"] is True
    assert dec_kwargs["quantity"] == Decimal("8")
    assert rec["convert_calls"][0]["material_unit"] == "箱"
    inc_kwargs = increase.await_args.kwargs
    assert inc_kwargs["warehouse_id"] == 9
    # 线边侧入库库位：明细的库位是拣选库位，线边仓按目标仓默认库位收（不再落无库位维度的台账行）
    assert (inc_kwargs["location_id"], inc_kwargs["location_code"]) == (1009, "整仓-9")
    assert rec["loc"] == [{"warehouse_id": 9, "location_id": None, "location_code": None}]
    # 线边仓的台账行沿用所备批号的日期
    assert (inc_kwargs["ledger_production_date"], inc_kwargs["ledger_expiry_date"]) == (date(2026, 11, 1), date(2027, 11, 1))
    # 行上落下批号与批次日期
    assert lines[0].batch_no == "B1"
    assert (lines[0].production_date, lines[0].expiry_date) == (date(2026, 11, 1), date(2027, 11, 1))
    assert lines[0].status == "picked"


def test_batching_confirm_blocks_when_line_warehouse_missing():
    with ExitStack() as stack:
        service, _, decrease, _, _ = _batching_env(stack)
        stack.enter_context(patch.object(bo.BatchingOrder, "get_or_none", new=AsyncMock(return_value=_order_stub())))
        stack.enter_context(
            patch.object(
                bo.BatchingOrderItem, "filter", new=lambda *a, **k: _Rows([_line_stub(warehouse_id=None)])
            )
        )
        with pytest.raises(ValidationError, match="未指定拣选仓库"):
            asyncio.run(service.confirm_batching_order(1, 7001, executed_by=3, confirm_data=BatchingOrderConfirmRequest()))

    decrease.assert_not_awaited()


def test_batching_pull_from_work_order_numbers_lines_and_saves_department():
    with ExitStack() as stack:
        service, rec, *_ = _batching_env(stack)
        work_order = SimpleNamespace(
            id=8001, code="WO-1", status="released", product_id=21, workshop_id=None,
        )
        stack.enter_context(patch.object(bo.WorkOrder, "get_or_none", new=AsyncMock(return_value=work_order)))
        # 第一次查「工单已有进行中的备料单」→ 没有；之后按 id 取新建的单
        header_lookups = {"count": 0}

        async def _order_get_or_none(**kwargs: Any):
            header_lookups["count"] += 1
            return None if header_lookups["count"] == 1 else _order_stub()

        stack.enter_context(patch.object(bo.BatchingOrder, "get_or_none", new=_order_get_or_none))
        shortage_item = SimpleNamespace(
            material_id=11, material_code="M11", material_name="物料11", material_unit="pcs",
        )
        stack.enter_context(
            patch.object(service, "_get_pick_shortage_lines", new=AsyncMock(return_value=([(shortage_item, Decimal("3"))], None)))
        )
        stack.enter_context(
            patch.object(
                bo, "resolve_source_warehouse_for_work_order", new=AsyncMock(return_value=(5, "一号仓")),
            )
        )
        stack.enter_context(
            patch.object(
                bo, "resolve_line_side_warehouse_for_work_order", new=AsyncMock(return_value=(9, "线边仓")),
            )
        )
        request = PullFromWorkOrderRequest(work_order_id=8001, department_id=2)
        stack.enter_context(patch.object(bo.BatchingOrderItem, "filter", new=lambda *a, **k: _Rows([_line_stub()])))

        asyncio.run(service.pull_from_work_order(1, request, created_by=3))

    line = rec["lines"][0]
    assert line["line_no"] == 1
    assert line["warehouse_id"] == 5
    assert line["unit"] == "目录名(pcs)"
    assert line["material_spec"] == "10*20"
    assert rec["orders"][0]["department_id"] == 2


def test_batching_detail_total_quantity_derived_from_lines():
    with ExitStack() as stack:
        service, *_ = _batching_env(stack)
        stack.enter_context(patch.object(bo.BatchingOrder, "get_or_none", new=AsyncMock(return_value=_order_stub())))
        lines = [
            _line_stub(id=1, line_no=1, required_quantity=Decimal("2.5"), unit="千克"),
            _line_stub(id=2, line_no=2, required_quantity=Decimal("3"), unit="千克"),
        ]
        stack.enter_context(patch.object(bo.BatchingOrderItem, "filter", new=lambda *a, **k: _Rows(lines)))

        response = asyncio.run(service.get_batching_order_by_id(1, 7001))

    # 合计数量由明细派生；明细单位一致时带出单位
    assert response.total_quantity == Decimal("5.5")
    assert response.quantity_unit == "千克"


# ───────── 客户来料登记 ─────────


def _registration_stub(**overrides: Any) -> _Saveable:
    base = dict(
        id=3001,
        tenant_id=1,
        uuid="u-3001",
        registration_code="CMR1",
        customer_id=1,
        customer_name="客户A",
        barcode="",
        barcode_type="1d",
        parsed_data=None,
        mapped_material_id=None,
        mapped_material_code=None,
        mapped_material_name=None,
        mapping_rule_id=None,
        quantity=None,
        total_quantity=Decimal("0"),
        registration_date=datetime(2026, 12, 6, 8, 0, 0),
        registered_by=3,
        registered_by_name="登记人",
        operator_id=None,
        operator_name=None,
        department_id=None,
        department_name=None,
        created_by=3,
        created_by_name="登记人",
        updated_by=3,
        updated_by_name="登记人",
        warehouse_id=5,
        warehouse_name="一号仓",
        sales_order_id=None,
        sales_order_code=None,
        work_order_id=None,
        work_order_code=None,
        batch_number=None,
        status="pending",
        processed_at=None,
        processed_by=None,
        processed_by_name=None,
        remarks=None,
        attachments=None,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return _Saveable(**base)


def _registration_line(**overrides: Any) -> _Saveable:
    base = dict(
        id=1,
        tenant_id=1,
        uuid="u-1",
        registration_id=3001,
        line_no=1,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_spec="10*20",
        material_unit="箱",
        quantity=Decimal("4"),
        warehouse_id=5,
        warehouse_name="一号仓",
        location_id=None,
        location_code=None,
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
        barcode=None,
        barcode_type="1d",
        mapping_rule_id=None,
        batch_number=None,
        production_date=None,
        expiry_date=None,
        serial_numbers=None,
        status="pending",
        remarks=None,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return _Saveable(**base)


def _registration_env(stack: ExitStack):
    rec: Dict[str, Any] = {"headers": [], "lines": [], "convert_calls": []}
    stack.enter_context(patch.object(cr, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(
        patch.object(cr, "resolve_department_snapshot", new=AsyncMock(return_value={"department_id": 2, "department_name": "生产部"}))
    )
    stack.enter_context(
        patch.object(
            cr, "resolve_operator_snapshot",
            new=AsyncMock(return_value={"operator_id": 7, "operator_name": "经办人甲"}),
        )
    )
    stack.enter_context(
        patch.object(
            cr, "snapshot_department_field",
            new=AsyncMock(side_effect=_dept_field),
        )
    )
    stack.enter_context(
        patch.object(
            cr.CustomerMaterialRegistrationService, "_resolve_customer_name",
            new=AsyncMock(return_value="客户A"),
        )
    )
    material = _material(11)
    stack.enter_context(
        patch.object(
            cr.CustomerMaterialRegistrationService, "_material_snapshot_map",
            new=AsyncMock(return_value={11: {
                "material_code": "M11", "material_name": "物料11", "material_spec": "10*20", "material_unit": "pcs",
            }}),
        )
    )
    lookup = _UnitLookup()
    stack.enter_context(patch.object(cr, "_load_unit_name_lookup", new=AsyncMock(return_value=lookup)))
    stack.enter_context(patch.object(cr, "_load_active_warehouses_by_ids", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(cr, "_resolve_warehouse_name_by_id", new=AsyncMock(side_effect=lambda tenant_id, wid, name=None: f"仓{wid}"))
    )
    stack.enter_context(patch.object(cr, "load_batch_date_snapshots", new=_batch_snapshots))
    stack.enter_context(patch.object(cr, "_load_materials_by_ids", new=AsyncMock(return_value={11: material})))

    def _convert(**kwargs: Any):
        rec["convert_calls"].append(dict(kwargs))
        return _CONVERT()

    stack.enter_context(patch.object(cr, "_convert_line_to_posting_quantities", new=_convert))
    stack.enter_context(
        patch.object(
            cr, "_inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.quantity, "base_quantity": posting.base_quantity},
        )
    )
    stack.enter_context(
        patch.object(cr, "resolve_inbound_posting_location", new=AsyncMock(side_effect=_inbound_location_stub(rec)))
    )

    async def _create_header(**kwargs: Any):
        rec["headers"].append(dict(kwargs))
        return _registration_stub(**{k: v for k, v in kwargs.items() if k != "uuid"})

    async def _create_line(**kwargs: Any):
        rec["lines"].append(dict(kwargs))
        return _registration_line(id=len(rec["lines"]), **{k: v for k, v in kwargs.items() if k != "uuid"})

    stack.enter_context(patch.object(cr.CustomerMaterialRegistration, "create", new=_create_header))
    stack.enter_context(patch.object(cr.CustomerMaterialRegistrationItem, "create", new=_create_line))
    increase = AsyncMock(return_value=True)
    decrease = AsyncMock(return_value=True)
    stack.enter_context(patch.object(inv.InventoryService, "_increase_stock_no_atomic", new=increase))
    stack.enter_context(patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=decrease))
    stack.enter_context(patch.object(cr, "tz_now", lambda: datetime(2026, 12, 6, 9, 0, 0)))

    service = cr.CustomerMaterialRegistrationService()
    service.generate_code = AsyncMock(return_value="CMR1")
    service.get_user_info = AsyncMock(return_value={"name": "登记人"})
    service.get_user_name = AsyncMock(return_value="张三")
    service._to_response = lambda registration, items=None: SimpleNamespace(registration=registration, items=items)
    return service, rec, increase, decrease, lookup


def test_registration_create_saves_department_operator_attachments_and_lines_carry_fields():
    with ExitStack() as stack:
        service, rec, *_ = _registration_env(stack)
        data = CustomerMaterialRegistrationCreate(
            customer_id=1,
            customer_name="客户A",
            warehouse_id=5,
            department_id=2,
            operator_id=7,
            operator_name="经办人甲",
            attachments=[{"name": "a.pdf", "url": "u"}],
            items=[
                CustomerMaterialRegistrationItemCreate(
                    material_id=11, material_code="M11", material_name="物料11", quantity=Decimal("4"),
                    batch_number="B1", location_id=77, location_code="A-01",
                    aux_quantity=Decimal("2"), aux_unit="箱", unit_conversion_rate=Decimal("2"),
                ),
                # 行上单独指定别的仓库
                CustomerMaterialRegistrationItemCreate(
                    material_id=11, material_code="M11", material_name="物料11", quantity=Decimal("1"),
                    warehouse_id=6, warehouse_name="二号仓", line_no=4,
                ),
            ],
        )
        asyncio.run(service.create_registration(1, data, registered_by=3))

    header = rec["headers"][0]
    assert (header["department_id"], header["department_name"]) == (2, "生产部")
    assert (header["operator_id"], header["operator_name"]) == (7, "经办人甲")
    assert header["attachments"] == [{"name": "a.pdf", "url": "u"}]
    first, second = rec["lines"]
    # 第一行没给仓库：落表头仓库（名称沿用表头解析出的名称）；行号按提交顺序；单位统一成目录名称；批号日期按档案补；副数量落到行上
    assert (first["warehouse_id"], first["warehouse_name"]) == (5, header["warehouse_name"])
    assert first["line_no"] == 1
    assert first["material_unit"] == "目录名(pcs)"
    assert (first["production_date"], first["expiry_date"]) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (first["aux_quantity"], first["aux_unit"], first["unit_conversion_rate"]) == (Decimal("2"), "箱", Decimal("2"))
    assert (first["location_id"], first["location_code"]) == (77, "A-01")
    # 第二行用自己指定的仓库与行号
    assert (second["warehouse_id"], second["warehouse_name"], second["line_no"]) == (6, "二号仓", 4)


def test_registration_update_department_and_header_warehouse_moves_following_lines():
    with ExitStack() as stack:
        service, rec, *_ = _registration_env(stack)
        registration = _registration_stub(department_id=2, department_name="生产部")
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistration, "get_or_none", new=AsyncMock(return_value=registration))
        )
        lines = [
            _registration_line(id=1, warehouse_id=5, warehouse_name="一号仓", location_id=77, location_code="A-01"),
            _registration_line(id=2, warehouse_id=6, warehouse_name="二号仓"),
        ]
        item_rows = _Rows(lines)
        item_queries: List[Dict[str, Any]] = []

        def _item_filter(*args: Any, **kwargs: Any):
            item_queries.append(dict(kwargs))
            return item_rows

        stack.enter_context(patch.object(cr.CustomerMaterialRegistrationItem, "filter", new=_item_filter))
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_load_items", new=AsyncMock(return_value=lines))
        )

        # 部门显式传空：清空；部门没传：不动
        asyncio.run(service.update_registration(1, 3001, CustomerMaterialRegistrationUpdate(department_id=None), updated_by=3))
        assert (registration.department_id, registration.department_name) == (None, None)
        asyncio.run(service.update_registration(1, 3001, CustomerMaterialRegistrationUpdate(remarks="改备注"), updated_by=3))
        assert (registration.department_id, registration.department_name) == (None, None)
        # 没换仓、没带明细：不碰明细行
        assert item_queries == []

        # 表头换仓：跟着表头仓库走的行（仓库 = 原表头仓）改到新仓并清掉原仓库位，单独指定别的仓库的行不动
        asyncio.run(
            service.update_registration(
                1, 3001, CustomerMaterialRegistrationUpdate(warehouse_id=8), updated_by=3,
            )
        )
        assert (registration.warehouse_id, registration.warehouse_name) == (8, "仓8")
        assert item_queries[-1]["warehouse_id"] == 5
        assert item_rows.updates[-1] == {
            "warehouse_id": 8, "warehouse_name": "仓8", "location_id": None, "location_code": None,
        }
        assert rec["lines"] == []


def test_registration_process_posts_by_line_warehouse_location_and_unit():
    with ExitStack() as stack:
        service, rec, increase, _, _ = _registration_env(stack)
        registration = _registration_stub()
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistration, "get_or_none", new=AsyncMock(return_value=registration))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.document_action_policy.customer_material_registration.assert_customer_material_registration_capability",
                new=MagicMock(),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.inspection_policy_service.assert_iqc_for_customer_material_registration_lines",
                new=AsyncMock(),
            )
        )
        line = _registration_line(
            warehouse_id=6, warehouse_name="二号仓", location_id=77, location_code="A-01",
            material_unit="箱", aux_quantity=Decimal("2"), unit_conversion_rate=Decimal("2"),
            production_date=date(2026, 10, 1), expiry_date=date(2027, 10, 1),
        )
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_effective_items", new=AsyncMock(return_value=[line]))
        )
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_load_items", new=AsyncMock(return_value=[line]))
        )

        asyncio.run(service.process_registration(1, 3001, processed_by=3))

    increase.assert_awaited_once()
    kwargs = increase.await_args.kwargs
    # 按行仓库与库位入库（表头仓是 5、行是 6），数量是按行单位换算后的过账数量
    assert kwargs["warehouse_id"] == 6
    assert kwargs["to_warehouse_id"] == 6
    assert (kwargs["location_id"], kwargs["location_code"]) == (77, "A-01")
    assert kwargs["quantity"] == Decimal("8")
    assert rec["convert_calls"][0]["material_unit"] == "箱"
    # 行上记了来料批次的日期就用行上的
    assert (kwargs["ledger_production_date"], kwargs["ledger_expiry_date"]) == (date(2026, 10, 1), date(2027, 10, 1))
    assert registration.status == "processed"


def test_registration_process_fills_default_location_when_line_has_none():
    with ExitStack() as stack:
        service, rec, increase, _, _ = _registration_env(stack)
        registration = _registration_stub()
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistration, "get_or_none", new=AsyncMock(return_value=registration))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.document_action_policy.customer_material_registration.assert_customer_material_registration_capability",
                new=MagicMock(),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.inspection_policy_service.assert_iqc_for_customer_material_registration_lines",
                new=AsyncMock(),
            )
        )
        # 两行同仓、都没选库位：各落仓库默认库位，同仓只解析一次
        first = _registration_line(id=1, warehouse_id=6)
        second = _registration_line(id=2, warehouse_id=6)
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_effective_items", new=AsyncMock(return_value=[first, second]))
        )
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_load_items", new=AsyncMock(return_value=[first, second]))
        )

        asyncio.run(service.process_registration(1, 3001, processed_by=3))

    assert increase.await_count == 2
    assert [(c.kwargs["location_id"], c.kwargs["location_code"]) for c in increase.await_args_list] == [
        (1006, "整仓-6"), (1006, "整仓-6"),
    ]
    # 解析出的库位记回行上
    assert (first.location_id, first.location_code) == (1006, "整仓-6")
    assert (second.location_id, second.location_code) == (1006, "整仓-6")


def test_registration_process_blocks_when_line_warehouse_missing():
    with ExitStack() as stack:
        service, _, increase, _, _ = _registration_env(stack)
        registration = _registration_stub()
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistration, "get_or_none", new=AsyncMock(return_value=registration))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.document_action_policy.customer_material_registration.assert_customer_material_registration_capability",
                new=MagicMock(),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.inspection_policy_service.assert_iqc_for_customer_material_registration_lines",
                new=AsyncMock(),
            )
        )
        stack.enter_context(
            patch.object(
                cr.CustomerMaterialRegistrationService, "_effective_items",
                new=AsyncMock(return_value=[_registration_line(warehouse_id=None, warehouse_name=None)]),
            )
        )
        with pytest.raises(BusinessLogicError, match="未指定入库仓库"):
            asyncio.run(service.process_registration(1, 3001, processed_by=3))

    increase.assert_not_awaited()


def test_registration_withdraw_reverses_by_line_warehouse():
    with ExitStack() as stack:
        service, _, _, decrease, _ = _registration_env(stack)
        registration = _registration_stub(status="processed")
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistration, "get_or_none", new=AsyncMock(return_value=registration))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.document_action_policy.customer_material_registration.assert_customer_material_registration_capability",
                new=MagicMock(),
            )
        )
        line = _registration_line(
            warehouse_id=6, warehouse_name="二号仓", location_id=77, location_code="A-01", material_unit="箱",
        )
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_effective_items", new=AsyncMock(return_value=[line]))
        )
        stack.enter_context(
            patch.object(cr.CustomerMaterialRegistrationService, "_load_items", new=AsyncMock(return_value=[line]))
        )

        asyncio.run(service.withdraw_registration(1, 3001, withdrawn_by=3))

    decrease.assert_awaited_once()
    kwargs = decrease.await_args.kwargs
    assert kwargs["warehouse_id"] == 6
    assert kwargs["from_warehouse_id"] == 6
    assert kwargs["location_id"] == 77
    assert kwargs["quantity"] == Decimal("8")


# ───────── 叫料单 ─────────

_USER = SimpleNamespace(id=3, username="zhangsan", full_name="张三")


def _call_stub(**overrides: Any) -> _Saveable:
    base = dict(
        id=5001,
        tenant_id=1,
        code="MC1",
        work_order_id=8001,
        work_order_code="WO-1",
        material_id=None,
        material_code=None,
        material_name=None,
        material_unit=None,
        requested_quantity=Decimal("0"),
        delivered_quantity=Decimal("0"),
        call_type="CUSTOM_SELECTION",
        call_reason=None,
        source_warehouse_id=5,
        target_warehouse_id=9,
        production_picking_id=None,
        priority="normal",
        call_date=None,
        department_id=None,
        department_name=None,
        attachments=None,
        needed_at=None,
        remarks=None,
        status="pending",
        caller_id=3,
        caller_name="张三",
        handler_id=None,
        handler_name=None,
        completed_at=None,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return _Saveable(**base)


def _call_line(**overrides: Any) -> _Saveable:
    base = dict(
        id=1,
        tenant_id=1,
        request_id=5001,
        line_no=1,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        requested_quantity=Decimal("4"),
        delivered_quantity=Decimal("0"),
        remarks=None,
    )
    base.update(overrides)
    return _Saveable(**base)


def _call_env(stack: ExitStack, lines: Optional[List[Any]] = None):
    rec: Dict[str, Any] = {"headers": [], "lines": [], "dept": []}
    stack.enter_context(patch.object(mc, "in_transaction", lambda: _FakeTx()))

    async def _dept_snapshot(**kwargs: Any):
        rec["dept"].append(dict(kwargs))
        return {"department_id": kwargs.get("department_id") or 99, "department_name": "生产部"}

    stack.enter_context(patch.object(mc, "resolve_department_snapshot", new=_dept_snapshot))
    stack.enter_context(
        patch.object(
            mc, "snapshot_department_field",
            new=AsyncMock(side_effect=_dept_field),
        )
    )
    stack.enter_context(patch("apps.master_data.models.material.Material.filter", new=lambda *a, **k: _Rows([_material(11)])))
    lookup = _UnitLookup()
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service._load_unit_name_lookup", new=AsyncMock(return_value=lookup))
    )
    stack.enter_context(patch.object(mc, "apply_create_audit", new=lambda payload, user: None))
    stack.enter_context(patch.object(mc, "apply_update_audit", new=lambda row, user: None))
    # 建单 / 改单现在会按工单解析来源仓 / 线边仓：这组用例只看部门 / 日期 / 行号，默认按「都没解析到」；
    # 解析规则另有专门用例（test_material_call_warehouses_at_create_and_update）
    from apps.kuaizhizao.models.work_order import WorkOrder

    stack.enter_context(patch.object(WorkOrder, "get_or_none", new=AsyncMock(return_value=None)))
    stack.enter_context(
        patch.object(
            mc.MaterialCallService,
            "resolve_call_warehouses",
            new=AsyncMock(
                return_value=mc.MaterialCallWarehousePreview(
                    source_warehouse=mc.MaterialCallWarehousePreviewItem(resolved=False),
                    target_warehouse=mc.MaterialCallWarehousePreviewItem(resolved=False),
                )
            ),
        )
    )

    # 明细 filter 的替身默认回放本次创建的明细行（真实库里建单后能查到）
    created_rows: List[Any] = []
    created: Dict[str, Any] = {"lines": created_rows}

    async def _create_header(**kwargs: Any):
        rec["headers"].append(dict(kwargs))
        created["header"] = _call_stub(**{k: v for k, v in kwargs.items() if k != "uuid"})
        return created["header"]

    async def _create_line(**kwargs: Any):
        rec["lines"].append(dict(kwargs))
        row = _call_line(id=len(rec["lines"]), **kwargs)
        created_rows.append(row)
        return row

    async def _get_header(**kwargs: Any):
        return created.get("header") or _call_stub()

    stack.enter_context(patch.object(mc.MaterialCallRequest, "create", new=_create_header))
    stack.enter_context(patch.object(mc.MaterialCallRequest, "get", new=_get_header))
    stack.enter_context(patch.object(mc.MaterialCallRequest, "get_or_none", new=_get_header))
    stack.enter_context(patch.object(mc.MaterialCallRequestItem, "create", new=_create_line))
    stack.enter_context(
        patch.object(
            mc.MaterialCallRequestItem, "filter",
            new=lambda *a, **k: _Rows(list(lines if lines is not None else created.get("lines", []))),
        )
    )
    return rec, lookup


def test_material_call_create_saves_date_department_attachments_and_line_remarks():
    with ExitStack() as stack:
        rec, lookup = _call_env(stack)
        service = mc.MaterialCallService()
        data = MaterialCallRequestCreate(
            work_order_id=8001,
            work_order_code="WO-1",
            items=[
                MaterialCallLineCreate(material_id=11, requested_quantity=Decimal("4"), remarks="线边快用完"),
                # 单位没给：取物料基本单位并统一成目录名称
                MaterialCallLineCreate(material_id=11, material_unit="pcs", requested_quantity=Decimal("1")),
            ],
            call_reason="LOSS",
            department_id=2,
            attachments=[{"name": "a.pdf", "url": "u"}],
        )

        response = asyncio.run(service.create_call_request(1, data, _USER))

    header = rec["headers"][0]
    # 单据日期没传取发起时间；部门按请求的 id 落快照；附件落库
    assert header["call_date"] is not None
    assert rec["dept"][0]["department_id"] == 2
    assert header["department_id"] == 2
    assert header["attachments"] == [{"name": "a.pdf", "url": "u"}]
    assert [line["line_no"] for line in rec["lines"]] == [1, 2]
    assert rec["lines"][0]["remarks"] == "线边快用完"
    assert rec["lines"][1]["material_unit"] == "目录名(pcs)"
    assert lookup.calls[0] == "pcs"
    # 响应带出单据日期 / 部门 / 附件
    assert response.call_date == header["call_date"]
    assert response.department_name == "生产部"
    assert response.attachments == [{"name": "a.pdf", "url": "u"}]


def test_material_call_create_keeps_given_line_numbers():
    with ExitStack() as stack:
        rec, _ = _call_env(stack)
        service = mc.MaterialCallService()
        data = MaterialCallRequestCreate(
            work_order_id=8001,
            work_order_code="WO-1",
            items=[
                # 请求体带了行号按带来的（补一行插在中间时行号不必连续）；没带的按明细顺序
                MaterialCallLineCreate(line_no=1, material_id=11, requested_quantity=Decimal("4")),
                MaterialCallLineCreate(line_no=5, material_id=11, requested_quantity=Decimal("1")),
                MaterialCallLineCreate(material_id=11, requested_quantity=Decimal("2")),
            ],
            call_reason="LOSS",
        )

        response = asyncio.run(service.create_call_request(1, data, _USER))

    assert [line["line_no"] for line in rec["lines"]] == [1, 5, 3]
    assert [line.line_no for line in response.items] == [1, 5, 3]


def test_material_call_update_department_only_when_provided():
    with ExitStack() as stack:
        rec, _ = _call_env(
            stack,
            lines=[_call_line(id=1), _call_line(id=2, material_id=12, material_code="M12", material_name="物料12", line_no=2)],
        )
        service = mc.MaterialCallService()
        call = _call_stub(department_id=2, department_name="生产部")
        stack.enter_context(patch.object(mc.MaterialCallRequest, "get_or_none", new=AsyncMock(return_value=call)))

        asyncio.run(service.update_call_request(1, 5001, MaterialCallRequestUpdate(remarks="改备注"), _USER))
        assert (call.department_id, call.department_name) == (2, "生产部")

        asyncio.run(service.update_call_request(1, 5001, MaterialCallRequestUpdate(department_id=None), _USER))
        assert (call.department_id, call.department_name) == (None, None)

        asyncio.run(service.update_call_request(1, 5001, MaterialCallRequestUpdate(department_id=7), _USER))
        assert (call.department_id, call.department_name) == (7, "按id解析")


# ───────── 叫料单的来源仓 / 线边仓（建单时解析、改单时指定） ─---------

_WO = SimpleNamespace(id=8001, code="WO-1", workshop_id=None, work_center_id=None)


def _warehouse_preview(source=None, target=None) -> Any:
    def _item(pair: Any) -> Any:
        if pair is None:
            return mc.MaterialCallWarehousePreviewItem(resolved=False, reason="unresolved")
        return mc.MaterialCallWarehousePreviewItem(
            resolved=True, warehouse_id=pair[0], warehouse_name=pair[1]
        )

    return mc.MaterialCallWarehousePreview(
        source_warehouse=_item(source), target_warehouse=_item(target)
    )


def _stub_call_warehouses(stack: ExitStack, source=None, target=None) -> List[Dict[str, Any]]:
    """替换「按工单解析来源仓 / 线边仓」；返回调用记录。"""
    calls: List[Dict[str, Any]] = []

    async def _resolve(self, tenant_id, work_order, *, source_warehouse_id=None, target_warehouse_id=None):
        calls.append(
            {
                "tenant_id": tenant_id,
                "work_order": work_order,
                "source": source_warehouse_id,
                "target": target_warehouse_id,
            }
        )
        return _warehouse_preview(source, target)

    stack.enter_context(patch.object(mc.MaterialCallService, "resolve_call_warehouses", new=_resolve))
    return calls


def _call_input(**overrides: Any) -> MaterialCallRequestCreate:
    data = dict(
        work_order_id=8001,
        work_order_code="WO-1",
        items=[MaterialCallLineCreate(material_id=11, requested_quantity=Decimal("4"))],
        call_reason="LOSS",
    )
    data.update(overrides)
    return MaterialCallRequestCreate(**data)


def test_material_call_create_writes_resolved_warehouses_on_header():
    """请求体没给来源仓 / 线边仓：建单时按叫料单关联的工单解析并落到表头。"""
    with ExitStack() as stack:
        rec, _ = _call_env(stack)
        wo_lookups = AsyncMock(return_value=_WO)
        stack.enter_context(patch("apps.kuaizhizao.models.work_order.WorkOrder.get_or_none", new=wo_lookups))
        calls = _stub_call_warehouses(stack, source=(3, "主仓一"), target=(8, "线边仓A"))

        asyncio.run(mc.MaterialCallService().create_call_request(1, _call_input(), _USER))

    assert wo_lookups.await_args.kwargs["id"] == 8001
    assert calls[0]["work_order"] is _WO
    assert (calls[0]["source"], calls[0]["target"]) == (None, None)
    header = rec["headers"][0]
    assert (header["source_warehouse_id"], header["target_warehouse_id"]) == (3, 8)


def test_material_call_create_hands_explicit_warehouses_to_validation():
    with ExitStack() as stack:
        rec, _ = _call_env(stack)
        stack.enter_context(patch("apps.kuaizhizao.models.work_order.WorkOrder.get_or_none", new=AsyncMock(return_value=_WO)))
        calls = _stub_call_warehouses(stack, source=(5, "指定主仓"), target=(9, "指定线边仓"))

        asyncio.run(
            mc.MaterialCallService().create_call_request(
                1, _call_input(source_warehouse_id=5, target_warehouse_id=9), _USER
            )
        )

    # 请求体显式给了仓：原样交给解析校验（仓不存在、线边仓停用时由它报错），不再按工单解析
    assert (calls[0]["source"], calls[0]["target"]) == (5, 9)
    header = rec["headers"][0]
    assert (header["source_warehouse_id"], header["target_warehouse_id"]) == (5, 9)


def test_material_call_create_leaves_warehouses_blank_when_unresolved():
    """工单关联了多个仓（或没配）解析不出：建单不被拦，表头先留空，完成备料时再报错让用户指定。"""
    with ExitStack() as stack:
        rec, _ = _call_env(stack)
        _stub_call_warehouses(stack)

        asyncio.run(mc.MaterialCallService().create_call_request(1, _call_input(), _USER))

    header = rec["headers"][0]
    assert header["source_warehouse_id"] is None
    assert header["target_warehouse_id"] is None


def test_material_call_update_sets_source_and_keeps_header_target():
    with ExitStack() as stack:
        _call_env(stack)
        call = _call_stub(source_warehouse_id=None, target_warehouse_id=8)
        stack.enter_context(patch.object(mc.MaterialCallRequest, "get_or_none", new=AsyncMock(return_value=call)))
        stack.enter_context(patch("apps.kuaizhizao.models.work_order.WorkOrder.get_or_none", new=AsyncMock(return_value=_WO)))
        calls = _stub_call_warehouses(stack, source=(3, "主仓一"), target=(8, "线边仓A"))

        asyncio.run(
            mc.MaterialCallService().update_call_request(
                1, 5001, MaterialCallRequestUpdate(source_warehouse_id=3), _USER
            )
        )

    # 只传了来源仓：线边仓沿用表头现值
    assert (calls[0]["source"], calls[0]["target"]) == (3, 8)
    assert (call.source_warehouse_id, call.target_warehouse_id) == (3, 8)


def test_material_call_update_leaves_warehouses_alone_when_not_provided():
    with ExitStack() as stack:
        _call_env(stack)
        call = _call_stub(source_warehouse_id=None)
        stack.enter_context(patch.object(mc.MaterialCallRequest, "get_or_none", new=AsyncMock(return_value=call)))
        calls = _stub_call_warehouses(stack, source=(3, "主仓一"), target=(9, "线边仓B"))

        asyncio.run(
            mc.MaterialCallService().update_call_request(
                1, 5001, MaterialCallRequestUpdate(remarks="改备注"), _USER
            )
        )

    # 没传仓库就不解析、不改
    assert calls == []
    assert call.source_warehouse_id is None


def test_material_call_update_rejects_warehouse_change_after_completed():
    with ExitStack() as stack:
        _call_env(stack)
        call = _call_stub(status="completed")
        stack.enter_context(patch.object(mc.MaterialCallRequest, "get_or_none", new=AsyncMock(return_value=call)))

        with pytest.raises(ValidationError):
            asyncio.run(
                mc.MaterialCallService().update_call_request(
                    1, 5001, MaterialCallRequestUpdate(source_warehouse_id=3), _USER
                )
            )

    assert call.source_warehouse_id == 5


def test_resolve_call_warehouses_reports_ambiguity_without_raising():
    from apps.kuaizhizao.utils import warehouse_resolver as wr

    source_resolver = AsyncMock(
        side_effect=BusinessLogicError(
            "存在多个可用主仓，请指定拣选来源仓库", details={"reason": "source_warehouse_ambiguous"}
        )
    )
    target_resolver = AsyncMock(return_value=(8, "线边仓A"))
    with ExitStack() as stack:
        stack.enter_context(patch.object(wr, "resolve_source_warehouse_for_work_order", new=source_resolver))
        stack.enter_context(patch.object(wr, "resolve_line_side_warehouse_for_work_order", new=target_resolver))

        preview = asyncio.run(mc.MaterialCallService().resolve_call_warehouses(1, _WO))

    # 有歧义不在这里报错：带原因返回（建单留空，完成备料时再按同一规则报错）
    assert preview.source_warehouse.resolved is False
    assert preview.source_warehouse.reason == "source_warehouse_ambiguous"
    assert preview.source_warehouse.message == "存在多个可用主仓，请指定拣选来源仓库"
    assert preview.target_warehouse.resolved is True
    assert (preview.target_warehouse.warehouse_id, preview.target_warehouse.warehouse_name) == (8, "线边仓A")


def test_resolve_call_warehouses_validates_explicit_and_rejects_same_warehouse():
    from apps.kuaizhizao.utils import warehouse_resolver as wr

    source_resolver = AsyncMock(return_value=(5, "主仓五"))
    target_resolver = AsyncMock(return_value=(9, "线边仓九"))
    with ExitStack() as stack:
        stack.enter_context(patch.object(wr, "resolve_source_warehouse_for_work_order", new=source_resolver))
        stack.enter_context(patch.object(wr, "resolve_line_side_warehouse_for_work_order", new=target_resolver))
        service = mc.MaterialCallService()

        preview = asyncio.run(
            service.resolve_call_warehouses(1, _WO, source_warehouse_id=5, target_warehouse_id=9)
        )
        # 显式指定的仓交给解析校验（不存在 / 线边仓停用时由它报错）
        assert source_resolver.await_args.args[2] == 5
        assert target_resolver.await_args.args[2] == 9
        assert (preview.source_warehouse.warehouse_id, preview.target_warehouse.warehouse_id) == (5, 9)

        target_resolver.side_effect = None
        target_resolver.return_value = (5, "同一个仓")
        with pytest.raises(BusinessLogicError):
            asyncio.run(
                service.resolve_call_warehouses(1, _WO, source_warehouse_id=5, target_warehouse_id=5)
            )


def test_preview_call_warehouses_requires_work_order():
    with ExitStack() as stack:
        stack.enter_context(patch("apps.kuaizhizao.models.work_order.WorkOrder.get_or_none", new=AsyncMock(return_value=None)))

        with pytest.raises(NotFoundError):
            asyncio.run(mc.MaterialCallService().preview_call_warehouses(1, 8001))


# ───────── 叫料完成备料（主仓 → 线边） ─────────


def _stage_env(stack: ExitStack, call: Any, lines: List[Any]):
    """叫料完成备料的环境桩；返回调用记录与库存加减桩。"""
    rec: Dict[str, Any] = {"convert_calls": []}
    stack.enter_context(
        patch("apps.kuaizhizao.models.line_side_inventory.LineSideInventory.filter", new=lambda *a, **k: _Rows([]))
    )
    stack.enter_context(
        patch.object(mc.MaterialCallRequestItem, "filter", new=lambda *a, **k: _Rows(lines))
    )
    stack.enter_context(
        patch("apps.kuaizhizao.models.work_order.WorkOrder.get_or_none", new=AsyncMock(return_value=_WO))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service._load_materials_by_ids",
            new=AsyncMock(return_value={11: _material(11, batch_managed=True)}),
        )
    )

    def _convert(**kwargs: Any):
        rec["convert_calls"].append(dict(kwargs))
        return _CONVERT()

    stack.enter_context(patch("apps.kuaizhizao.services.warehouse_service._convert_line_to_posting_quantities", new=_convert))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service._inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.quantity, "base_quantity": posting.base_quantity},
        )
    )
    stack.enter_context(
        patch("apps.kuaizhizao.utils.document_batch_snapshot.load_batch_date_snapshots", new=_batch_snapshots)
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.document_line_location.resolve_inbound_posting_location",
            new=AsyncMock(side_effect=_inbound_location_stub()),
        )
    )
    stack.enter_context(
        patch.object(
            BusinessConfigService, "get_business_config",
            new=AsyncMock(return_value={"parameters": {"warehouse": {"fifo": False}}}),
        )
    )
    decrease = AsyncMock(return_value=True)
    increase = AsyncMock(return_value=True)
    stack.enter_context(patch.object(inv.InventoryService, "_decrease_stock_no_atomic", new=decrease))
    stack.enter_context(patch.object(inv.InventoryService, "_increase_stock_no_atomic", new=increase))
    # 独立事务版的加减库存不得再被叫料完成备料调用（会在单据事务里嵌套独立事务，中途失败留半单）
    solo_decrease = AsyncMock(return_value=True)
    solo_increase = AsyncMock(return_value=True)
    stack.enter_context(patch.object(inv.InventoryService, "decrease_stock", new=solo_decrease))
    stack.enter_context(patch.object(inv.InventoryService, "increase_stock", new=solo_increase))
    return rec, decrease, increase, solo_decrease, solo_increase


def test_material_call_stage_posts_by_line_unit_in_same_transaction():
    with ExitStack() as stack:
        line = _call_line(id=1, material_unit="箱", delivered_quantity=Decimal("2"))
        # 旧客户端只传批号、不分摊数量：整量记在该批
        call = _call_stub(status="completed", source_warehouse_id=5, target_warehouse_id=9)
        rec, decrease, increase, solo_decrease, solo_increase = _stage_env(stack, call, [line])
        # 表头记了来源仓 / 目标线边仓：按表头上的仓库校验存在并取名称，不再自动解析
        resolve_src = AsyncMock(return_value=(5, "主仓"))
        resolve_tgt = AsyncMock(return_value=(9, "线边仓"))
        stack.enter_context(
            patch("apps.kuaizhizao.utils.warehouse_resolver.resolve_source_warehouse_for_work_order", new=resolve_src)
        )
        stack.enter_context(
            patch("apps.kuaizhizao.utils.warehouse_resolver.resolve_line_side_warehouse_for_work_order", new=resolve_tgt)
        )

        asyncio.run(
            mc.MaterialCallService()._stage_to_line_side_for_completed_call(
                1, call, _USER, batch_by_item_id={1: [("B1", Decimal("0"))]}
            )
        )

    resolve_src.assert_awaited_once_with(1, _WO, 5)
    resolve_tgt.assert_awaited_once_with(1, _WO, 9)
    solo_decrease.assert_not_awaited()
    solo_increase.assert_not_awaited()
    # 行数量按行单位换算后再过账（不再是裸行数量）；来源仓按仓级扣减
    assert rec["convert_calls"][0]["material_unit"] == "箱"
    dec_kwargs = decrease.await_args.kwargs
    assert dec_kwargs["warehouse_id"] == 5
    assert dec_kwargs["from_warehouse_id"] == 5
    assert dec_kwargs["to_warehouse_id"] == 9
    assert dec_kwargs["location_scoped"] is False
    assert dec_kwargs["quantity"] == Decimal("8")
    assert dec_kwargs["batch_no"] == "B1"
    assert dec_kwargs["work_order_id"] == 8001
    # 线边仓按默认库位收；台账行沿用所备批号的生产日期 / 有效期
    inc_kwargs = increase.await_args.kwargs
    assert inc_kwargs["warehouse_id"] == 9
    assert (inc_kwargs["location_id"], inc_kwargs["location_code"]) == (1009, "整仓-9")
    assert (inc_kwargs["ledger_production_date"], inc_kwargs["ledger_expiry_date"]) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (inc_kwargs["quantity"], inc_kwargs["batch_no"]) == (Decimal("8"), "B1")


def test_material_call_stage_resolves_missing_warehouses_and_writes_them_back():
    with ExitStack() as stack:
        call = _call_stub(status="completed", source_warehouse_id=None, target_warehouse_id=None)
        rec, decrease, increase, *_ = _stage_env(stack, call, [_call_line(id=1, delivered_quantity=Decimal("3"))])
        resolve_src = AsyncMock(return_value=(5, "主仓"))
        # （物料启用批号管理：完成时逐行确认批号）
        resolve_tgt = AsyncMock(return_value=(9, "线边仓"))
        stack.enter_context(
            patch("apps.kuaizhizao.utils.warehouse_resolver.resolve_source_warehouse_for_work_order", new=resolve_src)
        )
        stack.enter_context(
            patch("apps.kuaizhizao.utils.warehouse_resolver.resolve_line_side_warehouse_for_work_order", new=resolve_tgt)
        )

        asyncio.run(
            mc.MaterialCallService()._stage_to_line_side_for_completed_call(
                1, call, _USER, batch_by_item_id={1: [("B1", Decimal("0"))]}
            )
        )

    # 表头没记仓库：按工单解析（不传显式仓库），结果写回表头
    resolve_src.assert_awaited_once_with(1, _WO, None)
    resolve_tgt.assert_awaited_once_with(1, _WO, None)
    assert (call.source_warehouse_id, call.target_warehouse_id) == (5, 9)
    assert decrease.await_args.kwargs["warehouse_id"] == 5
    assert increase.await_args.kwargs["warehouse_id"] == 9
    # 没传批号：物料启用批号管理且未开先进先出时须指定批号
    assert rec["convert_calls"][0]["material_unit"] == "个"


def test_material_call_stage_ambiguous_warehouse_blocks_posting():
    with ExitStack() as stack:
        call = _call_stub(status="completed", source_warehouse_id=None, target_warehouse_id=9)
        _, decrease, increase, *_ = _stage_env(stack, call, [_call_line(id=1, delivered_quantity=Decimal("3"))])
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.warehouse_resolver.resolve_source_warehouse_for_work_order",
                new=AsyncMock(
                    side_effect=BusinessLogicError(
                        "存在多个可用主仓，请指定拣选来源仓库",
                        details={"reason": "source_warehouse_ambiguous"},
                    )
                ),
            )
        )

        with pytest.raises(BusinessLogicError, match="补料过账需要来源仓库"):
            asyncio.run(mc.MaterialCallService()._stage_to_line_side_for_completed_call(1, call, _USER))

    # 有歧义就整单拦住，不取「首个启用仓」顶替，也不过账
    decrease.assert_not_awaited()
    increase.assert_not_awaited()
    assert call.source_warehouse_id is None


def test_batching_sync_shortage_lines_resolves_source_warehouse_only_when_needed():
    with ExitStack() as stack:
        service, rec, *_ = _batching_env(stack)
        order = _order_stub(warehouse_id=None, warehouse_name=None)
        work_order = SimpleNamespace(id=8001, code="WO-1", workshop_id=None, work_center_id=None)
        stack.enter_context(patch.object(bo.BatchingOrderItem, "filter", new=lambda *a, **k: _Rows([])))
        resolve = AsyncMock(return_value=(5, "主仓"))
        stack.enter_context(patch.object(bo, "resolve_source_warehouse_for_work_order", new=resolve))
        service.get_batching_order_by_id = AsyncMock(return_value="detail")
        shortage = SimpleNamespace(material_id=11, material_code="M11", material_name="物料11", material_unit="pcs")

        # 工单没有缺料行：不需要解析仓库（歧义也不该在这里报错）
        service._get_pick_shortage_lines = AsyncMock(return_value=([], None))
        asyncio.run(service._sync_shortage_lines_to_draft_order(1, order, work_order))
        resolve.assert_not_awaited()

        # 有缺料行且单头没记拣选仓：按工单解析（不传显式仓库），结果记回单头与新行
        service._get_pick_shortage_lines = AsyncMock(return_value=([(shortage, Decimal("3"))], None))
        asyncio.run(service._sync_shortage_lines_to_draft_order(1, order, work_order))
        resolve.assert_awaited_once_with(1, work_order, None)
        assert (order.warehouse_id, order.warehouse_name) == (5, "主仓")
        assert (rec["lines"][-1]["warehouse_id"], rec["lines"][-1]["warehouse_name"]) == (5, "主仓")
