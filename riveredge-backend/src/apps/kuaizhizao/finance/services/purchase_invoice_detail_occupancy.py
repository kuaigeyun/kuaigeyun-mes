"""明细采购发票：按 PurchaseInvoiceItem 写入入库行/委外批次开票占用。"""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from typing import DefaultDict, Dict, List, Tuple

from infra.exceptions.exceptions import ValidationError

from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
from apps.kuaizhizao.finance.models.purchase_invoice_item import PurchaseInvoiceItem
from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
    PurchaseReceiptLineFinanceOccupancyService,
    record_purchase_receipt_invoice_occupancy,
)
from apps.kuaizhizao.finance.services.purchase_invoice_detail_post_approve import (
    sum_outsource_batch_invoice_occupied_incl,
)

_MONEY = Decimal("0.01")
_QTY = Decimal("0.0001")
_KIND_INVOICE = "invoice"
_ensure_occ_qty_inflight: set[tuple[int, int]] = set()


def _q_money(value) -> Decimal:
    return Decimal(str(value or 0)).quantize(_MONEY)


def _q_qty(value) -> Decimal:
    return Decimal(str(value or 0)).quantize(_QTY)


async def _record_outsource_batch_invoice_occupancy(
    tenant_id: int,
    batch_id: int,
    invoice_id: int,
    amount: Decimal,
    *,
    created_by: int | None = None,
) -> None:
    from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
        PurchaseInvoicePullService,
    )
    from apps.kuaizhizao.models.outsource_order import OutsourceOrder
    from apps.kuaizhizao.models.outsource_order_receipt import OutsourceOrderReceipt

    amt = _q_money(amount)
    if amt <= 0:
        return
    batch = await OutsourceOrderReceipt.get_or_none(
        tenant_id=tenant_id, id=int(batch_id), deleted_at__isnull=True
    )
    if not batch:
        raise ValidationError(f"工序委外收货批次不存在: {batch_id}")
    pull_svc = PurchaseInvoicePullService()
    gross = await pull_svc.outsource_order_receipt_settlement_gross(tenant_id, int(batch_id))
    occupied = await sum_outsource_batch_invoice_occupied_incl(tenant_id, int(batch_id))
    if amt > gross - occupied + _MONEY:
        raise ValidationError(
            f"委外收货批次 {batch_id} 开票金额 {amt} 超过可开票余额 {gross - occupied}"
        )
    qual = _q_qty(batch.qualified_quantity or 0)
    take_qty = qual if qual > 0 else Decimal("1")
    svc = PurchaseReceiptLineFinanceOccupancyService()
    await svc.record_receipt_finance_occupancy_explicit(
        tenant_id,
        int(batch_id),
        occupancy_kind=_KIND_INVOICE,
        target_doc_type="PurchaseInvoice",
        target_doc_id=int(invoice_id),
        slices=[(int(batch_id), take_qty, amt)],
        created_by=created_by,
    )


async def ensure_receipt_detail_invoice_occupancy_qty(
    tenant_id: int,
    receipt_id: int,
) -> None:
    """占用件数落后于明细发票行 quantity 时，按发票明细重建占用（勿在读取预览时用金额反推件数）。"""
    rid = int(receipt_id)
    inflight_key = (int(tenant_id), rid)
    if inflight_key in _ensure_occ_qty_inflight:
        return
    _ensure_occ_qty_inflight.add(inflight_key)
    try:
        await _ensure_receipt_detail_invoice_occupancy_qty_body(tenant_id, rid)
    finally:
        _ensure_occ_qty_inflight.discard(inflight_key)


async def _ensure_receipt_detail_invoice_occupancy_qty_body(
    tenant_id: int,
    rid: int,
) -> None:
    from apps.kuaizhizao.finance.config.finance_settlement_contract import SETTLEMENT_MODE_DETAIL
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        receipt_id=rid,
        deleted_at__isnull=True,
    ).all()
    if not items:
        return

    item_ids = {int(i.id) for i in items}
    poi_to_pri: Dict[int, int] = {}
    for item in items:
        poi_id = int(item.purchase_order_item_id or 0)
        if poi_id > 0:
            poi_to_pri[poi_id] = int(item.id)

    lookup_ids = list(item_ids | set(poi_to_pri.keys()))
    line_rows = await PurchaseInvoiceItem.filter(
        tenant_id=tenant_id,
        source_line_id__in=lookup_ids,
        deleted_at__isnull=True,
    ).all()
    if not line_rows:
        return

    inv_ids = {int(r.purchase_invoice_id) for r in line_rows}
    detail_inv_ids: set[int] = set()
    for inv in await PurchaseInvoice.filter(
        tenant_id=tenant_id,
        id__in=list(inv_ids),
        deleted_at__isnull=True,
        settlement_mode=SETTLEMENT_MODE_DETAIL,
    ):
        detail_inv_ids.add(int(inv.id))
    if not detail_inv_ids:
        return

    def _resolve_pri_id(source_line_id: int) -> int | None:
        sid = int(source_line_id or 0)
        if sid <= 0:
            return None
        if sid in item_ids:
            return sid
        return poi_to_pri.get(sid)

    qty_from_items: DefaultDict[int, Decimal] = defaultdict(lambda: Decimal("0"))
    rows_on_receipt: List[PurchaseInvoiceItem] = []
    for row in line_rows:
        if int(row.purchase_invoice_id) not in detail_inv_ids:
            continue
        pri_id = _resolve_pri_id(int(row.source_line_id or 0))
        if pri_id is None:
            continue
        rows_on_receipt.append(row)
        qty_from_items[pri_id] = _q_qty(
            qty_from_items[pri_id] + _q_qty(row.quantity or 0)
        )

    svc = PurchaseReceiptLineFinanceOccupancyService()
    occ_qty = await svc._sum_occupied_qty_by_item(tenant_id, rid, _KIND_INVOICE)

    to_rebuild: set[int] = set()
    for pri_id, q_items in qty_from_items.items():
        q_occ = _q_qty(occ_qty.get(pri_id, Decimal("0")))
        if q_items <= q_occ + _QTY:
            continue
        for row in rows_on_receipt:
            if _resolve_pri_id(int(row.source_line_id or 0)) != pri_id:
                continue
            to_rebuild.add(int(row.purchase_invoice_id))

    for inv_id in sorted(to_rebuild):
        await rebuild_detail_purchase_invoice_occupancy(
            tenant_id,
            inv_id,
            skip_pull_relation=True,
        )


async def rebuild_detail_purchase_invoice_occupancy(
    tenant_id: int,
    invoice_id: int,
    *,
    created_by: int | None = None,
    skip_pull_relation: bool = False,
) -> None:
    """按发票明细 quantity 重写入库收票占用（先软删该票占用，避免历史金额比例件数残留）。"""
    occ_svc = PurchaseReceiptLineFinanceOccupancyService()
    await occ_svc.soft_delete_by_target(tenant_id, "PurchaseInvoice", int(invoice_id))
    await record_detail_purchase_invoice_occupancy(
        tenant_id,
        invoice_id,
        created_by=created_by,
        skip_occupy_purge=True,
        skip_pull_relation=skip_pull_relation,
    )


async def record_detail_purchase_invoice_occupancy(
    tenant_id: int,
    invoice_id: int,
    *,
    created_by: int | None = None,
    skip_occupy_purge: bool = False,
    skip_pull_relation: bool = False,
) -> None:
    invoice = await PurchaseInvoice.get_or_none(
        tenant_id=tenant_id, id=int(invoice_id), deleted_at__isnull=True
    )
    if not invoice:
        return
    if not skip_occupy_purge:
        occ_svc = PurchaseReceiptLineFinanceOccupancyService()
        await occ_svc.soft_delete_by_target(tenant_id, "PurchaseInvoice", int(invoice_id))
    rows = await PurchaseInvoiceItem.filter(
        tenant_id=tenant_id,
        purchase_invoice_id=int(invoice_id),
        deleted_at__isnull=True,
    ).order_by("id").all()
    if not rows:
        return
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    receipt_line_ids = [
        int(row.source_line_id)
        for row in rows
        if int(row.source_line_id or 0) > 0
    ]
    pri_by_id: Dict[int, PurchaseReceiptItem] = {}
    if receipt_line_ids:
        for pri in await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            id__in=receipt_line_ids,
            deleted_at__isnull=True,
        ):
            pri_by_id[int(pri.id)] = pri

    by_receipt: DefaultDict[int, List[Tuple[int, Decimal, Decimal]]] = defaultdict(list)
    outsource_totals: Dict[int, Decimal] = {}
    for row in rows:
        doc_type = str(row.source_doc_type or "").strip()
        incl = _q_money(row.amount) + _q_money(row.tax_amount)
        if incl <= 0:
            continue
        if doc_type == "outsource_order_receipt":
            bid = int(row.source_doc_id or row.source_line_id or 0)
            if bid <= 0:
                continue
            outsource_totals[bid] = _q_money(outsource_totals.get(bid, Decimal("0")) + incl)
            continue
        sid = int(row.source_line_id or 0)
        if sid <= 0:
            continue
        pri = pri_by_id.get(sid)
        if not pri:
            if doc_type == "purchase_receipt":
                raise ValidationError(f"入库明细行不存在: {sid}")
            continue
        rid = int(pri.receipt_id or 0)
        if rid <= 0:
            raise ValidationError(f"入库明细 {sid} 未关联入库单")
        inv_qty = _q_qty(row.quantity or 0)
        if inv_qty <= 0:
            raise ValidationError(f"入库明细 {sid} 开票数量须大于 0")
        by_receipt[rid].append((sid, incl, inv_qty))

    from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import (
        PurchaseInvoicePullService,
    )
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

    pull_svc = PurchaseInvoicePullService()
    receipt_code_by_id: Dict[int, str] = {}
    if by_receipt:
        for receipt in await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            id__in=list(by_receipt.keys()),
            deleted_at__isnull=True,
        ):
            rid = int(receipt.id)
            receipt_code_by_id[rid] = str(receipt.receipt_code or rid)

    for receipt_id, slices in by_receipt.items():
        total = sum((amt for _, amt, _ in slices), Decimal("0"))
        line_selections = [
            {
                "purchase_receipt_item_id": int(sid),
                "amount": amt,
                "quantity": qty,
            }
            for sid, amt, qty in slices
        ]
        await record_purchase_receipt_invoice_occupancy(
            tenant_id,
            receipt_id,
            int(invoice_id),
            _q_money(total),
            line_selections=line_selections,
            created_by=created_by,
        )
        if not skip_pull_relation:
            await pull_svc.create_pull_relation(
                tenant_id=tenant_id,
                source_type="purchase_receipt",
                source_id=int(receipt_id),
                source_code=receipt_code_by_id.get(int(receipt_id), str(receipt_id)),
                invoice_id=int(invoice_id),
                invoice_code=str(invoice.invoice_code),
                created_by=int(created_by or invoice.created_by or 0),
                allocated_amount=_q_money(total),
            )
    if not outsource_totals:
        return
    from apps.kuaizhizao.models.outsource_order import OutsourceOrder
    from apps.kuaizhizao.models.outsource_order_receipt import OutsourceOrderReceipt

    for batch_id, total in outsource_totals.items():
        await _record_outsource_batch_invoice_occupancy(
            tenant_id,
            int(batch_id),
            int(invoice_id),
            total,
            created_by=created_by,
        )
        batch = await OutsourceOrderReceipt.get_or_none(
            tenant_id=tenant_id, id=int(batch_id), deleted_at__isnull=True
        )
        if not batch:
            continue
        order = await OutsourceOrder.get_or_none(
            tenant_id=tenant_id,
            id=int(batch.outsource_order_id), deleted_at__isnull=True
        )
        code = f"{order.code}-{batch.id}" if order else str(batch.outsource_order_code or batch_id)
        if not skip_pull_relation:
            await pull_svc.create_pull_relation(
                tenant_id=tenant_id,
                source_type="outsource_order_receipt",
                source_id=int(batch_id),
                source_code=code,
                invoice_id=int(invoice_id),
                invoice_code=str(invoice.invoice_code),
                created_by=int(created_by or invoice.created_by or 0),
                allocated_amount=_q_money(total),
            )