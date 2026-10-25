"""检验单：未开启人工审核时，执行检验后自动审核通过。

创建时仅清空审核态（不预置已通过）；自动通过发生在 conduct 之后。
helpers 迁出后 patch 路径为 quality_inspection_helpers。
"""

from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.constants import ReviewStatus
from apps.kuaizhizao.services.quality_inspection_helpers import (
    _quality_inspection_conduct_finalize_fields,
    _quality_inspection_initial_review_fields,
)

_AUDIT_REQUIRED = "apps.kuaizhizao.services.quality_inspection_helpers._is_quality_audit_required"


@pytest.mark.asyncio
async def test_initial_review_fields_clears_review_status_regardless_of_audit():
    """创建检验单：无论是否开审，均清空审核态，不预置已通过。"""
    with patch(_AUDIT_REQUIRED, new=AsyncMock(return_value=False)):
        fields_off = await _quality_inspection_initial_review_fields(1, "process_inspection")
    with patch(_AUDIT_REQUIRED, new=AsyncMock(return_value=True)):
        fields_on = await _quality_inspection_initial_review_fields(1, "process_inspection")
    assert fields_off == {"review_status": ""}
    assert fields_on == {"review_status": ""}


@pytest.mark.asyncio
async def test_conduct_finalize_auto_approve_when_audit_off_and_qualified():
    with patch(_AUDIT_REQUIRED, new=AsyncMock(return_value=False)):
        fields = await _quality_inspection_conduct_finalize_fields(
            1,
            "process_inspection",
            quality_status="合格",
            inspected_by=10,
            inspector_name="检验员",
        )
    assert fields["status"] == "已审核"
    assert fields["review_status"] == ReviewStatus.APPROVED
    assert fields["reviewer_id"] == 10
    assert fields["reviewer_name"] == "检验员"
    assert fields["review_time"] is not None


@pytest.mark.asyncio
async def test_conduct_finalize_stays_inspected_when_audit_on():
    with patch(_AUDIT_REQUIRED, new=AsyncMock(return_value=True)):
        fields = await _quality_inspection_conduct_finalize_fields(
            1,
            "process_inspection",
            quality_status="合格",
            inspected_by=10,
            inspector_name="检验员",
        )
    assert fields == {"status": "已检验", "review_status": ReviewStatus.PENDING.value}


@pytest.mark.asyncio
async def test_conduct_finalize_unqualified_stays_inspected_when_audit_off():
    with patch(_AUDIT_REQUIRED, new=AsyncMock(return_value=False)):
        fields = await _quality_inspection_conduct_finalize_fields(
            1,
            "finished_goods_inspection",
            quality_status="不合格",
            inspected_by=10,
            inspector_name="检验员",
        )
    # 不合格件业务态保持已检验；审核列仍自动通过
    assert fields["status"] == "已检验"
    assert fields["review_status"] == ReviewStatus.APPROVED
