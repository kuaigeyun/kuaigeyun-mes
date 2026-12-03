"""
财务协同服务模块

提供财务协同相关的业务逻辑处理。

Author: Luigi Lu
Date: 2025-12-30
"""

import json
from typing import List, Optional, Dict, Any
from datetime import datetime, date
from decimal import Decimal
from tortoise.transactions import in_transaction
from tortoise.exceptions import IntegrityError
from tortoise.functions import Sum
from loguru import logger

from core.utils.db_transaction import reuse_or_begin_transaction

from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
from apps.kuaizhizao.finance.models.receivable import Receivable
from apps.kuaizhizao.finance.models.receipt import Receipt
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.models.settlement import SettlementRecord
from apps.kuaizhizao.finance.models.partner_statement import PartnerStatement
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.finance.services.accounting_event_service import AccountingEventService

_MANUAL_FINANCE_SOURCE_TYPES = frozenset({"手工", "manual", "MANUAL", "Manual"})
_SETTLEMENT_ELIGIBLE_REVIEW = ("已审核",)
# 列表筛选合计字段（与前端 *_LIST_AMOUNT_SUMMARY_FIELDS 一一对应）
RECEIVABLE_LIST_SUMMARY_FIELDS = ("total_amount", "received_amount", "remaining_amount")
PAYABLE_LIST_SUMMARY_FIELDS = ("total_amount", "paid_amount", "remaining_amount")


def _skip_finance_source_idempotency(source_type: Optional[str], source_id: Optional[int]) -> bool:
    """手工/无来源单据不得共用 (source_type, source_id) 幂等键。"""
    if source_id in (None, 0):
        return True
    st = str(source_type or "").strip()
    return st in _MANUAL_FINANCE_SOURCE_TYPES

from apps.kuaizhizao.finance.schemas.finance import (
    PayableCreate, PayableUpdate, PayableResponse, PayableListResponse,
    PurchaseInvoiceCreate,
    PurchaseInvoiceUpdate,
    PurchaseInvoiceResponse,
    PurchaseInvoiceDetailResponse,
    PurchaseInvoiceLineResponse,
    PurchaseInvoiceListResponse,
    ReceivableCreate, ReceivableUpdate, ReceivableResponse, ReceivableListResponse,
    PaymentRecordCreate, ReceiptRecordCreate,
)

from apps.common.base_service import AppBaseService
from core.services.logging.operation_log_service import OperationLogService
from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from infra.services.business_config_service import BusinessConfigService
from core.utils.timezone_utils import (
    now_utc,
    resolve_business_datetime,
    to_site_date,
    today_site_str,
)


def _serialize_aging_analysis(analysis: Dict[str, Any]) -> Dict[str, Any]:
    return {
        bucket: {
            "count": data["count"],
            "amount": float(data["amount"]),
        }
        for bucket, data in analysis.items()
    }


def derive_invoice_amount_status(
    invoiced_amount: Decimal,
    total_amount: Decimal,
    *,
    status_none: str,
    status_partial: str,
    status_full: str,
) -> tuple[Decimal, Decimal, str]:
    """按已开票/收票合计（蓝字+红字净值）与单据总额推导开票状态与未开/未收余额。"""
    invoiced = Decimal(invoiced_amount or 0).quantize(Decimal("0.01"))
    total = Decimal(total_amount or 0).quantize(Decimal("0.01"))
    tolerance = Decimal("0.00")

    if total >= Decimal("0"):
        remaining = max(Decimal("0"), (total - invoiced).quantize(Decimal("0.01")))
        if invoiced <= Decimal("0"):
            status = status_none
        elif remaining <= tolerance:
            status = status_full
        else:
            status = status_partial
    else:
        remaining = max(Decimal("0"), (invoiced - total).quantize(Decimal("0.01")))
        if invoiced >= Decimal("0"):
            status = status_none
        elif remaining <= tolerance:
            status = status_full
        else:
            status = status_partial
    return invoiced, remaining, status


class PayableService(AppBaseService[Payable]):
    """应付单服务"""

    def __init__(self):
        super().__init__(Payable)
        self.business_config_service = BusinessConfigService()
        self.accounting_event_service = AccountingEventService()
        self._money_scale = Decimal("0.01")

    def _money(self, value: Decimal) -> Decimal:
        return Decimal(value).quantize(self._money_scale)

    async def _log_payable_amount_audit(
        self,
        *,
        tenant_id: int,
        payable_id: int,
        operator_id: int,
        before_paid: Decimal,
        before_remaining: Decimal,
        after_paid: Decimal,
        after_remaining: Decimal,
        scene: str,
    ) -> None:
        content = json.dumps(
            {
                "scene": scene,
                "before": {
                    "paid_amount": str(before_paid),
                    "remaining_amount": str(before_remaining),
                },
                "after": {
                    "paid_amount": str(after_paid),
                    "remaining_amount": str(after_remaining),
                },
            },
            ensure_ascii=False,
        )
        await OperationLogService.create_operation_log(
            tenant_id=tenant_id,
            user_id=operator_id,
            operation_type="update",
            operation_module="kuaicaiwu/finance/payable",
            operation_object_type="PayableAmountAudit",
            operation_object_id=payable_id,
            operation_content=content,
        )

    async def create_payable(
        self,
        tenant_id: int,
        payable_data: PayableCreate,
        created_by: int,
        *,
        submit_review: bool = True,
    ) -> PayableResponse:
        """创建应付单。外层已有事务时须 submit_review=False，由调用方在提交后审核。"""
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "payable")
        if not is_enabled:
            raise BusinessLogicError("应付账款节点未启用，无法创建应付单")
        if not _skip_finance_source_idempotency(payable_data.source_type, payable_data.source_id):
            existing = await Payable.get_or_none(
                tenant_id=tenant_id,
                source_type=payable_data.source_type,
                source_id=payable_data.source_id,
                deleted_at__isnull=True,
            )
            if existing:
                return PayableResponse.model_validate(existing)
        user_info = await self.get_user_info(created_by)
        create_fields = payable_data.model_dump(
            exclude_unset=True,
            exclude={
                "created_by",
                "pull_source_type",
                "pull_source_id",
                "review_status",
                "reviewer_id",
                "reviewer_name",
                "review_time",
                "review_remarks",
            },
        )
        if not str(create_fields.get("payment_terms") or "").strip():
            from apps.kuaizhizao.finance.services.finance_payment_terms import (
                resolve_payable_payment_terms_for_source,
            )

            terms_text = await resolve_payable_payment_terms_for_source(
                tenant_id,
                supplier_id=int(payable_data.supplier_id),
                source_type=payable_data.source_type,
                source_id=payable_data.source_id,
            )
            if terms_text:
                create_fields["payment_terms"] = terms_text
        if not str(create_fields.get("payment_method_code") or "").strip():
            from apps.kuaizhizao.finance.services.finance_payment_method import (
                resolve_payable_payment_method_for_source,
            )

            pm_code, pm_wire, pm_accept, pm_summary = await resolve_payable_payment_method_for_source(
                tenant_id,
                supplier_id=int(payable_data.supplier_id),
                source_type=payable_data.source_type,
                source_id=payable_data.source_id,
            )
            if pm_code:
                create_fields["payment_method_code"] = pm_code
            if pm_wire is not None:
                create_fields["payment_wire_percent"] = pm_wire
            if pm_accept is not None:
                create_fields["payment_acceptance_percent"] = pm_accept
            if pm_summary and not str(create_fields.get("payment_terms") or "").strip():
                create_fields["payment_terms"] = pm_summary
        last_error: Optional[Exception] = None
        for attempt in range(5):
            try:
                created_id: Optional[int] = None
                code = await self.generate_code(
                    tenant_id, "PAYABLE_CODE", prefix=f"PY{today_site_str()}"
                )
                async with reuse_or_begin_transaction():
                    payable = await Payable.create(
                        tenant_id=tenant_id,
                        payable_code=code,
                        created_by=created_by,
                        created_by_name=user_info["name"],
                        updated_by=created_by,
                        updated_by_name=user_info["name"],
                        review_status="草稿",
                        **create_fields,
                    )
                    await self.accounting_event_service.record_event(
                        tenant_id=tenant_id,
                        event_type="PAYABLE_CREATED",
                        business_type="payable",
                        target_doc_type="Payable",
                        target_doc_id=payable.id,
                        target_doc_code=payable.payable_code,
                        amount=payable.total_amount,
                        currency="CNY",
                        operator_id=created_by,
                        operator_name=(user_info or {}).get("name"),
                        payload={
                            "status": payable.status,
                            "supplier_id": payable.supplier_id,
                            "supplier_name": payable.supplier_name,
                            "partner_id": payable.supplier_id,
                            "partner_name": payable.supplier_name,
                        },
                    )
                    created_id = payable.id
                if submit_review:
                    from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

                    await submit_finance_review(
                        model=Payable,
                        tenant_id=tenant_id,
                        doc_id=int(created_id),
                        updated_by=created_by,
                        doc_label="应付单",
                        node_key="payable",
                    )
                return await self.get_payable_by_id(tenant_id, int(created_id))
            except IntegrityError as e:
                last_error = e
                logger.warning(
                    "应付单编码冲突，重试占号 attempt={} err={}",
                    attempt + 1,
                    e,
                )
        raise ValidationError("应付单编码已存在，请关闭弹窗后重新新建") from last_error

    async def get_payable_by_id(
        self, tenant_id: int, payable_id: int, *, viewer_id: Optional[int] = None
    ) -> PayableResponse:
        """根据ID获取应付单"""
        payable = await Payable.get_or_none(tenant_id=tenant_id, id=payable_id)
        if not payable:
            raise NotFoundError(f"应付单不存在: {payable_id}")
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            align_payables_from_purchase_receipt_settlement,
        )

        await align_payables_from_purchase_receipt_settlement(tenant_id, [payable])
        from apps.kuaizhizao.finance.services.finance_payment_terms import (
            enrich_payable_payment_terms_fields,
        )

        await enrich_payable_payment_terms_fields(tenant_id, [payable])
        resp = PayableResponse.model_validate(payable)
        from core.services.approval.audit_record_enricher import enrich_record

        return await enrich_record(tenant_id, "payable", resp, viewer_id=viewer_id)

    def _build_payables_list_query(self, tenant_id: int, **filters):
        """应付单列表筛选的唯一真源：列表与筛选合计共用，禁止各自再抄一份条件。"""
        from apps.kuaizhizao.finance.services.finance_list_core import (
            apply_finance_aging_list_filters,
            apply_finance_ar_ap_collection_status_filter,
            apply_finance_ar_ap_list_filters,
        )

        query = Payable.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        query = apply_finance_ar_ap_collection_status_filter(query, filters.get("status"))
        if filters.get('supplier_id'):
            query = query.filter(supplier_id=filters['supplier_id'])
        if filters.get('pending_settlement'):
            query = query.filter(remaining_amount__gt=0)
            if not filters.get('review_status'):
                query = query.filter(review_status__in=_SETTLEMENT_ELIGIBLE_REVIEW)

        query, order_expr = apply_finance_ar_ap_list_filters(
            query,
            doc_code_field='payable_code',
            partner_name_field='supplier_name',
            keyword=filters.get('keyword'),
            doc_code=filters.get('payable_code'),
            partner_name=filters.get('supplier_name'),
            review_status=filters.get('review_status'),
            business_date_start=filters.get('business_date_start'),
            business_date_end=filters.get('business_date_end'),
            due_date_start=filters.get('due_date_start'),
            due_date_end=filters.get('due_date_end'),
            created_start_date=filters.get('created_start_date'),
            created_end_date=filters.get('created_end_date'),
            updated_start_date=filters.get('updated_start_date'),
            updated_end_date=filters.get('updated_end_date'),
            sort_field=filters.get('sort_field'),
            sort_order=filters.get('sort_order'),
        )
        query = apply_finance_aging_list_filters(
            query,
            aging_bucket=filters.get("aging_bucket"),
            overdue_only=bool(filters.get("overdue_only")),
        )
        return query, order_expr

    async def list_payables(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters) -> tuple[List[PayableResponse], int]:
        """获取应付单列表"""
        query, order_expr = self._build_payables_list_query(tenant_id, **filters)

        total = await query.count()
        payables = await query.offset(skip).limit(limit).order_by(order_expr)
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            align_payables_from_purchase_receipt_settlement,
        )

        await align_payables_from_purchase_receipt_settlement(tenant_id, payables)
        from apps.kuaizhizao.finance.services.finance_payment_terms import (
            enrich_payable_payment_terms_fields,
        )

        await enrich_payable_payment_terms_fields(tenant_id, payables)
        from core.services.approval.audit_record_enricher import enrich_items

        rows = [PayableResponse.model_validate(payable) for payable in payables]
        viewer_id = filters.get("viewer_id")
        return await enrich_items(tenant_id, "payable", rows, viewer_id=viewer_id), total

    async def summarize_payables(self, tenant_id: int, **filters) -> Dict[str, Any]:
        """当前筛选条件下的应付单总数与金额合计（与列表同筛选口径；一条聚合 SQL，不逐行对账修正）。"""
        query, _order_expr = self._build_payables_list_query(tenant_id, **filters)
        totals = await query.aggregate(
            total_amount=Sum("total_amount"),
            paid_amount=Sum("paid_amount"),
            remaining_amount=Sum("remaining_amount"),
        )
        # 按固定字段名取值：零行时 Sum 为 None，不得让响应字段集合取决于驱动返回了哪些键
        return {
            "total": await query.count(),
            **{key: Decimal(str(totals.get(key) or 0)) for key in PAYABLE_LIST_SUMMARY_FIELDS},
        }

    @staticmethod
    def _assert_payable_review_editable(payable: Any) -> None:
        raw = str(getattr(payable, "review_status", None) or "").strip()
        if raw not in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            raise BusinessLogicError("仅草稿或已驳回的应付单可修改或删除")

    async def update_payable(self, tenant_id: int, payable_id: int, payable_data: PayableUpdate, updated_by: int) -> PayableResponse:
        """更新应付单（无付款、无退款时可改）"""
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable

        async with in_transaction():
            payable = await self.get_payable_by_id(tenant_id, payable_id)
            if is_purchase_return_offset_payable(getattr(payable, "source_type", None)):
                raise BusinessLogicError("采购退货冲减应付不可修改")
            self._assert_payable_review_editable(payable)
            if self._money(payable.paid_amount) > Decimal("0.00"):
                raise BusinessLogicError("已有付款记录的应付单不能修改")
            if self._money(getattr(payable, "refunded_amount", 0) or 0) > Decimal("0.00"):
                raise BusinessLogicError("已有退款记录的应付单不能修改")
            user_info = await self.get_user_info(updated_by)
            update_data = payable_data.model_dump(
                exclude_unset=True,
                exclude={
                    "updated_by",
                    "paid_amount",
                    "remaining_amount",
                    "status",
                    "review_status",
                    "reviewer_id",
                    "reviewer_name",
                    "review_time",
                    "review_remarks",
                    "refunded_amount",
                    "refund_execution_status",
                },
            )
            if "total_amount" in update_data:
                total = self._money(update_data["total_amount"])
                update_data["total_amount"] = total
                update_data["paid_amount"] = Decimal("0.00")
                update_data["remaining_amount"] = total
                update_data["status"] = "未付款"
            update_data["updated_by"] = updated_by
            update_data["updated_by_name"] = user_info["name"]
            await Payable.filter(tenant_id=tenant_id, id=payable_id).update(**update_data)
            return await self.get_payable_by_id(tenant_id, payable_id)

    async def record_payment(self, tenant_id: int, payable_id: int, payment_data: PaymentRecordCreate, recorded_by: int) -> PayableResponse:
        """登记付款：创建付款单并核销至当前应付单。

        核销单号在事务外生成，避免「外层事务 + generate_code 内 SELECT FOR UPDATE」
        嵌套占住连接导致 idle in transaction / 连接池耗尽。
        """
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable

        payable = await self.get_payable_by_id(tenant_id, payable_id)
        if is_purchase_return_offset_payable(getattr(payable, "source_type", None)):
            raise BusinessLogicError(
                "采购退货冲减应付不可登记正向付款；请在客商对账中按借方冲减，或走付款退款流程"
            )
        if payable.status == '已结清':
            raise BusinessLogicError("应付单已结清，无法继续付款")
        if str(payable.status or "").strip() == "已冲减":
            raise BusinessLogicError("冲减应付不可登记正向付款")
        payment_amount = self._money(payment_data.payment_amount)
        if payment_amount > payable.remaining_amount:
            raise ValidationError("付款金额不能超过剩余金额")

        today = today_site_str()
        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_payment_code

        code = await allocate_payment_code(tenant_id)

        note_parts: list[str] = []
        if payment_data.notes:
            note_parts.append(payment_data.notes.strip())
        note_parts.append(f"应付单 {payable.payable_code}")
        notes = " - ".join(note_parts)

        user_info = await self.get_user_info(recorded_by)
        settlement_service = AccountSettlementService()
        settlement_code = await settlement_service.generate_code(
            tenant_id, "SETTLEMENT_CODE", prefix=f"HX{today}"
        )

        async with in_transaction():
            payment = await Payment.create(
                tenant_id=tenant_id,
                payment_code=code,
                supplier_id=payable.supplier_id,
                supplier_name=payable.supplier_name,
                total_amount=payment_amount,
                settled_amount=Decimal("0.00"),
                unsettled_amount=payment_amount,
                payment_date=payment_data.payment_date,
                payment_method=payment_data.payment_method,
                bank_account=payment_data.reference_number,
                status="Draft",
                notes=notes,
                created_by=recorded_by,
                created_by_name=user_info["name"],
                updated_by=recorded_by,
                updated_by_name=user_info["name"],
            )

            await settlement_service.apply_payable_settlement(
                tenant_id=tenant_id,
                payable_id=payable_id,
                payment_id=payment.id,
                amount=payment_amount,
                operator_id=recorded_by,
                settlement_code=settlement_code,
            )

            return await self.get_payable_by_id(tenant_id, payable_id)

    async def approve_payable(
        self,
        tenant_id: int,
        payable_id: int,
        approved_by: int,
        rejection_reason: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> PayableResponse:
        """审核应付单（有流程时先关审批任务，再写回单据）。"""
        from apps.kuaizhizao.finance.services.finance_audit_workflow import (
            assert_finance_pending_approval_flow,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        async def _do_approve() -> PayableResponse:
            async with in_transaction():
                payable = await self.get_payable_by_id(tenant_id, payable_id)
                from apps.kuaizhizao.finance.services.finance_audit_workflow import _PENDING_REVIEW, _norm_review

                rs = _norm_review(payable.review_status)
                if rs not in _PENDING_REVIEW:
                    raise BusinessLogicError(f"应付单审核状态不是待审核，当前: {payable.review_status!r}")
                approver_name = await self.get_user_name(approved_by)
                review_status = "驳回" if rejection_reason else "已审核"
                await Payable.filter(tenant_id=tenant_id, id=payable_id).update(
                    reviewer_id=approved_by,
                    reviewer_name=approver_name,
                    review_time=resolve_business_datetime(),
                    review_status=review_status,
                    review_remarks=rejection_reason,
                    updated_by=approved_by,
                    updated_by_name=approver_name,
                )
                return await self.get_payable_by_id(tenant_id, payable_id)

        # 审批完成回调写回：禁止再进 execute_approval，避免「流程已过、单据仍待审」需再点一次
        if is_auto_approve:
            return await _do_approve()

        await assert_finance_pending_approval_flow(
            tenant_id=tenant_id,
            doc_id=payable_id,
            node_key="payable",
            doc_label="应付单",
            verb="驳回" if rejection_reason else "审核",
        )

        if rejection_reason:
            result = await UniAuditService.reject_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="payable",
                entity_id=payable_id,
                approver_id=approved_by,
                reason=rejection_reason,
                flow_reject=lambda _reason=None: _do_approve(),
            )
        else:
            result = await UniAuditService.approve_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="payable",
                entity_id=payable_id,
                approver_id=approved_by,
                flow_approve=_do_approve,
            )
        return result if result is not None else await self.get_payable_by_id(tenant_id, payable_id)

    async def submit_payable(self, tenant_id: int, payable_id: int, submitted_by: int) -> PayableResponse:
        """内部一次性：草稿直接进入审核。页面提交请走 commit_payable。"""
        from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

        await submit_finance_review(
            model=Payable,
            tenant_id=tenant_id,
            doc_id=payable_id,
            updated_by=submitted_by,
            doc_label="应付单",
            node_key="payable",
        )
        return await self.get_payable_by_id(tenant_id, payable_id)

    async def commit_payable(self, tenant_id: int, payable_id: int, submitted_by: int) -> PayableResponse:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable
        from apps.kuaizhizao.finance.services.finance_audit_workflow import _updated_audit_kwargs

        payable = await self.get_payable_by_id(tenant_id, payable_id)
        if is_purchase_return_offset_payable(getattr(payable, "source_type", None)):
            raise BusinessLogicError("采购退货冲减应付不走提交")
        raw = str(payable.review_status or "").strip()
        if raw == "SUBMITTED":
            return payable
        if raw not in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            raise BusinessLogicError("仅草稿或已驳回可提交")
        await Payable.filter(tenant_id=tenant_id, id=payable_id).update(
            review_status="SUBMITTED",
            **(await _updated_audit_kwargs(submitted_by)),
        )
        return await self.get_payable_by_id(tenant_id, payable_id)

    async def submit_payable_for_review(
        self, tenant_id: int, payable_id: int, submitted_by: int
    ) -> PayableResponse:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable
        from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

        payable = await self.get_payable_by_id(tenant_id, payable_id)
        if is_purchase_return_offset_payable(getattr(payable, "source_type", None)):
            raise BusinessLogicError("采购退货冲减应付不走提交审核")
        if str(payable.review_status or "").strip() != "SUBMITTED":
            raise BusinessLogicError("请先提交应付单，再提交审核")
        await submit_finance_review(
            model=Payable,
            tenant_id=tenant_id,
            doc_id=payable_id,
            updated_by=submitted_by,
            doc_label="应付单",
            node_key="payable",
            allow_committed=True,
        )
        return await self.get_payable_by_id(tenant_id, payable_id)

    async def withdraw_payable(self, tenant_id: int, payable_id: int, withdrawn_by: int) -> PayableResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import (
            _PENDING_REVIEW,
            _norm_review,
            _updated_audit_kwargs,
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        payable = await self.get_payable_by_id(tenant_id, payable_id)
        raw = str(payable.review_status or "").strip()
        if raw == "SUBMITTED":
            await Payable.filter(tenant_id=tenant_id, id=payable_id).update(
                review_status="草稿",
                **(await _updated_audit_kwargs(withdrawn_by)),
            )
            return await self.get_payable_by_id(tenant_id, payable_id)
        if _norm_review(raw) in _PENDING_REVIEW:
            async with in_transaction():
                cancelled = await ApprovalInstanceService.cancel_approval(
                    tenant_id=tenant_id,
                    entity_type="payable",
                    entity_id=payable_id,
                    operator_id=withdrawn_by,
                )
                if cancelled is False:
                    raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
                await Payable.filter(tenant_id=tenant_id, id=payable_id).update(
                    review_status="SUBMITTED",
                    reviewer_id=None,
                    reviewer_name=None,
                    review_time=None,
                    review_remarks=None,
                    **(await _updated_audit_kwargs(withdrawn_by)),
                )
            return await self.get_payable_by_id(tenant_id, payable_id)
        raise BusinessLogicError("仅已提交或待审核可撤回")

    async def revoke_payable(self, tenant_id: int, payable_id: int, revoked_by: int) -> PayableResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import revoke_finance_review

        async with in_transaction():
            await revoke_finance_review(
                model=Payable,
                tenant_id=tenant_id,
                doc_id=payable_id,
                updated_by=revoked_by,
                doc_label="应付单",
                node_key="payable",
            )
            return await self.get_payable_by_id(tenant_id, payable_id)

    async def get_payable_aging_analysis(self, tenant_id: int) -> Dict[str, Any]:
        """获取应付账龄分析"""
        payables = await Payable.filter(tenant_id=tenant_id, remaining_amount__gt=0, deleted_at__isnull=True).all()
        now = to_site_date(resolve_business_datetime())
        
        analysis = {
            "within_30": {"count": 0, "amount": Decimal("0.00")},
            "31_60": {"count": 0, "amount": Decimal("0.00")},
            "61_90": {"count": 0, "amount": Decimal("0.00")},
            "over_90": {"count": 0, "amount": Decimal("0.00")},
            "total": {"count": 0, "amount": Decimal("0.00")}
        }
        
        for p in payables:
            days = (now - p.due_date).days if p.due_date else 0
            analysis["total"]["count"] += 1
            analysis["total"]["amount"] = self._money(analysis["total"]["amount"] + p.remaining_amount)
            
            if days <= 30:
                key = "within_30"
            elif days <= 60:
                key = "31_60"
            elif days <= 90:
                key = "61_90"
            else:
                key = "over_90"
                
            analysis[key]["count"] += 1
            analysis[key]["amount"] = self._money(analysis[key]["amount"] + p.remaining_amount)
            
        return _serialize_aging_analysis(analysis)

    async def get_payable_statistics(self, tenant_id: int) -> Dict[str, Any]:
        """应付单列表页指标"""
        today = date.today()
        base = Payable.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        totals = await base.aggregate(
            total_amount_sum=Sum("total_amount"),
            paid_amount_sum=Sum("paid_amount"),
            remaining_amount_sum=Sum("remaining_amount"),
        )
        return {
            "total_count": await base.count(),
            "unsettled_count": await base.filter(remaining_amount__gt=0).count(),
            "settled_count": await base.filter(status="已结清").count(),
            "overdue_count": await base.filter(
                remaining_amount__gt=0, due_date__lt=today
            ).count(),
            "total_amount": float(totals.get("total_amount_sum") or 0),
            "paid_amount": float(totals.get("paid_amount_sum") or 0),
            "remaining_amount": float(totals.get("remaining_amount_sum") or 0),
        }

    async def delete_payable(self, tenant_id: int, payable_id: int) -> None:
        """删除应付单（仅草稿或已驳回，且无付款、无退款）"""
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable

        payable = await self.get_payable_by_id(tenant_id, payable_id)
        if is_purchase_return_offset_payable(getattr(payable, "source_type", None)):
            raise BusinessLogicError(
                "采购退货冲减应付不可在此删除；请到采购退货单执行「撤回确认」以还原"
            )
        self._assert_payable_review_editable(payable)
        if self._money(payable.paid_amount) > Decimal("0.00"):
            raise BusinessLogicError("已有付款记录的应付单不能删除")
        if self._money(getattr(payable, "refunded_amount", 0) or 0) > Decimal("0.00"):
            raise BusinessLogicError("已有退款记录的应付单不能删除")
        from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
            PurchaseReceiptLineFinanceOccupancyService,
        )

        occ_svc = PurchaseReceiptLineFinanceOccupancyService()
        await occ_svc.soft_delete_by_target(tenant_id, "Payable", payable_id)
        await Payable.filter(tenant_id=tenant_id, id=payable_id).delete()


class PurchaseInvoiceService(AppBaseService[PurchaseInvoice]):
    """采购发票服务"""

    def __init__(self):
        super().__init__(PurchaseInvoice)
        self.accounting_event_service = AccountingEventService()
        self.business_config_service = BusinessConfigService()
        self._money_scale = Decimal("0.01")

    def _money(self, value: Decimal) -> Decimal:
        return Decimal(value).quantize(self._money_scale)

    async def _validate_purchase_invoice_amount_gate(
        self,
        tenant_id: int,
        invoice_data: PurchaseInvoiceCreate,
    ) -> None:
        """
        三单匹配硬门禁（金额口径最小实现）：
        新增发票总额不得超过“累计入库金额 - 已开票金额”。
        """
        from apps.kuaizhizao.finance.services.finance_tax import resolve_invoice_amounts_for_create

        if not invoice_data.purchase_order_id:
            return

        receipts = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            purchase_order_id=invoice_data.purchase_order_id,
            deleted_at__isnull=True,
        ).all()
        received_total = sum((self._money(r.total_amount or Decimal("0.00")) for r in receipts), Decimal("0.00"))

        invoices = await PurchaseInvoice.filter(
            tenant_id=tenant_id,
            purchase_order_id=invoice_data.purchase_order_id,
            deleted_at__isnull=True,
        ).all()
        from apps.kuaizhizao.finance.services.purchase_invoice_amounts import (
            purchase_invoice_occupancy_amount,
        )

        invoiced_total = sum(
            (self._money(purchase_invoice_occupancy_amount(i)) for i in invoices),
            Decimal("0.00"),
        )

        requested_total = self._money(
            resolve_invoice_amounts_for_create(
                Decimal(str(invoice_data.invoice_amount)),
                Decimal(str(invoice_data.tax_rate)),
                Decimal(str(invoice_data.total_amount))
                if invoice_data.total_amount is not None
                else None,
            )[2]
            + Decimal(str(invoice_data.discount_amount or 0))
        )
        available_total = self._money(received_total - invoiced_total)

        if requested_total > available_total:
            raise ValidationError(
                f"发票价税合计 {requested_total} 超过可开票金额 {available_total}（按入库累计金额硬门禁）"
            )

    async def create_purchase_invoice(
        self,
        tenant_id: int,
        invoice_data: PurchaseInvoiceCreate,
        created_by: int,
        *,
        skip_legacy_amount_gate: bool = False,
        submit_review: bool = True,
        invoice_code: Optional[str] = None,
    ) -> PurchaseInvoiceResponse:
        """创建采购发票。外层已有事务时须 submit_review=False，编码须在事务外生成。"""
        created_id: Optional[int] = None
        if not skip_legacy_amount_gate:
            await self._validate_purchase_invoice_amount_gate(tenant_id=tenant_id, invoice_data=invoice_data)
        user_info = await self.get_user_info(created_by)
        # 编码只走 resolved `code`，禁止再进 payload，否则与 create(invoice_code=…) 冲突
        code = (
            (invoice_code or "").strip()
            or str(getattr(invoice_data, "invoice_code", None) or "").strip()
            or await self.generate_code(
                tenant_id, "PURCHASE_INVOICE_CODE", prefix=f"PI{today_site_str()}"
            )
        )
        async with reuse_or_begin_transaction():
            from apps.kuaizhizao.finance.services.finance_tax import resolve_invoice_amounts_for_create

            payload = invoice_data.model_dump(
                exclude_unset=True,
                exclude={
                    "invoice_code",
                    "created_by",
                    "source_type",
                    "source_id",
                    "source_ids",
                    "pull_receipt_lines",
                    "partner_statement_ids",
                    "concurrent_settlement",
                    "review_status",
                    "reviewer_id",
                    "reviewer_name",
                    "review_time",
                    "review_remarks",
                    "detail_items",
                },
            )
            # 与上方显式 kwargs 冲突的键一律剔除（防止漏 exclude / 旧调用方再塞编码）
            for _dup in (
                "invoice_code",
                "tenant_id",
                "created_by",
                "created_by_name",
                "updated_by",
                "updated_by_name",
                "review_status",
            ):
                payload.pop(_dup, None)
            amount_excl, tax_amount, total_amount = resolve_invoice_amounts_for_create(
                Decimal(str(payload["invoice_amount"])),
                Decimal(str(payload["tax_rate"])),
                Decimal(str(invoice_data.total_amount))
                if invoice_data.total_amount is not None
                else None,
            )
            payload["invoice_amount"] = amount_excl
            payload["tax_amount"] = tax_amount
            payload["total_amount"] = total_amount
            payload["discount_amount"] = Decimal(str(payload.get("discount_amount") or 0))
            if not getattr(invoice_data, "adjust_payable", False):
                payload["adjust_payable"] = False
            lpm = str(payload.get("ledger_posting_mode") or "").strip()
            if lpm:
                if lpm not in ("immediate", "by_invoice"):
                    from infra.exceptions.exceptions import ValidationError

                    raise ValidationError("立账方式须为 immediate 或 by_invoice")
                payload["ledger_posting_mode"] = lpm
            else:
                payload.pop("ledger_posting_mode", None)
            from apps.kuaizhizao.finance.services.purchase_invoice_create_tax_fields import (
                purchase_invoice_default_tax_fields,
            )

            tax_fields = await purchase_invoice_default_tax_fields(
                tenant_id, payload["invoice_date"]
            )
            payload.update(tax_fields)

            from apps.kuaizhizao.finance.services.invoice_settlement_guard import (
                assert_settlement_mode_items_consistency,
            )
            from apps.kuaizhizao.finance.config.finance_settlement_contract import (
                SETTLEMENT_MODE_DETAIL,
            )
            from apps.kuaizhizao.finance.services.invoice_settlement_policy import (
                assert_invoice_settlement_mode_allowed,
            )

            mode = await assert_invoice_settlement_mode_allowed(
                tenant_id, getattr(invoice_data, "settlement_mode", None)
            )
            payload["settlement_mode"] = mode
            detail_items = getattr(invoice_data, "detail_items", None) or []
            if mode == SETTLEMENT_MODE_DETAIL:
                if not detail_items:
                    from infra.exceptions.exceptions import ValidationError

                    raise ValidationError("明细采购发票须提供 detail_items")
                assert_settlement_mode_items_consistency(
                    mode,
                    [item.model_dump() for item in detail_items],
                )
            else:
                assert_settlement_mode_items_consistency(mode, [])

            invoice = await PurchaseInvoice.create(
                tenant_id=tenant_id,
                invoice_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                review_status="草稿",
                **payload,
            )
            if mode == SETTLEMENT_MODE_DETAIL and detail_items:
                from apps.kuaizhizao.finance.models.purchase_invoice_item import PurchaseInvoiceItem
                from apps.kuaizhizao.finance.services.partner_statement_line_invoice_map import (
                    attach_partner_statement_line_ids_to_detail_lines,
                )

                item_payloads = [row.model_dump() for row in detail_items]
                stmt_ids = getattr(invoice_data, "partner_statement_ids", None) or []
                if stmt_ids:
                    await attach_partner_statement_line_ids_to_detail_lines(
                        tenant_id, stmt_ids, item_payloads
                    )
                for item_payload in item_payloads:
                    await PurchaseInvoiceItem.create(
                        tenant_id=tenant_id,
                        purchase_invoice_id=invoice.id,
                        **item_payload,
                    )
            if invoice_data.purchase_order_id:
                # 与 hooks / 标签表一致：snake_case purchase_order（勿写 PurchaseOrder）
                event_source_type, event_source_id = "purchase_order", invoice_data.purchase_order_id
            elif invoice_data.payable_id:
                event_source_type, event_source_id = "Payable", invoice_data.payable_id
            else:
                event_source_type, event_source_id = None, None
            await self.accounting_event_service.record_event(
                tenant_id=tenant_id,
                event_type="PURCHASE_INVOICE_CREATED",
                business_type="purchase_invoice",
                target_doc_type="PurchaseInvoice",
                target_doc_id=invoice.id,
                target_doc_code=invoice.invoice_code,
                amount=invoice.total_amount,
                currency="CNY",
                operator_id=created_by,
                source_doc_type=event_source_type,
                source_doc_id=event_source_id,
                payload={
                    "status": invoice.status,
                    "supplier_id": invoice.supplier_id,
                    "supplier_name": invoice.supplier_name,
                    "partner_id": invoice.supplier_id,
                    "partner_name": invoice.supplier_name,
                },
                notes="采购发票创建",
            )
            # 自动应付改在审核通过后生成并送审（见 purchase_invoice_payable_auto），
            # 避免草稿创建留下「草稿应付」被列表默认「已审核」过滤掉。
            created_id = invoice.id
        if submit_review:
            from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

            await submit_finance_review(
                model=PurchaseInvoice,
                tenant_id=tenant_id,
                doc_id=int(created_id),
                updated_by=created_by,
                doc_label="采购发票",
                node_key="purchase_invoice",
            )
        return await self.get_purchase_invoice_by_id(tenant_id, int(created_id))

    async def get_purchase_invoice_by_id(
        self, tenant_id: int, invoice_id: int, *, viewer_id: Optional[int] = None
    ) -> PurchaseInvoiceDetailResponse:
        """根据ID获取采购发票"""
        from apps.kuaizhizao.finance.models.purchase_invoice_item import PurchaseInvoiceItem

        invoice = await PurchaseInvoice.get_or_none(
            tenant_id=tenant_id, id=invoice_id, deleted_at__isnull=True
        )
        if not invoice:
            raise NotFoundError(f"采购发票不存在: {invoice_id}")
        resp = PurchaseInvoiceResponse.model_validate(invoice)
        from core.services.approval.audit_record_enricher import enrich_record

        enriched = await enrich_record(
            tenant_id, "purchase_invoice", resp, viewer_id=viewer_id
        )
        line_rows = await PurchaseInvoiceItem.filter(
            tenant_id=tenant_id,
            purchase_invoice_id=int(invoice_id),
            deleted_at__isnull=True,
        ).order_by("id").all()
        items = [PurchaseInvoiceLineResponse.model_validate(row) for row in line_rows]
        return PurchaseInvoiceDetailResponse(**enriched.model_dump(), items=items)

    async def delete_purchase_invoice(self, tenant_id: int, invoice_id: int) -> None:
        """
        软删除采购进项发票，并清理单据关联。

        若发票自动生成了下游应付单且应付单仍可删（未审核、无付款），一并删除应付单；
        若应付单已审核或已有付款，则拒绝删除发票。
        """
        from tortoise.queryset import Q

        from apps.kuaizhizao.models.document_relation import DocumentRelation

        invoice = await PurchaseInvoice.get_or_none(
            tenant_id=tenant_id, id=invoice_id, deleted_at__isnull=True
        )
        if not invoice:
            raise NotFoundError(f"采购发票不存在: {invoice_id}")

        status = str(invoice.status or "").strip()
        if status in ("已审核", "已开票", "已作废", "已红冲"):
            raise BusinessLogicError("已审核、已作废或已红冲的发票不能删除（保留审计轨迹）")
        review = str(invoice.review_status or "").strip()
        if review not in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            raise BusinessLogicError("仅草稿或已驳回的采购发票可删除")

        from apps.kuaizhizao.finance.constants.finance_source_types import (
            PAYABLE_SOURCE_PURCHASE_INVOICE_DISCOUNT,
        )

        cascade_payable_ids: List[int] = []
        discount_adj = await Payable.filter(
            tenant_id=tenant_id,
            source_type=PAYABLE_SOURCE_PURCHASE_INVOICE_DISCOUNT,
            source_id=invoice_id,
            deleted_at__isnull=True,
        ).first()
        if discount_adj:
            if str(discount_adj.review_status or "").strip() == "已审核":
                raise BusinessLogicError("已生成并审核优惠调整应付，不可删除发票")
            if Decimal(str(discount_adj.paid_amount or 0)) > 0:
                raise BusinessLogicError("优惠调整应付已有付款记录，不可删除发票")
            cascade_payable_ids.append(int(discount_adj.id))

        cascade_payable_id: Optional[int] = None
        payable_id = getattr(invoice, "payable_id", None)
        if payable_id:
            payable = await Payable.get_or_none(tenant_id=tenant_id, id=int(payable_id))
            if payable is not None:
                src_type = str(getattr(payable, "source_type", "") or "").strip()
                src_id = getattr(payable, "source_id", None)
                generated_from_invoice = (
                    src_type in ("PurchaseInvoice", "purchase_invoice")
                    and src_id is not None
                    and int(src_id) == int(invoice_id)
                )
                if generated_from_invoice:
                    if str(payable.review_status or "").strip() == "已审核":
                        raise BusinessLogicError("已关联已审核应付单，请先处理应付单后再删除发票")
                    if Decimal(str(payable.paid_amount or 0)) > 0:
                        raise BusinessLogicError("已关联有付款记录的应付单，请先处理应付单后再删除发票")
                    cascade_payable_id = int(payable.id)

        async with in_transaction():
            await DocumentRelation.filter(
                Q(tenant_id=tenant_id)
                & (
                    Q(target_type="purchase_invoice", target_id=invoice_id)
                    | Q(source_type="purchase_invoice", source_id=invoice_id)
                )
            ).delete()

            for pid in dict.fromkeys(
                [*cascade_payable_ids, *( [cascade_payable_id] if cascade_payable_id else [] )]
            ):
                await DocumentRelation.filter(
                    Q(tenant_id=tenant_id)
                    & (
                        Q(target_type="payable", target_id=pid)
                        | Q(source_type="payable", source_id=pid)
                    )
                ).delete()
                await Payable.filter(tenant_id=tenant_id, id=pid).delete()

            from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
                PurchaseReceiptLineFinanceOccupancyService,
            )

            await PurchaseReceiptLineFinanceOccupancyService().soft_delete_by_target(
                tenant_id, "PurchaseInvoice", invoice_id
            )

            await PurchaseInvoice.filter(tenant_id=tenant_id, id=invoice_id).update(
                deleted_at=resolve_business_datetime()
            )

    async def list_purchase_invoices(
        self, tenant_id: int, skip: int = 0, limit: int = 20, **filters
    ) -> tuple[List[PurchaseInvoiceResponse], int]:
        """获取采购发票列表"""
        from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_invoice_list_filters

        query = PurchaseInvoice.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('supplier_id'):
            query = query.filter(supplier_id=filters['supplier_id'])
        if filters.get('purchase_order_id'):
            query = query.filter(purchase_order_id=filters['purchase_order_id'])
        if filters.get('verification_status'):
            query = query.filter(verification_status=filters['verification_status'])
        if filters.get('tax_period'):
            query = query.filter(tax_period=filters['tax_period'])
        if filters.get("settlement_mode"):
            query = query.filter(settlement_mode=str(filters["settlement_mode"]).strip())

        query, order_expr = apply_finance_invoice_list_filters(
            query,
            doc_code_field='invoice_code',
            partner_name_field='supplier_name',
            keyword=filters.get('keyword'),
            doc_code=filters.get('invoice_code'),
            partner_name=filters.get('supplier_name'),
            invoice_number=filters.get('invoice_number'),
            keyword_fields=['invoice_code', 'supplier_name', 'invoice_number', 'purchase_order_code'],
            review_status=filters.get('review_status'),
            review_status_mode='column',
            doc_date_start=filters.get('start_date'),
            doc_date_end=filters.get('end_date'),
            created_start_date=filters.get('created_start_date'),
            created_end_date=filters.get('created_end_date'),
            updated_start_date=filters.get('updated_start_date'),
            updated_end_date=filters.get('updated_end_date'),
            sort_field=filters.get('sort_field'),
            sort_order=filters.get('sort_order'),
        )

        total = await query.count()
        invoices = await query.offset(skip).limit(limit).order_by(order_expr)
        from core.services.approval.audit_record_enricher import enrich_items

        rows = [PurchaseInvoiceResponse.model_validate(invoice) for invoice in invoices]
        viewer_id = filters.get("viewer_id")
        return await enrich_items(
            tenant_id, "purchase_invoice", rows, viewer_id=viewer_id
        ), total

    async def approve_invoice(
        self,
        tenant_id: int,
        invoice_id: int,
        approved_by: int,
        rejection_reason: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> PurchaseInvoiceResponse:
        """审核采购发票（有流程时先关审批任务，再写回单据）。"""
        from apps.kuaizhizao.finance.services.finance_audit_workflow import (
            assert_finance_pending_approval_flow,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        async def _do_approve() -> PurchaseInvoiceResponse:
            async with in_transaction():
                invoice = await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
                from apps.kuaizhizao.finance.services.finance_audit_workflow import _PENDING_REVIEW, _norm_review

                rs = _norm_review(invoice.review_status)
                if rs not in _PENDING_REVIEW:
                    raise BusinessLogicError(f"发票审核状态不是待审核，当前: {invoice.review_status!r}")
                approver_name = await self.get_user_name(approved_by)
                review_status = "驳回" if rejection_reason else "已审核"
                status = "已驳回" if rejection_reason else "已开票"

                await PurchaseInvoice.filter(tenant_id=tenant_id, id=invoice_id).update(
                    reviewer_id=approved_by,
                    reviewer_name=approver_name,
                    review_time=resolve_business_datetime(),
                    review_status=review_status,
                    review_remarks=rejection_reason,
                    status=status,
                    updated_by=approved_by,
                    updated_by_name=approver_name,
                )

                if not rejection_reason and invoice.payable_id:
                    await Payable.filter(tenant_id=tenant_id, id=invoice.payable_id).update(
                        invoice_received=True,
                        invoice_number=invoice.invoice_number,
                        updated_by=approved_by,
                        updated_by_name=approver_name,
                    )

                return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)

        async def _after_approve(resp: PurchaseInvoiceResponse) -> PurchaseInvoiceResponse:
            if rejection_reason:
                return resp
            from apps.kuaizhizao.finance.services.purchase_invoice_payable_auto import (
                ensure_payable_after_purchase_invoice_approved,
            )

            await ensure_payable_after_purchase_invoice_approved(
                tenant_id=tenant_id,
                invoice_id=invoice_id,
                user_id=approved_by,
            )
            return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)

        if is_auto_approve:
            return await _after_approve(await _do_approve())

        await assert_finance_pending_approval_flow(
            tenant_id=tenant_id,
            doc_id=invoice_id,
            node_key="purchase_invoice",
            doc_label="采购发票",
            verb="驳回" if rejection_reason else "审核",
        )

        if rejection_reason:
            result = await UniAuditService.reject_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="purchase_invoice",
                entity_id=invoice_id,
                approver_id=approved_by,
                reason=rejection_reason,
                flow_reject=lambda _reason=None: _do_approve(),
            )
        else:
            result = await UniAuditService.approve_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="purchase_invoice",
                entity_id=invoice_id,
                approver_id=approved_by,
                flow_approve=_do_approve,
            )
        out = result if result is not None else await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
        return await _after_approve(out)

    async def submit_invoice(self, tenant_id: int, invoice_id: int, submitted_by: int) -> PurchaseInvoiceResponse:
        """内部一次性：草稿直接进入审核。页面提交请走 commit_invoice。"""
        from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

        await submit_finance_review(
            model=PurchaseInvoice,
            tenant_id=tenant_id,
            doc_id=invoice_id,
            updated_by=submitted_by,
            doc_label="采购发票",
            node_key="purchase_invoice",
        )
        return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)

    async def commit_invoice(self, tenant_id: int, invoice_id: int, submitted_by: int) -> PurchaseInvoiceResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import _updated_audit_kwargs

        invoice = await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
        status_text = str(invoice.status or "").strip()
        if status_text in ("已作废", "已红冲"):
            raise BusinessLogicError("已作废或已红冲的发票不可提交")
        if status_text in ("已审核", "已开票"):
            raise BusinessLogicError("已审核发票不可再提交")
        raw = str(invoice.review_status or "").strip()
        if raw == "SUBMITTED":
            return invoice
        if raw not in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            raise BusinessLogicError("仅草稿或已驳回的采购发票可提交")
        await PurchaseInvoice.filter(tenant_id=tenant_id, id=invoice_id).update(
            review_status="SUBMITTED",
            status="未审核",
            **(await _updated_audit_kwargs(submitted_by)),
        )
        return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)

    async def submit_invoice_for_review(
        self, tenant_id: int, invoice_id: int, submitted_by: int
    ) -> PurchaseInvoiceResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

        invoice = await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
        status_text = str(invoice.status or "").strip()
        if status_text in ("已作废", "已红冲"):
            raise BusinessLogicError("已作废或已红冲的发票不可提交审核")
        if str(invoice.review_status or "").strip() != "SUBMITTED":
            raise BusinessLogicError("请先提交采购发票，再提交审核")
        await submit_finance_review(
            model=PurchaseInvoice,
            tenant_id=tenant_id,
            doc_id=invoice_id,
            updated_by=submitted_by,
            doc_label="采购发票",
            node_key="purchase_invoice",
            allow_committed=True,
        )
        return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)

    async def withdraw_invoice(self, tenant_id: int, invoice_id: int, withdrawn_by: int) -> PurchaseInvoiceResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import (
            _PENDING_REVIEW,
            _norm_review,
            _updated_audit_kwargs,
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        invoice = await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
        status_text = str(invoice.status or "").strip()
        if status_text in ("已作废", "已红冲"):
            raise BusinessLogicError("已作废或已红冲的发票不可撤回")
        raw = str(invoice.review_status or "").strip()
        if raw == "SUBMITTED":
            await PurchaseInvoice.filter(tenant_id=tenant_id, id=invoice_id).update(
                review_status="草稿",
                status="未审核",
                **(await _updated_audit_kwargs(withdrawn_by)),
            )
            return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
        if _norm_review(raw) in _PENDING_REVIEW:
            async with in_transaction():
                cancelled = await ApprovalInstanceService.cancel_approval(
                    tenant_id=tenant_id,
                    entity_type="purchase_invoice",
                    entity_id=invoice_id,
                    operator_id=withdrawn_by,
                )
                if cancelled is False:
                    raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
                await PurchaseInvoice.filter(tenant_id=tenant_id, id=invoice_id).update(
                    review_status="SUBMITTED",
                    status="未审核",
                    reviewer_id=None,
                    reviewer_name=None,
                    review_time=None,
                    review_remarks=None,
                    **(await _updated_audit_kwargs(withdrawn_by)),
                )
            return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)
        raise BusinessLogicError("仅已提交或待审核可撤回")

    async def revoke_invoice(self, tenant_id: int, invoice_id: int, revoked_by: int) -> PurchaseInvoiceResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import revoke_finance_review

        async with in_transaction():
            await revoke_finance_review(
                model=PurchaseInvoice,
                tenant_id=tenant_id,
                doc_id=invoice_id,
                updated_by=revoked_by,
                doc_label="采购发票",
                node_key="purchase_invoice",
            )
            return await self.get_purchase_invoice_by_id(tenant_id, invoice_id)


class ReceivableService(AppBaseService[Receivable]):
    """应收单服务"""

    def __init__(self):
        super().__init__(Receivable)
        self.business_config_service = BusinessConfigService()
        self.accounting_event_service = AccountingEventService()
        self._money_scale = Decimal("0.01")

    def _money(self, value: Decimal) -> Decimal:
        return Decimal(value).quantize(self._money_scale)

    async def _log_receivable_amount_audit(
        self,
        *,
        tenant_id: int,
        receivable_id: int,
        operator_id: int,
        before_received: Decimal,
        before_remaining: Decimal,
        after_received: Decimal,
        after_remaining: Decimal,
        scene: str,
    ) -> None:
        content = json.dumps(
            {
                "scene": scene,
                "before": {
                    "received_amount": str(before_received),
                    "remaining_amount": str(before_remaining),
                },
                "after": {
                    "received_amount": str(after_received),
                    "remaining_amount": str(after_remaining),
                },
            },
            ensure_ascii=False,
        )
        await OperationLogService.create_operation_log(
            tenant_id=tenant_id,
            user_id=operator_id,
            operation_type="update",
            operation_module="kuaicaiwu/finance/receivable",
            operation_object_type="ReceivableAmountAudit",
            operation_object_id=receivable_id,
            operation_content=content,
        )

    async def create_receivable(
        self,
        tenant_id: int,
        receivable_data: ReceivableCreate,
        created_by: int,
        *,
        submit_review: bool = True,
    ) -> ReceivableResponse:
        """创建应收单。外层已有事务时须 submit_review=False，由调用方在提交后审核。"""
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "receivable")
        if not is_enabled:
            raise BusinessLogicError("应收账款节点未启用，无法创建应收单")
        if not _skip_finance_source_idempotency(receivable_data.source_type, receivable_data.source_id):
            existing = await Receivable.get_or_none(
                tenant_id=tenant_id,
                source_type=receivable_data.source_type,
                source_id=receivable_data.source_id,
                deleted_at__isnull=True,
            )
            if existing:
                return ReceivableResponse.model_validate(existing)
        user_info = await self.get_user_info(created_by)
        last_error: Optional[Exception] = None
        for attempt in range(5):
            try:
                created_id: Optional[int] = None
                code = await self.generate_code(
                    tenant_id, "RECEIVABLE_CODE", prefix=f"YS{today_site_str()}"
                )
                async with in_transaction():
                    receivable = await Receivable.create(
                        tenant_id=tenant_id,
                        receivable_code=code,
                        created_by=created_by,
                        created_by_name=user_info["name"],
                        updated_by=created_by,
                        updated_by_name=user_info["name"],
                        review_status="草稿",
                        **receivable_data.model_dump(
                            exclude_unset=True,
                            exclude={
                                'created_by',
                                'pull_source_type',
                                'pull_source_id',
                                'review_status',
                                'reviewer_id',
                                'reviewer_name',
                                'review_time',
                                'review_remarks',
                            },
                        )
                    )
                    await self.accounting_event_service.record_event(
                        tenant_id=tenant_id,
                        event_type="RECEIVABLE_CREATED",
                        business_type="receivable",
                        target_doc_type="Receivable",
                        target_doc_id=receivable.id,
                        target_doc_code=receivable.receivable_code,
                        amount=receivable.total_amount,
                        currency="CNY",
                        operator_id=created_by,
                        operator_name=(user_info or {}).get("name"),
                        payload={
                            "status": receivable.status,
                            "customer_id": receivable.customer_id,
                            "customer_name": receivable.customer_name,
                            "partner_id": receivable.customer_id,
                            "partner_name": receivable.customer_name,
                        },
                    )
                    created_id = receivable.id
                if submit_review:
                    from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

                    await submit_finance_review(
                        model=Receivable,
                        tenant_id=tenant_id,
                        doc_id=int(created_id),
                        updated_by=created_by,
                        doc_label="应收单",
                        node_key="receivable",
                    )
                return await self.get_receivable_by_id(tenant_id, int(created_id))
            except IntegrityError as e:
                last_error = e
                logger.warning(
                    "应收单编码冲突，重试占号 attempt={} err={}",
                    attempt + 1,
                    e,
                )
        raise ValidationError("应收单编码已存在，请关闭弹窗后重新新建") from last_error

    async def get_receivable_by_id(
        self, tenant_id: int, receivable_id: int, *, viewer_id: Optional[int] = None
    ) -> ReceivableResponse:
        """根据ID获取应收单"""
        receivable = await Receivable.get_or_none(tenant_id=tenant_id, id=receivable_id)
        if not receivable:
            raise NotFoundError(f"应收单不存在: {receivable_id}")
        resp = ReceivableResponse.model_validate(receivable)
        from core.services.approval.audit_record_enricher import enrich_record

        return await enrich_record(tenant_id, "receivable", resp, viewer_id=viewer_id)

    def _build_receivables_list_query(self, tenant_id: int, **filters):
        """应收单列表筛选的唯一真源：列表与筛选合计共用，禁止各自再抄一份条件。"""
        from apps.kuaizhizao.finance.services.finance_list_core import (
            apply_finance_aging_list_filters,
            apply_finance_ar_ap_collection_status_filter,
            apply_finance_ar_ap_list_filters,
        )

        query = Receivable.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        query = apply_finance_ar_ap_collection_status_filter(query, filters.get("status"))
        if filters.get('customer_id'):
            query = query.filter(customer_id=filters['customer_id'])
        if filters.get('pending_settlement'):
            query = query.filter(remaining_amount__gt=0)
            if not filters.get('review_status'):
                query = query.filter(review_status__in=_SETTLEMENT_ELIGIBLE_REVIEW)

        query, order_expr = apply_finance_ar_ap_list_filters(
            query,
            doc_code_field='receivable_code',
            partner_name_field='customer_name',
            keyword=filters.get('keyword'),
            doc_code=filters.get('receivable_code'),
            partner_name=filters.get('customer_name'),
            review_status=filters.get('review_status'),
            business_date_start=filters.get('business_date_start'),
            business_date_end=filters.get('business_date_end'),
            due_date_start=filters.get('due_date_start'),
            due_date_end=filters.get('due_date_end'),
            created_start_date=filters.get('created_start_date'),
            created_end_date=filters.get('created_end_date'),
            updated_start_date=filters.get('updated_start_date'),
            updated_end_date=filters.get('updated_end_date'),
            sort_field=filters.get('sort_field'),
            sort_order=filters.get('sort_order'),
        )
        return apply_finance_aging_list_filters(
            query,
            aging_bucket=filters.get("aging_bucket"),
            overdue_only=bool(filters.get("overdue_only")),
        ), order_expr

    async def list_receivables(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters) -> tuple[List[ReceivableResponse], int]:
        """获取应收单列表"""
        query, order_expr = self._build_receivables_list_query(tenant_id, **filters)

        total = await query.count()
        receivables = await query.offset(skip).limit(limit).order_by(order_expr)
        from core.services.approval.audit_record_enricher import enrich_items

        rows = [ReceivableResponse.model_validate(receivable) for receivable in receivables]
        viewer_id = filters.get("viewer_id")
        return await enrich_items(tenant_id, "receivable", rows, viewer_id=viewer_id), total

    async def summarize_receivables(self, tenant_id: int, **filters) -> Dict[str, Any]:
        """当前筛选条件下的应收单总数与金额合计（与列表同筛选口径；一条聚合 SQL，不逐行 enrichment）。"""
        query, _order_expr = self._build_receivables_list_query(tenant_id, **filters)
        totals = await query.aggregate(
            total_amount=Sum("total_amount"),
            received_amount=Sum("received_amount"),
            remaining_amount=Sum("remaining_amount"),
        )
        # 按固定字段名取值：零行时 Sum 为 None，不得让响应字段集合取决于驱动返回了哪些键
        return {
            "total": await query.count(),
            **{key: Decimal(str(totals.get(key) or 0)) for key in RECEIVABLE_LIST_SUMMARY_FIELDS},
        }

    async def record_receipt(self, tenant_id: int, receivable_id: int, receipt_data: ReceiptRecordCreate, recorded_by: int) -> ReceivableResponse:
        """登记收款：创建收款单并核销至当前应收单。

        核销单号在事务外生成，避免嵌套事务 + 编码锁占住连接。
        """
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable

        receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
        if is_sales_return_offset_receivable(getattr(receivable, "source_type", None)):
            raise BusinessLogicError(
                "销售退货冲减应收不可登记正向收款；请在客商对账中按贷方冲减，或走收款退款流程"
            )
        if receivable.status == '已结清':
            raise BusinessLogicError("应收单已结清，无法继续收款")
        if str(receivable.status or "").strip() == "已冲减":
            raise BusinessLogicError("冲减应收不可登记正向收款")
        receipt_amount = self._money(receipt_data.receipt_amount)
        if receipt_amount > receivable.remaining_amount:
            raise ValidationError("收款金额不能超过剩余金额")

        today = today_site_str()
        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_receipt_code

        code = await allocate_receipt_code(tenant_id)

        note_parts: list[str] = []
        if receipt_data.notes:
            note_parts.append(receipt_data.notes.strip())
        note_parts.append(f"应收单 {receivable.receivable_code}")
        notes = " - ".join(note_parts)

        user_info = await self.get_user_info(recorded_by)
        settlement_service = AccountSettlementService()
        settlement_code = await settlement_service.generate_code(
            tenant_id, "SETTLEMENT_CODE", prefix=f"HX{today}"
        )

        async with in_transaction():
            receipt = await Receipt.create(
                tenant_id=tenant_id,
                receipt_code=code,
                customer_id=receivable.customer_id,
                customer_name=receivable.customer_name,
                total_amount=receipt_amount,
                settled_amount=Decimal("0.00"),
                unsettled_amount=receipt_amount,
                receipt_date=receipt_data.receipt_date,
                payment_method=receipt_data.receipt_method,
                bank_account=receipt_data.reference_number,
                status="Draft",
                notes=notes,
                created_by=recorded_by,
                created_by_name=user_info["name"],
                updated_by=recorded_by,
                updated_by_name=user_info["name"],
            )

            await settlement_service.apply_receivable_settlement(
                tenant_id=tenant_id,
                receivable_id=receivable_id,
                receipt_id=receipt.id,
                amount=receipt_amount,
                operator_id=recorded_by,
                settlement_code=settlement_code,
            )

            return await self.get_receivable_by_id(tenant_id, receivable_id)

    async def approve_receivable(
        self,
        tenant_id: int,
        receivable_id: int,
        approved_by: int,
        rejection_reason: Optional[str] = None,
        *,
        is_auto_approve: bool = False,
    ) -> ReceivableResponse:
        """审核应收单（有流程时先关审批任务，再写回单据）。"""
        from apps.kuaizhizao.finance.services.finance_audit_workflow import (
            assert_finance_pending_approval_flow,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        async def _do_approve() -> ReceivableResponse:
            async with in_transaction():
                receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
                from apps.kuaizhizao.finance.services.finance_audit_workflow import _PENDING_REVIEW, _norm_review

                rs = _norm_review(receivable.review_status)
                if rs not in _PENDING_REVIEW:
                    raise BusinessLogicError(f"应收单审核状态不是待审核，当前: {receivable.review_status!r}")
                approver_name = await self.get_user_name(approved_by)
                review_status = "驳回" if rejection_reason else "已审核"
                await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(
                    reviewer_id=approved_by,
                    reviewer_name=approver_name,
                    review_time=resolve_business_datetime(),
                    review_status=review_status,
                    review_remarks=rejection_reason,
                    updated_by=approved_by,
                    updated_by_name=approver_name,
                )
                return await self.get_receivable_by_id(tenant_id, receivable_id)

        if is_auto_approve:
            return await _do_approve()

        await assert_finance_pending_approval_flow(
            tenant_id=tenant_id,
            doc_id=receivable_id,
            node_key="receivable",
            doc_label="应收单",
            verb="驳回" if rejection_reason else "审核",
        )

        if rejection_reason:
            result = await UniAuditService.reject_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="receivable",
                entity_id=receivable_id,
                approver_id=approved_by,
                reason=rejection_reason,
                flow_reject=lambda _reason=None: _do_approve(),
            )
        else:
            result = await UniAuditService.approve_with_flow_fallback(
                tenant_id=tenant_id,
                entity_type="receivable",
                entity_id=receivable_id,
                approver_id=approved_by,
                flow_approve=_do_approve,
            )
        return result if result is not None else await self.get_receivable_by_id(tenant_id, receivable_id)

    async def submit_receivable(self, tenant_id: int, receivable_id: int, submitted_by: int) -> ReceivableResponse:
        """内部一次性：草稿直接进入审核。页面提交请走 commit_receivable。"""
        from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

        await submit_finance_review(
            model=Receivable,
            tenant_id=tenant_id,
            doc_id=receivable_id,
            updated_by=submitted_by,
            doc_label="应收单",
            node_key="receivable",
        )
        return await self.get_receivable_by_id(tenant_id, receivable_id)

    async def commit_receivable(self, tenant_id: int, receivable_id: int, submitted_by: int) -> ReceivableResponse:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable
        from apps.kuaizhizao.finance.services.finance_audit_workflow import _updated_audit_kwargs

        receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
        if is_sales_return_offset_receivable(getattr(receivable, "source_type", None)):
            raise BusinessLogicError("销售退货冲减应收不走提交")
        raw = str(receivable.review_status or "").strip()
        if raw == "SUBMITTED":
            return receivable
        if raw not in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            raise BusinessLogicError("仅草稿或已驳回可提交")
        await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(
            review_status="SUBMITTED",
            **(await _updated_audit_kwargs(submitted_by)),
        )
        return await self.get_receivable_by_id(tenant_id, receivable_id)

    async def submit_receivable_for_review(
        self, tenant_id: int, receivable_id: int, submitted_by: int
    ) -> ReceivableResponse:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable
        from apps.kuaizhizao.finance.services.finance_audit_workflow import submit_finance_review

        receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
        if is_sales_return_offset_receivable(getattr(receivable, "source_type", None)):
            raise BusinessLogicError("销售退货冲减应收不走提交审核")
        if str(receivable.review_status or "").strip() != "SUBMITTED":
            raise BusinessLogicError("请先提交应收单，再提交审核")
        await submit_finance_review(
            model=Receivable,
            tenant_id=tenant_id,
            doc_id=receivable_id,
            updated_by=submitted_by,
            doc_label="应收单",
            node_key="receivable",
            allow_committed=True,
        )
        return await self.get_receivable_by_id(tenant_id, receivable_id)

    async def withdraw_receivable(self, tenant_id: int, receivable_id: int, withdrawn_by: int) -> ReceivableResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import (
            _PENDING_REVIEW,
            _norm_review,
            _updated_audit_kwargs,
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
        raw = str(receivable.review_status or "").strip()
        if raw == "SUBMITTED":
            await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(
                review_status="草稿",
                **(await _updated_audit_kwargs(withdrawn_by)),
            )
            return await self.get_receivable_by_id(tenant_id, receivable_id)
        if _norm_review(raw) in _PENDING_REVIEW:
            async with in_transaction():
                cancelled = await ApprovalInstanceService.cancel_approval(
                    tenant_id=tenant_id,
                    entity_type="receivable",
                    entity_id=receivable_id,
                    operator_id=withdrawn_by,
                )
                if cancelled is False:
                    raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
                await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(
                    review_status="SUBMITTED",
                    reviewer_id=None,
                    reviewer_name=None,
                    review_time=None,
                    review_remarks=None,
                    **(await _updated_audit_kwargs(withdrawn_by)),
                )
            return await self.get_receivable_by_id(tenant_id, receivable_id)
        raise BusinessLogicError("仅已提交或待审核可撤回")

    async def revoke_receivable(self, tenant_id: int, receivable_id: int, revoked_by: int) -> ReceivableResponse:
        from apps.kuaizhizao.finance.services.finance_audit_workflow import revoke_finance_review

        async with in_transaction():
            await revoke_finance_review(
                model=Receivable,
                tenant_id=tenant_id,
                doc_id=receivable_id,
                updated_by=revoked_by,
                doc_label="应收单",
                node_key="receivable",
            )
            return await self.get_receivable_by_id(tenant_id, receivable_id)

    async def get_receivable_aging_analysis(self, tenant_id: int) -> Dict[str, Any]:
        """获取应收账龄分析"""
        receivables = await Receivable.filter(tenant_id=tenant_id, remaining_amount__gt=0, deleted_at__isnull=True).all()
        now = to_site_date(resolve_business_datetime())
        
        analysis = {
            "within_30": {"count": 0, "amount": Decimal("0.00")},
            "31_60": {"count": 0, "amount": Decimal("0.00")},
            "61_90": {"count": 0, "amount": Decimal("0.00")},
            "over_90": {"count": 0, "amount": Decimal("0.00")},
            "total": {"count": 0, "amount": Decimal("0.00")}
        }
        
        for r in receivables:
            days = (now - r.due_date).days if r.due_date else 0
            analysis["total"]["count"] += 1
            analysis["total"]["amount"] = self._money(analysis["total"]["amount"] + r.remaining_amount)
            
            if days <= 30:
                key = "within_30"
            elif days <= 60:
                key = "31_60"
            elif days <= 90:
                key = "61_90"
            else:
                key = "over_90"
                
            analysis[key]["count"] += 1
            analysis[key]["amount"] = self._money(analysis[key]["amount"] + r.remaining_amount)
            
        return _serialize_aging_analysis(analysis)

    async def get_receivable_statistics(self, tenant_id: int) -> Dict[str, Any]:
        """应收单列表页指标"""
        today = date.today()
        base = Receivable.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        totals = await base.aggregate(
            total_amount_sum=Sum("total_amount"),
            received_amount_sum=Sum("received_amount"),
            remaining_amount_sum=Sum("remaining_amount"),
        )
        return {
            "total_count": await base.count(),
            "unsettled_count": await base.filter(remaining_amount__gt=0).count(),
            "settled_count": await base.filter(status="已结清").count(),
            "overdue_count": await base.filter(
                remaining_amount__gt=0, due_date__lt=today
            ).count(),
            "total_amount": float(totals.get("total_amount_sum") or 0),
            "received_amount": float(totals.get("received_amount_sum") or 0),
            "remaining_amount": float(totals.get("remaining_amount_sum") or 0),
        }

    @staticmethod
    def _assert_receivable_review_editable(receivable: Any) -> None:
        raw = str(getattr(receivable, "review_status", None) or "").strip()
        if raw not in {"", "草稿", "draft", "驳回", "rejected", "已驳回"}:
            raise BusinessLogicError("仅草稿或已驳回的应收单可修改或删除")

    async def delete_receivable(self, tenant_id: int, receivable_id: int) -> None:
        """删除应收单（无收款、无退款时可删，含已审核）"""
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable

        receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
        if is_sales_return_offset_receivable(getattr(receivable, "source_type", None)):
            raise BusinessLogicError(
                "销售退货冲减应收不可在此删除；请到销售退货单执行「撤回确认」以还原"
            )
        self._assert_receivable_review_editable(receivable)
        if self._money(receivable.received_amount) > Decimal("0.00"):
            raise BusinessLogicError("已有收款记录的应收单不能删除")
        if self._money(getattr(receivable, "refunded_amount", 0) or 0) > Decimal("0.00"):
            raise BusinessLogicError("已有退款记录的应收单不能删除")
        await Receivable.filter(tenant_id=tenant_id, id=receivable_id).delete()

    async def update_receivable(
        self,
        tenant_id: int,
        receivable_id: int,
        receivable_data: ReceivableUpdate,
        updated_by: int,
    ) -> ReceivableResponse:
        """更新应收单（无收款、无退款时可改）"""
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable

        async with in_transaction():
            receivable = await self.get_receivable_by_id(tenant_id, receivable_id)
            if is_sales_return_offset_receivable(getattr(receivable, "source_type", None)):
                raise BusinessLogicError("销售退货冲减应收不可修改")
            self._assert_receivable_review_editable(receivable)
            if self._money(receivable.received_amount) > Decimal("0.00"):
                raise BusinessLogicError("已有收款记录的应收单不能修改")
            if self._money(getattr(receivable, "refunded_amount", 0) or 0) > Decimal("0.00"):
                raise BusinessLogicError("已有退款记录的应收单不能修改")
            user_info = await self.get_user_info(updated_by)
            update_data = receivable_data.model_dump(
                exclude_unset=True,
                exclude={
                    "updated_by",
                    "received_amount",
                    "remaining_amount",
                    "status",
                    "review_status",
                    "reviewer_id",
                    "reviewer_name",
                    "review_time",
                    "review_remarks",
                    "refunded_amount",
                    "refund_execution_status",
                },
            )
            if "total_amount" in update_data:
                total = self._money(update_data["total_amount"])
                update_data["total_amount"] = total
                update_data["received_amount"] = Decimal("0.00")
                update_data["remaining_amount"] = total
                update_data["status"] = "未收款"
            update_data["updated_by"] = updated_by
            update_data["updated_by_name"] = user_info["name"]
            await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(**update_data)
            return await self.get_receivable_by_id(tenant_id, receivable_id)


class AccountSettlementService(AppBaseService[SettlementRecord]):
    """往来核销与对账服务"""

    def __init__(self):
        super().__init__(SettlementRecord)
        self.accounting_event_service = AccountingEventService()
        self.business_config_service = BusinessConfigService()
        self._money_scale = Decimal("0.01")

    def _money(self, value: Decimal) -> Decimal:
        return Decimal(value).quantize(self._money_scale)

    def _apply_rounding_writeoff_value(
        self,
        *,
        value: Decimal,
        limit: Decimal,
    ) -> tuple[Decimal, bool]:
        current = self._money(value)
        max_limit = self._money(limit)
        if max_limit <= Decimal("0.00"):
            return current, False
        if abs(current) <= max_limit:
            return Decimal("0.00"), True
        return current, False

    def _build_fx_snapshot(
        self,
        *,
        amount: Decimal,
        invoice_exchange_rate: Optional[Decimal],
        payment_exchange_rate: Optional[Decimal],
        business_type: str,
        currency: str,
    ) -> Optional[Dict[str, Any]]:
        if invoice_exchange_rate is None or payment_exchange_rate is None:
            return None
        inv_rate = self._money(invoice_exchange_rate)
        pay_rate = self._money(payment_exchange_rate)
        delta = self._money((pay_rate - inv_rate) * amount)

        # 应收：付款日汇率高 -> 汇兑收益；应付相反
        signed_delta = delta if business_type == "receivable" else self._money(-delta)
        fx_gain = signed_delta if signed_delta > Decimal("0.00") else Decimal("0.00")
        fx_loss = self._money(-signed_delta) if signed_delta < Decimal("0.00") else Decimal("0.00")
        result = "gain" if fx_gain > Decimal("0.00") else "loss" if fx_loss > Decimal("0.00") else "none"
        return {
            "currency": currency,
            "invoice_exchange_rate": str(inv_rate),
            "payment_exchange_rate": str(pay_rate),
            "raw_delta_local": str(delta),
            "signed_delta_local": str(signed_delta),
            "fx_gain": str(fx_gain),
            "fx_loss": str(fx_loss),
            "result": result,
        }

    def _build_period_end_fx_delta(
        self,
        *,
        amount: Decimal,
        book_rate: Decimal,
        period_end_rate: Decimal,
        business_type: str,
    ) -> Dict[str, Decimal]:
        base_delta = self._money((self._money(period_end_rate) - self._money(book_rate)) * self._money(amount))
        # 应收：期末汇率上升为收益；应付相反
        signed_delta = base_delta if business_type == "receivable" else self._money(-base_delta)
        fx_gain = signed_delta if signed_delta > Decimal("0.00") else Decimal("0.00")
        fx_loss = self._money(-signed_delta) if signed_delta < Decimal("0.00") else Decimal("0.00")
        return {
            "raw_delta_local": base_delta,
            "signed_delta_local": signed_delta,
            "fx_gain": fx_gain,
            "fx_loss": fx_loss,
        }

    async def revaluate_period_end(
        self,
        tenant_id: int,
        operator_id: int,
        period: str,
        currency: str,
        book_rate: Decimal,
        period_end_rate: Decimal,
        doc_type: str = "all",
    ) -> Dict[str, Any]:
        """期末调汇：对未结清外币余额生成汇兑损益快照与凭证候选明细。"""
        book_rate = self._money(book_rate)
        period_end_rate = self._money(period_end_rate)
        if book_rate <= Decimal("0.00") or period_end_rate <= Decimal("0.00"):
            raise ValidationError("汇率必须大于0")

        include_receivable = doc_type in {"all", "receivable"}
        include_payable = doc_type in {"all", "payable"}

        lines: List[Dict[str, Any]] = []
        voucher_code = f"RV-{period.replace('-', '')}-{currency}"

        if include_receivable:
            receivables = await Receivable.filter(
                tenant_id=tenant_id,
                remaining_amount__gt=0,
                deleted_at__isnull=True,
            ).all()
            for row in receivables:
                amount = self._money(row.remaining_amount or Decimal("0.00"))
                delta = self._build_period_end_fx_delta(
                    amount=amount,
                    book_rate=book_rate,
                    period_end_rate=period_end_rate,
                    business_type="receivable",
                )
                if delta["signed_delta_local"] == Decimal("0.00"):
                    continue
                payload = {
                    "period": period,
                    "currency": currency,
                    "book_rate": str(book_rate),
                    "period_end_rate": str(period_end_rate),
                    "remaining_amount": str(amount),
                    "doc_type": "Receivable",
                    "fx_gain": str(delta["fx_gain"]),
                    "fx_loss": str(delta["fx_loss"]),
                }
                await self.accounting_event_service.record_event(
                    tenant_id=tenant_id,
                    event_type="FX_REVALUATION_PERIOD_END",
                    business_type="fx_revaluation",
                    source_doc_type="Receivable",
                    source_doc_id=row.id,
                    source_doc_code=row.receivable_code,
                    target_doc_type="RevaluationVoucher",
                    target_doc_code=voucher_code,
                    amount=amount,
                    currency=currency,
                    operator_id=operator_id,
                    payload=payload,
                )
                lines.append(
                    {
                        "doc_type": "Receivable",
                        "doc_id": row.id,
                        "doc_code": row.receivable_code,
                        "remaining_amount": str(amount),
                        "fx_gain": str(delta["fx_gain"]),
                        "fx_loss": str(delta["fx_loss"]),
                        "signed_delta_local": str(delta["signed_delta_local"]),
                    }
                )

        if include_payable:
            payables = await Payable.filter(
                tenant_id=tenant_id,
                remaining_amount__gt=0,
                deleted_at__isnull=True,
            ).all()
            for row in payables:
                amount = self._money(row.remaining_amount or Decimal("0.00"))
                delta = self._build_period_end_fx_delta(
                    amount=amount,
                    book_rate=book_rate,
                    period_end_rate=period_end_rate,
                    business_type="payable",
                )
                if delta["signed_delta_local"] == Decimal("0.00"):
                    continue
                payload = {
                    "period": period,
                    "currency": currency,
                    "book_rate": str(book_rate),
                    "period_end_rate": str(period_end_rate),
                    "remaining_amount": str(amount),
                    "doc_type": "Payable",
                    "fx_gain": str(delta["fx_gain"]),
                    "fx_loss": str(delta["fx_loss"]),
                }
                await self.accounting_event_service.record_event(
                    tenant_id=tenant_id,
                    event_type="FX_REVALUATION_PERIOD_END",
                    business_type="fx_revaluation",
                    source_doc_type="Payable",
                    source_doc_id=row.id,
                    source_doc_code=row.payable_code,
                    target_doc_type="RevaluationVoucher",
                    target_doc_code=voucher_code,
                    amount=amount,
                    currency=currency,
                    operator_id=operator_id,
                    payload=payload,
                )
                lines.append(
                    {
                        "doc_type": "Payable",
                        "doc_id": row.id,
                        "doc_code": row.payable_code,
                        "remaining_amount": str(amount),
                        "fx_gain": str(delta["fx_gain"]),
                        "fx_loss": str(delta["fx_loss"]),
                        "signed_delta_local": str(delta["signed_delta_local"]),
                    }
                )

        total_gain = sum((Decimal(line["fx_gain"]) for line in lines), Decimal("0.00"))
        total_loss = sum((Decimal(line["fx_loss"]) for line in lines), Decimal("0.00"))
        return {
            "period": period,
            "currency": currency,
            "book_rate": str(book_rate),
            "period_end_rate": str(period_end_rate),
            "voucher_code": voucher_code,
            "line_count": len(lines),
            "total_fx_gain": str(self._money(total_gain)),
            "total_fx_loss": str(self._money(total_loss)),
            "lines": lines,
        }

    async def _log_settlement_amount_audit(
        self,
        *,
        tenant_id: int,
        operator_id: int,
        object_type: str,
        object_id: int,
        scene: str,
        before: Dict[str, Any],
        after: Dict[str, Any],
    ) -> None:
        content = json.dumps(
            {
                "scene": scene,
                "before": {k: str(v) for k, v in before.items()},
                "after": {k: str(v) for k, v in after.items()},
            },
            ensure_ascii=False,
        )
        await OperationLogService.create_operation_log(
            tenant_id=tenant_id,
            user_id=operator_id,
            operation_type="update",
            operation_module=f"kuaicaiwu/finance/{object_type.lower()}",
            operation_object_type=f"{object_type}AmountAudit",
            operation_object_id=object_id,
            operation_content=content,
        )

    async def backfill_receipts_from_legacy_receivables(self, tenant_id: int, operator_id: int) -> int:
        """
        为「应收已收款、但无收款单/核销记录」的历史数据补录收款单（幂等）。
        修复旧版 record_receipt 只改应收金额、未创建 Receipt 的问题。
        """
        created = 0
        receivables = await Receivable.filter(
            tenant_id=tenant_id,
            received_amount__gt=0,
            deleted_at__isnull=True,
        ).all()
        for receivable in receivables:
            exists = await SettlementRecord.filter(
                tenant_id=tenant_id,
                debit_doc_type="Receivable",
                debit_doc_id=receivable.id,
                credit_doc_type="Receipt",
            ).exists()
            if exists:
                continue
            await self._create_backfill_receipt_for_receivable(tenant_id, receivable, operator_id)
            created += 1
        return created

    async def _create_backfill_receipt_for_receivable(
        self,
        tenant_id: int,
        receivable: Receivable,
        operator_id: int,
    ) -> Receipt:
        received = self._money(receivable.received_amount or Decimal("0.00"))
        if received <= Decimal("0.00"):
            raise ValidationError("应收已收金额无效，无法补录收款单")

        today = resolve_business_datetime()
        day_key = today.strftime("%Y%m%d")
        from apps.kuaizhizao.finance.services.finance_voucher_codes import allocate_receipt_code

        receipt_code = await allocate_receipt_code(tenant_id)

        receipt_date = receivable.business_date or today.date()
        if getattr(receivable, "updated_at", None):
            updated = receivable.updated_at
            receipt_date = updated.date() if isinstance(updated, datetime) else updated

        receipt = await Receipt.create(
            tenant_id=tenant_id,
            receipt_code=receipt_code,
            customer_id=receivable.customer_id,
            customer_name=receivable.customer_name,
            total_amount=received,
            settled_amount=received,
            unsettled_amount=Decimal("0.00"),
            receipt_date=receipt_date,
            payment_method="银行转账",
            status="Confirmed",
            review_status="已审核",
            notes=f"应收单 {receivable.receivable_code} 历史收款补录",
            created_by=operator_id,
        )

        user_name = await self.get_user_name(operator_id)
        settlement_code = await self.generate_code(
            tenant_id, "SETTLEMENT_CODE", prefix=f"HX{day_key}"
        )
        await SettlementRecord.create(
            tenant_id=tenant_id,
            settlement_code=settlement_code,
            partner_id=receivable.customer_id,
            partner_name=receivable.customer_name,
            debit_doc_type="Receivable",
            debit_doc_id=receivable.id,
            debit_doc_code=receivable.receivable_code,
            credit_doc_type="Receipt",
            credit_doc_id=receipt.id,
            credit_doc_code=receipt.receipt_code,
            amount=received,
            currency="CNY",
            settlement_date=today.date(),
            operator_id=operator_id,
            operator_name=user_name,
            notes=json.dumps({"backfill": True, "scene": "legacy_receivable_receipt"}, ensure_ascii=False),
        )
        return receipt

    async def settle_receivable(
        self, 
        tenant_id: int, 
        receivable_id: int, 
        receipt_id: int, 
        amount: Decimal, 
        operator_id: int,
        currency: str = "CNY",
        invoice_exchange_rate: Optional[Decimal] = None,
        payment_exchange_rate: Optional[Decimal] = None,
    ) -> SettlementRecord:
        """
        执行核销：将收款单金额分配到应收单。
        编码在事务外生成，避免嵌套事务占用连接。
        """
        today = resolve_business_datetime()
        settlement_code = await self.generate_code(
            tenant_id, "SETTLEMENT_CODE", prefix=f"HX{today.strftime('%Y%m%d')}"
        )
        # 须 reuse_or_begin：入库/出库立账后自动冲预收预付时外层偶发仍持连接包装，
        # 再裸 in_transaction 会 Nested 死锁或核销整段回滚，表现为应付已立但预付已核销仍为 0。
        async with reuse_or_begin_transaction():
            return await self.apply_receivable_settlement(
                tenant_id=tenant_id,
                receivable_id=receivable_id,
                receipt_id=receipt_id,
                amount=amount,
                operator_id=operator_id,
                settlement_code=settlement_code,
                currency=currency,
                invoice_exchange_rate=invoice_exchange_rate,
                payment_exchange_rate=payment_exchange_rate,
            )

    async def apply_receivable_settlement(
        self,
        tenant_id: int,
        receivable_id: int,
        receipt_id: int,
        amount: Decimal,
        operator_id: int,
        settlement_code: str,
        currency: str = "CNY",
        invoice_exchange_rate: Optional[Decimal] = None,
        payment_exchange_rate: Optional[Decimal] = None,
    ) -> SettlementRecord:
        """应收核销写入（调用方负责外层事务；settlement_code 须已在事务外生成）。"""
        receivable = await Receivable.get_or_none(tenant_id=tenant_id, id=receivable_id)
        receipt = await Receipt.get_or_none(tenant_id=tenant_id, id=receipt_id)

        if not receivable or not receipt:
            raise NotFoundError("应收单或收款单不存在")

        amount = self._money(amount)
        rec_remaining = self._money(Decimal(str(receivable.remaining_amount or 0)))
        rcpt_unsettled = self._money(Decimal(str(receipt.unsettled_amount or 0)))
        if amount > rec_remaining or amount > rcpt_unsettled:
            raise ValidationError("核销金额超过单据剩余金额")

        user_name = await self.get_user_name(operator_id)
        today = resolve_business_datetime()
        fx_snapshot = self._build_fx_snapshot(
            amount=amount,
            invoice_exchange_rate=invoice_exchange_rate,
            payment_exchange_rate=payment_exchange_rate,
            business_type="receivable",
            currency=currency,
        )

        # 1. 创建核销记录
        settlement = await SettlementRecord.create(
            tenant_id=tenant_id,
            settlement_code=settlement_code,
            partner_id=receivable.customer_id,
            partner_name=receivable.customer_name,
            debit_doc_type="Receivable",
            debit_doc_id=receivable_id,
            debit_doc_code=receivable.receivable_code,
            credit_doc_type="Receipt",
            credit_doc_id=receipt_id,
            credit_doc_code=receipt.receipt_code,
            amount=amount,
            currency=currency,
            settlement_date=today.date(),
            operator_id=operator_id,
            operator_name=user_name,
            notes=json.dumps({"fx": fx_snapshot}, ensure_ascii=False) if fx_snapshot else None,
        )

        write_off_limit = self._money(
            Decimal(
                str(await self.business_config_service.get_finance_auto_write_off_precision_limit(tenant_id))
            )
        )

        # 2. 更新应收单（剩余 = 总额 - (已收 - 已退)，退款须加回）
        from apps.kuaizhizao.finance.services.finance_refund_utils import (
            compute_open_balance_after_refund,
            resolve_ar_status_after_amounts,
            quantize_money,
        )

        new_received = (receivable.received_amount + amount).quantize(Decimal("0.01"))
        refunded = quantize_money(getattr(receivable, "refunded_amount", 0) or 0)
        from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
            sum_goods_offset_for_receivable,
        )

        goods_offset = await sum_goods_offset_for_receivable(tenant_id, receivable_id)
        new_rem_receivable = compute_open_balance_after_refund(
            receivable.total_amount,
            new_received,
            refunded,
            goods_offset,
        )
        new_rem_receivable, receivable_writeoff_applied = self._apply_rounding_writeoff_value(
            value=new_rem_receivable,
            limit=write_off_limit,
        )
        net_received = quantize_money(new_received - refunded)
        if net_received < Decimal("0.00"):
            net_received = Decimal("0.00")
        ar_status = resolve_ar_status_after_amounts(
            total_amount=receivable.total_amount,
            received_amount=net_received,
            remaining_amount=new_rem_receivable,
        )
        await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(
            received_amount=new_received,
            remaining_amount=new_rem_receivable,
            status=ar_status,
            updated_by=operator_id,
            updated_by_name=user_name,
        )
        if new_rem_receivable <= Decimal("0.00"):
            from apps.kuaizhizao.services.contract_milestone_billing_service import (
                ContractMilestoneBillingService,
            )

            await ContractMilestoneBillingService().sync_milestone_on_receivable_settled(
                tenant_id, receivable_id
            )
            from apps.kuaizhizao.services.misc_voucher_finance_bridge import (
                MiscVoucherFinanceBridge,
            )

            await MiscVoucherFinanceBridge().sync_income_status_from_receivable(
                tenant_id,
                receivable_id,
                receipt_id=receipt_id,
                operator_id=operator_id,
                user_name=user_name,
            )
        await self._log_settlement_amount_audit(
            tenant_id=tenant_id,
            operator_id=operator_id,
            object_type="Receivable",
            object_id=receivable_id,
            scene="settle_receivable",
            before={
                "received_amount": receivable.received_amount,
                "remaining_amount": receivable.remaining_amount,
            },
            after={
                "received_amount": new_received,
                "remaining_amount": new_rem_receivable,
                "writeoff_applied": receivable_writeoff_applied,
            },
        )

        # 3. 更新收款单
        new_settled = (receipt.settled_amount + amount).quantize(Decimal("0.01"))
        new_unsettled = (receipt.total_amount - new_settled).quantize(Decimal("0.01"))
        new_unsettled, receipt_writeoff_applied = self._apply_rounding_writeoff_value(
            value=new_unsettled,
            limit=write_off_limit,
        )
        await Receipt.filter(tenant_id=tenant_id, id=receipt_id).update(
            settled_amount=new_settled,
            unsettled_amount=new_unsettled,
            status="Confirmed",
            updated_by=operator_id,
            updated_by_name=user_name,
        )
        await self._log_settlement_amount_audit(
            tenant_id=tenant_id,
            operator_id=operator_id,
            object_type="Receipt",
            object_id=receipt_id,
            scene="settle_receipt_balance",
            before={
                "settled_amount": receipt.settled_amount,
                "unsettled_amount": receipt.unsettled_amount,
            },
            after={
                "settled_amount": new_settled,
                "unsettled_amount": new_unsettled,
                "writeoff_applied": receipt_writeoff_applied,
            },
        )
        await self.accounting_event_service.record_event(
            tenant_id=tenant_id,
            event_type="SETTLEMENT_RECEIVABLE_COMPLETED",
            business_type="settlement",
            source_doc_type="Receivable",
            source_doc_id=receivable_id,
            source_doc_code=receivable.receivable_code,
            target_doc_type="Settlement",
            target_doc_id=settlement.id,
            target_doc_code=settlement.settlement_code,
            amount=amount,
            currency=currency,
            operator_id=operator_id,
            operator_name=user_name,
            payload={
                "receipt_id": receipt_id,
                "writeoff_applied": receivable_writeoff_applied or receipt_writeoff_applied,
                "fx": fx_snapshot,
                "customer_id": receivable.customer_id,
                "customer_name": getattr(receivable, "customer_name", None),
                "partner_id": receivable.customer_id,
                "partner_name": getattr(receivable, "customer_name", None),
            },
        )

        from apps.kuaizhizao.finance.services.receipt_pull_service import ReceiptPullService

        await ReceiptPullService().align_draft_receipts_to_receivable_remaining(
            tenant_id, int(receivable_id)
        )

        return settlement

    async def settle_payable(
        self,
        tenant_id: int,
        payable_id: int,
        payment_id: int,
        amount: Decimal,
        operator_id: int,
        currency: str = "CNY",
        invoice_exchange_rate: Optional[Decimal] = None,
        payment_exchange_rate: Optional[Decimal] = None,
        settlement_extra: Optional[dict] = None,
    ) -> SettlementRecord:
        """
        执行核销：将付款单金额分配到应付单。
        编码在事务外生成，避免嵌套事务占用连接。
        """
        today = resolve_business_datetime()
        settlement_code = await self.generate_code(
            tenant_id, "SETTLEMENT_CODE", prefix=f"HX{today.strftime('%Y%m%d')}"
        )
        # 须 reuse_or_begin：与 settle_receivable 同因，避免入库立应付后自动冲预付核销回滚。
        async with reuse_or_begin_transaction():
            return await self.apply_payable_settlement(
                tenant_id=tenant_id,
                payable_id=payable_id,
                payment_id=payment_id,
                amount=amount,
                operator_id=operator_id,
                settlement_code=settlement_code,
                currency=currency,
                invoice_exchange_rate=invoice_exchange_rate,
                payment_exchange_rate=payment_exchange_rate,
                settlement_extra=settlement_extra,
            )

    async def apply_payable_settlement(
        self,
        tenant_id: int,
        payable_id: int,
        payment_id: int,
        amount: Decimal,
        operator_id: int,
        settlement_code: str,
        currency: str = "CNY",
        invoice_exchange_rate: Optional[Decimal] = None,
        payment_exchange_rate: Optional[Decimal] = None,
        settlement_extra: Optional[dict] = None,
    ) -> SettlementRecord:
        """应付核销写入（调用方负责外层事务；settlement_code 须已在事务外生成）。"""
        payable = await Payable.get_or_none(tenant_id=tenant_id, id=payable_id)
        payment = await Payment.get_or_none(tenant_id=tenant_id, id=payment_id)

        if not payable or not payment:
            raise NotFoundError("应付单或付款单不存在")

        from apps.kuaizhizao.finance.constants.payment_method import (
            is_prepayment_offset_payment_method,
        )

        if is_prepayment_offset_payment_method(payment.payment_method):
            raise ValidationError(
                "预付抵扣付款单不产生银行付款核销，请通过确认按预付款明细冲应付"
            )

        amount = self._money(amount)
        pay_remaining = self._money(Decimal(str(payable.remaining_amount or 0)))
        pmt_unsettled = self._money(Decimal(str(payment.unsettled_amount or 0)))
        if amount > pay_remaining or amount > pmt_unsettled:
            raise ValidationError("核销金额超过单据剩余金额")

        user_name = await self.get_user_name(operator_id)
        today = resolve_business_datetime()
        fx_snapshot = self._build_fx_snapshot(
            amount=amount,
            invoice_exchange_rate=invoice_exchange_rate,
            payment_exchange_rate=payment_exchange_rate,
            business_type="payable",
            currency=currency,
        )

        note_payload: dict = {}
        if fx_snapshot:
            note_payload["fx"] = fx_snapshot
        if settlement_extra:
            note_payload.update(settlement_extra)
        settlement = await SettlementRecord.create(
            tenant_id=tenant_id,
            settlement_code=settlement_code,
            partner_id=payable.supplier_id,
            partner_name=payable.supplier_name,
            debit_doc_type="Payable",
            debit_doc_id=payable_id,
            debit_doc_code=payable.payable_code,
            credit_doc_type="Payment",
            credit_doc_id=payment_id,
            credit_doc_code=payment.payment_code,
            amount=amount,
            currency=currency,
            settlement_date=today.date(),
            operator_id=operator_id,
            operator_name=user_name,
            notes=json.dumps(note_payload, ensure_ascii=False) if note_payload else None,
        )

        write_off_limit = self._money(
            Decimal(
                str(await self.business_config_service.get_finance_auto_write_off_precision_limit(tenant_id))
            )
        )

        from apps.kuaizhizao.finance.services.finance_refund_utils import (
            compute_open_balance_after_refund,
            resolve_ap_status_after_amounts,
            quantize_money,
        )

        new_paid = (payable.paid_amount + amount).quantize(Decimal("0.01"))
        refunded = quantize_money(getattr(payable, "refunded_amount", 0) or 0)
        from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
            sum_goods_offset_for_payable,
        )

        goods_offset = await sum_goods_offset_for_payable(tenant_id, payable_id)
        new_rem_payable = compute_open_balance_after_refund(
            payable.total_amount,
            new_paid,
            refunded,
            goods_offset,
        )
        new_rem_payable, payable_writeoff_applied = self._apply_rounding_writeoff_value(
            value=new_rem_payable,
            limit=write_off_limit,
        )
        net_paid = quantize_money(new_paid - refunded)
        if net_paid < Decimal("0.00"):
            net_paid = Decimal("0.00")
        ap_status = resolve_ap_status_after_amounts(
            total_amount=payable.total_amount,
            paid_amount=net_paid,
            remaining_amount=new_rem_payable,
        )
        await Payable.filter(tenant_id=tenant_id, id=payable_id).update(
            paid_amount=new_paid,
            remaining_amount=new_rem_payable,
            status=ap_status,
            updated_by=operator_id,
            updated_by_name=user_name,
        )
        if new_rem_payable <= Decimal("0.00"):
            from apps.kuaizhizao.services.contract_milestone_billing_service import (
                ContractMilestoneBillingService,
            )

            await ContractMilestoneBillingService().sync_milestone_on_payable_settled(
                tenant_id, payable_id
            )
            from apps.kuaizhizao.services.misc_voucher_finance_bridge import (
                MiscVoucherFinanceBridge,
            )

            await MiscVoucherFinanceBridge().sync_expense_status_from_payable(
                tenant_id,
                payable_id,
                payment_id=payment_id,
                operator_id=operator_id,
                user_name=user_name,
            )
        await self._log_settlement_amount_audit(
            tenant_id=tenant_id,
            operator_id=operator_id,
            object_type="Payable",
            object_id=payable_id,
            scene="settle_payable",
            before={
                "paid_amount": payable.paid_amount,
                "remaining_amount": payable.remaining_amount,
            },
            after={
                "paid_amount": new_paid,
                "remaining_amount": new_rem_payable,
                "writeoff_applied": payable_writeoff_applied,
            },
        )

        new_settled = (payment.settled_amount + amount).quantize(Decimal("0.01"))
        new_unsettled = (payment.total_amount - new_settled).quantize(Decimal("0.01"))
        new_unsettled, payment_writeoff_applied = self._apply_rounding_writeoff_value(
            value=new_unsettled,
            limit=write_off_limit,
        )
        await Payment.filter(tenant_id=tenant_id, id=payment_id).update(
            settled_amount=new_settled,
            unsettled_amount=new_unsettled,
            status="Confirmed",
            updated_by=operator_id,
            updated_by_name=user_name,
        )
        await self._log_settlement_amount_audit(
            tenant_id=tenant_id,
            operator_id=operator_id,
            object_type="Payment",
            object_id=payment_id,
            scene="settle_payment_balance",
            before={
                "settled_amount": payment.settled_amount,
                "unsettled_amount": payment.unsettled_amount,
            },
            after={
                "settled_amount": new_settled,
                "unsettled_amount": new_unsettled,
                "writeoff_applied": payment_writeoff_applied,
            },
        )
        await self.accounting_event_service.record_event(
            tenant_id=tenant_id,
            event_type="SETTLEMENT_PAYABLE_COMPLETED",
            business_type="settlement",
            source_doc_type="Payable",
            source_doc_id=payable_id,
            source_doc_code=payable.payable_code,
            target_doc_type="Settlement",
            target_doc_id=settlement.id,
            target_doc_code=settlement.settlement_code,
            amount=amount,
            currency=currency,
            operator_id=operator_id,
            operator_name=user_name,
            payload={
                "payment_id": payment_id,
                "writeoff_applied": payable_writeoff_applied or payment_writeoff_applied,
                "fx": fx_snapshot,
                "supplier_id": payable.supplier_id,
                "supplier_name": getattr(payable, "supplier_name", None),
                "partner_id": payable.supplier_id,
                "partner_name": getattr(payable, "supplier_name", None),
            },
        )

        from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
            PurchaseReceiptLineFinanceOccupancyService,
        )

        await PurchaseReceiptLineFinanceOccupancyService().record_payable_settlement_to_lines(
            tenant_id,
            payable_id,
            amount,
            int(settlement.id),
            created_by=operator_id,
        )

        from apps.kuaizhizao.finance.services.payment_pull_service import PaymentPullService

        await PaymentPullService().align_draft_payments_to_payable_remaining(
            tenant_id, int(payable_id)
        )

        return settlement

    async def sync_receivable_amounts_from_settlements(
        self,
        tenant_id: int,
        receivable_id: int,
        *,
        operator_id: int,
        user_name: str = "",
    ) -> None:
        """
        按核销真源回写应收金额：
        已收 = 正向核销合计（毛额）；已退 = 退款冲回合计；
        剩余 = (总额 - 退货未付款冲减) - (已收 - 已退)。
        """
        from apps.kuaizhizao.finance.models.receivable import Receivable
        from apps.kuaizhizao.finance.services.finance_refund_utils import (
            SETTLEMENT_CREDIT_SALES_RETURN_OFFSET,
            compute_open_balance_after_refund,
            compute_refund_execution_status,
            quantize_money,
            resolve_ar_status_after_amounts,
        )

        receivable = await Receivable.get_or_none(tenant_id=tenant_id, id=receivable_id)
        if not receivable:
            raise NotFoundError("应收单不存在")

        inbound = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Receivable",
            debit_doc_id=receivable_id,
            credit_doc_type="Receipt",
            is_active=True,
            deleted_at__isnull=True,
        ).all()
        outbound = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Receipt",
            credit_doc_type="Receivable",
            credit_doc_id=receivable_id,
            is_active=True,
            deleted_at__isnull=True,
        ).all()
        goods_offsets = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Receivable",
            debit_doc_id=receivable_id,
            credit_doc_type=SETTLEMENT_CREDIT_SALES_RETURN_OFFSET,
            is_active=True,
            deleted_at__isnull=True,
        ).all()

        gross_received = quantize_money(
            sum((quantize_money(s.amount) for s in inbound), Decimal("0"))
        )
        gross_refunded = quantize_money(
            sum((quantize_money(s.amount) for s in outbound), Decimal("0"))
        )
        gross_goods_offset = quantize_money(
            sum((quantize_money(s.amount) for s in goods_offsets), Decimal("0"))
        )
        new_remaining = compute_open_balance_after_refund(
            receivable.total_amount,
            gross_received,
            gross_refunded,
            gross_goods_offset,
        )
        net_received = quantize_money(gross_received - gross_refunded)
        if net_received < Decimal("0.00"):
            net_received = Decimal("0.00")
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable

        if is_sales_return_offset_receivable(getattr(receivable, "source_type", None)):
            status = "已冲减"
        else:
            status = resolve_ar_status_after_amounts(
                total_amount=receivable.total_amount,
                received_amount=net_received,
                remaining_amount=new_remaining,
            )
        refund_status = compute_refund_execution_status(
            receivable.total_amount,
            gross_refunded,
        )
        await Receivable.filter(tenant_id=tenant_id, id=receivable_id).update(
            received_amount=gross_received,
            remaining_amount=new_remaining,
            status=status,
            refunded_amount=gross_refunded,
            refund_execution_status=refund_status,
            updated_by=operator_id,
            updated_by_name=user_name or None,
        )
        from apps.kuaizhizao.services.misc_voucher_finance_bridge import (
            MiscVoucherFinanceBridge,
        )

        await MiscVoucherFinanceBridge().sync_income_status_from_receivable(
            tenant_id,
            receivable_id,
            operator_id=operator_id,
            user_name=user_name or None,
        )

    async def sync_payable_amounts_from_settlements(
        self,
        tenant_id: int,
        payable_id: int,
        *,
        operator_id: int,
        user_name: str = "",
    ) -> None:
        """按核销真源回写应付金额（已付毛额 / 已退 / 退货冲减 / 剩余应付）。"""
        from apps.kuaizhizao.finance.models.payable import Payable
        from apps.kuaizhizao.finance.services.finance_refund_utils import (
            SETTLEMENT_CREDIT_PURCHASE_RETURN_OFFSET,
            compute_open_balance_after_refund,
            compute_refund_execution_status,
            quantize_money,
            resolve_ap_status_after_amounts,
        )

        payable = await Payable.get_or_none(tenant_id=tenant_id, id=payable_id)
        if not payable:
            raise NotFoundError("应付单不存在")

        inbound = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Payable",
            debit_doc_id=payable_id,
            credit_doc_type="Payment",
            is_active=True,
            deleted_at__isnull=True,
        ).all()
        outbound = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Payment",
            credit_doc_type="Payable",
            credit_doc_id=payable_id,
            is_active=True,
            deleted_at__isnull=True,
        ).all()
        goods_offsets = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Payable",
            debit_doc_id=payable_id,
            credit_doc_type=SETTLEMENT_CREDIT_PURCHASE_RETURN_OFFSET,
            is_active=True,
            deleted_at__isnull=True,
        ).all()

        gross_paid = quantize_money(
            sum((quantize_money(s.amount) for s in inbound), Decimal("0"))
        )
        gross_refunded = quantize_money(
            sum((quantize_money(s.amount) for s in outbound), Decimal("0"))
        )
        gross_goods_offset = quantize_money(
            sum((quantize_money(s.amount) for s in goods_offsets), Decimal("0"))
        )
        new_remaining = compute_open_balance_after_refund(
            payable.total_amount,
            gross_paid,
            gross_refunded,
            gross_goods_offset,
        )
        net_paid = quantize_money(gross_paid - gross_refunded)
        if net_paid < Decimal("0.00"):
            net_paid = Decimal("0.00")
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable

        if is_purchase_return_offset_payable(getattr(payable, "source_type", None)):
            status = "已冲减"
        else:
            status = resolve_ap_status_after_amounts(
                total_amount=payable.total_amount,
                paid_amount=net_paid,
                remaining_amount=new_remaining,
            )
        refund_status = compute_refund_execution_status(
            payable.total_amount,
            gross_refunded,
        )
        await Payable.filter(tenant_id=tenant_id, id=payable_id).update(
            paid_amount=gross_paid,
            remaining_amount=new_remaining,
            status=status,
            refunded_amount=gross_refunded,
            refund_execution_status=refund_status,
            updated_by=operator_id,
            updated_by_name=user_name or None,
        )
        from apps.kuaizhizao.services.misc_voucher_finance_bridge import (
            MiscVoucherFinanceBridge,
        )

        await MiscVoucherFinanceBridge().sync_expense_status_from_payable(
            tenant_id,
            payable_id,
            operator_id=operator_id,
            user_name=user_name or None,
        )

    async def reverse_receivable_settlements_for_refund(
        self,
        tenant_id: int,
        *,
        source_receipt_id: int,
        refund_receipt_id: int,
        refund_amount: Decimal,
        operator_id: int,
    ) -> Decimal:
        """冲回源收款单关联的应收核销，返回实际冲回金额。"""
        from apps.kuaizhizao.finance.models.receipt import Receipt
        from apps.kuaizhizao.finance.models.receivable import Receivable

        source_receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=source_receipt_id, deleted_at__isnull=True
        )
        if not source_receipt:
            raise NotFoundError("源收款单不存在")

        remaining_to_reverse = Decimal(refund_amount).quantize(Decimal("0.01"))
        if remaining_to_reverse <= 0:
            raise ValidationError("退款金额须大于 0")

        settlements = (
            await SettlementRecord.filter(
                tenant_id=tenant_id,
                credit_doc_type="Receipt",
                credit_doc_id=source_receipt_id,
                debit_doc_type="Receivable",
                is_active=True,
                deleted_at__isnull=True,
            )
            .order_by("-settlement_date", "-id")
            .all()
        )

        from apps.kuaizhizao.finance.services.finance_refund_utils import quantize_money

        already_reversed_by_settlement: dict[int, Decimal] = {}
        if settlements:
            ar_ids = list({int(s.debit_doc_id) for s in settlements if s.debit_doc_id})
            prior_reversals = await SettlementRecord.filter(
                tenant_id=tenant_id,
                debit_doc_type="Receipt",
                credit_doc_type="Receivable",
                credit_doc_id__in=ar_ids,
                is_active=True,
                deleted_at__isnull=True,
            ).all()
            for rev in prior_reversals:
                try:
                    meta = json.loads(rev.notes or "")
                except (TypeError, ValueError, json.JSONDecodeError):
                    continue
                if not isinstance(meta, dict) or not meta.get("reversal"):
                    continue
                if int(meta.get("source_receipt_id") or 0) != int(source_receipt_id):
                    continue
                oid = meta.get("original_settlement_id")
                if oid is None:
                    continue
                already_reversed_by_settlement[int(oid)] = quantize_money(
                    already_reversed_by_settlement.get(int(oid), Decimal("0"))
                ) + quantize_money(rev.amount)

        user_name = await self.get_user_name(operator_id)
        today = resolve_business_datetime()
        reversed_total = Decimal("0")

        for settlement in settlements:
            if remaining_to_reverse <= 0:
                break
            receivable = await Receivable.get_or_none(
                tenant_id=tenant_id, id=settlement.debit_doc_id
            )
            if not receivable:
                continue
            settled_amt = Decimal(str(settlement.amount or 0)).quantize(Decimal("0.01"))
            already = quantize_money(
                already_reversed_by_settlement.get(int(settlement.id), Decimal("0"))
            )
            available = quantize_money(settled_amt - already)
            if available <= 0:
                continue
            chunk = min(remaining_to_reverse, available)

            settlement_code = await self.generate_code(
                tenant_id, "SETTLEMENT_CODE", prefix=f"HX{today.strftime('%Y%m%d')}"
            )
            await SettlementRecord.create(
                tenant_id=tenant_id,
                settlement_code=settlement_code,
                partner_id=receivable.customer_id,
                partner_name=receivable.customer_name,
                debit_doc_type="Receipt",
                debit_doc_id=refund_receipt_id,
                debit_doc_code=str(
                    (await Receipt.get_or_none(tenant_id=tenant_id, id=refund_receipt_id)).receipt_code
                    or refund_receipt_id
                ),
                credit_doc_type="Receivable",
                credit_doc_id=receivable.id,
                credit_doc_code=receivable.receivable_code,
                amount=chunk,
                currency=settlement.currency or "CNY",
                settlement_date=today.date(),
                operator_id=operator_id,
                operator_name=user_name,
                notes=json.dumps(
                    {
                        "reversal": True,
                        "original_settlement_id": settlement.id,
                        "source_receipt_id": source_receipt_id,
                    },
                    ensure_ascii=False,
                ),
            )
            already_reversed_by_settlement[int(settlement.id)] = quantize_money(already + chunk)

            await self.sync_receivable_amounts_from_settlements(
                tenant_id,
                int(receivable.id),
                operator_id=operator_id,
                user_name=user_name,
            )

            new_source_settled = (source_receipt.settled_amount - chunk).quantize(Decimal("0.01"))
            new_source_unsettled = (source_receipt.total_amount - new_source_settled).quantize(
                Decimal("0.01")
            )
            if new_source_settled < 0:
                new_source_settled = Decimal("0")
            if new_source_unsettled < 0:
                new_source_unsettled = Decimal("0")
            await Receipt.filter(tenant_id=tenant_id, id=source_receipt_id).update(
                settled_amount=new_source_settled,
                unsettled_amount=new_source_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name,
            )
            source_receipt.settled_amount = new_source_settled
            source_receipt.unsettled_amount = new_source_unsettled

            remaining_to_reverse -= chunk
            reversed_total += chunk

        if remaining_to_reverse > Decimal("0"):
            source_unsettled = Decimal(str(source_receipt.unsettled_amount or 0)).quantize(
                Decimal("0.01")
            )
            if remaining_to_reverse > source_unsettled:
                raise ValidationError("可冲回核销金额不足，无法完成退款确认")
            new_unsettled = (source_unsettled - remaining_to_reverse).quantize(Decimal("0.01"))
            new_settled = (
                Decimal(str(source_receipt.total_amount or 0)) - new_unsettled
            ).quantize(Decimal("0.01"))
            await Receipt.filter(tenant_id=tenant_id, id=source_receipt_id).update(
                settled_amount=new_settled,
                unsettled_amount=new_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name,
            )
            reversed_total += remaining_to_reverse

        return reversed_total

    async def reverse_payable_settlements_for_refund(
        self,
        tenant_id: int,
        *,
        source_payment_id: int,
        refund_payment_id: int,
        refund_amount: Decimal,
        operator_id: int,
    ) -> Decimal:
        """冲回源付款单关联的应付核销，返回实际冲回金额。"""
        from apps.kuaizhizao.finance.models.payment import Payment
        from apps.kuaizhizao.finance.models.payable import Payable

        source_payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=source_payment_id, deleted_at__isnull=True
        )
        if not source_payment:
            raise NotFoundError("源付款单不存在")

        remaining_to_reverse = Decimal(refund_amount).quantize(Decimal("0.01"))
        if remaining_to_reverse <= 0:
            raise ValidationError("退款金额须大于 0")

        settlements = (
            await SettlementRecord.filter(
                tenant_id=tenant_id,
                credit_doc_type="Payment",
                credit_doc_id=source_payment_id,
                debit_doc_type="Payable",
                is_active=True,
                deleted_at__isnull=True,
            )
            .order_by("-settlement_date", "-id")
            .all()
        )

        from apps.kuaizhizao.finance.services.finance_refund_utils import quantize_money

        already_reversed_by_settlement: dict[int, Decimal] = {}
        if settlements:
            ap_ids = list({int(s.debit_doc_id) for s in settlements if s.debit_doc_id})
            prior_reversals = await SettlementRecord.filter(
                tenant_id=tenant_id,
                debit_doc_type="Payment",
                credit_doc_type="Payable",
                credit_doc_id__in=ap_ids,
                is_active=True,
                deleted_at__isnull=True,
            ).all()
            for rev in prior_reversals:
                try:
                    meta = json.loads(rev.notes or "")
                except (TypeError, ValueError, json.JSONDecodeError):
                    continue
                if not isinstance(meta, dict) or not meta.get("reversal"):
                    continue
                if int(meta.get("source_payment_id") or 0) != int(source_payment_id):
                    continue
                oid = meta.get("original_settlement_id")
                if oid is None:
                    continue
                already_reversed_by_settlement[int(oid)] = quantize_money(
                    already_reversed_by_settlement.get(int(oid), Decimal("0"))
                ) + quantize_money(rev.amount)

        user_name = await self.get_user_name(operator_id)
        today = resolve_business_datetime()
        reversed_total = Decimal("0")

        for settlement in settlements:
            if remaining_to_reverse <= 0:
                break
            payable = await Payable.get_or_none(tenant_id=tenant_id, id=settlement.debit_doc_id)
            if not payable:
                continue
            settled_amt = Decimal(str(settlement.amount or 0)).quantize(Decimal("0.01"))
            already = quantize_money(
                already_reversed_by_settlement.get(int(settlement.id), Decimal("0"))
            )
            available = quantize_money(settled_amt - already)
            if available <= 0:
                continue
            chunk = min(remaining_to_reverse, available)

            settlement_code = await self.generate_code(
                tenant_id, "SETTLEMENT_CODE", prefix=f"HX{today.strftime('%Y%m%d')}"
            )
            refund_payment = await Payment.get_or_none(tenant_id=tenant_id, id=refund_payment_id)
            await SettlementRecord.create(
                tenant_id=tenant_id,
                settlement_code=settlement_code,
                partner_id=payable.supplier_id,
                partner_name=payable.supplier_name,
                debit_doc_type="Payment",
                debit_doc_id=refund_payment_id,
                debit_doc_code=str(
                    getattr(refund_payment, "payment_code", None) or refund_payment_id
                ),
                credit_doc_type="Payable",
                credit_doc_id=payable.id,
                credit_doc_code=payable.payable_code,
                amount=chunk,
                currency=settlement.currency or "CNY",
                settlement_date=today.date(),
                operator_id=operator_id,
                operator_name=user_name,
                notes=json.dumps(
                    {
                        "reversal": True,
                        "original_settlement_id": settlement.id,
                        "source_payment_id": source_payment_id,
                    },
                    ensure_ascii=False,
                ),
            )
            already_reversed_by_settlement[int(settlement.id)] = quantize_money(already + chunk)

            await self.sync_payable_amounts_from_settlements(
                tenant_id,
                int(payable.id),
                operator_id=operator_id,
                user_name=user_name,
            )

            new_source_settled = (source_payment.settled_amount - chunk).quantize(Decimal("0.01"))
            new_source_unsettled = (source_payment.total_amount - new_source_settled).quantize(
                Decimal("0.01")
            )
            if new_source_settled < 0:
                new_source_settled = Decimal("0")
            if new_source_unsettled < 0:
                new_source_unsettled = Decimal("0")
            await Payment.filter(tenant_id=tenant_id, id=source_payment_id).update(
                settled_amount=new_source_settled,
                unsettled_amount=new_source_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name,
            )
            source_payment.settled_amount = new_source_settled
            source_payment.unsettled_amount = new_source_unsettled

            remaining_to_reverse -= chunk
            reversed_total += chunk

        if remaining_to_reverse > Decimal("0"):
            source_unsettled = Decimal(str(source_payment.unsettled_amount or 0)).quantize(
                Decimal("0.01")
            )
            if remaining_to_reverse > source_unsettled:
                raise ValidationError("可冲回核销金额不足，无法完成退款确认")
            new_unsettled = (source_unsettled - remaining_to_reverse).quantize(Decimal("0.01"))
            new_settled = (
                Decimal(str(source_payment.total_amount or 0)) - new_unsettled
            ).quantize(Decimal("0.01"))
            await Payment.filter(tenant_id=tenant_id, id=source_payment_id).update(
                settled_amount=new_settled,
                unsettled_amount=new_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name,
            )
            reversed_total += remaining_to_reverse

        return reversed_total

    async def restore_receivable_settlements_after_refund_unconfirm(
        self,
        tenant_id: int,
        *,
        source_receipt_id: int,
        refund_receipt_id: int,
        refund_amount: Decimal,
        operator_id: int,
    ) -> Decimal:
        """撤回收款退款确认：作废冲回核销并还原源收款单已核销金额。"""
        from apps.kuaizhizao.finance.models.receipt import Receipt
        from apps.kuaizhizao.finance.services.finance_refund_utils import quantize_money

        source_receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=source_receipt_id, deleted_at__isnull=True
        )
        if not source_receipt:
            raise NotFoundError("源收款单不存在")

        expected = quantize_money(refund_amount)
        if expected <= 0:
            raise ValidationError("退款金额须大于 0")

        reversals = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Receipt",
            debit_doc_id=refund_receipt_id,
            credit_doc_type="Receivable",
            is_active=True,
            deleted_at__isnull=True,
        ).all()

        user_name = await self.get_user_name(operator_id)
        settlement_restored = Decimal("0")
        receivable_ids: set[int] = set()
        for rev in reversals:
            try:
                meta = json.loads(rev.notes or "")
            except (TypeError, ValueError, json.JSONDecodeError):
                continue
            if not isinstance(meta, dict) or not meta.get("reversal"):
                continue
            if int(meta.get("source_receipt_id") or 0) != int(source_receipt_id):
                continue
            amt = quantize_money(rev.amount)
            if amt <= 0:
                continue
            rev.is_active = False
            rev.deleted_at = now_utc()
            await rev.save()
            settlement_restored = quantize_money(settlement_restored + amt)
            if rev.credit_doc_id:
                receivable_ids.add(int(rev.credit_doc_id))

        for ar_id in receivable_ids:
            await self.sync_receivable_amounts_from_settlements(
                tenant_id,
                ar_id,
                operator_id=operator_id,
                user_name=user_name,
            )

        source_receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=source_receipt_id, deleted_at__isnull=True
        )
        if not source_receipt:
            raise NotFoundError("源收款单不存在")

        total = quantize_money(source_receipt.total_amount)
        if settlement_restored > 0:
            new_settled = quantize_money(
                quantize_money(source_receipt.settled_amount) + settlement_restored
            )
            if new_settled > total:
                new_settled = total
            if new_settled < Decimal("0"):
                new_settled = Decimal("0")
            new_unsettled = quantize_money(total - new_settled)
            await Receipt.filter(tenant_id=tenant_id, id=source_receipt_id).update(
                settled_amount=new_settled,
                unsettled_amount=new_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name or None,
            )
            source_receipt.settled_amount = new_settled
            source_receipt.unsettled_amount = new_unsettled

        remaining = quantize_money(expected - settlement_restored)
        if remaining > 0:
            new_unsettled = quantize_money(
                quantize_money(source_receipt.unsettled_amount) + remaining
            )
            if new_unsettled > total:
                new_unsettled = total
            if new_unsettled < Decimal("0"):
                new_unsettled = Decimal("0")
            new_settled = quantize_money(total - new_unsettled)
            await Receipt.filter(tenant_id=tenant_id, id=source_receipt_id).update(
                settled_amount=new_settled,
                unsettled_amount=new_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name or None,
            )

        return expected

    async def restore_payable_settlements_after_refund_unconfirm(
        self,
        tenant_id: int,
        *,
        source_payment_id: int,
        refund_payment_id: int,
        refund_amount: Decimal,
        operator_id: int,
    ) -> Decimal:
        """撤回付款退款确认：作废冲回核销并还原源付款单已核销金额。"""
        from apps.kuaizhizao.finance.models.payment import Payment
        from apps.kuaizhizao.finance.services.finance_refund_utils import quantize_money

        source_payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=source_payment_id, deleted_at__isnull=True
        )
        if not source_payment:
            raise NotFoundError("源付款单不存在")

        expected = quantize_money(refund_amount)
        if expected <= 0:
            raise ValidationError("退款金额须大于 0")

        reversals = await SettlementRecord.filter(
            tenant_id=tenant_id,
            debit_doc_type="Payment",
            debit_doc_id=refund_payment_id,
            credit_doc_type="Payable",
            is_active=True,
            deleted_at__isnull=True,
        ).all()

        user_name = await self.get_user_name(operator_id)
        settlement_restored = Decimal("0")
        payable_ids: set[int] = set()
        for rev in reversals:
            try:
                meta = json.loads(rev.notes or "")
            except (TypeError, ValueError, json.JSONDecodeError):
                continue
            if not isinstance(meta, dict) or not meta.get("reversal"):
                continue
            if int(meta.get("source_payment_id") or 0) != int(source_payment_id):
                continue
            amt = quantize_money(rev.amount)
            if amt <= 0:
                continue
            rev.is_active = False
            rev.deleted_at = now_utc()
            await rev.save()
            settlement_restored = quantize_money(settlement_restored + amt)
            if rev.credit_doc_id:
                payable_ids.add(int(rev.credit_doc_id))

        for ap_id in payable_ids:
            await self.sync_payable_amounts_from_settlements(
                tenant_id,
                ap_id,
                operator_id=operator_id,
                user_name=user_name,
            )

        source_payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=source_payment_id, deleted_at__isnull=True
        )
        if not source_payment:
            raise NotFoundError("源付款单不存在")

        total = quantize_money(source_payment.total_amount)
        if settlement_restored > 0:
            new_settled = quantize_money(
                quantize_money(source_payment.settled_amount) + settlement_restored
            )
            if new_settled > total:
                new_settled = total
            if new_settled < Decimal("0"):
                new_settled = Decimal("0")
            new_unsettled = quantize_money(total - new_settled)
            await Payment.filter(tenant_id=tenant_id, id=source_payment_id).update(
                settled_amount=new_settled,
                unsettled_amount=new_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name or None,
            )
            source_payment.settled_amount = new_settled
            source_payment.unsettled_amount = new_unsettled

        remaining = quantize_money(expected - settlement_restored)
        if remaining > 0:
            new_unsettled = quantize_money(
                quantize_money(source_payment.unsettled_amount) + remaining
            )
            if new_unsettled > total:
                new_unsettled = total
            if new_unsettled < Decimal("0"):
                new_unsettled = Decimal("0")
            new_settled = quantize_money(total - new_unsettled)
            await Payment.filter(tenant_id=tenant_id, id=source_payment_id).update(
                settled_amount=new_settled,
                unsettled_amount=new_unsettled,
                updated_by=operator_id,
                updated_by_name=user_name or None,
            )

        return expected

    async def list_settlement_records(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        **filters,
    ) -> tuple[List[SettlementRecord], int]:
        """核销历史列表"""
        from tortoise.expressions import Q
        from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_doc_date_range

        query = SettlementRecord.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            is_active=True,
        )
        business_type = str(filters.get("business_type") or "").strip().lower()
        if business_type == "receivable":
            query = query.filter(debit_doc_type="Receivable", credit_doc_type="Receipt")
        elif business_type == "payable":
            query = query.filter(debit_doc_type="Payable", credit_doc_type="Payment")

        partner_id = filters.get("partner_id")
        if partner_id is not None and str(partner_id).strip():
            query = query.filter(partner_id=int(partner_id))

        keyword = filters.get("keyword")
        if keyword and str(keyword).strip():
            kw = str(keyword).strip()
            query = query.filter(
                Q(settlement_code__icontains=kw)
                | Q(debit_doc_code__icontains=kw)
                | Q(credit_doc_code__icontains=kw)
                | Q(partner_name__icontains=kw)
            )

        query = apply_finance_doc_date_range(
            query,
            "settlement_date",
            start_date=filters.get("settlement_date_start"),
            end_date=filters.get("settlement_date_end"),
        )

        sort_field = str(filters.get("sort_field") or "").strip()
        sort_order = str(filters.get("sort_order") or "desc").strip().lower()
        order_prefix = "" if sort_order == "asc" else "-"
        allowed_sort = {
            "settlement_code",
            "settlement_date",
            "amount",
            "partner_name",
            "created_at",
        }
        if sort_field in allowed_sort:
            order_expr = f"{order_prefix}{sort_field}"
        else:
            order_expr = "-settlement_date"

        total = await query.count()
        rows = await query.offset(skip).limit(limit).order_by(order_expr, "-id")
        return rows, total
