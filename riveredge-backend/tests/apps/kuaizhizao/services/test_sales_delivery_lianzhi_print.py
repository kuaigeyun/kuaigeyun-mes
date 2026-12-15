"""连枝横销售出库单送货单纸面模板契约。"""

from apps.kuaizhizao.print.document_qrcode import DOCUMENT_PRINT_QRCODE_SIZE
from apps.kuaizhizao.print.sales_delivery_lianzhi_print import (
    LIANZHI_PAPER_MIN_BODY_ROWS,
    LIANZHI_PRINT_TENANT_IDS,
    SALES_DELIVERY_LIANZHI_PRINT_HTML,
    sales_delivery_lianzhi_print_preset,
)


def test_lianzhi_tenant_scope():
    assert LIANZHI_PRINT_TENANT_IDS == frozenset({1, 2, 3, 4, 5, 6})


def test_preset_document_type_is_sales_delivery():
    preset = sales_delivery_lianzhi_print_preset()
    assert preset["config"]["document_type"] == "sales_delivery"


def test_lianzhi_template_has_batch_no_column():
    assert "批次号" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "row.batch_number" in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_line_material_columns():
    assert "<th>物料名称</th>" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "<th>材质</th>" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "<th>规格</th>" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "<th>材料</th>" not in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "<th>技术要求</th>" not in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "row.material_name" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "row.material_texture" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "row.material_spec" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "row.customer_order_no" in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_uses_delivery_quantity():
    assert "row.delivery_quantity" in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_no_price_columns():
    assert "<th>单价</th>" not in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "<th>金额</th>" not in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "unit_price" not in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "total_amount" not in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_paper_header_lines_always_rendered():
    assert "堰新东路18号" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "83077842" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "经营：PVD镀膜涂层" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "无锡连枝横科技有限公司" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "{% if company_address %}" not in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_matches_paper_labels():
    assert "① 存根 白" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "存根 白" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "客户 红" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "请款 黄" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "送货：" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "快递：□" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "内部识别码" not in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_qrcode():
    assert "document_qrcode" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert f"| qrcode(size={DOCUMENT_PRINT_QRCODE_SIZE})" in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_paper_terms_line():
    assert "说明: 收货后如发现数量或质量问题" in SALES_DELIVERY_LIANZHI_PRINT_HTML
    assert "lz-terms-cell" in SALES_DELIVERY_LIANZHI_PRINT_HTML


def test_lianzhi_template_min_body_rows_compact_for_single_page():
    assert LIANZHI_PAPER_MIN_BODY_ROWS == 5
    assert "5 - _lz_rows" in SALES_DELIVERY_LIANZHI_PRINT_HTML