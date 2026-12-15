"""普通 API 墙钟超时：读站点设置 network.timeout（毫秒）。

与前端默认请求超时同一字段。未配置时用 10000 毫秒。
进程内按租户缓存一小段时间，避免每个请求都读库。
同步、上传等长路径不走这里。
"""

from __future__ import annotations

import time
from typing import Any, Optional

DEFAULT_NETWORK_TIMEOUT_MS = 10000
MIN_NETWORK_TIMEOUT_MS = 1000
_CACHE_TTL_SECONDS = 15.0

# tenant_id -> (expires_at_monotonic, timeout_seconds)
_cache: dict[int, tuple[float, float]] = {}


def invalidate_request_timeout_cache(tenant_id: Optional[int] = None) -> None:
    if tenant_id is None:
        _cache.clear()
        return
    _cache.pop(int(tenant_id), None)


def effective_normal_timeout_seconds(configured_seconds: float, floor_seconds: float) -> float:
    """站点设置只能把普通接口等得更久，不能短于原先的服务端上限。

    默认 10 秒若直接当墙钟，会把 30 秒内能返回的页面提前掐断。
    """
    floor = floor_seconds if floor_seconds > 0 else configured_seconds
    if configured_seconds > floor:
        return configured_seconds
    return floor


def timeout_seconds_from_network_ms(
    raw: Any,
    *,
    ceiling_seconds: float,
) -> float:
    """毫秒设置换成秒。缺省、非法值用 10 秒；结果夹在 1 秒和长请求上限之间。"""
    ceiling = ceiling_seconds if ceiling_seconds > 0 else DEFAULT_NETWORK_TIMEOUT_MS / 1000.0
    floor = MIN_NETWORK_TIMEOUT_MS / 1000.0
    if raw is None or raw == "":
        seconds = DEFAULT_NETWORK_TIMEOUT_MS / 1000.0
    else:
        try:
            milliseconds = float(raw)
        except (TypeError, ValueError):
            seconds = DEFAULT_NETWORK_TIMEOUT_MS / 1000.0
        else:
            if milliseconds != milliseconds:  # NaN
                seconds = DEFAULT_NETWORK_TIMEOUT_MS / 1000.0
            else:
                seconds = milliseconds / 1000.0
    if seconds < floor:
        seconds = floor
    if seconds > ceiling:
        seconds = ceiling
    return seconds


async def resolve_normal_request_timeout_seconds(
    tenant_id: Optional[int],
    *,
    ceiling_seconds: float,
) -> float:
    """当前租户普通接口墙钟超时（秒）。"""
    if tenant_id is None:
        return timeout_seconds_from_network_ms(None, ceiling_seconds=ceiling_seconds)

    now = time.monotonic()
    cached = _cache.get(int(tenant_id))
    if cached is not None and cached[0] > now:
        return cached[1]

    from core.models.site_setting import SiteSetting

    row = await SiteSetting.get_or_none(tenant_id=int(tenant_id), deleted_at__isnull=True)
    settings = row.settings if row is not None else None
    network = settings.get("network") if isinstance(settings, dict) else None
    raw_ms = network.get("timeout") if isinstance(network, dict) else None
    seconds = timeout_seconds_from_network_ms(raw_ms, ceiling_seconds=ceiling_seconds)
    _cache[int(tenant_id)] = (now + _CACHE_TTL_SECONDS, seconds)
    return seconds
