"""部分上传后批次仍为 confirmed，直到全部行 sent。"""

from unittest.mock import AsyncMock, patch

import pytest

from apps.haoligo.models.haier_iot import BATCH_STATUS_CONFIRMED, BATCH_STATUS_SENT
from apps.haoligo.services.haier_iot.haier_upload_batch_status import resolve_batch_status_after_upload


@pytest.mark.asyncio
async def test_resolve_batch_status_partial_stays_confirmed():
    qs = AsyncMock()
    qs.count = AsyncMock(return_value=3)
    with patch(
        "apps.haoligo.services.haier_iot.haier_upload_batch_status.HaierIotUploadLine.filter",
        return_value=qs,
    ):
        status = await resolve_batch_status_after_upload(tenant_id=1, batch_id=1, line_count=10)
    assert status == BATCH_STATUS_CONFIRMED


@pytest.mark.asyncio
async def test_resolve_batch_status_all_sent():
    qs = AsyncMock()
    qs.count = AsyncMock(return_value=10)
    with patch(
        "apps.haoligo.services.haier_iot.haier_upload_batch_status.HaierIotUploadLine.filter",
        return_value=qs,
    ):
        status = await resolve_batch_status_after_upload(tenant_id=1, batch_id=1, line_count=10)
    assert status == BATCH_STATUS_SENT