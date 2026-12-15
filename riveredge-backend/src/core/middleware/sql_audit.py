"""运行态 SQL 审计：按请求计数 + 慢 SQL 日志（规范 L7 可观测）。

两个独立开关，都关闭时不挂任何钩子、零开销：

- ``RIVEREDGE_SQL_AUDIT=1``：每个 /api/ 响应带 ``X-SQL-Count``，超过 ``RIVEREDGE_SQL_BUDGET_WARN``
  （默认 60，即硬上限）时打 WARNING。开发/联调用来看某个接口到底发了多少条 SQL。
- ``RIVEREDGE_SLOW_SQL_LOG=1``：单条 SQL 超过 ``RIVEREDGE_SLOW_SQL_MS``（默认 200）时记录 SQL
  与调用位置。每条 SQL 只多一次计时，生产可开。

挂钩方式与 ``scripts/perf/req_profile.py`` 的画像探针一致：包 AsyncpgDBClient 的四个执行入口。
计数器放在 ContextVar 里——uvicorn 每个请求一个独立任务上下文，请求之间互不串数。
"""

from __future__ import annotations

import os
import re
import time
import traceback
from contextvars import ContextVar
from pathlib import Path
from typing import Any, Awaitable, Callable

from loguru import logger

_SRC_ROOT = Path(__file__).resolve().parents[2]
_EXECUTORS = ("execute_query", "execute_query_dict", "execute_insert", "execute_many")


def _flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


def _number_env(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return default
    return value if value > 0 else default


AUDIT_ENABLED = _flag("RIVEREDGE_SQL_AUDIT")
SLOW_SQL_ENABLED = _flag("RIVEREDGE_SLOW_SQL_LOG")
SLOW_SQL_MS = _number_env("RIVEREDGE_SLOW_SQL_MS", 200.0)
BUDGET_WARN = int(_number_env("RIVEREDGE_SQL_BUDGET_WARN", 60.0))


class _RequestSqlStats:
    __slots__ = ("count", "slow")

    def __init__(self) -> None:
        self.count = 0
        self.slow = 0


_current_stats: ContextVar[_RequestSqlStats | None] = ContextVar("sql_audit_request_stats", default=None)

_placeholder_re = re.compile(r"\$\d+")
_ws_re = re.compile(r"\s+")


def _normalize_sql(sql: str) -> str:
    return _ws_re.sub(" ", _placeholder_re.sub("$n", sql.strip()))[:400]


def _source_frames(limit: int = 4) -> list[str]:
    """只留 src/ 下的调用帧，直接定位到是哪行在发 SQL。"""
    frames = [
        frame
        for frame in traceback.extract_stack()[-80:]
        if _SRC_ROOT in Path(frame.filename).parents and "/middleware/sql_audit" not in frame.filename.replace("\\", "/")
    ]
    return [
        f"{Path(frame.filename).relative_to(_SRC_ROOT).as_posix()}:{frame.lineno} {frame.name}"
        for frame in frames[-limit:]
    ]


def _install_hooks() -> None:
    from tortoise.backends.asyncpg.client import AsyncpgDBClient

    for name in _EXECUTORS:
        setattr(AsyncpgDBClient, name, _wrap(getattr(AsyncpgDBClient, name), name))


def _wrap(orig: Any, name: str) -> Any:
    async def wrapped(self: Any, query: Any, values: Any = None, *args: Any, **kwargs: Any) -> Any:
        started = time.perf_counter()
        try:
            return await orig(self, query, values, *args, **kwargs)
        finally:
            stats = _current_stats.get()
            if stats is not None:
                stats.count += 1
            if SLOW_SQL_ENABLED:
                elapsed_ms = (time.perf_counter() - started) * 1000
                if elapsed_ms >= SLOW_SQL_MS:
                    if stats is not None:
                        stats.slow += 1
                    logger.warning(
                        "慢SQL {:.0f}ms {} sql={} | {}",
                        elapsed_ms,
                        name,
                        _normalize_sql(str(query)),
                        " <- ".join(_source_frames()),
                    )

    wrapped.__name__ = f"sql_audit_wrapped_{name}"
    return wrapped


if AUDIT_ENABLED or SLOW_SQL_ENABLED:
    _install_hooks()


class SqlAuditMiddleware:
    """纯 ASGI：为 /api/ 请求建立 SQL 计数上下文，并在响应头回写 ``X-SQL-Count``。"""

    def __init__(self, app: Callable[..., Awaitable[Any]]) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Callable, send: Callable) -> None:
        if not AUDIT_ENABLED or scope["type"] != "http" or not (scope.get("path") or "").startswith("/api/"):
            await self.app(scope, receive, send)
            return

        stats = _RequestSqlStats()
        token = _current_stats.set(stats)
        try:
            async def send_wrapper(message: dict[str, Any]) -> None:
                if message["type"] == "http.response.start":
                    # 条数是真正发到数据库的；请求内被去重掉的读语句另记在括号里
                    from infra.infrastructure.database import request_query_dedup

                    deduped = request_query_dedup.hits()
                    headers = message.setdefault("headers", [])
                    value = str(stats.count) if not deduped else f"{stats.count} (dedup {deduped})"
                    headers.append((b"x-sql-count", value.encode("ascii")))
                await send(message)

            await self.app(scope, receive, send_wrapper)
        finally:
            _current_stats.reset(token)
            if stats.count > BUDGET_WARN:
                logger.warning(
                    "SQL 超预算: {} {} 发出 {} 条（预算 {}）{}",
                    scope.get("method"),
                    scope.get("path"),
                    stats.count,
                    BUDGET_WARN,
                    f"，其中慢 SQL {stats.slow} 条" if stats.slow else "",
                )
