"""海尔批次检测时间编排（批量写库路径）。"""

from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.haoligo.services.haier_iot import time_schedule_service as svc
from apps.haoligo.services.haier_iot.factory_calendar_service import TenantDefaultShift
from apps.haoligo.services.haier_iot.shift_windows import ShiftWindow, window_from_tenant_default


class _Awaitable:
    def __init__(self, value):
        self._value = value

    def __await__(self):
        async def _inner():
            return self._value

        return _inner().__await__()


@pytest.mark.asyncio
async def test_regenerate_uses_bulk_update_not_per_row_save():
    batch = MagicMock()
    batch.id = 1
    lines = [MagicMock(id=i, line_no=i, test_time=None) for i in range(1, 4)]

    def _line_filter_side_effect(**kwargs):
        qs = MagicMock()
        qs.count = AsyncMock(return_value=len(lines))
        chunk = lines if not kwargs.get("line_no__gt") else []
        inner = MagicMock()
        inner.limit = MagicMock(return_value=_Awaitable(chunk))
        qs.order_by = MagicMock(return_value=inner)
        return qs

    exists_qs = MagicMock()
    exists_qs.exists = AsyncMock(return_value=False)

    line_bulk = AsyncMock()

    with (
        patch.object(svc.HaierIotFactoryCalendarDay, "filter", MagicMock(return_value=_Awaitable([]))),
        patch.object(svc, "resolve_batch_shift_windows", new_callable=AsyncMock) as shift_windows,
        patch.object(svc.HaierIotUploadLine, "filter", side_effect=_line_filter_side_effect),
        patch.object(svc.HaierIotUploadLine, "bulk_update", line_bulk),
        patch.object(svc.HaierIotUploadLineTest, "filter", MagicMock(return_value=exists_qs)),
        patch.object(svc.HaierIotUploadLineTest, "bulk_update", AsyncMock()) as test_bulk,
    ):
        shift_windows.return_value = (
            ShiftWindow(shift_start="08:00", shift_end="20:00", break_start=None, break_end=None),
        )

        start = datetime(2026, 11, 6, 8, 0, 0)
        end = start + timedelta(hours=12)
        await svc.regenerate_batch_test_times(
            tenant_id=1,
            batch=batch,
            planned_start_at=start,
            planned_end_at=end,
            interval_seconds=5,
        )

    line_bulk.assert_awaited_once()
    test_bulk.assert_not_awaited()


def test_schedule_last_item_time_follows_interval():
    defaults = TenantDefaultShift(
        shift_start="08:00",
        shift_end="20:00",
        break_start=None,
        break_end=None,
    )
    windows = (window_from_tenant_default(defaults),)
    start = datetime(2026, 11, 6, 8, 0, 0)
    kwargs = dict(
        planned_start_at=start,
        interval_seconds=5,
        cal_by_date={},
        windows=windows,
        defaults=defaults,
    )
    last_one = svc._schedule_last_item_time(line_count=1, **kwargs)
    last_three = svc._schedule_last_item_time(line_count=3, **kwargs)
    assert (last_three - last_one).total_seconds() == 10


def test_assert_planned_end_not_before_minimum():
    start = datetime(2026, 11, 6, 8, 0, 0)
    minimum = start + timedelta(hours=2)
    svc.assert_planned_end_not_before_minimum(minimum_end=minimum, new_end=minimum)
    with pytest.raises(Exception):
        svc.assert_planned_end_not_before_minimum(minimum_end=minimum, new_end=start + timedelta(hours=1))