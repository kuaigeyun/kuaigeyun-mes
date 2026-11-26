#!/usr/bin/env python3
"""业务配置缺 save_api_uuid 时，从同步绑定首条已启用外推目标回填（不改绑定）。"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any, List, Optional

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


def _backend() -> Path:
    env = os.environ.get("RIVEREDGE_BACKEND_ROOT", "").strip()
    if env:
        return Path(env)
    return Path("/home/ubuntu/kuaigeyun/riveredge-backend")


def _first_save_uuid(row: Any) -> Optional[str]:
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import (
        push_targets_from_row,
    )

    for t in push_targets_from_row(row):
        if not isinstance(t, dict) or not t.get("push_enabled"):
            continue
        su = str(t.get("save_api_uuid") or "").strip()
        if su:
            return su
    return None


async def main(tenant_ids: List[int], dry_run: bool) -> None:
    from dotenv import load_dotenv

    backend = _backend()
    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))

    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService

    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    for tid in tenant_ids:
        biz = await svc.get_business_config(tid)
        wh = dict((biz.get("parameters") or {}).get("warehouse") or {})
        changed_keys: List[str] = []
        for mod, cls, cfg_key in BINDING_MODELS:
            cfg = dict(wh.get(cfg_key) or {})
            if not cfg.get("enabled"):
                continue
            if str(cfg.get("save_api_uuid") or "").strip():
                continue
            try:
                m = __import__(mod, fromlist=[cls])
                Model = getattr(m, cls)
            except Exception:
                continue
            binding = await Model.filter(tenant_id=tid).first()
            if not binding:
                continue
            su = _first_save_uuid(binding)
            if not su:
                continue
            cfg["save_api_uuid"] = su
            wh[cfg_key] = cfg
            changed_keys.append(cfg_key)
        if changed_keys:
            print(
                json.dumps(
                    {"tenant_id": tid, "backfilled_keys": changed_keys},
                    ensure_ascii=False,
                )
            )
        if changed_keys and not dry_run:
            await svc.batch_update_process_parameters(tid, {"warehouse": wh})
    await Tortoise.close_connections()
    if dry_run:
        print("dry-run；加 --apply 写库")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--tenant-id", type=int, action="append", default=[2, 3, 4, 5])
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    asyncio.run(main(args.tenant_id, dry_run=not args.apply))