"""性能门禁测试的公共助手（规范见 docs/notes/core-performance-contract.md）。

- ``count_queries``：在内存 sqlite 上包住驱动层的执行入口，数一次调用期间发了多少条 SQL；
- ``assert_constant_query_count``：分页不变性助手——同一读取函数在 1 行与 N 行数据上发出的 SQL
  条数必须相等。这是判定 N+1 的硬指标，不依赖数据量，也不依赖 PostgreSQL；
- ``init_sqlite_models``：用真实业务模型在内存 sqlite 上建表。

断言写法提炼自 tests/core/services/approval/test_approval_page_prefetch.py。
"""

from __future__ import annotations

import inspect
from contextlib import asynccontextmanager
from contextvars import ContextVar
from typing import Awaitable, Callable, Iterator
from unittest.mock import patch

from tortoise import Tortoise
from tortoise.backends.base.executor import EXECUTOR_CACHE
from tortoise.backends.sqlite.schema_generator import SqliteSchemaGenerator

_EXECUTORS = ("execute_query", "execute_query_dict", "execute_insert", "execute_many")

_active: ContextVar["QueryCounter | None"] = ContextVar("query_budget_counter", default=None)


def reset_executor_cache() -> None:
    """清掉 Tortoise 的执行器缓存。

    它按「连接名 + 表名」缓存 INSERT 语句和字段转换，**不区分后端**。同一进程里 sqlite 测试先跑过，
    之后连 PostgreSQL 的集成测试（RIVEREDGE_PG_INTEGRATION）就会拿到 sqlite 的语句和取值转换而报语法错。
    换后端前必须清一次。
    """
    EXECUTOR_CACHE.clear()


async def init_sqlite_models(*model_modules: str, use_tz: bool = False) -> None:
    """用真实业务模型在内存 sqlite 上建表；用完 ``await Tortoise.close_connections()``。

    ``use_tz=True`` 与线上一致（时间字段是 aware datetime）。模型里以枚举作字段默认值时，sqlite 建表语句的
    默认值编码器不认识该类型；测试造数总是显式写满字段，建表默认值用不上，这里统一置为 NULL。
    """
    reset_executor_cache()
    await Tortoise.init(db_url="sqlite://:memory:", modules={"models": list(model_modules)}, use_tz=use_tz)
    with patch.object(SqliteSchemaGenerator, "_escape_default_value", return_value="NULL"):
        await Tortoise.generate_schemas()


class QueryCounter:
    def __init__(self) -> None:
        self.count = 0
        self.statements: list[str] = []


def _counting(original):
    async def wrapper(self, query, *args, **kwargs):
        counter = _active.get()
        if counter is not None:
            counter.count += 1
            counter.statements.append(str(query))
        return await original(self, query, *args, **kwargs)

    return wrapper


def _driver_patches() -> list:
    """在驱动类上包住四个执行入口。

    必须打在类上而不是某个连接对象上：事务里的语句走的是另一个事务包装对象，只包默认连接会把
    ``in_transaction`` 里发出的 SQL 漏掉。事务包装类自己重写过的入口（如 execute_many）单独包，
    继承来的入口只包基类，避免重复计数。
    """
    driver_cls = type(Tortoise.get_connection("default"))
    classes = [driver_cls]
    wrapper_cls = getattr(inspect.getmodule(driver_cls), "TransactionWrapper", None)
    if wrapper_cls is not None and wrapper_cls is not driver_cls and issubclass(wrapper_cls, driver_cls):
        classes.append(wrapper_cls)
    patches = []
    for cls in classes:
        for name in _EXECUTORS:
            if name in cls.__dict__:
                patches.append(patch.object(cls, name, _counting(cls.__dict__[name])))
    return patches


@asynccontextmanager
async def count_queries() -> Iterator[QueryCounter]:
    """异步上下文：退出时把期间发出的 SQL 条数与语句文本记到 counter 上。"""
    counter = QueryCounter()
    patches = _driver_patches()
    for item in patches:
        item.__enter__()
    token = _active.set(counter)
    try:
        yield counter
    finally:
        _active.reset(token)
        for item in patches:
            item.__exit__(None, None, None)


async def count_queries_for(run: Callable[[], Awaitable[object]]) -> int:
    """运行一次 ``run()``，返回期间发出的 SQL 条数。"""
    async with count_queries() as counter:
        await run()
    return counter.count


async def assert_constant_query_count(
    *,
    seed: Callable[[int], Awaitable[None]],
    run: Callable[[], Awaitable[object]],
    sizes: tuple[int, ...] = (1, 20),
    label: str = "",
) -> dict[int, int]:
    """对每个 size 造数据后运行 run()，各 size 的 SQL 条数必须相等（分页不变性）。

    seed(size) 的写入不计入；返回 {size: 条数} 便于断言具体预算。
    """
    counts: dict[int, int] = {}
    for size in sizes:
        await seed(size)
        counts[size] = await count_queries_for(run)
    if len(set(counts.values())) != 1:
        raise AssertionError(
            f"{label}: SQL 条数随行数变化 {counts}——存在逐行查询（N+1），应改为集合化批量取数"
        )
    return counts
