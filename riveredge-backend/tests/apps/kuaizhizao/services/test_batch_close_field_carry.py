"""批次 4-8 收尾的纯函数口径：备料看板叫料任务的物料派生、返工单销售快照清洗（无库）。"""

from types import SimpleNamespace

import pytest

from apps.kuaizhizao.services.batching_center_service import BatchingCenterService
from apps.kuaizhizao.utils.production_record_snapshot import sales_snapshot_from_work_order

pytestmark = pytest.mark.asyncio


def _line(material_id: int, code: str, name: str, unit):
    return SimpleNamespace(material_id=material_id, material_code=code, material_name=name, material_unit=unit)


async def test_material_call_head_material_takes_the_line_when_single_material():
    header = SimpleNamespace(material_code="H", material_name="表头", material_unit=None)
    lines = [_line(1, "A", "甲", "kg"), _line(1, "A", "甲", "kg")]

    # 多行叫料时表头物料是空的：同一物料的多行取行上的编码 / 名称 / 单位
    assert BatchingCenterService._material_call_head_material(lines, fallback=header) == ("A", "甲", "kg")


async def test_material_call_head_material_marks_multi_material_by_first_line_without_unit():
    header = SimpleNamespace(material_code=None, material_name=None, material_unit=None)
    lines = [_line(1, "A", "甲", "kg"), _line(2, "B", "乙", "pc")]

    # 多物料：取首行，没有统一单位（页面按项数标出「等 N 项」）
    assert BatchingCenterService._material_call_head_material(lines, fallback=header) == ("A", "甲", None)


async def test_material_call_head_material_falls_back_to_header_without_lines():
    header = SimpleNamespace(material_code="H", material_name="表头", material_unit="个")

    assert BatchingCenterService._material_call_head_material([], fallback=header) == ("H", "表头", "个")


async def test_sales_snapshot_from_work_order_cleans_text_and_blanks_without_work_order():
    work_order = SimpleNamespace(
        sales_order_id=7,
        sales_order_code=" XS001 ",
        customer_id=3,
        customer_name="  客户甲  ",
        customer_order_no="   ",
        project_name=None,
    )

    assert sales_snapshot_from_work_order(work_order) == {
        "sales_order_id": 7,
        "sales_order_code": "XS001",
        "customer_id": 3,
        "customer_name": "客户甲",
        "customer_order_no": None,
        "project_name": None,
    }
    # 没有原工单：全部留空
    assert set(sales_snapshot_from_work_order(None).values()) == {None}
