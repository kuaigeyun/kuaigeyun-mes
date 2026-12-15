"""生产入库通知 status 与成品/半成品入库单同步。"""

from apps.kuaizhizao.services.production_inbound_notice_service import (
    _FINISHED_RECEIPT_OPEN,
    _FINISHED_RECEIPT_RECEIVED,
)


def test_finished_receipt_received_statuses_cover_inbound_done():
    assert "已入库" in _FINISHED_RECEIPT_RECEIVED
    assert "待入库" in _FINISHED_RECEIPT_OPEN