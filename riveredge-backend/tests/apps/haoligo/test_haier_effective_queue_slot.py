"""上传队列生效档：到点后仍读本档直至排空。"""

from datetime import datetime
from zoneinfo import ZoneInfo

from apps.haoligo.services.haier_iot.haier_upload_time_window import (
    resolve_effective_queue_slot,
    resolve_next_upload_slot,
)

SH = ZoneInfo("Asia/Shanghai")


def test_effective_slot_after_daily_trigger_not_next_day():
    now = datetime(2026, 11, 26, 21, 12, 0, tzinfo=SH)
    slot = resolve_effective_queue_slot(now, ["21:10"])
    assert slot is not None
    assert slot[0] == "21:10"
    assert slot[1].day == 26
    nxt = resolve_next_upload_slot(now, ["21:10"])
    assert nxt is not None
    assert nxt[1].day == 27


def test_effective_slot_before_trigger_still_next_same_day():
    now = datetime(2026, 11, 26, 20, 0, 0, tzinfo=SH)
    slot = resolve_effective_queue_slot(now, ["21:10"])
    assert slot is not None
    assert slot[0] == "21:10"
    assert slot[1].day == 26