"""API 多进程之间的运行时事件（PG LISTEN/NOTIFY 通道 riveredge_runtime）。

应用启用/停用只改了发起请求的那个进程的 ORM 与路由。多 worker 下其它进程必须收到 apps_changed
后做同样的重载，否则新启用的应用在别的进程上 404、已停用的应用在别的进程上仍然可达。
单进程模式下没有「别的进程」，发布是空操作。
"""

from __future__ import annotations

import asyncio
import json
from typing import Any, Callable
from uuid import uuid4

from loguru import logger

from infra.config.infra_config import infra_settings

# 本进程标识：用来忽略自己广播出去的事件
_INSTANCE_ID = uuid4().hex


def instance_id() -> str:
    return _INSTANCE_ID

CHANNEL = "riveredge_runtime"
EVENT_APPS_CHANGED = "apps_changed"


def multi_process_enabled() -> bool:
    return bool(infra_settings.API_MULTI_PROCESS)


async def publish_runtime_event(event: str) -> None:
    """广播运行时事件；发送失败只记日志——发起变更的进程本身已经处理完毕。"""
    if not multi_process_enabled():
        return
    from core.services.realtime.pg_notify import get_pg_notify_bus

    try:
        await get_pg_notify_bus().publish(CHANNEL, json.dumps({"event": event, "source": instance_id()}))
    except Exception as exc:
        logger.error("运行时事件广播失败（event={}）: {}", event, exc)


async def handle_runtime_event(event: str) -> None:
    if event == EVENT_APPS_CHANGED:
        await _reload_apps()


async def _reload_apps() -> None:
    """其它进程启用集变了之后：清启用集缓存 → 按启用集重建 ORM 并重新注册路由 → 挂到 FastAPI。
    本进程冷启动走 ApplicationRegistryService.initialize()，不走这里。
    """
    from core.services.application.application_registry_service import ApplicationRegistryService
    from core.services.application.enabled_apps import clear_enabled_apps_cache
    from server.main import load_plugin_routes

    clear_enabled_apps_cache()
    await ApplicationRegistryService.reload_apps()
    load_plugin_routes()


async def runtime_event_loop(on_ready: Callable[[], None] | None = None) -> None:
    """监听其它进程发来的运行时事件；由 lifespan 在多进程模式下启动，取消即退出。

    ``on_ready`` 在每次 LISTEN 建立后调用，供启动流程等待监听就绪。
    """
    from core.services.realtime.pg_notify import RECONNECT_DELAY_SECONDS, get_pg_notify_bus

    while True:
        try:
            # 断线重连在 bus.listen 里完成；这里只保证监听循环不会因意外退出
            async for payload in get_pg_notify_bus().listen(CHANNEL, on_ready=on_ready):
                await _dispatch(payload)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("运行时事件监听退出，{} 秒后重启: {}", RECONNECT_DELAY_SECONDS, exc)
            await asyncio.sleep(RECONNECT_DELAY_SECONDS)


async def _dispatch(payload: str) -> None:
    if not payload:
        return
    try:
        data: dict[str, Any] = json.loads(payload)
        event = str(data["event"])
        source = str(data.get("source") or "")
    except (TypeError, ValueError, KeyError):
        logger.warning("无法识别的运行时事件，已忽略: {}", payload[:200])
        return
    if source == instance_id():
        return  # 自己发的：本进程已同步处理
    logger.info("收到其它进程的运行时事件: {}", event)
    try:
        await handle_runtime_event(event)
    except Exception as exc:
        logger.exception("处理运行时事件失败（event={}）: {}", event, exc)
