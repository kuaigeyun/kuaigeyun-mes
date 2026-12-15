"""销售历史成交价：含税价类行 unit_price 须剥税后再参与取价乘回。"""

from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest

from apps.kuaizhizao.services.partner_material_price_trend_service import (
    PartnerMaterialPriceTrendService,
)


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def order_by(self, *_args, **_kwargs):
        return self

    def limit(self, *_args, **_kwargs):
        return self

    async def all(self):
        return self._rows


@pytest.mark.asyncio
async def test_sales_recent_tax_inclusive_line_strips_to_exclusive():
    order = MagicMock()
    order.id = 10
    order.order_date = "2026-11-01"
    order.price_type = "tax_inclusive"

    item = MagicMock()
    item.sales_order_id = 10
    item.unit_price = Decimal("100")
    item.tax_rate = Decimal("13")
    item.is_gift = False

    with (
        patch(
            "apps.kuaizhizao.services.partner_material_price_trend_service.SalesOrder.filter",
            return_value=_FakeQuery([order]),
        ),
        patch(
            "apps.kuaizhizao.services.partner_material_price_trend_service.SalesOrderItem.filter",
            return_value=_FakeQuery([item]),
        ),
    ):
        excl, tax = await PartnerMaterialPriceTrendService().get_latest_sales_exclusive_unit_price(
            tenant_id=1,
            material_id=5,
            customer_id=9,
        )

    assert tax == Decimal("13")
    assert excl == Decimal("88.495575")