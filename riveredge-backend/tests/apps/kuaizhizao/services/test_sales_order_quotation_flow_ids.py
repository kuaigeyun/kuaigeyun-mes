from types import SimpleNamespace

from apps.kuaizhizao.services.sales_order_service import (
    resolve_sales_order_quotation_flow_source_ids,
)


def test_quotation_flow_ids_prefer_list_and_keep_order():
    data = SimpleNamespace(
        document_flow_source_id=3,
        document_flow_source_ids=[3, 1],
    )
    assert resolve_sales_order_quotation_flow_source_ids(data) == [3, 1]


def test_quotation_flow_ids_fallback_to_single_source():
    data = SimpleNamespace(
        document_flow_source_id=9,
        document_flow_source_ids=None,
    )
    assert resolve_sales_order_quotation_flow_source_ids(data) == [9]


def test_quotation_flow_ids_insert_primary_if_missing_from_list():
    data = SimpleNamespace(
        document_flow_source_id=9,
        document_flow_source_ids=[1, 2],
    )
    assert resolve_sales_order_quotation_flow_source_ids(data) == [9, 1, 2]
