"""工单列表的批量取数：口径与改造前一致，SQL 条数不随工单数增长。

``_reference_*`` 是 2026-12 改造前算法的原样冻结，作为对照答案：

- 撤销阻断下游：六张下游表逐张查（6 条）→ 一条 UNION ALL；
- 可退领料：领料单按表头、按明细行各查一次（4 条）→ 并成一次（3 条）；
- 完工进度：页行、拆分子行各取一遍工序 / 过程检验，每张工单各查一次质检配置，
  「方案质检但没有检验单」的工单还会逐张补查 → 一份上下文共用（3 条）；
- 齐套率定向重算：只重算指定且在当前页上的工单。

质检配置（get_quality_effective_config）走租户配置与缓存表，这里打桩成「过程检验开启」；
工序主数据的检验场景用真实表查。
"""

from datetime import datetime
from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from tortoise import Tortoise

from apps.kuaizhizao.models.finished_goods_receipt import FinishedGoodsReceipt
from apps.kuaizhizao.models.outsource_order import OutsourceOrder
from apps.kuaizhizao.models.process_inspection import ProcessInspection
from apps.kuaizhizao.models.production_picking import ProductionPicking
from apps.kuaizhizao.models.production_picking_item import ProductionPickingItem
from apps.kuaizhizao.models.production_return import ProductionReturn
from apps.kuaizhizao.models.reporting_record import ReportingRecord
from apps.kuaizhizao.models.semi_finished_goods_receipt import SemiFinishedGoodsReceipt
from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
from apps.kuaizhizao.services import operation_transfer_service, work_order_progress_context
from apps.kuaizhizao.services.operation_transfer_service import (
    build_operation_policy_cache,
    resolve_operation_transfer_qualified,
)
from apps.kuaizhizao.services.warehouse_service import (
    PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES,
    ProductionReturnService,
)
from apps.kuaizhizao.services.work_order_progress_context import (
    compute_work_order_downstream_push_progress,
    load_work_order_progress_context,
)
from apps.kuaizhizao.services.work_order_readiness_service import WorkOrderReadinessService
from apps.kuaizhizao.services.work_order_service import _parse_work_order_id_param, WorkOrderService
from apps.kuaizhizao.services.work_order_tree_service import WorkOrderTreeService
from apps.master_data.models.process import Operation

from query_budget import assert_constant_query_count, count_queries, init_sqlite_models

TENANT = 1
OTHER_TENANT = 2
DELETED_AT = datetime(2026, 12, 1)
PLAN_ID = 77
STAMPED_PLAN_ID = 78

MODEL_MODULES = (
    "apps.master_data.models.process",  # WorkOrder.process_route 的关联模型 + 工序主数据
    "apps.kuaizhizao.models.work_order",
    "apps.kuaizhizao.models.work_order_operation",
    "apps.kuaizhizao.models.process_inspection",
    "apps.kuaizhizao.models.reporting_record",
    "apps.kuaizhizao.models.production_picking",
    "apps.kuaizhizao.models.production_picking_item",
    "apps.kuaizhizao.models.production_return",
    "apps.kuaizhizao.models.finished_goods_receipt",
    "apps.kuaizhizao.models.semi_finished_goods_receipt",
    "apps.kuaizhizao.models.outsource_order",
)

QUALITY_CONFIG = {
    "stage_enabled": {"ipqc": True},
    "module_enabled": {"process": True},
    "auto_create": {},
    "auto_push": {},
    "gate": {},
    "fai": {},
}


# ---------------------------------------------------------------- 改造前的逐条算法（对照答案）
async def _reference_revoke_blocking(tenant_id, ids):
    blocked = set()
    found = await ReportingRecord.filter(
        tenant_id=tenant_id, work_order_id__in=ids, deleted_at__isnull=True
    ).values_list("work_order_id", flat=True)
    blocked.update(int(i) for i in found)
    for model in (ProductionPicking, ProductionReturn, FinishedGoodsReceipt, SemiFinishedGoodsReceipt):
        found = await model.filter(
            tenant_id=tenant_id, work_order_id__in=ids, deleted_at__isnull=True
        ).exclude(status__in=["已作废", "cancelled"]).values_list("work_order_id", flat=True)
        blocked.update(int(i) for i in found)
    found = await OutsourceOrder.filter(
        tenant_id=tenant_id, work_order_id__in=ids, deleted_at__isnull=True
    ).exclude(status="cancelled").values_list("work_order_id", flat=True)
    blocked.update(int(i) for i in found)
    return {wid: wid in blocked for wid in ids}


async def _reference_returnable(tenant_id, work_order_ids):
    result = {int(wo_id): False for wo_id in work_order_ids}
    picking_ids_by_wo = {}
    all_picking_ids = []
    pickings = await ProductionPicking.filter(
        tenant_id=tenant_id, work_order_id__in=work_order_ids,
        status__in=list(PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES), deleted_at__isnull=True,
    ).values_list("id", "work_order_id")
    for picking_id, work_order_id in pickings:
        picking_ids_by_wo.setdefault(int(work_order_id), []).append(int(picking_id))
        all_picking_ids.append(int(picking_id))
    item_rows = await ProductionPickingItem.filter(
        tenant_id=tenant_id, work_order_id__in=work_order_ids,
        picked_quantity__gt=0, deleted_at__isnull=True,
    ).values_list("picking_id", "work_order_id")
    item_pids = list({int(pid) for pid, _ in item_rows if pid})
    if item_pids:
        eligible = {
            int(pid)
            for pid in await ProductionPicking.filter(
                tenant_id=tenant_id, id__in=item_pids,
                status__in=list(PRODUCTION_RETURN_PICKING_ELIGIBLE_STATUSES), deleted_at__isnull=True,
            ).values_list("id", flat=True)
        }
        for picking_id, work_order_id in item_rows:
            pid, wid = int(picking_id), int(work_order_id)
            if pid in eligible and wid in result:
                picking_ids_by_wo.setdefault(wid, []).append(pid)
                all_picking_ids.append(pid)
    if not all_picking_ids:
        return result
    with_lines = {
        int(pid)
        for pid in await ProductionPickingItem.filter(
            tenant_id=tenant_id, picking_id__in=list(set(all_picking_ids)), picked_quantity__gt=0,
        ).values_list("picking_id", flat=True)
    }
    return {
        int(wo_id): any(pid in with_lines for pid in picking_ids_by_wo.get(int(wo_id), []))
        for wo_id in work_order_ids
    }


async def _reference_progress(tenant_id, work_orders, audit_required):
    """页行、拆分子行各调用一次的那个批量算法；质检配置每张工单查一次。"""
    wo_by_id = {int(wo.id): wo for wo in work_orders if wo.id is not None}
    if not wo_by_id:
        return {}
    op_rows = await WorkOrderOperation.filter(
        tenant_id=tenant_id, work_order_id__in=list(wo_by_id), deleted_at__isnull=True
    ).all()
    last_op_by_wo = {}
    for op in op_rows:
        wo_id = int(op.work_order_id)
        prev = last_op_by_wo.get(wo_id)
        if prev is None or int(op.sequence or 0) > int(prev.sequence or 0):
            last_op_by_wo[wo_id] = op
    policy_cache = await build_operation_policy_cache(
        tenant_id, [int(op.operation_id) for op in last_op_by_wo.values() if op.operation_id is not None]
    )
    by_wo = {}
    for row in await ProcessInspection.filter(
        tenant_id=tenant_id, work_order_id__in=list(wo_by_id), deleted_at__isnull=True
    ).all():
        if row.operation_id is not None:
            by_wo.setdefault(int(row.work_order_id), {}).setdefault(int(row.operation_id), []).append(row)

    def clamp(pct):
        return 0.0 if pct < 0 else 100.0 if pct > 100 else round(pct, 1)

    result = {}
    for wo_id, wo in wo_by_id.items():
        planned = float(wo.quantity or 0)
        last_op = last_op_by_wo.get(wo_id)
        if planned <= 0 or last_op is None:
            result[wo_id] = 0.0
            continue
        # 改造前这里传 None：没有检验单的工单会在解析函数里再查一次
        effective = await resolve_operation_transfer_qualified(
            tenant_id, wo_id, last_op, policy_cache=policy_cache,
            inspections_by_op=by_wo.get(wo_id), audit_required=audit_required,
        )
        result[wo_id] = clamp((float(effective) / planned) * 100.0)
    return result


# ---------------------------------------------------------------- 造数
async def _work_order(code, quantity, *, tenant_id=TENANT, parent=None, status="released"):
    return await WorkOrder.create(
        tenant_id=tenant_id,
        code=code,
        product_id=1,
        product_code="P-001",
        product_name="产品",
        quantity=Decimal(quantity),
        status=status,
        parent_work_order_id=parent.id if parent is not None else None,
    )


async def _operation(wo, sequence, qualified, *, operation_id, deleted_at=None, stamped_plan_id=None):
    return await WorkOrderOperation.create(
        tenant_id=wo.tenant_id,
        work_order_id=wo.id,
        work_order_code=wo.code,
        operation_id=operation_id,
        operation_code=f"OP-{operation_id}",
        operation_name=f"工序{operation_id}",
        sequence=sequence,
        qualified_quantity=Decimal(qualified),
        deleted_at=deleted_at,
        inspection_mode="plan" if stamped_plan_id else None,
        inspection_plan_id=stamped_plan_id,
    )


async def _inspection(wo, operation_id, qualified, *, review_status="已审核", plan_id=PLAN_ID, deleted_at=None):
    return await ProcessInspection.create(
        tenant_id=wo.tenant_id,
        inspection_code=f"PQ-{wo.code}-{operation_id}-{qualified}-{review_status}",
        work_order_id=wo.id,
        work_order_code=wo.code,
        operation_id=operation_id,
        operation_code="OP-x",
        operation_name="工序",
        material_id=1,
        material_code="P-001",
        material_name="产品",
        inspection_quantity=Decimal(qualified),
        qualified_quantity=Decimal(qualified),
        status="已检验",
        review_status=review_status,
        inspection_plan_id=plan_id,
        deleted_at=deleted_at,
    )


async def _master_operations():
    plain = await Operation.create(tenant_id=TENANT, code="OP-PLAIN", name="普通工序")
    plan = await Operation.create(
        tenant_id=TENANT, code="OP-PLAN", name="方案质检工序",
        inspection_stages={"ipqc": {"mode": "plan", "plan_id": PLAN_ID}},
    )
    return plain, plan


async def _picking(code, work_order_id, status):
    return await ProductionPicking.create(
        tenant_id=TENANT, picking_code=code, work_order_id=work_order_id, status=status
    )


async def _item(picking_id, work_order_id, picked, *, material_id=1, deleted_at=None):
    return await ProductionPickingItem.create(
        tenant_id=TENANT,
        picking_id=picking_id,
        work_order_id=work_order_id,
        material_id=material_id,
        material_code=f"M-{material_id}",
        material_name="物料",
        material_unit="个",
        required_quantity=Decimal("10"),
        remaining_quantity=Decimal("10"),
        picked_quantity=Decimal(picked),
        deleted_at=deleted_at,
    )


async def _seed_progress_scenario():
    """口诀见各行行尾注释；期望值在 test_progress_matches_reference 里逐张写死。"""
    plain, plan = await _master_operations()
    wos = {}
    wos["reported"] = a = await _work_order("WO-A", 10)
    await _operation(a, 1, 6, operation_id=plain.id)  # 免检：报工合格 6/10
    wos["two_steps"] = b = await _work_order("WO-B", 10)
    await _operation(b, 1, 10, operation_id=plain.id)
    await _operation(b, 2, 2.5, operation_id=plain.id)  # 取末道：2.5/10
    wos["zero_quantity"] = c = await _work_order("WO-C", 0)
    await _operation(c, 1, 5, operation_id=plain.id)  # 计划数量 0 → 0%
    wos["no_operation"] = d = await _work_order("WO-D", 10)  # 没有工序 → 0%
    wos["plan_partially_inspected"] = e = await _work_order("WO-E", 10)
    await _operation(e, 1, 9, operation_id=plan.id)  # 报了 9，方案质检只认放行的检验单
    await _inspection(e, plan.id, 3)
    await _inspection(e, plan.id, 4, review_status="待审核")  # 需审核时未审核不放行
    await _inspection(e, plan.id, 2)
    await _inspection(e, plan.id, 100, deleted_at=DELETED_AT)  # 软删的不算
    wos["plan_not_inspected"] = f = await _work_order("WO-F", 10)
    await _operation(f, 1, 8, operation_id=plan.id)  # 方案质检一张检验单都没有 → 0%
    wos["deleted_last_step"] = g = await _work_order("WO-G", 10)
    await _operation(g, 2, 10, operation_id=plain.id, deleted_at=DELETED_AT)
    await _operation(g, 1, 4, operation_id=plain.id)  # 末道已软删 → 取 4/10
    wos["stamped_plan"] = h = await _work_order("WO-H", 10)
    await _operation(h, 1, 9, operation_id=plain.id, stamped_plan_id=STAMPED_PLAN_ID)  # 工序落章盖过主数据
    await _inspection(h, plain.id, 7, plan_id=STAMPED_PLAN_ID)  # 7/10
    wos["other_tenant"] = await _work_order("WO-T2", 10, tenant_id=OTHER_TENANT)
    return wos


@pytest_asyncio.fixture
async def db():
    await init_sqlite_models(*MODEL_MODULES)
    yield
    await Tortoise.close_connections()


@pytest.fixture
def ipqc_enabled():
    with (
        patch.object(
            operation_transfer_service, "get_quality_effective_config", AsyncMock(return_value=QUALITY_CONFIG)
        ),
        patch.object(
            work_order_progress_context, "get_quality_effective_config", AsyncMock(return_value=QUALITY_CONFIG)
        ),
    ):
        yield


# ---------------------------------------------------------------- 撤销阻断下游：6 条 → 1 条
@pytest.mark.asyncio
async def test_revoke_blocking_matches_per_table_queries_in_one_statement(db, count_sql):
    report = dict(
        work_order_code="WO", work_order_name="工单", operation_id=1, operation_code="OP-10",
        operation_name="工序", reported_quantity=Decimal("1"), qualified_quantity=Decimal("1"),
        unqualified_quantity=Decimal("0"), work_hours=Decimal("1"), reported_at=datetime(2026, 12, 9),
    )
    await ReportingRecord.create(tenant_id=TENANT, work_order_id=1, **report)
    # 软删的报工、别的租户的报工不阻止撤回
    await ReportingRecord.create(tenant_id=TENANT, work_order_id=10, deleted_at=DELETED_AT, **report)
    await ReportingRecord.create(tenant_id=OTHER_TENANT, work_order_id=11, **report)
    await ProductionPicking.create(tenant_id=TENANT, picking_code="PK-2", work_order_id=2, status="已确认")
    # 已作废 / 已取消的领料、退料、入库、委外单不阻止撤回
    await ProductionPicking.create(tenant_id=TENANT, picking_code="PK-3", work_order_id=3, status="已作废")
    await ProductionPicking.create(tenant_id=TENANT, picking_code="PK-4", work_order_id=4, status="cancelled")
    await ProductionReturn.create(
        tenant_id=TENANT, return_code="RT-5", work_order_id=5, work_order_code="WO-5", warehouse_id=1, warehouse_name="仓"
    )
    await FinishedGoodsReceipt.create(
        tenant_id=TENANT, receipt_code="FG-6", work_order_id=6, warehouse_id=1, warehouse_name="仓"
    )
    await SemiFinishedGoodsReceipt.create(
        tenant_id=TENANT, receipt_code="SF-7", work_order_id=7, warehouse_id=1, warehouse_name="仓", status="已作废"
    )
    outsource = dict(
        work_order_code="WO", work_order_operation_id=1, operation_id=1, operation_code="OP-10",
        operation_name="工序", supplier_id=1, supplier_code="S-1", supplier_name="供应商", outsource_quantity=Decimal("1"),
    )
    await OutsourceOrder.create(tenant_id=TENANT, code="OS-8", work_order_id=8, **outsource)
    await OutsourceOrder.create(tenant_id=TENANT, code="OS-9", work_order_id=9, status="cancelled", **outsource)
    # 12：六张表都没有

    ids = list(range(1, 13))
    expected = await _reference_revoke_blocking(TENANT, ids)
    async with count_queries() as counter:
        actual = await WorkOrderService().batch_work_orders_have_revoke_blocking_downstream(TENANT, ids)
    assert counter.count == 1
    assert actual == expected == {
        1: True, 2: True, 3: False, 4: False, 5: True, 6: True,
        7: False, 8: True, 9: False, 10: False, 11: False, 12: False,
    }
    assert await WorkOrderService().batch_work_orders_have_revoke_blocking_downstream(TENANT, []) == {}


# ---------------------------------------------------------------- 可退领料：4 条 → 3 条
@pytest.mark.asyncio
async def test_returnable_picking_matches_reference_in_three_statements(db, count_sql):
    # 表头挂在本工单、已确认、有已领明细；同一张单另一条明细也挂在本工单
    picking = await _picking("PK-21", 21, "已确认")
    await _item(picking.id, 21, 5)
    await _item(picking.id, 21, 1, material_id=2)
    # 已确认但没有已领数量
    picking = await _picking("PK-22", 22, "已确认")
    await _item(picking.id, 22, 0)
    # 有已领明细，但领料单还是草稿
    picking = await _picking("PK-23", 23, "草稿")
    await _item(picking.id, 23, 3)
    # 合并领料：表头挂在别的工单，明细行挂在本工单
    picking = await _picking("PK-24", 99, "picked")
    await _item(picking.id, 24, 3)
    # 明细行挂在本工单，但领料单还是草稿
    picking = await _picking("PK-25", 99, "草稿")
    await _item(picking.id, 25, 3)
    # 明细行已软删
    picking = await _picking("PK-26", 26, "已确认")
    await _item(picking.id, 26, 3, deleted_at=DELETED_AT)
    # 27：没有领料

    ids = list(range(21, 28))
    expected = await _reference_returnable(TENANT, ids)
    async with count_queries() as counter:
        actual = await ProductionReturnService().batch_work_orders_have_returnable_picking(TENANT, ids)
    assert counter.count == 3
    # 26：明细行虽已软删，但「领料单下有没有已领明细」那一步不排除软删行（改造前后同口径）
    assert actual == expected
    assert actual == {21: True, 22: False, 23: False, 24: True, 25: False, 26: True, 27: False}


@pytest.mark.asyncio
async def test_returnable_picking_without_any_picking_stops_after_two_statements(db, count_sql):
    await _work_order("WO-1", 10)
    async with count_queries() as counter:
        actual = await ProductionReturnService().batch_work_orders_have_returnable_picking(TENANT, [1])
    assert counter.count == 2
    assert actual == {1: False}


# ---------------------------------------------------------------- 完工进度：一份上下文，条数不随工单数增长
@pytest.mark.asyncio
@pytest.mark.parametrize("audit_required, expected_plan_progress", [(True, 50.0), (False, 90.0)])
async def test_progress_matches_reference(db, ipqc_enabled, audit_required, expected_plan_progress):
    wos = await _seed_progress_scenario()
    page = [
        wos["reported"], wos["two_steps"], wos["zero_quantity"], wos["no_operation"],
        wos["plan_partially_inspected"], wos["plan_not_inspected"], wos["deleted_last_step"], wos["stamped_plan"],
    ]
    expected = {
        int(wos["reported"].id): 60.0,
        int(wos["two_steps"].id): 25.0,
        int(wos["zero_quantity"].id): 0.0,
        int(wos["no_operation"].id): 0.0,
        int(wos["plan_partially_inspected"].id): expected_plan_progress,  # 需审核 3+2；免审核 3+4+2
        int(wos["plan_not_inspected"].id): 0.0,
        int(wos["deleted_last_step"].id): 40.0,
        int(wos["stamped_plan"].id): 70.0,
    }
    async with count_queries() as counter:
        context = await load_work_order_progress_context(
            TENANT, page, process_inspection_audit_required=audit_required
        )
        actual = await compute_work_order_downstream_push_progress(page, context)
    assert counter.count == 3  # 工序 + 过程检验 + 工序检验场景
    assert actual == expected
    assert actual == await _reference_progress(TENANT, page, audit_required)
    # 别的租户的工单不在上下文里：算了也不给结果
    assert int(wos["other_tenant"].id) not in actual
    # 服务入口不带上下文时自己取，结果相同
    assert await WorkOrderService()._batch_work_order_downstream_push_progress(
        TENANT, page, process_inspection_audit_required=audit_required
    ) == expected


@pytest.mark.asyncio
async def test_progress_sql_does_not_grow_with_work_orders(db, ipqc_enabled):
    _, plan = await _master_operations()
    serial = 0

    async def seed(size):
        nonlocal serial
        for _ in range(size):
            serial += 1
            # 方案质检却没有检验单：改造前每一张都要补查一次
            wo = await _work_order(f"WO-N{serial}", 10)
            await _operation(wo, 1, 8, operation_id=plan.id)

    async def run():
        work_orders = list(await WorkOrder.all())
        context = await load_work_order_progress_context(
            TENANT, work_orders, process_inspection_audit_required=True
        )
        return await compute_work_order_downstream_push_progress(work_orders, context)

    # 取工单 1 条 + 固定 3 条（工序、过程检验、工序检验场景）
    counts = await assert_constant_query_count(seed=seed, run=run, sizes=(1, 20), label="工单完工进度")
    assert counts == {1: 4, 20: 4}
    # 对照答案在同一批数据上逐张补查：条数随工单数线性增长
    work_orders = list(await WorkOrder.all())
    async with count_queries() as counter:
        await _reference_progress(TENANT, work_orders, True)
    assert counter.count == 3 + len(work_orders)


# ---------------------------------------------------------------- 拆分子单：整棵树取一次
@pytest.mark.asyncio
async def test_split_descendants_walk_every_level(db):
    root = await _work_order("WO-R", 10)
    child_a = await _work_order("WO-R-A", 4, parent=root)
    child_b = await _work_order("WO-R-B", 3, parent=root)
    grandchild = await _work_order("WO-R-A-1", 2, parent=child_a)
    deleted = await _work_order("WO-R-X", 1, parent=root)
    await WorkOrder.filter(id=deleted.id).update(deleted_at=DELETED_AT)
    await _work_order("WO-T2", 1, tenant_id=OTHER_TENANT, parent=root)

    async with count_queries() as counter:
        rows = await WorkOrderTreeService().collect_split_descendants(TENANT, [root.id])
    assert counter.count == 3  # 根 → 子 → 孙，再查一层确认没有曾孙
    assert sorted(row.id for row in rows) == sorted((child_a.id, child_b.id, grandchild.id))
    assert await WorkOrderTreeService().collect_split_descendants(TENANT, []) == []


# ---------------------------------------------------------------- 齐套率定向重算
async def _record_refresh(tenant_id, work_order_ids):
    """替掉真实的齐套率计算：记下被点名的工单，并给它们写一个可辨认的落库值。"""
    for wo_id in work_order_ids:
        await WorkOrder.filter(tenant_id=tenant_id, id=wo_id).update(readiness_rate=Decimal("88.5"))
    return len(work_order_ids)


@pytest.mark.asyncio
async def test_targeted_readiness_refreshes_only_the_named_rows_on_page(db):
    first = await _work_order("WO-1", 10)
    second = await _work_order("WO-2", 10)
    third = await _work_order("WO-3", 10)
    off_page = await _work_order("WO-OFF", 10)
    page = list(await WorkOrder.filter(tenant_id=TENANT).exclude(id=off_page.id).order_by("code"))
    refresh = AsyncMock(side_effect=_record_refresh)

    with patch.object(WorkOrderReadinessService, "refresh_work_orders", refresh):
        # 指定：第二张、不在当前页的一张、非法片段、重复
        refreshed, rows = await WorkOrderService()._refresh_list_readiness(
            TENANT, page, query=WorkOrder.filter(tenant_id=TENANT), order_clause="code",
            skip=0, limit=20, refresh_readiness_ids=f"{second.id}, {off_page.id},abc,{second.id}",
            include_readiness=False,
        )
    assert refreshed is True
    refresh.assert_awaited_once_with(TENANT, [second.id])
    assert [row.id for row in rows] == [wo.id for wo in page]  # 不重查整页，还是原来那批实例
    assert [row.readiness_rate for row in rows] == [None, Decimal("88.5"), None]
    # 没点名的工单落库值没动
    assert (await WorkOrder.get(id=first.id)).readiness_rate is None
    assert (await WorkOrder.get(id=off_page.id)).readiness_rate is None

    # 点名的都不在当前页：不重算；即使带了 include_readiness 也不整页重算
    refresh.reset_mock()
    refreshed, rows = await WorkOrderService()._refresh_list_readiness(
        TENANT, page, query=WorkOrder.filter(tenant_id=TENANT), order_clause="code",
        skip=0, limit=20, refresh_readiness_ids=f"{off_page.id},abc", include_readiness=True,
    )
    assert refreshed is False and rows is page
    refresh.assert_not_awaited()

    # 什么都不指定：只读落库值
    refresh.reset_mock()
    refreshed, rows = await WorkOrderService()._refresh_list_readiness(
        TENANT, page, query=WorkOrder.filter(tenant_id=TENANT), order_clause="code",
        skip=0, limit=20, refresh_readiness_ids=None, include_readiness=False,
    )
    assert refreshed is False and rows is page
    refresh.assert_not_awaited()


@pytest.mark.asyncio
async def test_whole_page_readiness_refresh_requeries_the_page(db):
    await _work_order("WO-1", 10)
    await _work_order("WO-2", 10)
    page = list(await WorkOrder.filter(tenant_id=TENANT))
    refresh = AsyncMock(side_effect=_record_refresh)

    with patch.object(WorkOrderReadinessService, "refresh_work_orders", refresh):
        refreshed, rows = await WorkOrderService()._refresh_list_readiness(
            TENANT, page, query=WorkOrder.filter(tenant_id=TENANT), order_clause="code",
            skip=0, limit=20, refresh_readiness_ids=None, include_readiness=True,
        )
    assert refreshed is False  # 不是定向重算：树上从未算过的拆分子单仍由挂树处补算
    refresh.assert_awaited_once_with(TENANT, [wo.id for wo in page])
    assert [row.readiness_rate for row in rows] == [Decimal("88.5"), Decimal("88.5")]
    assert not any(row is wo for row in rows for wo in page)  # 重查过，是新实例


def test_refresh_id_param_parsing():
    assert _parse_work_order_id_param("3, 5,abc,3,0,-1") == [3, 5]
    assert _parse_work_order_id_param(None) == []
    assert _parse_work_order_id_param("") == []
