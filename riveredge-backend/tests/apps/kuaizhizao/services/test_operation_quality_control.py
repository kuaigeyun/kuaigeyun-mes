"""工序质检要求：首件 / 巡检的规范结构、频次取值范围与路线步骤落章。"""

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.services import operation_quality_control as qc


def test_default_quality_control_is_all_off_without_dangling_plan():
    default = qc.default_quality_control()

    assert default["fai"] == {"enabled": False, "plan_id": None}
    assert default["patrol"]["enabled"] is False
    assert default["patrol"]["plan_id"] is None
    assert default["patrol"]["frequency"] == {
        "type": "interval_hours",
        "interval_hours": 2,
        "times_per_shift": 2,
    }


def test_normalize_keeps_enabled_blocks_and_drops_plan_when_disabled():
    normalized = qc.normalize_quality_control(
        {
            "fai": {"enabled": True, "plan_id": "12", "extra": "ignored"},
            "patrol": {"enabled": False, "plan_id": 5, "frequency": {"type": "per_shift", "times_per_shift": 3}},
        }
    )

    assert normalized["fai"] == {"enabled": True, "plan_id": 12}
    assert normalized["patrol"]["plan_id"] is None
    assert normalized["patrol"]["frequency"] == {
        "type": "per_shift",
        "interval_hours": 2,
        "times_per_shift": 3,
    }
    assert "extra" not in normalized["fai"]
    assert qc.quality_control_plan_bindings(normalized) == [("fai", 12)]


def test_normalize_frequency_clamps_to_ranges():
    frequency = qc.normalize_patrol_frequency(
        {"type": "hourly", "interval_hours": 100, "times_per_shift": 40}
    )

    assert frequency == {"type": "interval_hours", "interval_hours": 24, "times_per_shift": 12}
    # 认不出的频次类型、非正数都按默认值
    fallback = qc.normalize_patrol_frequency({"type": "hourly", "interval_hours": 0, "times_per_shift": -1})
    assert fallback == qc.default_patrol_frequency()
    assert qc.patrol_interval_label({"patrol": {"enabled": True, "frequency": frequency}}) == "每 24 小时"
    assert (
        qc.patrol_interval_label({"patrol": {"enabled": True, "frequency": {"type": "per_shift", "times_per_shift": 4}}})
        == "每班 4 次"
    )


def test_normalize_tolerates_junk_sources():
    assert qc.normalize_quality_control(None) == qc.default_quality_control()
    assert qc.normalize_quality_control({"fai": "yes", "patrol": [1]}) == qc.default_quality_control()
    assert qc.normalize_quality_control({"fai": {"enabled": True, "plan_id": -3}})["fai"]["plan_id"] is None


def test_route_step_quality_control_prefers_explicit_step_then_master():
    master = SimpleNamespace(
        quality_control={"fai": {"enabled": True, "plan_id": 3}, "patrol": {"enabled": False}}
    )

    assert qc.parse_route_step_quality_control(None, operation=master)["fai"] == {
        "enabled": True,
        "plan_id": 3,
    }
    assert qc.parse_route_step_quality_control({"ipqc": {"mode": "simple"}}, operation=master)["fai"] == {
        "enabled": True,
        "plan_id": 3,
    }
    step_override = qc.parse_route_step_quality_control(
        {"qualityControl": {"fai": {"enabled": False}}}, operation=master
    )
    assert step_override["fai"]["enabled"] is False
    # 步骤显式写了要求、但没写巡检：按步骤的来（全关），不回落主数据
    assert step_override["patrol"]["enabled"] is False
    # 路线步骤显式关掉首件时，取不到工序主数据也算关闭
    assert qc.parse_route_step_quality_control({"quality_control": {}}, operation=None) == qc.default_quality_control()


def test_first_article_sample_quantity_positive_numbers_only():
    assert qc.resolve_first_article_sample_quantity(3) == Decimal("3")
    assert qc.resolve_first_article_sample_quantity("0.5") == Decimal("0.5")
    assert qc.resolve_first_article_sample_quantity(None) == Decimal("1")
    assert qc.resolve_first_article_sample_quantity(0) == Decimal("1")
    assert qc.resolve_first_article_sample_quantity("-2") == Decimal("1")
    assert qc.resolve_first_article_sample_quantity("abc") == Decimal("1")
