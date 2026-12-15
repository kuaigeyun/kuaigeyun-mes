"""操作日志表的保留期治理：表级 autovacuum 参数。

core_operation_logs 是全库最大的表之一（联调库 2.1GB / 92 万行，大部分是死元组）。行由每日任务按
OPERATION_LOG_RETENTION_DAYS 分批删除后，需要 autovacuum 及时跟进，把空间标记为可复用并刷新统计信息。
默认阈值（约 20% 的行变更才触发）对这种大表太迟钝：这里按表调低触发阈值、关掉成本延迟。

只改表级存储参数：不重写表、不长时间持锁。删除超期行后的首次回收由保留期任务执行 VACUUM ANALYZE，
不放进迁移——大表 VACUUM 可能超过迁移的语句超时。
"""

from tortoise import BaseDBAsyncClient

RUN_IN_TRANSACTION = True


async def upgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "core_operation_logs" SET (
            autovacuum_vacuum_scale_factor = 0.02,
            autovacuum_vacuum_threshold = 1000,
            autovacuum_analyze_scale_factor = 0.01,
            autovacuum_analyze_threshold = 500,
            autovacuum_vacuum_cost_delay = 0
        );
    """


async def downgrade(db: BaseDBAsyncClient) -> str:
    return """
        ALTER TABLE "core_operation_logs" RESET (
            autovacuum_vacuum_scale_factor,
            autovacuum_vacuum_threshold,
            autovacuum_analyze_scale_factor,
            autovacuum_analyze_threshold,
            autovacuum_vacuum_cost_delay
        );
    """
