"""应付开票占用：行上限是价税合计；明细收票的范围校验按应付占用行。

占用金额（应付 / 收票 / 付款）都是价税合计。入库行 total_amount 是未税金额，
联调库 58 条应付占用行里 6 条带税行全部会被未税上限误拦成「超过行可收票余量」。
明细收票先把本票的收票占用按发票明细记好，随后范围校验若还拿「扣减已开票后的可开票行」当应付范围，
本票刚开过的行已被扣光，必然报「不在所选应付单可开票范围内」。
"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest

from apps.kuaizhizao.finance.models.payable import Payable
from apps.kuaizhizao.finance.models.purchase_invoice import PurchaseInvoice
from apps.kuaizhizao.finance.models.purchase_receipt_line_finance_occupancy import (
    PurchaseReceiptLineFinanceOccupancy,
)
from apps.kuaizhizao.finance.services import purchase_receipt_line_finance_occupancy_service as occ_mod
from apps.kuaizhizao.finance.services import purchase_receipt_finance_pull_lines as pull_lines_mod
from apps.kuaizhizao.finance.services.purchase_invoice_pull_service import PurchaseInvoicePullService
from apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service import (
    PurchaseReceiptLineFinanceOccupancyService,
)
from apps.kuaizhizao.models.purchase_receipt_item import PurchaseReceiptItem
from infra.exceptions.exceptions import BusinessLogicError

pytestmark = pytest.mark.asyncio

OCC_MOD = "apps.kuaizhizao.finance.services.purchase_receipt_line_finance_occupancy_service"
LINES_MOD = "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines"
TENANT = 1
RECEIPT_ID = 654
# 联调库入库单 654：两行都是 13%，未税 176.99 / 88.50，价税合计 200 / 100
GROSS_CAPS = {854: Decimal("200.00"), 855: Decimal("100.00")}
RECEIPT_ITEMS = [
    SimpleNamespace(id=854, receipt_id=RECEIPT_ID, total_amount=Decimal("176.990000"), receipt_quantity=Decimal("2"), unit_price=Decimal("88.5")),
    SimpleNamespace(id=855, receipt_id=RECEIPT_ID, total_amount=Decimal("88.500000"), receipt_quantity=Decimal("2"), unit_price=Decimal("44.25")),
]
PAYABLE_ROWS = [
    SimpleNamespace(id=220, purchase_receipt_item_id=854, amount=Decimal("200.0000"), quantity=Decimal("2.0000")),
    SimpleNamespace(id=221, purchase_receipt_item_id=855, amount=Decimal("100.0000"), quantity=Decimal("2.0000")),
]


def _query(**returns):
    """Model.filter(...) 链式替身：all / values_list / count / update 各自返回给定值。"""
    q = SimpleNamespace()
    q.all = AsyncMock(return_value=returns.get("all", []))
    q.values_list = AsyncMock(return_value=returns.get("values_list", []))
    q.count = AsyncMock(return_value=returns.get("count", 0))
    q.update = AsyncMock(return_value=returns.get("update", 1))
    q.order_by = Mock(return_value=q)
    return q


def _receipt_source_payable():
    return SimpleNamespace(id=220, source_type="purchase_receipt", source_id=RECEIPT_ID, payable_code="PY202611270002")


@pytest.fixture
def payable_from_receipt():
    with patch.object(Payable, "get_or_none", new=AsyncMock(return_value=_receipt_source_payable())), patch(
        f"{LINES_MOD}.resolve_purchase_receipt_id_from_payable", new=Mock(return_value=RECEIPT_ID)
    ):
        yield


async def test_invoice_from_payable_uses_line_gross_as_cap(payable_from_receipt):
    """应付占用行 200 / 100（价税合计）对上行未税 176.99 / 88.50：按价税合计放行，逐行原样占用。"""
    explicit = AsyncMock()
    with patch.object(PurchaseReceiptLineFinanceOccupancy, "filter", new=Mock(return_value=_query(all=PAYABLE_ROWS))), patch.object(
        PurchaseReceiptItem, "filter", new=Mock(return_value=_query(all=RECEIPT_ITEMS))
    ), patch(f"{OCC_MOD}._line_gross_caps_for_receipt", new=AsyncMock(return_value=GROSS_CAPS)), patch.object(
        PurchaseReceiptLineFinanceOccupancyService, "_sum_occupied_by_item", new=AsyncMock(return_value={})
    ), patch.object(
        PurchaseReceiptLineFinanceOccupancyService, "_sum_occupied_qty_by_item", new=AsyncMock(return_value={})
    ), patch.object(PurchaseReceiptLineFinanceOccupancyService, "record_receipt_finance_occupancy_explicit", new=explicit):
        await PurchaseReceiptLineFinanceOccupancyService().record_invoice_from_payable_to_receipt_lines(
            TENANT, 220, 99, Decimal("300"), created_by=1
        )

    explicit.assert_awaited_once()
    kwargs = explicit.await_args.kwargs
    assert kwargs["occupancy_kind"] == "invoice" and kwargs["target_doc_id"] == 99
    assert [(sid, amt) for sid, _, amt in kwargs["slices"]] == [(854, Decimal("200.00")), (855, Decimal("100.00"))]


async def test_invoice_from_payable_still_rejects_slice_over_line_gross(payable_from_receipt):
    """上限换成价税合计后，超过行价税合计的占用仍被拦。"""
    rows = [SimpleNamespace(id=220, purchase_receipt_item_id=854, amount=Decimal("230.0000"), quantity=Decimal("2.0000"))]
    with patch.object(PurchaseReceiptLineFinanceOccupancy, "filter", new=Mock(return_value=_query(all=rows))), patch.object(
        PurchaseReceiptItem, "filter", new=Mock(return_value=_query(all=RECEIPT_ITEMS))
    ), patch(f"{OCC_MOD}._line_gross_caps_for_receipt", new=AsyncMock(return_value=GROSS_CAPS)), patch.object(
        PurchaseReceiptLineFinanceOccupancyService, "_sum_occupied_by_item", new=AsyncMock(return_value={})
    ), patch.object(
        PurchaseReceiptLineFinanceOccupancyService, "_sum_occupied_qty_by_item", new=AsyncMock(return_value={})
    ):
        with pytest.raises(BusinessLogicError, match="超过行可收票余量"):
            await PurchaseReceiptLineFinanceOccupancyService().record_invoice_from_payable_to_receipt_lines(
                TENANT, 220, 99, Decimal("230"), created_by=1
            )


async def test_fifo_slices_default_cap_is_line_gross():
    """不传行上限时 FIFO 按价税合计分摊：带税行 200 能整行占满（未税上限 176.99 会报金额不足）。"""
    svc = PurchaseReceiptLineFinanceOccupancyService()
    with patch.object(PurchaseReceiptItem, "filter", new=Mock(return_value=_query(all=RECEIPT_ITEMS))), patch(
        f"{OCC_MOD}._line_gross_caps_for_receipt", new=AsyncMock(return_value=GROSS_CAPS)
    ), patch.object(svc, "_sum_occupied_by_item", new=AsyncMock(return_value={})), patch.object(
        svc, "_sum_occupied_qty_by_item", new=AsyncMock(return_value={})
    ):
        slices = await svc._fifo_slices(TENANT, RECEIPT_ID, Decimal("300"), "payable")
    assert [(sid, amt) for sid, _, amt in slices] == [(854, Decimal("200.00")), (855, Decimal("100.00"))]
    assert [qty for _, qty, _ in slices] == [Decimal("2.0000"), Decimal("2.0000")]


async def test_fifo_slices_still_rejects_amount_over_lines_gross():
    svc = PurchaseReceiptLineFinanceOccupancyService()
    with patch.object(PurchaseReceiptItem, "filter", new=Mock(return_value=_query(all=RECEIPT_ITEMS))), patch(
        f"{OCC_MOD}._line_gross_caps_for_receipt", new=AsyncMock(return_value=GROSS_CAPS)
    ), patch.object(svc, "_sum_occupied_by_item", new=AsyncMock(return_value={})), patch.object(
        svc, "_sum_occupied_qty_by_item", new=AsyncMock(return_value={})
    ):
        with pytest.raises(BusinessLogicError, match="金额不足"):
            await svc._fifo_slices(TENANT, RECEIPT_ID, Decimal("320"), "payable")


async def test_list_payable_occupied_item_ids_prefers_occupancy_rows():
    values = _query(values_list=[854, 855])
    receipt_items = _query(values_list=[854, 855, 856])
    with patch.object(Payable, "get_or_none", new=AsyncMock(return_value=_receipt_source_payable())), patch.object(
        PurchaseReceiptLineFinanceOccupancy, "filter", new=Mock(return_value=values)
    ), patch.object(PurchaseReceiptItem, "filter", new=Mock(return_value=receipt_items)), patch(
        f"{LINES_MOD}.resolve_purchase_receipt_id_from_payable", new=Mock(return_value=RECEIPT_ID)
    ):
        out = await pull_lines_mod.list_payable_occupied_receipt_item_ids(TENANT, 220)
    assert out == [854, 855]
    receipt_items.values_list.assert_not_awaited()


async def test_list_payable_occupied_item_ids_whole_receipt_without_occupancy_rows():
    """没有应付占用行的旧应付（整单立账）：范围 = 来源入库单的全部行。"""
    with patch.object(Payable, "get_or_none", new=AsyncMock(return_value=_receipt_source_payable())), patch.object(
        PurchaseReceiptLineFinanceOccupancy, "filter", new=Mock(return_value=_query(values_list=[]))
    ), patch.object(
        PurchaseReceiptItem, "filter", new=Mock(return_value=_query(values_list=[854, 855, 856]))
    ), patch(f"{LINES_MOD}.resolve_purchase_receipt_id_from_payable", new=Mock(return_value=RECEIPT_ID)):
        out = await pull_lines_mod.list_payable_occupied_receipt_item_ids(TENANT, 220)
    assert out == [854, 855, 856]


def _selected_lines():
    return [
        SimpleNamespace(purchase_receipt_item_id=854, amount=Decimal("200.00"), quantity=Decimal("2")),
        SimpleNamespace(purchase_receipt_item_id=855, amount=Decimal("100.00"), quantity=Decimal("2")),
    ]


async def test_detail_invoice_range_check_uses_payable_occupancy_rows():
    """明细收票：可开票行里已不含本票开过的行，范围校验仍按应付占用行放行；收票占用不重复记。"""
    svc = PurchaseInvoicePullService()
    record_invoice = AsyncMock()
    relation = AsyncMock()
    payable_query = _query()
    with patch.object(PurchaseInvoice, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=99, invoice_code="PI1"))), patch(
        f"{LINES_MOD}.build_invoice_detail_lines_from_payable", new=AsyncMock(return_value=(RECEIPT_ID, []))
    ), patch(
        f"{LINES_MOD}.list_payable_occupied_receipt_item_ids", new=AsyncMock(return_value=[854, 855])
    ) as occupied_ids, patch(f"{OCC_MOD}.record_purchase_receipt_invoice_from_payable", new=record_invoice), patch.object(
        Payable, "filter", new=Mock(return_value=payable_query)
    ), patch.object(
        Payable, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=220, payable_code="PY202611270002"))
    ), patch.object(svc, "create_pull_relation", new=relation):
        await svc.record_multi_payable_invoice_side_effects(
            TENANT, [220], 99, Decimal("300"),
            pull_receipt_lines=_selected_lines(), invoice_number="INV-1", created_by=1, skip_receipt_occupancy=True,
        )

    occupied_ids.assert_awaited_once_with(TENANT, 220)
    record_invoice.assert_not_awaited()
    assert payable_query.update.await_args.kwargs["invoice_received"] is True
    assert payable_query.update.await_args.kwargs["invoice_number"] == "INV-1"
    relation.assert_awaited_once()
    assert relation.await_args.kwargs["allocated_amount"] == Decimal("300.00")


async def test_detail_invoice_range_check_rejects_line_outside_payable():
    svc = PurchaseInvoicePullService()
    with patch.object(PurchaseInvoice, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=99, invoice_code="PI1"))), patch(
        f"{LINES_MOD}.list_payable_occupied_receipt_item_ids", new=AsyncMock(return_value=[854])
    ), patch.object(Payable, "filter", new=Mock(return_value=_query())), patch.object(
        Payable, "get_or_none", new=AsyncMock(return_value=None)
    ):
        with pytest.raises(BusinessLogicError, match="不在所选应付单可开票范围内"):
            await svc.record_multi_payable_invoice_side_effects(
                TENANT, [220], 99, Decimal("300"),
                pull_receipt_lines=_selected_lines(), created_by=1, skip_receipt_occupancy=True,
            )


async def test_summary_invoice_range_check_still_uses_invoiceable_lines():
    """汇总收票还没记占用：范围仍按扣减已开票后的可开票行。"""
    svc = PurchaseInvoicePullService()
    record_invoice = AsyncMock()
    payable_query = _query()
    with patch.object(PurchaseInvoice, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=99, invoice_code="PI1"))), patch(
        f"{LINES_MOD}.build_invoice_detail_lines_from_payable",
        new=AsyncMock(return_value=(RECEIPT_ID, [{"purchase_receipt_item_id": 854}, {"purchase_receipt_item_id": 855}])),
    ), patch(
        f"{LINES_MOD}.list_payable_occupied_receipt_item_ids", new=AsyncMock(return_value=[854, 855])
    ) as occupied_ids, patch(f"{OCC_MOD}.record_purchase_receipt_invoice_from_payable", new=record_invoice), patch.object(
        Payable, "filter", new=Mock(return_value=payable_query)
    ), patch.object(
        Payable, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=220, payable_code="PY202611270002"))
    ), patch.object(svc, "create_pull_relation", new=AsyncMock()):
        await svc.record_multi_payable_invoice_side_effects(
            TENANT, [220], 99, Decimal("300"), pull_receipt_lines=_selected_lines(), created_by=1,
        )

    occupied_ids.assert_not_awaited()
    record_invoice.assert_awaited_once()
    assert record_invoice.await_args.args[1] == 220


async def test_payable_occupancy_without_line_selection_leaves_cap_to_service():
    """立应付不指定行：不再靠调用方开关决定上限口径，行上限统一在占用服务里取价税合计。"""
    fifo = AsyncMock()
    with patch(f"{OCC_MOD}.PurchaseReceiptLineFinanceOccupancyService") as svc_cls:
        svc_cls.return_value.record_receipt_finance_occupancy = fifo
        await occ_mod.record_purchase_receipt_payable_occupancy(TENANT, RECEIPT_ID, 220, Decimal("300"), created_by=1)
    fifo.assert_awaited_once()
    assert "line_amount_caps" not in fifo.await_args.kwargs
