"""单实例守卫在 PostgreSQL 上的真实行为（需要数据库，默认跳过）。

运行方式（用 .env 里的数据库连接；只加咨询锁、读 pg_locks，不写任何业务数据）::

    RIVEREDGE_PG_INTEGRATION=1 PYTHONPATH=src .venv/Scripts/python.exe -m pytest \\
        tests/perf/test_single_instance_postgres.py -p no:cacheprovider

两个守卫对象各持一条专用连接，相当于两个 API 进程。
"""

import asyncio
import os

import pytest
import pytest_asyncio
from tortoise import Tortoise

from core.utils.single_instance import SingleInstanceGuard

pytestmark = pytest.mark.skipif(
    not os.getenv("RIVEREDGE_PG_INTEGRATION"),
    reason="需要 PostgreSQL：设置 RIVEREDGE_PG_INTEGRATION=1 后运行",
)


@pytest_asyncio.fixture
async def db():
    from infra.infrastructure.database.database import TORTOISE_ORM

    from query_budget import reset_executor_cache

    reset_executor_cache()  # 同一进程里先跑过 sqlite 测试时，清掉按连接名缓存的 sqlite 执行器

    connection = TORTOISE_ORM["connections"]["default"]
    credentials = {**connection["credentials"], "min_size": 1, "max_size": 3}
    credentials["server_settings"] = {**credentials.get("server_settings", {}), "application_name": "riveredge_test_guard"}
    await Tortoise.init(
        config={
            "connections": {"default": {**connection, "credentials": credentials}},
            "apps": {"models": {"models": ["core.models.cache_entry"], "default_connection": "default"}},
            "use_tz": True,
        }
    )
    assert SingleInstanceGuard.supported()
    guards: list[SingleInstanceGuard] = []

    def spawn() -> SingleInstanceGuard:
        guard = SingleInstanceGuard()
        guards.append(guard)
        return guard

    yield spawn
    for guard in guards:
        await guard.stop()
    await Tortoise.close_connections()


@pytest.mark.asyncio
async def test_live_instances_are_counted_through_the_shared_lock(db):
    a, b = db(), db()
    await a.start()
    before = await a.other_live_instances()
    await b.start()
    assert await a.other_live_instances() == before + 1
    assert await b.other_live_instances() == before + 1
    await b.stop()
    assert await a.other_live_instances() == before


@pytest.mark.asyncio
async def test_loop_runs_in_one_instance_at_a_time(db):
    a, b = db(), db()
    await a.start()
    await b.start()
    entered, gate = asyncio.Event(), asyncio.Event()

    async def work_a():
        entered.set()
        await gate.wait()
        return "a"

    async def work_b():
        return "b"

    task_a = asyncio.create_task(a.run_exclusive("purge", work_a))
    await entered.wait()
    assert await b.run_exclusive("purge", work_b) == (False, None)  # A 持锁期间 B 不执行
    assert await b.run_exclusive("approval-timeout", work_b) == (True, "b")  # 不同循环互不影响
    gate.set()
    assert await task_a == (True, "a")
    assert await b.run_exclusive("purge", work_b) == (True, "b")  # A 释放后 B 可以执行


@pytest.mark.asyncio
async def test_failing_work_still_releases_the_lock(db):
    a = db()
    await a.start()

    async def boom():
        raise RuntimeError("boom")

    async def ok():
        return "ok"

    with pytest.raises(RuntimeError):
        await a.run_exclusive("purge", boom)
    assert await a.run_exclusive("purge", ok) == (True, "ok")


@pytest.mark.asyncio
async def test_locks_die_with_the_connection(db):
    """进程被强杀 = 连接断开：存活锁与循环锁都随之释放，不会卡住后面的进程。"""
    a, b = db(), db()
    await a.start()
    await b.start()
    before = await b.other_live_instances()
    assert before >= 1  # A 还活着
    entered, gate = asyncio.Event(), asyncio.Event()

    async def work_a():
        entered.set()
        await gate.wait()

    task_a = asyncio.create_task(a.run_exclusive("purge", work_a))
    await entered.wait()
    assert await b.run_exclusive("purge", work_a) == (False, None)

    await a._conn.close()  # 模拟进程死亡：连接一断，PG 立刻释放它持有的锁
    assert await b.other_live_instances() == before - 1

    async def ok():
        return "ok"

    assert await b.run_exclusive("purge", ok) == (True, "ok")  # 不需要等任何超时

    gate.set()  # A 那边的循环还在跑；跑完到死连接上解锁会报错，但锁早就没了
    with pytest.raises(Exception):
        await task_a
    assert await b.other_live_instances() == before - 1

    async def ok():
        return "ok"



@pytest.mark.asyncio
async def test_guard_recovers_after_its_connection_is_replaced(db):
    a = db()
    await a.start()
    await a._conn.close()
    await a._session()  # 发现连接已断：重新拿连接并补上存活锁
    assert not a._conn.is_closed()
    assert await a.other_live_instances() >= 0
