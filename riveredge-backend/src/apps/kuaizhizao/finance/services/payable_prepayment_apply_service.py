"""
采购订单预付付款单自动核销至应付（对标销售出库后预收冲应收）。
"""

from __future__ import annotations

import logging
from decimal import Decimal
from typing import Optional

from apps.kuaizhizao.finance.constants.finance_source_types import is_payable_red_total_source
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.models.document_relation import DocumentRelation

logger = logging.getLogger(__name__)


class PayablePrepaymentApplyService:
    async def sum_unused_prepayment_for_purchase_order(
        self,
        tenant_id: int,
        purchase_order_id: Optional[int],
    ) -> Decimal:
        """采购订单关联预付付款单的未核销余额。"""
        if not purchase_order_id:
            return Decimal("0")
        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="purchase_order",
            source_id=int(purchase_order_id),
            target_type="payment",
        ).all()
        payment_ids = [int(r.target_id) for r in relations if r.target_id]
        if not payment_ids:
            return Decimal("0")
        payments = await Payment.filter(
            tenant_id=tenant_id,
            id__in=payment_ids,
            settlement_type="prepayment",
            deleted_at__isnull=True,
        ).all()
        total = Decimal("0")
        for row in payments:
            total += Decimal(str(row.unsettled_amount or 0))
        return max(Decimal("0"), total.quantize(Decimal("0.01")))

    async def apply_prepayment_to_payable(
        self,
        tenant_id: int,
        *,
        payable_id: int,
        purchase_order_id: Optional[int],
        amount: Decimal,
        operator_id: int,
    ) -> Decimal:
        """按 FIFO 将采购订单预付付款单核销到应付单，返回实际核销金额。"""
        apply_total = Decimal(str(amount or 0)).quantize(Decimal("0.01"))
        if apply_total <= 0 or not purchase_order_id:
            return Decimal("0.00")

        from apps.kuaizhizao.finance.services.prepayment_service import PrepaymentService

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="purchase_order",
            source_id=int(purchase_order_id),
            target_type="payment",
        ).order_by("id").all()
        payment_ids = [int(r.target_id) for r in relations if r.target_id]
        if not payment_ids:
            return Decimal("0.00")

        payments = await Payment.filter(
            tenant_id=tenant_id,
            id__in=payment_ids,
            settlement_type="prepayment",
            unsettled_amount__gt=0,
            deleted_at__isnull=True,
        ).order_by("id").all()
        remaining = apply_total
        applied = Decimal("0.00")
        prep_svc = PrepaymentService()
        for payment in payments:
            if remaining <= 0:
                break
            unsettled = Decimal(str(payment.unsettled_amount or 0))
            if unsettled <= 0:
                continue
            chunk = min(remaining, unsettled).quantize(Decimal("0.01"))
            if chunk <= 0:
                continue
            await prep_svc.apply_payment_to_payable(
                tenant_id,
                payment_id=int(payment.id),
                payable_id=int(payable_id),
                amount=chunk,
                operator_id=operator_id,
            )
            applied += chunk
            remaining -= chunk
        return applied.quantize(Decimal("0.01"))

    async def auto_apply_after_payable_created(
        self,
        tenant_id: int,
        *,
        payable_id: int,
        purchase_order_id: Optional[int],
        operator_id: int,
    ) -> Decimal:
        """应付开立后按组织参数自动冲减同 PO 未核销预付。"""
        from apps.common.optional_pro import finance_orm_ready

        if not finance_orm_ready():
            return Decimal("0.00")
        if not purchase_order_id:
            return Decimal("0.00")

        from infra.services.business_config_service import BusinessConfigService

        enabled = await BusinessConfigService().get_finance_auto_apply_supplier_prepayment_to_payable(
            tenant_id
        )
        if not enabled:
            return Decimal("0.00")

        payable = await Payable.get_or_none(
            tenant_id=tenant_id, id=int(payable_id), deleted_at__isnull=True
        )
        if not payable:
            return Decimal("0.00")
        if is_payable_red_total_source(getattr(payable, "source_type", None)):
            return Decimal("0.00")
        remaining = Decimal(str(payable.remaining_amount or 0)).quantize(Decimal("0.01"))
        if remaining <= 0:
            return Decimal("0.00")

        prepaid_avail = await self.sum_unused_prepayment_for_purchase_order(
            tenant_id, int(purchase_order_id)
        )
        apply_amount = min(remaining, prepaid_avail).quantize(Decimal("0.01"))
        if apply_amount <= 0:
            return Decimal("0.00")

        return await self.apply_prepayment_to_payable(
            tenant_id,
            payable_id=int(payable_id),
            purchase_order_id=int(purchase_order_id),
            amount=apply_amount,
            operator_id=operator_id,
        )

    async def enrich_purchase_order_prepayment_snapshot(
        self,
        tenant_id: int,
        *,
        purchase_order_id: int,
        order_total_amount: Decimal,
    ) -> tuple[Decimal, Decimal]:
        """返回 (未核销预付余额, 预计待付扣预付)。"""
        from apps.common.optional_pro import finance_orm_ready

        if not finance_orm_ready():
            return Decimal("0.00"), Decimal("0.00")
        unsettled = await self.sum_unused_prepayment_for_purchase_order(
            tenant_id, purchase_order_id
        )
        gross = Decimal(str(order_total_amount or 0)).quantize(Decimal("0.01"))
        estimated_net = max(Decimal("0.00"), (gross - unsettled).quantize(Decimal("0.01")))
        return unsettled, estimated_net
