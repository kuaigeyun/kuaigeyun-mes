"""往来对账单明细「是否完成」累计口径。"""

from decimal import Decimal

from apps.kuaizhizao.finance.services.partner_statement_service import (
    _enrich_material_lines_with_prior,
    _line_prior_stated_contribution,
)


def test_prior_contribution_partial_without_complete():
    ln = {
        "statement_amount": 600,
        "doc_amount": 1000,
        "prior_stated_amount": 0,
        "reconciliation_complete": False,
    }
    assert float(_line_prior_stated_contribution(ln)) == 600.0


def test_prior_contribution_partial_with_complete_seals_remainder():
    ln = {
        "statement_amount": 600,
        "doc_amount": 1000,
        "prior_stated_amount": 0,
        "reconciliation_complete": True,
    }
    assert float(_line_prior_stated_contribution(ln)) == 1000.0


def test_closed_line_stays_out_when_snapshot_amount_is_short_of_basis():
    """结案行不再出现，即使快照单据金额小于当前口径的价税合计。"""
    lines = [
        {
            "doc_type": "采购入库",
            "doc_id": 652,
            "source_line_id": 850,
            "doc_amount": 7079.60,
            "debit": 7079.60,
            "credit": 0,
        }
    ]
    prior = {("purchase_receipt", 652, 850): Decimal("6265.13")}
    closed = {("purchase_receipt", 652, 850)}
    assert _enrich_material_lines_with_prior(lines, prior, closed) == []