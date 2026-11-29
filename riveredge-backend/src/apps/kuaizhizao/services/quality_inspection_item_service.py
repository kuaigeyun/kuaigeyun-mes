"""质检项主数据服务"""

import uuid
from typing import Any, Dict, List, Optional

from tortoise.expressions import Q

from apps.kuaizhizao.models.quality_inspection_item import QualityInspectionItem
from apps.kuaizhizao.schemas.quality_inspection_item import (
    QualityInspectionItemCreate,
    QualityInspectionItemFromStepCreate,
    QualityInspectionItemUpdate,
)
from apps.kuaizhizao.services.equipment_ops_service import _MasterCRUDMixin
from apps.kuaizhizao.services.inspection_step_spec import prepare_plan_step_dict
from apps.common.audit_actor import apply_create_audit, apply_update_audit
from core.utils.timezone_utils import resolve_business_datetime
from infra.exceptions.exceptions import NotFoundError, ValidationError
from infra.models.user import User


def snapshot_quality_inspection_item_to_step_dict(item: QualityInspectionItem) -> Dict[str, Any]:
    """主数据 → 方案步骤写入 dict（含溯源 id）。"""
    return prepare_plan_step_dict(
        {
            "inspection_item": item.item_name,
            "inspection_method": item.inspection_method,
            "acceptance_criteria": item.acceptance_criteria,
            "value_type": item.value_type,
            "value_spec": item.value_spec,
            "sampling_type": item.sampling_type,
            "remarks": item.remarks,
            "quality_inspection_item_id": item.id,
        }
    )


class QualityInspectionItemService(_MasterCRUDMixin):
    model = QualityInspectionItem

    async def _list(
        self,
        tenant_id: int,
        skip: int,
        limit: int,
        search: Optional[str] = None,
        is_active: Optional[bool] = None,
        keyword: Optional[str] = None,
        order_by: Optional[str] = None,
        created_start_date: Optional[str] = None,
        created_end_date: Optional[str] = None,
        updated_start_date: Optional[str] = None,
        updated_end_date: Optional[str] = None,
    ):
        from apps.kuaizhizao.services.equipment_list_core import apply_master_crud_list_filters

        qs = self.model.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        qs, order_clause = apply_master_crud_list_filters(
            qs,
            keyword=keyword,
            search=search,
            is_active=is_active,
            order_by=order_by,
            created_start_date=created_start_date,
            created_end_date=created_end_date,
            updated_start_date=updated_start_date,
            updated_end_date=updated_end_date,
            keyword_fields=["item_code", "item_name", "inspection_method"],
        )
        total = await qs.count()
        rows = await qs.order_by(order_clause).offset(skip).limit(limit)
        return rows, total

    async def _generate_item_code(self, tenant_id: int) -> str:
        from apps.common.base_service import AppBaseService

        helper = AppBaseService(QualityInspectionItem)
        return await helper.generate_code(
            tenant_id=tenant_id,
            code_type="QUALITY_INSPECTION_ITEM_CODE",
        )

    async def create(
        self,
        tenant_id: int,
        data: QualityInspectionItemCreate,
        current_user: Optional[User] = None,
    ) -> QualityInspectionItem:
        item_code = (data.item_code or "").strip()
        if not item_code:
            item_code = await self._generate_item_code(tenant_id)
        existing = await QualityInspectionItem.filter(
            tenant_id=tenant_id,
            item_code=item_code,
            deleted_at__isnull=True,
        ).first()
        if existing:
            raise ValidationError(f"质检项编码已存在: {item_code}")

        payload = data.model_dump()
        payload["item_code"] = item_code
        payload["uuid"] = str(uuid.uuid4())
        apply_create_audit(payload, current_user)
        return await QualityInspectionItem.create(tenant_id=tenant_id, **payload)

    async def create_from_plan_step(
        self,
        tenant_id: int,
        data: QualityInspectionItemFromStepCreate,
        current_user: Optional[User] = None,
    ) -> QualityInspectionItem:
        item_name = (data.item_name or "").strip()
        if not item_name:
            raise ValidationError("检验项目名称不能为空")
        create_data = QualityInspectionItemCreate(
            item_code=data.item_code,
            item_name=item_name,
            inspection_method=data.inspection_method,
            acceptance_criteria=data.acceptance_criteria,
            value_type=data.value_type or "boolean",
            value_spec=data.value_spec,
            sampling_type=data.sampling_type or "full",
            remarks=data.remarks,
            is_active=data.is_active,
        )
        return await self.create(tenant_id, create_data, current_user=current_user)

    async def update(
        self,
        tenant_id: int,
        row_id: int,
        data: QualityInspectionItemUpdate,
        current_user: Optional[User] = None,
    ) -> QualityInspectionItem:
        row = await self._get(tenant_id, row_id)
        update_data = data.model_dump(exclude_unset=True)
        if "item_code" in update_data and update_data["item_code"]:
            code = str(update_data["item_code"]).strip()
            dup = await QualityInspectionItem.filter(
                tenant_id=tenant_id,
                item_code=code,
                deleted_at__isnull=True,
            ).exclude(id=row_id).first()
            if dup:
                raise ValidationError(f"质检项编码已存在: {code}")
            update_data["item_code"] = code

        spec_keys = {"value_type", "value_spec", "sampling_type", "item_name"}
        if spec_keys.intersection(update_data.keys()):
            merged = QualityInspectionItemCreate(
                item_code=update_data.get("item_code") or row.item_code,
                item_name=update_data.get("item_name") or row.item_name,
                inspection_method=update_data.get("inspection_method", row.inspection_method),
                acceptance_criteria=update_data.get("acceptance_criteria", row.acceptance_criteria),
                value_type=update_data.get("value_type", row.value_type),
                value_spec=update_data.get("value_spec", row.value_spec),
                sampling_type=update_data.get("sampling_type", row.sampling_type),
                remarks=update_data.get("remarks", row.remarks),
                is_active=update_data.get("is_active", row.is_active),
            )
            normalized = merged.model_dump()
            for k in ("value_type", "value_spec", "acceptance_criteria", "item_name"):
                update_data[k] = normalized[k]

        for k, v in update_data.items():
            setattr(row, k, v)
        apply_update_audit(row, current_user)
        await row.save()
        return row

    async def get_snapshot(self, tenant_id: int, item_id: int) -> Dict[str, Any]:
        row = await self._get(tenant_id, item_id)
        if not row.is_active:
            raise ValidationError("质检项未启用")
        return snapshot_quality_inspection_item_to_step_dict(row)

    async def list_active_options(
        self,
        tenant_id: int,
        keyword: Optional[str] = None,
        limit: int = 200,
    ) -> List[QualityInspectionItem]:
        qs = QualityInspectionItem.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
            is_active=True,
        )
        if keyword:
            kw = keyword.strip()
            if kw:
                qs = qs.filter(
                    Q(item_code__icontains=kw)
                    | Q(item_name__icontains=kw)
                    | Q(inspection_method__icontains=kw)
                )
        return await qs.order_by("-updated_at", "-id").limit(limit)