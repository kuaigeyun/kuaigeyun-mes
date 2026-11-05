"""工序跳转关闸：按前序 allow_jump 找最近关闸道。"""

from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from apps.kuaizhizao.services.operation_jump_rules import (
    find_nearest_jump_gate,
    resolve_material_incoming_qty,
    validate_reporting_respects_jump_gates,
    validate_start_respects_jump_gates,
)
from infra.exceptions.exceptions import BusinessLogicError


def _op(seq: int, *, allow_jump: bool, name: str = "", transfer: str = "0", status: str = "pending"):
    return SimpleNamespace(
        id=seq,
        sequence=seq,
        allow_jump=allow_jump,
        operation_name=name or f"OP{seq}",
        deleted_at=None,
        status=status,
        completed_quantity=Decimal("0"),
        qualified_quantity=Decimal(transfer),
        work_order_id=1,
    )


def test_all_prior_jump_open_no_gate():
    preds = [_op(i, allow_jump=True) for i in range(1, 9)]
    assert find_nearest_jump_gate(preds) is None


def test_nearest_closed_gate_wins():
    preds = [
        _op(1, allow_jump=True),
        _op(2, allow_jump=True),
        _op(3, allow_jump=True),
        _op(4, allow_jump=False, name="关闸4"),
        _op(5, allow_jump=True),
    ]
    gate = find_nearest_jump_gate(preds)
    assert gate is not None
    assert gate.sequence == 4
    assert gate.operation_name == "关闸4"


def test_sequential_all_closed_uses_adjacent():
    preds = [_op(i, allow_jump=False) for i in range(1, 5)]
    gate = find_nearest_jump_gate(preds)
    assert gate is not None
    assert gate.sequence == 4


@pytest.mark.asyncio
async def test_start_blocked_when_gate_has_no_transfer():
    current = _op(5, allow_jump=True)
    gate = _op(4, allow_jump=False, name="关闸4", transfer="0")
    ordered = [_op(1, allow_jump=True), _op(2, allow_jump=True), _op(3, allow_jump=True), gate, current]

    with patch(
        "apps.kuaizhizao.services.operation_jump_rules.qualified_transfer_quantity_async",
        new=AsyncMock(return_value=Decimal("0")),
    ):
        with pytest.raises(BusinessLogicError, match="关闸4"):
            await validate_start_respects_jump_gates(
                1, 1, current, ordered_operations=ordered
            )


@pytest.mark.asyncio
async def test_start_ok_when_all_prior_open():
    current = _op(9, allow_jump=False)
    ordered = [_op(i, allow_jump=True) for i in range(1, 9)] + [current]
    await validate_start_respects_jump_gates(1, 1, current, ordered_operations=ordered)


@pytest.mark.asyncio
async def test_report_capped_by_gate_transfer():
    current = _op(5, allow_jump=True)
    gate = _op(4, allow_jump=False, name="关闸4", transfer="30")
    ordered = [_op(1, allow_jump=True), _op(2, allow_jump=True), _op(3, allow_jump=True), gate, current]

    with patch(
        "apps.kuaizhizao.services.operation_jump_rules.qualified_transfer_quantity_async",
        new=AsyncMock(return_value=Decimal("30")),
    ):
        with pytest.raises(BusinessLogicError, match="不能超过"):
            await validate_reporting_respects_jump_gates(
                1,
                1,
                current,
                reporting_type="quantity",
                reported_quantity=Decimal("40"),
                ordered_operations=ordered,
            )


@pytest.mark.asyncio
async def test_report_free_when_all_prior_open():
    current = _op(9, allow_jump=False)
    ordered = [_op(i, allow_jump=True) for i in range(1, 9)] + [current]
    await validate_reporting_respects_jump_gates(
        1,
        1,
        current,
        reporting_type="quantity",
        reported_quantity=Decimal("100"),
        ordered_operations=ordered,
    )


@pytest.mark.asyncio
async def test_incoming_uses_gate_not_adjacent_when_skipped():
    """1～3 开跳转、4 关 → 第 6 道转入取 4，而非紧邻 5。"""
    current = _op(6, allow_jump=True)
    gate = _op(4, allow_jump=False, name="关闸4")
    op5 = _op(5, allow_jump=True)
    ordered = [
        _op(1, allow_jump=True),
        _op(2, allow_jump=True),
        _op(3, allow_jump=True),
        gate,
        op5,
        current,
    ]
    wo = SimpleNamespace(id=1, quantity=Decimal("100"))

    with patch(
        "apps.kuaizhizao.services.operation_jump_rules.qualified_transfer_quantity_async",
        new=AsyncMock(return_value=Decimal("25")),
    ) as transfer_mock:
        incoming = await resolve_material_incoming_qty(
            1,
            wo,
            current,
            plan_qty=Decimal("100"),
            adjacent_prev_transfer=Decimal("99"),  # 紧邻 5 的转入，不应采用
            ordered_operations=ordered,
        )
    assert incoming == Decimal("25")
    assert transfer_mock.await_args.args[2].sequence == 4


@pytest.mark.asyncio
async def test_incoming_plan_when_all_prior_open():
    current = _op(9, allow_jump=False)
    ordered = [_op(i, allow_jump=True) for i in range(1, 9)] + [current]
    wo = SimpleNamespace(id=1, quantity=Decimal("100"), over_report_mode="none", over_report_value=0)

    with patch(
        "apps.kuaizhizao.services.over_report_rules.first_operation_material_incoming",
        return_value=Decimal("100"),
    ):
        incoming = await resolve_material_incoming_qty(
            1,
            wo,
            current,
            plan_qty=Decimal("100"),
            adjacent_prev_transfer=Decimal("50"),
            ordered_operations=ordered,
        )
    assert incoming == Decimal("100")
