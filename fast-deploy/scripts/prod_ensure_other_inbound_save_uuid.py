#!/usr/bin/env python3
"""为已启用其他入库外推但缺 save_api_uuid 的租户写入 Save 接口 UUID（按 save_path 匹配）。"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

_BACKEND = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_BACKEND / "src"))
from dotenv import load_dotenv

load_dotenv(_BACKEND / ".env")

CFG_KEY = "kingdee_other_inbound_push"


def _norm_path(p: str) -> str:
    return str(p or "").strip().lower().replace("\\", "/").split("?", 1)[0].rstrip("/")


async def main(tenant_ids: list[int], dry_run: bool, force: bool) -> None:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService
    from core.models.api import API

    await Tortoise.init(config=TORTOISE_ORM)
    svc = BusinessConfigService()
    for tid in tenant_ids:
        biz = await svc.get_business_config(tid)
        wh = dict((biz.get("parameters") or {}).get("warehouse") or {})
        cfg = dict(wh.get(CFG_KEY) or {})
        if not cfg.get("enabled"):
            print(json.dumps({"tenant_id": tid, "skip": "disabled"}))
            continue
        have = str(cfg.get("save_api_uuid") or "").strip()
        if have and not force:
            print(json.dumps({"tenant_id": tid, "skip": "already_has_uuid"}))
            continue
        want = _norm_path(str(cfg.get("save_path") or "kapi/v2/im/im_otherinbill/batchAdd"))
        apis = await API.filter(tenant_id=tid, deleted_at__isnull=True, is_active=True).all()
        candidates = [
            api
            for api in apis
            if _norm_path(str(api.path or "")) == want
            and "batchadd" in _norm_path(str(api.path or "")).replace("_", "")
        ]

        def _is_finished_goods_inbound_api(api: API) -> bool:
            code = str(api.code or "").lower()
            name = str(api.name or "")
            if "finished_goods" in code or "finished_good" in code:
                return True
            if "成品入库" in name:
                return True
            return False

        picked = None
        for api in candidates:
            if _is_finished_goods_inbound_api(api):
                continue
            picked = api
            break
        if picked is None and len(candidates) == 1:
            picked = candidates[0]
        if picked is None:
            print(json.dumps({"tenant_id": tid, "error": "no_save_api_for_path", "want": want}))
            continue
        cfg["save_api_uuid"] = str(picked.uuid)
        wh[CFG_KEY] = cfg
        print(
            json.dumps(
                {
                    "tenant_id": tid,
                    "save_api_uuid": str(picked.uuid),
                    "api_name": picked.name,
                    "path": picked.path,
                },
                ensure_ascii=False,
            )
        )
        if not dry_run:
            await svc.batch_update_process_parameters(tid, {"warehouse": wh})
    await Tortoise.close_connections()
    if dry_run:
        print("dry-run；加 --apply 写库")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--tenant-id", type=int, action="append", default=[4])
    p.add_argument("--apply", action="store_true")
    p.add_argument("--force", action="store_true", help="覆盖已有 save_api_uuid")
    args = p.parse_args()
    asyncio.run(main(args.tenant_id, dry_run=not args.apply, force=args.force))