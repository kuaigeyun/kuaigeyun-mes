#!/usr/bin/env python3
import asyncio
import sys
from pathlib import Path
from dotenv import load_dotenv

TID = int(sys.argv[1]) if len(sys.argv) > 1 else 2
PICKING_ID = int(sys.argv[2]) if len(sys.argv) > 2 else 19
CODE = sys.argv[3] if len(sys.argv) > 3 else "LL202611130001"


async def main() -> None:
    backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from core.models.sync_run_log import SyncRunLog

    await Tortoise.init(config=TORTOISE_ORM)
    rows = await SyncRunLog.filter(tenant_id=TID, entity_type="document_push").order_by("-id").limit(2000)
    hits = []
    for r in rows:
        s = r.error_summary or ""
        if (
            "production_picking" in s
            or f"production_picking/{PICKING_ID}" in s
            or CODE in s
        ):
            hits.append((r.id, r.status, r.target_profile, s, r.started_at))
    print("hits", len(hits))
    for h in hits[:30]:
        print(h)
    pid_hits = [h for h in hits if f"production_picking/{PICKING_ID}" in h[3]]
    print("--- picking_id only ---")
    for h in pid_hits:
        print(h)
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())