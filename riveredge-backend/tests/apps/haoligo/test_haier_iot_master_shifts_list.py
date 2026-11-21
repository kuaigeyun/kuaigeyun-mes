"""工厂日历班次列表应包含启用的跨天班次。"""

from datetime import time
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.haoligo.services.haier_iot import factory_calendar_service as svc


@pytest.mark.asyncio
async def test_list_master_shifts_for_schedule_includes_crosses_midnight():
    day = MagicMock()
    day.id = 1
    day.code = "N01"
    day.name = "夜班"
    day.start_time = time(22, 0)
    day.end_time = time(6, 0)
    day.break_start = None
    day.break_end = None
    day.crosses_midnight = True

    night_qs = MagicMock()
    night_qs.order_by = MagicMock(return_value=AsyncMock(return_value=[day])())

    with patch.object(svc.Shift, "filter", return_value=night_qs):
        rows = await svc.list_master_shifts_for_schedule(1)

    assert len(rows) == 1
    assert rows[0].code == "N01"
    assert rows[0].crosses_midnight is True