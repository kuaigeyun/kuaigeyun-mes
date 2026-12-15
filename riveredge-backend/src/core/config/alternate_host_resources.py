"""通用表 / 通用权限模块的「备用宿主」权限资源登记。

同一张通用业务表（或同一个通用权限模块）在定制应用中另有宿主模块时——例如通用表被定制应用的页面
维护——由该应用在自己的 extension_hooks 导入时登记「宿主键 → 该应用里作为备用宿主的权限资源
{app}:{module}」；内核与通用应用按宿主键取并集，不写定制应用名。

宿主键有两种：被接管的通用表名（如 master_data_holidays），或通用权限模块名（如 performance-holidays）。
"""

from __future__ import annotations

from typing import Mapping, Sequence

from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

# app_code → {宿主键: (备用宿主权限资源 {app}:{module}, ...)}
_APP_ALTERNATE_HOST_RESOURCES: dict[str, dict[str, tuple[str, ...]]] = {}


def register_app_alternate_host_resources(
    app_code: str, resources: Mapping[str, Sequence[str]]
) -> None:
    """登记某个应用作为通用宿主的备用宿主权限资源；资源须以 ``{app_code}:`` 开头，同一应用重复登记时整体替换。"""
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("备用宿主登记必须提供 app_code")
    prefix = f"{owner}:"
    registered: dict[str, tuple[str, ...]] = {}
    for raw_key, hosts in resources.items():
        host_key = str(raw_key or "").strip().lower()
        normalized = tuple(str(host or "").strip().lower() for host in hosts)
        if not host_key or not normalized or any(not host.startswith(prefix) for host in normalized):
            raise ValueError(f"应用 {owner} 的备用宿主登记不合法: {raw_key!r}")
        registered[host_key] = normalized
    _APP_ALTERNATE_HOST_RESOURCES[owner] = registered


def alternate_host_resources(host_key: str) -> tuple[str, ...]:
    """通用宿主键在定制应用里的备用宿主权限资源（已登记应用的并集）；没有则返回空元组。"""
    ensure_dedicated_runtime_hooks_loaded()
    key = (host_key or "").strip().lower()
    hosts: list[str] = []
    for app_resources in _APP_ALTERNATE_HOST_RESOURCES.values():
        hosts.extend(app_resources.get(key, ()))
    return tuple(hosts)
