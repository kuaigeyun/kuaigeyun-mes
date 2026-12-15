"""采购入库取单明细：可开票/本次开票须为价税合计，与表头一致。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest


@pytest.fixture(autouse=True)
def _noop_detail_invoice_occupancy_sync():
    with patch(
        "apps.kuaizhizao.finance.services.purchase_invoice_detail_occupancy.ensure_receipt_detail_invoice_occupancy_qty",
        new=AsyncMock(),
    ):
        yield

from apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines import (
    _compose_purchase_receipt_finance_detail_lines,
    _derive_max_push_quantity,
    build_purchase_receipt_finance_detail_lines,
)


@pytest.mark.asyncio
async def test_receipt_detail_lines_max_push_is_line_gross():
    receipt = SimpleNamespace(id=1, tax_rate=Decimal("13"), receipt_code="RK-001")
    # 入库行税率必填且落库非空：结算只认行上税率，不再回查订单行 / 入库单头
    item = SimpleNamespace(
        id=10,
        invoice_receipt_complete=False,
        material_code="M1",
        material_name="刀",
        material_spec=None,
        material_unit="EA",
        receipt_quantity=Decimal("10"),
        unit_price=Decimal("176.99"),
        total_amount=Decimal("1769.91"),
        tax_rate=Decimal("13"),
        purchase_order_item_id=None,
    )

    with patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines._purchase_receipt_line_gross_by_item_id",
        new=AsyncMock(
            return_value=(
                receipt,
                [item],
                {10: Decimal("1769.91")},
                {10: Decimal("2000.00")},
                {},
            )
        ),
    ), patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines.PurchaseReceiptLineFinanceOccupancyService"
    ) as mock_svc_cls:
        mock_svc_cls.return_value._sum_occupied_by_item = AsyncMock(return_value={})
        mock_svc_cls.return_value._sum_occupied_qty_by_item = AsyncMock(return_value={})

        lines = await build_purchase_receipt_finance_detail_lines(1, 1, "invoice")

    assert len(lines) == 1
    row = lines[0]
    assert row["amount"] == pytest.approx(1769.91)
    assert row["tax_amount"] == pytest.approx(230.09, abs=0.02)
    assert row["max_push_amount"] == pytest.approx(2000.0)
    assert row["max_push_quantity"] == pytest.approx(10.0)
    assert row["source_doc_code"] == "RK-001"
    assert row["gross_amount"] == pytest.approx(2000.0)


@pytest.mark.asyncio
async def test_receipt_detail_lines_omit_fully_invoiced_line():
    receipt = SimpleNamespace(id=1, tax_rate=Decimal("13"), receipt_code="RK-001")
    open_item = SimpleNamespace(
        id=10,
        invoice_receipt_complete=False,
        material_code="M1",
        material_name="未开完",
        material_spec=None,
        material_unit="EA",
        receipt_quantity=Decimal("1"),
        unit_price=Decimal("100"),
        total_amount=Decimal("100"),
        tax_rate=Decimal("13"),
        purchase_order_item_id=None,
    )
    closed_item = SimpleNamespace(
        id=11,
        invoice_receipt_complete=False,
        material_code="M2",
        material_name="已开完",
        material_spec=None,
        material_unit="EA",
        receipt_quantity=Decimal("1"),
        unit_price=Decimal("10"),
        total_amount=Decimal("10"),
        tax_rate=Decimal("13"),
        purchase_order_item_id=None,
    )

    with patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines._purchase_receipt_line_gross_by_item_id",
        new=AsyncMock(
            return_value=(
                receipt,
                [closed_item, open_item],
                {11: Decimal("10"), 10: Decimal("100")},
                {11: Decimal("11.30"), 10: Decimal("113")},
                {},
            )
        ),
    ), patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines.PurchaseReceiptLineFinanceOccupancyService"
    ) as mock_svc_cls:
        mock_svc_cls.return_value._sum_occupied_by_item = AsyncMock(
            return_value={11: Decimal("11.30")}
        )
        mock_svc_cls.return_value._sum_occupied_qty_by_item = AsyncMock(return_value={})
        lines = await build_purchase_receipt_finance_detail_lines(1, 1, "invoice")

    assert [row["purchase_receipt_item_id"] for row in lines] == [10]


@pytest.mark.asyncio
async def test_receipt_detail_lines_expose_invoiced_quantity_from_occupancy():
    receipt = SimpleNamespace(id=1, tax_rate=Decimal("13"), receipt_code="RK-002")
    item = SimpleNamespace(
        id=20,
        invoice_receipt_complete=False,
        material_code="M1",
        material_name="料",
        material_spec=None,
        material_unit="EA",
        receipt_quantity=Decimal("11"),
        unit_price=Decimal("66"),
        total_amount=Decimal("726"),
        tax_rate=Decimal("13"),
        purchase_order_item_id=None,
    )

    with patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines._purchase_receipt_line_gross_by_item_id",
        new=AsyncMock(
            return_value=(
                receipt,
                [item],
                {20: Decimal("726")},
                {20: Decimal("820.38")},
                {},
            )
        ),
    ), patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines.PurchaseReceiptLineFinanceOccupancyService"
    ) as mock_svc_cls:
        mock_svc_cls.return_value._sum_occupied_by_item = AsyncMock(
            return_value={20: Decimal("141.38")}
        )
        mock_svc_cls.return_value._sum_occupied_qty_by_item = AsyncMock(
            return_value={20: Decimal("2")}
        )

        lines = await build_purchase_receipt_finance_detail_lines(1, 1, "invoice")

    assert len(lines) == 1
    assert lines[0]["invoiced_quantity"] == pytest.approx(2.0)
    assert lines[0]["max_push_quantity"] == pytest.approx(9.0)


@pytest.mark.asyncio
async def test_build_slices_uses_submitted_quantity_not_amount_ratio():
    from apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines import (
        build_slices_from_pull_receipt_line_selections,
    )

    with patch(
        "apps.kuaizhizao.finance.services.purchase_receipt_finance_pull_lines.build_purchase_receipt_finance_detail_lines",
        new=AsyncMock(
            return_value=[
                {"purchase_receipt_item_id": 99, "max_push_amount": 180.0},
            ]
        ),
    ), patch(
        "apps.kuaizhizao.models.purchase_receipt_item.PurchaseReceiptItem.filter",
    ) as mock_filter, patch(
        "apps.kuaizhizao.models.purchase_receipt_item.PurchaseReceiptItem.get_or_none",
        new=AsyncMock(
            return_value=SimpleNamespace(
                unit_price=Decimal("50.89"),
                receipt_quantity=Decimal("3"),
            )
        ),
    ):
        mock_filter.return_value.values_list = AsyncMock(return_value=[99])
        slices = await build_slices_from_pull_receipt_line_selections(
            1,
            2,
            "invoice",
            [
                {
                    "purchase_receipt_item_id": 99,
                    "amount": Decimal("115"),
                    "quantity": Decimal("2"),
                }
            ],
            header_amount=Decimal("115"),
        )
    assert slices == [(99, Decimal("2.0000"), Decimal("115.00"))]


def test_derive_max_push_quantity_is_line_qty_minus_invoiced_not_amount_ratio():
    qty = _derive_max_push_quantity(
        Decimal("1000"),
        Decimal("108"),
        Decimal("10"),
        invoiced_qty=Decimal("9"),
    )
    assert qty == Decimal("1.0000")

    full_remain = _derive_max_push_quantity(
        Decimal("600"),
        Decimal("108"),
        Decimal("10"),
        invoiced_qty=Decimal("0"),
    )
    assert full_remain == Decimal("10.0000")


def test_completed_receipt_line_stays_in_occupancy_rebuild_cap():
    receipt = SimpleNamespace(id=1, tax_rate=Decimal("0"), receipt_code="CGSD")
    item = SimpleNamespace(
        id=1024,
        invoice_receipt_complete=True,
        material_code="0306010205",
        material_name="文件夹",
        material_spec=None,
        material_unit="个",
        receipt_quantity=Decimal("10"),
        unit_price=Decimal("0.965"),
        tax_rate=Decimal("0"),
        purchase_order_item_id=None,
        aux_quantity=None,
        warehouse_name="",
        location_code="",
        batch_number="",
    )
    hidden = _compose_purchase_receipt_finance_detail_lines(
        receipt,
        1,
        [item],
        {1024: Decimal("9.65")},
        {1024: Decimal("9.65")},
        {},
        {},
        {},
    )
    assert hidden == []
    kept = _compose_purchase_receipt_finance_detail_lines(
        receipt,
        1,
        [item],
        {1024: Decimal("9.65")},
        {1024: Decimal("9.65")},
        {},
        {},
        {},
        include_completed=True,
    )
    assert kept[0]["max_push_amount"] == pytest.approx(9.65)

