"""报工记录 / 报废记录 / 返工单的对象快照与经办部门（内存桩，不依赖数据库）。

批次 4 生产（三）：
- 报工记录记工单产品快照（id / 编码 / 名称取工单，规格型号 / 单位取物料主数据）、经办部门
  （生产人员所在部门，小组报工或生产人员没有部门时取记录人所在部门）、附件，创建人 = 记录人；
- 从报工开报废：产品与经办部门从报工记录带，报废日期没填取报工时间当天；
- 返工单记返工日期（没填取建单当天）、原工单车间、经办部门（传了部门用部门主数据，没传取原工单生产部门，
  再没有取制单人所在部门）、产品规格型号 / 单位；
- 返工报工与工单报工同一口径；报废确认时把最后修改人写成确认人。
"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from datetime import date, datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.kuaizhizao.schemas.rework_order import ReworkOrderCreate, ReworkOrderUpdate, ReworkReportingCreate
from apps.kuaizhizao.schemas.reporting_record import ReportingRecordCreate
from apps.kuaizhizao.schemas.scrap_record import ScrapRecordCreateFromReporting
from apps.kuaizhizao.services import defect_record_service as defect_mod
from apps.kuaizhizao.services import rework_order_service as rw
from apps.kuaizhizao.services import reporting_service as rs
from apps.kuaizhizao.services import scrap_record_service as scrap_mod
from apps.kuaizhizao.utils import production_record_snapshot as prs
from core.utils.timezone_utils import to_site_date
from infra.models.user import User

D = Decimal
ATTACHMENTS = [{"name": "现场照片.png", "url": "/files/a.png"}]


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    """最小的 filter() 替身：可链式收窄，first / all / exists / count 返回同一组行。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []

    def filter(self, **kwargs: Any):
        return self

    def select_for_update(self):
        return self

    def exclude(self, **kwargs: Any):
        return self

    def order_by(self, *args: Any, **kwargs: Any):
        return self

    def only(self, *args: Any, **kwargs: Any):
        return self

    async def first(self):
        return self.rows[0] if self.rows else None

    async def all(self):
        return list(self.rows)

    async def exists(self):
        return bool(self.rows)

    async def count(self):
        return len(self.rows)

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        for row in self.rows:
            for key, value in kwargs.items():
                setattr(row, key, value)
        return len(self.rows)


class _UserRows(_Rows):
    """User.filter(...).values_list('id', 'department_id') 的替身：返回 (用户, 部门) 列表。"""

    def __init__(self, pairs: List[Any]):
        super().__init__()
        self.pairs = list(pairs)

    async def values_list(self, *fields: Any, **kwargs: Any):
        return list(self.pairs)


class _Saveable(SimpleNamespace):
    saved = 0

    async def save(self, update_fields: Any = None):
        self.saved += 1


def _capture(rows: Dict[str, Any], extra: Dict[str, Any]) -> Any:
    """Model.create 的替身：记下入参，返回一个带审计字段的可保存对象。"""

    async def _create(**kwargs: Any):
        rows.clear()
        rows.update(kwargs)
        data = dict(kwargs)
        data.update(extra)
        return _Saveable(**data)

    return _create


def _master_patches(stack: ExitStack, *, material: Any, unit_name: str = "件") -> None:
    """物料主数据快照用的两个查询：物料行与单位目录名称。"""
    from apps.master_data.models.material import Material
    from apps.master_data.services import sync_association_service

    stack.enter_context(patch.object(Material, "get_or_none", new=AsyncMock(return_value=material)))
    stack.enter_context(
        patch.object(
            sync_association_service,
            "material_snapshot_unit_name",
            new=AsyncMock(return_value=unit_name),
        )
    )


def _department_patches(stack: ExitStack, *, user_departments: List[Any], departments: Dict[int, str]) -> None:
    """部门解析用的两个查询：用户所在部门、部门主数据。"""
    from core.models.department import Department

    stack.enter_context(
        patch.object(User, "filter", new=MagicMock(return_value=_UserRows(user_departments)))
    )

    async def _get_department(**kwargs: Any):
        dept_id = kwargs.get("id")
        if dept_id in departments:
            return SimpleNamespace(id=dept_id, name=departments[dept_id])
        return None

    stack.enter_context(patch.object(Department, "get_or_none", new=_get_department))


def _work_center_patches(stack: ExitStack, *, centers: Dict[int, str]) -> None:
    """工作中心名称快照用的查询：工作中心主数据。"""
    from apps.master_data.models.factory import WorkCenter

    async def _get_center(**kwargs: Any):
        center_id = kwargs.get("id")
        if center_id in centers:
            return SimpleNamespace(id=center_id, name=centers[center_id])
        return None

    stack.enter_context(patch.object(WorkCenter, "get_or_none", new=_get_center))


def _business_config(**overrides: Any) -> MagicMock:
    config = MagicMock()
    config.return_value = SimpleNamespace(
        get_material_shortage_block_level=AsyncMock(return_value=0),
        get_work_order_picking_policy=AsyncMock(return_value={}),
        get_business_config=AsyncMock(
            return_value={"parameters": {"reporting": {"auto_approve": False}}}
        ),
        check_audit_required=AsyncMock(return_value=True),
        require_operation_dispatch=AsyncMock(return_value=False),
        **overrides,
    )
    return config


# ---------------------------------------------------------------------------
# 快照工具
# ---------------------------------------------------------------------------


def test_work_order_product_snapshot_takes_identity_from_work_order_and_rest_from_material():
    material = SimpleNamespace(specification="500*500", model="M1")
    work_order = SimpleNamespace(product_id=10, product_code=" P010 ", product_name="产品十")

    async def _run():
        with ExitStack() as stack:
            _master_patches(stack, material=material, unit_name="台")
            return await prs.load_work_order_product_snapshot(1, work_order)

    snapshot = asyncio.run(_run())
    assert snapshot == {
        "product_id": 10,
        "product_code": "P010",
        "product_name": "产品十",
        "product_spec": "500*500",
        "product_model": "M1",
        "product_unit": "台",
    }


def test_product_master_snapshot_leaves_blanks_when_material_missing():
    async def _run():
        with ExitStack() as stack:
            from apps.master_data.models.material import Material

            stack.enter_context(patch.object(Material, "get_or_none", new=AsyncMock(return_value=None)))
            missing = await prs.load_product_master_snapshot(1, 99)
            no_id = await prs.load_product_master_snapshot(1, None)
            return missing, no_id

    missing, no_id = asyncio.run(_run())
    blank = {"product_spec": None, "product_model": None, "product_unit": None}
    assert missing == blank
    assert no_id == blank


def test_snapshot_from_record_helpers_copy_source_values():
    record = SimpleNamespace(
        product_id=10,
        product_code="P010",
        product_name="产品十",
        product_spec="500*500",
        product_model=None,
        product_unit="台",
        department_id=20,
        department_name=" 生产部 ",
    )
    assert prs.product_snapshot_from_record(record) == {
        "product_id": 10,
        "product_code": "P010",
        "product_name": "产品十",
        "product_spec": "500*500",
        "product_model": None,
        "product_unit": "台",
    }
    assert prs.department_snapshot_from_record(record) == {
        "department_id": 20,
        "department_name": "生产部",
    }
    work_order = SimpleNamespace(workshop_id=40, workshop_name="一车间")
    assert prs.workshop_snapshot_from_work_order(work_order) == {
        "workshop_id": 40,
        "workshop_name": "一车间",
    }


def test_work_center_snapshot_takes_name_from_master_and_leaves_blank_when_missing():
    async def _run():
        with ExitStack() as stack:
            _work_center_patches(stack, centers={4: " 二线 "})
            found = await prs.load_work_center_snapshot(1, 4)
            missing = await prs.load_work_center_snapshot(1, 99)
            no_id = await prs.load_work_center_snapshot(1, None)
            return found, missing, no_id

    found, missing, no_id = asyncio.run(_run())
    assert found == {"work_center_id": 4, "work_center_name": "二线"}
    # 工作中心不存在：只保留 id，名称留空，不猜
    assert missing == {"work_center_id": 99, "work_center_name": None}
    assert no_id == {"work_center_id": None, "work_center_name": None}


# ---------------------------------------------------------------------------
# 报工记录
# ---------------------------------------------------------------------------


def _reporting_create_input(**overrides: Any) -> ReportingRecordCreate:
    data = dict(
        work_order_id=1,
        work_order_code="WO1",
        work_order_name="工单一",
        operation_id=50,
        operation_code="OP50",
        operation_name="工序五十",
        worker_id=7,
        worker_name="王五",
        reported_quantity=D("10"),
        qualified_quantity=D("10"),
        unqualified_quantity=D("0"),
        work_hours=D("1"),
        reported_at=datetime(2026, 12, 7, 9, 30, tzinfo=timezone.utc),
        attachments=ATTACHMENTS,
    )
    data.update(overrides)
    return ReportingRecordCreate(**data)


def _run_reporting_create(created: Dict[str, Any], *, reporting_data: ReportingRecordCreate):
    work_order = _Saveable(
        id=1,
        tenant_id=1,
        code="WO1",
        name="工单一",
        status="in_progress",
        is_frozen=False,
        product_id=10,
        product_code="P010",
        product_name="产品十",
        quantity=D("100"),
        completed_quantity=D("0"),
        qualified_quantity=D("0"),
        created_by=3,
        updated_by=3,
    )
    operation = _Saveable(
        id=5,
        tenant_id=1,
        work_order_id=1,
        operation_code="OP50",
        operation_name="工序五十",
        reporting_type="quantity",
        status="in_progress",
        completed_quantity=D("0"),
        qualified_quantity=D("0"),
        unqualified_quantity=D("0"),
        sequence=1,
    )
    recorder = SimpleNamespace(id=3, full_name="张三", username="zhangsan")

    async def _run():
        from apps.kuaizhizao.models.outsource_order import OutsourceOrder
        from apps.kuaizhizao.services import inspection_policy_service, over_report_rules, operation_jump_rules
        from apps.kuaizhizao.services import quality_fai_service, work_order_service
        from apps.kuaizhizao.services import manual_create_auto_lifecycle

        with ExitStack() as stack:
            stack.enter_context(patch.object(rs, "in_transaction", new=lambda *a, **k: _FakeTx()))
            stack.enter_context(patch.object(rs.WorkOrder, "get_or_none", new=AsyncMock(return_value=work_order)))
            stack.enter_context(patch.object(rs.WorkOrder, "filter", new=MagicMock(return_value=_Rows([work_order]))))
            stack.enter_context(
                patch.object(rs.WorkOrderOperation, "filter", new=MagicMock(return_value=_Rows([operation])))
            )
            stack.enter_context(patch.object(OutsourceOrder, "filter", new=MagicMock(return_value=_Rows([]))))
            stack.enter_context(patch.object(User, "get_or_none", new=AsyncMock(return_value=recorder)))
            stack.enter_context(
                patch.object(rs.ReportingRecord, "get_or_none", new=AsyncMock(return_value=None))
            )
            stack.enter_context(
                patch.object(rs.ReportingRecord, "filter", new=MagicMock(return_value=_Rows([])))
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingRecord,
                    "create",
                    new=_capture(
                        created,
                        {"id": 900, "uuid": "u-900", "created_at": datetime.now(timezone.utc),
                         "updated_at": datetime.now(timezone.utc)},
                    ),
                )
            )
            stack.enter_context(patch.object(rs, "BusinessConfigService", new=_business_config()))
            stack.enter_context(
                patch.object(
                    rs,
                    "_resolve_work_order_operation_for_reporting",
                    new=AsyncMock(return_value=operation),
                )
            )
            stack.enter_context(
                patch.object(rs, "_compute_operation_reportable_remaining", new=AsyncMock(return_value=D("100")))
            )
            stack.enter_context(
                patch.object(
                    inspection_policy_service, "get_quality_effective_config", new=AsyncMock(return_value={"gate": {}})
                )
            )
            stack.enter_context(
                patch.object(
                    quality_fai_service,
                    "FaiOrderService",
                    new=MagicMock(return_value=SimpleNamespace(assert_mass_reporting_allowed=AsyncMock())),
                )
            )
            stack.enter_context(
                patch.object(operation_jump_rules, "validate_reporting_respects_jump_gates", new=AsyncMock())
            )
            stack.enter_context(
                patch.object(
                    over_report_rules,
                    "resolve_effective_over_report_async",
                    new=AsyncMock(return_value=(D("0"), D("0"))),
                )
            )
            stack.enter_context(
                patch.object(
                    work_order_service.WorkOrderService,
                    "assert_reporting_qty_within_confirmed_picking_if_required",
                    new=AsyncMock(),
                )
            )
            stack.enter_context(
                patch.object(
                    manual_create_auto_lifecycle, "apply_manual_create_auto_submit", new=AsyncMock(return_value=False)
                )
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingService, "_sync_pending_inbound_receipts_if_needed", new=AsyncMock()
                )
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingService,
                    "_resolve_inbound_warehouse_for_reporting",
                    new=AsyncMock(return_value=(None, None)),
                )
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingService, "_refresh_performance_after_approved_reporting", new=AsyncMock()
                )
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingService, "_push_kingdee_production_report_after_approved", new=AsyncMock()
                )
            )
            _master_patches(stack, material=SimpleNamespace(specification="500*500", model="M1"))
            _department_patches(stack, user_departments=[(7, 20), (3, 21)], departments={20: "生产部", 21: "计划部"})
            return await rs.ReportingService().create_reporting_record(
                tenant_id=1, reporting_data=reporting_data, reported_by=3, entry_mode="manual"
            )

    return asyncio.run(_run())


def test_reporting_create_records_product_department_attachments_and_creator():
    created: Dict[str, Any] = {}
    resp = _run_reporting_create(created, reporting_data=_reporting_create_input())

    assert (created["product_id"], created["product_code"], created["product_name"]) == (10, "P010", "产品十")
    assert (created["product_spec"], created["product_model"], created["product_unit"]) == ("500*500", "M1", "件")
    # 生产人员（7）在「生产部」，部门跟生产人员走，不取记录人（3）的「计划部」
    assert (created["department_id"], created["department_name"]) == (20, "生产部")
    assert created["attachments"] == ATTACHMENTS
    assert (created["created_by"], created["created_by_name"]) == (3, "张三")
    assert (resp.product_name, resp.product_unit, resp.department_name) == ("产品十", "件", "生产部")
    assert resp.attachments == ATTACHMENTS


def test_reporting_create_team_report_falls_back_to_recorder_department():
    created: Dict[str, Any] = {}
    reporting_data = _reporting_create_input(
        worker_id=None, worker_name="", team_id=9, team_name="一组"
    )
    _run_reporting_create(created, reporting_data=reporting_data)

    # 小组报工没有生产人员：部门取记录人（3）所在的「计划部」
    assert (created["department_id"], created["department_name"]) == (21, "计划部")
    assert created["team_id"] == 9


# ---------------------------------------------------------------------------
# 报废记录
# ---------------------------------------------------------------------------


def _reporting_record_for_scrap(**overrides: Any) -> _Saveable:
    base = dict(
        id=900,
        tenant_id=1,
        work_order_id=1,
        work_order_code="WO1",
        operation_id=50,
        operation_code="OP50",
        operation_name="工序五十",
        unqualified_quantity=D("5"),
        product_id=10,
        product_code="P010",
        product_name="产品十",
        product_spec="500*500",
        product_model="M1",
        product_unit="台",
        department_id=20,
        department_name="生产部",
        reported_at=datetime(2026, 12, 6, 17, 30, tzinfo=timezone.utc),
    )
    base.update(overrides)
    return _Saveable(**base)


def _run_record_scrap(created: Dict[str, Any], *, reporting_record: Any, scrap_data: ScrapRecordCreateFromReporting):
    work_order = _Saveable(id=1, tenant_id=1, code="WO1", product_id=10, product_code="WO1-P", product_name="工单上的产品")

    async def _run():
        with ExitStack() as stack:
            stack.enter_context(patch.object(rs, "in_transaction", new=lambda *a, **k: _FakeTx()))
            stack.enter_context(
                patch.object(rs.ReportingRecord, "get_or_none", new=AsyncMock(return_value=reporting_record))
            )
            stack.enter_context(patch.object(rs.WorkOrder, "get_or_none", new=AsyncMock(return_value=work_order)))
            stack.enter_context(
                patch.object(
                    defect_mod,
                    "DefectRecordService",
                    new=MagicMock(
                        return_value=SimpleNamespace(
                            get_reporting_unqualified_remaining=AsyncMock(return_value=(D("5"), D("0"), D("0"))),
                            _assert_reporting_unqualified_budget=MagicMock(),
                        )
                    ),
                )
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingRecord,
                    "create",
                    new=_capture(created, {"id": 1}),
                )
            )
            stack.enter_context(patch.object(rs.ReportingService, "generate_code", new=AsyncMock(return_value="SC1")))
            stack.enter_context(
                patch.object(
                    rs.ReportingService, "get_user_info", new=AsyncMock(return_value={"name": "张三"})
                )
            )
            stack.enter_context(
                patch.object(rs.ReportingService, "_update_work_order_unqualified_quantity", new=AsyncMock())
            )
            stack.enter_context(
                patch.object(
                    rs.ScrapRecord,
                    "create",
                    new=_capture(
                        created,
                        {"id": 70, "uuid": "u-70", "created_at": datetime.now(timezone.utc),
                         "updated_at": datetime.now(timezone.utc)},
                    ),
                )
            )
            return await rs.ReportingService().record_scrap(
                tenant_id=1, reporting_record_id=900, scrap_data=scrap_data, created_by=3
            )

    return asyncio.run(_run())


def test_scrap_from_reporting_carries_product_department_and_defaults_date_to_report_day():
    created: Dict[str, Any] = {}
    scrap_data = ScrapRecordCreateFromReporting(
        scrap_quantity=D("2"),
        scrap_reason="尺寸超差",
        scrap_type="quality",
        attachments=ATTACHMENTS,
    )
    resp = _run_record_scrap(
        created,
        reporting_record=_reporting_record_for_scrap(),
        scrap_data=scrap_data,
    )

    # 产品六个字段原样来自报工记录的快照（不是工单上的 WO1-P），不再回查工单
    assert (created["product_id"], created["product_code"], created["product_name"]) == (10, "P010", "产品十")
    assert (created["product_spec"], created["product_model"], created["product_unit"]) == ("500*500", "M1", "台")
    assert (created["department_id"], created["department_name"]) == (20, "生产部")
    # 报废日期没填：取报工时间的站点日历日（UTC 17:30 在东八区已是次日）
    assert created["scrap_date"] == to_site_date(datetime(2026, 12, 6, 17, 30, tzinfo=timezone.utc))
    assert created["attachments"] == ATTACHMENTS
    assert (resp.scrap_date, resp.product_unit, resp.department_name) == (
        to_site_date(datetime(2026, 12, 6, 17, 30, tzinfo=timezone.utc)),
        "台",
        "生产部",
    )


def test_scrap_from_reporting_respects_explicit_date_and_takes_work_order_product_when_report_has_none():
    created: Dict[str, Any] = {}
    scrap_data = ScrapRecordCreateFromReporting(
        scrap_quantity=D("1"), scrap_reason="来料裂纹", scrap_date=date(2026, 12, 1)
    )

    async def _run():
        with ExitStack() as stack:
            _master_patches(stack, material=SimpleNamespace(specification="500*500", model="M1"), unit_name="台")
            stack.enter_context(
                patch.object(rs, "in_transaction", new=lambda *a, **k: _FakeTx())
            )
            stack.enter_context(
                patch.object(
                    rs.ReportingRecord,
                    "get_or_none",
                    new=AsyncMock(return_value=_reporting_record_for_scrap(product_id=None)),
                )
            )
            stack.enter_context(
                patch.object(
                    rs.WorkOrder,
                    "get_or_none",
                    new=AsyncMock(
                        return_value=_Saveable(
                            id=1, tenant_id=1, code="WO1", product_id=10, product_code="P010", product_name="产品十"
                        )
                    ),
                )
            )
            stack.enter_context(
                patch.object(
                    defect_mod,
                    "DefectRecordService",
                    new=MagicMock(
                        return_value=SimpleNamespace(
                            get_reporting_unqualified_remaining=AsyncMock(return_value=(D("5"), D("0"), D("0"))),
                            _assert_reporting_unqualified_budget=MagicMock(),
                        )
                    ),
                )
            )
            stack.enter_context(
                patch.object(
                    rs.ScrapRecord,
                    "create",
                    new=_capture(created, {"id": 71, "uuid": "u-71", "created_at": datetime.now(timezone.utc),
                                           "updated_at": datetime.now(timezone.utc)}),
                )
            )
            stack.enter_context(patch.object(rs.ReportingService, "generate_code", new=AsyncMock(return_value="SC2")))
            stack.enter_context(
                patch.object(rs.ReportingService, "get_user_info", new=AsyncMock(return_value={"name": "张三"}))
            )
            stack.enter_context(
                patch.object(rs.ReportingService, "_update_work_order_unqualified_quantity", new=AsyncMock())
            )
            return await rs.ReportingService().record_scrap(
                tenant_id=1, reporting_record_id=900, scrap_data=scrap_data, created_by=3
            )

    asyncio.run(_run())

    # 报工记录没带产品快照（迁移与新代码之间落库的记录）：按工单补产品，规格型号 / 单位取物料主数据
    assert (created["product_id"], created["product_code"], created["product_name"]) == (10, "P010", "产品十")
    assert created["product_unit"] == "台"
    assert created["scrap_date"] == date(2026, 12, 1)


def test_scrap_list_by_reporting_returns_full_records():
    scrap = _Saveable(
        id=70,
        uuid="u-70",
        tenant_id=1,
        code="SC1",
        scrap_date=date(2026, 12, 7),
        reporting_record_id=900,
        work_order_id=1,
        work_order_code="WO1",
        operation_id=50,
        operation_code="OP50",
        operation_name="工序五十",
        product_id=10,
        product_code="P010",
        product_name="产品十",
        product_unit="台",
        department_id=20,
        department_name="生产部",
        scrap_quantity=D("2"),
        scrap_reason="尺寸超差",
        scrap_type="quality",
        status="draft",
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    async def _run():
        with ExitStack() as stack:
            stack.enter_context(
                patch.object(scrap_mod.ScrapRecord, "filter", new=MagicMock(return_value=_Rows([scrap])))
            )
            return await scrap_mod.ScrapRecordService().list_scrap_records_by_reporting(1, 900)

    rows = asyncio.run(_run())
    assert len(rows) == 1
    assert (rows[0].scrap_date, rows[0].product_unit, rows[0].department_name, rows[0].status) == (
        date(2026, 12, 7),
        "台",
        "生产部",
        "draft",
    )


def test_scrap_approve_marks_confirmer_as_last_modifier():
    scrap = _Saveable(
        id=70,
        uuid="u-70",
        tenant_id=1,
        code="SC1",
        work_order_code="WO1",
        operation_id=50,
        operation_code="OP50",
        operation_name="工序五十",
        product_id=10,
        product_code="P010",
        product_name="产品十",
        scrap_quantity=D("2"),
        scrap_reason="尺寸超差",
        status="draft",
        warehouse_id=None,
        work_order_id=1,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
        updated_by=3,
        updated_by_name="张三",
    )
    work_order = _Saveable(id=1, tenant_id=1, completed_quantity=D("5"))

    async def _run():
        with ExitStack() as stack:
            stack.enter_context(
                patch.object(scrap_mod, "reuse_or_begin_transaction", new=lambda *a, **k: _FakeTx())
            )
            stack.enter_context(
                patch.object(scrap_mod.ScrapRecord, "get_or_none", new=AsyncMock(return_value=scrap))
            )
            stack.enter_context(
                patch.object(scrap_mod.WorkOrder, "get_or_none", new=AsyncMock(return_value=work_order))
            )
            stack.enter_context(
                patch.object(scrap_mod.ScrapRecordService, "get_user_info", new=AsyncMock(return_value={"name": "赵六"}))
            )
            stack.enter_context(
                patch.object(
                    scrap_mod.ScrapRecordService, "_update_work_order_unqualified_quantity", new=AsyncMock()
                )
            )
            return await scrap_mod.ScrapRecordService().approve_scrap_record(
                tenant_id=1, scrap_id=70, approved=True, approved_by=5
            )

    resp = asyncio.run(_run())
    assert scrap.status == "confirmed"
    assert (scrap.confirmed_by, scrap.confirmed_by_name) == (5, "赵六")
    assert (scrap.updated_by, scrap.updated_by_name) == (5, "赵六")
    assert scrap.confirmed_at is not None
    assert resp.confirmed_by_name == "赵六"


# ---------------------------------------------------------------------------
# 返工单
# ---------------------------------------------------------------------------


def _rework_create_input(**overrides: Any) -> ReworkOrderCreate:
    data = dict(
        code="FR01A2612001",
        original_work_order_id=1,
        product_id=10,
        product_code="P010",
        product_name="产品十",
        quantity=D("5"),
        rework_reason="外观划伤",
        rework_type="返工",
        routing_mode="DYNAMIC",
        start_work_order_operation_id=50,
    )
    data.update(overrides)
    return ReworkOrderCreate(**data)


def _rework_service_patches(stack: ExitStack, *, work_order: Any, created: Dict[str, Any]) -> None:
    service = rw.ReworkOrderService()
    service.business_config_service = SimpleNamespace(check_node_enabled=AsyncMock(return_value=True))
    service.get_user_info = AsyncMock(return_value={"name": "李四"})
    service._resolve_start_work_order_operation_id = AsyncMock(return_value=50)
    service._sync_start_operation_link = AsyncMock()
    service._replace_child_lines = AsyncMock()
    service._enrich_rework_order_response = AsyncMock()
    service._create_rework_document_relation = AsyncMock()
    stack.enter_context(patch.object(rw, "in_transaction", new=lambda *a, **k: _FakeTx()))
    stack.enter_context(patch.object(rw.WorkOrder, "get_or_none", new=AsyncMock(return_value=work_order)))
    stack.enter_context(patch.object(rw.ReworkOrder, "filter", new=MagicMock(return_value=_Rows([]))))
    stack.enter_context(
        patch.object(
            rw.ReworkOrder,
            "create",
            new=_capture(
                created,
                {"id": 7, "uuid": "u-7", "tenant_id": 1, "created_at": datetime.now(timezone.utc),
                 "updated_at": datetime.now(timezone.utc)},
            ),
        )
    )
    from apps.kuaizhizao.services import document_lifecycle_service, inventory_verify_reminder_service
    from apps.kuaizhizao.services import kuaizhizao_business_notification, manual_create_auto_lifecycle

    stack.enter_context(
        patch.object(document_lifecycle_service, "get_rework_order_lifecycle", new=MagicMock(return_value=None))
    )
    stack.enter_context(
        patch.object(
            inventory_verify_reminder_service.InventoryVerifyReminderService,
            "sync_after_order_saved",
            new=AsyncMock(),
        )
    )
    stack.enter_context(
        patch.object(kuaizhizao_business_notification, "dispatch_kuaizhizao_notification", new=AsyncMock())
    )
    stack.enter_context(
        patch.object(manual_create_auto_lifecycle, "apply_manual_create_auto_submit", new=AsyncMock(return_value=False))
    )
    return service


def test_rework_create_snapshots_workshop_department_product_and_defaults_date():
    created: Dict[str, Any] = {}
    work_order = SimpleNamespace(
        id=1,
        tenant_id=1,
        uuid="wo-u",
        code="WO1",
        product_id=10,
        product_code="P010",
        product_name="产品十",
        work_center_id=3,
        work_center_name="一线",
        workshop_id=40,
        workshop_name="一车间",
        manufacturing_department_id=30,
    )

    async def _run():
        with ExitStack() as stack:
            service = _rework_service_patches(stack, work_order=work_order, created=created)
            _master_patches(stack, material=SimpleNamespace(specification="500*500", model="M1"))
            _department_patches(stack, user_departments=[(3, 21)], departments={30: "冲压车间", 31: "返修组"})
            return await service.create_rework_order(
                tenant_id=1, rework_order_data=_rework_create_input(), created_by=3
            )

    resp = asyncio.run(_run())
    # 返工日期没填取建单当天；车间随原工单
    assert created["rework_date"] == to_site_date(datetime.now(timezone.utc))
    assert (created["workshop_id"], created["workshop_name"]) == (40, "一车间")
    # 没传部门：取原工单的生产部门，名称以部门主数据为准（不是制单人的部门）
    assert (created["department_id"], created["department_name"]) == (30, "冲压车间")
    assert (created["product_spec"], created["product_model"], created["product_unit"]) == ("500*500", "M1", "件")
    assert (resp.rework_date, resp.workshop_name, resp.department_name, resp.product_unit) == (
        to_site_date(datetime.now(timezone.utc)),
        "一车间",
        "冲压车间",
        "件",
    )


def test_rework_create_respects_requested_date_and_department():
    created: Dict[str, Any] = {}
    work_order = SimpleNamespace(
        id=1, uuid="wo-u", code="WO1", workshop_id=None, workshop_name=None, manufacturing_department_id=30
    )

    async def _run():
        with ExitStack() as stack:
            service = _rework_service_patches(stack, work_order=work_order, created=created)
            _master_patches(stack, material=None)
            _department_patches(stack, user_departments=[(3, 21)], departments={30: "冲压车间", 31: "返修组"})
            _work_center_patches(stack, centers={4: "二线"})
            return await service.create_rework_order(
                tenant_id=1,
                rework_order_data=_rework_create_input(
                    rework_date=date(2026, 12, 1),
                    department_id=31,
                    work_center_id=4,
                    work_center_name="页面乱填的名称",
                ),
                created_by=3,
            )

    asyncio.run(_run())
    assert created["rework_date"] == date(2026, 12, 1)
    # 传了部门：名称按部门主数据快照；传了工作中心：名称按工作中心主数据快照
    assert (created["department_id"], created["department_name"]) == (31, "返修组")
    assert (created["work_center_id"], created["work_center_name"]) == (4, "二线")
    # 物料不存在时规格型号 / 单位留空，不猜
    assert (created["product_spec"], created["product_model"], created["product_unit"]) == (None, None, None)


def test_rework_create_keeps_carried_work_center_name_when_master_row_is_gone():
    created: Dict[str, Any] = {}
    work_order = SimpleNamespace(
        id=1,
        uuid="wo-u",
        code="WO1",
        work_center_id=3,
        work_center_name="一线",
        manufacturing_department_id=30,
    )

    async def _run():
        with ExitStack() as stack:
            service = _rework_service_patches(stack, work_order=work_order, created=created)
            _master_patches(stack, material=None)
            _department_patches(stack, user_departments=[], departments={30: "冲压车间"})
            _work_center_patches(stack, centers={})
            # 从工单生成返工单：没传工作中心时沿用原工单的工作中心
            return await service.create_rework_order(
                tenant_id=1,
                rework_order_data=_rework_create_input(work_center_id=3, work_center_name="一线"),
                created_by=3,
            )

    asyncio.run(_run())
    # 主数据里已经没有这个工作中心：沿用原工单带来的名称
    assert (created["work_center_id"], created["work_center_name"]) == (3, "一线")


def test_rework_create_without_work_order_takes_creator_department():
    created: Dict[str, Any] = {}
    work_order = SimpleNamespace(id=1, uuid="wo-u", code="WO1")

    async def _run():
        with ExitStack() as stack:
            service = _rework_service_patches(stack, work_order=work_order, created=created)
            _master_patches(stack, material=None)
            _department_patches(stack, user_departments=[(3, 21)], departments={21: "返修组"})
            return await service.create_rework_order(
                tenant_id=1,
                rework_order_data=_rework_create_input(original_work_order_id=None, start_work_order_operation_id=None),
                created_by=3,
            )

    asyncio.run(_run())
    # 没有原工单：没有车间，部门取制单人所在部门
    assert (created["workshop_id"], created["workshop_name"]) == (None, None)
    assert (created["department_id"], created["department_name"]) == (21, "返修组")


def test_rework_create_carries_sales_order_and_customer_from_work_order():
    created: Dict[str, Any] = {}
    work_order = SimpleNamespace(
        id=1,
        uuid="wo-u",
        code="WO1",
        workshop_id=40,
        workshop_name="一车间",
        manufacturing_department_id=30,
        sales_order_id=500,
        sales_order_code="XS001",
        customer_id=9,
        customer_name=" 客户甲 ",
        customer_order_no="PO-1",
        project_name="项目A",
    )

    async def _run():
        with ExitStack() as stack:
            service = _rework_service_patches(stack, work_order=work_order, created=created)
            _master_patches(stack, material=None)
            _department_patches(stack, user_departments=[], departments={30: "冲压车间"})
            return await service.create_rework_order(
                tenant_id=1, rework_order_data=_rework_create_input(), created_by=3
            )

    resp = asyncio.run(_run())
    # 销售订单与客户随原工单带出（名称快照去掉首尾空白）
    assert (created["sales_order_id"], created["sales_order_code"]) == (500, "XS001")
    assert (created["customer_id"], created["customer_name"]) == (9, "客户甲")
    assert (created["customer_order_no"], created["project_name"]) == ("PO-1", "项目A")
    assert (resp.sales_order_code, resp.customer_name, resp.project_name) == ("XS001", "客户甲", "项目A")


def test_rework_create_without_work_order_leaves_sales_and_customer_empty():
    created: Dict[str, Any] = {}

    async def _run():
        with ExitStack() as stack:
            service = _rework_service_patches(
                stack, work_order=SimpleNamespace(id=1, uuid="wo-u", code="WO1"), created=created
            )
            _master_patches(stack, material=None)
            _department_patches(stack, user_departments=[(3, 21)], departments={21: "返修组"})
            return await service.create_rework_order(
                tenant_id=1,
                rework_order_data=_rework_create_input(original_work_order_id=None, start_work_order_operation_id=None),
                created_by=3,
            )

    resp = asyncio.run(_run())
    # 没有原工单就没有来源：销售与客户全部留空，不猜
    assert all(
        created[key] is None
        for key in ("sales_order_id", "sales_order_code", "customer_id", "customer_name", "customer_order_no", "project_name")
    )
    assert (resp.sales_order_id, resp.customer_id, resp.customer_name) == (None, None, None)


def test_rework_update_resnapshots_department_and_product_and_fills_date():
    existing = _Saveable(
        id=7,
        tenant_id=1,
        status="draft",
        review_status="草稿",
        business_type="simple_exec",
        verify_month=None,
        department_id=30,
        department_name="冲压车间",
        product_id=10,
    )
    rows = _Rows([existing])

    async def _run():
        with ExitStack() as stack:
            service = rw.ReworkOrderService()
            service.get_user_info = AsyncMock(return_value={"name": "李四"})
            service.get_by_id = AsyncMock(return_value=existing)
            service.get_rework_order_by_id = AsyncMock(return_value="resp")
            stack.enter_context(patch.object(rw, "in_transaction", new=lambda *a, **k: _FakeTx()))
            stack.enter_context(patch.object(rw.ReworkOrder, "filter", new=MagicMock(return_value=rows)))
            from apps.kuaizhizao.services import inventory_verify_reminder_service

            stack.enter_context(
                patch.object(
                    inventory_verify_reminder_service.InventoryVerifyReminderService,
                    "sync_after_order_saved",
                    new=AsyncMock(),
                )
            )
            _master_patches(stack, material=SimpleNamespace(specification="500*500", model="M2"), unit_name="套")
            _department_patches(stack, user_departments=[], departments={31: "返修组"})
            _work_center_patches(stack, centers={4: "二线"})
            return await service.update_rework_order(
                tenant_id=1,
                rework_order_id=7,
                rework_order_data=ReworkOrderUpdate(
                    department_id=31,
                    department_name="页面乱填的名称",
                    product_id=11,
                    work_center_id=4,
                    work_center_name="页面乱填的名称",
                    rework_date=None,
                ),
                updated_by=3,
            )

    asyncio.run(_run())
    assert rows.updates, "返工单保存应落一次 update"
    saved = rows.updates[0]
    # 传了部门：名称以部门主数据为准；传了产品：规格型号 / 单位按新产品取；传了工作中心：名称以工作中心主数据为准；
    # 清空返工日期回落到当天
    assert (saved["department_id"], saved["department_name"]) == (31, "返修组")
    assert (saved["work_center_id"], saved["work_center_name"]) == (4, "二线")
    assert (saved["product_spec"], saved["product_model"], saved["product_unit"]) == ("500*500", "M2", "套")
    assert saved["rework_date"] == to_site_date(datetime.now(timezone.utc))
    assert saved["updated_by"] == 3


def test_rework_update_clears_department_when_id_cleared():
    existing = _Saveable(
        id=7,
        tenant_id=1,
        status="draft",
        review_status="草稿",
        business_type="simple_exec",
        verify_month=None,
        department_id=30,
        department_name="冲压车间",
    )
    rows = _Rows([existing])

    async def _run():
        with ExitStack() as stack:
            service = rw.ReworkOrderService()
            service.get_user_info = AsyncMock(return_value={"name": "李四"})
            service.get_by_id = AsyncMock(return_value=existing)
            service.get_rework_order_by_id = AsyncMock(return_value="resp")
            stack.enter_context(patch.object(rw, "in_transaction", new=lambda *a, **k: _FakeTx()))
            stack.enter_context(patch.object(rw.ReworkOrder, "filter", new=MagicMock(return_value=rows)))
            from apps.kuaizhizao.services import inventory_verify_reminder_service

            stack.enter_context(
                patch.object(
                    inventory_verify_reminder_service.InventoryVerifyReminderService,
                    "sync_after_order_saved",
                    new=AsyncMock(),
                )
            )
            return await service.update_rework_order(
                tenant_id=1,
                rework_order_id=7,
                rework_order_data=ReworkOrderUpdate(department_id=None),
                updated_by=3,
            )

    asyncio.run(_run())
    saved = rows.updates[0]
    assert (saved["department_id"], saved["department_name"]) == (None, None)


def test_rework_reporting_records_same_snapshot_as_work_order_reporting():
    created: Dict[str, Any] = {}
    rework_order = _Saveable(
        id=7,
        tenant_id=1,
        original_work_order_id=1,
        status="released",
        actual_start_date=None,
        actual_end_date=None,
        updated_by=1,
        updated_by_name="系统",
    )
    work_order = _Saveable(
        id=1,
        tenant_id=1,
        code="WO1",
        name="工单一",
        product_id=10,
        product_code="P010",
        product_name="产品十",
        status="in_progress",
    )
    operation = _Saveable(id=5, tenant_id=1, work_order_id=1, operation_code="OP50", operation_name="工序五十")
    link = SimpleNamespace(id=55, work_order_operation_id=50, input_quantity=D("100"), qualified_quantity=D("0"))

    async def _run():
        from apps.kuaizhizao.services.document_action_policy import rework_order as rework_policy

        with ExitStack() as stack:
            service = rw.ReworkOrderService()
            service.get_by_id = AsyncMock(return_value=rework_order)
            service.get_user_info = AsyncMock(return_value={"name": "张三"})
            service._assert_rework_reporter_allowed = AsyncMock()
            service.business_config_service = SimpleNamespace(
                check_audit_required=AsyncMock(return_value=True),
                get_business_config=AsyncMock(return_value={"parameters": {"reporting": {}}}),
            )
            stack.enter_context(
                patch.object(rw, "compute_capability_context", new=AsyncMock(return_value={"current_link": link}))
            )
            stack.enter_context(patch.object(rw, "derive_rework_order_capabilities", new=MagicMock(return_value={})))
            stack.enter_context(patch.object(rework_policy, "assert_rework_order_capability", new=MagicMock()))
            stack.enter_context(patch.object(rw.WorkOrder, "get_or_none", new=AsyncMock(return_value=work_order)))
            stack.enter_context(
                patch.object(rw.WorkOrderOperation, "get_or_none", new=AsyncMock(return_value=operation))
            )
            stack.enter_context(patch.object(rw, "sync_link_quantities_from_reports", new=AsyncMock()))
            stack.enter_context(patch.object(rw, "in_transaction", new=lambda *a, **k: _FakeTx()))
            stack.enter_context(
                patch.object(
                    rw.ReportingRecord,
                    "create",
                    new=_capture(
                        created,
                        {"id": 901, "uuid": "u-901", "tenant_id": 1, "created_at": datetime.now(timezone.utc),
                         "updated_at": datetime.now(timezone.utc)},
                    ),
                )
            )
            _master_patches(stack, material=SimpleNamespace(specification="500*500", model="M1"))
            _department_patches(stack, user_departments=[(7, 20), (3, 21)], departments={20: "生产部", 21: "计划部"})
            return await service.create_rework_reporting(
                tenant_id=1,
                rework_order_id=7,
                reporting_data=ReworkReportingCreate(
                    work_order_operation_id=50,
                    worker_id=7,
                    worker_name="王五",
                    reported_quantity=D("4"),
                    qualified_quantity=D("4"),
                    unqualified_quantity=D("0"),
                    work_hours=D("0"),
                    reported_at=datetime(2026, 12, 7, 9, 30, tzinfo=timezone.utc),
                    attachments=ATTACHMENTS,
                ),
                reported_by=3,
            )

    resp = asyncio.run(_run())
    assert created["rework_order_id"] == 7
    assert (created["product_id"], created["product_code"], created["product_name"]) == (10, "P010", "产品十")
    assert (created["product_spec"], created["product_model"], created["product_unit"]) == ("500*500", "M1", "件")
    assert (created["department_id"], created["department_name"]) == (20, "生产部")
    assert created["attachments"] == ATTACHMENTS
    assert (created["created_by"], created["created_by_name"]) == (3, "张三")
    assert (resp.product_name, resp.department_name) == ("产品十", "生产部")


# ---------------------------------------------------------------------------
# 返工单详情：表头的合格 / 不合格数量由工序行派生
# ---------------------------------------------------------------------------


def test_rework_detail_header_quantities_come_from_last_completed_operation():
    rework_order = SimpleNamespace(
        id=7,
        extension_payload=None,
        verification_required=False,
        verification_inspection_id=None,
        source_inspection_id=None,
    )
    items = [
        {"work_order_operation_id": 50, "status": "completed", "qualified_quantity": D("10"), "unqualified_quantity": D("2")},
        {"work_order_operation_id": 51, "status": " Completed ", "qualified_quantity": D("8"), "unqualified_quantity": D("1")},
        {"work_order_operation_id": 52, "status": "active", "qualified_quantity": D("0"), "unqualified_quantity": D("0")},
    ]

    async def _run():
        service = rw.ReworkOrderService()
        service._attach_signoff_children = AsyncMock()
        with ExitStack() as stack:
            stack.enter_context(patch.object(rw, "compute_capability_context", new=AsyncMock(return_value={})))
            stack.enter_context(patch.object(rw, "capability_kwargs_from_context", new=MagicMock(return_value={})))
            stack.enter_context(patch.object(rw, "derive_rework_order_capabilities", new=MagicMock(return_value={})))
            stack.enter_context(
                patch.object(rw, "build_operation_items", new=AsyncMock(side_effect=[items, []]))
            )
            with_header = rw.ReworkOrderResponse.model_construct()
            await service._enrich_rework_order_response(1, with_header, rework_order)
            not_started = rw.ReworkOrderResponse.model_construct()
            await service._enrich_rework_order_response(1, not_started, rework_order)
            return with_header, not_started

    with_header, not_started = asyncio.run(_run())
    # 表头合格 / 不合格数量 = 末道已完成工序行上的数（不是各工序相加）
    assert (with_header.qualified_quantity, with_header.unqualified_quantity) == (D("8"), D("1"))
    # 还没有已完成的工序：留空，不写 0 冒充有数
    assert getattr(not_started, "qualified_quantity", None) is None
    assert getattr(not_started, "unqualified_quantity", None) is None
