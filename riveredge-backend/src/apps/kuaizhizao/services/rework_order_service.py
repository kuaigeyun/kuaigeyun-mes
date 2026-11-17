"""
返工单业务服务模块

提供返工单相关的业务逻辑处理，包括CRUD操作、从工单创建返工单等。

Author: Luigi Lu
Date: 2026-01-05
"""

import uuid
from datetime import datetime, date, time
from typing import List, Optional, Dict, Any, Set
from decimal import Decimal

from core.utils.timezone_utils import resolve_business_datetime, today_site_str

from tortoise.transactions import in_transaction
from tortoise.expressions import Q

from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError
from infra.services.business_config_service import BusinessConfigService

from infra.models.user import User

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.constants.rework_business_types import (
    REWORK_BUSINESS_INVENTORY_VERIFY,
    REWORK_BUSINESS_MULTI_SIGNOFF,
    REWORK_BUSINESS_TYPE_DEFAULT,
    REWORK_BUSINESS_TYPES,
    REWORK_SIGNOFF_DEPT_DEFAULTS,
    is_signoff_rework_business,
)
from apps.kuaizhizao.models.rework_order import ReworkOrder
from apps.kuaizhizao.models.rework_order_operation import ReworkOrderOperation
from apps.kuaizhizao.models.rework_order_signoff import (
    ReworkOrderMaterialReq,
    ReworkOrderPositionPlan,
    ReworkOrderScrapLine,
    ReworkOrderSignoff,
)
from apps.kuaizhizao.models.work_order import WorkOrder
from apps.kuaizhizao.models.work_order_operation import WorkOrderOperation
from apps.kuaizhizao.models.reporting_record import ReportingRecord
from apps.kuaizhizao.schemas.rework_order import (
    ReworkOrderAssignRequest,
    ReworkOrderCreate,
    ReworkOrderUpdate,
    ReworkOrderResponse,
    ReworkOrderListResponse,
    ReworkOrderFromWorkOrderRequest,
    ReworkOrderOperationItem,
    ReworkOrderMaterialReqItem,
    ReworkOrderScrapLineItem,
    ReworkOrderPositionPlanItem,
    ReworkOrderSignoffItem,
    ReworkReportingCreate,
    ReworkReportingOptionItem,
    ReworkReportingOptionsResponse,
    ReworkAdvanceNextRequest,
    ReworkRequestCompleteRequest,
    ReworkQualityReleaseRequest,
    ReworkCloseRequest,
    ReworkFinanceSignRequest,
    ReworkPqcCheckRequest,
    ReworkOqcNotifyRequest,
    ReworkCancelRequest,
    ReworkHoldRequest,
    ReworkOrderFormProfile,
)
from apps.kuaizhizao.services.work_order_service import _parse_assigned_worker_ids
from apps.kuaizhizao.schemas.reporting_record import ReportingRecordResponse
from core.services.application.industry_extension_runtime_service import (
    IndustryExtensionRuntimeService,
)
from apps.kuaizhizao.services.document_action_policy.rework_order import (
    _signoff_flow_active,
    capability_kwargs_from_context,
    derive_rework_order_capabilities,
)
from apps.kuaizhizao.constants.rework_signoff_audit import (
    SIGNOFF_AUDIT_SKIP_DEPT_CODES,
    signoff_audit_node_key,
)
from apps.kuaizhizao.constants.rework_signoff_chain import (
    SIGNOFF_FLOW_KEY,
    chain_version_from_flow,
    node_label,
)
from apps.kuaizhizao.services.rework_order_workflow import (
    activate_operation_link,
    advance_next_operation,
    after_rework_report_approved,
    build_operation_items,
    cancel_rework_order,
    close_rework_order,
    compute_capability_context,
    finance_sign_rework_order,
    hold_rework_order,
    quality_release,
    release_rework_order,
    request_completion,
    resume_rework_order,
    sync_route_on_create,
    complete_operation_link,
    sync_link_quantities_from_reports,
)
from apps.kuaizhizao.utils.rework_order_constants import (
    ROUTING_MODE_DYNAMIC,
    ROUTING_MODE_PREDEFINED,
    TERMINAL_REWORK_ORDER_STATUSES,
)
from loguru import logger


REWORK_PROFILE_KEY = "kuaizhizao.rework_order"
REWORK_INVENTORY_AUDIT_NODE = "rework_order_inventory_verify"
REWORK_SIGNOFF_AUDIT_NODE = "rework_order"


def rework_audit_node_key(business_type: str) -> str:
    if (business_type or "").strip().lower() == REWORK_BUSINESS_INVENTORY_VERIFY:
        return REWORK_INVENTORY_AUDIT_NODE
    return REWORK_SIGNOFF_AUDIT_NODE

REWORK_ORDER_SORTABLE_FIELDS = frozenset({
    "code",
    "product_code",
    "product_name",
    "quantity",
    "rework_type",
    "business_type",
    "status",
    "planned_start_date",
    "planned_end_date",
    "actual_start_date",
    "actual_end_date",
    "created_at",
    "updated_at",
})


def _dec(value) -> Decimal:
    try:
        return Decimal(str(value or 0))
    except Exception:
        return Decimal("0")


def _link_assignee_user_ids(link: ReworkOrderOperation) -> List[int]:
    return _parse_assigned_worker_ids(
        getattr(link, "assigned_worker_ids", None),
        getattr(link, "assigned_worker_id", None),
    )


async def _rework_order_ids_assigned_to_worker(tenant_id: int, worker_id: int) -> Set[int]:
    """本人派工 + 所在班组被指派的返工工序对应返工单。"""
    ids_primary = await ReworkOrderOperation.filter(
        tenant_id=tenant_id,
        assigned_worker_id=worker_id,
    ).values_list("rework_order_id", flat=True)
    ids_multi = await ReworkOrderOperation.filter(
        tenant_id=tenant_id,
        assigned_worker_ids__contains=[worker_id],
    ).values_list("rework_order_id", flat=True)
    from apps.master_data.models.factory import WorkGroupMember

    team_ids = await WorkGroupMember.filter(
        tenant_id=tenant_id,
        employee_id=worker_id,
        deleted_at__isnull=True,
    ).values_list("work_group_id", flat=True)
    ids_team: List[int] = []
    if team_ids:
        ids_team = await ReworkOrderOperation.filter(
            tenant_id=tenant_id,
            assigned_team_id__in=list(team_ids),
        ).values_list("rework_order_id", flat=True)
    return set(ids_primary) | set(ids_multi) | set(ids_team)


class ReworkOrderService(AppBaseService[ReworkOrder]):
    """
    返工单服务类

    处理返工单相关的所有业务逻辑。
    """

    def __init__(self):
        super().__init__(ReworkOrder)
        self.business_config_service = BusinessConfigService()

    async def _profile(self, tenant_id: int) -> Dict[str, Any]:
        return await IndustryExtensionRuntimeService.resolve_profile(
            tenant_id, REWORK_PROFILE_KEY
        )

    async def get_form_profile(self, tenant_id: int) -> ReworkOrderFormProfile:
        enabled = await IndustryExtensionRuntimeService.is_industry_profile_enabled(
            tenant_id, REWORK_PROFILE_KEY
        )
        profile = await self._profile(tenant_id)
        if enabled:
            sections = profile.get("form_sections") or []
            has_node_binding = any(
                isinstance(s, dict) and s.get("bind_node_key") for s in sections
            )
            if not has_node_binding:
                from core.config.rework_order_funide_profile import FUNIDE_REWORK_ORDER_PROFILE

                profile = {
                    **FUNIDE_REWORK_ORDER_PROFILE,
                    **profile,
                    "form_sections": FUNIDE_REWORK_ORDER_PROFILE["form_sections"],
                    "signoff_depts": FUNIDE_REWORK_ORDER_PROFILE["signoff_depts"],
                    "field_labels": {
                        **FUNIDE_REWORK_ORDER_PROFILE["field_labels"],
                        **(profile.get("field_labels") or {}),
                    },
                }
        return ReworkOrderFormProfile(
            industry_profile_enabled=enabled,
            field_labels=dict(profile.get("field_labels") or {}),
            product_line_options=list(profile.get("product_line_options") or []),
            rework_code_format_hint=profile.get("rework_code_format_hint"),
            rework_path_types=list(profile.get("rework_path_types") or []),
            form_sections=list(profile.get("form_sections") or []),
            position_plan_columns=list(profile.get("position_plan_columns") or []),
            signoff_depts=list(profile.get("signoff_depts") or []),
            validation_rules=list(profile.get("validation_rules") or []),
        )

    @staticmethod
    def _rework_path_type_from_payload(
        extension_payload: Optional[Dict[str, Any]],
    ) -> Optional[str]:
        if not extension_payload or not isinstance(extension_payload, dict):
            return None
        raw = extension_payload.get("rework_path_type")
        if raw is None or raw == "":
            return None
        return str(raw).strip().lower()

    @staticmethod
    def _signoff_depts_from_profile(
        profile: Dict[str, Any], *, rework_path_type: Optional[str] = None
    ) -> List[tuple[str, str]]:
        items = profile.get("signoff_depts") or []
        ordered: List[tuple[int, str, str]] = []
        for item in items:
            if not isinstance(item, dict) or not item.get("code"):
                continue
            when = item.get("when_path_in")
            if when and (not rework_path_type or rework_path_type not in when):
                continue
            ordered.append(
                (
                    int(item.get("sort") or 0),
                    str(item["code"]),
                    str(item.get("label") or item["code"]),
                )
            )
        ordered.sort(key=lambda x: x[0])
        return [(code, name) for _, code, name in ordered]

    async def _sum_operation_display_unqualified(
        self,
        tenant_id: int,
        work_order_id: int,
        operations: List[WorkOrderOperation],
    ) -> Decimal:
        """与工序卡一致的不合格合计（方案质检取检验不合格）。"""
        from apps.kuaizhizao.services.operation_transfer_service import (
            build_operation_policy_cache,
            load_process_inspections_by_operation,
            resolve_operation_display_unqualified,
        )

        if not operations:
            return Decimal("0")
        master_ids = [
            int(op.operation_id) for op in operations if op.operation_id is not None
        ]
        policy_cache = await build_operation_policy_cache(tenant_id, master_ids)
        inspections_by_op = await load_process_inspections_by_operation(
            tenant_id, work_order_id
        )
        total = Decimal("0")
        for op in operations:
            total += await resolve_operation_display_unqualified(
                tenant_id,
                work_order_id,
                op,
                policy_cache=policy_cache,
                inspections_by_op=inspections_by_op,
            )
        return total

    async def _sum_existing_rework_quantity(
        self,
        tenant_id: int,
        work_order_id: int,
        *,
        start_work_order_operation_id: Optional[int] = None,
    ) -> Decimal:
        qs = ReworkOrder.filter(
            tenant_id=tenant_id,
            original_work_order_id=work_order_id,
            deleted_at__isnull=True,
        ).exclude(status="cancelled")
        if start_work_order_operation_id is not None:
            qs = qs.filter(start_work_order_operation_id=start_work_order_operation_id)
        rows = await qs.all()
        return sum(Decimal(str(row.quantity or 0)) for row in rows)

    async def _compute_reworkable_quantity(
        self,
        tenant_id: int,
        work_order_id: int,
        original_work_order: WorkOrder,
        *,
        start_work_order_operation_id: Optional[int] = None,
    ) -> Decimal:
        """可返工数量 = 不合格数量（指定工序或全工单）− 未取消返工单已占用数量。"""
        _ = original_work_order
        operations = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
        ).all()
        if start_work_order_operation_id is not None:
            source_ops = [
                op for op in operations if op.id == start_work_order_operation_id
            ]
            if not source_ops:
                return Decimal("0")
        else:
            source_ops = operations

        unqualified = await self._sum_operation_display_unqualified(
            tenant_id, work_order_id, source_ops
        )
        already = await self._sum_existing_rework_quantity(
            tenant_id,
            work_order_id,
            start_work_order_operation_id=start_work_order_operation_id,
        )
        reworkable = unqualified - already
        return reworkable if reworkable > 0 else Decimal("0")

    async def preview_rework_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        *,
        start_work_order_operation_id: Optional[int] = None,
    ) -> dict:
        original_work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=work_order_id,
            deleted_at__isnull=True,
        )
        if not original_work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")

        operations = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
        ).all()
        if start_work_order_operation_id is not None:
            source_ops = [
                op for op in operations if op.id == start_work_order_operation_id
            ]
        else:
            source_ops = operations

        unqualified = await self._sum_operation_display_unqualified(
            tenant_id, work_order_id, source_ops
        )
        already = await self._sum_existing_rework_quantity(
            tenant_id,
            work_order_id,
            start_work_order_operation_id=start_work_order_operation_id,
        )
        reworkable = await self._compute_reworkable_quantity(
            tenant_id,
            work_order_id,
            original_work_order,
            start_work_order_operation_id=start_work_order_operation_id,
        )
        return {
            "reworkable_quantity": reworkable,
            "unqualified_quantity": unqualified,
            "already_rework_quantity": already,
            "start_work_order_operation_id": start_work_order_operation_id,
        }

    async def _validate_rework_quantity(
        self,
        tenant_id: int,
        work_order_id: int,
        original_work_order: WorkOrder,
        quantity: Decimal,
        *,
        start_work_order_operation_id: Optional[int] = None,
    ) -> None:
        if quantity <= 0:
            raise ValidationError("返工数量必须大于 0")
        reworkable = await self._compute_reworkable_quantity(
            tenant_id,
            work_order_id,
            original_work_order,
            start_work_order_operation_id=start_work_order_operation_id,
        )
        if quantity > reworkable:
            raise ValidationError(
                f"返工数量({quantity})不能超过可返工数量({reworkable})"
            )

    async def _validate_rework_operation_ids(
        self,
        tenant_id: int,
        work_order_id: int,
        operation_ids: Optional[List[int]],
    ) -> None:
        if not operation_ids:
            return
        ops = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            id__in=operation_ids,
            deleted_at__isnull=True,
        ).all()
        found_ids = {op.id for op in ops}
        missing = [op_id for op_id in operation_ids if op_id not in found_ids]
        if missing:
            raise ValidationError(f"工序不属于该工单或不存在: {missing}")

    async def _resolve_start_work_order_operation_id(
        self,
        tenant_id: int,
        work_order_id: int,
        explicit_start_id: Optional[int],
    ) -> int:
        if explicit_start_id is not None:
            await self._validate_rework_operation_ids(tenant_id, work_order_id, [explicit_start_id])
            return explicit_start_id
        first_op = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id=work_order_id,
            deleted_at__isnull=True,
        ).order_by("sequence", "id").first()
        if not first_op or first_op.id is None:
            raise ValidationError("原工单没有工序，无法创建返工单")
        return first_op.id

    async def _sync_start_operation_link(
        self,
        tenant_id: int,
        rework_order_id: int,
        start_work_order_operation_id: int,
        *,
        routing_mode: str = ROUTING_MODE_DYNAMIC,
        predefined_operation_ids: Optional[List[int]] = None,
        quantity: Optional[Decimal] = None,
    ) -> None:
        rework_order = await ReworkOrder.get_or_none(
            tenant_id=tenant_id, id=rework_order_id, deleted_at__isnull=True
        )
        qty = quantity if quantity is not None else _dec(rework_order.quantity if rework_order else 0)
        await sync_route_on_create(
            tenant_id,
            rework_order_id,
            routing_mode=routing_mode,
            start_work_order_operation_id=start_work_order_operation_id,
            predefined_operation_ids=predefined_operation_ids,
            quantity=qty,
        )

    async def _resolve_assign_target_link(
        self,
        tenant_id: int,
        rework_order: ReworkOrder,
        *,
        work_order_operation_link_id: Optional[int] = None,
    ) -> ReworkOrderOperation:
        if work_order_operation_link_id is not None:
            link = await ReworkOrderOperation.get_or_none(
                tenant_id=tenant_id,
                id=work_order_operation_link_id,
                rework_order_id=rework_order.id,
            )
            if not link:
                raise ValidationError("返工工序行不存在或不属于该返工单")
            return link
        if rework_order.current_operation_link_id:
            link = await ReworkOrderOperation.get_or_none(
                tenant_id=tenant_id,
                id=rework_order.current_operation_link_id,
                rework_order_id=rework_order.id,
            )
            if link:
                return link
        start_link = await ReworkOrderOperation.filter(
            tenant_id=tenant_id,
            rework_order_id=rework_order.id,
        ).order_by("sequence", "id").first()
        if not start_link:
            raise BusinessLogicError("返工单未配置工序路线，无法指派")
        return start_link

    async def _apply_assignment_to_link(
        self,
        tenant_id: int,
        rework_order: ReworkOrder,
        link: ReworkOrderOperation,
        *,
        worker_ids: List[int],
        team_id: Optional[int],
        actor_id: int,
        actor_name: str,
    ) -> None:
        names: List[str] = []
        for uid in worker_ids:
            info = await self.get_user_info(uid)
            names.append(info.get("name") or f"用户{uid}")
        team_name = None
        if team_id is not None:
            from apps.master_data.models.factory import WorkGroup

            team = await WorkGroup.get_or_none(
                tenant_id=tenant_id, id=team_id, deleted_at__isnull=True
            )
            if not team:
                raise ValidationError(f"工作小组不存在: {team_id}")
            team_name = team.name

        link.assigned_worker_ids = worker_ids
        link.assigned_worker_id = worker_ids[0] if worker_ids else None
        link.assigned_worker_name = "、".join(names) if names else None
        link.assigned_team_id = team_id
        link.assigned_team_name = team_name
        link.assigned_at = resolve_business_datetime()
        link.assigned_by = actor_id
        link.assigned_by_name = actor_name
        await link.save()

        if worker_ids:
            rework_order.operator_id = worker_ids[0]
            rework_order.operator_name = names[0] if names else None
        elif team_id is not None:
            rework_order.operator_id = None
            rework_order.operator_name = team_name
        else:
            rework_order.operator_id = None
            rework_order.operator_name = None
        rework_order.updated_by = actor_id
        rework_order.updated_by_name = actor_name
        await rework_order.save()

    async def assign_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkOrderAssignRequest,
        assigned_by: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        ctx = await compute_capability_context(tenant_id, rework_order)
        caps = derive_rework_order_capabilities(
            rework_order, **capability_kwargs_from_context(ctx)
        )
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        assert_rework_order_capability(rework_order, "assign", caps)

        worker_ids = _parse_assigned_worker_ids(
            request.assigned_worker_ids, request.assigned_worker_id
        )
        team_id = request.assigned_team_id
        if team_id is not None:
            try:
                team_id = int(team_id)
            except (TypeError, ValueError):
                team_id = None
            if team_id is not None and team_id <= 0:
                team_id = None
        if not worker_ids and team_id is None:
            raise ValidationError("请至少指派一名人员或一个班组")

        link = await self._resolve_assign_target_link(
            tenant_id,
            rework_order,
            work_order_operation_link_id=request.work_order_operation_link_id,
        )
        user_info = await self.get_user_info(assigned_by)
        await self._apply_assignment_to_link(
            tenant_id,
            rework_order,
            link,
            worker_ids=worker_ids,
            team_id=team_id,
            actor_id=assigned_by,
            actor_name=user_info.get("name") or "",
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def _assert_rework_reporter_allowed(
        self,
        tenant_id: int,
        link: ReworkOrderOperation,
        *,
        worker_id: int,
        reported_by: int,
        allow_proxy_report: bool,
    ) -> None:
        assignees = _link_assignee_user_ids(link)
        team_id = getattr(link, "assigned_team_id", None)
        if not assignees and not team_id:
            raise BusinessLogicError("该返工工序尚未指派，请先指派后再报工")

        allowed_ids = set(assignees)
        if team_id:
            from apps.master_data.models.factory import WorkGroupMember

            member_ids = await WorkGroupMember.filter(
                tenant_id=tenant_id,
                work_group_id=int(team_id),
                deleted_at__isnull=True,
            ).values_list("employee_id", flat=True)
            allowed_ids |= {int(x) for x in member_ids if x}

        if int(worker_id) not in allowed_ids:
            raise BusinessLogicError("报工人员不在当前返工工序指派范围内")

        if int(worker_id) != int(reported_by) and not allow_proxy_report:
            raise BusinessLogicError("代他人返工报工需要报工指派权限")

    async def _enrich_rework_order_response(
        self,
        tenant_id: int,
        resp: ReworkOrderResponse | ReworkOrderListResponse,
        rework_order: ReworkOrder,
    ) -> None:
        ctx = await compute_capability_context(tenant_id, rework_order)
        caps = derive_rework_order_capabilities(
            rework_order,
            **capability_kwargs_from_context(ctx),
        )
        resp.capabilities = caps
        payload = getattr(rework_order, "extension_payload", None) or {}
        if not isinstance(payload, dict):
            payload = {}
        resp.rework_path_type = self._rework_path_type_from_payload(payload)
        if isinstance(resp, ReworkOrderListResponse):
            resp.need_warehouse_in = getattr(rework_order, "need_warehouse_in", None)
        flow = payload.get("signoff_flow")
        path_type = resp.rework_path_type
        chain_ver = (
            chain_version_from_flow(flow)
            if isinstance(flow, dict)
            else None
        )
        if isinstance(flow, dict):
            resp.current_node_key = flow.get("current_node_key")
            resp.current_node_name = flow.get("current_node_name")
            node_key = str(flow.get("current_node_key") or "").strip()
            if node_key and node_key != "closed":
                resp.current_node_name = node_label(
                    path_type,
                    node_key,
                    chain_version=chain_ver,
                )
            entered = str(flow.get("node_entered_at") or "")[:10]
            today = today_site_str()[:10] if entered else ""
            resp.signoff_overdue = bool(entered and today and entered < today and flow.get("current_node_key") not in {"", "closed"})
            pending_node = str(flow.get("approval_pending_node") or "").strip()
            review_raw = str(getattr(rework_order, "review_status", None) or "").strip()
            if pending_node and review_raw in {"待审核", "pending", "PENDING_REVIEW", "pending_approval"}:
                resp.signoff_approval_audit_node_key = signoff_audit_node_key(pending_node)
        if isinstance(resp, ReworkOrderResponse):
            items = await build_operation_items(tenant_id, rework_order)
            resp.rework_operations = [ReworkOrderOperationItem.model_validate(i) for i in items]
            if rework_order.verification_required or rework_order.verification_inspection_id:
                resp.verification_inspection_type = (
                    "finished_goods_inspection"
                    if rework_order.source_inspection_id
                    else "process_inspection"
                )
            # heal 可能改写 verification_inspection_id，回填最新值
            resp.verification_inspection_id = rework_order.verification_inspection_id
            await self._attach_signoff_children(
                tenant_id,
                resp,
                rework_order.id,
                rework_path_type=path_type,
                chain_version=chain_ver,
            )

    async def _attach_signoff_children(
        self,
        tenant_id: int,
        resp: ReworkOrderResponse,
        rework_order_id: int,
        *,
        rework_path_type: Optional[str] = None,
        chain_version: Optional[int] = None,
    ) -> None:
        mats = await ReworkOrderMaterialReq.filter(
            tenant_id=tenant_id, rework_order_id=rework_order_id, deleted_at__isnull=True
        ).order_by("line_no", "id")
        scraps = await ReworkOrderScrapLine.filter(
            tenant_id=tenant_id, rework_order_id=rework_order_id, deleted_at__isnull=True
        ).order_by("line_no", "id")
        plans = await ReworkOrderPositionPlan.filter(
            tenant_id=tenant_id, rework_order_id=rework_order_id, deleted_at__isnull=True
        ).order_by("sequence", "line_no", "id")
        signs = await ReworkOrderSignoff.filter(
            tenant_id=tenant_id, rework_order_id=rework_order_id, deleted_at__isnull=True
        ).order_by("sort_order", "id")
        resp.material_reqs = [ReworkOrderMaterialReqItem.model_validate(r) for r in mats]
        resp.scrap_lines = [ReworkOrderScrapLineItem.model_validate(r) for r in scraps]
        resp.position_plans = [ReworkOrderPositionPlanItem.model_validate(r) for r in plans]
        signoff_items: List[ReworkOrderSignoffItem] = []
        for row in signs:
            item = ReworkOrderSignoffItem.model_validate(row)
            code = str(item.dept_code or "").strip()
            if code:
                item.dept_name = node_label(
                    rework_path_type,
                    code,
                    chain_version=chain_version,
                )
            signoff_items.append(item)
        resp.signoffs = signoff_items

    async def _seed_default_signoffs(
        self,
        tenant_id: int,
        rework_order_id: int,
        *,
        actor_id: int,
        actor_name: str,
        rework_path_type: Optional[str] = None,
    ) -> None:
        existing = await ReworkOrderSignoff.filter(
            tenant_id=tenant_id, rework_order_id=rework_order_id, deleted_at__isnull=True
        ).count()
        if existing:
            return
        enabled = await IndustryExtensionRuntimeService.is_industry_profile_enabled(
            tenant_id, REWORK_PROFILE_KEY
        )
        if enabled:
            profile = await self._profile(tenant_id)
            dept_defs = self._signoff_depts_from_profile(
                profile, rework_path_type=rework_path_type
            )
        else:
            dept_defs = []
        dept_defs = dept_defs or REWORK_SIGNOFF_DEPT_DEFAULTS
        for idx, (code, name) in enumerate(dept_defs):
            await ReworkOrderSignoff.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                rework_order_id=rework_order_id,
                dept_code=code,
                dept_name=name,
                sort_order=idx,
                status="pending",
                created_by=actor_id,
                created_by_name=actor_name,
                updated_by=actor_id,
                updated_by_name=actor_name,
            )

    async def _replace_child_lines(
        self,
        tenant_id: int,
        rework_order_id: int,
        *,
        material_reqs: Optional[List[Any]] = None,
        scrap_lines: Optional[List[Any]] = None,
        position_plans: Optional[List[Any]] = None,
        actor_id: int,
        actor_name: str,
    ) -> None:
        now = resolve_business_datetime()

        async def _soft_clear(model: Any) -> None:
            await model.filter(
                tenant_id=tenant_id,
                rework_order_id=rework_order_id,
                deleted_at__isnull=True,
            ).update(deleted_at=now, updated_at=now, updated_by=actor_id, updated_by_name=actor_name)

        if material_reqs is not None:
            await _soft_clear(ReworkOrderMaterialReq)
            for idx, raw in enumerate(material_reqs):
                item = (
                    raw
                    if isinstance(raw, ReworkOrderMaterialReqItem)
                    else ReworkOrderMaterialReqItem.model_validate(raw)
                )
                await ReworkOrderMaterialReq.create(
                    tenant_id=tenant_id,
                    uuid=str(uuid.uuid4()),
                    rework_order_id=rework_order_id,
                    line_no=item.line_no or (idx + 1),
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    qty=item.qty,
                    unit=item.unit,
                    required_at=item.required_at,
                    arrived_at=item.arrived_at,
                    remarks=item.remarks,
                    created_by=actor_id,
                    created_by_name=actor_name,
                    updated_by=actor_id,
                    updated_by_name=actor_name,
                )

        if scrap_lines is not None:
            await _soft_clear(ReworkOrderScrapLine)
            for idx, raw in enumerate(scrap_lines):
                item = (
                    raw
                    if isinstance(raw, ReworkOrderScrapLineItem)
                    else ReworkOrderScrapLineItem.model_validate(raw)
                )
                await ReworkOrderScrapLine.create(
                    tenant_id=tenant_id,
                    uuid=str(uuid.uuid4()),
                    rework_order_id=rework_order_id,
                    line_no=item.line_no or (idx + 1),
                    material_id=item.material_id,
                    material_code=item.material_code,
                    material_name=item.material_name,
                    qty=item.qty,
                    unit=item.unit,
                    scrap_reason=item.scrap_reason,
                    remarks=item.remarks,
                    created_by=actor_id,
                    created_by_name=actor_name,
                    updated_by=actor_id,
                    updated_by_name=actor_name,
                )

        if position_plans is not None:
            await _soft_clear(ReworkOrderPositionPlan)
            for idx, raw in enumerate(position_plans):
                item = (
                    raw
                    if isinstance(raw, ReworkOrderPositionPlanItem)
                    else ReworkOrderPositionPlanItem.model_validate(raw)
                )
                await ReworkOrderPositionPlan.create(
                    tenant_id=tenant_id,
                    uuid=str(uuid.uuid4()),
                    rework_order_id=rework_order_id,
                    line_no=item.line_no or (idx + 1),
                    sequence=item.sequence or (idx + 1),
                    station_name=item.station_name,
                    section_name=item.section_name,
                    station_code=item.station_code,
                    planned_headcount=item.planned_headcount,
                    standard_minutes=item.standard_minutes,
                    planned_start_at=item.planned_start_at,
                    planned_end_at=item.planned_end_at,
                    planned_qty=item.planned_qty,
                    owner_user_id=item.owner_user_id,
                    owner_user_name=item.owner_user_name,
                    remarks=item.remarks,
                    extension_payload=getattr(item, "extension_payload", None),
                    created_by=actor_id,
                    created_by_name=actor_name,
                    updated_by=actor_id,
                    updated_by_name=actor_name,
                )

    async def _get_rework_operations(
        self, tenant_id: int, rework_order_id: int
    ) -> List[ReworkOrderOperationItem]:
        rework_order = await ReworkOrder.get_or_none(
            tenant_id=tenant_id,
            id=rework_order_id,
            deleted_at__isnull=True,
        )
        if not rework_order:
            return []
        items = await build_operation_items(tenant_id, rework_order)
        return [ReworkOrderOperationItem.model_validate(i) for i in items]

    async def _load_original_work_order_code_map(
        self,
        tenant_id: int,
        original_work_order_ids: List[int],
    ) -> dict[int, str]:
        unique_ids = [wo_id for wo_id in dict.fromkeys(original_work_order_ids) if wo_id]
        if not unique_ids:
            return {}
        rows = await WorkOrder.filter(
            tenant_id=tenant_id,
            id__in=unique_ids,
            deleted_at__isnull=True,
        ).values("id", "code")
        return {row["id"]: row["code"] for row in rows}

    @staticmethod
    def _attach_original_work_order_code(
        resp: ReworkOrderResponse | ReworkOrderListResponse,
        code_map: dict[int, str],
        original_work_order_id: Optional[int],
    ) -> None:
        if original_work_order_id and original_work_order_id in code_map:
            resp.original_work_order_code = code_map[original_work_order_id]

    async def _create_rework_document_relation(
        self,
        tenant_id: int,
        original_work_order_id: int,
        rework_order: ReworkOrder,
        created_by: int,
    ) -> None:
        """在返工单已提交后建立单据关联，避免与主事务嵌套 in_transaction 导致挂起。"""
        try:
            from apps.kuaizhizao.services.document_relation_new_service import DocumentRelationNewService
            from apps.kuaizhizao.schemas.document_relation import DocumentRelationCreate

            original_work_order = await WorkOrder.get_or_none(
                tenant_id=tenant_id,
                id=original_work_order_id,
                deleted_at__isnull=True,
            )
            if not original_work_order:
                return
            rel_svc = DocumentRelationNewService()
            await rel_svc.create_relation(
                tenant_id=tenant_id,
                relation_data=DocumentRelationCreate(
                    source_type="work_order",
                    source_id=original_work_order_id,
                    source_code=original_work_order.code,
                    source_name=original_work_order.name,
                    target_type="rework_order",
                    target_id=rework_order.id,
                    target_code=rework_order.code,
                    target_name=rework_order.product_name,
                    relation_type="source",
                    relation_mode="push",
                    relation_desc="工单创建返工单",
                ),
                created_by=created_by,
            )
        except BusinessLogicError:
            pass  # 关联已存在，忽略
        except Exception as e:
            logger.warning("建立工单→返工单关联失败: %s", e)

    async def create_rework_order(
        self,
        tenant_id: int,
        rework_order_data: ReworkOrderCreate,
        created_by: int
    ) -> ReworkOrderResponse:
        """
        创建返工单

        Args:
            tenant_id: 组织ID
            rework_order_data: 返工单创建数据
            created_by: 创建人ID

        Returns:
            ReworkOrderResponse: 创建的返工单信息

        Raises:
            ValidationError: 数据验证失败
        """
        is_enabled = await self.business_config_service.check_node_enabled(tenant_id, "rework_order")
        if not is_enabled:
            raise BusinessLogicError("返工工单节点未启用，无法创建返工工单")

        # 编码生成、校验、用户信息查询均放在事务外，避免长事务与嵌套事务
        if not rework_order_data.code:
            plc = (getattr(rework_order_data, "product_line_code", None) or "").strip()
            bt = str(getattr(rework_order_data, "business_type", None) or "").strip().lower()
            if plc:
                # 规则真源：FR + 产品线 + YY + 3 位流水；须把产品线传入 context
                code = await self.generate_code(
                    tenant_id=tenant_id,
                    code_type="REWORK_ORDER_CODE",
                    product_line_code=plc,
                )
            elif is_signoff_rework_business(bt):
                raise ValidationError("会签型返工单须填写产品线码以生成 FR 单号")
            else:
                raise ValidationError("返工单须填写产品线码以生成 FR 单号")
        else:
            code = rework_order_data.code
            existing = await ReworkOrder.filter(
                tenant_id=tenant_id,
                code=code,
                deleted_at__isnull=True
            ).first()
            if existing:
                raise ValidationError(f"返工单编码 {code} 已存在")

        user_info = await self.get_user_info(created_by)

        original_work_order = None
        if rework_order_data.original_work_order_id:
            original_work_order = await WorkOrder.get_or_none(
                tenant_id=tenant_id,
                id=rework_order_data.original_work_order_id,
                deleted_at__isnull=True
            )
            if not original_work_order:
                raise NotFoundError(f"原工单不存在: {rework_order_data.original_work_order_id}")

        start_work_order_operation_id = None
        predefined_operation_ids = None
        routing_mode = (rework_order_data.routing_mode or ROUTING_MODE_DYNAMIC).upper()
        if routing_mode not in (ROUTING_MODE_DYNAMIC, ROUTING_MODE_PREDEFINED):
            raise ValidationError(f"无效的路线模式: {rework_order_data.routing_mode}")

        business_type = (
            (getattr(rework_order_data, "business_type", None) or REWORK_BUSINESS_TYPE_DEFAULT)
            .strip()
            .lower()
        )
        if business_type not in REWORK_BUSINESS_TYPES:
            raise ValidationError(f"非法返工业务类型: {business_type}")
        if business_type == REWORK_BUSINESS_INVENTORY_VERIFY:
            verify_month = (getattr(rework_order_data, "verify_month", None) or "").strip()
            if len(verify_month) != 7 or verify_month[4] != "-":
                raise ValidationError("库存验证返工单须填写验证月份（YYYY-MM）")

        if rework_order_data.original_work_order_id:
            if routing_mode == ROUTING_MODE_PREDEFINED:
                predefined_operation_ids = list(rework_order_data.predefined_operation_ids or [])
                if len(predefined_operation_ids) < 1:
                    raise ValidationError("预设路线至少需指定一道工序")
                await self._validate_rework_operation_ids(
                    tenant_id,
                    rework_order_data.original_work_order_id,
                    predefined_operation_ids,
                )
                start_work_order_operation_id = predefined_operation_ids[0]
            else:
                start_work_order_operation_id = await self._resolve_start_work_order_operation_id(
                    tenant_id,
                    rework_order_data.original_work_order_id,
                    rework_order_data.start_work_order_operation_id,
                )

        async with in_transaction():
            rework_order = await ReworkOrder.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                code=code,
                original_work_order_id=rework_order_data.original_work_order_id,
                original_work_order_uuid=rework_order_data.original_work_order_uuid,
                start_work_order_operation_id=start_work_order_operation_id,
                routing_mode=routing_mode,
                verification_required=bool(rework_order_data.verification_required),
                source_inspection_id=rework_order_data.source_inspection_id,
                product_id=rework_order_data.product_id,
                product_code=rework_order_data.product_code,
                product_name=rework_order_data.product_name,
                quantity=rework_order_data.quantity,
                rework_reason=rework_order_data.rework_reason,
                rework_type=rework_order_data.rework_type,
                business_type=business_type,
                no_scrap_confirmed=bool(getattr(rework_order_data, "no_scrap_confirmed", False)),
                need_warehouse_in=bool(getattr(rework_order_data, "need_warehouse_in", False)),
                product_line_code=(
                    (getattr(rework_order_data, "product_line_code", None) or "").strip() or None
                ),
                verify_month=(
                    (getattr(rework_order_data, "verify_month", None) or "").strip() or None
                ),
                show_to_customer=bool(getattr(rework_order_data, "show_to_customer", False)),
                pqc_summary=(getattr(rework_order_data, "pqc_summary", None) or None),
                pqc_summary_file_uuid=(
                    (getattr(rework_order_data, "pqc_summary_file_uuid", None) or "").strip()
                    or None
                ),
                inventory_annual_plan=getattr(rework_order_data, "inventory_annual_plan", None),
                inventory_monthly_summary=getattr(
                    rework_order_data, "inventory_monthly_summary", None
                ),
                route_id=rework_order_data.route_id,
                route_name=rework_order_data.route_name,
                status="draft",
                planned_start_date=rework_order_data.planned_start_date,
                planned_end_date=rework_order_data.planned_end_date,
                work_center_id=rework_order_data.work_center_id,
                work_center_name=rework_order_data.work_center_name,
                operator_id=rework_order_data.operator_id,
                operator_name=rework_order_data.operator_name,
                cost=Decimal("0"),
                remarks=rework_order_data.remarks,
                extension_payload=getattr(rework_order_data, "extension_payload", None),
                attachments=getattr(rework_order_data, "attachments", None),
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
            )

            if start_work_order_operation_id is not None:
                await self._sync_start_operation_link(
                    tenant_id,
                    rework_order.id,
                    start_work_order_operation_id,
                    routing_mode=routing_mode,
                    predefined_operation_ids=predefined_operation_ids,
                    quantity=rework_order_data.quantity,
                )

            await self._replace_child_lines(
                tenant_id,
                rework_order.id,
                material_reqs=getattr(rework_order_data, "material_reqs", None) or [],
                scrap_lines=getattr(rework_order_data, "scrap_lines", None) or [],
                position_plans=getattr(rework_order_data, "position_plans", None) or [],
                actor_id=created_by,
                actor_name=user_info["name"],
            )
            if is_signoff_rework_business(business_type):
                await self._seed_default_signoffs(
                    tenant_id,
                    rework_order.id,
                    actor_id=created_by,
                    actor_name=user_info["name"],
                    rework_path_type=self._rework_path_type_from_payload(
                        getattr(rework_order_data, "extension_payload", None)
                    ),
                )

        if rework_order_data.original_work_order_id:
            await self._create_rework_document_relation(
                tenant_id,
                rework_order_data.original_work_order_id,
                rework_order,
                created_by,
            )

        resp = ReworkOrderResponse.model_validate(rework_order)
        await self._enrich_rework_order_response(tenant_id, resp, rework_order)
        if original_work_order:
            resp.original_work_order_code = original_work_order.code
        from apps.kuaizhizao.services.document_lifecycle_service import get_rework_order_lifecycle
        resp.lifecycle = get_rework_order_lifecycle(rework_order)
        if rework_order_data.original_work_order_id and original_work_order:
            from apps.kuaizhizao.services.kuaizhizao_business_notification import (
                ACTION_REWORKED,
                DOC_WORK_ORDER,
                dispatch_kuaizhizao_notification,
            )

            try:
                await dispatch_kuaizhizao_notification(
                    tenant_id,
                    trigger_document=DOC_WORK_ORDER,
                    trigger_action=ACTION_REWORKED,
                    variables={
                        "work_order_code": original_work_order.code or str(original_work_order.id),
                        "rework_order_code": rework_order.code or str(rework_order.id),
                        "product_name": rework_order.product_name or "—",
                        "quantity": str(rework_order.quantity or ""),
                        "rework_reason": rework_order.rework_reason or "—",
                        "detail_path": (
                            f"/apps/kuaizhizao/production-execution/work-orders?highlight="
                            f"{original_work_order.id}"
                        ),
                        "work_order_id": str(original_work_order.id),
                    },
                    context={"creator_user_id": original_work_order.created_by},
                )
            except Exception as exc:
                logger.warning(
                    "工单转返工消息提醒失败 tenant={} wo={}: {}",
                    tenant_id,
                    original_work_order.id,
                    exc,
                )
        from apps.kuaizhizao.services.inventory_verify_reminder_service import (
            InventoryVerifyReminderService,
        )

        await InventoryVerifyReminderService.sync_after_order_saved(tenant_id, rework_order)

        # 创建时若带操作员，同步写到起始工序行指派
        op_id = getattr(rework_order_data, "operator_id", None)
        if op_id and start_work_order_operation_id is not None:
            try:
                resp = await self.assign_rework_order(
                    tenant_id,
                    rework_order.id,
                    ReworkOrderAssignRequest(assigned_worker_id=int(op_id)),
                    assigned_by=created_by,
                )
            except (ValidationError, BusinessLogicError) as exc:
                logger.warning(
                    "返工单创建后同步指派失败 rework={} err={}",
                    rework_order.id,
                    exc,
                )
        from apps.kuaizhizao.services.manual_create_auto_lifecycle import (
            apply_manual_create_auto_submit,
        )

        applied = await apply_manual_create_auto_submit(
            tenant_id=tenant_id,
            node_key="rework_order",
            entity_id=int(rework_order.id),
            operator_id=created_by,
        )
        if applied:
            return await self.get_rework_order_by_id(tenant_id, int(rework_order.id))
        return resp

    async def create_rework_order_from_work_order(
        self,
        tenant_id: int,
        work_order_id: int,
        request_data: ReworkOrderFromWorkOrderRequest,
        created_by: int
    ) -> ReworkOrderResponse:
        """
        从工单创建返工单

        Args:
            tenant_id: 组织ID
            work_order_id: 原工单ID
            request_data: 创建返工单请求数据
            created_by: 创建人ID

        Returns:
            ReworkOrderResponse: 创建的返工单信息

        Raises:
            NotFoundError: 原工单不存在
            ValidationError: 数据验证失败
        """
        # 勿在此处再包 in_transaction：create_rework_order 内部已有事务，嵌套会导致 PostgreSQL 挂起
        original_work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=work_order_id,
            deleted_at__isnull=True
        )
        if not original_work_order:
            raise NotFoundError(f"工单不存在: {work_order_id}")

        if original_work_order.status not in ["completed", "in_progress"]:
            raise BusinessLogicError(f"只有已完成或进行中的工单才能创建返工单，当前工单状态: {original_work_order.status}")

        plc = (getattr(request_data, "product_line_code", None) or "").strip()
        if not plc:
            raise ValidationError("返工单须填写产品线码以生成 FR 单号")
        code = await self.generate_code(
            tenant_id=tenant_id,
            code_type="REWORK_ORDER_CODE",
            product_line_code=plc,
        )

        start_op_id = request_data.start_work_order_operation_id
        if (
            start_op_id is None
            and request_data.predefined_operation_ids
            and len(request_data.predefined_operation_ids) > 0
        ):
            start_op_id = request_data.predefined_operation_ids[0]

        if request_data.quantity is not None:
            quantity = request_data.quantity
        else:
            quantity = await self._compute_reworkable_quantity(
                tenant_id,
                work_order_id,
                original_work_order,
                start_work_order_operation_id=start_op_id,
            )
            if quantity <= 0:
                raise ValidationError("该工单已无可返工数量")

        await self._validate_rework_quantity(
            tenant_id,
            work_order_id,
            original_work_order,
            quantity,
            start_work_order_operation_id=start_op_id,
        )
        if request_data.start_work_order_operation_id is not None:
            await self._validate_rework_operation_ids(
                tenant_id,
                work_order_id,
                [request_data.start_work_order_operation_id],
            )

        rework_order_data = ReworkOrderCreate(
            code=code,
            original_work_order_id=work_order_id,
            original_work_order_uuid=original_work_order.uuid,
            product_id=original_work_order.product_id,
            product_code=original_work_order.product_code,
            product_name=original_work_order.product_name,
            quantity=quantity,
            rework_reason=request_data.rework_reason,
            rework_type=request_data.rework_type,
            business_type=request_data.business_type or REWORK_BUSINESS_TYPE_DEFAULT,
            product_line_code=getattr(request_data, "product_line_code", None),
            routing_mode=request_data.routing_mode,
            verification_required=request_data.verification_required,
            route_id=request_data.route_id,
            planned_start_date=request_data.planned_start_date,
            planned_end_date=request_data.planned_end_date,
            work_center_id=request_data.work_center_id or original_work_order.work_center_id,
            work_center_name=original_work_order.work_center_name if not request_data.work_center_id else None,
            start_work_order_operation_id=request_data.start_work_order_operation_id,
            predefined_operation_ids=request_data.predefined_operation_ids,
            remarks=request_data.remarks,
            operator_id=getattr(request_data, "operator_id", None),
            operator_name=getattr(request_data, "operator_name", None),
        )

        created = await self.create_rework_order(
            tenant_id=tenant_id,
            rework_order_data=rework_order_data,
            created_by=created_by
        )
        assign_worker_ids = _parse_assigned_worker_ids(
            getattr(request_data, "assigned_worker_ids", None),
            getattr(request_data, "assigned_worker_id", None)
            or getattr(request_data, "operator_id", None),
        )
        assign_team_id = getattr(request_data, "assigned_team_id", None)
        if assign_worker_ids or assign_team_id:
            return await self.assign_rework_order(
                tenant_id,
                created.id,
                ReworkOrderAssignRequest(
                    assigned_worker_ids=assign_worker_ids or None,
                    assigned_team_id=assign_team_id,
                ),
                assigned_by=created_by,
            )
        return created

    async def get_rework_order_by_id(
        self,
        tenant_id: int,
        rework_order_id: int
    ) -> ReworkOrderResponse:
        """
        根据ID获取返工单

        Args:
            tenant_id: 组织ID
            rework_order_id: 返工单ID

        Returns:
            ReworkOrderResponse: 返工单信息

        Raises:
            NotFoundError: 返工单不存在
        """
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        resp = ReworkOrderResponse.model_validate(rework_order)
        from apps.kuaizhizao.services.document_lifecycle_service import get_rework_order_lifecycle
        resp.lifecycle = get_rework_order_lifecycle(rework_order)
        await self._enrich_rework_order_response(tenant_id, resp, rework_order)
        if rework_order.original_work_order_id:
            code_map = await self._load_original_work_order_code_map(
                tenant_id, [rework_order.original_work_order_id]
            )
            self._attach_original_work_order_code(
                resp, code_map, rework_order.original_work_order_id
            )
        return resp

    async def get_rework_order_by_uuid(
        self,
        tenant_id: int,
        rework_order_uuid: str
    ) -> ReworkOrderResponse:
        """
        根据UUID获取返工单

        Args:
            tenant_id: 组织ID
            rework_order_uuid: 返工单UUID

        Returns:
            ReworkOrderResponse: 返工单信息

        Raises:
            NotFoundError: 返工单不存在
        """
        rework_order = await ReworkOrder.get_or_none(
            tenant_id=tenant_id,
            uuid=rework_order_uuid,
            deleted_at__isnull=True
        )
        if not rework_order:
            raise NotFoundError(f"返工单不存在: {rework_order_uuid}")
        resp = ReworkOrderResponse.model_validate(rework_order)
        from apps.kuaizhizao.services.document_lifecycle_service import get_rework_order_lifecycle
        resp.lifecycle = get_rework_order_lifecycle(rework_order)
        await self._enrich_rework_order_response(tenant_id, resp, rework_order)
        if rework_order.original_work_order_id:
            code_map = await self._load_original_work_order_code_map(
                tenant_id, [rework_order.original_work_order_id]
            )
            self._attach_original_work_order_code(
                resp, code_map, rework_order.original_work_order_id
            )
        return resp

    async def list_rework_orders(
        self,
        tenant_id: int,
        current_user: Optional[User] = None,
        skip: int = 0,
        limit: int = 100,
        code: Optional[str] = None,
        original_work_order_id: Optional[int] = None,
        original_work_order_code: Optional[str] = None,
        product_name: Optional[str] = None,
        status: Optional[str] = None,
        rework_type: Optional[str] = None,
        business_type: Optional[str] = None,
        product_line_code: Optional[str] = None,
        keyword: Optional[str] = None,
        planned_start_from: Optional[date] = None,
        planned_start_to: Optional[date] = None,
        created_start_date: Optional[date] = None,
        created_end_date: Optional[date] = None,
        created_by: Optional[int] = None,
        product_code: Optional[str] = None,
        quantity_min: Optional[Decimal] = None,
        quantity_max: Optional[Decimal] = None,
        need_warehouse_in: Optional[bool] = None,
        assigned_worker_id: Optional[int] = None,
        order_by: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        获取返工单列表

        Args:
            tenant_id: 组织ID
            skip: 跳过数量
            limit: 限制数量
            code: 返工单编码（模糊搜索）
            original_work_order_id: 原工单ID
            product_name: 产品名称（模糊搜索）
            status: 返工单状态
            rework_type: 返工类型
            assigned_worker_id: 指派给我（含班组成员）

        Returns:
            List[ReworkOrderListResponse]: 返工单列表
        """
        query = ReworkOrder.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True
        )
        from apps.kuaizhizao.services.kuaizhizao_data_scope import apply_kuaizhizao_list_scope

        query = await apply_kuaizhizao_list_scope(
            query,
            tenant_id=tenant_id,
            current_user=current_user,
            resource="kuaizhizao:rework-order",
        )
        if assigned_worker_id is not None:
            try:
                awid = int(assigned_worker_id)
            except (TypeError, ValueError):
                awid = 0
            if awid > 0:
                assigned_ids = await _rework_order_ids_assigned_to_worker(tenant_id, awid)
                if not assigned_ids:
                    return {"data": [], "total": 0, "success": True}
                query = query.filter(id__in=list(assigned_ids))

        # 应用过滤条件
        kw = (keyword or "").strip()
        if kw:
            query = query.filter(
                Q(code__icontains=kw)
                | Q(product_name__icontains=kw)
                | Q(product_code__icontains=kw)
            )
        c = (code or "").strip()
        if c:
            query = query.filter(code__icontains=c)
        if original_work_order_id:
            query = query.filter(original_work_order_id=original_work_order_id)
        owc = (original_work_order_code or "").strip()
        if owc:
            matching_ids = await WorkOrder.filter(
                tenant_id=tenant_id,
                deleted_at__isnull=True,
                code__icontains=owc,
            ).values_list("id", flat=True)
            query = query.filter(original_work_order_id__in=list(matching_ids))
        pn = (product_name or "").strip()
        if pn:
            query = query.filter(product_name__icontains=pn)
        if status:
            query = query.filter(status=status)
        if rework_type:
            query = query.filter(rework_type=rework_type)
        bt = (business_type or "").strip().lower()
        if bt:
            if bt not in REWORK_BUSINESS_TYPES:
                raise ValidationError(f"非法返工业务类型: {bt}")
            query = query.filter(business_type=bt)
        plc = (product_line_code or "").strip()
        if plc:
            query = query.filter(product_line_code=plc)
        if planned_start_from is not None:
            query = query.filter(planned_start_date__gte=planned_start_from)
        if planned_start_to is not None:
            query = query.filter(planned_start_date__lte=planned_start_to)
        if created_start_date is not None:
            query = query.filter(created_at__gte=datetime.combine(created_start_date, time.min))
        if created_end_date is not None:
            query = query.filter(created_at__lte=datetime.combine(created_end_date, time.max))
        if created_by is not None:
            try:
                cb = int(created_by)
            except (TypeError, ValueError):
                cb = 0
            if cb > 0:
                query = query.filter(created_by=cb)
        pc = (product_code or "").strip()
        if pc:
            query = query.filter(product_code__icontains=pc)
        if quantity_min is not None:
            query = query.filter(quantity__gte=quantity_min)
        if quantity_max is not None:
            query = query.filter(quantity__lte=quantity_max)
        if need_warehouse_in is not None:
            query = query.filter(need_warehouse_in=bool(need_warehouse_in))

        total = await query.count()
        order_clause = order_by if order_by else "-created_at"
        rework_orders = await query.offset(skip).limit(limit).order_by(order_clause)
        from apps.kuaizhizao.services.document_lifecycle_service import get_rework_order_lifecycle
        original_ids = [
            ro.original_work_order_id for ro in rework_orders if ro.original_work_order_id
        ]
        code_map = await self._load_original_work_order_code_map(tenant_id, original_ids)
        start_op_ids = [
            int(ro.start_work_order_operation_id)
            for ro in rework_orders
            if ro.start_work_order_operation_id
        ]
        start_op_map: dict[int, WorkOrderOperation] = {}
        if start_op_ids:
            start_ops = await WorkOrderOperation.filter(
                tenant_id=tenant_id,
                id__in=list(dict.fromkeys(start_op_ids)),
                deleted_at__isnull=True,
            ).all()
            start_op_map = {int(op.id): op for op in start_ops if op.id is not None}
        result = []
        for ro in rework_orders:
            resp = ReworkOrderListResponse.model_validate(ro)
            resp.lifecycle = get_rework_order_lifecycle(ro)
            await self._enrich_rework_order_response(tenant_id, resp, ro)
            self._attach_original_work_order_code(resp, code_map, ro.original_work_order_id)
            start_id = ro.start_work_order_operation_id
            if start_id:
                start_op = start_op_map.get(int(start_id))
                if start_op:
                    resp.start_operation_code = start_op.operation_code
                    resp.start_operation_name = start_op.operation_name
            result.append(resp)
        return {
            "data": [r.model_dump() for r in result],
            "total": total,
            "success": True,
        }

    async def validate_material_req_required_at(
        self, tenant_id: int, rework_order_id: int
    ) -> None:
        """会签型返工：物料需求行须全部填写到位时间（采购节点）。"""
        mats = await ReworkOrderMaterialReq.filter(
            tenant_id=tenant_id,
            rework_order_id=rework_order_id,
            deleted_at__isnull=True,
        ).all()
        if not mats:
            raise ValidationError("会签型返工须先维护物料需求行，并由采购填写物料到位时间")
        missing = [m for m in mats if not m.required_at]
        if missing:
            codes = ", ".join(
                (m.material_code or m.material_name or str(m.line_no)) for m in missing[:5]
            )
            suffix = f" 等 {len(missing)} 行" if len(missing) > 5 else ""
            raise ValidationError(f"采购会签须填写物料分项到位时间：{codes}{suffix}")

    async def validate_signoff_commit_readiness(
        self, tenant_id: int, rework_order_id: int, rework_order: Any
    ) -> None:
        """会签型发起人「提交」：仅头表必填；制造排位/报废/采购到位在各部门工作台填报后再校验。"""
        bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
        if not is_signoff_rework_business(bt):
            return
        if not str(getattr(rework_order, "rework_reason", None) or "").strip():
            raise ValidationError("提交前须填写返工原因")

    async def validate_ie_position_scrap_readiness(
        self, tenant_id: int, rework_order_id: int, rework_order: Any
    ) -> None:
        """IE 节点办结：返工排位策划与报废确认。"""
        plan_count = await ReworkOrderPositionPlan.filter(
            tenant_id=tenant_id,
            rework_order_id=rework_order_id,
            deleted_at__isnull=True,
        ).count()
        if plan_count < 1:
            raise ValidationError("须至少填写一行返工排位策划")
        scrap_count = await ReworkOrderScrapLine.filter(
            tenant_id=tenant_id,
            rework_order_id=rework_order_id,
            deleted_at__isnull=True,
        ).count()
        if not bool(getattr(rework_order, "no_scrap_confirmed", False)) and scrap_count < 1:
            raise ValidationError("须勾选「无报废确认」或至少填写一行报废明细")

    async def validate_signoff_submit_readiness(
        self, tenant_id: int, rework_order_id: int, rework_order: Any
    ) -> None:
        """会签型「提交审核」前：A-B 研发差异、排位策划、报废确认。"""
        bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
        if not is_signoff_rework_business(bt):
            return
        path_type = self._rework_path_type_from_payload(
            getattr(rework_order, "extension_payload", None)
        )
        if path_type == "ab":
            payload = getattr(rework_order, "extension_payload", None) or {}
            if not isinstance(payload, dict):
                payload = {}
            required_rd_keys = ("target_product_code", "rd_material_diff")
            blank = [k for k in required_rd_keys if not str(payload.get(k) or "").strip()]
            if blank:
                raise ValidationError("A-B 返工须填写目标型号与研发料号差异说明")
        await self.validate_ie_position_scrap_readiness(tenant_id, rework_order_id, rework_order)

    async def update_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        rework_order_data: ReworkOrderUpdate,
        updated_by: int
    ) -> ReworkOrderResponse:
        """
        更新返工单

        Args:
            tenant_id: 组织ID
            rework_order_id: 返工单ID
            rework_order_data: 返工单更新数据
            updated_by: 更新人ID

        Returns:
            ReworkOrderResponse: 更新后的返工单信息

        Raises:
            NotFoundError: 返工单不存在
            ValidationError: 数据验证失败
        """
        async with in_transaction():
            # 获取返工单
            rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)

            user_info = await self.get_user_info(updated_by)

            update_data = rework_order_data.model_dump(exclude_unset=True)
            update_data.pop("status", None)
            material_reqs = update_data.pop("material_reqs", None)
            scrap_lines = update_data.pop("scrap_lines", None)
            position_plans = update_data.pop("position_plans", None)
            predefined_operation_ids = update_data.pop("predefined_operation_ids", None)

            review = str(getattr(rework_order, "review_status", None) or "").strip()
            if rework_order.status == "draft" and review in (
                "待审核",
                "pending",
                "pending_review",
                "pending_approval",
            ):
                if (
                    scrap_lines is not None
                    or position_plans is not None
                    or predefined_operation_ids is not None
                    or update_data
                ):
                    raise BusinessLogicError("会签审核中仅允许更新物料需求到位时间")
                if material_reqs is not None:
                    await self._replace_child_lines(
                        tenant_id,
                        rework_order_id,
                        material_reqs=material_reqs,
                        actor_id=updated_by,
                        actor_name=user_info["name"],
                    )
                return await self.get_rework_order_by_id(tenant_id, rework_order_id)

            from apps.kuaizhizao.constants import is_submitted_status

            bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
            # 与 capabilities 一致：部门链进行中（含领导已通过后）允许本节点填报
            signoff_fill = (
                rework_order.status == "draft"
                and is_signoff_rework_business(bt)
                and _signoff_flow_active(rework_order)
            )
            if signoff_fill:
                frozen_keys = frozenset(
                    {
                        "code",
                        "product_id",
                        "product_code",
                        "product_name",
                        "quantity",
                        "rework_type",
                        "business_type",
                        "product_line_code",
                        "original_work_order_id",
                        "original_work_order_uuid",
                    }
                )
                blocked = [k for k in update_data if k in frozen_keys]
                if blocked:
                    raise BusinessLogicError("已提交后会签填报期不可修改单号、产品与数量等发起信息")
            elif rework_order.status != "draft":
                raise BusinessLogicError("仅草稿态返工单允许修改")
            elif is_submitted_status(review) or review not in (
                "",
                "草稿",
                "draft",
                "DRAFT",
                "已驳回",
                "审核驳回",
                "rejected",
                "REJECTED",
            ):
                raise BusinessLogicError("已提交或审核中的返工单不可修改，请先撤销提交或撤回审核")

            if "business_type" in update_data:
                bt = str(update_data.get("business_type") or "").strip().lower()
                if bt not in REWORK_BUSINESS_TYPES:
                    raise ValidationError(f"非法返工业务类型: {bt}")
                update_data["business_type"] = bt
            next_bt = (
                update_data.get("business_type")
                or rework_order.business_type
                or REWORK_BUSINESS_TYPE_DEFAULT
            )
            next_bt = str(next_bt).strip().lower()
            next_verify_month = (
                update_data["verify_month"]
                if "verify_month" in update_data
                else rework_order.verify_month
            )
            if next_bt == REWORK_BUSINESS_INVENTORY_VERIFY:
                vm = (str(next_verify_month or "").strip())
                if len(vm) != 7 or vm[4] != "-":
                    raise ValidationError("库存验证返工单须填写验证月份（YYYY-MM）")
            if "product_line_code" in update_data:
                plc = update_data.get("product_line_code")
                update_data["product_line_code"] = (str(plc).strip() if plc else None) or None
            update_data["updated_by"] = updated_by
            update_data["updated_by_name"] = user_info["name"]

            if update_data:
                await ReworkOrder.filter(
                    tenant_id=tenant_id,
                    id=rework_order_id
                ).update(**update_data)

            if material_reqs is not None or scrap_lines is not None or position_plans is not None:
                await self._replace_child_lines(
                    tenant_id,
                    rework_order_id,
                    material_reqs=material_reqs,
                    scrap_lines=scrap_lines,
                    position_plans=position_plans,
                    actor_id=updated_by,
                    actor_name=user_info["name"],
                )

            next_bt = str(
                update_data.get("business_type")
                or getattr(rework_order, "business_type", None)
                or REWORK_BUSINESS_TYPE_DEFAULT
            ).strip().lower()
            if is_signoff_rework_business(next_bt):
                path_type = self._rework_path_type_from_payload(
                    update_data.get("extension_payload")
                    if "extension_payload" in update_data
                    else getattr(rework_order, "extension_payload", None)
                )
                await self._seed_default_signoffs(
                    tenant_id,
                    rework_order_id,
                    actor_id=updated_by,
                    actor_name=user_info["name"],
                    rework_path_type=path_type,
                )

            if "start_work_order_operation_id" in update_data or predefined_operation_ids is not None:
                start_id = update_data.get("start_work_order_operation_id") or rework_order.start_work_order_operation_id
                routing_mode = update_data.get("routing_mode") or rework_order.routing_mode
                predefined_ids = predefined_operation_ids
                if rework_order.original_work_order_id and start_id is not None:
                    if predefined_ids:
                        await self._validate_rework_operation_ids(
                            tenant_id,
                            rework_order.original_work_order_id,
                            predefined_ids,
                        )
                    else:
                        await self._validate_rework_operation_ids(
                            tenant_id,
                            rework_order.original_work_order_id,
                            [start_id],
                        )
                    await self._sync_start_operation_link(
                        tenant_id,
                        rework_order_id,
                        start_id,
                        routing_mode=routing_mode,
                        predefined_operation_ids=predefined_ids,
                        quantity=update_data.get("quantity", rework_order.quantity),
                    )

            # 返回更新后的返工单
            updated_rework_order = await self.get_rework_order_by_id(tenant_id, rework_order_id)
            refreshed = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
            from apps.kuaizhizao.services.inventory_verify_reminder_service import (
                InventoryVerifyReminderService,
            )

            await InventoryVerifyReminderService.sync_after_order_saved(tenant_id, refreshed)
            return updated_rework_order

    async def delete_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int
    ) -> bool:
        """
        删除返工单（软删除）

        Args:
            tenant_id: 组织ID
            rework_order_id: 返工单ID

        Returns:
            bool: 删除是否成功

        Raises:
            NotFoundError: 返工单不存在
            BusinessLogicError: 已完成的返工单不允许删除
        """
        async with in_transaction():
            # 获取返工单
            rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)

            if rework_order.status not in ("draft", "cancelled"):
                if rework_order.status == "released":
                    has_reports = await ReportingRecord.filter(
                        tenant_id=tenant_id,
                        rework_order_id=rework_order_id,
                        deleted_at__isnull=True,
                    ).exists()
                    if has_reports:
                        raise BusinessLogicError("已有报工记录的返工单不允许删除")
                elif rework_order.status not in TERMINAL_REWORK_ORDER_STATUSES:
                    raise BusinessLogicError("当前状态的返工单不允许删除")

            # 软删除
            await ReworkOrder.filter(
                tenant_id=tenant_id,
                id=rework_order_id
            ).update(deleted_at=resolve_business_datetime())

            return True

    async def _get_rework_reporting_summary(
        self,
        tenant_id: int,
        rework_order: ReworkOrder,
    ) -> tuple[bool, Decimal, Decimal]:
        reports = await ReportingRecord.filter(
            tenant_id=tenant_id,
            rework_order_id=rework_order.id,
            deleted_at__isnull=True,
            status__in=["draft", "approved"],
        ).all()
        has_start_report = any(
            r.operation_id == rework_order.start_work_order_operation_id for r in reports
        )
        total_qualified = sum(
            Decimal(str(r.qualified_quantity or 0))
            for r in reports
            if r.status == "approved"
        )

        remaining = max(Decimal("0"), Decimal(str(rework_order.quantity or 0)) - total_qualified)
        return has_start_report, total_qualified, remaining

    async def get_rework_reporting_options(
        self,
        tenant_id: int,
        rework_order_id: int,
    ) -> ReworkReportingOptionsResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        ctx = await compute_capability_context(tenant_id, rework_order)
        caps = derive_rework_order_capabilities(rework_order, **capability_kwargs_from_context(ctx))
        from apps.kuaizhizao.services.document_action_policy.rework_order import assert_rework_order_capability
        assert_rework_order_capability(rework_order, "execute", caps)

        if not rework_order.original_work_order_id:
            raise BusinessLogicError("返工单未关联原工单，无法报工")

        current_link = ctx["current_link"]
        if not current_link and rework_order.status == "released" and ctx["links"]:
            # 下达后指针偶发丢失时，按起始工序行自愈激活
            start_link = ctx["links"][0]
            actor_id = int(rework_order.updated_by or rework_order.created_by or 0)
            actor_name = (
                rework_order.updated_by_name
                or rework_order.created_by_name
                or ""
            )
            await activate_operation_link(
                tenant_id,
                rework_order,
                start_link,
                input_quantity=_dec(rework_order.quantity),
                actor_id=actor_id,
                actor_name=actor_name,
            )
            ctx = await compute_capability_context(tenant_id, rework_order)
            current_link = ctx["current_link"]
        if not current_link:
            if ctx.get("awaiting_route_decision"):
                raise BusinessLogicError("当前工序已完成，请选择下一工序或申请完修")
            raise BusinessLogicError("当前无激活工序，请先下达或选择下一工序")

        ops = await WorkOrderOperation.filter(
            tenant_id=tenant_id,
            work_order_id=rework_order.original_work_order_id,
            deleted_at__isnull=True,
        ).order_by("sequence", "id").all()

        reports = await ReportingRecord.filter(
            tenant_id=tenant_id,
            rework_order_id=rework_order_id,
            deleted_at__isnull=True,
            status__in=["draft", "approved"],
        ).all()
        reported_by_op: dict[int, Decimal] = {}
        qualified_by_op: dict[int, Decimal] = {}
        for record in reports:
            op_id = record.operation_id
            reported_by_op[op_id] = reported_by_op.get(op_id, Decimal("0")) + _dec(record.reported_quantity)
            if record.status == "approved":
                qualified_by_op[op_id] = qualified_by_op.get(op_id, Decimal("0")) + _dec(record.qualified_quantity)


        await sync_link_quantities_from_reports(tenant_id, current_link)
        remaining = max(Decimal("0"), _dec(current_link.input_quantity) - _dec(current_link.qualified_quantity))
        current_op = next((op for op in ops if op.id == current_link.work_order_operation_id), None)
        start_op_id = rework_order.start_work_order_operation_id
        start_op = next((op for op in ops if op.id == start_op_id), None) if start_op_id else None
        if start_op_id and start_op is None:
            start_op = await WorkOrderOperation.get_or_none(
                tenant_id=tenant_id,
                id=start_op_id,
                deleted_at__isnull=True,
            )

        operation_items: List[ReworkReportingOptionItem] = []
        for op in ops:
            if op.id is None:
                continue
            selectable = op.id == current_link.work_order_operation_id
            operation_items.append(
                ReworkReportingOptionItem(
                    work_order_operation_id=op.id,
                    operation_code=op.operation_code,
                    operation_name=op.operation_name,
                    sequence=op.sequence,
                    is_start_operation=op.id == rework_order.start_work_order_operation_id,
                    is_current_operation=selectable,
                    reported_quantity=reported_by_op.get(op.id, Decimal("0")),
                    qualified_quantity=qualified_by_op.get(op.id, Decimal("0")),
                    selectable=selectable,
                )
            )

        start_name = None
        if start_op:
            start_name = start_op.operation_name or None

        return ReworkReportingOptionsResponse(
            rework_order_id=rework_order.id,
            rework_order_code=rework_order.code,
            routing_mode=rework_order.routing_mode,
            rework_quantity=rework_order.quantity,
            start_work_order_operation_id=start_op_id,
            start_operation_name=start_name,
            current_work_order_operation_id=current_link.work_order_operation_id,
            current_operation_name=current_op.operation_name if current_op else None,
            remaining_input_quantity=remaining,
            total_qualified_quantity=_dec(current_link.qualified_quantity),
            operations=operation_items,
        )

    async def create_rework_reporting(
        self,
        tenant_id: int,
        rework_order_id: int,
        reporting_data: ReworkReportingCreate,
        reported_by: int,
        client_channel: Optional[str] = None,
        *,
        allow_proxy_report: bool = False,
    ) -> ReportingRecordResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        ctx = await compute_capability_context(tenant_id, rework_order)
        caps = derive_rework_order_capabilities(rework_order, **capability_kwargs_from_context(ctx))
        from apps.kuaizhizao.services.document_action_policy.rework_order import assert_rework_order_capability
        assert_rework_order_capability(rework_order, "execute", caps)

        current_link = ctx["current_link"]
        if not current_link:
            if ctx.get("awaiting_route_decision"):
                raise BusinessLogicError("当前工序已完成，请选择下一工序或申请完修")
            raise BusinessLogicError("当前无激活工序，无法报工")
        if reporting_data.work_order_operation_id != current_link.work_order_operation_id:
            raise BusinessLogicError("报工必须落在当前激活工序上")

        await self._assert_rework_reporter_allowed(
            tenant_id,
            current_link,
            worker_id=int(reporting_data.worker_id),
            reported_by=int(reported_by),
            allow_proxy_report=allow_proxy_report,
        )

        work_order = await WorkOrder.get_or_none(
            tenant_id=tenant_id,
            id=rework_order.original_work_order_id,
            deleted_at__isnull=True,
        )
        if not work_order:
            raise NotFoundError(f"原工单不存在: {rework_order.original_work_order_id}")

        work_order_operation = await WorkOrderOperation.get_or_none(
            tenant_id=tenant_id,
            id=reporting_data.work_order_operation_id,
            work_order_id=rework_order.original_work_order_id,
            deleted_at__isnull=True,
        )
        if not work_order_operation:
            raise ValidationError("所选工序不属于原工单或不存在")

        await sync_link_quantities_from_reports(tenant_id, current_link)
        reported_qty = _dec(reporting_data.reported_quantity)
        qualified_qty = _dec(reporting_data.qualified_quantity)
        unqualified_qty = _dec(reporting_data.unqualified_quantity)
        if reported_qty <= 0:
            raise ValidationError("报工数量必须大于 0")
        if qualified_qty + unqualified_qty != reported_qty:
            raise ValidationError("合格数量 + 不合格数量必须等于报工数量")
        remaining = max(Decimal("0"), _dec(current_link.input_quantity) - _dec(current_link.qualified_quantity))
        if qualified_qty > remaining:
            raise BusinessLogicError(f"当前工序合格数量不能超过剩余投入数量（{remaining}）")

        wh = _dec(reporting_data.work_hours)
        if wh < 0:
            raise ValidationError("报工工时不能为负数")

        user_info = await self.get_user_info(reported_by)
        recorder_name = user_info.get("name")

        reporting_audit_required = await self.business_config_service.check_audit_required(
            tenant_id, "reporting_record"
        )
        biz_config = await self.business_config_service.get_business_config(tenant_id)
        reporting_params = biz_config.get("parameters", {}).get("reporting", {})
        auto_approve = reporting_params.get("auto_approve", False)
        should_auto_approve = (not reporting_audit_required) or bool(auto_approve)

        status = "draft"
        review_status = "草稿"
        approved_at = None
        approved_by = None
        approved_by_name = None
        if should_auto_approve:
            status = "approved"
            review_status = "审核通过"
            approved_at = resolve_business_datetime()
            approved_by = reported_by
            approved_by_name = recorder_name or reporting_data.worker_name

        async with in_transaction():
            # WorkOrder.name 可为 null；ReportingRecord.work_order_name 非空，须有展示名
            trusted_work_order_name = (
                (work_order.name or "").strip()
                or (work_order.product_name or "").strip()
                or (work_order.code or "").strip()
                or f"WO-{work_order.id}"
            )
            from core.utils.client_channel import normalize_client_channel, resolve_report_mode

            channel_code = normalize_client_channel(client_channel)
            report_mode = resolve_report_mode(
                team_id=None,
                worker_id=reporting_data.worker_id,
                recorded_by=reported_by,
            )
            reporting_record = await ReportingRecord.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                work_order_id=work_order.id,
                rework_order_id=rework_order.id,
                rework_order_operation_id=current_link.id,
                work_order_code=work_order.code or f"WO-{work_order.id}",
                work_order_name=trusted_work_order_name,
                operation_id=work_order_operation.id,
                operation_code=work_order_operation.operation_code,
                operation_name=work_order_operation.operation_name,
                worker_id=reporting_data.worker_id,
                worker_name=reporting_data.worker_name,
                recorded_by=int(reported_by),
                recorded_by_name=recorder_name,
                client_channel=channel_code,
                report_mode=report_mode,
                reported_quantity=reported_qty,
                qualified_quantity=qualified_qty,
                unqualified_quantity=unqualified_qty,
                work_hours=wh,
                status=status,
                review_status=review_status,
                reported_at=reporting_data.reported_at,
                remarks=reporting_data.remarks,
                approved_at=approved_at,
                approved_by=approved_by,
                approved_by_name=approved_by_name,
            )


            if status == "approved":
                await after_rework_report_approved(
                    tenant_id,
                    rework_order.id,
                    current_link.id,
                    actor_id=reported_by,
                    actor_name=recorder_name or "",
                )
            elif rework_order.status == "released":
                rework_order.status = "in_progress"
                rework_order.actual_start_date = rework_order.actual_start_date or resolve_business_datetime()
                rework_order.updated_by = reported_by
                rework_order.updated_by_name = recorder_name
                await rework_order.save()

        return ReportingRecordResponse.model_validate(reporting_record)

    async def release_rework_order(self, tenant_id: int, rework_order_id: int, released_by: int) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(released_by)
        await release_rework_order(
            tenant_id,
            rework_order,
            released_by=released_by,
            released_by_name=user_info["name"],
            get_user_info=self.get_user_info,
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def commit_rework_order(
        self, tenant_id: int, rework_order_id: int, submitted_by: int
    ) -> ReworkOrderResponse:
        """会签型：草稿/已驳回 → 已提交。页面「提交」走此方法。"""
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        if is_signoff_rework_business(getattr(rework_order, "business_type", None)):
            from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator

            orchestrator = ReworkSignoffOrchestrator(self)
            already_submitted = is_submitted_status(rework_order.review_status)
            has_flow = bool(orchestrator._flow(rework_order))
            if already_submitted and has_flow:
                return await self.get_rework_order_by_id(tenant_id, rework_order_id)
            # 早先的提交只把审核态写成已提交，没有建部门链。业务态仍是草稿时，这次提交补上链条。
            chain_not_started = (
                already_submitted
                and not has_flow
                and str(rework_order.status or "").strip() == "draft"
            )
            if not chain_not_started:
                assert_rework_order_capability(rework_order, "submit")
            await orchestrator.start(tenant_id, rework_order, submitted_by)
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)
        if is_submitted_status(rework_order.review_status):
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)
        assert_rework_order_capability(rework_order, "submit")
        await self.validate_signoff_commit_readiness(tenant_id, rework_order_id, rework_order)
        user_info = await self.get_user_info(submitted_by)
        rework_order.review_status = DocumentStatus.SUBMITTED
        rework_order.updated_by = submitted_by
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def _pending_signoff_node_from_instance(self, tenant_id: int, order_id: int) -> Optional[str]:
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        inst = await ApprovalInstanceService.get_instance_by_entity(
            tenant_id=tenant_id,
            entity_type="rework_order",
            entity_id=order_id,
        )
        if not inst:
            return None
        data = inst.data if isinstance(inst.data, dict) else {}
        key = str(data.get("signoff_node_key") or "").strip()
        return key or None

    async def try_gate_signoff_node_approval(
        self,
        tenant_id: int,
        order: Any,
        node_key: str,
        actor_id: int,
        *,
        notes: Optional[str] = None,
    ) -> bool:
        """
        节点办结前审批门禁。返回 True 表示已挂起（待审或刚发起），不得继续推进。
        """
        from apps.kuaizhizao.constants.rework_business_types import is_signoff_rework_business
        from core.services.approval.audit_binding_service import AuditBindingService
        from core.services.approval.audit_flow_guard import get_approval_gate_status

        code = str(node_key or "").strip()
        if not code or code in SIGNOFF_AUDIT_SKIP_DEPT_CODES:
            return False
        if not is_signoff_rework_business(getattr(order, "business_type", None)):
            return False

        audit_key = signoff_audit_node_key(code)
        if not await AuditBindingService.is_audit_enabled(tenant_id, audit_key):
            return False

        gate = await get_approval_gate_status(
            tenant_id=tenant_id,
            entity_type="rework_order",
            entity_id=int(order.id),
        )
        inst_node = await self._pending_signoff_node_from_instance(tenant_id, int(order.id))
        if gate.get("has_pending_flow") and inst_node == code:
            raise BusinessLogicError("本节点审批进行中，请待审批人在待办或本页审批通过后再办结")
        if gate.get("flow_completed_approved") and inst_node == code:
            return False

        await self._start_signoff_node_approval(
            tenant_id,
            order,
            code,
            actor_id,
            notes=notes,
            audit_node_key=audit_key,
        )
        return True

    async def _start_signoff_node_approval(
        self,
        tenant_id: int,
        order: Any,
        node_key: str,
        actor_id: int,
        *,
        notes: Optional[str],
        audit_node_key: str,
    ) -> None:
        from apps.kuaizhizao.constants.rework_signoff_chain import node_label
        from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator
        from core.services.approval.approval_instance_service import ApprovalInstanceService
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        path = ReworkSignoffOrchestrator(self)._path(order)
        ver = ReworkSignoffOrchestrator(self)._chain_version(order)
        node_name = node_label(path, node_key, chain_version=ver)
        user_info = await self.get_user_info(actor_id)
        payload = getattr(order, "extension_payload", None) or {}
        if not isinstance(payload, dict):
            payload = {}
        flow = dict(payload.get(SIGNOFF_FLOW_KEY) or {})
        flow["approval_pending_node"] = node_key
        if notes:
            flow["approval_submit_notes"] = notes
        payload[SIGNOFF_FLOW_KEY] = flow
        order.extension_payload = payload

        title = f"返工单 {order.code} · {node_name}"
        content = notes or str(getattr(order, "rework_reason", None) or order.code)
        instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=actor_id,
            node_key=audit_node_key,
            entity_type="rework_order",
            entity_id=int(order.id),
            entity_uuid=str(order.uuid),
            title=title,
            content=content,
            send_notification=True,
            extra_data={"signoff_node_key": node_key, "signoff_node_name": node_name},
        )
        if instance is None:
            raise ValidationError(
                f"节点「{node_name}」审核已开启但未绑定审批流程，"
                f"请在配置中心为 {audit_node_key} 配置并启用流程"
            )
        order.review_status = "待审核"
        order.updated_by = actor_id
        order.updated_by_name = user_info["name"]
        await order.save()
        if approval_instance_finished_on_submit(instance):
            await self.approve_rework_order(tenant_id, int(order.id), actor_id)

    async def complete_signoff_node(
        self, tenant_id: int, rework_order_id: int, actor_id: int, notes: Optional[str] = None
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator

        order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        await ReworkSignoffOrchestrator(self).complete(tenant_id, order, actor_id, notes)
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def return_signoff_node(
        self, tenant_id: int, rework_order_id: int, actor_id: int, notes: str
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator

        order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        await ReworkSignoffOrchestrator(self).return_node(tenant_id, order, actor_id, notes)
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def assign_signoff_node(
        self, tenant_id: int, rework_order_id: int, dept_code: str, user_id: int, actor_id: int
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator

        order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        await ReworkSignoffOrchestrator(self).assign(tenant_id, order, dept_code, user_id, actor_id)
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def save_signoff_section(
        self,
        tenant_id: int,
        rework_order_id: int,
        node_key: str,
        sub_section_key: str,
        actor_id: int,
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator

        order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        await ReworkSignoffOrchestrator(self).mark_section_done(
            tenant_id, order, node_key, sub_section_key, actor_id
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def submit_rework_order_for_review(
        self, tenant_id: int, rework_order_id: int, submitted_by: int
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.constants import is_submitted_status

        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        if str(rework_order.status or "").strip() != "draft" or not is_submitted_status(
            rework_order.review_status
        ):
            raise BusinessLogicError("请先提交返工单，再提交审核")
        return await self._enter_rework_order_review(
            tenant_id, rework_order_id, submitted_by, rework_order
        )

    async def submit_rework_order(
        self, tenant_id: int, rework_order_id: int, submitted_by: int
    ) -> ReworkOrderResponse:
        """内部一键：草稿直接进入待审核或免审通过。页面提交走 commit。"""
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        if rework_order.status != "draft":
            raise BusinessLogicError("仅草稿可提交审核")
        bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
        if not is_signoff_rework_business(bt):
            raise BusinessLogicError("仅会签型/库存验证返工单需要提交审核；简化执行请直接下达")
        await self.validate_signoff_submit_readiness(tenant_id, rework_order_id, rework_order)
        return await self._enter_rework_order_review(
            tenant_id, rework_order_id, submitted_by, rework_order
        )

    async def _enter_rework_order_review(
        self,
        tenant_id: int,
        rework_order_id: int,
        submitted_by: int,
        rework_order: Any,
    ) -> ReworkOrderResponse:
        from core.services.approval.approval_instance_service import ApprovalInstanceService
        from core.services.approval.audit_binding_service import AuditBindingService

        review = str(rework_order.review_status or "").strip()
        if review == "待审核":
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)

        bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
        user_info = await self.get_user_info(submitted_by)
        await self._seed_default_signoffs(
            tenant_id,
            rework_order_id,
            actor_id=submitted_by,
            actor_name=user_info["name"],
            rework_path_type=self._rework_path_type_from_payload(
                getattr(rework_order, "extension_payload", None)
            ),
        )

        approval_instance = None
        audit_node = rework_audit_node_key(bt)
        audit_enabled = await AuditBindingService.is_audit_enabled(tenant_id, audit_node)
        if not audit_enabled:
            rework_order.review_status = "已通过"
            rework_order.updated_by = submitted_by
            rework_order.updated_by_name = user_info["name"]
            await rework_order.save()
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)

        approval_instance = await ApprovalInstanceService.start_approval_for_node(
            tenant_id=tenant_id,
            user_id=submitted_by,
            node_key=audit_node,
            entity_type="rework_order",
            entity_id=rework_order.id,
            entity_uuid=str(rework_order.uuid),
            title=f"返工单会签 {rework_order.code}",
            content=rework_order.rework_reason or rework_order.code,
            business_type=bt,
            send_notification=True,
        )
        if approval_instance is None:
            raise ValidationError(
                f"审核已开启但未找到可用审批流程，请检查 {audit_node} 绑定"
            )
        rework_order.review_status = "待审核"
        rework_order.updated_by = submitted_by
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()
        from core.services.approval.audit_flow_guard import approval_instance_finished_on_submit

        if approval_instance_finished_on_submit(approval_instance):
            return await self.approve_rework_order(tenant_id, rework_order_id, submitted_by)
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def withdraw_rework_submit(
        self, tenant_id: int, rework_order_id: int, operator_id: int
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        assert_rework_order_capability(rework_order, "withdraw_submit")
        user_info = await self.get_user_info(operator_id)
        if is_submitted_status(rework_order.review_status):
            rework_order.review_status = "草稿"
            rework_order.updated_by = operator_id
            rework_order.updated_by_name = user_info["name"]
            await rework_order.save()
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)

        from core.services.approval.approval_instance_service import ApprovalInstanceService

        cancelled = await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="rework_order",
            entity_id=rework_order_id,
            operator_id=operator_id,
        )
        if not cancelled:
            raise BusinessLogicError("撤回失败：无法取消审批流程，请重试")
        payload = getattr(rework_order, "extension_payload", None) or {}
        if isinstance(payload, dict):
            flow = dict(payload.get(SIGNOFF_FLOW_KEY) or {})
            flow.pop("approval_pending_node", None)
            flow.pop("approval_submit_notes", None)
            payload[SIGNOFF_FLOW_KEY] = flow
            rework_order.extension_payload = payload
        rework_order.review_status = DocumentStatus.SUBMITTED
        rework_order.updated_by = operator_id
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def approve_rework_order(
        self, tenant_id: int, rework_order_id: int, actor_id: int
    ) -> ReworkOrderResponse:
        """会签通过后保持草稿业务态，review_status=已通过，可下达。"""
        from core.services.approval.audit_binding_service import AuditBindingService
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        assert_rework_order_capability(rework_order, "approve")
        bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
        signoff_node = await self._pending_signoff_node_from_instance(tenant_id, rework_order_id)
        if is_signoff_rework_business(bt) and signoff_node:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )
            from apps.kuaizhizao.services.rework_signoff_orchestrator import ReworkSignoffOrchestrator

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="rework_order",
                entity_id=rework_order_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="返工单会签节点",
                verb="审核",
            )
            user_info = await self.get_user_info(actor_id)
            flow = (getattr(rework_order, "extension_payload", None) or {}).get(SIGNOFF_FLOW_KEY) or {}
            notes = str(flow.get("approval_submit_notes") or "") if isinstance(flow, dict) else None
            orch = ReworkSignoffOrchestrator(self)
            await orch.advance_after_signoff_approval(
                tenant_id, rework_order, signoff_node, actor_id, notes=notes or None
            )
            rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
            rework_order.review_status = DocumentStatus.SUBMITTED.value
            rework_order.updated_by = actor_id
            rework_order.updated_by_name = user_info["name"]
            await rework_order.save()
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)

        audit_node = rework_audit_node_key(bt)
        if await AuditBindingService.is_audit_enabled(tenant_id, audit_node):
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="rework_order",
                entity_id=rework_order_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="返工单",
                verb="审核",
            )
        if is_signoff_rework_business(bt):
            await self.validate_material_req_required_at(tenant_id, rework_order_id)
        user_info = await self.get_user_info(actor_id)
        rework_order.status = "draft"
        rework_order.review_status = "已通过"
        rework_order.updated_by = actor_id
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def reject_rework_order(
        self, tenant_id: int, rework_order_id: int, actor_id: int
    ) -> ReworkOrderResponse:
        """会签驳回退回草稿。"""
        from core.services.approval.audit_binding_service import AuditBindingService
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        assert_rework_order_capability(rework_order, "reject")
        bt = str(getattr(rework_order, "business_type", None) or "").strip().lower()
        signoff_node = await self._pending_signoff_node_from_instance(tenant_id, rework_order_id)
        if is_signoff_rework_business(bt) and signoff_node:
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="rework_order",
                entity_id=rework_order_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="返工单会签节点",
                verb="驳回",
            )
            user_info = await self.get_user_info(actor_id)
            payload = getattr(rework_order, "extension_payload", None) or {}
            if not isinstance(payload, dict):
                payload = {}
            flow = dict(payload.get(SIGNOFF_FLOW_KEY) or {})
            flow.pop("approval_pending_node", None)
            flow.pop("approval_submit_notes", None)
            payload[SIGNOFF_FLOW_KEY] = flow
            rework_order.extension_payload = payload
            rework_order.status = "draft"
            rework_order.review_status = "已驳回"
            rework_order.updated_by = actor_id
            rework_order.updated_by_name = user_info["name"]
            await rework_order.save()
            return await self.get_rework_order_by_id(tenant_id, rework_order_id)

        audit_node = rework_audit_node_key(bt)
        if await AuditBindingService.is_audit_enabled(tenant_id, audit_node):
            from core.services.approval.audit_flow_guard import (
                assert_manual_approval_action_allowed,
                get_approval_gate_status,
            )

            gate = await get_approval_gate_status(
                tenant_id=tenant_id,
                entity_type="rework_order",
                entity_id=rework_order_id,
            )
            assert_manual_approval_action_allowed(
                gate,
                doc_label="返工单",
                verb="驳回",
            )
        user_info = await self.get_user_info(actor_id)
        rework_order.status = "draft"
        rework_order.review_status = "已驳回"
        rework_order.updated_by = actor_id
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def revoke_rework_approval(
        self, tenant_id: int, rework_order_id: int, operator_id: int
    ) -> ReworkOrderResponse:
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )
        from core.services.approval.approval_instance_service import ApprovalInstanceService

        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        assert_rework_order_capability(rework_order, "revoke_approval")
        await ApprovalInstanceService.cancel_approval(
            tenant_id=tenant_id,
            entity_type="rework_order",
            entity_id=rework_order_id,
            operator_id=operator_id,
        )
        user_info = await self.get_user_info(operator_id)
        rework_order.review_status = "草稿"
        rework_order.updated_by = operator_id
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def advance_rework_next_operation(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkAdvanceNextRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await advance_next_operation(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def request_rework_completion(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkRequestCompleteRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await request_completion(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def quality_release_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkQualityReleaseRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await quality_release(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def close_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkCloseRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await close_rework_order(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        refreshed = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        from apps.kuaizhizao.services.inventory_verify_reminder_service import (
            InventoryVerifyReminderService,
        )

        await InventoryVerifyReminderService.sync_after_terminal(
            tenant_id, refreshed, reason="库存验证已关闭"
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def finance_sign_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkFinanceSignRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await finance_sign_rework_order(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def pqc_check_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkPqcCheckRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        ctx = await compute_capability_context(tenant_id, rework_order)
        caps = derive_rework_order_capabilities(
            rework_order, **capability_kwargs_from_context(ctx)
        )
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        assert_rework_order_capability(rework_order, "pqc_check", caps)
        if (rework_order.business_type or "").strip() != REWORK_BUSINESS_INVENTORY_VERIFY:
            raise BusinessLogicError("仅库存验证返工单可核对 PQC 汇总")

        if request.pqc_summary is not None:
            rework_order.pqc_summary = (request.pqc_summary or "").strip() or None
        if request.pqc_summary_file_uuid is not None:
            rework_order.pqc_summary_file_uuid = (
                (request.pqc_summary_file_uuid or "").strip() or None
            )
        summary = (rework_order.pqc_summary or "").strip()
        if not summary:
            raise BusinessLogicError("请先填写 PQC 质量记录汇总")

        user_info = await self.get_user_info(actor_id)
        now = resolve_business_datetime()
        rework_order.pqc_checked_at = now
        rework_order.pqc_checked_by = actor_id
        rework_order.pqc_checked_by_name = user_info["name"]
        rework_order.updated_by = actor_id
        rework_order.updated_by_name = user_info["name"]
        await rework_order.save()

        from apps.kuaizhizao.services.kuaizhizao_business_notification import (
            ACTION_PQC_CHECKED,
            DOC_REWORK_ORDER,
            dispatch_kuaizhizao_notification,
        )

        await dispatch_kuaizhizao_notification(
            tenant_id,
            trigger_document=DOC_REWORK_ORDER,
            trigger_action=ACTION_PQC_CHECKED,
            variables={
                "verify_month": rework_order.verify_month or "—",
                "rework_code": rework_order.code or str(rework_order.id),
                "product_name": rework_order.product_name or "—",
                "pqc_checked_by_name": user_info["name"],
                "pqc_summary": summary[:500],
                "detail_path": (
                    f"/apps/kuaizhizao/production-execution/rework-orders?highlight={rework_order.id}"
                ),
            },
            context={"creator_user_id": rework_order.created_by},
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def oqc_notify_rework_order(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkOqcNotifyRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        ctx = await compute_capability_context(tenant_id, rework_order)
        caps = derive_rework_order_capabilities(
            rework_order, **capability_kwargs_from_context(ctx)
        )
        from apps.kuaizhizao.services.document_action_policy.rework_order import (
            assert_rework_order_capability,
        )

        assert_rework_order_capability(rework_order, "oqc_notify", caps)
        recipient_ids = [int(x) for x in (request.recipient_user_ids or []) if int(x) > 0]
        if not recipient_ids:
            raise ValidationError("请至少勾选一名通知接收人")

        from apps.kuaizhizao.services.kuaizhizao_business_notification import (
            ACTION_OQC_NOTIFIED,
            DOC_REWORK_ORDER,
            dispatch_kuaizhizao_notification,
        )

        summary = (rework_order.pqc_summary or "").strip() or "—"
        await dispatch_kuaizhizao_notification(
            tenant_id,
            trigger_document=DOC_REWORK_ORDER,
            trigger_action=ACTION_OQC_NOTIFIED,
            variables={
                "verify_month": rework_order.verify_month or "—",
                "rework_code": rework_order.code or str(rework_order.id),
                "product_name": rework_order.product_name or "—",
                "pqc_summary": summary[:500],
                "pqc_checked_by_name": rework_order.pqc_checked_by_name or "—",
                "remarks": (request.remarks or "").strip() or "—",
                "detail_path": (
                    f"/apps/kuaizhizao/production-execution/rework-orders?highlight={rework_order.id}"
                ),
            },
            context={
                "creator_user_id": rework_order.created_by,
                "form_notify_user_ids": recipient_ids,
            },
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def cancel_rework_order_flow(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkCancelRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await cancel_rework_order(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        refreshed = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        from apps.kuaizhizao.services.inventory_verify_reminder_service import (
            InventoryVerifyReminderService,
        )

        await InventoryVerifyReminderService.sync_after_terminal(
            tenant_id, refreshed, reason="库存验证已取消"
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def hold_rework_order_flow(
        self,
        tenant_id: int,
        rework_order_id: int,
        request: ReworkHoldRequest,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await hold_rework_order(
            tenant_id,
            rework_order,
            request,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    async def resume_rework_order_flow(
        self,
        tenant_id: int,
        rework_order_id: int,
        actor_id: int,
    ) -> ReworkOrderResponse:
        rework_order = await self.get_by_id(tenant_id, rework_order_id, raise_if_not_found=True)
        user_info = await self.get_user_info(actor_id)
        await resume_rework_order(
            tenant_id,
            rework_order,
            actor_id=actor_id,
            actor_name=user_info["name"],
        )
        return await self.get_rework_order_by_id(tenant_id, rework_order_id)

    @staticmethod
    async def on_rework_reporting_approved(
        tenant_id: int,
        reporting_record: ReportingRecord,
        approved_by: int,
        approved_by_name: str,
    ) -> None:
        if not reporting_record.rework_order_id or not reporting_record.rework_order_operation_id:
            return
        await after_rework_report_approved(
            tenant_id,
            reporting_record.rework_order_id,
            reporting_record.rework_order_operation_id,
            actor_id=approved_by,
            actor_name=approved_by_name,
        )
