"""Taskiq 工作进程在事件循环停住或长时间领不到任务时退出。

退出后由 taskiq 进程管理器拉起新的工作进程（``max_fails`` 默认不限次数）。
systemd ``Restart=always`` 只在整个 worker 进程退出时拉起，盖不住子进程还在、但不再领任务。
"""

from __future__ import annotations

import asyncio
import os
import sys
import threading
import time

from loguru import logger
from taskiq import TaskiqMiddleware
from taskiq.message import TaskiqMessage

LOOP_STALL_SEC = 180
TASK_SILENCE_SEC = 600
GRACE_SEC = 180
HEARTBEAT_INTERVAL_SEC = 15


def should_exit_stalled_worker(
    *,
    now: float,
    started_at: float,
    loop_heartbeat_at: float,
    last_task_at: float,
    production: bool,
    loop_stall_sec: float = LOOP_STALL_SEC,
    task_silence_sec: float = TASK_SILENCE_SEC,
    grace_sec: float = GRACE_SEC,
) -> str | None:
    """返回退出原因；未到宽限或仍健康时返回 None。"""
    if started_at < 0 or now - started_at < grace_sec:
        return None
    if loop_heartbeat_at < 0 or now - loop_heartbeat_at > loop_stall_sec:
        return "loop"
    if not production:
        return None
    if last_task_at < 0:
        if now - started_at > grace_sec + task_silence_sec:
            return "no_task"
        return None
    if now - last_task_at > task_silence_sec:
        return "task_silence"
    return None


class WorkerStallGuard:
    """事件循环心跳 + 生产环境任务静默检测。检测到停住后直接退出进程。"""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._started = False
        self._started_at = -1.0
        self._loop_heartbeat_at = -1.0
        self._last_task_at = -1.0

    def note_task(self, now: float | None = None) -> None:
        stamp = time.monotonic() if now is None else now
        with self._lock:
            self._last_task_at = stamp

    def note_loop(self, now: float | None = None) -> None:
        stamp = time.monotonic() if now is None else now
        with self._lock:
            self._loop_heartbeat_at = stamp

    def start(self, *, production: bool) -> None:
        if self._started:
            return
        self._started = True
        with self._lock:
            self._started_at = time.monotonic()
        asyncio.create_task(self._beat(), name="taskiq-loop-heartbeat")
        threading.Thread(
            target=self._watch,
            kwargs={"production": production},
            name="taskiq-stall-watch",
            daemon=True,
        ).start()

    async def _beat(self) -> None:
        while True:
            self.note_loop()
            await asyncio.sleep(HEARTBEAT_INTERVAL_SEC)

    def _watch(self, *, production: bool) -> None:
        while True:
            time.sleep(HEARTBEAT_INTERVAL_SEC)
            with self._lock:
                reason = should_exit_stalled_worker(
                    now=time.monotonic(),
                    started_at=self._started_at,
                    loop_heartbeat_at=self._loop_heartbeat_at,
                    last_task_at=self._last_task_at,
                    production=production,
                )
            if reason == "loop":
                logger.error(
                    "Taskiq worker 事件循环已超过 {} 秒没有心跳，进程退出并重新拉起",
                    LOOP_STALL_SEC,
                )
            elif reason in ("no_task", "task_silence"):
                logger.error(
                    "Taskiq worker 已超过 {} 秒没有执行任务，进程退出并重新拉起",
                    TASK_SILENCE_SEC,
                )
            else:
                continue
            sys.stderr.flush()
            os._exit(75)


worker_stall_guard = WorkerStallGuard()


class WorkerProgressMiddleware(TaskiqMiddleware):
    """每接到一个任务就记下时间，供静默检测使用。"""

    def pre_execute(self, message: TaskiqMessage) -> TaskiqMessage:
        worker_stall_guard.note_task()
        return message
