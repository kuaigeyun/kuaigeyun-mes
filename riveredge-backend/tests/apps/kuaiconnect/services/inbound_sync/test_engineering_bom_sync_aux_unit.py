"""工程 BOM 外部同步：子件行用量归一（非严格模式）。"""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.kuaiconnect.services.inbound_sync.engineering_bom_sync_service import (
    EngineeringBomSyncService,
)

D = Decimal
MODULE = "apps.kuaiconnect.services.inbound_sync.engineering_bom_sync_service"
BOX_UNITS = {
    "units": [{"unit": "箱", "conversionType": "fixed", "numerator": 12, "denominator": 1}],
    "scenarios": {"production": "箱"},
}


def _material(mid, code, *, base_unit="个", units=None):
    return SimpleNamespace(id=mid, main_code=code, code=code, base_unit=base_unit, units=units)


@pytest.mark.asyncio
async def test_sync_converts_fixed_aux_unit_and_passes_unknown_unit_through():
    parent = _material(10, "P001")
    boxed = _material(20, "C001", units=BOX_UNITS)
    created = []

    async def fake_create(**kwargs):
        created.append(kwargs)
        return SimpleNamespace(id=len(created))

    bom_cls = MagicMock()
    bom_cls.filter.return_value.first = AsyncMock(return_value=None)
    bom_cls.create = fake_create
    material_cls = MagicMock()
    material_cls.filter.return_value.all = AsyncMock(return_value=[parent, boxed])

    with patch(f"{MODULE}.Material", material_cls), patch(f"{MODULE}.BOM", bom_cls), \
         patch(f"{MODULE}.mark_external_sync_record", new=AsyncMock()):
        result = await EngineeringBomSyncService()._upsert_bom_lines(
            1,
            None,
            [
                # 外部单位是子件固定副单位：折成主单位数量并记快照
                {"parent_code": "P001", "component_code": "C001", "quantity": "1", "unit": "箱"},
                # 认不出的单位文字：按主数量原样落库（历史行为）
                {"parent_code": "P001", "component_code": "C001", "quantity": "2", "unit": "件"},
                # 没给单位：补子件主单位，并按默认固定副单位推导快照
                {"parent_code": "P001", "component_code": "C001", "quantity": "24"},
            ],
            "component_code",
        )

    assert (result.created, result.updated, result.failed) == (3, 0, 0)
    assert (created[0]["quantity"], created[0]["unit"]) == (D("12.0000"), "个")
    assert (created[0]["aux_quantity"], created[0]["aux_unit"], created[0]["unit_conversion_rate"]) == (
        D("1.0000"), "箱", D("12.00000000"),
    )
    assert (created[1]["quantity"], created[1]["unit"]) == (D("2.0000"), "件")
    assert (created[1]["aux_quantity"], created[1]["aux_unit"], created[1]["unit_conversion_rate"]) == (None, None, None)
    assert (created[2]["quantity"], created[2]["unit"]) == (D("24.0000"), "个")
    assert (created[2]["aux_quantity"], created[2]["aux_unit"]) == (D("2.0000"), "箱")


@pytest.mark.asyncio
async def test_sync_update_writes_snapshot_and_keeps_other_fields():
    parent = _material(10, "P001")
    boxed = _material(20, "C001", units=BOX_UNITS)
    existing = SimpleNamespace(
        quantity=D("24.0000"), base_quantity=D("1"), waste_rate=D("0"), is_required=True, unit="个",
        aux_quantity=None, aux_unit=None, unit_conversion_rate=None, bom_code=None, bom_name=None,
        save=AsyncMock(),
    )
    bom_cls = MagicMock()
    bom_cls.filter.return_value.first = AsyncMock(return_value=existing)
    material_cls = MagicMock()
    material_cls.filter.return_value.all = AsyncMock(return_value=[parent, boxed])

    with patch(f"{MODULE}.Material", material_cls), patch(f"{MODULE}.BOM", bom_cls), \
         patch(f"{MODULE}.mark_external_sync_record", new=AsyncMock()):
        result = await EngineeringBomSyncService()._upsert_bom_lines(
            1,
            None,
            [{"parent_code": "P001", "component_code": "C001", "quantity": "24", "waste_rate": "3"}],
            "component_code",
        )

    assert (result.created, result.updated, result.failed) == (0, 1, 0)
    assert (existing.quantity, existing.unit) == (D("24.0000"), "个")
    assert (existing.aux_quantity, existing.aux_unit, existing.unit_conversion_rate) == (
        D("2.0000"), "箱", D("12.00000000"),
    )
    # 归一以外的字段照旧同步
    assert (existing.waste_rate, existing.is_required) == (D("3"), True)
    existing.save.assert_awaited_once()
