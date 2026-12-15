"""采购退货单字段随单携带（内存桩，不依赖数据库）。

批次 2 采购退货必填项的回归：表头记录币种 / 汇率 / 采购员 / 部门 / 附件（此前建单丢部门与附件），
行记录行号 / 税率 / 含税录入价 / 行仓库 / 生产日期 / 有效期 / 检验要求 / 行附件，税额与价税合计由明细按行税率派生；
确认与撤回只认行仓库；入库行取单以入库行仓库为真源；订单行退货不再猜批号，只回链未退完的入库行。
"""

from __future__ import annotations

from contextlib import ExitStack
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from apps.kuaizhizao.models.purchase_return import PurchaseReturn
from apps.kuaizhizao.models.purchase_return_item import PurchaseReturnItem
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
from apps.kuaizhizao.schemas.warehouse import PurchaseReturnCreate, PurchaseReturnItemCreate
from apps.kuaizhizao.services.warehouse_service import (
    PurchaseReturnService,
    _select_inbound_line_for_po_return,
)
from apps.master_data.models.material import Material
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


class _Await:
    def __init__(self, value: Any):
        self._value = value

    def __await__(self):
        async def _run():
            return self._value

        return _run().__await__()


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Q:
    """最小的 filter() 替身：自身可 await，all / count 返回给定结果，update 记录写入参数。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self._rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []

    def __await__(self):
        return _Await(list(self._rows)).__await__()

    def all(self):
        return _Await(list(self._rows))

    def only(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def filter(self, *a, **k):
        return self

    async def count(self):
        return len(self._rows)

    async def values_list(self, *fields: Any, **kwargs: Any):
        return list(self._rows)

    async def update(self, **kwargs):
        self.updates.append(kwargs)
        return len(self._rows)

    def delete(self):
        return _Await(None)


def _query(rows: Optional[List[Any]] = None) -> _Q:
    return _Q(rows)


async def _passthrough_lines(_tenant_id: int, lines: Any, **_kwargs: Any) -> List[Dict[str, Any]]:
    return [dict(line) for line in lines]


_WS = "apps.kuaizhizao.services.warehouse_service"


def _receipt(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=31,
        receipt_code="CGRK-31",
        status="已入库",
        supplier_id=5,
        supplier_name="甲供应商",
        purchase_order_id=501,
        purchase_order_code="PO-501",
        warehouse_id=9,
        warehouse_name="原料仓",
        currency="USD",
        exchange_rate=Decimal("7.1"),
        buyer_id=8,
        buyer_name="李四",
        department_id=None,
        department_name=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _order(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=501,
        order_code="PO-501",
        status="已审核",
        review_status="审核通过",
        supplier_id=5,
        supplier_name="甲供应商",
        currency="USD",
        exchange_rate=Decimal("7.1"),
        price_type="tax_inclusive",
        buyer_id=8,
        buyer_name="李四",
        department_id=3,
        department_name="采购部",
        supplier_contact="王五",
        supplier_phone="13800000000",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _receipt_line(item_id: int = 71, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=item_id,
        receipt_id=31,
        line_no=2,
        purchase_order_item_id=61,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2.0mm",
        material_model="Q235",
        material_unit="千克",
        receipt_quantity=Decimal("100"),
        unit_price=Decimal("100"),
        display_unit_price=Decimal("113"),
        tax_rate=Decimal("13"),
        warehouse_id=9,
        warehouse_name="原料仓",
        location_id=4,
        location_code="A-01",
        batch_number="B001",
        expiry_date=date(2027, 1, 1),
        manufacturing_date=date(2026, 6, 1),
        inspection_required=True,
        quality_requirements="表面无划伤",
        aux_quantity=Decimal("1000"),
        aux_unit="克",
        unit_conversion_rate=Decimal("10"),
        partner_material_code="S-M-101",
        partner_material_name="供应商品名",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _po_line(item_id: int = 61, order_id: int = 501, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=item_id,
        order_id=order_id,
        line_no=1,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2.0mm",
        material_model="Q235",
        unit="千克",
        quantity=Decimal("100"),
        received_quantity=Decimal("100"),
        unit_price=Decimal("100"),
        display_unit_price=Decimal("113"),
        tax_rate=Decimal("13"),
        inspection_required=True,
        quality_requirements="表面无划伤",
        partner_material_code="S-M-101",
        partner_material_name="供应商品名",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _inbound_line(receipt_item_id: int = 71, **overrides: Any) -> Dict[str, Any]:
    """_list_open_inbound_lines_by_po_item_ids 的一条（未退完的入库行）。"""
    base = dict(
        purchase_receipt_id=31,
        purchase_receipt_item_id=receipt_item_id,
        receipt_quantity=100.0,
        open_quantity=60.0,
        batch_number="B001",
        location_id=4,
        location_code="A-01",
        warehouse_id=9,
        warehouse_name="原料仓",
        expiry_date=date(2027, 1, 1),
        manufacturing_date=date(2026, 6, 1),
        aux_quantity=Decimal("1000"),
        aux_unit="克",
        unit_conversion_rate=Decimal("10"),
    )
    base.update(overrides)
    return base


def _return_item_create(**overrides: Any) -> PurchaseReturnItemCreate:
    base = dict(
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_unit="千克",
        return_quantity=10,
        unit_price=100,
        total_amount=1000,
    )
    base.update(overrides)
    return PurchaseReturnItemCreate(**base)


_RETURN_HEADER_ATTACHMENT = {"uid": "file-pr-1", "name": "退货说明.pdf", "url": "/files/pr.pdf"}


def _capture_create(stack: ExitStack, svc: PurchaseReturnService) -> Dict[str, Any]:
    """拦住建单：记录 builder 组出来的 PurchaseReturnCreate。"""
    captured: Dict[str, Any] = {}

    async def fake_create(*args: Any, **kwargs: Any) -> SimpleNamespace:
        captured["return_data"] = kwargs.get("return_data")
        return SimpleNamespace(id=900, return_code="PRT-900")

    stack.enter_context(patch.object(svc, "create_purchase_return", fake_create))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService.create_relation",
            AsyncMock(),
        )
    )
    return captured


def _patch_shared_return_lookups(stack: ExitStack, *, batch_managed: bool = False) -> None:
    stack.enter_context(patch.object(Material, "filter", lambda *a, **kw: _query([])))
    stack.enter_context(
        patch(f"{_WS}._warehouse_batch_management_enabled", AsyncMock(return_value=batch_managed))
    )
    stack.enter_context(
        patch(f"{_WS}._resolve_warehouse_name_by_id", AsyncMock(return_value="原料仓"))
    )
    stack.enter_context(
        patch(f"{_WS}._resolve_line_location_pair", AsyncMock(return_value=(None, None)))
    )


# ---------- 建单：表头 ----------


def _create_header_patches(stack: ExitStack, svc: PurchaseReturnService, *, receipt=None, order=None):
    header_writes: List[Dict[str, Any]] = []

    async def capture_header_create(**kwargs: Any):
        header_writes.append(kwargs)
        return SimpleNamespace(id=77)

    stack.enter_context(patch(f"{_WS}.in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"id": 7, "name": "张三"})))
    stack.enter_context(patch.object(svc, "generate_code", AsyncMock(return_value="PRT-77")))
    stack.enter_context(patch.object(PurchaseReceipt, "get_or_none", AsyncMock(return_value=receipt)))
    stack.enter_context(patch.object(PurchaseOrder, "get_or_none", AsyncMock(return_value=order)))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_recognition.resolve_payable_for_downstream",
            AsyncMock(return_value="on_receipt"),
        )
    )
    stack.enter_context(
        patch.object(svc, "_build_purchase_return_line_rows", AsyncMock(return_value=[]))
    )
    stack.enter_context(patch.object(PurchaseReturn, "create", capture_header_create))
    stack.enter_context(patch(f"{_WS}.sync_purchase_orders_after_purchase_return", AsyncMock()))
    stack.enter_context(patch.object(svc, "get_purchase_return_by_id", AsyncMock(return_value="resp")))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService.create_relation",
            AsyncMock(),
        )
    )
    return header_writes


@pytest.mark.asyncio
async def test_return_create_persists_currency_buyer_department_and_attachments():
    """币种 / 汇率 / 采购员 / 部门随来源入库单（其次订单）带入并落库，附件不再被建单丢弃。"""
    svc = PurchaseReturnService()
    data = PurchaseReturnCreate(
        purchase_receipt_id=31,
        purchase_order_id=501,
        supplier_id=5,
        supplier_name="甲供应商",
        warehouse_id=9,
        warehouse_name="原料仓",
        status="待退货",
        attachments=[dict(_RETURN_HEADER_ATTACHMENT)],
        items=[_return_item_create()],
    )

    with ExitStack() as stack:
        header_writes = _create_header_patches(stack, svc, receipt=_receipt(), order=_order())
        await svc.create_purchase_return(1, data, 7, skip_manual_create_auto_submit=True)

    header = header_writes[0]
    assert (header["currency"], header["exchange_rate"]) == ("USD", Decimal("7.1"))
    assert (header["buyer_id"], header["buyer_name"]) == (8, "李四")
    # 入库单没有部门：取来源订单上的部门快照
    assert (header["department_id"], header["department_name"]) == (3, "采购部")
    # 供应商联系人 / 电话：入库单没有，随来源订单带入
    assert (header["supplier_contact"], header["supplier_phone"]) == ("王五", "13800000000")
    assert header["attachments"] == [_RETURN_HEADER_ATTACHMENT]


@pytest.mark.asyncio
async def test_return_create_blank_uses_base_currency_and_creator_department():
    """空白建单：本位币、无采购员，部门取制单人所在部门。"""
    svc = PurchaseReturnService()
    department_snapshot = AsyncMock(
        return_value={"department_id": 12, "department_name": "仓储部"}
    )
    data = PurchaseReturnCreate(
        supplier_id=5,
        supplier_name="甲供应商",
        warehouse_id=9,
        warehouse_name="原料仓",
        status="待退货",
        items=[_return_item_create()],
    )

    with ExitStack() as stack:
        header_writes = _create_header_patches(stack, svc)
        stack.enter_context(patch(f"{_WS}.resolve_department_snapshot", department_snapshot))
        await svc.create_purchase_return(1, data, 7, skip_manual_create_auto_submit=True)

    header = header_writes[0]
    assert (header["currency"], header["exchange_rate"]) == ("CNY", Decimal("1"))
    assert (header["buyer_id"], header["buyer_name"]) == (None, None)
    assert (header["department_id"], header["department_name"]) == (12, "仓储部")
    assert department_snapshot.await_args.kwargs == {
        "department_id": None,
        "staff_user_id": None,
        "fallback_user_id": 7,
    }


@pytest.mark.asyncio
async def test_return_create_keeps_explicit_currency_buyer_and_department():
    """请求体显式传了的币种 / 汇率 / 采购员 / 部门优先于来源单据。"""
    svc = PurchaseReturnService()
    department_field = AsyncMock(return_value={"department_id": 21, "department_name": "质量部"})
    data = PurchaseReturnCreate(
        purchase_receipt_id=31,
        supplier_id=5,
        supplier_name="甲供应商",
        warehouse_id=9,
        warehouse_name="原料仓",
        status="待退货",
        currency="CNY",
        exchange_rate=Decimal("1"),
        buyer_id=3,
        buyer_name="王五",
        department_id=21,
        items=[_return_item_create()],
    )

    with ExitStack() as stack:
        header_writes = _create_header_patches(stack, svc, receipt=_receipt(), order=_order())
        stack.enter_context(patch(f"{_WS}.snapshot_department_field", department_field))
        await svc.create_purchase_return(1, data, 7, skip_manual_create_auto_submit=True)

    header = header_writes[0]
    assert (header["currency"], header["exchange_rate"]) == ("CNY", Decimal("1"))
    assert (header["buyer_id"], header["buyer_name"]) == (3, "王五")
    assert (header["department_id"], header["department_name"]) == (21, "质量部")
    department_field.assert_awaited_once_with(21)


# ---------- 建单 / 保存：明细行 ----------


def _line_builder_patches(
    stack: ExitStack,
    *,
    receipt_lines: Any = (),
    po_lines: Any = (),
    orders: Any = (),
) -> None:
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
            _passthrough_lines,
        )
    )
    stack.enter_context(patch.object(PurchaseReceiptItem, "filter", lambda *a, **kw: _query(receipt_lines)))
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda *a, **kw: _query(po_lines)))
    stack.enter_context(patch.object(PurchaseOrder, "filter", lambda *a, **kw: _query(orders)))
    stack.enter_context(
        patch(f"{_WS}._get_warehouse_policy_flags", AsyncMock(return_value=(False, False)))
    )
    stack.enter_context(patch(f"{_WS}._load_warehouse_params", AsyncMock(return_value=SimpleNamespace())))
    stack.enter_context(patch(f"{_WS}._load_document_line_materials", AsyncMock(return_value={})))
    stack.enter_context(
        patch(f"{_WS}._resolve_line_location_pair", AsyncMock(return_value=(None, None)))
    )
    stack.enter_context(patch(f"{_WS}._validate_location_if_required", lambda **kw: None))
    stack.enter_context(
        patch(f"{_WS}._resolve_purchase_receipt_line_warehouse_id_for_stock", AsyncMock(return_value=9))
    )
    stack.enter_context(patch(f"{_WS}._resolve_warehouse_name_by_id", AsyncMock(return_value="原料仓")))


@pytest.mark.asyncio
async def test_return_line_rows_inherit_carry_fields_from_receipt_line_then_order_line():
    """税率 / 含税录入价 / 效期 / 检验要求没传时取回链入库行，其次采购订单行；行号按明细顺序；行仓库取表头。"""
    svc = PurchaseReturnService()
    items = [
        # 往来料号 / 品名 / 型号是请求体带来的行快照（真实路径由物料主数据与供应商料号补齐）
        _return_item_create(
            purchase_receipt_item_id=71,
            purchase_order_item_id=61,
            material_model="Q235",
            partner_material_code="S-M-101",
            partner_material_name="供应商品名",
        ),
        # 显式传税率 0%：不被来源行 13% 覆盖
        _return_item_create(
            material_id=102, material_code="M-102", material_name="螺栓", material_unit="个",
            return_quantity=5, unit_price=2, total_amount=10, purchase_order_item_id=62, tax_rate=0,
        ),
        # 未回链任何来源行：税率留空
        _return_item_create(
            material_id=103, material_code="M-103", material_name="垫片", material_unit="个",
            return_quantity=1, unit_price=1, total_amount=1,
        ),
    ]

    with ExitStack() as stack:
        _line_builder_patches(
            stack,
            receipt_lines=[_receipt_line(71)],
            po_lines=[_po_line(62)],
            # 未税录入的订单：不承接含税录入价
            orders=[_order(price_type="tax_exclusive")],
        )
        rows = await svc._build_purchase_return_line_rows(
            1, SimpleNamespace(id=77, supplier_id=5), items, header_warehouse_id=9
        )

    first, second, third = rows
    assert [row.return_id for row in rows] == [77, 77, 77]
    assert [row.line_no for row in rows] == [1, 2, 3]
    assert Decimal(str(first.tax_rate)) == Decimal("13")
    assert Decimal(str(first.display_unit_price)) == Decimal("113")
    assert first.expiry_date == date(2027, 1, 1)
    assert first.manufacturing_date == date(2026, 6, 1)
    assert first.inspection_required is True
    assert first.quality_requirements == "表面无划伤"
    assert (first.purchase_receipt_item_id, first.purchase_order_item_id) == (71, 61)
    assert (first.warehouse_id, first.warehouse_name) == (9, "原料仓")
    assert (first.material_model, first.partner_material_code, first.partner_material_name) == (
        "Q235", "S-M-101", "供应商品名",
    )
    assert Decimal(str(second.tax_rate)) == Decimal("0")
    assert second.display_unit_price is None
    assert second.inspection_required is True
    assert (second.purchase_receipt_item_id, second.purchase_order_item_id) == (None, 62)
    assert third.tax_rate is None
    assert third.inspection_required is None
    assert (third.warehouse_id, third.warehouse_name) == (9, "原料仓")


@pytest.mark.asyncio
async def test_return_line_rows_keep_requested_line_no_and_attachments():
    svc = PurchaseReturnService()
    line_attachment = {"uid": "file-prl-1", "name": "破损照片.jpg", "url": "/files/d.jpg"}
    items = [
        _return_item_create(line_no=4, attachments=[dict(line_attachment)], notes="外箱破损"),
    ]

    with ExitStack() as stack:
        _line_builder_patches(stack)
        rows = await svc._build_purchase_return_line_rows(
            1, SimpleNamespace(id=77, supplier_id=5), items, header_warehouse_id=9
        )

    assert rows[0].line_no == 4
    assert rows[0].attachments == [line_attachment]
    assert rows[0].notes == "外箱破损"


# ---------- 表头税额 / 价税合计 ----------


def _totals_line(qty: str, price: str, tax_rate: Any) -> SimpleNamespace:
    amount = Decimal(qty) * Decimal(price)
    return SimpleNamespace(
        return_quantity=Decimal(qty), unit_price=Decimal(price), total_amount=amount, tax_rate=tax_rate
    )


def _totals_patches(stack: ExitStack, lines: Any):
    stack.enter_context(patch.object(PurchaseReturnItem, "filter", lambda *a, **kw: _query(lines)))
    stack.enter_context(
        patch(
            "infra.services.business_config_service.BusinessConfigService.get_amount_decimal_places",
            AsyncMock(return_value=2),
        )
    )
    header_q = _query([SimpleNamespace(id=77)])
    stack.enter_context(patch.object(PurchaseReturn, "filter", lambda *a, **kw: header_q))
    return header_q


@pytest.mark.asyncio
async def test_return_header_totals_derive_tax_and_net_from_line_tax():
    svc = PurchaseReturnService()
    lines = [
        _totals_line("10", "100", Decimal("13")),
        _totals_line("1", "200", Decimal("0")),
    ]

    with ExitStack() as stack:
        header_q = _totals_patches(stack, lines)
        total_qty, total_amount, tax_amount, net_amount = await svc._sync_purchase_return_header_totals(1, 77)

    assert (total_qty, total_amount) == (Decimal("11"), Decimal("1200"))
    assert tax_amount == Decimal("130.00")
    assert net_amount == Decimal("1330.00")
    assert header_q.updates[0] == {
        "total_quantity": Decimal("11"),
        "total_amount": Decimal("1200"),
        "tax_amount": Decimal("130.00"),
        "net_amount": Decimal("1330.00"),
    }


@pytest.mark.asyncio
async def test_return_header_totals_leave_tax_empty_when_a_line_tax_is_unknown():
    svc = PurchaseReturnService()
    lines = [_totals_line("10", "100", Decimal("13")), _totals_line("1", "50", None)]

    with ExitStack() as stack:
        header_q = _totals_patches(stack, lines)
        _qty, total_amount, tax_amount, net_amount = await svc._sync_purchase_return_header_totals(1, 77)

    assert total_amount == Decimal("1050")
    assert tax_amount is None
    assert net_amount is None
    assert header_q.updates[0]["tax_amount"] is None


# ---------- 采购订单 → 采购退货 ----------


def _po_push_patches(stack: ExitStack, *, lines: Any, open_lines: Any, returned: Any) -> None:
    stack.enter_context(patch.object(PurchaseOrder, "get_or_none", AsyncMock(return_value=_order())))
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda *a, **kw: _query(lines)))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.enricher._purchase_order_returnable_by_ids",
            AsyncMock(return_value={501: True}),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.purchase_order.assert_purchase_order_capability",
            lambda *a, **kw: None,
        )
    )
    stack.enter_context(patch(f"{_WS}.returned_qty_by_purchase_order_item_ids", AsyncMock(return_value=returned)))
    stack.enter_context(
        patch(f"{_WS}._list_open_inbound_lines_by_po_item_ids", AsyncMock(return_value=open_lines))
    )
    stack.enter_context(patch.object(PurchaseReceipt, "get_or_none", AsyncMock(return_value=_receipt())))


@pytest.mark.asyncio
async def test_order_push_to_return_links_open_inbound_line_and_carries_line_fields():
    """整单下推：回链未退完的入库行（先进先出），税率 / 含税录入价 / 批号 / 效期 / 库位 / 副数量随行带入。"""
    svc = PurchaseReturnService()
    open_lines = {61: [_inbound_line(71), _inbound_line(72, batch_number="B002")]}

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        _po_push_patches(
            stack, lines=[_po_line(61)], open_lines=open_lines, returned={61: 40.0}
        )
        _patch_shared_return_lookups(stack)
        await svc.pull_from_purchase_order(1, 501, 7, warehouse_id=9)

    data = captured["return_data"]
    assert (data.purchase_order_id, data.purchase_receipt_id, data.purchase_receipt_code) == (501, 31, "CGRK-31")
    assert (data.warehouse_id, data.warehouse_name) == (9, "原料仓")
    line = data.items[0]
    assert (line.purchase_order_item_id, line.purchase_receipt_item_id) == (61, 71)
    assert (line.line_no, line.return_quantity, line.unit_price) == (1, 60.0, 100.0)
    assert (line.tax_rate, line.display_unit_price) == (13.0, 113.0)
    assert line.batch_number == "B001"
    assert (line.expiry_date.date(), line.manufacturing_date.date()) == (date(2027, 1, 1), date(2026, 6, 1))
    assert (line.location_id, line.location_code) == (4, "A-01")
    assert (line.inspection_required, line.quality_requirements) == (True, "表面无划伤")
    assert (line.partner_material_code, line.partner_material_name, line.material_model) == (
        "S-M-101", "供应商品名", "Q235",
    )
    # 退 60 / 入库 100：副数量按比例 1000 × 0.6
    assert (line.aux_quantity, line.aux_unit, line.unit_conversion_rate) == (600, "克", 10)


@pytest.mark.asyncio
async def test_order_push_to_return_skips_display_price_for_exclusive_order():
    svc = PurchaseReturnService()
    order = _order(price_type="tax_exclusive")

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        _po_push_patches(
            stack, lines=[_po_line(61)], open_lines={61: [_inbound_line(71)]}, returned={}
        )
        stack.enter_context(patch.object(PurchaseOrder, "get_or_none", AsyncMock(return_value=order)))
        _patch_shared_return_lookups(stack)
        await svc.pull_from_purchase_order(1, 501, 7, warehouse_id=9)

    assert captured["return_data"].items[0].display_unit_price is None


@pytest.mark.asyncio
async def test_order_push_to_return_rejects_batch_managed_line_with_several_open_batches():
    """批号管理物料有多个未退完批号：不再取第一条，要求按订单行取单选择批号。"""
    svc = PurchaseReturnService()

    with ExitStack() as stack:
        _capture_create(stack, svc)
        _po_push_patches(
            stack,
            lines=[_po_line(61)],
            open_lines={61: [_inbound_line(71), _inbound_line(72, batch_number="B002")]},
            returned={},
        )
        _patch_shared_return_lookups(stack, batch_managed=True)
        stack.enter_context(
            patch.object(
                Material, "filter", lambda *a, **kw: _query([SimpleNamespace(id=101, batch_managed=True)])
            )
        )
        with pytest.raises(ValidationError, match="多个未退完的入库批号"):
            await svc.pull_from_purchase_order(1, 501, 7, warehouse_id=9)


def test_select_inbound_line_requires_requested_batch_to_be_returnable():
    open_lines = [_inbound_line(71), _inbound_line(72, batch_number="B002")]
    # 没选批号：先进先出
    assert _select_inbound_line_for_po_return(open_lines, batch_number=None, material_label="钢板")[
        "purchase_receipt_item_id"
    ] == 71
    assert _select_inbound_line_for_po_return(
        open_lines, batch_number="B002", material_label="钢板"
    )["purchase_receipt_item_id"] == 72
    # 选的批号已退完：报错，不回落到别的批号
    with pytest.raises(ValidationError, match="B009 已全部退货"):
        _select_inbound_line_for_po_return(open_lines, batch_number="B009", material_label="钢板")
    # 没有任何未退完的入库行：不回链
    assert _select_inbound_line_for_po_return([], batch_number=None, material_label="钢板") is None


def _po_lines_pull_patches(stack: ExitStack, *, lines: Any, orders: Any, open_lines: Any) -> None:
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda *a, **kw: _query(lines)))
    stack.enter_context(patch.object(PurchaseOrder, "filter", lambda *a, **kw: _query(orders)))
    stack.enter_context(patch(f"{_WS}.returned_qty_by_purchase_order_item_ids", AsyncMock(return_value={})))
    stack.enter_context(
        patch(f"{_WS}._list_open_inbound_lines_by_po_item_ids", AsyncMock(return_value=open_lines))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.purchase_order.assert_purchase_order_capability",
            lambda *a, **kw: None,
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.warehouse_resolver.resolve_inbound_warehouse_for_purchase_push",
            AsyncMock(return_value=(9, "原料仓")),
        )
    )
    stack.enter_context(patch.object(PurchaseReceipt, "get_or_none", AsyncMock(return_value=_receipt())))


@pytest.mark.asyncio
async def test_po_lines_to_return_uses_inbound_line_warehouse_and_rejects_returned_batch():
    """按订单行取单：没指定仓库时取回链入库行的仓库；选了已退完的批号直接报错。"""
    svc = PurchaseReturnService()

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        _po_lines_pull_patches(
            stack, lines=[_po_line(61)], orders=[_order()], open_lines={61: [_inbound_line(71, warehouse_id=12, warehouse_name="线边仓")]}
        )
        _patch_shared_return_lookups(stack)
        await svc.create_purchase_returns_from_po_items(1, [61], 7)

    data = captured["return_data"]
    assert (data.warehouse_id, data.warehouse_name) == (12, "线边仓")
    line = data.items[0]
    assert (line.warehouse_id, line.warehouse_name) == (12, "线边仓")
    assert (line.purchase_receipt_item_id, line.batch_number) == (71, "B001")

    with ExitStack() as stack:
        _capture_create(stack, svc)
        _po_lines_pull_patches(
            stack, lines=[_po_line(61)], orders=[_order()], open_lines={61: [_inbound_line(71)]}
        )
        _patch_shared_return_lookups(stack)
        with pytest.raises(ValidationError, match="B009 已全部退货"):
            await svc.create_purchase_returns_from_po_items(1, [61], 7, line_batches={61: "B009"})


@pytest.mark.asyncio
async def test_po_lines_to_return_rejects_mixed_currency_orders():
    svc = PurchaseReturnService()
    orders = [_order(), _order(id=502, order_code="PO-502", currency="CNY", exchange_rate=Decimal("1"))]
    lines = [_po_line(61), _po_line(62, order_id=502)]

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        _po_lines_pull_patches(
            stack, lines=lines, orders=orders, open_lines={61: [_inbound_line(71)], 62: [_inbound_line(73)]}
        )
        _patch_shared_return_lookups(stack)
        with pytest.raises(BusinessLogicError, match="币种或汇率不一致"):
            await svc.create_purchase_returns_from_po_items(1, [61, 62], 7)

    assert captured == {}


# ---------- 采购入库 → 采购退货 ----------


def _receipt_lines_pull_patches(stack: ExitStack, *, lines: Any, receipts: Any) -> None:
    stack.enter_context(patch.object(PurchaseReceiptItem, "filter", lambda *a, **kw: _query(lines)))
    stack.enter_context(patch.object(PurchaseReceipt, "filter", lambda *a, **kw: _query(receipts)))
    stack.enter_context(
        patch(f"{_WS}.returned_qty_by_purchase_receipt_item_ids", AsyncMock(return_value={}))
    )


@pytest.mark.asyncio
async def test_receipt_lines_to_return_uses_receipt_line_warehouse_and_carries_line_fields():
    """按入库行取单：行仓库取入库行仓库（表头仓库不再是唯一口径），行字段全部随入库行带入。"""
    svc = PurchaseReturnService()
    receipt_line = _receipt_line(71, warehouse_id=12, warehouse_name="线边仓")
    location_pair = AsyncMock(return_value=(4, "A-01"))

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        _receipt_lines_pull_patches(stack, lines=[receipt_line], receipts=[_receipt()])
        _patch_shared_return_lookups(stack)
        stack.enter_context(patch(f"{_WS}._resolve_line_location_pair", location_pair))
        await svc.create_purchase_returns_from_purchase_receipt_items(1, [71], 7)

    data = captured["return_data"]
    assert (data.purchase_receipt_id, data.warehouse_id, data.warehouse_name) == (31, 12, "线边仓")
    line = data.items[0]
    assert (line.warehouse_id, line.warehouse_name) == (12, "线边仓")
    assert (line.line_no, line.tax_rate, line.display_unit_price) == (2, 13.0, 113.0)
    assert (line.purchase_receipt_item_id, line.purchase_order_item_id) == (71, 61)
    assert (line.location_id, line.location_code) == (4, "A-01")
    assert (line.batch_number, line.expiry_date.date(), line.manufacturing_date.date()) == (
        "B001", date(2027, 1, 1), date(2026, 6, 1),
    )
    assert (line.inspection_required, line.quality_requirements) == (True, "表面无划伤")
    assert (line.return_quantity, line.aux_quantity) == (100.0, 1000.0)
    assert (line.partner_material_code, line.material_model) == ("S-M-101", "Q235")
    # 库位按入库行仓库解析
    assert location_pair.await_args.args[1:] == (12, 4, "A-01")


@pytest.mark.asyncio
async def test_receipt_lines_to_return_requires_warehouse_when_receipt_line_has_none():
    svc = PurchaseReturnService()

    with ExitStack() as stack:
        _capture_create(stack, svc)
        _receipt_lines_pull_patches(
            stack, lines=[_receipt_line(71, warehouse_id=None, warehouse_name=None)], receipts=[_receipt()]
        )
        _patch_shared_return_lookups(stack)
        with pytest.raises(ValidationError, match="选择退货仓库"):
            await svc.create_purchase_returns_from_purchase_receipt_items(1, [71], 7)


@pytest.mark.asyncio
async def test_receipt_lines_to_return_keeps_explicit_warehouse_and_location_override():
    """调用方显式指定了退货仓库（货已转仓）：行仓库用它，入库行库位不再带入。"""
    svc = PurchaseReturnService()
    location_pair = AsyncMock(return_value=(None, "B-07"))

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        _receipt_lines_pull_patches(stack, lines=[_receipt_line(71)], receipts=[_receipt()])
        _patch_shared_return_lookups(stack)
        stack.enter_context(patch(f"{_WS}._resolve_line_location_pair", location_pair))
        await svc.create_purchase_returns_from_purchase_receipt_items(
            1, [71], 7, line_warehouses={71: 12}, line_location_codes={71: "B-07"}
        )

    line = captured["return_data"].items[0]
    assert (line.warehouse_id, line.warehouse_name) == (12, "原料仓")
    assert location_pair.await_args.args[1:] == (12, None, "B-07")
    assert (line.location_id, line.location_code) == (None, "B-07")


@pytest.mark.asyncio
async def test_single_receipt_push_to_return_carries_line_fields():
    svc = PurchaseReturnService()
    preview = SimpleNamespace(
        purchase_receipt_id=31,
        purchase_receipt_code="CGRK-31",
        purchase_order_id=501,
        purchase_order_code="PO-501",
        supplier_id=5,
        supplier_name="甲供应商",
        lines=[
            SimpleNamespace(
                purchase_receipt_item_id=71, source_pending_quantity=60.0, batch_number="B001",
                unit_price=100.0, purchase_order_item_id=61, material_code="M-101", material_name="钢板",
            )
        ],
    )

    with ExitStack() as stack:
        captured = _capture_create(stack, svc)
        stack.enter_context(
            patch.object(svc, "get_purchase_receipt_return_preview", AsyncMock(return_value=preview))
        )
        stack.enter_context(
            patch.object(PurchaseReceiptItem, "filter", lambda *a, **kw: _query([_receipt_line(71)]))
        )
        _patch_shared_return_lookups(stack)
        await svc.pull_from_purchase_receipt(1, 31, 7, warehouse_id=9)

    data = captured["return_data"]
    assert (data.purchase_receipt_id, data.warehouse_id) == (31, 9)
    line = data.items[0]
    assert (line.line_no, line.tax_rate, line.display_unit_price) == (2, 13.0, 113.0)
    assert (line.warehouse_id, line.warehouse_name, line.location_id, line.location_code) == (9, "原料仓", 4, "A-01")
    assert (line.batch_number, line.manufacturing_date.date()) == ("B001", date(2026, 6, 1))
    assert (line.inspection_required, line.quality_requirements) == (True, "表面无划伤")
    # 退 60 / 入库 100：副数量按比例
    assert line.aux_quantity == 600.0


# ---------- 确认 / 撤回：只认行仓库 ----------


def _return_line(line_no: int, material_id: int, qty: str, warehouse_id: Any, batch: str = "B001") -> SimpleNamespace:
    return SimpleNamespace(
        line_no=line_no,
        material_id=material_id,
        return_quantity=Decimal(qty),
        batch_number=batch,
        warehouse_id=warehouse_id,
    )


def _posting_patches(stack: ExitStack, svc: PurchaseReturnService, ret: Any, items: Any) -> SimpleNamespace:
    calls = SimpleNamespace(header_q=_query([ret]), decrease=AsyncMock(), increase=AsyncMock())
    stack.enter_context(patch(f"{_WS}.in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch(f"{_WS}.require_finance_orm", lambda: None))
    stack.enter_context(patch.object(PurchaseReturn, "get_or_none", AsyncMock(return_value=ret)))
    stack.enter_context(patch.object(PurchaseReturn, "get", AsyncMock(return_value=ret)))
    stack.enter_context(
        patch.object(PurchaseReturnItem, "filter", lambda *a, **kw: _query(items))
    )
    stack.enter_context(patch.object(PurchaseReturn, "filter", lambda *a, **kw: calls.header_q))
    # 确认退货前会查这张退货单是否由「先检验后入库」的来料检验下推：这里不是，没有关联
    stack.enter_context(
        patch.object(DocumentRelation, "filter", lambda *a, **kw: _query([]))
    )
    stack.enter_context(
        patch(
            "infra.services.business_config_service.BusinessConfigService.check_audit_required",
            AsyncMock(return_value=False),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.purchase_return.assert_purchase_return_capability",
            lambda *a, **kw: None,
        )
    )
    stack.enter_context(patch.object(svc, "get_user_name", AsyncMock(return_value="张三")))
    stack.enter_context(
        patch.object(
            svc,
            "_sync_purchase_return_header_totals",
            AsyncMock(return_value=(Decimal("15"), Decimal("0"), Decimal("0"), Decimal("0"))),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic",
            calls.decrease,
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic",
            calls.increase,
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.finance.services.inventory_cost_service.InventoryCostService.on_purchase_return_confirmed",
            AsyncMock(),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.finance.services.return_open_balance_offset_service.ReturnOpenBalanceOffsetService.reverse_purchase_return_offset",
            AsyncMock(),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service.PurchaseReceiptLineFinanceOccupancyService.soft_delete_by_target",
            AsyncMock(),
        )
    )
    stack.enter_context(patch(f"{_WS}.sync_purchase_orders_after_purchase_return", AsyncMock()))
    stack.enter_context(patch.object(svc, "get_purchase_return_by_id", AsyncMock(return_value="resp")))
    return calls


@pytest.mark.asyncio
async def test_return_confirm_deducts_stock_from_each_line_warehouse():
    svc = PurchaseReturnService()
    ret = SimpleNamespace(
        id=77, return_code="PRT-77", status="待退货", review_status="审核通过",
        warehouse_id=9, total_amount=Decimal("0"), supplier_id=5,
    )
    items = [_return_line(1, 101, "10", 12), _return_line(2, 102, "5", 9, batch=None)]

    with ExitStack() as stack:
        calls = _posting_patches(stack, svc, ret, items)
        await svc.confirm_return(1, 77, 7)

    deducted = [(call.kwargs["material_id"], call.kwargs["quantity"], call.kwargs["warehouse_id"]) for call in calls.decrease.await_args_list]
    assert deducted == [(101, Decimal("10"), 12), (102, Decimal("5"), 9)]


@pytest.mark.asyncio
async def test_return_confirm_rejects_line_without_warehouse():
    svc = PurchaseReturnService()
    ret = SimpleNamespace(
        id=77, return_code="PRT-77", status="待退货", review_status="审核通过",
        warehouse_id=9, total_amount=Decimal("0"), supplier_id=5,
    )

    with ExitStack() as stack:
        calls = _posting_patches(stack, svc, ret, [_return_line(1, 101, "10", None)])
        with pytest.raises(BusinessLogicError, match="第 1 行未指定出库仓库"):
            await svc.confirm_return(1, 77, 7)

    calls.decrease.assert_not_awaited()


@pytest.mark.asyncio
async def test_return_withdraw_restores_stock_to_each_line_warehouse():
    svc = PurchaseReturnService()
    ret = SimpleNamespace(
        id=77, return_code="PRT-77", status="已退货", review_status="审核通过",
        warehouse_id=9, return_time=None,
    )
    items = [_return_line(1, 101, "10", 12), _return_line(2, 102, "5", 9, batch=None)]

    with ExitStack() as stack:
        calls = _posting_patches(stack, svc, ret, items)
        await svc.withdraw_confirmation(1, 77, 7)

    restored = [(call.kwargs["material_id"], call.kwargs["quantity"], call.kwargs["warehouse_id"]) for call in calls.increase.await_args_list]
    assert restored == [(101, Decimal("10"), 12), (102, Decimal("5"), 9)]
