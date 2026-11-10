from apps.kuaizhizao.print.red_voucher_presets import (
    PURCHASE_RECEIPT_RED_VOUCHER_PRESET_VERSION,
    patch_purchase_receipt_red_voucher_schema,
)


def test_patch_inserts_location_after_warehouse_column():
    schema = {
        "blocks": [
            {
                "type": "detail_table",
                "collection": "items",
                "columns": [
                    {"key": "material_code", "label": "物料编码"},
                    {"key": "warehouse_name", "label": "收货仓库"},
                    {"key": "total_amount", "label": "金额"},
                ],
            }
        ]
    }
    assert patch_purchase_receipt_red_voucher_schema(schema) is True
    cols = schema["blocks"][0]["columns"]
    assert cols[2]["key"] == "location_name"
    assert cols[2]["label"] == "库位"
    assert schema["preset_version"] == PURCHASE_RECEIPT_RED_VOUCHER_PRESET_VERSION


def test_patch_idempotent_when_location_exists():
    schema = {
        "blocks": [
            {
                "type": "detail_table",
                "collection": "items",
                "columns": [
                    {"key": "warehouse_name", "label": "收货仓库"},
                    {"key": "location_code", "label": "库位"},
                ],
            }
        ]
    }
    assert patch_purchase_receipt_red_voucher_schema(schema) is False
