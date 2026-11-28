"""快制造宿主财务管理 API 挂载面（kuaizhizao / kuaicaiwu 路径对齐）。

财务管理真源在 apps.kuaizhizao.finance；主路由在快制造 router 内。
本模块在进程启动时按启用应用补挂同源 finance_management，避免仅启用轻财务或
主应用路由未挂上时 /apps/kuaizhizao/purchase-invoices 404。

路由挂载不依赖 host_finance_orm_ready：ORM 未就绪时应在请求期暴露错误，不能静默不挂路由。
"""

from __future__ import annotations

from collections.abc import Collection

from fastapi import FastAPI
from loguru import logger

_HOSTS = frozenset({"kuaizhizao", "kuaicaiwu"})
_MOUNTED_SURFACES: set[str] = set()


def _surface_has_purchase_invoices_route(
    app: FastAPI,
    surface: str,
    *,
    api_prefix: str = "/api/v1",
) -> bool:
    list_path = f"{api_prefix}/apps/{surface}/purchase-invoices".rstrip("/")
    for route in app.routes:
        path = (getattr(route, "path", None) or "").rstrip("/")
        if path == list_path:
            return True
    return False


def mount_host_finance_management_api_surfaces(
    app: FastAPI,
    registered_app_codes: Collection[str],
    *,
    api_prefix: str = "/api/v1",
) -> None:
    codes = {str(c).strip() for c in registered_app_codes if str(c or "").strip()}
    host_enabled = codes.intersection(_HOSTS)
    if not host_enabled:
        return

    from apps.kuaizhizao.finance.api.finance_management_router import (
        router as finance_management_router,
    )

    mounted: list[str] = []
    for surface in sorted(host_enabled):
        mount_key = f"{api_prefix}/apps/{surface}"
        if mount_key in _MOUNTED_SURFACES:
            continue
        if _surface_has_purchase_invoices_route(app, surface, api_prefix=api_prefix):
            logger.debug(
                "宿主财务管理 API 已存在 surface={}，跳过补挂",
                surface,
            )
            continue

        app.include_router(
            finance_management_router,
            prefix=mount_key,
        )
        _MOUNTED_SURFACES.add(mount_key)
        mounted.append(surface)

    if not mounted:
        return

    from apps.common.optional_pro import host_finance_orm_ready

    orm_ready = host_finance_orm_ready()
    logger.info(
        "宿主财务管理 API 补挂完成 surfaces={} host_finance_orm_ready={}",
        ",".join(mounted),
        orm_ready,
    )
    if not orm_ready:
        logger.warning(
            "宿主财务管理 ORM 未完全就绪；财务路由已补挂，若调用仍失败请检查 ORM 注册并重启 API"
        )