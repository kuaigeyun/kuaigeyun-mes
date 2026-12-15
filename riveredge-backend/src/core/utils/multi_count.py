"""多条 COUNT / 聚合合并成一次数据库往返。

规范 L2/L3：统计、角标这类「一个接口发几十个 COUNT」的场景必须合并。每条 COUNT 是一次
网络往返——销售订单统计曾 46 条、菜单角标 309 条，其中绝大多数是互相独立的 COUNT。

做法：把每个查询集编译成 ORM 自己的语句（参数由 ORM 内联并转义，与逐条执行完全相同），
作为标量子查询并进一条 SELECT。语义与逐条执行一致，含 limit/offset 的收尾处理。

用法::

    from core.utils.multi_count import count_many, scalar_many

    pending, overdue, in_progress = await count_many([
        base.filter(status="pending"),
        base.filter(deadline__lt=now).exclude(status__in=TERMINAL),
        base.filter(status="in_progress"),
    ])
    # 金额合计在数据库里算，不再把整列取回内存：一条 SQL 取回全部合计，空集为 None
    year_total, last_year_total = await scalar_many([
        base.filter(ordered_at__gte=year_start).annotate(total=Sum("amount")).values("total"),
        base.filter(ordered_at__gte=last_year_start).annotate(total=Sum("amount")).values("total"),
    ])

约束：所有查询集必须落在同一个数据库连接上；查询集之间不能有依赖关系。
"""

from __future__ import annotations

from typing import Any, Sequence, Union

from tortoise.queryset import CountQuery, QuerySet

CountSource = Union[QuerySet, CountQuery]


def _count_subquery(source: CountSource, index: int) -> tuple[str, Any]:
    # 两种输入：查询集（走它自己的 .count()），或已经 .count() 过的 CountQuery
    count_query = source if isinstance(source, CountQuery) else source.count()
    if count_query._db is None:
        count_query._db = count_query._choose_db()  # 与 await qs.count() 走同一选库逻辑
    count_query._make_query()
    # 外面再包一层 LIMIT 1：带 GROUP BY 的 COUNT 会返回多行，逐条执行时 ORM 也只取第一行
    sql = f'(SELECT * FROM ({count_query.query}) AS "_mc{index}" LIMIT 1)'
    return sql, count_query


async def count_many(sources: Sequence[CountSource]) -> list[int]:
    """顺序返回每个查询集（或 CountQuery）的 COUNT 结果，只发一条 SQL。"""
    if not sources:
        return []

    parts: list[str] = []
    counts: list[Any] = []
    connection: Any = None
    for index, source in enumerate(sources):
        sql, count_query = _count_subquery(source, index)
        if connection is None:
            connection = count_query._db
        elif count_query._db is not connection:
            raise ValueError("count_many：所有查询集必须使用同一个数据库连接")
        parts.append(f'{sql} AS "c{index}"')
        counts.append(count_query)

    _, rows = await connection.execute_query(f"SELECT {', '.join(parts)}")
    row = dict(rows[0]) if rows else {}
    result: list[int] = []
    for index, count_query in enumerate(counts):
        value = row.get(f"c{index}")
        if value is None:
            result.append(0)
            continue
        # 与 tortoise.queryset.CountQuery._execute 的收尾一致
        value = int(value) - (count_query.offset or 0)
        if count_query.limit and value > count_query.limit:
            value = count_query.limit
        result.append(value)
    return result


async def scalar_many(querysets: Sequence[QuerySet]) -> list[Any]:
    """把多个「一行一列」的聚合查询集并成一条 SQL，按入参顺序返回第一行第一列。

    入参形如 ``query.annotate(total=Sum("amount")).values("total")``：聚合查询恒返回一行，
    没有匹配行时合计为 None（调用方自己决定 None 的含义）。禁止把可能返回多行的查询集传进来。
    """
    if not querysets:
        return []

    parts: list[str] = []
    connection: Any = None
    for index, queryset in enumerate(querysets):
        if queryset._db is None:
            queryset._db = queryset._choose_db()  # 与 await qs 走同一选库逻辑
        if connection is None:
            connection = queryset._db
        elif queryset._db is not connection:
            raise ValueError("scalar_many：所有查询集必须使用同一个数据库连接")
        query = str(queryset.as_query())
        parts.append(f'(SELECT * FROM ({query}) AS "_ms{index}" LIMIT 1) AS "s{index}"')

    _, rows = await connection.execute_query(f"SELECT {', '.join(parts)}")
    row = dict(rows[0]) if rows else {}
    return [row.get(f"s{index}") for index in range(len(querysets))]
