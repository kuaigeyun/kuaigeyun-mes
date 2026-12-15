"""请求内查询去重（缓存分层 L0）：同一请求里完全相同的读语句只执行一次。

写语句、带副作用的读、上下文之外都不缓存——这些边界各有一条用例守着。
"""

import uuid

import pytest
from tortoise.backends.sqlite.client import SqliteClient
from tortoise.backends.sqlite.client import TransactionWrapper as SqliteTransactionWrapper
from tortoise.transactions import in_transaction

from core.middleware.request_query_dedup_middleware import RequestQueryDedupMiddleware
from core.models.cache_entry import CacheEntry
from infra.infrastructure.database import request_query_dedup as dedup

CLIENTS = (SqliteClient, SqliteTransactionWrapper)


@pytest.fixture
def executed(monkeypatch):
    """记下真正发到 sqlite 的读语句（装在去重钩子内侧）。"""
    calls: list[str] = []
    originals = {name: SqliteClient.__dict__[name] for name in ("execute_query", "execute_query_dict")}

    def spy(name):
        original = originals[name]

        async def wrapped(self, query, values=None):
            if query.lstrip()[:6].upper().startswith(("SELECT", "WITH")):
                calls.append(query)
            return await original(self, query, values)

        return wrapped

    monkeypatch.setattr(SqliteClient, "execute_query", spy("execute_query"))
    monkeypatch.setattr(SqliteClient, "execute_query_dict", spy("execute_query_dict"))
    for client in CLIENTS:
        dedup.install(client)
    yield calls
    for client in CLIENTS:
        dedup.uninstall(client)


async def _seed(*keys: str) -> None:
    for key in keys:
        await CacheEntry.create(uuid=str(uuid.uuid4()), namespace="perf", key=key, value=key.upper())


async def _read_twice() -> tuple:
    """两次完全相同的读：一次 count、一次 values。"""
    first = (await CacheEntry.filter(namespace="perf").count(), await CacheEntry.filter(namespace="perf").values("key", "value"))
    second = (await CacheEntry.filter(namespace="perf").count(), await CacheEntry.filter(namespace="perf").values("key", "value"))
    return first, second


# ---------------------------------------------------------------- 读
@pytest.mark.asyncio
async def test_identical_reads_execute_once(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a", "b")
    executed.clear()

    dedup.begin()
    try:
        first, second = await _read_twice()
        hits = dedup.hits()
    finally:
        dedup.close()
    assert first == second
    assert first[0] == 2 and first[1] == [{"key": "a", "value": "A"}, {"key": "b", "value": "B"}]
    assert len(executed) == 2, executed  # 四次调用，两条不同的语句
    assert hits == 2


@pytest.mark.asyncio
async def test_different_parameters_are_separate_entries(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a", "b")
    executed.clear()

    dedup.begin()
    try:
        assert await CacheEntry.filter(namespace="perf", key="a").count() == 1
        assert await CacheEntry.filter(namespace="perf", key="b").count() == 1
    finally:
        dedup.close()
    assert len(executed) == 2


@pytest.mark.asyncio
async def test_returned_rows_do_not_share_state(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a")

    dedup.begin()
    try:
        first = await CacheEntry.filter(namespace="perf").values("key", "value")
        first[0]["value"] = "改坏了"
        first.append({"key": "假的", "value": ""})
        second = await CacheEntry.filter(namespace="perf").values("key", "value")
    finally:
        dedup.close()
    assert second == [{"key": "a", "value": "A"}]


# ---------------------------------------------------------------- 写
@pytest.mark.asyncio
async def test_write_invalidates_the_cache(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a")

    dedup.begin()
    try:
        assert await CacheEntry.filter(namespace="perf").count() == 1
        await CacheEntry.filter(namespace="perf", key="a").update(value="B")  # UPDATE 走 execute_query
        assert await CacheEntry.filter(namespace="perf").count() == 1
        assert (await CacheEntry.filter(namespace="perf").values("value"))[0]["value"] == "B"
        await _seed("c")  # INSERT 走 execute_insert
        assert await CacheEntry.filter(namespace="perf").count() == 2
    finally:
        dedup.close()
    assert len(executed) == 4  # 每次写之后的读都重新执行


@pytest.mark.asyncio
async def test_bulk_write_inside_transaction_invalidates(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a")

    dedup.begin()
    try:
        assert await CacheEntry.filter(namespace="perf").count() == 1
        async with in_transaction():
            await CacheEntry.bulk_create(
                [CacheEntry(uuid=str(uuid.uuid4()), namespace="perf", key=k, value=k) for k in ("x", "y")]
            )
        assert await CacheEntry.filter(namespace="perf").count() == 3
    finally:
        dedup.close()
    assert len(executed) == 2


# ---------------------------------------------------------------- 不缓存的情况
@pytest.mark.asyncio
async def test_without_context_nothing_is_deduplicated(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a")
    executed.clear()
    await _read_twice()
    assert len(executed) == 4


@pytest.mark.asyncio
async def test_closed_context_is_passthrough(sqlite_models, executed):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a")
    executed.clear()
    dedup.begin()
    bag = dedup._bag.get()
    dedup.close()
    bag["open"] = False  # 请求派生的后台任务仍引用这个袋子：必须是关闭状态
    dedup._bag.set(bag)
    try:
        await _read_twice()
    finally:
        dedup._bag.set(None)
    assert len(executed) == 4


@pytest.mark.asyncio
async def test_oversized_results_are_not_cached(sqlite_models, executed, monkeypatch):
    await sqlite_models("core.models.cache_entry", use_tz=True)
    await _seed("a")
    monkeypatch.setattr(dedup, "MAX_ROWS", 0)
    executed.clear()

    dedup.begin()
    try:
        await _read_twice()
    finally:
        dedup.close()
    assert len(executed) == 4


@pytest.mark.parametrize(
    "sql, cacheable",
    [
        ('SELECT "updated_at","value" FROM "core_cache_entries"', True),
        ("WITH x AS (SELECT 1 AS n) SELECT * FROM x", True),
        ("WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d", False),
        ("UPDATE \"core_cache_entries\" SET \"value\"='1'", False),
        ("DELETE FROM \"core_cache_entries\"", False),
        ("SELECT pg_notify('chan', 'payload')", False),
        ("SELECT pg_try_advisory_lock(1, 2)", False),
        ("SELECT nextval('seq')", False),
        ("SELECT set_config('a.b', '1', false)", False),
        ('SELECT "id" FROM "t" WHERE "id"=1 FOR UPDATE', False),
    ],
)
def test_only_pure_reads_are_cacheable(sql, cacheable):
    assert dedup.is_read_statement(sql) is cacheable


# ---------------------------------------------------------------- 中间件
@pytest.mark.asyncio
async def test_middleware_opens_context_only_for_safe_methods():
    seen: dict[str, bool] = {}

    async def app(scope, receive, send):
        bag = dedup._bag.get()
        seen[scope["method"]] = bag is not None and bag["open"]
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    async def receive():
        return {"type": "http.request"}

    async def send(message):
        pass

    middleware = RequestQueryDedupMiddleware(app)
    for method in ("GET", "HEAD", "OPTIONS", "POST", "PUT", "DELETE"):
        await middleware({"type": "http", "method": method, "path": "/api/v1/x"}, receive, send)
    assert seen == {"GET": True, "HEAD": True, "OPTIONS": True, "POST": False, "PUT": False, "DELETE": False}
    assert dedup._bag.get() is None  # 请求结束后上下文关闭


@pytest.mark.asyncio
async def test_middleware_closes_context_when_app_raises():
    async def app(scope, receive, send):
        raise RuntimeError("boom")

    async def receive():
        return {"type": "http.request"}

    async def send(message):
        pass

    with pytest.raises(RuntimeError):
        await RequestQueryDedupMiddleware(app)({"type": "http", "method": "GET", "path": "/x"}, receive, send)
    assert dedup._bag.get() is None


# ---------------------------------------------------------------- 安装
def test_install_is_idempotent_and_reversible():
    from tortoise.backends.asyncpg.client import AsyncpgDBClient

    before = AsyncpgDBClient.__dict__["execute_query"]
    try:
        dedup.install(AsyncpgDBClient)
        once = AsyncpgDBClient.__dict__["execute_query"]
        dedup.install(AsyncpgDBClient)
        assert AsyncpgDBClient.__dict__["execute_query"] is once
    finally:
        dedup.uninstall(AsyncpgDBClient)
    assert AsyncpgDBClient.__dict__["execute_query"] is before
    assert AsyncpgDBClient not in dedup._installed_for
