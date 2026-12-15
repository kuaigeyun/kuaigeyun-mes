"""海尔上传时间窗。"""

from datetime import datetime, timezone

from apps.haoligo.services.haier_iot.haier_upload_time_window import compute_detection_time_window


def test_detection_window_previous_day_to_slot():
    anchor = datetime(2026, 11, 6, 14, 0, tzinfo=timezone.utc)
    start, end = compute_detection_time_window(anchor=anchor, slot_hhmm="14:00")
    assert start < end
    assert (end - start).total_seconds() == 24 * 3600