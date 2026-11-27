"""
快制造报表增强逻辑（对账、流水、毛利、委外等）。

从 report_service 抽离，避免单文件持续膨胀。
"""

from __future__ import annotations

from datetime import datetime, timedelta, date
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from loguru import logger
from infra.exceptions.exceptions import ValidationError
from core.utils.timezone_utils import (
    coerce_business_datetime_to_utc,
    resolve_business_datetime,
    site_day_bounds_utc,
    to_api_isoformat,
    to_site_date,
)

# 与前端 UNI_REPORT_PAGE_SIZE_ALL 一致：报表分页「全部」上限
REPORT_LIST_MAX_LIMIT = 10_000

# 入库撤回：冲减本期入库，不得计入出库（与 sales_delivery_withdraw 对称）
INBOUND_WITHDRAW_MOVEMENT_TYPES = frozenset({
    "fg_receipt_withdraw",
    "semi_fg_receipt_withdraw",
    "purchase_receipt_withdraw",
    "other_inbound_withdraw",
})
INBOUND_WITHDRAW_DOC_TYPE_LABELS: Dict[str, str] = {
    "fg_receipt_withdraw": "成品入库撤回",
    "semi_fg_receipt_withdraw": "半成品入库撤回",
    "purchase_receipt_withdraw": "采购入库撤回",
    "other_inbound_withdraw": "其他入库撤回",
}
# 历史误记为 other_outbound 的入库撤回（按 source_doc_type 识别）
LEGACY_INBOUND_REVOKE_DOC_TYPE_LABELS: Dict[str, str] = {
    "finished_goods_receipt_revoke": "成品入库撤回",
    "semi_finished_goods_receipt_revoke": "半成品入库撤回",
    "purchase_receipt_revoke": "采购入库撤回",
    "other_inbound_revoke": "其他入库撤回",
}
LEGACY_INBOUND_REVOKE_SOURCE_TYPES = frozenset(LEGACY_INBOUND_REVOKE_DOC_TYPE_LABELS.keys())

# 其他出库撤回：increase 回补；历史误写 movement_type=other_outbound，须按 source 识别为入库
OTHER_OUTBOUND_WITHDRAW_MOVEMENT_TYPES = frozenset({
    "other_outbound_withdraw",
})
OTHER_OUTBOUND_WITHDRAW_SOURCE_TYPES = frozenset({
    "other_outbound_revoke",
    "other_outbound_withdraw",
})

# 收发存/入出库明细：移动类型决定入/出，禁止仅靠 quantity 正负（历史/旁路过账可能为正数出库）
REPORT_OUTBOUND_MOVEMENT_TYPES = frozenset({
    "staging_to_line",
    "production_issue",
    "backflush_consume",
    "scrap",
    "defect_scrap",
    "defect_scrap_writeoff",
    "defect_quarantine",
    "defect_quarantine_revoke",
    "outsource_issue",
    "other_outbound",
    "sales_delivery",
    "purchase_return",
    "assembly_consume",
    "disassembly_consume",
})
REPORT_INBOUND_MOVEMENT_TYPES = frozenset({
    "production_return",
    "semi_fg_receipt",
    "fg_receipt",
    "other_inbound",
    "outsource_receipt",
    "assembly_receipt",
    "disassembly_receipt",
    "sales_delivery_withdraw",
    "other_outbound_withdraw",
    "purchase_receipt",
    "purchase_return_withdraw",
})

# 收发存/入出库明细/台账：移动类型 → 展示中文（禁止落库码原样展示）
INVENTORY_MOVEMENT_REPORT_TYPE_LABELS: Dict[str, str] = {
    "staging_to_line": "线边备料",
    "production_issue": "生产领料",
    "production_return": "生产退料",
    "backflush_consume": "报工倒冲",
    "semi_fg_receipt": "半成品入库",
    "fg_receipt": "成品入库",
    "fg_receipt_withdraw": "成品入库撤回",
    "semi_fg_receipt_withdraw": "半成品入库撤回",
    "purchase_receipt_withdraw": "采购入库撤回",
    "other_inbound_withdraw": "其他入库撤回",
    "scrap": "报废",
    "defect_scrap": "不良报废",
    "defect_scrap_writeoff": "不良核销",
    "defect_quarantine": "不良隔离",
    "defect_quarantine_revoke": "不良隔离撤回",
    "transfer": "调拨",
    "outsource_issue": "委外发料",
    "outsource_receipt": "委外收货",
    "adjust": "库存调整",
    "other_inbound": "其他入库",
    "other_outbound": "其他出库",
    "other_outbound_withdraw": "其他出库撤回",
    "purchase_receipt": "采购入库",
    "purchase_return": "采购退货",
    "purchase_return_withdraw": "采购退货撤回",
    "assembly_consume": "组装领料",
    "assembly_receipt": "组装入库",
    "disassembly_consume": "拆卸领料",
    "disassembly_receipt": "拆卸入库",
    "sales_delivery": "销售出库",
    "sales_delivery_withdraw": "销售出库撤回",
    "adjust": "库存调整",
}

# movement_type 缺失或历史码时，按来源单据类型回退中文
INVENTORY_SOURCE_DOC_REPORT_TYPE_LABELS: Dict[str, str] = {
    "sales_delivery": "销售出库",
    "sales_delivery_withdraw": "销售出库撤回",
    "purchase_receipt": "采购入库",
    "purchase_receipt_revoke": "采购入库撤回",
    "other_outbound": "其他出库",
    "other_outbound_revoke": "其他出库撤回",
    "other_outbound_withdraw": "其他出库撤回",
    "other_inbound": "其他入库",
    "inventory_transfer": "调拨",
    "inventory_repair": "库存调整",
    "finished_goods_receipt": "成品入库",
    "semi_finished_goods_receipt": "半成品入库",
    "purchase_return": "采购退货",
    "purchase_return_withdraw": "采购退货撤回",
    "outsource_material_issue": "委外发料",
    "outsource_material_receipt": "委外收货",
    "stocktaking": "盘点",
}


def _is_legacy_inbound_revoke_mislabeled(
    movement_type: str,
    source_doc_type: str,
    quantity: float,
) -> bool:
    return (
        source_doc_type in LEGACY_INBOUND_REVOKE_SOURCE_TYPES
        and quantity < 0
        and movement_type == "other_outbound"
    )


def _is_other_outbound_withdraw_movement(
    movement_type: str,
    source_doc_type: str,
) -> bool:
    """其他出库撤回回补：含历史误写 movement_type=other_outbound。"""
    if movement_type in OTHER_OUTBOUND_WITHDRAW_MOVEMENT_TYPES:
        return True
    return source_doc_type in OTHER_OUTBOUND_WITHDRAW_SOURCE_TYPES


def resolve_inventory_movement_report_quantities(
    *,
    movement_type: Optional[str],
    quantity: float,
    source_doc_type: Optional[str] = None,
) -> tuple[float, float]:
    """
    收发存汇总/明细/台账：有符号流水 → 本期入/出。
    入库撤回记为负向入库，避免取消入库被统计成出库。
    """
    mt = (movement_type or "").strip()
    src = (source_doc_type or "").strip()
    qty = float(quantity or 0)
    if mt in INBOUND_WITHDRAW_MOVEMENT_TYPES:
        return qty, 0.0
    if _is_legacy_inbound_revoke_mislabeled(mt, src, qty):
        return qty, 0.0
    if src in LEGACY_INBOUND_REVOKE_SOURCE_TYPES and qty < 0 and mt in ("semi_fg_receipt", "fg_receipt"):
        return qty, 0.0
    # 其他出库撤回：回补为正数入库；禁止因 movement_type=other_outbound 被 abs 成出库
    if _is_other_outbound_withdraw_movement(mt, src):
        if qty == 0:
            return 0.0, 0.0
        if qty > 0:
            return abs(qty), 0.0
        return 0.0, abs(qty)
    if mt in REPORT_OUTBOUND_MOVEMENT_TYPES:
        if qty == 0:
            return 0.0, 0.0
        return 0.0, abs(qty)
    if mt in REPORT_INBOUND_MOVEMENT_TYPES:
        if qty == 0:
            return 0.0, 0.0
        if qty < 0 and mt not in INBOUND_WITHDRAW_MOVEMENT_TYPES:
            return qty, 0.0
        return abs(qty) if qty > 0 else qty, 0.0
    if qty > 0:
        return qty, 0.0
    if qty < 0:
        return 0.0, abs(qty)
    return 0.0, 0.0


def resolve_inventory_movement_report_doc_type(
    *,
    movement_type: Optional[str],
    source_doc_type: Optional[str],
    quantity: float,
    default_labels: Optional[Dict[str, str]] = None,
) -> str:
    """收发存/入出库明细/台账：展示用业务类型（撤回不得显示为其他出库）。"""
    mt = (movement_type or "").strip()
    src = (source_doc_type or "").strip()
    qty = float(quantity or 0)
    if mt in INBOUND_WITHDRAW_DOC_TYPE_LABELS:
        return INBOUND_WITHDRAW_DOC_TYPE_LABELS[mt]
    if _is_legacy_inbound_revoke_mislabeled(mt, src, qty):
        return LEGACY_INBOUND_REVOKE_DOC_TYPE_LABELS[src]
    if src in LEGACY_INBOUND_REVOKE_SOURCE_TYPES and qty < 0 and mt in ("semi_fg_receipt", "fg_receipt"):
        return LEGACY_INBOUND_REVOKE_DOC_TYPE_LABELS[src]
    if _is_other_outbound_withdraw_movement(mt, src):
        return "其他出库撤回"
    labels = default_labels or INVENTORY_MOVEMENT_REPORT_TYPE_LABELS
    if mt and mt in labels:
        return labels[mt]
    if src and src in INVENTORY_SOURCE_DOC_REPORT_TYPE_LABELS:
        return INVENTORY_SOURCE_DOC_REPORT_TYPE_LABELS[src]
    if src and src in labels:
        return labels[src]
    return mt or src or "库存移动"


def inventory_balance_group_location_code(location_code: Optional[str]) -> str:
    loc = str(location_code or "").strip()
    if loc.upper() == "DEFAULT":
        return ""
    return loc


def inventory_material_balance_group_key(row: Dict[str, Any]) -> tuple:
    """即时库存汇总：物料 + 仓库 ID + 库位（禁止 warehouse_name 参与分组）。"""
    wh_id_raw = row.get("warehouse_id")
    try:
        warehouse_id_key = int(wh_id_raw) if wh_id_raw is not None else 0
    except (TypeError, ValueError):
        warehouse_id_key = 0
    if warehouse_id_key < 0:
        warehouse_id_key = 0
    location_code = inventory_balance_group_location_code(row.get("location_code"))
    return (row.get("material_id"), warehouse_id_key, location_code)


def filter_inventory_movement_events_by_direction(
    events: List[dict],
    direction: str,
) -> List[dict]:
    """
    入库/出库明细专用：仅保留单侧数量行，禁止入出库串表。
    收发存汇总/台账仍用全量 events（本函数不参与）。
    """
    if direction not in {"inbound", "outbound"}:
        raise ValueError(f"invalid direction: {direction}")
    if direction == "inbound":
        return [
            ev
            for ev in events
            if float(ev.get("qty_in") or 0) != 0 and float(ev.get("qty_out") or 0) == 0
        ]
    return [
        ev
        for ev in events
        if float(ev.get("qty_out") or 0) > 0 and float(ev.get("qty_in") or 0) == 0
    ]


async def customer_received_by_customer_id(
    tenant_id: int,
    customer_ids: List[int],
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
) -> Dict[int, float]:
    """按客户汇总已收款（kuaicaiwu Receivable.received_amount）。"""
    if not customer_ids:
        return {}
    from apps.common.optional_pro import finance_orm_ready

    if not finance_orm_ready():
        return {}
    try:
        from apps.kuaizhizao.finance.models.receivable import Receivable

        q = Receivable.filter(tenant_id=tenant_id, customer_id__in=customer_ids, deleted_at__isnull=True)
        if date_start:
            q = q.filter(business_date__gte=date_start.date() if isinstance(date_start, datetime) else date_start)
        if date_end:
            q = q.filter(business_date__lte=date_end.date() if isinstance(date_end, datetime) else date_end)
        rows = await q.values_list("customer_id", "received_amount")
        out: Dict[int, float] = {}
        for cid, amt in rows:
            if cid is None:
                continue
            out[int(cid)] = out.get(int(cid), 0.0) + float(amt or 0)
        return out
    except Exception as exc:
        logger.warning("customer_received_by_customer_id failed: {}", exc)
        return {}


async def build_customer_sales_reconciliation(
    tenant_id: int,
    orders: List[dict],
    returns: List[dict],
    *,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    """客户销售对账：订单/退货行 + 应收已收未收。"""
    from apps.common.optional_pro import finance_orm_ready
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery

    order_codes = [str(o.get("order_code") or "") for o in orders if o.get("order_code")]
    order_id_by_code: Dict[str, int] = {}
    if order_codes:
        for row in await SalesDelivery.filter(
            tenant_id=tenant_id,
            sales_order_code__in=order_codes,
            deleted_at__isnull=True,
        ).values("id", "sales_order_code", "total_amount"):
            code = str(row.get("sales_order_code") or "")
            if code and code not in order_id_by_code:
                order_id_by_code[code] = int(row["id"])

    receivable_by_order: Dict[str, Dict[str, float]] = {}
    if order_codes and finance_orm_ready():
        try:
            from apps.kuaizhizao.finance.constants.finance_source_types import (
                RECEIVABLE_SOURCE_SALES_DELIVERY,
            )
            from apps.kuaizhizao.finance.models.invoice import Invoice
            from apps.kuaizhizao.finance.models.receivable import Receivable

            inv_rows = await Invoice.filter(
                tenant_id=tenant_id,
                category="OUT",
                source_document_code__in=order_codes,
            ).exclude(status__in=["已作废", "已红冲"]).values_list(
                "source_document_code", "total_amount"
            )
            for code, inv_amt in inv_rows:
                c = str(code or "")
                bucket = receivable_by_order.setdefault(c, {"invoiced": 0.0, "received": 0.0, "receivable": 0.0})
                bucket["invoiced"] += float(inv_amt or 0)

            delivery_ids = list(order_id_by_code.values())
            if delivery_ids:
                for rec in await Receivable.filter(
                    tenant_id=tenant_id,
                    source_type=RECEIVABLE_SOURCE_SALES_DELIVERY,
                    source_id__in=delivery_ids,
                    deleted_at__isnull=True,
                ).values("source_id", "total_amount", "received_amount", "remaining_amount"):
                    did = int(rec["source_id"])
                    code = next((c for c, d in order_id_by_code.items() if d == did), None)
                    if not code:
                        continue
                    bucket = receivable_by_order.setdefault(code, {"invoiced": 0.0, "received": 0.0, "receivable": 0.0})
                    bucket["receivable"] += float(rec.get("total_amount") or 0)
                    bucket["received"] += float(rec.get("received_amount") or 0)
                    bucket["invoiced"] = max(bucket["invoiced"], bucket["receivable"])
        except Exception as exc:
            logger.warning("build_customer_sales_reconciliation finance join: {}", exc)

    items: List[dict] = []
    for o in orders:
        code = str(o.get("order_code") or "")
        amt = float(o.get("total_amount") or 0)
        fin = receivable_by_order.get(code, {})
        invoiced = float(fin.get("invoiced") or 0)
        received = float(fin.get("received") or 0)
        pending = max(0.0, amt - received) if received else max(0.0, amt - invoiced)
        items.append({
            "row_key": f"SALES_ORDER:{code}",
            "transaction_date": o.get("order_date"),
            "bill_code": code,
            "bill_type": "SALES_ORDER",
            "customer_id": o.get("customer_id"),
            "customer_code": o.get("customer_code") or "",
            "customer_name": o.get("customer_name"),
            "salesman_name": o.get("salesman_name") or "",
            "amount": amt,
            "invoiced_amount": invoiced,
            "received_amount": received,
            "pending_amount": pending,
        })
    for r in returns:
        rt = r.get("return_time")
        amt = float(r.get("total_amount") or 0)
        items.append({
            "row_key": f"SALES_RETURN:{r.get('return_code') or ''}",
            "transaction_date": rt.date() if hasattr(rt, "date") else rt,
            "bill_code": r.get("return_code"),
            "bill_type": "SALES_RETURN",
            "customer_id": r.get("customer_id"),
            "customer_code": r.get("customer_code") or "",
            "customer_name": r.get("customer_name"),
            "salesman_name": r.get("salesman_name") or "",
            "amount": -amt,
            "invoiced_amount": 0.0,
            "received_amount": 0.0,
            "pending_amount": -amt,
        })

    items.sort(key=lambda x: x.get("transaction_date") or date.min, reverse=True)
    return {
        "data": items,
        "total": len(items),
        "success": True,
        "summary": {
            "total_sales": sum(it["amount"] for it in items if it["amount"] > 0),
            "total_returns": abs(sum(it["amount"] for it in items if it["amount"] < 0)),
            "total_received": sum(it.get("received_amount") or 0 for it in items),
            "total_pending": sum(it.get("pending_amount") or 0 for it in items),
            "balance": sum(it["amount"] for it in items),
            "finance_note": "开票/收款来自 kuaicaiwu 应收与销项发票",
        },
    }


async def product_profit_map(
    tenant_id: int,
    material_ids: List[int],
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
) -> Dict[int, float]:
    """物料 ID → 毛利（出库 revenue - cost）。"""
    if not material_ids:
        return {}
    from apps.common.optional_pro import finance_orm_ready
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    if finance_orm_ready():
        try:
            from apps.common.optional_pro import import_pro_attr

            ManagementReportService = import_pro_attr(
                "apps.kuaicaiwu.services.management_report_service",
                "ManagementReportService",
            )

            days = 365
            if date_start and date_end:
                days = max(1, (date_end.date() - date_start.date()).days + 1)
            svc = ManagementReportService()
            margin_rows = await svc._aggregate_delivery_margin_rows(
                tenant_id, days=min(days, 365), group_by="product"
            )
            return {
                int(r["product_id"]): float(r.get("gross_margin") or 0)
                for r in margin_rows
                if r.get("product_id")
            }
        except Exception as exc:
            logger.warning("product_profit_map finance path failed, fallback delivery items: {}", exc)

    dq = SalesDelivery.filter(tenant_id=tenant_id, deleted_at__isnull=True).exclude(
        status__in=["待出库", "CANCELLED", "已取消"]
    )
    if date_start:
        dq = dq.filter(delivery_time__gte=date_start)
    if date_end:
        dq = dq.filter(delivery_time__lte=date_end)
    dids = await dq.values_list("id", flat=True)
    if not dids:
        return {}
    profit: Dict[int, float] = {}
    for row in await SalesDeliveryItem.filter(tenant_id=tenant_id, delivery_id__in=list(dids)).values(
        "material_id", "total_amount", "unit_cost", "delivery_quantity"
    ):
        mid = int(row["material_id"])
        rev = float(row.get("total_amount") or 0)
        cost = float(row.get("unit_cost") or 0) * float(row.get("delivery_quantity") or 0)
        profit[mid] = profit.get(mid, 0.0) + (rev - cost)
    return profit


def execution_overdue_fields(delivery_date: Any, remaining_qty: float) -> Dict[str, Any]:
    """未交数量行：逾期天数与是否逾期。"""
    today = date.today()
    overdue_days = 0
    is_overdue = False
    if remaining_qty and remaining_qty > 0 and delivery_date:
        d = delivery_date.date() if isinstance(delivery_date, datetime) else delivery_date
        if isinstance(d, date) and d < today:
            overdue_days = (today - d).days
            is_overdue = True
    return {"overdue_days": overdue_days, "is_overdue": is_overdue}


def _ledger_balance_key(row: dict) -> tuple:
    """结存按「物料+仓库」累计；优先稳定 ID，避免名称空值导致每行各自起算。"""
    mid = row.get("material_id")
    wid = row.get("warehouse_id")
    material_key: Any = int(mid) if mid is not None else (str(row.get("material_code") or "").strip() or "")
    warehouse_key: Any = int(wid) if wid is not None else (str(row.get("warehouse_name") or "").strip() or "")
    return (material_key, warehouse_key)


def _report_calendar_day(value: Optional[datetime]) -> date:
    """API 传入的 YYYY-MM-DD 按站点日历日理解，禁止把 naive 墙钟当 UTC。"""
    if value is None:
        return to_site_date(resolve_business_datetime())
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.date()
        return to_site_date(value)
    return value


def resolve_inventory_report_period(
    date_start: Optional[datetime],
    date_end: Optional[datetime],
    *,
    default_start_days: Optional[int] = None,
) -> Tuple[datetime, datetime]:
    """收发存/台账期间：站点日历日 → UTC [start, end)。"""
    now = resolve_business_datetime()
    end_day = _report_calendar_day(date_end)
    if date_start is None:
        if default_start_days is not None:
            start_day = to_site_date(now - timedelta(days=default_start_days))
        else:
            today = to_site_date(now)
            start_day = today.replace(day=1)
    else:
        start_day = _report_calendar_day(date_start)
    start_utc, _ = site_day_bounds_utc(start_day)
    _, end_exclusive = site_day_bounds_utc(end_day)
    return start_utc, end_exclusive


def _event_time_utc(event_time: Any) -> Optional[datetime]:
    if event_time is None:
        return None
    if isinstance(event_time, datetime):
        if event_time.tzinfo is None:
            return coerce_business_datetime_to_utc(event_time)
        return event_time
    return None


def _format_movement_batch_number_for_report(batch_no: Optional[str]) -> str:
    """入库/出库明细批号：隐藏空值与过账占位 DEFAULT。"""
    from apps.kuaizhizao.services.inventory_service import InventoryService

    displayed = InventoryService.format_batch_no_for_display(batch_no)
    return displayed or ""


async def _enrich_inventory_movement_material_fields(
    tenant_id: int,
    events: List[dict],
) -> None:
    """补齐流水行物料名称/规格/单位（库存流水表仅存编码与名称快照）。"""
    need_ids: set[int] = set()
    for ev in events:
        mid = ev.get("material_id")
        if mid is None:
            continue
        if (
            not str(ev.get("material_name") or "").strip()
            or not str(ev.get("material_spec") or "").strip()
            or not str(ev.get("material_unit") or "").strip()
        ):
            need_ids.add(int(mid))
    if not need_ids:
        return

    from apps.master_data.models.material import Material

    rows = await Material.filter(
        tenant_id=tenant_id,
        id__in=list(need_ids),
        deleted_at__isnull=True,
    ).values("id", "name", "specification", "base_unit")
    by_id = {int(row["id"]): row for row in rows}
    for ev in events:
        mid = ev.get("material_id")
        if mid is None:
            continue
        info = by_id.get(int(mid))
        if not info:
            continue
        if not str(ev.get("material_name") or "").strip():
            ev["material_name"] = info.get("name") or ""
        if not str(ev.get("material_spec") or "").strip():
            ev["material_spec"] = info.get("specification") or ""
        if not str(ev.get("material_unit") or "").strip():
            ev["material_unit"] = info.get("base_unit") or ""


async def collect_inventory_movement_events(
    tenant_id: int,
    *,
    date_start: datetime,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
) -> List[dict]:
    """
    收发存/台账共用流水。
    date_start / date_end 为 UTC，date_end 为开区间上界；None 表示不截尾。
    采销走单据，流水排除 purchase_receipt / sales_delivery，避免双计。
    """
    events: List[dict] = []

    async def _append_outbound_delivery():
        from apps.kuaizhizao.models.sales_delivery import SalesDelivery
        from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

        dq = SalesDelivery.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            delivery_time__gte=date_start,
        ).exclude(status__in=["待出库", "CANCELLED", "已取消"])
        if date_end is not None:
            dq = dq.filter(delivery_time__lt=date_end)
        if warehouse_id:
            dq = dq.filter(warehouse_id=warehouse_id)
        heads = {
            h["id"]: h
            for h in await dq.values(
                "id", "delivery_code", "warehouse_id", "warehouse_name", "delivery_time", "deliverer_name"
            )
        }
        if not heads:
            return
        item_q = SalesDeliveryItem.filter(tenant_id=tenant_id, delivery_id__in=list(heads.keys()))
        if material_id:
            item_q = item_q.filter(material_id=material_id)
        for row in await item_q.values(
            "delivery_id",
            "material_id",
            "material_code",
            "material_name",
            "material_spec",
            "material_unit",
            "batch_number",
            "delivery_quantity",
        ):
            head = heads.get(row["delivery_id"], {})
            events.append({
                "event_time": head.get("delivery_time"),
                "doc_type": "销售出库",
                "doc_code": head.get("delivery_code"),
                "material_id": row.get("material_id"),
                "material_code": row.get("material_code"),
                "material_name": row.get("material_name"),
                "material_spec": row.get("material_spec") or "",
                "material_unit": row.get("material_unit") or "",
                "batch_number": row.get("batch_number") or "",
                "warehouse_id": head.get("warehouse_id"),
                "warehouse_name": head.get("warehouse_name") or "",
                "qty_in": 0.0,
                "qty_out": float(row.get("delivery_quantity") or 0),
                "operator": head.get("deliverer_name") or "",
            })

    async def _append_inbound_receipt():
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        rq = PurchaseReceipt.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            receipt_time__gte=date_start,
        )
        if date_end is not None:
            rq = rq.filter(receipt_time__lt=date_end)
        if warehouse_id:
            rq = rq.filter(warehouse_id=warehouse_id)
        heads = {
            h["id"]: h
            for h in await rq.values(
                "id", "receipt_code", "warehouse_id", "warehouse_name", "receipt_time", "receiver_name"
            )
        }
        if not heads:
            return
        item_q = PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id__in=list(heads.keys()))
        if material_id:
            item_q = item_q.filter(material_id=material_id)
        for row in await item_q.values(
            "receipt_id",
            "material_id",
            "material_code",
            "material_name",
            "material_spec",
            "material_unit",
            "batch_number",
            "receipt_quantity",
        ):
            head = heads.get(row["receipt_id"], {})
            events.append({
                "event_time": head.get("receipt_time"),
                "doc_type": "采购入库",
                "doc_code": head.get("receipt_code"),
                "material_id": row.get("material_id"),
                "material_code": row.get("material_code"),
                "material_name": row.get("material_name"),
                "material_spec": row.get("material_spec") or "",
                "material_unit": row.get("material_unit") or "",
                "batch_number": row.get("batch_number") or "",
                "warehouse_id": head.get("warehouse_id"),
                "warehouse_name": head.get("warehouse_name") or "",
                "qty_in": float(row.get("receipt_quantity") or 0),
                "qty_out": 0.0,
                "operator": head.get("receiver_name") or "",
            })

    async def _append_production_movements():
        from tortoise.expressions import Q

        from apps.kuaizhizao.models.material_stock_movement import MaterialStockMovement

        mq = MaterialStockMovement.filter(
            tenant_id=tenant_id,
            created_at__gte=date_start,
        )
        if date_end is not None:
            mq = mq.filter(created_at__lt=date_end)
        mq = mq.exclude(movement_type__in=["purchase_receipt", "sales_delivery"])
        if material_id:
            mq = mq.filter(material_id=material_id)
        # 仓库条件下推 SQL，避免先 .all() 再在 Python 里丢弃
        if warehouse_id is not None:
            mq = mq.filter(
                Q(balance_warehouse_id=warehouse_id)
                | Q(from_warehouse_id=warehouse_id)
                | Q(to_warehouse_id=warehouse_id)
            )
        rows = await mq.order_by("created_at", "id").values(
            "created_at",
            "movement_type",
            "source_doc_type",
            "source_doc_code",
            "material_id",
            "material_code",
            "material_name",
            "batch_no",
            "quantity",
            "balance_warehouse_id",
            "from_warehouse_id",
            "to_warehouse_id",
            "from_warehouse_name",
            "to_warehouse_name",
            "operator_name",
        )
        for r in rows:
            qty = float(r.get("quantity") or 0)
            qty_in, qty_out = resolve_inventory_movement_report_quantities(
                movement_type=r.get("movement_type"),
                quantity=qty,
                source_doc_type=r.get("source_doc_type"),
            )
            bal_wh = r.get("balance_warehouse_id")
            from_wh = r.get("from_warehouse_id")
            to_wh = r.get("to_warehouse_id")
            wh_id = bal_wh or from_wh or to_wh
            wh_name = (
                (r.get("from_warehouse_name") if bal_wh == from_wh else None)
                or (r.get("to_warehouse_name") if bal_wh == to_wh else None)
                or r.get("from_warehouse_name")
                or r.get("to_warehouse_name")
                or ""
            )
            events.append({
                "event_time": r.get("created_at"),
                "doc_type": resolve_inventory_movement_report_doc_type(
                    movement_type=r.get("movement_type"),
                    source_doc_type=r.get("source_doc_type"),
                    quantity=qty,
                ),
                "doc_code": r.get("source_doc_code") or "",
                "material_id": r.get("material_id"),
                "material_code": r.get("material_code") or "",
                "material_name": r.get("material_name") or "",
                "material_spec": "",
                "material_unit": "",
                "batch_number": r.get("batch_no") or "",
                "warehouse_id": wh_id,
                "warehouse_name": wh_name,
                "qty_in": qty_in,
                "qty_out": qty_out,
                "operator": r.get("operator_name") or "",
            })

    await _append_outbound_delivery()
    await _append_inbound_receipt()
    await _append_production_movements()
    await _enrich_inventory_movement_material_fields(tenant_id, events)
    return events


async def build_inventory_summary(
    tenant_id: int,
    current_balances: List[Dict[str, Any]],
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    keyword: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    """
    收发存汇总：期末=期间截止日结存，本期入/出=期间流水，期初=期末-入+出。
    当前批次/线边为「此刻」结存，期间之后的流水回拨到截止日。
    """
    start_utc, end_exclusive = resolve_inventory_report_period(date_start, date_end)
    # 仅取「期初～此刻」：历史期间回拨只需截止日之后到现在的流水，禁止 date_end=None 无上界扫全表
    from core.utils.timezone_utils import resolve_business_datetime

    now_utc = resolve_business_datetime()
    collect_end = now_utc if now_utc > end_exclusive else end_exclusive
    events = await collect_inventory_movement_events(
        tenant_id,
        date_start=start_utc,
        date_end=collect_end,
        warehouse_id=warehouse_id,
    )

    period: Dict[tuple, Dict[str, float]] = {}
    post: Dict[tuple, Dict[str, float]] = {}
    meta: Dict[tuple, Dict[str, Any]] = {}

    def _touch(store: Dict[tuple, Dict[str, float]], key: tuple) -> Dict[str, float]:
        if key not in store:
            store[key] = {"qty_in": 0.0, "qty_out": 0.0}
        return store[key]

    def _remember(key: tuple, row: Dict[str, Any]) -> None:
        cur = meta.get(key) or {}
        if row.get("material_code") and not cur.get("material_code"):
            cur["material_code"] = row.get("material_code")
        if row.get("material_name") and not cur.get("material_name"):
            cur["material_name"] = row.get("material_name")
        if row.get("warehouse_name") and not cur.get("warehouse_name"):
            cur["warehouse_name"] = row.get("warehouse_name")
        cur.setdefault("material_id", row.get("material_id"))
        cur.setdefault("warehouse_id", row.get("warehouse_id"))
        meta[key] = cur

    for bal in current_balances:
        key = _ledger_balance_key(bal)
        _remember(key, bal)
        meta[key]["current_qty"] = meta[key].get("current_qty", 0.0) + float(bal.get("quantity") or 0)

    for ev in events:
        key = _ledger_balance_key(ev)
        _remember(key, ev)
        et = _event_time_utc(ev.get("event_time"))
        bucket = period if et is None or et < end_exclusive else post
        rec = _touch(bucket, key)
        rec["qty_in"] += float(ev.get("qty_in") or 0)
        rec["qty_out"] += float(ev.get("qty_out") or 0)

    items: List[Dict[str, Any]] = []
    for key, info in meta.items():
        current_qty = float(info.get("current_qty") or 0)
        post_in = float(post.get(key, {}).get("qty_in") or 0)
        post_out = float(post.get(key, {}).get("qty_out") or 0)
        inbound = float(period.get(key, {}).get("qty_in") or 0)
        outbound = float(period.get(key, {}).get("qty_out") or 0)
        closing = current_qty - post_in + post_out
        opening = closing - inbound + outbound
        if opening == 0 and inbound == 0 and outbound == 0 and closing == 0:
            continue
        wid = info.get("warehouse_id")
        items.append({
            "id": f"{info.get('material_id') or key[0]}:{wid if wid is not None else 'none'}",
            "material_id": info.get("material_id"),
            "material_code": info.get("material_code") or "",
            "material_name": info.get("material_name") or "",
            "warehouse_id": wid,
            "warehouse_name": str(info.get("warehouse_name") or "").strip() or "未配置仓库",
            "opening_qty": round(opening, 4),
            "inbound_qty": round(inbound, 4),
            "outbound_qty": round(outbound, 4),
            "closing_qty": round(closing, 4),
        })

    kw = (keyword or "").strip().lower()
    if kw:
        items = [
            it
            for it in items
            if kw in str(it.get("material_code") or "").lower()
            or kw in str(it.get("material_name") or "").lower()
            or kw in str(it.get("warehouse_name") or "").lower()
        ]

    items.sort(key=lambda it: (str(it.get("material_code") or ""), str(it.get("warehouse_name") or "")))
    summary = {
        "opening_qty": round(sum(it["opening_qty"] for it in items), 4),
        "inbound_qty": round(sum(it["inbound_qty"] for it in items), 4),
        "outbound_qty": round(sum(it["outbound_qty"] for it in items), 4),
        "closing_qty": round(sum(it["closing_qty"] for it in items), 4),
    }
    total = len(items)
    # 分页由 report_service.apply_report_list_query → finalize_report_items 统一处理；
    # 此处若再 slice，API 层二次分页会把 total 压成当前页行数，前端永远只有一页。
    return {
        "data": items,
        "total": total,
        "success": True,
        "summary": summary,
    }


async def _ledger_current_qty_by_key(
    tenant_id: int,
    *,
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
) -> Dict[tuple, float]:
    """收发存明细期初：物料+仓库当前批次合计（与汇总期末同源口径）。"""
    from apps.master_data.models.material_batch import MaterialBatch

    q = MaterialBatch.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if warehouse_id is not None:
        q = q.filter(warehouse_id=int(warehouse_id))
    if material_id is not None:
        q = q.filter(material_id=int(material_id))
    bal: Dict[tuple, float] = {}
    for row in await q.values("material_id", "warehouse_id", "quantity"):
        key = _ledger_balance_key(
            {
                "material_id": row.get("material_id"),
                "warehouse_id": row.get("warehouse_id"),
            }
        )
        bal[key] = bal.get(key, 0.0) + float(row.get("quantity") or 0)
    return bal


async def build_inventory_ledger(
    tenant_id: int,
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
    keyword: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    """库存收发明细：按物料+仓库滚动结存（含期初；非跨物料合计）。"""
    start_utc, end_exclusive = resolve_inventory_report_period(
        date_start, date_end, default_start_days=90,
    )
    now_utc = resolve_business_datetime()
    collect_end = now_utc if now_utc > end_exclusive else end_exclusive
    # 拉「期初～此刻」流水：用此刻结存回算期初，再只展示期间内行
    all_events = await collect_inventory_movement_events(
        tenant_id,
        date_start=start_utc,
        date_end=collect_end,
        warehouse_id=warehouse_id,
        material_id=material_id,
    )
    kw = (keyword or "").strip().lower()

    all_events.sort(
        key=lambda e: (
            e.get("event_time") or datetime.min,
            int(e.get("material_id") or 0),
            str(e.get("doc_code") or ""),
        )
    )
    current_by_key = await _ledger_current_qty_by_key(
        tenant_id, warehouse_id=warehouse_id, material_id=material_id
    )
    delta_since_start: Dict[tuple, float] = {}
    for row in all_events:
        key = _ledger_balance_key(row)
        delta = float(row.get("qty_in") or 0) - float(row.get("qty_out") or 0)
        delta_since_start[key] = delta_since_start.get(key, 0.0) + delta

    opening: Dict[tuple, float] = {}
    for key, cur in current_by_key.items():
        opening[key] = cur - float(delta_since_start.get(key) or 0.0)
    for key, delta in delta_since_start.items():
        if key not in opening:
            opening[key] = 0.0 - float(delta)

    events = [
        e
        for e in all_events
        if (et := _event_time_utc(e.get("event_time"))) is None or et < end_exclusive
    ]

    # 时间正序滚动结存（期初种子），再倒序展示（新在前）
    balance: Dict[tuple, float] = dict(opening)
    for idx, row in enumerate(events):
        key = _ledger_balance_key(row)
        delta = float(row.get("qty_in") or 0) - float(row.get("qty_out") or 0)
        balance[key] = float(balance.get(key) or 0.0) + delta
        row["balance_qty"] = round(balance[key], 4)
        et = row.get("event_time")
        row["event_date"] = et.strftime("%Y-%m-%d %H:%M") if et else None
        row["order_code"] = row.get("doc_code")
        row["type"] = row.get("doc_type")
        row["quantity"] = delta
        row["id"] = (
            f"{row.get('doc_code') or ''}:{row.get('material_id') or row.get('material_code') or ''}:"
            f"{row.get('warehouse_id') or ''}:{idx}"
        )

    # 关键词仅影响展示，不打断结存累计
    if kw:
        events = [
            e
            for e in events
            if kw in str(e.get("material_code") or "").lower()
            or kw in str(e.get("material_name") or "").lower()
            or kw in str(e.get("doc_code") or "").lower()
            or kw in str(e.get("warehouse_name") or "").lower()
        ]

    events.reverse()

    total_in = sum(float(e.get("qty_in") or 0) for e in events)
    total_out = sum(float(e.get("qty_out") or 0) for e in events)
    total = len(events)

    return {
        "data": events,
        "total": total,
        "success": True,
        "summary": {
            "total_in": total_in,
            "total_out": total_out,
            "line_count": total,
        },
    }


async def build_warehouse_movement_detail(
    tenant_id: int,
    *,
    direction: str,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
    keyword: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    """入库/出库明细：一行一物料，默认按业务时间倒序。"""
    if direction not in {"inbound", "outbound"}:
        raise ValueError(f"invalid direction: {direction}")
    start_utc, end_exclusive = resolve_inventory_report_period(
        date_start, date_end, default_start_days=90,
    )
    events = await collect_inventory_movement_events(
        tenant_id,
        date_start=start_utc,
        date_end=end_exclusive,
        warehouse_id=warehouse_id,
        material_id=material_id,
    )

    qty_key = "qty_in" if direction == "inbound" else "qty_out"
    filtered = filter_inventory_movement_events_by_direction(events, direction)

    kw = (keyword or "").strip().lower()
    if kw:
        filtered = [
            ev
            for ev in filtered
            if kw in str(ev.get("material_code") or "").lower()
            or kw in str(ev.get("material_name") or "").lower()
            or kw in str(ev.get("doc_code") or "").lower()
            or kw in str(ev.get("warehouse_name") or "").lower()
            or kw in str(ev.get("doc_type") or "").lower()
        ]

    rows: List[Dict[str, Any]] = []
    for idx, ev in enumerate(filtered):
        et = _event_time_utc(ev.get("event_time"))
        sort_key = et.isoformat() if et else ""
        display_at = et.strftime("%Y-%m-%d %H:%M") if et else None
        qty = float(ev.get(qty_key) or 0)
        if direction == "outbound":
            qty = abs(qty)
        rows.append({
            "id": (
                f"{ev.get('doc_code') or 'doc'}:"
                f"{ev.get('material_id') or ev.get('material_code') or 'mat'}:"
                f"{ev.get('warehouse_id') or 'wh'}:{idx}"
            ),
            "event_at": display_at,
            "event_time": sort_key,
            "order_code": ev.get("doc_code") or "",
            "doc_type": ev.get("doc_type") or "",
            "material_code": ev.get("material_code") or "",
            "material_name": ev.get("material_name") or "",
            "material_spec": ev.get("material_spec") or "",
            "material_unit": ev.get("material_unit") or "",
            "batch_number": _format_movement_batch_number_for_report(ev.get("batch_number")),
            "warehouse_name": ev.get("warehouse_name") or "",
            "quantity": round(qty, 4),
            "operator": ev.get("operator") or "",
        })

    rows.sort(key=lambda row: row.get("event_time") or "", reverse=True)
    total_qty = round(sum(float(row.get("quantity") or 0) for row in rows), 4)
    total = len(rows)
    return {
        "data": rows,
        "total": total,
        "success": True,
        "summary": {
            "quantity": total_qty,
            "line_count": total,
        },
    }


async def build_inbound_detail(
    tenant_id: int,
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
    keyword: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    return await build_warehouse_movement_detail(
        tenant_id,
        direction="inbound",
        date_start=date_start,
        date_end=date_end,
        warehouse_id=warehouse_id,
        material_id=material_id,
        keyword=keyword,
        skip=skip,
        limit=limit,
    )


async def build_outbound_detail(
    tenant_id: int,
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
    keyword: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    return await build_warehouse_movement_detail(
        tenant_id,
        direction="outbound",
        date_start=date_start,
        date_end=date_end,
        warehouse_id=warehouse_id,
        material_id=material_id,
        keyword=keyword,
        skip=skip,
        limit=limit,
    )


async def build_slow_moving_inventory(
    tenant_id: int,
    *,
    stale_days: int = 90,
    warehouse_id: Optional[int] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    """呆滞料：MaterialBatch 在库 + 库龄（updated_at 早于 stale_days）。"""
    from apps.master_data.models.material_batch import MaterialBatch

    days = max(1, min(int(stale_days or 90), 3650))
    now = resolve_business_datetime()
    cutoff = now - timedelta(days=days)
    q = MaterialBatch.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        quantity__gt=0,
        status="in_stock",
        updated_at__lt=cutoff,
    )
    if warehouse_id:
        q = q.filter(warehouse_id=int(warehouse_id))
    total = await q.count()
    # 完整结果交报表 finalize 做分页；此处仍按 order 拉全量（体量受在库批次约束）
    batches = await q.order_by("updated_at").prefetch_related("material").all()
    today = now.date()
    items = []
    for b in batches:
        ut = b.updated_at
        age_days = (today - ut.date()).days if ut else days
        material = getattr(b, "material", None)
        items.append({
            "batch_no": b.batch_no,
            "material_code": material.main_code if material else "N/A",
            "material_name": material.name if material else "未知",
            "quantity": float(b.quantity or 0),
            "last_move_date": to_api_isoformat(ut.date()) if ut else None,
            "age_days": age_days,
            "warehouse_id": int(getattr(b, "warehouse_id", 0) or 0),
            "warehouse_name": "",
        })
    return {
        "data": items,
        "total": total,
        "success": True,
        "summary": {"stale_days": days, "material_count": total},
    }


async def build_fifo_exception_audit(
    tenant_id: int,
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    warehouse_id: Optional[int] = None,
    skip: int = 0,
    limit: int = 100,
) -> Dict[str, Any]:
    """
    FIFO 例外抽查：出库（流水数量为负）时，按当前 fifo_mode 仍存在更应先出的批次余额。

    以 MaterialStockMovement 滚动重建批号余额；专供审厂导出，非实时拦截列表。
    """
    from apps.kuaizhizao.models.material_stock_movement import MaterialStockMovement
    from apps.kuaizhizao.services.fifo_policy import (
        fifo_mode_label,
        is_batch_before,
        normalize_fifo_mode,
        resolve_fifo_settings,
    )
    from apps.master_data.models.material_batch import MaterialBatch
    from infra.services.business_config_service import BusinessConfigService

    cfg = await BusinessConfigService().get_business_config(tenant_id)
    _, fifo_mode = resolve_fifo_settings(cfg)
    fifo_mode = normalize_fifo_mode(fifo_mode)
    mode_label = fifo_mode_label(fifo_mode)

    now = resolve_business_datetime()
    end_at = date_end if date_end is not None else now
    start_at = date_start if date_start is not None else (end_at - timedelta(days=90))

    outbound_q = MaterialStockMovement.filter(
        tenant_id=tenant_id,
        created_at__gte=start_at,
        created_at__lte=end_at,
        quantity__lt=0,
    )
    if warehouse_id:
        wid = int(warehouse_id)
        outbound_q = outbound_q.filter(balance_warehouse_id=wid)

    outbound_material_ids = list(
        {
            int(mid)
            for mid in await outbound_q.limit(5000).values_list("material_id", flat=True)
            if mid
        }
    )
    if not outbound_material_ids:
        return {
            "data": [],
            "total": 0,
            "success": True,
            "summary": {
                "exception_count": 0,
                "fifo_mode": fifo_mode,
                "scanned_outbound": 0,
            },
        }

    # 余额重建需窗口前入库，向前多取一年流水
    history_start = start_at - timedelta(days=365)
    hist_q = MaterialStockMovement.filter(
        tenant_id=tenant_id,
        material_id__in=outbound_material_ids,
        created_at__gte=history_start,
        created_at__lte=end_at,
    )
    if warehouse_id:
        hist_q = hist_q.filter(balance_warehouse_id=int(warehouse_id))

    history = (
        await hist_q.order_by("created_at", "id")
        .limit(30000)
        .values(
            "id",
            "material_id",
            "material_code",
            "batch_no",
            "quantity",
            "created_at",
            "source_doc_type",
            "source_doc_code",
            "from_warehouse_name",
            "balance_warehouse_id",
            "operator_name",
        )
    )
    if not history:
        return {
            "data": [],
            "total": 0,
            "success": True,
            "summary": {
                "exception_count": 0,
                "fifo_mode": fifo_mode,
                "scanned_outbound": 0,
            },
        }

    material_ids = sorted({int(r["material_id"]) for r in history if r.get("material_id")})
    batches = await MaterialBatch.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        material_id__in=material_ids,
    ).prefetch_related("material").all()

    batches_by_mat: Dict[int, List[Any]] = {}
    batch_by_mat_bn: Dict[Tuple[int, str], Any] = {}
    for b in batches:
        mid = int(b.material_id)
        bn = str(b.batch_no or "").strip() or "DEFAULT"
        batches_by_mat.setdefault(mid, []).append(b)
        batch_by_mat_bn[(mid, bn)] = b

    bal: Dict[Tuple[int, str], float] = {}
    exceptions: List[Dict[str, Any]] = []
    scanned_outbound = 0
    eps = 1e-6

    for row in history:
        mid = int(row["material_id"] or 0)
        if mid <= 0:
            continue
        bn = str(row.get("batch_no") or "").strip() or "DEFAULT"
        qty = float(row.get("quantity") or 0)
        key = (mid, bn)
        bal[key] = bal.get(key, 0.0) + qty

        created = row.get("created_at")
        in_window = True
        if created is not None:
            in_window = created >= start_at and created <= end_at
        if not in_window or qty >= -eps:
            continue

        scanned_outbound += 1
        issued = batch_by_mat_bn.get(key)
        if issued is None:
            continue

        older = None
        older_qty = 0.0
        for sibling in batches_by_mat.get(mid, []):
            if int(getattr(sibling, "id", 0) or 0) == int(getattr(issued, "id", 0) or 0):
                continue
            if not is_batch_before(sibling, issued, fifo_mode):
                continue
            sbn = str(sibling.batch_no or "").strip() or "DEFAULT"
            sq = bal.get((mid, sbn), 0.0)
            if sq > eps:
                older = sibling
                older_qty = sq
                break
        if older is None:
            continue

        material = getattr(issued, "material", None) or getattr(older, "material", None)
        exceptions.append(
            {
                "id": int(row["id"]),
                "event_at": to_api_isoformat(created) if created else None,
                "material_id": mid,
                "material_code": (material.main_code if material else None)
                or row.get("material_code")
                or "N/A",
                "material_name": material.name if material else "未知",
                "issued_batch_no": bn,
                "issued_qty": abs(qty),
                "preferred_batch_no": str(older.batch_no or "").strip() or "DEFAULT",
                "preferred_batch_qty_at_event": round(older_qty, 4),
                "preferred_production_date": to_api_isoformat(older.production_date)
                if older.production_date
                else None,
                "preferred_expiry_date": to_api_isoformat(older.expiry_date)
                if older.expiry_date
                else None,
                "fifo_mode": fifo_mode,
                "fifo_mode_label": mode_label,
                "source_doc_type": row.get("source_doc_type"),
                "source_doc_code": row.get("source_doc_code"),
                "warehouse_name": row.get("from_warehouse_name") or "",
                "operator_name": row.get("operator_name") or "",
            }
        )

    total = len(exceptions)
    lim = max(1, min(int(limit or 100), REPORT_LIST_MAX_LIMIT))
    sk = max(0, int(skip or 0))
    return {
        "data": exceptions,
        "total": total,
        "success": True,
        "summary": {
            "exception_count": total,
            "fifo_mode": fifo_mode,
            "scanned_outbound": scanned_outbound,
        },
    }


async def build_purchase_reconciliation(
    tenant_id: int,
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    skip: int = 0,
    limit: int = 100,
    status: Optional[str] = None,
    supplier_name: Optional[str] = None,
    order_ids: Optional[List[int]] = None,
) -> Dict[str, Any]:
    """采购对账：PO + 入库 + 发票 + 应付已付。"""
    from apps.common.optional_pro import finance_orm_ready
    from apps.kuaizhizao.models.purchase_order import PurchaseOrder
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.services.report_service import ReportService

    finance_ready = finance_orm_ready()
    Payable = None
    PurchaseInvoice = None
    if finance_ready:
        from apps.kuaizhizao.finance.models.payable import Payable
        from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice

    pq = PurchaseOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if order_ids is not None:
        if not order_ids:
            return {
                "data": [],
                "total": 0,
                "success": True,
                "summary": {
                    "order_amount": 0.0,
                    "received_amount": 0.0,
                    "invoiced_amount": 0.0,
                    "paid_amount": 0.0,
                    "pending_amount": 0.0,
                },
            }
        pq = pq.filter(id__in=order_ids)
    if date_start:
        pq = pq.filter(order_date__gte=date_start.date())
    if date_end:
        pq = pq.filter(order_date__lte=date_end.date())
    if status:
        pq = pq.filter(status=status)
    kw = str(supplier_name or "").strip()
    if kw:
        pq = pq.filter(supplier_name__icontains=kw)

    from tortoise.functions import Sum

    all_po_ids = list(await pq.values_list("id", flat=True))
    total = len(all_po_ids)
    lim = max(1, min(int(limit or 100), REPORT_LIST_MAX_LIMIT))
    sk = max(0, int(skip or 0))
    orders = await pq.order_by("-order_date").values(
        "id", "order_code", "order_date", "supplier_id", "supplier_name", "total_amount", "status",
    )
    order_amount_sum = 0.0
    if all_po_ids:
        agg = await PurchaseOrder.filter(id__in=all_po_ids).annotate(
            total_amt=Sum("total_amount")
        ).values("total_amt")
        order_amount_sum = float(agg[0]["total_amt"] or 0) if agg else 0.0

    received_by_po: Dict[int, float] = {}
    if all_po_ids:
        for r in await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            purchase_order_id__in=all_po_ids,
            deleted_at__isnull=True,
        ).values("purchase_order_id", "total_amount"):
            pid = r.get("purchase_order_id")
            if pid:
                received_by_po[int(pid)] = received_by_po.get(int(pid), 0.0) + float(r.get("total_amount") or 0)

    invoiced_by_po: Dict[int, float] = {}
    payable_ids_by_po: Dict[int, set] = {}
    if all_po_ids and finance_ready and PurchaseInvoice is not None and Payable is not None:
        for inv in await PurchaseInvoice.filter(
            tenant_id=tenant_id,
            purchase_order_id__in=all_po_ids,
            deleted_at__isnull=True,
        ).values("purchase_order_id", "total_amount", "payable_id"):
            pid = inv.get("purchase_order_id")
            if not pid:
                continue
            pid = int(pid)
            invoiced_by_po[pid] = invoiced_by_po.get(pid, 0.0) + float(inv.get("total_amount") or 0)
            if inv.get("payable_id"):
                payable_ids_by_po.setdefault(pid, set()).add(int(inv["payable_id"]))

        for p in await Payable.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            source_type="purchase_order",
            source_id__in=all_po_ids,
        ).values("id", "source_id"):
            sid = p.get("source_id")
            if sid:
                payable_ids_by_po.setdefault(int(sid), set()).add(int(p["id"]))

    paid_map: Dict[int, float] = {}
    all_payable_ids = {i for ids in payable_ids_by_po.values() for i in ids}
    if all_payable_ids and finance_ready and Payable is not None:
        for p in await Payable.filter(
            id__in=list(all_payable_ids),
            deleted_at__isnull=True,
        ).values("id", "paid_amount"):
            paid_map[int(p["id"])] = float(p.get("paid_amount") or 0)

    code_map = await ReportService._supplier_code_map(
        tenant_id, [o.get("supplier_id") for o in orders]
    )
    items = []
    for o in orders:
        pid = int(o["id"])
        sid = o.get("supplier_id")
        order_amt = float(o.get("total_amount") or 0)
        paid = sum(paid_map.get(i, 0.0) for i in payable_ids_by_po.get(pid, set()))
        items.append({
            "id": pid,
            "order_code": o.get("order_code") or "",
            "order_date": o.get("order_date"),
            "supplier_id": sid,
            "supplier_code": code_map.get(int(sid), "") if sid is not None else "",
            "supplier_name": o.get("supplier_name") or "",
            "order_amount": order_amt,
            "received_amount": received_by_po.get(pid, 0.0),
            "invoiced_amount": invoiced_by_po.get(pid, 0.0),
            "paid_amount": paid,
            "pending_amount": max(0.0, order_amt - paid),
            "status": o.get("status") or "",
        })

    paid_total = sum(paid_map.get(i, 0.0) for ids in payable_ids_by_po.values() for i in ids)
    return {
        "data": items,
        "total": total,
        "success": True,
        "summary": {
            "order_amount": order_amount_sum,
            "received_amount": sum(received_by_po.values()),
            "invoiced_amount": sum(invoiced_by_po.values()),
            "paid_amount": paid_total,
            "pending_amount": max(0.0, order_amount_sum - paid_total),
        },
    }


async def build_purchase_reconciliation_order_detail(
    tenant_id: int,
    purchase_order_id: int,
) -> Dict[str, Any]:
    """采购对账报表：单张采购订单的物料行与关联入库/收票/应付。"""
    from apps.common.optional_pro import finance_orm_ready
    from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt

    po = await PurchaseOrder.filter(
        tenant_id=tenant_id,
        id=int(purchase_order_id),
        deleted_at__isnull=True,
    ).first()
    if not po:
        raise ValidationError("采购订单不存在")

    line_rows = await PurchaseOrderItem.filter(
        tenant_id=tenant_id,
        order_id=int(purchase_order_id),
        deleted_at__isnull=True,
    ).order_by("id").values(
        "id",
        "material_code",
        "material_name",
        "material_spec",
        "unit",
        "ordered_quantity",
        "received_quantity",
        "unit_price",
        "total_price",
    )
    items: List[Dict[str, Any]] = []
    for row in line_rows:
        items.append({
            "material_code": row.get("material_code") or "",
            "material_name": row.get("material_name") or "",
            "material_spec": row.get("material_spec") or "",
            "unit": row.get("unit") or "",
            "quantity": float(row.get("ordered_quantity") or 0),
            "received_quantity": float(row.get("received_quantity") or 0),
            "unit_price": float(row["unit_price"]) if row.get("unit_price") is not None else None,
            "amount": float(row["total_price"]) if row.get("total_price") is not None else None,
        })

    related: List[Dict[str, Any]] = []
    for r in await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        purchase_order_id=int(purchase_order_id),
        deleted_at__isnull=True,
    ).order_by("-receipt_time").values(
        "id", "receipt_code", "receipt_time", "total_amount", "status",
    ):
        related.append({
            "doc_kind": "purchase_receipt",
            "doc_id": int(r["id"]),
            "doc_code": r.get("receipt_code") or "",
            "doc_date": r.get("receipt_time"),
            "amount": float(r.get("total_amount") or 0),
            "status": r.get("status") or "",
        })

    finance_ready = finance_orm_ready()
    if finance_ready:
        from apps.kuaizhizao.finance.models.payable import Payable
        from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice

        payable_ids: set[int] = set()
        invoice_rows = await PurchaseInvoice.filter(
            tenant_id=tenant_id,
            purchase_order_id=int(purchase_order_id),
            deleted_at__isnull=True,
        ).order_by("-invoice_date").values(
            "id", "invoice_code", "invoice_date", "total_amount", "status", "payable_id",
        )
        for inv in invoice_rows:
            related.append({
                "doc_kind": "purchase_invoice",
                "doc_id": int(inv["id"]),
                "doc_code": inv.get("invoice_code") or "",
                "doc_date": inv.get("invoice_date"),
                "amount": float(inv.get("total_amount") or 0),
                "status": inv.get("status") or "",
            })
            if inv.get("payable_id"):
                payable_ids.add(int(inv["payable_id"]))

        for p in await Payable.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            source_type="purchase_order",
            source_id=int(purchase_order_id),
        ).values("id", "payable_code", "due_date", "total_amount", "paid_amount", "status"):
            payable_ids.add(int(p["id"]))

        if payable_ids:
            for p in await Payable.filter(
                id__in=list(payable_ids),
                tenant_id=tenant_id,
                deleted_at__isnull=True,
            ).order_by("-due_date").values(
                "id", "payable_code", "due_date", "total_amount", "paid_amount", "status",
            ):
                related.append({
                    "doc_kind": "payable",
                    "doc_id": int(p["id"]),
                    "doc_code": p.get("payable_code") or "",
                    "doc_date": p.get("due_date"),
                    "amount": float(p.get("total_amount") or 0),
                    "paid_amount": float(p.get("paid_amount") or 0),
                    "status": p.get("status") or "",
                })

    return {"items": items, "related_documents": related}


async def build_production_delay_warning(
    tenant_id: int,
    *,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    skip: int = 0,
    limit: int = 100,
    keyword: Optional[str] = None,
    order_by: Optional[str] = None,
    status: Optional[str] = None,
    order_code: Optional[str] = None,
    product_name: Optional[str] = None,
) -> Dict[str, Any]:
    from datetime import time as dt_time
    from tortoise.expressions import Q
    from apps.kuaizhizao.models.work_order import WorkOrder
    from apps.kuaizhizao.services.report_service import (
        PRODUCTION_DELAY_WARNING_SORT,
        _resolve_production_report_order_by,
    )

    site_today = to_site_date(resolve_business_datetime())
    today_start = coerce_business_datetime_to_utc(datetime.combine(site_today, dt_time.min))
    q = WorkOrder.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
        status__in=["released", "in_progress"],
    )
    if date_start:
        q = q.filter(planned_end_date__gte=date_start)
    if date_end:
        q = q.filter(planned_end_date__lte=date_end)
    q = q.filter(planned_end_date__lt=today_start)
    if status:
        q = q.filter(status=status)
    oc = (order_code or "").strip()
    if oc:
        q = q.filter(code__icontains=oc)
    pn = (product_name or "").strip()
    if pn:
        q = q.filter(product_name__icontains=pn)
    kw = (keyword or "").strip()
    if kw:
        q = q.filter(Q(code__icontains=kw) | Q(product_name__icontains=kw))
    total = await q.count()
    lim = max(1, min(int(limit or 100), REPORT_LIST_MAX_LIMIT))
    sk = max(0, int(skip or 0))
    order_clause = _resolve_production_report_order_by(
        order_by,
        PRODUCTION_DELAY_WARNING_SORT,
        "planned_end_date",
        field_aliases={"material_name": "product_name", "overdue_days": "planned_end_date"},
    )
    rows = await q.order_by(order_clause).values(
        "id",
        "code",
        "product_code",
        "product_name",
        "planned_end_date",
        "status",
        "quantity",
        "completed_quantity",
    )
    items = []
    for it in rows:
        ped = it.get("planned_end_date")
        ped_d = ped.date() if isinstance(ped, datetime) else ped
        overdue = (site_today - ped_d).days if isinstance(ped_d, date) else 0
        items.append({
            "id": it.get("id"),
            "code": it.get("code") or "",
            "order_code": it.get("code") or "",
            "product_code": it.get("product_code") or "",
            "material_name": it.get("product_name") or "",
            "planned_end_date": to_api_isoformat(ped_d) if isinstance(ped_d, date) else None,
            "status": it.get("status") or "",
            "plan_qty": float(it.get("quantity") or 0),
            "completed_qty": float(it.get("completed_quantity") or 0),
            "is_overdue": overdue > 0,
            "overdue_days": overdue,
        })
    return {"data": items, "total": total, "success": True, "summary": {"overdue_count": total}}


async def build_outsource_work_order_query(
    tenant_id: int,
    *,
    skip: int = 0,
    limit: int = 100,
    date_start: Optional[datetime] = None,
    date_end: Optional[datetime] = None,
    keyword: Optional[str] = None,
    order_by: Optional[str] = None,
    status: Optional[str] = None,
    order_code: Optional[str] = None,
    product_name: Optional[str] = None,
    supplier_name: Optional[str] = None,
) -> Dict[str, Any]:
    from tortoise.expressions import Q
    from apps.kuaizhizao.models.outsource_work_order import OutsourceWorkOrder
    from apps.kuaizhizao.services.report_service import (
        PRODUCTION_OUTSOURCE_QUERY_SORT,
        _resolve_production_report_order_by,
    )

    q = OutsourceWorkOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if date_start:
        q = q.filter(created_at__gte=date_start)
    if date_end:
        q = q.filter(created_at__lte=date_end)
    if status:
        q = q.filter(status=status)
    oc = (order_code or "").strip()
    if oc:
        q = q.filter(code__icontains=oc)
    pn = (product_name or "").strip()
    if pn:
        q = q.filter(product_name__icontains=pn)
    sn = (supplier_name or "").strip()
    if sn:
        q = q.filter(supplier_name__icontains=sn)
    kw = (keyword or "").strip()
    if kw:
        q = q.filter(
            Q(code__icontains=kw) | Q(product_name__icontains=kw) | Q(supplier_name__icontains=kw)
        )
    total = await q.count()
    lim = max(1, min(int(limit or 100), REPORT_LIST_MAX_LIMIT))
    sk = max(0, int(skip or 0))
    order_clause = _resolve_production_report_order_by(
        order_by,
        PRODUCTION_OUTSOURCE_QUERY_SORT,
        "-created_at",
        field_aliases={"order_code": "code", "order_qty": "quantity", "plan_qty": "quantity", "order_date": "created_at"},
    )
    rows = await q.order_by(order_clause).values(
        "id",
        "code",
        "supplier_name",
        "product_code",
        "product_name",
        "quantity",
        "status",
        "planned_end_date",
        "created_at",
        "total_amount",
    )
    items = []
    for r in rows:
        ped = r.get("planned_end_date")
        created = r.get("created_at")
        items.append({
            "id": r.get("id"),
            "order_code": r.get("code") or "",
            "supplier_name": r.get("supplier_name") or "",
            "product_code": r.get("product_code") or "",
            "product_name": r.get("product_name") or "",
            "plan_qty": float(r.get("quantity") or 0),
            "order_qty": float(r.get("quantity") or 0),
            "amount": float(r.get("total_amount") or 0),
            "status": r.get("status") or "",
            "planned_end_date": to_api_isoformat(ped.date()) if ped and hasattr(ped, "date") else (to_api_isoformat(ped) if ped else None),
            "order_date": created,
            "created_at": created,
        })
    return {"data": items, "total": total, "success": True}


async def build_outsource_material_reconciliation(
    tenant_id: int,
    *,
    skip: int = 0,
    limit: int = 100,
    keyword: Optional[str] = None,
    order_by: Optional[str] = None,
    status: Optional[str] = None,
    work_order_code: Optional[str] = None,
) -> Dict[str, Any]:
    from tortoise.expressions import Q
    from apps.kuaizhizao.models.outsource_work_order import OutsourceMaterialIssue, OutsourceMaterialReturn
    from apps.kuaizhizao.services.report_service import (
        PRODUCTION_OUTSOURCE_RECON_SORT,
        _resolve_production_report_order_by,
    )

    q = OutsourceMaterialIssue.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    if status:
        q = q.filter(status=status)
    woc = (work_order_code or "").strip()
    if woc:
        q = q.filter(outsource_work_order_code__icontains=woc)
    kw = (keyword or "").strip()
    if kw:
        q = q.filter(
            Q(code__icontains=kw)
            | Q(outsource_work_order_code__icontains=kw)
            | Q(material_code__icontains=kw)
            | Q(material_name__icontains=kw)
        )
    total = await q.count()
    lim = max(1, min(int(limit or 100), REPORT_LIST_MAX_LIMIT))
    sk = max(0, int(skip or 0))
    order_clause = _resolve_production_report_order_by(
        order_by,
        PRODUCTION_OUTSOURCE_RECON_SORT,
        "-created_at",
        field_aliases={"issue_code": "code", "issued_qty": "quantity"},
    )
    rows = await q.order_by(order_clause).values(
        "id",
        "code",
        "outsource_work_order_code",
        "material_code",
        "material_name",
        "quantity",
        "status",
    )
    issue_ids = [int(r["id"]) for r in rows if r.get("id")]
    returned_by_issue: Dict[int, float] = {}
    if issue_ids:
        for ret in await OutsourceMaterialReturn.filter(
            tenant_id=tenant_id,
            outsource_material_issue_id__in=issue_ids,
            deleted_at__isnull=True,
            status="completed",
        ).values("outsource_material_issue_id", "quantity"):
            iid = int(ret.get("outsource_material_issue_id") or 0)
            returned_by_issue[iid] = returned_by_issue.get(iid, 0.0) + float(ret.get("quantity") or 0)

    items = []
    for r in rows:
        issued = float(r.get("quantity") or 0)
        returned = returned_by_issue.get(int(r["id"]), 0.0)
        items.append({
            "id": r.get("id"),
            "issue_code": r.get("code") or "",
            "outsource_work_order_code": r.get("outsource_work_order_code") or "",
            "material_code": r.get("material_code") or "",
            "material_name": r.get("material_name") or "",
            "issued_qty": issued,
            "returned_qty": returned,
            "balance_qty": issued - returned,
            "status": r.get("status") or "",
        })
    return {"data": items, "total": total, "success": True}


def inspection_pass_rate_row(row: dict) -> dict:
    """为检验行补充合格率（0–100），数量只取单据字段。"""
    sample = float(row.get("inspection_quantity") or row.get("sample_quantity") or 0)
    qualified = float(row.get("qualified_quantity") or row.get("pass_quantity") or 0)
    unqualified = float(row.get("unqualified_quantity") or 0)
    rate = round(qualified / sample * 100, 2) if sample else 0.0
    return {
        **row,
        "sample_qty": sample,
        "qualified_qty": qualified,
        "unqualified_qty": unqualified,
        "unit": row.get("material_unit") or row.get("unit") or "",
        "pass_rate": rate,
    }


def parse_column_filters_param(raw: Optional[Any]) -> List[Dict[str, Any]]:
    """解析前端 column_filters JSON 查询参数。"""
    from apps.kuaizhizao.utils.column_filters import parse_column_filters_param as _parse

    return _parse(raw)


def _row_field_value(row: Dict[str, Any], field: str) -> Any:
    if field in row:
        return row.get(field)
    parts = field.split(".")
    cur: Any = row
    for part in parts:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(part)
    return cur


def _coerce_filter_number(value: Any) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


REPORT_COLUMN_FILTER_BLANK = "__blank__"
REPORT_COLUMN_FILTER_NONE = "__none__"


def _normalize_filter_compare_token(field: str, raw: Any) -> str:
    from apps.kuaizhizao.utils.column_filters import is_status_field, normalize_status_token

    text = str(raw or "").strip()
    if not text:
        return ""
    if is_status_field(field):
        return normalize_status_token(text)
    return text


def _column_filter_value_key(raw: Any) -> str:
    if raw is None or raw == "":
        return REPORT_COLUMN_FILTER_BLANK
    return str(raw)


def _match_column_filter(row: Dict[str, Any], flt: Dict[str, Any]) -> bool:
    field = str(flt.get("field") or "").strip()
    if not field:
        return True
    raw = _row_field_value(row, field)
    # 行上确无该字段时不误杀（空字符串仍参与匹配）
    if raw is None and "." not in field and field not in row:
        return True
    op = str(flt.get("op") or "contains").strip()
    if op == "isnull":
        flag = flt.get("value")
        is_null = raw is None or raw == ""
        if flag is False or flag == "false" or flag == 0 or flag == "0":
            return not is_null
        return is_null
    if op == "in":
        values = flt.get("value")
        if not isinstance(values, list) or not values:
            return True
        raw_tokens = {str(v) for v in values}
        if REPORT_COLUMN_FILTER_NONE in raw_tokens:
            return False
        if raw in (None, ""):
            return REPORT_COLUMN_FILTER_BLANK in raw_tokens or "" in raw_tokens
        key = _normalize_filter_compare_token(field, raw)
        allowed = {_normalize_filter_compare_token(field, v) for v in values}
        return key in allowed
    if op == "nin":
        values = flt.get("value")
        if not isinstance(values, list) or not values:
            return True
        if raw in (None, ""):
            return True
        denied = {_normalize_filter_compare_token(field, v) for v in values}
        key = _normalize_filter_compare_token(field, raw)
        return key not in denied
    if op == "between":
        left = flt.get("value")
        right = flt.get("value_to")
        num = _coerce_filter_number(raw)
        lnum = _coerce_filter_number(left)
        rnum = _coerce_filter_number(right)
        if num is not None and lnum is not None and rnum is not None:
            return lnum <= num <= rnum
        text = str(raw or "")
        return str(left or "") <= text <= str(right or "")
    if op in {"gt", "lt", "gte", "lte"}:
        num = _coerce_filter_number(raw)
        target = _coerce_filter_number(flt.get("value"))
        if num is None or target is None:
            return True
        if op == "gt":
            return num > target
        if op == "lt":
            return num < target
        if op == "gte":
            return num >= target
        return num <= target
    if op in {"eq", "ne"}:
        left = _normalize_filter_compare_token(field, raw)
        right = _normalize_filter_compare_token(field, flt.get("value"))
        matched = left == right
        return matched if op == "eq" else not matched
    if op == "startswith":
        text = str(raw or "").lower()
        cmp = str(flt.get("value") or "").lower()
        return text.startswith(cmp) if cmp else True
    if op == "endswith":
        text = str(raw or "").lower()
        cmp = str(flt.get("value") or "").lower()
        return text.endswith(cmp) if cmp else True
    text = str(raw or "").lower()
    cmp = str(flt.get("value") or "").lower()
    return cmp in text if cmp else True


def _sort_report_rows(items: List[Dict[str, Any]], order_by: Optional[str]) -> List[Dict[str, Any]]:
    if not order_by:
        return items
    desc = order_by.startswith("-")
    field = order_by[1:] if desc else order_by
    if not field:
        return items

    def sort_key(row: Dict[str, Any]) -> tuple:
        val = _row_field_value(row, field)
        if val is None:
            return (1, "")
        if isinstance(val, (int, float)):
            return (0, float(val))
        num = _coerce_filter_number(val)
        if num is not None:
            return (0, num)
        return (0, str(val).lower())

    return sorted(items, key=sort_key, reverse=desc)


def _compute_report_summary(
    rows: List[Dict[str, Any]],
    fields: Optional[List[str]],
) -> Optional[Dict[str, float]]:
    if not fields:
        return None
    summary: Dict[str, float] = {}
    for field in fields:
        key = str(field or "").strip()
        if not key:
            continue
        total = 0.0
        for row in rows:
            num = _coerce_filter_number(_row_field_value(row, key))
            if num is not None:
                total += num
        summary[key] = round(total, 4)
    return summary or None


def build_report_column_facets(
    items: List[Dict[str, Any]],
    column_filters: Optional[List[Dict[str, Any]]] = None,
    *,
    max_options_per_field: int = 200,
) -> Dict[str, List[Dict[str, Any]]]:
    """按 Excel 列头筛选：各列唯一值及计数（排除本列已生效筛选）。"""
    rows = list(items or [])
    if not rows:
        return {}
    filters = column_filters or []
    fields: set[str] = set()
    for row in rows:
        if isinstance(row, dict):
            fields.update(str(k) for k in row.keys())
    facets: Dict[str, List[Dict[str, Any]]] = {}
    for field in sorted(fields):
        other_filters = [flt for flt in filters if str(flt.get("field") or "") != field]
        scoped = [
            row
            for row in rows
            if isinstance(row, dict) and all(_match_column_filter(row, flt) for flt in other_filters)
        ]
        counts: Dict[str, int] = {}
        for row in scoped:
            key = _column_filter_value_key(_row_field_value(row, field))
            counts[key] = counts.get(key, 0) + 1
        options = sorted(
            [{"value": value, "count": count} for value, count in counts.items()],
            key=lambda item: (item["value"] == REPORT_COLUMN_FILTER_BLANK, str(item["value"]).lower()),
        )
        if len(options) > max_options_per_field:
            options = options[:max_options_per_field]
        facets[field] = options
    return facets


def finalize_report_items(
    items: List[Dict[str, Any]],
    *,
    order_by: Optional[str] = None,
    column_filters: Optional[List[Dict[str, Any]]] = None,
    skip: int = 0,
    limit: int = 100,
    summary_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """列筛选 → 排序 → 分页（报表 Python 列表统一收尾）。"""
    rows = list(items or [])
    filters = column_filters or []
    column_facets = build_report_column_facets(rows, filters)
    if filters:
        rows = [row for row in rows if all(_match_column_filter(row, flt) for flt in filters)]
    rows = _sort_report_rows(rows, order_by)
    summary = _compute_report_summary(rows, summary_fields)
    total = len(rows)
    sk = max(0, int(skip or 0))
    lim = max(1, min(int(limit or 100), REPORT_LIST_MAX_LIMIT))
    page = rows[sk : sk + lim]
    result: Dict[str, Any] = {
        "data": page,
        "total": total,
        "success": True,
        "column_facets": column_facets,
    }
    if summary:
        result["summary"] = summary
    return result
