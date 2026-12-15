"""采购发票统一取单预览分发。"""

from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import PurchaseInvoicePullService
from infra.exceptions.exceptions import BusinessLogicError


@pytest.mark.asyncio
async def test_preview_pull_dispatches_purchase_order_single():
    svc = PurchaseInvoicePullService()
    preview = {"items": [{"max_push_quantity": 100}], "source_type": "purchase_order", "supplier_id": 5}
    snapshot = AsyncMock(return_value={"currency_code": "CNY", "exchange_rate": Decimal("1")})
    with patch.object(
        svc,
        "preview_pull_from_purchase_order",
        new=AsyncMock(return_value=preview),
    ) as single, patch(
        "apps.kuaizhizao.finance.services.invoice_snapshot.resolve_invoice_snapshot", new=snapshot
    ):
        out = await svc.preview_pull(
            1, source_type="purchase_order", source_ids=[9]
        )
    assert out["items"] == preview["items"]
    # 预览带给开票页的表头快照随来源单据
    assert (out["currency_code"], out["exchange_rate"]) == ("CNY", Decimal("1"))
    snapshot.assert_awaited_once_with(1, kind="purchase", partner_id=5, sources=[("purchase_order", 9)])
    single.assert_awaited_once_with(1, 9)


@pytest.mark.asyncio
async def test_preview_pull_dispatches_purchase_order_multi():
    svc = PurchaseInvoicePullService()
    preview = {"items": [{}], "supplier_id": 5}
    snapshot = AsyncMock(return_value={"currency_code": "CNY"})
    with patch.object(
        svc,
        "preview_pull_from_purchase_orders",
        new=AsyncMock(return_value=preview),
    ) as multi, patch(
        "apps.kuaizhizao.finance.services.invoice_snapshot.resolve_invoice_snapshot", new=snapshot
    ):
        out = await svc.preview_pull(
            1, source_type="purchase_order", source_ids=[9, 10]
        )
    assert out["currency_code"] == "CNY"
    snapshot.assert_awaited_once_with(
        1, kind="purchase", partner_id=5, sources=[("purchase_order", 9), ("purchase_order", 10)]
    )
    multi.assert_awaited_once_with(1, [9, 10])


@pytest.mark.asyncio
async def test_preview_pull_skips_header_snapshot_when_blocked():
    svc = PurchaseInvoicePullService()
    blocked_preview = {"items": [], "supplier_id": 5, "has_blocking_issues": True}
    snapshot = AsyncMock(return_value={"currency_code": "CNY"})
    with patch.object(
        svc, "preview_pull_from_payable", new=AsyncMock(return_value=blocked_preview)
    ), patch(
        "apps.kuaizhizao.finance.services.invoice_snapshot.resolve_invoice_snapshot", new=snapshot
    ):
        out = await svc.preview_pull(1, source_type="payable", source_ids=[21])
    assert out is blocked_preview
    snapshot.assert_not_awaited()


def _order_fragment(code: str, order_id: int, mode: str) -> dict:
    return {
        "supplier_id": 1,
        "supplier_name": "甲",
        "source_code": code,
        "has_blocking_issues": False,
        "items": [{"max_push_quantity": 10}],
        "detail_lines": [],
        "purchase_order_id": order_id,
        "purchase_order_code": code,
        "ledger_posting_mode": mode,
    }


@pytest.mark.asyncio
async def test_preview_pull_from_purchase_orders_keeps_shared_ledger_mode():
    svc = PurchaseInvoicePullService()
    with patch.object(
        svc,
        "preview_pull_from_purchase_order",
        new=AsyncMock(
            side_effect=[
                _order_fragment("PO1", 9, "by_invoice"),
                _order_fragment("PO2", 10, "by_invoice"),
            ]
        ),
    ):
        out = await svc.preview_pull_from_purchase_orders(1, [9, 10])
    assert out["ledger_posting_mode"] == "by_invoice"


@pytest.mark.asyncio
async def test_preview_pull_from_purchase_orders_rejects_mixed_ledger_mode():
    svc = PurchaseInvoicePullService()
    with patch.object(
        svc,
        "preview_pull_from_purchase_order",
        new=AsyncMock(
            side_effect=[
                _order_fragment("PO1", 9, "immediate"),
                _order_fragment("PO2", 10, "by_invoice"),
            ]
        ),
    ):
        with pytest.raises(BusinessLogicError):
            await svc.preview_pull_from_purchase_orders(1, [9, 10])


@pytest.mark.asyncio
async def test_preview_pull_rejects_empty_ids():
    svc = PurchaseInvoicePullService()
    with pytest.raises(Exception):
        await svc.preview_pull(1, source_type="payable", source_ids=[])