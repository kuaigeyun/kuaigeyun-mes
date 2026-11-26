"""上传时刻 → 定时任务 Cron 表达式。"""

from apps.haoligo.services.haier_iot.haier_upload_scheduled_task_sync import (
    build_upload_job_cron_from_times,
    parse_upload_slots_from_cron,
)


def test_cron_single_slot():
    assert build_upload_job_cron_from_times(["15:00"]) == "0 15 * * *"


def test_cron_same_minute_multi_hour():
    assert build_upload_job_cron_from_times(["14:00", "20:00"]) == "0 14,20 * * *"


def test_cron_different_minutes_uses_frequent_poll():
    expr = build_upload_job_cron_from_times(["14:30", "20:00"])
    assert expr == "*/2 * * * *"


def test_cron_empty():
    assert build_upload_job_cron_from_times([]) is None


def test_parse_slots_roundtrip_single():
    cron = build_upload_job_cron_from_times(["15:00"])
    assert parse_upload_slots_from_cron(cron or "") == ["15:00"]


def test_parse_slots_roundtrip_multi_hour():
    cron = build_upload_job_cron_from_times(["14:00", "20:00"])
    assert parse_upload_slots_from_cron(cron or "") == ["14:00", "20:00"]


def test_parse_slots_rejects_poll_cron():
    assert parse_upload_slots_from_cron("*/2 * * * *") is None