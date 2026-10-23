"""
标准成本库服务
"""

from datetime import date
from typing import List, Optional

from tortoise.queryset import Q
from tortoise.transactions import in_transaction

from apps.common.base_service import AppBaseService
from apps.kuaizhizao.finance.models.standard_cost import StandardCost
from apps.kuaizhizao.finance.schemas.standard_cost import (
    StandardCostCreate,
    StandardCostUpdate,
    StandardCostResponse,
)
from infra.exceptions.exceptions import NotFoundError, ValidationError
from core.utils.timezone_utils import resolve_business_datetime

# 写库仅允许 ORM 业务列；禁止 id/audit/tenant 等响应或主键字段进入 Tortoise
_STANDARD_COST_WRITE_FIELDS = frozenset(
    {
        "target_type",
        "target_id",
        "target_code",
        "target_name",
        "cost_item_type",
        "standard_value",
        "currency",
        "unit",
        "version",
        "effective_date",
        "expiry_date",
        "is_active",
        "description",
    }
)


def standard_cost_effective_q(ref_date: date) -> Q:
    """生效/失效窗口：未填生效日视为已生效；未填失效日视为长期有效。"""
    return (Q(effective_date__isnull=True) | Q(effective_date__lte=ref_date)) & (
        Q(expiry_date__isnull=True) | Q(expiry_date__gte=ref_date)
    )


def _standard_cost_write_payload(data: StandardCostCreate | StandardCostUpdate) -> dict:
    dumped = data.model_dump(exclude_unset=True)
    return {k: v for k, v in dumped.items() if k in _STANDARD_COST_WRITE_FIELDS}


class StandardCostService(AppBaseService[StandardCost]):
    """标准成本库 CRUD"""

    def __init__(self):
        super().__init__(StandardCost)

    async def create_standard_cost(
        self,
        tenant_id: int,
        data: StandardCostCreate,
        created_by: int,
    ) -> StandardCostResponse:
        async with in_transaction():
            existing = await StandardCost.filter(
                tenant_id=tenant_id,
                target_type=data.target_type,
                target_id=data.target_id,
                cost_item_type=data.cost_item_type,
                version=data.version,
                deleted_at__isnull=True,
            ).first()
            if existing:
                raise ValidationError(
                    f"标准成本已存在：{data.target_type}#{data.target_id} / {data.cost_item_type} v{data.version}"
                )

            user_info = await self.get_user_info(created_by)
            row = await StandardCost.create(
                tenant_id=tenant_id,
                created_by=created_by,
                created_by_name=user_info["name"],
                updated_by=created_by,
                updated_by_name=user_info["name"],
                **_standard_cost_write_payload(data),
            )
            return StandardCostResponse.model_validate(row)

    async def get_standard_cost_by_id(
        self, tenant_id: int, standard_cost_id: int
    ) -> StandardCostResponse:
        row = await StandardCost.get_or_none(
            tenant_id=tenant_id, id=standard_cost_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError(f"标准成本不存在: {standard_cost_id}")
        return StandardCostResponse.model_validate(row)

    async def list_standard_costs(
        self,
        tenant_id: int,
        skip: int = 0,
        limit: int = 100,
        target_type: Optional[str] = None,
        target_id: Optional[int] = None,
        cost_item_type: Optional[str] = None,
        is_active: Optional[bool] = None,
        search: Optional[str] = None,
        keyword: Optional[str] = None,
        target_code: Optional[str] = None,
        target_name: Optional[str] = None,
        effective_date_start: Optional[str] = None,
        effective_date_end: Optional[str] = None,
        created_start_date: Optional[str] = None,
        created_end_date: Optional[str] = None,
        updated_start_date: Optional[str] = None,
        updated_end_date: Optional[str] = None,
        sort_field: Optional[str] = None,
        sort_order: Optional[str] = None,
    ) -> tuple[List[StandardCostResponse], int]:
        from apps.kuaizhizao.finance.services.cost_list_core import apply_standard_cost_list_filters

        query = StandardCost.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        kw = keyword or search
        query, order_expr = apply_standard_cost_list_filters(
            query,
            keyword=kw,
            target_code=target_code,
            target_name=target_name,
            target_type=target_type,
            target_id=target_id,
            cost_item_type=cost_item_type,
            is_active=is_active,
            effective_date_start=effective_date_start,
            effective_date_end=effective_date_end,
            created_start_date=created_start_date,
            created_end_date=created_end_date,
            updated_start_date=updated_start_date,
            updated_end_date=updated_end_date,
            sort_field=sort_field,
            sort_order=sort_order,
        )
        total = await query.count()
        rows = await query.offset(skip).limit(limit).order_by(order_expr, "-id")
        return [StandardCostResponse.model_validate(row) for row in rows], total

    async def update_standard_cost(
        self,
        tenant_id: int,
        standard_cost_id: int,
        data: StandardCostUpdate,
        updated_by: Optional[int] = None,
    ) -> StandardCostResponse:
        async with in_transaction():
            row = await StandardCost.get_or_none(
                tenant_id=tenant_id, id=standard_cost_id, deleted_at__isnull=True
            )
            if not row:
                raise NotFoundError(f"标准成本不存在: {standard_cost_id}")

            update_data = _standard_cost_write_payload(data)
            if updated_by is not None:
                user_info = await self.get_user_info(updated_by)
                update_data["updated_by"] = updated_by
                update_data["updated_by_name"] = user_info["name"]
            if update_data:
                await StandardCost.filter(tenant_id=tenant_id, id=standard_cost_id).update(
                    **update_data
                )
            return await self.get_standard_cost_by_id(tenant_id, standard_cost_id)

    async def delete_standard_cost(self, tenant_id: int, standard_cost_id: int) -> None:
        row = await StandardCost.get_or_none(
            tenant_id=tenant_id, id=standard_cost_id, deleted_at__isnull=True
        )
        if not row:
            raise NotFoundError(f"标准成本不存在: {standard_cost_id}")
        from datetime import datetime

        await StandardCost.filter(tenant_id=tenant_id, id=standard_cost_id).update(
            deleted_at=resolve_business_datetime(),
            is_active=False,
        )

    async def get_active_standard_value(
        self,
        tenant_id: int,
        target_type: str,
        target_id: int,
        cost_item_type: str,
        as_of: Optional[date] = None,
    ) -> Optional[StandardCostResponse]:
        ref_date = as_of or date.today()
        row = await StandardCost.filter(
            tenant_id=tenant_id,
            target_type=target_type,
            target_id=target_id,
            cost_item_type=cost_item_type,
            is_active=True,
            deleted_at__isnull=True,
        ).filter(standard_cost_effective_q(ref_date)).order_by("-effective_date", "-id").first()
        if not row:
            return None
        return StandardCostResponse.model_validate(row)
