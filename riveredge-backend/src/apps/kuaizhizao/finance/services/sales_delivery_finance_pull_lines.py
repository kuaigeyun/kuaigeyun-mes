"""销售出库加载销项发票：行级可推余量（镜像采购入库 detail_lines）。"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from apps.kuaizhizao.finance.constants.finance_source_types import RECEIVABLE_SOURCE_SALES_DELIVERY
from apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines import (
    _derive_max_push_quantity,
    _pull_line_keyword_matches,
    _q_money,
    _q_qty,
    enrich_standard_invoice_line_fields,
)
from apps.kuaizhizao.finance.services.sales_delivery_line_finance_occupancy_service import (
    sum_invoice_occupied_by_delivery_item,
    sum_invoice_occupied_qty_by_delivery_item,
)

_RECEIVABLE_DELIVERY_SOURCE_TYPES = frozenset(
    {
        "sales_delivery",
        "SalesDelivery",
        "销售出库",
        RECEIVABLE_SOURCE_SALES_DELIVERY,
    }
)


def resolve_sales_delivery_id_from_receivable(source_type: str, source_id: Any) -> Optional[int]:
    st = str(source_type or "").strip()
    if source_id is None:
        return None
    if st not in _RECEIVABLE_DELIVERY_SOURCE_TYPES:
        return None
    did = int(source_id)
    return did if did > 0 else None


async def build_sales_delivery_finance_detail_lines(
    tenant_id: int,
    delivery_id: int,
) -> List[Dict[str, Any]]:
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    delivery = await SalesDelivery.get_or_none(
        tenant_id=tenant_id, id=int(delivery_id), deleted_at__isnull=True
    )
    if not delivery:
        return []

    items = await SalesDeliveryItem.filter(
        tenant_id=tenant_id,
        delivery_id=int(delivery_id),
        deleted_at__isnull=True,
    ).order_by("id").all()
    if not items:
        return []

    occupied = await sum_invoice_occupied_by_delivery_item(tenant_id, int(delivery_id))
    occupied_qty = await sum_invoice_occupied_qty_by_delivery_item(
        tenant_id, int(delivery_id)
    )
    lines: List[Dict[str, Any]] = []
    for idx, item in enumerate(items, start=1):
        item_id = int(item.id)
        line_gross = _q_money(item.total_amount or 0)
        if line_gross <= 0:
            continue
        tax_pct = Decimal(str(item.tax_rate or getattr(delivery, "tax_rate", 0) or 0))
        line_qty = _q_qty(item.delivery_quantity or 0)
        stored_unit = Decimal(str(item.unit_price or 0))
        if tax_pct > 0:
            rate_dec = tax_pct / Decimal("100")
            line_excl = _q_money(line_gross / (Decimal("1") + rate_dec))
        else:
            line_excl = line_gross
        occ = occupied.get(item_id, Decimal("0"))
        max_push = _q_money(line_gross - occ)
        if max_push < 0:
            max_push = Decimal("0")
        inv = enrich_standard_invoice_line_fields(
            line_excl=line_excl,
            tax_rate_percent=tax_pct,
            quantity=line_qty,
            stored_unit_price_excl=stored_unit if stored_unit > 0 else None,
            tax_amount=line_gross - line_excl,
        )
        max_push_qty = _derive_max_push_quantity(
            line_gross,
            max_push,
            line_qty,
            invoiced_qty=occupied_qty.get(item_id),
        )

        unit_incl = float(_q_money(line_gross / line_qty)) if line_qty > 0 else float(line_gross)

        lines.append(
            {
                "line_no": idx,
                "source_doc_code": str(getattr(delivery, "delivery_code", None) or ""),
                "sales_delivery_item_id": item_id,
                "purchase_receipt_item_id": item_id,
                "sales_delivery_id": int(delivery_id),
                "gross_amount": float(line_gross),
                "source_unit_price_incl": unit_incl,
                "material_code": str(item.material_code or ""),
                "material_name": str(item.material_name or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(item.material_unit or ""),
                "quantity": float(line_qty),
                **inv,
                "occupied_amount": float(occ),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(max_push_qty),
                "warehouse_name": str(getattr(item, "warehouse_name", None) or ""),
                "location_code": str(getattr(item, "location_code", None) or ""),
                "batch_number": str(getattr(item, "batch_number", None) or ""),
                "secondary_source_quantity": (
                    float(_q_qty(item.aux_quantity))
                    if getattr(item, "aux_quantity", None) is not None
                    else None
                ),
            }
        )
    return lines


async def batch_sales_delivery_invoice_line_stats(
    tenant_id: int,
    deliveries: Sequence[Any],
) -> Dict[int, Dict[str, int]]:
    """取单列表：出库明细行数、已开票占用行数（批量）。"""
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.sales_delivery_line_finance_occupancy import (
        SalesDeliveryLineFinanceOccupancy,
    )
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    if not deliveries:
        return {}
    delivery_ids = [
        int(getattr(d, "id", 0) or 0) for d in deliveries if int(getattr(d, "id", 0) or 0) > 0
    ]
    if not delivery_ids:
        return {}

    items = await SalesDeliveryItem.filter(
        tenant_id=tenant_id,
        delivery_id__in=delivery_ids,
        deleted_at__isnull=True,
    ).all()
    items_by_delivery: Dict[int, List[Any]] = {}
    for item in items:
        did = int(item.delivery_id)
        items_by_delivery.setdefault(did, []).append(item)

    occ_rows = (
        await SalesDeliveryLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            sales_delivery_id__in=delivery_ids,
            occupancy_kind="invoice",
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("amount"))
        .group_by("sales_delivery_id", "sales_delivery_item_id")
        .values("sales_delivery_id", "sales_delivery_item_id", "total")
    )
    occ_positive_item_ids: Dict[int, set[int]] = {}
    for row in occ_rows:
        amt = _q_money(row["total"])
        if amt <= Decimal("0"):
            continue
        did = int(row["sales_delivery_id"])
        iid = int(row["sales_delivery_item_id"])
        occ_positive_item_ids.setdefault(did, set()).add(iid)

    out: Dict[int, Dict[str, int]] = {}
    for did in delivery_ids:
        valid_items = [
            it
            for it in items_by_delivery.get(did, [])
            if _q_money(getattr(it, "total_amount", 0) or 0) > 0
        ]
        invoiced = occ_positive_item_ids.get(did, set())
        out[did] = {
            "detail_line_count": len(valid_items),
            "invoiced_line_count": sum(1 for it in valid_items if int(it.id) in invoiced),
        }
    return out


async def batch_sales_order_invoice_line_stats(
    tenant_id: int,
    orders: Sequence[Any],
    pushed_by_order_id: Mapping[int, Decimal],
) -> Dict[int, Dict[str, int]]:
    """销售订单直开具单列表：明细行数、已全部开完的行数（按头额比例分摊）。"""
    from apps.kuaizhizao.models.sales_order_item import SalesOrderItem

    if not orders:
        return {}
    order_ids = [int(o.id) for o in orders]
    items = await SalesOrderItem.filter(
        tenant_id=tenant_id,
        sales_order_id__in=order_ids,
        deleted_at__isnull=True,
    ).all()
    by_order: Dict[int, List[Any]] = {}
    for item in items:
        by_order.setdefault(int(item.sales_order_id), []).append(item)

    out: Dict[int, Dict[str, int]] = {}
    for order in orders:
        oid = int(order.id)
        pushed = _q_money(pushed_by_order_id.get(oid, Decimal("0")))
        header_gross = _q_money(getattr(order, "total_amount", 0) or 0)
        detail = 0
        invoiced = 0
        for item in by_order.get(oid, []):
            line_gross = _q_money(item.total_amount or 0)
            if line_gross <= 0:
                continue
            detail += 1
            if header_gross > 0 and pushed > 0:
                occupied = _q_money((line_gross / header_gross) * pushed)
            else:
                occupied = Decimal("0")
            max_push = _q_money(line_gross - occupied)
            if max_push <= Decimal("0.01") and occupied > 0:
                invoiced += 1
        out[oid] = {"detail_line_count": detail, "invoiced_line_count": invoiced}
    return out


async def batch_receivable_invoice_line_stats(
    tenant_id: int,
    receivables: Sequence[Any],
) -> Dict[int, Dict[str, int]]:
    """应收单取单：透传关联销售出库的行统计。"""
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery

    if not receivables:
        return {}
    delivery_id_by_receivable: Dict[int, int] = {}
    delivery_ids: set[int] = set()
    for receivable in receivables:
        rid = int(receivable.id)
        delivery_id = resolve_sales_delivery_id_from_receivable(
            str(getattr(receivable, "source_type", "") or ""),
            getattr(receivable, "source_id", None),
        )
        if not delivery_id:
            continue
        delivery_id_by_receivable[rid] = int(delivery_id)
        delivery_ids.add(int(delivery_id))

    if not delivery_ids:
        return {int(r.id): {"detail_line_count": 0, "invoiced_line_count": 0} for r in receivables}

    deliveries = await SalesDelivery.filter(
        tenant_id=tenant_id,
        id__in=list(delivery_ids),
        deleted_at__isnull=True,
    ).all()
    delivery_stats = await batch_sales_delivery_invoice_line_stats(tenant_id, deliveries)
    stats_by_delivery = {int(d.id): delivery_stats.get(int(d.id), {}) for d in deliveries}

    out: Dict[int, Dict[str, int]] = {}
    for receivable in receivables:
        rid = int(receivable.id)
        did = delivery_id_by_receivable.get(rid)
        if did and did in stats_by_delivery:
            st = stats_by_delivery[did]
            out[rid] = {
                "detail_line_count": int(st.get("detail_line_count") or 0),
                "invoiced_line_count": int(st.get("invoiced_line_count") or 0),
            }
        else:
            out[rid] = {"detail_line_count": 0, "invoiced_line_count": 0}
    return out


async def build_sales_order_invoice_detail_lines(
    tenant_id: int,
    order_id: int,
    *,
    header_pushed: Decimal,
) -> List[Dict[str, Any]]:
    """销售订单直开销项：按行价税与头表已开票比例展示行占用（镜像采购订单）。"""
    from apps.kuaizhizao.models.sales_order import SalesOrder
    from apps.kuaizhizao.models.sales_order_item import SalesOrderItem

    order = await SalesOrder.get_or_none(
        tenant_id=tenant_id, id=int(order_id), deleted_at__isnull=True
    )
    if not order:
        return []
    items = await SalesOrderItem.filter(
        tenant_id=tenant_id,
        sales_order_id=int(order_id),
        deleted_at__isnull=True,
    ).order_by("id").all()
    if not items:
        return []

    header_gross = _q_money(order.total_amount or 0)
    pushed = _q_money(header_pushed)
    if pushed < 0:
        pushed = Decimal("0")

    lines: List[Dict[str, Any]] = []
    for idx, item in enumerate(items, start=1):
        item_id = int(item.id)
        line_gross = _q_money(item.total_amount or 0)
        if line_gross <= 0:
            continue
        tax_pct = Decimal(str(item.tax_rate or getattr(order, "tax_rate", 0) or 0))
        line_qty = _q_qty(item.order_quantity or 0)
        stored_unit = Decimal(str(item.unit_price or 0))
        if tax_pct > 0:
            rate_dec = tax_pct / Decimal("100")
            line_excl = _q_money(line_gross / (Decimal("1") + rate_dec))
        else:
            line_excl = line_gross
        if header_gross > 0 and pushed > 0:
            occupied = _q_money((line_gross / header_gross) * pushed)
        else:
            occupied = Decimal("0")
        max_push = _q_money(line_gross - occupied)
        if max_push < 0:
            max_push = Decimal("0")
        inv = enrich_standard_invoice_line_fields(
            line_excl=line_excl,
            tax_rate_percent=tax_pct,
            quantity=line_qty,
            stored_unit_price_excl=stored_unit if stored_unit > 0 else None,
            tax_amount=line_gross - line_excl,
        )
        max_push_qty = _derive_max_push_quantity(line_gross, max_push, line_qty)
        lines.append(
            {
                "line_no": idx,
                "sales_order_item_id": item_id,
                "purchase_receipt_item_id": item_id,
                "sales_order_id": int(order_id),
                "material_code": str(item.material_code or ""),
                "material_name": str(item.material_name or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(item.material_unit or ""),
                "quantity": float(line_qty),
                **inv,
                "occupied_amount": float(occupied),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(max_push_qty),
            }
        )
    return lines


async def build_invoice_detail_lines_from_receivable(
    tenant_id: int,
    receivable_id: int,
) -> Tuple[Optional[int], List[Dict[str, Any]]]:
    from apps.kuaizhizao.finance.models.receivable import Receivable

    receivable = await Receivable.get_or_none(
        tenant_id=tenant_id, id=int(receivable_id), deleted_at__isnull=True
    )
    if not receivable:
        return None, []
    delivery_id = resolve_sales_delivery_id_from_receivable(
        str(getattr(receivable, "source_type", "") or ""),
        getattr(receivable, "source_id", None),
    )
    if not delivery_id:
        return None, []
    lines = await build_sales_delivery_finance_detail_lines(tenant_id, delivery_id)
    return delivery_id, lines


_MAX_DELIVERIES_FOR_DETAIL_INVOICE_PULL_LINES = 500


def _sales_delivery_item_invoice_max_push(
    item: Any,
    occupied: Decimal,
) -> Optional[Tuple[Decimal, Decimal, Decimal]]:
    """行价税合计、可开票余额、出库数量（与 build_sales_delivery_finance_detail_lines 同源）。"""
    line_gross = _q_money(getattr(item, "total_amount", 0) or 0)
    if line_gross <= 0:
        return None
    occ = _q_money(occupied)
    max_push = _q_money(line_gross - occ)
    if max_push < 0:
        max_push = Decimal("0")
    line_qty = _q_qty(getattr(item, "delivery_quantity", 0) or 0)
    return line_gross, max_push, line_qty


async def batch_sales_delivery_invoice_occupied_amount_by_item(
    tenant_id: int,
    delivery_ids: Sequence[int],
) -> Dict[int, Dict[int, Decimal]]:
    """批量：出库单 × 明细行 开票占用金额（明细取单列表）。"""
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.sales_delivery_line_finance_occupancy import (
        SalesDeliveryLineFinanceOccupancy,
    )

    ids = [int(x) for x in delivery_ids if int(x) > 0]
    if not ids:
        return {}
    rows = (
        await SalesDeliveryLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            sales_delivery_id__in=ids,
            occupancy_kind="invoice",
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("amount"))
        .group_by("sales_delivery_id", "sales_delivery_item_id")
        .values("sales_delivery_id", "sales_delivery_item_id", "total")
    )
    out: Dict[int, Dict[int, Decimal]] = {did: {} for did in ids}
    for row in rows:
        did = int(row["sales_delivery_id"])
        iid = int(row["sales_delivery_item_id"])
        out.setdefault(did, {})[iid] = _q_money(row["total"])
    return out


async def batch_sales_delivery_invoice_occupied_qty_by_item(
    tenant_id: int,
    delivery_ids: Sequence[int],
) -> Dict[int, Dict[int, Decimal]]:
    """批量：出库单 × 明细行 开票占用数量。"""
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.sales_delivery_line_finance_occupancy import (
        SalesDeliveryLineFinanceOccupancy,
    )

    ids = [int(x) for x in delivery_ids if int(x) > 0]
    if not ids:
        return {}
    rows = (
        await SalesDeliveryLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            sales_delivery_id__in=ids,
            occupancy_kind="invoice",
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("quantity"))
        .group_by("sales_delivery_id", "sales_delivery_item_id")
        .values("sales_delivery_id", "sales_delivery_item_id", "total")
    )
    out: Dict[int, Dict[int, Decimal]] = {did: {} for did in ids}
    for row in rows:
        did = int(row["sales_delivery_id"])
        iid = int(row["sales_delivery_item_id"])
        out.setdefault(did, {})[iid] = _q_qty(row["total"])
    return out


async def list_sales_delivery_invoice_pull_line_candidates(
    tenant_id: int,
    *,
    skip: int = 0,
    limit: int = 20,
    keyword: Optional[str] = None,
    date_from: Any = None,
    date_to: Any = None,
) -> Dict[str, Any]:
    """明细销售开票取单：开口出库明细行（非出库单头）。"""
    from apps.kuaizhizao.finance.services.sales_invoice_service import SalesInvoiceService
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.services.document_recognition import (
        sales_delivery_direct_invoice_pull_block_reason,
    )
    from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter

    svc = SalesInvoiceService()
    query = SalesDelivery.filter(
        tenant_id=tenant_id,
        status__in=list(svc._SD_ELIGIBLE_STATUSES),
        deleted_at__isnull=True,
    )
    query = apply_pull_query_document_date_filter(
        query,
        field="delivery_time",
        kind="datetime",
        date_from=date_from,
        date_to=date_to,
    )
    kw = str(keyword or "").strip().lower()

    deliveries = await query.order_by("-created_at").limit(_MAX_DELIVERIES_FOR_DETAIL_INVOICE_PULL_LINES).all()
    if not deliveries:
        return {"data": [], "total": 0, "success": True}

    delivery_ids = [int(d.id) for d in deliveries]
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    items = await SalesDeliveryItem.filter(
        tenant_id=tenant_id,
        delivery_id__in=delivery_ids,
        deleted_at__isnull=True,
    ).order_by("delivery_id", "id").all()
    items_by_delivery: Dict[int, List[Any]] = {}
    for item in items:
        did = int(item.delivery_id)
        items_by_delivery.setdefault(did, []).append(item)

    occupied_by_delivery = await batch_sales_delivery_invoice_occupied_amount_by_item(
        tenant_id, delivery_ids
    )
    occupied_qty_by_delivery = await batch_sales_delivery_invoice_occupied_qty_by_item(
        tenant_id, delivery_ids
    )

    flat: List[Dict[str, Any]] = []
    for delivery in deliveries:
        did = int(delivery.id)
        ledger_block = sales_delivery_direct_invoice_pull_block_reason(delivery)
        customer_id = int(getattr(delivery, "customer_id", 0) or 0) or None
        customer_name = str(getattr(delivery, "customer_name", "") or "").strip()
        delivery_code = str(delivery.delivery_code or did)
        source_date = str(
            getattr(delivery, "delivery_time", "") or getattr(delivery, "created_at", "") or ""
        )
        occupied_by_item = occupied_by_delivery.get(did, {})
        occupied_qty_by_item = occupied_qty_by_delivery.get(did, {})
        for item in items_by_delivery.get(did, []):
            item_id = int(item.id)
            metrics = _sales_delivery_item_invoice_max_push(
                item, occupied_by_item.get(item_id, Decimal("0"))
            )
            if metrics is None:
                continue
            _gross, max_push_dec, line_qty = metrics
            if not _pull_line_keyword_matches(
                kw,
                doc_code=delivery_code,
                partner_name=customer_name,
                material_code=str(item.material_code or ""),
                material_name=str(item.material_name or ""),
                material_spec=getattr(item, "material_spec", None),
            ):
                continue
            max_push = float(max_push_dec)
            max_push_qty = _derive_max_push_quantity(
                _gross,
                max_push_dec,
                line_qty,
                invoiced_qty=occupied_qty_by_item.get(item_id),
            )
            occ = float(occupied_by_item.get(item_id, Decimal("0")))
            allowed = ledger_block is None and max_push > 0
            reason = ledger_block if ledger_block else (
                None if allowed else "sales_invoice.pull_from_sales_delivery.no_lines"
            )
            flat.append(
                {
                    "id": item_id,
                    "sales_delivery_item_id": item_id,
                    "sales_delivery_id": did,
                    "delivery_code": delivery_code,
                    "customer_id": customer_id,
                    "customer_name": customer_name,
                    "source_date": source_date,
                    "material_code": str(item.material_code or ""),
                    "material_name": str(item.material_name or ""),
                    "material_spec": getattr(item, "material_spec", None),
                    "quantity": float(line_qty),
                    "max_push_quantity": float(max_push_qty),
                    "invoiceable_amount": max_push,
                    "invoiced_amount": occ,
                    "occupied_amount": occ,
                    "max_push_amount": max_push,
                    "capabilities": {
                        "pull_sales_invoice": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )

    total = len(flat)
    page = flat[skip : skip + limit]
    return {"data": page, "total": total, "success": True}