"""
采购入库单加载应付/收票：行级可推余量与显式行选择校验。
"""

from __future__ import annotations

from decimal import Decimal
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


def _kind_for_pull(occupancy_kind: str) -> str:
    k = str(occupancy_kind or "").strip()
    if k == "payable":
        return _KIND_PAYABLE
    if k == "invoice":
        return _KIND_INVOICE
    raise ValidationError(f"不支持的行占用类型: {occupancy_kind}")


async def build_purchase_receipt_finance_detail_lines(
    tenant_id: int,
    receipt_id: int,
    occupancy_kind: str,
) -> List[Dict[str, Any]]:
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    kind = _kind_for_pull(occupancy_kind)
    svc = PurchaseReceiptLineFinanceOccupancyService()
    occupied = await svc._sum_occupied_by_item(tenant_id, receipt_id, kind)

    items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        receipt_id=receipt_id,
        deleted_at__isnull=True,
    ).order_by("id").all()

    lines: List[Dict[str, Any]] = []
    for idx, item in enumerate(items, start=1):
        line_amt = _q_money(item.total_amount or 0)
        occ = occupied.get(int(item.id), Decimal("0"))
        max_push = _q_money(line_amt - occ)
        if max_push < 0:
            max_push = Decimal("0")
        unit_price = Decimal(str(item.unit_price or 0))
        line_qty = _q_qty(item.receipt_quantity or 0)
        if unit_price > 0 and max_push > 0:
            max_push_qty = _q_qty(max_push / unit_price)
            if max_push_qty > line_qty:
                max_push_qty = line_qty
        elif max_push == line_amt and line_amt > 0:
            max_push_qty = line_qty
        else:
            max_push_qty = Decimal("0")

        lines.append(
            {
                "line_no": idx,
                "purchase_receipt_item_id": int(item.id),
                "material_code": str(item.material_code or ""),
                "material_name": str(item.material_name or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(item.material_unit or ""),
                "quantity": float(line_qty),
                "unit_price": float(unit_price),
                "amount": float(line_amt),
                "occupied_amount": float(occ),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(max_push_qty),
            }
        )
    return lines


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
        detail = await build_purchase_receipt_finance_detail_lines(tenant_id, receipt_id, kind)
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
        if hasattr(raw, "purchase_receipt_item_id"):
            item_id = int(raw.purchase_receipt_item_id)
            amt = _q_money(raw.amount)
        elif isinstance(raw, dict):
            item_id = int(raw["purchase_receipt_item_id"])
            amt = _q_money(raw["amount"])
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

        unit_price = Decimal(str(item.unit_price or 0))
        line_qty = _q_qty(item.receipt_quantity or 0)
        if unit_price > 0:
            take_qty = _q_qty(amt / unit_price)
            if take_qty > line_qty:
                take_qty = line_qty
        elif amt == cap:
            take_qty = line_qty
        else:
            take_qty = Decimal("0")

        slices.append((item_id, take_qty, amt))
        total_sel += amt

    header = _q_money(header_amount)
    if abs(total_sel - header) > _q_money("0.01"):
        raise ValidationError(
            f"所选入库行金额合计 {total_sel} 与单据金额 {header} 不一致"
        )
    return slices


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
    item_ids = [int(r.purchase_receipt_item_id) for r in base_rows]
    items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        id__in=item_ids,
        deleted_at__isnull=True,
    ).all()
    item_by_id = {int(i.id): i for i in items}

    lines: List[Dict[str, Any]] = []
    for idx, row in enumerate(base_rows, start=1):
        item_id = int(row.purchase_receipt_item_id)
        item = item_by_id.get(item_id)
        if not item:
            continue
        line_amt = _q_money(item.total_amount or 0)
        occ_inv = invoice_occupied.get(item_id, Decimal("0"))
        payable_slice = _q_money(row.amount)
        line_remain = _q_money(line_amt - occ_inv)
        if line_remain < 0:
            line_remain = Decimal("0")
        max_push = payable_slice if payable_slice <= line_remain else line_remain
        unit_price = Decimal(str(item.unit_price or 0))
        line_qty = _q_qty(item.receipt_quantity or 0)
        if unit_price > 0 and max_push > 0:
            max_push_qty = _q_qty(max_push / unit_price)
            if max_push_qty > line_qty:
                max_push_qty = line_qty
        elif max_push == line_amt and line_amt > 0:
            max_push_qty = line_qty
        else:
            max_push_qty = Decimal("0")

        lines.append(
            {
                "line_no": idx,
                "purchase_receipt_item_id": item_id,
                "material_code": str(item.material_code or ""),
                "material_name": str(item.material_name or ""),
                "material_spec": getattr(item, "material_spec", None),
                "unit": str(item.material_unit or ""),
                "quantity": float(line_qty),
                "unit_price": float(unit_price),
                "amount": float(line_amt),
                "occupied_amount": float(occ_inv),
                "payable_line_amount": float(payable_slice),
                "max_push_amount": float(max_push),
                "max_push_quantity": float(max_push_qty),
            }
        )
    return receipt_id, lines
