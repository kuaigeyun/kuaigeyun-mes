"""工单表头的写路径取值：优先级 / 项目名称随销售订单、生产部门按表单或 BOM 制造部门、派生工单带过来的表头字段。

批次 4 生产（四）：内存桩，不依赖数据库。
"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from apps.kuaizhizao.schemas.work_order import WorkOrderCreate
from apps.kuaizhizao.services import work_order_service as ws
from apps.kuaizhizao.utils.work_order_derived_carry import (
    DERIVED_WORK_ORDER_CARRY_FIELDS,
    derived_work_order_carry_kwargs,
)


def _create_input(**overrides):
    data = dict(
        code_rule="WORK_ORDER_CODE",
        product_id=10,
        quantity=5,
        sales_order_id=77,
    )
    data.update(overrides)
    return WorkOrderCreate(**data)


def _order_patch(stack: ExitStack, order):
    stack.enter_context(patch.object(ws.SalesOrder, "get_or_none", new=AsyncMock(return_value=order)))


def test_priority_and_project_follow_sales_order_unless_request_is_explicit():
    order = SimpleNamespace(priority="urgent", project_name="华东项目")

    async def _run():
        with ExitStack() as stack:
            _order_patch(stack, order)
            inherited = await ws._resolve_work_order_source_order_fields(1, _create_input())
            explicit = await ws._resolve_work_order_source_order_fields(
                1, _create_input(priority="high", project_name="页面填的项目")
            )
            return inherited, explicit

    inherited, explicit = asyncio.run(_run())
    # 没传优先级 / 项目名称：随来源销售订单
    assert inherited == {"priority": "urgent", "project_name": "华东项目"}
    # 请求体显式传了：以请求体为准
    assert explicit == {"priority": "high", "project_name": "页面填的项目"}


def test_priority_falls_back_to_normal_without_source_order():
    async def _run():
        with ExitStack() as stack:
            stack.enter_context(patch.object(ws.SalesOrder, "get_or_none", new=AsyncMock(return_value=None)))
            missing_order = await ws._resolve_work_order_source_order_fields(1, _create_input())
            # 不挂销售订单：不查订单，优先级落 normal
            lookup = AsyncMock(return_value=None)
            stack.enter_context(patch.object(ws.SalesOrder, "get_or_none", new=lookup))
            no_order = await ws._resolve_work_order_source_order_fields(1, _create_input(sales_order_id=None))
            return missing_order, no_order, lookup.await_count

    missing_order, no_order, lookup_count = asyncio.run(_run())
    assert missing_order == {"priority": "normal", "project_name": None}
    assert no_order == {"priority": "normal", "project_name": None}
    assert lookup_count == 0


def _department_patches(stack: ExitStack, departments: dict, boms: dict):
    from core.models.department import Department
    from apps.master_data.models.material import BOM

    async def _get_department(**kwargs):
        dept_id = kwargs.get("id")
        if dept_id in departments:
            return SimpleNamespace(id=dept_id, name=departments[dept_id])
        return None

    async def _get_bom(**kwargs):
        bom_id = kwargs.get("id")
        if bom_id in boms:
            return boms[bom_id]
        return None

    stack.enter_context(patch.object(Department, "get_or_none", new=_get_department))
    stack.enter_context(patch.object(BOM, "get_or_none", new=_get_bom))


def test_manufacturing_department_uses_request_then_bom_department():
    async def _run():
        with ExitStack() as stack:
            _department_patches(stack, {30: "生产一部", 31: "生产二部"}, {5: SimpleNamespace(manufacturing_department_id=31)})
            requested = await ws._resolve_work_order_manufacturing_department(30, 5)
            from_bom = await ws._resolve_work_order_manufacturing_department(None, 5)
            return requested, from_bom

    requested, from_bom = asyncio.run(_run())
    # 表单传了部门：名称以部门主数据为准（不看 BOM）
    assert requested == {"department_id": 30, "department_name": "生产一部"}
    # 没传：取工单所用 BOM 版本登记的制造部门
    assert from_bom == {"department_id": 31, "department_name": "生产二部"}


def test_manufacturing_department_stays_blank_when_no_source():
    async def _run():
        with ExitStack() as stack:
            _department_patches(
                stack,
                {30: "生产一部"},
                {
                    6: SimpleNamespace(manufacturing_department_id=None),
                    7: SimpleNamespace(manufacturing_department_id=99),
                },
            )
            no_bom = await ws._resolve_work_order_manufacturing_department(None, None)
            bom_blank = await ws._resolve_work_order_manufacturing_department(None, 6)
            bom_dept_gone = await ws._resolve_work_order_manufacturing_department(None, 7)
            return no_bom, bom_blank, bom_dept_gone

    no_bom, bom_blank, bom_dept_gone = asyncio.run(_run())
    blank = {"department_id": None, "department_name": None}
    # 没有 BOM、BOM 没登记制造部门、部门已不存在：都留空，不拿别的部门顶替
    assert (no_bom, bom_blank, bom_dept_gone) == (blank, blank, blank)


def test_derived_work_orders_carry_header_fields_from_source():
    values = {field: None for field in DERIVED_WORK_ORDER_CARRY_FIELDS}
    values.update(
        customer_id=3,
        customer_name="风衣科技",
        customer_order_no="PO-1",
        required_date="2026-12-31",
        manufacturing_department_id=30,
        manufacturing_department_name="生产一部",
        project_name="华东项目",
        product_spec="500*500",
        product_model="M1",
        bom_id=5,
        variant_attributes={"color": "red"},
    )
    source = SimpleNamespace(**values)

    # 拆分 / 合并 / 序列子单的 create 都展开这一份派生字段
    carried = derived_work_order_carry_kwargs(source)
    assert carried["customer_name"] == "风衣科技"
    assert carried["required_date"] == "2026-12-31"
    assert (carried["manufacturing_department_id"], carried["manufacturing_department_name"]) == (30, "生产一部")
    assert (carried["project_name"], carried["product_spec"], carried["product_model"]) == ("华东项目", "500*500", "M1")
    assert (carried["bom_id"], carried["variant_attributes"]) == (5, {"color": "red"})
    # 来源上没有的字段带 None，不留缺
    assert set(carried) == set(DERIVED_WORK_ORDER_CARRY_FIELDS)
    assert carried["warehouse_id"] is None
    # 占用数量的回链不带给派生工单
    assert "sales_order_item_id" not in carried
    assert "demand_item_id" not in carried
