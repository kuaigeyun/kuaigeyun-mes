"""快制造宿主财务管理 API 挂载面（kuaizhizao / kuaicaiwu 路径对齐）。

财务管理真源在 apps.kuaizhizao.finance；完整快制造路由已含 finance_management。
仅启用轻财务、或前端仍走 /apps/kuaicaiwu 时，在此补挂同源路由，避免 404。
"""

from __future__ import annotations

from collections.abc import Collection

from fastapi import FastAPI
from loguru import logger

_HOSTS = frozenset({"kuaizhizao", "kuaicaiwu"})


def mount_host_finance_management_api_surfaces(
    app: FastAPI,
    registered_app_codes: Collection[str],
    *,
    api_prefix: str = "/api/v1",
) -> None:
    from apps.common.optional_pro import host_finance_orm_ready

    if not host_finance_orm_ready():
        return
    codes = {str(c).strip() for c in registered_app_codes if str(c or "").strip()}
    if not codes.intersection(_HOSTS):
        return

    from apps.kuaizhizao.finance.api.finance_management_router import (
        router as finance_management_router,
    )

    has_kzz = "kuaizhizao" in codes
    has_kcw = "kuaicaiwu" in codes
    mounted: list[str] = []

    if has_kzz and not has_kcw:
        app.include_router(
            finance_management_router,
            prefix=f"{api_prefix}/apps/kuaicaiwu",
        )
        mounted.append("kuaicaiwu")
    elif has_kcw and not has_kzz:
        for surface in ("kuaicaiwu", "kuaizhizao"):
            app.include_router(
                finance_management_router,
                prefix=f"{api_prefix}/apps/{surface}",
            )
            mounted.append(surface)
    elif has_kzz and has_kcw:
        app.include_router(
            finance_management_router,
            prefix=f"{api_prefix}/apps/kuaicaiwu",
        )
        mounted.append("kuaicaiwu")

    if mounted:
        logger.info(
            "宿主财务管理 API 补挂完成（surfaces={}）",
            ",".join(mounted),
        )