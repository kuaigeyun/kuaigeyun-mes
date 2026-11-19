"""Clone 红框采购入库模板为固定资产采购专用（租户 2-5，幂等）。"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import uuid as uuid_lib
from copy import deepcopy
from datetime import datetime, timezone

from dotenv import load_dotenv

BACKEND_ROOT = os.environ.get("RIVEREDGE_BACKEND_ROOT", "/home/ubuntu/kuaigeyun/riveredge-backend")
load_dotenv(os.path.join(BACKEND_ROOT, ".env"))

sys.path.insert(0, os.path.join(BACKEND_ROOT, "src"))

from tortoise import Tortoise

from core.models.print_template import PrintTemplate
from infra.infrastructure.database.database import TORTOISE_ORM

SOURCE_CODE = "PURCHASE_RECEIPT_PRINT_002"
TARGET_CODE = "PURCHASE_RECEIPT_PRINT_003"
TARGET_NAME = "采购入库单（固定资产红框）"


def _merge_config(config: dict | None) -> dict:
    base = deepcopy(config) if isinstance(config, dict) else {}
    base["document_type"] = "purchase_receipt"
    base["purchase_order_type"] = "资产采购"
    base["variant"] = "asset"
    schema = base.get("designer_schema")
    if isinstance(schema, dict):
        schema = dict(schema)
        schema["preset_kind"] = "purchase_receipt_red_voucher_asset"
        base["designer_schema"] = schema
    return base


async def ensure_tenant(tenant_id: int) -> str:
    existing = await PrintTemplate.filter(
        tenant_id=tenant_id,
        code=TARGET_CODE,
        deleted_at__isnull=True,
    ).first()
    if existing:
        return "exists"

    source = await PrintTemplate.filter(
        tenant_id=tenant_id,
        code=SOURCE_CODE,
        deleted_at__isnull=True,
    ).first()
    if not source:
        return "no_source"

    content = str(source.content or "")
    if "外购入库单" not in content and "<h1" in content:
        # 与样张一致：标题外购入库单（源模板可能为采购入库单）
        content = content.replace("采购入库单", "外购入库单", 1)

    await PrintTemplate.create(
        tenant_id=tenant_id,
        uuid=str(uuid_lib.uuid4()),
        name=TARGET_NAME,
        code=TARGET_CODE,
        type=source.type,
        description="资产采购入库专用红框凭证；表头公司名称随租户站点设置。",
        content=content,
        config=_merge_config(source.config if isinstance(source.config, dict) else {}),
        is_active=True,
        is_default=False,
    )
    return "created"


async def main() -> None:
    tenant_ids = tuple(int(x) for x in (sys.argv[1:] or ["2", "3", "4", "5"]))
    await Tortoise.init(config=TORTOISE_ORM)
    for tid in tenant_ids:
        status = await ensure_tenant(tid)
        print(f"tenant {tid}: {status}")
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())