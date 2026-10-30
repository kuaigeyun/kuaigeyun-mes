"""采购入库价税汇总：未税行合计 → 头 tax_amount / net_amount（财务结算含税真源）。"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Optional

from apps.kuaizhizao.finance.services.finance_tax import compute_tax_from_excluding, quantize_money


def normalize_po_tax_rate_to_percent(tax_rate: Any) -> Decimal:
    """
    采购订单 tax_rate 为小数（0.13）；入库单 tax_rate 存百分比（13）。
    已大于 1 的视为已是百分比。
    """
    rate = Decimal(str(tax_rate or 0))
    if rate <= 0:
        return Decimal("0")
    if rate <= 1:
        return (rate * Decimal("100")).quantize(Decimal("0.01"))
    return rate.quantize(Decimal("0.01"))


def rollup_purchase_receipt_header_tax(
    excl_total: Decimal | float | str,
    tax_rate_percent: Decimal | float | str,
) -> tuple[Decimal, Decimal, Decimal]:
    """由未税合计与税率（百分比）计算 tax_amount、net_amount。"""
    excl, tax, gross = compute_tax_from_excluding(
        quantize_money(Decimal(str(excl_total))),
        Decimal(str(tax_rate_percent)),
    )
    return excl, tax, gross


def purchase_receipt_settlement_gross(receipt: Any) -> Decimal:
    """应付/开票上限：优先 net_amount，否则按 total_amount + tax_rate 现场 rollup。"""
    net = getattr(receipt, "net_amount", None)
    if net is not None and Decimal(str(net)) > 0:
        return quantize_money(Decimal(str(net)))
    excl = quantize_money(Decimal(str(getattr(receipt, "total_amount", 0) or 0)))
    rate_raw = getattr(receipt, "tax_rate", None)
    pct = normalize_po_tax_rate_to_percent(rate_raw)
    if excl <= 0:
        return Decimal("0.00")
    _, _, gross = rollup_purchase_receipt_header_tax(excl, pct)
    return gross


def proportional_line_gross(
    line_excl: Decimal,
    header_excl: Decimal,
    header_gross: Decimal,
) -> Decimal:
    """行级含税分摊（头未税为 0 时返回 0）。"""
    line = quantize_money(line_excl)
    head_excl = quantize_money(header_excl)
    head_gross = quantize_money(header_gross)
    if line <= 0 or head_excl <= 0 or head_gross <= 0:
        return Decimal("0.00")
    return quantize_money((line / head_excl) * head_gross)
