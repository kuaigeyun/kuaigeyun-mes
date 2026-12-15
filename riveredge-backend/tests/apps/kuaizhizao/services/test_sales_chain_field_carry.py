"""销售链字段随单携带（内存桩，不依赖数据库）。

批次 1 流转修复的回归：订单评审→销售订单带行税率/行交期/行号/附件；发货通知建单把价格类型落到头上、
把税率落到行上；报价/合同→销售订单带汇率、行号与附件；变更单生效不再把新增行税率写死 0、
改行税率回写订单行、行号续编；销售退货确认按行退货仓过账，不再读表头仓。

批次 1 建议项：评审单价格口径（价类/币种/汇率）与行双计量、往来料号随单带到销售订单；
变更单副数量变化单独成一类并在生效时回写订单行；销售退货行单价与赠品标记建单时落行，
确认只按行上值重算，不再回查出库行/订单行；发货通知手工建单的行继承订单行的赠品标记；
变更单新增行没带单位 / 编码时取物料主数据。
"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.constants.order_change import OrderChangeApplyStatus, OrderChangeLineType
from apps.kuaizhizao.models.quotation import Quotation
from apps.kuaizhizao.models.quotation_item import QuotationItem
from apps.kuaizhizao.models.sales_contract import SalesContract
from apps.kuaizhizao.models.sales_order import SalesOrder
from apps.kuaizhizao.models.sales_order_change_order import SalesOrderChangeOrder
from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
from apps.kuaizhizao.models.sales_review import SalesReview
from apps.kuaizhizao.models.sales_review_item import SalesReviewItem
from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem
from apps.kuaizhizao.schemas.shipment_notice import ShipmentNoticeCreate, ShipmentNoticeItemCreate
from apps.kuaizhizao.services.quotation_service import QuotationService
from apps.kuaizhizao.services.sales_contract_service import SalesContractService
from apps.kuaizhizao.services.sales_order_change_service import SalesOrderChangeService
from apps.kuaizhizao.services.sales_order_service import SalesOrderService
from apps.kuaizhizao.services.sales_review_service import SalesReviewService
from apps.kuaizhizao.services.shipment_notice_service import ShipmentNoticeService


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
    """最小的 filter() 替身：自身可 await，all/count/update/values_list/order_by 都返回给定行。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self._rows = list(rows or [])

    def __await__(self):
        return _Await(list(self._rows)).__await__()

    def filter(self, *a, **k):
        return self

    def all(self):
        return _Await(list(self._rows))

    def count(self):
        return _Await(len(self._rows))

    def update(self, **kwargs):
        return _Await(None)

    def values_list(self, *fields, flat=False):
        field = fields[0]
        return _Await([r[field] if isinstance(r, dict) else getattr(r, field) for r in self._rows])

    def values(self, *fields):
        out = []
        for r in self._rows:
            if isinstance(r, dict):
                out.append({f: r.get(f) for f in fields} if fields else dict(r))
            else:
                out.append({f: getattr(r, f, None) for f in fields} if fields else vars(r))
        return _Await(out)

    def order_by(self, *a, **k):
        return self

    def limit(self, *a, **k):
        return self

    def delete(self):
        return _Await(None)


def _query(rows: Optional[List[Any]] = None) -> _Q:
    return _Q(rows)


class _CaptureUpdate(_Q):
    """filter() 替身，同时记下 update() 收到的字段（断言表头派生列用）。"""

    def __init__(self, rows: Optional[List[Any]] = None, header_values: Optional[Dict[str, Any]] = None):
        super().__init__(rows)
        self.updates: List[dict] = []
        self._header_values = dict(header_values or {})

    def update(self, **kwargs):
        self.updates.append(kwargs)
        return _Await(None)

    def values_list(self, *fields, flat=False):
        return _Await([self._header_values.get(fields[0])])


def _has_live_sales_order_link_stub(*args, **kwargs):
    return False


# ---------------------------------------------------------------- 订单评审 → 销售订单

def _review_row() -> SimpleNamespace:
    return SimpleNamespace(
        id=7,
        review_code="PS001",
        status="passed",
        sales_order_id=None,
        delivery_date=date(2026, 12, 20),
        customer_id=1,
        customer_name="甲客户",
        customer_contact=None,
        customer_phone=None,
        total_quantity=Decimal("1"),
        salesman_id=5,
        salesman_name="销售员",
        delivery_location="上海",
        transport_method="汽运",
        payment_cycle=None,
        settlement_method="月结30",
        remarks=None,
        attachments=[{"name": "评审附件.pdf"}],
        project_name="项目甲",
        # 评审紧急程度存 low / normal / high（早期另有 urgent）；下推订单时按档带到订单优先级
        urgency="urgent",
        quotation_id=None,
        # 价格口径读评审单表头（评审由报价带入或建单时填写），下推订单不再写死
        price_type="tax_exclusive",
        currency_code="USD",
        exchange_rate=Decimal("7.1000"),
    )


def _review_items() -> List[SimpleNamespace]:
    return [
        SimpleNamespace(
            id=101,
            line_no=1,
            material_id=10,
            material_code="M10",
            material_name="物料十",
            material_spec=None,
            material_model="X10",
            partner_material_code="C-10",
            partner_material_name="客户料名",
            material_unit="件",
            quantity=Decimal("2"),
            unit_price=Decimal("100"),
            tax_rate=Decimal("13"),
            amount=Decimal("200"),
            delivery_date=date(2026, 12, 15),
            tech_requirements=None,
            notes="行备注",
            attachments=[{"name": "评审行附件.pdf"}],
            aux_quantity=Decimal("20"),
            aux_unit="箱",
            unit_conversion_rate=Decimal("10"),
        )
    ]


def _build_order_from_review(items: List[SimpleNamespace], row: Optional[SimpleNamespace] = None):
    preview = SimpleNamespace(can_push=True, blocking_reason=None)

    with patch.object(
        SalesReviewService, "preview_push_to_sales_order", new=AsyncMock(return_value=preview)
    ), patch.object(
        SalesReview, "get", new=AsyncMock(return_value=row or _review_row())
    ), patch.object(
        SalesReviewItem, "filter", return_value=_query(items)
    ):
        return asyncio.run(
            SalesReviewService().build_sales_order_create_from_sales_review(1, 7)
        )


def test_review_to_order_carries_line_tax_date_line_no_and_attachments():
    _row, _items, so_create = _build_order_from_review(_review_items())

    line = so_create.items[0]
    assert line.tax_rate == Decimal("13"), "税率读评审行，不再写死 0"
    assert line.delivery_date == date(2026, 12, 15), "行交期读评审行，不再退化成表头交期"
    assert line.line_no == 1
    assert so_create.delivery_date == date(2026, 12, 20)
    assert so_create.attachments == [{"name": "评审附件.pdf"}]
    # 价格口径与行双计量 / 往来料号随评审带到订单
    assert so_create.price_type == "tax_exclusive", "价类读评审单表头，不再写死含税"
    assert so_create.currency_code == "USD" and so_create.exchange_rate == Decimal("7.1000")
    assert line.aux_quantity == Decimal("20") and line.aux_unit == "箱"
    assert line.unit_conversion_rate == Decimal("10")
    assert line.material_model == "X10"
    assert line.partner_material_code == "C-10" and line.partner_material_name == "客户料名"
    assert line.attachments == [{"name": "评审行附件.pdf"}], "行附件随评审行带到订单行"
    # 项目名称 / 优先级随评审带到订单（评审的紧急程度 → 订单优先级）
    assert so_create.project_name == "项目甲"
    assert so_create.priority == "urgent"


def test_review_to_order_carries_gift_flag_ref_price_and_variant_attributes():
    """评审行的赠品标记 / 参考价 / 变体属性随行带到订单行；评审紧急程度「高」带到订单优先级「高」。"""
    items = _review_items()
    items.append(
        SimpleNamespace(
            id=102,
            line_no=2,
            material_id=11,
            material_code="M11",
            material_name="物料十一",
            material_spec=None,
            material_model=None,
            partner_material_code=None,
            partner_material_name=None,
            material_unit="件",
            quantity=Decimal("1"),
            unit_price=Decimal("0"),
            tax_rate=Decimal("13"),
            amount=Decimal("0"),
            delivery_date=None,
            tech_requirements=None,
            notes=None,
            aux_quantity=None,
            aux_unit=None,
            unit_conversion_rate=None,
            is_gift=True,
            gift_ref_unit_price=Decimal("30"),
            variant_attributes={"color": "red"},
        )
    )

    row = _review_row()
    row.urgency = "high"
    _row, _items, so_create = _build_order_from_review(items, row)

    plain, gift = so_create.items
    assert (plain.is_gift, plain.gift_ref_unit_price, plain.variant_attributes) == (False, None, None)
    assert gift.is_gift is True and gift.unit_price == Decimal("0"), "赠品行到订单仍是 0 单价，不再变收费行"
    assert gift.item_amount == Decimal("0")
    assert gift.gift_ref_unit_price == Decimal("30"), "赠品参考价随评审行带到订单行"
    assert gift.variant_attributes == {"color": "red"}, "变体属性随评审行带到订单行"
    assert so_create.priority == "high", "评审紧急程度「高」带到订单优先级「高」，不能降成正常"
    assert so_create.project_name == "项目甲"


def test_review_urgency_maps_to_order_priority_by_level():
    """评审紧急程度 low / normal / high（早期 urgent）与订单优先级四档一一对应；空值落正常。"""
    from apps.kuaizhizao.services.sales_review_service import order_priority_from_review_urgency

    assert order_priority_from_review_urgency("low") == "low"
    assert order_priority_from_review_urgency("normal") == "normal"
    assert order_priority_from_review_urgency("high") == "high"
    assert order_priority_from_review_urgency("urgent") == "urgent"
    assert order_priority_from_review_urgency(None) == "normal"
    assert order_priority_from_review_urgency("  High ") == "high"


def test_sales_order_priority_schema_accepts_four_levels_only():
    """订单优先级与工单同一套四档；档外的值与 null 直接拒绝（列非空），不静默归一；不传不落库。"""
    import pydantic

    from apps.kuaizhizao.schemas.sales_order import SalesOrderUpdate

    for value in ("low", "normal", "high", "urgent"):
        assert SalesOrderUpdate(priority=value).priority == value
    for bad in ("very_urgent", None, ""):
        with pytest.raises(pydantic.ValidationError):
            SalesOrderUpdate(priority=bad)
    assert "priority" not in SalesOrderUpdate(notes="x").model_dump(exclude_unset=True)


def test_review_gift_line_persists_zero_price_and_reference_price():
    """评审行落库：赠品行单价归零、行金额为 0，正数单价转作参考价；属性与标记写进行。"""
    created: List[dict] = []

    async def _create(**kwargs):
        created.append(kwargs)
        return SimpleNamespace(id=len(created))

    async def _no_snapshots(tenant_id, **kwargs):
        return {}

    from apps.kuaizhizao.schemas.sales_review import SalesReviewItemCreate

    with patch.object(
        SalesReview, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(customer_id=1))
    ), patch.object(
        SalesReviewItem, "filter", return_value=_query([])
    ), patch.object(
        SalesReviewItem, "create", new=_create
    ), patch.object(
        SalesReview, "filter", new=lambda *a, **k: _CaptureUpdate()
    ), patch(
        "apps.kuaizhizao.utils.document_line_material_snapshot.resolve_line_material_snapshots",
        new=_no_snapshots,
    ):
        gift = SalesReviewItemCreate(
            material_id=11, material_code="M11", material_name="物料十一", material_unit="件",
            quantity=Decimal("1"), unit_price=Decimal("30"), tax_rate=Decimal("13"),
            is_gift=True, variant_attributes={"color": "red"}, attachments=[{"name": "行附件.pdf"}],
        )
        plain = SalesReviewItemCreate(
            material_id=10, material_code="M10", material_name="物料十", material_unit="件",
            quantity=Decimal("2"), unit_price=Decimal("100"), tax_rate=Decimal("13"),
        )
        total_qty, total_amt = asyncio.run(
            SalesReviewService()._replace_items(
                1, 7, [gift, plain], created_by=1, price_type="tax_exclusive"
            )
        )

    gift_line, plain_line = created
    assert gift_line["is_gift"] is True and gift_line["unit_price"] == Decimal("0")
    assert gift_line["amount"] == Decimal("0.0000"), "赠品行金额为 0"
    assert gift_line["gift_ref_unit_price"] == Decimal("30"), "填的正数单价转作赠品参考价"
    assert gift_line["variant_attributes"] == {"color": "red"}
    assert gift_line["attachments"] == [{"name": "行附件.pdf"}], "行附件随评审行落库"
    assert (plain_line["is_gift"], plain_line["gift_ref_unit_price"], plain_line["variant_attributes"]) == (
        False, None, None,
    )
    assert plain_line["unit_price"] == Decimal("100")
    assert total_qty == Decimal("3") and total_amt == Decimal("200.0000"), "合计不含赠品行金额"


def test_review_items_persist_dual_quantity_snapshot_and_amount_by_price_type():
    """评审行落库：副数量三字段、客户料号/型号快照都写进行；行金额按表头价类
    （不含税存未税金额，含税存价税合计）。"""
    created: List[dict] = []
    review_header = _CaptureUpdate()

    async def _create(**kwargs):
        created.append(kwargs)
        return SimpleNamespace(id=len(created))

    async def _no_snapshots(tenant_id, **kwargs):
        return {}

    from apps.kuaizhizao.schemas.sales_review import SalesReviewItemCreate, SalesReviewUpdate
    from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

    with patch.object(
        SalesReview, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(customer_id=1))
    ), patch.object(
        SalesReviewItem, "filter", return_value=_query([])
    ), patch.object(
        SalesReviewItem, "create", new=_create
    ), patch.object(
        SalesReview, "filter", new=lambda *a, **k: review_header
    ), patch(
        "apps.kuaizhizao.utils.document_line_material_snapshot.resolve_line_material_snapshots",
        new=_no_snapshots,
    ):
        row = SalesReviewItemCreate(
            material_id=10, material_code="M10", material_name="物料十", material_unit="件",
            quantity=Decimal("2"), unit_price=Decimal("100"), tax_rate=Decimal("13"),
            material_model="X10", partner_material_code="C-10", partner_material_name="客户料名",
            aux_quantity=Decimal("20"), aux_unit="箱", unit_conversion_rate=Decimal("10"),
        )
        total_qty, total_amt = asyncio.run(
            SalesReviewService()._replace_items(
                1, 7, [row], created_by=1, price_type="tax_exclusive"
            )
        )

    line = created[0]
    assert line["aux_quantity"] == Decimal("20") and line["aux_unit"] == "箱"
    assert line["unit_conversion_rate"] == Decimal("10")
    assert line["material_model"] == "X10"
    assert line["partner_material_code"] == "C-10" and line["partner_material_name"] == "客户料名"
    assert total_qty == Decimal("2")
    # 不含税：金额 = 2 × 100（未税），而不是价税合计 226
    assert total_amt == stored_sales_line_amount(
        Decimal("2"), Decimal("100"), Decimal("13"), "tax_exclusive"
    ).quantize(Decimal("0.0001"))
    assert total_amt == Decimal("200.0000")
    # 表头未税金额 / 税额由评审行拆分汇总：未税 200、税额 26
    assert review_header.updates[0] == {"untaxed_amount": Decimal("200.00"), "tax_amount": Decimal("26.00")}

    # 价类字段进 schema：非法值直接拒绝，不静默归一
    import pydantic

    with pytest.raises(pydantic.ValidationError):
        SalesReviewUpdate(price_type="half_tax")


def test_sales_change_diff_tracks_aux_quantity_change():
    """变更行 diff：副数量变化单独成一类变更；原单行没启用副数量时不允许变更副数量。"""
    from apps.kuaizhizao.services.order_change.helpers import (
        diff_sales_item,
        item_has_change_content,
        optional_decimals_differ,
    )

    src = SimpleNamespace(
        material_code="M10", order_quantity=Decimal("100"), unit_price=Decimal("5"),
        delivery_date=None, delivered_quantity=Decimal("0"), aux_quantity=Decimal("1000"),
    )
    change_type, diff = diff_sales_item(
        src, None, None, None, after_aux_quantity=Decimal("800")
    )
    assert change_type == OrderChangeLineType.AUX_QUANTITY.value
    assert diff["before_aux_quantity"] == Decimal("1000")
    assert diff["after_aux_quantity"] == Decimal("800")
    # 没传副数量：沿用原值，不算副数量变更
    _type, diff = diff_sales_item(src, Decimal("80"), None, None)
    assert diff["after_aux_quantity"] == Decimal("1000")
    assert optional_decimals_differ(diff["after_aux_quantity"], diff["before_aux_quantity"]) is False

    without_aux = SimpleNamespace(
        material_code="M11", order_quantity=Decimal("1"), unit_price=Decimal("5"),
        delivery_date=None, delivered_quantity=Decimal("0"), aux_quantity=None,
    )
    from infra.exceptions.exceptions import BusinessLogicError

    with pytest.raises(BusinessLogicError):
        diff_sales_item(without_aux, None, None, None, after_aux_quantity=Decimal("1"))

    # 仅副数量变化也算实质变更内容（变更单不能存成「无变更」）
    assert item_has_change_content(
        SimpleNamespace(
            change_type="QUANTITY", delta_amount=Decimal("0"),
            before_quantity=Decimal("1"), after_quantity=Decimal("1"),
            before_unit_price=Decimal("5"), after_unit_price=Decimal("5"),
            before_delivery_date=None, after_delivery_date=None,
            before_aux_quantity=Decimal("10"), after_aux_quantity=Decimal("8"),
        )
    ) is True


def test_review_to_order_line_without_date_uses_order_delivery_date():
    items = _review_items()
    items[0].delivery_date = None

    _row, _items, so_create = _build_order_from_review(items)

    assert so_create.items[0].delivery_date == date(2026, 12, 20)


# ---------------------------------------------------------------- 发货通知建单

def test_notice_create_puts_price_type_on_header_and_tax_rate_on_lines():
    order = SimpleNamespace(
        id=3, price_type="tax_exclusive", currency_code="CNY", exchange_rate=Decimal("1"),
        salesman_id=5, salesman_name="销售员", department_id=2, department_name="销售部",
        customer_contact="张三", customer_phone="13800000000", customer_order_no="PO-2026-001",
        shipping_address="上海市松江区", shipping_method="快递",
    )
    order_line = SimpleNamespace(
        id=21, tax_rate=Decimal("13"), is_gift=False, gift_ref_unit_price=None,
        variant_attributes={"color": "red"},
    )
    gift_order_line = SimpleNamespace(
        id=22, tax_rate=Decimal("13"), is_gift=True, gift_ref_unit_price=Decimal("30")
    )
    line_created: List[dict] = []
    notice_row = SimpleNamespace(
        id=5,
        tenant_id=1,
        notice_code="SN1",
        sales_order_id=3,
        sales_order_code="SO1",
        customer_id=1,
        customer_name="甲客户",
        customer_contact=None,
        customer_phone=None,
        warehouse_id=None,
        warehouse_name=None,
        planned_ship_date=None,
        shipping_address=None,
        status="待发货",
        review_status="草稿",
        notified_at=None,
        sales_delivery_id=None,
        sales_delivery_code=None,
        related_sales_delivery_ids=None,
        total_quantity=0,
        total_amount=0,
        currency_code="CNY",
        exchange_rate=Decimal("1"),
        price_type=None,
        notes=None,
        attachments=None,
        lifecycle=None,
        capabilities=None,
        created_by=1,
        created_by_name="制单",
        updated_by=1,
        updated_by_name="制单",
        created_at=datetime(2026, 12, 5, 9, 0, 0),
        updated_at=datetime(2026, 12, 5, 9, 0, 0),
    )

    async def _create_line(**kwargs):
        line_created.append(kwargs)
        return SimpleNamespace(id=len(line_created))

    header_create = AsyncMock(return_value=notice_row)
    payload = ShipmentNoticeCreate(
        sales_order_id=3,
        sales_order_code="SO1",
        customer_id=1,
        customer_name="甲客户",
        customer_contact="通知联系人",
        shipping_address="",
        items=[
            # 第一行不传税率：从来源订单行带过来落在行上；第二行显式传 9：用传的
            ShipmentNoticeItemCreate(
                material_id=10, material_code="M10", material_name="物料十", material_unit="件",
                notice_quantity=2, unit_price=100, sales_order_item_id=21,
            ),
            ShipmentNoticeItemCreate(
                material_id=11, material_code="M11", material_name="物料十一", material_unit="件",
                notice_quantity=1, unit_price=50, tax_rate=9, sales_order_item_id=21,
            ),
            # 第三行不传赠品标记：从来源订单赠品行带过来落在行上，金额为 0；第四行显式传赠品：用传的
            ShipmentNoticeItemCreate(
                material_id=12, material_code="M12", material_name="物料十二", material_unit="件",
                notice_quantity=3, unit_price=30, sales_order_item_id=22,
            ),
            ShipmentNoticeItemCreate(
                material_id=13, material_code="M13", material_name="物料十三", material_unit="件",
                notice_quantity=1, unit_price=8, tax_rate=13, is_gift=True, sales_order_item_id=21,
            ),
            # 第五行不传属性：从来源订单行带过来落在行上；第六行显式传属性：用传的
            ShipmentNoticeItemCreate(
                material_id=14, material_code="M14", material_name="物料十四", material_unit="件",
                notice_quantity=1, unit_price=8, tax_rate=13, sales_order_item_id=21,
            ),
            ShipmentNoticeItemCreate(
                material_id=15, material_code="M15", material_name="物料十五", material_unit="件",
                notice_quantity=1, unit_price=8, tax_rate=13, sales_order_item_id=21,
                variant_attributes={"size": "L"},
            ),
            # 第七行显式传空字典：等同没传，仍从来源订单行带入
            ShipmentNoticeItemCreate(
                material_id=16, material_code="M16", material_name="物料十六", material_unit="件",
                notice_quantity=1, unit_price=8, tax_rate=13, sales_order_item_id=21,
                variant_attributes={},
            ),
        ],
    )

    with patch(
        "infra.services.business_config_service.BusinessConfigService.check_node_enabled",
        new=AsyncMock(return_value=True),
    ), patch.object(
        SalesOrder, "get_or_none", new=AsyncMock(return_value=order)
    ), patch.object(
        ShipmentNotice, "get_or_none", new=AsyncMock(return_value=None)
    ), patch.object(
        ShipmentNotice, "create", new=header_create
    ), patch.object(
        ShipmentNotice, "get", new=AsyncMock(return_value=notice_row)
    ), patch.object(
        ShipmentNotice, "filter", return_value=_query()
    ), patch.object(
        ShipmentNoticeItem, "create", new=_create_line
    ), patch.object(
        SalesOrderItem, "filter", return_value=_query([order_line, gift_order_line])
    ), patch(
        "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
        new=AsyncMock(side_effect=lambda tenant_id, **kwargs: list(kwargs["lines"])),
    ), patch(
        "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
        new=AsyncMock(return_value=False),
    ), patch(
        "apps.kuaizhizao.services.shipment_notice_service.in_transaction",
        new=lambda *a, **k: _FakeTx(),
    ), patch.object(
        ShipmentNoticeService, "generate_code", new=AsyncMock(return_value="SN1")
    ), patch.object(
        ShipmentNoticeService, "get_user_info", new=AsyncMock(return_value={"id": 1, "name": "制单"})
    ), patch.object(
        ShipmentNoticeService, "_enrich_notice_response",
        new=AsyncMock(return_value="ok"),
    ):
        asyncio.run(ShipmentNoticeService().create_shipment_notice(1, payload, created_by=1))

    assert header_create.await_args.kwargs["price_type"] == "tax_exclusive", "价格类型从订单带到通知头"
    header_kwargs = header_create.await_args.kwargs
    assert (header_kwargs["salesman_id"], header_kwargs["salesman_name"]) == (5, "销售员")
    assert (header_kwargs["department_id"], header_kwargs["department_name"]) == (2, "销售部"), "业务员 / 部门随订单落到通知头"
    # 物流组随订单落到通知头：客户订单号 / 发货方式 / 电话 / 地址没传，从订单带；联系人显式传了用传的
    assert header_kwargs["customer_contact"] == "通知联系人"
    assert header_kwargs["customer_phone"] == "13800000000"
    assert header_kwargs["customer_order_no"] == "PO-2026-001"
    assert header_kwargs["shipping_method"] == "快递"
    assert header_kwargs["shipping_address"] == "上海市松江区"
    first, second = line_created[0], line_created[1]
    assert first["tax_rate"] == Decimal("13") and first["line_no"] == 1
    assert second["tax_rate"] == Decimal("9") and second["line_no"] == 2
    third, fourth = line_created[2], line_created[3]
    assert third["is_gift"] is True, "赠品标记从来源订单行带到通知行"
    assert third["gift_ref_unit_price"] == Decimal("30")
    assert third["tax_rate"] == Decimal("13")
    assert third["total_amount"] == Decimal("0"), "赠品行金额为 0"
    assert fourth["is_gift"] is True and fourth["total_amount"] == Decimal("0")
    assert first["is_gift"] is False and first["total_amount"] == Decimal("200")
    assert line_created[4]["variant_attributes"] == {"color": "red"}, "属性从来源订单行带到通知行"
    assert line_created[5]["variant_attributes"] == {"size": "L"}, "显式传了的属性用传的"
    assert line_created[6]["variant_attributes"] == {"color": "red"}, "显式传的空字典等同没传，仍从来源行带入"


def test_notice_push_from_order_carries_line_variant_attributes():
    order = SimpleNamespace(
        id=3, order_code="SO1", customer_id=1, customer_name="甲客户", customer_contact=None,
        customer_phone=None, shipping_address=None, delivery_date=None, notes=None,
        price_type="tax_inclusive", currency_code="CNY", exchange_rate=Decimal("1"), attachments=None,
        salesman_id=5, salesman_name="销售员", department_id=2, department_name="销售部",
        customer_order_no="PO-77", shipping_method="EXPRESS",
    )
    line = SimpleNamespace(
        id=21, sales_order_id=3, line_no=1, material_id=10, material_code="M10", material_name="物料十",
        material_spec=None, material_unit="件", order_quantity=Decimal("5"), unit_price=Decimal("100"),
        tax_rate=Decimal("13"), is_gift=False, gift_ref_unit_price=None, notes=None,
        variant_attributes={"color": "red"},
    )
    line_created: List[dict] = []

    async def _create_line(**kwargs):
        line_created.append(kwargs)
        return SimpleNamespace(id=len(line_created))

    async def _pushable(tenant_id, items):
        return {3: {21: Decimal("5")}}

    async def _default_warehouse(tenant_id, material_id):
        return (1, "成品仓")

    header_create = AsyncMock(return_value=SimpleNamespace(id=5))
    notice_header = _CaptureUpdate()

    with patch.object(SalesOrderItem, "filter", return_value=_query([line])), patch.object(
        SalesOrder, "filter", return_value=_query([order])
    ), patch.object(
        SalesOrderService, "_assert_sales_order_capability_for_order", new=AsyncMock(return_value=None)
    ), patch(
        "apps.kuaizhizao.utils.sales_order_push_qty.batch_pushable_qty_by_order_item", new=_pushable
    ), patch(
        "apps.master_data.services.material_service.resolve_primary_default_warehouse_from_material",
        new=_default_warehouse,
    ), patch.object(
        ShipmentNoticeService, "generate_code", new=AsyncMock(return_value="SN1")
    ), patch(
        "apps.kuaizhizao.services.sales_order_service.in_transaction", new=lambda *a, **k: _FakeTx()
    ), patch.object(
        ShipmentNotice, "create", new=header_create
    ), patch.object(
        ShipmentNotice, "filter", new=lambda *a, **k: notice_header
    ), patch.object(
        ShipmentNoticeItem, "create", new=_create_line
    ):
        out = asyncio.run(
            SalesOrderService().create_shipment_notices_from_sales_order_items(1, [21], created_by=1)
        )

    assert out["success"] is True
    assert line_created[0]["variant_attributes"] == {"color": "red"}, "属性随订单行带到通知行"
    assert line_created[0]["is_gift"] is False and line_created[0]["sales_order_item_id"] == 21
    assert header_create.await_args.kwargs["salesman_id"] == 5
    assert header_create.await_args.kwargs["customer_order_no"] == "PO-77"
    assert header_create.await_args.kwargs["shipping_method"] == "EXPRESS"
    # 通知头未税 / 税额由通知行拆分：5 × 100 含税 13% → 442.48 + 57.52
    notice_totals = notice_header.updates[0]
    assert notice_totals["total_amount"] == Decimal("500.00")
    assert notice_totals["untaxed_amount"] == Decimal("442.48")
    assert notice_totals["tax_amount"] == Decimal("57.52")


def test_whole_order_push_to_notice_carries_customer_order_no_and_shipping_method():
    """整单下推：客户订单号 / 发货方式随订单落到通知头（此前两列建了也没人写）。"""
    order = SimpleNamespace(
        id=3, order_code="SO1", customer_id=1, customer_name="甲客户", customer_contact="张三",
        customer_phone="13800000000", shipping_address="上海", delivery_date=None, notes=None,
        price_type="tax_inclusive", currency_code="CNY", exchange_rate=Decimal("1"), attachments=None,
        salesman_id=None, salesman_name=None, department_id=None, department_name=None,
        customer_order_no="PO-88", shipping_method="EXPRESS",
    )
    line = SimpleNamespace(
        id=21, sales_order_id=3, line_no=1, material_id=10, material_code="M10", material_name="物料十",
        material_spec=None, material_unit="件", order_quantity=Decimal("5"), unit_price=Decimal("100"),
        tax_rate=Decimal("13"), is_gift=False, gift_ref_unit_price=None, notes=None,
        variant_attributes=None,
    )
    header_create = AsyncMock(return_value=SimpleNamespace(id=5))

    async def _pushable(tenant_id, sales_order_id, items):
        return {21: Decimal("5")}

    async def _tolerance(tenant_id, *, material_id, base_pushable, resolver):
        return Decimal("5"), None

    async def _warehouse_name(**kwargs):
        return "成品仓"

    with patch.object(SalesOrder, "get_or_none", new=AsyncMock(return_value=order)), patch.object(
        SalesOrderService, "_assert_sales_order_capability_for_order", new=AsyncMock(return_value=None)
    ), patch.object(SalesOrderItem, "filter", return_value=_query([line])), patch(
        "apps.kuaizhizao.utils.sales_order_push_qty.get_pushable_qty_for_order_items", new=_pushable
    ), patch(
        "apps.kuaizhizao.utils.over_qty_tolerance.OverQtyToleranceResolver",
        new=lambda tenant_id: SimpleNamespace(),
    ), patch(
        "apps.kuaizhizao.utils.over_qty_tolerance.max_pushable_with_issue_tolerance", new=_tolerance
    ), patch.object(
        ShipmentNoticeService, "generate_code", new=AsyncMock(return_value="SN1")
    ), patch(
        "apps.kuaizhizao.services.sales_order_service.in_transaction", new=lambda *a, **k: _FakeTx()
    ), patch.object(
        ShipmentNotice, "create", new=header_create
    ), patch.object(
        ShipmentNotice, "filter", return_value=_query()
    ), patch.object(
        ShipmentNoticeItem, "create", new=AsyncMock(return_value=SimpleNamespace(id=1))
    ), patch(
        "apps.kuaizhizao.services.shipment_notice_service._resolve_warehouse_name_by_id",
        new=_warehouse_name,
    ), patch.object(
        ShipmentNoticeService, "notify_warehouse",
        new=AsyncMock(return_value=SimpleNamespace(status="待发货")),
    ):
        out = asyncio.run(
            SalesOrderService().push_sales_order_to_shipment_notice(
                1, 3, created_by=1, warehouse_id=1, warehouse_name="成品仓"
            )
        )

    assert out["success"] is True and out["notice_id"] == 5
    header = header_create.await_args.kwargs
    assert header["customer_contact"] == "张三" and header["shipping_address"] == "上海"
    assert header["customer_order_no"] == "PO-88"
    assert header["shipping_method"] == "EXPRESS"


def test_notice_line_amount_uses_row_gift_flag_and_row_tax():
    gross = ShipmentNoticeService._shipment_notice_line_amount(
        Decimal("10"), Decimal("11.30"), tax_rate=Decimal("13"), price_type="tax_inclusive"
    )
    assert gross == Decimal("113.00")
    gift = ShipmentNoticeService._shipment_notice_line_amount(
        Decimal("10"), Decimal("11.30"), tax_rate=Decimal("13"), price_type="tax_inclusive", is_gift=True
    )
    assert gift == Decimal("0")


# ---------------------------------------------------------------- 报价单 → 销售订单

def _quotation_row() -> SimpleNamespace:
    return SimpleNamespace(
        id=4,
        quotation_code="Q1",
        quotation_series_code="Q1",
        quotation_date=date(2026, 12, 1),
        delivery_date=date(2026, 12, 18),
        customer_id=1,
        customer_name="甲客户",
        customer_contact=None,
        customer_phone=None,
        price_type="tax_inclusive",
        salesman_id=5,
        salesman_name="销售员",
        shipping_address="上海",
        shipping_method="汽运",
        payment_terms="月结30",
        currency_code="USD",
        exchange_rate=Decimal("7.1000"),
        notes=None,
        attachments=[{"name": "报价附件.pdf"}],
        project_name="项目乙",
        total_amount=Decimal("226"),
        discount_amount=Decimal("0"),
        sales_order_id=None,
        contract_id=None,
        sales_review_id=None,
    )


def _quotation_items() -> List[SimpleNamespace]:
    return [
        SimpleNamespace(
            id=31, line_no=1, material_id=10, material_code="M10", material_name="物料十",
            material_spec=None, material_model=None, material_unit="件", quote_quantity=Decimal("2"),
            unit_price=Decimal("100"), tax_rate=Decimal("13"), total_amount=Decimal("226"),
            delivery_date=date(2026, 12, 15), notes="行备注", attachments=[{"name": "行附件.pdf"}],
            partner_material_code="C-10", partner_material_name="客户料名", variant_attributes=None,
            is_gift=False, gift_ref_unit_price=None,
            aux_quantity=Decimal("20"), aux_unit="箱", unit_conversion_rate=Decimal("10"),
        )
    ]


def test_quotation_to_order_carries_exchange_rate_line_no_and_attachments():
    with patch.object(
        QuotationService, "_detach_quotation_if_downstream_sales_order_deleted", new=AsyncMock()
    ), patch.object(
        QuotationService, "_detach_quotation_if_contract_deleted", new=AsyncMock()
    ), patch.object(
        QuotationService, "_detach_quotation_if_sales_review_deleted", new=AsyncMock()
    ), patch.object(
        Quotation, "get_or_none", new=AsyncMock(return_value=_quotation_row())
    ), patch.object(
        Quotation, "get", new=AsyncMock(return_value=_quotation_row())
    ), patch.object(
        QuotationService, "_heal_series_live_latest", new=AsyncMock(return_value=None)
    ), patch.object(
        QuotationService, "_quotation_conversion_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_quotation_contract_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_quotation_sales_review_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_assert_quotation_capability", new=AsyncMock()
    ), patch.object(
        QuotationItem, "filter", return_value=_query(_quotation_items())
    ):
        _row, _used, so_create = asyncio.run(
            QuotationService().build_sales_order_create_from_quotation(1, 4)
        )

    assert so_create.exchange_rate == Decimal("7.1000")
    assert so_create.currency_code == "USD"
    assert so_create.attachments == [{"name": "报价附件.pdf"}]
    assert so_create.project_name == "项目乙", "项目名称随报价带到订单"
    line = so_create.items[0]
    assert line.line_no == 1
    assert line.attachments == [{"name": "行附件.pdf"}]
    # 报价行的副数量随订单行带过去（此前报价明细能填副数量但不落库、不下推）
    assert line.aux_quantity == Decimal("20") and line.aux_unit == "箱"
    assert line.unit_conversion_rate == Decimal("10")


def test_quotation_to_review_carries_pricing_and_line_dual_quantity():
    """报价→订单评审：价类/币种/汇率、行副数量、往来料号、赠品与变体属性、项目名称一起带到评审。"""
    items = _quotation_items()
    items.append(
        SimpleNamespace(
            id=32, line_no=2, material_id=11, material_code="M11", material_name="物料十一",
            material_spec=None, material_model=None, material_unit="件", quote_quantity=Decimal("1"),
            unit_price=Decimal("0"), tax_rate=Decimal("13"), total_amount=Decimal("0"),
            delivery_date=None, notes=None, attachments=None,
            partner_material_code=None, partner_material_name=None,
            variant_attributes={"color": "red"},
            is_gift=True, gift_ref_unit_price=Decimal("30"),
            aux_quantity=None, aux_unit=None, unit_conversion_rate=None,
        )
    )
    with patch.object(
        QuotationService, "_detach_quotation_if_downstream_sales_order_deleted", new=AsyncMock()
    ), patch.object(
        QuotationService, "_detach_quotation_if_contract_deleted", new=AsyncMock()
    ), patch.object(
        QuotationService, "_detach_quotation_if_sales_review_deleted", new=AsyncMock()
    ), patch.object(
        Quotation, "get_or_none", new=AsyncMock(return_value=_quotation_row())
    ), patch.object(
        QuotationService, "_quotation_conversion_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_quotation_contract_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_quotation_sales_review_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_assert_quotation_capability", new=AsyncMock()
    ), patch.object(
        QuotationItem, "filter", return_value=_query(items)
    ):
        _quotation, _items, review_create = asyncio.run(
            QuotationService().build_sales_review_create_from_quotation(1, 4)
        )

    assert review_create.price_type == "tax_inclusive"
    assert review_create.currency_code == "USD" and review_create.exchange_rate == Decimal("7.1000")
    assert review_create.project_name == "项目乙", "项目名称读报价单表头，不再拿备注凑"
    line, gift = review_create.items
    assert line.aux_quantity == Decimal("20") and line.aux_unit == "箱"
    assert line.material_model is None
    assert line.partner_material_code == "C-10" and line.partner_material_name == "客户料名"
    assert line.attachments == [{"name": "行附件.pdf"}], "行附件随报价行带到评审行"
    assert (line.is_gift, line.variant_attributes) == (False, None)
    # 赠品标记 / 参考价 / 变体属性随报价行带到评审行（此前评审行没有这三列，赠品行到订单变收费行）
    assert (gift.is_gift, gift.gift_ref_unit_price) == (True, Decimal("30"))
    assert gift.variant_attributes == {"color": "red"}


def test_quotation_to_review_project_name_falls_back_to_quotation_code():
    """报价没填项目名称时，评审的项目名称沿用报价单号（评审的项目名称必填）。"""
    quotation_row = _quotation_row()
    quotation_row.project_name = None
    with patch.object(
        QuotationService, "_detach_quotation_if_downstream_sales_order_deleted", new=AsyncMock()
    ), patch.object(
        QuotationService, "_detach_quotation_if_contract_deleted", new=AsyncMock()
    ), patch.object(
        QuotationService, "_detach_quotation_if_sales_review_deleted", new=AsyncMock()
    ), patch.object(
        Quotation, "get_or_none", new=AsyncMock(return_value=quotation_row)
    ), patch.object(
        QuotationService, "_quotation_conversion_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_quotation_contract_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_quotation_sales_review_downstream_missing", new=AsyncMock(return_value=False)
    ), patch.object(
        QuotationService, "_assert_quotation_capability", new=AsyncMock()
    ), patch.object(
        QuotationItem, "filter", return_value=_query(_quotation_items())
    ):
        _quotation, _items, review_create = asyncio.run(
            QuotationService().build_sales_review_create_from_quotation(1, 4)
        )

    assert review_create.project_name == "报价 Q1"


def test_contract_backfill_from_order_carries_line_dual_quantity():
    """销售订单补签合同：订单行的副数量与往来料号带到合同行。"""
    order = SimpleNamespace(
        id=3, order_code="SO1", customer_id=1, customer_name="甲客户", customer_contact=None,
        customer_phone=None, order_date=date(2026, 12, 1), delivery_date=date(2026, 12, 30),
        price_type="tax_inclusive", currency_code="CNY", exchange_rate=Decimal("1"),
        salesman_id=5, salesman_name="销售员", shipping_address=None, shipping_method=None,
        payment_terms=None, discount_amount=Decimal("0"), total_amount=Decimal("500"),
        notes=None, project_name="项目丙",
    )
    order_line = SimpleNamespace(
        id=21, line_no=1, material_id=10, material_code="M10", material_name="物料十",
        material_spec=None, material_model="X10", partner_material_code="C-10",
        partner_material_name="客户料名", material_unit="件", order_quantity=Decimal("2"),
        # 订单赠品行：单价与金额为 0，带参考价；补签合同时赠品标记与参考价随行带到合同行
        unit_price=Decimal("0"), tax_rate=Decimal("13"), total_amount=Decimal("0"),
        is_gift=True, gift_ref_unit_price=Decimal("100"),
        variant_attributes=None, attachments=[{"name": "订单行附件.pdf"}],
        delivery_date=date(2026, 12, 15), notes=None,
        aux_quantity=Decimal("20"), aux_unit="箱", unit_conversion_rate=Decimal("10"),
    )
    create_contract = AsyncMock(return_value=SimpleNamespace(id=8))

    service = SalesContractService()
    service.business_config_service = SimpleNamespace(
        get_push_default_mode=AsyncMock(return_value="draft")
    )
    with patch.object(
        SalesContractService, "_load_sales_order_backfill_context",
        new=AsyncMock(return_value=(order, [order_line], {})),
    ), patch.object(
        SalesContractService, "_sales_order_backfill_relation_exists", new=AsyncMock(return_value=False)
    ), patch(
        # convert_from_sales_order 在函数内从策略包导入，补丁要打在包属性上
        "apps.kuaizhizao.services.document_action_policy.assert_sales_order_capability",
        new=lambda *a, **k: None,
    ), patch.object(
        SalesContractService, "create_contract", new=create_contract
    ), patch.object(
        SalesContractService, "_apply_release_to_contract", new=AsyncMock()
    ), patch.object(
        SalesContractService, "get_contract_by_id", new=AsyncMock(return_value="ok")
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.SalesContractItem",
        new=SimpleNamespace(filter=lambda **kwargs: _query([])),
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.SalesContract.get",
        new=AsyncMock(return_value=SimpleNamespace(id=8, contract_code="SC1")),
    ), patch.object(
        SalesOrder, "filter", return_value=_query([])
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.in_transaction",
        new=lambda *a, **k: _FakeTx(),
    ), patch(
        "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService.create_relation",
        new=AsyncMock(),
    ):
        asyncio.run(service.convert_from_sales_order(1, 3, created_by=1))

    contract_create = create_contract.await_args.args[1]
    line = contract_create.items[0]
    assert line.contract_quantity == Decimal("2")
    assert line.aux_quantity == Decimal("20") and line.aux_unit == "箱"
    assert line.unit_conversion_rate == Decimal("10")
    assert line.material_model == "X10" and line.partner_material_code == "C-10"
    assert line.is_gift is True and line.gift_ref_unit_price == Decimal("100"), "赠品标记与参考价随订单行带到合同行"
    assert line.attachments == [{"name": "订单行附件.pdf"}], "行附件随订单行带到合同行"
    assert contract_create.project_name == "项目丙", "项目名称随订单带到补签的合同"


def test_contract_gift_line_persists_zero_price_and_releases_zero_amount():
    """合同赠品行：落库时单价归零、行金额为 0、正数单价转作参考价，未开启可赠送的物料被拦；释放金额为 0。"""
    from apps.kuaizhizao.schemas.sales_contract import SalesContractItemCreate
    from apps.kuaizhizao.models.sales_contract_item import SalesContractItem
    from apps.master_data.models.material import Material
    from infra.exceptions.exceptions import ValidationError

    created: List[dict] = []
    contract_header = _CaptureUpdate()

    async def _create(**kwargs):
        created.append(kwargs)
        return SimpleNamespace(id=len(created))

    gift_line = SalesContractItemCreate(
        material_id=10, material_code="M10", material_name="物料十", material_unit="件",
        contract_quantity=Decimal("2"), unit_price=Decimal("100"), tax_rate=Decimal("13"),
        total_amount=Decimal("200"), is_gift=True,
    )
    plain_line = SalesContractItemCreate(
        material_id=11, material_code="M11", material_name="物料十一", material_unit="件",
        contract_quantity=Decimal("1"), unit_price=Decimal("50"), tax_rate=Decimal("13"),
        total_amount=Decimal("50"),
    )
    with patch(
        "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
        new=AsyncMock(side_effect=lambda tenant_id, **kwargs: list(kwargs["lines"])),
    ), patch.object(
        Material, "filter", return_value=_query([SimpleNamespace(id=10, is_giftable=True)])
    ), patch.object(
        SalesContractItem, "create", new=_create
    ), patch.object(
        SalesContract, "filter", new=lambda *a, **k: contract_header
    ):
        asyncio.run(
            SalesContractService._persist_contract_items(
                1, 8, 1, [gift_line, plain_line], "tax_inclusive"
            )
        )

    assert created[0]["is_gift"] is True and created[0]["unit_price"] == Decimal("0")
    assert created[0]["total_amount"] == Decimal("0"), "赠品行金额为 0"
    # 表头未税金额 / 税额由合同行拆分汇总：赠品行 0，50 含税 13% 拆成 44.25 + 5.75
    assert contract_header.updates == [
        {"untaxed_amount": Decimal("44.25"), "tax_amount": Decimal("5.75")}
    ]
    assert created[0]["gift_ref_unit_price"] == Decimal("100"), "正数单价转作参考价"
    assert created[1]["is_gift"] is False and created[1]["unit_price"] == Decimal("50")
    assert created[1]["total_amount"] == Decimal("50")

    # 物料未开启可赠送：不能作为合同赠品行
    with patch(
        "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
        new=AsyncMock(side_effect=lambda tenant_id, **kwargs: list(kwargs["lines"])),
    ), patch.object(
        Material, "filter", return_value=_query([SimpleNamespace(id=10, is_giftable=False)])
    ), patch.object(
        SalesContractItem, "create", new=_create
    ):
        with pytest.raises(ValidationError, match="未开启可赠送"):
            asyncio.run(
                SalesContractService._persist_contract_items(1, 8, 1, [gift_line], "tax_inclusive")
            )

    # 释放到订单：赠品行释放金额为 0
    assert SalesContractService._line_release_amount(
        SimpleNamespace(unit_price=Decimal("100"), tax_rate=Decimal("13"), is_gift=True),
        Decimal("4"),
        "tax_inclusive",
    ) == Decimal("0")


def test_contract_manual_create_persists_contact_address_and_shipping_method():
    """手工建合同：联系人 / 电话 / 收货地址 / 发货方式按请求体落库（此前服务端写死 None，页面传了也被丢）。"""
    from apps.kuaizhizao.models.sales_contract import SalesContract
    from apps.kuaizhizao.models.sales_contract_item import SalesContractItem
    from apps.kuaizhizao.models.sales_contract_milestone import SalesContractMilestone
    from apps.kuaizhizao.schemas.sales_contract import SalesContractCreate, SalesContractItemCreate

    create_header = AsyncMock(return_value=SimpleNamespace(id=8, save=AsyncMock()))
    data = SalesContractCreate(
        contract_code="HT1", customer_id=1, customer_name="甲客户",
        customer_contact="张三", customer_phone="13800000000",
        shipping_address="上海市松江区", shipping_method="快递",
        payment_terms="月结30", project_name="项目丙",
        contract_date=date(2026, 12, 6), valid_from=date(2026, 12, 6), valid_to=date(2027, 12, 5),
        price_type="tax_inclusive", currency_code="CNY", exchange_rate=Decimal("1"),
        items=[
            SalesContractItemCreate(
                material_id=10, material_code="M10", material_name="物料十", material_unit="件",
                contract_quantity=Decimal("1"), unit_price=Decimal("100"), tax_rate=Decimal("13"),
                total_amount=Decimal("100"),
            )
        ],
    )
    with patch(
        "apps.kuaizhizao.services.sales_contract_service.in_transaction", new=lambda *a, **k: _FakeTx()
    ), patch.object(
        SalesContractService, "get_user_name", new=AsyncMock(return_value="制单")
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.resolve_department_snapshot",
        new=AsyncMock(return_value={"department_id": 2, "department_name": "销售部"}),
    ), patch.object(
        SalesContract, "create", new=create_header
    ), patch.object(
        SalesContractService, "_persist_contract_items", new=AsyncMock()
    ), patch(
        "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
        new=AsyncMock(return_value=False),
    ), patch.object(
        SalesContractItem, "filter", return_value=_query([])
    ), patch.object(
        SalesContractMilestone, "filter", return_value=_query([])
    ), patch.object(
        SalesContractService, "_contract_to_response", new=lambda *a, **k: "ok"
    ):
        asyncio.run(
            SalesContractService()._create_contract_in_tx(
                tenant_id=1, data=data, contract_code="HT1", total_qty=Decimal("1"),
                net_amt=Decimal("100"), discount=Decimal("0"), term_group_id=None,
                term_group_name=None, contract_terms=None, created_by=1, auto_submit=False,
            )
        )

    kwargs = create_header.await_args.kwargs
    assert kwargs["customer_contact"] == "张三" and kwargs["customer_phone"] == "13800000000"
    assert kwargs["shipping_address"] == "上海市松江区" and kwargs["shipping_method"] == "快递"
    # 付款条件：订单补签合同带来的账期此前被写死成 None；项目名称随请求体落库
    assert kwargs["payment_terms"] == "月结30"
    assert kwargs["project_name"] == "项目丙"


def test_contract_update_persists_contact_address_shipping_method_and_payment_terms():
    """合同编辑：联系人 / 电话 / 收货地址 / 发货方式 / 付款条件 / 项目名称随保存落库
    （此前这几项被排除在更新字段之外，页面上改了也不会存）。"""
    from apps.kuaizhizao.schemas.sales_contract import SalesContractUpdate

    contract = SimpleNamespace(
        id=8, status="草稿", contract_type="framework", enter_line_items=True,
        migrated_to_order_at=None, customer_id=1,
        customer_contact="张三", customer_phone="13800000000",
        shipping_address="上海市松江区", shipping_method="快递",
        payment_terms="月结30", project_name="项目丙",
        valid_from=date(2026, 12, 6), valid_to=date(2027, 12, 5), contract_date=date(2026, 12, 6),
        discount_amount=Decimal("0"), price_type="tax_inclusive",
        total_quantity=Decimal("1"), total_amount=Decimal("113"),
        updated_by=None,
        save=AsyncMock(),
    )
    data = SalesContractUpdate(
        customer_contact="李四", customer_phone="13900000000",
        shipping_address="江苏省苏州市", shipping_method="汽运",
        payment_terms="现结", project_name="项目丁",
    )
    with patch.object(
        SalesContractService, "_get_contract_checked", new=AsyncMock(return_value=contract)
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.assert_sales_contract_capability",
        new=lambda *a, **k: None,
    ), patch.object(
        SalesContractService, "_refresh_contract_totals", new=AsyncMock()
    ), patch.object(
        SalesContractService, "get_contract_by_id", new=AsyncMock(return_value="ok")
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.in_transaction",
        new=lambda *a, **k: _FakeTx(),
    ):
        asyncio.run(SalesContractService().update_contract(1, 8, data, updated_by=1))

    contract.save.assert_awaited()
    assert (contract.customer_contact, contract.customer_phone) == ("李四", "13900000000")
    assert (contract.shipping_address, contract.shipping_method) == ("江苏省苏州市", "汽运")
    assert contract.payment_terms == "现结", "付款条件随编辑保存"
    assert contract.project_name == "项目丁", "项目名称随编辑保存"
    assert contract.updated_by == 1



def test_delivery_notice_push_carries_dual_quantity_and_partner_snapshot():
    """销售出库→送货单：出库行的副数量（按通知量缩放）与往来料号带到送货单行。"""
    from apps.kuaizhizao.services.delivery_notice_service import DeliveryNoticeService
    from apps.kuaizhizao.models.delivery_notice import DeliveryNotice
    from apps.kuaizhizao.models.delivery_notice_item import DeliveryNoticeItem
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    delivery = SimpleNamespace(
        id=11, delivery_code="CK1", status="已出库", customer_id=1, customer_name="甲客户",
        sales_order_id=3, sales_order_code="SO1", customer_contact=None, customer_phone=None,
        shipping_method="汽运", tracking_number=None, shipping_address="上海", delivery_time=None,
    )
    delivery_item = SimpleNamespace(
        id=77, delivery_id=11, line_no=1, material_id=10, material_code="M10",
        material_name="物料十", material_spec=None, material_unit="件", delivery_quantity=Decimal("10"),
        unit_price=Decimal("5"), tax_rate=Decimal("13"), is_gift=False, notes=None,
        aux_quantity=Decimal("100"), aux_unit="箱", unit_conversion_rate=Decimal("10"),
        partner_material_code="C-10", partner_material_name="客户料名", material_model="X10",
        variant_attributes={"color": "red"},
    )
    create_notice = AsyncMock(return_value=SimpleNamespace(id=5, notice_code="DN1"))
    link_source = AsyncMock()

    with patch.object(
        SalesDeliveryItem, "filter", return_value=_query([delivery_item])
    ), patch.object(
        SalesDelivery, "filter", return_value=_query([delivery])
    ), patch.object(
        DeliveryNoticeService, "noticed_qty_by_sales_delivery_item_ids",
        new=AsyncMock(return_value={77: 4.0}),
    ), patch.object(
        DeliveryNoticeService, "create_delivery_notice", new=create_notice
    ), patch.object(
        DeliveryNoticeService, "_link_source_delivery", new=link_source
    ):
        result = asyncio.run(
            DeliveryNoticeService().create_delivery_notices_from_sales_delivery_items(
                1, [77], created_by=1
            )
        )

    assert result["notices"][0]["notice_code"] == "DN1"
    notice_create = create_notice.await_args.args[1]
    line = notice_create.items[0]
    # 已通知 4，本次通知 6：副数量 100 × 6 / 10 = 60
    assert line.notice_quantity == 6
    assert line.aux_quantity == Decimal("60") and line.aux_unit == "箱"
    assert line.unit_conversion_rate == Decimal("10")
    assert line.partner_material_code == "C-10" and line.material_model == "X10"
    assert line.variant_attributes == {"color": "red"}, "属性随出库行带到送货单行"
    # 送货单「承运商/物流方式」：来源出库单没单独填承运商时用它的发货方式；客户订单号随表头带入
    assert notice_create.carrier == "汽运" and notice_create.customer_order_no is None
    assert DeliveryNoticeService._carrier_from_source(
        SimpleNamespace(carrier=" 德邦 ", shipping_method="汽运")
    ) == "德邦", "出库单填了承运商用承运商"
    # 单一来源：没有合并说明，来源没有备注时送货单备注为空；来源出库单建一条单据关联
    assert notice_create.notes is None
    assert link_source.await_count == 1
    assert link_source.await_args.args[1].delivery_code == "CK1"


def test_delivery_notice_push_merged_from_deliveries_records_all_sources():
    """跨出库单合并成一张送货单：表头只挂第一张，全部来源单号写进备注、来源备注带入、每张都建单据关联。"""
    from apps.kuaizhizao.services.delivery_notice_service import DeliveryNoticeService
    from apps.kuaizhizao.models.delivery_notice import DeliveryNotice
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    def _delivery(did: int, code: str, notes: str | None) -> SimpleNamespace:
        return SimpleNamespace(
            id=did, delivery_code=code, status="已出库", customer_id=1, customer_name="甲客户",
            sales_order_id=3, sales_order_code="SO1", customer_contact=None, customer_phone=None,
            shipping_method="汽运", tracking_number=None, shipping_address="上海", delivery_time=None,
            notes=notes,
        )

    def _item(iid: int, did: int) -> SimpleNamespace:
        return SimpleNamespace(
            id=iid, delivery_id=did, line_no=1, material_id=10, material_code="M10",
            material_name="物料十", material_spec=None, material_unit="件", delivery_quantity=Decimal("1"),
            unit_price=Decimal("5"), tax_rate=Decimal("13"), is_gift=False, notes=None,
            aux_quantity=None, aux_unit=None, unit_conversion_rate=None,
            partner_material_code=None, partner_material_name=None, material_model=None,
        )

    create_notice = AsyncMock(return_value=SimpleNamespace(id=5, notice_code="DN1"))
    link_source = AsyncMock()

    with patch.object(
        SalesDeliveryItem, "filter", return_value=_query([_item(77, 11), _item(88, 12)])
    ), patch.object(
        SalesDelivery, "filter", return_value=_query([_delivery(11, "CK1", "客户要求周六送达"), _delivery(12, "CK2", None)])
    ), patch.object(
        DeliveryNoticeService, "noticed_qty_by_sales_delivery_item_ids", new=AsyncMock(return_value={})
    ), patch.object(
        DeliveryNoticeService, "create_delivery_notice", new=create_notice
    ), patch.object(
        DeliveryNoticeService, "_link_source_delivery", new=link_source
    ):
        asyncio.run(
            DeliveryNoticeService().create_delivery_notices_from_sales_delivery_items(
                1, [77, 88], created_by=1
            )
        )

    notice_create = create_notice.await_args.args[1]
    assert notice_create.sales_delivery_code == "CK1", "表头仍挂第一张出库单"
    assert notice_create.notes == "合并自销售出库单 CK1、CK2；客户要求周六送达"
    linked_codes = [call.args[1].delivery_code for call in link_source.await_args_list]
    assert linked_codes == ["CK1", "CK2"]


def test_delivery_notice_line_gift_flag_and_zero_amount():
    """送货单行的赠品标记：行上传了用行的，没传取关联出库行的；赠品行金额为 0。"""
    from apps.kuaizhizao.schemas.delivery_notice import DeliveryNoticeItemCreate
    from apps.kuaizhizao.services.delivery_notice_service import DeliveryNoticeService

    def _line(**overrides: Any) -> DeliveryNoticeItemCreate:
        data: dict = {
            "material_id": 10, "material_code": "M10", "material_name": "物料十", "material_unit": "件",
            "notice_quantity": 2, "unit_price": 50, "delivery_item_id": 77,
        }
        data.update(overrides)
        return DeliveryNoticeItemCreate(**data)

    gift_delivery_line = SimpleNamespace(is_gift=True, tax_rate=Decimal("13"))
    plain_delivery_line = SimpleNamespace(is_gift=False, tax_rate=Decimal("13"))
    amount = DeliveryNoticeService._delivery_notice_line_amount
    gift = DeliveryNoticeService._resolve_notice_line_gift

    # 行上没传赠品标记：取关联出库行的
    assert gift(_line(), gift_delivery_line) is True
    assert amount(Decimal("2"), Decimal("50"), sales_delivery_item=gift_delivery_line,
                  price_type="tax_inclusive", is_gift=True) == Decimal("0")
    # 非赠品行按价税口径计算
    assert gift(_line(), plain_delivery_line) is False
    assert amount(Decimal("2"), Decimal("50"), sales_delivery_item=plain_delivery_line,
                  price_type="tax_inclusive", is_gift=False) == Decimal("100.00")
    # 手工建单没有关联出库行：以行上传的赠品标记为准
    assert gift(_line(delivery_item_id=None, is_gift=True), None) is True
    assert amount(Decimal("2"), Decimal("50"), is_gift=True) == Decimal("0")
    assert gift(_line(delivery_item_id=None), None) is False


def test_delivery_notice_upstream_includes_deliveries_linked_from_lines():
    """跨出库单合并的送货单：上游从明细行的来源行回链取全，不再只有表头那一张。"""
    from apps.kuaizhizao.services import document_relation_service as drs
    from apps.kuaizhizao.services.document_relation_service import DocumentRelationService

    notice = SimpleNamespace(id=5, sales_delivery_id=11, sales_order_id=3)
    deliveries = [
        SimpleNamespace(id=11, delivery_code="CK1", status="已出库", sales_order_id=3, created_at=None),
        SimpleNamespace(id=12, delivery_code="CK2", status="已出库", sales_order_id=4, created_at=None),
    ]
    orders = [
        SimpleNamespace(id=3, order_code="SO3", status="AUDITED", created_at=None),
        SimpleNamespace(id=4, order_code="SO4", status="AUDITED", created_at=None),
    ]

    with patch.object(
        drs.DeliveryNotice, "get_or_none", new=AsyncMock(return_value=notice)
    ), patch.object(
        drs.DeliveryNoticeItem, "filter",
        return_value=_query([SimpleNamespace(delivery_item_id=77), SimpleNamespace(delivery_item_id=78)]),
    ), patch.object(
        drs.SalesDeliveryItem, "filter",
        return_value=_query([SimpleNamespace(delivery_id=11), SimpleNamespace(delivery_id=12)]),
    ), patch.object(
        drs.SalesDelivery, "filter", return_value=_query(deliveries)
    ), patch.object(
        drs.SalesOrder, "filter", return_value=_query(orders)
    ):
        upstream = asyncio.run(DocumentRelationService()._get_delivery_notice_upstream(1, 5))

    assert [(row["document_type"], row["document_id"]) for row in upstream] == [
        ("sales_delivery", 11),
        ("sales_delivery", 12),
        ("sales_order", 3),
        ("sales_order", 4),
    ]


def test_sales_delivery_upstream_from_order_notice_not_work_order():
    """销售出库上游只认订单/发货通知/预测；表头无订单时从明细行回链，不挂工单或成品入库。"""
    from apps.kuaizhizao.services import document_relation_service as drs
    from apps.kuaizhizao.services.document_relation_service import DocumentRelationService

    delivery = SimpleNamespace(id=2, sales_order_id=None, sales_forecast_id=None)
    order = SimpleNamespace(id=1, order_code="XS1", status="AUDITED", created_at=None)
    notice = SimpleNamespace(id=8, notice_code="FHTZ1", status="已通知", created_at=None)

    def fail_work_order(**kwargs):
        raise AssertionError("work_order is not a sales_delivery parent")

    def fail_receipt(**kwargs):
        raise AssertionError("finished_goods_receipt is not a sales_delivery parent")

    with patch.object(
        drs.SalesDelivery, "get_or_none", new=AsyncMock(return_value=delivery)
    ), patch.object(
        drs.SalesDeliveryItem,
        "filter",
        return_value=_query([
            {"sales_order_item_id": 10, "shipment_notice_item_id": 20},
        ]),
    ), patch.object(
        drs.SalesOrderItem, "filter", return_value=_query([{"sales_order_id": 1}])
    ), patch.object(
        drs.SalesOrder, "filter", return_value=_query([order])
    ), patch.object(
        drs.ShipmentNoticeItem, "filter", return_value=_query([{"notice_id": 8}])
    ), patch.object(
        drs.ShipmentNotice, "filter", return_value=_query([notice])
    ), patch.object(
        drs.WorkOrder, "filter", side_effect=fail_work_order
    ), patch.object(
        drs.FinishedGoodsReceipt, "filter", side_effect=fail_receipt
    ):
        upstream = asyncio.run(DocumentRelationService()._get_sales_delivery_upstream(1, 2))

    assert [(row["document_type"], row["document_id"]) for row in upstream] == [
        ("sales_order", 1),
        ("shipment_notice", 8),
    ]


def test_sales_delivery_downstream_includes_notices_linked_from_lines():
    """销售出库单的下游送货单：表头挂本单的 + 明细行回链本单行的（合并送货单只在行上回链）。"""
    from apps.kuaizhizao.services import document_relation_service as drs
    from apps.kuaizhizao.services.document_relation_service import DocumentRelationService

    def notice_filter(**kwargs):
        if "sales_delivery_id" in kwargs:
            return _query([SimpleNamespace(id=9)])
        return _query([
            SimpleNamespace(id=5, notice_code="DN5", status="待发送", created_at=None),
            SimpleNamespace(id=9, notice_code="DN9", status="待发送", created_at=None),
        ])

    with patch(
        "apps.kuaizhizao.services.document_relation_service._finance_orm_ok", new=lambda: True
    ), patch.object(
        drs.DeliveryNotice, "filter", side_effect=notice_filter
    ), patch.object(
        drs.SalesDeliveryItem, "filter", return_value=_query([SimpleNamespace(id=77)])
    ), patch.object(
        drs.DeliveryNoticeItem, "filter", return_value=_query([SimpleNamespace(notice_id=5)])
    ), patch.object(
        drs.SalesReturn, "filter", return_value=_query([])
    ), patch.object(
        drs.OQCInspection, "filter", return_value=_query([])
    ), patch(
        "apps.kuaizhizao.services.inspection_policy_service._shipment_notice_ids_for_sales_delivery",
        new=AsyncMock(return_value=[]),
    ), patch.object(
        drs, "Receivable", new=SimpleNamespace(filter=lambda **kwargs: _query([]))
    ), patch.object(
        DocumentRelationService, "_freight_orders_for_source", new=AsyncMock(return_value=[])
    ), patch.object(
        DocumentRelationService, "_after_sales_for_sales_delivery", new=AsyncMock(return_value=[])
    ):
        downstream = asyncio.run(DocumentRelationService()._get_sales_delivery_downstream(1, 11))

    notice_ids = [row["document_id"] for row in downstream if row["document_type"] == "delivery_notice"]
    assert notice_ids == [5, 9]


def test_sales_return_from_delivery_carries_dual_quantity_and_partner_snapshot():
    """销售出库→销售退货：退货行的副数量（按退货量缩放）与往来料号读原出库行。"""
    from apps.kuaizhizao.services.warehouse_service import SalesReturnService
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    delivery = SimpleNamespace(
        id=11, delivery_code="CK1", status="已出库", customer_id=1, customer_name="甲客户",
        sales_order_id=3, sales_order_code="SO1",
    )
    delivery_item = SimpleNamespace(
        id=77, sales_order_item_id=21, tax_rate=Decimal("13"), delivery_quantity=Decimal("10"),
        aux_quantity=Decimal("100"), aux_unit="箱", unit_conversion_rate=Decimal("10"),
        partner_material_code="C-10", partner_material_name="客户料名", material_model="X10",
        is_gift=True, variant_attributes={"color": "red"},
    )
    preview = SimpleNamespace(lines=[
        SimpleNamespace(
            sales_delivery_item_id=77, material_id=10, material_code="M10", material_name="物料十",
            material_spec=None, material_unit="件", batch_number=None, unit_price=Decimal("5"),
            source_pending_quantity=Decimal("10"),
        )
    ])
    create_return = AsyncMock(return_value=SimpleNamespace(id=2, return_code="SR1"))

    with patch.object(
        SalesReturnService, "get_sales_delivery_return_preview", new=AsyncMock(return_value=preview)
    ), patch.object(
        SalesDelivery, "get_or_none", new=AsyncMock(return_value=delivery)
    ), patch.object(
        SalesDeliveryItem, "get_or_none", new=AsyncMock(return_value=delivery_item)
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id",
        new=AsyncMock(return_value="一仓"),
    ), patch.object(
        SalesReturnService, "create_sales_return", new=create_return
    ), patch(
        "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService.create_relation",
        new=AsyncMock(),
    ):
        asyncio.run(
            SalesReturnService().pull_from_sales_delivery(
                1, 11, created_by=1, warehouse_id=9,
                return_quantities={77: 4}, return_code=None,
            )
        )

    return_create = create_return.await_args.kwargs["return_data"]
    line = return_create.items[0]
    assert line.return_quantity == 4
    # 退 4 / 出库 10：副数量 100 × 4 / 10 = 40
    assert line.aux_quantity == Decimal("40") and line.aux_unit == "箱"
    assert line.unit_conversion_rate == Decimal("10")
    assert line.partner_material_code == "C-10" and line.material_model == "X10"
    assert line.sales_order_item_id == 21
    # 来源出库行是赠品：退货行带上赠品标记（建单时金额落 0，不生成红字应收）
    assert line.is_gift is True
    assert line.variant_attributes == {"color": "red"}, "属性随出库行带到退货行"


# ---------------------------------------------------------------- 销售合同 → 销售订单

def test_contract_to_order_carries_exchange_rate_attachments_and_line_snapshots():
    contract = SimpleNamespace(
        id=8,
        contract_code="SC1",
        contract_type=SalesContractService.CONTRACT_TYPE_FRAMEWORK,
        enter_line_items=True,
        customer_id=1,
        customer_name="甲客户",
        customer_contact=None,
        customer_phone=None,
        contract_date=date(2026, 12, 1),
        price_type="tax_inclusive",
        currency_code="USD",
        exchange_rate=Decimal("7.1000"),
        salesman_id=5,
        salesman_name="销售员",
        shipping_address=None,
        shipping_method=None,
        payment_terms=None,
        term_group_id=None,
        contract_terms=None,
        notes=None,
        attachments=[{"name": "合同附件.pdf"}],
        project_name="项目丙",
    )
    item = SimpleNamespace(
        id=41, line_no=3, material_id=10, material_code="M10", material_name="物料十",
        material_spec=None, material_model="X1", partner_material_code="C-10",
        partner_material_name="客户料名", material_unit="件", contract_quantity=Decimal("10"),
        released_quantity=Decimal("0"), unit_price=Decimal("100"), tax_rate=Decimal("13"),
        total_amount=Decimal("1130"), variant_attributes=None,
        attachments=[{"name": "合同行附件.pdf"}], delivery_date=date(2026, 12, 15),
        notes=None,
    )

    with patch.object(
        SalesContractService, "_get_contract_checked", new=AsyncMock(return_value=contract)
    ), patch.object(
        SalesContractService,
        "_contract_capability_context",
        new=lambda self, contract, items: {
            "has_items": True, "has_releasable_items": True, "remaining_amount": Decimal("9999"),
        },
    ), patch.object(
        SalesContractService,
        "_resolve_release_plan",
        # 原实现是同步静态方法：直接给 (计划行, 行数量映射, 订单数量, 订单金额)
        new=lambda *a, **k: ([(item, Decimal("4"))], {41: Decimal("4")}, Decimal("4"), Decimal("452")),
    ), patch.object(
        SalesContractService, "_validate_release_capacity", new=AsyncMock()
    ), patch.object(
        SalesContractService, "_allocate_release_discount", new=lambda *a, **k: Decimal("0")
    ), patch(
        "infra.services.business_config_service.BusinessConfigService.get_amount_decimal_places",
        new=AsyncMock(return_value=2),
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.SalesContractItem",
        new=SimpleNamespace(filter=lambda **kwargs: _query([item])),
    ), patch(
        "apps.kuaizhizao.services.sales_contract_service.assert_sales_contract_capability",
        new=lambda *a, **k: None,
    ):
        _contract, _items, so_create = asyncio.run(
            SalesContractService().build_sales_order_create_from_sales_contract(1, 8)
        )

    assert so_create.exchange_rate == Decimal("7.1000")
    assert so_create.attachments == [{"name": "合同附件.pdf"}]
    assert so_create.project_name == "项目丙", "项目名称随合同释放带到订单"
    line = so_create.items[0]
    assert line.attachments == [{"name": "合同行附件.pdf"}], "行附件随合同行带到订单行"
    assert line.line_no == 3
    assert line.material_model == "X1"
    assert line.partner_material_code == "C-10"
    assert line.required_quantity == Decimal("4")


# ---------------------------------------------------------------- 销售变更单生效

def _change_doc_and_items() -> tuple[SimpleNamespace, List[SimpleNamespace]]:
    doc = SimpleNamespace(
        id=9, source_order_id=3, status="audited", header_changes=None,
        applied_at=None, save=AsyncMock(),
    )
    items = [
        # 新增行：税率取变更行自己（13），不再写死 0；副数量读变更行的变更后副数量与副单位；
        # 赠品标记 / 变体属性随变更行落到新订单行（赠品行金额为 0）
        SimpleNamespace(
            change_type=OrderChangeLineType.LINE_ADD.value, source_item_id=None,
            after_quantity=Decimal("2"), after_unit_price=Decimal("100"),
            after_delivery_date=date(2026, 12, 20), material_id=10, material_code="M10",
            material_name="物料十", material_spec=None, material_unit="件",
            tax_rate=Decimal("13"), notes="新增行备注",
            after_aux_quantity=Decimal("6"), after_aux_unit="箱",
            after_is_gift=True, after_variant_attributes={"color": "red"},
            material_model="X10", partner_material_code="C-ADD", partner_material_name=None,
        ),
        # 改行：数量与税率都改，生效要回写到订单行；副数量填了变更后值才改订单行
        SimpleNamespace(
            change_type=OrderChangeLineType.QUANTITY.value, source_item_id=21,
            after_quantity=Decimal("5"), after_unit_price=Decimal("100"),
            after_delivery_date=date(2026, 12, 22), material_id=None, material_code=None,
            material_name=None, material_spec=None, material_unit=None,
            tax_rate=Decimal("9"), notes=None,
            after_aux_quantity=Decimal("50"), after_aux_unit=None,
            after_is_gift=None, after_variant_attributes=None,
            material_model=None, partner_material_code="C-10", partner_material_name="客户料名",
        ),
    ]
    return doc, items


def test_change_apply_writes_tax_rate_and_continues_line_no():
    doc, change_items = _change_doc_and_items()
    order = SimpleNamespace(
        id=3, delivery_date=date(2026, 12, 30), price_type="tax_inclusive",
        customer_order_no="PO-1", total_amount=Decimal("0"), total_quantity=Decimal("0"),
        save=AsyncMock(),
    )
    order_line = SimpleNamespace(
        id=21, order_quantity=Decimal("3"), unit_price=Decimal("100"),
        delivery_date=date(2026, 12, 10), delivered_quantity=Decimal("0"),
        tax_rate=Decimal("13"), is_gift=False, total_amount=Decimal("339"),
        aux_quantity=Decimal("30"), save=AsyncMock(),
    )
    created: List[dict] = []

    async def _create(**kwargs):
        created.append(kwargs)
        return SimpleNamespace(id=len(created))

    with patch.object(
        SalesOrderChangeOrder, "get_or_none", new=AsyncMock(return_value=doc)
    ), patch(
        "apps.kuaizhizao.services.sales_order_change_service.assert_sales_order_change_capability",
        new=lambda *a, **k: None,
    ), patch.object(
        SalesOrder, "get_or_none", new=AsyncMock(return_value=order)
    ), patch.object(
        SalesOrder, "get", new=AsyncMock(return_value=SimpleNamespace(
            total_quantity=Decimal("7"), total_amount=Decimal("790"),
        )),
    ), patch(
        "apps.kuaizhizao.services.sales_order_change_service.SalesOrderChangeItem",
        new=SimpleNamespace(filter=lambda **kwargs: _query(change_items)),
    ), patch.object(
        SalesOrderItem, "create", new=_create
    ), patch.object(
        SalesOrderItem, "get_or_none", new=AsyncMock(return_value=order_line)
    ), patch.object(
        SalesOrderItem, "filter", return_value=_query([{"line_no": 4}])
    ), patch.object(
        SalesOrderService, "_sync_sales_order_header_from_items", new=AsyncMock()
    ), patch.object(
        SalesOrderService, "_sync_demand_if_exists", new=AsyncMock()
    ), patch.object(
        SalesOrderChangeService, "get_user_info", new=AsyncMock(return_value={"name": "操作员"})
    ), patch.object(
        SalesOrderChangeService, "_to_detail", new=AsyncMock(return_value="ok")
    ), patch(
        "apps.kuaizhizao.services.sales_order_change_service.in_transaction",
        new=lambda *a, **k: _FakeTx(),
    ):
        asyncio.run(SalesOrderChangeService().apply(1, 9, operator_id=1))

    added = created[0]
    assert added["tax_rate"] == Decimal("13")
    assert added["line_no"] == 5, "新增行行号接着原订单最大行号往下编"
    assert added["notes"] == "新增行备注"
    # 新增行的副数量 / 副单位 / 往来料号读变更行（没有来源订单行可沿用）
    assert added["aux_quantity"] == Decimal("6") and added["aux_unit"] == "箱"
    assert added["material_model"] == "X10" and added["partner_material_code"] == "C-ADD"
    # 新增行勾了赠品：带赠品标记与变体属性落到订单行，行金额为 0
    assert added["is_gift"] is True
    assert added["variant_attributes"] == {"color": "red"}
    assert added["total_amount"] == Decimal("0")
    # 改行：税率回写订单行，行金额按新数量重算（含税：5 × 100）；副数量按变更后值回写
    assert order_line.tax_rate == Decimal("9")
    assert order_line.order_quantity == Decimal("5")
    assert order_line.total_amount == Decimal("500.00")
    assert order_line.aux_quantity == Decimal("50")
    assert order_line.save.await_count == 1
    assert order.total_amount == Decimal("790"), "表头合计取销售订单明细汇总入口的结果"
    assert doc.status == OrderChangeApplyStatus.APPLIED.value


def test_sales_change_new_line_gift_stored_with_zero_amount():
    """变更单新增行勾了赠品：变更行金额为 0，赠品标记与变体属性落在变更行上；
    新增行没带单位 / 编码时取物料主数据的基础单位 / 主编码（此前落空单位，生效后订单行没有单位）。"""
    from apps.kuaizhizao.schemas.order_change import OrderChangeItemCreate
    from apps.kuaizhizao.services.sales_order_change_service import SalesOrderChangeService
    from apps.master_data.models.material import Material

    order = SimpleNamespace(id=3, customer_id=1)
    payload = [
        OrderChangeItemCreate(
            change_type=OrderChangeLineType.LINE_ADD.value, material_id=10, material_code="M10",
            material_name="物料十", material_unit="件", tax_rate=Decimal("13"),
            before_quantity=Decimal("0"), after_quantity=Decimal("2"),
            before_unit_price=Decimal("0"), after_unit_price=Decimal("0"),
            after_is_gift=True, after_variant_attributes={"color": "red"},
        ),
        # 第二行不带单位与编码：取物料主数据
        OrderChangeItemCreate(
            change_type=OrderChangeLineType.LINE_ADD.value, material_id=11,
            material_name="物料十一", tax_rate=Decimal("13"),
            before_quantity=Decimal("0"), after_quantity=Decimal("1"),
            before_unit_price=Decimal("0"), after_unit_price=Decimal("5"),
        ),
    ]

    with patch.object(
        SalesOrderItem, "filter", return_value=_query([])
    ), patch.object(
        Material, "filter", return_value=_query([SimpleNamespace(id=11, base_unit="台", main_code="M11-MAIN", code=None)])
    ), patch(
        "apps.kuaizhizao.services.sales_order_change_service.resolve_line_material_snapshots",
        new=AsyncMock(return_value={}),
    ):
        rows, _before_qty, after_qty, _before_amt, after_amt, _line_types = asyncio.run(
            SalesOrderChangeService()._build_items_from_payload(1, order, payload)
        )

    assert rows[0]["after_is_gift"] is True
    assert rows[0]["after_variant_attributes"] == {"color": "red"}
    assert rows[0]["after_amount"] == Decimal("0")
    assert rows[0]["material_unit"] == "件" and rows[0]["material_code"] == "M10", "行上带了用行上的"
    assert after_qty == Decimal("3") and after_amt == Decimal("5")
    assert rows[1]["material_unit"] == "台" and rows[1]["material_code"] == "M11-MAIN"
    assert rows[1]["after_is_gift"] is False and rows[1]["after_amount"] == Decimal("5")


def test_change_update_keeps_dates_unless_sent_and_accepts_change_date_in_approval_edit():
    """页面每次保存都带申请日期：没传沿用原值（原先计划生效日期每次保存都被清空）；
    审核中编辑时申请日期必须在可编辑字段内，否则整单保存被拦。"""
    from apps.kuaizhizao.constants import DocumentStatus
    from apps.kuaizhizao.schemas.order_change import SalesOrderChangeUpdate
    from core.config.audit_editable_fields import is_field_editable

    doc = SimpleNamespace(
        id=9, source_order_id=3, status=DocumentStatus.DRAFT.value, deleted_at=None,
        change_date=date(2026, 12, 1), effective_date=date(2026, 12, 15),
        header_changes=None, attachments=None, save=AsyncMock(),
    )
    created: List[dict] = []

    async def _create(**kwargs):
        created.append(kwargs)
        return SimpleNamespace(id=len(created))

    async def _build_items(*_args, **_kwargs):
        return [{"line_no": 1}], Decimal("1"), Decimal("2"), Decimal("0"), Decimal("0"), set()

    item_model = SimpleNamespace(
        filter=lambda **kwargs: _query([]),
        create=_create,
    )

    item = {
        "id": 91, "line_no": 1, "source_item_id": 21, "change_type": "QUANTITY",
        "after_quantity": Decimal("5"), "after_unit_price": Decimal("100"), "tax_rate": Decimal("9"),
    }
    common_patches = [
        patch.object(SalesOrderChangeOrder, "get_or_none", new=AsyncMock(return_value=doc)),
        patch(
            "apps.kuaizhizao.services.sales_order_change_service.assert_sales_order_change_capability",
            new=lambda *a, **k: None,
        ),
        patch.object(SalesOrder, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=3))),
        patch.object(SalesOrderChangeService, "_build_items_from_payload", new=_build_items),
        patch.object(SalesOrderChangeService, "get_user_info", new=AsyncMock(return_value={"name": "操作员"})),
        patch.object(SalesOrderChangeService, "_to_detail", new=AsyncMock(return_value="ok")),
        patch("apps.kuaizhizao.services.sales_order_change_service.in_transaction", new=lambda *a, **k: _FakeTx()),
        patch("apps.kuaizhizao.services.sales_order_change_service.SalesOrderChangeItem", new=item_model),
    ]

    def _run_update(payload: SalesOrderChangeUpdate, **kwargs: Any) -> None:
        service = SalesOrderChangeService()
        service.business_config_service = SimpleNamespace(
            check_audit_required=AsyncMock(return_value=True)
        )
        with ExitStack() as stack:
            for context in common_patches:
                stack.enter_context(context)
            asyncio.run(service.update_change_order(1, 9, payload, updated_by=1, **kwargs))

    # 草稿保存：只带申请日期，不带计划生效日期
    doc.status = DocumentStatus.DRAFT.value
    _run_update(SalesOrderChangeUpdate(
        change_reason="改数量", change_date=date(2026, 12, 2), items=[item],
    ))
    assert doc.change_date == date(2026, 12, 2)
    assert doc.effective_date == date(2026, 12, 15), "没传计划生效日期不得清空"

    # 审核中编辑（无节点级配置）：页面带的字段必须都在默认可编辑目录里
    doc.status = DocumentStatus.PENDING_REVIEW.value
    _run_update(
        SalesOrderChangeUpdate(change_reason="改数量", change_date=date(2026, 12, 3), items=[item]),
        approval_edit_context={"editable_fields": None},
    )
    assert doc.change_date == date(2026, 12, 3)
    assert is_field_editable("sales_order_change", "change_date") is True


# ---------------------------------------------------------------- 销售退货确认入库

def test_sales_return_confirm_posts_stock_by_line_warehouse():
    from apps.kuaizhizao.services.inventory_service import InventoryService
    from apps.kuaizhizao.services.warehouse_service import SalesReturnService

    return_obj = SimpleNamespace(
        id=2, review_status="草稿", return_time=None, return_code="SR1", customer_id=1,
        total_amount=Decimal("0"),
    )
    rows = [
        SimpleNamespace(
            id=1, material_id=10, material_name="物料十", material_code="M10",
            return_quantity=Decimal("2"), warehouse_id=11, warehouse_name="一仓",
            batch_number=None, serial_numbers=None, location_id=None, location_code=None,
        ),
        SimpleNamespace(
            id=2, material_id=11, material_name="物料十一", material_code="M11",
            return_quantity=Decimal("1"), warehouse_id=12, warehouse_name="二仓",
            batch_number=None, serial_numbers=None, location_id=None, location_code=None,
        ),
    ]
    material = SimpleNamespace(batch_managed=False, serial_managed=False)
    increase = AsyncMock()

    with patch.object(
        SalesReturnService, "get_user_name", new=AsyncMock(return_value="入库人")
    ), patch.object(
        SalesReturnService, "_sync_sales_return_header_totals",
        new=AsyncMock(return_value=(Decimal("3"), Decimal("0"))),
    ), patch.object(
        SalesReturnService, "get_sales_return_by_id", new=AsyncMock(return_value="ok")
    ), patch(
        "apps.kuaizhizao.services.warehouse_service.SalesReturn",
        new=SimpleNamespace(
            get_or_none=AsyncMock(return_value=return_obj),
            get=AsyncMock(return_value=return_obj),
            filter=lambda **kwargs: _query([]),
        ),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service.SalesReturnItem",
        new=SimpleNamespace(filter=lambda **kwargs: _query(rows)),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._hydrate_item_material_snapshot",
        new=AsyncMock(),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service.in_transaction",
        new=lambda *a, **k: _FakeTx(),
    ), patch(
        "apps.master_data.models.material.Material.get_or_none",
        new=AsyncMock(return_value=material),
    ), patch(
        "infra.services.business_config_service.BusinessConfigService.check_audit_required",
        new=AsyncMock(return_value=False),
    ), patch(
        "apps.kuaizhizao.services.document_action_policy.sales_return.assert_sales_return_capability",
        new=lambda *a, **k: None,
    ), patch.object(
        InventoryService, "_increase_stock_no_atomic", new=increase
    ):
        asyncio.run(SalesReturnService().confirm_return(1, 2, confirmed_by=1))

    assert increase.await_count == 2
    warehouses = [call.kwargs["warehouse_id"] for call in increase.await_args_list]
    assert warehouses == [11, 12], "按行退货仓过账，表头仓不再参与"


# ---------------------------------------------------------------- 销售退货行价格（建议项：建单落价）

def _return_line_create(**overrides: Any) -> Any:
    from apps.kuaizhizao.schemas.warehouse import SalesReturnItemCreate

    data: dict = {
        "material_id": 10, "material_code": "M10", "material_name": "物料十", "material_unit": "件",
        "return_quantity": 2, "unit_price": 0, "total_amount": 0,
    }
    data.update(overrides)
    return SalesReturnItemCreate(**data)


def test_sales_return_line_pricing_resolved_when_saved():
    """退货行单价与赠品标记在保存时落行：没填单价取来源出库行、再来源订单行；赠品退回金额为 0。"""
    from apps.kuaizhizao.services.warehouse_service import SalesReturnService

    resolve = SalesReturnService._resolve_sales_return_line_pricing
    delivery_item = SimpleNamespace(unit_price=Decimal("80"), is_gift=False)
    gift_delivery_item = SimpleNamespace(unit_price=Decimal("80"), is_gift=True)
    order_item = SimpleNamespace(unit_price=Decimal("60"), is_gift=False)

    price, is_gift, amount = resolve(
        _return_line_create(), source_delivery_item=delivery_item, source_order_item=order_item
    )
    assert (price, is_gift, amount) == (Decimal("80"), False, Decimal("160.00"))
    # 行上填了单价以行为准，不被来源行覆盖
    assert resolve(_return_line_create(unit_price=70), source_delivery_item=delivery_item)[0] == Decimal("70")
    # 没有出库行时取订单行
    assert resolve(_return_line_create(), source_order_item=order_item)[0] == Decimal("60")
    # 赠品退回：页面按数量×单价算出的金额不采用，金额为 0，单价留参考价
    price, is_gift, amount = resolve(
        _return_line_create(total_amount=160), source_delivery_item=gift_delivery_item
    )
    assert (price, is_gift, amount) == (Decimal("80"), True, Decimal("0"))
    # 没有来源行、行上传了赠品标记：以行为准
    assert resolve(_return_line_create(unit_price=50, is_gift=True))[2] == Decimal("0")


def test_sales_return_create_prices_lines_and_inherits_header_logistics():
    """手工建退货：行单价建单时从来源出库行带入并落行、赠品行金额为 0、表头合计由明细派生；
    退货方式 / 退货地址从来源出库单带入。"""
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem
    from apps.kuaizhizao.schemas.warehouse import SalesReturnCreate
    from apps.kuaizhizao.services.warehouse_service import SalesReturn, SalesReturnItem, SalesReturnService

    delivery = SimpleNamespace(
        id=11, delivery_code="CK1", sales_order_id=3, sales_order_code="SO1",
        currency_code="USD", exchange_rate=Decimal("7.1"), price_type="tax_inclusive",
        shipping_method="汽运", shipping_address="上海市某路 1 号",
        customer_contact="张三", customer_phone="13800000000",
    )
    delivery_items = [
        SimpleNamespace(
            id=77, unit_price=Decimal("80"), tax_rate=Decimal("13"), is_gift=False,
            variant_attributes={"color": "red"},
        ),
        SimpleNamespace(id=78, unit_price=Decimal("80"), tax_rate=Decimal("13"), is_gift=True),
    ]
    # 末尾要把退回头转成响应，假对象用真实模型实例（不落库）
    created = SalesReturn(
        id=2, return_code="SR1", tenant_id=1, customer_id=1, customer_name="甲客户",
        warehouse_id=9, warehouse_name="一仓",
        created_at=datetime(2026, 12, 6, 10, 0, 0), updated_at=datetime(2026, 12, 6, 10, 0, 0),
    )
    create_header = AsyncMock(return_value=created)
    bulk_create = AsyncMock()
    return_header = _CaptureUpdate()

    with patch(
        "apps.kuaizhizao.services.warehouse_service.in_transaction", new=lambda *a, **k: _FakeTx()
    ), patch.object(
        SalesReturnService, "get_user_info", new=AsyncMock(return_value={"id": 1, "name": "制单"})
    ), patch.object(
        SalesReturnService, "_enrich_return_response", new=AsyncMock(return_value="ok")
    ), patch.object(
        SalesReturn, "filter", new=lambda *a, **k: return_header
    ), patch.object(
        SalesDelivery, "get_or_none", new=AsyncMock(return_value=delivery)
    ), patch.object(
        SalesDeliveryItem, "filter", return_value=_query(delivery_items)
    ), patch.object(
        SalesOrderItem, "filter", return_value=_query([])
    ), patch.object(
        SalesReturn, "create", new=create_header
    ), patch.object(
        SalesReturnItem, "bulk_create", new=bulk_create
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._resolve_warehouse_identity",
        new=AsyncMock(return_value=(9, "一仓")),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._get_warehouse_policy_flags",
        new=AsyncMock(return_value=(False, {})),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._load_warehouse_params",
        new=AsyncMock(return_value={}),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._load_document_line_materials",
        new=AsyncMock(return_value={10: SimpleNamespace(id=10)}),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._validate_batch_serial_policy",
        new=AsyncMock(),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._resolve_line_location_pair",
        new=AsyncMock(return_value=(None, None)),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service._validate_sales_return_batch_traceability",
        new=lambda **kwargs: None,
    ), patch(
        "apps.kuaizhizao.services.document_recognition.resolve_revenue_for_downstream",
        new=AsyncMock(return_value="on_shipment"),
    ), patch(
        "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService.create_relation",
        new=AsyncMock(),
    ):
        asyncio.run(
            SalesReturnService().create_sales_return(
                1,
                SalesReturnCreate(
                    return_code="SR1", sales_delivery_id=11, customer_id=1, customer_name="甲客户",
                    warehouse_id=9, warehouse_name="一仓", status="待退货",
                    items=[
                        # 第一行不传属性：从来源出库行带入；第二行显式传属性：用传的
                        _return_line_create(sales_delivery_item_id=77),
                        _return_line_create(
                            sales_delivery_item_id=78, total_amount=160,
                            variant_attributes={"size": "L"},
                        ),
                    ],
                ),
                created_by=1,
                skip_manual_create_auto_submit=True,
            )
        )

    header = create_header.await_args.kwargs
    # 退货方式 / 退货地址、币种 / 汇率、客户联系人 / 电话随来源出库单带入
    assert header["shipping_method"] == "汽运" and header["shipping_address"] == "上海市某路 1 号"
    assert header["currency_code"] == "USD" and header["exchange_rate"] == Decimal("7.1")
    assert header["customer_contact"] == "张三" and header["customer_phone"] == "13800000000"
    # 表头合计由明细派生：数量 2+2，金额 2×80 + 赠品 0
    assert header["total_quantity"] == Decimal("4") and header["total_amount"] == Decimal("160.00")
    # 表头未税金额 / 税额由退货行拆分汇总：160 含税 13% 拆成 141.59 + 18.41，赠品行 0
    assert return_header.updates == [
        {"untaxed_amount": Decimal("141.59"), "tax_amount": Decimal("18.41")}
    ]

    rows = bulk_create.await_args.args[0]
    assert [(r.unit_price, r.is_gift, r.total_amount) for r in rows] == [
        (Decimal("80"), False, Decimal("160.00")),
        (Decimal("80"), True, Decimal("0")),
    ]
    assert [r.variant_attributes for r in rows] == [{"color": "red"}, {"size": "L"}], "属性随来源出库行带到退货行"


def test_logistics_kwargs_prefers_request_then_sources():
    """表头物流组的写路径继承：请求体传了非空值用请求体的；没传（建单时空值也算没传）按顺序取来源单据；
    保存时显式传了的字段以请求体为准。"""
    from apps.kuaizhizao.utils.document_logistics_carry import logistics_kwargs
    from apps.kuaizhizao.schemas.warehouse import SalesDeliveryUpdate

    delivery = SimpleNamespace(customer_contact="张三", customer_phone="138", customer_order_no=None)
    order = SimpleNamespace(customer_contact="李四", customer_phone=None, customer_order_no="PO-1")

    # 建单：请求体联系人显式传空 → 仍从来源带入；电话取来源出库单；客户订单号出库单没有，落到订单
    blank_contact = SalesDeliveryUpdate(customer_contact="")
    assert logistics_kwargs(
        blank_contact, delivery, order, fields=("customer_contact", "customer_phone", "customer_order_no")
    ) == {"customer_contact": "张三", "customer_phone": "138", "customer_order_no": "PO-1"}

    # 建单：请求体传了非空值用请求体的
    provided = SalesDeliveryUpdate(customer_contact="王五", customer_order_no="PO-9")
    assert logistics_kwargs(
        provided, delivery, order, fields=("customer_contact", "customer_phone", "customer_order_no")
    ) == {"customer_contact": "王五", "customer_phone": "138", "customer_order_no": "PO-9"}

    # 保存：显式传空的联系人以请求体为准（可清空），没传的字段才从来源带入
    assert logistics_kwargs(
        blank_contact, delivery, order, fields=("customer_contact", "customer_phone"),
        inherit_when_blank=False,
    ) == {"customer_phone": "138"}

    # 来源都没有：不返回该字段
    assert logistics_kwargs(SalesDeliveryUpdate(), None, fields=("carrier",)) == {}


def test_sales_return_header_totals_recalculate_from_line_values_only():
    """确认前重算头表：只读行上单价，零价行不再回查出库行 / 订单行；赠品行金额落为 0。"""
    from apps.kuaizhizao.services.warehouse_service import SalesReturnService

    zero_price_line = SimpleNamespace(
        id=1, return_quantity=Decimal("2"), unit_price=Decimal("0"), total_amount=Decimal("0"),
        is_gift=False, sales_delivery_item_id=77, sales_order_item_id=21, save=AsyncMock(),
    )
    gift_line = SimpleNamespace(
        id=2, return_quantity=Decimal("1"), unit_price=Decimal("80"), total_amount=Decimal("80.00"),
        is_gift=True, sales_delivery_item_id=78, sales_order_item_id=None, save=AsyncMock(),
    )

    with patch(
        "apps.kuaizhizao.services.warehouse_service.SalesReturnItem",
        new=SimpleNamespace(filter=lambda **kwargs: _query([zero_price_line, gift_line])),
    ), patch(
        "apps.kuaizhizao.services.warehouse_service.SalesReturn",
        new=SimpleNamespace(filter=lambda **kwargs: _query([])),
    ), patch(
        "infra.services.business_config_service.BusinessConfigService.get_amount_decimal_places",
        new=AsyncMock(return_value=2),
    ):
        total_quantity, total_amount = asyncio.run(
            SalesReturnService()._sync_sales_return_header_totals(1, 2, persist=True)
        )

    assert (total_quantity, total_amount) == (Decimal("3"), Decimal("0"))
    # 零价行保持行上值，没有被回填
    assert zero_price_line.unit_price == Decimal("0") and zero_price_line.save.await_count == 0
    assert gift_line.total_amount == Decimal("0") and gift_line.save.await_count == 1


def test_customer_outbound_batch_option_keeps_price_tax_and_gift():
    """手工建退货选批号：响应 schema 必须带出库行的单价 / 税率 / 赠品标记（缺了会在接口序列化时被丢掉）。"""
    from apps.kuaizhizao.schemas.warehouse import CustomerOutboundBatchOption

    option = CustomerOutboundBatchOption.model_validate({
        "batch_number": "B1", "sales_delivery_id": 11, "sales_delivery_code": "CK1",
        "sales_delivery_item_id": 77, "material_id": 10, "material_code": "M10", "material_name": "物料十",
        "delivery_quantity": 10, "returned_quantity": 0, "returnable_quantity": 10,
        "unit_price": 80.0, "tax_rate": 13.0, "is_gift": True,
        "variant_attributes": {"color": "red"},
    })
    dumped = option.model_dump()
    assert dumped["unit_price"] == 80.0
    assert dumped["tax_rate"] == 13.0
    assert dumped["is_gift"] is True
    assert dumped["variant_attributes"] == {"color": "red"}


# ---------------------------------------------------------------- 业务员 / 部门快照

def test_staff_snapshot_prefers_request_then_source_then_creator():
    """业务员 / 部门四字段：请求体显式传了的用请求体的，否则取来源单据；
    空白建单回填制单人，部门取制单人所在部门（列表「我的」按销售员口径过滤）。"""
    from apps.kuaizhizao.schemas.shipment_notice import ShipmentNoticeCreate
    from apps.kuaizhizao.utils.document_staff_snapshot import (
        resolve_staff_snapshot_for_create,
        staff_snapshot_kwargs,
    )

    order = SimpleNamespace(salesman_id=5, salesman_name="销售员", department_id=2, department_name="销售部")
    assert staff_snapshot_kwargs(order) == {
        "salesman_id": 5, "salesman_name": "销售员", "department_id": 2, "department_name": "销售部",
    }

    # 只传了业务员 id：业务员用传的（姓名没传不编），部门仍取来源订单
    partial = ShipmentNoticeCreate(
        sales_order_id=3, sales_order_code="SO1", customer_id=1, customer_name="甲客户", salesman_id=9,
    )
    snapshot = asyncio.run(
        resolve_staff_snapshot_for_create(data=partial, source=order, created_by=7, created_by_name="制单")
    )
    assert snapshot == {"salesman_id": 9, "salesman_name": None, "department_id": 2, "department_name": "销售部"}

    blank = ShipmentNoticeCreate(
        sales_order_id=3, sales_order_code="SO1", customer_id=1, customer_name="甲客户",
    )
    with patch(
        "apps.kuaizhizao.utils.document_staff_snapshot.resolve_department_snapshot",
        new=AsyncMock(return_value={"department_id": 4, "department_name": "仓储部"}),
    ) as department_lookup:
        snapshot = asyncio.run(
            resolve_staff_snapshot_for_create(data=blank, source=None, created_by=7, created_by_name="制单")
        )
    assert snapshot == {"salesman_id": 7, "salesman_name": "制单", "department_id": 4, "department_name": "仓储部"}
    # 取部门时先看业务员（这里就是制单人），再看制单人
    assert department_lookup.await_args.kwargs["staff_user_id"] == 7


def test_department_snapshot_uses_master_name_and_users_department():
    """部门快照：传了部门名称取部门主数据（不存在直接报错）；没传取业务员所在部门，再取制单人所在部门。"""
    from apps.kuaizhizao.utils.document_staff_snapshot import resolve_department_snapshot
    from core.models.department import Department
    from infra.exceptions.exceptions import ValidationError
    from infra.models.user import User

    class _UserQuery(_Q):
        def values_list(self, *fields, flat=False):
            return _Await([tuple(getattr(r, f) for f in fields) for r in self._rows])

    departments = {2: SimpleNamespace(id=2, name="销售部"), 4: SimpleNamespace(id=4, name="仓储部")}
    users = [SimpleNamespace(id=5, department_id=2), SimpleNamespace(id=7, department_id=4), SimpleNamespace(id=8, department_id=None)]

    async def _get_department(**kwargs):
        return departments.get(kwargs.get("id"))

    with patch.object(Department, "get_or_none", new=_get_department), patch.object(
        User, "filter", return_value=_UserQuery(users)
    ):
        explicit = asyncio.run(resolve_department_snapshot(department_id=4, staff_user_id=5))
        assert explicit == {"department_id": 4, "department_name": "仓储部"}
        by_salesman = asyncio.run(
            resolve_department_snapshot(department_id=None, staff_user_id=5, fallback_user_id=7)
        )
        assert by_salesman == {"department_id": 2, "department_name": "销售部"}
        # 业务员用户没有部门：取制单人所在部门
        by_creator = asyncio.run(
            resolve_department_snapshot(department_id=None, staff_user_id=8, fallback_user_id=7)
        )
        assert by_creator == {"department_id": 4, "department_name": "仓储部"}
        nobody = asyncio.run(resolve_department_snapshot(department_id=None, staff_user_id=None))
        assert nobody == {"department_id": None, "department_name": None}
        with pytest.raises(ValidationError):
            asyncio.run(resolve_department_snapshot(department_id=99, staff_user_id=5))


def test_sales_change_order_carries_salesman_and_department_from_source_order():
    """建销售变更单：业务员 / 部门随来源订单落到变更单表头。"""
    from apps.kuaizhizao.schemas.order_change import OrderChangeItemCreate, SalesOrderChangeCreate
    from apps.kuaizhizao.models.sales_order_change_order import SalesOrderChangeItem
    from apps.master_data.models.material import Material

    order = SimpleNamespace(
        id=3, order_code="SO1", customer_id=1, customer_name="甲客户",
        salesman_id=5, salesman_name="销售员", department_id=2, department_name="销售部",
    )
    create = AsyncMock(return_value=SimpleNamespace(id=11))
    with patch.object(
        SalesOrderItem, "filter", return_value=_query([])
    ), patch.object(
        Material, "filter", return_value=_query([])
    ), patch(
        "apps.kuaizhizao.services.sales_order_change_service.resolve_line_material_snapshots",
        new=AsyncMock(return_value={}),
    ), patch.object(
        SalesOrderChangeItem, "create", new=AsyncMock()
    ), patch.object(
        SalesOrderChangeOrder, "create", new=create
    ), patch.object(
        SalesOrderChangeService, "get_user_info", new=AsyncMock(return_value={"id": 1, "name": "制单"})
    ), patch.object(
        SalesOrderChangeService, "_to_detail", new=AsyncMock(return_value="ok")
    ), patch(
        "apps.kuaizhizao.services.sales_order_change_service.in_transaction",
        new=lambda *a, **k: _FakeTx(),
    ):
        asyncio.run(
            SalesOrderChangeService().create_change_order(
                1,
                SalesOrderChangeCreate(
                    source_order_id=3, change_reason="客户新增一行", change_date=date(2026, 12, 6),
                    items=[
                        OrderChangeItemCreate(
                            change_type=OrderChangeLineType.LINE_ADD.value, material_id=10, material_code="M10",
                            material_name="物料十", material_unit="件", tax_rate=Decimal("13"),
                            before_quantity=Decimal("0"), after_quantity=Decimal("1"),
                            before_unit_price=Decimal("0"), after_unit_price=Decimal("5"),
                        ),
                    ],
                ),
                created_by=1,
                prefilled_code="XSBG1",
                prefilled_version=1,
                prefilled_order=order,
            )
        )

    kwargs = create.await_args.kwargs
    assert (kwargs["salesman_id"], kwargs["salesman_name"]) == (5, "销售员")
    assert (kwargs["department_id"], kwargs["department_name"]) == (2, "销售部")


# ---------------------------------------------------------------- 销售出库行：赠品标记 / 参考价 / 属性随来源行

def test_sales_delivery_create_inherits_gift_ref_and_variant_from_source_line():
    """建出库：行上传了赠品标记 / 参考价 / 属性用传的，没传从来源通知行（没挂通知行才认订单行）带入并落行；
    带入发生在行金额重算之前，赠品行金额为 0。"""
    from apps.kuaizhizao.schemas.warehouse import SalesDeliveryItemCreate
    from apps.kuaizhizao.services.warehouse_service import SalesDeliveryService
    from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

    notice_line = SimpleNamespace(
        id=77, is_gift=True, gift_ref_unit_price=Decimal("80"),
        variant_attributes={"color": "red"},
    )
    order_line = SimpleNamespace(
        id=21, is_gift=False, gift_ref_unit_price=None, variant_attributes={"size": "L"},
    )

    def _line(**overrides: Any) -> SalesDeliveryItemCreate:
        data: dict = {
            "material_id": 10, "material_code": "M10", "material_name": "物料十",
            "material_unit": "件", "delivery_quantity": 1, "unit_price": 80,
            "tax_rate": 13, "total_amount": 80,
        }
        data.update(overrides)
        return SalesDeliveryItemCreate(**data)

    items = [
        # 挂了通知行、什么都不传：从通知行带入
        _line(shipment_notice_item_id=77),
        # 挂了通知行、显式传非赠品与属性：用传的；参考价没传仍从来源行带入
        _line(shipment_notice_item_id=77, is_gift=False, variant_attributes={"size": "S"}),
        # 显式传空字典 / 空值：等同没传，仍从来源行带入（属性标识的是发出去的是哪个配置，不能被清空）
        _line(shipment_notice_item_id=77, variant_attributes={}),
        _line(sales_order_item_id=21, variant_attributes=None),
        # 只挂订单行：从订单行带入
        _line(sales_order_item_id=21),
        # 没有来源行：保持请求体
        _line(),
    ]
    SalesDeliveryService.inherit_delivery_line_flags_from_source(items, {77: notice_line}, {21: order_line})

    assert (items[0].is_gift, items[0].gift_ref_unit_price, items[0].variant_attributes) == (
        True, Decimal("80"), {"color": "red"},
    )
    assert items[1].is_gift is False and items[1].variant_attributes == {"size": "S"}
    assert items[1].gift_ref_unit_price == Decimal("80")
    assert items[2].variant_attributes == {"color": "red"}
    assert items[3].variant_attributes == {"size": "L"}
    assert (items[4].is_gift, items[4].variant_attributes) == (False, {"size": "L"})
    assert (items[5].is_gift, items[5].gift_ref_unit_price, items[5].variant_attributes) == (
        False, None, None,
    )
    # 带入后的赠品标记参与行金额重算：赠品行金额为 0
    assert stored_sales_line_amount(
        items[0].delivery_quantity, items[0].unit_price, items[0].tax_rate,
        "tax_inclusive", is_gift=items[0].is_gift,
    ) == Decimal("0")


# ---------------------------------------------------------------- 建议项④-4：表头未税金额 / 税额由明细拆分汇总


def test_header_amount_split_follows_stored_line_amount_kind():
    """表头未税金额 / 税额：按行上已存金额与行税率逐行拆分后求和，不重算数量 × 单价。"""
    from apps.kuaizhizao.utils.sales_header_amount_split import header_amount_split

    incl_lines = [
        {"total_amount": Decimal("113.00"), "tax_rate": Decimal("13")},  # 含税 113 → 100 + 13
        {"total_amount": Decimal("0"), "tax_rate": Decimal("13")},  # 赠品行
        SimpleNamespace(total_amount=Decimal("21.20"), tax_rate=Decimal("6")),  # 含税 21.2 → 20 + 1.2
    ]
    split = {"untaxed_amount": Decimal("120.00"), "tax_amount": Decimal("14.20")}
    assert header_amount_split(incl_lines, price_type="tax_inclusive") == split
    # 报价行金额恒为价税合计，不看价类
    assert header_amount_split(incl_lines, price_type="tax_exclusive", stored="inclusive") == split

    excl_lines = [
        {"total_amount": Decimal("100.00"), "tax_rate": Decimal("13")},  # 未税 100 → 税 13
        {"total_amount": Decimal("20.00"), "tax_rate": Decimal("6")},
    ]
    assert header_amount_split(excl_lines, price_type="tax_exclusive") == {
        "untaxed_amount": Decimal("120.00"),
        "tax_amount": Decimal("14.20"),  # 13 + 1.2
    }
    # 评审行的金额列叫 amount
    assert header_amount_split(
        [{"amount": Decimal("113.00"), "tax_rate": Decimal("13")}],
        price_type="tax_inclusive",
        amount_attr="amount",
    ) == {"untaxed_amount": Decimal("100.00"), "tax_amount": Decimal("13.00")}


def test_sales_order_header_sync_writes_amount_split_from_lines():
    """订单头数量 / 金额 / 未税 / 税额都由明细汇总（不含税：100×13% 与 200×6%）。"""
    header = _CaptureUpdate(header_values={"price_type": "tax_exclusive"})
    lines = [
        SimpleNamespace(
            order_quantity=Decimal("1"), total_amount=Decimal("100.00"), tax_rate=Decimal("13")
        ),
        SimpleNamespace(
            order_quantity=Decimal("2"), total_amount=Decimal("200.00"), tax_rate=Decimal("6")
        ),
    ]
    with patch.object(
        SalesOrderItem, "filter", return_value=_query(lines)
    ), patch.object(
        SalesOrder, "filter", new=lambda *a, **k: header
    ):
        asyncio.run(SalesOrderService()._sync_sales_order_header_from_items(1, 3))

    written = header.updates[0]
    assert written["total_quantity"] == Decimal("3")
    assert written["total_amount"] == Decimal("300.00")
    assert written["untaxed_amount"] == Decimal("300.00")
    assert written["tax_amount"] == Decimal("25.00")


def test_quotation_refresh_totals_writes_amount_split():
    """报价行金额恒为价税合计：表头未税 / 税额按行税率拆分；整单优惠只影响总金额。"""
    header = _CaptureUpdate()
    quotation = SimpleNamespace(discount_amount=Decimal("10"))
    items = [
        SimpleNamespace(
            quote_quantity=Decimal("1"), total_amount=Decimal("113.00"), tax_rate=Decimal("13")
        ),
        SimpleNamespace(
            quote_quantity=Decimal("1"), total_amount=Decimal("53.00"), tax_rate=Decimal("6")
        ),
    ]
    with patch.object(
        Quotation, "get", new=AsyncMock(return_value=quotation)
    ), patch.object(
        QuotationItem, "filter", return_value=_query(items)
    ), patch.object(
        Quotation, "filter", new=lambda *a, **k: header
    ):
        asyncio.run(QuotationService()._refresh_quotation_totals(1, 5, Decimal("10")))

    written = header.updates[0]
    assert written["total_amount"] == Decimal("156"), "113 + 53 − 优惠 10"
    assert written["untaxed_amount"] == Decimal("150")
    assert written["tax_amount"] == Decimal("16")
