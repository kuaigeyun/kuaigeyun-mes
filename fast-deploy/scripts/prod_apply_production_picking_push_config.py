#!/usr/bin/env python3
"""写入 tenants 生产领料 kingdee_production_picking_push（读 fast-deploy 预设）。"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path


def _resolve_backend_root() -> Path:
    env_root = os.environ.get("RIVEREDGE_BACKEND_ROOT", "").strip()
    if env_root:
        return Path(env_root).resolve()
    script = Path(__file__).resolve()
    for parent in script.parents:
        candidate = parent / "riveredge-backend"
        if (candidate / "src").is_dir() and (candidate / "pyproject.toml").is_file():
            return candidate
    return Path("/home/ubuntu/kuaigeyun/riveredge-backend")


_backend = _resolve_backend_root()
sys.path.insert(0, str(_backend / "src"))
from dotenv import load_dotenv

load_dotenv(_backend / ".env")


def _default_preset_path(tenant: int) -> Path:
    script = Path(__file__).resolve()
    repo = script.parents[2] if script.parent.name == "scripts" else _backend.parent
    named = repo / f"fast-deploy/config/presets/lzhtech-tenant{tenant}-kingdee-production-picking-push.json"
    if named.is_file():
        return named
    return repo / "fast-deploy/config/presets/lzhtech-tenant4-kingdee-production-picking-push.json"


def _load_preset(tenant: int) -> dict:
    path = Path(os.environ.get("KINGDEE_PP_PUSH_PRESET_PATH", "").strip() or _default_preset_path(tenant))
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    block = data.get("kingdee_production_picking_push")
    if not isinstance(block, dict):
        raise SystemExit(f"invalid preset: {path}")
    return {"tenant_id": data.get("tenant_id"), "fields": block, "path": str(path)}


_preset = _load_preset(int(os.environ.get("TENANT_ID", "4")))
TENANT = int(os.environ.get("TENANT_ID", str(_preset.get("tenant_id") or "4")))
_fields = dict(_preset.get("fields") or {})


async def main() -> None:
    bill = os.environ.get("BILLTYPE_NUMBER", str(_fields.get("billtype_number") or "")).strip()
    biz = os.environ.get("BIZTYPE_NUMBER", str(_fields.get("biztype_number") or "")).strip()
    inv = os.environ.get(
        "INVSCHEME_NUMBER",
        str(_fields.get("invscheme_number") or _fields.get("biztype_number") or ""),
    ).strip()
    line = os.environ.get("LINETYPE_NUMBER", str(_fields.get("linetype_number") or "010")).strip()
    org = os.environ.get("ORG_NUMBER", str(_fields.get("org_number") or "")).strip()
    if not bill or not biz or not inv or not line:
        raise SystemExit("preset missing billtype/biztype/invscheme/linetype")
    if _preset.get("path"):
        print(json.dumps({"using_preset": _preset["path"], "tenant_id": TENANT}, ensure_ascii=False))
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.models.tenant import Tenant
    from infra.services.business_config_service import BusinessConfigService

    await Tortoise.init(config=TORTOISE_ORM)
    if not await Tenant.get_or_none(id=TENANT):
        await Tortoise.close_connections()
        raise SystemExit(f"tenant {TENANT} not found")
    svc = BusinessConfigService()
    current = await svc.get_business_config(TENANT)
    wh = dict((current.get("parameters") or {}).get("warehouse") or {})
    pp = dict(wh.get("kingdee_production_picking_push") or {})
    merge_keys = (
        "billtype_number",
        "biztype_number",
        "invscheme_number",
        "linetype_number",
        "outinvstatus_number",
        "outinvtype_number",
        "save_path",
        "body_wrap",
        "operate_body_wrap",
    )
    for k in merge_keys:
        v = _fields.get(k)
        if v is not None and str(v).strip() != "":
            pp[k] = v
    pp["enabled"] = True
    pp["billtype_number"] = bill
    pp["biztype_number"] = biz
    pp["invscheme_number"] = inv
    pp["linetype_number"] = line
    if org:
        pp["org_number"] = org
        pp["bizorg_number"] = org
    wh["kingdee_production_picking_push"] = pp
    await svc.batch_update_process_parameters(TENANT, {"warehouse": wh})
    print(json.dumps({"tenant_id": TENANT, "kingdee_production_picking_push": pp}, ensure_ascii=False, indent=2))
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())