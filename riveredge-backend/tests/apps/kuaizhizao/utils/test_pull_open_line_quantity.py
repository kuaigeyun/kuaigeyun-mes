"""开口行取单主/副数量契约单测。"""

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.utils.pull_open_line_quantity import (
    build_partial_push_aux_triplet,
    build_partial_push_qty_triplet,
    build_whole_line_gate_aux_triplet,
    build_whole_line_gate_primary_triplet,
    enrich_pull_line_from_source_item,
    merge_pull_open_line_qty_fields,
    remaining_qty,
    resolve_requisition_material_aux_triplet,
)


class _LineSource:
    aux_quantity = 10
    aux_unit = "箱"


def test_remaining_qty_floor_at_zero():
    assert remaining_qty(5, 8) == 0.0
    assert remaining_qty(8, 3) == 5.0


def test_partial_push_primary_triplet():
    sug, pushed, rem = build_partial_push_qty_triplet(100, 30)
    assert (sug, pushed, rem) == (100.0, 30.0, 70.0)


def test_partial_push_aux_triplet_none_without_suggested():
    assert build_partial_push_aux_triplet(None, 0) == (None, None, None)


def test_partial_push_aux_triplet():
    sug, pushed, rem = build_partial_push_aux_triplet(10, 4)
    assert (sug, pushed, rem) == (10.0, 4.0, 6.0)


def test_whole_line_gate_primary_and_aux():
    ps, pp, pr = build_whole_line_gate_primary_triplet(50, already_pushed=False, push_allowed=True)
    assert (ps, pp, pr) == (50.0, 0.0, 50.0)
    as_, ap, ar = build_whole_line_gate_aux_triplet(8, already_pushed=True, push_allowed=False)
    assert (as_, ap, ar) == (8.0, 8.0, 0.0)


def test_enrich_pull_line_from_source_item_writes_aux():
    row: dict = {}
    enrich_pull_line_from_source_item(
        row,
        _LineSource(),
        suggested_primary=100,
        pushed_primary=20,
        remaining_primary=80,
        occupied_aux_pushed=3,
    )
    assert row["suggested_quantity"] == 100
    assert row["remaining_quantity"] == 80
    assert row["suggested_aux_quantity"] == 10
    assert row["pushed_aux_quantity"] == 3
    assert row["remaining_aux_quantity"] == 7
    assert row["aux_unit"] == "箱"


def test_split_requisition_material_group_aux_after_partial_po():
    """拆行后第二次取单：主2副10 已下推副6，开口行副三元组须为 10 / 6 / 4。"""
    pushed_row = SimpleNamespace(id=101, aux_quantity=5, aux_unit="箱")
    remainder_row = SimpleNamespace(id=102, aux_quantity=5, aux_unit="箱")
    # 与 BE 开口行一致：同申请同物料分组汇总，PO source_id 指向已转行 101
    sug, pushed, rem, unit = resolve_requisition_material_aux_triplet(
        group_items=[pushed_row, remainder_row],
        occupied_aux_by_item_id={101: Decimal("6"), 102: Decimal("0")},
    )
    assert unit == "箱"
    assert (sug, pushed, rem) == (10.0, 6.0, 4.0)


def test_merge_without_aux_unit_omits_aux_fields():
    row: dict = {}
    merge_pull_open_line_qty_fields(
        row,
        suggested_primary=1,
        pushed_primary=0,
        remaining_primary=1,
    )
    assert "aux_unit" not in row
    assert "suggested_aux_quantity" not in row