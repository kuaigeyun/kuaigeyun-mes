"""采购发票：票面与源单占用金额。"""

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.finance.services.purchase_invoice_amounts import (
    purchase_invoice_discount,
    purchase_invoice_face_total,
    purchase_invoice_occupancy_amount,
)


def test_occupancy_is_face_plus_discount():
    inv = SimpleNamespace(total_amount=Decimal("950"), discount_amount=Decimal("50"))
    assert purchase_invoice_face_total(inv) == Decimal("950.00")
    assert purchase_invoice_discount(inv) == Decimal("50.00")
    assert purchase_invoice_occupancy_amount(inv) == Decimal("1000.00")


def test_occupancy_negative_discount():
    inv = SimpleNamespace(total_amount=Decimal("1030"), discount_amount=Decimal("-30"))
    assert purchase_invoice_occupancy_amount(inv) == Decimal("1000.00")


def test_discount_adjustment_source_is_signed_payable():
    from apps.kuaizhizao.finance.constants.finance_source_types import (
        PAYABLE_SOURCE_PURCHASE_INVOICE_DISCOUNT,
        is_payable_red_total_source,
        payable_total_must_be_negative,
    )

    src = PAYABLE_SOURCE_PURCHASE_INVOICE_DISCOUNT
    assert is_payable_red_total_source(src)
    assert not payable_total_must_be_negative(src)