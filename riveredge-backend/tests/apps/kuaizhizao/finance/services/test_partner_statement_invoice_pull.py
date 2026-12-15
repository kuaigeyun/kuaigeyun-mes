"""对账单购销发票源解析（纯函数）。"""

from decimal import Decimal

import pytest

from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
    PartnerStatementInvoiceBudget,
    apply_invoice_budget_to_pull_preview,
    batch_statement_pull_list_metrics,
    _invoiced_amount_from_prefetch,
    extract_statement_source_doc_ids,
    invoice_source_doc_type_for_mode,
    invoice_source_type_for_mode,
    parse_partner_statement_id_csv,
    resolve_pull_preview_invoice_cap,
    resolve_statement_invoice_period_amount,
    resolve_statement_invoice_source_ids,
    snapshot_ids_for_api,
    sum_statement_invoice_period_amount,
)
from infra.exceptions.exceptions import BusinessLogicError


def test_parse_partner_statement_id_csv():
    assert parse_partner_statement_id_csv("11, 22,,0") == [11, 22]


def test_doc_type_by_mode_customer():
    assert invoice_source_doc_type_for_mode("Customer", "by_invoice") == "销售出库"
    assert invoice_source_doc_type_for_mode("Customer", "immediate") == "应收单"


def test_doc_type_by_mode_supplier():
    assert invoice_source_doc_type_for_mode("Supplier", "by_invoice") == "采购入库"
    assert invoice_source_doc_type_for_mode("Supplier", "immediate") == "应付单"


def test_source_type_mapping():
    assert invoice_source_type_for_mode("Customer", "by_invoice") == "sales_delivery"
    assert invoice_source_type_for_mode("Customer", "immediate") == "receivable"
    assert invoice_source_type_for_mode("Supplier", "by_invoice") == "purchase_receipt"
    assert invoice_source_type_for_mode("Supplier", "immediate") == "payable"


def test_extract_statement_lines_filters():
    details = {
        "lines": [
            {"doc_type": "采购入库", "doc_id": 10, "tree_level": 0, "debit": 100},
            {"doc_type": "采购入库", "doc_id": 10, "tree_level": 0, "debit": 50},
            {"doc_type": "采购入库", "doc_id": 11, "tree_level": 1, "debit": 99},
            {"doc_type": "应付单", "doc_id": 12, "tree_level": 0, "debit": 80},
        ]
    }
    assert extract_statement_source_doc_ids(details, "采购入库") == [10]
    assert extract_statement_source_doc_ids(details, "应付单") == [12]


def test_extract_statement_lines_filters_customer_receivable():
    details = {
        "lines": [
            {"doc_type": "销售出库", "doc_id": 20, "tree_level": 0, "debit": 100},
            {"doc_type": "应收单", "doc_id": 22, "tree_level": 0, "debit": 80},
        ]
    }
    assert extract_statement_source_doc_ids(details, "销售出库") == [20]
    assert extract_statement_source_doc_ids(details, "应收单") == [22]


def test_resolve_and_snapshot_ids_supplier_by_invoice_outsource_only():
    snap = resolve_statement_invoice_source_ids(
        partner_type="Supplier",
        ledger_posting_mode="by_invoice",
        transaction_details={
            "lines": [
                {"doc_type": "工序委外收货", "doc_id": 88, "tree_level": 0, "statement_amount": 1200},
            ]
        },
    )
    assert snap.source_type == "outsource_order_receipt"
    assert snap.outsource_order_receipt_ids == [88]
    api = snapshot_ids_for_api(snap)
    assert api["outsource_order_receipt_ids"] == [88]
    assert api["receipt_ids"] == []


def test_resolve_and_snapshot_ids_supplier_by_invoice():
    snap = resolve_statement_invoice_source_ids(
        partner_type="Supplier",
        ledger_posting_mode="by_invoice",
        transaction_details={
            "lines": [
                {"doc_type": "采购入库", "doc_id": 7, "tree_level": 0, "statement_amount": 1},
            ]
        },
    )
    assert snap.source_type == "purchase_receipt"
    assert snap.source_ids == [7]
    api = snapshot_ids_for_api(snap)
    assert api["receipt_ids"] == [7]
    assert api["payable_ids"] == []


def test_invoiced_amount_from_prefetch_receipt_occ():
    occ = {1: Decimal("100"), 2: Decimal("50")}
    assert (
        _invoiced_amount_from_prefetch(
            "purchase_receipt",
            [1, 2],
            receipt_occ=occ,
            outsource_occ={},
            pushed_by_type={},
        )
        == Decimal("150")
    )


@pytest.mark.asyncio
async def test_batch_statement_pull_list_metrics_empty():
    out = await batch_statement_pull_list_metrics(1, side="purchase", statements=[])
    assert out == {}


def test_resolve_pull_preview_invoice_cap_priority():
    preview = {
        "partner_statement_invoice_budget": 2500,
        "max_push_total": 2580,
        "items": [{"max_push_quantity": 2580}],
    }
    assert resolve_pull_preview_invoice_cap(preview) == Decimal("2500")


def test_resolve_pull_preview_invoice_cap_detail_lines_amount():
    preview = {
        "items": [{"max_push_quantity": 99}],
        "detail_lines": [
            {"max_push_amount": 600, "max_push_quantity": 3},
            {"max_push_amount": 40, "max_push_quantity": 1},
        ],
    }
    assert resolve_pull_preview_invoice_cap(preview) == Decimal("640")


def test_statement_period_sum_tax_inclusive_unchanged():
    details = {
        "amount_basis": "tax_inclusive",
        "lines": [
            {"doc_type": "采购入库", "doc_id": 1, "tree_level": 0, "statement_amount": 113},
        ],
    }
    assert sum_statement_invoice_period_amount(details, "采购入库") == Decimal("113")


def test_statement_period_sum_tax_exclusive_converts():
    details = {
        "amount_basis": "tax_exclusive",
        "lines": [
            {
                "doc_type": "采购入库",
                "doc_id": 1,
                "tree_level": 0,
                "statement_amount": 100,
                "amount_excluding_tax": 1000,
                "amount_including_tax": 1130,
            },
        ],
    }
    assert sum_statement_invoice_period_amount(details, "采购入库") == Decimal("113.00")


def test_statement_period_tax_exclusive_missing_parts_raises():
    details = {
        "amount_basis": "tax_exclusive",
        "lines": [
            {"doc_type": "采购入库", "doc_id": 1, "tree_level": 0, "statement_amount": 100},
        ],
    }
    with pytest.raises(BusinessLogicError):
        sum_statement_invoice_period_amount(details, "采购入库")


def test_apply_invoice_budget_expands_preview_when_statement_cap_exceeds_items():
    preview = {
        "items": [{"max_push_quantity": 2500}],
        "detail_lines": [
            {
                "max_push_amount": 1500,
                "max_push_quantity": 4,
                "quantity": 10,
                "invoiced_quantity": 6,
                "gross_amount": 1500,
            },
            {"max_push_amount": 1000, "max_push_quantity": 10, "quantity": 10, "invoiced_quantity": 0},
        ],
        "max_push_total": 2500.0,
    }
    budget = PartnerStatementInvoiceBudget(
        period_amount=Decimal("2580"),
        source_pushable=Decimal("2580"),
        invoiced=Decimal("0"),
        invoiceable=Decimal("2580"),
    )
    apply_invoice_budget_to_pull_preview(preview, budget)
    assert preview["max_push_total"] == 2500.0
    assert preview["partner_statement_invoice_budget"] == 2580.0
    assert preview["items"][0]["max_push_quantity"] == 2500.0
    assert preview["detail_lines"][0]["max_push_amount"] == 1500.0
    assert preview["detail_lines"][1]["max_push_amount"] == 1000.0
    assert preview["detail_lines"][0]["max_push_quantity"] == 4.0
    assert preview["detail_lines"][1]["max_push_quantity"] == 10.0


def test_apply_invoice_budget_scales_preview():
    preview = {
        "items": [{"max_push_quantity": 1500}, {"max_push_quantity": 1080}],
        "max_push_total": 2580.0,
    }
    budget = PartnerStatementInvoiceBudget(
        period_amount=Decimal("2580"),
        source_pushable=Decimal("2500"),
        invoiced=Decimal("0"),
        invoiceable=Decimal("2500"),
    )
    apply_invoice_budget_to_pull_preview(preview, budget)
    assert preview["max_push_total"] == 2500.0
    assert preview["partner_statement_invoice_budget"] == 2500.0
    assert resolve_pull_preview_invoice_cap(preview) == Decimal("2500")
    assert preview["items"][0]["max_push_quantity"] < 1500.0


def test_apply_invoice_budget_keeps_detail_line_caps_when_header_below_line_sum():
    preview = {
        "detail_lines": [
            {
                "max_push_amount": 1320,
                "max_push_quantity": 14,
                "quantity": 14,
                "invoiced_quantity": 0,
                "gross_amount": 1320,
            },
            {
                "max_push_amount": 825,
                "max_push_quantity": 14,
                "quantity": 14,
                "invoiced_quantity": 0,
                "gross_amount": 825,
            },
        ],
    }
    budget = PartnerStatementInvoiceBudget(
        period_amount=Decimal("2145"),
        source_pushable=Decimal("2145"),
        invoiced=Decimal("426.8"),
        invoiceable=Decimal("1718.20"),
    )
    apply_invoice_budget_to_pull_preview(preview, budget)
    assert preview["detail_lines"][0]["max_push_amount"] == 1320
    assert preview["detail_lines"][1]["max_push_amount"] == 825
    assert preview["detail_lines"][0]["max_push_quantity"] == 14
    assert preview["detail_lines"][1]["max_push_quantity"] == 14
    assert preview["max_push_total"] == 1718.20
    assert preview["partner_statement_invoice_budget"] == 1718.20


def test_apply_invoice_budget_keeps_detail_line_caps_unscaled():
    preview = {
        "items": [{"max_push_quantity": 2580}],
        "detail_lines": [
            {
                "max_push_amount": 120,
                "max_push_quantity": 2,
                "quantity": 2,
                "invoiced_quantity": 0,
                "gross_amount": 120,
            }
        ],
        "max_push_total": 2580.0,
    }
    budget = PartnerStatementInvoiceBudget(
        period_amount=Decimal("2580"),
        source_pushable=Decimal("2500"),
        invoiced=Decimal("0"),
        invoiceable=Decimal("2500"),
    )
    apply_invoice_budget_to_pull_preview(preview, budget)
    assert preview["detail_lines"][0]["max_push_amount"] == 120.0
    assert preview["detail_lines"][0]["max_push_quantity"] == 2.0
    assert preview["partner_statement_invoice_budget"] == 2500.0


@pytest.mark.asyncio
async def test_sum_statement_source_invoiced_prefers_occupancy(monkeypatch):
    from apps.kuaizhizao.finance.services import partner_statement_invoice_pull as mod

    async def fake_occ(_tenant_id, _ids):
        return {1: Decimal("600")}

    async def fake_pushed(_tenant_id, _source_type, source_ids):
        return {int(i): Decimal("900") for i in source_ids}

    monkeypatch.setattr(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines.batch_purchase_receipt_invoice_occupied_incl_totals",
        fake_occ,
    )
    monkeypatch.setattr(mod, "sum_pushed_by_source_type", fake_pushed)
    total = await mod.sum_statement_source_invoiced_amount(1, "purchase_receipt", [1])
    assert total == Decimal("600")


@pytest.mark.asyncio
async def test_invoice_pull_metrics_single_caliber(monkeypatch):
    from apps.kuaizhizao.finance.services import partner_statement_invoice_pull as mod

    async def fake_invoiced(_tenant_id, _source_type, _source_ids):
        return Decimal("0")

    async def fake_source_pushable(_tenant_id, _source_type, _source_ids):
        return Decimal("2500")

    monkeypatch.setattr(mod, "sum_statement_source_invoiced_amount", fake_invoiced)
    monkeypatch.setattr(mod, "sum_source_invoice_pushable_remaining", fake_source_pushable)

    budget = await mod.resolve_partner_statement_invoice_budget(
        1,
        side="purchase",
        source_type="purchase_receipt",
        source_ids=[9],
        statement_period_amount=Decimal("2580"),
    )
    assert budget.invoiceable == Decimal("2580")
    assert budget.source_pushable == Decimal("2500")

    invoiced, remaining, allowed, _reason = await mod.compute_statement_invoice_pull_metrics(
        1,
        side="purchase",
        source_ids=[9],
        source_type="purchase_receipt",
        statement_period_amount=Decimal("2580"),
    )
    assert invoiced == 0
    assert remaining == 2580
    assert allowed is True


def test_resolve_immediate_receivable():
    snap = resolve_statement_invoice_source_ids(
        partner_type="Customer",
        ledger_posting_mode="immediate",
        transaction_details={
            "lines": [
                {"doc_type": "应收单", "doc_id": 3, "tree_level": 0, "debit": 2},
            ]
        },
    )
    assert snap.source_type == "receivable"
    assert snap.source_ids == [3]
    assert snapshot_ids_for_api(snap)["receivable_ids"] == [3]


def test_resolve_immediate_supplier_uses_purchase_receipt():
    details = {
        "lines": [
            {
                "doc_type": "采购入库",
                "doc_id": 701,
                "tree_level": 0,
                "statement_amount": 1130,
            },
            {
                "doc_type": "应付单",
                "doc_id": 802,
                "tree_level": 0,
                "statement_amount": 1130,
            },
        ]
    }
    snap = resolve_statement_invoice_source_ids(
        partner_type="Supplier",
        ledger_posting_mode="immediate",
        transaction_details=details,
    )
    assert snap.source_type == "purchase_receipt"
    assert snap.source_ids == [701]
    assert snap.purchase_receipt_ids == [701]
    period = resolve_statement_invoice_period_amount(
        side="purchase",
        snapshot=snap,
        transaction_details=details,
    )
    assert period == Decimal("1130")


def test_resolve_immediate_supplier_payable_only():
    snap = resolve_statement_invoice_source_ids(
        partner_type="Supplier",
        ledger_posting_mode="immediate",
        transaction_details={
            "lines": [
                {"doc_type": "应付单", "doc_id": 99, "tree_level": 0, "statement_amount": 500},
            ]
        },
    )
    assert snap.source_type == "payable"
    assert snap.source_ids == [99]


def test_resolve_immediate_customer_uses_sales_delivery():
    snap = resolve_statement_invoice_source_ids(
        partner_type="Customer",
        ledger_posting_mode="immediate",
        transaction_details={
            "lines": [
                {"doc_type": "销售出库", "doc_id": 44, "tree_level": 0, "statement_amount": 200},
                {"doc_type": "应收单", "doc_id": 55, "tree_level": 0, "statement_amount": 200},
            ]
        },
    )
    assert snap.source_type == "sales_delivery"
    assert snap.source_ids == [44]


@pytest.mark.asyncio
async def test_covered_source_ids_include_immediate_ledger_receipts(monkeypatch):
    from types import SimpleNamespace

    from apps.kuaizhizao.finance.services import partner_statement_invoice_pull as mod

    stmt = SimpleNamespace(
        review_status="已审核",
        status="Confirmed",
        ledger_posting_mode="immediate",
        partner_type="Supplier",
        transaction_details={
            "lines": [
                {"doc_type": "采购入库", "doc_id": 701, "tree_level": 0, "statement_amount": 80},
            ]
        },
    )

    async def _fake_filter(*args, **kwargs):
        return [stmt]

    monkeypatch.setattr(
        "apps.kuaizhizao.finance.models.partner_statement.PartnerStatement.filter",
        _fake_filter,
    )

    covered = await mod._covered_source_ids_from_statements(1, [1], side="purchase")
    assert covered == {701}
    assert await mod.receipts_covered_by_audited_partner_statements(1, [1], [701])


@pytest.mark.asyncio
async def test_batch_statement_pull_list_metrics_does_not_smear_shared_receipt(monkeypatch):
    from types import SimpleNamespace

    from apps.kuaizhizao.finance.services.partner_statement_line_invoice_map import (
        StatementInvoiceItemOccupancy,
    )

    stmt_invoiced = SimpleNamespace(
        id=1,
        partner_type="Supplier",
        ledger_posting_mode="immediate",
        transaction_details={
            "lines": [
                {
                    "doc_type": "采购入库",
                    "doc_id": 10,
                    "tree_level": 0,
                    "statement_amount": 400,
                }
            ]
        },
    )
    stmt_other = SimpleNamespace(
        id=2,
        partner_type="Supplier",
        ledger_posting_mode="immediate",
        transaction_details={
            "lines": [
                {
                    "doc_type": "采购入库",
                    "doc_id": 10,
                    "tree_level": 0,
                    "statement_amount": 380,
                }
            ]
        },
    )

    async def fake_stmt_inv(_tenant_id, _ids, *, side, restrict_source_ids=None):
        assert side == "purchase"
        return {
            1: StatementInvoiceItemOccupancy(
                invoiced=Decimal("160.00"),
                detail_line_count=1,
                invoiced_line_count=1,
            ),
            2: StatementInvoiceItemOccupancy(
                invoiced=Decimal("0.00"),
                detail_line_count=2,
                invoiced_line_count=0,
            ),
        }

    monkeypatch.setattr(
        "apps.kuaizhizao.finance.services.partner_statement_line_invoice_map.batch_statement_invoiced_from_invoice_items",
        fake_stmt_inv,
    )
    out = await batch_statement_pull_list_metrics(
        1,
        side="purchase",
        statements=[stmt_invoiced, stmt_other],
        include_purchase_line_stats=True,
    )
    assert out[1].invoiced == 160.0
    assert out[1].invoiceable == 240.0
    assert out[1].invoiced_line_count == 1
    assert out[2].invoiced == 0.0
    assert out[2].invoiceable == 380.0
    assert out[2].detail_line_count == 2
    assert out[2].invoiced_line_count == 0