#!/usr/bin/env python3
"""生产：按 lzhtech 四元组预设写入租户 2–5 仓储外推业务配置（不覆盖 save_api_uuid）。"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List


def _backend() -> Path:
    env = os.environ.get("RIVEREDGE_BACKEND_ROOT", "").strip()
    if env:
        return Path(env)
    return Path("/home/ubuntu/kuaigeyun/riveredge-backend")


def _preset_path() -> Path:
    script = Path(__file__).resolve()
    repo = script.parents[2] if script.parent.name == "scripts" else _backend().parent
    return repo / "fast-deploy/config/presets/lzhtech-cosmic-warehouse-push-quads.json"


async def main(tenant_ids: List[int], dry_run: bool) -> None:
    from dotenv import load_dotenv

    backend = _backend()
    load_dotenv(backend / ".env")
    sys.path.insert(0, str(backend / "src"))

    preset = json.loads(_preset_path().read_text(encoding="utf-8"))
    org_map = {int(k): v for k, v in (preset.get("tenant_org") or {}).items()}
    blocks: Dict[str, Dict[str, Any]] = dict(preset.get("blocks") or {})

    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService

    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    for tid in tenant_ids:
        org = org_map.get(tid)
        if not org:
            print(json.dumps({"tenant_id": tid, "skip": "no org in preset"}))
            continue
        biz = await svc.get_business_config(tid)
        wh = dict((biz.get("parameters") or {}).get("warehouse") or {})
        changed: List[str] = []
        for key, block in blocks.items():
            cur = dict(wh.get(key) or {})
            merged = {**cur}
            for fkey, fval in block.items():
                merged[fkey] = fval
            merged["org_number"] = org
            merged["bizorg_number"] = org
            if cur != merged:
                wh[key] = merged
                changed.append(key)
        print(json.dumps({"tenant_id": tid, "org": org, "changed_keys": changed}, ensure_ascii=False))
        if changed and not dry_run:
            await svc.batch_update_process_parameters(tid, {"warehouse": wh})
    await Tortoise.close_connections()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--tenant-id", type=int, action="append", default=[2, 3, 4, 5])
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args()
    asyncio.run(main(args.tenant_id, args.dry_run))