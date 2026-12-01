from apps.kuaizhizao.services.dashboard_todo_field_mask import (
    resolve_dashboard_todo_field_resource,
    _rebuild_description_from_meta,
)
from apps.kuaizhizao.utils.document_field_mask import KUAIZHIZAO_OUTBOUND_RESOURCE


def test_resolve_sales_delivery_resource():
    res = resolve_dashboard_todo_field_resource(
        "sales_delivery_42",
        {"customer_name": "甲公司"},
    )
    assert res == KUAIZHIZAO_OUTBOUND_RESOURCE


def test_resolve_incoming_inspection_resource():
    res = resolve_dashboard_todo_field_resource(
        "inspection_incoming_1",
        {"supplier_name": "乙供应"},
    )
    assert res == "kuaizhizao:quality-management-incoming-inspection"


def test_rebuild_description_drops_hidden_supplier():
    meta = {"supplier_name": None, "warehouse_name": "原料仓", "quantity": "10"}
    meta_clean = {"warehouse_name": "原料仓", "quantity": "10"}
    desc = _rebuild_description_from_meta("purchase_receipt_1", meta_clean)
    assert desc == "原料仓 - 数量 10"
    assert "supplier" not in (desc or "").lower()