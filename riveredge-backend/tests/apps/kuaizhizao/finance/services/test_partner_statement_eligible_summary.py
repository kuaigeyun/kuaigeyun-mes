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


def test_summarize_pending_line_count_is_unique_documents_not_material_rows() -> None:
    """同一张单两行物料续对只算 1 笔；新入库另张单另计 1 笔。"""
    opened = {
        "raw_lines": [
            {"doc_type": "采购入库", "doc_id": 10, "debit": 100, "credit": 0, "tree_level": 0},
            {"doc_type": "采购入库", "doc_id": 11, "debit": 200, "credit": 0, "tree_level": 0},
        ],
        "lines": [
            {
                "doc_type": "采购入库",
                "doc_id": 10,
                "source_line_id": 101,
                "debit": 15,
                "credit": 0,
                "tree_level": 0,
                "remaining_amount": 15,
                "statement_amount": 15,
            },
            {
                "doc_type": "采购入库",
                "doc_id": 10,
                "source_line_id": 102,
                "debit": 10,
                "credit": 0,
                "tree_level": 0,
                "remaining_amount": 10,
                "statement_amount": 10,
            },
            {
                "doc_type": "采购入库",
                "doc_id": 11,
                "debit": 200,
                "credit": 0,
                "tree_level": 0,
                "remaining_amount": 200,
                "statement_amount": 200,
            },
        ],
    }
    stats = PartnerStatementService._summarize_eligible_partner_reconciliation(opened)
    assert stats["pending_line_count"] == 2
    assert stats["pending_statement_amount"] == 225.0