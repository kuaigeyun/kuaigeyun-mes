"""付款单列表读侧 enrichment（关联应付总额等）与列表筛选查询构建。"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence, Set

from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.models.payment_pull_line import PaymentPullLine

_MONEY = Decimal("0.01")

# 列表筛选合计字段（与前端 PAYMENT_LIST_AMOUNT_SUMMARY_FIELDS 一一对应）
PAYMENT_LIST_SUMMARY_FIELDS = (
    "total_amount",
    "settled_amount",
    "prepayment_deduction_amount",
    "unsettled_amount",
)


def build_payment_list_query(
    tenant_id: int,
    *,
    status: Optional[str] = None,
    supplier_id: Optional[int] = None,
    unsettled_only: bool = False,
    settlement_type: Optional[str] = None,
    payment_method: Optional[str] = None,
    doc_date_start: Optional[str] = None,
    doc_date_end: Optional[str] = None,
    keyword: Optional[str] = None,
    doc_code: Optional[str] = None,
    partner_name: Optional[str] = None,
    created_start_date: Optional[str] = None,
    created_end_date: Optional[str] = None,
    updated_start_date: Optional[str] = None,
    updated_end_date: Optional[str] = None,
    sort_field: Optional[str] = None,
    sort_order: Optional[str] = None,
):
    """付款单列表筛选的唯一真源：列表与筛选合计共用，禁止各自再抄一份条件。

    返回 ``(query, order_expr)``，不含分页。
    """
    from apps.kuaizhizao.finance.services.finance_list_core import apply_finance_voucher_list_filters

    query = Payment.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if settlement_type:
        query = query.filter(settlement_type=settlement_type)
    else:
        query = query.exclude(settlement_type="refund")
    if status:
        query = query.filter(status=status)
    if unsettled_only:
        query = query.filter(unsettled_amount__gt=0).exclude(status="Cancelled")
    if supplier_id:
        query = query.filter(supplier_id=supplier_id)
    if payment_method:
        query = query.filter(payment_method=str(payment_method).strip())

    return apply_finance_voucher_list_filters(
        query,
        doc_code_field="payment_code",
        partner_name_field="supplier_name",
        doc_date_field="payment_date",
        keyword=keyword,
        doc_code=doc_code,
        partner_name=partner_name,
        doc_date_start=doc_date_start,
        doc_date_end=doc_date_end,
        created_start_date=created_start_date,
        created_end_date=created_end_date,
        updated_start_date=updated_start_date,
        updated_end_date=updated_end_date,
        sort_field=sort_field,
        sort_order=sort_order,
        default_sort_col="payment_date",
    )


async def summarize_payment_list(
    tenant_id: int,
    **filters,
) -> Dict[str, Any]:
    """当前筛选条件下的付款单总数与金额合计（与列表同筛选口径；一条条件聚合 SQL）。

    金额口径与前端 ``resolvePaymentListDisplayAmounts`` 一致：
    - 付款总额：排除「预付抵扣」付款方式（无实际出账，列表显示空）
    - 已核销：排除预付款类型（列表显示空）
    - 预付抵扣金额：仅预付款类型，取其 settled_amount
    - 待核销：全部行
    """
    from tortoise.expressions import RawSQL
    from tortoise.functions import Sum

    query, _order_expr = build_payment_list_query(tenant_id, **filters)
    totals = await query.annotate(
        total_amount=Sum(
            RawSQL(
                "CASE WHEN payment_method IS NULL OR payment_method <> '预付抵扣' "
                "THEN total_amount ELSE 0 END"
            )
        ),
        settled_amount=Sum(
            RawSQL(
                "CASE WHEN settlement_type IS NULL OR settlement_type <> 'prepayment' "
                "THEN settled_amount ELSE 0 END"
            )
        ),
        prepayment_deduction_amount=Sum(
            RawSQL("CASE WHEN settlement_type = 'prepayment' THEN settled_amount ELSE 0 END")
        ),
        unsettled_amount=Sum("unsettled_amount"),
    ).values(*PAYMENT_LIST_SUMMARY_FIELDS)
    row = totals[0] if totals else {}
    # 按固定字段名取值：零行时 Sum 为 None，不得让响应字段集合取决于驱动返回了哪些键
    summary = {
        key: Decimal(str(row.get(key) or 0)) if row else Decimal("0")
        for key in PAYMENT_LIST_SUMMARY_FIELDS
    }
    count_query, _order_expr = build_payment_list_query(tenant_id, **filters)
    summary["total"] = await count_query.count()
    return summary


def _money(value: Any) -> Decimal:
    if value is None:
        return Decimal("0")
    return Decimal(str(value)).quantize(_MONEY)


async def enrich_payment_list_linked_payable_totals(
    tenant_id: int,
    items: Sequence[Any],
) -> None:
    """
    为列表项填充关联应付单总额与剩余（来自 pull_lines.source_type=payable）。
    无关联应付时不写字段（前端展示 —）。
    """
    if not items:
        return
    payment_ids: List[int] = []
    for row in items:
        pid = getattr(row, "id", None)
        if pid is None and isinstance(row, dict):
            pid = row.get("id")
        if pid is not None and int(pid) > 0:
            payment_ids.append(int(pid))
    if not payment_ids:
        return

    pull_rows = await PaymentPullLine.filter(
        tenant_id=tenant_id,
        payment_id__in=payment_ids,
        source_type="payable",
        deleted_at__isnull=True,
    ).values("payment_id", "source_id")

    payable_ids_by_payment: Dict[int, Set[int]] = {}
    all_payable_ids: Set[int] = set()
    for ln in pull_rows:
        pay_id = int(ln["payment_id"])
        src_id = int(ln["source_id"])
        if src_id <= 0:
            continue
        payable_ids_by_payment.setdefault(pay_id, set()).add(src_id)
        all_payable_ids.add(src_id)

    if not all_payable_ids:
        return

    payable_rows = await Payable.filter(
        tenant_id=tenant_id,
        id__in=list(all_payable_ids),
        deleted_at__isnull=True,
    ).values("id", "total_amount", "remaining_amount")
    payable_by_id = {int(r["id"]): r for r in payable_rows}

    for row in items:
        pid = int(getattr(row, "id", None) or (row.get("id") if isinstance(row, dict) else 0) or 0)
        ids = payable_ids_by_payment.get(pid)
        if not ids:
            continue
        total_sum = Decimal("0")
        remaining_sum = Decimal("0")
        for payable_id in ids:
            rec = payable_by_id.get(payable_id)
            if not rec:
                continue
            total_sum += _money(rec.get("total_amount"))
            remaining_sum += _money(rec.get("remaining_amount"))
        if total_sum <= 0:
            continue
        payload = {
            "linked_payable_total_amount": total_sum,
            "linked_payable_remaining_amount": remaining_sum,
        }
        if isinstance(row, dict):
            row.update(payload)
        else:
            for key, val in payload.items():
                setattr(row, key, val)
