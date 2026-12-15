"""
审批流程管理服务模块

提供审批流程的 CRUD 操作。
"""

from typing import Optional, List, Dict, Any, Set
from uuid import UUID
from datetime import datetime

from loguru import logger
from tortoise.exceptions import IntegrityError
from tortoise.expressions import Q

from core.models.approval_process import ApprovalProcess
from core.models.approval_instance import ApprovalInstance
from core.schemas.approval_process import (
    ApprovalProcessCreate,
    ApprovalProcessUpdate,
    ApprovalProcessResponse,
)
from core.models.resource_category import RESOURCE_TYPE_APPROVAL_PROCESS
from core.services.resource.resource_category_service import ResourceCategoryService
from core.services.resource.resource_category_refs import read_category_uuid_name
from core.services.resource.collab_function_category_service import CollabFunctionCategoryService
from infra.exceptions.exceptions import NotFoundError, ValidationError
from core.config.audit_registry import (
    AuditEntry,
    all_entries as _audit_entries,
    is_auditable_node_key,
)
from core.schemas.approval_flow_schema import normalize_and_validate_flow
from core.services.approval.approval_app_override import resolve_audit_entry
from core.utils.timezone_utils import resolve_business_datetime


def _registry_canonical_names() -> Dict[str, str]:
    """审批流程规范名映射唯一来源：manifest.audit（node_key -> name），个人任务保留为全局。"""
    names: Dict[str, str] = {"personal_task": "个人任务"}
    for entry in _audit_entries():
        names[entry.node_key] = entry.name
    return names


class ApprovalProcessService:
    """
    审批流程管理服务类
    
    提供审批流程的 CRUD 操作。
    """
    
    # 唯一来源：manifest.audit（见 _registry_canonical_names）。不再保留历史 `*_audit` 别名。
    CANONICAL_PROCESS_NAMES: Dict[str, str] = _registry_canonical_names()

    @staticmethod
    def _normalize_name_token(value: Optional[str]) -> str:
        if not value:
            return ""
        return str(value).strip().lower().replace("-", "_").replace(" ", "_")

    @staticmethod
    def _resolve_canonical_name(code: Optional[str], name: Optional[str] = None) -> Optional[str]:
        """注册表流程的规范名真源：manifest.audit（node_key -> name）。"""
        _ = name  # 注册表内流程一律用规范名，不再保留旧中文/机名旁路
        code_key = ApprovalProcessService._normalize_name_token(code)
        if not code_key:
            return None
        return ApprovalProcessService.CANONICAL_PROCESS_NAMES.get(code_key)

    @staticmethod
    async def _normalize_process_name_if_needed(approval_process: ApprovalProcess) -> bool:
        """将注册表流程的 name/备注落成规范名；非注册表自定义流程不动。"""
        code = str(getattr(approval_process, "code", "") or "")
        canonical = ApprovalProcessService._resolve_canonical_name(code)
        if not canonical:
            return False
        update_fields: List[str] = []
        if getattr(approval_process, "name", None) != canonical:
            approval_process.name = canonical
            update_fields.append("name")
        if getattr(approval_process, "description", None) != canonical:
            approval_process.description = canonical
            update_fields.append("description")
        if not update_fields:
            return False
        update_fields.append("updated_at")
        await approval_process.save(update_fields=update_fields)
        return True

    @staticmethod
    async def normalize_registry_process_names(tenant_id: int) -> int:
        """将该租户全部注册表审批流程名称对齐为规范名。"""
        codes = list(ApprovalProcessService.CANONICAL_PROCESS_NAMES.keys())
        if not codes:
            return 0
        rows = await ApprovalProcess.filter(
            tenant_id=tenant_id,
            code__in=codes,
            deleted_at__isnull=True,
        ).only("id", "code", "name", "description", "updated_at")
        fixed = 0
        for row in rows:
            if await ApprovalProcessService._normalize_process_name_if_needed(row):
                fixed += 1
        return fixed

    @staticmethod
    async def get_approval_process_by_code(
        tenant_id: int,
        code: str,
    ) -> Optional[ApprovalProcess]:
        """按 code 获取审批流程（不受已安装应用范围过滤）。"""
        return await ApprovalProcess.filter(
            tenant_id=tenant_id,
            code=code,
            deleted_at__isnull=True,
        ).first()

    @staticmethod
    def build_audit_process_create_data(entry: AuditEntry) -> ApprovalProcessCreate:
        """按审核声明里的 template 构建单据审核流程（启用开关时按需创建）。

        entry 要用 ``resolve_audit_entry`` 按租户取：有应用覆盖时，模板是应用登记的那条链。
        """
        from core.config.audit_process_templates import build_flow_from_template

        try:
            nodes = build_flow_from_template(entry.template, entry.name)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc
        return ApprovalProcessCreate(
            name=entry.name,
            code=entry.node_key,
            description=entry.name,
            nodes=nodes,
            config={},
            is_active=False,
        )

    @staticmethod
    async def create_audit_process_for_node(tenant_id: int, node_key: str) -> ApprovalProcess:
        """为 manifest 可审核单据按需创建默认流程（code = node_key）。

        唯一约束是 ``(tenant_id, code)``，不含 deleted_at：软删残留会挡住新建。
        配置中心 list 会批量 ensure，遇软删须复活而非抛「代码已存在」拖垮整表。
        """
        if not is_auditable_node_key(node_key):
            raise ValidationError(f"单据节点 {node_key} 未在 manifest.audit 中声明")
        entry = await resolve_audit_entry(tenant_id, node_key)
        assert entry is not None  # is_auditable_node_key 已保证声明存在
        existing = await ApprovalProcessService.get_approval_process_by_code(tenant_id, node_key)
        if existing:
            return existing

        soft_deleted = await ApprovalProcess.filter(
            tenant_id=tenant_id,
            code=node_key,
            deleted_at__isnull=False,
        ).order_by("-deleted_at").first()
        if soft_deleted:
            data = ApprovalProcessService.build_audit_process_create_data(entry)
            soft_deleted.deleted_at = None
            soft_deleted.name = data.name
            soft_deleted.description = data.description
            soft_deleted.nodes = normalize_and_validate_flow(data.nodes)
            soft_deleted.config = data.config or {}
            soft_deleted.is_active = False
            await soft_deleted.save()
            logger.info(
                "复活软删审批流程 tenant={} code={} id={}",
                tenant_id,
                node_key,
                soft_deleted.id,
            )
            return soft_deleted

        data = ApprovalProcessService.build_audit_process_create_data(entry)
        try:
            return await ApprovalProcessService.create_approval_process(tenant_id, data)
        except ValidationError:
            # 并发 ensure / 竞态：另一请求已插入同 code，或软删残留刚被其它请求复活
            raced = await ApprovalProcessService.get_approval_process_by_code(tenant_id, node_key)
            if raced:
                return raced
            soft = await ApprovalProcess.filter(
                tenant_id=tenant_id,
                code=node_key,
                deleted_at__isnull=False,
            ).order_by("-deleted_at").first()
            if soft:
                soft.deleted_at = None
                soft.name = data.name
                soft.description = data.description
                soft.nodes = normalize_and_validate_flow(data.nodes)
                soft.config = data.config or {}
                soft.is_active = False
                await soft.save()
                return soft
            raise

    @staticmethod
    def build_approval_process_response(
        approval_process: ApprovalProcess,
    ) -> ApprovalProcessResponse:
        category_uuid, category_name = read_category_uuid_name(approval_process)
        payload = {
            key: getattr(approval_process, key)
            for key in (
                "uuid",
                "tenant_id",
                "name",
                "code",
                "description",
                "nodes",
                "config",
                "is_active",
                "version",
                "published_version",
                "draft_nodes",
                "created_at",
                "updated_at",
            )
        }
        payload["category_uuid"] = category_uuid
        payload["category_name"] = category_name
        return ApprovalProcessResponse.model_validate(payload)

    @staticmethod
    async def create_approval_process(
        tenant_id: int,
        data: ApprovalProcessCreate
    ) -> ApprovalProcess:
        """
        创建审批流程
        
        Args:
            tenant_id: 组织ID
            data: 审批流程创建数据
            
        Returns:
            ApprovalProcess: 创建的审批流程对象
            
        Raises:
            ValidationError: 当流程代码已存在时抛出
        """
        try:
            payload = data.model_dump(exclude={"category_uuid"})
            category_id = None
            if data.category_uuid:
                category_id = await ResourceCategoryService().resolve_category_id(
                    tenant_id,
                    RESOURCE_TYPE_APPROVAL_PROCESS,
                    data.category_uuid,
                )
            elif data.code:
                category_id = await CollabFunctionCategoryService().resolve_category_id_for_approval(
                    tenant_id,
                    data.code,
                )
            canonical_name = ApprovalProcessService._resolve_canonical_name(
                payload.get("code"),
                payload.get("name"),
            )
            if canonical_name:
                payload["name"] = canonical_name
                payload["description"] = canonical_name
            raw_nodes = payload.get("nodes")
            node_list = (
                raw_nodes.get("nodes")
                if isinstance(raw_nodes, dict)
                else None
            )
            if not node_list:
                # 列表「新建」只填元数据；空图补开始→结束骨架，节点在设计器中完善
                payload["nodes"] = normalize_and_validate_flow(
                    ApprovalProcessService._default_skeleton_nodes()
                )
            else:
                payload["nodes"] = normalize_and_validate_flow(raw_nodes)
            approval_process = ApprovalProcess(
                tenant_id=tenant_id,
                category_id=category_id,
                **payload
            )
            await approval_process.save()
            await approval_process.fetch_related("category")
            return approval_process
        except IntegrityError as exc:
            detail = str(exc)
            # COPY 显式 id 后序列未对齐会撞 pkey，不能误报成「代码已存在」
            if "pkey" in detail.lower() or "_pkey" in detail.lower():
                raise ValidationError(
                    f"审批流程主键冲突（常见于备份恢复后序列未对齐）: {detail}"
                ) from exc
            raced = await ApprovalProcessService.get_approval_process_by_code(
                tenant_id, data.code
            )
            if raced:
                return raced
            soft = await ApprovalProcess.filter(
                tenant_id=tenant_id,
                code=data.code,
                deleted_at__isnull=False,
            ).order_by("-deleted_at").first()
            if soft:
                # 直接复活：勿经 create_audit_process_for_node（非 manifest 节点会 ValidationError）
                soft.deleted_at = None
                soft.name = payload.get("name") or data.name
                soft.description = payload.get("description") or soft.name
                soft.nodes = payload.get("nodes") or normalize_and_validate_flow(
                    data.nodes or ApprovalProcessService._default_skeleton_nodes()
                )
                soft.config = payload.get("config") or data.config or {}
                soft.is_active = False
                soft.category_id = category_id
                await soft.save()
                await soft.fetch_related("category")
                return soft
            raise ValidationError(f"审批流程代码 {data.code} 已存在") from exc
    
    @staticmethod
    async def get_approval_process_by_uuid(
        tenant_id: int,
        uuid: str
    ) -> ApprovalProcess:
        """
        根据UUID获取审批流程
        
        Args:
            tenant_id: 组织ID
            uuid: 审批流程UUID
            
        Returns:
            ApprovalProcess: 审批流程对象
            
        Raises:
            NotFoundError: 当审批流程不存在时抛出
        """
        approval_process = await ApprovalProcess.filter(
            tenant_id=tenant_id,
            uuid=uuid,
            deleted_at__isnull=True
        ).first()
        
        if not approval_process:
            raise NotFoundError("审批流程不存在")

        await approval_process.fetch_related("category")
        return approval_process
    
    @staticmethod
    def _codes_matching_canonical_keyword(keyword: str) -> List[str]:
        """按 manifest.audit 规范名命中流程 code（列表展示名真源，避免库内机名搜不到）。"""
        text = (keyword or "").strip().lower()
        if not text:
            return []
        matched: List[str] = []
        for code, name in ApprovalProcessService.CANONICAL_PROCESS_NAMES.items():
            name_l = str(name or "").lower()
            if text in name_l or text in str(code).lower():
                matched.append(code)
        return matched

    @staticmethod
    def _apply_approval_process_keyword(query, keyword: Optional[str]):
        """名称/代码/描述 OR 规范中文名对应的 code。"""
        text = (keyword or "").strip()
        if not text:
            return query
        cond = (
            Q(name__icontains=text)
            | Q(code__icontains=text)
            | Q(description__icontains=text)
        )
        canonical_codes = ApprovalProcessService._codes_matching_canonical_keyword(text)
        if canonical_codes:
            cond |= Q(code__in=canonical_codes)
        return query.filter(cond)

    @staticmethod
    async def _build_list_query(
        tenant_id: int,
        is_active: Optional[bool] = None,
        keyword: Optional[str] = None,
        installed_app_codes: Optional[Set[str]] = None,
        category_uuid: Optional[UUID] = None,
        no_category: bool = False,
    ):
        """列表与计数共用的筛选。不在这里读节点 JSON。"""
        query = ApprovalProcess.filter(
            tenant_id=tenant_id,
            deleted_at__isnull=True,
        )
        if is_active is not None:
            query = query.filter(is_active=is_active)
        query = ApprovalProcessService._apply_approval_process_keyword(query, keyword)
        if no_category:
            query = query.filter(category_id__isnull=True)
        elif category_uuid:
            category_id = await ResourceCategoryService().resolve_category_id(
                tenant_id,
                RESOURCE_TYPE_APPROVAL_PROCESS,
                category_uuid,
            )
            query = query.filter(category_id=category_id)
        if installed_app_codes is not None:
            from core.config.audit_registry import all_entries
            from core.services.system.installed_feature_scope import (
                approval_process_code_visible_for_installed_apps,
            )

            hidden_codes = [
                entry.node_key
                for entry in all_entries()
                if not approval_process_code_visible_for_installed_apps(
                    entry.node_key,
                    installed_app_codes,
                )
            ]
            if hidden_codes:
                query = query.filter(~Q(code__in=hidden_codes))
        return query

    async def list_approval_processes(
        tenant_id: int,
        skip: int = 0,
        limit: int = 100,
        is_active: Optional[bool] = None,
        keyword: Optional[str] = None,
        installed_app_codes: Optional[Set[str]] = None,
        for_audit_config: bool = False,
        category_uuid: Optional[UUID] = None,
        no_category: bool = False,
        summary: bool = False,
    ) -> List[ApprovalProcess]:
        """
        获取审批流程列表
        
        Args:
            tenant_id: 组织ID
            skip: 跳过数量
            limit: 限制数量
            is_active: 是否启用筛选
            installed_app_codes: 已安装应用代码；未含快制造时隐藏其域内预设流程代码
            summary: 为真时不读取节点与配置 JSON
            
        Returns:
            List[ApprovalProcess]: 审批流程列表
        """
        await ApprovalProcessService.normalize_registry_process_names(tenant_id)
        query = await ApprovalProcessService._build_list_query(
            tenant_id,
            is_active=is_active,
            keyword=keyword,
            installed_app_codes=installed_app_codes,
            category_uuid=category_uuid,
            no_category=no_category,
        )
        listed = query.order_by("-created_at").offset(skip).limit(limit)
        if summary:
            listed = listed.only(
                "id",
                "uuid",
                "tenant_id",
                "name",
                "code",
                "description",
                "is_active",
                "version",
                "published_version",
                "created_at",
                "updated_at",
                "category_id",
            )
        return await listed.prefetch_related("category").all()

    async def count_approval_processes(
        tenant_id: int,
        is_active: Optional[bool] = None,
        keyword: Optional[str] = None,
        installed_app_codes: Optional[Set[str]] = None,
        category_uuid: Optional[UUID] = None,
        no_category: bool = False,
    ) -> int:
        """与列表同一套筛选的总数。不拉节点 JSON，也不做名称回写。"""
        query = await ApprovalProcessService._build_list_query(
            tenant_id,
            is_active=is_active,
            keyword=keyword,
            installed_app_codes=installed_app_codes,
            category_uuid=category_uuid,
            no_category=no_category,
        )
        return await query.count()
    
    @staticmethod
    async def update_approval_process(
        tenant_id: int,
        uuid: str,
        data: ApprovalProcessUpdate
    ) -> ApprovalProcess:
        """
        更新审批流程
        
        Args:
            tenant_id: 组织ID
            uuid: 审批流程UUID
            data: 审批流程更新数据
            
        Returns:
            ApprovalProcess: 更新后的审批流程对象
            
        Raises:
            NotFoundError: 当审批流程不存在时抛出
        """
        approval_process = await ApprovalProcessService.get_approval_process_by_uuid(tenant_id, uuid)
        
        update_data = data.model_dump(
            exclude_unset=True,
            exclude={"category_uuid"},
        )
        if "category_uuid" in data.model_fields_set:
            if data.category_uuid is None:
                approval_process.category_id = None
            else:
                approval_process.category_id = await ResourceCategoryService().resolve_category_id(
                    tenant_id,
                    RESOURCE_TYPE_APPROVAL_PROCESS,
                    data.category_uuid,
                )
        if "name" in update_data:
            canonical_name = ApprovalProcessService._resolve_canonical_name(
                getattr(approval_process, "code", None),
                update_data.get("name"),
            )
            if canonical_name:
                update_data["name"] = canonical_name
        if "nodes" in update_data and update_data["nodes"] is not None:
            from core.services.approval.audit_config_pending_guard import (
                AUDIT_CONFIG_PENDING_BLOCK_MESSAGE,
                count_pending_for_process_id,
            )

            normalized = normalize_and_validate_flow(update_data["nodes"])
            pending_count = await count_pending_for_process_id(
                tenant_id, int(approval_process.id)
            )
            if pending_count > 0:
                raise ValidationError(AUDIT_CONFIG_PENDING_BLOCK_MESSAGE)
            update_data["nodes"] = normalized
            approval_process.draft_nodes = None
        for key, value in update_data.items():
            setattr(approval_process, key, value)
        
        await approval_process.save()
        await ApprovalProcessService._normalize_process_name_if_needed(approval_process)
        await approval_process.fetch_related("category")
        return approval_process
    
    @staticmethod
    async def publish_approval_process(tenant_id: int, uuid: str) -> ApprovalProcess:
        """发布流程草稿：将有进行中实例时写入 draft_nodes 的变更应用到 nodes，并递增版本。"""
        from core.services.approval.audit_config_pending_guard import (
            AUDIT_CONFIG_PENDING_BLOCK_MESSAGE,
            count_pending_for_process_id,
        )

        approval_process = await ApprovalProcessService.get_approval_process_by_uuid(tenant_id, uuid)
        pending_count = await count_pending_for_process_id(
            tenant_id, int(approval_process.id)
        )
        if pending_count > 0:
            raise ValidationError(AUDIT_CONFIG_PENDING_BLOCK_MESSAGE)
        if approval_process.draft_nodes:
            approval_process.nodes = normalize_and_validate_flow(approval_process.draft_nodes)
            approval_process.draft_nodes = None
        next_ver = (approval_process.published_version or 1) + 1
        approval_process.version = next_ver
        approval_process.published_version = next_ver
        await approval_process.save()
        return approval_process
    
    @staticmethod
    async def delete_approval_process(
        tenant_id: int,
        uuid: str
    ) -> None:
        """
        删除审批流程（软删除）
        
        Args:
            tenant_id: 组织ID
            uuid: 审批流程UUID
            
        Raises:
            NotFoundError: 当审批流程不存在时抛出
        """
        approval_process = await ApprovalProcessService.get_approval_process_by_uuid(tenant_id, uuid)

        approval_process.deleted_at = resolve_business_datetime()
        await approval_process.save()

    @staticmethod
    def _default_skeleton_nodes() -> Dict[str, Any]:
        """空白流程骨架：开始 → 结束（供列表新建后进入设计器）。"""
        return {
            "nodes": [
                {
                    "id": "start",
                    "type": "start",
                    "position": {"x": 250, "y": 50},
                    "data": {"label": "开始", "layoutDirection": "vertical"},
                },
                {
                    "id": "end",
                    "type": "end",
                    "position": {"x": 250, "y": 350},
                    "data": {"label": "结束", "layoutDirection": "vertical"},
                },
            ],
            "edges": [
                {"id": "e-start-end", "source": "start", "target": "end"},
            ],
        }

    @staticmethod
    async def upgrade_pristine_process_to_template(
        tenant_id: int,
        node_key: str,
    ) -> bool:
        """若流程仍是旧「单级 manager」默认图，且该租户在这节点上的模板已升级，则按模板重写节点。

        模板按租户解析（应用登记的客户链只对启用了该应用的租户生效）。
        仅在无进行中实例、且图未被租户改过时升级；禁止按业务 node_key 硬编码旁路。
        """
        from core.config.audit_process_templates import (
            build_flow_from_template,
            is_pristine_simple_default,
        )

        entry = await resolve_audit_entry(tenant_id, node_key)
        if not entry or entry.template in {"simple", "sme"}:
            return False
        process = await ApprovalProcessService.get_approval_process_by_code(tenant_id, node_key)
        if not process:
            return False
        if not is_pristine_simple_default(process.nodes, label=entry.name):
            return False
        has_running = await ApprovalInstance.filter(
            tenant_id=tenant_id,
            process_id=process.id,
            status="pending",
            deleted_at__isnull=True,
        ).exists()
        if has_running:
            return False
        try:
            nodes = build_flow_from_template(entry.template, entry.name)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc
        process.nodes = normalize_and_validate_flow(nodes)
        await process.save(update_fields=["nodes", "updated_at"])
        return True

