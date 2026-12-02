#!/usr/bin/env python3
import asyncio
import sys
from pathlib import Path
from dotenv import load_dotenv

TID = int(sys.argv[1]) if len(sys.argv) > 1 else 2
NEEDLE = sys.argv[2] if len(sys.argv) > 2 else "production_picking/19"


async def main() -> None:
    backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from core.models.sync_run_log import SyncRunLog

    await Tortoise.init(config=TORTOISE_ORM)
    rows = await SyncRunLog.filter(tenant_id=TID, entity_type="document_push").order_by("-id")
    cnt = 0
    for r in rows:
        s = r.error_summary or ""
        if NEEDLE in s or (len(sys.argv) > 3 and sys.argv[3] in s):
            print(r.id, r.status, r.started_at, s)
            cnt += 1
    print("total", cnt)
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())