"""销售下推/取单可发量端到端（内存桩，不依赖数据库）。"""

from __future__ import annotations

import asyncio
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.utils import sales_order_push_qty as push_qty
from infra.exceptions.exceptions import BusinessLogicError


def _item(
    *,
    item_id: int,
    order_id: int = 1,
    material_id: int = 100,
    order_quantity: str = "10",
    delivered_quantity: str = "0",
    remaining_quantity: Optional[str] = None,
) -> SimpleNamespace:
    return SimpleNamespace(
        id=item_id,
        sales_order_id=order_id,
        material_id=material_id,
        order_quantity=Decimal(order_quantity),
        delivered_quantity=Decimal(delivered_quantity),
        remaining_quantity=Decimal(remaining_quantity) if remaining_quantity is not None else None,
    )


class _FakeQuery:
    def __init__(self, rows: List[Dict[str, Any]]):
        self._rows = rows
        self._filters: List[tuple] = []
        self._exclude: List[tuple] = []
        self._value_fields: tuple = ()
        self._flat = False

    def filter(self, **kwargs):
        self._filters.extend(kwargs.items())
        return self

    def exclude(self, **kwargs):
        self._exclude.extend(kwargs.items())
        return self

    def values(self, *fields):
        self._value_fields = fields
        return self

    def values_list(self, *fields, flat=False):
        self._value_fields = fields
        self._flat = flat
        return self

    async def all(self):
        return self._apply()

    def __await__(self):
        async def _run():
            return self._apply()

        return _run().__await__()

    def _match_row(self, row: Dict[str, Any]) -> bool:
        for key, val in self._filters:
            if key.endswith("__in"):
                field = key[:-4]
                if row.get(field) not in val:
                    return False
            elif key.endswith("__isnull"):
                field = key[:-8]
                is_null = row.get(field) is None
                if is_null != val:
                    return False
            elif key not in row:
                continue
            elif row.get(key) != val:
                return False
        for key, val in self._exclude:
            if key.endswith("__in"):
                field = key[:-4]
                if row.get(field) in val:
                    return False
        return True

    def _apply(self):
        matched = [r for r in self._rows if self._match_row(r)]
        if self._value_fields:
            out = []
            for r in matched:
                if len(self._value_fields) == 1 and self._flat:
                    out.append(r[self._value_fields[0]])
                elif len(self._value_fields) == 1:
                    out.append({self._value_fields[0]: r.get(self._value_fields[0])})
                else:
                    out.append({f: r.get(f) for f in self._value_fields})
            return out
        return matched


def _patch_orm(
    *,
    notices: Optional[List[Dict[str, Any]]] = None,
    notice_items: Optional[List[Dict[str, Any]]] = None,
    deliveries: Optional[List[Dict[str, Any]]] = None,
    delivery_items: Optional[List[Dict[str, Any]]] = None,
    so_items: Optional[List[Dict[str, Any]]] = None,
):
    notices = notices or []
    notice_items = notice_items or []
    deliveries = deliveries or []
    delivery_items = delivery_items or []
    if so_items is None:
        so_by_id: Dict[int, Dict[str, Any]] = {}
        notice_order = {int(n["id"]): int(n.get("sales_order_id") or 1) for n in notices if n.get("id")}
        for ni in notice_items:
            sid = int(ni.get("sales_order_item_id") or 0)
            if sid <= 0:
                continue
            oid = notice_order.get(int(ni.get("notice_id") or 0), 1)
            so_by_id[sid] = {"id": sid, "sales_order_id": oid}
        delivery_order = {
            int(d["id"]): int(d.get("sales_order_id") or 1) for d in deliveries if d.get("id")
        }
        for di in delivery_items:
            sid = int(di.get("sales_order_item_id") or 0)
            if sid <= 0:
                continue
            oid = delivery_order.get(int(di.get("delivery_id") or 0), 1)
            so_by_id.setdefault(sid, {"id": sid, "sales_order_id": oid})
        so_items = list(so_by_id.values())

    from contextlib import ExitStack

    stack = ExitStack()
    stack.enter_context(
        patch.multiple(
            push_qty,
            ShipmentNotice=SimpleNamespace(
                filter=lambda **kwargs: _FakeQuery(notices).filter(**kwargs)
            ),
            ShipmentNoticeItem=SimpleNamespace(
                filter=lambda **kwargs: _FakeQuery(notice_items).filter(**kwargs)
            ),
            SalesDelivery=SimpleNamespace(
                filter=lambda **kwargs: _FakeQuery(deliveries).filter(**kwargs)
            ),
            SalesDeliveryItem=SimpleNamespace(
                filter=lambda **kwargs: _FakeQuery(delivery_items).filter(**kwargs)
            ),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.models.sales_order_item.SalesOrderItem",
            SimpleNamespace(filter=lambda **kwargs: _FakeQuery(so_items).filter(**kwargs)),
        )
    )
    return stack


def test_compute_backorder_zero_remaining_not_fallback_to_order_qty():
    item = _item(item_id=1, order_quantity="10", remaining_quantity="0")
    assert push_qty.compute_backorder_qty(item) == Decimal("0")


def test_compute_pushable_qty_formula():
    assert push_qty.compute_pushable_qty(Decimal("10"), Decimal("3"), Decimal("2")) == Decimal("5")
    assert push_qty.compute_pushable_qty(Decimal("0"), Decimal("0"), Decimal("0")) == Decimal("0")


def test_apply_delivered_qty_delta_updates_remaining_and_status():
    item = _item(item_id=1, order_quantity="10", delivered_quantity="0", remaining_quantity="10")
    push_qty.apply_delivered_qty_delta(item, Decimal("10"))
    assert item.delivered_quantity == Decimal("10")
    assert item.remaining_quantity == Decimal("0")
    assert item.delivery_status == "已交货"
    push_qty.apply_delivered_qty_delta(item, Decimal("-4"))
    assert item.delivered_quantity == Decimal("6")
    assert item.remaining_quantity == Decimal("4")
    assert item.delivery_status == "部分交货"


def test_closed_delivery_occupies_even_if_remaining_not_written_back():
    async def _run():
        items = [_item(item_id=1, remaining_quantity="10", order_quantity="10")]
        deliveries = [{"id": 301, "sales_order_id": 1, "status": "已出库", "deleted_at": None}]
        delivery_items = [
            {
                "delivery_id": 301,
                "sales_order_item_id": 1,
                "material_id": 100,
                "delivery_quantity": Decimal("10"),
            },
        ]
        with _patch_orm(deliveries=deliveries, delivery_items=delivery_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable.get(1, Decimal("-1")) == Decimal("0")

    asyncio.run(_run())


def test_closed_delivery_and_written_remaining_do_not_double_count():
    async def _run():
        items = [
            _item(
                item_id=1,
                remaining_quantity="0",
                order_quantity="10",
                delivered_quantity="10",
            )
        ]
        deliveries = [{"id": 301, "sales_order_id": 1, "status": "已出库", "deleted_at": None}]
        delivery_items = [
            {
                "delivery_id": 301,
                "sales_order_item_id": 1,
                "material_id": 100,
                "delivery_quantity": Decimal("10"),
            },
        ]
        with _patch_orm(deliveries=deliveries, delivery_items=delivery_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable.get(1, Decimal("-1")) == Decimal("0")

    asyncio.run(_run())


def test_merged_delivery_occupies_secondary_sales_order_line():
    async def _run():
        items = [
            _item(item_id=11, order_id=1, remaining_quantity="3", order_quantity="3"),
            _item(item_id=22, order_id=2, remaining_quantity="10", order_quantity="10"),
        ]
        deliveries = [{"id": 301, "sales_order_id": 1, "status": "已出库", "deleted_at": None}]
        delivery_items = [
            {
                "delivery_id": 301,
                "sales_order_item_id": 11,
                "material_id": 100,
                "delivery_quantity": Decimal("3"),
            },
            {
                "delivery_id": 301,
                "sales_order_item_id": 22,
                "material_id": 100,
                "delivery_quantity": Decimal("10"),
            },
        ]
        with _patch_orm(deliveries=deliveries, delivery_items=delivery_items):
            pushable = await push_qty.batch_pushable_qty_by_order_item(1, items)
        assert pushable.get(1, {}).get(11) == Decimal("0")
        assert pushable.get(2, {}).get(22) == Decimal("0")

    asyncio.run(_run())


def test_second_notice_blocked_after_first_fills_backorder():
    async def _run():
        items = [_item(item_id=1, remaining_quantity="10")]
        notices = [{"id": 101, "sales_order_id": 1, "status": "待发货", "deleted_at": None}]
        notice_items = [
            {"notice_id": 101, "sales_order_item_id": 1, "notice_quantity": Decimal("10")},
        ]
        with _patch_orm(notices=notices, notice_items=notice_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable[1] == Decimal("0")

    asyncio.run(_run())


def test_same_material_two_lines_independent_occupancy():
    async def _run():
        items = [
            _item(item_id=1, material_id=100, remaining_quantity="5", order_quantity="5"),
            _item(item_id=2, material_id=100, remaining_quantity="8", order_quantity="8"),
        ]
        notices = [{"id": 201, "sales_order_id": 1, "status": "已通知", "deleted_at": None}]
        notice_items = [
            {"notice_id": 201, "sales_order_item_id": 1, "notice_quantity": Decimal("5")},
        ]
        with _patch_orm(notices=notices, notice_items=notice_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable[1] == Decimal("0")
        assert pushable[2] == Decimal("8")

    asyncio.run(_run())


def test_delivery_occupancy_by_order_line():
    async def _run():
        items = [_item(item_id=1, remaining_quantity="10")]
        deliveries = [{"id": 301, "sales_order_id": 1, "status": "待出库", "deleted_at": None}]
        delivery_items = [
            {
                "delivery_id": 301,
                "sales_order_item_id": 1,
                "material_id": 100,
                "delivery_quantity": Decimal("4"),
            },
        ]
        with _patch_orm(deliveries=deliveries, delivery_items=delivery_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable[1] == Decimal("6")

    asyncio.run(_run())


def test_soft_deleted_delivery_does_not_occupy_pushable_qty():
    async def _run():
        items = [_item(item_id=1, remaining_quantity="10")]
        deliveries = [
            {
                "id": 301,
                "sales_order_id": 1,
                "status": "待出库",
                "deleted_at": "2026-09-18T12:00:00",
            },
        ]
        delivery_items = [
            {
                "delivery_id": 301,
                "sales_order_item_id": 1,
                "material_id": 100,
                "delivery_quantity": Decimal("10"),
            },
        ]
        with _patch_orm(deliveries=deliveries, delivery_items=delivery_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable[1] == Decimal("10")

    asyncio.run(_run())


def test_soft_deleted_notice_does_not_occupy_pushable_qty():
    async def _run():
        items = [_item(item_id=1, remaining_quantity="10")]
        notices = [
            {
                "id": 101,
                "sales_order_id": 1,
                "status": "待发货",
                "deleted_at": "2026-09-18T12:00:00",
            },
        ]
        notice_items = [
            {"notice_id": 101, "sales_order_item_id": 1, "notice_quantity": Decimal("10")},
        ]
        with _patch_orm(notices=notices, notice_items=notice_items):
            pushable = await push_qty.get_pushable_qty_for_order_items(1, 1, items)
        assert pushable[1] == Decimal("10")

    asyncio.run(_run())


def test_pull_from_sales_order_rejects_zero_remaining():
    async def _run():
        from apps.kuaizhizao.services.warehouse_service import SalesDeliveryService

        order = SimpleNamespace(
            id=1,
            order_code="SO001",
            status="已审核",
            customer_id=1,
            customer_name="客户A",
            shipping_address="addr",
            shipping_method=None,
        )
        order_item = SimpleNamespace(
            id=1,
            material_id=100,
            material_code="M1",
            material_name="物料1",
            material_spec=None,
            material_unit="个",
            unit_price=Decimal("1"),
            remaining_quantity=Decimal("0"),
            order_quantity=Decimal("10"),
            delivered_quantity=Decimal("10"),
            is_gift=False,
            gift_ref_unit_price=None,
        )

        class _ItemQuery:
            async def all(self):
                return [order_item]

        svc = SalesDeliveryService()
        svc.business_config_service = SimpleNamespace(
            require_shipment_notice_before_delivery=AsyncMock(return_value=False),
        )
        with patch(
            "apps.kuaizhizao.models.sales_order.SalesOrder.get_or_none",
            new=AsyncMock(return_value=order),
        ), patch(
            "apps.kuaizhizao.models.sales_order_item.SalesOrderItem.filter",
            return_value=_ItemQuery(),
        ), patch(
            "apps.kuaizhizao.utils.sales_order_push_qty.get_pushable_qty_for_order_items",
            new=AsyncMock(return_value={1: Decimal("0")}),
        ), patch(
            "apps.kuaizhizao.utils.over_qty_tolerance.max_pushable_with_issue_tolerance",
            new=AsyncMock(return_value=(Decimal("0"), Decimal("0"))),
        ), patch(
            "apps.kuaizhizao.models.sales_delivery.SalesDelivery.filter",
            return_value=_FakeQuery([]),
        ), patch(
            "apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id",
            new=AsyncMock(return_value="主仓"),
        ):
            with pytest.raises(BusinessLogicError, match="没有可出库"):
                await svc.pull_from_sales_order(
                    tenant_id=1,
                    sales_order_id=1,
                    created_by=1,
                    warehouse_id=1,
                    warehouse_name="主仓",
                )

    asyncio.run(_run())


def test_batch_orders_with_pushable_qty_excludes_fully_delivered():
    async def _run():
        items = [_item(item_id=1, remaining_quantity="0", order_quantity="10")]
        deliveries = [{"id": 301, "sales_order_id": 1, "status": "已出库", "deleted_at": None}]
        delivery_items = [
            {
                "delivery_id": 301,
                "sales_order_item_id": 1,
                "material_id": 100,
                "delivery_quantity": Decimal("10"),
            },
        ]
        with _patch_orm(deliveries=deliveries, delivery_items=delivery_items):
            ids = await push_qty.batch_orders_with_pushable_qty(1, items)
        assert 1 not in ids

    asyncio.run(_run())
