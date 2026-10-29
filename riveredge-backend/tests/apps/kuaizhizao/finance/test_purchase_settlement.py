"""采购入库价税 rollup 与立账策略门控（单元）。"""

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.finance.services.purchase_settlement import (
    normalize_po_tax_rate_to_percent,
    proportional_line_gross,
    purchase_receipt_settlement_gross,
    rollup_purchase_receipt_header_tax,
)
from apps.kuaizhizao.services.document_recognition import (
    describe_purchase_receipt_payable_auto_skip,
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


def test_proportional_line_gross():
    line = proportional_line_gross(Decimal("400"), Decimal("1000"), Decimal("1130"))
    assert line == Decimal("452.00")


def test_on_purchase_invoice_skips_receipt_payable():
    assert should_auto_payable_on_purchase_receipt("on_purchase_invoice") is False
    assert should_auto_payable_on_purchase_receipt("on_receipt") is True
    reason = describe_purchase_receipt_payable_auto_skip("on_purchase_invoice")
    assert reason is not None
    assert "进项发票" in reason
