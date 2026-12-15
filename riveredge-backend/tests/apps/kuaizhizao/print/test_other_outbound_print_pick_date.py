from apps.kuaizhizao.print.red_voucher_presets import (
    patch_other_outbound_pick_date_html,
    patch_production_picking_header_grid_html,
    patch_production_picking_pick_date_html,
)
from apps.kuaizhizao.services.print_template_presets import (
    patch_other_outbound_print_pick_date_field,
)


def test_patch_other_outbound_pick_date_html_idempotent():
    html = """<div>其他出库单</div>
  </div>
  <table class="grid">
"""
    patched, changed = patch_other_outbound_pick_date_html(html)
    assert changed is True
    assert "领用日期" in patched
    assert "{{ pick_date" in patched
    again, changed2 = patch_other_outbound_pick_date_html(patched)
    assert changed2 is False
    assert again == patched


def test_patch_other_outbound_print_schema_adds_pick_date():
    schema = {
        "blocks": [
            {"type": "text", "content": "基本信息"},
            {
                "type": "columns",
                "cols": [
                    {"blocks": [{"type": "field", "key": "warehouse_name", "label": "出库仓库"}]},
                    {"blocks": [{"type": "field", "key": "deliverer_name", "label": "出库人"}]},
                ],
            },
        ]
    }
    assert patch_other_outbound_print_pick_date_field(schema) is True
    keys = []
    for col in schema["blocks"][1]["cols"]:
        for blk in col.get("blocks") or []:
            if blk.get("type") == "field":
                keys.append(blk.get("key"))
    assert "pick_date" in keys
    assert patch_other_outbound_print_pick_date_field(schema) is False


def test_patch_production_picking_pick_date_html_idempotent():
    html = """<div>生产领料单</div>
  </div>
  <table class="grid">
"""
    patched, changed = patch_production_picking_pick_date_html(html)
    assert changed is True
    assert "领用日期" in patched
    assert "{{ pick_date" in patched
    again, changed2 = patch_production_picking_pick_date_html(patched)
    assert changed2 is False
    assert again == patched
    untouched, changed3 = patch_production_picking_pick_date_html(
        html.replace("生产领料单", "其他出库单")
    )
    assert changed3 is False
    assert untouched == html.replace("生产领料单", "其他出库单")


def test_production_picking_header_grid_three_columns():
    html = """<h1>生产领料单</h1>
  <style>
  .meta {
    display: grid;
    grid-template-columns: 1.2fr 1.4fr 0.9fr 1.5fr;
  }
  .meta .label { color: #c00000; }
  .meta .value { color: #000; border-bottom: 1px solid #c00000; min-height: 1.2em; padding: 0 4px; }
  </style>
  <div class="meta">
    <div><span class="label">编号：</span><span class="value">{{ code or "" }}</span></div>
    <div><span class="label">单据类型：</span><span class="value">{{ bill_type_label }}</span></div>
    <div><span class="label">日期：</span><span class="value">{{ picking_time }}</span></div>
    <div><span class="label">领料部门：</span><span class="value">{{ pick_department_name or "" }}</span></div>
    <div><span class="label">金蝶单号：</span><span class="value">{{ kingdee_bill_no or "" }}</span></div>
    <div><span class="label">领用日期：</span><span class="value">{{ pick_date or "" }}</span></div>
  </div>
  <table class="grid">
"""
    patched, changed = patch_production_picking_header_grid_html(html)
    assert changed is True
    assert "1.55fr 0.95fr 0.8fr" in patched
    assert "white-space: nowrap" in patched
    labels = [
        "编号：",
        "单据类型：",
        "日期：",
        "金蝶单号：",
        "领料部门：",
        "领用日期：",
    ]
    positions = [patched.find(label) for label in labels]
    assert positions == sorted(positions)
    again, changed2 = patch_production_picking_header_grid_html(patched)
    assert changed2 is False
    assert again == patched

    already = patched.replace(
        "grid-template-columns: 1.55fr 0.95fr 0.8fr; /* production-picking-meta-cols3w */",
        "grid-template-columns: repeat(3, minmax(0, 1fr)); /* production-picking-meta-cols3 */",
    ).replace(
        ".meta .value { white-space: nowrap; flex:",
        ".meta .value { flex:",
    ).replace(
        "padding: 0 4px; }",
        "padding: 0 4px; overflow-wrap: anywhere; }",
    )
    widened, changed3 = patch_production_picking_header_grid_html(already)
    assert changed3 is True
    assert "1.55fr 0.95fr 0.8fr" in widened
    assert "overflow-wrap: anywhere" not in widened
    assert ".meta .value { white-space: nowrap" in widened