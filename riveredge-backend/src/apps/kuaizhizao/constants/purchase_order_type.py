"""采购订单/入库单业务类型（与金蝶标准采购、资产采购对齐）。"""

from __future__ import annotations

from typing import Iterable, Optional, Set

from apps.master_data.constants.material_inventory_category import (
    INVENTORY_CATEGORY_ASSET,
    normalize_material_inventory_category,
)
from infra.exceptions.exceptions import BusinessLogicError, ValidationError

PURCHASE_ORDER_TYPE_STANDARD = "标准采购"
PURCHASE_ORDER_TYPE_ASSET = "资产采购"

ALLOWED_PURCHASE_ORDER_TYPES = frozenset(
    {PURCHASE_ORDER_TYPE_STANDARD, PURCHASE_ORDER_TYPE_ASSET}
)


def normalize_purchase_order_type(value: Optional[str]) -> str:
    raw = str(value or "").strip()
    if not raw or raw == "框架协议":
        return PURCHASE_ORDER_TYPE_STANDARD
    if raw not in ALLOWED_PURCHASE_ORDER_TYPES:
        raise ValidationError(
            f"采购类型无效：{raw}，仅支持「{PURCHASE_ORDER_TYPE_STANDARD}」或「{PURCHASE_ORDER_TYPE_ASSET}」"
        )
    return raw


def assert_purchase_order_type_matches_material_categories(
    order_type: str,
    categories: Set[Optional[str]],
    *,
    document_label: str = "单据",
) -> None:
    """校验单据头采购类型与行物料存货类别一致。"""
    normalized_type = normalize_purchase_order_type(order_type)
    if not categories:
        return
    asset = INVENTORY_CATEGORY_ASSET
    has_asset = asset in categories
    non_asset = {c for c in categories if c not in (asset, None)}
    if normalized_type == PURCHASE_ORDER_TYPE_ASSET:
        if non_asset:
            raise BusinessLogicError(
                f"{document_label}为「{PURCHASE_ORDER_TYPE_ASSET}」，明细不得包含非固定资产物料，请改采购类型或更换物料"
            )
        if not has_asset:
            raise BusinessLogicError(
                f"{document_label}为「{PURCHASE_ORDER_TYPE_ASSET}」，明细须为固定资产类物料"
            )
        return
    if has_asset:
        raise BusinessLogicError(
            f"{document_label}为「{PURCHASE_ORDER_TYPE_STANDARD}」，明细不得包含固定资产物料，请改为「{PURCHASE_ORDER_TYPE_ASSET}」或更换物料"
        )


async def load_and_assert_purchase_order_type_materials(
    tenant_id: int,
    order_type: str,
    material_ids: Iterable[int],
    *,
    document_label: str = "单据",
) -> None:
    from apps.master_data.models.material import Material

    ids = sorted({int(mid) for mid in material_ids if int(mid or 0) > 0})
    if not ids:
        return
    rows = await Material.filter(
        tenant_id=tenant_id,
        id__in=ids,
        deleted_at__isnull=True,
    ).values("inventory_category")
    categories = {
        normalize_material_inventory_category(row.get("inventory_category")) for row in rows
    }
    assert_purchase_order_type_matches_material_categories(
        order_type,
        categories,
        document_label=document_label,
    )
