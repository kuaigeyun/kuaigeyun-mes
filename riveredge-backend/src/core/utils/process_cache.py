"""进程内缓存的统一登记处。

规范（docs/notes/core-performance-contract.md「缓存分层」）：新增进程内 TTL 缓存必须在此登记
清理函数。登记后两处会用到：

- ``tests/conftest.py`` 在每个用例前清空，避免进程内状态跨用例串味；
- 多 worker 下收到其它进程的失效通知后整体失效（见 core/services/runtime/runtime_events.py）。

登记只依赖清理函数，不依赖缓存所在模块，避免 infra/core 互相导入。
"""

from __future__ import annotations

from typing import Callable, Dict

from loguru import logger

_clearers: Dict[str, Callable[[], None]] = {}


def register_process_cache(name: str, clearer: Callable[[], None]) -> None:
    """登记一个进程内缓存的清理函数；同名后登记的覆盖先登记的。"""
    _clearers[name] = clearer


def clear_all_process_caches() -> list[str]:
    """清空全部已登记的进程内缓存，返回已清理的缓存名。"""
    cleared: list[str] = []
    for name, clearer in list(_clearers.items()):
        try:
            clearer()
        except Exception as exc:  # noqa: BLE001
            logger.warning("清理进程内缓存失败 name={} error={}", name, exc)
        else:
            cleared.append(name)
    return cleared


def registered_process_caches() -> tuple[str, ...]:
    return tuple(_clearers)
