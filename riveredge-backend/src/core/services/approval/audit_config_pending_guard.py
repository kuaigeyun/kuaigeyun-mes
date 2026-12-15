"""配置中心审核开关/流程变更：进行中审批拦截（唯一文案）。"""

from __future__ import annotations

from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from core.models.approval_history import ApprovalHistory
from core.models.approval_instance import ApprovalInstance
from core.models.approval_task import ApprovalTask
from core.models.audit_document_binding import AuditDocumentBinding
from core.utils.timezone_utils import resolve_business_datetime

AUDIT_CONFIG_PENDING_BLOCK_MESSAGE = (
    "存在进行中的审批，请先将相关单据撤回提交或完成进行中的审批后，"
    "再修改审核开关或流程。"
)


def collect_process_ids_for_node(
    node_key: str,
    binding: Optional[AuditDocumentBinding],
    *,
    process_id_by_code: Optional[Dict[str, int]] = None,
) -> Set[int]:
    ids: Set[int] = set()
    if binding and binding.process_id:
        ids.add(int(binding.process_id))
    if process_id_by_code:
        pid = process_id_by_code.get(node_key)
        if pid:
            ids.add(int(pid))
    return ids


def _entity_ref(data: Any) -> Optional[Tuple[str, int]]:
    if not isinstance(data, dict):
        return None
    entity_type = str(data.get("entity_type") or "").strip()
    try:
        entity_id = int(data.get("entity_id"))
    except (TypeError, ValueError):
        return None
    if not entity_type or entity_id <= 0:
        return None
    return entity_type, entity_id


def stale_deleted_other_expense_ids(
    rows: Iterable[Dict[str, Any]],
    alive_expense_ids: Set[int],
) -> List[int]:
    """来源其他费用支出已删除的 pending 实例，不能再拦住改流程。"""
    stale: List[int] = []
    for row in rows:
        ref = _entity_ref(row.get("data"))
        if ref is None or ref[0] != "other_expense":
            continue
        if ref[1] not in alive_expense_ids:
            stale.append(int(row["id"]))
    return stale


async def _alive_other_expenses(
    tenant_id: int, expense_ids: Iterable[int]
) -> Dict[int, Tuple[str, str]]:
    ids = sorted({int(x) for x in expense_ids if int(x) > 0})
    if not ids:
        return {}
    from apps.kuaizhizao.models.other_voucher import OtherExpense

    found = await OtherExpense.filter(
        tenant_id=tenant_id,
        id__in=ids,
        deleted_at__isnull=True,
    ).values("id", "expense_code", "review_status")
    return {
        int(row["id"]): (
            str(row.get("expense_code") or ""),
            str(row.get("review_status") or ""),
        )
        for row in found
    }


async def _close_stuck_pending_instances(
    tenant_id: int,
    rows: List[Dict[str, Any]],
    stale_ids: Set[int],
    *,
    comment: str,
) -> None:
    if not stale_ids:
        return
    now = resolve_business_datetime()
    await ApprovalTask.filter(
        tenant_id=tenant_id,
        approval_instance_id__in=list(stale_ids),
        status="pending",
    ).update(status="cancelled")
    await ApprovalInstance.filter(
        tenant_id=tenant_id,
        id__in=list(stale_ids),
        status="pending",
    ).update(
        status="cancelled",
        completed_at=now,
        current_node=None,
        current_approver_id=None,
    )
    for row in rows:
        instance_id = int(row["id"])
        if instance_id not in stale_ids:
            continue
        action_by = int(row.get("submitter_id") or 0)
        if action_by <= 0:
            continue
        await ApprovalHistory.create(
            tenant_id=tenant_id,
            approval_instance_id=instance_id,
            action="cancel",
            action_by=action_by,
            action_at=now,
            comment=comment,
            from_node=row.get("current_node"),
            to_node=None,
        )


async def _taskless_pending_ids(
    tenant_id: int, rows: List[Dict[str, Any]], exclude: Set[int]
) -> Set[int]:
    """没有审批任务的 pending 实例不是进行中的审核，不能拦住改流程。"""
    ids = [int(row["id"]) for row in rows if int(row["id"]) not in exclude]
    if not ids:
        return set()
    tasked = await ApprovalTask.filter(
        tenant_id=tenant_id,
        approval_instance_id__in=ids,
    ).values_list("approval_instance_id", flat=True)
    has_task = {int(item) for item in tasked}
    return {instance_id for instance_id in ids if instance_id not in has_task}


async def blocking_pending_documents_by_process(
    tenant_id: int, process_ids: Iterable[int]
) -> Dict[int, List[Dict[str, Any]]]:
    """仍会拦住改流程的单据。已删除的其他费用支出不计入，并关闭其残留实例。"""
    ids = sorted({int(x) for x in process_ids if int(x) > 0})
    if not ids:
        return {}
    rows = await ApprovalInstance.filter(
        tenant_id=tenant_id,
        process_id__in=ids,
        status="pending",
        deleted_at__isnull=True,
    ).values("id", "process_id", "title", "data", "submitter_id", "current_node")
    expense_ids = []
    for row in rows:
        ref = _entity_ref(row.get("data"))
        if ref is not None and ref[0] == "other_expense":
            expense_ids.append(ref[1])
    alive = await _alive_other_expenses(tenant_id, expense_ids)
    stale_ids = set(stale_deleted_other_expense_ids(rows, set(alive)))
    await _close_stuck_pending_instances(
        tenant_id,
        rows,
        stale_ids,
        comment="来源单据已删除，关闭残留审批",
    )
    taskless_ids = await _taskless_pending_ids(tenant_id, rows, stale_ids)
    await _close_stuck_pending_instances(
        tenant_id,
        rows,
        taskless_ids,
        comment="审批未生成待办，关闭残留实例以便修改流程",
    )
    stale_ids = stale_ids | taskless_ids

    grouped: Dict[int, List[Dict[str, Any]]] = {}
    for row in rows:
        instance_id = int(row["id"])
        if instance_id in stale_ids:
            continue
        process_id = int(row["process_id"])
        title = str(row.get("title") or "")
        code = ""
        document_status = "审批中"
        ref = _entity_ref(row.get("data"))
        if ref is not None and ref[0] == "other_expense":
            code, document_status = alive.get(ref[1], ("", document_status))
        if not code and ":" in title:
            code = title.split(":", 1)[1].strip()
        grouped.setdefault(process_id, []).append(
            {
                "instance_id": instance_id,
                "title": title,
                "document_code": code or title,
                "document_status": document_status or "审批中",
            }
        )
    return grouped


async def pending_count_by_process_ids(
    tenant_id: int, process_ids: Iterable[int]
) -> Dict[int, int]:
    grouped = await blocking_pending_documents_by_process(tenant_id, process_ids)
    return {process_id: len(docs) for process_id, docs in grouped.items()}


async def count_pending_for_node(
    tenant_id: int,
    node_key: str,
    binding: Optional[AuditDocumentBinding],
    *,
    process_id_by_code: Optional[Dict[str, int]] = None,
    pending_by_process: Optional[Dict[int, int]] = None,
) -> int:
    pids = collect_process_ids_for_node(
        node_key, binding, process_id_by_code=process_id_by_code
    )
    if not pids:
        return 0
    if pending_by_process is None:
        pending_by_process = await pending_count_by_process_ids(tenant_id, pids)
    return sum(int(pending_by_process.get(pid, 0)) for pid in pids)


async def count_pending_for_process_id(tenant_id: int, process_id: int) -> int:
    if process_id <= 0:
        return 0
    counts = await pending_count_by_process_ids(tenant_id, [process_id])
    return int(counts.get(int(process_id), 0))