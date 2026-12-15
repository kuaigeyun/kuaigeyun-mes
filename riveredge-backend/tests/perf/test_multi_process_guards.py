"""多进程运行形态下的保障（规范 L0）。

- API 幂等键落缓存表：同一请求落到不同进程（这里用两个中间件实例模拟）也只执行一次；
- cache.add / update / delete_owned / keys：跨进程互斥与幂等键依赖的「不存在才写入」；
- 单实例守卫在非 PostgreSQL 上按单进程处理（咨询锁行为见 test_single_instance_postgres.py）。
"""

import asyncio
from typing import Callable

import httpx
import pytest
import pytest_asyncio
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route
from tortoise import Tortoise

from core.middleware.api_idempotency_middleware import ApiIdempotencyMiddleware
from core.utils import single_instance
from infra.infrastructure.cache.cache import cache

from query_budget import count_queries, init_sqlite_models

PATH = "/api/orders/1/submit"


@pytest_asyncio.fixture
async def db():
    # USE_TZ=True：与线上一致，缓存条目的过期时间是 aware datetime
    await init_sqlite_models("core.models.cache_entry", use_tz=True)
    await cache.connect()
    yield
    await cache.disconnect()
    await Tortoise.close_connections()


# ---------------------------------------------------------------- cache.add
@pytest.mark.asyncio
async def test_add_writes_only_when_key_absent(db):
    assert await cache.add("riveredge:runtime:lock:purge", "a", expire=60) is True
    assert await cache.add("riveredge:runtime:lock:purge", "b", expire=60) is False
    assert await cache.get("riveredge:runtime:lock:purge") == "a"  # 先到的值不被覆盖


@pytest.mark.asyncio
async def test_add_treats_expired_key_as_absent(db):
    await cache.set("riveredge:runtime:lock:purge", "old", expire=-1)
    assert await cache.add("riveredge:runtime:lock:purge", "new", expire=60) is True
    assert await cache.get("riveredge:runtime:lock:purge") == "new"


@pytest.mark.asyncio
async def test_add_costs_one_statement(db):
    async with count_queries() as counter:
        await cache.add("riveredge:runtime:lock:purge", "a", expire=60)
    assert counter.count == 1


@pytest.mark.asyncio
async def test_delete_owned_only_removes_own_value(db):
    await cache.add("riveredge:runtime:lock:purge", "holder-b", expire=60)
    assert await cache.delete_owned("riveredge:runtime:lock:purge", "holder-a") == 0  # 键已转手，不误删
    assert await cache.get("riveredge:runtime:lock:purge") == "holder-b"
    assert await cache.delete_owned("riveredge:runtime:lock:purge", "holder-b") == 1
    assert await cache.get("riveredge:runtime:lock:purge") is None


@pytest.mark.asyncio
async def test_keys_lists_unexpired_keys_under_prefix(db):
    await cache.set("riveredge:runtime:instance:a", "1", expire=60)
    await cache.set("riveredge:runtime:instance:b", "2")  # 永不过期
    await cache.set("riveredge:runtime:instance:c", "3", expire=-1)  # 已过期
    await cache.set("riveredge:runtime:lock:x", "4", expire=60)  # 别的前缀
    assert sorted(await cache.keys("riveredge:runtime:instance:")) == [
        "riveredge:runtime:instance:a",
        "riveredge:runtime:instance:b",
    ]


# ---------------------------------------------------------------- 单实例守卫
@pytest.mark.asyncio
async def test_guard_is_a_no_op_on_non_postgresql(db):
    """sqlite 上没有咨询锁：按单进程处理，循环直接执行、不认为有其它存活实例。"""
    await single_instance.guard.start()
    async def work():
        return "done"

    assert await single_instance.run_exclusive("purge", work) == (True, "done")
    assert await single_instance.other_live_instances() == 0
    await single_instance.guard.stop()


# ---------------------------------------------------------------- API 幂等键
def _build_app(handler: Callable):
    async def endpoint(request: Request) -> JSONResponse:
        return await handler(request)

    guarded = ApiIdempotencyMiddleware(Starlette(routes=[Route(PATH, endpoint, methods=["POST"])]))

    async def identify(scope, receive, send):  # 相当于鉴权之后写入请求身份，再进幂等中间件
        scope["state"] = {"user_id": 7, "tenant_id": 3}
        await guarded(scope, receive, send)

    return identify


def _client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_explicit_key_replays_across_processes(db):
    calls = []

    async def handler(request: Request) -> JSONResponse:
        calls.append(request.headers.get("Idempotency-Key"))
        return JSONResponse({"code": f"C-{len(calls)}"})

    headers = {"Idempotency-Key": "order-1-submit"}
    # 两个中间件实例 = 两个进程：第二次请求落到另一个进程
    async with _client(_build_app(handler)) as process_a:
        async with count_queries() as counter:
            first = await process_a.post(PATH, headers=headers)
        async with _client(_build_app(handler)) as process_b:
            replay = await process_b.post(PATH, headers=headers)
    assert first.status_code == 200 and first.json() == {"code": "C-1"}
    assert replay.status_code == 200 and replay.json() == {"code": "C-1"}
    assert replay.headers["X-Idempotency-Replay"] == "1"
    assert calls == ["order-1-submit"]  # 只执行一次
    assert counter.count == 2  # 业务 0 条 + 抢键 1 条 + 回写 1 条


@pytest.mark.asyncio
async def test_inflight_request_conflicts_in_another_process(db):
    release = asyncio.Event()

    async def handler(request: Request) -> JSONResponse:
        await release.wait()
        return JSONResponse({"ok": True})

    headers = {"Idempotency-Key": "order-1-submit"}
    async with _client(_build_app(handler)) as process_a, _client(_build_app(handler)) as process_b:
        first = asyncio.create_task(process_a.post(PATH, headers=headers))
        await asyncio.sleep(0.2)  # 等第一个请求抢到键
        second = await process_b.post(PATH, headers=headers)
        assert second.status_code == 409
        assert "正在处理" in second.text
        release.set()
        assert (await first).status_code == 200


@pytest.mark.asyncio
async def test_soft_guard_rejects_resubmit_on_critical_path(db):
    calls = []

    async def handler(request: Request) -> JSONResponse:
        calls.append(1)
        return JSONResponse({"ok": True})

    async with _client(_build_app(handler)) as process_a, _client(_build_app(handler)) as process_b:
        assert (await process_a.post(PATH)).status_code == 200
        second = await process_b.post(PATH)  # 无幂等键，另一个进程的连点
        assert second.status_code == 409
        assert "重复提交" in second.text
    assert calls == [1]


@pytest.mark.asyncio
async def test_failed_request_releases_its_key(db):
    calls = []

    async def handler(request: Request) -> JSONResponse:
        calls.append(1)
        return JSONResponse({"ok": False}, status_code=409)

    headers = {"Idempotency-Key": "order-1-submit"}
    async with _client(_build_app(handler)) as process_a, _client(_build_app(handler)) as process_b:
        assert (await process_a.post(PATH, headers=headers)).status_code == 409
        retry = await process_b.post(PATH, headers=headers)  # 失败后重试应真正执行
        assert retry.status_code == 409 and "X-Idempotency-Replay" not in retry.headers
    assert calls == [1, 1]


@pytest.mark.asyncio
async def test_reads_do_not_touch_the_cache(db):
    async def handler(request: Request) -> JSONResponse:
        return JSONResponse({"ok": True})

    app = _build_app(handler)
    async with _client(app) as client, count_queries() as counter:
        await client.request("GET", "/api/orders")
    assert counter.count == 0


@pytest.mark.asyncio
async def test_count_queries_sees_statements_inside_transactions(db):
    """计数助手必须看得见事务里的语句：Cache.set 的 update_or_create 就是在事务里执行的。"""
    async with count_queries() as counter:
        await cache.set("riveredge:runtime:lock:x", "v", expire=60)
    assert counter.count == 3  # 开事务 + 查键 + 插入
