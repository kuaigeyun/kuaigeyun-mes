"""付款单列表：筛选合计与列表同筛选口径，且金额口径与前端逐行换算一致。

用内存 sqlite + 真实 Payment 模型跑真实的条件聚合 SQL，再与前端
``resolvePaymentListDisplayAmounts`` 的等价 Python 实现逐字段比对——
这是「一条 SQL 取代前端全量拉取求和」成立的根基。
"""

from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.kuaizhizao.finance.models.payment import Payment
from apps.kuaizhizao.finance.services.payment_list_enrichment import (
    build_payment_list_query,
    summarize_payment_list,
)


@pytest_asyncio.fixture
async def db():
    await Tortoise.init(
        db_url="sqlite://:memory:",
        modules={"models": [
            "core.models.resource_category", "apps.kuaizhizao.finance.models.payment",
        ]},
    )
    await Tortoise.generate_schemas()
    try:
        yield
    finally:
        await Tortoise.close_connections()


async def make_payment(code, **kw):
    fields = dict(
        tenant_id=1, payment_code=code, supplier_id=kw.pop("supplier_id", 1),
        supplier_name=kw.pop("supplier_name", "供应商A"),
        total_amount=Decimal("0"), settled_amount=Decimal("0"), unsettled_amount=Decimal("0"),
        payment_date=date(2026, 6, 1), payment_method="银行转账", settlement_type="normal",
        status="Confirmed", review_status="已审核",
    )
    fields.update(kw)
    return await Payment.create(**fields)


def frontend_display_sum(rows):
    """前端 ``resolvePaymentListDisplayAmounts`` + ``sumPaymentListDisplayAmountFields`` 的等价实现。"""
    out = {
        "total_amount": Decimal("0"), "settled_amount": Decimal("0"),
        "prepayment_deduction_amount": Decimal("0"), "unsettled_amount": Decimal("0"),
    }
    for r in rows:
        is_prepay = str(r.settlement_type or "normal") == "prepayment"
        is_offset = str(r.payment_method or "").strip() == "预付抵扣"
        total = Decimal(str(r.total_amount or 0))
        settled = Decimal(str(r.settled_amount or 0))
        unsettled = Decimal(str(r.unsettled_amount or 0))
        if not is_offset:
            out["total_amount"] += total
        if not is_prepay:
            out["settled_amount"] += settled
        else:
            out["prepayment_deduction_amount"] += settled
        out["unsettled_amount"] += unsettled
    return out


@pytest.mark.asyncio
async def test_summary_amounts_match_frontend_display_logic(db):
    """混合普通付款 / 预付抵扣 / 预付款 / 退款 / 已取消，SQL 聚合须与前端逐行换算一致。"""
    await make_payment("P1", total_amount="100.0000", settled_amount="60.0000", unsettled_amount="40.0000")
    await make_payment("P2", payment_method="预付抵扣",
                       total_amount="50.0000", settled_amount="50.0000", unsettled_amount="0.0000")
    await make_payment("P3", settlement_type="prepayment",
                       total_amount="300.0000", settled_amount="120.0000", unsettled_amount="180.0000")
    await make_payment("P4", payment_method="现金",
                       total_amount="10.0000", settled_amount="0.0000", unsettled_amount="10.0000")
    # 退款与已取消：列表默认排除退款；本用例不传 unsettled_only，已取消仍会出现
    await make_payment("P5", settlement_type="refund", total_amount="999", settled_amount="0", unsettled_amount="0")
    await make_payment("P6", total_amount="7.5", settled_amount="0", unsettled_amount="7.5")

    summary = await summarize_payment_list(1)
    rows = await build_payment_list_query(1)[0].all()
    expected = frontend_display_sum(rows)

    assert summary["total"] == 5
    assert {k: summary[k] for k in expected} == expected
    # 付款总额：P1 100 + P3 300 + P4 10 + P6 7.5（预付抵扣 P2 不计）
    assert expected["total_amount"] == Decimal("417.5")
    # 已核销：只排除「预付款」类型 P3；预付抵扣 P2 的 50 照常计入 → 60 + 50
    assert expected["settled_amount"] == Decimal("110")
    # 预付抵扣金额：仅预付款 P3 的 settled
    assert expected["prepayment_deduction_amount"] == Decimal("120")
    # 待核销：全部行 P1 40 + P3 180 + P4 10 + P6 7.5
    assert expected["unsettled_amount"] == Decimal("237.5")


@pytest.mark.asyncio
async def test_summary_and_list_apply_identical_filters(db):
    await make_payment("A1", supplier_id=1, status="Confirmed", payment_date=date(2026, 6, 1),
                       total_amount="10", unsettled_amount="10")
    await make_payment("A2", supplier_id=2, status="Confirmed", payment_date=date(2026, 6, 2),
                       total_amount="20", unsettled_amount="20")
    await make_payment("A3", supplier_id=1, status="Cancelled", payment_date=date(2026, 7, 1),
                       total_amount="40", unsettled_amount="0")
    await make_payment("A4", supplier_id=1, status="Confirmed", payment_date=date(2026, 7, 3),
                       total_amount="80", unsettled_amount="0")
    await make_payment("A5", supplier_id=1, status="Confirmed", payment_date=date(2026, 7, 3),
                       total_amount="160", unsettled_amount="0", deleted_at=datetime.now(timezone.utc))

    filters = dict(
        supplier_id=1,
        doc_date_start="2026-06-01",
        doc_date_end="2026-06-30",
    )
    summary = await summarize_payment_list(1, **filters)
    listed = await build_payment_list_query(1, **filters)[0].all()

    assert summary["total"] == len(listed) == 1
    assert [p.payment_code for p in listed] == ["A1"]
    assert summary["total_amount"] == Decimal("10")

    unsettled = await summarize_payment_list(1, unsettled_only=True)
    assert unsettled["total"] == 2  # A1, A2；已取消的 A3 被 unsettled_only 排除


@pytest.mark.asyncio
async def test_summary_returns_zero_decimals_when_no_rows(db):
    summary = await summarize_payment_list(1, keyword="不存在")
    assert summary == {
        "total": 0,
        "total_amount": Decimal("0"),
        "settled_amount": Decimal("0"),
        "prepayment_deduction_amount": Decimal("0"),
        "unsettled_amount": Decimal("0"),
    }


@pytest.mark.asyncio
async def test_summary_excludes_refund_by_default_and_includes_when_explicit(db):
    await make_payment("R1", settlement_type="refund", total_amount="500", unsettled_amount="0")
    await make_payment("N1", total_amount="100", unsettled_amount="100")

    default = await summarize_payment_list(1)
    assert default["total"] == 1
    assert default["total_amount"] == Decimal("100")

    explicit = await summarize_payment_list(1, settlement_type="refund")
    assert explicit["total"] == 1
    assert explicit["total_amount"] == Decimal("500")
