#!/usr/bin/env python3
"""连枝横（tenant 2）：写入资产采购入库外推四元组（金蝶账套真源编码）。

必填环境变量：
  BIZTYPE_NUMBER      业务类型（连枝横实测 111，勿与 invscheme 混为同一值）
  INVSCHEME_NUMBER    库存事务（连枝横实测 115；未设时默认取 BIZ，易错勿依赖）
  BILLTYPE_NUMBER     默认 im_PurInBill_Asset_BT_S
  LINETYPE_NUMBER     默认 040
可选：TENANT_ID=2、INVSTATUS_NUMBER/INVTYPE_NUMBER=110

本地示例（仓库根）：
  cd riveredge-backend && PYTHONPATH=src uv run python ../fast-deploy/scripts/prod_t2_apply_asset_purin_push_config.py \\
    （先 export BIZTYPE_NUMBER=111 INVSCHEME_NUMBER=115）
"""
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

def _default_preset_path() -> Path:
    script = Path(__file__).resolve()
    if script.parent.name == "scripts" and script.parent.parent.name == "fast-deploy":
        repo = script.parents[2]
    else:
        repo = _backend.parent
    return (
        repo / "fast-deploy/config/presets/lzhtech-tenant2-kingdee-purchase-receipt-push-asset.json"
    )


def _load_preset() -> dict:
    preset_arg = os.environ.get("KINGDEE_ASSET_PURIN_PRESET", "").strip()
    preset_path = os.environ.get("KINGDEE_ASSET_PURIN_PRESET_PATH", "").strip()
    path: Path | None = None
    if preset_path:
        path = Path(preset_path).resolve()
    elif preset_arg in ("lzhtech", "lzhtech-tenant2", "1"):
        path = _default_preset_path()
    elif preset_arg:
        path = Path(preset_arg).resolve()
    if not path or not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    block = data.get("kingdee_purchase_receipt_push_asset")
    if not isinstance(block, dict):
        raise SystemExit(f"invalid preset (missing kingdee_purchase_receipt_push_asset): {path}")
    return {"tenant_id": data.get("tenant_id"), "fields": block, "path": str(path)}


_preset = _load_preset()
TENANT = int(os.environ.get("TENANT_ID", str(_preset.get("tenant_id") or "2")))
_fields = dict(_preset.get("fields") or {})
BIZ = os.environ.get("BIZTYPE_NUMBER", str(_fields.get("biztype_number") or "")).strip()
_inv_raw = os.environ.get("INVSCHEME_NUMBER", str(_fields.get("invscheme_number") or "")).strip()
INV = _inv_raw if _inv_raw else BIZ
BILL = os.environ.get(
    "BILLTYPE_NUMBER", str(_fields.get("billtype_number") or "im_PurInBill_Asset_BT_S")
).strip()
LINE = os.environ.get("LINETYPE_NUMBER", str(_fields.get("linetype_number") or "040")).strip()
INVSTATUS = os.environ.get(
    "INVSTATUS_NUMBER", str(_fields.get("invstatus_number") or "110")
).strip()
INVTYPE = os.environ.get("INVTYPE_NUMBER", str(_fields.get("invtype_number") or "110")).strip()


async def main() -> None:
    if not BIZ:
        print(
            "BIZTYPE_NUMBER required (or KINGDEE_ASSET_PURIN_PRESET=lzhtech)",
            file=sys.stderr,
        )
        sys.exit(1)
    if _preset.get("path"):
        print(json.dumps({"using_preset": _preset["path"], "tenant_id": TENANT}, ensure_ascii=False))
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService

    await Tortoise.init(config=TORTOISE_ORM)
    from infra.models.tenant import Tenant

    tenant_row = await Tenant.get_or_none(id=TENANT)
    if not tenant_row:
        names = await Tenant.all().order_by("id").values("id", "name")
        print(
            json.dumps(
                {
                    "error": "tenant_not_found",
                    "tenant_id": TENANT,
                    "hint": "恢复生产库或设置 TENANT_ID 为本地已有组织；连枝横生产为 tenant_id=2",
                    "sample_tenants": names[:12],
                },
                ensure_ascii=False,
                indent=2,
            ),
            file=sys.stderr,
        )
        await Tortoise.close_connections()
        sys.exit(1)
    svc = BusinessConfigService()
    current = await svc.get_business_config(TENANT)
    wh = dict((current.get("parameters") or {}).get("warehouse") or {})
    asset = dict(wh.get("kingdee_purchase_receipt_push_asset") or {})
    asset.update(
        {
            "enabled": True,
            "linetype_number": LINE,
            "billtype_number": BILL,
            "biztype_number": BIZ,
            "invscheme_number": INV,
            "invstatus_number": INVSTATUS,
            "invtype_number": INVTYPE,
        }
    )
    wh["kingdee_purchase_receipt_push_asset"] = asset
    await svc.batch_update_process_parameters(TENANT, {"warehouse": wh})
    print(
        json.dumps(
            {"tenant_id": TENANT, "kingdee_purchase_receipt_push_asset": asset},
            ensure_ascii=False,
            indent=2,
        )
    )
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())