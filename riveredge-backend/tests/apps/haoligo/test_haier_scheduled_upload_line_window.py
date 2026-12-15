"""定时上传检测时刻上界：不以 window_start 裁掉更早未传行。"""

from datetime import datetime, timezone

from apps.haoligo.services.haier_iot.haier_upload_time_window import resolve_scheduled_upload_test_time_cutoff


def test_scheduled_upload_cutoff_before_slot_uses_now():
    end = datetime(2026, 11, 22, 15, 0, tzinfo=timezone.utc)
    now = datetime(2026, 11, 22, 12, 0, tzinfo=timezone.utc)
    assert resolve_scheduled_upload_test_time_cutoff(window_end=end, now=now) == now


def test_scheduled_upload_cutoff_at_or_after_slot_uses_end():
    end = datetime(2026, 11, 22, 15, 0, tzinfo=timezone.utc)
    now = datetime(2026, 11, 22, 15, 1, tzinfo=timezone.utc)
    assert resolve_scheduled_upload_test_time_cutoff(window_end=end, now=now) == end