"""详情附件中心：按目标单据类型 :read 过滤关联分组。"""

from __future__ import annotations

from typing import List

from apps.kuaizhizao.config.document_type_read_resource import read_permission_code_for_document_type
from apps.kuaizhizao.schemas.document_relation import DocumentAttachmentCenterGroup
from core.services.authorization.user_permission_service import UserPermissionService
from infra.models.user import User

WORK_ORDER_ATTACHMENT_PERMISSION = "kuaizhizao:work-order:view-attachments"


async def user_can_read_document_type(user: User, tenant_id: int, document_type: str) -> bool:
    code = read_permission_code_for_document_type(document_type)
    if not code:
        return False
    if await UserPermissionService.is_admin_bypass(user, tenant_id):
        return True
    return await UserPermissionService.has_permission(user.id, tenant_id, code)


async def filter_attachment_center_groups(
    user: User,
    tenant_id: int,
    groups: List[DocumentAttachmentCenterGroup],
) -> List[DocumentAttachmentCenterGroup]:
    out: List[DocumentAttachmentCenterGroup] = []
    for group in groups:
        if group.is_self:
            out.append(group)
            continue
        if await user_can_read_document_type(user, tenant_id, group.document_type):
            out.append(group)
    return out


async def require_host_document_read(user: User, tenant_id: int, document_type: str) -> None:
    if not await user_can_read_document_type(user, tenant_id, document_type):
        from fastapi import HTTPException

        raise HTTPException(status_code=403, detail="权限不足")


async def require_host_attachment_center_access(
    user: User,
    tenant_id: int,
    document_type: str,
) -> None:
    """宿主单据打开附件中心：工单走 :view-attachments，其余单据仍认 :read。"""
    doc_type = (document_type or "").strip().lower()
    if doc_type == "work_order":
        if await UserPermissionService.is_admin_bypass(user, tenant_id):
            return
        if not await UserPermissionService.has_permission(
            user.id, tenant_id, WORK_ORDER_ATTACHMENT_PERMISSION
        ):
            from fastapi import HTTPException

            raise HTTPException(status_code=403, detail="权限不足")
        return
    await require_host_document_read(user, tenant_id, document_type)