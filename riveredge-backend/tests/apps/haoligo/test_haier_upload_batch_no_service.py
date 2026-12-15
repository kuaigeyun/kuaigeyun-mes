"""海尔上传批次号 HIYYYYMMDD + 三位流水。"""

from datetime import datetime, timezone

from apps.haoligo.services.haier_iot.haier_upload_batch_no_service import (
    parse_haier_daily_batch_suffix,
    _site_day_prefix,
)


def test_parse_daily_suffix_accepts_three_digits():
    prefix = "HI20261121"
    assert parse_haier_daily_batch_suffix("HI20261121001", day_prefix=prefix) == 1
    assert parse_haier_daily_batch_suffix("HI20261121042", day_prefix=prefix) == 42


def test_parse_daily_suffix_ignores_legacy_timestamp():
    prefix = "HI20261121"
    assert parse_haier_daily_batch_suffix("HI20261121103252", day_prefix=prefix) is None


def test_site_day_prefix_uses_site_calendar():
    utc_noon = datetime(2026, 11, 21, 4, 0, tzinfo=timezone.utc)
    assert _site_day_prefix(utc_noon).startswith("HI")
    assert len(_site_day_prefix(utc_noon)) == 10