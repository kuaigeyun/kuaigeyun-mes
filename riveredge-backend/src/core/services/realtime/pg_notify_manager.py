"""python-socketio 的跨进程管理器：经 PG LISTEN/NOTIFY 把 emit 广播到所有 API 进程。

多 worker 时各进程只持有自己那份客户端连接；一次 emit 先投给本进程的客户端，再经 NOTIFY 送到
其它进程（它们按 host_id 忽略自己发出的消息）。单进程不需要它（进程内管理器即可）。

LISTEN 建立之前收不到通知。python-socketio 默认在第一个客户端连入时才初始化管理器，那几秒里
别的进程发来的事件会丢；多进程模式下由 lifespan 调用 ``ensure_realtime_listener_ready`` 提前建立并等它就绪。
"""

from __future__ import annotations

import asyncio
from typing import Any, AsyncIterator

from loguru import logger
from socketio.async_pubsub_manager import AsyncPubSubManager

from core.services.realtime.pg_notify import get_pg_notify_bus

CHANNEL = "riveredge_socketio"
READY_TIMEOUT_SECONDS = 15.0


class PgNotifyPubSubManager(AsyncPubSubManager):
    name = "pgnotify"

    def __init__(self, channel: str = CHANNEL, **kwargs: Any) -> None:
        super().__init__(channel=channel, **kwargs)
        self._bus = get_pg_notify_bus()
        self._ready = asyncio.Event()

    async def _publish(self, data: dict) -> None:
        await self._bus.publish(self.channel, self.json.dumps(data))

    async def _listen(self) -> AsyncIterator[str]:
        # 断线重连在 bus.listen 里完成：这个生成器不会自然结束
        async for payload in self._bus.listen(self.channel, on_ready=self._ready.set):
            yield payload

    async def wait_ready(self, timeout: float = READY_TIMEOUT_SECONDS) -> bool:
        """等本进程的 LISTEN 建立；超时返回 False（监听任务仍在后台重连）。"""
        try:
            await asyncio.wait_for(self._ready.wait(), timeout)
            return True
        except asyncio.TimeoutError:
            return False


async def ensure_realtime_listener_ready() -> bool:
    """多进程模式下在启动阶段初始化 socketio 管理器并等 LISTEN 就绪。

    python-socketio 只在第一个 Engine.IO 连接进来时初始化管理器（带一次性标记）；这里提前做同一件事，
    并沿用同一个标记，后续客户端连入不会重复初始化。
    """
    from core.services.realtime.socketio_server import get_socketio_server

    server = get_socketio_server()
    if server is None:
        return True
    manager = server.manager
    if manager is None:
        return True
    if not server.manager_initialized:
        server.manager_initialized = True
        manager.initialize()
    if isinstance(manager, PgNotifyPubSubManager) and not await manager.wait_ready():
        logger.warning("实时推送的 LISTEN 在 {} 秒内未就绪，后台继续重连", READY_TIMEOUT_SECONDS)
        return False
    return True
