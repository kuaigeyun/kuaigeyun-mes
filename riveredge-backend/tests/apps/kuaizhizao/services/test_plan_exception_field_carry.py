"""批次 4-7 计划族与异常记录族：行号 / 来源行回链 / 部门 / 处理说明。

内存桩，不依赖数据库。
"""

from __future__ import annotations

from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest

from apps.kuaizhizao.schemas.demand import DemandCreate, DemandItemCreate, DemandUpdate
from apps.kuaizhizao.schemas.rolling_schedule import RollingSchedulePlanResponse
from apps.kuaizhizao.schemas.sales import (
    SalesForecastCreate,
    SalesForecastItemCreate,
    SalesForecastResponse,
    SalesForecastUpdate,
)
from apps.kuaizhizao.services import demand_service as ds
from apps.kuaizhizao.services import exception_service as es
from apps.kuaizhizao.services import rolling_schedule_service as rss
from apps.kuaizhizao.services import sales_service as ss
from apps.kuaizhizao.services.demand_service import DemandService
from apps.kuaizhizao.services.exception_service import ExceptionService
from apps.kuaizhizao.services.purchase_arrival_delay_service import PurchaseArrivalDelayService
from apps.kuaizhizao.services.rolling_schedule_service import RollingScheduleService
from apps.kuaizhizao.services.sales_service import SalesForecastService

pytestmark = pytest.mark.asyncio

NOW = datetime(2026, 12, 7, 10, 0, 0)
DAY = date(2026, 12, 1)


def _coro(value):
    async def _run(*args, **kwargs):
        return value

    return _run()


class _Query:
    """可链式、可 await 的查询桩：filter / order_by / all / first / values_list / update / delete。"""

    def __init__(self, rows=None, *, values_list=None):
        self.rows = list(rows or [])
        self.values_list_result = list(values_list or [])
        self.updates: list[dict] = []
        self.deleted = False

    def filter(self, *args, **kwargs):
        return self

    def order_by(self, *args, **kwargs):
        return self

    def all(self):
        return _coro(list(self.rows))

    def first(self):
        return _coro(self.rows[0] if self.rows else None)

    def values_list(self, *args, **kwargs):
        return _coro(list(self.values_list_result))

    def update(self, **kwargs):
        self.updates.append(kwargs)
        return _coro(1)

    def delete(self):
        self.deleted = True
        return _coro(len(self.rows))

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()


class _Tx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


def _capture_create(store, *, extra=None):
    async def _create(**kwargs):
        row = SimpleNamespace(**{**({"id": len(store) + 1} if "id" not in kwargs else {}), **kwargs, **(extra or {})})
        store.append(row)
        return row

    return _create


def _forecast_item(material_id: int, **overrides):
    data = dict(
        material_id=material_id,
        material_code=f"M-{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        forecast_quantity=10,
        forecast_date=DAY,
    )
    data.update(overrides)
    return SalesForecastItemCreate(**data)


def _forecast_row(**overrides):
    data = dict(
        id=1,
        tenant_id=2,
        forecast_code="SF1",
        forecast_name="预测A",
        forecast_type="MTS",
        forecast_period="month",
        start_date=DAY,
        end_date=date(2026, 12, 31),
        status="草稿",
        review_status="草稿",
        created_at=NOW,
        updated_at=NOW,
    )
    data.update(overrides)
    return SimpleNamespace(**data)


# === 销售预测明细行号 ===


async def test_create_sales_forecast_numbers_lines_in_saved_order():
    created: list = []
    forecast = _forecast_row()
    with ExitStack() as st:
        st.enter_context(patch.object(ss, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(SalesForecastService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})))
        st.enter_context(patch.object(SalesForecastService, "generate_code", new=AsyncMock(return_value="SF1")))
        st.enter_context(patch.object(SalesForecastService, "_hydrate_forecast_item_snapshots", new=AsyncMock()))
        st.enter_context(
            patch.object(SalesForecastService, "_get_linked_demand_for_forecast", new=AsyncMock(return_value=None))
        )
        st.enter_context(patch.object(SalesForecastService, "_forecast_has_downstream", new=AsyncMock(return_value=False)))
        st.enter_context(
            patch.object(ss, "enrich_sales_forecast_capabilities_on_response", new=lambda forecast, resp, **k: resp)
        )
        st.enter_context(patch.object(ss.SalesForecast, "create", new=AsyncMock(return_value=forecast)))
        st.enter_context(patch.object(ss.SalesForecast, "get", new=AsyncMock(return_value=forecast)))
        st.enter_context(patch.object(ss.SalesForecast, "filter", new=Mock(return_value=_Query())))
        st.enter_context(patch.object(ss.SalesForecastItem, "create", new=_capture_create(created)))
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
                new=AsyncMock(return_value=False),
            )
        )
        data = SalesForecastCreate(
            forecast_code="AUTO",
            forecast_name="预测A",
            forecast_period="month",
            start_date=DAY,
            end_date=date(2026, 12, 31),
            items=[_forecast_item(1), _forecast_item(2), _forecast_item(3)],
        )
        await SalesForecastService().create_sales_forecast(2, data, 9)

    assert [row.line_no for row in created] == [1, 2, 3]


async def test_create_sales_forecast_keeps_requested_line_numbers():
    created: list = []
    forecast = _forecast_row()
    with ExitStack() as st:
        st.enter_context(patch.object(ss, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(SalesForecastService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})))
        st.enter_context(patch.object(SalesForecastService, "generate_code", new=AsyncMock(return_value="SF1")))
        st.enter_context(patch.object(SalesForecastService, "_hydrate_forecast_item_snapshots", new=AsyncMock()))
        st.enter_context(
            patch.object(SalesForecastService, "_get_linked_demand_for_forecast", new=AsyncMock(return_value=None))
        )
        st.enter_context(patch.object(SalesForecastService, "_forecast_has_downstream", new=AsyncMock(return_value=False)))
        st.enter_context(
            patch.object(ss, "enrich_sales_forecast_capabilities_on_response", new=lambda forecast, resp, **k: resp)
        )
        st.enter_context(patch.object(ss.SalesForecast, "create", new=AsyncMock(return_value=forecast)))
        st.enter_context(patch.object(ss.SalesForecast, "get", new=AsyncMock(return_value=forecast)))
        st.enter_context(patch.object(ss.SalesForecast, "filter", new=Mock(return_value=_Query())))
        st.enter_context(patch.object(ss.SalesForecastItem, "create", new=_capture_create(created)))
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
                new=AsyncMock(return_value=False),
            )
        )
        data = SalesForecastCreate(
            forecast_code="AUTO",
            forecast_name="预测A",
            forecast_period="month",
            start_date=DAY,
            end_date=date(2026, 12, 31),
            items=[_forecast_item(1), _forecast_item(2, line_no=5), _forecast_item(3)],
        )
        await SalesForecastService().create_sales_forecast(2, data, 9)

    # 带了合法行号的按带来的，其余从 1 续编并跳过已占用的号
    assert [row.line_no for row in created] == [1, 5, 2]


async def test_update_sales_forecast_renumbers_rebuilt_lines():
    created: list = []
    existing = SalesForecastResponse(
        id=1,
        tenant_id=2,
        forecast_code="SF1",
        forecast_name="预测A",
        forecast_period="month",
        start_date=DAY,
        end_date=date(2026, 12, 31),
        created_at=NOW,
        updated_at=NOW,
    )
    item_query = _Query()
    with ExitStack() as st:
        st.enter_context(patch.object(ss, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(SalesForecastService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})))
        st.enter_context(patch.object(SalesForecastService, "_hydrate_forecast_item_snapshots", new=AsyncMock()))
        st.enter_context(patch.object(ss, "assert_sales_forecast_capability", new=lambda *a, **k: None))
        st.enter_context(patch.object(ss.SalesForecast, "get_or_none", new=AsyncMock(return_value=_forecast_row(status="草稿"))))
        st.enter_context(patch.object(SalesForecastService, "get_sales_forecast_by_id", new=AsyncMock(return_value=existing)))
        st.enter_context(patch.object(ss.SalesForecast, "filter", new=Mock(return_value=_Query())))
        st.enter_context(patch.object(ss.SalesForecastItem, "filter", new=Mock(return_value=item_query)))
        st.enter_context(patch.object(ss.SalesForecastItem, "create", new=_capture_create(created)))
        st.enter_context(patch.object(SalesForecastService, "_sync_demand_if_exists", new=AsyncMock(return_value=False)))
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.demand_change_event_service.DemandChangeEventService.create_event",
                new=AsyncMock(return_value=None),
            )
        )
        data = SalesForecastUpdate(
            forecast_name="预测A",
            forecast_period="month",
            start_date=DAY,
            end_date=date(2026, 12, 31),
            items=[_forecast_item(4), _forecast_item(5)],
        )
        await SalesForecastService().update_sales_forecast(2, 1, data, 9)

    assert item_query.deleted is True
    assert [row.line_no for row in created] == [1, 2]


async def test_add_forecast_item_continues_after_max_line_no():
    created: list = []
    with ExitStack() as st:
        st.enter_context(patch.object(ss, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(SalesForecastService, "get_sales_forecast_by_id", new=AsyncMock(return_value=object())))
        st.enter_context(
            patch.object(
                ss.SalesForecastItem, "filter", new=Mock(return_value=_Query(values_list=[1, 3]))
            )
        )
        st.enter_context(
            patch.object(
                ss.SalesForecastItem,
                "create",
                new=_capture_create(created, extra={"uuid": "u", "created_at": NOW, "updated_at": NOW}),
            )
        )
        st.enter_context(patch.object(SalesForecastService, "_hydrate_forecast_item_snapshots", new=AsyncMock()))
        st.enter_context(
            patch.object(
                SalesForecastService,
                "_forecast_item_to_response",
                new=staticmethod(lambda item: {"line_no": item.line_no}),
            )
        )
        resp = await SalesForecastService().add_forecast_item(2, 1, _forecast_item(9))

    assert created[0].line_no == 4
    assert resp == {"line_no": 4}


# === 需求：行号 / 来源行回链 / 部门 / 附件 ===


def _demand_item(material_id: int, **overrides):
    data = dict(
        material_id=material_id,
        material_code=f"M-{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        required_quantity=Decimal("5"),
        delivery_date=DAY,
    )
    data.update(overrides)
    return DemandItemCreate(**data)


def _demand_row(**overrides):
    data = dict(
        id=7,
        uuid="d-uuid",
        tenant_id=2,
        demand_code="DP1",
        demand_type="demand_plan",
        demand_name="计划A",
        business_mode="MTO",
        start_date=DAY,
        end_date=None,
        total_quantity=Decimal("10"),
        total_amount=Decimal("0"),
        status="DRAFT",
        review_status="DRAFT",
        priority=5,
        created_at=NOW,
        updated_at=NOW,
        department_id=5,
        department_name="生产部",
    )
    data.update(overrides)
    return SimpleNamespace(**data)


async def test_create_demand_numbers_lines_and_snapshots_department():
    created: list = []
    demand_created: list = []
    department = AsyncMock(return_value={"department_id": 5, "department_name": "生产部"})
    demand = _demand_row()

    async def _create_demand(**kwargs):
        demand_created.append(kwargs)
        return demand

    with ExitStack() as st:
        st.enter_context(patch.object(ds, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(DemandService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})))
        st.enter_context(patch.object(DemandService, "_generate_demand_code", new=AsyncMock(return_value="DP1")))
        st.enter_context(patch.object(ds, "resolve_department_snapshot", new=department))
        st.enter_context(patch.object(ds.Demand, "create", new=_create_demand))
        st.enter_context(patch.object(ds.Demand, "get", new=AsyncMock(return_value=demand)))
        st.enter_context(patch.object(ds.Demand, "filter", new=Mock(return_value=_Query())))
        st.enter_context(
            patch.object(
                ds.DemandItem,
                "create",
                new=_capture_create(created, extra={"uuid": "u", "created_at": NOW, "updated_at": NOW}),
            )
        )
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
                new=AsyncMock(return_value=False),
            )
        )
        st.enter_context(
            patch(
                "infra.services.business_config_service.BusinessConfigService.check_audit_required",
                new=AsyncMock(return_value=True),
            )
        )
        data = DemandCreate(
            demand_type="demand_plan",
            demand_name="计划A",
            business_mode="MTO",
            start_date=DAY,
            department_id=5,
            department_name="页面带来的名称",
            attachments=[{"name": "a.pdf"}],
            items=[_demand_item(1), _demand_item(2)],
        )
        resp = await DemandService().create_demand(2, data, 9)

    # 行号按保存顺序
    assert [row.line_no for row in created] == [1, 2]
    # 部门名称以部门主数据为准（不拿页面带来的名称），附件落库
    assert department.await_args.kwargs == {"department_id": 5, "staff_user_id": None, "fallback_user_id": 9}
    assert demand_created[0]["department_id"] == 5
    assert demand_created[0]["department_name"] == "生产部"
    assert demand_created[0]["attachments"] == [{"name": "a.pdf"}]
    assert resp.department_name == "生产部"


async def test_create_demand_without_department_takes_creators_department():
    created: list = []
    demand_created: list = []
    department = AsyncMock(return_value={"department_id": 8, "department_name": "计划部"})

    async def _create_demand(**kwargs):
        demand_created.append(kwargs)
        return _demand_row()

    with ExitStack() as st:
        st.enter_context(patch.object(ds, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(DemandService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})))
        st.enter_context(patch.object(DemandService, "_generate_demand_code", new=AsyncMock(return_value="DP1")))
        st.enter_context(patch.object(ds, "resolve_department_snapshot", new=department))
        st.enter_context(patch.object(ds.Demand, "create", new=_create_demand))
        st.enter_context(patch.object(ds.Demand, "get", new=AsyncMock(return_value=_demand_row())))
        st.enter_context(patch.object(ds.Demand, "filter", new=Mock(return_value=_Query())))
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
                new=AsyncMock(return_value=False),
            )
        )
        st.enter_context(
            patch(
                "infra.services.business_config_service.BusinessConfigService.check_audit_required",
                new=AsyncMock(return_value=True),
            )
        )
        data = DemandCreate(demand_type="demand_plan", demand_name="计划A", business_mode="MTO", start_date=DAY)
        await DemandService().create_demand(2, data, 9)

    assert department.await_args.kwargs == {"department_id": None, "staff_user_id": None, "fallback_user_id": 9}
    assert demand_created[0]["department_name"] == "计划部"
    assert created == []


async def test_update_demand_resolves_department_name_from_master():
    demand_query = _Query()
    snapshot = AsyncMock(return_value={"department_id": 5, "department_name": "生产部"})
    with ExitStack() as st:
        st.enter_context(patch.object(ds, "in_transaction", new=lambda: _Tx()))
        st.enter_context(
            patch.object(
                ds.Demand, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(id=7, status="草稿"))
            )
        )
        st.enter_context(patch.object(ds.Demand, "filter", new=Mock(return_value=demand_query)))
        st.enter_context(patch.object(DemandService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})))
        st.enter_context(patch.object(ds, "snapshot_department_field", new=snapshot))
        st.enter_context(patch.object(DemandService, "get_demand_by_id", new=AsyncMock(return_value=object())))
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.document_relation_service.DocumentRelationService.apply_upstream_change_impact",
                new=AsyncMock(return_value=None),
            )
        )
        data = DemandUpdate(department_id=5, department_name="页面带来的名称", notes="改一下")
        await DemandService().update_demand(2, 7, data, 9)

    assert snapshot.await_args.args == (5,)
    written = demand_query.updates[-1]
    assert written["department_id"] == 5
    assert written["department_name"] == "生产部"
    assert written["notes"] == "改一下"


async def test_add_demand_item_continues_after_max_line_no():
    created: list = []
    with ExitStack() as st:
        st.enter_context(patch.object(ds, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(DemandService, "get_demand_by_id", new=AsyncMock(return_value=object())))
        st.enter_context(
            patch.object(
                ds.DemandItem,
                "filter",
                new=Mock(return_value=_Query(values_list=[2, 4])),
            )
        )
        st.enter_context(patch.object(ds.Demand, "get", new=AsyncMock(return_value=SimpleNamespace(demand_type="demand_plan"))))
        st.enter_context(
            patch.object(
                ds.DemandItem,
                "create",
                new=_capture_create(
                    created, extra={"uuid": "u", "tenant_id": 2, "created_at": NOW, "updated_at": NOW}
                ),
            )
        )
        st.enter_context(patch.object(DemandService, "_update_demand_totals", new=AsyncMock(return_value=None)))
        resp = await DemandService().add_demand_item(2, 7, _demand_item(9))

    assert created[0].line_no == 5
    assert resp.line_no == 5


def _order_row(**overrides):
    data = dict(
        id=31,
        order_code="SO1",
        order_date=DAY,
        delivery_date=date(2026, 12, 20),
        customer_id=11,
        customer_name="客户甲",
        customer_contact=None,
        customer_phone=None,
        department_id=5,
        department_name="销售部",
        status="已审核",
        review_status="已通过",
        reviewer_id=None,
        reviewer_name=None,
        review_time=None,
        salesman_id=9,
        salesman_name="张三",
        shipping_address=None,
        shipping_method=None,
        payment_terms=None,
        notes="订单备注",
    )
    data.update(overrides)
    return SimpleNamespace(**data)


def _so_item(item_id: int, material_id: int):
    return SimpleNamespace(
        id=item_id,
        material_id=material_id,
        material_code=f"M-{material_id}",
        material_name=f"物料{material_id}",
        material_spec=None,
        material_unit="个",
        order_quantity=Decimal("10"),
        delivery_date=date(2026, 12, 20),
        unit_price=Decimal("2"),
        total_amount=Decimal("20"),
        delivery_status="待交货",
    )


async def test_sync_from_upstream_sales_order_carries_line_no_source_line_and_department():
    created: list = []
    demand_query = _Query()
    item_query = _Query()
    demand = SimpleNamespace(
        id=7,
        demand_code="SO1",
        pushed_to_computation=False,
        computation_id=None,
        computation_code=None,
        start_date=DAY,
        end_date=None,
        total_quantity=Decimal("0"),
        total_amount=Decimal("0"),
        demand_type="sales_order",
        demand_name="SO1",
        source_type="sales_order",
        source_id=31,
    )
    with ExitStack() as st:
        st.enter_context(patch.object(ds.Demand, "get_or_none", new=AsyncMock(return_value=demand)))
        st.enter_context(patch.object(DemandService, "get_user_name", new=AsyncMock(return_value="张三")))
        st.enter_context(patch.object(ds, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(ds.DemandItem, "filter", new=Mock(return_value=item_query)))
        st.enter_context(
            patch.object(
                ds.DemandSnapshot, "create", new=AsyncMock(return_value=SimpleNamespace(id=1))
            )
        )
        st.enter_context(patch.object(ds.SalesOrder, "get_or_none", new=AsyncMock(return_value=_order_row())))
        st.enter_context(
            patch.object(
                ds.SalesOrderItem,
                "filter",
                new=Mock(return_value=_Query([_so_item(101, 1), _so_item(102, 2)])),
            )
        )
        st.enter_context(patch.object(ds.Demand, "filter", new=Mock(return_value=demand_query)))
        st.enter_context(
            patch.object(
                ds.DemandItem,
                "create",
                new=_capture_create(created, extra={"uuid": "u", "created_at": NOW, "updated_at": NOW}),
            )
        )
        st.enter_context(
            patch.object(ds.DemandRecalcHistory, "create", new=AsyncMock(return_value=SimpleNamespace(id=1)))
        )
        result = await DemandService().sync_from_upstream(2, "sales_order", 31, 9)

    assert result["synced"] is True
    assert item_query.deleted is True
    # 需求行按订单行顺序连续编行号，并记来源订单行 id
    assert [(row.line_no, row.source_item_id) for row in created] == [(1, 101), (2, 102)]
    written = demand_query.updates[-1]
    assert written["department_id"] == 5
    assert written["department_name"] == "销售部"


async def test_sync_from_upstream_sales_forecast_skips_consumed_lines():
    created: list = []
    demand_query = _Query()
    item_query = _Query()
    demand = SimpleNamespace(
        id=8,
        demand_code="SF1",
        pushed_to_computation=False,
        computation_id=None,
        computation_code=None,
        start_date=DAY,
        end_date=None,
        total_quantity=Decimal("0"),
        total_amount=Decimal("0"),
        demand_type="sales_forecast",
        demand_name="预测A",
        source_type="sales_forecast",
        source_id=3,
    )
    forecast_items = [
        SimpleNamespace(
            id=501,
            material_id=1,
            material_code="M-1",
            material_name="物料1",
            material_spec=None,
            material_unit="个",
            forecast_quantity=Decimal("10"),
            consumed_quantity=Decimal("10"),
            forecast_date=DAY,
            variant_attributes=None,
            configurable_selections=None,
        ),
        SimpleNamespace(
            id=502,
            material_id=2,
            material_code="M-2",
            material_name="物料2",
            material_spec=None,
            material_unit="个",
            forecast_quantity=Decimal("8"),
            consumed_quantity=Decimal("3"),
            forecast_date=DAY,
            variant_attributes=None,
            configurable_selections=None,
        ),
    ]
    with ExitStack() as st:
        st.enter_context(patch.object(ds.Demand, "get_or_none", new=AsyncMock(return_value=demand)))
        st.enter_context(patch.object(DemandService, "get_user_name", new=AsyncMock(return_value="张三")))
        st.enter_context(patch.object(ds, "in_transaction", new=lambda: _Tx()))
        st.enter_context(patch.object(ds.DemandItem, "filter", new=Mock(return_value=item_query)))
        st.enter_context(
            patch.object(ds.DemandSnapshot, "create", new=AsyncMock(return_value=SimpleNamespace(id=1)))
        )
        st.enter_context(
            patch.object(
                ds.SalesForecast,
                "get_or_none",
                new=AsyncMock(
                    return_value=SimpleNamespace(
                        forecast_code="SF1",
                        forecast_name="预测A",
                        start_date=DAY,
                        end_date=None,
                        forecast_period="month",
                        status="已审核",
                        review_status="已通过",
                        reviewer_id=None,
                        reviewer_name=None,
                        review_time=None,
                    )
                ),
            )
        )
        st.enter_context(
            patch.object(ds.SalesForecastItem, "filter", new=Mock(return_value=_Query(forecast_items)))
        )
        st.enter_context(patch.object(ds.Demand, "filter", new=Mock(return_value=demand_query)))
        st.enter_context(
            patch.object(
                ds.DemandItem,
                "create",
                new=_capture_create(created, extra={"uuid": "u", "created_at": NOW, "updated_at": NOW}),
            )
        )
        st.enter_context(
            patch.object(ds.DemandRecalcHistory, "create", new=AsyncMock(return_value=SimpleNamespace(id=1)))
        )
        await DemandService().sync_from_upstream(2, "sales_forecast", 3, 9)

    # 被订单冲销完的预测行不进需求、不占号
    assert [(row.line_no, row.source_item_id, str(row.required_quantity)) for row in created] == [(1, 502, "5")]


async def test_demand_from_sales_forecast_numbers_lines_with_source_line():
    created: list = []
    demand_created: list = []
    forecast_items = [
        SimpleNamespace(
            id=601,
            material_id=1,
            material_code="M-1",
            material_name="物料1",
            material_spec=None,
            material_unit="个",
            forecast_quantity=Decimal("10"),
            consumed_quantity=Decimal("0"),
            forecast_date=DAY,
        ),
        SimpleNamespace(
            id=602,
            material_id=2,
            material_code="M-2",
            material_name="物料2",
            material_spec=None,
            material_unit="个",
            forecast_quantity=Decimal("6"),
            consumed_quantity=Decimal("6"),
            forecast_date=DAY,
        ),
        SimpleNamespace(
            id=603,
            material_id=3,
            material_code="M-3",
            material_name="物料3",
            material_spec=None,
            material_unit="个",
            forecast_quantity=Decimal("4"),
            consumed_quantity=Decimal("1"),
            forecast_date=DAY,
        ),
    ]

    async def _create_demand(**kwargs):
        demand_created.append(kwargs)
        return SimpleNamespace(**{"id": 8, **kwargs})

    with ExitStack() as st:
        st.enter_context(
            patch.object(
                ss.SalesForecast,
                "get",
                new=AsyncMock(
                    return_value=SimpleNamespace(
                        id=3,
                        forecast_code="SF1",
                        forecast_name="预测A",
                        start_date=DAY,
                        end_date=None,
                        forecast_period="month",
                        status="已审核",
                        review_status="已通过",
                        reviewer_id=None,
                        reviewer_name=None,
                        review_time=None,
                    )
                ),
            )
        )
        st.enter_context(patch.object(ss.SalesForecastItem, "filter", new=Mock(return_value=_Query(forecast_items))))
        st.enter_context(patch.object(ss.Demand, "create", new=_create_demand))
        st.enter_context(
            patch.object(
                ss.DemandItem, "create", new=_capture_create(created, extra={"uuid": "u", "created_at": NOW, "updated_at": NOW})
            )
        )
        st.enter_context(
            patch(
                "apps.kuaizhizao.services.document_relation_new_service.DocumentRelationNewService.create_relation",
                new=AsyncMock(return_value=None),
            )
        )
        await SalesForecastService()._create_demand_from_sales_forecast(2, 3, 9)

    assert [(row.line_no, row.source_item_id) for row in created] == [(1, 601), (2, 603)]
    assert demand_created[0]["source_type"] == "sales_forecast"


# === 滚动计划发布人姓名快照 ===


async def test_publish_plan_writes_publisher_name_snapshot():
    plan = SimpleNamespace(id=1, tenant_id=2, status="draft", plan_date=date(2026, 12, 8), save=AsyncMock())
    line_query = _Query([SimpleNamespace(work_order_id=5)])
    user = SimpleNamespace(full_name="", username="zhangsan")
    with ExitStack() as st:
        st.enter_context(patch.object(rss.RollingSchedulePlan, "get_or_none", new=AsyncMock(return_value=plan)))
        st.enter_context(
            patch.object(rss.RollingSchedulePlanLine, "filter", new=Mock(return_value=line_query))
        )
        st.enter_context(patch.object(rss.WorkOrderOperation, "filter", new=Mock(return_value=_Query())))
        st.enter_context(patch.object(rss.WorkOrder, "get_or_none", new=AsyncMock(return_value=None)))
        st.enter_context(
            patch("infra.services.user_service.UserService.get_user_by_id", new=AsyncMock(return_value=user))
        )
        st.enter_context(
            patch.object(RollingScheduleService, "_build_plan_response", new=AsyncMock(return_value="resp"))
        )
        response, _batch = await RollingScheduleService().publish_plan(2, 1, 9)

    assert plan.status == "published"
    assert plan.published_by == 9
    assert plan.published_by_name == "zhangsan"
    plan.save.assert_awaited_once()
    assert response == "resp"


async def test_plan_response_exposes_publisher_name():
    plan = SimpleNamespace(
        id=1,
        uuid="u",
        plan_code="RSP1",
        plan_date=date(2026, 12, 8),
        status="published",
        prev_plan_date=None,
        closed_at=None,
        close_summary=None,
        published_at=NOW,
        published_by=9,
        published_by_name="张三",
        capacity_advisory=None,
        notes=None,
    )
    with patch.object(rss.RollingSchedulePlanLine, "filter", new=Mock(return_value=_Query())):
        resp = await RollingScheduleService()._build_plan_response(2, plan)

    assert resp.published_by == 9
    assert resp.published_by_name == "张三"
    assert resp.lines == []


# === 异常处理说明 / 缺料规格单位 ===


def _shortage(**overrides):
    data = dict(
        id=1,
        uuid="u",
        tenant_id=2,
        work_order_id=5,
        work_order_code="WO1",
        material_id=1,
        material_code="M-1",
        material_name="螺丝",
        material_spec=None,
        material_unit=None,
        shortage_quantity=Decimal("6"),
        available_quantity=Decimal("4"),
        required_quantity=Decimal("10"),
        alert_level="high",
        status="pending",
        suggested_action="purchase",
        remarks=None,
        handle_remarks=None,
        handled_by=None,
        handled_by_name=None,
        handled_at=None,
        created_at=NOW,
        updated_at=NOW,
        save=AsyncMock(),
    )
    data.update(overrides)
    return SimpleNamespace(**data)


def _delay(**overrides):
    data = dict(
        id=2,
        uuid="u",
        tenant_id=2,
        work_order_id=5,
        work_order_code="WO1",
        planned_end_date=NOW,
        actual_end_date=None,
        delay_days=3,
        delay_reason="计划完工日期已过",
        alert_level="high",
        status="pending",
        suggested_action="adjust_plan",
        remarks=None,
        handle_remarks=None,
        handled_by=None,
        handled_by_name=None,
        handled_at=None,
        created_at=NOW,
        updated_at=NOW,
        save=AsyncMock(),
    )
    data.update(overrides)
    return SimpleNamespace(**data)


@pytest.mark.parametrize("make_row", [_shortage, _delay], ids=["shortage", "delay"])
async def test_handle_keeps_report_remarks_and_writes_handle_remarks(make_row):
    row = make_row(remarks="现场提报：线边料不够")
    service = ExceptionService()
    with ExitStack() as st:
        st.enter_context(
            patch.object(es.MaterialShortageException, "get_or_none", new=AsyncMock(return_value=row))
        )
        st.enter_context(
            patch.object(es.DeliveryDelayException, "get_or_none", new=AsyncMock(return_value=row))
        )
        st.enter_context(
            patch.object(service.work_order_service, "get_user_info", new=AsyncMock(return_value={"name": "李四"}))
        )
        st.enter_context(patch.object(es.User, "get_or_none", new=AsyncMock(return_value=None)))
        if make_row is _shortage:
            await service.handle_material_shortage_exception(2, 1, 9, "purchase", remarks="已下采购申请")
        else:
            await service.handle_delivery_delay_exception(2, 1, 9, "adjust_plan", remarks="已下采购申请")

    # 处理说明单独落字段，现场提报的备注不被覆盖
    assert row.remarks == "现场提报：线边料不够"
    assert row.handle_remarks == "已下采购申请"
    assert row.handled_by == 9
    assert row.handled_by_name == "李四"


@pytest.mark.parametrize("make_row", [_shortage, _delay], ids=["shortage", "delay"])
async def test_handle_mirrors_remarks_when_report_remarks_empty(make_row):
    row = make_row()
    service = ExceptionService()
    with ExitStack() as st:
        st.enter_context(
            patch.object(es.MaterialShortageException, "get_or_none", new=AsyncMock(return_value=row))
        )
        st.enter_context(
            patch.object(es.DeliveryDelayException, "get_or_none", new=AsyncMock(return_value=row))
        )
        st.enter_context(
            patch.object(service.work_order_service, "get_user_info", new=AsyncMock(return_value={"name": "李四"}))
        )
        st.enter_context(patch.object(es.User, "get_or_none", new=AsyncMock(return_value=None)))
        if make_row is _shortage:
            await service.handle_material_shortage_exception(2, 1, 9, "resolve", remarks="  已补料  ")
        else:
            await service.handle_delivery_delay_exception(2, 1, 9, "resolve", remarks="  已补料  ")

    # 备注本来为空（系统检测出的异常）：处理说明同时写进备注，移动端详情（只读备注）照常显示
    assert row.handle_remarks == "已补料"
    assert row.remarks == "已补料"


async def test_handle_without_remarks_changes_no_notes():
    row = _shortage(remarks="现场提报")
    service = ExceptionService()
    with ExitStack() as st:
        st.enter_context(
            patch.object(es.MaterialShortageException, "get_or_none", new=AsyncMock(return_value=row))
        )
        st.enter_context(
            patch.object(service.work_order_service, "get_user_info", new=AsyncMock(return_value={"name": "李四"}))
        )
        st.enter_context(patch.object(es.User, "get_or_none", new=AsyncMock(return_value=None)))
        await service.handle_material_shortage_exception(2, 1, 9, "resolve", remarks=None)

    assert row.remarks == "现场提报"
    assert row.handle_remarks is None
    assert row.status == "resolved"


async def test_detect_material_shortage_snapshots_spec_and_bom_unit():
    created: list = []
    service = ExceptionService()
    shortage_result = {
        "work_order_code": "WO1",
        "shortage_items": [
            {
                "material_id": 1,
                "material_code": "M-1",
                "material_name": "螺丝",
                "required_quantity": 10.0,
                "available_quantity": 4.0,
                "shortage_quantity": 6.0,
                "unit": "个",
            }
        ],
    }
    with ExitStack() as st:
        st.enter_context(
            patch.object(
                service.work_order_service, "check_material_shortage", new=AsyncMock(return_value=shortage_result)
            )
        )
        st.enter_context(
            patch.object(es.MaterialShortageException, "filter", new=Mock(return_value=_Query()))
        )
        st.enter_context(
            patch.object(
                es.MaterialShortageException,
                "create",
                new=_capture_create(
                    created, extra={"uuid": "u", "tenant_id": 2, "created_at": NOW, "updated_at": NOW}
                ),
            )
        )
        st.enter_context(
            patch.object(
                es.Material, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(specification=" M6*20 "))
            )
        )
        await service.detect_material_shortage(2, work_order_id=5)

    assert len(created) == 1
    assert created[0].material_spec == "M6*20"
    assert created[0].material_unit == "个"


async def test_detect_material_shortage_backfills_spec_and_unit_on_open_record():
    existing = _shortage()
    service = ExceptionService()
    shortage_result = {
        "work_order_code": "WO1",
        "shortage_items": [
            {
                "material_id": 1,
                "material_code": "M-1",
                "material_name": "螺丝",
                "required_quantity": 10.0,
                "available_quantity": 4.0,
                "shortage_quantity": 6.0,
                "unit": "个",
            }
        ],
    }
    with ExitStack() as st:
        st.enter_context(
            patch.object(
                service.work_order_service, "check_material_shortage", new=AsyncMock(return_value=shortage_result)
            )
        )
        st.enter_context(
            patch.object(es.MaterialShortageException, "filter", new=Mock(return_value=_Query([existing])))
        )
        st.enter_context(
            patch.object(es.Material, "get_or_none", new=AsyncMock(return_value=SimpleNamespace(specification="M6")))
        )
        await service.detect_material_shortage(2, work_order_id=5)

    existing.save.assert_awaited_once()
    assert existing.material_spec == "M6"
    assert existing.material_unit == "个"


async def test_report_material_shortage_snapshots_master_spec_and_base_unit():
    created: list = []
    material = SimpleNamespace(id=1, main_code="M-1", code=None, name="螺丝", specification="M6*20", base_unit="个")
    with ExitStack() as st:
        st.enter_context(
            patch.object(ExceptionService, "_get_work_order", new=AsyncMock(return_value=SimpleNamespace(id=5, code="WO1")))
        )
        st.enter_context(patch.object(ExceptionService, "_get_material", new=AsyncMock(return_value=material)))
        st.enter_context(
            patch.object(es.MaterialShortageException, "filter", new=Mock(return_value=_Query()))
        )
        st.enter_context(
            patch.object(
                es.MaterialShortageException,
                "create",
                new=_capture_create(
                    created, extra={"uuid": "u", "created_at": NOW, "updated_at": NOW}
                ),
            )
        )
        from apps.kuaizhizao.schemas.material_shortage_exception import MaterialShortageReportCreate

        data = MaterialShortageReportCreate(
            work_order_id=5, material_id=1, shortage_quantity=Decimal("6"), remarks="线边料不够"
        )
        await ExceptionService().report_material_shortage(2, data, created_by=None)

    assert created[0].material_spec == "M6*20"
    assert created[0].material_unit == "个"
    assert created[0].remarks == "线边料不够"


# === 采购行延期填报：审批摘要带物料与未到货数量 ===


async def test_arrival_delay_approval_summary_includes_material_and_outstanding_qty():
    item = SimpleNamespace(
        ordered_quantity=Decimal("100"),
        received_quantity=Decimal("40"),
        outstanding_quantity=Decimal("60"),
        unit="个",
    )
    doc = SimpleNamespace(
        purchase_order_item_id=55,
        order_code="PO1",
        material_code="M-1",
        material_name="螺丝",
        estimated_arrival_date=date(2026, 12, 20),
    )
    service = PurchaseArrivalDelayService()
    with patch.object(service, "_load_po_line", new=AsyncMock(return_value=(object(), item))):
        summary = await service._approval_summary(2, doc)

    assert summary == "采购订单: PO1，物料: M-1 螺丝，未到货数量: 60个，新交期: 2026-12-20"
