"""定时执行档与配置上传时刻对齐。"""

from datetime import datetime
from zoneinfo import ZoneInfo

from apps.haoligo.services.haier_iot.haier_upload_run_slot import resolve_execution_upload_slot_hhmm

SH = ZoneInfo("Asia/Shanghai")


def test_execution_slot_prefers_configured_within_tolerance():
    now = datetime(2026, 11, 26, 21, 8, 30, tzinfo=SH)
    assert (
        resolve_execution_upload_slot_hhmm(now=now, configured_slots=["21:10"])
        == "21:10"
    )


def test_execution_slot_falls_back_to_wall_clock():
    now = datetime(2026, 11, 26, 15, 2, 0, tzinfo=SH)
    assert (
        resolve_execution_upload_slot_hhmm(now=now, configured_slots=["21:10"])
        == "15:02"
    )