"""销售合同 lifecycle 与审核剥离。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

import apps.kuaizhizao.services.sales_contract_service as sales_contract_service_module
from apps.kuaizhizao.services.document_lifecycle_service import get_sales_contract_lifecycle
from apps.kuaizhizao.services.sales_contract_service import SalesContractService


def _contract(**kwargs):
    defaults = {
        "status": "草稿",
        "review_status": "PENDING",
    }
    defaults.update(kwargs)
    return SimpleNamespace(**defaults)


def test_pre_effective_lifecycle_shows_dash_not_draft():
    lc = get_sales_contract_lifecycle(_contract(status="待审核", review_status="PENDING"))
    assert lc["current_stage_name"] == "—"
    assert lc["current_stage_key"] == ""
    assert all(s["status"] == "pending" for s in lc["main_stages"])
    assert not any(s["label"] == "草稿" for s in lc["main_stages"])


def test_draft_lifecycle_shows_dash():
    lc = get_sales_contract_lifecycle(_contract(status="草稿", review_status="PENDING"))
    assert lc["current_stage_name"] == "—"


def test_rejected_lifecycle_shows_dash_not_rejected_label():
    lc = get_sales_contract_lifecycle(_contract(status="草稿", review_status="REJECTED"))
    assert lc["current_stage_name"] == "—"
    assert not any(s["label"] == "草稿" for s in lc["main_stages"])


def test_effective_lifecycle():
    lc = get_sales_contract_lifecycle(_contract(status="已生效", review_status="APPROVED"))
    assert lc["current_stage_key"] == "effective"
    assert lc["current_stage_name"] == "已生效"
    assert lc["main_stages"][0]["label"] == "已生效"


def _contract_row(**kwargs):
    row = SimpleNamespace(
        id=7,
        tenant_id=1,
        released_quantity=Decimal("0"),
        released_amount=Decimal("0"),
        save=AsyncMock(),
    )
    for key, value in kwargs.items():
        setattr(row, key, value)
    return row


def test_release_cleared_reopen_rule_keeps_manual_close():
    reopen = SalesContractService._status_after_release_cleared
    assert reopen("执行中") == "已生效"
    assert reopen("已完成") == "已生效"
    assert reopen("已关闭") is None
    assert reopen("已到期") is None


@pytest.mark.asyncio
async def test_manually_closed_contract_stays_closed_when_read(monkeypatch):
    """人工关闭的合同没有下游也没有释放：详情 / 列表读取时的归一化不得把它改回已生效。"""
    service = SalesContractService()
    monkeypatch.setattr(service, "_contract_has_active_downstream", AsyncMock(return_value=False))
    contract = _contract_row(status="已关闭")
    await service._normalize_contract_release_after_downstream_removed(contract)
    assert contract.status == "已关闭"
    contract.save.assert_not_called()


@pytest.mark.asyncio
async def test_closed_contract_with_stale_release_is_cleared_but_stays_closed(monkeypatch):
    """已关闭合同的下游没了、释放量还挂着：清零释放，状态仍是已关闭。"""
    line_update = AsyncMock()
    monkeypatch.setattr(
        sales_contract_service_module,
        "SalesContractItem",
        SimpleNamespace(filter=lambda **kwargs: SimpleNamespace(update=line_update)),
    )
    service = SalesContractService()
    monkeypatch.setattr(service, "_contract_has_active_downstream", AsyncMock(return_value=False))
    contract = _contract_row(
        status="已关闭", released_quantity=Decimal("3"), released_amount=Decimal("300")
    )
    await service._normalize_contract_release_after_downstream_removed(contract)
    assert contract.status == "已关闭"
    assert contract.released_quantity == Decimal("0")
    assert contract.released_amount == Decimal("0")
    line_update.assert_awaited_once()


@pytest.mark.asyncio
async def test_release_advanced_contract_reopens_when_release_is_gone(monkeypatch):
    """执行中的合同下游删光、释放已清零：恢复可撤审的已生效。"""
    service = SalesContractService()
    monkeypatch.setattr(service, "_contract_has_active_downstream", AsyncMock(return_value=False))
    contract = _contract_row(status="执行中")
    await service._normalize_contract_release_after_downstream_removed(contract)
    assert contract.status == "已生效"
    contract.save.assert_awaited_once()
