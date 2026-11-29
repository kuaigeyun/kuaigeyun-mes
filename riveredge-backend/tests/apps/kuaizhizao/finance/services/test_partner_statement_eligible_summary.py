"""待选往来单位：待对账/已对账汇总口径回归。"""

from apps.kuaizhizao.finance.services.partner_statement_service import PartnerStatementService


def test_summarize_eligible_partner_reconciliation_pending_and_excluded() -> None:
    opened = {
        "raw_lines": [
            {
                "doc_type": "采购入库",
                "doc_id": 1,
                "debit": 100,
                "credit": 0,
                "tree_level": 0,
            },
            {
                "doc_type": "采购入库",
                "doc_id": 2,
                "debit": 50,
                "credit": 0,
                "tree_level": 0,
            },
        ],
        "lines": [
            {
                "doc_type": "采购入库",
                "doc_id": 2,
                "debit": 50,
                "credit": 0,
                "tree_level": 0,
                "prior_stated_amount": 20,
                "remaining_amount": 30,
                "statement_amount": 30,
            },
        ],
    }
    stats = PartnerStatementService._summarize_eligible_partner_reconciliation(opened)
    assert stats["pending_line_count"] == 1
    assert stats["pending_statement_amount"] == 30.0
    assert stats["reconciled_line_count"] == 1
    assert stats["reconciled_statement_amount"] == 120.0