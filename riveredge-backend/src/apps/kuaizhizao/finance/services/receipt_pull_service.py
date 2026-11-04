"""
收款单加载门控：应收单候选列表、预览、已收款/待占用金额汇总。
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence

from tortoise.queryset import Q

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.finance.models.receipt import Receipt
from apps.kuaizhizao.finance.models.receivable import Receivable
from apps.kuaizhizao.models.document_relation import DocumentRelation
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError, ValidationError


class ReceiptPullService(AppBaseService[Receipt]):
    """收款单加载门控服务"""

    _EXCLUDED_RECEIPT_STATUSES = frozenset({"Cancelled"})
    # 仅已确认收款单占用应收可加载额度；草稿未过账不占额度（与 finance_voucher_posting 一致）
    _RESERVED_RECEIPT_STATUSES = frozenset({"Confirmed"})

    _RECEIVABLE_ELIGIBLE_REVIEW = frozenset({"已审核"})

    def _derive_pull_capability(
        self,
        *,
        source_allowed: bool,
        preview_items: List[Dict[str, Any]],
        not_allowed_reason: str,
        no_lines_reason: str,
        already_pulled_reason: str,
        source_type: Optional[str] = None,
    ) -> tuple[bool, Optional[str]]:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable

        if is_sales_return_offset_receivable(source_type):
            return False, "receipt.pull_from_receivable.sales_return_offset"
        if not source_allowed:
            return False, not_allowed_reason
        if not preview_items:
            return False, no_lines_reason
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, already_pulled_reason
        return True, None

    async def _sum_reserved_unsettled_by_receivable(
        self,
        tenant_id: int,
        receivable_ids: List[int],
        code_by_id: Dict[int, str],
    ) -> Dict[int, Decimal]:
        result: Dict[int, Decimal] = {rid: Decimal("0") for rid in receivable_ids}
        if not receivable_ids:
            return result

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receivable",
            source_id__in=receivable_ids,
            target_type="receipt",
        ).all()
        receipt_by_receivable: Dict[int, List[int]] = {}
        for rel in relations:
            if rel.source_id and rel.target_id:
                receipt_by_receivable.setdefault(int(rel.source_id), []).append(int(rel.target_id))

        all_receipt_ids = {rid for ids in receipt_by_receivable.values() for rid in ids}
        receipt_map: Dict[int, Receipt] = {}
        if all_receipt_ids:
            rows = await Receipt.filter(
                tenant_id=tenant_id,
                id__in=list(all_receipt_ids),
                deleted_at__isnull=True,
                status__in=list(self._RESERVED_RECEIPT_STATUSES),
            ).all()
            receipt_map = {int(r.id): r for r in rows}

        for receivable_id, receipt_ids in receipt_by_receivable.items():
            reserved = Decimal("0")
            for receipt_id in receipt_ids:
                receipt = receipt_map.get(receipt_id)
                if receipt:
                    reserved += Decimal(str(receipt.unsettled_amount or 0))
            result[receivable_id] = reserved

        # 占用金额仅认 DocumentRelation；不再全表扫 notes（列表路径性能陷阱）。
        _ = code_by_id
        return result

    def _build_preview_item(
        self,
        *,
        receivable: Any,
        reserved_unsettled: Decimal,
    ) -> Dict[str, Any]:
        rid = int(receivable.id)
        code = str(receivable.receivable_code or rid)
        total = Decimal(str(receivable.total_amount or 0))
        received = Decimal(str(receivable.received_amount or 0))
        remaining = Decimal(str(receivable.remaining_amount or 0))
        max_push = max(Decimal("0"), remaining - reserved_unsettled)
        return {
            "item_id": rid,
            "source_code": code,
            "customer_name": str(getattr(receivable, "customer_name", "") or ""),
            "quantity": float(total),
            "pushed_quantity": float(received),
            "max_push_quantity": float(max_push),
        }

    async def _build_preview_items_for_receivable(
        self,
        tenant_id: int,
        receivable: Any,
        *,
        reserved_unsettled: Optional[Decimal] = None,
    ) -> List[Dict[str, Any]]:
        total = Decimal(str(receivable.total_amount or 0))
        if total <= 0:
            return []
        rid = int(receivable.id)
        if reserved_unsettled is None:
            code = str(receivable.receivable_code or rid)
            reserved_map = await self._sum_reserved_unsettled_by_receivable(
                tenant_id, [rid], {rid: code}
            )
            reserved_unsettled = reserved_map.get(rid, Decimal("0"))
        return [
            self._build_preview_item(
                receivable=receivable,
                reserved_unsettled=reserved_unsettled,
            )
        ]

    def _receivable_source_allowed(self, receivable: Any) -> bool:
        from apps.kuaizhizao.finance.constants.finance_source_types import is_sales_return_offset_receivable

        source_type = (
            receivable.get("source_type")
            if isinstance(receivable, dict)
            else getattr(receivable, "source_type", None)
        )
        if is_sales_return_offset_receivable(source_type):
            return False
        status = str(
            (receivable.get("status") if isinstance(receivable, dict) else getattr(receivable, "status", ""))
            or ""
        ).strip()
        review = str(
            (receivable.get("review_status") if isinstance(receivable, dict) else getattr(receivable, "review_status", ""))
            or ""
        ).strip()
        remaining = Decimal(
            str(
                (receivable.get("remaining_amount") if isinstance(receivable, dict) else getattr(receivable, "remaining_amount", 0))
                or 0
            )
        )
        total = Decimal(
            str(
                (receivable.get("total_amount") if isinstance(receivable, dict) else getattr(receivable, "total_amount", 0))
                or 0
            )
        )
        if status in ("已结清", "已冲减") or remaining <= 0 or total <= 0:
            return False
        return review in self._RECEIVABLE_ELIGIBLE_REVIEW

    async def preview_pull_from_receivable(
        self,
        tenant_id: int,
        receivable_id: int,
        *,
        operator_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
            ReturnOpenBalanceOffsetService,
        )

        await ReturnOpenBalanceOffsetService().ensure_offsets_for_receivable(
            tenant_id,
            receivable_id,
            operator_id=int(operator_id or 0) or 0,
        )

        receivable = await Receivable.get_or_none(
            tenant_id=tenant_id, id=receivable_id, deleted_at__isnull=True
        )
        if not receivable:
            raise NotFoundError(f"应收单不存在: {receivable_id}")

        source_allowed = self._receivable_source_allowed(receivable)
        preview_items = await self._build_preview_items_for_receivable(tenant_id, receivable)
        allowed, reason = self._derive_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
            not_allowed_reason="receipt.pull_from_receivable.not_allowed",
            no_lines_reason="receipt.pull_from_receivable.no_lines",
            already_pulled_reason="receipt.pull_from_receivable.already_pulled",
            source_type=str(getattr(receivable, "source_type", "") or ""),
        )
        code = str(receivable.receivable_code or receivable_id)
        pushable = float(preview_items[0]["max_push_quantity"]) if preview_items else 0.0
        return {
            "target_type": "receipt",
            "source_type": "receivable",
            "source_id": receivable_id,
            "source_code": code,
            "summary": (
                f"将从应收单 {code} 创建收款单（可收款 ¥{pushable:,.2f}）"
                if preview_items and allowed
                else f"应收单 {code} 当前不可加载收款单"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "收款金额不可超过可收款金额；作废未核销收款单后，可收款金额自动回退。",
            "customer_id": receivable.customer_id,
            "customer_name": receivable.customer_name,
            "receivable_id": receivable.id,
            "receivable_code": code,
            "max_push_total": pushable,
        }

    @staticmethod
    def _normalize_source_ids(source_ids: Sequence[int]) -> List[int]:
        ordered: List[int] = []
        seen: set[int] = set()
        for raw in source_ids:
            sid = int(raw)
            if sid <= 0 or sid in seen:
                continue
            seen.add(sid)
            ordered.append(sid)
        if not ordered:
            raise BusinessLogicError("请至少选择一张源单")
        return ordered

    async def preview_pull_from_receivables(
        self,
        tenant_id: int,
        receivable_ids: Sequence[int],
        *,
        operator_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        ids = self._normalize_source_ids(receivable_ids)
        if len(ids) == 1:
            return await self.preview_pull_from_receivable(
                tenant_id, ids[0], operator_id=operator_id
            )

        merged_items: List[Dict[str, Any]] = []
        blocking_reasons: List[str] = []
        customer_id: Optional[int] = None
        customer_name: Optional[str] = None
        codes: List[str] = []

        for rid in ids:
            fragment = await self.preview_pull_from_receivable(
                tenant_id, rid, operator_id=operator_id
            )
            frag_customer = int(fragment.get("customer_id") or 0)
            if customer_id is None:
                customer_id = frag_customer
                customer_name = str(fragment.get("customer_name") or "")
            elif frag_customer != int(customer_id or 0):
                raise BusinessLogicError("多笔一起加载须为同一客户")

            codes.append(str(fragment.get("source_code") or rid))
            if fragment.get("has_blocking_issues"):
                reason = str(fragment.get("blocking_reason") or "")
                if reason:
                    blocking_reasons.append(reason)
            merged_items.extend(fragment.get("items") or [])

        max_push_total = sum(
            Decimal(str(item.get("max_push_quantity") or 0)) for item in merged_items
        )
        allowed = not blocking_reasons and max_push_total > 0
        joined_codes = "、".join(codes)
        return {
            "target_type": "receipt",
            "source_type": "receivable",
            "source_id": ids[0],
            "source_ids": ids,
            "source_code": joined_codes,
            "summary": (
                f"将从 {len(ids)} 张应收单创建收款单（可收款合计 ¥{float(max_push_total):,.2f}）"
                if allowed
                else "所选应收单当前不可一起加载收款单"
            ),
            "items": merged_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": blocking_reasons[0] if blocking_reasons else None,
            "tip": "收款金额不可超过可收款合计；作废未核销收款单后，可收款金额自动回退。",
            "customer_id": customer_id,
            "customer_name": customer_name,
            "receivable_id": ids[0],
            "receivable_code": codes[0] if codes else None,
            "max_push_total": float(max_push_total),
        }

    async def list_receivable_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
    ) -> Dict[str, Any]:
        query = Receivable.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            remaining_amount__gt=0,
        ).exclude(status="已结清").exclude(status="已冲减").exclude(source_type="销售退货")
        kw = str(keyword or "").strip()
        if kw:
            query = query.filter(
                Q(receivable_code__icontains=kw) | Q(customer_name__icontains=kw)
            )
        total = await query.count()
        receivables = await query.offset(skip).limit(limit).order_by("-created_at")
        receivable_ids = [int(r.id) for r in receivables]
        if not receivable_ids:
            return {"data": [], "total": total, "success": True}

        code_by_id = {int(r.id): str(r.receivable_code or r.id) for r in receivables}
        reserved_map = await self._sum_reserved_unsettled_by_receivable(
            tenant_id, receivable_ids, code_by_id
        )

        rows: List[Dict[str, Any]] = []
        for receivable in receivables:
            rid = int(receivable.id)
            preview_items = await self._build_preview_items_for_receivable(
                tenant_id,
                receivable,
                reserved_unsettled=reserved_map.get(rid, Decimal("0")),
            )
            allowed, reason = self._derive_pull_capability(
                source_allowed=self._receivable_source_allowed(receivable),
                preview_items=preview_items,
                not_allowed_reason="receipt.pull_from_receivable.not_allowed",
                no_lines_reason="receipt.pull_from_receivable.no_lines",
                already_pulled_reason="receipt.pull_from_receivable.already_pulled",
                source_type=str(getattr(receivable, "source_type", "") or ""),
            )
            code = str(receivable.receivable_code or rid)
            name = str(getattr(receivable, "customer_name", "") or "").strip()
            label = f"{code} - {name}" if name else code
            rows.append(
                {
                    "id": rid,
                    "code": label,
                    "receivable_code": code,
                    "customer_id": receivable.customer_id,
                    "customer_name": receivable.customer_name,
                    "source_status": receivable.status,
                    "review_status": receivable.review_status,
                    "source_date": str(getattr(receivable, "due_date", "") or ""),
                    "amount": float(receivable.total_amount or 0),
                    "remaining_amount": float(receivable.remaining_amount or 0),
                    "capabilities": {
                        "pull_receipt": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def assert_pull_create_allowed(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_id: int,
        total_amount: Decimal,
        pull_source_ids: Optional[Sequence[int]] = None,
        operator_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        if source_type != "receivable":
            raise BusinessLogicError(f"不支持的加载源单类型: {source_type}")
        ids = self._normalize_source_ids(pull_source_ids or [source_id])
        preview = (
            await self.preview_pull_from_receivables(
                tenant_id, ids, operator_id=operator_id
            )
            if len(ids) > 1
            else await self.preview_pull_from_receivable(
                tenant_id, ids[0], operator_id=operator_id
            )
        )
        if preview.get("has_blocking_issues"):
            reason = preview.get("blocking_reason") or "当前不可加载收款单"
            raise BusinessLogicError(reason)
        items = preview.get("items") or []
        if not items:
            raise BusinessLogicError("无可收款金额")
        max_push = Decimal(str(preview.get("max_push_total") or 0))
        if max_push <= 0:
            max_push = sum(
                Decimal(str(item.get("max_push_quantity") or 0)) for item in items
            )
        if total_amount > max_push:
            raise BusinessLogicError(f"收款金额 {total_amount} 超过可收款金额 {max_push}")
        return preview

    async def create_pull_relation(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_id: int,
        source_code: str,
        receipt_id: int,
        receipt_code: str,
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
                target_type="receipt",
                target_id=receipt_id,
                target_code=receipt_code,
                target_name=None,
                relation_type="source",
                relation_mode="pull",
                relation_desc="加载创建收款单",
            ),
            created_by=created_by,
        )

    async def settle_pull_created_receipt(
        self,
        tenant_id: int,
        *,
        receivable_id: int,
        receipt_id: int,
        amount: Decimal,
        operator_id: int,
    ) -> None:
        """从应收单加载创建收款单后，立即核销至源应收（与 record_receipt 一致）。"""
        from apps.kuaizhizao.finance.services.finance_service import AccountSettlementService

        settlement_service = AccountSettlementService()
        await settlement_service.settle_receivable(
            tenant_id=tenant_id,
            receivable_id=receivable_id,
            receipt_id=receipt_id,
            amount=Decimal(amount),
            operator_id=operator_id,
        )

    async def align_draft_receipts_to_receivable_remaining(
        self,
        tenant_id: int,
        receivable_id: int,
    ) -> None:
        """应收剩余变化后，把仍挂在该应收上的草稿货款收款单总额/待核销下调到不超过剩余。

        已确认收款单不改。预收、退款单不参与占额。占额顺序与付款草稿相同。
        """
        receivable = await Receivable.get_or_none(
            tenant_id=tenant_id, id=int(receivable_id), deleted_at__isnull=True
        )
        if not receivable:
            return
        # DocumentRelation 无 soft-delete 字段，禁止 deleted_at__isnull
        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receivable",
            source_id=int(receivable_id),
            target_type="receipt",
        ).all()
        receipt_ids = [int(rel.target_id) for rel in relations if rel.target_id]
        if not receipt_ids:
            return
        drafts = await Receipt.filter(
            tenant_id=tenant_id,
            id__in=receipt_ids,
            status="Draft",
            deleted_at__isnull=True,
        ).order_by("id").all()
        claims: List[tuple[int, Decimal]] = []
        for draft in drafts:
            kind = str(getattr(draft, "settlement_type", "normal") or "normal")
            if kind in ("prepayment", "refund"):
                continue
            claims.append((int(draft.id), Decimal(str(draft.unsettled_amount or 0))))
        from apps.kuaizhizao.finance.services.payment_pull_service import PaymentPullService

        updates = PaymentPullService.allocate_draft_claims_to_remaining(
            Decimal(str(receivable.remaining_amount or 0)),
            claims,
        )
        for receipt_id, allowed in updates:
            await Receipt.filter(tenant_id=tenant_id, id=receipt_id, status="Draft").update(
                total_amount=allowed,
                settled_amount=Decimal("0.00"),
                unsettled_amount=allowed,
            )

    async def prepare_linked_draft_before_confirm(
        self,
        tenant_id: int,
        receipt_id: int,
    ) -> Receipt:
        """确认前按应收剩余回写来源草稿，使银行入账与随后核销使用同一金额。"""
        receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
        )
        if not receipt or receipt.status != "Draft":
            if not receipt:
                raise NotFoundError(f"收款单不存在: {receipt_id}")
            return receipt
        if str(getattr(receipt, "settlement_type", "normal") or "normal") in ("prepayment", "refund"):
            return receipt
        rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receivable",
            target_type="receipt",
            target_id=receipt_id,
        ).first()
        if not rel or not rel.source_id:
            return receipt
        await self.align_draft_receipts_to_receivable_remaining(tenant_id, int(rel.source_id))
        receipt = await Receipt.get_or_none(
            tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
        )
        if not receipt:
            raise NotFoundError(f"收款单不存在: {receipt_id}")
        unsettled = Decimal(str(receipt.unsettled_amount or 0))
        if unsettled <= 0:
            raise ValidationError("应收已由其他收款核销，本单已无待收金额")
        return receipt

    @staticmethod
    def normal_receipt_requires_settlement_source_before_confirm(receipt: Receipt) -> bool:
        kind = str(getattr(receipt, "settlement_type", "normal") or "normal")
        if kind in ("prepayment", "refund"):
            return False
        unsettled = Decimal(str(getattr(receipt, "unsettled_amount", 0) or 0))
        settled = Decimal(str(getattr(receipt, "settled_amount", 0) or 0))
        if unsettled <= 0 and settled > 0:
            return False
        return True

    async def assert_normal_receipt_has_settlement_source(
        self,
        tenant_id: int,
        receipt_id: int,
        *,
        receipt: Optional[Receipt] = None,
    ) -> None:
        row = receipt
        if row is None:
            row = await Receipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
        if not row:
            raise NotFoundError(f"收款单不存在: {receipt_id}")
        if not self.normal_receipt_requires_settlement_source_before_confirm(row):
            return

        has_rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receivable",
            target_type="receipt",
            target_id=receipt_id,
        ).exists()
        if has_rel:
            return

        raise ValidationError(
            "货款收款单须从应收单加载创建并关联应收后再确认"
        )

    async def assert_normal_receipt_fully_settled_after_confirm(
        self,
        tenant_id: int,
        receipt_id: int,
        *,
        receipt: Optional[Receipt] = None,
    ) -> None:
        row = receipt
        if row is None:
            row = await Receipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
        if not row:
            raise NotFoundError(f"收款单不存在: {receipt_id}")
        if not self.normal_receipt_requires_settlement_source_before_confirm(row):
            return
        unsettled = Decimal(str(getattr(row, "unsettled_amount", 0) or 0))
        if unsettled > 0:
            raise ValidationError(
                "确认后仍有待核销金额，请检查收款单是否已从应收加载且金额与应收剩余一致"
            )

    async def repair_confirmed_receipt_settlement(
        self,
        tenant_id: int,
        *,
        receipt_id: int,
        operator_id: int,
    ) -> None:
        payment = await Receipt.get_or_none(
            tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
        )
        if not payment:
            raise NotFoundError(f"收款单不存在: {receipt_id}")
        if str(getattr(payment, "status", "") or "") != "Confirmed":
            raise ValidationError("仅已确认且有待核销的收款单可执行补核销")
        unsettled = Decimal(str(getattr(payment, "unsettled_amount", 0) or 0))
        if unsettled <= 0:
            raise ValidationError("该收款单已无待核销金额")
        await self.assert_normal_receipt_has_settlement_source(
            tenant_id, receipt_id, receipt=payment
        )
        settled = await self.settle_draft_receipt_if_linked(
            tenant_id=tenant_id,
            receipt_id=receipt_id,
            operator_id=operator_id,
        )
        if not settled:
            raise ValidationError("未能按已关联应收完成核销，请检查应收剩余")
        payment = await Receipt.get_or_none(
            tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
        )
        if payment:
            await self.assert_normal_receipt_fully_settled_after_confirm(
                tenant_id, receipt_id, receipt=payment
            )

    async def settle_draft_receipt_if_linked(
        self,
        tenant_id: int,
        *,
        receipt_id: int,
        operator_id: int,
    ) -> bool:
        """确认草稿收款单时：若由应收单加载创建且尚未核销，补做核销。预收款不自动核销。

        确认前先按应收剩余回写本单及同应收上更晚的草稿，避免先开满额草稿、后核销预收时按旧总额审核失败。
        """
        rel = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receivable",
            target_type="receipt",
            target_id=receipt_id,
        ).first()
        if not rel or not rel.source_id:
            return False

        receipt = await Receipt.get_or_none(tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True)
        if not receipt:
            return False
        if str(getattr(receipt, "settlement_type", "normal") or "normal") == "prepayment":
            # 预收款保留未核销余额，供预收预付余额与「预收转核销」使用，不因来源应收单自动核销。
            return False
        await self.align_draft_receipts_to_receivable_remaining(
            tenant_id, int(rel.source_id)
        )
        receipt = await Receipt.get_or_none(tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True)
        if not receipt:
            return False
        unsettled = Decimal(str(receipt.unsettled_amount or 0))
        if unsettled <= 0:
            raise ValidationError("应收已由其他收款核销，本单已无待收金额")

        await self.settle_pull_created_receipt(
            tenant_id=tenant_id,
            receivable_id=int(rel.source_id),
            receipt_id=receipt_id,
            amount=unsettled,
            operator_id=operator_id,
        )
        return True
