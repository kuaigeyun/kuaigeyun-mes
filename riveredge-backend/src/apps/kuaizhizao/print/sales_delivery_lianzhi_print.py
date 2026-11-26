"""连枝横 — 销售出库单纸质送货单版式（明细含批次号，不展示价格）。租户 2～5 专用。"""

from __future__ import annotations

from apps.kuaizhizao.print.document_qrcode import DOCUMENT_PRINT_QRCODE_SIZE

SALES_DELIVERY_LIANZHI_PRINT_CODE = "SALES_DELIVERY_PRINT_LIANZHI"
SALES_DELIVERY_LIANZHI_PRINT_NAME = "送货单（连枝横）"
LIANZHI_SALES_DELIVERY_LAYOUT_VERSION = "lianzhi_sales_delivery_v8"
LIANZHI_SALES_DELIVERY_TEMPLATE_BODY_MARK = "lz-copy-rail"
LIANZHI_PAPER_MIN_BODY_ROWS = 5

# 生产：2=无锡连枝横；6=连枝横测试（此前未挂模板会落到通用 PRINT_002）
LIANZHI_PRINT_TENANT_IDS = frozenset({1, 2, 3, 4, 5, 6})

# 纸样单头固定三行（租户 2～5 专用模板，与纸质送货单一致）
LIANZHI_PAPER_COMPANY_NAME = "无锡连枝横科技有限公司"
LIANZHI_PAPER_ADDRESS_LINE = "地址：无锡市惠山区堰新东路18号A区C21栋"
LIANZHI_PAPER_CONTACT_LINE = "TEL: 0510-83077842  83071529    FAX: 0510-83073061"
LIANZHI_PAPER_BUSINESS_LINE = (
    "经营：PVD镀膜涂层、真空热处理、真空离子氮化、真空气氮、真空高压气淬、深冷处理、"
    "-196超深冷处理、时效、回火、调质处理、精密机械零件、配件生产、加工等。"
)
LIANZHI_PAPER_TERMS_LINE = (
    "说明: 收货后如发现数量或质量问题，必须在收货后七天内经书面形式传至我司，"
    "我司会及时处理，逾期概不负责。"
)

SALES_DELIVERY_LIANZHI_PRINT_HTML = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  @page { size: 210mm 148mm; margin: 6mm 10mm 6mm 8mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0;
    font-family: "SimSun", "Songti SC", serif;
    font-size: 11pt; color: #000; line-height: 1.35;
  }
  .lz-sheet { width: 100%; max-width: 190mm; margin: 0 auto; }
  .lz-doc-main { width: 100%; }
  table.lz-head-split {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin: 0 0 2px;
  }
  table.lz-head-split td {
    border: none;
    vertical-align: top;
    padding: 0;
  }
  table.lz-head-split .lz-head-left { padding-right: 6mm; }
  table.lz-head-split .lz-head-right {
    width: 48mm;
    text-align: right;
  }
  .lz-head-company {
    text-align: left;
    font-weight: 700;
    font-size: 17pt;
    margin: 0 0 3px;
  }
  table.lz-head-meta {
    width: 100%;
    border-collapse: collapse;
    margin: 0;
  }
  table.lz-head-meta td {
    border: none;
    text-align: left;
    font-size: 10.5pt;
    line-height: 1.5;
    padding: 0;
  }
  table.lz-title-table {
    width: 100%;
    border-collapse: collapse;
    margin: 0 0 4px;
    table-layout: fixed;
  }
  table.lz-title-table td {
    border: none;
    padding: 0;
    vertical-align: middle;
  }
  table.lz-title-table .lz-title-side {
    width: 170px;
  }
  table.lz-title-table .lz-title-center {
    text-align: center;
    vertical-align: middle;
  }
  .lz-title {
    display: inline-block;
    font-size: 24pt;
    font-weight: 700;
    letter-spacing: 6px;
    margin: 0;
    padding-left: 6px;
  }
  table.lz-title-table .lz-meta-cell {
    text-align: right;
    vertical-align: top;
    font-size: 9.5pt;
    line-height: 1.45;
  }
  .lz-qr img {
    width: 62px;
    height: 62px;
    display: block;
    margin: 0 0 2px auto;
  }
  table.lz-customer-row {
    width: 100%;
    border-collapse: collapse;
    font-size: 11pt;
    margin: 0 0 5px;
    table-layout: fixed;
  }
  table.lz-customer-row td {
    border: none;
    vertical-align: bottom;
    padding: 0 0 2px;
  }
  table.lz-customer-row .lz-cus-left {
    width: 58%;
    border-bottom: 1px solid #000;
    padding-right: 8px;
  }
  table.lz-customer-row .lz-cus-right {
    width: 42%;
    border-bottom: 1px solid #000;
    padding-left: 12px;
  }
  .lz-grid-wrap {
    position: relative;
    width: 100%;
    padding-right: 14px;
  }
  .lz-copy-rail {
    position: absolute;
    top: 24px;
    right: 0;
    width: 14px;
    font-size: 9pt;
    line-height: 1.5;
    text-align: center;
  }
  .lz-copy-rail .lz-copy-item {
    writing-mode: vertical-rl;
    text-orientation: mixed;
    margin: 0 0 14px;
    white-space: nowrap;
  }
  table.lz-grid {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    border: 1px solid #000;
    font-size: 10.5pt;
  }
  table.lz-grid th,
  table.lz-grid td {
    border: 1px solid #000;
    padding: 2px 3px;
    vertical-align: middle;
    word-break: break-all;
    line-height: 1.25;
  }
  table.lz-grid th {
    text-align: center;
    font-weight: 700;
    height: 24px;
  }
  table.lz-grid tbody td {
    height: 20px;
  }
  table.lz-grid td.num {
    text-align: center;
    white-space: nowrap;
    font-size: 10pt;
  }
  table.lz-grid td.center { text-align: center; }
  table.lz-grid td.text-left { text-align: left; }
  table.lz-grid tfoot td.lz-terms-cell {
    text-align: left;
    font-size: 10.5pt;
    line-height: 1.45;
    padding: 4px 5px;
    font-weight: normal;
    height: auto;
  }
  table.lz-sign-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
    font-size: 11pt;
    table-layout: fixed;
  }
  table.lz-sign-table td {
    border: none;
    vertical-align: bottom;
    padding: 6px 0 0;
    white-space: nowrap;
  }
  table.lz-sign-table .lz-recv-line {
    border-bottom: 1px solid #000;
    display: inline-block;
    width: 100%;
    max-width: 90px;
    min-height: 1.1em;
    vertical-align: bottom;
  }
</style>
</head>
<body>
<div class="lz-sheet">
  <div class="lz-doc-main">
  <table class="lz-head-split">
    <tr>
      <td class="lz-head-left">
        <div class="lz-head-company">{{ company_name or site_name or """ + repr(LIANZHI_PAPER_COMPANY_NAME) + """ }}</div>
        <table class="lz-head-meta">
          <tr><td>{{ company_address or """ + repr(LIANZHI_PAPER_ADDRESS_LINE) + """ }}</td></tr>
          <tr><td>{{ company_contact_info or """ + repr(LIANZHI_PAPER_CONTACT_LINE) + """ }}</td></tr>
          <tr><td>{{ company_description or """ + repr(LIANZHI_PAPER_BUSINESS_LINE) + """ }}</td></tr>
        </table>
      </td>
      <td class="lz-head-right">
        {% if document_qrcode %}
        <div class="lz-qr">
          <img src="{{ document_qrcode | qrcode(size=""" + str(DOCUMENT_PRINT_QRCODE_SIZE) + """) }}" alt="" />
        </div>
        {% endif %}
        <div>送货日期：{{ delivery_date_label or (delivery_time[:10]|replace("-", "/") if delivery_time else (created_at[:10]|replace("-", "/") if created_at else "")) }}</div>
        <div>送货单号：{{ code or "" }}</div>
      </td>
    </tr>
  </table>
  <table class="lz-title-table">
    <tr>
      <td class="lz-title-center"><div class="lz-title">送货单</div></td>
    </tr>
  </table>
  <table class="lz-customer-row">
    <tr>
      <td class="lz-cus-left">客户：{{ customer_name or "" }}</td>
      <td class="lz-cus-right">备注：{{ notes or "" }}</td>
    </tr>
  </table>
  <div class="lz-grid-wrap">
  <div class="lz-copy-rail">
    <div class="lz-copy-item">① 存根 白</div>
    <div class="lz-copy-item">② 客户 红</div>
    <div class="lz-copy-item">③ 请款 黄</div>
  </div>
  <table class="lz-grid">
    <colgroup>
      <col style="width:9%" />
      <col style="width:12%" />
      <col style="width:12%" />
      <col style="width:9%" />
      <col style="width:12%" />
      <col style="width:7%" />
      <col style="width:10%" />
      <col style="width:7%" />
      <col style="width:12%" />
      <col style="width:10%" />
    </colgroup>
    <thead>
      <tr>
        <th>客订单号</th>
        <th>物料名称</th>
        <th>材质</th>
        <th>料号</th>
        <th>规格</th>
        <th>计价方式</th>
        <th>数量</th>
        <th>重量</th>
        <th>批次号</th>
        <th>备注</th>
      </tr>
    </thead>
    <tbody>
      {% for row in items %}
      <tr>
        <td class="center">{{ row.customer_order_no or "" }}</td>
        <td class="text-left">{{ row.material_name or "" }}</td>
        <td class="text-left">{{ row.material_texture or "" }}</td>
        <td class="center">{{ row.material_code or "" }}</td>
        <td class="center">{{ row.material_spec or "" }}</td>
        <td class="center">{{ row.pricing_method or row.material_unit or "" }}</td>
        <td class="num">{% if row.delivery_quantity is not none and row.delivery_quantity != "" %}{% set _dq = row.delivery_quantity|float %}{% if _dq == _dq|round(0) %}{{ _dq|int }}{% else %}{{ row.delivery_quantity }}{% endif %}{% endif %}</td>
        <td class="num">{{ row.weight or "" }}</td>
        <td class="center">{{ row.batch_number or "" }}</td>
        <td class="center">{{ row.notes or "" }}</td>
      </tr>
      {% endfor %}
      {% set _lz_rows = items|length %}
      {% set _lz_pad = """ + str(LIANZHI_PAPER_MIN_BODY_ROWS) + """ - _lz_rows %}
      {% if _lz_pad > 0 %}
      {% for _lz_i in range(_lz_pad) %}
      <tr>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
        <td class="lz-empty"></td>
      </tr>
      {% endfor %}
      {% endif %}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="10" class="lz-terms-cell">""" + LIANZHI_PAPER_TERMS_LINE + """</td>
      </tr>
    </tfoot>
  </table>
  </div>
  <table class="lz-sign-table">
    <tr>
      <td width="22%">制单人：{{ created_by_name or "" }}</td>
      <td width="22%">审核人：{{ reviewer_name or "" }}</td>
      <td width="18%">送货：&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</td>
      <td width="12%">快递：□</td>
      <td width="26%">收货人：<span class="lz-recv-line"></span></td>
    </tr>
  </table>
  </div>
</div>
</body>
</html>
"""


def sales_delivery_lianzhi_print_preset() -> dict:
    return {
        "name": SALES_DELIVERY_LIANZHI_PRINT_NAME,
        "code": SALES_DELIVERY_LIANZHI_PRINT_CODE,
        "type": "html",
        "description": "连枝横销售出库单送货单纸面：抬头、批次号明细，不展示单价与金额",
        "content": SALES_DELIVERY_LIANZHI_PRINT_HTML,
        "config": {
            "document_type": "sales_delivery",
            "engine": "jinja2",
            "strict_variables": False,
            "preset_kind": "sales_delivery_lianzhi",
            "lianzhi_layout_version": LIANZHI_SALES_DELIVERY_LAYOUT_VERSION,
            "default_for_document_types": ["sales_delivery"],
            "page": {"size": "210mm 148mm", "orientation": "landscape", "margin": "6mm 10mm 6mm 8mm"},
        },
        "is_active": True,
        "is_default": True,
    }