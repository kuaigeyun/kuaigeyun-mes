"""采购明细发票：表头税率与票面未税 / 税额。"""

from decimal import Decimal

from apps.kuaizhizao.finance.services.finance_tax import (
    compute_invoice_face_amounts_from_detail_lines,
    invoice_detail_lines_have_mixed_tax_rate,
    resolve_invoice_amounts_for_create,
)

D = Decimal


def test_mixed_tax_rate_detection_compares_line_rates_numerically():
    assert not invoice_detail_lines_have_mixed_tax_rate([])
    assert not invoice_detail_lines_have_mixed_tax_rate([D("0.13"), D("0.1300")])
    assert not invoice_detail_lines_have_mixed_tax_rate([D("0"), D("0.00")])
    assert invoice_detail_lines_have_mixed_tax_rate([D("0.13"), D("0.09")])
    assert invoice_detail_lines_have_mixed_tax_rate([D("0.13"), D("0")])


def test_single_tax_rate_keeps_header_formula():
    # 两行各含税 100（未税各 88.50）：行相加是 177.00，表头单税率口径按票面合计反算是 176.99，保持不变
    amount_excl, tax_amount, total_amount = resolve_invoice_amounts_for_create(
        D("177.00"), D("13"), D("200.00")
    )
    assert (amount_excl, tax_amount, total_amount) == (D("176.99"), D("23.01"), D("200.00"))


def test_mixed_tax_rate_sums_line_amounts():
    lines = [(D("100"), D("13"), D("0.13")), (D("100"), D("9"), D("0.09"))]
    amount_excl, tax_amount, header_rate = compute_invoice_face_amounts_from_detail_lines(
        lines, total_amount=D("222")
    )
    assert (amount_excl, tax_amount, header_rate) == (D("200.00"), D("22.00"), D("13.00"))


def test_mixed_tax_rate_with_discount_splits_discount_by_line_excl_share():
    # 行未税 200 / 行价税 222；票面 210.90，优惠 11.10 的未税部分 = 11.10 × 200 / 222 = 10.00
    lines = [(D("100"), D("13"), D("0.13")), (D("100"), D("9"), D("0.09"))]
    amount_excl, tax_amount, _ = compute_invoice_face_amounts_from_detail_lines(
        lines, total_amount=D("210.90"), discount_amount=D("11.10")
    )
    assert (amount_excl, tax_amount) == (D("190.00"), D("20.90"))


def test_header_rate_is_first_non_zero_line_rate():
    lines = [(D("100"), D("0"), D("0")), (D("100"), D("9"), D("0.09"))]
    amount_excl, tax_amount, header_rate = compute_invoice_face_amounts_from_detail_lines(
        lines, total_amount=D("209")
    )
    assert (amount_excl, tax_amount, header_rate) == (D("200.00"), D("9.00"), D("9.00"))
