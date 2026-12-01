"""MRP BOM 快照解析单元测试"""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from apps.kuaizhizao.utils import mrp_bom_snapshot
from apps.kuaizhizao.utils.mrp_bom_snapshot import (
    bom_expand_kwargs_from_work_order,
    normalize_material_bom_versions,
    resolve_mrp_version_for_material,
)


class _Wo:
    def __init__(self, **kwargs):
        for k, v in kwargs.items():
            setattr(self, k, v)


def test_normalize_material_bom_versions():
    assert normalize_material_bom_versions({"633": "2.0", 634: ""}) == {"633": "2.0"}


def test_resolve_per_material_version():
    params = {"material_bom_versions": {"633": "1.0"}, "bom_version": "9.9"}
    v, use_default = resolve_mrp_version_for_material(params, 633, seed_material_ids={100})
    assert v == "1.0"
    assert use_default is False


def test_resolve_global_seed_only():
    params = {"bom_version": "2.0"}
    v, use_default = resolve_mrp_version_for_material(params, 633, seed_material_ids={633})
    assert v == "2.0"
    assert use_default is False


def test_resolve_subassembly_default_when_mrp_params():
    params = {"bom_version": "2.0", "material_bom_versions": {"633": "1.0"}}
    v, use_default = resolve_mrp_version_for_material(params, 999, seed_material_ids={633})
    assert v is None
    assert use_default is True


def test_bom_expand_kwargs_from_work_order():
    wo = _Wo(bom_version="2.0", material_bom_versions={"633": "1.0"}, bom_id=10)
    kw = bom_expand_kwargs_from_work_order(wo)
    assert kw["bom_version"] == "2.0"
    assert kw["material_bom_versions"] == {"633": "1.0"}
    assert kw["use_default_bom"] is False


def test_bom_expand_kwargs_empty_without_snapshot():
    wo = _Wo(product_id=1)
    assert bom_expand_kwargs_from_work_order(wo) == {}


def test_mrp_default_bom_snapshot_without_explicit_versions(monkeypatch):
    lookup = AsyncMock(return_value=SimpleNamespace(id=42, version="2.0"))
    monkeypatch.setattr(mrp_bom_snapshot, "get_bom_by_material_id", lookup)
    computation = SimpleNamespace(computation_params={})

    snapshot = asyncio.run(
        mrp_bom_snapshot.build_mrp_bom_snapshot_for_material(7, computation, 633)
    )

    assert snapshot == {"bom_id": 42, "product_bom_version": "2.0"}
    lookup.assert_awaited_once_with(
        tenant_id=7, material_id=633, only_approved=True, use_default=True
    )


def test_mrp_explicit_bom_snapshot_keeps_requested_version(monkeypatch):
    lookup = AsyncMock(return_value=SimpleNamespace(id=43, version="1.0"))
    monkeypatch.setattr(mrp_bom_snapshot, "get_bom_by_material_id", lookup)
    computation = SimpleNamespace(
        computation_params={"material_bom_versions": {"633": "1.0"}}
    )

    snapshot = asyncio.run(
        mrp_bom_snapshot.build_mrp_bom_snapshot_for_material(
            7, computation, 633, seed_material_ids={633}
        )
    )

    assert snapshot["product_bom_version"] == "1.0"
    assert snapshot["material_bom_versions"] == {"633": "1.0"}
    lookup.assert_awaited_once_with(
        tenant_id=7, material_id=633, only_approved=True, version="1.0", use_default=False
    )


def test_mrp_missing_approved_default_does_not_invent_a_version(monkeypatch):
    lookup = AsyncMock(return_value=None)
    monkeypatch.setattr(mrp_bom_snapshot, "get_bom_by_material_id", lookup)
    computation = SimpleNamespace(computation_params=None)

    assert asyncio.run(
        mrp_bom_snapshot.build_mrp_bom_snapshot_for_material(7, computation, 633)
    ) == {}
    lookup.assert_awaited_once()


def test_mrp_computation_item_records_default_bom_version(monkeypatch):
    lookup = AsyncMock(return_value=SimpleNamespace(id=42, version="2.0"))
    monkeypatch.setattr(mrp_bom_snapshot, "get_bom_by_material_id", lookup)
    computation = SimpleNamespace(computation_params={})

    assert asyncio.run(
        mrp_bom_snapshot.resolve_mrp_item_bom_fields(7, computation, 633)
    ) == (42, "2.0")
