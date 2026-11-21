"""批次上传状态聚合。"""

from apps.haoligo.models.haier_iot import (
    HAIER_UPLOAD_STATE_DONE,
    HAIER_UPLOAD_STATE_PARTIAL,
    HAIER_UPLOAD_STATE_PENDING,
)
from apps.haoligo.services.haier_iot.batch_upload_state import resolve_batch_upload_state


def test_upload_state_pending():
    assert resolve_batch_upload_state(lines_sent=0, line_count=10) == HAIER_UPLOAD_STATE_PENDING


def test_upload_state_partial():
    assert resolve_batch_upload_state(lines_sent=3, line_count=10) == HAIER_UPLOAD_STATE_PARTIAL


def test_upload_state_done():
    assert resolve_batch_upload_state(lines_sent=10, line_count=10) == HAIER_UPLOAD_STATE_DONE