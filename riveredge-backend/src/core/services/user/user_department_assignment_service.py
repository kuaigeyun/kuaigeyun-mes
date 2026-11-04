"""用户主部门与兼职部门任职维护。"""

from __future__ import annotations

from typing import Iterable, List, Optional

from core.models.department import Department
from core.models.user_department_assignment import UserDepartmentAssignment
from infra.exceptions.exceptions import ValidationError


class UserDepartmentAssignmentService:
    @staticmethod
    async def replace_assignments(
        tenant_id: int,
        user_id: int,
        primary_department_id: Optional[int],
        secondary_department_ids: Optional[Iterable[int]] = None,
    ) -> None:
        secondary_ids = [
            int(d)
            for d in (secondary_department_ids or [])
            if d is not None and int(d) > 0
        ]
        if primary_department_id and primary_department_id in secondary_ids:
            raise ValidationError("兼职部门不得与主部门重复")

        await UserDepartmentAssignment.filter(tenant_id=tenant_id, user_id=user_id).delete()

        if primary_department_id:
            await UserDepartmentAssignment.create(
                tenant_id=tenant_id,
                user_id=user_id,
                department_id=int(primary_department_id),
                is_primary=True,
            )
        for dept_id in secondary_ids:
            await UserDepartmentAssignment.create(
                tenant_id=tenant_id,
                user_id=user_id,
                department_id=int(dept_id),
                is_primary=False,
            )

    @staticmethod
    async def list_secondary_departments(tenant_id: int, user_id: int) -> List[Department]:
        rows = await UserDepartmentAssignment.filter(
            tenant_id=tenant_id,
            user_id=user_id,
            is_primary=False,
        ).all()
        if not rows:
            return []
        dept_ids = [r.department_id for r in rows]
        return await Department.filter(
            tenant_id=tenant_id,
            id__in=dept_ids,
            deleted_at__isnull=True,
        ).all()
