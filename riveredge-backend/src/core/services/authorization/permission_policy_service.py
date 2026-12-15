"""数据权限与字段权限策略服务。"""

from __future__ import annotations

import re
from contextvars import ContextVar
from decimal import Decimal, InvalidOperation
from uuid import uuid4
from typing import Any, Iterable, Sequence

from core.config.field_permission_resource_registry import (
    FIELD_KIND_AMOUNT,
    FIELD_KIND_PARTY_NAME,
    columns_for_kind,
    columns_for_resource,
    field_names_for_resource,
    is_valid_field_policy,
    resolve_policy_kind,
    resources_with_field_policies,
)
from core.models.data_permission_policy import DataPermissionPolicy, DataScopeType
from core.models.field_name_alias import FieldNameAlias
from core.models.field_permission_policy import FieldMaskLevel, FieldPermissionPolicy
from core.models.permission import Permission, PermissionType
from core.models.role import Role
from core.models.role_permission import RolePermission
from core.models.user_role import UserRole
from core.services.authorization.data_scope_resource_registry import get_resource_profile
from core.config.permission_action_spec import canonical_action
from core.services.authorization.menu_resource_resolver import (
    is_generic_menu_permission_code,
    normalize_permission_code,
    parse_permission_code,
)
from core.services.authorization.permission_registry_service import PermissionRegistryService
from core.security.ttl_lru_cache import TtlLruCache
from core.utils.process_cache import register_process_cache
from core.schemas.permission_policy import (
    DataPermissionPolicyResponse,
    DataPermissionPolicyUpsert,
    FieldPermissionPolicyResponse,
    FieldPermissionPolicyUpsert,
)
from core.utils.timezone_utils import now_utc
from infra.infrastructure.database.database import get_db_connection
from infra.exceptions.exceptions import ValidationError
from tortoise.transactions import in_transaction
from tortoise.exceptions import IntegrityError
from tortoise import connections

# 同一请求内（列表逐行脱敏、多资源合并）复用角色 / 字段别名 / 有效掩码的加载结果；
# 与 EffectiveAccessService、DataScopeService 的请求级 memo 同一惯例（uvicorn 每请求独立任务上下文）。
_FIELD_MASK_REQUEST_MEMO: ContextVar[dict[str, Any] | None] = ContextVar(
    "field_mask_request_memo",
    default=None,
)


def _request_memo() -> dict[str, Any]:
    memo = _FIELD_MASK_REQUEST_MEMO.get()
    if memo is None:
        memo = {}
        _FIELD_MASK_REQUEST_MEMO.set(memo)
    return memo


# 进程内 L1（缓存分层 L1，权限类）：字段掩码每个列表响应都要算一次，一次 4 条 SQL（角色、角色行、
# 别名、策略）。按权限版本号作键，版本变化立即失效；TTL 兜住别名这类不走版本号的变更。
_FIELD_MASK_L1: TtlLruCache[dict[str, dict[str, str]]] = TtlLruCache(max_size=4096)


def invalidate_field_mask_cache() -> None:
    _FIELD_MASK_L1.clear()


register_process_cache("field_mask", invalidate_field_mask_cache)


async def _create_policy_row(model, **values):
    """隔离可恢复的唯一键冲突，保证外层事务仍可查询并复用已有策略。"""
    conn = connections.get("default")
    savepoint = f"policy_insert_{uuid4().hex}"
    await conn.execute_query(f"SAVEPOINT {savepoint}")
    try:
        return await model.create(**values)
    except BaseException:
        await conn.execute_query(f"ROLLBACK TO SAVEPOINT {savepoint}")
        raise
    finally:
        await conn.execute_query(f"RELEASE SAVEPOINT {savepoint}")


class PermissionPolicyService:
    # 角色仅授「回显」时不配置字段权限（宿主引用回显，无完整单据页）。
    _FIELD_POLICY_SOLE_DISPLAY_ACTIONS = frozenset({"display"})

    DATA_SCOPE_TYPES = {
        DataScopeType.ALL,
        DataScopeType.DEPARTMENT,
        DataScopeType.SELF,
        DataScopeType.CUSTOM,
    }
    FIELD_MASK_LEVELS = {
        FieldMaskLevel.FULL,
        FieldMaskLevel.MASKED,
        FieldMaskLevel.HIDDEN,
    }
    FIELD_CANONICAL_ALIAS_MAP = {
        "amountwithtax": "amount_with_tax",
        "amount_with_tax": "amount_with_tax",
        "amountwithouttax": "amount_without_tax",
        "amount_without_tax": "amount_without_tax",
        "untaxedamount": "amount_without_tax",
        "untaxed_amount": "amount_without_tax",
        "totalamount": "total_amount",
        "total_amount": "total_amount",
        "taxamount": "tax_amount",
        "tax_amount": "tax_amount",
        "unitprice": "unit_price",
        "unit_price": "unit_price",
        "customername": "customer_name",
        "customer_name": "customer_name",
        "clientname": "customer_name",
        "client_name": "customer_name",
        "suppliername": "supplier_name",
        "supplier_name": "supplier_name",
        "defaultsupplierid": "default_supplier_id",
        "default_supplier_id": "default_supplier_id",
        "defaultsuppliername": "default_supplier_name",
        "default_supplier_name": "default_supplier_name",
        "defaultsuppliers": "default_suppliers",
        "partyname": FIELD_KIND_PARTY_NAME,
        "party_name": FIELD_KIND_PARTY_NAME,
    }
    # 策略类（角色页可配）+ 展开列（运行时脱敏）
    BUILTIN_MASKED_FIELD_NAMES = {
        FIELD_KIND_AMOUNT,
        FIELD_KIND_PARTY_NAME,
        *columns_for_kind(FIELD_KIND_AMOUNT),
        *columns_for_kind(FIELD_KIND_PARTY_NAME),
    }
    FIELD_LABEL_MAP = {
        FIELD_KIND_AMOUNT: "金额",
        FIELD_KIND_PARTY_NAME: "客户/供应商名称",
        "total_amount": "总金额",
        "tax_amount": "税额",
        "untaxed_amount": "未税金额",
        "amount_with_tax": "含税金额",
        "amount_without_tax": "未税金额",
        "unit_price": "单价",
        "price": "价格",
        "customer_name": "客户名称",
        "supplier_name": "供应商名称",
        "default_supplier_id": "默认供应商",
        "default_supplier_name": "默认供应商名称",
    }

    @classmethod
    def _masked_fields_for_resource(cls, resource: str) -> frozenset[str]:
        """角色页 synthetic：仅返回策略类（amount / party_name）。"""
        return field_names_for_resource(cls._normalize_resource(resource))

    @classmethod
    def _is_valid_field_policy_pair(cls, resource: str, field_name: str) -> bool:
        kind = cls.canonicalize_field_policy_kind(field_name)
        if not kind:
            return False
        return is_valid_field_policy(cls._normalize_resource(resource), kind)

    @classmethod
    def canonicalize_field_policy_kind(cls, raw: str) -> str:
        """细字段或策略类 → 策略类键；无法识别返回空串。"""
        canonical = cls.canonicalize_field_name(raw)
        return resolve_policy_kind(canonical) or ""

    @staticmethod
    def _normalize_resource(raw: str) -> str:
        return (raw or "").strip().lower()

    @classmethod
    def canonicalize_field_name(cls, raw: str) -> str:
        name = (raw or "").strip()
        if not name:
            return ""
        snake = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", name).replace("-", "_").replace(" ", "_").lower()
        snake = re.sub(r"_+", "_", snake).strip("_")
        compact = snake.replace("_", "")
        return cls.FIELD_CANONICAL_ALIAS_MAP.get(snake) or cls.FIELD_CANONICAL_ALIAS_MAP.get(compact) or snake

    @staticmethod
    def invalidate_request_memo() -> None:
        """字段策略写入后清空本请求的 memo，保证同一请求内后续读取看到新策略。"""
        _FIELD_MASK_REQUEST_MEMO.set({})

    @classmethod
    async def _load_tenant_field_alias_map(cls, tenant_id: int) -> dict[str, str]:
        memo = _request_memo()
        cache_key = f"field_alias_map:{int(tenant_id)}"
        cached = memo.get(cache_key)
        if cached is not None:
            return dict(cached)
        rows = await FieldNameAlias.filter(
            tenant_id=tenant_id,
            is_active=True,
            deleted_at__isnull=True,
        ).all()
        mapping: dict[str, str] = {}
        for row in rows:
            src = cls.canonicalize_field_name(row.source_name)
            target = cls.canonicalize_field_name(row.canonical_name)
            if src and target:
                mapping[src] = target
                mapping[src.replace("_", "")] = target
        memo[cache_key] = dict(mapping)
        return mapping

    @classmethod
    def _canonicalize_field_name_with_aliases(cls, raw: str, alias_map: dict[str, str]) -> str:
        canonical = cls.canonicalize_field_name(raw)
        if not canonical:
            return ""
        compact = canonical.replace("_", "")
        return alias_map.get(canonical) or alias_map.get(compact) or canonical

    @classmethod
    def field_name_display_label(cls, field_name: str) -> str:
        kind = cls.canonicalize_field_policy_kind(field_name) or cls.canonicalize_field_name(
            field_name
        )
        return cls.FIELD_LABEL_MAP.get(kind, kind)

    @classmethod
    def _permission_code_to_resource_key(cls, code: str) -> str | None:
        """功能权限码 → 数据/字段策略资源键 app:resource（与前端 permissionCodeToResourceKey 一致）。"""
        norm = (code or "").strip().lower()
        if not norm or is_generic_menu_permission_code(norm):
            return None
        parts = [p for p in norm.split(":") if p]
        if len(parts) < 3:
            return None
        app = parts[0]
        resource = ":".join(parts[1:-1])
        if not app or not resource:
            return None
        return f"{app}:{resource}"

    @classmethod
    async def _collect_allowed_function_resources(cls, tenant_id: int) -> set[str]:
        defs = await PermissionRegistryService.collect_definitions(tenant_id=tenant_id)
        out: set[str] = set()
        for code in defs.keys():
            key = cls._permission_code_to_resource_key(code)
            if key:
                out.add(cls._normalize_resource(key))
        return out

    @classmethod
    def _resource_keys_from_permission_codes(cls, codes: Iterable[str]) -> set[str]:
        keys: set[str] = set()
        for code in codes:
            key = cls._permission_code_to_resource_key(code)
            if key:
                keys.add(cls._normalize_resource(key))
        return keys

    @classmethod
    def _granted_actions_by_resource_from_codes(
        cls, codes: Iterable[str]
    ) -> dict[str, set[str]]:
        """功能权限码 → 各 app:resource 已授动作集合。"""
        by_resource: dict[str, set[str]] = {}
        for raw in codes:
            code = normalize_permission_code(raw)
            if not code or is_generic_menu_permission_code(code):
                continue
            parsed = parse_permission_code(code)
            if not parsed:
                continue
            app, resource, action = parsed
            if not app or not resource or not action:
                continue
            key = cls._normalize_resource(f"{app}:{resource}")
            by_resource.setdefault(key, set()).add(canonical_action(action))
        return by_resource

    @classmethod
    def _resource_keys_with_only_display_action(cls, codes: Iterable[str]) -> set[str]:
        """已授动作仅为 display 的资源（排除字段权限配置与掩码默认范围）。"""
        by_resource = cls._granted_actions_by_resource_from_codes(codes)
        return {
            key
            for key, actions in by_resource.items()
            if actions and actions <= cls._FIELD_POLICY_SOLE_DISPLAY_ACTIONS
        }

    @classmethod
    async def _collect_role_display_only_field_policy_resources(
        cls, tenant_id: int, role_uuid: str
    ) -> set[str]:
        from core.services.authorization.role_permission_matrix_service import (
            RolePermissionMatrixService,
        )

        role = await Role.filter(
            uuid=role_uuid,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        ).first()
        if not role:
            return set()
        pool = await RolePermissionMatrixService._load_function_permission_pool(tenant_id)
        granted_codes = await RolePermissionMatrixService._granted_function_codes_for_role(
            tenant_id, role, pool
        )
        return cls._resource_keys_with_only_display_action(granted_codes)

    @classmethod
    async def _collect_role_granted_function_resources(
        cls, tenant_id: int, role_uuid: str
    ) -> set[str]:
        """
        角色已授予功能权限对应的 app:resource（数据/字段权限页唯一范围）。

        与功能权限矩阵树同一套推导（``RolePermissionMatrixService.collect_granted_resource_keys_for_role``），
        对齐前端 ``collectGrantedResourceOptionsFromGrantTree``；禁止再扁平扫 RolePermission 旁路树上未勾选的码。
        """
        from core.services.authorization.role_permission_matrix_service import (
            RolePermissionMatrixService,
        )

        defs = await PermissionRegistryService.collect_definitions(tenant_id=tenant_id)
        allowed = cls._resource_keys_from_permission_codes(defs.keys())
        tree_keys = await RolePermissionMatrixService.collect_granted_resource_keys_for_role(
            tenant_id, role_uuid
        )
        return {cls._normalize_resource(k) for k in tree_keys if k} & allowed

    @classmethod
    async def filter_roles_granting_resource(
        cls,
        tenant_id: int,
        roles: Sequence[Any],
        resource: str,
    ) -> list[Any]:
        """
        筛出已授予指定 app:resource 功能权限的角色。

        热路径（列表 DataScope、菜单徽章数十次 apply）只查「映射到该资源的权限码」
        （通常十余个 action），禁止把角色上全部权限行（可数千）拉进内存再过滤。
        """
        from core.services.authorization.menu_resource_resolver import (
            normalize_permission_code,
        )
        from core.services.authorization.role_service import RoleService

        normalized = cls._normalize_resource(resource)
        if not normalized or not roles:
            return []

        defs = await PermissionRegistryService.collect_definitions(tenant_id=tenant_id)
        resource_codes = {
            normalize_permission_code(code)
            for code in defs.keys()
            if cls._permission_code_to_resource_key(code) == normalized
        }
        resource_codes.discard("")
        if not resource_codes:
            return []

        uuid_to_role: dict[str, Any] = {}
        for role in roles:
            role_uuid = (getattr(role, "uuid", None) or "").strip()
            if role_uuid:
                uuid_to_role[role_uuid] = role
        if not uuid_to_role:
            return []

        db_roles = await Role.filter(
            uuid__in=list(uuid_to_role.keys()),
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        ).all()
        if not db_roles:
            return []

        granted_uuids: set[str] = set()
        need_perm_check: list[Any] = []
        for role in db_roles:
            role_uuid = (getattr(role, "uuid", None) or "").strip()
            if not role_uuid:
                continue
            if RoleService._is_admin_system_role(role):
                granted_uuids.add(role_uuid)
            else:
                need_perm_check.append(role)

        if need_perm_check:
            role_ids = [int(role.id) for role in need_perm_check]
            id_to_uuid = {
                int(role.id): (getattr(role, "uuid", None) or "").strip()
                for role in need_perm_check
            }
            resource_perm_ids = await Permission.filter(
                tenant_id=tenant_id,
                code__in=list(resource_codes),
                deleted_at__isnull=True,
                deprecated_at__isnull=True,
                permission_type=PermissionType.FUNCTION,
            ).values_list("id", flat=True)
            perm_id_list = [int(pid) for pid in resource_perm_ids]
            if perm_id_list:
                hit_role_ids = await RolePermission.filter(
                    role_id__in=role_ids,
                    permission_id__in=perm_id_list,
                ).distinct().values_list("role_id", flat=True)
                for rid in hit_role_ids:
                    role_uuid = id_to_uuid.get(int(rid)) or ""
                    if role_uuid:
                        granted_uuids.add(role_uuid)

        return [uuid_to_role[u] for u in uuid_to_role if u in granted_uuids]

    @classmethod
    async def _user_has_granted_function_resource(
        cls,
        tenant_id: int,
        user_id: int,
        resource: str,
    ) -> bool:
        """当前用户（多角色并集）是否已授予指定 app:resource 的功能权限。"""
        from core.services.authorization.effective_access_service import EffectiveAccessService

        normalized = cls._normalize_resource(resource)
        if not normalized:
            return False
        access = await EffectiveAccessService.get(user_id, tenant_id)
        return access.grants_resource(normalized)

    @classmethod
    async def list_data_policies(cls, tenant_id: int, role_uuid: str) -> list[DataPermissionPolicyResponse]:
        rows = await DataPermissionPolicy.filter(
            tenant_id=tenant_id,
            role_uuid=role_uuid,
            deleted_at__isnull=True,
        ).order_by("resource")
        role_resources = await cls._collect_role_granted_function_resources(
            tenant_id, role_uuid
        )
        explicit = [
            DataPermissionPolicyResponse.model_validate(r)
            for r in rows
            if cls._normalize_resource(r.resource) in role_resources
        ]
        explicit_map = {cls._normalize_resource(r.resource): r for r in explicit}
        role = await Role.filter(uuid=role_uuid, tenant_id=tenant_id).first()
        synthesized: list[DataPermissionPolicyResponse] = []
        now = now_utc()
        for resource in sorted(role_resources):
            if resource in explicit_map:
                continue
            scope_type, scope_payload = cls._implicit_scope_for_resource(role, resource)
            synthesized.append(
                DataPermissionPolicyResponse(
                    uuid=f"builtin:{role_uuid}:{resource}",
                    role_uuid=role_uuid,
                    resource=resource,
                    scope_type=scope_type,
                    scope_payload=scope_payload,
                    created_at=now,
                    updated_at=now,
                )
            )
        return explicit + synthesized

    @classmethod
    def _implicit_scope_for_resource(
        cls,
        role: Role | None,
        resource: str,
    ) -> tuple[str, dict[str, Any] | None]:
        """未显式配置时 DataScopeService 实际施加的范围（须与 _apply_no_explicit_policies 一致）。"""
        profile = get_resource_profile(resource)
        dimension = (getattr(role, "external_partner_type", "") or "").strip().lower()
        is_external = (getattr(role, "role_type", "") or "").strip().lower() == "external"
        code_field = (getattr(profile, "partner_code_field", None) or "").strip()
        if is_external and dimension and code_field:
            return DataScopeType.CUSTOM, {
                "resolver": "partner",
                "dimension": dimension,
                "code_field": code_field,
            }
        default_resolver = (getattr(profile, "no_policy_default_resolver", None) or "").strip().lower()
        if default_resolver:
            return DataScopeType.CUSTOM, {"resolver": default_resolver}
        return DataScopeType.ALL, None

    @classmethod
    async def save_data_policies(
        cls,
        tenant_id: int,
        role_uuid: str,
        items: Iterable[DataPermissionPolicyUpsert],
    ) -> list[DataPermissionPolicyResponse]:
        allowed = await cls._collect_allowed_function_resources(tenant_id=tenant_id)
        role_resources = await cls._collect_role_granted_function_resources(
            tenant_id, role_uuid
        )
        now = now_utc()
        desired: dict[str, DataPermissionPolicyUpsert] = {}
        for item in items:
            scope = item.scope_type.strip().lower()
            if scope not in cls.DATA_SCOPE_TYPES:
                raise ValidationError(f"无效数据范围类型: {item.scope_type}")
            resource = cls._normalize_resource(item.resource)
            if resource not in allowed:
                raise ValidationError(f"无效数据权限资源（非真源资源）: {item.resource}")
            if resource not in role_resources:
                raise ValidationError(
                    f"数据权限资源未在功能权限中勾选: {item.resource}"
                )
            payload = item.scope_payload if scope == DataScopeType.CUSTOM else None
            if scope == DataScopeType.CUSTOM:
                resolver = ""
                if isinstance(payload, dict):
                    resolver = str(payload.get("resolver") or "").strip()
                if not resolver:
                    raise ValidationError(
                        'scope_custom 须在 scope_payload 中指定 resolver，'
                        '例如 {"resolver": "outsourced_unit"} 或 {"resolver": "partner", "dimension": "supplier"}'
                    )
            # scope_all 与其它范围一样落库：外协角色的默认范围是「按绑定合作方」，
            # 若用「策略行不存在」表示「全部」，管理员选的「全部」就会被默认收敛吃掉。
            desired[resource] = DataPermissionPolicyUpsert(
                resource=resource,
                scope_type=scope,
                scope_payload=payload,
            )

        async with in_transaction():
            existing = await DataPermissionPolicy.filter(
                tenant_id=tenant_id,
                role_uuid=role_uuid,
            ).order_by("-updated_at", "-id")
            existing_by_key: dict[str, DataPermissionPolicy] = {}
            for row in existing:
                key = cls._normalize_resource(row.resource)
                if not key:
                    continue
                prev = existing_by_key.get(key)
                if prev is None:
                    existing_by_key[key] = row
                else:
                    prev_active = prev.deleted_at is None
                    row_active = row.deleted_at is None
                    if row_active and not prev_active:
                        existing_by_key[key] = row
                    elif row_active == prev_active and (row.updated_at, row.id) > (
                        prev.updated_at,
                        prev.id,
                    ):
                        existing_by_key[key] = row

            for key, item in desired.items():
                row = existing_by_key.get(key)
                if row:
                    row.resource = key
                    row.scope_type = item.scope_type
                    row.scope_payload = item.scope_payload
                    row.deleted_at = None
                    await row.save(
                        update_fields=["resource", "scope_type", "scope_payload", "deleted_at", "updated_at"]
                    )
                    existing_by_key[key] = row
                    continue
                try:
                    created = await _create_policy_row(
                        DataPermissionPolicy,
                        tenant_id=tenant_id,
                        role_uuid=role_uuid,
                        resource=key,
                        scope_type=item.scope_type,
                        scope_payload=item.scope_payload,
                    )
                    existing_by_key[key] = created
                except IntegrityError:
                    conflict = await DataPermissionPolicy.filter(
                        tenant_id=tenant_id,
                        role_uuid=role_uuid,
                        resource=key,
                    ).order_by("-updated_at", "-id").first()
                    if not conflict:
                        raise
                    conflict.resource = key
                    conflict.scope_type = item.scope_type
                    conflict.scope_payload = item.scope_payload
                    conflict.deleted_at = None
                    await conflict.save(
                        update_fields=[
                            "resource",
                            "scope_type",
                            "scope_payload",
                            "deleted_at",
                            "updated_at",
                        ]
                    )
                    existing_by_key[key] = conflict

            active_rows = await DataPermissionPolicy.filter(
                tenant_id=tenant_id,
                role_uuid=role_uuid,
                deleted_at__isnull=True,
            )
            seen_desired: set[str] = set()
            for row in active_rows:
                key = cls._normalize_resource(row.resource)
                if key not in desired:
                    row.deleted_at = now
                    await row.save(update_fields=["deleted_at", "updated_at"])
                    continue
                if key in seen_desired:
                    row.deleted_at = now
                    await row.save(update_fields=["deleted_at", "updated_at"])
                    continue
                seen_desired.add(key)

        return await cls.list_data_policies(tenant_id=tenant_id, role_uuid=role_uuid)

    @classmethod
    async def list_field_policies(cls, tenant_id: int, role_uuid: str) -> list[FieldPermissionPolicyResponse]:
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        rows = await FieldPermissionPolicy.filter(
            tenant_id=tenant_id,
            role_uuid=role_uuid,
            deleted_at__isnull=True,
        ).order_by("resource", "field_name")
        field_policy_resources = await cls._role_field_policy_resource_keys(
            tenant_id, role_uuid
        )
        visible_rows = [
            r
            for r in rows
            if cls._normalize_resource(r.resource) in field_policy_resources
            and cls._is_valid_field_policy_pair(r.resource, r.field_name)
        ]
        priority = {
            FieldMaskLevel.FULL: 0,
            FieldMaskLevel.MASKED: 1,
            FieldMaskLevel.HIDDEN: 2,
        }
        dedup: dict[tuple[str, str], FieldPermissionPolicy] = {}
        for r in visible_rows:
            resource = cls._normalize_resource(r.resource)
            kind = cls.canonicalize_field_policy_kind(
                cls._canonicalize_field_name_with_aliases(r.field_name, alias_map)
            )
            if not kind:
                continue
            key = (resource, kind)
            prev = dedup.get(key)
            if prev is None:
                dedup[key] = r
                continue
            prev_level = priority.get(prev.mask_level, 0)
            row_level = priority.get(r.mask_level, 0)
            if row_level > prev_level or (
                row_level == prev_level and (r.updated_at, r.id) > (prev.updated_at, prev.id)
            ):
                dedup[key] = r
        visible_rows = list(dedup.values())
        existing_keys = {
            (
                cls._normalize_resource(r.resource),
                cls.canonicalize_field_policy_kind(
                    cls._canonicalize_field_name_with_aliases(r.field_name, alias_map)
                ),
            )
            for r in visible_rows
        }

        # 与「数据权限」页一致：按功能权限已授权资源生成内置字段策略，而非仅已保存的数据策略。
        normalized_resources = sorted(field_policy_resources)

        synthetic = cls._build_synthetic_field_policy_responses(
            role_uuid=role_uuid,
            resources=normalized_resources,
            existing_keys=existing_keys,
            alias_map=alias_map,
        )
        normalized_existing: list[FieldPermissionPolicyResponse] = []
        for r in visible_rows:
            kind = cls.canonicalize_field_policy_kind(
                cls._canonicalize_field_name_with_aliases(r.field_name, alias_map)
            )
            normalized_existing.append(
                FieldPermissionPolicyResponse(
                    uuid=r.uuid,
                    role_uuid=r.role_uuid,
                    resource=cls._normalize_resource(r.resource),
                    field_name=kind,
                    field_label=cls.field_name_display_label(kind),
                    mask_level=r.mask_level,
                    created_at=r.created_at,
                    updated_at=r.updated_at,
                )
            )
        return normalized_existing + synthetic

    @classmethod
    async def _role_field_policy_resource_keys(cls, tenant_id: int, role_uuid: str) -> set[str]:
        """功能权限已勾选 ∩ 字段权限注册表；排除仅授回显的资源。"""
        allowed = await cls._collect_allowed_function_resources(tenant_id)
        role_resources = await cls._collect_role_granted_function_resources(tenant_id, role_uuid)
        display_only = await cls._collect_role_display_only_field_policy_resources(
            tenant_id, role_uuid
        )
        return (
            role_resources
            & allowed
            & set(resources_with_field_policies())
        ) - display_only

    @classmethod
    def _build_synthetic_field_policy_responses(
        cls,
        *,
        role_uuid: str,
        resources: Iterable[str],
        existing_keys: set[tuple[str, str]],
        alias_map: dict[str, str],
    ) -> list[FieldPermissionPolicyResponse]:
        synthetic: list[FieldPermissionPolicyResponse] = []
        now = now_utc()
        synthetic_keys: set[tuple[str, str]] = set()
        for resource in resources:
            normalized_resource = cls._normalize_resource(resource)
            if not normalized_resource:
                continue
            for field_name in sorted(cls._masked_fields_for_resource(normalized_resource)):
                kind = cls.canonicalize_field_policy_kind(
                    cls._canonicalize_field_name_with_aliases(field_name, alias_map)
                )
                if not kind:
                    continue
                key = (normalized_resource, kind)
                if key in existing_keys or key in synthetic_keys:
                    continue
                synthetic_keys.add(key)
                synthetic.append(
                    FieldPermissionPolicyResponse(
                        uuid=f"builtin:{role_uuid}:{normalized_resource}:{kind}",
                        role_uuid=role_uuid,
                        resource=normalized_resource,
                        field_name=kind,
                        field_label=cls.field_name_display_label(kind),
                        mask_level=FieldMaskLevel.FULL,
                        created_at=now,
                        updated_at=now,
                    )
                )
        return synthetic

    @classmethod
    def _field_policy_key(
        cls,
        resource: str,
        field_name: str,
        alias_map: dict[str, str],
    ) -> tuple[str, str] | None:
        normalized_resource = cls._normalize_resource(resource)
        aliased = cls._canonicalize_field_name_with_aliases(field_name, alias_map)
        kind = cls.canonicalize_field_policy_kind(aliased)
        if not kind:
            return None
        return normalized_resource, kind

    @classmethod
    def _pick_preferred_field_policy_row(
        cls,
        prev: FieldPermissionPolicy,
        row: FieldPermissionPolicy,
    ) -> FieldPermissionPolicy:
        prev_active = prev.deleted_at is None
        row_active = row.deleted_at is None
        if row_active and not prev_active:
            return row
        if prev_active and not row_active:
            return prev
        if (row.updated_at, row.id) > (prev.updated_at, prev.id):
            return row
        return prev

    @classmethod
    async def _upsert_field_policy_row(
        cls,
        *,
        tenant_id: int,
        role_uuid: str,
        item: FieldPermissionPolicyUpsert,
        existing_by_key: dict[tuple[str, str], FieldPermissionPolicy],
        key: tuple[str, str],
    ) -> None:
        row = existing_by_key.get(key)
        if row:
            row.resource = item.resource
            row.field_name = item.field_name
            row.mask_level = item.mask_level
            row.deleted_at = None
            await row.save(
                update_fields=["resource", "field_name", "mask_level", "deleted_at", "updated_at"]
            )
            existing_by_key[key] = row
            return

        try:
            created = await _create_policy_row(
                FieldPermissionPolicy,
                tenant_id=tenant_id,
                role_uuid=role_uuid,
                resource=item.resource,
                field_name=item.field_name,
                mask_level=item.mask_level,
            )
            existing_by_key[key] = created
            return
        except IntegrityError:
            # 唯一约束含已软删行：禁止 INSERT，须复用同键行
            conflict = await FieldPermissionPolicy.filter(
                tenant_id=tenant_id,
                role_uuid=role_uuid,
                resource=item.resource,
                field_name=item.field_name,
            ).order_by("-updated_at", "-id").first()
            if not conflict:
                raise
            conflict.resource = item.resource
            conflict.field_name = item.field_name
            conflict.mask_level = item.mask_level
            conflict.deleted_at = None
            await conflict.save(
                update_fields=["resource", "field_name", "mask_level", "deleted_at", "updated_at"]
            )
            existing_by_key[key] = conflict

    @classmethod
    async def save_field_policies(
        cls,
        tenant_id: int,
        role_uuid: str,
        items: Iterable[FieldPermissionPolicyUpsert],
    ) -> list[FieldPermissionPolicyResponse]:
        allowed = await cls._collect_allowed_function_resources(tenant_id=tenant_id)
        field_policy_resources = await cls._role_field_policy_resource_keys(
            tenant_id, role_uuid
        )
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        now = now_utc()
        explicit: dict[tuple[str, str], FieldPermissionPolicyUpsert] = {}
        for item in items:
            level = item.mask_level.strip().lower()
            if level not in cls.FIELD_MASK_LEVELS:
                raise ValidationError(f"无效字段权限级别: {item.mask_level}")
            resource = cls._normalize_resource(item.resource)
            if resource not in allowed:
                raise ValidationError(f"无效字段权限资源（非真源资源）: {item.resource}")
            if resource not in field_policy_resources:
                raise ValidationError(
                    f"字段权限资源未在功能权限中勾选: {item.resource}"
                )
            key = cls._field_policy_key(item.resource, item.field_name, alias_map)
            if not key:
                raise ValidationError("字段名不能为空")
            if not cls._is_valid_field_policy_pair(key[0], key[1]):
                raise ValidationError(
                    f"字段权限资源/字段不在真源注册表: {item.resource} / {item.field_name}"
                )
            # 默认字段权限为“明文”：full 不落库，仅在显式收敛(masked/hidden)时保存策略。
            # field_name 一律落策略类键（amount / party_name）。
            if level != FieldMaskLevel.FULL:
                explicit[key] = FieldPermissionPolicyUpsert(
                    resource=key[0],
                    field_name=key[1],
                    mask_level=level,
                )

        desired_keys = set(explicit.keys())

        async with in_transaction():
            existing = await FieldPermissionPolicy.filter(
                tenant_id=tenant_id,
                role_uuid=role_uuid,
            ).order_by("-updated_at", "-id")
            existing_by_key: dict[tuple[str, str], FieldPermissionPolicy] = {}
            for row in existing:
                key = cls._field_policy_key(row.resource, row.field_name, alias_map)
                if not key:
                    continue
                prev = existing_by_key.get(key)
                if prev is None:
                    existing_by_key[key] = row
                else:
                    existing_by_key[key] = cls._pick_preferred_field_policy_row(prev, row)

            for key, item in explicit.items():
                await cls._upsert_field_policy_row(
                    tenant_id=tenant_id,
                    role_uuid=role_uuid,
                    item=item,
                    existing_by_key=existing_by_key,
                    key=key,
                )

            active_rows = await FieldPermissionPolicy.filter(
                tenant_id=tenant_id,
                role_uuid=role_uuid,
                deleted_at__isnull=True,
            )
            seen_desired: set[tuple[str, str]] = set()
            for row in active_rows:
                key = cls._field_policy_key(row.resource, row.field_name, alias_map)
                if not key:
                    continue
                if key not in desired_keys:
                    row.deleted_at = now
                    await row.save(update_fields=["deleted_at", "updated_at"])
                    continue
                if key in seen_desired:
                    row.deleted_at = now
                    await row.save(update_fields=["deleted_at", "updated_at"])
                    continue
                seen_desired.add(key)

        cls.invalidate_request_memo()
        role = await Role.filter(
            uuid=role_uuid,
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        ).first()
        if role:
            from core.services.authorization.permission_version_service import PermissionVersionService
            from core.services.authorization.role_service import RoleService

            await PermissionVersionService.bump(tenant_id=tenant_id, user_id=None)
            await RoleService._bump_role_users_permission_version(
                role_id=role.id, tenant_id=tenant_id
            )

        return await cls.list_field_policies(tenant_id=tenant_id, role_uuid=role_uuid)

    @classmethod
    async def canonicalize_field_policies(
        cls,
        tenant_id: int,
        role_uuid: str | None = None,
    ) -> dict[str, int]:
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        query = FieldPermissionPolicy.filter(tenant_id=tenant_id, deleted_at__isnull=True)
        if role_uuid:
            query = query.filter(role_uuid=role_uuid)
        rows = await query.order_by("role_uuid", "resource", "updated_at", "id").all()
        if not rows:
            return {"scanned": 0, "updated": 0, "merged_deleted": 0}

        priority = {
            FieldMaskLevel.FULL: 0,
            FieldMaskLevel.MASKED: 1,
            FieldMaskLevel.HIDDEN: 2,
        }
        grouped: dict[tuple[str, str, str], list[FieldPermissionPolicy]] = {}
        for row in rows:
            resource = cls._normalize_resource(row.resource)
            kind = cls.canonicalize_field_policy_kind(
                cls._canonicalize_field_name_with_aliases(row.field_name, alias_map)
            )
            if not kind or not is_valid_field_policy(resource, kind):
                continue
            key = (row.role_uuid, resource, kind)
            grouped.setdefault(key, []).append(row)

        updated = 0
        merged_deleted = 0
        now = now_utc()
        for (_role_uuid, resource, kind), items in grouped.items():
            keeper = max(
                items,
                key=lambda x: (priority.get(x.mask_level, 0), x.updated_at, x.id),
            )
            for row in items:
                if row.id == keeper.id:
                    continue
                row.deleted_at = now
                await row.save(update_fields=["deleted_at", "updated_at"])
                merged_deleted += 1
            if (
                keeper.resource != resource
                or keeper.field_name != kind
                or keeper.mask_level != max(
                    (x.mask_level for x in items),
                    key=lambda lv: priority.get(lv, 0),
                )
            ):
                keeper.resource = resource
                keeper.field_name = kind
                keeper.mask_level = max(
                    (x.mask_level for x in items),
                    key=lambda lv: priority.get(lv, 0),
                )
                await keeper.save(
                    update_fields=["resource", "field_name", "mask_level", "updated_at"]
                )
                updated += 1

        # 无法映射到策略类的历史细字段：软删
        for row in rows:
            kind = cls.canonicalize_field_policy_kind(
                cls._canonicalize_field_name_with_aliases(row.field_name, alias_map)
            )
            resource = cls._normalize_resource(row.resource)
            if kind and is_valid_field_policy(resource, kind):
                continue
            if row.deleted_at is None:
                row.deleted_at = now
                await row.save(update_fields=["deleted_at", "updated_at"])
                merged_deleted += 1

        return {"scanned": len(rows), "updated": updated, "merged_deleted": merged_deleted}

    @classmethod
    async def canonicalize_field_policies_all_tenants(cls) -> dict[str, Any]:
        conn = await get_db_connection()
        try:
            tenant_rows = await conn.fetch(
                """
                SELECT id
                FROM infra_tenants
                WHERE status = 'active'
                ORDER BY id ASC
                """
            )
        finally:
            await conn.close()
        summary = {"tenant_count": len(tenant_rows), "scanned": 0, "updated": 0, "merged_deleted": 0, "failed": 0}
        details: list[dict[str, Any]] = []
        for row in tenant_rows:
            tenant_id = int(row["id"])
            try:
                result = await cls.canonicalize_field_policies(tenant_id=tenant_id, role_uuid=None)
                summary["scanned"] += int(result.get("scanned", 0))
                summary["updated"] += int(result.get("updated", 0))
                summary["merged_deleted"] += int(result.get("merged_deleted", 0))
                details.append({"tenant_id": tenant_id, "ok": True, "result": result})
            except Exception as exc:
                summary["failed"] += 1
                details.append({"tenant_id": tenant_id, "ok": False, "error": str(exc)})
        return {"summary": summary, "tenants": details}

    @classmethod
    async def _collect_user_role_uuids(cls, tenant_id: int, user_id: int) -> list[str]:
        memo = _request_memo()
        cache_key = f"user_role_uuids:{int(tenant_id)}:{int(user_id)}"
        cached = memo.get(cache_key)
        if cached is not None:
            return list(cached)
        rows = await UserRole.filter(user_id=user_id).prefetch_related("role")
        out: list[str] = []
        for row in rows:
            role = getattr(row, "role", None)
            if role and role.tenant_id == tenant_id and role.deleted_at is None:
                out.append(str(role.uuid))
        result = sorted(set(out))
        memo[cache_key] = tuple(result)
        return result

    @classmethod
    def _coerce_masked_numeric_zero(cls, value: object) -> object | None:
        """金额/数量等标量：masked 须保持可进 Pydantic Decimal 的类型，禁止星号字符串。"""
        if isinstance(value, bool):
            return None
        if isinstance(value, Decimal):
            return Decimal("0")
        if isinstance(value, int):
            return 0
        if isinstance(value, float):
            return 0.0
        if isinstance(value, str):
            s = value.strip()
            if not s:
                return None
            try:
                Decimal(s)
            except InvalidOperation:
                return None
            return Decimal("0")
        return None

    @classmethod
    def _apply_single_mask(cls, value: object, level: str) -> object:
        if level == FieldMaskLevel.HIDDEN:
            return None
        if level != FieldMaskLevel.MASKED:
            return value
        if value is None:
            return None
        numeric_zero = cls._coerce_masked_numeric_zero(value)
        if numeric_zero is not None:
            return numeric_zero
        raw = str(value)
        if len(raw) <= 2:
            return "*" * len(raw)
        return f"{raw[0]}{'*' * (len(raw) - 2)}{raw[-1]}"

    @classmethod
    async def _collect_user_granted_field_policy_resources(
        cls, tenant_id: int, user_id: int
    ) -> set[str]:
        """用户多角色并集已授、且 manifest 真源存在的 app:resource（字段权限默认 full 的范围）。"""
        from core.services.authorization.effective_access_service import (
            ALL_RESOURCES_MARKER,
            EffectiveAccessService,
        )

        allowed = await cls._collect_allowed_function_resources(tenant_id=tenant_id)
        access = await EffectiveAccessService.get(user_id, tenant_id)
        granted = access.granted_resource_keys()
        if ALL_RESOURCES_MARKER in granted or access.is_admin_bypass:
            return set(allowed)
        display_only = cls._resource_keys_with_only_display_action(
            access.permission_codes
        )
        return (set(granted) & allowed) - display_only

    @classmethod
    def _merge_field_mask_levels(
        cls,
        nested: dict[str, dict[str, str]],
        *,
        resource: str,
        field: str,
        level: str,
    ) -> None:
        priority = {FieldMaskLevel.FULL: 0, FieldMaskLevel.MASKED: 1, FieldMaskLevel.HIDDEN: 2}
        prev = nested.get(resource, {}).get(field, FieldMaskLevel.FULL)
        if priority.get(level, 0) > priority.get(prev, 0):
            nested.setdefault(resource, {})[field] = level

    @classmethod
    async def get_user_effective_field_masks(
        cls,
        tenant_id: int,
        user_id: int,
        *,
        resource: str | None = None,
    ) -> dict[str, dict[str, str]]:
        """
        当前用户各业务资源下的有效字段掩码（多角色取最严格级别）。
        策略按两大类落库；返回时展开为单据列，便于 AmountDisplay / API 按列名命中。
        形如 {"kuaizhizao:quotation": {"tax_amount": "full", "unit_price": "masked", "customer_name": "full"}}。

        同一请求内按（组织, 用户, 资源）复用加载结果：列表逐行脱敏不再每行重查角色 / 别名 / 策略。
        请求之间走进程内 L1（按权限版本号作键），同一个用户连续请求不再每次 4 条 SQL。
        """
        memo = _request_memo()
        memo_key = (
            f"field_masks:{int(tenant_id)}:{int(user_id)}:"
            f"{cls._normalize_resource(resource) if resource else '*'}"
        )
        cached = memo.get(memo_key)
        if cached is not None:
            return {res: dict(cols) for res, cols in cached.items()}
        from core.services.authorization.permission_version_service import PermissionVersionService
        from infra.infrastructure.cache.cache import access_l1_ttl

        version = await PermissionVersionService.get_version(tenant_id=tenant_id, user_id=user_id)
        l1_ttl = access_l1_ttl()
        l1_key = f"{memo_key}:v{version}"
        if l1_ttl > 0:
            shared = _FIELD_MASK_L1.get(l1_key)
            if isinstance(shared, dict):
                memo[memo_key] = {res: dict(cols) for res, cols in shared.items()}
                return {res: dict(cols) for res, cols in shared.items()}
        masks = await cls._load_user_effective_field_masks(
            tenant_id=tenant_id, user_id=user_id, resource=resource
        )
        if l1_ttl > 0:
            _FIELD_MASK_L1.set(l1_key, {res: dict(cols) for res, cols in masks.items()}, ttl_seconds=l1_ttl)
        memo[memo_key] = {res: dict(cols) for res, cols in masks.items()}
        return masks

    @classmethod
    async def _load_user_effective_field_masks(
        cls,
        tenant_id: int,
        user_id: int,
        *,
        resource: str | None = None,
    ) -> dict[str, dict[str, str]]:
        role_uuids = await cls._collect_user_role_uuids(tenant_id=tenant_id, user_id=user_id)
        if not role_uuids:
            return {}
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        if resource:
            normalized_filter = cls._normalize_resource(resource)
            has_resource = await cls._user_has_granted_function_resource(
                tenant_id, user_id, normalized_filter
            )
            user_resources = {normalized_filter} if has_resource else set()
        else:
            user_resources = await cls._collect_user_granted_field_policy_resources(
                tenant_id, user_id
            )

        nested: dict[str, dict[str, str]] = {}
        for res in user_resources:
            for col in columns_for_resource(res):
                nested.setdefault(res, {})[col] = FieldMaskLevel.FULL
            # 同时保留策略类键，便于前端按 kind 解析
            for kind in field_names_for_resource(res):
                nested.setdefault(res, {})[kind] = FieldMaskLevel.FULL

        query = FieldPermissionPolicy.filter(
            tenant_id=tenant_id,
            role_uuid__in=role_uuids,
            deleted_at__isnull=True,
        )
        if resource:
            query = query.filter(resource=cls._normalize_resource(resource))
        policies = await query.all()
        for row in policies:
            res = cls._normalize_resource(row.resource)
            if res not in user_resources:
                continue
            aliased = cls._canonicalize_field_name_with_aliases(row.field_name, alias_map)
            kind = cls.canonicalize_field_policy_kind(aliased)
            if not kind or not cls._is_valid_field_policy_pair(res, kind):
                continue
            cls._merge_field_mask_levels(
                nested, resource=res, field=kind, level=row.mask_level
            )
            for col in columns_for_kind(kind):
                cls._merge_field_mask_levels(
                    nested, resource=res, field=col, level=row.mask_level
                )
        return nested

    @classmethod
    async def apply_field_masks_to_dict(
        cls,
        tenant_id: int,
        user_id: int,
        resource: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        all_masks = await cls.get_user_effective_field_masks(
            tenant_id=tenant_id,
            user_id=user_id,
            resource=resource,
        )
        effective = all_masks.get(cls._normalize_resource(resource), {})
        if not effective:
            return payload
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        out = dict(payload)
        for k, v in payload.items():
            canonical = cls._canonicalize_field_name_with_aliases(k, alias_map)
            level = effective.get(canonical)
            if not level:
                continue
            out[k] = cls._apply_single_mask(v, level)
        return out

    @classmethod
    def _apply_mask_levels(
        cls,
        payloads: list[dict[str, Any]],
        effective: dict[str, str],
        alias_map: dict[str, str],
    ) -> list[dict[str, Any]]:
        """按一个资源的有效掩码逐行套用；列名先按租户别名归一。"""
        if not effective:
            return payloads
        out_list: list[dict[str, Any]] = []
        for payload in payloads:
            out = dict(payload)
            for k, v in payload.items():
                canonical = cls._canonicalize_field_name_with_aliases(k, alias_map)
                level = effective.get(canonical)
                if not level:
                    continue
                out[k] = cls._apply_single_mask(v, level)
            out_list.append(out)
        return out_list

    @classmethod
    async def apply_field_masks_to_list(
        cls,
        tenant_id: int,
        user_id: int,
        resource: str,
        payloads: list[dict[str, Any]],
    ):
        """
        批量字段脱敏：一次加载用户有效策略与字段别名，避免列表逐行触发重复查询。
        """
        if not payloads:
            return payloads
        all_masks = await cls.get_user_effective_field_masks(
            tenant_id=tenant_id,
            user_id=user_id,
            resource=resource,
        )
        effective = all_masks.get(cls._normalize_resource(resource), {})
        if not effective:
            return payloads
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        return cls._apply_mask_levels(payloads, effective, alias_map)

    @classmethod
    async def apply_field_masks_to_resource_groups(
        cls,
        tenant_id: int,
        user_id: int,
        groups: Sequence[tuple[str, list[dict[str, Any]]]],
    ) -> list[list[dict[str, Any]]]:
        """
        一批不同资源的载荷一起脱敏（如关联单据一览里每类单据各一组）。

        用户有效策略与字段别名各取一次，查询数不随资源数变化；返回与 groups 一一对应的脱敏结果。
        """
        if not groups:
            return []
        all_masks = await cls.get_user_effective_field_masks(tenant_id=tenant_id, user_id=user_id)
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        return [
            cls._apply_mask_levels(payloads, all_masks.get(cls._normalize_resource(resource), {}), alias_map)
            for resource, payloads in groups
        ]

    @classmethod
    async def apply_material_field_masks_to_dict(
        cls,
        tenant_id: int,
        user_id: int,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """物料响应：默认供应商在 source_config 与 defaults.defaultSuppliers 内脱敏。"""
        resource = "master-data:material"
        all_masks = await cls.get_user_effective_field_masks(
            tenant_id=tenant_id,
            user_id=user_id,
            resource=resource,
        )
        effective = all_masks.get(resource, {})
        if not effective:
            return payload
        alias_map = await cls._load_tenant_field_alias_map(tenant_id=tenant_id)
        out = dict(payload)
        supplier_id_level = effective.get("default_supplier_id")
        for cfg_key in ("source_config", "sourceConfig"):
            cfg = out.get(cfg_key)
            if not isinstance(cfg, dict):
                continue
            cfg_out = dict(cfg)
            for key, value in cfg.items():
                canonical = cls._canonicalize_field_name_with_aliases(key, alias_map)
                level = effective.get(canonical)
                if level:
                    cfg_out[key] = cls._apply_single_mask(value, level)
            out[cfg_key] = cfg_out
        defaults = out.get("defaults")
        if isinstance(defaults, dict) and supplier_id_level:
            defs_out = dict(defaults)
            if "defaultSuppliers" in defs_out:
                defs_out["defaultSuppliers"] = cls._apply_single_mask(
                    defs_out["defaultSuppliers"], supplier_id_level
                )
            out["defaults"] = defs_out
        return out
