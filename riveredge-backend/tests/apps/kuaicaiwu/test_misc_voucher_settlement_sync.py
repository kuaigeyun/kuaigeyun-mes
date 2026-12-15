"""其他费用支出/收入随应付/应收结清与反结清同步状态（单元测试）。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from apps.kuaizhizao.constants.other_voucher_sources import (
    PAYABLE_SOURCE_OTHER_EXPENSE,
    RECEIVABLE_SOURCE_OTHER_INCOME,
)
from apps.kuaizhizao.services.misc_voucher_finance_bridge import MiscVoucherFinanceBridge
from apps.kuaizhizao.services.misc_voucher_posting_service import MiscVoucherPostingService
from infra.exceptions.exceptions import ValidationError


def _make_qs(*, first_val=None, all_val=None):
    qs = MagicMock()
    qs.order_by.return_value = qs
    qs.exclude.return_value = qs
    qs.first = AsyncMock(return_value=first_val)
    qs.all = AsyncMock(return_value=all_val if all_val is not None else [])
    qs.update = AsyncMock(return_value=1)
    qs.delete = AsyncMock(return_value=1)
    return qs


@pytest.mark.asyncio
async def test_sync_expense_flips_draft_to_confirmed_and_links_payment_when_payable_settled(
    monkeypatch,
):
    from apps.kuaizhizao.finance.models.payable import Payable
    from apps.kuaizhizao.finance.models.payment import Payment
    from apps.kuaizhizao.models.other_voucher import OtherExpense

    payable = SimpleNamespace(
        id=88,
        source_type=PAYABLE_SOURCE_OTHER_EXPENSE,
        source_id=42,
        total_amount=Decimal("11487.49"),
        paid_amount=Decimal("11487.49"),
        remaining_amount=Decimal("0.00"),
        status="已结清",
    )
    head = SimpleNamespace(
        id=42,
        expense_code="QZ202611260004",
        status="Draft",
        review_status="已审核",
        created_by=1,
        updated_by=1,
    )
    payment = SimpleNamespace(id=301, payment_code="PK202612030001")

    monkeypatch.setattr(Payable, "get_or_none", AsyncMock(return_value=payable))
    monkeypatch.setattr(OtherExpense, "get_or_none", AsyncMock(return_value=head))
    monkeypatch.setattr(Payment, "get_or_none", AsyncMock(return_value=payment))
    expense_qs = _make_qs()
    monkeypatch.setattr(OtherExpense, "filter", MagicMock(return_value=expense_qs))

    bridge = MiscVoucherFinanceBridge()
    bridge.link_expense_payment = AsyncMock()

    await bridge.sync_expense_status_from_payable(
        tenant_id=2,
        payable_id=88,
        payment_id=301,
        operator_id=7,
        user_name="财务甲",
    )

    expense_qs.update.assert_awaited_once_with(
        status="Confirmed",
        updated_by=7,
        updated_by_name="财务甲",
    )
    bridge.link_expense_payment.assert_awaited_once_with(
        2,
        42,
        "QZ202611260004",
        301,
        "PK202612030001",
        7,
    )


@pytest.mark.asyncio
async def test_sync_expense_reverts_to_draft_and_clears_link_when_payment_unconfirmed(
    monkeypatch,
):
    from apps.kuaizhizao.finance.models.payable import Payable
    from apps.kuaizhizao.models.document_relation import DocumentRelation
    from apps.kuaizhizao.models.other_voucher import OtherExpense

    payable = SimpleNamespace(
        id=88,
        source_type=PAYABLE_SOURCE_OTHER_EXPENSE,
        source_id=42,
        total_amount=Decimal("11487.49"),
        paid_amount=Decimal("0.00"),
        remaining_amount=Decimal("11487.49"),
        status="未付款",
    )
    head = SimpleNamespace(
        id=42,
        expense_code="QZ202611260004",
        status="Confirmed",
        review_status="已审核",
    )

    monkeypatch.setattr(Payable, "get_or_none", AsyncMock(return_value=payable))
    monkeypatch.setattr(OtherExpense, "get_or_none", AsyncMock(return_value=head))
    expense_qs = _make_qs()
    rel_qs = _make_qs()
    monkeypatch.setattr(OtherExpense, "filter", MagicMock(return_value=expense_qs))
    monkeypatch.setattr(DocumentRelation, "filter", MagicMock(return_value=rel_qs))

    bridge = MiscVoucherFinanceBridge()
    await bridge.sync_expense_status_from_payable(
        tenant_id=2,
        payable_id=88,
        operator_id=7,
        user_name="财务甲",
    )

    expense_qs.update.assert_awaited_once_with(
        status="Draft",
        review_status="已审核",
        updated_by=7,
        updated_by_name="财务甲",
    )
    rel_qs.delete.assert_awaited_once()


@pytest.mark.asyncio
async def test_sync_income_flips_draft_to_confirmed_and_reverts_on_unconfirm(monkeypatch):
    from apps.kuaizhizao.finance.models.receipt import Receipt
    from apps.kuaizhizao.finance.models.receivable import Receivable
    from apps.kuaizhizao.models.document_relation import DocumentRelation
    from apps.kuaizhizao.models.other_voucher import OtherIncome

    receivable_settled = SimpleNamespace(
        id=99,
        source_type=RECEIVABLE_SOURCE_OTHER_INCOME,
        source_id=55,
        total_amount=Decimal("500.00"),
        received_amount=Decimal("500.00"),
        remaining_amount=Decimal("0.00"),
        status="已结清",
    )
    head = SimpleNamespace(
        id=55,
        income_code="QS202612040001",
        status="Draft",
        review_status="已审核",
        created_by=1,
        updated_by=1,
    )
    receipt = SimpleNamespace(id=401, receipt_code="SK202612040001")

    monkeypatch.setattr(Receivable, "get_or_none", AsyncMock(return_value=receivable_settled))
    monkeypatch.setattr(OtherIncome, "get_or_none", AsyncMock(return_value=head))
    monkeypatch.setattr(Receipt, "get_or_none", AsyncMock(return_value=receipt))
    income_qs = _make_qs()
    monkeypatch.setattr(OtherIncome, "filter", MagicMock(return_value=income_qs))

    bridge = MiscVoucherFinanceBridge()
    bridge.link_income_receipt = AsyncMock()
    await bridge.sync_income_status_from_receivable(
        tenant_id=2,
        receivable_id=99,
        receipt_id=401,
        operator_id=9,
        user_name="财务乙",
    )

    income_qs.update.assert_awaited_once_with(
        status="Confirmed",
        updated_by=9,
        updated_by_name="财务乙",
    )
    bridge.link_income_receipt.assert_awaited_once_with(
        2,
        55,
        "QS202612040001",
        401,
        "SK202612040001",
        9,
    )

    # 反确认回退
    receivable_open = SimpleNamespace(
        id=99,
        source_type=RECEIVABLE_SOURCE_OTHER_INCOME,
        source_id=55,
        total_amount=Decimal("500.00"),
        received_amount=Decimal("0.00"),
        remaining_amount=Decimal("500.00"),
        status="未收款",
    )
    head.status = "Confirmed"
    income_qs_2 = _make_qs()
    rel_qs = _make_qs()
    monkeypatch.setattr(Receivable, "get_or_none", AsyncMock(return_value=receivable_open))
    monkeypatch.setattr(OtherIncome, "filter", MagicMock(return_value=income_qs_2))
    monkeypatch.setattr(DocumentRelation, "filter", MagicMock(return_value=rel_qs))

    await bridge.sync_income_status_from_receivable(
        tenant_id=2,
        receivable_id=99,
        operator_id=9,
    )

    income_qs_2.update.assert_awaited_once_with(
        status="Draft",
        review_status="已审核",
        updated_by=9,
    )
    rel_qs.delete.assert_awaited_once()


@pytest.mark.asyncio
async def test_unpost_other_expense_blocks_merged_payment_affecting_other_payables(monkeypatch):
    from apps.kuaizhizao.finance.models.settlement import SettlementRecord
    from apps.kuaizhizao.models.other_voucher import OtherExpense

    head = SimpleNamespace(
        id=42,
        expense_code="QZ202611260004",
        status="Confirmed",
        review_status="已审核",
        counterparty_kind="supplier",
        bank_account_id=1,
    )
    payable = SimpleNamespace(id=88)

    monkeypatch.setattr(OtherExpense, "get_or_none", AsyncMock(return_value=head))
    monkeypatch.setattr(
        MiscVoucherFinanceBridge,
        "finance_links_for_expense",
        AsyncMock(return_value={"payable_id": 88, "payment_id": 301}),
    )
    monkeypatch.setattr(
        MiscVoucherFinanceBridge,
        "get_payable_for_expense",
        AsyncMock(return_value=payable),
    )
    other_rel = SimpleNamespace(id=999, debit_doc_id=999)
    monkeypatch.setattr(
        SettlementRecord,
        "filter",
        MagicMock(return_value=_make_qs(first_val=other_rel)),
    )

    svc = MiscVoucherPostingService()
    with pytest.raises(ValidationError, match="关联付款单同时核销了其他应付单"):
        await svc.unpost_other_expense(tenant_id=2, expense_id=42, operator_id=7)
