#!/usr/bin/env python3
"""生产：租户 2–5 逐个对齐金蝶仓储外推 + 单据/主数据同步绑定 + 工具栏同步开关（参考租户2）。

用法（生产机）:
  sudo …/.venv/bin/python fast-deploy/scripts/prod_lzhtech_align_tenants_245.py
  … --dry-run
  … --tenant-id 4   # 仅启恒
"""
from __future__ import annotations

import argparse
import asyncio
import copy
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
TENANT_ORG = {2: "BU-00001", 3: "BU-00003", 4: "BU-00005", 5: "BU-00002"}
REF_TENANT = 2
TENANT_ORDER = (2, 3, 4, 5)

WAREHOUSE_MAIN_KEYS = (
    "kingdee_production_picking_push",
    "kingdee_finished_goods_receipt_push",
    "kingdee_other_outbound_push",
    "kingdee_other_inbound_push",
    "kingdee_purchase_receipt_push",
    "kingdee_sales_delivery_push",
)

CFG_KEY_BY_BINDING: Tuple[Tuple[str, str, str], ...] = (
    (
        "apps.kuaizhizao.models.production_picking_sync_binding",
        "ProductionPickingSyncBinding",
        "kingdee_production_picking_push",
    ),
    (
        "apps.kuaizhizao.models.other_outbound_sync_binding",
        "OtherOutboundSyncBinding",
        "kingdee_other_outbound_push",
    ),
    (
        "apps.kuaizhizao.models.finished_goods_receipt_sync_binding",
        "FinishedGoodsReceiptSyncBinding",
        "kingdee_finished_goods_receipt_push",
    ),
    (
        "apps.kuaizhizao.models.other_inbound_sync_binding",
        "OtherInboundSyncBinding",
        "kingdee_other_inbound_push",
    ),
    (
        "apps.kuaizhizao.models.purchase_receipt_sync_binding",
        "PurchaseReceiptSyncBinding",
        "kingdee_purchase_receipt_push",
    ),
    (
        "apps.kuaizhizao.models.sales_delivery_sync_binding",
        "SalesDeliverySyncBinding",
        "kingdee_sales_delivery_push",
    ),
    (
        "apps.kuaizhizao.models.inventory_sync_binding",
        "InventorySyncBinding",
        "kingdee_inventory_push",
    ),
    (
        "apps.kuaizhizao.models.purchase_order_sync_binding",
        "PurchaseOrderSyncBinding",
        "kingdee_purchase_order_push",
    ),
    (
        "apps.kuaizhizao.models.sales_order_sync_binding",
        "SalesOrderSyncBinding",
        "kingdee_sales_order_push",
    ),
    (
        "apps.kuaizhizao.models.work_order_sync_binding",
        "WorkOrderSyncBinding",
        "kingdee_production_order_push",
    ),
    (
        "apps.kuaizhizao.models.reporting_sync_binding",
        "ReportingSyncBinding",
        "kingdee_production_report_push",
    ),
)

MASTER_BINDINGS: Tuple[Tuple[str, str], ...] = (
    ("apps.master_data.models.master_data_sync_binding", "MaterialUnitSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "MaterialGroupSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "MaterialSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "MaterialMultiUnitSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "MaterialBatchManageSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "CustomerSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "SupplierSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "WarehouseSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "WarehouseLocationRefSyncBinding"),
    ("apps.master_data.models.master_data_sync_binding", "StorageLocationSyncBinding"),
)


def _backend() -> Path:
    env = os.environ.get("RIVEREDGE_BACKEND_ROOT", "").strip()
    if env:
        return Path(env)
    script = Path(__file__).resolve()
    if script.parent.name == "scripts":
        cand = script.parents[2] / "riveredge-backend"
        if cand.is_dir():
            return cand
    return Path("/home/ubuntu/kuaigeyun/riveredge-backend")


def _repo_root() -> Path:
    return _backend().parent


def _preset_dir() -> Path:
    env = os.environ.get("LZHTECH_PRESET_DIR", "").strip()
    if env:
        return Path(env)
    script = Path(__file__).resolve()
    local = script.parent / "lzhtech_presets"
    if local.is_dir():
        return local
    repo = _repo_root() / "fast-deploy/config/presets"
    if repo.is_dir():
        return repo
    return local


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _preset_quads() -> dict:
    path = _preset_dir() / "lzhtech-cosmic-warehouse-push-quads.json"
    if path.is_file():
        return _load_json(path)
    return json.loads(
        """{
  "tenant_org": {"2": "BU-00001", "3": "BU-00003", "4": "BU-00005", "5": "BU-00002"},
  "blocks": {
    "kingdee_production_picking_push": {"enabled": true, "billtype_number": "im_otheroutbill_BT", "biztype_number": "355", "invscheme_number": "355", "linetype_number": "010", "outinvstatus_number": "110", "outinvtype_number": "110", "save_path": "kapi/v2/fd81/im/im_otheroutbill/add3", "body_wrap": "data", "operate_body_wrap": "data", "submit_after_save": true, "audit_after_save": true},
    "kingdee_finished_goods_receipt_push": {"enabled": true, "billtype_number": "im_otherinbill_SC", "biztype_number": "354", "invscheme_number": "354", "linetype_number": "010", "invstatus_number": "110", "invtype_number": "110", "save_path": "kapi/v2/im/im_otherinbill/batchAdd", "body_wrap": "data_list", "submit_after_save": true, "audit_after_save": true},
    "kingdee_other_outbound_push": {"enabled": true, "billtype_number": "im_OtherOutBill_STD_BT_S", "biztype_number": "355", "invscheme_number": "355", "linetype_number": "010", "outinvstatus_number": "110", "outinvtype_number": "110", "save_path": "kapi/v2/fd81/im/im_otheroutbill/add3", "body_wrap": "data", "submit_after_save": true, "audit_after_save": true},
    "kingdee_other_inbound_push": {"enabled": true, "billtype_number": "im_OtherInBill_STD_BT_S", "biztype_number": "356", "invscheme_number": "356", "linetype_number": "010", "invstatus_number": "110", "invtype_number": "110", "save_path": "kapi/v2/im/im_otherinbill/batchAdd", "body_wrap": "data_list", "submit_after_save": true, "audit_after_save": true},
    "kingdee_purchase_receipt_push": {"enabled": true, "billtype_number": "im_PurInBill_STD_BT_S", "biztype_number": "110", "invscheme_number": "110", "linetype_number": "010", "invstatus_number": "110", "invtype_number": "110", "save_path": "kapi/v2/fd81/im/im_purinbill/add2", "body_wrap": "data", "submit_after_save": true, "audit_after_save": true},
    "kingdee_sales_delivery_push": {"enabled": true, "billtype_number": "im_SalOutBill_STD_BT_S", "biztype_number": "210", "invscheme_number": "210", "linetype_number": "010", "invstatus_number": "110", "invtype_number": "110", "save_path": "kapi/v2/im/im_saloutbill/batchAdd", "body_wrap": "data_list", "submit_after_save": true, "audit_after_save": true}
  }
}"""
    )


def _preset_asset_purin() -> dict:
    path = _preset_dir() / "lzhtech-tenant2-kingdee-purchase-receipt-push-asset.json"
    if path.is_file():
        return _load_json(path)
    return {
        "kingdee_purchase_receipt_push_asset": {
            "enabled": True,
            "billtype_number": "im_PurInBill_Asset_BT_S",
            "biztype_number": "111",
            "invscheme_number": "115",
            "linetype_number": "040",
            "invstatus_number": "110",
            "invtype_number": "110",
        }
    }


def _preset_asset_oo() -> dict:
    path = _preset_dir() / "lzhtech-tenant2-kingdee-other-outbound-push-asset.json"
    if path.is_file():
        return _load_json(path)
    return {
        "kingdee_other_outbound_push_asset": {
            "enabled": True,
            "billtype_number": "im_OtherOutBill_Asset_BT_S",
            "biztype_number": "322",
            "invscheme_number": "357",
            "linetype_number": "040",
            "outinvstatus_number": "110",
            "outinvtype_number": "110",
            "save_path": "kapi/v2/fd81/im/im_otheroutbill/add3",
            "body_wrap": "data",
            "submit_after_save": True,
            "audit_after_save": True,
            "fail_on_error": False,
        }
    }


async def _map_api_uuid(ref_tid: int, tid: int, ref_uuid: str) -> str:
    from core.models.api import API

    ref_uuid = str(ref_uuid or "").strip()
    if not ref_uuid:
        return ""
    ref = await API.filter(tenant_id=ref_tid, uuid=ref_uuid, deleted_at__isnull=True).first()
    if not ref:
        return ref_uuid if tid == ref_tid else ""
    code = str(ref.code or "").strip()
    if code:
        tgt = await API.filter(tenant_id=tid, code=code, deleted_at__isnull=True).first()
        if tgt:
            return str(tgt.uuid)
    path = str(ref.path or "").strip()
    if path:
        tgt = await API.filter(tenant_id=tid, path=path, deleted_at__isnull=True).first()
        if tgt:
            return str(tgt.uuid)
    if tid == ref_tid:
        return ref_uuid
    return ""


def _sources_nonempty(row: Any) -> bool:
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import (
        normalize_sources_json,
    )

    sources = normalize_sources_json(getattr(row, "sources", None))
    if sources:
        return True
    api_uuid = str(getattr(row, "api_uuid", None) or "").strip()
    dataset_uuid = str(getattr(row, "dataset_uuid", None) or "").strip()
    return bool(api_uuid or dataset_uuid)


async def _clone_sources(ref_row: Any, tid: int, ref_tid: int) -> List[Dict[str, Any]]:
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import (
        normalize_sources_json,
    )

    sources = normalize_sources_json(getattr(ref_row, "sources", None))
    if not sources:
        st = str(getattr(ref_row, "source_type", None) or "").strip().lower()
        if st == "api":
            api_uuid = await _map_api_uuid(ref_tid, tid, str(ref_row.api_uuid or ""))
            if api_uuid:
                return [
                    {
                        "kind": "api",
                        "api_uuid": api_uuid,
                        "field_mapping": dict(ref_row.field_mapping or {}),
                    }
                ]
        return []
    out: List[Dict[str, Any]] = []
    for src in sources:
        item = dict(src)
        if str(item.get("kind") or "").lower() == "api":
            item["api_uuid"] = await _map_api_uuid(ref_tid, tid, str(item.get("api_uuid") or ""))
        out.append(item)
    return out


async def _ensure_standard_other_out_add3(tid: int, org: str, wh: Dict[str, Any]) -> Dict[str, Any]:
    from core.models.api import API
    from core.services.integration.kingdee_cosmic_api_presets import build_im_otheroutbill_add3_preset

    std = dict(wh.get("kingdee_other_outbound_push") or {})
    std_cfg = dict(wh.get("kingdee_other_outbound_push") or {})
    std.update(
        {
            "enabled": True,
            "org_number": org,
            "bizorg_number": org,
            "save_path": "kapi/v2/fd81/im/im_otheroutbill/add3",
            "body_wrap": "data",
            "operate_body_wrap": "data",
        }
    )
    code = f"add3_im_otheroutbill_std_{tid}"
    api = await API.filter(tenant_id=tid, code=code, deleted_at__isnull=True).first()
    if not api:
        preset = build_im_otheroutbill_add3_preset()
        body = copy.deepcopy(preset["request_body"])
        data = body.get("data")
        if isinstance(data, dict):
            data = dict(data)
            for k in ("billtype_number", "biztype_number", "invscheme_number"):
                v = std_cfg.get(k)
                if v:
                    data[k] = v
            data["org_number"] = org
            data["bizorg_number"] = org
            if isinstance(data.get("billentry"), list) and data["billentry"]:
                data["billentry"][0]["linetype_number"] = std_cfg.get("linetype_number") or "010"
            body["data"] = data
        template = await API.filter(
            tenant_id=tid,
            deleted_at__isnull=True,
            path__icontains="im_otheroutbill",
        ).first()
        api = await API.create(
            tenant_id=tid,
            code=code,
            name=preset["name"],
            path=preset["path"],
            method="POST",
            description=preset["description"],
            related_document_code="other_outbound",
            request_body=body,
            request_headers=getattr(template, "request_headers", None) if template else None,
            integration_config_id=getattr(template, "integration_config_id", None) if template else None,
            is_active=True,
        )
    std["save_api_uuid"] = str(api.uuid)
    wh["kingdee_other_outbound_push"] = std
    return wh


async def _ensure_production_picking_add3(tid: int, org: str, wh: Dict[str, Any]) -> Dict[str, Any]:
    from core.models.api import API
    from core.services.integration.kingdee_cosmic_api_presets import (
        build_im_otheroutbill_production_picking_add3_preset,
    )

    pp = dict(wh.get("kingdee_production_picking_push") or {})
    pp.update(
        {
            "enabled": True,
            "billtype_number": "im_otheroutbill_BT",
            "biztype_number": "355",
            "invscheme_number": "355",
            "linetype_number": "010",
            "outinvstatus_number": "110",
            "outinvtype_number": "110",
            "org_number": org,
            "bizorg_number": org,
            "save_path": "kapi/v2/fd81/im/im_otheroutbill/add3",
            "body_wrap": "data",
            "operate_body_wrap": "data",
            "submit_after_save": True,
            "audit_after_save": True,
            "fail_on_error": False,
        }
    )
    code = f"add3_im_otheroutbill_production_picking_{tid}"
    api = await API.filter(tenant_id=tid, code=code, deleted_at__isnull=True).first()
    if not api:
        preset = build_im_otheroutbill_production_picking_add3_preset()
        body = copy.deepcopy(preset["request_body"])
        data = body.get("data")
        if isinstance(data, dict):
            data = dict(data)
            data["billtype_number"] = pp["billtype_number"]
            data["biztype_number"] = pp["biztype_number"]
            data["invscheme_number"] = pp["invscheme_number"]
            data["org_number"] = org
            data["bizorg_number"] = org
            if isinstance(data.get("billentry"), list) and data["billentry"]:
                data["billentry"][0]["linetype_number"] = pp["linetype_number"]
            body["data"] = data
        std = await API.filter(
            tenant_id=tid,
            deleted_at__isnull=True,
            path__icontains="im_otheroutbill",
        ).first()
        api = await API.create(
            tenant_id=tid,
            code=code,
            name=preset["name"],
            path=preset["path"],
            method="POST",
            description=preset["description"],
            related_document_code="production_picking",
            request_body=body,
            request_headers=getattr(std, "request_headers", None) if std else None,
            integration_config_id=getattr(std, "integration_config_id", None) if std else None,
            is_active=True,
        )
    pp["save_api_uuid"] = str(api.uuid)
    wh["kingdee_production_picking_push"] = pp
    return wh


async def _ensure_asset_other_out(tid: int, org: str, wh: Dict[str, Any], fields: Dict[str, Any]) -> Dict[str, Any]:
    from core.models.api import API

    std = dict(wh.get("kingdee_other_outbound_push") or {})
    std_uuid = str(std.get("save_api_uuid") or "").strip()
    asset = dict(wh.get("kingdee_other_outbound_push_asset") or {})
    for key, val in fields.items():
        if val is not None:
            asset[key] = val
    asset["enabled"] = True
    asset["org_number"] = org
    asset["bizorg_number"] = org

    code = f"add3_im_otheroutbill_asset_{tid}"
    api = await API.filter(tenant_id=tid, code=code, deleted_at__isnull=True).first()
    if not api:
        api = await API.filter(
            tenant_id=tid,
            deleted_at__isnull=True,
            related_document_code="other_outbound_asset",
        ).first()
    if not api and std_uuid:
        std_api = await API.filter(tenant_id=tid, uuid=std_uuid).first()
        if std_api:
            body = copy.deepcopy(std_api.request_body) if isinstance(std_api.request_body, dict) else {}
            data = body.get("data")
            if isinstance(data, dict):
                data = dict(data)
                for k in (
                    "billtype_number",
                    "biztype_number",
                    "invscheme_number",
                    "org_number",
                    "bizorg_number",
                ):
                    v = asset.get(k) if k.startswith("bill") or k.startswith("biz") or k.startswith("inv") else org
                    if k in ("org_number", "bizorg_number"):
                        data[k] = org
                    elif v:
                        data[k] = v
                if isinstance(data.get("billentry"), list) and data["billentry"]:
                    row0 = dict(data["billentry"][0])
                    lt = asset.get("linetype_number")
                    if lt:
                        row0["linetype_number"] = lt
                    data["billentry"][0] = row0
                body["data"] = data
            api = await API.create(
                tenant_id=tid,
                code=code,
                name="【自定义】苍穹资产其他出库新增(含领用人)",
                path=str(std_api.path or "kapi/v2/fd81/im/im_otheroutbill/add3"),
                method=std_api.method or "POST",
                description="MES 资产出库外推专用 add3",
                related_document_code="other_outbound_asset",
                request_body=body,
                request_headers=std_api.request_headers,
                integration_config_id=getattr(std_api, "integration_config_id", None),
                is_active=True,
            )
    if api:
        asset["save_api_uuid"] = str(api.uuid)
    wh["kingdee_other_outbound_push_asset"] = asset
    return wh


async def _ensure_asset_purin(tid: int, org: str, wh: Dict[str, Any], fields: Dict[str, Any]) -> Dict[str, Any]:
    main = dict(wh.get("kingdee_purchase_receipt_push") or {})
    asset = dict(wh.get("kingdee_purchase_receipt_push_asset") or {})
    asset.update(fields)
    asset["enabled"] = True
    asset["org_number"] = org
    asset["bizorg_number"] = org
    if not str(asset.get("save_api_uuid") or "").strip():
        su = str(main.get("save_api_uuid") or "").strip()
        if su:
            asset["save_api_uuid"] = su
    if not str(asset.get("save_path") or "").strip():
        sp = str(main.get("save_path") or "").strip()
        if sp:
            asset["save_path"] = sp
    wh["kingdee_purchase_receipt_push_asset"] = asset
    return wh


async def _ensure_auxiliary_other_out(tid: int, org: str, wh: Dict[str, Any]) -> Dict[str, Any]:
    std = dict(wh.get("kingdee_other_outbound_push") or {})
    aux = dict(wh.get("kingdee_other_outbound_push_auxiliary") or {})
    aux["enabled"] = True
    aux["org_number"] = org
    aux["bizorg_number"] = org
    if str(std.get("save_api_uuid") or "").strip():
        aux["save_api_uuid"] = std["save_api_uuid"]
    for key in (
        "billtype_number",
        "biztype_number",
        "invscheme_number",
        "linetype_number",
        "outinvstatus_number",
        "outinvtype_number",
        "save_path",
        "save_api_uuid",
        "body_wrap",
        "operate_body_wrap",
        "submit_after_save",
        "audit_after_save",
        "fail_on_error",
    ):
        if not str(aux.get(key) or "").strip() and std.get(key) is not None:
            aux[key] = std.get(key)
    wh["kingdee_other_outbound_push_auxiliary"] = aux
    return wh


async def _fill_missing_save_uuid_by_path(tid: int, wh: Dict[str, Any]) -> Dict[str, Any]:
    from core.models.api import API

    for key in WAREHOUSE_MAIN_KEYS + (
        "kingdee_other_outbound_push_asset",
        "kingdee_purchase_receipt_push_asset",
    ):
        cfg = dict(wh.get(key) or {})
        if not cfg.get("enabled"):
            continue
        if str(cfg.get("save_api_uuid") or "").strip():
            continue
        want = str(cfg.get("save_path") or "").strip().lower()
        if not want:
            continue
        for api in await API.filter(tenant_id=tid, deleted_at__isnull=True, is_active=True).all():
            if str(api.path or "").strip().lower() == want:
                cfg["save_api_uuid"] = str(api.uuid)
                wh[key] = cfg
                break
    return wh


async def _align_document_bindings(
    tid: int,
    ref_tid: int,
    wh: Dict[str, Any],
    dry_run: bool,
    log: List[str],
) -> None:
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import push_targets_from_row

    for mod, cls, cfg_key in CFG_KEY_BY_BINDING:
        try:
            m = __import__(mod, fromlist=[cls])
            Model = getattr(m, cls)
        except Exception:
            continue
        ref = await Model.filter(tenant_id=ref_tid).first()
        row = await Model.filter(tenant_id=tid).first()
        changed = False
        if not row:
            if dry_run:
                log.append(f"{cls}: would_create")
                continue
            row = await Model.create(tenant_id=tid)
            changed = True
            log.append(f"{cls}: created")
        if ref and not _sources_nonempty(row):
            sources = await _clone_sources(ref, tid, ref_tid)
            if sources:
                row.sources = sources
                if sources[0].get("kind") == "api":
                    row.source_type = "api"
                    row.api_uuid = sources[0].get("api_uuid")
                row.field_mapping = sources[0].get("field_mapping") or row.field_mapping
                changed = True
                log.append(f"{cls}: sources_aligned")
        if ref and getattr(ref, "trigger_actions", None) and not getattr(row, "trigger_actions", None):
            row.trigger_actions = ref.trigger_actions
            changed = True
        cfg = dict(wh.get(cfg_key) or {})
        save_uuid = str(cfg.get("save_api_uuid") or "").strip()
        if cfg.get("enabled"):
            targets = push_targets_from_row(row)
            if not targets:
                targets = [{"user_saved": True, "push_enabled": True}]
                changed = True
            t0 = dict(targets[0])
            if not t0.get("push_enabled"):
                t0["push_enabled"] = True
                changed = True
            if save_uuid and t0.get("save_api_uuid") != save_uuid:
                t0["save_api_uuid"] = save_uuid
                changed = True
            if not str(t0.get("connection_code") or "").strip():
                t0["connection_code"] = "lzhtech"
                changed = True
            targets[0] = t0
            if changed:
                row.push_targets = targets
                log.append(f"{cls}: push_target_on")
        if changed and not dry_run:
            await row.save()


async def _align_master_bindings(tid: int, ref_tid: int, dry_run: bool, log: List[str]) -> None:
    class_names = [c for _, c in MASTER_BINDINGS]
    m = __import__(
        "apps.master_data.models.master_data_sync_binding",
        fromlist=class_names,
    )
    for _, cls in MASTER_BINDINGS:
        Model = getattr(m, cls)
        ref = await Model.filter(tenant_id=ref_tid).first()
        row = await Model.filter(tenant_id=tid).first()
        if not row and ref:
            if dry_run:
                log.append(f"{cls}: would_create")
                continue
            row = await Model.create(tenant_id=tid)
        if not row or not ref:
            continue
        if _sources_nonempty(row):
            continue
        sources = await _clone_sources(ref, tid, ref_tid)
        if not sources:
            log.append(f"{cls}: ref_has_no_sources")
            continue
        row.sources = sources
        if sources[0].get("kind") == "api":
            row.source_type = "api"
            row.api_uuid = sources[0].get("api_uuid")
        row.field_mapping = sources[0].get("field_mapping") or ref.field_mapping
        if not dry_run:
            await row.save()
        log.append(f"{cls}: master_sources_on")


async def align_one_tenant(tid: int, dry_run: bool) -> Dict[str, Any]:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService

    org = TENANT_ORG.get(tid)
    if not org:
        return {"tenant_id": tid, "error": "no_org"}
    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    log: List[str] = []
    try:
        biz = await svc.get_business_config(tid)
        wh = dict((biz.get("parameters") or {}).get("warehouse") or {})
        quads = _preset_quads()
        org_map = quads.get("tenant_org") or {}
        blocks = dict(quads.get("blocks") or {})
        for key, block in blocks.items():
            cur = dict(wh.get(key) or {})
            merged = {**cur, **block, "org_number": org, "bizorg_number": org, "enabled": True}
            wh[key] = merged
            log.append(f"warehouse_quad:{key}")

        wh = await _ensure_standard_other_out_add3(tid, org, wh)
        log.append("standard_other_out_add3")
        wh = await _ensure_production_picking_add3(tid, org, wh)
        log.append("production_picking_add3")

        asset_purin = _preset_asset_purin().get("kingdee_purchase_receipt_push_asset") or {}
        wh = await _ensure_asset_purin(tid, org, wh, dict(asset_purin))
        log.append("asset_purin")

        asset_oo = _preset_asset_oo().get("kingdee_other_outbound_push_asset") or {}
        wh = await _ensure_asset_other_out(tid, org, wh, dict(asset_oo))
        log.append("asset_other_out")

        wh = await _ensure_auxiliary_other_out(tid, org, wh)
        log.append("auxiliary_other_out")

        wh = await _fill_missing_save_uuid_by_path(tid, wh)

        if not dry_run:
            await svc.batch_update_process_parameters(tid, {"warehouse": wh})

        await _align_document_bindings(tid, REF_TENANT, wh, dry_run, log)
        await _align_master_bindings(tid, REF_TENANT, dry_run, log)

        return {"tenant_id": tid, "org": org, "dry_run": dry_run, "steps": log}
    finally:
        await Tortoise.close_connections()


async def main(tenant_ids: List[int], dry_run: bool) -> None:
    backend = _backend()
    from dotenv import load_dotenv

    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))
    for tid in tenant_ids:
        if tid not in TENANT_ORDER:
            continue
        result = await align_one_tenant(tid, dry_run)
        print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--tenant-id", type=int, action="append", default=list(TENANT_ORDER))
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args()
    ordered = [t for t in TENANT_ORDER if t in args.tenant_id]
    asyncio.run(main(ordered, args.dry_run))