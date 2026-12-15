"""采购申请的关联推导：申请行回链的需求计算所属的销售订单 / 销售预测直接出现在申请的上游。

需求计算、工单与下游的采购订单 / 询价单由关联表给出；这里只测业务推导补充的那一段，
以及它复用的「需求计算来源」批量解析（需求计算页自己的上游）。
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

import pytest

from apps.kuaizhizao.services.document_relation_service import (
    DOCUMENT_RELATION_STRATEGIES,
    DocumentRelationService,
)

SVC = "apps.kuaizhizao.services.document_relation_service"
REQ_ITEM = "apps.kuaizhizao.models.purchase_requisition.PurchaseRequisitionItem.filter"
DC_ITEM = "apps.kuaizhizao.models.demand_computation_item.DemandComputationItem.filter"

ORDER = SimpleNamespace(id=1465, order_code="XS202612080002", status="AUDITED", created_at=None)
FORECAST = SimpleNamespace(
    id=13, forecast_code="YC202612090001", forecast_name="华东区", status="APPROVED", created_at=None
)


class _Query:
    """链式查询桩：await 或 .all() 都返回给定行。"""

    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self

    def __await__(self):
        async def _coro():
            return self._rows

        return _coro().__await__()


def _demand(demand_id, source_type, source_id, demand_type=""):
    return SimpleNamespace(
        id=demand_id,
        demand_code=f"XQ{demand_id}",
        demand_name=None,
        status="confirmed",
        created_at=None,
        source_type=source_type,
        source_id=source_id,
        demand_type=demand_type,
    )


def _patch_models(*, req_items, dc_items, computations, demands, orders=(), forecasts=()):
    return (
        patch(REQ_ITEM, return_value=_Query(req_items)),
        patch(DC_ITEM, return_value=_Query(dc_items)),
        patch(f"{SVC}.DemandComputation.filter", return_value=_Query(computations)),
        patch(f"{SVC}.Demand.filter", return_value=_Query(demands)),
        patch(f"{SVC}.SalesOrder.filter", return_value=_Query(list(orders))),
        patch(f"{SVC}.SalesForecast.filter", return_value=_Query(list(forecasts))),
    )


@pytest.mark.asyncio
async def test_requisition_lists_sales_order_of_its_computations():
    """两次计算服务同一张销售订单：申请上游只出一条销售订单"""
    patches = _patch_models(
        req_items=[
            SimpleNamespace(id=1, demand_computation_item_id=9001),
            SimpleNamespace(id=2, demand_computation_item_id=9002),
            SimpleNamespace(id=3, demand_computation_item_id=None),  # 手工加的行
        ],
        dc_items=[
            SimpleNamespace(id=9001, computation_id=331),
            SimpleNamespace(id=9002, computation_id=332),
        ],
        computations=[
            SimpleNamespace(id=332, demand_id=21),
            SimpleNamespace(id=331, demand_id=20),
        ],
        demands=[_demand(20, "sales_order", 1465), _demand(21, "sales_order", 1465)],
        orders=[ORDER],
    )
    with patches[0] as req_item_filter, patches[1] as dc_item_filter:
        with patches[2], patches[3], patches[4] as order_filter, patches[5] as forecast_filter:
            rows = await DocumentRelationService()._get_purchase_requisition_upstream(1, 211)
    assert [(r["document_type"], r["document_id"], r["document_code"]) for r in rows] == [
        ("sales_order", 1465, "XS202612080002")
    ]
    # 只按申请行回链取数：需求计算明细一次、计算一次、需求一次、销售订单一次
    assert len(dc_item_filter.call_args_list) == 1
    assert order_filter.call_args.kwargs["id__in"] == [1465]
    forecast_filter.assert_not_called()
    assert len(req_item_filter.call_args_list) == 1


@pytest.mark.asyncio
async def test_requisition_mixing_order_and_forecast_computations():
    """合并请购的两个来源：销售订单与销售预测各出一条，查询次数不随张数变"""
    patches = _patch_models(
        req_items=[SimpleNamespace(id=1, demand_computation_item_id=9001), SimpleNamespace(id=2, demand_computation_item_id=9002)],
        dc_items=[SimpleNamespace(id=9001, computation_id=331), SimpleNamespace(id=9002, computation_id=332)],
        computations=[SimpleNamespace(id=331, demand_id=20), SimpleNamespace(id=332, demand_id=22)],
        demands=[_demand(20, "sales_order", 1465), _demand(22, "sales_forecast", 13)],
        orders=[ORDER],
        forecasts=[FORECAST],
    )
    with patches[0], patches[1], patches[2], patches[3], patches[4], patches[5]:
        rows = await DocumentRelationService()._get_purchase_requisition_upstream(1, 211)
    assert [(r["document_type"], r["document_code"]) for r in rows] == [
        ("sales_order", "XS202612080002"),
        ("sales_forecast", "YC202612090001"),
    ]


@pytest.mark.asyncio
async def test_requisition_without_computation_lines_queries_nothing_else():
    """工单现采 / 手工新建的申请：没有回链计算行就不再往下查"""
    patches = _patch_models(
        req_items=[SimpleNamespace(id=1, demand_computation_item_id=None)],
        dc_items=[],
        computations=[],
        demands=[],
    )
    with patches[0], patches[1] as dc_item_filter, patches[2] as computation_filter:
        rows = await DocumentRelationService()._get_purchase_requisition_upstream(1, 244)
    assert rows == []
    dc_item_filter.assert_not_called()
    computation_filter.assert_not_called()


@pytest.mark.asyncio
async def test_computation_from_forecast_keeps_forecast_out_of_order_lookup():
    patches = _patch_models(
        req_items=[SimpleNamespace(id=1, demand_computation_item_id=9001)],
        dc_items=[SimpleNamespace(id=9001, computation_id=332)],
        computations=[SimpleNamespace(id=332, demand_id=22)],
        demands=[_demand(22, "sales_forecast", 13)],
        forecasts=[FORECAST],
    )
    with patches[0], patches[1], patches[2], patches[3], patches[4] as order_filter, patches[5]:
        rows = await DocumentRelationService()._get_purchase_requisition_upstream(1, 211)
    assert [(r["document_type"], r["document_code"]) for r in rows] == [
        ("sales_forecast", "YC202612090001")
    ]
    order_filter.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("demand", "expected_type", "expected_code"),
    [
        (_demand(20, "sales_order", 1465), "sales_order", "XS202612080002"),
        # 历史数据：source_type 缺失但 demand_type=sales_order，同样按直连处理
        (_demand(20, None, 1465, demand_type="sales_order"), "sales_order", "XS202612080002"),
        (_demand(22, "sales_forecast", 13), "sales_forecast", "YC202612090001"),
        (_demand(23, "manual", None), "demand", "XQ23"),
    ],
)
async def test_computation_upstream_rule_is_unchanged(demand, expected_type, expected_code):
    """需求计算页自己的上游规则不变：订单 / 预测直连，其它来源保留「需求」节点"""
    patches = _patch_models(
        req_items=[],
        dc_items=[],
        computations=[SimpleNamespace(id=331, demand_id=demand.id)],
        demands=[demand],
        orders=[ORDER],
        forecasts=[FORECAST],
    )
    with patches[2], patches[3], patches[4], patches[5]:
        rows = await DocumentRelationService()._get_demand_computation_upstream(1, 331)
    assert [(r["document_type"], r["document_code"]) for r in rows] == [(expected_type, expected_code)]


@pytest.mark.asyncio
async def test_computation_without_computation_row_returns_empty():
    with (
        patch(f"{SVC}.DemandComputation.filter", return_value=_Query([])),
        patch(f"{SVC}.Demand.filter", return_value=_Query([])) as demand_filter,
    ):
        rows = await DocumentRelationService()._get_demand_computation_upstream(1, 999)
    assert rows == []
    demand_filter.assert_not_called()


def test_requisition_strategy_registered():
    assert "purchase_requisition" in DOCUMENT_RELATION_STRATEGIES
    assert "purchase_requisition" in DocumentRelationService.DOCUMENT_TYPES
