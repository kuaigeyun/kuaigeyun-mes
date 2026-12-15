"""批次上传状态聚合。"""

from apps.haoligo.models.haier_iot import (
    HAIER_UPLOAD_STATE_DONE,
    HAIER_UPLOAD_STATE_PARTIAL,
    HAIER_UPLOAD_STATE_PENDING,
    HAIER_UPLOAD_STATE_QUEUED,
    HAIER_UPLOAD_STATE_QUEUED_RETRY,
)
from apps.haoligo.services.haier_iot.batch_upload_state import resolve_batch_upload_state


def test_upload_state_pending():
    assert resolve_batch_upload_state(lines_sent=0, line_count=10) == HAIER_UPLOAD_STATE_PENDING


def test_upload_state_partial():
    assert resolve_batch_upload_state(lines_sent=3, line_count=10) == HAIER_UPLOAD_STATE_PARTIAL


def test_upload_state_done():
    assert resolve_batch_upload_state(lines_sent=10, line_count=10) == HAIER_UPLOAD_STATE_DONE


def test_upload_state_queued_when_in_schedule():
    assert (
        resolve_batch_upload_state(lines_sent=0, line_count=10, queue_role="scheduled")
        == HAIER_UPLOAD_STATE_QUEUED
    )


def test_upload_state_queued_retry():
    assert (
        resolve_batch_upload_state(lines_sent=0, line_count=10, queue_role="retry")
        == HAIER_UPLOAD_STATE_QUEUED_RETRY
    )


def test_upload_state_partial_overrides_queue():
    assert (
        resolve_batch_upload_state(lines_sent=1, line_count=10, queue_role="scheduled")
        == HAIER_UPLOAD_STATE_PARTIAL
    )