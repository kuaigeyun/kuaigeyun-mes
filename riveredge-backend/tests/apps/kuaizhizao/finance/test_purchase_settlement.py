"""采购入库价税 rollup 与立账策略门控（单元）。"""

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.finance.services.purchase_settlement import (
    compute_purchase_receipt_settlement_gross_from_lines,
    normalize_po_tax_rate_to_percent,
    proportional_line_gross,
    purchase_order_settlement_gross,
    purchase_receipt_settlement_gross,
    resolve_purchase_receipt_line_excl_amount,
    rollup_purchase_receipt_header_tax,
)
from apps.kuaizhizao.services.document_recognition import (
    describe_purchase_receipt_payable_auto_skip,
    should_auto_payable_on_purchase_invoice,
    should_auto_payable_on_purchase_receipt,
)


def test_normalize_po_tax_rate_decimal_to_percent():
    assert normalize_po_tax_rate_to_percent(Decimal("0.13")) == Decimal("13.00")
    assert normalize_po_tax_rate_to_percent(13) == Decimal("13.00")


def test_rollup_purchase_receipt_header_tax_13_percent():
    excl, tax, gross = rollup_purchase_receipt_header_tax(Decimal("1000"), Decimal("13"))
    assert excl == Decimal("1000.00")
    assert tax == Decimal("130.00")
    assert gross == Decimal("1130.00")


def test_purchase_receipt_settlement_gross_prefers_net_amount():
    receipt = SimpleNamespace(total_amount=Decimal("1000"), tax_rate=Decimal("13"), net_amount=Decimal("1130"))
    assert purchase_receipt_settlement_gross(receipt) == Decimal("1130.00")


def test_purchase_receipt_settlement_gross_from_po_line_avoids_qty_unit_tail():
    """PO 行未税 8849.56、入库 qty×单价 得 8849.60 时，比例分摊 rollup 应为 10000.00 而非 10000.05。"""
    receipt = SimpleNamespace(tax_rate=Decimal("13"))
    poi = SimpleNamespace(ordered_quantity=Decimal("1000"), total_price=Decimal("8849.56"))
    line = SimpleNamespace(
        receipt_quantity=Decimal("1000"),
        unit_price=Decimal("8.8496"),
        purchase_order_item_id=1,
        total_amount=Decimal("8849.60"),
    )
    gross = compute_purchase_receipt_settlement_gross_from_lines(
        receipt, [line], {1: poi}
    )
    assert gross == Decimal("10000.00")
    line_excl = resolve_purchase_receipt_line_excl_amount(
        receipt_quantity=Decimal("1000"),
        unit_price=Decimal("8.8496"),
        purchase_order_item_id=1,
        line_total_amount=Decimal("8849.60"),
        poi_by_id={1: poi},
    )
    assert line_excl == Decimal("8849.56")


def test_purchase_order_settlement_gross_prefers_net_amount():
    order = SimpleNamespace(total_amount=Decimal("1000"), tax_rate=Decimal("0.13"), net_amount=Decimal("1130"))
    assert purchase_order_settlement_gross(order) == Decimal("1130.00")


def test_purchase_order_settlement_gross_rollups_from_excl():
    order = SimpleNamespace(total_amount=Decimal("1000"), tax_rate=Decimal("0.13"), net_amount=Decimal("0"))
    assert purchase_order_settlement_gross(order) == Decimal("1130.00")


def test_purchase_order_settlement_gross_uses_tax_amount_when_net_missing():
    order = SimpleNamespace(
        total_amount=Decimal("176.99"),
        tax_amount=Decimal("23.01"),
        tax_rate=Decimal("0"),
        net_amount=Decimal("0"),
    )
    assert purchase_order_settlement_gross(order) == Decimal("200.00")


def test_proportional_line_gross():
    line = proportional_line_gross(Decimal("400"), Decimal("1000"), Decimal("1130"))
    assert line == Decimal("452.00")


def test_on_purchase_invoice_skips_receipt_payable():
    assert should_auto_payable_on_purchase_receipt("on_purchase_invoice") is False
    assert should_auto_payable_on_purchase_receipt("on_receipt") is True
    assert should_auto_payable_on_purchase_invoice("on_purchase_invoice") is True
    assert should_auto_payable_on_purchase_invoice("on_receipt") is False
    reason = describe_purchase_receipt_payable_auto_skip("on_purchase_invoice")
    assert reason is not None
    assert "进项发票" in reason
