"""上传门禁：仅按行检测时刻是否已到；计划检测时间窗不参与门禁。"""

from datetime import datetime
from unittest.mock import AsyncMock, patch

import pytest

from apps.haoligo.models.haier_iot import HaierIotUploadBatch
from apps.haoligo.services.haier_iot import haier_manual_upload_guard as guard
from infra.exceptions.exceptions import ValidationError


@pytest.mark.asyncio
async def test_scheduled_allows_despite_future_planned_start_when_ready():
    batch = HaierIotUploadBatch()
    batch.id = 1
    batch.planned_start_at = datetime(2099, 1, 1, 8, 0, 0)

    with (
        patch.object(guard, "resolve_business_datetime", return_value=datetime(2026, 1, 1, 12, 0, 0)),
        patch.object(guard, "count_upload_ready_lines", new_callable=AsyncMock, return_value=10),
    ):
        await guard.assert_scheduled_upload_allowed(tenant_id=1, batch=batch)


@pytest.mark.asyncio
async def test_scheduled_rejects_when_no_ready_lines():
    batch = HaierIotUploadBatch()
    batch.id = 1
    batch.planned_start_at = datetime(2025, 12, 1, 8, 0, 0)

    with (
        patch.object(guard, "resolve_business_datetime", return_value=datetime(2026, 1, 1, 12, 0, 0)),
        patch.object(guard, "count_upload_ready_lines", new_callable=AsyncMock, return_value=0),
    ):
        with pytest.raises(ValidationError, match="没有已到检测时刻"):
            await guard.assert_scheduled_upload_allowed(tenant_id=1, batch=batch)


@pytest.mark.asyncio
async def test_manual_rejects_when_ready_less_than_unsent():
    batch = HaierIotUploadBatch()
    batch.id = 1
    batch.planned_start_at = datetime(2025, 12, 1, 8, 0, 0)
    batch.planned_end_at = datetime(2099, 1, 1, 18, 0, 0)

    with (
        patch.object(guard, "resolve_business_datetime", return_value=datetime(2026, 1, 1, 12, 0, 0)),
        patch.object(guard, "count_unsent_lines", new_callable=AsyncMock, return_value=100),
        patch.object(guard, "count_upload_ready_lines", new_callable=AsyncMock, return_value=30),
    ):
        with pytest.raises(ValidationError, match="未到期"):
            await guard.assert_manual_upload_allowed(tenant_id=1, batch=batch)


@pytest.mark.asyncio
async def test_manual_allows_after_planned_end_when_all_lines_ready():
    batch = HaierIotUploadBatch()
    batch.id = 1
    batch.planned_start_at = datetime(2025, 1, 1, 8, 0, 0)
    batch.planned_end_at = datetime(2025, 6, 1, 18, 0, 0)

    with (
        patch.object(guard, "resolve_business_datetime", return_value=datetime(2026, 1, 1, 12, 0, 0)),
        patch.object(guard, "count_unsent_lines", new_callable=AsyncMock, return_value=50),
        patch.object(guard, "count_upload_ready_lines", new_callable=AsyncMock, return_value=50),
    ):
        await guard.assert_manual_upload_allowed(tenant_id=1, batch=batch)