"""请求内查询去重（缓存分层的 L0）：同一个请求里完全相同的读语句只执行一次。

列表接口普遍由多个服务各自取数。采购订单列表一次请求里，同一组订单的明细行被 8 个辅助函数各取一遍、
入库单取 6 遍、租户行 4 遍——不是逐行 N+1（不随行数增长），而是同一请求内的重复批量读。这里在驱动层按
「SQL 文本 + 参数」去重，调用方不用改，所有接口一起受益。

边界（任何一条不满足就不缓存，直接执行）：

- 只对 GET / HEAD / OPTIONS 请求生效，由 ``RequestQueryDedupMiddleware`` 建立请求上下文；
- 只缓存纯读语句。请求里出现任何写语句（INSERT / UPDATE / DELETE / DDL / 带写的 CTE）立即清空整个
  请求的缓存，所以「先写后读」读到的一定是最新数据；
- 带副作用的读（pg_notify、咨询锁、序列、set_config、行锁）不缓存——结果一样但效果不能省；
- 单条结果超过 ``MAX_ROWS`` 行不缓存，每个请求最多记 ``MAX_ENTRIES`` 条；
- 响应结束后上下文关闭，请求派生的后台任务不会再读到缓存；
- 缓存的是驱动层原始行的快照，每次命中返回新的行容器：调用方改返回值不会污染缓存。
"""

from __future__ import annotations

import contextvars
import hashlib
import re
from collections.abc import Mapping
from typing import Any, Callable, Sequence

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
MAX_ROWS = 2000
MAX_ENTRIES = 200
READ_PREFIXES = ("SELECT", "WITH")
WRITE_TOKENS = ("INSERT", "UPDATE", "DELETE", "MERGE", "TRUNCATE", "ALTER", "DROP", "CREATE", "GRANT", "CALL")
SIDE_EFFECT_TOKENS = (
    "pg_notify", "pg_advisory", "pg_try_advisory", "advisory", "nextval", "setval", "set_config",
    "pg_sleep", "pg_export_snapshot", "txid_current", "for update", "for no key update", "for share",
)
_write_word_patterns: dict[str, re.Pattern[str]] = {}

_bag: contextvars.ContextVar[dict[str, Any] | None] = contextvars.ContextVar("request_query_dedup", default=None)
_installed_for: list[type] = []


def begin() -> None:
    """请求开始：建立空的缓存袋。响应结束必须调 ``close()``。"""
    _bag.set({"open": True, "entries": {}, "hits": 0})


def close() -> None:
    """请求结束。缓存袋对象可能仍被本请求派生的后台任务引用，所以用标记关闭而不是只重置变量。"""
    bag = _bag.get()
    if bag is not None:
        bag["open"] = False
        bag["entries"].clear()
    _bag.set(None)


def invalidate() -> None:
    """请求内发生过写：清空缓存。"""
    bag = _bag.get()
    if bag is not None:
        bag["entries"].clear()


def hits() -> int:
    """本请求被去重掉的语句数（审计用）。"""
    bag = _bag.get()
    return int(bag["hits"]) if bag else 0


def is_read_statement(sql: str) -> bool:
    """纯读语句才缓存：SELECT / 只读 CTE；带写或带副作用的都不算。"""
    if not sql.lstrip()[:6].upper().startswith(READ_PREFIXES):
        return False
    lowered = " ".join(sql.lower().split())
    if lowered.startswith("with") and any(_write_word(token).search(lowered[4:]) for token in WRITE_TOKENS):
        return False  # 带写的 CTE
    return not any(token in lowered for token in SIDE_EFFECT_TOKENS)


def _write_word(token: str) -> re.Pattern[str]:
    pattern = _write_word_patterns.get(token)
    if pattern is None:
        pattern = _write_word_patterns[token] = re.compile(rf"\b{token.lower()}\b")
    return pattern


def _key(sql: str, values: Sequence[Any] | None) -> str:
    digest = hashlib.blake2b(digest_size=16)
    digest.update(sql.encode("utf8", errors="replace"))
    digest.update(b"\x00")
    digest.update(repr(tuple(values) if values else ()).encode("utf8", errors="replace"))
    return digest.hexdigest()


def _snapshot(rows: Sequence[Any]) -> list[Any]:
    """可变映射（sqlite 的行是 dict）复制一份；不可变行（asyncpg 的 Record）原样保留。"""
    return [dict(row) if isinstance(row, Mapping) else row for row in rows]


def _wrap_read(original: Callable, *, returns_rows: bool) -> Callable:
    """``returns_rows=True`` 对应 execute_query_dict（返回行列表），否则是 (条数, 行列表)。"""
    async def wrapped(self: Any, query: Any, values: Any = None, *args: Any, **kwargs: Any) -> Any:
        bag = _bag.get()
        if bag is None or not bag["open"]:
            return await original(self, query, values, *args, **kwargs)
        sql = query if isinstance(query, str) else str(query)
        if not sql.lstrip()[:6].upper().startswith(READ_PREFIXES):
            invalidate()  # UPDATE / DELETE / 其它语句都走 execute_query
            return await original(self, query, values, *args, **kwargs)
        if not is_read_statement(sql):
            return await original(self, query, values, *args, **kwargs)
        key = _key(sql, values)
        cached = bag["entries"].get(key)
        if cached is not None:
            bag["hits"] += 1
            rows = _snapshot(cached[1])
            return rows if returns_rows else (cached[0], rows)
        result = await original(self, query, values, *args, **kwargs)
        rows = result if returns_rows else result[1]
        if len(rows) <= MAX_ROWS and len(bag["entries"]) < MAX_ENTRIES:
            bag["entries"][key] = (len(rows) if returns_rows else result[0], _snapshot(rows))
        return result

    wrapped.__name__ = f"{original.__name__}_with_request_dedup"
    wrapped.__doc__ = original.__doc__
    wrapped.__wrapped__ = original  # type: ignore[attr-defined]
    return wrapped


def _wrap_write(original: Callable) -> Callable:
    async def wrapped(self: Any, *args: Any, **kwargs: Any) -> Any:
        invalidate()
        return await original(self, *args, **kwargs)

    wrapped.__name__ = f"{original.__name__}_with_request_dedup"
    wrapped.__doc__ = original.__doc__
    wrapped.__wrapped__ = original  # type: ignore[attr-defined]
    return wrapped


_HOOKED_READS = ("execute_query", "execute_query_dict")
_HOOKED_WRITES = ("execute_insert", "execute_many", "execute_script")


def install(client_class: type) -> None:
    """在驱动类上挂钩（幂等）。必须晚于计数类钩子（SQL 审计、画像）安装：被去重的调用不会再到达它们。

    事务包装类只重写了 ``execute_many``：也要对它调用一次，事务里的批量写才会让缓存失效。
    """
    if client_class in _installed_for:
        return
    for name in _HOOKED_READS:
        original = client_class.__dict__.get(name)
        if original is not None:
            setattr(client_class, name, _wrap_read(original, returns_rows=name == "execute_query_dict"))
    for name in _HOOKED_WRITES:
        original = client_class.__dict__.get(name)
        if original is not None:
            setattr(client_class, name, _wrap_write(original))
    _installed_for.append(client_class)


def uninstall(client_class: type) -> None:
    """还原 ``install`` 挂的钩子（测试隔离用）。"""
    for name in (*_HOOKED_READS, *_HOOKED_WRITES):
        current = client_class.__dict__.get(name)
        if current is not None and hasattr(current, "__wrapped__"):
            setattr(client_class, name, current.__wrapped__)
    if client_class in _installed_for:
        _installed_for.remove(client_class)


def install_asyncpg() -> None:
    """应用启动时调用：PostgreSQL 驱动及其事务包装类（其它后端不挂钩，行为不变）。"""
    from tortoise import Tortoise

    if not Tortoise._inited:
        raise RuntimeError("install_asyncpg 必须在 Tortoise 初始化之后调用")
    from tortoise.backends.asyncpg.client import AsyncpgDBClient, TransactionWrapper

    install(AsyncpgDBClient)
    install(TransactionWrapper)
