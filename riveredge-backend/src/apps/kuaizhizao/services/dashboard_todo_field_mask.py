"""工作台待办：按来源单据资源码对 meta 中客户/金额字段脱敏（与列表 API 字段权限一致）。"""

from __future__ import annotations

from typing import Any, Optional, Sequence

from core.config.field_permission_resource_registry import (
    FIELD_KIND_AMOUNT,
    FIELD_KIND_COLUMNS,
    FIELD_KIND_PARTY_NAME,
    FIELD_PERMISSION_RESOURCE_KINDS,
)
from core.services.authorization.permission_policy_service import PermissionPolicyService

from apps.kuaizhizao.utils.document_field_mask import (
    KUAIZHIZAO_INBOUND_RESOURCE,
    KUAIZHIZAO_OTHER_INBOUND_RESOURCE,
    KUAIZHIZAO_OTHER_OUTBOUND_RESOURCE,
    KUAIZHIZAO_OUTBOUND_RESOURCE,
    KUAIZHIZAO_PURCHASE_RETURN_RESOURCE,
    KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE,
    KUAIZHIZAO_SALES_RETURN_RESOURCE,
    KUAIZHIZAO_SHIPMENT_NOTICE_RESOURCE,
)

_MASKABLE_META_COLUMNS = (
    FIELD_KIND_COLUMNS.get(FIELD_KIND_AMOUNT, frozenset())
    | FIELD_KIND_COLUMNS.get(FIELD_KIND_PARTY_NAME, frozenset())
)
_PARTY_META_COLUMNS = FIELD_KIND_COLUMNS.get(FIELD_KIND_PARTY_NAME, frozenset())

_APPROVAL_ENTITY_TYPE_TO_RESOURCE: dict[str, str] = {
    "sales_order": "kuaizhizao:sales-order",
    "sales_order_change": "kuaizhizao:sales-order-change",
    "sales_forecast": "kuaizhizao:sales-forecast",
    "sales_contract": "kuaizhizao:sales-contract",
    "quotation": "kuaizhizao:quotation",
    "shipment_notice": KUAIZHIZAO_SHIPMENT_NOTICE_RESOURCE,
    "sales_delivery": KUAIZHIZAO_OUTBOUND_RESOURCE,
    "sales_return": KUAIZHIZAO_SALES_RETURN_RESOURCE,
    "purchase_order": "kuaizhizao:purchase-order",
    "purchase_order_change": "kuaizhizao:purchase-order-change",
    "purchase_request": "kuaizhizao:purchase-requisition",
    "purchase_inquiry": "kuaizhizao:purchase-inquiry",
    "demand": "kuaizhizao:plan-management-demand-management",
    "receipt_notice": "kuaizhizao:receipt-notice",
    "payable": "kuaicaiwu:payable",
    "receivable": "kuaicaiwu:receivable",
    "purchase_invoice": "kuaicaiwu:purchase-invoice",
    "sales_invoice": "kuaicaiwu:sales-invoice",
    "incoming_inspection": KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE,
}

_TODO_PREFIX_TO_RESOURCE: dict[str, str] = {
    "purchase_receipt_": KUAIZHIZAO_INBOUND_RESOURCE,
    "finished_goods_receipt_": KUAIZHIZAO_INBOUND_RESOURCE,
    "production_return_": KUAIZHIZAO_INBOUND_RESOURCE,
    "other_inbound_": KUAIZHIZAO_OTHER_INBOUND_RESOURCE,
    "receipt_notice_": "kuaizhizao:receipt-notice",
    "sales_delivery_": KUAIZHIZAO_OUTBOUND_RESOURCE,
    "other_outbound_": KUAIZHIZAO_OTHER_OUTBOUND_RESOURCE,
    "purchase_return_": KUAIZHIZAO_PURCHASE_RETURN_RESOURCE,
    "shipment_notice_": KUAIZHIZAO_SHIPMENT_NOTICE_RESOURCE,
    "sales_return_": KUAIZHIZAO_SALES_RETURN_RESOURCE,
    "inspection_incoming_": KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE,
}

_SORTED_TODO_PREFIXES: tuple[str, ...] = tuple(
    sorted(_TODO_PREFIX_TO_RESOURCE.keys(), key=len, reverse=True)
)


def _join_parts(*parts: Optional[str]) -> Optional[str]:
    items = [part.strip() for part in parts if part and str(part).strip()]
    return " - ".join(items) if items else None


def _str_meta_value(value: object) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return text if text else None


def resolve_dashboard_todo_field_resource(
    todo_id: str,
    meta: Optional[dict[str, str]],
) -> Optional[str]:
    if todo_id.startswith("approval_task_"):
        entity_type = (meta or {}).get("entity_type", "").strip()
        if not entity_type:
            return None
        return _APPROVAL_ENTITY_TYPE_TO_RESOURCE.get(entity_type)
    for prefix in _SORTED_TODO_PREFIXES:
        if todo_id.startswith(prefix):
            res = _TODO_PREFIX_TO_RESOURCE[prefix]
            if res in FIELD_PERMISSION_RESOURCE_KINDS:
                return res
            return None
    return None


def _todo_kind(todo_id: str) -> str:
    if todo_id.startswith("approval_task_"):
        return "approval_task"
    for prefix in _SORTED_TODO_PREFIXES:
        if todo_id.startswith(prefix):
            return prefix.rstrip("_")
    last = todo_id.rfind("_")
    if last > 0 and todo_id[last + 1 :].isdigit():
        return todo_id[:last]
    return todo_id


def _rebuild_description_from_meta(todo_id: str, meta: dict[str, str]) -> Optional[str]:
    """仅对副标题含客商字段的待办种类，按脱敏后 meta 重建 description。"""
    kind = _todo_kind(todo_id)
    qty = meta.get("quantity")
    qty_seg = f"数量 {qty}" if qty else None

    if kind == "purchase_receipt":
        return _join_parts(meta.get("supplier_name"), meta.get("warehouse_name"), qty_seg)
    if kind == "receipt_notice":
        planned = meta.get("planned_date")
        planned_seg = f"计划 {planned}" if planned else None
        return _join_parts(
            meta.get("supplier_name"),
            meta.get("purchase_order_code"),
            qty_seg,
            planned_seg,
        )
    if kind == "sales_delivery":
        return _join_parts(meta.get("customer_name"), meta.get("warehouse_name"), qty_seg)
    if kind == "purchase_return":
        return _join_parts(meta.get("supplier_name"), meta.get("warehouse_name"), qty_seg)
    if kind == "shipment_notice":
        return _join_parts(
            meta.get("customer_name"),
            meta.get("sales_order_code"),
            qty_seg,
            meta.get("warehouse_name"),
        )
    if kind == "sales_return":
        return _join_parts(meta.get("customer_name"), meta.get("warehouse_name"), qty_seg)
    if kind == "inspection_incoming":
        return _join_parts(meta.get("material_name"), meta.get("supplier_name"), qty_seg)
    return None


def _extract_mask_payload(meta: dict[str, str]) -> dict[str, Any]:
    return {k: meta[k] for k in meta if k in _MASKABLE_META_COLUMNS}


def _merge_masked_meta_into_item(raw: Any, *, todo_id: str, meta: dict[str, str], masked: dict[str, Any]) -> Any:
    """就地更新 meta/description；失败时返回原对象，不丢弃待办。"""
    new_meta = dict(meta)
    touched_party = False
    for key, value in masked.items():
        if key not in new_meta:
            continue
        if key in _PARTY_META_COLUMNS:
            touched_party = True
        text = _str_meta_value(value)
        if text is None:
            new_meta.pop(key, None)
        else:
            new_meta[key] = text

    updates: dict[str, Any] = {"meta": new_meta or None}
    rebuilt = _rebuild_description_from_meta(todo_id, new_meta)
    if rebuilt is not None:
        updates["description"] = rebuilt
    elif touched_party:
        updates["description"] = rebuilt

    if hasattr(raw, "model_copy"):
        try:
            return raw.model_copy(update=updates)
        except Exception:
            return raw
    if isinstance(raw, dict):
        out = dict(raw)
        out.update(updates)
        return out
    return raw


async def mask_dashboard_todo_item(
    *,
    tenant_id: int,
    user_id: int,
    item: dict[str, Any],
) -> dict[str, Any]:
    """单条待办 dict（TodoItem 序列化形态）脱敏。"""
    todo_id = str(item.get("id") or "")
    meta = item.get("meta")
    if not isinstance(meta, dict) or not meta:
        return item
    resource = resolve_dashboard_todo_field_resource(todo_id, meta)
    if not resource:
        return item
    payload = _extract_mask_payload(meta)
    if not payload:
        return item

    masked = await PermissionPolicyService.apply_field_masks_to_dict(
        tenant_id=tenant_id,
        user_id=user_id,
        resource=resource,
        payload=payload,
    )
    if masked == payload:
        return item
    out = dict(item)
    merged = _merge_masked_meta_into_item(out, todo_id=todo_id, meta=meta, masked=masked)
    return merged if isinstance(merged, dict) else dict(merged)


async def mask_dashboard_todo_items(
    *,
    tenant_id: int,
    user_id: int,
    items: Sequence[Any],
) -> list[Any]:
    """
    批量脱敏待办。按 resource 分组调用 apply_field_masks_to_list，减少重复加载用户策略。
    items 为 TodoItem 或等价 dict。
    """
    if not items:
        return list(items)

    indexed: list[tuple[int, str, dict[str, str], dict[str, Any]]] = []
    for idx, raw in enumerate(items):
        if hasattr(raw, "model_dump"):
            item = raw.model_dump()
        elif isinstance(raw, dict):
            item = raw
        else:
            continue
        todo_id = str(item.get("id") or "")
        meta = item.get("meta")
        if not isinstance(meta, dict) or not meta:
            continue
        resource = resolve_dashboard_todo_field_resource(todo_id, meta)
        if not resource:
            continue
        payload = _extract_mask_payload(meta)
        if not payload:
            continue
        indexed.append((idx, resource, meta, payload))

    if not indexed:
        return list(items)

    out_rows: list[Any] = list(items)
    by_resource: dict[str, list[tuple[int, dict[str, str], dict[str, Any]]]] = {}
    for idx, resource, meta, payload in indexed:
        by_resource.setdefault(resource, []).append((idx, meta, payload))

    for resource, group in by_resource.items():
        payloads = [p for _, _, p in group]
        masked_list = await PermissionPolicyService.apply_field_masks_to_list(
            tenant_id=tenant_id,
            user_id=user_id,
            resource=resource,
            payloads=payloads,
        )
        for (idx, meta, _orig), masked in zip(group, masked_list, strict=True):
            raw = out_rows[idx]
            todo_id = str(
                getattr(raw, "id", None) or (raw.get("id") if isinstance(raw, dict) else "") or ""
            )
            out_rows[idx] = _merge_masked_meta_into_item(
                raw,
                todo_id=todo_id,
                meta=meta,
                masked=masked,
            )

    return out_rows