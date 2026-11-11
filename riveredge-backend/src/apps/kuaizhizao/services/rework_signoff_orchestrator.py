"""会签返工编排（唯一流转真源）。

销售提交后按 A-A / A-B 固化节点顺序推进。
不复用 MES 下达/报工，也不按 form_sections 自由保存冒充办结。
"""

from __future__ import annotations

import uuid
from typing import Any, Optional

from loguru import logger

from apps.kuaizhizao.constants import DocumentStatus, is_submitted_status
from apps.kuaizhizao.constants.rework_business_types import is_signoff_rework_business
from apps.kuaizhizao.constants.rework_signoff_chain import (
    SIGNOFF_FLOW_KEY,
    chain_for_path,
    node_label,
)
from apps.kuaizhizao.models.rework_order_signoff import ReworkOrderSignoff
from core.utils.timezone_utils import resolve_business_datetime, today_site_str
from infra.exceptions.exceptions import BusinessLogicError, ValidationError


class ReworkSignoffOrchestrator:
    def __init__(self, service: Any) -> None:
        self.service = service

    def _payload(self, order: Any) -> dict:
        raw = getattr(order, "extension_payload", None) or {}
        return dict(raw) if isinstance(raw, dict) else {}

    def _flow(self, order: Any) -> dict:
        flow = self._payload(order).get(SIGNOFF_FLOW_KEY) or {}
        return dict(flow) if isinstance(flow, dict) else {}

    def _path(self, order: Any) -> str:
        payload = self._payload(order)
        path = str(payload.get("rework_path_type") or self._flow(order).get("path") or "aa").strip().lower()
        return "ab" if path == "ab" else "aa"

    async def start(self, tenant_id: int, order: Any, actor_id: int) -> None:
        """销售提交：签掉销售节点，当前节点落到下一部门，并通知办理人。"""
        if not is_signoff_rework_business(getattr(order, "business_type", None)):
            raise BusinessLogicError("仅会签型返工单走部门链")
        if not str(getattr(order, "product_line_code", None) or "").strip():
            raise ValidationError("会签型返工单须填写产品线码以生成 FR 单号")
        if not str(getattr(order, "rework_reason", None) or "").strip():
            raise ValidationError("提交前须填写返工原因")
        path = self._path(order)
        chain = chain_for_path(path)
        if len(chain) < 2:
            raise ValidationError("会签节点链未配置")
        user = await self.service.get_user_info(actor_id)
        now = resolve_business_datetime()
        # 唯一约束在 (tenant_id, rework_order_id, dept_code)，软删无法再建同部门行；重启链条须物理删除。
        await ReworkOrderSignoff.filter(
            tenant_id=tenant_id,
            rework_order_id=order.id,
        ).delete()
        for idx, (code, name) in enumerate(chain):
            signed = code == "sales"
            await ReworkOrderSignoff.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                rework_order_id=order.id,
                dept_code=code,
                dept_name=name,
                sort_order=idx,
                status="signed" if signed else "pending",
                result="agree" if signed else None,
                signer_id=actor_id if signed else None,
                signer_name=user["name"] if signed else None,
                signed_at=now if signed else None,
                created_by=actor_id,
                created_by_name=user["name"],
                updated_by=actor_id,
                updated_by_name=user["name"],
            )
        nxt = chain[1]
        payload = self._payload(order)
        payload["rework_path_type"] = path
        payload[SIGNOFF_FLOW_KEY] = {
            "path": path,
            "current_node_key": nxt[0],
            "current_node_name": nxt[1],
            "node_entered_at": today_site_str(),
            "assignees": {},
        }
        order.extension_payload = payload
        order.review_status = DocumentStatus.SUBMITTED.value
        order.updated_by = actor_id
        order.updated_by_name = user["name"]
        await order.save()
        await self._notify(tenant_id, order, nxt[0], nxt[1], actor_id)

    async def assign(self, tenant_id: int, order: Any, dept_code: str, user_id: int, actor_id: int) -> None:
        flow = self._flow(order)
        if not flow:
            raise BusinessLogicError("请先提交返工单，再指定节点办理人")
        code = str(dept_code or "").strip()
        if code not in {c for c, _ in chain_for_path(self._path(order))}:
            raise ValidationError("未知会签节点")
        assignees = dict(flow.get("assignees") or {})
        assignees[code] = int(user_id)
        flow["assignees"] = assignees
        payload = self._payload(order)
        payload[SIGNOFF_FLOW_KEY] = flow
        order.extension_payload = payload
        user = await self.service.get_user_info(actor_id)
        order.updated_by = actor_id
        order.updated_by_name = user["name"]
        await order.save()
        if flow.get("current_node_key") == code:
            await self._notify(tenant_id, order, code, node_label(self._path(order), code), actor_id)

    async def complete(self, tenant_id: int, order: Any, actor_id: int, notes: Optional[str] = None) -> None:
        flow = self._flow(order)
        current = str(flow.get("current_node_key") or "").strip()
        if not current:
            raise BusinessLogicError("返工单尚未进入部门链，请先提交")
        path = self._path(order)
        chain = chain_for_path(path)
        keys = [c for c, _ in chain]
        if current not in keys:
            raise ValidationError("当前节点不在会签链上")
        await self._assert_node_ready(tenant_id, order, current)
        if current == "leader":
            review = str(getattr(order, "review_status", None) or "")
            approved = review in {"已通过", "已审核", "审核通过", "APPROVED"}
            if not approved:
                if is_submitted_status(review) or review in {"", "草稿", "draft", "SUBMITTED"}:
                    await self.service._enter_rework_order_review(
                        tenant_id, order.id, actor_id, order
                    )
                    return
                if review in {"待审核", "pending", "PENDING_REVIEW"}:
                    raise BusinessLogicError("领导审批进行中，通过后再进入下一部门")
                raise BusinessLogicError("领导审批未通过，不能进入下一部门")
        await self._mark_signed(tenant_id, order.id, current, actor_id, notes)
        idx = keys.index(current)
        user = await self.service.get_user_info(actor_id)
        if idx + 1 >= len(keys):
            order.status = "closed"
            flow["current_node_key"] = "closed"
            flow["current_node_name"] = "已关闭"
        else:
            nxt_key, nxt_name = chain[idx + 1]
            flow["current_node_key"] = nxt_key
            flow["current_node_name"] = nxt_name
            flow["node_entered_at"] = today_site_str()
            if nxt_key == "leader" and current == "purchasing":
                payload = self._payload(order)
                payload[SIGNOFF_FLOW_KEY] = flow
                order.extension_payload = payload
                await order.save()
                await self.service._enter_rework_order_review(tenant_id, order.id, actor_id, order)
                await self._notify(tenant_id, order, nxt_key, nxt_name, actor_id)
                return
        payload = self._payload(order)
        payload[SIGNOFF_FLOW_KEY] = flow
        order.extension_payload = payload
        order.updated_by = actor_id
        order.updated_by_name = user["name"]
        await order.save()
        if flow.get("current_node_key") not in {"", "closed"}:
            await self._notify(
                tenant_id,
                order,
                str(flow["current_node_key"]),
                str(flow["current_node_name"]),
                actor_id,
            )

    async def return_node(self, tenant_id: int, order: Any, actor_id: int, notes: Optional[str] = None) -> None:
        flow = self._flow(order)
        current = str(flow.get("current_node_key") or "").strip()
        chain = chain_for_path(self._path(order))
        keys = [c for c, _ in chain]
        if current not in keys:
            raise BusinessLogicError("当前节点不可退回")
        idx = keys.index(current)
        if idx <= 0:
            raise BusinessLogicError("销售发起节点不可退回")
        prev_key, prev_name = chain[idx - 1]
        if not str(notes or "").strip():
            raise ValidationError("退回须填写原因")
        now = resolve_business_datetime()
        user = await self.service.get_user_info(actor_id)
        await ReworkOrderSignoff.filter(
            tenant_id=tenant_id,
            rework_order_id=order.id,
            dept_code=prev_key,
            deleted_at__isnull=True,
        ).update(status="pending", result=None, notes=notes, updated_at=now, updated_by=actor_id, updated_by_name=user["name"])
        flow["current_node_key"] = prev_key
        flow["current_node_name"] = prev_name
        flow["node_entered_at"] = today_site_str()
        flow["last_return_notes"] = notes
        payload = self._payload(order)
        payload[SIGNOFF_FLOW_KEY] = flow
        order.extension_payload = payload
        order.updated_by = actor_id
        order.updated_by_name = user["name"]
        await order.save()
        await self._notify(tenant_id, order, prev_key, prev_name, actor_id)

    async def _assert_node_ready(self, tenant_id: int, order: Any, node: str) -> None:
        payload = self._payload(order)
        if node == "rd":
            blank = [k for k in ("target_product_code", "rd_material_diff") if not str(payload.get(k) or "").strip()]
            if blank:
                raise ValidationError("研发节点须填写目标型号与型号差异说明")
        if node == "quality" and not str(payload.get("quality_requirements_text") or "").strip():
            raise ValidationError("质量节点须填写返工要求")
        if node == "manufacturing":
            if not str(payload.get("manufacturing_process_notes") or "").strip():
                raise ValidationError("生产节点须填写返工工序")
            await self.service.validate_signoff_submit_readiness(tenant_id, order.id, order)
        if node == "purchasing":
            await self.service.validate_material_req_required_at(tenant_id, order.id)
        if node == "planning" and not str(payload.get("plan_schedule_notes") or "").strip():
            raise ValidationError("计划节点须填写排程说明")
        if node == "warehouse" and not str(payload.get("warehouse_confirm_notes") or "").strip():
            raise ValidationError("仓库节点须填写确认说明")
        if node == "manufacturing_exec" and getattr(order, "need_warehouse_in", None) is None:
            raise ValidationError("生产入库节点须确认是否入库")

    async def _mark_signed(
        self, tenant_id: int, order_id: int, dept_code: str, actor_id: int, notes: Optional[str]
    ) -> None:
        user = await self.service.get_user_info(actor_id)
        now = resolve_business_datetime()
        updated = await ReworkOrderSignoff.filter(
            tenant_id=tenant_id,
            rework_order_id=order_id,
            dept_code=dept_code,
            deleted_at__isnull=True,
        ).update(
            status="signed",
            result="agree",
            signer_id=actor_id,
            signer_name=user["name"],
            signed_at=now,
            notes=notes,
            updated_at=now,
            updated_by=actor_id,
            updated_by_name=user["name"],
        )
        if not updated:
            raise ValidationError("当前会签节点不存在")

    async def _notify(
        self, tenant_id: int, order: Any, node_key: str, node_name: str, actor_id: int
    ) -> None:
        flow = self._flow(order)
        assignee = (flow.get("assignees") or {}).get(node_key)
        if not assignee:
            return
        try:
            from core.schemas.message_template import SendMessageRequest
            from core.services.messaging.message_service import MessageService

            code = getattr(order, "code", None) or order.id
            await MessageService.send_message(
                tenant_id,
                SendMessageRequest(
                    type="internal",
                    recipient=str(int(assignee)),
                    subject=f"返工单待评审 {code}",
                    content=f"返工单 {code} 已到达「{node_name}」，请于当日完成评审。",
                    variables={
                        "message_category": "process",
                        "trigger_document": "rework_order",
                        "detail_path": f"/apps/funide-oa/production-execution/rework-orders/{order.id}",
                    },
                ),
            )
        except Exception as exc:
            logger.error("返工单节点提醒发送失败 order={} node={}: {}", order.id, node_key, exc)
