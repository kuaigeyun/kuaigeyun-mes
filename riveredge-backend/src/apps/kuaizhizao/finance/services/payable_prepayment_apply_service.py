"""
采购订单预付付款单自动核销至应付（对标销售出库后预收冲应收）。
"""

from __future__ import annotations

import logging
from decimal import Decimal
from typing import List, Optional

from apps.kuaizhizao.finance.constants.finance_source_types import is_payable_red_total_source
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.models.document_relation import DocumentRelation
from infra.domain.tenant_context import get_current_tenant_id, set_current_tenant_id

logger = logging.getLogger(__name__)


class PayablePrepaymentApplyService:
    @staticmethod
    def _ensure_tenant_context(tenant_id: int):
        """核销链路 get_user_name 依赖组织上下文；入库确认偶发缺上下文时补齐。"""
        prev = get_current_tenant_id()
        if prev is None:
            set_current_tenant_id(int(tenant_id))
            return True
        return False

    async def _payment_ids_for_purchase_order(
        self, tenant_id: int, purchase_order_id: int
    ) -> List[int]:
        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="purchase_order",
            source_id=int(purchase_order_id),
            target_type="payment",
        ).all()
        return [int(r.target_id) for r in relations if r.target_id]

    async def sum_unused_prepayment_for_purchase_order(
        self,
        tenant_id: int,
        purchase_order_id: Optional[int],
    ) -> Decimal:
        """采购订单关联「已确认」预付付款单的未核销余额。"""
        if not purchase_order_id:
            return Decimal("0")
        payment_ids = await self._payment_ids_for_purchase_order(
            tenant_id, int(purchase_order_id)
        )
        if not payment_ids:
            return Decimal("0")
        payments = await Payment.filter(
            tenant_id=tenant_id,
            id__in=payment_ids,
            settlement_type="prepayment",
            status="Confirmed",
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
        """按 FIFO 将采购订单已确认预付付款单核销到应付单，返回实际核销金额。"""
        apply_total = Decimal(str(amount or 0)).quantize(Decimal("0.01"))
        if apply_total <= 0 or not purchase_order_id:
            return Decimal("0.00")

        from apps.kuaizhizao.finance.services.prepayment_service import PrepaymentService

        payment_ids = await self._payment_ids_for_purchase_order(
            tenant_id, int(purchase_order_id)
        )
        if not payment_ids:
            return Decimal("0.00")

        payments = await Payment.filter(
            tenant_id=tenant_id,
            id__in=payment_ids,
            settlement_type="prepayment",
            status="Confirmed",
            unsettled_amount__gt=0,
            deleted_at__isnull=True,
        ).order_by("id").all()
        remaining = apply_total
        applied = Decimal("0.00")
        prep_svc = PrepaymentService()
        cleared_ctx = self._ensure_tenant_context(tenant_id)
        try:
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
        finally:
            if cleared_ctx:
                set_current_tenant_id(None)
        return applied.quantize(Decimal("0.01"))

    async def list_open_payable_ids_for_purchase_order(
        self,
        tenant_id: int,
        purchase_order_id: int,
    ) -> List[int]:
        """同 PO 下仍有待付余额的应付单（入库立账 + 里程碑），FIFO 按 id。"""
        payable_ids: set[int] = set()

        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

        receipt_ids = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            purchase_order_id=int(purchase_order_id),
            deleted_at__isnull=True,
        ).values_list("id", flat=True)
        if receipt_ids:
            rows = await Payable.filter(
                tenant_id=tenant_id,
                source_id__in=list(receipt_ids),
                remaining_amount__gt=0,
                deleted_at__isnull=True,
            ).order_by("id").all()
            for row in rows:
                if is_payable_red_total_source(getattr(row, "source_type", None)):
                    continue
                payable_ids.add(int(row.id))

        try:
            from apps.kuaizhizao.models.purchase_order_milestone import PurchaseOrderMilestone

            milestones = await PurchaseOrderMilestone.filter(
                tenant_id=tenant_id,
                purchase_order_id=int(purchase_order_id),
                payable_id__isnull=False,
            ).all()
            ms_payable_ids = [int(m.payable_id) for m in milestones if m.payable_id]
            if ms_payable_ids:
                rows = await Payable.filter(
                    tenant_id=tenant_id,
                    id__in=ms_payable_ids,
                    remaining_amount__gt=0,
                    deleted_at__isnull=True,
                ).all()
                for row in rows:
                    if is_payable_red_total_source(getattr(row, "source_type", None)):
                        continue
                    payable_ids.add(int(row.id))
        except Exception:
            logger.debug("list open payables: milestone model unavailable", exc_info=True)

        rel_payables = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="purchase_order",
            source_id=int(purchase_order_id),
            target_type="payable",
        ).all()
        rel_ids = [int(r.target_id) for r in rel_payables if r.target_id]
        if rel_ids:
            rows = await Payable.filter(
                tenant_id=tenant_id,
                id__in=rel_ids,
                remaining_amount__gt=0,
                deleted_at__isnull=True,
            ).all()
            for row in rows:
                if is_payable_red_total_source(getattr(row, "source_type", None)):
                    continue
                payable_ids.add(int(row.id))

        return sorted(payable_ids)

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

        applied = await self.apply_prepayment_to_payable(
            tenant_id,
            payable_id=int(payable_id),
            purchase_order_id=int(purchase_order_id),
            amount=apply_amount,
            operator_id=operator_id,
        )
        if applied > 0:
            logger.info(
                "auto_apply_prepayment_after_payable tenant_id=%s payable_id=%s po_id=%s applied=%s",
                tenant_id,
                payable_id,
                purchase_order_id,
                applied,
            )
        return applied

    async def auto_apply_after_prepayment_confirmed(
        self,
        tenant_id: int,
        *,
        payment_id: int,
        operator_id: int,
    ) -> Decimal:
        """
        预付付款单确认后：若同 PO 已有未付清应付，按 FIFO 冲减。
        覆盖「先立应付、后确认预付」时序。
        """
        from apps.common.optional_pro import finance_orm_ready

        if not finance_orm_ready():
            return Decimal("0.00")

        from infra.services.business_config_service import BusinessConfigService

        enabled = await BusinessConfigService().get_finance_auto_apply_supplier_prepayment_to_payable(
            tenant_id
        )
        if not enabled:
            return Decimal("0.00")

        payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=int(payment_id), deleted_at__isnull=True
        )
        if not payment:
            return Decimal("0.00")
        if str(getattr(payment, "settlement_type", "") or "") != "prepayment":
            return Decimal("0.00")
        if str(getattr(payment, "status", "") or "") != "Confirmed":
            return Decimal("0.00")
        if Decimal(str(payment.unsettled_amount or 0)) <= 0:
            return Decimal("0.00")

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="purchase_order",
            target_type="payment",
            target_id=int(payment_id),
        ).all()
        po_ids = sorted({int(r.source_id) for r in relations if r.source_id})
        if not po_ids:
            return Decimal("0.00")

        total_applied = Decimal("0.00")
        for po_id in po_ids:
            payable_ids = await self.list_open_payable_ids_for_purchase_order(tenant_id, po_id)
            for payable_id in payable_ids:
                unsettled = Decimal(str(
                    (await Payment.get_or_none(tenant_id=tenant_id, id=int(payment_id))).unsettled_amount
                    or 0
                )).quantize(Decimal("0.01"))
                if unsettled <= 0:
                    break
                payable = await Payable.get_or_none(
                    tenant_id=tenant_id, id=int(payable_id), deleted_at__isnull=True
                )
                if not payable:
                    continue
                remaining = Decimal(str(payable.remaining_amount or 0)).quantize(Decimal("0.01"))
                if remaining <= 0:
                    continue
                chunk = min(unsettled, remaining)
                applied = await self.apply_prepayment_to_payable(
                    tenant_id,
                    payable_id=int(payable_id),
                    purchase_order_id=int(po_id),
                    amount=chunk,
                    operator_id=operator_id,
                )
                total_applied += applied
        if total_applied > 0:
            logger.info(
                "auto_apply_prepayment_after_confirm tenant_id=%s payment_id=%s applied=%s",
                tenant_id,
                payment_id,
                total_applied,
            )
        return total_applied.quantize(Decimal("0.01"))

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
