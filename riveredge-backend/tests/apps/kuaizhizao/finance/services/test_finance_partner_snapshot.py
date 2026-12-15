"""应收 / 应付表头账款快照（批次 6-1）：来源单据解析、取值顺序与 id + 名称配对。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.finance.constants import finance_source_types as st
from apps.kuaizhizao.finance.schemas.finance import PayableCreate, ReceivableCreate
from apps.kuaizhizao.finance.services import finance_partner_snapshot as snap

_D = Decimal


def _loader(target: str, row):
    """把某个模型的 get_or_none 换成固定返回 row 的协程。"""
    return patch(target, new=AsyncMock(return_value=row))


@pytest.fixture
def no_db_lookups():
    """本位币固定 CNY；部门 / 用户 / 银行账户 / 合同主数据查询在用到时由各测试自行打桩。"""
    with patch(
        "apps.kuaizhizao.finance.utils.base_currency.read_tenant_base_currency",
        new=AsyncMock(return_value="CNY"),
    ), patch(
        "apps.kuaizhizao.finance.services.exchange_rate_service.ExchangeRateService.lookup_rate",
        new=AsyncMock(return_value=(True, _D("1"), "CNY")),
    ):
        yield


# ── 未税 / 税额拆分 ──


def test_split_whole_document_carries_source_amounts():
    assert snap.split_net_tax(_D("90"), _D("11.7"), _D("101.7"), _D("101.7")) == (_D("90"), _D("11.7"))


def test_split_partial_document_by_share_of_gross():
    net, tax = snap.split_net_tax(_D("90"), _D("11.7"), _D("101.7"), _D("50.85"))
    assert net == _D("45.0000")
    assert tax == _D("5.85")


def test_split_negative_amount_keeps_sign():
    net, tax = snap.split_net_tax(_D("90"), _D("11.7"), _D("101.7"), _D("-101.7"))
    assert (net, tax) == (_D("-90.0000"), _D("-11.7"))


@pytest.mark.parametrize(
    "net,tax,gross,amount",
    [
        (None, _D("1"), _D("10"), _D("5")),
        (_D("9"), None, _D("10"), _D("5")),
        (_D("9"), _D("1"), None, _D("5")),
        (_D("9"), _D("1"), _D("10"), None),
        (_D("9"), _D("1"), _D("0"), _D("5")),
    ],
)
def test_split_without_tax_breakdown_stays_empty(net, tax, gross, amount):
    assert snap.split_net_tax(net, tax, gross, amount) == (None, None)


# ── 来源单据解析 ──


@pytest.mark.asyncio
async def test_sales_delivery_source_brings_order_contract_and_terms():
    delivery = SimpleNamespace(
        currency_code="CNY", exchange_rate=_D("1"), untaxed_amount=_D("1000"), tax_amount=_D("130"),
        total_amount=_D("1130"), department_id=7, department_name="销售一部",
        salesman_id=21, salesman_name="张业务", customer_contact="李采购", customer_phone="13800000000",
        sales_order_id=55,
    )
    order = SimpleNamespace(
        currency_code="USD", exchange_rate=_D("7.1"), untaxed_amount=_D("1"), tax_amount=_D("1"),
        total_amount=_D("2"), department_id=1, department_name="x", salesman_id=1, salesman_name="x",
        customer_contact="x", customer_phone="x", contract_id=31, contract_code="HT-031",
        settlement_terms_code="net_terms", payment_terms_days=60,
    )
    with _loader("apps.kuaizhizao.models.sales_delivery.SalesDelivery.get_or_none", delivery), _loader(
        "apps.kuaizhizao.models.sales_order.SalesOrder.get_or_none", order
    ):
        header = await snap.load_receivable_source(1, source_type=st.RECEIVABLE_SOURCE_SALES_DELIVERY, source_id=9)

    # 币种 / 金额 / 部门 / 业务员 / 联系人随出库单自身，合同与结算约定取出库单回链的销售订单
    assert (header.currency_code, header.net_amount, header.tax_amount, header.gross_amount) == (
        "CNY", _D("1000"), _D("130"), _D("1130"),
    )
    assert (header.department_id, header.staff_id, header.party_contact) == (7, 21, "李采购")
    assert (header.contract_id, header.contract_code) == (31, "HT-031")
    assert (header.settlement_terms_code, header.payment_terms_days) == ("net_terms", 60)


@pytest.mark.asyncio
async def test_purchase_receipt_source_uses_reversed_amount_columns():
    """采购入库表头 total_amount 是未税合计；旧数据的价税合计列（net_amount）没算出来也不影响，价税合计 = 未税 + 税额。"""
    receipt = SimpleNamespace(
        currency="CNY", exchange_rate=_D("1"), total_amount=_D("800"), tax_amount=_D("104"), net_amount=_D("0"),
        department_id=3, department_name="采购部", buyer_id=12, buyer_name="王采购", purchase_order_id=None,
    )
    with _loader("apps.kuaizhizao.models.purchase_receipt.PurchaseReceipt.get_or_none", receipt):
        header = await snap.load_payable_source(1, source_type=st.PAYABLE_SOURCE_PURCHASE_RECEIPT, source_id=4)

    assert (header.net_amount, header.tax_amount, header.gross_amount) == (_D("800"), _D("104"), _D("904"))
    assert (header.staff_id, header.staff_name) == (12, "王采购")


@pytest.mark.asyncio
async def test_purchase_return_header_follows_receipt_meaning_not_order():
    """采购退货表头与采购入库同口径（total_amount 未税、net_amount 价税合计），不是采购订单的口径。"""
    ret = SimpleNamespace(
        currency="CNY", exchange_rate=_D("1"), total_amount=_D("100"), tax_amount=_D("13"), net_amount=_D("113"),
        department_id=None, department_name=None, buyer_id=None, buyer_name=None,
        supplier_contact="赵供应商", supplier_phone="021-1", purchase_order_id=None,
    )
    with _loader("apps.kuaizhizao.models.purchase_return.PurchaseReturn.get_or_none", ret):
        header = await snap.load_payable_source(1, source_type=st.PAYABLE_SOURCE_PURCHASE_RETURN, source_id=4)

    assert (header.net_amount, header.tax_amount, header.gross_amount) == (_D("100"), _D("13"), _D("113"))
    assert (header.party_contact, header.party_phone) == ("赵供应商", "021-1")


@pytest.mark.asyncio
async def test_purchase_order_header_keeps_order_meaning():
    order = SimpleNamespace(
        currency="CNY", exchange_rate=_D("1"), net_amount=_D("1000"), tax_amount=_D("130"), total_amount=_D("1130"),
        department_id=2, department_name="采购部", buyer_id=7, buyer_name="钱采购", supplier_contact="孙供应商",
        supplier_phone="021-2", settlement_terms_code="月结", payment_terms_days=60,
    )
    with _loader(
        "apps.kuaizhizao.finance.models.price_settlement_line.PriceSettlementLine.get_or_none",
        SimpleNamespace(source_order_id=77),
    ), _loader("apps.kuaizhizao.models.purchase_order.PurchaseOrder.get_or_none", order):
        header = await snap.load_payable_source(1, source_type=st.PAYABLE_SOURCE_PRICE_SETTLEMENT, source_id=3)

    assert (header.currency_code, header.exchange_rate) == ("CNY", _D("1"))
    assert (header.staff_id, header.staff_name, header.party_contact) == (7, "钱采购", "孙供应商")
    # 来源单据上的结算方式原样读出（历史别名在组装快照时归并，见 normalize_settlement_terms_code）；调价差额不拆未税 / 税额
    assert (header.settlement_terms_code, header.payment_terms_days) == ("月结", 60)
    assert (header.net_amount, header.tax_amount) == (None, None)


@pytest.mark.asyncio
async def test_purchase_order_pulled_payable_carries_order_snapshot():
    """按采购订单取单立账（source_type 是 purchase_order）：账款快照随采购订单表头，不再只取供应商主数据。"""
    order = SimpleNamespace(
        currency="USD", exchange_rate=_D("7.1"), net_amount=_D("1000"), tax_amount=_D("130"), total_amount=_D("1130"),
        department_id=2, department_name="采购部", buyer_id=7, buyer_name="钱采购", supplier_contact="孙供应商",
        supplier_phone="021-2", settlement_terms_code="net_terms", payment_terms_days=60,
    )
    with _loader("apps.kuaizhizao.models.purchase_order.PurchaseOrder.get_or_none", order):
        header = await snap.load_payable_source(1, source_type="purchase_order", source_id=77)
        chinese = await snap.load_payable_source(1, source_type="采购订单", source_id=77)
    with _loader("apps.kuaizhizao.models.purchase_order.PurchaseOrder.get_or_none", None):
        missing = await snap.load_payable_source(1, source_type="purchase_order", source_id=78)

    assert (header.currency_code, header.exchange_rate, header.payment_terms_days) == ("USD", _D("7.1"), 60)
    assert (header.net_amount, header.tax_amount) == (_D("1000"), _D("130"))
    assert (header.staff_id, header.party_contact) == (7, "孙供应商")
    assert chinese == header
    assert missing is None


@pytest.mark.asyncio
async def test_partner_master_settlement_terms_rejects_unknown_code(no_db_lookups):
    """往来方主数据上的结算方式认不出（如误填发票类型码）时不带到来单；单据上的值则原样保留。"""
    customer = _customer(settlement_terms_code="VAT_SPECIAL", payment_terms_days=None)
    with _loader("apps.master_data.models.customer.Customer.get_or_none", customer):
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="customer", partner_id=5, source_type="手工", source_id=0,
            amount=_D("1130"), business_date=None, explicit={"settlement_terms_code": "自定义条款"},
        )

    assert snapshot["settlement_terms_code"] == "自定义条款"

    with _loader("apps.master_data.models.customer.Customer.get_or_none", customer), patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot.resolve_operator_snapshot",
        new=AsyncMock(return_value={"operator_id": 88, "operator_name": "客户归属业务员"}),
    ):
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="customer", partner_id=5, source_type="手工", source_id=0,
            amount=_D("1130"), business_date=None, explicit={},
        )

    assert snapshot["settlement_terms_code"] is None


@pytest.mark.asyncio
async def test_inconsistent_source_header_is_not_split():
    """来源表头 未税 + 税额 ≠ 价税合计（带折扣 / 费用，或从未拆过税的旧表头）：不拆未税 / 税额。"""
    delivery = SimpleNamespace(
        currency_code="CNY", exchange_rate=_D("1"), untaxed_amount=_D("0"), tax_amount=_D("0"),
        total_amount=_D("1130"), department_id=None, department_name=None, salesman_id=None, salesman_name=None,
        customer_contact=None, customer_phone=None, sales_order_id=None,
    )
    with _loader("apps.kuaizhizao.models.sales_delivery.SalesDelivery.get_or_none", delivery):
        header = await snap.load_receivable_source(1, source_type=st.RECEIVABLE_SOURCE_SALES_DELIVERY, source_id=9)

    assert (header.currency_code, header.gross_amount) == ("CNY", _D("1130"))
    assert (header.net_amount, header.tax_amount) == (None, None)


@pytest.mark.asyncio
async def test_outsource_return_splits_by_work_order_amounts():
    ret = SimpleNamespace(
        department_id=4, department_name="委外组", supplier_contact="周供应商", supplier_phone="0512-1",
        outsource_work_order_id=30, total_amount=_D("-125"),
    )
    work_order = SimpleNamespace(
        currency="CNY", exchange_rate=_D("1"), net_amount=_D("900"), tax_amount=_D("117"), total_amount=_D("1017"),
        department_id=None, department_name=None, supplier_contact=None, supplier_phone=None,
    )
    with _loader(
        "apps.kuaizhizao.models.outsource_work_order.OutsourceProductReturn.get_or_none", ret
    ), _loader(
        "apps.kuaizhizao.models.outsource_work_order.OutsourceWorkOrder.get_or_none", work_order
    ):
        header = await snap.load_payable_source(1, source_type=st.PAYABLE_SOURCE_OUTSOURCE_RETURN, source_id=8)

    # 退货冲减按退货单金额占委外工单价税合计的比例拆（900 × 125 ÷ 1017）；拆完以退货单金额为本单的来源金额（整单带过，不再二次拆）
    assert (header.net_amount, header.tax_amount, header.gross_amount) == (_D("-110.6195"), _D("-14.3805"), _D("-125"))
    assert (header.currency_code, header.department_id, header.party_contact) == ("CNY", 4, "周供应商")


@pytest.mark.asyncio
async def test_price_settlement_source_has_no_tax_breakdown():
    line = SimpleNamespace(source_order_id=77)
    order = SimpleNamespace(
        currency_code="CNY", exchange_rate=_D("1"), untaxed_amount=_D("100"), tax_amount=_D("13"),
        total_amount=_D("113"), department_id=5, department_name="销售二部", salesman_id=2, salesman_name="乙",
        customer_contact=None, customer_phone=None, contract_id=None, contract_code=None,
        settlement_terms_code=None, payment_terms_days=30,
    )
    with _loader(
        "apps.kuaizhizao.finance.models.price_settlement_line.PriceSettlementLine.get_or_none", line
    ), _loader("apps.kuaizhizao.models.sales_order.SalesOrder.get_or_none", order):
        header = await snap.load_receivable_source(1, source_type=st.RECEIVABLE_SOURCE_PRICE_SETTLEMENT, source_id=3)

    # 调价差额没有对应的税率拆分：未税 / 税额留空，其余账款信息照带
    assert (header.net_amount, header.tax_amount) == (None, None)
    assert (header.department_name, header.payment_terms_days) == ("销售二部", 30)


@pytest.mark.asyncio
async def test_milestone_receivable_splits_order_amounts_by_milestone():
    milestone = SimpleNamespace(sales_order_id=77, planned_amount=_D("565"))
    order = SimpleNamespace(
        currency_code="CNY", exchange_rate=_D("1"), untaxed_amount=_D("1000"), tax_amount=_D("130"),
        total_amount=_D("1130"), department_id=5, department_name="销售二部", salesman_id=2, salesman_name="乙",
        customer_contact=None, customer_phone=None, contract_id=None, contract_code=None,
        settlement_terms_code=None, payment_terms_days=30,
    )
    with _loader(
        "apps.kuaizhizao.models.sales_order_milestone.SalesOrderMilestone.get_or_none", milestone
    ), _loader("apps.kuaizhizao.models.sales_order.SalesOrder.get_or_none", order):
        header = await snap.load_receivable_source(1, source_type=st.RECEIVABLE_SOURCE_ORDER_MILESTONE, source_id=3)

    assert (header.net_amount, header.tax_amount) == (_D("500.0000"), _D("65"))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "loader,kind",
    [
        (snap.load_receivable_source, "手工"),
        (snap.load_receivable_source, st.RECEIVABLE_SOURCE_PARTNER_STATEMENT),
        (snap.load_payable_source, "手工"),
        (snap.load_payable_source, st.PAYABLE_SOURCE_PARTNER_STATEMENT),
        (snap.load_payable_source, "运费单"),
        (snap.load_payable_source, "prepay_e2e_test"),
    ],
)
async def test_sources_without_single_document_resolve_to_none(loader, kind):
    assert await loader(1, source_type=kind, source_id=9) is None


@pytest.mark.asyncio
async def test_missing_source_id_resolves_to_none():
    assert await snap.load_receivable_source(1, source_type=st.RECEIVABLE_SOURCE_SALES_DELIVERY, source_id=0) is None
    assert await snap.load_payable_source(1, source_type="采购入库", source_id=None) is None


# ── 组装：取值顺序 ──


def _customer(**overrides):
    base = dict(
        default_currency_code=None, default_exchange_rate=None, salesman_id=88, salesman_name="客户归属业务员",
        finance_contact_name="客户财务", finance_contact_phone="010-2", invoice_type_code="vat_special",
        settlement_terms_code="月结", payment_terms_days=45,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.mark.asyncio
async def test_manual_receivable_takes_partner_defaults_then_base_currency(no_db_lookups):
    with _loader("apps.master_data.models.customer.Customer.get_or_none", _customer()), patch(
        "apps.kuaizhizao.utils.document_staff_snapshot.resolve_operator_snapshot",
        new=AsyncMock(return_value={"operator_id": 88, "operator_name": "客户归属业务员"}),
    ):
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="customer", partner_id=5, source_type="手工", source_id=0,
            amount=_D("1130"), business_date=None, explicit={},
        )

    assert snapshot["currency_code"] == "CNY"
    assert snapshot["exchange_rate"] == _D("1")
    assert (snapshot["net_amount"], snapshot["tax_amount"]) == (None, None)
    assert (snapshot["salesman_id"], snapshot["salesman_name"]) == (88, "客户归属业务员")
    assert (snapshot["customer_contact"], snapshot["customer_phone"]) == ("客户财务", "010-2")
    assert snapshot["invoice_type"] == "vat_special"
    assert (snapshot["settlement_terms_code"], snapshot["payment_terms_days"]) == ("net_terms", 45)
    assert set(snapshot) == set(snap.RECEIVABLE_SNAPSHOT_FIELDS)


@pytest.mark.asyncio
async def test_explicit_request_values_win_over_source_and_partner(no_db_lookups):
    delivery = SimpleNamespace(
        currency_code="USD", exchange_rate=_D("7.1000"), untaxed_amount=_D("1000"), tax_amount=_D("130"),
        total_amount=_D("1130"), department_id=7, department_name="销售一部", salesman_id=21, salesman_name="张业务",
        customer_contact="李采购", customer_phone="13800000000", sales_order_id=None,
    )
    explicit = {"currency_code": "EUR", "exchange_rate": _D("7.8"), "salesman_id": 66, "net_amount": _D("900")}
    with _loader("apps.kuaizhizao.models.sales_delivery.SalesDelivery.get_or_none", delivery), _loader(
        "apps.master_data.models.customer.Customer.get_or_none", _customer()
    ), patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot.resolve_operator_snapshot",
        new=AsyncMock(return_value={"operator_id": 66, "operator_name": "指定业务员"}),
    ), patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot.optional_department_snapshot",
        new=AsyncMock(return_value={"department_id": 7, "department_name": "销售一部"}),
    ):
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="customer", partner_id=5, source_type=st.RECEIVABLE_SOURCE_SALES_DELIVERY,
            source_id=9, amount=_D("1130"), business_date=None, explicit=explicit,
        )

    assert (snapshot["currency_code"], snapshot["exchange_rate"]) == ("EUR", _D("7.8"))
    # 只传了未税：税额 = 金额 − 未税
    assert (snapshot["net_amount"], snapshot["tax_amount"]) == (_D("900.0000"), _D("230.0000"))
    assert (snapshot["salesman_id"], snapshot["salesman_name"]) == (66, "指定业务员")
    # 没传的字段仍随来源单据
    assert (snapshot["department_id"], snapshot["department_name"]) == (7, "销售一部")
    assert (snapshot["customer_contact"], snapshot["customer_phone"]) == ("李采购", "13800000000")


@pytest.mark.asyncio
async def test_partial_amount_splits_source_amounts(no_db_lookups):
    delivery = SimpleNamespace(
        currency_code="CNY", exchange_rate=_D("1"), untaxed_amount=_D("1000"), tax_amount=_D("130"),
        total_amount=_D("1130"), department_id=None, department_name=None, salesman_id=None, salesman_name=None,
        customer_contact=None, customer_phone=None, sales_order_id=None,
    )
    with _loader("apps.kuaizhizao.models.sales_delivery.SalesDelivery.get_or_none", delivery), _loader(
        "apps.master_data.models.customer.Customer.get_or_none", _customer()
    ):
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="customer", partner_id=5, source_type=st.RECEIVABLE_SOURCE_SALES_DELIVERY,
            source_id=9, amount=_D("565"), business_date=None, explicit={},
        )

    assert (snapshot["net_amount"], snapshot["tax_amount"]) == (_D("500.0000"), _D("65.0000"))


@pytest.mark.asyncio
async def test_exchange_rate_of_another_currency_is_not_borrowed(no_db_lookups):
    """来源单据是美元汇率 7.1，请求体把币种改成欧元：不能把美元汇率带给欧元单，改查欧元汇率设置。"""
    delivery = SimpleNamespace(
        currency_code="USD", exchange_rate=_D("7.1000"), untaxed_amount=None, tax_amount=None, total_amount=None,
        department_id=None, department_name=None, salesman_id=None, salesman_name=None,
        customer_contact=None, customer_phone=None, sales_order_id=None,
    )
    with _loader("apps.kuaizhizao.models.sales_delivery.SalesDelivery.get_or_none", delivery), _loader(
        "apps.master_data.models.customer.Customer.get_or_none", _customer()
    ), patch(
        "apps.kuaizhizao.finance.services.exchange_rate_service.ExchangeRateService.lookup_rate",
        new=AsyncMock(return_value=(True, _D("7.8"), "EUR")),
    ) as lookup:
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="customer", partner_id=5, source_type=st.RECEIVABLE_SOURCE_SALES_DELIVERY,
            source_id=9, amount=_D("100"), business_date=None, explicit={"currency_code": "EUR"},
        )

    assert snapshot["exchange_rate"] == _D("7.8")
    lookup.assert_awaited_once_with(1, currency_code="EUR", as_of_date=lookup.call_args.kwargs["as_of_date"])


@pytest.mark.asyncio
async def test_payable_snapshot_uses_buyer_and_supplier_contact(no_db_lookups):
    supplier = SimpleNamespace(
        default_currency_code=None, default_exchange_rate=None, buyer_id=9, buyer_name="供应商归属采购员",
        finance_contact_name=None, finance_contact_phone=None, invoice_type_code=None,
        settlement_terms_code="prepaid", payment_terms_days=None,
    )
    with _loader("apps.master_data.models.supplier.Supplier.get_or_none", supplier):
        snapshot = await snap.resolve_finance_snapshot(
            1, partner_type="supplier", partner_id=5, source_type="手工", source_id=0,
            amount=_D("-100"), business_date=None, explicit={},
        )

    assert (snapshot["buyer_id"], snapshot["buyer_name"]) == (9, "供应商归属采购员")
    assert "salesman_id" not in snapshot and "contract_id" not in snapshot
    assert set(snapshot) == set(snap.PAYABLE_SNAPSHOT_FIELDS)
    assert snapshot["settlement_terms_code"] == "prepaid"


def test_explicit_fields_only_include_keys_set_on_request():
    data = ReceivableCreate(
        source_type="手工", source_id=0, source_code="M-1", customer_id=5, customer_name="甲", total_amount=_D("1"),
        remaining_amount=_D("1"), due_date="2026-12-07", business_date="2026-12-07", currency_code="USD",
    )
    assert snap.snapshot_explicit_fields(data, snap.RECEIVABLE_SNAPSHOT_FIELDS) == {"currency_code": "USD"}

    data = PayableCreate(
        source_type="手工", source_id=0, source_code="M-1", supplier_id=5, supplier_name="甲", total_amount=_D("1"),
        remaining_amount=_D("1"), due_date="2026-12-07", business_date="2026-12-07",
    )
    assert snap.snapshot_explicit_fields(data, snap.PAYABLE_SNAPSHOT_FIELDS) == {}


# ── 更新：id + 名称配对 ──


@pytest.mark.asyncio
async def test_update_references_pair_id_with_master_data_name():
    explicit = {"department_id": 7, "salesman_id": 21, "bank_account_id": 3, "contract_id": 31, "notes": "x"}
    with patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot.snapshot_department_field",
        new=AsyncMock(return_value={"department_id": 7, "department_name": "销售一部"}),
    ), patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot.resolve_operator_snapshot",
        new=AsyncMock(return_value={"operator_id": 21, "operator_name": "张业务"}),
    ), patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot._bank_account_name",
        new=AsyncMock(return_value="工行基本户"),
    ), patch(
        "apps.kuaizhizao.finance.services.finance_partner_snapshot._contract_code",
        new=AsyncMock(return_value="HT-031"),
    ):
        resolved = await snap.resolve_snapshot_references(1, partner_type="customer", explicit=explicit)

    assert resolved == {
        "department_id": 7, "department_name": "销售一部",
        "salesman_id": 21, "salesman_name": "张业务",
        "bank_account_id": 3, "bank_account_name": "工行基本户",
        "contract_id": 31, "contract_code": "HT-031",
    }


@pytest.mark.asyncio
async def test_update_without_reference_fields_changes_nothing():
    resolved = await snap.resolve_snapshot_references(
        1, partner_type="supplier", explicit={"notes": "只改备注", "payment_terms_days": 30}
    )
    assert resolved == {}


def test_settlement_terms_code_normalizes_legacy_alias_and_keeps_unknown():
    assert snap.normalize_settlement_terms_code("月结") == "net_terms"
    assert snap.normalize_settlement_terms_code("QUARTERLY") == "net_terms"
    assert snap.normalize_settlement_terms_code("prepaid") == "prepaid"
    assert snap.normalize_settlement_terms_code("自定义条款") == "自定义条款"
    assert snap.normalize_settlement_terms_code("  ") is None


# ── 更新时未税 / 税额对平（建单口径同为 未税 + 税额 = 金额） ──


def _reconcile(update_data: dict, current_total: str = "1130.0000") -> dict:
    from apps.kuaizhizao.finance.services import finance_service as fs

    fs._reconcile_net_tax_on_update(update_data, current_total=_D(current_total))
    return update_data


def test_update_only_net_amount_recomputes_tax():
    assert _reconcile({"net_amount": _D("900")}) == {
        "net_amount": _D("900.0000"),
        "tax_amount": _D("230.0000"),
    }


def test_update_net_amount_uses_new_total():
    assert _reconcile({"total_amount": _D("226.00"), "net_amount": _D("200")}) == {
        "total_amount": _D("226.00"),
        "net_amount": _D("200.0000"),
        "tax_amount": _D("26.0000"),
    }


def test_update_only_tax_amount_recomputes_net():
    assert _reconcile({"tax_amount": _D("130")}) == {
        "net_amount": _D("1000.0000"),
        "tax_amount": _D("130.0000"),
    }


def test_update_clearing_split_keeps_both_empty():
    assert _reconcile({"net_amount": None, "tax_amount": None}) == {
        "net_amount": None,
        "tax_amount": None,
    }


def test_update_without_amount_fields_is_untouched():
    assert _reconcile({"notes": "只改备注"}) == {"notes": "只改备注"}


def test_default_due_date_follows_the_document_terms_then_thirty_days():
    from datetime import date

    from apps.kuaizhizao.finance.services.finance_due_date import due_date_for_terms

    assert due_date_for_terms(date(2026, 12, 7), 30) == date(2027, 1, 6)
    assert due_date_for_terms(date(2026, 12, 7), 0) == date(2026, 12, 7)
    # 账期没登记按 30 天
    assert due_date_for_terms(date(2026, 12, 7), None) == date(2027, 1, 6)


def test_create_without_due_date_derives_it_from_the_document_terms():
    """到期日没传：按这张单落库的账期天数从业务日期推（来源单据 → 往来方主数据 → 30 天），与账期快照同一来源。"""
    from datetime import date

    from apps.kuaizhizao.finance.services import finance_service as fs

    fields = {"business_date": date(2026, 12, 7), "payment_terms_days": 60}
    fs._apply_default_due_date(fields)
    assert fields["due_date"] == date(2027, 2, 5)

    fields = {"business_date": date(2026, 12, 7), "payment_terms_days": None}
    fs._apply_default_due_date(fields)
    assert fields["due_date"] == date(2027, 1, 6)

    # 调用方给了到期日（用户选的日期 / 来源单据自己的约定付款日）不动
    fields = {"business_date": date(2026, 12, 7), "payment_terms_days": 60, "due_date": date(2026, 12, 20)}
    fs._apply_default_due_date(fields)
    assert fields["due_date"] == date(2026, 12, 20)
