"""PostgreSQL LISTEN/NOTIFY 通道：API 多进程之间的广播（实时推送、应用启停）。

发送走连接池里的任意连接；监听每个通道占一条专用连接，断线后自动重连。
NOTIFY 的载荷上限 8000 字节，超出的消息落到 core_cache_entries，通知里只带键。
"""

from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator, Callable
from uuid import uuid4

from loguru import logger
from tortoise import Tortoise

from infra.infrastructure.cache.cache import cache

NOTIFY_PAYLOAD_LIMIT = 8000
# 按字节计留出余量，避免贴着上限被 PostgreSQL 拒绝
_NOTIFY_SAFE_LIMIT = NOTIFY_PAYLOAD_LIMIT - 512
_OVERFLOW_PREFIX = "riveredge:realtime:overflow:"
_OVERFLOW_TTL_SECONDS = 60
RECONNECT_DELAY_SECONDS = 2
_LISTEN_APPLICATION_NAME = "riveredge_api_listen"
_MARKER_PREFIX = '{"riveredge_overflow":'


class PgNotifyBus:
    """按通道收发文本消息。"""

    async def publish(self, channel: str, payload: str) -> None:
        message = payload
        if len(payload.encode("utf-8")) > _NOTIFY_SAFE_LIMIT:
            key = f"{_OVERFLOW_PREFIX}{uuid4().hex}"
            await cache.set(key, payload, expire=_OVERFLOW_TTL_SECONDS)
            message = json.dumps({"riveredge_overflow": key})
        connection = Tortoise.get_connection("default")
        await connection.execute_query("SELECT pg_notify($1, $2)", [channel, message])

    async def listen(self, channel: str, on_ready: Callable[[], None] | None = None) -> AsyncIterator[str]:
        """持续产出通道上的消息；断线自动重连，调用方停止迭代时关闭连接。

        LISTEN 建立之前发出的通知收不到：``on_ready`` 在每次建好监听后调用，调用方据此判断何时可用。
        """
        import asyncpg

        from core.tasks.taskiq_app import get_taskiq_postgres_dsn

        while True:
            connection = None
            queue: asyncio.Queue[str] = asyncio.Queue()
            try:
                connection = await asyncpg.connect(
                    get_taskiq_postgres_dsn(),
                    server_settings={"application_name": _LISTEN_APPLICATION_NAME},
                )
                await connection.add_listener(
                    channel, lambda _conn, _pid, _name, payload: queue.put_nowait(payload)
                )
                logger.info("LISTEN 已建立: channel={}", channel)
                if on_ready is not None:
                    on_ready()
                while True:
                    yield await self._resolve(await queue.get())
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning(
                    "LISTEN 断开，{} 秒后重连（channel={}）: {}", RECONNECT_DELAY_SECONDS, channel, exc
                )
                await asyncio.sleep(RECONNECT_DELAY_SECONDS)
            finally:
                if connection is not None:
                    try:
                        await connection.close()
                    except Exception as exc:
                        logger.debug("关闭 LISTEN 连接失败（channel={}）: {}", channel, exc)

    @staticmethod
    async def _resolve(payload: str) -> str:
        """把「过大消息」的通知换回真正的消息；落库的消息已失效时返回空串，由调用方丢弃。"""
        if not payload.startswith(_MARKER_PREFIX):
            return payload
        try:
            key = json.loads(payload)["riveredge_overflow"]
        except (ValueError, KeyError):
            return payload
        stored = await cache.get(key)
        if stored is None:
            logger.warning("过大消息已失效，丢弃: {}", key)
            return ""
        await cache.delete(key)
        return stored


_bus: PgNotifyBus | None = None


def get_pg_notify_bus() -> PgNotifyBus:
    global _bus
    if _bus is None:
        _bus = PgNotifyBus()
    return _bus
