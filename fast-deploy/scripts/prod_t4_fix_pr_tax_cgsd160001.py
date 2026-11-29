#!/usr/bin/env python3
"""租户4 CGSD202611160001：普票 0% 纠正本地价税并重推金蝶 CGRK-261116-000015。"""
from __future__ import annotations

import asyncio
import json
import sys
from decimal import Decimal
from pathlib import Path
from typing import Any, Dict

_backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_backend / "src"))
from dotenv import load_dotenv

load_dotenv(_backend / ".env")

TID = 4
CODE = "CGSD202611160001"
RID = 184
TARGET_NET = Decimal("180")
EPS = Decimal("0.05")
DRY = "--dry-run" in sys.argv


def _kd_incl(kd: Dict[str, Any]) -> Decimal:
    total = Decimal("0")
    for e in kd.get("billentry") or []:
        if isinstance(e, dict):
            total += Decimal(str(e.get("amountandtax") or e.get("allamount") or 0))
    return total


async def fix_local(receipt_id: int, apply: bool) -> Dict[str, Any]:
    from infra.domain.tenant_context import set_current_tenant_id
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
    from apps.kuaizhizao.finance.services.purchase_settlement import (
        sync_purchase_receipt_header_amounts,
    )

    set_current_tenant_id(TID)
    pr = await PurchaseReceipt.get(tenant_id=TID, id=receipt_id)
    items = await PurchaseReceiptItem.filter(
        tenant_id=TID, receipt_id=receipt_id, deleted_at__isnull=True
    ).order_by("id")
    before = {
        "tax_rate": str(pr.tax_rate),
        "total_amount": str(pr.total_amount),
        "tax_amount": str(pr.tax_amount),
        "net_amount": str(pr.net_amount),
        "lines": [
            {
                "tax_rate": str(i.tax_rate),
                "excl": str(i.total_amount),
                "tax": str(i.tax_amount),
                "net": str(i.net_amount),
            }
            for i in items
        ],
    }
    if not apply:
        return {"before": before, "applied": False}

    await PurchaseReceipt.filter(tenant_id=TID, id=receipt_id).update(tax_rate=Decimal("0"))
    await PurchaseReceiptItem.filter(
        tenant_id=TID, receipt_id=receipt_id, deleted_at__isnull=True
    ).update(tax_rate=Decimal("0"))
    excl, tax_amt, net_amt, _ = await sync_purchase_receipt_header_amounts(
        TID, receipt_id, persist=True
    )
    await pr.refresh_from_db()
    items = await PurchaseReceiptItem.filter(
        tenant_id=TID, receipt_id=receipt_id, deleted_at__isnull=True
    ).order_by("id")
    after = {
        "tax_rate": str(pr.tax_rate),
        "total_amount": str(excl),
        "tax_amount": str(tax_amt),
        "net_amount": str(net_amt),
        "lines": [
            {
                "tax_rate": str(i.tax_rate),
                "excl": str(i.total_amount),
                "tax": str(i.tax_amount),
                "net": str(i.net_amount),
            }
            for i in items
        ],
    }
    ok = quantize_ok(net_amt, TARGET_NET) and quantize_ok(tax_amt, Decimal("0"))
    return {"before": before, "after": after, "applied": True, "local_ok": ok}


def quantize_ok(a: Decimal, b: Decimal) -> bool:
    return abs(a - b) <= EPS


async def sync_kingdee(receipt_id: int) -> Dict[str, Any]:
    from tortoise import Tortoise
    from infra.domain.tenant_context import set_current_tenant_id
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.models.user import User
    from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
    from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
    from apps.kuaizhizao.models.document_relation import DocumentRelation
    from apps.kuaiconnect.services.document_push.kingdee_purchase_receipt_push_service import (
        KingdeePurchaseReceiptPushService,
        SOURCE_TYPE,
        TARGET_TYPE,
        DEFAULT_FORM_ID,
    )
    from apps.kuaiconnect.services.document_push.kingdee_purchase_receipt_revoke_service import (
        _load_binding_context,
        _operate_chain,
    )
    from apps.kuaiconnect.services.document_push.kingdee_im_batch_update_service import (
        kingdee_purchase_receipt_batch_update_linked_bill,
    )
    from core.services.integration.document_push_pipeline import DocumentPushPipeline
    from core.services.integration.kingdee_cosmic_push_adapter import (
        kingdee_im_revoke_slots_for_billstatus,
        normalize_kingdee_im_billstatus,
        query_kingdee_cosmic_bill_by_billno,
    )

    set_current_tenant_id(TID)
    pr = await PurchaseReceipt.get(tenant_id=TID, id=receipt_id)
    items = await PurchaseReceiptItem.filter(
        tenant_id=TID, receipt_id=receipt_id, deleted_at__isnull=True
    ).order_by("id")
    rel = await DocumentRelation.filter(
        tenant_id=TID,
        source_type=SOURCE_TYPE,
        source_id=receipt_id,
        target_type=TARGET_TYPE,
    ).first()
    if not rel:
        return {"error": "no_relation"}

    bill_no = str(rel.target_code or "").strip()
    bill_id = int(rel.target_id or 0)
    ksvc = KingdeePurchaseReceiptPushService()
    config = await ksvc.get_push_config(TID)
    form_id = str(config.get("form_id") or DEFAULT_FORM_ID)
    pipeline = DocumentPushPipeline()
    conn = await pipeline._resolve_connection(TID, connector_type="kingdee_cosmic", config=config)

    loc_net = Decimal(str(pr.net_amount or 0))
    kd_before = await query_kingdee_cosmic_bill_by_billno(
        conn, form_id=form_id, bill_no=bill_no, timeout=45
    )
    kd_in_before = _kd_incl(kd_before or {})
    out: Dict[str, Any] = {
        "before": {
            "local_net": str(loc_net),
            "kd_incl": str(kd_in_before),
            "billstatus": normalize_kingdee_im_billstatus((kd_before or {}).get("billstatus")),
        }
    }

    user = await User.filter(tenant_id=TID, is_active=True, deleted_at__isnull=True).order_by(
        "id"
    ).first()
    if not user:
        raise RuntimeError("no_actor")
    uid = int(user.id)

    _, action_apis, merged_cfg = await _load_binding_context(TID, receipt_id=int(pr.id))
    merged_cfg = {**config, **merged_cfg}
    st = normalize_kingdee_im_billstatus((kd_before or {}).get("billstatus"))
    slots = [
        s
        for s in kingdee_im_revoke_slots_for_billstatus(st, include_delete=False)
        if s in ("withdraw", "unsubmit")
    ]
    out["revoke_slots"] = slots
    if slots:
        await _operate_chain(
            tenant_id=TID,
            config=merged_cfg,
            action_apis=action_apis,
            form_id=form_id,
            bill_id=bill_id,
            bill_no=bill_no,
            slots=slots,
            source_id=int(pr.id),
        )

    async def _prepare(merged: dict):
        return await ksvc._prepare_kingdee_push_model(
            tenant_id=TID,
            receipt=pr,
            items=list(items),
            acting_user_id=uid,
            config=merged,
            dry_run=False,
        )

    out["batch_update"] = await kingdee_purchase_receipt_batch_update_linked_bill(
        tenant_id=TID,
        receipt_id=int(pr.id),
        source_type=SOURCE_TYPE,
        relation=rel,
        base_config=config,
        prepare_model=_prepare,
        dry_run=False,
    )

    out["submit_audit"] = await pipeline.cosmic_im_submit_audit_only(
        tenant_id=TID,
        connector_type="kingdee_cosmic",
        config=merged_cfg,
        form_id=form_id,
        bill_id=bill_id,
        bill_no=bill_no,
        source_type=SOURCE_TYPE,
        source_id=int(pr.id),
        target_profile=TARGET_TYPE,
    )

    kd_after = await query_kingdee_cosmic_bill_by_billno(
        conn, form_id=form_id, bill_no=bill_no, timeout=45
    )
    kd_in_after = _kd_incl(kd_after or {})
    out["after"] = {
        "local_net": str(loc_net),
        "kd_incl": str(kd_in_after),
        "delta": str(loc_net - kd_in_after),
        "billstatus": normalize_kingdee_im_billstatus((kd_after or {}).get("billstatus")),
    }
    out["ok"] = (
        abs(loc_net - kd_in_after) <= EPS
        and out["after"]["billstatus"] == "C"
    )
    return out


async def main() -> None:
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM

    report: Dict[str, Any] = {"tenant": TID, "code": CODE, "dry_run": DRY}
    await Tortoise.init(config=TORTOISE_ORM)
    report["local"] = await fix_local(RID, apply=not DRY)
    kingdee_only = "--kingdee-only" in sys.argv
    if kingdee_only and not DRY:
        report["local"] = {"skipped": "kingdee_only"}
        report["kingdee"] = await sync_kingdee(RID)
    elif not DRY and report["local"].get("local_ok"):
        report["kingdee"] = await sync_kingdee(RID)
    elif DRY:
        report["action"] = "would_fix_local_then_kingdee"
    await Tortoise.close_connections()
    print(json.dumps(report, ensure_ascii=False, indent=2, default=str))
    if not DRY and not report.get("kingdee", {}).get("ok", False):
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())