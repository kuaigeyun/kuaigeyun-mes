"""业务适配：生产领料单 → 金蝶云苍穹其他出库单（im_otheroutbill/batchAdd，生产类 billtype 由租户配置）。"""

from __future__ import annotations

import copy
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from loguru import logger

from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.production_picking import ProductionPicking
from apps.kuaizhizao.models.production_picking_item import ProductionPickingItem
from apps.kuaiconnect.services.document_push.kingdee_push_location import (
    build_kingdee_location_number_by_item_id,
    kingdee_location_number_for_item,
    warehouse_number_by_item_id_from_wh_map,
)
from apps.kuaiconnect.services.document_push.kingdee_other_outbound_push_service import (
    _resolve_warehouse_number,
    _resolve_user_department_code,
    validate_kingdee_other_outbound_header,
)
from core.services.integration.document_push_codes import (
    DEFAULT_UNIT_NUMBER,
    apply_unit_code_map,
    load_save_api_unit_code_map,
    resolve_unit_for_push,
)
from core.services.integration.document_push_mapping import apply_field_map, set_path
from core.services.integration.document_push_pipeline import (
    DocumentPushPipeline,
    DocumentPushPrepared,
    DocumentPushRequest,
)
from core.services.integration.kingdee_cosmic_api_presets import (
    BIZ_IM_OTHEROUTBILL,
    IM_OTHEROUTBILL_BATCH_ADD_PATH,
    IM_OTHEROUTBILL_BATCH_AUDIT_PATH,
    IM_OTHEROUTBILL_BATCH_SUBMIT_PATH,
)
from core.services.integration.kingdee_warehouse_document_push_config import (
    enrich_kingdee_warehouse_push_config,
    read_kingdee_push_workflow_bool,
)
from core.services.integration.kingdee_warehouse_push_routing import (
    PRODUCTION_PICKING_KEY,
    resolve_production_picking_push_config,
)
from core.utils.timezone_utils import (
    resolve_business_datetime,
    to_api_isoformat,
    to_site_date,
    today_site_str,
)
from infra.exceptions.exceptions import BusinessLogicError
from infra.services.business_config_service import BusinessConfigService

DEFAULT_FORM_ID = BIZ_IM_OTHEROUTBILL
DEFAULT_SAVE_PATH = IM_OTHEROUTBILL_BATCH_ADD_PATH
TARGET_TYPE = "kingdee_im_otheroutbill"
TARGET_PROFILE = "kingdee_im_otheroutbill"
SOURCE_TYPE = "production_picking"
PUSHABLE_STATUSES = frozenset({"已领料", "已确认", "picked", "confirmed", "COMPLETED", "POSTED"})
PUSH_DISABLED_MESSAGE = "金蝶生产领料推送未启用"


def production_picking_push_skip_reason(
    picking: ProductionPicking,
    *,
    already_pushed: bool = False,
    items: Optional[List[ProductionPickingItem]] = None,
) -> Optional[str]:
    if already_pushed:
        return "已推送过金蝶生产领料出库单"
    status = str(getattr(picking, "status", None) or "").strip()
    status_upper = status.upper()
    if status not in PUSHABLE_STATUSES and status_upper not in PUSHABLE_STATUSES:
        return f"生产领料状态 {status or '-'} 不可推送（需已领料）"
    if items is not None and not items:
        return "生产领料单无明细行"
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
        try:
            return to_site_date(value).isoformat()
        except Exception:
            return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if value:
        text = str(value).strip()
        if text:
            return text[:10]
    return today_site_str("%Y-%m-%d")


def _compact_text(*parts: Any) -> str:
    return " ".join(str(part).strip() for part in parts if str(part or "").strip())


def _config_text(config: Dict[str, Any], *keys: str) -> str:
    for key in keys:
        text = str(config.get(key) or "").strip()
        if text:
            return text
    return ""


async def enrich_production_picking_header_config(
    tenant_id: int,
    picking: ProductionPicking,
    acting_user_id: int,
    config: Dict[str, Any],
) -> Dict[str, Any]:
    out = dict(config)
    picker = _config_text(
        out,
        "pickeroperator_operatornumber",
        "pickeroperator_number",
        "picker_number",
        "bizoperator_operatornumber",
    )
    if picker:
        out["pickeroperator_operatornumber"] = picker
        out["pickeroperator_number"] = picker
        if not _config_text(out, "picker_number"):
            out["picker_number"] = picker
    pickdept = _config_text(out, "pickdept_number", "bizdept_number", "dept_number")
    if pickdept:
        # 与其他出库一致：领用部门须同步写入 bizdept_number，否则苍穹提交仍报未填领用部门
        out["pickdept_number"] = pickdept
        if not _config_text(out, "bizdept_number"):
            out["bizdept_number"] = pickdept
    if not _config_text(out, "pickdept_number"):
        actor_id = int(getattr(picking, "picker_id", None) or acting_user_id or 0)
        dept_code = await _resolve_user_department_code(tenant_id, actor_id)
        if dept_code:
            out["pickdept_number"] = dept_code
            if not _config_text(out, "bizdept_number"):
                out["bizdept_number"] = dept_code
    return out


def build_kingdee_production_picking_model(
    *,
    picking: ProductionPicking,
    items: List[ProductionPickingItem],
    cfg: Optional[Dict[str, Any]] = None,
    warehouse_numbers: Optional[Dict[int, Optional[str]]] = None,
    location_number_by_item_id: Optional[Dict[int, str]] = None,
) -> Dict[str, Any]:
    config = cfg or {}
    template = config.get("model_template")
    if isinstance(template, dict) and template:
        model = copy.deepcopy(template)
    else:
        model = {"billentry": []}

    org_number = str(
        config.get("org_number") or config.get("bizorg_number") or config.get("createorg_number") or ""
    ).strip()
    bill_date = _date_string(picking.picking_time or picking.created_at)
    wh_map = warehouse_numbers or {}

    entries: List[Dict[str, Any]] = []
    unit_map = (
        config.get("api_unit_code_map")
        if isinstance(config.get("api_unit_code_map"), dict)
        else None
    )
    for item in items:
        qty = _to_float(item.picked_quantity or item.required_quantity)
        if qty <= 0:
            continue
        unit_raw = str(item.material_unit or "").strip()
        unit_number = (
            apply_unit_code_map(unit_raw, unit_map)
            or str(config.get("unit_number") or DEFAULT_UNIT_NUMBER).strip()
            or DEFAULT_UNIT_NUMBER
        )
        line_wh = wh_map.get(int(item.id or 0)) or wh_map.get(int(item.warehouse_id or 0))
        entry: Dict[str, Any] = {
            "material_number": str(item.material_code or "").strip(),
            "materialname": str(item.material_name or "").strip() or None,
            "qty": qty,
            "unit_number": unit_number,
            "linetype_number": str(config.get("linetype_number") or "").strip(),
        }
        if line_wh:
            entry["warehouse_number"] = line_wh
        location_number = kingdee_location_number_for_item(
            item, config, location_number_by_item_id
        )
        if location_number:
            entry["location_number"] = location_number
        if item.batch_number:
            entry["lotnumber"] = str(item.batch_number).strip()
        if item.expiry_date:
            entry["expirydate"] = _date_string(item.expiry_date)
        if item.notes:
            entry["entrycomment"] = str(item.notes)
        out_invstatus = str(config.get("outinvstatus_number") or "").strip()
        out_invtype = str(config.get("outinvtype_number") or "").strip()
        if out_invstatus:
            entry["outinvstatus_number"] = out_invstatus
        if out_invtype:
            entry["outinvtype_number"] = out_invtype
        owner_type = str(config.get("outownertype") or "bos_org").strip() or "bos_org"
        keeper_type = str(config.get("outkeepertype") or "bos_org").strip() or "bos_org"
        owner_number = str(
            config.get("outowner_number") or config.get("org_number") or org_number
        ).strip()
        keeper_number = str(
            config.get("outkeeper_number") or config.get("org_number") or org_number
        ).strip()
        entry["outownertype"] = owner_type
        entry["outkeepertype"] = keeper_type
        if owner_number:
            entry["outowner_number"] = owner_number
        if keeper_number:
            entry["outkeeper_number"] = keeper_number
        if not entry.get("linetype_number"):
            entry.pop("linetype_number", None)
        if not entry.get("materialname"):
            entry.pop("materialname", None)
        entries.append(entry)

    if entries:
        model["billentry"] = entries

    default_field_map = {
        "billno": "billno",
        "biztime": "biztime",
        "bookdate": "bookdate",
        "org_number": "org_number",
        "billtype_number": "billtype_number",
        "biztype_number": "biztype_number",
        "invscheme_number": "invscheme_number",
        "dept_number": "dept_number",
        "bizdept_number": "bizdept_number",
        "consumingorg_number": "consumingorg_number",
        "picker_number": "picker_number",
        "pickdept_number": "pickdept_number",
        "pickeroperator_number": "pickeroperator_number",
        "pickeroperator_operatornumber": "pickeroperator_operatornumber",
        "comment": "comment",
    }

    def local_value(key: str) -> Any:
        if key == "billno":
            if config.get("use_local_bill_no", True):
                return picking.picking_code
            return None
        if key in {"biztime", "bookdate"}:
            return bill_date
        if key == "org_number":
            return org_number
        if key == "billtype_number":
            return config.get("billtype_number") or config.get("bill_type_number")
        if key == "biztype_number":
            return config.get("biztype_number")
        if key == "invscheme_number":
            return (
                config.get("invscheme_number")
                or config.get("inwscheme_number")
                or config.get("inv_scheme_number")
            )
        if key in {"dept_number", "bizdept_number", "pickdept_number"}:
            return (
                str(
                    config.get("pickdept_number")
                    or config.get("bizdept_number")
                    or config.get("dept_number")
                    or ""
                ).strip()
                or None
            )
        if key in {
            "picker_number",
            "pickeroperator_number",
            "pickeroperator_operatornumber",
            "bizoperator_operatornumber",
        }:
            return (
                str(
                    config.get("pickeroperator_operatornumber")
                    or config.get("pickeroperator_number")
                    or config.get("picker_number")
                    or config.get("bizoperator_operatornumber")
                    or ""
                ).strip()
                or None
            )
        if key == "consumingorg_number":
            return str(config.get("consumingorg_number") or org_number).strip() or None
        if key == "comment":
            return _compact_text(
                "从MES系统生产领料",
                picking.picking_code,
                picking.work_order_code,
                picking.notes,
            )
        return getattr(picking, key, None)

    apply_field_map(model, dict(default_field_map), local_value)

    fixed_values = config.get("fixed_values")
    if isinstance(fixed_values, dict):
        for target_path, value in fixed_values.items():
            set_path(model, str(target_path), value)

    return model


class KingdeeProductionPickingPushService:
    TARGET_PROFILE = TARGET_PROFILE

    async def push_production_picking(
        self,
        *,
        tenant_id: int,
        production_picking_id: int,
        acting_user_id: int,
        connection_code: Optional[str] = None,
        save_api_uuid: Optional[str] = None,
        dry_run: bool = False,
    ) -> Optional[Dict[str, Any]]:
        biz_config = await BusinessConfigService().get_business_config(tenant_id)
        warehouse = (biz_config.get("parameters", {}) or {}).get("warehouse", {}) or {}
        config = resolve_production_picking_push_config(warehouse)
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

        picking = await ProductionPicking.get_or_none(
            tenant_id=tenant_id,
            id=production_picking_id,
            deleted_at__isnull=True,
        )
        if not picking:
            return None

        items = await ProductionPickingItem.filter(
            tenant_id=tenant_id,
            picking_id=production_picking_id,
        ).order_by("id")

        already_pushed = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=SOURCE_TYPE,
            source_id=production_picking_id,
            target_type=TARGET_TYPE,
        ).exists()
        skip_reason = production_picking_push_skip_reason(
            picking,
            already_pushed=already_pushed,
            items=list(items),
        )
        if skip_reason:
            return {"success": True, "skipped": True, "message": skip_reason}

        try:
            return await self._push_now(
                tenant_id=tenant_id,
                picking=picking,
                items=list(items),
                acting_user_id=acting_user_id,
                config=config,
                dry_run=dry_run,
            )
        except Exception as exc:
            logger.warning(
                "生产领料推送金蝶苍穹失败 tenant_id={} production_picking_id={} err={}",
                tenant_id,
                production_picking_id,
                exc,
            )
            if bool(config.get("fail_on_error", False)):
                raise BusinessLogicError(f"推送金蝶生产领料失败：{exc}")
            return {"success": False, "message": str(exc)}

    async def get_push_config(self, tenant_id: int) -> Dict[str, Any]:
        biz_config = await BusinessConfigService().get_business_config(tenant_id)
        warehouse = (biz_config.get("parameters", {}) or {}).get("warehouse", {}) or {}
        return resolve_production_picking_push_config(warehouse)

    async def _push_now(
        self,
        *,
        tenant_id: int,
        picking: ProductionPicking,
        items: List[ProductionPickingItem],
        acting_user_id: int,
        config: Dict[str, Any],
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        config = await enrich_kingdee_warehouse_push_config(tenant_id, config)
        config = await enrich_production_picking_header_config(
            tenant_id, picking, acting_user_id, config
        )
        form_id = str(config.get("form_id") or DEFAULT_FORM_ID).strip() or DEFAULT_FORM_ID
        save_path = str(config.get("save_path") or DEFAULT_SAVE_PATH).strip() or DEFAULT_SAVE_PATH

        required_cfg = (
            "org_number",
            "billtype_number",
            "biztype_number",
            "invscheme_number",
            "linetype_number",
        )
        missing = []
        for key in required_cfg:
            if key == "billtype_number":
                if not (config.get("billtype_number") or config.get("bill_type_number")):
                    missing.append(key)
            elif key == "invscheme_number":
                if not (
                    config.get("invscheme_number")
                    or config.get("inwscheme_number")
                    or config.get("inv_scheme_number")
                ):
                    missing.append(key)
            elif key == "org_number":
                if not (
                    config.get("org_number")
                    or config.get("bizorg_number")
                    or config.get("createorg_number")
                ):
                    missing.append(key)
            elif not str(config.get(key) or "").strip():
                missing.append(key)
        if missing and not dry_run:
            raise BusinessLogicError(
                "金蝶生产领料推送缺少配置：" + "、".join(missing)
                + f"（业务配置 parameters.warehouse.{PRODUCTION_PICKING_KEY}）"
            )

        wh_numbers: Dict[int, Optional[str]] = {}
        for item in items:
            wh_id = int(item.warehouse_id or 0)
            if wh_id <= 0:
                continue
            wh_numbers[int(item.id or 0)] = await _resolve_warehouse_number(
                tenant_id, warehouse_id=wh_id, cfg=config
            )

        first_code = items[0].material_code if items else None
        unit_code_map = await load_save_api_unit_code_map(
            tenant_id, str(config.get("save_api_uuid") or "").strip() or None
        )
        units = await resolve_unit_for_push(
            tenant_id,
            product_code=first_code,
            unit_hint=None,
            unit_code_map=unit_code_map,
        )
        submit_path = str(config.get("submit_path") or "").strip() or IM_OTHEROUTBILL_BATCH_SUBMIT_PATH
        audit_path = str(config.get("audit_path") or "").strip() or IM_OTHEROUTBILL_BATCH_AUDIT_PATH
        config = {
            **config,
            **units,
            "api_unit_code_map": unit_code_map,
            "save_path": save_path,
            "body_wrap": str(config.get("body_wrap") or "data_list").strip() or "data_list",
            "operate_body_wrap": str(config.get("operate_body_wrap") or "data").strip()
            or "data",
            "submit_path": submit_path,
            "audit_path": audit_path,
            "submit_after_save": read_kingdee_push_workflow_bool(
                config, "submit_after_save", default=True
            ),
            "audit_after_save": read_kingdee_push_workflow_bool(
                config, "audit_after_save", default=True
            ),
        }

        location_number_by_item_id = await build_kingdee_location_number_by_item_id(
            tenant_id,
            items,
            config,
            warehouse_number_by_item_id=warehouse_number_by_item_id_from_wh_map(items, wh_numbers),
        )
        model = build_kingdee_production_picking_model(
            picking=picking,
            items=items,
            cfg=config,
            warehouse_numbers=wh_numbers,
            location_number_by_item_id=location_number_by_item_id,
        )
        if not dry_run:
            validate_kingdee_other_outbound_header(model)
        if not (model.get("billentry") or []) and not dry_run:
            raise BusinessLogicError("生产领料单无有效明细数量，无法推送")

        request = DocumentPushRequest(
            source_type=SOURCE_TYPE,
            source_id=int(picking.id),
            target_profile=TARGET_PROFILE,
            source_code=picking.picking_code,
            source_name=picking.picking_code,
            connection_code=str(config.get("connection_code") or "").strip() or None,
            save_api_uuid=str(config.get("save_api_uuid") or "").strip() or None,
            dry_run=dry_run,
        )
        prepared = DocumentPushPrepared(
            form_id=form_id,
            model=model,
            target_type=TARGET_TYPE,
            target_name="金蝶苍穹生产领料出库单",
            relation_desc="生产领料推送金蝶苍穹其他出库单",
            connector_type="kingdee_cosmic",
            config=config,
        )

        async def _persist(result: Dict[str, Any]) -> None:
            await DocumentRelation.create(
                tenant_id=tenant_id,
                source_type=str(result.get("source_type") or SOURCE_TYPE),
                source_id=int(result.get("source_id") or picking.id),
                source_code=result.get("source_code") or picking.picking_code,
                source_name=result.get("source_name") or picking.picking_code,
                target_type=str(result.get("target_type") or TARGET_TYPE),
                target_id=int(result.get("bill_id") or 0),
                target_code=(result.get("bill_no") or None),
                target_name=str(result.get("target_name") or "金蝶苍穹生产领料出库单"),
                relation_type="source",
                relation_mode="push",
                relation_desc=str(
                    result.get("relation_desc") or "生产领料推送金蝶苍穹其他出库单"
                ),
                notes=to_api_isoformat(resolve_business_datetime()),
                created_by=acting_user_id,
            )

        return await DocumentPushPipeline().push(
            tenant_id=tenant_id,
            acting_user_id=acting_user_id,
            request=request,
            prepared=prepared,
            persist_relation=None if dry_run else _persist,
        )
