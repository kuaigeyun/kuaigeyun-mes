from unittest.mock import AsyncMock, patch

import pytest

from apps.haoligo.services.haier_iot import batch_test_sync_service as svc


@pytest.mark.asyncio
async def test_line_test_coverage_complete_when_all_lines_have_tests():
    with (
        patch.object(svc, "count_upload_lines", new_callable=AsyncMock, return_value=3),
        patch.object(svc, "count_lines_with_active_tests", new_callable=AsyncMock, return_value=3),
    ):
        assert await svc.line_test_coverage_complete(tenant_id=1, batch_id=10) is True


@pytest.mark.asyncio
async def test_line_test_coverage_incomplete_when_only_partial_tests():
    with (
        patch.object(svc, "count_upload_lines", new_callable=AsyncMock, return_value=10_000),
        patch.object(svc, "count_lines_with_active_tests", new_callable=AsyncMock, return_value=12),
    ):
        assert await svc.line_test_coverage_complete(tenant_id=1, batch_id=10) is False