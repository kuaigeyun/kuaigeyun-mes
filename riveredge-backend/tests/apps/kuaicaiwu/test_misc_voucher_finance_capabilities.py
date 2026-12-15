"""其他费用收支 capabilities 与挂账门禁（纯单元）。"""

from types import SimpleNamespace

from apps.kuaizhizao.services.document_action_policy.other_income import (
    derive_other_income_capabilities,
)
from apps.kuaizhizao.services.document_action_policy.other_expense import (
    derive_other_expense_capabilities,
)


def test_other_income_confirm_requires_receivable_and_bank():
    row = SimpleNamespace(
        status="Approved",
        counterparty_kind="customer",
        bank_account_id=1,
    )
    caps_no_ar = derive_other_income_capabilities(row, has_receivable=False, has_receipt=False)
    assert caps_no_ar["confirm"].allowed is False
    assert caps_no_ar["confirm"].reason == "other_income.confirm.no_receivable"

    caps_ok = derive_other_income_capabilities(row, has_receivable=True, has_receipt=False)
    assert caps_ok["confirm"].allowed is True
    assert caps_ok["push_receipt"].allowed is True


def test_other_expense_confirm_requires_supplier_payable():
    row = SimpleNamespace(
        status="Draft",
        review_status="已审核",
        counterparty_kind="supplier",
        bank_account_id=2,
    )
    caps = derive_other_expense_capabilities(
        row,
        has_payable=True,
        has_payment=False,
        payable_open=True,
        has_department=True,
    )
    assert caps["push_payment"].allowed is True
    assert caps["push_payment_application"].allowed is True


def test_other_expense_payment_application_blocks_direct_payment():
    row = SimpleNamespace(
        status="Draft",
        review_status="已审核",
        counterparty_kind="supplier",
        bank_account_id=2,
    )
    caps = derive_other_expense_capabilities(
        row,
        has_payable=True,
        has_payment=False,
        has_open_payment_application=True,
        payable_open=False,
        has_department=True,
    )
    assert caps["push_payment"].allowed is False
    assert caps["push_payment"].reason == "other_expense.push_payment.has_payment_application"
    assert caps["push_payment_application"].allowed is False
    assert caps["push_payment_application"].reason == (
        "other_expense.push_payment_application.no_open_amount"
    )


def test_other_expense_employee_cannot_push_payment_application():
    row = SimpleNamespace(
        status="Draft",
        review_status="已审核",
        counterparty_kind="employee",
        bank_account_id=None,
    )
    caps = derive_other_expense_capabilities(
        row,
        has_payable=False,
        has_payment=False,
        has_department=True,
    )
    assert caps["push_payment_application"].allowed is False
    assert caps["push_payment_application"].reason == (
        "other_expense.push_payment_application.need_supplier"
    )
