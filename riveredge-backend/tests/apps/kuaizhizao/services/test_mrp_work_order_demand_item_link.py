"""需求计算生成工单 / 委外工单时的需求行回链（单元级，无库）。

计算行恰好只汇总自一个需求行时，建单后把 demand_item_id 写到工单上；
多个需求行合并成一单的，单值回链表达不了，保持留空。
"""

from contextlib import ExitStack
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.services.demand_computation_service import DemandComputationService

pytestmark = pytest.mark.asyncio


class _Query:
    """可链式、可 await 的查询桩：filter(...).update(...) 记录入参。"""

    def __init__(self) -> None:
        self.filters: dict = {}
        self.updates: list[dict] = []

    def filter(self, **kwargs):
        self.filters = kwargs
        return self

    async def update(self, **kwargs):
        self.updates.append(kwargs)
        return 1


def _computation():
    return SimpleNamespace(business_mode="MTS", computation_code="MRP20261207001", id=7)


def _computation_mto():
    return SimpleNamespace(business_mode="MTO", computation_code="MRP20261207001", id=7, demand_id=60)


def _item(demand_item_ids, source_type="Make"):
    return SimpleNamespace(
        material_id=5,
        material_code="M-0005",
        material_name="物料五",
        suggested_work_order_quantity=Decimal("20"),
        delivery_date=None,
        production_completion_date=None,
        material_source_type=source_type,
        material_source_config={},
        demand_item_ids=demand_item_ids,
    )


async def test_sole_demand_item_id_only_when_exactly_one_source():
    sole = DemandComputationService._sole_demand_item_id

    assert sole(SimpleNamespace(demand_item_ids=[11])) == 11
    assert sole(SimpleNamespace(demand_item_ids=[11, "11"])) == 11
    # 多个需求行合并成一单：单值回链表达不了
    assert sole(SimpleNamespace(demand_item_ids=[11, 12])) is None
    assert sole(SimpleNamespace(demand_item_ids=[])) is None
    assert sole(SimpleNamespace(demand_item_ids=None)) is None
    assert sole(SimpleNamespace(demand_item_ids=[0, "x"])) is None
    assert sole(SimpleNamespace()) is None


async def test_create_work_order_links_sole_demand_item():
    service = DemandComputationService()
    query = _Query()
    wo_svc = SimpleNamespace(create_work_order=AsyncMock(return_value=SimpleNamespace(id=99, code="GD99")))
    bom_svc = SimpleNamespace(
        expand_bom_lines_for_form=AsyncMock(return_value=[]),
        replace_lines=AsyncMock(),
    )

    with ExitStack() as stack:
        stack.enter_context(
            patch("apps.kuaizhizao.services.work_order_service.WorkOrderService", return_value=wo_svc)
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.mrp_bom_snapshot.build_mrp_bom_snapshot_for_material",
                AsyncMock(return_value={}),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.models.work_order.WorkOrder", SimpleNamespace(filter=query.filter))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.work_order_bom_line_service.WorkOrderBomLineService",
                return_value=bom_svc,
            )
        )
        result = await service._create_work_order_from_item(
            1, _computation(), _item([31]), created_by=3, allow_draft=True
        )

    assert result["id"] == 99
    assert query.filters == {"tenant_id": 1, "id": 99}
    assert query.updates == [{"demand_item_id": 31}]


async def test_create_work_order_keeps_link_empty_when_merged_from_several_demand_items():
    service = DemandComputationService()
    query = _Query()
    wo_svc = SimpleNamespace(create_work_order=AsyncMock(return_value=SimpleNamespace(id=99, code="GD99")))
    bom_svc = SimpleNamespace(
        expand_bom_lines_for_form=AsyncMock(return_value=[]),
        replace_lines=AsyncMock(),
    )

    with ExitStack() as stack:
        stack.enter_context(
            patch("apps.kuaizhizao.services.work_order_service.WorkOrderService", return_value=wo_svc)
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.mrp_bom_snapshot.build_mrp_bom_snapshot_for_material",
                AsyncMock(return_value={}),
            )
        )
        stack.enter_context(
            patch("apps.kuaizhizao.models.work_order.WorkOrder", SimpleNamespace(filter=query.filter))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.work_order_bom_line_service.WorkOrderBomLineService",
                return_value=bom_svc,
            )
        )
        await service._create_work_order_from_item(
            1, _computation(), _item([31, 32]), created_by=3, allow_draft=True
        )

    assert query.updates == []


async def test_create_outsource_work_order_links_sole_demand_item():
    service = DemandComputationService()
    query = _Query()
    owo_svc = SimpleNamespace(
        create_outsource_work_order=AsyncMock(return_value=SimpleNamespace(id=77, code="WW001"))
    )
    supplier_cls = SimpleNamespace(get_or_none=AsyncMock(return_value=SimpleNamespace(id=8, code="S8", name="供应商八")))
    item = _item([41], source_type="Outsource")
    item.material_source_config = {"outsource_supplier_id": 8, "outsource_operation": "电镀"}

    with ExitStack() as stack:
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.outsource_work_order_service.OutsourceWorkOrderService",
                return_value=owo_svc,
            )
        )
        stack.enter_context(patch("apps.master_data.models.supplier.Supplier", supplier_cls))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.models.outsource_work_order.OutsourceWorkOrder",
                SimpleNamespace(filter=query.filter),
            )
        )
        result = await service._create_outsource_work_order_from_item(
            1, _computation(), item, created_by=3, allow_draft=True
        )

    assert result["id"] == 77
    assert query.filters == {"tenant_id": 1, "id": 77}
    assert query.updates == [{"demand_item_id": 41}]
    assert "used_placeholder_supplier" not in result


async def test_create_outsource_work_order_carries_sales_order_and_required_date_in_mto():
    # MTO：委外工单带需求所属的销售订单（客户、客户订单号、项目名称由建单服务从销售订单补）与需求日期
    service = DemandComputationService()
    query = _Query()
    owo_svc = SimpleNamespace(
        create_outsource_work_order=AsyncMock(return_value=SimpleNamespace(id=78, code="WW002"))
    )
    supplier_cls = SimpleNamespace(get_or_none=AsyncMock(return_value=SimpleNamespace(id=8, code="S8", name="供应商八")))
    item = _item([41], source_type="Outsource")
    item.material_source_config = {"outsource_supplier_id": 8, "outsource_operation": "电镀"}
    item.delivery_date = date(2026, 8, 30)
    demand = SimpleNamespace(id=60, demand_type="sales_order", source_type="sales_order", source_id=501)
    demand_cls = SimpleNamespace(get_or_none=AsyncMock(return_value=demand))

    with ExitStack() as stack:
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.outsource_work_order_service.OutsourceWorkOrderService",
                return_value=owo_svc,
            )
        )
        stack.enter_context(patch("apps.master_data.models.supplier.Supplier", supplier_cls))
        stack.enter_context(patch("apps.kuaizhizao.models.outsource_work_order.OutsourceWorkOrder", SimpleNamespace(filter=query.filter)))
        stack.enter_context(patch("apps.kuaizhizao.services.demand_computation_service.Demand", demand_cls))
        await service._create_outsource_work_order_from_item(
            1, _computation_mto(), item, created_by=3, allow_draft=True
        )

    work_order_data = owo_svc.create_outsource_work_order.await_args.kwargs["work_order_data"]
    assert work_order_data.sales_order_id == 501
    assert work_order_data.required_date == work_order_data.planned_end_date
    assert work_order_data.planned_end_date is not None
    # 税率与需求计算生成的采购订单同一默认（系统默认采购税率 13%）
    assert work_order_data.tax_rate == Decimal("13")
    demand_cls.get_or_none.assert_awaited_once_with(tenant_id=1, id=60)


async def test_create_outsource_work_order_has_no_sales_order_for_forecast_demand():
    # 预测需求（非销售订单来源）：不带销售订单；需求日期仍取计划结束时间
    service = DemandComputationService()
    query = _Query()
    owo_svc = SimpleNamespace(
        create_outsource_work_order=AsyncMock(return_value=SimpleNamespace(id=79, code="WW003"))
    )
    supplier_cls = SimpleNamespace(get_or_none=AsyncMock(return_value=SimpleNamespace(id=8, code="S8", name="供应商八")))
    item = _item([42], source_type="Outsource")
    item.material_source_config = {"outsource_supplier_id": 8, "outsource_operation": "电镀"}
    demand = SimpleNamespace(id=61, demand_type="sales_forecast", source_type="sales_forecast", source_id=9)
    demand_cls = SimpleNamespace(get_or_none=AsyncMock(return_value=demand))

    with ExitStack() as stack:
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.outsource_work_order_service.OutsourceWorkOrderService",
                return_value=owo_svc,
            )
        )
        stack.enter_context(patch("apps.master_data.models.supplier.Supplier", supplier_cls))
        stack.enter_context(patch("apps.kuaizhizao.models.outsource_work_order.OutsourceWorkOrder", SimpleNamespace(filter=query.filter)))
        stack.enter_context(patch("apps.kuaizhizao.services.demand_computation_service.Demand", demand_cls))
        await service._create_outsource_work_order_from_item(
            1,
            SimpleNamespace(business_mode="MTO", computation_code="MRP20261207001", id=7, demand_id=61),
            item,
            created_by=3,
            allow_draft=True,
        )

    work_order_data = owo_svc.create_outsource_work_order.await_args.kwargs["work_order_data"]
    assert work_order_data.sales_order_id is None
    assert work_order_data.required_date == work_order_data.planned_end_date
