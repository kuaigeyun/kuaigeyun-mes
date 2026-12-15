"""出货检验单的关联推导：发货通知单 / 销售出库单的下游有它，它自己带上游。

检验单建单时不写关联表，只在自己的来源字段上回链（shipment_notice_id / source_type+source_id / sales_order_id）。
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.services.document_relation_service import (
    DOCUMENT_RELATION_STRATEGIES,
    DocumentRelationService,
)

SVC = "apps.kuaizhizao.services.document_relation_service"
NOTICES_OF_DELIVERY = (
    "apps.kuaizhizao.services.inspection_policy_service._shipment_notice_ids_for_sales_delivery"
)

NOTICE = SimpleNamespace(
    id=225, notice_code="FH202612080002", status="已通知", sales_delivery_id=301, created_at=None
)
DELIVERY = SimpleNamespace(
    id=301, delivery_code="XSFH202612080004", status="已出库", created_at=None
)
ORDER = SimpleNamespace(id=1465, order_code="XS202612080002", status="AUDITED", created_at=None)
OQC = SimpleNamespace(
    id=77,
    inspection_code="OQC202612080003",
    status="待检验",
    source_type="sales_delivery",
    source_id=301,
    shipment_notice_id=225,
    sales_order_id=1465,
)


class _Query:
    """链式查询桩：记下 filter 条件，await 返回给定行。"""

    def __init__(self, rows):
        self._rows = rows
        self.filters: list[dict] = []

    def filter(self, *_args, **_kwargs):
        self.filters.append((_args, _kwargs))
        return self

    def order_by(self, *_args):
        return self

    def limit(self, _n):
        return self

    def values_list(self, *_args, **_kwargs):
        return self

    def __await__(self):
        async def _coro():
            return self._rows

        return _coro().__await__()


def _patched(model: str, rows=None):
    return patch(f"{SVC}.{model}.filter", return_value=_Query(rows or []))


@pytest.mark.asyncio
async def test_shipment_notice_downstream_lists_delivery_and_oqc():
    oqc_query = _Query([OQC])
    with (
        patch(f"{SVC}.ShipmentNotice.get_or_none", new=AsyncMock(return_value=NOTICE)),
        patch(f"{SVC}.SalesDelivery.get_or_none", new=AsyncMock(return_value=DELIVERY)),
        patch(f"{SVC}.OQCInspection.filter", return_value=oqc_query),
    ):
        rows = await DocumentRelationService()._get_shipment_notice_downstream(1, 225)
    assert [r["document_type"] for r in rows] == ["sales_delivery", "oqc_inspection"]
    assert rows[1]["document_code"] == "OQC202612080003"
    assert len(oqc_query.filters) == 1


@pytest.mark.asyncio
async def test_shipment_notice_without_delivery_still_lists_oqc():
    """还没通知仓库（没有出库单）的发货通知单：已做的出货检验照样要出来"""
    pending_notice = SimpleNamespace(
        id=225, notice_code="FH202612080002", status="待发货", sales_delivery_id=None, created_at=None
    )
    with (
        patch(f"{SVC}.ShipmentNotice.get_or_none", new=AsyncMock(return_value=pending_notice)),
        patch(f"{SVC}.SalesDelivery.get_or_none", new=AsyncMock(return_value=DELIVERY)) as delivery_lookup,
        patch(f"{SVC}.OQCInspection.filter", return_value=_Query([OQC])),
    ):
        rows = await DocumentRelationService()._get_shipment_notice_downstream(1, 225)
    delivery_lookup.assert_not_awaited()
    assert [r["document_type"] for r in rows] == ["oqc_inspection"]


@pytest.mark.asyncio
async def test_sales_delivery_downstream_lists_oqc_without_finance():
    """出库单的下游不只财务：财务未启用时送货单 / 退货单 / 出货检验单照常推导"""
    oqc_query = _Query([OQC])
    service = DocumentRelationService()
    with (
        patch(f"{SVC}._finance_orm_ok", return_value=False),
        _patched("DeliveryNotice"),
        _patched("SalesDeliveryItem"),
        _patched("SalesReturn"),
        patch(NOTICES_OF_DELIVERY, new=AsyncMock(return_value=[225])),
        patch(f"{SVC}.OQCInspection.filter", return_value=oqc_query),
        patch.object(service, "_freight_orders_for_source", new=AsyncMock(return_value=[])),
        patch.object(service, "_after_sales_for_sales_delivery", new=AsyncMock(return_value=[])),
    ):
        rows = await service._get_sales_delivery_downstream(1, 301)
    assert [r["document_type"] for r in rows] == ["oqc_inspection"]
    assert len(oqc_query.filters) == 1


@pytest.mark.asyncio
async def test_oqc_lookup_without_source_queries_nothing():
    with patch(f"{SVC}.OQCInspection.filter", return_value=_Query([OQC])) as oqc_filter:
        rows = await DocumentRelationService()._oqc_for_source(1)
    oqc_filter.assert_not_called()
    assert rows == []


@pytest.mark.asyncio
async def test_oqc_upstream_lists_delivery_notice_and_order():
    with (
        patch(f"{SVC}.OQCInspection.get_or_none", new=AsyncMock(return_value=OQC)),
        patch(f"{SVC}.SalesDelivery.get_or_none", new=AsyncMock(return_value=DELIVERY)),
        patch(f"{SVC}.ShipmentNotice.get_or_none", new=AsyncMock(return_value=NOTICE)),
        patch(f"{SVC}.SalesOrder.get_or_none", new=AsyncMock(return_value=ORDER)),
    ):
        rows = await DocumentRelationService()._get_oqc_upstream(1, 77)
    assert [r["document_type"] for r in rows] == ["sales_delivery", "shipment_notice", "sales_order"]
    assert [r["document_code"] for r in rows] == ["XSFH202612080004", "FH202612080002", "XS202612080002"]


@pytest.mark.asyncio
async def test_oqc_created_from_notice_has_no_delivery_upstream():
    from_notice = SimpleNamespace(
        id=78,
        inspection_code="OQC202612080004",
        status="待检验",
        source_type="shipment_notice",
        source_id=225,
        shipment_notice_id=225,
        sales_order_id=1465,
    )
    with (
        patch(f"{SVC}.OQCInspection.get_or_none", new=AsyncMock(return_value=from_notice)),
        patch(f"{SVC}.SalesDelivery.get_or_none", new=AsyncMock(return_value=DELIVERY)) as delivery_lookup,
        patch(f"{SVC}.ShipmentNotice.get_or_none", new=AsyncMock(return_value=NOTICE)),
        patch(f"{SVC}.SalesOrder.get_or_none", new=AsyncMock(return_value=ORDER)),
    ):
        rows = await DocumentRelationService()._get_oqc_upstream(1, 78)
    delivery_lookup.assert_not_awaited()
    assert [r["document_type"] for r in rows] == ["shipment_notice", "sales_order"]


def test_oqc_strategy_registered():
    assert "oqc_inspection" in DOCUMENT_RELATION_STRATEGIES
