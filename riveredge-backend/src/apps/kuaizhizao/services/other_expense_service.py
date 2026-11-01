"""其他费用支出服务"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional

from tortoise.expressions import Q
from tortoise.transactions import in_transaction

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.models.other_voucher import OtherExpense, OtherExpenseLine
from apps.kuaizhizao.schemas.other_voucher import (
    OtherExpenseCreate,
    OtherExpenseResponse,
    OtherExpenseUpdate,
    OtherVoucherLineInput,
    OtherVoucherLineResponse,
)
from apps.kuaizhizao.services.document_action_policy.other_expense import (
    assert_other_expense_capability,
    derive_other_expense_capabilities,
    is_other_expense_approved_status,
    is_other_expense_confirmed_status,
    is_other_expense_pending_status,
)
from apps.kuaizhizao.services.finance_misc_category_service import FinanceMiscCategoryService
from apps.kuaizhizao.services.other_voucher_codes import allocate_other_expense_code
from core.utils.timezone_utils import resolve_business_datetime
from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from infra.services.business_config_service import BusinessConfigService


class OtherExpenseService(AppBaseService[OtherExpense]):
    def __init__(self) -> None:
        super().__init__(OtherExpense)
        self._categories = FinanceMiscCategoryService()
        self._config = BusinessConfigService()

    async def _sum_and_validate_lines(
        self,
        tenant_id: int,
        lines: List[OtherVoucherLineInput],
        *,
        payment_method: str,
    ) -> tuple[Decimal, List[dict]]:
        total = Decimal("0")
        normalized: List[dict] = []
        require_payee = str(payment_method or "").strip() == "员工垫付"
        for idx, item in enumerate(lines, start=1):
            amt = Decimal(str(item.amount))
            if amt <= 0:
                raise ValidationError(f"第 {idx} 行金额须大于 0")
            code = str(item.category_code).strip()
            cat = await self._categories.get_active_by_code(tenant_id, "expense", code)
            gl = item.gl_account_code
            if not gl and cat.default_gl_account_code:
                gl = cat.default_gl_account_code
            payee_id = int(item.payee_id) if item.payee_id else None
            payee_name = (str(item.payee_name).strip() if item.payee_name else "") or None
            if require_payee:
                if not payee_id or not payee_name:
                    raise ValidationError(f"第 {idx} 行须选择领款人（员工垫付）")
            else:
                payee_id = None
                payee_name = None
            normalized.append(
                {
                    "line_no": idx,
                    "category_code": cat.code,
                    "category_name": cat.name,
                    "amount": amt,
                    "description": item.description,
                    "gl_account_code": gl,
                    "payee_id": payee_id,
                    "payee_name": payee_name,
                }
            )
            total += amt
        return total, normalized

    _PR_LINK_ELIGIBLE_STATUSES = frozenset(
        {"已入库", "已完成", "部分入库", "COMPLETED", "completed"}
    )

    async def normalize_related_purchase_receipts(
        self,
        tenant_id: int,
        *,
        counterparty_kind: str,
        counterparty_id: Optional[int],
        related: Optional[List[Any]],
    ) -> Optional[List[dict]]:
        """往来为供应商时可关联采购入库；须属于该供应商且已入库类状态。"""
        kind = str(counterparty_kind or "").strip().lower()
        if kind != "supplier":
            return None
        if not related:
            return []
        if not counterparty_id:
            raise ValidationError("关联采购入库前须先选择供应商")
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.schemas.other_voucher import RelatedPurchaseReceiptRef

        refs: List[RelatedPurchaseReceiptRef] = []
        for item in related:
            if isinstance(item, RelatedPurchaseReceiptRef):
                refs.append(item)
            elif isinstance(item, dict):
                refs.append(RelatedPurchaseReceiptRef.model_validate(item))
            else:
                refs.append(RelatedPurchaseReceiptRef.model_validate(item))
        ids = [int(r.id) for r in refs if int(r.id) > 0]
        if not ids:
            return []
        rows = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            id__in=ids,
            deleted_at__isnull=True,
        )
        by_id = {int(r.id): r for r in rows}
        out: List[dict] = []
        for rid in ids:
            receipt = by_id.get(rid)
            if not receipt:
                raise ValidationError(f"采购入库单不存在: {rid}")
            if int(receipt.supplier_id or 0) != int(counterparty_id):
                raise ValidationError(
                    f"采购入库单 {receipt.receipt_code} 不属于当前供应商"
                )
            status = str(receipt.status or "").strip()
            if status not in self._PR_LINK_ELIGIBLE_STATUSES:
                raise ValidationError(
                    f"采购入库单 {receipt.receipt_code} 状态不可关联（须已入库类）"
                )
            out.append(
                {
                    "id": rid,
                    "code": str(receipt.receipt_code or rid),
                }
            )
        return out

    async def list_purchase_receipt_link_candidates(
        self,
        tenant_id: int,
        *,
        supplier_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

        if supplier_id <= 0:
            raise ValidationError("须指定供应商")
        query = PurchaseReceipt.filter(
            tenant_id=tenant_id,
            supplier_id=supplier_id,
            status__in=list(self._PR_LINK_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        )
        kw = str(keyword or "").strip()
        if kw:
            query = query.filter(
                Q(receipt_code__icontains=kw) | Q(supplier_name__icontains=kw)
            )
        total = await query.count()
        receipts = await query.offset(skip).limit(limit).order_by("-created_at")
        data = [
            {
                "id": int(r.id),
                "code": str(r.receipt_code or r.id),
                "receipt_code": str(r.receipt_code or r.id),
                "supplier_id": int(r.supplier_id or 0) or None,
                "supplier_name": r.supplier_name,
                "source_status": r.status,
                "source_date": str(
                    getattr(r, "receipt_time", None)
                    or getattr(r, "created_at", None)
                    or ""
                ),
                "amount": float(r.total_amount or 0),
            }
            for r in receipts
        ]
        return {"data": data, "total": total, "success": True}

    async def _to_response(self, head: OtherExpense) -> OtherExpenseResponse:
        lines = await OtherExpenseLine.filter(
            tenant_id=head.tenant_id, other_expense_id=head.id
        ).order_by("line_no")
        from apps.kuaizhizao.services.misc_voucher_finance_bridge import MiscVoucherFinanceBridge

        finance_links = await MiscVoucherFinanceBridge().finance_links_for_expense(
            head.tenant_id, int(head.id)
        )
        caps = derive_other_expense_capabilities(
            head,
            has_payable=bool(finance_links.get("payable_id")),
            has_payment=bool(finance_links.get("payment_id")),
        )
        base = OtherExpenseResponse.model_validate(head, from_attributes=True)
        return base.model_copy(
            update={
                "lines": [OtherVoucherLineResponse.model_validate(r) for r in lines],
                "capabilities": {k: v.model_dump() for k, v in caps.items()},
                **finance_links,
            }
        )

    async def _finalize_application_pull(
        self,
        tenant_id: int,
        *,
        application_id: int,
        application_code: str,
        expense_id: int,
        expense_code: str,
        line_pushes: List[tuple[int, Decimal]],
        created_by: int,
    ) -> None:
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.services.other_expense_application_service import (
            OtherExpenseApplicationService,
        )

        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type="other_expense_application",
                source_id=application_id,
                source_code=application_code,
                target_type="other_expense",
                target_id=expense_id,
                target_code=expense_code,
                relation_type="source",
                relation_mode="push",
                relation_desc="其他费用支出申请下推支出单",
            ),
            created_by=created_by,
        )
        await OtherExpenseApplicationService().record_line_pushed(
            tenant_id, application_id, line_pushes
        )

    async def create_expense_from_application(
        self,
        tenant_id: int,
        data: OtherExpenseCreate,
        created_by: int,
        *,
        line_pushes: List[tuple[int, Decimal]],
    ) -> OtherExpenseResponse:
        if str(data.source_type or "") != "other_expense_application" or not data.source_id:
            raise ValidationError("缺少申请来源")
        app_id = int(data.source_id)
        from apps.kuaizhizao.models.other_expense_application import OtherExpenseApplication

        app = await OtherExpenseApplication.get_or_none(
            tenant_id=tenant_id, id=app_id, deleted_at__isnull=True
        )
        if not app:
            raise NotFoundError(f"其他费用支出申请不存在: {app_id}")
        resp = await self._create_expense_record(tenant_id, data, created_by)
        await self._finalize_application_pull(
            tenant_id,
            application_id=app_id,
            application_code=str(app.application_code),
            expense_id=int(resp.id),
            expense_code=str(resp.expense_code),
            line_pushes=line_pushes,
            created_by=created_by,
        )
        return await self.get_by_id(tenant_id, int(resp.id))

    async def _create_expense_record(
        self, tenant_id: int, data: OtherExpenseCreate, created_by: int
    ) -> OtherExpenseResponse:
        total, line_rows = await self._sum_and_validate_lines(
            tenant_id, data.lines, payment_method=str(data.payment_method or "")
        )
        user = await self.get_user_info(created_by)
        code = (data.expense_code or await allocate_other_expense_code(tenant_id)).strip().upper()
        from apps.kuaizhizao.services.document_recognition import ensure_payable_recognition_on_create

        supplier_id = (
            int(data.counterparty_id)
            if (data.counterparty_kind or "").lower() == "supplier" and data.counterparty_id
            else None
        )
        payable_recognition = await ensure_payable_recognition_on_create(
            tenant_id,
            supplier_id,
            getattr(data, "payable_recognition", None),
        )
        related_receipts = await self.normalize_related_purchase_receipts(
            tenant_id,
            counterparty_kind=str(data.counterparty_kind or "none"),
            counterparty_id=data.counterparty_id,
            related=data.related_purchase_receipts,
        )
        source_type = (str(data.source_type).strip() if data.source_type else None) or None
        source_id = int(data.source_id) if data.source_id else None
        source_code = (str(data.source_code).strip() if data.source_code else None) or None
        async with in_transaction():
            head = await OtherExpense.create(
                tenant_id=tenant_id,
                expense_code=code,
                business_date=data.business_date,
                counterparty_kind=data.counterparty_kind or "none",
                counterparty_id=data.counterparty_id,
                counterparty_name=data.counterparty_name,
                total_amount=total,
                payment_method=data.payment_method,
                bank_account_id=data.bank_account_id,
                bank_account=data.bank_account,
                status="Draft",
                department_id=data.department_id,
                department_name=data.department_name,
                project_id=data.project_id,
                project_name=data.project_name,
                notes=data.notes,
                attachments=data.attachments,
                related_purchase_receipts=related_receipts,
                payable_recognition=payable_recognition,
                source_type=source_type,
                source_id=source_id,
                source_code=source_code,
                created_by=created_by,
                created_by_name=user["name"],
                updated_by=created_by,
                updated_by_name=user["name"],
            )
            for row in line_rows:
                await OtherExpenseLine.create(
                    tenant_id=tenant_id, other_expense_id=head.id, **row
                )
            head_id = head.id
        return await self.get_by_id(tenant_id, head_id)

    async def create_expense(
        self, tenant_id: int, data: OtherExpenseCreate, created_by: int
    ) -> OtherExpenseResponse:
        source_type = str(data.source_type or "").strip()
        if source_type == "other_expense_application":
            if not data.source_id:
                raise ValidationError("缺少申请来源ID")
            total, _ = await self._sum_and_validate_lines(
                tenant_id, data.lines, payment_method=str(data.payment_method or "")
            )
            from apps.kuaizhizao.services.other_expense_application_pull_service import (
                OtherExpenseApplicationPullService,
            )
            from apps.kuaizhizao.services.other_expense_application_service import (
                OtherExpenseApplicationService,
            )

            preview = await OtherExpenseApplicationPullService().assert_pull_create_allowed(
                tenant_id,
                application_id=int(data.source_id),
                total_amount=total,
            )
            app_svc = OtherExpenseApplicationService()
            from apps.kuaizhizao.models.other_expense_application import (
                OtherExpenseApplicationLine,
            )

            lines = await OtherExpenseApplicationLine.filter(
                tenant_id=tenant_id, application_id=int(data.source_id)
            ).order_by("line_no")
            allocations = await app_svc.allocate_push_amount_to_lines(list(lines), total)
            line_pushes = [(int(ln.id), amt) for ln, amt in allocations]
            if not data.source_code and preview.get("source_code"):
                data = data.model_copy(update={"source_code": preview.get("source_code")})
            return await self.create_expense_from_application(
                tenant_id, data, created_by, line_pushes=line_pushes
            )
        return await self._create_expense_record(tenant_id, data, created_by)

    async def get_by_id(self, tenant_id: int, expense_id: int) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        return await self._to_response(head)

    async def list_expenses(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        status: Optional[str] = None,
        keyword: Optional[str] = None,
        viewer_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        q = OtherExpense.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if status:
            q = q.filter(status=status)
        kw = (keyword or "").strip()
        if kw:
            q = q.filter(
                Q(expense_code__icontains=kw)
                | Q(counterparty_name__icontains=kw)
                | Q(notes__icontains=kw)
            )
        total = await q.count()
        rows = await q.offset(skip).limit(limit).order_by("-created_at")
        items = [await self._to_response(r) for r in rows]
        from core.services.approval.audit_record_enricher import enrich_items

        items = await enrich_items(
            tenant_id, "other_expense", items, viewer_id=viewer_id
        )
        return {"items": items, "total": total}

    async def update_expense(
        self,
        tenant_id: int,
        expense_id: int,
        data: OtherExpenseUpdate,
        updated_by: int,
    ) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        assert_other_expense_capability(head, "update")
        dump = data.model_dump(exclude_unset=True)
        # 明细须用 schema 实例校验；model_dump 后的 dict 无 .amount
        lines_provided = "lines" in dump
        dump.pop("lines", None)
        related_provided = "related_purchase_receipts" in dump
        related_raw = dump.pop("related_purchase_receipts", None)
        user = await self.get_user_info(updated_by)
        kind_for_related = str(
            dump.get("counterparty_kind", head.counterparty_kind) or head.counterparty_kind or "none"
        )
        cp_id_for_related = dump.get("counterparty_id", head.counterparty_id)
        if related_provided or "counterparty_kind" in dump or "counterparty_id" in dump:
            dump["related_purchase_receipts"] = await self.normalize_related_purchase_receipts(
                tenant_id,
                counterparty_kind=kind_for_related,
                counterparty_id=int(cp_id_for_related) if cp_id_for_related else None,
                related=related_raw if related_provided else head.related_purchase_receipts,
            )
        async with in_transaction():
            if lines_provided:
                if not data.lines:
                    raise ValidationError("至少一行明细")
                method = str(
                    dump.get("payment_method", head.payment_method) or head.payment_method or ""
                )
                total, line_rows = await self._sum_and_validate_lines(
                    tenant_id, data.lines, payment_method=method
                )
                await OtherExpenseLine.filter(
                    tenant_id=tenant_id, other_expense_id=expense_id
                ).delete()
                for row in line_rows:
                    await OtherExpenseLine.create(
                        tenant_id=tenant_id, other_expense_id=expense_id, **row
                    )
                dump["total_amount"] = total
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user["name"]
            await head.update_from_dict(dump).save()
        return await self.get_by_id(tenant_id, expense_id)

    async def delete_expense(self, tenant_id: int, expense_id: int) -> None:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        assert_other_expense_capability(head, "delete")
        from apps.kuaizhizao.services.other_expense_application_service import (
            OtherExpenseApplicationService,
        )

        await OtherExpenseApplicationService().release_expense_occupancy(tenant_id, head)
        head.deleted_at = resolve_business_datetime()
        await head.save()

    async def submit_expense(
        self,
        tenant_id: int,
        expense_id: int,
        user_id: int,
        *,
        selected_approver_user_ids: Optional[List[int]] = None,
        selected_approver_by_node: Optional[Dict[str, List[int]]] = None,
    ) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        assert_other_expense_capability(head, "submit")
        from apps.kuaizhizao.services.misc_voucher_finance_bridge import MiscVoucherFinanceBridge

        # 提交前预检：避免先改成已审核再因缺供应商挂账失败
        MiscVoucherFinanceBridge().assert_expense_ready_for_payable_on_approve(head)
        audit_required = await self._config.check_audit_required(tenant_id, "other_expense")
        user = await self.get_user_info(user_id)
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                approval_instance_finished_on_submit,
                start_document_approval_or_raise,
            )

            instance = await start_document_approval_or_raise(
                tenant_id=tenant_id,
                user_id=user_id,
                node_key="other_expense",
                entity_type="other_expense",
                entity_id=int(head.id),
                entity_uuid=str(head.uuid),
                title=f"其他费用支出审批: {head.expense_code}",
                content=f"金额: {head.total_amount}",
                doc_label="其他费用支出",
                selected_approver_user_ids=selected_approver_user_ids,
                selected_approver_by_node=selected_approver_by_node,
            )
            head.status = "PendingReview"
            head.updated_by = user_id
            head.updated_by_name = user["name"]
            await head.save()
            if approval_instance_finished_on_submit(instance):
                return await self.approve_expense(
                    tenant_id,
                    expense_id,
                    approved=True,
                    operator_id=user_id,
                )
            return await self.get_by_id(tenant_id, expense_id)

        async with in_transaction():
            head.status = "Approved"
            head.updated_by = user_id
            head.updated_by_name = user["name"]
            await head.save()
            await self._on_expense_approved(tenant_id, head, user_id)
        return await self.get_by_id(tenant_id, expense_id)

    async def _on_expense_approved(
        self, tenant_id: int, head: OtherExpense, operator_id: int
    ) -> None:
        from apps.kuaizhizao.services.misc_voucher_finance_bridge import MiscVoucherFinanceBridge

        await MiscVoucherFinanceBridge().ensure_payable_on_expense_approved(
            tenant_id, head, operator_id
        )

    async def approve_expense(
        self,
        tenant_id: int,
        expense_id: int,
        *,
        approved: bool,
        operator_id: int,
        review_remarks: Optional[str] = None,
    ) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        if approved:
            assert_other_expense_capability(head, "approve")
            from apps.kuaizhizao.services.misc_voucher_finance_bridge import (
                MiscVoucherFinanceBridge,
            )

            MiscVoucherFinanceBridge().assert_expense_ready_for_payable_on_approve(head)
        else:
            assert_other_expense_capability(head, "reject")
        audit_required = await self._config.check_audit_required(tenant_id, "other_expense")
        if audit_required and approved:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id, entity_type="other_expense", entity_id=expense_id
            )
            assert_manual_approval_action_allowed(gate, doc_label="其他费用支出", verb="审核")
        user = await self.get_user_info(operator_id)
        async with in_transaction():
            head.reviewer_id = operator_id
            head.reviewer_name = user["name"]
            head.review_time = resolve_business_datetime()
            head.review_remarks = review_remarks
            head.status = "Approved" if approved else "Rejected"
            head.updated_by = operator_id
            head.updated_by_name = user["name"]
            await head.save()
            if approved:
                await self._on_expense_approved(tenant_id, head, operator_id)
        return await self.get_by_id(tenant_id, expense_id)

    async def withdraw_expense_submit(
        self, tenant_id: int, expense_id: int, user_id: int
    ) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        if not is_other_expense_pending_status(str(head.status or "")):
            raise BusinessLogicError("仅待审核的其他费用支出单可撤回")
        user = await self.get_user_info(user_id)
        head.status = "Draft"
        head.updated_by = user_id
        head.updated_by_name = user["name"]
        await head.save()
        return await self.get_by_id(tenant_id, expense_id)

    async def revoke_expense_approval(
        self, tenant_id: int, expense_id: int, user_id: int
    ) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        if not is_other_expense_approved_status(str(head.status or "")):
            raise BusinessLogicError("仅已审核的其他费用支出单可反审")
        from apps.kuaizhizao.services.misc_voucher_finance_bridge import MiscVoucherFinanceBridge

        bridge = MiscVoucherFinanceBridge()
        await bridge.assert_expense_payable_revokable(tenant_id, expense_id)
        await bridge.void_payable_for_expense_revoke(tenant_id, expense_id, user_id)
        user = await self.get_user_info(user_id)
        head.status = "Draft"
        head.reviewer_id = None
        head.reviewer_name = None
        head.review_time = None
        head.review_remarks = None
        head.updated_by = user_id
        head.updated_by_name = user["name"]
        await head.save()
        return await self.get_by_id(tenant_id, expense_id)

    async def cancel_expense(
        self, tenant_id: int, expense_id: int, operator_id: int
    ) -> OtherExpenseResponse:
        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=expense_id, deleted_at__isnull=True
        )
        if not head:
            raise NotFoundError(f"其他费用支出单不存在: {expense_id}")
        assert_other_expense_capability(head, "cancel")
        if is_other_expense_confirmed_status(str(head.status or "")):
            from apps.kuaizhizao.services.misc_voucher_posting_service import (
                MiscVoucherPostingService,
            )

            await MiscVoucherPostingService().unpost_other_expense(
                tenant_id, expense_id, operator_id=operator_id
            )
        user = await self.get_user_info(operator_id)
        head.status = "Cancelled"
        head.updated_by = operator_id
        head.updated_by_name = user["name"]
        await head.save()
        return await self.get_by_id(tenant_id, expense_id)
