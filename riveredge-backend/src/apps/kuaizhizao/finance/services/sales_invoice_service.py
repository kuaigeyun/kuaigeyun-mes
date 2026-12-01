"""
销售发票加载门控：候选列表、预览、已开票金额汇总。
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence

from tortoise.queryset import Q

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.finance.models.invoice import Invoice
from apps.kuaizhizao.finance.models.receivable import Receivable
from apps.kuaizhizao.finance.services.finance_tax import money_exceeds_max, money_to_json_float
from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.constants.price_type import DEFAULT_SALES_PRICE_TYPE, normalize_price_type
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError


async def resolve_sales_invoice_pull_ledger_posting_mode(
    tenant_id: int,
    *,
    partner_statement_ids: Optional[Sequence[int]] = None,
    sales_delivery: Any = None,
    sales_order: Any = None,
    receivable: Any = None,
) -> str:
    """拉单预览立账方式：对账单优先，否则按源单收入确认策略映射。"""
    from apps.kuaizhizao.finance.models.partner_statement import PartnerStatement
    from apps.kuaizhizao.services.document_recognition import (
        ledger_posting_mode_from_revenue_recognition,
        revenue_recognition_from_doc,
    )

    if partner_statement_ids:
        sid = int(partner_statement_ids[0])
        if sid > 0:
            stmt = await PartnerStatement.get_or_none(
                tenant_id=tenant_id, id=sid, deleted_at__isnull=True
            )
            if stmt is not None:
                mode = str(getattr(stmt, "ledger_posting_mode", "") or "").strip()
                return "by_invoice" if mode == "by_invoice" else "immediate"
    if sales_delivery is not None:
        return ledger_posting_mode_from_revenue_recognition(
            revenue_recognition_from_doc(sales_delivery)
        )
    if sales_order is not None:
        return ledger_posting_mode_from_revenue_recognition(
            revenue_recognition_from_doc(sales_order)
        )
    if receivable is not None:
        return "immediate"
    return "immediate"


def _sales_invoice_pull_tax_rate_percent(
    *,
    detail_lines: Optional[Sequence[Dict[str, Any]]] = None,
) -> float:
    """源单税率（%）：优先明细行；0% 有效。"""
    for row in detail_lines or []:
        if row.get("tax_rate") is not None:
            return float(row["tax_rate"])
    return 13.0


class SalesInvoiceService(AppBaseService[Invoice]):
    """销售发票（销项）加载门控服务"""

    _EXCLUDED_INVOICE_STATUSES = frozenset({"已作废", "已红冲"})

    _SO_ELIGIBLE_STATUSES = frozenset(
        {
            "AUDITED",
            "CONFIRMED",
            "IN_PROGRESS",
            "COMPLETED",
            "已审核",
            "已确认",
            "进行中",
            "已完成",
            "部分出库",
            "已出库",
        }
    )

    _SD_ELIGIBLE_STATUSES = frozenset({"已出库", "已完成", "部分出库", "SHIPPED", "COMPLETED"})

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
        from apps.kuaizhizao.finance.constants.finance_source_types import (
            is_partner_statement_sourced_receivable,
            is_sales_return_offset_receivable,
        )

        if is_sales_return_offset_receivable(source_type):
            return False, "sales_invoice.pull_from_receivable.sales_return_offset"
        if is_partner_statement_sourced_receivable(source_type):
            return False, "sales_invoice.pull_from_receivable.partner_statement_source"
        if not source_allowed:
            return False, not_allowed_reason
        if not preview_items:
            return False, no_lines_reason
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, already_pulled_reason
        return True, None

    async def _sum_pushed_totals_by_source(
        self,
        tenant_id: int,
        source_type: str,
        source_ids: List[int],
        code_by_id: Dict[int, str],
    ) -> Dict[int, Decimal]:
        result: Dict[int, Decimal] = {sid: Decimal("0") for sid in source_ids}
        if not source_ids:
            return result

        relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=source_type,
            source_id__in=source_ids,
            target_type="sales_invoice",
        ).all()
        relation_by_invoice: Dict[int, int] = {
            int(r.target_id): int(r.source_id) for r in relations if r.target_id and r.source_id
        }
        invoice_ids = list(relation_by_invoice.keys())

        if invoice_ids:
            invoices = await Invoice.filter(
                tenant_id=tenant_id,
                id__in=invoice_ids,
                category="OUT",
                deleted_at__isnull=True,
            ).exclude(status__in=list(self._EXCLUDED_INVOICE_STATUSES))
            for inv in invoices:
                sid = relation_by_invoice.get(int(inv.id))
                if sid is not None:
                    result[sid] = result.get(sid, Decimal("0")) + Decimal(str(inv.total_amount or 0))

        codes = [c for c in code_by_id.values() if c]
        if codes:
            code_to_id = {str(v).strip(): k for k, v in code_by_id.items() if v}
            orphan_rows = await Invoice.filter(
                tenant_id=tenant_id,
                category="OUT",
                source_document_code__in=codes,
                deleted_at__isnull=True,
            ).exclude(status__in=list(self._EXCLUDED_INVOICE_STATUSES))
            for inv in orphan_rows:
                if int(inv.id) in relation_by_invoice:
                    continue
                sid = code_to_id.get(str(inv.source_document_code or "").strip())
                if sid is not None:
                    result[sid] = result.get(sid, Decimal("0")) + Decimal(str(inv.total_amount or 0))
        return result

    async def _sum_pushed_totals_by_receivable(
        self,
        tenant_id: int,
        receivable_ids: List[int],
        code_by_id: Dict[int, str],
    ) -> Dict[int, Decimal]:
        from collections import defaultdict

        from apps.kuaizhizao.finance.services.invoice_source_allocation import (
            accumulate_attributed,
            attribute_invoice_total_to_sources,
            parse_relation_allocated_amount,
        )

        result: Dict[int, Decimal] = {rid: Decimal("0") for rid in receivable_ids}
        if not receivable_ids:
            return result

        counted_invoice_ids: set[int] = set()
        id_set = set(int(x) for x in receivable_ids)

        # 先按当前页源单找到相关发票，再拉这些发票的全部源单关联（避免分页只见一张时把整票记到该单）
        seed_relations = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type="receivable",
            source_id__in=receivable_ids,
            target_type="sales_invoice",
        ).all()
        invoice_ids = sorted(
            {int(r.target_id) for r in seed_relations if r.target_id}
        )

        by_invoice: Dict[int, List[DocumentRelation]] = defaultdict(list)
        all_source_ids: set[int] = set()
        if invoice_ids:
            full_relations = await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type="receivable",
                target_type="sales_invoice",
                target_id__in=invoice_ids,
            ).all()
            for rel in full_relations:
                if not rel.target_id or not rel.source_id:
                    continue
                by_invoice[int(rel.target_id)].append(rel)
                all_source_ids.add(int(rel.source_id))

        inv_map: Dict[int, Invoice] = {}
        if invoice_ids:
            linked = await Invoice.filter(
                tenant_id=tenant_id,
                id__in=invoice_ids,
                category="OUT",
                deleted_at__isnull=True,
            ).exclude(status__in=list(self._EXCLUDED_INVOICE_STATUSES))
            inv_map = {int(inv.id): inv for inv in linked}

        doc_id_list = sorted(all_source_ids | id_set)
        doc_totals: Dict[int, Decimal] = {
            int(row["id"]): Decimal(str(row.get("total_amount") or 0))
            for row in await Receivable.filter(
                tenant_id=tenant_id, id__in=doc_id_list
            ).values("id", "total_amount")
        } if doc_id_list else {}

        for iid, rels in by_invoice.items():
            inv = inv_map.get(iid)
            if not inv:
                continue
            counted_invoice_ids.add(iid)
            entries = [
                (int(r.source_id), parse_relation_allocated_amount(getattr(r, "notes", None)))
                for r in rels
            ]
            if not entries:
                continue
            attributed = attribute_invoice_total_to_sources(
                Decimal(str(inv.total_amount or 0)),
                entries,
                doc_totals,
            )
            # 只回填当前列表关心的源单
            accumulate_attributed(
                result,
                ((sid, amt) for sid, amt in attributed.items() if sid in id_set),
            )

        direct_rows = await Invoice.filter(
            tenant_id=tenant_id,
            receivable_id__in=receivable_ids,
            category="OUT",
            deleted_at__isnull=True,
        ).exclude(status__in=list(self._EXCLUDED_INVOICE_STATUSES))
        pending_direct = [
            inv for inv in direct_rows if int(inv.id) not in counted_invoice_ids
        ]
        if pending_direct:
            direct_ids = [int(inv.id) for inv in pending_direct]
            extra_rels = await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type="receivable",
                target_type="sales_invoice",
                target_id__in=direct_ids,
            ).all()
            direct_by_invoice: Dict[int, List[DocumentRelation]] = defaultdict(list)
            extra_source_ids: set[int] = set()
            for rel in extra_rels:
                if not rel.target_id or not rel.source_id:
                    continue
                direct_by_invoice[int(rel.target_id)].append(rel)
                extra_source_ids.add(int(rel.source_id))
            extra_doc_totals: Dict[int, Decimal] = {
                int(row["id"]): Decimal(str(row.get("total_amount") or 0))
                for row in await Receivable.filter(
                    tenant_id=tenant_id, id__in=sorted(extra_source_ids)
                ).values("id", "total_amount")
            } if extra_source_ids else {}
            for inv in pending_direct:
                iid = int(inv.id)
                rels = direct_by_invoice.get(iid) or []
                if rels:
                    entries = [
                        (
                            int(r.source_id),
                            parse_relation_allocated_amount(getattr(r, "notes", None)),
                        )
                        for r in rels
                    ]
                    attributed = attribute_invoice_total_to_sources(
                        Decimal(str(inv.total_amount or 0)),
                        entries,
                        extra_doc_totals,
                    )
                    accumulate_attributed(
                        result,
                        ((sid, amt) for sid, amt in attributed.items() if sid in id_set),
                    )
                    counted_invoice_ids.add(iid)
                    continue
                rid = int(inv.receivable_id)
                if rid in result:
                    result[rid] = result.get(rid, Decimal("0")) + Decimal(str(inv.total_amount or 0))
                    counted_invoice_ids.add(iid)

        codes = [c for c in code_by_id.values() if c]
        if codes:
            code_to_id = {str(v).strip(): k for k, v in code_by_id.items() if v}
            orphan_rows = await Invoice.filter(
                tenant_id=tenant_id,
                category="OUT",
                source_document_code__in=codes,
                deleted_at__isnull=True,
            ).exclude(status__in=list(self._EXCLUDED_INVOICE_STATUSES))
            for inv in orphan_rows:
                if int(inv.id) in counted_invoice_ids:
                    continue
                sid = code_to_id.get(str(inv.source_document_code or "").strip())
                if sid is not None:
                    result[sid] = result.get(sid, Decimal("0")) + Decimal(str(inv.total_amount or 0))
        return result

    def _receivable_source_allowed(self, receivable: Any) -> bool:
        from apps.kuaizhizao.finance.constants.finance_source_types import (
            is_partner_statement_sourced_receivable,
            is_sales_return_offset_receivable,
        )

        source_type = (
            receivable.get("source_type")
            if isinstance(receivable, dict)
            else getattr(receivable, "source_type", None)
        )
        if is_sales_return_offset_receivable(source_type):
            return False
        if is_partner_statement_sourced_receivable(source_type):
            return False
        review = str(
            (receivable.get("review_status") if isinstance(receivable, dict) else getattr(receivable, "review_status", ""))
            or ""
        ).strip()
        total_raw = (
            receivable.get("total_amount")
            if isinstance(receivable, dict)
            else getattr(receivable, "total_amount", 0)
        )
        total = Decimal(str(total_raw or 0))
        return review in self._RECEIVABLE_ELIGIBLE_REVIEW and total > 0

    def _build_preview_item(
        self,
        *,
        source_id: int,
        source_code: str,
        customer_name: str,
        quantity: Decimal,
        pushed: Decimal,
        quantity_offset: Decimal = Decimal("0"),
    ) -> Dict[str, Any]:
        qty = money_to_json_float(quantity)
        pushed_f = money_to_json_float(pushed)
        offset = max(Decimal("0"), quantity_offset)
        max_push = money_to_json_float(max(Decimal("0"), quantity - pushed - offset))
        payload: Dict[str, Any] = {
            "item_id": int(source_id),
            "source_code": source_code,
            "customer_name": customer_name,
            "quantity": qty,
            "pushed_quantity": pushed_f,
            "max_push_quantity": max_push,
        }
        if offset > Decimal("0"):
            payload["goods_offset"] = money_to_json_float(offset)
        return payload

    async def batch_sales_order_invoice_remainder(
        self,
        tenant_id: int,
        orders: List[Any],
    ) -> Dict[int, Decimal]:
        """批量计算销售订单剩余可开票金额（价税合计口径，与下推门控一致）。"""
        if not orders:
            return {}
        order_ids = [int(o.id) for o in orders if getattr(o, "id", None)]
        if not order_ids:
            return {}
        code_by_id = {
            int(o.id): str(getattr(o, "order_code", None) or o.id) for o in orders if getattr(o, "id", None)
        }
        pushed_map = await self._sum_pushed_totals_by_source(
            tenant_id, "sales_order", order_ids, code_by_id
        )
        remainders: Dict[int, Decimal] = {}
        for order in orders:
            oid = getattr(order, "id", None)
            if oid is None:
                continue
            oid_int = int(oid)
            total = Decimal(str(getattr(order, "total_amount", 0) or 0))
            if total <= 0:
                remainders[oid_int] = Decimal("0")
                continue
            pushed = pushed_map.get(oid_int, Decimal("0"))
            preview_items = await self._build_preview_items_for_sales_order(
                tenant_id, order, pushed=pushed
            )
            if not preview_items:
                remainders[oid_int] = Decimal("0")
            else:
                remainders[oid_int] = Decimal(str(preview_items[0].get("max_push_quantity") or 0))
        return remainders

    async def resolve_sales_order_invoice_remainder(
        self,
        tenant_id: int,
        order: Any,
    ) -> Decimal:
        remainders = await self.batch_sales_order_invoice_remainder(tenant_id, [order])
        return remainders.get(int(order.id), Decimal("0"))

    async def _build_preview_items_for_sales_order(
        self,
        tenant_id: int,
        order: Any,
        *,
        pushed: Optional[Decimal] = None,
    ) -> List[Dict[str, Any]]:
        oid = int(order.id)
        code = str(order.order_code or oid)
        total = Decimal(str(order.total_amount or 0))
        if total <= 0:
            return []
        if pushed is None:
            pushed_map = await self._sum_pushed_totals_by_source(
                tenant_id, "sales_order", [oid], {oid: code}
            )
            pushed = pushed_map.get(oid, Decimal("0"))
        return [
            self._build_preview_item(
                source_id=oid,
                source_code=code,
                customer_name=str(getattr(order, "customer_name", "") or ""),
                quantity=total,
                pushed=pushed,
            )
        ]

    async def _build_preview_items_for_sales_delivery(
        self,
        tenant_id: int,
        delivery: Any,
        *,
        pushed: Optional[Decimal] = None,
    ) -> List[Dict[str, Any]]:
        did = int(delivery.id)
        code = str(delivery.delivery_code or did)
        total = Decimal(str(delivery.total_amount or 0))
        if total <= 0:
            return []
        if pushed is None:
            pushed_map = await self._sum_pushed_totals_by_source(
                tenant_id, "sales_delivery", [did], {did: code}
            )
            pushed = pushed_map.get(did, Decimal("0"))
        return [
            self._build_preview_item(
                source_id=did,
                source_code=code,
                customer_name=str(getattr(delivery, "customer_name", "") or ""),
                quantity=total,
                pushed=pushed,
            )
        ]

    async def _build_preview_items_for_receivable(
        self,
        tenant_id: int,
        receivable: Any,
        *,
        pushed: Optional[Decimal] = None,
        goods_offset: Optional[Decimal] = None,
    ) -> List[Dict[str, Any]]:
        rid = int(receivable["id"] if isinstance(receivable, dict) else receivable.id)
        code = str(
            (receivable.get("receivable_code") if isinstance(receivable, dict) else getattr(receivable, "receivable_code", None))
            or rid
        )
        total_raw = (
            receivable.get("total_amount")
            if isinstance(receivable, dict)
            else getattr(receivable, "total_amount", 0)
        )
        total = Decimal(str(total_raw or 0))
        if total <= 0:
            return []
        if pushed is None:
            pushed_map = await self._sum_pushed_totals_by_receivable(
                tenant_id, [rid], {rid: code}
            )
            pushed = pushed_map.get(rid, Decimal("0"))
        if goods_offset is None:
            from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                sum_goods_offset_for_receivable,
            )

            goods_offset = await sum_goods_offset_for_receivable(tenant_id, rid)
        customer_name = str(
            (receivable.get("customer_name") if isinstance(receivable, dict) else getattr(receivable, "customer_name", ""))
            or ""
        )
        return [
            self._build_preview_item(
                source_id=rid,
                source_code=code,
                customer_name=customer_name,
                quantity=total,
                pushed=pushed,
                quantity_offset=goods_offset,
            )
        ]

    async def preview_pull_from_sales_order(
        self,
        tenant_id: int,
        order_id: int,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.sales_order import SalesOrder

        order = await SalesOrder.get_or_none(
            tenant_id=tenant_id, id=order_id, deleted_at__isnull=True
        )
        if not order:
            raise NotFoundError(f"销售订单不存在: {order_id}")

        status = str(getattr(order, "status", "") or "").strip()
        source_allowed = status in self._SO_ELIGIBLE_STATUSES and Decimal(str(order.total_amount or 0)) > 0
        preview_items = await self._build_preview_items_for_sales_order(tenant_id, order)
        allowed, reason = self._derive_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
            not_allowed_reason="sales_invoice.pull_from_sales_order.not_allowed",
            no_lines_reason="sales_invoice.pull_from_sales_order.no_lines",
            already_pulled_reason="sales_invoice.pull_from_sales_order.already_pulled",
        )
        code = str(order.order_code or order_id)
        pushable = float(preview_items[0]["max_push_quantity"]) if preview_items else 0.0
        pushed_map = await self._sum_pushed_totals_by_source(
            tenant_id, "sales_order", [int(order_id)], {int(order_id): code}
        )
        pushed_total = pushed_map.get(int(order_id), Decimal("0"))
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            build_sales_order_invoice_detail_lines,
        )

        detail_lines = await build_sales_order_invoice_detail_lines(
            tenant_id,
            int(order_id),
            header_pushed=pushed_total,
        )
        preview = {
            "target_type": "sales_invoice",
            "source_type": "sales_order",
            "source_id": order_id,
            "source_code": code,
            "summary": (
                f"将从销售订单 {code} 创建销售发票（可开票 ¥{pushable:,.2f}）"
                if preview_items and allowed
                else f"销售订单 {code} 当前不可加载销售发票"
            ),
            "items": preview_items,
            "detail_lines": detail_lines,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "价税合计不可超过可开票金额；删除未审核销售发票后，可开票金额自动回退。",
            "customer_id": order.customer_id,
            "customer_name": order.customer_name,
            "sales_order_id": order.id,
            "sales_order_code": code,
            "price_type": normalize_price_type(getattr(order, "price_type", None)),
            "tax_rate": _sales_invoice_pull_tax_rate_percent(detail_lines=detail_lines),
        }
        preview["ledger_posting_mode"] = await resolve_sales_invoice_pull_ledger_posting_mode(
            tenant_id,
            sales_order=order,
        )
        return preview

    async def preview_pull_from_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        *,
        partner_statement_ids: Optional[Sequence[int]] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.sales_delivery import SalesDelivery

        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id, id=delivery_id, deleted_at__isnull=True
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")

        status = str(getattr(delivery, "status", "") or "").strip()
        from apps.kuaizhizao.services.document_recognition import (
            sales_delivery_direct_invoice_pull_block_reason,
        )

        ledger_block = sales_delivery_direct_invoice_pull_block_reason(delivery)
        if ledger_block and partner_statement_ids:
            from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
                deliveries_covered_by_audited_partner_statements,
            )

            if await deliveries_covered_by_audited_partner_statements(
                tenant_id, partner_statement_ids, [delivery_id]
            ):
                ledger_block = None
        source_allowed = (
            status in self._SD_ELIGIBLE_STATUSES
            and Decimal(str(delivery.total_amount or 0)) > 0
            and ledger_block is None
        )
        preview_items = await self._build_preview_items_for_sales_delivery(tenant_id, delivery)
        if ledger_block:
            allowed, reason = False, ledger_block
        else:
            allowed, reason = self._derive_pull_capability(
                source_allowed=source_allowed,
                preview_items=preview_items,
                not_allowed_reason="sales_invoice.pull_from_sales_delivery.not_allowed",
                no_lines_reason="sales_invoice.pull_from_sales_delivery.no_lines",
                already_pulled_reason="sales_invoice.pull_from_sales_delivery.already_pulled",
            )
        code = str(delivery.delivery_code or delivery_id)
        pushable = float(preview_items[0]["max_push_quantity"]) if preview_items else 0.0
        price_type = DEFAULT_SALES_PRICE_TYPE
        if getattr(delivery, "sales_order_id", None):
            from apps.kuaizhizao.models.sales_order import SalesOrder

            linked_order = await SalesOrder.get_or_none(
                tenant_id=tenant_id,
                id=int(delivery.sales_order_id),
                deleted_at__isnull=True,
            )
            if linked_order is not None:
                price_type = normalize_price_type(getattr(linked_order, "price_type", None))
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            build_sales_delivery_finance_detail_lines,
        )

        detail_lines = await build_sales_delivery_finance_detail_lines(tenant_id, int(delivery_id))
        preview: Dict[str, Any] = {
            "target_type": "sales_invoice",
            "source_type": "sales_delivery",
            "source_id": delivery_id,
            "source_code": code,
            "summary": (
                f"将从销售出库单 {code} 创建销售发票（可开票 ¥{pushable:,.2f}）"
                if preview_items and allowed
                else f"销售出库单 {code} 当前不可加载销售发票"
            ),
            "items": preview_items,
            "detail_lines": detail_lines,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "价税合计不可超过可开票金额；删除未审核销售发票后，可开票金额自动回退。",
            "customer_id": delivery.customer_id,
            "customer_name": delivery.customer_name,
            "sales_order_id": getattr(delivery, "sales_order_id", None),
            "sales_order_code": getattr(delivery, "sales_order_code", None),
            "price_type": price_type,
            "max_push_total": pushable,
            "tax_rate": _sales_invoice_pull_tax_rate_percent(detail_lines=detail_lines),
        }
        if partner_statement_ids:
            from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
                apply_invoice_budget_to_pull_preview,
                resolve_budget_for_statements,
            )

            budget = await resolve_budget_for_statements(
                tenant_id,
                partner_statement_ids,
                side="sales",
                restrict_source_ids=[delivery_id],
            )
            apply_invoice_budget_to_pull_preview(preview, budget)
            cap_f = float(budget.invoiceable)
            if preview_items and allowed and not ledger_block and cap_f > 0:
                preview["has_blocking_issues"] = False
                preview["summary"] = (
                    f"将从对账单关联出库 {code} 创建销售发票（可开票 ¥{cap_f:,.2f}）"
                )
            elif cap_f <= 0:
                preview["has_blocking_issues"] = True
        from apps.kuaizhizao.finance.services.partner_statement_line_invoice_map import (
            maybe_attach_partner_statement_line_ids,
        )

        await maybe_attach_partner_statement_line_ids(
            tenant_id, partner_statement_ids, preview
        )
        return preview

    @staticmethod
    def _normalize_delivery_source_ids(source_ids: Sequence[int]) -> List[int]:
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

    async def preview_pull_from_sales_deliveries(
        self,
        tenant_id: int,
        delivery_ids: Sequence[int],
        *,
        partner_statement_ids: Optional[Sequence[int]] = None,
    ) -> Dict[str, Any]:
        ids = self._normalize_delivery_source_ids(delivery_ids)
        if len(ids) == 1:
            return await self.preview_pull_from_sales_delivery(
                tenant_id,
                ids[0],
                partner_statement_ids=partner_statement_ids,
            )

        merged_items: List[Dict[str, Any]] = []
        blocking_reasons: List[str] = []
        customer_id: Optional[int] = None
        customer_name: Optional[str] = None
        codes: List[str] = []
        sales_order_id: Optional[int] = None
        sales_order_code: Optional[str] = None
        price_type = DEFAULT_SALES_PRICE_TYPE
        merged_detail_lines: List[Dict[str, Any]] = []

        for did in ids:
            fragment = await self.preview_pull_from_sales_delivery(
                tenant_id,
                did,
                partner_statement_ids=partner_statement_ids,
            )
            if customer_id is None:
                customer_id = int(fragment.get("customer_id") or 0)
                customer_name = str(fragment.get("customer_name") or "")
            elif int(fragment.get("customer_id") or 0) != int(customer_id or 0):
                raise BusinessLogicError("多笔一起加载须为同一客户")

            codes.append(str(fragment.get("source_code") or did))
            if fragment.get("has_blocking_issues"):
                reason = str(fragment.get("blocking_reason") or "")
                if reason:
                    blocking_reasons.append(reason)
            merged_items.extend(fragment.get("items") or [])
            for row in fragment.get("detail_lines") or []:
                line = dict(row)
                line["sales_delivery_id"] = did
                merged_detail_lines.append(line)
            if sales_order_id is None and fragment.get("sales_order_id"):
                sales_order_id = int(fragment["sales_order_id"])
                sales_order_code = str(fragment.get("sales_order_code") or "") or None
            if fragment.get("price_type"):
                price_type = normalize_price_type(fragment.get("price_type"))

        max_push_total = sum(
            Decimal(str(item.get("max_push_quantity") or 0)) for item in merged_items
        )
        allowed = not blocking_reasons and max_push_total > 0
        joined_codes = "、".join(codes)
        preview: Dict[str, Any] = {
            "target_type": "sales_invoice",
            "source_type": "sales_delivery",
            "source_id": ids[0],
            "source_ids": ids,
            "source_code": joined_codes,
            "summary": (
                f"将从 {len(ids)} 张销售出库单创建销售发票（可开票合计 ¥{float(max_push_total):,.2f}）"
                if allowed
                else "所选出库单当前不可一起加载销售发票"
            ),
            "items": merged_items,
            "detail_lines": merged_detail_lines,
            "has_blocking_issues": not allowed,
            "blocking_reason": blocking_reasons[0] if blocking_reasons else None,
            "tip": "价税合计不可超过可开票金额；删除未审核销售发票后，可开票金额自动回退。",
            "customer_id": customer_id,
            "customer_name": customer_name,
            "sales_order_id": sales_order_id,
            "sales_order_code": sales_order_code,
            "price_type": price_type,
            "max_push_total": float(max_push_total),
            "tax_rate": _sales_invoice_pull_tax_rate_percent(detail_lines=merged_detail_lines),
        }
        if partner_statement_ids:
            preview["ledger_posting_mode"] = await resolve_sales_invoice_pull_ledger_posting_mode(
                tenant_id,
                partner_statement_ids=partner_statement_ids,
            )
        else:
            from apps.kuaizhizao.models.sales_delivery import SalesDelivery

            first_delivery = await SalesDelivery.get_or_none(
                tenant_id=tenant_id, id=int(ids[0]), deleted_at__isnull=True
            )
            preview["ledger_posting_mode"] = await resolve_sales_invoice_pull_ledger_posting_mode(
                tenant_id,
                sales_delivery=first_delivery,
            )
        if partner_statement_ids:
            from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
                apply_invoice_budget_to_pull_preview,
                resolve_budget_for_statements,
            )

            budget = await resolve_budget_for_statements(
                tenant_id,
                partner_statement_ids,
                side="sales",
                restrict_source_ids=ids,
            )
            apply_invoice_budget_to_pull_preview(preview, budget)
            cap_f = float(budget.invoiceable)
            if allowed and cap_f > 0:
                preview["has_blocking_issues"] = False
                preview["summary"] = (
                    f"将从对账单关联 {len(ids)} 张出库创建销售发票（可开票合计 ¥{cap_f:,.2f}）"
                )
            elif cap_f <= 0:
                preview["has_blocking_issues"] = True
        from apps.kuaizhizao.finance.services.partner_statement_line_invoice_map import (
            maybe_attach_partner_statement_line_ids,
        )

        await maybe_attach_partner_statement_line_ids(
            tenant_id, partner_statement_ids, preview
        )
        preview["ledger_posting_mode"] = await resolve_sales_invoice_pull_ledger_posting_mode(
            tenant_id,
            partner_statement_ids=partner_statement_ids,
            sales_delivery=delivery,
        )
        return preview

    async def preview_pull_from_receivable(
        self,
        tenant_id: int,
        receivable_id: int,
    ) -> Dict[str, Any]:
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
            not_allowed_reason="sales_invoice.pull_from_receivable.not_allowed",
            no_lines_reason="sales_invoice.pull_from_receivable.no_lines",
            already_pulled_reason="sales_invoice.pull_from_receivable.already_pulled",
            source_type=str(getattr(receivable, "source_type", "") or ""),
        )
        code = str(receivable.receivable_code or receivable_id)
        pushable = float(preview_items[0]["max_push_quantity"]) if preview_items else 0.0
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            build_invoice_detail_lines_from_receivable,
        )

        _delivery_id, detail_lines = await build_invoice_detail_lines_from_receivable(
            tenant_id, int(receivable_id)
        )
        detail_cap = sum(
            Decimal(str(d.get("max_push_amount") or 0)) for d in detail_lines
        )
        if detail_cap > Decimal("0"):
            pushable = float(detail_cap)
        preview = {
            "target_type": "sales_invoice",
            "source_type": "receivable",
            "source_id": receivable_id,
            "source_code": code,
            "summary": (
                f"将从应收单 {code} 创建销售发票（可开票 ¥{pushable:,.2f}）"
                if preview_items and allowed
                else f"应收单 {code} 当前不可加载销售发票"
            ),
            "items": preview_items,
            "detail_lines": detail_lines,
            "max_push_total": pushable,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": (
                "销售退货冲减应收不可从应收开票；请对原蓝字业务开票或申请红字发票。"
                if reason == "sales_invoice.pull_from_receivable.sales_return_offset"
                else "价税合计不可超过可开票金额；删除未审核销售发票后，可开票金额自动回退。"
            ),
            "customer_id": receivable.customer_id,
            "customer_name": receivable.customer_name,
            "receivable_id": receivable.id,
            "receivable_code": code,
            # 同时收款上限：应收剩余可收金额（与开票可开票金额独立）
            "remaining_settle_amount": float(
                Decimal(str(getattr(receivable, "remaining_amount", 0) or 0))
            ),
            "tax_rate": _sales_invoice_pull_tax_rate_percent(detail_lines=detail_lines),
        }
        preview["ledger_posting_mode"] = await resolve_sales_invoice_pull_ledger_posting_mode(
            tenant_id,
            receivable=receivable,
        )
        return preview

    async def list_sales_order_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.sales_order import SalesOrder

        query = SalesOrder.filter(
            tenant_id=tenant_id,
            status__in=list(self._SO_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        )
        kw = str(keyword or "").strip()
        if kw:
            query = query.filter(Q(order_code__icontains=kw) | Q(customer_name__icontains=kw))
        total = await query.count()
        orders = await query.offset(skip).limit(limit).order_by("-created_at")
        order_ids = [int(o.id) for o in orders]
        if not order_ids:
            return {"data": [], "total": total, "success": True}

        code_by_id = {int(o.id): str(o.order_code or o.id) for o in orders}
        pushed_map = await self._sum_pushed_totals_by_source(
            tenant_id, "sales_order", order_ids, code_by_id
        )
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            batch_sales_order_invoice_line_stats,
        )

        line_stats = await batch_sales_order_invoice_line_stats(
            tenant_id, orders, pushed_map
        )

        rows: List[Dict[str, Any]] = []
        for order in orders:
            oid = int(order.id)
            preview_items = await self._build_preview_items_for_sales_order(
                tenant_id,
                order,
                pushed=pushed_map.get(oid, Decimal("0")),
            )
            allowed, reason = self._derive_pull_capability(
                source_allowed=Decimal(str(order.total_amount or 0)) > 0,
                preview_items=preview_items,
                not_allowed_reason="sales_invoice.pull_from_sales_order.not_allowed",
                no_lines_reason="sales_invoice.pull_from_sales_order.no_lines",
                already_pulled_reason="sales_invoice.pull_from_sales_order.already_pulled",
            )
            code = str(order.order_code or oid)
            name = str(getattr(order, "customer_name", "") or "").strip()
            label = f"{code} - {name}" if name else code
            stats = line_stats.get(oid, {})
            rows.append(
                {
                    "id": oid,
                    "code": label,
                    "order_code": code,
                    "customer_name": order.customer_name,
                    "source_status": order.status,
                    "source_date": str(getattr(order, "order_date", "") or ""),
                    "amount": float(order.total_amount or 0),
                    "detail_line_count": int(stats.get("detail_line_count") or 0),
                    "invoiced_line_count": int(stats.get("invoiced_line_count") or 0),
                    "capabilities": {
                        "pull_sales_invoice": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_sales_delivery_detail_invoice_pull_lines(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            list_sales_delivery_invoice_pull_line_candidates,
        )

        return await list_sales_delivery_invoice_pull_line_candidates(
            tenant_id,
            skip=skip,
            limit=limit,
            keyword=keyword,
            date_from=date_from,
            date_to=date_to,
        )

    async def list_sales_delivery_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.sales_delivery import SalesDelivery

        query = SalesDelivery.filter(
            tenant_id=tenant_id,
            status__in=list(self._SD_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        )
        kw = str(keyword or "").strip()
        if kw:
            query = query.filter(
                Q(delivery_code__icontains=kw) | Q(customer_name__icontains=kw)
            )
        total = await query.count()
        deliveries = await query.offset(skip).limit(limit).order_by("-created_at")
        delivery_ids = [int(d.id) for d in deliveries]
        if not delivery_ids:
            return {"data": [], "total": total, "success": True}

        code_by_id = {int(d.id): str(d.delivery_code or d.id) for d in deliveries}
        pushed_map = await self._sum_pushed_totals_by_source(
            tenant_id, "sales_delivery", delivery_ids, code_by_id
        )
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            batch_sales_delivery_invoice_line_stats,
        )

        line_stats = await batch_sales_delivery_invoice_line_stats(tenant_id, deliveries)

        rows: List[Dict[str, Any]] = []
        for delivery in deliveries:
            did = int(delivery.id)
            preview_items = await self._build_preview_items_for_sales_delivery(
                tenant_id,
                delivery,
                pushed=pushed_map.get(did, Decimal("0")),
            )
            from apps.kuaizhizao.services.document_recognition import (
                sales_delivery_direct_invoice_pull_block_reason,
            )

            ledger_block = sales_delivery_direct_invoice_pull_block_reason(delivery)
            if ledger_block:
                allowed, reason = False, ledger_block
            else:
                allowed, reason = self._derive_pull_capability(
                    source_allowed=Decimal(str(delivery.total_amount or 0)) > 0,
                    preview_items=preview_items,
                    not_allowed_reason="sales_invoice.pull_from_sales_delivery.not_allowed",
                    no_lines_reason="sales_invoice.pull_from_sales_delivery.no_lines",
                    already_pulled_reason="sales_invoice.pull_from_sales_delivery.already_pulled",
                )
            code = str(delivery.delivery_code or did)
            name = str(getattr(delivery, "customer_name", "") or "").strip()
            label = f"{code} - {name}" if name else code
            amount = float(delivery.total_amount or 0)
            invoiced_amount = float(pushed_map.get(did, Decimal("0")))
            invoiceable_amount = max(0.0, amount - invoiced_amount)
            stats = line_stats.get(did, {})
            rows.append(
                {
                    "id": did,
                    "code": label,
                    "doc_code": code,
                    "delivery_code": code,
                    "customer_name": delivery.customer_name,
                    "source_status": delivery.status,
                    "source_date": str(
                        getattr(delivery, "delivery_time", "") or getattr(delivery, "created_at", "") or ""
                    ),
                    "amount": amount,
                    "invoiceable_amount": invoiceable_amount,
                    "invoiced_amount": invoiced_amount,
                    "detail_line_count": int(stats.get("detail_line_count") or 0),
                    "invoiced_line_count": int(stats.get("invoiced_line_count") or 0),
                    "capabilities": {
                        "pull_sales_invoice": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_receivable_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.finance.constants.finance_source_types import RECEIVABLE_SOURCE_PARTNER_STATEMENT

        query = (
            Receivable.filter(
                tenant_id=tenant_id,
                deleted_at__isnull=True,
                total_amount__gt=0,
            )
            .exclude(source_type="销售退货")
            .exclude(source_type=RECEIVABLE_SOURCE_PARTNER_STATEMENT)
            .exclude(status="已冲减")
        )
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
        pushed_map = await self._sum_pushed_totals_by_receivable(
            tenant_id, receivable_ids, code_by_id
        )
        from apps.kuaizhizao.finance.services.sales_delivery_finance_pull_lines import (
            batch_receivable_invoice_line_stats,
        )

        line_stats = await batch_receivable_invoice_line_stats(tenant_id, receivables)

        rows: List[Dict[str, Any]] = []
        for receivable in receivables:
            rid = int(receivable.id)
            preview_items = await self._build_preview_items_for_receivable(
                tenant_id,
                receivable,
                pushed=pushed_map.get(rid, Decimal("0")),
            )
            allowed, reason = self._derive_pull_capability(
                source_allowed=self._receivable_source_allowed(receivable),
                preview_items=preview_items,
                not_allowed_reason="sales_invoice.pull_from_receivable.not_allowed",
                no_lines_reason="sales_invoice.pull_from_receivable.no_lines",
                already_pulled_reason="sales_invoice.pull_from_receivable.already_pulled",
                source_type=str(getattr(receivable, "source_type", "") or ""),
            )
            code = str(receivable.receivable_code or rid)
            name = str(getattr(receivable, "customer_name", "") or "").strip()
            label = f"{code} - {name}" if name else code
            amount = float(receivable.total_amount or 0)
            invoiced_amount = float(pushed_map.get(rid, Decimal("0")))
            invoiceable_amount = max(0.0, amount - invoiced_amount)
            stats = line_stats.get(rid, {})
            rows.append(
                {
                    "id": rid,
                    "code": label,
                    "doc_code": code,
                    "receivable_code": code,
                    "customer_name": receivable.customer_name,
                    "source_status": receivable.status,
                    "review_status": receivable.review_status,
                    "source_date": str(getattr(receivable, "business_date", "") or ""),
                    "amount": amount,
                    "invoiceable_amount": invoiceable_amount,
                    "invoiced_amount": invoiced_amount,
                    "detail_line_count": int(stats.get("detail_line_count") or 0),
                    "invoiced_line_count": int(stats.get("invoiced_line_count") or 0),
                    "capabilities": {
                        "pull_sales_invoice": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_partner_statement_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        ids: Optional[Sequence[int]] = None,
    ) -> Dict[str, Any]:
        """客户往来对账单 → 销售发票头表取单候选。"""
        from apps.kuaizhizao.finance.models.partner_statement import PartnerStatement
        from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
            batch_statement_pull_list_metrics,
            resolve_statement_amount_basis,
            resolve_statement_invoice_period_amount,
            resolve_statement_invoice_source_ids,
            snapshot_ids_for_api,
        )

        query = PartnerStatement.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            partner_type="Customer",
            status__in=["Confirmed", "Sent", "LedgerPosted"],
            review_status__in=["已审核", "approved", "APPROVED"],
        )
        id_list = [int(x) for x in (ids or []) if int(x) > 0]
        if id_list:
            query = query.filter(id__in=id_list)
        kw = str(keyword or "").strip()
        if kw:
            query = query.filter(
                Q(statement_code__icontains=kw) | Q(partner_name__icontains=kw)
            )
        total = await query.count()
        statements = await query.offset(skip).limit(limit).order_by("-end_date", "-id")
        if not statements:
            return {"data": [], "total": total, "success": True}

        pull_metrics = await batch_statement_pull_list_metrics(
            tenant_id,
            side="sales",
            statements=statements,
            include_purchase_line_stats=False,
        )

        rows: List[Dict[str, Any]] = []
        for stmt in statements:
            sid = int(stmt.id)
            snapshot = resolve_statement_invoice_source_ids(
                partner_type=stmt.partner_type,
                ledger_posting_mode=stmt.ledger_posting_mode,
                transaction_details=stmt.transaction_details,
            )
            period_amt = resolve_statement_invoice_period_amount(
                side="sales",
                snapshot=snapshot,
                transaction_details=stmt.transaction_details,
            )
            metrics = pull_metrics.get(sid)
            if metrics is None:
                continue
            invoiced = metrics.invoiced
            remaining = metrics.invoiceable
            allowed = metrics.allowed
            reason = metrics.reason
            code = str(stmt.statement_code or sid)
            name = str(stmt.partner_name or "").strip()
            label = f"{code} - {name}" if name else code
            period = float(period_amt)
            id_fields = snapshot_ids_for_api(snapshot)
            rows.append(
                {
                    "id": sid,
                    "code": label,
                    "doc_code": code,
                    "statement_code": code,
                    "customer_id": int(stmt.partner_id or 0) or None,
                    "customer_name": stmt.partner_name,
                    "source_status": stmt.status,
                    "source_date": str(stmt.end_date or ""),
                    "amount": period,
                    "period_amount": period,
                    "closing_balance": float(stmt.closing_balance or 0),
                    "invoiceable_amount": max(0.0, remaining),
                    "invoiced_amount": invoiced,
                    "amount_basis": resolve_statement_amount_basis(stmt.transaction_details),
                    "ledger_posting_mode": snapshot.ledger_posting_mode,
                    **id_fields,
                    "capabilities": {
                        "pull_sales_invoice": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def preview_pull(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_ids: Sequence[int],
        partner_statement_ids: Optional[Sequence[int]] = None,
    ) -> Dict[str, Any]:
        """销售发票取单预览唯一分发（汇总/明细开票共用）。"""
        st = str(source_type or "").strip()
        ids = [int(x) for x in source_ids if int(x) > 0]
        if not ids:
            raise BusinessLogicError("须指定源单")
        if st == "sales_order":
            if len(ids) > 1:
                raise BusinessLogicError("销售订单仅支持单张加载开票")
            preview = await self.preview_pull_from_sales_order(tenant_id, ids[0])
        elif st == "sales_delivery":
            preview = (
                await self.preview_pull_from_sales_deliveries(
                    tenant_id,
                    ids,
                    partner_statement_ids=partner_statement_ids,
                )
                if len(ids) > 1
                else await self.preview_pull_from_sales_delivery(
                    tenant_id,
                    ids[0],
                    partner_statement_ids=partner_statement_ids,
                )
            )
        elif st == "receivable":
            if len(ids) > 1:
                fragments = []
                for rid in ids:
                    fragments.append(await self.preview_pull_from_receivable(tenant_id, int(rid)))
                customer_keys = {
                    str(f.get("customer_id") or f.get("customer_name") or "").strip()
                    for f in fragments
                }
                customer_keys.discard("")
                if len(customer_keys) > 1:
                    raise BusinessLogicError("所选应收须为同一客户")
                blocking = next((f for f in fragments if f.get("has_blocking_issues")), None)
                if blocking:
                    return blocking
                merged_items = [item for f in fragments for item in (f.get("items") or [])]
                merged_detail = [row for f in fragments for row in (f.get("detail_lines") or [])]
                max_push = sum(
                    float(
                        f.get("max_push_total")
                        or sum(
                            float(row.get("max_push_amount") or 0)
                            for row in (f.get("detail_lines") or [])
                        )
                        or sum(
                            float(row.get("max_push_quantity") or 0)
                            for row in (f.get("items") or [])
                        )
                    )
                    for f in fragments
                )
                first = fragments[0]
                preview = {
                    **first,
                    "source_id": int(ids[0]),
                    "source_ids": list(ids),
                    "source_code": "、".join(str(f.get("source_code") or "") for f in fragments if f.get("source_code")),
                    "items": merged_items,
                    "detail_lines": merged_detail,
                    "max_push_total": max_push,
                    "summary": (
                        f"将从 {len(ids)} 张来源单据创建销售发票（可开票合计 ¥{max_push:,.2f}）"
                        if len(ids) > 1
                        else first.get("summary")
                    ),
                }
            else:
                preview = await self.preview_pull_from_receivable(tenant_id, ids[0])
            if partner_statement_ids:
                from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
                    apply_invoice_budget_to_pull_preview,
                    resolve_budget_for_statements,
                )
                from apps.kuaizhizao.finance.services.partner_statement_line_invoice_map import (
                    maybe_attach_partner_statement_line_ids,
                )

                budget = await resolve_budget_for_statements(
                    tenant_id,
                    partner_statement_ids,
                    side="sales",
                    restrict_source_ids=ids,
                )
                apply_invoice_budget_to_pull_preview(preview, budget)
                cap_f = float(budget.invoiceable)
                if cap_f > 0 and not preview.get("has_blocking_issues"):
                    preview["summary"] = (
                        f"将从对账单关联应收单创建销售发票（可开票 ¥{cap_f:,.2f}）"
                    )
                elif cap_f <= 0:
                    preview["has_blocking_issues"] = True
                await maybe_attach_partner_statement_line_ids(
                    tenant_id, partner_statement_ids, preview
                )
        else:
            raise BusinessLogicError(f"不支持的加载源单类型: {st}")
        return preview

    async def assert_pull_create_allowed(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_id: int,
        total_amount: Decimal,
        partner_statement_ids: Optional[Sequence[int]] = None,
        source_ids: Optional[Sequence[int]] = None,
    ) -> Dict[str, Any]:
        preview = await self.preview_pull(
            tenant_id,
            source_type=source_type,
            source_ids=source_ids if source_ids else [source_id],
            partner_statement_ids=partner_statement_ids,
        )
        if preview.get("has_blocking_issues"):
            reason = preview.get("blocking_reason") or "当前不可加载销售发票"
            raise BusinessLogicError(reason)
        items = preview.get("items") or []
        if not items:
            raise BusinessLogicError("无可开票金额")
        from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
            resolve_pull_preview_invoice_cap,
        )

        if partner_statement_ids and source_type in ("sales_delivery", "receivable"):
            from apps.kuaizhizao.finance.services.partner_statement_invoice_pull import (
                enforce_partner_statement_invoice_total,
            )

            restrict_ids = [int(source_id)]
            await enforce_partner_statement_invoice_total(
                tenant_id,
                partner_statement_ids,
                side="sales",
                restrict_source_ids=restrict_ids,
                total_amount=total_amount,
            )
        else:
            max_push = resolve_pull_preview_invoice_cap(preview)
            if money_exceeds_max(total_amount, max_push):
                raise BusinessLogicError(f"价税合计 {total_amount} 超过可开票金额 {max_push}")
        return preview

    async def create_pull_relation(
        self,
        tenant_id: int,
        *,
        source_type: str,
        source_id: int,
        source_code: str,
        invoice_id: int,
        invoice_code: str,
        created_by: int,
        allocated_amount: Optional[Decimal] = None,
    ) -> None:
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.finance.services.invoice_source_allocation import encode_relation_allocated_amount

        notes = (
            encode_relation_allocated_amount(allocated_amount)
            if allocated_amount is not None
            else None
        )
        rel_svc = DocumentRelationNewService()
        await rel_svc.create_relation(
            tenant_id=tenant_id,
            relation_data=DocumentRelationCreate(
                source_type=source_type,
                source_id=source_id,
                source_code=source_code,
                source_name=None,
                target_type="sales_invoice",
                target_id=invoice_id,
                target_code=invoice_code,
                target_name=None,
                relation_type="source",
                relation_mode="pull",
                relation_desc="加载创建销售发票",
                notes=notes,
            ),
            created_by=created_by,
        )
