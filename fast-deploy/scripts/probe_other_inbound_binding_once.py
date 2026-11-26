#!/usr/bin/env python3
"""Dump other_inbound push binding + warehouse config for given tenants."""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

_BACKEND = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_BACKEND / "src"))
from dotenv import load_dotenv

load_dotenv(_BACKEND / ".env")


async def main(tenant_ids: list[int]) -> None:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from apps.kuaizhizao.models.other_inbound_sync_binding import OtherInboundSyncBinding
    from infra.services.business_config_service import BusinessConfigService
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import (
        push_targets_from_row,
    )

    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    for tid in tenant_ids:
        row = await OtherInboundSyncBinding.filter(tenant_id=tid).first()
        wh = (await svc.get_business_config(tid))["parameters"]["warehouse"]
        cfg = wh.get("kingdee_other_inbound_push") or {}
        print(
            json.dumps(
                {
                    "tenant_id": tid,
                    "binding_id": row.id if row else None,
                    "trigger_actions": getattr(row, "trigger_actions", None) if row else None,
                    "push_targets": push_targets_from_row(row) if row else [],
                    "warehouse_cfg": {
                        "enabled": cfg.get("enabled"),
                        "save_api_uuid": cfg.get("save_api_uuid"),
                        "save_path": cfg.get("save_path"),
                    },
                },
                ensure_ascii=False,
            )
        )
    await Tortoise.close_connections()


if __name__ == "__main__":
    ids = [int(x) for x in sys.argv[1:]] if len(sys.argv) > 1 else [2, 4]
    asyncio.run(main(ids))