"""下一上传时刻解析。"""

from datetime import datetime
from zoneinfo import ZoneInfo

from apps.haoligo.services.haier_iot.haier_upload_time_window import resolve_next_upload_slot

SH = ZoneInfo("Asia/Shanghai")


def test_resolve_next_upload_slot_same_day():
    now = datetime(2026, 11, 21, 10, 0, tzinfo=SH)
    nxt = resolve_next_upload_slot(now, ["14:00", "20:00"])
    assert nxt is not None
    assert nxt[0] == "14:00"
    assert nxt[1].hour == 14


def test_resolve_next_upload_slot_rolls_to_next_day():
    now = datetime(2026, 11, 21, 21, 0, tzinfo=SH)
    nxt = resolve_next_upload_slot(now, ["14:00", "20:00"])
    assert nxt is not None
    assert nxt[0] == "14:00"
    assert nxt[1].day == 22
    assert nxt[1].hour == 14