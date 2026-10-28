"""其他费用支出申请 capabilities"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Optional

from infra.exceptions.exceptions import BusinessLogicError

from apps.kuaizhizao.services.document_action_policy.other_expense import (
    is_other_expense_approved_status,
    is_other_expense_draft_status,
    is_other_expense_pending_status,
    is_other_expense_rejected_status,
)
from apps.kuaizhizao.services.document_action_policy.types import ActionCapability


def _cap(allowed: bool, reason: Optional[str] = None) -> ActionCapability:
    return ActionCapability(allowed=allowed, reason=reason if not allowed else None)


def derive_other_expense_application_capabilities(
    row: Any,
    *,
    has_linked_expense: bool = False,
) -> dict[str, ActionCapability]:
    st = str(getattr(row, "status", "") or "")
    remaining = Decimal(str(getattr(row, "remaining_amount", 0) or 0))
    pushed = Decimal(str(getattr(row, "pushed_amount", 0) or 0))

    draft = is_other_expense_draft_status(st)
    pending = is_other_expense_pending_status(st)
    rejected = is_other_expense_rejected_status(st)
    approved = is_other_expense_approved_status(st)

    update_ok = draft or pending or rejected
    delete_ok = draft or rejected
    submit_ok = draft or rejected
    approve_ok = pending
    push_ok = approved and remaining > 0

    revoke_ok = approved and pushed <= 0 and not has_linked_expense
    revoke_reason = None
    if has_linked_expense or pushed > 0:
        revoke_reason = "other_expense_application.revoke_approval.has_expense"
    elif not approved:
        revoke_reason = "other_expense_application.revoke_approval.not_allowed"

    return {
        "update": _cap(update_ok, "other_expense_application.update.not_allowed" if not update_ok else None),
        "delete": _cap(delete_ok, "other_expense_application.delete.not_allowed" if not delete_ok else None),
        "submit": _cap(submit_ok, "other_expense_application.submit.not_allowed" if not submit_ok else None),
        "approve": _cap(approve_ok, "other_expense_application.approve.not_allowed" if not approve_ok else None),
        "reject": _cap(approve_ok, "other_expense_application.approve.not_allowed" if not approve_ok else None),
        "withdraw_submit": _cap(approve_ok, "other_expense_application.withdraw.not_allowed" if not approve_ok else None),
        "revoke_approval": _cap(revoke_ok, revoke_reason),
        "push_other_expense": _cap(
            push_ok,
            "other_expense_application.push_other_expense.not_allowed" if not push_ok else None,
        ),
        "print": _cap(True),
    }


def assert_other_expense_application_capability(
    row: Any,
    action: str,
    *,
    has_linked_expense: bool = False,
) -> None:
    caps = derive_other_expense_application_capabilities(
        row, has_linked_expense=has_linked_expense
    )
    cap = caps.get(action)
    if not cap or not cap.allowed:
        reason = cap.reason if cap else "other_expense_application.action.not_allowed"
        raise BusinessLogicError(reason)
