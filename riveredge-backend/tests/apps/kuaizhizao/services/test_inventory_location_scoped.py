"""整仓库位不应启用 location_scoped（与仓级可用量 / FIFO 扣减一致）。"""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

from apps.kuaizhizao.services.inventory_service import InventoryService
from apps.kuaizhizao.utils.inventory_helper import (
    is_kingdee_default_shelf_location_code,
    location_ledger_match_q,
)


def test_whole_warehouse_location_code_patterns() -> None:
    assert InventoryService.is_whole_warehouse_location_code("CK0009-整仓")
    assert InventoryService.is_whole_warehouse_location_code("整仓")
    assert not InventoryService.is_whole_warehouse_location_code("CK0009-A01")
    assert not InventoryService.is_whole_warehouse_location_code("")


def test_line_item_location_scoped_whole_warehouse_is_false() -> None:
    item = SimpleNamespace(location_code="CK0009-整仓", location_id=99)
    assert InventoryService.line_item_location_scoped(item) is False


def test_line_item_location_scoped_real_location_is_true() -> None:
    item = SimpleNamespace(location_code="CK0009-A01", location_id=12)
    assert InventoryService.line_item_location_scoped(item) is True


def test_kingdee_default_shelf_location_code() -> None:
    assert is_kingdee_default_shelf_location_code("1011_无货架")
    assert is_kingdee_default_shelf_location_code("无货架")
    assert not is_kingdee_default_shelf_location_code("1011_A01")
    assert not is_kingdee_default_shelf_location_code("")


def _flat_q_filters(node) -> list:
    found = [dict(node.filters)] if node.filters else []
    for child in node.children:
        found.extend(_flat_q_filters(child))
    return found


def test_retarget_when_batch_exists_only_unlocated() -> None:
    rows = [
        SimpleNamespace(location_code="", location_id=None, quantity=Decimal("50")),
    ]
    assert InventoryService.should_retarget_outbound_line_to_unlocated(
        location_scoped=True,
        location_code="CP A1",
        quantity=Decimal("50"),
        rows=rows,
    )


def test_do_not_retarget_when_batch_sits_on_another_shelf() -> None:
    rows = [
        SimpleNamespace(location_code="", location_id=None, quantity=Decimal("50")),
        SimpleNamespace(location_code="CP B1", location_id=181, quantity=Decimal("10")),
    ]
    assert not InventoryService.should_retarget_outbound_line_to_unlocated(
        location_scoped=True,
        location_code="CP A1",
        quantity=Decimal("50"),
        rows=rows,
    )


def test_do_not_retarget_when_line_location_already_has_the_batch() -> None:
    rows = [
        SimpleNamespace(location_code="CP A1", location_id=180, quantity=Decimal("50")),
    ]
    assert not InventoryService.should_retarget_outbound_line_to_unlocated(
        location_scoped=True,
        location_code="CP A1",
        quantity=Decimal("50"),
        rows=rows,
    )


def test_scoped_shortage_names_unlocated_batch_separately() -> None:
    text = InventoryService.format_location_scoped_batch_shortage(
        batch_no="DEFAULT",
        location_code="CP A1",
        quantity=Decimal("50"),
        rows=[
            ("20261110-003", Decimal("220"), "CP A1"),
            ("20261211-001", Decimal("50"), "CP A1"),
            ("DEFAULT", Decimal("50"), ""),
        ],
    )
    assert "在库位 CP A1" in text
    assert "可用 0" in text
    assert "该批号在未分库位(50)" in text
    assert "20261110-003(220)" in text
    assert "其他可用：DEFAULT" not in text


def test_default_shelf_ledger_match_includes_blank_location() -> None:
    matched = location_ledger_match_q("1011_无货架")
    assert matched.join_type == "OR"
    filters = _flat_q_filters(matched)
    assert {"location_code": "1011_无货架"} in filters
    assert {"location_code": ""} in filters
    shelf = location_ledger_match_q("1011_A01")
    assert shelf.filters == {"location_code": "1011_A01"}
    assert shelf.children == ()