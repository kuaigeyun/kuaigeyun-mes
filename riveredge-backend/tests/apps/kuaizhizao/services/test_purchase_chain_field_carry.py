"""采购链字段随单携带（内存桩，不依赖数据库）。

批次 2 必填项的回归：采购申请 / 采购询价明细行号按顺序落行，下推沿用来源行号；
请购→询价带行号、副数量、往来料号；询价建单与保存不再丢副数量与往来料号（此前只建了列、落库被丢）；
询价单显式存价格类型，转采购订单带价类、币种、汇率、行号、副数量、往来料号与供应商联系人；
多张询价单合并转单时币种 / 价类必须一致；
收货通知单表头记录通知日期、币种、汇率，行承接订单行的行号、税率、含税录入价、双计量、往来料号、
是否检验、质量要求与行附件；通知仓库生成入库草稿只读通知行，不回查订单行、不取「首个启用仓库」。
"""

from __future__ import annotations

from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, Mock, patch

import pytest

from apps.kuaizhizao.models.purchase_inquiry import (
    PurchaseInquiry,
    PurchaseInquiryItem,
    PurchaseSupplierQuoteItem,
)
from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderChange, PurchaseOrderItem
from apps.kuaizhizao.models.purchase_order_change_order import (
    PurchaseOrderChangeItem,
    PurchaseOrderChangeOrder,
)
from apps.kuaizhizao.models.purchase_requisition import (
    PurchaseRequisition,
    PurchaseRequisitionItem,
)
from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
from apps.kuaizhizao.models.receipt_notice_item import ReceiptNoticeItem
from apps.kuaizhizao.constants.order_change import OrderChangeLineType
from apps.kuaizhizao.schemas.order_change import (
    OrderChangeItemCreate,
    PurchaseOrderChangeUpdate,
)
from apps.kuaizhizao.schemas.purchase_inquiry import (
    PurchaseInquiryCreate,
    PurchaseInquiryItemCreate,
    PurchaseInquiryUpdate,
)
from apps.kuaizhizao.schemas.purchase_requisition import (
    ConvertToPurchaseOrderRequest,
    PurchaseRequisitionCreate,
    PurchaseRequisitionItemCreate,
)
from apps.kuaizhizao.schemas.receipt_notice import (
    ReceiptNoticeCreate,
    ReceiptNoticeItemCreate,
    ReceiptNoticeUpdate,
)
from apps.kuaizhizao.services.purchase_inquiry_service import PurchaseInquiryService
from apps.kuaizhizao.services.purchase_order_change_service import (
    PurchaseOrderChangeService,
    _sanitize_order_header_changes,
)
from apps.kuaizhizao.services.purchase_requisition_service import PurchaseRequisitionService
from apps.kuaizhizao.services.purchase_service import PurchaseService
from apps.kuaizhizao.services.receipt_notice_service import ReceiptNoticeService
from apps.kuaizhizao.services.warehouse_service import (
    PurchaseReceiptService,
    _fill_purchase_receipt_line_warehouse,
    _resolve_purchase_receipt_line_requirements,
)
from apps.kuaizhizao.finance.services.purchase_settlement import (
    resolve_receipt_line_tax_rate_percent,
)
from apps.master_data.models import Supplier
from apps.master_data.models.material import Material
from apps.master_data.models.warehouse import Warehouse
from core.utils.timezone_utils import resolve_business_datetime, to_site_date
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError


class _Await:
    """把现成值包装成可 await 的查询结果。"""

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
    """最小的 filter() 替身：自身可 await，all/delete 都返回给定结果，update 记录写入参数。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self._rows = list(rows or [])
        self.filters: List[Any] = []
        self.updates: List[Dict[str, Any]] = []

    def __await__(self):
        return _Await(list(self._rows)).__await__()

    def all(self):
        return _Await(list(self._rows))

    def first(self):
        return _Await(self._rows[0] if self._rows else None)

    def order_by(self, *a, **k):
        return self

    def filter(self, *args, **kwargs):
        self.filters.append((args, kwargs))
        return self

    async def update(self, **kwargs):
        self.updates.append(kwargs)
        return len(self._rows)

    def delete(self):
        return _Await(None)


def _query(rows: Optional[List[Any]] = None) -> _Q:
    return _Q(rows)


_SUPPLIER = SimpleNamespace(id=5, name="甲供应商")
_SUPPLIER_CONTACTS = [{"contact_person": "王五", "phone": "13800000000"}]
# 行附件条目：下推时按 uid 规范（uid / name / status / url）
_REQ_LINE_ATTACHMENT = {
    "uid": "file-pr-1",
    "name": "请购行附件.pdf",
    "url": "/files/pr.pdf",
}
_REQ_HEADER_ATTACHMENT = {
    "uid": "file-pr-h1",
    "name": "申请表头附件.pdf",
    "url": "/files/prh.pdf",
}
_REQ_HEADER_ATTACHMENT_CARRIED = {
    "uid": "file-pr-h1",
    "name": "申请表头附件.pdf",
    "status": "done",
    "url": "/files/prh.pdf",
}
_REQ_LINE_ATTACHMENT_CARRIED = {
    "uid": "file-pr-1",
    "name": "请购行附件.pdf",
    "status": "done",
    "url": "/files/pr.pdf",
}
_INQ_LINE_ATTACHMENT = {
    "uid": "file-xj-1",
    "name": "询价行附件.pdf",
    "url": "/files/xj.pdf",
}
_INQ_LINE_ATTACHMENT_CARRIED = {
    "uid": "file-xj-1",
    "name": "询价行附件.pdf",
    "status": "done",
    "url": "/files/xj.pdf",
}


async def _passthrough_lines(_tenant_id: int, lines: Any, **_kwargs: Any) -> List[Dict[str, Any]]:
    return [dict(line) for line in lines]


def _req_item(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=21,
        requisition_id=7,
        line_no=3,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2mm",
        material_model="A1",
        partner_material_code="SUP-101",
        partner_material_name="供应商品名",
        unit="千克",
        quantity=Decimal("100"),
        aux_quantity=Decimal("1"),
        aux_unit="件",
        unit_conversion_rate=Decimal("100"),
        required_date=date(2026, 12, 20),
        notes="加急",
        attachments=[dict(_REQ_LINE_ATTACHMENT)],
        demand_computation_item_id=None,
        sales_forecast_item_id=None,
        work_order_id=None,
        work_order_code=None,
        supplier_id=5,
        purchase_order_id=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _req_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=7,
        requisition_code="PR-7",
        order_type="标准采购",
        required_date=date(2026, 12, 31),
        department_id=3,
        department_name="采购部",
        attachments=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _inquiry_header(inquiry_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=inquiry_id,
        inquiry_code=f"XJ-{inquiry_id}",
        tax_rate=Decimal("0.13"),
        currency="USD",
        exchange_rate=Decimal("7.1"),
        price_type="tax_exclusive",
        department_id=3,
        department_name="采购部",
        required_date=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _inquiry_item(item_id: int, inquiry_id: int = 1, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=item_id,
        inquiry_id=inquiry_id,
        line_no=2,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2mm",
        material_model="A1",
        partner_material_code="SUP-101",
        partner_material_name="供应商品名",
        unit="千克",
        quantity=Decimal("100"),
        aux_quantity=Decimal("1"),
        aux_unit="件",
        unit_conversion_rate=Decimal("100"),
        required_date=date(2026, 12, 20),
        notes="行备注",
        attachments=[dict(_INQ_LINE_ATTACHMENT)],
        source_requisition_item_id=None,
        awarded_supplier_id=5,
        awarded_quote_item_id=55,
        purchase_order_id=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


# ---------------------------------------------------------------------------
# 采购申请：行号按明细顺序落行；转采购订单沿用申请行行号
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_requisition_create_numbers_lines_in_item_order():
    svc = PurchaseRequisitionService()
    item_writes: List[Dict[str, Any]] = []

    async def capture_item_create(**kwargs: Any):
        item_writes.append(kwargs)
        return SimpleNamespace(id=len(item_writes))

    async def capture_header_create(**kwargs: Any):
        return SimpleNamespace(id=11)

    data = PurchaseRequisitionCreate(
        requisition_code="PR-1",
        requisition_date=date(2026, 12, 6),
        required_date=date(2026, 12, 20),
        items=[
            PurchaseRequisitionItemCreate(
                material_id=1, material_code="A", material_name="甲", unit="件", quantity=Decimal("1")
            ),
            PurchaseRequisitionItemCreate(
                material_id=2, material_code="B", material_name="乙", unit="件", quantity=Decimal("2")
            ),
        ],
    )
    with ExitStack() as stack:
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_requisition_service.in_transaction", lambda: _FakeTx())
        )
        stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "张三"})))
        stack.enter_context(
            patch.object(PurchaseRequisition, "create", capture_header_create)
        )
        stack.enter_context(
            patch.object(PurchaseRequisitionItem, "create", capture_item_create)
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.purchase_requisition_service.overwrite_line_spec_model_from_material",
                _passthrough_lines,
            )
        )
        stack.enter_context(patch.object(svc, "_material_by_ids", AsyncMock(return_value={})))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.purchase_requisition_service._enrich_requisition_item_row_snapshots",
                AsyncMock(return_value={}),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.purchase_requisition_service._resolve_requisition_line_supplier_id",
                lambda explicit_supplier_id, material: None,
            )
        )
        await svc._create_requisition_in_tx(1, data, 7, "标准采购")

    assert [row["line_no"] for row in item_writes] == [1, 2]
    assert [row["material_code"] for row in item_writes] == ["A", "B"]


@pytest.mark.asyncio
async def test_requisition_to_order_carries_source_line_no_and_supplier_contact():
    svc = PurchaseRequisitionService()
    items = [_req_item(), _req_item(id=22, line_no=5, material_id=102, material_code="M-102")]
    req = _req_header(attachments=[dict(_REQ_HEADER_ATTACHMENT)])
    data = ConvertToPurchaseOrderRequest(item_ids=[21, 22])

    with ExitStack() as stack:
        stack.enter_context(
            patch.object(
                PurchaseRequisitionItem,
                "filter",
                Mock(side_effect=[_query(items), _query(items)]),
            )
        )
        stack.enter_context(
            patch.object(
                svc,
                "_occupied_purchase_order_qty_by_requisition_item_ids",
                AsyncMock(return_value=({}, {})),
            )
        )
        stack.enter_context(patch.object(PurchaseRequisition, "filter", lambda **kw: _query([req])))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.purchase_requisition_service.assert_purchase_requisition_capability",
                lambda requisition, action: None,
            )
        )
        stack.enter_context(
            patch.object(
                PurchaseInquiryService,
                "_assert_requisition_items_not_in_active_inquiry",
                AsyncMock(),
            )
        )
        stack.enter_context(
            patch.object(
                PurchaseRequisitionService,
                "_resolve_line_supplier_id",
                staticmethod(lambda item, request: 5),
            )
        )
        stack.enter_context(patch.object(Supplier, "filter", lambda **kw: _query([_SUPPLIER])))
        stack.enter_context(patch.object(Material, "filter", lambda **kw: _query([])))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.purchase_order_line_amounts.load_price_amount_places",
                AsyncMock(return_value=(4, 2)),
            )
        )
        stack.enter_context(
            patch.object(svc, "_resolve_convert_quantity", lambda item, request: item.quantity)
        )
        stack.enter_context(
            patch.object(
                svc,
                "_resolve_requisition_item_required_date",
                staticmethod(lambda item, header_required, fallback: item.required_date),
            )
        )
        stack.enter_context(
            patch.object(
                svc,
                "_build_requisition_push_line_pricing",
                AsyncMock(
                    return_value=SimpleNamespace(
                        stored_unit_price=Decimal("10"),
                        display_unit_price=Decimal("10"),
                        stored_line_excl_total=Decimal("1000"),
                        tax_rate_percent=Decimal("13"),
                    )
                ),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
                _passthrough_lines,
            )
        )
        stack.enter_context(
            patch(
                "apps.master_data.services.supply_chain_service._partner_contacts_for_response",
                lambda supplier: list(_SUPPLIER_CONTACTS),
            )
        )
        plans = await svc.plan_purchase_orders_from_requisition_convert(1, data)

    assert len(plans) == 1
    po = plans[0].po_create
    # 行号沿用申请行行号；副数量与往来料号随行
    assert [line.line_no for line in po.items] == [3, 5]
    assert (po.items[0].aux_quantity, po.items[0].aux_unit) == (Decimal("1"), "件")
    assert po.items[0].partner_material_code == "SUP-101"
    assert po.items[0].material_model == "A1"
    assert po.items[0].source_id == 21
    assert po.items[0].attachments == [_REQ_LINE_ATTACHMENT_CARRIED]
    # 供应商联系人 / 电话（contacts 首条）
    assert po.supplier_contact == "王五"
    assert po.supplier_phone == "13800000000"
    # 申请表头附件带到订单表头
    assert po.attachments == [_REQ_HEADER_ATTACHMENT_CARRIED]


@pytest.mark.asyncio
async def test_requisition_to_order_splits_by_line_supplier():
    svc = PurchaseRequisitionService()
    items = [
        _req_item(),
        _req_item(id=22, line_no=5, material_id=102, material_code="M-102", supplier_id=8),
    ]
    req = _req_header()
    data = ConvertToPurchaseOrderRequest(item_ids=[21, 22])
    supplier_b = SimpleNamespace(id=8, name="乙供应商")

    with ExitStack() as stack:
        stack.enter_context(
            patch.object(
                PurchaseRequisitionItem,
                "filter",
                Mock(side_effect=[_query(items), _query(items)]),
            )
        )
        stack.enter_context(
            patch.object(
                svc,
                "_occupied_purchase_order_qty_by_requisition_item_ids",
                AsyncMock(return_value=({}, {})),
            )
        )
        stack.enter_context(patch.object(PurchaseRequisition, "filter", lambda **kw: _query([req])))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.purchase_requisition_service.assert_purchase_requisition_capability",
                lambda requisition, action: None,
            )
        )
        stack.enter_context(
            patch.object(
                PurchaseInquiryService,
                "_assert_requisition_items_not_in_active_inquiry",
                AsyncMock(),
            )
        )
        stack.enter_context(
            patch.object(
                PurchaseRequisitionService,
                "_resolve_line_supplier_id",
                staticmethod(lambda item, request: int(item.supplier_id or 0)),
            )
        )
        stack.enter_context(
            patch.object(Supplier, "filter", lambda **kw: _query([_SUPPLIER, supplier_b]))
        )
        stack.enter_context(patch.object(Material, "filter", lambda **kw: _query([])))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.purchase_order_line_amounts.load_price_amount_places",
                AsyncMock(return_value=(4, 2)),
            )
        )
        stack.enter_context(
            patch.object(svc, "_resolve_convert_quantity", lambda item, request: item.quantity)
        )
        stack.enter_context(
            patch.object(
                svc,
                "_resolve_requisition_item_required_date",
                staticmethod(lambda item, header_required, fallback: item.required_date),
            )
        )
        stack.enter_context(
            patch.object(
                svc,
                "_build_requisition_push_line_pricing",
                AsyncMock(
                    return_value=SimpleNamespace(
                        stored_unit_price=Decimal("10"),
                        display_unit_price=Decimal("10"),
                        stored_line_excl_total=Decimal("1000"),
                        tax_rate_percent=Decimal("13"),
                    )
                ),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
                _passthrough_lines,
            )
        )
        stack.enter_context(
            patch(
                "apps.master_data.services.supply_chain_service._partner_contacts_for_response",
                lambda supplier: list(_SUPPLIER_CONTACTS),
            )
        )
        plans = await svc.plan_purchase_orders_from_requisition_convert(1, data)

    assert [p.supplier_id for p in plans] == [5, 8]
    assert [p.po_create.supplier_name for p in plans] == ["甲供应商", "乙供应商"]
    assert [line.material_code for line in plans[0].po_create.items] == ["M-101"]
    assert [line.material_code for line in plans[1].po_create.items] == ["M-102"]


# ---------------------------------------------------------------------------
# 采购询价：请购→询价带行号 / 副数量 / 往来料号
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_requisition_to_inquiry_carries_line_no_dual_and_partner_snapshot():
    svc = PurchaseInquiryService()
    items = [_req_item(), _req_item(id=22, line_no=5, material_id=102, material_code="M-102")]
    req = _req_header()

    with ExitStack() as stack:
        stack.enter_context(patch.object(PurchaseRequisitionItem, "filter", lambda **kw: _query(items)))
        stack.enter_context(patch.object(PurchaseRequisition, "filter", lambda **kw: _query([req])))
        stack.enter_context(patch.object(svc, "_ensure_module_enabled", AsyncMock()))
        stack.enter_context(
            patch.object(svc, "_assert_requisition_items_not_in_active_inquiry", AsyncMock())
        )
        stack.enter_context(
            patch.object(svc, "_recommend_supplier_ids", AsyncMock(return_value=[5]))
        )
        stack.enter_context(patch.object(Supplier, "filter", lambda **kw: _query([_SUPPLIER])))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.purchase_inquiry_service.assert_purchase_requisition_capability",
                lambda requisition, action: None,
            )
        )
        create = await svc.build_inquiry_create_from_requisition_items(1, [21, 22])

    assert [item.line_no for item in create.items] == [3, 5]
    first = create.items[0]
    assert (first.aux_quantity, first.aux_unit, first.unit_conversion_rate) == (
        Decimal("1"),
        "件",
        Decimal("100"),
    )
    assert (first.material_model, first.partner_material_code, first.partner_material_name) == (
        "A1",
        "SUP-101",
        "供应商品名",
    )
    assert [item.source_requisition_item_id for item in create.items] == [21, 22]
    # 行附件随行（此前询价行没有附件列，请购行附件经询价转单会丢）
    assert create.items[0].attachments == [_REQ_LINE_ATTACHMENT]


@pytest.mark.asyncio
async def test_inquiry_item_rows_keep_requested_line_no_dual_and_partner_fields():
    svc = PurchaseInquiryService()
    items = [
        PurchaseInquiryItemCreate(
            line_no=4,
            material_id=1,
            material_code="A",
            material_name="甲",
            material_model="M",
            partner_material_code="S-1",
            partner_material_name="供应商甲",
            unit="件",
            quantity=Decimal("2"),
            aux_quantity=Decimal("20"),
            aux_unit="个",
            unit_conversion_rate=Decimal("10"),
        ),
        PurchaseInquiryItemCreate(
            material_id=2, material_code="B", material_name="乙", unit="件", quantity=Decimal("3")
        ),
    ]
    with patch(
        "apps.kuaizhizao.utils.document_line_material_snapshot.overwrite_line_spec_model_from_material",
        _passthrough_lines,
    ):
        rows = await svc._inquiry_item_rows_for_write(1, items)

    # 带了行号沿用，没带按明细顺序落行
    assert [row["line_no"] for row in rows] == [4, 2]
    assert (rows[0]["aux_quantity"], rows[0]["aux_unit"], rows[0]["unit_conversion_rate"]) == (
        Decimal("20"),
        "个",
        Decimal("10"),
    )
    assert (rows[0]["material_model"], rows[0]["partner_material_code"]) == ("M", "S-1")


class _FakeInquiry:
    def __init__(self) -> None:
        self.id = 99
        self.status = "DRAFT"
        self.review_status = "DRAFT"
        self.attachments: list = []
        self.saved: Optional[Dict[str, Any]] = None

    def update_from_dict(self, values: Dict[str, Any]):
        self.saved = dict(values)
        return self

    async def save(self):
        return self


def _inquiry_create_items() -> List[PurchaseInquiryItemCreate]:
    return [
        PurchaseInquiryItemCreate(
            line_no=4,
            material_id=1,
            material_code="A",
            material_name="甲",
            material_model="M",
            partner_material_code="S-1",
            partner_material_name="供应商甲",
            unit="件",
            quantity=Decimal("2"),
            aux_quantity=Decimal("20"),
            aux_unit="个",
            unit_conversion_rate=Decimal("10"),
            attachments=[dict(_INQ_LINE_ATTACHMENT)],
        )
    ]


@pytest.mark.asyncio
async def test_inquiry_create_persists_price_type_and_full_item_rows():
    svc = PurchaseInquiryService()
    header_writes: List[Dict[str, Any]] = []
    item_writes: List[Dict[str, Any]] = []

    async def capture_header_create(**kwargs: Any):
        header_writes.append(kwargs)
        return SimpleNamespace(id=99)

    async def capture_item_create(**kwargs: Any):
        item_writes.append(kwargs)
        return SimpleNamespace(id=len(item_writes))

    data = PurchaseInquiryCreate(
        inquiry_code="XJ-1",
        tax_rate=Decimal("0.13"),
        price_type="tax_exclusive",
        items=_inquiry_create_items(),
        vendors=[],
    )
    with ExitStack() as stack:
        stack.enter_context(patch.object(svc, "_ensure_module_enabled", AsyncMock()))
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_inquiry_service.in_transaction", lambda: _FakeTx())
        )
        stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "采购员"})))
        stack.enter_context(patch("infra.models.user.User.get_or_none", AsyncMock(return_value=None)))
        stack.enter_context(patch.object(PurchaseInquiry, "create", capture_header_create))
        stack.enter_context(patch.object(PurchaseInquiryItem, "create", capture_item_create))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.overwrite_line_spec_model_from_material",
                _passthrough_lines,
            )
        )
        stack.enter_context(patch.object(svc, "_sync_vendor_system_attachments", AsyncMock()))
        stack.enter_context(
            patch.object(svc, "get_inquiry_by_id", AsyncMock(return_value=SimpleNamespace(id=99)))
        )
        stack.enter_context(patch.object(svc, "_finalize_document_flow_after_create", AsyncMock()))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
                AsyncMock(return_value=False),
            )
        )
        await svc.create_inquiry(1, data, 7)

    assert header_writes[0]["price_type"] == "tax_exclusive"
    row = item_writes[0]
    assert row["line_no"] == 4
    assert (row["aux_quantity"], row["aux_unit"], row["unit_conversion_rate"]) == (
        Decimal("20"),
        "个",
        Decimal("10"),
    )
    assert (row["material_model"], row["partner_material_code"], row["partner_material_name"]) == (
        "M",
        "S-1",
        "供应商甲",
    )
    assert row["attachments"] == [_INQ_LINE_ATTACHMENT]


@pytest.mark.asyncio
async def test_inquiry_update_persists_price_type_and_item_rows():
    svc = PurchaseInquiryService()
    fake_inquiry = _FakeInquiry()
    item_writes: List[Dict[str, Any]] = []

    async def capture_item_create(**kwargs: Any):
        item_writes.append(kwargs)
        return SimpleNamespace(id=len(item_writes))

    data = PurchaseInquiryUpdate(price_type="tax_exclusive", items=_inquiry_create_items())
    with ExitStack() as stack:
        stack.enter_context(patch.object(svc, "_ensure_module_enabled", AsyncMock()))
        stack.enter_context(
            patch.object(PurchaseInquiry, "get_or_none", AsyncMock(return_value=fake_inquiry))
        )
        stack.enter_context(
            patch(
                "core.services.approval.approval_instance_service.ApprovalInstanceService.get_instance_by_entity",
                AsyncMock(return_value=None),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_inquiry_service.in_transaction", lambda: _FakeTx())
        )
        stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "采购员"})))
        stack.enter_context(patch.object(PurchaseInquiryItem, "filter", lambda **kw: _query([])))
        stack.enter_context(patch.object(PurchaseInquiryItem, "create", capture_item_create))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.overwrite_line_spec_model_from_material",
                _passthrough_lines,
            )
        )
        stack.enter_context(patch.object(svc, "_sync_vendor_system_attachments", AsyncMock()))
        stack.enter_context(
            patch.object(svc, "get_inquiry_by_id", AsyncMock(return_value=SimpleNamespace(id=99)))
        )
        await svc.update_inquiry(1, 99, data, 7)

    assert fake_inquiry.saved is not None
    assert fake_inquiry.saved["price_type"] == "tax_exclusive"
    assert fake_inquiry.saved["total_quantity"] == Decimal("2")
    assert item_writes[0]["line_no"] == 4
    assert item_writes[0]["aux_quantity"] == Decimal("20")
    assert item_writes[0]["partner_material_code"] == "S-1"
    assert item_writes[0]["attachments"] == [_INQ_LINE_ATTACHMENT]


def test_inquiry_price_type_schema_defaults_and_rejects_nothing():
    # 不传落默认含税（存量单据的原口径）；非法值归一成含税
    assert PurchaseInquiryCreate(tax_rate=Decimal("0.13")).price_type == "tax_inclusive"
    assert (
        PurchaseInquiryCreate(tax_rate=Decimal("0.13"), price_type="tax_exclusive").price_type
        == "tax_exclusive"
    )
    assert (
        PurchaseInquiryCreate(tax_rate=Decimal("0.13"), price_type="含税").price_type
        == "tax_inclusive"
    )


# ---------------------------------------------------------------------------
# 询价→采购订单：价类 / 币种 / 汇率 / 行号 / 副数量 / 往来料号 / 供应商联系人
# ---------------------------------------------------------------------------


def _inquiry_to_order_patches(stack: ExitStack, svc: PurchaseInquiryService, items, inquiries) -> None:
    stack.enter_context(patch.object(PurchaseInquiryItem, "filter", lambda **kw: _query(items)))
    stack.enter_context(
        patch.object(
            svc,
            "_occupied_purchase_order_qty_by_inquiry_item_ids",
            AsyncMock(return_value=({}, {})),
        )
    )
    stack.enter_context(patch.object(PurchaseInquiry, "filter", lambda **kw: _query(inquiries)))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.purchase_inquiry_service.assert_purchase_inquiry_capability",
            lambda inquiry, action: None,
        )
    )
    stack.enter_context(patch.object(Supplier, "filter", lambda **kw: _query([_SUPPLIER])))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.purchase_order_line_amounts.load_price_amount_places",
            AsyncMock(return_value=(4, 2)),
        )
    )
    stack.enter_context(
        patch.object(
            PurchaseSupplierQuoteItem,
            "get_or_none",
            AsyncMock(
                return_value=SimpleNamespace(
                    unit_price=Decimal("10"),
                    quoted_quantity=Decimal("100"),
                    delivery_date=date(2026, 12, 25),
                )
            ),
        )
    )
    stack.enter_context(
        patch(
            "apps.master_data.services.supply_chain_service._partner_contacts_for_response",
            lambda supplier: list(_SUPPLIER_CONTACTS),
        )
    )


@pytest.mark.asyncio
async def test_inquiry_to_order_carries_price_type_currency_line_no_and_line_snapshots():
    svc = PurchaseInquiryService()
    items = [_inquiry_item(31), _inquiry_item(32, line_no=4, material_id=102, material_code="M-102")]
    inquiries = [_inquiry_header(1)]

    with ExitStack() as stack:
        _inquiry_to_order_patches(stack, svc, items, inquiries)
        plans = await svc.plan_purchase_orders_from_inquiry_items(1, [31, 32])

    assert len(plans) == 1
    po = plans[0].po_create
    # 价格与账款：价类、币种、汇率取询价单表头
    assert po.price_type == "tax_exclusive"
    assert po.currency == "USD"
    assert po.exchange_rate == Decimal("7.1")
    # 供应商联系人 / 电话
    assert po.supplier_contact == "王五"
    assert po.supplier_phone == "13800000000"
    # 行：行号、副数量、往来料号沿用询价行；税率取询价单表头；交期取报价承诺交期
    assert [line.line_no for line in po.items] == [2, 4]
    first = po.items[0]
    assert (first.aux_quantity, first.aux_unit, first.unit_conversion_rate) == (
        Decimal("1"),
        "件",
        Decimal("100"),
    )
    assert (first.material_model, first.partner_material_code, first.partner_material_name) == (
        "A1",
        "SUP-101",
        "供应商品名",
    )
    assert first.tax_rate == Decimal("13")
    assert first.required_date == date(2026, 12, 25)
    assert (first.source_type, first.source_id) == ("PurchaseInquiry", 31)
    assert first.attachments == [_INQ_LINE_ATTACHMENT_CARRIED]
    # 未税口径录入：单价 10 × 100 = 未税 1000，行未税金额落 total_price
    assert first.unit_price == Decimal("10")
    assert first.total_price == Decimal("1000.00")


@pytest.mark.asyncio
async def test_inquiry_to_order_splits_by_awarded_supplier():
    svc = PurchaseInquiryService()
    items = [
        _inquiry_item(31),
        _inquiry_item(32, line_no=4, awarded_supplier_id=8, material_code="M-102"),
    ]
    inquiries = [_inquiry_header(1)]
    supplier_b = SimpleNamespace(id=8, name="乙供应商")

    with ExitStack() as stack:
        _inquiry_to_order_patches(stack, svc, items, inquiries)
        stack.enter_context(
            patch.object(Supplier, "filter", lambda **kw: _query([_SUPPLIER, supplier_b]))
        )
        plans = await svc.plan_purchase_orders_from_inquiry_items(1, [31, 32])

    assert [p.supplier_id for p in plans] == [5, 8]
    assert [p.po_create.supplier_name for p in plans] == ["甲供应商", "乙供应商"]
    assert [line.material_code for line in plans[0].po_create.items] == ["M-101"]
    assert [line.material_code for line in plans[1].po_create.items] == ["M-102"]


@pytest.mark.asyncio
async def test_inquiry_to_order_interprets_quote_by_inclusive_price_type():
    svc = PurchaseInquiryService()
    items = [_inquiry_item(31)]
    inquiries = [_inquiry_header(1, price_type="tax_inclusive")]

    with ExitStack() as stack:
        _inquiry_to_order_patches(stack, svc, items, inquiries)
        plans = await svc.plan_purchase_orders_from_inquiry_items(1, [31])

    po = plans[0].po_create
    assert po.price_type == "tax_inclusive"
    # 含税口径录入：100 × 10 = 价税合计 1000，未税 = 1000 / 1.13
    assert po.items[0].total_price == Decimal("884.96")


@pytest.mark.asyncio
async def test_inquiry_to_order_carries_requisition_lineage_and_order_type():
    svc = PurchaseInquiryService()
    # 询价行来自申请行 21：申请行上的工单 / 需求计算 / 预测回链与申请的采购类型要一路带到订单
    items = [_inquiry_item(31, source_requisition_item_id=21)]
    inquiries = [_inquiry_header(1)]
    lineage = _req_item(
        id=21,
        work_order_id=77,
        work_order_code="WO-77",
        demand_computation_item_id=5,
        sales_forecast_item_id=9,
    )

    with ExitStack() as stack:
        _inquiry_to_order_patches(stack, svc, items, inquiries)
        stack.enter_context(
            patch.object(PurchaseRequisitionItem, "filter", lambda **kw: _query([lineage]))
        )
        stack.enter_context(
            patch.object(
                PurchaseRequisition, "filter", lambda **kw: _query([_req_header(order_type="资产采购")])
            )
        )
        plans = await svc.plan_purchase_orders_from_inquiry_items(1, [31])

    po = plans[0].po_create
    assert po.order_type == "资产采购"
    first = po.items[0]
    assert (first.work_order_id, first.work_order_code) == (77, "WO-77")
    assert (first.demand_computation_item_id, first.sales_forecast_item_id) == (5, 9)


@pytest.mark.asyncio
async def test_inquiry_to_order_rejects_mixed_currency_or_price_type():
    svc = PurchaseInquiryService()
    cases = [
        (
            [_inquiry_header(1), _inquiry_header(2, currency="CNY", exchange_rate=Decimal("1"))],
            "币种",
        ),
        ([_inquiry_header(1), _inquiry_header(2, price_type="tax_inclusive")], "价格类型"),
    ]
    for inquiries, keyword in cases:
        items = [
            _inquiry_item(31, inquiry_id=inquiries[0].id),
            _inquiry_item(32, inquiry_id=inquiries[1].id, line_no=4),
        ]
        with ExitStack() as stack:
            _inquiry_to_order_patches(stack, svc, items, inquiries)
            with pytest.raises(BusinessLogicError) as excinfo:
                await svc.plan_purchase_orders_from_inquiry_items(1, [31, 32])
        assert keyword in str(excinfo.value)


# ---------------------------------------------------------------------------
# 采购订单：行税率显式 0% 有效，不回退表头税率
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_po_line_total_keeps_explicit_zero_tax_rate():
    # 含税单价 113、行税率 0%：未税就是 113（此前 0 被当成未填，按表头 13% 折成 100）
    item = SimpleNamespace(
        tax_rate=Decimal("0"),
        display_unit_price=Decimal("113"),
        unit_price=Decimal("113"),
    )
    total = PurchaseService._po_line_excl_total_from_form_item(
        qty=Decimal("1"),
        item_data=item,
        order_price_type="tax_inclusive",
        header_tax_rate=Decimal("0.13"),
        price_decimal_places=4,
        amount_decimal_places=2,
    )
    assert total == Decimal("113.00")


@pytest.mark.asyncio
async def test_po_line_total_falls_back_to_header_tax_only_when_line_unset():
    item = SimpleNamespace(
        tax_rate=None,
        display_unit_price=Decimal("113"),
        unit_price=Decimal("113"),
    )
    total = PurchaseService._po_line_excl_total_from_form_item(
        qty=Decimal("1"),
        item_data=item,
        order_price_type="tax_inclusive",
        header_tax_rate=Decimal("0.13"),
        price_decimal_places=4,
        amount_decimal_places=2,
    )
    assert total == Decimal("100.00")


# ---------------------------------------------------------------------------
# 采购变更单：变更申请日期、变更行税率、新增行完整落到订单行、表头变更白名单
# ---------------------------------------------------------------------------


def _po_line(item_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=item_id,
        line_no=3,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2mm",
        material_model="A1",
        partner_material_code="SUP-101",
        partner_material_name="供应商品名",
        unit="千克",
        ordered_quantity=Decimal("100"),
        received_quantity=Decimal("0"),
        aux_quantity=Decimal("1"),
        aux_unit="件",
        unit_conversion_rate=Decimal("100"),
        display_unit_price=Decimal("113"),
        unit_price=Decimal("100"),
        tax_rate=Decimal("0"),
        required_date=date(2026, 12, 20),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _po_order(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=501,
        order_code="PO-501",
        supplier_id=5,
        supplier_name="甲供应商",
        department_id=3,
        department_name="采购部",
        price_type="tax_inclusive",
        tax_rate=Decimal("0.13"),
        order_date=date(2026, 12, 1),
        delivery_date=date(2026, 12, 20),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.mark.asyncio
async def test_change_create_from_order_keeps_line_no_and_line_tax():
    svc = PurchaseOrderChangeService()
    header_writes: List[Dict[str, Any]] = []
    item_writes: List[Dict[str, Any]] = []

    async def capture_header_create(**kwargs: Any):
        header_writes.append(kwargs)
        return SimpleNamespace(id=77)

    async def capture_item_create(**kwargs: Any):
        item_writes.append(kwargs)
        return SimpleNamespace(id=len(item_writes))

    src = _po_line(31, tax_rate=Decimal("0"))  # 显式 0% 的订单行
    order = _po_order()
    with ExitStack() as stack:
        stack.enter_context(patch.object(svc, "_validate_source_order", AsyncMock(return_value=order)))
        stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query([src])))
        stack.enter_context(patch.object(svc, "_has_pending_change", AsyncMock(return_value=False)))
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_order_change_service.assert_purchase_order_capability", lambda *a, **k: None)
        )
        stack.enter_context(patch.object(svc, "_next_version", AsyncMock(return_value=1)))
        stack.enter_context(patch.object(svc, "_generate_code", AsyncMock(return_value="POC-1")))
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_order_change_service.in_transaction", lambda: _FakeTx())
        )
        stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "张三"})))
        stack.enter_context(patch.object(PurchaseOrderChangeOrder, "create", capture_header_create))
        stack.enter_context(patch.object(PurchaseOrderChangeItem, "create", capture_item_create))
        stack.enter_context(patch.object(svc, "_to_detail", AsyncMock(return_value="detail")))
        await svc.create_from_order(1, 501, 7)

    # 变更申请日期落库（取创建当天）；行号沿用原订单行行号；0% 税率原样记为变更前 / 变更后税率
    assert header_writes[0]["change_date"] is not None
    assert item_writes[0]["line_no"] == 3
    assert item_writes[0]["before_tax_rate"] == Decimal("0")
    assert item_writes[0]["after_tax_rate"] == Decimal("0")
    assert item_writes[0]["partner_material_code"] == "SUP-101"
    assert item_writes[0]["material_model"] == "A1"


@pytest.mark.asyncio
async def test_change_add_line_uses_line_tax_and_carries_quality_and_attachments():
    svc = PurchaseOrderChangeService()
    payload = OrderChangeItemCreate(
        change_type=OrderChangeLineType.LINE_ADD.value,
        material_id=555,
        after_quantity=Decimal("10"),
        after_unit_price=Decimal("22.6"),
        after_delivery_date=date(2026, 12, 30),
        tax_rate=Decimal("9"),
        after_aux_quantity=Decimal("1"),
        after_aux_unit="件",
        after_unit_conversion_rate=Decimal("10"),
        after_quality_requirements="表面无划伤",
        after_inspection_required=True,
        attachments=[dict(_INQ_LINE_ATTACHMENT)],
    )
    material = SimpleNamespace(
        id=555, code="M-555", name="新物料", specification="3mm", model="B2", base_unit="件"
    )
    with ExitStack() as stack:
        stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query([])))
        stack.enter_context(patch.object(Material, "get_or_none", AsyncMock(return_value=material)))
        rows, *_totals = await svc._build_items_from_payload(1, _po_order(), [payload])

    row = rows[0]
    # 没带编码 / 名称 / 单位 / 型号时取物料主数据
    assert (row["material_code"], row["material_name"], row["material_unit"]) == ("M-555", "新物料", "件")
    assert (row["material_spec"], row["material_model"]) == ("3mm", "B2")
    # 新增行税率用变更行上填的，不再套订单表头税率 13%
    assert row["before_tax_rate"] is None
    assert row["after_tax_rate"] == Decimal("9")
    assert (row["after_aux_unit"], row["after_unit_conversion_rate"]) == ("件", Decimal("10"))
    assert row["after_quality_requirements"] == "表面无划伤"
    assert row["after_inspection_required"] is True
    assert row["attachments"] == [dict(_INQ_LINE_ATTACHMENT)]


@pytest.mark.asyncio
async def test_change_add_line_without_tax_takes_order_header_tax_at_build_time():
    svc = PurchaseOrderChangeService()
    payload = OrderChangeItemCreate(
        change_type=OrderChangeLineType.LINE_ADD.value,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_unit="千克",
        after_quantity=Decimal("10"),
        after_unit_price=Decimal("22.6"),
    )
    with patch.object(PurchaseOrderItem, "filter", lambda **kw: _query([])):
        rows, *_totals = await svc._build_items_from_payload(1, _po_order(), [payload])
    # 没填税率：建单那一刻取表头税率落变更行，生效时不再回查表头
    assert rows[0]["after_tax_rate"] == Decimal("13.00")


@pytest.mark.asyncio
async def test_change_modified_line_keeps_source_tax_unless_changed():
    svc = PurchaseOrderChangeService()
    src = _po_line(31, tax_rate=Decimal("6"))
    keep = OrderChangeItemCreate(
        change_type=OrderChangeLineType.QUANTITY.value,
        source_item_id=31,
        after_quantity=Decimal("80"),
    )
    change_tax = OrderChangeItemCreate(
        change_type=OrderChangeLineType.QUANTITY.value,
        source_item_id=31,
        after_quantity=Decimal("80"),
        tax_rate=Decimal("13"),
    )
    with patch.object(PurchaseOrderItem, "filter", lambda **kw: _query([src])):
        keep_rows, *_ = await svc._build_items_from_payload(1, _po_order(), [keep])
        change_rows, *_ = await svc._build_items_from_payload(1, _po_order(), [change_tax])
    assert (keep_rows[0]["before_tax_rate"], keep_rows[0]["after_tax_rate"]) == (
        Decimal("6.00"),
        Decimal("6.00"),
    )
    assert (change_rows[0]["before_tax_rate"], change_rows[0]["after_tax_rate"]) == (
        Decimal("6.00"),
        Decimal("13.00"),
    )
    # 改行沿用原订单行的往来料号快照
    assert keep_rows[0]["partner_material_code"] == "SUP-101"


def test_change_header_changes_only_accept_whitelisted_fields():
    # 表头变更只收 要求到货日期 / 备注，禁止借它改供应商、状态、金额等任意列
    cleaned = _sanitize_order_header_changes({"delivery_date": "2026-12-31", "notes": "加急"})
    assert cleaned == {"delivery_date": "2026-12-31", "notes": "加急"}
    for bad in ({"supplier_id": 999}, {"status": "CONFIRMED"}, {"total_amount": 0}):
        with pytest.raises(ValidationError):
            _sanitize_order_header_changes(bad)
    assert _sanitize_order_header_changes({}) is None


class _FakeChangeDoc:
    def __init__(self) -> None:
        self.id = 77
        self.status = "DRAFT"
        self.review_status = "PENDING"
        self.source_order_id = 501
        self.change_reason = "原原因"
        self.change_date = date(2026, 12, 5)
        self.effective_date = date(2026, 12, 10)
        self.header_changes = {"delivery_date": "2026-12-31"}
        self.attachments = [{"uid": "file-1"}]
        self.notes = "原备注"

    async def save(self):
        return self


@pytest.mark.asyncio
async def test_change_update_keeps_dates_and_header_changes_unless_sent():
    svc = PurchaseOrderChangeService()
    doc = _FakeChangeDoc()
    with ExitStack() as stack:
        stack.enter_context(
            patch.object(PurchaseOrderChangeOrder, "get_or_none", AsyncMock(return_value=doc))
        )
        stack.enter_context(patch.object(PurchaseOrder, "get_or_none", AsyncMock(return_value=_po_order())))
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_order_change_service.in_transaction", lambda: _FakeTx())
        )
        stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "张三"})))
        stack.enter_context(patch.object(svc, "_to_detail", AsyncMock(return_value="detail")))
        # 只改变更原因：申请日期 / 计划生效日期 / 表头变更保留（此前保存即被清空）
        await svc.update_change_order(1, 77, PurchaseOrderChangeUpdate(change_reason="新原因"), 7)

    assert doc.change_reason == "新原因"
    assert doc.change_date == date(2026, 12, 5)
    assert doc.effective_date == date(2026, 12, 10)
    assert doc.header_changes == {"delivery_date": "2026-12-31"}


def _change_line(**overrides: Any) -> "_SavedRow":
    base = dict(
        id=1,
        change_type=OrderChangeLineType.LINE_ADD.value,
        line_no=9,
        source_item_id=None,
        material_id=555,
        material_code="M-555",
        material_name="新物料",
        material_spec="3mm",
        material_model="B2",
        partner_material_code="SUP-555",
        partner_material_name="供应商新物料",
        material_unit="件",
        before_quantity=Decimal("0"),
        after_quantity=Decimal("10"),
        before_unit_price=Decimal("0"),
        after_unit_price=Decimal("22.6"),
        before_delivery_date=None,
        after_delivery_date=date(2026, 12, 30),
        before_amount=Decimal("0"),
        after_amount=Decimal("226"),
        delta_amount=Decimal("226"),
        before_aux_quantity=None,
        after_aux_quantity=Decimal("1"),
        after_aux_unit="件",
        after_unit_conversion_rate=Decimal("10"),
        before_tax_rate=None,
        after_tax_rate=Decimal("9"),
        after_quality_requirements="表面无划伤",
        after_inspection_required=False,
        attachments=[dict(_INQ_LINE_ATTACHMENT_CARRIED)],
    )
    base.update(overrides)
    return _SavedRow(base, 1)


class _SavedRow:
    """带 async save() 的行替身（订单行 / 变更行）。"""

    def __init__(self, values: Dict[str, Any], row_id: int):
        self.__dict__.update(values)
        self.id = row_id

    async def save(self, **_kwargs: Any):
        return self


class _FakeChangeDocForApply(_SavedRow):
    def __init__(self) -> None:
        super().__init__(
            dict(
                tenant_id=1,
                status="AUDITED",
                review_status="APPROVED",
                source_order_id=501,
                change_reason="客户加量",
                header_changes=None,
                applied_at=None,
            ),
            77,
        )


def _apply_patches(stack: ExitStack, svc: PurchaseOrderChangeService, doc, change_lines) -> None:
    stack.enter_context(patch.object(PurchaseOrderChangeOrder, "get_or_none", AsyncMock(return_value=doc)))
    stack.enter_context(patch.object(PurchaseOrder, "get_or_none", AsyncMock(return_value=_po_order())))
    stack.enter_context(patch.object(PurchaseOrderChangeItem, "filter", lambda **kw: _query(change_lines)))
    stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "张三"})))
    stack.enter_context(
        patch("apps.kuaizhizao.services.purchase_order_change_service.in_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch.object(PurchaseOrderChange, "create", AsyncMock(return_value=None)))
    stack.enter_context(
        patch("apps.kuaizhizao.services.purchase_order_change_service.assert_purchase_order_change_capability", lambda d, action: None)
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.purchase_arrival_delay_service.PurchaseArrivalDelayService.mark_applied_for_change",
            AsyncMock(),
        )
    )
    stack.enter_context(patch.object(svc, "_write_po_line_pricing_from_entered", AsyncMock()))
    stack.enter_context(patch.object(svc, "_sync_po_header_amounts_after_change", AsyncMock()))
    stack.enter_context(patch.object(svc, "_rollup_po_delivery_date", AsyncMock()))
    stack.enter_context(patch.object(svc, "_sync_open_receipt_notice_dates", AsyncMock()))
    stack.enter_context(patch.object(svc, "_to_detail", AsyncMock(return_value="detail")))


@pytest.mark.asyncio
async def test_change_apply_add_line_lands_tax_quality_and_attachments_on_order_line():
    svc = PurchaseOrderChangeService()
    po_item_writes: List[Dict[str, Any]] = []
    ch = _change_line()

    async def capture_po_item_create(**kwargs: Any):
        po_item_writes.append(kwargs)
        return _SavedRow(kwargs, 900)

    with ExitStack() as stack:
        _apply_patches(stack, svc, _FakeChangeDocForApply(), [ch])
        stack.enter_context(patch.object(PurchaseOrderItem, "create", capture_po_item_create))
        await svc.apply(1, 77, 7)

    row = po_item_writes[0]
    # 新增行生效：税率、副数量三字段、往来料号、质量要求、是否检验、行附件原样落到订单行
    assert row["line_no"] == 9
    assert row["tax_rate"] == Decimal("9")
    assert (row["aux_quantity"], row["aux_unit"], row["unit_conversion_rate"]) == (
        Decimal("1"),
        "件",
        Decimal("10"),
    )
    assert (row["material_model"], row["partner_material_code"]) == ("B2", "SUP-555")
    assert row["quality_requirements"] == "表面无划伤"
    assert row["inspection_required"] is False
    assert row["attachments"] == [_INQ_LINE_ATTACHMENT_CARRIED]


@pytest.mark.asyncio
async def test_change_apply_writes_back_modified_line_tax():
    svc = PurchaseOrderChangeService()
    po_item = _SavedRow(vars(_po_line(31, tax_rate=Decimal("6"))), 31)
    ch = _change_line(
        change_type=OrderChangeLineType.QUANTITY.value,
        source_item_id=31,
        before_tax_rate=Decimal("6"),
        after_tax_rate=Decimal("13"),
        before_quantity=Decimal("100"),
        after_quantity=Decimal("80"),
        before_unit_price=Decimal("113"),
        after_unit_price=Decimal("113"),
        before_delivery_date=date(2026, 12, 20),
        after_delivery_date=date(2026, 12, 20),
        before_aux_quantity=Decimal("1"),
    )
    with ExitStack() as stack:
        _apply_patches(stack, svc, _FakeChangeDocForApply(), [ch])
        stack.enter_context(patch.object(PurchaseOrderItem, "get_or_none", AsyncMock(return_value=po_item)))
        await svc.apply(1, 77, 7)

    assert po_item.tax_rate == Decimal("13")
    assert po_item.ordered_quantity == Decimal("80")


def test_change_line_with_only_tax_change_counts_as_change():
    ch = SimpleNamespace(
        change_type=OrderChangeLineType.QUANTITY.value,
        delta_amount=Decimal("0"),
        after_quantity=Decimal("1"),
        before_quantity=Decimal("1"),
        after_unit_price=Decimal("2"),
        before_unit_price=Decimal("2"),
        after_delivery_date=None,
        before_delivery_date=None,
        after_aux_quantity=None,
        before_aux_quantity=None,
        before_tax_rate=Decimal("6"),
        after_tax_rate=Decimal("13"),
    )
    assert PurchaseOrderChangeService._item_has_change_content(ch) is True
    ch.after_tax_rate = Decimal("6.00")
    assert PurchaseOrderChangeService._item_has_change_content(ch) is False


# ---------------------------------------------------------------------------
# 收货通知单：表头通知日期 / 币种 / 汇率；行承接订单行；通知仓库只读通知行
# ---------------------------------------------------------------------------

_PO_LINE_ATTACHMENT = {
    "uid": "file-po-1",
    "name": "订单行附件.pdf",
    "url": "/files/po.pdf",
}
_PO_LINE_ATTACHMENT_CARRIED = {
    "uid": "file-po-1",
    "name": "订单行附件.pdf",
    "status": "done",
    "url": "/files/po.pdf",
}
_PO_HEADER_ATTACHMENT = {
    "uid": "file-po-h1",
    "name": "订单表头附件.pdf",
    "url": "/files/poh.pdf",
}
_PO_HEADER_ATTACHMENT_CARRIED = {
    "uid": "file-po-h1",
    "name": "订单表头附件.pdf",
    "status": "done",
    "url": "/files/poh.pdf",
}


def _po_line_for_notice(item_id: int, order_id: int = 501, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=item_id,
        order_id=order_id,
        line_no=3,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2mm",
        material_model="A1",
        partner_material_code="SUP-101",
        partner_material_name="供应商品名",
        unit="千克",
        ordered_quantity=Decimal("100"),
        received_quantity=Decimal("0"),
        outstanding_quantity=Decimal("100"),
        aux_quantity=Decimal("1"),
        aux_unit="件",
        unit_conversion_rate=Decimal("100"),
        display_unit_price=Decimal("113"),
        unit_price=Decimal("100"),
        tax_rate=Decimal("9"),
        inspection_required=False,
        quality_requirements="表面无划伤",
        required_date=date(2026, 12, 18),
        notes="分批到货",
        attachments=[dict(_PO_LINE_ATTACHMENT)],
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _po_order_for_notice(order_id: int = 501, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=order_id,
        order_code=f"PO-{order_id}",
        order_type="标准采购",
        supplier_id=5,
        supplier_name="甲供应商",
        supplier_contact="王五",
        supplier_phone="13800000000",
        buyer_id=8,
        buyer_name="李四",
        department_id=3,
        department_name="采购部",
        price_type="tax_inclusive",
        tax_rate=Decimal("0.13"),
        currency="USD",
        exchange_rate=Decimal("7.1"),
        order_date=date(2026, 12, 1),
        delivery_date=date(2026, 12, 20),
        attachments=[dict(_PO_HEADER_ATTACHMENT)],
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _notice_line(line_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        notice_id=77,
        line_no=line_id,
        material_id=101,
        material_code="M-101",
        material_name="钢板",
        material_spec="2mm",
        material_model="A1",
        partner_material_code="SUP-101",
        partner_material_name="供应商品名",
        material_unit="千克",
        notice_quantity=Decimal("10"),
        unit_price=Decimal("100"),
        display_unit_price=Decimal("113"),
        tax_rate=Decimal("9"),
        purchase_order_item_id=61,
        warehouse_id=9,
        warehouse_name="原料仓",
        notes="通知行备注",
        attachments=[dict(_PO_LINE_ATTACHMENT)],
        aux_quantity=Decimal("1"),
        aux_unit="件",
        unit_conversion_rate=Decimal("100"),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _notice_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=77,
        tenant_id=1,
        notice_code="RN-77",
        notice_date=date(2026, 12, 6),
        purchase_order_id=501,
        purchase_order_code="PO-501",
        supplier_id=5,
        supplier_name="甲供应商",
        warehouse_id=9,
        warehouse_name="原料仓",
        currency="USD",
        exchange_rate=Decimal("7.1"),
        status="待收货",
        review_status="草稿",
        notes=None,
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


class _FakeToleranceResolver:
    def __init__(self, _tenant_id: int) -> None:
        pass

    async def resolve_over_receipt_pct(self, _material_id: int) -> Decimal:
        return Decimal("0")


class _FakeReceiptService:
    """notify_warehouse 与订单下推生成的采购入库草稿载荷拦截点。"""

    captured: List[Any] = []

    async def create_purchase_receipt(self, *, tenant_id, receipt_data, created_by, **_kwargs):
        _FakeReceiptService.captured.append(receipt_data)
        return SimpleNamespace(id=900, receipt_code="PR-900")


def _push_to_notice_patches(stack: ExitStack, svc: PurchaseService, items, order) -> AsyncMock:
    create_mock = AsyncMock(return_value=SimpleNamespace(id=77, notice_code="RN-77"))
    stack.enter_context(patch.object(PurchaseOrder, "get_or_none", AsyncMock(return_value=order)))
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query(items)))
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service.sync_purchase_order_receipt_quantities", AsyncMock())
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service.noticed_qty_by_po_item_ids", AsyncMock(return_value={}))
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.purchase_service.assert_purchase_order_capability", lambda *a, **k: None)
    )
    stack.enter_context(patch.object(svc, "get_purchase_order_by_id", AsyncMock(return_value=order)))
    stack.enter_context(patch.object(svc, "_load_material_fallback_for_po_items", AsyncMock(return_value={})))
    stack.enter_context(patch.object(svc, "_resolve_po_push_line_warehouse", AsyncMock(return_value=(9, "原料仓"))))
    stack.enter_context(patch.object(ReceiptNoticeService, "create_receipt_notice", create_mock))
    return create_mock


@pytest.mark.asyncio
async def test_order_to_receipt_notice_carries_line_tax_display_price_and_header_currency():
    svc = PurchaseService()
    order = _po_order_for_notice()
    items = [
        _po_line_for_notice(61),
        _po_line_for_notice(
            62, line_no=None, material_id=102, material_code="M-102", material_name="螺栓", display_unit_price=None
        ),
    ]

    with ExitStack() as stack:
        create_mock = _push_to_notice_patches(stack, svc, items, order)
        await svc.push_to_receipt_notice(1, 501, 7)

    notice_data = create_mock.await_args.kwargs["notice_data"]
    # 表头：币种、汇率与订单同口径；订单表头附件随单带走
    assert notice_data.currency == "USD"
    assert notice_data.exchange_rate == 7.1
    assert notice_data.attachments == [_PO_HEADER_ATTACHMENT_CARRIED]
    assert notice_data.planned_receipt_date == date(2026, 12, 20)
    assert (notice_data.warehouse_id, notice_data.warehouse_name) == (9, "原料仓")
    first, second = notice_data.items
    # 行号：来源行有行号沿用，没有按顺序
    assert (first.line_no, second.line_no) == (3, 2)
    # 行单价固定未税口径；含税录入价随行承接；税率取订单行
    assert (first.unit_price, first.display_unit_price, first.tax_rate) == (100.0, 113.0, 9.0)
    assert first.total_amount == Decimal("10000")
    assert second.display_unit_price is None
    assert first.inspection_required is False
    assert first.quality_requirements == "表面无划伤"
    assert first.attachments == [_PO_LINE_ATTACHMENT_CARRIED]
    assert first.notes == "分批到货"
    assert (first.aux_quantity, first.aux_unit, first.unit_conversion_rate) == (1.0, "件", 100.0)
    assert (first.material_model, first.partner_material_code, first.partner_material_name) == (
        "A1",
        "SUP-101",
        "供应商品名",
    )
    assert (first.warehouse_id, first.warehouse_name) == (9, "原料仓")
    assert first.purchase_order_item_id == 61


@pytest.mark.asyncio
async def test_order_to_receipt_notice_skips_display_price_for_exclusive_order():
    # 未税订单：行单价就是录入价，不把订单行的 display_unit_price 当成含税录入价带下去
    svc = PurchaseService()
    order = _po_order_for_notice(price_type="tax_exclusive")
    items = [_po_line_for_notice(61)]

    with ExitStack() as stack:
        create_mock = _push_to_notice_patches(stack, svc, items, order)
        await svc.push_to_receipt_notice(1, 501, 7)

    first = create_mock.await_args.kwargs["notice_data"].items[0]
    assert (first.unit_price, first.display_unit_price) == (100.0, None)


def _push_lines_to_notice_patches(stack: ExitStack, svc: PurchaseService, items, orders) -> AsyncMock:
    create_mock = AsyncMock(return_value=SimpleNamespace(id=78, notice_code="RN-78"))
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query(items)))
    stack.enter_context(patch.object(PurchaseOrder, "filter", lambda **kw: _query(orders)))
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service.sync_purchase_order_receipt_quantities_batch", AsyncMock())
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service.noticed_qty_by_po_item_ids", AsyncMock(return_value={}))
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.purchase_service.assert_purchase_order_capability", lambda *a, **k: None)
    )
    stack.enter_context(patch.object(svc, "_load_material_fallback_for_po_items", AsyncMock(return_value={})))
    stack.enter_context(patch.object(svc, "_resolve_po_push_line_warehouse", AsyncMock(return_value=(9, "原料仓"))))
    stack.enter_context(patch.object(ReceiptNoticeService, "create_receipt_notice", create_mock))
    return create_mock


@pytest.mark.asyncio
async def test_order_lines_to_receipt_notice_rejects_mixed_currency():
    svc = PurchaseService()
    orders = [_po_order_for_notice(501), _po_order_for_notice(502, currency="CNY", exchange_rate=Decimal("1"))]
    items = [_po_line_for_notice(61, 501), _po_line_for_notice(62, 502)]

    with ExitStack() as stack:
        _push_lines_to_notice_patches(stack, svc, items, orders)
        with pytest.raises(BusinessLogicError) as excinfo:
            await svc.create_receipt_notices_from_po_items(1, [61, 62], 7)

    assert "币种或汇率不一致" in str(excinfo.value)


@pytest.mark.asyncio
async def test_order_lines_to_receipt_notice_reads_display_price_per_source_order():
    # 同供应商两张订单合并成一张通知单：含税录入价按各自订单的价类决定是否承接
    svc = PurchaseService()
    orders = [_po_order_for_notice(501), _po_order_for_notice(502, price_type="tax_exclusive")]
    items = [_po_line_for_notice(61, 501), _po_line_for_notice(62, 502, line_no=None)]

    with ExitStack() as stack:
        create_mock = _push_lines_to_notice_patches(stack, svc, items, orders)
        await svc.create_receipt_notices_from_po_items(1, [61, 62], 7)

    notice_data = create_mock.await_args.kwargs["notice_data"]
    assert notice_data.currency == "USD"
    first, second = notice_data.items
    assert (first.line_no, second.line_no) == (3, 2)
    assert (first.display_unit_price, second.display_unit_price) == (113.0, None)


def _notice_create_patches(stack: ExitStack, svc: ReceiptNoticeService, po_items):
    header_writes: List[Dict[str, Any]] = []
    item_writes: List[Dict[str, Any]] = []

    async def capture_header_create(**kwargs: Any):
        header_writes.append(kwargs)
        return SimpleNamespace(
            id=77,
            supplier_id=5,
            warehouse_id=9,
            warehouse_name="原料仓",
            purchase_order_id=501,
            planned_receipt_date=kwargs.get("planned_receipt_date"),
        )

    async def capture_item_create(**kwargs: Any):
        item_writes.append(kwargs)
        return SimpleNamespace(id=len(item_writes))

    saved = _notice_header()
    stack.enter_context(patch("apps.kuaizhizao.services.receipt_notice_service.in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(svc, "generate_code", AsyncMock(return_value="RN-77")))
    stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "张三"})))
    stack.enter_context(patch.object(ReceiptNotice, "create", capture_header_create))
    stack.enter_context(patch.object(ReceiptNoticeItem, "create", capture_item_create))
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query(po_items)))
    stack.enter_context(
        patch("apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots", _passthrough_lines)
    )
    stack.enter_context(patch.object(ReceiptNotice, "get", AsyncMock(return_value=saved)))
    stack.enter_context(patch.object(ReceiptNotice, "filter", lambda **kw: _query([saved])))
    stack.enter_context(
        patch("apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit", AsyncMock())
    )
    stack.enter_context(patch.object(PurchaseService, "try_auto_notify_warehouse_and_confirm_receipt", AsyncMock()))
    stack.enter_context(patch.object(ReceiptNotice, "get_or_none", AsyncMock(return_value=saved)))
    return header_writes, item_writes


_NOTICE_CREATE_BASE = dict(
    purchase_order_id=501,
    purchase_order_code="PO-501",
    supplier_id=5,
    supplier_name="甲供应商",
    warehouse_id=9,
    warehouse_name="原料仓",
)


def _notice_item_create(**overrides: Any) -> ReceiptNoticeItemCreate:
    base = dict(material_id=101, material_code="M-101", material_name="钢板", material_unit="千克", unit_price=100)
    base.update(overrides)
    return ReceiptNoticeItemCreate(**base)


@pytest.mark.asyncio
async def test_receipt_notice_create_inherits_header_currency_and_line_fields():
    svc = ReceiptNoticeService()
    source_order = _po_order_for_notice()
    po_items = [_po_line_for_notice(61), _po_line_for_notice(62, tax_rate=Decimal("13"))]
    data = ReceiptNoticeCreate(
        **_NOTICE_CREATE_BASE,
        items=[
            # 第一行：只给数量与未税单价，其余承接订单行与表头
            _notice_item_create(notice_quantity=10, display_unit_price=113, purchase_order_item_id=61),
            # 第二行：显式传税率 0%，不被订单行税率覆盖
            _notice_item_create(notice_quantity=5, tax_rate=0, purchase_order_item_id=62),
            # 第三行：未关联订单行、未指定仓库 → 仓库取表头，税率留空
            _notice_item_create(
                material_id=102, material_code="M-102", material_name="螺栓", material_unit="个", notice_quantity=2
            ),
        ],
    )

    with ExitStack() as stack:
        header_writes, item_writes = _notice_create_patches(stack, svc, po_items)
        await svc._create_receipt_notice_body(tenant_id=1, notice_data=data, created_by=7, source_order=source_order)

    header = header_writes[0]
    assert header["notice_date"] == to_site_date(resolve_business_datetime())
    assert header["currency"] == "USD"
    assert header["exchange_rate"] == Decimal("7.1")
    assert [row["line_no"] for row in item_writes] == [1, 2, 3]
    first, second, third = item_writes
    assert first["tax_rate"] == 9.0
    assert first["display_unit_price"] == 113.0
    assert first["inspection_required"] is False
    assert first["quality_requirements"] == "表面无划伤"
    assert first["attachments"] == [_PO_LINE_ATTACHMENT_CARRIED]
    assert (first["warehouse_id"], first["warehouse_name"]) == (9, "原料仓")
    assert first["required_date"] == date(2026, 12, 18)
    assert second["tax_rate"] == 0.0
    assert second["display_unit_price"] is None
    assert (third["warehouse_id"], third["warehouse_name"]) == (9, "原料仓")
    assert third["tax_rate"] is None
    assert third["inspection_required"] is None
    # 没关联订单行、表头也没填计划收货日期：行到货日留空
    assert third["required_date"] is None


@pytest.mark.asyncio
async def test_receipt_notice_create_line_required_date_prefers_line_then_order_line_then_header():
    svc = ReceiptNoticeService()
    source_order = _po_order_for_notice()
    po_items = [_po_line_for_notice(61), _po_line_for_notice(62)]
    data = ReceiptNoticeCreate(
        **_NOTICE_CREATE_BASE,
        planned_receipt_date=date(2026, 12, 20),
        items=[
            # 关联订单行、没传：行到货日取订单行的（订单行与表头计划收货日不同，行上才是真源）
            _notice_item_create(notice_quantity=10, purchase_order_item_id=61),
            # 关联订单行、显式传了：以传的为准
            _notice_item_create(notice_quantity=5, purchase_order_item_id=62, required_date=date(2026, 12, 19)),
            # 没关联订单行：取表头计划收货日期（单据级默认值）
            _notice_item_create(
                material_id=102, material_code="M-102", material_name="螺栓", material_unit="个", notice_quantity=2
            ),
        ],
    )

    with ExitStack() as stack:
        _, item_writes = _notice_create_patches(stack, svc, po_items)
        await svc._create_receipt_notice_body(tenant_id=1, notice_data=data, created_by=7, source_order=source_order)

    assert [row["required_date"] for row in item_writes] == [
        date(2026, 12, 18),
        date(2026, 12, 19),
        date(2026, 12, 20),
    ]


@pytest.mark.asyncio
async def test_receipt_notice_create_keeps_payload_currency_and_line_attachments():
    svc = ReceiptNoticeService()
    source_order = _po_order_for_notice()
    notice_line_attachment = {"uid": "file-rn-1", "name": "通知行附件.pdf", "url": "/files/rn.pdf"}
    data = ReceiptNoticeCreate(
        **_NOTICE_CREATE_BASE,
        currency="CNY",
        exchange_rate=1,
        items=[
            _notice_item_create(notice_quantity=10, purchase_order_item_id=61, attachments=[dict(notice_line_attachment)])
        ],
    )

    with ExitStack() as stack:
        header_writes, item_writes = _notice_create_patches(stack, svc, [_po_line_for_notice(61)])
        await svc._create_receipt_notice_body(tenant_id=1, notice_data=data, created_by=7, source_order=source_order)

    assert (header_writes[0]["currency"], header_writes[0]["exchange_rate"]) == ("CNY", 1)
    assert item_writes[0]["attachments"] == [dict(notice_line_attachment, status="done")]


def _notify_patches(stack: ExitStack, svc: ReceiptNoticeService, notice, lines, po_items) -> _Q:
    notice_q = _query([notice])
    _FakeReceiptService.captured = []
    stack.enter_context(patch.object(ReceiptNotice, "get_or_none", AsyncMock(return_value=notice)))
    stack.enter_context(patch.object(ReceiptNoticeItem, "filter", lambda **kw: _query(lines)))
    stack.enter_context(patch.object(ReceiptNotice, "filter", lambda **kw: notice_q))
    stack.enter_context(patch.object(ReceiptNotice, "get", AsyncMock(return_value=notice)))
    stack.enter_context(
        patch("apps.kuaizhizao.services.receipt_notice_service.assert_receipt_notice_capability", lambda *a, **k: None)
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.receipt_notice_service._first_storage_location_for_warehouse",
            AsyncMock(return_value=(None, None)),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service.occupied_purchase_receipt_qty_by_notice_item_ids",
            AsyncMock(return_value={}),
        )
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", AsyncMock(return_value="原料仓"))
    )
    stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query(po_items)))
    stack.enter_context(patch("apps.kuaizhizao.utils.over_qty_tolerance.OverQtyToleranceResolver", _FakeToleranceResolver))
    stack.enter_context(patch("apps.kuaizhizao.services.warehouse_service.PurchaseReceiptService", _FakeReceiptService))
    stack.enter_context(patch.object(svc, "get_user_info", AsyncMock(return_value={"name": "张三"})))
    stack.enter_context(patch.object(svc, "_enrich_notice_response", AsyncMock(return_value="resp")))
    return notice_q


@pytest.mark.asyncio
async def test_notify_warehouse_reads_price_tax_and_warehouse_from_notice_lines():
    svc = ReceiptNoticeService()
    # 表头没有仓库：入库单表头仓库取通知首行仓库，不再取「首个启用仓库」
    notice = _notice_header(warehouse_id=None, warehouse_name=None, department_id=3, department_name="采购部")
    lines = [
        _notice_line(1, line_no=4, inspection_required=False, quality_requirements="表面无划伤"),
        # 通知行单价为 0、行仓库名称为空：订单行有价也不回查，仓库名称按行仓库 id 解析
        _notice_line(2, unit_price=Decimal("0"), display_unit_price=None, tax_rate=Decimal("0"), warehouse_name=None),
    ]
    # 订单行的单价 / 税率与通知行不同：只用来做数量容差校验
    po_items = [_po_line_for_notice(61), _po_line_for_notice(62, unit_price=Decimal("55"), tax_rate=Decimal("13"))]

    with ExitStack() as stack:
        notice_q = _notify_patches(stack, svc, notice, lines, po_items)
        await svc.notify_warehouse(1, 77, 7)

    receipt = _FakeReceiptService.captured[0]
    assert receipt.currency == "USD"
    # 汇率、部门随通知单；表头仓库取首行仓库
    assert receipt.exchange_rate == Decimal("7.1")
    assert (receipt.department_id, receipt.department_name) == (3, "采购部")
    assert (receipt.warehouse_id, receipt.warehouse_name) == (9, "原料仓")
    first, second = receipt.items
    assert (first.line_no, second.line_no) == (4, 2)
    assert (first.unit_price, first.display_unit_price, first.tax_rate) == (100.0, 113.0, 9.0)
    assert (second.unit_price, second.display_unit_price, second.tax_rate) == (0.0, None, 0.0)
    assert (second.warehouse_id, second.warehouse_name) == (9, "原料仓")
    assert (first.inspection_required, first.quality_requirements) == (False, "表面无划伤")
    assert first.notes == "通知行备注"
    assert first.attachments == [_PO_LINE_ATTACHMENT_CARRIED]
    assert (first.material_model, first.partner_material_code, first.partner_material_name) == (
        "A1",
        "SUP-101",
        "供应商品名",
    )
    assert (first.aux_quantity, first.aux_unit, first.unit_conversion_rate) == (1, "件", 100)
    assert notice_q.updates[0]["status"] == "已通知"


@pytest.mark.asyncio
async def test_notify_warehouse_rejects_line_without_warehouse_or_tax_rate():
    cases = [
        (_notice_line(2, warehouse_id=None, warehouse_name=None), "未指定入库仓库"),
        (_notice_line(2, tax_rate=None), "行税率为空"),
    ]
    for bad_line, keyword in cases:
        svc = ReceiptNoticeService()
        lines = [_notice_line(1), bad_line]
        with ExitStack() as stack:
            _notify_patches(stack, svc, _notice_header(), lines, [_po_line_for_notice(61), _po_line_for_notice(62)])
            with pytest.raises((BusinessLogicError, ValidationError)) as excinfo:
                await svc.notify_warehouse(1, 77, 7)
        assert keyword in str(excinfo.value)
    assert _FakeReceiptService.captured == []


def _patch_notice_line_query(line_q: _Q):
    """把明细表 filter 替换成 line_q，并记录表头条件（tenant_id / notice_id）。"""

    def _record_filter(**kwargs: Any):
        line_q.filters.append(((), kwargs))
        return line_q

    return patch.object(ReceiptNoticeItem, "filter", _record_filter)


@pytest.mark.asyncio
async def test_header_warehouse_change_moves_following_lines_only():
    # 表头仓库是单据默认仓：跟随旧表头仓的行与未指定仓的行一起改到新仓
    line_q = _query([])
    with _patch_notice_line_query(line_q):
        await ReceiptNoticeService._sync_line_warehouses_to_header(
            1, notice_id=77, old_header_wh_id=9, dump={"warehouse_id": 12, "warehouse_name": "成品仓"}
        )
    (_, header_filters), (scope_args, _) = line_q.filters
    assert header_filters == {"tenant_id": 1, "notice_id": 77}
    (scope,) = scope_args
    assert scope.join_type == "OR"
    assert [child.filters for child in scope.children] == [{"warehouse_id": 9}, {"warehouse_id": None}]
    assert line_q.updates == [{"warehouse_id": 12, "warehouse_name": "成品仓"}]

    # 没改表头仓库、或改回同一个仓库：不动行
    for dump in ({"notes": "只改备注"}, {"warehouse_id": 9, "warehouse_name": "原料仓"}):
        line_q = _query([])
        with _patch_notice_line_query(line_q):
            await ReceiptNoticeService._sync_line_warehouses_to_header(1, notice_id=77, old_header_wh_id=9, dump=dump)
        assert line_q.filters == []
        assert line_q.updates == []

    # 旧表头没有仓库：只补未指定仓的行；请求没带仓库名称时按仓库 id 解析
    line_q = _query([])
    with _patch_notice_line_query(line_q), patch(
        "apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id",
        AsyncMock(return_value="成品仓"),
    ):
        await ReceiptNoticeService._sync_line_warehouses_to_header(
            1, notice_id=77, old_header_wh_id=None, dump={"warehouse_id": 12}
        )
    assert line_q.filters[1] == ((), {"warehouse_id": None})
    assert line_q.updates == [{"warehouse_id": 12, "warehouse_name": "成品仓"}]


# ---------------------------------------------------------------------------
# 采购入库单：汇率与行号落库；是否检验 / 质量要求承接通知行、其次订单行；
# 行税率只认入库行；行仓库落库前按过账口径补齐
# ---------------------------------------------------------------------------


def test_receipt_line_tax_rate_reads_line_only():
    receipt = SimpleNamespace(tax_rate=Decimal("13"))
    poi_by_id = {61: SimpleNamespace(tax_rate=Decimal("13"))}
    # 显式 0% 有效，不被订单行 / 入库单头的 13% 覆盖
    assert resolve_receipt_line_tax_rate_percent(
        receipt=receipt,
        purchase_order_item_id=61,
        poi_by_id=poi_by_id,
        receipt_line=SimpleNamespace(tax_rate=Decimal("0")),
    ) == Decimal("0")
    # 行上没有税率不再回查订单行或入库单头
    with pytest.raises(ValueError):
        resolve_receipt_line_tax_rate_percent(
            receipt=receipt,
            purchase_order_item_id=61,
            poi_by_id=poi_by_id,
            receipt_line=SimpleNamespace(tax_rate=None),
        )


@pytest.mark.asyncio
async def test_receipt_line_requirements_fall_back_to_notice_then_order_line():
    items = [
        SimpleNamespace(
            receipt_notice_item_id=None,
            purchase_order_item_id=61,
            inspection_required=True,
            quality_requirements="入库行自填",
        ),
        SimpleNamespace(
            receipt_notice_item_id=1, purchase_order_item_id=61, inspection_required=None, quality_requirements=None
        ),
        SimpleNamespace(
            receipt_notice_item_id=2, purchase_order_item_id=62, inspection_required=None, quality_requirements=""
        ),
        SimpleNamespace(
            receipt_notice_item_id=None, purchase_order_item_id=None, inspection_required=None, quality_requirements=None
        ),
    ]
    notice_lines = [
        _notice_line(1, inspection_required=False, quality_requirements="通知行质量要求"),
        # 通知行没带是否检验 / 质量要求：退到订单行
        _notice_line(2, inspection_required=None, quality_requirements=None),
    ]
    poi_by_id = {
        61: _po_line_for_notice(61),
        62: _po_line_for_notice(62, inspection_required=True, quality_requirements="订单行质量要求"),
    }
    with patch.object(ReceiptNoticeItem, "filter", lambda **kw: _query(notice_lines)):
        resolved = await _resolve_purchase_receipt_line_requirements(1, items, poi_by_id)

    assert resolved == [
        {"inspection_required": True, "quality_requirements": "入库行自填"},
        {"inspection_required": False, "quality_requirements": "通知行质量要求"},
        {"inspection_required": True, "quality_requirements": "订单行质量要求"},
        {"inspection_required": None, "quality_requirements": None},
    ]


@pytest.mark.asyncio
async def test_receipt_line_warehouse_filled_from_header_before_persist():
    resolve_name = AsyncMock(return_value="原料仓")
    # 行已指定仓库：不动
    line = {"warehouse_id": 12, "warehouse_name": "线边仓", "location_id": None}
    with patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", resolve_name):
        await _fill_purchase_receipt_line_warehouse(1, line, 9)
    assert line == {"warehouse_id": 12, "warehouse_name": "线边仓", "location_id": None}

    # 行没指定仓库：取表头入库仓库并补名称
    line = {"warehouse_id": None, "warehouse_name": None, "location_id": None}
    with patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", resolve_name):
        await _fill_purchase_receipt_line_warehouse(1, line, 9)
    assert (line["warehouse_id"], line["warehouse_name"]) == (9, "原料仓")

    # 表头也没有仓库（服务采购）：保持为空
    line = {"warehouse_id": None, "warehouse_name": None, "location_id": None}
    await _fill_purchase_receipt_line_warehouse(1, line, None)
    assert line["warehouse_id"] is None


@pytest.mark.asyncio
async def test_order_push_to_receipt_carries_exchange_rate_buyer_and_line_requirements():
    svc = PurchaseService()
    order = _po_order_for_notice()
    items = [
        _po_line_for_notice(61),
        _po_line_for_notice(
            62, line_no=None, material_id=102, material_code="M-102", material_name="螺栓", display_unit_price=None
        ),
    ]
    _FakeReceiptService.captured = []

    with ExitStack() as stack:
        stack.enter_context(patch.object(svc, "get_purchase_order_by_id", AsyncMock(return_value=order)))
        stack.enter_context(patch.object(PurchaseOrderItem, "filter", lambda **kw: _query(items)))
        stack.enter_context(
            patch("apps.kuaizhizao.services.warehouse_service.sync_purchase_order_receipt_quantities", AsyncMock())
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.warehouse_service.occupied_purchase_receipt_qty_by_po_item_ids",
                AsyncMock(return_value={}),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_service.assert_purchase_order_capability", lambda *a, **k: None)
        )
        stack.enter_context(
            patch.object(
                svc,
                "_resolve_po_item_receipt_snapshot",
                AsyncMock(return_value={"material_code": "M-101", "material_name": "钢板", "material_unit": "千克"}),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", AsyncMock(return_value="原料仓"))
        )
        stack.enter_context(
            patch.object(Warehouse, "filter", lambda **kw: _query([SimpleNamespace(id=9, name="原料仓", code="WH-9")]))
        )
        # 整单指定的入库仓库按订单表头入库仓库这一层校验存在并取名称
        stack.enter_context(
            patch.object(
                Warehouse,
                "get_or_none",
                AsyncMock(return_value=SimpleNamespace(id=9, name="原料仓", code="WH-9", is_active=True)),
            )
        )
        stack.enter_context(patch("apps.kuaizhizao.services.warehouse_service.PurchaseReceiptService", _FakeReceiptService))
        await svc.push_to_receipt(1, 501, 7, warehouse_id=9)

    receipt = _FakeReceiptService.captured[0]
    # 表头：汇率与币种取订单；采购员沿用订单采购员
    assert (receipt.currency, receipt.exchange_rate) == ("USD", Decimal("7.1"))
    assert (receipt.buyer_id, receipt.buyer_name) == (8, "李四")
    first, second = receipt.items
    assert (first.line_no, second.line_no) == (3, 2)
    assert (first.unit_price, first.display_unit_price, first.tax_rate) == (100.0, 113.0, 9.0)
    assert second.display_unit_price is None
    assert first.inspection_required is False
    assert first.quality_requirements == "表面无划伤"
    assert (first.material_model, first.partner_material_code, first.partner_material_name) == (
        "A1",
        "SUP-101",
        "供应商品名",
    )


@pytest.mark.asyncio
async def test_order_push_to_receipt_skips_display_price_for_exclusive_order():
    svc = PurchaseService()
    order = _po_order_for_notice(price_type="tax_exclusive")
    _FakeReceiptService.captured = []

    with ExitStack() as stack:
        stack.enter_context(patch.object(svc, "get_purchase_order_by_id", AsyncMock(return_value=order)))
        stack.enter_context(
            patch.object(PurchaseOrderItem, "filter", lambda **kw: _query([_po_line_for_notice(61)]))
        )
        stack.enter_context(
            patch("apps.kuaizhizao.services.warehouse_service.sync_purchase_order_receipt_quantities", AsyncMock())
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.warehouse_service.occupied_purchase_receipt_qty_by_po_item_ids",
                AsyncMock(return_value={}),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.services.purchase_service.assert_purchase_order_capability", lambda *a, **k: None)
        )
        stack.enter_context(
            patch.object(
                svc,
                "_resolve_po_item_receipt_snapshot",
                AsyncMock(return_value={"material_code": "M-101", "material_name": "钢板", "material_unit": "千克"}),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", AsyncMock(return_value="原料仓"))
        )
        stack.enter_context(
            patch.object(Warehouse, "filter", lambda **kw: _query([SimpleNamespace(id=9, name="原料仓", code="WH-9")]))
        )
        # 整单指定的入库仓库按订单表头入库仓库这一层校验存在并取名称
        stack.enter_context(
            patch.object(
                Warehouse,
                "get_or_none",
                AsyncMock(return_value=SimpleNamespace(id=9, name="原料仓", code="WH-9", is_active=True)),
            )
        )
        stack.enter_context(patch("apps.kuaizhizao.services.warehouse_service.PurchaseReceiptService", _FakeReceiptService))
        await svc.push_to_receipt(1, 501, 7, warehouse_id=9)

    first = _FakeReceiptService.captured[0].items[0]
    assert (first.unit_price, first.display_unit_price) == (100.0, None)


def _notice_lines_to_receipt_patches(
    stack: ExitStack, svc: PurchaseReceiptService, lines, notices, source_pos
) -> AsyncMock:
    relation_service = SimpleNamespace(create_relation=AsyncMock())
    stack.enter_context(patch.object(ReceiptNoticeItem, "filter", lambda **kw: _query(lines)))
    stack.enter_context(patch.object(ReceiptNotice, "filter", lambda **kw: _query(notices)))
    stack.enter_context(patch.object(PurchaseOrder, "filter", lambda **kw: _query(source_pos)))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.warehouse_service.occupied_purchase_receipt_qty_by_notice_item_ids",
            AsyncMock(return_value={}),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.receipt_notice.assert_receipt_notice_capability",
            lambda *a, **k: None,
        )
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service._default_location_if_required", AsyncMock(return_value=(None, None)))
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", AsyncMock(return_value="原料仓"))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService",
            lambda: relation_service,
        )
    )
    create_mock = AsyncMock(return_value=SimpleNamespace(id=900, receipt_code="PR-900"))
    stack.enter_context(patch.object(PurchaseReceiptService, "create_purchase_receipt", create_mock))
    return create_mock


@pytest.mark.asyncio
async def test_notice_lines_to_receipt_read_tax_from_notice_line_and_header_currency():
    svc = PurchaseReceiptService()
    notice = _notice_header(department_id=3, department_name="采购部")
    lines = [
        _notice_line(1, line_no=4, inspection_required=False, quality_requirements="表面无划伤"),
        # 通知行税率 0%：入库行税率只认通知行，不再回查订单行
        _notice_line(2, line_no=None, tax_rate=Decimal("0"), display_unit_price=None),
    ]

    with ExitStack() as stack:
        create_mock = _notice_lines_to_receipt_patches(
            stack, svc, lines, [notice], [_po_order_for_notice()]
        )
        await svc.create_purchase_receipts_from_notice_items(1, [1, 2], 7)

    receipt_data = create_mock.await_args.kwargs["receipt_data"]
    # 表头：币种、汇率、部门取通知单；采购员在订单上，沿用来源订单
    assert (receipt_data.currency, receipt_data.exchange_rate) == ("USD", Decimal("7.1"))
    assert (receipt_data.department_id, receipt_data.department_name) == (3, "采购部")
    assert (receipt_data.buyer_id, receipt_data.buyer_name) == (8, "李四")
    first, second = receipt_data.items
    assert (first.line_no, second.line_no) == (4, 2)
    assert (first.tax_rate, second.tax_rate) == (9.0, 0.0)
    assert (first.display_unit_price, second.display_unit_price) == (113.0, None)
    assert (first.inspection_required, first.quality_requirements) == (False, "表面无划伤")
    assert (first.aux_quantity, first.aux_unit, first.unit_conversion_rate) == (1, "件", 100)


@pytest.mark.asyncio
async def test_notice_lines_to_receipt_rejects_missing_line_tax_rate():
    svc = PurchaseReceiptService()
    lines = [_notice_line(1, tax_rate=None)]

    with ExitStack() as stack:
        create_mock = _notice_lines_to_receipt_patches(
            stack, svc, lines, [_notice_header()], [_po_order_for_notice()]
        )
        with pytest.raises(ValidationError) as excinfo:
            await svc.create_purchase_receipts_from_notice_items(1, [1], 7)

    assert "行税率为空" in str(excinfo.value)
    create_mock.assert_not_awaited()


@pytest.mark.asyncio
async def test_notice_lines_to_receipt_rejects_mixed_currency():
    svc = PurchaseReceiptService()
    notices = [_notice_header(), _notice_header(id=78, currency="CNY", exchange_rate=Decimal("1"))]
    lines = [_notice_line(1, notice_id=77), _notice_line(2, notice_id=78)]

    with ExitStack() as stack:
        create_mock = _notice_lines_to_receipt_patches(
            stack, svc, lines, notices, [_po_order_for_notice()]
        )
        with pytest.raises(BusinessLogicError) as excinfo:
            await svc.create_purchase_receipts_from_notice_items(1, [1, 2], 7)

    assert "币种或汇率不一致" in str(excinfo.value)
    create_mock.assert_not_awaited()
