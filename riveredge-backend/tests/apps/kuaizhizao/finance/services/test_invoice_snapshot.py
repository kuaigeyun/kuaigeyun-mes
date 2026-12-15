"""销售 / 采购发票表头快照与明细行快照（批次 6-3）：来源单据解析、取值顺序、多张来源须一致、更新只改传了的、明细行快照、红字复制。"""

from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest

from apps.kuaizhizao.finance.services import invoice_snapshot as snap
from apps.kuaizhizao.finance.services.finance_voucher_snapshot import SourceVoucherHeader
from infra.exceptions.exceptions import BusinessLogicError

pytestmark = pytest.mark.asyncio

_D = Decimal
_MOD = "apps.kuaizhizao.finance.services.invoice_snapshot"
_ORDER = "apps.kuaizhizao.models.sales_order.SalesOrder"
_DELIVERY = "apps.kuaizhizao.models.sales_delivery.SalesDelivery"
_RECEIVABLE = "apps.kuaizhizao.finance.models.receivable.Receivable"
_CUSTOMER = "apps.master_data.models.customer.Customer"
_SUPPLIER = "apps.master_data.models.supplier.Supplier"
_PURCHASE_ORDER = "apps.kuaizhizao.models.purchase_order.PurchaseOrder"
_RECEIPT = "apps.kuaizhizao.models.purchase_receipt.PurchaseReceipt"
_PAYABLE = "apps.kuaizhizao.finance.models.payable.Payable"
_OUTSOURCE_RECEIPT = "apps.kuaizhizao.models.outsource_order_receipt.OutsourceOrderReceipt"
_OUTSOURCE_ORDER = "apps.kuaizhizao.models.outsource_order.OutsourceOrder"


def _order(**overrides):
    base = dict(
        id=501, order_code="XS202612070001", customer_order_no="PO-77", order_date=date(2026, 12, 1),
        currency_code="CNY", exchange_rate=_D("1"), department_id=3, department_name="销售部",
        salesman_id=8, salesman_name="赵业务",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _receivable(**overrides):
    base = dict(
        id=31, source_type="销售出库", source_id=61, currency_code="CNY", exchange_rate=_D("1"),
        department_id=3, department_name="销售部", salesman_id=8, salesman_name="赵业务",
        bank_account_id=2, bank_account_name="工行基本户",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _payable(**overrides):
    base = dict(
        id=21, source_type="采购入库", source_id=71, currency_code="CNY", exchange_rate=_D("1"),
        department_id=4, department_name="采购部", buyer_id=9, buyer_name="钱采购",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _customer(**overrides):
    base = dict(
        tax_registration_no="91320000MA1", invoice_bank_name="工行无锡分行", invoice_bank_account="62220000111",
        invoice_address="无锡市新吴区", invoice_phone="0510-88888888",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _supplier(**overrides):
    base = dict(
        tax_registration_no="91320500MA2", invoice_bank_name="建行苏州分行", invoice_bank_account="32100022222",
        invoice_address=None, invoice_phone=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _get_or_none(target: str, value):
    return patch(f"{target}.get_or_none", new=AsyncMock(return_value=value))


def _get_or_none_in_turn(target: str, values):
    """同一张来源表按调用顺序返回不同的单据。"""
    return patch(f"{target}.get_or_none", new=AsyncMock(side_effect=list(values)))


def _values(rows):
    """Model.filter(...) 的替身：只支持 .values(...)。"""
    return Mock(return_value=SimpleNamespace(values=AsyncMock(return_value=list(rows))))


def _site_date():
    return patch(f"{_MOD}.to_site_date", new=lambda value: value.date())


@pytest.fixture
def base_currency_cny():
    with patch(
        "apps.kuaizhizao.finance.utils.base_currency.read_tenant_base_currency",
        new=AsyncMock(return_value="CNY"),
    ):
        yield


@pytest.fixture
def no_partner_defaults():
    return patch(f"{_MOD}._partner_defaults", new=AsyncMock(return_value=SourceVoucherHeader()))


# ── 销售侧：来源单据 → 表头快照 ──


async def test_sales_order_source_carries_order_header_and_customer_invoice_profile(base_currency_cny, no_partner_defaults):
    with _get_or_none(_ORDER, _order()), _get_or_none(_CUSTOMER, _customer()), no_partner_defaults:
        snapshot = await snap.resolve_invoice_snapshot(1, kind="sales", partner_id=77, sources=[("sales_order", 501)])
    assert snapshot == {
        "currency_code": "CNY", "exchange_rate": _D("1"),
        "department_id": 3, "department_name": "销售部", "salesman_id": 8, "salesman_name": "赵业务",
        "sales_order_id": 501, "sales_order_code": "XS202612070001",
        "partner_tax_no": "91320000MA1",
        "partner_bank_info": "工行无锡分行 62220000111",
        "partner_address_phone": "无锡市新吴区 0510-88888888",
        "bank_account_id": None, "bank_account_name": None, "customer_order_no": "PO-77",
    }


async def test_explicit_request_values_win_over_source_and_master(base_currency_cny, no_partner_defaults):
    department = AsyncMock(return_value={"department_id": 5, "department_name": "华东销售部"})
    staff = AsyncMock(return_value={"operator_id": 12, "operator_name": "孙业务"})
    bank = AsyncMock(return_value="招行收款户")
    with (
        _get_or_none(_ORDER, _order()),
        _get_or_none(_CUSTOMER, _customer()),
        no_partner_defaults,
        patch(f"{_MOD}.snapshot_department_field", new=department),
        patch(f"{_MOD}.resolve_operator_snapshot", new=staff),
        patch(f"{_MOD}._bank_account_name", new=bank),
    ):
        snapshot = await snap.resolve_invoice_snapshot(
            1, kind="sales", partner_id=77, sources=[("sales_order", 501)],
            explicit={"department_id": 5, "salesman_id": 12, "partner_tax_no": " 91910000X ", "bank_account_id": 6,
                      "customer_order_no": "PO-99"},
        )
    assert (snapshot["department_id"], snapshot["department_name"]) == (5, "华东销售部")
    assert (snapshot["salesman_id"], snapshot["salesman_name"]) == (12, "孙业务")
    assert snapshot["partner_tax_no"] == "91910000X"
    assert snapshot["partner_bank_info"] == "工行无锡分行 62220000111"  # 没传的仍取客户主数据
    assert (snapshot["bank_account_id"], snapshot["bank_account_name"]) == (6, "招行收款户")
    assert snapshot["customer_order_no"] == "PO-99"
    # 部门 / 业务员 / 收款账户仍是来源单据与关联订单的口径
    assert (snapshot["sales_order_id"], snapshot["currency_code"]) == (501, "CNY")
    department.assert_awaited_once_with(5)
    staff.assert_awaited_once()
    bank.assert_awaited_once_with(6)


async def test_delivery_source_reads_its_own_header_and_links_its_order(base_currency_cny, no_partner_defaults):
    delivery = SimpleNamespace(
        id=61, sales_order_id=501, sales_order_code="XS202612070001", customer_order_no="",
        currency_code="USD", exchange_rate=_D("7.1"), department_id=None, department_name=None,
        salesman_id=None, salesman_name=None,
    )
    with (
        _get_or_none(_DELIVERY, delivery),
        _get_or_none(_ORDER, _order()),
        _get_or_none(_CUSTOMER, _customer()),
        no_partner_defaults,
    ):
        snapshot = await snap.resolve_invoice_snapshot(1, kind="sales", partner_id=77, sources=[("sales_delivery", 61)])
    assert (snapshot["currency_code"], snapshot["exchange_rate"]) == ("USD", _D("7.1"))
    assert (snapshot["department_id"], snapshot["salesman_name"]) == (3, "赵业务")  # 出库单没落的取它回链的订单
    assert (snapshot["sales_order_id"], snapshot["sales_order_code"]) == (501, "XS202612070001")
    assert snapshot["customer_order_no"] == "PO-77"


async def test_receivable_source_brings_receiving_account_and_order_link(base_currency_cny, no_partner_defaults):
    delivery = SimpleNamespace(id=61, sales_order_id=501, sales_order_code="XS202612070001")
    underlying = AsyncMock(return_value=None)
    with (
        _get_or_none(_RECEIVABLE, _receivable()),
        _get_or_none(_DELIVERY, delivery),
        _get_or_none(_CUSTOMER, _customer()),
        no_partner_defaults,
        patch(f"{_MOD}.load_receivable_source", new=underlying),
    ):
        snapshot = await snap.resolve_invoice_snapshot(1, kind="sales", partner_id=77, sources=[("receivable", 31)])
    assert (snapshot["bank_account_id"], snapshot["bank_account_name"]) == (2, "工行基本户")
    assert (snapshot["sales_order_id"], snapshot["sales_order_code"]) == (501, "XS202612070001")
    assert (snapshot["department_id"], snapshot["salesman_id"]) == (3, 8)
    underlying.assert_awaited_once_with(1, source_type="销售出库", source_id=61)


async def test_blank_register_falls_back_to_partner_master_then_base_currency(base_currency_cny):
    partner = SourceVoucherHeader(currency_code="USD", exchange_rate=_D("7.1"), staff_id=19, staff_name="李业务")
    with (
        _get_or_none(_CUSTOMER, _customer(tax_registration_no=None, invoice_bank_name=None)),
        patch(f"{_MOD}._partner_defaults", new=AsyncMock(return_value=partner)),
    ):
        usd = await snap.resolve_invoice_snapshot(1, kind="sales", partner_id=77)
    assert (usd["currency_code"], usd["exchange_rate"]) == ("USD", _D("7.1"))
    assert (usd["salesman_id"], usd["salesman_name"]) == (19, "李业务")
    assert usd["partner_tax_no"] is None
    assert usd["partner_bank_info"] == "62220000111"  # 开户行没登记时只拼账号
    assert (usd["sales_order_id"], usd["customer_order_no"]) == (None, None)

    with (
        _get_or_none(_CUSTOMER, _customer()),
        patch(f"{_MOD}._partner_defaults", new=AsyncMock(return_value=SourceVoucherHeader())),
    ):
        cny = await snap.resolve_invoice_snapshot(1, kind="sales", partner_id=77)
    assert (cny["currency_code"], cny["exchange_rate"]) == ("CNY", _D("1"))


async def test_multiple_sources_must_agree_and_mixed_currencies_are_rejected(base_currency_cny, no_partner_defaults):
    other = _receivable(id=32, department_id=5, department_name="华东销售部", bank_account_id=None)
    delivery = SimpleNamespace(id=61, sales_order_id=501, sales_order_code="XS202612070001")
    no_underlying = patch(f"{_MOD}.load_receivable_source", new=AsyncMock(return_value=None))
    with (
        _get_or_none_in_turn(_RECEIVABLE, [_receivable(), other]),
        _get_or_none(_DELIVERY, delivery),
        _get_or_none(_CUSTOMER, _customer()),
        no_partner_defaults,
        no_underlying,
    ):
        agreed = await snap.resolve_invoice_snapshot(
            1, kind="sales", partner_id=77, sources=[("receivable", 31), ("receivable", 32)]
        )
    assert (agreed["department_id"], agreed["department_name"]) == (None, None)
    assert (agreed["salesman_id"], agreed["salesman_name"]) == (8, "赵业务")
    assert (agreed["bank_account_id"], agreed["bank_account_name"]) == (None, None)

    foreign = _receivable(id=32, currency_code="USD", exchange_rate=_D("7.1"))
    with (
        _get_or_none_in_turn(_RECEIVABLE, [_receivable(), foreign]),
        _get_or_none(_DELIVERY, delivery),
        _get_or_none(_CUSTOMER, _customer()),
        no_partner_defaults,
        no_underlying,
    ):
        with pytest.raises(BusinessLogicError, match="一张销售发票的来源单据币种不一致（CNY / USD），不能合并"):
            await snap.resolve_invoice_snapshot(
                1, kind="sales", partner_id=77, sources=[("receivable", 31), ("receivable", 32)]
            )

    with (
        _get_or_none(_RECEIVABLE, _receivable()),
        _get_or_none(_DELIVERY, delivery),
        _get_or_none(_CUSTOMER, _customer()),
        no_partner_defaults,
        no_underlying,
    ):
        with pytest.raises(BusinessLogicError, match="销售发票币种 USD 与来源单据币种 CNY 不一致"):
            await snap.resolve_invoice_snapshot(
                1, kind="sales", partner_id=77, sources=[("receivable", 31)], explicit={"currency_code": "USD"}
            )
        # 来源同币种的多张单据正常合并（同一张来源重复出现只算一次）
        same = await snap.resolve_invoice_snapshot(
            1, kind="sales", partner_id=77, sources=[("receivable", 31), ("receivable", 31)]
        )
    assert (same["department_id"], same["bank_account_id"]) == (3, 2)


# ── 采购侧 ──


async def test_purchase_payable_source_links_order_via_receipt_and_reads_supplier_invoice_profile(base_currency_cny, no_partner_defaults):
    receipt = SimpleNamespace(id=71, purchase_order_id=81, purchase_order_code="CG202612060001")
    with (
        _get_or_none(_PAYABLE, _payable()),
        _get_or_none(_RECEIPT, receipt),
        _get_or_none(_SUPPLIER, _supplier()),
        no_partner_defaults,
        patch(f"{_MOD}.load_payable_source", new=AsyncMock(return_value=None)),
    ):
        snapshot = await snap.resolve_invoice_snapshot(1, kind="purchase", partner_id=66, sources=[("payable", 21)])
    assert snapshot == {
        "currency_code": "CNY", "exchange_rate": _D("1"),
        "department_id": 4, "department_name": "采购部", "buyer_id": 9, "buyer_name": "钱采购",
        "purchase_order_id": 81, "purchase_order_code": "CG202612060001",
        "partner_tax_no": "91320500MA2", "partner_bank_info": "建行苏州分行 32100022222", "partner_address_phone": None,
    }


async def test_purchase_order_link_in_request_wins_and_code_comes_from_order_master(base_currency_cny, no_partner_defaults):
    with (
        _get_or_none(_PAYABLE, _payable()),
        _get_or_none(_RECEIPT, SimpleNamespace(id=71, purchase_order_id=81, purchase_order_code="CG202612060001")),
        _get_or_none(_PURCHASE_ORDER, SimpleNamespace(id=82, order_code="CG202612060002")),
        _get_or_none(_SUPPLIER, _supplier()),
        no_partner_defaults,
        patch(f"{_MOD}.load_payable_source", new=AsyncMock(return_value=None)),
    ):
        snapshot = await snap.resolve_invoice_snapshot(
            1, kind="purchase", partner_id=66, sources=[("payable", 21)], explicit={"purchase_order_id": 82}
        )
    assert (snapshot["purchase_order_id"], snapshot["purchase_order_code"]) == (82, "CG202612060002")
    assert snapshot["buyer_id"] == 9


async def test_outsource_receipt_source_reads_outsource_order_and_supplier_default_buyer(base_currency_cny):
    partner = SourceVoucherHeader(staff_id=9, staff_name="钱采购")
    with (
        _get_or_none(_OUTSOURCE_RECEIPT, SimpleNamespace(id=91, outsource_order_id=95)),
        _get_or_none(_OUTSOURCE_ORDER, SimpleNamespace(currency="CNY", exchange_rate=_D("1"), department_id=6, department_name="委外组")),
        _get_or_none(_SUPPLIER, _supplier()),
        patch(f"{_MOD}._partner_defaults", new=AsyncMock(return_value=partner)),
    ):
        snapshot = await snap.resolve_invoice_snapshot(
            1, kind="purchase", partner_id=66, sources=[("outsource_order_receipt", 91)]
        )
    assert (snapshot["department_id"], snapshot["department_name"]) == (6, "委外组")
    assert (snapshot["buyer_id"], snapshot["buyer_name"]) == (9, "钱采购")
    assert (snapshot["purchase_order_id"], snapshot["currency_code"]) == (None, "CNY")


async def test_unknown_or_missing_source_is_ignored(base_currency_cny):
    with (
        _get_or_none(_RECEIVABLE, None),
        _get_or_none(_CUSTOMER, _customer()),
        patch(f"{_MOD}._partner_defaults", new=AsyncMock(return_value=SourceVoucherHeader())),
    ):
        snapshot = await snap.resolve_invoice_snapshot(
            1, kind="sales", partner_id=77, sources=[("receivable", 31), ("partner_statement", 5), ("receivable", None)]
        )
    assert (snapshot["department_id"], snapshot["currency_code"]) == (None, "CNY")


# ── 更新：只处理显式传了的 ──


async def test_update_touches_only_explicit_fields(base_currency_cny):
    current = SimpleNamespace(id=1, invoice_date=date(2026, 12, 7), sales_order_id=None)
    department = AsyncMock(return_value={"department_id": 5, "department_name": "华东销售部"})
    staff = AsyncMock(return_value={"operator_id": None, "operator_name": None})
    with patch(f"{_MOD}.snapshot_department_field", new=department), patch(f"{_MOD}.resolve_operator_snapshot", new=staff):
        assert await snap.resolve_invoice_snapshot_references(1, kind="sales", explicit={}, current=current) == {}
        resolved = await snap.resolve_invoice_snapshot_references(
            1, kind="sales", explicit={"department_id": 5, "salesman_id": None, "partner_tax_no": "  ", "exchange_rate": "7.2"},
            current=current,
        )
    assert resolved == {
        "department_id": 5, "department_name": "华东销售部", "salesman_id": None, "salesman_name": None,
        "partner_tax_no": None, "exchange_rate": _D("7.2"),
    }
    department.assert_awaited_once_with(5)


async def test_update_currency_must_match_linked_order(base_currency_cny):
    current = SimpleNamespace(id=1, invoice_date=date(2026, 12, 7), purchase_order_id=81)
    with (
        _get_or_none(_PURCHASE_ORDER, SimpleNamespace(id=81, order_code="CG1", currency="CNY", exchange_rate=_D("1"))),
        _get_or_none(_SUPPLIER, _supplier()),
    ):
        with pytest.raises(BusinessLogicError, match="采购发票币种 USD 与来源单据币种 CNY 不一致"):
            await snap.resolve_invoice_snapshot_references(
                1, kind="purchase", explicit={"currency_code": "USD"}, current=current
            )
        with pytest.raises(BusinessLogicError, match="采购发票币种不能为空"):
            await snap.resolve_invoice_snapshot_references(
                1, kind="purchase", explicit={"currency_code": ""}, current=current
            )
        same = await snap.resolve_invoice_snapshot_references(
            1, kind="purchase", explicit={"currency_code": "CNY"}, current=current
        )
    assert same == {"currency_code": "CNY", "exchange_rate": _D("1")}

    # 没有关联订单的发票改外币：汇率查开票日汇率（这里没有维护汇率设置，留空）
    unlinked = SimpleNamespace(id=2, invoice_date=date(2026, 12, 7), purchase_order_id=None)
    with patch(
        "apps.kuaizhizao.finance.services.exchange_rate_service.ExchangeRateService.lookup_rate",
        new=AsyncMock(return_value=(False, None, None)),
    ):
        free = await snap.resolve_invoice_snapshot_references(
            1, kind="purchase", explicit={"currency_code": "USD"}, current=unlinked
        )
    assert free == {"currency_code": "USD", "exchange_rate": None}


async def test_update_rejects_unknown_kind():
    with pytest.raises(ValueError, match="未知的发票类型"):
        await snap.resolve_invoice_snapshot_references(1, kind="ar", explicit={}, current=SimpleNamespace())
    with pytest.raises(ValueError, match="未知的发票类型"):
        await snap.resolve_invoice_snapshot(1, kind="ar", partner_id=1)


# ── 明细行快照 ──


async def test_delivery_lines_take_material_and_batch_snapshot_from_source_lines():
    rows = [
        {"id": 901, "material_id": 61, "material_code": "M-0061", "warehouse_id": 3, "warehouse_name": "成品仓",
         "location_code": "A-01", "batch_number": "B2612"},
        {"id": 902, "material_id": 62, "material_code": "M-0062", "warehouse_id": 3, "warehouse_name": "成品仓",
         "location_code": "A-02", "batch_number": None},
    ]
    head = SimpleNamespace(delivery_time=datetime(2026, 12, 7, 4, 0, tzinfo=timezone.utc))
    items = [
        {"item_name": "甲", "source_doc_type": "sales_delivery", "source_doc_id": 61, "source_line_id": 901, "notes": " 按合同开票 "},
        {"item_name": "乙", "source_doc_type": "sales_delivery", "source_doc_id": 61, "source_line_id": 902},
        {"item_name": "运费", "notes": None},
    ]
    with (
        patch("apps.kuaizhizao.models.sales_delivery_item.SalesDeliveryItem.filter", new=_values(rows)),
        _get_or_none(_DELIVERY, head),
        _site_date(),
    ):
        enriched = await snap.enrich_invoice_item_payloads(1, kind="sales", item_payloads=items)
    assert [row["line_no"] for row in enriched] == [1, 2, 3]
    assert (enriched[0]["material_id"], enriched[0]["material_code"]) == (61, "M-0061")
    assert (enriched[0]["warehouse_id"], enriched[0]["warehouse_name"]) == (3, "成品仓")
    assert (enriched[0]["location_code"], enriched[0]["batch_number"]) == ("A-01", "B2612")
    assert (enriched[0]["line_date"], enriched[0]["notes"]) == (date(2026, 12, 7), "按合同开票")
    assert (enriched[1]["batch_number"], enriched[1]["line_date"]) == (None, date(2026, 12, 7))
    assert {enriched[2]["material_id"], enriched[2]["warehouse_id"], enriched[2]["line_date"]} == {None}
    # 不改入参
    assert "line_no" not in items[0] and items[0]["notes"] == " 按合同开票 "


async def test_order_lines_carry_material_and_order_date_only():
    rows = [{"id": 7001, "material_id": 64, "material_code": "M-0064"}]
    items = [{"item_name": "丙", "source_doc_type": "sales_order", "source_doc_id": 501, "source_line_id": 7001}]
    with (
        patch("apps.kuaizhizao.models.sales_order_item.SalesOrderItem.filter", new=_values(rows)),
        _get_or_none(_ORDER, _order()),
    ):
        enriched = await snap.enrich_invoice_item_payloads(1, kind="sales", item_payloads=items)
    assert (enriched[0]["material_id"], enriched[0]["material_code"]) == (64, "M-0064")
    assert (enriched[0]["line_date"], enriched[0]["warehouse_id"]) == (date(2026, 12, 1), None)


async def test_lines_without_source_link_keep_caller_values_and_given_numbers():
    items = [
        {"item_name": "丁", "line_no": 2, "material_id": 65, "material_code": "M-0065", "line_date": date(2026, 12, 1),
         "source_doc_type": "sales_order", "source_doc_id": 501, "notes": "下推行"},
        {"item_name": "戊", "line_no": 2},
    ]
    with patch("apps.kuaizhizao.models.sales_order_item.SalesOrderItem.filter", new=_values([])):
        enriched = await snap.enrich_invoice_item_payloads(1, kind="sales", item_payloads=items)
    assert [row["line_no"] for row in enriched] == [2, 1]  # 重复的行号按顺序续编
    assert (enriched[0]["material_id"], enriched[0]["line_date"], enriched[0]["notes"]) == (65, date(2026, 12, 1), "下推行")
    assert "source_line_id" not in enriched[0]


async def test_purchase_receipt_lines_accept_order_line_ids():
    receipt_rows = [
        {"id": 801, "material_id": 71, "material_code": "M-0071", "warehouse_id": 5, "warehouse_name": "原料仓",
         "location_code": "R-01", "batch_number": "P01"},
    ]
    order_rows = [{"id": 510, "material_id": 72, "material_code": "M-0072"}]
    head = SimpleNamespace(receipt_time=datetime(2026, 12, 6, 4, 0, tzinfo=timezone.utc), purchase_order_id=81)
    items = [
        {"item_name": "己", "source_doc_type": "purchase_receipt", "source_doc_id": 71, "source_line_id": 801},
        {"item_name": "庚", "source_doc_type": "purchase_receipt", "source_doc_id": 71, "source_line_id": 510},
        {"item_name": "辛", "source_doc_type": "outsource_order_receipt", "source_doc_id": 91, "source_line_id": 91},
    ]
    with (
        patch("apps.kuaizhizao.models.purchase_receipt_item.PurchaseReceiptItem.filter", new=_values(receipt_rows)),
        patch("apps.kuaizhizao.models.purchase_order.PurchaseOrderItem.filter", new=_values(order_rows)) as order_lines,
        _get_or_none(_RECEIPT, head),
        _site_date(),
    ):
        enriched = await snap.enrich_invoice_item_payloads(1, kind="purchase", item_payloads=items)
    assert (enriched[0]["material_id"], enriched[0]["batch_number"], enriched[0]["line_date"]) == (71, "P01", date(2026, 12, 6))
    assert (enriched[1]["material_id"], enriched[1]["warehouse_id"]) == (72, None)  # 订单行只有物料
    assert (enriched[2]["material_id"], enriched[2]["line_no"]) == (None, 3)
    order_lines.assert_called_once()


# ── 取单预览带表头快照 ──


async def test_sales_preview_carries_header_snapshot_of_its_sources():
    from apps.kuaizhizao.finance.services.sales_invoice_service import SalesInvoiceService

    svc = SalesInvoiceService()
    preview = {"customer_id": 77, "customer_name": "甲客户", "items": [], "has_blocking_issues": False}
    snapshot = AsyncMock(return_value={"currency_code": "CNY", "department_id": 3})
    with patch.object(
        svc, "preview_pull_from_receivable", new=AsyncMock(return_value=dict(preview))
    ), patch(f"{_MOD}.resolve_invoice_snapshot", new=snapshot):
        out = await svc.preview_pull(1, source_type="receivable", source_ids=[31])
    assert (out["currency_code"], out["department_id"], out["customer_name"]) == ("CNY", 3, "甲客户")
    snapshot.assert_awaited_once_with(1, kind="sales", partner_id=77, sources=[("receivable", 31)])

    # 不可开票的预览不带快照
    with patch.object(
        svc, "preview_pull_from_receivable", new=AsyncMock(return_value={"has_blocking_issues": True, "customer_id": 77})
    ), patch(f"{_MOD}.resolve_invoice_snapshot", new=snapshot):
        blocked = await svc.preview_pull(1, source_type="receivable", source_ids=[31])
    assert blocked == {"has_blocking_issues": True, "customer_id": 77}
    snapshot.assert_awaited_once()


async def test_purchase_preview_splits_outsource_receipts_under_statement_flow():
    from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import PurchaseInvoicePullService

    svc = PurchaseInvoicePullService()
    preview = {"supplier_id": 66, "supplier_name": "乙供应商", "items": [], "has_blocking_issues": False}
    snapshot = AsyncMock(return_value={"currency_code": "CNY"})
    outsource_query = Mock(return_value=SimpleNamespace(values_list=AsyncMock(return_value=[92])))
    with patch.object(
        svc, "preview_pull_from_partner_statement_supplier_sources", new=AsyncMock(return_value=dict(preview))
    ), patch(f"{_OUTSOURCE_RECEIPT}.filter", new=outsource_query), patch(
        f"{_MOD}.resolve_invoice_snapshot", new=snapshot
    ):
        out = await svc.preview_pull(
            1, source_type="purchase_receipt", source_ids=[71, 92], partner_statement_ids=[3]
        )
    assert out["currency_code"] == "CNY"
    snapshot.assert_awaited_once_with(
        1,
        kind="purchase",
        partner_id=66,
        sources=[("purchase_receipt", 71), ("outsource_order_receipt", 92)],
    )


# ── 红字发票不走明细收尾 ──


async def test_detail_post_approve_skips_red_invoice():
    from apps.kuaizhizao.finance.services import purchase_invoice_detail_post_approve as post_approve

    red = SimpleNamespace(id=5, settlement_mode="detail", original_invoice_id=4)
    refresh = AsyncMock()
    price_diff = AsyncMock()
    with _get_or_none("apps.kuaizhizao.finance.models.purchase_invoice.PurchaseInvoice", red), patch(
        f"{post_approve.__name__}.refresh_purchase_receipt_items_invoice_receipt_complete", new=refresh
    ), patch(f"{post_approve.__name__}.maybe_create_price_diff_adjustment_payable_for_purchase_invoice", new=price_diff):
        await post_approve.finalize_detail_purchase_invoice_after_approve(tenant_id=1, invoice_id=5, user_id=1)
    refresh.assert_not_awaited()
    price_diff.assert_not_awaited()


# ── 红字 / 红冲复制 ──


async def test_red_invoice_copies_header_snapshot_and_negates_item_amounts():
    blue_fields = {name: None for name in snap.SALES_INVOICE_RED_COPY_FIELDS}
    blue_fields.update(
        settlement_mode="detail", department_id=3, department_name="销售部", currency_code="CNY",
        exchange_rate=_D("1"), salesman_id=8, salesman_name="赵业务", sales_order_id=501, source_type="sales_delivery",
        partner_tax_no="91320000MA1", ledger_posting_mode="by_invoice",
    )
    blue = SimpleNamespace(**blue_fields)
    header = snap.red_invoice_header_fields(blue, kind="sales")
    assert (header["settlement_mode"], header["department_id"], header["salesman_name"]) == ("detail", 3, "赵业务")
    assert (header["partner_tax_no"], header["ledger_posting_mode"], header["source_type"]) == ("91320000MA1", "by_invoice", "sales_delivery")
    assert "source_id" not in header and "receivable_id" not in header
    purchase_header = snap.red_invoice_header_fields(blue, kind="purchase")
    assert "salesman_id" not in purchase_header and "buyer_id" in purchase_header and purchase_header["department_id"] == 3

    blue_item = SimpleNamespace(
        item_name="甲", spec_model="S", unit="件", quantity=_D("10"), unit_price=_D("9"), amount=_D("90"),
        tax_rate=_D("0.13"), tax_amount=_D("11.7"), line_no=2, material_id=61, material_code="M-0061",
        warehouse_id=3, warehouse_name="成品仓", location_code="A-01", batch_number="B1", line_date=date(2026, 12, 7),
        notes="行备注", source_doc_type="sales_delivery", source_doc_id=61, source_line_id=901,
        partner_statement_line_id=77, invoice_number="00123",
    )
    red = snap.red_invoice_item_payload(blue_item)
    assert (red["quantity"], red["amount"], red["tax_amount"]) == (_D("-10"), _D("-90"), _D("-11.7"))
    assert (red["item_name"], red["unit_price"], red["tax_rate"]) == ("甲", _D("9"), _D("0.13"))
    assert (red["line_no"], red["material_id"], red["batch_number"], red["line_date"]) == (2, 61, "B1", date(2026, 12, 7))
    assert (red["source_doc_type"], red["source_doc_id"], red["source_line_id"]) == ("sales_delivery", 61, 901)
    assert red["partner_statement_line_id"] == 77 and "invoice_number" not in red
