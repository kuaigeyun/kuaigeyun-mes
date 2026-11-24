"""销售订单业务态 capabilities（唯一真源，与 service 门禁一致）。"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Optional

from infra.exceptions.exceptions import BusinessLogicError

from apps.kuaizhizao.constants import (
    DocumentStatus,
    DemandStatus,
    LEGACY_AUDITED_VALUES,
    ReviewStatus,
    is_submitted_status,
    normalize_status,
)
from apps.kuaizhizao.services.document_action_policy.types import (
    ActionCapability,
    CAPABILITY_REASON_MESSAGES,
    SalesOrderCapabilities,
)
from apps.kuaizhizao.services.order_change.helpers import is_source_order_locked_for_direct_edit


def _cap(allowed: bool, reason: Optional[str] = None) -> ActionCapability:
    return ActionCapability(allowed=allowed, reason=reason if not allowed else None)


def _norm_status(value: Any) -> str:
    return str(value or "").strip()


def _is_draft(status: Any) -> bool:
    return normalize_status(_norm_status(status)) == DemandStatus.DRAFT.value


def _is_pending_review_status(status: Any) -> bool:
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return normalized == DemandStatus.PENDING_REVIEW.value or raw.upper() == "PENDING"


def _is_rejected_status(status: Any) -> bool:
    return normalize_status(_norm_status(status)) == DemandStatus.REJECTED.value


def _is_closed(status: Any) -> bool:
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return normalized == DocumentStatus.CLOSED.value or raw in ("已关闭", "CLOSED", "closed")


def _is_completed_status(status: Any) -> bool:
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return normalized == DocumentStatus.COMPLETED.value or raw in ("已完成", "COMPLETED", "FINISHED")


def _is_cancelled_status(status: Any) -> bool:
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return normalized == DocumentStatus.CANCELLED.value or raw in ("已取消", "CANCELLED")


def _is_confirmed(status: Any) -> bool:
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return normalized == DemandStatus.CONFIRMED.value or raw in ("已确认", "已生效")


def _is_audited_status(status: Any) -> bool:
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return (
        normalized in (DemandStatus.AUDITED.value, DemandStatus.CONFIRMED.value)
        or raw in LEGACY_AUDITED_VALUES
    )


def _is_strictly_audited_status(status: Any) -> bool:
    if _is_confirmed(status):
        return False
    raw = _norm_status(status)
    normalized = normalize_status(raw)
    return normalized == DemandStatus.AUDITED.value or raw in LEGACY_AUDITED_VALUES


def _normalize_review_status(review_status: Any) -> str:
    from apps.kuaizhizao.constants import REVIEW_STATUS_ALIASES

    raw = _norm_status(review_status)
    if not raw:
        return ""
    return REVIEW_STATUS_ALIASES.get(raw, raw.upper())


def _is_review_approved(review_status: Any) -> bool:
    return _normalize_review_status(review_status) == ReviewStatus.APPROVED.value


def _is_review_pending(review_status: Any) -> bool:
    return _normalize_review_status(review_status) == ReviewStatus.PENDING.value


def _executable_base(order: Any) -> tuple[bool, Optional[str]]:
    status = getattr(order, "status", None)
    if _is_closed(status):
        return False, "sales_order.push.closed"
    if _is_cancelled_status(status):
        return False, "sales_order.push.cancelled"
    if _is_completed_status(status):
        return False, "sales_order.push.completed"
    return True, None


def _push_base(order: Any) -> tuple[bool, Optional[str]]:
    ok, reason = _executable_base(order)
    if not ok:
        return ok, reason
    if not _is_audited_status(getattr(order, "status", None)):
        return False, "sales_order.push.requires_approved"
    return True, None


def _can_withdraw_submitted(order: Any) -> bool:
    """已提交可撤销提交；待审核可撤回审核。已确认走反审核。"""
    status = getattr(order, "status", None)
    if is_submitted_status(str(status or "")) or _is_pending_review_status(status):
        return True
    return False


def derive_sales_order_capabilities(
    order: Any,
    *,
    review_submitted: Optional[bool] = None,
    pushed_to_computation: bool = False,
    has_items: bool = True,
    has_line_work_orders: bool = False,
    computation_pushed_blocks_withdraw: bool = False,
    has_returnable_qty: bool = False,
    has_pushable_qty: bool = False,
    has_remaining_work_order_qty: bool = True,
    has_existing_delivery_project: bool = False,
    has_downstream_documents: bool = False,
    has_remaining_invoice_amount: bool = True,
    has_purchasable_remaining: bool = False,
    require_purchase_requisition: bool = False,
    require_shipment_notice_before_delivery: bool = False,
    has_prepayment_receipt: bool = False,
    procurement_fulfillment_mode: Optional[str] = None,
) -> SalesOrderCapabilities:
    status = getattr(order, "status", None)
    review_status = getattr(order, "review_status", None)

    # update — 未锁定且草稿/待审核（与 update_sales_order 一致）
    update_allowed = False
    update_reason = "sales_order.update.not_allowed"
    if is_source_order_locked_for_direct_edit(_norm_status(status), review_status):
        update_reason = "sales_order.update.locked"
    elif _is_draft(status) or _is_pending_review_status(status) or _is_rejected_status(status):
        update_allowed = True
    update_cap = _cap(update_allowed, update_reason if not update_allowed else None)

    # update_attachments — 与整单 update 解耦；已审核后仍可在附件中心补充（已取消除外）
    if _is_cancelled_status(status):
        update_attachments_cap = _cap(False, "sales_order.update_attachments.cancelled")
    else:
        update_attachments_cap = _cap(True)

    from apps.kuaizhizao.services.document_action_policy.review_submission_gate import (
        allows_delete_unsubmitted,
        allows_submit_unsubmitted,
        allows_approve_submitted_pending,
    )

    # delete — 草稿/驳回/误标待审可删；业务已提交或正式待审须先撤销/撤回
    submitted = is_submitted_status(str(status or ""))
    delete_status_ok = (not submitted) and allows_delete_unsubmitted(
        status, review_status, review_submitted=review_submitted
    )
    delete_allowed = delete_status_ok and not has_downstream_documents
    delete_reason = None
    if has_downstream_documents:
        delete_reason = "sales_order.delete.has_downstream"
    elif submitted:
        delete_reason = "sales_order.delete.submitted"
    elif not delete_status_ok:
        delete_reason = "sales_order.delete.not_allowed"
    delete_cap = _cap(delete_allowed, delete_reason)

    submit_allowed = (not submitted) and allows_submit_unsubmitted(
        status, review_status, review_submitted=review_submitted
    )
    submit_cap = _cap(
        submit_allowed,
        "sales_order.submit.not_draft" if not submit_allowed else None,
    )

    approve_ok = allows_approve_submitted_pending(
        status, review_status, review_submitted=review_submitted
    )
    approve_cap = _cap(
        approve_ok,
        "sales_order.approve.not_pending" if not approve_ok else None,
    )

    # close — 与 _validate_can_close_sales_order 一致
    close_allowed = False
    close_reason = "sales_order.close.not_allowed"
    if _is_closed(status):
        close_reason = "sales_order.close.already_closed"
    elif _is_cancelled_status(status):
        close_reason = "sales_order.close.cancelled"
    elif _is_completed_status(status):
        close_reason = "sales_order.close.completed"
    elif _is_draft(status):
        close_reason = "sales_order.close.draft_use_delete"
    elif _is_pending_review_status(status) and not _is_review_approved(review_status):
        close_reason = "sales_order.close.pending_review"
    elif _is_rejected_status(status) or _normalize_review_status(review_status) == ReviewStatus.REJECTED.value:
        close_reason = "sales_order.close.rejected"
    elif not _is_review_approved(review_status):
        close_reason = "sales_order.close.not_approved"
    else:
        close_allowed = True
    close_cap = _cap(close_allowed, close_reason if not close_allowed else None)

    # reopen — 撤回关闭：仅已关闭可恢复
    reopen_allowed = _is_closed(status)
    reopen_cap = _cap(
        reopen_allowed,
        "sales_order.reopen.not_closed" if not reopen_allowed else None,
    )

    # print — 默认无业务态限制；未审核禁打由 enricher / print_unaudited_gate 统一处理
    print_cap = _cap(True)

    # withdraw_submit — 批量撤回提交
    withdraw_submit_allowed = False
    withdraw_submit_reason = "sales_order.withdraw_submit.not_allowed"
    exec_ok, exec_reason = _executable_base(order)
    if not exec_ok:
        withdraw_submit_reason = exec_reason or withdraw_submit_reason
    elif computation_pushed_blocks_withdraw:
        withdraw_submit_reason = "sales_order.withdraw_submit.computation_pushed"
    elif _can_withdraw_submitted(order):
        withdraw_submit_allowed = True
    withdraw_submit_cap = _cap(
        withdraw_submit_allowed,
        withdraw_submit_reason if not withdraw_submit_allowed else None,
    )

    # revoke_approval — 已审核/已生效且审核通过，或已驳回（终态除外）；
    # 有下游时禁止变更审核态，已审核订单变更须走销售变更单
    revoke_allowed = False
    revoke_reason = "sales_order.revoke_approval.not_allowed"
    if _is_closed(status) or _is_completed_status(status) or _is_cancelled_status(status):
        revoke_allowed = False
    elif has_downstream_documents:
        revoke_reason = "sales_order.revoke_approval.has_downstream"
    elif _is_rejected_status(status):
        revoke_allowed = True
        revoke_reason = None
    elif _is_review_approved(review_status) and (
        _is_audited_status(status) or _is_confirmed(status)
    ):
        revoke_allowed = True
        revoke_reason = None
    revoke_cap = _cap(
        revoke_allowed,
        revoke_reason if not revoke_allowed else None,
    )

    push_ok, push_reason = _push_base(order)

    # push_computation
    push_computation_allowed = False
    push_computation_reason = push_reason or "sales_order.push_computation.not_allowed"
    if push_ok:
        if pushed_to_computation:
            push_computation_reason = "sales_order.push_computation.already_pushed"
        elif has_line_work_orders:
            push_computation_reason = "sales_order.push_computation.line_work_orders"
        elif not has_remaining_work_order_qty:
            push_computation_reason = "sales_order.push_work_order.no_remaining"
        else:
            push_computation_allowed = True
    push_computation_cap = _cap(
        push_computation_allowed,
        push_computation_reason if not push_computation_allowed else None,
    )

    # withdraw_computation
    withdraw_computation_allowed = push_ok and pushed_to_computation
    withdraw_computation_cap = _cap(
        withdraw_computation_allowed,
        push_reason or "sales_order.withdraw_computation.not_allowed"
        if not withdraw_computation_allowed
        else None,
    )

    # push_work_order
    push_work_order_allowed = False
    push_work_order_reason = push_reason or "sales_order.push_work_order.not_allowed"
    if push_ok:
        if pushed_to_computation:
            push_work_order_reason = "sales_order.push_work_order.computation_pushed"
        elif not has_items:
            push_work_order_reason = "sales_order.push_work_order.no_items"
        elif not has_remaining_work_order_qty:
            push_work_order_reason = "sales_order.push_work_order.no_remaining"
        else:
            push_work_order_allowed = True
    push_work_order_cap = _cap(
        push_work_order_allowed,
        push_work_order_reason if not push_work_order_allowed else None,
    )

    # push_shipment_notice / push_sales_delivery / push_invoice — 须已审核、有明细且存在可下推数量
    def _push_shipment_or_delivery_cap(not_allowed_key: str, no_qty_key: str) -> ActionCapability:
        allowed = False
        reason = push_reason or not_allowed_key
        if push_ok:
            if not has_items:
                reason = "sales_order.push.no_items"
            elif not has_pushable_qty:
                reason = no_qty_key
            else:
                allowed = True
                reason = None
        return _cap(allowed, reason if not allowed else None)

    push_shipment_cap = _push_shipment_or_delivery_cap(
        "sales_order.push_shipment.not_allowed",
        "sales_order.push_shipment.no_backorder",
    )
    if require_shipment_notice_before_delivery:
        push_delivery_cap = _cap(
            False,
            "sales_order.push_delivery.require_shipment_notice",
        )
    else:
        push_delivery_cap = _push_shipment_or_delivery_cap(
            "sales_order.push_delivery.not_allowed",
            "sales_order.push_delivery.no_backorder",
        )

    push_invoice_allowed = False
    push_invoice_reason = push_reason or "sales_order.push_invoice.not_allowed"
    if push_ok:
        if not has_items:
            push_invoice_reason = "sales_order.push.no_items"
        elif not has_remaining_invoice_amount:
            push_invoice_reason = "sales_order.push_invoice.already_fully_invoiced"
        else:
            push_invoice_allowed = True
            push_invoice_reason = None
    push_invoice_cap = _cap(
        push_invoice_allowed,
        push_invoice_reason if not push_invoice_allowed else None,
    )

    prepay_allowed = False
    prepay_reason = push_reason or "sales_order.push_prepayment.not_audited"
    prepay_amount = Decimal(str(getattr(order, "prepayment_amount", 0) or 0))
    if push_ok:
        if prepay_amount <= 0:
            prepay_reason = "sales_order.push_prepayment.no_amount"
        elif has_prepayment_receipt:
            prepay_reason = "sales_order.push_prepayment.already_exists"
        else:
            prepay_allowed = True
            prepay_reason = None
    push_prepayment_cap = _cap(
        prepay_allowed,
        prepay_reason if not prepay_allowed else None,
    )

    # push_sales_return — 须已审核且有已交货数量
    push_return_allowed = False
    push_return_reason = push_reason or "sales_order.push_return.not_allowed"
    if push_ok:
        if not has_items:
            push_return_reason = "sales_order.push.no_items"
        elif not has_returnable_qty:
            push_return_reason = "sales_order.push_return.no_delivered"
        else:
            push_return_allowed = True
            push_return_reason = None
    push_return_cap = _cap(
        push_return_allowed,
        push_return_reason if not push_return_allowed else None,
    )

    push_delivery_project_allowed = False
    push_delivery_project_reason = push_reason or "sales_order.push_delivery_project.not_allowed"
    if push_ok:
        if not has_items:
            push_delivery_project_reason = "sales_order.push_delivery_project.no_items"
        elif has_existing_delivery_project:
            push_delivery_project_reason = "sales_order.push_delivery_project.already_exists"
        else:
            push_delivery_project_allowed = True
            push_delivery_project_reason = None
    push_delivery_project_cap = _cap(
        push_delivery_project_allowed,
        push_delivery_project_reason if not push_delivery_project_allowed else None,
    )

    # push_purchase_requisition / push_purchase_order — 明细含剩余可采购件（Buy）
    from apps.kuaizhizao.services.sales_order_procurement_mode import (
        PROCUREMENT_MODE_ORDER,
        PROCUREMENT_MODE_REQUISITION,
        normalize_procurement_fulfillment_mode,
    )

    resolved_mode = normalize_procurement_fulfillment_mode(procurement_fulfillment_mode)
    if not resolved_mode:
        resolved_mode = normalize_procurement_fulfillment_mode(
            getattr(order, "procurement_fulfillment_mode", None)
        )

    push_pr_allowed = False
    push_pr_reason = push_reason or "sales_order.push_purchase_requisition.not_allowed"
    if push_ok:
        if resolved_mode == PROCUREMENT_MODE_ORDER:
            push_pr_reason = "sales_order.push_purchase_requisition.mode_locked_order"
        elif not has_items:
            push_pr_reason = "sales_order.push.no_items"
        elif not has_purchasable_remaining:
            push_pr_reason = "sales_order.push_purchase_requisition.no_buy_items"
        else:
            push_pr_allowed = True
            push_pr_reason = None
    push_pr_cap = _cap(push_pr_allowed, push_pr_reason if not push_pr_allowed else None)

    push_po_allowed = False
    push_po_reason = push_reason or "sales_order.push_purchase_order.not_allowed"
    if push_ok:
        if require_purchase_requisition:
            push_po_reason = "sales_order.push_purchase_order.require_requisition"
        elif resolved_mode == PROCUREMENT_MODE_REQUISITION:
            push_po_reason = "sales_order.push_purchase_order.mode_locked_requisition"
        elif not has_items:
            push_po_reason = "sales_order.push.no_items"
        elif not has_purchasable_remaining:
            push_po_reason = "sales_order.push_purchase_order.no_buy_items"
        else:
            push_po_allowed = True
            push_po_reason = None
    push_po_cap = _cap(push_po_allowed, push_po_reason if not push_po_allowed else None)

    # create_change_order — 不可直接改单且已审核可执行
    create_change_allowed = (
        not update_allowed
        and push_ok
        and is_source_order_locked_for_direct_edit(_norm_status(status), review_status)
    )
    create_change_cap = _cap(
        create_change_allowed,
        "sales_order.create_change.not_allowed" if not create_change_allowed else None,
    )

    backfill_contract_allowed = False
    backfill_contract_reason = push_reason or "sales_order.backfill_contract.not_allowed"
    if push_ok:
        if getattr(order, "contract_id", None):
            backfill_contract_reason = "sales_order.backfill_contract.already_linked"
        elif getattr(order, "is_release_order", False):
            backfill_contract_reason = "sales_order.backfill_contract.release_order"
        elif not has_items:
            backfill_contract_reason = "sales_order.push.no_items"
        else:
            backfill_contract_allowed = True
            backfill_contract_reason = None
    backfill_contract_cap = _cap(
        backfill_contract_allowed,
        backfill_contract_reason if not backfill_contract_allowed else None,
    )

    return SalesOrderCapabilities(
        update=update_cap,
        update_attachments=update_attachments_cap,
        delete=delete_cap,
        submit=submit_cap,
        approve=approve_cap,
        close=close_cap,
        reopen=reopen_cap,
        print=print_cap,
        withdraw_submit=withdraw_submit_cap,
        revoke_approval=revoke_cap,
        push_computation=push_computation_cap,
        withdraw_computation=withdraw_computation_cap,
        push_work_order=push_work_order_cap,
        push_shipment_notice=push_shipment_cap,
        push_sales_delivery=push_delivery_cap,
        push_invoice=push_invoice_cap,
        push_prepayment=push_prepayment_cap,
        push_sales_return=push_return_cap,
        push_delivery_project=push_delivery_project_cap,
        push_purchase_requisition=push_pr_cap,
        push_purchase_order=push_po_cap,
        create_change_order=create_change_cap,
        backfill_sales_contract=backfill_contract_cap,
    )


def assert_sales_order_capability(
    order: Any,
    action: str,
    *,
    pushed_to_computation: bool = False,
    has_items: bool = True,
    has_line_work_orders: bool = False,
    computation_pushed_blocks_withdraw: bool = False,
    has_returnable_qty: bool = False,
    has_pushable_qty: bool = False,
    has_remaining_work_order_qty: bool = True,
    has_existing_delivery_project: bool = False,
    has_downstream_documents: bool = False,
    has_remaining_invoice_amount: bool = True,
    has_purchasable_remaining: bool = False,
    require_purchase_requisition: bool = False,
    require_shipment_notice_before_delivery: bool = False,
    has_prepayment_receipt: bool = False,
    review_submitted: Optional[bool] = None,
    procurement_fulfillment_mode: Optional[str] = None,
) -> None:
    caps = derive_sales_order_capabilities(
        order,
        review_submitted=review_submitted,
        pushed_to_computation=pushed_to_computation,
        has_items=has_items,
        has_line_work_orders=has_line_work_orders,
        computation_pushed_blocks_withdraw=computation_pushed_blocks_withdraw,
        has_returnable_qty=has_returnable_qty,
        has_pushable_qty=has_pushable_qty,
        has_remaining_work_order_qty=has_remaining_work_order_qty,
        has_existing_delivery_project=has_existing_delivery_project,
        has_downstream_documents=has_downstream_documents,
        has_remaining_invoice_amount=has_remaining_invoice_amount,
        has_purchasable_remaining=has_purchasable_remaining,
        require_purchase_requisition=require_purchase_requisition,
        require_shipment_notice_before_delivery=require_shipment_notice_before_delivery,
        has_prepayment_receipt=has_prepayment_receipt,
        procurement_fulfillment_mode=procurement_fulfillment_mode,
    )
    from apps.kuaizhizao.services.document_action_policy.print_unaudited_gate import (
        apply_print_unaudited_gate_to_capabilities,
    )
    from infra.services.business_config_service import peek_allow_print_unaudited

    tenant_id = int(getattr(order, "tenant_id", 0) or 0)
    allow_print = peek_allow_print_unaudited(tenant_id) if tenant_id else True
    caps = apply_print_unaudited_gate_to_capabilities(
        caps, order, allow_print_unaudited=allow_print
    )
    cap_map = {
        "update": caps.update,
        "update_attachments": caps.update_attachments,
        "delete": caps.delete,
        "submit": caps.submit,
        "approve": caps.approve,
        "close": caps.close,
        "reopen": caps.reopen,
        "print": caps.print,
        "withdraw_submit": caps.withdraw_submit,
        "revoke_approval": caps.revoke_approval,
        "push_computation": caps.push_computation,
        "withdraw_computation": caps.withdraw_computation,
        "push_work_order": caps.push_work_order,
        "push_shipment_notice": caps.push_shipment_notice,
        "push_sales_delivery": caps.push_sales_delivery,
        "push_invoice": caps.push_invoice,
        "push_prepayment": caps.push_prepayment,
        "push_sales_return": caps.push_sales_return,
        "push_delivery_project": caps.push_delivery_project,
        "push_purchase_requisition": caps.push_purchase_requisition,
        "push_purchase_order": caps.push_purchase_order,
        "create_change_order": caps.create_change_order,
        "backfill_sales_contract": caps.backfill_sales_contract,
    }
    cap = cap_map.get(action)
    if cap is None:
        raise ValueError(f"Unknown sales order capability action: {action}")
    if not cap.allowed:
        msg = CAPABILITY_REASON_MESSAGES.get(cap.reason or "", cap.reason or "操作不允许")
        raise BusinessLogicError(msg)
