"""
质量改进服务：8D / OQC / SPC
"""

from __future__ import annotations

import re
from datetime import datetime
from statistics import mean, pstdev
from typing import Any, Dict, List, Optional

from tortoise.queryset import Q

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.models.oqc_inspection import OQCInspection
from apps.kuaizhizao.models.quality_8d_report import Quality8DReport
from apps.kuaizhizao.models.quality_8d_stage_revision import Quality8DStageRevision
from apps.kuaizhizao.models.spc_sample import SPCSample
from apps.kuaizhizao.schemas.quality_improvement import (
    Quality8DHistoryEntry,
    Quality8DStageRevisionEntry,
    Quality8DStageUnlockRequest,
    OQCInspectionConduct,
    OQCInspectionCreate,
    OQCInspectionResponse,
    Quality8DCreate,
    Quality8DLifecycleStage,
    Quality8DListResponse,
    Quality8DResponse,
    Quality8DTransition,
    Quality8DUpdate,
    SPCChartResponse,
    SPCPoint,
    SPCSampleCreate,
    SPCSampleListResponse,
    SPCSampleResponse,
)
from apps.kuaizhizao.services.spc_list_core import apply_spc_sample_list_filters
from apps.kuaizhizao.services.quality_service import _summarize_pull_preview_items
from infra.exceptions.exceptions import BusinessLogicError, NotFoundError
from tortoise.transactions import in_transaction
from datetime import timezone
from core.utils.timezone_utils import resolve_business_datetime, to_api_isoformat

VALID_8D_STATUS_FLOW = [
    "d0_prepare",
    "d1_team",
    "d2_problem",
    "d3_containment",
    "d4_root_cause",
    "d5_corrective_action",
    "d6_implement_result",
    "d7_prevent_recurrence",
    "d8_team_congratulation",
    "closed",
]
_8D_STAGE_LABELS: Dict[str, str] = {
    "d0_prepare": "D0 准备响应",
    "d1_team": "D1 组建团队",
    "d2_problem": "D2 问题描述",
    "d3_containment": "D3 临时遏制",
    "d4_root_cause": "D4 根因分析",
    "d5_corrective_action": "D5 纠正措施",
    "d6_implement_result": "D6 实施验证",
    "d7_prevent_recurrence": "D7 防再发",
    "d8_team_congratulation": "D8 总结",
    "closed": "已关闭",
}
_8D_STAGE_REQUIRED_FIELD: Dict[str, str] = {
    "d0_prepare": "d0_prepare",
    "d1_team": "d1_team",
    "d2_problem": "d2_problem",
    "d3_containment": "d3_containment",
    "d4_root_cause": "d4_root_cause",
    "d5_corrective_action": "d5_corrective_action",
    "d6_implement_result": "d6_implement_result",
    "d7_prevent_recurrence": "d7_prevent_recurrence",
    "d8_team_congratulation": "d8_team_congratulation",
}
_HISTORY_LINE_PATTERN = re.compile(
    r"^\[(?P<ts>[^\]]+)\]\s*"
    r"(?:(?P<from_status>[a-z0-9_]+)\s*->\s*)?"
    r"(?P<status>[a-z0-9_]+)\s*:\s*(?P<remarks>.*)$"
)

def _build_quick_code(prefix: str) -> str:
    """仅用于无编码规则上下文的临时单号（如 8D）；OQC 须走 OQC_INSPECTION_CODE。"""
    now = resolve_business_datetime()
    return f"{prefix}{now.strftime('%Y%m%d%H%M%S%f')[-12:]}"


class Quality8DService(AppBaseService[Quality8DReport]):
    def __init__(self) -> None:
        super().__init__(Quality8DReport)

    @staticmethod
    def _normalize_text(value: Optional[str]) -> str:
        return (value or "").strip()

    @staticmethod
    def _normalize_stage_html(value: Optional[str]) -> Optional[str]:
        import re

        text = (value or "").strip()
        if not text or text == "<p><br></p>":
            return None
        empty_block = re.compile(r"<p(?:\s[^>]*)?>(?:\s|&nbsp;|<br\s*/?>)*</p>", re.I)
        empty_li = re.compile(r"<li(?:\s[^>]*)?>(?:\s|&nbsp;|<br\s*/?>)*</li>", re.I)
        prev = None
        while prev != text:
            prev = text
            text = empty_block.sub("", text)
            text = empty_li.sub("", text)
        text = text.strip()
        return text or None

    @staticmethod
    def _split_remarks(remarks_text: Optional[str]) -> tuple[str, List[str]]:
        user_lines: List[str] = []
        history_lines: List[str] = []
        for line in (remarks_text or "").splitlines():
            raw = line.strip()
            if not raw:
                continue
            if _HISTORY_LINE_PATTERN.match(raw):
                history_lines.append(raw)
            else:
                user_lines.append(raw)
        return "\n".join(user_lines).strip(), history_lines

    @staticmethod
    def _join_remarks(user_remarks: str, history_lines: List[str]) -> Optional[str]:
        parts: List[str] = []
        if user_remarks.strip():
            parts.append(user_remarks.strip())
        parts.extend(history_lines)
        return "\n".join(parts) if parts else None

    def _infer_previous_status(self, to_status: str) -> Optional[str]:
        try:
            idx = VALID_8D_STATUS_FLOW.index(to_status)
        except ValueError:
            return None
        return VALID_8D_STATUS_FLOW[idx - 1] if idx > 0 else None

    def _current_stage_index(self, status: str) -> int:
        try:
            return VALID_8D_STATUS_FLOW.index(status)
        except ValueError as exc:
            raise BusinessLogicError(f"非法 8D 阶段: {status}") from exc

    def _next_status(self, status: str) -> Optional[str]:
        idx = self._current_stage_index(status)
        return VALID_8D_STATUS_FLOW[idx + 1] if idx < len(VALID_8D_STATUS_FLOW) - 1 else None

    def _build_lifecycle_stages(self, status: str) -> List[Quality8DLifecycleStage]:
        current_idx = self._current_stage_index(status)
        stages: List[Quality8DLifecycleStage] = []
        for idx, key in enumerate(VALID_8D_STATUS_FLOW):
            if idx < current_idx:
                stage_status = "done"
            elif idx == current_idx:
                stage_status = "active"
            else:
                stage_status = "pending"
            stages.append(
                Quality8DLifecycleStage(
                    key=key,
                    label=_8D_STAGE_LABELS.get(key, key),
                    status=stage_status,
                )
            )
        return stages

    def _stage_field_keys(self) -> List[str]:
        return list(_8D_STAGE_REQUIRED_FIELD.values())

    def _is_stage_unlocked(self, row: Quality8DReport, stage_key: str) -> bool:
        unlocks = row.stage_unlocks if isinstance(row.stage_unlocks, dict) else {}
        return stage_key in unlocks

    def _can_edit_stage(self, row: Quality8DReport, stage_key: str) -> bool:
        if stage_key not in _8D_STAGE_REQUIRED_FIELD:
            return False
        if row.status == "closed":
            return self._is_stage_unlocked(row, stage_key)
        current_idx = self._current_stage_index(row.status)
        stage_idx = self._current_stage_index(stage_key)
        if stage_idx < 0:
            return False
        if stage_idx == current_idx:
            return True
        if stage_idx < current_idx:
            return self._is_stage_unlocked(row, stage_key)
        return False

    def _is_completed_stage(self, row: Quality8DReport, stage_key: str) -> bool:
        if stage_key not in _8D_STAGE_REQUIRED_FIELD:
            return False
        if row.status == "closed":
            return True
        try:
            stage_idx = self._current_stage_index(stage_key)
            current_idx = self._current_stage_index(row.status)
        except BusinessLogicError:
            return False
        return stage_idx < current_idx

    async def _next_revision_no(self, tenant_id: int, report_id: int, stage_key: str) -> int:
        latest = (
            await Quality8DStageRevision.filter(
                tenant_id=tenant_id,
                report_id=report_id,
                stage_key=stage_key,
            )
            .order_by("-revision_no")
            .first()
        )
        return (latest.revision_no if latest else 0) + 1

    async def _record_stage_revision(
        self,
        *,
        tenant_id: int,
        report_id: int,
        stage_key: str,
        action: str,
        content: Optional[str],
        change_reason: Optional[str],
        user_id: int,
        user_name: str,
    ) -> Quality8DStageRevision:
        revision_no = await self._next_revision_no(tenant_id, report_id, stage_key)
        return await Quality8DStageRevision.create(
            tenant_id=tenant_id,
            report_id=report_id,
            stage_key=stage_key,
            revision_no=revision_no,
            action=action,
            content=content,
            change_reason=change_reason,
            changed_by=user_id,
            changed_by_name=user_name,
            changed_at=resolve_business_datetime(),
            created_by=user_id,
            created_by_name=user_name,
            updated_by=user_id,
            updated_by_name=user_name,
        )

    @staticmethod
    def _strip_stage_plain_text(value: Optional[str]) -> str:
        if not value:
            return ""
        text = re.sub(r"<style[\s\S]*?</style>", " ", value, flags=re.I)
        text = re.sub(r"<script[\s\S]*?</script>", " ", text, flags=re.I)
        text = re.sub(r"<[^>]+>", " ", text)
        text = text.replace("&nbsp;", " ")
        return " ".join(text.split()).strip()

    def _prepare_stage_field_changes(
        self, row: Quality8DReport, data: Dict[str, Any]
    ) -> List[tuple[str, str, Optional[str]]]:
        """对比规范化后的正文，仅保留真正有变更的阶段字段。"""
        changes: List[tuple[str, str, Optional[str]]] = []
        for stage_key in self._stage_field_keys():
            if stage_key not in data:
                continue
            normalized_new = self._normalize_stage_html(data.get(stage_key))
            new_value = self._normalize_text(normalized_new)
            old_raw = getattr(row, stage_key, None)
            old_value = self._normalize_text(self._normalize_stage_html(old_raw))
            if new_value == old_value:
                data.pop(stage_key)
                continue
            if self._strip_stage_plain_text(old_raw) == self._strip_stage_plain_text(normalized_new):
                data.pop(stage_key)
                continue
            data[stage_key] = normalized_new
            changes.append((stage_key, old_value, normalized_new))
        return changes

    def _validate_stage_field_updates(self, row: Quality8DReport, changed_stage_keys: List[str]) -> None:
        if not changed_stage_keys:
            return
        for stage_key in changed_stage_keys:
            if not self._can_edit_stage(row, stage_key):
                label = _8D_STAGE_LABELS.get(stage_key, stage_key)
                if self._is_completed_stage(row, stage_key):
                    raise BusinessLogicError(f"阶段 {label} 已完成，请先申请修改后再编辑")
                raise BusinessLogicError(f"阶段 {label} 尚未开放编辑")

    def _validate_closed_report_update(
        self,
        row: Quality8DReport,
        data: Dict[str, Any],
        changed_stage_keys: List[str],
    ) -> None:
        if row.status != "closed":
            return
        allowed = set(self._stage_field_keys()) | {"remarks", "attachments", "verification_result"}
        blocked = set(data.keys()) - allowed
        if blocked:
            raise BusinessLogicError("已关闭的 8D 报告仅可修改已申请解锁的阶段内容")
        self._validate_stage_field_updates(row, changed_stage_keys)

    def _build_response(self, row: Quality8DReport) -> Quality8DResponse:
        base = Quality8DResponse.model_validate(row)
        next_status = self._next_status(row.status)
        suggestions: List[str] = []
        if next_status:
            suggestions.append(f"推进到 {_8D_STAGE_LABELS.get(next_status, next_status)}")
        if row.status != "closed":
            suggestions.append("更新当前阶段内容并保存")
        if row.status == "d8_team_congratulation":
            suggestions.append("填写验证结果后关闭")
        resp = base.model_copy(
            update={
                "lifecycle_stages": self._build_lifecycle_stages(row.status),
                "next_status": next_status,
                "next_step_suggestions": suggestions,
            }
        )
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_eight_d_report_capabilities_on_response,
        )
        return enrich_eight_d_report_capabilities_on_response(row, resp)

    async def _build_response_enriched(self, tenant_id: int, row: Quality8DReport) -> Quality8DResponse:
        from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

        gate = await EightDCollaborationService.transition_gate(tenant_id, row)
        setattr(row, "_eight_d_gate", gate)
        resp = self._build_response(row)
        assignments = await EightDCollaborationService.list_assignments(tenant_id, row.id)
        open_count = await EightDCollaborationService.count_open_actions(tenant_id, row.id)
        return resp.model_copy(
            update={
                "stage_assignments": assignments,
                "open_action_items_count": open_count,
            }
        )

    def _validate_stage_completion_before_transition(
        self,
        row: Quality8DReport,
        to_status: str,
        verification_result: Optional[str],
    ) -> None:
        if row.status == "closed":
            raise BusinessLogicError("已关闭的 8D 报告不可再流转")
        expected_next = self._next_status(row.status)
        if expected_next != to_status:
            raise BusinessLogicError(
                f"仅允许按顺序推进到下一阶段：当前 {_8D_STAGE_LABELS.get(row.status, row.status)}，"
                f"下一步应为 {_8D_STAGE_LABELS.get(expected_next or '', expected_next or '-')}"
            )
        required_field = _8D_STAGE_REQUIRED_FIELD.get(row.status)
        if required_field and not self._normalize_text(getattr(row, required_field, None)):
            raise BusinessLogicError(
                f"推进前需先完善当前阶段内容：{_8D_STAGE_LABELS.get(row.status, row.status)}"
            )
        if to_status == "closed":
            resolved_verification = self._normalize_text(verification_result) or self._normalize_text(
                row.verification_result
            )
            if not resolved_verification:
                raise BusinessLogicError("关闭前必须填写验证结果")

    async def _validate_stage_completion_before_transition_async(
        self,
        tenant_id: int,
        row: Quality8DReport,
        to_status: str,
        verification_result: Optional[str],
    ) -> None:
        self._validate_stage_completion_before_transition(row, to_status, verification_result)
        from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

        if EightDCollaborationService._is_collaborative(row):
            gate = await EightDCollaborationService.transition_gate(tenant_id, row)
            if not gate.current_stage_approved:
                from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

                code = gate.reason or "eight_d_report.transition.stage_not_approved"
                raise BusinessLogicError(CAPABILITY_REASON_MESSAGES.get(code, "当前阶段尚未确认"))
            if not gate.action_items_verified:
                from apps.kuaizhizao.services.document_action_policy.types import CAPABILITY_REASON_MESSAGES

                code = gate.reason or "eight_d_report.transition.actions_not_verified"
                raise BusinessLogicError(CAPABILITY_REASON_MESSAGES.get(code, "行动项尚未全部验证"))

    def _append_transition_history_line(
        self,
        row: Quality8DReport,
        payload: Quality8DTransition,
        old_status: str,
        operator_name: str,
    ) -> None:
        detail = self._normalize_text(payload.remarks)
        if not detail:
            detail = (
                f"{operator_name} 推进至 "
                f"{_8D_STAGE_LABELS.get(payload.to_status, payload.to_status)}"
            )
        ts = to_api_isoformat(resolve_business_datetime())
        line = f"[{ts}] {old_status} -> {payload.to_status}: {detail}"
        user_part, history_lines = self._split_remarks(row.remarks)
        history_lines.append(line)
        row.remarks = self._join_remarks(user_part, history_lines)

    def _parse_history_from_remarks(self, row: Quality8DReport) -> List[Quality8DHistoryEntry]:
        base_tz = row.created_at.tzinfo or timezone.utc

        def _normalize_ts(ts: datetime) -> datetime:
            if ts.tzinfo is None:
                return ts.replace(tzinfo=base_tz)
            return ts.astimezone(base_tz)

        def _sort_key(entry: Quality8DHistoryEntry) -> float:
            ts = entry.timestamp
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=base_tz)
            return ts.astimezone(timezone.utc).timestamp()

        history: List[Quality8DHistoryEntry] = [
            Quality8DHistoryEntry(
                timestamp=_normalize_ts(row.created_at),
                action="created",
                to_status=VALID_8D_STATUS_FLOW[0],
                remarks="8D 报告创建",
            )
        ]
        remarks_text = row.remarks or ""
        for line in remarks_text.splitlines():
            raw = line.strip()
            if not raw:
                continue
            matched = _HISTORY_LINE_PATTERN.match(raw)
            if not matched:
                continue
            ts_str = matched.group("ts")
            status = matched.group("status")
            detail = matched.group("remarks")
            from_status = matched.group("from_status") or self._infer_previous_status(status)
            try:
                ts = datetime.strptime(ts_str, "%Y-%m-%d %H:%M:%S")
            except ValueError:
                ts = row.updated_at
            ts = _normalize_ts(ts)
            history.append(
                Quality8DHistoryEntry(
                    timestamp=ts,
                    action="transition",
                    from_status=from_status,
                    to_status=status,
                    remarks=detail or None,
                )
            )
        if row.closed_at:
            history.append(
                Quality8DHistoryEntry(
                    timestamp=_normalize_ts(row.closed_at),
                    action="closed",
                    from_status="d8_team_congratulation",
                    to_status="closed",
                    verification_result=row.verification_result,
                )
            )
        history.sort(key=_sort_key)
        return history

    async def create_report(self, tenant_id: int, user_id: int, payload: Quality8DCreate) -> Quality8DResponse:
        report_code = payload.report_code
        if not report_code:
            report_code = _build_quick_code("8D")

        user_info = await self.get_user_info(user_id)
        create_data = payload.model_dump(exclude={"report_code"})
        if not create_data.get("coordination_mode"):
            create_data["coordination_mode"] = "collaborative"
        if not create_data.get("owner_id"):
            create_data["owner_id"] = user_id
            create_data["owner_name"] = user_info["name"]
        report = await Quality8DReport.create(
            tenant_id=tenant_id,
            report_code=report_code,
            created_by=user_id,
            created_by_name=user_info["name"],
            updated_by=user_id,
            updated_by_name=user_info["name"],
            **create_data,
        )
        from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

        await EightDCollaborationService.bootstrap_on_create(
            tenant_id,
            report,
            champion_user_id=user_id,
            champion_name=user_info["name"],
        )
        return await self._build_response_enriched(tenant_id, report)

    async def list_reports(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 100,
        status: Optional[str] = None,
        severity: Optional[str] = None,
        owner_id: Optional[int] = None,
        overdue_only: bool = False,
        my_stage_pending: bool = False,
        my_action_pending: bool = False,
        viewer_user_id: Optional[int] = None,
        keyword: Optional[str] = None,
        order_by: Optional[str] = None,
        created_start_date: Optional[str] = None,
        created_end_date: Optional[str] = None,
        due_start_date: Optional[str] = None,
        due_end_date: Optional[str] = None,
    ) -> Quality8DListResponse:
        from apps.kuaizhizao.services.quality_service import (
            EIGHT_D_REPORT_SORTABLE_FIELDS,
            _apply_quality_inspection_list_filters,
            _parse_optional_api_date,
            _resolve_quality_list_order_by,
        )
        from datetime import time as dt_time

        query = Quality8DReport.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if status:
            query = query.filter(status=status)
        if severity:
            query = query.filter(severity=severity)
        if owner_id:
            query = query.filter(owner_id=owner_id)
        if overdue_only:
            query = query.filter(due_date__lt=resolve_business_datetime()).exclude(status="closed")
        if viewer_user_id and (my_stage_pending or my_action_pending):
            from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

            ids: set[int] = set()
            if my_stage_pending:
                ids |= await EightDCollaborationService.filter_report_ids_my_stage_pending(
                    tenant_id, viewer_user_id
                )
            if my_action_pending:
                ids |= await EightDCollaborationService.filter_report_ids_my_action_pending(
                    tenant_id, viewer_user_id
                )
            if not ids:
                return Quality8DListResponse(items=[], total=0)
            query = query.filter(id__in=list(ids))
        query = _apply_quality_inspection_list_filters(
            query,
            {
                "keyword": keyword,
                "created_start_date": created_start_date,
                "created_end_date": created_end_date,
            },
            keyword_fields=["report_code", "title", "owner_name"],
        )
        due_start = _parse_optional_api_date(due_start_date)
        due_end = _parse_optional_api_date(due_end_date)
        if due_start is not None:
            query = query.filter(due_date__gte=datetime.combine(due_start, dt_time.min))
        if due_end is not None:
            query = query.filter(due_date__lte=datetime.combine(due_end, dt_time.max))
        total = await query.count()
        order_clause = _resolve_quality_list_order_by(
            order_by,
            EIGHT_D_REPORT_SORTABLE_FIELDS,
            "-created_at",
        )
        rows = await query.order_by(order_clause).offset(skip).limit(limit)
        items: List[Quality8DResponse] = []
        for row in rows:
            items.append(await self._build_response_enriched(tenant_id, row))
        return Quality8DListResponse(items=items, total=total)

    async def get_report(self, tenant_id: int, report_id: int) -> Quality8DResponse:
        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        return await self._build_response_enriched(tenant_id, row)

    def _relock_completed_stages(
        self,
        row: Quality8DReport,
        stage_keys: List[str],
        *,
        user_id: int,
        user_name: str,
    ) -> None:
        if not stage_keys:
            return
        unlocks = dict(row.stage_unlocks) if isinstance(row.stage_unlocks, dict) else {}
        relocked: List[str] = []
        for stage_key in stage_keys:
            if stage_key not in unlocks:
                continue
            unlocks.pop(stage_key)
            relocked.append(stage_key)
        if not relocked:
            return
        row.stage_unlocks = unlocks or None
        row.updated_by = user_id
        row.updated_by_name = user_name

    async def update_report(self, tenant_id: int, report_id: int, user_id: int, payload: Quality8DUpdate) -> Quality8DResponse:
        from apps.kuaizhizao.services.document_action_policy.eight_d_report import (
            assert_eight_d_report_capability,
        )

        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        data = payload.model_dump(exclude_unset=True)
        submitted_completed_unlocked = [
            stage_key
            for stage_key in self._stage_field_keys()
            if stage_key in data
            and self._is_completed_stage(row, stage_key)
            and self._is_stage_unlocked(row, stage_key)
        ]
        stage_changes = self._prepare_stage_field_changes(row, data)
        changed_stage_keys = [item[0] for item in stage_changes]
        if row.status == "closed" and changed_stage_keys:
            pass
        else:
            assert_eight_d_report_capability(row, "update")
        if "status" in data and data.get("status") not in (None, row.status):
            raise BusinessLogicError("请通过“推进阶段”接口更新 8D 阶段")
        self._validate_closed_report_update(row, data, changed_stage_keys)
        if row.status != "closed":
            self._validate_stage_field_updates(row, changed_stage_keys)
        from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

        for stage_key in changed_stage_keys:
            await EightDCollaborationService.assert_can_edit_stage_content(
                tenant_id, row, user_id, stage_key
            )
        user_info = await self.get_user_info(user_id)
        if "remarks" in data:
            user_part = self._normalize_text(data.get("remarks"))
            _, history_lines = self._split_remarks(row.remarks)
            data["remarks"] = self._join_remarks(user_part, history_lines)
        if data:
            data["updated_by"] = user_id
            data["updated_by_name"] = user_info["name"]
            await row.update_from_dict(data).save()
            for stage_key, _old_value, new_value in stage_changes:
                await self._record_stage_revision(
                    tenant_id=tenant_id,
                    report_id=report_id,
                    stage_key=stage_key,
                    action="save",
                    content=new_value or None,
                    change_reason=None,
                    user_id=user_id,
                    user_name=user_info["name"],
                )
        if submitted_completed_unlocked:
            self._relock_completed_stages(
                row,
                submitted_completed_unlocked,
                user_id=user_id,
                user_name=user_info["name"],
            )
            await row.save(update_fields=["stage_unlocks", "updated_by", "updated_by_name", "updated_at"])
            for stage_key in submitted_completed_unlocked:
                await self._record_stage_revision(
                    tenant_id=tenant_id,
                    report_id=report_id,
                    stage_key=stage_key,
                    action="edit_complete",
                    content=getattr(row, stage_key, None),
                    change_reason=None,
                    user_id=user_id,
                    user_name=user_info["name"],
                )
        return await self._build_response_enriched(tenant_id, row)

    async def transition(self, tenant_id: int, report_id: int, user_id: int, payload: Quality8DTransition) -> Quality8DResponse:
        from apps.kuaizhizao.services.document_action_policy.eight_d_report import (
            assert_eight_d_report_capability,
        )

        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        if payload.to_status not in VALID_8D_STATUS_FLOW:
            raise BusinessLogicError(f"非法 8D 阶段: {payload.to_status}")
        action = "close" if payload.to_status == "closed" else "transition"
        assert_eight_d_report_capability(row, action)
        await self._validate_stage_completion_before_transition_async(
            tenant_id, row, payload.to_status, payload.verification_result
        )
        old_status = row.status
        user_info = await self.get_user_info(user_id)
        required_field = _8D_STAGE_REQUIRED_FIELD.get(old_status)
        if required_field:
            await self._record_stage_revision(
                tenant_id=tenant_id,
                report_id=report_id,
                stage_key=required_field,
                action="transition_snapshot",
                content=getattr(row, required_field, None),
                change_reason=f"推进至 {_8D_STAGE_LABELS.get(payload.to_status, payload.to_status)}",
                user_id=user_id,
                user_name=user_info["name"],
            )
        row.status = payload.to_status
        if payload.to_status == "closed":
            row.closed_at = resolve_business_datetime()
            row.verification_result = self._normalize_text(payload.verification_result) or row.verification_result
        self._append_transition_history_line(row, payload, old_status, user_info["name"])
        row.updated_by = user_id
        row.updated_by_name = user_info["name"]
        await row.save()
        from apps.kuaizhizao.services.eight_d_collaboration_service import EightDCollaborationService

        await EightDCollaborationService.on_report_transition(tenant_id, row, payload.to_status)
        if payload.to_status == "closed":
            await self._close_linked_quality_exception_on_8d_close(
                tenant_id=tenant_id,
                report=row,
                handled_by=user_id,
            )
        resp = await self._build_response_enriched(tenant_id, row)
        return resp.model_copy(
            update={
                "next_step_suggestions": [
                    f"阶段已从 {_8D_STAGE_LABELS.get(old_status, old_status)} 推进到 "
                    f"{_8D_STAGE_LABELS.get(row.status, row.status)}"
                ]
                + resp.next_step_suggestions
            }
        )

    async def _close_linked_quality_exception_on_8d_close(
        self,
        *,
        tenant_id: int,
        report: Quality8DReport,
        handled_by: int,
    ) -> None:
        """8D 关闭时同步关闭关联质量异常（优先主键，其次不合格品台账同检验单）。"""
        from apps.kuaizhizao.services.exception_service import ExceptionService

        svc = ExceptionService()
        remarks = f"[8D 关闭] {report.report_code}"
        verification = self._normalize_text(report.verification_result) or "8D 报告已关闭"
        if report.quality_exception_id:
            await svc.close_open_quality_exception_by_id(
                tenant_id,
                int(report.quality_exception_id),
                handled_by,
                remarks=remarks,
                verification_result=verification,
            )
            return
        if not report.defect_record_id:
            return
        from apps.kuaizhizao.models.defect_record import DefectRecord
        from apps.kuaizhizao.services.defect_record_service import DefectRecordService

        defect = await DefectRecord.get_or_none(
            id=int(report.defect_record_id),
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if not defect:
            return
        link = DefectRecordService._resolve_linked_inspection(defect)
        if not link:
            return
        source_type, source_id = link
        await svc.close_open_quality_exceptions_for_inspection(
            tenant_id,
            inspection_source_type=source_type,
            inspection_record_id=source_id,
            handled_by=handled_by,
            remarks=remarks,
            verification_result=verification,
        )

    async def delete_report(self, tenant_id: int, report_id: int, user_id: int) -> None:
        from apps.kuaizhizao.services.document_action_policy.eight_d_report import (
            assert_eight_d_report_capability,
        )

        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        assert_eight_d_report_capability(row, "delete")
        row.deleted_at = resolve_business_datetime()
        await row.save(update_fields=["deleted_at"])

    async def get_history(self, tenant_id: int, report_id: int) -> List[Quality8DHistoryEntry]:
        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        return self._parse_history_from_remarks(row)

    async def request_stage_unlock(
        self,
        tenant_id: int,
        report_id: int,
        user_id: int,
        payload: Quality8DStageUnlockRequest,
    ) -> Quality8DResponse:
        from apps.kuaizhizao.services.document_action_policy.eight_d_report import (
            assert_eight_d_report_capability,
        )

        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        if row.status != "closed":
            assert_eight_d_report_capability(row, "update")
        stage_key = self._normalize_text(payload.stage_key)
        reason = self._normalize_text(payload.reason)
        if stage_key not in _8D_STAGE_REQUIRED_FIELD:
            raise BusinessLogicError(f"非法 8D 阶段: {stage_key}")
        if not reason:
            raise BusinessLogicError("请填写修改原因")
        if not self._is_completed_stage(row, stage_key):
            label = _8D_STAGE_LABELS.get(stage_key, stage_key)
            raise BusinessLogicError(f"阶段 {label} 尚未完成，无需申请修改")
        if self._can_edit_stage(row, stage_key):
            label = _8D_STAGE_LABELS.get(stage_key, stage_key)
            raise BusinessLogicError(f"阶段 {label} 已处于可编辑状态")
        user_info = await self.get_user_info(user_id)
        now = resolve_business_datetime()
        unlocks = dict(row.stage_unlocks) if isinstance(row.stage_unlocks, dict) else {}
        unlocks[stage_key] = {
            "unlocked_at": to_api_isoformat(now),
            "unlocked_by": user_id,
            "unlocked_by_name": user_info["name"],
            "reason": reason,
        }
        row.stage_unlocks = unlocks
        row.updated_by = user_id
        row.updated_by_name = user_info["name"]
        await row.save()
        await self._record_stage_revision(
            tenant_id=tenant_id,
            report_id=report_id,
            stage_key=stage_key,
            action="unlock_request",
            content=getattr(row, stage_key, None),
            change_reason=reason,
            user_id=user_id,
            user_name=user_info["name"],
        )
        return await self._build_response_enriched(tenant_id, row)

    async def get_stage_revisions(
        self,
        tenant_id: int,
        report_id: int,
        stage_key: Optional[str] = None,
    ) -> List[Quality8DStageRevisionEntry]:
        row = await Quality8DReport.get_or_none(id=report_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("8D 报告不存在")
        query = Quality8DStageRevision.filter(tenant_id=tenant_id, report_id=report_id)
        if stage_key:
            query = query.filter(stage_key=stage_key)
        rows = await query.order_by("-changed_at", "-revision_no")
        return [Quality8DStageRevisionEntry.model_validate(item) for item in rows]


class OQCInspectionService(AppBaseService[OQCInspection]):
    def __init__(self) -> None:
        super().__init__(OQCInspection)

    async def _allocate_oqc_inspection_code(self, tenant_id: int) -> str:
        """按单据编号模板 OQC_INSPECTION_CODE 生成出货检验单号。"""
        from core.utils.timezone_utils import today_site_str

        today = today_site_str()
        return await self.generate_code(tenant_id, "OQC_INSPECTION_CODE", prefix=f"OQC{today}")

    @staticmethod
    def _collect_related_sales_delivery_ids(notice: Any) -> List[int]:
        delivery_ids: List[int] = []
        primary = getattr(notice, "sales_delivery_id", None)
        if primary is not None:
            delivery_ids.append(int(primary))
        related_raw = getattr(notice, "related_sales_delivery_ids", None) or []
        if isinstance(related_raw, list):
            for entry in related_raw:
                eid = entry.get("id") if isinstance(entry, dict) else None
                if eid is not None:
                    delivery_ids.append(int(eid))
        return sorted({d for d in delivery_ids if d > 0})

    async def _load_existing_oqc_by_material_for_outbound(
        self,
        tenant_id: int,
        material_ids: List[int],
        *,
        shipment_notice_id: Optional[int] = None,
        sales_delivery_id: Optional[int] = None,
        related_notice_ids: Optional[List[int]] = None,
        related_delivery_ids: Optional[List[int]] = None,
    ) -> Dict[int, OQCInspection]:
        """
        同一出货链路（发货通知 / 销售出库）下按物料取最早一张未删除 OQC。
        竞争源：通知仓库时 notice 自动建单 + 销售出库自动建单 / ensure 补建 / 人工双路径加载。
        """
        mids = sorted({int(m) for m in material_ids if m})
        if not mids:
            return {}

        notice_ids: List[int] = []
        for nid in list(related_notice_ids or []):
            if nid is not None:
                notice_ids.append(int(nid))
        if shipment_notice_id is not None:
            notice_ids.append(int(shipment_notice_id))
        notice_ids = sorted({n for n in notice_ids if n > 0})

        delivery_ids: List[int] = []
        for did in list(related_delivery_ids or []):
            if did is not None:
                delivery_ids.append(int(did))
        if sales_delivery_id is not None:
            delivery_ids.append(int(sales_delivery_id))
        delivery_ids = sorted({d for d in delivery_ids if d > 0})

        doc_q = Q()
        has_anchor = False
        if notice_ids:
            doc_q |= Q(shipment_notice_id__in=notice_ids)
            has_anchor = True
        if delivery_ids:
            doc_q |= Q(source_type="sales_delivery", source_id__in=delivery_ids)
            has_anchor = True
        if not has_anchor:
            return {}

        rows = (
            await OQCInspection.filter(
                tenant_id=tenant_id,
                material_id__in=mids,
                deleted_at__isnull=True,
            )
            .filter(doc_q)
            .order_by("id")
            .all()
        )
        by_material: Dict[int, OQCInspection] = {}
        for row in rows:
            mid = getattr(row, "material_id", None)
            if mid is None:
                continue
            mid_int = int(mid)
            if mid_int not in by_material:
                by_material[mid_int] = row
        return by_material

    async def _find_existing_oqc_for_outbound_material(
        self,
        tenant_id: int,
        *,
        material_id: int,
        shipment_notice_id: Optional[int] = None,
        sales_delivery_id: Optional[int] = None,
        related_notice_ids: Optional[List[int]] = None,
        related_delivery_ids: Optional[List[int]] = None,
    ) -> Optional[OQCInspection]:
        by_material = await self._load_existing_oqc_by_material_for_outbound(
            tenant_id,
            [int(material_id)],
            shipment_notice_id=shipment_notice_id,
            sales_delivery_id=sales_delivery_id,
            related_notice_ids=related_notice_ids,
            related_delivery_ids=related_delivery_ids,
        )
        return by_material.get(int(material_id))

    async def _backfill_oqc_outbound_links(
        self,
        existing: OQCInspection,
        *,
        shipment_notice_id: Optional[int] = None,
        shipment_notice_code: Optional[str] = None,
        user_id: Optional[int] = None,
        user_name: Optional[str] = None,
    ) -> OQCInspection:
        """复用已有单时补齐发货通知关联，避免跨源查找再次 miss。不改写 source_*。"""
        updates: Dict[str, Any] = {}
        if shipment_notice_id and not getattr(existing, "shipment_notice_id", None):
            updates["shipment_notice_id"] = int(shipment_notice_id)
            if shipment_notice_code:
                updates["shipment_notice_code"] = shipment_notice_code
        if not updates:
            return existing
        if user_id is not None:
            updates["updated_by"] = user_id
        if user_name:
            updates["updated_by_name"] = user_name
        await OQCInspection.filter(id=int(existing.id)).update(**updates)
        await existing.refresh_from_db()
        return existing

    async def create(self, tenant_id: int, user_id: int, payload: OQCInspectionCreate) -> OQCInspectionResponse:
        from apps.kuaizhizao.services.quality_service import _quality_inspection_initial_review_fields

        inspection_code = payload.inspection_code
        if not inspection_code:
            inspection_code = await self._allocate_oqc_inspection_code(tenant_id)
        create_fields = payload.model_dump(exclude={"inspection_code"})
        create_fields.update(
            await _quality_inspection_initial_review_fields(tenant_id, "oqc_inspection")
        )
        from apps.kuaizhizao.services.quality_service import (
            _ensure_inspection_material_spec_model,
            _ensure_inspection_material_unit,
        )

        await _ensure_inspection_material_unit(tenant_id, create_fields)
        await _ensure_inspection_material_spec_model(tenant_id, create_fields)
        user_info = await self.get_user_info(user_id)
        create_fields["created_by"] = user_id
        create_fields["created_by_name"] = user_info["name"]
        create_fields["updated_by"] = user_id
        create_fields["updated_by_name"] = user_info["name"]
        row = await OQCInspection.create(
            tenant_id=tenant_id,
            inspection_code=inspection_code,
            status="待检验",
            **create_fields,
        )
        return OQCInspectionResponse.model_validate(row)

    async def get_by_id(self, tenant_id: int, inspection_id: int) -> OQCInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_oqc_inspection_capabilities_on_response,
        )

        row = await OQCInspection.get_or_none(
            id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        return enrich_oqc_inspection_capabilities_on_response(
            row,
            OQCInspectionResponse.model_validate(row),
        )

    async def list(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 100,
        status: Optional[str] = None,
        shipment_notice_id: Optional[int] = None,
        sales_delivery_id: Optional[int] = None,
        keyword: Optional[str] = None,
        order_by: Optional[str] = None,
        inspection_start_date: Optional[str] = None,
        inspection_end_date: Optional[str] = None,
        created_start_date: Optional[str] = None,
        created_end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.services.quality_service import (
            OQC_INSPECTION_SORTABLE_FIELDS,
            _apply_quality_inspection_list_filters,
            _resolve_quality_list_order_by,
        )

        query = OQCInspection.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if status:
            query = query.filter(status=status)
        if shipment_notice_id:
            query = query.filter(shipment_notice_id=shipment_notice_id)
        if sales_delivery_id:
            from apps.kuaizhizao.services.inspection_policy_service import (
                _shipment_notice_ids_for_sales_delivery,
            )

            notice_ids = await _shipment_notice_ids_for_sales_delivery(
                tenant_id, int(sales_delivery_id)
            )
            delivery_q = Q(source_type="sales_delivery", source_id=int(sales_delivery_id))
            if notice_ids:
                delivery_q |= Q(shipment_notice_id__in=notice_ids)
            query = query.filter(delivery_q)
        query = _apply_quality_inspection_list_filters(
            query,
            {
                "keyword": keyword,
                "inspection_start_date": inspection_start_date,
                "inspection_end_date": inspection_end_date,
                "created_start_date": created_start_date,
                "created_end_date": created_end_date,
            },
            keyword_fields=[
                "inspection_code",
                "customer_name",
                "material_code",
                "material_name",
                "shipment_notice_code",
                "sales_delivery_code",
            ],
        )
        total = await query.count()
        order_clause = _resolve_quality_list_order_by(
            order_by,
            OQC_INSPECTION_SORTABLE_FIELDS,
            "-created_at",
        )
        rows = await query.order_by(order_clause).offset(skip).limit(limit)
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_oqc_inspection_list_capabilities,
        )
        from core.services.approval.audit_record_enricher import enrich_items_payload

        responses = enrich_oqc_inspection_list_capabilities(
            list(rows),
            [OQCInspectionResponse.model_validate(row) for row in rows],
        )
        payload = {
            "data": responses,
            "items": responses,
            "total": total,
            "success": True,
        }
        return await enrich_items_payload(tenant_id, "oqc_inspection", payload)

    async def conduct(self, tenant_id: int, inspection_id: int, user_id: int, payload: OQCInspectionConduct) -> OQCInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )
        from apps.kuaizhizao.services.inspection_quantity_utils import assert_inspection_quantities_balanced
        from apps.kuaizhizao.services.quality_service import (
            _apply_template_conduct_to_payload,
            _assert_unqualified_qty_when_steps_fail,
            _maybe_create_quality_exception_from_inspection,
            _quality_inspection_conduct_finalize_fields,
            _resolve_conduct_inspector_id,
            _start_quality_inspection_approval_after_conduct,
        )

        row = await OQCInspection.get_or_none(id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        assert_oqc_inspection_capability(row, "conduct")

        user_info = await self.get_user_info(user_id)
        conduct_data = payload.model_dump(exclude_unset=True)
        from infra.services.business_config_service import BusinessConfigService

        quantity_decimal_places = await BusinessConfigService().get_quantity_decimal_places(tenant_id)
        qualified_quantity, unqualified_quantity = assert_inspection_quantities_balanced(
            payload.qualified_quantity,
            payload.unqualified_quantity,
            row.inspection_quantity,
            decimal_places=quantity_decimal_places,
        )
        _assert_unqualified_qty_when_steps_fail(
            row, "other_checks", conduct_data, unqualified_quantity
        )
        inspector_id = await _resolve_conduct_inspector_id(tenant_id, conduct_data, user_id)
        inspector_info = await self.get_user_info(inspector_id) if inspector_id != user_id else user_info
        conduct_extra = _apply_template_conduct_to_payload(row, "other_checks", conduct_data)
        # C-03：inspection_result 为过程态「已检验」，判定走 quality_status（与 IQC 一致）
        row.inspection_result = "已检验"
        row.quality_status = payload.quality_status
        row.qualified_quantity = qualified_quantity
        row.unqualified_quantity = unqualified_quantity
        row.release_decision = payload.release_decision
        row.release_note = payload.release_note
        row.notes = payload.notes
        if conduct_extra.get("other_checks") is not None:
            row.other_checks = conduct_extra["other_checks"]
        if conduct_extra.get("attachments") is not None:
            row.attachments = conduct_extra["attachments"]
        if conduct_extra.get("measurement_data") is not None:
            pass  # OQC 暂无 measurement_data 列，已并入 other_checks
        finalize_fields = await _quality_inspection_conduct_finalize_fields(
            tenant_id,
            "oqc_inspection",
            quality_status=payload.quality_status,
            inspected_by=inspector_id,
            inspector_name=inspector_info["name"],
        )
        row.status = finalize_fields.get("status", "已检验")
        if finalize_fields.get("review_status") is not None:
            row.review_status = finalize_fields["review_status"]
        if finalize_fields.get("reviewer_id") is not None:
            row.reviewer_id = finalize_fields["reviewer_id"]
            row.reviewer_name = finalize_fields["reviewer_name"]
            row.review_time = finalize_fields["review_time"]
        row.inspector_id = inspector_id
        row.inspector_name = inspector_info["name"]
        row.inspection_time = resolve_business_datetime()
        row.updated_by = user_id
        row.updated_by_name = user_info["name"]
        await row.save()

        approval_instance = await _start_quality_inspection_approval_after_conduct(
            tenant_id=tenant_id,
            user_id=user_id,
            stage_code="oqc_inspection",
            inspection=row,
            doc_label="出货检验",
        )

        if row.quality_status == "不合格":
            await _maybe_create_quality_exception_from_inspection(
                tenant_id=tenant_id,
                source_type="oqc_inspection",
                source_id=inspection_id,
                inspected_by=user_id,
                problem_description=payload.notes or f"出货检验不合格：{row.inspection_code}",
            )
        if getattr(approval_instance, "status", None) == "approved":
            return await self.approve(
                tenant_id, inspection_id, user_id, approve=True, is_auto_approve=True
            )
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_oqc_inspection_capabilities_on_response,
        )
        return enrich_oqc_inspection_capabilities_on_response(
            row,
            OQCInspectionResponse.model_validate(row),
        )

    async def approve(
        self,
        tenant_id: int,
        inspection_id: int,
        user_id: int,
        approve: bool,
        *,
        is_auto_approve: bool = False,
    ) -> OQCInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )
        from apps.kuaizhizao.services.quality_service import (
            _assert_quality_inspection_pending_approval,
        )

        row = await OQCInspection.get_or_none(id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True)
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        if is_auto_approve and str(getattr(row, "status", "") or "").strip() == "已审核":
            from apps.kuaizhizao.services.document_action_policy.enricher import (
                enrich_oqc_inspection_capabilities_on_response,
            )
            return enrich_oqc_inspection_capabilities_on_response(
                row,
                OQCInspectionResponse.model_validate(row),
            )
        assert_oqc_inspection_capability(row, "approve" if approve else "reject")
        review_pending = str(getattr(row, "review_status", None) or "").strip() in {
            "PENDING",
            "待审核",
        }
        await _assert_quality_inspection_pending_approval(
            tenant_id=tenant_id,
            stage_code="oqc_inspection",
            inspection_id=inspection_id,
            doc_label="出货检验",
            verb="审核" if approve else "驳回",
            is_auto_approve=is_auto_approve,
            allow_approved_instance_sync=bool(review_pending and approve),
        )
        user_info = await self.get_user_info(user_id)
        row.review_status = "已审核" if approve else "已驳回"
        row.status = "已审核" if approve else "已驳回"
        row.reviewer_id = user_id
        row.reviewer_name = user_info["name"]
        row.review_time = resolve_business_datetime()
        row.updated_by = user_id
        row.updated_by_name = user_info["name"]
        await row.save()
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_oqc_inspection_capabilities_on_response,
        )
        return enrich_oqc_inspection_capabilities_on_response(
            row,
            OQCInspectionResponse.model_validate(row),
        )

    async def delete_inspection(self, tenant_id: int, inspection_id: int, user_id: int) -> None:
        from datetime import datetime
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )

        row = await OQCInspection.get_or_none(
            id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        assert_oqc_inspection_capability(row, "delete")
        row.deleted_at = resolve_business_datetime()
        await row.save(update_fields=["deleted_at"])

    async def patch_attachments(
        self,
        tenant_id: int,
        inspection_id: int,
        attachments: list,
        user_id: int,
    ):
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )

        row = await OQCInspection.get_or_none(
            id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        assert_oqc_inspection_capability(row, "update_attachments")
        user_info = await self.get_user_info(user_id)
        row.attachments = attachments
        row.updated_by = user_id
        row.updated_by_name = user_info["name"]
        await row.save()
        return await self.get_by_id(tenant_id, inspection_id)

    async def apply_inspection_plan(
        self,
        tenant_id: int,
        inspection_id: int,
        inspection_plan_id: int,
        user_id: int,
    ):
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )
        from apps.kuaizhizao.services.quality_service import (
            _apply_explicit_inspection_plan_to_inspection_row,
        )

        row = await OQCInspection.get_or_none(
            id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        assert_oqc_inspection_capability(row, "apply_plan")
        user_info = await self.get_user_info(user_id)
        await _apply_explicit_inspection_plan_to_inspection_row(
            tenant_id,
            row,
            inspection_plan_id,
            "oqc",
            updated_by=user_id,
            updated_by_name=user_info["name"],
        )
        return await self.get_by_id(tenant_id, inspection_id)

    async def revoke_approval(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> OQCInspectionResponse:
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )
        from core.services.approval.audit_transition import (
            resolve_revoke_to_draft_landing_phase,
        )
        from infra.services.business_config_service import BusinessConfigService

        row = await OQCInspection.get_or_none(
            id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        assert_oqc_inspection_capability(row, "revoke_approval")
        audit_required = await BusinessConfigService().check_audit_required(
            tenant_id, "oqc_inspection"
        )
        _ = resolve_revoke_to_draft_landing_phase(manual_audit_enabled=audit_required)
        row.status = "已检验"
        row.review_status = ""
        row.reviewer_id = None
        row.reviewer_name = None
        row.review_time = None
        await row.save()
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_oqc_inspection_capabilities_on_response,
        )
        return enrich_oqc_inspection_capabilities_on_response(
            row,
            OQCInspectionResponse.model_validate(row),
        )

    async def revoke_conduct(
        self, tenant_id: int, inspection_id: int, user_id: int
    ) -> OQCInspectionResponse:
        """撤回出货检验（已检验/已驳回 → 待检验，清空检验结果）。"""
        from apps.kuaizhizao.services.document_action_policy.oqc_inspection import (
            assert_oqc_inspection_capability,
        )
        from apps.kuaizhizao.services.quality_inspection_lifecycle import (
            assert_revoke_conduct_no_downstream,
            build_quality_inspection_revoke_conduct_fields,
        )

        row = await OQCInspection.get_or_none(
            id=inspection_id, tenant_id=tenant_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError("OQC 检验单不存在")
        assert_oqc_inspection_capability(row, "revoke_conduct")
        await assert_revoke_conduct_no_downstream(
            tenant_id,
            entity_type="oqc_inspection",
            source_id=inspection_id,
        )
        user_info = await self.get_user_info(user_id)
        update_fields = build_quality_inspection_revoke_conduct_fields(
            entity_type="oqc_inspection",
            updated_by=user_id,
            updated_by_name=user_info.get("name", ""),
            inspection=row,
        )
        for key, value in update_fields.items():
            setattr(row, key, value)
        await row.save()
        from apps.kuaizhizao.services.document_action_policy.enricher import (
            enrich_oqc_inspection_capabilities_on_response,
        )
        return enrich_oqc_inspection_capabilities_on_response(
            row,
            OQCInspectionResponse.model_validate(row),
        )

    _OQC_SHIPMENT_NOTICE_PULL_ELIGIBLE_STATUSES = frozenset({"待发货", "已通知"})
    _OQC_SALES_DELIVERY_PULL_ELIGIBLE_STATUSES = frozenset({"待出库"})

    async def _ensure_oqc_pull_enabled(self, tenant_id: int) -> None:
        from apps.kuaizhizao.services.inspection_policy_service import get_quality_inspection_stage_toggles

        toggles = await get_quality_inspection_stage_toggles(tenant_id)
        if not toggles.get("oqc_enabled", True):
            raise BusinessLogicError("当前组织已关闭出货检验（OQC）环节，禁止加载出货检验")

    def _derive_oqc_pull_capability(
        self,
        *,
        source_allowed: bool,
        preview_items: List[Dict[str, Any]],
        not_allowed_reason: str,
        no_lines_reason: str,
        already_pulled_reason: str,
    ) -> tuple[bool, Optional[str]]:
        if not source_allowed:
            return False, not_allowed_reason
        if not preview_items:
            return False, no_lines_reason
        pushable = any(float(row.get("max_push_quantity") or 0) > 0 for row in preview_items)
        if not pushable:
            return False, already_pulled_reason
        return True, None

    async def _build_pull_preview_items_for_shipment_notice(
        self,
        tenant_id: int,
        notice: Any,
        items: List[Any],
        *,
        existing_by_material: Optional[Dict[int, Any]] = None,
        policy_cache: Optional[Dict[int, str]] = None,
    ) -> List[Dict[str, Any]]:
        from apps.kuaizhizao.services.inspection_policy_service import resolve_inspection_policy

        if existing_by_material is None:
            mids = [int(i.material_id) for i in items if i.material_id]
            existing_by_material = await self._load_existing_oqc_by_material_for_outbound(
                tenant_id,
                mids,
                shipment_notice_id=int(notice.id),
                related_delivery_ids=self._collect_related_sales_delivery_ids(notice),
            )

        cache: Dict[int, str] = policy_cache if policy_cache is not None else {}
        preview_items: List[Dict[str, Any]] = []
        for item in items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = float(getattr(item, "notice_quantity", 0) or 0)
            if qty <= 0:
                continue
            mid_int = int(mid)
            if mid_int not in cache:
                eff, _, _ = await resolve_inspection_policy(tenant_id, "oqc", material_id=mid_int)
                cache[mid_int] = eff
            if cache[mid_int] == "none":
                continue
            existing = existing_by_material.get(mid_int)
            pushed = float(existing.inspection_quantity or 0) if existing else 0.0
            max_push = qty if not existing else 0.0
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": mid_int,
                    "material_code": str(getattr(item, "material_code", "") or ""),
                    "material_name": str(getattr(item, "material_name", "") or ""),
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )
        return preview_items

    async def _build_pull_preview_items_for_sales_delivery(
        self,
        tenant_id: int,
        delivery: Any,
        items: List[Any],
        *,
        existing_by_material: Optional[Dict[int, Any]] = None,
        policy_cache: Optional[Dict[int, str]] = None,
    ) -> List[Dict[str, Any]]:
        from apps.kuaizhizao.services.inspection_policy_service import (
            _shipment_notice_ids_for_sales_delivery,
            resolve_inspection_policy,
        )

        delivery_id = int(delivery.id)
        if existing_by_material is None:
            mids = [int(i.material_id) for i in items if i.material_id]
            notice_ids = await _shipment_notice_ids_for_sales_delivery(tenant_id, delivery_id)
            if not notice_ids and getattr(delivery, "sales_order_id", None):
                from apps.kuaizhizao.models.shipment_notice import ShipmentNotice

                notice_ids = [
                    int(nid)
                    for nid in await ShipmentNotice.filter(
                        tenant_id=tenant_id,
                        sales_order_id=int(delivery.sales_order_id),
                        deleted_at__isnull=True,
                        status__in=["待发货", "已通知"],
                    ).values_list("id", flat=True)
                ]
            existing_by_material = await self._load_existing_oqc_by_material_for_outbound(
                tenant_id,
                mids,
                sales_delivery_id=delivery_id,
                related_notice_ids=notice_ids,
            )

        cache: Dict[int, str] = policy_cache if policy_cache is not None else {}
        preview_items: List[Dict[str, Any]] = []
        for item in items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            qty = float(getattr(item, "delivery_quantity", 0) or 0)
            if qty <= 0:
                continue
            mid_int = int(mid)
            if mid_int not in cache:
                eff, _, _ = await resolve_inspection_policy(tenant_id, "oqc", material_id=mid_int)
                cache[mid_int] = eff
            if cache[mid_int] == "none":
                continue
            existing = existing_by_material.get(mid_int)
            pushed = float(existing.inspection_quantity or 0) if existing else 0.0
            max_push = qty if not existing else 0.0
            preview_items.append(
                {
                    "item_id": int(item.id),
                    "material_id": mid_int,
                    "material_code": str(getattr(item, "material_code", "") or ""),
                    "material_name": str(getattr(item, "material_name", "") or ""),
                    "quantity": qty,
                    "pushed_quantity": pushed,
                    "max_push_quantity": max_push,
                }
            )
        return preview_items

    async def preview_pull_from_shipment_notice(
        self,
        tenant_id: int,
        notice_id: int,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
        from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem

        await self._ensure_oqc_pull_enabled(tenant_id)
        notice = await ShipmentNotice.get_or_none(
            tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
        )
        if not notice:
            raise NotFoundError(f"发货通知单不存在: {notice_id}")

        items = await ShipmentNoticeItem.filter(tenant_id=tenant_id, notice_id=notice_id).all()
        source_allowed = (
            str(getattr(notice, "status", "") or "").strip() in self._OQC_SHIPMENT_NOTICE_PULL_ELIGIBLE_STATUSES
            and bool(items)
        )
        preview_items = await self._build_pull_preview_items_for_shipment_notice(
            tenant_id, notice, items
        )
        allowed, reason = self._derive_oqc_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
            not_allowed_reason="oqc_inspection.pull_from_shipment_notice.not_allowed",
            no_lines_reason="oqc_inspection.pull_from_shipment_notice.no_lines",
            already_pulled_reason="oqc_inspection.pull_from_shipment_notice.already_pulled",
        )
        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        notice_code = str(notice.notice_code or notice_id)
        return {
            "target_type": "oqc_inspection",
            "source_id": notice_id,
            "source_code": notice_code,
            "summary": (
                f"将从发货通知单 {notice_code} 创建出货检验（{pushable_count}/{len(preview_items)} 条可加载）"
                if preview_items and allowed
                else f"发货通知单 {notice_code} 当前不可加载出货检验"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "请勾选可加载明细后确认；删除出货检验单后，可加载数量自动回退。",
        }

    async def preview_pull_from_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.sales_delivery import SalesDelivery
        from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

        await self._ensure_oqc_pull_enabled(tenant_id)
        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id, id=delivery_id, deleted_at__isnull=True
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")

        items = await SalesDeliveryItem.filter(tenant_id=tenant_id, delivery_id=delivery_id).all()
        source_allowed = (
            str(getattr(delivery, "status", "") or "").strip() in self._OQC_SALES_DELIVERY_PULL_ELIGIBLE_STATUSES
            and bool(items)
        )
        preview_items = await self._build_pull_preview_items_for_sales_delivery(
            tenant_id, delivery, items
        )
        allowed, reason = self._derive_oqc_pull_capability(
            source_allowed=source_allowed,
            preview_items=preview_items,
            not_allowed_reason="oqc_inspection.pull_from_sales_delivery.not_allowed",
            no_lines_reason="oqc_inspection.pull_from_sales_delivery.no_lines",
            already_pulled_reason="oqc_inspection.pull_from_sales_delivery.already_pulled",
        )
        pushable_count = sum(
            1 for row in preview_items if float(row.get("max_push_quantity") or 0) > 0
        )
        delivery_code = str(delivery.delivery_code or delivery_id)
        return {
            "target_type": "oqc_inspection",
            "source_id": delivery_id,
            "source_code": delivery_code,
            "summary": (
                f"将从销售出库单 {delivery_code} 创建出货检验（{pushable_count}/{len(preview_items)} 条可加载）"
                if preview_items and allowed
                else f"销售出库单 {delivery_code} 当前不可加载出货检验"
            ),
            "items": preview_items,
            "has_blocking_issues": not allowed,
            "blocking_reason": reason,
            "tip": "请勾选可加载明细后确认；删除出货检验单后，可加载数量自动回退。",
        }

    async def list_shipment_notice_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        notice_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
        from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem

        try:
            await self._ensure_oqc_pull_enabled(tenant_id)
        except BusinessLogicError:
            return {"data": [], "total": 0, "success": True}

        query = ShipmentNotice.filter(
            tenant_id=tenant_id,
            status__in=list(self._OQC_SHIPMENT_NOTICE_PULL_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        )
        kw = str(keyword or "").strip()
        nc = str(notice_code or "").strip()
        if nc:
            query = query.filter(notice_code__icontains=nc)
        elif kw:
            query = query.filter(
                Q(notice_code__icontains=kw) | Q(customer_name__icontains=kw)
            )
        total = await query.count()
        notices = await query.offset(skip).limit(limit).order_by("-created_at")
        notice_ids = [int(n.id) for n in notices]
        if not notice_ids:
            return {"data": [], "total": total, "success": True}

        all_items = await ShipmentNoticeItem.filter(
            tenant_id=tenant_id,
            notice_id__in=notice_ids,
        ).all()
        items_by_notice: Dict[int, List[Any]] = {}
        for item in all_items:
            items_by_notice.setdefault(int(item.notice_id), []).append(item)

        inspections = await OQCInspection.filter(
            tenant_id=tenant_id,
            shipment_notice_id__in=notice_ids,
            deleted_at__isnull=True,
        ).all()

        policy_cache: Dict[int, str] = {}
        rows: List[Dict[str, Any]] = []
        for notice in notices:
            nid = int(notice.id)
            notice_items = items_by_notice.get(nid, [])
            existing_by_material: Dict[int, Any] = {}
            for insp in inspections:
                if insp.shipment_notice_id == nid and insp.material_id:
                    existing_by_material[int(insp.material_id)] = insp
            preview_items = await self._build_pull_preview_items_for_shipment_notice(
                tenant_id,
                notice,
                notice_items,
                existing_by_material=existing_by_material,
                policy_cache=policy_cache,
            )
            allowed, reason = self._derive_oqc_pull_capability(
                source_allowed=bool(notice_items),
                preview_items=preview_items,
                not_allowed_reason="oqc_inspection.pull_from_shipment_notice.not_allowed",
                no_lines_reason="oqc_inspection.pull_from_shipment_notice.no_lines",
                already_pulled_reason="oqc_inspection.pull_from_shipment_notice.already_pulled",
            )
            pull_summary = _summarize_pull_preview_items(preview_items)
            label = f"{notice.notice_code or nid}"
            if getattr(notice, "customer_name", None):
                label = f"{label} - {notice.customer_name}"
            rows.append(
                {
                    "id": nid,
                    "code": label,
                    "notice_code": notice.notice_code,
                    "customer_name": notice.customer_name,
                    "status": getattr(notice, "status", None),
                    "updated_at": getattr(notice, "updated_at", None),
                    **pull_summary,
                    "capabilities": {
                        "pull_oqc_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def list_sales_delivery_pull_candidates(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None,
        delivery_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        from apps.kuaizhizao.models.sales_delivery import SalesDelivery
        from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem

        try:
            await self._ensure_oqc_pull_enabled(tenant_id)
        except BusinessLogicError:
            return {"data": [], "total": 0, "success": True}

        query = SalesDelivery.filter(
            tenant_id=tenant_id,
            status__in=list(self._OQC_SALES_DELIVERY_PULL_ELIGIBLE_STATUSES),
            deleted_at__isnull=True,
        )
        kw = str(keyword or "").strip()
        dc = str(delivery_code or "").strip()
        if dc:
            query = query.filter(delivery_code__icontains=dc)
        elif kw:
            query = query.filter(
                Q(delivery_code__icontains=kw) | Q(customer_name__icontains=kw)
            )
        total = await query.count()
        deliveries = await query.offset(skip).limit(limit).order_by("-created_at")
        delivery_ids = [int(d.id) for d in deliveries]
        if not delivery_ids:
            return {"data": [], "total": total, "success": True}

        all_items = await SalesDeliveryItem.filter(
            tenant_id=tenant_id,
            delivery_id__in=delivery_ids,
        ).all()
        items_by_delivery: Dict[int, List[Any]] = {}
        for item in all_items:
            items_by_delivery.setdefault(int(item.delivery_id), []).append(item)

        inspections = await OQCInspection.filter(
            tenant_id=tenant_id,
            source_type="sales_delivery",
            source_id__in=delivery_ids,
            deleted_at__isnull=True,
        ).all()

        policy_cache: Dict[int, str] = {}
        rows: List[Dict[str, Any]] = []
        for delivery in deliveries:
            did = int(delivery.id)
            delivery_items = items_by_delivery.get(did, [])
            existing_by_material: Dict[int, Any] = {}
            for insp in inspections:
                if insp.source_id == did and insp.material_id:
                    existing_by_material[int(insp.material_id)] = insp
            preview_items = await self._build_pull_preview_items_for_sales_delivery(
                tenant_id,
                delivery,
                delivery_items,
                existing_by_material=existing_by_material,
                policy_cache=policy_cache,
            )
            allowed, reason = self._derive_oqc_pull_capability(
                source_allowed=bool(delivery_items),
                preview_items=preview_items,
                not_allowed_reason="oqc_inspection.pull_from_sales_delivery.not_allowed",
                no_lines_reason="oqc_inspection.pull_from_sales_delivery.no_lines",
                already_pulled_reason="oqc_inspection.pull_from_sales_delivery.already_pulled",
            )
            pull_summary = _summarize_pull_preview_items(preview_items)
            label = f"{delivery.delivery_code or did}"
            if getattr(delivery, "customer_name", None):
                label = f"{label} - {delivery.customer_name}"
            rows.append(
                {
                    "id": did,
                    "code": label,
                    "delivery_code": delivery.delivery_code,
                    "customer_name": delivery.customer_name,
                    "status": getattr(delivery, "status", None),
                    "updated_at": getattr(delivery, "updated_at", None),
                    **pull_summary,
                    "capabilities": {
                        "pull_oqc_inspection": {
                            "allowed": allowed,
                            "reason": reason,
                        }
                    },
                }
            )
        return {"data": rows, "total": total, "success": True}

    async def create_from_shipment_notice(
        self,
        tenant_id: int,
        notice_id: int,
        user_id: int,
        line_ids: Optional[List[int]] = None,
    ) -> List[OQCInspectionResponse]:
        """从发货通知单创建 OQC 出货检验单（按明细行，跳过无需 OQC 的物料）。"""
        from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
        from apps.kuaizhizao.models.shipment_notice_item import ShipmentNoticeItem
        from apps.kuaizhizao.services.inspection_policy_service import resolve_inspection_policy
        from apps.kuaizhizao.services.quality_service import (
            _ensure_inspection_material_spec_model,
            _resolve_inspection_template_fields,
            _quality_inspection_initial_review_fields,
            _resolve_material_base_unit,
        )

        notice = await ShipmentNotice.get_or_none(
            tenant_id=tenant_id, id=notice_id, deleted_at__isnull=True
        )
        if not notice:
            raise NotFoundError(f"发货通知单不存在: {notice_id}")

        item_query = ShipmentNoticeItem.filter(tenant_id=tenant_id, notice_id=notice_id)
        if line_ids:
            item_query = item_query.filter(id__in=line_ids)
        items = await item_query.all()
        if not items:
            raise BusinessLogicError("发货通知单没有可创建 OQC 的明细")

        created: List[OQCInspectionResponse] = []
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "oqc_inspection"
        )
        user_info = await self.get_user_info(user_id)
        related_delivery_ids = self._collect_related_sales_delivery_ids(notice)
        mids_for_existing = [int(it.material_id) for it in items if it.material_id]
        existing_by_material = await self._load_existing_oqc_by_material_for_outbound(
            tenant_id,
            mids_for_existing,
            shipment_notice_id=int(notice.id),
            related_delivery_ids=related_delivery_ids,
        )

        async with in_transaction():
            for item in items:
                if not item.material_id:
                    continue
                mid_int = int(item.material_id)
                existing = existing_by_material.get(mid_int)
                if not existing:
                    existing = await self._find_existing_oqc_for_outbound_material(
                        tenant_id,
                        material_id=mid_int,
                        shipment_notice_id=int(notice.id),
                        related_delivery_ids=related_delivery_ids,
                    )
                if existing:
                    await self._backfill_oqc_outbound_links(
                        existing,
                        shipment_notice_id=int(notice.id),
                        shipment_notice_code=notice.notice_code,
                        user_id=user_id,
                        user_name=user_info["name"],
                    )
                    existing_by_material[mid_int] = existing
                    continue

                eff, _, _ = await resolve_inspection_policy(
                    tenant_id,
                    "oqc",
                    material_id=item.material_id,
                )
                if eff == "none":
                    continue

                inspection_code = await self._allocate_oqc_inspection_code(tenant_id)
                template = await _resolve_inspection_template_fields(
                    tenant_id,
                    item.material_id,
                    "oqc",
                )
                material_unit = str(getattr(item, "material_unit", "") or "").strip()
                if not material_unit:
                    material_unit = await _resolve_material_base_unit(tenant_id, item.material_id)
                material_snapshot: dict = {
                    "material_id": item.material_id,
                    "material_spec": getattr(item, "material_spec", None),
                    "material_model": getattr(item, "material_model", None),
                }
                await _ensure_inspection_material_spec_model(tenant_id, material_snapshot)
                row = await OQCInspection.create(
                    tenant_id=tenant_id,
                    inspection_code=inspection_code,
                    source_type="shipment_notice",
                    source_id=notice.id,
                    source_code=notice.notice_code,
                    shipment_notice_id=notice.id,
                    shipment_notice_code=notice.notice_code,
                    sales_order_id=notice.sales_order_id,
                    sales_order_code=notice.sales_order_code,
                    customer_id=notice.customer_id,
                    customer_name=notice.customer_name,
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=material_snapshot.get("material_spec"),
                    material_model=material_snapshot.get("material_model"),
                    material_unit=material_unit,
                    inspection_quantity=item.notice_quantity,
                    status="待检验",
                    inspection_standard=template.get("inspection_standard"),
                    other_checks=template.get("other_checks"),
                    created_by=user_id,
                    created_by_name=user_info["name"],
                    updated_by=user_id,
                    updated_by_name=user_info["name"],
                    **initial_review_fields,
                )
                existing_by_material[mid_int] = row
                created.append(OQCInspectionResponse.model_validate(row))
        if not created:
            raise BusinessLogicError("没有需要 OQC 的物料行，或均已存在检验单")
        return created

    async def create_from_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        user_id: int,
        line_ids: Optional[List[int]] = None,
    ) -> List[OQCInspectionResponse]:
        """从销售出库单创建 OQC 出货检验单（按明细行，跳过无需 OQC 的物料）。"""
        from apps.kuaizhizao.models.sales_delivery import SalesDelivery
        from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem
        from apps.kuaizhizao.services.inspection_policy_service import resolve_inspection_policy
        from apps.kuaizhizao.services.quality_service import (
            _ensure_inspection_material_spec_model,
            _resolve_inspection_template_fields,
            _quality_inspection_initial_review_fields,
            _resolve_material_base_unit,
        )

        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id, id=delivery_id, deleted_at__isnull=True
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")

        item_query = SalesDeliveryItem.filter(tenant_id=tenant_id, delivery_id=delivery_id)
        if line_ids:
            item_query = item_query.filter(id__in=line_ids)
        items = await item_query.all()
        if not items:
            raise BusinessLogicError("销售出库单没有可创建 OQC 的明细")

        from apps.kuaizhizao.models.shipment_notice import ShipmentNotice
        from apps.kuaizhizao.services.inspection_policy_service import (
            _shipment_notice_ids_for_sales_delivery,
        )

        created: List[OQCInspectionResponse] = []
        initial_review_fields = await _quality_inspection_initial_review_fields(
            tenant_id, "oqc_inspection"
        )
        user_info = await self.get_user_info(user_id)
        notice_ids = await _shipment_notice_ids_for_sales_delivery(tenant_id, int(delivery_id))
        # 通知仓库：出库单先创建、notice 尚未回写 sales_delivery_id 时，
        # 按同销售订单下待发货/已通知的发货通知识别已有 OQC，避免双建。
        if not notice_ids and getattr(delivery, "sales_order_id", None):
            notice_ids = [
                int(nid)
                for nid in await ShipmentNotice.filter(
                    tenant_id=tenant_id,
                    sales_order_id=int(delivery.sales_order_id),
                    deleted_at__isnull=True,
                    status__in=["待发货", "已通知"],
                ).values_list("id", flat=True)
            ]
        primary_notice_id = notice_ids[0] if notice_ids else None
        primary_notice_code: Optional[str] = None
        if primary_notice_id:
            notice_row = await ShipmentNotice.get_or_none(
                tenant_id=tenant_id, id=primary_notice_id, deleted_at__isnull=True
            )
            primary_notice_code = getattr(notice_row, "notice_code", None) if notice_row else None

        mids_for_existing = [int(it.material_id) for it in items if it.material_id]
        existing_by_material = await self._load_existing_oqc_by_material_for_outbound(
            tenant_id,
            mids_for_existing,
            sales_delivery_id=int(delivery.id),
            related_notice_ids=notice_ids,
        )

        async with in_transaction():
            for item in items:
                if not item.material_id:
                    continue
                mid_int = int(item.material_id)
                existing = existing_by_material.get(mid_int)
                if not existing:
                    existing = await self._find_existing_oqc_for_outbound_material(
                        tenant_id,
                        material_id=mid_int,
                        sales_delivery_id=int(delivery.id),
                        related_notice_ids=notice_ids,
                    )
                if existing:
                    await self._backfill_oqc_outbound_links(
                        existing,
                        shipment_notice_id=primary_notice_id,
                        shipment_notice_code=primary_notice_code,
                        user_id=user_id,
                        user_name=user_info["name"],
                    )
                    existing_by_material[mid_int] = existing
                    continue

                eff, _, _ = await resolve_inspection_policy(
                    tenant_id,
                    "oqc",
                    material_id=item.material_id,
                )
                if eff == "none":
                    continue

                inspection_code = await self._allocate_oqc_inspection_code(tenant_id)
                template = await _resolve_inspection_template_fields(
                    tenant_id,
                    item.material_id,
                    "oqc",
                )
                material_unit = str(getattr(item, "material_unit", "") or "").strip()
                if not material_unit:
                    material_unit = await _resolve_material_base_unit(tenant_id, item.material_id)
                material_snapshot: dict = {
                    "material_id": item.material_id,
                    "material_spec": getattr(item, "material_spec", None),
                    "material_model": getattr(item, "material_model", None),
                }
                await _ensure_inspection_material_spec_model(tenant_id, material_snapshot)
                row = await OQCInspection.create(
                    tenant_id=tenant_id,
                    inspection_code=inspection_code,
                    source_type="sales_delivery",
                    source_id=delivery.id,
                    source_code=delivery.delivery_code,
                    shipment_notice_id=primary_notice_id,
                    shipment_notice_code=primary_notice_code,
                    sales_order_id=delivery.sales_order_id,
                    sales_order_code=delivery.sales_order_code,
                    customer_id=delivery.customer_id,
                    customer_name=delivery.customer_name,
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    material_spec=material_snapshot.get("material_spec"),
                    material_model=material_snapshot.get("material_model"),
                    material_unit=material_unit,
                    batch_number=item.batch_number,
                    inspection_quantity=item.delivery_quantity,
                    status="待检验",
                    inspection_standard=template.get("inspection_standard"),
                    other_checks=template.get("other_checks"),
                    created_by=user_id,
                    created_by_name=user_info["name"],
                    updated_by=user_id,
                    updated_by_name=user_info["name"],
                    **initial_review_fields,
                )
                existing_by_material[mid_int] = row
                created.append(OQCInspectionResponse.model_validate(row))
        if not created:
            raise BusinessLogicError("没有需要 OQC 的物料行，或均已存在检验单")
        return created

    async def ensure_oqc_for_sales_delivery(
        self,
        tenant_id: int,
        delivery_id: int,
        created_by: int,
    ):
        """
        确认出库前：按物料 OQC 策略补齐缺失检验单，并评估是否允许确认出库。
        关联范围：本销售出库单来源的 OQC，或关联发货通知上的 OQC。
        """
        from tortoise.expressions import Q

        from apps.kuaizhizao.models.sales_delivery import SalesDelivery
        from apps.kuaizhizao.models.sales_delivery_item import SalesDeliveryItem
        from apps.kuaizhizao.schemas.quality_improvement import (
            EnsureOqcForSalesDeliveryLineSummary,
            EnsureOqcForSalesDeliveryResponse,
        )
        from apps.kuaizhizao.services.inspection_policy_service import (
            _shipment_notice_ids_for_sales_delivery,
            get_quality_effective_config,
            oqc_inspection_passed_for_outbound,
            resolve_inspection_policy,
            resolve_oqc_plan_label_for_material,
        )

        cfg = await get_quality_effective_config(tenant_id)
        gate_enabled = bool(cfg["gate"]["require_oqc_before_outbound"])
        oqc_can_create = bool(cfg["stage_enabled"]["oqc"])

        delivery = await SalesDelivery.get_or_none(
            tenant_id=tenant_id, id=delivery_id, deleted_at__isnull=True
        )
        if not delivery:
            raise NotFoundError(f"销售出库单不存在: {delivery_id}")

        delivery_items = await SalesDeliveryItem.filter(
            tenant_id=tenant_id, delivery_id=delivery_id
        ).all()
        if not delivery_items:
            raise BusinessLogicError("销售出库单没有明细项")

        needs_qc_mids: List[int] = []
        active_items: List[Any] = []
        for item in delivery_items:
            mid = getattr(item, "material_id", None)
            if not mid:
                continue
            try:
                qty_f = float(getattr(item, "delivery_quantity", None) or 0)
            except (TypeError, ValueError):
                qty_f = 0.0
            if qty_f <= 0:
                continue
            active_items.append(item)
            eff, _, _ = await resolve_inspection_policy(tenant_id, "oqc", material_id=int(mid))
            if eff != "none":
                needs_qc_mids.append(int(mid))
        needs_qc_mids = sorted(set(needs_qc_mids))
        requires_oqc = bool(needs_qc_mids)

        notice_ids = await _shipment_notice_ids_for_sales_delivery(tenant_id, int(delivery_id))

        async def _load_linked_inspections() -> List[OQCInspection]:
            q = Q(source_type="sales_delivery", source_id=int(delivery_id))
            if notice_ids:
                q |= Q(shipment_notice_id__in=notice_ids)
            return await OQCInspection.filter(
                tenant_id=tenant_id,
                deleted_at__isnull=True,
            ).filter(q).all()

        inspections = await _load_linked_inspections()
        covered_mids = {
            int(i.material_id)
            for i in inspections
            if getattr(i, "material_id", None)
        }
        missing_line_ids = [
            int(it.id)
            for it in active_items
            if int(it.material_id) in needs_qc_mids and int(it.material_id) not in covered_mids
        ]

        created: List[OQCInspectionResponse] = []
        if missing_line_ids and oqc_can_create:
            try:
                created = await self.create_from_sales_delivery(
                    tenant_id=tenant_id,
                    delivery_id=delivery_id,
                    user_id=created_by,
                    line_ids=missing_line_ids,
                )
            except BusinessLogicError:
                created = []
            inspections = await _load_linked_inspections()

        needs_qc_set = set(needs_qc_mids)
        passed_by_material: Dict[int, bool] = {}
        for inspection in inspections:
            mid = getattr(inspection, "material_id", None)
            if mid and await oqc_inspection_passed_for_outbound(tenant_id, inspection):
                passed_by_material[int(mid)] = True

        pending_inspections: List[OQCInspectionResponse] = []
        for i in inspections:
            if not i.material_id or int(i.material_id) not in needs_qc_set:
                continue
            if await oqc_inspection_passed_for_outbound(tenant_id, i):
                continue
            pending_inspections.append(OQCInspectionResponse.model_validate(i))

        all_oqc_passed = (not requires_oqc) or all(passed_by_material.get(mid) for mid in needs_qc_mids)
        can_confirm_outbound = (not gate_enabled) or all_oqc_passed
        message: Optional[str] = None
        if gate_enabled and requires_oqc and not all_oqc_passed:
            if not inspections:
                message = "已启用出货检门禁，请先创建并完成出货检验，合格放行后再确认出库"
            else:
                message = "已启用出货检门禁，相关物料须出货检验合格并放行后方可确认出库"

        inspection_by_material: Dict[int, OQCInspection] = {}
        for inspection in inspections:
            mid = getattr(inspection, "material_id", None)
            if mid and int(mid) not in inspection_by_material:
                inspection_by_material[int(mid)] = inspection

        plan_label_cache: Dict[int, Optional[str]] = {}
        line_summaries: List[EnsureOqcForSalesDeliveryLineSummary] = []
        for item in active_items:
            mid_int = int(item.material_id)
            try:
                qty_f = float(getattr(item, "delivery_quantity", None) or 0)
            except (TypeError, ValueError):
                qty_f = 0.0
            eff_mode, _, _ = await resolve_inspection_policy(tenant_id, "oqc", material_id=mid_int)
            oqc_required = eff_mode != "none"
            plan_label: Optional[str] = None
            if oqc_required:
                if mid_int not in plan_label_cache:
                    plan_label_cache[mid_int] = await resolve_oqc_plan_label_for_material(
                        tenant_id, mid_int
                    )
                plan_label = plan_label_cache[mid_int]

            linked = inspection_by_material.get(mid_int)
            if not oqc_required:
                passed = True
            elif linked:
                passed = await oqc_inspection_passed_for_outbound(tenant_id, linked)
            else:
                passed = False

            line_summaries.append(
                EnsureOqcForSalesDeliveryLineSummary(
                    delivery_item_id=int(item.id),
                    material_id=mid_int,
                    material_code=str(getattr(item, "material_code", "") or ""),
                    material_name=str(getattr(item, "material_name", "") or ""),
                    delivery_quantity=qty_f,
                    oqc_required=oqc_required,
                    oqc_mode=eff_mode if oqc_required else "none",
                    plan_label=plan_label,
                    inspection_id=int(linked.id) if linked else None,
                    inspection_code=getattr(linked, "inspection_code", None) if linked else None,
                    inspection_status=getattr(linked, "status", None) if linked else None,
                    quality_status=getattr(linked, "quality_status", None) if linked else None,
                    review_status=getattr(linked, "review_status", None) if linked else None,
                    release_decision=getattr(linked, "release_decision", None) if linked else None,
                    passed=passed,
                    can_outbound=passed if gate_enabled else True,
                )
            )

        return EnsureOqcForSalesDeliveryResponse(
            can_confirm_outbound=can_confirm_outbound,
            requires_oqc=requires_oqc,
            gate_enabled=gate_enabled,
            oqc_stage_enabled=bool(cfg["stage_enabled"]["oqc"]),
            created_count=len(created),
            created_inspections=created,
            pending_inspections=pending_inspections,
            line_summaries=line_summaries,
            message=message,
        )


class SPCService(AppBaseService[SPCSample]):
    def __init__(self) -> None:
        super().__init__(SPCSample)

    async def create_sample(self, tenant_id: int, user_id: int, payload: SPCSampleCreate) -> SPCSampleResponse:
        row = await SPCSample.create(
            tenant_id=tenant_id,
            **payload.model_dump(),
        )
        return SPCSampleResponse.model_validate(row)

    async def list_samples(
        self,
        tenant_id: int,
        characteristic_name: Optional[str] = None,
        keyword: Optional[str] = None,
        sample_time_from: Optional[datetime] = None,
        sample_time_to: Optional[datetime] = None,
        order_by: Optional[str] = None,
        skip: int = 0,
        limit: int = 200,
    ) -> SPCSampleListResponse:
        query = SPCSample.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        query, primary_order, secondary_order = apply_spc_sample_list_filters(
            query,
            keyword=keyword,
            characteristic_name=characteristic_name,
            sample_time_from=sample_time_from,
            sample_time_to=sample_time_to,
            order_by=order_by,
        )
        total = await query.count()
        rows = await query.order_by(primary_order, secondary_order).offset(skip).limit(limit)
        return SPCSampleListResponse(
            items=[SPCSampleResponse.model_validate(row) for row in rows],
            total=total,
        )

    async def build_imr_chart(
        self,
        tenant_id: int,
        characteristic_name: str,
        limit: int = 50,
    ) -> SPCChartResponse:
        rows = await SPCSample.filter(
            tenant_id=tenant_id,
            characteristic_name=characteristic_name,
            deleted_at__isnull=True,
        ).order_by("-sample_time").limit(limit)
        points_raw = list(reversed(rows))
        values = [float(row.sample_value) for row in points_raw]
        if not values:
            return SPCChartResponse(
                characteristic_name=characteristic_name,
                chart_type="imr",
                mean=0,
                sigma=0,
                ucl=0,
                lcl=0,
                points=[],
                triggered_summary=[],
            )
        center = mean(values)
        sigma = pstdev(values) if len(values) > 1 else 0
        ucl = center + 3 * sigma
        lcl = center - 3 * sigma

        points: List[SPCPoint] = []
        triggered_summary: List[str] = []
        increasing_count = 1
        decreasing_count = 1
        for idx, row in enumerate(points_raw):
            current = float(row.sample_value)
            rules: List[str] = []
            out_of_control = current > ucl or current < lcl
            if out_of_control:
                rules.append("3sigma_out_of_control")
            if idx > 0:
                prev = float(points_raw[idx - 1].sample_value)
                if current > prev:
                    increasing_count += 1
                    decreasing_count = 1
                elif current < prev:
                    decreasing_count += 1
                    increasing_count = 1
                else:
                    increasing_count = 1
                    decreasing_count = 1
                if increasing_count >= 6:
                    rules.append("six_points_increasing")
                if decreasing_count >= 6:
                    rules.append("six_points_decreasing")
            if rules:
                triggered_summary.extend(rules)
            points.append(
                SPCPoint(
                    sample_time=row.sample_time,
                    sample_value=current,
                    out_of_control=out_of_control,
                    triggered_rules=rules,
                )
            )

        return SPCChartResponse(
            characteristic_name=characteristic_name,
            chart_type="imr",
            mean=center,
            sigma=sigma,
            ucl=ucl,
            lcl=lcl,
            points=points,
            triggered_summary=sorted(set(triggered_summary)),
        )
