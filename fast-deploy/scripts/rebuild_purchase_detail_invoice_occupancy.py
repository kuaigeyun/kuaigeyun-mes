#!/usr/bin/env python3
"""按采购明细发票行 quantity 重建入库收票占用（修已开数量未回显）。"""
from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

_backend = Path(__file__).resolve().parents[2] / "riveredge-backend"
sys.path.insert(0, str(_backend / "src"))


async def main() -> None:
    parser = argparse.ArgumentParser(description="重建明细采购发票入库收票占用")
    parser.add_argument("--tenant-id", type=int, required=True)
    parser.add_argument("--invoice-id", type=int, help="采购发票 ID")
    parser.add_argument("--invoice-code", type=str, help="采购发票单号 PI…")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    from tortoise import Tortoise

    from infra.infrastructure.database.database import TORTOISE_ORM
    from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
    from apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy import (
        rebuild_detail_purchase_invoice_occupancy,
    )

    await Tortoise.init(config=TORTOISE_ORM)
    try:
        tid = int(args.tenant_id)
        inv_id = int(args.invoice_id or 0)
        if inv_id <= 0:
            code = str(args.invoice_code or "").strip()
            if not code:
                raise SystemExit("须指定 --invoice-id 或 --invoice-code")
            row = await PurchaseInvoice.get_or_none(
                tenant_id=tid, invoice_code=code, deleted_at__isnull=True
            )
            if not row:
                raise SystemExit(f"发票不存在: {code}")
            inv_id = int(row.id)
        if args.dry_run:
            print(f"[dry-run] would rebuild occupancy for purchase invoice id={inv_id}")
            return
        await rebuild_detail_purchase_invoice_occupancy(
            tid,
            inv_id,
            skip_pull_relation=True,
        )
        print(f"已重建明细发票 {inv_id} 的入库收票占用")
    finally:
        await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())