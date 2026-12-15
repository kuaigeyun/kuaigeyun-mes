"""
数据权限执行服务（RDBC 查询层）

读取 core_data_permission_policies + core_user_data_scope_bindings，
对 Tortoise QuerySet 施加统一过滤；应用通过 resource profile 与 scope_custom 解析器扩展。
"""

from __future__ import annotations

from contextvars import ContextVar
from typing import Any, Iterable, Optional, Type

from fastapi import HTTPException, status
from loguru import logger
from tortoise.expressions import Q
from tortoise.models import Model

from core.models.data_permission_policy import DataPermissionPolicy, DataScopeType
from core.models.model_fields import model_has_field
from core.models.user_role import UserRole
from core.services.authorization.data_scope_resource_registry import (
    resolve_data_scope_function_grant_resource,
    get_resource_profile,
    normalize_resource_key,
)
from core.services.authorization.data_scope_resolver_registry import (
    ScopeResolveContext,
    get_scope_resolver,
)
from core.services.authorization.data_scope_resolvers import (
    BUILTIN_SCOPE_RESOLVERS,
    register_builtin_scope_resolvers,
)
from core.services.authorization.user_data_scope_binding_service import UserDataScopeBindingService
from core.services.authorization.user_permission_service import UserPermissionService
from infra.models.user import User

_BUILTIN_REGISTERED = False

# 同一请求内（菜单徽章会对多资源反复 apply）复用角色/策略加载结果，禁止叠补丁式跳过鉴权。
_DATA_SCOPE_REQUEST_MEMO: ContextVar[dict[str, Any] | None] = ContextVar(
    "data_scope_request_memo",
    default=None,
)


def _request_memo() -> dict[str, Any]:
    memo = _DATA_SCOPE_REQUEST_MEMO.get()
    if memo is None:
        memo = {}
        _DATA_SCOPE_REQUEST_MEMO.set(memo)
    return memo


class DataScopeService:
    @classmethod
    def _ensure_builtin_resolvers(cls) -> None:
        global _BUILTIN_REGISTERED
        if not _BUILTIN_REGISTERED:
            register_builtin_scope_resolvers()
            _BUILTIN_REGISTERED = True

    @classmethod
    async def _admin_bypass(cls, user: User, tenant_id: int) -> bool:
        memo = _request_memo()
        cache_key = f"admin:{int(user.id)}:{int(tenant_id)}"
        cached = memo.get(cache_key)
        if cached is not None:
            return bool(cached)
        result = await UserPermissionService.is_admin_bypass(user, tenant_id)
        memo[cache_key] = result
        return result

    @classmethod
    async def _load_role_uuids(cls, user_id: int, tenant_id: int) -> list[str]:
        user_roles = await UserRole.filter(user_id=user_id).prefetch_related("role").all()
        out: list[str] = []
        for ur in user_roles:
            role = ur.role
            if not role or role.tenant_id != tenant_id or not role.is_active:
                continue
            uuid = (getattr(role, "uuid", None) or "").strip()
            if uuid:
                out.append(uuid)
        return out

    @classmethod
    async def _load_active_roles(cls, user_id: int, tenant_id: int) -> list[Any]:
        from core.services.authorization.effective_access_service import EffectiveAccessService

        access = await EffectiveAccessService.get(user_id, tenant_id)
        return list(access.roles)

    @classmethod
    async def serialize_active_roles(cls, user_id: int, tenant_id: int | None) -> list[dict[str, Any]]:
        if tenant_id is None:
            return []
        roles = await cls._load_active_roles(user_id, tenant_id)
        return [
            {
                "uuid": str(role.uuid),
                "name": role.name,
                "code": role.code,
                "role_type": (getattr(role, "role_type", None) or "").strip().lower() or None,
                "external_partner_type": getattr(role, "external_partner_type", None),
            }
            for role in roles
        ]

    @classmethod
    async def _default_external_partner_q(
        cls,
        *,
        tenant_id: int,
        user: User,
        profile: Any,
        roles: list[Any],
    ) -> Q | None:
        code_field = (getattr(profile, "partner_code_field", None) or "").strip()
        if not code_field:
            return None
        dimensions = [
            (getattr(role, "external_partner_type", "") or "").strip().lower()
            for role in roles
            if (getattr(role, "role_type", "") or "").strip().lower() == "external"
            and (getattr(role, "external_partner_type", "") or "").strip()
        ]
        if not dimensions:
            return None
        q_parts: list[Q] = []
        for dim in sorted(set(dimensions)):
            codes = await UserDataScopeBindingService.list_scope_codes(
                tenant_id=tenant_id,
                user_id=user.id,
                dimension=dim,
            )
            if codes:
                q_parts.append(Q(**{f"{code_field}__in": codes}))
        if not q_parts:
            return Q(id=-1)
        combined = q_parts[0]
        for part in q_parts[1:]:
            combined |= part
        return combined

    @classmethod
    async def _load_policies(cls, tenant_id: int, role_uuids: list[str], resource: str) -> list[DataPermissionPolicy]:
        if not role_uuids:
            return []
        resource_key = normalize_resource_key(resource)
        memo = _request_memo()
        uuids_key = ",".join(sorted({(u or "").strip() for u in role_uuids if (u or "").strip()}))
        cache_key = f"policies:{int(tenant_id)}:{resource_key}:{uuids_key}"
        cached = memo.get(cache_key)
        if cached is not None:
            return cached

        rows = await DataPermissionPolicy.filter(
            tenant_id=tenant_id,
            role_uuid__in=role_uuids,
            resource=resource_key,
            deleted_at__isnull=True,
        ).all()
        result = list(rows)
        memo[cache_key] = result
        return result

    @classmethod
    async def _department_context(cls, tenant_id: int, user: User) -> tuple[list[str], list[int]]:
        memo = _request_memo()
        cache_key = f"dept:{int(tenant_id)}:{int(user.id)}"
        cached = memo.get(cache_key)
        if cached is not None:
            return cached

        from core.models.department import Department
        from core.services.user.user_department_assignment_service import (
            UserDepartmentAssignmentService,
        )

        dept_ids = await UserDepartmentAssignmentService.list_membership_department_ids(
            tenant_id, int(user.id)
        )
        if not dept_ids:
            result: tuple[list[str], list[int]] = ([], [user.id])
            memo[cache_key] = result
            return result
        departments = await Department.filter(
            tenant_id=tenant_id,
            id__in=dept_ids,
            deleted_at__isnull=True,
        ).all()
        by_id = {int(d.id): d for d in departments}
        dept_uuids = [
            str(by_id[i].uuid).strip()
            for i in dept_ids
            if i in by_id and str(by_id[i].uuid or "").strip()
        ]
        user_ids = await UserDepartmentAssignmentService.list_users_in_departments(
            tenant_id, dept_ids
        )
        ids = user_ids if user_ids else [user.id]
        result = (dept_uuids, ids)
        memo[cache_key] = result
        return result

    @classmethod
    async def _policy_to_q(
        cls,
        policy: DataPermissionPolicy,
        *,
        tenant_id: int,
        user: User,
        resource: str,
        profile,
        dept_uuids: list[str],
        dept_user_ids: list[int],
    ) -> Q | None:
        dept_uuid = dept_uuids[0] if dept_uuids else None
        scope = (policy.scope_type or "").strip().lower()
        if scope == DataScopeType.ALL:
            return None

        if scope == DataScopeType.SELF:
            self_resolver_name = (getattr(profile, "self_scope_resolver", None) or "").strip().lower()
            if self_resolver_name:
                custom_self = get_scope_resolver(self_resolver_name)
                if custom_self is not None:
                    ctx = ScopeResolveContext(
                        tenant_id=tenant_id,
                        user_id=user.id,
                        resource=resource,
                        profile=profile,
                        scope_payload=None,
                        department_uuid=dept_uuid,
                        department_uuids=dept_uuids,
                        department_user_ids=dept_user_ids,
                    )
                    return await custom_self(ctx)

        if scope in BUILTIN_SCOPE_RESOLVERS:
            ctx = ScopeResolveContext(
                tenant_id=tenant_id,
                user_id=user.id,
                resource=resource,
                profile=profile,
                scope_payload=None,
                department_uuid=dept_uuid,
                department_uuids=dept_uuids,
                department_user_ids=dept_user_ids,
            )
            resolver = BUILTIN_SCOPE_RESOLVERS[scope]
            return await resolver(ctx)

        if scope == DataScopeType.CUSTOM:
            payload = policy.scope_payload if isinstance(policy.scope_payload, dict) else {}
            resolver_name = (payload.get("resolver") or "").strip().lower()
            if not resolver_name:
                logger.warning(
                    "data_scope_custom_missing_resolver tenant_id={} user_id={} resource={}",
                    tenant_id,
                    user.id,
                    resource,
                )
                return Q(id=-1)
            custom = get_scope_resolver(resolver_name)
            if custom is None:
                logger.warning(
                    "data_scope_custom_unknown_resolver resolver={} tenant_id={} resource={}",
                    resolver_name,
                    tenant_id,
                    resource,
                )
                return Q(id=-1)
            ctx = ScopeResolveContext(
                tenant_id=tenant_id,
                user_id=user.id,
                resource=resource,
                profile=profile,
                scope_payload=payload,
                department_uuid=dept_uuid,
                department_uuids=dept_uuids,
                department_user_ids=dept_user_ids,
            )
            return await custom(ctx)

        logger.warning(
            "data_scope_unknown_type scope_type={} tenant_id={} resource={}",
            scope,
            tenant_id,
            resource,
        )
        return Q(id=-1)

    @classmethod
    def _role_is_external_partner(cls, role: Any) -> bool:
        return (
            (getattr(role, "role_type", "") or "").strip().lower() == "external"
            and bool((getattr(role, "external_partner_type", "") or "").strip())
        )

    @classmethod
    async def _filter_roles_with_function_resource(
        cls,
        tenant_id: int,
        roles: list[Any],
        resource_key: str,
    ) -> list[Any]:
        from core.services.authorization.permission_policy_service import PermissionPolicyService

        memo = _request_memo()
        role_uuids = sorted(
            {
                (getattr(role, "uuid", None) or "").strip()
                for role in roles
                if (getattr(role, "uuid", None) or "").strip()
            }
        )
        cache_key = f"grant:{int(tenant_id)}:{resource_key}:{','.join(role_uuids)}"
        cached = memo.get(cache_key)
        if cached is not None:
            return cached

        granted = await PermissionPolicyService.filter_roles_granting_resource(
            tenant_id,
            roles,
            resource_key,
        )
        memo[cache_key] = granted
        return granted

    @classmethod
    async def _external_partner_q_for_role(
        cls,
        *,
        tenant_id: int,
        user: User,
        profile: Any,
        role: Any,
    ) -> Q | None:
        code_field = (getattr(profile, "partner_code_field", None) or "").strip()
        if not code_field:
            return None
        dimension = (getattr(role, "external_partner_type", "") or "").strip().lower()
        if not dimension:
            return None
        codes = await UserDataScopeBindingService.list_scope_codes(
            tenant_id=tenant_id,
            user_id=user.id,
            dimension=dimension,
        )
        if not codes:
            return Q(id=-1)
        return Q(**{f"{code_field}__in": codes})

    @classmethod
    async def _apply_no_explicit_policies(
        cls,
        queryset,
        *,
        tenant_id: int,
        user: User,
        resource_key: str,
        profile: Any,
        roles: list[Any],
    ):
        default_external_q = await cls._default_external_partner_q(
            tenant_id=tenant_id,
            user=user,
            profile=profile,
            roles=roles,
        )
        if default_external_q is not None:
            return queryset.filter(default_external_q)
        default_resolver = (getattr(profile, "no_policy_default_resolver", None) or "").strip().lower()
        if default_resolver:
            custom = get_scope_resolver(default_resolver)
            if custom is not None:
                ctx = ScopeResolveContext(
                    tenant_id=tenant_id,
                    user_id=user.id,
                    resource=resource_key,
                    profile=profile,
                    scope_payload=None,
                    department_uuid=None,
                    department_user_ids=[user.id],
                )
                part = await custom(ctx)
                if part is not None:
                    return queryset.filter(part)
        # 授予角色都没有显式策略 = 全部（客户等资源先走 no_policy_default_resolver）。
        # 收紧须显式落库 SELF / 部门 / 自定义。
        return queryset

    @classmethod
    async def _q_for_internal_role_without_policy(
        cls,
        *,
        tenant_id: int,
        user: User,
        resource_key: str,
        profile: Any,
        dept_uuids: list[str],
        dept_user_ids: list[int],
    ) -> Q | None:
        """厂内角色未落库数据策略时的范围。None 表示全部，不追加过滤。"""
        default_resolver = (getattr(profile, "no_policy_default_resolver", None) or "").strip().lower()
        if not default_resolver:
            return None
        custom = get_scope_resolver(default_resolver)
        if custom is None:
            return None
        ctx = ScopeResolveContext(
            tenant_id=tenant_id,
            user_id=user.id,
            resource=resource_key,
            profile=profile,
            scope_payload=None,
            department_uuid=dept_uuids[0] if dept_uuids else None,
            department_uuids=dept_uuids,
            department_user_ids=dept_user_ids,
        )
        return await custom(ctx)

    @classmethod
    async def apply(
        cls,
        queryset,
        *,
        tenant_id: int,
        user: User,
        resource: str,
    ):
        """
        对 QuerySet 施加数据权限。

        多角色唯一路径：EffectiveAccessService 先并集角色授权，再按授予该资源的角色
        取更大的数据范围。任一角色为全部（显式 scope_all，或厂内未落库且无默认解析器）
        则整单不过滤；否则各角色范围 OR。禁止按角色循环扫权限表。
        """
        from core.services.authorization.effective_access_service import EffectiveAccessService

        cls._ensure_builtin_resolvers()
        access = await EffectiveAccessService.get(
            user.id,
            tenant_id,
            user=user,
        )
        if access.is_admin_bypass:
            return queryset

        resource_key = normalize_resource_key(resource)
        profile = get_resource_profile(resource_key)
        roles_for_scope = access.roles_for_data_scope(resource_key)
        if not roles_for_scope:
            # 无角色授予该资源功能：拒绝行可见（禁止再走「无策略=全部」）
            return queryset.filter(id=-1)

        granted_role_uuids = [
            (getattr(role, "uuid", None) or "").strip()
            for role in roles_for_scope
            if (getattr(role, "uuid", None) or "").strip()
        ]
        policies = await cls._load_policies(tenant_id, granted_role_uuids, resource_key)
        grant_source_key = resolve_data_scope_function_grant_resource(resource_key)
        if not policies and grant_source_key != resource_key:
            policies = await cls._load_policies(tenant_id, granted_role_uuids, grant_source_key)
        policies_by_role: dict[str, list[DataPermissionPolicy]] = {}
        for policy in policies:
            role_uuid = (getattr(policy, "role_uuid", None) or "").strip()
            if not role_uuid:
                continue
            policies_by_role.setdefault(role_uuid, []).append(policy)

        if not policies:
            return await cls._apply_no_explicit_policies(
                queryset,
                tenant_id=tenant_id,
                user=user,
                resource_key=resource_key,
                profile=profile,
                roles=roles_for_scope,
            )

        dept_uuids, dept_user_ids = await cls._department_context(tenant_id, user)
        any_unrestricted = False
        q_parts: list[Q] = []
        partner_field = (getattr(profile, "partner_code_field", None) or "").strip()
        for role in roles_for_scope:
            role_uuid = (getattr(role, "uuid", None) or "").strip()
            if not role_uuid:
                continue
            role_policies = policies_by_role.get(role_uuid, [])
            # 外协 + 单据合作方编码画像：可见范围是绑定编码，不是登记人。
            # 「本人」会把厂内代登记的合同/验收单藏掉（设备制造商只能看到自己当 reporter 的行）。
            if cls._role_is_external_partner(role) and partner_field:
                if any((p.scope_type or "").strip().lower() == DataScopeType.ALL for p in role_policies):
                    any_unrestricted = True
                    break
                part = await cls._external_partner_q_for_role(
                    tenant_id=tenant_id,
                    user=user,
                    profile=profile,
                    role=role,
                )
                if part is not None:
                    q_parts.append(part)
                continue

            if not role_policies:
                # 有合作方编码的外协已在上方按绑定编码并入。
                # 无编码画像的外协、以及厂内未落库且无默认解析器：矩阵默认全部，大于本人/本部门。
                if cls._role_is_external_partner(role):
                    any_unrestricted = True
                    break
                part = await cls._q_for_internal_role_without_policy(
                    tenant_id=tenant_id,
                    user=user,
                    resource_key=resource_key,
                    profile=profile,
                    dept_uuids=dept_uuids,
                    dept_user_ids=dept_user_ids,
                )
                if part is None:
                    any_unrestricted = True
                    break
                q_parts.append(part)
                continue

            if any((p.scope_type or "").strip().lower() == DataScopeType.ALL for p in role_policies):
                any_unrestricted = True
                break

            for policy in role_policies:
                part = await cls._policy_to_q(
                    policy,
                    tenant_id=tenant_id,
                    user=user,
                    resource=resource_key,
                    profile=profile,
                    dept_uuids=dept_uuids,
                    dept_user_ids=dept_user_ids,
                )
                if part is None:
                    any_unrestricted = True
                    break
                q_parts.append(part)
            if any_unrestricted:
                break

        if any_unrestricted:
            return queryset

        if not q_parts:
            return queryset.filter(id=-1)

        combined = q_parts[0]
        for part in q_parts[1:]:
            combined |= part

        from core.config.audit_registry import entry_by_resource
        from core.services.approval.approval_data_scope import list_pending_approver_entity_ids

        audit_entry = entry_by_resource(resource_key)
        if audit_entry and model_has_field(queryset.model, "id"):
            pending_entity_ids = await list_pending_approver_entity_ids(
                tenant_id,
                user.id,
                audit_entry.entity_type,
            )
            if pending_entity_ids:
                combined |= Q(id__in=sorted(pending_entity_ids))

        return queryset.filter(combined)

    @classmethod
    async def row_visible(
        cls,
        row: Any,
        *,
        tenant_id: int,
        user: User,
        resource: str,
    ) -> bool:
        if row is None:
            return False
        if await cls._admin_bypass(user, tenant_id):
            return True
        model = row.__class__
        pk = getattr(row, "id", None)
        if pk is None:
            return False
        qs = model.filter(id=pk)
        if model_has_field(model, "tenant_id"):
            qs = qs.filter(tenant_id=tenant_id)
        if model_has_field(model, "deleted_at"):
            qs = qs.filter(deleted_at__isnull=True)
        scoped = await cls.apply(qs, tenant_id=tenant_id, user=user, resource=resource)
        if await scoped.exists():
            return True

        from core.config.audit_registry import entry_by_resource
        from core.services.approval.approval_data_scope import user_is_pending_approver_for_entity

        audit_entry = entry_by_resource(resource)
        if audit_entry:
            return await user_is_pending_approver_for_entity(
                tenant_id,
                user.id,
                audit_entry.entity_type,
                int(pk),
            )
        return False

    @classmethod
    async def assert_row_visible(
        cls,
        row: Any,
        *,
        tenant_id: int,
        user: User,
        resource: str,
    ) -> None:
        if await cls.row_visible(row, tenant_id=tenant_id, user=user, resource=resource):
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ACCESS_DENIED",
                "message": "权限不足",
                "details": {
                    "reason": "data_scope_denied",
                    "resource": normalize_resource_key(resource),
                },
            },
        )

    @classmethod
    async def assert_partner_code_writable(
        cls,
        *,
        tenant_id: int,
        user: User,
        resource: str,
        partner_code: str | None,
        dimension: str,
    ) -> None:
        """外协/供应商等维度：在仅合作方数据范围下，写入的编码须在用户绑定列表中。"""
        if await cls._admin_bypass(user, tenant_id):
            return
        code = (partner_code or "").strip()
        if not code:
            return

        resource_key = normalize_resource_key(resource)
        role_uuids = await cls._load_role_uuids(user.id, tenant_id)
        policies = await cls._load_policies(tenant_id, role_uuids, resource_key)
        if not policies:
            return
        if any((p.scope_type or "").strip().lower() == DataScopeType.ALL for p in policies):
            return

        needs_partner_check = False
        for policy in policies:
            scope = (policy.scope_type or "").strip().lower()
            if scope == DataScopeType.CUSTOM:
                payload = policy.scope_payload if isinstance(policy.scope_payload, dict) else {}
                resolver = (payload.get("resolver") or "").strip().lower()
                if resolver in {"partner", "outsourced_unit", "supplier", "customer", "manufacturer"}:
                    needs_partner_check = True
                    break

        if not needs_partner_check:
            return

        await UserDataScopeBindingService.assert_codes_allowed(
            tenant_id=tenant_id,
            user_id=user.id,
            dimension=dimension,
            codes=[code],
        )

    @classmethod
    async def filter_model_ids_visible(
        cls,
        model: Type[Model],
        ids: Iterable[int],
        *,
        tenant_id: int,
        user: User,
        resource: str,
    ) -> list[int]:
        id_list = [int(x) for x in ids if x is not None]
        if not id_list:
            return []
        qs = model.filter(id__in=id_list, tenant_id=tenant_id)
        if model_has_field(model, "deleted_at"):
            qs = qs.filter(deleted_at__isnull=True)
        scoped = await cls.apply(qs, tenant_id=tenant_id, user=user, resource=resource)
        visible = await scoped.values_list("id", flat=True)
        return [int(x) for x in visible]
