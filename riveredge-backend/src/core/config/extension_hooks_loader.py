"""按 manifest code 动态加载各模块 extension_hooks。"""

from __future__ import annotations

import importlib
from types import ModuleType
from typing import Any, Dict, Optional, Set, Tuple

from loguru import logger

from core.config.extension_provider import app_code_to_python_package

_LOADED_DEDICATED_HOOKS: set[str] = set()
_RUNTIME_HOOKS_ENSURED = False


def dedicated_packages_on_disk() -> Tuple[str, ...]:
    """磁盘上 manifest 声明为定制的应用包名（只按 is_dedicated / market_category 判定，不写死应用名）。"""
    import json
    import pkgutil
    from pathlib import Path

    import apps

    out: list[str] = []
    for info in pkgutil.iter_modules(apps.__path__):
        pkg = info.name
        if not info.ispkg:
            continue
        manifest_path = Path(apps.__path__[0]) / pkg / "manifest.json"
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not (
            manifest.get("is_dedicated") is True
            or str(manifest.get("market_category") or "").strip() == "dedicated"
        ):
            continue
        out.append(pkg)
    return tuple(out)


def load_dedicated_runtime_hooks() -> Tuple[str, ...]:
    """导入磁盘上全部定制应用的 extension_hooks，返回本次新导入的包名。

    定制应用在自己的 extension_hooks 模块导入时登记运行时接管（审批写回的服务定位、提醒派发）
    与自己在内核各登记表里的条目（编码规则页面、系统字典、上传业务访问、客户端产品等）。
    Web 进程随路由挂载就会导入；定时任务进程不挂路由，须在用到接管前调用本函数。
    只按 manifest 的 is_dedicated / market_category 判定，不写死应用名；重复调用无副作用。
    """
    loaded: list[str] = []
    for pkg in dedicated_packages_on_disk():
        if pkg in _LOADED_DEDICATED_HOOKS:
            continue
        _LOADED_DEDICATED_HOOKS.add(pkg)
        try:
            importlib.import_module(f"apps.{pkg}.extension_hooks")
        except ModuleNotFoundError:
            # 该定制应用没有提供钩子模块
            continue
        except Exception as exc:
            # 一个应用的钩子出错不应拦住其它应用
            logger.warning("导入定制应用运行时钩子失败 app={} error={}", pkg, exc)
            continue
        loaded.append(pkg)
    return tuple(loaded)


def ensure_dedicated_runtime_hooks_loaded() -> None:
    """进程内首次调用时导入全部定制应用的 extension_hooks；内核各登记表的读取入口在取应用登记项前调用。"""
    global _RUNTIME_HOOKS_ENSURED
    if _RUNTIME_HOOKS_ENSURED:
        return
    _RUNTIME_HOOKS_ENSURED = True
    load_dedicated_runtime_hooks()


def installed_dedicated_app_codes(installed_app_codes: Set[str]) -> Tuple[str, ...]:
    """已安装应用里属于磁盘上定制应用的部分，返回 manifest code（按磁盘发现顺序）。"""
    installed = {str(code).strip() for code in installed_app_codes if code}
    return tuple(
        pkg.replace("_", "-")
        for pkg in dedicated_packages_on_disk()
        if pkg.replace("_", "-") in installed
    )


async def _call_dedicated_preset_hook(app_code: str, hook_name: str, tenant_id: int) -> int:
    """调用钩子并归一为新建数量；未提供该钩子的应用返回 0。"""
    mod = load_extension_hooks_module(app_code)
    if mod is None:
        return 0
    fn = getattr(mod, hook_name, None)
    if not callable(fn):
        return 0
    return int(await fn(tenant_id) or 0)


async def load_dedicated_message_template_presets(
    tenant_id: int, installed_app_codes: Set[str]
) -> int:
    """定制应用在 extension_hooks 里实现 ``async load_message_template_presets(tenant_id) -> int``，返回新建数量。"""
    return sum(
        await _call_dedicated_preset_hook(app_code, "load_message_template_presets", tenant_id)
        for app_code in installed_dedicated_app_codes(installed_app_codes)
    )


async def load_dedicated_notification_rule_presets(
    tenant_id: int, installed_app_codes: Set[str]
) -> int:
    """定制应用在 extension_hooks 里实现 ``async load_notification_rule_presets(tenant_id) -> int``，返回新建数量。"""
    return sum(
        await _call_dedicated_preset_hook(app_code, "load_notification_rule_presets", tenant_id)
        for app_code in installed_dedicated_app_codes(installed_app_codes)
    )


async def load_dedicated_print_template_presets(
    tenant_id: int, installed_app_codes: Set[str]
) -> int:
    """定制应用在 extension_hooks 里实现 ``async load_print_template_presets(tenant_id) -> int``，返回新建数量。"""
    return sum(
        await _call_dedicated_preset_hook(app_code, "load_print_template_presets", tenant_id)
        for app_code in installed_dedicated_app_codes(installed_app_codes)
    )


def load_extension_hooks_module(app_code: str) -> Optional[ModuleType]:
    pkg = app_code_to_python_package(app_code)
    if not pkg:
        return None
    try:
        return importlib.import_module(f"apps.{pkg}.extension_hooks")
    except ModuleNotFoundError:
        return None


def resolve_profile_seed_from_hooks(app_code: str, profile_key: str) -> Optional[Dict[str, Any]]:
    mod = load_extension_hooks_module(app_code)
    if mod is None:
        return None
    resolver = getattr(mod, "resolve_profile_seed", None)
    if not callable(resolver):
        return None
    return resolver(profile_key)


async def apply_standalone_via_hooks(tenant_id: int, app_code: str, extension_id: str) -> None:
    mod = load_extension_hooks_module(app_code)
    if mod is None:
        return
    fn = getattr(mod, "apply_standalone", None)
    if not callable(fn):
        return
    await fn(tenant_id, extension_id)


async def revert_standalone_via_hooks(tenant_id: int, app_code: str, extension_id: str) -> None:
    mod = load_extension_hooks_module(app_code)
    if mod is None:
        return
    fn = getattr(mod, "revert_standalone", None)
    if not callable(fn):
        return
    await fn(tenant_id, extension_id)


def host_capabilities_from_hooks(app_code: str) -> Dict[str, Dict[str, Any]]:
    mod = load_extension_hooks_module(app_code)
    if mod is None:
        return {}
    raw = getattr(mod, "HOST_CAPABILITIES", None)
    if not isinstance(raw, dict):
        return {}
    return dict(raw)
