#!/usr/bin/env python3
import asyncio, json, sys
from pathlib import Path
_backend = Path("/home/ubuntu/kuaigeyun/riveredge-backend")
sys.path.insert(0, str(_backend / "src"))
from dotenv import load_dotenv
load_dotenv(_backend / ".env")
TENANT = int(sys.argv[1]) if len(sys.argv) > 1 else 4
BILL = sys.argv[2] if len(sys.argv) > 2 else "BU-00005-LL202611260003"

async def main():
    from tortoise import Tortoise
    from infra.infrastructure.database.database import TORTOISE_ORM
    from infra.services.business_config_service import BusinessConfigService
    from core.services.integration.document_push_pipeline import DocumentPushPipeline
    from core.services.integration.kingdee_cosmic_push_adapter import (
        query_kingdee_cosmic_bill_by_billno,
        kingdee_im_revoke_slots_for_billstatus,
        normalize_kingdee_im_billstatus,
    )
    from apps.kuaiconnect.services.document_push.kingdee_other_outbound_push_service import (
        DEFAULT_FORM_ID,
    )
    from apps.kuaiconnect.services.document_push.kingdee_im_warehouse_revoke_service import (
        _operate_chain,
        _load_binding_context_for_source,
    )

    await Tortoise.init(config=TORTOISE_ORM)
    biz = await BusinessConfigService().get_business_config(TENANT)
    wh = (biz.get("parameters") or {}).get("warehouse") or {}
    pp = wh.get("kingdee_production_picking_push") or wh.get("kingdee_other_outbound_push") or {}
    _, action_apis, config = await _load_binding_context_for_source(
        TENANT, source_type="production_picking", push_config=pp
    )
    form_id = str(config.get("form_id") or DEFAULT_FORM_ID)
    pipe = DocumentPushPipeline()
    conn = await pipe._resolve_connection(TENANT, connector_type="kingdee_cosmic", config=config)
    row = await query_kingdee_cosmic_bill_by_billno(conn, form_id=form_id, bill_no=BILL)
    if not row:
        for alt in [BILL.split("-")[-1], BILL]:
            row = await query_kingdee_cosmic_bill_by_billno(conn, form_id=form_id, bill_no=alt)
            if row:
                BILL = alt
                break
    log = {"bill_no": BILL, "found": row is not None}
    if row:
        bill_id = int(str(row.get("id")).strip())
        st = normalize_kingdee_im_billstatus(row.get("billstatus"))
        slots = kingdee_im_revoke_slots_for_billstatus(st, include_delete=True)
        await _operate_chain(
            tenant_id=TENANT,
            config=config,
            action_apis=action_apis,
            form_id=form_id,
            bill_id=bill_id,
            bill_no=BILL,
            slots=slots,
            source_id=0,
        )
        log["purged"] = True
    print(json.dumps(log, ensure_ascii=False, indent=2))
    await Tortoise.close_connections()

asyncio.run(main())