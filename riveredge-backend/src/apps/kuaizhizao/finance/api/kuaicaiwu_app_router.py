"""
轻财务 (kuaicaiwu) API 入口（快制造宿主编排）。

轻财务 Pro 能力（总账/成本/税/固定资产等）真源在 ``apps.kuaicaiwu``；
宿主仅编排挂载，不在主仓跟踪 Pro 段源码。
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
from apps.kuaicaiwu.api.tax import router as tax_router
from apps.kuaizhizao.finance.api.finance_management_router import (
    router as finance_management_router,
)

router = APIRouter(tags=["App - Kuaicaiwu - Overview"])

router.include_router(finance_management_router)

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
    return {"status": "ok", "app": "kuaicaiwu", "api_bridge": "kuaicaiwu-pro"}
