"""采购订单指标卡统计：计数、金额合计、本月到货合并成两条 SQL，结果与改造前的逐条算法一致。

``_reference_snapshot`` 是 2026-12 改造前 get_purchase_order_statistics 的算法原样冻结（去掉日志、
异常兜底），作为对照答案。逾期数由采购到货预警服务给出（这里打桩），供应商准时交货率那段逐行逻辑
原样未动，另用手算值核对。
"""

from datetime import date, datetime, timedelta
from decimal import Decimal
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.kuaizhizao.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from apps.kuaizhizao.models.purchase_receipt import PurchaseReceipt
from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
from apps.kuaizhizao.services import purchase_order_statistics_service as svc
from apps.kuaizhizao.services.purchase_arrival_warning_service import PurchaseArrivalWarningService

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
TODAY = date(2026, 12, 4)
D = Decimal
AUDITED = ("AUDITED", "已审核", "CONFIRMED", "已确认", "audited", "已通过")


# ---------------------------------------------------------------- 改造前的逐条算法（对照答案）
def _sum(vals):
    return float(sum(v for v in vals if v is not None))


async def _reference_snapshot(tenant_id, today):
    base = PurchaseOrder.filter(tenant_id=tenant_id)
    pending_review = ("PENDING", "PENDING_REVIEW", "待审核", "pending_review")
    cancelled = ["DRAFT", "草稿", "draft", "CANCELLED", "已取消", "cancelled"]
    rejected = ["REJECTED", "已驳回", "审核驳回", "驳回", "rejected"]
    cancelled_amount = ["CANCELLED", "已取消", "cancelled"]

    active_count = await base.exclude(status__in=cancelled).exclude(review_status__in=rejected).count()
    pending_review_count = await base.filter(review_status__in=list(pending_review)).count()
    in_progress_count = await base.filter(status__in=list(AUDITED)).exclude(review_status__in=rejected).count()

    year_start = date(today.year, 1, 1)
    year_vals = await base.filter(order_date__gte=year_start).exclude(status__in=cancelled_amount).values_list(
        "total_amount", flat=True
    )
    annual_total_amount = _sum(year_vals)

    month_start = date(today.year, today.month, 1)
    month_order_ids = await base.filter(order_date__gte=month_start).exclude(status__in=cancelled_amount).values_list(
        "id", flat=True
    )
    month_order_id_list = list(month_order_ids)
    if month_order_id_list:
        item_rows = await PurchaseOrderItem.filter(order_id__in=month_order_id_list).values_list(
            "ordered_quantity", "received_quantity"
        )
        month_total_qty = sum(float(q or 0) for q, _ in item_rows)
        month_received_qty = sum(float(r or 0) for _, r in item_rows)
        if month_total_qty > 0:
            monthly_arrival_rate = round(min(100.0, month_received_qty / month_total_qty * 100), 1)
        else:
            month_total = len(month_order_id_list)
            month_arrived = await base.filter(
                id__in=month_order_id_list,
                status__in=list(AUDITED) + ["received", "partial_received", "completed", "已收货", "部分收货", "已完成"],
            ).count()
            monthly_arrival_rate = round(month_arrived / month_total * 100, 1) if month_total else 0.0
    else:
        monthly_arrival_rate = 0.0

    trend_annual = []
    for i in range(6, -1, -1):
        m = today.month - i
        y = today.year
        while m <= 0:
            m += 12
            y -= 1
        ms = date(y, m, 1)
        me = date(y, m + 1, 1) - timedelta(days=1) if m < 12 else date(y + 1, 1, 1) - timedelta(days=1)
        vals = await base.filter(order_date__gte=ms, order_date__lte=me).exclude(status__in=cancelled_amount).values_list(
            "total_amount", flat=True
        )
        trend_annual.append(_sum(vals))

    return {
        "active_count": active_count,
        "pending_review_count": pending_review_count,
        "in_progress_count": in_progress_count,
        "total_amount": round(annual_total_amount, 2),
        "annual_total_amount": round(annual_total_amount, 2),
        "monthly_arrival_rate": monthly_arrival_rate,
        "trends": {"arrival_rate": [monthly_arrival_rate] * 7, "annual_total": trend_annual},
    }


# ---------------------------------------------------------------- 造数
async def _order(code, order_date, *, status="AUDITED", review="审核通过", amount="0", tenant_id=TENANT, **extra):
    return await PurchaseOrder.create(
        tenant_id=tenant_id,
        order_code=code,
        supplier_id=1,
        supplier_name="供应商",
        order_date=order_date,
        delivery_date=order_date,
        status=status,
        review_status=review,
        total_amount=D(amount),
        **extra,
    )


async def _item(order, code, ordered, received, *, required=date(2026, 12, 31)):
    return await PurchaseOrderItem.create(
        tenant_id=TENANT,
        order=order,
        material_id=1,
        material_code=code,
        material_name=f"物料{code}",
        ordered_quantity=D(ordered),
        received_quantity=D(received),
        unit="个",
        unit_price=D("1"),
        total_price=D(ordered),
        required_date=required,
    )


async def _receipt(code, receipt_time, *, deleted_at=None):
    return await PurchaseReceipt.create(
        tenant_id=TENANT,
        receipt_code=code,
        purchase_order_code="PO",
        supplier_id=1,
        supplier_name="供应商",
        receipt_time=receipt_time,
        deleted_at=deleted_at,
    )


async def _receipt_line(receipt, code, *, purchase_order_item_id):
    return await PurchaseReceiptItem.create(
        tenant_id=TENANT,
        receipt_id=receipt.id,
        material_id=1,
        material_code=code,
        material_name=f"物料{code}",
        material_unit="个",
        receipt_quantity=D("1"),
        unit_price=D("1"),
        total_amount=D("1"),
        qualified_quantity=D("1"),
        unqualified_quantity=D("0"),
        purchase_order_item_id=purchase_order_item_id,
    )


async def _scenario() -> None:
    """覆盖：已审核、草稿、已取消（中英文）、已驳回、去年、今年年初、上月、已软删除、其它租户。"""
    po1 = await _order("PO-1", date(2026, 12, 2), amount="1000")
    po2 = await _order("PO-2", date(2026, 12, 3), status="DRAFT", review="PENDING", amount="2000")
    po3 = await _order("PO-3", date(2026, 12, 1), status="CANCELLED", amount="8000")
    po4 = await _order("PO-4", date(2026, 12, 2), status="已审核", review="已驳回", amount="3000")
    po5 = await _order("PO-5", date(2026, 11, 20), status="CONFIRMED", amount="4000")
    await _order("PO-6", date(2026, 1, 15), status="audited", amount="5000")
    await _order("PO-7", date(2025, 12, 10), amount="9000")
    await _order("PO-8", date(2026, 12, 4), status="cancelled", amount="7000")
    po9 = await _order("PO-9", date(2026, 12, 3), amount="6000", deleted_at=datetime(2026, 12, 3, 8, 0))
    await _order("PO-10", date(2026, 12, 4), amount="99000", tenant_id=2)
    await _order("PO-11", date(2026, 10, 10), amount="10000")  # 没有明细：当月到货率走订单数口径

    item_a = await _item(po1, "M-A", "10", "10", required=date(2026, 12, 5))
    item_b = await _item(po1, "M-B", "5", "0", required=date(2026, 12, 1))
    await _item(po2, "M-C", "8", "8")
    await _item(po4, "M-D", "4", "1")
    await _item(po3, "M-E", "100", "100")  # 已取消订单的行不计入本月到货
    await _item(po9, "M-F", "20", "20")  # 订单已软删除，但改造前的口径照样计入
    item_g = await _item(po5, "M-G", "6", "6", required=date(2026, 11, 20))

    # 入库：两条今年、一条去年、一条已删除
    r1 = await _receipt("RC-1", datetime(2026, 12, 3, 4, 0))
    r2 = await _receipt("RC-2", datetime(2026, 11, 20, 4, 0))
    r3 = await _receipt("RC-3", datetime(2025, 12, 31, 4, 0))
    await _receipt_line(r1, "M-A", purchase_order_item_id=item_a.id)  # 12-03 入库，要求 12-05：准时
    await _receipt_line(r1, "M-B", purchase_order_item_id=item_b.id)  # 12-03 入库，要求 12-01：迟到
    await _receipt_line(r2, "M-C", purchase_order_item_id=item_g.id)  # 当天入库：准时
    await _receipt_line(r1, "M-H", purchase_order_item_id=None)  # 空白建单：不参与
    await _receipt_line(r1, "M-I", purchase_order_item_id=999999)  # 悬空行：不参与
    await _receipt_line(r3, "M-J", purchase_order_item_id=item_a.id)  # 去年入库：不参与


@pytest_asyncio.fixture
async def overdue(monkeypatch):
    """采购到货预警服务的逾期行数打桩；返回 AsyncMock，用例可改返回值或让它抛错。"""
    stub = AsyncMock(return_value=3)
    monkeypatch.setattr(PurchaseArrivalWarningService, "count_overdue_open_lines", stub)
    return stub


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(
        "apps.kuaizhizao.models.purchase_order",
        "apps.kuaizhizao.models.purchase_receipt",
        "apps.kuaizhizao.models.purchase_receipt_item",
    )
    yield
    await Tortoise.close_connections()


@pytest.mark.asyncio
async def test_matches_reference_snapshot_with_merged_statements(db, overdue):
    await _scenario()
    expected = await _reference_snapshot(TENANT, TODAY)
    async with count_queries() as counter:
        actual = await svc.collect_purchase_order_statistics(TENANT, TODAY)
    assert counter.count == 6  # 计数一条 + 当月订单 id + 金额/本月到货一条 + 准时交货率三条（逾期服务已打桩）
    assert {key: actual[key] for key in expected} == expected
    assert actual["overdue_count"] == 3 and overdue.await_count == 1
    # 手算口径抽查
    assert (actual["active_count"], actual["pending_review_count"], actual["in_progress_count"]) == (6, 1, 6)
    assert actual["annual_total_amount"] == 31000  # 1000 + 2000 + 3000 + 4000 + 5000 + 6000 + 10000
    assert actual["monthly_arrival_rate"] == 83.0  # 本月订购 47，已到货 39
    assert actual["trends"]["annual_total"] == [0, 0, 0, 0, 10000, 4000, 12000]  # 6~12 月
    assert actual["trends"]["annual_total"][-1] == 12000  # 12 月：1000 + 2000 + 3000 + 6000，不含已取消的 PO-8


@pytest.mark.asyncio
async def test_orders_without_item_lines_fall_back_to_order_count(db, overdue):
    """月初以来的订单都没有明细行时，到货率退回「已到货订单 / 订单数」。"""
    await _order("PO-T3-1", date(2026, 10, 10), status="AUDITED", tenant_id=3)
    await _order("PO-T3-2", date(2026, 10, 11), status="DRAFT", review="PENDING", tenant_id=3)
    today = date(2026, 10, 15)
    expected = await _reference_snapshot(3, today)
    actual = await svc.collect_purchase_order_statistics(3, today)
    assert {key: actual[key] for key in expected} == expected
    assert actual["monthly_arrival_rate"] == 50.0  # 1 张已审核 / 2 张


@pytest.mark.asyncio
async def test_no_orders_since_month_start_rate_is_zero(db, overdue):
    await _scenario()
    today = date(2027, 2, 1)  # 跨年，且 2 月初以来没有任何订单
    expected = await _reference_snapshot(TENANT, today)
    async with count_queries() as counter:
        actual = await svc.collect_purchase_order_statistics(TENANT, today)
    assert counter.count == 4  # 没有月初以来的订单：不取到货数量；今年也没有入库单
    assert {key: actual[key] for key in expected} == expected
    assert actual["monthly_arrival_rate"] == 0.0


@pytest.mark.asyncio
async def test_arrival_rate_keeps_the_month_start_lower_bound_only(db, overdue):
    """既有口径：「本月」只按 order_date >= 月初 筛，之后的月份也计入。改造前后必须一致。"""
    await _scenario()
    today = date(2026, 9, 15)
    expected = await _reference_snapshot(TENANT, today)
    actual = await svc.collect_purchase_order_statistics(TENANT, today)
    assert {key: actual[key] for key in expected} == expected
    assert actual["monthly_arrival_rate"] == 84.9  # 9 月以来的订单行：订购 53，已到货 45


@pytest.mark.asyncio
async def test_supplier_on_time_rate_counts_only_valid_lines(db, monkeypatch):
    from infra.config.infra_config import infra_settings

    monkeypatch.setattr(infra_settings, "TIMEZONE", "Asia/Shanghai")
    await _scenario()
    # 参与统计 3 行（空白建单、悬空行、去年入库不参与）：准时 2 行 → 66.7
    assert await svc._supplier_on_time_rate(TENANT, date(2026, 1, 1)) == 66.7


@pytest.mark.asyncio
async def test_overdue_service_failure_does_not_break_the_cards(db, overdue):
    overdue.side_effect = RuntimeError("boom")
    actual = await svc.collect_purchase_order_statistics(TENANT, TODAY)
    assert actual["overdue_count"] == 0 and actual["active_count"] == 0


@pytest.mark.asyncio
async def test_statement_count_is_independent_of_order_count(db, overdue):
    async def seed(size: int) -> None:
        for index in range(size):
            order = await _order(f"BULK-{size}-{index}", date(2026, 12, 1) + timedelta(days=index % 3), amount=str(index))
            await _item(order, f"MB-{size}-{index}", "5", "2")

    async def run() -> None:
        await svc.collect_purchase_order_statistics(TENANT, TODAY)

    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(1, 15), label="采购订单统计")
    assert max(counts.values()) == 4  # 本用例没有入库单：计数 + 月初以来订单 id + 合计各一条，准时交货率只查入库单头
