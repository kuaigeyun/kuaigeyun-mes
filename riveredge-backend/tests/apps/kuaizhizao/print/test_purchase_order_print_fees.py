from core.schemas.print_template import PrintTemplateCompileRequest
from core.services.print.print_template_service import PrintTemplateService
from core.services.print.template_renderer import render_jinja_template
from apps.kuaizhizao.print.designer_presets import DOCUMENT_LAYOUTS, build_designer_schema
from apps.kuaizhizao.print.purchase_order_fee_print import build_purchase_order_fee_print_rows
from apps.kuaizhizao.services.print_template_presets import (
    patch_purchase_order_print_fee_details,
    patch_purchase_order_print_tax_inclusive_amount,
)


def test_purchase_order_tax_exclusive_column_is_wide_enough_for_header():
    from apps.kuaizhizao.print.designer_presets import (
        PO_PRINT_TAX_EXCLUSIVE_AMOUNT_WIDTH,
        _TABLE_COLUMNS,
    )

    column = next(
        col
        for col in _TABLE_COLUMNS["purchase_order"]
        if col["key"] == "tax_exclusive_amount"
    )
    assert column["width"] == PO_PRINT_TAX_EXCLUSIVE_AMOUNT_WIDTH == "13%"


def test_purchase_order_preset_hides_empty_fee_table_and_prints_fee_amount():
    schema = build_designer_schema(DOCUMENT_LAYOUTS["purchase_order"])
    compiled = PrintTemplateService.compile_designer_schema(
        PrintTemplateCompileRequest(source_type="designer_json", source=schema)
    )
    template = str(compiled["compiled_template"])
    assert "{% if fee_details %}" in template
    assert "费用明细" in template
    assert "费用金额" in template
    assert "{{ notes }}" in template

    header_note = "462*47=21714元 电缆线现款结算"
    rendered = render_jinja_template(template, {"notes": header_note, "items": []})
    assert header_note in rendered

    with_fee = render_jinja_template(
        template,
        {
            "total_quantity": "1.00",
            "tax_inclusive_amount": "800.00",
            "fee_amount": "50.00",
            "fee_details": [
                {
                    "type_label": "物流费",
                    "amount": "50",
                    "bearer_label": "我方",
                    "notes": "9个点专票",
                }
            ],
            "items": [],
        },
    )
    assert "物流费" in with_fee
    assert "50.00" in with_fee
    assert "我方" in with_fee
    assert "费用金额" in with_fee

    without_fee = render_jinja_template(
        template,
        {
            "total_quantity": "1.00",
            "tax_inclusive_amount": "800.00",
            "fee_amount": "0.00",
            "fee_details": [],
            "items": [],
        },
    )
    assert "费用明细" not in without_fee
    assert "费用金额" not in without_fee


def test_existing_purchase_order_schema_gains_fee_block():
    schema = {
        "version": "v1",
        "blocks": [
            {
                "type": "detail_table",
                "collection": "items",
                "columns": [{"key": "material_name", "label": "物料名称"}],
            },
            {
                "type": "text",
                "content": "总数量：{{ total_quantity | number }}    含税金额：{{ tax_inclusive_amount | money }}",
            },
        ],
    }
    assert patch_purchase_order_print_fee_details(schema) is True
    assert patch_purchase_order_print_fee_details(schema) is False
    assert patch_purchase_order_print_tax_inclusive_amount(schema) is True
    fee = next(
        block
        for block in schema["blocks"]
        if block.get("collection") == "fee_details"
    )
    assert fee["hideWhenEmpty"] is True
    assert fee["sectionTitle"] == "费用明细"
    assert schema["blocks"][1] is fee
    assert "fee_amount" in schema["blocks"][2]["content"]


def test_fee_rows_use_dictionary_label_and_bearer():
    rows = build_purchase_order_fee_print_rows(
        [
            {
                "type": "LOGISTICS",
                "amount": 50,
                "bearer": "our_side",
                "notes": "9个点专票",
            }
        ],
        {"LOGISTICS": "物流费"},
    )
    assert rows == [
        {
            "type_label": "物流费",
            "amount": 50,
            "bearer_label": "我方",
            "notes": "9个点专票",
        }
    ]
