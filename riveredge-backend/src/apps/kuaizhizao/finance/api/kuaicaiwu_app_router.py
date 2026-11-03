"""
轻财务 (kuaicaiwu) API 入口（快制造宿主编排）。

税务设置等 ORM 真源在 ``apps.kuaizhizao.finance``；Pro 包内旧模型副本未注册时会
``default_connection ... cannot be None``。本模块在路由层统一走宿主 tax API。
"""

from __future__ import annotations

from fastapi import APIRouter

from apps.kuaicaiwu.api.cost import (
    cost_calculations_router,
    cost_comparison_router,
    cost_dashboard_router,
    cost_optimization_router,
    cost_report_router,
    cost_rules_router,
    outsource_cost_router,
    production_cost_router,
    purchase_cost_router,
    quality_cost_router,
    standard_costs_router,
)
from apps.kuaicaiwu.api.fixed_assets import router as fixed_assets_router
from apps.kuaicaiwu.api.gl import router as gl_router
from apps.kuaicaiwu.api.management_report import router as management_report_router
from apps.kuaizhizao.finance.api.tax import router as tax_router

router = APIRouter(tags=["App - Kuaicaiwu - Overview"])

router.include_router(cost_rules_router)
router.include_router(cost_calculations_router)
router.include_router(production_cost_router)
router.include_router(outsource_cost_router)
router.include_router(purchase_cost_router)
router.include_router(quality_cost_router)
router.include_router(cost_comparison_router)
router.include_router(cost_optimization_router)
router.include_router(cost_report_router)
router.include_router(standard_costs_router)
router.include_router(cost_dashboard_router)
router.include_router(management_report_router)
router.include_router(gl_router)
router.include_router(tax_router)
router.include_router(fixed_assets_router)


@router.get("/health")
async def health_check():
    return {"status": "ok", "app": "kuaicaiwu", "api_bridge": "kuaizhizao-finance-tax"}
