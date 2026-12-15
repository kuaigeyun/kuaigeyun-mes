"""批次 7：质量异常处理说明落 handle_remarks，不再覆盖提报 / 检测备注（纯逻辑用例，不连库）。"""

from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from apps.kuaizhizao.services.exception_service import ExceptionService

_NOW = datetime(2026, 12, 8, 8, 0, 0, tzinfo=timezone.utc)


def _exception_ns(**overrides):
    base = dict(
        id=7,
        status="correcting",
        verification_result=None,
        handled_by=None,
        handled_by_name=None,
        handled_at=None,
        remarks="提报时的现场备注",
        handle_remarks=None,
        save=AsyncMock(),
        created_at=_NOW,
        updated_at=_NOW,
        deleted_at=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


@pytest.fixture
def svc(monkeypatch):
    service = ExceptionService()
    service.work_order_service = SimpleNamespace(
        get_user_info=AsyncMock(return_value={"name": "处理人"})
    )
    monkeypatch.setattr(
        "apps.kuaizhizao.services.exception_service.QualityException",
        SimpleNamespace(get_or_none=AsyncMock()),
    )
    monkeypatch.setattr(
        "apps.kuaizhizao.services.exception_service.resolve_business_datetime", lambda: _NOW
    )
    saved = AsyncMock()
    return service, saved


@pytest.mark.asyncio
async def test_handle_writes_handle_remarks_and_keeps_original_remarks(svc, monkeypatch):
    service, _ = svc
    exception = _exception_ns()

    # 直接走 helper 的路径：mock QualityException.get_or_none 返回记录
    from apps.kuaizhizao.services import exception_service as mod

    mod.QualityException.get_or_none = AsyncMock(return_value=exception)
    monkeypatch.setattr(mod.User, "get_or_none", AsyncMock(return_value=SimpleNamespace(id=1)))
    monkeypatch.setattr(mod, "apply_update_audit", lambda *a, **k: None)
    monkeypatch.setattr(mod, "QualityExceptionResponse", SimpleNamespace(model_validate=lambda x: x))

    await service.handle_quality_exception(1, 7, 1, "close", verification_result="ok", remarks="处理说明A")
    assert exception.handle_remarks == "处理说明A"
    assert exception.remarks == "提报时的现场备注"


@pytest.mark.asyncio
async def test_handle_mirrors_into_blank_remarks(svc, monkeypatch):
    service, _ = svc
    exception = _exception_ns(remarks=None)
    from apps.kuaizhizao.services import exception_service as mod

    mod.QualityException.get_or_none = AsyncMock(return_value=exception)
    monkeypatch.setattr(mod.User, "get_or_none", AsyncMock(return_value=SimpleNamespace(id=1)))
    monkeypatch.setattr(mod, "apply_update_audit", lambda *a, **k: None)
    monkeypatch.setattr(mod, "QualityExceptionResponse", SimpleNamespace(model_validate=lambda x: x))

    await service.handle_quality_exception(1, 7, 1, "close", remarks="处理说明B")
    assert exception.handle_remarks == "处理说明B"
    assert exception.remarks == "处理说明B"


@pytest.mark.asyncio
async def test_close_by_id_appends_handle_remarks(monkeypatch):
    from apps.kuaizhizao.services import exception_service as mod

    exception = _exception_ns(handle_remarks="首轮处理说明")
    mod.QualityException.get_or_none = AsyncMock(return_value=exception)
    service = ExceptionService()
    get_user_info = AsyncMock(return_value={"name": "处理人"})
    service.work_order_service = SimpleNamespace(get_user_info=get_user_info)
    monkeypatch.setattr(mod.User, "get_or_none", AsyncMock(return_value=SimpleNamespace(id=1)))
    monkeypatch.setattr(mod, "apply_update_audit", lambda *a, **k: None)

    result = await service.close_open_quality_exception_by_id(
        1, 7, 1, remarks="闭环说明"
    )
    assert result is True
    assert exception.handle_remarks == "首轮处理说明\n闭环说明"
    assert exception.remarks == "提报时的现场备注"
