"""出站硬规则：检测时刻不得晚于提交时刻。"""

from datetime import datetime, timezone

import pytest

from apps.haoligo.models.haier_iot import HaierIotApiConfig, HaierIotUploadLine, HaierIotUploadLineTest
from apps.haoligo.services.haier_iot.haier_payload_builder import build_content_records


def _config() -> HaierIotApiConfig:
    cfg = HaierIotApiConfig()
    cfg.model_no = "V14553"
    cfg.model_name = "测试模块商"
    cfg.produce_fac_full_name = "测试厂"
    cfg.adress = "地址"
    cfg.supplier_vcode = "V14553"
    return cfg


def test_build_content_records_rejects_future_test_item_time():
    submit_at = datetime(2026, 6, 1, 12, 0, 0, tzinfo=timezone.utc)
    line = HaierIotUploadLine()
    line.id = 1
    line.line_no = 1
    line.prod_batch = "20260601"
    line.prod_no = "0020806022UG"
    line.prod_name = "排水泵"
    line.line_code = "F线"
    line.unique_code = "http://s.i-oid.org/q?m=MA.1"
    line.qr_code = line.unique_code
    line.test_time = datetime(2026, 6, 1, 11, 0, 0, tzinfo=timezone.utc)

    test = HaierIotUploadLineTest()
    test.id = 10
    test.online_test_project_code = "J131000003"
    test.online_test_project = "冷态电阻"
    test.standard = "1"
    test.test_data = "2"
    test.test_result = "合格"
    test.test_time = datetime(2026, 6, 1, 13, 0, 0, tzinfo=timezone.utc)

    with pytest.raises(ValueError, match="晚于提交时刻"):
        build_content_records(
            config=_config(),
            lines=[line],
            tests_by_line={1: [test]},
            submit_at=submit_at,
        )


def test_build_content_records_accepts_on_or_before_submit():
    submit_at = datetime(2026, 6, 1, 12, 0, 0, tzinfo=timezone.utc)
    line = HaierIotUploadLine()
    line.id = 1
    line.line_no = 1
    line.prod_batch = "20260601"
    line.prod_no = "0020806022UG"
    line.prod_name = "排水泵"
    line.line_code = "F线"
    line.unique_code = "http://s.i-oid.org/q?m=MA.1"
    line.qr_code = line.unique_code
    line.test_time = datetime(2026, 6, 1, 12, 0, 0, tzinfo=timezone.utc)

    test = HaierIotUploadLineTest()
    test.id = 10
    test.online_test_project_code = "J131000003"
    test.online_test_project = "冷态电阻"
    test.standard = "1"
    test.test_data = "2"
    test.test_result = "合格"
    test.test_time = datetime(2026, 6, 1, 11, 59, 59, tzinfo=timezone.utc)

    records = build_content_records(
        config=_config(),
        lines=[line],
        tests_by_line={1: [test]},
        submit_at=submit_at,
    )
    assert len(records) == 1
    assert records[0]["otherProject"][0]["testTime"]
    assert records[0]["uniqueCode"] == "1"
    assert records[0]["qrCode"].startswith("http://s.i-oid.org/q?m=MA.1")