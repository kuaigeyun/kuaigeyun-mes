"""count_many / scalar_many：多条 COUNT、聚合合并成一次往返，结果必须与逐条执行完全一致。"""

from datetime import datetime, timezone
from decimal import Decimal

import pytest
import pytest_asyncio
from tortoise import Tortoise, fields
from tortoise.functions import Sum
from tortoise.models import Model

from core.utils.multi_count import count_many, scalar_many

from query_budget import count_queries, init_sqlite_models


class CountDoc(Model):
    id = fields.IntField(pk=True)
    tenant_id = fields.IntField()
    status = fields.CharField(max_length=32)
    owner = fields.CharField(max_length=32)
    due_at = fields.DatetimeField(null=True)
    amount = fields.DecimalField(max_digits=18, decimal_places=4, default=0)

    class Meta:
        table = "perf_count_docs"


NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)
PAST = datetime(2026, 1, 1, tzinfo=timezone.utc)


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(__name__)
    yield
    await Tortoise.close_connections()


async def seed(n: int) -> None:
    for i in range(n):
        await CountDoc.create(
            tenant_id=1,
            status=["pending", "done", "it's"][i % 3],
            owner=f"u{i % 4}",
            due_at=PAST if i % 2 else NOW,
            amount=Decimal(i),
        )
    await CountDoc.create(tenant_id=2, status="pending", owner="other", amount=1)


@pytest.mark.asyncio
async def test_matches_individual_counts_in_one_statement(db):
    await seed(30)
    base = CountDoc.filter(tenant_id=1, status__in=["pending", "it's"])
    querysets = [
        base,
        base.exclude(owner="u0"),
        CountDoc.filter(tenant_id=1, due_at__lt=NOW).exclude(status__in=["done"]),
        CountDoc.filter(tenant_id=1).order_by("-id").limit(5),
        CountDoc.filter(tenant_id=1).offset(7),
        CountDoc.filter(tenant_id=1, status="missing"),
        CountDoc.filter(tenant_id=999),
    ]
    expected = [await qs.count() for qs in querysets]
    async with count_queries() as counter:
        actual = await count_many(querysets)
    assert actual == expected
    assert counter.count == 1  # 一条 SQL
    assert counter.statements[0].count("COUNT(") == len(querysets)


@pytest.mark.asyncio
async def test_quote_in_filter_value_is_escaped(db):
    await seed(9)
    async with count_queries() as counter:
        assert await count_many([CountDoc.filter(tenant_id=1, status="it's")]) == [3]
    assert "it''s" in counter.statements[0]


@pytest.mark.asyncio
async def test_empty_input_sends_nothing(db):
    async with count_queries() as counter:
        assert await count_many([]) == []
    assert counter.count == 0


def _total(query):
    return query.annotate(total=Sum("amount")).values("total")


@pytest.mark.asyncio
async def test_scalar_many_matches_individual_sums_in_one_statement(db):
    await seed(30)
    base = CountDoc.filter(tenant_id=1)
    querysets = [
        _total(base),
        _total(base.exclude(status="done")),
        _total(base.filter(status="missing")),  # 空集：合计为 None，由调用方解释
        _total(CountDoc.filter(tenant_id=999)),
        _total(base.filter(amount__gt=Decimal(20))),
        _total(base.filter(status="it's")),
    ]
    expected = [(await qs)[0]["total"] for qs in querysets]
    async with count_queries() as counter:
        actual = await scalar_many(querysets)
    assert actual == expected
    assert actual[2] is None and actual[3] is None
    assert counter.count == 1  # 一条 SQL
    assert counter.statements[0].count("SUM(") == len(querysets)
    assert "it''s" in counter.statements[0]


@pytest.mark.asyncio
async def test_scalar_many_empty_input_sends_nothing(db):
    async with count_queries() as counter:
        assert await scalar_many([]) == []
    assert counter.count == 0
