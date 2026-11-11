#!/usr/bin/env python3
"""租户级金蝶强一致：只读审计 + 可选走系统 sync-from-source 编排（禁止硬改 MaterialBatch）。

用法（生产机 riveredge-backend 目录）：
  TENANT_ID=2 PYTHONPATH=src uv run python scripts/tenant_kingdee_strong_consistency.py --audit
  TENANT_ID=2 PYTHONPATH=src uv run python scripts/tenant_kingdee_strong_consistency.py --sync-master-data
  TENANT_ID=2 PYTHONPATH=src uv run python scripts/tenant_kingdee_strong_consistency.py --sync-inventory

与 PC 相同 HTTP（须登录与 X-Client-Channel）：
  GET  /api/v1/apps/kuaizhizao/reports/kingdee-consistency/audit
  POST /api/v1/apps/kuaizhizao/reports/kingdee-consistency/sync-master-data
  POST /api/v1/apps/kuaizhizao/reports/kingdee-consistency/sync-inventory
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

_backend = Path(__file__).resolve().parents[1]
load_dotenv(_backend / ".env")
sys.path.insert(0, str(_backend / "src"))


async def _init_db() -> None:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM

    await Tortoise.init(config=TORTOISE_ORM)


async def _close_db() -> None:
    from tortoise import Tortoise

    await Tortoise.close_connections()


async def _resolve_cli_actor(tenant_id: int):
    from infra.models.user import User

    return await User.filter(tenant_id=tenant_id, is_active=True, deleted_at__isnull=True).order_by("id").first()


def _print_audit(audit) -> None:
    print("\n=== 仓储红灯（须先按 remediation 走外推/撤回 API）===")
    if not audit.inventory_pull_blockers:
        print("(无)")
    else:
        for b in audit.inventory_pull_blockers[:30]:
            print(b.reason)
            for r in b.remediation:
                print(f"  → {r.action} {r.method} {r.path} {r.body or ''} {r.note or ''}")
        if len(audit.inventory_pull_blockers) > 30:
            print(f"... 另有 {len(audit.inventory_pull_blockers) - 30} 条")

    print("\n=== 仓库同名多编码 ===")
    if not audit.duplicate_warehouse_names:
        print("(无)")
    else:
        for d in audit.duplicate_warehouse_names:
            print(f"{d.name}: {', '.join(d.codes)} ids={d.warehouse_ids}")

    print("\n=== 即时库存空仓位（修复：全量即时库存入站，勿 SQL）===")
    if not audit.empty_location_batches:
        print("(无)")
    else:
        for e in audit.empty_location_batches[:40]:
            print(
                f"material={e.material_id} wh={e.warehouse_code} qty={e.quantity} "
                f"→ 应收 {e.expected_location_code}"
            )
        if len(audit.empty_location_batches) > 40:
            print(f"... 另有 {len(audit.empty_location_batches) - 40} 条")

    print(f"\n即时库存入站允许: {audit.inventory_sync_allowed}")
    for note in audit.notes:
        print(f"注: {note}")


async def main() -> None:
    parser = argparse.ArgumentParser(description="租户金蝶强一致（系统接口）")
    parser.add_argument("--tenant-id", type=int, default=int(os.environ.get("TENANT_ID") or 0))
    parser.add_argument("--audit", action="store_true", help="只读审计")
    parser.add_argument("--sync-master-data", action="store_true", help="主数据链 sync-from-source")
    parser.add_argument("--sync-inventory", action="store_true", help="即时库存 sync-from-source（红灯时跳过）")
    parser.add_argument("--incremental", action="store_true", help="增量入站")
    args = parser.parse_args()
    tid = int(args.tenant_id or 0)
    if tid <= 0:
        print("请设置 TENANT_ID 或 --tenant-id", file=sys.stderr)
        sys.exit(2)

    if not (args.audit or args.sync_master_data or args.sync_inventory):
        args.audit = True

    await _init_db()
    try:
        from infra.models.tenant import Tenant
        from apps.kuaizhizao.services.kingdee_consistency_orchestrator import KingdeeConsistencyOrchestrator

        tenant = await Tenant.get_or_none(id=tid)
        tname = str(tenant.name) if tenant else f"tenant={tid}"
        print(f"租户 {tid} {tname}")

        if args.audit:
            audit = await KingdeeConsistencyOrchestrator.audit(tid)
            _print_audit(audit)

        actor = await _resolve_cli_actor(tid)
        if (args.sync_master_data or args.sync_inventory) and actor is None:
            print("无可用用户，无法执行 sync-from-source", file=sys.stderr)
            sys.exit(3)

        if args.sync_master_data:
            out = await KingdeeConsistencyOrchestrator.run_master_data_chain(
                tid,
                actor,
                incremental=bool(args.incremental),
            )
            print("\n=== 主数据链 ===")
            print(json.dumps([s.model_dump() for s in out.steps], ensure_ascii=False, indent=2))

        if args.sync_inventory:
            inv = await KingdeeConsistencyOrchestrator.run_inventory_sync(
                tid,
                actor,
                incremental=bool(args.incremental),
            )
            print("\n=== 即时库存 ===")
            print(json.dumps(inv.model_dump(), ensure_ascii=False, indent=2))
    finally:
        await _close_db()


if __name__ == "__main__":
    asyncio.run(main())
