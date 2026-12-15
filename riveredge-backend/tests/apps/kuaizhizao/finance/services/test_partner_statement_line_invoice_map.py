"""对账单行 ↔ 发票明细：已收票按本单行记账，禁止把共用入库占用摊到其它对账单。"""

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.finance.services.partner_statement_line_invoice_map import (
    _line_source_tuple,
    aggregate_statement_invoice_item_occupancy,
)


def test_line_source_tuple_from_invoice_item_payload():
    assert _line_source_tuple(
        {
            "source_doc_type": "purchase_receipt",
            "source_doc_id": 10,
            "source_line_id": 99,
        }
    ) == ("purchase_receipt", 10, 99)


def test_line_source_tuple_from_preview_receipt_line():
    assert _line_source_tuple(
        {
            "purchase_receipt_id": 10,
            "purchase_receipt_item_id": 99,
        }
    ) == ("purchase_receipt", 10, 99)


def test_aggregate_does_not_smear_shared_receipt_occupancy():
    lines = [
        SimpleNamespace(id=11, statement_id=1, line_kind="material"),
        SimpleNamespace(id=21, statement_id=2, line_kind="material"),
        SimpleNamespace(id=22, statement_id=2, line_kind="material"),
    ]
    items = [
        SimpleNamespace(
            purchase_invoice_id=900,
            partner_statement_line_id=11,
            amount=Decimal("141.59"),
            tax_amount=Decimal("18.41"),
            source_doc_id=10,
        ),
    ]
    out = aggregate_statement_invoice_item_occupancy(
        [1, 2],
        lines,
        items,
        {900},
        invoice_fk="purchase_invoice_id",
    )
    assert out[1].invoiced == Decimal("160.00")
    assert out[1].detail_line_count == 1
    assert out[1].invoiced_line_count == 1
    assert out[2].invoiced == Decimal("0.00")
    assert out[2].detail_line_count == 2
    assert out[2].invoiced_line_count == 0
