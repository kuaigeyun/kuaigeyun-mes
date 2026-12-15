"""缓存表转 UNLOGGED（PostgreSQL 原生性能优化）。

core_cache_entries 是类 Redis 运行时缓存（替代 Redis 的 KV 表）：
- 崩溃后内容可丢（语义即缓存），无须 WAL 持久化，转 UNLOGGED 消除写放大；
- 不参与复制与物理备份一致性，恢复正常即可；
- 过期清理依赖 idx_core_cache_entries_expires_at（183 迁移已建）与
  lifespan 每 600s 的 purge_expired，无需额外索引。
"""

from tortoise import BaseDBAsyncClient


RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "core_cache_entries" SET UNLOGGED;
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "core_cache_entries" SET LOGGED;
    """
