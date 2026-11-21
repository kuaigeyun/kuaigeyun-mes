"""海尔 i-OID uniqueCode / qrCode URL 格式。"""

import pytest

from apps.haoligo.services.haier_iot.oid_parser import format_haier_oid_query_url

CODE = "MA.156.320206.1008.25.20.12015.999000000000008.0000.000001.20261108.0000007582"
URL = f"http://s.i-oid.org/q?m={CODE}"


def test_format_from_ma_code():
    assert format_haier_oid_query_url(unique_code=CODE) == URL


def test_prefers_export_query_url():
    assert format_haier_oid_query_url(unique_code=CODE, query_url=URL) == URL


def test_rejects_empty_code():
    with pytest.raises(Exception):
        format_haier_oid_query_url(unique_code="")