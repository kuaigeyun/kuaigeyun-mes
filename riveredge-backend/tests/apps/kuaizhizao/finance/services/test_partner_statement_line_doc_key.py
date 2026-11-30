from datetime import date
from decimal import Decimal

from apps.kuaizhizao.finance.schemas.finance import PartnerStatementLineResponse
from apps.kuaizhizao.finance.services.partner_statement_service import (
    PartnerStatementService,
    _document_level_override_map,
    _line_doc_key,
    _overrides_use_material_granularity,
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


def test_document_level_override_map_sums_material_keys():
    merged = _document_level_override_map(
        {
            ("purchase_receipt", 9, 850): Decimal("30.00"),
            ("purchase_receipt", 9, 851): Decimal("25.00"),
        }
    )
    assert merged == {("purchase_receipt", 9): Decimal("55.00")}


def test_apply_doc_overrides_accepts_doc_type_label():
    svc = PartnerStatementService()
    document_lines = [
        {
            "doc_type_label": "采购入库",
            "doc_id": 652,
            "doc_amount": 355,
            "debit": 55,
            "credit": 0,
            "statement_amount": 55,
            "remaining_amount": 55,
        }
    ]
    prior_map = {("purchase_receipt", 652): Decimal("300.00")}
    overrides = {("purchase_receipt", 652): Decimal("55.00")}
    rebuilt = svc._apply_line_amount_overrides_to_preview_lines(
        document_lines, prior_map, overrides
    )
    assert len(rebuilt) == 1
    assert float(rebuilt[0]["statement_amount"]) == 55.0


def test_apply_material_overrides_keeps_only_selected_source_line():
    svc = PartnerStatementService()
    lines = [
        {
            "doc_type": "采购入库",
            "doc_id": 100,
            "source_line_id": 1,
            "doc_amount": 330,
            "remaining_amount": 330,
            "debit": 330,
            "credit": 0,
            "material_code": "A",
        },
        {
            "doc_type": "采购入库",
            "doc_id": 100,
            "source_line_id": 2,
            "doc_amount": 480,
            "remaining_amount": 480,
            "debit": 480,
            "credit": 0,
            "material_code": "B",
        },
    ]
    overrides = svc._build_line_amount_override_map(
        [
            {
                "doc_type": "采购入库",
                "doc_id": 100,
                "source_line_id": 2,
                "statement_amount": 480,
            }
        ]
    )
    assert _overrides_use_material_granularity(overrides)
    rebuilt = svc._apply_statement_line_overrides_to_lines(lines, overrides)
    assert len(rebuilt) == 1
    assert rebuilt[0]["source_line_id"] == 2
    assert float(rebuilt[0]["statement_amount"]) == 480.0


def test_preview_line_response_keeps_source_line_and_material():
    row = PartnerStatementLineResponse.model_validate(
        {
            "date": "2026-11-30",
            "doc_type": "采购入库",
            "doc_code": "CGSD202611300002",
            "doc_id": 100,
            "line_kind": "material",
            "source_line_id": 22,
            "material_code": "BCP10002",
            "material_name": "线束半成品",
            "statement_amount": 480,
            "remaining_amount": 480,
        }
    )
    dumped = row.model_dump()
    assert dumped["source_line_id"] == 22
    assert dumped["material_code"] == "BCP10002"
    assert dumped["material_name"] == "线束半成品"