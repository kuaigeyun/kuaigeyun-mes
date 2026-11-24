"""销售出库单送货单 PRINT_002 连枝横纸面（在既有 002 版式上：加批次号、不展示价格）。"""

from __future__ import annotations

SALES_DELIVERY_PRINT_002_DELIVERY_CODE = "SALES_DELIVERY_PRINT_002"
SALES_DELIVERY_PRINT_002_PAPER_LAYOUT_VERSION = "sales_delivery_print_002_paper_v1"

# 与生产租户 2 原 SALES_DELIVERY_PRINT_002 同源，仅明细列与表底金额区按纸样收紧
SALES_DELIVERY_PRINT_002_DELIVERY_HTML = """<style>
  @page { size: 210mm 148mm; margin: 6mm 8mm 6mm 8mm; }
  html, body { width: 100%; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0 !important; padding: 0 !important; font-family: 'Noto Sans CJK SC', 'Noto Sans SC', 'Source Han Sans SC', 'WenQuanYi Micro Hei', 'WenQuanYi Zen Hei', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif; line-height: 1.5; color: #334155; }
  .print-block { width: 100%; position: relative; }
  @media print { .print-page-counter { display: none !important; } }
</style>
<div class="print-block" style=""><style>
  @page { size: 210mm 148mm; margin: 6mm 8mm 6mm 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; padding: 0;
    font-family: "SimSun", "Songti SC", "Microsoft YaHei", serif;
    font-size: 10pt; color: #000; line-height: 1.3;
  }
  .sheet { width: 100%; max-width: 194mm; margin: 0 auto; }
  .top {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 12px;
    align-items: start;
    margin-bottom: 2px;
  }
  .company, .company-name, .company-lines, .company-lines .row { text-align: left; }
  .company-name {
    font-size: 16pt; font-weight: 700; letter-spacing: 1px;
    margin: 0 0 2px;
  }
  .company-lines { font-size: 8.5pt; line-height: 1.35; }
  .company-lines .row { margin: 0; }
  .title-block { text-align: right; padding-top: 2px; min-width: 78mm; }
  .doc-title {
    font-size: 22pt; font-weight: 700; letter-spacing: 10px;
    margin: 0 0 6px; text-align: center;
  }
  .meta {
    display: grid;
    grid-template-columns: 1.2fr 1fr auto;
    gap: 2px 10px;
    align-items: end;
    margin: 4px 0 4px;
    font-size: 10.5pt;
  }
  .meta .lab { white-space: nowrap; }
  .meta .val { border-bottom: 1px solid #000; min-width: 2em; padding: 0 2px 1px; display: inline-block; min-width: 40%; }
  .meta .code-row { text-align: right; white-space: nowrap; }
  table.grid {
    width: 100%; border-collapse: collapse; table-layout: fixed;
    border: 1.2px solid #000; font-size: 9.5pt;
  }
  table.grid th, table.grid td {
    border: 1px solid #000; padding: 2px 3px; vertical-align: middle;
    word-break: break-word;
  }
  table.grid th { font-weight: 700; text-align: center; background: #fff; }
  table.grid td { text-align: left; }
  table.grid td.num { text-align: right; }
  table.grid td.center { text-align: center; }
  .foot {
    border: 1.2px solid #000; border-top: none;
    font-size: 9pt;
  }
  .foot .note {
    padding: 4px 6px;
    line-height: 1.4;
  }
  .signs {
    margin-top: 8px;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    font-size: 10.5pt;
  }
  .signs .box { min-height: 22px; }
  .signs .uline {
    display: inline-block; min-width: 48px; border-bottom: 1px solid #000;
    margin-left: 2px; padding: 0 2px;
  }
</style>
<div class="sheet">
  <div class="top">
    <div class="company">
      <div class="company-name">{{ company_name or "无锡连枝横科技有限公司" }}</div>
      <div class="company-lines">
        <p class="row">地址：无锡市惠山区堰新东路18号A区C21栋</p>
        <p class="row">TEL：0510-83077842 / 83071529　　FAX：0510-83073061</p>
        <p class="row">经营：PVD镀膜涂层、真空热处理、真空离子氮化、真空气氮、真空高压气淬、深冷处理、-196超深冷处理、时效、回火、调质处理、精密机械零件、配件生产、加工等。</p>
      </div>
    </div>
    <div class="title-block">
      <div class="doc-title">送货单</div>
      <div class="code-row">送货日期：{{ delivery_date_label or "" }}</div>
    </div>
  </div>
  <div class="meta">
    <div><span class="lab">客户：</span><span class="val">{{ customer_name or "" }}</span></div>
    <div><span class="lab">备注：</span><span class="val">{{ notes or "" }}</span></div>
    <div class="code-row"><span class="lab">送货单号：</span>{{ code or "" }}</div>
    <div><span class="lab">金蝶单号：</span><span class="val">{{ kingdee_bill_no or "" }}</span></div>
  </div>
  <table class="grid">
    <colgroup>
      <col style="width:15%" />
      <col style="width:13%" />
      <col style="width:16%" />
      <col style="width:9%" />
      <col style="width:11%" />
      <col style="width:14%" />
      <col style="width:22%" />
    </colgroup>
    <thead>
      <tr>
        <th>品名</th>
        <th>处理方式</th>
        <th>规格型号</th>
        <th>计价方式</th>
        <th>数量</th>
        <th>批次号</th>
        <th>备注</th>
      </tr>
    </thead>
    <tbody>
      {% for item in items %}
      <tr>
        <td>{{ item.product_name or item.material_name or "" }}</td>
        <td>{{ item.process_method or "" }}</td>
        <td>{{ item.material_spec or item.material_model or "" }}</td>
        <td class="center">{{ item.pricing_method or item.material_unit or "" }}</td>
        <td class="num">{{ item.delivery_quantity or "" }}</td>
        <td class="center">{{ item.batch_number or "" }}</td>
        <td>{{ item.notes or "" }}</td>
      </tr>
      {% endfor %}
      {% set blank_n = 4 - (items|length) %}
      {% if blank_n > 0 %}
      {% for _ in range(blank_n) %}
      <tr>
        <td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td>
      </tr>
      {% endfor %}
      {% endif %}
    </tbody>
  </table>
  <div class="foot">
    <div class="note">
      说明: 收货后如发现数量或质量问题，必须在收货后七天内经书面形式传至我司，我司会及时处理，逾期概不负责。
    </div>
  </div>
  <div class="signs">
    <div class="box">制单人：<span class="uline">{{ created_by_name or "" }}</span></div>
    <div class="box">审核人：<span class="uline">{{ reviewer_name or "" }}</span></div>
    <div class="box">送货人：<span class="uline">{{ deliverer_name or "" }}</span></div>
    <div class="box">收货人：<span class="uline">{{ receiver_name or "" }}</span></div>
  </div>
</div>
</div>
"""


def sales_delivery_print_002_paper_preset() -> dict:
    return {
        "name": "销售出库单（送货单）",
        "code": SALES_DELIVERY_PRINT_002_DELIVERY_CODE,
        "type": "html",
        "description": "销售出库送货单（连枝横纸面）：在既有 002 版式上加批次号、不展示含税单价与金额",
        "content": SALES_DELIVERY_PRINT_002_DELIVERY_HTML,
        "config": {
            "document_type": "sales_delivery",
            "engine": "jinja2",
            "strict_variables": False,
            "preset_kind": "sales_delivery_print_002_paper",
            "paper_layout_version": SALES_DELIVERY_PRINT_002_PAPER_LAYOUT_VERSION,
            "default_for_document_types": ["sales_delivery"],
        },
        "is_active": True,
        "is_default": True,
    }