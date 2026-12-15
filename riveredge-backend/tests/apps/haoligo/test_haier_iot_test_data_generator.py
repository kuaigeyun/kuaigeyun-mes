"""检测实测随机生成（标准要求范围内、合格）。"""

from apps.haoligo.services.haier_iot.test_data_generator import (
    HAIER_IOT_ORCHESTRATED_PLACEHOLDER,
    generate_qualified_test_data,
)


def test_dash_when_standard_not_configured():
    assert (
        generate_qualified_test_data(standard="", line_seed=1, project_code="J1")
        == HAIER_IOT_ORCHESTRATED_PLACEHOLDER
    )


def test_literal_standard_unchanged():
    assert generate_qualified_test_data(standard="OK", line_seed=1, project_code="J1") == "OK"


def test_numeric_range_within_bounds():
    value = generate_qualified_test_data(
        standard="181.000-208.000",
        line_seed=42,
        project_code="J31000003",
    )
    sample = float(value)
    assert 181.0 <= sample <= 208.0


def test_different_lines_get_different_samples():
    a = generate_qualified_test_data(
        standard="0.000-5.000",
        line_seed=1,
        project_code="J31000002",
    )
    b = generate_qualified_test_data(
        standard="0.000-5.000",
        line_seed=2,
        project_code="J31000002",
    )
    assert float(a) <= 5.0
    assert float(b) <= 5.0
    assert a != b