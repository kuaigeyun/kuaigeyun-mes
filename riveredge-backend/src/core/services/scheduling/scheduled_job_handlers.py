"""内置定时任务执行处理器（按 preset code 分发）。"""

from __future__ import annotations

from typing import Any, Awaitable, Callable, Dict, Optional

from loguru import logger

Handler = Callable[[int, Dict[str, Any]], Awaitable[Dict[str, Any]]]


async def _inventory_alert_check(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.services.inventory_alert_service import InventoryAlertService

    result = await InventoryAlertService().run_inventory_alert_check(
        tenant_id,
        operator_id=None,
        scheduled=True,
    )
    return {
        "success": True,
        "checked_balances": result.checked_balances,
        "triggered_count": result.triggered_count,
        "resolved_count": result.resolved_count,
    }


async def _exception_detection(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.workflows.functions.exception_detection_workflow import (
        run_exception_detection_for_tenant,
    )

    out = await run_exception_detection_for_tenant(tenant_id)
    return out if isinstance(out, dict) else {"success": True}


async def _work_order_score_recalc(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.services.work_order_score_service import WorkOrderScoreService

    result = await WorkOrderScoreService().batch_refresh(
        tenant_id=tenant_id,
        work_order_ids=None,
        scenarios=["scheduling", "picking"],
        include_kitting=False,
    )
    return {"success": True, **result}


async def _maintenance_reminder(tenant_id: int, cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.services.maintenance_reminder_service import MaintenanceReminderService
    from apps.kuaizhizao.services.equipment_supervision_service import dispatch_maintenance_supervision

    advance_days = int(cfg.get("advance_days") or 7)
    service = MaintenanceReminderService()
    result = await service.check_maintenance_plans(tenant_id=tenant_id, advance_days=advance_days)
    supervision = await dispatch_maintenance_supervision(
        tenant_id=tenant_id,
        created_reminders=result.get("created_reminders") or [],
    )
    return {
        "success": True,
        "checked_count": result.get("checked_count"),
        "reminder_count": result.get("reminder_count"),
        "supervision": supervision,
    }


async def _equipment_supervision(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.services.equipment_supervision_service import (
        check_and_notify_spot_check_overdue,
    )

    spot_result = await check_and_notify_spot_check_overdue(tenant_id=tenant_id)
    return {"success": True, **spot_result}


async def _delivery_delay_notification(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.services.delivery_delay_notification_service import (
        check_and_notify_delivery_delays,
    )

    result = await check_and_notify_delivery_delays(tenant_id=tenant_id)
    return {"success": True, **result}


async def _customer_pool_recycle(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaizhizao.services.customer_pool_service import CustomerPoolService

    result = await CustomerPoolService.execute_recycle_job_for_tenant(tenant_id)
    return {"success": True, **result}


async def _warehouse_kingdee_alignment(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.kuaiconnect.services.document_push.warehouse_kingdee_alignment import (
        list_inventory_pull_blockers,
    )

    blockers = await list_inventory_pull_blockers(tenant_id)
    if blockers:
        logger.warning(
            "仓储单据与金蝶未对齐 tenant={} count={} sample={}",
            tenant_id,
            len(blockers),
            blockers[:8],
        )
    return {"success": True, "blocker_count": len(blockers), "blockers": blockers[:20]}


async def _external_master_data_sync(tenant_id: int, _cfg: Dict[str, Any]) -> Dict[str, Any]:
    from apps.common.optional_pro import pro_orm_ready

    if not pro_orm_ready("kuaiconnect"):
        return {"success": True, "skipped": True, "reason": "kuaiconnect_not_ready"}
    from apps.kuaiconnect.services.inbound_sync.external_sync_scheduler import (
        ExternalSyncSchedulerService,
    )

    stats = await ExternalSyncSchedulerService.run_due_syncs_for_tenant(tenant_id)
    return {"success": True, "stats": stats}


BUILTIN_JOB_HANDLERS: Dict[str, Handler] = {
    "kuaizhizao.inventory_alert_check": _inventory_alert_check,
    "kuaizhizao.exception_detection": _exception_detection,
    "kuaizhizao.work_order_score_recalc": _work_order_score_recalc,
    "kuaizhizao.maintenance_reminder": _maintenance_reminder,
    "kuaizhizao.equipment_supervision": _equipment_supervision,
    "kuaizhizao.delivery_delay_notification": _delivery_delay_notification,
    "kuaizhizao.customer_pool_recycle": _customer_pool_recycle,
    "kuaizhizao.warehouse_kingdee_alignment": _warehouse_kingdee_alignment,
    "kuaizhizao.external_master_data_sync": _external_master_data_sync,
}

# app_code → 该应用自有的预设 code → 处理器（定制应用在 extension_hooks 导入时登记）
_APP_JOB_HANDLERS: Dict[str, Dict[str, Handler]] = {}


def register_app_scheduled_job_handlers(app_code: str, handlers: Dict[str, Handler]) -> None:
    """登记某个应用自有的内置定时任务处理器；code 不得与内核或其它应用重复。"""
    from core.config.scheduled_job_registry import SCHEDULED_JOB_PRESETS

    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("定时任务处理器登记必须提供 app_code")
    taken = set(BUILTIN_JOB_HANDLERS) | {preset.code for preset in SCHEDULED_JOB_PRESETS}
    for other_app, other in _APP_JOB_HANDLERS.items():
        if other_app != owner:
            taken.update(other)
    registered: Dict[str, Handler] = {}
    for raw_code, handler in handlers.items():
        code = str(raw_code or "").strip()
        if not code or not callable(handler):
            raise ValueError(f"应用 {owner} 的定时任务处理器登记不完整: {raw_code!r}")
        if code in taken:
            raise ValueError(f"应用 {owner} 的定时任务处理器与已有登记重复: {code}")
        registered[code] = handler
    _APP_JOB_HANDLERS[owner] = registered


def builtin_job_handler(code: str) -> Optional[Handler]:
    """内置定时任务处理器：内核 ∪ 已登记应用。"""
    from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

    handler = BUILTIN_JOB_HANDLERS.get(code)
    if handler is not None:
        return handler
    ensure_dedicated_runtime_hooks_loaded()
    for app_handlers in _APP_JOB_HANDLERS.values():
        if code in app_handlers:
            return app_handlers[code]
    return None


async def execute_builtin_scheduled_job(
    tenant_id: int,
    handler_code: str,
    task_config: Dict[str, Any],
) -> Dict[str, Any]:
    code = (handler_code or "").strip()
    handler = builtin_job_handler(code)
    if not handler:
        return {"success": False, "error": f"未注册的内置定时任务: {code}"}
    try:
        return await handler(tenant_id, task_config or {})
    except Exception as exc:
        logger.error("内置定时任务执行失败 tenant={} code={}: {}", tenant_id, code, exc)
        return {"success": False, "error": str(exc)}
