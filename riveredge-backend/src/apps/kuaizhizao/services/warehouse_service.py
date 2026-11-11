"""
仓储管理服务模块

提供仓储管理相关的业务逻辑处理。

Author: Luigi Lu
Date: 2025-12-30
"""
from apps.common.optional_pro import require_finance_orm

from apps.kuaizhizao.utils.stock_posting import (
    reuse_or_begin_transaction,
    serialize_stock_document,
    serialize_stock_create,
)
from typing import List, Optional, Dict, Any, Tuple, Iterable
from datetime import datetime, date, timedelta
from decimal import Decimal, InvalidOperation
import json
import time
import uuid
from pathlib import Path
from types import SimpleNamespace
from tortoise.transactions import in_transaction
from tortoise.expressions import Q
from loguru import logger

from core.utils.timezone_utils import (
    coerce_business_datetime_to_utc,
    now_utc,
    resolve_business_datetime,
    to_site_date,
    today_site_str,
    to_api_isoformat,
)
from apps.common.audit_actor import audit_response_fields
from apps.kuaizhizao.utils.material_dual_quantity_utils import (
    convert_document_line_quantity_to_base,
    document_line_dual_quantity_for_push,
)


def _agent_debug_ndjson(location: str, message: str, data: dict, hypothesis_id: str, run_id: str = "pre-fix") -> None:
    # #region agent log
    try:
        p = Path(__file__).resolve().parents[5] / "debug-2f32a1.log"
        line = {
            "sessionId": "2f32a1",
            "runId": run_id,
            "hypothesisId": hypothesis_id,
            "location": location,
            "message": message,
            "data": data,
            "timestamp": int(time.time() * 1000),
        }
        with open(p, "a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")
    except Exception:
        pass
    # #endregion


from apps.kuaizhizao.models.production_picking import ProductionPicking
from apps.kuaizhizao.models.production_picking_item import ProductionPickingItem
from apps.kuaizhizao.models.production_return import ProductionReturn
from apps.kuaizhizao.models.production_return_item import ProductionReturnItem
from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem
from apps.kuaizhizao.models.sales_delivery import SalesDelivery
from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem
from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem
from apps.kuaizhizao.models.sales_return import SalesReturn
from apps.kuaizhizao.models.sales_return_item import SalesReturnItem
from apps.kuaizhizao.models.purchase_return import PurchaseReturn
from apps.kuaizhizao.models.purchase_return_item import PurchaseReturnItem
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
from apps.kuaizhizao.models.other_inbound import OtherInbound
from apps.kuaizhizao.models.other_inbound_item import OtherInboundItem
from apps.kuaizhizao.models.other_outbound import OtherOutbound
from apps.kuaizhizao.models.other_outbound_item import OtherOutboundItem
from apps.kuaizhizao.models.material_borrow import MaterialBorrow
from apps.kuaizhizao.models.material_borrow_item import MaterialBorrowItem
from apps.kuaizhizao.models.material_return import MaterialReturn
from apps.kuaizhizao.models.material_return_item import MaterialReturnItem
from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.models.line_side_inventory import LineSideInventory

from apps.kuaizhizao.schemas.warehouse import (
    # 生产领料单
    ProductionPickingCreate,
    ProductionPickingBlankItemCreate,
    ProductionPickingUpdate,
    ProductionPickingResponse,
    ProductionPickingListResponse,
    ProductionPickingWithItemsResponse,
    ProductionPickingItemCreate, ProductionPickingItemUpdate, ProductionPickingItemResponse,
    # 成品入库单
    FinishedGoodsReceiptCreate, FinishedGoodsReceiptUpdate, FinishedGoodsReceiptResponse,
    FinishedGoodsReceiptWithItemsResponse,
    FinishedGoodsReceiptItemCreate, FinishedGoodsReceiptItemUpdate, FinishedGoodsReceiptItemResponse,
    # 销售出库单
    SalesDeliveryCreate, SalesDeliveryUpdate, SalesDeliveryResponse,
    SalesDeliveryWithItemsResponse,
    SalesDeliveryItemCreate, SalesDeliveryItemUpdate, SalesDeliveryItemResponse,
    SalesDeliveryConfirmItemBatch,
    SalesDeliveryConfirmRequest,
    # 销售退货单
    SalesReturnCreate, SalesReturnUpdate, SalesReturnResponse,
    SalesReturnItemCreate, SalesReturnItemUpdate, SalesReturnItemResponse,
    # 采购退货单
    PurchaseReturnCreate, PurchaseReturnUpdate, PurchaseReturnResponse,
    PurchaseReturnItemCreate, PurchaseReturnItemUpdate, PurchaseReturnItemResponse,
    # 采购入库单
    PurchaseReceiptCreate, PurchaseReceiptUpdate, PurchaseReceiptResponse,
    PurchaseReceiptWithItemsResponse,
    PurchaseReceiptItemCreate, PurchaseReceiptItemUpdate, PurchaseReceiptItemResponse,
    # 生产退料单
    ProductionReturnCreate, ProductionReturnUpdate, ProductionReturnResponse,
    ProductionReturnListResponse, ProductionReturnWithItemsResponse,
    ProductionReturnItemCreate, ProductionReturnItemUpdate, ProductionReturnItemResponse,
    # 其他入库/出库单
    OtherInboundCreate, OtherInboundUpdate, OtherInboundResponse, OtherInboundListResponse,
    OtherInboundWithItemsResponse, OtherInboundItemCreate, OtherInboundItemUpdate,
    OtherInboundItemResponse,
    OtherOutboundCreate, OtherOutboundUpdate, OtherOutboundResponse, OtherOutboundListResponse,
    OtherOutboundWithItemsResponse, OtherOutboundItemCreate, OtherOutboundItemUpdate,
    OtherOutboundItemResponse,
    MaterialBorrowCreate, MaterialBorrowUpdate, MaterialBorrowResponse, MaterialBorrowListResponse,
    MaterialBorrowWithItemsResponse, MaterialBorrowItemCreate, MaterialBorrowItemUpdate,
    MaterialBorrowItemResponse,
    MaterialReturnCreate, MaterialReturnUpdate, MaterialReturnResponse, MaterialReturnListResponse,
    MaterialReturnWithItemsResponse, MaterialReturnItemCreate, MaterialReturnItemUpdate,
    MaterialReturnItemResponse,
    MaterialPrepReminderResponse, MaterialPrepReminderItem,
    InboundConfirmationRequest,
    OutboundConfirmationRequest,
    OutboundConfirmationItem,
)

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.services.inspection_policy_service import assert_oqc_before_sales_delivery_confirm
from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from infra.services.business_config_service import BusinessConfigService
from infra.models.user import User


def _parse_serial_numbers(serial_numbers: Any) -> List[str]:
    """标准化序列号输入（list/json-string）。"""
    if serial_numbers is None:
        return []
    if isinstance(serial_numbers, list):
        return [str(x).strip() for x in serial_numbers if str(x).strip()]
    if isinstance(serial_numbers, str):
        text = serial_numbers.strip()
        if not text:
            return []
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                return [str(x).strip() for x in parsed if str(x).strip()]
        except Exception:
            # 兼容逗号分隔输入
            return [seg.strip() for seg in text.split(",") if seg.strip()]
    return []


def _clean_outbound_batch_allocations(raw_allocs: Any) -> List[Tuple[str, Decimal]]:
    """解析出库/领料多批分摊（batch_number + quantity）。"""
    cleaned: List[Tuple[str, Decimal]] = []
    for alloc in raw_allocs or []:
        if alloc is None:
            continue
        if isinstance(alloc, dict):
            batch_no = str(alloc.get("batch_number") or alloc.get("batch_no") or "").strip()
            qty_raw = alloc.get("quantity", 0)
        else:
            batch_no = str(
                getattr(alloc, "batch_number", None) or getattr(alloc, "batch_no", "") or ""
            ).strip()
            qty_raw = getattr(alloc, "quantity", 0)
        qty = Decimal(str(qty_raw or 0))
        if not batch_no or qty <= 0:
            continue
        cleaned.append((batch_no, qty))
    return cleaned


def _normalize_optional_datetime(value: Any) -> Optional[datetime]:
    """兼容 DateField/字符串/datetime，统一为可序列化 datetime。"""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time())
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            return datetime.fromisoformat(text.replace("Z", "+00:00"))
        except Exception:
            return None
    return None


def _document_line_dual_quantity_payload(item: Any) -> Dict[str, Any]:
    """单据行副数量/副单位/行换算率；手工拼 payload 时勿漏（否则编辑回显为空）。"""
    aux_q = getattr(item, "aux_quantity", None)
    aux_u = getattr(item, "aux_unit", None)
    rate = getattr(item, "unit_conversion_rate", None)
    return {
        "aux_quantity": float(aux_q) if aux_q is not None else None,
        "aux_unit": (str(aux_u).strip() or None) if aux_u is not None else None,
        "unit_conversion_rate": float(rate) if rate is not None else None,
    }


def _purchase_receipt_display_unit_price_from_item(item_data: Any) -> Decimal | None:
    """表单录入单价（展示真源）；未传则 null。"""
    raw = getattr(item_data, "display_unit_price", None)
    if raw is None:
        return None
    val = Decimal(str(raw))
    return val if val > 0 else None


def _document_line_dual_quantity_write_kwargs(item_data: Any) -> Dict[str, Any]:
    """创建/克隆明细时写入副数量三字段（显式 kwargs 路径，非 model_dump）。"""
    return {
        "aux_quantity": getattr(item_data, "aux_quantity", None),
        "aux_unit": getattr(item_data, "aux_unit", None),
        "unit_conversion_rate": getattr(item_data, "unit_conversion_rate", None),
    }


def _document_line_dual_quantity_update_fields(line: Any) -> Dict[str, Any]:
    """编辑明细：仅当请求体显式带了副数量字段时写入（尊重 exclude_unset）。"""
    fields_set = getattr(line, "model_fields_set", set()) or set()
    out: Dict[str, Any] = {}
    for key in ("aux_quantity", "aux_unit", "unit_conversion_rate"):
        if key in fields_set:
            out[key] = getattr(line, key, None)
    return out


def _build_purchase_receipt_item_response(
    item: Any,
    *,
    receipt: Any | None = None,
    poi_by_id: Any | None = None,
) -> PurchaseReceiptItemResponse:
    """统一采购入库明细响应，兼容历史 serial_numbers/date 存储格式。"""
    payload = {
        "id": int(getattr(item, "id")),
        "tenant_id": int(getattr(item, "tenant_id")),
        "receipt_id": int(getattr(item, "receipt_id")),
        "purchase_order_item_id": int(getattr(item, "purchase_order_item_id", 0) or 0),
        "receipt_notice_item_id": getattr(item, "receipt_notice_item_id", None),
        "material_id": int(getattr(item, "material_id")),
        "material_code": str(getattr(item, "material_code", "") or ""),
        "material_name": str(getattr(item, "material_name", "") or ""),
        "material_spec": getattr(item, "material_spec", None),
        "material_model": getattr(item, "material_model", None),
        "partner_material_code": getattr(item, "partner_material_code", None),
        "partner_material_name": getattr(item, "partner_material_name", None),
        "material_unit": str(getattr(item, "material_unit", "") or ""),
        **_document_line_dual_quantity_payload(item),
        "receipt_quantity": float(getattr(item, "receipt_quantity", 0) or 0),
        "unit_price": float(getattr(item, "unit_price", 0) or 0),
        "display_unit_price": (
            float(item.display_unit_price)
            if getattr(item, "display_unit_price", None) is not None
            else None
        ),
        "total_amount": float(getattr(item, "total_amount", 0) or 0),
        "tax_amount": (
            float(item.tax_amount) if getattr(item, "tax_amount", None) is not None else None
        ),
        "net_amount": (
            float(item.net_amount) if getattr(item, "net_amount", None) is not None else None
        ),
        "qualified_quantity": float(getattr(item, "qualified_quantity", 0) or 0),
        "unqualified_quantity": float(getattr(item, "unqualified_quantity", 0) or 0),
        "quality_status": str(getattr(item, "quality_status", "合格") or "合格"),
        "warehouse_id": getattr(item, "warehouse_id", None),
        "warehouse_name": getattr(item, "warehouse_name", None),
        "location_id": getattr(item, "location_id", None),
        "location_code": getattr(item, "location_code", None),
        "batch_number": getattr(item, "batch_number", None),
        "serial_numbers": _parse_serial_numbers(getattr(item, "serial_numbers", None)) or None,
        "expiry_date": _normalize_optional_datetime(getattr(item, "expiry_date", None)),
        "manufacturing_date": _normalize_optional_datetime(getattr(item, "manufacturing_date", None)),
        "status": str(getattr(item, "status", "待入库") or "待入库"),
        "receipt_time": _normalize_optional_datetime(getattr(item, "receipt_time", None)),
        "notes": getattr(item, "notes", None),
        "created_at": getattr(item, "created_at"),
        "updated_at": getattr(item, "updated_at"),
        **audit_response_fields(item),
    }
    from apps.kuaizhizao.finance.services.finance_tax import money_to_json_float

    if getattr(item, "net_amount", None) is not None and getattr(item, "tax_amount", None) is not None:
        payload["settlement_excl"] = money_to_json_float(getattr(item, "total_amount", 0))
        payload["settlement_tax"] = money_to_json_float(item.tax_amount)
        payload["settlement_gross"] = money_to_json_float(item.net_amount)
    elif receipt is not None and poi_by_id is not None:
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            compute_purchase_receipt_line_settlement_amounts,
        )

        line_excl, line_tax, line_gross = compute_purchase_receipt_line_settlement_amounts(
            receipt, item, poi_by_id
        )
        payload["settlement_excl"] = money_to_json_float(line_excl)
        payload["settlement_tax"] = money_to_json_float(line_tax)
        payload["settlement_gross"] = money_to_json_float(line_gross)
    return PurchaseReceiptItemResponse.model_validate(payload)


def _resolve_material_snapshot_fields(
    material: Optional[Any],
    item_data: Any,
) -> tuple[str, str, str, Optional[str]]:
    """从明细入参 + 主数据解析物料快照（编码/名称/单位/规格）。空值才回填，不覆盖已有值。

    注意：单位可能仍是编码；落库前须再经 `_canonical_material_unit` 转成名称。
    """
    code = str(getattr(item_data, "material_code", None) or "").strip()
    name = str(getattr(item_data, "material_name", None) or "").strip()
    unit = str(getattr(item_data, "material_unit", None) or "").strip()
    spec = getattr(item_data, "material_spec", None)
    if material is not None:
        if not code:
            code = str(
                getattr(material, "main_code", None) or getattr(material, "code", None) or ""
            ).strip()
        if not name:
            name = str(getattr(material, "name", None) or "").strip()
        if not unit:
            unit = str(getattr(material, "base_unit", None) or "pcs").strip()
        if not (str(spec or "").strip()):
            spec = getattr(material, "specification", None)
    return code, name, unit or "pcs", spec


async def _canonical_material_unit(
    tenant_id: int,
    *,
    unit: Any = None,
    material: Any = None,
    default: str = "个",
    unit_lookup: Optional["_UnitNameLookup"] = None,
) -> str:
    """单据明细写入单位：统一为目录名称（禁止直接落 base_unit 编码）。"""
    if unit_lookup is not None:
        text = str(unit or "").strip()
        if text:
            return unit_lookup.resolve(text, default=default)
        if material is not None:
            return unit_lookup.resolve(getattr(material, "base_unit", None), default=default)
        return default
    from apps.master_data.services.sync_association_service import (
        canonicalize_business_unit_name,
        material_snapshot_unit_name,
    )

    text = str(unit or "").strip()
    if text:
        return await canonicalize_business_unit_name(tenant_id, text, default=default)
    if material is not None:
        return await material_snapshot_unit_name(tenant_id, material, default=default)
    return default


def _build_sales_return_item_response(item: Any) -> SalesReturnItemResponse:
    """统一销售退货明细响应，兼容历史 serial_numbers/date 存储格式。"""
    payload = {
        "id": int(getattr(item, "id")),
        "tenant_id": int(getattr(item, "tenant_id")),
        "return_id": int(getattr(item, "return_id")),
        "sales_delivery_item_id": getattr(item, "sales_delivery_item_id", None),
        "material_id": int(getattr(item, "material_id")),
        "material_code": str(getattr(item, "material_code", "") or ""),
        "material_name": str(getattr(item, "material_name", "") or ""),
        "material_spec": getattr(item, "material_spec", None),
        "material_unit": str(getattr(item, "material_unit", "") or ""),
        **_document_line_dual_quantity_payload(item),
        "return_quantity": float(getattr(item, "return_quantity", 0) or 0),
        "unit_price": float(getattr(item, "unit_price", 0) or 0),
        "total_amount": float(getattr(item, "total_amount", 0) or 0),
        "location_id": getattr(item, "location_id", None),
        "location_code": getattr(item, "location_code", None),
        "batch_number": getattr(item, "batch_number", None),
        "expiry_date": _normalize_optional_datetime(getattr(item, "expiry_date", None)),
        "serial_numbers": _parse_serial_numbers(getattr(item, "serial_numbers", None)) or None,
        "status": str(getattr(item, "status", "待退货") or "待退货"),
        "return_time": _normalize_optional_datetime(getattr(item, "return_time", None)),
        "notes": getattr(item, "notes", None),
        "created_at": getattr(item, "created_at"),
        "updated_at": getattr(item, "updated_at"),
        **audit_response_fields(item),
    }
    return SalesReturnItemResponse.model_validate(payload)


def _convert_line_quantity_to_base(
    *,
    quantity: Decimal,
    material_unit: Optional[str],
    material: Optional[Any],
    item: Optional[Any] = None,
    aux_quantity: Any = None,
    unit_conversion_rate: Any = None,
    unit_attr: str = "material_unit",
) -> Decimal:
    """把业务行数量按物料多单位规则换算为基本单位数量（兼容旧调用）。"""
    return _convert_line_to_posting_quantities(
        quantity=quantity,
        material_unit=material_unit,
        material=material,
        item=item,
        aux_quantity=aux_quantity,
        unit_conversion_rate=unit_conversion_rate,
        unit_attr=unit_attr,
    ).base_quantity


def _convert_line_to_posting_quantities(
    *,
    quantity: Decimal,
    material_unit: Optional[str],
    material: Optional[Any],
    item: Optional[Any] = None,
    aux_quantity: Any = None,
    unit_conversion_rate: Any = None,
    unit_attr: str = "material_unit",
    confirmation_item: Any = None,
):
    """业务行 → 库存单位数量 + 基本单位数量（金蝶双计量过账）。"""
    from apps.kuaizhizao.utils.inventory_posting_utils import convert_line_to_posting_quantities
    from apps.kuaizhizao.utils.ledger_dual_quantity_utils import resolve_confirmation_ledger_pair

    if confirmation_item is not None and getattr(confirmation_item, "primary_quantity", None) is not None:
        secondary_raw = getattr(confirmation_item, "secondary_quantity", None)
        # 确认体未带副数量时回落单据行 aux（采购确认常只传主数量）
        if secondary_raw is None and item is not None:
            secondary_raw = getattr(item, "aux_quantity", None)
        inv_q, base_q = resolve_confirmation_ledger_pair(
            material,
            primary_quantity=confirmation_item.primary_quantity,
            secondary_quantity_raw=secondary_raw,
        )
        from apps.kuaizhizao.utils.inventory_posting_utils import InventoryPostingQuantities

        from apps.kuaizhizao.utils.ledger_dual_quantity_utils import (
            material_ledger_uses_manual_aux_quantity,
        )

        ledger_aux = None
        if material and material_ledger_uses_manual_aux_quantity(material) and secondary_raw is not None:
            ledger_aux = Decimal(str(secondary_raw))
        return InventoryPostingQuantities(
            inventory_quantity=inv_q,
            base_quantity=base_q,
            ledger_aux_quantity=ledger_aux,
        )

    if item is not None:
        if material_unit is None:
            material_unit = getattr(item, unit_attr, None)
        if aux_quantity is None:
            aux_quantity = getattr(item, "aux_quantity", None)
        if unit_conversion_rate is None:
            unit_conversion_rate = getattr(item, "unit_conversion_rate", None)
    return convert_line_to_posting_quantities(
        material=material,
        quantity=quantity,
        material_unit=material_unit,
        aux_quantity=aux_quantity,
        unit_conversion_rate=unit_conversion_rate,
    )


def _inventory_posting_call_kwargs(posting) -> Dict[str, Any]:
    """过账数量 + 无固定换算手录副数量增量。"""
    from apps.kuaizhizao.utils.inventory_posting_utils import InventoryPostingQuantities

    if not isinstance(posting, InventoryPostingQuantities):
        raise TypeError("expected InventoryPostingQuantities")
    kw: Dict[str, Any] = {
        "quantity": posting.inventory_quantity,
        "base_quantity": posting.base_quantity,
    }
    if posting.ledger_aux_quantity is not None:
        kw["aux_quantity_delta"] = posting.ledger_aux_quantity
    return kw


async def _load_materials_by_ids(
    tenant_id: int,
    material_ids: List[int],
) -> Dict[int, Any]:
    """批量加载物料，供入库/出库过账前换算为基础单位。"""
    if not material_ids:
        return {}
    from apps.master_data.models.material import Material

    materials = await Material.filter(
        tenant_id=tenant_id,
        id__in=material_ids,
        deleted_at__isnull=True,
    ).all()
    return {int(m.id): m for m in materials}


def _apply_confirm_ledger_quantities_to_item_update(
    item_update: Dict[str, Any],
    item_data: Any,
    *,
    quantity_field: str,
) -> None:
    """确认体 primary/secondary → 行主数量 + aux_quantity（与库存台账口径一致）。"""
    if getattr(item_data, "primary_quantity", None) is not None:
        qty = Decimal(str(item_data.primary_quantity))
        if qty <= 0:
            raise BusinessLogicError("确认主数量须大于 0")
        item_update[quantity_field] = qty
    if getattr(item_data, "secondary_quantity", None) is not None:
        item_update["aux_quantity"] = Decimal(str(item_data.secondary_quantity))


async def _enrich_other_doc_item_responses_ledger(
    tenant_id: int,
    items: List[Any],
    *,
    quantity_attr: str,
) -> None:
    """为其他出入库明细响应补齐 primary_*/secondary_*（与即时库存 API 同口径）。"""
    from apps.kuaizhizao.utils.ledger_dual_quantity_utils import document_line_ledger_fields

    if not items:
        return
    material_ids = [
        int(getattr(it, "material_id"))
        for it in items
        if getattr(it, "material_id", None)
    ]
    material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
    for it in items:
        mid = int(getattr(it, "material_id", 0) or 0)
        fields = document_line_ledger_fields(
            material_by_id.get(mid),
            line_quantity=getattr(it, quantity_attr, None),
            aux_quantity=getattr(it, "aux_quantity", None),
        )
        for key, value in fields.items():
            setattr(it, key, value)


def _aggregate_warehouse_from_picking_item_rows(
    rows: List[Dict[str, Any]],
) -> Tuple[Optional[int], Optional[str]]:
    """从生产领料明细汇总出库仓库：单仓取该仓；多仓名称用「 / 」拼接，id 置空。"""
    ordered: List[Tuple[Optional[int], str]] = []
    seen: set[Tuple[Optional[int], str]] = set()
    for row in rows:
        wid_raw = row.get("warehouse_id")
        wid: Optional[int] = None
        if wid_raw is not None and str(wid_raw).strip() != "":
            try:
                wid = int(wid_raw)
            except (TypeError, ValueError):
                wid = None
        name = str(row.get("warehouse_name") or "").strip()
        if wid is None and not name:
            continue
        key = (wid, name)
        if key in seen:
            continue
        seen.add(key)
        ordered.append(key)
    if not ordered:
        return None, None
    if len(ordered) == 1:
        return ordered[0][0], ordered[0][1] or None
    names = [n for _, n in ordered if n]
    return None, " / ".join(names) if names else None


async def _resolve_warehouse_name_by_id(
    tenant_id: int,
    warehouse_id: Any,
    preferred_name: Optional[str] = None,
) -> str:
    """按仓库ID解析仓库名称；若传入名称则优先使用。"""
    preferred = str(preferred_name or "").strip()
    if preferred:
        return preferred
    if warehouse_id is None or str(warehouse_id).strip() == "":
        raise ValidationError("缺少仓库ID，无法解析仓库名称")
    try:
        wid = int(warehouse_id)
    except (TypeError, ValueError):
        raise ValidationError(f"仓库ID无效: {warehouse_id}")
    from apps.master_data.models.warehouse import Warehouse

    wh = await Warehouse.get_or_none(
        tenant_id=tenant_id,
        id=wid,
        is_active=True,
        deleted_at__isnull=True,
    )
    if not wh:
        raise ValidationError(f"仓库不存在或未启用: {wid}")
    name = str(getattr(wh, "name", "") or "").strip()
    if not name:
        raise ValidationError(f"仓库名称未配置: {wid}")
    return name


async def _resolve_warehouse_identity(
    tenant_id: int,
    warehouse_id: Optional[Any] = None,
    warehouse_name: Optional[str] = None,
) -> Tuple[int, str]:
    """统一解析仓库ID与名称（支持传ID或名称）。"""
    if warehouse_id is not None and str(warehouse_id).strip() != "":
        try:
            wid = int(warehouse_id)
        except (TypeError, ValueError):
            raise ValidationError(f"仓库ID无效: {warehouse_id}")
        wname = await _resolve_warehouse_name_by_id(tenant_id, wid, warehouse_name)
        return wid, wname

    name = str(warehouse_name or "").strip()
    if not name:
        raise ValidationError("必须指定仓库ID或仓库名称")

    from apps.master_data.models.warehouse import Warehouse

    wh = await Warehouse.filter(
        tenant_id=tenant_id,
        is_active=True,
        deleted_at__isnull=True,
    ).filter(Q(name=name) | Q(code=name)).first()
    if not wh:
        raise ValidationError(f"仓库不存在或未启用: {name}")
    resolved_name = str(getattr(wh, "name", "") or "").strip()
    if not resolved_name:
        raise ValidationError(f"仓库名称未配置: {wh.id}")
    return int(wh.id), resolved_name


async def _load_document_line_materials(
    tenant_id: int,
    material_ids: Iterable[int],
    *,
    alive_only: bool = False,
) -> Dict[int, Any]:
    """建单/改单明细：物料一次查出。禁止在行循环里 Material.get。"""
    from apps.master_data.models.material import Material

    ids = list({int(mid) for mid in material_ids if int(mid or 0) > 0})
    if not ids:
        return {}
    qs = Material.filter(tenant_id=tenant_id, id__in=ids)
    if alive_only:
        qs = qs.filter(deleted_at__isnull=True)
    rows = await qs.all()
    return {int(row.id): row for row in rows}


async def _load_active_warehouses_by_ids(
    tenant_id: int,
    warehouse_ids: Iterable[int],
) -> Dict[int, Any]:
    from apps.master_data.models.warehouse import Warehouse

    ids = list({int(wid) for wid in warehouse_ids if int(wid or 0) > 0})
    if not ids:
        return {}
    rows = await Warehouse.filter(
        tenant_id=tenant_id,
        id__in=ids,
        is_active=True,
        deleted_at__isnull=True,
    ).all()
    return {int(row.id): row for row in rows}


def _warehouse_name_from_loaded(
    warehouses_by_id: Dict[int, Any],
    warehouse_id: Any,
    preferred_name: Optional[str] = None,
) -> str:
    """与 _resolve_warehouse_name_by_id 同一规则，名称来自已加载的仓库行。"""
    preferred = str(preferred_name or "").strip()
    if preferred:
        return preferred
    if warehouse_id is None or str(warehouse_id).strip() == "":
        raise ValidationError("缺少仓库ID，无法解析仓库名称")
    try:
        wid = int(warehouse_id)
    except (TypeError, ValueError):
        raise ValidationError(f"仓库ID无效: {warehouse_id}")
    wh = warehouses_by_id.get(wid)
    if not wh:
        raise ValidationError(f"仓库不存在或未启用: {wid}")
    name = str(getattr(wh, "name", "") or "").strip()
    if not name:
        raise ValidationError(f"仓库名称未配置: {wid}")
    return name


async def _load_warehouse_params(tenant_id: int) -> dict:
    """parameters.warehouse 读一次，传给多行 _validate_batch_serial_policy。"""
    cfg = await BusinessConfigService().get_business_config(tenant_id)
    return (cfg.get("parameters") or {}).get("warehouse") or {}


class _UnitNameLookup:
    """租户单位目录一次加载，行循环里解析名称不再逐条查库。"""

    def __init__(self, by_code: Dict[str, Any], by_name: Dict[str, List[Any]]):
        self.by_code = by_code
        self.by_name = by_name

    def resolve(self, raw: Any, *, default: str = "个") -> str:
        from apps.master_data.services.sync_association_service import (
            resolve_material_base_unit_from_lookup,
        )

        text = str(raw or "").strip()
        if not text:
            return default
        try:
            return resolve_material_base_unit_from_lookup(
                self.by_code,
                self.by_name,
                unit_code=text,
                unit_name=text,
            )
        except ValidationError:
            return text


async def _load_unit_name_lookup(tenant_id: int) -> _UnitNameLookup:
    from apps.master_data.services.sync_association_service import load_material_unit_lookup

    by_code, by_name = await load_material_unit_lookup(tenant_id)
    return _UnitNameLookup(by_code, by_name)


async def _validate_batch_serial_policy(
    tenant_id: int,
    material: Any,
    batch_number: Optional[str],
    serial_numbers: Any,
    quantity: Optional[Any],
    scene: str,
    *,
    warehouse_params: Optional[dict] = None,
) -> None:
    """按业务配置校验批号/序列号要求。

    warehouse_params 为已读出的 parameters.warehouse。建单等多行写路径传入，避免每行再读整份组织配置。
    """
    if warehouse_params is None:
        cfg = await BusinessConfigService().get_business_config(tenant_id)
        wh = cfg.get("parameters", {}).get("warehouse", {})
    else:
        wh = warehouse_params
    batch_enabled = bool(wh.get("batch_management", False))
    serial_enabled = bool(wh.get("serial_management", False))

    material_code = getattr(material, "main_code", None) or getattr(material, "code", "")

    if batch_enabled and getattr(material, "batch_managed", False):
        if not (batch_number and str(batch_number).strip()):
            raise ValidationError(
                f"{scene}失败：物料 {material.name}（{material_code}）启用了批号管理，必须提供批号"
            )

    if serial_enabled and getattr(material, "serial_managed", False):
        normalized = _parse_serial_numbers(serial_numbers)
        if not normalized:
            raise ValidationError(
                f"{scene}失败：物料 {material.name}（{material_code}）启用了序列号管理，必须提供序列号"
            )
        if quantity is not None and Decimal(str(quantity or 0)) > 0 and len(normalized) <= 0:
            raise ValidationError(
                f"{scene}失败：物料 {material.name}（{material_code}）序列号数量不足"
            )


def _coerce_sales_delivery_item_serials(serial_numbers: Any) -> Any:
    """将明细表中的序列号字段解析为列表（供确认出库校验）。"""
    if serial_numbers is None:
        return None
    if isinstance(serial_numbers, list):
        return serial_numbers
    if isinstance(serial_numbers, str):
        s = serial_numbers.strip()
        if not s:
            return None
        try:
            parsed = json.loads(s)
            return parsed if isinstance(parsed, list) else None
        except Exception:
            return None
    return serial_numbers


def _build_sales_delivery_item_response(item: Any) -> SalesDeliveryItemResponse:
    """统一销售出库明细响应，兼容 serial_numbers JSON 存储格式。"""
    payload = {
        "id": int(getattr(item, "id")),
        "tenant_id": int(getattr(item, "tenant_id")),
        "delivery_id": int(getattr(item, "delivery_id")),
        "sales_order_item_id": getattr(item, "sales_order_item_id", None),
        "shipment_notice_item_id": getattr(item, "shipment_notice_item_id", None),
        "material_id": int(getattr(item, "material_id")),
        "material_code": str(getattr(item, "material_code", "") or ""),
        "material_name": str(getattr(item, "material_name", "") or ""),
        "material_spec": getattr(item, "material_spec", None),
        "material_unit": str(getattr(item, "material_unit", "") or ""),
        **_document_line_dual_quantity_payload(item),
        "delivery_quantity": float(getattr(item, "delivery_quantity", 0) or 0),
        "unit_price": float(getattr(item, "unit_price", 0) or 0),
        "tax_rate": float(getattr(item, "tax_rate", 0) or 0),
        "total_amount": float(getattr(item, "total_amount", 0) or 0),
        "is_gift": bool(getattr(item, "is_gift", False)),
        "gift_ref_unit_price": getattr(item, "gift_ref_unit_price", None),
        "warehouse_id": getattr(item, "warehouse_id", None),
        "warehouse_name": getattr(item, "warehouse_name", None),
        "location_id": getattr(item, "location_id", None),
        "location_code": getattr(item, "location_code", None),
        "batch_number": getattr(item, "batch_number", None),
        "expiry_date": _normalize_optional_datetime(getattr(item, "expiry_date", None)),
        "serial_numbers": _parse_serial_numbers(getattr(item, "serial_numbers", None)) or None,
        "demand_id": getattr(item, "demand_id", None),
        "demand_item_id": getattr(item, "demand_item_id", None),
        "status": str(getattr(item, "status", "待出库") or "待出库"),
        "delivery_time": _normalize_optional_datetime(getattr(item, "delivery_time", None)),
        "notes": getattr(item, "notes", None),
        "created_at": getattr(item, "created_at"),
        "updated_at": getattr(item, "updated_at"),
    }
    return SalesDeliveryItemResponse.model_validate(payload)


def _build_production_picking_item_response(item: Any) -> ProductionPickingItemResponse:
    """统一生产领料明细响应，兼容 serial_numbers JSON 存储格式。"""
    payload = {
        "id": int(getattr(item, "id")),
        "tenant_id": int(getattr(item, "tenant_id")),
        "picking_id": int(getattr(item, "picking_id")),
        "material_id": int(getattr(item, "material_id")),
        "material_code": str(getattr(item, "material_code", "") or ""),
        "material_name": str(getattr(item, "material_name", "") or ""),
        "material_spec": getattr(item, "material_spec", None),
        "material_unit": str(getattr(item, "material_unit", "") or ""),
        **_document_line_dual_quantity_payload(item),
        "required_quantity": float(getattr(item, "required_quantity", 0) or 0),
        "picked_quantity": float(getattr(item, "picked_quantity", 0) or 0),
        "remaining_quantity": float(getattr(item, "remaining_quantity", 0) or 0),
        "warehouse_id": int(getattr(item, "warehouse_id")),
        "warehouse_name": str(getattr(item, "warehouse_name", "") or ""),
        "location_id": getattr(item, "location_id", None),
        "location_code": getattr(item, "location_code", None),
        "status": str(getattr(item, "status", "待领料") or "待领料"),
        "picking_time": _normalize_optional_datetime(getattr(item, "picking_time", None)),
        "batch_number": getattr(item, "batch_number", None),
        "expiry_date": _normalize_optional_datetime(getattr(item, "expiry_date", None)),
        "serial_numbers": _parse_serial_numbers(getattr(item, "serial_numbers", None)) or None,
        "notes": getattr(item, "notes", None),
        "work_order_id": int(getattr(item, "work_order_id", 0) or 0) or None,
        "work_order_code": (str(getattr(item, "work_order_code", "") or "").strip() or None),
        "created_at": getattr(item, "created_at"),
        "updated_at": getattr(item, "updated_at"),
    }
    return ProductionPickingItemResponse.model_validate(payload)


async def _get_warehouse_policy_flags(tenant_id: int) -> tuple[bool, bool]:
    """读取仓储策略开关（库位主数据能力、自动出库）。

    未选手选库位时由 `_require_line_location` 默认首库位/整仓，不因本开关硬拦单据。
    """
    cfg = await BusinessConfigService().get_business_config(tenant_id)
    wh = cfg.get("parameters", {}).get("warehouse", {})
    return bool(wh.get("location_management", False)), bool(wh.get("auto_outbound", False))


def _validate_location_if_required(
    location_required: bool,
    location_id: Optional[int],
    location_code: Optional[str],
    scene: str,
    material_label: str,
) -> None:
    """库位校验：写路径应先经 `_require_line_location` / `_resolve_line_location_*` 补齐。

    未开启库位管理时不硬拦；开启后若仍空（无仓/解析失败）才报错。
    """
    if not location_required:
        return
    has_id = location_id is not None and int(location_id) > 0
    has_code = bool(str(location_code or "").strip())
    if not has_id and not has_code:
        raise ValidationError(f"{scene}失败：物料 {material_label} 须选择库位")


async def _hydrate_item_material_snapshot(tenant_id: int, items: List[Any]) -> None:
    """
    按 material_id 回填明细上的物料快照字段（编码/名称/单位）。

    - 仅回填空值，不覆盖已有值；
    - 优先从主数据读取（含已停用/已删除物料，保证历史单据可展示）；
    - 主数据缺失时给出最小可读占位，避免详情出现整列空白。
    """
    if not items:
        return

    candidate_ids = {
        int(getattr(item, "material_id"))
        for item in items
        if getattr(item, "material_id", None)
        and (
            not str(getattr(item, "material_code", "") or "").strip()
            or not str(getattr(item, "material_name", "") or "").strip()
            or not str(getattr(item, "material_unit", "") or "").strip()
        )
    }
    if not candidate_ids:
        return

    from apps.master_data.models.material import Material

    materials = await Material.filter(
        tenant_id=tenant_id,
        id__in=list(candidate_ids),
    ).all()
    material_map = {int(m.id): m for m in materials}

    for item in items:
        material_id = getattr(item, "material_id", None)
        if not material_id:
            continue
        material = material_map.get(int(material_id))

        changed = False
        if not str(getattr(item, "material_code", "") or "").strip():
            fallback_code = (
                getattr(material, "main_code", None)
                or getattr(material, "code", None)
                or f"MAT-{material_id}"
            )
            item.material_code = str(fallback_code or "")
            changed = True
        if not str(getattr(item, "material_name", "") or "").strip():
            fallback_name = getattr(material, "name", None) or f"物料#{material_id}"
            item.material_name = str(fallback_name or "")
            changed = True
        if not str(getattr(item, "material_unit", "") or "").strip():
            item.material_unit = await _canonical_material_unit(
                tenant_id, material=material, default="个"
            )
            changed = True

        if changed:
            await item.save(update_fields=["material_code", "material_name", "material_unit"])


async def _validate_purchase_line_warehouse_location_match(
    tenant_id: int,
    *,
    warehouse_id: Optional[int],
    location_id: Optional[int],
    material_label: str,
) -> None:
    """行上同时填写仓库与库位时：挂库区/直挂仓库须匹配；二者皆空的独立仓位可与任意仓库联用。"""
    if not location_id or not warehouse_id:
        return
    from apps.master_data.models.warehouse import StorageArea, StorageLocation

    loc = await StorageLocation.get_or_none(id=int(location_id), tenant_id=tenant_id, deleted_at__isnull=True)
    if not loc:
        raise ValidationError(f"采购入库失败：物料 {material_label} 的库位不存在")
    if loc.storage_area_id:
        area = await StorageArea.get_or_none(
            id=loc.storage_area_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not area:
            raise ValidationError(f"采购入库失败：物料 {material_label} 的库位所属库区不存在")
        if int(area.warehouse_id) != int(warehouse_id):
            raise ValidationError(f"采购入库失败：物料 {material_label} 所选库位不属于所选仓库")
        return
    if loc.warehouse_id is not None and int(loc.warehouse_id) != int(warehouse_id):
        raise ValidationError(f"采购入库失败：物料 {material_label} 所选库位不属于所选仓库")


def _purchase_receipt_warehouse_id_or_none(raw: Any) -> Optional[int]:
    """空、0 视为未填仓库。服务采购允许未填，禁止用 0 占位。"""
    if raw is None or str(raw).strip() == "":
        return None
    try:
        wid = int(raw)
    except (TypeError, ValueError):
        raise ValidationError(f"仓库ID无效: {raw}")
    if wid <= 0:
        return None
    return wid


def apply_purchase_receipt_header_warehouse(
    receipt_dict: dict,
    *,
    service: bool,
    required: bool,
) -> None:
    """服务采购表头仓库可空。标准采购、资产采购创建时必须指定仓库。"""
    present = "warehouse_id" in receipt_dict
    if not present:
        if required and not service:
            raise ValidationError("请选择入库仓库")
        if required and service:
            receipt_dict["warehouse_id"] = None
            receipt_dict["warehouse_name"] = None
        return
    wid = _purchase_receipt_warehouse_id_or_none(receipt_dict.get("warehouse_id"))
    if wid is None:
        if not service:
            raise ValidationError("请选择入库仓库")
        receipt_dict["warehouse_id"] = None
        receipt_dict["warehouse_name"] = None
        return
    receipt_dict["warehouse_id"] = wid
    receipt_dict["warehouse_name"] = str(receipt_dict.get("warehouse_name") or "").strip()


def clear_blank_purchase_receipt_line_warehouse(item_dict: dict) -> None:
    """行仓库空或 0 落成 NULL，避免服务采购写入不存在的仓库。"""
    wid = _purchase_receipt_warehouse_id_or_none(item_dict.get("warehouse_id"))
    if wid is None:
        item_dict["warehouse_id"] = None
        item_dict["warehouse_name"] = None
        return
    item_dict["warehouse_id"] = wid


async def _resolve_purchase_receipt_line_warehouse_id_for_stock(
    tenant_id: int,
    item: Any,
    receipt: Any,
) -> Optional[int]:
    """确认入库过账：优先行仓库，其次由库位反查仓库，最后表头仓库。"""
    wid = getattr(item, "warehouse_id", None)
    if wid is not None and int(wid) > 0:
        return int(wid)
    lid = getattr(item, "location_id", None)
    if lid is not None and int(lid) > 0:
        from apps.master_data.models.warehouse import StorageArea, StorageLocation

        loc = await StorageLocation.get_or_none(id=int(lid), tenant_id=tenant_id, deleted_at__isnull=True)
        if loc and getattr(loc, "warehouse_id", None):
            return int(loc.warehouse_id)
        if loc and loc.storage_area_id:
            area = await StorageArea.get_or_none(
                id=loc.storage_area_id, tenant_id=tenant_id, deleted_at__isnull=True
            )
            if area and getattr(area, "warehouse_id", None):
                return int(area.warehouse_id)
    rid = getattr(receipt, "warehouse_id", None)
    if rid is not None and int(rid) > 0:
        return int(rid)
    return None


_SALES_OUTBOUND_CLOSED_STATUSES = frozenset(
    {"已出库", "已完成", "completed", "COMPLETED", "done", "DONE"}
)


async def _list_sales_order_material_outbound_batches(
    tenant_id: int,
    sales_order_id: int,
    material_id: int,
) -> List[Dict[str, Any]]:
    """列出销售订单某物料在已出库明细上的批次（按出库明细倒序，批号去重）。"""
    delivery_ids = await SalesDelivery.filter(
        tenant_id=tenant_id,
        sales_order_id=sales_order_id,
        deleted_at__isnull=True,
        status__in=list(_SALES_OUTBOUND_CLOSED_STATUSES),
    ).order_by("-id").values_list("id", flat=True)
    if not delivery_ids:
        return []

    items = await SalesDeliveryItem.filter(
        tenant_id=tenant_id,
        delivery_id__in=list(delivery_ids),
        material_id=material_id,
        deleted_at__isnull=True,
    ).order_by("-id")

    result: List[Dict[str, Any]] = []
    seen_batches: set[str] = set()
    for item in items:
        batch = str(getattr(item, "batch_number", None) or "").strip()
        entry = {
            "batch_number": batch or None,
            "sales_delivery_id": int(item.delivery_id),
            "sales_delivery_item_id": int(item.id),
        }
        if batch:
            if batch in seen_batches:
                continue
            seen_batches.add(batch)
        result.append(entry)
    return result


async def _sum_returned_qty_by_delivery_item_ids(
    tenant_id: int,
    delivery_item_ids: List[int],
) -> Dict[int, float]:
    """按销售出库明细统计已退货数量（含草稿/待退货，占用可退余量）。"""
    if not delivery_item_ids:
        return {}
    return_items = await SalesReturnItem.filter(
        tenant_id=tenant_id,
        sales_delivery_item_id__in=list(delivery_item_ids),
    ).all()
    if not return_items:
        return {}
    return_ids = list({int(ri.return_id) for ri in return_items if ri.return_id})
    active_return_ids: set[int] = set()
    if return_ids:
        returns = await SalesReturn.filter(
            tenant_id=tenant_id,
            id__in=return_ids,
            deleted_at__isnull=True,
        ).all()
        active_return_ids = {int(r.id) for r in returns}
    totals: Dict[int, float] = {}
    for ri in return_items:
        if int(ri.return_id) not in active_return_ids:
            continue
        item_id = int(ri.sales_delivery_item_id or 0)
        if item_id <= 0:
            continue
        totals[item_id] = totals.get(item_id, 0.0) + float(ri.return_quantity or 0)
    return totals


def _optional_positive_int(value: Any) -> Optional[int]:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed > 0 else None


from apps.kuaizhizao.utils.purchase_return_qty import (
    confirmed_returned_qty_by_purchase_order_item_ids,
    replenish_return_qty_by_purchase_order_item_ids,
    returned_qty_by_purchase_order_item_ids,
    returned_qty_by_purchase_receipt_item_ids,
)


async def sync_purchase_orders_after_purchase_return(
    tenant_id: int,
    return_id: int,
) -> None:
    """采购退货保存/确认/撤回后回写关联采购订单行的已到货/未到货。"""
    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

    order_ids: set[int] = set()
    po_item_ids = [
        int(i)
        for i in await PurchaseReturnItem.filter(
            tenant_id=tenant_id,
            return_id=return_id,
        ).values_list("purchase_order_item_id", flat=True)
        if i
    ]
    if po_item_ids:
        for oid in await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            id__in=po_item_ids,
        ).values_list("order_id", flat=True):
            if oid:
                order_ids.add(int(oid))
    return_obj = await PurchaseReturn.get_or_none(tenant_id=tenant_id, id=return_id)
    if return_obj and return_obj.purchase_order_id:
        order_ids.add(int(return_obj.purchase_order_id))
    if order_ids:
        await sync_purchase_order_receipt_quantities_batch(tenant_id, order_ids)


async def returned_qty_by_sales_order_item_ids(
    tenant_id: int,
    sales_order_item_ids: List[int],
) -> Dict[int, float]:
    """按销售订单行统计已退货数量（含待退货，占用可退余量）。"""
    result: Dict[int, float] = {int(i): 0.0 for i in sales_order_item_ids}
    if not sales_order_item_ids:
        return result
    return_items = await SalesReturnItem.filter(
        tenant_id=tenant_id,
        sales_order_item_id__in=list(result.keys()),
    ).all()
    if not return_items:
        return result
    return_ids = list({int(ri.return_id) for ri in return_items if ri.return_id})
    active_return_ids: set[int] = set()
    if return_ids:
        returns = await SalesReturn.filter(
            tenant_id=tenant_id,
            id__in=return_ids,
            deleted_at__isnull=True,
        ).all()
        active_return_ids = {int(r.id) for r in returns}
    for ri in return_items:
        if int(ri.return_id) not in active_return_ids:
            continue
        item_id = int(ri.sales_order_item_id or 0)
        if item_id <= 0:
            continue
        result[item_id] = result.get(item_id, 0.0) + float(ri.return_quantity or 0)
    return result


def _coerce_id_str_map(raw: Optional[Dict[Any, Any]]) -> Optional[Dict[int, str]]:
    if not raw:
        return None
    out: Dict[int, str] = {}
    for key, value in raw.items():
        try:
            out[int(key)] = str(value or "").strip()
        except (TypeError, ValueError):
            continue
    return out


def _coerce_id_float_map(raw: Optional[Dict[Any, Any]]) -> Optional[Dict[int, float]]:
    if not raw:
        return None
    out: Dict[int, float] = {}
    for key, value in raw.items():
        try:
            out[int(key)] = float(value)
        except (TypeError, ValueError):
            continue
    return out


def _resolve_outbound_link_for_batch(
    outbound_batches: List[Dict[str, Any]],
    batch_number: Optional[str],
) -> Optional[Dict[str, Any]]:
    """按退货批号匹配原销售出库明细；未指定批号时取最近一条出库明细。"""
    bn = str(batch_number or "").strip()
    if bn:
        for row in outbound_batches:
            if str(row.get("batch_number") or "").strip() == bn:
                return row
        return None
    return outbound_batches[0] if outbound_batches else None


def _validate_sales_return_batch_traceability(
    *,
    source_batch_number: Optional[str],
    return_batch_number: Optional[str],
    material_label: str,
) -> None:
    """
    P1-S-010: 销售退货批次追溯门禁。
    关联原销售出库明细且存在原批次时，退货必须录入且与原批次一致。
    """
    source_batch = str(source_batch_number or "").strip()
    if not source_batch:
        return

    return_batch = str(return_batch_number or "").strip()
    if not return_batch:
        raise ValidationError(f"销售退货失败：物料 {material_label} 必须录入原出库批次号")
    if return_batch != source_batch:
        raise ValidationError(
            f"销售退货失败：物料 {material_label} 的退货批次号 {return_batch} 与原出库批次号 {source_batch} 不一致"
        )


_PURCHASE_RECEIPT_VOID_STATUSES = frozenset(
    {"已作废", "作废", "void", "VOID", "cancelled", "CANCELLED"}
)
_PURCHASE_RECEIPT_CONFIRMED_STATUSES = frozenset(
    {"已入库", "已完成", "completed", "COMPLETED"}
)


def _resolve_inbound_link_for_batch(
    inbound_batches: List[Dict[str, Any]],
    batch_number: Optional[str],
) -> Optional[Dict[str, Any]]:
    """按退货批号匹配原采购入库明细；未指定批号时取最近一条入库明细。"""
    bn = str(batch_number or "").strip()
    if bn:
        for row in inbound_batches:
            if str(row.get("batch_number") or "").strip() == bn:
                return row
        return None
    return inbound_batches[0] if inbound_batches else None


async def _list_inbound_batches_by_po_item_ids(
    tenant_id: int,
    purchase_order_item_ids: List[int],
) -> Dict[int, List[Dict[str, Any]]]:
    """按采购订单行列出已确认入库明细批次（批号去重，入库倒序）。"""
    result: Dict[int, List[Dict[str, Any]]] = {
        int(i): [] for i in purchase_order_item_ids if int(i) > 0
    }
    if not result:
        return result

    historical_items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        purchase_order_item_id__in=list(result.keys()),
    ).order_by("-id").all()
    if not historical_items:
        return result

    receipt_ids = {int(h.receipt_id) for h in historical_items}
    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=list(receipt_ids),
        deleted_at__isnull=True,
    ).all()
    confirmed_receipt_ids = {
        int(r.id)
        for r in receipts
        if str(getattr(r, "status", None) or "").strip() in _PURCHASE_RECEIPT_CONFIRMED_STATUSES
    }

    seen_by_item: Dict[int, set[str]] = {pid: set() for pid in result}
    for item in historical_items:
        po_item_id = int(item.purchase_order_item_id or 0)
        if po_item_id not in result:
            continue
        if int(item.receipt_id) not in confirmed_receipt_ids:
            continue
        batch = str(getattr(item, "batch_number", None) or "").strip()
        loc_id = getattr(item, "location_id", None)
        loc_code = str(getattr(item, "location_code", None) or "").strip() or None
        entry = {
            "batch_number": batch or None,
            "purchase_receipt_id": int(item.receipt_id),
            "purchase_receipt_item_id": int(item.id),
            "receipt_quantity": float(getattr(item, "receipt_quantity", 0) or 0),
            "location_id": int(loc_id) if loc_id is not None and int(loc_id) > 0 else None,
            "location_code": loc_code,
        }
        if batch:
            if batch in seen_by_item[po_item_id]:
                continue
            seen_by_item[po_item_id].add(batch)
        result[po_item_id].append(entry)
    return result


async def _warehouse_batch_management_enabled(tenant_id: int) -> bool:
    cfg = await BusinessConfigService().get_business_config(tenant_id)
    wh = (cfg.get("parameters") or {}).get("warehouse") or {}
    return bool(wh.get("batch_management", False))


async def _sum_confirmed_purchase_receipt_qty_for_po_item(
    tenant_id: int,
    purchase_order_item_id: int,
    *,
    exclude_receipt_id: Optional[int] = None,
    extra_pending_qty: Decimal = Decimal("0"),
) -> Decimal:
    """
    统计采购订单行已确认入库数量。
    仅计入已入库/已完成入库单；草稿/待入库不计入，避免重复占用订单余量。
    extra_pending_qty：同一请求内已校验通过、尚未落库的同订单行数量（防一单多行重复累计）。
    """
    total = extra_pending_qty
    historical_items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        purchase_order_item_id=purchase_order_item_id,
    ).all()
    if not historical_items:
        return total

    receipt_ids = {int(h.receipt_id) for h in historical_items}
    if exclude_receipt_id is not None:
        receipt_ids.discard(int(exclude_receipt_id))
    if not receipt_ids:
        return total

    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=list(receipt_ids),
        deleted_at__isnull=True,
    ).values("id", "status")
    confirmed_receipt_ids: set[int] = set()
    for row in receipts:
        rid = row.get("id")
        if rid is None:
            continue
        status = str(row.get("status") or "").strip()
        if status in _PURCHASE_RECEIPT_VOID_STATUSES:
            continue
        if status in _PURCHASE_RECEIPT_CONFIRMED_STATUSES:
            confirmed_receipt_ids.add(int(rid))

    for historical in historical_items:
        rid = int(historical.receipt_id)
        if rid not in confirmed_receipt_ids:
            continue
        total += Decimal(str(historical.receipt_quantity or 0))
    return total


async def _sum_confirmed_purchase_receipt_qty_by_po_item_ids(
    tenant_id: int,
    purchase_order_item_ids: List[int],
) -> dict[int, Decimal]:
    """批量统计多个采购订单行的已确认入库数量（一次查明细 + 一次查单头）。"""
    result: dict[int, Decimal] = {int(i): Decimal("0") for i in purchase_order_item_ids}
    if not purchase_order_item_ids:
        return result

    historical_items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        purchase_order_item_id__in=list(result.keys()),
    ).all()
    if not historical_items:
        return result

    receipt_ids = {int(h.receipt_id) for h in historical_items}
    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=list(receipt_ids),
        deleted_at__isnull=True,
    ).values("id", "status")
    confirmed_receipt_ids: set[int] = set()
    for row in receipts:
        rid = row.get("id")
        if rid is None:
            continue
        status = str(row.get("status") or "").strip()
        if status in _PURCHASE_RECEIPT_VOID_STATUSES:
            continue
        if status in _PURCHASE_RECEIPT_CONFIRMED_STATUSES:
            confirmed_receipt_ids.add(int(rid))

    for historical in historical_items:
        rid = int(historical.receipt_id)
        if rid not in confirmed_receipt_ids:
            continue
        po_item_id = int(historical.purchase_order_item_id)
        if po_item_id not in result:
            continue
        result[po_item_id] += Decimal(str(historical.receipt_quantity or 0))
    return result


async def _sum_pending_purchase_receipt_qty_for_po_item(
    tenant_id: int,
    purchase_order_item_id: int,
    *,
    exclude_receipt_id: Optional[int] = None,
) -> Decimal:
    """统计采购订单行被其他未完成入库单占用的数量（草稿/待入库，不含已入库与作废）。"""
    historical_items = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        purchase_order_item_id=purchase_order_item_id,
    ).all()
    if not historical_items:
        return Decimal("0")

    receipt_ids = {int(h.receipt_id) for h in historical_items}
    if exclude_receipt_id is not None:
        receipt_ids.discard(int(exclude_receipt_id))
    if not receipt_ids:
        return Decimal("0")

    receipts = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=list(receipt_ids),
        deleted_at__isnull=True,
    ).values("id", "status")
    pending_receipt_ids: set[int] = set()
    for row in receipts:
        rid = row.get("id")
        if rid is None:
            continue
        status = str(row.get("status") or "").strip()
        if status in _PURCHASE_RECEIPT_VOID_STATUSES:
            continue
        if status in _PURCHASE_RECEIPT_CONFIRMED_STATUSES:
            continue
        pending_receipt_ids.add(int(rid))

    total = Decimal("0")
    for historical in historical_items:
        rid = int(historical.receipt_id)
        if rid not in pending_receipt_ids:
            continue
        total += Decimal(str(historical.receipt_quantity or 0))
    return total


async def occupied_purchase_receipt_qty_by_po_item_ids(
    tenant_id: int,
    order_ids: List[int],
) -> dict[int, Decimal]:
    """
    统计采购订单行被未完成入库单占用的数量（草稿/待入库等，不含已入库与作废）。
    对齐销售出库下推预览：避免重复下推生成多张占用同一余量的入库草稿。
    除表头 purchase_order_id 外，亦按明细 purchase_order_item_id 关联，避免表头丢链后重复下推。
    """
    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    if not order_ids:
        return {}

    po_item_ids = [
        int(x)
        for x in await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id__in=order_ids,
        ).values_list("id", flat=True)
    ]
    if not po_item_ids:
        return {}

    receipt_id_set: set[int] = set()
    header_rows = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        purchase_order_id__in=order_ids,
        deleted_at__isnull=True,
    ).values("id", "status")
    item_linked_rows = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        purchase_order_item_id__in=po_item_ids,
    ).values_list("receipt_id", flat=True)
    receipt_id_set.update(int(x) for x in item_linked_rows if x is not None)

    status_by_receipt_id: dict[int, str] = {}
    for row in header_rows:
        rid = row.get("id")
        if rid is None:
            continue
        receipt_id_set.add(int(rid))
        status_by_receipt_id[int(rid)] = str(row.get("status") or "").strip()

    missing_ids = receipt_id_set - set(status_by_receipt_id)
    if missing_ids:
        extra_rows = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            id__in=list(missing_ids),
            deleted_at__isnull=True,
        ).values("id", "status")
        for row in extra_rows:
            rid = row.get("id")
            if rid is None:
                continue
            status_by_receipt_id[int(rid)] = str(row.get("status") or "").strip()

    occupying_receipt_ids: List[int] = []
    for rid in receipt_id_set:
        status = status_by_receipt_id.get(rid, "")
        if status in _PURCHASE_RECEIPT_VOID_STATUSES:
            continue
        if status in _PURCHASE_RECEIPT_CONFIRMED_STATUSES:
            continue
        occupying_receipt_ids.append(rid)

    if not occupying_receipt_ids:
        return {}

    occupied_by_po_item: dict[int, Decimal] = {}
    item_rows = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        receipt_id__in=occupying_receipt_ids,
        purchase_order_item_id__in=po_item_ids,
    ).values("purchase_order_item_id", "receipt_quantity")
    for row in item_rows:
        po_item_id = int(row.get("purchase_order_item_id") or 0)
        if po_item_id <= 0:
            continue
        qty = Decimal(str(row.get("receipt_quantity") or 0))
        if qty <= 0:
            continue
        occupied_by_po_item[po_item_id] = occupied_by_po_item.get(po_item_id, Decimal("0")) + qty
    return occupied_by_po_item


_SALES_DELIVERY_VOID_STATUSES = frozenset(
    {"已取消", "cancelled", "CANCELLED", "已作废", "作废", "void", "VOID"}
)


async def occupied_purchase_receipt_qty_by_notice_item_ids(
    tenant_id: int,
    notice_item_ids: List[int],
) -> dict[int, Decimal]:
    """收货通知行被未作废采购入库占用的数量（草稿与已入库都计入）。"""
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

    selected_ids = [int(v) for v in notice_item_ids if v is not None]
    if not selected_ids:
        return {}
    item_rows = await PurchaseReceiptItem.filter(
        tenant_id=tenant_id,
        receipt_notice_item_id__in=selected_ids,
    ).values("receipt_id", "receipt_notice_item_id", "receipt_quantity")
    receipt_ids = sorted({int(row["receipt_id"]) for row in item_rows if row.get("receipt_id")})
    if not receipt_ids:
        return {}
    status_rows = await PurchaseReceipt.filter(
        tenant_id=tenant_id,
        id__in=receipt_ids,
        deleted_at__isnull=True,
    ).values("id", "status")
    occupying_ids = {
        int(row["id"])
        for row in status_rows
        if str(row.get("status") or "").strip() not in _PURCHASE_RECEIPT_VOID_STATUSES
    }
    occupied: dict[int, Decimal] = {}
    for row in item_rows:
        notice_item_id = int(row.get("receipt_notice_item_id") or 0)
        receipt_id = int(row.get("receipt_id") or 0)
        if notice_item_id <= 0 or receipt_id not in occupying_ids:
            continue
        qty = Decimal(str(row.get("receipt_quantity") or 0))
        if qty <= 0:
            continue
        occupied[notice_item_id] = occupied.get(notice_item_id, Decimal("0")) + qty
    return occupied


async def occupied_sales_delivery_qty_by_notice_item_ids(
    tenant_id: int,
    notice_item_ids: List[int],
) -> dict[int, Decimal]:
    """发货通知行被未作废销售出库占用的数量（待出库与已出库都计入）。"""
    from apps.kuaizhizao.models.sales_delivery import SalesDelivery
    from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

    selected_ids = [int(v) for v in notice_item_ids if v is not None]
    if not selected_ids:
        return {}
    item_rows = await SalesDeliveryItem.filter(
        tenant_id=tenant_id,
        shipment_notice_item_id__in=selected_ids,
    ).values("delivery_id", "shipment_notice_item_id", "delivery_quantity")
    delivery_ids = sorted({int(row["delivery_id"]) for row in item_rows if row.get("delivery_id")})
    if not delivery_ids:
        return {}
    status_rows = await SalesDelivery.filter(
        tenant_id=tenant_id,
        id__in=delivery_ids,
        deleted_at__isnull=True,
    ).values("id", "status")
    occupying_ids = {
        int(row["id"])
        for row in status_rows
        if str(row.get("status") or "").strip() not in _SALES_DELIVERY_VOID_STATUSES
    }
    occupied: dict[int, Decimal] = {}
    for row in item_rows:
        notice_item_id = int(row.get("shipment_notice_item_id") or 0)
        delivery_id = int(row.get("delivery_id") or 0)
        if notice_item_id <= 0 or delivery_id not in occupying_ids:
            continue
        qty = Decimal(str(row.get("delivery_quantity") or 0))
        if qty <= 0:
            continue
        occupied[notice_item_id] = occupied.get(notice_item_id, Decimal("0")) + qty
    return occupied


async def _default_location_if_required(
    tenant_id: int,
    warehouse_id: int,
    *,
    material_label: str,
) -> tuple[Optional[int], Optional[str]]:
    """出入库库位必填：缺省取仓库首个可用库位；仓下无库位时自动建立「整仓」。"""
    from apps.master_data.services.warehouse_service import WarehouseService

    try:
        loc_id, loc_code = await WarehouseService.ensure_whole_warehouse_location(
            tenant_id, int(warehouse_id)
        )
    except ValidationError as err:
        raise ValidationError(
            f"物料 {material_label} 的出库仓库无法确定库位：{err}"
        ) from err
    return int(loc_id), loc_code


async def _enrich_doc_list_audit_field(
    tenant_id: int,
    entity_type: str,
    rows: List[Any],
    *,
    current_user: Any = None,
) -> List[Any]:
    """仓储 Hub/独立列表：写入 audit.phase，供审核状态列展示。"""
    if not rows:
        return rows
    from core.services.approval.audit_record_enricher import (
        audit_enabled_for,
        enrich_items,
        resolve_viewer_id,
    )

    audit_required = await audit_enabled_for(tenant_id, entity_type)
    return await enrich_items(
        tenant_id,
        entity_type,
        rows,
        audit_enabled=audit_required,
        viewer_id=resolve_viewer_id(current_user),
    )


async def _require_line_location(
    tenant_id: int,
    warehouse_id: int,
    location_id: Optional[int],
    *,
    material_label: str,
    direction_label: str = "出库",
) -> tuple[int, str]:
    """解析行库位（出入库共用）。

    已选手选则校验归属；未选时默认仓库首个可用库位，仓下无库位则自动建立「整仓」。
    对齐金蝶常见「库位非必填」：不合格品自动入库、下推建单等不因未选手选库位被拦。
    """
    from apps.master_data.models.warehouse import StorageArea, StorageLocation
    from apps.master_data.services.warehouse_service import WarehouseService

    if location_id is None or int(location_id) <= 0:
        try:
            return await WarehouseService.ensure_whole_warehouse_location(
                tenant_id, int(warehouse_id)
            )
        except ValidationError as err:
            raise ValidationError(
                f"物料 {material_label} 的{direction_label}仓库无法确定库位：{err}"
            ) from err

    loc = await StorageLocation.get_or_none(
        id=int(location_id),
        tenant_id=tenant_id,
        deleted_at__isnull=True,
    )
    if not loc or not loc.is_active:
        raise ValidationError(f"物料 {material_label} 的{direction_label}库位不存在或已停用")
    if loc.storage_area_id:
        area = await StorageArea.get_or_none(
            id=loc.storage_area_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not area or int(area.warehouse_id) != int(warehouse_id):
            raise ValidationError(f"物料 {material_label} 所选库位不属于所选{direction_label}仓库")
    elif loc.warehouse_id is not None and int(loc.warehouse_id) != int(warehouse_id):
        raise ValidationError(f"物料 {material_label} 所选库位不属于所选{direction_label}仓库")
    code = str(loc.code or "").strip()
    if not code:
        raise ValidationError(f"物料 {material_label} 的{direction_label}库位缺少编码")
    return int(loc.id), code


async def _require_outbound_line_location(
    tenant_id: int,
    warehouse_id: int,
    location_id: Optional[int],
    *,
    material_label: str,
) -> tuple[int, str]:
    return await _require_line_location(
        tenant_id,
        warehouse_id,
        location_id,
        material_label=material_label,
        direction_label="出库",
    )


async def _resolve_line_location_into_mapping(
    tenant_id: int,
    *,
    warehouse_id: Optional[int],
    location_id: Optional[int],
    location_code: Optional[str] = None,
    material_label: str,
    direction_label: str,
    target: dict,
) -> None:
    """写路径：缺库位且仓下无库位时 ensure 整仓，结果写入 target（location_id/location_code）。"""
    wh_id = int(warehouse_id or 0)
    if wh_id <= 0:
        return
    has_id = location_id is not None and int(location_id) > 0
    has_code = bool(str(location_code or target.get("location_code") or "").strip())
    if has_id:
        lid = int(location_id)
    elif has_code:
        return
    else:
        lid = None
    resolved_id, resolved_code = await _require_line_location(
        tenant_id,
        wh_id,
        lid,
        material_label=material_label,
        direction_label=direction_label,
    )
    target["location_id"] = resolved_id
    target["location_code"] = resolved_code


async def _resolve_line_location_pair(
    tenant_id: int,
    *,
    warehouse_id: Optional[int],
    location_id: Optional[int],
    location_code: Optional[str],
    material_label: str,
    direction_label: str,
) -> tuple[Optional[int], Optional[str]]:
    patch: dict = {}
    await _resolve_line_location_into_mapping(
        tenant_id,
        warehouse_id=warehouse_id,
        location_id=location_id,
        location_code=location_code,
        material_label=material_label,
        direction_label=direction_label,
        target=patch,
    )
    if patch:
        return patch.get("location_id"), patch.get("location_code")
    lid = int(location_id) if location_id is not None and int(location_id) > 0 else None
    code = str(location_code or "").strip() or None
    if lid is not None:
        resolved_id, resolved_code = await _require_line_location(
            tenant_id,
            int(warehouse_id or 0),
            lid,
            material_label=material_label,
            direction_label=direction_label,
        )
        return resolved_id, resolved_code
    return lid, code


_RECEIPT_NOTICE_VOID_STATUSES = frozenset({"已取消", "cancelled", "CANCELLED"})


async def noticed_qty_by_po_item_ids(
    tenant_id: int,
    order_ids: List[int],
) -> dict[int, Decimal]:
    """
    统计采购订单行已被有效收货通知占用的数量（未删除、非取消的通知单明细合计）。
    用于分批下推收货通知时扣减已通知量。
    """
    from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
    from apps.kuaizhizao.models.receipt_notice_item import ReceiptNoticeItem

    if not order_ids:
        return {}

    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

    po_item_ids = [
        int(r["id"])
        for r in await PurchaseOrderItem.filter(
            tenant_id=tenant_id, order_id__in=list(order_ids)
        ).values("id")
        if r.get("id") is not None
    ]
    if not po_item_ids:
        return {}

    item_rows = await ReceiptNoticeItem.filter(
        tenant_id=tenant_id,
        purchase_order_item_id__in=po_item_ids,
    ).values("notice_id", "purchase_order_item_id", "notice_quantity")
    notice_ids = {int(r["notice_id"]) for r in item_rows if r.get("notice_id") is not None}
    notices = (
        await ReceiptNotice.filter(
            tenant_id=tenant_id,
            id__in=list(notice_ids),
            deleted_at__isnull=True,
        ).values("id", "status")
        if notice_ids
        else []
    )
    active_notice_ids = set()
    for row in notices:
        nid = row.get("id")
        if nid is None:
            continue
        status = str(row.get("status") or "").strip()
        if status in _RECEIPT_NOTICE_VOID_STATUSES:
            continue
        active_notice_ids.add(int(nid))
    if not active_notice_ids:
        return {}

    noticed_by_po_item: dict[int, Decimal] = {}
    item_rows = [r for r in item_rows if int(r.get("notice_id") or 0) in active_notice_ids]
    for row in item_rows:
        po_item_id = int(row.get("purchase_order_item_id") or 0)
        if po_item_id <= 0:
            continue
        qty = Decimal(str(row.get("notice_quantity") or 0))
        if qty <= 0:
            continue
        noticed_by_po_item[po_item_id] = noticed_by_po_item.get(po_item_id, Decimal("0")) + qty
    return noticed_by_po_item


async def sync_purchase_order_receipt_quantities(
    tenant_id: int,
    purchase_order_id: int,
) -> None:
    """
    按已确认采购入库单减已确认采购退货，回写采购订单行的已到货/未到货数量。

    避免入库/退货过账后 PO 行 outstanding 未更新，导致无法再次下推入库或触发容差校验失败。
    """
    if not purchase_order_id:
        return
    await sync_purchase_order_receipt_quantities_batch(tenant_id, [int(purchase_order_id)])


async def sync_purchase_order_receipt_quantities_batch(
    tenant_id: int,
    purchase_order_ids: Iterable[int],
) -> None:
    """批量回写多张采购订单行的已到货/未到货数量（固定查询次数，不随订单数线性增长）。"""
    ids = sorted({int(i) for i in purchase_order_ids if i})
    if not ids:
        return

    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

    order_items = await PurchaseOrderItem.filter(
        tenant_id=tenant_id,
        order_id__in=ids,
    ).all()
    if not order_items:
        return

    po_item_ids = [int(po_item.id) for po_item in order_items]
    confirmed_by_item = await _sum_confirmed_purchase_receipt_qty_by_po_item_ids(
        tenant_id,
        po_item_ids,
    )
    returned_by_item = await confirmed_returned_qty_by_purchase_order_item_ids(
        tenant_id,
        po_item_ids,
    )
    replenish_by_item = await replenish_return_qty_by_purchase_order_item_ids(
        tenant_id,
        po_item_ids,
        confirmed_only=False,
    )
    from apps.kuaizhizao.models.purchase_order import compute_po_item_received_outstanding

    for po_item in order_items:
        confirmed_qty = confirmed_by_item.get(int(po_item.id), Decimal("0"))
        returned_qty = returned_by_item.get(int(po_item.id), Decimal("0"))
        replenish_qty = replenish_by_item.get(int(po_item.id), Decimal("0"))
        ordered = Decimal(str(po_item.ordered_quantity or 0))
        received, outstanding = compute_po_item_received_outstanding(
            ordered,
            confirmed_qty,
            returned_qty,
        )
        if replenish_qty > 0:
            outstanding = min(ordered, outstanding + replenish_qty) if ordered > 0 else outstanding + replenish_qty
        current_received = Decimal(str(po_item.received_quantity or 0))
        current_outstanding = Decimal(str(po_item.outstanding_quantity or 0))
        if current_received != received or current_outstanding != outstanding:
            await PurchaseOrderItem.filter(
                tenant_id=tenant_id,
                id=po_item.id,
            ).update(
                received_quantity=received,
                outstanding_quantity=outstanding,
            )


def _validate_purchase_receipt_tolerance(
    ordered_quantity: Decimal,
    already_received_quantity: Decimal,
    incoming_quantity: Decimal,
    tolerance_percentage: float,
    material_label: str,
    *,
    confirmed_quantity: Optional[Decimal] = None,
    pending_other_quantity: Optional[Decimal] = None,
) -> None:
    """校验采购入库是否超过配置容差。"""
    if ordered_quantity <= 0:
        return
    tolerance_ratio = Decimal(str(max(0.0, tolerance_percentage))) / Decimal("100")
    max_receivable = ordered_quantity * (Decimal("1") + tolerance_ratio)
    after_receipt = already_received_quantity + incoming_quantity
    if after_receipt > max_receivable:
        detail_parts: List[str] = []
        if confirmed_quantity is not None and confirmed_quantity > 0:
            detail_parts.append(f"已确认入库 {confirmed_quantity}")
        if pending_other_quantity is not None and pending_other_quantity > 0:
            detail_parts.append(f"其他待入库占用 {pending_other_quantity}")
        detail_parts.append(f"本次入库 {incoming_quantity}")
        detail_suffix = f"（{'，'.join(detail_parts)}）" if detail_parts else ""
        raise BusinessLogicError(
            f"采购入库超容差：物料 {material_label} 入库后累计 {after_receipt}，"
            f"超过允许上限 {max_receivable}（订单数量 {ordered_quantity}，容差 {tolerance_percentage}%）"
            f"{detail_suffix}。请检查是否已有其他采购入库单占用了该采购订单行。"
        )


async def _assert_purchase_receipt_tolerance_for_po_item(
    tenant_id: int,
    purchase_order_item_id: int,
    incoming_quantity: Decimal,
    material_label: str,
    *,
    exclude_receipt_id: Optional[int] = None,
    extra_pending_qty: Decimal = Decimal("0"),
) -> None:
    from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
    from apps.kuaizhizao.utils.over_qty_tolerance import OverQtyToleranceResolver

    po_item = await PurchaseOrderItem.filter(
        tenant_id=tenant_id,
        id=purchase_order_item_id,
        deleted_at__isnull=True,
    ).select_for_update().first()
    if not po_item:
        raise ValidationError(f"采购订单明细不存在: {purchase_order_item_id}")

    resolver = OverQtyToleranceResolver(tenant_id)
    tolerance_pct = await resolver.resolve_over_receipt_pct(int(po_item.material_id or 0))

    confirmed_qty = await _sum_confirmed_purchase_receipt_qty_for_po_item(
        tenant_id,
        purchase_order_item_id,
        exclude_receipt_id=exclude_receipt_id,
    )
    pending_other_qty = await _sum_pending_purchase_receipt_qty_for_po_item(
        tenant_id,
        purchase_order_item_id,
        exclude_receipt_id=exclude_receipt_id,
    )
    committed_qty = confirmed_qty + pending_other_qty + extra_pending_qty
    _validate_purchase_receipt_tolerance(
        ordered_quantity=Decimal(str(po_item.ordered_quantity or 0)),
        already_received_quantity=committed_qty,
        incoming_quantity=incoming_quantity,
        tolerance_percentage=float(tolerance_pct),
        material_label=material_label,
        confirmed_quantity=confirmed_qty,
        pending_other_quantity=pending_other_qty + extra_pending_qty,
    )


def _resolve_purchase_item_quality_fields(
    *,
    receipt_quantity: Decimal,
    qualified_quantity: Optional[Any],
    unqualified_quantity: Optional[Any],
    quality_status: Optional[str],
    require_incoming_inspection: bool,
) -> tuple[Decimal, Decimal, str]:
    """
    P2-W-003: 来料检验必需时，禁止在入库单明细手工自判质量结果。
    开启后统一置为“待检 + 0/0”，实际判定以来料检验单为准。
    """
    if require_incoming_inspection:
        return Decimal("0"), Decimal("0"), "待检"

    q = (
        Decimal(str(qualified_quantity))
        if qualified_quantity is not None
        else Decimal(str(receipt_quantity or 0))
    )
    uq = (
        Decimal(str(unqualified_quantity))
        if unqualified_quantity is not None
        else Decimal("0")
    )
    qs = str(quality_status or "合格")
    return q, uq, qs


# 工单下推拦截：未完结的生产领料（含待审核）
_PRODUCTION_PICKING_OPEN_STATUSES = frozenset({
    "待领料", "待审核", "草稿", "draft", "pending",
})


def _item_source_work_order_id(item: Any, picking: Any) -> int:
    wid = int(getattr(item, "work_order_id", 0) or 0)
    if wid > 0:
        return wid
    return int(getattr(picking, "work_order_id", 0) or 0)


def _item_source_work_order_code(item: Any, picking: Any) -> Optional[str]:
    code = str(getattr(item, "work_order_code", None) or "").strip()
    if code:
        return code
    header = str(getattr(picking, "work_order_code", None) or "").strip()
    return header or None


def _picking_related_work_order_ids(picking: Any, items: List[Any]) -> List[int]:
    ids = {
        _item_source_work_order_id(item, picking)
        for item in items
        if _item_source_work_order_id(item, picking) > 0
    }
    header_id = int(getattr(picking, "work_order_id", 0) or 0)
    if header_id > 0:
        ids.add(header_id)
    return sorted(ids)


def _format_merged_work_order_codes(codes: List[str]) -> str:
    cleaned = [str(c).strip() for c in codes if str(c).strip()]
    if not cleaned:
        return ""
    joined = " / ".join(cleaned)
    if len(joined) <= 500:
        return joined
    return f"{cleaned[0]} 等{len(cleaned)}单"


async def _find_open_picking_for_work_order(
    tenant_id: int,
    work_order_id: int,
) -> Optional[ProductionPicking]:
    """未完结领料：头表工单或明细挂工单（批量合并单）。"""
    by_header = await ProductionPicking.filter(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
        deleted_at__isnull=True,
        status__in=list(_PRODUCTION_PICKING_OPEN_STATUSES),
    ).first()
    if by_header:
        return by_header
    item_picking_ids = await ProductionPickingItem.filter(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
        deleted_at__isnull=True,
    ).values_list("picking_id", flat=True)
    pids = list({int(x) for x in item_picking_ids if x})
    if not pids:
        return None
    return await ProductionPicking.filter(
        tenant_id=tenant_id,
        id__in=pids,
        deleted_at__isnull=True,
        status__in=list(_PRODUCTION_PICKING_OPEN_STATUSES),
    ).first()


class ProductionPickingService(AppBaseService[ProductionPicking]):
    """生产领料单服务"""

    def __init__(self):
        super().__init__(ProductionPicking)

    async def _resolve_picking_create_status(self, tenant_id: int) -> tuple[str, str]:
        """创建时初始业务态/审核态（与 sales_delivery 一致：开审核→待审核，否则→待领料+已通过）。"""
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_picking"
        )
        if audit_required:
            return "待审核", "待审核"
        return "待领料", "已通过"

    async def _start_production_picking_approval_after_create(
        self,
        tenant_id: int,
        picking_id: int,
        user_id: int,
    ) -> ProductionPickingWithItemsResponse:
        """
        创建落「待审核」后必须启动审批实例（对齐销售出库 create）。
        空审批人 emptyApproverPolicy=auto_pass 时提交瞬间会写回已通过。
        """
        picking = await ProductionPicking.get_or_none(
            tenant_id=tenant_id, id=picking_id, deleted_at__isnull=True
        )
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        if str(picking.status or "").strip() != "待审核":
            return await self.get_production_picking_by_id(tenant_id, picking_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=user_id,
            node_key="production_picking",
            entity_type="production_picking",
            entity_id=picking.id,
            entity_uuid=str(picking.uuid),
            title=f"生产领料审批: {picking.picking_code}",
            content=f"工单: {picking.work_order_code}",
        )
        if not instance:
            raise BusinessLogicError(
                "生产领料审核已开启但未找到可用的审批流程，请在配置中心检查 production_picking 审批流程是否已激活"
            )
        if approval_instance_finished_on_submit(instance):
            return await self.approve_production_picking(
                tenant_id=tenant_id,
                picking_id=picking_id,
                approver_id=user_id,
                is_auto_approve=True,
            )
        return await self.get_production_picking_by_id(tenant_id, picking_id)

    async def _get_user_role_codes(self, user_id: int) -> set[str]:
        user = await User.get_or_none(id=user_id, deleted_at__isnull=True).prefetch_related("roles")
        if not user:
            return set()
        role_codes = set()
        for role in getattr(user, "roles", []) or []:
            code = getattr(role, "code", None)
            if code:
                role_codes.add(str(code).strip().upper())
        return role_codes

    async def _get_user_functional_domains(self, user_id: int) -> set[str]:
        user = await User.get_or_none(id=user_id, deleted_at__isnull=True).prefetch_related("roles")
        if not user:
            return set()
        domains: set[str] = set()
        for role in getattr(user, "roles", []) or []:
            raw = getattr(role, "functional_domain", None)
            if not raw:
                continue
            normalized = str(raw).strip().lower()
            if normalized:
                domains.add(normalized)
        return domains

    async def _user_bypasses_picking_confirm_role_policy(self, tenant_id: int, user_id: int) -> bool:
        from core.services.authorization.user_permission_service import UserPermissionService

        user = await User.get_or_none(id=user_id, deleted_at__isnull=True)
        if not user:
            return False
        return await UserPermissionService.is_admin_bypass(user, tenant_id)

    def _picking_confirm_allowed_by_role_policy(
        self,
        policy: Dict[str, Any],
        user_role_codes: set[str],
        user_functional_domains: set[str],
    ) -> bool:
        """职能域优先；角色码白名单为补充（与 business_config 解析结果一致）。"""
        warehouse_only = bool(policy.get("picking_confirm_warehouse_only", True))
        allowed_role_codes = set(policy.get("effective_allowed_role_codes") or [])
        allowed_domains = set(policy.get("effective_allowed_functional_domains") or [])

        if not warehouse_only and not allowed_role_codes and not allowed_domains:
            return True

        domain_ok = bool(allowed_domains) and bool(user_functional_domains & allowed_domains)
        code_ok = bool(allowed_role_codes) and bool(user_role_codes & allowed_role_codes)
        return domain_ok or code_ok

    async def _assert_can_confirm_picking(self, tenant_id: int, user_id: int) -> None:
        if await self._user_bypasses_picking_confirm_role_policy(tenant_id, user_id):
            return
        policy = await BusinessConfigService().get_work_order_picking_policy(tenant_id)
        user_role_codes = await self._get_user_role_codes(user_id)
        user_functional_domains = await self._get_user_functional_domains(user_id)

        if not self._picking_confirm_allowed_by_role_policy(
            policy,
            user_role_codes,
            user_functional_domains,
        ):
            mode_text = (
                "仅仓库角色可确认"
                if policy.get("picking_confirm_warehouse_only", True)
                else "角色未在允许名单"
            )
            raise BusinessLogicError(f"无权限确认领料：{mode_text}")

    async def can_user_confirm_picking(
        self,
        tenant_id: int,
        user_id: int,
    ) -> tuple[bool, set[str], set[str]]:
        user_role_codes = await self._get_user_role_codes(user_id)
        user_functional_domains = await self._get_user_functional_domains(user_id)
        if await self._user_bypasses_picking_confirm_role_policy(tenant_id, user_id):
            return True, user_role_codes, user_functional_domains
        policy = await BusinessConfigService().get_work_order_picking_policy(tenant_id)
        allowed = self._picking_confirm_allowed_by_role_policy(
            policy,
            user_role_codes,
            user_functional_domains,
        )
        return allowed, user_role_codes, user_functional_domains

    async def create_production_picking(self, tenant_id: int, picking_data: ProductionPickingCreate, created_by: int) -> ProductionPickingResponse:
        """创建生产领料单（空白建单带明细，或仅表头且须有关联工单）。"""
        items: List[ProductionPickingBlankItemCreate] = list(getattr(picking_data, "items", None) or [])
        if items:
            return await self._create_production_picking_blank_with_items(
                tenant_id, picking_data, items, created_by
            )

        raw_wo = getattr(picking_data, "work_order_id", None)
        work_order_id = int(raw_wo) if raw_wo not in (None, 0, "0") else None
        if not work_order_id:
            raise ValidationError("创建生产领料单须指定工单，或提交领料明细进行空白建单")

        created_picking_id: Optional[int] = None
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = (
                str(picking_data.picking_code or "").strip()
                or await self.generate_code(tenant_id, "PRODUCTION_PICKING_CODE", prefix=f"PP{today}")
            )
            initial_status, initial_review = await self._resolve_picking_create_status(tenant_id)
            payload = picking_data.model_dump(
                exclude_unset=True, exclude={"created_by", "items", "picking_code"}
            )
            payload["status"] = initial_status
            payload["review_status"] = initial_review
            payload["work_order_id"] = work_order_id
            payload["work_order_code"] = str(picking_data.work_order_code or "").strip()

            picking = await ProductionPicking.create(
                tenant_id=tenant_id,
                picking_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **payload,
            )
            created_picking_id = int(picking.id)

            await self._link_work_order_to_production_picking(
                tenant_id, work_order_id, picking, created_by
            )

        detail = await self._start_production_picking_approval_after_create(
            tenant_id, int(created_picking_id), created_by
        )
        return ProductionPickingResponse.model_validate(detail.model_dump())

    async def _link_work_order_to_production_picking(
        self,
        tenant_id: int,
        work_order_id: int,
        picking: ProductionPicking,
        created_by: int,
    ) -> None:
        try:
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
            from apps.kuaizhizao.models.work_order import WorkOrder

            wo = await WorkOrder.get_or_none(tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True)
            if wo:
                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="work_order",
                        source_id=work_order_id,
                        source_code=wo.code,
                        source_name=wo.name,
                        target_type="production_picking",
                        target_id=picking.id,
                        target_code=picking.picking_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="工单创建生产领料单",
                    ),
                    created_by=created_by,
                )
        except Exception as e:
            logger.warning("建立工单→生产领料 单据关联失败: %s", e)

    async def _create_production_picking_blank_with_items(
        self,
        tenant_id: int,
        picking_data: ProductionPickingCreate,
        items: List[ProductionPickingBlankItemCreate],
        created_by: int,
    ) -> ProductionPickingResponse:
        """无上游工单，手工录入明细创建生产领料单。"""
        from decimal import Decimal

        if not items:
            raise ValidationError("请至少填写一条领料明细")

        raw_wo = getattr(picking_data, "work_order_id", None)
        work_order_id = int(raw_wo) if raw_wo not in (None, 0, "0") else None
        work_order_code = str(picking_data.work_order_code or "").strip()
        if work_order_id:
            from apps.kuaizhizao.models.work_order import WorkOrder

            wo = await WorkOrder.get_or_none(
                tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
            )
            if not wo:
                raise NotFoundError(f"工单不存在: {work_order_id}")
            work_order_code = wo.code

        location_required, _ = await _get_warehouse_policy_flags(tenant_id)
        created_picking_id: Optional[int] = None

        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = (
                str(picking_data.picking_code or "").strip()
                or await self.generate_code(tenant_id, "PRODUCTION_PICKING_CODE", prefix=f"PP{today}")
            )
            initial_status, initial_review = await self._resolve_picking_create_status(tenant_id)
            resolved_picker_id = (
                int(picking_data.picker_id) if picking_data.picker_id and int(picking_data.picker_id) > 0 else None
            )
            resolved_picker_name = str(picking_data.picker_name or "").strip() or None
            if resolved_picker_id and not resolved_picker_name:
                resolved_picker_name = await self.get_user_name(resolved_picker_id)
            resolved_picking_time = (
                resolve_business_datetime(picking_data.picking_time)
                if picking_data.picking_time
                else None
            )

            pick_department_id = (
                int(picking_data.pick_department_id)
                if picking_data.pick_department_id and int(picking_data.pick_department_id) > 0
                else None
            )
            pick_department_code = str(picking_data.pick_department_code or "").strip() or None
            pick_department_name = str(picking_data.pick_department_name or "").strip() or None

            picking = await ProductionPicking.create(
                tenant_id=tenant_id,
                picking_code=code,
                work_order_id=work_order_id,
                work_order_code=work_order_code,
                workshop_id=picking_data.workshop_id,
                workshop_name=picking_data.workshop_name,
                status=initial_status,
                review_status=initial_review,
                picker_id=resolved_picker_id,
                picker_name=resolved_picker_name,
                picking_time=resolved_picking_time,
                pick_department_id=pick_department_id,
                pick_department_code=pick_department_code,
                pick_department_name=pick_department_name,
                notes=picking_data.notes,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )
            created_picking_id = int(picking.id)

            if work_order_id:
                await self._link_work_order_to_production_picking(
                    tenant_id, work_order_id, picking, created_by
                )

            material_by_id = await _load_document_line_materials(
                tenant_id,
                [int(getattr(it, "material_id", 0) or 0) for it in items],
                alive_only=True,
            )
            unit_lookup = await _load_unit_name_lookup(tenant_id)
            wh_by_id = await _load_active_warehouses_by_ids(
                tenant_id,
                [
                    int(getattr(it, "warehouse_id", 0) or 0)
                    for it in items
                    if int(getattr(it, "warehouse_id", 0) or 0) > 0
                    and not str(getattr(it, "warehouse_name", None) or "").strip()
                ],
            )
            line_rows: List[ProductionPickingItem] = []
            for item_data in items:
                material = material_by_id.get(int(item_data.material_id))
                if not material:
                    raise NotFoundError(f"物料不存在: {item_data.material_id}")

                material_label = item_data.material_name or item_data.material_code or str(item_data.material_id)
                raw_wh_id = getattr(item_data, "warehouse_id", None)
                raw_wh_name = getattr(item_data, "warehouse_name", None)
                if raw_wh_id is not None and str(raw_wh_id).strip() != "":
                    resolved_wh_id = int(raw_wh_id)
                    resolved_wh_name = _warehouse_name_from_loaded(
                        wh_by_id, resolved_wh_id, raw_wh_name
                    )
                else:
                    resolved_wh_id, resolved_wh_name = await _resolve_warehouse_identity(
                        tenant_id,
                        warehouse_id=raw_wh_id,
                        warehouse_name=raw_wh_name,
                    )
                loc_id, loc_code = await _resolve_line_location_pair(
                    tenant_id,
                    warehouse_id=resolved_wh_id,
                    location_id=item_data.location_id,
                    location_code=item_data.location_code,
                    material_label=material_label,
                    direction_label="出库",
                )
                _validate_location_if_required(
                    location_required=location_required,
                    location_id=loc_id,
                    location_code=loc_code,
                    scene="生产领料",
                    material_label=material_label,
                )

                req_qty = Decimal(str(item_data.required_quantity))
                batch_number = str(item_data.batch_number or "").strip() or None
                serial_raw = getattr(item_data, "serial_numbers", None)
                serial_numbers = _parse_serial_numbers(serial_raw)
                serial_numbers_json = json.dumps(serial_numbers) if serial_numbers else None

                line_rows.append(
                    ProductionPickingItem(
                        tenant_id=tenant_id,
                        picking_id=picking.id,
                        work_order_id=work_order_id,
                        work_order_code=work_order_code or None,
                        material_id=item_data.material_id,
                        material_code=str(item_data.material_code or material.main_code or ""),
                        material_name=str(item_data.material_name or material.name or ""),
                        material_spec=item_data.material_spec or getattr(material, "specification", None),
                        material_unit=await _canonical_material_unit(
                            tenant_id,
                            unit=item_data.material_unit,
                            material=material,
                            unit_lookup=unit_lookup,
                        ),
                        **_document_line_dual_quantity_write_kwargs(item_data),
                        required_quantity=req_qty,
                        picked_quantity=Decimal("0"),
                        remaining_quantity=req_qty,
                        warehouse_id=resolved_wh_id,
                        warehouse_name=resolved_wh_name,
                        location_id=loc_id,
                        location_code=loc_code,
                        batch_number=batch_number,
                        serial_numbers=serial_numbers_json,
                        status="待领料",
                    )
                )
            if line_rows:
                await ProductionPickingItem.bulk_create(line_rows)

        detail = await self._start_production_picking_approval_after_create(
            tenant_id, int(created_picking_id), created_by
        )
        return ProductionPickingResponse.model_validate(detail.model_dump())

    async def get_production_picking_by_id(self, tenant_id: int, picking_id: int) -> ProductionPickingWithItemsResponse:
        """根据ID获取生产领料单（含明细）"""
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_outbound_hub_detail_capabilities,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_production_picking_lifecycle

        picking = await ProductionPicking.get_or_none(tenant_id=tenant_id, id=picking_id)
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        items = await ProductionPickingItem.filter(tenant_id=tenant_id, picking_id=picking_id).all()
        resp = ProductionPickingWithItemsResponse.model_validate(picking)
        resp.lifecycle = get_production_picking_lifecycle(picking)
        resp.items = [_build_production_picking_item_response(i) for i in items]
        req_total = float(sum(float(getattr(i, "required_quantity", 0) or 0) for i in items))
        picked_total = float(sum(float(getattr(i, "picked_quantity", 0) or 0) for i in items))
        resp.total_items = len(items)
        resp.required_quantity_total = req_total
        resp.picked_quantity_total = picked_total
        # 与列表口径一致：总数量取应领合计
        resp.total_quantity = req_total
        units = {
            str(getattr(i, "material_unit", None) or "").strip()
            for i in items
            if str(getattr(i, "material_unit", None) or "").strip()
        }
        resp.quantity_unit = next(iter(units)) if len(units) == 1 else None
        wh_id, wh_name = _aggregate_warehouse_from_picking_item_rows(
            [
                {
                    "warehouse_id": getattr(i, "warehouse_id", None),
                    "warehouse_name": getattr(i, "warehouse_name", None),
                }
                for i in items
            ]
        )
        resp.warehouse_id = wh_id
        resp.warehouse_name = wh_name
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_record

        audit_required = await audit_enabled_for(tenant_id, "production_picking")
        resp = enrich_outbound_hub_detail_capabilities(
            picking,
            resp,
            "production_picking",
            audit_required=audit_required,
        )
        return await enrich_record(
            tenant_id, "production_picking", resp, audit_enabled=audit_required
        )

    async def list_production_pickings(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters):
        """获取生产领料单列表"""
        from tortoise.expressions import Q

        from apps.kuaizhizao.services.equipment_list_core import pick_search_keyword
        from apps.kuaizhizao.services.warehouse_list_core import (
            PRODUCTION_PICKING_KEYWORD_FIELDS,
            PRODUCTION_PICKING_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )
        from apps.kuaizhizao.utils.list_item_material_keyword import (
            header_ids_matching_item_material,
        )

        query = ProductionPicking.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        # 应用过滤条件
        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('work_order_id'):
            wo_filter_id = int(filters["work_order_id"])
            item_picking_ids = await ProductionPickingItem.filter(
                tenant_id=tenant_id,
                work_order_id=wo_filter_id,
                deleted_at__isnull=True,
            ).values_list("picking_id", flat=True)
            related_pids = list({int(x) for x in item_picking_ids if x})
            query = query.filter(
                Q(work_order_id=wo_filter_id) | Q(id__in=related_pids)
            )
        if filters.get("warehouse_id"):
            wh_picking_ids = await ProductionPickingItem.filter(
                tenant_id=tenant_id,
                warehouse_id=filters["warehouse_id"],
            ).values_list("picking_id", flat=True)
            query = query.filter(id__in=list({int(x) for x in wh_picking_ids}))
        warehouse_name = (filters.get("warehouse_name") or "").strip()
        if warehouse_name:
            wh_picking_ids = await ProductionPickingItem.filter(
                tenant_id=tenant_id,
                warehouse_name__icontains=warehouse_name,
            ).values_list("picking_id", flat=True)
            query = query.filter(id__in=list({int(x) for x in wh_picking_ids}))

        # 模糊搜索含明细物料（编码/名称/规格），与销退列表同契约；表头字段仍走 keyword_fields
        kw = pick_search_keyword(filters.get("keyword"), filters.get("search"))
        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=None,
            search=None,
            order_by=filters.get("order_by"),
            allowed_fields=PRODUCTION_PICKING_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=PRODUCTION_PICKING_KEYWORD_FIELDS,
            doc_date_field="picking_time",
            doc_start_date=filters.get("picking_start_date"),
            doc_end_date=filters.get("picking_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        if kw:
            material_picking_ids = await header_ids_matching_item_material(
                tenant_id,
                ProductionPickingItem,
                "picking_id",
                kw,
            )
            header_cond = Q()
            for field in PRODUCTION_PICKING_KEYWORD_FIELDS:
                header_cond |= Q(**{f"{field}__icontains": kw})
            query = query.filter(header_cond | Q(id__in=material_picking_ids))
        total = await query.count()
        pickings = await query.offset(skip).limit(limit).order_by(order_clause)
        from tortoise.functions import Count, Sum
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_outbound_hub_list_capabilities,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_production_picking_lifecycle

        picking_ids = [int(p.id) for p in pickings]
        qty_by_id: Dict[int, Dict[str, float]] = {}
        warehouse_by_id: Dict[int, Dict[str, Any]] = {}
        if picking_ids:
            agg_rows = await (
                ProductionPickingItem.filter(tenant_id=tenant_id, picking_id__in=picking_ids)
                .group_by("picking_id")
                .annotate(
                    c=Count("id"),
                    req=Sum("required_quantity"),
                    picked=Sum("picked_quantity"),
                )
                .values("picking_id", "c", "req", "picked")
            )
            for row in agg_rows:
                pid = int(row["picking_id"])
                req_total = float(row.get("req") or 0)
                picked_total = float(row.get("picked") or 0)
                qty_by_id[pid] = {
                    "total_items": int(row.get("c") or 0),
                    "required_quantity_total": req_total,
                    "picked_quantity_total": picked_total,
                    # 列表总数量取应领合计；加载创建时 issue_quantity 写入 required_quantity
                    "total_quantity": req_total,
                }
            wh_rows = await ProductionPickingItem.filter(
                tenant_id=tenant_id,
                picking_id__in=picking_ids,
            ).values("picking_id", "warehouse_id", "warehouse_name")
            wh_grouped: Dict[int, List[Dict[str, Any]]] = {}
            for wh_row in wh_rows:
                pid = int(wh_row["picking_id"])
                wh_grouped.setdefault(pid, []).append(wh_row)
            for pid, rows_for_pid in wh_grouped.items():
                wh_id, wh_name = _aggregate_warehouse_from_picking_item_rows(rows_for_pid)
                warehouse_by_id[pid] = {
                    "warehouse_id": wh_id,
                    "warehouse_name": wh_name,
                }

        list_rows: List[ProductionPickingListResponse] = []
        for picking in pickings:
            resp = ProductionPickingListResponse.model_validate(picking)
            # 列表与详情共用生命周期计算，避免出库 Hub 列表显示「生命周期缺失」
            resp.lifecycle = get_production_picking_lifecycle(picking, milestones=[])
            list_rows.append(resp)
        picking_audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_picking"
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, ProductionPickingItem, "picking_id", picking_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, ProductionPickingItem, "picking_id", picking_ids
        )
        rows = enrich_outbound_hub_list_capabilities(
            pickings,
            list_rows,
            "production_picking",
            item_counts={pid: v["total_items"] for pid, v in qty_by_id.items()},
            item_previews=item_previews,
            quantity_units=quantity_units,
            audit_required=picking_audit_required,
        )
        enriched_qty: List[ProductionPickingListResponse] = []
        for picking, row in zip(pickings, rows):
            pid = int(picking.id)
            stats = qty_by_id.get(pid, {
                "total_items": 0,
                "required_quantity_total": 0.0,
                "picked_quantity_total": 0.0,
                "total_quantity": 0.0,
            })
            wh = warehouse_by_id.get(pid, {"warehouse_id": None, "warehouse_name": None})
            enriched_qty.append(
                row.model_copy(
                    update={
                        **stats,
                        **wh,
                        "quantity_unit": quantity_units.get(pid),
                    }
                )
            )
        rows = enriched_qty

        if rows:
            from apps.kuaizhizao.services.work_order_score_service import WorkOrderScoreService

            score_svc = WorkOrderScoreService()
            try:
                if await score_svc.is_score_enabled(tenant_id):
                    wo_ids = [int(p.work_order_id) for p in rows if p.work_order_id]
                    # 列表只读已落库快照；禁止 batch_ensure / 齐套重算（否则出库 Hub 易超时或 500）
                    score_map = await score_svc.batch_get_scores(tenant_id, wo_ids, "picking")
                    enriched: List[ProductionPickingListResponse] = []
                    for row in rows:
                        cached = score_map.get(row.work_order_id) if row.work_order_id else None
                        if cached:
                            enriched.append(
                                row.model_copy(
                                    update={
                                        "picking_score": cached.composite_score,
                                        "picking_rank_band": cached.rank_band,
                                        "picking_score_breakdown": cached.breakdown,
                                    }
                                )
                            )
                        else:
                            enriched.append(row)
                    rows = enriched
            except Exception as e:
                # 列表主路径不得因评分失败整体 500（出库 Hub 会连带整表空白）
                logger.warning(f"生产领料列表评分 enrichment 失败，已跳过: {e}")

        if rows:
            from core.services.approval.audit_record_enricher import (
                audit_enabled_for,
                enrich_items,
                resolve_viewer_id,
            )

            audit_required = await audit_enabled_for(tenant_id, "production_picking")
            rows = await enrich_items(
                tenant_id,
                "production_picking",
                rows,
                audit_enabled=audit_required,
                viewer_id=resolve_viewer_id(filters.get("current_user")),
            )
        return rows, total

    async def update_production_picking(self, tenant_id: int, picking_id: int, picking_data: ProductionPickingUpdate, updated_by: int) -> ProductionPickingResponse:
        """更新生产领料单（确认领料前：备注/领料人/明细应领数量与仓库）"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )
        from infra.services.business_config_service import BusinessConfigService

        async with in_transaction():
            picking = await ProductionPicking.get_or_none(
                tenant_id=tenant_id, id=picking_id, deleted_at__isnull=True
            )
            if not picking:
                raise NotFoundError(f"生产领料单不存在: {picking_id}")

            audit_required = await BusinessConfigService().check_audit_required(
                tenant_id, "production_picking"
            )
            assert_outbound_hub_capability(
                picking,
                "update",
                outbound_type="production_picking",
                audit_required=audit_required,
            )

            user_info = await self.get_user_info(updated_by)
            header_dump = picking_data.model_dump(
                exclude_unset=True, exclude={"items", "updated_by"}
            )
            if header_dump:
                header_dump["updated_by"] = updated_by
                header_dump["updated_by_name"] = user_info.get("name")
                await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
                    **header_dump
                )

            if picking_data.items is not None:
                existing = {
                    int(i.id): i
                    for i in await ProductionPickingItem.filter(
                        tenant_id=tenant_id,
                        picking_id=picking_id,
                        deleted_at__isnull=True,
                    ).all()
                }
                if not picking_data.items:
                    raise ValidationError("领料明细不能为空")
                for line in picking_data.items:
                    item = existing.get(int(line.id))
                    if not item:
                        raise ValidationError(f"领料明细不存在或不属于本单: {line.id}")
                    item_updates: dict = {}
                    if line.required_quantity is not None:
                        qty = Decimal(str(line.required_quantity))
                        if qty <= 0:
                            raise ValidationError(
                                f"物料 {item.material_code} 应领数量须大于 0"
                            )
                        item_updates["required_quantity"] = qty
                        # 未领料前 remaining 与应领同步
                        item_updates["remaining_quantity"] = qty
                    if line.warehouse_id is not None:
                        item_updates["warehouse_id"] = int(line.warehouse_id)
                    if line.warehouse_name is not None:
                        item_updates["warehouse_name"] = str(line.warehouse_name).strip()
                    if line.notes is not None:
                        item_updates["notes"] = line.notes
                    item_updates.update(_document_line_dual_quantity_update_fields(line))

                    cleaned_allocs = _clean_outbound_batch_allocations(line.batch_allocations)
                    target_qty = (
                        Decimal(str(item_updates["required_quantity"]))
                        if "required_quantity" in item_updates
                        else Decimal(str(item.required_quantity or 0))
                    )

                    if len(cleaned_allocs) > 1:
                        if target_qty <= 0:
                            raise ValidationError(
                                f"物料 {item.material_code} 应领数量须大于 0"
                            )
                        if item_updates:
                            item_updates["updated_by"] = updated_by
                            item_updates["updated_by_name"] = user_info.get("name")
                        await self._split_production_picking_item_for_batch_allocations(
                            tenant_id=tenant_id,
                            picking_id=picking_id,
                            item=item,
                            cleaned_allocs=cleaned_allocs,
                            target_qty=target_qty,
                            item_update=item_updates,
                        )
                        continue

                    if cleaned_allocs:
                        item_updates["batch_number"] = cleaned_allocs[0][0]
                    elif line.batch_number is not None:
                        item_updates["batch_number"] = (
                            str(line.batch_number).strip() or None
                        )

                    if item_updates:
                        item_updates["updated_by"] = updated_by
                        item_updates["updated_by_name"] = user_info.get("name")
                        await ProductionPickingItem.filter(
                            tenant_id=tenant_id, id=item.id
                        ).update(**item_updates)

            return await self.get_production_picking_by_id(tenant_id, picking_id)

    async def get_material_prep_reminders(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 50
    ) -> MaterialPrepReminderResponse:
        """
        获取物料备料提醒列表

        逻辑：
        1. 筛选状态为“已下达”或“已发布”，且实际未开始（actual_start_date 为空）的工单
        2. 排除已完全领料的工单
        3. 对每个工单执行齐套性分析
        4. 返回分析结果中物料相对充裕且需要备料的项
        """
        from apps.kuaizhizao.services.work_order_service import WorkOrderService
        from apps.kuaizhizao.services.work_order_score_service import WorkOrderScoreService

        wo_svc = WorkOrderService()
        score_svc = WorkOrderScoreService()

        # 1. 基础工单筛选：SQL 排序+分页后，只对当前页做齐套/评分
        released_statuses = ["released", "dispatched", "confirmed", "已下达", "已确认"]

        query = WorkOrder.filter(
            tenant_id=tenant_id,
            status__in=released_statuses,
            actual_start_date__isnull=True,
            deleted_at__isnull=True,
        )

        total_count = await query.count()
        if total_count == 0:
            return MaterialPrepReminderResponse(items=[], total_count=0)

        page_orders = (
            await query.order_by("planned_start_date", "id")
            .offset(skip)
            .limit(limit)
        )
        if not page_orders:
            return MaterialPrepReminderResponse(items=[], total_count=total_count)

        page_ids = [wo.id for wo in page_orders]
        score_map = await score_svc.batch_get_or_compute(
            tenant_id,
            page_ids,
            "picking",
            refresh_if_stale=True,
            include_kitting=False,
        )
        cached_scores = await score_svc.batch_get_scores(tenant_id, page_ids, "picking")

        reminders = []
        for wo in page_orders:
            kitting = await wo_svc.get_work_order_kitting_analysis(tenant_id, wo.id)
            cached = cached_scores.get(wo.id)
            picking_score = cached.composite_score if cached else score_map.get(wo.id)
            if kitting.kitting_rate > 0 and kitting.status != "fully_picked":
                reminders.append(MaterialPrepReminderItem(
                    work_order_id=wo.id,
                    work_order_code=wo.code,
                    product_name=wo.product_name,
                    quantity=float(wo.quantity),
                    planned_start_date=wo.planned_start_date,
                    priority=wo.priority or "normal",
                    kitting_rate=float(kitting.kitting_rate),
                    kitting_status=kitting.status,
                    composite_score=picking_score,
                    score_breakdown=cached.breakdown if cached else None,
                ))

        return MaterialPrepReminderResponse(
            items=reminders,
            total_count=total_count
        )

    async def delete_production_picking(self, tenant_id: int, picking_id: int) -> bool:
        """删除生产领料单（未审核/草稿/已取消可删；审核通过后须先撤销审核）。"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_production_picking_kingdee_after_delete,
        )
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_delete,
        )

        await sync_production_picking_kingdee_after_delete(
            tenant_id, picking_id, acting_user_id=0
        )
        picking = await ProductionPicking.get_or_none(tenant_id=tenant_id, id=picking_id)
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")

        await assert_outbound_hub_delete(tenant_id, picking, "production_picking")

        await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
            is_active=False,
            deleted_at=resolve_business_datetime()
        )
        return True

    async def submit_production_picking(
        self,
        tenant_id: int,
        picking_id: int,
        submitted_by: int,
    ) -> ProductionPickingResponse:
        picking = await ProductionPicking.get_or_none(
            id=picking_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        status = str(picking.status or "").strip()

        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_picking"
        )
        if not audit_required:
            submitter_name = await self.get_user_name(submitted_by)
            await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
                status="待领料",
                review_status="已通过",
                reviewer_id=submitted_by,
                reviewer_name=submitter_name,
                review_time=resolve_business_datetime(),
                updated_by=submitted_by,
            )
            return await self.get_production_picking_by_id(tenant_id, picking_id)

        # 已是待审核：有进行中/已结束实例则幂等返回；无实例则补启（修复旧拉单未启流）
        if status == "待审核":
            from core.services.approval.audit_flow_guard import get_approval_gate_status

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="production_picking",
                entity_id=picking_id,
            )
            if gate.get("has_pending_flow") or gate.get("flow_completed_approved"):
                if gate.get("flow_completed_approved"):
                    return await self.approve_production_picking(
                        tenant_id=tenant_id,
                        picking_id=picking_id,
                        approver_id=submitted_by,
                        is_auto_approve=True,
                    )
                return await self.get_production_picking_by_id(tenant_id, picking_id)
            return await self._start_production_picking_approval_after_create(
                tenant_id, picking_id, submitted_by
            )

        if status not in ("草稿", "待领料", "draft"):
            raise BusinessLogicError(f"当前状态不可提交审核: {status or '-'}")

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="production_picking",
            entity_type="production_picking",
            entity_id=picking.id,
            entity_uuid=str(picking.uuid),
            title=f"生产领料审批: {picking.picking_code}",
            content=f"工单: {picking.work_order_code}",
        )
        if not instance:
            raise BusinessLogicError(
                "生产领料审核已开启但未找到可用的审批流程，请在配置中心检查 production_picking 审批流程是否已激活"
            )
        await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
            status="待审核",
            review_status="待审核",
            updated_by=submitted_by,
        )
        # 空审批人 auto_pass 等可能在提交瞬间已结束流程；须先落待审再补齐业务写回
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(instance):
            return await self.approve_production_picking(
                tenant_id=tenant_id,
                picking_id=picking_id,
                approver_id=submitted_by,
                is_auto_approve=True,
            )
        return await self.get_production_picking_by_id(tenant_id, picking_id)

    async def approve_production_picking(
        self,
        tenant_id: int,
        picking_id: int,
        approver_id: int,
        *,
        is_auto_approve: bool = False,
    ) -> ProductionPickingResponse:
        from core.services.approval.uni_audit_service import UniAuditService

        picking = await ProductionPicking.get_or_none(
            id=picking_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        status = str(picking.status or "").strip()
        if status != "待审核":
            raise BusinessLogicError(f"只能审核待审核状态的生产领料单，当前: {status or '-'}")

        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_picking"
        )
        approval_gate: dict = {}
        sync_after_flow = False
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
                should_sync_doc_after_flow_completed,
            )

            approval_gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="production_picking",
                entity_id=picking_id,
            )
            assert_manual_approval_action_allowed(
                approval_gate,
                doc_label="生产领料单",
                verb="审核",
                is_auto_approve=is_auto_approve,
            )
            sync_after_flow = should_sync_doc_after_flow_completed(approval_gate, approve=True)

        async def _do_approve() -> ProductionPickingResponse:
            approver_name = await self.get_user_name(approver_id)
            await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
                status="待领料",
                review_status="已通过",
                reviewer_id=approver_id,
                reviewer_name=approver_name,
                review_time=resolve_business_datetime(),
                updated_by=approver_id,
            )
            return await self.get_production_picking_by_id(tenant_id, picking_id)

        if is_auto_approve or sync_after_flow:
            return await _do_approve()

        result = await UniAuditService.approve_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="production_picking",
            entity_id=picking_id,
            approver_id=approver_id,
            flow_approve=_do_approve,
        )
        return result if result is not None else await self.get_production_picking_by_id(tenant_id, picking_id)

    async def reject_production_picking(
        self,
        tenant_id: int,
        picking_id: int,
        approver_id: int,
        *,
        rejection_reason: Optional[str] = None,
        is_auto_approve: bool = False,
    ) -> ProductionPickingResponse:
        from core.services.approval.uni_audit_service import UniAuditService

        picking = await ProductionPicking.get_or_none(
            id=picking_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        status = str(picking.status or "").strip()
        if status != "待审核":
            raise BusinessLogicError(f"只能驳回待审核状态的生产领料单，当前: {status or '-'}")

        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_picking"
        )
        approval_gate: dict = {}
        sync_after_flow = False
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
                should_sync_doc_after_flow_completed,
            )

            approval_gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="production_picking",
                entity_id=picking_id,
            )
            assert_manual_approval_action_allowed(
                approval_gate,
                doc_label="生产领料单",
                verb="驳回",
                is_auto_approve=is_auto_approve,
            )
            sync_after_flow = should_sync_doc_after_flow_completed(approval_gate, approve=False)

        async def _do_reject(_reason: Optional[str] = None) -> ProductionPickingResponse:
            await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
                status="草稿",
                review_status="已驳回",
                review_remarks=_reason or rejection_reason,
                updated_by=approver_id,
            )
            return await self.get_production_picking_by_id(tenant_id, picking_id)

        if is_auto_approve or sync_after_flow:
            return await _do_reject(rejection_reason)

        result = await UniAuditService.reject_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="production_picking",
            entity_id=picking_id,
            approver_id=approver_id,
            reason=rejection_reason,
            flow_reject=_do_reject,
        )
        return result if result is not None else await self.get_production_picking_by_id(tenant_id, picking_id)

    async def withdraw_production_picking_submit(
        self,
        tenant_id: int,
        picking_id: int,
        operator_id: int,
    ) -> ProductionPickingResponse:
        picking = await ProductionPicking.get_or_none(
            id=picking_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        status = str(picking.status or "").strip()
        if status != "待审核":
            raise BusinessLogicError(f"只能撤回待审核状态的生产领料单，当前: {status or '-'}")
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="production_picking",
            entity_id=picking_id,
            operator_id=operator_id,
        )
        await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
            status="草稿",
            review_status="待审核",
            updated_by=operator_id,
        )
        return await self.get_production_picking_by_id(tenant_id, picking_id)

    async def revoke_production_picking_approval(
        self,
        tenant_id: int,
        picking_id: int,
        operator_id: int,
    ) -> ProductionPickingResponse:
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        picking = await ProductionPicking.get_or_none(
            id=picking_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not picking:
            raise NotFoundError(f"生产领料单不存在: {picking_id}")
        status = str(picking.status or "").strip()
        if status != "待领料":
            raise BusinessLogicError(f"当前状态不可撤销审核: {status or '-'}")
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "production_picking"
        )
        _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)

        async def _do_revoke() -> ProductionPickingResponse:
            await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
                status="草稿",
                review_status="",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                updated_by=operator_id,
            )
            return await self.get_production_picking_by_id(tenant_id, picking_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="production_picking",
            entity_id=picking_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def _split_production_picking_item_for_batch_allocations(
        self,
        tenant_id: int,
        picking_id: int,
        item: ProductionPickingItem,
        cleaned_allocs: List[Tuple[str, Decimal]],
        target_qty: Decimal,
        item_update: Dict[str, Any],
    ) -> None:
        """生产领料多批分摊：更新首行并按批克隆追加明细。"""
        qty_eps = Decimal("0.0001")
        alloc_sum = sum((q for _, q in cleaned_allocs), Decimal(0))
        if abs(alloc_sum - target_qty) > qty_eps:
            raise ValidationError(
                f"物料 {item.material_code} 多批分摊合计({alloc_sum})须等于本行发料量({target_qty})"
            )
        first_batch, first_qty = cleaned_allocs[0]
        item_update["batch_number"] = first_batch
        item_update["required_quantity"] = first_qty
        item_update["picked_quantity"] = first_qty
        item_update["remaining_quantity"] = Decimal(0)
        await ProductionPickingItem.filter(
            tenant_id=tenant_id, id=item.id, picking_id=picking_id
        ).update(**item_update)
        item = await ProductionPickingItem.get(tenant_id=tenant_id, id=item.id)
        for batch_no, qty in cleaned_allocs[1:]:
            await ProductionPickingItem.create(
                tenant_id=tenant_id,
                picking_id=picking_id,
                work_order_id=getattr(item, "work_order_id", None),
                work_order_code=getattr(item, "work_order_code", None),
                material_id=item.material_id,
                material_code=item.material_code,
                material_name=item.material_name,
                material_spec=item.material_spec,
                material_unit=item.material_unit,
                **_document_line_dual_quantity_write_kwargs(item),
                required_quantity=qty,
                picked_quantity=qty,
                remaining_quantity=Decimal(0),
                warehouse_id=item.warehouse_id,
                warehouse_name=item.warehouse_name,
                location_id=item.location_id,
                location_code=item.location_code,
                status=item.status or "待领料",
                batch_number=batch_no,
                expiry_date=item.expiry_date,
                serial_numbers=None,
                notes=item.notes,
            )

    async def _apply_production_picking_confirm_item_updates(
        self,
        tenant_id: int,
        picking_id: int,
        items: List[OutboundConfirmationItem],
    ) -> None:
        """确认领料前写入库位/批号；多批分摊时按批拆明细（一批一扣）。"""
        for item_data in items:
            item = await ProductionPickingItem.get_or_none(
                tenant_id=tenant_id, id=item_data.item_id, picking_id=picking_id
            )
            if not item:
                raise NotFoundError(f"领料明细不存在: {item_data.item_id}")

            item_update: Dict[str, Any] = {}
            if item_data.warehouse_id:
                item_update["warehouse_id"] = item_data.warehouse_id
                item_update["warehouse_name"] = await _resolve_warehouse_name_by_id(
                    tenant_id,
                    item_data.warehouse_id,
                    item_data.warehouse_name,
                )
            if item_data.location_id:
                item_update["location_id"] = item_data.location_id
                item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
            if item_data.serial_numbers is not None:
                item_update["serial_numbers"] = json.dumps(item_data.serial_numbers)

            cleaned_allocs = _clean_outbound_batch_allocations(item_data.batch_allocations)

            if len(cleaned_allocs) > 1 and item_data.serial_numbers:
                serials = _parse_serial_numbers(item_data.serial_numbers)
                if serials:
                    raise BusinessLogicError(
                        f"物料 {item.material_code} 启用序列号管理时，确认领料暂不支持同一次拆多批"
                    )

            if len(cleaned_allocs) > 1:
                target_qty = (
                    item.picked_quantity
                    if item.picked_quantity and item.picked_quantity > 0
                    else (item.required_quantity or Decimal(0))
                )
                await self._split_production_picking_item_for_batch_allocations(
                    tenant_id=tenant_id,
                    picking_id=picking_id,
                    item=item,
                    cleaned_allocs=cleaned_allocs,
                    target_qty=target_qty,
                    item_update=item_update,
                )
                continue

            if cleaned_allocs:
                item_update["batch_number"] = cleaned_allocs[0][0]
            elif item_data.batch_number:
                item_update["batch_number"] = str(item_data.batch_number).strip() or None

            if item_update:
                await ProductionPickingItem.filter(
                    tenant_id=tenant_id, id=item_data.item_id, picking_id=picking_id
                ).update(**item_update)

    @serialize_stock_document("production_picking", "picking_id")
    async def confirm_picking(
        self,
        tenant_id: int,
        picking_id: int,
        confirmed_by: int,
        confirmation_data: Optional[OutboundConfirmationRequest] = None,
    ) -> ProductionPickingResponse:
        """确认领料"""
        async with in_transaction():
            await self._assert_can_confirm_picking(tenant_id=tenant_id, user_id=confirmed_by)
            picking = await self.get_production_picking_by_id(tenant_id, picking_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(picking, "confirm", outbound_type="production_picking")

            if picking.status != '待领料':
                raise BusinessLogicError("只有待领料状态的生产领料单才能确认领料")

            if confirmation_data:
                update_dict = {}
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                if update_dict:
                    await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(**update_dict)

                if confirmation_data.items:
                    await self._apply_production_picking_confirm_item_updates(
                        tenant_id=tenant_id,
                        picking_id=picking_id,
                        items=confirmation_data.items,
                    )

            from apps.kuaizhizao.utils.inbound_confirm_helper import (
                resolve_production_picking_confirm_picker,
            )

            picker_id, picker_name = await resolve_production_picking_confirm_picker(
                confirmed_by=confirmed_by,
                confirmation_data=confirmation_data,
                get_user_name=self.get_user_name,
                existing_picker_id=getattr(picking, "picker_id", None),
                existing_picker_name=getattr(picking, "picker_name", None),
            )
            picking_time = coerce_business_datetime_to_utc(
                confirmation_data.delivery_time
                if confirmation_data and confirmation_data.delivery_time
                else getattr(picking, "picking_time", None)
            )

            # 更新库存（正式发料扣减）及其前置的【防超发拦截】；成功后再回写表头/明细
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService
                from apps.kuaizhizao.utils.picking_posting import (
                    exceeds_work_order_pick_limit,
                    filter_gi_picking_ids,
                    format_pick_limit_qty,
                    is_staging_transfer_picking_notes,
                    load_work_order_material_call_extra_map,
                    resolve_work_order_pick_cap,
                    resolve_work_order_pick_limit,
                    skip_work_order_pick_limit_for_non_bom_extra,
                )
                from infra.services.business_config_service import BusinessConfigService

                allow_non_bom_production_issue = await BusinessConfigService().get_allow_non_bom_production_issue(
                    tenant_id
                )
                from apps.kuaizhizao.utils.over_qty_tolerance import OverQtyToleranceResolver
                from apps.kuaizhizao.utils.mrp_quantity import mrp_qty

                tolerance_resolver = OverQtyToleranceResolver(tenant_id)
                from apps.master_data.models.material import Material

                picking_items = await ProductionPickingItem.filter(
                    tenant_id=tenant_id, picking_id=picking_id
                ).all()
                picking = await ProductionPicking.get(tenant_id=tenant_id, id=picking_id)
                if is_staging_transfer_picking_notes(getattr(picking, "notes", None)):
                    raise BusinessLogicError(
                        "该领料单为历史备料转移单据（主仓→线边），不可再按正式发料确认；"
                        "请使用线边备料单/补料完成备料，或新建生产领料单发料"
                    )

                # 本期实发数量：优先已填 picked_quantity，否则按需求数量
                issue_qty_by_item_id = {}
                for item in picking_items:
                    qty = item.picked_quantity if item.picked_quantity and item.picked_quantity > 0 else (
                        item.required_quantity or Decimal(0)
                    )
                    issue_qty_by_item_id[item.id] = qty

                # 防超发：按明细来源工单分别校验（批量合并单多工单）
                wo_ids_for_limit = _picking_related_work_order_ids(picking, picking_items)
                if wo_ids_for_limit:
                    from apps.kuaizhizao.models.work_order import WorkOrder
                    from apps.kuaizhizao.utils.bom_helper import calculate_material_requirements_from_bom

                    for wo_id in wo_ids_for_limit:
                        wo = await WorkOrder.get_or_none(tenant_id=tenant_id, id=wo_id)
                        if not wo:
                            continue
                        items_for_wo = [
                            it
                            for it in picking_items
                            if _item_source_work_order_id(it, picking) == wo_id
                        ]
                        if not items_for_wo:
                            continue
                        try:
                            reqs = await calculate_material_requirements_from_bom(
                                tenant_id=tenant_id,
                                material_id=wo.product_id,
                                required_quantity=float(wo.quantity),
                                only_approved=True,
                            )
                            limit_map = {
                                r.component_id: mrp_qty(r.gross_requirement) for r in reqs
                            }

                            past_header = await ProductionPicking.filter(
                                tenant_id=tenant_id,
                                work_order_id=wo_id,
                                deleted_at__isnull=True,
                                status="已领料",
                            ).all()
                            item_pid_rows = await ProductionPickingItem.filter(
                                tenant_id=tenant_id,
                                work_order_id=wo_id,
                                deleted_at__isnull=True,
                            ).values_list("picking_id", flat=True)
                            extra_pids = list({int(x) for x in item_pid_rows if x})
                            past_by_item = (
                                await ProductionPicking.filter(
                                    tenant_id=tenant_id,
                                    id__in=extra_pids,
                                    deleted_at__isnull=True,
                                    status="已领料",
                                ).all()
                                if extra_pids
                                else []
                            )
                            past_by_id = {int(p.id): p for p in past_header}
                            for p in past_by_item:
                                past_by_id[int(p.id)] = p
                            past_pickings = list(past_by_id.values())
                            wo_pid_list = [
                                pid for pid in filter_gi_picking_ids(past_pickings) if pid != picking_id
                            ]
                            past_map: Dict[int, Decimal] = {}
                            if wo_pid_list:
                                past_rows = await ProductionPickingItem.filter(
                                    tenant_id=tenant_id,
                                    picking_id__in=wo_pid_list,
                                    status__in=["已领料", "已确认", "picked", "confirmed"],
                                ).all()
                                for pit in past_rows:
                                    hdr = past_by_id.get(int(pit.picking_id))
                                    if _item_source_work_order_id(pit, hdr) != wo_id:
                                        continue
                                    mid = int(pit.material_id)
                                    past_map[mid] = past_map.get(mid, Decimal(0)) + mrp_qty(
                                        pit.picked_quantity or 0
                                    )

                            current_map: dict[int, Decimal] = {}
                            for item in items_for_wo:
                                qty = issue_qty_by_item_id.get(item.id) or Decimal(0)
                                current_map[item.material_id] = (
                                    current_map.get(item.material_id, Decimal(0)) + mrp_qty(qty)
                                )

                            mat_ids_for_tol = list(current_map.keys())
                            await tolerance_resolver.preload_materials(mat_ids_for_tol)
                            call_extra_map = await load_work_order_material_call_extra_map(
                                tenant_id,
                                wo_id,
                                mat_ids_for_tol,
                            )
                            for mat_id, current_qty in current_map.items():
                                past_qty = past_map.get(mat_id, Decimal(0))
                                total_attempt = past_qty + current_qty
                                # 不在 BOM 中的物料：配方上限为 0，仅补料申请额度可放行
                                allowed_bom = limit_map.get(mat_id, Decimal(0))
                                over_issue_ratio = await tolerance_resolver.resolve_over_issue_ratio(
                                    mat_id
                                )
                                call_extra = call_extra_map.get(mat_id, Decimal(0))
                                if skip_work_order_pick_limit_for_non_bom_extra(
                                    allowed_bom,
                                    call_extra,
                                    allow_non_bom_production_issue=allow_non_bom_production_issue,
                                ):
                                    continue
                                allowed = resolve_work_order_pick_cap(
                                    allowed_bom,
                                    over_issue_ratio,
                                    call_extra,
                                )
                                if exceeds_work_order_pick_limit(total_attempt, allowed):
                                    cap_text = format_pick_limit_qty(allowed)
                                    bom_text = format_pick_limit_qty(allowed_bom)
                                    bom_cap = resolve_work_order_pick_limit(
                                        allowed_bom, over_issue_ratio
                                    )
                                    if call_extra > 0 and over_issue_ratio > 0:
                                        pct = int(over_issue_ratio * 100)
                                        detail = (
                                            f"含超发比例与补料申请后的上限({cap_text}，"
                                            f"BOM配方 {bom_text} + {pct}% + 补料 {format_pick_limit_qty(call_extra)})"
                                        )
                                    elif call_extra > 0:
                                        detail = (
                                            f"含补料申请后的上限({cap_text}，"
                                            f"BOM配方 {format_pick_limit_qty(bom_cap)}"
                                            f" + 补料 {format_pick_limit_qty(call_extra)})"
                                        )
                                    elif over_issue_ratio > 0:
                                        pct = int(over_issue_ratio * 100)
                                        detail = (
                                            f"含超发比例后的上限({cap_text}，BOM配方 {bom_text} + {pct}%)"
                                        )
                                    else:
                                        detail = f"当前工单配方上限额度({cap_text})"
                                    raise BusinessLogicError(
                                        f"防超发拦截生效：工单 {wo.code} 物料[ID:{mat_id}]试图总领用量({format_pick_limit_qty(total_attempt)}) "
                                        f"超出了{detail}，禁止强行出库！"
                                    )
                        except BusinessLogicError:
                            raise
                        except Exception as calc_e:
                            logger.exception(
                                "防超发校验失败（工单 %s）：%s", wo_id, calc_e
                            )
                            raise BusinessLogicError(
                                f"防超发校验失败（工单 {wo.code if wo else wo_id}）："
                                f"无法按 BOM 计算可领上限，禁止确认出库。详情：{calc_e}"
                            ) from calc_e

                picking = await ProductionPicking.get(tenant_id=tenant_id, id=picking_id)
                biz_config = await BusinessConfigService().get_business_config(tenant_id)
                enforce_fifo = (
                    biz_config.get("parameters", {})
                    .get("warehouse", {})
                    .get("fifo", False)
                )
                material_ids = list({it.material_id for it in picking_items if getattr(it, "material_id", None)})
                materials = await Material.filter(
                    tenant_id=tenant_id,
                    id__in=material_ids,
                    deleted_at__isnull=True,
                ).all() if material_ids else []
                material_by_id = {m.id: m for m in materials}
                for item in picking_items:
                    qty = issue_qty_by_item_id.get(item.id) or Decimal(0)
                    if qty <= 0:
                        continue
                    mat = material_by_id.get(item.material_id)
                    if mat:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=mat,
                            batch_number=getattr(item, "batch_number", None),
                            serial_numbers=_parse_serial_numbers(getattr(item, "serial_numbers", None)),
                            quantity=qty,
                            scene="生产领料确认",
                        )
                for item in picking_items:
                    qty = issue_qty_by_item_id.get(item.id) or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    wh_id = item.warehouse_id if item.warehouse_id else None
                    item_serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        serial_nos=item_serial_nos or None,
                        source_type="production_picking",
                        source_doc_id=picking_id,
                        source_doc_code=picking.picking_code,
                        enforce_fifo=enforce_fifo,
                        work_order_id=_item_source_work_order_id(item, picking) or None,
                        work_order_code=_item_source_work_order_code(item, picking),
                        movement_type="production_issue",
                        from_warehouse_id=wh_id,
                        idempotency_key=f"production_picking:{picking_id}:dec:{item.id}",
                    operator_id=picker_id,
                    operator_name=picker_name,
                )
                    required = item.required_quantity or Decimal(0)
                    remaining = required - qty
                    if remaining < 0:
                        remaining = Decimal(0)
                    await ProductionPickingItem.filter(
                        tenant_id=tenant_id, id=item.id, picking_id=picking_id
                    ).update(
                        picked_quantity=qty,
                        remaining_quantity=remaining,
                        status="已领料",
                        picking_time=picking_time,
                    )

                # 领料人写业务真源；确认操作人只写入 updated_by
                header_update: Dict[str, Any] = {
                    "status": "已领料",
                    "picking_time": picking_time,
                    "picker_id": picker_id,
                    "picker_name": picker_name,
                    "updated_by": confirmed_by,
                }
                await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(**header_update)

                from apps.kuaizhizao.services.material_call_service import MaterialCallService

                await MaterialCallService().sync_linked_calls_from_production_picking(
                    tenant_id=tenant_id,
                    picking_id=picking_id,
                    picking_items=picking_items,
                    issue_qty_by_item_id=issue_qty_by_item_id,
                    reverse=False,
                )
            except Exception as inv_e:
                logger.error("生产领料确认-更新库存失败: %s", inv_e)
                raise

            updated_picking = await self.get_production_picking_by_id(tenant_id, picking_id)
            related_wo_ids = _picking_related_work_order_ids(picking, picking_items)
            for related_wo_id in related_wo_ids:
                try:
                    from apps.kuaizhizao.workflows.functions.work_order_score_workflow import (
                        dispatch_work_order_score_recalc,
                    )
                    await dispatch_work_order_score_recalc(
                        int(related_wo_id),
                        include_kitting=True,
                    )
                except Exception as e:
                    logger.warning(
                        "领料确认后工单 %s 打分重算投递失败: %s",
                        related_wo_id,
                        e,
                    )

        from core.services.integration.document_push_silent import maybe_silent_push_after_audit

        await maybe_silent_push_after_audit(
            tenant_id=tenant_id,
            user_id=confirmed_by,
            entity_type="production_picking",
            entity_id=picking_id,
            action="confirm",
        )
        return updated_picking

    @serialize_stock_document("production_picking", "picking_id")
    async def withdraw_picking_confirmation(
        self,
        tenant_id: int,
        picking_id: int,
        updated_by: int,
    ) -> ProductionPickingResponse:
        """撤回生产领料确认（库存回冲并恢复待领料）。"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_production_picking_kingdee_after_withdraw,
        )

        kingdee_withdraw_warning = await sync_production_picking_kingdee_after_withdraw(
            tenant_id,
            picking_id,
            acting_user_id=updated_by,
        )
        async with in_transaction():
            picking = await self.get_production_picking_by_id(tenant_id, picking_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(picking, "withdraw", outbound_type="production_picking")

            if picking.status != "已领料":
                raise BusinessLogicError("只有已领料状态的生产领料单才能撤回领料")

            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                picking_obj = await ProductionPicking.get(tenant_id=tenant_id, id=picking_id)
                items = await ProductionPickingItem.filter(
                    tenant_id=tenant_id, picking_id=picking_id
                ).all()
                material_ids = list({it.material_id for it in items if getattr(it, "material_id", None)})
                from apps.master_data.models.material import Material

                materials = await Material.filter(
                    tenant_id=tenant_id,
                    id__in=material_ids,
                    deleted_at__isnull=True,
                ).all() if material_ids else []
                material_by_id = {m.id: m for m in materials}
                ledger_production_date = (
                    to_site_date(picking_obj.picking_time) if picking_obj.picking_time else None
                )
                for item in items:
                    qty = item.picked_quantity if item.picked_quantity and item.picked_quantity > 0 else (
                        item.required_quantity or Decimal(0)
                    )
                    if qty <= 0:
                        continue
                    wh_id = item.warehouse_id if item.warehouse_id else None
                    serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    mat = material_by_id.get(item.material_id)
                    if mat:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=mat,
                            batch_number=getattr(item, "batch_number", None),
                            serial_numbers=serial_nos,
                            quantity=qty,
                            scene="生产领料撤回",
                        )
                    await InventoryService.increase_stock(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        quantity=qty,
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        serial_nos=serial_nos or None,
                        source_type="production_picking_withdraw",
                        source_doc_id=picking_id,
                        source_doc_code=picking_obj.picking_code,
                        work_order_id=_item_source_work_order_id(item, picking_obj) or None,
                        work_order_code=_item_source_work_order_code(item, picking_obj),
                        movement_type="production_issue",
                        to_warehouse_id=wh_id,
                        ledger_production_date=ledger_production_date,
                        remark="撤回生产领料",
                        idempotency_key=f"production_picking:{picking_id}:withdraw:{item.id}",
                    operator_id=updated_by,
                    operator_name=None,
                )
                    required = item.required_quantity or Decimal(0)
                    await ProductionPickingItem.filter(
                        tenant_id=tenant_id, id=item.id, picking_id=picking_id
                    ).update(
                        picked_quantity=Decimal(0),
                        remaining_quantity=required,
                        status="待领料",
                        picking_time=None,
                    )

                await ProductionPicking.filter(tenant_id=tenant_id, id=picking_id).update(
                    status="待领料",
                    picking_time=None,
                    updated_by=updated_by,
                )

                withdraw_issue_qty: Dict[int, Decimal] = {}
                for item in items:
                    qty = item.picked_quantity if item.picked_quantity and item.picked_quantity > 0 else (
                        item.required_quantity or Decimal(0)
                    )
                    if qty > 0:
                        withdraw_issue_qty[int(item.id)] = qty

                from apps.kuaizhizao.services.material_call_service import MaterialCallService

                await MaterialCallService().sync_linked_calls_from_production_picking(
                    tenant_id=tenant_id,
                    picking_id=picking_id,
                    picking_items=items,
                    issue_qty_by_item_id=withdraw_issue_qty,
                    reverse=True,
                )
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回生产领料确认-库存回冲失败: %s", e)
                raise BusinessLogicError(f"撤回失败: {str(e)}")

            updated_picking = await self.get_production_picking_by_id(tenant_id, picking_id)
            related_wo_ids = _picking_related_work_order_ids(picking_obj, items)
            for related_wo_id in related_wo_ids:
                try:
                    from apps.kuaizhizao.workflows.functions.work_order_score_workflow import (
                        dispatch_work_order_score_recalc,
                    )
                    await dispatch_work_order_score_recalc(
                        int(related_wo_id),
                        include_kitting=True,
                    )
                except Exception as e:
                    logger.warning(
                        "撤回领料后工单 %s 打分重算投递失败: %s",
                        related_wo_id,
                        e,
                    )
            if kingdee_withdraw_warning:
                updated_picking.external_withdraw_message = kingdee_withdraw_warning
            return updated_picking

    async def quick_pick_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        created_by: int,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None
    ) -> ProductionPickingResponse:
        """
        一键领料：从工单下推，根据BOM自动生成领料需求
        
        Args:
            tenant_id: 租户ID
            work_order_id: 工单ID
            created_by: 创建人ID
            warehouse_id: 仓库ID（可选，如果不提供则使用物料默认仓库）
            warehouse_name: 仓库名称（可选）
            
        Returns:
            ProductionPickingResponse: 创建的生产领料单
            
        Raises:
            NotFoundError: 工单不存在或BOM不存在
            ValidationError: 数据验证失败
        """
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.utils.bom_helper import calculate_material_requirements_from_bom
        from apps.kuaizhizao.services.work_order_service import WorkOrderService
        from decimal import Decimal
        
        async with in_transaction():
            # 1. 获取工单信息
            work_order = await WorkOrder.get_or_none(tenant_id=tenant_id, id=work_order_id)
            if not work_order:
                raise NotFoundError(f"工单不存在: {work_order_id}")

            from apps.kuaizhizao.services.document_action_policy.work_order import (
                assert_work_order_capability,
            )
            from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

            assert_work_order_capability(work_order, "push_production_picking")

            pending_picking = await _find_open_picking_for_work_order(tenant_id, work_order_id)
            if pending_picking:
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(
                        "work_order.push_production_picking.pending_picking",
                        "已存在待领料单，请先处理后再下推",
                    )
                )
            
            # 检查工单状态
            if work_order.status not in ['已下达', '进行中', 'released', 'in_progress']:
                raise BusinessLogicError(f"工单状态为 {work_order.status}，无法创建领料单")
            
            # 2. 从master_data获取产品的BOM并计算物料需求
            # 领料只发一阶物料：自制/委外子件走各自工单或库存，不拆子 BOM
            # （多阶展开会把半成品与其原材料同时列入领料需求，导致双重扣料）
            try:
                material_requirements = await calculate_material_requirements_from_bom(
                    tenant_id=tenant_id,
                    material_id=work_order.product_id,
                    required_quantity=float(work_order.quantity),
                    only_approved=True,
                    for_kitting_analysis=True,
                )
            except NotFoundError as e:
                raise NotFoundError(f"产品 {work_order.product_code} 的BOM不存在或未审核: {e}")
            
            if not material_requirements:
                raise ValidationError("BOM中没有物料明细，无法生成领料单")

            # 领料清单仅含事前领料 (pick)；倒冲由报工从线边扣，不进领料单
            from apps.kuaizhizao.utils.issue_method_resolver import is_pick_list_material

            material_requirements = [
                req
                for req in material_requirements
                if is_pick_list_material(
                    getattr(req, "issue_method", None),
                    getattr(req, "component_type", None),
                )
            ]
            if not material_requirements:
                raise ValidationError("BOM中没有需事前领料的物料明细（倒冲/不发料不进领料单），无法生成领料单")

            if not warehouse_id and not str(warehouse_name or "").strip():
                raise ValidationError("请指定出库仓库后再生成领料单")

            resolved_wh_id, resolved_wh_name = await _resolve_warehouse_identity(
                tenant_id,
                warehouse_id=warehouse_id,
                warehouse_name=warehouse_name,
            )

            # 4. 生成领料单编码
            today = today_site_str()
            picking_code = await self.generate_code(tenant_id, "PRODUCTION_PICKING_CODE", prefix=f"PP{today}")
            user_info = await self.get_user_info(created_by)
            
            # 5. 创建生产领料单
            initial_status, initial_review = await self._resolve_picking_create_status(tenant_id)
            picking = await ProductionPicking.create(
                tenant_id=tenant_id,
                picking_code=picking_code,
                work_order_id=work_order_id,
                work_order_code=work_order.code,
                workshop_id=work_order.workshop_id,
                workshop_name=work_order.workshop_name,
                status=initial_status,
                review_status=initial_review,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )
            
            # 6. 创建领料单明细（须至少一行，禁止空头单据）
            created_item_count = 0
            pick_line_rows: List[ProductionPickingItem] = []
            for req in material_requirements:
                pick_line_rows.append(
                    ProductionPickingItem(
                        tenant_id=tenant_id,
                        picking_id=picking.id,
                        work_order_id=work_order_id,
                        work_order_code=work_order.code,
                        material_id=req.component_id,
                        material_code=req.component_code,
                        material_name=req.component_name,
                        material_unit=req.unit,
                        required_quantity=Decimal(str(req.gross_requirement)),
                        picked_quantity=Decimal("0"),
                        remaining_quantity=Decimal(str(req.gross_requirement)),
                        warehouse_id=resolved_wh_id,
                        warehouse_name=resolved_wh_name or "",
                        status="待领料",
                    )
                )
                created_item_count += 1
            if pick_line_rows:
                await ProductionPickingItem.bulk_create(pick_line_rows)

            if created_item_count <= 0:
                raise ValidationError("未能生成领料明细，请检查 BOM 事前领料物料后重试")

            # 建立工单→生产领料 的 DocumentRelation（支持单据追溯）
            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="work_order",
                        source_id=work_order_id,
                        source_code=work_order.code,
                        source_name=work_order.name,
                        target_type="production_picking",
                        target_id=picking.id,
                        target_code=picking.picking_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="工单一键领料创建生产领料单",
                    ),
                    created_by=created_by,
                )
            except Exception as e:
                logger.warning("建立工单→生产领料 单据关联失败: %s", e)

            created_picking_id = int(picking.id)

        detail = await self._start_production_picking_approval_after_create(
            tenant_id, created_picking_id, created_by
        )
        return ProductionPickingResponse.model_validate(detail.model_dump())

    async def preview_push_work_order_to_production_picking(
        self,
        tenant_id: int,
        work_order_id: int,
    ) -> Dict[str, Any]:
        """工单下推生产领料预览：齐套明细的需求/已领/可领数量，不创建领料单。"""
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.work_order_service import WorkOrderService
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )
        from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")
        assert_work_order_capability(work_order, "push_production_picking")

        pending_picking = await _find_open_picking_for_work_order(tenant_id, work_order_id)

        from apps.kuaizhizao.utils.issue_method_resolver import (
            ISSUE_METHOD_BACKFLUSH,
            ISSUE_METHOD_NONE,
            is_pick_list_material,
            resolve_issue_method,
        )

        kitting = await WorkOrderService().get_work_order_kitting_analysis(tenant_id, work_order_id)
        from apps.master_data.models.material import Material
        from apps.kuaizhizao.utils.over_qty_tolerance import OverQtyToleranceResolver
        from apps.kuaizhizao.utils.picking_posting import resolve_work_order_pick_limit

        material_ids = [
            int(getattr(item, "material_id", 0) or 0)
            for item in kitting.items or []
            if int(getattr(item, "material_id", 0) or 0) > 0
        ]
        unit_by_material: Dict[int, str] = {}
        if material_ids:
            mats = await Material.filter(
                tenant_id=tenant_id,
                id__in=list(set(material_ids)),
                deleted_at__isnull=True,
            ).all()
            unit_by_material = {
                int(m.id): str(getattr(m, "base_unit", "") or "个").strip() or "个"
                for m in mats
            }

        tolerance_resolver = OverQtyToleranceResolver(tenant_id)
        await tolerance_resolver.preload_materials(material_ids)

        preview_items: List[Dict[str, Any]] = []
        for item in kitting.items or []:
            # 可领范围只看发料方式（pick），与齐套率分母 kitting_applicable 解耦
            if not is_pick_list_material(
                getattr(item, "issue_method", None),
                getattr(item, "source_type", None),
            ):
                continue
            required_qty = Decimal(str(getattr(item, "required_quantity", 0) or 0))
            if required_qty <= 0:
                continue
            picked_qty = Decimal(str(getattr(item, "picked_quantity", 0) or 0))
            material_id = int(getattr(item, "material_id", 0) or 0)
            issue_ratio = await tolerance_resolver.resolve_over_issue_ratio(material_id)
            pick_cap = resolve_work_order_pick_limit(required_qty, issue_ratio)
            max_push_qty = pick_cap - picked_qty
            if max_push_qty < 0:
                max_push_qty = Decimal("0")
            issue_pct = await tolerance_resolver.resolve_over_issue_pct(material_id)
            material_unit = str(getattr(item, "material_unit", "") or "").strip()
            if not material_unit and material_id in unit_by_material:
                material_unit = unit_by_material[material_id]
            if not material_unit:
                material_unit = "个"
            preview_items.append(
                {
                    "item_id": material_id,
                    "material_code": str(getattr(item, "material_code", "") or ""),
                    "material_name": str(getattr(item, "material_name", "") or ""),
                    "material_unit": material_unit,
                    "quantity": float(required_qty),
                    "pushed_quantity": float(picked_qty),
                    "max_push_quantity": float(max_push_qty),
                    "base_quantity": float(required_qty),
                    "over_issue_tolerance_pct": float(issue_pct),
                }
            )

        blocking_reason: Optional[str] = None
        if pending_picking:
            blocking_reason = CAPABILITY_REASON_MESSAGES.get(
                "work_order.push_production_picking.pending_picking",
                "已存在待领料单，请先处理后再下推",
            )
        elif not preview_items:
            kitting_rows = list(kitting.items or [])
            if not kitting_rows or getattr(kitting, "status", None) == "no_bom":
                blocking_reason = (
                    "工单产品无可用 BOM（或不存在已审核版本），无法下推生产领料"
                )
            else:
                methods = {
                    resolve_issue_method(
                        getattr(item, "issue_method", None),
                        getattr(item, "source_type", None),
                    )
                    for item in kitting_rows
                }
                if methods and methods <= {ISSUE_METHOD_BACKFLUSH, ISSUE_METHOD_NONE}:
                    blocking_reason = (
                        "BOM 子件均为倒冲或不发料，无需下推生产领料；"
                        "倒冲料在报工时扣减。若需事前领料，请在 BOM 将发料方式改为「领料」并审核生效"
                    )
                else:
                    blocking_reason = "BOM 中无可领料明细，无法下推生产领料"
        elif all(float(row.get("max_push_quantity") or 0) <= 0 for row in preview_items):
            blocking_reason = "工单物料已全部领齐，无需再下推生产领料"

        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        if preview_items:
            summary = f"工单 {work_order.code}：{pushable_count}/{len(preview_items)} 行可领料"
        elif blocking_reason and "倒冲" in (blocking_reason or ""):
            summary = f"工单 {work_order.code}：BOM 仅含倒冲/不发料，无需领料"
        else:
            summary = f"工单 {work_order.code}：无可领料明细"
        return {
            "target_type": "production_picking",
            "summary": summary,
            "items": preview_items,
            "tip": "确认后进入生产领料录入页；本次发料默认按 BOM 待领数量，可领上限含超发容差，可按需调高。",
            "has_blocking_issues": bool(blocking_reason),
            "blocking_reason": blocking_reason,
        }

    async def create_production_picking_from_work_order_pull(
        self,
        tenant_id: int,
        created_by: int,
        *,
        work_order_id: int,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        picker_id: Optional[int] = None,
        picker_name: Optional[str] = None,
        picking_time: Optional[Any] = None,
        notes: Optional[str] = None,
        lines: List[Any],
    ) -> ProductionPickingWithItemsResponse:
        """从工单加载创建生产领料单（单条、按预览可领数量校验）。"""
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.work_order_service import WorkOrderService
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )
        from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES
        from decimal import Decimal

        if not lines:
            raise ValidationError("请至少填写一条领料明细")

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")
        assert_work_order_capability(work_order, "push_production_picking")

        pending_picking = await _find_open_picking_for_work_order(tenant_id, work_order_id)
        if pending_picking:
            raise BusinessLogicError(
                CAPABILITY_REASON_MESSAGES.get(
                    "work_order.push_production_picking.pending_picking",
                    "已存在待领料单，请先处理后再下推",
                )
            )

        from apps.kuaizhizao.utils.issue_method_resolver import is_pick_list_material

        kitting = await WorkOrderService().get_work_order_kitting_analysis(tenant_id, work_order_id)
        from apps.kuaizhizao.utils.over_qty_tolerance import OverQtyToleranceResolver
        from apps.kuaizhizao.utils.picking_posting import resolve_work_order_pick_limit

        from infra.services.business_config_service import BusinessConfigService

        allow_non_bom = await BusinessConfigService().get_allow_non_bom_production_issue(tenant_id)
        non_pick_bom_material_ids: set[int] = set()
        for item in kitting.items or []:
            if not is_pick_list_material(
                getattr(item, "issue_method", None),
                getattr(item, "source_type", None),
            ):
                mid = int(getattr(item, "material_id", 0) or 0)
                if mid > 0:
                    non_pick_bom_material_ids.add(mid)

        tolerance_resolver = OverQtyToleranceResolver(tenant_id)
        max_by_material: Dict[int, Decimal] = {}
        meta_by_material: Dict[int, Dict[str, str]] = {}
        pick_material_ids: List[int] = []
        for item in kitting.items or []:
            if not is_pick_list_material(
                getattr(item, "issue_method", None),
                getattr(item, "source_type", None),
            ):
                continue
            mid = int(getattr(item, "material_id", 0) or 0)
            if mid > 0:
                pick_material_ids.append(mid)
        await tolerance_resolver.preload_materials(pick_material_ids)

        for item in kitting.items or []:
            # 可领范围只看发料方式（pick），与齐套率分母 kitting_applicable 解耦（委外 pick 须可领）
            if not is_pick_list_material(
                getattr(item, "issue_method", None),
                getattr(item, "source_type", None),
            ):
                continue
            material_id = int(getattr(item, "material_id", 0) or 0)
            if material_id <= 0:
                continue
            required_qty = Decimal(str(getattr(item, "required_quantity", 0) or 0))
            picked_qty = Decimal(str(getattr(item, "picked_quantity", 0) or 0))
            issue_ratio = await tolerance_resolver.resolve_over_issue_ratio(material_id)
            pick_cap = resolve_work_order_pick_limit(required_qty, issue_ratio)
            remaining = pick_cap - picked_qty
            if remaining < 0:
                remaining = Decimal("0")
            max_by_material[material_id] = remaining
            meta_by_material[material_id] = {
                "material_code": str(getattr(item, "material_code", "") or ""),
                "material_name": str(getattr(item, "material_name", "") or ""),
                "material_unit": str(getattr(item, "material_unit", "") or "个"),
            }

        async with in_transaction():
            today = today_site_str()
            picking_code = await self.generate_code(tenant_id, "PRODUCTION_PICKING_CODE", prefix=f"PP{today}")
            user_info = await self.get_user_info(created_by)
            initial_status, initial_review = await self._resolve_picking_create_status(tenant_id)
            resolved_picker_id = int(picker_id) if picker_id and int(picker_id) > 0 else None
            resolved_picker_name = str(picker_name or "").strip() or None
            if resolved_picker_id and not resolved_picker_name:
                resolved_picker_name = await self.get_user_name(resolved_picker_id)
            resolved_picking_time = resolve_business_datetime(picking_time)
            picking = await ProductionPicking.create(
                tenant_id=tenant_id,
                picking_code=picking_code,
                work_order_id=work_order_id,
                work_order_code=work_order.code,
                workshop_id=work_order.workshop_id,
                workshop_name=work_order.workshop_name,
                status=initial_status,
                review_status=initial_review,
                picker_id=resolved_picker_id,
                picker_name=resolved_picker_name,
                picking_time=resolved_picking_time,
                notes=notes,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )

            # 同物料可拆多行（多批号各一行）；可领上限按 material_id 累计校验
            issued_by_material: Dict[int, Decimal] = {}
            unit_lookup = await _load_unit_name_lookup(tenant_id)
            pull_material_ids: List[int] = []
            pull_warehouse_ids: List[int] = []
            for line in lines:
                mid = int(getattr(line, "material_id", 0) or (line.get("material_id", 0) if isinstance(line, dict) else 0) or 0)
                if mid > 0:
                    pull_material_ids.append(mid)
                line_wh_id = getattr(line, "warehouse_id", None)
                if line_wh_id is None and isinstance(line, dict):
                    line_wh_id = line.get("warehouse_id")
                if line_wh_id is None or str(line_wh_id).strip() == "":
                    line_wh_id = warehouse_id
                line_wh_name = getattr(line, "warehouse_name", None)
                if line_wh_name is None and isinstance(line, dict):
                    line_wh_name = line.get("warehouse_name")
                preferred_wh_name = str(line_wh_name or warehouse_name or "").strip()
                if line_wh_id is not None and str(line_wh_id).strip() != "" and not preferred_wh_name:
                    try:
                        pull_warehouse_ids.append(int(line_wh_id))
                    except (TypeError, ValueError):
                        pass
            pull_materials = await _load_document_line_materials(
                tenant_id,
                pull_material_ids,
                alive_only=True,
            )
            pull_warehouses = await _load_active_warehouses_by_ids(tenant_id, pull_warehouse_ids)
            pick_line_rows: List[ProductionPickingItem] = []
            for line in lines:
                material_id = int(getattr(line, "material_id", 0) or line.get("material_id", 0))
                issue_qty = Decimal(str(getattr(line, "issue_quantity", 0) or line.get("issue_quantity", 0)))
                if material_id <= 0 or issue_qty <= 0:
                    raise ValidationError("领料明细物料或数量无效")
                max_qty = max_by_material.get(material_id)
                if max_qty is None:
                    code = str(
                        getattr(line, "material_code", "")
                        or (line.get("material_code") if isinstance(line, dict) else "")
                        or material_id
                    )
                    name = str(
                        getattr(line, "material_name", "")
                        or (line.get("material_name") if isinstance(line, dict) else "")
                        or ""
                    )
                    label = f"{code} {name}".strip() if name else str(code)
                    if material_id in non_pick_bom_material_ids:
                        raise BusinessLogicError(
                            f"物料 {label}（ID {material_id}）在 BOM 中为倒冲/不发料，"
                            f"不可通过生产领料单发放"
                        )
                    if not allow_non_bom:
                        raise BusinessLogicError(
                            f"物料 {label}（ID {material_id}）不在工单可领料范围内："
                            f"仅 BOM 中发料方式为「事前领料(pick)」的物料可领；"
                            f"倒冲/不发料不进领料单。请确认该物料来源与发料方式后重试"
                        )
                    mat = pull_materials.get(material_id)
                    if not mat:
                        raise NotFoundError(f"物料不存在: {material_id}")
                    meta_by_material.setdefault(
                        material_id,
                        {
                            "material_code": str(getattr(mat, "main_code", "") or ""),
                            "material_name": str(getattr(mat, "name", "") or ""),
                            "material_unit": await _canonical_material_unit(
                                tenant_id, material=mat, unit_lookup=unit_lookup
                            ),
                        },
                    )
                    issued_so_far = issued_by_material.get(material_id, Decimal("0"))
                    issued_by_material[material_id] = issued_so_far + issue_qty
                else:
                    issued_so_far = issued_by_material.get(material_id, Decimal("0"))
                    if issued_so_far + issue_qty > max_qty:
                        code = str(
                            getattr(line, "material_code", "")
                            or line.get("material_code", "")
                            or material_id
                        )
                        raise BusinessLogicError(
                            f"领料数量超过可领数量：{code}（可领 {float(max_qty)}，"
                            f"本单已计 {float(issued_so_far)}，本行 {float(issue_qty)}）"
                        )
                    issued_by_material[material_id] = issued_so_far + issue_qty

                line_wh_id = getattr(line, "warehouse_id", None)
                if line_wh_id is None and isinstance(line, dict):
                    line_wh_id = line.get("warehouse_id")
                if line_wh_id is None or str(line_wh_id).strip() == "":
                    line_wh_id = warehouse_id
                if line_wh_id is None or str(line_wh_id).strip() == "":
                    code = str(getattr(line, "material_code", "") or line.get("material_code", "") or material_id)
                    raise ValidationError(f"领料明细须指定出库仓库：{code}")

                line_wh_name = getattr(line, "warehouse_name", None)
                if line_wh_name is None and isinstance(line, dict):
                    line_wh_name = line.get("warehouse_name")
                preferred_wh_name = str(line_wh_name or warehouse_name or "").strip()
                if line_wh_id is not None and str(line_wh_id).strip() != "":
                    try:
                        resolved_wh_id = int(line_wh_id)
                    except (TypeError, ValueError):
                        raise ValidationError(f"仓库ID无效: {line_wh_id}")
                    resolved_wh_name = (
                        preferred_wh_name
                        or _warehouse_name_from_loaded(pull_warehouses, resolved_wh_id)
                    )
                else:
                    resolved_wh_id, resolved_wh_name = await _resolve_warehouse_identity(
                        tenant_id,
                        warehouse_name=preferred_wh_name,
                    )

                batch_number = getattr(line, "batch_number", None)
                if batch_number is None and isinstance(line, dict):
                    batch_number = line.get("batch_number")
                batch_number = str(batch_number or "").strip() or None

                serial_raw = getattr(line, "serial_numbers", None)
                if serial_raw is None and isinstance(line, dict):
                    serial_raw = line.get("serial_numbers")
                serial_numbers = _parse_serial_numbers(serial_raw)
                serial_numbers_json = json.dumps(serial_numbers) if serial_numbers else None

                meta = meta_by_material.get(material_id, {})
                line_unit = getattr(line, "material_unit", None)
                if line_unit is None and isinstance(line, dict):
                    line_unit = line.get("material_unit")
                pick_line_rows.append(
                    ProductionPickingItem(
                        tenant_id=tenant_id,
                        picking_id=picking.id,
                        work_order_id=work_order_id,
                        work_order_code=work_order.code,
                        material_id=material_id,
                        material_code=str(getattr(line, "material_code", "") or line.get("material_code", "") or meta.get("material_code", "")),
                        material_name=str(getattr(line, "material_name", "") or line.get("material_name", "") or meta.get("material_name", "")),
                        material_unit=await _canonical_material_unit(
                            tenant_id,
                            unit=line_unit or meta.get("material_unit"),
                            unit_lookup=unit_lookup,
                        ),
                        required_quantity=issue_qty,
                        picked_quantity=Decimal("0"),
                        remaining_quantity=issue_qty,
                        warehouse_id=resolved_wh_id,
                        warehouse_name=resolved_wh_name,
                        batch_number=batch_number,
                        serial_numbers=serial_numbers_json,
                        status="待领料",
                    )
                )
            if pick_line_rows:
                await ProductionPickingItem.bulk_create(pick_line_rows)

            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="work_order",
                        source_id=work_order_id,
                        source_code=work_order.code,
                        source_name=work_order.name,
                        target_type="production_picking",
                        target_id=picking.id,
                        target_code=picking.picking_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="工单加载创建生产领料单",
                    ),
                    created_by=created_by,
                )
            except Exception as e:
                logger.warning("建立工单→生产领料 单据关联失败: %s", e)

            created_picking_id = int(picking.id)

        return await self._start_production_picking_approval_after_create(
            tenant_id, created_picking_id, created_by
        )

    async def _resolve_material_call_picking_push_context(
        self,
        tenant_id: int,
        material_call_id: int,
    ) -> tuple[Any, Any, list[Any], dict[int, Decimal], dict[int, dict[str, str]]]:
        """加载补料申请下推生产领料上下文：单头、工单、明细、可领上限、物料快照。"""
        from apps.kuaizhizao.models.material_call_request import MaterialCallRequest
        from apps.kuaizhizao.models.material_call_request_item import MaterialCallRequestItem
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )

        call = await MaterialCallRequest.filter(
            tenant_id=tenant_id,
            id=material_call_id,
            deleted_at__isnull=True,
        ).first()
        if not call:
            raise NotFoundError(f"补料申请不存在: {material_call_id}")

        if call.status in ("completed", "cancelled"):
            raise BusinessLogicError(f"补料申请状态为 {call.status}，不能下推生产领料")

        if getattr(call, "production_picking_id", None):
            raise BusinessLogicError("该补料申请已关联生产领料单，请勿重复下推")

        items = await MaterialCallRequestItem.filter(
            tenant_id=tenant_id,
            request_id=call.id,
        ).order_by("line_no", "id").all()
        if not items:
            raise ValidationError("补料申请无明细，无法下推生产领料")

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=call.work_order_id,
            deleted_at__isnull=True,
        )
        if not work_order:
            raise BusinessLogicError(f"关联工单不存在: {call.work_order_id}")
        assert_work_order_capability(work_order, "push_production_picking")

        max_by_material: dict[int, Decimal] = {}
        meta_by_material: dict[int, dict[str, str]] = {}
        for line in items:
            material_id = int(line.material_id or 0)
            if material_id <= 0:
                continue
            requested = Decimal(str(line.requested_quantity or 0))
            delivered = Decimal(str(line.delivered_quantity or 0))
            remaining = requested - delivered
            if remaining < 0:
                remaining = Decimal("0")
            max_by_material[material_id] = remaining
            meta_by_material[material_id] = {
                "material_code": str(line.material_code or ""),
                "material_name": str(line.material_name or ""),
                "material_unit": str(line.material_unit or "个"),
            }

        return call, work_order, items, max_by_material, meta_by_material

    async def preview_push_material_call_to_production_picking(
        self,
        tenant_id: int,
        material_call_id: int,
    ) -> dict[str, Any]:
        """补料申请下推生产领料预览：按申请明细带出物料与可领数量。"""
        from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

        try:
            call, work_order, items, max_by_material, meta_by_material = (
                await self._resolve_material_call_picking_push_context(tenant_id, material_call_id)
            )
        except BusinessLogicError as exc:
            return {
                "material_call_id": material_call_id,
                "material_call_code": "",
                "work_order_id": 0,
                "work_order_code": "",
                "items": [],
                "summary": "补料申请不可下推生产领料",
                "tip": "请确认补料申请状态与关联工单。",
                "has_blocking_issues": True,
                "blocking_reason": str(exc),
            }
        except NotFoundError as exc:
            raise exc
        except ValidationError as exc:
            return {
                "material_call_id": material_call_id,
                "material_call_code": "",
                "work_order_id": 0,
                "work_order_code": "",
                "items": [],
                "summary": "补料申请不可下推生产领料",
                "tip": None,
                "has_blocking_issues": True,
                "blocking_reason": str(exc),
            }

        pending_picking = await _find_open_picking_for_work_order(tenant_id, int(call.work_order_id))

        preview_items: list[dict[str, Any]] = []
        for line in items:
            material_id = int(line.material_id or 0)
            if material_id <= 0:
                continue
            requested = Decimal(str(line.requested_quantity or 0))
            delivered = Decimal(str(line.delivered_quantity or 0))
            max_push = max_by_material.get(material_id, Decimal("0"))
            if max_push <= 0:
                continue
            meta = meta_by_material.get(material_id, {})
            preview_items.append(
                {
                    "item_id": material_id,
                    "material_code": meta.get("material_code") or str(line.material_code or ""),
                    "material_name": meta.get("material_name") or str(line.material_name or ""),
                    "material_unit": meta.get("material_unit") or str(line.material_unit or "个"),
                    "quantity": float(requested),
                    "pushed_quantity": float(delivered),
                    "max_push_quantity": float(max_push),
                }
            )

        blocking_reason: Optional[str] = None
        if pending_picking:
            blocking_reason = CAPABILITY_REASON_MESSAGES.get(
                "work_order.push_production_picking.pending_picking",
                "已存在待领料单，请先处理后再下推",
            )
        elif not preview_items:
            blocking_reason = "补料申请明细均已处理完毕，无可领数量"

        pushable_count = len(preview_items)
        return {
            "material_call_id": int(call.id),
            "material_call_code": str(call.code or ""),
            "work_order_id": int(call.work_order_id),
            "work_order_code": str(call.work_order_code or work_order.code or ""),
            "items": preview_items,
            "summary": f"补料 {call.code}：{pushable_count} 行可下推生产领料",
            "tip": "确认后将进入生产领料录入页，按补料申请明细生成领料单（正式发料）。",
            "has_blocking_issues": bool(blocking_reason),
            "blocking_reason": blocking_reason,
        }

    async def create_production_picking_from_material_call_pull(
        self,
        tenant_id: int,
        created_by: int,
        *,
        material_call_id: int,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        picker_id: Optional[int] = None,
        picker_name: Optional[str] = None,
        picking_time: Optional[Any] = None,
        notes: Optional[str] = None,
        lines: list[Any],
    ) -> ProductionPickingWithItemsResponse:
        """从补料申请下推创建生产领料单（按申请明细，不受 BOM 发料方式限制）。"""
        from apps.kuaizhizao.models.material_call_request import MaterialCallRequest
        from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

        if not lines:
            raise ValidationError("请至少填写一条领料明细")

        call, work_order, _items, max_by_material, meta_by_material = (
            await self._resolve_material_call_picking_push_context(tenant_id, material_call_id)
        )

        pending_picking = await _find_open_picking_for_work_order(tenant_id, int(call.work_order_id))
        if pending_picking:
            raise BusinessLogicError(
                CAPABILITY_REASON_MESSAGES.get(
                    "work_order.push_production_picking.pending_picking",
                    "已存在待领料单，请先处理后再下推",
                )
            )

        work_order_id = int(call.work_order_id)

        async with in_transaction():
            today = today_site_str()
            picking_code = await self.generate_code(tenant_id, "PRODUCTION_PICKING_CODE", prefix=f"PP{today}")
            user_info = await self.get_user_info(created_by)
            initial_status, initial_review = await self._resolve_picking_create_status(tenant_id)
            resolved_picker_id = int(picker_id) if picker_id and int(picker_id) > 0 else None
            resolved_picker_name = str(picker_name or "").strip() or None
            if resolved_picker_id and not resolved_picker_name:
                resolved_picker_name = await self.get_user_name(resolved_picker_id)
            resolved_picking_time = resolve_business_datetime(picking_time)
            picking = await ProductionPicking.create(
                tenant_id=tenant_id,
                picking_code=picking_code,
                work_order_id=work_order_id,
                work_order_code=work_order.code,
                workshop_id=work_order.workshop_id,
                workshop_name=work_order.workshop_name,
                status=initial_status,
                review_status=initial_review,
                picker_id=resolved_picker_id,
                picker_name=resolved_picker_name,
                picking_time=resolved_picking_time,
                notes=notes,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )

            issued_by_material: dict[int, Decimal] = {}
            call_warehouse_ids: List[int] = []
            for line in lines:
                line_wh_id = getattr(line, "warehouse_id", None)
                if line_wh_id is None and isinstance(line, dict):
                    line_wh_id = line.get("warehouse_id")
                if line_wh_id is None or str(line_wh_id).strip() == "":
                    line_wh_id = warehouse_id
                line_wh_name = getattr(line, "warehouse_name", None)
                if line_wh_name is None and isinstance(line, dict):
                    line_wh_name = line.get("warehouse_name")
                if (
                    line_wh_id is not None
                    and str(line_wh_id).strip() != ""
                    and not str(line_wh_name or warehouse_name or "").strip()
                ):
                    try:
                        call_warehouse_ids.append(int(line_wh_id))
                    except (TypeError, ValueError):
                        pass
            call_warehouses = await _load_active_warehouses_by_ids(tenant_id, call_warehouse_ids)
            call_line_rows: List[ProductionPickingItem] = []
            for line in lines:
                material_id = int(getattr(line, "material_id", 0) or line.get("material_id", 0))
                issue_qty = Decimal(str(getattr(line, "issue_quantity", 0) or line.get("issue_quantity", 0)))
                if material_id <= 0 or issue_qty <= 0:
                    raise ValidationError("领料明细物料或数量无效")
                max_qty = max_by_material.get(material_id)
                if max_qty is None:
                    code = str(
                        getattr(line, "material_code", "")
                        or (line.get("material_code") if isinstance(line, dict) else "")
                        or material_id
                    )
                    raise BusinessLogicError(f"物料 {code} 不在本补料申请明细内")
                issued_so_far = issued_by_material.get(material_id, Decimal("0"))
                if issued_so_far + issue_qty > max_qty:
                    code = str(getattr(line, "material_code", "") or line.get("material_code", "") or material_id)
                    raise BusinessLogicError(
                        f"领料数量超过补料可领数量：{code}（可领 {float(max_qty)}，"
                        f"本单已计 {float(issued_so_far)}，本行 {float(issue_qty)}）"
                    )
                issued_by_material[material_id] = issued_so_far + issue_qty

                line_wh_id = getattr(line, "warehouse_id", None)
                if line_wh_id is None and isinstance(line, dict):
                    line_wh_id = line.get("warehouse_id")
                if line_wh_id is None or str(line_wh_id).strip() == "":
                    line_wh_id = warehouse_id
                if line_wh_id is None or str(line_wh_id).strip() == "":
                    code = str(getattr(line, "material_code", "") or line.get("material_code", "") or material_id)
                    raise ValidationError(f"领料明细须指定出库仓库：{code}")

                line_wh_name = getattr(line, "warehouse_name", None)
                if line_wh_name is None and isinstance(line, dict):
                    line_wh_name = line.get("warehouse_name")
                preferred_wh_name = str(line_wh_name or warehouse_name or "").strip()
                if line_wh_id is not None and str(line_wh_id).strip() != "":
                    try:
                        resolved_wh_id = int(line_wh_id)
                    except (TypeError, ValueError):
                        raise ValidationError(f"仓库ID无效: {line_wh_id}")
                    resolved_wh_name = (
                        preferred_wh_name
                        or _warehouse_name_from_loaded(call_warehouses, resolved_wh_id)
                    )
                else:
                    resolved_wh_id, resolved_wh_name = await _resolve_warehouse_identity(
                        tenant_id,
                        warehouse_name=preferred_wh_name,
                    )

                batch_number = getattr(line, "batch_number", None)
                if batch_number is None and isinstance(line, dict):
                    batch_number = line.get("batch_number")
                batch_number = str(batch_number or "").strip() or None

                serial_raw = getattr(line, "serial_numbers", None)
                if serial_raw is None and isinstance(line, dict):
                    serial_raw = line.get("serial_numbers")
                serial_numbers = _parse_serial_numbers(serial_raw)
                serial_numbers_json = json.dumps(serial_numbers) if serial_numbers else None

                meta = meta_by_material.get(material_id, {})
                call_line_rows.append(
                    ProductionPickingItem(
                        tenant_id=tenant_id,
                        picking_id=picking.id,
                        work_order_id=work_order_id,
                        work_order_code=work_order.code,
                        material_id=material_id,
                        material_code=str(
                            getattr(line, "material_code", "")
                            or line.get("material_code", "")
                            or meta.get("material_code", "")
                        ),
                        material_name=str(
                            getattr(line, "material_name", "")
                            or line.get("material_name", "")
                            or meta.get("material_name", "")
                        ),
                        material_unit=str(
                            getattr(line, "material_unit", "")
                            or line.get("material_unit", "")
                            or meta.get("material_unit", "个")
                        ),
                        required_quantity=issue_qty,
                        picked_quantity=Decimal("0"),
                        remaining_quantity=issue_qty,
                        warehouse_id=resolved_wh_id,
                        warehouse_name=resolved_wh_name,
                        batch_number=batch_number,
                        serial_numbers=serial_numbers_json,
                        status="待领料",
                    )
                )
            if call_line_rows:
                await ProductionPickingItem.bulk_create(call_line_rows)

            call_row = await MaterialCallRequest.get(id=call.id, tenant_id=tenant_id)
            call_row.production_picking_id = int(picking.id)
            if call_row.status == "pending":
                call_row.status = "processing"
            await call_row.save()

            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="work_order",
                        source_id=work_order_id,
                        source_code=work_order.code,
                        source_name=work_order.name,
                        target_type="production_picking",
                        target_id=picking.id,
                        target_code=picking.picking_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="补料申请下推创建生产领料单",
                    ),
                    created_by=created_by,
                )
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="material_call_request",
                        source_id=int(call.id),
                        source_code=str(call.code or ""),
                        source_name=str(call.work_order_code or ""),
                        target_type="production_picking",
                        target_id=picking.id,
                        target_code=picking.picking_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="补料申请下推生产领料",
                    ),
                    created_by=created_by,
                )
            except Exception as e:
                logger.warning("建立补料→生产领料 单据关联失败: %s", e)

            created_picking_id = int(picking.id)

        return await self._start_production_picking_approval_after_create(
            tenant_id, created_picking_id, created_by
        )

    async def batch_pick_from_work_orders(
        self,
        tenant_id: int,
        work_order_ids: List[int],
        created_by: int,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None
    ) -> List[ProductionPickingResponse]:
        """
        批量领料：多工单合并创建一张生产领料单，明细按工单分段。
        """
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.utils.bom_helper import calculate_material_requirements_from_bom
        from apps.kuaizhizao.utils.issue_method_resolver import is_pick_list_material
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )
        from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

        ordered_ids: List[int] = []
        seen: set[int] = set()
        for raw in work_order_ids or []:
            wid = int(raw or 0)
            if wid <= 0 or wid in seen:
                continue
            seen.add(wid)
            ordered_ids.append(wid)
        if not ordered_ids:
            raise ValidationError("请选择至少一张工单")

        # 出库仓库可选：批量下推先生成单据，明细仓可在领料单中按行维护；确认出库时仍校验。
        resolved_wh_id: Optional[int] = None
        resolved_wh_name: Optional[str] = None
        if warehouse_id or str(warehouse_name or "").strip():
            resolved_wh_id, resolved_wh_name = await _resolve_warehouse_identity(
                tenant_id,
                warehouse_id=warehouse_id,
                warehouse_name=warehouse_name,
            )

        prepared: List[Tuple[Any, List[Any]]] = []
        for work_order_id in ordered_ids:
            work_order = await WorkOrder.get_or_none(
                tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
            )
            if not work_order:
                raise NotFoundError(f"工单不存在: {work_order_id}")
            assert_work_order_capability(work_order, "push_production_picking")
            if work_order.status not in ["已下达", "进行中", "released", "in_progress"]:
                raise BusinessLogicError(f"工单 {work_order.code} 状态为 {work_order.status}，无法创建领料单")
            pending = await _find_open_picking_for_work_order(tenant_id, work_order_id)
            if pending:
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(
                        "work_order.push_production_picking.pending_picking",
                        f"工单 {work_order.code} 已有待处理领料单，请先完成或取消后再下推",
                    )
                )
            try:
                material_requirements = await calculate_material_requirements_from_bom(
                    tenant_id=tenant_id,
                    material_id=work_order.product_id,
                    required_quantity=float(work_order.quantity),
                    only_approved=True,
                    for_kitting_analysis=True,
                )
            except NotFoundError as e:
                raise NotFoundError(f"工单 {work_order.code} 产品 BOM 不存在或未审核: {e}") from e
            material_requirements = [
                req
                for req in (material_requirements or [])
                if is_pick_list_material(
                    getattr(req, "issue_method", None),
                    getattr(req, "component_type", None),
                )
            ]
            if not material_requirements:
                raise ValidationError(
                    f"工单 {work_order.code} 的 BOM 中没有需事前领料的物料，无法并入领料单"
                )
            prepared.append((work_order, material_requirements))

        async with in_transaction():
            first_wo = prepared[0][0]
            codes = [str(wo.code or "").strip() for wo, _ in prepared]
            header_code = _format_merged_work_order_codes(codes)
            workshop_ids = {
                int(wo.workshop_id)
                for wo, _ in prepared
                if getattr(wo, "workshop_id", None) is not None
            }
            workshop_id = first_wo.workshop_id if len(workshop_ids) == 1 else None
            workshop_name = first_wo.workshop_name if len(workshop_ids) == 1 else None

            today = today_site_str()
            picking_code = await self.generate_code(
                tenant_id, "PRODUCTION_PICKING_CODE", prefix=f"PP{today}"
            )
            user_info = await self.get_user_info(created_by)
            initial_status, initial_review = await self._resolve_picking_create_status(tenant_id)
            picking = await ProductionPicking.create(
                tenant_id=tenant_id,
                picking_code=picking_code,
                work_order_id=int(first_wo.id),
                work_order_code=header_code,
                workshop_id=workshop_id,
                workshop_name=workshop_name,
                status=initial_status,
                review_status=initial_review,
                notes=f"批量合并领料：{len(prepared)} 张工单",
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )

            created_item_count = 0
            pick_line_rows: List[ProductionPickingItem] = []
            for work_order, material_requirements in prepared:
                for req in material_requirements:
                    pick_line_rows.append(
                        ProductionPickingItem(
                            tenant_id=tenant_id,
                            picking_id=picking.id,
                            work_order_id=int(work_order.id),
                            work_order_code=work_order.code,
                            material_id=req.component_id,
                            material_code=req.component_code,
                            material_name=req.component_name,
                            material_unit=req.unit,
                            required_quantity=Decimal(str(req.gross_requirement)),
                            picked_quantity=Decimal("0"),
                            remaining_quantity=Decimal(str(req.gross_requirement)),
                            warehouse_id=resolved_wh_id,
                            warehouse_name=resolved_wh_name,
                            status="待领料",
                        )
                    )
                    created_item_count += 1
            if pick_line_rows:
                await ProductionPickingItem.bulk_create(pick_line_rows)

            if created_item_count <= 0:
                raise ValidationError("未能生成领料明细，请检查 BOM 事前领料物料后重试")

            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                for work_order, _ in prepared:
                    await rel_svc.create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="work_order",
                            source_id=int(work_order.id),
                            source_code=work_order.code,
                            source_name=work_order.name,
                            target_type="production_picking",
                            target_id=picking.id,
                            target_code=picking.picking_code,
                            target_name=None,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="批量下推合并生产领料单",
                        ),
                        created_by=created_by,
                    )
            except Exception as e:
                logger.warning("建立工单→生产领料 单据关联失败: %s", e)

            created_picking_id = int(picking.id)

        detail = await self._start_production_picking_approval_after_create(
            tenant_id, created_picking_id, created_by
        )
        return [ProductionPickingResponse.model_validate(detail.model_dump())]


# 生产退料加载：可选取的领料单状态（唯一真源，与 capability / 预览一致）
PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES = frozenset(
    {"已领料", "已确认", "confirmed", "picked"}
)


class ProductionReturnService(AppBaseService[ProductionReturn]):
    """生产退料单服务"""

    def __init__(self):
        super().__init__(ProductionReturn)

    async def batch_work_orders_have_returnable_picking(
        self,
        tenant_id: int,
        work_order_ids: List[int],
    ) -> dict[int, bool]:
        if not work_order_ids:
            return {}
        result = {int(wo_id): False for wo_id in work_order_ids}
        pickings = await ProductionPicking.filter(
            tenant_id=tenant_id,
            work_order_id__in=work_order_ids,
            status__in=list(PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        ).values_list("id", "work_order_id")
        picking_ids_by_wo: dict[int, list[int]] = {}
        all_picking_ids: list[int] = []
        for picking_id, work_order_id in pickings:
            picking_ids_by_wo.setdefault(int(work_order_id), []).append(int(picking_id))
            all_picking_ids.append(int(picking_id))

        item_rows = await ProductionPickingItem.filter(
            tenant_id=tenant_id,
            work_order_id__in=work_order_ids,
            picked_quantity__gt=0,
            deleted_at__isnull=True,
        ).values_list("picking_id", "work_order_id")
        item_pids = list({int(pid) for pid, _ in item_rows if pid})
        eligible_by_item: set[int] = set()
        if item_pids:
            eligible_pickings = await ProductionPicking.filter(
                tenant_id=tenant_id,
                id__in=item_pids,
                status__in=list(PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES),
                deleted_at__isnull=True,
            ).values_list("id", flat=True)
            eligible_by_item = {int(pid) for pid in eligible_pickings}
            for picking_id, work_order_id in item_rows:
                pid = int(picking_id)
                wid = int(work_order_id)
                if pid in eligible_by_item and wid in result:
                    picking_ids_by_wo.setdefault(wid, []).append(pid)
                    all_picking_ids.append(pid)

        if not all_picking_ids:
            return result
        item_picking_ids = await ProductionPickingItem.filter(
            tenant_id=tenant_id,
            picking_id__in=list(set(all_picking_ids)),
            picked_quantity__gt=0,
        ).values_list("picking_id", flat=True)
        picking_ids_with_lines = {int(pid) for pid in item_picking_ids}
        return {
            int(wo_id): any(
                pid in picking_ids_with_lines for pid in picking_ids_by_wo.get(int(wo_id), [])
            )
            for wo_id in work_order_ids
        }

    async def _returned_quantity_by_picking_item(
        self,
        tenant_id: int,
        picking_item_ids: List[int],
    ) -> dict[int, float]:
        if not picking_item_ids:
            return {}
        confirmed_return_ids = await ProductionReturn.filter(
            tenant_id=tenant_id,
            status="已退料",
            deleted_at__isnull=True,
        ).values_list("id", flat=True)
        if not confirmed_return_ids:
            return {}
        rows = await ProductionReturnItem.filter(
            tenant_id=tenant_id,
            return_id__in=list(confirmed_return_ids),
            picking_item_id__in=picking_item_ids,
        ).values_list("picking_item_id", "return_quantity")
        totals: dict[int, float] = {}
        for item_id, qty in rows:
            if item_id is None:
                continue
            totals[int(item_id)] = totals.get(int(item_id), 0.0) + float(qty or 0)
        return totals

    async def get_production_return_preview(
        self,
        tenant_id: int,
        work_order_id: int,
    ):
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.schemas.warehouse import (
            InboundCreatePreviewLine,
            ProductionReturnPreviewPicking,
            ProductionReturnPreviewResponse,
        )
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=work_order_id,
            deleted_at__isnull=True,
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")

        returnable_map = await self.batch_work_orders_have_returnable_picking(
            tenant_id,
            [work_order_id],
        )
        has_returnable = returnable_map.get(work_order_id, False)
        assert_work_order_capability(
            work_order,
            "push_production_return",
            has_returnable_picking=has_returnable,
        )

        header_pickings = await ProductionPicking.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            status__in=list(PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        ).order_by("-created_at")
        item_pids = await ProductionPickingItem.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            picked_quantity__gt=0,
            deleted_at__isnull=True,
        ).values_list("picking_id", flat=True)
        extra_pids = list({int(x) for x in item_pids if x})
        item_pickings = (
            await ProductionPicking.filter(
                tenant_id=tenant_id,
                id__in=extra_pids,
                status__in=list(PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES),
                deleted_at__isnull=True,
            ).order_by("-created_at")
            if extra_pids
            else []
        )
        pickings_by_id = {int(p.id): p for p in header_pickings}
        for p in item_pickings:
            pickings_by_id[int(p.id)] = p
        pickings = sorted(
            pickings_by_id.values(),
            key=lambda p: p.created_at or p.id,
            reverse=True,
        )
        preview_pickings: list[ProductionReturnPreviewPicking] = []
        for picking in pickings:
            items = await ProductionPickingItem.filter(
                tenant_id=tenant_id,
                picking_id=picking.id,
                picked_quantity__gt=0,
            ).all()
            items = [
                it
                for it in items
                if _item_source_work_order_id(it, picking) == int(work_order_id)
            ]
            if not items:
                continue
            item_ids = [int(item.id) for item in items if item.id is not None]
            returned_by_item = await self._returned_quantity_by_picking_item(tenant_id, item_ids)
            lines: list[InboundCreatePreviewLine] = []
            for item in items:
                picked = float(item.picked_quantity or 0)
                returned = returned_by_item.get(int(item.id), 0.0)
                returnable = max(0.0, picked - returned)
                if returnable <= 0:
                    continue
                pick_wh_id = int(getattr(item, "warehouse_id", 0) or 0)
                pick_wh_name = str(getattr(item, "warehouse_name", "") or "").strip() or None
                lines.append(
                    InboundCreatePreviewLine(
                        picking_item_id=int(item.id),
                        material_id=int(item.material_id),
                        material_code=str(item.material_code or ""),
                        material_name=str(item.material_name or ""),
                        material_spec=item.material_spec,
                        material_unit=str(item.material_unit or "个"),
                        source_doc_quantity=picked,
                        source_received_quantity=returned,
                        source_pending_quantity=returnable,
                        return_quantity=returnable,
                        warehouse_id=pick_wh_id if pick_wh_id > 0 else None,
                        warehouse_name=pick_wh_name if pick_wh_id > 0 else None,
                    )
                )
            if lines:
                preview_pickings.append(
                    ProductionReturnPreviewPicking(
                        picking_id=int(picking.id),
                        picking_code=str(picking.picking_code or picking.id),
                        status=str(picking.status or ""),
                        lines=lines,
                    )
                )

        message = None
        if not preview_pickings:
            message = "work_order.push_production_return.no_returnable_lines"
        return ProductionReturnPreviewResponse(
            work_order_id=work_order_id,
            work_order_code=work_order.code or str(work_order_id),
            pickings=preview_pickings,
            message=message,
        )

    async def create_production_return(
        self,
        tenant_id: int,
        return_data: ProductionReturnCreate,
        created_by: int
    ) -> ProductionReturnResponse:
        """创建生产退料单"""
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=return_data.work_order_id,
            deleted_at__isnull=True,
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {return_data.work_order_id}")
        returnable_map = await self.batch_work_orders_have_returnable_picking(
            tenant_id,
            [return_data.work_order_id],
        )
        assert_work_order_capability(
            work_order,
            "push_production_return",
            has_returnable_picking=returnable_map.get(return_data.work_order_id, False),
        )

        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = await self.generate_code(tenant_id, "PRODUCTION_RETURN_CODE", prefix=f"PR{today}")

            dump = return_data.model_dump(exclude_unset=True, exclude={"created_by", "items", "return_code"})
            if return_data.return_code:
                code = return_data.return_code

            ret = await ProductionReturn.create(
                tenant_id=tenant_id,
                return_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **dump
            )

            items = getattr(return_data, "items", None) or []
            return_line_rows = [
                ProductionReturnItem(
                    tenant_id=tenant_id,
                    return_id=ret.id,
                    **item_data.model_dump(exclude_unset=True),
                )
                for item_data in items
            ]
            if return_line_rows:
                await ProductionReturnItem.bulk_create(return_line_rows)

            # 建立工单→生产退料 的 DocumentRelation（支持单据追溯）
            work_order_id = getattr(ret, "work_order_id", None) or getattr(return_data, "work_order_id", None)
            if work_order_id:
                try:
                    from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
                    from apps.kuaizhizao.models.work_order import WorkOrder

                    wo = await WorkOrder.get_or_none(tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True)
                    if wo:
                        rel_svc = DocumentRelationNewService()
                        await rel_svc.create_relation(
                            tenant_id=tenant_id,
                            relation_data=DocumentRelationCreate(
                                source_type="work_order",
                                source_id=work_order_id,
                                source_code=wo.code,
                                source_name=wo.name,
                                target_type="production_return",
                                target_id=ret.id,
                                target_code=ret.return_code,
                                target_name=None,
                                relation_type="source",
                                relation_mode="push",
                                relation_desc="工单创建生产退料单",
                            ),
                            created_by=created_by,
                        )
                except Exception as e:
                    logger.warning("建立工单→生产退料 单据关联失败: %s", e)

            # 建立领料单→生产退料 的 DocumentRelation（当有 picking_id 时）
            picking_id = getattr(ret, "picking_id", None) or getattr(return_data, "picking_id", None)
            if picking_id:
                try:
                    from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                    picking = await ProductionPicking.get_or_none(tenant_id=tenant_id, id=picking_id)
                    if picking:
                        rel_svc = DocumentRelationNewService()
                        await rel_svc.create_relation(
                            tenant_id=tenant_id,
                            relation_data=DocumentRelationCreate(
                                source_type="production_picking",
                                source_id=picking_id,
                                source_code=picking.picking_code,
                                source_name=None,
                                target_type="production_return",
                                target_id=ret.id,
                                target_code=ret.return_code,
                                target_name=None,
                                relation_type="source",
                                relation_mode="push",
                                relation_desc="领料单创建生产退料单",
                            ),
                            created_by=created_by,
                        )
                except Exception as e:
                    logger.warning("建立领料单→生产退料 单据关联失败: %s", e)

            return ProductionReturnResponse.model_validate(ret)

    async def get_production_return_by_id(
        self,
        tenant_id: int,
        return_id: int
    ) -> ProductionReturnWithItemsResponse:
        """根据ID获取生产退料单（含明细）"""
        ret = await ProductionReturn.get_or_none(
            tenant_id=tenant_id, id=return_id, deleted_at__isnull=True
        )
        if not ret:
            raise NotFoundError(f"生产退料单不存在: {return_id}")

        items = await ProductionReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
        response = ProductionReturnWithItemsResponse.model_validate(ret)
        response.items = [ProductionReturnItemResponse.model_validate(i) for i in items]
        response.total_items = len(items)
        response.total_quantity = float(
            sum(float(i.return_quantity or 0) for i in items)
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_production_return_lifecycle

        response.lifecycle = get_production_return_lifecycle(ret)
        return response

    async def list_production_returns(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        **filters
    ) -> tuple[List[ProductionReturnListResponse], int]:
        """获取生产退料单列表"""
        from apps.kuaizhizao.services.warehouse_list_core import (
            PRODUCTION_RETURN_KEYWORD_FIELDS,
            PRODUCTION_RETURN_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = ProductionReturn.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if filters.get("status"):
            query = query.filter(status=filters["status"])
        if filters.get("work_order_id"):
            query = query.filter(work_order_id=filters["work_order_id"])
        if filters.get("picking_id"):
            query = query.filter(picking_id=filters["picking_id"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=PRODUCTION_RETURN_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=PRODUCTION_RETURN_KEYWORD_FIELDS,
            doc_date_field="return_time",
            doc_start_date=filters.get("return_start_date"),
            doc_end_date=filters.get("return_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        rets = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            batch_document_item_quantity_sums,
            enrich_inbound_hub_list_capabilities,
        )
        responses = [ProductionReturnListResponse.model_validate(r) for r in rets]
        return_ids = [r.id for r in rets]
        item_counts = await batch_document_item_counts(
            tenant_id, ProductionReturnItem, "return_id", return_ids
        )
        quantity_sums = await batch_document_item_quantity_sums(
            tenant_id, ProductionReturnItem, "return_id", "return_quantity", return_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, ProductionReturnItem, "return_id", return_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, ProductionReturnItem, "return_id", return_ids
        )
        enriched = enrich_inbound_hub_list_capabilities(
            rets,
            responses,
            "production_return",
            item_counts=item_counts,
            quantity_sums=quantity_sums,
            item_previews=item_previews,
            quantity_units=quantity_units,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_production_return_lifecycle

        for row, resp in zip(rets, enriched):
            resp.lifecycle = get_production_return_lifecycle(row, milestones=[])
        enriched = await _enrich_doc_list_audit_field(
            tenant_id,
            "production_return",
            enriched,
            current_user=filters.get("current_user"),
        )
        return enriched, total

    async def update_production_return(
        self,
        tenant_id: int,
        return_id: int,
        return_data: ProductionReturnUpdate,
        updated_by: int
    ) -> ProductionReturnResponse:
        """更新生产退料单"""
        async with in_transaction():
            await self.get_production_return_by_id(tenant_id, return_id)
            dump = return_data.model_dump(exclude_unset=True, exclude={"return_code"})
            user_info = await self.get_user_info(updated_by)
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user_info["name"]
            await ProductionReturn.filter(tenant_id=tenant_id, id=return_id).update(**dump)
            return ProductionReturnResponse.model_validate(
                await ProductionReturn.get(tenant_id=tenant_id, id=return_id)
            )

    @serialize_stock_document("production_return", "return_id")
    async def delete_production_return(self, tenant_id: int, return_id: int) -> bool:
        """删除生产退料单"""
        async with reuse_or_begin_transaction():
            ret = await ProductionReturn.filter(
                tenant_id=tenant_id, id=return_id, deleted_at__isnull=True
            ).select_for_update().first()
            if not ret:
                raise NotFoundError(f"生产退料单不存在: {return_id}")
            if ret.status not in ("待退料", "已取消"):
                raise BusinessLogicError("只能删除待退料或已取消状态的生产退料单")

            await ProductionReturn.filter(tenant_id=tenant_id, id=return_id).update(
                is_active=False,
                deleted_at=resolve_business_datetime()
            )
            return True

    @serialize_stock_document("production_return", "return_id")
    async def confirm_return(
        self,
        tenant_id: int,
        return_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> ProductionReturnResponse:
        """确认退料"""
        async with in_transaction():
            ret = await ProductionReturn.get_or_none(
                tenant_id=tenant_id, id=return_id, deleted_at__isnull=True
            )
            if not ret:
                raise NotFoundError(f"生产退料单不存在: {return_id}")

            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                assert_inbound_hub_capability,
            )

            assert_inbound_hub_capability(ret, "confirm", receipt_type="production_return")

            # 1. 更新确认数据
            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                
                if update_dict:
                    await ProductionReturn.filter(tenant_id=tenant_id, id=return_id).update(**update_dict)
                    ret = await ProductionReturn.get(tenant_id=tenant_id, id=return_id)

                if confirmation_data.items:
                    for item_data in confirmation_data.items:
                        item_update = {}
                        if item_data.warehouse_id:
                            item_update["warehouse_id"] = item_data.warehouse_id
                            item_update["warehouse_name"] = await _resolve_warehouse_name_by_id(
                                tenant_id,
                                item_data.warehouse_id,
                                item_data.warehouse_name,
                            )
                        if item_data.location_id:
                            item_update["location_id"] = item_data.location_id
                            item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
                        if item_data.batch_number:
                            item_update["batch_number"] = item_data.batch_number
                        if item_data.expiry_date:
                            item_update["expiry_date"] = item_data.expiry_date
                        
                        if item_update:
                            await ProductionReturnItem.filter(
                                tenant_id=tenant_id, id=item_data.item_id, return_id=return_id
                            ).update(**item_update)

            # 2. 补齐批号/序列号
            from apps.master_data.models.material import Material
            from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item, ensure_serial_nos_for_item

            items = await ProductionReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
            for item in items:
                material = await Material.get_or_none(tenant_id=tenant_id, id=item.material_id)
                if not material:
                    continue
                if material.batch_managed and not item.batch_number:
                    batch_no = await ensure_batch_no_for_item(tenant_id, material, item)
                    if batch_no:
                        item.batch_number = batch_no
                        await item.save()
                # 序列号同理 (生产退料可能也需要序列号)
                if material.serial_managed:
                    count = int(item.return_quantity or 0)
                    serial_nos = await ensure_serial_nos_for_item(tenant_id, material, item, count)
                    if serial_nos and hasattr(item, "serial_numbers"):
                        setattr(item, "serial_numbers", json.dumps(serial_nos))
                        await item.save()

            confirmer_name = await self.get_user_name(confirmed_by)
            from apps.kuaizhizao.utils.inbound_confirm_helper import (
                resolve_inbound_confirm_business_time,
                resolve_inbound_confirm_receiver,
            )

            returner_id, returner_name = await resolve_inbound_confirm_receiver(
                confirmed_by=confirmed_by,
                confirmation_data=confirmation_data,
                get_user_name=self.get_user_name,
            )
            receipt_time = resolve_inbound_confirm_business_time(
                confirmation_data,
                existing_time=getattr(ret, "return_time", None),
            )
            await ProductionReturn.filter(tenant_id=tenant_id, id=return_id).update(
                status="已退料",
                returner_id=returner_id,
                returner_name=returner_name,
                return_time=receipt_time,
                updated_by=confirmed_by,
                updated_by_name=confirmer_name,
            )
            await ProductionReturnItem.filter(tenant_id=tenant_id, return_id=return_id).update(
                status="已退料", 
                return_time=receipt_time
            )

            # 4. 更新库存（增加）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService
                # 重新获取 items 以确保获得最新批号
                reload_items = await ProductionReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
                material_ids = list({int(it.material_id) for it in reload_items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                for item in reload_items:
                    qty = item.return_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    wh_id = item.warehouse_id if item.warehouse_id else ret.warehouse_id
                    await InventoryService._increase_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        **InventoryService.location_kwargs_from_line_item(item),
                        source_type="production_return",
                        source_doc_id=return_id,
                        source_doc_code=ret.return_code,
                        work_order_id=ret.work_order_id,
                        work_order_code=ret.work_order_code,
                        ledger_production_date=to_site_date(receipt_time) if receipt_time else None,
                        movement_type="production_return",
                        to_warehouse_id=wh_id,
                        idempotency_key=f"production_return:{return_id}:inc:{item.id}",
                    operator_id=returner_id,
                    operator_name=returner_name,
                )
            except Exception as inv_e:
                logger.error("生产退料确认-更新库存失败: %s", inv_e)
                raise

            return ProductionReturnResponse.model_validate(
                await ProductionReturn.get(tenant_id=tenant_id, id=return_id)
            )

    @serialize_stock_document("production_return", "return_id")
    async def withdraw_return_confirmation(
        self,
        tenant_id: int,
        return_id: int,
        updated_by: int,
    ) -> ProductionReturnResponse:
        """撤回已确认的生产退料：冲减即时库存，单据回到待退料。"""
        async with in_transaction():
            ret = await self.get_production_return_by_id(tenant_id, return_id)
            if ret.status != "已退料":
                raise BusinessLogicError("只有已退料状态的生产退料单才能撤回退料")

            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                ret_obj = await ProductionReturn.get(tenant_id=tenant_id, id=return_id)
                material_ids = list({int(it.material_id) for it in ret.items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                for item in ret.items:
                    qty = item.return_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    wh_id = item.warehouse_id if item.warehouse_id else None
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=getattr(item, "batch_number", None) or None,
                        source_type="production_return_revoke",
                        source_doc_id=return_id,
                        source_doc_code=ret_obj.return_code,
                    movement_type="production_return",
                    operator_id=updated_by,
                    operator_name=None,
                )

                await ProductionReturn.filter(tenant_id=tenant_id, id=return_id).update(
                    status="待退料",
                    returner_id=None,
                    returner_name=None,
                    return_time=None,
                    updated_by=updated_by,
                )
                await ProductionReturnItem.filter(tenant_id=tenant_id, return_id=return_id).update(
                    status="待退料",
                    return_time=None,
                )
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回生产退料-库存冲减失败: %s", e)
                raise BusinessLogicError(f"撤回失败: {str(e)}")

            return ProductionReturnResponse.model_validate(
                await ProductionReturn.get(tenant_id=tenant_id, id=return_id)
            )


async def enrich_production_receipts_with_customer(
    tenant_id: int,
    receipts: List[Any],
    responses: List[Any],
) -> List[Any]:
    """
    为成品/半成品入库列表补齐客户：优先单据上的 sales_order_id，
    否则回落工单关联销售订单。无销售订单（如纯 MTS）则保持空，前端回落工单号。
    """
    if not receipts or not responses:
        return responses

    from apps.kuaizhizao.models.sales_order import SalesOrder
    from apps.kuaizhizao.models.work_order import WorkOrder

    so_ids: set[int] = set()
    wo_ids_needing_so: set[int] = set()
    for receipt in receipts:
        so_id = getattr(receipt, "sales_order_id", None)
        if so_id:
            so_ids.add(int(so_id))
            continue
        wo_id = getattr(receipt, "work_order_id", None)
        if wo_id:
            wo_ids_needing_so.add(int(wo_id))

    wo_to_so: Dict[int, int] = {}
    if wo_ids_needing_so:
        work_orders = await WorkOrder.filter(
            tenant_id=tenant_id,
            id__in=list(wo_ids_needing_so),
            deleted_at__isnull=True,
        ).all()
        for wo in work_orders:
            if getattr(wo, "sales_order_id", None):
                wo_to_so[int(wo.id)] = int(wo.sales_order_id)
                so_ids.add(int(wo.sales_order_id))

    customer_by_so: Dict[int, Tuple[Optional[int], str]] = {}
    if so_ids:
        orders = await SalesOrder.filter(
            tenant_id=tenant_id,
            id__in=list(so_ids),
            deleted_at__isnull=True,
        ).all()
        for order in orders:
            name = str(getattr(order, "customer_name", None) or "").strip()
            if not name:
                continue
            cid = getattr(order, "customer_id", None)
            customer_by_so[int(order.id)] = (int(cid) if cid else None, name)

    enriched: List[Any] = []
    for receipt, resp in zip(receipts, responses):
        so_id = getattr(receipt, "sales_order_id", None)
        if not so_id:
            so_id = wo_to_so.get(int(getattr(receipt, "work_order_id", 0) or 0))
        customer = customer_by_so.get(int(so_id)) if so_id else None
        if not customer:
            enriched.append(resp)
            continue
        update = {"customer_id": customer[0], "customer_name": customer[1]}
        if hasattr(resp, "model_copy"):
            enriched.append(resp.model_copy(update=update))
        else:
            enriched.append(resp)
    return enriched


class FinishedGoodsReceiptService(AppBaseService[FinishedGoodsReceipt]):
    """成品入库单服务"""

    def __init__(self):
        super().__init__(FinishedGoodsReceipt)

    async def resolve_default_inbound_warehouse_for_work_order(
        self,
        tenant_id: int,
        work_order: WorkOrder,
    ) -> Optional[Tuple[int, str]]:
        """
        为工单解析成品入库默认仓库（用于末道工序自动入库等场景）。

        优先级：工单成品物料 defaults 默认仓库（按 priority）> 关联工作中心的启用仓库
        > 关联车间的启用仓库 > 首个启用的普通仓 > 任意启用仓库。
        """
        from apps.master_data.models.warehouse import Warehouse
        from apps.master_data.services.material_service import (
            resolve_primary_default_warehouse_from_material,
        )

        product_id = getattr(work_order, "product_id", None)
        if product_id:
            material_wh = await resolve_primary_default_warehouse_from_material(
                tenant_id,
                material_id=product_id,
            )
            if material_wh:
                return material_wh

        base = Warehouse.filter(
            tenant_id=tenant_id,
            is_active=True,
            deleted_at__isnull=True,
        )

        wc_id = getattr(work_order, "work_center_id", None)
        if wc_id:
            wh = await base.filter(work_center_id=wc_id).order_by("id").first()
            if wh:
                return (wh.id, wh.name)

        ws_id = getattr(work_order, "workshop_id", None)
        if ws_id:
            wh = await base.filter(workshop_id=ws_id).order_by("id").first()
            if wh:
                return (wh.id, wh.name)

        wh = await base.filter(warehouse_type="normal").order_by("id").first()
        if wh:
            return (wh.id, wh.name)

        wh = await base.order_by("id").first()
        if wh:
            return (wh.id, wh.name)
        return None

    async def create_finished_goods_receipt(self, tenant_id: int, receipt_data: FinishedGoodsReceiptCreate, created_by: int, items: Optional[List[FinishedGoodsReceiptItemCreate]] = None) -> FinishedGoodsReceiptResponse:
        """创建成品入库单"""
        return await self._create_finished_goods_receipt_impl(
            tenant_id, receipt_data, created_by, items
        )

    @serialize_stock_create("finished_goods_receipt")
    async def _create_finished_goods_receipt_impl(
        self,
        tenant_id: int,
        receipt_data: FinishedGoodsReceiptCreate,
        created_by: int,
        items: Optional[List[FinishedGoodsReceiptItemCreate]] = None,
    ) -> FinishedGoodsReceiptResponse:
        """创建成品入库单（serialize_stock_create 串行新建→确认短窗口）。"""
        user_info = await self.get_user_info(created_by)
        # 发号须在业务事务外：generate_code 自带 FOR UPDATE；嵌套外层事务易致 PostgreSQL 挂起（504）。
        if receipt_data.receipt_code:
            code = receipt_data.receipt_code
        else:
            today = today_site_str()
            code = await self.generate_code(tenant_id, "FINISHED_GOODS_RECEIPT_CODE", prefix=f"FGR{today}")

        if items is None:
            items = getattr(receipt_data, 'items', None) or []

        total_quantity = sum(item.receipt_quantity for item in items) if items else 0

        raw_wo_id = getattr(receipt_data, "work_order_id", None)
        work_order_id = int(raw_wo_id) if raw_wo_id not in (None, 0, "0") else None
        if work_order_id:
            await self._assert_work_order_inbound_quantity(
                tenant_id,
                int(work_order_id),
                float(total_quantity or 0),
            )

        # 让步接收等外层事务内创建：复用外层，避免 NestedTransaction 提前独立提交
        async with reuse_or_begin_transaction():
            receipt = await FinishedGoodsReceipt.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                receipt_code=code,
                work_order_id=work_order_id,
                work_order_code=str(receipt_data.work_order_code or "").strip(),
                sales_order_id=receipt_data.sales_order_id,
                sales_order_code=receipt_data.sales_order_code,
                warehouse_id=receipt_data.warehouse_id,
                warehouse_name=receipt_data.warehouse_name,
                receipt_time=(
                    resolve_business_datetime(receipt_data.receipt_time)
                    if receipt_data.receipt_time
                    else None
                ),
                receiver_id=receipt_data.receiver_id,
                receiver_name=receipt_data.receiver_name,
                reviewer_id=receipt_data.reviewer_id,
                reviewer_name=receipt_data.reviewer_name,
                review_time=receipt_data.review_time,
                review_status=receipt_data.review_status,
                review_remarks=receipt_data.review_remarks,
                status=receipt_data.status,
                total_quantity=total_quantity,
                notes=receipt_data.notes,
                created_by=user_info.get("id"),
                created_by_name=user_info.get("name", ""),
                updated_by=user_info.get("id"),
                updated_by_name=user_info.get("name", ""),
            )

            if items:
                from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem
                from apps.master_data.models.material import Material
                from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item
                from apps.kuaizhizao.utils.document_line_material_snapshot import (
                    enrich_line_dicts_with_partner_snapshots,
                    resolve_customer_id_for_finished_goods_receipt,
                    snapshot_kwargs_for_orm,
                )

                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                customer_id = await resolve_customer_id_for_finished_goods_receipt(
                    tenant_id,
                    sales_order_id=receipt_data.sales_order_id,
                )
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in items],
                    alive_only=True,
                )
                unit_lookup = await _load_unit_name_lookup(tenant_id)
                enriched_lines = await enrich_line_dicts_with_partner_snapshots(
                    tenant_id,
                    partner_type="customer" if customer_id else None,
                    partner_id=customer_id,
                    lines=[
                        {
                            "material_id": item_data.material_id,
                            "material_spec": getattr(item_data, "material_spec", None),
                        }
                        for item_data in items
                    ],
                )

                fgr_line_rows: List[FinishedGoodsReceiptItem] = []
                for item_data, enriched_line in zip(items, enriched_lines):
                    material = material_by_id.get(int(item_data.material_id))
                    batch_number = getattr(item_data, 'batch_number', None)
                    if material:
                        batch_number = await ensure_batch_no_for_item(
                            tenant_id=tenant_id,
                            material=material,
                            item_data=item_data,
                            supplier_code=None,
                        ) or batch_number
                    material_label = (
                        getattr(item_data, "material_name", None)
                        or getattr(item_data, "material_code", "未知物料")
                    )
                    line_wh_id = getattr(item_data, "warehouse_id", None) or receipt_data.warehouse_id
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=line_wh_id,
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_label,
                        direction_label="入库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="成品入库",
                        material_label=material_label,
                    )

                    snap = snapshot_kwargs_for_orm(enriched_line)

                    fgr_line_rows.append(
                        FinishedGoodsReceiptItem(
                            tenant_id=tenant_id,
                            receipt_id=receipt.id,
                            material_id=item_data.material_id,
                            material_code=item_data.material_code,
                            material_name=item_data.material_name,
                            material_spec=getattr(item_data, 'material_spec', None) or enriched_line.get("material_spec"),
                            material_unit=await _canonical_material_unit(
                                tenant_id,
                                unit=item_data.material_unit,
                                material=material,
                                unit_lookup=unit_lookup,
                            ),
                            **snap,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            receipt_quantity=item_data.receipt_quantity,
                            qualified_quantity=item_data.qualified_quantity,
                            unqualified_quantity=item_data.unqualified_quantity,
                            location_id=loc_id,
                            location_code=loc_code,
                            batch_number=batch_number,
                            expiry_date=getattr(item_data, 'expiry_date', None),
                            quality_status=getattr(item_data, 'quality_status', '合格'),
                            quality_inspection_id=getattr(item_data, 'quality_inspection_id', None),
                            status=getattr(item_data, 'status', '待入库'),
                            receipt_time=getattr(item_data, 'receipt_time', None),
                            notes=getattr(item_data, 'notes', None),
                        )
                    )
                if fgr_line_rows:
                    await FinishedGoodsReceiptItem.bulk_create(fgr_line_rows)

        # 单据关联在入库事务提交后写入，避免与 create_relation 自带事务嵌套挂起
        work_order_id = getattr(receipt, "work_order_id", None) or getattr(receipt_data, "work_order_id", None)
        if work_order_id:
            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
                from apps.kuaizhizao.models.work_order import WorkOrder

                wo = await WorkOrder.get_or_none(tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True)
                if wo:
                    rel_svc = DocumentRelationNewService()
                    await rel_svc.create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="work_order",
                            source_id=work_order_id,
                            source_code=wo.code,
                            source_name=wo.name,
                            target_type="finished_goods_receipt",
                            target_id=receipt.id,
                            target_code=receipt.receipt_code,
                            target_name=None,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="工单创建成品入库单",
                        ),
                        created_by=created_by,
                    )
            except Exception as e:
                logger.warning("建立工单→成品入库 单据关联失败: %s", e)

        return FinishedGoodsReceiptResponse.model_validate(receipt)

    async def update_finished_goods_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        receipt_data: FinishedGoodsReceiptUpdate,
        updated_by: int,
    ) -> FinishedGoodsReceiptResponse:
        """更新成品入库单（待入库/草稿可改表头与明细）。"""
        from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem

        async with in_transaction():
            receipt = await FinishedGoodsReceipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
            if not receipt:
                raise NotFoundError(f"成品入库单不存在: {receipt_id}")
            if receipt.status not in ("待入库", "草稿", "draft", "DRAFT"):
                raise BusinessLogicError("只有待入库状态的成品入库单可修改")

            items = getattr(receipt_data, "items", None)
            if items is not None and len(items) == 0:
                raise ValidationError("入库明细不能为空")

            total_quantity = (
                sum(float(item.receipt_quantity or 0) for item in items)
                if items is not None
                else float(receipt.total_quantity or 0)
            )
            work_order_id = receipt.work_order_id
            raw_wo = getattr(receipt_data, "work_order_id", None)
            if "work_order_id" in receipt_data.model_fields_set:
                work_order_id = int(raw_wo) if raw_wo not in (None, 0, "0") else None
            if work_order_id and items is not None:
                await self._assert_work_order_inbound_quantity(
                    tenant_id,
                    int(work_order_id),
                    float(total_quantity or 0),
                    exclude_finished_receipt_id=receipt_id,
                )

            dump = receipt_data.model_dump(
                exclude_unset=True,
                exclude={"receipt_code", "items", "status", "total_quantity"},
            )
            if "work_order_id" in dump:
                dump["work_order_id"] = work_order_id
                dump["work_order_code"] = (
                    str(getattr(receipt_data, "work_order_code", None) or "").strip()
                    if work_order_id
                    else ""
                )
            if dump.get("receipt_time") is not None:
                dump["receipt_time"] = resolve_business_datetime(dump["receipt_time"])
            user_info = await self.get_user_info(updated_by)
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user_info["name"]
            if items is not None:
                dump["total_quantity"] = total_quantity
            if dump:
                await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(**dump)

            if items is not None:
                from apps.master_data.models.material import Material
                from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item
                from apps.kuaizhizao.utils.document_line_material_snapshot import (
                    enrich_line_dicts_with_partner_snapshots,
                    resolve_customer_id_for_finished_goods_receipt,
                    snapshot_kwargs_for_orm,
                )

                await FinishedGoodsReceiptItem.filter(
                    tenant_id=tenant_id, receipt_id=receipt_id
                ).delete()
                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                header_wh_id = (
                    dump.get("warehouse_id")
                    if "warehouse_id" in dump
                    else receipt.warehouse_id
                )
                sales_order_id = (
                    dump.get("sales_order_id")
                    if "sales_order_id" in dump
                    else receipt.sales_order_id
                )
                customer_id = await resolve_customer_id_for_finished_goods_receipt(
                    tenant_id,
                    sales_order_id=sales_order_id,
                )
                for item_data in items:
                    material = await Material.get_or_none(
                        tenant_id=tenant_id,
                        id=item_data.material_id,
                        deleted_at__isnull=True,
                    )
                    batch_number = getattr(item_data, "batch_number", None)
                    if material:
                        batch_number = await ensure_batch_no_for_item(
                            tenant_id=tenant_id,
                            material=material,
                            item_data=item_data,
                            supplier_code=None,
                        ) or batch_number
                    material_label = (
                        getattr(item_data, "material_name", None)
                        or getattr(item_data, "material_code", "未知物料")
                    )
                    line_wh_id = getattr(item_data, "warehouse_id", None) or header_wh_id
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=line_wh_id,
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_label,
                        direction_label="入库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="成品入库",
                        material_label=material_label,
                    )
                    line_payload = {
                        "material_id": item_data.material_id,
                        "material_spec": getattr(item_data, "material_spec", None),
                    }
                    enriched = await enrich_line_dicts_with_partner_snapshots(
                        tenant_id,
                        partner_type="customer" if customer_id else None,
                        partner_id=customer_id,
                        lines=[line_payload],
                    )
                    snap = snapshot_kwargs_for_orm(enriched[0])
                    serials = getattr(item_data, "serial_numbers", None)
                    await FinishedGoodsReceiptItem.create(
                        tenant_id=tenant_id,
                        receipt_id=receipt_id,
                        material_id=item_data.material_id,
                        material_code=item_data.material_code,
                        material_name=item_data.material_name,
                        material_spec=getattr(item_data, "material_spec", None)
                        or enriched[0].get("material_spec"),
                        material_unit=await _canonical_material_unit(
                            tenant_id,
                            unit=item_data.material_unit,
                            material=material,
                        ),
                        **snap,
                        receipt_quantity=item_data.receipt_quantity,
                        qualified_quantity=item_data.qualified_quantity,
                        unqualified_quantity=item_data.unqualified_quantity,
                        location_id=loc_id,
                        location_code=loc_code,
                        batch_number=batch_number,
                        serial_numbers=serials if serials else None,
                        expiry_date=getattr(item_data, "expiry_date", None),
                        quality_status=getattr(item_data, "quality_status", "合格"),
                        quality_inspection_id=getattr(item_data, "quality_inspection_id", None),
                        status=getattr(item_data, "status", "待入库"),
                        receipt_time=getattr(item_data, "receipt_time", None),
                        notes=getattr(item_data, "notes", None),
                    )

            updated = await FinishedGoodsReceipt.get(tenant_id=tenant_id, id=receipt_id)
            return FinishedGoodsReceiptResponse.model_validate(updated)

    async def get_finished_goods_receipt_by_id(self, tenant_id: int, receipt_id: int) -> FinishedGoodsReceiptWithItemsResponse:
        """根据ID获取成品入库单（含明细）"""
        receipt = await FinishedGoodsReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)
        if not receipt:
            raise NotFoundError(f"成品入库单不存在: {receipt_id}")
        items = await FinishedGoodsReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).all()
        resp = FinishedGoodsReceiptWithItemsResponse.model_validate(receipt)
        resp.items = [FinishedGoodsReceiptItemResponse.model_validate(i) for i in items]
        from apps.kuaizhizao.services.document_lifecycle_service import get_other_inbound_lifecycle
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            derive_inbound_hub_capabilities,
        )

        resp.lifecycle = get_other_inbound_lifecycle(receipt)
        caps = derive_inbound_hub_capabilities(receipt, receipt_type="finished_goods")
        return resp.model_copy(update={"capabilities": caps})

    async def update_finished_goods_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        receipt_data: FinishedGoodsReceiptUpdate,
        updated_by: int,
    ) -> FinishedGoodsReceiptWithItemsResponse:
        """更新成品入库单（待入库可改表头与明细，含副数量）。"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        async with in_transaction():
            receipt = await FinishedGoodsReceipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
            if not receipt:
                raise NotFoundError(f"成品入库单不存在: {receipt_id}")
            assert_inbound_hub_capability(receipt, "update", receipt_type="finished_goods")

            user_info = await self.get_user_info(updated_by)
            dump = receipt_data.model_dump(
                exclude_unset=True,
                exclude={"receipt_code", "items", "status", "review_status"},
            )
            if dump.get("receipt_time") is not None:
                dump["receipt_time"] = resolve_business_datetime(dump["receipt_time"])
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user_info.get("name", "")
            if dump:
                await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(**dump)

            if receipt_data.items is not None:
                if not receipt_data.items:
                    raise ValidationError("入库明细不能为空")
                await FinishedGoodsReceiptItem.filter(
                    tenant_id=tenant_id, receipt_id=receipt_id
                ).delete()

                from apps.master_data.models.material import Material
                from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item
                from apps.kuaizhizao.utils.document_line_material_snapshot import (
                    enrich_line_dicts_with_partner_snapshots,
                    resolve_customer_id_for_finished_goods_receipt,
                    snapshot_kwargs_for_orm,
                )

                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                refreshed = await FinishedGoodsReceipt.get(tenant_id=tenant_id, id=receipt_id)
                header_wh_id = int(
                    getattr(receipt_data, "warehouse_id", None)
                    or getattr(refreshed, "warehouse_id", 0)
                    or 0
                )
                customer_id = await resolve_customer_id_for_finished_goods_receipt(
                    tenant_id,
                    sales_order_id=getattr(refreshed, "sales_order_id", None),
                )
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in receipt_data.items],
                    alive_only=True,
                )
                unit_lookup = await _load_unit_name_lookup(tenant_id)
                enriched_lines = await enrich_line_dicts_with_partner_snapshots(
                    tenant_id,
                    partner_type="customer" if customer_id else None,
                    partner_id=customer_id,
                    lines=[
                        {
                            "material_id": item_data.material_id,
                            "material_spec": getattr(item_data, "material_spec", None),
                        }
                        for item_data in receipt_data.items
                    ],
                )
                total_quantity = Decimal(0)
                fgr_line_rows: List[FinishedGoodsReceiptItem] = []
                for item_data, enriched_line in zip(receipt_data.items, enriched_lines):
                    qty = Decimal(str(item_data.receipt_quantity or 0))
                    if qty <= 0:
                        raise ValidationError(
                            f"物料 {item_data.material_code or item_data.material_id} 的入库数量必须大于 0"
                        )
                    material = material_by_id.get(int(item_data.material_id))
                    batch_number = getattr(item_data, "batch_number", None)
                    if material:
                        batch_number = await ensure_batch_no_for_item(
                            tenant_id=tenant_id,
                            material=material,
                            item_data=item_data,
                            supplier_code=None,
                        )
                    material_label = (
                        getattr(item_data, "material_name", None)
                        or getattr(item_data, "material_code", None)
                        or str(item_data.material_id)
                    )
                    line_wh_id = int(
                        getattr(item_data, "warehouse_id", None) or header_wh_id or 0
                    ) or None
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=line_wh_id,
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_label,
                        direction_label="入库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="成品入库",
                        material_label=material_label,
                    )
                    snap = snapshot_kwargs_for_orm(enriched_line)
                    fgr_line_rows.append(
                        FinishedGoodsReceiptItem(
                            tenant_id=tenant_id,
                            receipt_id=receipt_id,
                            material_id=item_data.material_id,
                            material_code=item_data.material_code,
                            material_name=item_data.material_name,
                            material_spec=getattr(item_data, "material_spec", None)
                            or enriched_line.get("material_spec"),
                            material_unit=await _canonical_material_unit(
                                tenant_id,
                                unit=item_data.material_unit,
                                material=material,
                                unit_lookup=unit_lookup,
                            ),
                            **snap,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            receipt_quantity=qty,
                            qualified_quantity=Decimal(
                                str(getattr(item_data, "qualified_quantity", None) or qty)
                            ),
                            unqualified_quantity=Decimal(
                                str(getattr(item_data, "unqualified_quantity", None) or 0)
                            ),
                            location_id=loc_id,
                            location_code=loc_code,
                            batch_number=batch_number,
                            expiry_date=getattr(item_data, "expiry_date", None),
                            quality_status=getattr(item_data, "quality_status", "合格"),
                            quality_inspection_id=getattr(
                                item_data, "quality_inspection_id", None
                            ),
                            status=getattr(item_data, "status", "待入库") or "待入库",
                            receipt_time=getattr(item_data, "receipt_time", None),
                            notes=getattr(item_data, "notes", None),
                            serial_numbers=(
                                json.dumps(item_data.serial_numbers)
                                if isinstance(getattr(item_data, "serial_numbers", None), list)
                                and item_data.serial_numbers
                                else getattr(item_data, "serial_numbers", None)
                            ),
                        )
                    )
                    total_quantity += qty
                if fgr_line_rows:
                    await FinishedGoodsReceiptItem.bulk_create(fgr_line_rows)

                await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                    total_quantity=total_quantity
                )

        return await self.get_finished_goods_receipt_by_id(tenant_id, receipt_id)

    async def list_finished_goods_receipts(
        self, tenant_id: int, skip: int = 0, limit: int = 20, **filters
    ) -> tuple[List[FinishedGoodsReceiptResponse], int]:
        """获取成品入库单列表"""
        from apps.kuaizhizao.services.warehouse_list_core import (
            FINISHED_GOODS_RECEIPT_KEYWORD_FIELDS,
            FINISHED_GOODS_RECEIPT_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = FinishedGoodsReceipt.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        # 应用过滤条件
        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('work_order_id'):
            query = query.filter(work_order_id=filters['work_order_id'])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=FINISHED_GOODS_RECEIPT_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=FINISHED_GOODS_RECEIPT_KEYWORD_FIELDS,
            doc_date_field="receipt_time",
            doc_start_date=filters.get("receipt_start_date"),
            doc_end_date=filters.get("receipt_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        receipts = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_inbound_hub_list_capabilities,
        )
        from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem

        responses = [FinishedGoodsReceiptResponse.model_validate(receipt) for receipt in receipts]
        receipt_ids = [r.id for r in receipts]
        item_counts = await batch_document_item_counts(
            tenant_id, FinishedGoodsReceiptItem, "receipt_id", receipt_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, FinishedGoodsReceiptItem, "receipt_id", receipt_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, FinishedGoodsReceiptItem, "receipt_id", receipt_ids
        )
        responses = enrich_inbound_hub_list_capabilities(
            receipts,
            responses,
            "finished_goods",
            item_counts=item_counts,
            item_previews=item_previews,
            quantity_units=quantity_units,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_other_inbound_lifecycle

        for receipt, resp in zip(receipts, responses):
            resp.lifecycle = get_other_inbound_lifecycle(receipt, milestones=[])
        enriched = await enrich_production_receipts_with_customer(tenant_id, receipts, responses)
        enriched = await _enrich_doc_list_audit_field(
            tenant_id,
            "finished_goods_receipt",
            enriched,
            current_user=filters.get("current_user"),
        )
        return enriched, total

    @serialize_stock_document("finished_goods_receipt", "receipt_id")
    async def confirm_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> FinishedGoodsReceiptResponse:
        """确认入库"""
        # serialize 已开事务；复用外层，避免 NestedTransaction 抢不可重入锁
        async with reuse_or_begin_transaction():
            receipt = await FinishedGoodsReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)
            if not receipt:
                raise NotFoundError(f"成品入库单不存在: {receipt_id}")

            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                assert_inbound_hub_capability,
            )

            assert_inbound_hub_capability(receipt, "confirm", receipt_type="finished_goods")

            # 1. 如果提供了确认数据，先更新表头和明细
            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                
                if update_dict:
                    await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(**update_dict)
                    # 重新加载 receipt 以获取最新仓库信息
                    receipt = await FinishedGoodsReceipt.get(tenant_id=tenant_id, id=receipt_id)

                if confirmation_data.items:
                    for item_data in confirmation_data.items:
                        item_update = {}
                        # FinishedGoodsReceiptItem has no warehouse_id; the warehouse is stored on the header.
                        if item_data.location_id:
                            item_update["location_id"] = item_data.location_id
                            item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
                        if item_data.batch_number:
                            item_update["batch_number"] = item_data.batch_number
                        if item_data.expiry_date:
                            item_update["expiry_date"] = item_data.expiry_date
                        if item_data.serial_numbers:
                            parsed_serials = _parse_serial_numbers(item_data.serial_numbers)
                            if parsed_serials:
                                item_update["serial_numbers"] = parsed_serials
                        
                        if item_update:
                            await FinishedGoodsReceiptItem.filter(
                                tenant_id=tenant_id, receipt_id=receipt_id, id=item_data.item_id
                            ).update(**item_update)

            # 2. 补齐缺失的批号/序列号 (根据物料配置自动生成)
            from apps.master_data.models.material import Material
            from apps.kuaizhizao.services.batch_serial_helper import (
                ensure_batch_no_for_item,
                ensure_serial_nos_for_item,
            )

            items = await FinishedGoodsReceiptItem.filter(
                tenant_id=tenant_id, receipt_id=receipt_id
            ).all()
            
            for item in items:
                material = await Material.get_or_none(tenant_id=tenant_id, id=item.material_id)
                if not material:
                    continue
                
                # 自动生成批号
                if material.batch_managed and not item.batch_number:
                    batch_no = await ensure_batch_no_for_item(tenant_id, material, item)
                    if batch_no:
                        item.batch_number = batch_no
                        await item.save()
                
                # 自动生成序列号
                if material.serial_managed:
                    count = int(item.receipt_quantity or item.qualified_quantity or 0)
                    existing_serials = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    
                    if len(existing_serials) < count:
                        serial_nos = await ensure_serial_nos_for_item(tenant_id, material, item, count)
                        if serial_nos and hasattr(item, "serial_numbers"):
                            setattr(item, "serial_numbers", serial_nos)
                            await item.save()

            from apps.kuaizhizao.services.inspection_policy_service import assert_fqc_for_finished_goods_receipt

            await assert_fqc_for_finished_goods_receipt(
                tenant_id,
                receipt_id,
                receipt.work_order_id,
                items,
            )

            # 3. 执行入库确认（更新状态和时间）
            # 优先确认体/单据 receipt_time；皆空则用确认时刻（对齐其他入库，供批号台账入库日）
            confirmer_name = await self.get_user_name(confirmed_by)
            from apps.kuaizhizao.utils.inbound_confirm_helper import (
                resolve_inbound_confirm_receiver,
                resolve_inbound_posting_business_time,
            )

            receiver_id, receiver_name = await resolve_inbound_confirm_receiver(
                confirmed_by=confirmed_by,
                confirmation_data=confirmation_data,
                get_user_name=self.get_user_name,
            )
            receipt_time = resolve_inbound_posting_business_time(
                confirmation_data,
                existing_time=getattr(receipt, "receipt_time", None),
            )

            await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                status='已入库',
                receiver_id=receiver_id,
                receiver_name=receiver_name,
                receipt_time=receipt_time,
                updated_by=confirmed_by
            )
            
            # 同时更新明细状态
            await FinishedGoodsReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).update(
                status='已入库',
                receipt_time=receipt_time,
            )

            # 4. 更新库存（增加）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                # 重新加载明细以获取最新的批号
                items = await FinishedGoodsReceiptItem.filter(
                    tenant_id=tenant_id, receipt_id=receipt_id
                ).all()
                material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)

                from apps.master_data.services.material_batch_service import MaterialBatchService

                await MaterialBatchService.enrich_receipt_items_expiry_dates(
                    items,
                    material_by_id,
                    to_site_date(receipt_time) if receipt_time else None,
                )
                
                for item in items:
                    qty = item.receipt_quantity or item.qualified_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    
                    # 优先使用行仓库，若无则使用表头仓库
                    wh_id = item.warehouse_id if getattr(item, "warehouse_id", None) else receipt.warehouse_id
                    serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    
                    await InventoryService._increase_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        **InventoryService.location_kwargs_from_line_item(item),
                        serial_nos=serial_nos or None,
                        source_type="finished_goods_receipt",
                        source_doc_id=receipt_id,
                        source_doc_code=receipt.receipt_code,
                        work_order_id=receipt.work_order_id,
                        work_order_code=receipt.work_order_code,
                        ledger_production_date=to_site_date(receipt_time) if receipt_time else None,
                        ledger_expiry_date=getattr(item, "expiry_date", None),
                        movement_type="fg_receipt",
                        to_warehouse_id=wh_id,
                        idempotency_key=f"finished_goods_receipt:{receipt_id}:inc:{item.id}",
                        quality_status="qualified",
                    operator_id=receiver_id,
                    operator_name=receiver_name,
                )
                require_finance_orm()
                from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService
                await InventoryCostService().apply_finished_goods_receipt_cost(
                    tenant_id, receipt_id, receipt.work_order_id
                )
            except Exception as inv_e:
                logger.error("成品入库确认-更新库存失败: %s", inv_e)
                raise

            updated_receipt = await self.get_finished_goods_receipt_by_id(tenant_id, receipt_id)

        from core.services.integration.document_push_silent import maybe_silent_push_after_audit

        push_error = await maybe_silent_push_after_audit(
            tenant_id=tenant_id,
            user_id=confirmed_by,
            entity_type="finished_goods_receipt",
            entity_id=receipt_id,
            action="confirm",
        )
        if push_error:
            updated_receipt.external_push_message = f"推送金蝶失败：{push_error}"
        return updated_receipt

    @serialize_stock_document("finished_goods_receipt", "receipt_id")
    async def withdraw_receipt_confirmation(
        self,
        tenant_id: int,
        receipt_id: int,
        updated_by: int,
    ) -> FinishedGoodsReceiptWithItemsResponse:
        """撤回已确认的成品入库：冲减即时库存，单据回到待入库。"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_finished_goods_receipt_kingdee_after_withdraw,
        )

        kingdee_withdraw_warning = await sync_finished_goods_receipt_kingdee_after_withdraw(
            tenant_id,
            receipt_id,
            acting_user_id=updated_by,
        )
        async with reuse_or_begin_transaction():
            receipt = await FinishedGoodsReceipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
            if not receipt:
                raise NotFoundError(f"成品入库单不存在: {receipt_id}")
            if receipt.status != "已入库":
                raise BusinessLogicError("只有已入库状态的成品入库单才能撤回入库")

            # 与删除对齐：存在装箱绑定须先原路解除，禁止跳级撤回入库
            from apps.kuaizhizao.models.packing_binding import PackingBinding

            if await PackingBinding.filter(
                tenant_id=tenant_id,
                finished_goods_receipt_id=receipt_id,
                deleted_at__isnull=True,
            ).exists():
                raise BusinessLogicError("已存在装箱绑定记录，请先删除绑定后再撤回入库")

            # 关联工单产品已销售出库时禁止撤回（与报工反审门禁一致）
            wo_id = getattr(receipt, "work_order_id", None)
            if wo_id:
                from apps.kuaizhizao.services.reporting_service import ReportingService

                if await ReportingService()._work_order_has_posted_sales_outbound(
                    tenant_id, int(wo_id)
                ):
                    raise BusinessLogicError(
                        "关联销售订单已出库，不能撤回生产入库；请先原路撤回销售出库"
                    )

            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                items = await FinishedGoodsReceiptItem.filter(
                    tenant_id=tenant_id, receipt_id=receipt_id
                ).all()
                wh_id = receipt.warehouse_id if receipt.warehouse_id else None
                material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                for item in items:
                    qty = item.receipt_quantity or item.qualified_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        source_type="finished_goods_receipt_revoke",
                        source_doc_id=receipt_id,
                        source_doc_code=receipt.receipt_code,
                        movement_type="fg_receipt_withdraw",
                        from_warehouse_id=wh_id,
                        idempotency_key=f"finished_goods_receipt:{receipt_id}:revoke:{item.id}",
                        operator_id=updated_by,
                        operator_name=None,
                    )

                await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                    status="待入库",
                    receiver_id=None,
                    receiver_name=None,
                    receipt_time=None,
                    updated_by=updated_by,
                )
                await FinishedGoodsReceiptItem.filter(
                    tenant_id=tenant_id, receipt_id=receipt_id
                ).update(status="待入库", receipt_time=None)
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回成品入库-库存冲减失败: %s", e)
                raise BusinessLogicError(f"撤回失败: {str(e)}")

            result = await self.get_finished_goods_receipt_by_id(tenant_id, receipt_id)
            if kingdee_withdraw_warning:
                result.external_withdraw_message = kingdee_withdraw_warning
            return result

    @serialize_stock_document("finished_goods_receipt", "receipt_id")
    async def delete_finished_goods_receipt(self, tenant_id: int, receipt_id: int) -> bool:
        """
        软删除成品入库单（仅草稿/待入库；未确认入库不影响库存）。
        若存在未删除的装箱绑定则禁止删除。
        """
        deletable_statuses = ("草稿", "draft", "DRAFT", "待入库")
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_finished_goods_receipt_kingdee_after_delete,
        )

        await sync_finished_goods_receipt_kingdee_after_delete(
            tenant_id, receipt_id, acting_user_id=0
        )
        async with reuse_or_begin_transaction():
            receipt = await FinishedGoodsReceipt.filter(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            ).select_for_update().first()
            if not receipt:
                raise NotFoundError(f"成品入库单不存在: {receipt_id}")
            if receipt.status not in deletable_statuses:
                raise BusinessLogicError(
                    f"仅草稿或待入库状态的成品入库单可删除，当前状态：{receipt.status}"
                )

            from apps.kuaizhizao.models.packing_binding import PackingBinding

            pb_count = await PackingBinding.filter(
                tenant_id=tenant_id,
                finished_goods_receipt_id=receipt_id,
                deleted_at__isnull=True,
            ).count()
            if pb_count > 0:
                raise BusinessLogicError("已存在装箱绑定记录，请先删除绑定后再删除成品入库单")

            from apps.kuaizhizao.models.document_relation import DocumentRelation

            await DocumentRelation.filter(
                tenant_id=tenant_id,
                target_type="finished_goods_receipt",
                target_id=receipt_id,
            ).delete()
            await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type="finished_goods_receipt",
                source_id=receipt_id,
            ).delete()

            await FinishedGoodsReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).delete()
            now = resolve_business_datetime()
            await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                deleted_at=now,
                is_active=False,
            )
        return True

    # 未确认入库前可与末道报工联动调整数量（与 delete_finished_goods_receipt 可删状态一致）
    _PENDING_FINISHED_GOODS_RECEIPT_STATUSES = ("待入库", "草稿", "draft", "DRAFT")

    async def sync_pending_finished_goods_receipts_for_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
    ) -> None:
        """
        末道工序已审核报工的合格数变化后，将关联工单、且尚未确认入库的成品入库单单头/主行数量对齐。

        目标数量 = 末道工序上所有「已审核」报工记录的合格数量之和（与一键入库缺省口径一致）。
        目标为 0 时按规则尝试软删除此类入库单（若存在装箱绑定等则跳过并打日志）。
        """
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
        from apps.kuaizhizao.models.reporting_record import ReportingRecord

        work_order = await WorkOrder.get_or_none(
            id=work_order_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not work_order:
            return

        operations = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
        ).all()
        if not operations:
            return

        last_op = max(operations, key=lambda op: (op.sequence or 0, op.id or 0))
        approved_last = await ReportingRecord.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            operation_id=last_op.operation_id,
            status="approved",
            deleted_at__isnull=True,
        ).all()
        target_qty = sum(
            (Decimal(str(r.qualified_quantity or 0)) for r in approved_last),
            start=Decimal("0"),
        )

        receipts = await FinishedGoodsReceipt.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
            status__in=self._PENDING_FINISHED_GOODS_RECEIPT_STATUSES,
        ).all()
        if not receipts:
            return

        product_id = work_order.product_id
        for receipt in receipts:
            if receipt.status not in self._PENDING_FINISHED_GOODS_RECEIPT_STATUSES:
                continue
            if target_qty <= 0:
                try:
                    await self.delete_finished_goods_receipt(tenant_id, receipt.id)
                    logger.info(
                        "末道报工合格数为 0，已删除待入库成品入库单 receipt_id=%s work_order_id=%s",
                        receipt.id,
                        work_order_id,
                    )
                except BusinessLogicError as e:
                    logger.warning(
                        "末道报工合格数为 0，但无法删除成品入库单 receipt_id=%s：%s",
                        receipt.id,
                        e,
                    )
                continue

            items = await FinishedGoodsReceiptItem.filter(
                tenant_id=tenant_id,
                receipt_id=receipt.id,
            ).all()
            if not items:
                continue

            primary = None
            product_lines = [it for it in items if int(it.material_id) == int(product_id)]
            if len(product_lines) == 1:
                primary = product_lines[0]
            elif len(items) == 1:
                primary = items[0]
            else:
                logger.warning(
                    "成品入库单 receipt_id=%s 明细行数=%s 且无法唯一匹配工单成品，跳过报工联动同步",
                    receipt.id,
                    len(items),
                )
                continue

            others_sum = sum(
                (Decimal(str(it.receipt_quantity or 0)) for it in items if it.id != primary.id),
                start=Decimal("0"),
            )
            new_total = target_qty + others_sum

            await FinishedGoodsReceiptItem.filter(
                tenant_id=tenant_id,
                id=primary.id,
            ).update(
                receipt_quantity=target_qty,
                qualified_quantity=target_qty,
            )
            await FinishedGoodsReceipt.filter(tenant_id=tenant_id, id=receipt.id).update(
                total_quantity=new_total
            )
            logger.info(
                "已同步待入库成品入库单 receipt_id=%s work_order_id=%s total=%s 主行合格=%s",
                receipt.id,
                work_order_id,
                new_total,
                target_qty,
            )

    _WO_INBOUND_RECEIPT_COUNT_STATUSES = ("待入库", "草稿", "draft", "DRAFT", "已入库")

    async def _sum_work_order_inbound_quantity(self, tenant_id: int, work_order_id: int) -> float:
        from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt

        fg_rows = await FinishedGoodsReceipt.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
            status__in=self._WO_INBOUND_RECEIPT_COUNT_STATUSES,
        ).all()
        sf_rows = await SemiFinishedGoodsReceipt.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
            status__in=self._WO_INBOUND_RECEIPT_COUNT_STATUSES,
        ).all()
        return sum(float(r.total_quantity or 0) for r in fg_rows + sf_rows)

    async def _get_work_order_inbound_quota(
        self,
        tenant_id: int,
        work_order_id: int,
        *,
        exclude_finished_receipt_id: Optional[int] = None,
        exclude_semi_receipt_id: Optional[int] = None,
    ) -> Dict[str, float]:
        """工单可入库额度：计划数量（含超报上限）− 已占用入库单数量。"""
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.services.over_report_rules import (
            max_completed_quantity_for_plan,
            tuple_from_model,
        )

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=work_order_id,
            deleted_at__isnull=True,
        )
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")

        planned = float(work_order.quantity or 0)
        mode, value = tuple_from_model(work_order)
        max_qty = float(
            max_completed_quantity_for_plan(work_order.quantity, mode, value)
        )
        received = await self._sum_work_order_inbound_quantity(tenant_id, work_order_id)

        if exclude_finished_receipt_id:
            excluded = await FinishedGoodsReceipt.get_or_none(
                tenant_id=tenant_id,
                id=exclude_finished_receipt_id,
                work_order_id=work_order_id,
                deleted_at__isnull=True,
            )
            if excluded and excluded.status in self._WO_INBOUND_RECEIPT_COUNT_STATUSES:
                received -= float(excluded.total_quantity or 0)

        if exclude_semi_receipt_id:
            from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt

            excluded = await SemiFinishedGoodsReceipt.get_or_none(
                tenant_id=tenant_id,
                id=exclude_semi_receipt_id,
                work_order_id=work_order_id,
                deleted_at__isnull=True,
            )
            if excluded and excluded.status in self._WO_INBOUND_RECEIPT_COUNT_STATUSES:
                received -= float(excluded.total_quantity or 0)

        received = max(0.0, received)
        from apps.kuaizhizao.utils.over_qty_tolerance import (
            OverQtyToleranceResolver,
            max_allowed,
        )

        tolerance_resolver = OverQtyToleranceResolver(tenant_id)
        receipt_pct = await tolerance_resolver.resolve_over_receipt_pct(int(work_order.product_id))
        max_with_tolerance = float(
            max_allowed(Decimal(str(max_qty)), receipt_pct)
        )
        pending = max(0.0, max_with_tolerance - received)
        # FQC 合格余量只约束「确认入库」，不得夹死待入库单可创建额度（末道自动入库/工单下推建单）。
        fqc_qualified_remaining: Optional[float] = None
        from apps.kuaizhizao.services.inspection_policy_service import (
            get_fqc_inbound_remaining_quantity,
            resolve_inspection_policy,
        )

        eff, _, _ = await resolve_inspection_policy(
            tenant_id, "fqc", material_id=int(work_order.product_id)
        )
        if eff != "none":
            fqc_remaining = await get_fqc_inbound_remaining_quantity(
                tenant_id,
                work_order_id,
                int(work_order.product_id),
                exclude_receipt_id=exclude_finished_receipt_id,
            )
            fqc_qualified_remaining = float(fqc_remaining)

        return {
            "planned": planned,
            "max_quantity": max_with_tolerance,
            "over_receipt_tolerance_pct": float(receipt_pct),
            "received": received,
            "pending": pending,
            "fqc_qualified_remaining": fqc_qualified_remaining,
        }

    async def _assert_work_order_inbound_quantity(
        self,
        tenant_id: int,
        work_order_id: int,
        receipt_quantity: float,
        *,
        exclude_finished_receipt_id: Optional[int] = None,
        exclude_semi_receipt_id: Optional[int] = None,
    ) -> float:
        """校验工单本次入库数量不超过可入库余量。"""
        qty = float(receipt_quantity or 0)
        if qty <= 0:
            raise ValidationError("入库数量必须大于0")

        quota = await self._get_work_order_inbound_quota(
            tenant_id,
            work_order_id,
            exclude_finished_receipt_id=exclude_finished_receipt_id,
            exclude_semi_receipt_id=exclude_semi_receipt_id,
        )
        pending = quota["pending"]
        if pending <= 0:
            raise BusinessLogicError(
                f"工单可入库数量已用尽（计划 {quota['planned']}，已入库 {quota['received']}），无法再次下推入库"
            )
        if qty > pending + 1e-9:
            raise ValidationError(
                f"入库数量 {qty} 超过可入库数量 {pending}（上限 {quota['max_quantity']}，已入库 {quota['received']}）"
            )
        return pending

    async def _resolve_work_order_suggested_receipt_quantity(
        self,
        tenant_id: int,
        work_order_id: int,
        receipt_quantity: Optional[float] = None,
        *,
        strict: bool = True,
    ) -> float:
        """
        解析建议入库数量。

        - strict=True（一键入库等）：缺质检/末道已审报工时抛错
        - strict=False（取单预览）：返回 0，由前端让用户手工填数量
        """
        from apps.kuaizhizao.models.reporting_record import ReportingRecord
        from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
        from apps.kuaizhizao.services.inspection_policy_service import (
            get_fqc_inbound_remaining_quantity,
            resolve_inspection_policy,
            sum_fqc_inbound_qualified_quantity,
        )
        from apps.kuaizhizao.models.work_order import WorkOrder

        if receipt_quantity is not None:
            return float(receipt_quantity)

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id, id=work_order_id, deleted_at__isnull=True
        )
        if work_order:
            eff, _, _ = await resolve_inspection_policy(
                tenant_id, "fqc", material_id=int(work_order.product_id)
            )
            if eff != "none":
                fqc_total = await sum_fqc_inbound_qualified_quantity(
                    tenant_id, work_order_id, int(work_order.product_id)
                )
                if fqc_total > 0:
                    remaining = await get_fqc_inbound_remaining_quantity(
                        tenant_id, work_order_id, int(work_order.product_id)
                    )
                    if remaining > 0:
                        return float(remaining)
                    if not strict:
                        return 0.0
                    raise ValidationError("成品检验合格数量已全部入库，无法再次入库")

        from apps.kuaizhizao.models.finished_goods_inspection import FinishedGoodsInspection

        cumulative: Optional[float] = None
        qc_records = await FinishedGoodsInspection.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            quality_status="合格",
        ).all()
        if qc_records:
            total_qc_qualified = sum(float(qc.qualified_quantity or 0) for qc in qc_records)
            if total_qc_qualified > 0:
                cumulative = total_qc_qualified

        if cumulative is None:
            operations = await WorkOrderOperation.filter(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                deleted_at__isnull=True,
            ).all()
            if not operations:
                if not strict:
                    return 0.0
                raise ValidationError("工单无工序记录，无法自动获取入库数量")

            last_op = max(operations, key=lambda op: (op.sequence or 0, op.id or 0))
            lo_q = float(last_op.qualified_quantity or 0)
            if lo_q > 0:
                cumulative = lo_q
            else:
                reporting_records = await ReportingRecord.filter(
                    tenant_id=tenant_id,
                    work_order_id=work_order_id,
                    operation_id=last_op.operation_id,
                    status="approved",
                    deleted_at__isnull=True,
                ).all()
                if not reporting_records:
                    if not strict:
                        return 0.0
                    raise ValidationError(
                        "工单没有质检合格记录，且末道工序无已审核报工记录，无法自动获取入库数量"
                    )
                total_qualified = sum(
                    float(record.qualified_quantity or 0) for record in reporting_records
                )
                if total_qualified <= 0:
                    if not strict:
                        return 0.0
                    raise ValidationError("末道工序报工合格数量为0，无法创建入库单")
                cumulative = total_qualified

        # 累计合格/报工须扣已下推入库，分批入库时建议量才是「本批可下推」
        received = await self._sum_work_order_inbound_quantity(tenant_id, work_order_id)
        remaining = max(0.0, float(cumulative) - float(received))
        if remaining <= 0:
            if not strict:
                return 0.0
            raise ValidationError("合格/报工数量已全部入库，无法再次入库")
        return remaining

    async def _resolve_work_order_inbound_preview_quantities(
        self,
        tenant_id: int,
        work_order_id: int,
        work_order: Any,
        quota: Dict[str, Any],
        suggested: float,
    ) -> tuple[float, float, float, float]:
        """
        解析工单入库预览数量。

        - 可下推（创建待入库单）按计划余量 ∩ 建议余量（报工/已有 FQC 合格余量），不因「尚未 FQC」清零。
        - 启用 FQC 且已有合格数时：数量列优先展示累计合格；确认入库仍另受 FQC 余量约束。
        - `suggested` 来自 `_resolve_work_order_suggested_receipt_quantity`（已扣已入库）。
        """
        from apps.kuaizhizao.services.inspection_policy_service import (
            resolve_inspection_policy,
            sum_fqc_inbound_qualified_quantity,
        )

        planned = float(work_order.quantity or 0)
        received = float(quota["received"])
        pending = float(quota["pending"])

        remaining_suggested = max(0.0, float(suggested)) if suggested > 0 else 0.0
        effective_pending = (
            min(pending, remaining_suggested) if remaining_suggested > 0 else pending
        )

        eff, _, _ = await resolve_inspection_policy(
            tenant_id, "fqc", material_id=int(work_order.product_id)
        )
        if eff != "none":
            qualified_total = float(
                await sum_fqc_inbound_qualified_quantity(
                    tenant_id,
                    work_order_id,
                    int(work_order.product_id),
                )
            )
            if qualified_total > 0:
                reference_qty = qualified_total
            else:
                reference_qty = (
                    remaining_suggested + received if remaining_suggested > 0 else planned
                )
        else:
            # 展示累计产出（已下推 + 本批可下推），与「数量 / 已下推 / 可下推」三列语义一致
            reference_qty = (
                remaining_suggested + received if remaining_suggested > 0 else planned
            )

        receipt_qty = effective_pending if effective_pending > 0 else 0.0
        return reference_qty, received, effective_pending, receipt_qty

    async def get_work_order_inbound_preview(
        self,
        tenant_id: int,
        work_order_id: int,
    ):
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.schemas.warehouse import InboundCreatePreviewLine, WorkOrderInboundPreviewResponse
        from apps.kuaizhizao.services.work_order_inbound_bom_role import is_semi_finished_product_by_bom_role
        from apps.master_data.models.material import Material

        from apps.kuaizhizao.services.document_action_policy.work_order import (
            assert_work_order_capability,
        )

        work_order = await WorkOrder.get_or_none(tenant_id=tenant_id, id=work_order_id)
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")
        assert_work_order_capability(work_order, "push_finished_goods_receipt")

        is_semi = await is_semi_finished_product_by_bom_role(tenant_id, work_order.product_id)
        if is_semi:
            from apps.kuaizhizao.services.semi_finished_goods_receipt_service import SemiFinishedGoodsReceiptService

            return await SemiFinishedGoodsReceiptService().get_work_order_inbound_preview(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
            )

        quota = await self._get_work_order_inbound_quota(tenant_id, work_order_id)
        pending = float(quota["pending"])
        suggested = await self._resolve_work_order_suggested_receipt_quantity(
            tenant_id, work_order_id, strict=False
        )
        reference_qty, received, effective_pending, receipt_qty = (
            await self._resolve_work_order_inbound_preview_quantities(
                tenant_id,
                work_order_id,
                work_order,
                quota,
                suggested,
            )
        )
        hint = None
        fqc_rem = quota.get("fqc_qualified_remaining")
        if pending <= 0:
            hint = "工单可入库数量已用尽，无法再取单入库"
        elif effective_pending <= 0 and suggested <= 0:
            hint = "暂无质检合格或末道已审报工数量，请手工填写入库数量"
        elif fqc_rem is not None and float(fqc_rem) <= 0:
            hint = f"可创建待入库单（最多 {effective_pending}）；须先完成成品检验后才能确认入库"
        elif fqc_rem is not None:
            confirmable = min(effective_pending, float(fqc_rem))
            hint = f"可创建待入库单（最多 {effective_pending}）；确认入库须 FQC 合格剩余 {confirmable}"

        material = await Material.get_or_none(
            tenant_id=tenant_id,
            id=work_order.product_id,
            deleted_at__isnull=True,
        )
        material_unit = await _canonical_material_unit(tenant_id, material=material)
        line = InboundCreatePreviewLine(
            material_id=int(work_order.product_id),
            material_code=(getattr(material, "main_code", None) or getattr(material, "code", None) or work_order.product_code or ""),
            material_name=(getattr(material, "name", None) or work_order.product_name or ""),
            material_spec=getattr(material, "specification", None) or getattr(work_order, "product_spec", None),
            material_unit=material_unit,
            source_doc_quantity=reference_qty,
            source_received_quantity=received,
            source_pending_quantity=effective_pending,
            receipt_quantity=receipt_qty,
        )
        return WorkOrderInboundPreviewResponse(
            work_order_id=work_order_id,
            work_order_code=work_order.code or str(work_order_id),
            inbound_doc_kind="finished_goods",
            lines=[line],
            message=hint,
        )

    async def quick_receipt_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        created_by: int,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        receipt_quantity: Optional[float] = None,
        receipt_code: Optional[str] = None,
    ) -> FinishedGoodsReceiptResponse:
        """
        一键入库：从工单下推，根据报工记录自动生成入库单
        
        Args:
            tenant_id: 租户ID
            work_order_id: 工单ID
            created_by: 创建人ID
            warehouse_id: 仓库ID（可选，如果不提供则使用物料默认仓库）
            warehouse_name: 仓库名称（可选）
            receipt_quantity: 入库数量（可选，如果不提供则优先质检合格数，否则使用末道工序合格数量）
            
        Returns:
            FinishedGoodsReceiptResponse: 创建的成品入库单
            
        Raises:
            NotFoundError: 工单不存在
            ValidationError: 数据验证失败
        """
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.models.reporting_record import ReportingRecord
        from apps.kuaizhizao.models.finished_goods_receipt_item import FinishedGoodsReceiptItem
        from decimal import Decimal
        from apps.kuaizhizao.services.work_order_inbound_bom_role import (
            is_semi_finished_product_by_bom_role,
        )

        work_order = await WorkOrder.get_or_none(tenant_id=tenant_id, id=work_order_id)
        if not work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")
        if await is_semi_finished_product_by_bom_role(tenant_id, work_order.product_id):
            from apps.kuaizhizao.services.semi_finished_goods_receipt_service import (
                SemiFinishedGoodsReceiptService,
            )

            semi = await SemiFinishedGoodsReceiptService().quick_receipt_from_work_order(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                created_by=created_by,
                warehouse_id=warehouse_id,
                warehouse_name=warehouse_name,
                receipt_quantity=receipt_quantity,
                receipt_code=receipt_code,
            )
            payload = semi.model_dump()
            payload["inbound_doc_kind"] = "semi_finished_goods"
            return FinishedGoodsReceiptResponse.model_validate(payload)

        async with in_transaction():
            # 1. 获取工单信息（成品入库路径）
            
            # 检查工单状态（库内工单状态为英文枚举，兼容历史中文）
            if work_order.status not in ("in_progress", "completed", "进行中", "已完成"):
                raise BusinessLogicError(f"工单状态为 {work_order.status}，无法创建入库单")
            
            # 2. 获取入库数量（优先从成品检验单获取合格数量）
            receipt_quantity = await self._resolve_work_order_suggested_receipt_quantity(
                tenant_id=tenant_id,
                work_order_id=work_order_id,
                receipt_quantity=receipt_quantity,
            )
            await self._assert_work_order_inbound_quantity(
                tenant_id,
                work_order_id,
                receipt_quantity,
            )
            
            # 3. 获取仓库信息（如果未指定：按工单工作中心/车间/普通仓解析）
            if not warehouse_id:
                resolved = await self.resolve_default_inbound_warehouse_for_work_order(
                    tenant_id=tenant_id,
                    work_order=work_order,
                )
                if not resolved:
                    raise ValidationError(
                        "请指定入库仓库，或在主数据中维护与工单工作中心/车间关联的启用仓库"
                    )
                warehouse_id, warehouse_name = resolved[0], resolved[1]
            
            # 4. 生成入库单编码
            if receipt_code:
                code = receipt_code
            else:
                today = today_site_str()
                code = await self.generate_code(tenant_id, "FINISHED_GOODS_RECEIPT_CODE", prefix=f"FG{today}")
            
            # 5. 创建成品入库单
            receipt = await FinishedGoodsReceipt.create(
                tenant_id=tenant_id,
                receipt_code=code,
                work_order_id=work_order_id,
                work_order_code=work_order.code,
                sales_order_id=work_order.sales_order_id,
                sales_order_code=work_order.sales_order_code,
                warehouse_id=warehouse_id,
                warehouse_name=warehouse_name or '',
                status='待入库',
                total_quantity=Decimal(str(receipt_quantity)),
                created_by=created_by,
                updated_by=created_by
            )
            
            # 6. 创建入库单明细（优先继承工单批号/序列号，无值再按规则生成）
            from apps.master_data.models.material import Material
            from apps.kuaizhizao.services.work_order_tracking_service import WorkOrderTrackingService
            from apps.kuaizhizao.services.batch_serial_helper import (
                ensure_batch_no_for_item,
                ensure_serial_nos_for_item,
            )

            batch_number = WorkOrderTrackingService.effective_batch_no(work_order)
            serial_numbers: Optional[List[str]] = None
            effective_serial = WorkOrderTrackingService.effective_serial_no(work_order)
            if effective_serial:
                serial_numbers = [effective_serial]

            material = await Material.get_or_none(
                tenant_id=tenant_id,
                id=work_order.product_id,
                deleted_at__isnull=True,
            )
            if material:
                class _ItemData:
                    pass
                item_data = _ItemData()
                item_data.batch_number = batch_number
                item_data.serial_numbers = serial_numbers
                if not batch_number:
                    batch_number = await ensure_batch_no_for_item(
                        tenant_id=tenant_id,
                        material=material,
                        item_data=item_data,
                        supplier_code=None,
                    )
                if material.serial_managed and not serial_numbers:
                    serial_numbers = await ensure_serial_nos_for_item(
                        tenant_id=tenant_id,
                        material=material,
                        item_data=item_data,
                        count=1,
                    )
            material_unit = await _canonical_material_unit(
                tenant_id, material=material
            )
            from apps.master_data.services.material_batch_service import MaterialBatchService

            item_expiry_date = None
            if material:
                item_expiry_date = MaterialBatchService.resolve_inbound_item_expiry_date(
                    material=material,
                    production_date=to_site_date(resolve_business_datetime()),
                    explicit_expiry=None,
                )
            await FinishedGoodsReceiptItem.create(
                tenant_id=tenant_id,
                receipt_id=receipt.id,
                material_id=work_order.product_id,
                material_code=work_order.product_code,
                material_name=work_order.product_name,
                material_unit=material_unit,
                receipt_quantity=Decimal(str(receipt_quantity)),
                qualified_quantity=Decimal(str(receipt_quantity)),
                unqualified_quantity=Decimal('0'),
                batch_number=batch_number,
                serial_numbers=serial_numbers,
                expiry_date=item_expiry_date,
                status='待入库'
            )

            # 建立工单→成品入库 的 DocumentRelation（支持单据追溯）
            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                rel_svc = DocumentRelationNewService()
                await rel_svc.create_relation(
                    tenant_id=tenant_id,
                    relation_data=DocumentRelationCreate(
                        source_type="work_order",
                        source_id=work_order_id,
                        source_code=work_order.code,
                        source_name=work_order.name,
                        target_type="finished_goods_receipt",
                        target_id=receipt.id,
                        target_code=receipt.receipt_code,
                        target_name=None,
                        relation_type="source",
                        relation_mode="push",
                        relation_desc="工单一键入库创建成品入库单",
                    ),
                    created_by=created_by,
                )
            except Exception as e:
                logger.warning("建立工单→成品入库 单据关联失败: %s", e)
            
            return FinishedGoodsReceiptResponse.model_validate(receipt)
    
    async def batch_receipt_from_work_orders(
        self,
        tenant_id: int,
        work_order_ids: List[int],
        created_by: int,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        receipt_code: Optional[str] = None,
        receipt_quantity: Optional[float] = None,
    ) -> List[FinishedGoodsReceiptResponse]:
        """
        批量入库：从多个工单下推，批量创建入库单
        
        Args:
            tenant_id: 租户ID
            work_order_ids: 工单ID列表
            created_by: 创建人ID
            warehouse_id: 仓库ID（可选）
            warehouse_name: 仓库名称（可选）
            
        Returns:
            List[FinishedGoodsReceiptResponse]: 创建的成品入库单列表
        """
        results = []
        for work_order_id in work_order_ids:
            try:
                receipt = await self.quick_receipt_from_work_order(
                    tenant_id=tenant_id,
                    work_order_id=work_order_id,
                    created_by=created_by,
                    warehouse_id=warehouse_id,
                    warehouse_name=warehouse_name,
                    receipt_code=receipt_code if len(work_order_ids) == 1 else None,
                    receipt_quantity=receipt_quantity if len(work_order_ids) == 1 else None,
                )
                results.append(receipt)
            except Exception as e:
                logger.error(f"批量入库失败，工单ID: {work_order_id}, 错误: {str(e)}")
                # 继续处理其他工单，不中断整个流程
                continue
        
        return results


class _SkipAutoReceivableOnConfirm(Exception):
    """出库确认流程内：跳过自动生成应收，仍须走确认收尾（无感外推等）。"""


class SalesDeliveryService(AppBaseService[SalesDelivery]):
    """销售出库单服务"""

    def __init__(self):
        super().__init__(SalesDelivery)
        self.business_config_service = BusinessConfigService()

    async def _finish_sales_delivery_confirm_with_silent_push(
        self,
        tenant_id: int,
        confirmed_by: int,
        delivery_id: int,
        response: SalesDeliveryResponse,
    ) -> SalesDeliveryResponse:
        from core.services.integration.document_push_silent import maybe_silent_push_after_audit

        try:
            push_error = await maybe_silent_push_after_audit(
                tenant_id=tenant_id,
                user_id=confirmed_by,
                entity_type="sales_delivery",
                entity_id=delivery_id,
                action="confirm",
            )
        except Exception as push_exc:
            logger.warning(
                "销售出库单 %s 确认后无感外推异常（不影响出库过账）: %s",
                getattr(response, "delivery_code", delivery_id),
                push_exc,
            )
            push_error = str(push_exc).strip() or push_exc.__class__.__name__
        if push_error:
            return response.model_copy(
                update={"external_push_message": f"推送金蝶失败：{push_error}"}
            )
        return response

    async def create_sales_delivery(
        self,
        tenant_id: int,
        delivery_data: SalesDeliveryCreate,
        created_by: int,
        *,
        require_batch_serial_on_create: bool = True,
    ) -> SalesDeliveryResponse:
        """创建销售出库单

        require_batch_serial_on_create:
            为 False 时跳过明细上的批号/序列号策略校验（如发货通知「通知仓库」下推出库单，
            批号在仓库「确认出库」前补录）。HTTP 创建接口始终为默认 True。
            此时即使开启「自动出库」也不会在创建后立即 confirm，否则会因无批号再次失败。
        """
        # 1. 检查模块是否启用
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "sales_delivery")
        if not is_enabled:
            raise BusinessLogicError("销售发货模块未启用，无法创建出库单")
        if await self.business_config_service.require_shipment_notice_before_delivery(tenant_id):
            items = list(getattr(delivery_data, "items", None) or [])
            if not items:
                raise BusinessLogicError(
                    "当前组织要求先发货通知后出库，请从发货通知下推或加载生成出库单"
                )
            missing_sn = [
                item
                for item in items
                if not getattr(item, "shipment_notice_item_id", None)
            ]
            if missing_sn:
                raise BusinessLogicError(
                    "当前组织要求先发货通知后出库，出库明细须关联发货通知行，请从发货通知下推或加载"
                )
        location_required, _warehouse_auto_outbound = await _get_warehouse_policy_flags(tenant_id)
        auto_confirm_sales_delivery = await self.business_config_service.auto_confirm_sales_delivery(
            tenant_id
        )
        created_delivery_id: Optional[int] = None

        # 发货通知「通知仓库」等外层可能已开事务：复用外层，避免 Nested 死锁
        async with reuse_or_begin_transaction():
            user_info = await self.get_user_info(created_by)
            
            # 保存只落待出库草稿；提交 / 提交审核另走 commit 与 for_review
            initial_status = "待出库"
            initial_review_status = "草稿"
            
            # 如果未提供delivery_code，则自动生成
            if delivery_data.delivery_code:
                code = delivery_data.delivery_code
            else:
                today = today_site_str()
                code = await self.generate_code(tenant_id, "SALES_DELIVERY_CODE", prefix=f"SD{today}")

            # 从delivery_data中提取items（如果存在）
            items = getattr(delivery_data, 'items', None) or []
            
            # 计算总数量和总金额
            total_quantity = sum(item.delivery_quantity for item in items) if items else 0
            total_amount = sum(item.total_amount for item in items) if items else 0

            # MTS模式下，sales_order_id可以为None（销售出库与需求关联功能增强）
            sales_order_id = delivery_data.sales_order_id if delivery_data.sales_order_id and delivery_data.sales_order_id > 0 else None
            sales_order_code = delivery_data.sales_order_code if sales_order_id else None
            
            # 销售预测信息（MTS模式）（销售出库与需求关联功能增强）
            sales_forecast_id = getattr(delivery_data, 'sales_forecast_id', None)
            sales_forecast_code = getattr(delivery_data, 'sales_forecast_code', None)
            
            # 统一需求关联（销售出库与需求关联功能增强）
            demand_id = getattr(delivery_data, 'demand_id', None)
            demand_code = getattr(delivery_data, 'demand_code', None)
            demand_type = getattr(delivery_data, 'demand_type', None)
            
            # 如果提供了demand_id但没有demand_type，根据sales_order_id或sales_forecast_id判断
            if demand_id and not demand_type:
                if sales_order_id:
                    demand_type = "sales_order"
                elif sales_forecast_id:
                    demand_type = "sales_forecast"

            from apps.kuaizhizao.utils.sales_order_currency_carry import (
                currency_fields_for_sales_doc,
                resolve_sales_order_currency_for_tenant,
            )

            fields_set = getattr(delivery_data, "model_fields_set", set()) or set()
            provided_code = (
                getattr(delivery_data, "currency_code", None)
                if "currency_code" in fields_set
                else None
            )
            provided_rate = (
                getattr(delivery_data, "exchange_rate", None)
                if "exchange_rate" in fields_set
                else None
            )
            if provided_code and str(provided_code).strip():
                so_currency = currency_fields_for_sales_doc(
                    None,
                    override_code=provided_code,
                    override_rate=provided_rate,
                )
            else:
                code_rate = await resolve_sales_order_currency_for_tenant(
                    tenant_id, sales_order_id
                )
                so_currency = {
                    "currency_code": code_rate[0],
                    "exchange_rate": provided_rate if provided_rate is not None else code_rate[1],
                }

            from apps.kuaizhizao.models.sales_order import SalesOrder
            from apps.kuaizhizao.services.document_recognition import resolve_revenue_for_downstream

            upstream_so = None
            if sales_order_id:
                upstream_so = await SalesOrder.get_or_none(tenant_id=tenant_id, id=sales_order_id)
            rev_fields_set = getattr(delivery_data, "model_fields_set", set()) or set()
            provided_rev = (
                getattr(delivery_data, "revenue_recognition", None)
                if "revenue_recognition" in rev_fields_set
                else None
            )
            delivery_revenue_recognition = await resolve_revenue_for_downstream(
                tenant_id,
                delivery_data.customer_id,
                upstream=upstream_so,
                provided=provided_rev,
            )
            from apps.kuaizhizao.constants.price_type import normalize_price_type
            from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

            if "price_type" in rev_fields_set and getattr(delivery_data, "price_type", None):
                delivery_price_type = normalize_price_type(delivery_data.price_type)
            elif upstream_so is not None:
                delivery_price_type = normalize_price_type(getattr(upstream_so, "price_type", None))
            else:
                delivery_price_type = normalize_price_type(None)
            for item in items:
                item.total_amount = float(
                    stored_sales_line_amount(
                        item.delivery_quantity,
                        item.unit_price,
                        getattr(item, "tax_rate", 0) or 0,
                        delivery_price_type,
                        is_gift=bool(getattr(item, "is_gift", False)),
                    )
                )
            total_quantity = sum(item.delivery_quantity for item in items) if items else 0
            total_amount = sum(item.total_amount for item in items) if items else 0
            
            delivery = await SalesDelivery.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                delivery_code=code,
                sales_order_id=sales_order_id,
                sales_order_code=sales_order_code or "",
                sales_forecast_id=sales_forecast_id,
                sales_forecast_code=sales_forecast_code or "",
                demand_id=demand_id,
                demand_code=demand_code or "",
                demand_type=demand_type,
                customer_id=delivery_data.customer_id,
                customer_name=delivery_data.customer_name,
                revenue_recognition=delivery_revenue_recognition,
                warehouse_id=delivery_data.warehouse_id,
                warehouse_name=delivery_data.warehouse_name,
                delivery_time=coerce_business_datetime_to_utc(delivery_data.delivery_time),
                deliverer_id=delivery_data.deliverer_id,
                deliverer_name=delivery_data.deliverer_name,
                reviewer_id=delivery_data.reviewer_id,
                reviewer_name=delivery_data.reviewer_name,
                review_time=delivery_data.review_time,
                review_status=initial_review_status,
                review_remarks=delivery_data.review_remarks,
                status=initial_status,
                total_quantity=total_quantity,
                total_amount=total_amount,
                price_type=delivery_price_type,
                currency_code=so_currency["currency_code"],
                exchange_rate=so_currency["exchange_rate"],
                shipping_method=delivery_data.shipping_method,
                tracking_number=delivery_data.tracking_number,
                shipping_address=getattr(delivery_data, 'shipping_address', None),
                notes=delivery_data.notes,
                created_by=user_info.get("id"),
                created_by_name=user_info.get("name", ""),
                updated_by=user_info.get("id"),
                updated_by_name=user_info.get("name", ""),
            )
            
            # 创建出库单明细：物料、来源行、仓库名、批号策略各查一次，再整批插入
            if items:
                from apps.master_data.models.material import Material
                from apps.master_data.models.warehouse import Warehouse
                from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
                from apps.kuaizhizao.utils.document_line_material_snapshot import (
                    partner_snapshot_fields_from_source_line,
                )

                material_ids = list({
                    int(item_data.material_id)
                    for item_data in items
                    if getattr(item_data, "material_id", None)
                })
                materials = (
                    await Material.filter(tenant_id=tenant_id, id__in=material_ids).all()
                    if material_ids
                    else []
                )
                material_by_id = {int(m.id): m for m in materials}

                sn_line_ids = list({
                    int(getattr(item_data, "shipment_notice_item_id"))
                    for item_data in items
                    if getattr(item_data, "shipment_notice_item_id", None)
                })
                so_line_ids = list({
                    int(getattr(item_data, "sales_order_item_id"))
                    for item_data in items
                    if getattr(item_data, "sales_order_item_id", None)
                    and not getattr(item_data, "shipment_notice_item_id", None)
                })
                sn_by_id = {
                    int(row.id): row
                    for row in (
                        await ShipmentNoticeItem.filter(
                            tenant_id=tenant_id, id__in=sn_line_ids
                        ).all()
                        if sn_line_ids
                        else []
                    )
                }
                so_by_id = {
                    int(row.id): row
                    for row in (
                        await SalesOrderItem.filter(
                            tenant_id=tenant_id, id__in=so_line_ids
                        ).all()
                        if so_line_ids
                        else []
                    )
                }

                warehouse_params = None
                if require_batch_serial_on_create:
                    biz_cfg = await self.business_config_service.get_business_config(tenant_id)
                    warehouse_params = (biz_cfg.get("parameters") or {}).get("warehouse") or {}

                missing_wh_ids: set[int] = set()
                for item_data in items:
                    line_wh_id = getattr(item_data, "warehouse_id", None)
                    if line_wh_id is None or int(line_wh_id or 0) <= 0:
                        line_wh_id = delivery_data.warehouse_id
                    line_wh_name = (
                        str(getattr(item_data, "warehouse_name", None) or "").strip()
                        or str(delivery_data.warehouse_name or "").strip()
                    )
                    if line_wh_id and not line_wh_name:
                        missing_wh_ids.add(int(line_wh_id))
                wh_name_by_id: Dict[int, str] = {}
                if missing_wh_ids:
                    wh_rows = await Warehouse.filter(
                        tenant_id=tenant_id,
                        id__in=list(missing_wh_ids),
                        is_active=True,
                        deleted_at__isnull=True,
                    ).all()
                    wh_name_by_id = {
                        int(wh.id): str(getattr(wh, "name", "") or "").strip()
                        for wh in wh_rows
                    }

                line_rows: List[SalesDeliveryItem] = []
                for item_data in items:
                    material = material_by_id.get(int(item_data.material_id))
                    if not material:
                        raise ValidationError(f"物料不存在: {item_data.material_id}")
                    batch_number = getattr(item_data, "batch_number", None)
                    serial_numbers = getattr(item_data, "serial_numbers", None)
                    if require_batch_serial_on_create:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=material,
                            batch_number=batch_number,
                            serial_numbers=serial_numbers,
                            quantity=getattr(item_data, "delivery_quantity", None),
                            scene="销售出库",
                            warehouse_params=warehouse_params,
                        )
                    material_code, material_name, material_unit, material_spec = (
                        _resolve_material_snapshot_fields(material, item_data)
                    )
                    if not material_code or not material_name:
                        raise ValidationError(
                            f"物料 {item_data.material_id} 缺少编码或名称，无法创建销售出库明细"
                        )
                    line_wh_id = getattr(item_data, "warehouse_id", None)
                    if line_wh_id is None or int(line_wh_id or 0) <= 0:
                        line_wh_id = delivery_data.warehouse_id
                    resolved_loc_id = getattr(item_data, "location_id", None)
                    resolved_loc_code = getattr(item_data, "location_code", None)
                    # 发货通知「通知仓库」等下推待出库：库位与批号同在确认出库前补录
                    if require_batch_serial_on_create:
                        resolved_loc_id, resolved_loc_code = await _resolve_line_location_pair(
                            tenant_id,
                            warehouse_id=line_wh_id,
                            location_id=resolved_loc_id,
                            location_code=resolved_loc_code,
                            material_label=material_name or material_code,
                            direction_label="出库",
                        )
                        _validate_location_if_required(
                            location_required=location_required,
                            location_id=resolved_loc_id,
                            location_code=resolved_loc_code,
                            scene="销售出库",
                            material_label=material_name or material_code,
                        )

                    if serial_numbers and isinstance(serial_numbers, list):
                        serial_numbers_json = json.dumps(serial_numbers)
                    elif serial_numbers:
                        serial_numbers_json = serial_numbers if isinstance(serial_numbers, str) else None
                    else:
                        serial_numbers_json = None

                    item_demand_id = getattr(item_data, "demand_id", None) or demand_id
                    demand_item_id = getattr(item_data, "demand_item_id", None)
                    so_line_id = getattr(item_data, "sales_order_item_id", None)
                    sn_line_id = getattr(item_data, "shipment_notice_item_id", None)
                    line_snap: Dict[str, Optional[str]] = {}
                    if sn_line_id:
                        sn_it = sn_by_id.get(int(sn_line_id))
                        if sn_it:
                            line_snap = partner_snapshot_fields_from_source_line(sn_it)
                    elif so_line_id:
                        so_it = so_by_id.get(int(so_line_id))
                        if so_it:
                            line_snap = partner_snapshot_fields_from_source_line(so_it)
                    line_wh_name = (
                        str(getattr(item_data, "warehouse_name", None) or "").strip()
                        or str(delivery_data.warehouse_name or "").strip()
                        or None
                    )
                    if line_wh_id and not line_wh_name:
                        line_wh_name = wh_name_by_id.get(int(line_wh_id)) or ""
                        if not line_wh_name:
                            raise ValidationError(f"仓库不存在或未启用: {int(line_wh_id)}")
                    line_rows.append(
                        SalesDeliveryItem(
                            tenant_id=tenant_id,
                            delivery_id=delivery.id,
                            sales_order_item_id=int(so_line_id) if so_line_id else None,
                            shipment_notice_item_id=int(sn_line_id) if sn_line_id else None,
                            material_id=item_data.material_id,
                            material_code=material_code,
                            material_name=material_name,
                            material_spec=material_spec
                            if material_spec is not None
                            else getattr(item_data, "material_spec", None),
                            material_unit=material_unit,
                            **line_snap,
                            delivery_quantity=item_data.delivery_quantity,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            unit_price=item_data.unit_price,
                            tax_rate=getattr(item_data, "tax_rate", 0) or 0,
                            total_amount=item_data.total_amount,
                            warehouse_id=int(line_wh_id) if line_wh_id else None,
                            warehouse_name=line_wh_name,
                            location_id=resolved_loc_id,
                            location_code=resolved_loc_code,
                            batch_number=getattr(item_data, "batch_number", None),
                            expiry_date=getattr(item_data, "expiry_date", None),
                            serial_numbers=serial_numbers_json,
                            demand_id=item_demand_id,
                            demand_item_id=demand_item_id,
                            status=getattr(item_data, "status", "待出库"),
                            delivery_time=getattr(item_data, "delivery_time", None),
                            notes=getattr(item_data, "notes", None),
                            is_gift=bool(getattr(item_data, "is_gift", False)),
                            gift_ref_unit_price=getattr(item_data, "gift_ref_unit_price", None),
                        )
                    )
                await SalesDeliveryItem.bulk_create(line_rows)

            # 建立销售订单→销售出库 的 DocumentRelation
            if sales_order_id:
                try:
                    from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
                    from apps.kuaizhizao.models.sales_order import SalesOrder

                    so = await SalesOrder.get_or_none(tenant_id=tenant_id, id=sales_order_id, deleted_at__isnull=True)
                    if so:
                        rel_svc = DocumentRelationNewService()
                        await rel_svc.create_relation(
                            tenant_id=tenant_id,
                            relation_data=DocumentRelationCreate(
                                source_type="sales_order",
                                source_id=sales_order_id,
                                source_code=so.order_code,
                                source_name=so.order_code,
                                target_type="sales_delivery",
                                target_id=delivery.id,
                                target_code=delivery.delivery_code,
                                target_name=None,
                                relation_type="source",
                                relation_mode="push",
                                relation_desc="销售订单创建销售出库单",
                            ),
                            created_by=created_by,
                        )
                except Exception as e:
                    logger.warning("建立销售订单→销售出库 单据关联失败: %s", e)

            # 建立销售预测→销售出库 的 DocumentRelation（MTS 模式）
            if sales_forecast_id:
                try:
                    from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
                    from apps.kuaizhizao.models.sales_forecast import SalesForecast

                    sf = await SalesForecast.get_or_none(tenant_id=tenant_id, id=sales_forecast_id, deleted_at__isnull=True)
                    if sf:
                        rel_svc = DocumentRelationNewService()
                        await rel_svc.create_relation(
                            tenant_id=tenant_id,
                            relation_data=DocumentRelationCreate(
                                source_type="sales_forecast",
                                source_id=sales_forecast_id,
                                source_code=sf.forecast_code,
                                source_name=sf.forecast_name,
                                target_type="sales_delivery",
                                target_id=delivery.id,
                                target_code=delivery.delivery_code,
                                target_name=None,
                                relation_type="source",
                                relation_mode="push",
                                relation_desc="销售预测创建销售出库单",
                            ),
                            created_by=created_by,
                        )
                except Exception as e:
                    logger.warning("建立销售预测→销售出库 单据关联失败: %s", e)
            created_delivery_id = delivery.id

        if created_delivery_id:
            from apps.kuaizhizao.services.quality_automation_service import QualityAutomationService

            await QualityAutomationService().maybe_auto_create_oqc_from_sales_delivery(
                tenant_id=tenant_id,
                delivery_id=created_delivery_id,
                user_id=created_by,
            )

        # 未在创建时校验批号的单据（如发货通知下推）不能自动确认出库，否则 confirm 会因缺批号失败。
        # 确认须在建单事务提交后执行（应收生成禁止与出库主事务嵌套）；失败则清理刚建的待出库单，
        # 禁止「提示无库存/保存失败却仍残留单据」（对齐借料自动出库失败不留单的产品预期）。
        if (
            auto_confirm_sales_delivery
            and created_delivery_id
            and require_batch_serial_on_create
        ):
            delivery_obj = await SalesDelivery.get_or_none(tenant_id=tenant_id, id=created_delivery_id)
            if delivery_obj and delivery_obj.status == "待出库":
                try:
                    # 内部一键送审（免审则直接已通过），再确认出库
                    await self.submit_sales_delivery(tenant_id, created_delivery_id, created_by)
                    return await self.confirm_delivery(
                        tenant_id=tenant_id,
                        delivery_id=created_delivery_id,
                        confirmed_by=created_by,
                    )
                except Exception:
                    await self._discard_sales_delivery_after_failed_auto_confirm(
                        tenant_id=tenant_id,
                        delivery_id=created_delivery_id,
                    )
                    raise

        delivery_obj = await SalesDelivery.get(tenant_id=tenant_id, id=created_delivery_id)
        return SalesDeliveryResponse.model_validate(delivery_obj)

    async def _discard_sales_delivery_after_failed_auto_confirm(
        self,
        tenant_id: int,
        delivery_id: int,
    ) -> None:
        """自动出库确认失败后清理刚创建的待出库单（及明细、关联 OQC），避免残留幽灵单据。"""
        now = resolve_business_datetime()
        try:
            async with reuse_or_begin_transaction():
                delivery = await SalesDelivery.get_or_none(
                    tenant_id=tenant_id,
                    id=delivery_id,
                    deleted_at__isnull=True,
                )
                if not delivery:
                    return
                # 仅清理仍为待出库的建单失败产物；已部分过账则不擅自删除
                if (delivery.status or "").strip() != "待出库":
                    logger.warning(
                        "自动出库失败后跳过清理销售出库 %s：当前状态=%s",
                        delivery_id,
                        delivery.status,
                    )
                    return
                await SalesDeliveryItem.filter(
                    tenant_id=tenant_id,
                    delivery_id=delivery_id,
                    deleted_at__isnull=True,
                ).update(deleted_at=now)
                delivery.deleted_at = now
                await delivery.save(update_fields=["deleted_at"])

                # 出库侧刚自动建的 OQC 一并软删，避免检验单挂已删出库
                try:
                    from apps.kuaizhizao.models.oqc_inspection import OQCInspection

                    await OQCInspection.filter(
                        tenant_id=tenant_id,
                        source_type="sales_delivery",
                        source_id=delivery_id,
                        deleted_at__isnull=True,
                    ).update(deleted_at=now)
                except Exception as oqc_exc:
                    logger.warning(
                        "自动出库失败后清理关联 OQC 失败 delivery_id=%s: %s",
                        delivery_id,
                        oqc_exc,
                    )
            logger.info(
                "自动出库失败已清理销售出库单 delivery_id=%s code=%s",
                delivery_id,
                getattr(delivery, "delivery_code", None),
            )
        except Exception as cleanup_exc:
            logger.error(
                "自动出库失败后清理销售出库单失败 delivery_id=%s: %s",
                delivery_id,
                cleanup_exc,
            )

    async def get_sales_delivery_by_id(self, tenant_id: int, delivery_id: int) -> SalesDeliveryWithItemsResponse:
        """根据ID获取销售出库单（含明细）"""
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_outbound_hub_detail_capabilities,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_sales_delivery_lifecycle

        delivery = await SalesDelivery.get_or_none(tenant_id=tenant_id, id=delivery_id)
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        items = await SalesDeliveryItem.filter(
            tenant_id=tenant_id, delivery_id=delivery_id, deleted_at__isnull=True
        ).order_by("id").all()
        # 历史单据可能缺编码/名称快照；与其它出库详情一致，读时 hydrate 并写回
        if items:
            await _hydrate_item_material_snapshot(tenant_id, items)
        resp = SalesDeliveryWithItemsResponse.model_validate(delivery)
        resp.lifecycle = get_sales_delivery_lifecycle(delivery)
        resp.items = [_build_sales_delivery_item_response(i) for i in items]
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_record

        audit_required = await audit_enabled_for(tenant_id, "sales_delivery")
        resp = enrich_outbound_hub_detail_capabilities(
            delivery,
            resp,
            "sales_delivery",
            audit_required=audit_required,
        )
        return await enrich_record(
            tenant_id, "sales_delivery", resp, audit_enabled=audit_required
        )

    async def list_sales_deliveries(self, tenant_id: int, skip: int = 0, limit: int = 20, current_user=None, **filters):
        """获取销售出库单列表"""
        from apps.kuaizhizao.services.kuaizhizao_data_scope import (
            SALES_OUTBOUND_SCOPE_RESOURCE,
            apply_sales_order_child_list_scope,
        )
        from apps.kuaizhizao.services.warehouse_list_core import (
            SALES_DELIVERY_KEYWORD_FIELDS,
            SALES_DELIVERY_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = SalesDelivery.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        query = await apply_sales_order_child_list_scope(
            query,
            tenant_id=tenant_id,
            current_user=current_user,
            order_id_field="sales_order_id",
            orphan_resource=SALES_OUTBOUND_SCOPE_RESOURCE,
        )

        # 应用过滤条件
        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('sales_order_id'):
            query = query.filter(sales_order_id=filters['sales_order_id'])
        if filters.get('customer_id'):
            query = query.filter(customer_id=filters['customer_id'])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])
        customer_name = (filters.get("customer_name") or "").strip()
        if customer_name:
            query = query.filter(customer_name__icontains=customer_name)
        warehouse_name = (filters.get("warehouse_name") or "").strip()
        if warehouse_name:
            query = query.filter(warehouse_name__icontains=warehouse_name)
        if filters.get("total_quantity") is not None and filters.get("total_quantity") != "":
            query = query.filter(total_quantity=filters["total_quantity"])
        if filters.get("scoped_sales_order_ids") is not None:
            query = query.filter(
                Q(sales_order_id__isnull=True)
                | Q(sales_order_id__in=filters["scoped_sales_order_ids"])
            )

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=SALES_DELIVERY_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=SALES_DELIVERY_KEYWORD_FIELDS,
            doc_date_field="delivery_time",
            doc_start_date=filters.get("delivery_start_date"),
            doc_end_date=filters.get("delivery_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        deliveries = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_outbound_hub_list_capabilities,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_sales_delivery_lifecycle

        out: List[SalesDeliveryResponse] = []
        for delivery in deliveries:
            resp = SalesDeliveryResponse.model_validate(delivery)
            # 列表与详情共用生命周期计算，避免出库 Hub 列表显示「生命周期缺失」
            resp.lifecycle = get_sales_delivery_lifecycle(delivery, milestones=[])
            out.append(resp)
        delivery_ids = [int(d.id) for d in deliveries]
        item_counts = await batch_document_item_counts(
            tenant_id, SalesDeliveryItem, "delivery_id", delivery_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, SalesDeliveryItem, "delivery_id", delivery_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, SalesDeliveryItem, "delivery_id", delivery_ids
        )
        from core.services.approval.audit_record_enricher import enrich_items

        delivery_audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "sales_delivery"
        )
        from core.services.approval.audit_record_enricher import resolve_viewer_id

        rows = await enrich_items(
            tenant_id,
            "sales_delivery",
            enrich_outbound_hub_list_capabilities(
                deliveries,
                out,
                "sales_delivery",
                item_counts=item_counts,
                item_previews=item_previews,
                quantity_units=quantity_units,
                audit_required=delivery_audit_required,
            ),
            viewer_id=resolve_viewer_id(current_user),
        )
        # 附带 push_delivery_notice，供销售出库列表「下推送货单」门禁（按剩余可通知量）
        from apps.kuaizhizao.services.delivery_notice_service import DeliveryNoticeService
        from apps.kuaizhizao.services.document_action_policy.sales_delivery import (
            derive_sales_delivery_pull_capabilities,
        )

        notice_flags = await DeliveryNoticeService().batch_sales_delivery_notice_remaining_flags(
            tenant_id, delivery_ids
        )
        merged_rows: List[SalesDeliveryResponse] = []
        for delivery, row in zip(deliveries, rows):
            delivery_id = int(delivery.id)
            flags = notice_flags.get(delivery_id, {})
            has_lines = bool(flags.get("has_lines"))
            has_remaining = bool(flags.get("has_remaining"))
            pull_caps = derive_sales_delivery_pull_capabilities(
                delivery,
                has_delivery_notice=has_lines and not has_remaining,
                has_noticeable_lines=has_remaining,
            )
            hub_caps = getattr(row, "capabilities", None)
            if hub_caps is not None and hasattr(hub_caps, "model_copy"):
                row = row.model_copy(
                    update={
                        "capabilities": hub_caps.model_copy(
                            update={"push_delivery_notice": pull_caps.push_delivery_notice}
                        )
                    }
                )
            merged_rows.append(row)
        return merged_rows, total

    async def update_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        delivery_data: SalesDeliveryUpdate,
        updated_by: int,
    ) -> SalesDeliveryResponse:
        """更新销售出库单（确认出库前：表头/明细数量与批次/备注）。"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )
        from infra.services.business_config_service import BusinessConfigService

        async with in_transaction():
            delivery = await SalesDelivery.get_or_none(
                id=delivery_id,
                tenant_id=tenant_id,
                deleted_at__isnull=True,
            )
            if not delivery:
                raise NotFoundError(f"销售出库单不存在: {delivery_id}")

            audit_required = await BusinessConfigService().check_audit_required(
                tenant_id, "sales_delivery"
            )
            assert_outbound_hub_capability(
                delivery,
                "update",
                outbound_type="sales_delivery",
                audit_required=audit_required,
            )

            user_info = await self.get_user_info(updated_by)
            header_dump = delivery_data.model_dump(
                exclude_unset=True, exclude={"items", "delivery_code"}
            )
            if header_dump:
                header_dump["updated_by"] = updated_by
                header_dump["updated_by_name"] = user_info.get("name", "")
                await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                    **header_dump
                )

            if delivery_data.items is not None:
                from apps.master_data.models.material import Material

                existing = {
                    int(i.id): i
                    for i in await SalesDeliveryItem.filter(
                        tenant_id=tenant_id,
                        delivery_id=delivery_id,
                        deleted_at__isnull=True,
                    ).all()
                }
                if not delivery_data.items:
                    raise ValidationError("出库明细不能为空")
                material_ids = list(
                    {
                        int(existing[int(line.id)].material_id)
                        for line in delivery_data.items
                        if int(line.id) in existing
                    }
                )
                materials = await Material.filter(
                    tenant_id=tenant_id,
                    id__in=material_ids,
                    deleted_at__isnull=True,
                ).all() if material_ids else []
                material_by_id = {m.id: m for m in materials}
                warehouse_params = await _load_warehouse_params(tenant_id)
                for line in delivery_data.items:
                    item = existing.get(int(line.id))
                    if not item:
                        raise ValidationError(f"出库明细不存在或不属于本单: {line.id}")
                    item_updates: dict = {}
                    qty = Decimal(str(item.delivery_quantity or 0))
                    if line.delivery_quantity is not None:
                        qty = Decimal(str(line.delivery_quantity))
                        if qty <= 0:
                            raise ValidationError(
                                f"物料 {item.material_code} 出库数量须大于 0"
                            )
                        item_updates["delivery_quantity"] = qty
                    line_fields = getattr(line, "model_fields_set", set()) or set()
                    unit_price = Decimal(str(item.unit_price or 0))
                    tax_rate = Decimal(str(getattr(item, "tax_rate", 0) or 0))
                    if "unit_price" in line_fields and line.unit_price is not None:
                        unit_price = Decimal(str(line.unit_price))
                        item_updates["unit_price"] = unit_price
                    if "tax_rate" in line_fields and line.tax_rate is not None:
                        tax_rate = Decimal(str(line.tax_rate))
                        item_updates["tax_rate"] = tax_rate
                    from apps.kuaizhizao.constants.price_type import normalize_price_type
                    from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

                    item_updates["total_amount"] = stored_sales_line_amount(
                        qty,
                        unit_price,
                        tax_rate,
                        normalize_price_type(
                            header_dump.get("price_type", getattr(delivery, "price_type", None))
                        ),
                        is_gift=bool(getattr(item, "is_gift", False)),
                    )
                    if "warehouse_id" in line_fields:
                        wid = int(line.warehouse_id or 0)
                        if wid <= 0:
                            raise ValidationError(
                                f"物料 {item.material_code} 须选择出库仓库"
                            )
                        item_updates["warehouse_id"] = wid
                        item_updates["warehouse_name"] = await _resolve_warehouse_name_by_id(
                            tenant_id,
                            wid,
                            line.warehouse_name,
                        )
                    if "location_id" in line_fields:
                        if line.location_id is None or int(line.location_id) <= 0:
                            item_updates["location_id"] = None
                            item_updates["location_code"] = None
                        else:
                            item_updates["location_id"] = int(line.location_id)
                            item_updates["location_code"] = (
                                str(line.location_code or "").strip()
                                or f"库位{line.location_id}"
                            )
                    elif "location_code" in line_fields:
                        code = str(line.location_code or "").strip()
                        item_updates["location_code"] = code or None
                        if not code:
                            item_updates["location_id"] = None
                    if line.serial_numbers is not None:
                        serials = _parse_serial_numbers(line.serial_numbers)
                        item_updates["serial_numbers"] = (
                            json.dumps(serials) if serials else None
                        )
                    if line.notes is not None:
                        item_updates["notes"] = line.notes
                    item_updates.update(_document_line_dual_quantity_update_fields(line))

                    cleaned_allocs = _clean_outbound_batch_allocations(line.batch_allocations)
                    effective_serials = (
                        _parse_serial_numbers(item_updates.get("serial_numbers"))
                        if "serial_numbers" in item_updates
                        else _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    )

                    if len(cleaned_allocs) > 1:
                        if effective_serials:
                            raise BusinessLogicError(
                                f"物料 {item.material_code} 启用序列号管理时，编辑出库暂不支持同一次拆多批"
                            )
                        await self._split_sales_delivery_item_for_batch_allocations(
                            tenant_id=tenant_id,
                            delivery_id=delivery_id,
                            item=item,
                            cleaned_allocs=cleaned_allocs,
                            target_qty=qty,
                            item_update=item_updates,
                        )
                        continue

                    if cleaned_allocs:
                        item_updates["batch_number"] = cleaned_allocs[0][0]
                    elif line.batch_number is not None:
                        item_updates["batch_number"] = (
                            str(line.batch_number).strip() or None
                        )

                    mat = material_by_id.get(item.material_id)
                    effective_batch = (
                        item_updates.get("batch_number")
                        if "batch_number" in item_updates
                        else getattr(item, "batch_number", None)
                    )
                    if mat:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=mat,
                            batch_number=effective_batch,
                            serial_numbers=effective_serials,
                            quantity=qty,
                            scene="销售出库编辑",
                            warehouse_params=warehouse_params,
                        )
                    if item_updates:
                        await SalesDeliveryItem.filter(
                            tenant_id=tenant_id, id=item.id
                        ).update(**item_updates)

                all_items = await SalesDeliveryItem.filter(
                    tenant_id=tenant_id,
                    delivery_id=delivery_id,
                    deleted_at__isnull=True,
                ).all()
                total_quantity = sum(
                    (Decimal(str(it.delivery_quantity or 0)) for it in all_items),
                    Decimal("0"),
                )
                total_amount = sum(
                    (Decimal(str(it.total_amount or 0)) for it in all_items),
                    Decimal("0"),
                )
                header_updates: dict = {
                    "total_quantity": total_quantity,
                    "total_amount": total_amount,
                    "updated_by": updated_by,
                    "updated_by_name": user_info.get("name", ""),
                }
                # 表头仓库跟分录：全部同行仓则同步；多仓时取首行供列表展示
                line_whs = [
                    (int(it.warehouse_id), str(it.warehouse_name or "").strip())
                    for it in all_items
                    if getattr(it, "warehouse_id", None) and int(it.warehouse_id) > 0
                ]
                if line_whs:
                    unique_ids = {w[0] for w in line_whs}
                    if len(unique_ids) == 1:
                        wid, wname = line_whs[0]
                    else:
                        wid, wname = line_whs[0]
                    header_updates["warehouse_id"] = wid
                    if wname:
                        header_updates["warehouse_name"] = wname
                    elif wid:
                        header_updates["warehouse_name"] = await _resolve_warehouse_name_by_id(
                            tenant_id, wid, None
                        )
                await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                    **header_updates
                )

            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    @serialize_stock_document("sales_delivery", "delivery_id")
    async def delete_sales_delivery(self, tenant_id: int, delivery_id: int) -> None:
        """删除销售出库单（软删除：未审核/草稿/已取消可删；审核通过后须先撤销审核）。"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_sales_delivery_kingdee_after_delete,
        )
        from apps.kuaizhizao.models.delivery_notice import DeliveryNotice
        from apps.kuaizhizao.models.sales_return import SalesReturn
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_delete,
        )

        await sync_sales_delivery_kingdee_after_delete(
            tenant_id, delivery_id, acting_user_id=0
        )
        async with reuse_or_begin_transaction():
            delivery = await SalesDelivery.filter(
                id=delivery_id,
                tenant_id=tenant_id,
                deleted_at__isnull=True,
            ).select_for_update().first()
            if not delivery:
                raise NotFoundError(f"销售出库单不存在: {delivery_id}")
            await assert_outbound_hub_delete(tenant_id, delivery, "sales_delivery")

            if await DeliveryNotice.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
            ).exclude(status="待发送").exists():
                raise BusinessLogicError("存在非待发送状态的送货单，请先处理后再删除销售出库单")

            if await SalesReturn.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
            ).exclude(status__in=["待退货", "draft", "草稿", "已取消", "cancelled"]).exists():
                raise BusinessLogicError("存在已确认的销售退货单，无法删除销售出库单")

            now = resolve_business_datetime()
            # 关联发货通知须一并软删：仅重置为「待发货」时通知行仍占用可下推量，会导致销售订单无法再次下推出库。
            await ShipmentNotice.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
            ).update(
                deleted_at=now,
                sales_delivery_id=None,
                sales_delivery_code=None,
            )
            await DeliveryNotice.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
                status="待发送",
            ).update(deleted_at=now)
            await SalesReturn.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
                status__in=["待退货", "draft", "草稿"],
            ).update(deleted_at=now)
            delivery.deleted_at = now
            await delivery.save()

    @staticmethod
    def _normalize_sales_delivery_push_mode(push_mode: Optional[str]) -> str:
        mode = str(push_mode or "draft").strip().lower()
        return "confirm" if mode == "confirm" else "draft"

    async def _submit_sales_delivery_after_document_push(
        self,
        tenant_id: int,
        delivery_id: int,
        submitted_by: int,
    ) -> SalesDeliveryResponse:
        """销售订单/发货通知/预测等下推建单后送审：免审组织 review 为已通过，方可确认出库。"""
        return await self.submit_sales_delivery(tenant_id, delivery_id, submitted_by)

    async def _finalize_sales_delivery_after_document_push(
        self,
        tenant_id: int,
        delivery_id: int,
        submitted_by: int,
        *,
        push_mode: Optional[str] = None,
    ) -> SalesDeliveryResponse:
        """下推收尾：draft 仅保留草稿；confirm 走一键送审（免审则已通过）。默认 draft。"""
        if self._normalize_sales_delivery_push_mode(push_mode) == "confirm":
            return await self._submit_sales_delivery_after_document_push(
                tenant_id, delivery_id, submitted_by
            )
        return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    async def submit_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        submitted_by: int,
    ) -> SalesDeliveryResponse:
        """内部一键：草稿直接进入待审核或免审通过。页面提交走 commit。"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        item_count = await SalesDeliveryItem.filter(
            tenant_id=tenant_id, delivery_id=delivery_id, deleted_at__isnull=True
        ).count()
        assert_outbound_hub_capability(
            delivery, "submit", outbound_type="sales_delivery", has_items=item_count > 0
        )
        return await self._enter_sales_delivery_review(tenant_id, delivery_id, submitted_by, delivery)

    async def commit_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        submitted_by: int,
    ) -> SalesDeliveryResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        if is_submitted_status(delivery.review_status):
            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)
        item_count = await SalesDeliveryItem.filter(
            tenant_id=tenant_id, delivery_id=delivery_id, deleted_at__isnull=True
        ).count()
        assert_outbound_hub_capability(
            delivery, "submit", outbound_type="sales_delivery", has_items=item_count > 0
        )
        await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=submitted_by,
        )
        return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    async def submit_sales_delivery_for_review(
        self,
        tenant_id: int,
        delivery_id: int,
        submitted_by: int,
    ) -> SalesDeliveryResponse:
        from apps.kuaizhizao.constants import is_submitted_status

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        if not is_submitted_status(delivery.review_status):
            raise BusinessLogicError("请先提交销售出库单，再提交审核")
        return await self._enter_sales_delivery_review(tenant_id, delivery_id, submitted_by, delivery)

    async def _enter_sales_delivery_review(
        self,
        tenant_id: int,
        delivery_id: int,
        submitted_by: int,
        delivery: SalesDelivery,
    ) -> SalesDeliveryResponse:
        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "sales_delivery"
        )
        review = str(delivery.review_status or "").strip()
        if review == "待审核":
            from core.services.approval.approval_instance_service import ApprovalInstanceService

            status = await ApprovalInstanceService.get_approval_status(
                tenant_id=tenant_id,
                entity_type="sales_delivery",
                entity_id=delivery_id,
            )
            if status.get("has_flow"):
                return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        if not audit_required:
            submitter_name = await self.get_user_name(submitted_by)
            await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                status="待出库",
                review_status="已通过",
                reviewer_id=submitted_by,
                reviewer_name=submitter_name,
                review_time=resolve_business_datetime(),
                updated_by=submitted_by,
            )
            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="sales_delivery",
            entity_type="sales_delivery",
            entity_id=delivery.id,
            entity_uuid=str(delivery.uuid),
            title=f"销售出库审批: {delivery.delivery_code}",
            content=f"客户: {delivery.customer_name}, 金额: {delivery.total_amount}",
        )
        if not instance:
            raise BusinessLogicError(
                "销售出库审核已开启但未找到可用的审批流程，请在配置中心检查 sales_delivery 审批流程是否已激活"
            )
        await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
            status="待出库",
            review_status="待审核",
            updated_by=submitted_by,
        )
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(instance):
            return await self.approve_sales_delivery(
                tenant_id=tenant_id,
                delivery_id=delivery_id,
                approver_id=submitted_by,
                is_auto_approve=True,
            )
        return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    async def approve_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        approver_id: int,
        *,
        is_auto_approve: bool = False,
    ) -> SalesDeliveryResponse:
        from core.services.approval.uni_audit_service import UniAuditService
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        if not is_auto_approve:
            assert_outbound_hub_capability(delivery, "approve", outbound_type="sales_delivery")

        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "sales_delivery"
        )
        approval_gate: dict = {}
        sync_after_flow = False
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
                should_sync_doc_after_flow_completed,
            )

            approval_gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="sales_delivery",
                entity_id=delivery_id,
            )
            assert_manual_approval_action_allowed(
                approval_gate,
                doc_label="销售出库单",
                verb="审核",
                is_auto_approve=is_auto_approve,
            )
            sync_after_flow = should_sync_doc_after_flow_completed(approval_gate, approve=True)

        async def _do_approve() -> SalesDeliveryResponse:
            approver_name = await self.get_user_name(approver_id)
            await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                status="待出库",
                review_status="已通过",
                reviewer_id=approver_id,
                reviewer_name=approver_name,
                review_time=resolve_business_datetime(),
                updated_by=approver_id,
            )
            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        if is_auto_approve or sync_after_flow:
            return await _do_approve()

        result = await UniAuditService.approve_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="sales_delivery",
            entity_id=delivery_id,
            approver_id=approver_id,
            flow_approve=_do_approve,
        )
        return result if result is not None else await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    async def reject_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        approver_id: int,
        *,
        rejection_reason: Optional[str] = None,
        is_auto_approve: bool = False,
    ) -> SalesDeliveryResponse:
        from core.services.approval.uni_audit_service import UniAuditService
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        if not is_auto_approve:
            assert_outbound_hub_capability(delivery, "reject", outbound_type="sales_delivery")

        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "sales_delivery"
        )
        approval_gate: dict = {}
        sync_after_flow = False
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
                should_sync_doc_after_flow_completed,
            )

            approval_gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="sales_delivery",
                entity_id=delivery_id,
            )
            assert_manual_approval_action_allowed(
                approval_gate,
                doc_label="销售出库单",
                verb="驳回",
                is_auto_approve=is_auto_approve,
            )
            sync_after_flow = should_sync_doc_after_flow_completed(approval_gate, approve=False)

        async def _do_reject(_reason: Optional[str] = None) -> SalesDeliveryResponse:
            await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                status="待出库",
                review_status="已驳回",
                review_remarks=_reason or rejection_reason,
                updated_by=approver_id,
            )
            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        if is_auto_approve or sync_after_flow:
            return await _do_reject(rejection_reason)

        result = await UniAuditService.reject_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="sales_delivery",
            entity_id=delivery_id,
            approver_id=approver_id,
            reason=rejection_reason,
            flow_reject=_do_reject,
        )
        return result if result is not None else await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    async def withdraw_sales_delivery_submit(
        self,
        tenant_id: int,
        delivery_id: int,
        operator_id: int,
    ) -> SalesDeliveryResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        assert_outbound_hub_capability(delivery, "withdraw_submit", outbound_type="sales_delivery")
        if is_submitted_status(delivery.review_status):
            await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                review_status="草稿",
                updated_by=operator_id,
            )
            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        cancelled = await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="sales_delivery",
            entity_id=delivery_id,
            operator_id=operator_id,
        )
        if not cancelled:
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
        await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
            status="待出库",
            review_status=DocumentStatus.SUBMITTED,
            updated_by=operator_id,
        )
        return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

    async def revoke_sales_delivery_approval(
        self,
        tenant_id: int,
        delivery_id: int,
        operator_id: int,
    ) -> SalesDeliveryResponse:
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from core.services.approval.uni_audit_service import UniAuditService
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        delivery = await SalesDelivery.get_or_none(
            id=delivery_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")
        assert_outbound_hub_capability(delivery, "revoke_approval", outbound_type="sales_delivery")
        audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "sales_delivery"
        )

        async def _do_revoke(*, reopened: bool = False) -> SalesDeliveryResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(
                status="待出库",
                review_status="待审核" if landing == "pending" else "草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                updated_by=operator_id,
            )
            return await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="sales_delivery",
            entity_id=delivery_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    @serialize_stock_document("sales_delivery", "delivery_id")
    async def withdraw_delivery_confirmation(
        self,
        tenant_id: int,
        delivery_id: int,
        updated_by: int,
    ) -> SalesDeliveryResponse:
        """撤回销售出库确认（库存回冲并恢复待出库）。"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_sales_delivery_kingdee_after_withdraw,
        )

        kingdee_withdraw_warning = await sync_sales_delivery_kingdee_after_withdraw(
            tenant_id,
            delivery_id,
            acting_user_id=updated_by,
        )
        async with in_transaction():
            delivery = await SalesDelivery.get_or_none(
                id=delivery_id,
                tenant_id=tenant_id,
                deleted_at__isnull=True,
            )
            if not delivery:
                raise NotFoundError(f"销售出库单不存在: {delivery_id}")

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(delivery, "withdraw", outbound_type="sales_delivery")

            if delivery.status != "已出库":
                raise ValidationError("只有已出库状态的销售出库单才能撤回")

            # 与 delete_sales_delivery 对齐：下游送货单/退货须先原路处理，禁止跳级撤回出库
            from apps.kuaizhizao.models.delivery_notice import DeliveryNotice
            from apps.kuaizhizao.models.sales_return import SalesReturn
            from apps.kuaizhizao.services.document_action_policy.types import (
                CAPABILITY_REASON_MESSAGES,
            )

            if await DeliveryNotice.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
            ).exclude(status="待发送").exists():
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(
                        "outbound_hub.withdraw.has_delivery_notice",
                        "存在非待发送状态的送货单，请先原路处理后再撤回出库",
                    )
                )

            if await SalesReturn.filter(
                tenant_id=tenant_id,
                sales_delivery_id=delivery_id,
                deleted_at__isnull=True,
            ).exclude(status__in=["待退货", "draft", "草稿", "已取消", "cancelled"]).exists():
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(
                        "outbound_hub.withdraw.has_sales_return",
                        "存在已确认的销售退货单，无法撤回出库",
                    )
                )

            items = await SalesDeliveryItem.filter(
                tenant_id=tenant_id,
                delivery_id=delivery_id,
                deleted_at__isnull=True,
            ).all()
            from apps.kuaizhizao.services.inventory_service import InventoryService
            from apps.master_data.models.material import Material

            material_ids = list({it.material_id for it in items if getattr(it, "material_id", None)})
            materials = await Material.filter(
                tenant_id=tenant_id,
                id__in=material_ids,
                deleted_at__isnull=True,
            ).all() if material_ids else []
            material_by_id = {m.id: m for m in materials}
            ledger_production_date = (
                to_site_date(delivery.delivery_time) if delivery.delivery_time else None
            )

            for item in items:
                qty = item.delivery_quantity or Decimal(0)
                if qty <= 0:
                    continue
                posting = _convert_line_to_posting_quantities(
                    quantity=Decimal(str(qty)),
                    material_unit=getattr(item, "material_unit", None),
                    material=material_by_id.get(item.material_id),
                    item=item,
                )
                serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                mat = material_by_id.get(item.material_id)
                if mat:
                    await _validate_batch_serial_policy(
                        tenant_id=tenant_id,
                        material=mat,
                        batch_number=getattr(item, "batch_number", None),
                        serial_numbers=serial_nos,
                        quantity=posting.base_quantity,
                        scene="销售出库撤回",
                    )
                await InventoryService.increase_stock(
                    tenant_id=tenant_id,
                    material_id=item.material_id,
                    **_inventory_posting_call_kwargs(posting),
                    warehouse_id=delivery.warehouse_id,
                    batch_no=item.batch_number or None,
                    serial_nos=serial_nos or None,
                    source_type="sales_delivery_withdraw",
                    source_doc_id=delivery_id,
                    source_doc_code=delivery.delivery_code,
                    ledger_production_date=ledger_production_date,
                    movement_type="sales_delivery_withdraw",
                    remark="撤回销售出库",
                    idempotency_key=f"sales_delivery:{delivery_id}:withdraw:{item.id}",
                    operator_id=updated_by,
                    operator_name=None,
                )
                item.status = "待出库"
                item.delivery_time = None
                await item.save()

            if getattr(delivery, "sales_order_id", None):
                await self._rollback_confirmed_delivery_from_sales_order_items(
                    tenant_id=tenant_id,
                    sales_order_id=int(delivery.sales_order_id),
                    delivery_items=items,
                )

            user_info = await self.get_user_info(updated_by)
            delivery.status = "待出库"
            delivery.deliverer_id = None
            delivery.deliverer_name = None
            delivery.delivery_time = None
            delivery.updated_by = updated_by
            delivery.updated_by_name = user_info.get("name", "")
            await delivery.save()
            result = SalesDeliveryResponse.model_validate(delivery)
            if kingdee_withdraw_warning:
                result.external_withdraw_message = kingdee_withdraw_warning
            return result

    async def pull_from_sales_order(
        self,
        tenant_id: int,
        sales_order_id: int,
        created_by: int,
        delivery_quantities: Optional[Dict[int, float]] = None,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        notes: Optional[str] = None,
        push_mode: Optional[str] = None,
    ) -> SalesDeliveryResponse:
        """
        从销售订单加载生成销售出库单（销售出库单加载功能）
        
        从销售订单加载，自动生成销售出库单
        
        Args:
            tenant_id: 租户ID
            sales_order_id: 销售订单ID
            created_by: 创建人ID
            delivery_quantities: 出库数量字典 {item_id: quantity}，如果不提供则使用订单剩余数量
            warehouse_id: 出库仓库ID（可选）
            warehouse_name: 出库仓库名称（可选）
            notes: 用户备注（可选，会与来源说明一并写入出库单备注）
            
        Returns:
            SalesDeliveryResponse: 创建的销售出库单信息
            
        Raises:
            NotFoundError: 销售订单不存在
            BusinessLogicError: 销售订单未审核或已全部出库
        """
        if await self.business_config_service.require_shipment_notice_before_delivery(tenant_id):
            raise BusinessLogicError(
                "当前组织要求先发货通知后出库，请先下推发货通知，再从发货通知生成出库单"
            )
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.schemas.warehouse import SalesDeliveryItemCreate
        from decimal import Decimal
        
        # 获取销售订单
        sales_order = await SalesOrder.get_or_none(tenant_id=tenant_id, id=sales_order_id)
        if not sales_order:
            raise NotFoundError(f"销售订单不存在: {sales_order_id}")
        
        # 检查订单状态：
        # 销售订单允许在「已审核/已确认/进行中」持续分批下推销售出库（与前端门禁一致）。
        pushable_statuses = ("已审核", "已确认", "进行中", "AUDITED", "CONFIRMED", "IN_PROGRESS")
        if sales_order.status not in pushable_statuses:
            raise BusinessLogicError("只有已审核、已确认或进行中状态的销售订单才能加载生成销售出库单")
        
        # 获取订单明细
        order_items = await SalesOrderItem.filter(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id
        ).all()
        
        if not order_items:
            raise BusinessLogicError("销售订单没有明细，无法生成销售出库单")

        from apps.kuaizhizao.utils.sales_order_push_qty import get_pushable_qty_for_order_items

        pushable_by_item = await get_pushable_qty_for_order_items(
            tenant_id, sales_order_id, order_items
        )
        from apps.kuaizhizao.utils.over_qty_tolerance import (
            OverQtyToleranceResolver,
            max_pushable_with_issue_tolerance,
        )

        tolerance_resolver = OverQtyToleranceResolver(tenant_id)
        max_push_by_item: Dict[int, Decimal] = {}
        for item in order_items:
            item_id = int(getattr(item, "id", 0) or 0)
            if item_id <= 0:
                continue
            base = pushable_by_item.get(item_id, Decimal("0"))
            max_push, _ = await max_pushable_with_issue_tolerance(
                tenant_id,
                material_id=int(item.material_id),
                base_pushable=base,
                resolver=tolerance_resolver,
            )
            max_push_by_item[item_id] = max_push

        existing_deliveries = await SalesDelivery.filter(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id,
            deleted_at__isnull=True,
        ).exclude(status__in=["已取消", "cancelled", "CANCELLED"]).values("id", "delivery_code", "status")
        from apps.kuaizhizao.utils.sales_order_push_qty import CLOSED_DELIVERY_STATUSES

        occupying_deliveries = [
            d for d in existing_deliveries
            if str(d.get("status") or "").strip() not in CLOSED_DELIVERY_STATUSES
        ]
        existing_delivery_hint = "、".join(
            [str(d.get("delivery_code") or f"#{d.get('id')}") for d in occupying_deliveries[:3]]
        )
        
        # 如果没有指定仓库，需要从订单或其他地方获取默认仓库
        if not warehouse_id:
            # TODO: 从配置或其他地方获取默认仓库
            raise ValidationError("必须指定出库仓库")
        
        # 如果没有指定仓库名称，尝试从仓库服务获取
        if not warehouse_name:
            warehouse_name = await _resolve_warehouse_name_by_id(
                tenant_id,
                warehouse_id,
                warehouse_name,
            )
        
        # 准备出库单明细
        delivery_items = []
        total_quantity = Decimal("0")
        total_amount = Decimal("0")
        
        for item in order_items:
            item_id = int(getattr(item, "id", 0) or 0)
            max_push_qty = max_push_by_item.get(item_id, Decimal("0"))
            if max_push_qty <= 0:
                continue

            # 计算出库数量
            if delivery_quantities and item.id in delivery_quantities:
                delivery_qty = Decimal(str(delivery_quantities[item.id]))
            else:
                delivery_qty = max_push_qty
            
            if delivery_qty <= 0:
                continue
            
            if delivery_qty > max_push_qty:
                raise BusinessLogicError(
                    f"物料 {item.material_code} 的出库数量 {delivery_qty} 超过可下推数量 {max_push_qty}"
                )
            
            from apps.kuaizhizao.constants.price_type import normalize_price_type
            from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

            order_price_type = normalize_price_type(getattr(sales_order, "price_type", None))
            line_tax = getattr(item, "tax_rate", 0) or 0
            item_total_amount = stored_sales_line_amount(
                delivery_qty,
                item.unit_price or 0,
                line_tax,
                order_price_type,
                is_gift=bool(getattr(item, "is_gift", False)),
            )
            
            delivery_items.append(
                SalesDeliveryItemCreate(
                    sales_order_item_id=item_id,
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=item.material_spec,
                    material_unit=item.material_unit,
                    delivery_quantity=float(delivery_qty),
                    unit_price=float(item.unit_price),
                    tax_rate=float(line_tax),
                    total_amount=float(item_total_amount),
                    is_gift=bool(getattr(item, "is_gift", False)),
                    gift_ref_unit_price=(
                        float(item.gift_ref_unit_price)
                        if getattr(item, "gift_ref_unit_price", None) is not None
                        else None
                    ),
                    warehouse_id=int(warehouse_id) if warehouse_id else None,
                    warehouse_name=warehouse_name,
                    demand_id=None,
                    demand_item_id=None,
                )
            )
            
            total_quantity += delivery_qty
            total_amount += item_total_amount
        
        if not delivery_items:
            if existing_delivery_hint:
                raise BusinessLogicError(
                    f"该销售订单已存在销售出库单（{existing_delivery_hint}），当前无可下推数量，请先处理已有出库单"
                )
            raise BusinessLogicError("没有可出库的物料")
        
        source_note = f"从销售订单 {sales_order.order_code} 加载生成"
        user_note = (notes or "").strip()
        delivery_notes = f"{user_note}\n{source_note}" if user_note else source_note

        # 创建销售出库单
        delivery_data = SalesDeliveryCreate(
            sales_order_id=sales_order_id,
            sales_order_code=sales_order.order_code,
            demand_type="sales_order",  # 销售出库与需求关联功能增强
            customer_id=sales_order.customer_id,
            customer_name=sales_order.customer_name,
            warehouse_id=warehouse_id,
            warehouse_name=warehouse_name,
            status="待出库",
            total_quantity=float(total_quantity),
            total_amount=float(total_amount),
            price_type=order_price_type,
            shipping_address=sales_order.shipping_address,
            shipping_method=sales_order.shipping_method,
            notes=delivery_notes,
            items=delivery_items
        )
        
        # 创建出库单（下推仅生成待出库单，批号/序列号在确认出库时录入）
        delivery = await self.create_sales_delivery(
            tenant_id=tenant_id,
            delivery_data=delivery_data,
            created_by=created_by,
            require_batch_serial_on_create=False,
        )

        # 已交货/剩余数量在「确认出库」时按实发数量回写订单明细（见 confirm_delivery）

        return await self._finalize_sales_delivery_after_document_push(
            tenant_id,
            int(delivery.id),
            created_by,
            push_mode=push_mode,
        )

    async def list_sales_order_delivery_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        sales_order_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口销售订单行：可转销售出库的剩余明细。"""
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.services.sales_order_service import SalesOrderService
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter
        from apps.kuaizhizao.utils.sales_order_push_qty import batch_pushable_qty_by_order_item
        from apps.kuaizhizao.constants.price_type import normalize_price_type
        from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

        so_query = SalesOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if sales_order_id is not None:
            so_query = so_query.filter(id=int(sales_order_id))
        so_query = apply_pull_query_document_date_filter(
            so_query, field="order_date", date_from=date_from, date_to=date_to
        )
        orders = await so_query.only(
            "id", "order_code", "status", "customer_id", "customer_name", "price_type"
        )
        order_by_id = {int(o.id): o for o in orders}
        if not order_by_id:
            return {"data": [], "total": 0}
        items = await SalesOrderItem.filter(
            tenant_id=tenant_id, sales_order_id__in=list(order_by_id.keys())
        ).all()
        pushable = await batch_pushable_qty_by_order_item(tenant_id, items)
        sales_order_service = SalesOrderService()
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            order = order_by_id.get(int(item.sales_order_id))
            if not order:
                continue
            qty = float(item.order_quantity or 0)
            if qty <= 0:
                continue
            remaining = float(pushable.get(int(order.id), {}).get(int(item.id), Decimal("0")))
            pushed = max(0.0, qty - remaining)
            can_push = sales_order_service._is_audited(order.status) and remaining > 0
            if pullable_only and not (can_push and remaining > 0):
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            lines.append(
                {
                    "id": int(item.id),
                    "sales_order_id": int(item.sales_order_id),
                    "order_code": order.order_code,
                    "customer_id": order.customer_id,
                    "customer_name": order.customer_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.material_unit or "件",
                    "suggested_quantity": qty,
                    "pushed_quantity": pushed,
                    "remaining_quantity": remaining,
                    "unit_price": float(item.unit_price or 0),
                    "tax_rate": float(getattr(item, "tax_rate", 0) or 0),
                    "price_type": normalize_price_type(getattr(order, "price_type", None)),
                    "line_amount": float(
                        stored_sales_line_amount(
                            remaining,
                            item.unit_price or 0,
                            getattr(item, "tax_rate", 0) or 0,
                            getattr(order, "price_type", None),
                            is_gift=bool(getattr(item, "is_gift", False)),
                        )
                    ),
                    "required_date": str(item.delivery_date) if getattr(item, "delivery_date", None) else None,
                }
            )
        lines.sort(
            key=lambda r: (
                str(r.get("order_code") or ""),
                str(r.get("material_code") or ""),
                int(r.get("id") or 0),
            )
        )
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_sales_deliveries_from_sales_order_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
        delivery_quantities: Optional[Dict[int, float]] = None,
        line_warehouses: Optional[Dict[int, int]] = None,
        line_location_ids: Optional[Dict[int, int]] = None,
        push_mode: Optional[str] = None,
    ) -> Dict[str, Any]:
        """按销售订单行 id 建销售出库单，可跨多张订单；同客户同仓合并一张。

        delivery_quantities: 可选 {item_id: qty}，与单头下推 pull_from_sales_order 同契约；
        未传则按可下推剩余全量出库。
        line_warehouses: 必填 {sales_order_item_id: warehouse_id}，由前端取单时选定。
        line_location_ids: 可选；仓下已有库位时须传入；无库位时自动建立「整仓」。
        push_mode: draft=保存为草稿；confirm=提交审核（免审则已通过）。默认 draft。
        """
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.services.sales_order_service import SalesOrderService
        from apps.kuaizhizao.utils.sales_order_push_qty import batch_pushable_qty_by_order_item

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可出库销售订单明细")
        if not line_warehouses:
            raise ValidationError("请为所选明细指定出库仓库")
        wh_by_item: Dict[int, int] = {}
        for k, v in line_warehouses.items():
            try:
                item_id = int(k)
                wh_id = int(v)
            except (TypeError, ValueError):
                continue
            if item_id > 0 and wh_id > 0:
                wh_by_item[item_id] = wh_id
        if not wh_by_item:
            raise ValidationError("请为所选明细指定出库仓库")
        # 库位：有则校验；仓下无库位时由 _require_outbound_line_location 自动建立「整仓」
        loc_by_item: Dict[int, int] = {}
        if line_location_ids:
            for k, v in line_location_ids.items():
                try:
                    item_id = int(k)
                    loc_id = int(v)
                except (TypeError, ValueError):
                    continue
                if item_id > 0 and loc_id > 0:
                    loc_by_item[item_id] = loc_id
        items = await SalesOrderItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可出库的销售订单行")
        order_ids = sorted({int(i.sales_order_id) for i in items})
        orders = await SalesOrder.filter(
            tenant_id=tenant_id, id__in=order_ids, deleted_at__isnull=True
        ).all()
        order_by_id = {int(o.id): o for o in orders}
        if len(order_by_id) != len(order_ids):
            raise NotFoundError("销售订单不存在")
        sales_order_service = SalesOrderService()
        for order in orders:
            order_items = [i for i in items if int(i.sales_order_id) == int(order.id)]
            await sales_order_service._assert_sales_order_capability_for_order(
                tenant_id, order, "push_sales_delivery", items=order_items
            )
        pushable = await batch_pushable_qty_by_order_item(tenant_id, items)

        qty_override: Dict[int, Decimal] = {}
        if delivery_quantities:
            for k, v in delivery_quantities.items():
                try:
                    qty = Decimal(str(v or 0))
                except (InvalidOperation, TypeError, ValueError):
                    continue
                if qty > 0:
                    qty_override[int(k)] = qty

        prepared: List[tuple[SalesOrderItem, Decimal, int, str]] = []
        for item in items:
            remaining = pushable.get(int(item.sales_order_id), {}).get(int(item.id), Decimal("0"))
            remaining = max(Decimal("0"), Decimal(str(remaining)))
            if int(item.id) in qty_override:
                qty = qty_override[int(item.id)]
                if qty > remaining:
                    raise BusinessLogicError(
                        f"物料 {item.material_code or item.material_name or item.id} "
                        f"的出库数量 {float(qty)} 超过可下推数量 {float(remaining)}"
                    )
            else:
                qty = remaining
            if qty <= 0:
                continue
            if not item.material_id:
                raise ValidationError("销售订单存在缺失物料ID的明细，无法下推销售出库")
            line_wh_id = wh_by_item.get(int(item.id))
            if line_wh_id is None or line_wh_id <= 0:
                raise ValidationError(
                    f"请为物料 {item.material_code or item.material_name or item.id} 选择出库仓库"
                )
            line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id)
            if not line_wh_name:
                raise ValidationError(
                    f"出库仓库无效：物料 {item.material_code or item.material_name or item.id}"
                )
            prepared.append((item, qty, line_wh_id, str(line_wh_name)))

        from apps.kuaizhizao.constants.price_type import normalize_price_type
        from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

        groups: Dict[tuple, List[tuple[SalesOrderItem, Decimal, int, str]]] = {}
        for row in prepared:
            item = row[0]
            order = order_by_id[int(item.sales_order_id)]
            customer_id = int(order.customer_id or 0)
            line_price_type = normalize_price_type(getattr(order, "price_type", None))
            groups.setdefault((customer_id, row[2], line_price_type), []).append(row)

        deliveries_out: List[Dict[str, Any]] = []
        for (_cid, _wh, group_price_type), group_rows in groups.items():
            source_order_ids = sorted({int(r[0].sales_order_id) for r in group_rows})
            primary = order_by_id[source_order_ids[0]]
            source_codes = " ".join(order_by_id[oid].order_code for oid in source_order_ids)
            header_wh_id = group_rows[0][2]
            header_wh_name = group_rows[0][3]
            delivery_items: List[SalesDeliveryItemCreate] = []
            total_quantity = Decimal("0")
            total_amount = Decimal("0")
            for item, qty, line_wh_id, line_wh_name in group_rows:
                material_label = str(item.material_code or item.material_name or item.id)
                loc_id, loc_code = await _require_outbound_line_location(
                    tenant_id,
                    line_wh_id,
                    loc_by_item.get(int(item.id)),
                    material_label=material_label,
                )
                line_tax = getattr(item, "tax_rate", 0) or 0
                item_total = stored_sales_line_amount(
                    qty,
                    item.unit_price or Decimal("0"),
                    line_tax,
                    group_price_type,
                    is_gift=bool(getattr(item, "is_gift", False)),
                )
                delivery_items.append(
                    SalesDeliveryItemCreate(
                        sales_order_item_id=int(item.id),
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        material_unit=item.material_unit or "件",
                        delivery_quantity=float(qty),
                        unit_price=float(item.unit_price or 0),
                        tax_rate=float(line_tax),
                        total_amount=float(item_total),
                        is_gift=bool(getattr(item, "is_gift", False)),
                        gift_ref_unit_price=(
                            float(item.gift_ref_unit_price)
                            if getattr(item, "gift_ref_unit_price", None) is not None
                            else None
                        ),
                        warehouse_id=line_wh_id,
                        warehouse_name=line_wh_name,
                        location_id=loc_id,
                        location_code=loc_code,
                    )
                )
                total_quantity += qty
                total_amount += item_total
            if not delivery_items:
                continue
            created = await self.create_sales_delivery(
                tenant_id=tenant_id,
                delivery_data=SalesDeliveryCreate(
                    sales_order_id=primary.id,
                    sales_order_code=primary.order_code,
                    demand_type="sales_order",
                    customer_id=primary.customer_id,
                    customer_name=primary.customer_name,
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name,
                    delivery_time=resolve_business_datetime(),
                    status="待出库",
                    total_quantity=float(total_quantity),
                    total_amount=float(total_amount),
                    price_type=group_price_type,
                    shipping_address=primary.shipping_address,
                    shipping_method=primary.shipping_method,
                    notes=f"从销售订单 {source_codes} 下推生成",
                    items=delivery_items,
                ),
                created_by=created_by,
                require_batch_serial_on_create=False,
            )
            created = await self._finalize_sales_delivery_after_document_push(
                tenant_id,
                int(created.id),
                created_by,
                push_mode=push_mode,
            )
            for oid in source_order_ids[1:]:
                source = order_by_id[oid]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="sales_order",
                            source_id=source.id,
                            source_code=source.order_code,
                            target_type="sales_delivery",
                            target_id=created.id,
                            target_code=created.delivery_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="销售订单下推销售出库单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立销售订单→销售出库关联失败: %s", rel_err)
            deliveries_out.append({
                "delivery_id": created.id,
                "delivery_code": created.delivery_code,
                "order_id": primary.id,
                "order_code": primary.order_code,
            })
        if not deliveries_out:
            raise BusinessLogicError("所选明细无法生成销售出库单")
        first = deliveries_out[0]
        msg = (
            f"转单成功，共生成 {len(deliveries_out)} 张销售出库单"
            if len(deliveries_out) > 1
            else "销售出库单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "delivery_id": first["delivery_id"],
            "delivery_code": first["delivery_code"],
            "deliveries": deliveries_out,
        }

    async def list_shipment_notice_delivery_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        notice_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口发货通知行：可转销售出库的剩余明细。"""
        from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
        from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem
        from apps.kuaizhizao.services.document_action_policy.shipment_notice import (
            derive_shipment_notice_capabilities,
        )
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter

        notice_query = ShipmentNotice.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if notice_id is not None:
            notice_query = notice_query.filter(id=int(notice_id))
        notice_query = apply_pull_query_document_date_filter(
            notice_query,
            field="planned_ship_date",
            date_from=date_from,
            date_to=date_to,
        )
        notices = await notice_query.only(
            "id",
            "notice_code",
            "status",
            "customer_id",
            "customer_name",
            "sales_order_id",
            "sales_order_code",
            "sales_delivery_id",
            "warehouse_id",
            "warehouse_name",
        )
        notice_by_id = {int(n.id): n for n in notices}
        if not notice_by_id:
            return {"data": [], "total": 0}
        items = await ShipmentNoticeItem.filter(
            tenant_id=tenant_id, notice_id__in=list(notice_by_id.keys())
        ).all()
        occupied_by_item = await occupied_sales_delivery_qty_by_notice_item_ids(
            tenant_id, [int(item.id) for item in items]
        )
        consumed_statuses = {"已通知", "已出库"}
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            notice = notice_by_id.get(int(item.notice_id))
            if not notice:
                continue
            qty = float(item.notice_quantity or 0)
            if qty <= 0:
                continue
            occupied = float(occupied_by_item.get(int(item.id), 0))
            status = str(notice.status or "").strip()
            if status in consumed_statuses and occupied <= 0:
                remaining = 0.0
            else:
                remaining = max(0.0, qty - occupied)
            can_push = derive_shipment_notice_capabilities(
                notice,
                has_items=True,
                has_warehouse=True,
            ).notify.allowed
            selectable = can_push and remaining > 0
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            line_wh_id = int(item.warehouse_id) if getattr(item, "warehouse_id", None) else None
            line_wh_name = getattr(item, "warehouse_name", None)
            if line_wh_id is None and getattr(notice, "warehouse_id", None):
                line_wh_id = int(notice.warehouse_id)
                line_wh_name = notice.warehouse_name
            lines.append(
                {
                    "id": int(item.id),
                    "notice_id": int(item.notice_id),
                    "notice_code": notice.notice_code,
                    "sales_order_id": notice.sales_order_id,
                    "sales_order_code": notice.sales_order_code,
                    "customer_id": notice.customer_id,
                    "customer_name": notice.customer_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.material_unit or "件",
                    "warehouse_id": line_wh_id,
                    "warehouse_name": line_wh_name,
                    "suggested_quantity": qty,
                    "pushed_quantity": occupied,
                    "remaining_quantity": remaining,
                }
            )
        lines.sort(
            key=lambda r: (
                str(r.get("notice_code") or ""),
                str(r.get("material_code") or ""),
                int(r.get("id") or 0),
            )
        )
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_sales_deliveries_from_notice_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
        line_warehouses: Optional[Dict[int, int]] = None,
        push_mode: Optional[str] = None,
    ) -> Dict[str, Any]:
        """按发货通知行 id 建销售出库单，可跨多张通知；同客户同仓合并一张。

        line_warehouses: 必填 {notice_item_id: warehouse_id}，由前端取单时选定。
        push_mode: draft=保存为草稿；confirm=提交审核（免审则已通过）。默认 draft。
        """
        from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
        from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_action_policy.shipment_notice import (
            assert_shipment_notice_capability,
        )
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可出库发货通知明细")
        if not line_warehouses:
            raise ValidationError("请为所选明细指定出库仓库")
        wh_by_item: Dict[int, int] = {}
        for k, v in line_warehouses.items():
            try:
                item_id = int(k)
                wh_id = int(v)
            except (TypeError, ValueError):
                continue
            if item_id > 0 and wh_id > 0:
                wh_by_item[item_id] = wh_id
        if not wh_by_item:
            raise ValidationError("请为所选明细指定出库仓库")
        items = await ShipmentNoticeItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可出库的发货通知行")
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem

        so_line_ids = [
            int(i.sales_order_item_id)
            for i in items
            if getattr(i, "sales_order_item_id", None)
        ]
        so_line_by_id = {}
        if so_line_ids:
            so_lines = await SalesOrderItem.filter(tenant_id=tenant_id, id__in=so_line_ids).all()
            so_line_by_id = {int(line.id): line for line in so_lines}
        notice_ids = sorted({int(i.notice_id) for i in items})
        notices = await ShipmentNotice.filter(
            tenant_id=tenant_id, id__in=notice_ids, deleted_at__isnull=True
        ).all()
        notice_by_id = {int(n.id): n for n in notices}
        if len(notice_by_id) != len(notice_ids):
            raise NotFoundError("发货通知单不存在")
        occupied_by_item = await occupied_sales_delivery_qty_by_notice_item_ids(tenant_id, selected_ids)
        consumed_statuses = {"已通知", "已出库"}

        def _max_delivery_qty(notice_item: ShipmentNoticeItem) -> Decimal:
            notice = notice_by_id[int(notice_item.notice_id)]
            qty = Decimal(str(notice_item.notice_quantity or 0))
            occupied = occupied_by_item.get(int(notice_item.id), Decimal("0"))
            if str(notice.status or "").strip() in consumed_statuses and occupied <= 0:
                return Decimal("0")
            return max(Decimal("0"), qty - occupied)

        for notice in notices:
            assert_shipment_notice_capability(
                notice,
                "notify",
                has_items=True,
            )

        prepared: List[tuple[ShipmentNoticeItem, Decimal, int, str]] = []
        for item in items:
            qty = _max_delivery_qty(item)
            if qty <= 0:
                continue
            if not item.material_id:
                raise ValidationError("发货通知存在缺失物料ID的明细，无法下推销售出库")
            line_wh_id = wh_by_item.get(int(item.id))
            if line_wh_id is None or line_wh_id <= 0:
                raise ValidationError(
                    f"请为物料 {item.material_code or item.material_name or item.id} 选择出库仓库"
                )
            line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id)
            if not line_wh_name:
                raise ValidationError(
                    f"出库仓库无效：物料 {item.material_code or item.material_name or item.id}"
                )
            prepared.append((item, qty, line_wh_id, str(line_wh_name)))

        groups: Dict[tuple[int, int], List[tuple[ShipmentNoticeItem, Decimal, int, str]]] = {}
        for row in prepared:
            item = row[0]
            customer_id = int(notice_by_id[int(item.notice_id)].customer_id or 0)
            groups.setdefault((customer_id, row[2]), []).append(row)

        deliveries_out: List[Dict[str, Any]] = []
        created_by_notice: Dict[int, Any] = {}
        for (_cid, _wh), group_rows in groups.items():
            source_notice_ids = sorted({int(r[0].notice_id) for r in group_rows})
            primary = notice_by_id[source_notice_ids[0]]
            source_codes = " ".join(notice_by_id[nid].notice_code for nid in source_notice_ids)
            header_wh_id = group_rows[0][2]
            header_wh_name = group_rows[0][3]
            delivery_items: List[SalesDeliveryItemCreate] = []
            total_quantity = Decimal("0")
            total_amount = Decimal("0")
            for item, qty, _line_wh_id, _line_wh_name in group_rows:
                loc_id, loc_code = await _default_location_if_required(
                    tenant_id,
                    header_wh_id,
                    material_label=str(item.material_code or item.material_name or item.id),
                )
                so_item_id = getattr(item, "sales_order_item_id", None)
                src_so_line = so_line_by_id.get(int(so_item_id)) if so_item_id else None
                line_tax = getattr(src_so_line, "tax_rate", 0) or 0 if src_so_line else 0
                item_total = qty * Decimal(str(item.unit_price or 0))
                delivery_items.append(
                    SalesDeliveryItemCreate(
                        sales_order_item_id=int(so_item_id) if so_item_id else None,
                        shipment_notice_item_id=int(item.id),
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=getattr(item, "material_spec", None),
                        material_unit=item.material_unit or "件",
                        delivery_quantity=float(qty),
                        unit_price=float(item.unit_price or 0),
                        tax_rate=float(line_tax),
                        total_amount=float(item_total),
                        is_gift=bool(getattr(item, "is_gift", False)),
                        gift_ref_unit_price=(
                            float(item.gift_ref_unit_price)
                            if getattr(item, "gift_ref_unit_price", None) is not None
                            else None
                        ),
                        warehouse_id=_line_wh_id,
                        warehouse_name=_line_wh_name,
                        location_id=loc_id,
                        location_code=loc_code,
                    )
                )
                total_quantity += qty
                total_amount += item_total
            if not delivery_items:
                continue
            created = await self.create_sales_delivery(
                tenant_id=tenant_id,
                delivery_data=SalesDeliveryCreate(
                    sales_order_id=primary.sales_order_id,
                    sales_order_code=primary.sales_order_code,
                    demand_type="sales_order",
                    customer_id=primary.customer_id,
                    customer_name=primary.customer_name,
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name,
                    delivery_time=resolve_business_datetime(),
                    status="待出库",
                    total_quantity=float(total_quantity),
                    total_amount=float(total_amount),
                    shipping_address=primary.shipping_address,
                    notes=f"从发货通知 {source_codes} 下推生成",
                    items=delivery_items,
                ),
                created_by=created_by,
                require_batch_serial_on_create=False,
            )
            created = await self._finalize_sales_delivery_after_document_push(
                tenant_id,
                int(created.id),
                created_by,
                push_mode=push_mode,
            )
            for nid in source_notice_ids:
                created_by_notice[nid] = created
                source = notice_by_id[nid]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="shipment_notice",
                            source_id=source.id,
                            source_code=source.notice_code,
                            target_type="sales_delivery",
                            target_id=created.id,
                            target_code=created.delivery_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="发货通知下推销售出库单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立发货通知→销售出库关联失败: %s", rel_err)
            deliveries_out.append({
                "delivery_id": created.id,
                "delivery_code": created.delivery_code,
                "notice_id": primary.id,
                "notice_code": primary.notice_code,
            })
        if not deliveries_out:
            raise BusinessLogicError("所选明细无法生成销售出库单")
        all_notice_items = await ShipmentNoticeItem.filter(
            tenant_id=tenant_id, notice_id__in=notice_ids
        ).all()
        occupied_after = await occupied_sales_delivery_qty_by_notice_item_ids(
            tenant_id, [int(i.id) for i in all_notice_items]
        )
        for nid in notice_ids:
            notice_items = [i for i in all_notice_items if int(i.notice_id) == nid]
            remaining_any = False
            for ni in notice_items:
                qty = Decimal(str(ni.notice_quantity or 0))
                occupied = occupied_after.get(int(ni.id), Decimal("0"))
                if max(Decimal("0"), qty - occupied) > 0:
                    remaining_any = True
                    break
            if remaining_any:
                continue
            created = created_by_notice.get(nid)
            if created is None:
                continue
            await ShipmentNotice.filter(tenant_id=tenant_id, id=nid).update(
                status="已通知",
                notified_at=resolve_business_datetime(),
                updated_by=created_by,
                sales_delivery_id=created.id,
                sales_delivery_code=created.delivery_code,
            )
        first = deliveries_out[0]
        msg = (
            f"转单成功，共生成 {len(deliveries_out)} 张销售出库单"
            if len(deliveries_out) > 1
            else "销售出库单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "delivery_id": first["delivery_id"],
            "delivery_code": first["delivery_code"],
            "deliveries": deliveries_out,
        }

    async def pull_from_sales_forecast(
        self,
        tenant_id: int,
        sales_forecast_id: int,
        created_by: int,
        delivery_quantities: Optional[Dict[int, float]] = None,
        warehouse_id: Optional[int] = None,
        warehouse_name: Optional[str] = None,
        push_mode: Optional[str] = None,
    ) -> SalesDeliveryResponse:
        """
        从销售预测加载生成销售出库单（销售出库单加载功能）
        
        从销售预测加载，自动生成销售出库单（MTS模式）
        
        Args:
            tenant_id: 租户ID
            sales_forecast_id: 销售预测ID
            created_by: 创建人ID
            delivery_quantities: 出库数量字典 {item_id: quantity}，如果不提供则使用预测数量
            warehouse_id: 出库仓库ID（可选）
            warehouse_name: 出库仓库名称（可选）
            
        Returns:
            SalesDeliveryResponse: 创建的销售出库单信息
            
        Raises:
            NotFoundError: 销售预测不存在
            BusinessLogicError: 销售预测未审核
        """
        from apps.kuaizhizao.models.sales_forecast import SalesForecast
        from apps.kuaizhizao.models.sales_forecast_item import SalesForecastItem
        from apps.kuaizhizao.schemas.warehouse import SalesDeliveryItemCreate
        from decimal import Decimal
        
        # 获取销售预测
        sales_forecast = await SalesForecast.get_or_none(tenant_id=tenant_id, id=sales_forecast_id)
        if not sales_forecast:
            raise NotFoundError(f"销售预测不存在: {sales_forecast_id}")
        
        # 检查预测状态（只有已审核的预测才能加载生成出库单）
        if sales_forecast.status not in (
            "已审核",
            "AUDITED",
            "CONFIRMED",
            "已确认",
            "审核通过",
        ):
            raise BusinessLogicError("只有已审核的销售预测才能加载生成销售出库单")
        
        # 获取预测明细
        forecast_items = await SalesForecastItem.filter(
            tenant_id=tenant_id,
            forecast_id=sales_forecast_id
        ).all()
        
        if not forecast_items:
            raise BusinessLogicError("销售预测没有明细，无法生成销售出库单")
        
        # 如果没有指定仓库，需要从订单或其他地方获取默认仓库
        if not warehouse_id:
            # TODO: 从配置或其他地方获取默认仓库
            raise ValidationError("必须指定出库仓库")
        
        # 如果没有指定仓库名称，尝试从仓库服务获取
        if not warehouse_name:
            warehouse_name = await _resolve_warehouse_name_by_id(
                tenant_id,
                warehouse_id,
                warehouse_name,
            )
        
        # 准备出库单明细
        delivery_items = []
        total_quantity = Decimal("0")
        total_amount = Decimal("0")
        
        # MTS模式下，没有客户信息，需要从其他配置获取默认客户或设置为空
        # 这里暂时使用一个默认客户ID（实际应该从配置获取）
        default_customer_id = None  # TODO: 从配置获取默认客户
        default_customer_name = "MTS默认客户"  # TODO: 从配置获取默认客户名称
        
        for item in forecast_items:
            # 计算出库数量
            if delivery_quantities and item.id in delivery_quantities:
                delivery_qty = Decimal(str(delivery_quantities[item.id]))
            else:
                # 使用预测数量
                delivery_qty = item.forecast_quantity
            
            if delivery_qty <= 0:
                continue  # 跳过数量为0或负数的情况
            
            # MTS模式下，没有单价，需要从物料默认价格获取
            # TODO: 从物料默认价格获取单价
            unit_price = Decimal("0")  # 默认价格为0
            
            # 计算金额
            item_total_amount = delivery_qty * unit_price
            
            delivery_items.append(
                SalesDeliveryItemCreate(
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=item.material_spec,
                    material_unit=item.material_unit,
                    delivery_quantity=float(delivery_qty),
                    unit_price=float(unit_price),
                    total_amount=float(item_total_amount),
                    demand_id=None,  # 可以后续关联到统一需求表
                    demand_item_id=None,  # 可以后续关联到需求明细
                )
            )
            
            total_quantity += delivery_qty
            total_amount += item_total_amount
        
        if not delivery_items:
            raise BusinessLogicError("没有可出库的物料")
        
        # 创建销售出库单
        delivery_data = SalesDeliveryCreate(
            sales_forecast_id=sales_forecast_id,
            sales_forecast_code=sales_forecast.forecast_code,
            demand_type="sales_forecast",  # 销售出库与需求关联功能增强
            customer_id=default_customer_id or 0,
            customer_name=default_customer_name,
            warehouse_id=warehouse_id,
            warehouse_name=warehouse_name,
            status="待出库",
            total_quantity=float(total_quantity),
            total_amount=float(total_amount),
            notes=f"从销售预测 {sales_forecast.forecast_code} 加载生成",
            items=delivery_items
        )
        
        # 创建出库单（下推仅生成待出库单，批号/序列号在确认出库时录入）
        delivery = await self.create_sales_delivery(
            tenant_id=tenant_id,
            delivery_data=delivery_data,
            created_by=created_by,
            require_batch_serial_on_create=False,
        )

        return await self._finalize_sales_delivery_after_document_push(
            tenant_id,
            int(delivery.id),
            created_by,
            push_mode=push_mode,
        )

    async def _consume_shipment_notice_reservation_after_delivery(
        self,
        *,
        tenant_id: int,
        delivery: SalesDelivery,
        delivery_items: List[SalesDeliveryItem],
        updated_by: int,
    ) -> None:
        """
        P2-W-004: 发货通知与库存锁定闭环。
        出库确认后，按数量消费可匹配的“已通知”发货通知并置为“已出库”，释放预占。
        """
        # notify 路径生成的出库单在创建时已回填 notice.sales_delivery_id，
        # 下方按数量匹配的查询以 sales_delivery_id__isnull=True 过滤会漏掉它们，
        # 导致通知单永远停留在「已通知」、预占无法释放。先按直接关联关闭。
        direct_closed = await ShipmentNotice.filter(
            tenant_id=tenant_id,
            status="已通知",
            deleted_at__isnull=True,
            sales_delivery_id=delivery.id,
        ).update(
            status="已出库",
            sales_delivery_code=delivery.delivery_code,
            updated_by=updated_by,
        )
        if direct_closed:
            return

        sales_order_id = getattr(delivery, "sales_order_id", None)
        if not sales_order_id:
            return

        delivery_remaining: Dict[int, Decimal] = {}
        for item in delivery_items:
            material_id = int(getattr(item, "material_id", 0) or 0)
            qty = Decimal(str(getattr(item, "delivery_quantity", 0) or 0))
            if material_id <= 0 or qty <= 0:
                continue
            delivery_remaining[material_id] = delivery_remaining.get(material_id, Decimal("0")) + qty
        if not delivery_remaining:
            return

        notice_query = ShipmentNotice.filter(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id,
            status="已通知",
            deleted_at__isnull=True,
            sales_delivery_id__isnull=True,
        )
        if getattr(delivery, "warehouse_id", None):
            notice_query = notice_query.filter(warehouse_id=delivery.warehouse_id)
        notices = await notice_query.order_by("notified_at", "id").all()
        if not notices:
            return

        consumed_notice_ids: List[int] = []
        for notice in notices:
            notice_items = await ShipmentNoticeItem.filter(
                tenant_id=tenant_id,
                notice_id=notice.id,
            ).all()
            if not notice_items:
                continue

            required_pairs: List[tuple[int, Decimal]] = []
            can_consume = True
            for n_item in notice_items:
                material_id = int(getattr(n_item, "material_id", 0) or 0)
                req_qty = Decimal(str(getattr(n_item, "notice_quantity", 0) or 0))
                if material_id <= 0 or req_qty <= 0:
                    continue
                if delivery_remaining.get(material_id, Decimal("0")) < req_qty:
                    can_consume = False
                    break
                required_pairs.append((material_id, req_qty))

            if can_consume and required_pairs:
                for material_id, req_qty in required_pairs:
                    delivery_remaining[material_id] = delivery_remaining.get(material_id, Decimal("0")) - req_qty
                consumed_notice_ids.append(int(notice.id))

        if consumed_notice_ids:
            await ShipmentNotice.filter(
                tenant_id=tenant_id,
                id__in=consumed_notice_ids,
            ).update(
                status="已出库",
                sales_delivery_id=delivery.id,
                sales_delivery_code=delivery.delivery_code,
                updated_by=updated_by,
            )

    async def _apply_confirmed_delivery_to_sales_order_items(
        self,
        *,
        tenant_id: int,
        sales_order_id: int,
        delivery_items: List[SalesDeliveryItem],
    ) -> None:
        """
        销售出库确认后，将本单实发数量按物料匹配并累加到销售订单明细的已交货数量。
        订单列表/详情中的 delivery_progress 与生命周期「发货出库」阶段依赖该字段。
        """
        if not sales_order_id or not delivery_items:
            return
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem

        order_items = await SalesOrderItem.filter(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id,
        ).order_by("id").all()
        if not order_items:
            return

        by_material: Dict[int, List[SalesOrderItem]] = {}
        for oi in order_items:
            mid = int(oi.material_id or 0)
            if mid <= 0:
                continue
            by_material.setdefault(mid, []).append(oi)

        for d_item in sorted(delivery_items, key=lambda x: int(x.id or 0)):
            qty = Decimal(str(d_item.delivery_quantity or 0))
            if qty <= 0:
                continue
            mid = int(d_item.material_id or 0)
            if mid <= 0:
                continue
            candidates = by_material.get(mid) or []
            for oi in candidates:
                if qty <= 0:
                    break
                order_qty = Decimal(str(oi.order_quantity or 0))
                delivered = Decimal(str(oi.delivered_quantity or 0))
                room = order_qty - delivered
                if room <= 0:
                    continue
                take = min(room, qty)
                new_delivered = delivered + take
                oi.delivered_quantity = new_delivered
                oi.remaining_quantity = order_qty - new_delivered
                if oi.remaining_quantity < 0:
                    oi.remaining_quantity = Decimal("0")
                oi.delivery_status = "已交货" if oi.remaining_quantity <= 0 else "部分交货"
                await oi.save()
                qty -= take
            if qty > 0:
                logger.warning(
                    "销售出库确认：仍有 %s 数量未能匹配到销售订单行 (material_id=%s, sales_order_id=%s)",
                    qty,
                    mid,
                    sales_order_id,
                )

    async def _rollback_confirmed_delivery_from_sales_order_items(
        self,
        *,
        tenant_id: int,
        sales_order_id: int,
        delivery_items: List[SalesDeliveryItem],
    ) -> None:
        """销售出库撤回后，将本单已交数量从销售订单明细中回退。"""
        if not sales_order_id or not delivery_items:
            return
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem

        order_items = await SalesOrderItem.filter(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id,
            deleted_at__isnull=True,
        ).order_by("id").all()
        if not order_items:
            return

        by_material: Dict[int, List[SalesOrderItem]] = {}
        for oi in order_items:
            mid = int(oi.material_id or 0)
            if mid > 0:
                by_material.setdefault(mid, []).append(oi)

        # 逆序回退，尽量对应确认时的分摊顺序
        for d_item in sorted(delivery_items, key=lambda x: int(x.id or 0), reverse=True):
            qty = Decimal(str(d_item.delivery_quantity or 0))
            if qty <= 0:
                continue
            mid = int(d_item.material_id or 0)
            if mid <= 0:
                continue
            candidates = list(by_material.get(mid) or [])
            candidates.reverse()
            for oi in candidates:
                if qty <= 0:
                    break
                delivered = Decimal(str(oi.delivered_quantity or 0))
                if delivered <= 0:
                    continue
                take = min(delivered, qty)
                new_delivered = delivered - take
                order_qty = Decimal(str(oi.order_quantity or 0))
                oi.delivered_quantity = new_delivered
                oi.remaining_quantity = max(order_qty - new_delivered, Decimal("0"))
                oi.delivery_status = "待交货" if new_delivered <= 0 else "部分交货"
                await oi.save()
                qty -= take

    async def _split_sales_delivery_item_for_batch_allocations(
        self,
        tenant_id: int,
        delivery_id: int,
        item: SalesDeliveryItem,
        cleaned_allocs: List[Tuple[str, Decimal]],
        target_qty: Decimal,
        item_update: Dict[str, Any],
    ) -> None:
        """销售出库多批分摊：更新首行并按批克隆追加明细。"""
        qty_eps = Decimal("0.0001")
        alloc_sum = sum((q for _, q in cleaned_allocs), Decimal(0))
        if abs(alloc_sum - target_qty) > qty_eps:
            raise ValidationError(
                f"物料 {item.material_code} 多批分摊合计({alloc_sum})须等于本行出库量({target_qty})"
            )
        first_batch, first_qty = cleaned_allocs[0]
        unit_price = Decimal(str(item.unit_price or 0))
        from apps.kuaizhizao.constants.price_type import normalize_price_type
        from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

        header = await SalesDelivery.get(tenant_id=tenant_id, id=delivery_id)
        line_tax = getattr(item, "tax_rate", 0) or 0
        price_type = normalize_price_type(getattr(header, "price_type", None))
        item_update["batch_number"] = first_batch
        item_update["delivery_quantity"] = first_qty
        item_update["total_amount"] = stored_sales_line_amount(
            first_qty,
            unit_price,
            line_tax,
            price_type,
            is_gift=bool(getattr(item, "is_gift", False)),
        )
        await SalesDeliveryItem.filter(
            tenant_id=tenant_id, id=item.id, delivery_id=delivery_id
        ).update(**item_update)
        item = await SalesDeliveryItem.get(tenant_id=tenant_id, id=item.id)
        for batch_no, qty in cleaned_allocs[1:]:
            await SalesDeliveryItem.create(
                tenant_id=tenant_id,
                delivery_id=delivery_id,
                sales_order_item_id=item.sales_order_item_id,
                shipment_notice_item_id=item.shipment_notice_item_id,
                material_id=item.material_id,
                material_code=item.material_code,
                material_name=item.material_name,
                material_spec=item.material_spec,
                material_unit=item.material_unit,
                **_document_line_dual_quantity_write_kwargs(item),
                delivery_quantity=qty,
                unit_price=item.unit_price,
                tax_rate=line_tax,
                unit_cost=item.unit_cost,
                total_amount=stored_sales_line_amount(
                    qty,
                    unit_price,
                    line_tax,
                    price_type,
                    is_gift=bool(getattr(item, "is_gift", False)),
                ),
                is_gift=item.is_gift,
                gift_ref_unit_price=item.gift_ref_unit_price,
                warehouse_id=getattr(item, "warehouse_id", None),
                warehouse_name=getattr(item, "warehouse_name", None),
                location_id=item.location_id,
                location_code=item.location_code,
                batch_number=batch_no,
                expiry_date=item.expiry_date,
                serial_numbers=None,
                demand_id=item.demand_id,
                demand_item_id=item.demand_item_id,
                status=item.status or "待出库",
                notes=item.notes,
            )

    async def _apply_sales_delivery_confirm_item_updates(
        self,
        tenant_id: int,
        delivery_id: int,
        items: List[OutboundConfirmationItem],
    ) -> None:
        """确认出库前写入库位/批号；多批分摊时按批拆明细（一批一扣）。"""
        for item_data in items:
            item = await SalesDeliveryItem.get_or_none(
                tenant_id=tenant_id, id=item_data.item_id, delivery_id=delivery_id
            )
            if not item:
                raise NotFoundError(f"出库明细不存在: {item_data.item_id}")

            item_update: Dict[str, Any] = {}
            if item_data.warehouse_id:
                wid = int(item_data.warehouse_id)
                item_update["warehouse_id"] = wid
                item_update["warehouse_name"] = await _resolve_warehouse_name_by_id(
                    tenant_id,
                    wid,
                    item_data.warehouse_name,
                )
            if item_data.location_id:
                item_update["location_id"] = item_data.location_id
                item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
            elif item_data.location_code is not None:
                code = str(item_data.location_code or "").strip()
                item_update["location_code"] = code or None
                if not code:
                    item_update["location_id"] = None
            if item_data.serial_numbers is not None:
                item_update["serial_numbers"] = json.dumps(item_data.serial_numbers)

            cleaned_allocs = _clean_outbound_batch_allocations(item_data.batch_allocations)

            if len(cleaned_allocs) > 1 and item_data.serial_numbers:
                serials = _parse_serial_numbers(item_data.serial_numbers)
                if serials:
                    raise BusinessLogicError(
                        f"物料 {item.material_code} 启用序列号管理时，确认出库暂不支持同一次拆多批"
                    )

            if len(cleaned_allocs) > 1:
                target_qty = Decimal(str(item.delivery_quantity or 0))
                if target_qty <= 0:
                    raise ValidationError(f"物料 {item.material_code} 出库数量须大于 0")
                await self._split_sales_delivery_item_for_batch_allocations(
                    tenant_id=tenant_id,
                    delivery_id=delivery_id,
                    item=item,
                    cleaned_allocs=cleaned_allocs,
                    target_qty=target_qty,
                    item_update=item_update,
                )
                continue

            if cleaned_allocs:
                batch_no, alloc_qty = cleaned_allocs[0]
                item_update["batch_number"] = batch_no
                if len(cleaned_allocs) == 1 and alloc_qty > 0:
                    from apps.kuaizhizao.constants.price_type import normalize_price_type
                    from apps.kuaizhizao.utils.sales_price_amount import stored_sales_line_amount

                    header = await SalesDelivery.get(tenant_id=tenant_id, id=delivery_id)
                    unit_price = Decimal(str(item.unit_price or 0))
                    item_update["delivery_quantity"] = alloc_qty
                    item_update["total_amount"] = stored_sales_line_amount(
                        alloc_qty,
                        unit_price,
                        getattr(item, "tax_rate", 0) or 0,
                        normalize_price_type(getattr(header, "price_type", None)),
                        is_gift=bool(getattr(item, "is_gift", False)),
                    )
            elif item_data.batch_number:
                item_update["batch_number"] = str(item_data.batch_number).strip() or None

            if item_update:
                await SalesDeliveryItem.filter(
                    tenant_id=tenant_id, id=item_data.item_id, delivery_id=delivery_id
                ).update(**item_update)

    async def confirm_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        confirmed_by: int,
        *,
        confirm_request: Optional[SalesDeliveryConfirmRequest] = None,
        item_batches: Optional[List[SalesDeliveryConfirmItemBatch]] = None,
    ) -> SalesDeliveryResponse:
        """确认出库。

        P2-11：OQC / 授信在 advisory lock 外预校验，缩短锁持有时间；
        锁内 `_confirm_delivery_locked` 重读状态兜底。
        """
        delivery = await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )

        assert_outbound_hub_capability(delivery, "confirm", outbound_type="sales_delivery")

        if delivery.status != "待出库":
            raise BusinessLogicError("只有待出库状态的销售出库单才能确认出库")

        await assert_oqc_before_sales_delivery_confirm(
            tenant_id,
            sales_order_id=delivery.sales_order_id,
            customer_id=delivery.customer_id,
            delivery_items=list(delivery.items or []),
            sales_delivery_id=delivery_id,
        )

        require_finance_orm()
        from apps.kuaizhizao.finance.services.credit_limit_service import CreditLimitService

        await CreditLimitService().validate_customer_exposure(
            tenant_id=tenant_id,
            customer_id=delivery.customer_id,
            customer_name=delivery.customer_name,
            additional_amount=Decimal(str(delivery.total_amount or 0)),
            scene="销售出库确认",
        )

        return await self._confirm_delivery_locked(
            tenant_id=tenant_id,
            delivery_id=delivery_id,
            confirmed_by=confirmed_by,
            confirm_request=confirm_request,
            item_batches=item_batches,
        )

    @serialize_stock_document("sales_delivery", "delivery_id")
    async def _confirm_delivery_locked(
        self,
        tenant_id: int,
        delivery_id: int,
        confirmed_by: int,
        *,
        confirm_request: Optional[SalesDeliveryConfirmRequest] = None,
        item_batches: Optional[List[SalesDeliveryConfirmItemBatch]] = None,
    ) -> SalesDeliveryResponse:
        """确认出库写路径（已在锁外完成 OQC/授信预校验）。"""
        async with reuse_or_begin_transaction():
            delivery = await self.get_sales_delivery_by_id(tenant_id, delivery_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(delivery, "confirm", outbound_type="sales_delivery")

            if delivery.status != "待出库":
                raise BusinessLogicError("只有待出库状态的销售出库单才能确认出库")

            resolved_item_batches = item_batches
            if confirm_request and confirm_request.item_batches is not None:
                resolved_item_batches = confirm_request.item_batches

            if confirm_request:
                update_dict = {}
                if confirm_request.warehouse_id:
                    update_dict["warehouse_id"] = confirm_request.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirm_request.warehouse_id,
                        confirm_request.warehouse_name,
                    )
                if confirm_request.notes:
                    update_dict["notes"] = confirm_request.notes
                if update_dict:
                    await SalesDelivery.filter(tenant_id=tenant_id, id=delivery_id).update(**update_dict)
                    delivery = await self.get_sales_delivery_by_id(tenant_id, delivery_id)

                if confirm_request.items:
                    await self._apply_sales_delivery_confirm_item_updates(
                        tenant_id=tenant_id,
                        delivery_id=delivery_id,
                        items=confirm_request.items,
                    )
                    resolved_item_batches = None

            if resolved_item_batches is not None:
                line_rows = await SalesDeliveryItem.filter(
                    tenant_id=tenant_id, delivery_id=delivery_id
                ).all()
                active_ids = {
                    it.id
                    for it in line_rows
                    if Decimal(str(it.delivery_quantity or 0)) > Decimal("0")
                }
                patch = {row.item_id: (row.batch_no or "").strip() for row in resolved_item_batches}
                if active_ids and set(patch.keys()) != active_ids:
                    raise ValidationError(
                        "确认出库须逐行提交批号（需与所有出库数量大于 0 的明细 id 一一对应）"
                    )
                # 仅在有非空批号时写入；避免前端表格内控件未同步到 Form 时提交空串，把库内已有批号清空，
                # 进而导致批号管理物料扣库校验失败并整单事务回滚（单据仍为待出库）。
                for it in line_rows:
                    if it.id not in patch:
                        continue
                    bn = patch[it.id]
                    if bn:
                        it.batch_number = bn
                        await it.save()

            # 使用 ORM save 更新表头，避免部分环境下 QuerySet.update 命中异常或与事务交互问题
            sd_row = await SalesDelivery.get_or_none(
                tenant_id=tenant_id,
                id=delivery_id,
                deleted_at__isnull=True,
            )
            if not sd_row:
                raise NotFoundError(f"销售出库单不存在或已删除: {delivery_id}")

            from apps.kuaizhizao.utils.inbound_confirm_helper import resolve_outbound_confirm_deliverer

            deliverer_id, deliverer_name = await resolve_outbound_confirm_deliverer(
                confirmed_by=confirmed_by,
                confirmation_data=confirm_request,
                get_user_name=self.get_user_name,
                existing_deliverer_id=getattr(sd_row, "deliverer_id", None),
                existing_deliverer_name=getattr(sd_row, "deliverer_name", None),
            )
            time_source = (
                confirm_request.delivery_time
                if confirm_request and confirm_request.delivery_time
                else getattr(sd_row, "delivery_time", None)
            )
            confirm_time = coerce_business_datetime_to_utc(time_source)

            sd_row.status = "已出库"
            sd_row.deliverer_id = deliverer_id
            sd_row.deliverer_name = deliverer_name
            sd_row.delivery_time = confirm_time
            sd_row.updated_by = confirmed_by
            await sd_row.save()

            # 更新库存（扣减）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService
                from apps.master_data.models.material import Material

                delivery = await SalesDelivery.get(tenant_id=tenant_id, id=delivery_id)
                items = await SalesDeliveryItem.filter(
                    tenant_id=tenant_id, delivery_id=delivery_id
                ).all()
                require_finance_orm()
                from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService
                await InventoryCostService().apply_sales_delivery_outbound_costs(tenant_id, items)
                material_ids = list({it.material_id for it in items if getattr(it, "material_id", None)})
                materials = await Material.filter(
                    tenant_id=tenant_id,
                    id__in=material_ids,
                    deleted_at__isnull=True,
                ).all() if material_ids else []
                material_by_id = {m.id: m for m in materials}
                for item in items:
                    qty = item.delivery_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    mat = material_by_id.get(item.material_id)
                    if mat:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=mat,
                            batch_number=getattr(item, "batch_number", None),
                            serial_numbers=_coerce_sales_delivery_item_serials(
                                getattr(item, "serial_numbers", None)
                            ),
                            quantity=qty,
                            scene="销售出库确认",
                        )
                biz_config = await BusinessConfigService().get_business_config(tenant_id)
                enforce_fifo = (
                    biz_config.get("parameters", {})
                    .get("warehouse", {})
                    .get("fifo", False)
                )
                location_required, _auto_outbound = await _get_warehouse_policy_flags(tenant_id)
                header_wh_id = delivery.warehouse_id if delivery.warehouse_id else None
                for item in items:
                    qty = item.delivery_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    material_label = str(
                        getattr(item, "material_name", None)
                        or getattr(item, "material_code", None)
                        or item.material_id
                    )
                    line_wh = getattr(item, "warehouse_id", None)
                    wh_id = int(line_wh) if line_wh and int(line_wh) > 0 else header_wh_id
                    resolved_loc_id, resolved_loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=wh_id,
                        location_id=getattr(item, "location_id", None),
                        location_code=getattr(item, "location_code", None),
                        material_label=material_label,
                        direction_label="出库",
                    )
                    if resolved_loc_id != getattr(item, "location_id", None) or (
                        resolved_loc_code
                        and resolved_loc_code != getattr(item, "location_code", None)
                    ):
                        await SalesDeliveryItem.filter(
                            tenant_id=tenant_id, id=item.id, delivery_id=delivery_id
                        ).update(
                            location_id=resolved_loc_id,
                            location_code=resolved_loc_code,
                        )
                        item.location_id = resolved_loc_id
                        item.location_code = resolved_loc_code
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=resolved_loc_id,
                        location_code=resolved_loc_code,
                        scene="销售出库确认",
                        material_label=material_label,
                    )
                    if not wh_id:
                        raise BusinessLogicError(
                            f"物料 {item.material_code} 缺少出库仓库，无法确认出库"
                        )
                    posting = _convert_line_to_posting_quantities(
                        quantity=Decimal(str(qty)),
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    item_serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        serial_nos=item_serial_nos or None,
                        source_type="sales_delivery",
                        source_doc_id=delivery_id,
                        source_doc_code=delivery.delivery_code,
                        enforce_fifo=enforce_fifo,
                        movement_type="sales_delivery",
                        from_warehouse_id=wh_id,
                        idempotency_key=f"sales_delivery:{delivery_id}:dec:{item.id}",
                        operator_id=deliverer_id,
                        operator_name=deliverer_name,
                    )
            except BusinessLogicError:
                raise
            except ValueError as inv_e:
                logger.error("销售出库确认-更新库存失败: {}", inv_e)
                raise BusinessLogicError(str(inv_e) or "库存不足，无法出库")
            except Exception as inv_e:
                logger.error("销售出库确认-更新库存失败: {}", inv_e)
                raise

            await self._consume_shipment_notice_reservation_after_delivery(
                tenant_id=tenant_id,
                delivery=delivery,
                delivery_items=items,
                updated_by=confirmed_by,
            )

            so_id = getattr(delivery, "sales_order_id", None)
            if so_id:
                await self._apply_confirmed_delivery_to_sales_order_items(
                    tenant_id=tenant_id,
                    sales_order_id=int(so_id),
                    delivery_items=items,
                )

            for line in items:
                qty = line.delivery_quantity or Decimal(0)
                if qty <= 0:
                    continue
                line.status = "已出库"
                line.delivery_time = confirm_time
                await line.save()

        updated_delivery = await self.get_sales_delivery_by_id(tenant_id, delivery_id)

        # 自动生成应收单：必须在出库主事务提交之后执行。create_receivable 内部另有 in_transaction()，
        # 与外层嵌套时部分环境下会导致出库/库存更新被回滚，但接口仍返回成功体（用户看到成功提示但单据未过账）。
        # 收入确认策略为「以开票为准」时不在此处生成应收，避免与销项发票路径重复记账。
        from apps.kuaizhizao.services.document_recognition import (
            revenue_recognition_from_doc,
            should_auto_receivable_on_sales_delivery,
        )

        delivery_strategy = revenue_recognition_from_doc(updated_delivery)
        if not should_auto_receivable_on_sales_delivery(delivery_strategy):
            return await self._finish_sales_delivery_confirm_with_silent_push(
                tenant_id, confirmed_by, delivery_id, updated_delivery
            )
        try:
            require_finance_orm()
            from apps.kuaizhizao.finance.services.finance_service import ReceivableService
            require_finance_orm()
            from apps.kuaizhizao.finance.schemas.finance import ReceivableCreate
            from apps.kuaizhizao.models.sales_order import SalesOrder
            from apps.kuaizhizao.services.contract_milestone_billing_service import ContractMilestoneBillingService

            require_finance_orm()
            from apps.kuaizhizao.finance.services.receivable_pull_service import ReceivablePullService

            receivable_service = ReceivableService()
            receivable_pull_service = ReceivablePullService()
            delivery_row = await SalesDelivery.get(tenant_id=tenant_id, id=delivery_id)
            billing_svc = ContractMilestoneBillingService()
            if delivery_row.sales_order_id:
                so = await SalesOrder.get_or_none(
                    tenant_id=tenant_id, id=int(delivery_row.sales_order_id), deleted_at__isnull=True
                )
                if so:
                    contract_id = int(so.contract_id) if getattr(so, "contract_id", None) else None
                    if await billing_svc.should_skip_shipment_receivable_for_order(
                        tenant_id,
                        so.customer_id,
                        contract_id,
                        sales_order_id=int(so.id),
                    ):
                        try:
                            await billing_svc.auto_generate_delivery_milestone_receivables_on_shipment(
                                tenant_id, int(so.id), confirmed_by
                            )
                        except Exception as milestone_exc:
                            logger.exception(
                                "销售出库单 %s 按到货收款节点自动生成应收失败（不影响出库确认）: %s",
                                delivery_row.delivery_code,
                                milestone_exc,
                            )
                        raise _SkipAutoReceivableOnConfirm()
            pull_preview = await receivable_pull_service.preview_pull_from_sales_delivery(
                tenant_id, delivery_id
            )
            if pull_preview.get("has_blocking_issues"):
                logger.info(
                    "销售出库单 %s 跳过自动生成应收：%s",
                    delivery_row.delivery_code,
                    pull_preview.get("blocking_reason"),
                )
                raise _SkipAutoReceivableOnConfirm()
            preview_row = (pull_preview.get("items") or [{}])[0]
            remaining_gross = (
                Decimal(str(preview_row.get("quantity") or 0))
                - Decimal(str(preview_row.get("pushed_quantity") or 0))
            ).quantize(Decimal("0.01"))
            if remaining_gross <= 0:
                raise _SkipAutoReceivableOnConfirm()
            pull_plan = await receivable_pull_service.plan_pull_receivable_amounts(
                tenant_id=tenant_id,
                source_type="sales_delivery",
                source_id=delivery_id,
                net_amount=remaining_gross,
                preview=pull_preview,
                recognition_gross=True,
            )
            total_amount = Decimal(str(pull_plan["ar_total"]))
            require_finance_orm()
            from apps.kuaizhizao.finance.services.finance_due_date import resolve_partner_due_date

            biz_date = to_site_date(resolve_business_datetime())
            due_date = await resolve_partner_due_date(
                tenant_id, "customer", int(delivery_row.customer_id), biz_date
            )
            receivable_data = ReceivableCreate(
                source_type="销售出库",
                source_id=delivery_id,
                source_code=delivery_row.delivery_code,
                customer_id=delivery_row.customer_id,
                customer_name=delivery_row.customer_name,
                total_amount=float(total_amount),
                received_amount=0.0,
                remaining_amount=float(total_amount),
                due_date=due_date,
                business_date=biz_date,
                status="未收款",
                notes=f"由销售出库单 {delivery_row.delivery_code} 自动生成",
            )
            sales_order_id_for_prepay = pull_plan.get("sales_order_id")
            # 勿再包 reuse_or_begin_transaction：create_receivable 内已有 in_transaction()，二层嵌套会死锁或导致提交后读不到单据。
            receivable = await receivable_service.create_receivable(
                tenant_id=tenant_id,
                receivable_data=receivable_data,
                created_by=confirmed_by,
            )
            await receivable_pull_service.create_pull_relation(
                tenant_id=tenant_id,
                source_type="sales_delivery",
                source_id=delivery_id,
                source_code=str(delivery_row.delivery_code or delivery_id),
                receivable_id=int(receivable.id),
                receivable_code=str(receivable.receivable_code),
                created_by=confirmed_by,
            )
            if sales_order_id_for_prepay:
                await receivable_pull_service.auto_apply_after_receivable_created(
                    tenant_id,
                    receivable_id=int(receivable.id),
                    sales_order_id=int(sales_order_id_for_prepay),
                    operator_id=confirmed_by,
                )
            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                    link_finance_document_relation,
                    record_finance_accounting_event,
                )

                await link_finance_document_relation(
                    tenant_id=tenant_id,
                    source_type="sales_delivery",
                    source_id=delivery_id,
                    source_code=delivery_row.delivery_code,
                    target_type="receivable",
                    target_id=receivable.id,
                    target_code=getattr(receivable, "receivable_code", None),
                    relation_desc="销售出库确认自动生成应收单",
                    created_by=confirmed_by,
                )
                await record_finance_accounting_event(
                    tenant_id=tenant_id,
                    event_type="SALES_DELIVERY_TO_RECEIVABLE",
                    business_type="receivable",
                    source_doc_type="sales_delivery",
                    source_doc_id=delivery_id,
                    source_doc_code=delivery_row.delivery_code,
                    target_doc_type="Receivable",
                    target_doc_id=receivable.id,
                    target_doc_code=receivable.receivable_code,
                    amount=total_amount,
                    operator_id=confirmed_by,
                    notes=f"销售出库单 {delivery_row.delivery_code} 自动生成应收单",
                )
            except Exception as rel_e:
                logger.warning("创建销售出库→应收单 单据关联/会计事件失败: %s", rel_e)
        except _SkipAutoReceivableOnConfirm:
            pass
        except BusinessLogicError:
            raise
        except Exception as e:
            logger.exception(
                "销售出库单 %s 自动生成应收或核销预收失败: %s",
                getattr(updated_delivery, "delivery_code", delivery_id),
                e,
            )
            detail = str(e).strip() if str(e).strip() else e.__class__.__name__
            raise BusinessLogicError(
                f"销售出库单 {getattr(updated_delivery, 'delivery_code', delivery_id)} "
                f"自动生成应收或核销预收失败：{detail}"
            ) from e

        return await self._finish_sales_delivery_confirm_with_silent_push(
            tenant_id, confirmed_by, delivery_id, updated_delivery
        )

    async def import_from_data(
        self,
        tenant_id: int,
        data: List[List[Any]],
        created_by: int
    ) -> Dict[str, Any]:
        """
        从二维数组数据批量导入销售出库单
        
        接收前端 uni_import 组件传递的二维数组数据，批量创建销售出库单。
        数据格式：第一行为表头，第二行为示例数据（跳过），从第三行开始为实际数据。
        
        Args:
            tenant_id: 租户ID
            data: 二维数组数据（从 uni_import 组件传递）
            created_by: 创建人ID
            
        Returns:
            Dict: 导入结果（成功数、失败数、错误列表）
        """
        if not data or len(data) < 2:
            raise ValidationError("导入数据格式错误：至少需要表头和示例数据行")
        
        # 解析表头（第一行，索引0）
        headers = [str(cell).strip() if cell is not None else '' for cell in data[0]]
        
        # 表头字段映射（支持中英文）
        header_map = {
            '销售订单编号': 'sales_order_code',
            '*销售订单编号': 'sales_order_code',
            'sales_order_code': 'sales_order_code',
            '*sales_order_code': 'sales_order_code',
            '客户名称': 'customer_name',
            'customer_name': 'customer_name',
            '仓库名称': 'warehouse_name',
            'warehouse_name': 'warehouse_name',
            '出库时间': 'delivery_time',
            'delivery_time': 'delivery_time',
            '发货方式': 'shipping_method',
            'shipping_method': 'shipping_method',
            '物流单号': 'tracking_number',
            'tracking_number': 'tracking_number',
            '收货地址': 'shipping_address',
            'shipping_address': 'shipping_address',
            '备注': 'notes',
            'notes': 'notes',
        }
        
        # 找到表头索引
        header_index_map = {}
        for idx, header in enumerate(headers):
            if header and header in header_map:
                header_index_map[header_map[header]] = idx
        
        # 验证必填字段
        required_fields = ['sales_order_code']
        missing_fields = [f for f in required_fields if f not in header_index_map]
        if missing_fields:
            raise ValidationError(f"缺少必填字段：{', '.join(missing_fields)}")
        
        # 解析数据行（从第三行开始，索引2，跳过表头和示例数据行）
        rows = data[2:] if len(data) > 2 else []
        
        # 过滤空行
        non_empty_rows = [
            (row, idx + 3) for idx, row in enumerate(rows)
            if any(cell is not None and str(cell).strip() for cell in row)
        ]
        
        if not non_empty_rows:
            raise ValidationError("没有可导入的数据行（所有行都为空）")
        
        success_count = 0
        failure_count = 0
        errors = []
        
        # 获取销售订单信息（用于填充客户信息）
        from apps.kuaizhizao.models.sales_order import SalesOrder
        
        for row, row_idx in non_empty_rows:
            try:
                # 解析行数据
                delivery_data = {}
                for field, col_idx in header_index_map.items():
                    if col_idx < len(row):
                        value = row[col_idx]
                        if value is not None:
                            value_str = str(value).strip()
                            if value_str:
                                # 日期字段需要转换
                                if field == 'delivery_time':
                                    try:
                                        from datetime import datetime as dt
                                        # 尝试多种日期格式
                                        for fmt in ['%Y-%m-%d %H:%M:%S', '%Y-%m-%d', '%Y/%m/%d', '%Y.%m.%d']:
                                            try:
                                                delivery_data[field] = dt.strptime(value_str, fmt)
                                                break
                                            except ValueError:
                                                continue
                                        else:
                                            raise ValueError(f"日期格式错误：{value_str}")
                                    except Exception as e:
                                        errors.append({
                                            "row": row_idx,
                                            "error": f"日期格式错误：{value_str}，错误：{str(e)}"
                                        })
                                        failure_count += 1
                                        break
                                else:
                                    delivery_data[field] = value_str
                
                # 验证必填字段
                if not delivery_data.get('sales_order_code'):
                    errors.append({
                        "row": row_idx,
                        "error": "销售订单编号为空"
                    })
                    failure_count += 1
                    continue
                
                # 查找销售订单
                sales_order = await SalesOrder.get_or_none(
                    tenant_id=tenant_id,
                    order_code=delivery_data['sales_order_code']
                )
                if not sales_order:
                    errors.append({
                        "row": row_idx,
                        "error": f"销售订单不存在：{delivery_data['sales_order_code']}"
                    })
                    failure_count += 1
                    continue
                
                # 构建创建数据
                from apps.kuaizhizao.schemas.warehouse import SalesDeliveryCreate, SalesDeliveryItemCreate
                
                # 获取订单明细（用于创建出库单明细）
                from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
                order_items = await SalesOrderItem.filter(
                    tenant_id=tenant_id,
                    sales_order_id=sales_order.id
                ).all()
                
                if not order_items:
                    errors.append({
                        "row": row_idx,
                        "error": f"销售订单没有明细：{delivery_data['sales_order_code']}"
                    })
                    failure_count += 1
                    continue
                
                # 构建出库单明细
                delivery_items = []
                for item in order_items:
                    if item.remaining_quantity > 0:
                        delivery_items.append(SalesDeliveryItemCreate(
                            material_id=item.material_id,
                            material_code=item.material_code,
                            material_name=item.material_name,
                            material_unit=item.material_unit,
                            delivery_quantity=item.remaining_quantity,
                            unit_price=item.unit_price,
                            total_amount=item.remaining_quantity * item.unit_price
                        ))
                
                if not delivery_items:
                    errors.append({
                        "row": row_idx,
                        "error": f"销售订单没有可出库的明细：{delivery_data['sales_order_code']}"
                    })
                    failure_count += 1
                    continue
                
                delivery_wh_id, delivery_wh_name = await _resolve_warehouse_identity(
                    tenant_id=tenant_id,
                    warehouse_id=delivery_data.get("warehouse_id"),
                    warehouse_name=delivery_data.get("warehouse_name"),
                )

                # 创建出库单
                delivery_create_data = SalesDeliveryCreate(
                    sales_order_id=sales_order.id,
                    sales_order_code=sales_order.order_code,
                    customer_id=sales_order.customer_id,
                    customer_name=sales_order.customer_name,
                    warehouse_id=delivery_wh_id,
                    warehouse_name=delivery_wh_name,
                    delivery_time=resolve_business_datetime(delivery_data.get('delivery_time')),
                    items=delivery_items,
                    shipping_method=delivery_data.get('shipping_method'),
                    tracking_number=delivery_data.get('tracking_number'),
                    shipping_address=delivery_data.get('shipping_address'),
                    notes=delivery_data.get('notes')
                )
                
                await self.create_sales_delivery(
                    tenant_id=tenant_id,
                    delivery_data=delivery_create_data,
                    created_by=created_by
                )
                
                success_count += 1
                
            except Exception as e:
                errors.append({
                    "row": row_idx,
                    "error": f"导入失败：{str(e)}"
                })
                failure_count += 1
                logger.error(f"导入销售出库单失败（第{row_idx}行）：{str(e)}")
        
        return {
            "success": True,
            "message": f"导入完成：成功 {success_count} 条，失败 {failure_count} 条",
            "data": {
                "success_count": success_count,
                "failure_count": failure_count,
                "errors": errors
            }
        }

    async def export_to_excel(
        self,
        tenant_id: int,
        **filters
    ) -> str:
        """
        导出销售出库单到Excel文件
        
        Args:
            tenant_id: 租户ID
            **filters: 过滤条件
            
        Returns:
            str: Excel文件路径
        """
        import csv
        import os
        import tempfile
        from datetime import datetime
        
        # 查询所有符合条件的销售出库单（不分页）
        deliveries, _total = await self.list_sales_deliveries(tenant_id, skip=0, limit=10000, **filters)
        
        # 创建导出目录
        export_dir = os.path.join(tempfile.gettempdir(), 'riveredge_exports')
        os.makedirs(export_dir, exist_ok=True)
        
        # 生成文件名
        timestamp = resolve_business_datetime().strftime('%Y%m%d_%H%M%S')
        filename = f"sales_deliveries_{timestamp}.csv"
        file_path = os.path.join(export_dir, filename)
        
        # 写入CSV文件
        with open(file_path, 'w', newline='', encoding='utf-8-sig') as f:
            writer = csv.writer(f)
            
            # 写入表头
            writer.writerow([
                '出库单编号', '销售订单编号', '客户名称', '仓库名称',
                '出库时间', '状态', '总数量', '总金额',
                '发货方式', '物流单号', '收货地址', '备注', '创建时间'
            ])
            
            # 写入数据
            for delivery in deliveries:
                writer.writerow([
                    delivery.delivery_code,
                    delivery.sales_order_code or '',
                    delivery.customer_name or '',
                    delivery.warehouse_name or '',
                    to_api_isoformat(delivery.delivery_time) if delivery.delivery_time else '',
                    delivery.status,
                    str(delivery.total_quantity) if delivery.total_quantity else '0',
                    str(delivery.total_amount) if delivery.total_amount else '0',
                    delivery.shipping_method or '',
                    delivery.tracking_number or '',
                    delivery.shipping_address or '',
                    delivery.notes or '',
                    to_api_isoformat(delivery.created_at) if delivery.created_at else '',
                ])
        
        return file_path


class PurchaseReceiptService(AppBaseService[PurchaseReceipt]):
    """采购入库单服务"""

    def __init__(self):
        super().__init__(PurchaseReceipt)
        self.business_config_service = BusinessConfigService()

    @serialize_stock_create("purchase_receipt")
    async def create_purchase_receipt(self, tenant_id: int, receipt_data: PurchaseReceiptCreate, created_by: int) -> PurchaseReceiptResponse:
        """创建采购入库单"""
        created_receipt_id: Optional[int] = None
        response: Optional[PurchaseReceiptResponse] = None
        user_info = await self.get_user_info(created_by)
        today = today_site_str()
        # 取号在建单事务前：无外层事务时短事务释放序号锁，避免并发「通知仓库」互相堵死
        code = await self.generate_code(tenant_id, "PURCHASE_RECEIPT_CODE", prefix=f"PR{today}")

        # 让步接收等外层事务内创建：复用外层，避免 NestedTransaction 提前独立提交
        async with reuse_or_begin_transaction():
            # 创建入库单头
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                PURCHASE_RECEIPT_COMPUTED_HEADER_FIELDS,
            )

            receipt_dict = receipt_data.model_dump(
                exclude_unset=True,
                exclude={
                    "items",
                    "created_by",
                    "receipt_code",
                    *PURCHASE_RECEIPT_COMPUTED_HEADER_FIELDS,
                },
            )
            receipt_dict.update({
                'tenant_id': tenant_id,
                'receipt_code': code,  # 使用生成的编码
                'created_by': created_by,
                'created_by_name': user_info.get("name", ""),
                'updated_by': created_by,
                'updated_by_name': user_info.get("name", ""),
            })
            from apps.kuaizhizao.utils.kingdee_warehouse_operator_utils import (
                resolve_document_operator_number,
            )

            buyer_id = int(receipt_dict.get("buyer_id") or 0)
            if buyer_id > 0:
                buyer_op = await resolve_document_operator_number(
                    tenant_id,
                    buyer_id,
                    explicit=receipt_dict.get("buyer_operator_number"),
                )
                if buyer_op:
                    receipt_dict["buyer_operator_number"] = buyer_op

            from apps.kuaizhizao.models.purchase_order import PurchaseOrder
            from apps.kuaizhizao.services.document_recognition import resolve_payable_for_downstream

            # 空白建单：0/缺省 → NULL（FK 不接受占位 0）
            po_id_raw = receipt_dict.get("purchase_order_id")
            if po_id_raw is None:
                po_id_raw = getattr(receipt_data, "purchase_order_id", None)
            po_id = int(po_id_raw or 0)
            if po_id <= 0:
                receipt_dict["purchase_order_id"] = None
                if not str(receipt_dict.get("purchase_order_code") or "").strip():
                    receipt_dict["purchase_order_code"] = ""
                po_id = 0
            else:
                receipt_dict["purchase_order_id"] = po_id

            po_upstream = None
            if po_id > 0:
                po_upstream = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=po_id)
            pay_fields_set = getattr(receipt_data, "model_fields_set", set()) or set()
            provided_pay = (
                receipt_dict.get("payable_recognition")
                if "payable_recognition" in pay_fields_set
                else None
            )
            receipt_dict["payable_recognition"] = await resolve_payable_for_downstream(
                tenant_id,
                receipt_dict.get("supplier_id") or getattr(receipt_data, "supplier_id", None),
                upstream=po_upstream,
                provided=provided_pay,
            )
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                normalize_po_tax_rate_to_percent,
            )

            if receipt_dict.get("tax_rate") is None and po_upstream is not None:
                receipt_dict["tax_rate"] = float(
                    normalize_po_tax_rate_to_percent(getattr(po_upstream, "tax_rate", None))
                )
            elif receipt_dict.get("tax_rate") is not None:
                receipt_dict["tax_rate"] = float(
                    normalize_po_tax_rate_to_percent(receipt_dict.get("tax_rate"))
                )

            from apps.master_data.config.partner_settlement_codes import (
                coerce_partner_payment_method_code,
                normalize_purchase_receipt_pay_mode,
            )

            # 付款方式以采购订单为准：未显式传入或空时继承订单 payment_method_code
            pay_mode_provided = "pay_mode" in pay_fields_set
            normalized_pay = (
                normalize_purchase_receipt_pay_mode(receipt_dict.get("pay_mode"))
                if pay_mode_provided
                else None
            )
            if normalized_pay is None and po_upstream is not None:
                normalized_pay = coerce_partner_payment_method_code(
                    getattr(po_upstream, "payment_method_code", None)
                )
            receipt_dict["pay_mode"] = normalized_pay

            from apps.kuaizhizao.constants.purchase_order_type import (
                load_and_assert_purchase_order_type_materials,
                normalize_purchase_order_type,
            )

            requested_order_type = normalize_purchase_order_type(
                receipt_dict.get("order_type")
                if "order_type" in pay_fields_set
                else getattr(receipt_data, "order_type", None)
            )
            if po_upstream is not None:
                po_order_type = normalize_purchase_order_type(getattr(po_upstream, "order_type", None))
                if "order_type" in pay_fields_set and requested_order_type != po_order_type:
                    raise ValidationError("采购入库类型须与来源采购订单一致")
                receipt_dict["order_type"] = po_order_type
            else:
                receipt_dict["order_type"] = requested_order_type

            from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

            service_purchase_header = is_service_purchase_order_type(receipt_dict["order_type"])
            apply_purchase_receipt_header_warehouse(
                receipt_dict,
                service=service_purchase_header,
                required=True,
            )

            line_material_ids = [
                int(getattr(it, "material_id", 0) or 0) for it in (receipt_data.items or [])
            ]
            await load_and_assert_purchase_order_type_materials(
                tenant_id,
                receipt_dict["order_type"],
                line_material_ids,
                document_label="采购入库单",
            )

            receipt_dict["review_status"] = "草稿"
            receipt_dict["status"] = str(receipt_dict.get("status") or "待入库").strip() or "待入库"
            if receipt_dict.get("receipt_time") is not None:
                receipt_dict["receipt_time"] = resolve_business_datetime(
                    receipt_dict["receipt_time"]
                )
            receipt = await PurchaseReceipt.create(**receipt_dict)
            
            # 创建入库单明细
            total_quantity = Decimal(0)
            total_amount = Decimal(0)
            
            # 获取供应商编码（用于批号规则变量）
            supplier_code = None
            location_required, _ = await _get_warehouse_policy_flags(tenant_id)
            config = await self.business_config_service.get_business_config(tenant_id)
            quality_params = config.get("parameters", {}).get("quality", {})
            require_incoming_inspection = bool(quality_params.get("require_incoming_inspection_for_receipt"))
            supplier_id = getattr(receipt_data, "supplier_id", None)
            if supplier_id:
                from apps.master_data.models.supplier import Supplier
                supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=supplier_id, deleted_at__isnull=True)
                if supplier:
                    supplier_code = supplier.code

            pending_po_received: Dict[int, Decimal] = {}
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                normalize_po_tax_rate_to_percent as _norm_line_tax_pct,
                resolve_purchase_receipt_line_excl_amount,
            )
            from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

            poi_ids = sorted(
                {
                    int(getattr(i, "purchase_order_item_id", 0) or 0)
                    for i in (receipt_data.items or [])
                    if int(getattr(i, "purchase_order_item_id", 0) or 0) > 0
                }
            )
            poi_by_id: Dict[int, PurchaseOrderItem] = {}
            if poi_ids:
                for poi in await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=poi_ids):
                    poi_by_id[int(poi.id)] = poi

            receipt_items = list(receipt_data.items or [])
            from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item
            from apps.kuaizhizao.utils.document_line_material_snapshot import (
                enrich_line_dicts_with_partner_snapshots,
                snapshot_kwargs_for_orm,
            )

            material_by_id = await _load_document_line_materials(
                tenant_id,
                [int(getattr(it, "material_id", 0) or 0) for it in receipt_items],
                alive_only=True,
            )
            unit_lookup = await _load_unit_name_lookup(tenant_id)
            snap_supplier_id = int(supplier_id or 0) or None
            preview_dicts = [it.model_dump(exclude_unset=True) for it in receipt_items]
            enriched_lines = (
                await enrich_line_dicts_with_partner_snapshots(
                    tenant_id,
                    partner_type="supplier" if snap_supplier_id else None,
                    partner_id=snap_supplier_id,
                    lines=[
                        {
                            "material_id": row.get("material_id"),
                            "material_spec": row.get("material_spec"),
                            "material_model": row.get("material_model"),
                            "partner_material_code": row.get("partner_material_code"),
                            "partner_material_name": row.get("partner_material_name"),
                        }
                        for row in preview_dicts
                    ],
                )
                if preview_dicts
                else []
            )
            from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

            service_purchase_create = is_service_purchase_order_type(receipt_dict.get("order_type"))
            pr_line_rows: List[PurchaseReceiptItem] = []
            for item_data, enriched_line in zip(receipt_items, enriched_lines):
                item_dict = item_data.model_dump(exclude_unset=True)
                clear_blank_purchase_receipt_line_warehouse(item_dict)
                # 确保数量字段是Decimal类型
                receipt_quantity = Decimal(str(item_data.receipt_quantity))
                unit_price = Decimal(str(item_data.unit_price))

                purchase_order_item_id = int(getattr(item_data, "purchase_order_item_id", 0) or 0)
                if purchase_order_item_id > 0:
                    await _assert_purchase_receipt_tolerance_for_po_item(
                        tenant_id,
                        purchase_order_item_id,
                        receipt_quantity,
                        getattr(item_data, "material_name", None) or getattr(item_data, "material_code", "未知物料"),
                        extra_pending_qty=pending_po_received.get(purchase_order_item_id, Decimal("0")),
                    )
                    pending_po_received[purchase_order_item_id] = (
                        pending_po_received.get(purchase_order_item_id, Decimal("0")) + receipt_quantity
                    )
                
                material = material_by_id.get(int(item_data.material_id))
                if not material:
                    raise ValidationError(f"物料不存在: {item_data.material_id}")
                if not str(item_dict.get("material_code") or "").strip():
                    item_dict["material_code"] = str(material.main_code or material.code or "").strip()
                if not str(item_dict.get("material_name") or "").strip():
                    item_dict["material_name"] = str(material.name or "").strip()
                if not item_dict.get("material_code") or not item_dict.get("material_name"):
                    raise ValidationError(f"物料 {item_data.material_id} 缺少编码或名称")
                item_dict["material_unit"] = await _canonical_material_unit(
                    tenant_id,
                    unit=item_dict.get("material_unit"),
                    material=material,
                    unit_lookup=unit_lookup,
                )
                batch_no = await ensure_batch_no_for_item(
                    tenant_id=tenant_id,
                    material=material,
                    item_data=item_data,
                    supplier_code=supplier_code,
                )
                if batch_no is not None:
                    item_dict["batch_number"] = batch_no
                material_label = item_dict.get("material_name") or item_dict.get("material_code") or "未知物料"
                await _resolve_line_location_into_mapping(
                    tenant_id,
                    warehouse_id=getattr(item_data, "warehouse_id", None) or item_dict.get("warehouse_id"),
                    location_id=getattr(item_data, "location_id", None) or item_dict.get("location_id"),
                    location_code=getattr(item_data, "location_code", None) or item_dict.get("location_code"),
                    material_label=material_label,
                    direction_label="入库",
                    target=item_dict,
                )
                if not service_purchase_create:
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=item_dict.get("location_id"),
                        location_code=item_dict.get("location_code"),
                        scene="采购入库",
                        material_label=material_label,
                    )
                    await _validate_purchase_line_warehouse_location_match(
                        tenant_id,
                        warehouse_id=getattr(item_data, "warehouse_id", None) or item_dict.get("warehouse_id"),
                        location_id=item_dict.get("location_id"),
                        material_label=material_label,
                    )
                
                line_total = (
                    Decimal(str(item_data.total_amount))
                    if item_data.total_amount is not None
                    else None
                )
                line_excl = resolve_purchase_receipt_line_excl_amount(
                    receipt_quantity=receipt_quantity,
                    unit_price=unit_price,
                    purchase_order_item_id=purchase_order_item_id if purchase_order_item_id > 0 else None,
                    line_total_amount=line_total,
                    poi_by_id=poi_by_id,
                )
                line_tax_raw = getattr(item_data, "tax_rate", None)
                if line_tax_raw is None and purchase_order_item_id > 0:
                    poi = poi_by_id.get(purchase_order_item_id)
                    if poi is not None:
                        line_tax_raw = getattr(poi, "tax_rate", None)
                if line_tax_raw is None:
                    line_tax_raw = receipt.tax_rate
                line_tax_pct = float(_norm_line_tax_pct(line_tax_raw)) if line_tax_raw is not None else 0.0
                display_unit = _purchase_receipt_display_unit_price_from_item(item_data)
                item_dict.update({
                    'tenant_id': tenant_id,
                    'receipt_id': receipt.id,
                    'receipt_quantity': receipt_quantity,
                    'unit_price': unit_price,
                    'total_amount': line_excl,
                    'tax_rate': line_tax_pct if line_tax_pct > 0 else None,
                })
                if display_unit is not None:
                    item_dict["display_unit_price"] = display_unit
                resolved_qualified_qty, resolved_unqualified_qty, resolved_quality_status = _resolve_purchase_item_quality_fields(
                    receipt_quantity=receipt_quantity,
                    qualified_quantity=getattr(item_data, "qualified_quantity", None),
                    unqualified_quantity=getattr(item_data, "unqualified_quantity", None),
                    quality_status=getattr(item_data, "quality_status", None),
                    require_incoming_inspection=require_incoming_inspection,
                )
                item_dict["qualified_quantity"] = resolved_qualified_qty
                item_dict["unqualified_quantity"] = resolved_unqualified_qty
                item_dict["quality_status"] = resolved_quality_status
                # 空白建单明细：0 → NULL（FK 不接受占位 0）
                poi_id = int(item_dict.get("purchase_order_item_id") or 0)
                item_dict["purchase_order_item_id"] = poi_id if poi_id > 0 else None

                if not str(item_dict.get("material_spec") or "").strip():
                    item_dict["material_spec"] = enriched_line.get("material_spec")
                item_dict.update(snapshot_kwargs_for_orm(enriched_line))

                pr_line_rows.append(PurchaseReceiptItem(**item_dict))
                
                total_quantity += receipt_quantity
                total_amount += line_excl
            if pr_line_rows:
                await PurchaseReceiptItem.bulk_create(pr_line_rows)
            
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                sync_purchase_receipt_header_amounts,
            )
            from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem as _PRI

            created_items = await _PRI.filter(
                tenant_id=tenant_id, receipt_id=receipt.id, deleted_at__isnull=True
            ).all()
            await sync_purchase_receipt_header_amounts(
                tenant_id,
                int(receipt.id),
                receipt=receipt,
                lines=created_items,
                poi_by_id=poi_by_id,
            )

            created_receipt_id = receipt.id
            response = PurchaseReceiptResponse.model_validate(receipt)

        # 单据关联放在建单事务外：避免历史 Nested 回滚误毁入库单，且不拖长序号锁
        purchase_order_id = int(getattr(receipt_data, "purchase_order_id", None) or 0)
        if created_receipt_id is not None and purchase_order_id > 0:
            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
                from apps.kuaizhizao.models.purchase_order import PurchaseOrder

                po = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=purchase_order_id)
                if po and response is not None:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="purchase_order",
                            source_id=purchase_order_id,
                            source_code=po.order_code,
                            source_name=getattr(po, "order_name", None) or po.order_code,
                            target_type="purchase_receipt",
                            target_id=created_receipt_id,
                            target_code=response.receipt_code,
                            target_name=None,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="采购订单创建采购入库单",
                        ),
                        created_by=created_by,
                    )
            except Exception as e:
                logger.warning("建立采购订单→采购入库 单据关联失败: %s", e)

        if created_receipt_id is not None:
            from apps.kuaizhizao.services.quality_automation_service import QualityAutomationService

            await QualityAutomationService().maybe_auto_create_iqc_from_purchase_receipt(
                tenant_id=tenant_id,
                purchase_receipt_id=created_receipt_id,
                created_by=created_by,
            )
        return response

    async def list_purchase_order_receipt_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        order_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口采购订单行：可转采购入库的剩余明细。"""
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem, effective_po_item_outstanding
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            derive_purchase_order_capabilities,
        )
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter

        po_query = PurchaseOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if order_id is not None:
            po_query = po_query.filter(id=int(order_id))
        po_query = apply_pull_query_document_date_filter(
            po_query, field="order_date", date_from=date_from, date_to=date_to
        )
        orders = await po_query.only(
            "id", "order_code", "order_date", "status", "supplier_id", "supplier_name"
        )
        order_by_id = {int(o.id): o for o in orders}
        if not order_by_id:
            return {"data": [], "total": 0}
        await sync_purchase_order_receipt_quantities_batch(tenant_id, order_by_id.keys())
        items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id, order_id__in=list(order_by_id.keys())
        ).all()
        occupied_by_item = await occupied_purchase_receipt_qty_by_po_item_ids(
            tenant_id, list(order_by_id.keys())
        )
        from apps.master_data.services.material_service import (
            resolve_primary_default_warehouse_from_material,
        )

        kw = (keyword or "").strip().lower()
        material_ids = {
            int(item.material_id)
            for item in items
            if getattr(item, "material_id", None)
        }
        default_wh_by_material: Dict[int, tuple[Optional[int], Optional[str]]] = {}
        for mid in material_ids:
            material_wh = await resolve_primary_default_warehouse_from_material(
                tenant_id, material_id=mid
            )
            if material_wh and material_wh[0]:
                default_wh_by_material[mid] = (int(material_wh[0]), material_wh[1])
            else:
                default_wh_by_material[mid] = (None, None)

        lines: List[Dict[str, Any]] = []
        for item in items:
            order = order_by_id.get(int(item.order_id))
            if not order:
                continue
            qty = float(item.ordered_quantity or 0)
            if qty <= 0:
                continue
            outstanding = float(effective_po_item_outstanding(item))
            occupied = float(occupied_by_item.get(int(item.id), 0))
            remaining = max(0.0, outstanding - occupied)
            can_push = derive_purchase_order_capabilities(
                order,
                has_items=True,
                has_outstanding=outstanding > 0,
                has_pushable_receipt_outstanding=remaining > 0,
            ).push_receipt.allowed
            selectable = can_push and remaining > 0
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            order_code = str(order.order_code or "").strip()
            supplier_name = str(order.supplier_name or "").strip()
            if kw:
                haystack = " ".join(
                    [
                        order_code,
                        supplier_name,
                        material_code,
                        material_name,
                        material_spec,
                    ]
                ).lower()
                if kw not in haystack:
                    continue
            mid = int(item.material_id) if item.material_id else 0
            line_wh_id, line_wh_name = default_wh_by_material.get(mid, (None, None))
            order_date = getattr(order, "order_date", None)
            document_date = str(order_date)[:10] if order_date else None
            lines.append(
                {
                    "id": int(item.id),
                    "order_id": int(item.order_id),
                    "order_code": order.order_code,
                    "supplier_id": order.supplier_id,
                    "supplier_name": order.supplier_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.unit or "件",
                    "suggested_quantity": qty,
                    "pushed_quantity": max(0.0, qty - remaining),
                    "remaining_quantity": remaining,
                    "required_date": str(item.required_date) if item.required_date else None,
                    "document_date": document_date,
                    "order_date": document_date,
                    "warehouse_id": line_wh_id,
                    "warehouse_name": line_wh_name,
                }
            )
        # 单据日期优先倒序，同日再按单号倒序（新单在前）
        lines.sort(
            key=lambda r: (
                str(r.get("document_date") or r.get("order_date") or ""),
                str(r.get("order_code") or ""),
                int(r.get("id") or 0),
            ),
            reverse=True,
        )
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_purchase_receipts_from_po_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
        line_warehouses: Optional[Dict[int, int]] = None,
    ) -> Dict[str, Any]:
        """按采购订单行 id 建采购入库单，可跨多张订单；同供应商合并一张。

        line_warehouses: 行级入库仓库 {purchase_order_item_id: warehouse_id}；
        未传时回落物料默认仓，再回落租户可用仓（与采购下推入库一致）。
        """
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem, effective_po_item_outstanding
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            assert_purchase_order_capability,
        )
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.services.purchase_service import PurchaseService
        from apps.kuaizhizao.utils.warehouse_resolver import resolve_inbound_warehouse_for_purchase_push

        selected_ids = [int(v) for v in item_ids if v is not None]
        line_wh_map: Dict[int, int] = {}
        if line_warehouses:
            for k, v in line_warehouses.items():
                try:
                    item_key = int(k)
                    wh_val = int(v)
                except (TypeError, ValueError):
                    continue
                if item_key > 0 and wh_val > 0:
                    line_wh_map[item_key] = wh_val
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可入库采购订单明细")
        items = await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可入库的采购订单行")
        order_ids = sorted({int(i.order_id) for i in items})
        orders = await PurchaseOrder.filter(
            tenant_id=tenant_id, id__in=order_ids, deleted_at__isnull=True
        ).all()
        order_by_id = {int(o.id): o for o in orders}
        if len(order_by_id) != len(order_ids):
            raise NotFoundError("采购订单不存在")
        await sync_purchase_order_receipt_quantities_batch(tenant_id, order_ids)
        items = await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        occupied_by_item = await occupied_purchase_receipt_qty_by_po_item_ids(tenant_id, order_ids)

        def _max_receipt_qty(po_item: PurchaseOrderItem) -> float:
            outstanding = float(effective_po_item_outstanding(po_item))
            occupied = float(occupied_by_item.get(int(po_item.id), 0))
            return max(0.0, outstanding - occupied)

        for order in orders:
            order_items = [i for i in items if int(i.order_id) == int(order.id)]
            has_outstanding = any(float(effective_po_item_outstanding(i)) > 0 for i in order_items)
            has_pushable = any(_max_receipt_qty(i) > 0 for i in order_items)
            assert_purchase_order_capability(
                order,
                "push_receipt",
                has_items=True,
                has_outstanding=has_outstanding,
                has_pushable_receipt_outstanding=has_pushable,
            )

        from apps.kuaizhizao.constants.purchase_order_type import normalize_purchase_order_type

        groups: Dict[tuple[int, str], List[PurchaseOrderItem]] = {}
        for item in items:
            po_row = order_by_id[int(item.order_id)]
            group_key = (
                int(po_row.supplier_id or 0),
                normalize_purchase_order_type(getattr(po_row, "order_type", None)),
            )
            groups.setdefault(group_key, []).append(item)

        purchase_service = PurchaseService()
        receipts_out: List[Dict[str, Any]] = []
        for (_sid, _order_type), group_items in groups.items():
            source_order_ids = sorted({int(i.order_id) for i in group_items})
            primary = order_by_id[source_order_ids[0]]
            source_codes = " ".join(order_by_id[oid].order_code for oid in source_order_ids)
            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            receipt_items: List[PurchaseReceiptItemCreate] = []
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                normalize_po_tax_rate_to_percent,
            )

            for item in group_items:
                qty = _max_receipt_qty(item)
                if qty <= 0:
                    continue
                if not item.material_id:
                    raise ValidationError("采购订单存在缺失物料ID的明细，无法下推采购入库")
                try:
                    unit_price = float(item.unit_price or 0)
                except (TypeError, ValueError):
                    raise ValidationError(
                        f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推采购入库"
                    )
                material_label = str(item.material_code or item.material_name or item.id)
                explicit_wh = line_wh_map.get(int(item.id))
                try:
                    line_wh_id, line_wh_name = await resolve_inbound_warehouse_for_purchase_push(
                        tenant_id,
                        material_id=int(item.material_id),
                        explicit_warehouse_id=explicit_wh,
                    )
                except ValidationError as err:
                    if explicit_wh is None:
                        raise ValidationError(
                            f"请为物料 {material_label} 选择入库仓库"
                        ) from err
                    raise
                if not line_wh_name:
                    line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id)
                loc_id, loc_code = await _default_location_if_required(
                    tenant_id,
                    line_wh_id,
                    material_label=material_label,
                )
                if header_wh_id is None:
                    header_wh_id = line_wh_id
                    header_wh_name = line_wh_name
                snapshot = await purchase_service._resolve_po_item_receipt_snapshot(tenant_id, item)
                line_tax_pct = float(
                    normalize_po_tax_rate_to_percent(
                        getattr(item, "tax_rate", None) or getattr(primary, "tax_rate", None)
                    )
                )
                dual_for_push = document_line_dual_quantity_for_push(
                    item,
                    source_primary_qty=getattr(item, "ordered_quantity", None),
                    push_primary_qty=qty,
                )
                receipt_items.append(
                    PurchaseReceiptItemCreate(
                        purchase_order_item_id=int(item.id),
                        material_id=item.material_id,
                        material_code=snapshot["material_code"],
                        material_name=snapshot["material_name"],
                        material_unit=snapshot["material_unit"],
                        receipt_quantity=qty,
                        unit_price=unit_price,
                        total_amount=qty * unit_price,
                        tax_rate=line_tax_pct if line_tax_pct > 0 else None,
                        qualified_quantity=qty,
                        unqualified_quantity=0,
                        warehouse_id=line_wh_id,
                        warehouse_name=line_wh_name,
                        location_id=loc_id,
                        location_code=loc_code,
                        **dual_for_push,
                    )
                )
            if not receipt_items or header_wh_id is None:
                continue

            po_tax_pct = float(normalize_po_tax_rate_to_percent(getattr(primary, "tax_rate", None)))
            created = await self.create_purchase_receipt(
                tenant_id=tenant_id,
                receipt_data=PurchaseReceiptCreate(
                    purchase_order_id=primary.id,
                    purchase_order_code=primary.order_code,
                    order_type=normalize_purchase_order_type(getattr(primary, "order_type", None)),
                    supplier_id=primary.supplier_id,
                    supplier_name=primary.supplier_name,
                    buyer_id=getattr(primary, "buyer_id", None),
                    buyer_name=getattr(primary, "buyer_name", None),
                    department_id=getattr(primary, "department_id", None),
                    department_name=getattr(primary, "department_name", None),
                    tax_rate=po_tax_pct if po_tax_pct > 0 else None,
                    currency=str(getattr(primary, "currency", None) or "CNY").strip() or "CNY",
                    pay_mode=getattr(primary, "payment_method_code", None),
                    payable_recognition=getattr(primary, "payable_recognition", None),
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, header_wh_id
                    ),
                    status="草稿",
                    review_status="草稿",
                    notes=f"从采购订单 {source_codes} 下推生成",
                    items=receipt_items,
                ),
                created_by=created_by,
            )
            for oid in source_order_ids[1:]:
                source = order_by_id[oid]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="purchase_order",
                            source_id=source.id,
                            source_code=source.order_code,
                            target_type="purchase_receipt",
                            target_id=created.id,
                            target_code=created.receipt_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="采购订单下推采购入库单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立采购订单→采购入库关联失败: %s", rel_err)
            receipts_out.append({
                "receipt_id": created.id,
                "receipt_code": created.receipt_code,
                "order_id": primary.id,
                "order_code": primary.order_code,
            })
        if not receipts_out:
            raise BusinessLogicError("所选明细无法生成采购入库单")
        first = receipts_out[0]
        msg = (
            f"转单成功，共生成 {len(receipts_out)} 张采购入库单"
            if len(receipts_out) > 1
            else "采购入库单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "receipt_id": first["receipt_id"],
            "receipt_code": first["receipt_code"],
            "receipts": receipts_out,
        }

    async def list_receipt_notice_receipt_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        notice_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口收货通知行：可转采购入库的剩余明细。"""
        from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
        from apps.kuaizhizao.models.receipt_notice_item import ReceiptNoticeItem
        from apps.kuaizhizao.services.document_action_policy.receipt_notice import (
            derive_receipt_notice_capabilities,
        )
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter

        notice_query = ReceiptNotice.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if notice_id is not None:
            notice_query = notice_query.filter(id=int(notice_id))
        notice_query = apply_pull_query_document_date_filter(
            notice_query,
            field="planned_receipt_date",
            date_from=date_from,
            date_to=date_to,
        )
        notices = await notice_query.only(
            "id", "notice_code", "status", "supplier_id", "supplier_name",
            "purchase_order_id", "purchase_order_code", "purchase_receipt_id",
            "planned_receipt_date",
        )
        notice_by_id = {int(n.id): n for n in notices}
        if not notice_by_id:
            return {"data": [], "total": 0}
        items = await ReceiptNoticeItem.filter(
            tenant_id=tenant_id, notice_id__in=list(notice_by_id.keys())
        ).all()
        occupied_by_item = await occupied_purchase_receipt_qty_by_notice_item_ids(
            tenant_id, [int(item.id) for item in items]
        )
        consumed_statuses = {"已通知", "已入库"}
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            notice = notice_by_id.get(int(item.notice_id))
            if not notice:
                continue
            qty = float(item.notice_quantity or 0)
            if qty <= 0:
                continue
            occupied = float(occupied_by_item.get(int(item.id), 0))
            status = str(notice.status or "").strip()
            if status in consumed_statuses and occupied <= 0:
                remaining = 0.0
            else:
                remaining = max(0.0, qty - occupied)
            can_push = derive_receipt_notice_capabilities(
                notice,
                has_items=True,
                has_warehouse=True,
            ).notify.allowed
            selectable = can_push and remaining > 0
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            planned = getattr(notice, "planned_receipt_date", None)
            document_date = str(planned)[:10] if planned else None
            lines.append(
                {
                    "id": int(item.id),
                    "notice_id": int(item.notice_id),
                    "notice_code": notice.notice_code,
                    "document_date": document_date,
                    "planned_receipt_date": document_date,
                    "purchase_order_id": notice.purchase_order_id,
                    "purchase_order_code": notice.purchase_order_code,
                    "supplier_id": notice.supplier_id,
                    "supplier_name": notice.supplier_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.material_unit or "件",
                    "suggested_quantity": qty,
                    "pushed_quantity": occupied,
                    "remaining_quantity": remaining,
                }
            )
        lines.sort(key=lambda r: str(r.get("document_date") or ""), reverse=True)
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_purchase_receipts_from_notice_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
    ) -> Dict[str, Any]:
        """按收货通知行 id 建采购入库单，可跨多张通知；同供应商合并一张。"""
        from apps.kuaizhizao.models.receipt_notice import ReceiptNotice
        from apps.kuaizhizao.models.receipt_notice_item import ReceiptNoticeItem
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_action_policy.receipt_notice import (
            assert_receipt_notice_capability,
        )
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.master_data.services.material_service import (
            resolve_primary_default_warehouse_from_material,
        )

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可入库收货通知明细")
        items = await ReceiptNoticeItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可入库的收货通知行")
        notice_ids = sorted({int(i.notice_id) for i in items})
        notices = await ReceiptNotice.filter(
            tenant_id=tenant_id, id__in=notice_ids, deleted_at__isnull=True
        ).all()
        notice_by_id = {int(n.id): n for n in notices}
        if len(notice_by_id) != len(notice_ids):
            raise NotFoundError("收货通知单不存在")
        occupied_by_item = await occupied_purchase_receipt_qty_by_notice_item_ids(tenant_id, selected_ids)
        consumed_statuses = {"已通知", "已入库"}

        def _max_receipt_qty(notice_item: ReceiptNoticeItem) -> float:
            notice = notice_by_id[int(notice_item.notice_id)]
            qty = float(notice_item.notice_quantity or 0)
            occupied = float(occupied_by_item.get(int(notice_item.id), 0))
            if str(notice.status or "").strip() in consumed_statuses and occupied <= 0:
                return 0.0
            return max(0.0, qty - occupied)

        for notice in notices:
            notice_items = [i for i in items if int(i.notice_id) == int(notice.id)]
            has_line_warehouse = any(getattr(ni, "warehouse_id", None) for ni in notice_items)
            assert_receipt_notice_capability(
                notice,
                "notify",
                has_items=True,
                has_warehouse=getattr(notice, "warehouse_id", None) is not None or has_line_warehouse,
            )

        groups: Dict[int, List[ReceiptNoticeItem]] = {}
        for item in items:
            groups.setdefault(int(notice_by_id[int(item.notice_id)].supplier_id or 0), []).append(item)

        receipts_out: List[Dict[str, Any]] = []
        created_by_notice: Dict[int, Any] = {}
        for _sid, group_items in groups.items():
            source_notice_ids = sorted({int(i.notice_id) for i in group_items})
            primary = notice_by_id[source_notice_ids[0]]
            source_codes = " ".join(notice_by_id[nid].notice_code for nid in source_notice_ids)
            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            receipt_items: List[PurchaseReceiptItemCreate] = []
            for item in group_items:
                qty = _max_receipt_qty(item)
                if qty <= 0:
                    continue
                if not item.material_id:
                    raise ValidationError("收货通知存在缺失物料ID的明细，无法下推采购入库")
                try:
                    unit_price = float(item.unit_price or 0)
                except (TypeError, ValueError):
                    raise ValidationError(
                        f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推采购入库"
                    )
                line_wh_id = int(item.warehouse_id) if getattr(item, "warehouse_id", None) else None
                line_wh_name = getattr(item, "warehouse_name", None)
                if line_wh_id is None:
                    material_wh = await resolve_primary_default_warehouse_from_material(
                        tenant_id, material_id=int(item.material_id)
                    )
                    if not material_wh or not material_wh[0]:
                        raise ValidationError(
                            f"请为物料 {item.material_code or item.material_name or item.id} 维护默认仓库"
                        )
                    line_wh_id, line_wh_name = int(material_wh[0]), material_wh[1]
                if not line_wh_name:
                    line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id)
                loc_id, loc_code = await _default_location_if_required(
                    tenant_id,
                    line_wh_id,
                    material_label=str(item.material_code or item.material_name or item.id),
                )
                if header_wh_id is None:
                    header_wh_id = line_wh_id
                    header_wh_name = line_wh_name
                from apps.kuaizhizao.utils.document_line_material_snapshot import (
                    partner_snapshot_fields_from_source_line,
                )
                receipt_items.append(
                    PurchaseReceiptItemCreate(
                        purchase_order_item_id=int(item.purchase_order_item_id or 0),
                        receipt_notice_item_id=int(item.id),
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        material_unit=item.material_unit or "件",
                        receipt_quantity=qty,
                        unit_price=unit_price,
                        total_amount=qty * unit_price,
                        qualified_quantity=qty,
                        unqualified_quantity=0,
                        warehouse_id=line_wh_id,
                        warehouse_name=line_wh_name,
                        location_id=loc_id,
                        location_code=loc_code,
                        **partner_snapshot_fields_from_source_line(item),
                    )
                )
            if not receipt_items or header_wh_id is None:
                continue
            created = await self.create_purchase_receipt(
                tenant_id=tenant_id,
                receipt_data=PurchaseReceiptCreate(
                    purchase_order_id=int(primary.purchase_order_id or 0),
                    purchase_order_code=str(primary.purchase_order_code or ""),
                    supplier_id=primary.supplier_id,
                    supplier_name=primary.supplier_name,
                    department_id=getattr(primary, "department_id", None),
                    department_name=getattr(primary, "department_name", None),
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, header_wh_id
                    ),
                    status="草稿",
                    review_status="草稿",
                    notes=f"从收货通知 {source_codes} 下推生成",
                    items=receipt_items,
                ),
                created_by=created_by,
            )
            for nid in source_notice_ids:
                created_by_notice[nid] = created
                source = notice_by_id[nid]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="receipt_notice",
                            source_id=source.id,
                            source_code=source.notice_code,
                            target_type="purchase_receipt",
                            target_id=created.id,
                            target_code=created.receipt_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="收货通知下推采购入库单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立收货通知→采购入库关联失败: %s", rel_err)
            receipts_out.append({
                "receipt_id": created.id,
                "receipt_code": created.receipt_code,
                "notice_id": primary.id,
                "notice_code": primary.notice_code,
            })
        if not receipts_out:
            raise BusinessLogicError("所选明细无法生成采购入库单")
        all_notice_items = await ReceiptNoticeItem.filter(
            tenant_id=tenant_id, notice_id__in=notice_ids
        ).all()
        occupied_after = await occupied_purchase_receipt_qty_by_notice_item_ids(
            tenant_id, [int(i.id) for i in all_notice_items]
        )
        for nid in notice_ids:
            notice = notice_by_id[nid]
            notice_items = [i for i in all_notice_items if int(i.notice_id) == nid]
            remaining_any = False
            for ni in notice_items:
                qty = float(ni.notice_quantity or 0)
                occupied = float(occupied_after.get(int(ni.id), 0))
                if max(0.0, qty - occupied) > 0:
                    remaining_any = True
                    break
            if remaining_any:
                continue
            created = created_by_notice.get(nid)
            if created is None:
                continue
            await ReceiptNotice.filter(tenant_id=tenant_id, id=nid).update(
                status="已通知",
                notified_at=resolve_business_datetime(),
                updated_by=created_by,
                purchase_receipt_id=created.id,
                purchase_receipt_code=created.receipt_code,
            )
        first = receipts_out[0]
        msg = (
            f"转单成功，共生成 {len(receipts_out)} 张采购入库单"
            if len(receipts_out) > 1
            else "采购入库单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "receipt_id": first["receipt_id"],
            "receipt_code": first["receipt_code"],
            "receipts": receipts_out,
        }

    async def get_purchase_receipt_by_id(self, tenant_id: int, receipt_id: int) -> PurchaseReceiptWithItemsResponse:
        """根据ID获取采购入库单（含明细）"""
        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_receipt_lifecycle, get_document_milestones

        receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)
        if not receipt:
            raise NotFoundError(f"采购入库单不存在: {receipt_id}")
        await receipt.refresh_from_db()
        # 库内真实状态（独立 SELECT）：避免实例缓存/validate_assignment 导致响应 status 仍为旧值
        _st_rows = await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).values("status")
        if _st_rows and _st_rows[0].get("status") is not None:
            receipt.status = _st_rows[0]["status"]
        items = await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).all()
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            sync_purchase_receipt_header_amounts,
        )

        await sync_purchase_receipt_header_amounts(
            tenant_id,
            receipt_id,
            receipt=receipt,
            lines=items,
        )
        await receipt.refresh_from_db()
        items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id, receipt_id=receipt_id, deleted_at__isnull=True
        ).all()
        from apps.kuaizhizao.finance.services.finance_tax import money_to_json_float
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            compute_purchase_receipt_settlement_gross_from_lines,
        )
        from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

        poi_ids = {
            int(i.purchase_order_item_id or 0)
            for i in items
            if int(i.purchase_order_item_id or 0) > 0
        }
        poi_by_id: Dict[int, PurchaseOrderItem] = {}
        if poi_ids:
            for poi in await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=list(poi_ids)):
                poi_by_id[int(poi.id)] = poi

        resp = PurchaseReceiptWithItemsResponse.model_validate(receipt)
        milestones = await get_document_milestones(receipt.tenant_id, "purchase_receipt", receipt.id)
        resp.lifecycle = get_purchase_receipt_lifecycle(receipt, milestones=milestones)
        resp.items = [
            _build_purchase_receipt_item_response(i, receipt=receipt, poi_by_id=poi_by_id)
            for i in items
        ]
        if _st_rows and _st_rows[0].get("status") is not None:
            resp = resp.model_copy(update={"status": _st_rows[0]["status"]})
        if items:
            settlement = compute_purchase_receipt_settlement_gross_from_lines(
                receipt, items, poi_by_id
            )
            resp = resp.model_copy(
                update={"settlement_gross": money_to_json_float(settlement)}
            )
        # #region agent log
        _agent_debug_ndjson(
            "get_purchase_receipt_by_id:status_sync",
            "db_vs_resp_status",
            {
                "receipt_id": receipt_id,
                "from_values": (_st_rows[0]["status"] if _st_rows else None),
                "resp_status_final": getattr(resp, "status", None),
            },
            "H10",
            run_id="post-fix",
        )
        # #endregion
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            derive_inbound_hub_capabilities,
        )
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_record

        resp = resp.model_copy(
            update={
                "capabilities": derive_inbound_hub_capabilities(
                    receipt,
                    receipt_type="purchase",
                    has_items=len(items) > 0,
                )
            }
        )
        audit_required = await audit_enabled_for(tenant_id, "purchase_receipt")
        return await enrich_record(
            tenant_id,
            "purchase_receipt",
            resp,
            audit_enabled=audit_required,
        )

    async def update_purchase_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        receipt_data: PurchaseReceiptUpdate,
        updated_by: int,
    ) -> PurchaseReceiptResponse:
        """更新采购入库单（草稿/待入库可编辑明细数量）。"""
        async with in_transaction():
            receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True)
            if not receipt:
                raise NotFoundError(f"采购入库单不存在: {receipt_id}")
            if receipt.status not in ("草稿", "draft", "DRAFT", "待入库"):
                raise BusinessLogicError("只有草稿或待入库状态的采购入库单可修改")
            from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES
            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                purchase_receipt_mutation_block_reason,
            )

            block_reason = purchase_receipt_mutation_block_reason(receipt)
            if block_reason:
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(block_reason, "当前审核状态不可编辑")
                )

            from apps.kuaizhizao.constants.purchase_order_type import (
                load_and_assert_purchase_order_type_materials,
                normalize_purchase_order_type,
            )
            from apps.kuaizhizao.models.purchase_order import PurchaseOrder

            update_fields_set = getattr(receipt_data, "model_fields_set", set()) or set()

            # 更新入库单头
            user_info = await self.get_user_info(updated_by)
            from apps.kuaizhizao.finance.services.purchase_settlement import (
                PURCHASE_RECEIPT_COMPUTED_HEADER_FIELDS,
                sync_purchase_receipt_header_amounts,
            )

            receipt_dict = receipt_data.model_dump(
                exclude_unset=True,
                exclude={
                    "items",
                    "receipt_code",
                    "status",
                    "review_status",
                    "reviewer_id",
                    "reviewer_name",
                    "review_time",
                    "review_remarks",
                    *PURCHASE_RECEIPT_COMPUTED_HEADER_FIELDS,
                },
            )
            if not int(receipt_dict.get("purchase_order_id") or 0):
                receipt_dict.pop("purchase_order_id", None)
            if not str(receipt_dict.get("purchase_order_code") or "").strip():
                receipt_dict.pop("purchase_order_code", None)
            if "pay_mode" in receipt_dict:
                from apps.master_data.config.partner_settlement_codes import (
                    normalize_purchase_receipt_pay_mode,
                )

                receipt_dict["pay_mode"] = normalize_purchase_receipt_pay_mode(
                    receipt_dict.get("pay_mode")
                )
            po_id = int(receipt_dict.get("purchase_order_id") or receipt.purchase_order_id or 0)
            po_upstream = (
                await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=po_id)
                if po_id > 0
                else None
            )
            effective_order_type = normalize_purchase_order_type(
                receipt_dict.get("order_type")
                if "order_type" in update_fields_set
                else getattr(receipt, "order_type", None)
            )
            if po_upstream is not None:
                po_order_type = normalize_purchase_order_type(getattr(po_upstream, "order_type", None))
                if "order_type" in update_fields_set and effective_order_type != po_order_type:
                    raise ValidationError("采购入库类型须与来源采购订单一致")
                effective_order_type = po_order_type
            receipt_dict["order_type"] = effective_order_type
            from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

            apply_purchase_receipt_header_warehouse(
                receipt_dict,
                service=is_service_purchase_order_type(effective_order_type),
                required=False,
            )

            if receipt_dict.get("receipt_time") is not None:
                receipt_dict["receipt_time"] = resolve_business_datetime(
                    receipt_dict["receipt_time"]
                )

            # 采购员变更后按用户工号重算；禁止沿用表单里上一任的 buyer_operator_number
            if (
                "buyer_id" in update_fields_set
                or "buyer_operator_number" in update_fields_set
                or "buyer_name" in update_fields_set
            ):
                from apps.kuaizhizao.utils.kingdee_warehouse_operator_utils import (
                    resolve_document_operator_number,
                )

                buyer_id_for_resolve = int(
                    receipt_dict["buyer_id"]
                    if "buyer_id" in receipt_dict
                    else (receipt.buyer_id or 0)
                )
                receipt_dict["buyer_operator_number"] = await resolve_document_operator_number(
                    tenant_id,
                    buyer_id_for_resolve if buyer_id_for_resolve > 0 else None,
                    explicit=(
                        receipt_dict.get("buyer_operator_number")
                        if "buyer_operator_number" in receipt_dict
                        else None
                    ),
                )

            receipt_dict["updated_by"] = updated_by
            receipt_dict["updated_by_name"] = user_info.get("name", "")
            await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(**receipt_dict)

            # 全量替换明细（前端会传完整明细）
            if receipt_data.items is not None:
                await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).delete()
                total_quantity = Decimal(0)
                total_amount = Decimal(0)
                config = await self.business_config_service.get_business_config(tenant_id)
                quality_params = config.get("parameters", {}).get("quality", {})
                require_incoming_inspection = bool(quality_params.get("require_incoming_inspection_for_receipt"))
                supplier_code = None
                supplier_id = getattr(receipt, "supplier_id", None) or getattr(receipt_data, "supplier_id", None)
                if supplier_id:
                    from apps.master_data.models.supplier import Supplier

                    supplier = await Supplier.get_or_none(tenant_id=tenant_id, id=supplier_id, deleted_at__isnull=True)
                    if supplier:
                        supplier_code = supplier.code
                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                pending_po_received: Dict[int, Decimal] = {}
                from apps.kuaizhizao.finance.services.purchase_settlement import (
                    normalize_po_tax_rate_to_percent as _norm_upd_line_tax,
                    resolve_purchase_receipt_line_excl_amount,
                )
                from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

                poi_ids = sorted(
                    {
                        int(getattr(i, "purchase_order_item_id", 0) or 0)
                        for i in receipt_data.items
                        if int(getattr(i, "purchase_order_item_id", 0) or 0) > 0
                    }
                )
                poi_by_id: Dict[int, PurchaseOrderItem] = {}
                if poi_ids:
                    for poi in await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=poi_ids):
                        poi_by_id[int(poi.id)] = poi

                from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item
                from apps.kuaizhizao.utils.document_line_material_snapshot import (
                    enrich_line_dicts_with_partner_snapshots,
                    snapshot_kwargs_for_orm,
                )

                receipt_items = list(receipt_data.items)
                from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

                service_purchase_update = is_service_purchase_order_type(effective_order_type)
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in receipt_items],
                    alive_only=True,
                )
                snap_supplier_id = int(supplier_id or 0) or None
                preview_dicts = [it.model_dump(exclude_unset=True) for it in receipt_items]
                enriched_lines = (
                    await enrich_line_dicts_with_partner_snapshots(
                        tenant_id,
                        partner_type="supplier" if snap_supplier_id else None,
                        partner_id=snap_supplier_id,
                        lines=[
                            {
                                "material_id": row.get("material_id"),
                                "material_spec": row.get("material_spec"),
                                "material_model": row.get("material_model"),
                                "partner_material_code": row.get("partner_material_code"),
                                "partner_material_name": row.get("partner_material_name"),
                            }
                            for row in preview_dicts
                        ],
                    )
                    if preview_dicts
                    else []
                )
                pr_line_rows: List[PurchaseReceiptItem] = []
                for item_data, enriched_line in zip(receipt_items, enriched_lines):
                    qty = Decimal(str(item_data.receipt_quantity or 0))
                    if qty <= 0:
                        raise ValidationError(f"物料 {item_data.material_code} 的实际数量必须大于 0")
                    unit_price = Decimal(str(item_data.unit_price or 0))

                    purchase_order_item_id = int(getattr(item_data, "purchase_order_item_id", 0) or 0)
                    line_total = (
                        Decimal(str(item_data.total_amount))
                        if item_data.total_amount is not None
                        else None
                    )
                    line_amount = resolve_purchase_receipt_line_excl_amount(
                        receipt_quantity=qty,
                        unit_price=unit_price,
                        purchase_order_item_id=purchase_order_item_id if purchase_order_item_id > 0 else None,
                        line_total_amount=line_total,
                        poi_by_id=poi_by_id,
                    )
                    if purchase_order_item_id > 0:
                        from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

                        await PurchaseOrderItem.filter(
                            tenant_id=tenant_id,
                            id=purchase_order_item_id,
                        ).select_for_update().first()

                        await _assert_purchase_receipt_tolerance_for_po_item(
                            tenant_id,
                            purchase_order_item_id,
                            qty,
                            getattr(item_data, "material_name", None) or getattr(item_data, "material_code", "未知物料"),
                            exclude_receipt_id=receipt_id,
                            extra_pending_qty=pending_po_received.get(purchase_order_item_id, Decimal("0")),
                        )
                        pending_po_received[purchase_order_item_id] = (
                            pending_po_received.get(purchase_order_item_id, Decimal("0")) + qty
                        )

                    material_label = (
                        getattr(item_data, "material_name", None)
                        or getattr(item_data, "material_code", "未知物料")
                    )
                    item_dict = item_data.model_dump(exclude_unset=True)
                    clear_blank_purchase_receipt_line_warehouse(item_dict)
                    await _resolve_line_location_into_mapping(
                        tenant_id,
                        warehouse_id=getattr(item_data, "warehouse_id", None) or item_dict.get("warehouse_id"),
                        location_id=getattr(item_data, "location_id", None) or item_dict.get("location_id"),
                        location_code=getattr(item_data, "location_code", None) or item_dict.get("location_code"),
                        material_label=material_label,
                        direction_label="入库",
                        target=item_dict,
                    )
                    if not service_purchase_update:
                        _validate_location_if_required(
                            location_required=location_required,
                            location_id=item_dict.get("location_id"),
                            location_code=item_dict.get("location_code"),
                            scene="采购入库",
                            material_label=material_label,
                        )
                        await _validate_purchase_line_warehouse_location_match(
                            tenant_id,
                            warehouse_id=getattr(item_data, "warehouse_id", None) or item_dict.get("warehouse_id"),
                            location_id=item_dict.get("location_id"),
                            material_label=material_label,
                        )

                    material = material_by_id.get(int(getattr(item_data, "material_id", 0) or 0))
                    auto_batch_no = None
                    if material:
                        auto_batch_no = await ensure_batch_no_for_item(
                            tenant_id=tenant_id,
                            material=material,
                            item_data=item_data,
                            supplier_code=supplier_code,
                        )
                    line_tax_raw = getattr(item_data, "tax_rate", None)
                    if line_tax_raw is None and purchase_order_item_id > 0:
                        poi = poi_by_id.get(purchase_order_item_id)
                        if poi is not None:
                            line_tax_raw = getattr(poi, "tax_rate", None)
                    if line_tax_raw is None:
                        line_tax_raw = getattr(receipt, "tax_rate", None)
                    line_tax_pct = (
                        float(_norm_upd_line_tax(line_tax_raw)) if line_tax_raw is not None else 0.0
                    )
                    display_unit = _purchase_receipt_display_unit_price_from_item(item_data)
                    item_dict.update({
                        "tenant_id": tenant_id,
                        "receipt_id": receipt_id,
                        "receipt_quantity": qty,
                        "unit_price": unit_price,
                        "total_amount": line_amount,
                        "tax_rate": line_tax_pct if line_tax_pct > 0 else None,
                    })
                    if display_unit is not None:
                        item_dict["display_unit_price"] = display_unit
                    resolved_qualified_qty, resolved_unqualified_qty, resolved_quality_status = _resolve_purchase_item_quality_fields(
                        receipt_quantity=qty,
                        qualified_quantity=getattr(item_data, "qualified_quantity", None),
                        unqualified_quantity=getattr(item_data, "unqualified_quantity", None),
                        quality_status=getattr(item_data, "quality_status", None),
                        require_incoming_inspection=require_incoming_inspection,
                    )
                    item_dict["qualified_quantity"] = resolved_qualified_qty
                    item_dict["unqualified_quantity"] = resolved_unqualified_qty
                    item_dict["quality_status"] = resolved_quality_status
                    if auto_batch_no is not None:
                        item_dict["batch_number"] = auto_batch_no
                    poi_id = int(item_dict.get("purchase_order_item_id") or 0)
                    item_dict["purchase_order_item_id"] = poi_id if poi_id > 0 else None

                    if not str(item_dict.get("material_spec") or "").strip():
                        item_dict["material_spec"] = enriched_line.get("material_spec")
                    item_dict.update(snapshot_kwargs_for_orm(enriched_line))

                    pr_line_rows.append(PurchaseReceiptItem(**item_dict))
                    total_quantity += qty
                    total_amount += line_amount
                if pr_line_rows:
                    await PurchaseReceiptItem.bulk_create(pr_line_rows)

                refreshed = await PurchaseReceipt.get(tenant_id=tenant_id, id=receipt_id)
                from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem as _PRI

                refreshed_items = await _PRI.filter(
                    tenant_id=tenant_id, receipt_id=receipt_id, deleted_at__isnull=True
                ).all()
                await sync_purchase_receipt_header_amounts(
                    tenant_id,
                    receipt_id,
                    receipt=refreshed,
                    lines=refreshed_items,
                    poi_by_id=poi_by_id,
                )

            await sync_purchase_receipt_header_amounts(tenant_id, receipt_id)

            material_ids_for_type: List[int] = []
            if receipt_data.items is not None:
                material_ids_for_type = [
                    int(getattr(it, "material_id", 0) or 0) for it in receipt_data.items
                ]
            else:
                material_ids_for_type = list(
                    await PurchaseReceiptItem.filter(
                        tenant_id=tenant_id,
                        receipt_id=receipt_id,
                        deleted_at__isnull=True,
                    ).values_list("material_id", flat=True)
                )
            await load_and_assert_purchase_order_type_materials(
                tenant_id,
                effective_order_type,
                material_ids_for_type,
                document_label="采购入库单",
            )

            return PurchaseReceiptResponse.model_validate(
                await PurchaseReceipt.get(tenant_id=tenant_id, id=receipt_id)
            )

    async def list_purchase_receipts(
        self, tenant_id: int, skip: int = 0, limit: int = 20, **filters
    ) -> tuple[List[PurchaseReceiptResponse], int]:
        """获取采购入库单列表"""
        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_receipt_lifecycle
        from apps.kuaizhizao.services.warehouse_list_core import (
            PURCHASE_RECEIPT_KEYWORD_FIELDS,
            PURCHASE_RECEIPT_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = PurchaseReceipt.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        # 应用过滤条件
        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('purchase_order_id'):
            query = query.filter(purchase_order_id=filters['purchase_order_id'])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])
        supplier_name = (filters.get("supplier_name") or "").strip()
        if supplier_name:
            query = query.filter(supplier_name__icontains=supplier_name)
        if filters.get("scoped_purchase_order_ids") is not None:
            query = query.filter(purchase_order_id__in=filters["scoped_purchase_order_ids"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=PURCHASE_RECEIPT_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=PURCHASE_RECEIPT_KEYWORD_FIELDS,
            doc_date_field="receipt_time",
            doc_start_date=filters.get("receipt_start_date"),
            doc_end_date=filters.get("receipt_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        receipts = await query.offset(skip).limit(limit).order_by(order_clause)
        out: List[PurchaseReceiptResponse] = []
        for receipt in receipts:
            resp = PurchaseReceiptResponse.model_validate(receipt)
            # 列表与详情共用生命周期计算，避免前端仅按 status 兜底时与「已入库」不一致
            resp.lifecycle = get_purchase_receipt_lifecycle(receipt, milestones=[])
            out.append(resp)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_inbound_hub_list_capabilities,
        )
        receipt_ids = [r.id for r in receipts]
        item_counts = await batch_document_item_counts(
            tenant_id, PurchaseReceiptItem, "receipt_id", receipt_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, PurchaseReceiptItem, "receipt_id", receipt_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, PurchaseReceiptItem, "receipt_id", receipt_ids
        )
        from apps.kuaizhizao.services.payment_application_pull_service import (
            PaymentApplicationPullService,
        )

        push_pa_open = await PaymentApplicationPullService().push_payment_application_open_by_receipt_ids(
            tenant_id, receipt_ids
        )
        push_pr_open = await PurchaseReturnService().push_purchase_return_open_by_receipt_ids(
            tenant_id, receipt_ids
        )
        enriched = enrich_inbound_hub_list_capabilities(
            receipts,
            out,
            "purchase",
            item_counts=item_counts,
            item_previews=item_previews,
            quantity_units=quantity_units,
            push_payment_application_open=push_pa_open,
            push_purchase_return_open=push_pr_open,
        )
        from apps.kuaizhizao.finance.services.finance_tax import money_to_json_float
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            batch_purchase_receipt_settlement_gross,
        )

        gross_map = await batch_purchase_receipt_settlement_gross(tenant_id, receipts)
        if gross_map:
            enriched = [
                r.model_copy(
                    update={
                        "settlement_gross": money_to_json_float(
                            gross_map[int(getattr(r, "id", 0) or 0)]
                        )
                    }
                )
                if int(getattr(r, "id", 0) or 0) in gross_map
                else r
                for r in enriched
            ]
        from core.services.approval.audit_record_enricher import (
            audit_enabled_for,
            enrich_items,
            resolve_viewer_id,
        )

        audit_required = await audit_enabled_for(tenant_id, "purchase_receipt")
        enriched = await enrich_items(
            tenant_id,
            "purchase_receipt",
            enriched,
            audit_enabled=audit_required,
            viewer_id=resolve_viewer_id(filters.get("current_user")),
        )
        return enriched, total

    async def _get_purchase_receipt_or_raise(self, tenant_id: int, receipt_id: int) -> PurchaseReceipt:
        receipt = await PurchaseReceipt.get_or_none(
            id=receipt_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not receipt:
            raise NotFoundError(f"采购入库单不存在: {receipt_id}")
        return receipt

    async def submit_purchase_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        submitted_by: int,
    ) -> PurchaseReceiptResponse:
        """内部一键：草稿直接进入待审核或免审通过。页面提交走 commit。"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        item_count = await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).count()
        assert_inbound_hub_capability(receipt, "submit", receipt_type="purchase")
        if item_count <= 0:
            raise BusinessLogicError("采购入库单无明细，无法提交")
        return await self._enter_purchase_receipt_review(tenant_id, receipt_id, submitted_by, receipt)

    async def commit_purchase_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        submitted_by: int,
    ) -> PurchaseReceiptResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        if is_submitted_status(receipt.review_status):
            return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)
        item_count = await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).count()
        assert_inbound_hub_capability(receipt, "submit", receipt_type="purchase")
        if item_count <= 0:
            raise BusinessLogicError("采购入库单无明细，无法提交")
        await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=submitted_by,
        )
        return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

    async def submit_purchase_receipt_for_review(
        self,
        tenant_id: int,
        receipt_id: int,
        submitted_by: int,
    ) -> PurchaseReceiptResponse:
        from apps.kuaizhizao.constants import is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        item_count = await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).count()
        assert_inbound_hub_capability(
            receipt,
            "submit_review",
            receipt_type="purchase",
            has_items=item_count > 0,
        )
        if not is_submitted_status(receipt.review_status):
            raise BusinessLogicError("请先提交采购入库单，再提交审核")
        return await self._enter_purchase_receipt_review(tenant_id, receipt_id, submitted_by, receipt)

    async def _enter_purchase_receipt_review(
        self,
        tenant_id: int,
        receipt_id: int,
        submitted_by: int,
        receipt: PurchaseReceipt,
    ) -> PurchaseReceiptResponse:
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_receipt")
        review = str(receipt.review_status or "").strip()
        if review == "待审核":
            from core.services.approval.approval_instance_service import ApprovalInstanceService

            status = await ApprovalInstanceService.get_approval_status(
                tenant_id=tenant_id,
                entity_type="purchase_receipt",
                entity_id=receipt_id,
            )
            if status.get("has_flow"):
                return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

        if not audit_required:
            submitter_name = await self.get_user_name(submitted_by)
            await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                review_status="审核通过",
                reviewer_id=submitted_by,
                reviewer_name=submitter_name,
                review_time=resolve_business_datetime(),
                updated_by=submitted_by,
            )
            return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="purchase_receipt",
            entity_type="purchase_receipt",
            entity_id=receipt.id,
            entity_uuid=str(receipt.uuid),
            title=f"采购入库审批: {receipt.receipt_code}",
            content=f"供应商: {receipt.supplier_name}, 金额: {receipt.total_amount}",
        )
        if not instance:
            raise BusinessLogicError(
                "采购入库审核已开启但未找到可用的审批流程，请在配置中心检查 purchase_receipt 审批流程是否已激活"
            )
        await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
            review_status="待审核",
            updated_by=submitted_by,
        )
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(instance):
            return await self.approve_purchase_receipt(tenant_id, receipt_id, submitted_by)
        return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

    async def approve_purchase_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        approver_id: int,
    ) -> PurchaseReceiptResponse:
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        assert_inbound_hub_capability(receipt, "approve", receipt_type="purchase")
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_receipt")
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="purchase_receipt",
                entity_id=receipt_id,
            )
            assert_manual_approval_action_allowed(gate, doc_label="采购入库单", verb="审核")
        approver_name = await self.get_user_name(approver_id)
        await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
            review_status="审核通过",
            reviewer_id=approver_id,
            reviewer_name=approver_name,
            review_time=resolve_business_datetime(),
            updated_by=approver_id,
        )
        return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

    async def reject_purchase_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        approver_id: int,
        *,
        rejection_reason: Optional[str] = None,
    ) -> PurchaseReceiptResponse:
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        assert_inbound_hub_capability(receipt, "reject", receipt_type="purchase")
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_receipt")
        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="purchase_receipt",
                entity_id=receipt_id,
            )
            assert_manual_approval_action_allowed(gate, doc_label="采购入库单", verb="驳回")
        await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
            review_status="审核驳回",
            review_remarks=rejection_reason,
            reviewer_id=approver_id,
            review_time=resolve_business_datetime(),
            updated_by=approver_id,
        )
        return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

    async def withdraw_purchase_receipt_submit(
        self,
        tenant_id: int,
        receipt_id: int,
        operator_id: int,
    ) -> PurchaseReceiptResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        assert_inbound_hub_capability(receipt, "withdraw_submit", receipt_type="purchase")
        if is_submitted_status(receipt.review_status):
            await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                review_status="草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=operator_id,
            )
            return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        cancelled = await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="purchase_receipt",
            entity_id=receipt_id,
            operator_id=operator_id,
        )
        if not cancelled:
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
        await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=operator_id,
        )
        return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

    async def revoke_purchase_receipt_approval(
        self,
        tenant_id: int,
        receipt_id: int,
        operator_id: int,
    ) -> PurchaseReceiptResponse:
        from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
            assert_inbound_hub_capability,
        )
        from core.services.approval.audit_transition import resolve_revoke_to_draft_landing_phase
        from core.services.approval.uni_audit_service import UniAuditService

        receipt = await self._get_purchase_receipt_or_raise(tenant_id, receipt_id)
        assert_inbound_hub_capability(receipt, "revoke_approval", receipt_type="purchase")
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_receipt")

        async def _do_revoke(*, reopened: bool = False) -> PurchaseReceiptResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                review_status="待审核" if landing == "pending" else "草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=operator_id,
            )
            return await self.get_purchase_receipt_by_id(tenant_id, receipt_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="purchase_receipt",
            entity_id=receipt_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def confirm_receipt(
        self,
        tenant_id: int,
        receipt_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> PurchaseReceiptResponse:
        """确认入库。过账事务提交后再生成应付/回写订单，避免嵌套事务回滚库存却仍返回成功。"""
        await self._confirm_receipt_posting(
            tenant_id=tenant_id,
            receipt_id=receipt_id,
            confirmed_by=confirmed_by,
            confirmation_data=confirmation_data,
        )
        from apps.kuaizhizao.services.receipt_notice_service import (
            sync_receipt_notice_status_from_purchase_receipt,
        )

        await sync_receipt_notice_status_from_purchase_receipt(
            tenant_id,
            receipt_id,
            updated_by=confirmed_by,
        )

        # 过账已在 _confirm_receipt_posting 的 serialize 事务中提交。
        # 自动生成应付须在过账事务外执行：create_payable 内部另有 in_transaction()，
        # 与 serialize 外层嵌套时可能导致库存/状态回滚但接口仍返回成功（确认→撤回→再确认可无限点）。
        # 应付确认策略为「以采购发票为准」时不在此处生成应付，避免与进项发票路径重复记账。
        from apps.kuaizhizao.finance.services.purchase_settlement import (
            sync_purchase_receipt_header_amounts,
        )

        receipt_for_payable = await PurchaseReceipt.get(tenant_id=tenant_id, id=receipt_id)
        await sync_purchase_receipt_header_amounts(
            tenant_id, receipt_id, receipt=receipt_for_payable
        )
        await receipt_for_payable.refresh_from_db()
        _sup_id = getattr(receipt_for_payable, "supplier_id", None)
        receipt_po_id = int(getattr(receipt_for_payable, "purchase_order_id", 0) or 0)
        try:
            from apps.kuaizhizao.services.delivery_project_service import DeliveryProjectService
            from infra.models.user import User

            actor = await User.get_or_none(id=confirmed_by, tenant_id=tenant_id)
            await DeliveryProjectService().apply_purchase_receipt_confirmed(
                tenant_id,
                receipt_id,
                receipt_po_id or None,
                actor_user=actor,
            )
        except Exception as exc:
            logger.warning(
                "采购入库回写交付任务进度失败 tenant={} receipt={}: {}",
                tenant_id,
                receipt_id,
                exc,
            )
        from apps.kuaizhizao.services.document_recognition import (
            payable_recognition_from_doc,
            should_auto_payable_on_purchase_receipt,
        )

        receipt_row = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)
        receipt_strategy = payable_recognition_from_doc(receipt_row) if receipt_row else "on_receipt"
        auto_payable_id: Optional[int] = None
        if int(_sup_id or 0) > 0 and should_auto_payable_on_purchase_receipt(receipt_strategy):
            try:
                from apps.kuaizhizao.services.contract_milestone_billing_service import (
                    ContractMilestoneBillingService,
                )

                billing_svc = ContractMilestoneBillingService()
                if receipt_po_id > 0 and await billing_svc.should_skip_receipt_payable_for_order(
                    tenant_id, int(_sup_id) if _sup_id is not None else None, receipt_po_id
                ):
                    await billing_svc.auto_generate_delivery_milestone_payables_on_receipt(
                        tenant_id, receipt_po_id, confirmed_by
                    )
                else:
                    require_finance_orm()
                    from apps.kuaizhizao.finance.services.finance_service import PayableService
                    require_finance_orm()
                    from apps.kuaizhizao.finance.schemas.finance import PayableCreate

                    payable_service = PayableService()

                    from apps.kuaizhizao.finance.services.purchase_settlement import (
                        purchase_receipt_settlement_gross_async,
                    )

                    # 创建应付单（价税合计）
                    total_amount = await purchase_receipt_settlement_gross_async(
                        tenant_id, receipt_for_payable
                    )
                    if total_amount > 0:
                        require_finance_orm()
                        from apps.kuaizhizao.finance.services.finance_due_date import resolve_partner_due_date

                        biz_date = to_site_date(resolve_business_datetime())
                        due_date = await resolve_partner_due_date(
                            tenant_id, "supplier", int(receipt_for_payable.supplier_id), biz_date
                        )
                        money_total = Decimal(str(total_amount)).quantize(Decimal("0.01"))
                        payable_data = PayableCreate(
                            source_type="采购入库",
                            source_id=receipt_id,
                            source_code=receipt_for_payable.receipt_code,
                            supplier_id=receipt_for_payable.supplier_id,
                            supplier_name=receipt_for_payable.supplier_name,
                            total_amount=money_total,
                            paid_amount=Decimal("0.00"),
                            remaining_amount=money_total,
                            due_date=due_date,
                            business_date=biz_date,
                            status="未付款",
                            notes=f"由采购入库单 {receipt_for_payable.receipt_code} 自动生成"
                        )

                        from core.utils.db_transaction import reuse_or_begin_transaction
                        from apps.kuaizhizao.finance.services.payable_prepayment_apply_service import (
                            PayablePrepaymentApplyService,
                        )

                        receipt_po_for_prepay = int(
                            getattr(receipt_for_payable, "purchase_order_id", 0) or 0
                        )
                        async with reuse_or_begin_transaction():
                            payable = await payable_service.create_payable(
                                tenant_id=tenant_id,
                                payable_data=payable_data,
                                created_by=confirmed_by,
                            )
                            auto_payable_id = int(payable.id)
                            if receipt_po_for_prepay > 0:
                                await PayablePrepaymentApplyService().auto_apply_after_payable_created(
                                    tenant_id,
                                    payable_id=int(payable.id),
                                    purchase_order_id=receipt_po_for_prepay,
                                    operator_id=confirmed_by,
                                )
                        try:
                            require_finance_orm()
                            from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                                link_finance_document_relation,
                                record_finance_accounting_event,
                            )

                            await link_finance_document_relation(
                                tenant_id=tenant_id,
                                source_type="purchase_receipt",
                                source_id=receipt_id,
                                source_code=receipt_for_payable.receipt_code,
                                target_type="payable",
                                target_id=payable.id,
                                target_code=getattr(payable, "payable_code", None),
                                relation_desc="采购入库确认自动生成应付单",
                                created_by=confirmed_by,
                            )
                            from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
                                record_purchase_receipt_payable_occupancy,
                            )

                            await record_purchase_receipt_payable_occupancy(
                                tenant_id,
                                int(receipt_id),
                                int(payable.id),
                                total_amount,
                                created_by=confirmed_by,
                                settlement_gross=True,
                            )
                            await record_finance_accounting_event(
                                tenant_id=tenant_id,
                                event_type="PURCHASE_RECEIPT_TO_PAYABLE",
                                business_type="payable",
                                source_doc_type="purchase_receipt",
                                source_doc_id=receipt_id,
                                source_doc_code=receipt_for_payable.receipt_code,
                                target_doc_type="Payable",
                                target_doc_id=payable.id,
                                target_doc_code=payable.payable_code,
                                amount=total_amount,
                                operator_id=confirmed_by,
                                notes=f"采购入库单 {receipt_for_payable.receipt_code} 自动生成应付单",
                            )
                        except Exception as rel_e:
                            logger.exception(
                                "创建采购入库→应付单 单据关联/会计事件失败 receipt_code=%s",
                                receipt_for_payable.receipt_code,
                            )
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.exception(
                    "自动生成应付单失败 receipt_code=%s",
                    receipt_for_payable.receipt_code,
                )
                raise BusinessLogicError(
                    f"采购入库单 {receipt_for_payable.receipt_code} 自动生成应付或核销预付失败"
                ) from e
        # #region agent log
        _agent_debug_ndjson(
            "warehouse_service.confirm_receipt:after_tx",
            "tx_committed_before_detail_fetch",
            {"receipt_id": receipt_id},
            "H7",
            run_id="post-fix",
        )
        # #endregion
        receipt_po_id = int(getattr(receipt_for_payable, "purchase_order_id", 0) or 0)
        if receipt_po_id > 0:
            await sync_purchase_order_receipt_quantities(tenant_id, receipt_po_id)
        updated_receipt = await self.get_purchase_receipt_by_id(tenant_id, receipt_id)
        from apps.kuaizhizao.services.document_recognition import (
            describe_purchase_receipt_payable_auto_skip,
        )
        from apps.kuaizhizao.schemas.warehouse import PurchaseReceiptFinanceOutcome

        skip_reason = None
        if auto_payable_id is None:
            skip_reason = describe_purchase_receipt_payable_auto_skip(receipt_strategy)
            if int(_sup_id or 0) <= 0 and skip_reason is None:
                skip_reason = "未选择供应商，确认入库时未自动生成应付"
        updated_receipt.finance_outcome = PurchaseReceiptFinanceOutcome(
            payable_recognition=receipt_strategy,
            auto_payable_skipped=auto_payable_id is None,
            auto_payable_skip_reason=skip_reason,
            auto_payable_id=auto_payable_id,
        )
        # #region agent log
        _agent_debug_ndjson(
            "warehouse_service.confirm_receipt:exit",
            "confirm_return_ok",
            {"receipt_id": receipt_id, "status": getattr(updated_receipt, "status", None)},
            "H7",
            run_id="post-fix",
        )
        # #endregion
        from core.services.integration.document_push_silent import maybe_silent_push_after_audit

        push_error = await maybe_silent_push_after_audit(
            tenant_id=tenant_id,
            user_id=confirmed_by,
            entity_type="purchase_receipt",
            entity_id=receipt_id,
            action="confirm",
        )
        if push_error:
            updated_receipt.external_push_message = f"推送金蝶失败：{push_error}"
        return updated_receipt

    @serialize_stock_document("purchase_receipt", "receipt_id")
    async def _confirm_receipt_posting(
        self,
        tenant_id: int,
        receipt_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> None:
        """采购入库过账：库存增加并置已入库（由 serialize_stock_document 串行）。"""
        # serialize 已开事务；复用外层，避免 NestedTransaction 抢不可重入锁
        async with reuse_or_begin_transaction():
            receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=receipt_id)
            if not receipt:
                raise NotFoundError(f"采购入库单不存在: {receipt_id}")

            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                assert_inbound_hub_capability,
            )

            assert_inbound_hub_capability(receipt, "confirm", receipt_type="purchase")

            # #region agent log
            _agent_debug_ndjson(
                "warehouse_service.confirm_receipt:entry",
                "confirm_start",
                {
                    "receipt_id": receipt_id,
                    "tenant_id": tenant_id,
                    "status": getattr(receipt, "status", None),
                    "n_confirm_items": len(confirmation_data.items) if confirmation_data and confirmation_data.items else 0,
                    "header_wh_in_body": getattr(confirmation_data, "warehouse_id", None) if confirmation_data else None,
                },
                "H2",
            )
            # #endregion

            # 1. 如果提供了确认数据，先更新表头和明细
            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                
                if update_dict:
                    await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(**update_dict)
                    # 重新加载 receipt 以获取最新仓库信息
                    receipt = await PurchaseReceipt.get(tenant_id=tenant_id, id=receipt_id)

                if confirmation_data.items:
                    for item_data in confirmation_data.items:
                        item_update = {}
                        if item_data.warehouse_id:
                            item_update["warehouse_id"] = item_data.warehouse_id
                            item_update["warehouse_name"] = await _resolve_warehouse_name_by_id(
                                tenant_id,
                                item_data.warehouse_id,
                                item_data.warehouse_name,
                            )
                        if item_data.location_id:
                            item_update["location_id"] = item_data.location_id
                            item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
                        if item_data.batch_number:
                            item_update["batch_number"] = item_data.batch_number
                        if item_data.serial_numbers:
                            item_update["serial_numbers"] = _parse_serial_numbers(item_data.serial_numbers)
                        if item_data.expiry_date:
                            item_update["expiry_date"] = item_data.expiry_date
                        if item_data.manufacturing_date:
                            item_update["manufacturing_date"] = item_data.manufacturing_date
                        if item_data.primary_quantity is not None:
                            qty = Decimal(str(item_data.primary_quantity))
                            if qty <= 0:
                                raise BusinessLogicError("确认入库主数量须大于 0")
                            item_update["receipt_quantity"] = qty
                            existing = await PurchaseReceiptItem.get_or_none(
                                tenant_id=tenant_id, id=item_data.item_id, receipt_id=receipt_id
                            )
                            if existing is not None:
                                unit_price = getattr(existing, "unit_price", None)
                                if unit_price is not None:
                                    item_update["total_amount"] = (
                                        qty * Decimal(str(unit_price))
                                    ).quantize(Decimal("0.01"))
                        if getattr(item_data, "secondary_quantity", None) is not None:
                            item_update["aux_quantity"] = Decimal(
                                str(item_data.secondary_quantity)
                            )

                        if item_update:
                            await PurchaseReceiptItem.filter(
                                tenant_id=tenant_id, id=item_data.item_id, receipt_id=receipt_id
                            ).update(**item_update)

            # #region agent log
            if confirmation_data and confirmation_data.items:
                _db_rows = await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).all()
                _db_ids = [int(x.id) for x in _db_rows]
                _req_ids = [int(x.item_id) for x in confirmation_data.items]
                _agent_debug_ndjson(
                    "warehouse_service.confirm_receipt:after_item_patch",
                    "item_id_alignment",
                    {
                        "db_ids": _db_ids,
                        "req_ids": _req_ids,
                        "req_subset_db": set(_req_ids).issubset(set(_db_ids)),
                    },
                    "H1",
                )
            # #endregion

            # 2. 补齐缺失的批号 (根据物料配置自动生成)
            from apps.master_data.models.material import Material
            from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item

            items = await PurchaseReceiptItem.filter(
                tenant_id=tenant_id, receipt_id=receipt_id
            ).all()
            
            for item in items:
                material = await Material.get_or_none(tenant_id=tenant_id, id=item.material_id)
                if not material:
                    continue
                
                if material.batch_managed and not item.batch_number:
                    batch_no = await ensure_batch_no_for_item(tenant_id, material, item)
                    if batch_no:
                        item.batch_number = batch_no
                        await item.save()

            # 质检合格才入库：按行物料 IQC 策略 + 组织门禁
            items_for_iqc = await PurchaseReceiptItem.filter(
                tenant_id=tenant_id, receipt_id=receipt_id
            ).all()
            from apps.kuaizhizao.services.inspection_policy_service import assert_iqc_for_purchase_receipt_lines

            await assert_iqc_for_purchase_receipt_lines(tenant_id, receipt_id, items_for_iqc)

            # 过账前重载表头，避免仅内存对象与库内表头仓库等不一致
            receipt = await PurchaseReceipt.get(tenant_id=tenant_id, id=receipt_id)

            receipt_po_id = int(getattr(receipt, "purchase_order_id", 0) or 0)
            if receipt_po_id > 0:
                await sync_purchase_order_receipt_quantities(tenant_id, receipt_po_id)

            items_for_tolerance = await PurchaseReceiptItem.filter(
                tenant_id=tenant_id, receipt_id=receipt_id
            ).all()
            from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem

            pending_po_received: Dict[int, Decimal] = {}
            for item in items_for_tolerance:
                purchase_order_item_id = int(getattr(item, "purchase_order_item_id", 0) or 0)
                if purchase_order_item_id <= 0:
                    continue
                qty = item.receipt_quantity or Decimal(0)
                if qty <= 0:
                    continue
                await PurchaseOrderItem.filter(
                    tenant_id=tenant_id,
                    id=purchase_order_item_id,
                ).select_for_update().first()
                await _assert_purchase_receipt_tolerance_for_po_item(
                    tenant_id,
                    purchase_order_item_id,
                    qty,
                    getattr(item, "material_name", None) or getattr(item, "material_code", "未知物料"),
                    exclude_receipt_id=receipt_id,
                    extra_pending_qty=pending_po_received.get(purchase_order_item_id, Decimal("0")),
                )
                pending_po_received[purchase_order_item_id] = (
                    pending_po_received.get(purchase_order_item_id, Decimal("0")) + qty
                )

            # 先过账库存，成功后再改单据状态，避免库存失败时单据已显示「已入库」
            confirmer_name = await self.get_user_name(confirmed_by)
            from apps.kuaizhizao.utils.inbound_confirm_helper import (
                resolve_inbound_confirm_receiver,
                resolve_inbound_posting_business_time,
            )

            receiver_id, receiver_name = await resolve_inbound_confirm_receiver(
                confirmed_by=confirmed_by,
                confirmation_data=confirmation_data,
                get_user_name=self.get_user_name,
            )
            # 优先确认体/单据入库日期；皆空则用确认时刻（对齐成品/其他入库，供批号台账入库日）
            receipt_time = resolve_inbound_posting_business_time(
                confirmation_data,
                existing_time=getattr(receipt, "receipt_time", None),
            )
            ledger_production_date = to_site_date(receipt_time) if receipt_time else None
            from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

            service_purchase = is_service_purchase_order_type(getattr(receipt, "order_type", None))
            try:
                if not service_purchase:
                    from apps.kuaizhizao.services.inventory_service import InventoryService

                    # 重新加载明细以获取最新的批号
                    items = await PurchaseReceiptItem.filter(
                        tenant_id=tenant_id, receipt_id=receipt_id
                    ).all()
                    material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                    material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                    confirm_by_item_id: Dict[int, Any] = {}
                    if confirmation_data and confirmation_data.items:
                        confirm_by_item_id = {
                            int(ci.item_id): ci for ci in confirmation_data.items
                        }
                    _stock_snap = []
                    for item in items:
                        qty = item.receipt_quantity or Decimal(0)
                        if qty <= 0:
                            continue
                        material_label = (
                            getattr(item, "material_name", None)
                            or getattr(item, "material_code", None)
                            or "未知物料"
                        )
                        line_wh_for_loc = await _resolve_purchase_receipt_line_warehouse_id_for_stock(
                            tenant_id, item, receipt
                        )
                        has_loc = item.location_id is not None and int(item.location_id) > 0
                        has_code = bool(str(getattr(item, "location_code", None) or "").strip())
                        if line_wh_for_loc is not None and not has_loc and not has_code:
                            loc_patch: dict = {}
                            await _resolve_line_location_into_mapping(
                                tenant_id,
                                warehouse_id=line_wh_for_loc,
                                location_id=None,
                                material_label=material_label,
                                direction_label="入库",
                                target=loc_patch,
                            )
                            if loc_patch:
                                await PurchaseReceiptItem.filter(
                                    tenant_id=tenant_id, id=item.id, receipt_id=receipt_id
                                ).update(**loc_patch)
                                item.location_id = loc_patch["location_id"]
                                item.location_code = loc_patch["location_code"]
                        confirm_row = confirm_by_item_id.get(int(item.id))
                        posting = _convert_line_to_posting_quantities(
                            quantity=qty,
                            material_unit=getattr(item, "material_unit", None),
                            material=material_by_id.get(item.material_id),
                            item=item,
                            confirmation_item=confirm_row,
                        )
                        line_wh = await _resolve_purchase_receipt_line_warehouse_id_for_stock(
                            tenant_id, item, receipt
                        )
                        _stock_snap.append(
                            {
                                "item_id": int(item.id),
                                "material_id": int(item.material_id),
                                "qty": str(qty),
                                "resolved_wh": line_wh,
                                "item_wh": getattr(item, "warehouse_id", None),
                                "header_wh": getattr(receipt, "warehouse_id", None),
                            }
                        )
                        if line_wh is None:
                            # #region agent log
                            _agent_debug_ndjson(
                                "warehouse_service.confirm_receipt:stock",
                                "warehouse_unresolved",
                                {"snap": _stock_snap[-3:]},
                                "H4",
                            )
                            # #endregion
                            raise BusinessLogicError(
                                f"无法确定入库仓库：物料 {getattr(item, 'material_name', '') or getattr(item, 'material_code', '')} "
                                "请为明细指定行仓库或库位，或为入库单指定表头仓库"
                            )
                        await InventoryService._increase_stock_no_atomic(
                            tenant_id=tenant_id,
                            material_id=item.material_id,
                            **_inventory_posting_call_kwargs(posting),
                            warehouse_id=line_wh,
                            batch_no=item.batch_number or None,
                            **InventoryService.location_kwargs_from_line_item(item),
                            serial_nos=_parse_serial_numbers(getattr(item, "serial_numbers", None)) or None,
                            source_type="purchase_receipt",
                            source_doc_id=receipt_id,
                            source_doc_code=receipt.receipt_code,
                            ledger_production_date=ledger_production_date,
                            ledger_expiry_date=getattr(item, "expiry_date", None),
                            movement_type="purchase_receipt",
                            to_warehouse_id=line_wh,
                            idempotency_key=f"purchase_receipt:{receipt_id}:inc:{item.id}",
                            operator_id=receiver_id,
                            operator_name=receiver_name,
                        )
                    if material_ids:
                        await InventoryService.heal_duplicate_default_batch_rows(
                            tenant_id, material_ids=material_ids
                        )
                    require_finance_orm()
                    from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService

                    await InventoryCostService().on_purchase_receipt_confirmed(tenant_id, receipt_id)
                    # #region agent log
                    _agent_debug_ndjson(
                        "warehouse_service.confirm_receipt:stock",
                        "stock_loop_ok",
                        {"lines": _stock_snap[:20], "n_lines": len(_stock_snap)},
                        "H5",
                    )
                    # #endregion
            except Exception as inv_e:
                # #region agent log
                _agent_debug_ndjson(
                    "warehouse_service.confirm_receipt:stock",
                    "stock_failed",
                    {
                        "exc_type": type(inv_e).__name__,
                        "exc": str(inv_e)[:800],
                        "cause_type": type(inv_e.__cause__).__name__ if inv_e.__cause__ else None,
                        "cause": str(inv_e.__cause__)[:800] if inv_e.__cause__ else None,
                    },
                    "H5",
                )
                # #endregion
                logger.error("采购入库确认-更新库存失败: %s", inv_e)
                if inv_e.__cause__ is not None:
                    raise inv_e.__cause__ from inv_e
                raise

            _hdr_upd_rows = await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                status='已入库',
                receiver_id=receiver_id,
                receiver_name=receiver_name,
                receipt_time=receipt_time,
                updated_by=confirmed_by,
                updated_by_name=confirmer_name,
            )
            _it_upd_rows = await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).update(
                status='已入库',
                receipt_time=receipt_time,
            )
            # #region agent log
            _st_after = await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).values("status")
            _agent_debug_ndjson(
                "warehouse_service.confirm_receipt:status_update",
                "header_item_rowcount_and_db_status",
                {
                    "hdr_upd_rows": int(_hdr_upd_rows),
                    "it_upd_rows": int(_it_upd_rows),
                    "db_status_after_update": (_st_after[0]["status"] if _st_after else None),
                },
                "H9",
                run_id="pre-fix",
            )
            # #endregion

    @serialize_stock_document("purchase_receipt", "receipt_id")
    async def withdraw_receipt_confirmation(
        self,
        tenant_id: int,
        receipt_id: int,
        updated_by: int,
    ) -> PurchaseReceiptWithItemsResponse:
        """撤回已确认的采购入库：按明细冲减即时库存，单据回到待入库。"""
        from apps.kuaiconnect.services.document_push.kingdee_purchase_receipt_revoke_service import (
            sync_purchase_receipt_kingdee_after_withdraw,
        )

        kingdee_withdraw_warning = await sync_purchase_receipt_kingdee_after_withdraw(
            tenant_id,
            receipt_id,
            acting_user_id=updated_by,
        )
        async with in_transaction():
            receipt = await PurchaseReceipt.get_or_none(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            )
            if not receipt:
                raise NotFoundError(f"采购入库单不存在: {receipt_id}")
            if receipt.status not in ("已入库", "已完成", "completed"):
                raise BusinessLogicError("只有已入库状态的采购入库单才能撤回入库")

            # 先清理自动生成的应付：有付款/发票则拒绝撤回，避免库存已冲而应付悬空
            require_finance_orm()
            from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                cleanup_payables_for_purchase_receipt,
            )

            await cleanup_payables_for_purchase_receipt(
                tenant_id=tenant_id,
                receipt_id=receipt_id,
                receipt_code=getattr(receipt, "receipt_code", None),
            )

            try:
                from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

                receipt_obj = await PurchaseReceipt.get(tenant_id=tenant_id, id=receipt_id)
                if not is_service_purchase_order_type(getattr(receipt_obj, "order_type", None)):
                    from apps.kuaizhizao.services.inventory_service import InventoryService

                    items = await PurchaseReceiptItem.filter(
                        tenant_id=tenant_id, receipt_id=receipt_id
                    ).all()
                    material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                    material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                    for item in items:
                        qty = item.receipt_quantity or Decimal(0)
                        if qty <= 0:
                            continue
                        posting = _convert_line_to_posting_quantities(
                            quantity=qty,
                            material_unit=getattr(item, "material_unit", None),
                            material=material_by_id.get(item.material_id),
                            item=item,
                        )
                        line_wh = await _resolve_purchase_receipt_line_warehouse_id_for_stock(
                            tenant_id, item, receipt_obj
                        )
                        if line_wh is None:
                            raise BusinessLogicError(
                                "撤回失败：无法解析明细行仓库，请检查原入库单仓库/库位配置"
                            )
                        serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                        await InventoryService._decrease_stock_no_atomic(
                            tenant_id=tenant_id,
                            material_id=item.material_id,
                            **_inventory_posting_call_kwargs(posting),
                            warehouse_id=line_wh,
                            batch_no=item.batch_number or None,
                            serial_nos=serial_nos or None,
                            source_type="purchase_receipt_revoke",
                            source_doc_id=receipt_id,
                            source_doc_code=receipt_obj.receipt_code,
                            movement_type="purchase_receipt_withdraw",
                            from_warehouse_id=line_wh,
                            operator_id=updated_by,
                            operator_name=None,
                            idempotency_key=f"purchase_receipt:{receipt_id}:revoke:{item.id}",
                        )

                user_info = await self.get_user_info(updated_by)
                await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                    status="待入库",
                    receiver_id=None,
                    receiver_name=None,
                    receipt_time=None,
                    updated_by=updated_by,
                    updated_by_name=user_info.get("name", ""),
                )
                await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).update(
                    status="待入库",
                    receipt_time=None,
                )
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回采购入库-库存冲减失败: %s", e)
                raise BusinessLogicError(f"撤回失败: {str(e)}")

            po_id = int(getattr(receipt, "purchase_order_id", 0) or 0)

        from apps.kuaizhizao.services.receipt_notice_service import (
            sync_receipt_notice_status_from_purchase_receipt,
        )

        await sync_receipt_notice_status_from_purchase_receipt(
            tenant_id,
            receipt_id,
            updated_by=updated_by,
        )
        if po_id > 0:
            await sync_purchase_order_receipt_quantities(tenant_id, po_id)
        result = await self.get_purchase_receipt_by_id(tenant_id, receipt_id)
        if kingdee_withdraw_warning:
            result.external_withdraw_message = kingdee_withdraw_warning
        return result

    @serialize_stock_document("purchase_receipt", "receipt_id")
    async def delete_purchase_receipt(self, tenant_id: int, receipt_id: int) -> bool:
        """
        软删除采购入库单（仅草稿/待入库；未确认入库不影响库存）。
        若已创建未删除的来料检验单则禁止删除。
        撤回确认后残留的入库来源应付单一并清理（有付款/发票则拒绝删除）。
        """
        deletable_statuses = ("草稿", "draft", "DRAFT", "待入库")
        from apps.kuaiconnect.services.document_push.kingdee_purchase_receipt_revoke_service import (
            sync_purchase_receipt_kingdee_after_delete,
        )

        await sync_purchase_receipt_kingdee_after_delete(
            tenant_id,
            receipt_id,
            acting_user_id=0,
        )
        async with reuse_or_begin_transaction():
            receipt = await PurchaseReceipt.filter(
                tenant_id=tenant_id, id=receipt_id, deleted_at__isnull=True
            ).select_for_update().first()
            if not receipt:
                raise NotFoundError(f"采购入库单不存在: {receipt_id}")
            if receipt.status not in deletable_statuses:
                raise BusinessLogicError(
                    f"仅草稿或待入库状态的采购入库单可删除，当前状态：{receipt.status}"
                )
            from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES
            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                purchase_receipt_mutation_block_reason,
            )

            block_reason = purchase_receipt_mutation_block_reason(receipt, delete=True)
            if block_reason:
                raise BusinessLogicError(
                    CAPABILITY_REASON_MESSAGES.get(block_reason, "当前审核状态不可删除")
                )

            from apps.kuaizhizao.models.incoming_inspection import IncomingInspection

            ins_count = await IncomingInspection.filter(
                tenant_id=tenant_id,
                purchase_receipt_id=receipt_id,
                deleted_at__isnull=True,
            ).count()
            if ins_count > 0:
                raise BusinessLogicError("已存在关联的来料检验单，请先处理检验单后再删除入库单")

            require_finance_orm()
            from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                cleanup_payables_for_purchase_receipt,
            )

            await cleanup_payables_for_purchase_receipt(
                tenant_id=tenant_id,
                receipt_id=receipt_id,
                receipt_code=getattr(receipt, "receipt_code", None),
            )

            from apps.kuaizhizao.models.document_relation import DocumentRelation

            await DocumentRelation.filter(
                tenant_id=tenant_id,
                target_type="purchase_receipt",
                target_id=receipt_id,
            ).delete()
            await DocumentRelation.filter(
                tenant_id=tenant_id,
                source_type="purchase_receipt",
                source_id=receipt_id,
            ).delete()

            await PurchaseReceiptItem.filter(tenant_id=tenant_id, receipt_id=receipt_id).delete()
            now = resolve_business_datetime()
            await PurchaseReceipt.filter(tenant_id=tenant_id, id=receipt_id).update(
                deleted_at=now,
                is_active=False,
            )
        return True

    async def import_from_data(
        self,
        tenant_id: int,
        data: List[List[Any]],
        created_by: int
    ) -> Dict[str, Any]:
        """
        从二维数组数据批量导入采购入库单
        
        接收前端 uni_import 组件传递的二维数组数据，批量创建采购入库单。
        数据格式：第一行为表头，第二行为示例数据（跳过），从第三行开始为实际数据。
        
        Args:
            tenant_id: 租户ID
            data: 二维数组数据（从 uni_import 组件传递）
            created_by: 创建人ID
            
        Returns:
            Dict: 导入结果（成功数、失败数、错误列表）
        """
        if not data or len(data) < 2:
            raise ValidationError("导入数据格式错误：至少需要表头和示例数据行")
        
        # 解析表头（第一行，索引0）
        headers = [str(cell).strip() if cell is not None else '' for cell in data[0]]
        
        # 表头字段映射（支持中英文）
        header_map = {
            '采购订单编号': 'purchase_order_code',
            '*采购订单编号': 'purchase_order_code',
            'purchase_order_code': 'purchase_order_code',
            '*purchase_order_code': 'purchase_order_code',
            '供应商名称': 'supplier_name',
            'supplier_name': 'supplier_name',
            '仓库名称': 'warehouse_name',
            'warehouse_name': 'warehouse_name',
            '入库时间': 'receipt_time',
            'receipt_time': 'receipt_time',
            '备注': 'notes',
            'notes': 'notes',
        }
        
        # 找到表头索引
        header_index_map = {}
        for idx, header in enumerate(headers):
            if header and header in header_map:
                header_index_map[header_map[header]] = idx
        
        # 验证必填字段
        required_fields = ['purchase_order_code']
        missing_fields = [f for f in required_fields if f not in header_index_map]
        if missing_fields:
            raise ValidationError(f"缺少必填字段：{', '.join(missing_fields)}")
        
        # 解析数据行（从第三行开始，索引2，跳过表头和示例数据行）
        rows = data[2:] if len(data) > 2 else []
        
        # 过滤空行
        non_empty_rows = [
            (row, idx + 3) for idx, row in enumerate(rows)
            if any(cell is not None and str(cell).strip() for cell in row)
        ]
        
        if not non_empty_rows:
            raise ValidationError("没有可导入的数据行（所有行都为空）")
        
        success_count = 0
        failure_count = 0
        errors = []
        
        # 获取采购订单信息（用于填充供应商信息）
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder
        
        for row, row_idx in non_empty_rows:
            try:
                # 解析行数据
                receipt_data = {}
                for field, col_idx in header_index_map.items():
                    if col_idx < len(row):
                        value = row[col_idx]
                        if value is not None:
                            value_str = str(value).strip()
                            if value_str:
                                # 日期字段需要转换
                                if field == 'receipt_time':
                                    try:
                                        from datetime import datetime as dt
                                        # 尝试多种日期格式
                                        for fmt in ['%Y-%m-%d %H:%M:%S', '%Y-%m-%d', '%Y/%m/%d', '%Y.%m.%d']:
                                            try:
                                                receipt_data[field] = dt.strptime(value_str, fmt)
                                                break
                                            except ValueError:
                                                continue
                                        else:
                                            raise ValueError(f"日期格式错误：{value_str}")
                                    except Exception as e:
                                        errors.append({
                                            "row": row_idx,
                                            "error": f"日期格式错误：{value_str}，错误：{str(e)}"
                                        })
                                        failure_count += 1
                                        break
                                else:
                                    receipt_data[field] = value_str
                
                # 验证必填字段
                if not receipt_data.get('purchase_order_code'):
                    errors.append({
                        "row": row_idx,
                        "error": "采购订单编号为空"
                    })
                    failure_count += 1
                    continue
                
                # 查找采购订单
                purchase_order = await PurchaseOrder.get_or_none(
                    tenant_id=tenant_id,
                    order_code=receipt_data['purchase_order_code']
                )
                if not purchase_order:
                    errors.append({
                        "row": row_idx,
                        "error": f"采购订单不存在：{receipt_data['purchase_order_code']}"
                    })
                    failure_count += 1
                    continue
                
                # 构建创建数据
                from apps.kuaizhizao.schemas.warehouse import PurchaseReceiptCreate, PurchaseReceiptItemCreate
                
                # 获取订单明细（用于创建入库单明细）
                from apps.kuaizhizao.models.purchase_order import PurchaseOrderItem
                order_items = await PurchaseOrderItem.filter(
                    tenant_id=tenant_id,
                    order_id=purchase_order.id
                ).all()
                
                if not order_items:
                    errors.append({
                        "row": row_idx,
                        "error": f"采购订单没有明细：{receipt_data['purchase_order_code']}"
                    })
                    failure_count += 1
                    continue
                
                # 构建入库单明细
                receipt_items = []
                for item in order_items:
                    if item.outstanding_quantity > 0:
                        receipt_items.append(PurchaseReceiptItemCreate(
                            purchase_order_item_id=item.id,
                            material_id=item.material_id,
                            material_code=item.material_code,
                            material_name=item.material_name,
                            material_unit=item.unit,
                            receipt_quantity=item.outstanding_quantity,
                            unit_price=item.unit_price,
                            total_amount=item.outstanding_quantity * item.unit_price
                        ))
                
                if not receipt_items:
                    errors.append({
                        "row": row_idx,
                        "error": f"采购订单没有可入库的明细：{receipt_data['purchase_order_code']}"
                    })
                    failure_count += 1
                    continue
                
                receipt_wh_id, receipt_wh_name = await _resolve_warehouse_identity(
                    tenant_id=tenant_id,
                    warehouse_id=receipt_data.get("warehouse_id"),
                    warehouse_name=receipt_data.get("warehouse_name"),
                )

                # 创建入库单
                receipt_create_data = PurchaseReceiptCreate(
                    purchase_order_id=purchase_order.id,
                    purchase_order_code=purchase_order.order_code,
                    supplier_id=purchase_order.supplier_id,
                    supplier_name=purchase_order.supplier_name,
                    department_id=getattr(purchase_order, "department_id", None),
                    department_name=getattr(purchase_order, "department_name", None),
                    warehouse_id=receipt_wh_id,
                    warehouse_name=receipt_wh_name,
                    receipt_time=resolve_business_datetime(receipt_data.get('receipt_time')),
                    items=receipt_items,
                    notes=receipt_data.get('notes')
                )
                
                await self.create_purchase_receipt(
                    tenant_id=tenant_id,
                    receipt_data=receipt_create_data,
                    created_by=created_by
                )
                
                success_count += 1
                
            except Exception as e:
                errors.append({
                    "row": row_idx,
                    "error": f"导入失败：{str(e)}"
                })
                failure_count += 1
                logger.error(f"导入采购入库单失败（第{row_idx}行）：{str(e)}")
        
        return {
            "success": True,
            "message": f"导入完成：成功 {success_count} 条，失败 {failure_count} 条",
            "data": {
                "success_count": success_count,
                "failure_count": failure_count,
                "errors": errors
            }
        }

    async def export_to_excel(
        self,
        tenant_id: int,
        **filters
    ) -> str:
        """
        导出采购入库单到Excel文件
        
        Args:
            tenant_id: 租户ID
            **filters: 过滤条件
            
        Returns:
            str: Excel文件路径
        """
        import csv
        import os
        import tempfile
        from datetime import datetime
        
        # 查询所有符合条件的采购入库单（不分页）
        receipts, _total = await self.list_purchase_receipts(tenant_id, skip=0, limit=10000, **filters)
        
        # 创建导出目录
        export_dir = os.path.join(tempfile.gettempdir(), 'riveredge_exports')
        os.makedirs(export_dir, exist_ok=True)
        
        # 生成文件名
        timestamp = resolve_business_datetime().strftime('%Y%m%d_%H%M%S')
        filename = f"purchase_receipts_{timestamp}.csv"
        file_path = os.path.join(export_dir, filename)
        
        # 写入CSV文件
        with open(file_path, 'w', newline='', encoding='utf-8-sig') as f:
            writer = csv.writer(f)
            
            # 写入表头
            writer.writerow([
                '入库单编号', '采购订单编号', '供应商名称', '仓库名称',
                '入库时间', '状态', '总数量', '总金额',
                '备注', '创建时间'
            ])
            
            # 写入数据
            for receipt in receipts:
                writer.writerow([
                    receipt.receipt_code,
                    receipt.purchase_order_code or '',
                    receipt.supplier_name or '',
                    receipt.warehouse_name or '',
                    to_api_isoformat(receipt.receipt_time) if receipt.receipt_time else '',
                    receipt.status,
                    str(receipt.total_quantity) if receipt.total_quantity else '0',
                    str(receipt.total_amount) if receipt.total_amount else '0',
                    receipt.notes or '',
                    to_api_isoformat(receipt.created_at) if receipt.created_at else '',
                ])
        
        return file_path

SALES_RETURN_SORTABLE_FIELDS = frozenset({
    "return_code",
    "sales_delivery_code",
    "sales_order_code",
    "customer_name",
    "warehouse_name",
    "return_time",
    "total_quantity",
    "total_amount",
    "status",
    "review_status",
    "created_at",
    "updated_at",
})


class SalesReturnService(AppBaseService[SalesReturn]):
    """销售退货单服务"""

    def __init__(self):
        super().__init__(SalesReturn)

    async def _return_has_items_map(self, tenant_id: int, return_ids: List[int]) -> dict[int, bool]:
        counts = await self._return_item_count_map(tenant_id, return_ids)
        return {rid: count > 0 for rid, count in counts.items()}

    async def _return_item_count_map(self, tenant_id: int, return_ids: List[int]) -> dict[int, int]:
        if not return_ids:
            return {}
        from tortoise.functions import Count

        rows = await SalesReturnItem.filter(
            tenant_id=tenant_id,
            return_id__in=return_ids,
        ).annotate(cnt=Count("id")).group_by("return_id").values("return_id", "cnt")
        return {int(r["return_id"]): int(r["cnt"] or 0) for r in rows}

    @staticmethod
    def _sales_return_line_amount(
        qty: Any,
        unit_price: Any,
        total_amount: Any = None,
    ) -> Decimal:
        """行金额真源：数量 × 单价；仅当显式总金额与之一致或单价为 0 时保留传入值。"""
        q = Decimal(str(qty or 0))
        p = Decimal(str(unit_price or 0))
        computed = (q * p).quantize(Decimal("0.01"))
        if total_amount is None:
            return computed
        given = Decimal(str(total_amount or 0)).quantize(Decimal("0.01"))
        if given == 0 and computed != 0:
            return computed
        return given

    async def _backfill_sales_return_item_unit_price(
        self,
        tenant_id: int,
        item: SalesReturnItem,
    ) -> Decimal:
        """单价缺失时从出库行/订单行回填，避免确认后头表金额为 0 导致不生成红字应收。"""
        price = Decimal(str(item.unit_price or 0))
        if price > 0:
            return price
        delivery_item_id = getattr(item, "sales_delivery_item_id", None)
        if delivery_item_id:
            src = await SalesDeliveryItem.filter(
                tenant_id=tenant_id,
                id=int(delivery_item_id),
                deleted_at__isnull=True,
            ).first()
            if src and Decimal(str(src.unit_price or 0)) > 0:
                return Decimal(str(src.unit_price))
        order_item_id = getattr(item, "sales_order_item_id", None)
        if order_item_id:
            from apps.kuaizhizao.models.sales_order_item import SalesOrderItem

            src = await SalesOrderItem.filter(
                tenant_id=tenant_id,
                id=int(order_item_id),
            ).first()
            if src and Decimal(str(src.unit_price or 0)) > 0:
                return Decimal(str(src.unit_price))
        return price

    async def _sync_sales_return_header_totals(
        self,
        tenant_id: int,
        return_id: int,
        *,
        persist: bool = True,
    ) -> tuple[Decimal, Decimal]:
        """用明细重算头表总数量/总金额；可选写回库（对齐采购退货确认写路径）。"""
        items = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
        total_quantity = Decimal("0")
        total_amount = Decimal("0")
        for item in items:
            qty = Decimal(str(item.return_quantity or 0))
            unit_price = await self._backfill_sales_return_item_unit_price(tenant_id, item)
            line_amt = self._sales_return_line_amount(qty, unit_price, item.total_amount)
            dirty = False
            if Decimal(str(item.unit_price or 0)).quantize(Decimal("0.01")) != unit_price.quantize(
                Decimal("0.01")
            ):
                item.unit_price = unit_price
                dirty = True
            if Decimal(str(item.total_amount or 0)).quantize(Decimal("0.01")) != line_amt:
                item.total_amount = line_amt
                dirty = True
            if dirty and persist:
                await item.save(update_fields=["unit_price", "total_amount"])
            total_quantity += qty
            total_amount += line_amt
        if persist:
            await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
                total_quantity=total_quantity,
                total_amount=total_amount,
            )
        return total_quantity, total_amount

    async def _enrich_return_response(
        self,
        tenant_id: int,
        return_obj: SalesReturn,
        response: SalesReturnResponse,
        *,
        audit_required: bool = False,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_sales_return_capabilities_on_response,
        )

        items = await SalesReturnItem.filter(
            tenant_id=tenant_id, return_id=return_obj.id
        ).order_by("id")
        if items:
            await _hydrate_item_material_snapshot(tenant_id, items)
        item_responses = [_build_sales_return_item_response(i) for i in items]
        item_count = len(item_responses)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            resolve_review_submitted_for_entity,
        )

        review_submitted = await resolve_review_submitted_for_entity(
            tenant_id,
            "sales_return",
            int(return_obj.id),
            return_obj.review_status,
        )
        enriched = enrich_sales_return_capabilities_on_response(
            return_obj,
            response,
            has_items=item_count > 0,
            audit_required=audit_required,
            review_submitted=review_submitted,
        )
        if hasattr(enriched, "model_copy"):
            return enriched.model_copy(
                update={"items": item_responses, "total_items": item_count}
            )
        enriched.items = item_responses
        enriched.total_items = item_count
        return enriched

    async def create_sales_return(self, tenant_id: int, return_data: SalesReturnCreate, created_by: int) -> SalesReturnResponse:
        """创建销售退货单"""
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            # 如果未提供return_code，则自动生成
            if return_data.return_code:
                code = return_data.return_code
            else:
                today = today_site_str()
                code = await self.generate_code(tenant_id, "SALES_RETURN_CODE", prefix=f"SR{today}")

            # 从return_data中提取items（如果存在）
            items = getattr(return_data, 'items', None) or []
            
            # 计算总数量和总金额
            total_quantity = sum(item.return_quantity for item in items) if items else 0
            total_amount = sum(item.total_amount for item in items) if items else 0

            # 如果关联了销售出库单，获取相关信息
            sales_delivery_id = return_data.sales_delivery_id
            sales_delivery_code = return_data.sales_delivery_code
            sales_order_id = return_data.sales_order_id
            sales_order_code = return_data.sales_order_code
            
            # 如果提供了sales_delivery_id但没有sales_delivery_code，尝试获取
            delivery = None
            if sales_delivery_id and not sales_delivery_code:
                delivery = await SalesDelivery.get_or_none(tenant_id=tenant_id, id=sales_delivery_id)
                if delivery:
                    sales_delivery_code = delivery.delivery_code
                    if not sales_order_id:
                        sales_order_id = delivery.sales_order_id
                        sales_order_code = delivery.sales_order_code
            elif sales_delivery_id:
                delivery = await SalesDelivery.get_or_none(tenant_id=tenant_id, id=sales_delivery_id)

            resolved_warehouse_id, resolved_warehouse_name = await _resolve_warehouse_identity(
                tenant_id=tenant_id,
                warehouse_id=return_data.warehouse_id,
                warehouse_name=return_data.warehouse_name,
            )

            from apps.kuaizhizao.utils.sales_order_currency_carry import (
                currency_fields_for_sales_doc,
                resolve_sales_order_currency_for_tenant,
            )

            fields_set = getattr(return_data, "model_fields_set", set()) or set()
            provided_code = (
                getattr(return_data, "currency_code", None)
                if "currency_code" in fields_set
                else None
            )
            provided_rate = (
                getattr(return_data, "exchange_rate", None)
                if "exchange_rate" in fields_set
                else None
            )
            if provided_code and str(provided_code).strip():
                so_currency = currency_fields_for_sales_doc(
                    None,
                    override_code=provided_code,
                    override_rate=provided_rate,
                )
            elif delivery and getattr(delivery, "currency_code", None):
                so_currency = currency_fields_for_sales_doc(
                    delivery,
                    override_rate=provided_rate,
                )
            else:
                code_rate = await resolve_sales_order_currency_for_tenant(
                    tenant_id, sales_order_id
                )
                so_currency = {
                    "currency_code": code_rate[0],
                    "exchange_rate": provided_rate if provided_rate is not None else code_rate[1],
                }

            from apps.kuaizhizao.models.sales_order import SalesOrder
            from apps.kuaizhizao.services.document_recognition import resolve_revenue_for_downstream

            upstream_rev = delivery
            if upstream_rev is None and sales_order_id:
                upstream_rev = await SalesOrder.get_or_none(tenant_id=tenant_id, id=sales_order_id)
            ret_rev_fields_set = getattr(return_data, "model_fields_set", set()) or set()
            provided_ret_rev = (
                getattr(return_data, "revenue_recognition", None)
                if "revenue_recognition" in ret_rev_fields_set
                else None
            )
            return_revenue_recognition = await resolve_revenue_for_downstream(
                tenant_id,
                return_data.customer_id,
                upstream=upstream_rev,
                provided=provided_ret_rev,
            )
            
            return_obj = await SalesReturn.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                return_code=code,
                sales_delivery_id=sales_delivery_id,
                sales_delivery_code=sales_delivery_code or "",
                sales_order_id=sales_order_id,
                sales_order_code=sales_order_code or "",
                customer_id=return_data.customer_id,
                customer_name=return_data.customer_name,
                revenue_recognition=return_revenue_recognition,
                warehouse_id=resolved_warehouse_id,
                warehouse_name=resolved_warehouse_name,
                return_time=return_data.return_time,
                returner_id=return_data.returner_id,
                returner_name=return_data.returner_name,
                reviewer_id=return_data.reviewer_id,
                reviewer_name=return_data.reviewer_name,
                review_time=return_data.review_time,
                review_status="草稿",
                review_remarks=return_data.review_remarks,
                return_reason=return_data.return_reason,
                return_type=return_data.return_type,
                status=return_data.status,
                total_quantity=total_quantity,
                total_amount=total_amount,
                currency_code=so_currency["currency_code"],
                exchange_rate=so_currency["exchange_rate"],
                shipping_method=return_data.shipping_method,
                tracking_number=return_data.tracking_number,
                shipping_address=getattr(return_data, 'shipping_address', None),
                notes=return_data.notes,
                created_by=user_info.get("id"),
                created_by_name=user_info.get("name", ""),
                updated_by=user_info.get("id"),
                updated_by_name=user_info.get("name", ""),
            )
            
            # 创建退货单明细
            if items:
                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                warehouse_params = await _load_warehouse_params(tenant_id)
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in items],
                )
                source_line_ids = list({
                    int(getattr(it, "sales_delivery_item_id"))
                    for it in items
                    if getattr(it, "sales_delivery_item_id", None)
                })
                source_by_id = {
                    int(row.id): row
                    for row in (
                        await SalesDeliveryItem.filter(
                            tenant_id=tenant_id,
                            id__in=source_line_ids,
                            deleted_at__isnull=True,
                        ).all()
                        if source_line_ids
                        else []
                    )
                }
                sr_line_rows: List[SalesReturnItem] = []
                for item_data in items:
                    material = material_by_id.get(int(item_data.material_id))
                    if not material:
                        raise ValidationError(f"物料不存在: {item_data.material_id}")
                    material_code, material_name, material_unit, material_spec = (
                        _resolve_material_snapshot_fields(material, item_data)
                    )
                    if not material_code or not material_name:
                        raise ValidationError(f"物料 {item_data.material_id} 缺少编码或名称")
                    batch_number = getattr(item_data, 'batch_number', None)
                    sales_delivery_item_id = getattr(item_data, "sales_delivery_item_id", None)
                    if sales_delivery_item_id:
                        source_item = source_by_id.get(int(sales_delivery_item_id))
                        if not source_item:
                            raise ValidationError(
                                f"销售退货失败：未找到关联的销售出库明细 {sales_delivery_item_id}"
                            )
                        _validate_sales_return_batch_traceability(
                            source_batch_number=getattr(source_item, "batch_number", None),
                            return_batch_number=batch_number,
                            material_label=material_name or material_code or "未知物料",
                        )
                    serial_numbers = getattr(item_data, 'serial_numbers', None)
                    await _validate_batch_serial_policy(
                        tenant_id=tenant_id,
                        material=material,
                        batch_number=batch_number,
                        serial_numbers=serial_numbers,
                        quantity=getattr(item_data, "return_quantity", None),
                        scene="销售退货",
                        warehouse_params=warehouse_params,
                    )
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=getattr(item_data, "warehouse_id", None),
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_name or material_code or "未知物料",
                        direction_label="入库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="销售退货",
                        material_label=material_name or material_code or "未知物料",
                    )
                    # 如果serial_numbers是列表，转换为JSON格式存储
                    if serial_numbers and isinstance(serial_numbers, list):
                        serial_numbers_json = json.dumps(serial_numbers)
                    elif serial_numbers:
                        # 如果已经是字符串格式的JSON，直接使用
                        serial_numbers_json = serial_numbers if isinstance(serial_numbers, str) else None
                    else:
                        serial_numbers_json = None
                    
                    sr_line_rows.append(
                        SalesReturnItem(
                            tenant_id=tenant_id,
                            return_id=return_obj.id,
                            sales_delivery_item_id=getattr(item_data, 'sales_delivery_item_id', None),
                            sales_order_item_id=_optional_positive_int(
                                getattr(item_data, "sales_order_item_id", None)
                            ),
                            material_id=item_data.material_id,
                            material_code=material_code,
                            material_name=material_name,
                            material_spec=material_spec,
                            material_unit=material_unit,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            return_quantity=item_data.return_quantity,
                            unit_price=item_data.unit_price,
                            total_amount=item_data.total_amount,
                            location_id=loc_id,
                            location_code=loc_code,
                            batch_number=getattr(item_data, 'batch_number', None),
                            expiry_date=getattr(item_data, 'expiry_date', None),
                            serial_numbers=serial_numbers_json,
                            status=getattr(item_data, 'status', '待退货'),
                            return_time=getattr(item_data, 'return_time', None),
                            notes=getattr(item_data, 'notes', None),
                        )
                    )
                if sr_line_rows:
                    await SalesReturnItem.bulk_create(sr_line_rows)

            # 建立销售出库→销售退货 的 DocumentRelation
            if sales_delivery_id:
                try:
                    from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                    from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                    delivery = await SalesDelivery.get_or_none(tenant_id=tenant_id, id=sales_delivery_id)
                    if delivery:
                        rel_svc = DocumentRelationNewService()
                        await rel_svc.create_relation(
                            tenant_id=tenant_id,
                            relation_data=DocumentRelationCreate(
                                source_type="sales_delivery",
                                source_id=sales_delivery_id,
                                source_code=delivery.delivery_code,
                                source_name=None,
                                target_type="sales_return",
                                target_id=return_obj.id,
                                target_code=return_obj.return_code,
                                target_name=None,
                                relation_type="source",
                                relation_mode="push",
                                relation_desc="销售出库创建销售退货单",
                            ),
                            created_by=created_by,
                        )
                except Exception as e:
                    logger.warning("建立销售出库→销售退货 单据关联失败: %s", e)
            
            return await self._enrich_return_response(
                tenant_id,
                return_obj,
                SalesReturnResponse.model_validate(return_obj),
            )

    async def get_sales_order_return_preview(
        self,
        tenant_id: int,
        sales_order_id: int,
    ):
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.schemas.warehouse import InboundCreatePreviewLine, SalesOrderReturnPreviewResponse

        sales_order = await SalesOrder.get_or_none(tenant_id=tenant_id, id=sales_order_id)
        if not sales_order:
            raise NotFoundError(f"销售订单不存在: {sales_order_id}")

        order_items = await SalesOrderItem.filter(tenant_id=tenant_id, sales_order_id=sales_order_id).all()
        if not order_items:
            raise BusinessLogicError("销售订单没有明细，无法预览退货明细")

        returned_by_item = await returned_qty_by_sales_order_item_ids(
            tenant_id,
            [int(item.id) for item in order_items],
        )

        await _hydrate_item_material_snapshot(tenant_id, order_items)

        lines: List[InboundCreatePreviewLine] = []
        for item in order_items:
            delivered = float(item.delivered_quantity or 0)
            if delivered <= 0:
                continue
            returned = returned_by_item.get(int(item.id), 0.0)
            pending = max(0.0, delivered - returned)
            if pending <= 0:
                continue
            unit_price = float(item.unit_price or 0)
            outbound_batches = await _list_sales_order_material_outbound_batches(
                tenant_id=tenant_id,
                sales_order_id=sales_order_id,
                material_id=int(item.material_id),
            )
            outbound_batch_options: List[str] = []
            suggested_batch: Optional[str] = None
            suggested_delivery_item_id: Optional[int] = None
            for row in outbound_batches:
                batch = str(row.get("batch_number") or "").strip()
                if batch and batch not in outbound_batch_options:
                    outbound_batch_options.append(batch)
                if suggested_batch is None and batch:
                    suggested_batch = batch
                    suggested_delivery_item_id = (
                        int(row["sales_delivery_item_id"])
                        if row.get("sales_delivery_item_id") is not None
                        else None
                    )
            lines.append(
                InboundCreatePreviewLine(
                    sales_order_item_id=int(item.id),
                    sales_delivery_item_id=suggested_delivery_item_id,
                    material_id=int(item.material_id),
                    material_code=item.material_code or "",
                    material_name=item.material_name or "",
                    material_spec=item.material_spec,
                    material_unit=item.material_unit or "个",
                    source_doc_quantity=delivered,
                    source_received_quantity=returned,
                    source_pending_quantity=pending,
                    return_quantity=pending,
                    unit_price=unit_price,
                    batch_number=suggested_batch,
                    outbound_batch_options=outbound_batch_options,
                )
            )

        message = None
        if not lines:
            message = "该销售订单没有可退货的明细（需已发货且未全部退完）"

        return SalesOrderReturnPreviewResponse(
            sales_order_id=sales_order_id,
            sales_order_code=sales_order.order_code or str(sales_order_id),
            lines=lines,
            message=message,
        )

    async def pull_from_sales_order(
        self,
        tenant_id: int,
        sales_order_id: int,
        created_by: int,
        warehouse_id: int,
        warehouse_name: Optional[str] = None,
        return_quantities: Optional[Dict[int, float]] = None,
        batch_numbers: Optional[Dict[int, str]] = None,
        return_code: Optional[str] = None,
    ) -> SalesReturnResponse:
        """从销售订单下推生成销售退货单。"""
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.schemas.warehouse import SalesReturnItemCreate

        sales_order = await SalesOrder.get_or_none(tenant_id=tenant_id, id=sales_order_id)
        if not sales_order:
            raise NotFoundError(f"销售订单不存在: {sales_order_id}")

        order_items = await SalesOrderItem.filter(tenant_id=tenant_id, sales_order_id=sales_order_id).all()
        if not order_items:
            raise BusinessLogicError("销售订单没有明细，无法下推销售退货单")

        preview = await self.get_sales_order_return_preview(
            tenant_id=tenant_id,
            sales_order_id=sales_order_id,
        )
        returnable_by_item_id = {
            int(line.sales_order_item_id): Decimal(str(line.source_pending_quantity or 0))
            for line in preview.lines
            if line.sales_order_item_id is not None
        }

        return_quantities = _coerce_id_float_map(return_quantities)
        batch_numbers = _coerce_id_str_map(batch_numbers)
        qty_keys = set(return_quantities.keys()) if return_quantities else None
        return_items: List[SalesReturnItemCreate] = []
        header_delivery_ids: set[int] = set()
        for item in order_items:
            if qty_keys is not None and int(item.id) not in qty_keys:
                continue
            returnable_qty = returnable_by_item_id.get(int(item.id), Decimal("0"))
            if returnable_qty <= 0:
                continue
            if return_quantities and int(item.id) in return_quantities:
                selected_qty = Decimal(str(return_quantities[int(item.id)]))
            else:
                selected_qty = returnable_qty
            if selected_qty <= 0:
                continue
            if selected_qty > returnable_qty:
                raise BusinessLogicError(
                    f"物料 {item.material_code or item.material_name} 的退货数量不能超过可退数量 {returnable_qty}"
                )
            outbound_batches = await _list_sales_order_material_outbound_batches(
                tenant_id=tenant_id,
                sales_order_id=sales_order_id,
                material_id=int(item.material_id),
            )
            batch_number: Optional[str] = None
            if batch_numbers and int(item.id) in batch_numbers:
                batch_number = str(batch_numbers[int(item.id)] or "").strip() or None
            if not batch_number and outbound_batches:
                for row in outbound_batches:
                    candidate = str(row.get("batch_number") or "").strip()
                    if candidate:
                        batch_number = candidate
                        break
            outbound_link = _resolve_outbound_link_for_batch(outbound_batches, batch_number)
            sales_delivery_item_id = (
                int(outbound_link["sales_delivery_item_id"])
                if outbound_link and outbound_link.get("sales_delivery_item_id")
                else None
            )
            item_delivery_id = (
                int(outbound_link["sales_delivery_id"])
                if outbound_link and outbound_link.get("sales_delivery_id")
                else None
            )
            if item_delivery_id:
                header_delivery_ids.add(item_delivery_id)
            unit_price = Decimal(str(item.unit_price or 0))
            total_amount = selected_qty * unit_price
            return_items.append(
                SalesReturnItemCreate(
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=item.material_spec,
                    material_unit=item.material_unit,
                    return_quantity=float(selected_qty),
                    unit_price=float(unit_price),
                    total_amount=float(total_amount),
                    batch_number=batch_number,
                    sales_delivery_item_id=sales_delivery_item_id,
                    sales_order_item_id=int(item.id),
                    status="待退货",
                )
            )

        if not return_items:
            raise BusinessLogicError("没有可退货的明细")

        header_sales_delivery_id: Optional[int] = None
        if len(header_delivery_ids) == 1:
            header_sales_delivery_id = next(iter(header_delivery_ids))

        return_data = SalesReturnCreate(
            return_code=return_code,
            sales_delivery_id=header_sales_delivery_id,
            sales_order_id=sales_order.id,
            sales_order_code=sales_order.order_code,
            customer_id=sales_order.customer_id,
            customer_name=sales_order.customer_name,
            warehouse_id=warehouse_id,
            warehouse_name=await _resolve_warehouse_name_by_id(tenant_id, warehouse_id, warehouse_name),
            status="待退货",
            return_reason="订单退货",
            notes=f"从销售订单 {sales_order.order_code} 下推生成",
            items=return_items,
        )
        created = await self.create_sales_return(tenant_id=tenant_id, return_data=return_data, created_by=created_by)

        try:
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            await DocumentRelationNewService().create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="sales_order",
                    source_id=sales_order.id,
                    source_code=sales_order.order_code,
                    target_type="sales_return",
                    target_id=created.id,
                    target_code=created.return_code,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="销售订单下推销售退货单",
                ),
                created_by=created_by,
            )
        except Exception as rel_err:
            logger.warning("建立销售订单→销售退货关联失败: %s", rel_err)

        return created

    async def get_sales_delivery_return_preview(
        self,
        tenant_id: int,
        sales_delivery_id: int,
    ):
        """从已出库销售出库单预览可退货明细（含原出库批号）。"""
        from apps.kuaizhizao.schemas.warehouse import (
            InboundCreatePreviewLine,
            SalesDeliveryReturnPreviewResponse,
        )

        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id,
            id=sales_delivery_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {sales_delivery_id}")
        if str(delivery.status or "").strip() not in _SALES_OUTBOUND_CLOSED_STATUSES:
            raise BusinessLogicError("仅已出库的销售出库单可创建销售退货单")

        delivery_items = await SalesDeliveryItem.filter(
            tenant_id=tenant_id,
            delivery_id=sales_delivery_id,
            deleted_at__isnull=True,
        ).order_by("id")
        if not delivery_items:
            raise BusinessLogicError("销售出库单没有明细，无法预览退货明细")

        await _hydrate_item_material_snapshot(tenant_id, delivery_items)
        returned_by_item = await _sum_returned_qty_by_delivery_item_ids(
            tenant_id,
            [int(i.id) for i in delivery_items],
        )

        lines: List[InboundCreatePreviewLine] = []
        for item in delivery_items:
            delivered = float(item.delivery_quantity or 0)
            if delivered <= 0:
                continue
            returned = float(returned_by_item.get(int(item.id), 0.0))
            pending = max(0.0, delivered - returned)
            if pending <= 0:
                continue
            batch = str(getattr(item, "batch_number", None) or "").strip() or None
            lines.append(
                InboundCreatePreviewLine(
                    sales_delivery_item_id=int(item.id),
                    material_id=int(item.material_id),
                    material_code=item.material_code or "",
                    material_name=item.material_name or "",
                    material_spec=item.material_spec,
                    material_unit=item.material_unit or "个",
                    source_doc_quantity=delivered,
                    source_received_quantity=returned,
                    source_pending_quantity=pending,
                    return_quantity=pending,
                    unit_price=float(item.unit_price or 0),
                    batch_number=batch,
                    outbound_batch_options=[batch] if batch else [],
                )
            )

        message = None
        if not lines:
            message = "该销售出库单没有可退货的明细（需有出库数量且未全部退完）"

        return SalesDeliveryReturnPreviewResponse(
            sales_delivery_id=sales_delivery_id,
            sales_delivery_code=delivery.delivery_code or str(sales_delivery_id),
            customer_id=delivery.customer_id,
            customer_name=delivery.customer_name,
            warehouse_id=delivery.warehouse_id,
            warehouse_name=delivery.warehouse_name,
            sales_order_id=delivery.sales_order_id,
            sales_order_code=delivery.sales_order_code,
            lines=lines,
            message=message,
        )

    async def pull_from_sales_delivery(
        self,
        tenant_id: int,
        sales_delivery_id: int,
        created_by: int,
        warehouse_id: int,
        warehouse_name: Optional[str] = None,
        return_quantities: Optional[Dict[int, float]] = None,
        return_code: Optional[str] = None,
    ) -> SalesReturnResponse:
        """从销售出库单下推生成销售退货单（带出原出库批号与出库明细追溯）。"""
        from apps.kuaizhizao.schemas.warehouse import SalesReturnItemCreate

        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id,
            id=sales_delivery_id,
            deleted_at__isnull=True,
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {sales_delivery_id}")

        preview = await self.get_sales_delivery_return_preview(
            tenant_id=tenant_id,
            sales_delivery_id=sales_delivery_id,
        )
        returnable_by_item_id = {
            int(line.sales_delivery_item_id): Decimal(str(line.source_pending_quantity or 0))
            for line in preview.lines
            if line.sales_delivery_item_id is not None
        }
        line_by_item_id = {
            int(line.sales_delivery_item_id): line
            for line in preview.lines
            if line.sales_delivery_item_id is not None
        }

        return_quantities = _coerce_id_float_map(return_quantities)
        qty_keys = set(return_quantities.keys()) if return_quantities else None
        return_items: List[SalesReturnItemCreate] = []
        for item_id, returnable_qty in returnable_by_item_id.items():
            if qty_keys is not None and item_id not in qty_keys:
                continue
            if returnable_qty <= 0:
                continue
            if return_quantities and item_id in return_quantities:
                selected_qty = Decimal(str(return_quantities[item_id]))
            else:
                selected_qty = returnable_qty
            if selected_qty <= 0:
                continue
            if selected_qty > returnable_qty:
                line = line_by_item_id.get(item_id)
                label = (line.material_code or line.material_name) if line else str(item_id)
                raise BusinessLogicError(
                    f"物料 {label} 的退货数量不能超过可退数量 {returnable_qty}"
                )
            line = line_by_item_id[item_id]
            batch_number = str(line.batch_number or "").strip() or None
            unit_price = Decimal(str(line.unit_price or 0))
            total_amount = selected_qty * unit_price
            delivery_item = await SalesDeliveryItem.get_or_none(
                tenant_id=tenant_id,
                id=item_id,
                deleted_at__isnull=True,
            )
            so_item_id = _optional_positive_int(
                getattr(delivery_item, "sales_order_item_id", None) if delivery_item else None
            )
            return_items.append(
                SalesReturnItemCreate(
                    sales_delivery_item_id=item_id,
                    sales_order_item_id=so_item_id,
                    material_id=line.material_id,
                    material_code=line.material_code,
                    material_name=line.material_name,
                    material_spec=line.material_spec,
                    material_unit=line.material_unit,
                    return_quantity=float(selected_qty),
                    unit_price=float(unit_price),
                    total_amount=float(total_amount),
                    batch_number=batch_number,
                    status="待退货",
                )
            )

        if not return_items:
            raise BusinessLogicError("没有可退货的明细")

        return_data = SalesReturnCreate(
            return_code=return_code,
            sales_delivery_id=delivery.id,
            sales_delivery_code=delivery.delivery_code,
            sales_order_id=delivery.sales_order_id,
            sales_order_code=delivery.sales_order_code,
            customer_id=delivery.customer_id,
            customer_name=delivery.customer_name,
            warehouse_id=warehouse_id,
            warehouse_name=await _resolve_warehouse_name_by_id(tenant_id, warehouse_id, warehouse_name),
            status="待退货",
            return_reason="出库退货",
            notes=f"从销售出库单 {delivery.delivery_code} 下推生成",
            items=return_items,
        )
        created = await self.create_sales_return(
            tenant_id=tenant_id,
            return_data=return_data,
            created_by=created_by,
        )

        try:
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            await DocumentRelationNewService().create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="sales_delivery",
                    source_id=delivery.id,
                    source_code=delivery.delivery_code,
                    target_type="sales_return",
                    target_id=created.id,
                    target_code=created.return_code,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="销售出库单下推销售退货单",
                ),
                created_by=created_by,
            )
        except Exception as rel_err:
            logger.warning("建立销售出库→销售退货关联失败: %s", rel_err)

        return created

    async def list_sales_order_return_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        sales_order_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口销售订单行：已发货且未退完的明细。"""
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.services.document_action_policy.sales_order import (
            derive_sales_order_capabilities,
        )
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter

        so_query = SalesOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if sales_order_id is not None:
            so_query = so_query.filter(id=int(sales_order_id))
        so_query = apply_pull_query_document_date_filter(
            so_query, field="order_date", date_from=date_from, date_to=date_to
        )
        orders = await so_query.only(
            "id", "order_code", "status", "review_status", "customer_id", "customer_name"
        )
        order_by_id = {int(o.id): o for o in orders}
        if not order_by_id:
            return {"data": [], "total": 0}

        items = await SalesOrderItem.filter(
            tenant_id=tenant_id, sales_order_id__in=list(order_by_id.keys())
        ).all()
        await _hydrate_item_material_snapshot(tenant_id, items)
        returned_by_item = await returned_qty_by_sales_order_item_ids(
            tenant_id, [int(item.id) for item in items]
        )
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            order = order_by_id.get(int(item.sales_order_id))
            if not order:
                continue
            delivered = float(item.delivered_quantity or 0)
            if delivered <= 0:
                continue
            pushed = returned_by_item.get(int(item.id), 0.0)
            remaining = max(0.0, delivered - pushed)
            can_push = derive_sales_order_capabilities(
                order,
                has_items=True,
                has_returnable_qty=remaining > 0,
            ).push_sales_return.allowed
            selectable = can_push and remaining > 0
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            lines.append(
                {
                    "id": int(item.id),
                    "sales_order_id": int(item.sales_order_id),
                    "order_code": order.order_code,
                    "customer_id": order.customer_id,
                    "customer_name": order.customer_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.material_unit or "个",
                    "suggested_quantity": delivered,
                    "pushed_quantity": pushed,
                    "remaining_quantity": remaining,
                    "required_date": str(item.required_date) if getattr(item, "required_date", None) else None,
                }
            )
        lines.sort(
            key=lambda r: (
                str(r.get("order_code") or ""),
                str(r.get("material_code") or ""),
                int(r.get("id") or 0),
            )
        )
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_sales_returns_from_sales_order_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
    ) -> Dict[str, Any]:
        """按销售订单行 id 建销售退货单，可跨多张订单；同客户合并一张。"""
        from apps.kuaizhizao.models.sales_order import SalesOrder
        from apps.kuaizhizao.models.sales_order_item import SalesOrderItem
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_action_policy.sales_order import (
            assert_sales_order_capability,
        )
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.master_data.services.material_service import (
            resolve_primary_default_warehouse_from_material,
        )

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可退货销售订单明细")
        items = await SalesOrderItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可退货的销售订单行")
        order_ids = sorted({int(i.sales_order_id) for i in items})
        orders = await SalesOrder.filter(
            tenant_id=tenant_id, id__in=order_ids, deleted_at__isnull=True
        ).all()
        order_by_id = {int(o.id): o for o in orders}
        if len(order_by_id) != len(order_ids):
            raise NotFoundError("销售订单不存在")
        await _hydrate_item_material_snapshot(tenant_id, items)
        returned_by_item = await returned_qty_by_sales_order_item_ids(tenant_id, selected_ids)

        def _max_return_qty(so_item: SalesOrderItem) -> float:
            delivered = float(so_item.delivered_quantity or 0)
            returned = returned_by_item.get(int(so_item.id), 0.0)
            return max(0.0, delivered - returned)

        for order in orders:
            order_items = [i for i in items if int(i.sales_order_id) == int(order.id)]
            has_returnable = any(_max_return_qty(i) > 0 for i in order_items)
            assert_sales_order_capability(
                order,
                "push_sales_return",
                has_items=True,
                has_returnable_qty=has_returnable,
            )

        groups: Dict[int, List[SalesOrderItem]] = {}
        for item in items:
            groups.setdefault(int(order_by_id[int(item.sales_order_id)].customer_id or 0), []).append(item)

        returns_out: List[Dict[str, Any]] = []
        for _cid, group_items in groups.items():
            source_order_ids = sorted({int(i.sales_order_id) for i in group_items})
            primary = order_by_id[source_order_ids[0]]
            source_codes = " ".join(order_by_id[oid].order_code for oid in source_order_ids)
            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            header_delivery_ids: set[int] = set()
            return_items: List[SalesReturnItemCreate] = []
            for item in group_items:
                qty = _max_return_qty(item)
                if qty <= 0:
                    continue
                if not item.material_id:
                    raise ValidationError("销售订单存在缺失物料ID的明细，无法下推销售退货")
                try:
                    unit_price = float(item.unit_price or 0)
                except (TypeError, ValueError):
                    raise ValidationError(
                        f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推销售退货"
                    )
                material_wh = await resolve_primary_default_warehouse_from_material(
                    tenant_id, material_id=int(item.material_id)
                )
                if not material_wh:
                    raise ValidationError(
                        f"请为物料 {item.material_code or item.material_name or item.id} 维护默认仓库"
                    )
                line_wh_id, line_wh_name = material_wh
                if line_wh_id is None or int(line_wh_id) <= 0:
                    raise ValidationError(
                        f"请为物料 {item.material_code or item.material_name or item.id} 维护默认仓库"
                    )
                if header_wh_id is None:
                    header_wh_id = int(line_wh_id)
                    header_wh_name = line_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, int(line_wh_id)
                    )
                outbound_batches = await _list_sales_order_material_outbound_batches(
                    tenant_id=tenant_id,
                    sales_order_id=int(item.sales_order_id),
                    material_id=int(item.material_id),
                )
                batch_number: Optional[str] = None
                for row in outbound_batches:
                    candidate = str(row.get("batch_number") or "").strip()
                    if candidate:
                        batch_number = candidate
                        break
                outbound_link = _resolve_outbound_link_for_batch(outbound_batches, batch_number)
                sales_delivery_item_id = _optional_positive_int(
                    outbound_link.get("sales_delivery_item_id") if outbound_link else None
                )
                item_delivery_id = _optional_positive_int(
                    outbound_link.get("sales_delivery_id") if outbound_link else None
                )
                if item_delivery_id:
                    header_delivery_ids.add(item_delivery_id)
                return_items.append(
                    SalesReturnItemCreate(
                        sales_order_item_id=int(item.id),
                        sales_delivery_item_id=sales_delivery_item_id,
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        material_unit=item.material_unit or "个",
                        return_quantity=qty,
                        unit_price=unit_price,
                        total_amount=qty * unit_price,
                        batch_number=batch_number,
                        status="待退货",
                    )
                )
            if not return_items or header_wh_id is None:
                continue
            header_sales_delivery_id = next(iter(header_delivery_ids)) if len(header_delivery_ids) == 1 else None
            created = await self.create_sales_return(
                tenant_id=tenant_id,
                return_data=SalesReturnCreate(
                    sales_delivery_id=header_sales_delivery_id,
                    sales_order_id=primary.id,
                    sales_order_code=primary.order_code,
                    customer_id=primary.customer_id,
                    customer_name=primary.customer_name,
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, header_wh_id
                    ),
                    status="待退货",
                    return_reason="订单退货",
                    notes=f"从销售订单 {source_codes} 下推生成",
                    items=return_items,
                ),
                created_by=created_by,
            )
            for oid in source_order_ids:
                source = order_by_id[oid]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="sales_order",
                            source_id=source.id,
                            source_code=source.order_code,
                            target_type="sales_return",
                            target_id=created.id,
                            target_code=created.return_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="销售订单下推销售退货单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立销售订单→销售退货关联失败: %s", rel_err)
            returns_out.append({
                "return_id": created.id,
                "return_code": created.return_code,
                "order_id": primary.id,
                "order_code": primary.order_code,
            })
        if not returns_out:
            raise BusinessLogicError("所选明细无法生成销售退货单")
        first = returns_out[0]
        msg = (
            f"转单成功，共生成 {len(returns_out)} 张销售退货单"
            if len(returns_out) > 1
            else "销售退货单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "return_id": first["return_id"],
            "return_code": first["return_code"],
            "returns": returns_out,
        }

    async def list_sales_delivery_return_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        sales_delivery_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口销售出库行：已出库且未退完的明细。"""
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter
        from apps.kuaizhizao.utils.sales_delivery_helper import sales_delivery_reference_date_str

        delivery_query = SalesDelivery.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if sales_delivery_id is not None:
            delivery_query = delivery_query.filter(id=int(sales_delivery_id))
        delivery_query = apply_pull_query_document_date_filter(
            delivery_query,
            field="delivery_time",
            kind="datetime",
            date_from=date_from,
            date_to=date_to,
        )
        deliveries = await delivery_query.only(
            "id",
            "delivery_code",
            "status",
            "customer_id",
            "customer_name",
            "delivery_time",
            "sales_order_id",
            "sales_order_code",
        )
        delivery_by_id = {int(row.id): row for row in deliveries}
        if not delivery_by_id:
            return {"data": [], "total": 0}

        items = await SalesDeliveryItem.filter(
            tenant_id=tenant_id,
            delivery_id__in=list(delivery_by_id.keys()),
            deleted_at__isnull=True,
        ).all()
        await _hydrate_item_material_snapshot(tenant_id, items)
        returned_by_item = await _sum_returned_qty_by_delivery_item_ids(
            tenant_id, [int(item.id) for item in items]
        )
        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            delivery = delivery_by_id.get(int(item.delivery_id))
            if not delivery:
                continue
            delivered = float(item.delivery_quantity or 0)
            if delivered <= 0:
                continue
            pushed = returned_by_item.get(int(item.id), 0.0)
            remaining = max(0.0, delivered - pushed)
            status = str(delivery.status or "").strip()
            selectable = (
                status in _SALES_OUTBOUND_CLOSED_STATUSES
                and bool(delivery.customer_id)
                and remaining > 0
            )
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            lines.append(
                {
                    "id": int(item.id),
                    "sales_delivery_id": int(item.delivery_id),
                    "delivery_code": delivery.delivery_code,
                    "sales_order_id": delivery.sales_order_id,
                    "sales_order_code": delivery.sales_order_code,
                    "customer_id": delivery.customer_id,
                    "customer_name": delivery.customer_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.material_unit or "个",
                    "suggested_quantity": delivered,
                    "pushed_quantity": pushed,
                    "remaining_quantity": remaining,
                    "required_date": sales_delivery_reference_date_str(delivery),
                }
            )
        lines.sort(
            key=lambda r: (
                str(r.get("delivery_code") or ""),
                str(r.get("material_code") or ""),
                int(r.get("id") or 0),
            )
        )
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_sales_returns_from_sales_delivery_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
    ) -> Dict[str, Any]:
        """按销售出库行 id 建销售退货单，可跨多张出库单；同客户合并一张。"""
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.master_data.services.material_service import (
            resolve_primary_default_warehouse_from_material,
        )

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可退货销售出库明细")
        items = await SalesDeliveryItem.filter(
            tenant_id=tenant_id,
            id__in=selected_ids,
            deleted_at__isnull=True,
        ).all()
        if not items:
            raise BusinessLogicError("没有可退货的销售出库行")
        delivery_ids = sorted({int(i.delivery_id) for i in items})
        deliveries = await SalesDelivery.filter(
            tenant_id=tenant_id, id__in=delivery_ids, deleted_at__isnull=True
        ).all()
        delivery_by_id = {int(d.id): d for d in deliveries}
        if len(delivery_by_id) != len(delivery_ids):
            raise NotFoundError("销售出库单不存在")
        await _hydrate_item_material_snapshot(tenant_id, items)
        returned_by_item = await _sum_returned_qty_by_delivery_item_ids(tenant_id, selected_ids)

        def _max_return_qty(delivery_item: SalesDeliveryItem) -> float:
            delivered = float(delivery_item.delivery_quantity or 0)
            returned = returned_by_item.get(int(delivery_item.id), 0.0)
            return max(0.0, delivered - returned)

        for delivery in deliveries:
            status = str(delivery.status or "").strip()
            if status not in _SALES_OUTBOUND_CLOSED_STATUSES:
                raise BusinessLogicError("仅已出库的销售出库单可创建销售退货单")
            if not delivery.customer_id:
                raise BusinessLogicError(f"销售出库单 {delivery.delivery_code} 缺少客户，无法下推销售退货")
            delivery_items = [i for i in items if int(i.delivery_id) == int(delivery.id)]
            if not any(_max_return_qty(i) > 0 for i in delivery_items):
                raise BusinessLogicError(f"销售出库单 {delivery.delivery_code} 没有可退货明细")

        groups: Dict[int, List[SalesDeliveryItem]] = {}
        for item in items:
            groups.setdefault(int(delivery_by_id[int(item.delivery_id)].customer_id or 0), []).append(item)

        returns_out: List[Dict[str, Any]] = []
        for _cid, group_items in groups.items():
            source_delivery_ids = sorted({int(i.delivery_id) for i in group_items})
            primary = delivery_by_id[source_delivery_ids[0]]
            source_codes = " ".join(delivery_by_id[did].delivery_code for did in source_delivery_ids)
            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            return_items: List[SalesReturnItemCreate] = []
            for item in group_items:
                qty = _max_return_qty(item)
                if qty <= 0:
                    continue
                if not item.material_id:
                    raise ValidationError("销售出库单存在缺失物料ID的明细，无法下推销售退货")
                try:
                    unit_price = float(item.unit_price or 0)
                except (TypeError, ValueError):
                    raise ValidationError(
                        f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推销售退货"
                    )
                material_wh = await resolve_primary_default_warehouse_from_material(
                    tenant_id, material_id=int(item.material_id)
                )
                if not material_wh:
                    raise ValidationError(
                        f"请为物料 {item.material_code or item.material_name or item.id} 维护默认仓库"
                    )
                line_wh_id, line_wh_name = material_wh
                if line_wh_id is None or int(line_wh_id) <= 0:
                    raise ValidationError(
                        f"请为物料 {item.material_code or item.material_name or item.id} 维护默认仓库"
                    )
                if header_wh_id is None:
                    header_wh_id = int(line_wh_id)
                    header_wh_name = line_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, int(line_wh_id)
                    )
                return_items.append(
                    SalesReturnItemCreate(
                        sales_delivery_item_id=int(item.id),
                        sales_order_item_id=_optional_positive_int(getattr(item, "sales_order_item_id", None)),
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        material_unit=item.material_unit or "个",
                        return_quantity=qty,
                        unit_price=unit_price,
                        total_amount=qty * unit_price,
                        batch_number=str(getattr(item, "batch_number", None) or "").strip() or None,
                        status="待退货",
                    )
                )
            if not return_items or header_wh_id is None:
                continue
            created = await self.create_sales_return(
                tenant_id=tenant_id,
                return_data=SalesReturnCreate(
                    sales_delivery_id=primary.id,
                    sales_delivery_code=primary.delivery_code,
                    sales_order_id=primary.sales_order_id,
                    sales_order_code=primary.sales_order_code,
                    customer_id=primary.customer_id,
                    customer_name=primary.customer_name,
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, header_wh_id
                    ),
                    status="待退货",
                    return_reason="出库退货",
                    notes=f"从销售出库单 {source_codes} 下推生成",
                    items=return_items,
                ),
                created_by=created_by,
            )
            for did in source_delivery_ids:
                source = delivery_by_id[did]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="sales_delivery",
                            source_id=source.id,
                            source_code=source.delivery_code,
                            target_type="sales_return",
                            target_id=created.id,
                            target_code=created.return_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="销售出库单下推销售退货单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立销售出库→销售退货关联失败: %s", rel_err)
            returns_out.append({
                "return_id": created.id,
                "return_code": created.return_code,
                "delivery_id": primary.id,
                "delivery_code": primary.delivery_code,
            })
        if not returns_out:
            raise BusinessLogicError("所选明细无法生成销售退货单")
        first = returns_out[0]
        msg = (
            f"转单成功，共生成 {len(returns_out)} 张销售退货单"
            if len(returns_out) > 1
            else "销售退货单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "return_id": first["return_id"],
            "return_code": first["return_code"],
            "returns": returns_out,
        }

    async def list_customer_outbound_batches_for_return(
        self,
        tenant_id: int,
        customer_id: int,
        material_id: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """列出客户已出库且仍有可退数量的批号选项（手工建退货单选用）。"""
        if customer_id <= 0:
            raise ValidationError("必须提供客户ID")

        delivery_ids = await SalesDelivery.filter(
            tenant_id=tenant_id,
            customer_id=customer_id,
            deleted_at__isnull=True,
            status__in=list(_SALES_OUTBOUND_CLOSED_STATUSES),
        ).order_by("-id").values_list("id", flat=True)
        if not delivery_ids:
            return []

        item_q = SalesDeliveryItem.filter(
            tenant_id=tenant_id,
            delivery_id__in=list(delivery_ids),
            deleted_at__isnull=True,
        )
        if material_id is not None and int(material_id) > 0:
            item_q = item_q.filter(material_id=int(material_id))
        items = await item_q.order_by("-id")
        if not items:
            return []

        await _hydrate_item_material_snapshot(tenant_id, items)
        returned_by_item = await _sum_returned_qty_by_delivery_item_ids(
            tenant_id,
            [int(i.id) for i in items],
        )
        delivery_code_by_id = {
            int(d.id): (d.delivery_code or str(d.id))
            for d in await SalesDelivery.filter(
                tenant_id=tenant_id,
                id__in=list({int(i.delivery_id) for i in items}),
            )
        }

        result: List[Dict[str, Any]] = []
        for item in items:
            delivered = float(item.delivery_quantity or 0)
            if delivered <= 0:
                continue
            returned = float(returned_by_item.get(int(item.id), 0.0))
            returnable = max(0.0, delivered - returned)
            if returnable <= 0:
                continue
            batch = str(getattr(item, "batch_number", None) or "").strip() or None
            result.append(
                {
                    "batch_number": batch,
                    "sales_delivery_id": int(item.delivery_id),
                    "sales_delivery_code": delivery_code_by_id.get(
                        int(item.delivery_id), str(item.delivery_id)
                    ),
                    "sales_delivery_item_id": int(item.id),
                    "material_id": int(item.material_id),
                    "material_code": item.material_code or "",
                    "material_name": item.material_name or "",
                    "delivery_quantity": delivered,
                    "returned_quantity": returned,
                    "returnable_quantity": returnable,
                }
            )
        return result

    async def submit_sales_return(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
    ) -> SalesReturnResponse:
        """内部一次性进入审核（下游自动提审）。页面 HTTP / uni-audit submit 须走 commit。"""
        from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")

        item_count = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).count()
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        assert_sales_return_capability(
            return_obj,
            "submit",
            has_items=item_count > 0,
            audit_required=audit_required,
        )
        return await self._enter_sales_return_review(tenant_id, return_id, submitted_by, return_obj)

    async def commit_sales_return(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.sales_return import (
            assert_sales_return_capability,
        )

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")
        if is_submitted_status(return_obj.review_status):
            return await self.get_sales_return_by_id(tenant_id, return_id)

        item_count = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).count()
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        assert_sales_return_capability(
            return_obj,
            "submit",
            has_items=item_count > 0,
            audit_required=audit_required,
        )
        await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=submitted_by,
        )
        return await self.get_sales_return_by_id(tenant_id, return_id)

    async def submit_sales_return_for_review(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.constants import is_submitted_status

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")
        if not is_submitted_status(return_obj.review_status):
            raise BusinessLogicError("请先提交销售退货单，再提交审核")
        return await self._enter_sales_return_review(tenant_id, return_id, submitted_by, return_obj)

    async def _enter_sales_return_review(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
        return_obj: SalesReturn,
    ) -> SalesReturnResponse:
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        review = str(return_obj.review_status or "").strip()
        if review == "待审核":
            from core.services.approval.approval_instance_service import ApprovalInstanceService

            status = await ApprovalInstanceService.get_approval_status(
                tenant_id=tenant_id,
                entity_type="sales_return",
                entity_id=return_id,
            )
            if status.get("has_flow"):
                return await self.get_sales_return_by_id(tenant_id, return_id)

        if not audit_required:
            submitter_name = await self.get_user_name(submitted_by)
            await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
                review_status="审核通过",
                reviewer_id=submitted_by,
                reviewer_name=submitter_name,
                review_time=resolve_business_datetime(),
                updated_by=submitted_by,
            )
            return await self.get_sales_return_by_id(tenant_id, return_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="sales_return",
            entity_type="sales_return",
            entity_id=return_obj.id,
            entity_uuid=str(return_obj.uuid),
            title=f"销售退货审批: {return_obj.return_code}",
            content=f"客户: {return_obj.customer_name}, 金额: {return_obj.total_amount}",
        )
        if not instance:
            raise BusinessLogicError(
                "销售退货审核已开启但未找到可用的审批流程，请在配置中心检查 sales_return 审批流程是否已激活"
            )
        await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status="待审核",
            updated_by=submitted_by,
        )
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(instance):
            return await self.approve_sales_return(tenant_id, return_id, submitted_by)
        return await self.get_sales_return_by_id(tenant_id, return_id)

    async def approve_sales_return(
        self,
        tenant_id: int,
        return_id: int,
        approver_id: int,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        assert_sales_return_capability(return_obj, "approve", audit_required=audit_required)

        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="sales_return",
                entity_id=return_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="销售退货单",
                verb="审核",
            )

        approver_name = await self.get_user_name(approver_id)
        await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status="审核通过",
            reviewer_id=approver_id,
            reviewer_name=approver_name,
            review_time=resolve_business_datetime(),
            updated_by=approver_id,
        )
        return await self.get_sales_return_by_id(tenant_id, return_id)

    async def reject_sales_return(
        self,
        tenant_id: int,
        return_id: int,
        approver_id: int,
        *,
        rejection_reason: Optional[str] = None,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        assert_sales_return_capability(return_obj, "reject", audit_required=audit_required)

        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="sales_return",
                entity_id=return_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="销售退货单",
                verb="驳回",
            )

        await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status="审核驳回",
            review_remarks=rejection_reason,
            reviewer_id=approver_id,
            review_time=resolve_business_datetime(),
            updated_by=approver_id,
        )
        return await self.get_sales_return_by_id(tenant_id, return_id)

    async def withdraw_sales_return_submit(
        self,
        tenant_id: int,
        return_id: int,
        operator_id: int,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        assert_sales_return_capability(return_obj, "withdraw_submit", audit_required=audit_required)

        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status

        if is_submitted_status(return_obj.review_status):
            await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
                review_status="草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=operator_id,
            )
            return await self.get_sales_return_by_id(tenant_id, return_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        cancelled = await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="sales_return",
            entity_id=return_id,
            operator_id=operator_id,
        )
        if not cancelled:
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
        await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=operator_id,
        )
        return await self.get_sales_return_by_id(tenant_id, return_id)

    async def revoke_sales_return_approval(
        self,
        tenant_id: int,
        return_id: int,
        operator_id: int,
    ) -> SalesReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        return_obj = await SalesReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        assert_sales_return_capability(return_obj, "revoke_approval", audit_required=audit_required)

        async def _do_revoke(*, reopened: bool = False) -> SalesReturnResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
                review_status="待审核" if landing == "pending" else "草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=operator_id,
            )
            return await self.get_sales_return_by_id(tenant_id, return_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="sales_return",
            entity_id=return_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def get_sales_return_by_id(self, tenant_id: int, return_id: int) -> SalesReturnResponse:
        """根据ID获取销售退货单"""
        return_obj = await SalesReturn.get_or_none(tenant_id=tenant_id, id=return_id)
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")
        response = SalesReturnResponse.model_validate(return_obj)
        from apps.kuaizhizao.services.document_lifecycle_service import get_sales_return_lifecycle, get_document_milestones
        milestones = await get_document_milestones(tenant_id, "sales_return", return_id)
        response.lifecycle = get_sales_return_lifecycle(return_obj, milestones=milestones)
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_record

        audit_required = await audit_enabled_for(tenant_id, "sales_return")
        response = await enrich_record(
            tenant_id, "sales_return", response, audit_enabled=audit_required
        )
        return await self._enrich_return_response(
            tenant_id, return_obj, response, audit_required=audit_required
        )

    async def list_sales_returns(self, tenant_id: int, skip: int = 0, limit: int = 20, current_user=None, **filters) -> Dict[str, Any]:
        """获取销售退货单列表"""
        from datetime import time as dt_time
        from apps.kuaizhizao.services.kuaizhizao_data_scope import (
            SALES_RETURN_SCOPE_RESOURCE,
            apply_sales_order_child_list_scope,
        )

        query = SalesReturn.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        query = await apply_sales_order_child_list_scope(
            query,
            tenant_id=tenant_id,
            current_user=current_user,
            order_id_field="sales_order_id",
            orphan_resource=SALES_RETURN_SCOPE_RESOURCE,
        )

        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('sales_delivery_id'):
            query = query.filter(sales_delivery_id=filters['sales_delivery_id'])
        if filters.get('customer_id'):
            query = query.filter(customer_id=int(filters['customer_id']))
        if filters.get('warehouse_id'):
            query = query.filter(warehouse_id=int(filters['warehouse_id']))
        if filters.get('return_start_date'):
            query = query.filter(
                return_time__gte=datetime.combine(filters['return_start_date'], dt_time.min)
            )
        if filters.get('return_end_date'):
            query = query.filter(
                return_time__lte=datetime.combine(filters['return_end_date'], dt_time(23, 59, 59))
            )
        if filters.get('created_start_date'):
            query = query.filter(
                created_at__gte=datetime.combine(filters['created_start_date'], dt_time.min)
            )
        if filters.get('created_end_date'):
            query = query.filter(
                created_at__lte=datetime.combine(filters['created_end_date'], dt_time(23, 59, 59))
            )
        keyword = str(filters.get('keyword') or '').strip()
        if keyword:
            from apps.kuaizhizao.utils.list_item_material_keyword import (
                header_ids_matching_item_material,
            )

            material_return_ids = await header_ids_matching_item_material(
                tenant_id,
                SalesReturnItem,
                "return_id",
                keyword,
            )
            query = query.filter(
                Q(return_code__icontains=keyword)
                | Q(customer_name__icontains=keyword)
                | Q(sales_delivery_code__icontains=keyword)
                | Q(sales_order_code__icontains=keyword)
                | Q(warehouse_name__icontains=keyword)
                | Q(id__in=material_return_ids)
            )
        if filters.get('return_code'):
            code = str(filters['return_code']).strip()
            if code:
                query = query.filter(return_code__icontains=code)
        if filters.get('sales_delivery_code'):
            delivery_code = str(filters['sales_delivery_code']).strip()
            if delivery_code:
                query = query.filter(sales_delivery_code__icontains=delivery_code)
        if filters.get('sales_order_code'):
            order_code = str(filters['sales_order_code']).strip()
            if order_code:
                query = query.filter(sales_order_code__icontains=order_code)

        total = await query.count()
        order_clause = filters.get('order_by') or '-created_at'
        returns = await query.offset(skip).limit(limit).order_by(order_clause, '-id')
        return_ids = [int(r.id) for r in returns]
        include_items = bool(filters.get("include_items"))
        items_by_return: dict[int, list] = {}
        if include_items and return_ids:
            from apps.kuaizhizao.schemas.warehouse import SalesReturnItemResponse

            all_items = (
                await SalesReturnItem.filter(tenant_id=tenant_id, return_id__in=return_ids)
                .order_by("return_id", "id")
                .all()
            )
            for it in all_items:
                rid = int(it.return_id)
                items_by_return.setdefault(rid, []).append(
                    SalesReturnItemResponse.model_validate(it)
                )
        has_items_by_id = await self._return_has_items_map(tenant_id, return_ids)
        item_counts_by_id = await self._return_item_count_map(tenant_id, return_ids)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_homogeneous_units,
            enrich_sales_return_list_capabilities,
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, SalesReturnItem, "return_id", return_ids
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_sales_return_lifecycle
        list_responses: List[SalesReturnResponse] = []
        for return_obj in returns:
            resp = SalesReturnResponse.model_validate(return_obj)
            resp.lifecycle = get_sales_return_lifecycle(return_obj)
            if include_items:
                resp.items = items_by_return.get(int(return_obj.id), [])
            list_responses.append(resp)
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_items
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_sales_return_capabilities_on_response,
        )

        audit_required = await audit_enabled_for(tenant_id, "sales_return")
        viewer_id = (
            int(current_user.id)
            if current_user is not None and getattr(current_user, "id", None) is not None
            else None
        )
        audited = await enrich_items(
            tenant_id,
            "sales_return",
            list_responses,
            audit_enabled=audit_required,
            viewer_id=viewer_id,
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService
        from core.services.approval.review_submission_state import is_review_label_pending

        pending_return_ids = [
            int(r.id)
            for r in returns
            if is_review_label_pending(getattr(r, "review_status", None))
        ]
        review_submitted_by_id = (
            await ApprovalInstanceService.batch_entity_has_approval_flow(
                tenant_id, "sales_return", pending_return_ids
            )
            if pending_return_ids
            else {}
        )
        gated: List[SalesReturnResponse] = []
        for return_obj, resp in zip(returns, audited):
            rid = int(return_obj.id)
            with_items = resp.model_copy(
                update={
                    "total_items": item_counts_by_id.get(rid, 0),
                    "quantity_unit": quantity_units.get(rid),
                }
            )
            gated.append(
                enrich_sales_return_capabilities_on_response(
                    return_obj,
                    with_items,
                    has_items=has_items_by_id.get(rid, True),
                    audit_required=audit_required,
                    review_submitted=review_submitted_by_id.get(rid),
                )
            )
        return {
            'data': [item.model_dump() for item in gated],
            'total': total,
            'success': True,
        }

    async def confirm_return(
        self,
        tenant_id: int,
        return_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> SalesReturnResponse:
        """确认退货。过账事务提交后再生成红字应收，避免嵌套事务回滚库存/状态却仍返回成功。"""
        async with in_transaction():
            return_obj = await SalesReturn.get_or_none(tenant_id=tenant_id, id=return_id)
            if not return_obj:
                raise NotFoundError(f"销售退货单不存在: {return_id}")

            from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

            item_count = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).count()
            audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
            assert_sales_return_capability(
                return_obj,
                "confirm",
                has_items=item_count > 0,
                audit_required=audit_required,
            )

            # 1. 更新确认数据
            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                
                if update_dict:
                    await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(**update_dict)
                    return_obj = await SalesReturn.get(tenant_id=tenant_id, id=return_id)

                if confirmation_data.items:
                    for item_data in confirmation_data.items:
                        item_update = {}
                        # SalesReturnItem has no warehouse_id; the warehouse is stored on the header.
                        if item_data.location_id:
                            item_update["location_id"] = item_data.location_id
                            item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
                        if item_data.batch_number:
                            item_update["batch_number"] = item_data.batch_number
                        if item_data.expiry_date:
                            item_update["expiry_date"] = item_data.expiry_date
                        if item_data.serial_numbers:
                            item_update["serial_numbers"] = json.dumps(item_data.serial_numbers)
                        
                        if item_update:
                            await SalesReturnItem.filter(
                                tenant_id=tenant_id, id=item_data.item_id, return_id=return_id
                            ).update(**item_update)

            # 2. 补齐批号/序列号
            from apps.master_data.models.material import Material
            from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item, ensure_serial_nos_for_item

            items = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
            await _hydrate_item_material_snapshot(tenant_id, items)
            for item in items:
                material = await Material.get_or_none(tenant_id=tenant_id, id=item.material_id)
                if not material:
                    raise BusinessLogicError(
                        f"销售退货确认失败：物料不存在（ID={item.material_id}）"
                    )
                if material.batch_managed and not item.batch_number:
                    batch_no = await ensure_batch_no_for_item(tenant_id, material, item)
                    if batch_no:
                        item.batch_number = batch_no
                        await item.save()
                if material.serial_managed:
                    count = int(item.return_quantity or 0)
                    existing_serials = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    if len(existing_serials) < count:
                        serial_nos = await ensure_serial_nos_for_item(
                            tenant_id, material, item, count
                        )
                        if serial_nos:
                            item.serial_numbers = json.dumps(serial_nos)
                            await item.save()

            confirmer_name = await self.get_user_name(confirmed_by)
            from apps.kuaizhizao.utils.inbound_confirm_helper import (
                resolve_inbound_confirm_business_time,
                resolve_inbound_confirm_receiver,
            )

            returner_id, returner_name = await resolve_inbound_confirm_receiver(
                confirmed_by=confirmed_by,
                confirmation_data=confirmation_data,
                get_user_name=self.get_user_name,
            )
            receipt_time = resolve_inbound_confirm_business_time(
                confirmation_data,
                existing_time=getattr(return_obj, "return_time", None),
            )
            await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
                status='已退货',
                returner_id=returner_id,
                returner_name=returner_name,
                return_time=receipt_time,
                updated_by=confirmed_by,
                updated_by_name=confirmer_name,
                **(
                    {
                        "review_status": "审核通过",
                        "reviewer_id": confirmed_by,
                        "reviewer_name": confirmer_name,
                        "review_time": receipt_time,
                    }
                    if (
                        not audit_required
                        and str(getattr(return_obj, "review_status", None) or "").strip()
                        not in ("审核通过", "已通过")
                    )
                    else {}
                ),
            )
            await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).update(
                status='已退货', 
                return_time=receipt_time
            )

            # 确认前用明细重算头表金额（并回填单价），保证红字应收与冲减金额非 0
            await self._sync_sales_return_header_totals(tenant_id, return_id, persist=True)

            # 4. 更新库存（增加）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService
                # 重新加载明细
                reload_items = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
                header = await SalesReturn.get(tenant_id=tenant_id, id=return_id)
                for item in reload_items:
                    qty = item.return_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    wh_id = header.warehouse_id
                    if wh_id is None:
                        raise BusinessLogicError(
                            f"无法确定入库仓库：物料 "
                            f"{getattr(item, 'material_name', '') or getattr(item, 'material_code', '') or item.material_id}"
                        )
                    serial_nos = _parse_serial_numbers(getattr(item, "serial_numbers", None))
                    await InventoryService._increase_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        quantity=qty,
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        **InventoryService.location_kwargs_from_line_item(item),
                        serial_nos=serial_nos or None,
                        source_type="sales_return",
                        source_doc_id=return_id,
                        source_doc_code=return_obj.return_code,
                        ledger_production_date=to_site_date(receipt_time) if receipt_time else None,
                        movement_type="other_inbound",
                        operator_id=returner_id,
                        operator_name=returner_name,
                    )
            except Exception as inv_e:
                logger.error("销售退货确认-更新库存失败: %s", inv_e)
                raise

            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService
                await InventoryCostService().on_sales_return_confirmed(tenant_id, return_id)
            except Exception as cost_e:
                logger.warning("销售退货确认-成本处理失败: %s", cost_e)

        # 过账事务已提交。红字应收须在外层创建：create_receivable 内部另有 in_transaction()，
        # 嵌套时部分环境会回滚退货状态/库存，但接口仍返回成功体。
        # 蓝字冲减与红字创建解耦：创建失败仍须冲减未结余额，避免「只有原应收、无冲减」。
        updated_return = await self.get_sales_return_by_id(tenant_id, return_id)
        red_receivable_id: Optional[int] = None
        # 事务外再同步一次头表金额，确保红字应收取到最新明细金额
        _, synced_amount = await self._sync_sales_return_header_totals(
            tenant_id, return_id, persist=True
        )
        ret_obj = await SalesReturn.get(tenant_id=tenant_id, id=return_id)
        total_amount = float(synced_amount if synced_amount > 0 else (ret_obj.total_amount or 0))
        cust_id = int(ret_obj.customer_id) if ret_obj.customer_id else None
        try:
            require_finance_orm()
            from apps.kuaizhizao.finance.services.finance_service import ReceivableService
            require_finance_orm()
            from apps.kuaizhizao.finance.schemas.finance import ReceivableCreate

            from apps.kuaizhizao.services.document_recognition import (
                revenue_recognition_from_doc,
                should_auto_receivable_on_sales_return,
            )

            return_strategy = revenue_recognition_from_doc(ret_obj)
            if (
                total_amount > 0
                and cust_id
                and should_auto_receivable_on_sales_return(return_strategy)
            ):
                require_finance_orm()
                from apps.kuaizhizao.finance.services.finance_due_date import resolve_partner_due_date

                receivable_service = ReceivableService()
                biz_date = to_site_date(resolve_business_datetime())
                due_date = await resolve_partner_due_date(
                    tenant_id, "customer", cust_id, biz_date
                )
                receivable_data = ReceivableCreate(
                    source_type="销售退货",
                    source_id=return_id,
                    source_code=ret_obj.return_code,
                    customer_id=ret_obj.customer_id,
                    customer_name=ret_obj.customer_name,
                    total_amount=total_amount,
                    received_amount=0.0,
                    # 冲减台账：不进入待收款；对账贷方取 total_amount 绝对值
                    remaining_amount=0.0,
                    due_date=due_date,
                    business_date=biz_date,
                    status="已冲减",
                    notes=f"销售退货冲减-由销售退货单 {ret_obj.return_code} 自动生成",
                )
                try:
                    receivable = await receivable_service.create_receivable(
                        tenant_id=tenant_id,
                        receivable_data=receivable_data,
                        created_by=confirmed_by,
                    )
                except Exception as create_review_e:
                    # 审核流失败时仍落冲减台账（status=已冲减），避免列表无退货冲减行
                    logger.warning(
                        "销售退货确认-红字应收提交审核失败，改为免审落账: %s",
                        create_review_e,
                    )
                    receivable = await receivable_service.create_receivable(
                        tenant_id=tenant_id,
                        receivable_data=receivable_data,
                        created_by=confirmed_by,
                        submit_review=False,
                    )
                    require_finance_orm()
                    from apps.kuaizhizao.finance.models.receivable import Receivable as ReceivableModel

                    await ReceivableModel.filter(tenant_id=tenant_id, id=receivable.id).update(
                        review_status="已审核",
                        status="已冲减",
                        remaining_amount=0,
                    )
                    receivable = await receivable_service.get_receivable_by_id(
                        tenant_id, int(receivable.id)
                    )
                try:
                    require_finance_orm()
                    from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                        link_finance_document_relation,
                        record_finance_accounting_event,
                    )

                    await link_finance_document_relation(
                        tenant_id=tenant_id,
                        source_type="sales_return",
                        source_id=return_id,
                        source_code=ret_obj.return_code,
                        target_type="receivable",
                        target_id=receivable.id,
                        target_code=getattr(receivable, "receivable_code", None),
                        relation_desc="销售退货确认自动生成红字应收单",
                        created_by=confirmed_by,
                    )
                    await record_finance_accounting_event(
                        tenant_id=tenant_id,
                        event_type="SALES_RETURN_TO_RECEIVABLE",
                        business_type="receivable",
                        source_doc_type="sales_return",
                        source_doc_id=return_id,
                        source_doc_code=ret_obj.return_code,
                        target_doc_type="Receivable",
                        target_doc_id=receivable.id,
                        target_doc_code=receivable.receivable_code,
                        amount=Decimal(str(total_amount)),
                        operator_id=confirmed_by,
                        notes=f"销售退货单 {ret_obj.return_code} 自动生成红字应收单",
                    )
                except Exception as rel_e:
                    logger.warning("销售退货确认-创建应收单关联/会计事件失败: %s", rel_e)
                red_receivable_id = int(receivable.id)
            elif total_amount <= 0:
                logger.warning(
                    "销售退货确认-头表金额为 0，跳过红字应收 return_id=%s code=%s",
                    return_id,
                    getattr(ret_obj, "return_code", None),
                )
        except Exception as fin_e:
            logger.warning("销售退货确认-创建红字应收单失败: %s", fin_e)

        if total_amount > 0:
            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                    ReturnOpenBalanceOffsetService,
                )

                await ReturnOpenBalanceOffsetService().apply_sales_return_offset(
                    tenant_id,
                    return_id,
                    operator_id=confirmed_by,
                    red_receivable_id=red_receivable_id,
                )
            except Exception as offset_e:
                logger.warning("销售退货确认-冲减蓝字应收未结余额失败: %s", offset_e)

        return updated_return

    async def update_sales_return(
        self,
        tenant_id: int,
        return_id: int,
        return_data: Any,
        updated_by: int,
    ) -> SalesReturnResponse:
        """更新销售退货单（仅待退货/草稿，且未进入已退货）。"""
        from apps.kuaizhizao.schemas.warehouse import SalesReturnUpdate
        from apps.master_data.models.material import Material

        async with in_transaction():
            return_obj = await SalesReturn.get_or_none(
                tenant_id=tenant_id, id=return_id, deleted_at__isnull=True
            )
            if not return_obj:
                raise NotFoundError(f"销售退货单不存在: {return_id}")
            from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

            assert_sales_return_capability(return_obj, "update")

            if not isinstance(return_data, SalesReturnUpdate):
                return_data = SalesReturnUpdate.model_validate(return_data)

            payload = return_data.model_dump(exclude_unset=True, exclude={"items"})
            input_warehouse_id = payload.pop("warehouse_id", None)
            input_warehouse_name = payload.pop("warehouse_name", None)

            if input_warehouse_id is not None or input_warehouse_name is not None:
                resolved_warehouse_id, resolved_warehouse_name = await _resolve_warehouse_identity(
                    tenant_id=tenant_id,
                    warehouse_id=input_warehouse_id if input_warehouse_id is not None else return_obj.warehouse_id,
                    warehouse_name=input_warehouse_name,
                )
                return_obj.warehouse_id = resolved_warehouse_id
                return_obj.warehouse_name = resolved_warehouse_name

            for key, val in payload.items():
                if key in ("id", "tenant_id", "uuid", "created_at", "updated_at"):
                    continue
                if hasattr(return_obj, key):
                    setattr(return_obj, key, val)

            items = getattr(return_data, "items", None)
            if items is not None:
                await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).delete()
                total_quantity = Decimal(0)
                total_amount = Decimal(0)
                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                warehouse_params = await _load_warehouse_params(tenant_id)
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in items],
                )
                sr_line_rows: List[SalesReturnItem] = []
                for item_data in items:
                    material = material_by_id.get(int(item_data.material_id))
                    if not material:
                        raise ValidationError(f"物料不存在: {item_data.material_id}")
                    material_code, material_name, material_unit, material_spec = (
                        _resolve_material_snapshot_fields(material, item_data)
                    )
                    if not material_code or not material_name:
                        raise ValidationError(f"物料 {item_data.material_id} 缺少编码或名称")
                    batch_number = getattr(item_data, "batch_number", None)
                    serial_numbers = getattr(item_data, "serial_numbers", None)
                    await _validate_batch_serial_policy(
                        tenant_id=tenant_id,
                        material=material,
                        batch_number=batch_number,
                        serial_numbers=serial_numbers,
                        quantity=getattr(item_data, "return_quantity", None),
                        scene="销售退货",
                        warehouse_params=warehouse_params,
                    )
                    line_wh = getattr(item_data, "warehouse_id", None) or return_obj.warehouse_id
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=line_wh,
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_name or material_code or "未知物料",
                        direction_label="入库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="销售退货",
                        material_label=material_name or material_code or "未知物料",
                    )
                    if serial_numbers and isinstance(serial_numbers, list):
                        serial_numbers_json = json.dumps(serial_numbers)
                    elif serial_numbers:
                        serial_numbers_json = serial_numbers if isinstance(serial_numbers, str) else None
                    else:
                        serial_numbers_json = None

                    sr_line_rows.append(
                        SalesReturnItem(
                            tenant_id=tenant_id,
                            return_id=return_obj.id,
                            sales_delivery_item_id=getattr(item_data, "sales_delivery_item_id", None),
                            sales_order_item_id=_optional_positive_int(
                                getattr(item_data, "sales_order_item_id", None)
                            ),
                            material_id=item_data.material_id,
                            material_code=material_code,
                            material_name=material_name,
                            material_spec=material_spec,
                            material_unit=material_unit,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            return_quantity=item_data.return_quantity,
                            unit_price=item_data.unit_price,
                            total_amount=item_data.total_amount,
                            location_id=loc_id,
                            location_code=loc_code,
                            batch_number=batch_number,
                            expiry_date=getattr(item_data, "expiry_date", None),
                            serial_numbers=serial_numbers_json,
                            status=getattr(item_data, "status", "待退货"),
                            return_time=getattr(item_data, "return_time", None),
                            notes=getattr(item_data, "notes", None),
                        )
                    )
                    total_quantity += Decimal(str(item_data.return_quantity or 0))
                    total_amount += Decimal(str(item_data.total_amount or 0))
                if sr_line_rows:
                    await SalesReturnItem.bulk_create(sr_line_rows)
                return_obj.total_quantity = total_quantity
                return_obj.total_amount = total_amount

            return_obj.updated_by = updated_by
            return_obj.updated_by_name = (await self.get_user_info(updated_by))["name"]
            await return_obj.save()
            return await self.get_sales_return_by_id(tenant_id, return_id)

    async def delete_sales_return(self, tenant_id: int, return_id: int) -> bool:
        """删除销售退货单（软删除，仅待退货状态可删）"""
        return_obj = await SalesReturn.get_or_none(tenant_id=tenant_id, id=return_id, deleted_at__isnull=True)
        if not return_obj:
            raise NotFoundError(f"销售退货单不存在: {return_id}")
        from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            resolve_review_submitted_for_entity,
        )

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "sales_return")
        review_submitted = await resolve_review_submitted_for_entity(
            tenant_id,
            "sales_return",
            return_id,
            return_obj.review_status,
        )
        assert_sales_return_capability(
            return_obj,
            "delete",
            audit_required=audit_required,
            review_submitted=review_submitted,
        )
        await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
            deleted_at=resolve_business_datetime()
        )
        return True

    async def withdraw_confirmation(self, tenant_id: int, return_id: int, updated_by: int) -> SalesReturnResponse:
        """撤回退货确认（已退货 -> 待退货），并回滚库存增加。"""
        async with in_transaction():
            return_obj = await SalesReturn.get_or_none(tenant_id=tenant_id, id=return_id, deleted_at__isnull=True)
            if not return_obj:
                raise NotFoundError(f"销售退货单不存在: {return_id}")
            from apps.kuaizhizao.services.document_action_policy.sales_return import assert_sales_return_capability

            assert_sales_return_capability(return_obj, "withdraw")

            require_finance_orm()
            from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                ReturnOpenBalanceOffsetService,
            )

            await ReturnOpenBalanceOffsetService().reverse_sales_return_offset(
                tenant_id, return_id, operator_id=updated_by
            )

            from apps.kuaizhizao.services.inventory_service import InventoryService
            items = await SalesReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
            for item in items:
                qty = item.return_quantity or Decimal(0)
                if qty <= 0:
                    continue
                await InventoryService._decrease_stock_no_atomic(
                    tenant_id=tenant_id,
                    material_id=item.material_id,
                    quantity=qty,
                    warehouse_id=return_obj.warehouse_id if return_obj.warehouse_id else None,
                    batch_no=item.batch_number or None,
                    source_type="sales_return_withdraw",
                    source_doc_id=return_id,
                    source_doc_code=return_obj.return_code,
                    movement_type="other_outbound",
                    operator_id=updated_by,
                    operator_name=None,
                )

            await SalesReturn.filter(tenant_id=tenant_id, id=return_id).update(
                status="待退货",
                return_time=None,
                returner_id=None,
                returner_name=None,
                updated_by=updated_by,
            )
            return await self.get_sales_return_by_id(tenant_id, return_id)


PURCHASE_RETURN_SORTABLE_FIELDS = frozenset({
    "return_code",
    "supplier_name",
    "purchase_receipt_code",
    "purchase_order_code",
    "warehouse_name",
    "return_time",
    "total_quantity",
    "total_amount",
    "status",
    "review_status",
    "created_at",
    "updated_at",
})


class PurchaseReturnService(AppBaseService[PurchaseReturn]):
    """采购退货单服务"""

    def __init__(self):
        super().__init__(PurchaseReturn)

    async def _purchase_return_has_items_map(self, tenant_id: int, return_ids: List[int]) -> dict[int, bool]:
        if not return_ids:
            return {}
        from tortoise.functions import Count

        rows = await PurchaseReturnItem.filter(
            tenant_id=tenant_id,
            return_id__in=return_ids,
        ).annotate(cnt=Count("id")).group_by("return_id").values("return_id", "cnt")
        return {int(r["return_id"]): int(r["cnt"] or 0) > 0 for r in rows}

    @staticmethod
    def _purchase_return_line_amount(
        qty: Any,
        unit_price: Any,
        total_amount: Any = None,
    ) -> Decimal:
        """行金额真源：数量 × 单价；仅当显式总金额与之一致或单价为 0 时保留传入值。"""
        q = Decimal(str(qty or 0))
        p = Decimal(str(unit_price or 0))
        computed = (q * p).quantize(Decimal("0.01"))
        if total_amount is None:
            return computed
        given = Decimal(str(total_amount or 0)).quantize(Decimal("0.01"))
        if given == 0 and computed != 0:
            return computed
        return given

    async def _purchase_return_totals_by_id(
        self,
        tenant_id: int,
        return_ids: List[int],
    ) -> dict[int, tuple[Decimal, Decimal]]:
        """按退货单汇总明细数量/金额（列表头表金额真源）。"""
        if not return_ids:
            return {}
        from tortoise.functions import Sum

        rows = (
            await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id__in=return_ids)
            .group_by("return_id")
            .annotate(qty_sum=Sum("return_quantity"), amt_sum=Sum("total_amount"))
            .values("return_id", "qty_sum", "amt_sum")
        )
        return {
            int(r["return_id"]): (
                Decimal(str(r["qty_sum"] or 0)),
                Decimal(str(r["amt_sum"] or 0)),
            )
            for r in rows
        }

    async def _sync_purchase_return_header_totals(
        self,
        tenant_id: int,
        return_id: int,
        *,
        persist: bool = True,
    ) -> tuple[Decimal, Decimal]:
        """用明细重算头表总数量/总金额；可选写回库（修复历史头表明细不同步）。"""
        items = await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
        total_quantity = Decimal("0")
        total_amount = Decimal("0")
        for item in items:
            qty = Decimal(str(item.return_quantity or 0))
            line_amt = self._purchase_return_line_amount(
                qty, item.unit_price, item.total_amount
            )
            if Decimal(str(item.total_amount or 0)).quantize(Decimal("0.01")) != line_amt:
                item.total_amount = line_amt
                if persist:
                    await item.save(update_fields=["total_amount"])
            total_quantity += qty
            total_amount += line_amt
        if persist:
            await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
                total_quantity=total_quantity,
                total_amount=total_amount,
            )
        return total_quantity, total_amount

    async def _enrich_purchase_return_response(
        self,
        tenant_id: int,
        return_obj: PurchaseReturn,
        response: PurchaseReturnResponse,
        *,
        audit_required: bool = False,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.schemas.warehouse import PurchaseReturnItemResponse
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_purchase_return_capabilities_on_response,
            resolve_review_submitted_for_entity,
        )

        total_quantity, total_amount = await self._sync_purchase_return_header_totals(
            tenant_id, int(return_obj.id), persist=True
        )
        return_obj.total_quantity = total_quantity
        return_obj.total_amount = total_amount

        items = (
            await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_obj.id)
            .order_by("id")
            .all()
        )
        if items:
            await _hydrate_item_material_snapshot(tenant_id, items)
        item_responses = [PurchaseReturnItemResponse.model_validate(i) for i in items]
        review_submitted = await resolve_review_submitted_for_entity(
            tenant_id,
            "purchase_return",
            int(return_obj.id),
            return_obj.review_status,
        )
        enriched = enrich_purchase_return_capabilities_on_response(
            return_obj,
            response,
            has_items=len(item_responses) > 0,
            audit_required=audit_required,
            review_submitted=review_submitted,
        )
        updates: Dict[str, Any] = {
            "items": item_responses,
            "total_quantity": total_quantity,
            "total_amount": total_amount,
        }
        if str(return_obj.status or "").strip() == "已退货":
            from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                ReturnOpenBalanceOffsetService,
            )
            from apps.kuaizhizao.schemas.warehouse import PurchaseReturnFinanceOutcome

            finance_raw = await ReturnOpenBalanceOffsetService().build_purchase_return_finance_outcome(
                tenant_id, int(return_obj.id)
            )
            if finance_raw:
                updates["finance_outcome"] = PurchaseReturnFinanceOutcome.model_validate(
                    finance_raw
                )
        if hasattr(enriched, "model_copy"):
            return enriched.model_copy(update=updates)
        enriched.items = item_responses
        enriched.total_quantity = total_quantity
        enriched.total_amount = total_amount
        if updates.get("finance_outcome") is not None:
            enriched.finance_outcome = updates["finance_outcome"]
        return enriched

    async def _compensate_purchase_return_finance_failure(
        self,
        tenant_id: int,
        return_id: int,
        operator_id: int,
        *,
        red_payable_id: Optional[int],
    ) -> None:
        """冲减蓝字应付失败时：撤销冲减、作废红字应付、撤回退货过账。"""
        try:
            from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                ReturnOpenBalanceOffsetService,
            )

            await ReturnOpenBalanceOffsetService().reverse_purchase_return_offset(
                tenant_id, return_id, operator_id=operator_id
            )
        except Exception as rev_e:
            logger.warning("采购退货财务回滚-冲减撤销失败: %s", rev_e)
        if red_payable_id:
            try:
                from apps.kuaizhizao.finance.models.payable import Payable

                await Payable.filter(tenant_id=tenant_id, id=int(red_payable_id)).update(
                    deleted_at=now_utc(),
                )
            except Exception as red_e:
                logger.warning("采购退货财务回滚-红字应付删除失败: %s", red_e)
        try:
            require_finance_orm()
            from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
                PurchaseReceiptLineFinanceOccupancyService,
            )

            await PurchaseReceiptLineFinanceOccupancyService().soft_delete_by_target(
                tenant_id, "PurchaseReturn", int(return_id)
            )
        except Exception as occ_e:
            logger.warning("采购退货财务回滚-入库占用释放撤销失败: %s", occ_e)
        try:
            await self.withdraw_confirmation(tenant_id, return_id, operator_id)
        except Exception as wd_e:
            logger.error("采购退货财务回滚-撤回过账失败: %s", wd_e)
            raise BusinessLogicError(
                "冲减应付失败且无法自动撤回退货过账，请联系管理员处理"
            ) from wd_e

    async def create_purchase_return(self, tenant_id: int, return_data: PurchaseReturnCreate, created_by: int) -> PurchaseReturnResponse:
        """创建采购退货单"""
        user_info = await self.get_user_info(created_by)
        # 编码在短事务内 FOR UPDATE；勿嵌套在创建单据长事务里
        if return_data.return_code:
            code = return_data.return_code
        else:
            today = today_site_str()
            code = await self.generate_code(tenant_id, "PURCHASE_RETURN_CODE", prefix=f"PRT{today}")

        # 从return_data中提取items（如果存在）
        items = getattr(return_data, 'items', None) or []

        # 计算总数量和总金额（行金额按数量×单价归一，避免头表/明细脱节）
        normalized_line_amounts: List[Decimal] = []
        total_quantity = Decimal("0")
        total_amount = Decimal("0")
        for item in items:
            qty = Decimal(str(getattr(item, "return_quantity", 0) or 0))
            line_amt = self._purchase_return_line_amount(
                qty,
                getattr(item, "unit_price", 0),
                getattr(item, "total_amount", None),
            )
            normalized_line_amounts.append(line_amt)
            total_quantity += qty
            total_amount += line_amt

        # 如果关联了采购入库单，获取相关信息
        purchase_receipt_id = return_data.purchase_receipt_id
        purchase_receipt_code = return_data.purchase_receipt_code
        purchase_order_id = return_data.purchase_order_id
        purchase_order_code = return_data.purchase_order_code

        receipt_upstream = None
        if purchase_receipt_id:
            receipt_upstream = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=purchase_receipt_id)
            if receipt_upstream and not purchase_receipt_code:
                purchase_receipt_code = receipt_upstream.receipt_code
                if not purchase_order_id:
                    purchase_order_id = receipt_upstream.purchase_order_id
                    purchase_order_code = receipt_upstream.purchase_order_code

        from apps.kuaizhizao.models.purchase_order import PurchaseOrder
        from apps.kuaizhizao.services.document_recognition import resolve_payable_for_downstream

        upstream_pay = receipt_upstream
        if upstream_pay is None and purchase_order_id:
            upstream_pay = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=purchase_order_id)
        pr_fields_set = getattr(return_data, "model_fields_set", set()) or set()
        provided_pr_pay = (
            getattr(return_data, "payable_recognition", None)
            if "payable_recognition" in pr_fields_set
            else None
        )
        return_payable_recognition = await resolve_payable_for_downstream(
            tenant_id,
            return_data.supplier_id,
            upstream=upstream_pay,
            provided=provided_pr_pay,
        )

        async with in_transaction():
            return_obj = await PurchaseReturn.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                return_code=code,
                purchase_receipt_id=purchase_receipt_id,
                purchase_receipt_code=purchase_receipt_code or "",
                purchase_order_id=purchase_order_id,
                purchase_order_code=purchase_order_code or "",
                supplier_id=return_data.supplier_id,
                supplier_name=return_data.supplier_name,
                payable_recognition=return_payable_recognition,
                warehouse_id=return_data.warehouse_id,
                warehouse_name=return_data.warehouse_name,
                return_time=return_data.return_time,
                returner_id=return_data.returner_id,
                returner_name=return_data.returner_name,
                reviewer_id=return_data.reviewer_id,
                reviewer_name=return_data.reviewer_name,
                review_time=return_data.review_time,
                review_status="草稿",
                review_remarks=return_data.review_remarks,
                return_reason=return_data.return_reason,
                return_type=return_data.return_type,
                replenish=bool(getattr(return_data, "replenish", False)),
                status=return_data.status,
                total_quantity=total_quantity,
                total_amount=total_amount,
                shipping_method=return_data.shipping_method,
                tracking_number=return_data.tracking_number,
                shipping_address=getattr(return_data, 'shipping_address', None),
                notes=return_data.notes,
                created_by=user_info.get("id"),
                created_by_name=user_info.get("name", ""),
                updated_by=user_info.get("id"),
                updated_by_name=user_info.get("name", ""),
            )

            # 创建退货单明细
            if items:
                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                warehouse_params = await _load_warehouse_params(tenant_id)
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in items],
                )
                prt_line_rows: List[PurchaseReturnItem] = []
                for item_data, line_amt in zip(items, normalized_line_amounts):
                    material = material_by_id.get(int(item_data.material_id))
                    batch_number = getattr(item_data, 'batch_number', None)
                    serial_numbers = getattr(item_data, 'serial_numbers', None)
                    if material:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=material,
                            batch_number=batch_number,
                            serial_numbers=serial_numbers,
                            quantity=getattr(item_data, "return_quantity", None),
                            scene="采购退货",
                            warehouse_params=warehouse_params,
                        )
                    material_label = (
                        getattr(item_data, "material_name", None)
                        or getattr(item_data, "material_code", "未知物料")
                    )
                    line_wh = getattr(item_data, "warehouse_id", None) or return_data.warehouse_id
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=line_wh,
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_label,
                        direction_label="出库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="采购退货",
                        material_label=material_label,
                    )
                    # 如果serial_numbers是列表，转换为JSON格式存储
                    if serial_numbers and isinstance(serial_numbers, list):
                        serial_numbers_json = json.dumps(serial_numbers)
                    elif serial_numbers:
                        # 如果已经是字符串格式的JSON，直接使用
                        serial_numbers_json = serial_numbers if isinstance(serial_numbers, str) else None
                    else:
                        serial_numbers_json = None

                    prt_line_rows.append(
                        PurchaseReturnItem(
                            tenant_id=tenant_id,
                            return_id=return_obj.id,
                            purchase_receipt_item_id=getattr(item_data, 'purchase_receipt_item_id', None),
                            purchase_order_item_id=_optional_positive_int(
                                getattr(item_data, "purchase_order_item_id", None)
                            ),
                            material_id=item_data.material_id,
                            material_code=item_data.material_code,
                            material_name=item_data.material_name,
                            material_spec=getattr(item_data, 'material_spec', None),
                            material_unit=item_data.material_unit,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            return_quantity=item_data.return_quantity,
                            unit_price=item_data.unit_price,
                            total_amount=line_amt,
                            location_id=loc_id,
                            location_code=loc_code,
                            batch_number=getattr(item_data, 'batch_number', None),
                            expiry_date=getattr(item_data, 'expiry_date', None),
                            serial_numbers=serial_numbers_json,
                            status=getattr(item_data, 'status', '待退货'),
                            return_time=getattr(item_data, 'return_time', None),
                            notes=getattr(item_data, 'notes', None),
                        )
                    )
                if prt_line_rows:
                    await PurchaseReturnItem.bulk_create(prt_line_rows)

        # 单据关联在提交后建立，避免再嵌套 in_transaction
        if purchase_receipt_id:
            try:
                from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
                from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

                receipt = await PurchaseReceipt.get_or_none(tenant_id=tenant_id, id=purchase_receipt_id)
                if receipt:
                    rel_svc = DocumentRelationNewService()
                    await rel_svc.create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="purchase_receipt",
                            source_id=purchase_receipt_id,
                            source_code=receipt.receipt_code,
                            source_name=None,
                            target_type="purchase_return",
                            target_id=return_obj.id,
                            target_code=return_obj.return_code,
                            target_name=None,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="采购入库创建采购退货单",
                        ),
                        created_by=created_by,
                    )
            except Exception as e:
                logger.warning("建立采购入库→采购退货 单据关联失败: %s", e)

        await sync_purchase_orders_after_purchase_return(tenant_id, int(return_obj.id))
        return await self.get_purchase_return_by_id(tenant_id, return_obj.id)

    async def pull_from_purchase_order(
        self,
        tenant_id: int,
        purchase_order_id: int,
        created_by: int,
        warehouse_id: int,
        warehouse_name: Optional[str] = None,
        return_quantities: Optional[Dict[int, float]] = None,
    ) -> PurchaseReturnResponse:
        """从采购订单下推生成采购退货单。"""
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
        from apps.kuaizhizao.schemas.warehouse import PurchaseReturnItemCreate

        purchase_order = await PurchaseOrder.get_or_none(tenant_id=tenant_id, id=purchase_order_id)
        if not purchase_order:
            raise NotFoundError(f"采购订单不存在: {purchase_order_id}")

        order_items = await PurchaseOrderItem.filter(tenant_id=tenant_id, order_id=purchase_order_id).all()
        has_received = any(float(item.received_quantity or 0) > 0 for item in order_items)
        from apps.kuaizhizao.models.purchase_return import PurchaseReturn
        from apps.kuaizhizao.models.purchase_return_item import PurchaseReturnItem
        from apps.kuaizhizao.services.document_action_policy.enricher import _purchase_order_returnable_by_ids
        from apps.kuaizhizao.services.document_action_policy.purchase_order import assert_purchase_order_capability

        returnable_map = await _purchase_order_returnable_by_ids(tenant_id, [purchase_order_id])
        assert_purchase_order_capability(
            purchase_order,
            "push_purchase_return",
            has_items=bool(order_items),
            has_received=has_received,
            has_returnable=returnable_map.get(purchase_order_id, False),
        )

        if not order_items:
            raise BusinessLogicError("采购订单没有明细，无法下推采购退货单")

        returned_by_item = await returned_qty_by_purchase_order_item_ids(
            tenant_id,
            [int(item.id) for item in order_items],
        )
        inbound_by_item = await _list_inbound_batches_by_po_item_ids(
            tenant_id,
            [int(item.id) for item in order_items],
        )
        from apps.master_data.models.material import Material

        material_ids = {
            int(i.material_id) for i in order_items if i.material_id is not None and int(i.material_id) > 0
        }
        materials = await Material.filter(
            tenant_id=tenant_id,
            id__in=list(material_ids),
            deleted_at__isnull=True,
        ).all() if material_ids else []
        material_by_id = {int(m.id): m for m in materials}
        batch_mgmt_enabled = await _warehouse_batch_management_enabled(tenant_id)

        return_quantities = _coerce_id_float_map(return_quantities)
        qty_keys = set(return_quantities.keys()) if return_quantities else None

        return_items: List[PurchaseReturnItemCreate] = []
        for item in order_items:
            item_id = int(item.id)
            if qty_keys is not None and item_id not in qty_keys:
                continue
            received_qty = Decimal(str(item.received_quantity or 0))
            if received_qty <= 0:
                continue
            returned_qty = Decimal(str(returned_by_item.get(item_id, 0.0)))
            max_return_qty = received_qty - returned_qty
            if max_return_qty <= 0:
                continue
            if return_quantities and item_id in return_quantities:
                selected_qty = Decimal(str(return_quantities[item_id]))
            else:
                selected_qty = max_return_qty
            if selected_qty <= 0:
                continue
            if selected_qty > max_return_qty:
                raise BusinessLogicError(
                    f"物料 {item.material_code or item.material_name} 的退货数量不能超过可退数量 {max_return_qty}"
                )
            unit_price = Decimal(str(item.unit_price or 0))
            total_amount = selected_qty * unit_price
            material = material_by_id.get(int(item.material_id or 0))
            requires_batch = bool(
                batch_mgmt_enabled and material and getattr(material, "batch_managed", False)
            )
            inbound_batches = inbound_by_item.get(int(item.id), [])
            batch_number: Optional[str] = None
            for row in inbound_batches:
                candidate = str(row.get("batch_number") or "").strip()
                if candidate:
                    batch_number = candidate
                    break
            if requires_batch and not batch_number:
                label = item.material_name or item.material_code or str(item.id)
                raise ValidationError(
                    f"采购退货失败：物料 {label} 启用了批号管理，请选择原入库批号"
                )
            inbound_link = _resolve_inbound_link_for_batch(inbound_batches, batch_number)
            purchase_receipt_item_id = _optional_positive_int(
                inbound_link.get("purchase_receipt_item_id") if inbound_link else None
            )
            return_items.append(
                PurchaseReturnItemCreate(
                    purchase_order_item_id=int(item.id),
                    purchase_receipt_item_id=purchase_receipt_item_id,
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=item.material_spec,
                    material_unit=item.unit,
                    return_quantity=float(selected_qty),
                    unit_price=float(unit_price),
                    total_amount=float(total_amount),
                    batch_number=batch_number,
                    status="待退货",
                )
            )

        if not return_items:
            raise BusinessLogicError("没有可退货的明细")

        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        header_receipt_ids: set[int] = set()
        for ri in return_items:
            if ri.purchase_receipt_item_id:
                pr_item = await PurchaseReceiptItem.get_or_none(
                    tenant_id=tenant_id, id=int(ri.purchase_receipt_item_id)
                )
                if pr_item and pr_item.receipt_id:
                    header_receipt_ids.add(int(pr_item.receipt_id))
        primary_receipt_id = sorted(header_receipt_ids)[0] if len(header_receipt_ids) == 1 else None
        primary_receipt_code = None
        if primary_receipt_id:
            receipt_row = await PurchaseReceipt.get_or_none(
                tenant_id=tenant_id, id=primary_receipt_id, deleted_at__isnull=True
            )
            primary_receipt_code = getattr(receipt_row, "receipt_code", None) if receipt_row else None

        return_data = PurchaseReturnCreate(
            purchase_order_id=purchase_order.id,
            purchase_order_code=purchase_order.order_code,
            purchase_receipt_id=primary_receipt_id,
            purchase_receipt_code=primary_receipt_code,
            supplier_id=purchase_order.supplier_id,
            supplier_name=purchase_order.supplier_name,
            department_id=getattr(purchase_order, "department_id", None),
            department_name=getattr(purchase_order, "department_name", None),
            warehouse_id=warehouse_id,
            warehouse_name=await _resolve_warehouse_name_by_id(tenant_id, warehouse_id, warehouse_name),
            status="待退货",
            return_reason="订单退货",
            notes=f"从采购订单 {purchase_order.order_code} 下推生成",
            items=return_items,
        )
        created = await self.create_purchase_return(tenant_id=tenant_id, return_data=return_data, created_by=created_by)

        try:
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            await DocumentRelationNewService().create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="purchase_order",
                    source_id=purchase_order.id,
                    source_code=purchase_order.order_code,
                    target_type="purchase_return",
                    target_id=created.id,
                    target_code=created.return_code,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="采购订单下推采购退货单",
                ),
                created_by=created_by,
            )
        except Exception as rel_err:
            logger.warning("建立采购订单→采购退货关联失败: %s", rel_err)

        return created

    async def get_purchase_receipt_return_preview(
        self,
        tenant_id: int,
        purchase_receipt_id: int,
    ):
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
        from apps.kuaizhizao.schemas.warehouse import (
            InboundCreatePreviewLine,
            PurchaseReceiptReturnPreviewResponse,
        )

        receipt = await PurchaseReceipt.get_or_none(
            tenant_id=tenant_id,
            id=purchase_receipt_id,
            deleted_at__isnull=True,
        )
        if not receipt:
            raise NotFoundError(f"采购入库单不存在: {purchase_receipt_id}")
        status = str(receipt.status or "").strip()
        if status in _PURCHASE_RECEIPT_VOID_STATUSES:
            raise BusinessLogicError("已作废的采购入库单不可创建采购退货单")
        if status not in _PURCHASE_RECEIPT_CONFIRMED_STATUSES:
            raise BusinessLogicError("仅已入库的采购入库单可创建采购退货单")

        receipt_items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id=purchase_receipt_id,
        ).order_by("id")
        if not receipt_items:
            raise BusinessLogicError("采购入库单没有明细，无法预览退货明细")

        await _hydrate_item_material_snapshot(tenant_id, receipt_items)
        returned_by_item = await returned_qty_by_purchase_receipt_item_ids(
            tenant_id, [int(i.id) for i in receipt_items]
        )

        lines: List[InboundCreatePreviewLine] = []
        for item in receipt_items:
            received = float(item.receipt_quantity or 0)
            if received <= 0:
                continue
            returned = float(returned_by_item.get(int(item.id), 0.0))
            pending = max(0.0, received - returned)
            if pending <= 0:
                continue
            batch = str(getattr(item, "batch_number", None) or "").strip() or None
            lines.append(
                InboundCreatePreviewLine(
                    purchase_receipt_item_id=int(item.id),
                    purchase_order_item_id=_optional_positive_int(item.purchase_order_item_id),
                    material_id=int(item.material_id),
                    material_code=item.material_code or "",
                    material_name=item.material_name or "",
                    material_spec=item.material_spec,
                    material_unit=item.material_unit or "个",
                    source_doc_quantity=received,
                    source_received_quantity=returned,
                    source_pending_quantity=pending,
                    return_quantity=pending,
                    unit_price=float(item.unit_price or 0),
                    batch_number=batch,
                    outbound_batch_options=[batch] if batch else [],
                )
            )

        message = None
        if not lines:
            message = "该采购入库单没有可退货的明细（需有入库数量且未全部退完）"

        return PurchaseReceiptReturnPreviewResponse(
            purchase_receipt_id=purchase_receipt_id,
            purchase_receipt_code=receipt.receipt_code or str(purchase_receipt_id),
            supplier_id=receipt.supplier_id,
            supplier_name=receipt.supplier_name,
            department_id=getattr(receipt, "department_id", None),
            department_name=getattr(receipt, "department_name", None),
            warehouse_id=receipt.warehouse_id,
            warehouse_name=receipt.warehouse_name,
            purchase_order_id=receipt.purchase_order_id,
            purchase_order_code=receipt.purchase_order_code,
            lines=lines,
            message=message,
        )

    async def pull_from_purchase_receipt(
        self,
        tenant_id: int,
        purchase_receipt_id: int,
        created_by: int,
        warehouse_id: int,
        warehouse_name: Optional[str] = None,
        return_quantities: Optional[Dict[int, float]] = None,
    ) -> PurchaseReturnResponse:
        """从采购入库单下推生成采购退货单。"""
        from apps.kuaizhizao.schemas.warehouse import PurchaseReturnItemCreate

        preview = await self.get_purchase_receipt_return_preview(
            tenant_id=tenant_id,
            purchase_receipt_id=purchase_receipt_id,
        )
        returnable_by_item_id = {
            int(line.purchase_receipt_item_id): Decimal(str(line.source_pending_quantity or 0))
            for line in preview.lines
            if line.purchase_receipt_item_id is not None
        }
        line_by_item_id = {
            int(line.purchase_receipt_item_id): line
            for line in preview.lines
            if line.purchase_receipt_item_id is not None
        }

        return_quantities = _coerce_id_float_map(return_quantities)
        qty_keys = set(return_quantities.keys()) if return_quantities else None
        return_items: List[PurchaseReturnItemCreate] = []
        for item_id, returnable_qty in returnable_by_item_id.items():
            if qty_keys is not None and item_id not in qty_keys:
                continue
            if returnable_qty <= 0:
                continue
            if return_quantities and item_id in return_quantities:
                selected_qty = Decimal(str(return_quantities[item_id]))
            else:
                selected_qty = returnable_qty
            if selected_qty <= 0:
                continue
            if selected_qty > returnable_qty:
                line = line_by_item_id.get(item_id)
                label = (line.material_code or line.material_name) if line else str(item_id)
                raise BusinessLogicError(
                    f"物料 {label} 的退货数量不能超过可退数量 {returnable_qty}"
                )
            line = line_by_item_id[item_id]
            batch_number = str(line.batch_number or "").strip() or None
            unit_price = Decimal(str(line.unit_price or 0))
            total_amount = selected_qty * unit_price
            return_items.append(
                PurchaseReturnItemCreate(
                    purchase_receipt_item_id=item_id,
                    purchase_order_item_id=_optional_positive_int(line.purchase_order_item_id),
                    material_id=line.material_id,
                    material_code=line.material_code,
                    material_name=line.material_name,
                    material_spec=line.material_spec,
                    material_unit=line.material_unit,
                    return_quantity=float(selected_qty),
                    unit_price=float(unit_price),
                    total_amount=float(total_amount),
                    batch_number=batch_number,
                    status="待退货",
                )
            )

        if not return_items:
            raise BusinessLogicError("没有可退货的明细")

        return_data = PurchaseReturnCreate(
            purchase_receipt_id=preview.purchase_receipt_id,
            purchase_receipt_code=preview.purchase_receipt_code,
            purchase_order_id=preview.purchase_order_id,
            purchase_order_code=preview.purchase_order_code,
            supplier_id=preview.supplier_id or 0,
            supplier_name=preview.supplier_name or "",
            department_id=getattr(preview, "department_id", None),
            department_name=getattr(preview, "department_name", None),
            warehouse_id=warehouse_id,
            warehouse_name=await _resolve_warehouse_name_by_id(tenant_id, warehouse_id, warehouse_name),
            status="待退货",
            return_reason="入库退货",
            notes=f"从采购入库单 {preview.purchase_receipt_code} 下推生成",
            items=return_items,
        )
        return await self.create_purchase_return(
            tenant_id=tenant_id,
            return_data=return_data,
            created_by=created_by,
        )

    async def push_purchase_return_open_by_receipt_ids(
        self,
        tenant_id: int,
        receipt_ids: List[int],
    ) -> Dict[int, bool]:
        """采购入库单是否存在可下推采购退货的明细。"""
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem

        ids = [int(i) for i in receipt_ids if int(i) > 0]
        result: Dict[int, bool] = {i: False for i in ids}
        if not ids:
            return result

        receipts = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            id__in=ids,
            deleted_at__isnull=True,
        ).only("id", "status")
        posted_ids = [
            int(r.id)
            for r in receipts
            if str(r.status or "").strip() in _PURCHASE_RECEIPT_CONFIRMED_STATUSES
        ]
        if not posted_ids:
            return result

        items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id__in=posted_ids,
        ).only("id", "receipt_id", "receipt_quantity")
        if not items:
            return result

        returned_by_item = await returned_qty_by_purchase_receipt_item_ids(
            tenant_id, [int(i.id) for i in items]
        )
        for item in items:
            rid = int(item.receipt_id)
            if rid not in result:
                continue
            received = float(item.receipt_quantity or 0)
            if received <= 0:
                continue
            returned = float(returned_by_item.get(int(item.id), 0.0))
            if received - returned > 0:
                result[rid] = True
        return result

    async def list_purchase_receipt_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        purchase_receipt_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口采购入库行：已入库且未退完的明细。"""
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter

        receipt_query = PurchaseReceipt.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if purchase_receipt_id is not None:
            receipt_query = receipt_query.filter(id=int(purchase_receipt_id))
        receipt_query = apply_pull_query_document_date_filter(
            receipt_query,
            field="receipt_time",
            kind="datetime",
            date_from=date_from,
            date_to=date_to,
        )
        receipts = await receipt_query.only(
            "id",
            "receipt_code",
            "status",
            "supplier_id",
            "supplier_name",
            "warehouse_id",
            "warehouse_name",
            "purchase_order_id",
            "purchase_order_code",
            "receipt_time",
        )
        receipt_by_id = {int(row.id): row for row in receipts}
        if not receipt_by_id:
            return {"data": [], "total": 0}

        items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            receipt_id__in=list(receipt_by_id.keys()),
        ).all()
        await _hydrate_item_material_snapshot(tenant_id, items)
        returned_by_item = await returned_qty_by_purchase_receipt_item_ids(
            tenant_id, [int(item.id) for item in items]
        )
        batch_mgmt_enabled = await _warehouse_batch_management_enabled(tenant_id)
        from apps.master_data.models.material import Material

        material_ids = {
            int(i.material_id) for i in items if i.material_id is not None and int(i.material_id) > 0
        }
        materials = await Material.filter(
            tenant_id=tenant_id,
            id__in=list(material_ids),
            deleted_at__isnull=True,
        ).all() if material_ids else []
        material_by_id = {int(m.id): m for m in materials}

        kw = (keyword or "").strip().lower()
        lines: List[Dict[str, Any]] = []
        for item in items:
            receipt = receipt_by_id.get(int(item.receipt_id))
            if not receipt:
                continue
            received = float(item.receipt_quantity or 0)
            if received <= 0:
                continue
            pushed = returned_by_item.get(int(item.id), 0.0)
            remaining = max(0.0, received - pushed)
            status = str(receipt.status or "").strip()
            selectable = (
                status not in _PURCHASE_RECEIPT_VOID_STATUSES
                and status in _PURCHASE_RECEIPT_CONFIRMED_STATUSES
                and bool(receipt.supplier_id)
                and remaining > 0
            )
            if pullable_only and not selectable:
                continue
            material_code = str(item.material_code or "").strip()
            material_name = str(item.material_name or "").strip()
            material_spec = str(item.material_spec or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            material = material_by_id.get(int(item.material_id or 0))
            requires_batch = bool(
                batch_mgmt_enabled and material and getattr(material, "batch_managed", False)
            )
            batch = str(getattr(item, "batch_number", None) or "").strip() or None
            document_date = (
                str(receipt.receipt_time or "")[:10] if receipt.receipt_time else None
            )
            lines.append(
                {
                    "id": int(item.id),
                    "purchase_receipt_id": int(item.receipt_id),
                    "receipt_code": receipt.receipt_code,
                    "purchase_order_id": receipt.purchase_order_id,
                    "purchase_order_code": receipt.purchase_order_code,
                    "supplier_id": receipt.supplier_id,
                    "supplier_name": receipt.supplier_name,
                    "warehouse_id": receipt.warehouse_id,
                    "warehouse_name": receipt.warehouse_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.material_unit or "个",
                    "suggested_quantity": received,
                    "pushed_quantity": pushed,
                    "remaining_quantity": remaining,
                    "suggested_batch_number": batch,
                    "requires_batch_number": requires_batch,
                    "required_date": document_date,
                    "document_date": document_date,
                    "location_id": int(item.location_id)
                    if getattr(item, "location_id", None) is not None and int(item.location_id) > 0
                    else None,
                    "suggested_location_code": str(getattr(item, "location_code", None) or "").strip()
                    or None,
                }
            )
        lines.sort(
            key=lambda r: (
                str(r.get("receipt_code") or ""),
                str(r.get("material_code") or ""),
                int(r.get("id") or 0),
            )
        )
        lines.sort(key=lambda r: str(r.get("document_date") or ""), reverse=True)
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_purchase_returns_from_purchase_receipt_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
        *,
        line_batches: Optional[Dict[int, str]] = None,
        line_warehouses: Optional[Dict[int, int]] = None,
        line_quantities: Optional[Dict[int, float]] = None,
        line_location_codes: Optional[Dict[int, str]] = None,
    ) -> Dict[str, Any]:
        """按采购入库行 id 建采购退货单；同一入库单合并一张。"""
        from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
        from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.schemas.warehouse import PurchaseReturnItemCreate
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.kuaizhizao.utils.warehouse_resolver import resolve_inbound_warehouse_for_purchase_push

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可退货采购入库明细")

        items = await PurchaseReceiptItem.filter(
            tenant_id=tenant_id,
            id__in=selected_ids,
        ).all()
        if len(items) != len(set(selected_ids)):
            raise NotFoundError("部分采购入库明细不存在")

        receipt_ids = sorted({int(i.receipt_id) for i in items})
        receipts = await PurchaseReceipt.filter(
            tenant_id=tenant_id,
            id__in=receipt_ids,
            deleted_at__isnull=True,
        ).all()
        receipt_by_id = {int(r.id): r for r in receipts}
        if len(receipt_by_id) != len(receipt_ids):
            raise NotFoundError("部分采购入库单不存在")

        returned_by_item = await returned_qty_by_purchase_receipt_item_ids(
            tenant_id, selected_ids
        )
        batch_mgmt_enabled = await _warehouse_batch_management_enabled(tenant_id)
        from apps.master_data.models.material import Material

        material_ids = {int(i.material_id) for i in items if i.material_id}
        materials = await Material.filter(
            tenant_id=tenant_id,
            id__in=list(material_ids),
            deleted_at__isnull=True,
        ).all() if material_ids else []
        material_by_id = {int(m.id): m for m in materials}

        line_batch_map = line_batches or {}
        line_wh_map = line_warehouses or {}
        line_qty_map = _coerce_id_float_map(line_quantities) or {}
        line_loc_code_map = _coerce_id_str_map(line_location_codes) or {}

        groups: Dict[int, List[PurchaseReceiptItem]] = {}
        for item in items:
            groups.setdefault(int(item.receipt_id), []).append(item)

        returns_out: List[Dict[str, Any]] = []
        for receipt_id, group_items in groups.items():
            receipt = receipt_by_id[int(receipt_id)]
            status = str(receipt.status or "").strip()
            if status in _PURCHASE_RECEIPT_VOID_STATUSES:
                raise BusinessLogicError(f"采购入库单 {receipt.receipt_code} 已作废，无法退货")
            if status not in _PURCHASE_RECEIPT_CONFIRMED_STATUSES:
                raise BusinessLogicError(f"采购入库单 {receipt.receipt_code} 尚未入库，无法退货")

            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            return_items: List[PurchaseReturnItemCreate] = []
            for item in group_items:
                received = float(item.receipt_quantity or 0)
                returned = float(returned_by_item.get(int(item.id), 0.0))
                max_qty = max(0.0, received - returned)
                if max_qty <= 0:
                    continue
                item_id = int(item.id)
                if line_qty_map and item_id in line_qty_map:
                    qty = float(line_qty_map[item_id])
                else:
                    qty = max_qty
                if qty <= 0:
                    continue
                if qty > max_qty:
                    material_label = str(item.material_code or item.material_name or item.id)
                    raise BusinessLogicError(
                        f"物料 {material_label} 的退货数量不能超过可退数量 {max_qty}"
                    )
                material_label = str(item.material_code or item.material_name or item.id)
                explicit_wh = line_wh_map.get(int(item.id))
                try:
                    line_wh_id, line_wh_name = await resolve_inbound_warehouse_for_purchase_push(
                        tenant_id,
                        material_id=int(item.material_id),
                        explicit_warehouse_id=explicit_wh or receipt.warehouse_id,
                    )
                except ValidationError as err:
                    if explicit_wh is None and receipt.warehouse_id is None:
                        raise ValidationError(
                            f"请为物料 {material_label} 选择退货仓库"
                        ) from err
                    raise
                if not line_wh_name:
                    line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id)
                if header_wh_id is None:
                    header_wh_id = int(line_wh_id)
                    header_wh_name = line_wh_name

                material = material_by_id.get(int(item.material_id))
                requires_batch = bool(
                    batch_mgmt_enabled and material and getattr(material, "batch_managed", False)
                )
                batch = str(line_batch_map.get(int(item.id), "") or "").strip() or None
                if not batch:
                    batch = str(getattr(item, "batch_number", None) or "").strip() or None
                if requires_batch and not batch:
                    raise ValidationError(
                        f"采购退货失败：物料 {material_label} 启用了批号管理，请选择原入库批号"
                    )

                unit_price = float(item.unit_price or 0)
                loc_id = getattr(item, "location_id", None)
                loc_code = str(getattr(item, "location_code", None) or "").strip() or None
                override_code = line_loc_code_map.get(item_id)
                if override_code:
                    loc_code = str(override_code or "").strip() or None
                    loc_id = None
                resolved_loc_id, resolved_loc_code = await _resolve_line_location_pair(
                    tenant_id,
                    int(line_wh_id),
                    loc_id,
                    loc_code,
                )
                return_items.append(
                    PurchaseReturnItemCreate(
                        purchase_receipt_item_id=int(item.id),
                        purchase_order_item_id=_optional_positive_int(item.purchase_order_item_id),
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        material_unit=item.material_unit or "个",
                        return_quantity=qty,
                        unit_price=unit_price,
                        total_amount=qty * unit_price,
                        batch_number=batch,
                        location_id=resolved_loc_id,
                        location_code=resolved_loc_code,
                        status="待退货",
                    )
                )

            if not return_items or header_wh_id is None:
                continue

            created = await self.create_purchase_return(
                tenant_id=tenant_id,
                return_data=PurchaseReturnCreate(
                    purchase_receipt_id=receipt.id,
                    purchase_receipt_code=receipt.receipt_code,
                    purchase_order_id=receipt.purchase_order_id,
                    purchase_order_code=receipt.purchase_order_code,
                    supplier_id=receipt.supplier_id,
                    supplier_name=receipt.supplier_name,
                    department_id=getattr(receipt, "department_id", None),
                    department_name=getattr(receipt, "department_name", None),
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name
                    or await _resolve_warehouse_name_by_id(tenant_id, header_wh_id),
                    status="待退货",
                    return_reason="入库退货",
                    notes=f"从采购入库单 {receipt.receipt_code} 下推生成",
                    items=return_items,
                ),
                created_by=created_by,
            )
            returns_out.append(
                {
                    "return_id": created.id,
                    "return_code": created.return_code,
                }
            )

        if not returns_out:
            raise BusinessLogicError("所选明细无法生成采购退货单")
        first = returns_out[0]
        msg = (
            f"转单成功，共生成 {len(returns_out)} 张采购退货单"
            if len(returns_out) > 1
            else "采购退货单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "return_id": first["return_id"],
            "return_code": first["return_code"],
            "returns": returns_out,
        }

    async def list_purchase_return_pull_lines(
        self,
        tenant_id: int,
        *,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        order_id: Optional[int] = None,
        pullable_only: bool = True,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
    ) -> Dict[str, Any]:
        """开口采购订单行：已入库且未退完的明细。"""
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            derive_purchase_order_capabilities,
        )
        from apps.kuaizhizao.utils.pull_query_date_filter import apply_pull_query_document_date_filter
        from apps.master_data.models.material import Material

        po_query = PurchaseOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if order_id is not None:
            po_query = po_query.filter(id=int(order_id))
        po_query = apply_pull_query_document_date_filter(
            po_query, field="order_date", date_from=date_from, date_to=date_to
        )
        orders = await po_query.only(
            "id", "order_code", "status", "review_status", "supplier_id", "supplier_name", "order_date"
        )
        order_by_id = {int(o.id): o for o in orders}
        if not order_by_id:
            return {"data": [], "total": 0}

        items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id, order_id__in=list(order_by_id.keys())
        ).all()
        returned_by_item = await returned_qty_by_purchase_order_item_ids(
            tenant_id, [int(item.id) for item in items]
        )
        kw = (keyword or "").strip().lower()
        candidate_items: List[PurchaseOrderItem] = []
        for item in items:
            order = order_by_id.get(int(item.order_id))
            if not order:
                continue
            received = float(item.received_quantity or 0)
            if received <= 0:
                continue
            pushed = returned_by_item.get(int(item.id), 0.0)
            remaining = max(0.0, received - pushed)
            can_push = derive_purchase_order_capabilities(
                order,
                has_items=True,
                has_received=received > 0,
                has_returnable=remaining > 0,
            ).push_purchase_return.allowed
            selectable = can_push and remaining > 0
            if pullable_only and not selectable:
                continue
            candidate_items.append(item)

        from apps.kuaizhizao.services.purchase_service import PurchaseService

        purchase_svc = PurchaseService()
        material_fallback = await purchase_svc._load_material_fallback_for_po_items(
            tenant_id, candidate_items
        )

        material_ids = {
            int(item.material_id)
            for item in candidate_items
            if item.material_id is not None and int(item.material_id) > 0
        }
        materials = await Material.filter(
            tenant_id=tenant_id,
            id__in=list(material_ids),
            deleted_at__isnull=True,
        ).all() if material_ids else []
        material_by_id = {int(m.id): m for m in materials}
        from apps.master_data.services.material_service import (
            resolve_primary_default_warehouse_from_material,
        )

        default_wh_by_material: Dict[int, tuple[Optional[int], Optional[str]]] = {}
        for mid in material_ids:
            material_wh = await resolve_primary_default_warehouse_from_material(
                tenant_id, material_id=mid
            )
            if material_wh and material_wh[0]:
                default_wh_by_material[mid] = (int(material_wh[0]), material_wh[1])
            else:
                default_wh_by_material[mid] = (None, None)
        batch_mgmt_enabled = await _warehouse_batch_management_enabled(tenant_id)
        inbound_by_item = await _list_inbound_batches_by_po_item_ids(
            tenant_id,
            [int(item.id) for item in candidate_items],
        )

        lines: List[Dict[str, Any]] = []
        for item in candidate_items:
            order = order_by_id[int(item.order_id)]
            received = float(item.received_quantity or 0)
            pushed = returned_by_item.get(int(item.id), 0.0)
            remaining = max(0.0, received - pushed)
            material = material_by_id.get(int(item.material_id or 0))
            material_code, material_name = purchase_svc._resolve_po_item_material_display(
                item, material_fallback
            )
            material_spec = str(item.material_spec or "").strip()
            if not material_spec and material:
                material_spec = str(getattr(material, "specification", None) or "").strip()
            if kw:
                haystack = " ".join([material_code, material_name, material_spec]).lower()
                if kw not in haystack:
                    continue
            requires_batch = bool(
                batch_mgmt_enabled and material and getattr(material, "batch_managed", False)
            )
            inbound_batches = inbound_by_item.get(int(item.id), [])
            batch_options = [
                {
                    "batch_number": str(row.get("batch_number") or "").strip(),
                    "purchase_receipt_item_id": row.get("purchase_receipt_item_id"),
                    "receipt_quantity": row.get("receipt_quantity"),
                }
                for row in inbound_batches
                if str(row.get("batch_number") or "").strip()
            ]
            suggested_batch = batch_options[0]["batch_number"] if batch_options else None
            mid = int(item.material_id) if item.material_id else 0
            line_wh_id, line_wh_name = default_wh_by_material.get(mid, (None, None))
            order_date = getattr(order, "order_date", None)
            document_date = str(order_date)[:10] if order_date else None
            lines.append(
                {
                    "id": int(item.id),
                    "order_id": int(item.order_id),
                    "order_code": order.order_code,
                    "document_date": document_date,
                    "order_date": document_date,
                    "supplier_id": order.supplier_id,
                    "supplier_name": order.supplier_name,
                    "material_id": item.material_id,
                    "material_code": material_code,
                    "material_name": material_name,
                    "material_spec": material_spec or None,
                    "unit": item.unit or "件",
                    "suggested_quantity": received,
                    "pushed_quantity": pushed,
                    "remaining_quantity": remaining,
                    "required_date": str(item.required_date) if item.required_date else None,
                    "requires_batch_number": requires_batch,
                    "suggested_batch_number": suggested_batch,
                    "available_batches": batch_options,
                    "warehouse_id": line_wh_id,
                    "warehouse_name": line_wh_name,
                }
            )
        lines.sort(key=lambda r: str(r.get("document_date") or ""), reverse=True)
        return {"data": lines[skip : skip + limit], "total": len(lines)}

    async def create_purchase_returns_from_po_items(
        self,
        tenant_id: int,
        item_ids: List[int],
        created_by: int,
        *,
        line_batches: Optional[Dict[int, str]] = None,
        line_warehouses: Optional[Dict[int, int]] = None,
        line_location_codes: Optional[Dict[int, str]] = None,
    ) -> Dict[str, Any]:
        """按采购订单行 id 建采购退货单，可跨多张订单；同供应商合并一张。

        line_warehouses: 行级退货仓库 {purchase_order_item_id: warehouse_id}；
        未传时回落物料默认仓，再回落租户可用仓（与采购入库快捷取单一致）。
        """
        from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
        from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate
        from apps.kuaizhizao.services.document_action_policy.purchase_order import (
            assert_purchase_order_capability,
        )
        from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
        from apps.master_data.models.material import Material
        from apps.kuaizhizao.utils.warehouse_resolver import resolve_inbound_warehouse_for_purchase_push

        selected_ids = [int(v) for v in item_ids if v is not None]
        if not selected_ids:
            raise BusinessLogicError("请至少选择一条可退货采购订单明细")
        line_wh_map: Dict[int, int] = {}
        if line_warehouses:
            for k, v in line_warehouses.items():
                try:
                    item_key = int(k)
                    wh_val = int(v)
                except (TypeError, ValueError):
                    continue
                if item_key > 0 and wh_val > 0:
                    line_wh_map[item_key] = wh_val
        items = await PurchaseOrderItem.filter(tenant_id=tenant_id, id__in=selected_ids).all()
        if not items:
            raise BusinessLogicError("没有可退货的采购订单行")
        order_ids = sorted({int(i.order_id) for i in items})
        orders = await PurchaseOrder.filter(
            tenant_id=tenant_id, id__in=order_ids, deleted_at__isnull=True
        ).all()
        order_by_id = {int(o.id): o for o in orders}
        if len(order_by_id) != len(order_ids):
            raise NotFoundError("采购订单不存在")
        returned_by_item = await returned_qty_by_purchase_order_item_ids(tenant_id, selected_ids)
        line_batch_map = _coerce_id_str_map(line_batches) or {}
        line_loc_code_map = _coerce_id_str_map(line_location_codes) or {}
        inbound_by_item = await _list_inbound_batches_by_po_item_ids(tenant_id, selected_ids)
        material_ids = {
            int(i.material_id) for i in items if i.material_id is not None and int(i.material_id) > 0
        }
        materials = await Material.filter(
            tenant_id=tenant_id,
            id__in=list(material_ids),
            deleted_at__isnull=True,
        ).all() if material_ids else []
        material_by_id = {int(m.id): m for m in materials}
        batch_mgmt_enabled = await _warehouse_batch_management_enabled(tenant_id)

        def _max_return_qty(po_item: PurchaseOrderItem) -> float:
            received = float(po_item.received_quantity or 0)
            returned = returned_by_item.get(int(po_item.id), 0.0)
            return max(0.0, received - returned)

        for order in orders:
            order_items = [i for i in items if int(i.order_id) == int(order.id)]
            has_received = any(float(i.received_quantity or 0) > 0 for i in order_items)
            has_returnable = any(_max_return_qty(i) > 0 for i in order_items)
            assert_purchase_order_capability(
                order,
                "push_purchase_return",
                has_items=True,
                has_received=has_received,
                has_returnable=has_returnable,
            )

        groups: Dict[int, List[PurchaseOrderItem]] = {}
        for item in items:
            groups.setdefault(int(order_by_id[int(item.order_id)].supplier_id or 0), []).append(item)

        returns_out: List[Dict[str, Any]] = []
        for _sid, group_items in groups.items():
            source_order_ids = sorted({int(i.order_id) for i in group_items})
            primary = order_by_id[source_order_ids[0]]
            source_codes = " ".join(order_by_id[oid].order_code for oid in source_order_ids)
            header_wh_id: Optional[int] = None
            header_wh_name: Optional[str] = None
            header_receipt_ids: set[int] = set()
            return_items: List[PurchaseReturnItemCreate] = []
            for item in group_items:
                qty = _max_return_qty(item)
                if qty <= 0:
                    continue
                if not item.material_id:
                    raise ValidationError("采购订单存在缺失物料ID的明细，无法下推采购退货")
                try:
                    unit_price = float(item.unit_price or 0)
                except (TypeError, ValueError):
                    raise ValidationError(
                        f"物料 {item.material_code or item.material_name or item.id} 的单价无效，无法下推采购退货"
                    )
                material_label = str(item.material_code or item.material_name or item.id)
                explicit_wh = line_wh_map.get(int(item.id))
                try:
                    line_wh_id, line_wh_name = await resolve_inbound_warehouse_for_purchase_push(
                        tenant_id,
                        material_id=int(item.material_id),
                        explicit_warehouse_id=explicit_wh,
                    )
                except ValidationError as err:
                    if explicit_wh is None:
                        raise ValidationError(
                            f"请为物料 {material_label} 选择退货仓库"
                        ) from err
                    raise
                if not line_wh_name:
                    line_wh_name = await _resolve_warehouse_name_by_id(tenant_id, line_wh_id)
                if header_wh_id is None:
                    header_wh_id = int(line_wh_id)
                    header_wh_name = line_wh_name

                material = material_by_id.get(int(item.material_id))
                requires_batch = bool(
                    batch_mgmt_enabled and material and getattr(material, "batch_managed", False)
                )
                inbound_batches = inbound_by_item.get(int(item.id), [])
                requested_batch = str(line_batch_map.get(int(item.id), "") or "").strip() or None
                if not requested_batch:
                    for row in inbound_batches:
                        candidate = str(row.get("batch_number") or "").strip()
                        if candidate:
                            requested_batch = candidate
                            break
                inbound_link = _resolve_inbound_link_for_batch(inbound_batches, requested_batch)
                if requires_batch:
                    if not requested_batch:
                        label = item.material_name or item.material_code or str(item.id)
                        raise ValidationError(
                            f"采购退货失败：物料 {label} 启用了批号管理，请选择原入库批号"
                        )
                    if requested_batch and inbound_batches and inbound_link is None:
                        label = item.material_name or item.material_code or str(item.id)
                        raise ValidationError(
                            f"采购退货失败：物料 {label} 批号 {requested_batch} 不在原入库批次中"
                        )
                purchase_receipt_item_id = _optional_positive_int(
                    inbound_link.get("purchase_receipt_item_id") if inbound_link else None
                )
                item_receipt_id = _optional_positive_int(
                    inbound_link.get("purchase_receipt_id") if inbound_link else None
                )
                if item_receipt_id:
                    header_receipt_ids.add(item_receipt_id)

                loc_id = None
                loc_code = None
                override_code = line_loc_code_map.get(int(item.id))
                if override_code:
                    loc_code = str(override_code or "").strip() or None
                elif inbound_link:
                    loc_id = inbound_link.get("location_id")
                    loc_code = inbound_link.get("location_code")
                resolved_loc_id, resolved_loc_code = await _resolve_line_location_pair(
                    tenant_id,
                    int(line_wh_id),
                    loc_id,
                    loc_code,
                )

                return_items.append(
                    PurchaseReturnItemCreate(
                        purchase_order_item_id=int(item.id),
                        purchase_receipt_item_id=purchase_receipt_item_id,
                        material_id=item.material_id,
                        material_code=item.material_code,
                        material_name=item.material_name,
                        material_spec=item.material_spec,
                        material_unit=item.unit or "件",
                        return_quantity=qty,
                        unit_price=unit_price,
                        total_amount=qty * unit_price,
                        batch_number=requested_batch,
                        location_id=resolved_loc_id,
                        location_code=resolved_loc_code,
                        status="待退货",
                    )
                )
            if not return_items or header_wh_id is None:
                continue
            primary_receipt_id = (
                sorted(header_receipt_ids)[0] if len(header_receipt_ids) == 1 else None
            )
            primary_receipt_code = None
            if primary_receipt_id:
                receipt_row = await PurchaseReceipt.get_or_none(
                    tenant_id=tenant_id, id=primary_receipt_id, deleted_at__isnull=True
                )
                primary_receipt_code = getattr(receipt_row, "receipt_code", None) if receipt_row else None
            created = await self.create_purchase_return(
                tenant_id=tenant_id,
                return_data=PurchaseReturnCreate(
                    purchase_order_id=primary.id,
                    purchase_order_code=primary.order_code,
                    purchase_receipt_id=primary_receipt_id,
                    purchase_receipt_code=primary_receipt_code,
                    supplier_id=primary.supplier_id,
                    supplier_name=primary.supplier_name,
                    department_id=getattr(primary, "department_id", None),
                    department_name=getattr(primary, "department_name", None),
                    warehouse_id=header_wh_id,
                    warehouse_name=header_wh_name or await _resolve_warehouse_name_by_id(
                        tenant_id, header_wh_id
                    ),
                    status="待退货",
                    return_reason="订单退货",
                    notes=f"从采购订单 {source_codes} 下推生成",
                    items=return_items,
                ),
                created_by=created_by,
            )
            for oid in source_order_ids:
                source = order_by_id[oid]
                try:
                    await DocumentRelationNewService().create_relation(
                        tenant_id=tenant_id,
                        relation_data=DocumentRelationCreate(
                            source_type="purchase_order",
                            source_id=source.id,
                            source_code=source.order_code,
                            target_type="purchase_return",
                            target_id=created.id,
                            target_code=created.return_code,
                            relation_type="source",
                            relation_mode="push",
                            relation_desc="采购订单下推采购退货单",
                        ),
                        created_by=created_by,
                    )
                except Exception as rel_err:
                    logger.warning("建立采购订单→采购退货关联失败: %s", rel_err)
            returns_out.append(
                {
                    "return_id": created.id,
                    "return_code": created.return_code,
                }
            )

        if not returns_out:
            raise BusinessLogicError("所选明细无法生成采购退货单")
        first = returns_out[0]
        msg = (
            f"转单成功，共生成 {len(returns_out)} 张采购退货单"
            if len(returns_out) > 1
            else "采购退货单创建成功"
        )
        return {
            "success": True,
            "message": msg,
            "return_id": first["return_id"],
            "return_code": first["return_code"],
            "returns": returns_out,
        }

    async def submit_purchase_return(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
    ) -> PurchaseReturnResponse:
        """内部一键：草稿直接进入待审核或免审通过。页面提交走 commit。"""
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")

        item_count = await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).count()
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        assert_purchase_return_capability(
            return_obj,
            "submit",
            has_items=item_count > 0,
            audit_required=audit_required,
        )
        return await self._enter_purchase_return_review(tenant_id, return_id, submitted_by, return_obj)

    async def commit_purchase_return(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")
        if is_submitted_status(return_obj.review_status):
            return await self.get_purchase_return_by_id(tenant_id, return_id)

        item_count = await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).count()
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        assert_purchase_return_capability(
            return_obj,
            "submit",
            has_items=item_count > 0,
            audit_required=audit_required,
        )
        await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=submitted_by,
        )
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def submit_purchase_return_for_review(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.constants import is_submitted_status

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")
        if not is_submitted_status(return_obj.review_status):
            raise BusinessLogicError("请先提交采购退货单，再提交审核")
        return await self._enter_purchase_return_review(tenant_id, return_id, submitted_by, return_obj)

    async def _enter_purchase_return_review(
        self,
        tenant_id: int,
        return_id: int,
        submitted_by: int,
        return_obj: PurchaseReturn,
    ) -> PurchaseReturnResponse:
        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        review = str(return_obj.review_status or "").strip()
        if review == "待审核":
            from core.services.approval.approval_instance_service import ApprovalInstanceService

            status = await ApprovalInstanceService.get_approval_status(
                tenant_id=tenant_id,
                entity_type="purchase_return",
                entity_id=return_id,
            )
            if status.get("has_flow"):
                return await self.get_purchase_return_by_id(tenant_id, return_id)

        if not audit_required:
            submitter_name = await self.get_user_name(submitted_by)
            await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
                review_status="审核通过",
                reviewer_id=submitted_by,
                reviewer_name=submitter_name,
                review_time=resolve_business_datetime(),
                updated_by=submitted_by,
            )
            return await self.get_purchase_return_by_id(tenant_id, return_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key="purchase_return",
            entity_type="purchase_return",
            entity_id=return_obj.id,
            entity_uuid=str(return_obj.uuid),
            title=f"采购退货审批: {return_obj.return_code}",
            content=f"供应商: {return_obj.supplier_name}, 金额: {return_obj.total_amount}",
        )
        if not instance:
            raise BusinessLogicError(
                "采购退货审核已开启但未找到可用的审批流程，请在配置中心检查 purchase_return 审批流程是否已激活"
            )
        await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status="待审核",
            updated_by=submitted_by,
        )
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(instance):
            return await self.approve_purchase_return(tenant_id, return_id, submitted_by)
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def approve_purchase_return(
        self,
        tenant_id: int,
        return_id: int,
        approver_id: int,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        assert_purchase_return_capability(return_obj, "approve", audit_required=audit_required)

        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="purchase_return",
                entity_id=return_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="采购退货单",
                verb="审核",
            )

        approver_name = await self.get_user_name(approver_id)
        await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status="审核通过",
            reviewer_id=approver_id,
            reviewer_name=approver_name,
            review_time=resolve_business_datetime(),
            updated_by=approver_id,
        )
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def reject_purchase_return(
        self,
        tenant_id: int,
        return_id: int,
        approver_id: int,
        *,
        rejection_reason: Optional[str] = None,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        assert_purchase_return_capability(return_obj, "reject", audit_required=audit_required)

        if audit_required:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="purchase_return",
                entity_id=return_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="采购退货单",
                verb="驳回",
            )

        await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status="审核驳回",
            review_remarks=rejection_reason,
            reviewer_id=approver_id,
            review_time=resolve_business_datetime(),
            updated_by=approver_id,
        )
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def withdraw_purchase_return_submit(
        self,
        tenant_id: int,
        return_id: int,
        operator_id: int,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        assert_purchase_return_capability(return_obj, "withdraw_submit", audit_required=audit_required)

        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status

        if is_submitted_status(return_obj.review_status):
            await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
                review_status="草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=operator_id,
            )
            return await self.get_purchase_return_by_id(tenant_id, return_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        cancelled = await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="purchase_return",
            entity_id=return_id,
            operator_id=operator_id,
        )
        if not cancelled:
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
        await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
            review_status=DocumentStatus.SUBMITTED,
            reviewer_id=None,
            reviewer_name=None,
            review_time=None,
            review_remarks=None,
            updated_by=operator_id,
        )
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def revoke_purchase_return_approval(
        self,
        tenant_id: int,
        return_id: int,
        operator_id: int,
    ) -> PurchaseReturnResponse:
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from core.services.approval.uni_audit_service import UniAuditService

        return_obj = await PurchaseReturn.get_or_none(
            id=return_id,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")

        audit_required = await BusinessConfigService().check_audit_required(tenant_id, "purchase_return")
        assert_purchase_return_capability(return_obj, "revoke_approval", audit_required=audit_required)

        async def _do_revoke(*, reopened: bool = False) -> PurchaseReturnResponse:
            landing = resolve_revoke_to_draft_landing_phase(
                manual_audit_enabled=audit_required,
                flow_reopened=reopened,
            )
            await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
                review_status="待审核" if landing == "pending" else "草稿",
                reviewer_id=None,
                reviewer_name=None,
                review_time=None,
                review_remarks=None,
                updated_by=operator_id,
            )
            return await self.get_purchase_return_by_id(tenant_id, return_id)

        return await UniAuditService.revoke_with_flow_fallback(
            tenant_id=tenant_id,
            entity_type="purchase_return",
            entity_id=return_id,
            operator_id=operator_id,
            flow_revoke=_do_revoke,
        )

    async def get_purchase_return_by_id(self, tenant_id: int, return_id: int) -> PurchaseReturnResponse:
        """根据ID获取采购退货单"""
        return_obj = await PurchaseReturn.get_or_none(tenant_id=tenant_id, id=return_id)
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")
        response = PurchaseReturnResponse.model_validate(return_obj)
        from apps.kuaizhizao.services.document_lifecycle_service import (
            get_document_milestones,
            get_purchase_return_lifecycle,
        )

        milestones = await get_document_milestones(tenant_id, "purchase_return", return_id)
        response.lifecycle = get_purchase_return_lifecycle(return_obj, milestones=milestones)
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_record

        audit_required = await audit_enabled_for(tenant_id, "purchase_return")
        response = await enrich_record(
            tenant_id, "purchase_return", response, audit_enabled=audit_required
        )
        return await self._enrich_purchase_return_response(
            tenant_id, return_obj, response, audit_required=audit_required
        )

    async def get_purchase_return_statistics(self, tenant_id: int) -> Dict[str, Any]:
        """采购退货列表页指标：状态计数 + 近 7 日按创建日分布（用于趋势图）"""
        from datetime import date, timedelta

        base = PurchaseReturn.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        total_count = await base.count()
        pending_count = await base.filter(status="待退货").count()
        done_count = await base.filter(status="已退货").count()
        cancelled_count = await base.filter(status="已取消").count()

        today = date.today()
        trend_total: List[int] = []
        trend_pending: List[int] = []
        trend_done: List[int] = []
        trend_cancelled: List[int] = []
        for offset in range(6, -1, -1):
            d = today - timedelta(days=offset)
            day_start = datetime.combine(d, datetime.min.time())
            day_end = datetime.combine(d, datetime.max.time())
            day_q = base.filter(created_at__gte=day_start, created_at__lte=day_end)
            trend_total.append(await day_q.count())
            trend_pending.append(await day_q.filter(status="待退货").count())
            trend_done.append(await day_q.filter(status="已退货").count())
            trend_cancelled.append(await day_q.filter(status="已取消").count())

        return {
            "total_count": total_count,
            "pending_count": pending_count,
            "done_count": done_count,
            "cancelled_count": cancelled_count,
            "trend_total": trend_total,
            "trend_pending": trend_pending,
            "trend_done": trend_done,
            "trend_cancelled": trend_cancelled,
        }

    async def list_purchase_returns(self, tenant_id: int, skip: int = 0, limit: int = 20, **filters) -> Dict[str, Any]:
        """获取采购退货单列表"""
        from datetime import time as dt_time

        query = PurchaseReturn.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        if filters.get('status'):
            query = query.filter(status=filters['status'])
        if filters.get('purchase_receipt_id'):
            query = query.filter(purchase_receipt_id=filters['purchase_receipt_id'])
        if filters.get('supplier_id'):
            query = query.filter(supplier_id=int(filters['supplier_id']))
        if filters.get('warehouse_id'):
            query = query.filter(warehouse_id=int(filters['warehouse_id']))
        if filters.get('return_start_date'):
            query = query.filter(
                return_time__gte=datetime.combine(filters['return_start_date'], dt_time.min)
            )
        if filters.get('return_end_date'):
            query = query.filter(
                return_time__lte=datetime.combine(filters['return_end_date'], dt_time(23, 59, 59))
            )
        if filters.get('created_start_date'):
            query = query.filter(
                created_at__gte=datetime.combine(filters['created_start_date'], dt_time.min)
            )
        if filters.get('created_end_date'):
            query = query.filter(
                created_at__lte=datetime.combine(filters['created_end_date'], dt_time(23, 59, 59))
            )
        keyword = str(filters.get('keyword') or '').strip()
        if keyword:
            from apps.kuaizhizao.utils.list_item_material_keyword import (
                header_ids_matching_item_material,
            )

            material_return_ids = await header_ids_matching_item_material(
                tenant_id,
                PurchaseReturnItem,
                "return_id",
                keyword,
            )
            query = query.filter(
                Q(return_code__icontains=keyword)
                | Q(supplier_name__icontains=keyword)
                | Q(purchase_receipt_code__icontains=keyword)
                | Q(purchase_order_code__icontains=keyword)
                | Q(warehouse_name__icontains=keyword)
                | Q(id__in=material_return_ids)
            )
        if filters.get('return_code'):
            code = str(filters['return_code']).strip()
            if code:
                query = query.filter(return_code__icontains=code)
        if filters.get('purchase_receipt_code'):
            receipt_code = str(filters['purchase_receipt_code']).strip()
            if receipt_code:
                query = query.filter(purchase_receipt_code__icontains=receipt_code)
        if filters.get('purchase_order_code'):
            order_code = str(filters['purchase_order_code']).strip()
            if order_code:
                query = query.filter(purchase_order_code__icontains=order_code)

        total = await query.count()
        order_clause = filters.get('order_by') or '-created_at'
        field = order_clause.lstrip("-")
        if field not in PURCHASE_RETURN_SORTABLE_FIELDS:
            order_clause = '-created_at'
        returns = await query.offset(skip).limit(limit).order_by(order_clause, '-id')
        return_list = list(returns)
        return_ids = [int(r.id) for r in return_list if r.id is not None]
        include_items = bool(filters.get("include_items"))
        items_by_return: dict[int, list] = {}
        if include_items and return_ids:
            from apps.kuaizhizao.schemas.warehouse import PurchaseReturnItemResponse

            all_items = (
                await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id__in=return_ids)
                .order_by("return_id", "id")
                .all()
            )
            for it in all_items:
                rid = int(it.return_id)
                items_by_return.setdefault(rid, []).append(
                    PurchaseReturnItemResponse.model_validate(it)
                )
        has_items_by_id = await self._purchase_return_has_items_map(tenant_id, return_ids)
        totals_by_id = await self._purchase_return_totals_by_id(tenant_id, return_ids)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_purchase_return_capabilities_on_response,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_purchase_return_lifecycle
        from core.services.approval.audit_record_enricher import audit_enabled_for, enrich_items

        list_responses: List[PurchaseReturnResponse] = []
        for return_obj in return_list:
            resp = PurchaseReturnResponse.model_validate(return_obj)
            rid = int(return_obj.id)
            qty_sum, amt_sum = totals_by_id.get(rid, (Decimal("0"), Decimal("0")))
            header_qty = Decimal(str(return_obj.total_quantity or 0))
            header_amt = Decimal(str(return_obj.total_amount or 0))
            if qty_sum != header_qty or amt_sum != header_amt:
                await PurchaseReturn.filter(tenant_id=tenant_id, id=rid).update(
                    total_quantity=qty_sum,
                    total_amount=amt_sum,
                )
                return_obj.total_quantity = qty_sum
                return_obj.total_amount = amt_sum
            resp = resp.model_copy(
                update={"total_quantity": qty_sum, "total_amount": amt_sum}
            )
            resp.lifecycle = get_purchase_return_lifecycle(return_obj)
            if include_items:
                resp.items = items_by_return.get(rid, [])
            list_responses.append(resp)

        audit_required = await audit_enabled_for(tenant_id, "purchase_return")
        from core.services.approval.audit_record_enricher import resolve_viewer_id

        audited = await enrich_items(
            tenant_id,
            "purchase_return",
            list_responses,
            audit_enabled=audit_required,
            viewer_id=resolve_viewer_id(filters.get("current_user")),
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService
        from core.services.approval.review_submission_state import is_review_label_pending

        pending_pr_ids = [
            int(r.id)
            for r in return_list
            if is_review_label_pending(getattr(r, "review_status", None))
        ]
        pr_review_submitted_by_id = (
            await ApprovalInstanceService.batch_entity_has_approval_flow(
                tenant_id, "purchase_return", pending_pr_ids
            )
            if pending_pr_ids
            else {}
        )
        gated: List[PurchaseReturnResponse] = []
        for return_obj, resp in zip(return_list, audited):
            rid = int(return_obj.id)
            gated.append(
                enrich_purchase_return_capabilities_on_response(
                    return_obj,
                    resp,
                    has_items=has_items_by_id.get(rid, True),
                    audit_required=audit_required,
                    review_submitted=pr_review_submitted_by_id.get(rid),
                )
            )
        return {
            'data': gated,
            'total': total,
            'success': True,
        }

    async def confirm_return(self, tenant_id: int, return_id: int, confirmed_by: int) -> PurchaseReturnResponse:
        """确认退货。过账事务提交后再生成红字应付，避免嵌套事务回滚库存/状态却仍返回成功。"""
        async with in_transaction():
            return_obj = await PurchaseReturn.get_or_none(
                tenant_id=tenant_id, id=return_id, deleted_at__isnull=True
            )
            if not return_obj:
                raise NotFoundError(f"采购退货单不存在: {return_id}")
            from apps.kuaizhizao.services.document_action_policy.purchase_return import (
                assert_purchase_return_capability,
            )

            item_count = await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).count()
            audit_required = await BusinessConfigService().check_audit_required(
                tenant_id, "purchase_return"
            )
            assert_purchase_return_capability(
                return_obj,
                "confirm",
                has_items=item_count > 0,
                audit_required=audit_required,
            )

            returner_name = await self.get_user_name(confirmed_by)

            confirm_update: Dict[str, Any] = {
                "status": "已退货",
                "returner_id": confirmed_by,
                "returner_name": returner_name,
                "return_time": resolve_business_datetime(),
                "updated_by": confirmed_by,
                "updated_by_name": returner_name,
            }
            # 自动通过模式：确认退货时同步盖审核通过，避免业务已退货而审核永久停在草稿
            review_raw = str(getattr(return_obj, "review_status", None) or "").strip()
            if not audit_required and review_raw not in ("审核通过", "已通过"):
                confirm_update["review_status"] = "审核通过"
                confirm_update["reviewer_id"] = confirmed_by
                confirm_update["reviewer_name"] = returner_name
                confirm_update["review_time"] = resolve_business_datetime()

            await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(**confirm_update)
            await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).update(
                status="已退货",
            )
            # 确认前用明细重算头表金额，保证红字应付与列表金额一致
            await self._sync_purchase_return_header_totals(tenant_id, return_id, persist=True)

            # 更新库存（扣减，采购退货出库）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                ret_obj = await PurchaseReturn.get(tenant_id=tenant_id, id=return_id)
                items = await PurchaseReturnItem.filter(
                    tenant_id=tenant_id, return_id=return_id
                ).all()
                # 采购退货按原入库批号追溯扣减，不适用先进先出/后进先出领用防呆
                wh_id = ret_obj.warehouse_id if ret_obj.warehouse_id else None
                if wh_id is None:
                    raise BusinessLogicError("采购退货确认失败：未指定出库仓库")
                for item in items:
                    qty = item.return_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        quantity=qty,
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        source_type="purchase_return",
                        source_doc_id=return_id,
                        source_doc_code=ret_obj.return_code,
                        enforce_fifo=False,
                        movement_type="purchase_return",
                        operator_id=confirmed_by,
                        operator_name=None,
                    )
            except Exception as inv_e:
                logger.error("采购退货确认-更新库存失败: %s", inv_e)
                if isinstance(inv_e, BusinessLogicError):
                    raise
                raise BusinessLogicError(str(inv_e) or "采购退货确认失败：库存扣减异常")

            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService
                await InventoryCostService().on_purchase_return_confirmed(tenant_id, return_id)
            except Exception as cost_e:
                logger.warning("采购退货确认-成本处理失败: %s", cost_e)

        await sync_purchase_orders_after_purchase_return(tenant_id, return_id)

        # 过账事务已提交。红字应付须在外层创建：create_payable 内部另有 in_transaction()，
        # 嵌套时部分环境会回滚退货状态/库存，但接口仍返回成功体。
        red_payable_id: Optional[int] = None
        ret_obj = await PurchaseReturn.get(tenant_id=tenant_id, id=return_id)
        total_amount = float(ret_obj.total_amount or 0)
        supplier_id = int(ret_obj.supplier_id) if ret_obj.supplier_id else None
        from apps.kuaizhizao.services.document_recognition import (
            payable_recognition_from_doc,
            should_auto_payable_on_purchase_return,
        )

        return_strategy = payable_recognition_from_doc(ret_obj)
        auto_red_payable = (
            total_amount > 0
            and supplier_id
            and should_auto_payable_on_purchase_return(return_strategy)
        )
        if auto_red_payable:
            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                    ReturnOpenBalanceOffsetService,
                )

                red_payable_id = await ReturnOpenBalanceOffsetService().create_purchase_return_red_payable(
                    tenant_id,
                    return_id,
                    operator_id=confirmed_by,
                )
            except Exception as fin_e:
                logger.error("采购退货确认-创建红字应付单失败: %s", fin_e)
                try:
                    await self.withdraw_confirmation(tenant_id, return_id, confirmed_by)
                except Exception as wd_e:
                    logger.error("采购退货确认-红字应付失败后撤回过账失败: %s", wd_e)
                    raise BusinessLogicError(
                        "采购退货确认失败：红字应付创建失败且无法自动撤回过账，请联系管理员"
                    ) from wd_e
                detail = str(fin_e).strip() or fin_e.__class__.__name__
                raise BusinessLogicError(
                    f"采购退货确认失败：自动生成红字应付单失败（{detail}）"
                ) from fin_e

        if total_amount > 0:
            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                    ReturnOpenBalanceOffsetService,
                )

                await ReturnOpenBalanceOffsetService().apply_purchase_return_offset(
                    tenant_id,
                    return_id,
                    operator_id=confirmed_by,
                    red_payable_id=red_payable_id,
                )
            except Exception as offset_e:
                logger.error("采购退货确认-冲减蓝字应付未结余额失败: %s", offset_e)
                await self._compensate_purchase_return_finance_failure(
                    tenant_id,
                    return_id,
                    confirmed_by,
                    red_payable_id=red_payable_id,
                )
                detail = str(offset_e).strip() or offset_e.__class__.__name__
                raise BusinessLogicError(
                    f"采购退货确认失败：冲减蓝字应付未结余额失败（{detail}）"
                ) from offset_e
            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
                    PurchaseReceiptLineFinanceOccupancyService,
                )

                await PurchaseReceiptLineFinanceOccupancyService().release_occupancy_for_purchase_return(
                    tenant_id,
                    return_id,
                    created_by=confirmed_by,
                )
            except Exception as occ_e:
                logger.error("采购退货确认-回退入库行财务占用失败: %s", occ_e)
                await self._compensate_purchase_return_finance_failure(
                    tenant_id,
                    return_id,
                    confirmed_by,
                    red_payable_id=red_payable_id,
                )
                detail = str(occ_e).strip() or occ_e.__class__.__name__
                raise BusinessLogicError(
                    f"采购退货确认失败：回退入库行财务占用失败（{detail}）"
                ) from occ_e

        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def generate_red_payable_for_return(
        self,
        tenant_id: int,
        return_id: int,
        created_by: int,
    ) -> PurchaseReturnResponse:
        """已退货单手工生成红字应付（负金额）；幂等。"""
        require_finance_orm()
        from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
            ReturnOpenBalanceOffsetService,
        )

        await ReturnOpenBalanceOffsetService().create_purchase_return_red_payable(
            tenant_id,
            return_id,
            operator_id=created_by,
        )
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def update_purchase_return(
        self,
        tenant_id: int,
        return_id: int,
        return_data: Any,
        updated_by: int,
    ) -> PurchaseReturnResponse:
        """更新采购退货单（仅待退货/草稿状态）。"""
        from apps.kuaizhizao.schemas.warehouse import PurchaseReturnUpdate
        from apps.master_data.models.material import Material

        async with in_transaction():
            return_obj = await PurchaseReturn.get_or_none(
                tenant_id=tenant_id, id=return_id, deleted_at__isnull=True
            )
            if not return_obj:
                raise NotFoundError(f"采购退货单不存在: {return_id}")
            from apps.kuaizhizao.services.document_action_policy.purchase_return import (
                assert_purchase_return_capability,
            )

            audit_required = await BusinessConfigService().check_audit_required(
                tenant_id, "purchase_return"
            )
            assert_purchase_return_capability(return_obj, "update", audit_required=audit_required)

            if not isinstance(return_data, PurchaseReturnUpdate):
                return_data = PurchaseReturnUpdate.model_validate(return_data)

            payload = return_data.model_dump(exclude_unset=True, exclude={"items"})
            for key, val in payload.items():
                if key in ("id", "tenant_id", "uuid", "created_at", "updated_at"):
                    continue
                if hasattr(return_obj, key):
                    setattr(return_obj, key, val)

            items = getattr(return_data, "items", None)
            if items is not None:
                await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).delete()
                total_quantity = Decimal(0)
                total_amount = Decimal(0)
                location_required, _ = await _get_warehouse_policy_flags(tenant_id)
                warehouse_params = await _load_warehouse_params(tenant_id)
                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in items],
                )
                prt_line_rows: List[PurchaseReturnItem] = []
                for item_data in items:
                    material = material_by_id.get(int(item_data.material_id))
                    batch_number = getattr(item_data, "batch_number", None)
                    serial_numbers = getattr(item_data, "serial_numbers", None)
                    if material:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=material,
                            batch_number=batch_number,
                            serial_numbers=serial_numbers,
                            quantity=getattr(item_data, "return_quantity", None),
                            scene="采购退货",
                            warehouse_params=warehouse_params,
                        )
                    material_label = (
                        getattr(item_data, "material_name", None)
                        or getattr(item_data, "material_code", "未知物料")
                    )
                    line_wh = getattr(item_data, "warehouse_id", None) or return_obj.warehouse_id
                    loc_id, loc_code = await _resolve_line_location_pair(
                        tenant_id,
                        warehouse_id=line_wh,
                        location_id=getattr(item_data, "location_id", None),
                        location_code=getattr(item_data, "location_code", None),
                        material_label=material_label,
                        direction_label="出库",
                    )
                    _validate_location_if_required(
                        location_required=location_required,
                        location_id=loc_id,
                        location_code=loc_code,
                        scene="采购退货",
                        material_label=material_label,
                    )
                    if serial_numbers and isinstance(serial_numbers, list):
                        serial_numbers_json = json.dumps(serial_numbers)
                    elif serial_numbers:
                        serial_numbers_json = serial_numbers if isinstance(serial_numbers, str) else None
                    else:
                        serial_numbers_json = None

                    prt_line_rows.append(
                        PurchaseReturnItem(
                            tenant_id=tenant_id,
                            return_id=return_obj.id,
                            purchase_receipt_item_id=getattr(item_data, "purchase_receipt_item_id", None),
                            purchase_order_item_id=_optional_positive_int(
                                getattr(item_data, "purchase_order_item_id", None)
                            ),
                            material_id=item_data.material_id,
                            material_code=item_data.material_code,
                            material_name=item_data.material_name,
                            material_spec=getattr(item_data, "material_spec", None),
                            material_unit=item_data.material_unit,
                            **_document_line_dual_quantity_write_kwargs(item_data),
                            return_quantity=item_data.return_quantity,
                            unit_price=item_data.unit_price,
                            total_amount=self._purchase_return_line_amount(
                                item_data.return_quantity,
                                item_data.unit_price,
                                item_data.total_amount,
                            ),
                            location_id=loc_id,
                            location_code=loc_code,
                            batch_number=batch_number,
                            expiry_date=getattr(item_data, "expiry_date", None),
                            serial_numbers=serial_numbers_json,
                            status=getattr(item_data, "status", "待退货"),
                            return_time=getattr(item_data, "return_time", None),
                            notes=getattr(item_data, "notes", None),
                        )
                    )
                    line_amt = self._purchase_return_line_amount(
                        item_data.return_quantity,
                        item_data.unit_price,
                        item_data.total_amount,
                    )
                    total_quantity += Decimal(str(item_data.return_quantity or 0))
                    total_amount += line_amt
                if prt_line_rows:
                    await PurchaseReturnItem.bulk_create(prt_line_rows)
                return_obj.total_quantity = total_quantity
                return_obj.total_amount = total_amount

            return_obj.updated_by = updated_by
            return_obj.updated_by_name = (await self.get_user_info(updated_by))["name"]
            await return_obj.save()

        await sync_purchase_orders_after_purchase_return(tenant_id, return_id)
        return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def withdraw_confirmation(self, tenant_id: int, return_id: int, updated_by: int) -> PurchaseReturnResponse:
        """撤回采购退货确认（已退货 -> 待退货），并回滚库存扣减。"""
        async with in_transaction():
            return_obj = await PurchaseReturn.get_or_none(tenant_id=tenant_id, id=return_id, deleted_at__isnull=True)
            if not return_obj:
                raise NotFoundError(f"采购退货单不存在: {return_id}")
            from apps.kuaizhizao.services.document_action_policy.purchase_return import (
                assert_purchase_return_capability,
            )

            assert_purchase_return_capability(return_obj, "withdraw")

            require_finance_orm()
            from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
                ReturnOpenBalanceOffsetService,
            )
            from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
                PurchaseReceiptLineFinanceOccupancyService,
            )

            await ReturnOpenBalanceOffsetService().reverse_purchase_return_offset(
                tenant_id, return_id, operator_id=updated_by
            )
            await PurchaseReceiptLineFinanceOccupancyService().soft_delete_by_target(
                tenant_id, "PurchaseReturn", int(return_id)
            )

            from apps.kuaizhizao.services.inventory_service import InventoryService
            from tortoise.timezone import now as tz_now

            items = await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
            ledger_production_date = (
                to_site_date(return_obj.return_time)
                if return_obj.return_time
                else to_site_date(tz_now())
            )
            for item in items:
                qty = item.return_quantity or Decimal(0)
                if qty <= 0:
                    continue
                await InventoryService._increase_stock_no_atomic(
                    tenant_id=tenant_id,
                    material_id=item.material_id,
                    quantity=qty,
                    warehouse_id=return_obj.warehouse_id if return_obj.warehouse_id else None,
                    batch_no=item.batch_number or None,
                    source_type="purchase_return_withdraw",
                    source_doc_id=return_id,
                    source_doc_code=return_obj.return_code,
                    ledger_production_date=ledger_production_date,
                    movement_type="purchase_return_withdraw",
                    operator_id=updated_by,
                    operator_name=None,
                )

            await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
                status="待退货",
                return_time=None,
                returner_id=None,
                returner_name=None,
                updated_by=updated_by,
            )
            await PurchaseReturnItem.filter(tenant_id=tenant_id, return_id=return_id).update(
                status="待退货",
            )
            await sync_purchase_orders_after_purchase_return(tenant_id, return_id)
            return await self.get_purchase_return_by_id(tenant_id, return_id)

    async def delete_purchase_return(self, tenant_id: int, return_id: int) -> bool:
        """删除采购退货单（软删除，仅待退货状态可删）"""
        from apps.kuaizhizao.services.document_action_policy.purchase_return import (
            assert_purchase_return_capability,
        )

        return_obj = await PurchaseReturn.get_or_none(tenant_id=tenant_id, id=return_id, deleted_at__isnull=True)
        if not return_obj:
            raise NotFoundError(f"采购退货单不存在: {return_id}")
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "purchase_return"
        )
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            resolve_review_submitted_for_entity,
        )

        review_submitted = await resolve_review_submitted_for_entity(
            tenant_id,
            "purchase_return",
            return_id,
            return_obj.review_status,
        )
        assert_purchase_return_capability(
            return_obj,
            "delete",
            audit_required=audit_required,
            review_submitted=review_submitted,
        )
        await PurchaseReturn.filter(tenant_id=tenant_id, id=return_id).update(
            deleted_at=resolve_business_datetime()
        )
        await sync_purchase_orders_after_purchase_return(tenant_id, return_id)
        return True


class OtherInboundService(AppBaseService[OtherInbound]):
    """其他入库单服务"""

    def __init__(self):
        super().__init__(OtherInbound)
        self.business_config_service = BusinessConfigService()

    @serialize_stock_create("other_inbound")
    async def create_other_inbound(
        self,
        tenant_id: int,
        inbound_data: OtherInboundCreate,
        created_by: int
    ) -> OtherInboundResponse:
        """创建其他入库单"""
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "inbound")
        if not is_enabled:
            raise BusinessLogicError("入库管理节点未启用，无法创建其他入库单")
        # 让步接收等外层事务内创建：复用外层，避免 NestedTransaction 提前独立提交
        async with reuse_or_begin_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = await self.generate_code(tenant_id, "OTHER_INBOUND_CODE", prefix=f"OI{today}")

            dump = inbound_data.model_dump(exclude_unset=True, exclude={"created_by", "items", "inbound_code"})
            if inbound_data.inbound_code:
                code = inbound_data.inbound_code

            inbound = await OtherInbound.create(
                tenant_id=tenant_id,
                inbound_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **dump
            )

            items = getattr(inbound_data, "items", None) or []
            total_quantity = Decimal(0)
            total_amount = Decimal(0)
            from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item

            material_by_id = await _load_document_line_materials(
                tenant_id,
                [int(getattr(it, "material_id", 0) or 0) for it in items],
                alive_only=True,
            )
            location_required, _ = await _get_warehouse_policy_flags(tenant_id)
            oi_line_rows: List[OtherInboundItem] = []
            for item_data in items:
                qty = Decimal(str(item_data.inbound_quantity))
                price = Decimal(str(item_data.unit_price or 0))
                amt = qty * price
                item_dict = item_data.model_dump(exclude_unset=True, exclude={"inbound_quantity", "unit_price", "total_amount"})
                material = material_by_id.get(int(item_data.material_id))
                if material:
                    # 兜底补齐物料展示字段，避免前端仅传 material_id 时详情页出现空编码/空名称/空单位
                    if not str(item_dict.get("material_code") or "").strip():
                        item_dict["material_code"] = (getattr(material, "main_code", None) or getattr(material, "code", None) or "")
                    if not str(item_dict.get("material_name") or "").strip():
                        item_dict["material_name"] = getattr(material, "name", "") or ""
                    if not str(item_dict.get("material_unit") or "").strip():
                        from apps.kuaizhizao.utils.material_unit_utils import (
                            resolve_material_inventory_unit,
                        )

                        item_dict["material_unit"] = (
                            resolve_material_inventory_unit(material)
                            or getattr(material, "base_unit", "")
                            or ""
                        )

                    batch_no = await ensure_batch_no_for_item(
                        tenant_id=tenant_id,
                        material=material,
                        item_data=item_data,
                        supplier_code=None,
                    )
                    if batch_no is not None:
                        item_dict["batch_number"] = batch_no
                material_label = (
                    str(item_dict.get("material_name") or item_dict.get("material_code") or "未知物料")
                )
                line_wh = item_dict.get("warehouse_id") or inbound.warehouse_id
                await _resolve_line_location_into_mapping(
                    tenant_id,
                    warehouse_id=line_wh,
                    location_id=item_dict.get("location_id"),
                    location_code=item_dict.get("location_code"),
                    material_label=material_label,
                    direction_label="入库",
                    target=item_dict,
                )
                _validate_location_if_required(
                    location_required=location_required,
                    location_id=item_dict.get("location_id"),
                    location_code=item_dict.get("location_code"),
                    scene="其他入库",
                    material_label=material_label,
                )
                oi_line_rows.append(
                    OtherInboundItem(
                        tenant_id=tenant_id,
                        inbound_id=inbound.id,
                        inbound_quantity=qty,
                        unit_price=price,
                        total_amount=amt,
                        **item_dict,
                    )
                )
                total_quantity += qty
                total_amount += amt
            if oi_line_rows:
                await OtherInboundItem.bulk_create(oi_line_rows)

            await OtherInbound.filter(tenant_id=tenant_id, id=inbound.id).update(
                total_quantity=total_quantity,
                total_amount=total_amount
            )
            inbound = await OtherInbound.get(tenant_id=tenant_id, id=inbound.id)
            return OtherInboundResponse.model_validate(inbound)

    async def get_other_inbound_by_id(
        self,
        tenant_id: int,
        inbound_id: int
    ) -> OtherInboundWithItemsResponse:
        """根据ID获取其他入库单（含明细）"""
        inbound = await OtherInbound.get_or_none(tenant_id=tenant_id, id=inbound_id)
        if not inbound:
            raise NotFoundError(f"其他入库单不存在: {inbound_id}")

        items = await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id).all()
        if items:
            await _hydrate_item_material_snapshot(tenant_id, items)

        from apps.kuaizhizao.services.document_lifecycle_service import get_other_inbound_lifecycle, get_document_milestones

        response = OtherInboundWithItemsResponse.model_validate(inbound)
        milestones = await get_document_milestones(inbound.tenant_id, "other_inbound", inbound.id)
        response.lifecycle = get_other_inbound_lifecycle(inbound, milestones=milestones)
        response.items = [OtherInboundItemResponse.model_validate(i) for i in items]
        await _enrich_other_doc_item_responses_ledger(
            tenant_id, response.items, quantity_attr="inbound_quantity"
        )
        return response

    async def list_other_inbounds(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        **filters
    ) -> tuple[List[OtherInboundListResponse], int]:
        """获取其他入库单列表"""
        from apps.kuaizhizao.services.warehouse_list_core import (
            OTHER_INBOUND_KEYWORD_FIELDS,
            OTHER_INBOUND_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = OtherInbound.filter(tenant_id=tenant_id, deleted_at__isnull=True)

        if filters.get("status"):
            query = query.filter(status=filters["status"])
        if filters.get("reason_type"):
            query = query.filter(reason_type=filters["reason_type"])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])
        if filters.get("scoped_ids") is not None:
            query = query.filter(id__in=filters["scoped_ids"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=OTHER_INBOUND_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=OTHER_INBOUND_KEYWORD_FIELDS,
            doc_date_field="receipt_time",
            doc_start_date=filters.get("receipt_start_date"),
            doc_end_date=filters.get("receipt_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        inbounds = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_inbound_hub_list_capabilities,
        )
        responses = [OtherInboundListResponse.model_validate(r) for r in inbounds]
        inbound_ids = [r.id for r in inbounds]
        item_counts = await batch_document_item_counts(
            tenant_id, OtherInboundItem, "inbound_id", inbound_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, OtherInboundItem, "inbound_id", inbound_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, OtherInboundItem, "inbound_id", inbound_ids
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_other_inbound_lifecycle

        for inbound, resp in zip(inbounds, responses):
            resp.lifecycle = get_other_inbound_lifecycle(inbound, milestones=[])
        enriched = enrich_inbound_hub_list_capabilities(
            inbounds,
            responses,
            "other_inbound",
            item_counts=item_counts,
            item_previews=item_previews,
            quantity_units=quantity_units,
        )
        enriched = await _enrich_doc_list_audit_field(
            tenant_id,
            "other_inbound",
            enriched,
            current_user=filters.get("current_user"),
        )
        return enriched, total

    async def update_other_inbound(
        self,
        tenant_id: int,
        inbound_id: int,
        inbound_data: OtherInboundUpdate,
        updated_by: int
    ) -> OtherInboundResponse:
        """更新其他入库单（待入库可改表头与明细）"""
        async with in_transaction():
            inbound = await OtherInbound.get_or_none(
                tenant_id=tenant_id, id=inbound_id, deleted_at__isnull=True
            )
            if not inbound:
                raise NotFoundError(f"其他入库单不存在: {inbound_id}")
            if inbound.status not in ("待入库", "草稿", "draft", "DRAFT"):
                raise BusinessLogicError("只有待入库状态的其他入库单可修改")

            dump = inbound_data.model_dump(
                exclude_unset=True, exclude={"inbound_code", "items"}
            )
            user_info = await self.get_user_info(updated_by)
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user_info["name"]
            if dump:
                await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(**dump)

            if inbound_data.items is not None:
                if not inbound_data.items:
                    raise ValidationError("入库明细不能为空")
                await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id).delete()
                total_quantity = Decimal(0)
                total_amount = Decimal(0)
                from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item

                material_by_id = await _load_document_line_materials(
                    tenant_id,
                    [int(getattr(it, "material_id", 0) or 0) for it in inbound_data.items],
                    alive_only=True,
                )
                oi_line_rows: List[OtherInboundItem] = []
                for item_data in inbound_data.items:
                    qty = Decimal(str(item_data.inbound_quantity))
                    if qty <= 0:
                        raise ValidationError(
                            f"物料 {item_data.material_code or item_data.material_id} 的入库数量必须大于 0"
                        )
                    price = Decimal(str(item_data.unit_price or 0))
                    amt = qty * price
                    item_dict = item_data.model_dump(
                        exclude_unset=True,
                        exclude={"inbound_quantity", "unit_price", "total_amount"},
                    )
                    material = material_by_id.get(int(item_data.material_id))
                    if material:
                        if not str(item_dict.get("material_code") or "").strip():
                            item_dict["material_code"] = (
                                getattr(material, "main_code", None)
                                or getattr(material, "code", None)
                                or ""
                            )
                        if not str(item_dict.get("material_name") or "").strip():
                            item_dict["material_name"] = getattr(material, "name", "") or ""
                        if not str(item_dict.get("material_unit") or "").strip():
                            from apps.kuaizhizao.utils.material_unit_utils import (
                                resolve_material_inventory_unit,
                            )

                            item_dict["material_unit"] = (
                                resolve_material_inventory_unit(material)
                                or getattr(material, "base_unit", "")
                                or ""
                            )

                        batch_no = await ensure_batch_no_for_item(
                            tenant_id=tenant_id,
                            material=material,
                            item_data=item_data,
                            supplier_code=None,
                        )
                        if batch_no is not None:
                            item_dict["batch_number"] = batch_no
                    oi_line_rows.append(
                        OtherInboundItem(
                            tenant_id=tenant_id,
                            inbound_id=inbound_id,
                            inbound_quantity=qty,
                            unit_price=price,
                            total_amount=amt,
                            **item_dict,
                        )
                    )
                    total_quantity += qty
                    total_amount += amt
                if oi_line_rows:
                    await OtherInboundItem.bulk_create(oi_line_rows)

                await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(
                    total_quantity=total_quantity,
                    total_amount=total_amount,
                )

            return OtherInboundResponse.model_validate(
                await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
            )

    @serialize_stock_document("other_inbound", "inbound_id")
    async def delete_other_inbound(self, tenant_id: int, inbound_id: int) -> bool:
        """删除其他入库单"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_other_inbound_kingdee_after_delete,
        )

        await sync_other_inbound_kingdee_after_delete(
            tenant_id, inbound_id, acting_user_id=0
        )
        async with reuse_or_begin_transaction():
            inbound = await OtherInbound.filter(
                tenant_id=tenant_id, id=inbound_id
            ).select_for_update().first()
            if not inbound:
                raise NotFoundError(f"其他入库单不存在: {inbound_id}")
            if inbound.deleted_at is not None:
                raise NotFoundError(f"其他入库单不存在: {inbound_id}")
            if inbound.status not in ("待入库", "已取消"):
                raise BusinessLogicError("只能删除待入库或已取消状态的其他入库单")

            await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(
                is_active=False,
                deleted_at=resolve_business_datetime()
            )
            return True

    async def repair_deleted_other_inbound_inventory(
        self,
        tenant_id: int,
        inbound_id: int,
        updated_by: int,
    ) -> OtherInboundResponse:
        """
        数据修复：其他入库单已软删除（deleted_at 有值）但仍为「已入库」时，库存曾加账未冲回。

        按明细执行与「撤回确认」相同的扣减逻辑，并将头状态改为「已取消」、明细回到待入库，避免重复执行。
        """
        async with in_transaction():
            inbound = await OtherInbound.get_or_none(tenant_id=tenant_id, id=inbound_id)
            if not inbound:
                raise NotFoundError(f"其他入库单不存在: {inbound_id}")
            if inbound.deleted_at is None:
                raise BusinessLogicError(
                    "该单据未删除。若需冲减库存请先使用「撤回入库确认」；未确认入库的单据删除不会影响库存。"
                )
            if inbound.status != "已入库":
                raise BusinessLogicError(
                    f"单据状态为「{inbound.status}」，无需冲减库存（未确认入库或已执行过本修复）。"
                )

            from apps.kuaizhizao.services.inventory_service import InventoryService

            inbound_obj = await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
            wh_id = inbound_obj.warehouse_id if inbound_obj.warehouse_id else None
            items = await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id)
            material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
            material_by_id = await _load_materials_by_ids(tenant_id, material_ids)

            for item in items:
                qty = Decimal(str(item.inbound_quantity or 0))
                if qty <= 0:
                    continue
                posting = _convert_line_to_posting_quantities(
                    quantity=qty,
                    material_unit=getattr(item, "material_unit", None),
                    material=material_by_id.get(item.material_id),
                    item=item,
                )
                await InventoryService._decrease_stock_no_atomic(
                    tenant_id=tenant_id,
                    material_id=item.material_id,
                    **_inventory_posting_call_kwargs(posting),
                    warehouse_id=wh_id,
                    batch_no=item.batch_number or None,
                    source_type="other_inbound_delete_cleanup",
                    source_doc_id=inbound_id,
                    source_doc_code=inbound_obj.inbound_code,
                    movement_type="other_outbound",
                    operator_id=updated_by,
                    operator_name=None,
                )

            suffix = "\n[库存修复] 已对软删已入库单冲减即时库存"
            notes = (inbound_obj.notes or "").rstrip()
            new_notes = f"{notes}{suffix}" if notes else suffix.strip()

            await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(
                status="已取消",
                receiver_id=None,
                receiver_name=None,
                receipt_time=None,
                notes=new_notes,
                updated_by=updated_by,
            )
            await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id).update(
                status="待入库",
                receipt_time=None,
            )

            return OtherInboundResponse.model_validate(
                await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
            )

    async def confirm_inbound(
        self,
        tenant_id: int,
        inbound_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> OtherInboundResponse:
        """确认入库"""
        # 可能被不合格台账让步接收外层事务调用：复用外层
        async with reuse_or_begin_transaction():
            inbound = await OtherInbound.get_or_none(tenant_id=tenant_id, id=inbound_id)
            if not inbound:
                raise NotFoundError(f"其他入库单不存在: {inbound_id}")

            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                assert_inbound_hub_capability,
            )

            assert_inbound_hub_capability(inbound, "confirm", receipt_type="other_inbound")

            # OtherInboundItem 无 serial_numbers 字段，确认流程内用 dict 暂存行级序列号
            serial_nos_by_item_id: Dict[int, List[str]] = {}

            # 1. 更新确认数据
            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                
                if update_dict:
                    await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(**update_dict)
                    inbound = await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)

                if confirmation_data.items:
                    for item_data in confirmation_data.items:
                        item_update = {}
                        # OtherInboundItem has no warehouse_id; the warehouse is stored on the header.
                        if item_data.location_id:
                            item_update["location_id"] = item_data.location_id
                            item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"
                        if item_data.batch_number:
                            item_update["batch_number"] = item_data.batch_number
                        if item_data.expiry_date:
                            item_update["expiry_date"] = item_data.expiry_date
                        if item_data.serial_numbers:
                            parsed_serials = _parse_serial_numbers(item_data.serial_numbers)
                            if parsed_serials:
                                serial_nos_by_item_id[int(item_data.item_id)] = parsed_serials
                        _apply_confirm_ledger_quantities_to_item_update(
                            item_update,
                            item_data,
                            quantity_field="inbound_quantity",
                        )

                        if item_update:
                            await OtherInboundItem.filter(
                                tenant_id=tenant_id, id=item_data.item_id, inbound_id=inbound_id
                            ).update(**item_update)

            # 2. 补齐批号/序列号
            from apps.master_data.models.material import Material
            from apps.kuaizhizao.services.batch_serial_helper import ensure_batch_no_for_item, ensure_serial_nos_for_item

            items = await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id).all()
            if not items or all((item.inbound_quantity or Decimal(0)) <= 0 for item in items):
                raise BusinessLogicError("请至少添加一条有效入库明细（数量大于0）")

            for item in items:
                material = await Material.get_or_none(tenant_id=tenant_id, id=item.material_id)
                if not material:
                    continue
                if material.batch_managed and not item.batch_number:
                    batch_no = await ensure_batch_no_for_item(tenant_id, material, item)
                    if batch_no:
                        item.batch_number = batch_no
                        await item.save()
                if material.serial_managed:
                    count = int(item.inbound_quantity or 0)
                    if count <= 0:
                        continue
                    preset_serials = serial_nos_by_item_id.get(int(item.id))
                    serial_source = (
                        SimpleNamespace(serial_numbers=preset_serials)
                        if preset_serials
                        else item
                    )
                    serial_nos = await ensure_serial_nos_for_item(tenant_id, material, serial_source, count)
                    if serial_nos:
                        serial_nos_by_item_id[int(item.id)] = serial_nos

            confirmer_name = await self.get_user_name(confirmed_by)
            from apps.kuaizhizao.utils.inbound_confirm_helper import (
                resolve_inbound_confirm_receiver,
                resolve_inbound_posting_business_time,
            )

            receiver_id, receiver_name = await resolve_inbound_confirm_receiver(
                confirmed_by=confirmed_by,
                confirmation_data=confirmation_data,
                get_user_name=self.get_user_name,
            )
            receipt_time = resolve_inbound_posting_business_time(
                confirmation_data,
                existing_time=getattr(inbound, "receipt_time", None),
            )

            await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(
                status="已入库",
                receiver_id=receiver_id,
                receiver_name=receiver_name,
                receipt_time=receipt_time,
                updated_by=confirmed_by,
                updated_by_name=confirmer_name,
            )
            await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id).update(
                status="已入库", 
                receipt_time=receipt_time
            )

            # 4. 更新库存（增加）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService
                # 重新加载明细
                reload_items = await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id).all()
                material_ids = list({int(it.material_id) for it in reload_items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                confirm_items = (
                    confirmation_data.items
                    if confirmation_data is not None and confirmation_data.items
                    else []
                )
                confirm_by_item_id = {
                    int(row.item_id): row for row in confirm_items
                }
                for item in reload_items:
                    qty = Decimal(str(item.inbound_quantity or 0))
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                        confirmation_item=confirm_by_item_id.get(int(item.id)),
                    )
                    wh_id = getattr(item, "warehouse_id", None) or inbound.warehouse_id
                    await InventoryService._increase_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        **InventoryService.location_kwargs_from_line_item(item),
                        serial_nos=serial_nos_by_item_id.get(int(item.id)) or None,
                        source_type="other_inbound",
                        source_doc_id=inbound_id,
                        source_doc_code=inbound.inbound_code,
                        ledger_production_date=to_site_date(receipt_time) if receipt_time else None,
                        ledger_expiry_date=getattr(item, "expiry_date", None),
                    movement_type="other_inbound",
                    operator_id=receiver_id,
                    operator_name=receiver_name,
                )
            except Exception as inv_e:
                logger.error("其他入库确认-更新库存失败: %s", inv_e)
                raise

            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService
                await InventoryCostService().on_other_inbound_confirmed(tenant_id, inbound_id)
            except Exception as cost_e:
                logger.warning("其他入库确认-成本处理失败: %s", cost_e)

            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                    record_finance_accounting_event,
                )

                inbound_fresh = await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
                amount = Decimal("0")
                for it in await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id):
                    amount += Decimal(str(getattr(it, "amount", 0) or getattr(it, "inbound_amount", 0) or 0))
                await record_finance_accounting_event(
                    tenant_id=tenant_id,
                    event_type="WAREHOUSE_INBOUND",
                    business_type="inventory",
                    source_doc_type="other_inbound",
                    source_doc_id=inbound_id,
                    source_doc_code=getattr(inbound_fresh, "inbound_code", None),
                    target_doc_type="other_inbound",
                    target_doc_id=inbound_id,
                    target_doc_code=getattr(inbound_fresh, "inbound_code", None),
                    amount=amount or None,
                    operator_id=confirmed_by,
                    notes=f"其他入库确认 {getattr(inbound_fresh, 'inbound_code', inbound_id)}",
                    payload={"supplier_id": getattr(inbound_fresh, "supplier_id", None)},
                )
            except Exception as ev_e:
                logger.warning("其他入库确认-会计事件失败: %s", ev_e)

            result = OtherInboundResponse.model_validate(
                await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
            )

        from core.services.integration.document_push_silent import maybe_silent_push_after_audit

        push_error = await maybe_silent_push_after_audit(
            tenant_id=tenant_id,
            user_id=confirmed_by,
            entity_type="other_inbound",
            entity_id=inbound_id,
            action="confirm",
        )
        if push_error:
            try:
                await self.withdraw_confirmation(
                    tenant_id, inbound_id, updated_by=confirmed_by
                )
            except Exception as compensate_exc:
                raise BusinessLogicError(
                    f"推送金蝶失败：{push_error}；撤回本地入库亦失败：{compensate_exc}"
                ) from compensate_exc
            raise BusinessLogicError(f"推送金蝶失败，已撤回本地入库：{push_error}")
        return result

    async def withdraw_confirmation(
        self,
        tenant_id: int,
        inbound_id: int,
        updated_by: int
    ) -> OtherInboundResponse:
        """撤回确认入库"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_other_inbound_kingdee_after_withdraw,
        )

        kingdee_withdraw_warning = await sync_other_inbound_kingdee_after_withdraw(
            tenant_id,
            inbound_id,
            acting_user_id=updated_by,
        )
        async with in_transaction():
            inbound = await self.get_other_inbound_by_id(tenant_id, inbound_id)
            if inbound.status != "已入库":
                raise BusinessLogicError("只有已入库状态的其他入库单才能撤回确认")

            # 校验并反转库存
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService
                
                # 手动获取明细（模型定义中没有外键关系，只能用 filter）
                inbound_obj = await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
                wh_id = inbound_obj.warehouse_id if inbound_obj.warehouse_id else None
                items = await OtherInboundItem.filter(tenant_id=tenant_id, inbound_id=inbound_id)
                material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                
                for item in items:
                    qty = Decimal(str(item.inbound_quantity or 0))
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    
                    # 反向扣减库存（decrease_stock 内部会校验余量，如果已被领用，这里会报错拦截）
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        source_type="other_inbound_revoke",
                        source_doc_id=inbound_id,
                        source_doc_code=inbound_obj.inbound_code,
                        movement_type="other_inbound_withdraw",
                        from_warehouse_id=wh_id,
                        idempotency_key=f"other_inbound:{inbound_id}:revoke:{item.id}",
                        operator_id=updated_by,
                        operator_name=None,
                    )
                
                # 状态回归并清空接收人和接收时间
                await OtherInbound.filter(tenant_id=tenant_id, id=inbound_id).update(
                    status="待入库",
                    receiver_id=None,
                    receiver_name=None,
                    receipt_time=None,
                    updated_by=updated_by
                )
                await OtherInboundItem.filter(
                    tenant_id=tenant_id,
                    inbound_id=inbound_id
                ).update(status="待入库", receipt_time=None)
                
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回其他入库确认-未知错误: %s", e)
                raise BusinessLogicError(f"系统错误: {str(e)}")

            result = OtherInboundResponse.model_validate(
                await OtherInbound.get(tenant_id=tenant_id, id=inbound_id)
            )
            if kingdee_withdraw_warning:
                result.external_withdraw_message = kingdee_withdraw_warning
            return result


class OtherOutboundService(AppBaseService[OtherOutbound]):
    """其他出库单服务"""

    def __init__(self):
        super().__init__(OtherOutbound)
        self.business_config_service = BusinessConfigService()

    async def create_other_outbound(
        self,
        tenant_id: int,
        outbound_data: OtherOutboundCreate,
        created_by: int
    ) -> OtherOutboundResponse:
        """创建其他出库单"""
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "outbound")
        if not is_enabled:
            raise BusinessLogicError("出库管理节点未启用，无法创建其他出库单")
        location_required, _ = await _get_warehouse_policy_flags(tenant_id)
        created_outbound_id: Optional[int] = None
        async with in_transaction():
            user_info = await self.get_user_info(created_by)
            today = today_site_str()
            code = await self.generate_code(tenant_id, "OTHER_OUTBOUND_CODE", prefix=f"OO{today}")

            dump = outbound_data.model_dump(exclude_unset=True, exclude={"created_by", "items", "outbound_code"})
            if outbound_data.outbound_code:
                code = outbound_data.outbound_code
            from apps.kuaizhizao.utils.kingdee_warehouse_operator_utils import (
                sync_other_outbound_picker_operator_fields,
            )

            await sync_other_outbound_picker_operator_fields(tenant_id, dump)

            outbound = await OtherOutbound.create(
                tenant_id=tenant_id,
                outbound_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **dump
            )

            items = getattr(outbound_data, "items", None) or []
            total_quantity = Decimal(0)
            total_amount = Decimal(0)
            material_by_id = await _load_document_line_materials(
                tenant_id,
                [int(getattr(it, "material_id", 0) or 0) for it in items],
                alive_only=True,
            )
            unit_lookup = await _load_unit_name_lookup(tenant_id)
            wh_by_id = await _load_active_warehouses_by_ids(
                tenant_id,
                [
                    int(getattr(it, "warehouse_id", None) or outbound.warehouse_id or 0)
                    for it in items
                ],
            )
            oo_line_rows: List[OtherOutboundItem] = []
            for item_data in items:
                qty = Decimal(str(item_data.outbound_quantity))
                item_dict = item_data.model_dump(exclude_unset=True)
                material = material_by_id.get(int(item_data.material_id))
                if not material:
                    raise ValidationError(f"物料不存在: {item_data.material_id}")
                if not str(item_dict.get("material_code") or "").strip():
                    item_dict["material_code"] = str(material.main_code or material.code or "").strip()
                if not str(item_dict.get("material_name") or "").strip():
                    item_dict["material_name"] = str(material.name or "").strip()
                if not str(item_dict.get("material_unit") or "").strip():
                    from apps.kuaizhizao.utils.material_unit_utils import (
                        resolve_material_inventory_unit,
                    )

                    item_dict["material_unit"] = await _canonical_material_unit(
                        tenant_id,
                        unit=resolve_material_inventory_unit(material),
                        material=material,
                        unit_lookup=unit_lookup,
                    )
                else:
                    item_dict["material_unit"] = await _canonical_material_unit(
                        tenant_id,
                        unit=item_dict.get("material_unit"),
                        material=material,
                        unit_lookup=unit_lookup,
                    )
                if not item_dict.get("material_code") or not item_dict.get("material_name"):
                    raise ValidationError(f"物料 {item_data.material_id} 缺少编码或名称")
                material_label = item_dict.get("material_name") or item_dict.get("material_code") or "未知物料"
                line_wh = item_dict.get("warehouse_id") or outbound.warehouse_id
                if not line_wh:
                    raise ValidationError(f"物料 {material_label} 未选择出库仓库")
                item_dict["warehouse_id"] = int(line_wh)
                item_dict["warehouse_name"] = _warehouse_name_from_loaded(
                    wh_by_id,
                    int(line_wh),
                    item_dict.get("warehouse_name"),
                )
                await _resolve_line_location_into_mapping(
                    tenant_id,
                    warehouse_id=int(line_wh),
                    location_id=item_dict.get("location_id"),
                    location_code=item_dict.get("location_code"),
                    material_label=material_label,
                    direction_label="出库",
                    target=item_dict,
                )
                _validate_location_if_required(
                    location_required=location_required,
                    location_id=item_dict.get("location_id"),
                    location_code=item_dict.get("location_code"),
                    scene="其他出库",
                    material_label=material_label,
                )
                price = Decimal(str(item_data.unit_price or 0))
                amt = qty * price
                oo_line_rows.append(
                    OtherOutboundItem(
                        tenant_id=tenant_id,
                        outbound_id=outbound.id,
                        outbound_quantity=qty,
                        unit_price=price,
                        total_amount=amt,
                        **{k: v for k, v in item_dict.items() if k not in ("outbound_quantity", "unit_price", "total_amount")},
                    )
                )
                total_quantity += qty
                total_amount += amt
            if oo_line_rows:
                await OtherOutboundItem.bulk_create(oo_line_rows)

            header_patch: Dict[str, Any] = {
                "total_quantity": total_quantity,
                "total_amount": total_amount,
            }
            # 表头仓仅列表汇总：取首行
            if items:
                first_wh = getattr(items[0], "warehouse_id", None) or outbound.warehouse_id
                if first_wh:
                    header_patch["warehouse_id"] = int(first_wh)
                    header_patch["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        int(first_wh),
                        getattr(items[0], "warehouse_name", None) or outbound.warehouse_name,
                    )
            await OtherOutbound.filter(tenant_id=tenant_id, id=outbound.id).update(**header_patch)
            created_outbound_id = outbound.id

        return OtherOutboundResponse.model_validate(
            await OtherOutbound.get(tenant_id=tenant_id, id=created_outbound_id)
        )

    async def get_other_outbound_by_id(
        self,
        tenant_id: int,
        outbound_id: int
    ) -> OtherOutboundWithItemsResponse:
        """根据ID获取其他出库单（含明细）"""
        outbound = await OtherOutbound.get_or_none(tenant_id=tenant_id, id=outbound_id)
        if not outbound:
            raise NotFoundError(f"其他出库单不存在: {outbound_id}")

        items = await OtherOutboundItem.filter(tenant_id=tenant_id, outbound_id=outbound_id).all()
        if items:
            await _hydrate_item_material_snapshot(tenant_id, items)
        from apps.kuaizhizao.services.document_lifecycle_service import get_other_outbound_lifecycle

        response = OtherOutboundWithItemsResponse.model_validate(outbound)
        response.items = [OtherOutboundItemResponse.model_validate(i) for i in items]
        await _enrich_other_doc_item_responses_ledger(
            tenant_id, response.items, quantity_attr="outbound_quantity"
        )
        response.lifecycle = get_other_outbound_lifecycle(outbound)
        return response

    async def list_other_outbounds(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        **filters
    ) -> tuple[List[OtherOutboundListResponse], int]:
        """获取其他出库单列表"""
        from apps.kuaizhizao.services.warehouse_list_core import (
            OTHER_OUTBOUND_KEYWORD_FIELDS,
            OTHER_OUTBOUND_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = OtherOutbound.filter(tenant_id=tenant_id)
        if filters.get("status"):
            query = query.filter(status=filters["status"])
        if filters.get("reason_type"):
            query = query.filter(reason_type=filters["reason_type"])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])
        if filters.get("scoped_ids") is not None:
            query = query.filter(id__in=filters["scoped_ids"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=OTHER_OUTBOUND_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=OTHER_OUTBOUND_KEYWORD_FIELDS,
            doc_date_field="delivery_time",
            doc_start_date=filters.get("delivery_start_date"),
            doc_end_date=filters.get("delivery_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        outbounds = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_outbound_hub_list_capabilities,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_other_outbound_lifecycle

        out: List[OtherOutboundListResponse] = []
        for outbound in outbounds:
            resp = OtherOutboundListResponse.model_validate(outbound)
            resp.lifecycle = get_other_outbound_lifecycle(outbound, milestones=[])
            out.append(resp)
        outbound_ids = [int(o.id) for o in outbounds]
        item_counts = await batch_document_item_counts(
            tenant_id, OtherOutboundItem, "outbound_id", outbound_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, OtherOutboundItem, "outbound_id", outbound_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, OtherOutboundItem, "outbound_id", outbound_ids
        )
        other_audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "other_outbound"
        )
        enriched = enrich_outbound_hub_list_capabilities(
            outbounds,
            out,
            "other_outbound",
            item_counts=item_counts,
            item_previews=item_previews,
            quantity_units=quantity_units,
            audit_required=other_audit_required,
        )
        enriched = await _enrich_doc_list_audit_field(
            tenant_id,
            "other_outbound",
            enriched,
            current_user=filters.get("current_user"),
        )
        return enriched, total

    async def update_other_outbound(
        self,
        tenant_id: int,
        outbound_id: int,
        outbound_data: OtherOutboundUpdate,
        updated_by: int
    ) -> OtherOutboundResponse:
        """更新其他出库单（确认出库前：表头/明细数量与库位/批号）"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )
        from apps.master_data.models.material import Material

        async with in_transaction():
            outbound = await OtherOutbound.get_or_none(
                tenant_id=tenant_id, id=outbound_id, deleted_at__isnull=True
            )
            if not outbound:
                raise NotFoundError(f"其他出库单不存在: {outbound_id}")
            assert_outbound_hub_capability(outbound, "update", outbound_type="other_outbound")
            user_info = await self.get_user_info(updated_by)
            header_dump = outbound_data.model_dump(
                exclude_unset=True, exclude={"items", "outbound_code"}
            )
            if header_dump:
                from apps.kuaizhizao.utils.kingdee_warehouse_operator_utils import (
                    sync_other_outbound_picker_operator_fields,
                )

                if "picker_id" in header_dump or "picker_operator_number" in header_dump:
                    await sync_other_outbound_picker_operator_fields(tenant_id, header_dump)
                header_dump["updated_by"] = updated_by
                header_dump["updated_by_name"] = user_info["name"]
                await OtherOutbound.filter(tenant_id=tenant_id, id=outbound_id).update(**header_dump)
                outbound = await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)

            if outbound_data.items is not None:
                existing = {
                    int(i.id): i
                    for i in await OtherOutboundItem.filter(
                        tenant_id=tenant_id,
                        outbound_id=outbound_id,
                    ).all()
                }
                if not outbound_data.items:
                    raise ValidationError("出库明细不能为空")
                material_ids = list(
                    {int(existing[int(line.id)].material_id) for line in outbound_data.items if int(line.id) in existing}
                )
                materials = (
                    await Material.filter(
                        tenant_id=tenant_id,
                        id__in=material_ids,
                        deleted_at__isnull=True,
                    ).all()
                    if material_ids
                    else []
                )
                material_by_id = {m.id: m for m in materials}

                for line in outbound_data.items:
                    item = existing.get(int(line.id))
                    if not item:
                        raise ValidationError(f"出库明细不存在或不属于本单: {line.id}")
                    item_updates: dict = {}
                    qty = Decimal(str(item.outbound_quantity or 0))
                    if line.outbound_quantity is not None:
                        qty = Decimal(str(line.outbound_quantity))
                        if qty <= 0:
                            raise ValidationError(f"物料 {item.material_code} 出库数量须大于 0")
                        item_updates["outbound_quantity"] = qty

                    line_fields = getattr(line, "model_fields_set", set()) or set()
                    if "unit_price" in line_fields and line.unit_price is not None:
                        unit_price = Decimal(str(line.unit_price))
                        if unit_price < 0:
                            raise ValidationError(f"物料 {item.material_code} 单价不能为负")
                        item_updates["unit_price"] = unit_price
                    else:
                        unit_price = Decimal(str(item_updates.get("unit_price", item.unit_price or 0)))
                    effective_qty = Decimal(str(item_updates.get("outbound_quantity", qty)))
                    item_updates["total_amount"] = effective_qty * unit_price

                    if "location_id" in line_fields:
                        if line.location_id is None or int(line.location_id) <= 0:
                            item_updates["location_id"] = None
                            item_updates["location_code"] = None
                        else:
                            item_updates["location_id"] = int(line.location_id)
                            item_updates["location_code"] = (
                                str(line.location_code or "").strip() or f"库位{line.location_id}"
                            )
                    elif "location_code" in line_fields:
                        code = str(line.location_code or "").strip()
                        item_updates["location_code"] = code or None
                        if not code:
                            item_updates["location_id"] = None
                    if line.notes is not None:
                        item_updates["notes"] = line.notes
                    item_updates.update(_document_line_dual_quantity_update_fields(line))

                    cleaned_allocs = _clean_outbound_batch_allocations(line.batch_allocations)

                    if len(cleaned_allocs) > 1:
                        if qty <= 0:
                            raise ValidationError(f"物料 {item.material_code} 出库数量须大于 0")
                        await self._split_other_outbound_item_for_batch_allocations(
                            tenant_id=tenant_id,
                            outbound_id=outbound_id,
                            item=item,
                            cleaned_allocs=cleaned_allocs,
                            target_qty=qty,
                            item_update=item_updates,
                        )
                        continue

                    if cleaned_allocs:
                        item_updates["batch_number"] = cleaned_allocs[0][0]
                    elif line.batch_number is not None:
                        item_updates["batch_number"] = str(line.batch_number).strip() or None

                    mat = material_by_id.get(item.material_id)
                    effective_batch = (
                        item_updates.get("batch_number")
                        if "batch_number" in item_updates
                        else getattr(item, "batch_number", None)
                    )
                    if mat:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=mat,
                            batch_number=effective_batch,
                            serial_numbers=None,
                            quantity=qty,
                            scene="其他出库编辑",
                        )
                    if item_updates:
                        await OtherOutboundItem.filter(tenant_id=tenant_id, id=item.id).update(
                            **item_updates
                        )

                all_items = await OtherOutboundItem.filter(
                    tenant_id=tenant_id,
                    outbound_id=outbound_id,
                ).all()
                total_quantity = sum(
                    (Decimal(str(it.outbound_quantity or 0)) for it in all_items),
                    Decimal("0"),
                )
                total_amount = sum(
                    (Decimal(str(it.total_amount or 0)) for it in all_items),
                    Decimal("0"),
                )
                await OtherOutbound.filter(tenant_id=tenant_id, id=outbound_id).update(
                    total_quantity=total_quantity,
                    total_amount=total_amount,
                    updated_by=updated_by,
                    updated_by_name=user_info["name"],
                )

            result = OtherOutboundResponse.model_validate(
                await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)
            )

        # 有金蝶关联时编辑：删远程并清关联（增删行无官方字段时用重建；下次确认全量推送）
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_other_outbound_kingdee_after_delete,
        )

        await sync_other_outbound_kingdee_after_delete(
            tenant_id, outbound_id, acting_user_id=updated_by
        )
        return result

    async def delete_other_outbound(self, tenant_id: int, outbound_id: int) -> bool:
        """删除其他出库单（未审核/待出库未过审/已取消可删；审核通过后须先撤销审核）。"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_other_outbound_kingdee_after_delete,
        )
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_delete,
        )

        await sync_other_outbound_kingdee_after_delete(
            tenant_id, outbound_id, acting_user_id=0
        )
        outbound = await OtherOutbound.get_or_none(tenant_id=tenant_id, id=outbound_id)
        if not outbound:
            raise NotFoundError(f"其他出库单不存在: {outbound_id}")
        await assert_outbound_hub_delete(tenant_id, outbound, "other_outbound")

        await OtherOutbound.filter(tenant_id=tenant_id, id=outbound_id).update(
            is_active=False,
            deleted_at=resolve_business_datetime()
        )
        return True

    async def _split_other_outbound_item_for_batch_allocations(
        self,
        tenant_id: int,
        outbound_id: int,
        item: OtherOutboundItem,
        cleaned_allocs: List[Tuple[str, Decimal]],
        target_qty: Decimal,
        item_update: Dict[str, Any],
    ) -> None:
        """其他出库多批分摊：更新首行并按批克隆追加明细。"""
        qty_eps = Decimal("0.0001")
        alloc_sum = sum((q for _, q in cleaned_allocs), Decimal(0))
        if abs(alloc_sum - target_qty) > qty_eps:
            raise ValidationError(
                f"物料 {item.material_code} 多批分摊合计({alloc_sum})须等于本行出库量({target_qty})"
            )
        first_batch, first_qty = cleaned_allocs[0]
        unit_price = Decimal(str(item.unit_price or 0))
        item_update["batch_number"] = first_batch
        item_update["outbound_quantity"] = first_qty
        item_update["total_amount"] = first_qty * unit_price
        await OtherOutboundItem.filter(
            tenant_id=tenant_id, id=item.id, outbound_id=outbound_id
        ).update(**item_update)
        item = await OtherOutboundItem.get(tenant_id=tenant_id, id=item.id)
        for batch_no, qty in cleaned_allocs[1:]:
            await OtherOutboundItem.create(
                tenant_id=tenant_id,
                outbound_id=outbound_id,
                material_id=item.material_id,
                material_code=item.material_code,
                material_name=item.material_name,
                material_spec=item.material_spec,
                material_unit=item.material_unit,
                **_document_line_dual_quantity_write_kwargs(item),
                outbound_quantity=qty,
                unit_price=item.unit_price,
                total_amount=qty * unit_price,
                warehouse_id=getattr(item, "warehouse_id", None),
                warehouse_name=getattr(item, "warehouse_name", None),
                location_id=item.location_id,
                location_code=item.location_code,
                batch_number=batch_no,
                expiry_date=item.expiry_date,
                status=item.status or "待出库",
                notes=item.notes,
            )

    async def _apply_other_outbound_confirm_item_updates(
        self,
        tenant_id: int,
        outbound_id: int,
        items: List[OutboundConfirmationItem],
    ) -> None:
        """确认其他出库前写入库位/批号；多批分摊时按批拆明细。"""
        for item_data in items:
            item = await OtherOutboundItem.get_or_none(
                tenant_id=tenant_id, id=item_data.item_id, outbound_id=outbound_id
            )
            if not item:
                raise NotFoundError(f"出库明细不存在: {item_data.item_id}")

            item_update: Dict[str, Any] = {}
            if item_data.location_id:
                item_update["location_id"] = item_data.location_id
                item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"

            cleaned_allocs = _clean_outbound_batch_allocations(item_data.batch_allocations)
            _apply_confirm_ledger_quantities_to_item_update(
                item_update,
                item_data,
                quantity_field="outbound_quantity",
            )

            if len(cleaned_allocs) > 1:
                target_raw = (
                    item_update["outbound_quantity"]
                    if "outbound_quantity" in item_update
                    else (item.outbound_quantity or 0)
                )
                target_qty = Decimal(str(target_raw))
                if target_qty <= 0:
                    raise ValidationError(f"物料 {item.material_code} 出库数量须大于 0")
                await self._split_other_outbound_item_for_batch_allocations(
                    tenant_id=tenant_id,
                    outbound_id=outbound_id,
                    item=item,
                    cleaned_allocs=cleaned_allocs,
                    target_qty=target_qty,
                    item_update=item_update,
                )
                continue

            if cleaned_allocs:
                item_update["batch_number"] = cleaned_allocs[0][0]
            elif item_data.batch_number:
                item_update["batch_number"] = str(item_data.batch_number).strip() or None

            if item_update:
                await OtherOutboundItem.filter(
                    tenant_id=tenant_id, id=item_data.item_id, outbound_id=outbound_id
                ).update(**item_update)

    async def confirm_outbound(
        self,
        tenant_id: int,
        outbound_id: int,
        confirmed_by: int,
        confirmation_data: Optional[OutboundConfirmationRequest] = None,
    ) -> OtherOutboundResponse:
        """确认出库"""
        async with in_transaction():
            outbound = await self.get_other_outbound_by_id(tenant_id, outbound_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(outbound, "confirm", outbound_type="other_outbound")

            if outbound.status != "待出库":
                raise BusinessLogicError("只有待出库状态的其他出库单才能确认出库")
            if not outbound.items or all((item.outbound_quantity or Decimal(0)) <= 0 for item in outbound.items):
                raise BusinessLogicError("请至少添加一条有效出库明细（数量大于0）")

            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                if update_dict:
                    await OtherOutbound.filter(tenant_id=tenant_id, id=outbound_id).update(**update_dict)
                    outbound = await self.get_other_outbound_by_id(tenant_id, outbound_id)

                if confirmation_data.items:
                    await self._apply_other_outbound_confirm_item_updates(
                        tenant_id=tenant_id,
                        outbound_id=outbound_id,
                        items=confirmation_data.items,
                    )

            deliverer_name = await self.get_user_name(confirmed_by)
            delivery_time = coerce_business_datetime_to_utc(
                confirmation_data.delivery_time
                if confirmation_data and confirmation_data.delivery_time
                else getattr(outbound, "delivery_time", None)
            )
            await OtherOutbound.filter(tenant_id=tenant_id, id=outbound_id).update(
                status="已出库",
                deliverer_id=confirmed_by,
                deliverer_name=deliverer_name,
                delivery_time=delivery_time,
                updated_by=confirmed_by,
                updated_by_name=deliverer_name,
            )
            fresh_items_for_status = await OtherOutboundItem.filter(
                tenant_id=tenant_id, outbound_id=outbound_id
            ).all()
            for item in fresh_items_for_status:
                await OtherOutboundItem.filter(
                    tenant_id=tenant_id,
                    id=item.id
                ).update(status="已出库", delivery_time=delivery_time)

            # 更新库存（扣减库存）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                outbound_obj = await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)
                fresh_items = await OtherOutboundItem.filter(
                    tenant_id=tenant_id, outbound_id=outbound_id
                ).all()
                biz_config = await BusinessConfigService().get_business_config(tenant_id)
                enforce_fifo = (
                    biz_config.get("parameters", {})
                    .get("warehouse", {})
                    .get("fifo", False)
                )
                material_ids = list({int(it.material_id) for it in fresh_items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                confirm_items = (
                    confirmation_data.items
                    if confirmation_data is not None and confirmation_data.items
                    else []
                )
                confirm_by_item_id = {
                    int(row.item_id): row for row in confirm_items
                }
                for item in fresh_items:
                    qty = Decimal(str(item.outbound_quantity or 0))
                    if qty <= 0:
                        continue
                    line_wh = getattr(item, "warehouse_id", None) or outbound_obj.warehouse_id
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                        confirmation_item=confirm_by_item_id.get(int(item.id)),
                    )
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=line_wh,
                        batch_no=item.batch_number or None,
                        source_type="other_outbound",
                        source_doc_id=outbound_id,
                        source_doc_code=outbound_obj.outbound_code,
                        enforce_fifo=enforce_fifo,
                    movement_type="other_outbound",
                    operator_id=confirmed_by,
                    operator_name=None,
                )
            except ValueError as inv_e:
                logger.error("其他出库确认-更新库存失败: %s", inv_e)
                raise BusinessLogicError(str(inv_e) or "库存不足，无法出库")
            except Exception as inv_e:
                logger.error("其他出库确认-更新库存失败: %s", inv_e)
                raise

            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService
                fresh_items = await OtherOutboundItem.filter(
                    tenant_id=tenant_id, outbound_id=outbound_id
                ).all()
                await InventoryCostService().apply_other_outbound_costs(tenant_id, fresh_items)
            except Exception as cost_e:
                logger.error("其他出库确认-成本回写失败: %s", cost_e)
                raise BusinessLogicError(f"出库成本回写失败: {cost_e}")

            try:
                require_finance_orm()
                from apps.kuaizhizao.finance.services.finance_integration_hooks import (
                    record_finance_accounting_event,
                )

                outbound_fresh = await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)
                amount = Decimal("0")
                for it in await OtherOutboundItem.filter(tenant_id=tenant_id, outbound_id=outbound_id):
                    amount += Decimal(str(getattr(it, "amount", 0) or getattr(it, "outbound_amount", 0) or 0))
                await record_finance_accounting_event(
                    tenant_id=tenant_id,
                    event_type="WAREHOUSE_OUTBOUND",
                    business_type="inventory",
                    source_doc_type="other_outbound",
                    source_doc_id=outbound_id,
                    source_doc_code=getattr(outbound_fresh, "outbound_code", None),
                    target_doc_type="other_outbound",
                    target_doc_id=outbound_id,
                    target_doc_code=getattr(outbound_fresh, "outbound_code", None),
                    amount=amount or None,
                    operator_id=confirmed_by,
                    notes=f"其他出库确认 {getattr(outbound_fresh, 'outbound_code', outbound_id)}",
                )
            except Exception as ev_e:
                logger.warning("其他出库确认-会计事件失败: %s", ev_e)

            result = OtherOutboundResponse.model_validate(
                await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)
            )

        from core.services.integration.document_push_silent import maybe_silent_push_after_audit

        push_error = await maybe_silent_push_after_audit(
            tenant_id=tenant_id,
            user_id=confirmed_by,
            entity_type="other_outbound",
            entity_id=outbound_id,
            action="confirm",
        )
        if push_error:
            try:
                await self.withdraw_confirmation(
                    tenant_id, outbound_id, updated_by=confirmed_by
                )
            except Exception as compensate_exc:
                raise BusinessLogicError(
                    f"推送金蝶失败：{push_error}；撤回本地出库亦失败：{compensate_exc}"
                ) from compensate_exc
            raise BusinessLogicError(f"推送金蝶失败，已撤回本地出库：{push_error}")
        return result

    async def withdraw_confirmation(
        self,
        tenant_id: int,
        outbound_id: int,
        updated_by: int,
    ) -> OtherOutboundResponse:
        """撤回确认出库"""
        from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
            sync_other_outbound_kingdee_after_withdraw,
        )

        kingdee_withdraw_warning = await sync_other_outbound_kingdee_after_withdraw(
            tenant_id,
            outbound_id,
            acting_user_id=updated_by,
        )
        async with in_transaction():
            outbound = await self.get_other_outbound_by_id(tenant_id, outbound_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(outbound, "withdraw", outbound_type="other_outbound")

            if outbound.status != "已出库":
                raise BusinessLogicError("只有已出库状态的其他出库单才能撤回确认")

            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                outbound_obj = await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)
                items = await OtherOutboundItem.filter(tenant_id=tenant_id, outbound_id=outbound_id).all()
                material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)

                for item in items:
                    qty = Decimal(str(item.outbound_quantity or 0))
                    if qty <= 0:
                        continue
                    line_wh = getattr(item, "warehouse_id", None) or outbound_obj.warehouse_id
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    await InventoryService.increase_stock(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=line_wh,
                        batch_no=item.batch_number or None,
                        source_type="other_outbound_revoke",
                        source_doc_id=outbound_id,
                        source_doc_code=outbound_obj.outbound_code,
                    movement_type="other_outbound",
                    operator_id=updated_by,
                    operator_name=None,
                )

                await OtherOutbound.filter(tenant_id=tenant_id, id=outbound_id).update(
                    status="待出库",
                    deliverer_id=None,
                    deliverer_name=None,
                    delivery_time=None,
                    updated_by=updated_by,
                )
                await OtherOutboundItem.filter(
                    tenant_id=tenant_id, outbound_id=outbound_id
                ).update(status="待出库", delivery_time=None)
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回其他出库确认-未知错误: %s", e)
                raise BusinessLogicError(f"系统错误: {str(e)}")

            result = OtherOutboundResponse.model_validate(
                await OtherOutbound.get(tenant_id=tenant_id, id=outbound_id)
            )
            if kingdee_withdraw_warning:
                result.external_withdraw_message = kingdee_withdraw_warning
            return result


class MaterialBorrowService(AppBaseService[MaterialBorrow]):
    """借料单服务"""

    def __init__(self):
        super().__init__(MaterialBorrow)

    async def create_material_borrow(
        self,
        tenant_id: int,
        borrow_data: MaterialBorrowCreate,
        created_by: int
    ) -> MaterialBorrowResponse:
        """创建借料单。

        开启「自动出库」时，建单与确认借出必须同事务：确认失败须整单回滚，
        禁止留下待借出单据占用单号，导致改仓后再保存撞唯一约束 500。
        """
        location_required, auto_outbound_enabled = await _get_warehouse_policy_flags(tenant_id)

        # 发号在业务事务外：generate_code 自带 FOR UPDATE，与确认同事务嵌套易挂起
        if borrow_data.borrow_code:
            code = borrow_data.borrow_code
        else:
            today = today_site_str()
            code = await self.generate_code(tenant_id, "MATERIAL_BORROW_CODE", prefix=f"MB{today}")

        existing = await MaterialBorrow.filter(
            tenant_id=tenant_id,
            borrow_code=code,
            deleted_at__isnull=True,
        ).exists()
        if existing:
            raise ValidationError(
                f"借料单号已存在：{code}。若上次保存已建单但出库失败，请删除该待借出单据，"
                f"或清空编号后重新打开新建以获取新单号"
            )

        async with in_transaction():
            user_info = await self.get_user_info(created_by)

            dump = borrow_data.model_dump(exclude_unset=True, exclude={"items", "borrow_code"})

            borrow = await MaterialBorrow.create(
                tenant_id=tenant_id,
                borrow_code=code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **dump
            )

            items = getattr(borrow_data, "items", None) or []
            total_quantity = Decimal(0)
            borrow_line_rows: List[MaterialBorrowItem] = []
            for item_data in items:
                qty = Decimal(str(item_data.borrow_quantity))
                material_label = (
                    getattr(item_data, "material_name", None)
                    or getattr(item_data, "material_code", "未知物料")
                )
                item_dump = item_data.model_dump(
                    exclude_unset=True, exclude={"borrow_quantity", "returned_quantity"}
                )
                # 明细仓与表头一致：未显式带仓时写入表头仓，避免过账落到物料默认仓
                if not item_dump.get("warehouse_id"):
                    item_dump["warehouse_id"] = borrow.warehouse_id
                    item_dump["warehouse_name"] = borrow.warehouse_name
                await _resolve_line_location_into_mapping(
                    tenant_id,
                    warehouse_id=item_dump.get("warehouse_id"),
                    location_id=item_dump.get("location_id"),
                    location_code=item_dump.get("location_code"),
                    material_label=material_label,
                    direction_label="出库",
                    target=item_dump,
                )
                _validate_location_if_required(
                    location_required=location_required,
                    location_id=item_dump.get("location_id"),
                    location_code=item_dump.get("location_code"),
                    scene="借料",
                    material_label=material_label,
                )
                borrow_line_rows.append(
                    MaterialBorrowItem(
                        tenant_id=tenant_id,
                        borrow_id=borrow.id,
                        borrow_quantity=qty,
                        returned_quantity=Decimal(0),
                        **item_dump,
                    )
                )
                total_quantity += qty
            if borrow_line_rows:
                await MaterialBorrowItem.bulk_create(borrow_line_rows)

            await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow.id).update(total_quantity=total_quantity)

            if auto_outbound_enabled and (getattr(borrow, "status", None) or "待借出") == "待借出":
                return await self.confirm_borrow(
                    tenant_id=tenant_id,
                    borrow_id=borrow.id,
                    confirmed_by=created_by,
                )

            return MaterialBorrowResponse.model_validate(
                await MaterialBorrow.get(tenant_id=tenant_id, id=borrow.id)
            )

    async def get_material_borrow_by_id(
        self,
        tenant_id: int,
        borrow_id: int
    ) -> MaterialBorrowWithItemsResponse:
        """根据ID获取借料单（含明细）"""
        borrow = await MaterialBorrow.get_or_none(tenant_id=tenant_id, id=borrow_id, deleted_at__isnull=True)
        if not borrow:
            raise NotFoundError(f"借料单不存在: {borrow_id}")

        items = await MaterialBorrowItem.filter(tenant_id=tenant_id, borrow_id=borrow_id).all()
        from apps.kuaizhizao.services.document_lifecycle_service import get_material_borrow_lifecycle

        response = MaterialBorrowWithItemsResponse.model_validate(borrow)
        response.items = [MaterialBorrowItemResponse.model_validate(i) for i in items]
        response.lifecycle = get_material_borrow_lifecycle(borrow)
        return response

    async def list_material_borrows(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        **filters
    ) -> tuple[List[MaterialBorrowListResponse], int]:
        """获取借料单列表"""
        from apps.kuaizhizao.services.warehouse_list_core import (
            MATERIAL_BORROW_KEYWORD_FIELDS,
            MATERIAL_BORROW_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = MaterialBorrow.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if filters.get("status"):
            query = query.filter(status=filters["status"])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])
        if filters.get("scoped_ids") is not None:
            query = query.filter(id__in=filters["scoped_ids"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=MATERIAL_BORROW_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=MATERIAL_BORROW_KEYWORD_FIELDS,
            doc_date_field="borrow_time",
            doc_start_date=filters.get("borrow_start_date"),
            doc_end_date=filters.get("borrow_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        borrows = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_outbound_hub_list_capabilities,
        )
        from apps.kuaizhizao.services.document_lifecycle_service import get_material_borrow_lifecycle

        out: List[MaterialBorrowListResponse] = []
        for borrow in borrows:
            resp = MaterialBorrowListResponse.model_validate(borrow)
            resp.lifecycle = get_material_borrow_lifecycle(borrow, milestones=[])
            out.append(resp)
        borrow_ids = [int(b.id) for b in borrows]
        item_counts = await batch_document_item_counts(
            tenant_id, MaterialBorrowItem, "borrow_id", borrow_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, MaterialBorrowItem, "borrow_id", borrow_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, MaterialBorrowItem, "borrow_id", borrow_ids
        )
        borrow_audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "material_borrow"
        )
        enriched = enrich_outbound_hub_list_capabilities(
            borrows,
            out,
            "material_borrow",
            item_counts=item_counts,
            item_previews=item_previews,
            quantity_units=quantity_units,
            audit_required=borrow_audit_required,
        )
        enriched = await _enrich_doc_list_audit_field(
            tenant_id,
            "material_borrow",
            enriched,
            current_user=filters.get("current_user"),
        )
        return enriched, total

    async def update_material_borrow(
        self,
        tenant_id: int,
        borrow_id: int,
        borrow_data: MaterialBorrowUpdate,
        updated_by: int
    ) -> MaterialBorrowResponse:
        """更新借料单（确认借出前：表头/明细数量与仓库/库位/批号）"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_capability,
        )
        from apps.master_data.models.material import Material

        borrow = await self.get_material_borrow_by_id(tenant_id, borrow_id)
        assert_outbound_hub_capability(borrow, "update", outbound_type="material_borrow")

        async with in_transaction():
            user_info = await self.get_user_info(updated_by)
            header_dump = borrow_data.model_dump(exclude_unset=True, exclude={"items", "borrow_code"})
            if header_dump:
                header_dump["updated_by"] = updated_by
                header_dump["updated_by_name"] = user_info["name"]
                await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow_id).update(**header_dump)

            if borrow_data.items is not None:
                existing = {
                    int(i.id): i
                    for i in await MaterialBorrowItem.filter(
                        tenant_id=tenant_id,
                        borrow_id=borrow_id,
                    ).all()
                }
                if not borrow_data.items:
                    raise ValidationError("借料明细不能为空")
                material_ids = list(
                    {int(existing[int(line.id)].material_id) for line in borrow_data.items if int(line.id) in existing}
                )
                materials = (
                    await Material.filter(
                        tenant_id=tenant_id,
                        id__in=material_ids,
                        deleted_at__isnull=True,
                    ).all()
                    if material_ids
                    else []
                )
                material_by_id = {m.id: m for m in materials}

                for line in borrow_data.items:
                    item = existing.get(int(line.id))
                    if not item:
                        raise ValidationError(f"借料明细不存在或不属于本单: {line.id}")
                    item_updates: dict = {}
                    qty = Decimal(str(item.borrow_quantity or 0))
                    if line.borrow_quantity is not None:
                        qty = Decimal(str(line.borrow_quantity))
                        if qty <= 0:
                            raise ValidationError(f"物料 {item.material_code} 借出数量须大于 0")
                        item_updates["borrow_quantity"] = qty

                    line_fields = getattr(line, "model_fields_set", set()) or set()
                    if "warehouse_id" in line_fields:
                        wid = int(line.warehouse_id or 0)
                        if wid <= 0:
                            raise ValidationError(f"物料 {item.material_code} 须选择出库仓库")
                        item_updates["warehouse_id"] = wid
                        item_updates["warehouse_name"] = await _resolve_warehouse_name_by_id(
                            tenant_id,
                            wid,
                            line.warehouse_name,
                        )
                    if "location_id" in line_fields:
                        if line.location_id is None or int(line.location_id) <= 0:
                            item_updates["location_id"] = None
                            item_updates["location_code"] = None
                        else:
                            item_updates["location_id"] = int(line.location_id)
                            item_updates["location_code"] = (
                                str(line.location_code or "").strip() or f"库位{line.location_id}"
                            )
                    elif "location_code" in line_fields:
                        code = str(line.location_code or "").strip()
                        item_updates["location_code"] = code or None
                        if not code:
                            item_updates["location_id"] = None
                    if line.notes is not None:
                        item_updates["notes"] = line.notes

                    cleaned_allocs = _clean_outbound_batch_allocations(line.batch_allocations)

                    if len(cleaned_allocs) > 1:
                        if qty <= 0:
                            raise ValidationError(f"物料 {item.material_code} 借出数量须大于 0")
                        await self._split_material_borrow_item_for_batch_allocations(
                            tenant_id=tenant_id,
                            borrow_id=borrow_id,
                            item=item,
                            cleaned_allocs=cleaned_allocs,
                            target_qty=qty,
                            item_update=item_updates,
                        )
                        continue

                    if cleaned_allocs:
                        item_updates["batch_number"] = cleaned_allocs[0][0]
                    elif line.batch_number is not None:
                        item_updates["batch_number"] = str(line.batch_number).strip() or None

                    mat = material_by_id.get(item.material_id)
                    effective_batch = (
                        item_updates.get("batch_number")
                        if "batch_number" in item_updates
                        else getattr(item, "batch_number", None)
                    )
                    if mat:
                        await _validate_batch_serial_policy(
                            tenant_id=tenant_id,
                            material=mat,
                            batch_number=effective_batch,
                            serial_numbers=None,
                            quantity=qty,
                            scene="借料编辑",
                        )
                    if item_updates:
                        await MaterialBorrowItem.filter(tenant_id=tenant_id, id=item.id).update(
                            **item_updates
                        )

                all_items = await MaterialBorrowItem.filter(
                    tenant_id=tenant_id,
                    borrow_id=borrow_id,
                ).all()
                total_quantity = sum(
                    (Decimal(str(it.borrow_quantity or 0)) for it in all_items),
                    Decimal("0"),
                )
                await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow_id).update(
                    total_quantity=total_quantity,
                    updated_by=updated_by,
                    updated_by_name=user_info["name"],
                )

            return MaterialBorrowResponse.model_validate(
                await MaterialBorrow.get(tenant_id=tenant_id, id=borrow_id)
            )

    async def delete_material_borrow(self, tenant_id: int, borrow_id: int) -> bool:
        """删除借料单（未审核/待借出未过审可删；审核通过后须先撤销审核）。"""
        from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
            assert_outbound_hub_delete,
        )

        borrow = await MaterialBorrow.get_or_none(tenant_id=tenant_id, id=borrow_id, deleted_at__isnull=True)
        if not borrow:
            raise NotFoundError(f"借料单不存在: {borrow_id}")
        await assert_outbound_hub_delete(tenant_id, borrow, "material_borrow")

        await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow_id).update(
            deleted_at=resolve_business_datetime()
        )
        return True

    async def _split_material_borrow_item_for_batch_allocations(
        self,
        tenant_id: int,
        borrow_id: int,
        item: MaterialBorrowItem,
        cleaned_allocs: List[Tuple[str, Decimal]],
        target_qty: Decimal,
        item_update: Dict[str, Any],
    ) -> None:
        """借料多批分摊：更新首行并按批克隆追加明细。"""
        qty_eps = Decimal("0.0001")
        alloc_sum = sum((q for _, q in cleaned_allocs), Decimal(0))
        if abs(alloc_sum - target_qty) > qty_eps:
            raise ValidationError(
                f"物料 {item.material_code} 多批分摊合计({alloc_sum})须等于本行借出量({target_qty})"
            )
        first_batch, first_qty = cleaned_allocs[0]
        item_update["batch_number"] = first_batch
        item_update["borrow_quantity"] = first_qty
        await MaterialBorrowItem.filter(
            tenant_id=tenant_id, id=item.id, borrow_id=borrow_id
        ).update(**item_update)
        item = await MaterialBorrowItem.get(tenant_id=tenant_id, id=item.id)
        for batch_no, qty in cleaned_allocs[1:]:
            await MaterialBorrowItem.create(
                tenant_id=tenant_id,
                borrow_id=borrow_id,
                material_id=item.material_id,
                material_code=item.material_code,
                material_name=item.material_name,
                material_spec=item.material_spec,
                material_unit=item.material_unit,
                borrow_quantity=qty,
                returned_quantity=Decimal(0),
                warehouse_id=item.warehouse_id,
                warehouse_name=item.warehouse_name,
                location_id=item.location_id,
                location_code=item.location_code,
                batch_number=batch_no,
                expiry_date=item.expiry_date,
                status=item.status or "待借出",
                notes=item.notes,
            )

    async def _apply_material_borrow_confirm_item_updates(
        self,
        tenant_id: int,
        borrow_id: int,
        items: List[OutboundConfirmationItem],
    ) -> None:
        """确认借出前写入库位/批号；多批分摊时按批拆明细。"""
        for item_data in items:
            item = await MaterialBorrowItem.get_or_none(
                tenant_id=tenant_id, id=item_data.item_id, borrow_id=borrow_id
            )
            if not item:
                raise NotFoundError(f"借料明细不存在: {item_data.item_id}")

            item_update: Dict[str, Any] = {}
            if item_data.warehouse_id:
                item_update["warehouse_id"] = item_data.warehouse_id
                item_update["warehouse_name"] = await _resolve_warehouse_name_by_id(
                    tenant_id,
                    item_data.warehouse_id,
                    item_data.warehouse_name,
                )
            if item_data.location_id:
                item_update["location_id"] = item_data.location_id
                item_update["location_code"] = item_data.location_code or f"库位{item_data.location_id}"

            cleaned_allocs = _clean_outbound_batch_allocations(item_data.batch_allocations)

            if len(cleaned_allocs) > 1:
                target_qty = Decimal(str(item.borrow_quantity or 0))
                if target_qty <= 0:
                    raise ValidationError(f"物料 {item.material_code} 借出数量须大于 0")
                await self._split_material_borrow_item_for_batch_allocations(
                    tenant_id=tenant_id,
                    borrow_id=borrow_id,
                    item=item,
                    cleaned_allocs=cleaned_allocs,
                    target_qty=target_qty,
                    item_update=item_update,
                )
                continue

            if cleaned_allocs:
                item_update["batch_number"] = cleaned_allocs[0][0]
            elif item_data.batch_number:
                item_update["batch_number"] = str(item_data.batch_number).strip() or None

            if item_update:
                await MaterialBorrowItem.filter(
                    tenant_id=tenant_id, id=item_data.item_id, borrow_id=borrow_id
                ).update(**item_update)

    async def confirm_borrow(
        self,
        tenant_id: int,
        borrow_id: int,
        confirmed_by: int,
        confirmation_data: Optional[OutboundConfirmationRequest] = None,
    ) -> MaterialBorrowResponse:
        """确认借出。

        使用 reuse_or_begin_transaction：可被 create 外层事务复用，
        使「建单+自动出库」失败时整单回滚。
        """
        async with reuse_or_begin_transaction():
            borrow = await self.get_material_borrow_by_id(tenant_id, borrow_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(borrow, "confirm", outbound_type="material_borrow")

            if borrow.status != "待借出":
                raise BusinessLogicError("只有待借出状态的借料单才能确认借出")

            if confirmation_data:
                update_dict = {}
                if confirmation_data.warehouse_id:
                    update_dict["warehouse_id"] = confirmation_data.warehouse_id
                    update_dict["warehouse_name"] = await _resolve_warehouse_name_by_id(
                        tenant_id,
                        confirmation_data.warehouse_id,
                        confirmation_data.warehouse_name,
                    )
                if confirmation_data.notes:
                    update_dict["notes"] = confirmation_data.notes
                if update_dict:
                    await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow_id).update(**update_dict)
                    borrow = await self.get_material_borrow_by_id(tenant_id, borrow_id)

                if confirmation_data.items:
                    await self._apply_material_borrow_confirm_item_updates(
                        tenant_id=tenant_id,
                        borrow_id=borrow_id,
                        items=confirmation_data.items,
                    )

            borrower_name = await self.get_user_name(confirmed_by)
            borrow_time = coerce_business_datetime_to_utc(
                confirmation_data.delivery_time
                if confirmation_data and confirmation_data.delivery_time
                else getattr(borrow, "borrow_time", None)
            )
            await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow_id).update(
                status="已借出",
                borrower_id=confirmed_by,
                borrower_name=borrower_name,
                borrow_time=borrow_time,
                updated_by=confirmed_by,
                updated_by_name=borrower_name,
            )
            fresh_items_for_status = await MaterialBorrowItem.filter(
                tenant_id=tenant_id, borrow_id=borrow_id
            ).all()
            for item in fresh_items_for_status:
                await MaterialBorrowItem.filter(
                    tenant_id=tenant_id,
                    id=item.id
                ).update(status="已借出", borrow_time=borrow_time)

            # 更新库存（扣减仓库库存）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                borrow_obj = await MaterialBorrow.get(tenant_id=tenant_id, id=borrow_id)
                fresh_items = await MaterialBorrowItem.filter(
                    tenant_id=tenant_id, borrow_id=borrow_id
                ).all()
                biz_config = await BusinessConfigService().get_business_config(tenant_id)
                enforce_fifo = (
                    biz_config.get("parameters", {})
                    .get("warehouse", {})
                    .get("fifo", False)
                )
                material_ids = list({int(it.material_id) for it in fresh_items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                for item in fresh_items:
                    qty = item.borrow_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    # 明细仓优先；缺省用表头借出仓（禁止回落到物料默认仓导致错仓过账）
                    wh_id = item.warehouse_id or borrow_obj.warehouse_id
                    if not wh_id:
                        raise ValidationError(
                            f"借料单 {borrow_obj.borrow_code} 缺少借出仓库，无法确认借出"
                        )
                    await InventoryService._decrease_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        source_type="material_borrow",
                        source_doc_id=borrow_id,
                        source_doc_code=borrow_obj.borrow_code,
                        enforce_fifo=enforce_fifo,
                        movement_type="other_outbound",
                        operator_id=confirmed_by,
                        operator_name=None,
                    )
            except ValueError as inv_e:
                logger.error("借料确认-更新库存失败: %s", inv_e)
                raise BusinessLogicError(str(inv_e) or "库存不足，无法借出")
            except Exception as inv_e:
                logger.error("借料确认-更新库存失败: %s", inv_e)
                raise

            return MaterialBorrowResponse.model_validate(
                await MaterialBorrow.get(tenant_id=tenant_id, id=borrow_id)
            )

    async def withdraw_confirmation(
        self,
        tenant_id: int,
        borrow_id: int,
        updated_by: int,
    ) -> MaterialBorrowResponse:
        """撤回借料确认（库存回冲并恢复待借出）。"""
        async with in_transaction():
            borrow = await self.get_material_borrow_by_id(tenant_id, borrow_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub import (
                assert_outbound_hub_capability,
            )

            assert_outbound_hub_capability(borrow, "withdraw", outbound_type="material_borrow")

            if borrow.status != "已借出":
                raise BusinessLogicError("只有已借出状态的借料单才能撤回借出")

            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                borrow_obj = await MaterialBorrow.get(tenant_id=tenant_id, id=borrow_id)
                items = await MaterialBorrowItem.filter(
                    tenant_id=tenant_id, borrow_id=borrow_id
                ).all()
                material_ids = list({int(it.material_id) for it in items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                for item in items:
                    qty = item.borrow_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    wh_id = item.warehouse_id if item.warehouse_id else None
                    await InventoryService.increase_stock(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        source_type="material_borrow_withdraw",
                        source_doc_id=borrow_id,
                        source_doc_code=borrow_obj.borrow_code,
                    movement_type="other_outbound",
                    operator_id=updated_by,
                    operator_name=None,
                )

                await MaterialBorrow.filter(tenant_id=tenant_id, id=borrow_id).update(
                    status="待借出",
                    borrower_id=None,
                    borrower_name=None,
                    borrow_time=None,
                    updated_by=updated_by,
                )
                await MaterialBorrowItem.filter(
                    tenant_id=tenant_id, borrow_id=borrow_id
                ).update(status="待借出", borrow_time=None)
            except BusinessLogicError:
                raise
            except Exception as e:
                logger.error("撤回借料确认-库存回冲失败: %s", e)
                raise BusinessLogicError(f"撤回失败: {str(e)}")

            return MaterialBorrowResponse.model_validate(
                await MaterialBorrow.get(tenant_id=tenant_id, id=borrow_id)
            )


class MaterialReturnService(AppBaseService[MaterialReturn]):
    """还料单服务"""

    def __init__(self):
        super().__init__(MaterialReturn)

    async def create_material_return(
        self,
        tenant_id: int,
        return_data: MaterialReturnCreate,
        created_by: int,
        *,
        auto_confirm: bool = False,
    ) -> MaterialReturnResponse:
        """创建还料单。

        auto_confirm=True 时建单与确认归还同事务：确认失败整单回滚，
        禁止留下待归还单据占用单号导致再次保存撞唯一约束。
        """
        borrow = await MaterialBorrow.get_or_none(
            tenant_id=tenant_id, id=return_data.borrow_id, deleted_at__isnull=True
        )
        if not borrow:
            raise NotFoundError(f"借料单不存在: {return_data.borrow_id}")

        # 发号在业务事务外，避免与确认同事务嵌套 FOR UPDATE 挂起
        if return_data.return_code:
            code = return_data.return_code
        else:
            today = today_site_str()
            code = await self.generate_code(tenant_id, "MATERIAL_RETURN_CODE", prefix=f"MR{today}")

        existing = await MaterialReturn.filter(
            tenant_id=tenant_id,
            return_code=code,
            deleted_at__isnull=True,
        ).exists()
        if existing:
            raise ValidationError(
                f"还料单号已存在：{code}。若上次保存已建单但确认归还失败，请删除该待归还单据，"
                f"或清空编号后重新打开新建以获取新单号"
            )

        async with in_transaction():
            dump = return_data.model_dump(
                exclude_unset=True,
                exclude={"items", "return_code", "borrow_id", "borrow_code", "audit"},
            )

            user_info = await self.get_user_info(created_by)
            return_obj = await MaterialReturn.create(
                tenant_id=tenant_id,
                return_code=code,
                borrow_id=borrow.id,
                borrow_code=borrow.borrow_code,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **dump
            )

            items = getattr(return_data, "items", None) or []
            total_quantity = Decimal(0)
            borrow_item_ids = list({
                int(getattr(it, "borrow_item_id", 0) or 0)
                for it in items
                if int(getattr(it, "borrow_item_id", 0) or 0) > 0
            })
            borrow_items_by_id = {
                int(row.id): row
                for row in (
                    await MaterialBorrowItem.filter(
                        tenant_id=tenant_id,
                        id__in=borrow_item_ids,
                        borrow_id=borrow.id,
                    ).all()
                    if borrow_item_ids
                    else []
                )
            }
            borrow_items_by_material: Dict[int, Any] = {}
            if any(not int(getattr(it, "borrow_item_id", 0) or 0) for it in items):
                for row in await MaterialBorrowItem.filter(
                    tenant_id=tenant_id,
                    borrow_id=borrow.id,
                ).all():
                    mid = int(getattr(row, "material_id", 0) or 0)
                    if mid > 0 and mid not in borrow_items_by_material:
                        borrow_items_by_material[mid] = row
            mr_line_rows: List[MaterialReturnItem] = []
            for item_data in items:
                qty = Decimal(str(item_data.return_quantity))
                item_dump = item_data.model_dump(
                    exclude_unset=True, exclude={"return_quantity", "audit"}
                )
                # 从借料明细继承批号/库位/到期日，归还回原批次，禁止用户手填旁路
                borrow_item_id = item_dump.get("borrow_item_id") or getattr(item_data, "borrow_item_id", None)
                borrow_item = None
                if borrow_item_id:
                    borrow_item = borrow_items_by_id.get(int(borrow_item_id))
                if borrow_item is None and item_dump.get("material_id"):
                    borrow_item = borrow_items_by_material.get(int(item_dump["material_id"]))
                if borrow_item:
                    if not item_dump.get("batch_number") and borrow_item.batch_number:
                        item_dump["batch_number"] = borrow_item.batch_number
                    if not item_dump.get("expiry_date") and borrow_item.expiry_date:
                        item_dump["expiry_date"] = borrow_item.expiry_date
                    if not item_dump.get("location_id") and borrow_item.location_id:
                        item_dump["location_id"] = borrow_item.location_id
                    if not item_dump.get("location_code") and borrow_item.location_code:
                        item_dump["location_code"] = borrow_item.location_code
                    if not item_dump.get("borrow_item_id"):
                        item_dump["borrow_item_id"] = borrow_item.id
                if not item_dump.get("warehouse_id"):
                    item_dump["warehouse_id"] = return_obj.warehouse_id or borrow.warehouse_id
                    item_dump["warehouse_name"] = return_obj.warehouse_name or borrow.warehouse_name

                mr_line_rows.append(
                    MaterialReturnItem(
                        tenant_id=tenant_id,
                        return_id=return_obj.id,
                        return_quantity=qty,
                        **item_dump,
                    )
                )
                total_quantity += qty
            if mr_line_rows:
                await MaterialReturnItem.bulk_create(mr_line_rows)

            await MaterialReturn.filter(tenant_id=tenant_id, id=return_obj.id).update(
                total_quantity=total_quantity
            )

            if auto_confirm:
                return await self.confirm_return(
                    tenant_id=tenant_id,
                    return_id=return_obj.id,
                    confirmed_by=created_by,
                )

            return MaterialReturnResponse.model_validate(
                await MaterialReturn.get(tenant_id=tenant_id, id=return_obj.id)
            )

    async def get_material_return_by_id(
        self,
        tenant_id: int,
        return_id: int
    ) -> MaterialReturnWithItemsResponse:
        """根据ID获取还料单（含明细）"""
        return_obj = await MaterialReturn.get_or_none(tenant_id=tenant_id, id=return_id, deleted_at__isnull=True)
        if not return_obj:
            raise NotFoundError(f"还料单不存在: {return_id}")

        items = await MaterialReturnItem.filter(tenant_id=tenant_id, return_id=return_id).all()
        from apps.kuaizhizao.services.document_lifecycle_service import get_material_return_lifecycle

        response = MaterialReturnWithItemsResponse.model_validate(return_obj)
        response.items = [MaterialReturnItemResponse.model_validate(i) for i in items]
        response.lifecycle = get_material_return_lifecycle(return_obj)
        return response

    async def list_material_returns(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        **filters
    ) -> tuple[List[MaterialReturnListResponse], int]:
        """获取还料单列表"""
        from apps.kuaizhizao.services.warehouse_list_core import (
            MATERIAL_RETURN_KEYWORD_FIELDS,
            MATERIAL_RETURN_SORTABLE_FIELDS,
            apply_warehouse_doc_list_filters,
        )

        query = MaterialReturn.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if filters.get("status"):
            query = query.filter(status=filters["status"])
        if filters.get("borrow_id"):
            query = query.filter(borrow_id=filters["borrow_id"])
        if filters.get("warehouse_id"):
            query = query.filter(warehouse_id=filters["warehouse_id"])
        if filters.get("scoped_ids") is not None:
            query = query.filter(id__in=filters["scoped_ids"])

        query, order_clause = apply_warehouse_doc_list_filters(
            query,
            keyword=filters.get("keyword"),
            search=filters.get("search"),
            order_by=filters.get("order_by"),
            allowed_fields=MATERIAL_RETURN_SORTABLE_FIELDS,
            default_order="-created_at",
            keyword_fields=MATERIAL_RETURN_KEYWORD_FIELDS,
            doc_date_field="return_time",
            doc_start_date=filters.get("return_start_date"),
            doc_end_date=filters.get("return_end_date"),
            created_start_date=filters.get("created_start_date"),
            created_end_date=filters.get("created_end_date"),
            updated_start_date=filters.get("updated_start_date"),
            updated_end_date=filters.get("updated_end_date"),
        )
        total = await query.count()
        returns = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            batch_document_item_counts,
            batch_document_item_material_previews,
            batch_document_item_homogeneous_units,
            enrich_inbound_hub_list_capabilities,
        )
        from apps.kuaizhizao.models.material_return_item import MaterialReturnItem
        from apps.kuaizhizao.services.document_lifecycle_service import get_material_return_lifecycle

        responses = [MaterialReturnListResponse.model_validate(r) for r in returns]
        for return_obj, resp in zip(returns, responses):
            resp.lifecycle = get_material_return_lifecycle(return_obj, milestones=[])
        return_ids = [r.id for r in returns]
        item_counts = await batch_document_item_counts(
            tenant_id, MaterialReturnItem, "return_id", return_ids
        )
        item_previews = await batch_document_item_material_previews(
            tenant_id, MaterialReturnItem, "return_id", return_ids
        )
        quantity_units = await batch_document_item_homogeneous_units(
            tenant_id, MaterialReturnItem, "return_id", return_ids
        )
        enriched = enrich_inbound_hub_list_capabilities(
            returns,
            responses,
            "material_return",
            item_counts=item_counts,
            item_previews=item_previews,
            quantity_units=quantity_units,
        )
        return enriched, total

    async def update_material_return(
        self,
        tenant_id: int,
        return_id: int,
        return_data: MaterialReturnUpdate,
        updated_by: int
    ) -> MaterialReturnResponse:
        """更新还料单"""
        return_obj = await self.get_material_return_by_id(tenant_id, return_id)
        if return_obj.status != "待归还":
            raise BusinessLogicError("只能更新待归还状态的还料单")

        async with in_transaction():
            dump = return_data.model_dump(
                exclude_unset=True,
                exclude={"return_code", "items", "audit"},
            )
            user_info = await self.get_user_info(updated_by)
            dump["updated_by"] = updated_by
            dump["updated_by_name"] = user_info["name"]

            items = getattr(return_data, "items", None)
            if items is not None:
                borrow = await MaterialBorrow.get_or_none(
                    tenant_id=tenant_id,
                    id=return_obj.borrow_id,
                    deleted_at__isnull=True,
                )
                if not borrow:
                    raise NotFoundError(f"借料单不存在: {return_obj.borrow_id}")
                await MaterialReturnItem.filter(tenant_id=tenant_id, return_id=return_id).delete()
                total_quantity = Decimal(0)
                borrow_item_ids = list({
                    int(getattr(it, "borrow_item_id", 0) or 0)
                    for it in items
                    if int(getattr(it, "borrow_item_id", 0) or 0) > 0
                })
                borrow_items_by_id = {
                    int(row.id): row
                    for row in (
                        await MaterialBorrowItem.filter(
                            tenant_id=tenant_id,
                            id__in=borrow_item_ids,
                            borrow_id=borrow.id,
                        ).all()
                        if borrow_item_ids
                        else []
                    )
                }
                borrow_items_by_material: Dict[int, Any] = {}
                if any(not int(getattr(it, "borrow_item_id", 0) or 0) for it in items):
                    for row in await MaterialBorrowItem.filter(
                        tenant_id=tenant_id,
                        borrow_id=borrow.id,
                    ).all():
                        mid = int(getattr(row, "material_id", 0) or 0)
                        if mid > 0 and mid not in borrow_items_by_material:
                            borrow_items_by_material[mid] = row
                mr_line_rows: List[MaterialReturnItem] = []
                for item_data in items:
                    qty = Decimal(str(item_data.return_quantity))
                    item_dump = item_data.model_dump(
                        exclude_unset=True, exclude={"return_quantity", "audit"}
                    )
                    borrow_item_id = item_dump.get("borrow_item_id") or getattr(
                        item_data, "borrow_item_id", None
                    )
                    borrow_item = None
                    if borrow_item_id:
                        borrow_item = borrow_items_by_id.get(int(borrow_item_id))
                    if borrow_item is None and item_dump.get("material_id"):
                        borrow_item = borrow_items_by_material.get(int(item_dump["material_id"]))
                    if borrow_item:
                        if not item_dump.get("batch_number") and borrow_item.batch_number:
                            item_dump["batch_number"] = borrow_item.batch_number
                        if not item_dump.get("expiry_date") and borrow_item.expiry_date:
                            item_dump["expiry_date"] = borrow_item.expiry_date
                        if not item_dump.get("location_id") and borrow_item.location_id:
                            item_dump["location_id"] = borrow_item.location_id
                        if not item_dump.get("location_code") and borrow_item.location_code:
                            item_dump["location_code"] = borrow_item.location_code
                        if not item_dump.get("borrow_item_id"):
                            item_dump["borrow_item_id"] = borrow_item.id
                    if not item_dump.get("warehouse_id"):
                        item_dump["warehouse_id"] = return_obj.warehouse_id or borrow.warehouse_id
                        item_dump["warehouse_name"] = (
                            return_obj.warehouse_name or borrow.warehouse_name
                        )
                    mr_line_rows.append(
                        MaterialReturnItem(
                            tenant_id=tenant_id,
                            return_id=return_id,
                            return_quantity=qty,
                            **item_dump,
                        )
                    )
                    total_quantity += qty
                if mr_line_rows:
                    await MaterialReturnItem.bulk_create(mr_line_rows)
                dump["total_quantity"] = total_quantity

            await MaterialReturn.filter(tenant_id=tenant_id, id=return_id).update(**dump)
            return MaterialReturnResponse.model_validate(
                await MaterialReturn.get(tenant_id=tenant_id, id=return_id)
            )

    async def delete_material_return(self, tenant_id: int, return_id: int) -> bool:
        """删除还料单"""
        return_obj = await MaterialReturn.get_or_none(tenant_id=tenant_id, id=return_id, deleted_at__isnull=True)
        if not return_obj:
            raise NotFoundError(f"还料单不存在: {return_id}")
        if return_obj.status != "待归还":
            raise BusinessLogicError("只能删除待归还状态的还料单")

        await MaterialReturn.filter(tenant_id=tenant_id, id=return_id).update(
            deleted_at=resolve_business_datetime()
        )
        return True

    async def confirm_return(
        self,
        tenant_id: int,
        return_id: int,
        confirmed_by: int,
        confirmation_data: Optional[InboundConfirmationRequest] = None,
    ) -> MaterialReturnResponse:
        """确认归还。

        使用 reuse_or_begin_transaction：可被 create(auto_confirm) 外层事务复用。
        归还时刻：请求体/单据已有 → 否则取确认时的业务墙钟（确认动作本身即归还业务时）。
        """
        from apps.kuaizhizao.utils.inbound_confirm_helper import (
            resolve_inbound_confirm_business_time,
            resolve_inbound_confirm_receiver,
        )

        async with reuse_or_begin_transaction():
            return_obj = await self.get_material_return_by_id(tenant_id, return_id)

            from apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub import (
                assert_inbound_hub_capability,
            )

            assert_inbound_hub_capability(return_obj, "confirm", receipt_type="material_return")

            confirmer_name = await self.get_user_name(confirmed_by)
            return_time = resolve_inbound_confirm_business_time(
                confirmation_data,
                existing_time=getattr(return_obj, "return_time", None),
            )
            if return_time is None:
                # 确认归还动作即业务归还时刻；禁止缺时刻导致批号入库缺 ledger 日期
                return_time = resolve_business_datetime()
            if confirmation_data is not None and confirmation_data.receiver_id:
                returner_id, returner_name = await resolve_inbound_confirm_receiver(
                    confirmed_by=confirmed_by,
                    confirmation_data=confirmation_data,
                    get_user_name=self.get_user_name,
                )
            else:
                keep_returner = bool(
                    getattr(return_obj, "returner_id", None) or getattr(return_obj, "returner_name", None)
                )
                if keep_returner:
                    returner_id = int(getattr(return_obj, "returner_id", None) or confirmed_by)
                    returner_name = str(getattr(return_obj, "returner_name", None) or confirmer_name).strip()
                else:
                    returner_id, returner_name = confirmed_by, confirmer_name
            update_fields: dict = {
                "status": "已归还",
                "return_time": return_time,
                "updated_by": confirmed_by,
                "updated_by_name": confirmer_name,
                "returner_id": returner_id,
                "returner_name": returner_name,
            }
            await MaterialReturn.filter(tenant_id=tenant_id, id=return_id).update(**update_fields)
            for item in return_obj.items:
                await MaterialReturnItem.filter(
                    tenant_id=tenant_id,
                    id=item.id
                ).update(status="已归还", return_time=return_time)

            # 更新借料单明细的已归还数量（优先 borrow_item_id）
            for item in return_obj.items:
                borrow_item = None
                if getattr(item, "borrow_item_id", None):
                    borrow_item = await MaterialBorrowItem.get_or_none(
                        tenant_id=tenant_id,
                        id=int(item.borrow_item_id),
                        borrow_id=return_obj.borrow_id,
                    )
                if borrow_item is None:
                    borrow_item = await MaterialBorrowItem.get_or_none(
                        tenant_id=tenant_id,
                        borrow_id=return_obj.borrow_id,
                        material_id=item.material_id,
                    )
                if borrow_item:
                    new_returned = (borrow_item.returned_quantity or Decimal(0)) + Decimal(str(item.return_quantity))
                    await MaterialBorrowItem.filter(tenant_id=tenant_id, id=borrow_item.id).update(
                        returned_quantity=new_returned
                    )

            # 更新库存（增加仓库库存）
            try:
                from apps.kuaizhizao.services.inventory_service import InventoryService

                return_entity = await MaterialReturn.get(tenant_id=tenant_id, id=return_id)
                material_ids = list({int(it.material_id) for it in return_obj.items if getattr(it, "material_id", None)})
                material_by_id = await _load_materials_by_ids(tenant_id, material_ids)
                ledger_date = to_site_date(return_time)
                for item in return_obj.items:
                    qty = item.return_quantity or Decimal(0)
                    if qty <= 0:
                        continue
                    posting = _convert_line_to_posting_quantities(
                        quantity=qty,
                        material_unit=getattr(item, "material_unit", None),
                        material=material_by_id.get(item.material_id),
                        item=item,
                    )
                    wh_id = item.warehouse_id or return_entity.warehouse_id
                    if not wh_id:
                        raise ValidationError(
                            f"还料单 {return_entity.return_code} 缺少归还仓库，无法确认入库"
                        )
                    await InventoryService._increase_stock_no_atomic(
                        tenant_id=tenant_id,
                        material_id=item.material_id,
                        **_inventory_posting_call_kwargs(posting),
                        warehouse_id=wh_id,
                        batch_no=item.batch_number or None,
                        **InventoryService.location_kwargs_from_line_item(item),
                        source_type="material_return",
                        source_doc_id=return_id,
                        source_doc_code=return_entity.return_code,
                        ledger_production_date=ledger_date,
                        ledger_expiry_date=getattr(item, "expiry_date", None),
                        movement_type="other_inbound",
                        operator_id=returner_id,
                        operator_name=returner_name,
                    )
            except Exception as inv_e:
                logger.error("还料确认-更新库存失败: %s", inv_e)
                raise

            return MaterialReturnResponse.model_validate(
                await MaterialReturn.get(tenant_id=tenant_id, id=return_id)
            )

