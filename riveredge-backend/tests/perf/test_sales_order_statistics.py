"""销售订单指标卡统计：两条 SQL 取完全部数值，结果与改造前的逐条查询算法一致。

``_reference_snapshot`` 是 2026-12 改造前 get_sales_order_statistics 的算法原样冻结（去掉日志与
异常兜底），作为对照答案；合并后的实现必须在各种单据组合、跨年日期上与它完全一致。
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.kuaizhizao.models.sales_order import SalesOrder
from apps.kuaizhizao.services.sales_order_statistics_service import collect_sales_order_statistics

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
AUDITED = ("AUDITED", "已审核", "CONFIRMED", "已确认")
REJECTED = ["REJECTED", "已驳回", "审核驳回", "驳回"]


# ---------------------------------------------------------------- 改造前的逐条算法（对照答案）
def _sum(vals):
    return float(sum(v for v in vals if v is not None))


async def _reference_snapshot(base, today):
    active_count = await base.exclude(status__in=["CANCELLED", "已取消"]).exclude(review_status__in=REJECTED).count()
    pending_review_count = await base.filter(review_status__in=["PENDING", "PENDING_REVIEW", "待审核"]).count()
    today_new_count = await base.filter(order_date=today).count()
    in_progress_count = await base.filter(status__in=list(AUDITED)).exclude(review_status__in=REJECTED).count()
    unfulfilled_count = await base.exclude(
        status__in=["CANCELLED", "已取消", "COMPLETED", "已完成", "FINISHED"]
    ).exclude(review_status__in=REJECTED).count()
    overdue_count = await base.filter(delivery_date__lt=today, status__in=list(AUDITED)).exclude(
        review_status__in=REJECTED
    ).count()

    today_amounts = await base.filter(order_date=today).exclude(status__in=["CANCELLED", "已取消"]).values_list(
        "total_amount", flat=True
    )
    today_new_amount = _sum(today_amounts)
    year_start = date(today.year, 1, 1)
    year_amounts = await base.filter(order_date__gte=year_start).exclude(status__in=["CANCELLED", "已取消"]).exclude(
        review_status__in=REJECTED
    ).values_list("total_amount", flat=True)
    annual_total_amount = _sum(year_amounts)
    last_year_start = date(today.year - 1, 1, 1)
    last_year_today = today.replace(year=today.year - 1)
    last_year_amounts = await base.filter(
        order_date__gte=last_year_start, order_date__lte=last_year_today
    ).exclude(status__in=["CANCELLED", "已取消"]).values_list("total_amount", flat=True)
    last_annual_total = _sum(last_year_amounts)
    annual_total_yoy = (
        round((annual_total_amount - last_annual_total) / last_annual_total * 100, 1) if last_annual_total > 0 else 0
    )

    trend_today_new, trend_today_amount, trend_overdue = [], [], []
    for i in range(6, -1, -1):
        day = today - timedelta(days=i)
        date_str = day.strftime("%Y-%m-%d")
        cnt = await base.filter(order_date=day).count()
        trend_today_new.append({"date": date_str, "value": cnt})
        day_amounts = await base.filter(order_date=day).exclude(status__in=["CANCELLED", "已取消"]).values_list(
            "total_amount", flat=True
        )
        trend_today_amount.append({"date": date_str, "value": round(_sum(day_amounts), 2)})
        od_cnt = await base.filter(delivery_date__lt=day, status__in=list(AUDITED)).exclude(
            review_status__in=REJECTED
        ).exclude(status__in=["COMPLETED", "已完成", "FINISHED"]).count()
        trend_overdue.append({"date": date_str, "value": od_cnt})

    trend_annual = []
    for i in range(6, -1, -1):
        target_month = today.month - i
        target_year = today.year
        while target_month <= 0:
            target_month += 12
            target_year -= 1
        month_start = date(target_year, target_month, 1)
        if target_month == 12:
            month_end = date(target_year + 1, 1, 1) - timedelta(days=1)
        else:
            month_end = date(target_year, target_month + 1, 1) - timedelta(days=1)
        month_amounts = await base.filter(order_date__gte=month_start, order_date__lte=month_end).exclude(
            status__in=["CANCELLED", "已取消"]
        ).exclude(review_status__in=REJECTED).values_list("total_amount", flat=True)
        trend_annual.append({"date": f"{target_year}-{target_month:02d}", "value": round(_sum(month_amounts), 2)})

    return {
        "active_count": active_count,
        "pending_review_count": pending_review_count,
        "today_new_count": today_new_count,
        "today_new_amount": round(today_new_amount, 2),
        "in_progress_count": in_progress_count,
        "unfulfilled_count": unfulfilled_count,
        "overdue_count": overdue_count,
        "annual_total_amount": round(annual_total_amount, 2),
        "annual_total_yoy": annual_total_yoy,
        "trend_today_new": trend_today_new,
        "trend_today_amount": trend_today_amount,
        "trend_overdue": trend_overdue,
        "trend_annual": trend_annual,
    }


# ---------------------------------------------------------------- 造数
async def _order(code, order_date, *, status="AUDITED", review="已审核", delivery=None, amount="0", **extra):
    return await SalesOrder.create(
        tenant_id=TENANT,
        order_code=code,
        customer_id=1,
        customer_name="客户",
        order_date=order_date,
        delivery_date=delivery or order_date,
        status=status,
        review_status=review,
        total_amount=Decimal(amount),
        **extra,
    )


async def _scenario() -> None:
    """覆盖：今日/近 7 天/上月/去年/未来下单，已取消、已完成、已驳回、待审核，逾期，已删除，其它租户。"""
    await _order("SO-1", date(2026, 12, 4), delivery=date(2026, 12, 1), amount="100.5")
    await _order("SO-2", date(2026, 12, 4), status="CANCELLED", amount="200")
    await _order("SO-3", date(2026, 12, 3), status="已确认", review="待审核", delivery=date(2026, 12, 10), amount="300")
    await _order("SO-4", date(2026, 11, 28), status="COMPLETED", review="审核通过", amount="400")
    await _order("SO-5", date(2026, 1, 15), status="AUDITED", review="已驳回", amount="500")
    await _order("SO-6", date(2025, 12, 4), amount="600")
    await _order("SO-7", date(2025, 12, 5), amount="700")
    await _order("SO-8", date(2025, 6, 1), status="已完成", amount="800")
    await _order("SO-9", date(2026, 12, 4), status="FINISHED", review="PENDING_REVIEW", amount="900")
    await _order("SO-10", date(2026, 12, 5), amount="1000")
    await _order("SO-11", date(2026, 11, 4), status="已取消", amount="10")
    await _order("SO-12", date(2026, 12, 4), amount="5000", deleted_at=datetime(2026, 12, 4, 1, 0))  # 已软删除
    await SalesOrder.create(
        tenant_id=2, order_code="SO-OTHER-TENANT", customer_id=1, customer_name="客户",
        order_date=date(2026, 12, 4), delivery_date=date(2026, 12, 4), status="AUDITED",
        total_amount=Decimal("9000"),
    )


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models("apps.kuaizhizao.models.sales_order")
    yield
    await Tortoise.close_connections()


def _base():
    # 与端点一致：租户隔离 + 未删除（数据范围由端点先行施加）
    return SalesOrder.filter(tenant_id=TENANT, deleted_at__isnull=True)


@pytest.mark.asyncio
@pytest.mark.parametrize("today", [date(2026, 12, 4), date(2026, 1, 15), date(2026, 2, 28)])
async def test_matches_reference_snapshot_in_two_statements(db, today):
    await _scenario()
    expected = await _reference_snapshot(_base(), today)
    async with count_queries() as counter:
        actual = await collect_sales_order_statistics(_base(), today)
    assert counter.count == 2  # 全部 COUNT 一条 + 全部金额合计一条
    for key, value in expected.items():
        assert actual[key] == value, key
    # 派生字段由已比对的数值直接推出
    assert actual["avg_delivery_cycle"] == 5.2
    assert actual["yesterday_today_new"] == actual["trend_today_new"][-2]["value"]
    assert actual["yesterday_today_amount"] == actual["trend_today_amount"][-2]["value"]
    assert actual["yesterday_overdue"] == actual["trend_overdue"][-2]["value"]
    assert actual["trend_unfulfilled"] == [{"date": x["date"], "value": actual["unfulfilled_count"]} for x in actual["trend_today_new"]]
    assert actual["trend_pending_review"] == [
        {"date": x["date"], "value": actual["pending_review_count"]} for x in actual["trend_today_new"]
    ]
    assert actual["trends"] == {
        "today_new": [x["value"] for x in actual["trend_today_new"]],
        "today_new_amount": [x["value"] for x in actual["trend_today_amount"]],
        "unfulfilled": [x["value"] for x in actual["trend_unfulfilled"]],
        "annual_total": [x["value"] for x in actual["trend_annual"]],
    }


@pytest.mark.asyncio
async def test_known_values_on_the_seed_dataset(db):
    await _scenario()
    actual = await collect_sales_order_statistics(_base(), date(2026, 12, 4))
    assert actual["today_new_count"] == 3  # SO-1、SO-2、SO-9
    assert actual["today_new_amount"] == 1000.5  # 100.5 + 900（已取消的 SO-2 不计）
    assert actual["pending_review_count"] == 2  # SO-3、SO-9
    assert actual["overdue_count"] == 3  # 交货日早于今天且已审核：SO-1、SO-6、SO-7
    assert actual["in_progress_count"] == 5  # 已审核/已确认且未驳回：SO-1、SO-3、SO-6、SO-7、SO-10
    # 年度（今年下单，不含已取消与已驳回）：100.5 + 300 + 400 + 900 + 1000
    assert actual["annual_total_amount"] == 2700.5
    assert actual["trend_annual"][-1] == {"date": "2026-12", "value": 2300.5}  # 100.5 + 300 + 900 + 1000，不含已取消的 SO-2
    assert actual["trend_annual"][-2] == {"date": "2026-11", "value": 400}  # 不含已取消的 SO-11
    assert actual["trend_annual"][0] == {"date": "2026-06", "value": 0}


@pytest.mark.asyncio
async def test_statement_count_is_independent_of_order_count(db):
    today = date(2026, 12, 4)

    async def seed(size: int) -> None:
        for index in range(size):
            await _order(f"BULK-{size}-{index}", today - timedelta(days=index % 9), amount=str(index))

    async def run() -> None:
        await collect_sales_order_statistics(_base(), today)

    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(1, 25), label="销售订单统计")
    assert max(counts.values()) == 2


@pytest.mark.asyncio
async def test_no_orders_returns_zeros_without_failing(db):
    async with count_queries() as counter:
        actual = await collect_sales_order_statistics(_base(), date(2026, 12, 4))
    assert counter.count == 2
    assert actual["active_count"] == 0 and actual["annual_total_amount"] == 0 and actual["annual_total_yoy"] == 0
    assert [x["value"] for x in actual["trend_today_amount"]] == [0] * 7
    assert [x["date"] for x in actual["trend_annual"]] == [f"2026-{month:02d}" for month in range(6, 13)]  # 近 7 个月含当月
