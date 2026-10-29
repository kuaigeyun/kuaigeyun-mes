from decimal import Decimal

import pytest

from apps.kuaizhizao.services.over_report_rules import (
    OVER_REPORT_NONE,
    clamp_over_report_value_for_mode,
    max_completed_quantity_for_plan,
    remaining_completed_headroom,
    validate_over_report_value_for_mode,
)


def test_max_completed_none_is_plan_only():
    assert max_completed_quantity_for_plan(Decimal("200"), OVER_REPORT_NONE, Decimal("0")) == Decimal(
        "200"
    )


def test_max_completed_fixed_adds_extra():
    cap = max_completed_quantity_for_plan(Decimal("200"), "fixed", Decimal("10"))
    assert cap == Decimal("210")


def test_remaining_headroom_blocks_makeup_bypass():
    """不允许超报时：已报满计划后不可再借「合格缺口补报」突破累计完成上限。"""
    headroom = remaining_completed_headroom(
        Decimal("200"),
        Decimal("200"),
        OVER_REPORT_NONE,
        Decimal("0"),
    )
    assert headroom == Decimal("0")


def test_remaining_headroom_allows_up_to_cap():
    headroom = remaining_completed_headroom(
        Decimal("200"),
        Decimal("150"),
        OVER_REPORT_NONE,
        Decimal("0"),
    )
    assert headroom == Decimal("50")


def test_first_operation_material_incoming_includes_fixed_over_report():
    from types import SimpleNamespace

    from apps.kuaizhizao.services.over_report_rules import first_operation_material_incoming

    op = SimpleNamespace(over_report_mode="fixed", over_report_value=Decimal("1000"))
    assert first_operation_material_incoming(Decimal("1000"), op) == Decimal("2000")


def test_first_operation_material_incoming_none_stays_plan():
    from types import SimpleNamespace

    from apps.kuaizhizao.services.over_report_rules import first_operation_material_incoming

    op = SimpleNamespace(over_report_mode="none", over_report_value=Decimal("1000"))
    assert first_operation_material_incoming(Decimal("1000"), op) == Decimal("1000")


def test_clamp_percent_caps_misentered_10000():
    assert clamp_over_report_value_for_mode("percent", Decimal("10000")) == Decimal("100")


def test_validate_percent_rejects_over_100():
    with pytest.raises(ValueError, match="0–100"):
        validate_over_report_value_for_mode("percent", Decimal("10000"))


def test_validate_fixed_allows_large_extra():
    assert validate_over_report_value_for_mode("fixed", Decimal("10000")) == Decimal("10000")
