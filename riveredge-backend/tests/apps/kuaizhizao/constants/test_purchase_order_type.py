"""采购类型与金蝶 variant 路由单测。"""

import pytest

from apps.kuaizhizao.constants.purchase_order_type import (
    PURCHASE_ORDER_TYPE_ASSET,
    PURCHASE_ORDER_TYPE_STANDARD,
    assert_purchase_order_type_matches_material_categories,
    normalize_purchase_order_type,
)
from apps.master_data.constants.material_inventory_category import INVENTORY_CATEGORY_ASSET
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


def test_normalize_purchase_order_type_maps_framework_to_standard():
    assert normalize_purchase_order_type("框架协议") == PURCHASE_ORDER_TYPE_STANDARD


def test_normalize_rejects_unknown():
    with pytest.raises(ValidationError):
        normalize_purchase_order_type("寄售采购")


def test_asset_type_requires_asset_materials():
    assert_purchase_order_type_matches_material_categories(
        PURCHASE_ORDER_TYPE_ASSET,
        {INVENTORY_CATEGORY_ASSET},
    )


def test_standard_type_rejects_asset_line():
    with pytest.raises(BusinessLogicError):
        assert_purchase_order_type_matches_material_categories(
            PURCHASE_ORDER_TYPE_STANDARD,
            {INVENTORY_CATEGORY_ASSET},
        )


