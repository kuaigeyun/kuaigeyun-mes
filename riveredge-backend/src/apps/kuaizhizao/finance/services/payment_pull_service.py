"""
付款单加载门控：应付单候选列表、预览、已付款/待占用金额汇总。
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional

from tortoise.queryset import Q

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.models.document_relation import DocumentRelation
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError


class PaymentPullService(AppBaseService[Payment]):
    """付款单加载门控服务"""

    _EXCLUDED_PAYMENT_STATUSES = frozenset({"Cancelled"})
    # 仅已确认付款单占用应付可加载额度；草稿未过账不占额度
    _RESERVED_PAYMENT_STATUSES = frozenset({"Confirmed"})

    _PAYABLE_ELIGIBLE_REVIEW = frozenset({"已审核"})

    def _derive_pull_capability(
        self,
        *,
        source_allowed: bool,
        preview_items: List[Dict[str, Any]],
        not_allowed_reason: str,
        no_lines_reason: str,
        already_pulled_reason: str,
    ) -> tuple[bool, Optional[str]]:
        if not source_allowed:
            return False, not_allowed_reason
        if not preview_items:
            return False, no_lines_reason
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, already_pulled_reason
        return True, None

    async def _sum_reserved_unsettled_by_payable(
        self,
        tenant_id: int,
        payable_ids: List[int],
        code_by_id: Dict[int, str],
    ) -> Dict[int, Decimal]:
        result: Dict[int, Decimal] = {pid: Decimal("0") for pid in payable_ids}
        if not payable_ids:
            return result

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payable",
            source_id__in=payable_ids,
            target_type="payment",
        ).all()
        payment_by_payable: Dict[int, List[int]] = {}
        for rel in relations:
            if rel.source_id and rel.target_id:
                payment_by_payable.setdefault(int(rel.source_id), []).append(int(rel.target_id))

        all_payment_ids = {pid for ids in payment_by_payable.values() for pid in ids}
        payment_map: Dict[int, Payment] = {}
        if all_payment_ids:
            rows = await Payment.filter(
                tenant_id=tenant_id,
                id__in=list(all_payment_ids),
                deleted_at__isnull=True,
                status__in=list(self._RESERVED_PAYMENT_STATUSES),
            ).all()
            payment_map = {int(p.id): p for p in rows}

        for payable_id, payment_ids in payment_by_payable.items():
            reserved = Decimal("0")
            for payment_id in payment_ids:
                payment = payment_map.get(payment_id)
                if payment:
                    reserved += Decimal(str(payment.unsettled_amount or 0))
            result[payable_id] = reserved

        # 占用金额仅认 DocumentRelation；不再全表扫 notes（列表路径性能陷阱）。
        _ = code_by_id
        return result

    def _build_preview_item(
        self,
        *,
        payable: Any,
        reserved_unsettled: Decimal,
    ) -> Dict[str, Any]:
        pid = int(payable.id)
        code = str(payable.payable_code or pid)
        total = Decimal(str(payable.total_amount or 0))
        paid = Decimal(str(payable.paid_amount or 0))
        remaining = Decimal(str(payable.remaining_amount or 0))
        max_push = max(Decimal("0"), remaining - reserved_unsettled)
        return {
            "item_id": pid,
            "source_code": code,
            "supplier_name": str(getattr(payable, "supplier_name", "") or ""),
            "quantity": float(total),
            "pushed_quantity": float(paid),
            "max_push_quantity": float(max_push),
        }

    async def _build_preview_items_for_payable(
        self,
        tenant_id: int,
        payable: Any,
        *,
        reserved_unsettled: Optional[Decimal] = None,
    ) -> List[Dict[str, Any]]:
        total = Decimal(str(payable.total_amount or 0))
        if total <= 0:
            return []
        pid = int(payable.id)
        if reserved_unsettled is None:
            code = str(payable.payable_code or pid)
            reserved_map = await self._sum_reserved_unsettled_by_payable(
                tenant_id, [pid], {pid: code}
            )
            reserved_unsettled = reserved_map.get(pid, Decimal("0"))
        return [
            self._build_preview_item(
                payable=payable,
                reserved_unsettled=reserved_unsettled,
            )
        ]

    def _payable_source_allowed(self, payable: Any) -> bool:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_purchase_return_offset_payable

        source_type = (
            payable.get("source_type")
            if isinstance(payable, dict)
            else getattr(payable, "source_type", None)
        )
        if is_purchase_return_offset_payable(source_type):
            return False
        status = str(getattr(payable, "status", "") or "").strip()
        review = str(getattr(payable, "review_status", "") or "").strip()
        remaining = Decimal(str(payable.remaining_amount or 0))
        total = Decimal(str(payable.total_amount or 0))
        if status in ("已结清", "已冲减") or remaining <= 0 or total <= 0:
            return False
        return review in self._PAYABLE_ELIGIBLE_REVIEW

    async def preview_pull_from_payable(
        self,
        tenant_id: int,
        payable_id: int,
        *,
        operator_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
            ReturnOpenBalanceOffsetService,
        )

        await ReturnOpenBalanceOffsetService().ensure_offsets_for_payable(
            tenant_id,
            payable_id,
            operator_id=int(operator_id or 0) or 0,
        )

        payable = await Payable.get_or_none(
            tenant_id=tenant_id, id=payable_id, deleted_at__isnull=True
        )
        if not payable:
            raise NotFoundError(f"应付单不存在: {payable_id}")

        source_allowed = self._payable_source_allowed(payable)
        preview_items = await self._build_preview_items_for_payable(tenant_id, payable)
        allowed, reason = self._derive_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
            not_allowed_reason="payment.pull_from_payable.not_allowed",
            no_lines_reason="payment.pull_from_payable.no_lines",
            already_pulled_reason="payment.pull_from_payable.already_pulled",
        )
        code = str(payable.payable_code or payable_id)
        pushable = float(preview_items[0]["max_push_quantity"]) if preview_items else 0.0
        return {
            "target_type": "payment",
            "source_type": "payable",
            "source_id": payable_id,
            "source_code": code,
            "summary": (
                f"将从应付单 {code} 创建付款单（可付款 ¥{pushable:,.2f}）"
                if preview_items and allowed
                else f"应付单 {code} 当前不可加载付款单"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "付款金额不可超过可付款金额；作废未核销付款单后，可付款金额自动回退。",
            "supplier_id": payable.supplier_id,
            "supplier_name": payable.supplier_name,
            "payable_id": payable.id,
            "payable_code": code,
        }

    async def list_payable_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
    ) -> Dict[str, Any]:
        query = Payable.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            remaining_amount__gt=0,
        ).exclude(status="已结清").exclude(status="已冲减").exclude(source_type="采购退货")
        kw = str(keyword or "").strip()
        if kw:
            query = query.filter(
                Q(payable_code__icontains=kw) | Q(supplier_name__icontains=kw)
            )
        total = await query.count()
        payables = await query.offset(skip).limit(limit).order_by("-created_at")
        payable_ids = [int(p.id) for p in payables]
        if not payable_ids:
            return {"data": [], "total": total, "success": True}

        code_by_id = {int(p.id): str(p.payable_code or p.id) for p in payables}
        reserved_map = await self._sum_reserved_unsettled_by_payable(
            tenant_id, payable_ids, code_by_id
        )

        rows: List[Dict[str, Any]] = []
        for payable in payables:
            pid = int(payable.id)
            preview_items = await self._build_preview_items_for_payable(
                tenant_id,
                payable,
                reserved_unsettled=reserved_map.get(pid, Decimal("0")),
            )
            allowed, reason = self._derive_pull_capability(
                source_allowed=self._payable_source_allowed(payable),
                preview_items=preview_items,
                not_allowed_reason="payment.pull_from_payable.not_allowed",
                no_lines_reason="payment.pull_from_payable.no_lines",
                already_pulled_reason="payment.pull_from_payable.already_pulled",
            )
            code = str(payable.payable_code or pid)
            name = str(getattr(payable, "supplier_name", "") or "").strip()
            label = f"{code} - {name}" if name else code
            rows.append(
                {
                    "id": pid,
                    "code": label,
                    "payable_code": code,
                    "supplier_id": int(payable.supplier_id or 0) or None,
                    "supplier_name": payable.supplier_name,
                    "source_status": payable.status,
                    "review_status": payable.review_status,
                    "source_date": str(getattr(payable, "due_date", "") or ""),
                    "amount": float(payable.total_amount or 0),
                    "remaining_amount": float(payable.remaining_amount or 0),
                    "capabilities": {
                        "pull_payment": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_payment_application_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        supplier_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.services.payment_application_pull_service import (
            PaymentApplicationPullService,
        )

        return await PaymentApplicationPullService().list_for_payment_pull(
            tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            supplier_id=supplier_id,
        )

    async def preview_pull_from_payment_application(
        self,
        tenant_id: int,
        application_id: int,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.services.payment_application_pull_service import (
            PaymentApplicationPullService,
        )

        return await PaymentApplicationPullService().preview_pull_for_payment(
            tenant_id, application_id
        )

    async def assert_pull_create_allowed(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_id: int,
        total_amount: Decimal,
    ) -> Dict[str, Any]:
        normalized = str(source_type or "").strip()
        if normalized == "payment_application":
            preview = await self.preview_pull_from_payment_application(tenant_id, source_id)
            if preview.get("has_blocking_issues"):
                reason = preview.get("blocking_reason") or "当前不可加载付款单"
                raise BusinessLogicError(reason)
            max_push = Decimal(str(preview.get("max_push_total") or 0))
            if max_push <= 0:
                items = preview.get("items") or []
                if items:
                    max_push = Decimal(str(items[0].get("max_push_quantity") or 0))
            if max_push <= 0:
                raise BusinessLogicError("无可付款金额")
            if total_amount > max_push:
                raise BusinessLogicError(f"付款金额 {total_amount} 超过可付款金额 {max_push}")
            return preview
        if normalized != "payable":
            raise BusinessLogicError(f"不支持的加载源单类型: {source_type}")
        preview = await self.preview_pull_from_payable(tenant_id, source_id)
        if preview.get("has_blocking_issues"):
            reason = preview.get("blocking_reason") or "当前不可加载付款单"
            raise BusinessLogicError(reason)
        items = preview.get("items") or []
        if not items:
            raise BusinessLogicError("无可付款金额")
        max_push = Decimal(str(items[0].get("max_push_quantity") or 0))
        if total_amount > max_push:
            raise BusinessLogicError(f"付款金额 {total_amount} 超过可付款金额 {max_push}")
        return preview

    async def create_pull_relation(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_id: int,
        source_code: str,
        payment_id: int,
        payment_code: str,
        created_by: int,
    ) -> None:
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type=source_type,
                source_id=source_id,
                source_code=source_code,
                source_name=None,
                target_type="payment",
                target_id=payment_id,
                target_code=payment_code,
                target_name=None,
                relation_type="source",
                relation_mode="pull",
                relation_desc="加载创建付款单",
            ),
            created_by=created_by,
        )

    async def settle_pull_created_payment(
        self,
        tenant_id: int,
        *,
        payable_id: int,
        payment_id: int,
        amount: Decimal,
        operator_id: int,
    ) -> None:
        """从应付单加载创建付款单后，立即核销至源应付（与 record_payment 一致）。"""
        from apps.kuaizhizao.finance.services.finance_service import AccountSettlementService

        settlement_service = AccountSettlementService()
        await settlement_service.settle_payable(
            tenant_id=tenant_id,
            payable_id=payable_id,
            payment_id=payment_id,
            amount=Decimal(amount),
            operator_id=operator_id,
        )

    @staticmethod
    def allocate_draft_claims_to_remaining(
        remaining: Decimal,
        claims: List[tuple[int, Decimal]],
    ) -> List[tuple[int, Decimal]]:
        """按创建先后把草稿占额压进应付剩余。先创建的草稿优先保留，超出部分从后创建的草稿扣减。

        claims 须已按付款单 id 升序。返回需要改写的 (payment_id, 新待核销)。
        """
        left = Decimal(str(remaining or 0)).quantize(Decimal("0.01"))
        if left < 0:
            left = Decimal("0.00")
        changed: List[tuple[int, Decimal]] = []
        for payment_id, claim in claims:
            amount = Decimal(str(claim or 0)).quantize(Decimal("0.01"))
            if amount < 0:
                amount = Decimal("0.00")
            allowed = min(amount, left) if left > 0 else Decimal("0.00")
            left -= allowed
            if allowed != amount:
                changed.append((int(payment_id), allowed))
        return changed

    async def align_draft_payments_to_payable_remaining(
        self,
        tenant_id: int,
        payable_id: int,
    ) -> None:
        """应付剩余变化后，把仍挂在该应付上的草稿货款付款单总额/待核销下调到不超过剩余。

        已确认付款单不改。预付、退款单不参与占额。
        """
        payable = await Payable.get_or_none(
            tenant_id=tenant_id, id=int(payable_id), deleted_at__isnull=True
        )
        if not payable:
            return
        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payable",
            source_id=int(payable_id),
            target_type="payment",
            deleted_at__isnull=True,
        ).all()
        payment_ids = [int(rel.target_id) for rel in relations if rel.target_id]
        if not payment_ids:
            return
        drafts = await Payment.filter(
            tenant_id=tenant_id,
            id__in=payment_ids,
            status="Draft",
            deleted_at__isnull=True,
        ).order_by("id").all()
        claims: List[tuple[int, Decimal]] = []
        for draft in drafts:
            kind = str(getattr(draft, "settlement_type", "normal") or "normal")
            if kind in ("prepayment", "refund"):
                continue
            claims.append((int(draft.id), Decimal(str(draft.unsettled_amount or 0))))
        updates = self.allocate_draft_claims_to_remaining(
            Decimal(str(payable.remaining_amount or 0)),
            claims,
        )
        for payment_id, allowed in updates:
            await Payment.filter(tenant_id=tenant_id, id=payment_id, status="Draft").update(
                total_amount=allowed,
                settled_amount=Decimal("0.00"),
                unsettled_amount=allowed,
            )

    async def prepare_linked_draft_before_confirm(
        self,
        tenant_id: int,
        payment_id: int,
    ) -> Payment:
        """确认前按应付剩余回写来源草稿，使银行出账与随后核销使用同一金额。"""
        payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
        )
        if not payment or payment.status != "Draft":
            if not payment:
                raise NotFoundError(f"付款单不存在: {payment_id}")
            return payment
        if str(getattr(payment, "settlement_type", "normal") or "normal") in ("prepayment", "refund"):
            return payment
        rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payable",
            target_type="payment",
            target_id=payment_id,
            deleted_at__isnull=True,
        ).first()
        if not rel or not rel.source_id:
            return payment
        await self.align_draft_payments_to_payable_remaining(tenant_id, int(rel.source_id))
        payment = await Payment.get_or_none(
            tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True
        )
        if not payment:
            raise NotFoundError(f"付款单不存在: {payment_id}")
        unsettled = Decimal(str(payment.unsettled_amount or 0))
        if unsettled <= 0:
            raise ValidationError("应付已由其他付款核销，本单已无待付金额")
        return payment

    async def settle_draft_payment_if_linked(
        self,
        tenant_id: int,
        *,
        payment_id: int,
        operator_id: int,
    ) -> bool:
        """确认草稿付款单时：若由应付单加载创建且尚未核销，补做核销。预付款不自动核销。

        确认前先按应付剩余回写本单及同应付上更晚的草稿，避免先开满额草稿、后核销预付时按旧总额审核失败。
        """
        rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="payable",
            target_type="payment",
            target_id=payment_id,
        ).first()
        if not rel or not rel.source_id:
            return False

        payment = await Payment.get_or_none(tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True)
        if not payment:
            return False
        if str(getattr(payment, "settlement_type", "normal") or "normal") == "prepayment":
            # 预付款保留未核销余额，供预收预付余额与「预付转核销」使用，不因来源应付单自动核销。
            return False
        await self.align_draft_payments_to_payable_remaining(
            tenant_id, int(rel.source_id)
        )
        payment = await Payment.get_or_none(tenant_id=tenant_id, id=payment_id, deleted_at__isnull=True)
        if not payment:
            return False
        unsettled = Decimal(str(payment.unsettled_amount or 0))
        if unsettled <= 0:
            raise ValidationError("应付已由其他付款核销，本单已无待付金额")

        await self.settle_pull_created_payment(
            tenant_id=tenant_id,
            payable_id=int(rel.source_id),
            payment_id=payment_id,
            amount=unsettled,
            operator_id=operator_id,
        )
        return True
