"""快制造单据 API 响应字段脱敏（角色字段权限真源）。"""

from __future__ import annotations

from typing import Any, Sequence, Type, TypeVar

from pydantic import BaseModel

from core.services.authorization.permission_policy_service import PermissionPolicyService

T = TypeVar("T", bound=BaseModel)

# 仓储执行读 API 与 field_permission_resource_registry 资源码对齐
KUAIZHIZAO_OUTBOUND_RESOURCE = "kuaizhizao:outbound"
KUAIZHIZAO_INBOUND_RESOURCE = "kuaizhizao:inbound"
KUAIZHIZAO_SALES_RETURN_RESOURCE = "kuaizhizao:sales-return"
KUAIZHIZAO_PURCHASE_RETURN_RESOURCE = "kuaizhizao:purchase-return"
KUAIZHIZAO_OTHER_INBOUND_RESOURCE = "kuaizhizao:other-inbound"
KUAIZHIZAO_OTHER_OUTBOUND_RESOURCE = "kuaizhizao:other-outbound"
KUAIZHIZAO_MATERIAL_BORROW_RESOURCE = "kuaizhizao:material-borrow"
KUAIZHIZAO_MATERIAL_RETURN_RESOURCE = "kuaizhizao:material-return"
KUAIZHIZAO_CUSTOMER_MATERIAL_REGISTRATION_RESOURCE = (
    "kuaizhizao:warehouse-management-customer-material-registration"
)
KUAIZHIZAO_PURCHASE_ORDER_RESOURCE = "kuaizhizao:purchase-order"
KUAIZHIZAO_SALES_CONTRACT_RESOURCE = "kuaizhizao:sales-contract"
KUAIZHIZAO_PURCHASE_REQUISITION_RESOURCE = "kuaizhizao:purchase-requisition"
KUAIZHIZAO_SHIPMENT_NOTICE_RESOURCE = "kuaizhizao:shipment-notice"
KUAIZHIZAO_DELIVERY_NOTICE_RESOURCE = "kuaizhizao:delivery-notice"
KUAIZHIZAO_PAYMENT_APPLICATION_RESOURCE = "kuaizhizao:payment-application"
KUAIZHIZAO_SALES_REVIEW_RESOURCE = "kuaizhizao:sales-review"
KUAIZHIZAO_SALES_ORDER_CHANGE_RESOURCE = "kuaizhizao:sales-order-change"
KUAIZHIZAO_SALES_FORECAST_RESOURCE = "kuaizhizao:sales-forecast"
KUAIZHIZAO_WORK_ORDER_RESOURCE = "kuaizhizao:work-order"
KUAICAIWU_RECEIVABLE_RESOURCE = "kuaicaiwu:receivable"
KUAICAIWU_PAYABLE_RESOURCE = "kuaicaiwu:payable"
KUAICAIWU_PAYMENT_RESOURCE = "kuaicaiwu:payment"
KUAICAIWU_PURCHASE_INVOICE_RESOURCE = "kuaicaiwu:purchase-invoice"
KUAIZHIZAO_QUALITY_INCOMING_INSPECTION_RESOURCE = (
    "kuaizhizao:quality-management-incoming-inspection"
)
KUAIZHIZAO_QUALITY_PROCESS_INSPECTION_RESOURCE = (
    "kuaizhizao:quality-management-process-inspection"
)
KUAIZHIZAO_QUALITY_FINISHED_GOODS_INSPECTION_RESOURCE = (
    "kuaizhizao:quality-management-finished-goods-inspection"
)
KUAIZHIZAO_QUALITY_OQC_INSPECTION_RESOURCE = "kuaizhizao:quality-management-oqc-inspection"
KUAIZHIZAO_QUALITY_OUTSOURCE_INSPECTION_RESOURCE = (
    "kuaizhizao:quality-management-outsource-inspection"
)


def _to_payload(obj: Any) -> dict[str, Any]:
    if isinstance(obj, BaseModel):
        return obj.model_dump()
    if isinstance(obj, dict):
        return dict(obj)
    raise TypeError(f"unsupported field mask payload: {type(obj)!r}")


async def mask_kuaizhizao_dict(
    *,
    tenant_id: int,
    user_id: int,
    resource: str,
    payload: dict[str, Any],
    items_key: str = "items",
) -> dict[str, Any]:
    masked = await PermissionPolicyService.apply_field_masks_to_dict(
        tenant_id=tenant_id,
        user_id=user_id,
        resource=resource,
        payload=payload,
    )
    raw_items = payload.get(items_key)
    if isinstance(raw_items, list) and raw_items:
        item_payloads = [_to_payload(row) for row in raw_items]
        masked_items = await PermissionPolicyService.apply_field_masks_to_list(
            tenant_id=tenant_id,
            user_id=user_id,
            resource=resource,
            payloads=item_payloads,
        )
        masked[items_key] = masked_items
    return masked


async def mask_kuaizhizao_model(
    *,
    tenant_id: int,
    user_id: int,
    resource: str,
    model: T,
    items_key: str = "items",
) -> T:
    masked = await mask_kuaizhizao_dict(
        tenant_id=tenant_id,
        user_id=user_id,
        resource=resource,
        payload=_to_payload(model),
        items_key=items_key,
    )
    return model.__class__(**masked)


async def mask_kuaizhizao_page(
    *,
    tenant_id: int,
    user_id: int,
    resource: str,
    page: dict[str, Any],
    rows_key: str = "data",
    row_items_key: str = "items",
) -> dict[str, Any]:
    """分页/列表响应：`page[rows_key]` 每行含可选明细 `row_items_key`。"""
    out = dict(page)
    rows = out.get(rows_key)
    if not isinstance(rows, list) or not rows:
        return out
    masked_rows: list[Any] = []
    for row in rows:
        payload = _to_payload(row)
        masked = await mask_kuaizhizao_dict(
            tenant_id=tenant_id,
            user_id=user_id,
            resource=resource,
            payload=payload,
            items_key=row_items_key,
        )
        if isinstance(row, BaseModel):
            masked_rows.append(row.__class__(**masked))
        else:
            masked_rows.append(masked)
    out[rows_key] = masked_rows
    return out


async def mask_kuaizhizao_model_list(
    *,
    tenant_id: int,
    user_id: int,
    resource: str,
    models: Sequence[T],
    model_class: Type[T],
) -> list[T]:
    if not models:
        return []
    payloads = [_to_payload(row) for row in models]
    masked_payloads = await PermissionPolicyService.apply_field_masks_to_list(
        tenant_id=tenant_id,
        user_id=user_id,
        resource=resource,
        payloads=payloads,
    )
    return [model_class(**row) for row in masked_payloads]