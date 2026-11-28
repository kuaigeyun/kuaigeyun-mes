"""配置中心审核开关/流程变更：进行中审批拦截（唯一文案）。"""

from __future__ import annotations

from typing import Dict, Iterable, Optional, Set

from tortoise.functions import Count

from core.models.approval_instance import ApprovalInstance
from core.models.audit_document_binding import AuditDocumentBinding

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


async def pending_count_by_process_ids(
    tenant_id: int, process_ids: Iterable[int]
) -> Dict[int, int]:
    ids = sorted({int(x) for x in process_ids if int(x) > 0})
    if not ids:
        return {}
    rows = (
        await ApprovalInstance.filter(
            tenant_id=tenant_id,
            process_id__in=ids,
            status="pending",
            deleted_at__isnull=True,
        )
        .annotate(c=Count("id"))
        .group_by("process_id")
        .values("process_id", "c")
    )
    return {int(r["process_id"]): int(r["c"]) for r in rows}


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