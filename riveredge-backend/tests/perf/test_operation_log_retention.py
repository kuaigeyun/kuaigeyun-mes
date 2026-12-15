"""操作日志保留期清理：只删超期行、分批进行、有上限、可关闭。"""

from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from tortoise import Tortoise

from core.models.operation_log import OperationLog
from core.services.logging.operation_log_retention import purge_expired_operation_logs

from query_budget import init_sqlite_models

NOW = datetime(2026, 12, 4, 12, 0, tzinfo=timezone.utc)


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models("core.models.operation_log", use_tz=True)
    yield
    await Tortoise.close_connections()


async def _log(code: str, age_days: float) -> None:
    log = await OperationLog.create(tenant_id=1, user_id=1, operation_type="create", operation_module="测试")
    # created_at 由 ORM 自动写入，这里显式排开
    await OperationLog.filter(id=log.id).update(created_at=NOW - timedelta(days=age_days))


async def _ages() -> list[float]:
    rows = await OperationLog.all().values_list("created_at", flat=True)
    return sorted(round((NOW - value).total_seconds() / 86400, 3) for value in rows)


@pytest.mark.asyncio
async def test_purges_only_rows_past_retention(db):
    await _log("old-1", 400)
    await _log("old-2", 181)
    await _log("edge", 180)
    await _log("recent", 10)
    result = await purge_expired_operation_logs(now=NOW, retention_days=180, vacuum=False)
    assert result == {"retention_days": 180, "deleted": 2, "remaining": False, "vacuumed": False}
    assert await _ages() == [10.0, 180.0]  # 刚好 180 天的保留（条件是早于截止时刻）


@pytest.mark.asyncio
async def test_deletes_in_batches_until_done(db):
    for index in range(5):
        await _log(f"old-{index}", 200 + index)
    await _log("recent", 1)
    result = await purge_expired_operation_logs(now=NOW, retention_days=180, batch_size=2, vacuum=False)
    assert result["deleted"] == 5 and result["remaining"] is False
    assert await _ages() == [1.0]


@pytest.mark.asyncio
async def test_single_run_is_capped_and_reports_remaining(db):
    for index in range(5):
        await _log(f"old-{index}", 200 + index)
    result = await purge_expired_operation_logs(now=NOW, retention_days=180, batch_size=2, max_batches=1, vacuum=False)
    assert result["deleted"] == 2 and result["remaining"] is True  # 没删完的留给下一次
    assert len(await OperationLog.all().values_list("id", flat=True)) == 3


@pytest.mark.asyncio
async def test_zero_retention_disables_purge(db):
    await _log("old", 3650)
    result = await purge_expired_operation_logs(now=NOW, retention_days=0)
    assert result["deleted"] == 0 and result["vacuumed"] is False
    assert len(await OperationLog.all()) == 1


@pytest.mark.asyncio
async def test_retention_comes_from_settings_unless_given(db, monkeypatch):
    from infra.config.infra_config import infra_settings

    monkeypatch.setattr(infra_settings, "OPERATION_LOG_RETENTION_DAYS", 10)
    await _log("old", 11)
    await _log("kept", 9)
    result = await purge_expired_operation_logs(now=NOW, vacuum=False)
    assert result["retention_days"] == 10 and result["deleted"] == 1
    assert await _ages() == [9.0]


@pytest.mark.asyncio
async def test_nothing_to_delete_does_not_vacuum(db, monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(
        "core.services.logging.operation_log_retention._vacuum_analyze_operation_logs",
        lambda: calls.append("vacuum") or _async_true(),
    )
    result = await purge_expired_operation_logs(now=NOW, retention_days=180)
    assert result["deleted"] == 0 and calls == []


async def _async_true():
    return True
