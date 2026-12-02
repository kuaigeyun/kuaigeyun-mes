#!/usr/bin/env python3
"""生产探针：按领料单号查单据状态与最近外推/同步日志（只读）。"""
import asyncio
import json
import sys
from pathlib import Path

PICKING_CODE = sys.argv[1] if len(sys.argv) > 1 else "LL202611130001"
TENANT_HINT = sys.argv[2] if len(sys.argv) > 2 else "无锡连枝横"


async def main() -> None:
    backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
    from dotenv import load_dotenv

    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))

    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM

    await Tortoise.init(config=TORTOISE_ORM)

    from infra.models.tenant import Tenant
    from apps.kuaizhizao.models.production_picking import ProductionPicking
    from apps.kuaizhizao.models.production_picking_item import ProductionPickingItem
    from core.models.sync_run_log import SyncRunLog

    tenant = await Tenant.filter(name__icontains=TENANT_HINT).first()
    if not tenant:
        rows = await Tenant.all().values("id", "name")
        print("tenant_not_found", TENANT_HINT, rows[:10])
        await Tortoise.close_connections()
        return

    tid = int(tenant.id)
    picking = await ProductionPicking.filter(
        tenant_id=tid, picking_code=PICKING_CODE, deleted_at__isnull=True
    ).first()
    if not picking:
        print("picking_not_found", tid, PICKING_CODE)
        await Tortoise.close_connections()
        return

    items = await ProductionPickingItem.filter(
        tenant_id=tid, picking_id=picking.id, deleted_at__isnull=True
    ).order_by("id")

    try:
        from apps.kuaizhizao.models.production_picking_sync_binding import (
            ProductionPickingSyncBinding,
        )

        binding = await ProductionPickingSyncBinding.filter(tenant_id=tid).first()
    except Exception as e:
        binding = None
        binding_err = str(e)
    else:
        binding_err = None

    logs = (
        await SyncRunLog.filter(tenant_id=tid)
        .order_by("-id")
        .limit(200)
    )
    related = []
    pid = str(picking.id)
    push_logs = (
        await SyncRunLog.filter(
            tenant_id=tid,
            entity_type="document_push",
            target_profile__icontains="pick",
        )
        .order_by("-id")
        .limit(30)
    )
    for row in list(logs[:80]) + list(push_logs):
        text = f"{row.error_summary or ''} {row.target_profile or ''} {row.status}"
        if (
            PICKING_CODE in text
            or pid in text
            or (row.entity_type == "document_push" and row.created_at)
        ):
            related.append(
                {
                    "id": row.id,
                    "status": row.status,
                    "entity_type": row.entity_type,
                    "target_profile": row.target_profile,
                    "error_summary": row.error_summary,
                    "started_at": str(row.started_at),
                    "finished_at": str(row.finished_at),
                }
            )
        if len(related) >= 20:
            break

    out = {
        "tenant": {"id": tid, "name": tenant.name},
        "picking": {
            "id": picking.id,
            "code": picking.picking_code,
            "status": picking.status,
            "review_status": picking.review_status,
            "work_order_code": picking.work_order_code,
            "picker_id": picking.picker_id,
            "picker_name": picking.picker_name,
            "pick_department_code": picking.pick_department_code,
            "pick_department_name": picking.pick_department_name,
        },
        "item_count": len(items),
        "items_sample": [
            {
                "material_code": i.material_code,
                "warehouse_id": i.warehouse_id,
                "picked_quantity": str(i.picked_quantity),
                "required_quantity": str(i.required_quantity),
            }
            for i in items[:5]
        ],
        "sync_binding": None
        if binding is None
        else {
            "api_uuid": str(getattr(binding, "api_uuid", None) or ""),
            "dataset_uuid": str(getattr(binding, "dataset_uuid", None) or ""),
            "push_targets": getattr(binding, "push_targets", None),
            "trigger_actions": getattr(binding, "trigger_actions", None),
        },
        "binding_err": binding_err,
        "sync_logs": related,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2, default=str))
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())