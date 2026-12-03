"""
PostgreSQL 缓存工具模块
"""

from datetime import datetime, timedelta
from typing import Optional

from loguru import logger

from core.models.cache_entry import CacheEntry
from core.utils.timezone_utils import resolve_business_datetime


class Cache:
    """
    PostgreSQL 缓存工具类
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
        entry = await CacheEntry.filter(namespace=namespace, key=real_key).first()
        if not entry:
            return None
        if entry.expires_at and entry.expires_at <= resolve_business_datetime():
            await entry.delete()
            return None
        return entry.value

    @classmethod
    async def set(
        cls,
        key: str,
        value: str,
        expire: Optional[int] = None,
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
        return True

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
        return await CacheEntry.filter(namespace=namespace, key=real_key).delete()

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
                return await CacheEntry.filter(namespace=namespace).delete()
            return await CacheEntry.filter(
                namespace=namespace, key__startswith=key_prefix
            ).delete()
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
