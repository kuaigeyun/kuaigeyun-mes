#!/usr/bin/env python3
"""One-shot: print enabled + quad for tenants 2-5 warehouse push keys."""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

_BACKEND = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_BACKEND / "src"))
from dotenv import load_dotenv

load_dotenv(_BACKEND / ".env")

KEYS = (
    "kingdee_production_picking_push",
    "kingdee_finished_goods_receipt_push",
    "kingdee_other_outbound_push",
    "kingdee_other_inbound_push",
    "kingdee_purchase_receipt_push",
    "kingdee_sales_delivery_push",
)


async def main() -> None:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService

    await Tortoise.init(config=TORTOISE_ORM)
    for tid in (2, 3, 4, 5):
        wh = dict(
            (await BusinessConfigService().get_business_config(tid))
            .get("parameters", {})
            .get("warehouse")
            or {}
        )
        row = {"tenant_id": tid, "keys": {}}
        for key in KEYS:
            cfg = wh.get(key) or {}
            row["keys"][key] = {
                "enabled": bool(cfg.get("enabled")),
                "billtype": cfg.get("billtype_number") or cfg.get("bill_type_number"),
                "biztype": cfg.get("biztype_number"),
                "invscheme": cfg.get("invscheme_number"),
                "org": cfg.get("org_number"),
                "save_api_uuid": cfg.get("save_api_uuid"),
            }
        print(json.dumps(row, ensure_ascii=False))
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())