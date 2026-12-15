"""两张对账单合并明细收票：部分件数后二次预览各行已开数量须一致（双入库单）。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy import (
    record_detail_purchase_invoice_occupancy,
)
from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
    PurchaseInvoicePullService,
)


def _receipt_fragment(
    receipt_id: int,
    code: str,
    *,
    item_specs: list[tuple[int, str, Decimal, Decimal]],
    invoiced_qty_by_item: dict[int, Decimal],
    invoiced_amt_by_item: dict[int, Decimal],
):
    """构造单张入库 preview 片段（行价税与已占用）。"""
    detail_lines = []
    for item_id, mat, line_gross, line_qty in item_specs:
        occ_qty = invoiced_qty_by_item.get(item_id, Decimal("0"))
        occ_amt = invoiced_amt_by_item.get(item_id, Decimal("0"))
        max_push = line_gross - occ_amt
        max_push_qty = line_qty - occ_qty
        detail_lines.append(
            {
                "purchase_receipt_item_id": item_id,
                "purchase_receipt_id": receipt_id,
                "source_doc_code": code,
                "material_code": mat,
                "quantity": float(line_qty),
                "invoiced_quantity": float(occ_qty),
                "gross_amount": float(line_gross),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(max_push_qty),
                "line_no": len(detail_lines) + 1,
            }
        )
    return {
        "supplier_id": 2,
        "supplier_name": "厂商2",
        "source_code": code,
        "items": [],
        "detail_lines": detail_lines,
        "has_blocking_issues": False,
        "max_push_total": float(sum(line_gross - invoiced_amt_by_item.get(i, Decimal("0")) for i, _, line_gross, _ in item_specs)),
    }


@pytest.mark.asyncio
async def test_record_detail_writes_occupancy_for_both_receipts_on_one_invoice():
    """合并一张 PI 含两张入库行时，占用按 receipt 分两次写入。"""
    invoice = SimpleNamespace(id=900, invoice_code="PI-TEST", created_by=1)
    items = [
        SimpleNamespace(
            id=1,
            source_doc_type="purchase_receipt",
            source_doc_id=100,
            source_line_id=10,
            amount=Decimal("58.41"),
            tax_amount=Decimal("7.59"),
            quantity=Decimal("1"),
        ),
        SimpleNamespace(
            id=2,
            source_doc_type="purchase_receipt",
            source_doc_id=100,
            source_line_id=11,
            amount=Decimal("101.77"),
            tax_amount=Decimal("13.23"),
            quantity=Decimal("1"),
        ),
        SimpleNamespace(
            id=3,
            source_doc_type="purchase_receipt",
            source_doc_id=200,
            source_line_id=20,
            amount=Decimal("106.19"),
            tax_amount=Decimal("13.81"),
            quantity=Decimal("2"),
        ),
        SimpleNamespace(
            id=4,
            source_doc_type="purchase_receipt",
            source_doc_id=200,
            source_line_id=21,
            amount=Decimal("730.09"),
            tax_amount=Decimal("94.91"),
            quantity=Decimal("5"),
        ),
    ]
    pri_map = {
        10: SimpleNamespace(id=10, receipt_id=100),
        11: SimpleNamespace(id=11, receipt_id=100),
        20: SimpleNamespace(id=20, receipt_id=200),
        21: SimpleNamespace(id=21, receipt_id=200),
    }
    recorded: list[tuple[int, list]] = []

    async def fake_record(tenant_id, receipt_id, invoice_id, amount, *, line_selections=None, created_by=None):
        recorded.append((int(receipt_id), list(line_selections or [])))

    with patch(
        "apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy.PurchaseInvoice.get_or_none",
        new=AsyncMock(return_value=invoice),
    ), patch(
        "apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy.PurchaseInvoiceItem.filter",
    ) as mock_items_filter, patch(
        "apps.kuaizhizao.models.purchase_receipt_item.PurchaseReceiptItem.filter",
        new=AsyncMock(return_value=list(pri_map.values())),
    ), patch(
        "apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy.record_purchase_receipt_invoice_occupancy",
        new=AsyncMock(side_effect=fake_record),
    ), patch(
        "apps.kuaizhizao.finance.services.purchase_invoice_pull_service.PurchaseInvoicePullService"
    ) as pull_cls, patch(
        "apps.kuaizhizao.models.purchase_receipt.PurchaseReceipt.filter",
        new=AsyncMock(
            return_value=[
                SimpleNamespace(id=100, receipt_code="CGSD202611280004"),
                SimpleNamespace(id=200, receipt_code="CGSD202611160002"),
            ]
        ),
    ):
        mock_qs = MagicMock()
        mock_qs.order_by = MagicMock(return_value=mock_qs)
        mock_qs.all = AsyncMock(return_value=items)
        mock_items_filter.return_value = mock_qs
        pull_cls.return_value.create_pull_relation = AsyncMock()

        await record_detail_purchase_invoice_occupancy(
            1, 900, created_by=1, skip_occupy_purge=True
        )

    assert {rid for rid, _ in recorded} == {100, 200}
    by_receipt = dict(recorded)
    assert len(by_receipt[100]) == 2
    assert len(by_receipt[200]) == 2
    assert by_receipt[200][0]["quantity"] == Decimal("2.0000")
    assert by_receipt[200][1]["quantity"] == Decimal("5.0000")


@pytest.mark.asyncio
async def test_second_merge_preview_shows_invoiced_qty_on_both_receipts_after_partial_save():
    """模拟：第一次各开行部分件数后，二次合并预览第二张入库也应带回 invoiced_quantity。"""
    svc = PurchaseInvoicePullService()

    # 第一次收票后：280004 两行各开 1 件；160002 两行各开 2 件与 5 件
    frag_a = _receipt_fragment(
        100,
        "CGSD202611280004",
        item_specs=[
            (10, "BCP10001", Decimal("745.80"), Decimal("11")),
            (11, "BCP10002", Decimal("1494.60"), Decimal("15")),
        ],
        invoiced_qty_by_item={10: Decimal("1"), 11: Decimal("1")},
        invoiced_amt_by_item={10: Decimal("74.58"), 11: Decimal("99.64")},
    )
    frag_b = _receipt_fragment(
        200,
        "CGSD202611160002",
        item_specs=[
            (20, "YL10001", Decimal("135.60"), Decimal("2")),
            (21, "CP10002", Decimal("990.65"), Decimal("15")),
        ],
        invoiced_qty_by_item={20: Decimal("2"), 21: Decimal("5")},
        invoiced_amt_by_item={20: Decimal("135.60"), 21: Decimal("330.22")},
    )

    with patch.object(
        svc,
        "preview_pull_from_purchase_receipt",
        new=AsyncMock(side_effect=[frag_a, frag_b]),
    ), patch(
        "apps.kuaizhizao.finance.services.partner_statement_invoice_pull.resolve_budget_for_statements",
        new=AsyncMock(
            return_value=SimpleNamespace(
                invoiceable=Decimal("5000"),
                period_amount=Decimal("5000"),
                source_pushable=Decimal("5000"),
                invoiced=Decimal("0"),
            )
        ),
    ), patch(
        "apps.kuaizhizao.finance.services.partner_statement_line_invoice_map.maybe_attach_partner_statement_line_ids",
        new=AsyncMock(),
    ):
        preview = await svc.preview_pull_from_purchase_receipts(
            1,
            [100, 200],
            partner_statement_ids=[501, 502],
        )

    lines = preview.get("detail_lines") or []
    assert len(lines) == 4
    by_item = {int(r["purchase_receipt_item_id"]): r for r in lines}
    assert by_item[10]["invoiced_quantity"] == pytest.approx(1.0)
    assert by_item[11]["invoiced_quantity"] == pytest.approx(1.0)
    assert by_item[20]["invoiced_quantity"] == pytest.approx(2.0)
    assert by_item[21]["invoiced_quantity"] == pytest.approx(5.0)


@pytest.mark.asyncio
async def test_explicit_occupancy_scopes_existing_check_to_receipt():
    """已有占用判断须按 purchase_receipt_id，避免多入库合并开票第二张被跳过。"""
    from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
        PurchaseReceiptLineFinanceOccupancyService,
    )

    svc = PurchaseReceiptLineFinanceOccupancyService()
    persist_calls: list[int] = []
    filter_kwargs: list[dict] = []

    async def fake_persist(tenant_id, receipt_id, **kwargs):
        persist_calls.append(int(receipt_id))

    def filter_side_effect(**kwargs):
        filter_kwargs.append(kwargs)
        mock_qs = MagicMock()
        mock_qs.count = AsyncMock(return_value=0)
        return mock_qs

    with patch.object(svc, "_persist_slices", side_effect=fake_persist), patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service.PurchaseReceiptLineFinanceOccupancy.filter",
        side_effect=filter_side_effect,
    ):
        await svc.record_receipt_finance_occupancy_explicit(
            1,
            100,
            occupancy_kind="invoice",
            target_doc_type="PurchaseInvoice",
            target_doc_id=99,
            slices=[(1, Decimal("1"), Decimal("10"))],
        )
        await svc.record_receipt_finance_occupancy_explicit(
            1,
            200,
            occupancy_kind="invoice",
            target_doc_type="PurchaseInvoice",
            target_doc_id=99,
            slices=[(2, Decimal("1"), Decimal("20"))],
        )

    assert persist_calls == [100, 200]
    assert filter_kwargs[1].get("purchase_receipt_id") == 200


@pytest.mark.asyncio
async def test_second_pull_bug_when_receipt2_occupancy_qty_missing():
    """复现用户截图：第二张入库占用只有金额、件数为 0 时，已开数量表现为未开。"""
    frag_a = _receipt_fragment(
        100,
        "CGSD202611280004",
        item_specs=[(10, "BCP10001", Decimal("745.80"), Decimal("11"))],
        invoiced_qty_by_item={10: Decimal("1")},
        invoiced_amt_by_item={10: Decimal("74.58")},
    )
    frag_b = _receipt_fragment(
        200,
        "CGSD202611160002",
        item_specs=[(20, "YL10001", Decimal("135.60"), Decimal("2"))],
        invoiced_qty_by_item={20: Decimal("0")},
        invoiced_amt_by_item={20: Decimal("120")},  # 有金额占用、无件数
    )
    lines = (frag_a["detail_lines"] + frag_b["detail_lines"])
    row20 = next(r for r in lines if r["purchase_receipt_item_id"] == 20)
    # 前端 formatQty：0 显示为「—」
    assert row20["invoiced_quantity"] == 0.0
    assert row20["max_push_quantity"] == pytest.approx(2.0)