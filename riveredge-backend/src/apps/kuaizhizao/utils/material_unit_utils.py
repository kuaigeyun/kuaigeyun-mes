"""
物料多单位：场景单位解析与基础单位换算。

约定：业务单据数量落库使用基础单位。工单计划数量只展示物料基础单位，不读 units.scenarios。
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, Optional

from apps.master_data.constants.material_conversion_type import is_floating_aux_unit_row

MaterialScenario = str  # purchase | sale | production | inventory


def _decimal(value: Any) -> Decimal:
    try:
        return Decimal(str(value or 0))
    except Exception:
        return Decimal("0")


def _parse_material_units_cfg(units_cfg: Any) -> Optional[Dict[str, Any]]:
    """规范化物料 units（dict / JSON 字符串）；非法则 None。"""
    if isinstance(units_cfg, str):
        text = units_cfg.strip()
        if not text:
            return None
        try:
            import json

            units_cfg = json.loads(text)
        except Exception:
            return None
    if isinstance(units_cfg, dict):
        return units_cfg
    return None


def _allowed_inventory_units(base_unit: str, units_cfg: Optional[Dict[str, Any]]) -> set[str]:
    """与 validate_material_inventory_unit 一致：基础单位 + 固定换算副单位。"""
    allowed = {base_unit} if base_unit else set()
    if not units_cfg:
        return allowed
    for row in units_cfg.get("units") or []:
        if not isinstance(row, dict):
            continue
        name = str(row.get("unit") or "").strip()
        if not name or is_floating_aux_unit_row(row):
            continue
        allowed.add(name)
    return allowed


def resolve_material_inventory_unit(material: Any) -> str:
    """库存单位（金蝶 FStockUnit）；缺省等于基础单位。"""
    base_unit = str(getattr(material, "base_unit", None) or "").strip()
    units_cfg = _parse_material_units_cfg(getattr(material, "units", None))
    allowed = _allowed_inventory_units(base_unit, units_cfg)

    inv = str(getattr(material, "inventory_unit", None) or "").strip()
    if inv and (not base_unit or inv == base_unit or inv in allowed):
        return inv

    if units_cfg:
        scenarios = units_cfg.get("scenarios") or {}
        if isinstance(scenarios, dict):
            mapped = scenarios.get("inventory")
            if mapped is not None and str(mapped).strip():
                unit = str(mapped).strip()
                if unit in allowed:
                    return unit
    return base_unit


def resolve_material_scenario_unit(material: Any, scenario: MaterialScenario) -> str:
    """解析物料在指定场景下的单位；未配置或映射已失效时回退基础单位。"""
    base_unit = str(getattr(material, "base_unit", None) or "").strip()
    if scenario == "inventory":
        return resolve_material_inventory_unit(material)

    units_cfg = _parse_material_units_cfg(getattr(material, "units", None))
    if not units_cfg:
        return base_unit

    aux_units = units_cfg.get("units") or []
    # 无辅助单位时场景映射 UI 不可见，残留 production 不得覆盖基础单位
    if not isinstance(aux_units, list) or len(aux_units) == 0:
        return base_unit

    scenarios = units_cfg.get("scenarios") or {}
    if not isinstance(scenarios, dict):
        return base_unit
    mapped = scenarios.get(scenario)
    if mapped is None or not str(mapped).strip():
        return base_unit
    unit = str(mapped).strip()
    allowed = {base_unit} if base_unit else set()
    for row in aux_units:
        if isinstance(row, dict):
            name = str(row.get("unit") or "").strip()
            if name:
                allowed.add(name)
    if unit in allowed:
        return unit
    return base_unit


def resolve_unit_to_base_factor(
    material: Any,
    unit_name: Optional[str],
    *,
    line_conversion_rate: Any = None,
) -> Optional[Decimal]:
    """
    业务单位 -> 主单位换算因子。

    1 个业务单位 = factor × 1 个主单位（与物料表单分子/分母一致）。
    无固定换算的副单位须传入 line_conversion_rate；否则返回 None。
    """
    if line_conversion_rate is not None:
        rate = _decimal(line_conversion_rate)
        if rate > 0:
            return rate

    if not unit_name:
        return Decimal("1")
    base_unit = str(getattr(material, "base_unit", None) or "").strip()
    target = str(unit_name).strip()
    if not target or not base_unit or target == base_unit:
        return Decimal("1")

    units_cfg = _parse_material_units_cfg(getattr(material, "units", None))
    if not units_cfg:
        return Decimal("1")
    units = units_cfg.get("units")
    if not isinstance(units, list):
        return Decimal("1")

    for unit_cfg in units:
        if not isinstance(unit_cfg, dict):
            continue
        if str(unit_cfg.get("unit", "")).strip() != target:
            continue
        if is_floating_aux_unit_row(unit_cfg):
            return None
        try:
            numerator = _decimal(unit_cfg.get("numerator", 1) or 1)
            denominator = _decimal(unit_cfg.get("denominator", 1) or 1)
            if numerator <= 0 or denominator <= 0:
                return None
            return numerator / denominator
        except Exception:
            return None
    return Decimal("1")


def convert_to_base_quantity(
    material: Any,
    quantity: Any,
    *,
    from_unit: Optional[str] = None,
    line_conversion_rate: Any = None,
) -> Decimal:
    qty = _decimal(quantity)
    if qty <= 0:
        return qty
    unit_name = from_unit or resolve_material_scenario_unit(material, "production")
    factor = resolve_unit_to_base_factor(
        material,
        unit_name,
        line_conversion_rate=line_conversion_rate,
    )
    if factor is None or factor <= 0:
        from infra.exceptions.exceptions import ValidationError

        raise ValidationError(
            f"副单位「{unit_name}」为无固定换算，须提供行换算率后再折算主单位数量"
        )
    return qty * factor


def convert_unit_price_to_base(
    material: Any,
    price: Any,
    *,
    from_unit: Optional[str] = None,
) -> Decimal:
    """
    业务单位单价 → 基础单位单价。

    库存数量与批次余额按基础单位汇总；defaults / 采购价 / 入库行单价常按采购或行单位维护。
    """
    unit_price = _decimal(price)
    if unit_price <= 0:
        return Decimal("0")
    unit_name = from_unit or resolve_material_scenario_unit(material, "purchase")
    factor = resolve_unit_to_base_factor(material, unit_name)
    if factor is None or factor <= 0 or factor == Decimal("1"):
        return unit_price
    return unit_price / factor


def convert_purchase_unit_price_to_base(material: Any, price: Any) -> Decimal:
    """物料 defaults / source_config 采购价换算为基础单位单价。"""
    return convert_unit_price_to_base(material, price)


def convert_from_base_quantity(
    material: Any,
    base_quantity: Any,
    *,
    to_unit: Optional[str] = None,
) -> Decimal:
    qty = _decimal(base_quantity)
    if qty <= 0:
        return qty
    unit_name = to_unit or resolve_material_scenario_unit(material, "production")
    base_unit = str(getattr(material, "base_unit", None) or "").strip()
    if not unit_name or unit_name == base_unit:
        return qty
    factor = resolve_unit_to_base_factor(material, unit_name)
    if factor is None or factor <= 0:
        return qty
    return qty / factor


def build_work_order_unit_fields(material: Any, wo: Any) -> Dict[str, Any]:
    """工单数量按物料基础单位原样展示，不读 scenarios.production。"""
    if not material:
        return {}

    base_unit = str(getattr(material, "base_unit", None) or "").strip()

    def _raw(field: str) -> Optional[Decimal]:
        raw = getattr(wo, field, None)
        if raw is None:
            return None
        return _decimal(raw)

    out: Dict[str, Any] = {
        "base_unit": base_unit or None,
        "product_unit": base_unit or None,
        "unit_to_base_factor": 1.0,
    }
    for src, dst in (
        ("quantity", "display_quantity"),
        ("split_remaining_quantity", "display_split_remaining_quantity"),
        ("completed_quantity", "display_completed_quantity"),
        ("qualified_quantity", "display_qualified_quantity"),
        ("unqualified_quantity", "display_unqualified_quantity"),
    ):
        val = _raw(src)
        if val is not None:
            out[dst] = val
    return out


async def resolve_work_order_product_unit(tenant_id: int, work_order: Any) -> str:
    """工单产品单位：物料基础单位名称（与 API product_unit 一致；工单 ORM 无 product_unit 字段）。"""
    default = "件"
    product_id = getattr(work_order, "product_id", None)
    if product_id is None:
        return default
    from apps.master_data.models.material import Material
    from apps.master_data.services.sync_association_service import material_snapshot_unit_name

    material = await Material.get_or_none(
        tenant_id=tenant_id,
        id=int(product_id),
        deleted_at__isnull=True,
    )
    if not material:
        return default
    unit = str(await material_snapshot_unit_name(tenant_id, material) or "").strip()
    return unit or default
