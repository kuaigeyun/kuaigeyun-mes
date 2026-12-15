"""来料检验不合格 → 采购退货：先检验后入库（采购订单来源）的不合格品没进过库存，不能走出库的采购退货单。

覆盖三处：下推能力与接口拦截、不合格品台账的「退货」处置、历史已下推退货单的确认退货。内存桩，不依赖数据库。
"""

from __future__ import annotations

from contextlib import ExitStack
from types import SimpleNamespace
from typing import Any, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.models.defect_record import DefectRecord
from apps.kuaizhizao.models.document_relation import DocumentRelation
from apps.kuaizhizao.models.incoming_inspection import IncomingInspection
from apps.kuaizhizao.services.defect_record_service import DefectRecordService
from apps.kuaizhizao.services.document_action_policy.quality_inspection_record import (
    QUALITY_INSPECTION_PUSH_RETURN_NOT_RECEIVED_REASON,
    assert_quality_inspection_capability,
    derive_quality_inspection_capabilities,
)
from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES
from apps.kuaizhizao.services.warehouse_service import (
    assert_purchase_return_not_from_unreceived_iqc,
)
from infra.exceptions.exceptions import BusinessLogicError


class _Await:
    def __init__(self, value: Any):
        self._value = value

    def __await__(self):
        async def _run():
            return self._value

        return _run().__await__()


def _inspection(**overrides: Any) -> SimpleNamespace:
    """检验 10：合格 7、不合格 3，已审核，关联着合格数下推出来的入库单。"""
    base = {
        "status": "已审核",
        "review_status": "通过",
        "quality_status": "不合格",
        "inspection_result": "已检验",
        "qualified_quantity": 7,
        "unqualified_quantity": 3,
        "purchase_order_id": 436,
        "purchase_receipt_id": 627,
    }
    base.update(overrides)
    return SimpleNamespace(**base)


# ---------------------------------------------------------------------------
# 下推能力与接口拦截
# ---------------------------------------------------------------------------


def test_push_purchase_return_blocked_when_inspected_before_receipt():
    caps = derive_quality_inspection_capabilities(
        _inspection(source_type="purchase_order"),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=0,
        supports_push_inbound=True,
        pushed_inbound_quantity=0,
    )
    assert not caps.push_purchase_return.allowed
    assert caps.push_purchase_return.reason == QUALITY_INSPECTION_PUSH_RETURN_NOT_RECEIVED_REASON
    # 合格数下推采购入库不受影响
    assert caps.push_inbound.allowed


def test_push_purchase_return_still_allowed_when_inspected_after_receipt():
    """整批先入库再检验：不合格品在库里，退货出库是对的。"""
    caps = derive_quality_inspection_capabilities(
        _inspection(source_type="purchase_receipt"),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=0,
    )
    assert caps.push_purchase_return.allowed


def test_assert_push_purchase_return_raises_with_readable_message():
    with pytest.raises(BusinessLogicError) as exc:
        assert_quality_inspection_capability(
            _inspection(source_type="purchase_order"),
            "push_purchase_return",
            supports_purchase_return=True,
        )
    assert str(exc.value) == CAPABILITY_REASON_MESSAGES[QUALITY_INSPECTION_PUSH_RETURN_NOT_RECEIVED_REASON]
    assert "未入库" in str(exc.value)


def test_fully_pushed_purchase_order_source_keeps_not_received_reason():
    """历史上已下推过的也一样：删掉那张待退货单后也不会放开，不能再提示「删后可再次下推」。"""
    caps = derive_quality_inspection_capabilities(
        _inspection(source_type="purchase_order"),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=3,
    )
    assert not caps.push_purchase_return.allowed
    assert caps.push_purchase_return.reason == QUALITY_INSPECTION_PUSH_RETURN_NOT_RECEIVED_REASON


def test_fully_pushed_inspected_after_receipt_keeps_already_pushed_reason():
    caps = derive_quality_inspection_capabilities(
        _inspection(source_type="purchase_receipt"),
        supports_purchase_return=True,
        pushed_purchase_return_quantity=3,
    )
    assert not caps.push_purchase_return.allowed
    assert caps.push_purchase_return.reason == "quality_inspection.push_purchase_return.already_pushed"


def test_no_unqualified_keeps_generic_reason_for_purchase_order_source():
    caps = derive_quality_inspection_capabilities(
        _inspection(source_type="purchase_order", unqualified_quantity=0),
        supports_purchase_return=True,
    )
    assert caps.push_purchase_return.reason == "quality_inspection.push_purchase_return.not_allowed"


# ---------------------------------------------------------------------------
# 不合格品台账的「退货」处置
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "source_type, expect_return_created",
    [("purchase_order", False), ("purchase_receipt", True)],
)
async def test_return_disposition_creates_purchase_return_only_when_goods_received(
    source_type, expect_return_created
):
    """先检验后入库：退货只是实物退回供应商，不出采购退货单，处置直接闭环。"""
    defect = SimpleNamespace(
        id=88,
        tenant_id=9,
        disposition="return",
        incoming_inspection_id=265,
        purchase_return_id=None,
        remarks="",
    )
    svc = DefectRecordService()
    mark = AsyncMock()
    execute = AsyncMock()
    with ExitStack() as stack:
        stack.enter_context(patch.object(DefectRecord, "get", AsyncMock(return_value=defect)))
        stack.enter_context(
            patch.object(
                IncomingInspection, "get_or_none", AsyncMock(return_value=_inspection(source_type=source_type))
            )
        )
        stack.enter_context(patch.object(svc, "_mark_disposition_processed", mark))
        stack.enter_context(patch.object(svc, "_execute_return_disposition", execute))

        await svc._apply_disposition_after_persist(9, 88, 7)

    assert execute.await_count == (1 if expect_return_created else 0)
    mark.assert_awaited_once()


# ---------------------------------------------------------------------------
# 历史已下推退货单：确认退货
# ---------------------------------------------------------------------------


class _RelationQuery:
    def __init__(self, source_ids: List[Any]):
        self._source_ids = list(source_ids)

    async def values_list(self, *fields: Any, **kwargs: Any):
        return list(self._source_ids)


class _InspectionQuery:
    def __init__(self, rows: List[Any]):
        self._rows = list(rows)

    def __await__(self):
        return _Await(list(self._rows)).__await__()

    async def all(self):
        return list(self._rows)


def _patch_return_source(inspection: Optional[SimpleNamespace]) -> ExitStack:
    """退货单 → 来料检验单的关联：inspection 为 None 表示退货单不是来料检验下推的。"""
    stack = ExitStack()
    stack.enter_context(
        patch.object(
            DocumentRelation,
            "filter",
            lambda **kw: _RelationQuery([265] if inspection is not None else []),
        )
    )
    stack.enter_context(
        patch.object(
            IncomingInspection,
            "filter",
            lambda **kw: _InspectionQuery([inspection] if inspection is not None else []),
        )
    )
    return stack


@pytest.mark.asyncio
async def test_confirm_blocked_for_return_pushed_from_inspected_before_receipt_iqc():
    with _patch_return_source(_inspection(source_type="purchase_order")):
        with pytest.raises(BusinessLogicError) as exc:
            await assert_purchase_return_not_from_unreceived_iqc(9, 41)
    assert "不能确认退货" in str(exc.value)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "inspection",
    [
        _inspection(source_type="purchase_receipt"),
        None,
    ],
    ids=["inspected_after_receipt", "not_from_inspection"],
)
async def test_confirm_allowed_otherwise(inspection):
    with _patch_return_source(inspection):
        await assert_purchase_return_not_from_unreceived_iqc(9, 40)
