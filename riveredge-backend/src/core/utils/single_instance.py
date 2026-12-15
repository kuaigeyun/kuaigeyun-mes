"""跨进程单实例守卫（规范 L0）。

API 可以多进程运行（BACKEND_UVICORN_WORKERS > 1），而定时循环、启动对账只需要执行一次：

- ``run_exclusive``：定时循环每拍先抢排他咨询锁，抢到的进程才执行，执行完释放；
- ``other_live_instances``：其它存活 API 进程数。启动对账（把「计算中」的需求计算单回正为失败）
  只在没有其它存活实例时执行——否则新起的进程会把别的进程正在运算的单据误判为中断。

实现：每个进程持有一条专用数据库连接，在它上面加一把会话级共享咨询锁表示「本进程存活」。
连接断开（进程被杀、断电）锁立刻释放，不依赖心跳续期，也不受本进程事件循环卡顿影响。
没有 Redis，也不占缓存表。只在 PostgreSQL 上生效；其它后端（本地测试用的 sqlite）视为单进程，
``run_exclusive`` 直接执行。
"""

from __future__ import annotations

import zlib
from typing import Any, Awaitable, Callable

from loguru import logger
from tortoise import Tortoise

# 咨询锁键空间：两段整数键（classid, objid）。与业务里单段 bigint 的咨询锁（如库存过账）互不相干。
_LOCK_CLASS = 0x52454745  # "REGE"
_INSTANCE_OBJID = zlib.crc32(b"api-instance") & 0x7FFFFFFF


def _loop_objid(name: str) -> int:
    return zlib.crc32(f"api-loop:{name}".encode("utf-8")) & 0x7FFFFFFF


class SingleInstanceGuard:
    """进程级单例：``start()`` 在 lifespan 里调用，``stop()`` 在进程退出前调用。"""

    def __init__(self) -> None:
        self._pool: Any = None
        self._conn: Any = None  # 持有会话锁的专用 asyncpg 连接

    @staticmethod
    def supported() -> bool:
        return Tortoise._inited and Tortoise.get_connection("default").capabilities.dialect == "postgres"

    async def start(self) -> None:
        if not self.supported():
            logger.info("单实例守卫：非 PostgreSQL，按单进程处理")
            return
        client = Tortoise.get_connection("default")
        pool = getattr(client, "_pool", None)
        if pool is None:
            await client.create_connection(with_db=True)
            pool = client._pool
        self._pool = pool
        self._conn = await pool.acquire()
        await self._conn.fetchval("SELECT pg_advisory_lock_shared($1, $2)", _LOCK_CLASS, _INSTANCE_OBJID)
        logger.info("单实例守卫已启用：进程存活锁已持有（backend pid={}）", self._conn.get_server_pid())

    async def stop(self) -> None:
        if self._conn is None:
            return
        conn, pool = self._conn, self._pool
        self._conn = None
        self._pool = None
        try:
            await conn.execute("SELECT pg_advisory_unlock_shared($1, $2)", _LOCK_CLASS, _INSTANCE_OBJID)
            await pool.release(conn)
        except Exception as exc:
            logger.warning("释放进程存活锁失败（连接已断开时锁会自动释放）: {}", exc)

    def _session_alive(self) -> bool:
        try:
            return not self._conn.is_closed()
        except Exception:
            # asyncpg：连接失效并被连接池回收后，代理拒绝任何调用
            return False

    async def _session(self) -> Any:
        """持有存活锁的连接；连接断了就重新拿一条并补上存活锁。"""
        if self._conn is None:
            await self.start()
        elif not self._session_alive():
            logger.warning("单实例守卫的专用连接已断开，重新获取")
            await self.stop()
            await self.start()
        return self._conn

    async def other_live_instances(self) -> int:
        """其它存活 API 进程数：持有同一把共享锁、但不是本进程那条连接的会话数。"""
        session = await self._session()
        if session is None:
            return 0
        _, rows = await Tortoise.get_connection("default").execute_query(
            """
            SELECT COUNT(*) AS n FROM pg_locks
            WHERE locktype = 'advisory' AND classid = $1 AND objid = $2 AND objsubid = 2
              AND mode = 'ShareLock' AND granted AND pid <> $3
            """,
            [_LOCK_CLASS, _INSTANCE_OBJID, session.get_server_pid()],
        )
        return int(rows[0]["n"])

    async def run_exclusive(self, name: str, work: Callable[[], Awaitable[Any]]) -> tuple[bool, Any]:
        """抢到 ``name`` 排他锁的进程执行 ``work()``，结束后释放；返回 (是否由本进程执行, 结果)。"""
        session = await self._session()
        objid = _loop_objid(name)
        if session is None:
            return True, await work()
        if not await session.fetchval("SELECT pg_try_advisory_lock($1, $2)", _LOCK_CLASS, objid):
            return False, None
        try:
            return True, await work()
        finally:
            await session.execute("SELECT pg_advisory_unlock($1, $2)", _LOCK_CLASS, objid)


guard = SingleInstanceGuard()


async def other_live_instances() -> int:
    return await guard.other_live_instances()


async def run_exclusive(name: str, work: Callable[[], Awaitable[Any]]) -> tuple[bool, Any]:
    return await guard.run_exclusive(name, work)
