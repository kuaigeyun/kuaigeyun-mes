"""
RiverEdge App - SaaS平台主服务

作为平台宿主的后端服务，整合 infra 和 core 模块提供平台级和系统级功能。
"""

import os
import sys
import asyncio
import uuid
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from datetime import datetime
from loguru import logger

# 添加src目录到Python路径
src_path = Path(__file__).parent.parent
sys.path.insert(0, str(src_path))

from infra.config.infra_config import infra_settings
from infra.infrastructure.database.database import register_db
from tortoise import Tortoise
from core.services.application.application_registry_service import ApplicationRegistryService
from core.services.application.application_route_manager import init_route_manager
from core.services.interfaces.service_initializer import ServiceInitializer

# 导入所有平台级 API 路由
# 注意：SuperAdmin Auth已移除，使用Platform Admin Auth替代
from infra.api.tenants.tenants import router as tenants_router
from infra.api.tenants.public import router as tenants_public_router
from infra.api.packages.packages_config import router as packages_config_router
from infra.api.packages.packages import router as packages_router
from infra.api.infra_superadmin.infra_superadmin import router as infra_superadmin_router
from infra.api.infra_superadmin.auth import router as infra_superadmin_auth_router
from infra.api.auth.auth import router as auth_router
from infra.api.monitoring.statistics import router as monitoring_statistics_router
from infra.api.saved_searches.saved_searches import router as saved_searches_router
from infra.api.init.init_wizard import router as init_wizard_router
from infra.api.templates.templates import router as industry_template_router
from infra.api.platform_settings.platform_settings import router as platform_settings_router
from infra.api.license_center.license_center import router as license_center_router
from infra.api.station_logo_license.public import router as station_logo_license_public_router
from infra.api.platform_settings.public import router as platform_settings_public_router
from infra.api.client_releases.client_releases import public_router as client_releases_public_router
from infra.api.client_releases.client_releases import router as client_releases_router
from infra.api.client_releases.client_releases import tenant_router as client_releases_tenant_router
from infra.api.platform_settings.version import router as platform_version_router
from infra.api.platform_settings.provenance import router as platform_provenance_router
from infra.api.platform_settings.install_register import router as install_register_router
from infra.api.platform_settings.official_api_library import router as official_api_library_router
from infra.api.business_config.business_config import router as business_config_router
from infra.api.application_dedicated.application_dedicated import router as application_dedicated_router
from infra.api.sensitive_word_blacklist.sensitive_word_blacklist import (
    router as sensitive_word_blacklist_router,
)

# 导入所有系统级 API 路由（core）
import sys
sys.path.insert(0, str(Path(__file__).parent))

from core.api.users.users import router as users_router
from core.api.reference.display import router as reference_display_router
from core.api.roles.roles import router as roles_router
from core.api.permissions.permissions import router as permissions_router
from core.api.permissions.permission_policies import router as permission_policies_router
from core.api.access.policies import router as access_policies_router
from core.api.departments.departments import router as departments_router
from core.api.positions.positions import router as positions_router
# 设备管理已迁移到 apps/kuaizhizao
# from core.api.equipment.equipment import router as equipment_router
# from core.api.maintenance_plans.maintenance_plans import router as maintenance_plans_router
# from core.api.equipment_faults.equipment_faults import router as equipment_faults_router
# from core.api.molds.molds import router as molds_router
from core.api.data_dictionaries.data_dictionaries import router as data_dictionaries_router
from core.api.system_parameters.system_parameters import router as system_parameters_router
from core.api.code_rules.code_rules import router as code_rules_router
from core.api.enums.enums import router as enums_router
from core.api.code_rules.material_code_rules import router as material_code_rules_router
from core.api.variant_attributes.variant_attributes import router as variant_attributes_router
from core.api.custom_fields.custom_fields import router as custom_fields_router
from core.api.site_settings.site_settings import router as site_settings_router
from core.api.ai.router import router as ai_router
from core.api.invitation_codes.invitation_codes import router as invitation_codes_router
from core.api.languages.languages import router as languages_router
from core.api.applications.applications import router as applications_router
from core.api.application_dedicated_bindings.application_dedicated_bindings import (
    router as application_dedicated_bindings_core_router,
)
from core.api.menus.menus import router as menus_router
from core.api.ip_location import router as ip_location_router
from core.api.integration_configs.integration_configs import router as integration_configs_router
from core.api.files.files import router as files_router
from core.api.files.public import router as files_public_router
from core.api.apis.apis import router as apis_router
from core.api.data_sources.data_sources import router as data_sources_router
from core.api.application_connections.application_connections import router as application_connections_router
from core.api.integrations.wecom_receive import router as wecom_receive_router
from core.api.open_api import open_api_auth_router, open_api_admin_router
from core.api.mobile_jsapi.mobile_jsapi import router as mobile_jsapi_router
from core.api.connector_definitions.connector_definitions import router as connector_definitions_router
from core.api.datasets.datasets import router as datasets_router
from core.api.messages.message_configs import router as message_configs_router
from core.api.messages.message_templates import router as message_templates_router
from core.api.messages.messages import router as messages_router
from core.api.scheduled_tasks.scheduled_tasks import router as scheduled_tasks_router
from core.api.approval_processes import approval_processes_router, approval_instances_router
from core.api.uni_audit import uni_audit_router
from core.api.audit_bindings import audit_bindings_router
from core.api.tenant_init.tenant_init import router as tenant_init_router
from core.api.scripts.scripts import router as scripts_router
from core.api.print_templates.print_templates import router as print_templates_router
from core.api.print_devices.print_devices import router as print_devices_router
from core.api.working_hours_configs.working_hours_configs import router as working_hours_configs_router
from core.api.reports.report_templates import router as report_templates_router
from core.api.qrcode import router as qrcode_router
from core.api.realtime import realtime_router
from core.api.im import im_router
from core.api.user_profile.user_profile import router as user_profile_router
from core.api.user_preferences.user_preferences import router as user_preferences_router
from core.api.user_messages.user_messages import router as user_messages_router
from core.api.personal.mobile_inbox import router as mobile_inbox_router
from core.api.user_tasks.user_tasks import router as user_tasks_router
from core.api.data_backups.data_backups import router as data_backups_router
from core.api.operation_logs.operation_logs import router as operation_logs_router
from core.api.document_tracking import router as document_tracking_router
from core.api.document_time_rewrite import router as document_time_rewrite_router
from core.api.logistics import router as logistics_router
from core.api.login_logs.login_logs import router as login_logs_router
from core.api.online_users.online_users import router as online_users_router
from core.api.help_documents.help_documents import router as help_documents_router
from core.api.onboarding.onboarding import router as onboarding_router
from core.api.data_quality.data_quality import router as data_quality_router
from core.api.operation_guide.operation_guide import router as operation_guide_router
from core.api.launch_progress.launch_progress import router as launch_progress_router
from core.api.launch_checklist.launch_checklist import router as launch_checklist_router
from core.api.usage_analysis.usage_analysis import router as usage_analysis_router
from core.api.optimization_suggestion.optimization_suggestion import router as optimization_suggestion_router
from core.api.performance.performance import router as performance_router
from core.api.dashboard.business_board_title import router as business_board_title_router

# 插件管理器API
from core.api.plugin_manager.plugin_manager import router as plugin_manager_router

# 应用路由现在通过 ApplicationRegistryService 动态注册
# 无需手动导入应用路由模块

# Taskiq broker 任务定义（API 仅投递；事件处理器在 Worker 中按已安装应用懒加载）
try:
    import core.tasks.taskiq_app  # noqa: F401 — 注册 Taskiq broker 任务（run_event_pipeline 等）
except Exception as e:
    logger.warning(f"⚠️ Taskiq 模块预加载失败: {e}")

# 获取运行模式 - 默认为SaaS模式
MODE = os.getenv("MODE", "saas")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期管理"""
    # 注册 Tortoise ORM 数据库连接（后续并行任务依赖此步骤）
    await register_db(app)
    logger.info("✅ Tortoise ORM 已注册")

    # 请求内查询去重（缓存分层 L0）。必须晚于 SQL 审计钩子安装：被去重的调用不会再到达审计，
    # X-SQL-Count 反映的仍是真正发到数据库的条数。
    from infra.infrastructure.database.request_query_dedup import install_asyncpg

    install_asyncpg()

    # 同步初始化：httpx 全局客户端与路由管理器不需要 await，放在早期避免被 gather 序列化
    try:
        from infra.infrastructure.http import init_http_client
        init_http_client()
    except Exception as e:
        logger.warning(f"⚠️ 初始化全局 httpx.AsyncClient 失败: {e}")

    init_route_manager(app)
    logger.info("✅ 应用路由管理器已初始化")

    # 并行初始化：cache、系统级服务、平台级服务互不依赖，一次 gather 替代 3 次 await
    async def _init_cache() -> None:
        try:
            from infra.infrastructure.cache.cache import cache
            await cache.connect()
            logger.info("✅ Cache(PG) 已就绪")
        except Exception as e:
            logger.error(f"❌ Cache 初始化失败: {e}")
            logger.warning("⚠️  依赖 cache 的功能（在线用户等）将不可用")

    async def _init_sys_services() -> None:
        await ServiceInitializer.initialize_services()
        logger.info("✅ 系统级服务接口层已初始化")

    async def _init_infra_services() -> None:
        from infra.services.interfaces.service_initializer import InfraServiceInitializer
        await InfraServiceInitializer.initialize_services()
        logger.info("✅ 平台级服务接口层已初始化")

    await asyncio.gather(
        _init_cache(),
        _init_sys_services(),
        _init_infra_services(),
        return_exceptions=False,
    )

    # 单实例守卫（规范 L0）：多 worker 时定时循环只执行一次，启动对账不误伤别的进程
    from core.services.runtime_events import multi_process_enabled, runtime_event_loop
    from core.utils.single_instance import guard as single_instance_guard
    from core.utils.single_instance import other_live_instances, run_exclusive

    other_instances = None
    try:
        await single_instance_guard.start()
        other_instances = await other_live_instances()
    except Exception as e:
        logger.error(f"❌ 单实例守卫启动失败，跳过需求计算启动对账: {e}")

    from core.services.authorization.data_scope_bootstrap import ensure_data_scope_framework
    from core.services.application.enabled_apps import resolve_enabled_app_codes
    from core.services.application.plugin_bootstrap import register_plugin_bootstraps
    from core.config.extension_hooks_loader import load_dedicated_runtime_hooks

    # 定制应用运行时钩子在导入时登记自己在内核各登记表里的条目与运行时接管：Web 进程启动即加载
    load_dedicated_runtime_hooks()
    ensure_data_scope_framework()
    enabled_codes = await resolve_enabled_app_codes()
    if enabled_codes:
        register_plugin_bootstraps(enabled_codes)
    logger.info("✅ 引用资源 DisplayProvider 已注册")
    logger.info("✅ 数据权限框架（DataScopeService）已注册")

    if "kuaizhizao" in enabled_codes:
        from apps.kuaizhizao.services.demand_computation_service import DemandComputationService

        if other_instances != 0:
            # 有别的进程在跑（或判断不了）：它们可能正在运算，不能把「计算中」当成中断回正
            logger.info(f"ℹ️  其它存活 API 实例数={other_instances}，跳过需求计算启动对账")
        else:
            await DemandComputationService.reconcile_interrupted_computations()

    # 确保平台超级管理员存在（表为空时从 .env 创建；未登录过的账号可与 .env 同步密码）
    try:
        from infra.models.infra_superadmin import InfraSuperAdmin
        from infra.config.infra_config import infra_settings
        pwd = (infra_settings.infra_superadmin_PASSWORD or "").strip()
        if not pwd:
            logger.warning("PLATFORM_SUPERADMIN_PASSWORD 未设置，跳过平台超级管理员初始化")
        else:
            username = infra_settings.infra_superadmin_USERNAME
            email = infra_settings.infra_superadmin_EMAIL or f"{username}@riveredge.cn"
            full_name = infra_settings.infra_superadmin_FULL_NAME or "平台超级管理员"
            existing = await InfraSuperAdmin.get_or_none()
            if not existing:
                admin = await InfraSuperAdmin.create(
                    uuid=str(uuid.uuid4()),
                    username=username,
                    email=email,
                    password_hash=InfraSuperAdmin.hash_password(pwd),
                    full_name=full_name,
                    is_active=True,
                )
                logger.info(f"✅ 已创建平台超级管理员: {admin.username}")
            elif not existing.verify_password(pwd):
                if existing.last_login is None:
                    existing.password_hash = InfraSuperAdmin.hash_password(pwd)
                    if existing.username != username:
                        existing.username = username
                    existing.email = email
                    existing.full_name = full_name
                    await existing.save()
                    logger.info(f"✅ 已同步平台超级管理员密码: {existing.username}")
                else:
                    logger.info(
                        "平台超级管理员已登录过，不以 .env 覆盖密码；"
                        "若需重置请使用「修改配置」更新 .env 后手动改密，或清空 last_login 后重启"
                    )
    except Exception as e:
        logger.warning(f"确保平台超级管理员时出错: {e}")

    # 路由管理器已在 lifespan 早期与 httpx 客户端一同同步初始化

    # 若数据库无应用记录，自动扫描 riveredge-backend/src/apps 并注册（manifest 以后端为单一来源）
    try:
        from core.services.application.application_service import ApplicationService
        from infra.models.tenant import Tenant
        total_count = await ApplicationService.count_applications(deleted_at_is_null=True)
        if total_count == 0:
            logger.info("📋 数据库无应用记录，自动扫描并注册应用...")
            plugins_dir = ApplicationService._get_plugins_directory()
            if not plugins_dir.exists():
                logger.warning(f"⚠️ 应用 manifest 目录不存在: {plugins_dir}，请设置 APPS_MANIFEST_DIR")
            else:
                # 为所有租户扫描注册（解决非 tenant_id=1 的组织应用中心为空）
                tenants = await Tenant.all()
                tenant_ids = [t.id for t in tenants] if tenants else [1]
                for tid in tenant_ids:
                    await ApplicationService.scan_and_register_plugins(tenant_id=tid)
                logger.info(f"✅ 应用自动注册完成，已为 {len(tenant_ids)} 个组织注册")
    except Exception as e:
        logger.warning(f"⚠️ 应用自动扫描失败（可稍后在应用中心手动扫描）: {e}")

    # 冷启动只注册一次。reload_apps 会清掉已加载的 API 模块再导入，
    # 只给安装/启用/停用，以及其它进程的 apps_changed。
    try:
        await ApplicationRegistryService.initialize()
        logger.info("✅ 应用注册服务已初始化")
    except Exception as e:
        logger.exception(
            "❌ 应用注册服务 initialize 失败，进程仍以核心路由继续运行（请检查日志与插件路由）: {}",
            e,
        )

    # 在lifespan中加载插件路由（确保路由管理器已初始化）
    # 注意：路由已经在 ApplicationRegistryService.initialize() 中注册到 ApplicationRouteManager
    # 这里只需要确保路由已经注册到 FastAPI app
    load_plugin_routes()
    logger.info("✅ 插件路由已加载")

    # 启动 cache 过期清理后台任务：惰性过期已在 get 时生效，此处兜底"写入后从未再访问"的残留
    async def _cache_purge_loop():
        from infra.infrastructure.cache.cache import cache as _cache
        while True:
            try:
                await asyncio.sleep(600)
                # 多 worker 时每拍只有一个进程执行（没抢到的进程 ran=False）
                ran, removed = await run_exclusive("cache-purge", _cache.purge_expired)
                if ran and removed:
                    logger.debug(f"🧹 Cache 过期清理: 删除 {removed} 条")
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.warning(f"Cache 过期清理循环异常: {e}")

    app.state._cache_purge_task = asyncio.create_task(_cache_purge_loop())
    logger.info("✅ Cache 过期清理任务已启动（10 分钟/次）")

    async def _approval_timeout_loop():
        from core.services.approval.approval_timeout_service import ApprovalTimeoutService

        while True:
            try:
                await asyncio.sleep(300)
                # 多 worker 时每拍只有一个进程执行，避免同一张单被重复升级
                ran, n = await run_exclusive("approval-timeout", ApprovalTimeoutService.scan_and_escalate)
                if ran and n:
                    logger.info("⏱ 审批超时扫描处理 {} 条", n)
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.warning("审批超时扫描异常: {}", e)

    app.state._approval_timeout_task = asyncio.create_task(_approval_timeout_loop())
    logger.info("✅ 审批超时扫描任务已启动（5 分钟/次）")

    if multi_process_enabled():
        # 多 worker：应用启停后让本进程与其它进程保持一致（PG LISTEN/NOTIFY）
        from core.services.realtime.pg_notify_manager import ensure_realtime_listener_ready

        runtime_ready = asyncio.Event()
        app.state._runtime_event_task = asyncio.create_task(runtime_event_loop(on_ready=runtime_ready.set))
        # 两路跨进程监听（应用启停、实时推送）都就绪后才对外服务：LISTEN 建立之前收不到通知
        for name, waiter in (
            ("运行时事件", runtime_ready.wait),
            ("实时推送", ensure_realtime_listener_ready),
        ):
            try:
                ready = await asyncio.wait_for(waiter(), timeout=15)
            except Exception as e:
                ready = False
                logger.warning(f"{name}跨进程监听启动失败（后台继续重连）: {e}")
            if ready:
                logger.info(f"✅ {name}跨进程监听已就绪")
            else:
                logger.warning(f"⚠️ {name}跨进程监听未在 15 秒内就绪（后台继续重连）")
        logger.info("✅ 运行时事件监听已启动（多进程模式）")

    # Taskiq：API 进程仅启动 broker（供 kiq 投递），实际消费由独立 worker 进程完成
    try:
        from core.tasks.taskiq_app import broker as taskiq_broker

        await taskiq_broker.startup()
        logger.info("✅ Taskiq PostgreSQL broker 已启动（API 可投递异步任务）")
    except Exception as e:
        logger.warning(f"⚠️ Taskiq broker 启动失败，异步任务投递将不可用: {e}")

    # OpenAPI schema 较大（约 MB 级）：后台预热，不得阻塞 lifespan yield（否则 /health 无法响应，部署脚本会超时）
    if infra_settings.DOCS_ENABLED:
        async def _warmup_openapi() -> None:
            try:
                import time as _time

                _t0 = _time.perf_counter()
                await asyncio.to_thread(app.openapi)
                logger.info(
                    "✅ OpenAPI schema 已预热（ReDoc 首次打开更快）：{:.2f}s",
                    _time.perf_counter() - _t0,
                )
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.warning("⚠️ OpenAPI 预热失败，首次 /openapi.json 仍将按需生成: {}", e)

        app.state._openapi_warmup_task = asyncio.create_task(_warmup_openapi())
        logger.info("✅ OpenAPI schema 预热任务已启动（后台执行，不阻塞 /health）")
    else:
        logger.info("DOCS_ENABLED=false，跳过 OpenAPI schema 预热与 ReDoc 路由")

    # 验证路由注册情况
    from core.services.application.application_route_manager import get_route_manager
    route_manager = get_route_manager()
    if route_manager:
        registered_apps = ApplicationRegistryService.get_registered_routes()
        logger.info(f"📊 路由注册验证: 已注册 {len(registered_apps)} 个应用的路由")
        for app_code, routers in registered_apps.items():
            # 检查路由是否真的在 FastAPI app 中
            app_routes = [route.path for route in app.routes if hasattr(route, 'path') and f'/apps/{app_code}' in route.path]
            logger.info(f"   - {app_code}: {len(routers)} 个路由器, {len(app_routes)} 个路由已注册到 FastAPI")
            if app_routes:
                logger.debug(f"      路由示例: {app_routes[:3]}")

    yield

    # 关闭 cache 过期清理后台任务
    purge_task = getattr(app.state, "_cache_purge_task", None)
    if purge_task is not None:
        purge_task.cancel()
        try:
            await purge_task
        except (asyncio.CancelledError, Exception):
            pass

    timeout_task = getattr(app.state, "_approval_timeout_task", None)
    if timeout_task is not None:
        timeout_task.cancel()
        try:
            await timeout_task
        except (asyncio.CancelledError, Exception):
            pass

    runtime_event_task = getattr(app.state, "_runtime_event_task", None)
    if runtime_event_task is not None:
        runtime_event_task.cancel()
        try:
            await runtime_event_task
        except (asyncio.CancelledError, Exception):
            pass

    # 释放进程存活锁（必须在关闭 ORM 连接之前）
    try:
        await single_instance_guard.stop()
    except Exception as e:
        logger.warning(f"释放进程存活锁时出错: {e}")

    openapi_task = getattr(app.state, "_openapi_warmup_task", None)
    if openapi_task is not None:
        openapi_task.cancel()
        try:
            await openapi_task
        except (asyncio.CancelledError, Exception):
            pass

    # 关闭缓存层
    try:
        from infra.infrastructure.cache.cache import cache
        await cache.disconnect()
        logger.info("✅ Cache(PG) 已关闭")
    except Exception as e:
        logger.warning(f"关闭 cache 时出错: {e}")

    # 关闭全局 httpx.AsyncClient
    try:
        from infra.infrastructure.http import close_http_client
        await close_http_client()
    except Exception as e:
        logger.warning(f"关闭全局 httpx.AsyncClient 时出错: {e}")

    try:
        from core.tasks.taskiq_app import broker as taskiq_broker

        await taskiq_broker.shutdown()
        logger.info("✅ Taskiq broker 已关闭")
    except Exception as e:
        logger.warning(f"关闭 Taskiq broker 时出错: {e}")

    # 关闭 Tortoise ORM 数据库连接（统一走 lifespan，不再使用已弃用的 @app.on_event("shutdown")）
    try:
        from tortoise import Tortoise
        await Tortoise.close_connections()
        logger.info("✅ Tortoise ORM 连接已关闭")
    except Exception as e:
        logger.warning(f"关闭 Tortoise ORM 连接时出错: {e}")

    logger.info("✅ 应用关闭中...")

from core.utils.json_site_timezone import SiteTimezoneJSONResponse

# 创建FastAPI应用（datetime JSON 唯一出口：站点墙钟）
app = FastAPI(
    title="RiverEdge SaaS Platform",
    description="RiverEdge SaaS 多组织框架 - 平台级后端服务",
    version="1.0.2",
    lifespan=lifespan,
    docs_url=None,  # 禁用默认docs，使用修复版本
    redoc_url=None,
    openapi_url="/openapi.json" if infra_settings.DOCS_ENABLED else None,
    default_response_class=SiteTimezoneJSONResponse,
)


if infra_settings.DOCS_ENABLED:

    @app.get("/redoc", include_in_schema=False)
    async def redoc_documentation(request: Request):
        """ReDoc：默认不加载 Google Fonts，避免国内首屏长时间空白；见 REDOC_* 环境变量。"""
        from fastapi.openapi.docs import get_redoc_html

        root_path = request.scope.get("root_path", "").rstrip("/")
        openapi_url = root_path + app.openapi_url
        js = (infra_settings.REDOC_JS_URL or "").strip()
        if not js:
            js = "/static/redoc/redoc.standalone.js"
        return get_redoc_html(
            openapi_url=openapi_url,
            title=f"{app.title} - ReDoc",
            redoc_js_url=js,
            with_google_fonts=infra_settings.REDOC_USE_GOOGLE_FONTS,
        )


_REDOC_STATIC_DIR = Path(__file__).resolve().parent / "doc_assets" / "redoc"
if infra_settings.DOCS_ENABLED and (_REDOC_STATIC_DIR / "redoc.standalone.js").is_file():
    from starlette.staticfiles import StaticFiles

    app.mount(
        "/static/redoc",
        StaticFiles(directory=str(_REDOC_STATIC_DIR)),
        name="redoc_standalone",
    )
elif infra_settings.DOCS_ENABLED:
    logger.warning(
        "未找到 ReDoc 静态资源 {} ，请放置文件或设置 REDOC_JS_URL 为 CDN",
        _REDOC_STATIC_DIR / "redoc.standalone.js",
    )

# 客户端安装包 / OTA 静态资源（Caddy 生产直出；本地兜底）
try:
    from core.services.client_release_service import client_release_root

    _client_root = client_release_root()
    if _client_root.is_dir():
        from starlette.staticfiles import StaticFiles

        app.mount(
            "/static/client-packages",
            StaticFiles(directory=str(_client_root)),
            name="client_packages",
        )
        app.mount(
            "/static/client-updates",
            StaticFiles(directory=str(_client_root)),
            name="client_updates",
        )
    _legacy_mobile = Path(infra_settings.FILE_UPLOAD_DIR) / "mobile"
    if (_legacy_mobile / "apk").is_dir():
        from starlette.staticfiles import StaticFiles

        app.mount(
            "/static/mobile-apk",
            StaticFiles(directory=str(_legacy_mobile / "apk")),
            name="legacy_mobile_apk",
        )
    if (_legacy_mobile / "updates").is_dir():
        from starlette.staticfiles import StaticFiles

        app.mount(
            "/static/mobile-updates",
            StaticFiles(directory=str(_legacy_mobile / "updates")),
            name="legacy_mobile_updates",
        )
except Exception as _client_static_err:
    logger.warning("客户端静态目录挂载跳过: {}", _client_static_err)


@app.get("/robots.txt")
async def root_robots_txt():
    """站点根路径 robots.txt：按平台设置「是否接受被搜索引擎收录」动态生成。"""
    from fastapi.responses import PlainTextResponse
    from infra.api.platform_settings.public import _robots_txt_body
    from infra.services.platform_settings_service import PlatformSettingsService

    try:
        settings = await PlatformSettingsService().get_or_create_default_settings()
        allow = getattr(settings, "search_engine_indexing_enabled", True) is not False
        return PlainTextResponse(_robots_txt_body(allow_indexing=allow), media_type="text/plain")
    except Exception as exc:
        logger.error("根路径 robots.txt 生成失败，默认允许收录: {}", exc, exc_info=True)
        return PlainTextResponse(_robots_txt_body(allow_indexing=True), media_type="text/plain")


# 调试端点：仅开发环境可用，生产环境不注册。
# 此前 /api/debug/* 与下方部分 /debug/* 不受开关保护：无鉴权、无租户过滤地全表读，任何人都能触发全表扫描。
def _is_debug_allowed() -> bool:
    env = os.getenv("ENVIRONMENT", "development")
    debug = os.getenv("DEBUG", "false").lower() == "true"
    return env == "development" or debug


if _is_debug_allowed():
    @app.get("/api/debug/batches")
    async def debug_batches():
        try:
            from apps.master_data.models.material_batch import MaterialBatch
            batches = await MaterialBatch.all().limit(500).values(
                "id", "material_id", "batch_no", "quantity", "status", "deleted_at"
            )
            return {"batches": batches}
        except Exception as e:
            return {"error": str(e)}

    @app.get("/api/debug/materials")
    async def debug_materials():
        try:
            from apps.master_data.models.material import Material
            mats = await Material.all().limit(500).values("id", "uuid", "name", "code", "deleted_at")
            return {"materials": mats}
        except Exception as e:
            return {"error": str(e)}

# 配置CORS（从配置文件读取）
app.add_middleware(
    CORSMiddleware,
    allow_origins=infra_settings.get_cors_origins(),  # 从环境变量配置读取
    allow_credentials=infra_settings.CORS_ALLOW_CREDENTIALS,
    allow_methods=infra_settings.CORS_ALLOW_METHODS,
    allow_headers=infra_settings.CORS_ALLOW_HEADERS,
)

# ReDoc / OpenAPI 文档：可选 HTTP Basic（DOCS_BASIC_AUTH_USER + DOCS_BASIC_AUTH_PASSWORD 均配置时生效）
from core.middleware.docs_auth_middleware import DocsBasicAuthMiddleware, _is_protected_docs_path

# 写路径守卫统一加闸门（core/middleware/gated.py）：读请求原样透传，不进中间件层。
# 闸门取各中间件自身判断的超集，命中与否行为不变。
from core.middleware.gated import gated, is_api_write_scope
app.add_middleware(gated(DocsBasicAuthMiddleware, gate=lambda scope: _is_protected_docs_path(scope.get("path") or "")))

# 启用 GZip 压缩（Caddy 透明代理时也会压缩，直连后端时生效）
# 同步流式进度（stream=true / NDJSON）必须跳过 GZip，否则小块会被攒到结束才刷出
from core.middleware.selective_gzip_middleware import SelectiveGZipMiddleware
app.add_middleware(SelectiveGZipMiddleware, minimum_size=500)

# 敏感词拦截须在异常中间件内侧，便于统一包装；命中时中间件自身返回 422。
from core.middleware.sensitive_word_middleware import SensitiveWordMiddleware
app.add_middleware(gated(SensitiveWordMiddleware, gate=is_api_write_scope))

# 写接口官方客户端渠道门禁（后注册先执行，先于敏感词扫 body）
from core.middleware.client_channel_write_guard_middleware import ClientChannelWriteGuardMiddleware
app.add_middleware(gated(ClientChannelWriteGuardMiddleware, gate=is_api_write_scope))

# integration 渠道强制开放 API Token（拒绝普通用户 JWT 对接写）
from core.middleware.open_api_integration_guard_middleware import OpenApiIntegrationGuardMiddleware
app.add_middleware(gated(OpenApiIntegrationGuardMiddleware, gate=is_api_write_scope))

# 写限流 / 幂等（内存、不读 body；置于渠道门禁之外侧以便拒掉头后仍可计数——实际后注册先执行）
from core.middleware.api_write_rate_limit_middleware import ApiWriteRateLimitMiddleware
app.add_middleware(gated(ApiWriteRateLimitMiddleware, gate=is_api_write_scope))
from core.middleware.api_idempotency_middleware import ApiIdempotencyMiddleware
app.add_middleware(gated(ApiIdempotencyMiddleware, gate=is_api_write_scope))

# 注册统一异常处理中间件（应该在其他中间件之前注册）
from core.middleware.exception_handler_middleware import ExceptionHandlerMiddleware
app.add_middleware(ExceptionHandlerMiddleware)

# FastAPI 级异常处理：BaseHTTPMiddleware 在部分场景下无法可靠捕获路由异常，
# 以 exception_handler 作为 RiverEdgeException 的可靠出口。
from fastapi import Request as _FastAPIRequest
from fastapi.responses import JSONResponse as _JSONResponse
from infra.exceptions.exceptions import (
    RiverEdgeException as _RiverEdgeException,
    create_error_response as _create_error_response,
)


@app.exception_handler(_RiverEdgeException)
async def _riveredge_exception_handler(_request: _FastAPIRequest, exc: _RiverEdgeException):
    return _JSONResponse(
        status_code=exc.status_code,
        content=_create_error_response(exception=exc, request_path=str(_request.url.path)),
    )


# 注册性能监控中间件（在操作日志中间件之前，以便记录性能指标）
from core.middleware.performance_middleware import PerformanceMiddleware
app.add_middleware(PerformanceMiddleware)

# 注册操作日志中间件
from core.middleware.operation_log_middleware import OperationLogMiddleware
app.add_middleware(OperationLogMiddleware)

from core.middleware.security_headers_middleware import SecurityHeadersMiddleware
app.add_middleware(SecurityHeadersMiddleware)

from core.ai.middleware import AiAuditMiddleware
app.add_middleware(AiAuditMiddleware)

# ReDoc / openapi.json 缓存头（缩小重复加载时的等待）
from core.middleware.docs_asset_cache_middleware import DocsAssetCacheMiddleware
app.add_middleware(DocsAssetCacheMiddleware)

# API 墙钟超时（最外层）：低于网关 header 超时，避免单 worker 无限挂起
from core.middleware.request_timeout_middleware import RequestTimeoutMiddleware
app.add_middleware(RequestTimeoutMiddleware)

# 定制应用 API 延后导入。加在墙钟超时外侧，首次导入不被 30 秒取消。
from core.middleware.dedicated_app_route_middleware import DedicatedAppRouteMiddleware
app.add_middleware(DedicatedAppRouteMiddleware)

# 运行态 SQL 审计（RIVEREDGE_SQL_AUDIT / RIVEREDGE_SLOW_SQL_LOG 任一开启才挂钩）：最外层建计数上下文，
# 响应头带 X-SQL-Count。放在墙钟超时之外，超时被取消的请求也能在日志里看到自己发了多少条 SQL。
from core.middleware.sql_audit import SqlAuditMiddleware
app.add_middleware(SqlAuditMiddleware)

# 请求内查询去重（缓存分层 L0，infra/infrastructure/database/request_query_dedup.py）：同一请求里完全相同的
# 读语句只执行一次。只对 GET / HEAD / OPTIONS 建立上下文，请求内出现写语句立即失效。
# 放在 SQL 审计之外：被去重的调用不计入 X-SQL-Count。
from core.middleware.request_query_dedup_middleware import RequestQueryDedupMiddleware
app.add_middleware(RequestQueryDedupMiddleware)

# 动态加载插件路由
# 使用新的插件管理器进行动态插件加载
def load_plugin_routes():
    """
    动态加载插件路由

    使用ApplicationRegistryService注册应用路由。
    ⚠️ 第一阶段改进：路由现在通过 ApplicationRouteManager 管理
    """
    try:
        # 获取已注册的应用路由
        registered_routes = ApplicationRegistryService.get_registered_routes()

        # ⚠️ 第一阶段改进：通过路由管理器注册路由（如果已初始化）
        from core.services.application.application_route_manager import get_route_manager
        route_manager = get_route_manager()
        
        if route_manager:
            # initialize() 内 _register_app_routes 已调用过 register_app_routes；此处若再注册会 unregister 后二次 include_router，
            # FastAPI 无法卸载旧路由，导致重复挂载。已注册则跳过。
            for app_code, routers in registered_routes.items():
                if route_manager.is_app_registered(app_code):
                    logger.debug(
                        "应用 {} 路由已在路由管理器中注册，跳过 load_plugin_routes 重复注册",
                        app_code,
                    )
                    continue
                route_manager.register_app_routes(app_code, routers)
                logger.info(f"✅ 通过路由管理器注册应用 {app_code} 的路由（{len(routers)} 个路由器）")
        else:
            # 向后兼容：如果路由管理器未初始化，使用旧方式
            logger.warning("⚠️ 路由管理器未初始化，使用兼容模式注册路由")
            for app_code, routers in registered_routes.items():
                for router in routers:
                    app.include_router(router, prefix="/api/v1")
                    logger.info(f"✅ 已注册应用 {app_code} 的路由（兼容模式）")

        total_routes = sum(len(routers) for routers in registered_routes.values())
        if total_routes > 0:
            logger.info(f"✅ 总共注册了 {total_routes} 个应用路由")
        else:
            logger.warning("⚠️ 没有注册任何应用路由 - 请检查应用是否被发现")
        logger.info(f"🎉 应用路由注册完成，共注册 {total_routes} 个路由对象")

    except Exception as e:
        logger.error(f"⚠️ 应用路由注册失败: {str(e)}")
        import traceback
        traceback.print_exc()

# 注意：插件路由现在在lifespan中加载，确保路由管理器和应用注册服务都已初始化
# load_plugin_routes()  # 已移至lifespan中调用

logger.info("ℹ️ 事件任务处理器在 Taskiq Worker 启动时按已安装应用注册（API 进程不预加载 workflow）")

# Prometheus 指标（供各实例 scrape，与 /health 同级不鉴权）
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from starlette.responses import Response


@app.get("/metrics", include_in_schema=False)
async def prometheus_metrics():
    """导出 Prometheus 格式 HTTP 性能等指标。"""
    from core.metrics.http_metrics import refresh_runtime_gauges

    try:
        refresh_runtime_gauges()
    except Exception:
        logger.exception("刷新 /metrics 进程指标失败")
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


# 健康检查端点
@app.get("/health")
async def health_check():
    """
    健康检查端点
    
    返回服务运行状态，用于监控和负载均衡器健康检查。
    """
    return {
        "status": "healthy",
        "service": "riveredge-backend"
    }


# 以下调试处理函数只在开发环境注册（见下方 _register_debug_routes）。
# 此前它们无条件挂载：无鉴权地暴露路由表，且 test-route-registration 能触发应用重注册。
async def debug_reload_apps():
    """手动重新加载应用路由（仅开发环境可用）"""
    from core.services.application.application_registry_service import ApplicationRegistryService

    try:
        await ApplicationRegistryService.reload_apps()
        return {"status": "success", "message": "应用路由重新加载完成"}
    except Exception as e:
        logger.error(f"应用路由重新加载失败: {e}")
        return {"status": "error", "message": f"应用路由重新加载失败: {str(e)}"}


async def debug_init_apps():
    """扫描插件目录并注册应用到数据库（仅开发环境可用）"""
    from core.services.application.application_service import ApplicationService
    from core.services.application.application_registry_service import ApplicationRegistryService

    try:
        tenant_id = 1
        apps = await ApplicationService.scan_and_register_plugins(tenant_id)
        await ApplicationRegistryService.reload_apps()
        return {
            "status": "success",
            "message": f"应用初始化完成，共注册了 {len(apps)} 个应用",
            "apps": [{"code": app["code"], "name": app["name"]} for app in apps]
        }
    except Exception as e:
        return {"status": "error", "message": f"应用初始化失败: {str(e)}"}


# 测试路由注册（调试用）
async def debug_test_route_registration():
    """
    测试路由注册功能（调试用）
    """
    from core.services.application.application_registry_service import ApplicationRegistryService
    from core.services.application.application_route_manager import get_route_manager

    try:
        # 手动注册master-data应用
        success = await ApplicationRegistryService.register_single_app("master-data")
        route_manager = get_route_manager()

        return {
            "status": "success",
            "message": f"master-data注册结果: {success}",
            "route_manager": route_manager is not None,
            "registered_apps": list(ApplicationRegistryService._registered_apps.keys()),
            "registered_routes": list(ApplicationRegistryService._registered_routes.keys()),
            "route_manager_registered_routes": list(route_manager._registered_routes.keys()) if route_manager else [],
        }
    except Exception as e:
        return {
            "status": "error",
            "message": f"路由注册测试失败: {str(e)}",
        }

# 检查路由管理器状态（调试用）
async def debug_route_manager_status():
    """
    检查路由管理器状态（调试用）
    """
    from core.services.application.application_route_manager import get_route_manager

    route_manager = get_route_manager()
    if not route_manager:
        return {"status": "error", "message": "路由管理器未初始化"}

    return {
        "status": "success",
        "route_manager_id": id(route_manager),
        "app_id": id(route_manager.app),
        "registered_routes_count": {app_code: len(routers) for app_code, routers in route_manager._registered_routes.items()},
        "total_fastapi_routes": len(route_manager.app.routes),
    }

# 查看FastAPI路由表（调试用）
async def debug_fastapi_routes():
    """
    查看FastAPI路由表（调试用）
    """
    routes = []
    for route in app.routes:
        if hasattr(route, 'path'):
            routes.append({
                "path": route.path,
                "methods": getattr(route, 'methods', []),
                "name": getattr(route, 'name', ''),
            })

    # 过滤出应用路由
    app_routes = [r for r in routes if '/apps/' in r['path']]

    return {
        "total_routes": len(routes),
        "app_routes": len(app_routes),
        "sample_app_routes": app_routes[:10] if app_routes else [],
        "all_app_route_paths": [r['path'] for r in app_routes]
    }

# 检查数据库中的应用（调试用）
async def debug_db_apps():
    """检查数据库中的应用记录（调试用）"""
    from core.models.application import Application

    try:
        rows = (
            await Application.filter(tenant_id=1, deleted_at__isnull=True)
            .order_by("code")
            .values("code", "name", "is_active", "is_installed")
        )
        return {"status": "success", "apps": rows, "count": len(rows)}
    except Exception as e:  # noqa: BLE001
        return {"status": "error", "message": f"数据库查询失败: {e}"}

# 查看已注册的应用和路由（调试用，简化输出）
async def debug_registered_routes():
    """
    查看已注册的应用和路由（调试用）

    返回已注册的应用列表和路由数量。
    """
    from core.services.application.application_registry_service import ApplicationRegistryService
    from core.services.application.application_route_manager import get_route_manager
    
    try:
        registered_routes = ApplicationRegistryService.get_registered_routes()
        route_manager = get_route_manager()
        registered_apps = ApplicationRegistryService._registered_apps
        
        return {
            "status": "success",
            "registered_apps": list(registered_apps.keys()),
            "registered_routes_count": {app_code: len(routers) for app_code, routers in registered_routes.items()},
            "route_manager_initialized": route_manager is not None,
        }
    except Exception as e:
        logger.error(f"获取已注册路由失败: {e}")
        return {
            "status": "error",
            "message": f"获取已注册路由失败: {str(e)}",
        }


def _register_debug_routes() -> None:
    """调试路由统一登记：生产环境（ENVIRONMENT 非 development 且未开 DEBUG）一个都不挂。"""
    if not _is_debug_allowed():
        return
    for method, path, handler in (
        ("POST", "/debug/reload-apps", debug_reload_apps),
        ("POST", "/debug/init-apps", debug_init_apps),
        ("POST", "/debug/test-route-registration", debug_test_route_registration),
        ("GET", "/debug/route-manager-status", debug_route_manager_status),
        ("GET", "/debug/fastapi-routes", debug_fastapi_routes),
        ("GET", "/debug/db-apps", debug_db_apps),
        ("GET", "/debug/registered-routes", debug_registered_routes),
    ):
        app.add_api_route(path, handler, methods=[method], include_in_schema=False)


_register_debug_routes()

# ⚠️ 第二阶段改进：服务健康检查端点
@app.get("/health/services")
async def health_check_services():
    """
    服务健康检查端点
    
    检查所有已注册服务的健康状态。
    """
    try:
        from core.services.interfaces.service_registry import service_registry
        health_info = await service_registry.health_check_all()
        return {
            "status": "healthy",
            "services": health_info
        }
    except Exception as e:
        return {
            "status": "error",
            "error": str(e),
            "message": "服务健康检查失败，请检查服务注册状态"
        }

# 注册API路由

# 用户认证路由 (User Authentication APIs)
app.include_router(auth_router, prefix="/api/v1")

# 公开的组织接口（不需要认证，用于注册等功能）
app.include_router(tenants_public_router, prefix="/api/v1")
# 企微「接收消息」回调（模板可更新卡；验签靠连接器 Token/AES，无 JWT）
app.include_router(wecom_receive_router, prefix="/api/v1")
# 公开的平台设置接口（不需要认证，用于登录页等）
app.include_router(platform_settings_public_router, prefix="/api/v1/infra")
# 公开的平台版本接口（用于悬浮按钮展示迭代信息）
app.include_router(platform_version_router, prefix="/api/v1/infra")
app.include_router(platform_provenance_router, prefix="/api/v1/infra")
app.include_router(install_register_router, prefix="/api/v1/infra")
app.include_router(official_api_library_router, prefix="/api/v1/infra")
# 公开的文件接口（不需要认证，用于平台LOGO等公开资源）
app.include_router(files_public_router, prefix="/api/v1/core")

# 平台级功能路由 (Platform Level APIs) - 对应 infra/ 文件夹
app.include_router(packages_config_router, prefix="/api/v1/infra")
app.include_router(packages_router, prefix="/api/v1/infra")
app.include_router(monitoring_statistics_router, prefix="/api/v1/infra")
# 注意：SuperAdmin Auth路由已移除，使用Platform Admin Auth (/api/v1/infra/auth) 替代
app.include_router(tenants_router, prefix="/api/v1/infra")
app.include_router(infra_superadmin_auth_router, prefix="/api/v1/infra")
app.include_router(infra_superadmin_router, prefix="/api/v1/infra")
app.include_router(saved_searches_router, prefix="/api/v1")
app.include_router(init_wizard_router, prefix="/api/v1/infra")
app.include_router(industry_template_router, prefix="/api/v1/infra")
app.include_router(platform_settings_router, prefix="/api/v1/infra")
app.include_router(license_center_router, prefix="/api/v1/infra")
app.include_router(station_logo_license_public_router, prefix="/api/v1/infra")
app.include_router(business_config_router, prefix="/api/v1/infra")
app.include_router(client_releases_public_router, prefix="/api/v1/infra")
app.include_router(client_releases_router, prefix="/api/v1/infra")
app.include_router(client_releases_tenant_router, prefix="/api/v1/core")
app.include_router(application_dedicated_router, prefix="/api/v1/infra")
app.include_router(sensitive_word_blacklist_router, prefix="/api/v1/infra")

# 系统级功能路由 (System Level APIs) - 对应 core/ 文件夹
app.include_router(users_router, prefix="/api/v1/core")
app.include_router(reference_display_router, prefix="/api/v1/core")
app.include_router(roles_router, prefix="/api/v1/core")
app.include_router(permissions_router, prefix="/api/v1/core")
app.include_router(permission_policies_router, prefix="/api/v1/core")
app.include_router(access_policies_router, prefix="/api/v1/core")
app.include_router(departments_router, prefix="/api/v1/core")
app.include_router(positions_router, prefix="/api/v1/core")
# 设备管理已迁移到 apps/kuaizhizao，通过 ApplicationRegistryService 自动注册
# app.include_router(equipment_router, prefix="/api/v1/core")
# app.include_router(maintenance_plans_router, prefix="/api/v1/core")
# app.include_router(equipment_faults_router, prefix="/api/v1/core")
# app.include_router(molds_router, prefix="/api/v1/core")
app.include_router(data_dictionaries_router, prefix="/api/v1/core")
app.include_router(system_parameters_router, prefix="/api/v1/core")
app.include_router(code_rules_router, prefix="/api/v1/core")
app.include_router(enums_router, prefix="/api/v1/core")
app.include_router(material_code_rules_router, prefix="/api/v1/core")
app.include_router(variant_attributes_router, prefix="/api/v1/core")
app.include_router(custom_fields_router, prefix="/api/v1/core")
app.include_router(site_settings_router, prefix="/api/v1/core")
app.include_router(ai_router, prefix="/api/v1/core")
app.include_router(invitation_codes_router, prefix="/api/v1/core")
app.include_router(languages_router, prefix="/api/v1/core")
app.include_router(applications_router, prefix="/api/v1/core")
app.include_router(application_dedicated_bindings_core_router, prefix="/api/v1/core")
app.include_router(menus_router, prefix="/api/v1/core")
app.include_router(ip_location_router, prefix="/api/v1/core")
app.include_router(integration_configs_router, prefix="/api/v1/core")
app.include_router(files_router, prefix="/api/v1/core")
app.include_router(apis_router, prefix="/api/v1/core")
app.include_router(data_sources_router, prefix="/api/v1/core")
app.include_router(application_connections_router, prefix="/api/v1/core")
app.include_router(open_api_admin_router, prefix="/api/v1/core")
app.include_router(open_api_auth_router, prefix="/api/v1")
app.include_router(mobile_jsapi_router, prefix="/api/v1/core")
app.include_router(connector_definitions_router, prefix="/api/v1/core")
app.include_router(datasets_router, prefix="/api/v1/core")
app.include_router(message_configs_router, prefix="/api/v1/core")
app.include_router(message_templates_router, prefix="/api/v1/core")
app.include_router(messages_router, prefix="/api/v1/core")
app.include_router(scheduled_tasks_router, prefix="/api/v1/core")
app.include_router(approval_processes_router, prefix="/api/v1/core")
app.include_router(audit_bindings_router, prefix="/api/v1/core")
app.include_router(approval_instances_router, prefix="/api/v1/core")
app.include_router(uni_audit_router, prefix="/api/v1/core")
app.include_router(tenant_init_router, prefix="/api/v1/core")
app.include_router(scripts_router, prefix="/api/v1/core")
app.include_router(print_templates_router, prefix="/api/v1/core")
app.include_router(print_devices_router, prefix="/api/v1/core")
app.include_router(working_hours_configs_router, prefix="/api/v1/core")
app.include_router(report_templates_router, prefix="/api/v1/core")
app.include_router(qrcode_router, prefix="/api/v1/core")
app.include_router(realtime_router, prefix="/api/v1/core")
app.include_router(user_profile_router, prefix="/api/v1/personal")
app.include_router(user_preferences_router, prefix="/api/v1/personal")
app.include_router(user_messages_router, prefix="/api/v1/personal")
app.include_router(im_router, prefix="/api/v1/personal")
app.include_router(user_tasks_router, prefix="/api/v1/personal")
app.include_router(mobile_inbox_router, prefix="/api/v1/personal")
app.include_router(data_backups_router, prefix="/api/v1/core")
app.include_router(operation_logs_router, prefix="/api/v1/core")
app.include_router(document_tracking_router, prefix="/api/v1/core")
app.include_router(document_time_rewrite_router, prefix="/api/v1/core")
app.include_router(logistics_router, prefix="/api/v1/core")
app.include_router(login_logs_router, prefix="/api/v1/core")
app.include_router(online_users_router, prefix="/api/v1/core")
app.include_router(help_documents_router, prefix="/api/v1/core")
# 智能建议已迁移至 KU-AI 应用 (apps/kuaiai)，通过 ApplicationRegistryService 注册
app.include_router(onboarding_router, prefix="/api/v1/core")
app.include_router(data_quality_router, prefix="/api/v1/core")
app.include_router(operation_guide_router, prefix="/api/v1/core")
app.include_router(launch_progress_router, prefix="/api/v1/core")
app.include_router(launch_checklist_router, prefix="/api/v1/core")
app.include_router(usage_analysis_router, prefix="/api/v1/core")
app.include_router(optimization_suggestion_router, prefix="/api/v1/core")
app.include_router(performance_router, prefix="/api/v1/core")
app.include_router(business_board_title_router, prefix="/api/v1/core")

# 插件管理器路由 (Plugin Manager APIs)
app.include_router(plugin_manager_router, prefix="/api/v1/core")

# 应用级 API 路由由 ApplicationRegistryService + ApplicationRouteManager 在 lifespan 中按 DB 已安装应用动态注册

from core.services.realtime.socketio_server import wrap_app_with_socketio

app = wrap_app_with_socketio(app)

if __name__ == "__main__":
    import uvicorn

    from infra.config.infra_config import infra_settings
    from server.dev_reload import uvicorn_dev_reload_kwargs

    uvicorn.run(
        "main:app",
        host=infra_settings.HOST,
        port=infra_settings.PORT,
        **uvicorn_dev_reload_kwargs(),
    )
