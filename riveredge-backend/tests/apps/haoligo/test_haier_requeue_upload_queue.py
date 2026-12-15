"""上传时刻重排队列校验。"""

import pytest

from apps.haoligo.services.haier_iot.haier_upload_time_window import parse_upload_slot_hhmm

from apps.haoligo.api.routes_haier_iot import _validate_upload_times_hhmm
from infra.exceptions.exceptions import ValidationError


def test_validate_upload_times_accepts_hhmm():
    assert _validate_upload_times_hhmm(["15:00"]) == ["15:00"]


def test_validate_upload_times_rejects_invalid():
    with pytest.raises(ValidationError):
        _validate_upload_times_hhmm(["25:61"])


def test_parse_upload_slot_hhmm_edge():
    assert parse_upload_slot_hhmm("09:30") is not None
    assert parse_upload_slot_hhmm("bad") is None