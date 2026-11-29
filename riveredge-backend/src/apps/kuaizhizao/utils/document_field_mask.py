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