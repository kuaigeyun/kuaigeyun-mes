"""工单指标卡统计：KPI、趋势、报工汇总合并成两条 SQL，结果与改造前的逐条查询算法一致。

``_reference_snapshot`` 是 2026-12 改造前 get_work_order_statistics 的 ORM 算法原样冻结（去掉日志与
异常兜底），作为对照答案。注意 sqlite 把 NUMERIC 列存成文本、小数比较按字典序，所以造数里不出现
「报工数量为 0」的行；该分支的口径由 test_report_aggregate_conditions 钉在 SQL 文本上。
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise
from tortoise.expressions import Q

from apps.kuaizhizao.models.reporting_record import ReportingRecord
from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.services.work_order_statistics_service import collect_work_order_statistics

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
IN_PROGRESS = ["released", "in_progress"]
TODAY = date(2026, 12, 4)


# ---------------------------------------------------------------- 改造前的逐条算法（对照答案）
async def _reference_snapshot(tenant_id, today):
    today_start = datetime.combine(today, datetime.min.time())
    today_end = datetime.combine(today, datetime.max.time())
    base = WorkOrder.filter(tenant_id=tenant_id, deleted_at__isnull=True)
    total_count = await base.count()
    in_progress_count = await base.filter(status__in=IN_PROGRESS).count()
    completed_today_count = await base.filter(
        status="completed", actual_end_date__gte=today_start, actual_end_date__lte=today_end
    ).count()
    overdue_count = await base.filter(status__in=IN_PROGRESS, planned_end_date__lt=today_start).count()
    draft_count = await base.filter(status="draft").count()
    completed_count = await base.filter(status="completed").count()

    rb = ReportingRecord.filter(tenant_id=tenant_id)
    today_vals = await rb.filter(reported_at__gte=today_start, reported_at__lte=today_end).values_list(
        "qualified_quantity", flat=True
    )
    qualified_output_today = int(sum(float(v or 0) for v in today_vals))

    total_wip = in_progress_count
    completion_rate = round(completed_count / total_count * 100, 1) if total_count > 0 else 0
    on_time_completion_proxy = round(completed_count / (completed_count + overdue_count or 1) * 100, 1)
    plan_denom = completed_today_count + overdue_count or 1
    plan_achievement_rate = round(completed_today_count / plan_denom * 100, 1)

    trend_completed, trend_output, trend_yield = [], [], []
    trend_first_pass_yield, trend_operation_count, trend_overdue = [], [], []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        date_str = d.strftime("%Y-%m-%d")
        day_start = datetime.combine(d, datetime.min.time())
        day_end = datetime.combine(d, datetime.max.time())
        cnt = await WorkOrder.filter(
            tenant_id=tenant_id, deleted_at__isnull=True, status="completed",
            actual_end_date__gte=day_start, actual_end_date__lte=day_end,
        ).count()
        trend_completed.append({"date": date_str, "value": cnt})
        overdue_cnt = await WorkOrder.filter(
            tenant_id=tenant_id, deleted_at__isnull=True, planned_end_date__lt=day_end
        ).filter(Q(status__in=IN_PROGRESS) | Q(status="completed", actual_end_date__gt=day_end)).count()
        trend_overdue.append({"date": date_str, "value": overdue_cnt})
        day_records = await rb.filter(reported_at__gte=day_start, reported_at__lte=day_end).values_list(
            "qualified_quantity", "unqualified_quantity", "reported_quantity", "rework_order_id"
        )
        out_sum = unq_sum = fp_out_sum = fp_total_sum = 0
        for q, u, reported, rework_order_id in day_records:
            qualified = float(q or 0)
            unqualified = float(u or 0)
            reported_qty = float(reported or 0)
            if reported_qty <= 0:
                reported_qty = qualified + unqualified
            out_sum += qualified
            unq_sum += unqualified
            if rework_order_id is None:
                fp_out_sum += qualified
                fp_total_sum += reported_qty
        op_count = len(day_records)
        total_qty = out_sum + unq_sum
        yield_pct = round(out_sum / total_qty * 100, 1) if total_qty > 0 else 0
        fp_yield_pct = round(fp_out_sum / fp_total_sum * 100, 1) if fp_total_sum > 0 else 0
        trend_output.append({"date": date_str, "value": int(out_sum)})
        trend_operation_count.append({"date": date_str, "value": op_count})
        trend_yield.append({"date": date_str, "value": yield_pct})
        trend_first_pass_yield.append({"date": date_str, "value": fp_yield_pct})

    today_records = await rb.filter(reported_at__gte=today_start, reported_at__lte=today_end).values_list(
        "qualified_quantity", "unqualified_quantity"
    )
    today_qualified = sum(float(q or 0) for q, _ in today_records)
    today_unqualified = sum(float(u or 0) for _, u in today_records)
    today_total = today_qualified + today_unqualified
    qualified_rate_today = round(today_qualified / today_total * 100, 1) if today_total > 0 else 0
    operation_completed_today = len(today_records)

    trend_wip = [{"date": x["date"], "value": total_wip} for x in trend_completed]
    trend_draft = [{"date": x["date"], "value": draft_count} for x in trend_completed]

    def yesterday(trend):
        return trend[-2]["value"] if len(trend) > 1 else 0

    return {
        "in_progress_count": in_progress_count,
        "completed_today_count": completed_today_count,
        "overdue_count": overdue_count,
        "draft_count": draft_count,
        "completed_count": completed_count,
        "total_count": total_count,
        "completion_rate": completion_rate,
        "qualified_output_today": qualified_output_today,
        "qualified_rate_today": qualified_rate_today,
        "operation_completed_today": operation_completed_today,
        "total_wip": total_wip,
        "yesterday_completed_count": yesterday(trend_completed),
        "yesterday_operation_count": yesterday(trend_operation_count),
        "yesterday_qualified_output": yesterday(trend_output),
        "yesterday_qualified_rate": yesterday(trend_yield),
        "yesterday_first_pass_yield": yesterday(trend_first_pass_yield),
        "yesterday_wip": yesterday(trend_wip),
        "yesterday_overdue_count": yesterday(trend_overdue),
        "yesterday_draft_count": yesterday(trend_draft),
        "first_pass_yield": trend_first_pass_yield[-1]["value"],
        "on_time_completion_proxy": on_time_completion_proxy,
        "plan_achievement_rate": plan_achievement_rate,
        "manufacturing_lead_time": 0,
        "trend_completed": trend_completed,
        "trend_output": trend_output,
        "trend_yield": trend_yield,
        "trend_first_pass_yield": trend_first_pass_yield,
        "trend_operation_count": trend_operation_count,
        "trend_wip": trend_wip,
        "trend_overdue": trend_overdue,
        "trend_draft": trend_draft,
        "trends": {
            "output": [x["value"] for x in trend_output],
            "completed": [x["value"] for x in trend_completed],
            "yield": [x["value"] for x in trend_yield],
            "first_pass_yield": [x["value"] for x in trend_first_pass_yield],
            "operation_count": [x["value"] for x in trend_operation_count],
            "wip": [total_wip] * 7,
            "overdue": [x["value"] for x in trend_overdue],
            "draft": [x["value"] for x in trend_draft],
        },
    }


# ---------------------------------------------------------------- 造数
async def _work_order(code, status, *, planned_end=None, actual_end=None, tenant_id=TENANT, deleted_at=None):
    return await WorkOrder.create(
        tenant_id=tenant_id,
        code=code,
        product_id=1,
        product_code="P-001",
        product_name="产品",
        quantity=Decimal("10"),
        status=status,
        planned_end_date=planned_end,
        actual_end_date=actual_end,
        deleted_at=deleted_at,
    )


async def _report(code, reported_at, reported, qualified, unqualified, *, rework_order_id=None, tenant_id=TENANT):
    return await ReportingRecord.create(
        tenant_id=tenant_id,
        work_order_id=1,
        work_order_code=code,
        work_order_name="工单",
        operation_id=1,
        operation_code="OP-10",
        operation_name="工序",
        reported_quantity=Decimal(reported),
        qualified_quantity=Decimal(qualified),
        unqualified_quantity=Decimal(unqualified),
        work_hours=Decimal("1"),
        reported_at=reported_at,
        rework_order_id=rework_order_id,
    )


async def _scenario() -> None:
    at = lambda day, hhmm: datetime.combine(day, datetime.strptime(hhmm, "%H:%M").time())  # noqa: E731
    # 进行中：一张计划结束早于今天（逾期），一张未逾期，一张计划结束已过（逾期）
    await _work_order("WO-1", "released", planned_end=at(date(2026, 11, 20), "18:00"))
    await _work_order("WO-2", "in_progress", planned_end=at(date(2026, 12, 10), "18:00"))
    await _work_order("WO-10", "in_progress", planned_end=at(date(2026, 12, 1), "08:00"))
    # 已完成：今天两张、前两天各一张、一张计划早于今天但今天之后才完成
    await _work_order("WO-3", "completed", planned_end=at(date(2026, 12, 4), "18:00"), actual_end=at(TODAY, "10:00"))
    await _work_order("WO-9", "completed", planned_end=at(date(2026, 12, 8), "18:00"), actual_end=at(TODAY, "23:30"))
    await _work_order("WO-4", "completed", planned_end=at(date(2026, 12, 3), "18:00"), actual_end=at(date(2026, 12, 3), "15:00"))
    await _work_order("WO-8", "completed", planned_end=at(date(2026, 11, 30), "18:00"), actual_end=at(date(2026, 12, 1), "09:00"))
    await _work_order("WO-11", "completed", planned_end=at(date(2026, 11, 25), "18:00"), actual_end=at(date(2026, 12, 5), "08:00"))
    # 草稿：小写计入 KPI，大写（模型默认值）不计——保持改造前口径
    await _work_order("WO-5", "draft")
    await _work_order("WO-6", "DRAFT")
    # 已删除、其它租户：不计
    await _work_order("WO-X", "released", deleted_at=datetime(2026, 12, 1))
    await _work_order("WO-T2", "released", tenant_id=2)

    # 报工：今天 3 条（1 条返工报工不参与直通率）、昨天、7 天边界、7 天外、其它租户
    await _report("WO-3", at(TODAY, "08:00"), "100", "95", "5")
    await _report("WO-3", at(TODAY, "12:30"), "50", "50", "0")
    await _report("WO-3", at(TODAY, "17:00"), "20", "18", "2", rework_order_id=7)
    await _report("WO-4", at(date(2026, 12, 3), "09:00"), "40.5", "40", "0.5")
    await _report("WO-8", at(date(2026, 12, 1), "23:59"), "10", "10", "0")
    await _report("WO-8", at(date(2026, 11, 27), "10:00"), "70", "70", "0")  # 7 天之外
    await _report("WO-T2", at(TODAY, "08:00"), "999", "999", "0", tenant_id=2)


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(
        "apps.master_data.models.process",  # WorkOrder.process_route 的关联模型
        "apps.kuaizhizao.models.work_order",
        "apps.kuaizhizao.models.reporting_record",
    )
    yield
    await Tortoise.close_connections()


@pytest.mark.asyncio
async def test_matches_reference_snapshot_with_trends_in_two_statements(db):
    await _scenario()
    expected = await _reference_snapshot(TENANT, TODAY)
    async with count_queries() as counter:
        actual = await collect_work_order_statistics(TENANT, TODAY, include_trends=True)
    assert counter.count == 2  # 全部 COUNT 一条 + 7 天报工汇总一条
    assert actual == expected
    # 手算口径抽查
    assert (actual["in_progress_count"], actual["completed_today_count"], actual["overdue_count"]) == (3, 2, 2)
    assert actual["draft_count"] == 1 and actual["completed_count"] == 5 and actual["total_count"] == 10
    assert actual["qualified_output_today"] == 163  # 95 + 50 + 18
    assert actual["operation_completed_today"] == 3
    assert actual["qualified_rate_today"] == 95.9  # 163 / (163 + 5 + 0 + 2)
    assert actual["first_pass_yield"] == 96.7  # 直通只看非返工：145 / 150
    assert actual["trend_yield"][-2] == {"date": "2026-12-03", "value": 98.8}  # 40 / 40.5


@pytest.mark.asyncio
async def test_kpi_only_matches_reference_in_one_statement(db):
    await _scenario()
    expected = await _reference_snapshot(TENANT, TODAY)
    async with count_queries() as counter:
        actual = await collect_work_order_statistics(TENANT, TODAY, include_trends=False)
    assert counter.count == 1
    assert actual == {key: expected[key] for key in (
        "in_progress_count", "completed_today_count", "overdue_count", "draft_count", "completed_count",
    )}


@pytest.mark.asyncio
async def test_matches_reference_across_a_month_boundary(db):
    await _scenario()
    today = date(2026, 12, 1)
    assert await collect_work_order_statistics(TENANT, today, include_trends=True) == await _reference_snapshot(TENANT, today)


@pytest.mark.asyncio
async def test_statement_count_is_independent_of_data_volume(db):
    async def seed(size: int) -> None:
        for index in range(size):
            day = TODAY - timedelta(days=index % 8)
            await _work_order(f"BULK-{size}-{index}", "completed", actual_end=datetime.combine(day, datetime.min.time()))
            await _report(f"BULK-{size}-{index}", datetime.combine(day, datetime.min.time()), "3", "3", "0")

    async def run() -> None:
        await collect_work_order_statistics(TENANT, TODAY, include_trends=True)

    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(1, 15), label="工单统计")
    assert max(counts.values()) == 2


@pytest.mark.asyncio
async def test_no_data_returns_zeros(db):
    async with count_queries() as counter:
        actual = await collect_work_order_statistics(TENANT, TODAY, include_trends=True)
    assert counter.count == 2
    assert actual["total_count"] == 0 and actual["completion_rate"] == 0
    assert [x["value"] for x in actual["trend_completed"]] == [0] * 7
    assert [x["value"] for x in actual["trend_first_pass_yield"]] == [0] * 7
    assert actual["trends"]["output"] == [0] * 7


@pytest.mark.asyncio
async def test_report_aggregate_conditions(db):
    """直通率口径钉在 SQL 文本上：只看非返工报工；报工数量不大于 0（或为空）时改用「合格 + 不合格」。"""
    async with count_queries() as counter:
        await collect_work_order_statistics(TENANT, TODAY, include_trends=True)
    statement = counter.statements[1].replace("'0'", "0")  # sqlite 把小数比较的字面量写成文本 '0'
    assert statement.count("SUM(CASE WHEN") == 28  # 每天 4 个带条件求和：直通合格 + 直通报工数量的三个分支
    assert 'SUM(CASE WHEN "rework_order_id" IS NULL THEN' in statement
    assert 'SUM(CASE WHEN "rework_order_id" IS NULL AND "reported_quantity">0 THEN' in statement
    assert (
        'SUM(CASE WHEN "rework_order_id" IS NULL AND ("reported_quantity"<=0 OR "reported_quantity" IS NULL) THEN'
        in statement
    )
