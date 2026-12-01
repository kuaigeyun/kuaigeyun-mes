"""单据 document_type → manifest 资源前缀（:read 门控跨模块链路读）。"""

from __future__ import annotations

# 与前端 uni-audit / 全链路 document_type 一致；未知类型 fail-closed（不展示关联节点）
DOCUMENT_TYPE_READ_RESOURCE: dict[str, str] = {
    "work_order": "kuaizhizao:work-order",
    "rework_order": "kuaizhizao:rework-order",
    "sales_order": "kuaizhizao:sales-order",
    "sales_contract": "kuaizhizao:sales-contract",
    "sales_forecast": "kuaizhizao:sales-forecast",
    "quotation": "kuaizhizao:quotation",
    "shipment_notice": "kuaizhizao:shipment-notice",
    "sales_return": "kuaizhizao:sales-return",
    "purchase_order": "kuaizhizao:purchase-order",
    "purchase_requisition": "kuaizhizao:purchase-requisition",
    "purchase_inquiry": "kuaizhizao:purchase-inquiry",
    "purchase_order_change": "kuaizhizao:purchase-order-change",
    "receipt_notice": "kuaizhizao:receipt-notice",
    "purchase_receipt": "kuaizhizao:inbound",
    "purchase_return": "kuaizhizao:purchase-return",
    "incoming_inspection": "kuaizhizao:quality-management-incoming-inspection",
    "process_inspection": "kuaizhizao:quality-management-process-inspection",
    "finished_goods_inspection": "kuaizhizao:quality-management-finished-goods-inspection",
    "oqc_inspection": "kuaizhizao:quality-management-oqc-inspection",
    "production_picking": "kuaizhizao:outbound",
    "production_return": "kuaizhizao:inbound",
    "sales_delivery": "kuaizhizao:outbound",
    "finished_goods_receipt": "kuaizhizao:finished-goods-receipt",
    "semi_finished_goods_receipt": "kuaizhizao:finished-goods-receipt",
    "other_inbound": "kuaizhizao:other-inbound",
    "other_outbound": "kuaizhizao:other-outbound",
    "outsource_work_order": "kuaizhizao:outsource-work-order",
    "outsource_order": "kuaizhizao:outsource-order",
    "demand": "kuaizhizao:plan-management-demand-management",
    "demand_computation": "kuaizhizao:plan-management-demand-computation",
    "reporting_record": "kuaizhizao:production-execution-reporting",
}


def read_permission_code_for_document_type(document_type: str) -> str | None:
    key = (document_type or "").strip().lower()
    prefix = DOCUMENT_TYPE_READ_RESOURCE.get(key)
    if not prefix:
        return None
    return f"{prefix}:read"