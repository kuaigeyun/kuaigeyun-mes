"""业务适配：其他出库单 → 金蝶云苍穹标准其他出库（batchAdd 或自定义 add3）。"""

from __future__ import annotations

import copy
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from loguru import logger

from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.other_outbound import OtherOutbound
from apps.kuaizhizao.models.other_outbound_item import OtherOutboundItem
from apps.kuaiconnect.services.document_push.kingdee_push_location import (
    build_kingdee_location_number_by_item_id,
    kingdee_location_number_for_item,
    warehouse_number_by_item_id_from_wh_map,
)
from core.services.integration.document_push_codes import (
    DEFAULT_UNIT_NUMBER,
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
from core.services.integration.kingdee_warehouse_document_push_config import (
    enrich_kingdee_warehouse_push_config,
    finalize_kingdee_warehouse_im_push_config,
    is_standard_other_outbill_billtype,
    merge_warehouse_kingdee_push_config,
)
from core.services.integration.kingdee_warehouse_push_routing import (
    OTHER_OUTBOUND_ASSET_KEY,
    OTHER_OUTBOUND_ASSET_KINGDEE_RELATED_DOCUMENT,
    OTHER_OUTBOUND_BASE_KEY,
    resolve_other_outbound_kingdee_expected_related_document,
    resolve_other_outbound_push_config,
)
from core.services.integration.kingdee_cosmic_api_presets import (
    BIZ_IM_OTHEROUTBILL,
    IM_OTHEROUTBILL_BATCH_ADD_PATH,
    IM_OTHEROUTBILL_BATCH_AUDIT_PATH,
    IM_OTHEROUTBILL_BATCH_SUBMIT_PATH,
    is_im_otheroutbill_add3_path,
)
from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_service import (
    KINGDEE_IM_WAREHOUSE_EDIT_SYNC_STATUSES,
    attach_kingdee_entry_ids_for_batch_update,
    kingdee_im_batch_update_linked_bill,
    relation_branch_should_batch_update,
)
from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
    OTHER_OUTBOUND_REVOKE_SPEC,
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
SOURCE_TYPE = "other_outbound"
PUSHABLE_STATUSES = frozenset({"已出库", "已完成", "processed", "COMPLETED", "POSTED"})
PUSH_DISABLED_MESSAGE = "金蝶其他出库推送未启用"


def other_outbound_push_skip_reason(
    outbound: OtherOutbound,
    *,
    already_pushed: bool = False,
    items: Optional[List[OtherOutboundItem]] = None,
) -> Optional[str]:
    # 已推送不在此跳过：可补 batchSubmit / billbatchAudit（对齐销售出库/生产领料）
    _ = already_pushed
    status = str(getattr(outbound, "status", None) or "").strip()
    status_upper = status.upper()
    if status not in PUSHABLE_STATUSES and status_upper not in PUSHABLE_STATUSES:
        return f"其他出库状态 {status or '-'} 不可推送（需已出库）"
    if items is not None and not items:
        return "其他出库单无明细行"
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


def normalize_other_outbound_pick_header_config(config: Dict[str, Any]) -> Dict[str, Any]:
    """领用部门/领用人/客户：与采购入库 bizoperator、bizdept 等同源补齐。"""
    out = dict(config)
    picker = _config_text(
        out,
        "pickeroperator_operatornumber",
        "pickeroperator_number",
        "picker_number",
        "bizoperator_operatornumber",
    )
    if picker:
        # 苍穹 Operator 类型写键为 *_operatornumber（与采购入库 bizoperator 一致）；
        # *_number 会被开放平台忽略。领用部门同理：真源是 bizdept_number。
        out["pickeroperator_operatornumber"] = picker
        out["pickeroperator_number"] = picker
        if not _config_text(out, "picker_number"):
            out["picker_number"] = picker
    pickdept = _config_text(out, "pickdept_number", "bizdept_number", "dept_number")
    if pickdept:
        # 苍穹实测：领用部门校验走 bizdept_number（表单标签可显示为「领用部门」）；
        # 仅写 pickdept_number 会被忽略，提交仍报「请填写领用部门」
        out["pickdept_number"] = pickdept
        if not _config_text(out, "bizdept_number"):
            out["bizdept_number"] = pickdept
    customer = _config_text(out, "customer_number", "consumer_number")
    if customer:
        out["customer_number"] = customer
        out["consumer_number"] = customer
    return out


async def _resolve_user_department_code(tenant_id: int, user_id: Optional[int]) -> Optional[str]:
    uid = int(user_id or 0)
    if uid <= 0:
        return None
    try:
        from infra.models.user import User
        from core.models.department import Department

        user = await User.get_or_none(tenant_id=tenant_id, id=uid, deleted_at__isnull=True)
        if not user:
            return None
        dept_id = getattr(user, "department_id", None)
        if not dept_id:
            return None
        dept = await Department.get_or_none(
            tenant_id=tenant_id,
            id=int(dept_id),
            deleted_at__isnull=True,
        )
        if not dept:
            return None
        code = str(dept.code or "").strip()
        return code or None
    except Exception as exc:
        logger.warning("resolve user department code failed user_id={} err={}", uid, exc)
        return None


async def enrich_pick_header_config(
    tenant_id: int,
    *,
    acting_user_id: int,
    picker_user_id: Optional[int],
    config: Dict[str, Any],
    doc_picker_operator: Optional[str] = None,
    doc_pickdept: Optional[str] = None,
    doc_customer_number: Optional[str] = None,
) -> Dict[str, Any]:
    out = normalize_other_outbound_pick_header_config(config)
    pickdept = str(doc_pickdept or "").strip()
    if pickdept:
        out["pickdept_number"] = pickdept
        if not _config_text(out, "bizdept_number"):
            out["bizdept_number"] = pickdept
    picker = str(doc_picker_operator or "").strip()
    if not picker and int(picker_user_id or 0) > 0:
        from apps.kuaizhizao.utils.kingdee_warehouse_operator_utils import (
            resolve_document_operator_number,
        )

        picker = await resolve_document_operator_number(tenant_id, int(picker_user_id)) or ""
    if picker:
        out["pickeroperator_operatornumber"] = picker
        out["pickeroperator_number"] = picker
        out["picker_number"] = picker
        # add3 保存链优先读 bizuser_number，须与领用人真源同步覆盖连接默认
        out["bizuser_number"] = picker
    customer = str(doc_customer_number or "").strip()
    if customer:
        out["customer_number"] = customer
        out["consumer_number"] = customer
    actor_id = int(picker_user_id or acting_user_id or 0)
    if not _config_text(out, "pickdept_number", "bizdept_number", "dept_number"):
        dept_code = await _resolve_user_department_code(tenant_id, actor_id)
        if dept_code:
            out["pickdept_number"] = dept_code
            if not _config_text(out, "bizdept_number"):
                out["bizdept_number"] = dept_code
    return out


def apply_kingdee_other_outbill_picker_header(
    model: Dict[str, Any],
    config: Dict[str, Any],
    *,
    doc_picker_operator: Optional[str] = None,
) -> None:
    """保存报文写入领用人。

    - 标品 batchAdd：pickeroperator_operatornumber（多数环境未发布，会被静默丢弃）
    - 自定义 add3：bizuser_number=人员工号（连枝横实测 ID-000081 可提交审核）
    """
    picker = str(doc_picker_operator or "").strip()
    if not picker:
        picker = _config_text(
            config,
            "bizuser_number",
            "pickeroperator_operatornumber",
            "pickeroperator_number",
            "picker_number",
            "bizoperator_operatornumber",
        )
    if not picker:
        return
    model["pickeroperator_operatornumber"] = picker
    model["pickeroperator_number"] = picker
    model["picker_number"] = picker
    # 自定义 add3 等：开放平台对象属性 bizuser.* → 参数 bizuser_number
    model["bizuser_number"] = picker
    picker_name = _config_text(config, "bizuser_name", "picker_name", "pickeroperator_name")
    if picker_name:
        model["bizuser_name"] = picker_name
    raw_id = config.get("bizuser_id")
    if raw_id is not None and str(raw_id).strip() != "":
        try:
            model["bizuser_id"] = int(raw_id)
        except (TypeError, ValueError):
            pass


async def enrich_other_outbound_pick_header_config(
    tenant_id: int,
    outbound: OtherOutbound,
    acting_user_id: int,
    config: Dict[str, Any],
) -> Dict[str, Any]:
    return await enrich_pick_header_config(
        tenant_id,
        acting_user_id=acting_user_id,
        picker_user_id=int(outbound.picker_id or outbound.deliverer_id or 0) or None,
        config=config,
        doc_picker_operator=str(getattr(outbound, "picker_operator_number", None) or "").strip()
        or None,
        doc_pickdept=str(getattr(outbound, "pick_department_code", None) or "").strip() or None,
        doc_customer_number=str(getattr(outbound, "customer_number", None) or "").strip() or None,
    )


def validate_kingdee_other_outbound_header(model: Dict[str, Any]) -> None:
    pickdept = _config_text(model, "pickdept_number", "bizdept_number", "dept_number")
    customer = _config_text(model, "customer_number", "consumer_number")
    picker = _config_text(
        model,
        "pickeroperator_operatornumber",
        "pickeroperator_number",
        "picker_number",
        "bizoperator_operatornumber",
    )
    if not pickdept and not customer:
        raise BusinessLogicError(
            "金蝶其他出库缺少领用部门或客户：请在业务配置 parameters.warehouse.kingdee_other_outbound_push "
            "填写 pickdept_number / bizdept_number 或 customer_number，或在所选写入接口 request_body 样例中配置有效 "
            "bizdept_number / customer_number（可与采购入库 kingdee_purchase_receipt_push 共用 bizdept、bizoperator）"
        )
    if not picker:
        raise BusinessLogicError(
            "金蝶其他出库缺少领用人：请填写 pickeroperator_operatornumber"
            "（苍穹 Operator 写键；可与采购入库 bizoperator_operatornumber 同源）"
        )


async def _resolve_warehouse_number(
    tenant_id: int,
    *,
    warehouse_id: Optional[int],
    cfg: Dict[str, Any],
) -> Optional[str]:
    configured = str(cfg.get("warehouse_number") or cfg.get("stock_number") or "").strip()
    if configured:
        return configured
    wh_id = int(warehouse_id or 0)
    if wh_id <= 0:
        return None
    try:
        from apps.master_data.models.warehouse import Warehouse

        warehouse = await Warehouse.get_or_none(
            tenant_id=tenant_id,
            id=wh_id,
            deleted_at__isnull=True,
        )
        if warehouse and str(warehouse.code or "").strip():
            return str(warehouse.code).strip()
    except Exception as exc:
        logger.warning("resolve warehouse number failed warehouse_id={} err={}", wh_id, exc)
    return None


def build_kingdee_other_outbound_model(
    *,
    outbound: OtherOutbound,
    items: List[OtherOutboundItem],
    cfg: Optional[Dict[str, Any]] = None,
    warehouse_number: Optional[str] = None,
    warehouse_numbers: Optional[Dict[int, Optional[str]]] = None,
    location_number_by_item_id: Optional[Dict[int, str]] = None,
    line_unit_qty_by_item_id: Optional[Dict[int, Dict[str, Any]]] = None,
    invtype_by_item_id: Optional[Dict[int, str]] = None,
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
    bill_date = _date_string(
        getattr(outbound, "pick_date", None) or outbound.delivery_time or outbound.created_at
    )
    wh_map = warehouse_numbers or {}
    line_plan = line_unit_qty_by_item_id or {}
    invtype_map = invtype_by_item_id or {}

    entries: List[Dict[str, Any]] = []
    for item in items:
        planned = line_plan.get(int(item.id or 0)) or {}
        qty = _to_float(planned.get("qty", item.outbound_quantity))
        if qty <= 0:
            continue
        unit_number = (
            str(planned.get("unit_number") or "").strip()
            or str(config.get("unit_number") or DEFAULT_UNIT_NUMBER).strip()
            or DEFAULT_UNIT_NUMBER
        )
        line_wh = (
            wh_map.get(int(item.id or 0))
            or wh_map.get(int(getattr(item, "warehouse_id", 0) or 0))
            or warehouse_number
        )
        entry: Dict[str, Any] = {
            "material_number": str(item.material_code or "").strip(),
            "materialname": str(item.material_name or "").strip() or None,
            "qty": qty,
            "unit_number": unit_number,
            "linetype_number": str(config.get("linetype_number") or "").strip(),
        }
        from apps.kuaiconnect.services.document_push.kingdee_warehouse_billentry_dual_qty import (
            apply_billentry_dual_qty_fields,
        )

        apply_billentry_dual_qty_fields(entry, planned)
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
        invstatus = str(
            config.get("invstatus_number") or config.get("outinvstatus_number") or ""
        ).strip()
        line_invtype = str(invtype_map.get(int(item.id or 0)) or "").strip()
        invtype = line_invtype or str(
            config.get("invtype_number") or config.get("outinvtype_number") or ""
        ).strip()
        if invstatus:
            entry["invstatus_number"] = invstatus
        if invtype:
            entry["invtype_number"] = invtype
        out_invstatus = str(config.get("outinvstatus_number") or invstatus or "").strip()
        out_invtype = line_invtype or str(
            config.get("outinvtype_number") or invtype or ""
        ).strip()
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
        price = _to_float(item.unit_price)
        if price:
            entry["price"] = price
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
        "consumer_number": "consumer_number",
        "customer_number": "customer_number",
        "bizoperator_operatornumber": "bizoperator_operatornumber",
        "comment": "comment",
    }

    def local_value(key: str) -> Any:
        if key == "billno":
            return resolve_kingdee_local_bill_no(
                config=config,
                local_code=outbound.outbound_code,
                org_number=org_number,
            )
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
        if key == "dept_number":
            return (
                str(config.get("dept_number") or config.get("bizdept_number") or "").strip()
                or None
            )
        if key == "bizdept_number":
            doc = str(getattr(outbound, "pick_department_code", None) or "").strip()
            return (
                str(
                    doc
                    or config.get("bizdept_number")
                    or config.get("pickdept_number")
                    or config.get("dept_number")
                    or ""
                ).strip()
                or None
            )
        if key == "pickdept_number":
            doc = str(getattr(outbound, "pick_department_code", None) or "").strip()
            if doc:
                return doc
            return (
                str(
                    config.get("pickdept_number")
                    or config.get("bizdept_number")
                    or config.get("dept_number")
                    or ""
                ).strip()
                or None
            )
        if key in {"pickeroperator_number", "pickeroperator_operatornumber"}:
            doc = str(getattr(outbound, "picker_operator_number", None) or "").strip()
            if doc:
                return doc
            return (
                str(
                    config.get("pickeroperator_operatornumber")
                    or config.get("pickeroperator_number")
                    or config.get("picker_number")
                    or config.get("bizoperator_operatornumber")
                    or config.get("consumer_number")
                    or ""
                ).strip()
                or None
            )
        if key in {"picker_number", "consumer_number", "bizoperator_operatornumber"}:
            return (
                str(
                    config.get("picker_number")
                    or config.get("pickeroperator_operatornumber")
                    or config.get("pickeroperator_number")
                    or config.get("consumer_number")
                    or config.get("bizoperator_operatornumber")
                    or ""
                ).strip()
                or None
            )
        if key == "customer_number":
            doc = str(getattr(outbound, "customer_number", None) or "").strip()
            if doc:
                return doc
            return (
                str(config.get("customer_number") or config.get("consumer_number") or "").strip()
                or None
            )
        if key == "consumingorg_number":
            return str(config.get("consumingorg_number") or org_number).strip() or None
        if key == "comment":
            return _compact_text(
                "从MES系统其他出库",
                outbound.outbound_code,
                outbound.reason_type,
                outbound.reason_desc,
                outbound.notes,
            )
        return getattr(outbound, key, None)

    apply_field_map(model, dict(default_field_map), local_value)
    apply_kingdee_other_outbill_picker_header(
        model,
        config,
        doc_picker_operator=str(getattr(outbound, "picker_operator_number", None) or "").strip()
        or None,
    )

    fixed_values = config.get("fixed_values")
    if isinstance(fixed_values, dict):
        for target_path, value in fixed_values.items():
            set_path(model, str(target_path), value)

    return model


class KingdeeOtherOutboundPushService:
    TARGET_PROFILE = TARGET_PROFILE

    async def push_other_outbound(
        self,
        *,
        tenant_id: int,
        other_outbound_id: int,
        acting_user_id: int,
        connection_code: Optional[str] = None,
        save_api_uuid: Optional[str] = None,
        dry_run: bool = False,
    ) -> Optional[Dict[str, Any]]:
        outbound = await OtherOutbound.get_or_none(
            tenant_id=tenant_id,
            id=other_outbound_id,
            deleted_at__isnull=True,
        )
        if not outbound:
            return None

        items = await OtherOutboundItem.filter(
            tenant_id=tenant_id,
            outbound_id=other_outbound_id,
        ).order_by("id")

        biz_config = await BusinessConfigService().get_business_config(tenant_id)
        warehouse = (biz_config.get("parameters", {}) or {}).get("warehouse", {}) or {}
        config = await resolve_other_outbound_push_config(
            tenant_id,
            warehouse,
            material_ids=[int(it.material_id) for it in items if getattr(it, "material_id", None)],
            outbound_type=getattr(outbound, "outbound_type", None),
        )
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

        relation = await DocumentRelation.filter(
            tenant_id=tenant_id,
            source_type=SOURCE_TYPE,
            source_id=other_outbound_id,
            target_type=TARGET_TYPE,
        ).first()
        skip_reason = other_outbound_push_skip_reason(
            outbound,
            already_pushed=False,
            items=list(items),
        )
        if skip_reason:
            return {"success": True, "skipped": True, "message": skip_reason}

        if relation is not None:
            status = str(getattr(outbound, "status", None) or "").strip()
            try:
                if relation_branch_should_batch_update(status):
                    return await self.batch_update_linked_kingdee_bill(
                        tenant_id=tenant_id,
                        outbound=outbound,
                        items=list(items),
                        acting_user_id=acting_user_id,
                        relation=relation,
                        config=config,
                        dry_run=dry_run,
                    )
                return await self._kingdee_submit_audit_only(
                    tenant_id=tenant_id,
                    config=config,
                    relation=relation,
                    outbound_type=getattr(outbound, "outbound_type", None),
                    dry_run=dry_run,
                )
            except Exception as exc:
                logger.warning(
                    "其他出库补提交/审核金蝶失败 tenant_id={} other_outbound_id={} err={}",
                    tenant_id,
                    other_outbound_id,
                    exc,
                )
                if bool(config.get("fail_on_error", True)):
                    raise BusinessLogicError(f"金蝶其他出库补提交/审核失败：{exc}")
                return {"success": False, "message": str(exc)}

        try:
            return await self._push_now(
                tenant_id=tenant_id,
                outbound=outbound,
                items=list(items),
                acting_user_id=acting_user_id,
                config=config,
                dry_run=dry_run,
            )
        except Exception as exc:
            logger.warning(
                "其他出库推送金蝶苍穹失败 tenant_id={} other_outbound_id={} err={}",
                tenant_id,
                other_outbound_id,
                exc,
            )
            if bool(config.get("fail_on_error", True)):
                raise BusinessLogicError(f"推送金蝶其他出库失败：{exc}")
            return {"success": False, "message": str(exc)}
    async def get_push_config(self, tenant_id: int) -> Dict[str, Any]:
        biz_config = await BusinessConfigService().get_business_config(tenant_id)
        warehouse = (biz_config.get("parameters", {}) or {}).get("warehouse", {}) or {}
        return merge_warehouse_kingdee_push_config(warehouse, OTHER_OUTBOUND_BASE_KEY)

    async def _prepare_kingdee_push_model(
        self,
        *,
        tenant_id: int,
        outbound: OtherOutbound,
        items: List[OtherOutboundItem],
        acting_user_id: int,
        config: Dict[str, Any],
        dry_run: bool,
    ) -> tuple[Dict[str, Any], str, Dict[str, Any]]:
        config = {
            **config,
            "form_id": str(config.get("form_id") or DEFAULT_FORM_ID).strip() or DEFAULT_FORM_ID,
        }
        expected_related = resolve_other_outbound_kingdee_expected_related_document(
            getattr(outbound, "outbound_type", None),
            default=SOURCE_TYPE,
        )
        config = await enrich_kingdee_warehouse_push_config(
            tenant_id,
            config,
            expected_related_document=expected_related,
        )
        config = await enrich_other_outbound_pick_header_config(
            tenant_id, outbound, acting_user_id, config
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
                if not (
                    config.get("billtype_number") or config.get("bill_type_number")
                ):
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
        billtype = str(
            config.get("billtype_number") or config.get("bill_type_number") or ""
        ).strip()
        if (
            expected_related == OTHER_OUTBOUND_ASSET_KINGDEE_RELATED_DOCUMENT
            and billtype
            and is_standard_other_outbill_billtype(billtype)
            and not dry_run
        ):
            raise BusinessLogicError(
                "资产其他出库外推单据类型不能是标准其他出库单；"
                "请在接口库「苍穹资产其他出库批量新增」样例的 billtype_number "
                "填写本账套「资产其他出库」编码（勿用 im_OtherOutBill_STD_*），"
                f"或修正业务配置 parameters.warehouse.{OTHER_OUTBOUND_ASSET_KEY}.billtype_number"
            )
        if missing and not dry_run:
            config_hint = (
                f"parameters.warehouse.{OTHER_OUTBOUND_ASSET_KEY}"
                if expected_related == OTHER_OUTBOUND_ASSET_KINGDEE_RELATED_DOCUMENT
                else f"parameters.warehouse.{OTHER_OUTBOUND_BASE_KEY}"
            )
            raise BusinessLogicError(
                "金蝶其他出库推送缺少配置：" + "、".join(missing) + f"（业务配置 {config_hint}）"
            )

        header_warehouse_number = await _resolve_warehouse_number(
            tenant_id, warehouse_id=outbound.warehouse_id, cfg=config
        )
        wh_numbers: Dict[int, Optional[str]] = {}
        for item in items:
            wh_id = int(getattr(item, "warehouse_id", None) or outbound.warehouse_id or 0)
            if wh_id <= 0:
                continue
            wh_numbers[int(item.id or 0)] = await _resolve_warehouse_number(
                tenant_id, warehouse_id=wh_id, cfg=config
            )
        if not header_warehouse_number and not any(wh_numbers.values()) and not dry_run:
            raise BusinessLogicError("缺少仓库编码，无法推送金蝶其他出库单")

        first_code = items[0].material_code if items else None
        unit_code_map = await load_save_api_unit_code_map(
            tenant_id, str(config.get("save_api_uuid") or "").strip() or None
        )
        units = await resolve_unit_for_push(
            tenant_id,
            product_code=first_code,
            unit_hint=None,
            unit_code_map=unit_code_map,
            allow_builtin_aliases=False,
        )
        from apps.kuaiconnect.services.document_push.kingdee_warehouse_billentry_dual_qty import (
            log_billentry_dual_qty,
            resolve_warehouse_bill_line_unit_qty,
        )

        line_unit_qty_by_item_id = await resolve_warehouse_bill_line_unit_qty(
            tenant_id,
            items,
            quantity_field="outbound_quantity",
            scene_label="其他出库",
            unit_code_map=unit_code_map,
            config_unit_number=str(config.get("unit_number") or "").strip() or None,
        )
        raw_audit = str(config.get("audit_path") or "").strip().lower().replace("_", "")
        if "otheroutbill" in raw_audit and "batchaudit" in raw_audit and "billbatchaudit" not in raw_audit:
            config = {**config, "audit_path": IM_OTHEROUTBILL_BATCH_AUDIT_PATH}
        body_wrap = "data" if is_im_otheroutbill_add3_path(save_path) else "data_list"
        config = finalize_kingdee_warehouse_im_push_config(
            {
                **config,
                **units,
                "api_unit_code_map": unit_code_map,
                "save_path": save_path,
            },
            default_submit_path=IM_OTHEROUTBILL_BATCH_SUBMIT_PATH,
            default_audit_path=IM_OTHEROUTBILL_BATCH_AUDIT_PATH,
            default_body_wrap=body_wrap,
        )
        if is_im_otheroutbill_add3_path(str(config.get("save_path") or save_path)):
            config = {**config, "body_wrap": "data"}

        location_number_by_item_id = await build_kingdee_location_number_by_item_id(
            tenant_id,
            items,
            config,
            default_warehouse_number=header_warehouse_number,
            warehouse_number_by_item_id=warehouse_number_by_item_id_from_wh_map(items, wh_numbers),
        )
        from apps.kuaiconnect.services.document_push.kingdee_outbound_invtype_resolve import (
            resolve_kingdee_out_invtype_by_item_id,
        )

        preferred_invtype = str(
            config.get("invtype_number") or config.get("outinvtype_number") or ""
        ).strip()
        invtype_by_item_id = await resolve_kingdee_out_invtype_by_item_id(
            tenant_id,
            items=items,
            quantity_attr="outbound_quantity",
            warehouse_number_by_item_id=wh_numbers,
            location_number_by_item_id=location_number_by_item_id,
            preferred_invtype=preferred_invtype,
            dry_run=dry_run,
        )
        model = build_kingdee_other_outbound_model(
            outbound=outbound,
            items=items,
            cfg=config,
            warehouse_number=header_warehouse_number,
            warehouse_numbers=wh_numbers,
            location_number_by_item_id=location_number_by_item_id,
            line_unit_qty_by_item_id=line_unit_qty_by_item_id,
            invtype_by_item_id=invtype_by_item_id,
        )
        log_billentry_dual_qty(
            doc_label="其他出库",
            doc_code=outbound.outbound_code,
            entries=model.get("billentry") or [],
        )
        if not (model.get("billentry") or []) and not dry_run:
            raise BusinessLogicError("其他出库单无有效明细数量，无法推送")
        if not dry_run:
            validate_kingdee_other_outbound_header(model)
        return config, form_id, model

    async def batch_update_linked_kingdee_bill(
        self,
        *,
        tenant_id: int,
        outbound: OtherOutbound,
        items: List[OtherOutboundItem],
        acting_user_id: int,
        relation: DocumentRelation,
        config: Dict[str, Any],
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        async def _prepare(merged: Dict[str, Any]) -> tuple[Dict[str, Any], str, Dict[str, Any]]:
            return await self._prepare_kingdee_push_model(
                tenant_id=tenant_id,
                outbound=outbound,
                items=items,
                acting_user_id=acting_user_id,
                config=merged,
                dry_run=dry_run,
            )

        return await kingdee_im_batch_update_linked_bill(
            tenant_id=tenant_id,
            spec=OTHER_OUTBOUND_REVOKE_SPEC,
            source_id=int(outbound.id),
            source_type=SOURCE_TYPE,
            relation=relation,
            base_config=config,
            prepare_model=_prepare,
            dry_run=dry_run,
        )

    async def _kingdee_submit_audit_only(
        self,
        *,
        tenant_id: int,
        config: Dict[str, Any],
        relation: DocumentRelation,
        outbound_type: Optional[str] = None,
        dry_run: bool,
    ) -> Dict[str, Any]:
        """已有关联时只调 batchSubmit / billbatchAudit。"""
        config = {
            **config,
            "form_id": str(config.get("form_id") or DEFAULT_FORM_ID).strip() or DEFAULT_FORM_ID,
        }
        expected_related = resolve_other_outbound_kingdee_expected_related_document(
            outbound_type,
            default=SOURCE_TYPE,
        )
        config = await enrich_kingdee_warehouse_push_config(
            tenant_id,
            config,
            expected_related_document=expected_related,
        )
        config = finalize_kingdee_warehouse_im_push_config(
            config,
            default_submit_path=IM_OTHEROUTBILL_BATCH_SUBMIT_PATH,
            default_audit_path=IM_OTHEROUTBILL_BATCH_AUDIT_PATH,
            default_body_wrap="data_list",
        )
        bill_no = str(relation.target_code or "").strip()
        bill_id = int(relation.target_id or 0)
        if dry_run:
            return {
                "success": True,
                "dry_run": True,
                "message": f"将补金蝶提交/审核 bill_no={bill_no or bill_id}",
                "bill_no": bill_no,
                "bill_id": bill_id,
            }
        return await DocumentPushPipeline().cosmic_im_submit_audit_only(
            tenant_id=tenant_id,
            connector_type="kingdee_cosmic",
            config=config,
            form_id=str(config.get("form_id") or DEFAULT_FORM_ID).strip() or DEFAULT_FORM_ID,
            bill_id=bill_id,
            bill_no=bill_no,
            source_type=SOURCE_TYPE,
            source_id=int(getattr(relation, "source_id", 0) or 0),
            target_profile=TARGET_PROFILE,
        )

    async def _push_now(
        self,
        *,
        tenant_id: int,
        outbound: OtherOutbound,
        items: List[OtherOutboundItem],
        acting_user_id: int,
        config: Dict[str, Any],
        dry_run: bool = False,
    ) -> Dict[str, Any]:
        config, form_id, model = await self._prepare_kingdee_push_model(
            tenant_id=tenant_id,
            outbound=outbound,
            items=items,
            acting_user_id=acting_user_id,
            config=config,
            dry_run=dry_run,
        )

        request = DocumentPushRequest(
            source_type=SOURCE_TYPE,
            source_id=int(outbound.id),
            target_profile=TARGET_PROFILE,
            source_code=outbound.outbound_code,
            source_name=outbound.outbound_code,
            connection_code=str(config.get("connection_code") or "").strip() or None,
            save_api_uuid=str(config.get("save_api_uuid") or "").strip() or None,
            dry_run=dry_run,
        )
        prepared = DocumentPushPrepared(
            form_id=form_id,
            model=model,
            target_type=TARGET_TYPE,
            target_name="金蝶苍穹其他出库单",
            relation_desc="其他出库推送金蝶苍穹其他出库单",
            connector_type="kingdee_cosmic",
            config=config,
        )

        async def _persist(result: Dict[str, Any]) -> None:
            await DocumentRelation.create(
                tenant_id=tenant_id,
                source_type=str(result.get("source_type") or SOURCE_TYPE),
                source_id=int(result.get("source_id") or outbound.id),
                source_code=result.get("source_code") or outbound.outbound_code,
                source_name=result.get("source_name") or outbound.outbound_code,
                target_type=str(result.get("target_type") or TARGET_TYPE),
                target_id=int(result.get("bill_id") or 0),
                target_code=(result.get("bill_no") or None),
                target_name=str(result.get("target_name") or "金蝶苍穹其他出库单"),
                relation_type="source",
                relation_mode="push",
                relation_desc=str(
                    result.get("relation_desc") or "其他出库推送金蝶苍穹其他出库单"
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


