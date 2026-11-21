"""工厂日历默认班次应读取主数据班次定义，而非物联内置 08–20 默认值。"""

from datetime import date, time
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.haoligo.api.routes_haier_iot import _calendar_day_out
from apps.haoligo.models.haier_iot import HaierIotFactoryCalendarDay
from apps.haoligo.services.haier_iot import factory_calendar_service as svc


@pytest.mark.asyncio
async def test_get_tenant_default_shift_prefers_master_shift():
    shift = MagicMock()
    shift.code = "B01"
    shift.start_time = time(8, 0)
    shift.end_time = time(17, 0)
    shift.break_start = None
    shift.break_end = None

    shift_qs = MagicMock()
    shift_qs.order_by = MagicMock(return_value=AsyncMock(return_value=[shift])())

    with (
        patch.object(svc.Shift, "filter", return_value=shift_qs),
        patch.object(
            svc.HaierIotFactoryCalendarDay,
            "get_or_none",
            new_callable=AsyncMock,
            return_value=None,
        ),
    ):
        defaults = await svc.get_tenant_default_shift(1)

    assert defaults.shift_start == "08:00"
    assert defaults.shift_end == "17:00"
    assert defaults.break_start is None
    assert defaults.break_end is None


def test_calendar_day_out_master_holiday_fallback_without_id():
    """主数据假期回落行的 CalendarDayOut 序列化不依赖数据库 id。"""
    day = HaierIotFactoryCalendarDay()
    day.calendar_date = date(2026, 1, 1)
    day.is_workday = False
    day.shift_start = "08:00"
    day.shift_end = "17:00"
    day.remark = "元旦"
    out = _calendar_day_out(day)
    assert out.id is None
    assert out.calendar_date == date(2026, 1, 1)
    assert out.is_workday is False