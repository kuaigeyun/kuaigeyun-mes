"""销售出库单送货单 PRINT_002 纸面：原版式、左对齐、批次号、无价格。"""

from apps.kuaizhizao.print.sales_delivery_print_002_delivery import (
    SALES_DELIVERY_PRINT_002_DELIVERY_CODE,
    SALES_DELIVERY_PRINT_002_DELIVERY_HTML,
    sales_delivery_print_002_paper_preset,
)


def test_print_002_code_and_default():
    preset = sales_delivery_print_002_paper_preset()
    assert preset["code"] == SALES_DELIVERY_PRINT_002_DELIVERY_CODE
    assert preset["code"] == "SALES_DELIVERY_PRINT_002"
    assert preset["is_default"] is True
    assert preset["config"]["document_type"] == "sales_delivery"


def test_print_002_header_stays_left_and_has_batch_without_price():
    html = SALES_DELIVERY_PRINT_002_DELIVERY_HTML
    assert ".company, .company-name" in html
    assert "text-align: left" in html
    assert "table.grid td { text-align: left; }" in html
    assert "<th>批次号</th>" in html
    assert "item.batch_number" in html
    assert "含税单价" not in html
    assert "含税金额" not in html
    assert "金额（大写）" not in html
    assert "unit_price" not in html
    assert "total_amount" not in html
    assert "@page { size: 210mm 148mm;" in html
