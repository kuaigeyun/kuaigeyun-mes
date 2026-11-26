#!/usr/bin/env python3
import asyncio, json, sys
from pathlib import Path
_BACKEND = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_BACKEND / "src"))
from dotenv import load_dotenv
load_dotenv(_BACKEND / ".env")

async def main(tid: int, needle: str):
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from core.models.api import API
    await Tortoise.init(config=TORTOISE_ORM)
    needle = needle.lower()
    for api in await API.filter(tenant_id=tid, deleted_at__isnull=True).all():
        path = str(api.path or "").lower()
        if needle in path or needle in (api.name or "").lower():
            print(json.dumps({"uuid": str(api.uuid), "name": api.name, "path": api.path, "code": api.code}, ensure_ascii=False))
    await Tortoise.close_connections()

asyncio.run(main(int(sys.argv[1]), sys.argv[2]))