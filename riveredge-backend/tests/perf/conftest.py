"""tests/perf 公共夹具：内存 sqlite 建表 + 驱动层 SQL 计数。

规范 L2 的两条断言都靠它们：

- **查询数**：``async with count_sql() as counter: ...`` 后断言 ``counter.count``；
- **不随数据量变化**：``await assert_constant_query_count(seed=..., run=...)``——造 1 行和造 20 行各跑一次，SQL 条数必须相等。

计数打在驱动类上，事务包装对象里的语句也看得见；只有真正发到数据库的才算。
"""

from __future__ import annotations

from contextlib import AbstractAsyncContextManager
from typing import Any, AsyncIterator, Awaitable, Callable

import pytest
import pytest_asyncio
from tortoise import Tortoise

from query_budget import QueryCounter, assert_constant_query_count, count_queries, init_sqlite_models

InitModels = Callable[..., Awaitable[None]]


@pytest_asyncio.fixture
async def sqlite_models() -> AsyncIterator[InitModels]:
    """建表函数：``await sqlite_models("core.models.a", "core.models.b")``；用完自动断开。

    ``use_tz=True`` 与线上一致（时间字段是 aware datetime）。
    """
    initialized = False

    async def _init(*modules: str, **options: Any) -> None:
        nonlocal initialized
        await init_sqlite_models(*modules, **options)
        initialized = True

    yield _init
    if initialized:
        await Tortoise.close_connections()


@pytest.fixture
def count_sql() -> Callable[[], AbstractAsyncContextManager[QueryCounter]]:
    """``async with count_sql() as counter:``，期间发出的 SQL 条数与语句记在 counter 上。"""
    return count_queries


__all__ = ["QueryCounter", "assert_constant_query_count", "count_sql", "sqlite_models"]
