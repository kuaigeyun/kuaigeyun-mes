from apps.kuaizhizao.services.report_enhancements import (
    inventory_balance_group_location_code,
    inventory_material_balance_group_key,
)
from apps.kuaizhizao.services.report_service import ReportService


def test_material_balance_group_key_ignores_warehouse_name():
    row_a = {
        "material_id": 1,
        "warehouse_id": 5,
        "warehouse_name": "原料仓",
        "location_code": "",
    }
    row_b = {
        "material_id": 1,
        "warehouse_id": 5,
        "warehouse_name": "原料仓 ",
        "location_code": None,
    }
    assert inventory_material_balance_group_key(row_a) == inventory_material_balance_group_key(row_b)


def test_material_balance_group_key_splits_quality_status():
    """合格与隔离是两条库存，不合并成一个数量。"""
    qualified = {
        "material_id": 1,
        "warehouse_id": 5,
        "location_code": "",
        "quality_status": "qualified",
    }
    quarantine = {**qualified, "quality_status": "quarantine"}
    assert inventory_material_balance_group_key(qualified) != inventory_material_balance_group_key(quarantine)


def test_resolve_inventory_quality_statuses_default_is_qualified_only():
    assert ReportService._resolve_inventory_quality_statuses(None) == ("qualified",)
    assert ReportService._resolve_inventory_quality_statuses("") == ("qualified",)
    assert ReportService._resolve_inventory_quality_statuses("all") == (
        "qualified",
        "pending_qc",
        "quarantine",
        "unqualified",
    )
    assert ReportService._resolve_inventory_quality_statuses("quarantine, unqualified") == (
        "quarantine",
        "unqualified",
    )


def test_material_balance_group_location_default_empty_equivalent():
    assert inventory_balance_group_location_code("") == ""
    assert inventory_balance_group_location_code("DEFAULT") == ""
    assert inventory_balance_group_location_code("A-01") == "A-01"
