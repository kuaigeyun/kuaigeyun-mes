"""操作日志保留期清理（规范 L8：日志/流水表必须声明保留期）。

每天凌晨由 Taskiq 调度：分批删除超过保留期的行，删完后做一次 VACUUM ANALYZE，让空间可复用、
统计信息跟上。保留期由 OPERATION_LOG_RETENTION_DAYS 配置，默认 180 天，0 表示不清理。
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Optional

from loguru import logger

from core.models.operation_log import OperationLog
from core.utils.timezone_utils import resolve_business_datetime
from infra.config.infra_config import infra_settings

BATCH_SIZE = 5000
# 单次运行最多删 200 万行（400 批）：给白天的业务留出余量，没删完的次日继续
MAX_BATCHES_PER_RUN = 400


async def purge_expired_operation_logs(
    *,
    now: Optional[datetime] = None,
    retention_days: Optional[int] = None,
    batch_size: int = BATCH_SIZE,
    max_batches: int = MAX_BATCHES_PER_RUN,
    vacuum: bool = True,
) -> dict[str, Any]:
    """分批删除 created_at 早于「now - 保留期」的操作日志。

    每批先按 created_at 索引取一批最旧的 id，再按 id 删除，避免一条大 DELETE 长时间持锁。
    返回 deleted（本次删除行数）、remaining（是否还有没删完的超期行）、vacuumed。
    """
    retention = infra_settings.OPERATION_LOG_RETENTION_DAYS if retention_days is None else int(retention_days)
    if retention <= 0:
        return {"retention_days": retention, "deleted": 0, "remaining": False, "vacuumed": False}
    cutoff = (now or resolve_business_datetime()) - timedelta(days=retention)

    deleted = 0
    remaining = False
    for _ in range(max_batches):
        stale_ids = await OperationLog.filter(created_at__lt=cutoff).order_by("id").limit(batch_size).values_list(
            "id", flat=True
        )
        if not stale_ids:
            break
        deleted += await OperationLog.filter(id__in=list(stale_ids)).delete()
        remaining = len(stale_ids) == batch_size
        if not remaining:
            break

    vacuumed = False
    if deleted and vacuum:
        vacuumed = await _vacuum_analyze_operation_logs()
    logger.info(
        "操作日志保留期清理: retention_days={} deleted={} remaining={} vacuumed={}",
        retention, deleted, remaining, vacuumed,
    )
    return {"retention_days": retention, "deleted": deleted, "remaining": remaining, "vacuumed": vacuumed}


async def _vacuum_analyze_operation_logs() -> bool:
    """VACUUM ANALYZE 不能在事务块里执行：用连接池里的一条 autocommit 连接。"""
    from infra.infrastructure.database.database import get_db_connection

    try:
        connection = await get_db_connection()
        try:
            await connection.execute('VACUUM ANALYZE "core_operation_logs"')
        finally:
            await connection.close()
        return True
    except Exception as exc:
        # 超时或被取消都不影响已删除的行；表级 autovacuum 参数（迁移 1105）会让后续的回收自动完成
        logger.warning("操作日志 VACUUM ANALYZE 未完成（autovacuum 会继续回收）: {}", exc)
        return False
