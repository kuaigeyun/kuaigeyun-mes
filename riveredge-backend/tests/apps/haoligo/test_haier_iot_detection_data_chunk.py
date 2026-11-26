"""分片获取检测数据：单片不超过 500 件。"""

from apps.haoligo.services.haier_iot.batch_detection_data_chunk_service import _clamp_chunk_size
from apps.haoligo.services.haier_iot.constants import HAIER_UPLOAD_MAX_RECORDS_PER_REQUEST
import pytest

from infra.exceptions.exceptions import ValidationError


def test_clamp_chunk_size_caps_at_upload_max():
    assert _clamp_chunk_size(500) == 500
    assert _clamp_chunk_size(800) == HAIER_UPLOAD_MAX_RECORDS_PER_REQUEST


def test_clamp_chunk_size_rejects_zero():
    with pytest.raises(ValidationError):
        _clamp_chunk_size(0)