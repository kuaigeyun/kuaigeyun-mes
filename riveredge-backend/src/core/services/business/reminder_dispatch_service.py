"""提醒事件到期派发（INF-03 扫描端）。"""

from __future__ import annotations

from typing import Awaitable, Callable, Dict, List, Optional

from loguru import logger

from tortoise.expressions import Q

from core.models.reminder_event import ReminderEvent
from core.services.business.reminder_event_service import (
    REMINDER_MAX_ATTEMPTS,
    ReminderEventService,
)
from core.utils.timezone_utils import resolve_business_datetime, to_api_isoformat
from infra.models.tenant import Tenant

ReminderHandler = Callable[[int, ReminderEvent], Awaitable[None]]
ReminderPreparer = Callable[[], Awaitable[None]]

_DISPATCHERS: Dict[str, ReminderHandler] = {}
_PREPARERS: List[ReminderPreparer] = []
_HANDLERS_LOADED = False


def register_reminder_handler(rule_code_prefix: str, handler: ReminderHandler) -> None:
    prefix = str(rule_code_prefix or "").strip()
    if not prefix:
        raise ValueError("rule_code_prefix 不能为空")
    _DISPATCHERS[prefix] = handler


def register_reminder_preparer(preparer: ReminderPreparer) -> None:
    """登记扫描前准备逻辑（如按日历幂等写入待发 ReminderEvent）。"""
    if preparer not in _PREPARERS:
        _PREPARERS.append(preparer)


def _ensure_domain_handlers() -> None:
    global _HANDLERS_LOADED
    if _HANDLERS_LOADED:
        return
    from apps.common.optional_pro import pro_app_available

    if pro_app_available("kuaiplm"):
        from apps.kuaiplm.services import annual_lab_plan_reminder_service  # noqa: F401
        from apps.kuaiplm.services import trial_flow_reminder_service  # noqa: F401
        from apps.kuaiplm.services import plm_pending_approval_reminder_service  # noqa: F401
    if pro_app_available("kuaioa"):
        from apps.kuaioa.services import training_reminder_service  # noqa: F401
        from apps.kuaioa.services import license_reminder_service  # noqa: F401
        from apps.kuaioa.services import kuaioa_form_request_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import equipment_calibration_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import inventory_verify_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import mold_signback_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import quality_complaint_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import spot_check_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import line_rebind_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import equipment_fault_reminder_service  # noqa: F401
    from apps.kuaizhizao.services import supplier_eval_env_reminder_service  # noqa: F401

    _HANDLERS_LOADED = True


async def _run_preparers() -> None:
    for preparer in _PREPARERS:
        try:
            await preparer()
        except Exception as exc:
            logger.error("提醒准备失败 preparer={}: {}", preparer.__name__, exc)


def _resolve_handler(rule_code: Optional[str]) -> Optional[ReminderHandler]:
    code = str(rule_code or "").strip()
    if not code:
        return None
    for prefix, handler in _DISPATCHERS.items():
        if code.startswith(prefix):
            return handler
    return None


class ReminderDispatchService:
    @staticmethod
    async def process_due_for_tenant(tenant_id: int, *, limit: int = 100) -> dict:
        _ensure_domain_handlers()
        now = resolve_business_datetime()
        # failed 仅在未达重试上限时再扫，避免永久失败事件每分钟占满 Worker
        due_q = Q(status="pending") | Q(
            status="failed", attempt_count__lt=REMINDER_MAX_ATTEMPTS
        )
        rows = (
            await ReminderEvent.filter(
                due_q,
                tenant_id=tenant_id,
                planned_at__lte=now,
                deleted_at__isnull=True,
            )
            .order_by("planned_at", "id")
            .limit(limit)
        )
        sent = 0
        stopped = 0
        failed = 0
        skipped = 0
        for row in rows:
            claimed = await ReminderEventService.claim_for_send(tenant_id, row.id)
            if not claimed:
                skipped += 1
                continue
            from core.services.approval.approval_app_override import (
                resolve_reminder_override,
            )

            handler = await resolve_reminder_override(
                tenant_id, claimed.rule_code
            ) or _resolve_handler(claimed.rule_code)
            if not handler:
                await ReminderEventService.mark_failed(
                    tenant_id,
                    claimed.id,
                    f"未注册提醒处理器: {claimed.rule_code}",
                )
                failed += 1
                continue
            try:
                outcome = await handler(tenant_id, claimed)
                if outcome == "stopped":
                    stopped += 1
                else:
                    await ReminderEventService.mark_sent(tenant_id, claimed.id)
                    sent += 1
            except Exception as exc:
                logger.error(
                    "提醒派发失败 tenant={} event={} rule={}: {}",
                    tenant_id,
                    claimed.id,
                    claimed.rule_code,
                    exc,
                )
                await ReminderEventService.mark_failed(tenant_id, claimed.id, str(exc))
                failed += 1
        return {
            "tenant_id": tenant_id,
            "checked": len(rows),
            "sent": sent,
            "stopped": stopped,
            "failed": failed,
            "skipped": skipped,
            "timestamp": to_api_isoformat(now),
        }

    @staticmethod
    async def process_all_due(*, limit_per_tenant: int = 100) -> dict:
        _ensure_domain_handlers()
        # 定制应用的「扫描前登记」与派发接管都在它们的钩子模块里，定时任务进程须先导入
        from core.services.approval.approval_app_override import (
            ensure_dedicated_hooks_loaded,
        )

        ensure_dedicated_hooks_loaded()
        await _run_preparers()
        now = resolve_business_datetime()
        tenant_ids = (
            await ReminderEvent.filter(
                Q(status="pending")
                | Q(status="failed", attempt_count__lt=REMINDER_MAX_ATTEMPTS),
                planned_at__lte=now,
                deleted_at__isnull=True,
            )
            .distinct()
            .values_list("tenant_id", flat=True)
        )
        results = []
        totals = {"sent": 0, "stopped": 0, "failed": 0, "skipped": 0, "checked": 0}
        for tenant_id in tenant_ids:
            tid = int(tenant_id)
            if not await Tenant.filter(id=tid).exists():
                stopped_n = await ReminderEvent.filter(
                    tenant_id=tid,
                    status__in=["pending", "failed", "claimed"],
                    deleted_at__isnull=True,
                ).update(
                    status="stopped",
                    stopped_reason="组织不存在",
                    last_error=None,
                )
                logger.warning(
                    "提醒派发跳过不存在组织 tenant={} stopped={}", tid, stopped_n
                )
                results.append(
                    {
                        "tenant_id": tid,
                        "checked": 0,
                        "sent": 0,
                        "stopped": int(stopped_n or 0),
                        "failed": 0,
                        "skipped": 0,
                        "timestamp": to_api_isoformat(now),
                    }
                )
                totals["stopped"] += int(stopped_n or 0)
                continue
            one = await ReminderDispatchService.process_due_for_tenant(
                tid, limit=limit_per_tenant
            )
            results.append(one)
            for key in totals:
                totals[key] += int(one.get(key) or 0)
        return {
            "success": True,
            "tenant_count": len(tenant_ids),
            "timestamp": to_api_isoformat(now),
            "totals": totals,
            "tenants": results,
        }
