"""对账单物料行 ID → 发票明细 / pull 预览绑定；对账单已收票只认本单发票行。"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple, Union

_MONEY = Decimal("0.01")

_SOURCE_DOC_TYPE_ALIASES: Dict[str, Tuple[str, ...]] = {
    "outsource_material_receipt": ("outsource_order_receipt",),
    "outsource_order_receipt": ("outsource_material_receipt",),
}


def _q_money(value: Any) -> Decimal:
    return Decimal(str(value or 0)).quantize(_MONEY, rounding=ROUND_HALF_UP)


def _line_source_tuple(line: Dict[str, Any]) -> Optional[Tuple[str, int, int]]:
    doc_type = str(line.get("source_doc_type") or "").strip()
    if doc_type:
        doc_id = int(line.get("source_doc_id") or 0)
        line_id = int(line.get("source_line_id") or 0)
        if doc_id > 0:
            return (doc_type, doc_id, line_id)
    item_id = int(
        line.get("purchase_receipt_item_id")
        or line.get("sales_delivery_item_id")
        or 0
    )
    if item_id <= 0:
        return None
    batch_id = int(line.get("outsource_order_receipt_id") or 0)
    if batch_id > 0:
        return ("outsource_order_receipt", batch_id, batch_id)
    receipt_id = int(line.get("purchase_receipt_id") or 0)
    if receipt_id > 0:
        return ("purchase_receipt", receipt_id, item_id)
    delivery_id = int(line.get("sales_delivery_id") or 0)
    if delivery_id > 0:
        return ("sales_delivery", delivery_id, item_id)
    order_id = int(line.get("purchase_order_id") or 0)
    if order_id > 0:
        return ("purchase_order", order_id, item_id)
    sales_order_id = int(line.get("sales_order_id") or 0)
    if sales_order_id > 0:
        return ("sales_order", sales_order_id, item_id)
    return None


def _index_keys_for_statement_line(
    doc_type: str, doc_id: int, line_id: int
) -> List[Tuple[str, int, int]]:
    types = (doc_type, *_SOURCE_DOC_TYPE_ALIASES.get(doc_type, ()))
    keys: List[Tuple[str, int, int]] = []
    for dtype in types:
        for key in (
            (dtype, doc_id, line_id),
            (dtype, doc_id, 0),
            (dtype, doc_id, doc_id),
        ):
            keys.append(key)
    return keys


async def attach_partner_statement_line_ids_to_detail_lines(
    tenant_id: int,
    statement_ids: Sequence[int],
    detail_lines: List[Dict[str, Any]],
) -> None:
    if not statement_ids or not detail_lines:
        return
    from apps.kuaizhizao.finance.models.partner_statement_line import PartnerStatementLine

    stmt_ids = [int(x) for x in statement_ids if int(x) > 0]
    if not stmt_ids:
        return
    rows = await PartnerStatementLine.filter(
        tenant_id=tenant_id,
        statement_id__in=stmt_ids,
        line_kind="material",
        deleted_at__isnull=True,
    ).all()
    index: Dict[Tuple[str, int, int], int] = {}
    for row in rows:
        doc_type = str(row.source_doc_type or "").strip()
        doc_id = int(row.source_doc_id or 0)
        line_id = int(row.source_line_id or 0)
        if not doc_type or doc_id <= 0:
            continue
        for key in _index_keys_for_statement_line(doc_type, doc_id, line_id):
            if key not in index:
                index[key] = int(row.id)

    def _resolve_stmt_line_id(key: Tuple[str, int, int]) -> Optional[int]:
        doc_type, doc_id, line_id = key
        for dtype in (doc_type, *_SOURCE_DOC_TYPE_ALIASES.get(doc_type, ())):
            for candidate in (
                (dtype, doc_id, line_id),
                (dtype, doc_id, doc_id),
                (dtype, doc_id, 0),
            ):
                hit = index.get(candidate)
                if hit:
                    return hit
        return None

    for line in detail_lines:
        if int(line.get("partner_statement_line_id") or 0) > 0:
            continue
        key = _line_source_tuple(line)
        if not key:
            continue
        stmt_line_id = _resolve_stmt_line_id(key)
        if stmt_line_id:
            line["partner_statement_line_id"] = stmt_line_id


async def maybe_attach_partner_statement_line_ids(
    tenant_id: int,
    partner_statement_ids: Optional[Sequence[int]],
    preview: Union[Dict[str, Any], None],
) -> None:
    if not partner_statement_ids or not preview:
        return
    detail_lines = preview.get("detail_lines")
    if not detail_lines:
        return
    await attach_partner_statement_line_ids_to_detail_lines(
        tenant_id,
        partner_statement_ids,
        list(detail_lines),
    )


@dataclass(frozen=True)
class StatementInvoiceItemOccupancy:
    invoiced: Decimal
    detail_line_count: int
    invoiced_line_count: int


def aggregate_statement_invoice_item_occupancy(
    statement_ids: Sequence[int],
    statement_lines: Sequence[Any],
    invoice_items: Sequence[Any],
    live_invoice_ids: Set[int],
    *,
    invoice_fk: str,
    restrict_source_ids: Optional[Set[int]] = None,
) -> Dict[int, StatementInvoiceItemOccupancy]:
    """对账单已收票：只合计挂了本单行 ID 的发票明细价税，禁止把入库占用摊到其它对账单。"""
    stmt_ids = [int(x) for x in statement_ids if int(x) > 0]
    line_to_stmt: Dict[int, int] = {}
    material_ids_by_stmt: Dict[int, List[int]] = defaultdict(list)
    for row in statement_lines:
        lid = int(getattr(row, "id", 0) or 0)
        sid = int(getattr(row, "statement_id", 0) or 0)
        if lid <= 0 or sid <= 0:
            continue
        line_to_stmt[lid] = sid
        if str(getattr(row, "line_kind", "") or "") == "material":
            material_ids_by_stmt[sid].append(lid)

    invoiced_by_stmt: Dict[int, Decimal] = defaultdict(lambda: Decimal("0"))
    invoiced_line_ids: Set[int] = set()
    restrict = restrict_source_ids
    for item in invoice_items:
        invoice_id = int(getattr(item, invoice_fk, 0) or 0)
        if invoice_id not in live_invoice_ids:
            continue
        if restrict is not None and int(getattr(item, "source_doc_id", 0) or 0) not in restrict:
            continue
        stmt_line_id = int(getattr(item, "partner_statement_line_id", 0) or 0)
        sid = line_to_stmt.get(stmt_line_id)
        if not sid:
            continue
        incl = _q_money(getattr(item, "amount", 0)) + _q_money(getattr(item, "tax_amount", 0))
        if incl <= 0:
            continue
        invoiced_by_stmt[sid] += incl
        invoiced_line_ids.add(stmt_line_id)

    out: Dict[int, StatementInvoiceItemOccupancy] = {}
    for sid in stmt_ids:
        mat_ids = material_ids_by_stmt.get(sid, [])
        out[sid] = StatementInvoiceItemOccupancy(
            invoiced=_q_money(invoiced_by_stmt.get(sid, Decimal("0"))),
            detail_line_count=len(mat_ids),
            invoiced_line_count=sum(1 for lid in mat_ids if lid in invoiced_line_ids),
        )
    return out


async def batch_statement_invoiced_from_invoice_items(
    tenant_id: int,
    statement_ids: Sequence[int],
    *,
    side: str,
    restrict_source_ids: Optional[Set[int]] = None,
) -> Dict[int, StatementInvoiceItemOccupancy]:
    stmt_ids = [int(x) for x in statement_ids if int(x) > 0]
    empty = {
        sid: StatementInvoiceItemOccupancy(
            invoiced=Decimal("0"), detail_line_count=0, invoiced_line_count=0
        )
        for sid in stmt_ids
    }
    if not stmt_ids:
        return {}
    from apps.kuaizhizao.finance.models.partner_statement_line import PartnerStatementLine

    lines = await PartnerStatementLine.filter(
        tenant_id=tenant_id,
        statement_id__in=stmt_ids,
        deleted_at__isnull=True,
    ).all()
    line_ids = [int(r.id) for r in lines if int(r.id or 0) > 0]
    if not line_ids:
        return empty

    if side == "sales":
        from apps.kuaizhizao.finance.models.invoice import Invoice, InvoiceItem

        items = await InvoiceItem.filter(
            tenant_id=tenant_id,
            partner_statement_line_id__in=line_ids,
            deleted_at__isnull=True,
        ).all()
        invoice_fk = "invoice_id"
        invoice_ids = {int(getattr(it, invoice_fk) or 0) for it in items if int(getattr(it, invoice_fk) or 0) > 0}
        live_ids: Set[int] = set()
        if invoice_ids:
            live_ids = set(
                await Invoice.filter(
                    tenant_id=tenant_id,
                    id__in=list(invoice_ids),
                    deleted_at__isnull=True,
                ).values_list("id", flat=True)
            )
    else:
        from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
        from apps.kuaizhizao.finance.models.purchase_invoice_item import PurchaseInvoiceItem

        items = await PurchaseInvoiceItem.filter(
            tenant_id=tenant_id,
            partner_statement_line_id__in=line_ids,
            deleted_at__isnull=True,
        ).all()
        invoice_fk = "purchase_invoice_id"
        invoice_ids = {int(getattr(it, invoice_fk) or 0) for it in items if int(getattr(it, invoice_fk) or 0) > 0}
        live_ids = set()
        if invoice_ids:
            live_ids = set(
                await PurchaseInvoice.filter(
                    tenant_id=tenant_id,
                    id__in=list(invoice_ids),
                    deleted_at__isnull=True,
                ).values_list("id", flat=True)
            )

    return aggregate_statement_invoice_item_occupancy(
        stmt_ids,
        lines,
        items,
        live_ids,
        invoice_fk=invoice_fk,
        restrict_source_ids=restrict_source_ids,
    )
