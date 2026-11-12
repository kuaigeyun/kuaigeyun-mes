"""业务适配：采购订单 → 金蝶采购订单（PUR_PurchaseOrder）。"""

from __future__ import annotations

import copy
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from loguru import logger

from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from core.services.integration.document_push_codes import (
    DEFAULT_UNIT_NUMBER,
    apply_unit_code_map,
    load_save_api_unit_code_map,
    resolve_unit_for_push,
)
from core.services.integration.document_push_mapping import (
    apply_field_map,
    resolve_kingdee_local_bill_no,
    set_path,
)
from core.services.integration.document_push_pipeline import (
    DocumentPushPipeline,
    DocumentPushPrepared,
    DocumentPushRequest,
)
from core.services.integration.kingdee_galaxy_api_presets import (
    PUR_PURCHASE_ORDER_DEFAULT_BILL_TYPE,
    PUR_PURCHASE_ORDER_FORM_ID,
)
from core.utils.timezone_utils import to_api_isoformat
from infra.exceptions.exceptions import BusinessLogicError
from core.services.integration.kingdee_warehouse_push_routing import (
    resolve_purchase_order_push_config,
)
from infra.services.business_config_service import BusinessConfigService

DEFAULT_FORM_ID = PUR_PURCHASE_ORDER_FORM_ID
TARGET_TYPE = "kingdee_purchase_order"
TARGET_PROFILE = "kingdee_pur_purchaseorder"
SOURCE_TYPE = "purchase_order"
PUSHABLE_STATUSES = frozenset({"AUDITED", "CONFIRMED", "APPROVED", "RELEASED", "IN_PROGRESS", "COMPLETED"})
PUSH_DISABLED_MESSAGE = "金蝶采购订单推送未启用"


def purchase_order_push_skip_reason(
    order: PurchaseOrder,
    *,
    already_pushed: bool = False,
    items: Optional[List[PurchaseOrderItem]] = None,
) -> Optional[str]:
    from apps.kuaizhizao.constants.purchase_order_type import is_service_purchase_order_type

    if is_service_purchase_order_type(getattr(order, "order_type", None)):
        return "服务采购订单不外推金蝶"
    if getattr(order, "external_sync_at", None) is not None:
        return "金蝶拉取导入的采购订单不可回推"
    if already_pushed:
        return "已推送过金蝶采购订单"
    review = str(getattr(order, "review_status", None) or "").strip().upper()
    status = str(getattr(order, "status", None) or "").strip().upper()
    if review != "APPROVED" and status not in PUSHABLE_STATUSES:
        return f"采购订单状态 {status or '-'} / 审核 {review or '-'} 不可推送"
    if items is not None and not items:
        return "采购订单无明细行"
    return None


def _to_float(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, Decimal):
        return float(value)
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _date_string(value: Any) -> str:
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return date.today().isoformat()


def _compact_text(*parts: Any) -> str:
    return " ".join(str(part).strip() for part in parts if str(part or "").strip())


async def _resolve_supplier_number(tenant_id: int, order: PurchaseOrder, cfg: Dict[str, Any]) -> Optional[str]:
    configured = str(cfg.get("supplier_number") or "").strip()
    if configured:
        return configured
    try:
        from apps.master_data.models.supplier import Supplier

        supplier = await Supplier.get_or_none(
            tenant_id=tenant_id,
            id=int(order.supplier_id or 0),
            deleted_at__isnull=True,
        )
        if supplier and str(supplier.code or "").strip():
            return str(supplier.code).strip()
    except Exception as exc:
        logger.warning("resolve supplier number failed order_id={} err={}", order.id, exc)
    return None


def build_kingdee_purchase_order_model(
    *,
    order: PurchaseOrder,
    items: List[PurchaseOrderItem],
    cfg: Optional[Dict[str, Any]] = None,
    supplier_number: Optional[str] = None,
) -> Dict[str, Any]:
    config = cfg or {}
    template = config.get("model_template")
    if isinstance(template, dict) and template:
        model = copy.deepcopy(template)
    else:
        model = {
            "FID": 0,
            "FDate": _date_string(order.order_date or order.created_at),
            "FPOOrderEntry": [],
        }

    entries: List[Dict[str, Any]] = []
    unit_map = (
        config.get("api_unit_code_map")
        if isinstance(config.get("api_unit_code_map"), dict)
        else None
    )
    for item in items:
        unit_raw = str(item.unit or "").strip()
        unit_number = (
            apply_unit_code_map(unit_raw, unit_map)
            or str(config.get("unit_number") or DEFAULT_UNIT_NUMBER).strip()
            or DEFAULT_UNIT_NUMBER
        )
        entry = {
            "FEntryID": 0,
            "FMaterialId": {"FNumber": item.material_code},
            "FUnitId": {"FNumber": unit_number},
            "FQty": _to_float(item.ordered_quantity),
            "FPrice": _to_float(item.unit_price),
            "FTaxPrice": _to_float(item.unit_price),
            "FEntryTaxRate": _to_float(getattr(order, "tax_rate", None) or 0),
            "FDeliveryDate": _date_string(item.required_date or order.delivery_date),
        }
        if item.notes:
            entry["FEntryNote"] = str(item.notes)
        entries.append(entry)

    if entries:
        model["FPOOrderEntry"] = entries

    default_field_map = {
        "bill_no": "FBillNo",
        "bill_date": "FDate",
        "bill_type_number": "FBillTypeID.FNUMBER",
        "purchase_org_number": "FPurchaseOrgId.FNumber",
        "supplier_number": "FSupplierId.FNumber",
        "remarks": "FNote",
    }

    def local_value(key: str) -> Any:
        if key == "bill_date":
            return _date_string(order.order_date or order.created_at)
        if key == "bill_no":
            return resolve_kingdee_local_bill_no(
                config=config,
                local_code=order.order_code,
            )
        if key == "bill_type_number":
            return config.get("bill_type_number") or PUR_PURCHASE_ORDER_DEFAULT_BILL_TYPE
        if key == "purchase_org_number":
            return config.get("purchase_org_number") or config.get("org_number")
        if key == "supplier_number":
            return supplier_number or config.get("supplier_number")
        if key == "remarks":
            return _compact_text("快格云采购订单", order.order_code, order.notes)
        return getattr(order, key, None)
    field_map = dict(default_field_map)

    apply_field_map(model, field_map, local_value)

    fixed_values = config.get("fixed_values")
    if isinstance(fixed_values, dict):
        for target_path, value in fixed_values.items():
            set_path(model, str(target_path), value)

    return model


class KingdeePurchaseOrderPushService:
    TARGET_PROFILE = TARGET_PROFILE

    async def push_purchase_order(
        self,
        *,
        tenant_id: int,
        purchase_order_id: int,
        acting_user_id: int,
        connection_code: Optional[str] = None,
        save_api_uuid: Optional[str] = None,
        dry_run: bool = False,
    ) -> Optional[Dict[str, Any]]:
        order = await PurchaseOrder.get_or_none(
            tenant_id=tenant_id,
            id=purchase_order_id,
            deleted_at__isnull=True,
        )
        if not order:
            return None

        items = await PurchaseOrderItem.filter(
            tenant_id=tenant_id,
            order_id=purchase_order_id,
            deleted_at__isnull=True,
        ).order_by("id")
        early_skip = purchase_order_push_skip_reason(order, items=list(items))
        if early_skip:
            return {"success": True, "skipped": True, "message": early_skip}

        config = await self.get_push_config(tenant_id, order_type=getattr(order, "order_type", None))
        code = str(connection_code or "").strip()
        api_uuid = str(save_api_uuid or "").strip()
        if code or api_uuid:
            config = {
                **config,
                **({"connection_code": code} if code else {}),
                **({"save_api_uuid": api_uuid} if api_uuid else {}),
                "enabled": True,
            }
        if not bool(config.get("enabled", False)):
            return None

        already_pushed = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=SOURCE_TYPE,
            source_id=purchase_order_id,
            target_type=TARGET_TYPE,
        ).exists()
        skip_reason = purchase_order_push_skip_reason(
            order,
            already_pushed=already_pushed,
            items=list(items),
        )
        if skip_reason:
            return {"success": True, "skipped": True, "message": skip_reason}

        try:
            return await self._push_now(
                tenant_id=tenant_id,
                order=order,
                items=list(items),
                acting_user_id=acting_user_id,
                config=config,
                dry_run=dry_run,
            )
        except Exception as exc:
            logger.warning(
                "采购订单推送金蝶失败 tenant_id={} purchase_order_id={} err={}",
                tenant_id,
                purchase_order_id,
                exc,
            )
            if bool(config.get("fail_on_error", False)):
                raise BusinessLogicError(f"推送金蝶采购订单失败：{exc}")
            return {"success": False, "message": str(exc)}

    async def get_push_config(
        self,
        tenant_id: int,
        *,
        order_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        biz_config = await BusinessConfigService().get_business_config(tenant_id)
        purchase = (biz_config.get("parameters", {}) or {}).get("purchase", {}) or {}
        return resolve_purchase_order_push_config(purchase, order_type=order_type)

    async def _push_now(
        self,
        *,
        tenant_id: int,
        order: PurchaseOrder,
        items: List[PurchaseOrderItem],
        acting_user_id: int,
        config: Dict[str, Any],
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        form_id = str(config.get("form_id") or DEFAULT_FORM_ID).strip() or DEFAULT_FORM_ID
        supplier_number = await _resolve_supplier_number(tenant_id, order, config)
        if not supplier_number and not dry_run:
            raise BusinessLogicError("缺少供应商编码（Supplier.FNumber），无法推送金蝶采购订单")

        first_code = items[0].material_code if items else None
        first_unit = str(getattr(items[0], "unit", None) or "").strip() if items else ""
        unit_code_map = await load_save_api_unit_code_map(
            tenant_id, str(config.get("save_api_uuid") or "").strip() or None
        )
        units = await resolve_unit_for_push(
            tenant_id,
            product_code=first_code,
            unit_hint=first_unit or None,
            unit_code_map=unit_code_map,
        )
        config = {**config, **units, "api_unit_code_map": unit_code_map}

        model = build_kingdee_purchase_order_model(
            order=order,
            items=items,
            cfg=config,
            supplier_number=supplier_number,
        )

        request = DocumentPushRequest(
            source_type=SOURCE_TYPE,
            source_id=int(order.id),
            target_profile=TARGET_PROFILE,
            source_code=order.order_code,
            source_name=order.order_code,
            connection_code=str(config.get("connection_code") or "").strip() or None,
            save_api_uuid=str(config.get("save_api_uuid") or "").strip() or None,
            dry_run=dry_run,
        )
        prepared = DocumentPushPrepared(
            form_id=form_id,
            model=model,
            target_type=TARGET_TYPE,
            target_name="金蝶采购订单",
            relation_desc="采购订单推送金蝶采购订单",
            connector_type="kingdee_galaxy",
            config=config,
        )

        async def _persist(result: Dict[str, Any]) -> None:
            await DocumentRelation.create(
                tenant_id=tenant_id,
                source_type=str(result.get("source_type") or SOURCE_TYPE),
                source_id=int(result.get("source_id") or order.id),
                source_code=result.get("source_code") or order.order_code,
                source_name=result.get("source_name") or order.order_code,
                target_type=str(result.get("target_type") or TARGET_TYPE),
                target_id=int(result.get("bill_id") or 0),
                target_code=(result.get("bill_no") or None),
                target_name=str(result.get("target_name") or "金蝶采购订单"),
                relation_type="source",
                relation_mode="push",
                relation_desc=str(result.get("relation_desc") or "采购订单推送金蝶采购订单"),
                notes=to_api_isoformat(datetime.utcnow()),
                created_by=acting_user_id,
            )

        return await DocumentPushPipeline().push(
            tenant_id=tenant_id,
            acting_user_id=acting_user_id,
            request=request,
            prepared=prepared,
            persist_relation=None if dry_run else _persist,
        )
