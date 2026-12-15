from apps.kuaizhizao.print.designer_presets import DOCUMENT_LAYOUTS, build_designer_schema
from apps.kuaizhizao.services.print_template_presets import (
    patch_payment_application_print_department_field,
    patch_print_count_header_field,
)


def _field_keys(blocks: object) -> set[str]:
    keys: set[str] = set()
    if isinstance(blocks, list):
        for item in blocks:
            keys.update(_field_keys(item))
        return keys
    if not isinstance(blocks, dict):
        return keys
    if blocks.get("type") == "field":
        key = str(blocks.get("key") or "").strip()
        if key:
            keys.add(key)
    keys.update(_field_keys(blocks.get("blocks")))
    keys.update(_field_keys(blocks.get("cols")))
    return keys


def test_payment_application_preset_includes_advance_payee():
    layout = DOCUMENT_LAYOUTS["payment_application"]
    assert ("领款人", "advance_payee_name") in layout.info_items
    schema = build_designer_schema(layout)
    assert "advance_payee_name" in _field_keys(schema.get("blocks"))
    assert "print_count" in _field_keys(schema.get("blocks"))


def test_other_expense_preset_includes_print_count():
    schema = build_designer_schema(DOCUMENT_LAYOUTS["other_expense"])
    assert "print_count" in _field_keys(schema.get("blocks"))


def test_patch_print_count_after_print_time():
    schema = {
        "blocks": [
            {
                "type": "columns",
                "cols": [
                    {"blocks": [{"type": "field", "key": "code", "label": "单号"}]},
                    {
                        "blocks": [
                            {"type": "field", "key": "print_time", "label": "打印时间"},
                        ]
                    },
                ],
            }
        ]
    }
    assert patch_print_count_header_field(schema) is True
    right = schema["blocks"][0]["cols"][1]["blocks"]
    assert [block["key"] for block in right] == ["print_time", "print_count"]
    assert patch_print_count_header_field(schema) is False


def test_patch_payment_application_print_adds_advance_payee():
    schema = {
        "blocks": [
            {"type": "text", "content": "基本信息"},
            {
                "type": "columns",
                "cols": [
                    {
                        "blocks": [
                            {"type": "field", "key": "supplier_name", "label": "供应商"},
                            {"type": "field", "key": "department_name", "label": "申请部门"},
                        ]
                    },
                    {
                        "blocks": [
                            {"type": "field", "key": "payment_method", "label": "付款方式"},
                        ]
                    },
                ],
            },
        ]
    }
    assert patch_payment_application_print_department_field(schema) is True
    assert "advance_payee_name" in _field_keys(schema["blocks"])
    assert patch_payment_application_print_department_field(schema) is False
