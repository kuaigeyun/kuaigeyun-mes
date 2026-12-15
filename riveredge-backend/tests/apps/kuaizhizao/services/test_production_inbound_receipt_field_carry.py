"""成品 / 半成品入库与生产入库通知的字段携带（内存桩，不依赖数据库）。

批次 4 生产（二）：
- 成品 / 半成品入库明细记录行号、行仓库（没给时跟随表头仓库，落库后行仓库是唯一真源）、行工单（没给时跟随表头）、
  生产日期（没填取单据日期）；来源行回链 production_inbound_notice_item_id 落库；表头记录经办部门与附件；
- 通知仓库时通知行上的行号、仓库库位、批号与批次日期、副数量、行备注、来源行回链带到入库明细，经办部门带到入库单；
  行缺仓库就拦下来，不再按 id 取「首个启用仓」顶替；
- 确认入库：行仓库 / 库位 / 批号 / 生产日期落在行上（库位编码取主数据），按行仓库 + 行库位过账；
  撤回按同一口径冲减；
- 工单入库仓解析：显式 → 成品默认仓 → 工单工作中心 / 车间关联仓 → 租户唯一的启用普通仓，多仓即歧义报错。
"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from apps.kuaizhizao.schemas.warehouse import (
    FinishedGoodsReceiptCreate,
    FinishedGoodsReceiptItemCreate,
    FinishedGoodsReceiptUpdate,
    InboundConfirmationItem,
    InboundConfirmationRequest,
    SemiFinishedGoodsReceiptCreate,
    SemiFinishedGoodsReceiptItemCreate,
)
from apps.kuaizhizao.services import production_inbound_notice_service as notice_svc
from apps.kuaizhizao.services import semi_finished_goods_receipt_service as semi_svc
from apps.kuaizhizao.services import warehouse_service as ws
from apps.kuaizhizao.utils import production_line_fields as plf
from apps.kuaizhizao.utils import warehouse_resolver
from apps.kuaizhizao.utils.production_receipt_line_fields import (
    apply_receipt_line_expiry,
    finalize_production_receipt_lines,
    resolve_document_site_date,
    resolve_production_receipt_department,
    resolve_receipt_confirm_item_update,
    resolve_receipt_posting_warehouse,
)
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    """最小的 filter() 替身：自身可 await，update / all / order_by 记录调用（不改动行）。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        return len(self.rows)

    async def delete(self):
        self.updates.append({"__delete__": True})
        return len(self.rows)

    def order_by(self, *args: Any, **kwargs: Any):
        return self

    async def all(self):
        return list(self.rows)

    async def exists(self):
        return bool(self.rows)

    async def count(self):
        return len(self.rows)


class _AppliedRows(_Rows):
    """update 会真正写到行上的替身。"""

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        for row in self.rows:
            for key, value in kwargs.items():
                setattr(row, key, value)
        return len(self.rows)


class _Saveable(SimpleNamespace):
    saved = 0

    async def save(self, update_fields: Any = None):
        self.saved += 1


class _Query:
    """仓库解析用的查询替身：filter() 按行上存在的列逐层收窄候选（租户 / 启用 / 未删除这类条件不参与）。"""

    def __init__(self, rows: List[Any]):
        self.rows = list(rows)

    def filter(self, **kwargs: Any):
        def match(row: Any) -> bool:
            for key, value in kwargs.items():
                if key in ("tenant_id", "is_active", "deleted_at__isnull"):
                    continue
                if key.endswith("__isnull"):
                    if value and getattr(row, key[: -len("__isnull")], None) is not None:
                        return False
                    continue
                if getattr(row, key, None) != value:
                    return False
            return True

        return _Query([row for row in self.rows if match(row)])

    async def all(self):
        return list(self.rows)


def _warehouse(warehouse_id: int, name: str, warehouse_type: str = "normal", **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=warehouse_id,
        name=name,
        warehouse_type=warehouse_type,
        work_center_id=None,
        workshop_id=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _work_order(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=501,
        tenant_id=1,
        code="WO501",
        product_id=11,
        product_code="M11",
        product_name="物料11",
        sales_order_id=None,
        sales_order_code=None,
        workshop_id=None,
        work_center_id=None,
        workshop_name=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _material(material_id: int = 11, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=material_id,
        code=f"M{material_id}",
        main_code=f"M{material_id}",
        name=f"物料{material_id}",
        specification="10uF",
        base_unit="个",
        batch_managed=False,
        serial_managed=False,
        shelf_life_managed=False,
        shelf_life_days=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _receipt_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=9001,
        tenant_id=1,
        receipt_code="FGR9001",
        work_order_id=501,
        work_order_code="WO501",
        sales_order_id=None,
        sales_order_code=None,
        warehouse_id=5,
        warehouse_name="一号仓",
        receipt_time=datetime(2026, 12, 6, 9, 0, 0),
        receiver_id=None,
        receiver_name=None,
        department_id=None,
        department_name=None,
        reviewer_id=None,
        reviewer_name=None,
        review_time=None,
        review_status="待审核",
        review_remarks=None,
        status="待入库",
        total_quantity=Decimal("0"),
        notes=None,
        attachments=None,
        created_by=3,
        created_by_name="制单人",
        updated_by=3,
        updated_by_name="制单人",
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _receipt_item(line_id: int, **overrides: Any) -> _Saveable:
    base = dict(
        id=line_id,
        receipt_id=9001,
        tenant_id=1,
        line_no=line_id,
        work_order_id=None,
        work_order_code=None,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_spec=None,
        material_unit="个",
        receipt_quantity=Decimal("10"),
        qualified_quantity=Decimal("10"),
        unqualified_quantity=Decimal("0"),
        warehouse_id=None,
        warehouse_name=None,
        location_id=None,
        location_code=None,
        batch_number=None,
        serial_numbers=None,
        production_date=None,
        expiry_date=None,
        production_inbound_notice_item_id=None,
        status="待入库",
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
    )
    base.update(overrides)
    return _Saveable(**base)


def _item_payload(**overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_unit="个",
        receipt_quantity=10,
        qualified_quantity=10,
        unqualified_quantity=0,
    )
    base.update(overrides)
    return base


def _notice_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=3001,
        tenant_id=1,
        notice_code="PIN3001",
        work_order_id=501,
        work_order_code="WO501",
        product_id=11,
        product_code="M11",
        product_name="物料11",
        department_id=2,
        department_name="生产部",
        workshop_id=None,
        workshop_name=None,
        warehouse_id=5,
        warehouse_name="一号仓",
        planned_inbound_date=None,
        status="待入库",
        review_status="审核通过",
        notified_at=None,
        finished_goods_receipt_id=None,
        finished_goods_receipt_code=None,
        semi_finished_goods_receipt_id=None,
        semi_finished_goods_receipt_code=None,
        related_receipt_ids=None,
        total_quantity=Decimal("20"),
        notes=None,
        attachments=None,
        created_by=3,
        created_by_name="制单人",
        updated_by=3,
        updated_by_name="制单人",
        created_at=datetime(2026, 12, 6, 8, 0, 0),
        updated_at=datetime(2026, 12, 6, 8, 0, 0),
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _notice_item(line_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        notice_id=3001,
        tenant_id=1,
        line_no=line_id,
        material_id=11,
        material_code="M11",
        material_name="物料11",
        material_spec=None,
        material_unit="个",
        notice_quantity=Decimal("10"),
        receipt_kind="finished_goods",
        warehouse_id=5,
        warehouse_name="一号仓",
        location_id=None,
        location_code=None,
        batch_number=None,
        production_date=None,
        expiry_date=None,
        work_order_reporting_id=None,
        notes=None,
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
        material_model=None,
        partner_material_code=None,
        partner_material_name=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


# ───────── 行收尾工具 ─────────


def test_finalize_receipt_lines_fills_warehouse_work_order_dates_and_line_no():
    rows = [
        _Saveable(**{**vars(_receipt_item(1)), "warehouse_id": 8, "warehouse_name": "八号仓"}),
        _Saveable(**vars(_receipt_item(2))),
        _Saveable(**vars(_receipt_item(3))),
    ]
    with patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})), patch.object(
        ws, "_load_document_line_materials", new=AsyncMock(return_value={11: _material(11)})
    ), patch.object(ws, "_resolve_warehouse_name_by_id", new=AsyncMock(return_value="八号仓")):
        asyncio.run(
            finalize_production_receipt_lines(
                1,
                rows,
                header_warehouse=(5, "一号仓"),
                header_work_order=(501, "WO501"),
                document_date=date(2026, 12, 6),
            )
        )

    # 行上给了仓库的保留自己的（名称没给取仓库主数据），没给的跟随表头仓库
    assert (rows[0].warehouse_id, rows[0].warehouse_name) == (8, "八号仓")
    assert (rows[1].warehouse_id, rows[1].warehouse_name) == (5, "一号仓")
    # 行上没给工单时跟随表头工单
    assert (rows[1].work_order_id, rows[1].work_order_code) == (501, "WO501")
    # 生产日期没填取单据日期；行号按顺序；规格取物料主数据
    assert rows[2].production_date == date(2026, 12, 6)
    assert [row.line_no for row in rows] == [1, 2, 3]
    assert rows[2].material_spec == "10uF"


def test_finalize_receipt_lines_requires_a_warehouse_somewhere():
    row = _Saveable(**vars(_receipt_item(1)))
    with pytest.raises(ValidationError, match="无法确定入库仓库"):
        asyncio.run(finalize_production_receipt_lines(1, [row], header_warehouse=(None, None)))


def test_finalize_receipt_lines_keeps_explicit_production_date_and_requested_line_no():
    row = _Saveable(
        **{
            **vars(_receipt_item(1)),
            "warehouse_id": 5,
            "warehouse_name": "一号仓",
            "production_date": date(2026, 11, 1),
        }
    )
    with patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})), patch.object(
        ws, "_load_document_line_materials", new=AsyncMock(return_value={})
    ):
        asyncio.run(
            finalize_production_receipt_lines(
                1, [row], requested_line_nos=[7], header_warehouse=(5, "一号仓"), document_date=date(2026, 12, 6)
            )
        )
    assert row.production_date == date(2026, 11, 1)
    assert row.line_no == 7


def test_apply_receipt_line_expiry_uses_shelf_life_and_keeps_explicit():
    managed = _material(11, shelf_life_managed=True, shelf_life_days=30)
    row = _Saveable(production_date=date(2026, 12, 1), expiry_date=None)
    apply_receipt_line_expiry(row, managed)
    assert row.expiry_date == date(2026, 12, 31)

    explicit = _Saveable(production_date=date(2026, 12, 1), expiry_date=date(2027, 1, 1))
    apply_receipt_line_expiry(explicit, managed)
    assert explicit.expiry_date == date(2027, 1, 1)

    plain = _Saveable(production_date=date(2026, 12, 1), expiry_date=None)
    apply_receipt_line_expiry(plain, _material(11))
    assert plain.expiry_date is None

    no_material = _Saveable(production_date=None, expiry_date=None)
    apply_receipt_line_expiry(no_material, None, document_date=date(2026, 12, 6))
    assert no_material.expiry_date is None


def test_resolve_document_site_date_handles_blank_and_value():
    assert resolve_document_site_date(None) is None
    assert resolve_document_site_date("  ") is None
    assert resolve_document_site_date("2026-12-06") is not None


def test_resolve_receipt_posting_warehouse_requires_line_warehouse():
    assert resolve_receipt_posting_warehouse(_receipt_item(1, warehouse_id=8)) == 8
    with pytest.raises(ValidationError, match="无法确定入库仓库"):
        resolve_receipt_posting_warehouse(_receipt_item(1, warehouse_id=None))


# ───────── 经办部门 ─────────


def test_receipt_department_explicit_wins_and_falls_back_to_receiver_then_creator():
    explicit = SimpleNamespace(
        model_fields_set={"department_id"},
        department_id=4,
        department_name="随手写的名称",
        receiver_id=None,
    )
    with patch(
        "apps.kuaizhizao.utils.document_staff_snapshot.snapshot_department_field",
        new=AsyncMock(return_value={"department_id": 4, "department_name": "质检部"}),
    ):
        snapshot = asyncio.run(resolve_production_receipt_department(explicit, created_by=3))
    assert snapshot == {"department_id": 4, "department_name": "质检部"}

    blank = SimpleNamespace(model_fields_set={"receipt_quantity"}, department_id=None, receiver_id=9)
    with patch(
        "apps.kuaizhizao.utils.document_staff_snapshot.resolve_department_snapshot",
        new=AsyncMock(return_value={"department_id": 2, "department_name": "生产部"}),
    ) as resolve:
        snapshot = asyncio.run(resolve_production_receipt_department(blank, created_by=3))
    assert snapshot == {"department_id": 2, "department_name": "生产部"}
    # 没带部门：先看入库人所在部门，入库人没有部门再看制单人
    assert resolve.await_args.kwargs == {"department_id": None, "staff_user_id": 9, "fallback_user_id": 3}


def test_work_order_inbound_warehouse_resolution_tiers():
    warehouses = [
        _warehouse(5, "一号仓"),
        _warehouse(8, "八号仓"),
    ]

    async def _run(**kwargs: Any):
        with patch.object(warehouse_resolver.Warehouse, "get_or_none", new=AsyncMock(return_value=warehouses[0])), patch.object(
            warehouse_resolver.Warehouse, "filter", new=lambda *a, **k: _Query(warehouses).filter(**k)
        ):
            return await warehouse_resolver.resolve_inbound_warehouse_for_work_order(1, None, **kwargs)

    # 显式指定优先
    assert asyncio.run(_run(explicit_warehouse_id=5)) == (5, "一号仓")
    # 租户有两个普通仓且都没关联上：歧义报错，不取首个
    with pytest.raises(ValidationError, match="多个可用的普通仓"):
        asyncio.run(_run())


def test_work_order_inbound_warehouse_prefers_material_default_then_work_order_scope():
    warehouses = [_warehouse(5, "一号仓"), _warehouse(8, "八号仓")]
    with patch(
        "apps.master_data.services.material_service.resolve_primary_default_warehouse_from_material",
        new=AsyncMock(return_value=(8, "八号仓")),
    ):
        resolved = asyncio.run(
            warehouse_resolver.resolve_inbound_warehouse_for_work_order(1, _work_order(), material_id=11)
        )
    assert resolved == (8, "八号仓")

    # 成品没有默认仓：工单工作中心 / 车间关联的普通仓（候选恰好一个才取；线边仓不参与）
    scoped = [
        _warehouse(5, "主仓", work_center_id=None, workshop_id=None),
        _warehouse(6, "车间仓", work_center_id=None, workshop_id=77),
        _warehouse(7, "线边仓", warehouse_type="line_side", workshop_id=77),
    ]
    with patch(
        "apps.master_data.services.material_service.resolve_primary_default_warehouse_from_material",
        new=AsyncMock(return_value=None),
    ), patch.object(warehouse_resolver.Warehouse, "filter", new=lambda *a, **k: _Query(scoped).filter(**k)):
        resolved = asyncio.run(
            warehouse_resolver.resolve_inbound_warehouse_for_work_order(
                1, _work_order(workshop_id=77), material_id=11
            )
        )
    assert resolved == (6, "车间仓")


def test_work_order_inbound_warehouse_returns_none_without_candidates():
    with patch(
        "apps.master_data.services.material_service.resolve_primary_default_warehouse_from_material",
        new=AsyncMock(return_value=None),
    ), patch.object(warehouse_resolver.Warehouse, "filter", new=lambda *a, **k: _Query([]).filter(**k)):
        resolved = asyncio.run(
            warehouse_resolver.resolve_inbound_warehouse_for_work_order(1, _work_order(), material_id=11)
        )
    assert resolved is None


def test_default_inbound_warehouse_service_delegates_to_resolver():
    service = ws.FinishedGoodsReceiptService()
    resolver = AsyncMock(return_value=(6, "车间仓"))
    with patch(
        "apps.kuaizhizao.utils.warehouse_resolver.resolve_inbound_warehouse_for_work_order", new=resolver
    ):
        resolved = asyncio.run(service.resolve_default_inbound_warehouse_for_work_order(1, _work_order()))
    assert resolved == (6, "车间仓")
    assert resolver.await_args.kwargs == {"material_id": 11}


# ───────── 确认入库的明细更新 ─────────


def test_confirm_item_update_writes_line_warehouse_and_real_location_code():
    item_data = InboundConfirmationItem(
        item_id=1, warehouse_id=8, warehouse_name="", location_id=77, location_code="库位77"
    )
    current = _receipt_item(1, warehouse_id=5)
    name_resolver = AsyncMock(return_value="八号仓")
    with patch.object(ws, "_resolve_warehouse_name_by_id", new=name_resolver), patch.object(
        ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(77, "A-01"))
    ) as location_pair:
        item_update = asyncio.run(
            resolve_receipt_confirm_item_update(1, item_data, current_item=current, header_warehouse_id=5)
        )
    assert item_update == {
        "warehouse_id": 8,
        "warehouse_name": "八号仓",
        "location_id": 77,
        "location_code": "A-01",
    }
    # 库位按确认体带来的行仓库校验归属
    assert location_pair.await_args.kwargs["warehouse_id"] == 8


def test_confirm_item_update_batch_dates_follow_batch_change_only():
    current = _receipt_item(
        1, warehouse_id=5, batch_number="B1", production_date=date(2026, 11, 1), expiry_date=date(2027, 11, 1)
    )

    async def _resolve(item_id: int, batch: str, dates: Any, current_item: Any):
        with patch(
            "apps.kuaizhizao.utils.assembly_line_fields.batch_date_pair", new=AsyncMock(return_value=dates)
        ):
            return await resolve_receipt_confirm_item_update(
                item_id,
                InboundConfirmationItem(item_id=item_id, batch_number=batch),
                current_item=current_item,
                header_warehouse_id=5,
            )

    # 换了批号：日期跟着新批号档案走
    changed = asyncio.run(_resolve(1, "B2", (date(2026, 12, 1), date(2027, 12, 1)), current))
    assert changed == {
        "batch_number": "B2",
        "production_date": date(2026, 12, 1),
        "expiry_date": date(2027, 12, 1),
    }
    # 批号没动（确认弹窗原样回传）：行上手录的日期不动
    same = asyncio.run(_resolve(1, "B1", (date(2020, 1, 1), date(2021, 1, 1)), current))
    assert same == {"batch_number": "B1"}

    # 批号没动但行上日期为空：只补空值
    empty = _receipt_item(2, warehouse_id=5, batch_number="B1")
    filled = asyncio.run(_resolve(2, "B1", (date(2026, 12, 1), None), empty))
    assert filled == {"batch_number": "B1", "production_date": date(2026, 12, 1)}


def test_confirm_item_update_manual_dates_win_over_archive():
    current = _receipt_item(1, warehouse_id=5, batch_number=None)
    with patch(
        "apps.kuaizhizao.utils.assembly_line_fields.batch_date_pair",
        new=AsyncMock(return_value=(date(2026, 9, 1), date(2027, 9, 1))),
    ):
        item_update = asyncio.run(
            resolve_receipt_confirm_item_update(
                1,
                InboundConfirmationItem(
                    item_id=1,
                    batch_number="B2",
                    manufacturing_date=datetime(2026, 10, 1),
                    expiry_date=datetime(2028, 10, 1),
                ),
                current_item=current,
                header_warehouse_id=5,
            )
        )
    assert item_update["production_date"] == date(2026, 10, 1)
    assert item_update["expiry_date"] == date(2028, 10, 1)


# ───────── 成品入库确认 / 撤回 ─────────


def _fg_confirm_env(stack: ExitStack, items: List[Any], *, header: Optional[SimpleNamespace] = None):
    head = header or _receipt_header()
    stack.enter_context(
        patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch.object(ws, "reuse_or_begin_transaction", lambda: _FakeTx()))
    stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
    stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "get_or_none", new=AsyncMock(return_value=head)))
    stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "get", new=AsyncMock(return_value=head)))
    header_rows = _AppliedRows([head])
    stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "filter", new=lambda *a, **k: header_rows))
    item_rows = _AppliedRows(items)
    stack.enter_context(patch.object(ws.FinishedGoodsReceiptItem, "filter", new=lambda *a, **k: item_rows))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub.assert_inbound_hub_capability",
            new=MagicMock(),
        )
    )
    stack.enter_context(
        patch.object(ws, "_load_materials_by_ids", new=AsyncMock(return_value={11: _material(11)}))
    )
    stack.enter_context(
        patch.object(
            ws,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(inventory_quantity=Decimal("10"), base_quantity=Decimal("10")),
        )
    )
    stack.enter_context(
        patch.object(
            ws,
            "_inventory_posting_call_kwargs",
            new=lambda posting: {"quantity": posting.inventory_quantity, "base_quantity": posting.base_quantity},
        )
    )
    stack.enter_context(patch.object(ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(77, "A-01"))))
    stack.enter_context(patch.object(ws, "_resolve_warehouse_name_by_id", new=AsyncMock(return_value="八号仓")))
    stack.enter_context(patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch("apps.kuaizhizao.services.batch_serial_helper.ensure_batch_no_for_item", new=AsyncMock(return_value=None))
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.batch_serial_helper.ensure_serial_nos_for_item", new=AsyncMock(return_value=None))
    )
    stack.enter_context(
        patch(
            "apps.master_data.models.material.Material.get_or_none",
            new=AsyncMock(return_value=SimpleNamespace(batch_managed=False, serial_managed=False)),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inspection_policy_service.assert_fqc_for_finished_goods_receipt",
            new=AsyncMock(),
        )
    )
    stack.enter_context(patch.object(ws, "require_finance_orm", new=MagicMock()))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.finance.services.inventory_cost_service.InventoryCostService.apply_finished_goods_receipt_cost",
            new=AsyncMock(),
        )
    )
    stack.enter_context(
        patch(
            "core.services.integration.document_push_silent.require_silent_push_after_confirm_or_rollback",
            new=AsyncMock(),
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.production_inbound_notice_service.sync_production_inbound_notice_status_from_receipt",
            new=AsyncMock(return_value=0),
        )
    )

    resolved: List[Dict[str, Any]] = []

    async def _resolve_location(
        tenant_id: int,
        warehouse_id: int,
        *,
        location_id: Any = None,
        location_code: Any = None,
        material_label: str = "",
        default_cache: Any = None,
    ):
        resolved.append({"warehouse_id": warehouse_id, "location_id": location_id})
        if location_id:
            return int(location_id), location_code or f"L{location_id}"
        if default_cache is not None and int(warehouse_id) in default_cache:
            return default_cache[int(warehouse_id)]
        pair = (900 + int(warehouse_id), f"整仓{warehouse_id}")
        if default_cache is not None:
            default_cache[int(warehouse_id)] = pair
        return pair

    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.document_line_location.resolve_inbound_posting_location",
            new=_resolve_location,
        )
    )
    increase = AsyncMock(return_value=True)
    decrease = AsyncMock(return_value=True)
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic",
            new=increase,
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic",
            new=decrease,
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.kingdee_warehouse_write_hooks.sync_finished_goods_receipt_kingdee_after_withdraw_if_configured",
            new=AsyncMock(return_value=None),
        )
    )
    stack.enter_context(
        patch("apps.kuaizhizao.models.packing_binding.PackingBinding.filter", new=lambda *a, **k: _Rows([]))
    )
    service = ws.FinishedGoodsReceiptService()
    service.get_finished_goods_receipt_by_id = AsyncMock(return_value=head)
    service.get_user_name = AsyncMock(return_value="张三")
    return service, {"increase": increase, "decrease": decrease, "item_rows": item_rows, "resolved": resolved}


def test_fg_confirm_posts_each_line_into_its_own_warehouse_and_location():
    items = [
        _receipt_item(1, warehouse_id=5, warehouse_name="一号仓", location_id=77, location_code="A-01"),
        _receipt_item(2, warehouse_id=8, warehouse_name="八号仓", production_date=date(2026, 11, 20)),
    ]
    with ExitStack() as stack:
        service, rec = _fg_confirm_env(stack, items)
        asyncio.run(service.confirm_receipt(1, 9001, confirmed_by=3))

    first, second = (call.kwargs for call in rec["increase"].await_args_list)
    assert (first["warehouse_id"], first["location_id"], first["location_code"]) == (5, 77, "A-01")
    assert (second["warehouse_id"], second["location_id"], second["location_code"]) == (8, 908, "整仓8")
    # 行上没选库位：按仓库默认库位过账并写回行上
    assert (items[1].location_id, items[1].location_code) == (908, "整仓8")
    # 台账生产日期：行上记了取行上的，没记取入库当天
    assert first["ledger_production_date"] == date(2026, 12, 6)
    assert second["ledger_production_date"] == date(2026, 11, 20)
    assert rec["item_rows"].updates[-1]["status"] == "已入库"
    assert rec["item_rows"].updates[-1]["receipt_time"] is not None


def test_fg_confirm_blocks_when_a_line_has_no_warehouse():
    items = [_receipt_item(1, warehouse_id=None)]
    with ExitStack() as stack:
        service, rec = _fg_confirm_env(stack, items)
        with pytest.raises(ValidationError, match="无法确定入库仓库"):
            asyncio.run(service.confirm_receipt(1, 9001, confirmed_by=3))
    rec["increase"].assert_not_awaited()


def test_fg_confirm_applies_line_warehouse_from_confirmation_items():
    items = [_receipt_item(1, warehouse_id=5, warehouse_name="一号仓")]
    confirmation = InboundConfirmationRequest(
        items=[InboundConfirmationItem(item_id=1, warehouse_id=8, warehouse_name="八号仓", location_id=77)]
    )
    with ExitStack() as stack:
        service, rec = _fg_confirm_env(stack, items)
        asyncio.run(service.confirm_receipt(1, 9001, confirmed_by=3, confirmation_data=confirmation))

    # 确认体带了行仓库：落行上，并按新的行仓库过账
    assert items[0].warehouse_id == 8
    assert items[0].warehouse_name == "八号仓"
    assert rec["increase"].await_args.kwargs["warehouse_id"] == 8


def test_fg_withdraw_decreases_each_line_warehouse_and_location():
    items = [
        _receipt_item(1, warehouse_id=5, warehouse_name="一号仓", location_id=77, location_code="A-01"),
        _receipt_item(2, warehouse_id=8, warehouse_name="八号仓", location_id=88, location_code="B-01"),
    ]
    head = _receipt_header(status="已入库", warehouse_id=5)
    with ExitStack() as stack:
        service, rec = _fg_confirm_env(stack, items, header=head)
        stack.enter_context(patch.object(ws.WorkOrder, "get_or_none", new=AsyncMock(return_value=None)))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.reporting_service.ReportingService._work_order_has_posted_sales_outbound",
                new=AsyncMock(return_value=False),
            )
        )
        asyncio.run(service.withdraw_receipt_confirmation(1, 9001, updated_by=3))

    calls = [call.kwargs for call in rec["decrease"].await_args_list]
    assert [(c["warehouse_id"], c["from_warehouse_id"], c["location_id"], c["location_code"]) for c in calls] == [
        (5, 5, 77, "A-01"),
        (8, 8, 88, "B-01"),
    ]


# ───────── 成品入库建单 / 保存 ─────────


def _fg_create_env(stack: ExitStack, *, materials: Optional[Dict[int, Any]] = None):
    stack.enter_context(
        patch("apps.kuaizhizao.utils.stock_posting.reuse_or_begin_transaction", lambda: _FakeTx())
    )
    stack.enter_context(patch.object(ws, "reuse_or_begin_transaction", lambda: _FakeTx()))
    stack.enter_context(patch("apps.kuaizhizao.utils.stock_posting._lock", new=AsyncMock()))
    department = AsyncMock(return_value={"department_id": 2, "department_name": "生产部"})
    stack.enter_context(patch.object(ws, "resolve_production_receipt_department", new=department))
    created: Dict[str, Any] = {}

    async def _create(**kwargs: Any):
        created["header"] = _receipt_header(
            **{key: value for key, value in kwargs.items() if key in vars(_receipt_header())}
        )
        return created["header"]

    stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "create", new=_create))
    stack.enter_context(patch.object(ws.WorkOrder, "get_or_none", new=AsyncMock(return_value=None)))
    bulk = _bulk_create_into(created)
    stack.enter_context(patch.object(ws.FinishedGoodsReceiptItem, "bulk_create", new=bulk))
    stack.enter_context(patch.object(ws, "_get_warehouse_policy_flags", new=AsyncMock(return_value=(False, False))))
    stack.enter_context(
        patch.object(ws, "_load_document_line_materials", new=AsyncMock(return_value=materials or {11: _material(11)}))
    )
    stack.enter_context(patch.object(ws, "_load_unit_name_lookup", new=AsyncMock(return_value={})))
    stack.enter_context(patch.object(ws, "_canonical_material_unit", new=AsyncMock(return_value="个")))
    stack.enter_context(patch.object(ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(77, "A-01"))))
    stack.enter_context(patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.batch_serial_helper.ensure_batch_no_for_item", new=AsyncMock(return_value=None)
        )
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
            new=AsyncMock(
                return_value=[
                    {"material_spec": "10uF", "material_model": "X1", "partner_material_code": None, "partner_material_name": None},
                    {"material_spec": "10uF", "material_model": "X1", "partner_material_code": None, "partner_material_name": None},
                ]
            ),
        )
    )
    service = ws.FinishedGoodsReceiptService()
    service.get_user_info = AsyncMock(return_value={"id": 3, "name": "制单人"})
    service._assert_finished_goods_inbound_lines_by_work_order = AsyncMock()
    return service, created, department


def _bulk_create_into(rec: Dict[str, Any]):
    async def _bulk(rows: Any, *args: Any, **kwargs: Any):
        rec["rows"] = list(rows)
        return list(rows)

    return _bulk


def test_fg_create_stores_line_warehouse_work_order_dates_and_notice_back_link():
    data = FinishedGoodsReceiptCreate(
        receipt_code="FGR9001",
        work_order_id=501,
        work_order_code="WO501",
        warehouse_id=5,
        warehouse_name="一号仓",
        receipt_time=datetime(2026, 12, 6),
        attachments=[{"file_uuid": "f1"}],
        items=[
            FinishedGoodsReceiptItemCreate(
                **_item_payload(warehouse_id=8, warehouse_name="八号仓", production_inbound_notice_item_id=3001)
            ),
            FinishedGoodsReceiptItemCreate(**_item_payload(material_id=12, material_code="M12", material_name="物料12")),
        ],
    )
    with ExitStack() as stack:
        service, created, department = _fg_create_env(
            stack, materials={11: _material(11), 12: _material(12, shelf_life_managed=True, shelf_life_days=10)}
        )
        asyncio.run(service.create_finished_goods_receipt(1, data, created_by=3))

    first, second = created["rows"]
    # 行上给了仓库的保留；没给的跟随表头仓库
    assert (first.warehouse_id, first.warehouse_name) == (8, "八号仓")
    assert (second.warehouse_id, second.warehouse_name) == (5, "一号仓")
    # 行上没给工单时跟随表头工单；行号按顺序
    assert (first.work_order_id, first.work_order_code) == (501, "WO501")
    assert (first.line_no, second.line_no) == (1, 2)
    # 来源通知行回链落库（此前 schema 收了但不落）
    assert first.production_inbound_notice_item_id == 3001
    # 生产日期没填取单据日期；有效期没填按保质期推算
    assert first.production_date == date(2026, 12, 6)
    assert second.expiry_date == date(2026, 12, 16)
    # 附件落表头；经办部门按「入库人 → 制单人」所在部门解析（页面没带部门）
    assert created["header"].attachments == [{"file_uuid": "f1"}]
    assert (created["header"].department_id, created["header"].department_name) == (2, "生产部")
    assert department.await_args.kwargs["created_by"] == 3

def test_fg_create_requires_warehouse_somewhere():
    data = FinishedGoodsReceiptCreate(
        receipt_code="FGR9001",
        warehouse_id=5,
        warehouse_name="一号仓",
        items=[FinishedGoodsReceiptItemCreate(**_item_payload(warehouse_id=None, warehouse_name=None))],
    )
    with ExitStack() as stack:
        service, created, _department = _fg_create_env(stack)
        asyncio.run(service.create_finished_goods_receipt(1, data, created_by=3))
    # 行上没给仓库、表头给了：跟随表头仓库
    assert created["rows"][0].warehouse_id == 5


def test_fg_update_keeps_line_work_order_and_notice_back_link():
    head = _receipt_header()
    data = FinishedGoodsReceiptUpdate(
        warehouse_id=5,
        warehouse_name="一号仓",
        department_id=4,
        items=[
            FinishedGoodsReceiptItemCreate(
                **_item_payload(warehouse_id=8, warehouse_name="八号仓", production_inbound_notice_item_id=3001)
            )
        ],
    )
    with ExitStack() as stack:
        stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
        stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "get_or_none", new=AsyncMock(return_value=head)))
        stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "get", new=AsyncMock(return_value=head)))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub.assert_inbound_hub_capability",
                new=MagicMock(),
            )
        )
        rows = _AppliedRows([head])
        stack.enter_context(patch.object(ws.FinishedGoodsReceipt, "filter", new=lambda *a, **k: rows))
        stack.enter_context(patch.object(ws.FinishedGoodsReceiptItem, "filter", new=lambda *a, **k: _Rows([])))
        created: Dict[str, Any] = {}
        stack.enter_context(patch.object(ws.FinishedGoodsReceiptItem, "bulk_create", new=_bulk_create_into(created)))
        stack.enter_context(patch.object(ws, "_get_warehouse_policy_flags", new=AsyncMock(return_value=(False, False))))
        stack.enter_context(patch.object(ws, "_load_document_line_materials", new=AsyncMock(return_value={11: _material(11)})))
        stack.enter_context(patch.object(ws, "_load_unit_name_lookup", new=AsyncMock(return_value={})))
        stack.enter_context(patch.object(ws, "_canonical_material_unit", new=AsyncMock(return_value="个")))
        stack.enter_context(patch.object(ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(77, "A-01"))))
        stack.enter_context(patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})))
        stack.enter_context(
            patch("apps.kuaizhizao.services.batch_serial_helper.ensure_batch_no_for_item", new=AsyncMock(return_value=None))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
                new=AsyncMock(return_value=[{"material_spec": "10uF", "material_model": None, "partner_material_code": None, "partner_material_name": None}]),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.resolve_customer_id_for_finished_goods_receipt",
                new=AsyncMock(return_value=None),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.kingdee_warehouse_write_hooks.sync_finished_goods_receipt_kingdee_after_update_if_configured",
                new=AsyncMock(),
            )
        )
        department = AsyncMock(return_value={"department_id": 4, "department_name": "质检部"})
        stack.enter_context(patch.object(ws, "snapshot_department_field", new=department))
        service = ws.FinishedGoodsReceiptService()
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})
        service.get_finished_goods_receipt_by_id = AsyncMock(return_value=head)
        asyncio.run(service.update_finished_goods_receipt(1, 9001, data, updated_by=3))

    line = created["rows"][0]
    # 页面没带行工单：跟随表头工单（此前编辑保存会把行上的工单丢掉）
    assert (line.work_order_id, line.work_order_code) == (501, "WO501")
    assert line.production_inbound_notice_item_id == 3001
    assert (line.warehouse_id, line.line_no, line.production_date) == (8, 1, date(2026, 12, 6))
    # 部门名称以部门主数据为准
    assert rows.updates[0]["department_name"] == "质检部"
    assert rows.updates[-1]["total_quantity"] == Decimal("10")


# ───────── 通知仓库 ─────────


def _notify_env(stack: ExitStack, items: List[Any], *, header: Optional[SimpleNamespace] = None):
    head = header or _notice_header()
    stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "get_or_none", new=AsyncMock(return_value=head)))
    stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "get", new=AsyncMock(return_value=head)))
    item_rows = _Rows(items)
    stack.enter_context(patch.object(notice_svc.ProductionInboundNoticeItem, "filter", new=lambda *a, **k: item_rows))
    header_rows = _Rows([head])
    stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "filter", new=lambda *a, **k: header_rows))
    stack.enter_context(
        patch.object(notice_svc, "assert_production_inbound_notice_capability", new=MagicMock())
    )
    stack.enter_context(patch.object(notice_svc.WorkOrder, "get_or_none", new=AsyncMock(return_value=_work_order())))
    stack.enter_context(
        patch.object(ws, "_resolve_warehouse_name_by_id", new=AsyncMock(side_effect=lambda t, wid, name: name or f"仓{wid}"))
    )
    stack.enter_context(
        patch.object(ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(77, "A-01")))
    )
    stack.enter_context(
        patch.object(notice_svc, "_first_storage_location_for_warehouse", new=AsyncMock(return_value=(900, "整仓")))
    )
    fg_create = AsyncMock(return_value=SimpleNamespace(id=9001, receipt_code="FGR9001"))
    sf_create = AsyncMock(return_value=SimpleNamespace(id=7001, receipt_code="SFR7001"))
    stack.enter_context(
        patch.object(ws.FinishedGoodsReceiptService, "create_finished_goods_receipt", new=fg_create)
    )
    stack.enter_context(
        patch.object(semi_svc.SemiFinishedGoodsReceiptService, "create_semi_finished_goods_receipt", new=sf_create)
    )
    service = notice_svc.ProductionInboundNoticeService()
    service._enrich_response = AsyncMock(side_effect=lambda tenant_id, notice, response: response)
    return service, {"fg_create": fg_create, "sf_create": sf_create, "header_rows": header_rows}


def test_notify_warehouse_carries_notice_line_information_to_receipt_lines():
    items = [
        _notice_item(
            1,
            line_no=3,
            warehouse_id=8,
            warehouse_name="",
            location_id=77,
            batch_number="B1",
            production_date=date(2026, 11, 1),
            expiry_date=date(2027, 11, 1),
            aux_quantity=Decimal("1"),
            aux_unit="箱",
            unit_conversion_rate=Decimal("10"),
            material_model="X1",
            notes="首批",
        ),
        _notice_item(2, line_no=4, receipt_kind="semi_finished_goods"),
    ]
    with ExitStack() as stack:
        service, rec = _notify_env(stack, items)
        asyncio.run(service.notify_warehouse(1, 3001, notified_by=3))

    receipt_data = rec["fg_create"].await_args.kwargs["receipt_data"]
    fg_line = receipt_data.items[0]
    # 行仓库以通知行为准（名称取仓库主数据）；行上选了库位就用行上的
    assert (fg_line.warehouse_id, fg_line.warehouse_name) == (8, "仓8")
    assert (fg_line.location_id, fg_line.location_code) == (77, "A-01")
    assert (fg_line.line_no, fg_line.batch_number) == (3, "B1")
    assert (fg_line.production_date, fg_line.expiry_date.date()) == (date(2026, 11, 1), date(2027, 11, 1))
    assert (fg_line.aux_quantity, fg_line.aux_unit, fg_line.unit_conversion_rate) == (1, "箱", 10)
    assert (fg_line.material_model, fg_line.notes) == ("X1", "首批")
    assert fg_line.production_inbound_notice_item_id == 1
    assert (fg_line.work_order_id, fg_line.work_order_code) == (501, "WO501")
    # 表头：仓库 = 通知单表头仓库；经办部门带到入库单
    assert (receipt_data.warehouse_id, receipt_data.warehouse_name) == (5, "一号仓")
    assert receipt_data.department_id == 2

    sf_line = rec["sf_create"].await_args.kwargs["receipt_data"].items[0]
    # 半成品入库明细同样带行仓库、行工单与来源行回链；没选库位按仓库默认库位
    assert (sf_line.warehouse_id, sf_line.location_id) == (5, 900)
    assert (sf_line.work_order_id, sf_line.production_inbound_notice_item_id, sf_line.line_no) == (501, 2, 4)

    assert rec["header_rows"].updates[-1]["status"] == "已通知"


def test_notify_warehouse_blocks_when_a_line_has_no_warehouse():
    items = [_notice_item(1, warehouse_id=5), _notice_item(2, line_no=2, warehouse_id=None, warehouse_name=None)]
    with ExitStack() as stack:
        service, rec = _notify_env(stack, items, header=_notice_header(warehouse_id=None))
        with pytest.raises(BusinessLogicError, match="第 2 行"):
            asyncio.run(service.notify_warehouse(1, 3001, notified_by=3))
    rec["fg_create"].assert_not_awaited()


def test_notify_warehouse_header_warehouse_comes_from_first_line_when_notice_header_has_none():
    items = [_notice_item(1, warehouse_id=8, warehouse_name="八号仓")]
    with ExitStack() as stack:
        service, rec = _notify_env(stack, items, header=_notice_header(warehouse_id=None, warehouse_name=None))
        asyncio.run(service.notify_warehouse(1, 3001, notified_by=3))
    receipt_data = rec["fg_create"].await_args.kwargs["receipt_data"]
    assert (receipt_data.warehouse_id, receipt_data.warehouse_name) == (8, "八号仓")


# ───────── 生产入库通知建单 / 详情 ─────────


def test_notice_create_snapshots_department_workshop_and_line_defaults():
    data = notice_svc.ProductionInboundNoticeCreate(
        notice_code="PIN3001",
        work_order_id=501,
        work_order_code="WO501",
        warehouse_id=5,
        warehouse_name="",
        department_id=2,
        items=[
            notice_svc.ProductionInboundNoticeItemCreate(
                line_no=1,
                material_id=11,
                material_code="M11",
                material_name="物料11",
                notice_quantity=10,
                warehouse_id=None,
                batch_number="B1",
                production_date=date(2026, 11, 1),
                aux_quantity=1,
                aux_unit="箱",
                unit_conversion_rate=10,
            ),
            notice_svc.ProductionInboundNoticeItemCreate(
                line_no=2,
                material_id=12,
                material_code="M12",
                material_name="物料12",
                notice_quantity=5,
                warehouse_id=8,
                warehouse_name="八号仓",
            ),
        ],
    )
    head = _notice_header(id=3001)
    with ExitStack() as stack:
        stack.enter_context(patch.object(notice_svc, "in_transaction", lambda: _FakeTx()))
        stack.enter_context(
            patch.object(notice_svc.WorkOrder, "get_or_none", new=AsyncMock(return_value=_work_order(workshop_id=77, workshop_name="一车间")))
        )
        stack.enter_context(
            patch.object(notice_svc.ProductionInboundNotice, "create", new=AsyncMock(return_value=head))
        )
        stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "get", new=AsyncMock(return_value=head)))
        rows = _Rows([head])
        stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "filter", new=lambda *a, **k: rows))
        created: Dict[str, Any] = {}
        stack.enter_context(
            patch.object(notice_svc.ProductionInboundNoticeItem, "bulk_create", new=_bulk_create_into(created))
        )
        department = AsyncMock(return_value={"department_id": 2, "department_name": "生产部"})
        stack.enter_context(patch.object(notice_svc, "snapshot_department_field", new=department))
        stack.enter_context(patch.object(ws, "_resolve_warehouse_name_by_id", new=AsyncMock(return_value="一号仓")))
        stack.enter_context(
            patch.object(ws, "_resolve_line_location_pair", new=AsyncMock(return_value=(77, "A-01")))
        )
        stack.enter_context(patch.object(plf, "load_batch_date_snapshots", new=AsyncMock(return_value={})))
        stack.enter_context(
            patch.object(ws, "_load_document_line_materials", new=AsyncMock(return_value={11: _material(11), 12: _material(12)}))
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.resolve_customer_id_for_finished_goods_receipt",
                new=AsyncMock(return_value=None),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.utils.document_line_material_snapshot.enrich_line_dicts_with_partner_snapshots",
                new=AsyncMock(
                    return_value=[
                        {"material_spec": None, "material_model": None, "partner_material_code": None, "partner_material_name": None},
                        {"material_spec": None, "material_model": None, "partner_material_code": None, "partner_material_name": None},
                    ]
                ),
            )
        )
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit",
                new=AsyncMock(),
            )
        )
        service = notice_svc.ProductionInboundNoticeService()
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})
        service.business_config_service.auto_notify_warehouse_on_production_inbound_notice = AsyncMock(return_value=False)
        service._enrich_response = AsyncMock(side_effect=lambda tenant_id, notice, response: response)
        asyncio.run(service.create_notice(1, data, created_by=3))

    assert rows.updates[-1]["total_quantity"] == Decimal("15")
    assert created["rows"][0].line_no == 1
    # 行上没给仓库时跟随表头仓库；行上给了仓库的保留
    assert created["rows"][0].warehouse_id == 5
    assert created["rows"][1].warehouse_id == 8
    assert created["rows"][0].aux_quantity == 1
    assert department.await_args.args == (2,)


def test_notice_create_department_falls_back_to_creator_department():
    # 页面选工单后带的工单编码可能是空串：工单号以工单记录为准
    data = notice_svc.ProductionInboundNoticeCreate(
        notice_code="PIN3001", work_order_id=501, work_order_code="", items=[]
    )
    head = _notice_header(id=3001)
    with ExitStack() as stack:
        stack.enter_context(patch.object(notice_svc, "in_transaction", lambda: _FakeTx()))
        stack.enter_context(patch.object(notice_svc.WorkOrder, "get_or_none", new=AsyncMock(return_value=_work_order())))
        create = AsyncMock(return_value=head)
        stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "create", new=create))
        stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "get", new=AsyncMock(return_value=head)))
        rows = _Rows([head])
        stack.enter_context(patch.object(notice_svc.ProductionInboundNotice, "filter", new=lambda *a, **k: rows))
        fallback = AsyncMock(return_value={"department_id": None, "department_name": None})
        stack.enter_context(patch.object(notice_svc, "resolve_department_snapshot", new=fallback))
        stack.enter_context(
            patch("apps.kuaizhizao.services.manual_create_auto_lifecycle.apply_manual_create_auto_submit", new=AsyncMock())
        )
        service = notice_svc.ProductionInboundNoticeService()
        service.get_user_info = AsyncMock(return_value={"name": "制单人"})
        service.business_config_service.auto_notify_warehouse_on_production_inbound_notice = AsyncMock(return_value=False)
        service._enrich_response = AsyncMock(side_effect=lambda tenant_id, notice, response: response)
        asyncio.run(service.create_notice(1, data, created_by=3))

    # 没带部门：取制单人所在部门；车间随工单带出；表头产品、工单号只认工单
    assert fallback.await_args.kwargs == {"department_id": None, "staff_user_id": None, "fallback_user_id": 3}
    header_kwargs = create.await_args.kwargs
    assert header_kwargs["workshop_id"] is None
    assert (header_kwargs["product_id"], header_kwargs["product_code"]) == (11, "M11")
    assert (header_kwargs["work_order_id"], header_kwargs["work_order_code"]) == (501, "WO501")


def test_notice_detail_derives_received_and_remaining_quantity_per_line():
    service = notice_svc.ProductionInboundNoticeService()

    class _ItemQuery:
        def __init__(self, rows: List[Dict[str, Any]]):
            self.rows = rows

        def filter(self, **kwargs: Any):
            return self

        async def values(self, *args: Any, **kwargs: Any):
            return list(self.rows)

    class _HeaderQuery:
        def __init__(self, ids: List[int]):
            self.ids = ids

        def filter(self, **kwargs: Any):
            return self

        async def values_list(self, *args: Any, **kwargs: Any):
            return list(self.ids)

    fg_rows = [
        {"receipt_id": 9001, "production_inbound_notice_item_id": 1, "receipt_quantity": Decimal("6")},
        {"receipt_id": 9005, "production_inbound_notice_item_id": 1, "receipt_quantity": Decimal("4")},
        {"receipt_id": 9005, "production_inbound_notice_item_id": 2, "receipt_quantity": Decimal("1")},
    ]
    sf_rows = [
        {"receipt_id": 7001, "production_inbound_notice_item_id": 2, "receipt_quantity": Decimal("20")},
    ]
    items = [
        SimpleNamespace(id=1, notice_quantity=Decimal("10")),
        SimpleNamespace(id=2, notice_quantity=Decimal("15")),
    ]
    with patch.object(
        ws.FinishedGoodsReceiptItem, "filter", new=lambda *a, **k: _ItemQuery(fg_rows)
    ), patch.object(ws.FinishedGoodsReceipt, "filter", new=lambda *a, **k: _HeaderQuery([9001])), patch.object(
        semi_svc.SemiFinishedGoodsReceiptItem, "filter", new=lambda *a, **k: _ItemQuery(sf_rows)
    ), patch.object(semi_svc.SemiFinishedGoodsReceipt, "filter", new=lambda *a, **k: _HeaderQuery([])):
        asyncio.run(service._attach_notice_line_progress(1, items))

    # 只算回链本行、且入库单已入库的明细；未入库的草稿不算
    assert (items[0].received_quantity, items[0].remaining_quantity) == (6, 4)
    assert (items[1].received_quantity, items[1].remaining_quantity) == (0, 15)


def test_schemas_expose_receipt_and_notice_line_fields():
    fg_fields = FinishedGoodsReceiptItemCreate.model_fields
    for name in ("line_no", "warehouse_id", "warehouse_name", "production_date", "production_inbound_notice_item_id", "aux_quantity"):
        assert name in fg_fields
    sf_fields = SemiFinishedGoodsReceiptItemCreate.model_fields
    for name in (
        "line_no",
        "warehouse_id",
        "work_order_id",
        "serial_numbers",
        "production_date",
        "production_inbound_notice_item_id",
        "material_model",
        "aux_quantity",
    ):
        assert name in sf_fields
    for schema in (FinishedGoodsReceiptCreate, SemiFinishedGoodsReceiptCreate):
        assert "department_id" in schema.model_fields
        assert "attachments" in schema.model_fields
    notice_item_fields = notice_svc.ProductionInboundNoticeItemCreate.model_fields
    for name in ("line_no", "batch_number", "production_date", "expiry_date", "aux_quantity"):
        assert name in notice_item_fields
    assert "workshop_id" in notice_svc.ProductionInboundNoticeResponse.model_fields
    assert "department_id" in notice_svc.ProductionInboundNoticeUpdate.model_fields
