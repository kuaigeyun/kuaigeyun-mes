"""驱动层 SQL 计数钩子（画像与等价性校验共用）。

包 ``tortoise.backends.asyncpg.client.AsyncpgDBClient`` 的四个执行入口，记录耗时与
归一化 SQL；只在画像脚本进程内安装，不进入应用运行态。

用法::

    recorder = SqlRecorder()
    recorder.install()          # 进程启动前调用一次
    recorder.start()
    ...
    recorder.stop()
    print(len(recorder.records))
"""

from __future__ import annotations

import re
import time
import traceback
from collections import Counter
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parents[2]
SRC_ROOT = BACKEND_ROOT / "src"

_EXECUTORS = ("execute_query", "execute_query_dict", "execute_insert", "execute_many")
_TABLE_RE = re.compile(r'(?:FROM|JOIN|UPDATE|INTO)\s+"([a-z0-9_]+)"')


def normalize_sql(sql: str) -> str:
    """压空白、参数占位、长 IN 列表，便于按形态去重计数。"""
    s = re.sub(r"\s+", " ", sql.strip())
    s = re.sub(r"\$\d+", "$n", s)
    s = re.sub(r"IN \([^)]{60,}\)", "IN (...)", s)
    return s[:260]


def tables_of(sql: str) -> list[str]:
    return _TABLE_RE.findall(sql)


class SqlRecorder:
    """按请求累积驱动层 SQL（耗时、归一化文本、可选调用栈）。"""

    def __init__(self) -> None:
        self.enabled = False
        self.records: list[list[Any]] = []
        self.stacks: list[list[Any]] = []
        self.stack_tables: tuple[str, ...] = ()
        self._stack_seen: dict[str, int] = {}
        self._installed = False

    # ------------------------------------------------------------ 安装
    def install(self) -> None:
        if self._installed:
            return
        from tortoise.backends.asyncpg.client import AsyncpgDBClient

        for name in _EXECUTORS:
            setattr(AsyncpgDBClient, name, self._wrap(name, getattr(AsyncpgDBClient, name)))
        self._installed = True

    def _wrap(self, name: str, orig: Any) -> Any:
        async def wrapped(client: Any, query: Any, values: Any = None, *args: Any, **kwargs: Any) -> Any:
            started = time.perf_counter()
            try:
                return await orig(client, query, values, *args, **kwargs)
            finally:
                if self.enabled:
                    elapsed_ms = (time.perf_counter() - started) * 1000
                    sql = normalize_sql(str(query))
                    self.records.append([round(elapsed_ms, 2), sql])
                    if self.stack_tables and any(table in sql for table in self.stack_tables):
                        self._capture_stack(sql)

        wrapped.__name__ = f"perf_wrapped_{name}"
        return wrapped

    def _capture_stack(self, sql: str) -> None:
        """每种 SQL 形态最多留 2 份调用栈，只保留 src/ 下的帧。"""
        shape_key = sql[:90]
        seen = self._stack_seen.get(shape_key, 0)
        if seen >= 2:
            return
        self._stack_seen[shape_key] = seen + 1
        frames = [
            frame
            for frame in traceback.extract_stack()[-80:]
            if SRC_ROOT in Path(frame.filename).parents
        ]
        self.stacks.append(
            [
                shape_key,
                [
                    f"{Path(frame.filename).relative_to(SRC_ROOT).as_posix()}:{frame.lineno} {frame.name}"
                    for frame in frames[-10:]
                ],
            ]
        )

    # ------------------------------------------------------------ 采集
    def start(self, stack_tables: tuple[str, ...] = ()) -> None:
        self.records.clear()
        self.stacks.clear()
        self._stack_seen.clear()
        self.stack_tables = stack_tables
        self.enabled = True

    def stop(self) -> None:
        self.enabled = False

    # ------------------------------------------------------------ 汇总
    @property
    def count(self) -> int:
        return len(self.records)

    @property
    def db_ms(self) -> float:
        return round(sum(record[0] for record in self.records), 1)

    def tables(self) -> Counter:
        return Counter(table for record in self.records for table in tables_of(record[1]))

    def shapes(self) -> Counter:
        return Counter(record[1] for record in self.records)
