#!/usr/bin/env python3
"""将已启用的仓储外推业务配置四元组写回对应 Save 接口 request_body 样例（去掉 REPLACE_*）。"""
from __future__ import annotations

import argparse
import asyncio
import copy
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

WAREHOUSE_KEYS = (
    "kingdee_production_picking_push",
    "kingdee_finished_goods_receipt_push",
    "kingdee_other_outbound_push",
    "kingdee_other_inbound_push",
    "kingdee_purchase_receipt_push",
    "kingdee_sales_delivery_push",
)

BINDING_MODELS = (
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
)

HEADER_KEYS = (
    "org_number",
    "bizorg_number",
    "createorg_number",
    "billtype_number",
    "bill_type_number",
    "biztype_number",
    "invscheme_number",
    "inwscheme_number",
    "inv_scheme_number",
    "invstatus_number",
    "invtype_number",
    "outinvstatus_number",
    "outinvtype_number",
    "linetype_number",
)


def _backend() -> Path:
    env = os.environ.get("RIVEREDGE_BACKEND_ROOT", "").strip()
    if env:
        return Path(env)
    return Path("/home/ubuntu/kuaigeyun/riveredge-backend")


def _header_row(body: Any) -> Optional[Dict[str, Any]]:
    from core.services.integration.kingdee_warehouse_document_push_config import (
        _header_row_from_save_api_body,
    )

    row = _header_row_from_save_api_body(body)
    return row if isinstance(row, dict) else None


def _patch_body(body: Any, cfg: Dict[str, Any], org: str) -> tuple[Any, bool]:
    if not isinstance(body, dict):
        return body, False
    out = copy.deepcopy(body)
    row = _header_row(out)
    if not isinstance(row, dict):
        return body, False
    changed = False
    org_fields = {"org_number", "bizorg_number", "createorg_number"}
    org_use = org or str(cfg.get("org_number") or cfg.get("bizorg_number") or "").strip()
    for key in HEADER_KEYS:
        if key in org_fields:
            val = org_use
        else:
            val = cfg.get(key)
            if key == "bill_type_number" and val is None:
                val = cfg.get("billtype_number")
        if val is None or str(val).strip() == "":
            continue
        if str(row.get(key) or "").strip() != str(val).strip():
            row[key] = str(val).strip()
            changed = True
    entries = row.get("billentry")
    if isinstance(entries, list) and entries and isinstance(entries[0], dict):
        lt = cfg.get("linetype_number")
        if lt and str(entries[0].get("linetype_number") or "").startswith("REPLACE"):
            entries[0]["linetype_number"] = str(lt)
            changed = True
    return out, changed


def _binding_save_uuids(row: Any) -> Set[str]:
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import (
        push_targets_from_row,
    )

    out: Set[str] = set()
    for t in push_targets_from_row(row):
        if not isinstance(t, dict) or not t.get("push_enabled"):
            continue
        su = str(t.get("save_api_uuid") or "").strip()
        if su:
            out.add(su)
    return out


def _is_save_path(path: str) -> bool:
    low = (path or "").lower().replace("_", "")
    return any(x in low for x in ("batchadd", "/add", "add2", "add3", "batchsave", "save"))


async def _patch_api(
    tid: int,
    key: str,
    uuid: str,
    cfg: Dict[str, Any],
    org: str,
    dry_run: bool,
    source: str,
) -> None:
    from core.models.api import API

    api = await API.filter(tenant_id=tid, uuid=uuid, deleted_at__isnull=True).first()
    if not api:
        print(json.dumps({"tenant_id": tid, "key": key, "source": source, "missing_api": uuid}))
        return
    if not _is_save_path(str(api.path or "")):
        return
    new_body, changed = _patch_body(api.request_body, cfg, org)
    if not changed:
        return
    print(
        json.dumps(
            {
                "tenant_id": tid,
                "key": key,
                "source": source,
                "api": api.name,
                "uuid": uuid,
                "patched": True,
            },
            ensure_ascii=False,
        )
    )
    if not dry_run:
        api.request_body = new_body
        await api.save(update_fields=["request_body", "updated_at"])


async def main(tenant_ids: List[int], dry_run: bool) -> None:
    from dotenv import load_dotenv

    backend = _backend()
    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))

    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService
    from core.services.integration.kingdee_cosmic_paths import (
        resolve_kingdee_cosmic_createorg_number,
    )
    from core.models.integration_config import IntegrationConfig

    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    for tid in tenant_ids:
        conn = await IntegrationConfig.filter(
            tenant_id=tid, code="lzhtech", is_active=True, deleted_at__isnull=True
        ).first()
        org = ""
        if conn:
            org = resolve_kingdee_cosmic_createorg_number(conn.get_config() or {}) or ""
        wh = dict(
            (await svc.get_business_config(tid)).get("parameters", {}).get("warehouse") or {}
        )
        seen: Set[str] = set()
        for key in WAREHOUSE_KEYS:
            cfg = wh.get(key) or {}
            if not isinstance(cfg, dict) or not cfg.get("enabled"):
                continue
            uuid = str(cfg.get("save_api_uuid") or "").strip()
            if uuid:
                seen.add(uuid)
                await _patch_api(tid, key, uuid, cfg, org, dry_run, "business_config")
        for mod, cls, cfg_key in BINDING_MODELS:
            try:
                m = __import__(mod, fromlist=[cls])
                Model = getattr(m, cls)
            except Exception:
                continue
            binding = await Model.filter(tenant_id=tid).first()
            if not binding:
                continue
            cfg = wh.get(cfg_key) or {}
            if not isinstance(cfg, dict) or not cfg.get("enabled"):
                continue
            for uuid in sorted(_binding_save_uuids(binding)):
                if uuid in seen:
                    continue
                seen.add(uuid)
                await _patch_api(tid, cfg_key, uuid, cfg, org, dry_run, "binding")
    await Tortoise.close_connections()
    if dry_run:
        print("dry-run；加 --apply 写库")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--tenant-id", type=int, action="append", default=[2, 3, 4, 5])
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    asyncio.run(main(args.tenant_id, dry_run=not args.apply))