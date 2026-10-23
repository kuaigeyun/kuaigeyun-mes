"""采购退货应付冲减：头表金额重算与 finance_outcome 构建。"""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.kuaizhizao.finance.services.return_open_balance_offset_service import (
    ReturnOpenBalanceOffsetService,
    _resolve_purchase_return_amount,
)


@pytest.mark.asyncio
async def test_resolve_purchase_return_amount_from_lines_when_header_zero():
    ret = SimpleNamespace(id=10, total_amount=Decimal("0"))
    item = SimpleNamespace(
        return_quantity=Decimal("2"),
        unit_price=Decimal("15"),
        total_amount=Decimal("0"),
    )

    with patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service.PurchaseReturnItem.filter",
        return_value=MagicMock(all=AsyncMock(return_value=[item])),
    ), patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service.PurchaseReturn.filter",
        return_value=MagicMock(update=AsyncMock()),
    ):
        amount = await _resolve_purchase_return_amount(1, ret)

    assert amount == Decimal("30.00")


@pytest.mark.asyncio
async def test_build_finance_outcome_for_returned_doc():
    ret = SimpleNamespace(status="已退货", id=39, total_amount=Decimal("20"))
    settle = SimpleNamespace(
        settlement_code="HX1",
        debit_doc_id=132,
        amount=Decimal("20"),
    )
    ap = SimpleNamespace(id=132, payable_code="PY-BLUE")
    red = SimpleNamespace(id=200, payable_code="PY-RED")

    svc = ReturnOpenBalanceOffsetService()
    with patch.object(
        ReturnOpenBalanceOffsetService,
        "_collect_blue_payable_ids",
        new=AsyncMock(return_value=set()),
    ), patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service.PurchaseReturn.get_or_none",
        new=AsyncMock(return_value=ret),
    ), patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service._resolve_purchase_return_amount",
        new=AsyncMock(return_value=Decimal("20")),
    ), patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service.SettlementRecord.filter",
        side_effect=[
            MagicMock(all=AsyncMock(return_value=[settle])),
        ],
    ), patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service.Payable.filter",
        return_value=MagicMock(all=AsyncMock(return_value=[ap])),
    ), patch(
        "apps.kuaizhizao.finance.services.return_open_balance_offset_service.Payable.get_or_none",
        new=AsyncMock(return_value=red),
    ):
        outcome = await svc.build_purchase_return_finance_outcome(1, 39)

    assert outcome is not None
    assert outcome["blue_offset_total"] == 20.0
    assert outcome["red_payable_code"] == "PY-RED"
    assert outcome["blue_offsets"][0]["payable_code"] == "PY-BLUE"
