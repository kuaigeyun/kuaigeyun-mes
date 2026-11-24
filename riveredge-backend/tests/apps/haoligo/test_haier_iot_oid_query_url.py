"""海尔 i-OID uniqueCode / qrCode URL 格式。"""

import pytest

from apps.haoligo.services.haier_iot.oid_parser import (
    format_haier_oid_query_url,
    resolve_haier_upload_unique_serial,
)

CODE = "MA.156.320206.1008.25.20.12015.999000000000008.0000.000001.20261108.0000007582"
URL = f"http://s.i-oid.org/q?m={CODE}"
SERIAL = "0000007582"


def test_format_from_ma_code():
    assert format_haier_oid_query_url(unique_code=CODE) == URL


def test_prefers_export_query_url():
    assert format_haier_oid_query_url(unique_code=CODE, query_url=URL) == URL


def test_rejects_empty_code():
    with pytest.raises(Exception):
        format_haier_oid_query_url(unique_code="")


def test_upload_unique_serial_prefers_oid_column():
    assert (
        resolve_haier_upload_unique_serial(
            serial_no="00000080001",
            unique_code=URL,
            qr_code=URL,
        )
        == "00000080001"
    )


def test_upload_unique_serial_from_ma_tail():
    assert resolve_haier_upload_unique_serial(serial_no=None, unique_code=URL, qr_code=URL) == SERIAL


def test_upload_unique_serial_ignores_url_in_oid_serial_column():
    """部分 OID 导出误将二维码 URL 写入流水号列，上传 uniqueCode 仍须为流水号。"""
    assert (
        resolve_haier_upload_unique_serial(
            serial_no=URL,
            unique_code=URL,
            qr_code=URL,
        )
        == SERIAL
    )