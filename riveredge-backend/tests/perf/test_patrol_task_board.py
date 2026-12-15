"""巡检任务看板：开了巡检的在制工序再多，取数也只发固定条数的 SQL（工序行 / 工作日历 / 巡检记录 / 工单产品各取一次）。

菜单角标的「巡检逾期」先数开了巡检的在制工序行——这一数要能并进其它计数的同一条聚合（count_many），
所以这里同时验证带子查询的计数能被合并。
"""

import itertools
from datetime import date, datetime
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.kuaizhizao.models.quality_patrol import QualityPatrol
from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
from apps.kuaizhizao.services.patrol_schedule_service import (
    PATROL_TASK_DONE,
    PATROL_TASK_MISSED,
    live_patrol_operation_query,
    load_patrol_task_board,
    patrol_tasks_envelope,
)
from core.utils.multi_count import count_many
from core.utils.timezone_utils import coerce_business_datetime_to_utc

from query_budget import assert_constant_query_count, init_sqlite_models

TENANT = 1
TARGET_DAY = date(2026, 12, 11)  # 周五：默认工作日历有班
START_UTC = coerce_business_datetime_to_utc(datetime(2026, 12, 11, 7, 0))
DONE_UTC = coerce_business_datetime_to_utc(datetime(2026, 12, 11, 8, 30))
PATROL_QUALITY_CONTROL = {
    "fai": {"enabled": False, "plan_id": None},
    "patrol": {
        "enabled": True,
        "plan_id": None,
        "frequency": {"type": "interval_hours", "interval_hours": 2, "times_per_shift": 2},
    },
}

MODEL_MODULES = (
    "core.models.department",  # User 的外键与多对多
    "core.models.position",
    "core.models.role",
    "infra.models.user",
    "apps.master_data.models.process",
    "apps.master_data.models.performance",  # 节假日
    "apps.master_data.models.work_calendar",
    "apps.master_data.models.shift_scheduling",
    "apps.kuaizhizao.models.work_order",
    "apps.kuaizhizao.models.work_order_operation",
    "apps.kuaizhizao.models.quality_patrol",
)


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(*MODEL_MODULES, use_tz=True)
    yield
    await Tortoise.close_connections()


_SEQ = itertools.count()


async def _operation(*, patrol_enabled: bool = True, status: str = "in_progress") -> WorkOrderOperation:
    """新建一张在制工单 + 一道工序；编号取自递增计数（分页不变性要连着造 1 行、20 行，编号不能重）。"""
    index = next(_SEQ)
    work_order = await WorkOrder.create(
        tenant_id=TENANT,
        code=f"PT-{index:03d}",
        product_id=index + 1,
        product_code=f"P-{index:03d}",
        product_name="产品",
        quantity=Decimal("10"),
        status=status,
    )
    return await WorkOrderOperation.create(
        tenant_id=TENANT,
        work_order_id=work_order.id,
        work_order_code=work_order.code,
        operation_id=index + 1,
        operation_code=f"OP-{index:03d}",
        operation_name=f"工序{index}",
        sequence=1,
        status="in_progress",
        actual_start_date=START_UTC,
        patrol_enabled=patrol_enabled,
        quality_control=PATROL_QUALITY_CONTROL if patrol_enabled else None,
    )


async def _seed(size: int) -> None:
    """size 道开了巡检的在制工序，其中一半已经巡过一次（走过的路径同时覆盖漏检与已巡检）。"""
    for step in range(size):
        operation = await _operation()
        if step % 2 == 1:
            await QualityPatrol.create(
                tenant_id=TENANT,
                inspection_code=f"PAT-{operation.id:04d}",
                material_id=1,
                material_code="P-001",
                material_name="产品",
                inspection_quantity=Decimal("1"),
                work_order_id=operation.work_order_id,
                operation_id=operation.operation_id,
                inspection_time=DONE_UTC,
            )


async def _board():
    return await load_patrol_task_board(TENANT, day=TARGET_DAY)


@pytest.mark.asyncio
async def test_patrol_board_query_count_does_not_grow_with_operations(db):
    # 没有开了巡检的工序时看板直接返回空，走不到工作日历；先造一道跑热（首次取日历会顺手建默认配置）
    await _seed(1)
    await _board()
    counts = await assert_constant_query_count(seed=_seed, run=_board, sizes=(1, 20), label="巡检任务看板")

    board = await _board()
    assert board["summary"]["operations"] == 22  # 预热 1 道 + 1 道 + 20 道都排出了任务
    assert board["summary"][PATROL_TASK_MISSED] > 0
    assert board["summary"][PATROL_TASK_DONE] > 0
    assert counts[1] == counts[20]


@pytest.mark.asyncio
async def test_patrol_board_pages_without_refetching(db):
    """取页只切列表，不再查库：筛选 + 分页都在已经算好的看板上做。"""
    await _seed(3)
    board = await _board()
    missed = patrol_tasks_envelope(board, states=["missed"], skip=1, limit=2)
    assert missed["total"] == board["summary"][PATROL_TASK_MISSED]
    assert len(missed["items"]) == max(0, min(2, missed["total"] - 1))
    assert all(row["state"] == "missed" for row in missed["items"])
    assert all(len(row["window_start"]) == 19 for row in missed["items"])
    assert missed["summary"] == board["summary"]  # 汇总是整天口径，不随筛选变


@pytest.mark.asyncio
async def test_live_patrol_operation_count_merges_into_count_many(db):
    """角标用的那一数：只认开了巡检、工单未取消 / 未终止的工序行，并能和别的计数合成一条 SQL。"""
    await _operation()
    await _operation()
    await _operation(patrol_enabled=False)
    cancelled = await _operation(status="cancelled")
    await WorkOrder.filter(id=cancelled.work_order_id).update(status="terminated")

    assert await live_patrol_operation_query(TENANT).count() == 2

    merged = await count_many(
        [
            WorkOrderOperation.filter(tenant_id=TENANT).count(),
            live_patrol_operation_query(TENANT).count(),
            QualityPatrol.filter(tenant_id=TENANT).count(),
        ]
    )
    assert merged == [4, 2, 0]
