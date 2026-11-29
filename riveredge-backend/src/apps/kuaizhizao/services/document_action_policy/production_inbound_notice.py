"""生产入库通知单 capabilities（对称收货通知）。"""

from __future__ import annotations

from typing import Any, Optional

from infra.exceptions.exceptions import BusinessLogicError

from apps.kuaizhizao.constants import is_submitted_status
from apps.kuaizhizao.services.document_action_policy.types import (
    ActionCapability,
    CAPABILITY_REASON_MESSAGES,
    ProductionInboundNoticeCapabilities,
)

_PENDING_STATUS = "待入库"
_NOTIFIED_STATUS = "已通知"
_RECEIPT_WITHDRAWABLE = frozenset({"草稿", "draft", "DRAFT", "待入库"})

_REVIEW_APPROVED = frozenset({"审核通过", "已通过", "已审核", "approved", "APPROVED"})
_REVIEW_REJECTED = frozenset({"审核驳回", "已驳回", "rejected", "REJECTED", "驳回"})
_REVIEW_PENDING = frozenset({"待审核", "pending_review", "pending_approval", "pending", "PENDING"})


def _cap(allowed: bool, reason: Optional[str] = None) -> ActionCapability:
    return ActionCapability(allowed=allowed, reason=reason if not allowed else None)


def _norm(value: Any) -> str:
    return str(value or "").strip()


def _is_pending(status: Any) -> bool:
    return _norm(status) == _PENDING_STATUS


def _is_notified(status: Any) -> bool:
    return _norm(status) == _NOTIFIED_STATUS


def _review_approved(review_status: Any) -> bool:
    raw = _norm(review_status)
    return raw in _REVIEW_APPROVED or raw.lower() in _REVIEW_APPROVED


def _review_editable(review_status: Any) -> bool:
    raw = _norm(review_status)
    return raw in {"", "草稿", "draft", "DRAFT"} or raw in _REVIEW_REJECTED or raw.lower() in _REVIEW_REJECTED


def derive_production_inbound_notice_capabilities(
    notice: Any,
    *,
    has_items: bool = True,
    has_warehouse: bool = True,
    receipt_withdrawable: bool = True,
) -> ProductionInboundNoticeCapabilities:
    status = getattr(notice, "status", None)
    review = getattr(notice, "review_status", None)
    pending_business = _is_pending(status)
    editable_review = _review_editable(review)

    if not pending_business:
        update_reason = "production_inbound_notice.update.not_pending"
    elif is_submitted_status(review):
        update_reason = "production_inbound_notice.update.submitted"
    elif not editable_review:
        update_reason = "production_inbound_notice.update.not_draft"
    else:
        update_reason = None
    update_cap = _cap(not update_reason, update_reason)

    delete_cap = _cap(
        pending_business and editable_review and not is_submitted_status(review),
        "production_inbound_notice.delete.not_allowed",
    )

    notify_allowed = (
        pending_business
        and _review_approved(review)
        and has_items
        and has_warehouse
    )
    notify_cap = _cap(
        notify_allowed,
        None
        if notify_allowed
        else (
            "production_inbound_notice.notify.not_approved"
            if not _review_approved(review)
            else "production_inbound_notice.notify.not_allowed"
        ),
    )

    withdraw_cap = _cap(
        _is_notified(status) and receipt_withdrawable,
        "production_inbound_notice.withdraw.not_allowed",
    )

    return ProductionInboundNoticeCapabilities(
        update=update_cap,
        delete=delete_cap,
        notify=notify_cap,
        withdraw=withdraw_cap,
        print=_cap(True),
        submit=_cap(editable_review and pending_business, "production_inbound_notice.submit.not_allowed"),
        withdraw_submit=_cap(
            is_submitted_status(review) and not _review_approved(review),
            "production_inbound_notice.withdraw_submit.not_allowed",
        ),
        approve=_cap(
            is_submitted_status(review) and not _review_approved(review),
            "production_inbound_notice.approve.not_allowed",
        ),
        revoke_approval=_cap(_review_approved(review), "production_inbound_notice.revoke_approval.not_allowed"),
    )


def assert_production_inbound_notice_capability(
    notice: Any,
    action: str,
    *,
    has_items: bool = True,
    has_warehouse: bool = True,
    receipt_withdrawable: bool = True,
) -> None:
    caps = derive_production_inbound_notice_capabilities(
        notice,
        has_items=has_items,
        has_warehouse=has_warehouse,
        receipt_withdrawable=receipt_withdrawable,
    )
    cap_map = {
        "update": caps.update,
        "delete": caps.delete,
        "notify": caps.notify,
        "withdraw": caps.withdraw,
        "print": caps.print,
        "submit": caps.submit,
        "withdraw_submit": caps.withdraw_submit,
        "approve": caps.approve,
        "revoke_approval": caps.revoke_approval,
    }
    cap = cap_map.get(action)
    if cap is None:
        raise ValueError(f"Unknown production inbound notice capability: {action}")
    if not cap.allowed:
        msg = CAPABILITY_REASON_MESSAGES.get(cap.reason or "", cap.reason or "操作不允许")
        raise BusinessLogicError(msg)


def enrich_production_inbound_notice_capabilities_on_response(
    notice: Any,
    response: Any,
    *,
    has_items: bool = True,
    has_warehouse: bool = True,
    receipt_withdrawable: bool = True,
) -> Any:
    caps = derive_production_inbound_notice_capabilities(
        notice,
        has_items=has_items,
        has_warehouse=has_warehouse,
        receipt_withdrawable=receipt_withdrawable,
    )
    if hasattr(response, "model_copy"):
        return response.model_copy(update={"capabilities": caps})
    data = response.model_dump() if hasattr(response, "model_dump") else dict(response)
    data["capabilities"] = caps
    return type(response)(**data)