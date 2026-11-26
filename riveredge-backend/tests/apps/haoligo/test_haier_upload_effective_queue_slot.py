"""上传队列当前档判定。"""

from datetime import datetime
from zoneinfo import ZoneInfo

from apps.haoligo.services.haier_iot.haier_upload_time_window import (
    resolve_effective_queue_slot,
    resolve_next_upload_slot,
)

SH = ZoneInfo("Asia/Shanghai")


def test_effective_slot_after_daily_upload_not_tomorrow():
    now = datetime(2026, 11, 26, 21, 12, 0, tzinfo=SH)
    effective = resolve_effective_queue_slot(now, ["21:10"])
    assert effective is not None
    assert effective[0] == "21:10"
    assert effective[1].day == 26

    nxt = resolve_next_upload_slot(now, ["21:10"])
    assert nxt is not None
    assert nxt[1].day == 27


def test_effective_slot_before_upload_same_day():
    now = datetime(2026, 11, 26, 20, 0, 0, tzinfo=SH)
    effective = resolve_effective_queue_slot(now, ["21:10"])
    assert effective == resolve_next_upload_slot(now, ["21:10"])