"""收付款方式常量（与前端 financeSharedOptions 存值一致）。"""

from __future__ import annotations

from typing import Optional

from infra.exceptions.exceptions import ValidationError

BANK_TRANSFER_PAYMENT_METHOD = "银行转账"
CASH_PAYMENT_METHOD = "现金"
NOTE_PAYMENT_METHOD = "票据"
PREPAYMENT_OFFSET_PAYMENT_METHOD = "预付抵扣"
EMPLOYEE_ADVANCE_PAYMENT_METHOD = "员工垫付"


def is_employee_advance_payment_method(method: Optional[str]) -> bool:
    return str(method or "").strip() == EMPLOYEE_ADVANCE_PAYMENT_METHOD


def is_prepayment_offset_payment_method(method: Optional[str]) -> bool:
    return str(method or "").strip() == PREPAYMENT_OFFSET_PAYMENT_METHOD


def hides_supplier_payee_account(method: Optional[str]) -> bool:
    """预付抵扣/员工垫付不填供应商收款账户。"""
    return is_employee_advance_payment_method(method) or is_prepayment_offset_payment_method(method)


def normalize_payment_method(method: Optional[str]) -> str:
    return str(method or "").strip()


def assert_payment_voucher_payee_fields(
    *,
    payment_method: Optional[str],
    advance_payee_id: Optional[int],
    advance_payee_name: Optional[str],
    settlement_type: Optional[str] = None,
) -> None:
    method = normalize_payment_method(payment_method)
    if str(settlement_type or "normal") == "refund" and is_employee_advance_payment_method(method):
        raise ValidationError("退款单不可使用员工垫付")

    if is_employee_advance_payment_method(method):
        if not advance_payee_id or not str(advance_payee_name or "").strip():
            raise ValidationError("员工垫付须指定领款人")
        return

    if advance_payee_id or str(advance_payee_name or "").strip():
        raise ValidationError("非员工垫付不可填写领款人")


def assert_payment_application_payee_fields(
    *,
    payment_method: Optional[str],
    advance_payee_id: Optional[int],
    advance_payee_name: Optional[str],
) -> None:
    if is_employee_advance_payment_method(payment_method):
        if not advance_payee_id or not str(advance_payee_name or "").strip():
            raise ValidationError("员工垫付须指定领款人")
