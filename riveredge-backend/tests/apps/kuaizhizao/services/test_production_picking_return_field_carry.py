"""生产领料 / 退料字段携带（内存桩，不依赖数据库）。

批次 4 生产（一）：
- 领料 / 退料明细记录行号（请求体带了正整数且不重复按带来的，其余按顺序续编）与所涉批号的生产日期 / 有效期快照
  （行上没给时按批号档案取，只补空值）；
- 退料行回链领料行时，规格 / 批号 / 批次日期随领料行带到退料行，库位只有退回同一个仓才带，副数量按比例折算；
- 退料单表头记录经办部门（显式传了名称以部门主数据为准；没传取来源领料单的领用部门，其次制单人所在部门）与附件；
- 确认退料：换了批号日期跟新批号走、确认时手录的生产日期优先；过账按行库位（没选按仓库默认库位并写回行上），
  台账生产日期 / 有效期取行上快照；撤回退料按同一库位冲减；
- 确认领料改批号时行上的批号日期跟着走；多批拆行时克隆行带行号（单据内顺延）与各自批号的日期快照。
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

from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.schemas.warehouse import (
    InboundConfirmationItem,
    InboundConfirmationRequest,
    OutboundConfirmationItem,
    OutboundConfirmationRequest,
    ProductionPickingCreate,
    ProductionPickingItemEditLine,
    ProductionPickingUpdate,
    ProductionReturnCreate,
    ProductionReturnUpdate,
)
from apps.kuaizhizao.services import warehouse_service as ws
from apps.kuaizhizao.utils import production_line_fields as plf
from apps.kuaizhizao.utils.production_line_fields import (
    finalize_production_lines,
    inherit_return_line_from_picking_line,
    resolve_line_numbers,
)
from infra.exceptions.exceptions import BusinessLogicError


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    """最小的 filter() 替身：自身可 await，update / all / values_list 记录调用（不改动行）。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []
        self.calls = 0

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        return len(self.rows)

    def order_by(self, *args: Any, **kwargs: Any):
        return self

    async def all(self):
        return list(self.rows)

    async def values_list(self, *args: Any, **kwargs: Any):
        return [getattr(row, "line_no", None) for row in self.rows]


class _AppliedRows(_Rows):
    """update 会真正写到行上的替身（确认流程后续步骤要读到前面步骤写入的批号）。"""

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        for row in self.rows:
            for key, value in kwargs.items():
                setattr(row, key, value)
        return len(self.rows)


class _Saveable(SimpleNamespace):
    saved = 0

    async def save(self):
        self.saved += 1


class _FirstRow:
    def __init__(self, row: Any):
        self.row = row

    async def first(self):
        return self.row


class _ValuesListStub:
    def __init__(self, row: Any = None):
        self.row = row

    def values_list(self, *args: Any, **kwargs: Any):
        return _FirstRow(self.row)


def _material(material_id: int) -> SimpleNamespace:
    return SimpleNamespace(
        id=material_id,
        code=f"M{material_id}",
        main_code=f"M{material_id}",
        name=f"物料{material_id}",
        specification="10uF",
        base_unit="个",
        batch_managed=False,
        serial_managed=False,
    )


def _return_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=7101,
        tenant_id=1,
        return_code="PR7101",
        work_order_id=501,
        work_order_code="WO501",
        picking_id=8001,
        picking_code="PP8001",
        warehouse_id=5,
        warehouse_name="一号仓",
        status="待退料",
        returner_id=None,
        returner_name=None,
        return_time=datetime(2026, 12, 6, 9, 0, 0),
        review_status="待审核",
        department_id=None,
        department_name=None,
        notes=None,
        attachments=None,
        created_by=3,
        created_by_name="制单人",
        updated_by=3,
        updated_by_name="制单人",
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _picking_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=8001,
        tenant_id=1,
        picking_code="PP8001",
        work_order_id=501,
        work_order_code="WO501",
        status="待领料",
        picker_id=9,
        picker_name="张三",
        pick_department_id=2,
        pick_department_code="SC",
        pick_department_name="生产部",
        notes=None,
        attachments=None,
        created_by=3,
        created_by_name="制单人",
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _picking_line(line_id: int, material_id: int = 11, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        picking_id=8001,
        line_no=1,
        work_order_id=501,
        work_order_code="WO501",
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_spec=None,
        material_unit="个",
        required_quantity=Decimal("30"),
        picked_quantity=Decimal("30"),
        remaining_quantity=Decimal("0"),
        warehouse_id=None,
        warehouse_name=None,
        location_id=None,
        location_code=None,
        status="待领料",
        batch_number=None,
        production_date=None,
        expiry_date=None,
        notes=None,
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _return_item_payload(material_id: int = 11, **overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        return_quantity=10,
        warehouse_id=5,
        warehouse_name="一号仓",
    )
    base.update(overrides)
    return base


def _return_item_row(line_id: int, **overrides: Any) -> _Saveable:
    base = dict(
        id=line_id,
        return_id=7101,
        tenant_id=1,
        line_no=line_id,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        return_quantity=Decimal("10"),
        warehouse_id=5,
        warehouse_name="一号仓",
        location_id=None,
        location_code=None,
        batch_number=None,
        production_date=None,
        expiry_date=None,
        serial_numbers=None,
    )
    base.update(overrides)
    return _Saveable(**base)


_PICKED = dict(
    material_spec="10uF",
    batch_number="B1",
    production_date=date(2026, 11, 1),
    expiry_date=date(2027, 11, 1),
    warehouse_id=5,
    warehouse_name="一号仓",
    location_id=77,
    location_code="A-01",
    aux_quantity=Decimal("3"),
    aux_unit="包",
    unit_conversion_rate=Decimal("10"),
)


# ───────── 行号 / 退料行继承 / 建单收尾（纯函数） ─────────


def test_resolve_line_numbers_keeps_unique_positive_and_renumbers_the_rest():
    # 带了合法行号的按带来的，其余顺号续编并跳过已占用的号；重复的只认第一个
    assert resolve_line_numbers(4, [None, 7, 7, 0]) == [1, 7, 2, 3]
    assert resolve_line_numbers(3, [3, 1, 1]) == [3, 1, 2]
    # 追加到已有单据：从 start 起续编
    assert resolve_line_numbers(3, ["", "4", None], start=2) == [2, 4, 3]
    assert resolve_line_numbers(2, None, start=6) == [6, 7]


def test_inherit_return_line_carries_batch_information_and_scales_aux():
    source = _picking_line(71, 11, **_PICKED)
    payload = _return_item_payload(11, return_quantity=10, warehouse_name="")
    inherit_return_line_from_picking_line(payload, source)

    assert payload["material_spec"] == "10uF"
    assert payload["batch_number"] == "B1"
    assert payload["production_date"] == date(2026, 11, 1)
    assert payload["expiry_date"] == date(2027, 11, 1)
    # 回到领料行所在的仓：带库位；副数量按退料比例折算（3 包 × 10 / 30）
    assert payload["location_id"] == 77
    assert payload["location_code"] == "A-01"
    assert payload["aux_quantity"] == Decimal("1")
    assert payload["aux_unit"] == "包"
    assert payload["unit_conversion_rate"] == Decimal("10")


def test_inherit_return_line_keeps_explicit_values():
    source = _picking_line(71, 11, **_PICKED)
    payload = _return_item_payload(
        11,
        material_spec="自填规格",
        batch_number="B9",
        production_date=date(2026, 5, 1),
        aux_quantity=Decimal("2"),
    )
    inherit_return_line_from_picking_line(payload, source)

    # 请求体显式给了的不动
    assert payload["material_spec"] == "自填规格"
    assert payload["batch_number"] == "B9"
    assert payload["production_date"] == date(2026, 5, 1)
    assert payload["expiry_date"] == date(2027, 11, 1)
    assert payload["aux_quantity"] == Decimal("2")


def test_inherit_return_line_does_not_carry_location_into_another_warehouse():
    source = _picking_line(71, 11, **_PICKED)
    payload = _return_item_payload(11, warehouse_id=6, warehouse_name="二号仓")
    inherit_return_line_from_picking_line(payload, source)

    # 库位属于领料行所在的仓：退到别的仓不带库位，批号 / 日期仍随领料行
    assert payload["warehouse_id"] == 6
    assert payload["warehouse_name"] == "二号仓"
    assert "location_id" not in payload
    assert "location_code" not in payload
    assert payload["batch_number"] == "B1"


def test_inherit_return_line_fills_warehouse_when_missing():
    source = _picking_line(71, 11, **_PICKED)
    payload = _return_item_payload(11)
    payload.pop("warehouse_id")
    payload.pop("warehouse_name")
    inherit_return_line_from_picking_line(payload, source)

    assert payload["warehouse_id"] == 5
    assert payload["warehouse_name"] == "一号仓"
    assert payload["location_id"] == 77


def test_inherit_return_line_aux_uses_picked_quantity_when_required_is_zero():
    source = _picking_line(
        71,
        11,
        required_quantity=Decimal("0"),
        picked_quantity=Decimal("20"),
        aux_quantity=Decimal("2"),
        aux_unit="包",
    )
    payload = _return_item_payload(11, return_quantity=5)
    inherit_return_line_from_picking_line(payload, source)

    # 领料行需求数量为 0：按已领数量折算（2 × 5 / 20）
    assert payload["aux_quantity"] == Decimal("0.5")


def test_inherit_return_line_without_source_aux_leaves_aux_empty():
    payload = _return_item_payload(11)
    inherit_return_line_from_picking_line(payload, _picking_line(71, 11, batch_number="B1"))

    assert payload["batch_number"] == "B1"
    assert payload.get("aux_quantity") is None


def test_finalize_production_lines_sets_line_no_spec_and_batch_dates():
    dates = {
        (11, "B1"): (date(2026, 11, 1), date(2027, 11, 1)),
        (12, "B2"): (date(2026, 11, 2), date(2027, 11, 2)),
    }
    rows = [
        _picking_line(1, 11, material_spec=None, batch_number="B1"),
        _picking_line(2, 12, material_spec="自填", batch_number="B2", line_no=5, production_date=date(2026, 10, 1)),
        _picking_line(3, 11, material_spec="行上规格", batch_number=None),
    ]
    with ExitStack() as stack:
        stack.enter_context(
            patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value=dates))
        )
        stack.enter_context(
            patch.object(
                ws, "_load_document_line_materials", new=AsyncMock(return_value={11: _material(11), 12: _material(12)})
            )
        )
        asyncio.run(finalize_production_lines(1, rows, requested_line_nos=[None, 5]))

    assert [row.line_no for row in rows] == [1, 5, 2]
    # 规格没给取物料主数据；行上已有规格的不动
    assert [row.material_spec for row in rows] == ["10uF", "自填", "行上规格"]
    # 批次日期只补空值：行上录了生产日期的保留，有效期按批号补；没批号的行不取
    assert (rows[0].production_date, rows[0].expiry_date) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (rows[1].production_date, rows[1].expiry_date) == (date(2026, 10, 1), date(2027, 11, 2))
    assert (rows[2].production_date, rows[2].expiry_date) == (None, None)


def test_finalize_production_lines_continues_line_numbers_from_start():
    rows = [_picking_line(1, 11, material_spec="10uF"), _picking_line(2, 11, material_spec="10uF")]
    with ExitStack() as stack:
        stack.enter_context(patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})))
        asyncio.run(finalize_production_lines(1, rows, start=4))

    assert [row.line_no for row in rows] == [4, 5]


# ───────── 退料：建单 / 保存 ─────────


def _return_create_env(stack: ExitStack, *, picking_lines: List[Any], source_department: Any = None):
    """退料建单路径的外围依赖全部打桩；返回 (service, 记录器)。"""
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(
        patch.object(WorkOrder, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=501, code="WO501", name="工单")))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.work_order.assert_work_order_capability",
            new=MagicMock(),
        )
    )
    rec: Dict[str, Any] = {"lines": [], "department_calls": []}

    async def _create(**kwargs: Any):
        rec["header"] = dict(kwargs)
        return _return_header(
            **{k: v for k, v in kwargs.items() if k not in ("created_by_name", "updated_by_name")}
        )

    stack.enter_context(patch.object(ws.ProductionReturn, "create", new=_create))
    stack.enter_context(
        patch.object(ws.ProductionReturnItem, "bulk_create", new=_bulk_create_into(rec))
    )
    stack.enter_context(
        patch.object(ws.ProductionPickingItem, "filter", new=lambda *a, **k: _Rows(picking_lines))
    )
    picking_calls: List[Dict[str, Any]] = []

    def _picking_filter(*args: Any, **kwargs: Any):
        picking_calls.append(dict(kwargs))
        return _ValuesListStub(source_department)

    stack.enter_context(patch.object(ws.ProductionPicking, "filter", new=_picking_filter))
    stack.enter_context(
        patch.object(ws.ProductionPicking, "get_or_none", new=AsyncMock(return_value=_picking_header()))
    )
    stack.enter_context(
        patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={}))
    )
    stack.enter_context(
        patch.object(ws, "_load_document_line_materials", new=AsyncMock(return_value={11: _material(11), 12: _material(12)}))
    )

    async def _department(*, department_id: Any, staff_user_id: Any, fallback_user_id: Any = None) -> Dict[str, Any]:
        rec["department_calls"].append({"department_id": department_id, "fallback_user_id": fallback_user_id})
        return {"department_id": 9, "department_name": "质检部"} if department_id else {
            "department_id": 4,
            "department_name": "装配车间",
        }

    stack.enter_context(patch.object(ws, "resolve_department_snapshot", new=_department))
    relation_cls = MagicMock()
    relation_cls.return_value.create_relation = AsyncMock()
    stack.enter_context(
        patch("apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService", new=relation_cls)
    )

    service = ws.ProductionReturnService()
    service.batch_work_orders_have_returnable_picking = AsyncMock(return_value={501: True})
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service.generate_code = AsyncMock(return_value="PR7101")
    rec["picking_calls"] = picking_calls
    return service, rec


def _bulk_create_into(rec: Dict[str, Any]):
    async def _bulk(rows: List[Any]):
        rec["lines"] = list(rows)

    return _bulk


def _return_create_data(**overrides: Any) -> ProductionReturnCreate:
    base: Dict[str, Any] = dict(
        work_order_id=501,
        work_order_code="WO501",
        picking_id=8001,
        picking_code="PP8001",
        warehouse_id=5,
        warehouse_name="一号仓",
        items=[_return_item_payload(11, picking_item_id=71)],
    )
    base.update(overrides)
    return ProductionReturnCreate(**base)


def test_return_create_links_picking_line_and_carries_line_information():
    picking_lines = [_picking_line(71, 11, **_PICKED), _picking_line(72, 12)]
    with ExitStack() as stack:
        service, rec = _return_create_env(
            stack, picking_lines=picking_lines, source_department=("2", "生产部")
        )
        attachments = [{"name": "退料照片.png", "url": "/files/return.png"}]
        data = _return_create_data(
            attachments=attachments,
            items=[
                _return_item_payload(11, picking_item_id=71, return_quantity=10),
                _return_item_payload(12, picking_item_id=72, line_no=6),
            ],
        )
        result = asyncio.run(service.create_production_return(1, data, created_by=3))

    first, second = rec["lines"]
    assert [first.line_no, second.line_no] == [1, 6]
    # 回链领料行：规格 / 批号 / 批次日期 / 库位随领料行带到退料行，副数量按退料比例折算
    assert first.picking_item_id == 71
    assert first.material_spec == "10uF"
    assert first.batch_number == "B1"
    assert first.production_date == date(2026, 11, 1)
    assert first.expiry_date == date(2027, 11, 1)
    assert first.location_id == 77
    assert first.aux_quantity == Decimal("1")
    assert first.aux_unit == "包"
    assert first.unit_conversion_rate == Decimal("10")
    # 部门：没传取来源领料单的领用部门（id + 名称快照），不去制单人部门里找
    assert rec["header"]["department_id"] == 2
    assert rec["header"]["department_name"] == "生产部"
    assert rec["department_calls"] == []
    assert rec["header"]["attachments"] == attachments
    assert result.attachments == attachments


def test_return_create_department_falls_back_to_creator_department():
    with ExitStack() as stack:
        service, rec = _return_create_env(
            stack, picking_lines=[_picking_line(71, 11)], source_department=None
        )
        asyncio.run(service.create_production_return(1, _return_create_data(), created_by=3))

    # 来源领料单没登记部门：取制单人所在部门
    assert rec["department_calls"] == [{"department_id": None, "fallback_user_id": 3}]
    assert rec["header"]["department_id"] == 4
    assert rec["header"]["department_name"] == "装配车间"


def test_return_create_explicit_department_name_comes_from_master_data():
    with ExitStack() as stack:
        service, rec = _return_create_env(
            stack, picking_lines=[_picking_line(71, 11)], source_department=("2", "生产部")
        )
        data = _return_create_data(department_id=9, department_name="页面上的旧名字")
        asyncio.run(service.create_production_return(1, data, created_by=3))

    # 传了部门 id：名称以部门主数据为准，也不再去读来源领料单
    assert rec["department_calls"] == [{"department_id": 9, "fallback_user_id": None}]
    assert rec["header"]["department_id"] == 9
    assert rec["header"]["department_name"] == "质检部"
    assert rec["picking_calls"] == []


def test_return_update_snapshots_department_name_and_saves_attachments():
    with ExitStack() as stack:
        stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
        service = ws.ProductionReturnService()
        service.get_production_return_by_id = AsyncMock(return_value=_return_header())
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})
        header_rows = _Rows()
        stack.enter_context(patch.object(ws.ProductionReturn, "filter", new=lambda *a, **k: header_rows))
        stack.enter_context(patch.object(ws.ProductionReturn, "get", new=AsyncMock(return_value=_return_header())))
        department = AsyncMock(return_value={"department_id": 9, "department_name": "质检部"})
        stack.enter_context(patch.object(ws, "snapshot_department_field", new=department))

        attachments = [{"name": "a.png", "url": "/files/a.png"}]
        data = ProductionReturnUpdate(
            work_order_id=501,
            work_order_code="WO501",
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=9,
            notes="改一下",
            attachments=attachments,
        )
        asyncio.run(service.update_production_return(1, 7101, data, updated_by=3))

    header_update = header_rows.updates[0]
    # 部门改了：名称以部门主数据为准重新快照；附件落库
    assert department.await_args.args == (9,)
    assert header_update["department_id"] == 9
    assert header_update["department_name"] == "质检部"
    assert header_update["attachments"] == attachments
    assert header_update["notes"] == "改一下"


def test_return_update_explicit_null_department_clears_it():
    with ExitStack() as stack:
        stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
        service = ws.ProductionReturnService()
        service.get_production_return_by_id = AsyncMock(return_value=_return_header())
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})
        header_rows = _Rows()
        stack.enter_context(patch.object(ws.ProductionReturn, "filter", new=lambda *a, **k: header_rows))
        stack.enter_context(patch.object(ws.ProductionReturn, "get", new=AsyncMock(return_value=_return_header())))
        stack.enter_context(
            patch.object(
                ws,
                "snapshot_department_field",
                new=AsyncMock(return_value={"department_id": None, "department_name": None}),
            )
        )
        data = ProductionReturnUpdate(
            work_order_id=501,
            work_order_code="WO501",
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=None,
            department_name=None,
        )
        asyncio.run(service.update_production_return(1, 7101, data, updated_by=3))

    header_update = header_rows.updates[0]
    # 显式传空 = 清掉部门
    assert header_update["department_id"] is None
    assert header_update["department_name"] is None


# ───────── 退料：确认 / 撤回 ─────────


def _return_confirm_env(
    stack: ExitStack,
    items: List[Any],
    *,
    header: Optional[SimpleNamespace] = None,
    batch_dates: Any = None,
    snapshots: Any = None,
    auto_batch_no: Optional[str] = None,
):
    """确认退料 / 撤回退料路径的外围依赖全部打桩；返回 service 与各桩。"""
    head = header or _return_header()
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    # 确认 / 撤回带 serialize_stock_document 装饰器：在 stock_posting 模块里另开事务并取单据锁
    stack.enter_context(
        patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
    stack.enter_context(
        patch.object(ws.ProductionReturn, "get_or_none", new=AsyncMock(return_value=head))
    )
    stack.enter_context(patch.object(ws.ProductionReturn, "get", new=AsyncMock(return_value=head)))
    header_rows = _AppliedRows([head])
    stack.enter_context(patch.object(ws.ProductionReturn, "filter", new=lambda *a, **k: header_rows))
    item_rows = _AppliedRows(items)
    stack.enter_context(patch.object(ws.ProductionReturnItem, "filter", new=lambda *a, **k: item_rows))
    get_or_none = AsyncMock(return_value=items[0] if items else None)
    stack.enter_context(patch.object(ws.ProductionReturnItem, "get_or_none", new=get_or_none))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub.assert_inbound_hub_capability",
            new=MagicMock(),
        )
    )
    stack.enter_context(
        patch.object(
            ws,
            "_load_materials_by_ids",
            new=AsyncMock(return_value={11: _material(11)}),
        )
    )
    stack.enter_context(
        patch.object(
            ws,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(inventory_quantity=Decimal("10"), base_quantity=Decimal("10")),
        )
    )
    stack.enter_context(
        patch.object(
            ws,
            "_inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.inventory_quantity, "base_quantity": posting.base_quantity},
        )
    )
    batch_pair = AsyncMock(return_value=batch_dates or (None, None))
    stack.enter_context(patch.object(ws, "batch_date_pair", new=batch_pair))
    location_pair = AsyncMock(return_value=(77, "A-01"))
    stack.enter_context(patch.object(ws, "_resolve_line_location_pair", new=location_pair))

    # 行上选了库位就用行上的；没选按仓取默认库位，同仓只解析一次
    resolved: List[Dict[str, Any]] = []
    misses: List[int] = []

    async def _resolve_location(
        tenant_id: int,
        warehouse_id: int,
        *,
        location_id: Any = None,
        location_code: Any = None,
        material_label: str = "",
        default_cache: Any = None,
    ):
        resolved.append({"warehouse_id": warehouse_id, "location_id": location_id})
        if location_id:
            return int(location_id), location_code or f"L{location_id}"
        if default_cache is not None and int(warehouse_id) in default_cache:
            return default_cache[int(warehouse_id)]
        misses.append(int(warehouse_id))
        pair = (900, "整仓")
        if default_cache is not None:
            default_cache[int(warehouse_id)] = pair
        return pair

    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.document_line_location.resolve_inbound_posting_location",
            new=_resolve_location,
        )
    )
    increase = AsyncMock(return_value=True)
    decrease = AsyncMock(return_value=True)
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic",
            new=increase,
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic",
            new=decrease,
        )
    )
    stack.enter_context(
        patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value=snapshots or {}))
    )
    batch_helper = AsyncMock(return_value=auto_batch_no)
    stack.enter_context(
        patch("apps.kuaizhizao.services.batch_serial_helper.ensure_batch_no_for_item", new=batch_helper)
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.batch_serial_helper.ensure_serial_nos_for_item", new=AsyncMock(return_value=None))
    )
    stack.enter_context(
        patch(
            "apps.master_data.models.material.Material.get_or_none",
            new=AsyncMock(return_value=SimpleNamespace(batch_managed=auto_batch_no is not None, serial_managed=False)),
        )
    )

    service = ws.ProductionReturnService()
    service.get_production_return_by_id = AsyncMock(return_value=_return_header(status="已退料", items=list(items)))
    service.get_user_name = AsyncMock(return_value="张三")
    return service, {
        "increase": increase,
        "decrease": decrease,
        "item_rows": item_rows,
        "header_rows": header_rows,
        "get_or_none": get_or_none,
        "batch_pair": batch_pair,
        "location_pair": location_pair,
        "resolved": resolved,
        "misses": misses,
    }


def test_return_confirm_posts_line_location_and_fills_default_location():
    items = [
        _return_item_row(
            1, location_id=77, location_code="A-01", production_date=date(2026, 11, 1), expiry_date=date(2027, 11, 1)
        ),
        _return_item_row(2),
        _return_item_row(3),
    ]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, items)
        asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    first, second, third = (call.kwargs for call in rec["increase"].await_args_list)
    # 行上选了库位：按行库位过账，台账生产日期 / 有效期取行上快照
    assert first["warehouse_id"] == 5
    assert first["location_id"] == 77
    assert first["location_code"] == "A-01"
    assert first["ledger_production_date"] == date(2026, 11, 1)
    assert first["ledger_expiry_date"] == date(2027, 11, 1)
    # 行上没选库位：按仓库默认库位过账并写回行上；行上没有生产日期才按退料当天
    assert second["location_id"] == 900
    assert second["location_code"] == "整仓"
    assert second["ledger_production_date"] == date(2026, 12, 6)
    assert second["ledger_expiry_date"] is None
    assert third["location_id"] == 900
    assert (items[1].location_id, items[1].location_code) == (900, "整仓")
    assert items[1].saved == 1
    assert items[0].saved == 0
    # 同仓只解析一次默认库位
    assert rec["misses"] == [5]
    assert rec["header_rows"].updates[-1]["status"] == "已退料"


def test_return_confirm_uses_header_warehouse_when_line_has_none():
    items = [_return_item_row(1, warehouse_id=None)]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, items)
        asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    # 行上没有仓库：按表头仓库过账
    assert rec["increase"].await_args.kwargs["warehouse_id"] == 5


def test_return_confirm_blocks_when_no_warehouse_anywhere():
    items = [_return_item_row(1, warehouse_id=None)]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, items, header=_return_header(warehouse_id=None))
        with pytest.raises(BusinessLogicError, match="无法确定入库仓库"):
            asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    rec["increase"].assert_not_awaited()


def test_return_confirm_batch_change_moves_batch_dates():
    items = [_return_item_row(1, batch_number="B1", production_date=date(2026, 1, 1), expiry_date=date(2027, 1, 1))]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(
            stack, items, batch_dates=(date(2026, 12, 2), date(2027, 12, 2))
        )
        asyncio.run(
            service.confirm_return(
                1,
                7101,
                confirmed_by=3,
                confirmation_data=InboundConfirmationRequest(
                    items=[InboundConfirmationItem(item_id=1, batch_number="B2")]
                ),
            )
        )

    line_update = next(upd for upd in rec["item_rows"].updates if "batch_number" in upd)
    # 换了批号：生产日期 / 有效期跟着新批号走，过账也按新批号
    assert line_update == {
        "batch_number": "B2",
        "production_date": date(2026, 12, 2),
        "expiry_date": date(2027, 12, 2),
    }
    assert rec["increase"].await_args.kwargs["batch_no"] == "B2"


def test_return_confirm_same_batch_echo_keeps_line_batch_dates():
    # 确认弹窗会把行上已有的批号原样回传：批号没变，行上（建单时手录）的日期不能被档案值冲掉
    items = [_return_item_row(1, batch_number="B1", production_date=date(2026, 1, 1), expiry_date=date(2027, 1, 1))]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(
            stack, items, batch_dates=(date(2026, 11, 1), date(2027, 11, 1))
        )
        asyncio.run(
            service.confirm_return(
                1,
                7101,
                confirmed_by=3,
                confirmation_data=InboundConfirmationRequest(
                    items=[InboundConfirmationItem(item_id=1, batch_number="B1")]
                ),
            )
        )

    line_update = next(upd for upd in rec["item_rows"].updates if "batch_number" in upd)
    assert line_update == {"batch_number": "B1"}


def test_return_confirm_same_batch_fills_only_missing_dates():
    items = [_return_item_row(1, batch_number="B1")]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(
            stack, items, batch_dates=(date(2026, 11, 1), date(2027, 11, 1))
        )
        asyncio.run(
            service.confirm_return(
                1,
                7101,
                confirmed_by=3,
                confirmation_data=InboundConfirmationRequest(
                    items=[InboundConfirmationItem(item_id=1, batch_number="B1")]
                ),
            )
        )

    line_update = next(upd for upd in rec["item_rows"].updates if "batch_number" in upd)
    # 批号没动但行上日期为空：确认时按在行批号补
    assert line_update == {
        "batch_number": "B1",
        "production_date": date(2026, 11, 1),
        "expiry_date": date(2027, 11, 1),
    }


def test_return_confirm_location_code_comes_from_master_data():
    items = [_return_item_row(1)]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, items)
        asyncio.run(
            service.confirm_return(
                1,
                7101,
                confirmed_by=3,
                confirmation_data=InboundConfirmationRequest(
                    items=[InboundConfirmationItem(item_id=1, location_id=78)]
                ),
            )
        )

    line_update = next(upd for upd in rec["item_rows"].updates if "location_id" in upd)
    # 只传库位 id：编码取库位主数据，不再写「库位78」占位
    assert rec["location_pair"].await_args.kwargs["location_id"] == 78
    assert rec["location_pair"].await_args.kwargs["location_code"] is None
    assert line_update["location_code"] == "A-01"


def test_return_confirm_manual_dates_override_batch_archive():
    items = [_return_item_row(1, batch_number="B1")]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(
            stack, items, batch_dates=(date(2026, 12, 2), date(2027, 12, 2))
        )
        asyncio.run(
            service.confirm_return(
                1,
                7101,
                confirmed_by=3,
                confirmation_data=InboundConfirmationRequest(
                    items=[
                        InboundConfirmationItem(
                            item_id=1,
                            batch_number="B2",
                            manufacturing_date=datetime(2026, 12, 20),
                            expiry_date=datetime(2028, 1, 1),
                        )
                    ]
                ),
            )
        )

    line_update = next(upd for upd in rec["item_rows"].updates if "batch_number" in upd)
    # 确认时手录的生产日期 / 有效期优先于批号档案快照
    assert line_update["production_date"] == date(2026, 12, 20)
    assert line_update["expiry_date"] == datetime(2028, 1, 1)


def test_return_confirm_snapshots_dates_for_auto_filled_batch():
    items = [_return_item_row(1)]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(
            stack,
            items,
            auto_batch_no="AUTO1",
            snapshots={(11, "AUTO1"): (date(2026, 10, 1), date(2027, 10, 1))},
        )
        asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    # 物料启用批号管理、行上没填：自动补批号的同时落批号日期快照，台账按快照记生产日期
    assert items[0].batch_number == "AUTO1"
    assert items[0].production_date == date(2026, 10, 1)
    assert items[0].expiry_date == date(2027, 10, 1)
    kwargs = rec["increase"].await_args.kwargs
    assert kwargs["batch_no"] == "AUTO1"
    assert kwargs["ledger_production_date"] == date(2026, 10, 1)
    assert kwargs["ledger_expiry_date"] == date(2027, 10, 1)


def test_return_withdraw_decreases_same_warehouse_and_location():
    items = [_return_item_row(1, location_id=77, location_code="A-01", batch_number="B1")]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, items, header=_return_header(status="已退料"))
        asyncio.run(service.withdraw_return_confirmation(1, 7101, updated_by=3))

    kwargs = rec["decrease"].await_args.kwargs
    # 冲减口径与确认过账一致：按行仓库与确认时落在行上的库位冲
    assert kwargs["warehouse_id"] == 5
    assert kwargs["location_id"] == 77
    assert kwargs["location_code"] == "A-01"
    assert kwargs["location_scoped"] is True
    assert kwargs["batch_no"] == "B1"
    assert kwargs["source_type"] == "production_return_revoke"
    assert rec["header_rows"].updates[-1]["status"] == "待退料"


def test_return_withdraw_falls_back_to_header_warehouse():
    items = [_return_item_row(1, warehouse_id=None)]
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, items, header=_return_header(status="已退料"))
        asyncio.run(service.withdraw_return_confirmation(1, 7101, updated_by=3))

    # 行上没有仓库（确认时按表头仓库入的账）：冲减也按表头仓库，不再传空仓库
    assert rec["decrease"].await_args.kwargs["warehouse_id"] == 5


# ───────── 领料：手工建单 / 保存 / 确认 / 拆行 ─────────


def _picking_create_env(stack: ExitStack, *, dates: Any = None):
    """领料手工建单路径的外围依赖全部打桩；返回 (service, 记录器)。"""
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(ws, "_get_warehouse_policy_flags", new=AsyncMock(return_value=(False, False))))
    stack.enter_context(patch.object(ws, "_assert_production_picking_save_stock_lines", new=AsyncMock()))
    stack.enter_context(patch.object(ws, "_load_unit_name_lookup", new=AsyncMock(return_value={})))
    stack.enter_context(patch.object(ws, "_load_active_warehouses_by_ids", new=AsyncMock(return_value={})))
    stack.enter_context(patch.object(ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(None, None))))
    stack.enter_context(patch.object(ws, "_validate_location_if_required", new=MagicMock()))
    stack.enter_context(patch.object(ws, "_canonical_material_unit", new=AsyncMock(return_value="个")))
    stack.enter_context(
        patch.object(ws, "_load_document_line_materials", new=AsyncMock(return_value={11: _material(11), 12: _material(12)}))
    )
    stack.enter_context(patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value=dates or {})))
    rec: Dict[str, Any] = {"lines": []}

    async def _create(**kwargs: Any):
        rec["header"] = dict(kwargs)
        return _picking_header(
            **{k: v for k, v in kwargs.items() if k not in ("created_by_name", "updated_by_name")}
        )

    stack.enter_context(patch.object(ws.ProductionPicking, "create", new=_create))
    stack.enter_context(
        patch.object(ws.ProductionPickingItem, "bulk_create", new=_bulk_create_into(rec))
    )

    service = ws.ProductionPickingService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service.generate_code = AsyncMock(return_value="PP8001")
    service._resolve_picking_create_status = AsyncMock(return_value=("待领料", "待审核"))
    service._start_production_picking_approval_after_create = AsyncMock(
        return_value=SimpleNamespace(
            model_dump=lambda: {
                "id": 8001,
                "tenant_id": 1,
                "picking_code": "PP8001",
                "created_at": datetime(2026, 12, 6, 8, 0, 0),
                "updated_at": datetime(2026, 12, 6, 8, 0, 0),
                "attachments": rec["header"].get("attachments"),
            }
        )
    )
    return service, rec


def _picking_item_payload(material_id: int = 11, **overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        required_quantity=5,
        warehouse_id=5,
        warehouse_name="一号仓",
    )
    base.update(overrides)
    return base


def test_picking_create_numbers_lines_snapshots_batch_dates_and_saves_attachments():
    dates = {
        (11, "B1"): (date(2026, 11, 1), date(2027, 11, 1)),
        (12, "B2"): (date(2026, 11, 2), date(2027, 11, 2)),
    }
    attachments = [{"name": "领料单.png", "url": "/files/picking.png"}]
    with ExitStack() as stack:
        service, rec = _picking_create_env(stack, dates=dates)
        data = ProductionPickingCreate(
            picker_id=9,
            picker_name="张三",
            pick_department_id=2,
            pick_department_code="SC",
            pick_department_name="生产部",
            attachments=attachments,
            items=[
                _picking_item_payload(11, batch_number="B1"),
                _picking_item_payload(12, batch_number="B2", line_no=4, production_date=date(2026, 10, 1)),
                _picking_item_payload(11),
            ],
        )
        result = asyncio.run(service.create_production_picking(1, data, created_by=3))

    first, second, third = rec["lines"]
    assert [first.line_no, second.line_no, third.line_no] == [1, 4, 2]
    # 带批号的行落批号日期快照；行上录了生产日期的保留
    assert (first.production_date, first.expiry_date) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (second.production_date, second.expiry_date) == (date(2026, 10, 1), date(2027, 11, 2))
    assert (third.production_date, third.expiry_date) == (None, None)
    assert rec["header"]["attachments"] == attachments
    assert result.attachments == attachments


def _picking_update_env(stack: ExitStack, items: List[Any], *, batch_dates: Any = None):
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(
        patch.object(ws.ProductionPicking, "get_or_none", new=AsyncMock(return_value=_picking_header()))
    )
    stack.enter_context(patch.object(ws.ProductionPicking, "get", new=AsyncMock(return_value=_picking_header())))
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.ProductionPicking, "filter", new=lambda *a, **k: header_rows))
    item_rows = _Rows(items)
    stack.enter_context(patch.object(ws.ProductionPickingItem, "filter", new=lambda *a, **k: item_rows))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub.assert_outbound_hub_capability",
            new=MagicMock(),
        )
    )
    from infra.services.business_config_service import BusinessConfigService

    stack.enter_context(
        patch.object(BusinessConfigService, "check_audit_required", new=AsyncMock(return_value=False))
    )
    stack.enter_context(patch.object(ws, "_assert_production_picking_save_stock_lines", new=AsyncMock()))
    stack.enter_context(
        patch("apps.kuaizhizao.utils.production_picking_header.assert_production_picking_picker_and_department", new=MagicMock())
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.kingdee_warehouse_write_hooks.sync_production_picking_kingdee_after_update_if_configured",
            new=AsyncMock(),
        )
    )
    batch_pair = AsyncMock(return_value=batch_dates or (None, None))
    stack.enter_context(patch.object(ws, "batch_date_pair", new=batch_pair))
    service = ws.ProductionPickingService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    service.get_production_picking_by_id = AsyncMock(return_value=object())
    return service, {"item_rows": item_rows, "header_rows": header_rows, "batch_pair": batch_pair}


def test_picking_update_batch_dates_follow_new_batch_and_fill_existing():
    items = [
        _picking_line(1, 11, batch_number="B1", production_date=date(2026, 1, 1)),
        _picking_line(2, 12, batch_number="B3"),
    ]
    batch_dates = {
        (11, "B2"): (date(2026, 12, 2), date(2027, 12, 2)),
        (12, "B3"): (date(2026, 12, 3), date(2027, 12, 3)),
    }

    async def _pair(tenant_id: int, material_id: int, batch_no: Optional[str]):
        return batch_dates[(material_id, batch_no)]

    with ExitStack() as stack:
        service, rec = _picking_update_env(stack, items)
        rec["batch_pair"].side_effect = _pair
        data = ProductionPickingUpdate(
            items=[
                ProductionPickingItemEditLine(id=1, batch_number="B2"),
                ProductionPickingItemEditLine(id=2, notes="保留批号"),
            ]
        )
        asyncio.run(service.update_production_picking(1, 8001, data, updated_by=3))

    first, second = rec["item_rows"].updates[:2]
    # 换了批号：日期跟着新批号走；批号没动但行上日期为空：按在行批号补
    assert first["batch_number"] == "B2"
    assert first["production_date"] == date(2026, 12, 2)
    assert first["expiry_date"] == date(2027, 12, 2)
    assert second["production_date"] == date(2026, 12, 3)
    assert second["expiry_date"] == date(2027, 12, 3)


def test_picking_update_clears_batch_dates_when_batch_is_cleared():
    items = [_picking_line(1, 11, batch_number="B1", production_date=date(2026, 1, 1), expiry_date=date(2027, 1, 1))]
    with ExitStack() as stack:
        service, rec = _picking_update_env(stack, items)
        data = ProductionPickingUpdate(
            items=[ProductionPickingItemEditLine(id=1, batch_number="")]
        )
        asyncio.run(service.update_production_picking(1, 8001, data, updated_by=3))

    line_update = rec["item_rows"].updates[0]
    # 批号清掉了：批号日期一并清掉，不留上一批的日期
    assert line_update["batch_number"] is None
    assert line_update["production_date"] is None
    assert line_update["expiry_date"] is None


def test_picking_update_explicit_batch_dates_win_over_archive():
    items = [_picking_line(1, 11, batch_number="B1", production_date=date(2026, 1, 1))]
    with ExitStack() as stack:
        service, rec = _picking_update_env(
            stack, items, batch_dates=(date(2026, 12, 2), date(2027, 12, 2))
        )
        data = ProductionPickingUpdate(
            items=[
                ProductionPickingItemEditLine(
                    id=1, batch_number="B2", production_date=date(2026, 12, 20)
                )
            ]
        )
        asyncio.run(service.update_production_picking(1, 8001, data, updated_by=3))

    line_update = rec["item_rows"].updates[0]
    # 表单上录了的生产日期以表单为准；没录的有效期跟着新批号走
    assert line_update["production_date"] == date(2026, 12, 20)
    assert line_update["expiry_date"] == date(2027, 12, 2)


def test_picking_confirm_item_updates_follow_new_batch_and_resolve_location():
    item = _picking_line(1, 11, batch_number="B1", production_date=date(2026, 1, 1))
    with ExitStack() as stack:
        stack.enter_context(
            patch.object(ws.ProductionPickingItem, "get_or_none", new=AsyncMock(return_value=item))
        )
        item_rows = _Rows([item])
        stack.enter_context(patch.object(ws.ProductionPickingItem, "filter", new=lambda *a, **k: item_rows))
        location_pair = AsyncMock(return_value=(78, "B-02"))
        stack.enter_context(patch.object(ws, "_resolve_line_location_pair", new=location_pair))
        stack.enter_context(
            patch.object(ws, "batch_date_pair", new=AsyncMock(return_value=(date(2026, 12, 2), date(2027, 12, 2))))
        )
        service = ws.ProductionPickingService()
        asyncio.run(
            service._apply_production_picking_confirm_item_updates(
                tenant_id=1,
                picking_id=8001,
                items=[
                    OutboundConfirmationItem(item_id=1, batch_number="B2", location_id=78),
                ],
            )
        )

    line_update = item_rows.updates[0]
    # 确认时换了批号：日期跟着新批号走；库位编码取库位主数据
    assert line_update["batch_number"] == "B2"
    assert line_update["production_date"] == date(2026, 12, 2)
    assert line_update["expiry_date"] == date(2027, 12, 2)
    assert line_update["location_id"] == 78
    assert line_update["location_code"] == "B-02"
    assert location_pair.await_args.kwargs["location_id"] == 78
    assert location_pair.await_args.kwargs["direction_label"] == "出库"


def test_picking_confirm_item_updates_keep_line_dates_when_batch_unchanged():
    item = _picking_line(1, 11, batch_number="B1", production_date=date(2026, 1, 1), expiry_date=date(2027, 1, 1))
    with ExitStack() as stack:
        stack.enter_context(
            patch.object(ws.ProductionPickingItem, "get_or_none", new=AsyncMock(return_value=item))
        )
        item_rows = _Rows([item])
        stack.enter_context(patch.object(ws.ProductionPickingItem, "filter", new=lambda *a, **k: item_rows))
        stack.enter_context(
            patch.object(
                ws, "batch_date_pair", new=AsyncMock(return_value=(date(2026, 11, 1), date(2027, 11, 1)))
            )
        )
        service = ws.ProductionPickingService()
        asyncio.run(
            service._apply_production_picking_confirm_item_updates(
                tenant_id=1,
                picking_id=8001,
                items=[OutboundConfirmationItem(item_id=1, batch_number="B1")],
            )
        )

    # 确认弹窗原样回传行上已有的批号：行上（建单时手录）的日期不被档案值冲掉
    assert item_rows.updates[0] == {"batch_number": "B1"}


def test_picking_split_clones_line_no_and_batch_dates():
    source = _picking_line(1, 11, line_no=1, material_spec="10uF", aux_quantity=Decimal("3"), aux_unit="包")
    with ExitStack() as stack:
        item_rows = _Rows([source, _picking_line(2, 12, line_no=4)])
        stack.enter_context(patch.object(ws.ProductionPickingItem, "filter", new=lambda *a, **k: item_rows))
        stack.enter_context(
            patch.object(ws.ProductionPickingItem, "get", new=AsyncMock(return_value=source))
        )
        created: List[Dict[str, Any]] = []

        async def _create(**kwargs: Any):
            created.append(dict(kwargs))
            return SimpleNamespace(id=99, **kwargs)

        stack.enter_context(patch.object(ws.ProductionPickingItem, "create", new=_create))

        async def _pair(tenant_id: int, material_id: int, batch_no: Optional[str]):
            return {
                "B1": (date(2026, 1, 1), date(2027, 1, 1)),
                "B2": (date(2026, 2, 1), date(2027, 2, 1)),
                "B3": (date(2026, 3, 1), date(2027, 3, 1)),
            }[batch_no]

        stack.enter_context(patch.object(ws, "batch_date_pair", new=_pair))
        service = ws.ProductionPickingService()
        asyncio.run(
            service._split_production_picking_item_for_batch_allocations(
                tenant_id=1,
                picking_id=8001,
                item=source,
                cleaned_allocs=[("B1", Decimal("1")), ("B2", Decimal("2")), ("B3", Decimal("3"))],
                target_qty=Decimal("6"),
                item_update={},
            )
        )

    first = item_rows.updates[0]
    assert first["batch_number"] == "B1"
    assert first["production_date"] == date(2026, 1, 1)
    assert first["expiry_date"] == date(2027, 1, 1)
    first_clone, second_clone = created
    # 克隆行排在单据末尾（行号顺延），带规格 / 双计量与各自批号的日期快照
    assert (first_clone["line_no"], second_clone["line_no"]) == (5, 6)
    assert first_clone["batch_number"] == "B2"
    assert (first_clone["production_date"], first_clone["expiry_date"]) == (date(2026, 2, 1), date(2027, 2, 1))
    assert second_clone["batch_number"] == "B3"
    assert (second_clone["production_date"], second_clone["expiry_date"]) == (date(2026, 3, 1), date(2027, 3, 1))
    assert first_clone["material_spec"] == "10uF"
    assert first_clone["aux_quantity"] == Decimal("3")
    assert first_clone["aux_unit"] == "包"


# ───────── 接口字段 ─────────


def test_picking_and_return_schemas_expose_line_fields_and_attachments():
    from apps.kuaizhizao.schemas.warehouse import (
        ProductionPickingItemResponse,
        ProductionPickingPullFromMaterialCallRequest,
        ProductionPickingPullFromWorkOrderRequest,
        ProductionReturnItemResponse,
    )

    picking_attrs = dict(
        vars(
            _picking_line(
                71,
                11,
                line_no=3,
                production_date=date(2026, 11, 1),
                expiry_date=datetime(2027, 11, 1),
            )
        )
    )
    picking_attrs.update(
        picking_id=8001,
        tenant_id=1,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    item = ProductionPickingItemResponse.model_validate(SimpleNamespace(**picking_attrs))
    assert item.line_no == 3
    assert item.production_date == date(2026, 11, 1)

    return_attrs = dict(vars(_return_item_row(71, line_no=2, production_date=date(2026, 11, 1))))
    return_attrs.update(
        return_id=7101,
        aux_quantity=Decimal("1"),
        aux_unit="包",
        unit_conversion_rate=Decimal("10"),
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    return_item = ProductionReturnItemResponse.model_validate(SimpleNamespace(**return_attrs))
    assert return_item.line_no == 2
    assert return_item.production_date == date(2026, 11, 1)
    assert return_item.aux_unit == "包"
    assert return_item.unit_conversion_rate == Decimal("10")

    attachments = [{"name": "a.png", "url": "/files/a.png"}]
    # 建单 / 更新 / 下推请求与退料建单都收附件
    assert ProductionPickingUpdate(attachments=attachments).attachments == attachments
    assert ProductionPickingCreate(attachments=attachments).attachments == attachments
    for request_cls in (
        ProductionPickingPullFromWorkOrderRequest,
        ProductionPickingPullFromMaterialCallRequest,
    ):
        assert "attachments" in request_cls.model_fields
    assert ProductionReturnCreate(
        work_order_id=501, work_order_code="WO501", warehouse_id=5, warehouse_name="一号仓", attachments=attachments
    ).attachments == attachments
