from apps.kuaizhizao.print.red_voucher_presets import (
    PURCHASE_RECEIPT_RED_VOUCHER_PRESET_VERSION,
    patch_purchase_receipt_red_voucher_html,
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


def test_patch_monolithic_html_inserts_location_column():
  snippet = (
        '<h1 class="title">采购入库单</h1>'
        "<th>收货仓库</th><th>金额</th>"
        '<td>{{ item.warehouse_name or warehouse_name or "" }}</td>'
        '<td class="num">{{ item.total_amount or "" }}</td>'
    )
    patched, changed = patch_purchase_receipt_red_voucher_html(snippet)
    assert changed is True
    assert "<th>库位</th>" in patched
    assert "location_name" in patched


def test_patch_text_block_in_schema():
    schema = {
        "blocks": [
            {
                "type": "text",
                "content": (
                    "采购入库单<th>收货仓库</th><th>金额</th>"
                    '{{ item.warehouse_name or warehouse_name or "" }}'
                    '{{ item.total_amount or "" }}'
                ),
            }
        ]
    }
    assert patch_purchase_receipt_red_voucher_schema(schema) is True
    assert "库位" in schema["blocks"][0]["content"]
