"""
委外发料业务服务模块

提供委外发料相关的业务逻辑处理。

根据功能点2.1.10：委外工单管理（核心功能，新增）

Author: Auto (AI Assistant)
Date: 2026-01-16
"""
from apps.common.optional_pro import require_pro_orm

import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from decimal import Decimal

from tortoise.queryset import Q
from tortoise.transactions import in_transaction
from tortoise import Tortoise

from infra.exceptions.exceptions import NotFoundError, ValidationError, BusinessLogicError

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.models.outsource_work_order import (
    OutsourceMaterialIssue,
    OutsourceMaterialReturn,
    OutsourceWorkOrder,
)
from apps.kuaizhizao.schemas.outsource_work_order import (
    OutsourceMaterialIssueCreate,
    OutsourceMaterialIssueUpdate,
    OutsourceMaterialIssueResponse,
    OutsourceMaterialIssuePreviewResponse,
    OutsourceMaterialIssuePreviewLine,
    OutsourceMaterialIssueBatchCreate,
    OutsourceMaterialIssueBatchResponse,
)
from loguru import logger

from apps.kuaizhizao.utils.outsource_work_order_state import apply_outsource_work_order_execution_start
from core.utils.timezone_utils import resolve_business_datetime, today_site_str


def _normalize_issue_serial_nos(issue_data: OutsourceMaterialIssueCreate) -> Optional[list[str]]:
    raw = getattr(issue_data, "serial_numbers", None)
    if not raw:
        return None
    cleaned = [str(s).strip() for s in raw if str(s).strip()]
    return cleaned or None


class OutsourceMaterialIssueService(AppBaseService[OutsourceMaterialIssue]):
    """
    委外发料服务类

    处理委外发料相关的所有业务逻辑。
    """

    def __init__(self):
        super().__init__(OutsourceMaterialIssue)

    @staticmethod
    def _attach_lifecycle(
        issue: OutsourceMaterialIssue,
        resp: OutsourceMaterialIssueResponse,
    ) -> OutsourceMaterialIssueResponse:
        from apps.kuaizhizao.services.document_lifecycle_service import (
            get_outsource_material_issue_lifecycle,
        )

        return resp.model_copy(
            update={"lifecycle": get_outsource_material_issue_lifecycle(issue, milestones=[])}
        )

    async def create_material_issue_for_outsource_order(
        self,
        tenant_id: int,
        issue_data: OutsourceMaterialIssueCreate,
        *,
        outsource_order,
        created_by: int,
    ) -> OutsourceMaterialIssueResponse:
        from apps.kuaizhizao.services.document_action_policy.outsource_order import (
            assert_outsource_order_push_issue,
        )

        assert_outsource_order_push_issue(outsource_order)
        if not issue_data.outsource_order_id:
            issue_data = issue_data.model_copy(
                update={
                    "outsource_order_id": int(outsource_order.id),
                    "outsource_order_code": str(outsource_order.code or ""),
                }
            )
        if issue_data.quantity <= 0:
            raise ValidationError("发料数量必须大于 0")
        if not issue_data.warehouse_id or int(issue_data.warehouse_id) <= 0:
            raise ValidationError(
                f"物料 {issue_data.material_code or issue_data.material_name} 须指定出库仓库"
            )
        user_info = await self.get_user_info(created_by)
        from apps.kuaizhizao.models.work_order import WorkOrder

        work_order = await WorkOrder.filter(
            tenant_id=tenant_id,
            id=int(outsource_order.work_order_id),
            deleted_at__isnull=True,
        ).first()
        if not work_order:
            raise NotFoundError("工单不存在")

        await self._assert_outsource_order_issue_pending(
            tenant_id=tenant_id,
            outsource_order=outsource_order,
            material_id=int(issue_data.material_id),
            quantity=Decimal(str(issue_data.quantity)),
            material_label=str(
                issue_data.material_code or issue_data.material_name or issue_data.material_id
            ),
        )

        async with in_transaction():
            code = issue_data.code
            if not code:
                today = today_site_str()
                existing_codes = await OutsourceMaterialIssue.filter(
                    tenant_id=tenant_id,
                    code__startswith=f"OWI-{today}",
                    deleted_at__isnull=True,
                ).order_by("-code").limit(1).values_list("code", flat=True)
                if existing_codes:
                    last_seq = int(existing_codes[0].split("-")[-1]) if existing_codes[0].split("-")[-1].isdigit() else 0
                    seq = last_seq + 1
                else:
                    seq = 1
                code = f"OWI-{today}-{seq:04d}"
            now = resolve_business_datetime(issue_data.issued_at)
            resolved_issued_by = (
                int(issue_data.issued_by) if getattr(issue_data, "issued_by", None) and int(issue_data.issued_by) > 0 else created_by
            )
            resolved_issued_by_name = (
                str(getattr(issue_data, "issued_by_name", None) or "").strip() or user_info["name"]
            )
            material_issue = await OutsourceMaterialIssue.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                code=code,
                outsource_order_id=int(outsource_order.id),
                outsource_order_code=str(outsource_order.code or ""),
                material_id=issue_data.material_id,
                material_code=issue_data.material_code,
                material_name=issue_data.material_name,
                quantity=issue_data.quantity,
                unit=issue_data.unit,
                warehouse_id=issue_data.warehouse_id,
                warehouse_name=issue_data.warehouse_name,
                location_id=issue_data.location_id,
                location_name=issue_data.location_name,
                batch_number=issue_data.batch_number,
                status="completed",
                issued_at=now,
                issued_by=resolved_issued_by,
                issued_by_name=resolved_issued_by_name,
                remarks=issue_data.remarks,
                created_by=created_by,
                created_by_name=user_info["name"],
            )
            from apps.kuaizhizao.services.inventory_service import InventoryService

            await InventoryService.decrease_stock(
                tenant_id=tenant_id,
                material_id=issue_data.material_id,
                quantity=issue_data.quantity,
                warehouse_id=issue_data.warehouse_id,
                batch_no=getattr(issue_data, "batch_number", None),
                serial_nos=_normalize_issue_serial_nos(issue_data),
                source_type="outsource_material_issue",
                source_doc_id=material_issue.id,
                source_doc_code=code,
                movement_type="outsource_issue",
                from_warehouse_id=issue_data.warehouse_id,
                from_warehouse_name=issue_data.warehouse_name,
                work_order_id=int(work_order.id),
                work_order_code=str(work_order.code or ""),
                operator_id=created_by,
                operator_name=user_info["name"],
                idempotency_key=f"outsource_material_issue:{material_issue.id}:dec",
            )
            await material_issue.refresh_from_db()
            response = OutsourceMaterialIssueResponse.model_validate(material_issue)
            return self._attach_lifecycle(material_issue, response)

    async def create_material_issue(
        self,
        tenant_id: int,
        issue_data: OutsourceMaterialIssueCreate,
        created_by: int
    ) -> OutsourceMaterialIssueResponse:
        """
        创建委外发料单

        Args:
            tenant_id: 组织ID
            issue_data: 委外发料创建数据
            created_by: 创建人ID

        Returns:
            OutsourceMaterialIssueResponse: 创建的委外发料单信息

        Raises:
            ValidationError: 数据验证失败
        """
        if not issue_data.outsource_work_order_id:
            raise ValidationError("委外工单ID不能为空")

        outsource_work_order = await OutsourceWorkOrder.filter(
            tenant_id=tenant_id,
            id=issue_data.outsource_work_order_id,
            deleted_at__isnull=True,
        ).first()
        if not outsource_work_order:
            raise NotFoundError(f"委外工单ID {issue_data.outsource_work_order_id} 不存在")

        from apps.kuaizhizao.services.document_action_policy.outsource_work_order import (
            assert_outsource_work_order_capability,
        )

        assert_outsource_work_order_capability(outsource_work_order, "push_outsource_issue")

        if issue_data.quantity <= 0:
            raise ValidationError("发料数量必须大于 0")

        if not issue_data.warehouse_id or int(issue_data.warehouse_id) <= 0:
            raise ValidationError(
                f"物料 {issue_data.material_code or issue_data.material_name} 须指定出库仓库"
            )

        user_info = await self.get_user_info(created_by)
        response: Optional[OutsourceMaterialIssueResponse] = None

        async with in_transaction():
            conn = Tortoise.get_connection("default")
            await conn.execute_query("SET LOCAL lock_timeout = '8000'")
            locked_work_order = await OutsourceWorkOrder.filter(
                tenant_id=tenant_id,
                id=issue_data.outsource_work_order_id,
                deleted_at__isnull=True,
            ).select_for_update().first()
            if not locked_work_order:
                raise NotFoundError(f"委外工单ID {issue_data.outsource_work_order_id} 不存在")

            await self._assert_issue_quantity_within_bom_pending(
                tenant_id=tenant_id,
                outsource_work_order=locked_work_order,
                material_id=int(issue_data.material_id),
                quantity=Decimal(str(issue_data.quantity)),
                material_label=str(
                    issue_data.material_code or issue_data.material_name or issue_data.material_id
                ),
            )

            code = issue_data.code
            if not code:
                today = today_site_str()
                existing_codes = await OutsourceMaterialIssue.filter(
                    tenant_id=tenant_id,
                    code__startswith=f"OWI-{today}",
                    deleted_at__isnull=True,
                ).order_by("-code").limit(1).values_list("code", flat=True)
                if existing_codes:
                    last_code = existing_codes[0]
                    last_seq = int(last_code.split("-")[-1]) if last_code.split("-")[-1].isdigit() else 0
                    seq = last_seq + 1
                else:
                    seq = 1
                code = f"OWI-{today}-{seq:04d}"
            else:
                existing = await OutsourceMaterialIssue.filter(
                    tenant_id=tenant_id,
                    code=code,
                    deleted_at__isnull=True,
                ).first()
                if existing:
                    raise ValidationError(f"委外发料单编码 {code} 已存在")

            now = resolve_business_datetime(issue_data.issued_at)
            resolved_issued_by = (
                int(issue_data.issued_by)
                if getattr(issue_data, "issued_by", None) and int(issue_data.issued_by) > 0
                else created_by
            )
            resolved_issued_by_name = (
                str(getattr(issue_data, "issued_by_name", None) or "").strip() or user_info["name"]
            )
            material_issue = await OutsourceMaterialIssue.create(
                tenant_id=tenant_id,
                uuid=str(uuid.uuid4()),
                code=code,
                outsource_work_order_id=issue_data.outsource_work_order_id,
                outsource_work_order_code=issue_data.outsource_work_order_code,
                material_id=issue_data.material_id,
                material_code=issue_data.material_code,
                material_name=issue_data.material_name,
                quantity=issue_data.quantity,
                unit=issue_data.unit,
                warehouse_id=issue_data.warehouse_id,
                warehouse_name=issue_data.warehouse_name,
                location_id=issue_data.location_id,
                location_name=issue_data.location_name,
                batch_number=issue_data.batch_number,
                status="completed",
                issued_at=now,
                issued_by=resolved_issued_by,
                issued_by_name=resolved_issued_by_name,
                remarks=issue_data.remarks,
                created_by=created_by,
                created_by_name=user_info["name"],
            )

            locked_work_order.issued_quantity = (
                (locked_work_order.issued_quantity or Decimal("0")) + issue_data.quantity
            )
            apply_outsource_work_order_execution_start(locked_work_order, now=now)
            await locked_work_order.save()

            logger.info(f"创建委外发料单成功: {code}")

            # 库存扣减与发料单创建同事务（OWO select_for_update 串行），避免并发双扣
            from apps.kuaizhizao.services.inventory_service import InventoryService

            await InventoryService.decrease_stock(
                tenant_id=tenant_id,
                material_id=issue_data.material_id,
                quantity=issue_data.quantity,
                warehouse_id=issue_data.warehouse_id,
                batch_no=getattr(issue_data, "batch_number", None),
                serial_nos=_normalize_issue_serial_nos(issue_data),
                source_type="outsource_material_issue",
                source_doc_id=material_issue.id,
                source_doc_code=code,
                movement_type="outsource_issue",
                from_warehouse_id=issue_data.warehouse_id,
                from_warehouse_name=issue_data.warehouse_name,
                work_order_id=issue_data.outsource_work_order_id,
                work_order_code=issue_data.outsource_work_order_code,
                operator_id=created_by,
                operator_name=user_info["name"],
                idempotency_key=f"outsource_material_issue:{material_issue.id}:dec",
            )

            await material_issue.refresh_from_db()
            response = OutsourceMaterialIssueResponse.model_validate(material_issue)

        if response is None:
            raise BusinessLogicError("委外发料创建失败")
        issue_row = await OutsourceMaterialIssue.get_or_none(
            tenant_id=tenant_id, id=response.id, deleted_at__isnull=True
        )
        if issue_row:
            response = self._attach_lifecycle(issue_row, response)
        return response

    @staticmethod
    def _should_issue_for_outsource(issue_method: Optional[str], source_type: Optional[str]) -> bool:
        from apps.kuaizhizao.utils.issue_method_resolver import resolve_issue_method, ISSUE_METHOD_NONE

        if (source_type or "").strip() in ("Phantom", "Service"):
            return False
        return resolve_issue_method(issue_method, source_type) != ISSUE_METHOD_NONE

    async def _net_issued_qty_by_outsource_order(
        self,
        tenant_id: int,
        outsource_order_id: int,
    ) -> Dict[int, Decimal]:
        issues = await OutsourceMaterialIssue.filter(
            tenant_id=tenant_id,
            outsource_order_id=int(outsource_order_id),
            deleted_at__isnull=True,
        ).all()
        net: Dict[int, Decimal] = {}
        for issue in issues:
            mid = int(issue.material_id)
            net[mid] = net.get(mid, Decimal("0")) + Decimal(str(issue.quantity or 0))
        return net

    async def _bom_required_qty_for_outsource_order(
        self,
        tenant_id: int,
        outsource_order,
    ) -> Dict[int, Decimal]:
        from apps.kuaizhizao.models.work_order import WorkOrder
        from apps.kuaizhizao.utils.bom_helper import calculate_material_requirements_from_bom

        work_order = await WorkOrder.filter(
            tenant_id=tenant_id,
            id=int(outsource_order.work_order_id),
            deleted_at__isnull=True,
        ).first()
        if not work_order or not work_order.product_id:
            return {}
        scale_qty = float(outsource_order.outsource_quantity or 0)
        if scale_qty <= 0:
            return {}
        try:
            reqs = await calculate_material_requirements_from_bom(
                tenant_id=tenant_id,
                material_id=int(work_order.product_id),
                required_quantity=scale_qty,
                only_approved=True,
                for_kitting_analysis=True,
            )
        except NotFoundError:
            return {}
        required: Dict[int, Decimal] = {}
        for r in reqs:
            if not self._should_issue_for_outsource(
                getattr(r, "issue_method", None),
                getattr(r, "component_type", None),
            ):
                continue
            mid = int(r.component_id)
            qty = Decimal(str(r.net_requirement or r.gross_requirement or 0))
            required[mid] = required.get(mid, Decimal("0")) + qty
        return required

    async def _assert_outsource_order_issue_pending(
        self,
        *,
        tenant_id: int,
        outsource_order,
        material_id: int,
        quantity: Decimal,
        material_label: str,
    ) -> None:
        """BOM 内物料按待发上限校验；手工行与委外工单发料规则一致。"""
        required_map = await self._bom_required_qty_for_outsource_order(
            tenant_id, outsource_order
        )
        required = required_map.get(int(material_id))
        if required is None:
            return
        net_issued = (
            await self._net_issued_qty_by_outsource_order(tenant_id, int(outsource_order.id))
        ).get(int(material_id), Decimal("0"))
        pending = max(Decimal("0"), required - net_issued)
        if quantity > pending:
            raise ValidationError(
                f"物料 {material_label} 发料数量 {quantity} 不能超过待发数量 {pending}"
            )

    async def _net_issued_qty_by_material(
        self,
        tenant_id: int,
        outsource_work_order_id: int,
    ) -> Dict[int, Decimal]:
        """按物料净发数量：已发 − 已退（退料后可再发）。"""
        issues = await OutsourceMaterialIssue.filter(
            tenant_id=tenant_id,
            outsource_work_order_id=outsource_work_order_id,
            deleted_at__isnull=True,
        ).all()
        returns = await OutsourceMaterialReturn.filter(
            tenant_id=tenant_id,
            outsource_work_order_id=outsource_work_order_id,
            deleted_at__isnull=True,
            status="completed",
        ).all()
        net: Dict[int, Decimal] = {}
        for issue in issues:
            mid = int(issue.material_id)
            net[mid] = net.get(mid, Decimal("0")) + Decimal(str(issue.quantity or 0))
        for row in returns:
            mid = int(row.material_id)
            net[mid] = net.get(mid, Decimal("0")) - Decimal(str(row.quantity or 0))
        return {mid: max(Decimal("0"), qty) for mid, qty in net.items()}

    async def _bom_required_qty_by_material(
        self,
        tenant_id: int,
        outsource_work_order: OutsourceWorkOrder,
    ) -> Dict[int, Decimal]:
        from apps.kuaizhizao.utils.bom_helper import calculate_material_requirements_from_bom

        if not outsource_work_order.product_id:
            return {}
        try:
            reqs = await calculate_material_requirements_from_bom(
                tenant_id=tenant_id,
                material_id=outsource_work_order.product_id,
                required_quantity=float(outsource_work_order.quantity or 0),
                only_approved=True,
                for_kitting_analysis=True,
            )
        except NotFoundError:
            return {}
        required: Dict[int, Decimal] = {}
        for r in reqs:
            if not self._should_issue_for_outsource(
                getattr(r, "issue_method", None),
                getattr(r, "component_type", None),
            ):
                continue
            mid = int(r.component_id)
            qty = Decimal(str(r.net_requirement or r.gross_requirement or 0))
            required[mid] = required.get(mid, Decimal("0")) + qty
        return required

    async def _assert_issue_quantity_within_bom_pending(
        self,
        *,
        tenant_id: int,
        outsource_work_order: OutsourceWorkOrder,
        material_id: int,
        quantity: Decimal,
        material_label: str,
    ) -> None:
        """BOM 内物料硬卡待发上限；BOM 外手工行不按配方卡（仍受库存扣减约束）。"""
        required_map = await self._bom_required_qty_by_material(tenant_id, outsource_work_order)
        required = required_map.get(int(material_id))
        if required is None:
            return
        net_issued = (
            await self._net_issued_qty_by_material(tenant_id, int(outsource_work_order.id))
        ).get(int(material_id), Decimal("0"))
        pending = max(Decimal("0"), required - net_issued)
        if quantity > pending:
            raise ValidationError(
                f"物料 {material_label} 发料数量 {quantity} 不能超过待发数量 {pending}"
            )

    async def get_issue_preview(
        self,
        tenant_id: int,
        outsource_work_order_id: int,
    ) -> OutsourceMaterialIssuePreviewResponse:
        """根据委外工单产品 BOM 生成待发料明细预览。"""
        from apps.kuaizhizao.utils.bom_helper import calculate_material_requirements_from_bom
        from apps.kuaizhizao.utils.inventory_helper import batch_get_material_inventory

        owo = await OutsourceWorkOrder.filter(
            tenant_id=tenant_id,
            id=outsource_work_order_id,
            deleted_at__isnull=True,
        ).first()
        if not owo:
            raise NotFoundError(f"委外工单ID {outsource_work_order_id} 不存在")

        from apps.kuaizhizao.services.document_action_policy.outsource_work_order import (
            assert_outsource_work_order_capability,
        )

        assert_outsource_work_order_capability(owo, "push_outsource_issue")

        message: Optional[str] = None
        try:
            reqs = await calculate_material_requirements_from_bom(
                tenant_id=tenant_id,
                material_id=owo.product_id,
                required_quantity=float(owo.quantity or 0),
                only_approved=True,
                for_kitting_analysis=True,
            )
        except NotFoundError:
            reqs = []
            message = "未找到已审核的产品 BOM，可在发料页手动选择物料"

        issue_reqs = [
            r for r in reqs
            if self._should_issue_for_outsource(
                getattr(r, "issue_method", None),
                getattr(r, "component_type", None),
            )
        ]

        issued_map = await self._net_issued_qty_by_material(tenant_id, outsource_work_order_id)

        mat_ids = [int(r.component_id) for r in issue_reqs]
        inv_map = await batch_get_material_inventory(tenant_id, mat_ids)

        lines: List[OutsourceMaterialIssuePreviewLine] = []
        for r in issue_reqs:
            mid = int(r.component_id)
            required = Decimal(str(r.net_requirement or r.gross_requirement or 0))
            issued = issued_map.get(mid, Decimal("0"))
            pending = max(Decimal("0"), required - issued)
            inv_row = inv_map.get(mid) or {}
            available = Decimal(str(inv_row.get("available_quantity") or 0))
            lines.append(
                OutsourceMaterialIssuePreviewLine(
                    material_id=mid,
                    material_code=r.component_code or "",
                    material_name=r.component_name or "",
                    unit=r.unit or "",
                    required_quantity=required,
                    issued_quantity=issued,
                    pending_quantity=pending,
                    available_quantity=available,
                    issue_method=getattr(r, "issue_method", None) or "pick",
                )
            )

        if not lines and not message:
            message = "BOM 中无需要发料的子件，可在发料页手动选择物料"

        return OutsourceMaterialIssuePreviewResponse(
            outsource_work_order_id=owo.id,
            outsource_work_order_code=owo.code,
            product_name=owo.product_name,
            supplier_code=str(owo.supplier_code or "") or None,
            supplier_name=str(owo.supplier_name or "") or None,
            planned_start_date=owo.planned_start_date,
            planned_end_date=owo.planned_end_date,
            quantity=owo.quantity or Decimal("0"),
            lines=lines,
            message=message,
            allow_manual_lines=True,
        )

    async def create_material_issues_batch(
        self,
        tenant_id: int,
        batch_data: OutsourceMaterialIssueBatchCreate,
        created_by: int,
    ) -> OutsourceMaterialIssueBatchResponse:
        """批量创建委外发料单。"""
        if not batch_data.lines:
            raise ValidationError("请至少填写一条发料明细")
        if not batch_data.outsource_work_order_id:
            raise ValidationError("委外工单ID不能为空")

        created: List[OutsourceMaterialIssueResponse] = []
        for line in batch_data.lines:
            wh_id = line.warehouse_id or batch_data.warehouse_id
            wh_name = line.warehouse_name or batch_data.warehouse_name
            if not wh_id or int(wh_id) <= 0:
                raise ValidationError(
                    f"物料 {line.material_code or line.material_name} 须指定出库仓库"
                )
            issue_data = OutsourceMaterialIssueCreate(
                outsource_work_order_id=batch_data.outsource_work_order_id,
                outsource_work_order_code=batch_data.outsource_work_order_code,
                material_id=line.material_id,
                material_code=line.material_code,
                material_name=line.material_name,
                quantity=line.quantity,
                unit=line.unit,
                warehouse_id=wh_id,
                warehouse_name=wh_name,
                location_id=line.location_id,
                location_name=line.location_name,
                batch_number=line.batch_number,
                serial_numbers=line.serial_numbers,
                issued_at=batch_data.issued_at,
                issued_by=batch_data.issued_by,
                issued_by_name=batch_data.issued_by_name,
                remarks=batch_data.remarks,
            )
            resp = await self.create_material_issue(
                tenant_id=tenant_id,
                issue_data=issue_data,
                created_by=created_by,
            )
            created.append(resp)

        return OutsourceMaterialIssueBatchResponse(
            created_count=len(created),
            issues=created,
        )

    async def _normalize_legacy_draft_issues(
        self, issues: List[OutsourceMaterialIssue]
    ) -> None:
        """历史数据：创建时已扣库存但状态仍为 draft，补写为 completed。"""
        for issue in issues:
            if issue.status != "draft":
                continue
            issue.status = "completed"
            if not issue.issued_at:
                issue.issued_at = issue.created_at or resolve_business_datetime()
            if not issue.issued_by:
                issue.issued_by = issue.created_by
            if not issue.issued_by_name:
                issue.issued_by_name = issue.created_by_name
            await issue.save()
            logger.info(f"补写委外发料单状态 draft->completed: {issue.code}")

    async def list_material_issues(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 100,
        outsource_work_order_id: Optional[int] = None,
        status: Optional[str] = None,
        keyword: Optional[str] = None,
    ) -> List[OutsourceMaterialIssueResponse]:
        """
        获取委外发料单列表

        Args:
            tenant_id: 组织ID
            skip: 跳过数量
            limit: 限制数量
            outsource_work_order_id: 委外工单ID筛选
            status: 状态筛选
            keyword: 关键词搜索

        Returns:
            List[OutsourceMaterialIssueResponse]: 委外发料单列表
        """
        query = Q(tenant_id=tenant_id, deleted_at__isnull=True)

        if outsource_work_order_id:
            query &= Q(outsource_work_order_id=outsource_work_order_id)
        if status:
            query &= Q(status=status)
        if keyword:
            query &= (Q(code__icontains=keyword) | Q(material_name__icontains=keyword))

        issues = await OutsourceMaterialIssue.filter(query).order_by("-created_at").offset(skip).limit(limit).all()

        await self._normalize_legacy_draft_issues(issues)

        out: List[OutsourceMaterialIssueResponse] = []
        for issue in issues:
            name = str(getattr(issue, "material_name", None) or "").strip()
            resp = OutsourceMaterialIssueResponse.model_validate(issue)
            enriched = resp.model_copy(
                update={
                    "total_quantity": float(issue.quantity or 0),
                    "total_items": 1,
                    "quantity_unit": str(getattr(issue, "unit", None) or "").strip() or None,
                    "items": [{"material_name": name}] if name else [],
                }
            )
            out.append(self._attach_lifecycle(issue, enriched))
        return out

    async def get_material_issue(
        self,
        tenant_id: int,
        issue_id: int
    ) -> OutsourceMaterialIssueResponse:
        """
        获取委外发料单详情

        Args:
            tenant_id: 组织ID
            issue_id: 委外发料单ID

        Returns:
            OutsourceMaterialIssueResponse: 委外发料单信息

        Raises:
            NotFoundError: 委外发料单不存在
        """
        issue = await OutsourceMaterialIssue.filter(
            tenant_id=tenant_id,
            id=issue_id,
            deleted_at__isnull=True
        ).first()

        if not issue:
            raise NotFoundError(f"委外发料单ID {issue_id} 不存在")

        await self._normalize_legacy_draft_issues([issue])

        resp = OutsourceMaterialIssueResponse.model_validate(issue)
        return self._attach_lifecycle(
            issue,
            resp.model_copy(
                update={
                    "total_quantity": float(issue.quantity or 0),
                    "total_items": 1,
                }
            ),
        )

    async def complete_material_issue(
        self,
        tenant_id: int,
        issue_id: int,
        completed_by: int
    ) -> OutsourceMaterialIssueResponse:
        """
        完成委外发料（更新状态为completed，记录发料时间和发料人）

        Args:
            tenant_id: 组织ID
            issue_id: 委外发料单ID
            completed_by: 完成人ID

        Returns:
            OutsourceMaterialIssueResponse: 更新后的委外发料单信息

        Raises:
            NotFoundError: 委外发料单不存在
        """
        issue = await OutsourceMaterialIssue.filter(
            tenant_id=tenant_id,
            id=issue_id,
            deleted_at__isnull=True
        ).first()

        if not issue:
            raise NotFoundError(f"委外发料单ID {issue_id} 不存在")

        if issue.status == "completed":
            raise BusinessLogicError("委外发料单已完成，不能重复完成")

        # 获取完成人信息
        user_info = await self.get_user_info(completed_by)

        require_pro_orm("kuaicaiwu")
        from apps.kuaizhizao.finance.services.inventory_cost_service import InventoryCostService

        unit_cost = await InventoryCostService().get_material_unit_cost_or_zero(
            tenant_id, int(issue.material_id)
        )

        # 更新状态；保留建单手填的 issued_at，未填保持空（禁止用此刻冒充制单日）
        issue.status = "completed"
        issue.issued_by = completed_by
        issue.issued_by_name = user_info["name"]
        issue.issue_unit_cost = unit_cost
        issue.updated_by = completed_by
        issue.updated_by_name = user_info["name"]
        await issue.save()

        logger.info(f"完成委外发料单: {issue.code}")

        await issue.refresh_from_db()
        return self._attach_lifecycle(
            issue,
            OutsourceMaterialIssueResponse.model_validate(issue),
        )
