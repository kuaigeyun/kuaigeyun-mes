"""销售退货单 → 收款退款、采购退货单 → 付款退款：可退判定与 退货单 → 退款单 关联记录。"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.finance.services.return_refund_bridge_service import (
    ReturnRefundBridgeService,
)
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError

BRIDGE = "apps.kuaizhizao.finance.services.return_refund_bridge_service"
LINK_HOOK = "apps.kuaizhizao.finance.services.finance_integration_hooks.link_finance_document_relation"


def _return(status: str = "已退货") -> SimpleNamespace:
    return SimpleNamespace(id=65, return_code="XSTH202609180001", status=status)


@pytest.mark.asyncio
async def test_refundable_sales_return_requires_returned_status():
    with patch(f"{BRIDGE}.SalesReturn.get_or_none", new=AsyncMock(return_value=_return("待退货"))):
        with pytest.raises(BusinessLogicError):
            await ReturnRefundBridgeService().get_refundable_sales_return(1, 65)

    with patch(f"{BRIDGE}.SalesReturn.get_or_none", new=AsyncMock(return_value=_return())):
        ret = await ReturnRefundBridgeService().get_refundable_sales_return(1, 65)
    assert ret.return_code == "XSTH202609180001"


@pytest.mark.asyncio
async def test_link_sales_return_refund_records_relation():
    link = AsyncMock()
    with (
        patch(f"{BRIDGE}.SalesReturn.get_or_none", new=AsyncMock(return_value=_return())),
        patch(LINK_HOOK, new=link),
    ):
        await ReturnRefundBridgeService().link_sales_return_refund(
            1,
            sales_return_id=65,
            refund_receipt_id=900,
            refund_receipt_code="TK202612120001",
            created_by=7,
        )
    link.assert_awaited_once_with(
        tenant_id=1,
        source_type="sales_return",
        source_id=65,
        source_code="XSTH202609180001",
        target_type="receipt_refund",
        target_id=900,
        target_code="TK202612120001",
        relation_desc="销售退货单发起收款退款",
        created_by=7,
    )


@pytest.mark.asyncio
async def test_link_sales_return_refund_rejects_missing_or_unfinished_return():
    link = AsyncMock()
    for stored in (None, _return("待退货")):
        with (
            patch(f"{BRIDGE}.SalesReturn.get_or_none", new=AsyncMock(return_value=stored)),
            patch(LINK_HOOK, new=link),
        ):
            with pytest.raises((NotFoundError, BusinessLogicError)):
                await ReturnRefundBridgeService().link_sales_return_refund(
                    1,
                    sales_return_id=65,
                    refund_receipt_id=900,
                    refund_receipt_code="TK202612120001",
                    created_by=7,
                )
    link.assert_not_awaited()


def _purchase_return(status: str = "已退货") -> SimpleNamespace:
    return SimpleNamespace(id=39, return_code="CGTH202610220001", status=status)


@pytest.mark.asyncio
async def test_refundable_purchase_return_requires_returned_status():
    with patch(f"{BRIDGE}.PurchaseReturn.get_or_none", new=AsyncMock(return_value=_purchase_return("待退货"))):
        with pytest.raises(BusinessLogicError):
            await ReturnRefundBridgeService().get_refundable_purchase_return(1, 39)

    with patch(f"{BRIDGE}.PurchaseReturn.get_or_none", new=AsyncMock(return_value=_purchase_return())):
        ret = await ReturnRefundBridgeService().get_refundable_purchase_return(1, 39)
    assert ret.return_code == "CGTH202610220001"


@pytest.mark.asyncio
async def test_link_purchase_return_refund_records_relation():
    link = AsyncMock()
    with (
        patch(f"{BRIDGE}.PurchaseReturn.get_or_none", new=AsyncMock(return_value=_purchase_return())),
        patch(LINK_HOOK, new=link),
    ):
        await ReturnRefundBridgeService().link_purchase_return_refund(
            1,
            purchase_return_id=39,
            refund_payment_id=901,
            refund_payment_code="FKTK202612120001",
            created_by=7,
        )
    link.assert_awaited_once_with(
        tenant_id=1,
        source_type="purchase_return",
        source_id=39,
        source_code="CGTH202610220001",
        target_type="payment_refund",
        target_id=901,
        target_code="FKTK202612120001",
        relation_desc="采购退货单发起付款退款",
        created_by=7,
    )


@pytest.mark.asyncio
async def test_link_purchase_return_refund_rejects_missing_or_unfinished_return():
    link = AsyncMock()
    for stored in (None, _purchase_return("待退货")):
        with (
            patch(f"{BRIDGE}.PurchaseReturn.get_or_none", new=AsyncMock(return_value=stored)),
            patch(LINK_HOOK, new=link),
        ):
            with pytest.raises((NotFoundError, BusinessLogicError)):
                await ReturnRefundBridgeService().link_purchase_return_refund(
                    1,
                    purchase_return_id=39,
                    refund_payment_id=901,
                    refund_payment_code="FKTK202612120001",
                    created_by=7,
                )
    link.assert_not_awaited()
