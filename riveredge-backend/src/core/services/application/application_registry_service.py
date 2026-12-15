"""
动态应用注册服务模块

提供动态应用注册和管理的核心功能，包括：
- 应用发现和注册
- 模型动态注册
- 路由动态注册
- 应用状态管理

不再硬编码应用列表，通过数据库配置动态管理。
"""

import asyncio
import importlib
import json
from typing import Dict, List, Optional, Any, Set
from pathlib import Path
from loguru import logger

from core.services.application.application_service import ApplicationService
from core.services.application.application_route_manager import get_route_manager


class ApplicationRegistryService:
    """
    动态应用注册服务类

    负责应用的动态发现、注册和管理，不再依赖硬编码配置。
    """

    # 已注册的应用缓存
    _registered_apps: Dict[str, Dict[str, Any]] = {}
    _registered_models: Set[str] = set()
    _registered_routes: Dict[str, List[Any]] = {}
    # 定制应用的 API 包很大。冷启动不导入，第一次打到 /api/v1/apps/{code} 再注册。
    _deferred_dedicated_apps: Dict[str, Dict[str, Any]] = {}
    _dedicated_route_lock: Optional[asyncio.Lock] = None
    _placeholder_app_codes: Set[str] = {"kuaicrm", "kuaipdm", "kuaichain"}
    # reload_apps 之后必须丢掉 sys.modules 里的旧 api 包；冷启动禁止，否则会把
    # 本轮已加载的 kuaizhizao.api（约 186 个）删掉再导入，/health 被拖过启动超时。
    _force_api_module_reload: bool = False

    @classmethod
    async def initialize(cls) -> None:
        """
        初始化应用注册服务

        发现所有已安装的应用，注册其模型和路由。
        """
        try:
            installed_apps = await cls._discover_installed_apps()
            await cls._register_app_models(installed_apps)
            await cls._register_app_routes(installed_apps)

            total_routes = sum(len(v) for v in cls._registered_routes.values())
            logger.info(
                "动态应用注册完成：应用 {n_apps} 个，模型 {n_models} 个，路由 {n_routes} 条",
                n_apps=len(installed_apps),
                n_models=len(cls._registered_models),
                n_routes=total_routes,
            )

        except Exception as e:
            logger.error(f"❌ 应用注册服务初始化失败: {e}")
            raise

    @classmethod
    async def _discover_installed_apps(cls) -> List[Dict[str, Any]]:
        """
        发现所有已安装的应用

        从数据库中查询所有已安装且启用的应用。
        """
        # 延迟导入，避免循环依赖
        from tortoise import connections

        conn = None
        try:
            # 使用数据库连接查询应用
            from infra.infrastructure.database.database import get_db_connection
            conn = await get_db_connection()

            # 进程级路由按「任一租户已启用」挂载，不得只查首个租户。
            # 否则 A 租户启用的行业包（如 ind-relay）在 B 为首个租户时会全部 404。
            rows = await conn.fetch("""
                SELECT DISTINCT ON (code)
                       uuid, code, name, description, version, changelog,
                       route_path, entry_point, menu_config,
                       is_system, is_active, is_installed,
                       created_at, updated_at
                FROM core_applications
                WHERE is_installed = TRUE
                  AND is_active = TRUE
                  AND deleted_at IS NULL
                ORDER BY code, tenant_id ASC
            """)

            apps = []
            for row in rows:
                app_data = dict(row)
                if app_data.get("code") in cls._placeholder_app_codes:
                    continue
                # 解析JSON字段
                if app_data.get('menu_config') and isinstance(app_data['menu_config'], str):
                    try:
                        app_data['menu_config'] = json.loads(app_data['menu_config'])
                    except json.JSONDecodeError:
                        app_data['menu_config'] = None

                apps.append(app_data)

            apps = cls._append_runtime_api_companions(apps)
            logger.debug(f"从数据库发现 {len(apps)} 个活跃应用（含 API 伴生）")

            if not apps:
                total = await conn.fetchval(
                    "SELECT COUNT(*) FROM core_applications WHERE deleted_at IS NULL"
                )
                if int(total or 0) == 0:
                    logger.warning("应用中心尚无记录（首次安装），跳过应用路由注册")
                    return []
                raise RuntimeError(
                    "应用中心无已启用应用，无法注册路由。"
                    "请先在应用中心安装并启用至少一个应用。"
                )

            return apps

        except Exception as e:
            logger.error(f"应用中心查询失败: {e}")
            raise RuntimeError(f"无法从应用中心加载启用应用: {e}") from e

        finally:
            if conn:
                await conn.close()

    @classmethod
    async def _register_app_models(cls, apps: List[Dict[str, Any]]) -> None:
        """
        注册应用模型到Tortoise ORM

        为每个活跃的应用注册其模型模块。
        """
        registered_models = []

        for app in apps:
            app_code = app['code']
            app_name = app['name']

            try:
                # 构建模型模块路径
                # 将应用代码中的连字符转换为下划线，以匹配Python模块命名规范
                module_code = app_code.replace('-', '_')
                model_module_path = f"apps.{module_code}.models"

                # 检查模块是否存在
                if cls._module_exists(model_module_path):
                    # 动态导入模型模块
                    model_module = importlib.import_module(model_module_path)

                    # 模型连接由 reload_tortoise_for_enabled_apps / Tortoise.init 统一绑定，
                    # 禁止在此旁路改 Tortoise 内部注册表。
                    try:
                        for attr_name in dir(model_module):
                            attr = getattr(model_module, attr_name)
                            if (
                                hasattr(attr, "_meta")
                                and hasattr(attr._meta, "db_table")
                                and hasattr(attr, "__bases__")
                                and hasattr(attr, "Meta")
                            ):
                                logger.debug(f"验证模型 {attr.__name__} 结构正常")
                    except Exception as setup_error:
                        logger.error(f"校验应用模型结构失败: {setup_error}")

                    # 注册到已注册模型集合
                    cls._registered_models.add(model_module_path)
                    registered_models.append(f"{app_name}({app_code})")

                    logger.debug(f"✅ 注册应用模型: {model_module_path}")
                else:
                    logger.warning(f"⚠️ 应用 {app_name}({app_code}) 的模型模块不存在: {model_module_path}")

            except Exception as e:
                logger.error(f"❌ 注册应用 {app_name}({app_code}) 模型失败: {e}")

        if registered_models:
            logger.debug(f"成功注册 {len(registered_models)} 个应用模型")
        else:
            logger.debug("没有应用模型需要注册")

    @classmethod
    async def _register_app_routes(
        cls,
        apps: List[Dict[str, Any]],
        *,
        defer_dedicated: bool = True,
        mount_finance: bool = True,
    ) -> None:
        """
        注册应用路由

        为每个活跃的应用注册其API路由。
        冷启动时定制应用只登记、不导入 API 包；reload_apps 仍立即导入。
        """
        if defer_dedicated:
            cls._deferred_dedicated_apps.clear()

        registered_routes = []

        for app in apps:
            app_code = app['code']
            app_name = app['name']

            if defer_dedicated and not cls._force_api_module_reload:
                from core.services.application.enabled_apps import manifest_is_dedicated_app

                if manifest_is_dedicated_app(app_code):
                    cls._deferred_dedicated_apps[app_code] = app
                    continue

            try:
                # 构建路由模块路径
                # 将应用代码中的连字符转换为下划线，以匹配Python模块命名规范
                module_code = app_code.replace('-', '_')
                route_module_path = f"apps.{module_code}.api.router"
                if module_code == "kuaicaiwu":
                    bridge = "apps.kuaizhizao.finance.api.kuaicaiwu_app_router"
                    if cls._module_exists(bridge):
                        route_module_path = bridge

                # 检查模块是否存在
                if cls._module_exists(route_module_path):
                    try:
                        # 动态导入路由模块
                        # 注意：在导入路由模块时，确保sys.path已正确设置
                        import sys
                        from pathlib import Path
                        # 本文件位于 src/core/services/application/，向上 4 级即为含 apps/、core/ 的 src 根目录（勿再拼 /src，否则会指向不存在的 src/src）
                        src_path = Path(__file__).resolve().parent.parent.parent.parent
                        if src_path.is_dir() and str(src_path) not in sys.path:
                            sys.path.insert(0, str(src_path))
                        
                        # 仅 reload_apps 才驱逐 api 包缓存。冷启动同进程里财务桥等已
                        # 加载的子模块就是本轮代码，删掉再导入会把 kuaizhizao 近 200
                        # 个模块重来一遍，生产向导等 /health 超时。
                        api_pkg_prefix = f"apps.{module_code}.api"
                        if cls._force_api_module_reload:
                            modules_to_remove = [
                                m
                                for m in sys.modules.keys()
                                if m == route_module_path or m.startswith(f"{api_pkg_prefix}.")
                            ]
                            if modules_to_remove:
                                logger.debug(
                                    f"🔄 移除 {len(modules_to_remove)} 个已缓存的 API 模块以便重新导入: {api_pkg_prefix}"
                                )
                                for m in modules_to_remove:
                                    del sys.modules[m]

                        route_module = importlib.import_module(route_module_path)

                        # 获取路由对象（通常命名为router）
                        router = getattr(route_module, 'router', None)
                        if router:
                            cls._registered_routes[app_code] = [router]
                            logger.debug(f"✅ 缓存路由对象: {app_code}")
                            registered_routes.append(f"{app_name}({app_code})")

                            route_manager = get_route_manager()
                            if route_manager:
                                # 使用 /api/v1 作为基础前缀，路由管理器会自动添加 /apps/{app_code}
                                route_prefix = '/api/v1'
                                route_manager.register_app_routes(app_code, [router], prefix=route_prefix)
                                logger.debug(f"✅ 通过路由管理器注册应用路由: {route_module_path}")
                            else:
                                logger.debug(f"✅ 缓存应用路由（路由管理器未初始化）: {route_module_path}")
                        else:
                            logger.warning(f"⚠️ 应用 {app_name}({app_code}) 的路由模块中未找到router对象")
                    except ImportError as ie:
                        logger.error(f"❌ 导入应用 {app_name}({app_code}) 路由模块失败: {ie}")
                        logger.info(f"💡 这可能是由于缺少运行时依赖导致的，请确保所有依赖都已正确安装")
                    except Exception as e:
                        import traceback
                        error_trace = traceback.format_exc()
                        logger.error(f"❌ 注册应用 {app_name}({app_code}) 路由时发生错误: {e}")
                        logger.error(f"❌ 错误详情:\n{error_trace}")
                else:
                    logger.warning(f"⚠️ 应用 {app_name}({app_code}) 的路由模块不存在: {route_module_path}")

            except Exception as e:
                logger.error(f"❌ 注册应用 {app_name}({app_code}) 路由失败: {e}")

        if registered_routes:
            logger.info(
                "应用 API 路由注册完成：{} 个 -> {}",
                len(registered_routes),
                ", ".join(registered_routes),
            )
        else:
            logger.warning("没有注册任何应用 API 路由，请检查 core_applications 是否已安装并启用")

        if defer_dedicated and cls._deferred_dedicated_apps:
            logger.info(
                "定制应用 API 延后到首次访问再导入: {}",
                ", ".join(sorted(cls._deferred_dedicated_apps)),
            )

        route_manager = get_route_manager()
        if mount_finance and route_manager and cls._registered_routes:
            from apps.kuaizhizao.finance.api.mount_host_finance_management_surfaces import (
                mount_host_finance_management_api_surfaces,
            )
            from core.services.application.enabled_apps import resolve_enabled_app_codes

            mount_codes = set(cls._registered_routes.keys())
            try:
                enabled = await resolve_enabled_app_codes()
                mount_codes |= {c for c in enabled if c in {"kuaizhizao", "kuaicaiwu"}}
            except Exception as mount_resolve_err:
                logger.warning(
                    "解析启用应用以补挂财务 API 失败，仅按已注册路由补挂: {}",
                    mount_resolve_err,
                )

            mount_host_finance_management_api_surfaces(
                route_manager.app,
                mount_codes,
            )

    @classmethod
    def dedicated_app_route_is_deferred(cls, app_code: str) -> bool:
        return app_code in cls._deferred_dedicated_apps

    @classmethod
    async def ensure_dedicated_app_routes(cls, app_code: str) -> None:
        """第一次访问定制应用时导入并挂上它的 API。已挂过则直接返回。"""
        if app_code not in cls._deferred_dedicated_apps:
            return
        if cls._dedicated_route_lock is None:
            cls._dedicated_route_lock = asyncio.Lock()
        async with cls._dedicated_route_lock:
            app = cls._deferred_dedicated_apps.get(app_code)
            if app is None:
                return
            logger.info("首次访问，导入定制应用 API: {}", app_code)
            await cls._register_app_routes(
                [app],
                defer_dedicated=False,
                mount_finance=False,
            )
            cls._deferred_dedicated_apps.pop(app_code, None)
            route_manager = get_route_manager()
            if route_manager is not None:
                route_manager.app.openapi_schema = None

    @classmethod
    def _module_exists(cls, module_path: str) -> bool:
        """
        检查Python模块是否存在

        注意：由于运行时依赖可能不完整，这里使用文件系统检查而不是导入检查

        Args:
            module_path: 模块路径，如 'apps.master_data.api.router'

        Returns:
            bool: 模块文件是否存在
        """
        try:
            # 将模块路径转换为文件路径
            # apps.master_data.api.router -> apps/master_data/api/router.py
            file_path = module_path.replace('.', '/') + '.py'

            # 检查文件是否存在于src目录中
            import os
            from pathlib import Path

            # 获取当前文件的目录，然后向上查找src目录
            current_file = Path(__file__)
            src_dir = current_file.parent.parent.parent.parent  # 向上4级到src目录

            # 1. 检查作为单个文件是否存在 (.py)
            py_file_path = module_path.replace('.', '/') + '.py'
            full_py_path = src_dir / py_file_path
            if full_py_path.exists():
                return True

            # 2. 检查作为包是否存在 (/__init__.py)
            init_file_path = module_path.replace('.', '/') + '/__init__.py'
            full_init_path = src_dir / init_file_path
            return full_init_path.exists()

        except Exception as e:
            logger.debug(f"检查模块 {module_path} 存在性失败: {e}")
            return False

    @classmethod
    def get_registered_models(cls) -> List[str]:
        """
        获取已注册的模型模块列表

        Returns:
            List[str]: 模型模块路径列表
        """
        return list(cls._registered_models)

    @classmethod
    def get_registered_routes(cls) -> Dict[str, List[Any]]:
        """
        获取已注册的路由对象

        Returns:
            Dict[str, List[Any]]: 应用代码 -> 路由对象列表 的映射
        """
        return cls._registered_routes.copy()

    @classmethod
    def get_registered_app_codes(cls) -> List[str]:
        """
        获取已注册的应用代码列表

        Returns:
            List[str]: 应用代码列表
        """
        return list(cls._registered_apps.keys())

    @classmethod
    async def reload_apps(cls) -> None:
        """
        重新加载应用配置

        用于应用安装/卸载/启用/停用后重新初始化，以及其它进程收到 apps_changed 之后。
        进程启动禁止调用：会把本轮已加载的 API 模块删掉再导入一遍。启动用 initialize()。
        """
        logger.info("🔄 重新加载应用配置...")

        from infra.infrastructure.database.database import reload_tortoise_for_enabled_apps

        # 先按启用集对齐 ORM（含修复 default_connection 丢失），再挂路由
        await reload_tortoise_for_enabled_apps()

        # 清空缓存
        cls._registered_apps.clear()
        cls._registered_models.clear()
        cls._registered_routes.clear()

        cls._force_api_module_reload = True
        try:
            await cls.initialize()
        finally:
            cls._force_api_module_reload = False
    
    @classmethod
    def _append_runtime_api_companions(
        cls, apps: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """宿主已启用时补上 API/ORM 伴生（磁盘已 compose，不必伴生 is_active）。"""
        from core.services.application.enabled_apps import apply_runtime_api_companions
        from apps.common.optional_pro import pro_app_available

        present = {str(a.get("code") or "") for a in apps if a.get("code")}
        needed = apply_runtime_api_companions(present) - present
        if not needed:
            return apps
        out = list(apps)
        for code in sorted(needed):
            if code in cls._placeholder_app_codes or not pro_app_available(code):
                continue
            out.append(
                {
                    "uuid": None,
                    "code": code,
                    "name": code,
                    "description": None,
                    "version": None,
                    "changelog": None,
                    "route_path": f"/apps/{code}",
                    "entry_point": None,
                    "menu_config": None,
                    "is_system": False,
                    "is_active": True,
                    "is_installed": True,
                    "created_at": None,
                    "updated_at": None,
                    "_runtime_api_companion": True,
                }
            )
            logger.info("路由发现补齐 API 伴生应用: {}", code)
        return out

    @classmethod
    async def register_single_app(cls, app_code: str) -> bool:
        """
        注册单个应用的路由，并按启用集重建 Tortoise ORM。

        用于应用启用时动态注册。进程级 ORM 按「任一租户已启用」加载，
        路由按应用 code 挂载；不得只查「首个租户」是否启用。

        ORM 重建失败必须抛出，不得吞掉后继续挂路由（否则会出现
        ``default_connection ... cannot be None``）。

        伴生应用（如快制造启用后的 kuaicaiwu）允许仅磁盘包就绪、应用中心未启用。
        """
        from infra.infrastructure.database.database import (
            get_db_connection,
            reload_tortoise_for_enabled_apps,
        )
        from core.services.application.enabled_apps import (
            clear_enabled_apps_cache,
            resolve_enabled_app_codes,
        )
        from apps.common.optional_pro import pro_app_available

        # 启用后先重建 ORM，再挂路由（否则会 default_connection is None）
        clear_enabled_apps_cache()
        await reload_tortoise_for_enabled_apps()

        conn = await get_db_connection()
        try:
            rows = await conn.fetch(
                """
                SELECT uuid, code, name, description, version, changelog,
                       route_path, entry_point, menu_config,
                       is_system, is_active, is_installed,
                       created_at, updated_at
                FROM core_applications
                WHERE code = $1
                  AND is_installed = TRUE
                  AND is_active = TRUE
                  AND deleted_at IS NULL
                ORDER BY tenant_id ASC
                LIMIT 1
                """,
                app_code,
            )

            if rows:
                app_data = dict(rows[0])
            else:
                enabled = await resolve_enabled_app_codes()
                if app_code not in enabled or not pro_app_available(app_code):
                    all_rows = await conn.fetch(
                        "SELECT tenant_id, code, is_active, is_installed FROM core_applications WHERE code = $1",
                        app_code,
                    )
                    logger.warning(f"应用 {app_code} 不存在或未启用；全部记录={all_rows}")
                    return False
                app_data = {
                    "uuid": None,
                    "code": app_code,
                    "name": app_code,
                    "description": None,
                    "version": None,
                    "changelog": None,
                    "route_path": f"/apps/{app_code}",
                    "entry_point": None,
                    "menu_config": None,
                    "is_system": False,
                    "is_active": True,
                    "is_installed": True,
                    "created_at": None,
                    "updated_at": None,
                    "_runtime_api_companion": True,
                }
                logger.info("以 API 伴生身份注册应用路由: {}", app_code)
        finally:
            await conn.close()

        if app_data.get("menu_config") and isinstance(app_data["menu_config"], str):
            try:
                app_data["menu_config"] = json.loads(app_data["menu_config"])
            except json.JSONDecodeError:
                app_data["menu_config"] = None

        try:
            await cls._register_app_routes([app_data])
        except Exception as route_error:
            import traceback

            logger.error(
                f"❌ 应用 {app_code} 路由注册失败: {route_error}\n{traceback.format_exc()}"
            )
            raise

        cls._registered_apps[app_code] = app_data
        logger.info(f"✅ 应用 {app_code} 动态注册成功")
        from core.services.runtime_events import EVENT_APPS_CHANGED, publish_runtime_event

        await publish_runtime_event(EVENT_APPS_CHANGED)  # 多 worker：其它进程照此重载
        return True
    
    @classmethod
    async def unregister_single_app(cls, app_code: str) -> None:
        """
        注销单个应用的路由
        
        用于应用禁用时移除路由。
        
        注意：FastAPI 不支持动态移除路由，这里只是从缓存中移除
        实际的路由仍然存在，但可以通过权限中间件来阻止访问
        
        Args:
            app_code: 应用代码
        """
        try:
            from core.services.application.enabled_apps import (
                clear_enabled_apps_cache,
                resolve_enabled_app_codes,
            )

            clear_enabled_apps_cache()
            still_needed = app_code in await resolve_enabled_app_codes()
            if still_needed:
                logger.info(
                    "应用 {} 仍为启用集/API 伴生所需，跳过路由注销",
                    app_code,
                )
                return

            # 从缓存中移除
            if app_code in cls._registered_routes:
                del cls._registered_routes[app_code]
                logger.info(f"✅ 应用 {app_code} 的路由已从缓存中移除")
            
            # 从路由管理器中移除
            route_manager = get_route_manager()
            if route_manager:
                route_manager.unregister_app_routes(app_code)

            from core.services.runtime_events import EVENT_APPS_CHANGED, publish_runtime_event

            await publish_runtime_event(EVENT_APPS_CHANGED)  # 多 worker：其它进程照此重载

        except Exception as e:
            logger.error(f"❌ 注销应用 {app_code} 失败: {e}")

    @classmethod
    async def is_app_registered(cls, app_code: str) -> bool:
        """
        检查应用是否已注册

        Args:
            app_code: 应用代码

        Returns:
            bool: 是否已注册
        """
        return app_code in cls._registered_apps

    @classmethod
    async def get_app_info(cls, app_code: str) -> Optional[Dict[str, Any]]:
        """
        获取应用信息

        Args:
            app_code: 应用代码

        Returns:
            Optional[Dict[str, Any]]: 应用信息
        """
        return cls._registered_apps.get(app_code)
