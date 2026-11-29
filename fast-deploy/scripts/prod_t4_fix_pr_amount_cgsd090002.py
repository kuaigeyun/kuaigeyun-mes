#!/usr/bin/env python3
"""租户4 CGSD202611090002：金蝶采购入库反审 → batchUpdate（以本地价税为准）→ 再审核。"""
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
CODE = "CGSD202611090002"
EPS = Decimal("0.05")
DRY = "--dry-run" in sys.argv


def _kd_incl(kd: Dict[str, Any]) -> Decimal:
    total = Decimal("0")
    for e in kd.get("billentry") or []:
        if isinstance(e, dict):
            total += Decimal(str(e.get("amountandtax") or e.get("allamount") or 0))
    return total


def _local_incl(pr, items) -> Decimal:
    parts = [Decimal(str(getattr(i, "net_amount", None) or 0)) for i in items]
    s = sum(parts, Decimal("0"))
    if s > 0:
        return s
    if getattr(pr, "net_amount", None) is not None:
        return Decimal(str(pr.net_amount))
    return sum((Decimal(str(i.total_amount or 0)) for i in items), Decimal("0"))


async def main() -> None:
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

    await Tortoise.init(config=TORTOISE_ORM)
    set_current_tenant_id(TID)
    report: Dict[str, Any] = {"tenant": TID, "code": CODE, "dry_run": DRY}

    pr = await PurchaseReceipt.filter(
        tenant_id=TID, receipt_code=CODE, deleted_at__isnull=True
    ).first()
    if not pr:
        report["error"] = "local_not_found"
        print(json.dumps(report, ensure_ascii=False, indent=2))
        await Tortoise.close_connections()
        sys.exit(2)

    items = await PurchaseReceiptItem.filter(
        tenant_id=TID, receipt_id=pr.id, deleted_at__isnull=True
    ).order_by("id")
    rel = await DocumentRelation.filter(
        tenant_id=TID,
        source_type=SOURCE_TYPE,
        source_id=pr.id,
        target_type=TARGET_TYPE,
    ).first()
    if not rel:
        report["error"] = "no_relation"
        print(json.dumps(report, ensure_ascii=False, indent=2))
        await Tortoise.close_connections()
        sys.exit(2)

    bill_no = str(rel.target_code or "").strip()
    bill_id = int(rel.target_id or 0)
    ksvc = KingdeePurchaseReceiptPushService()
    config = await ksvc.get_push_config(TID)
    form_id = str(config.get("form_id") or DEFAULT_FORM_ID)
    pipeline = DocumentPushPipeline()
    conn = await pipeline._resolve_connection(TID, connector_type="kingdee_cosmic", config=config)

    loc_in = _local_incl(pr, items)
    kd_before = await query_kingdee_cosmic_bill_by_billno(
        conn, form_id=form_id, bill_no=bill_no, timeout=45
    )
    kd_in_before = _kd_incl(kd_before or {})
    report["before"] = {
        "local_incl": str(loc_in),
        "kd_incl": str(kd_in_before),
        "delta": str(loc_in - kd_in_before),
        "billstatus": normalize_kingdee_im_billstatus((kd_before or {}).get("billstatus")),
    }

    if abs(loc_in - kd_in_before) <= EPS:
        report["skipped"] = "already_aligned"
        report["ok"] = True
        print(json.dumps(report, ensure_ascii=False, indent=2))
        await Tortoise.close_connections()
        return

    if DRY:
        st = normalize_kingdee_im_billstatus((kd_before or {}).get("billstatus"))
        report["revoke_slots"] = kingdee_im_revoke_slots_for_billstatus(st, include_delete=False)
        report["ok"] = True
        report["action"] = "would_unaudit_batch_update_audit"
        print(json.dumps(report, ensure_ascii=False, indent=2))
        await Tortoise.close_connections()
        return

    user = await User.filter(tenant_id=TID, is_active=True, deleted_at__isnull=True).order_by(
        "id"
    ).first()
    if not user:
        raise RuntimeError("no actor")
    uid = int(user.id)

    _, action_apis, merged_cfg = await _load_binding_context(TID, receipt_id=int(pr.id))
    merged_cfg = {**config, **merged_cfg}
    st = normalize_kingdee_im_billstatus((kd_before or {}).get("billstatus"))
    slots = [
        s
        for s in kingdee_im_revoke_slots_for_billstatus(st, include_delete=False)
        if s in ("withdraw", "unsubmit")
    ]
    report["revoke_slots"] = slots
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

    report["batch_update"] = await kingdee_purchase_receipt_batch_update_linked_bill(
        tenant_id=TID,
        receipt_id=int(pr.id),
        source_type=SOURCE_TYPE,
        relation=rel,
        base_config=config,
        prepare_model=_prepare,
        dry_run=False,
    )

    report["submit_audit"] = await pipeline.cosmic_im_submit_audit_only(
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
    report["after"] = {
        "local_incl": str(loc_in),
        "kd_incl": str(kd_in_after),
        "delta": str(loc_in - kd_in_after),
        "billstatus": normalize_kingdee_im_billstatus((kd_after or {}).get("billstatus")),
    }
    report["ok"] = abs(loc_in - kd_in_after) <= EPS and report["after"]["billstatus"] == "C"

    print(json.dumps(report, ensure_ascii=False, indent=2, default=str))
    await Tortoise.close_connections()


if __name__ == "__main__":
    asyncio.run(main())