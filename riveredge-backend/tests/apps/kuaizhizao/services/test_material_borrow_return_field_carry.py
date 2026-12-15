"""借料 / 还料字段携带（内存桩，不依赖数据库）。

批次 3 仓储必填项：
- 借料表头记录部门（id + 名称快照；只传名称文本的保留原文、id 留空）与经办人（没传取制单人，只传 id 时姓名按
  用户主数据）；借料明细记录行号与所借批号的生产日期 / 有效期快照，换批号时日期跟新批号走；
- 确认借出按「行仓库 + 行库位」扣减，不再回退表头仓库；撤回借出按同一口径回冲；
- 多批拆行时克隆行带行号（单据内顺延）、双计量与各自批号的日期快照；
- 还料行只按 borrow_item_id 回链来源行，没传时物料在借料单里唯一才认（不再「取第一条」）；批号 / 生产日期 /
  有效期 / 双计量随借料行带回，库位只在归还仓与借出仓一致时带回；
- 还料表头部门没传取来源借料单，经办人没传取制单人；确认归还按行仓库入库，台账生产日期取行上快照，
  借料行的已归还数量只按 borrow_item_id 回写。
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
    MaterialBorrowCreate,
    MaterialBorrowItemEditLine,
    MaterialBorrowUpdate,
    MaterialReturnCreate,
    MaterialReturnUpdate,
    OutboundConfirmationItem,
    OutboundConfirmationRequest,
)
from apps.kuaizhizao.services import warehouse_service as ws
from infra.exceptions.exceptions import ValidationError


class _FakeTx:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _Rows:
    """最小的 filter() 替身：自身可 await，update / all / values_list / delete 记录调用。"""

    def __init__(self, rows: Optional[List[Any]] = None):
        self.rows = list(rows or [])
        self.updates: List[Dict[str, Any]] = []
        self.deletes = 0

    def __await__(self):
        async def _rows():
            return list(self.rows)

        return _rows().__await__()

    async def update(self, **kwargs: Any):
        self.updates.append(dict(kwargs))
        return len(self.rows)

    async def delete(self):
        self.deletes += 1
        return len(self.rows)

    async def all(self):
        return list(self.rows)

    async def exists(self):
        return False

    async def values_list(self, *args: Any, **kwargs: Any):
        return [getattr(row, "line_no", None) for row in self.rows]


def _material(material_id: int) -> SimpleNamespace:
    return SimpleNamespace(
        id=material_id,
        code=f"M{material_id}",
        name=f"物料{material_id}",
        base_unit="个",
        batch_managed=False,
        serial_managed=False,
    )


def _borrow_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=7001,
        tenant_id=1,
        borrow_code="MB7001",
        warehouse_id=5,
        warehouse_name="一号仓",
        borrower_id=None,
        borrower_name=None,
        department=None,
        department_id=None,
        operator_id=None,
        operator_name=None,
        expected_return_date=None,
        borrow_time=None,
        reviewer_id=None,
        reviewer_name=None,
        review_time=None,
        review_status="待审核",
        review_remarks=None,
        status="待借出",
        total_quantity=Decimal(0),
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


def _return_header(**overrides: Any) -> SimpleNamespace:
    base = dict(
        id=7101,
        tenant_id=1,
        return_code="MR7101",
        borrow_id=7001,
        borrow_code="MB7001",
        warehouse_id=5,
        warehouse_name="一号仓",
        returner_id=None,
        returner_name=None,
        department_id=None,
        department_name=None,
        operator_id=None,
        operator_name=None,
        return_time=None,
        reviewer_id=None,
        reviewer_name=None,
        review_time=None,
        review_status="待审核",
        review_remarks=None,
        status="待归还",
        total_quantity=Decimal(0),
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


def _borrow_line(line_id: int, material_id: int = 11, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        borrow_id=7001,
        line_no=1,
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_spec=None,
        material_unit="个",
        borrow_quantity=Decimal("4"),
        returned_quantity=Decimal("0"),
        warehouse_id=5,
        warehouse_name="一号仓",
        location_id=None,
        location_code=None,
        status="待借出",
        borrow_time=None,
        batch_number=None,
        production_date=None,
        expiry_date=None,
        serial_numbers=None,
        notes=None,
        aux_quantity=None,
        aux_unit=None,
        unit_conversion_rate=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _borrow_item_payload(material_id: int = 11, **overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        borrow_quantity=3,
        warehouse_id=5,
        warehouse_name="一号仓",
    )
    base.update(overrides)
    return base


def _return_item_payload(material_id: int = 11, **overrides: Any) -> Dict[str, Any]:
    base: Dict[str, Any] = dict(
        material_id=material_id,
        material_code=f"M{material_id}",
        material_name=f"物料{material_id}",
        material_unit="个",
        return_quantity=2,
        warehouse_id=5,
        warehouse_name="一号仓",
    )
    base.update(overrides)
    return base


# ───────── 借料：建单 ─────────


def _borrow_create_env(
    stack: ExitStack,
    *,
    dates: Optional[Dict[Any, Any]] = None,
    department: Optional[Dict[str, Any]] = None,
):
    """借料建单路径的外围依赖全部打桩；返回 (service, 记录器)。"""
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    rec: Dict[str, Any] = {"lines": [], "department_calls": [], "operator_lookup": []}

    async def _create(**kwargs: Any):
        rec["header"] = dict(kwargs)
        return _borrow_header(
            **{k: v for k, v in kwargs.items() if k not in ("created_by_name", "updated_by_name")}
        )

    stack.enter_context(patch.object(ws.MaterialBorrow, "create", new=_create))
    stack.enter_context(patch.object(ws.MaterialBorrow, "get", new=AsyncMock(return_value=_borrow_header())))
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.MaterialBorrow, "filter", new=lambda *a, **k: header_rows))
    rec["header_rows"] = header_rows

    async def _bulk(rows: List[Any]):
        rec["lines"] = list(rows)

    stack.enter_context(patch.object(ws.MaterialBorrowItem, "bulk_create", new=_bulk))
    stack.enter_context(
        patch.object(
            ws,
            "_load_document_line_materials",
            new=AsyncMock(return_value={11: _material(11), 12: _material(12)}),
        )
    )
    stack.enter_context(patch.object(ws, "_load_warehouse_params", new=AsyncMock(return_value={})))
    stack.enter_context(patch.object(ws, "_get_warehouse_policy_flags", new=AsyncMock(return_value=(False, False))))
    stack.enter_context(patch.object(ws, "_resolve_line_location_into_mapping", new=AsyncMock()))
    stack.enter_context(patch.object(ws, "_validate_batch_serial_policy", new=AsyncMock()))
    stack.enter_context(patch.object(ws, "load_batch_date_snapshots", new=AsyncMock(return_value=dict(dates or {}))))

    async def _department(*, department_id: Any, staff_user_id: Any, fallback_user_id: Any) -> Dict[str, Any]:
        rec["department_calls"].append(
            {"department_id": department_id, "staff_user_id": staff_user_id, "fallback_user_id": fallback_user_id}
        )
        return dict(department or {"department_id": None, "department_name": None})

    stack.enter_context(patch.object(ws, "resolve_department_snapshot", new=_department))

    async def _get_user_by_id(self, row_id: Any, tenant_id: Any = None, **kwargs: Any):
        rec["operator_lookup"].append(row_id)
        return SimpleNamespace(id=row_id, full_name="李四", username="lisi")

    stack.enter_context(
        patch("infra.services.user_service.UserService.get_user_by_id", new=_get_user_by_id)
    )

    service = ws.MaterialBorrowService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    return service, rec


def test_borrow_create_numbers_lines_and_snapshots_batch_dates():
    dates = {
        (11, "B1"): (date(2026, 11, 1), date(2027, 11, 1)),
        (12, "B2"): (date(2026, 11, 2), date(2027, 11, 2)),
    }
    with ExitStack() as stack:
        service, rec = _borrow_create_env(
            stack,
            dates=dates,
            department={"department_id": 2, "department_name": "生产部"},
        )
        data = MaterialBorrowCreate(
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            borrower_id=9,
            items=[
                _borrow_item_payload(11, batch_number="B1"),
                _borrow_item_payload(12, batch_number="B2", line_no=7, production_date=date(2026, 10, 1)),
                _borrow_item_payload(11),
            ],
        )
        result = asyncio.run(service.create_material_borrow(1, data, created_by=3))

    assert [row.line_no for row in rec["lines"]] == [1, 7, 3]
    # 行上没给生产日期 / 有效期的按所借批号取快照；行上给了的保留行上的值
    assert [(row.production_date, row.expiry_date) for row in rec["lines"]] == [
        (date(2026, 11, 1), date(2027, 11, 1)),
        (date(2026, 10, 1), date(2027, 11, 2)),
        (None, None),
    ]
    # 部门：没传取借料人所在部门；经办人：没传取制单人
    assert rec["department_calls"] == [{"department_id": None, "staff_user_id": 9, "fallback_user_id": 3}]
    assert rec["header"]["department"] == "生产部"
    assert rec["header"]["department_id"] == 2
    assert rec["header"]["operator_id"] == 3
    assert rec["header"]["operator_name"] == "制单人"
    assert result.id == 7001


def test_borrow_create_only_department_text_keeps_text_without_id():
    with ExitStack() as stack:
        service, rec = _borrow_create_env(stack)
        data = MaterialBorrowCreate(
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            department="研发部",
            items=[_borrow_item_payload(11)],
        )
        asyncio.run(service.create_material_borrow(1, data, created_by=3))

    # 只传名称文本：不去借料人 / 制单人部门里找，原文保留、id 留空
    assert rec["department_calls"][0]["staff_user_id"] is None
    assert rec["department_calls"][0]["fallback_user_id"] is None
    assert rec["header"]["department"] == "研发部"
    assert rec["header"]["department_id"] is None


def test_borrow_create_explicit_department_and_operator_only_id():
    with ExitStack() as stack:
        service, rec = _borrow_create_env(
            stack, department={"department_id": 8, "department_name": "仓储部"}
        )
        data = MaterialBorrowCreate(
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            department="页面上的旧文本",
            department_id=8,
            operator_id=5,
            items=[_borrow_item_payload(11)],
        )
        asyncio.run(service.create_material_borrow(1, data, created_by=3))

    # 传了部门 id：名称以部门主数据为准；经办人只传 id：姓名按用户主数据
    assert rec["department_calls"][0]["department_id"] == 8
    assert rec["header"]["department"] == "仓储部"
    assert rec["header"]["department_id"] == 8
    assert rec["operator_lookup"] == [5]
    assert rec["header"]["operator_id"] == 5
    assert rec["header"]["operator_name"] == "李四"


# ───────── 借料：保存 ─────────


def _borrow_update_env(stack: ExitStack, items: List[Any], *, dates: Optional[Dict[Any, Any]] = None):
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(ws.MaterialBorrow, "get", new=AsyncMock(return_value=_borrow_header())))
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.MaterialBorrow, "filter", new=lambda *a, **k: header_rows))
    item_rows = _Rows(items)
    stack.enter_context(patch.object(ws.MaterialBorrowItem, "filter", new=lambda *a, **k: item_rows))
    stack.enter_context(
        patch("apps.master_data.models.material.Material.filter", new=lambda *a, **k: _Rows([]))
    )
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub.assert_outbound_hub_capability",
            new=MagicMock(),
        )
    )
    stack.enter_context(patch.object(ws, "_validate_batch_serial_policy", new=AsyncMock()))
    stack.enter_context(patch.object(ws, "load_batch_date_snapshots", new=AsyncMock(return_value=dict(dates or {}))))

    department_calls: List[Dict[str, Any]] = []

    async def _department(*, department_id: Any, staff_user_id: Any, fallback_user_id: Any) -> Dict[str, Any]:
        department_calls.append({"department_id": department_id})
        return {"department_id": 8, "department_name": "生产部"} if department_id else {
            "department_id": None,
            "department_name": None,
        }

    stack.enter_context(patch.object(ws, "resolve_department_snapshot", new=_department))

    async def _get_user_by_id(self, row_id: Any, tenant_id: Any = None, **kwargs: Any):
        return SimpleNamespace(id=row_id, full_name="李四", username="lisi")

    stack.enter_context(
        patch("infra.services.user_service.UserService.get_user_by_id", new=_get_user_by_id)
    )

    service = ws.MaterialBorrowService()
    service.get_material_borrow_by_id = AsyncMock(return_value=_borrow_header())
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    return service, {"header_rows": header_rows, "item_rows": item_rows, "department_calls": department_calls}


def test_borrow_update_department_id_only_and_operator_only_id():
    with ExitStack() as stack:
        service, rec = _borrow_update_env(stack, [])
        data = MaterialBorrowUpdate(
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=8,
            operator_id=5,
            notes="改一下",
        )
        asyncio.run(service.update_material_borrow(1, 7001, data, updated_by=3))

    header_update = rec["header_rows"].updates[0]
    # 请求体没带 department 文本、也没带 operator_name：不因缺键报错，名称按主数据快照
    assert header_update["department"] == "生产部"
    assert header_update["department_id"] == 8
    assert header_update["operator_id"] == 5
    assert header_update["operator_name"] == "李四"


def test_borrow_update_keeps_operator_and_department_when_form_echoes_them_empty():
    with ExitStack() as stack:
        service, rec = _borrow_update_env(stack, [])
        data = MaterialBorrowUpdate(
            warehouse_id=5,
            warehouse_name="一号仓",
            department=None,
            department_id=None,
            operator_id=None,
            operator_name=None,
            notes="只改备注",
        )
        asyncio.run(service.update_material_borrow(1, 7001, data, updated_by=3))

    header_update = rec["header_rows"].updates[0]
    # 部门显式传空 = 清空；经办人原样回传空值不覆盖已登记的经办人
    assert header_update["department"] is None
    assert header_update["department_id"] is None
    assert "operator_id" not in header_update
    assert "operator_name" not in header_update


def test_borrow_update_unchanged_department_text_keeps_registered_id():
    with ExitStack() as stack:
        service, rec = _borrow_update_env(stack, [])
        existing = _borrow_header(department="生产部", department_id=2)
        service.get_material_borrow_by_id = AsyncMock(return_value=existing)
        data = MaterialBorrowUpdate(
            warehouse_id=5,
            warehouse_name="一号仓",
            department="生产部",
            department_id=None,
            notes="只改备注",
        )
        asyncio.run(service.update_material_borrow(1, 7001, data, updated_by=3))

    header_update = rec["header_rows"].updates[0]
    # 部门没动：表单原样回传的文本 / 空 id 都不覆盖已登记的部门
    assert "department" not in header_update
    assert "department_id" not in header_update


def test_borrow_update_batch_dates_follow_new_batch_and_fill_existing():
    dates = {
        (11, "B2"): (date(2026, 12, 2), date(2027, 12, 2)),
        (12, "B3"): (date(2026, 12, 3), date(2027, 12, 3)),
    }
    items = [
        _borrow_line(1, 11, line_no=1, batch_number="B1", production_date=date(2026, 1, 1)),
        _borrow_line(2, 12, line_no=2, batch_number="B3"),
    ]
    with ExitStack() as stack:
        service, rec = _borrow_update_env(stack, items, dates=dates)
        data = MaterialBorrowUpdate(
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[
                MaterialBorrowItemEditLine(id=1, batch_number="B2"),
                MaterialBorrowItemEditLine(id=2, notes="保留批号"),
            ]
        )
        asyncio.run(service.update_material_borrow(1, 7001, data, updated_by=3))

    first, second = rec["item_rows"].updates[:2]
    # 换了批号：日期跟着新批号走（原来录的日期被新批号快照替换）
    assert first["batch_number"] == "B2"
    assert first["production_date"] == date(2026, 12, 2)
    assert first["expiry_date"] == date(2027, 12, 2)
    # 批号没动但行上日期为空：按在行批号补
    assert second["production_date"] == date(2026, 12, 3)
    assert second["expiry_date"] == date(2027, 12, 3)


# ───────── 借料：确认 / 撤回 / 拆行 ─────────


def _borrow_confirm_env(
    stack: ExitStack,
    items: List[Any],
    *,
    header: Optional[SimpleNamespace] = None,
    dates: Optional[Dict[Any, Any]] = None,
):
    """确认借出 / 撤回借出路径的外围依赖全部打桩；返回 service 与各桩。"""
    stack.enter_context(patch.object(ws, "reuse_or_begin_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    head = header or _borrow_header()
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.MaterialBorrow, "filter", new=lambda *a, **k: header_rows))
    stack.enter_context(patch.object(ws.MaterialBorrow, "get", new=AsyncMock(return_value=head)))
    item_rows = _Rows(items)
    stack.enter_context(patch.object(ws.MaterialBorrowItem, "filter", new=lambda *a, **k: item_rows))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_outbound_hub.assert_outbound_hub_capability",
            new=MagicMock(),
        )
    )
    config_cls = MagicMock()
    config_cls.return_value.get_business_config = AsyncMock(return_value={})
    stack.enter_context(patch.object(ws, "BusinessConfigService", new=config_cls))
    stack.enter_context(patch.object(ws, "_load_materials_by_ids", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(
            ws,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(quantity=Decimal("3"), base_quantity=None),
        )
    )
    stack.enter_context(
        patch.object(ws, "_inventory_posting_call_kwargs", new=lambda posting: {"quantity": posting.quantity})
    )
    stack.enter_context(patch.object(ws, "load_batch_date_snapshots", new=AsyncMock(return_value=dict(dates or {}))))
    decrease = AsyncMock(return_value=True)
    increase = AsyncMock(return_value=True)
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._decrease_stock_no_atomic",
            new=decrease,
        )
    )
    stack.enter_context(
        patch("apps.kuaizhizao.services.inventory_service.InventoryService.increase_stock", new=increase)
    )

    service = ws.MaterialBorrowService()
    service.get_material_borrow_by_id = AsyncMock(return_value=head)
    service.get_user_name = AsyncMock(return_value="张三")
    return service, {"decrease": decrease, "increase": increase, "item_rows": item_rows}


def test_borrow_confirm_posts_from_line_warehouse_and_location():
    items = [
        _borrow_line(1, 11, borrow_quantity=Decimal("3"), warehouse_id=6, location_id=77, location_code="A-01"),
        _borrow_line(2, 12, borrow_quantity=Decimal("3"), warehouse_id=5),
    ]
    with ExitStack() as stack:
        service, rec = _borrow_confirm_env(stack, items)
        asyncio.run(service.confirm_borrow(1, 7001, confirmed_by=3))

    first, second = (call.kwargs for call in rec["decrease"].await_args_list)
    # 行仓库与表头（5）不同：按行仓库扣减，带行库位；没选库位的行不带 location_id
    assert first["warehouse_id"] == 6
    assert first["location_id"] == 77
    assert first["location_code"] == "A-01"
    assert first["location_scoped"] is True
    assert second["warehouse_id"] == 5
    assert "location_id" not in second
    assert second["location_scoped"] is False


def test_borrow_confirm_blocks_when_line_warehouse_missing():
    with ExitStack() as stack:
        service, rec = _borrow_confirm_env(stack, [_borrow_line(1, 11, warehouse_id=None)])
        with pytest.raises(ValidationError, match="未选择借出仓库"):
            asyncio.run(service.confirm_borrow(1, 7001, confirmed_by=3))

    rec["decrease"].assert_not_awaited()


def test_borrow_confirm_header_warehouse_does_not_move_lines():
    items = [_borrow_line(1, 11, warehouse_id=6)]
    with ExitStack() as stack:
        service, rec = _borrow_confirm_env(stack, items)
        asyncio.run(
            service.confirm_borrow(
                1,
                7001,
                confirmed_by=3,
                confirmation_data=OutboundConfirmationRequest(warehouse_id=9, warehouse_name="九号仓"),
            )
        )

    # 确认体里的仓库只改表头默认仓，行仓库不跟着变
    assert rec["decrease"].await_args.kwargs["warehouse_id"] == 6
    assert all("warehouse_id" not in upd for upd in rec["item_rows"].updates)


def test_borrow_confirm_assigns_batch_dates_for_batch_set_at_confirm():
    items = [_borrow_line(1, 11, borrow_quantity=Decimal("3"))]
    dates = {(11, "B9"): (date(2026, 9, 1), date(2027, 9, 1))}
    with ExitStack() as stack:
        service, rec = _borrow_confirm_env(
            stack,
            items,
            dates=dates,
        )
        stack.enter_context(
            patch.object(ws.MaterialBorrowItem, "get_or_none", new=AsyncMock(return_value=items[0]))
        )
        asyncio.run(
            service.confirm_borrow(
                1,
                7001,
                confirmed_by=3,
                confirmation_data=OutboundConfirmationRequest(
                    items=[OutboundConfirmationItem(item_id=1, batch_number="B9")]
                ),
            )
        )

    batch_update = next(upd for upd in rec["item_rows"].updates if "batch_number" in upd)
    assert batch_update["batch_number"] == "B9"
    assert batch_update["production_date"] == date(2026, 9, 1)
    assert batch_update["expiry_date"] == date(2027, 9, 1)


def test_borrow_withdraw_restocks_line_warehouse_and_location():
    items = [_borrow_line(1, 11, warehouse_id=6, location_id=77, location_code="A-01", batch_number="B1")]
    with ExitStack() as stack:
        service, rec = _borrow_confirm_env(
            stack, items, header=_borrow_header(status="已借出")
        )
        asyncio.run(service.withdraw_confirmation(1, 7001, updated_by=3))

    kwargs = rec["increase"].await_args.kwargs
    assert kwargs["warehouse_id"] == 6
    assert kwargs["location_id"] == 77
    assert kwargs["location_code"] == "A-01"
    assert kwargs["batch_no"] == "B1"
    assert kwargs["source_type"] == "material_borrow_withdraw"


def test_borrow_split_clones_line_no_dual_quantity_and_batch_dates():
    dates = {
        (11, "B1"): (date(2026, 1, 1), date(2027, 1, 1)),
        (11, "B2"): (date(2026, 2, 1), date(2027, 2, 1)),
    }
    source = _borrow_line(
        1,
        11,
        line_no=1,
        borrow_quantity=Decimal("3"),
        aux_quantity=Decimal("3"),
        aux_unit="箱",
        unit_conversion_rate=Decimal("1"),
        warehouse_id=6,
        location_id=77,
        location_code="A-01",
    )
    with ExitStack() as stack:
        item_rows = _Rows([source, _borrow_line(2, 12, line_no=4)])
        stack.enter_context(patch.object(ws.MaterialBorrowItem, "filter", new=lambda *a, **k: item_rows))
        stack.enter_context(
            patch.object(ws.MaterialBorrowItem, "get", new=AsyncMock(return_value=source))
        )
        created: List[Dict[str, Any]] = []

        async def _create(**kwargs: Any):
            created.append(dict(kwargs))
            return SimpleNamespace(id=99, **kwargs)

        stack.enter_context(patch.object(ws.MaterialBorrowItem, "create", new=_create))
        stack.enter_context(
            patch.object(ws, "load_batch_date_snapshots", new=AsyncMock(return_value=dates))
        )
        service = ws.MaterialBorrowService()
        asyncio.run(
            service._split_material_borrow_item_for_batch_allocations(
                tenant_id=1,
                borrow_id=7001,
                item=source,
                cleaned_allocs=[("B1", Decimal("1")), ("B2", Decimal("2"))],
                target_qty=Decimal("3"),
                item_update={},
            )
        )

    first = item_rows.updates[0]
    assert first["batch_number"] == "B1"
    assert first["borrow_quantity"] == Decimal("1")
    assert first["production_date"] == date(2026, 1, 1)
    assert first["expiry_date"] == date(2027, 1, 1)
    clone = created[0]
    # 克隆行排在单据末尾（行号顺延），带双计量与各自批号的日期快照
    assert clone["line_no"] == 5
    assert clone["borrow_quantity"] == Decimal("2")
    assert clone["batch_number"] == "B2"
    assert clone["production_date"] == date(2026, 2, 1)
    assert clone["expiry_date"] == date(2027, 2, 1)
    assert clone["aux_quantity"] == Decimal("3")
    assert clone["aux_unit"] == "箱"
    assert clone["unit_conversion_rate"] == Decimal("1")


# ───────── 还料：建单 / 保存 ─────────


def _return_env(
    stack: ExitStack,
    *,
    borrow_lines: List[Any],
    borrow: Optional[SimpleNamespace] = None,
    materials: Optional[Dict[int, Any]] = None,
):
    """还料建单 / 保存路径的外围依赖全部打桩；返回 (service, 记录器)。"""
    stack.enter_context(patch.object(ws, "in_transaction", lambda: _FakeTx()))
    stack.enter_context(patch.object(ws.MaterialBorrow, "get_or_none", new=AsyncMock(return_value=borrow or _borrow_header())))
    stack.enter_context(
        patch.object(ws.MaterialBorrowItem, "filter", new=lambda *a, **k: _Rows(borrow_lines))
    )
    rec: Dict[str, Any] = {"lines": [], "department_calls": [], "operator_lookup": []}

    async def _create(**kwargs: Any):
        rec["header"] = dict(kwargs)
        return _return_header(
            **{k: v for k, v in kwargs.items() if k not in ("created_by_name", "updated_by_name")}
        )

    stack.enter_context(patch.object(ws.MaterialReturn, "create", new=_create))
    stack.enter_context(patch.object(ws.MaterialReturn, "get", new=AsyncMock(return_value=_return_header())))
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.MaterialReturn, "filter", new=lambda *a, **k: header_rows))
    rec["header_rows"] = header_rows
    item_rows = _Rows()
    stack.enter_context(patch.object(ws.MaterialReturnItem, "filter", new=lambda *a, **k: item_rows))
    rec["item_rows"] = item_rows

    async def _bulk(rows: List[Any]):
        rec["lines"] = list(rows)

    stack.enter_context(patch.object(ws.MaterialReturnItem, "bulk_create", new=_bulk))
    stack.enter_context(
        patch.object(
            ws,
            "_load_document_line_materials",
            new=AsyncMock(return_value=materials if materials is not None else {11: _material(11), 12: _material(12)}),
        )
    )
    stack.enter_context(patch.object(ws, "_load_warehouse_params", new=AsyncMock(return_value={})))
    stack.enter_context(patch.object(ws, "_validate_batch_serial_policy", new=AsyncMock()))

    async def _department(department_id: Any) -> Dict[str, Any]:
        rec["department_calls"].append(department_id)
        return {"department_id": 9, "department_name": "质检部"} if department_id else {
            "department_id": None,
            "department_name": None,
        }

    stack.enter_context(patch.object(ws, "snapshot_department_field", new=_department))

    async def _get_user_by_id(self, row_id: Any, tenant_id: Any = None, **kwargs: Any):
        rec["operator_lookup"].append(row_id)
        return SimpleNamespace(id=row_id, full_name="李四", username="lisi")

    stack.enter_context(
        patch("infra.services.user_service.UserService.get_user_by_id", new=_get_user_by_id)
    )

    service = ws.MaterialReturnService()
    service.get_user_info = AsyncMock(return_value={"name": "制单人"})
    return service, rec


_BORROWED = dict(
    borrow_quantity=Decimal("4"),
    batch_number="B1",
    production_date=date(2026, 11, 1),
    expiry_date=date(2027, 11, 1),
    location_id=77,
    location_code="A-01",
    aux_quantity=Decimal("10"),
    aux_unit="箱",
    unit_conversion_rate=Decimal("5"),
)


def test_return_create_links_borrow_line_and_carries_line_information():
    borrow = _borrow_header(department="生产部", department_id=2)
    borrow_lines = [_borrow_line(71, 11, **_BORROWED), _borrow_line(72, 12)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines, borrow=borrow)
        data = MaterialReturnCreate(
            return_code="MR7101",
            borrow_id=7001,
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[
                _return_item_payload(11, borrow_item_id=71, return_quantity=2),
                _return_item_payload(12, borrow_item_id=72, line_no=6),
            ],
        )
        asyncio.run(service.create_material_return(1, data, created_by=3))

    first, second = rec["lines"]
    assert [first.line_no, second.line_no] == [1, 6]
    # 归还回原批次：批号 / 生产日期 / 有效期 / 库位随借料行带回
    assert first.borrow_item_id == 71
    assert first.batch_number == "B1"
    assert first.production_date == date(2026, 11, 1)
    assert first.expiry_date == date(2027, 11, 1)
    assert first.location_id == 77
    assert first.location_code == "A-01"
    # 双计量没填：单位 / 换算率照带，副数量按归还比例折算（10 × 2 / 4）
    assert first.aux_quantity == Decimal("5.0000")
    assert first.aux_unit == "箱"
    assert first.unit_conversion_rate == Decimal("5")
    # 部门没传取来源借料单；经办人没传取制单人
    assert rec["header"]["department_id"] == 2
    assert rec["header"]["department_name"] == "生产部"
    assert rec["header"]["operator_id"] == 3
    assert rec["header"]["operator_name"] == "制单人"


def test_return_create_does_not_inherit_location_into_another_warehouse():
    borrow_lines = [_borrow_line(71, 11, **_BORROWED)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines)
        data = MaterialReturnCreate(
            return_code="MR7101",
            borrow_id=7001,
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            items=[
                _return_item_payload(11, borrow_item_id=71, warehouse_id=6, warehouse_name="二号仓"),
                _return_item_payload(11, line_no=2, warehouse_id=6, warehouse_name="二号仓"),
            ],
        )
        asyncio.run(service.create_material_return(1, data, created_by=3))

    # 归还仓（6）≠ 借出仓（5）：批号 / 日期仍随借料行，库位不带（库位属于借出仓）
    assert rec["lines"][0].warehouse_id == 6
    assert rec["lines"][0].batch_number == "B1"
    assert rec["lines"][0].production_date == date(2026, 11, 1)
    assert rec["lines"][0].location_id is None
    assert rec["lines"][0].location_code is None


def test_return_create_matches_borrow_line_by_material_only_when_unique():
    borrow_lines = [_borrow_line(71, 11), _borrow_line(72, 12), _borrow_line(73, 12)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines)

        def _payload(material_id: int) -> MaterialReturnCreate:
            return MaterialReturnCreate(
                return_code="MR7101",
                borrow_id=7001,
                borrow_code="MB7001",
                warehouse_id=5,
                warehouse_name="一号仓",
                items=[_return_item_payload(material_id)],
            )

        asyncio.run(service.create_material_return(1, _payload(11), created_by=3))
        assert rec["lines"][0].borrow_item_id == 71

        rec["lines"] = []
        with pytest.raises(ValidationError, match="多条借料明细"):
            asyncio.run(service.create_material_return(1, _payload(12), created_by=3))
        assert rec["lines"] == []


def test_return_create_rejects_unknown_borrow_line():
    borrow_lines = [_borrow_line(71, 11)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines)

        def _payload(**overrides: Any) -> MaterialReturnCreate:
            material_id = overrides.pop("material_id", 11)
            return MaterialReturnCreate(
                return_code="MR7101",
                borrow_id=7001,
                borrow_code="MB7001",
                warehouse_id=5,
                warehouse_name="一号仓",
                items=[_return_item_payload(material_id, **overrides)],
            )

        # borrow_item_id 不属于该借料单：不再退回按物料匹配
        with pytest.raises(ValidationError, match="借料明细不存在"):
            asyncio.run(service.create_material_return(1, _payload(borrow_item_id=999), created_by=3))
        # 借料单里没有这个物料
        with pytest.raises(ValidationError, match="没有对应的借料明细"):
            asyncio.run(service.create_material_return(1, _payload(material_id=99), created_by=3))

    assert rec["lines"] == []


def test_return_create_explicit_department_and_operator():
    borrow_lines = [_borrow_line(71, 11, **_BORROWED)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines)
        data = MaterialReturnCreate(
            return_code="MR7101",
            borrow_id=7001,
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=9,
            department_name="页面上的旧名字",
            operator_id=5,
            items=[_return_item_payload(11, borrow_item_id=71)],
        )
        asyncio.run(service.create_material_return(1, data, created_by=3))

    assert rec["department_calls"] == [9]
    assert rec["header"]["department_id"] == 9
    assert rec["header"]["department_name"] == "质检部"
    assert rec["operator_lookup"] == [5]
    assert rec["header"]["operator_name"] == "李四"


def test_return_update_replaces_lines_and_keeps_operator_on_empty_echo():
    borrow = _borrow_header(department="生产部", department_id=2)
    borrow_lines = [_borrow_line(71, 11, **_BORROWED)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines, borrow=borrow)
        service.get_material_return_by_id = AsyncMock(return_value=_return_header(borrow_id=7001, status="待归还"))
        data = MaterialReturnUpdate(
            borrow_id=7001,
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            operator_id=None,
            operator_name=None,
            notes="改一下",
            items=[_return_item_payload(11, borrow_item_id=71, return_quantity=1)],
        )
        asyncio.run(service.update_material_return(1, 7101, data, updated_by=3))

    assert rec["lines"][0].borrow_item_id == 71
    assert rec["lines"][0].aux_quantity == Decimal("2.5000")
    assert rec["item_rows"].deletes == 1  # 旧明细整单替换
    header_update = rec["header_rows"].updates[0]
    # 部门没传：保留原值；经办人原样回传空值：不清空
    assert "department_id" not in header_update
    assert "operator_id" not in header_update
    assert header_update["total_quantity"] == Decimal("1")


def test_return_update_clears_department_on_explicit_null():
    borrow_lines = [_borrow_line(71, 11)]
    with ExitStack() as stack:
        service, rec = _return_env(stack, borrow_lines=borrow_lines)
        service.get_material_return_by_id = AsyncMock(return_value=_return_header(borrow_id=7001))
        data = MaterialReturnUpdate(
            borrow_id=7001,
            borrow_code="MB7001",
            warehouse_id=5,
            warehouse_name="一号仓",
            department_id=None,
            department_name=None,
        )
        asyncio.run(service.update_material_return(1, 7101, data, updated_by=3))

    header_update = rec["header_rows"].updates[0]
    assert header_update["department_id"] is None
    assert header_update["department_name"] is None


# ───────── 还料：确认归还 ─────────


def _return_confirm_env(stack: ExitStack, items: List[Any], *, borrow_line: Optional[Any] = None):
    stack.enter_context(patch.object(ws, "reuse_or_begin_transaction", lambda: _FakeTx()))
    detail = SimpleNamespace(
        return_code="MR7101",
        borrow_id=7001,
        borrow_code="MB7001",
        returner_id=None,
        returner_name=None,
        return_time=datetime(2026, 12, 6, 9, 0, 0),
        items=list(items),
    )
    header_rows = _Rows()
    stack.enter_context(patch.object(ws.MaterialReturn, "filter", new=lambda *a, **k: header_rows))
    stack.enter_context(
        patch.object(ws.MaterialReturn, "get", new=AsyncMock(return_value=_return_header(return_code="MR7101")))
    )
    item_rows = _Rows(items)
    stack.enter_context(patch.object(ws.MaterialReturnItem, "filter", new=lambda *a, **k: item_rows))
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.document_action_policy.warehouse_inbound_hub.assert_inbound_hub_capability",
            new=MagicMock(),
        )
    )
    stack.enter_context(patch.object(ws, "_load_materials_by_ids", new=AsyncMock(return_value={})))
    stack.enter_context(
        patch.object(
            ws,
            "_convert_line_to_posting_quantities",
            new=lambda **kwargs: SimpleNamespace(quantity=Decimal("2"), base_quantity=None),
        )
    )
    stack.enter_context(
        patch.object(ws, "_inventory_posting_call_kwargs", new=lambda posting: {"quantity": posting.quantity})
    )
    increase = AsyncMock(return_value=True)
    stack.enter_context(
        patch(
            "apps.kuaizhizao.services.inventory_service.InventoryService._increase_stock_no_atomic",
            new=increase,
        )
    )
    borrow_item_rows = _Rows([borrow_line] if borrow_line else [])
    stack.enter_context(
        patch.object(ws.MaterialBorrowItem, "filter", new=lambda *a, **k: borrow_item_rows)
    )
    get_or_none = AsyncMock(return_value=borrow_line)
    stack.enter_context(patch.object(ws.MaterialBorrowItem, "get_or_none", new=get_or_none))

    service = ws.MaterialReturnService()
    service.get_material_return_by_id = AsyncMock(return_value=detail)
    service.get_user_name = AsyncMock(return_value="张三")
    return service, {
        "increase": increase,
        "get_or_none": get_or_none,
        "borrow_item_rows": borrow_item_rows,
    }


def _return_line(line_id: int, **overrides: Any) -> SimpleNamespace:
    base = dict(
        id=line_id,
        material_id=11,
        material_code="M11",
        material_unit="个",
        return_quantity=Decimal("2"),
        borrow_item_id=71,
        warehouse_id=6,
        warehouse_name="二号仓",
        location_id=77,
        location_code="A-01",
        batch_number="B1",
        production_date=date(2026, 11, 1),
        expiry_date=date(2027, 11, 1),
        serial_numbers=None,
        aux_quantity=None,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def test_return_confirm_posts_from_line_warehouse_with_line_production_date():
    borrow_line = _borrow_line(71, 11, returned_quantity=Decimal("1"))
    with ExitStack() as stack:
        service, rec = _return_confirm_env(
            stack, [_return_line(1), _return_line(2, warehouse_id=5, location_id=None, location_code=None, production_date=None)],
            borrow_line=borrow_line,
        )
        asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    first, second = (call.kwargs for call in rec["increase"].await_args_list)
    # 归还仓是明细级信息：按行仓库入库（表头是 5），带行库位
    assert first["warehouse_id"] == 6
    assert first["location_id"] == 77
    assert first["location_code"] == "A-01"
    # 台账生产日期取行上随借料行带回的快照；行上没有才按归还日
    assert first["ledger_production_date"] == date(2026, 11, 1)
    assert second["ledger_production_date"] == date(2026, 12, 6)
    assert "location_id" not in second
    # 借料行已归还数量只按来源行回链回写
    assert rec["get_or_none"].await_args_list[0].kwargs["id"] == 71
    assert rec["get_or_none"].await_args_list[0].kwargs["borrow_id"] == 7001
    assert "material_id" not in rec["get_or_none"].await_args_list[0].kwargs
    assert rec["borrow_item_rows"].updates[0]["returned_quantity"] == Decimal("3")


def test_return_confirm_blocks_when_line_has_no_borrow_link():
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, [_return_line(1, borrow_item_id=None)])
        with pytest.raises(ValidationError, match="未关联借料明细"):
            asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    rec["increase"].assert_not_awaited()


def test_return_confirm_blocks_when_borrow_line_not_found():
    with ExitStack() as stack:
        service, rec = _return_confirm_env(stack, [_return_line(1, borrow_item_id=999)], borrow_line=None)
        with pytest.raises(ValidationError, match="借料明细不存在"):
            asyncio.run(service.confirm_return(1, 7101, confirmed_by=3))

    rec["increase"].assert_not_awaited()


def test_return_item_schema_exposes_line_no_and_dual_quantity():
    from apps.kuaizhizao.schemas.warehouse import MaterialReturnItemResponse

    resp = MaterialReturnItemResponse.model_validate(
        SimpleNamespace(
            **{k: v for k, v in vars(_return_line(1)).items() if k != "aux_quantity"},
            material_name="物料11",
            tenant_id=1,
            return_id=7101,
            line_no=1,
            aux_quantity=Decimal("5"),
            aux_unit="箱",
            unit_conversion_rate=Decimal("5"),
            created_at=datetime(2026, 12, 6, 8, 0, 0),
            updated_at=datetime(2026, 12, 6, 8, 0, 0),
        )
    )
    assert resp.line_no == 1
    assert resp.aux_unit == "箱"
    assert resp.production_date == date(2026, 11, 1)
