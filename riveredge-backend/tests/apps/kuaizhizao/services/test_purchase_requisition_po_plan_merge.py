"""采购申请→采购订单规划：勾选序稳定 + 按行供应商拆单。"""

from __future__ import annotations


def order_items_by_selected_ids(
    selected_ids: list[int],
    item_ids_present: set[int],
) -> list[int]:
    """镜像 plan_purchase_orders_from_requisition_convert 的勾选序。"""
    return [iid for iid in selected_ids if iid in item_ids_present]


def group_requisition_lines_by_supplier(
    selected_ids: list[int],
    supplier_by_item_id: dict[int, int],
) -> list[tuple[int, list[int]]]:
    """镜像规划层：按勾选序首次出现的行供应商拆组；0 为待定供应商单独一组。"""
    grouped: dict[int, list[int]] = {}
    for iid in selected_ids:
        sid = int(supplier_by_item_id.get(iid) or 0)
        grouped.setdefault(sid, []).append(iid)
    return list(grouped.items())


def test_selected_ids_order_stable_across_db_shuffle():
    selected = [30, 10, 20]
    present = {20, 30, 10}
    assert order_items_by_selected_ids(selected, present) == [30, 10, 20]


def test_same_supplier_stays_one_group():
    assert group_requisition_lines_by_supplier([1, 2, 3], {1: 5, 2: 5, 3: 5}) == [
        (5, [1, 2, 3]),
    ]


def test_mixed_suppliers_split_in_first_seen_order():
    assert group_requisition_lines_by_supplier(
        [10, 20, 30, 40],
        {10: 5, 20: 8, 30: 5, 40: 8},
    ) == [
        (5, [10, 30]),
        (8, [20, 40]),
    ]


def test_missing_supplier_is_own_pending_group():
    assert group_requisition_lines_by_supplier([1, 2, 3], {1: 5, 2: 0, 3: 5}) == [
        (5, [1, 3]),
        (0, [2]),
    ]
