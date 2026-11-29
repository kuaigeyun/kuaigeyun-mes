#!/usr/bin/env python3
"""tenant4 生产领料：启用 add3（含 bizuser_number）+ 绑定 save_api_uuid。"""
from __future__ import annotations

import asyncio
import copy
import json
import sys
from pathlib import Path
from uuid import UUID

_backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_backend / "src"))
from dotenv import load_dotenv

load_dotenv(_backend / ".env")

TENANT = 4


async def main() -> None:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService
    from core.models.api import API
    from apps.kuaizhizao.models.production_picking_sync_binding import ProductionPickingSyncBinding
    from core.services.integration.kingdee_cosmic_api_presets import (
        build_im_otheroutbill_production_picking_add3_preset,
    )
    from apps.kuaiconnect.services.inbound_sync.sync_binding_sources import push_targets_from_row

    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    biz = await svc.get_business_config(TENANT)
    wh = dict((biz.get("parameters") or {}).get("warehouse") or {})
    pp = dict(wh.get("kingdee_production_picking_push") or {})

    pp.update(
        {
            "enabled": True,
            "billtype_number": "im_otheroutbill_BT",
            "biztype_number": "355",
            "invscheme_number": "355",
            "linetype_number": "010",
            "outinvstatus_number": "110",
            "outinvtype_number": "110",
            "org_number": "BU-00005",
            "bizorg_number": "BU-00005",
            "save_path": "kapi/v2/fd81/im/im_otheroutbill/add3",
            "body_wrap": "data",
            "operate_body_wrap": "data",
            "submit_after_save": True,
            "audit_after_save": True,
            "fail_on_error": False,
        }
    )

    code = f"add3_im_otheroutbill_production_picking_{TENANT}"
    api = await API.filter(tenant_id=TENANT, code=code, deleted_at__isnull=True).first()
    if not api:
        preset = build_im_otheroutbill_production_picking_add3_preset()
        body = copy.deepcopy(preset["request_body"])
        data = body.get("data")
        if isinstance(data, dict):
            data = dict(data)
            data["billtype_number"] = pp["billtype_number"]
            data["biztype_number"] = pp["biztype_number"]
            data["invscheme_number"] = pp["invscheme_number"]
            data["org_number"] = pp["org_number"]
            data["bizorg_number"] = pp["bizorg_number"]
            if isinstance(data.get("billentry"), list) and data["billentry"]:
                data["billentry"][0]["linetype_number"] = pp["linetype_number"]
            body["data"] = data
        std = await API.filter(
            tenant_id=TENANT,
            deleted_at__isnull=True,
            path__icontains="im_otheroutbill",
        ).first()
        api = await API.create(
            tenant_id=TENANT,
            code=code,
            name=preset["name"],
            path=preset["path"],
            method="POST",
            description=preset["description"],
            related_document_code="production_picking",
            request_body=body,
            request_headers=getattr(std, "request_headers", None) if std else None,
            integration_config_id=getattr(std, "integration_config_id", None) if std else None,
            is_active=True,
        )
    pp["save_api_uuid"] = str(api.uuid)
    wh["kingdee_production_picking_push"] = pp
    await svc.batch_update_process_parameters(TENANT, {"warehouse": wh})

    binding = await ProductionPickingSyncBinding.filter(tenant_id=TENANT).first()
    log: dict = {"tenant_id": TENANT, "save_api_uuid": str(api.uuid), "binding": None}
    if binding:
        targets = push_targets_from_row(binding)
        if not targets:
            targets = [{"user_saved": True, "push_enabled": True}]
        t0 = dict(targets[0]) if targets else {}
        t0["user_saved"] = True
        t0["push_enabled"] = True
        t0["save_api_uuid"] = str(api.uuid)
        if not t0.get("connection_code"):
            t0["connection_code"] = str(pp.get("connection_code") or "lzhtech")
        targets[0] = t0
        binding.push_targets = targets
        await binding.save(update_fields=["push_targets", "updated_at"])
        log["binding"] = "updated"
    print(json.dumps(log, ensure_ascii=False, indent=2))
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())