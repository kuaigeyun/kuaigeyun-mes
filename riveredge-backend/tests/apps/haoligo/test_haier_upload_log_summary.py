import json

from apps.haoligo.services.haier_iot.haier_upload_log_summary import (
    HAIER_UPLOAD_LOG_SUMMARY_MAX_LEN,
    summarize_haier_response_body,
)


def test_summarize_haier_response_body_msg():
    body = '{"code":1,"msg":"操作成功","data":""}'
    assert summarize_haier_response_body(body) == "操作成功"


def test_summarize_haier_response_body_empty():
    assert summarize_haier_response_body(None) is None
    assert summarize_haier_response_body("") is None


def test_summarize_haier_response_body_skips_huge_without_json_parse():
    huge = "x" * 70000
    summary = summarize_haier_response_body(huge)
    assert summary is not None
    assert summary.endswith("…")
    assert len(summary) <= HAIER_UPLOAD_LOG_SUMMARY_MAX_LEN


def test_summarize_prefers_msg_over_data_array():
    body = json.dumps(
        {
            "code": 1,
            "msg": "成功",
            "data": [{"modelNo": "V14553", "uniqueCode": "http://example.invalid/q?m=1"}],
        },
        ensure_ascii=False,
    )
    assert summarize_haier_response_body(body) == "成功"


def test_summarize_data_array_without_msg_falls_back_to_code():
    body = json.dumps({"code": 1, "data": [{"modelNo": "V14553"}]}, ensure_ascii=False)
    assert summarize_haier_response_body(body) == "code=1"