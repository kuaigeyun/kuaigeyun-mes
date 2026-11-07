"""
收付款单过账服务。

主流 ERP 统一规则：草稿不产生资金流水与往来核销；确认（过账）后一次性执行。

过账顺序：来源草稿按应付或应收剩余对齐 → 账户校验 → 余额预检 → 资金流水 → 往来核销 → 状态确认。
任一步失败则回滚本单已写流水，并保持/恢复为草稿，避免「列表仍显示草稿、库内已确认」。
"""

from __future__ import annotations

import logging
from decimal import Decimal
from typing import Optional

from apps.common.audit_actor import apply_update_audit
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.models.receipt import Receipt
from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
from apps.kuaizhizao.finance.services.payment_pull_service import PaymentPullService
from apps.kuaizhizao.finance.services.receipt_pull_service import ReceiptPullService
from infra.exceptions.exceptions import NotFoundError, ValidationError
from infra.models.user import User

logger = logging.getLogger(__name__)


class FinanceVoucherPostingService:
    """收款单 / 付款单确认过账（核销 + 资金流水）。"""

    @staticmethod
    async def _assert_bank_funds_for_voucher(
        bank_svc: BankAccountService,
        tenant_id: int,
        *,
        voucher_type: str,
        row: Payment | Receipt,
    ) -> None:
        """确认前预检出款余额；不足则保持草稿，不改单据状态。"""
        bank_account_id = getattr(row, "bank_account_id", None)
        if not bank_account_id:
            return
        is_refund = str(getattr(row, "settlement_type", "") or "") == "refund"
        if voucher_type == "payment":
            direction = "in" if is_refund else "out"
        else:
            direction = "out" if is_refund else "in"
        if direction != "out":
            return
        amt = Decimal(str(getattr(row, "total_amount", None) or 0))
        if amt <= 0:
            return
        account = await bank_svc.get_by_id(tenant_id, int(bank_account_id))
        current = Decimal(str(account.current_balance or 0))
        if current - amt < 0:
            raise ValidationError(
                f"账户 {account.account_code} 余额不足，当前 {current}，本次出款 {amt}"
            )

    async def _finalize_receipt_confirmed(
        self,
        *,
        tenant_id: int,
        receipt_id: int,
        operator: Optional[User],
    ) -> Receipt:
        receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
        )
        if not receipt:
            raise NotFoundError(f"收款单不存在: {receipt_id}")
        if receipt.status == "Draft":
            confirm_payload: dict = {"status": "Confirmed"}
            apply_update_audit(confirm_payload, operator)
            await Receipt.filter(id=receipt_id).update(**confirm_payload)
            receipt = await Receipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
            if not receipt:
                raise NotFoundError(f"收款单不存在: {receipt_id}")
        return receipt

    async def _finalize_payment_confirmed(
        self,
        *,
        tenant_id: int,
        payment_id: int,
        operator: Optional[User],
    ) -> Payment:
        payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
        )
        if not payment:
            raise NotFoundError(f"付款单不存在: {payment_id}")
        if payment.status == "Draft":
            confirm_payload: dict = {"status": "Confirmed"}
            apply_update_audit(confirm_payload, operator)
            await Payment.filter(id=payment_id).update(**confirm_payload)
            payment = await Payment.get_or_none(
                tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
            )
            if not payment:
                raise NotFoundError(f"付款单不存在: {payment_id}")
        return payment

    async def post_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        *,
        operator: Optional[User] = None,
        operator_id: Optional[int] = None,
    ) -> Receipt:
        receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
        )
        if not receipt:
            raise NotFoundError(f"收款单不存在: {receipt_id}")
        if receipt.status not in ("Draft", "Confirmed"):
            raise ValidationError("只有草稿或待补流水的收款单可以过账")
        if receipt.status == "Draft":
            raw_review = str(getattr(receipt, "review_status", "") or "").strip()
            if raw_review not in {"approved", "已审核", "审核通过", "已通过", "通过"}:
                raise ValidationError("收款单尚未审核通过，不能确认收款")

        op_id = operator_id or (operator.id if operator else None)
        if op_id is None:
            raise ValidationError("缺少操作人")

        was_draft = receipt.status == "Draft"
        receipt_pull_svc = ReceiptPullService()
        if was_draft:
            receipt = await receipt_pull_svc.prepare_linked_draft_before_confirm(
                tenant_id, receipt_id
            )
            await receipt_pull_svc.assert_normal_receipt_has_settlement_source(
                tenant_id, receipt_id, receipt=receipt
            )
        bank_svc = BankAccountService()
        await bank_svc.validate_voucher_account(
            tenant_id,
            payment_method=receipt.payment_method,
            bank_account_id=receipt.bank_account_id,
        )
        await self._assert_bank_funds_for_voucher(
            bank_svc, tenant_id, voucher_type="receipt", row=receipt
        )

        try:
            if receipt.bank_account_id:
                await bank_svc.sync_from_confirmed_voucher(
                    tenant_id,
                    voucher_type="receipt",
                    voucher_id=receipt_id,
                    operator_id=op_id,
                )
            if was_draft:
                await receipt_pull_svc.settle_draft_receipt_if_linked(
                    tenant_id=tenant_id,
                    receipt_id=receipt_id,
                    operator_id=op_id,
                )
                receipt = await Receipt.get_or_none(
                    tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
                )
                if receipt:
                    await receipt_pull_svc.assert_normal_receipt_fully_settled_after_confirm(
                        tenant_id, receipt_id, receipt=receipt
                    )
            elif Decimal(str(receipt.unsettled_amount or 0)) > 0:
                await receipt_pull_svc.settle_draft_receipt_if_linked(
                    tenant_id=tenant_id,
                    receipt_id=receipt_id,
                    operator_id=op_id,
                )
            receipt = await self._finalize_receipt_confirmed(
                tenant_id=tenant_id,
                receipt_id=receipt_id,
                operator=operator,
            )
            if (
                was_draft
                and str(getattr(receipt, "settlement_type", "") or "") == "prepayment"
            ):
                from apps.kuaizhizao.finance.services.receivable_pull_service import (
                    ReceivablePullService,
                )

                await ReceivablePullService().auto_apply_after_prepayment_confirmed(
                    tenant_id,
                    receipt_id=int(receipt_id),
                    operator_id=op_id,
                )
                receipt = await Receipt.get_or_none(
                    tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
                ) or receipt
            return receipt
        except Exception:
            if was_draft:
                await bank_svc.reverse_from_voucher(
                    tenant_id,
                    voucher_type="receipt",
                    voucher_id=receipt_id,
                    operator_id=op_id,
                )
                revert_payload: dict = {"status": "Draft"}
                apply_update_audit(revert_payload, operator)
                await Receipt.filter(id=receipt_id).update(**revert_payload)
            raise

    async def post_payment(
        self,
        tenant_id: int,
        payment_id: int,
        *,
        operator: Optional[User] = None,
        operator_id: Optional[int] = None,
    ) -> Payment:
        payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
        )
        if not payment:
            raise NotFoundError(f"付款单不存在: {payment_id}")
        if payment.status not in ("Draft", "Confirmed"):
            raise ValidationError("只有草稿或待补流水的付款单可以过账")
        if payment.status == "Draft":
            raw_review = str(getattr(payment, "review_status", "") or "").strip()
            if raw_review not in {"approved", "已审核", "审核通过", "已通过", "通过"}:
                is_refund = str(getattr(payment, "settlement_type", "") or "") == "refund"
                raise ValidationError(
                    "付款退款尚未审核通过，不能确认退款"
                    if is_refund
                    else "付款单尚未审核通过，不能确认付款"
                )

        op_id = operator_id or (operator.id if operator else None)
        if op_id is None:
            raise ValidationError("缺少操作人")

        was_draft = payment.status == "Draft"
        pull_svc = PaymentPullService()
        if was_draft:
            payment = await pull_svc.prepare_linked_draft_before_confirm(
                tenant_id, payment_id
            )
            await pull_svc.assert_normal_payment_has_settlement_source(
                tenant_id, payment_id, payment=payment
            )
        bank_svc = BankAccountService()
        await bank_svc.validate_voucher_account(
            tenant_id,
            payment_method=payment.payment_method,
            bank_account_id=payment.bank_account_id,
        )
        if bool(getattr(payment, "require_payment_voucher", False)):
            attachments = getattr(payment, "attachments", None)
            if not isinstance(attachments, list) or len(attachments) == 0:
                raise ValidationError("该付款单要求上传付款凭证，请先上传后再确认")
        from apps.kuaizhizao.finance.constants.payment_method import (
            is_prepayment_offset_payment_method,
        )

        is_prepay_offset = is_prepayment_offset_payment_method(payment.payment_method)
        if not is_prepay_offset:
            await self._assert_bank_funds_for_voucher(
                bank_svc, tenant_id, voucher_type="payment", row=payment
            )

        try:
            if payment.bank_account_id and not is_prepay_offset:
                await bank_svc.sync_from_confirmed_voucher(
                    tenant_id,
                    voucher_type="payment",
                    voucher_id=payment_id,
                    operator_id=op_id,
                )
            if was_draft:
                await pull_svc.settle_draft_payment_if_linked(
                    tenant_id=tenant_id,
                    payment_id=payment_id,
                    operator_id=op_id,
                )
                from apps.kuaizhizao.services.payment_application_push_service import (
                    PaymentApplicationPushService,
                )

                await PaymentApplicationPushService().apply_payment_confirmed(
                    tenant_id, payment_id, op_id
                )
                payment = await Payment.get_or_none(
                    tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
                )
                if payment:
                    await pull_svc.assert_normal_payment_fully_settled_after_confirm(
                        tenant_id, payment_id, payment=payment
                    )
            elif Decimal(str(payment.unsettled_amount or 0)) > 0:
                # 已确认但待核销仍为全额（如历史从付款申请加载未核销应付）：补核销，不回写申请已付
                await pull_svc.settle_draft_payment_if_linked(
                    tenant_id=tenant_id,
                    payment_id=payment_id,
                    operator_id=op_id,
                )
            payment = await self._finalize_payment_confirmed(
                tenant_id=tenant_id,
                payment_id=payment_id,
                operator=operator,
            )
            from apps.kuaizhizao.finance.services.payment_advance_service import PaymentAdvanceService

            await PaymentAdvanceService().record_on_payment_confirmed(tenant_id, payment)
            if (
                was_draft
                and str(getattr(payment, "settlement_type", "") or "") == "prepayment"
            ):
                from apps.kuaizhizao.finance.services.payable_prepayment_apply_service import (
                    PayablePrepaymentApplyService,
                )

                await PayablePrepaymentApplyService().auto_apply_after_prepayment_confirmed(
                    tenant_id,
                    payment_id=int(payment_id),
                    operator_id=op_id,
                )
                payment = await Payment.get_or_none(
                    tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
                ) or payment
            return payment
        except Exception:
            if was_draft:
                await bank_svc.reverse_from_voucher(
                    tenant_id,
                    voucher_type="payment",
                    voucher_id=payment_id,
                    operator_id=op_id,
                )
                revert_payload: dict = {"status": "Draft"}
                apply_update_audit(revert_payload, operator)
                await Payment.filter(id=payment_id).update(**revert_payload)
            raise
