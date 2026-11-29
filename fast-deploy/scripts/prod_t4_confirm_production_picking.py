#!/usr/bin/env python3
import asyncio, json, os, sys
from pathlib import Path
_backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_backend / "src"))
from dotenv import load_dotenv
load_dotenv(_backend / ".env")
TENANT = int(os.environ.get("TENANT_ID", "4"))
PID = int(os.environ.get("PICKING_ID", "81"))

async def main():
    from tortoise import Tortoise
    from infra.domain.tenant_context import set_current_tenant_id
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.models.user import User
    from apps.kuaizhizao.services.warehouse_service import ProductionPickingService
    await Tortoise.init(config=TORTOISE_ORM)
    set_current_tenant_id(TENANT)
    actor = await User.filter(tenant_id=TENANT, is_active=True).order_by("id").first()
    try:
        resp = await ProductionPickingService().confirm_picking(TENANT, PID, int(actor.id), None)
        print(json.dumps({"ok": True, "status": resp.status, "code": resp.picking_code}, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        raise
    finally:
        await Tortoise.close_connections()

asyncio.run(main())