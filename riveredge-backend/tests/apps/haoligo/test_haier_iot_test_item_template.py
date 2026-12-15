"""检测项模板行归一化。"""

import pytest

from apps.haoligo.services.haier_iot.test_item_template_service import _normalize_template_lines
from infra.exceptions.exceptions import ValidationError


def test_normalize_template_lines_sorts_and_trims():
    lines = _normalize_template_lines(
        [
            {
                "sort_order": 20,
                "online_test_project_code": " J2 ",
                "online_test_project": "项2",
                "value_kind": "device",
                "skip_when_dash": False,
            },
            {
                "sort_order": 10,
                "online_test_project_code": "J1",
                "online_test_project": "项1",
            },
        ]
    )
    assert len(lines) == 2
    assert lines[0]["online_test_project_code"] == "J1"
    assert lines[1]["online_test_project_code"] == "J2"


def test_normalize_template_lines_requires_code():
    with pytest.raises(ValidationError):
        _normalize_template_lines([{"online_test_project": "无编码"}])