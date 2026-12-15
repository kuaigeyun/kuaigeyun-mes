"""BOM 子件行用量归一：行单位形态 / 双数量形态 → 主单位用量 + 副数量快照。"""

from __future__ import annotations

import json
from decimal import Decimal
from types import SimpleNamespace

import pytest

from apps.master_data.services.bom_line_quantities import (
    BomLineQuantities,
    resolve_bom_default_aux_unit,
    resolve_bom_line_quantities,
)
from infra.exceptions.exceptions import ValidationError


def _units(*rows, production=None):
    return {
        "units": list(rows),
        "scenarios": {"production": production} if production else {},
    }


def _row(unit, numerator=1, denominator=1, conversion="fixed"):
    return {
        "unit": unit,
        "conversionType": conversion,
        "numerator": numerator,
        "denominator": denominator,
    }


def _component(units=None, base_unit="个"):
    return SimpleNamespace(
        id=20,
        main_code="C001",
        code="C001",
        name="螺丝",
        base_unit=base_unit,
        units=units,
    )


BOX = _units(_row("箱", 12, 1), production="箱")
BOX_AND_KG = _units(
    _row("箱", 12, 1),
    _row("kg", 1, 50),
    _row("托", conversion="floating"),
)
D = Decimal


def test_no_component_passes_through():
    result = resolve_bom_line_quantities(None, quantity="3", unit="箱", aux_quantity="1")
    assert result == BomLineQuantities(D("3.0000"), "箱", D("1.0000"), None, None)
    assert result.as_write_fields() == {
        "quantity": D("3.0000"),
        "unit": "箱",
        "aux_quantity": D("1.0000"),
        "aux_unit": None,
        "unit_conversion_rate": None,
    }


def test_component_without_base_unit_passes_through():
    component = _component(BOX, base_unit="")
    result = resolve_bom_line_quantities(component, quantity=3, unit="箱")
    assert result.unit == "箱"
    assert result.quantity == D("3.0000")
    assert result.aux_quantity is None


def test_blank_unit_fills_base_unit_without_aux():
    result = resolve_bom_line_quantities(_component(), quantity=5, unit=None)
    assert result == BomLineQuantities(D("5.0000"), "个", None, None, None)


def test_blank_unit_derives_default_aux_snapshot():
    result = resolve_bom_line_quantities(_component(BOX), quantity=24, unit="  ")
    assert result == BomLineQuantities(D("24.0000"), "个", D("2.0000"), "箱", D("12.00000000"))


def test_base_unit_matches_case_insensitively_and_is_canonicalized():
    result = resolve_bom_line_quantities(_component(base_unit="kg"), quantity="1.5", unit="KG")
    assert result == BomLineQuantities(D("1.5000"), "kg", None, None, None)


def test_fixed_aux_line_unit_converts_to_base_and_snapshots():
    result = resolve_bom_line_quantities(_component(BOX), quantity="1", unit="箱")
    assert result == BomLineQuantities(D("12.0000"), "个", D("1.0000"), "箱", D("12.00000000"))


def test_fixed_aux_line_unit_matches_case_insensitively():
    result = resolve_bom_line_quantities(_component(BOX_AND_KG), quantity="2", unit="KG")
    assert result == BomLineQuantities(D("0.0400"), "个", D("2.0000"), "kg", D("0.02000000"))


def test_fixed_aux_line_unit_rounds_quantity_to_four_places():
    result = resolve_bom_line_quantities(_component(BOX), quantity="0.33335", unit="箱")
    assert result.quantity == D("4.0002")


def test_fixed_aux_line_unit_conversion_to_zero_is_rejected():
    with pytest.raises(ValidationError) as exc:
        resolve_bom_line_quantities(
            _component(_units(_row("箱", 1, 100000))),
            quantity="0.0001",
            unit="箱",
        )
    assert "折算主单位后为 0" in str(exc.value)


def test_dual_quantity_fixed_aux_is_derived_from_base_quantity():
    # 固定换算：副数量由主数量推导，传入的副数量与行换算率不参与
    result = resolve_bom_line_quantities(
        _component(BOX),
        quantity=36,
        unit="个",
        aux_quantity=99,
        aux_unit="箱",
        unit_conversion_rate=5,
    )
    assert result == BomLineQuantities(D("36.0000"), "个", D("3.0000"), "箱", D("12.00000000"))


def test_dual_quantity_fixed_aux_rounds_aux_to_six_places():
    result = resolve_bom_line_quantities(
        _component(BOX),
        quantity="0.5",
        aux_unit="箱",
    )
    assert result.aux_quantity == D("0.041667")


def test_gram_usage_keeps_kilogram_five_decimals():
    grams = _units(_row("克", 1, 1000))
    result = resolve_bom_line_quantities(
        _component(grams, base_unit="公斤"),
        quantity="1.04",
        unit="克",
    )
    assert result.quantity == D("0.00104")
    assert result.unit == "公斤"
    assert result.aux_quantity == D("1.04")
    assert result.aux_unit == "克"


def test_dual_quantity_fixed_aux_too_small_drops_snapshot():
    result = resolve_bom_line_quantities(
        _component(_units(_row("箱", 100000, 1))),
        quantity="0.0001",
        aux_unit="箱",
    )
    assert result == BomLineQuantities(D("0.0001"), "个", None, None, None)


def test_dual_quantity_floating_derives_line_rate():
    result = resolve_bom_line_quantities(
        _component(BOX_AND_KG),
        quantity="25",
        aux_quantity="10",
        aux_unit="托",
    )
    assert result == BomLineQuantities(D("25.0000"), "个", D("10.0000"), "托", D("2.50000000"))


def test_dual_quantity_floating_rate_is_quantized_to_eight_places():
    result = resolve_bom_line_quantities(
        _component(BOX_AND_KG),
        quantity="10",
        aux_quantity="3",
        aux_unit="托",
    )
    assert result.unit_conversion_rate == D("3.33333333")


def test_dual_quantity_floating_with_line_rate_only_derives_aux():
    result = resolve_bom_line_quantities(
        _component(BOX_AND_KG),
        quantity="25",
        aux_unit="托",
        unit_conversion_rate="2.5",
    )
    assert result == BomLineQuantities(D("25.0000"), "个", D("10.0000"), "托", D("2.50000000"))


def test_dual_quantity_floating_without_aux_or_rate_records_no_snapshot():
    # 指定了浮动副单位但没录副数量：不报错，也不记快照
    result = resolve_bom_line_quantities(_component(BOX_AND_KG), quantity=25, aux_unit="托")
    assert result == BomLineQuantities(D("25.0000"), "个", None, None, None)


def test_floating_aux_quantity_zero_is_treated_as_not_entered():
    result = resolve_bom_line_quantities(
        _component(BOX_AND_KG), quantity=25, aux_unit="托", aux_quantity="0"
    )
    assert result == BomLineQuantities(D("25.0000"), "个", None, None, None)


def test_explicit_fixed_aux_is_used_over_default():
    result = resolve_bom_line_quantities(
        _component(BOX), quantity=6, aux_unit="箱"
    )
    assert result == BomLineQuantities(D("6.0000"), "个", D("0.5000"), "箱", D("12.00000000"))


def test_aux_unit_equal_to_base_unit_is_ignored():
    result = resolve_bom_line_quantities(_component(BOX), quantity=12, aux_unit="个")
    assert result == BomLineQuantities(D("12.0000"), "个", D("1.0000"), "箱", D("12.00000000"))


def test_aux_quantity_without_aux_unit_uses_default_fixed_aux():
    result = resolve_bom_line_quantities(_component(BOX), quantity=12, aux_quantity="1")
    assert result == BomLineQuantities(D("12.0000"), "个", D("1.0000"), "箱", D("12.00000000"))


def test_aux_quantity_without_fixed_aux_is_rejected():
    with pytest.raises(ValidationError) as exc:
        resolve_bom_line_quantities(_component(), quantity=12, aux_quantity="1")
    assert "未配置固定换算的副单位" in str(exc.value)


def test_unknown_aux_unit_is_rejected():
    with pytest.raises(ValidationError) as exc:
        resolve_bom_line_quantities(_component(BOX), quantity=12, aux_unit="托盘")
    assert "不是有效副单位" in str(exc.value)


def test_floating_aux_line_unit_is_rejected_in_strict_mode():
    with pytest.raises(ValidationError) as exc:
        resolve_bom_line_quantities(_component(BOX_AND_KG), quantity=2, unit="托")
    assert "无固定换算" in str(exc.value)


def test_unknown_unit_is_rejected_in_strict_mode():
    with pytest.raises(ValidationError) as exc:
        resolve_bom_line_quantities(_component(BOX), quantity=2, unit="件")
    message = str(exc.value)
    assert "子件 C001 的单位「件」不是有效单位" in message
    assert "有效单位：个、箱" in message


def test_non_strict_mode_passes_unrecognized_units_through():
    floating = resolve_bom_line_quantities(
        _component(BOX_AND_KG), quantity=2, unit="托", strict=False
    )
    assert floating == BomLineQuantities(D("2.0000"), "托", None, None, None)
    unknown = resolve_bom_line_quantities(_component(BOX), quantity=2, unit="件", strict=False)
    assert unknown == BomLineQuantities(D("2.0000"), "件", None, None, None)
    floating_dual = resolve_bom_line_quantities(
        _component(BOX_AND_KG), quantity=2, aux_unit="托", aux_quantity="5", strict=False
    )
    assert floating_dual == BomLineQuantities(D("2.0000"), "个", D("5.0000"), "托", D("0.40000000"))
    unknown_aux = resolve_bom_line_quantities(
        _component(BOX), quantity=2, aux_unit="托盘", strict=False
    )
    assert unknown_aux == BomLineQuantities(D("2.0000"), None, None, "托盘", None)


def test_non_strict_mode_still_converts_recognized_fixed_aux():
    line_unit = resolve_bom_line_quantities(_component(BOX), quantity=1, unit="箱", strict=False)
    assert line_unit == BomLineQuantities(D("12.0000"), "个", D("1.0000"), "箱", D("12.00000000"))
    base_unit = resolve_bom_line_quantities(_component(BOX), quantity=24, strict=False)
    assert base_unit == BomLineQuantities(D("24.0000"), "个", D("2.0000"), "箱", D("12.00000000"))


def test_units_stored_as_json_string_are_parsed():
    result = resolve_bom_line_quantities(
        _component(json.dumps(BOX, ensure_ascii=False)), quantity=1, unit="箱"
    )
    assert result.quantity == D("12.0000")
    assert result.aux_unit == "箱"


def test_default_aux_unit_is_first_fixed_when_production_scenario_unset():
    assert resolve_bom_default_aux_unit(_component(BOX_AND_KG))["unit"] == "箱"


def test_default_aux_unit_prefers_production_scenario_when_fixed():
    component = _component(_units(_row("箱", 12, 1), _row("kg", 1, 50), production="kg"))
    assert resolve_bom_default_aux_unit(component)["unit"] == "kg"


def test_default_aux_unit_skips_floating_and_base_named_rows():
    component = _component(_units(_row("个", 1, 1), _row("托", conversion="floating"), _row("箱", 12, 1)))
    row = resolve_bom_default_aux_unit(component)
    assert row["unit"] == "箱"


def test_default_aux_unit_is_none_without_fixed_aux():
    assert resolve_bom_default_aux_unit(_component()) is None
    assert resolve_bom_default_aux_unit(_component(_units(_row("托", conversion="floating")))) is None


def test_production_scenario_pointing_to_floating_falls_back_to_first_fixed():
    component = _component(_units(_row("托", conversion="floating"), _row("箱", 12, 1), production="托"))
    assert resolve_bom_default_aux_unit(component)["unit"] == "箱"
