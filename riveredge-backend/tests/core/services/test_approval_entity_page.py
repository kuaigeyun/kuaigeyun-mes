from datetime import datetime, timezone

import pytest
from tortoise import Tortoise

from core.models.approval_instance import ApprovalInstance
from core.models.approval_process import ApprovalProcess
from core.services.approval.approval_instance_service import ApprovalInstanceService as Service


@pytest.mark.asyncio
async def test_invoice_page_reads_only_matching_live_instances():
    await Tortoise.init(db_url="sqlite://:memory:", modules={"models": [
        "core.models.resource_category", "core.models.approval_process",
        "core.models.approval_instance",
    ]})
    try:
        await Tortoise.generate_schemas()
        process = await ApprovalProcess.create(tenant_id=1, code="p", name="p", nodes={}, config={})
        now = datetime.now(timezone.utc)
        for tenant, kind, doc, status, deleted in [
            (1, "purchase_invoice", 5, "pending", None),
            (1, "purchase_invoice", "5", "approved", None),
            (1, "purchase_invoice", "6", "cancelled", None),
            (1, "purchase_invoice", 7, "approved", now),
            (2, "purchase_invoice", 7, "approved", None),
            (1, "sales_invoice", 7, "approved", None),
            (1, "purchase_invoice", 9, "pending", None),
        ]:
            await ApprovalInstance.create(
                tenant_id=tenant, process=process, submitter_id=1, submitted_at=now,
                title="fixture", data={"entity_type": kind, "entity_id": doc},
                status=status, deleted_at=deleted,
            )
        ids = [5, 6, 7]
        assert await Service.batch_entity_has_approval_flow(1, "purchase_invoice", ids) == {
            5: True, 6: True,
        }
        query = Service._instances_for_entity_page(1, "purchase_invoice", set(ids))
        rows = await query.filter(status__in=["pending", "approved"]).prefetch_related("process")
        assert sorted(row.status for row in rows) == ["approved", "pending"]
        assert all(row.process.code == "p" for row in rows)
    finally:
        await Tortoise.close_connections()
