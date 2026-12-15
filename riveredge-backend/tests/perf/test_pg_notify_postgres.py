"""多进程实时推送与运行时事件在 PostgreSQL 上的真实行为（需要数据库与本机回环端口，默认跳过）。

运行方式::

    RIVEREDGE_PG_INTEGRATION=1 PYTHONPATH=src .venv/Scripts/python.exe -m pytest \\
        tests/perf/test_pg_notify_postgres.py -p no:cacheprovider

在同一进程里起两个「API 进程」（各自一个 socketio 服务、一条 LISTEN 连接），两个客户端分别连不同的
服务：任一服务 emit，两个客户端都要收到——验证的是跨进程广播，而不是进程内投递。
"""

import asyncio
import json
import os
import socket

import pytest
import pytest_asyncio
import socketio
import uvicorn
from tortoise import Tortoise

from core.services import runtime_events
from core.services.realtime.pg_notify import get_pg_notify_bus
from core.services.realtime.pg_notify_manager import PgNotifyPubSubManager

pytestmark = pytest.mark.skipif(
    not os.getenv("RIVEREDGE_PG_INTEGRATION"),
    reason="需要 PostgreSQL：设置 RIVEREDGE_PG_INTEGRATION=1 后运行",
)

ROOM = "tenant:1:andon"
TEST_CHANNEL = "riveredge_test_notify"


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@pytest_asyncio.fixture
async def db():
    from infra.infrastructure.cache.cache import cache
    from infra.infrastructure.database.database import TORTOISE_ORM

    from query_budget import reset_executor_cache

    reset_executor_cache()  # 同一进程里先跑过 sqlite 测试时，清掉按连接名缓存的 sqlite 执行器

    connection = TORTOISE_ORM["connections"]["default"]
    credentials = {**connection["credentials"], "min_size": 1, "max_size": 3}
    credentials["server_settings"] = {
        **credentials.get("server_settings", {}),
        "application_name": "riveredge_test_pg_notify",
    }
    await Tortoise.init(
        config={
            "connections": {"default": {**connection, "credentials": credentials}},
            "apps": {"models": {"models": ["core.models.cache_entry"], "default_connection": "default"}},
            "use_tz": True,
        }
    )
    await cache.connect()
    yield
    await cache.disconnect()
    await Tortoise.close_connections()


async def _read_until(queue: asyncio.Queue, timeout: float = 10.0) -> str:
    return await asyncio.wait_for(queue.get(), timeout)


def _drain(queue: asyncio.Queue) -> None:
    while not queue.empty():
        queue.get_nowait()


async def _start_reader(channel: str) -> tuple[asyncio.Queue, asyncio.Task]:
    queue: asyncio.Queue = asyncio.Queue()

    async def reader() -> None:
        async for payload in get_pg_notify_bus().listen(channel):
            await queue.put(payload)

    return queue, asyncio.create_task(reader())


@pytest.mark.asyncio
async def test_bus_delivers_across_listeners_and_spills_oversize_payloads(db):
    received_a, reader_a = await _start_reader(TEST_CHANNEL)
    received_b, reader_b = await _start_reader(TEST_CHANNEL)
    bus = get_pg_notify_bus()
    # LISTEN 建立前发出的通知会丢：用一条探测消息等它就绪
    for _ in range(40):
        await bus.publish(TEST_CHANNEL, "ping")
        try:
            assert await asyncio.wait_for(received_b.get(), 0.5) == "ping"
            assert await asyncio.wait_for(received_a.get(), 0.5) == "ping"
            break
        except asyncio.TimeoutError:
            continue
    else:
        raise AssertionError("LISTEN 一直未就绪")
    _drain(received_a)
    _drain(received_b)

    small = json.dumps({"method": "emit", "event": "realtime"})
    await bus.publish(TEST_CHANNEL, small)
    assert await _read_until(received_a) == small
    assert await _read_until(received_b) == small

    oversize = "x" * 20000  # 远超 NOTIFY 的 8000 字节上限：落表，通知里只带键
    await bus.publish(TEST_CHANNEL, oversize)
    assert await _read_until(received_a) == oversize
    assert await _read_until(received_b) == oversize

    reader_a.cancel()
    reader_b.cancel()
    await asyncio.gather(reader_a, reader_b, return_exceptions=True)


@pytest.mark.asyncio
async def test_emit_reaches_clients_connected_to_another_process(db):
    received_a: asyncio.Queue = asyncio.Queue()
    received_b: asyncio.Queue = asyncio.Queue()

    def build() -> socketio.AsyncServer:
        sio = socketio.AsyncServer(
            async_mode="asgi",
            client_manager=PgNotifyPubSubManager(),
            transports=["websocket"],
            cors_allowed_origins="*",
            logger=False,
            engineio_logger=False,
        )

        @sio.event
        async def connect(sid: str, environ: dict, auth: dict) -> bool:
            await sio.enter_room(sid, ROOM)
            return True

        return sio

    server_a, server_b = build(), build()
    app_a = socketio.ASGIApp(server_a, socketio_path="socket.io")
    app_b = socketio.ASGIApp(server_b, socketio_path="socket.io")
    port_a, port_b = _free_port(), _free_port()

    async def serve(app, port: int) -> tuple[uvicorn.Server, asyncio.Task]:
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error", lifespan="off"))
        task = asyncio.create_task(server.serve())
        while not server.started:
            await asyncio.sleep(0.05)
        return server, task

    http_a, task_a = await serve(app_a, port_a)
    http_b, task_b = await serve(app_b, port_b)
    client_a, client_b = socketio.AsyncClient(), socketio.AsyncClient()
    client_a.on("realtime", received_a.put_nowait)
    client_b.on("realtime", received_b.put_nowait)
    try:
        await client_a.connect(f"http://127.0.0.1:{port_a}", transports=["websocket"])
        await client_b.connect(f"http://127.0.0.1:{port_b}", transports=["websocket"])
        # 等两条 LISTEN 都建立（进程 B 要靠它收到进程 A 的广播）
        await asyncio.sleep(1.5)

        await server_a.emit("realtime", {"from": "a"}, room=ROOM)
        assert await _read_until(received_a) == {"from": "a"}
        assert await _read_until(received_b) == {"from": "a"}  # 跨进程

        await server_b.emit("realtime", {"from": "b"}, room=ROOM)
        assert await _read_until(received_b) == {"from": "b"}
        assert await _read_until(received_a) == {"from": "b"}  # 反方向也要通
    finally:
        await client_a.disconnect()
        await client_b.disconnect()
        http_a.should_exit = True
        http_b.should_exit = True
        await asyncio.gather(task_a, task_b)


@pytest.mark.asyncio
async def test_runtime_events_from_other_processes_trigger_a_reload(db, monkeypatch):
    reloaded: list[int] = []

    async def fake_reload() -> None:
        reloaded.append(1)

    monkeypatch.setattr(runtime_events, "_reload_apps", fake_reload)
    listening = asyncio.Event()
    original_listen = get_pg_notify_bus().listen

    async def listen_with_ready_signal(channel, on_ready=None):
        async for payload in original_listen(channel, on_ready=lambda: listening.set()):
            yield payload

    monkeypatch.setattr(get_pg_notify_bus(), "listen", listen_with_ready_signal)
    loop_task = asyncio.create_task(runtime_events.runtime_event_loop())
    try:
        await asyncio.wait_for(listening.wait(), 15)
        bus = get_pg_notify_bus()
        own = json.dumps({"event": runtime_events.EVENT_APPS_CHANGED, "source": runtime_events.instance_id()})
        foreign = json.dumps({"event": runtime_events.EVENT_APPS_CHANGED, "source": "another-process"})
        await bus.publish(runtime_events.CHANNEL, own)
        await bus.publish(runtime_events.CHANNEL, foreign)
        for _ in range(40):
            if reloaded:
                break
            await asyncio.sleep(0.1)
    finally:
        loop_task.cancel()
        await asyncio.gather(loop_task, return_exceptions=True)
    assert reloaded == [1]  # 别的进程发的才触发一次；自己发的不重复处理


@pytest.mark.asyncio
async def test_runtime_events_are_not_published_in_single_process_mode(db, monkeypatch):
    monkeypatch.setattr(runtime_events.infra_settings, "API_MULTI_PROCESS", False)
    assert await runtime_events.publish_runtime_event(runtime_events.EVENT_APPS_CHANGED) is None
