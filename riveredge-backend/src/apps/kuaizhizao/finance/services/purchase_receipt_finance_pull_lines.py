"""
采购入库单加载应付/收票：行级可推余量与显式行选择校验。
"""

from __future__ import annotations

from decimal import Decimal
from collections.abc import Mapping
from typing import Any, Dict, List, Optional, Sequence, Tuple

from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
    PurchaseReceiptLineFinanceOccupancyService,
    _KIND_INVOICE,
    _KIND_PAYABLE,
    _q_money,
    _q_qty,
)
from apps.kuaizhizao.finance.constants.finance_source_types import PAYABLE_SOURCE_PURCHASE_RECEIPT
from infra.exceptions.exceptions import ValidationError

_PAYABLE_RECEIPT_SOURCE_TYPES = frozenset(
    {
        "purchase_receipt",
        "采购入库",
        "PurchaseReceipt",
        PAYABLE_SOURCE_PURCHASE_RECEIPT,
    }
)


def resolve_purchase_receipt_id_from_payable(source_type: str, source_id: Any) -> Optional[int]:
    st = str(source_type or "").strip()
    if source_id is None:
        return None
    if st not in _PAYABLE_RECEIPT_SOURCE_TYPES:
        return None
    rid = int(source_id)
    return rid if rid > 0 else None


def enrich_standard_invoice_line_fields(
    *,
    line_excl: Decimal,
    tax_rate_percent: Decimal,
    quantity: Decimal,
    stored_unit_price_excl: Optional[Decimal] = None,
    tax_amount: Optional[Decimal] = None,
) -> Dict[str, float]:
    """标准发票行：未税单价/金额 + 税率% + 税额（与票面明细列一致）。

    采购入库行必须传入已按数量×录入单价算出的税额，禁止在这里用未税再乘税率。
    """
    from apps.kuaizhizao.finance.services.purchase_settlement import quantize_money

    excl = quantize_money(line_excl)
    pct = Decimal(str(tax_rate_percent or 0))
    if tax_amount is None:
        raise ValidationError("采购入库取单行税额须由数量×录入单价拆分，禁止未税×税率")
    tax_amt = quantize_money(tax_amount)
    qty = Decimal(str(quantity or 0))
    if stored_unit_price_excl is not None and stored_unit_price_excl > 0:
        unit_excl = quantize_money(stored_unit_price_excl)
    elif qty > 0:
        unit_excl = quantize_money(excl / qty)
    else:
        unit_excl = excl
    return {
        "unit_price": float(unit_excl),
        "amount": float(excl),
        "tax_rate": float(pct),
        "tax_amount": float(tax_amt),
    }


def _kind_for_pull(occupancy_kind: str) -> str:
    k = str(occupancy_kind or "").strip()
    if k == "payable":
        return _KIND_PAYABLE
    if k == "invoice":
        return _KIND_INVOICE
    raise ValidationError(f"不支持的行占用类型: {occupancy_kind}")


async def _purchase_receipt_line_gross_by_item_id(
    tenant_id: int,
    receipt_id: int,
) -> Tuple[Any, List[Any], Dict[int, Decimal], Dict[int, Decimal], Dict[int, Any]]:
    """入库行未税与价税合计分摊（与 purchase_settlement / 应付上限同源）。"""
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        compute_purchase_receipt_line_settlement_amounts,
    )

    receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)
    items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        receipt_id=receipt_id,
        deleted_at__isnull=True,
    ).order_by("id").all()
    poi_ids = {
        int(i.purchase_order_item_id or 0)
        for i in items
        if int(i.purchase_order_item_id or 0) > 0
    }
    poi_by_id: Dict[int, Any] = {}
    if poi_ids:
        for poi in await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=list(poi_ids)):
            poi_by_id[int(poi.id)] = poi

    line_excl_by_id: Dict[int, Decimal] = {}
    line_gross_by_id: Dict[int, Decimal] = {}
    for item in items:
        if receipt is None:
            line_excl_by_id[int(item.id)] = Decimal("0.00")
            line_gross_by_id[int(item.id)] = Decimal("0.00")
            continue
        line_excl, _, line_gross = compute_purchase_receipt_line_settlement_amounts(
            receipt,
            item,
            poi_by_id,
        )
        line_excl_by_id[int(item.id)] = line_excl
        line_gross_by_id[int(item.id)] = line_gross

    return receipt, items, line_excl_by_id, line_gross_by_id, poi_by_id


def _compose_purchase_receipt_finance_detail_lines(
    receipt: Any,
    receipt_id: int,
    items: Sequence[Any],
    line_excl_by_id: Mapping[int, Decimal],
    line_gross_by_id: Mapping[int, Decimal],
    occupied: Mapping[int, Decimal],
    occupied_qty: Mapping[int, Decimal],
    poi_by_id: Mapping[int, Any],
) -> List[Dict[str, Any]]:
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        resolve_receipt_line_tax_rate_percent,
    )

    lines: List[Dict[str, Any]] = []
    for idx, item in enumerate(items, start=1):
        if bool(getattr(item, "invoice_receipt_complete", False)):
            continue
        item_id = int(item.id)
        line_excl = line_excl_by_id.get(item_id, Decimal("0"))
        line_gross = line_gross_by_id.get(item_id, Decimal("0"))
        occ = occupied.get(item_id, Decimal("0"))
        occ_qty = _q_qty(occupied_qty.get(item_id, Decimal("0")))
        max_push = _q_money(line_gross - occ)
        if max_push <= 0:
            continue
        line_qty = _q_qty(item.receipt_quantity or 0)
        stored_unit = Decimal(str(item.unit_price or 0))
        poi_id = int(item.purchase_order_item_id or 0) or None
        tax_pct = (
            resolve_receipt_line_tax_rate_percent(
                receipt=receipt,
                purchase_order_item_id=poi_id,
                poi_by_id=poi_by_id,
                receipt_line=item,
            )
            if receipt is not None
            else Decimal("0")
        )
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
            invoiced_qty=occ_qty,
        )

        gross_f = float(line_gross)
        unit_incl = float(_q_money(line_gross / line_qty)) if line_qty > 0 else gross_f
        receipt_code = ""
        if receipt is not None:
            receipt_code = str(
                getattr(receipt, "receipt_code", None)
                or getattr(receipt, "code", None)
                or "",
            ).strip()
        lines.append(
            {
                "line_no": idx,
                "purchase_receipt_item_id": int(item.id),
                "purchase_receipt_id": int(receipt_id),
                "source_doc_code": receipt_code,
                "material_code": str(item.material_code or ""),
                "material_name": str(item.material_name or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(item.material_unit or ""),
                "quantity": float(line_qty),
                "invoiced_quantity": float(occ_qty),
                **inv,
                "gross_amount": gross_f,
                "source_unit_price_incl": unit_incl,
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


async def batch_build_purchase_receipt_finance_detail_lines(
    tenant_id: int,
    receipt_ids: Sequence[int],
    occupancy_kind: str,
    *,
    skip_detail_invoice_occupancy_sync: bool = False,
) -> Dict[int, List[Dict[str, Any]]]:
    """多张入库单一次加载结算与占用，供多源 pull-preview 使用。"""
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        _batch_purchase_receipt_settlement_rollup_context,
    )

    ids = [int(x) for x in receipt_ids if int(x) > 0]
    if not ids:
        return {}

    kind = _kind_for_pull(occupancy_kind)
    if kind == _KIND_INVOICE and not skip_detail_invoice_occupancy_sync:
        from apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy import (
            ensure_receipt_detail_invoice_occupancy_qty,
        )

        for rid in ids:
            await ensure_receipt_detail_invoice_occupancy_qty(tenant_id, rid)

    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=ids,
        deleted_at__isnull=True,
    ).all()
    if not receipts:
        return {}

    receipt_by_id, items_by_receipt, line_excl, line_gross = await batch_purchase_receipt_line_settlement_maps(
        tenant_id, receipts
    )
    _, _, poi_by_id, _, _ = await _batch_purchase_receipt_settlement_rollup_context(
        tenant_id, receipts
    )

    if kind == _KIND_INVOICE:
        occupied_by_receipt = await batch_purchase_receipt_invoice_occupied_amount_by_item(
            tenant_id, ids
        )
        occupied_qty_by_receipt = await batch_purchase_receipt_invoice_occupied_qty_by_item(
            tenant_id, ids
        )
    else:
        svc = PurchaseReceiptLineFinanceOccupancyService()
        occupied_by_receipt = {}
        occupied_qty_by_receipt = {}
        for rid in ids:
            occupied_by_receipt[rid] = await svc._sum_occupied_by_item(tenant_id, rid, kind)
            occupied_qty_by_receipt[rid] = await svc._sum_occupied_qty_by_item(
                tenant_id, rid, kind
            )

    out: Dict[int, List[Dict[str, Any]]] = {}
    for rid in ids:
        receipt = receipt_by_id.get(rid)
        if receipt is None:
            continue
        items = items_by_receipt.get(rid, [])
        out[rid] = _compose_purchase_receipt_finance_detail_lines(
            receipt,
            rid,
            items,
            line_excl.get(rid, {}),
            line_gross.get(rid, {}),
            occupied_by_receipt.get(rid, {}),
            occupied_qty_by_receipt.get(rid, {}),
            poi_by_id,
        )
    return out


async def build_purchase_receipt_finance_detail_lines(
    tenant_id: int,
    receipt_id: int,
    occupancy_kind: str,
    *,
    skip_detail_invoice_occupancy_sync: bool = False,
) -> List[Dict[str, Any]]:
    kind = _kind_for_pull(occupancy_kind)
    if kind == _KIND_INVOICE and not skip_detail_invoice_occupancy_sync:
        from apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy import (
            ensure_receipt_detail_invoice_occupancy_qty,
        )

        await ensure_receipt_detail_invoice_occupancy_qty(tenant_id, int(receipt_id))

    receipt, items, line_excl_by_id, line_gross_by_id, poi_by_id = await _purchase_receipt_line_gross_by_item_id(
        tenant_id, receipt_id
    )
    svc = PurchaseReceiptLineFinanceOccupancyService()
    occupied = await svc._sum_occupied_by_item(tenant_id, receipt_id, kind)
    occupied_qty = await svc._sum_occupied_qty_by_item(tenant_id, receipt_id, kind)
    if receipt is None:
        return []
    return _compose_purchase_receipt_finance_detail_lines(
        receipt,
        int(receipt_id),
        items,
        line_excl_by_id,
        line_gross_by_id,
        occupied,
        occupied_qty,
        poi_by_id,
    )


async def batch_purchase_receipt_invoice_line_stats(
    tenant_id: int,
    receipts: Sequence[Any],
) -> Dict[int, Dict[str, int]]:
    """取单列表：明细行数、已收票占用行数（批量，避免 N+1）。

    行数只读入库明细与占用台账，禁止为计数去加载结算 rollup / 采购订单。
    """
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy import (
        PurchaseReceiptLineFinanceOccupancy,
    )
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    if not receipts:
        return {}
    receipt_ids = [
        int(getattr(r, "id", 0) or 0) for r in receipts if int(getattr(r, "id", 0) or 0) > 0
    ]
    if not receipt_ids:
        return {}

    item_rows = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        receipt_id__in=receipt_ids,
        deleted_at__isnull=True,
    ).values("id", "receipt_id", "invoice_receipt_complete")
    items_by_receipt: Dict[int, list] = {}
    for row in item_rows:
        items_by_receipt.setdefault(int(row["receipt_id"]), []).append(row)

    occ_rows = (
        await PurchaseReceiptLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            purchase_receipt_id__in=receipt_ids,
            occupancy_kind=_KIND_INVOICE,
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("amount"))
        .group_by("purchase_receipt_id", "purchase_receipt_item_id")
        .values("purchase_receipt_id", "purchase_receipt_item_id", "total")
    )
    occ_positive_item_ids: Dict[int, set[int]] = {}
    for row in occ_rows:
        amt = _q_money(row["total"])
        if amt <= Decimal("0"):
            continue
        rid = int(row["purchase_receipt_id"])
        iid = int(row["purchase_receipt_item_id"])
        occ_positive_item_ids.setdefault(rid, set()).add(iid)

    out: Dict[int, Dict[str, int]] = {}
    for rid in receipt_ids:
        items = items_by_receipt.get(rid, [])
        invoiced = occ_positive_item_ids.get(rid, set())
        complete_ids = {
            int(it["id"]) for it in items if bool(it.get("invoice_receipt_complete"))
        }
        out[rid] = {
            "detail_line_count": len(items),
            "invoiced_line_count": sum(
                1
                for it in items
                if int(it["id"]) in invoiced or int(it["id"]) in complete_ids
            ),
        }
    return out


async def batch_purchase_receipt_invoice_occupied_incl_totals(
    tenant_id: int,
    receipt_ids: Sequence[int],
) -> Dict[int, Decimal]:
    """取单列表：按入库单汇总行级收票占用价税合计（明细收票真源）。"""
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy import (
        PurchaseReceiptLineFinanceOccupancy,
    )

    ids = [int(x) for x in receipt_ids if int(x) > 0]
    if not ids:
        return {}
    rows = (
        await PurchaseReceiptLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            purchase_receipt_id__in=ids,
            occupancy_kind=_KIND_INVOICE,
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("amount"))
        .group_by("purchase_receipt_id")
        .values("purchase_receipt_id", "total")
    )
    out: Dict[int, Decimal] = {rid: Decimal("0") for rid in ids}
    for row in rows:
        rid = int(row["purchase_receipt_id"])
        out[rid] = _q_money(row["total"])
    return out


async def batch_purchase_order_invoice_line_stats(
    tenant_id: int,
    orders: Sequence[Any],
    pushed_by_order_id: Mapping[int, Decimal],
) -> Dict[int, Dict[str, int]]:
    """采购订单直开具单列表：明细行数、已全部开完的行数（按头额比例分摊）。"""
    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        purchase_order_settlement_gross,
        quantize_money,
        resolve_purchase_line_tax_rate_percent,
    )
    from apps.kuaizhizao.utils.document_line_amounts import calc_document_line_amounts

    if not orders:
        return {}
    order_ids = [int(o.id) for o in orders]
    items = await PurchaseOrderItem.filter(
        tenant_id=tenant_id,
        order_id__in=order_ids,
        deleted_at__isnull=True,
    ).all()
    by_order: Dict[int, List[Any]] = {}
    for item in items:
        by_order.setdefault(int(item.order_id), []).append(item)

    out: Dict[int, Dict[str, int]] = {}
    for order in orders:
        oid = int(order.id)
        pushed = _q_money(pushed_by_order_id.get(oid, Decimal("0")))
        header_gross = purchase_order_settlement_gross(order)
        header_price_type = str(getattr(order, "price_type", None) or "tax_exclusive")
        detail = 0
        invoiced = 0
        for item in by_order.get(oid, []):
            line_qty = _q_qty(getattr(item, "ordered_quantity", 0) or 0)
            stored_unit = Decimal(str(getattr(item, "unit_price", 0) or 0))
            display_raw = getattr(item, "display_unit_price", None)
            tax_pct = resolve_purchase_line_tax_rate_percent(
                line_tax_rate=getattr(item, "tax_rate", None),
                header_tax_rate=getattr(order, "tax_rate", None),
            )
            if (
                header_price_type == "tax_inclusive"
                and display_raw is not None
                and Decimal(str(display_raw or 0)) > 0
                and line_qty > 0
            ):
                _, _, line_gross = calc_document_line_amounts(
                    line_qty,
                    Decimal(str(display_raw)),
                    tax_pct,
                    "tax_inclusive",
                )
            elif line_qty > 0 and stored_unit > 0:
                _, _, line_gross = calc_document_line_amounts(
                    line_qty,
                    stored_unit,
                    tax_pct,
                    "tax_exclusive",
                )
            else:
                line_gross = Decimal("0")
            line_gross = quantize_money(line_gross)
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


async def batch_payable_invoice_line_stats(
    tenant_id: int,
    payables: Sequence[Any],
) -> Dict[int, Dict[str, int]]:
    """应付单取单：透传关联采购入库的行统计。"""
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

    if not payables:
        return {}
    receipt_id_by_payable: Dict[int, int] = {}
    receipt_ids: set[int] = set()
    for payable in payables:
        pid = int(payable.id)
        receipt_id = resolve_purchase_receipt_id_from_payable(
            str(getattr(payable, "source_type", "") or ""),
            getattr(payable, "source_id", None),
        )
        if not receipt_id:
            continue
        receipt_id_by_payable[pid] = int(receipt_id)
        receipt_ids.add(int(receipt_id))

    if not receipt_ids:
        return {int(p.id): {"detail_line_count": 0, "invoiced_line_count": 0} for p in payables}

    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=list(receipt_ids),
        deleted_at__isnull=True,
    ).all()
    receipt_stats = await batch_purchase_receipt_invoice_line_stats(tenant_id, receipts)
    stats_by_receipt = {int(r.id): receipt_stats.get(int(r.id), {}) for r in receipts}

    out: Dict[int, Dict[str, int]] = {}
    for payable in payables:
        pid = int(payable.id)
        rid = receipt_id_by_payable.get(pid)
        if rid and rid in stats_by_receipt:
            st = stats_by_receipt[rid]
            out[pid] = {
                "detail_line_count": int(st.get("detail_line_count") or 0),
                "invoiced_line_count": int(st.get("invoiced_line_count") or 0),
            }
        else:
            out[pid] = {"detail_line_count": 0, "invoiced_line_count": 0}
    return out


async def batch_payable_receipt_invoice_occupied_incl(
    tenant_id: int,
    payables: Sequence[Any],
) -> Dict[int, Decimal]:
    """应付单取单：关联采购入库的收票占用价税合计（与已开行数同源）。"""
    if not payables:
        return {}
    receipt_id_by_payable: Dict[int, int] = {}
    receipt_ids: set[int] = set()
    for payable in payables:
        pid = int(payable.id)
        receipt_id = resolve_purchase_receipt_id_from_payable(
            str(getattr(payable, "source_type", "") or ""),
            getattr(payable, "source_id", None),
        )
        if not receipt_id:
            continue
        receipt_id_by_payable[pid] = int(receipt_id)
        receipt_ids.add(int(receipt_id))
    if not receipt_ids:
        return {int(p.id): Decimal("0") for p in payables}
    by_receipt = await batch_purchase_receipt_invoice_occupied_incl_totals(
        tenant_id, sorted(receipt_ids)
    )
    out: Dict[int, Decimal] = {int(p.id): Decimal("0") for p in payables}
    for pid, rid in receipt_id_by_payable.items():
        out[pid] = _q_money(by_receipt.get(rid, Decimal("0")))
    return out


async def build_slices_from_pull_receipt_line_selections(
    tenant_id: int,
    receipt_id: int,
    occupancy_kind: str,
    selections: Sequence[Any],
    *,
    header_amount: Decimal,
    max_push_by_item: Optional[Dict[int, Decimal]] = None,
) -> List[Tuple[int, Decimal, Decimal]]:
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    if not selections:
        raise ValidationError("请选择至少一行入库明细")

    kind = _kind_for_pull(occupancy_kind)
    if max_push_by_item is not None:
        max_by_item = {int(k): _q_money(v) for k, v in max_push_by_item.items()}
    else:
        detail = await build_purchase_receipt_finance_detail_lines(
            tenant_id,
            receipt_id,
            kind,
            skip_detail_invoice_occupancy_sync=True,
        )
        max_by_item = {
            int(d["purchase_receipt_item_id"]): _q_money(d["max_push_amount"]) for d in detail
        }

    item_ids = [
        int(i)
        for i in await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=receipt_id,
            deleted_at__isnull=True,
        ).values_list("id", flat=True)
    ]
    valid_ids = set(item_ids)

    slices: List[Tuple[int, Decimal, Decimal]] = []
    total_sel = Decimal("0")
    seen: set[int] = set()

    for raw in selections:
        sel_qty: Decimal | None = None
        if hasattr(raw, "purchase_receipt_item_id"):
            item_id = int(raw.purchase_receipt_item_id)
            amt = _q_money(raw.amount)
            if hasattr(raw, "quantity") and raw.quantity is not None:
                sel_qty = _q_qty(raw.quantity)
        elif isinstance(raw, dict):
            item_id = int(raw["purchase_receipt_item_id"])
            amt = _q_money(raw["amount"])
            if raw.get("quantity") is not None:
                sel_qty = _q_qty(raw["quantity"])
        else:
            raise ValidationError("行选择格式无效")

        if item_id in seen:
            raise ValidationError("同一入库行不可重复选择")
        seen.add(item_id)

        if item_id not in valid_ids:
            raise ValidationError(f"入库明细 {item_id} 不属于该入库单")

        cap = max_by_item.get(item_id, Decimal("0"))
        if amt <= 0:
            raise ValidationError("行应付/开票金额须大于 0")
        if amt > cap:
            raise ValidationError(f"行 {item_id} 金额 {amt} 超过可分摊上限 {cap}")

        item = await PurchaseReceiptItem.get_or_none(
            tenant_id=tenant_id, id=item_id, deleted_at__isnull=True
        )
        if not item:
            raise ValidationError(f"入库明细不存在: {item_id}")

        line_qty = _q_qty(item.receipt_quantity or 0)
        if sel_qty is not None:
            take_qty = sel_qty
            if take_qty <= 0:
                raise ValidationError(f"行 {item_id} 开票数量须大于 0")
            if line_qty > 0 and take_qty > line_qty:
                raise ValidationError(f"行 {item_id} 开票数量超过入库数量")
        elif line_qty > 0 and cap > 0 and amt >= cap - Decimal("0.01"):
            take_qty = line_qty
        elif line_qty > 0 and cap <= 0:
            take_qty = line_qty
        else:
            raise ValidationError(f"行 {item_id} 须指定开票数量")

        slices.append((item_id, take_qty, amt))
        total_sel += amt

    header = _q_money(header_amount)
    if abs(total_sel - header) > _q_money("0.01"):
        raise ValidationError(
            f"所选入库行金额合计 {total_sel} 与单据金额 {header} 不一致"
        )
    return slices


async def build_purchase_order_invoice_detail_lines(
    tenant_id: int,
    order_id: int,
    *,
    header_pushed: Decimal,
) -> List[Dict[str, Any]]:
    """采购订单直开进项发票：行价税与 calc_document_line_amounts 同源，并按已开票头额比例展示行占用。"""
    from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        purchase_order_settlement_gross,
        quantize_money,
        resolve_purchase_line_tax_rate_percent,
    )
    from apps.kuaizhizao.utils.document_line_amounts import calc_document_line_amounts

    order = await PurchaseOrder.get_or_none(
        tenant_id=tenant_id, id=int(order_id), deleted_at__isnull=True
    )
    if not order:
        return []
    items = await PurchaseOrderItem.filter(
        tenant_id=tenant_id,
        order_id=int(order_id),
        deleted_at__isnull=True,
    ).order_by("id").all()
    if not items:
        return []

    header_gross = purchase_order_settlement_gross(order)
    pushed = _q_money(header_pushed)
    if pushed < 0:
        pushed = Decimal("0")

    header_price_type = str(getattr(order, "price_type", None) or "tax_exclusive")
    lines: List[Dict[str, Any]] = []
    for idx, item in enumerate(items, start=1):
        line_qty = _q_qty(getattr(item, "ordered_quantity", 0) or 0)
        stored_unit = Decimal(str(getattr(item, "unit_price", 0) or 0))
        display_raw = getattr(item, "display_unit_price", None)
        tax_pct = resolve_purchase_line_tax_rate_percent(
            line_tax_rate=getattr(item, "tax_rate", None),
            header_tax_rate=getattr(order, "tax_rate", None),
        )
        if (
            header_price_type == "tax_inclusive"
            and display_raw is not None
            and Decimal(str(display_raw or 0)) > 0
            and line_qty > 0
        ):
            line_excl, line_tax, line_gross = calc_document_line_amounts(
                line_qty,
                Decimal(str(display_raw)),
                tax_pct,
                "tax_inclusive",
            )
        elif line_qty > 0 and stored_unit > 0:
            line_excl, line_tax, line_gross = calc_document_line_amounts(
                line_qty,
                stored_unit,
                tax_pct,
                "tax_exclusive",
            )
        else:
            line_excl = line_tax = line_gross = Decimal("0")
        line_excl = quantize_money(line_excl)
        line_gross = quantize_money(line_gross)
        if header_gross > 0 and pushed > 0:
            occupied = _q_money((line_gross / header_gross) * pushed)
        else:
            occupied = Decimal("0")
        max_push = _q_money(line_gross - occupied)
        if max_push <= 0:
            continue
        inv = enrich_standard_invoice_line_fields(
            line_excl=line_excl,
            tax_rate_percent=tax_pct,
            quantity=line_qty,
            stored_unit_price_excl=stored_unit if stored_unit > 0 else None,
            tax_amount=line_gross - line_excl,
        )
        item_id = int(item.id)
        lines.append(
            {
                "line_no": idx,
                "purchase_order_item_id": item_id,
                "purchase_receipt_item_id": item_id,
                "material_code": str(getattr(item, "material_code", "") or ""),
                "material_name": str(getattr(item, "material_name", "") or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(getattr(item, "unit", "") or ""),
                "quantity": float(line_qty),
                **inv,
                "occupied_amount": float(occupied),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(line_qty),
            }
        )
    return lines


async def build_invoice_detail_lines_from_payable(
    tenant_id: int,
    payable_id: int,
) -> tuple[Optional[int], List[Dict[str, Any]]]:
    """从应付单解析入库单，并按应付行占用生成收票可选明细（可推上限受应付行与行已收票约束）。"""
    from apps.kuaizhizao.finance.models.payable import Payable
    from apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy import (
        PurchaseReceiptLineFinanceOccupancy,
    )
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    payable = await Payable.get_or_none(
        tenant_id=tenant_id, id=int(payable_id), deleted_at__isnull=True
    )
    if not payable:
        return None, []

    receipt_id = resolve_purchase_receipt_id_from_payable(
        str(getattr(payable, "source_type", "") or ""),
        getattr(payable, "source_id", None),
    )
    if not receipt_id:
        return None, []

    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        resolve_receipt_line_tax_rate_percent,
    )

    _, _all_items, line_excl_by_id, line_gross_by_id, _poi_by_id = await _purchase_receipt_line_gross_by_item_id(
        tenant_id, receipt_id
    )
    receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)

    base_rows = await PurchaseReceiptLineFinanceOccupancy.filter(
        tenant_id=tenant_id,
        occupancy_kind=_KIND_PAYABLE,
        target_doc_type="Payable",
        target_doc_id=int(payable_id),
        deleted_at__isnull=True,
    ).order_by("purchase_receipt_item_id").all()

    if not base_rows:
        lines = await build_purchase_receipt_finance_detail_lines(
            tenant_id, receipt_id, "invoice"
        )
        return receipt_id, lines

    svc = PurchaseReceiptLineFinanceOccupancyService()
    invoice_occupied = await svc._sum_occupied_by_item(tenant_id, receipt_id, _KIND_INVOICE)
    invoice_occupied_qty = await svc._sum_occupied_qty_by_item(
        tenant_id, receipt_id, _KIND_INVOICE
    )
    item_ids = [int(r.purchase_receipt_item_id) for r in base_rows]
    items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        id__in=item_ids,
        deleted_at__isnull=True,
    ).all()
    item_by_id = {int(i.id): i for i in items}
    poi_ids = {
        int(i.purchase_order_item_id or 0)
        for i in items
        if int(i.purchase_order_item_id or 0) > 0
    }
    poi_by_id: Dict[int, Any] = {}
    if poi_ids:
        for poi in await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=list(poi_ids)):
            poi_by_id[int(poi.id)] = poi

    lines: List[Dict[str, Any]] = []
    for idx, row in enumerate(base_rows, start=1):
        item_id = int(row.purchase_receipt_item_id)
        item = item_by_id.get(item_id)
        if not item:
            continue
        line_excl = line_excl_by_id.get(item_id, Decimal("0"))
        line_gross = line_gross_by_id.get(item_id, Decimal("0"))
        occ_inv = invoice_occupied.get(item_id, Decimal("0"))
        occ_qty = _q_qty(invoice_occupied_qty.get(item_id, Decimal("0")))
        payable_slice = _q_money(row.amount)
        line_remain = _q_money(line_gross - occ_inv)
        if line_remain < 0:
            line_remain = Decimal("0")
        max_push = payable_slice if payable_slice <= line_remain else line_remain
        if max_push <= 0:
            continue
        line_qty = _q_qty(item.receipt_quantity or 0)
        stored_unit = Decimal(str(item.unit_price or 0))
        poi_id = int(item.purchase_order_item_id or 0) or None
        tax_pct = (
            resolve_receipt_line_tax_rate_percent(
                receipt=receipt,
                purchase_order_item_id=poi_id,
                poi_by_id=poi_by_id,
                receipt_line=item,
            )
            if receipt is not None
            else Decimal("0")
        )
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
            invoiced_qty=invoice_occupied_qty.get(item_id),
        )

        lines.append(
            {
                "line_no": idx,
                "purchase_receipt_item_id": item_id,
                "purchase_receipt_id": int(receipt_id),
                "source_doc_code": str(getattr(receipt, "receipt_code", None) or receipt_id)
                if receipt is not None
                else str(receipt_id),
                "material_code": str(item.material_code or ""),
                "material_name": str(item.material_name or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(item.material_unit or ""),
                "quantity": float(line_qty),
                "invoiced_quantity": float(occ_qty),
                **inv,
                "occupied_amount": float(occ_inv),
                "payable_line_amount": float(payable_slice),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(max_push_qty),
            }
        )
    return receipt_id, lines


async def build_outsource_order_receipt_invoice_detail_lines(
    tenant_id: int,
    batch_id: int,
) -> List[Dict[str, Any]]:
    """工序委外收货批次：单条明细行（与 preview item_id 同为 batch_id）。"""
    from decimal import Decimal

    from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
        PurchaseInvoicePullService,
    )
    from apps.kuaizhizao.models.outsource_order import OutsourceOrder
    from apps.kuaizhizao.models.outsource_order_receipt import OutsourceOrderReceipt

    batch = await OutsourceOrderReceipt.get_or_none(
        tenant_id=tenant_id, id=int(batch_id), deleted_at__isnull=True
    )
    if not batch:
        return []
    if bool(getattr(batch, "invoice_receipt_complete", False)):
        return []
    order = await OutsourceOrder.get_or_none(
        tenant_id=tenant_id,
        id=int(batch.outsource_order_id),
        deleted_at__isnull=True,
    )
    if not order:
        return []

    svc = PurchaseInvoicePullService()
    gross = await svc.outsource_order_receipt_settlement_gross(tenant_id, int(batch_id))
    code = f"{order.code}-{batch.id}"
    pushed_map = await svc._sum_pushed_totals_by_source(
        tenant_id,
        "outsource_order_receipt",
        [int(batch_id)],
        {int(batch_id): code},
    )
    pushed = pushed_map.get(int(batch_id), Decimal("0"))
    remaining = _q_money(gross - pushed)
    if remaining <= 0:
        return []

    qual = _q_qty(batch.qualified_quantity or 0)
    unit_price = Decimal(str(order.unit_price or 0))
    line_excl = remaining
    if qual > 0 and unit_price > 0:
        unit_excl = _q_money(unit_price)
    else:
        unit_excl = remaining if qual <= 0 else _q_money(remaining / qual)

    inv = enrich_standard_invoice_line_fields(
        line_excl=line_excl,
        tax_rate_percent=Decimal("0"),
        quantity=qual if qual > 0 else Decimal("1"),
        stored_unit_price_excl=unit_excl,
        tax_amount=Decimal("0"),
    )

    return [
        {
            "line_no": 1,
            "purchase_receipt_item_id": int(batch_id),
            "outsource_order_receipt_id": int(batch_id),
            "material_code": str(order.operation_code or ""),
            "material_name": str(order.operation_name or order.code or ""),
            "material_spec": None,
            "unit": "工序",
            "quantity": float(qual if qual > 0 else 1),
            **inv,
            "occupied_amount": float(pushed),
            "payable_line_amount": float(remaining),
            "max_push_amount": float(remaining),
            "max_push_quantity": float(remaining),
        }
    ]


def _derive_max_push_quantity(
    line_gross: Decimal,
    max_push: Decimal,
    line_qty: Decimal,
    *,
    invoiced_qty: Decimal | None = None,
) -> Decimal:
    """可开票数量 = 入库数量 − 已收票占用数量；不按剩余金额比例反算件数。"""
    _ = line_gross
    if line_qty <= 0 or max_push <= 0:
        return Decimal("0")
    inv = _q_qty(invoiced_qty or 0)
    return _q_qty(max(line_qty - inv, Decimal("0")))


def _pull_line_keyword_matches(
    kw: str,
    *,
    doc_code: str,
    partner_name: str,
    material_code: str,
    material_name: str,
    material_spec: Any,
) -> bool:
    if not kw:
        return True
    haystack = " ".join(
        [
            doc_code,
            partner_name,
            material_code,
            material_name,
            str(material_spec or ""),
        ]
    ).lower()
    return kw in haystack


async def batch_purchase_receipt_invoice_occupied_amount_by_item(
    tenant_id: int,
    receipt_ids: Sequence[int],
) -> Dict[int, Dict[int, Decimal]]:
    """批量：入库单 × 明细行 收票占用金额（明细取单列表）。"""
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy import (
        PurchaseReceiptLineFinanceOccupancy,
    )

    ids = [int(x) for x in receipt_ids if int(x) > 0]
    if not ids:
        return {}
    rows = (
        await PurchaseReceiptLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            purchase_receipt_id__in=ids,
            occupancy_kind=_KIND_INVOICE,
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("amount"))
        .group_by("purchase_receipt_id", "purchase_receipt_item_id")
        .values("purchase_receipt_id", "purchase_receipt_item_id", "total")
    )
    out: Dict[int, Dict[int, Decimal]] = {rid: {} for rid in ids}
    for row in rows:
        rid = int(row["purchase_receipt_id"])
        iid = int(row["purchase_receipt_item_id"])
        out.setdefault(rid, {})[iid] = _q_money(row["total"])
    return out


async def batch_purchase_receipt_invoice_occupied_qty_by_item(
    tenant_id: int,
    receipt_ids: Sequence[int],
) -> Dict[int, Dict[int, Decimal]]:
    """批量：入库单 × 明细行 收票占用数量（明细取单列表）。"""
    from tortoise.functions import Sum

    from apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy import (
        PurchaseReceiptLineFinanceOccupancy,
    )

    ids = [int(x) for x in receipt_ids if int(x) > 0]
    if not ids:
        return {}
    rows = (
        await PurchaseReceiptLineFinanceOccupancy.filter(
            tenant_id=tenant_id,
            purchase_receipt_id__in=ids,
            occupancy_kind=_KIND_INVOICE,
            deleted_at__isnull=True,
        )
        .annotate(total=Sum("quantity"))
        .group_by("purchase_receipt_id", "purchase_receipt_item_id")
        .values("purchase_receipt_id", "purchase_receipt_item_id", "total")
    )
    out: Dict[int, Dict[int, Decimal]] = {rid: {} for rid in ids}
    for row in rows:
        rid = int(row["purchase_receipt_id"])
        iid = int(row["purchase_receipt_item_id"])
        out.setdefault(rid, {})[iid] = _q_qty(row["total"])
    return out


async def batch_purchase_receipt_line_settlement_maps(
    tenant_id: int,
    receipts: Sequence[Any],
) -> Tuple[
    Dict[int, Any],
    Dict[int, List[Any]],
    Dict[int, Dict[int, Decimal]],
    Dict[int, Dict[int, Decimal]],
]:
    """批量按行未税/价税（与 build_purchase_receipt_finance_detail_lines 同源）。"""
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        _batch_purchase_receipt_settlement_rollup_context,
        compute_purchase_receipt_line_settlement_amounts,
    )

    if not receipts:
        return {}, {}, {}, {}
    (
        receipt_by_id,
        items_by_receipt,
        poi_by_id,
        _purchase_order_by_id,
        _amount_places,
    ) = await _batch_purchase_receipt_settlement_rollup_context(tenant_id, receipts)
    excl_out: Dict[int, Dict[int, Decimal]] = {}
    gross_out: Dict[int, Dict[int, Decimal]] = {}
    for rid, items in items_by_receipt.items():
        receipt = receipt_by_id.get(rid)
        excl_map: Dict[int, Decimal] = {}
        gross_map: Dict[int, Decimal] = {}
        for item in items:
            line_excl, _, line_gross = compute_purchase_receipt_line_settlement_amounts(
                receipt,
                item,
                poi_by_id,
            )
            iid = int(item.id)
            excl_map[iid] = line_excl
            gross_map[iid] = line_gross
        excl_out[rid] = excl_map
        gross_out[rid] = gross_map
    return receipt_by_id, items_by_receipt, excl_out, gross_out


def _purchase_receipt_invoice_pull_line_row(
    *,
    receipt: Any,
    item: Any,
    item_id: int,
    rid: int,
    line_gross: Decimal,
    occ: Decimal,
    max_push_dec: Decimal,
    line_qty: Decimal,
    max_push_qty: Decimal,
    ledger_block: Optional[str],
) -> Dict[str, Any]:
    supplier_id = int(getattr(receipt, "supplier_id", 0) or 0) or None
    supplier_name = str(getattr(receipt, "supplier_name", "") or "").strip()
    receipt_code = str(receipt.receipt_code or rid)
    source_date = str(
        getattr(receipt, "receipt_time", "") or getattr(receipt, "created_at", "") or ""
    )
    max_push = float(max_push_dec)
    allowed = ledger_block is None and max_push > 0
    reason = ledger_block if ledger_block else (
        None if allowed else "purchase_invoice.pull_from_purchase_receipt.no_lines"
    )
    return {
        "id": item_id,
        "purchase_receipt_item_id": item_id,
        "purchase_receipt_id": rid,
        "receipt_code": receipt_code,
        "supplier_id": supplier_id,
        "supplier_name": supplier_name,
        "source_date": source_date,
        "material_code": str(item.material_code or ""),
        "material_name": str(item.material_name or ""),
        "material_spec": getattr(item, "material_spec", None),
        "quantity": float(line_qty),
        "max_push_quantity": float(max_push_qty),
        "invoiceable_amount": max_push,
        "invoiced_amount": float(occ),
        "occupied_amount": float(occ),
        "max_push_amount": max_push,
        "capabilities": {
            "pull_purchase_invoice": {
                "allowed": allowed,
                "reason": reason,
            }
        },
    }


async def list_purchase_receipt_invoice_pull_line_candidates(
    tenant_id: int,
    *,
    skip: int = 0,
    limit: int = 20,
    keyword: Optional[str] = None,
    date_from: Any = None,
    date_to: Any = None,
    pullable_only: bool = False,
    include_total: bool = True,
) -> Dict[str, Any]:
    """明细采购收票取单：未收完的入库明细行，数据库分页后再结算当前页。"""
    from datetime import timedelta

    from tortoise import Tortoise

    from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
        PurchaseInvoicePullService,
    )
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
    from apps.kuaizhizao.services.document_recognition import (
        purchase_receipt_direct_invoice_pull_block_reason,
    )
    from core.utils.timezone_utils import site_day_bounds_utc

    svc = PurchaseInvoicePullService()
    where = [
        "i.tenant_id = $1",
        "i.deleted_at IS NULL",
        "i.invoice_receipt_complete = FALSE",
        "r.tenant_id = $1",
        "r.deleted_at IS NULL",
        "r.status = ANY($2::text[])",
    ]
    params: List[Any] = [int(tenant_id), list(svc._PR_ELIGIBLE_STATUSES)]
    placeholder = 3

    if date_from is not None:
        start_utc, _end = site_day_bounds_utc(date_from)
        where.append(f"r.receipt_time >= ${placeholder}")
        params.append(start_utc)
        placeholder += 1
    if date_to is not None:
        _start, end_exclusive = site_day_bounds_utc(date_to + timedelta(days=1))
        where.append(f"r.receipt_time < ${placeholder}")
        params.append(end_exclusive)
        placeholder += 1

    kw = str(keyword or "").strip()
    if kw:
        where.append(
            "("
            f"r.receipt_code ILIKE ${placeholder} "
            f"OR r.supplier_name ILIKE ${placeholder} "
            f"OR i.material_code ILIKE ${placeholder} "
            f"OR i.material_name ILIKE ${placeholder} "
            f"OR COALESCE(i.material_spec, '') ILIKE ${placeholder}"
            ")"
        )
        params.append(f"%{kw}%")
        placeholder += 1

    if pullable_only:
        where.append("r.payable_recognition IS DISTINCT FROM 'on_partner_statement'")

    where_sql = " AND ".join(where)
    from_sql = (
        "FROM apps_kuaizhizao_purchase_receipt_items i "
        "JOIN apps_kuaizhizao_purchase_receipts r ON r.id = i.receipt_id"
    )
    conn = Tortoise.get_connection("default")

    total: int
    fetch_limit = limit
    if include_total:
        count_rows = await conn.execute_query_dict(
            f"SELECT COUNT(*)::int AS total {from_sql} WHERE {where_sql}",
            params,
        )
        total = int(count_rows[0]["total"]) if count_rows else 0
    else:
        fetch_limit = limit + 1

    id_rows = await conn.execute_query_dict(
        f"""
        SELECT i.id
        {from_sql}
        WHERE {where_sql}
        ORDER BY r.created_at DESC NULLS LAST, i.id DESC
        LIMIT ${placeholder} OFFSET ${placeholder + 1}
        """,
        [*params, fetch_limit, skip],
    )
    item_ids = [int(row["id"]) for row in id_rows]
    has_more = False
    if not include_total and len(item_ids) > limit:
        has_more = True
        item_ids = item_ids[:limit]

    if not item_ids:
        empty_total = total if include_total else skip
        return {"data": [], "total": empty_total, "success": True}

    items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        id__in=item_ids,
        deleted_at__isnull=True,
    ).all()
    item_by_id = {int(item.id): item for item in items}
    receipt_ids = list({int(item.receipt_id) for item in items if int(item.receipt_id) > 0})
    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=receipt_ids,
        deleted_at__isnull=True,
    ).all()
    receipt_by_id = {int(receipt.id): receipt for receipt in receipts}
    page_receipts = [receipt_by_id[rid] for rid in receipt_ids if rid in receipt_by_id]
    _receipt_map, _items_by_receipt, _line_excl, line_gross_by_receipt = (
        await batch_purchase_receipt_line_settlement_maps(tenant_id, page_receipts)
    )
    occupied_by_receipt = await batch_purchase_receipt_invoice_occupied_amount_by_item(
        tenant_id, receipt_ids
    )
    occupied_qty_by_receipt = await batch_purchase_receipt_invoice_occupied_qty_by_item(
        tenant_id, receipt_ids
    )

    page_rows: List[Dict[str, Any]] = []
    for item_id in item_ids:
        item = item_by_id.get(item_id)
        if item is None or bool(getattr(item, "invoice_receipt_complete", False)):
            continue
        rid = int(item.receipt_id)
        receipt = receipt_by_id.get(rid)
        if receipt is None:
            continue
        ledger_block = purchase_receipt_direct_invoice_pull_block_reason(receipt)
        line_gross = line_gross_by_receipt.get(rid, {}).get(item_id, Decimal("0"))
        occ = occupied_by_receipt.get(rid, {}).get(item_id, Decimal("0"))
        max_push_dec = _q_money(line_gross - occ)
        if max_push_dec <= 0:
            continue
        if pullable_only and ledger_block is not None:
            continue
        line_qty = _q_qty(item.receipt_quantity or 0)
        max_push_qty = _derive_max_push_quantity(
            line_gross,
            max_push_dec,
            line_qty,
            invoiced_qty=occupied_qty_by_receipt.get(rid, {}).get(item_id),
        )
        page_rows.append(
            _purchase_receipt_invoice_pull_line_row(
                receipt=receipt,
                item=item,
                item_id=item_id,
                rid=rid,
                line_gross=line_gross,
                occ=occ,
                max_push_dec=max_push_dec,
                line_qty=line_qty,
                max_push_qty=max_push_qty,
                ledger_block=ledger_block,
            )
        )

    if include_total:
        report_total = total
    elif has_more:
        report_total = skip + len(page_rows) + 1
    else:
        report_total = skip + len(page_rows)
    return {"data": page_rows, "total": report_total, "success": True}
