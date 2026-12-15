"""
租户级内置定时任务目录（唯一真源）。

业务配置「定时任务」Tab 展示并可编辑 cron/启用；执行由 ScheduledTask + scheduled-task/execute 统一调度。

``SCHEDULED_JOB_PRESETS`` 只保存内核与通用应用的预设；定制应用在自己的 extension_hooks 导入时经
``register_app_scheduled_jobs`` 登记，读取统一走 ``all_scheduled_job_presets`` / ``get_preset``。
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, List, Optional

from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded


@dataclass(frozen=True)
class ScheduledJobPreset:
    code: str
    name: str
    description: str
    module: str
    required_app: str
    default_cron: str
    default_active: bool = True


# 模块 id 对齐配置中心 BASE_MODULES
SCHEDULED_JOB_PRESETS: List[ScheduledJobPreset] = [
    ScheduledJobPreset(
        code="kuaizhizao.inventory_alert_check",
        name="库存预警检查",
        description="扫描即时库存，按预警规则与物料阈值生成或解除低库存、高库存、过期预警记录",
        module="warehouse",
        required_app="kuaizhizao",
        default_cron="*/30 * * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.exception_detection",
        name="异常自动检测",
        description="检测在制工单缺料与销售交期延误等异常并写入异常中心",
        module="production",
        required_app="kuaizhizao",
        default_cron="0 * * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.work_order_score_recalc",
        name="工单综合分重算",
        description="批量重算已下达工单的排程与领料综合分",
        module="production",
        required_app="kuaizhizao",
        default_cron="*/30 * * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.maintenance_reminder",
        name="设备保养提醒",
        description="扫描保养计划并生成到期保养提醒",
        module="equipment",
        required_app="kuaizhizao",
        default_cron="0 8 * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.equipment_supervision",
        name="设备点检督促",
        description="检查点检未完成与审核超时并发送督促通知",
        module="equipment",
        required_app="kuaizhizao",
        default_cron="30 8 * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.delivery_delay_notification",
        name="交期延误提醒",
        description="检查销售与采购订单交期延误并发送站内提醒",
        module="sales",
        required_app="kuaizhizao",
        default_cron="0 9 * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.customer_pool_recycle",
        name="客户池自动回收",
        description="将到达回收时间的私海客户自动回收到客户池",
        module="sales",
        required_app="kuaizhizao",
        default_cron="30 2 * * *",
    ),
    ScheduledJobPreset(
        code="kuaizhizao.warehouse_kingdee_alignment",
        name="仓储单据金蝶对齐检查",
        description="检查已过账仓储单是否已关联金蝶、撤回是否两侧一致；有红灯时即时库存同步会拒绝覆盖本地批次",
        module="warehouse",
        required_app="kuaizhizao",
        default_cron="15 * * * *",
        default_active=True,
    ),
    ScheduledJobPreset(
        code="kuaizhizao.external_master_data_sync",
        name="外部主数据定时同步",
        description="按绑定配置同步外部单位、物料、客户、订单等主数据",
        module="common",
        required_app="kuaizhizao",
        default_cron="*/5 * * * *",
    ),
]

# app_code → 该应用自有的预设（定制应用在 extension_hooks 导入时登记）
_APP_SCHEDULED_JOB_PRESETS: Dict[str, tuple[ScheduledJobPreset, ...]] = {}


def register_app_scheduled_jobs(app_code: str, presets: Iterable[ScheduledJobPreset]) -> None:
    """登记某个应用自有的定时任务预设；required_app 须为该应用，code 不得与已有预设重复。"""
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("定时任务预设登记必须提供 app_code")
    taken = {preset.code for preset in SCHEDULED_JOB_PRESETS}
    for other_app, other_presets in _APP_SCHEDULED_JOB_PRESETS.items():
        if other_app != owner:
            taken.update(preset.code for preset in other_presets)
    registered: List[ScheduledJobPreset] = []
    for preset in presets:
        if not isinstance(preset, ScheduledJobPreset):
            raise ValueError(f"应用 {owner} 的定时任务预设须为 ScheduledJobPreset: {preset!r}")
        if preset.required_app != owner:
            raise ValueError(
                f"应用 {owner} 的定时任务预设 {preset.code} required_app 应为 {owner}，实际为 {preset.required_app}"
            )
        if preset.code in taken:
            raise ValueError(f"应用 {owner} 的定时任务 code 与已有预设重复: {preset.code}")
        taken.add(preset.code)
        registered.append(preset)
    _APP_SCHEDULED_JOB_PRESETS[owner] = tuple(registered)


def all_scheduled_job_presets() -> List[ScheduledJobPreset]:
    """内核与全部已登记应用的定时任务预设（内核在前）。"""
    ensure_dedicated_runtime_hooks_loaded()
    merged: List[ScheduledJobPreset] = list(SCHEDULED_JOB_PRESETS)
    for app_presets in _APP_SCHEDULED_JOB_PRESETS.values():
        merged.extend(app_presets)
    return merged


def get_preset(code: str) -> Optional[ScheduledJobPreset]:
    key = (code or "").strip()
    for preset in all_scheduled_job_presets():
        if preset.code == key:
            return preset
    return None
