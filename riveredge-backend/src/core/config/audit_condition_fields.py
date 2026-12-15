"""审核条件字段注册表（按 entity_type）。"""

from __future__ import annotations

from typing import Any, Dict, List

def _order_type_field() -> Dict[str, Any]:
    return {
        "field": "order_type",
        "label": "采购类型",
        "type": "string",
        "operators": ["==", "!="],
    }

_DEFAULT_FIELDS: Dict[str, List[Dict[str, Any]]] = {
    "sales_order": [
        {"field": "total_amount", "label": "订单总金额", "type": "number", "operators": [">=", ">", "<", "<=", "=="]},
        {"field": "department_id", "label": "部门", "type": "number", "operators": ["==", "!="]},
        {"field": "customer_level", "label": "客户等级", "type": "string", "operators": ["==", "contains"]},
    ],
    "purchase_order": [
        {"field": "total_amount", "label": "采购总金额", "type": "number", "operators": [">=", ">", "<", "<=", "=="]},
        {"field": "supplier_id", "label": "供应商", "type": "number", "operators": ["==", "!="]},
        _order_type_field(),
    ],
    "purchase_order_change": [
        _order_type_field(),
    ],
    "purchase_receipt": [
        _order_type_field(),
    ],
    "purchase_request": [
        _order_type_field(),
        {
            "field": "require_gm_special_approval",
            "label": "需要总经理特殊情况审批",
            "type": "boolean",
            "operators": ["==", "!="],
        },
    ],
    "payment_application": [
        {
            "field": "total_request_amount",
            "label": "申请总金额",
            "type": "number",
            "operators": [">=", ">", "<", "<=", "=="],
        },
    ],
    "quotation": [
        {"field": "total_amount", "label": "报价总金额", "type": "number", "operators": [">=", ">", "<", "<=", "=="]},
    ],
}


def condition_fields_for_entity(entity_type: str) -> List[Dict[str, Any]]:
    key = (entity_type or "").strip()
    return list(_DEFAULT_FIELDS.get(key, []))


def all_condition_fields() -> Dict[str, List[Dict[str, Any]]]:
    return {k: list(v) for k, v in _DEFAULT_FIELDS.items()}
