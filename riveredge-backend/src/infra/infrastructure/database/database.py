"""
数据库连接和配置模块

配置 Tortoise ORM 数据库连接
使用 Tortoise ORM 官方推荐的 register_tortoise 方式自动管理连接池
"""

from tortoise.contrib.fastapi import register_tortoise
from tortoise import Tortoise
from tortoise.exceptions import OperationalError
from loguru import logger
import asyncio
import os
import sys
from typing import Any

from core.utils.db_transaction import install_reentrant_nested_transaction
from infra.config.infra_config import infra_settings as settings

# 进程加载数据库模块时即生效，覆盖 API 与 Taskiq worker，避免首个请求才碰到未修补的嵌套锁。
install_reentrant_nested_transaction()


def _load_backend_dotenv_into_environ() -> None:
    """把 riveredge-backend/.env 载入 os.environ（不覆盖已有键）。

    启动脚本常只 source deploy.env；低配写入的 RIVEREDGE_DB_POOL_* 等在 .env 里，
    若此处不加载，模块级 _int_env 会一直落到默认 2/10，低配池形同未生效。
    """
    try:
        from dotenv import load_dotenv
    except ImportError:
        return
    # 启动约定：cwd 为 BACKEND_DIR；兼容从其它 cwd 导入
    loaded = load_dotenv(dotenv_path=".env", override=False)
    if loaded:
        return
    from pathlib import Path

    backend_root = Path(__file__).resolve().parents[4]
    load_dotenv(dotenv_path=backend_root / ".env", override=False)


_load_backend_dotenv_into_environ()


def _is_aerich_migration_process() -> bool:
    """
    aerich CLI 连接数据库时使用较小连接池，降低「too many clients」概率。
    优先读 AERICH_MIGRATE=1（面板/CI 可显式设置）；否则根据进程参数推断（避免面板忘记导出变量）。
    """
    if os.environ.get("AERICH_MIGRATE") == "1":
        return True
    try:
        argv = " ".join(sys.argv).lower()
    except Exception:
        return False
    if not argv.strip():
        return False
    # 正常运行 API 时不要误判
    if "uvicorn" in argv or "gunicorn" in argv:
        return False
    return "aerich" in argv


_is_aerich = _is_aerich_migration_process()


def _int_env(name: str, default: int) -> int:
    """读取整型 ENV；值非法时回落默认，不阻塞启动。"""
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except (TypeError, ValueError):
        logger.warning(f"环境变量 {name}={raw!r} 非法整数，回退默认 {default}")
        return default


# 应用运行态连接池（运行期 & aerich 迁移期分别读 ENV，缺省值与旧行为一致）
# - RIVEREDGE_DB_POOL_MIN / RIVEREDGE_DB_POOL_MAX：普通进程
# - RIVEREDGE_DB_POOL_MIN_AERICH / RIVEREDGE_DB_POOL_MAX_AERICH：aerich migrate
# 命令/语句超时：运行态默认 30s，与普通接口墙钟一致；避免单 worker 上等满 300s
# - RIVEREDGE_DB_COMMAND_TIMEOUT（秒）/ RIVEREDGE_DB_STATEMENT_TIMEOUT_MS
# - aerich：RIVEREDGE_DB_COMMAND_TIMEOUT_AERICH；语句超时默认不设（0=省略）
if _is_aerich:
    _pool_min = _int_env("RIVEREDGE_DB_POOL_MIN_AERICH", 1)
    _pool_max = _int_env("RIVEREDGE_DB_POOL_MAX_AERICH", 2)
    _command_timeout = _int_env("RIVEREDGE_DB_COMMAND_TIMEOUT_AERICH", 300)
    _statement_timeout_ms = _int_env("RIVEREDGE_DB_STATEMENT_TIMEOUT_MS_AERICH", 0)
else:
    _pool_min = _int_env("RIVEREDGE_DB_POOL_MIN", 2)
    _pool_max = _int_env("RIVEREDGE_DB_POOL_MAX", 10)
    _command_timeout = _int_env("RIVEREDGE_DB_COMMAND_TIMEOUT", 30)
    _statement_timeout_ms = _int_env("RIVEREDGE_DB_STATEMENT_TIMEOUT_MS", 30000)


# Tortoise ORM 配置
# 注意：Tortoise ORM 使用 asyncpg 作为 PostgreSQL 驱动
# 根据官方文档：https://tortoise.github.io/
# 使用 127.0.0.1 而不是 localhost，避免 DNS 解析问题
db_host = "127.0.0.1" if settings.DB_HOST == "localhost" else settings.DB_HOST

# 运行时 Tortoise 配置：按应用中心启用状态加载 ORM（见 dynamic_config_service）。
# 静态 TORTOISE_ORM 仅供 aerich 迁移真源，运行时不与其求并集。
async def get_dynamic_tortoise_config(
    *,
    enabled_codes: frozenset[str] | None = None,
) -> dict:
    """生成运行时 Tortoise ORM 配置。

    enabled_codes 为 None：仅平台基线（启动引导阶段）。
    传入 frozenset：基线 + 对应启用应用的 ORM 声明。
    """
    logger.info("🔧 生成动态 Tortoise ORM 配置...")

    from .dynamic_config_service import DynamicDatabaseConfigService

    dynamic_config = await DynamicDatabaseConfigService.generate_tortoise_config(
        enabled_codes
    )

    runtime_models: list = []
    seen: set = set()
    skipped_missing = 0
    for path in dynamic_config["apps"]["models"]["models"]:
        if path in seen:
            continue
        if not DynamicDatabaseConfigService._module_exists(path):
            skipped_missing += 1
            continue
        seen.add(path)
        runtime_models.append(path)
    dynamic_config["apps"]["models"]["models"] = runtime_models
    logger.info(
        f"📋 运行时 ORM 模型 {len(runtime_models)} 个"
        f"（缺模块跳过 {skipped_missing}）"
    )

    # 合并连接配置
    config = {
        "connections": {
            "default": {
                "engine": "tortoise.backends.asyncpg",
                "credentials": {
                    "host": db_host,
                    "port": settings.DB_PORT,
                    "user": settings.DB_USER,
                    "password": settings.DB_PASSWORD,
                    "database": settings.DB_NAME,
                    # 连接池配置（与静态 TORTOISE_ORM 保持一致，均走 _pool_min/_pool_max）
                    "min_size": _pool_min,
                    "max_size": _pool_max,
                    "max_queries": 50000,  # 每个连接最大查询次数
                    "max_inactive_connection_lifetime": 60.0,  # 非活跃连接最大生存时间（秒，防止空闲连接由于远程防火墙断开而失效）
                    "command_timeout": _command_timeout,
                    "server_settings": {
                        "application_name": "riveredge_asyncpg",
                        "timezone": dynamic_config.get("timezone", "UTC"),
                        # ⚠️ 关键修复：增加更多 server_settings 以保持连接稳定性
                        "tcp_user_timeout": "30000",  # TCP用户超时（毫秒）
                        # 防止客户端断开后连接池遗留 idle in transaction 锁死业务行
                        "idle_in_transaction_session_timeout": "60000",
                        **(
                            {"statement_timeout": str(_statement_timeout_ms)}
                            if _statement_timeout_ms > 0
                            else {}
                        ),
                    }
                }
            },
        },
        # 注意：Tortoise ORM 期望 routers 是一个列表，不能是 None
        "routers": [],
        "apps": dynamic_config["apps"],
        "use_tz": dynamic_config["use_tz"],
        "timezone": dynamic_config["timezone"],
    }

    logger.info("✅ 动态 Tortoise ORM 配置生成完成")
    return config

# 兼容性：保留静态配置用于初始化前的访问
# 实际运行时会使用 get_dynamic_tortoise_config() 生成的动态配置
TORTOISE_ORM = {
    "connections": {
        "default": {
            "engine": "tortoise.backends.asyncpg",
            "credentials": {
                "host": db_host,
                "port": settings.DB_PORT,
                "user": settings.DB_USER,
                "password": settings.DB_PASSWORD,
                "database": settings.DB_NAME,
                # 连接池配置（解决连接中断问题）
                # 这些参数会传递给 asyncpg.create_pool()
                "min_size": _pool_min,  # aerich 迁移时仅 1 个连接，避免 too many clients
                "max_size": _pool_max,
                "max_queries": 50000,  # 每个连接最大查询次数
                "max_inactive_connection_lifetime": 60.0,  # 非活跃连接最大生存时间（秒，必须是浮点数）
                "command_timeout": 300,  # 命令超时（秒），aerich 迁移需更长时间
                "server_settings": {
                    "application_name": "riveredge_asyncpg",
                    "tcp_user_timeout": "30000",  # TCP用户超时（毫秒）
                    "timezone": settings.TIMEZONE,  # 使用与Tortoise ORM相同的时区
                    "idle_in_transaction_session_timeout": "60000",
                }
            }
        },
    },
    # 注意：Tortoise ORM 期望 routers 是一个列表，不能是 None
    "routers": [],
    "apps": {
        "models": {
            "models": [
                # 平台级模型（infra）
                "infra.models.tenant",
                "infra.models.tenant_config",
                "infra.models.tenant_activity_log",
                "infra.models.user",
                "infra.models.biometric",  # 生物识别信息模型
                "infra.models.face_template",  # 工位人脸特征模板
                "infra.models.infra_superadmin",  # 平台超级管理员模型
                "infra.models.package",
                "infra.models.sensitive_word_control",
                "infra.models.saved_search",  # 保存搜索条件模型
                "infra.models.industry_template",  # 行业模板模型
                "infra.models.platform_settings",  # 平台设置模型
                "infra.models.install_registration",  # 可选实例安装登记
                "infra.models.official_api_library",  # 官方接口库包
                # 系统级模型（core）
                "core.models.role",
                "core.models.permission",
                "core.models.permission_alias",
                "core.models.field_name_alias",
                "core.models.data_permission_policy",
                "core.models.user_data_scope_binding",
                "core.models.field_permission_policy",
                "core.models.access_policy",
                "core.models.policy_binding",
                "core.models.permission_version",
                "core.models.role_permission",
                "core.models.user_role",
                "core.models.department",
                "core.models.department_dataset_binding",
                "core.models.position",
                "core.models.user_department_assignment",
                "core.models.data_dictionary",
                "core.models.dictionary_item",
                "core.models.system_parameter",
                "core.models.code_rule",
                "core.models.code_sequence",
                "core.models.batch_rule",
                "core.models.batch_rule_sequence",
                "core.models.serial_rule",
                "core.models.serial_rule_sequence",
                "core.models.material_code_rule",  # 物料编码规则模型
                "core.models.material_variant_attribute",  # 物料属性定义模型
                "core.models.custom_field",
                "core.models.custom_field_value",
                "core.models.site_setting",
                "core.models.invitation_code",
                "core.models.language",
                "core.models.application",
                "core.models.client_product",
                "core.models.client_release",
                "core.models.menu",
                "core.models.tenant_backend_home",
                "core.models.integration_config",
                "core.models.open_api_account",  # 开放 API 账套/应用/授权
                "core.models.file",
                "core.models.file_preview_markup",
                "core.models.resource_category",
                "core.models.api",
                "core.models.dataset",
                "core.models.page_metric_config",
                "core.models.message_config",
                "core.models.message_template",
                "core.models.message_log",
                "core.models.im_conversation",
                "core.models.im_message",
                "core.models.reminder_event",
                "core.models.mobile_push_device",
                "core.models.scheduled_task",
                "core.models.approval_process",
                "core.models.audit_document_binding",
                "core.models.approval_instance",
                "core.models.approval_task",
                "core.models.approval_wecom_card",
                "core.models.data_backup",
                "core.models.approval_history",
                "core.models.script",
                "core.models.print_template",
                "core.models.print_device",
                "core.models.print_job",
                "core.models.user_preference",
                "core.models.operation_log",
                "core.models.login_log",
                "core.models.ai_audit_log",
                "core.models.kuaiai_assistant_conversation",
                "core.models.user_activity",
                "core.models.cache_entry",
                "core.models.sync_run_log",  # 同步/推送运行历史
                # Aerich 模型
                "aerich.models",
                # 主数据管理模型
                "apps.master_data.models.factory",  # 工厂数据模型（车间、产线、工位）
                "apps.master_data.models.warehouse",  # 仓库数据模型（仓库、库区、库位）
                "apps.master_data.models.material",  # 物料数据模型（物料分组、物料、BOM）
                "apps.master_data.models.material_form_field_layout",  # 物料表单字段位置
                "apps.master_data.models.material_product_process",  # 物料产品工艺（单表）
                "apps.master_data.models.material_code_alias",  # 物料编码别名模型（主编码和部门编码映射）
                "apps.master_data.models.material_code_mapping",  # 物料编码映射模型（外部编码映射到内部编码）
                "apps.master_data.models.material_batch",  # 物料批号模型
                "apps.master_data.models.material_serial",  # 物料序列号模型
                "apps.master_data.models.unit",  # 物料单位与全局换算
                "apps.master_data.models.process",  # 工艺数据模型（不良品、工序、工艺路线、SOP）
                "apps.master_data.models.customer",  # 供应链数据模型（客户）
                "apps.master_data.models.master_data_sync_binding",  # 客户/物料/单位/分组同步绑定
                "apps.master_data.models.supplier",  # 供应链数据模型（供应商）
                "apps.master_data.models.partner_price_book",  # 客户供应商价格本
                "apps.master_data.models.performance",  # 绩效数据模型（假期、技能）
                "apps.master_data.models.shift_scheduling",  # 班次/排班
                "apps.master_data.models.work_calendar",  # 工作日历（工作时段 + 加班）
                "apps.master_data.models.employee_performance",  # 员工绩效模型（配置、计件单价、工时单价、KPI、汇总）
                "apps.master_data.models.product",  # 产品模型
                "apps.master_data.models.bom_change",  # BOM变更记录
                "apps.master_data.models.process_route_change",  # 工艺路线变更记录
                "apps.master_data.models.drawing",  # 工程图纸 / 仓库 / 密级授权
                "apps.master_data.models.drawing_change",  # 图纸工程变更
                "apps.master_data.models.drawing_distribution",  # 图档发放
                "apps.master_data.models.drawing_watermark",  # 图纸打印水印策略
                "apps.master_data.models.drawing_loan",  # 图档借阅
                # 快格轻制造模型
                "apps.kuaizhizao.models.work_order",  # 工单模型
                "apps.kuaizhizao.models.work_order_group",  # 工单组模型
                "apps.kuaizhizao.models.work_order_operation",  # 工单工序模型
                "apps.kuaizhizao.models.reporting_record",  # 报工记录模型
                "apps.kuaizhizao.models.rework_order",  # 返工单模型
                "apps.kuaizhizao.models.rework_order_operation",  # 返工单关联工序
                "apps.kuaizhizao.models.outsource_order",  # 委外单模型
                "apps.kuaizhizao.models.scrap_record",  # 报废记录模型
                "apps.kuaizhizao.models.defect_record",  # 不良品记录模型
                "apps.kuaizhizao.models.material_binding",  # 物料绑定模型
                "apps.kuaizhizao.models.production_picking",  # 生产领料模型
                "apps.kuaizhizao.models.production_picking_item",  # 生产领料明细模型
                "apps.kuaizhizao.models.production_return",  # 生产退料模型
                "apps.kuaizhizao.models.production_return_item",  # 生产退料明细模型
                "apps.kuaizhizao.models.finished_goods_receipt",  # 成品入库模型
                "apps.kuaizhizao.models.finished_goods_receipt_item",  # 成品入库明细模型
                "apps.kuaizhizao.models.semi_finished_goods_receipt",  # 半成品入库模型
                "apps.kuaizhizao.models.semi_finished_goods_receipt_item",  # 半成品入库明细模型
                "apps.kuaizhizao.models.packing_binding",  # 装箱绑定模型
                "apps.kuaizhizao.models.install_execution_job",  # 安装执行单
                "apps.kuaizhizao.models.install_execution_stage",  # 安装执行阶段
                "apps.kuaizhizao.models.install_execution_cost",  # 安装执行费用
                "apps.kuaizhizao.models.after_sales_service",  # 售后服务模块
                "apps.kuaizhizao.models.sales_delivery",  # 销售发货模型
                "apps.kuaizhizao.models.sales_delivery_item",  # 销售发货明细模型
                "apps.kuaizhizao.models.sales_return",  # 销售退货模型
                "apps.kuaizhizao.models.sales_return_item",  # 销售退货明细模型
                "apps.kuaizhizao.models.purchase_receipt",  # 采购收货模型
                "apps.kuaizhizao.models.purchase_receipt_item",  # 采购收货明细模型
                "apps.kuaizhizao.models.purchase_return",  # 采购退货模型
                "apps.kuaizhizao.models.purchase_return_item",  # 采购退货明细模型
                "apps.kuaizhizao.models.purchase_order",  # 采购订单模型
                "apps.kuaizhizao.models.purchase_arrival_delay_report",  # 采购到货延期填报
                "apps.kuaizhizao.models.purchase_requisition",  # 采购申请模型
                "apps.kuaizhizao.models.incoming_inspection",  # 来料检验模型
                "apps.kuaizhizao.models.process_inspection",  # 过程检验模型
                "apps.kuaizhizao.models.finished_goods_inspection",  # 成品检验模型
                # kuaicaiwu / kuaiplm / kuaioa / kuaipd 等专业包：真源在 pro 仓，经 compose 后由
                # apps/*/orm_models.py + _merge_plugin_orm_into_static_config() 注入。
                # 勿在此硬编码，否则未组装时 aerich 会 ModuleNotFoundError。
                "apps.kuaizhizao.models.sales_forecast",  # 销售预测模型
                "apps.kuaizhizao.models.sales_forecast_item",  # 销售预测明细模型
                "apps.kuaizhizao.models.sales_order",  # 销售订单模型
                "apps.kuaizhizao.models.document_staff_comment",  # 单据员工评论
                "apps.kuaizhizao.models.document_print_count",  # 单据打印次数
                "apps.kuaizhizao.models.sales_order_item",  # 销售订单明细模型
                "apps.kuaizhizao.models.sales_order_sync_binding",  # 销售订单同步绑定
                "apps.kuaizhizao.models.purchase_order_sync_binding",  # 采购订单同步绑定
                "apps.kuaizhizao.models.work_order_sync_binding",  # 生产工单同步绑定
                # 统一需求管理模型（第一阶段重构）
                "apps.kuaizhizao.models.demand",  # 统一需求模型
                "apps.kuaizhizao.models.demand_item",  # 统一需求明细模型
                "apps.kuaizhizao.models.demand_computation",  # 需求计算模型
                "apps.kuaizhizao.models.demand_computation_item",  # 需求计算明细模型
                "apps.kuaizhizao.models.demand_snapshot",  # 需求快照
                "apps.kuaizhizao.models.demand_recalc_history",  # 需求重算历史
                "apps.kuaizhizao.models.demand_computation_snapshot",  # 需求计算快照
                "apps.kuaizhizao.models.demand_computation_recalc_history",  # 需求计算重算历史
                # BOM管理已移至master_data APP，不再需要bill_of_materials模型
                # "apps.kuaizhizao.models.bill_of_materials",  # BOM模型
                # "apps.kuaizhizao.models.bill_of_materials_item",  # BOM明细模型
                "apps.kuaizhizao.models.production_plan",  # 生产计划模型
                "apps.kuaizhizao.models.production_plan_item",  # 生产计划明细模型
                "apps.kuaizhizao.models.mrp_result",  # MRP结果模型
                "apps.kuaizhizao.models.lrp_result",  # LRP结果模型
                "apps.kuaizhizao.models.outsource_work_order",  # 委外工单模型（OutsourceWorkOrder、OutsourceMaterialIssue、OutsourceMaterialReceipt）
                "apps.kuaizhizao.models.outsource_settlement",  # 委外结算单（OutsourceSettlement、OutsourceSettlementItem）
                "apps.kuaizhizao.models.document_relation",  # 单据关联模型
                "apps.kuaizhizao.models.assembly_order",  # 装配单模型
                "apps.kuaizhizao.models.assembly_material_binding",  # 装配物料绑定模型
                "apps.kuaizhizao.models.backflush_record",  # 物料倒冲记录模型
                "apps.kuaizhizao.models.batching_order",  # 备料单模型
                "apps.kuaizhizao.models.customer_material_registration",  # 客户来料登记模型
                "apps.kuaizhizao.models.delivery_delay_exception",  # 延期异常模型
                "apps.kuaizhizao.models.delivery_project",  # 交付项目（订单交机）
                "apps.kuaizhizao.models.delivery_notice",  # 送货通知模型
                "apps.kuaizhizao.models.disassembly_order",  # 拆解单模型
                "apps.kuaizhizao.models.document_node_timing",  # 单据节点耗时模型
                "apps.kuaizhizao.models.equipment",  # 设备基础模型
                "apps.kuaizhizao.models.equipment_fault",  # 设备故障模型
                "apps.kuaizhizao.models.equipment_point_inspection",  # 设备点检模型
                "apps.kuaizhizao.models.equipment_ops",  # 设备运营扩展模型
                "apps.kuaizhizao.models.equipment_status_monitor",  # 设备状态监控模型
                "apps.kuaizhizao.models.exception_process_record",  # 异常处理记录模型
                "apps.kuaizhizao.models.inspection_plan",  # 质检方案模型
                "apps.kuaizhizao.models.inventory_alert",  # 库存预警模型
                "apps.kuaizhizao.models.inventory_transfer",  # 库存调拨模型
                "apps.kuaizhizao.models.inventory_transfer_sync_binding",  # 调拨单出站绑定
                "apps.kuaizhizao.models.launch_countdown",  # 上线倒计时模型
                "apps.kuaizhizao.models.line_side_inventory",  # 线边仓库存模型
                "apps.kuaizhizao.models.maintenance_plan",  # 维护计划模型
                "apps.kuaizhizao.models.maintenance_reminder",  # 维护提醒模型
                "apps.kuaizhizao.models.material_borrow",  # 物料借出模型
                "apps.kuaizhizao.models.material_borrow_item",  # 物料借出明细模型
                "apps.kuaizhizao.models.material_call_request",  # 叫料请求模型
                "apps.kuaizhizao.models.material_call_request_item",  # 叫料单明细模型
                "apps.kuaizhizao.models.station_andon_call",  # 工位安灯
                "apps.kuaizhizao.models.station_sop_acknowledgment",  # 工位SOP确认
                "apps.kuaizhizao.models.station_operation_downtime",  # 工位停机
                "apps.kuaizhizao.models.operator_skill",  # 操作员上岗资质
                "apps.kuaizhizao.models.station_shift_handover",  # 工位交接班
                "apps.kuaizhizao.models.material_return",  # 物料退回（非生产）模型
                "apps.kuaizhizao.models.material_return_item",  # 物料退回明细模型
                "apps.kuaizhizao.models.material_shortage_exception",  # 缺料异常模型
                "apps.kuaizhizao.models.mold",  # 模具模型
                "apps.kuaizhizao.models.mold_ops",  # 模具运营扩展模型
                "apps.kuaizhizao.models.tool_ops",  # 工装运营扩展模型
                "apps.kuaizhizao.models.other_inbound",  # 其他入库模型
                "apps.kuaizhizao.models.other_inbound_item",  # 其他入库明细模型
                "apps.kuaizhizao.models.other_outbound",  # 其他出库模型
                "apps.kuaizhizao.models.other_outbound_item",  # 其他出库明细模型
                "apps.kuaizhizao.models.quality_exception",  # 质量异常模型
                "apps.kuaizhizao.models.quality_standard",  # 质量标准模型
                "apps.kuaizhizao.models.quality_inspection_result_line",  # 检验项结果行（检验单转明细）
                "apps.kuaizhizao.models.quotation",  # 报价单模型
                "apps.kuaizhizao.models.receipt_notice",  # 收货通知模型
                "apps.kuaizhizao.models.receipt_notice_item",  # 收货通知明细
                "apps.kuaizhizao.models.replenishment_suggestion",  # 补货建议模型
                "apps.kuaizhizao.models.customer_follow_up",  # 客户跟进记录模型
                "apps.kuaizhizao.models.customer_collaborator",  # 客户池协作人
                "apps.kuaizhizao.models.scheduling_config",  # 排程配置模型
                "apps.kuaizhizao.models.work_order_score",  # 工单综合打分快照
                "apps.kuaizhizao.models.shipment_notice",  # 发货通知模型
                "apps.kuaizhizao.models.shipment_notice_item",  # 发货通知明细
                "apps.kuaizhizao.models.delivery_notice_item",  # 送货单明细
                "apps.kuaizhizao.models.logistics",  # 承运商/货运单/轨迹
                "apps.kuaizhizao.models.spare_part",  # 备品备件模型
                "apps.kuaizhizao.models.state_transition",  # 状态流转规则模型
                "apps.kuaizhizao.models.stocktaking",  # 库存盘点模型
                "apps.kuaizhizao.models.tool",  # 工装器具模型
            ],
            "default_connection": "default",
        },
    },
    # 时区配置统一从 Settings 中读取（不硬编码）
    "use_tz": settings.USE_TZ,
    "timezone": settings.TIMEZONE,
}


def _merge_plugin_orm_into_static_config() -> None:
    """将已组装可选应用的 ORM 模块并入静态 TORTOISE_ORM（aerich / 冷启动共用）。"""
    from infra.infrastructure.database.plugin_orm import discover_plugin_orm_modules

    models = TORTOISE_ORM["apps"]["models"]["models"]
    existing = set(models)
    for module_path in discover_plugin_orm_modules():
        if module_path not in existing:
            models.append(module_path)
            existing.add(module_path)


_merge_plugin_orm_into_static_config()

# 全局数据库连接参数
DB_CONFIG = {
    "host": db_host,
    "port": settings.DB_PORT,
    "user": settings.DB_USER,
    "password": settings.DB_PASSWORD,
    "database": settings.DB_NAME,
    "ssl": False,
    "timeout": 15,
    "command_timeout": 30,
    "server_settings": {
        'application_name': 'riveredge_asyncpg',
        'timezone': settings.TIMEZONE
    }
}


async def _finalize_tortoise_config(config: dict) -> dict:
    if "routers" not in config or config["routers"] is None:
        config["routers"] = []
    if "use_tz" not in config:
        config["use_tz"] = settings.USE_TZ if hasattr(settings, "USE_TZ") else False
    if "timezone" not in config:
        config["timezone"] = settings.TIMEZONE if hasattr(settings, "TIMEZONE") else "UTC"
    return config


async def _reset_tortoise_for_reinit() -> None:
    """关闭连接并清空 Tortoise 应用注册，使模型可再次 ``init``。

    Tortoise 真源属性是 ``apps`` / ``_reset_apps``（会把各模型
    ``default_connection`` 置为 None）。历史上误写不存在的 ``_apps``，
    导致重建时旧模型连接状态与注册表不一致。
    """
    await Tortoise.close_connections()
    Tortoise._inited = False
    await Tortoise._reset_apps()


def _tortoise_has_unbound_models() -> bool:
    """任一已登记模型丢失 default_connection，或已 init 却无应用表，视为 ORM 损坏。"""
    if Tortoise._inited and not Tortoise.apps:
        return True
    for app_models in Tortoise.apps.values():
        for model in app_models.values():
            meta = getattr(model, "_meta", None)
            if meta is not None and getattr(meta, "default_connection", None) is None:
                return True
    return False


# 上次成功 init 的运行时模型模块列表（用于启用应用后增量重建）
_last_runtime_model_modules: tuple[str, ...] | None = None
_tortoise_reload_lock: asyncio.Lock | None = None


def _get_tortoise_reload_lock() -> asyncio.Lock:
    global _tortoise_reload_lock
    if _tortoise_reload_lock is None:
        _tortoise_reload_lock = asyncio.Lock()
    return _tortoise_reload_lock


async def reload_tortoise_for_enabled_apps() -> bool:
    """按应用中心当前启用集重建 Tortoise ORM。

    启动时只加载已启用应用的模型；应用中心事后启用（如 ind-relay）会挂上路由，
    但模型仍未注册会导致 ``default_connection ... cannot be None``。
    启用/动态注册应用后须调用本函数。启用集未变且模型均已绑连接则跳过。

    Returns:
        bool: 是否执行了重建
    """
    global _last_runtime_model_modules

    from core.services.application.enabled_apps import (
        clear_enabled_apps_cache,
        resolve_enabled_app_codes,
    )
    from infra.config.infra_config import setup_tortoise_timezone_env

    async with _get_tortoise_reload_lock():
        clear_enabled_apps_cache()
        enabled_codes = await resolve_enabled_app_codes()
        runtime_config = await get_dynamic_tortoise_config(enabled_codes=enabled_codes)
        runtime_config = await _finalize_tortoise_config(runtime_config)
        runtime_models = tuple(runtime_config["apps"]["models"]["models"])

        modules_unchanged = (
            Tortoise._inited and _last_runtime_model_modules == runtime_models
        )
        if modules_unchanged and not _tortoise_has_unbound_models():
            logger.debug("Tortoise ORM 已与启用集一致，跳过重建")
            return False
        if modules_unchanged and _tortoise_has_unbound_models():
            logger.warning(
                "Tortoise 启用集未变但存在 default_connection 为 None 的模型，强制重建"
            )

        setup_tortoise_timezone_env()
        logger.info(
            "🔧 按启用集重建 Tortoise ORM（{} → {} 个模型模块）",
            len(_last_runtime_model_modules or ()),
            len(runtime_models),
        )
        try:
            if Tortoise._inited or Tortoise.apps:
                await _reset_tortoise_for_reinit()
            await Tortoise.init(config=runtime_config)
        except Exception:
            logger.exception("Tortoise ORM 按启用集重建失败，尝试再次 init 恢复")
            try:
                if Tortoise._inited or Tortoise.apps:
                    await _reset_tortoise_for_reinit()
                await Tortoise.init(config=runtime_config)
            except Exception:
                logger.exception(
                    "Tortoise ORM 恢复 init 仍失败；进程内模型可能 default_connection "
                    "为 None，须重启后端"
                )
                raise
        _last_runtime_model_modules = runtime_models
        logger.info("Tortoise ORM 已按启用集重建完成")
        return True


async def _verify_tortoise_connection() -> None:
    from tortoise import connections

    try:
        connections.get("default")
        logger.debug("Tortoise ORM 连接验证成功")

        if hasattr(Tortoise, "_router") and Tortoise._router is not None:
            if hasattr(Tortoise._router, "_routers"):
                routers = Tortoise._router._routers
                if routers is None:
                    logger.warning("⚠️ Tortoise ORM router._routers 是 None，尝试修复...")
                    Tortoise._router._routers = []
                    logger.info("✅ Tortoise ORM router._routers 已修复为空列表")
                else:
                    logger.debug(f"Tortoise ORM router._routers 正确设置: {type(routers)}")
            else:
                logger.warning("⚠️ Tortoise ORM router 没有 _routers 属性")
        else:
            logger.warning("⚠️ Tortoise ORM 没有 _router 属性或 _router 是 None")

    except Exception as conn_error:
        logger.warning(f"Tortoise ORM 连接验证失败: {conn_error}")


async def init_tortoise_dynamic() -> None:
    """
    使用动态配置初始化 Tortoise（API 与 Taskiq worker 共用）。

    两阶段：先以平台基线模型连库并查应用中心，再按启用集加载完整 ORM。
    """
    global _last_runtime_model_modules

    if Tortoise._inited:
        from core.services.application.enabled_apps import resolve_enabled_app_codes

        enabled_codes = await resolve_enabled_app_codes()
        runtime_config = await get_dynamic_tortoise_config(enabled_codes=enabled_codes)
        runtime_models = tuple(runtime_config["apps"]["models"]["models"])
        needs_reload = _tortoise_has_unbound_models() or _last_runtime_model_modules != runtime_models
        if needs_reload:
            logger.warning(
                "Tortoise 已初始化但 ORM 声明已变化或存在未绑定模型，按启用集重建"
            )
            await reload_tortoise_for_enabled_apps()
        return

    from infra.config.infra_config import setup_tortoise_timezone_env

    setup_tortoise_timezone_env()

    bootstrap_config = await get_dynamic_tortoise_config(enabled_codes=None)
    bootstrap_config = await _finalize_tortoise_config(bootstrap_config)
    logger.info("🔧 Tortoise 启动引导（平台基线模型）...")
    await Tortoise.init(config=bootstrap_config)

    from core.services.application.enabled_apps import resolve_enabled_app_codes

    enabled_codes = await resolve_enabled_app_codes()

    runtime_config = await get_dynamic_tortoise_config(enabled_codes=enabled_codes)
    runtime_config = await _finalize_tortoise_config(runtime_config)

    bootstrap_models = bootstrap_config["apps"]["models"]["models"]
    runtime_models = runtime_config["apps"]["models"]["models"]
    if runtime_models != bootstrap_models:
        logger.info(
            "🔧 按应用中心启用集重建 Tortoise ORM（{} → {} 个模型模块）",
            len(bootstrap_models),
            len(runtime_models),
        )
        await _reset_tortoise_for_reinit()
        await Tortoise.init(config=runtime_config)
    else:
        logger.info("🔧 启用集无额外应用 ORM，保持平台基线 Tortoise 配置")

    _last_runtime_model_modules = tuple(runtime_models)

    logger.debug(
        f"Tortoise ORM 配置: routers={runtime_config.get('routers')}, "
        f"use_tz={runtime_config.get('use_tz')}, timezone={runtime_config.get('timezone')}"
    )
    logger.info("Tortoise ORM 初始化完成")
    await _verify_tortoise_connection()


async def init_tortoise_for_worker_process() -> None:
    """
    Taskiq worker 独立进程：在消费任务前初始化 Tortoise。

    FastAPI 通过 lifespan 调用 init_tortoise_dynamic()；worker 不会走 lifespan，
    必须在 broker 的 WORKER_STARTUP 中调用本函数，否则依赖 ORM 的任务（如数据备份）
    会在首次查询前失败，业务状态会一直保持 pending。
    """
    logger.info("🔧 Taskiq worker: 初始化 Tortoise ORM ...")
    await init_tortoise_dynamic()
    logger.info("✅ Taskiq worker: Tortoise ORM 已就绪")


async def register_db(app) -> None:
    """注册数据库组件到 FastAPI 应用。

    以静态 TORTOISE_ORM 为真源并入动态发现的可选应用模型；初始化失败必须抛出。
    """
    logger.info("🔧 注册动态 Tortoise ORM 到 FastAPI 应用")

    try:
        await init_tortoise_dynamic()
        # 连接关闭改由 main.py 的 lifespan (yield 之后) 统一管理，
        # 避免与已弃用的 @app.on_event("shutdown") 并存。

    except Exception as e:
        logger.error(f"Tortoise ORM 注册失败: {e}")
        import traceback

        logger.error(f"详细错误信息: {traceback.format_exc()}")
        raise


class _PooledConnectionProxy:
    """
    Tortoise 池内 asyncpg 连接的代理。

    调用方仍写 ``await conn.close()``；此处把连接归还池，而不是关闭到服务器。
    禁止在请求路径再 ``asyncpg.connect`` 开无限新连接。
    """

    __slots__ = ("_pool", "_conn", "_released")

    def __init__(self, pool: Any, conn: Any) -> None:
        object.__setattr__(self, "_pool", pool)
        object.__setattr__(self, "_conn", conn)
        object.__setattr__(self, "_released", False)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._conn, name)

    def __setattr__(self, name: str, value: Any) -> None:
        if name in _PooledConnectionProxy.__slots__:
            object.__setattr__(self, name, value)
            return
        setattr(self._conn, name, value)

    async def close(self) -> None:
        if self._released:
            return
        object.__setattr__(self, "_released", True)
        await self._pool.release(self._conn)


def read_default_pool_occupancy() -> dict[str, int] | None:
    """默认库连接池当前占用。池还没建好时返回 None，不新开连接。"""
    if not Tortoise._inited:
        return None
    client = Tortoise.get_connection("default")
    pool_owner = getattr(client, "_parent", None) or client
    pool = getattr(pool_owner, "_pool", None)
    if pool is None:
        return None
    size = int(pool.get_size())
    idle = int(pool.get_idle_size())
    return {
        "in_use": max(size - idle, 0),
        "idle": idle,
        "max": int(pool.get_max_size()),
    }


async def get_db_connection():
    """
    获取用于原生 SQL 的数据库连接。

    - Tortoise 已初始化：从 ORM 同一 asyncpg 池 acquire；``close()`` 归还池。
    - Tortoise 尚未初始化（启动期动态配置发现）：单次 ``asyncpg.connect``，用毕须 close。
    - 在外层事务里调用：事务包装对象自己没有连接池，从它所属的客户端另取一条；
      这条连接不在调用方的事务里，读写不会随事务回滚。

    Raises:
        OperationalError: 当连接失败时抛出
    """
    try:
        if Tortoise._inited:
            client = Tortoise.get_connection("default")
            pool_owner = getattr(client, "_parent", None) or client
            pool = getattr(pool_owner, "_pool", None)
            if pool is None:
                await pool_owner.create_connection(with_db=True)
                pool = pool_owner._pool
            raw = await pool.acquire()
            return _PooledConnectionProxy(pool, raw)

        import asyncpg

        return await asyncpg.connect(**DB_CONFIG)
    except Exception as e:
        logger.error(f"获取数据库连接失败: {e}")
        raise OperationalError(
            f"数据库连接失败: {e}。"
            f"请确认 PostgreSQL 已启动且 {db_host}:{settings.DB_PORT} 可访问。"
        ) from e


async def check_db_connection() -> bool:
    """
    检查数据库连接状态

    用于健康检查，验证数据库是否可连接

    Returns:
        bool: True 如果连接正常，False 如果连接失败
    """
    try:
        conn = await get_db_connection()
        try:
            await conn.fetchval("SELECT 1")
            return True
        finally:
            await conn.close()
    except Exception as e:
        logger.warning(f"数据库连接检查失败: {e}")
        return False


# 注意：使用 register_tortoise 后，连接池会自动管理，不需要手动检查或重新初始化
# Tortoise ORM 会自动处理连接池的生命周期，包括：
# - 应用启动时自动初始化连接池
# - 应用关闭时自动关闭连接池
# - 连接池中的连接会自动恢复和重用


# 注意：使用 register_tortoise 后，不需要手动重试机制
# Tortoise ORM 的连接池会自动处理连接恢复和错误重试
