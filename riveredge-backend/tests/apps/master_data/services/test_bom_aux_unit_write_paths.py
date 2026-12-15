"""BOM 子件行副单位：写入口归一、读出口字段完整性的服务级单测。"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.master_data.schemas.material_schemas import (
    BOMBatchCreate,
    BOMBatchImport,
    BOMRelationImportRequest,
    BOMResponse,
    BOMUpdate,
    BOMVersionCreate,
)
from apps.master_data.services.material_code_service import MaterialCodeService
from apps.master_data.services.material_service import (
    MaterialService,
    _bom_response_payload,
)
from infra.exceptions.exceptions import ValidationError

D = Decimal
NOW = datetime(2026, 12, 9, 12, 0, 0)
MODULE = "apps.master_data.services.material_service"
BOX_UNITS = {
    "units": [{"unit": "箱", "conversionType": "fixed", "numerator": 12, "denominator": 1}],
    "scenarios": {"production": "箱"},
}
FLOAT_UNITS = {"units": [{"unit": "托", "conversionType": "floating"}], "scenarios": {}}


def _material(mid, code, name, *, base_unit="个", units=None, source_type="Buy"):
    return SimpleNamespace(
        id=mid, main_code=code, code=code, name=name, base_unit=base_unit, units=units,
        source_type=source_type,
    )


def _row(**overrides):
    fields = dict(
        id=1, uuid="uuid-1", tenant_id=1, material_id=10, component_id=20,
        install_position=None, material_warehouse_id=None, manufacturing_department_id=None,
        attachments=None, warehouse_id=None, is_outsource=False,
        quantity=D("12"), base_quantity=D("1"), unit="个",
        aux_quantity=None, aux_unit=None, unit_conversion_rate=None,
        waste_rate=D("0"), is_required=True, issue_method="pick", level=1, path="10/20",
        version="1.0", bom_code="BOM-001", bom_name=None, is_default=False,
        effective_date=None, expiry_date=None, is_obsolete=False, obsoleted_at=None,
        obsolete_reason=None, approval_status="draft", approved_by=None, approved_at=None,
        approval_comment=None, is_alternative=False, alternative_group_id=None, priority=0,
        is_configurable=False, configurable_group_id=None, is_default_configurable=False,
        description=None, remark=None, is_active=True, created_at=NOW, updated_at=NOW,
        created_by=None, created_by_name=None, updated_by=None, updated_by_name=None,
        deleted_at=None,
    )
    fields.update(overrides)
    return SimpleNamespace(save=AsyncMock(), **fields)


def _qs(**kwargs):
    qs = MagicMock()
    qs.first = AsyncMock(return_value=kwargs.get("first"))
    qs.all = AsyncMock(return_value=kwargs.get("all", []))
    qs.exists = AsyncMock(return_value=kwargs.get("exists", False))
    qs.update = AsyncMock()
    qs.values_list = AsyncMock(return_value=[])
    for chained in ("filter", "offset", "limit", "order_by", "prefetch_related", "exclude", "distinct"):
        getattr(qs, chained).return_value = qs
    return qs


@asynccontextmanager
async def _no_tx():
    yield


class _Recorder:
    """替身 BOM.create：记下入参并返回可被 BOMResponse 校验的对象。"""

    def __init__(self):
        self.created = []

    async def create(self, **kwargs):
        self.created.append(kwargs)
        body = {**kwargs, "id": len(self.created), "uuid": f"u{len(self.created)}"}
        body.setdefault("created_at", NOW)
        body.setdefault("updated_at", NOW)
        return BOMResponse.model_validate(body)


def _patch_bom_class(recorder):
    bom_cls = MagicMock()
    bom_cls.filter.return_value = _qs()
    bom_cls.create = recorder.create
    return bom_cls


# ---------- 读出口 ----------


def test_bom_response_payload_covers_every_response_field():
    row = _row(
        install_position="A1", warehouse_id=5, is_outsource=True, unit=" 个 ", base_quantity=None,
        waste_rate=None, issue_method="backflush", version="", approval_status="DRAFT",
        is_configurable=True, configurable_group_id=7, is_default_configurable=True,
        aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"),
    )
    payload = _bom_response_payload(row)
    assert set(payload) >= set(BOMResponse.model_fields)
    resp = BOMResponse.model_validate(payload)
    assert (resp.aux_quantity, resp.aux_unit, resp.unit_conversion_rate) == (D("1"), "箱", D("12"))
    # 手抄 dict 时代漏掉的字段
    assert resp.warehouse_id == 5
    assert resp.is_outsource is True
    assert resp.install_position == "A1"
    assert resp.issue_method == "backflush"
    assert resp.is_default_configurable is True
    assert resp.manufacturing_department_id is None
    # 既有归一不变
    assert resp.unit == "个"
    assert resp.base_quantity == D("1")
    assert resp.waste_rate == D("0")
    assert resp.version == "1.0"
    assert resp.approval_status == "draft"


@pytest.mark.asyncio
async def test_list_bom_and_batch_items_return_aux_and_line_fields():
    row = _row(aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"), warehouse_id=7,
               is_outsource=True, issue_method="backflush")
    with patch(f"{MODULE}.BOM") as bom_cls:
        bom_cls.filter.return_value = _qs(all=[row])
        listed = await MaterialService.list_bom(1)
        batched = await MaterialService.list_bom_items_by_materials_batch(
            1, [{"material_id": 10, "version": "1.0"}]
        )
    for resp in [listed[0], batched["10|1.0"][0]]:
        assert (resp.quantity, resp.unit, resp.aux_quantity, resp.aux_unit) == (D("12"), "个", D("1"), "箱")
        assert resp.unit_conversion_rate == D("12")
        assert resp.warehouse_id == 7
        assert resp.is_outsource is True
        assert resp.issue_method == "backflush"


@pytest.mark.asyncio
async def test_bom_hierarchy_carries_aux_snapshot_and_line_flags():
    row = _row(
        component=_material(20, "C001", "螺丝", units=BOX_UNITS),
        aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"), warehouse_id=7,
        is_outsource=True, install_position="A1",
    )
    with patch(f"{MODULE}.BOM") as bom_cls, \
         patch(f"{MODULE}.Material.get", new=AsyncMock(return_value=_material(10, "P001", "成品"))):
        # 第一次 all() 是第一层（预加载结果）；之后是查子件自己的 BOM，请求版本与最新版本都没有
        bom_qs = _qs(first=None)
        bom_qs.all = AsyncMock(side_effect=[[row]] + [[]] * 10)
        bom_cls.filter.return_value = bom_qs
        hierarchy = await MaterialService.generate_bom_hierarchy(1, 10, version="1.0")
    item = hierarchy["items"][0]
    assert (item["quantity"], item["unit"], item["aux_quantity"], item["aux_unit"]) == (12.0, "个", 1.0, "箱")
    assert item["unit_conversion_rate"] == 12.0
    assert item["warehouse_id"] == 7
    assert item["is_outsource"] is True
    assert item["install_position"] == "A1"
    assert item["children"] == []


@pytest.mark.asyncio
async def test_where_used_and_compare_carry_aux_snapshot():
    row = _row(aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"))
    with patch(f"{MODULE}.BOM") as bom_cls, patch(f"{MODULE}.Material") as material_cls:
        bom_cls.filter.return_value = _qs(all=[row])
        material_cls.filter.return_value = _qs(
            first=_material(20, "C001", "螺丝"), all=[_material(10, "P001", "成品")]
        )
        used = await MaterialService.list_bom_where_used(1, 20)
        compared = await MaterialService.compare_bom_versions(
            1, 10, SimpleNamespace(version1="1.0", version2="2.0")
        )
    assert used["items"][0]["aux_quantity"] == 1.0
    assert used["items"][0]["aux_unit"] == "箱"
    assert used["items"][0]["version"] == "1.0"
    # 同一子件两个版本主数量相同、仅快照不同：不算修改
    assert compared["modified"] == []


def _print_rows(items):
    hierarchy = {"version": "1.0", "items": items}
    with patch.object(MaterialService, "generate_bom_hierarchy", new=AsyncMock(return_value=hierarchy)), \
         patch(f"{MODULE}.BOM.filter", return_value=_qs(first=_row())), \
         patch(f"{MODULE}.Material.filter", return_value=_qs(first=_material(10, "P001", "成品"))), \
         patch("core.models.print_template.PrintTemplate.filter") as template_filter:
        template_filter.return_value = _qs(exists=True)
        result = asyncio.run(MaterialService.print_engineering_bom(1, 10))
    return result["content"]


def test_print_engineering_bom_renders_aux_quantity_column():
    html = _print_rows([
        {"component_code": "C001", "component_name": "螺丝", "quantity": 12.0, "unit": "个",
         "aux_quantity": 1.0, "aux_unit": "箱", "waste_rate": 0.0, "children": []},
        {"component_code": "C002", "component_name": "垫片", "quantity": 5.0, "unit": "个",
         "aux_quantity": None, "aux_unit": None, "waste_rate": 0.0, "children": []},
    ])
    assert "<th>副数量</th>" in html
    assert "<td style='text-align:right'>1.0 箱</td>" in html
    assert "<td style='text-align:right'></td>" in html
    assert "colspan='7' style='text-align:center'>无明细" in _print_rows([])


# ---------- 写入口 ----------


def _batch(items, **extra):
    return BOMBatchCreate.model_validate(
        {"material_id": 10, "bom_code": "BOM-T1", "bom_name": "测试BOM", "items": items, **extra}
    )


@pytest.mark.asyncio
async def test_create_bom_batch_normalizes_both_entry_shapes():
    parent = _material(10, "P001", "成品", source_type="Make")
    boxed = _material(20, "C001", "螺丝", units=BOX_UNITS)
    plain = _material(21, "C002", "垫片")
    floating = _material(22, "C003", "原料", units=FLOAT_UNITS)
    data = _batch([
        {"component_id": 20, "quantity": "2", "unit": "箱"},
        {"component_id": 21, "quantity": "5"},
        {"component_id": 22, "quantity": "25", "aux_quantity": "10", "aux_unit": "托"},
    ])
    recorder = _Recorder()
    with patch(f"{MODULE}.Material.filter", return_value=_qs(first=parent, all=[boxed, plain, floating])), \
         patch.object(MaterialService, "_assert_bom_material_version_available", new=AsyncMock(return_value="1.0")), \
         patch.object(MaterialService, "detect_bom_cycle", new=AsyncMock(return_value=False)), \
         patch(f"{MODULE}.in_transaction", _no_tx), \
         patch(f"{MODULE}.BOM", _patch_bom_class(recorder)):
        result = await MaterialService.create_bom_batch(1, data)

    created = {c["component_id"]: c for c in recorder.created}
    assert (created[20]["quantity"], created[20]["unit"]) == (D("24.0000"), "个")
    assert (created[20]["aux_quantity"], created[20]["aux_unit"], created[20]["unit_conversion_rate"]) == (
        D("2.0000"), "箱", D("12.00000000"),
    )
    assert (created[21]["quantity"], created[21]["unit"]) == (D("5.0000"), "个")
    assert (created[21]["aux_quantity"], created[21]["aux_unit"], created[21]["unit_conversion_rate"]) == (None, None, None)
    assert (created[22]["quantity"], created[22]["aux_quantity"], created[22]["aux_unit"]) == (
        D("25.0000"), D("10.0000"), "托",
    )
    assert created[22]["unit_conversion_rate"] == D("2.50000000")
    assert [(r.quantity, r.aux_unit) for r in result] == [(D("24.0000"), "箱"), (D("5.0000"), None), (D("25.0000"), "托")]


@pytest.mark.asyncio
async def test_create_bom_batch_rejects_unknown_unit_before_writing():
    parent = _material(10, "P001", "成品", source_type="Make")
    boxed = _material(20, "C001", "螺丝", units=BOX_UNITS)
    data = _batch([
        {"component_id": 20, "quantity": "2", "unit": "件"},
        {"component_id": 21, "quantity": "5"},
    ])
    recorder = _Recorder()
    with patch(f"{MODULE}.Material.filter", return_value=_qs(first=parent, all=[boxed, _material(21, "C002", "垫片")])), \
         patch.object(MaterialService, "_assert_bom_material_version_available", new=AsyncMock(return_value="1.0")), \
         patch.object(MaterialService, "detect_bom_cycle", new=AsyncMock(return_value=False)), \
         patch(f"{MODULE}.in_transaction", _no_tx), \
         patch(f"{MODULE}.BOM", _patch_bom_class(recorder)):
        with pytest.raises(ValidationError, match="子件 C001 的单位「件」不是有效单位"):
            await MaterialService.create_bom_batch(1, data)
    assert recorder.created == []


@pytest.mark.asyncio
async def test_replace_bom_version_items_normalizes_and_keeps_line_flags():
    parent = _material(10, "P001", "成品", source_type="Make")
    boxed = _material(20, "C001", "螺丝", units=BOX_UNITS, source_type="Make")
    data = _batch([{"component_id": 20, "quantity": "1", "unit": "箱", "warehouse_id": 7,
                    "install_position": "A1", "is_outsource": True}], version="1.0")
    recorder = _Recorder()
    with patch(f"{MODULE}.Material.filter", return_value=_qs(first=parent, all=[boxed])), \
         patch.object(MaterialService, "detect_bom_cycle_detail", new=AsyncMock(return_value={"has_cycle": False})), \
         patch(f"{MODULE}.in_transaction", _no_tx), \
         patch(f"{MODULE}.BOM", _patch_bom_class(recorder)):
        await MaterialService.replace_bom_version_items(1, 10, "1.0", data)
    created = recorder.created[0]
    assert (created["quantity"], created["unit"], created["aux_quantity"], created["aux_unit"]) == (
        D("12.0000"), "个", D("1.0000"), "箱",
    )
    assert (created["warehouse_id"], created["install_position"], created["is_outsource"]) == (7, "A1", True)


@pytest.mark.asyncio
async def test_update_bom_recomputes_snapshot_when_quantity_changes():
    bom = _row(quantity=D("12"), aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"))
    boxed = _material(20, "C001", "螺丝", units=BOX_UNITS)
    with patch(f"{MODULE}.BOM.filter", return_value=_qs(first=bom)), \
         patch(f"{MODULE}.Material.filter", return_value=_qs(first=boxed)):
        result = await MaterialService.update_bom(1, "uuid-1", BOMUpdate.model_validate({"quantity": "36"}))
    assert (bom.quantity, bom.aux_quantity, bom.unit) == (D("36.0000"), D("3.0000"), "个")
    assert result.quantity == D("36.0000")
    assert result.aux_quantity == D("3.0000")
    bom.save.assert_awaited_once()


@pytest.mark.asyncio
async def test_update_bom_unrelated_field_leaves_quantities_alone():
    bom = _row(quantity=D("12"), aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"))
    material_filter = MagicMock(return_value=_qs(first=_material(20, "C001", "螺丝", units=BOX_UNITS)))
    with patch(f"{MODULE}.BOM.filter", return_value=_qs(first=bom)), \
         patch(f"{MODULE}.Material.filter", material_filter):
        await MaterialService.update_bom(1, "uuid-1", BOMUpdate.model_validate({"is_required": False}))
    material_filter.assert_not_called()
    assert (bom.quantity, bom.aux_quantity, bom.aux_unit) == (D("12"), D("1"), "箱")
    assert bom.is_required is False


@pytest.mark.asyncio
async def test_update_bom_legacy_unknown_unit_rejected_until_base_unit_is_sent():
    legacy = _row(unit="件")
    boxed = _material(20, "C001", "螺丝", units=BOX_UNITS)
    with patch(f"{MODULE}.BOM.filter", return_value=_qs(first=legacy)), \
         patch(f"{MODULE}.Material.filter", return_value=_qs(first=boxed)):
        with pytest.raises(ValidationError, match="不是有效单位"):
            await MaterialService.update_bom(1, "uuid-1", BOMUpdate.model_validate({"quantity": "3"}))
    legacy.save.assert_not_awaited()

    fixed = _row(unit="件")
    with patch(f"{MODULE}.BOM.filter", return_value=_qs(first=fixed)), \
         patch(f"{MODULE}.Material.filter", return_value=_qs(first=boxed)):
        await MaterialService.update_bom(1, "uuid-1", BOMUpdate.model_validate({"quantity": "3", "unit": "个"}))
    assert (fixed.quantity, fixed.unit, fixed.aux_quantity, fixed.aux_unit) == (D("3.0000"), "个", D("0.2500"), "箱")


class _FakeBOM:
    """替身 BOM 类：记下构造入参。"""

    def __init__(self, **kwargs):
        type(self).captured.append(kwargs)
        self.__dict__.update(kwargs)
        self.id = len(type(self).captured)
        self.uuid = f"new-{self.id}"
        self.created_at = NOW
        self.updated_at = NOW

    async def save(self):
        return self


@pytest.mark.asyncio
async def test_copy_bom_carries_aux_snapshot_and_line_flags():
    source = _row(id=5, uuid="uuid-5", warehouse_id=7, is_outsource=True, install_position="A1",
                  aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"))
    sibling = _row(id=6, uuid="uuid-6", component_id=21, warehouse_id=8, install_position="B2")
    source_qs = _qs(first=source, all=[source, sibling])
    _FakeBOM.captured = []
    _FakeBOM.filter = staticmethod(lambda *args, **kwargs: source_qs)
    with patch(f"{MODULE}.BOM", _FakeBOM), \
         patch.object(MaterialService, "_assert_bom_material_version_available", new=AsyncMock(return_value="1.1")), \
         patch(f"{MODULE}.Material.get", new=AsyncMock(return_value=_material(10, "P001", "成品"))), \
         patch(f"{MODULE}.CodeGenerationService.generate_code", new=AsyncMock(return_value="BOM-NEW")), \
         patch(f"{MODULE}.in_transaction", _no_tx):
        result = await MaterialService.copy_bom(1, "uuid-5")
    first, second = _FakeBOM.captured
    assert (first["version"], first["bom_code"]) == ("1.1", "BOM-NEW")
    assert (first["quantity"], first["unit"]) == (D("12"), "个")
    assert (first["aux_quantity"], first["aux_unit"], first["unit_conversion_rate"]) == (D("1"), "箱", D("12"))
    assert (first["warehouse_id"], first["is_outsource"], first["install_position"]) == (7, True, "A1")
    assert (second["warehouse_id"], second["install_position"]) == (8, "B2")
    assert (result.version, result.aux_unit, result.warehouse_id) == ("1.1", "箱", 7)


@pytest.mark.asyncio
async def test_create_bom_version_carries_aux_snapshot_and_line_flags():
    current = _row(id=5, version="1.0", warehouse_id=7, is_outsource=True, install_position="A1",
                   aux_quantity=D("1"), aux_unit="箱", unit_conversion_rate=D("12"))
    recorder = _Recorder()
    with patch(f"{MODULE}.BOM", _patch_bom_class(recorder)) as bom_cls, \
         patch.object(MaterialService, "_assert_bom_material_version_available", new=AsyncMock(return_value="2.0")), \
         patch(f"{MODULE}.in_transaction", _no_tx):
        bom_cls.filter.return_value = _qs(all=[current])
        result = await MaterialService.create_bom_version(1, 10, BOMVersionCreate.model_validate({"version": "2.0"}))
    created = recorder.created[0]
    assert created["version"] == "2.0"
    assert (created["quantity"], created["unit"]) == (D("12"), "个")
    assert (created["aux_quantity"], created["aux_unit"], created["unit_conversion_rate"]) == (D("1"), "箱", D("12"))
    assert (created["warehouse_id"], created["is_outsource"], created["install_position"]) == (7, True, "A1")
    assert (result[0].version, result[0].aux_unit) == ("2.0", "箱")


def _import(items):
    return BOMBatchImport.model_validate({"items": items})


@pytest.mark.asyncio
async def test_batch_import_bom_normalizes_and_keeps_line_flags():
    parent = _material(10, "P001", "成品", source_type="Make")
    boxed = _material(20, "C001", "螺丝", units=BOX_UNITS, source_type="Make")
    outsourced = _material(21, "C002", "外购件", source_type="Outsource")
    code_map = {"P001": parent, "C001": boxed, "C002": outsourced}
    data = _import([
        {"parent_code": "P001", "component_code": "C001", "quantity": "2", "unit": "箱",
         "warehouse_id": 7, "is_outsource": True, "install_position": "A1"},
        {"parent_code": "P001", "component_code": "C002", "quantity": "3"},
    ])
    recorder = _Recorder()
    with patch.object(MaterialCodeService, "get_material_by_code",
                      new=AsyncMock(side_effect=lambda **kwargs: code_map[kwargs["code"]])), \
         patch(f"{MODULE}.Material.get", new=AsyncMock(return_value=parent)), \
         patch(f"{MODULE}.CodeGenerationService.generate_code", new=AsyncMock(return_value="BOM-GEN")), \
         patch(f"{MODULE}.in_transaction", _no_tx), \
         patch(f"{MODULE}.BOM", _patch_bom_class(recorder)):
        await MaterialService.batch_import_bom(1, data)
    created = {c["component_id"]: c for c in recorder.created}
    assert (created[20]["quantity"], created[20]["unit"]) == (D("24.0000"), "个")
    assert (created[20]["aux_quantity"], created[20]["aux_unit"], created[20]["unit_conversion_rate"]) == (
        D("2.0000"), "箱", D("12.00000000"),
    )
    assert (created[20]["warehouse_id"], created[20]["install_position"], created[20]["is_outsource"]) == (
        7, "A1", True,
    )
    # 委外来源的子件即使导入没勾也按主数据落委外
    assert (created[21]["is_outsource"], created[21]["quantity"], created[21]["aux_unit"]) == (True, D("3.0000"), None)


@pytest.mark.asyncio
async def test_batch_import_bom_rejects_unknown_unit_before_writing():
    code_map = {
        "P001": _material(10, "P001", "成品", source_type="Make"),
        "C001": _material(20, "C001", "螺丝", units=BOX_UNITS),
    }
    recorder = _Recorder()
    with patch.object(MaterialCodeService, "get_material_by_code",
                      new=AsyncMock(side_effect=lambda **kwargs: code_map[kwargs["code"]])), \
         patch(f"{MODULE}.in_transaction", _no_tx), \
         patch(f"{MODULE}.BOM", _patch_bom_class(recorder)):
        with pytest.raises(ValidationError, match="父件 P001：子件 C001 的单位「件」不是有效单位"):
            await MaterialService.batch_import_bom(1, _import([
                {"parent_code": "P001", "component_code": "C001", "quantity": "2", "unit": "件"},
            ]))
    assert recorder.created == []


@pytest.mark.asyncio
async def test_relation_import_passes_aux_columns_to_batch_import():
    code_map = {
        "P001": _material(10, "P001", "成品", source_type="Make"),
        "C003": _material(22, "C003", "原料", units=FLOAT_UNITS),
    }
    req = BOMRelationImportRequest.model_validate({
        "rows": [
            ["父件编号", "子件编号", "子件数量", "子件单位", "副数量", "副单位"],
            ["示例", "示例", "1", "个", "", ""],
            ["P001", "C003", "25", "个", "10", "托"],
        ],
        "entities": ["material"],
        "write_strategy": "link_only",
        "dry_run": False,
    })
    captured = []

    async def _capture(tenant_id, batch_data):
        captured.append(batch_data)
        return []

    with patch.object(MaterialCodeService, "get_material_by_code",
                      new=AsyncMock(side_effect=lambda *args, **kwargs: code_map[args[1]])), \
         patch.object(MaterialService, "batch_import_bom", new=_capture), \
         patch(f"{MODULE}.in_transaction", _no_tx):
        result = await MaterialService._relation_import_bom_v2(1, req)
    assert result.success is True
    item = captured[0].items[0]
    assert (item.quantity, item.unit) == (D("25"), "个")
    assert (item.aux_quantity, item.aux_unit) == (D("10"), "托")
