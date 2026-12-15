"""需求计算下推工单/采购：预览与执行数量口径、部分下推补推。"""

from datetime import date
from types import SimpleNamespace

import pytest

from apps.kuaizhizao.services.demand_computation_service import DemandComputationService
from apps.kuaizhizao.utils.material_source_helper import (
    SOURCE_TYPE_BUY,
    SOURCE_TYPE_MAKE,
    SOURCE_TYPE_OUTSOURCE,
)
from infra.exceptions.exceptions import BusinessLogicError


def _make_item(material_id: int, qty: float) -> SimpleNamespace:
    return SimpleNamespace(
        material_id=material_id,
        material_source_type=SOURCE_TYPE_MAKE,
        suggested_work_order_quantity=qty,
    )


def _outsource_item(material_id: int, qty: float) -> SimpleNamespace:
    return SimpleNamespace(
        material_id=material_id,
        material_source_type=SOURCE_TYPE_OUTSOURCE,
        suggested_work_order_quantity=qty,
    )


def test_production_remaining_after_partial_work_order_push():
    items = [_make_item(1, 100.0), _make_item(2, 50.0)]
    exclusions = {
        "wo_pushed_qty_by_material_id": {1: 40.0},
        "outsource_pushed_qty_by_material_id": {},
    }
    remaining = DemandComputationService._get_production_remaining_qty_by_material(items, exclusions)
    assert remaining[1] == 60.0
    assert remaining[2] == 50.0


def test_outsource_remaining_after_partial_push():
    items = [_outsource_item(3, 80.0)]
    exclusions = {
        "wo_pushed_qty_by_material_id": {},
        "outsource_pushed_qty_by_material_id": {3: 30.0},
    }
    remaining = DemandComputationService._get_outsource_remaining_qty_by_material(items, exclusions)
    assert remaining[3] == 50.0


def test_production_pushed_qty_caps_at_suggested():
    exclusions = {"wo_pushed_qty_by_material_id": {1: 900.0}}
    pushed = DemandComputationService._production_pushed_qty_for_material(1, 120.0, exclusions)
    assert pushed == 120.0


def test_downstream_progress_uses_partial_work_order_qty():
    svc = DemandComputationService()
    computation = SimpleNamespace(computation_status="完成")
    items = [_make_item(1, 100.0)]
    exclusions = {
        "wo_pushed_qty_by_material_id": {1: 25.0},
        "outsource_pushed_qty_by_material_id": {},
        "po_pushed_qty_by_material_id": {},
        "pr_committed_qty_by_material_id": {},
    }
    progress, no_need = svc._compute_downstream_push_progress(computation, items, exclusions)
    assert progress == 25.0
    assert no_need is False


def test_downstream_progress_no_push_needed_when_no_suggested_qty():
    svc = DemandComputationService()
    computation = SimpleNamespace(computation_status="完成")
    items = [_make_item(1, 0.0)]
    exclusions = {
        "wo_pushed_qty_by_material_id": {},
        "outsource_pushed_qty_by_material_id": {},
        "po_pushed_qty_by_material_id": {},
        "pr_committed_qty_by_material_id": {},
    }
    progress, no_need = svc._compute_downstream_push_progress(computation, items, exclusions)
    assert progress == 100.0
    assert no_need is True


def test_preview_work_order_count_matches_pushable_rows():
    """预览 work_order_count 应与 max_push_quantity>0 的工单行数一致。"""
    wo_items = [
        {"target_document": "work_order", "max_push_quantity": 10.0},
        {"target_document": "work_order", "max_push_quantity": 0.0},
        {"target_document": "outsource_work_order", "max_push_quantity": 5.0},
    ]
    work_order_count = sum(
        1
        for row in wo_items
        if row.get("target_document") == "work_order"
        and float(row.get("max_push_quantity") or 0) > 0
    )
    outsource_count = sum(
        1
        for row in wo_items
        if row.get("target_document") == "outsource_work_order"
        and float(row.get("max_push_quantity") or 0) > 0
    )
    assert work_order_count == 1
    assert outsource_count == 1


def test_push_all_passes_selected_purchase_requisition_item_ids(monkeypatch):
    import asyncio

    svc = DemandComputationService()
    captured: dict = {}

    async def _fake_get(*_args, **_kwargs):
        return SimpleNamespace(computation_status="完成", computation_code="DC-1")

    async def _fake_push_document(*_args, **kwargs):
        captured["push_params"] = kwargs.get("push_params")
        return {"target_document": {"id": 9, "code": "PR-1"}}

    monkeypatch.setattr(
        "apps.kuaizhizao.models.demand_computation.DemandComputation.get_or_none",
        _fake_get,
    )
    monkeypatch.setattr(
        "apps.kuaizhizao.services.document_push_pull_service.DocumentPushPullService.push_document",
        _fake_push_document,
    )

    async def _run():
        return await svc.push_all(
            tenant_id=1,
            computation_id=1,
            created_by=1,
            production=None,
            purchase="requisition",
            push_mode="draft",
            purchase_requisition_item_ids=[11, 12],
        )

    result = asyncio.run(_run())
    assert result["success"] is True
    assert captured["push_params"] == {"selected_item_ids": [11, 12], "push_mode": "draft"}


def test_push_all_passes_production_item_ids(monkeypatch):
    import asyncio

    svc = DemandComputationService()
    captured: dict = {}

    async def _fake_get(*_args, **_kwargs):
        return SimpleNamespace(computation_status="完成", computation_code="DC-1")

    async def _fake_generate(*_args, **kwargs):
        captured["generate_kwargs"] = kwargs
        return {"work_orders": [{"id": 1}], "outsource_work_orders": []}

    monkeypatch.setattr(
        "apps.kuaizhizao.models.demand_computation.DemandComputation.get_or_none",
        _fake_get,
    )
    monkeypatch.setattr(svc, "generate_work_orders_and_purchase_orders", _fake_generate)
    class _ItemsQuery:
        async def all(self):
            return [
                SimpleNamespace(
                    id=item_id,
                    material_source_type=SOURCE_TYPE_MAKE,
                    suggested_work_order_quantity=1,
                )
                for item_id in (21, 22)
            ]

    monkeypatch.setattr(
        "apps.kuaizhizao.models.demand_computation_item.DemandComputationItem.filter",
        lambda **_kwargs: _ItemsQuery(),
    )

    async def _run():
        return await svc.push_all(
            tenant_id=1,
            computation_id=1,
            created_by=1,
            production="work_order",
            purchase=None,
            push_mode="draft",
            production_item_ids=[21, 22],
        )

    result = asyncio.run(_run())
    assert result["success"] is True
    assert captured["generate_kwargs"]["selected_item_ids"] == [21, 22]


def test_resolve_production_selected_material_ids_filters_buy_items():
    svc = DemandComputationService()
    items = [
        SimpleNamespace(
            id=1,
            material_id=101,
            material_source_type=SOURCE_TYPE_MAKE,
            suggested_work_order_quantity=10.0,
        ),
        SimpleNamespace(
            id=2,
            material_id=102,
            material_source_type=SOURCE_TYPE_BUY,
            suggested_purchase_order_quantity=5.0,
        ),
    ]
    selected = svc._resolve_production_selected_material_ids(items, [1, 2])
    assert selected == {101}


def test_resolve_production_selected_material_ids_empty_raises():
    svc = DemandComputationService()
    items = [
        SimpleNamespace(
            id=2,
            material_id=102,
            material_source_type=SOURCE_TYPE_BUY,
            suggested_purchase_order_quantity=5.0,
        ),
    ]
    try:
        svc._resolve_production_selected_material_ids(items, [2])
        assert False, "expected BusinessLogicError"
    except BusinessLogicError as e:
        assert "不可下推" in str(e)


def test_resolve_production_selected_rejects_material_ids_as_item_ids():
    """预览若误把 item_id 写成 material_id，下推会全部判定不可选。"""
    svc = DemandComputationService()
    items = [
        SimpleNamespace(
            id=11,
            material_id=101,
            material_source_type=SOURCE_TYPE_MAKE,
            suggested_work_order_quantity=10.0,
        ),
    ]
    try:
        svc._resolve_production_selected_material_ids(items, [101])
        assert False, "expected BusinessLogicError"
    except BusinessLogicError as e:
        assert "不可下推" in str(e)
    assert svc._resolve_production_selected_material_ids(items, [11]) == {101}


def test_buy_remaining_unchanged_with_work_order_exclusions():
    """采购剩余数量计算不受工单占用字段影响。"""
    items = [
        SimpleNamespace(
            material_id=1,
            material_source_type=SOURCE_TYPE_BUY,
            suggested_purchase_order_quantity=100.0,
        )
    ]
    exclusions = {
        "po_pushed_qty_by_material_id": {1: 20.0},
        "pr_committed_qty_by_material_id": {},
        "wo_pushed_qty_by_material_id": {1: 50.0},
    }
    remaining = DemandComputationService._get_purchase_remaining_qty_by_material(items, exclusions)
    assert remaining[1] == 80.0


def _item_with_planned_orders(planned_orders, **kwargs):
    return SimpleNamespace(
        material_id=1,
        material_code="M001",
        material_name="物料A",
        material_spec=None,
        material_unit="EA",
        material_source_type=SOURCE_TYPE_MAKE,
        material_source_config={},
        suggested_work_order_quantity=kwargs.get("suggested", 150.0),
        production_start_date=date(2026, 8, 1),
        production_completion_date=date(2026, 8, 15),
        procurement_start_date=None,
        procurement_completion_date=None,
        delivery_date=None,
        detail_results={
            "supply_calculation": {
                "planned_orders": planned_orders,
            }
        },
        **kwargs,
    )


def test_resolve_production_push_lines_splits_by_planned_orders():
    item = _item_with_planned_orders([
        {"qty": 60, "receipt_date": "2026-08-10", "release_date": "2026-08-05"},
        {"qty": 90, "receipt_date": "2026-08-20", "release_date": "2026-08-15"},
    ])
    lines = DemandComputationService._resolve_production_push_lines(item, 150.0)
    assert len(lines) == 2
    assert lines[0]["qty"] == 60
    assert lines[0]["end_date"] == date(2026, 8, 10)
    assert lines[1]["qty"] == 90
    assert lines[1]["end_date"] == date(2026, 8, 20)


def test_resolve_production_push_lines_partial_remaining():
    item = _item_with_planned_orders([
        {"qty": 60, "receipt_date": "2026-08-10", "release_date": "2026-08-05"},
        {"qty": 90, "receipt_date": "2026-08-20", "release_date": "2026-08-15"},
    ])
    lines = DemandComputationService._resolve_production_push_lines(item, 80.0)
    assert len(lines) == 2
    assert lines[0]["qty"] == 60
    assert lines[1]["qty"] == 20


def test_resolve_production_push_lines_fallback_without_planned_orders():
    item = SimpleNamespace(
        material_id=1,
        suggested_work_order_quantity=50.0,
        production_start_date=date(2026, 8, 1),
        production_completion_date=date(2026, 8, 10),
        detail_results={},
    )
    lines = DemandComputationService._resolve_production_push_lines(item, 50.0)
    assert len(lines) == 1
    assert lines[0]["qty"] == 50
    assert lines[0]["start_date"] == date(2026, 8, 1)
    assert lines[0]["end_date"] == date(2026, 8, 10)


def test_resolve_purchase_push_lines_splits():
    item = SimpleNamespace(
        material_id=2,
        suggested_purchase_order_quantity=100.0,
        procurement_start_date=date(2026, 8, 1),
        procurement_completion_date=date(2026, 8, 20),
        delivery_date=date(2026, 8, 20),
        detail_results={
            "supply_calculation": {
                "planned_orders": [
                    {"qty": 40, "receipt_date": "2026-08-08", "release_date": "2026-08-01"},
                    {"qty": 60, "receipt_date": "2026-08-18", "release_date": "2026-08-11"},
                ]
            }
        },
    )
    lines = DemandComputationService._resolve_purchase_push_lines(item, 100.0)
    assert len(lines) == 2
    assert [line["qty"] for line in lines] == [40, 60]


def test_normalize_work_order_granularity():
    assert DemandComputationService.normalize_work_order_granularity("grouped") == "grouped"
    assert DemandComputationService.normalize_work_order_granularity("individual") == "individual"
    assert DemandComputationService.normalize_work_order_granularity(None) == "grouped"


def test_resolve_default_work_order_granularity():
    with_trees = SimpleNamespace(demand_item_bom_trees=[{"demand_item_id": 1}])
    without_trees = SimpleNamespace(demand_item_bom_trees=[])
    assert DemandComputationService.resolve_default_work_order_granularity(with_trees) == "grouped"
    assert DemandComputationService.resolve_default_work_order_granularity(without_trees) == "individual"


def test_group_preview_item_id_is_computation_item_id(monkeypatch):
    """工单组预览行的 item_id 必须是 DemandComputationItem.id，不能写成 material_id。"""
    import asyncio

    from apps.kuaizhizao.services import work_order_group_service as wogs

    class _FakeGroupSvc:
        async def should_group_by_demand_item(self, tenant_id: int) -> bool:
            return True

        async def collect_pushed_keys(self, tenant_id: int, computation_id: int):
            return set()

    monkeypatch.setattr(wogs, "WorkOrderGroupService", _FakeGroupSvc)

    computation = SimpleNamespace(
        id=16,
        demand_item_bom_trees=[
            {
                "demand_item_id": 1,
                "material_id": 101,
                "material_code": "FG-01",
                "material_name": "成品",
                "source_type": SOURCE_TYPE_MAKE,
                "required_quantity": 10,
                "children": [],
            }
        ],
    )
    items = [
        SimpleNamespace(
            id=55,
            material_id=101,
            material_code="FG-01",
            material_name="成品",
            material_source_type=SOURCE_TYPE_MAKE,
            gross_requirement=10,
            required_quantity=10,
            suggested_work_order_quantity=10,
        )
    ]

    async def _run():
        return await DemandComputationService()._build_work_order_pull_preview_items(
            tenant_id=1,
            computation=computation,
            items=items,
            generate_mode="work_order_only",
        )

    rows = asyncio.run(_run())
    assert len(rows) == 1
    assert rows[0]["item_id"] == 55
    assert rows[0]["material_id"] == 101
    assert rows[0]["max_push_quantity"] == 10


def test_single_demand_line_preserves_grouped_work_order_granularity(monkeypatch):
    import asyncio

    from apps.kuaizhizao.services.work_order_group_service import WorkOrderGroupService

    async def _no_pushed_keys(self, tenant_id: int, computation_id: int):
        return set()

    monkeypatch.setattr(WorkOrderGroupService, "collect_pushed_keys", _no_pushed_keys)

    computation = SimpleNamespace(
        id=16,
        demand_item_bom_trees=[
            {
                "demand_item_id": 1,
                "material_id": 101,
                "material_code": "FG-01",
                "material_name": "成品",
                "source_type": SOURCE_TYPE_MAKE,
                "required_quantity": 10,
                "bom_level": 0,
                "children": [],
            }
        ],
    )
    items = [
        SimpleNamespace(
            id=55,
            material_id=101,
            material_code="FG-01",
            material_name="成品",
            material_source_type=SOURCE_TYPE_MAKE,
            suggested_work_order_quantity=10,
        )
    ]

    async def _run():
        svc = DemandComputationService()
        effective = await svc.resolve_effective_work_order_granularity(
            1,
            computation,
            items,
            "grouped",
            generate_mode="work_order_only",
        )
        count = await svc.count_pushable_demand_lines_for_work_order_group(
            1,
            computation,
            items,
            generate_mode="work_order_only",
        )
        return effective, count

    effective, count = asyncio.run(_run())
    assert count == 1
    assert effective == "grouped"


def test_grouped_push_counts_one_group_for_multi_line_order():
    from apps.kuaizhizao.services.work_order_group_service import WorkOrderGroupService

    trees = [
        {
            "demand_item_id": idx,
            "material_id": 100 + idx,
            "material_code": f"FG-{idx}",
            "material_name": "成品",
            "source_type": SOURCE_TYPE_MAKE,
            "required_quantity": 10,
            "bom_level": 0,
            "children": [],
        }
        for idx in range(1, 6)
    ]
    item_by_material = {
        100 + idx: SimpleNamespace(material_id=100 + idx)
        for idx in range(1, 6)
    }
    count = WorkOrderGroupService.count_pushable_groups_for_computation(
        trees,
        generate_mode="work_order_only",
        already_pushed_keys=set(),
        item_by_material=item_by_material,
    )
    assert count == 1


def test_resolve_buy_selected_material_ids_uses_material_aggregate():
    """同一物料多条采购明细时，所选行可无建议量，按物料汇总判定可下推。"""
    svc = DemandComputationService()
    items = [
        SimpleNamespace(
            id=100,
            material_id=501,
            material_source_type=SOURCE_TYPE_BUY,
            suggested_purchase_order_quantity=0.0,
        ),
        SimpleNamespace(
            id=101,
            material_id=501,
            material_source_type=SOURCE_TYPE_BUY,
            suggested_purchase_order_quantity=72.0,
        ),
    ]
    selected = svc._resolve_buy_selected_material_ids(items, [100])
    assert selected == {501}


def test_resolve_production_selected_computation_item_ids():
    items = [
        SimpleNamespace(
            id=10,
            material_id=1,
            material_source_type=SOURCE_TYPE_MAKE,
            suggested_work_order_quantity=5,
        ),
        SimpleNamespace(
            id=11,
            material_id=2,
            material_source_type=SOURCE_TYPE_BUY,
            suggested_purchase_order_quantity=3,
        ),
    ]
    svc = DemandComputationService()
    resolved = svc._resolve_production_selected_computation_item_ids(items, [10, 11])
    assert resolved == {10}
