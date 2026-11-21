from apps.haoligo.services.haier_iot.haier_upload_log_summary import summarize_haier_response_body


def test_summarize_haier_response_body_msg():
    body = '{"code":1,"msg":"操作成功","data":""}'
    assert summarize_haier_response_body(body) == "操作成功"


def test_summarize_haier_response_body_empty():
    assert summarize_haier_response_body(None) is None
    assert summarize_haier_response_body("") is None