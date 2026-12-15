"""研发交付物上的体系归档字段：填报态 / 验收态计算与响应补全。"""

from apps.kuaiplm.constants.rd_project_system_archive import RdSystemArchiveFillStatus
from apps.kuaiplm.models.rd_project import RdProjectDeliverable
from apps.kuaiplm.services.rd_project_deliverable_system_archive_service import (
    compute_deliverable_fill_status,
    enrich_deliverable_system_archive_fields,
)


def test_compute_deliverable_fill_status_numeric_upload():
    row = RdProjectDeliverable(
        tenant_id=1,
        name="设计任务计划书",
        system_archive_type_code="design_task_plan",
        file_uuid="abc",
    )
    assert compute_deliverable_fill_status(row) == RdSystemArchiveFillStatus.UPLOADED.value


def test_enrich_deliverable_system_archive_fields():
    row = RdProjectDeliverable(
        tenant_id=1,
        name="项目建议书",
        system_archive_type_code="project_proposal",
        linked_target_id=9,
        linked_target_name="PP-001",
    )
    extra = enrich_deliverable_system_archive_fields(row)
    assert extra["fill_status"] == RdSystemArchiveFillStatus.LINKED.value
    assert extra["modes"] == ["link"]
    assert extra["system_archive_type_name"] == "项目建议书"


def test_deliverable_without_archive_type_gets_no_archive_fields():
    row = RdProjectDeliverable(tenant_id=1, name="硬件设计说明书", deliverable_type="document")

    assert enrich_deliverable_system_archive_fields(row) == {}
