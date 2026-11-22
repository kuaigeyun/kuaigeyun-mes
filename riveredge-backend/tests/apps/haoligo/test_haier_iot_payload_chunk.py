"""海尔上传 content 分片：500 件/次 + 1M 字节。"""

import json

from apps.haoligo.services.haier_iot.constants import (
    HAIER_UPLOAD_MAX_BODY_BYTES,
    HAIER_UPLOAD_MAX_RECORDS_PER_REQUEST,
    haier_upload_record_chunk_count,
    resolve_manual_upload_chunk_index,
)
from apps.haoligo.services.haier_iot.haier_payload_builder import (
    split_content_for_upload,
    split_records_for_upload,
)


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
    assert len(chunks) == 5
    sizes = [len(json.loads(c)) for c in chunks]
    assert sizes == [500, 500, 500, 500, 500]
    for c in chunks:
        assert len(c.encode("utf-8")) <= HAIER_UPLOAD_MAX_BODY_BYTES


def test_split_content_for_upload_empty():
    assert split_content_for_upload([]) == []


def test_max_records_constant_matches_haier_practice():
    assert HAIER_UPLOAD_MAX_RECORDS_PER_REQUEST == 500


def test_split_records_for_upload_binds_line_ids():
    records = [_minimal_record(i) for i in range(2500)]
    line_ids = list(range(1, 2501))
    plans = split_records_for_upload(records, line_ids=line_ids)
    assert len(plans) == 5
    assert [len(ids) for _, ids in plans] == [500, 500, 500, 500, 500]
    assert [ids[0] for _, ids in plans] == [1, 501, 1001, 1501, 2001]
    for content, ids in plans:
        assert len(json.loads(content)) == len(ids)


def test_haier_upload_record_chunk_count():
    assert haier_upload_record_chunk_count(464) == 1
    assert haier_upload_record_chunk_count(500) == 1
    assert haier_upload_record_chunk_count(501) == 2
    assert haier_upload_record_chunk_count(1100) == 3
    assert haier_upload_record_chunk_count(2500) == 5
    assert haier_upload_record_chunk_count(10468) == 21


def test_resolve_manual_upload_chunk_index():
    total = 21
    assert resolve_manual_upload_chunk_index(chunk_total=total, ready_before=10468) == 1
    assert resolve_manual_upload_chunk_index(chunk_total=total, ready_before=9968) == 2
    assert resolve_manual_upload_chunk_index(chunk_total=total, ready_before=468) == 21
    assert resolve_manual_upload_chunk_index(chunk_total=total, ready_before=0) == 21