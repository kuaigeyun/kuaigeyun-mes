"""应收/应付/进项发票：review_status 审核流（与 audit_phase 财务 entity 配套）。

关闭人工审核（auto）：提交即写入已审核；开启时启动平台审批实例后进入待审。
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional, Type

from apps.common.audit_actor import operator_name_from_user
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError
from infra.models.user import User
from core.utils.timezone_utils import resolve_business_datetime

_SUBMITTABLE_REVIEW = frozenset({"草稿", "draft", "驳回", "rejected", "已驳回"})
_PENDING_REVIEW = frozenset({
    "待审核",
    "pending_review",
    "PENDING_REVIEW",
    "pending_approval",
    "已提交",
})
_APPROVED_REVIEW = frozenset({"approved", "已审核"})

_DOC_CODE_ATTR = {
    "payable": "payable_code",
    "receivable": "receivable_code",
    "purchase_invoice": "invoice_code",
    "partner_statement": "statement_code",
}


def _norm_review(value: Any) -> str:
    raw = str(value or "").strip()
    # 英文枚举大小写不敏感；中文原样
    lower = raw.lower()
    if lower in {"pending_review", "pending_approval"}:
        return lower
    if raw.upper() == "PENDING_REVIEW":
        return "PENDING_REVIEW"
    return raw


async def _updated_audit_kwargs(updated_by: int) -> dict[str, Any]:
    user = await User.filter(id=updated_by).first()
    return {
        "updated_by": updated_by,
        "updated_by_name": operator_name_from_user(user) if user else "",
    }


async def _auto_approve_finance(
    *,
    model: Type[Any],
    tenant_id: int,
    doc_id: int,
    updated_by: int,
    node_key: str,
) -> None:
    user = await User.filter(id=updated_by).first()
    approver_name = operator_name_from_user(user) if user else ""
    now = resolve_business_datetime()
    patch: dict[str, Any] = {
        "review_status": "已审核",
        "reviewer_id": updated_by,
        "reviewer_name": approver_name,
        "review_time": now,
        "review_remarks": "自动审核",
        "updated_by": updated_by,
        "updated_by_name": approver_name,
    }
    if node_key == "purchase_invoice":
        patch["status"] = "已开票"
    prior_partner_review: str = ""
    if node_key == "partner_statement":
        doc = await model.get_or_none(tenant_id=tenant_id, id=doc_id, deleted_at__isnull=True)
        prior_partner_review = _norm_review(getattr(doc, "review_status", None))
        biz_status = str(getattr(doc, "status", "") or "").strip()
        if biz_status in ("Draft", "Disputed"):
            patch["status"] = "Confirmed"
            if getattr(doc, "confirmed_at", None) is None:
                patch["confirmed_at"] = now
                patch["confirmed_by"] = updated_by
    await model.filter(tenant_id=tenant_id, id=doc_id).update(**patch)
    if node_key == "purchase_invoice":
        from apps.kuaizhizao.finance.services.purchase_invoice_payable_auto import (
            ensure_payable_after_purchase_invoice_approved,
        )

        await ensure_payable_after_purchase_invoice_approved(
            tenant_id=tenant_id,
            invoice_id=doc_id,
            user_id=updated_by,
        )
    elif node_key == "partner_statement":
        from apps.kuaizhizao.finance.services.partner_statement_service import (
            PartnerStatementService,
        )

        svc = PartnerStatementService()
        landing = prior_partner_review if prior_partner_review in _PENDING_REVIEW else "草稿"
        try:
            await svc._auto_post_ledger_if_immediate_after_review_approve(
                tenant_id, doc_id, updated_by
            )
        except Exception:
            await svc._rollback_review_after_immediate_post_failure(
                tenant_id, doc_id, landing_review_status=landing
            )
            raise


async def submit_finance_review(
    *,
    model: Type[Any],
    tenant_id: int,
    doc_id: int,
    updated_by: int,
    doc_label: str,
    node_key: str,
    allow_committed: bool = False,
) -> None:
    from core.services.approval.approval_instance_service import ApprovalInstanceService
    from infra.services.business_config_service import BusinessConfigService

    if node_key not in _DOC_CODE_ATTR:
        raise BusinessLogicError(f"不支持的财务审核节点: {node_key}")

    doc = await model.get_or_none(tenant_id=tenant_id, id=doc_id, deleted_at__isnull=True)
    if not doc:
        raise NotFoundError(f"{doc_label}不存在: {doc_id}")

    review_status = _norm_review(getattr(doc, "review_status", None))
    audit_required = await BusinessConfigService().check_audit_required(tenant_id, node_key)

    if review_status == "SUBMITTED" and not allow_committed:
        raise BusinessLogicError(f"{doc_label}已提交，请再提交审核")

    # 自动模式下误入待审：再次提交即自动通过
    if review_status in _PENDING_REVIEW and not audit_required:
        await _auto_approve_finance(
            model=model,
            tenant_id=tenant_id,
            doc_id=doc_id,
            updated_by=updated_by,
            node_key=node_key,
        )
        return

    if review_status in _PENDING_REVIEW:
        raise BusinessLogicError(f"{doc_label}已提交待审核，无需重复提交")
    if review_status in _APPROVED_REVIEW:
        raise BusinessLogicError(f"{doc_label}已审核通过，无法提交")
    if (
        review_status != "SUBMITTED"
        and review_status not in _SUBMITTABLE_REVIEW
        and review_status != ""
    ):
        raise BusinessLogicError(f"{doc_label}当前审核状态不可提交")

    if not audit_required:
        await _auto_approve_finance(
            model=model,
            tenant_id=tenant_id,
            doc_id=doc_id,
            updated_by=updated_by,
            node_key=node_key,
        )
        return

    code_attr = _DOC_CODE_ATTR[node_key]
    doc_code = str(getattr(doc, code_attr, None) or doc_id)
    partner = (
        getattr(doc, "supplier_name", None)
        or getattr(doc, "customer_name", None)
        or getattr(doc, "partner_name", None)
        or ""
    )
    amount = getattr(doc, "total_amount", None)
    if amount is None:
        amount = getattr(doc, "closing_balance", None)
    content = f"{doc_label} {doc_code}"
    if partner:
        content = f"{content}, 往来单位: {partner}"
    if amount is not None:
        content = f"{content}, 金额: {amount}"

    instance = await ApprovalInstanceService.start_approval_for_node(
        tenant_id=tenant_id,
        user_id=updated_by,
        node_key=node_key,
        entity_type=node_key,
        entity_id=int(doc.id),
        entity_uuid=str(doc.uuid),
        title=f"{doc_label}审核: {doc_code}",
        content=content,
    )
    if not instance:
        raise BusinessLogicError(
            f"{doc_label}审核已开启但未找到可用的审批流程，"
            f"请在配置中心检查 {node_key} 审批流程是否已激活"
        )

    await model.filter(tenant_id=tenant_id, id=doc_id).update(
        review_status="待审核",
        **(await _updated_audit_kwargs(updated_by)),
    )
    from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

    if approval_instance_finished_on_submit(instance):
        await _auto_approve_finance(
            model=model,
            tenant_id=tenant_id,
            doc_id=doc_id,
            updated_by=updated_by,
            node_key=node_key,
        )


async def withdraw_finance_review(
    *,
    model: Type[Any],
    tenant_id: int,
    doc_id: int,
    updated_by: int,
    doc_label: str,
) -> None:
    doc = await model.get_or_none(tenant_id=tenant_id, id=doc_id, deleted_at__isnull=True)
    if not doc:
        raise NotFoundError(f"{doc_label}不存在: {doc_id}")
    review_status = _norm_review(getattr(doc, "review_status", None))
    if review_status not in _PENDING_REVIEW:
        raise BusinessLogicError(f"{doc_label}审核状态不是待审核，无法撤回提交")
    await model.filter(tenant_id=tenant_id, id=doc_id).update(
        review_status="草稿",
        reviewer_id=None,
        reviewer_name=None,
        review_time=None,
        review_remarks=None,
        **(await _updated_audit_kwargs(updated_by)),
    )


async def assert_finance_pending_approval_flow(
    *,
    tenant_id: int,
    doc_id: int,
    node_key: str,
    doc_label: str,
    verb: str = "审核",
) -> None:
    """审核已开时须存在 pending 审批实例，或允许已结束流程补齐写回。"""
    from core.services.approval.audit_flow_guard import (
        assert_manual_approval_action_allowed,
        get_approval_gate_status,
    )
    from infra.services.business_config_service import BusinessConfigService

    audit_required = await BusinessConfigService().check_audit_required(tenant_id, node_key)
    if not audit_required:
        return
    gate = await get_approval_gate_status(
        tenant_id=tenant_id,
        entity_type=node_key,
        entity_id=doc_id,
    )
    assert_manual_approval_action_allowed(gate, doc_label=doc_label, verb=verb)


async def revoke_finance_review(
    *,
    model: Type[Any],
    tenant_id: int,
    doc_id: int,
    updated_by: int,
    doc_label: str,
    node_key: str,
) -> None:
    from core.services.approval.audit_transition import (
        resolve_revoke_to_draft_landing_phase,
    )
    from infra.services.business_config_service import BusinessConfigService

    doc = await model.get_or_none(tenant_id=tenant_id, id=doc_id, deleted_at__isnull=True)
    if not doc:
        raise NotFoundError(f"{doc_label}不存在: {doc_id}")
    review_status = _norm_review(getattr(doc, "review_status", None))
    if review_status not in _APPROVED_REVIEW:
        raise BusinessLogicError(f"{doc_label}未审核通过，无法撤销审核")

    audit_required = await BusinessConfigService().check_audit_required(tenant_id, node_key)
    _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)
    patch: dict[str, Any] = {
        "review_status": "草稿",
        "reviewer_id": None,
        "reviewer_name": None,
        "review_time": None,
        "review_remarks": None,
        **(await _updated_audit_kwargs(updated_by)),
    }
    if node_key == "purchase_invoice":
        patch["status"] = "未审核"
    if node_key == "partner_statement":
        patch["status"] = "Confirmed"
    await model.filter(tenant_id=tenant_id, id=doc_id).update(**patch)
