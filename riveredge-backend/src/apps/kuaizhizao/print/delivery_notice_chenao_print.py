"""宸澳电气 — 纸质送货单版式（左上角 LOGO、收货单位简称、三列明细）。"""

from __future__ import annotations

from apps.kuaizhizao.print.document_qrcode import DOCUMENT_PRINT_QRCODE_SIZE

DELIVERY_NOTICE_CHENAO_PRINT_CODE = "DELIVERY_NOTICE_PRINT_CHENAO"
DELIVERY_NOTICE_CHENAO_PRINT_NAME = "送货单（宸澳）"
CHENAO_DELIVERY_NOTICE_LAYOUT_VERSION = "chenao_delivery_notice_v9"

DELIVERY_NOTICE_CHENAO_PRINT_HTML = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 12mm 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0;
    font-family: "SimSun", "Songti SC", "Microsoft YaHei", serif;
    font-size: 11pt; color: #000; line-height: 1.35;
  }
  .dn-sheet { width: 100%; }
  .dn-top {
    position: relative;
    margin-bottom: 6px;
    min-height: 100px;
  }
  .dn-logo {
    width: 300px;
    position: relative;
    z-index: 1;
  }
  .dn-logo img {
    height: 96px;
    width: auto;
    max-width: 300px;
    min-height: 80px;
    display: block;
    object-fit: contain;
    object-position: left top;
  }
  .dn-title {
    position: absolute;
    left: 0;
    right: 0;
    top: 18px;
    margin: 0;
    text-align: center;
    font-size: 22pt;
    font-weight: 700;
    letter-spacing: 12px;
    pointer-events: none;
    z-index: 0;
  }
  .dn-qr {
    position: absolute;
    right: 0;
    top: 0;
    width: 88px;
    text-align: center;
    z-index: 1;
  }
  .dn-qr img {
    width: 72px;
    height: 72px;
    display: block;
    margin: 0 auto;
  }
  .dn-qr-hint {
    font-size: 8pt;
    line-height: 1.2;
    margin-top: 2px;
    color: #333;
  }
  .dn-receive {
    margin: 4px 0 8px;
    font-size: 11pt;
  }
  table.dn-grid {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    border: 1px solid #000;
  }
  table.dn-grid th,
  table.dn-grid td {
    border: 1px solid #000;
    padding: 5px 4px;
    vertical-align: middle;
    word-break: break-all;
  }
  table.dn-grid th {
    text-align: center;
    font-weight: 700;
  }
  table.dn-grid td.num { text-align: right; }
  table.dn-grid td.center { text-align: center; }
  .dn-foot {
    margin-top: 14px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 24px;
    font-size: 11pt;
    line-height: 2;
  }
  .dn-foot .sign-line {
    border-bottom: 1px solid #000;
    min-height: 1.4em;
    display: inline-block;
    min-width: 120px;
  }
</style>
</head>
<body>
<div class="dn-sheet">
  <div class="dn-top">
    <div class="dn-logo">
      {% if company_logo %}
      <img src="{{ company_logo }}" alt="logo" />
      {% endif %}
    </div>
    <h1 class="dn-title">送货单</h1>
    {% if document_qrcode %}
    <div class="dn-qr">
      <img src="{{ document_qrcode | qrcode(size=""" + str(DOCUMENT_PRINT_QRCODE_SIZE) + """) }}" alt="内部识别码" />
      <div class="dn-qr-hint">内部识别码</div>
    </div>
    {% endif %}
  </div>
  <div class="dn-receive">收货单位：{{ receiving_unit or receiving_unit_initials or customer_short_name }}</div>
  <table class="dn-grid">
    <colgroup>
      <col style="width:7%" />
      <col style="width:36%" />
      <col style="width:8%" />
      <col style="width:12%" />
      <col style="width:37%" />
    </colgroup>
    <thead>
      <tr>
        <th>序号</th>
        <th>规格型号</th>
        <th>单位</th>
        <th>数量</th>
        <th>备注</th>
      </tr>
    </thead>
    <tbody>
      {% for row in items %}
      <tr>
        <td class="center">{{ loop.index }}</td>
        <td>{{ row.material_spec or "" }}</td>
        <td class="center">{{ row.material_unit or "" }}</td>
        <td class="num">{{ row.notice_quantity or "" }}</td>
        <td>{{ row.notes or "" }}</td>
      </tr>
      {% endfor %}
    </tbody>
  </table>
  <div class="dn-foot">
    <div>收货单位及经手人（签字）：<span class="sign-line"></span></div>
    <div>经手人：<span class="sign-line"></span></div>
    <div>送货单位：宸澳电气</div>
    <div>送货日期：{{ delivery_date_label or (planned_delivery_date[:10]|replace("-", ".") if planned_delivery_date else "") }}</div>
  </div>
</div>
</body>
</html>
"""


def delivery_notice_chenao_print_preset() -> dict:
    return {
        "name": DELIVERY_NOTICE_CHENAO_PRINT_NAME,
        "code": DELIVERY_NOTICE_CHENAO_PRINT_CODE,
        "type": "html",
        "description": "宸澳纸质送货单：左上角 LOGO、右上角内部识别码、收货单位拼音首字母、明细规格型号/单位/数量/备注",
        "content": DELIVERY_NOTICE_CHENAO_PRINT_HTML,
        "config": {
            "document_type": "delivery_notice",
            "engine": "jinja2",
            "strict_variables": False,
            "preset_kind": "delivery_notice_chenao",
            "chenao_layout_version": CHENAO_DELIVERY_NOTICE_LAYOUT_VERSION,
            "default_for_document_types": ["delivery_notice"],
            "page": {"size": "A4", "orientation": "portrait", "margin": "12mm 14mm"},
        },
        "is_active": True,
        "is_default": True,
    }