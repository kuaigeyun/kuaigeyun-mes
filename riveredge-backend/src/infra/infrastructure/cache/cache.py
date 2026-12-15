"""
PostgreSQL 缓存工具模块

两级缓存（规范 L1/L2，见 docs/notes/core-performance-contract.md）：
- L2 = core_cache_entries 表（跨进程共享，带 TTL）；
- L1 = 进程内 TTL 缓存。表命中原本也是一次数据库往返——每个鉴权请求进业务代码前要读它。

L1 只对登记的命名空间生效：权限/访问类 5 秒，配置/字典/菜单类 60 秒。同进程的写操作
（set / add / delete / delete_by_pattern / expire）立即清掉对应 L1；跨进程变更最迟一个 TTL 生效。
TTL 由 RIVEREDGE_CACHE_L1_ACCESS_TTL / RIVEREDGE_CACHE_L1_CONFIG_TTL 调整，0 表示关闭。

这张表同时是跨进程互斥的载体：``add``（不存在才写入）用于定时循环的租约与 API 幂等键。
"""

import os
from datetime import datetime, timedelta
from typing import Optional

from loguru import logger
from tortoise.exceptions import IntegrityError
from tortoise.expressions import Q

from core.models.cache_entry import CacheEntry
from core.security.ttl_lru_cache import TtlLruCache
from core.utils.process_cache import register_process_cache
from core.utils.timezone_utils import resolve_business_datetime


def _ttl_env(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return max(0, int(raw))
    except ValueError:
        return default


_L1_ACCESS_TTL = _ttl_env("RIVEREDGE_CACHE_L1_ACCESS_TTL", 5)
_L1_CONFIG_TTL = _ttl_env("RIVEREDGE_CACHE_L1_CONFIG_TTL", 60)
_L1_ACCESS_NAMESPACES = frozenset({"riveredge:effective_access", "riveredge:permissions"})
_L1_CONFIG_NAMESPACES = frozenset({"riveredge:menu", "riveredge:data_dictionary", "riveredge:file_preview"})
# 进程内条目上限：每条是缓存值的字符串（权限并集约数 KB），2000 条在低配机上也只占几十 MB
_L1_MAX_ENTRIES = 2000

_l1: TtlLruCache[str] = TtlLruCache(max_size=_L1_MAX_ENTRIES)


def _l1_ttl_for(namespace: str) -> int:
    if namespace in _L1_ACCESS_NAMESPACES:
        return _L1_ACCESS_TTL
    if namespace in _L1_CONFIG_NAMESPACES:
        return _L1_CONFIG_TTL
    return 0


def access_l1_ttl() -> int:
    """权限/访问类数据的进程内缓存秒数；不经缓存表的访问判定（权限版本、有效访问对象）与它同寿。"""
    return _L1_ACCESS_TTL


def config_l1_ttl() -> int:
    """配置类数据（组织配置等）的进程内缓存秒数，与菜单/字典缓存同一档。"""
    return _L1_CONFIG_TTL


def clear_l1_cache() -> int:
    """清空进程内缓存，返回清除的条目数。"""
    removed = len(_l1)
    _l1.clear()
    return removed


register_process_cache("pg_cache_l1", clear_l1_cache)


class Cache:
    """
    PostgreSQL 缓存工具类（L2）+ 进程内 L1
    """
    _connected: bool = False

    @classmethod
    async def connect(cls) -> None:
        """
        连接缓存（PG 无需单独连接池）
        """
        cls._connected = True
        logger.info("PostgreSQL cache connected")

    @classmethod
    async def disconnect(cls) -> None:
        """
        断开缓存连接
        """
        cls._connected = False
        _l1.clear()
        logger.info("PostgreSQL cache disconnected")

    @classmethod
    async def get(cls, key: str) -> Optional[str]:
        """
        获取缓存值

        Args:
            key: 缓存键

        Returns:
            Optional[str]: 缓存值，如果不存在返回 None
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        l1_key = f"{namespace}:{real_key}"
        l1_ttl = _l1_ttl_for(namespace)
        if l1_ttl > 0:
            hit = _l1.get(l1_key)
            if hit is not None:
                return hit
        entry = await CacheEntry.filter(namespace=namespace, key=real_key).first()
        if not entry:
            return None
        now = resolve_business_datetime()
        if entry.expires_at and entry.expires_at <= now:
            await entry.delete()
            return None
        if l1_ttl > 0:
            # 不得越过 L2 的过期时间
            remaining = l1_ttl
            if entry.expires_at:
                remaining = min(l1_ttl, (entry.expires_at - now).total_seconds())
            if remaining > 0:
                _l1.set(l1_key, entry.value, ttl_seconds=remaining)
        return entry.value

    @classmethod
    async def set(
        cls,
        key: str,
        value: str,
        expire: Optional[float] = None,
    ) -> bool:
        """
        设置缓存值

        Args:
            key: 缓存键
            value: 缓存值
            expire: 过期时间（秒），None 表示不过期

        Returns:
            bool: 是否设置成功
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        expires_at = resolve_business_datetime() + timedelta(seconds=expire) if expire else None
        await CacheEntry.update_or_create(
            defaults={"value": value, "expires_at": expires_at},
            namespace=namespace,
            key=real_key,
        )
        l1_key = f"{namespace}:{real_key}"
        l1_ttl = _l1_ttl_for(namespace)
        if l1_ttl > 0:
            ttl = l1_ttl if not expire else min(l1_ttl, expire)
            if ttl > 0:
                _l1.set(l1_key, value, ttl_seconds=ttl)
        else:
            _l1.delete(l1_key)
        return True

    @classmethod
    async def update(cls, key: str, value: str, expire: Optional[float] = None) -> bool:
        """改写已存在的键（不创建），一条 SQL，返回是否有键被改写。

        用于改写自己用 ``add`` 抢到的键（例如把「处理中」改成结果）；键不存在时返回 False。
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        expires_at = resolve_business_datetime() + timedelta(seconds=expire) if expire else None
        updated = await CacheEntry.filter(namespace=namespace, key=real_key).update(value=value, expires_at=expires_at)
        return updated > 0

    @classmethod
    async def add(cls, key: str, value: str, expire: Optional[float] = None) -> bool:
        """只在键不存在（或已过期）时写入，返回是否写入成功。

        多进程互斥的唯一入口：依赖 core_cache_entries (namespace, key) 唯一索引，先到的进程写入成功，
        其它进程触发唯一冲突。用法是「抢到才执行」，不依赖 Redis / 咨询锁。
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        expires_at = resolve_business_datetime() + timedelta(seconds=expire) if expire else None
        entry = CacheEntry(namespace=namespace, key=real_key, value=value, expires_at=expires_at)
        try:
            await entry.save()
        except IntegrityError:
            existing = await CacheEntry.filter(namespace=namespace, key=real_key).first()
            now = resolve_business_datetime()
            if existing is None or existing.expires_at is None or existing.expires_at > now:
                return False  # 别的进程持有未过期的键
            # 残留的是已过期、还没被惰性清理的旧键：清掉再抢一次（仍可能输给并发进程）
            await existing.delete()
            try:
                await entry.save()
            except IntegrityError:
                return False
        return True

    @classmethod
    async def keys(cls, prefix: str) -> list[str]:
        """按前缀列出未过期的键，返回完整键名（含命名空间）。"""
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, key_prefix = cls._split_key(prefix)
        now = resolve_business_datetime()
        rows = await CacheEntry.filter(namespace=namespace, key__startswith=key_prefix).filter(
            Q(expires_at__isnull=True) | Q(expires_at__gt=now)
        ).values_list("key", flat=True)
        return [f"{namespace}:{row_key}" for row_key in rows]

    @classmethod
    async def delete(cls, key: str) -> int:
        """
        删除缓存

        Args:
            key: 缓存键

        Returns:
            int: 删除的键数量
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        _l1.delete(f"{namespace}:{real_key}")
        return await CacheEntry.filter(namespace=namespace, key=real_key).delete()

    @classmethod
    async def delete_owned(cls, key: str, value: str) -> int:
        """只在键的当前值等于 ``value`` 时删除——用来释放「自己的」租约，不误删已转手的键。"""
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        _l1.delete(f"{namespace}:{real_key}")
        return await CacheEntry.filter(namespace=namespace, key=real_key, value=value).delete()

    @classmethod
    async def delete_by_pattern(cls, pattern: str) -> int:
        """
        按照模式删除缓存

        Args:
            pattern: 匹配模式，如 "riveredge:menu:2:list*"（* 结尾表示键前缀）

        Returns:
            int: 删除的键数量

        语义：`*` 只允许出现在末尾，表示「该前缀下的全部键」；
        前缀匹配可走 uidx_core_cache_entries_namespace_key 索引。
        （旧实现是 key__icontains 子串匹配——会把任何包含该子串的
        无关键一并误删，且全表扫描。）
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        # 注意：必须用 _split_key 保留星号；旧 _pattern_to_like 会先剥掉 '*'，
        # 使前缀变空串导致删除分支判断错乱
        namespace, key_pattern = cls._split_key(pattern)
        key_pattern = key_pattern.strip()
        if key_pattern.endswith("*"):
            key_prefix = key_pattern[:-1]
            if not key_prefix:
                _l1.delete_prefix(f"{namespace}:")
                return await CacheEntry.filter(namespace=namespace).delete()
            _l1.delete_prefix(f"{namespace}:{key_prefix}")
            return await CacheEntry.filter(
                namespace=namespace, key__startswith=key_prefix
            ).delete()
        _l1.delete(f"{namespace}:{key_pattern}")
        return await CacheEntry.filter(namespace=namespace, key=key_pattern).delete()

    @classmethod
    async def exists(cls, key: str) -> bool:
        """
        检查缓存是否存在

        Args:
            key: 缓存键

        Returns:
            bool: 是否存在
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        if _l1_ttl_for(namespace) > 0 and _l1.get(f"{namespace}:{real_key}") is not None:
            return True
        entry = await CacheEntry.filter(namespace=namespace, key=real_key).first()
        if not entry:
            return False
        if entry.expires_at and entry.expires_at <= resolve_business_datetime():
            await entry.delete()
            return False
        return True

    @classmethod
    async def purge_expired(cls) -> int:
        """
        清理所有已过期的缓存条目。

        设计用于后台定时任务（lifespan 中启动），防止 core_cache_entries 表无限增长。
        注意：cache.get 已有"访问时惰性过期删除"，此方法处理"写入后从未再访问"的残留。
        """
        if not cls._connected:
            return 0
        try:
            return await CacheEntry.filter(expires_at__isnull=False, expires_at__lte=resolve_business_datetime()).delete()
        except Exception as e:
            logger.warning(f"purge_expired 失败: {e}")
            return 0

    @classmethod
    async def expire(cls, key: str, seconds: int) -> bool:
        """
        设置缓存过期时间

        Args:
            key: 缓存键
            seconds: 过期时间（秒）

        Returns:
            bool: 是否设置成功
        """
        if not cls._connected:
            raise RuntimeError("Cache 未连接，请先调用 connect()")
        namespace, real_key = cls._split_key(key)
        _l1.delete(f"{namespace}:{real_key}")  # 过期时间变了，L1 里的剩余寿命不再可信
        updated = await CacheEntry.filter(namespace=namespace, key=real_key).update(
            expires_at=resolve_business_datetime() + timedelta(seconds=seconds)
        )
        return updated > 0

    @staticmethod
    def _split_key(key: str) -> tuple[str, str]:
        parts = key.split(":", 2)
        if len(parts) >= 3:
            return f"{parts[0]}:{parts[1]}", parts[2]
        if len(parts) == 2:
            return parts[0], parts[1]
        return "default", key

    @staticmethod
    def _pattern_to_like(pattern: str) -> tuple[str, str]:
        namespace, key = Cache._split_key(pattern)
        return namespace, key.replace("*", "")

async def check_cache_connection() -> bool:
    """
    检查缓存可用性

    Returns:
        bool: True 如果缓存就绪，False 如果未初始化
    """
    try:
        return cache._connected
    except Exception as e:
        logger.warning(f"Cache 连接检查失败: {e}")
        return False


# 兼容别名（历史命名；系统从未使用真实 Redis，底层为 PostgreSQL 缓存表）
check_redis_connection = check_cache_connection


# 创建全局缓存实例
cache = Cache()
