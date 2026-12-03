"""其他费用收支 → 应收/应付 写路径（审核挂账、确认收付款）。"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, Optional, Tuple

from apps.kuaizhizao.constants.other_voucher_sources import (
    PAYABLE_SOURCE_OTHER_EXPENSE,
    RECEIVABLE_SOURCE_OTHER_INCOME,
)
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.receivable import Receivable
from apps.kuaizhizao.finance.schemas.finance import PayableCreate, ReceivableCreate
from apps.kuaizhizao.finance.services.finance_audit_workflow import (
    submit_finance_review,
    withdraw_finance_review,
)
from apps.kuaizhizao.finance.services.finance_due_date import resolve_partner_due_date
from apps.kuaizhizao.finance.services.finance_service import PayableService, ReceivableService
from apps.kuaizhizao.models.other_voucher import OtherExpense, OtherIncome
from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
from infra.exceptions.exceptions import BusinessLogicError, ValidationError

_FINANCE_REVIEW_APPROVED = frozenset(
    {"已审核", "approved", "审核通过", "已通过", "通过", "Approved"},
)
_FINANCE_REVIEW_PENDING = frozenset(
    {
        "待审核",
        "pending_review",
        "PENDING_REVIEW",
        "pending_approval",
        "pending",
        "已提交",
        "SUBMITTED",
    },
)


class MiscVoucherFinanceBridge:
    @staticmethod
    async def _reset_payable_review_to_draft_for_misc_revoke(
        tenant_id: int,
        payable: Payable,
        operator_id: int,
    ) -> None:
        review = str(getattr(payable, "review_status", None) or "").strip()
        payable_id = int(payable.id)
        if review in _FINANCE_REVIEW_APPROVED:
            await PayableService().revoke_payable(tenant_id, payable_id, operator_id)
            return
        if review in _FINANCE_REVIEW_PENDING:
            await withdraw_finance_review(
                model=Payable,
                tenant_id=tenant_id,
                doc_id=payable_id,
                updated_by=operator_id,
                doc_label="应付单",
            )

    @staticmethod
    async def _reset_receivable_review_to_draft_for_misc_revoke(
        tenant_id: int,
        receivable: Receivable,
        operator_id: int,
    ) -> None:
        review = str(getattr(receivable, "review_status", None) or "").strip()
        receivable_id = int(receivable.id)
        if review in _FINANCE_REVIEW_APPROVED:
            await ReceivableService().revoke_receivable(tenant_id, receivable_id, operator_id)
            return
        if review in _FINANCE_REVIEW_PENDING:
            await withdraw_finance_review(
                model=Receivable,
                tenant_id=tenant_id,
                doc_id=receivable_id,
                updated_by=operator_id,
                doc_label="应收单",
            )

    @staticmethod
    def assert_income_ready_for_receivable_on_approve(head: OtherIncome) -> None:
        """审核/提交前预检：需要自动挂应收时须已选客户往来。"""
        from apps.kuaizhizao.services.document_recognition import (
            revenue_recognition_from_doc,
            should_auto_receivable_on_misc_voucher_approve,
        )

        if not should_auto_receivable_on_misc_voucher_approve(
            revenue_recognition_from_doc(head)
        ):
            return
        kind = str(head.counterparty_kind or "").strip().lower()
        if kind != "customer":
            raise ValidationError("其他费用收入审核通过须选择客户往来，才能生成应收单")
        if not head.counterparty_id:
            raise ValidationError("其他费用收入须指定客户")
        total = Decimal(str(head.total_amount or 0))
        if total <= 0:
            raise ValidationError("其他费用收入合计须大于 0")

    @staticmethod
    def assert_expense_ready_for_payable_on_approve(head: OtherExpense) -> None:
        """审核/提交前预检：需要自动挂应付时须已选供应商往来。"""
        from apps.kuaizhizao.services.document_recognition import (
            payable_recognition_from_doc,
            should_auto_payable_on_misc_voucher_approve,
        )

        if not should_auto_payable_on_misc_voucher_approve(
            payable_recognition_from_doc(head)
        ):
            return
        kind = str(head.counterparty_kind or "").strip().lower()
        if kind != "supplier":
            return
        if not head.counterparty_id:
            raise ValidationError("其他费用支出须指定供应商")
        total = Decimal(str(head.total_amount or 0))
        if total <= 0:
            raise ValidationError("其他费用支出合计须大于 0")

    async def ensure_receivable_on_income_approved(
        self,
        tenant_id: int,
        head: OtherIncome,
        operator_id: int,
    ) -> Tuple[int, str]:
        from apps.kuaizhizao.services.document_recognition import (
            revenue_recognition_from_doc,
            should_auto_receivable_on_misc_voucher_approve,
        )

        if not should_auto_receivable_on_misc_voucher_approve(
            revenue_recognition_from_doc(head)
        ):
            return 0, ""
        self.assert_income_ready_for_receivable_on_approve(head)
        total = Decimal(str(head.total_amount or 0))

        existing = await Receivable.get_or_none(
            tenant_id=tenant_id,
            source_type=RECEIVABLE_SOURCE_OTHER_INCOME,
            source_id=int(head.id),
            deleted_at__isnull=True,
        )
        if existing:
            return int(existing.id), str(existing.receivable_code)

        due_date = await resolve_partner_due_date(
            tenant_id, "customer", int(head.counterparty_id), head.business_date
        )
        receivable_svc = ReceivableService()
        receivable = await receivable_svc.create_receivable(
            tenant_id=tenant_id,
            receivable_data=ReceivableCreate(
                source_type=RECEIVABLE_SOURCE_OTHER_INCOME,
                source_id=int(head.id),
                source_code=str(head.income_code),
                customer_id=int(head.counterparty_id),
                customer_name=str(head.counterparty_name or ""),
                total_amount=total,
                received_amount=Decimal("0"),
                remaining_amount=total,
                due_date=due_date,
                business_date=head.business_date,
                status="未收款",
                notes=f"由其他费用收入单 {head.income_code} 自动生成",
            ),
            created_by=operator_id,
            submit_review=False,
        )
        await submit_finance_review(
            model=Receivable,
            tenant_id=tenant_id,
            doc_id=int(receivable.id),
            updated_by=operator_id,
            doc_label="应收单",
            node_key="receivable",
        )
        receivable = await Receivable.get(id=int(receivable.id))
        await self._link_push(
            tenant_id=tenant_id,
            source_type="other_income",
            source_id=int(head.id),
            source_code=str(head.income_code),
            target_type="receivable",
            target_id=int(receivable.id),
            target_code=str(receivable.receivable_code),
            desc="其他费用收入生成应收单",
            created_by=operator_id,
        )
        return int(receivable.id), str(receivable.receivable_code)

    async def ensure_payable_on_expense_approved(
        self,
        tenant_id: int,
        head: OtherExpense,
        operator_id: int,
    ) -> Tuple[int, str]:
        from apps.kuaizhizao.services.document_recognition import (
            payable_recognition_from_doc,
            should_auto_payable_on_misc_voucher_approve,
        )

        if not should_auto_payable_on_misc_voucher_approve(
            payable_recognition_from_doc(head)
        ):
            return 0, ""
        self.assert_expense_ready_for_payable_on_approve(head)
        total = Decimal(str(head.total_amount or 0))

        existing = await Payable.get_or_none(
            tenant_id=tenant_id,
            source_type=PAYABLE_SOURCE_OTHER_EXPENSE,
            source_id=int(head.id),
            deleted_at__isnull=True,
        )
        if existing:
            return int(existing.id), str(existing.payable_code)

        due_date = await resolve_partner_due_date(
            tenant_id, "supplier", int(head.counterparty_id), head.business_date
        )
        payable_svc = PayableService()
        payable = await payable_svc.create_payable(
            tenant_id=tenant_id,
            payable_data=PayableCreate(
                source_type=PAYABLE_SOURCE_OTHER_EXPENSE,
                source_id=int(head.id),
                source_code=str(head.expense_code),
                supplier_id=int(head.counterparty_id),
                supplier_name=str(head.counterparty_name or ""),
                total_amount=total,
                paid_amount=Decimal("0"),
                remaining_amount=total,
                due_date=due_date,
                business_date=head.business_date,
                status="未付款",
                notes=f"由其他费用支出单 {head.expense_code} 自动生成",
            ),
            created_by=operator_id,
            submit_review=False,
        )
        await submit_finance_review(
            model=Payable,
            tenant_id=tenant_id,
            doc_id=int(payable.id),
            updated_by=operator_id,
            doc_label="应付单",
            node_key="payable",
        )
        payable = await Payable.get(id=int(payable.id))
        await self._link_push(
            tenant_id=tenant_id,
            source_type="other_expense",
            source_id=int(head.id),
            source_code=str(head.expense_code),
            target_type="payable",
            target_id=int(payable.id),
            target_code=str(payable.payable_code),
            desc="其他费用支出生成应付单",
            created_by=operator_id,
        )
        return int(payable.id), str(payable.payable_code)

    async def get_receivable_for_income(
        self, tenant_id: int, income_id: int
    ) -> Optional[Any]:
        return await Receivable.get_or_none(
            tenant_id=tenant_id,
            source_type=RECEIVABLE_SOURCE_OTHER_INCOME,
            source_id=income_id,
            deleted_at__isnull=True,
        )

    async def get_payable_for_expense(
        self, tenant_id: int, expense_id: int
    ) -> Optional[Any]:
        return await Payable.get_or_none(
            tenant_id=tenant_id,
            source_type=PAYABLE_SOURCE_OTHER_EXPENSE,
            source_id=expense_id,
            deleted_at__isnull=True,
        )

    async def finance_links_for_income(
        self, tenant_id: int, income_id: int
    ) -> Dict[str, Any]:
        receivable = await self.get_receivable_for_income(tenant_id, income_id)
        receipt_rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="other_income",
            source_id=income_id,
            target_type="receipt",
        ).first()
        return {
            "receivable_id": receivable.id if receivable else None,
            "receivable_code": receivable.receivable_code if receivable else None,
            "receipt_id": int(receipt_rel.target_id) if receipt_rel and receipt_rel.target_id else None,
            "receipt_code": receipt_rel.target_code if receipt_rel else None,
        }

    async def finance_links_for_expense(
        self, tenant_id: int, expense_id: int
    ) -> Dict[str, Any]:
        payable = await self.get_payable_for_expense(tenant_id, expense_id)
        payment_rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="other_expense",
            source_id=expense_id,
            target_type="payment",
        ).first()
        return {
            "payable_id": payable.id if payable else None,
            "payable_code": payable.payable_code if payable else None,
            "payment_id": int(payment_rel.target_id) if payment_rel and payment_rel.target_id else None,
            "payment_code": payment_rel.target_code if payment_rel else None,
        }

    async def void_receivable_for_income_revoke(
        self, tenant_id: int, income_id: int, operator_id: int
    ) -> None:
        receivable = await self.get_receivable_for_income(tenant_id, income_id)
        if not receivable:
            return
        source_type = str(getattr(receivable, "source_type", "") or "").strip()
        if source_type != RECEIVABLE_SOURCE_OTHER_INCOME:
            raise BusinessLogicError("关联应收不是由其他费用收入生成，无法随反审核删除")
        await self._reset_receivable_review_to_draft_for_misc_revoke(
            tenant_id, receivable, operator_id
        )
        receivable = await self.get_receivable_for_income(tenant_id, income_id)
        if not receivable:
            return
        await ReceivableService().delete_receivable(tenant_id, int(receivable.id))
        await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="other_income",
            source_id=income_id,
            target_type="receivable",
            target_id=int(receivable.id),
        ).delete()

    async def void_payable_for_expense_revoke(
        self, tenant_id: int, expense_id: int, operator_id: int
    ) -> None:
        payable = await self.get_payable_for_expense(tenant_id, expense_id)
        if not payable:
            return
        source_type = str(getattr(payable, "source_type", "") or "").strip()
        if source_type != PAYABLE_SOURCE_OTHER_EXPENSE:
            raise BusinessLogicError("关联应付不是由其他费用支出生成，无法随反审核删除")
        await self._reset_payable_review_to_draft_for_misc_revoke(
            tenant_id, payable, operator_id
        )
        payable = await self.get_payable_for_expense(tenant_id, expense_id)
        if not payable:
            return
        await PayableService().delete_payable(tenant_id, int(payable.id))
        await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="other_expense",
            source_id=expense_id,
            target_type="payable",
            target_id=int(payable.id),
        ).delete()

    async def assert_income_receivable_revokable(
        self, tenant_id: int, income_id: int
    ) -> None:
        receivable = await self.get_receivable_for_income(tenant_id, income_id)
        if not receivable:
            return
        received = Decimal(str(receivable.received_amount or 0))
        if received > 0 or str(receivable.status or "") in ("已结清", "部分收款"):
            raise BusinessLogicError("other_income.revoke.receivable_settled")
        rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="other_income",
            source_id=income_id,
            target_type="receipt",
        ).first()
        if rel:
            raise BusinessLogicError("other_income.revoke.receipt_exists")

    async def assert_expense_payable_revokable(
        self, tenant_id: int, expense_id: int
    ) -> None:
        payable = await self.get_payable_for_expense(tenant_id, expense_id)
        if not payable:
            return
        paid = Decimal(str(payable.paid_amount or 0))
        if paid > 0 or str(payable.status or "") in ("已结清", "部分付款"):
            raise BusinessLogicError("other_expense.revoke.payable_settled")
        rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="other_expense",
            source_id=expense_id,
            target_type="payment",
        ).first()
        if rel:
            raise BusinessLogicError("other_expense.revoke.payment_exists")

    async def link_income_receipt(
        self,
        tenant_id: int,
        income_id: int,
        income_code: str,
        receipt_id: int,
        receipt_code: str,
        created_by: int,
    ) -> None:
        await self._link_push(
            tenant_id=tenant_id,
            source_type="other_income",
            source_id=income_id,
            source_code=income_code,
            target_type="receipt",
            target_id=receipt_id,
            target_code=receipt_code,
            desc="其他费用收入确认收款",
            created_by=created_by,
        )

    async def link_expense_payment(
        self,
        tenant_id: int,
        expense_id: int,
        expense_code: str,
        payment_id: int,
        payment_code: str,
        created_by: int,
    ) -> None:
        await self._link_push(
            tenant_id=tenant_id,
            source_type="other_expense",
            source_id=expense_id,
            source_code=expense_code,
            target_type="payment",
            target_id=payment_id,
            target_code=payment_code,
            desc="其他费用支出确认付款",
            created_by=created_by,
        )

    async def sync_expense_status_from_payable(
        self,
        tenant_id: int,
        payable_id: int,
        *,
        payment_id: Optional[int] = None,
        operator_id: Optional[int] = None,
        user_name: Optional[str] = None,
    ) -> None:
        """应付单结清/反结清时同步源其他费用支出单状态与付款关联。"""
        from apps.kuaizhizao.finance.models.payment import Payment
        from apps.kuaizhizao.finance.models.settlement import SettlementRecord
        from apps.kuaizhizao.finance.services.finance_refund_utils import quantize_money

        payable = await Payable.get_or_none(
            tenant_id=tenant_id, id=payable_id, deleted_at__isnull=True
        )
        if not payable:
            return
        if str(payable.source_type or "").strip() != PAYABLE_SOURCE_OTHER_EXPENSE:
            return
        if not payable.source_id:
            return

        head = await OtherExpense.get_or_none(
            tenant_id=tenant_id, id=int(payable.source_id), deleted_at__isnull=True
        )
        if not head or str(head.status or "").strip() == "Cancelled":
            return

        total = quantize_money(payable.total_amount)
        paid = quantize_money(payable.paid_amount)
        remaining = quantize_money(payable.remaining_amount)
        is_settled = (str(payable.status or "").strip() == "已结清") or (
            total > Decimal("0.00") and remaining <= Decimal("0.00") and paid > Decimal("0.00")
        )

        if is_settled:
            if str(head.status or "").strip() != "Confirmed":
                patch: Dict[str, Any] = {"status": "Confirmed"}
                if operator_id is not None:
                    patch["updated_by"] = int(operator_id)
                if user_name:
                    patch["updated_by_name"] = user_name
                await OtherExpense.filter(tenant_id=tenant_id, id=int(head.id)).update(**patch)

            resolved_payment_id = payment_id
            if not resolved_payment_id:
                latest_settlement = (
                    await SettlementRecord.filter(
                        tenant_id=tenant_id,
                        debit_doc_type="Payable",
                        debit_doc_id=payable_id,
                        credit_doc_type="Payment",
                        is_active=True,
                        deleted_at__isnull=True,
                    )
                    .order_by("-id")
                    .first()
                )
                if latest_settlement and latest_settlement.credit_doc_id:
                    resolved_payment_id = int(latest_settlement.credit_doc_id)

            if resolved_payment_id:
                payment = await Payment.get_or_none(
                    tenant_id=tenant_id,
                    id=int(resolved_payment_id),
                    deleted_at__isnull=True,
                )
                if payment:
                    actor_id = int(
                        operator_id
                        or getattr(head, "updated_by", None)
                        or getattr(head, "created_by", None)
                        or 0
                    )
                    await self.link_expense_payment(
                        tenant_id,
                        int(head.id),
                        str(head.expense_code),
                        int(payment.id),
                        str(payment.payment_code),
                        actor_id,
                    )
            return

        if str(head.status or "").strip() == "Confirmed":
            patch = {"status": "Draft", "review_status": "已审核"}
            if operator_id is not None:
                patch["updated_by"] = int(operator_id)
            if user_name:
                patch["updated_by_name"] = user_name
            await OtherExpense.filter(tenant_id=tenant_id, id=int(head.id)).update(**patch)

        if paid <= Decimal("0.00"):
            await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type="other_expense",
                source_id=int(head.id),
                target_type="payment",
            ).delete()

    async def sync_income_status_from_receivable(
        self,
        tenant_id: int,
        receivable_id: int,
        *,
        receipt_id: Optional[int] = None,
        operator_id: Optional[int] = None,
        user_name: Optional[str] = None,
    ) -> None:
        """应收单结清/反结清时同步源其他费用收入单状态与收款关联。"""
        from apps.kuaizhizao.finance.models.receipt import Receipt
        from apps.kuaizhizao.finance.models.settlement import SettlementRecord
        from apps.kuaizhizao.finance.services.finance_refund_utils import quantize_money

        receivable = await Receivable.get_or_none(
            tenant_id=tenant_id, id=receivable_id, deleted_at__isnull=True
        )
        if not receivable:
            return
        if str(receivable.source_type or "").strip() != RECEIVABLE_SOURCE_OTHER_INCOME:
            return
        if not receivable.source_id:
            return

        head = await OtherIncome.get_or_none(
            tenant_id=tenant_id, id=int(receivable.source_id), deleted_at__isnull=True
        )
        if not head or str(head.status or "").strip() == "Cancelled":
            return

        total = quantize_money(receivable.total_amount)
        received = quantize_money(receivable.received_amount)
        remaining = quantize_money(receivable.remaining_amount)
        is_settled = (str(receivable.status or "").strip() == "已结清") or (
            total > Decimal("0.00")
            and remaining <= Decimal("0.00")
            and received > Decimal("0.00")
        )

        if is_settled:
            if str(head.status or "").strip() != "Confirmed":
                patch: Dict[str, Any] = {"status": "Confirmed"}
                if operator_id is not None:
                    patch["updated_by"] = int(operator_id)
                if user_name:
                    patch["updated_by_name"] = user_name
                await OtherIncome.filter(tenant_id=tenant_id, id=int(head.id)).update(**patch)

            resolved_receipt_id = receipt_id
            if not resolved_receipt_id:
                latest_settlement = (
                    await SettlementRecord.filter(
                        tenant_id=tenant_id,
                        debit_doc_type="Receivable",
                        debit_doc_id=receivable_id,
                        credit_doc_type="Receipt",
                        is_active=True,
                        deleted_at__isnull=True,
                    )
                    .order_by("-id")
                    .first()
                )
                if latest_settlement and latest_settlement.credit_doc_id:
                    resolved_receipt_id = int(latest_settlement.credit_doc_id)

            if resolved_receipt_id:
                receipt = await Receipt.get_or_none(
                    tenant_id=tenant_id,
                    id=int(resolved_receipt_id),
                    deleted_at__isnull=True,
                )
                if receipt:
                    actor_id = int(
                        operator_id
                        or getattr(head, "updated_by", None)
                        or getattr(head, "created_by", None)
                        or 0
                    )
                    await self.link_income_receipt(
                        tenant_id,
                        int(head.id),
                        str(head.income_code),
                        int(receipt.id),
                        str(receipt.receipt_code),
                        actor_id,
                    )
            return

        if str(head.status or "").strip() == "Confirmed":
            patch = {"status": "Draft", "review_status": "已审核"}
            if operator_id is not None:
                patch["updated_by"] = int(operator_id)
            if user_name:
                patch["updated_by_name"] = user_name
            await OtherIncome.filter(tenant_id=tenant_id, id=int(head.id)).update(**patch)

        if received <= Decimal("0.00"):
            await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type="other_income",
                source_id=int(head.id),
                target_type="receipt",
            ).delete()

    @staticmethod
    async def _link_push(
        *,
        tenant_id: int,
        source_type: str,
        source_id: int,
        source_code: str,
        target_type: str,
        target_id: int,
        target_code: str,
        desc: str,
        created_by: int,
    ) -> None:
        exists = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=source_type,
            source_id=source_id,
            target_type=target_type,
            target_id=target_id,
        ).first()
        if exists:
            return
        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type=source_type,
                source_id=source_id,
                source_code=source_code,
                target_type=target_type,
                target_id=target_id,
                target_code=target_code,
                relation_type="source",
                relation_mode="push",
                relation_desc=desc,
            ),
            created_by=created_by,
        )
