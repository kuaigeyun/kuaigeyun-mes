"""海尔上传 content 分片：1000 件/次 + 1M 字节。"""

import json

from apps.haoligo.services.haier_iot.constants import (
    HAIER_UPLOAD_MAX_BODY_BYTES,
    HAIER_UPLOAD_MAX_RECORDS_PER_REQUEST,
    haier_upload_record_chunk_count,
)
from apps.haoligo.services.haier_iot.haier_payload_builder import split_content_for_upload


def _minimal_record(i: int) -> dict:
    return {
        "modelNo": "V14553",
        "modelName": "测试",
        "produceFacFullName": "测试",
        "adress": "测试",
        "prodBatch": "20260101",
        "prodNo": "0020806022UG",
        "prodName": "排水泵",
        "lineCode": "F线",
        "uniqueCode": f"http://s.i-oid.org/q?m=MA.{i}",
        "qrCode": f"http://s.i-oid.org/q?m=MA.{i}",
        "oem": "1",
        "otherProject": [
            {
                "testTime": "2026-01-01 08:00:00",
                "onlineTestProjectCode": "J131000003",
                "onlineTestProject": "冷态电阻",
                "standard": "1",
                "testData": "2",
                "testResult": "合格",
            }
        ],
    }


def test_split_content_for_upload_caps_records_per_chunk():
    records = [_minimal_record(i) for i in range(2500)]
    chunks = split_content_for_upload(records)
    assert len(chunks) == 3
    sizes = [len(json.loads(c)) for c in chunks]
    assert sizes == [1000, 1000, 500]
    for c in chunks:
        assert len(c.encode("utf-8")) <= HAIER_UPLOAD_MAX_BODY_BYTES


def test_split_content_for_upload_empty():
    assert split_content_for_upload([]) == []


def test_max_records_constant_matches_haier_practice():
    assert HAIER_UPLOAD_MAX_RECORDS_PER_REQUEST == 1_000


def test_haier_upload_record_chunk_count():
    assert haier_upload_record_chunk_count(964) == 1
    assert haier_upload_record_chunk_count(1000) == 1
    assert haier_upload_record_chunk_count(1001) == 2
    assert haier_upload_record_chunk_count(1100) == 2
    assert haier_upload_record_chunk_count(2500) == 3