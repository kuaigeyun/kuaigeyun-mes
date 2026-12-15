"""生产领料工单 / 补料申请取单行 schema 契约。"""

from datetime import date

from apps.kuaizhizao.schemas.warehouse import ProductionPickingPullLineCreate


def test_pull_line_create_accepts_location_fields():
    line = ProductionPickingPullLineCreate(
        material_id=1,
        material_code="M001",
        material_name="测试物料",
        material_unit="个",
        issue_quantity=2,
        warehouse_id=10,
        warehouse_name="原料仓",
        location_id=99,
        location_code="A-01",
    )
    assert line.location_id == 99
    assert line.location_code == "A-01"


def test_pull_line_create_accepts_line_no_batch_dates_notes_and_dual_quantity():
    line = ProductionPickingPullLineCreate(
        material_id=1,
        material_code="M001",
        material_name="测试物料",
        issue_quantity=2,
        line_no=3,
        batch_number="B1",
        production_date=date(2026, 11, 1),
        expiry_date=date(2027, 11, 1),
        notes="行备注",
        aux_quantity=0.2,
        aux_unit="箱",
        unit_conversion_rate=10,
    )
    # 取单录入行与手工建单行收同一组行级信息
    assert line.line_no == 3
    assert line.production_date == date(2026, 11, 1)
    assert line.expiry_date == date(2027, 11, 1)
    assert line.notes == "行备注"
    # 副数量三字段沿用明细行双计量 schema（数值型）
    assert line.aux_quantity == 0.2
    assert line.aux_unit == "箱"
    assert line.unit_conversion_rate == 10