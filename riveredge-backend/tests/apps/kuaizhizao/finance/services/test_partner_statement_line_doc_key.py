from datetime import date
from decimal import Decimal

from apps.kuaizhizao.finance.services.partner_statement_service import (
    PartnerStatementService,
    _line_doc_key,
    _statement_line_sort_key,
)


def test_line_doc_key_statement_ledger_doc_types():
    assert _line_doc_key("销售出库", 101) == ("sales_delivery", 101)
    assert _line_doc_key("采购入库", 202) == ("purchase_receipt", 202)
    assert _line_doc_key("工序委外收货", 303) == ("outsource_process_receipt", 303)


def test_statement_line_sort_key_mixed_date_and_str():
    """合并按月结未立账行（仅 date 字符串）与应付/付款行（sort_date date）排序不抛错。"""
    rows = [
        {"sort_date": date(2026, 11, 17), "doc_type": "付款单", "doc_id": 1},
        {"date": "2026-11-17", "doc_type": "采购入库", "doc_id": 2},
    ]
    rows.sort(key=_statement_line_sort_key)
    assert rows[0]["doc_id"] == 1


def test_build_line_amount_override_map_accepts_sales_delivery():
    svc = PartnerStatementService()
    overrides = svc._build_line_amount_override_map(
        [{"doc_type": "销售出库", "doc_id": 9, "statement_amount": 3900}]
    )
    assert overrides == {("sales_delivery", 9): Decimal("3900.00")}