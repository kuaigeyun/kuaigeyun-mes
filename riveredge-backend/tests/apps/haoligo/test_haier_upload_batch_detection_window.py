"""检测时间窗 API 回显：以行上 test_time 聚合为准。"""

from datetime import datetime, timezone

from apps.haoligo.models.haier_iot import HaierIotUploadBatch
from apps.haoligo.services.haier_iot.haier_upload_batch_detection_window import (
    format_detection_time_window_text,
    resolve_batch_detection_window_for_api,
)


def _utc(y, m, d, h, mi):
    return datetime(y, m, d, h, mi, tzinfo=timezone.utc)


def test_resolve_window_uses_line_bounds_when_plan_missing():
    batch = HaierIotUploadBatch()
    batch.planned_start_at = None
    batch.planned_end_at = None
    line_min = _utc(2026, 11, 21, 8, 0)
    line_max = _utc(2026, 11, 21, 20, 0)
    start, end, computed = resolve_batch_detection_window_for_api(
        batch=batch,
        line_min=line_min,
        line_max=line_max,
        computed_planned_end_at=None,
    )
    assert start == line_min
    assert end == line_max
    assert computed is None


def test_resolve_window_uses_line_bounds_over_planned_header():
    batch = HaierIotUploadBatch()
    batch.planned_start_at = _utc(2026, 11, 20, 8, 0)
    batch.planned_end_at = _utc(2026, 11, 26, 9, 31)
    line_min = _utc(2026, 11, 20, 8, 0)
    line_max = _utc(2026, 11, 22, 9, 31)
    start, end, _ = resolve_batch_detection_window_for_api(
        batch=batch,
        line_min=line_min,
        line_max=line_max,
    )
    assert start == line_min
    assert end == line_max


def test_format_detection_time_window_text_range():
    start = _utc(2026, 11, 21, 0, 0)
    end = _utc(2026, 11, 21, 12, 0)
    text = format_detection_time_window_text(start, end)
    assert text is not None
    assert " ~ " in text
    assert "2026-11-21" in text


def test_resolve_window_uses_computed_end_when_end_missing():
    batch = HaierIotUploadBatch()
    batch.planned_start_at = _utc(2026, 11, 21, 9, 0)
    batch.planned_end_at = None
    computed = _utc(2026, 11, 22, 9, 0)
    start, end, api_computed = resolve_batch_detection_window_for_api(
        batch=batch,
        computed_planned_end_at=computed,
    )
    assert start == batch.planned_start_at
    assert end == computed
    assert api_computed == computed