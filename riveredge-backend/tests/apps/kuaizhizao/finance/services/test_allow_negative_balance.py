"""允许账户负余额：业务配置与出款预检行为。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from apps.kuaizhizao.finance.services.bank_account_service import BankAccountService
from infra.exceptions.exceptions import ValidationError


@pytest.mark.asyncio
async def test_get_allow_negative_balance_default_false(monkeypatch):
    monkeypatch.setattr(
        "infra.services.business_config_service.BusinessConfigService.get_business_config",
        AsyncMock(return_value={"parameters": {}}),
    )
    assert await BankAccountService._get_allow_negative_balance(1) is False


@pytest.mark.asyncio
async def test_get_allow_negative_balance_true_when_configured(monkeypatch):
    monkeypatch.setattr(
        "infra.services.business_config_service.BusinessConfigService.get_business_config",
        AsyncMock(
            return_value={"parameters": {"finance": {"allow_negative_balance": True}}}
        ),
    )
    assert await BankAccountService._get_allow_negative_balance(1) is True


@pytest.mark.asyncio
async def test_assert_out_funds_blocks_when_disabled(monkeypatch):
    svc = BankAccountService()
    monkeypatch.setattr(
        svc,
        "get_by_id",
        AsyncMock(return_value=SimpleNamespace(account_code="01", current_balance=Decimal("0"))),
    )
    monkeypatch.setattr(svc, "_get_allow_negative_balance", AsyncMock(return_value=False))
    with pytest.raises(ValidationError, match="余额不足"):
        await svc.assert_out_funds(1, 9, Decimal("107.95"))


@pytest.mark.asyncio
async def test_assert_out_funds_allows_when_enabled(monkeypatch):
    svc = BankAccountService()
    monkeypatch.setattr(
        svc,
        "get_by_id",
        AsyncMock(return_value=SimpleNamespace(account_code="01", current_balance=Decimal("0"))),
    )
    monkeypatch.setattr(svc, "_get_allow_negative_balance", AsyncMock(return_value=True))
    await svc.assert_out_funds(1, 9, Decimal("107.95"))


@pytest.mark.asyncio
async def test_record_transaction_allows_negative_when_enabled(monkeypatch):
    svc = BankAccountService()
    account = MagicMock()
    account.account_code = "01"
    account.current_balance = Decimal("0")
    account.save = AsyncMock()
    monkeypatch.setattr(svc, "get_by_id", AsyncMock(return_value=account))
    monkeypatch.setattr(svc, "_get_allow_negative_balance", AsyncMock(return_value=True))
    monkeypatch.setattr(
        "apps.kuaizhizao.finance.models.bank_transaction.BankTransaction.create",
        AsyncMock(return_value=SimpleNamespace(id=1)),
    )
    monkeypatch.setattr(
        "apps.common.audit_actor.apply_create_audit",
        lambda payload, user: None,
    )
    monkeypatch.setattr(
        "apps.common.audit_actor.apply_update_audit",
        lambda target, user: None,
    )

    await svc.record_transaction(
        1,
        bank_account_id=9,
        direction="out",
        amount=Decimal("107.95"),
        transaction_date="2026-11-13",
    )
    assert account.current_balance == Decimal("-107.95")
