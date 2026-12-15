from apps.master_data.constants.material_inventory_category import INVENTORY_CATEGORY_ASSET
from apps.kuaiconnect.services.inbound_sync.material_sync_service import (
    material_sync_inventory_category_for_code,
    merge_material_defaults_default_tax_rate,
    resolve_material_sync_default_tax_rate_percent,
)


def test_resolve_tax_from_cosmic_taxrate_field():
    row = {"default_tax_rate": 13}
    assert resolve_material_sync_default_tax_rate_percent(row) == 13


def test_resolve_tax_from_decimal_ratio():
    row = {"taxrate.taxrate": 0.13}
    assert resolve_material_sync_default_tax_rate_percent(row) == 13


def test_resolve_tax_from_v13_code():
    row = {"taxrate_number": "V13"}
    assert resolve_material_sync_default_tax_rate_percent(row) == 13


def test_resolve_tax_one_percent():
    row = {"taxrate.taxrate": 1}
    assert resolve_material_sync_default_tax_rate_percent(row) == 1


def test_code_prefix_99_is_asset_inventory_category():
    assert material_sync_inventory_category_for_code("99001") == INVENTORY_CATEGORY_ASSET
    assert material_sync_inventory_category_for_code(" 99.01 ") == INVENTORY_CATEGORY_ASSET
    assert material_sync_inventory_category_for_code("19901") is None
    assert material_sync_inventory_category_for_code("1001") is None


def test_merge_defaults_preserves_other_keys():
    merged = merge_material_defaults_default_tax_rate(
        {"sales": {"defaultSalePrice": 100}}, 13
    )
    assert merged["defaultTaxRate"] == 13
    assert merged["sales"]["defaultSalePrice"] == 100