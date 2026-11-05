"""
工单工序跳转门禁。

运行时真源是工序行 ``allow_jump``（开单时由「工单允许跳转」+ 节点标记写入）：
- ``allow_jump=True``：后续工序可跳过本道，不强制吃本道转入；
- ``allow_jump=False``：关闸，后道报工/开工须校验本道合格转入。

例：1～8 开跳转 → 第 9 道可直接报；1～3 开、4 关 → 第 5 道必须卡第 4 道转入。
节点工序在开单时落 ``allow_jump=False``，因而成为关闸点。
"""

from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence

from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
from apps.kuaizhizao.services.operation_transfer_service import resolve_operation_transfer_qualified
from infra.exceptions.exceptions import BusinessLogicError


def operation_allows_jump(operation: Any) -> bool:
    """本道是否允许被后道跳过。"""
    return bool(getattr(operation, "allow_jump", False))


def effective_allow_jump(work_order: Any, work_order_operation: Optional[WorkOrderOperation] = None) -> bool:
    """
    兼容旧调用：是否「相对紧邻上道」放宽。

    新门禁以 ``find_nearest_jump_gate`` 为准；本函数仅表示「前序存在可跳过道」
    或工单级跳转开关（用于少数仍按布尔放宽的旁路，逐步淘汰）。
    """
    if work_order_operation is not None and operation_allows_jump(work_order_operation):
        return True
    if bool(getattr(work_order, "allow_operation_jump", False)):
        return True
    return False


def qualified_transfer_quantity(operation: WorkOrderOperation) -> Decimal:
    """同步回退：报工合格数（调用方应优先使用 qualified_transfer_quantity_async）。"""
    return Decimal(str(getattr(operation, "qualified_quantity", None) or 0))


async def qualified_transfer_quantity_async(
    tenant_id: int,
    work_order_id: int,
    operation: WorkOrderOperation,
    *,
    policy_cache: Optional[Dict[int, Any]] = None,
    inspections_by_op: Optional[Dict[int, List[Any]]] = None,
) -> Decimal:
    """上道工序转入下道的数量（方案质检须过程检验放行后计入）。"""
    return await resolve_operation_transfer_qualified(
        tenant_id,
        work_order_id,
        operation,
        policy_cache=policy_cache,
        inspections_by_op=inspections_by_op,
    )


def find_nearest_jump_gate(
    predecessors: Sequence[Any],
) -> Optional[Any]:
    """
    自近及远找最近一道 ``allow_jump=False`` 的前序（关闸工序）。
    若前序全部开跳转则返回 None（本道可不卡前序转入）。
    """
    for op in reversed(list(predecessors)):
        if getattr(op, "deleted_at", None) is not None:
            continue
        if not operation_allows_jump(op):
            return op
    return None


async def list_predecessors(
    tenant_id: int,
    work_order_id: int,
    current_sequence: int,
) -> List[WorkOrderOperation]:
    return await WorkOrderOperation.filter(
        tenant_id=tenant_id,
        work_order_id=work_order_id,
        sequence__lt=current_sequence,
        deleted_at__isnull=True,
    ).order_by("sequence").all()


async def resolve_jump_gate_predecessor(
    tenant_id: int,
    work_order_id: int,
    work_order_operation: WorkOrderOperation,
    *,
    ordered_operations: Optional[Sequence[WorkOrderOperation]] = None,
) -> Optional[WorkOrderOperation]:
    current_seq = int(getattr(work_order_operation, "sequence", None) or 0)
    if ordered_operations is not None:
        preds = [
            op
            for op in ordered_operations
            if int(getattr(op, "sequence", None) or 0) < current_seq
            and getattr(op, "deleted_at", None) is None
        ]
    else:
        preds = await list_predecessors(tenant_id, work_order_id, current_seq)
    return find_nearest_jump_gate(preds)


async def resolve_material_incoming_qty(
    tenant_id: int,
    work_order: Any,
    work_order_operation: WorkOrderOperation,
    *,
    plan_qty: Decimal,
    adjacent_prev_transfer: Decimal,
    ordered_operations: Optional[Sequence[WorkOrderOperation]] = None,
    policy_cache: Optional[Dict[int, Any]] = None,
    inspections_by_op: Optional[Dict[int, List[Any]]] = None,
) -> Decimal:
    """
    本道可用的在制转入上限。

    - 最近关闸前序存在：取其合格转出；
    - 前序全开跳转（或无前序）：按计划数 + 本道超报（与首道口径一致）。

    ``adjacent_prev_transfer`` 保留兼容；关闸为紧邻上道时与其一致。
    """
    plan = plan_qty if plan_qty > 0 else Decimal("0")
    from apps.kuaizhizao.services.over_report_rules import first_operation_material_incoming

    work_order_id = int(getattr(work_order_operation, "work_order_id", None) or getattr(work_order, "id") or 0)
    gate = await resolve_jump_gate_predecessor(
        tenant_id,
        work_order_id,
        work_order_operation,
        ordered_operations=ordered_operations,
    )
    if gate is None:
        return first_operation_material_incoming(plan, work_order_operation, work_order)

    # 关闸即紧邻上道时，调用方已算好 adjacent，可直接用，避免重复 IO
    if ordered_operations is not None:
        preds = [
            op
            for op in ordered_operations
            if int(getattr(op, "sequence", None) or 0)
            < int(getattr(work_order_operation, "sequence", None) or 0)
            and getattr(op, "deleted_at", None) is None
        ]
        if preds and int(getattr(preds[-1], "id", 0) or 0) == int(getattr(gate, "id", 0) or 0):
            return adjacent_prev_transfer if adjacent_prev_transfer > 0 else Decimal("0")

    return await qualified_transfer_quantity_async(
        tenant_id,
        work_order_id,
        gate,
        policy_cache=policy_cache,
        inspections_by_op=inspections_by_op,
    )


async def list_node_predecessors(
    tenant_id: int,
    work_order_id: int,
    current_sequence: int,
) -> List[WorkOrderOperation]:
    """兼容旧名：关闸前序（allow_jump=False），含节点落库形态。"""
    preds = await list_predecessors(tenant_id, work_order_id, current_sequence)
    gate = find_nearest_jump_gate(preds)
    return [gate] if gate is not None else []


async def validate_start_respects_node_operations(
    tenant_id: int,
    work_order_id: int,
    work_order_operation: WorkOrderOperation,
) -> None:
    """开工：若有关闸前序，其合格转入须 > 0。"""
    await validate_start_respects_jump_gates(tenant_id, work_order_id, work_order_operation)


async def validate_start_respects_jump_gates(
    tenant_id: int,
    work_order_id: int,
    work_order_operation: WorkOrderOperation,
    *,
    ordered_operations: Optional[Sequence[WorkOrderOperation]] = None,
) -> None:
    gate = await resolve_jump_gate_predecessor(
        tenant_id,
        work_order_id,
        work_order_operation,
        ordered_operations=ordered_operations,
    )
    if gate is None:
        return
    n_transfer = await qualified_transfer_quantity_async(tenant_id, work_order_id, gate)
    if n_transfer <= 0:
        raise BusinessLogicError(
            f"工序跳转规则：前序工序「{gate.operation_name}」尚无可转下道合格数量，不能开始当前工序"
        )


async def validate_reporting_respects_node_operations(
    tenant_id: int,
    work_order_id: int,
    work_order_operation: WorkOrderOperation,
    reporting_type: str,
    reported_quantity: Decimal,
) -> None:
    """兼容旧名 → 关闸前序报工校验。"""
    await validate_reporting_respects_jump_gates(
        tenant_id,
        work_order_id,
        work_order_operation,
        reporting_type=reporting_type,
        reported_quantity=reported_quantity,
    )


async def validate_reporting_respects_jump_gates(
    tenant_id: int,
    work_order_id: int,
    work_order_operation: WorkOrderOperation,
    reporting_type: str,
    reported_quantity: Decimal,
    *,
    ordered_operations: Optional[Sequence[WorkOrderOperation]] = None,
) -> None:
    """
    报工：
    - 无关闸前序：不卡前序转入；
    - 有关闸：数量累计不可超过该道合格产出；状态报完成时该道须 completed。
    """
    gate = await resolve_jump_gate_predecessor(
        tenant_id,
        work_order_id,
        work_order_operation,
        ordered_operations=ordered_operations,
    )
    if gate is None:
        return

    if reporting_type == "status":
        if reported_quantity > 0 and gate.status != "completed":
            raise BusinessLogicError(
                f"工序跳转规则：请先完成前序工序「{gate.operation_name}」后，再将当前工序报为完成"
            )
        return

    current_completed = Decimal(str(work_order_operation.completed_quantity or 0))
    new_total = current_completed + reported_quantity
    n_transfer = await qualified_transfer_quantity_async(tenant_id, work_order_id, gate)
    if reported_quantity > 0 and new_total > n_transfer:
        raise BusinessLogicError(
            f"工序跳转规则：当前工序累计报工数量（{new_total}）不能超过"
            f"前序工序「{gate.operation_name}」的合格产出（{n_transfer}）"
        )
