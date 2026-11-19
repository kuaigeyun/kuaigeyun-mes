"""撤回租户 2-5 的 PURCHASE_RECEIPT_PRINT_003（软删除）。"""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import datetime, timezone

from dotenv import load_dotenv

BACKEND_ROOT = os.environ.get("RIVEREDGE_BACKEND_ROOT", "/home/ubuntu/kuaigeyun/riveredge-backend")
load_dotenv(os.path.join(BACKEND_ROOT, ".env"))
sys.path.insert(0, os.path.join(BACKEND_ROOT, "src"))

from tortoise import Tortoise
from core.models.print_template import PrintTemplate
from infra.infrastructure.database.database import TORTOISE_ORM

TARGET_CODE = "PURCHASE_RECEIPT_PRINT_003"


async def main() -> None:
    tenant_ids = tuple(int(x) for x in (sys.argv[1:] or ["2", "3", "4", "5"]))
    now = datetime.now(timezone.utc)
    await Tortoise.init(config=TORTOISE_ORM)
    for tid in tenant_ids:
        tpl = await PrintTemplate.filter(
            tenant_id=tid,
            code=TARGET_CODE,
            deleted_at__isnull=True,
        ).first()
        if not tpl:
            print(f"tenant {tid}: not_found")
            continue
        tpl.deleted_at = now
        tpl.is_active = False
        await tpl.save(update_fields=["deleted_at", "is_active", "updated_at"])
        print(f"tenant {tid}: deleted id={tpl.id}")
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())