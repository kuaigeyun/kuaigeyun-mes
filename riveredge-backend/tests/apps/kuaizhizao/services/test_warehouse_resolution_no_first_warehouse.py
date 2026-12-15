"""仓库解析与采购下推入库仓库：不再取「租户首个启用仓」顶替（真源顺序 + 唯一候选 + 歧义报错）。"""

from __future__ import annotations

import asyncio
from contextlib import ExitStack
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.services import purchase_service as po
from apps.kuaizhizao.services.purchase_service import _resolve_purchase_order_warehouse
from apps.kuaizhizao.utils import warehouse_resolver as wr
from apps.kuaizhizao.utils.document_line_location import resolve_inbound_posting_location
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


# ───────── 内存里的仓库表 ─────────

def _wh(
    wid: int,
    name: str,
    *,
    warehouse_type: str = "normal",
    is_active: bool = True,
    workshop_id: Optional[int] = None,
    work_center_id: Optional[int] = None,
    workstation_id: Optional[int] = None,
) -> SimpleNamespace:
    return SimpleNamespace(
        id=wid,
        name=name,
        code=f"WH-{wid}",
        tenant_id=1,
        warehouse_type=warehouse_type,
        is_active=is_active,
        deleted_at=None,
        workshop_id=workshop_id,
        work_center_id=work_center_id,
        workstation_id=workstation_id,
    )


def _match(row: Any, pred: Dict[str, Any]) -> bool:
    for key, expected in pred.items():
        if key.endswith("__isnull"):
            value = getattr(row, key[: -len("__isnull")], None)
            if (value is None) != bool(expected):
                return False
        elif key.endswith("__in"):
            if getattr(row, key[: -len("__in")], None) not in expected:
                return False
        elif getattr(row, key, None) != expected:
            return False
    return True


class _Query:
    def __init__(self, rows: List[Any], preds: List[Dict[str, Any]]):
        self.rows, self.preds = rows, preds

    def filter(self, **kwargs: Any) -> "_Query":
        return _Query(self.rows, self.preds + [kwargs])

    def order_by(self, *args: Any, **kwargs: Any) -> "_Query":
        return self

    async def _hits(self) -> List[Any]:
        return [r for r in self.rows if all(_match(r, p) for p in self.preds)]

    async def all(self) -> List[Any]:
        return await self._hits()

    async def first(self) -> Any:
        hits = await self._hits()
        return hits[0] if hits else None


class _FakeWarehouses:
    rows: List[Any] = []

    @classmethod
    async def get_or_none(cls, **kwargs: Any) -> Any:
        hits = [r for r in cls.rows if _match(r, kwargs)]
        return hits[0] if hits else None

    @classmethod
    def filter(cls, **kwargs: Any) -> _Query:
        return _Query(cls.rows, [kwargs])


def _env(stack: ExitStack, *rows: Any, material_default: Any = None) -> None:
    """换上内存仓库表与物料默认仓桩。"""
    _FakeWarehouses.rows = list(rows)
    stack.enter_context(patch.object(wr, "Warehouse", _FakeWarehouses))
    stack.enter_context(
        patch(
            "apps.master_data.services.material_service.resolve_primary_default_warehouse_from_material",
            new=AsyncMock(return_value=material_default),
        )
    )


_WO = SimpleNamespace(id=8001, code="WO-1", workshop_id=2, work_center_id=None)
_TENANT = 1


# ───────── 采购下推的行入库仓库 ─────────

def test_inbound_resolution_explicit_then_document_then_material_default():
    with ExitStack() as stack:
        _env(
            stack,
            _wh(5, "一号仓"),
            _wh(6, "二号仓"),
            material_default=(5, "一号仓"),
        )
        resolve = wr.resolve_inbound_warehouse_for_purchase_push

        # 下推弹窗每行所选优先于一切
        assert asyncio.run(resolve(_TENANT, material_id=11, explicit_warehouse_id=6, document_warehouse_id=5)) == (6, "二号仓")
        # 其次来源采购订单表头的入库仓库
        assert asyncio.run(resolve(_TENANT, material_id=11, document_warehouse_id=6)) == (6, "二号仓")
        # 再到物料默认仓
        assert asyncio.run(resolve(_TENANT, material_id=11)) == (5, "一号仓")


def test_inbound_resolution_takes_tenant_unique_normal_warehouse_else_blocks():
    with ExitStack() as stack:
        # 租户只有一个启用普通仓：没有歧义，直接取它（另有一个线边仓不算入库候选）
        _env(stack, _wh(5, "一号仓"), _wh(9, "线边仓", warehouse_type="line_side"))
        assert asyncio.run(wr.resolve_inbound_warehouse_for_purchase_push(_TENANT, material_id=11)) == (5, "一号仓")

    with ExitStack() as stack:
        # 多个普通仓、物料没配默认仓：不再按 id 取「首个启用仓」，报错让用户选
        _env(stack, _wh(5, "一号仓"), _wh(6, "二号仓"))
        with pytest.raises(ValidationError) as caught:
            asyncio.run(wr.resolve_inbound_warehouse_for_purchase_push(_TENANT, material_id=11))
        assert caught.value.details == {"reason": "inbound_warehouse_ambiguous"}
        assert "请指定入库仓库" in str(caught.value)

    with ExitStack() as stack:
        # 只有线边仓：没有可入库的普通仓
        _env(stack, _wh(9, "线边仓", warehouse_type="line_side"))
        with pytest.raises(ValidationError, match="未配置可用入库仓库"):
            asyncio.run(wr.resolve_inbound_warehouse_for_purchase_push(_TENANT, material_id=11))


def test_inbound_resolution_rejects_invalid_or_deactivated_warehouse():
    with ExitStack() as stack:
        _env(stack, _wh(5, "一号仓"), _wh(6, "旧仓", is_active=False))

        # 显式指定的仓库不存在：报错，不悄悄换成别的仓
        with pytest.raises(ValidationError, match="指定的入库仓库不存在或已停用"):
            asyncio.run(wr.resolve_inbound_warehouse_for_purchase_push(_TENANT, explicit_warehouse_id=99))
        # 订单表头记的仓库已停用：要求重新指定
        with pytest.raises(ValidationError, match="已停用"):
            asyncio.run(wr.resolve_inbound_warehouse_for_purchase_push(_TENANT, document_warehouse_id=6))


def test_po_push_line_warehouse_follows_order_header_and_labels_ambiguity():
    svc = po.PurchaseService()
    item = SimpleNamespace(id=61, material_id=11, material_code="M-101", material_name="钢板")
    with ExitStack() as stack:
        _env(stack, _wh(5, "一号仓"), _wh(6, "二号仓"))
        stack.enter_context(
            patch(
                "apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id",
                new=AsyncMock(side_effect=lambda tenant_id, wid, preferred_name=None: f"仓{wid}"),
            )
        )
        # 订单表头记了入库仓库：行仓库取它
        assert asyncio.run(
            svc._resolve_po_push_line_warehouse(_TENANT, item, document_warehouse_id=6)
        ) == (6, "二号仓")
        # 弹窗逐行所选覆盖订单表头
        assert asyncio.run(
            svc._resolve_po_push_line_warehouse(
                _TENANT, item, line_warehouses={61: 5}, document_warehouse_id=6
            )
        ) == (5, "一号仓")
        # 都定不了：带上物料标签报错
        with pytest.raises(ValidationError, match="物料 M-101：存在多个可用入库仓库，请指定入库仓库"):
            asyncio.run(svc._resolve_po_push_line_warehouse(_TENANT, item))


def test_po_push_preview_prefills_from_order_header_and_blanks_when_ambiguous():
    svc = po.PurchaseService()
    preview_items = [{"item_id": 61, "material_id": 11}, {"item_id": 62, "material_id": 12}]
    with ExitStack() as stack:
        _env(stack, _wh(5, "一号仓"), _wh(6, "二号仓"))
        # 订单表头记了入库仓库：预览行预填它
        filled = asyncio.run(
            svc._enrich_po_push_preview_items_with_warehouse(_TENANT, preview_items, document_warehouse_id=5)
        )
        assert [(r["warehouse_id"], r["warehouse_name"]) for r in filled] == [(5, "一号仓"), (5, "一号仓")]
        # 订单表头没记、物料没配默认仓、租户多仓：不预填，由用户在下推弹窗逐行选
        blank = asyncio.run(svc._enrich_po_push_preview_items_with_warehouse(_TENANT, preview_items))
        assert [(r["warehouse_id"], r["warehouse_name"]) for r in blank] == [(None, None), (None, None)]


def test_purchase_order_header_warehouse_name_resolved_from_master_data():
    with ExitStack() as stack:
        resolve_name = AsyncMock(side_effect=lambda tenant_id, wid, preferred_name=None: f"仓{wid}")
        stack.enter_context(
            patch("apps.kuaizhizao.services.warehouse_service._resolve_warehouse_name_by_id", new=resolve_name)
        )
        # 没选：清空，不查仓库
        assert asyncio.run(_resolve_purchase_order_warehouse(_TENANT, None)) == (None, None)
        resolve_name.assert_not_awaited()
        # 选了：名称按仓库主数据落快照（不信任请求体带的名称）
        assert asyncio.run(_resolve_purchase_order_warehouse(_TENANT, 6)) == (6, "仓6")


# ───────── 工单备料的来源仓 / 目标线边仓 ─────────

def test_work_order_source_warehouse_resolution():
    resolve = wr.resolve_source_warehouse_for_work_order
    with ExitStack() as stack:
        _env(
            stack,
            _wh(5, "公共仓"),
            _wh(7, "一车间仓", workshop_id=2),
            _wh(8, "二车间仓", workshop_id=3),
            _wh(9, "旧仓", is_active=False),
        )
        # 显式指定优先
        assert asyncio.run(resolve(_TENANT, _WO, 5)) == (5, "公共仓")
        # 工单所在车间只关联一个普通仓：取它
        assert asyncio.run(resolve(_TENANT, _WO)) == (7, "一车间仓")
        # 工单没有车间、租户多个普通仓：歧义
        with pytest.raises(BusinessLogicError) as caught:
            asyncio.run(resolve(_TENANT, SimpleNamespace(id=1, workshop_id=None, work_center_id=None)))
        assert caught.value.details == {"reason": "source_warehouse_ambiguous"}

    with ExitStack() as stack:
        _env(stack, _wh(5, "唯一的仓"))
        # 租户只有一个启用普通仓：取它
        assert asyncio.run(resolve(_TENANT, None)) == (5, "唯一的仓")

    with ExitStack() as stack:
        _env(stack, _wh(5, "一车间仓", workshop_id=2), _wh(6, "一车间另一仓", workshop_id=2))
        # 车间关联了多个仓：歧义，不按 id 取首个
        with pytest.raises(BusinessLogicError, match="工单所在车间关联了多个普通仓"):
            asyncio.run(resolve(_TENANT, _WO))

    with ExitStack() as stack:
        _env(stack)
        # 显式指定的仓库不存在
        with pytest.raises(BusinessLogicError, match="指定的来源仓库不存在"):
            asyncio.run(resolve(_TENANT, _WO, 99))
        with pytest.raises(BusinessLogicError, match="未找到可用主仓"):
            asyncio.run(resolve(_TENANT, _WO))


def test_line_side_warehouse_resolution():
    resolve = wr.resolve_line_side_warehouse_for_work_order
    with ExitStack() as stack:
        _env(
            stack,
            _wh(11, "一线边仓", warehouse_type="line_side", work_center_id=21),
            _wh(12, "二线边仓", warehouse_type="line_side", work_center_id=22),
            _wh(13, "车间级线边仓", warehouse_type="line_side", workshop_id=2),
            _wh(14, "普通仓"),
        )
        # 显式指定优先
        assert asyncio.run(resolve(_TENANT, _WO, 12)) == (12, "二线边仓")
        # 工单工作中心关联的线边仓
        assert asyncio.run(
            resolve(_TENANT, SimpleNamespace(id=1, workshop_id=2, work_center_id=22))
        ) == (12, "二线边仓")
        # 工作中心没关联：取车间级线边仓
        assert asyncio.run(resolve(_TENANT, _WO)) == (13, "车间级线边仓")
        # 没有车间 / 工作中心、租户多个线边仓：歧义
        with pytest.raises(BusinessLogicError) as caught:
            asyncio.run(resolve(_TENANT, SimpleNamespace(id=1, workshop_id=None, work_center_id=None)))
        assert caught.value.details == {"reason": "line_side_warehouse_ambiguous"}

    with ExitStack() as stack:
        _env(stack, _wh(11, "线边仓", warehouse_type="line_side"))
        assert asyncio.run(resolve(_TENANT, None)) == (11, "线边仓")

    with ExitStack() as stack:
        _env(stack, _wh(5, "普通仓"))
        with pytest.raises(BusinessLogicError) as caught:
            asyncio.run(resolve(_TENANT, _WO))
        assert caught.value.details == {"reason": "line_side_warehouse_not_found"}


# ───────── 入库过账库位 ─────────

def test_inbound_posting_location_caches_default_per_warehouse_and_keeps_selected():
    underlying = AsyncMock(
        side_effect=lambda tenant_id, **kw: (
            (kw["location_id"], kw["location_code"]) if kw.get("location_id") else (1000 + kw["warehouse_id"], "整仓")
        )
    )
    with patch("apps.kuaizhizao.services.warehouse_service._resolve_line_location_pair", new=underlying):
        cache: Dict[int, Any] = {}
        first = asyncio.run(resolve_inbound_posting_location(1, 9, default_cache=cache))
        second = asyncio.run(resolve_inbound_posting_location(1, 9, default_cache=cache))
        other = asyncio.run(resolve_inbound_posting_location(1, 10, default_cache=cache))
        selected = asyncio.run(
            resolve_inbound_posting_location(1, 9, location_id=77, location_code="A-01", default_cache=cache)
        )
    assert (first, second, other, selected) == ((1009, "整仓"), (1009, "整仓"), (1010, "整仓"), (77, "A-01"))
    # 同仓默认库位只解析一次；行上带库位的每次都校验归属
    assert underlying.await_count == 3
    assert underlying.await_args_list[0].kwargs["location_id"] is None
    assert underlying.await_args_list[0].kwargs["direction_label"] == "入库"
    assert underlying.await_args_list[2].kwargs["location_id"] == 77


def test_inbound_posting_location_requires_warehouse_and_a_resolvable_location():
    with pytest.raises(ValueError, match="缺少仓库"):
        asyncio.run(resolve_inbound_posting_location(1, 0))
    underlying = AsyncMock(return_value=(None, None))
    with patch("apps.kuaizhizao.services.warehouse_service._resolve_line_location_pair", new=underlying):
        with pytest.raises(ValidationError, match="无法确定库位"):
            asyncio.run(resolve_inbound_posting_location(1, 9, material_label="M-1"))
