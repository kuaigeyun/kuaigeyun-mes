from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.haoligo.services.haier_iot import batch_test_sync_service as svc
from infra.exceptions.exceptions import ValidationError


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


def _mock_line_test_queryset(line_ids: list[int]):
    mock_qs = MagicMock()
    mock_distinct = MagicMock()
    mock_distinct.values_list = AsyncMock(return_value=line_ids)
    mock_qs.distinct.return_value = mock_distinct
    return mock_qs


@pytest.mark.asyncio
async def test_assert_lines_have_active_tests_ok_when_all_slice_lines_covered():
    with patch.object(
        svc.HaierIotUploadLineTest,
        "filter",
        return_value=_mock_line_test_queryset([1, 2, 3]),
    ):
        await svc.assert_lines_have_active_tests(tenant_id=1, batch_id=10, line_ids=[1, 2, 3])


@pytest.mark.asyncio
async def test_assert_lines_have_active_tests_raises_when_slice_incomplete():
    with patch.object(
        svc.HaierIotUploadLineTest,
        "filter",
        return_value=_mock_line_test_queryset([1, 2]),
    ):
        with pytest.raises(ValidationError):
            await svc.assert_lines_have_active_tests(tenant_id=1, batch_id=10, line_ids=[1, 2, 3])