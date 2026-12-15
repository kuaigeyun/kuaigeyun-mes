"""统一审核执行分发（注册表驱动）。

`POST /core/uni-audit/{entity_type}/{entity_id}/{action}` 的业务分发层：
把统一动作（submit/approve/reject/revoke/withdraw）路由到对应实体的业务方法。

- 实体集合受 `manifest.audit`（audit_registry）约束：未声明的 entity_type 显式报错。
- 动作集合固定为 5 个；未注册实体或未实现动作显式报错，不做兜底。
- 权限：动作 → 标准权限 action 的映射在 `action_permission_for`，由 API 层据
  `entry.resource` 拼成权限码后命令式校验。
"""

from __future__ import annotations

import inspect
from typing import Any, Optional, Dict

from core.config.audit_registry import all_entries, entry_by_entity_type
from core.services.approval.uni_audit_handlers import HANDLERS
from infra.exceptions.exceptions import ValidationError

UNI_AUDIT_ACTIONS = (
    "submit",
    "submit_review",
    "approve",
    "reject",
    "revoke",
    "withdraw",
    "recall_own",
    "transfer",
    "add_sign",
    "delegate",
    "urge",
)

# 动作 → 标准权限 action（withdraw/urge 与提交同权；高级动作走 review）
_ACTION_PERMISSION = {
    "submit": "submit",
    "submit_review": "submit",
    "approve": "approve",
    "reject": "reject",
    "revoke": "revoke",
    "withdraw": "submit",
    "recall_own": "approve",
    "transfer": "approve",
    "add_sign": "approve",
    "delegate": "approve",
    "urge": "submit",
}


def action_permission_for(action: str) -> str:
    """返回该动作对应的标准权限 action（用于拼权限码）。"""
    act = (action or "").strip().lower()
    if act not in _ACTION_PERMISSION:
        raise ValidationError(f"不支持的审核动作: {action}")
    return _ACTION_PERMISSION[act]


async def _edit_sales_order(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.sales_order import SalesOrderUpdate
    from apps.kuaizhizao.services.sales_order_service import SalesOrderService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "sales_order", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = SalesOrderUpdate.model_validate(body)
    svc = SalesOrderService()
    result = await svc.update_sales_order(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "sales_order", entity_id, edit_ctx
    )
    return result


async def _edit_purchase_order(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.purchase import PurchaseOrderUpdate
    from apps.kuaizhizao.services.purchase_service import PurchaseService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "purchase_order", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = PurchaseOrderUpdate.model_validate(body)
    svc = PurchaseService()
    result = await svc.update_purchase_order(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "purchase_order", entity_id, edit_ctx
    )
    return result


async def _edit_quotation(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.quotation import QuotationUpdate
    from apps.kuaizhizao.services.quotation_service import QuotationService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "quotation", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = QuotationUpdate.model_validate(body)
    svc = QuotationService()
    result = await svc.update_quotation(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "quotation", entity_id, edit_ctx
    )
    return result


async def _edit_demand(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.demand import DemandUpdate
    from apps.kuaizhizao.services.demand_service import DemandService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "demand", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = DemandUpdate.model_validate(body)
    svc = DemandService()
    result = await svc.update_demand(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "demand", entity_id, edit_ctx
    )
    return result


async def _edit_sales_contract(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.sales_contract import SalesContractUpdate
    from apps.kuaizhizao.services.sales_contract_service import SalesContractService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "sales_contract", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = SalesContractUpdate.model_validate(body)
    svc = SalesContractService()
    result = await svc.update_contract(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "sales_contract", entity_id, edit_ctx
    )
    return result


async def _edit_purchase_request(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.purchase_requisition import PurchaseRequisitionUpdate
    from apps.kuaizhizao.services.purchase_requisition_service import PurchaseRequisitionService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "purchase_request", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = PurchaseRequisitionUpdate.model_validate(body)
    svc = PurchaseRequisitionService()
    result = await svc.update_requisition(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "purchase_request", entity_id, edit_ctx
    )
    return result


async def _edit_sales_forecast(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.sales import SalesForecastUpdate
    from apps.kuaizhizao.services.sales_service import SalesForecastService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "sales_forecast", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = SalesForecastUpdate.model_validate(body)
    svc = SalesForecastService()
    result = await svc.update_sales_forecast(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "sales_forecast", entity_id, edit_ctx
    )
    return result


async def _edit_sales_order_change(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.order_change import SalesOrderChangeUpdate
    from apps.kuaizhizao.services.sales_order_change_service import SalesOrderChangeService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "sales_order_change", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = SalesOrderChangeUpdate.model_validate(body)
    svc = SalesOrderChangeService()
    result = await svc.update_change_order(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "sales_order_change", entity_id, edit_ctx
    )
    return result


async def _edit_purchase_order_change(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.order_change import PurchaseOrderChangeUpdate
    from apps.kuaizhizao.services.purchase_order_change_service import PurchaseOrderChangeService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "purchase_order_change", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = PurchaseOrderChangeUpdate.model_validate(body)
    svc = PurchaseOrderChangeService()
    result = await svc.update_change_order(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "purchase_order_change", entity_id, edit_ctx
    )
    return result


async def _edit_purchase_inquiry(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaizhizao.schemas.purchase_inquiry import PurchaseInquiryUpdate
    from apps.kuaizhizao.services.purchase_inquiry_service import PurchaseInquiryService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "purchase_inquiry", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    update_data = PurchaseInquiryUpdate.model_validate(body)
    svc = PurchaseInquiryService()
    result = await svc.update_inquiry(
        tenant_id,
        entity_id,
        update_data,
        user_id,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "purchase_inquiry", entity_id, edit_ctx
    )
    return result


async def _edit_kuaioa_leave(
    *,
    tenant_id: int,
    entity_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str],
) -> Any:
    from apps.kuaioa.schemas.leave import LeaveRequestUpdate
    from apps.kuaioa.services.leave_service import LeaveRequestService
    from core.services.approval.approval_edit_guard import ApprovalEditGuard
    from infra.models.user import User

    edit_ctx = await ApprovalEditGuard.assert_approver_can_edit(
        tenant_id, "kuaioa_leave", entity_id, user_id
    )
    body = dict(payload or {})
    body.pop("comment", None)
    user = await User.get_or_none(id=user_id)
    if not user:
        raise ValidationError("用户不存在")
    update_data = LeaveRequestUpdate.model_validate(body)
    svc = LeaveRequestService()
    result = await svc.update_request(
        tenant_id,
        entity_id,
        update_data,
        user,
        approval_edit_context=edit_ctx,
        approval_edit_comment=comment,
    )
    await ApprovalEditGuard.refresh_instance_context_if_needed(
        tenant_id, "kuaioa_leave", entity_id, edit_ctx
    )
    return result


_EDIT_DISPATCH = {
    "sales_order": _edit_sales_order,
    "purchase_order": _edit_purchase_order,
    "quotation": _edit_quotation,
    "demand": _edit_demand,
    "sales_contract": _edit_sales_contract,
    "purchase_request": _edit_purchase_request,
    "sales_forecast": _edit_sales_forecast,
    "sales_order_change": _edit_sales_order_change,
    "purchase_order_change": _edit_purchase_order_change,
    "purchase_inquiry": _edit_purchase_inquiry,
    "kuaioa_leave": _edit_kuaioa_leave,
}


async def execute_uni_audit_edit(
    *,
    entity_type: str,
    entity_id: int,
    tenant_id: int,
    user_id: int,
    payload: Dict[str, Any],
    comment: Optional[str] = None,
) -> Any:
    from core.services.approval.approval_app_override import resolve_edit_override
    from core.services.approval.approval_audit_scope import resolve_audit_entry_for_entity

    entry = await resolve_audit_entry_for_entity(
        tenant_id, entity_type, entity_id
    )
    if entry is None:
        raise ValidationError(f"实体 {entity_type} 未在任何 manifest.audit 中声明为可审核")
    handler = await resolve_edit_override(tenant_id, entry.entity_type)
    if handler is None:
        handler = _EDIT_DISPATCH.get(entry.entity_type)
    if handler is None:
        raise ValidationError(f"实体 {entity_type} 尚未接入审核中改单")
    return await handler(
        tenant_id=tenant_id,
        entity_id=entity_id,
        user_id=user_id,
        payload=payload,
        comment=comment,
    )


def _assert_handlers_complete() -> None:
    """manifest 声明的 entity_type 均须在 HANDLERS 中登记。"""
    declared = {e.entity_type for e in all_entries()}
    registered = set(HANDLERS.keys())
    missing = declared - registered
    if missing:
        raise RuntimeError(f"uni_audit HANDLERS 未覆盖 manifest.audit 实体: {sorted(missing)}")


_assert_handlers_complete()

_DISPATCH = HANDLERS


async def execute_uni_audit(
    *,
    entity_type: str,
    entity_id: int,
    action: str,
    tenant_id: int,
    user_id: int,
    reason: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None,
) -> Any:
    """执行统一审核动作。未声明/未接入的实体或非法动作显式报错。"""
    act = (action or "").strip().lower()
    if act not in UNI_AUDIT_ACTIONS:
        raise ValidationError(f"不支持的审核动作: {action}（仅 {', '.join(UNI_AUDIT_ACTIONS)}）")

    from core.services.approval.approval_audit_scope import resolve_audit_entry_for_entity

    entry = await resolve_audit_entry_for_entity(
        tenant_id, entity_type, entity_id
    )
    if entry is None:
        raise ValidationError(f"实体 {entity_type} 未在任何 manifest.audit 中声明为可审核")

    body = dict(payload or {})

    branch_token = None
    hierarchy_token = None
    if act in ("submit", "submit_review"):
        from core.services.approval.audit_submit_context import (
            reset_hierarchy_department_uuid,
            reset_submit_branch_by_node,
            set_hierarchy_department_uuid,
            set_submit_branch_by_node,
        )
        from core.services.approval.audit_submit_selection import (
            parse_hierarchy_department_uuid,
            parse_submit_branch_selection,
        )

        branches = parse_submit_branch_selection(body)
        if branches:
            branch_token = set_submit_branch_by_node(branches)
        hierarchy_uuid = parse_hierarchy_department_uuid(body)
        if hierarchy_uuid:
            hierarchy_token = set_hierarchy_department_uuid(hierarchy_uuid)

    if act == "recall_own":
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        await ApprovalInstanceService.recall_own_approval(
            tenant_id=tenant_id,
            entity_type=entry.entity_type,
            entity_id=entity_id,
            operator_id=user_id,
        )
        return {"success": True}

    if act in ("withdraw", "revoke"):
        from infra.models.user import User
        from core.services.approval.approval_flow_policy import (
            assert_revoke_allowed_for_viewer,
            assert_submitter_withdraw_allowed,
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService
        from core.services.authorization.user_permission_service import UserPermissionService

        user = await User.get_or_none(id=user_id)
        admin_bypass = False
        admin_revoke_bypass = False
        if user:
            from core.services.approval.admin_revoke_policy import resolve_admin_revoke_bypass

            admin_bypass = await UserPermissionService.is_admin_bypass(user, tenant_id)
            admin_revoke_bypass = await resolve_admin_revoke_bypass(
                tenant_id=tenant_id, user=user
            )
        if act == "withdraw":
            # 已提交尚未送审时无审批实例；撤销提交由各实体 handler 改回草稿。
            # 仅待审核（有 pending 实例）才校验发起人撤回门禁。
            pending = await ApprovalInstanceService.get_instance_by_entity(
                tenant_id, entry.entity_type, entity_id
            )
            if pending is not None and str(pending.status or "") == "pending":
                await assert_submitter_withdraw_allowed(
                    tenant_id=tenant_id,
                    entity_type=entry.entity_type,
                    entity_id=entity_id,
                    operator_id=user_id,
                    admin_bypass=admin_bypass,
                )
        else:
            revoke_code = f"{entry.resource}:revoke"
            has_revoke = await UserPermissionService.has_permission(
                user_id, tenant_id, revoke_code
            )
            await assert_revoke_allowed_for_viewer(
                tenant_id=tenant_id,
                entity_type=entry.entity_type,
                entity_id=entity_id,
                operator_id=user_id,
                admin_bypass=admin_revoke_bypass,
                has_revoke_permission=has_revoke or admin_revoke_bypass,
            )

    if act in ("transfer", "add_sign", "delegate", "urge"):
        return await _dispatch_advanced(
            act,
            tenant_id=tenant_id,
            entity_type=entry.entity_type,
            entity_id=entity_id,
            user_id=user_id,
            reason=reason,
            payload=body,
        )

    if act == "approve":
        doc_updates = body.pop("document_updates", None)
        if isinstance(doc_updates, dict) and doc_updates:
            await execute_uni_audit_edit(
                entity_type=entry.entity_type,
                entity_id=entity_id,
                tenant_id=tenant_id,
                user_id=user_id,
                payload=doc_updates,
                comment=reason,
            )

    from core.services.approval.approval_app_override import resolve_action_override

    handler = await resolve_action_override(tenant_id, entry.entity_type)
    if handler is None:
        handler = _DISPATCH.get(entry.entity_type)
    if handler is None:
        raise ValidationError(f"实体 {entity_type} 尚未接入统一执行入口")

    call_kwargs: Dict[str, Any] = {
        "tenant_id": tenant_id,
        "entity_id": entity_id,
        "user_id": user_id,
        "reason": reason,
    }
    if body and "payload" in inspect.signature(handler).parameters:
        call_kwargs["payload"] = body

    reject_token = None
    if act == "reject":
        from core.services.approval.audit_reject_context import set_reject_target

        reject_token = set_reject_target(body.get("reject_target"))

    try:
        result = await handler(act, **call_kwargs)
    finally:
        if reject_token is not None:
            from core.services.approval.audit_reject_context import reset_reject_target

            reset_reject_target(reject_token)
        if branch_token is not None:
            from core.services.approval.audit_submit_context import reset_submit_branch_by_node

            reset_submit_branch_by_node(branch_token)
        if hierarchy_token is not None:
            from core.services.approval.audit_submit_context import reset_hierarchy_department_uuid

            reset_hierarchy_department_uuid(hierarchy_token)
    from core.services.integration.document_push_silent import maybe_silent_push_after_audit

    await maybe_silent_push_after_audit(
        tenant_id=tenant_id,
        user_id=user_id,
        entity_type=entry.entity_type,
        entity_id=entity_id,
        action=act,
    )
    return result


async def _dispatch_advanced(
    action: str,
    *,
    tenant_id: int,
    entity_type: str,
    entity_id: int,
    user_id: int,
    reason: Optional[str],
    payload: Dict[str, Any],
) -> Any:
    from core.services.approval.approval_advanced_actions import ApprovalAdvancedActions

    if action == "transfer":
        target = payload.get("transfer_to_user_id") or payload.get("transfer_to")
        if not target:
            raise ValidationError("转交须指定 transfer_to_user_id")
        return await ApprovalAdvancedActions.transfer(
            tenant_id, entity_type, entity_id, user_id, target, comment=reason
        )
    if action == "delegate":
        target = payload.get("delegate_to_user_id") or payload.get("delegate_to")
        if not target:
            raise ValidationError("委托须指定 delegate_to_user_id")
        return await ApprovalAdvancedActions.delegate(
            tenant_id, entity_type, entity_id, user_id, target, comment=reason
        )
    if action == "add_sign":
        sign_users = payload.get("sign_user_ids") or payload.get("sign_users") or []
        sign_type = str(payload.get("sign_type") or "before").lower()
        return await ApprovalAdvancedActions.add_sign(
            tenant_id,
            entity_type,
            entity_id,
            user_id,
            sign_user_ids=sign_users if isinstance(sign_users, list) else [sign_users],
            sign_type=sign_type,
            comment=reason,
        )
    if action == "urge":
        return await ApprovalAdvancedActions.urge(
            tenant_id, entity_type, entity_id, user_id, comment=reason
        )
    raise ValidationError(f"不支持的高级动作: {action}")
