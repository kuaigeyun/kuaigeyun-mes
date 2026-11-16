"""
工单工序数据模型模块

定义工单工序数据模型，用于管理工单的工序信息。

Author: Luigi Lu
Date: 2026-01-04
"""

from tortoise import fields
from core.models.base import BaseModel


class WorkOrderOperation(BaseModel):
    """
    工单工序模型

    用于管理工单的工序信息，支持工序顺序、计划时间等。

    Attributes:
        id: 主键ID（自增ID，内部使用）
        uuid: 业务ID（UUID，对外暴露，安全且唯一，继承自BaseModel）
        tenant_id: 组织ID（用于多组织数据隔离，继承自BaseModel）
        work_order_id: 工单ID（关联WorkOrder）
        work_order_code: 工单编码
        operation_id: 工序ID（关联master-data的Operation）
        operation_code: 工序编码
        operation_name: 工序名称
        sequence: 工序顺序（从1开始）
        workshop_id: 车间ID
        workshop_name: 车间名称
        work_center_id: 工作中心ID
        work_center_name: 工作中心名称
        planned_start_date: 计划开始时间
        planned_end_date: 计划结束时间
        actual_start_date: 实际开始时间
        actual_end_date: 实际结束时间
        standard_time: 标准工时（小时/件）
        setup_time: 准备时间（小时）
        completed_quantity: 已完成数量
        qualified_quantity: 合格数量
        unqualified_quantity: 不合格数量
        status: 工序状态（pending/in_progress/processing/paused/completed/cancelled）
        machine_session_state: 上下机状态（none/on_machine/off_machine）
        assigned_worker_id: 分配的员工ID
        assigned_worker_name: 分配的员工姓名
        assigned_equipment_id: 分配的设备ID
        assigned_equipment_name: 分配的设备姓名
        assigned_at: 分配时间
        assigned_by: 分配人ID
        assigned_by_name: 分配人姓名
        remarks: 备注
        created_at: 创建时间（继承自BaseModel）
        updated_at: 更新时间（继承自BaseModel）
        deleted_at: 删除时间（软删除）
    """

    class Meta:
        """
        模型元数据
        """
        table = "apps_kuaizhizao_work_order_operations"
        table_description = "快格轻制造 - 工单工序"
        app = "models"  # 指定 Tortoise ORM app 名称
        indexes = [
            ("tenant_id",),
            ("work_order_id",),
            ("operation_id",),
            ("sequence",),
            ("status",),
            ("planned_start_date",),
            ("created_at",),
        ]
        unique_together = [("tenant_id", "work_order_id", "sequence")]

    # 主键
    id = fields.IntField(pk=True, description="主键ID")

    # 工单关联
    work_order_id = fields.IntField(description="工单ID（关联WorkOrder）")
    work_order_code = fields.CharField(max_length=50, description="工单编码")

    # 工序信息
    operation_id = fields.IntField(description="工序ID（关联master-data的Operation）")
    operation_code = fields.CharField(max_length=50, description="工序编码")
    operation_name = fields.CharField(max_length=200, description="工序名称")
    sequence = fields.IntField(description="工序顺序（从1开始）")

    # 车间工作中心信息
    workshop_id = fields.IntField(null=True, description="车间ID")
    workshop_name = fields.CharField(max_length=200, null=True, description="车间名称")
    work_center_id = fields.IntField(null=True, description="工作中心ID")
    work_center_name = fields.CharField(max_length=200, null=True, description="工作中心名称")

    # 时间信息
    planned_start_date = fields.DatetimeField(null=True, description="计划开始时间")
    planned_end_date = fields.DatetimeField(null=True, description="计划结束时间")
    actual_start_date = fields.DatetimeField(null=True, description="实际开始时间")
    actual_end_date = fields.DatetimeField(null=True, description="实际结束时间")

    # 工时信息
    standard_time = fields.DecimalField(max_digits=10, decimal_places=2, null=True, description="标准工时（小时/件）")
    setup_time = fields.DecimalField(max_digits=10, decimal_places=2, null=True, description="准备时间（小时）")
    piece_rate = fields.DecimalField(max_digits=14, decimal_places=4, null=True, description="工价")
    work_requirement = fields.TextField(null=True, description="作业要求")

    # 完成信息
    completed_quantity = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="已完成数量")
    qualified_quantity = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="合格数量")
    unqualified_quantity = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="不合格数量")

    # 状态信息
    status = fields.CharField(
        max_length=20,
        default="pending",
        description="工序状态（pending/in_progress/processing/paused/completed/cancelled）",
    )
    machine_session_state = fields.CharField(
        max_length=20,
        default="none",
        description="上下机状态（none/on_machine/off_machine）",
    )
    
    # 派工信息
    assigned_worker_id = fields.IntField(null=True, description="分配的员工ID（主责/兼容，取 assigned_worker_ids 首项）")
    assigned_worker_name = fields.CharField(max_length=500, null=True, description="分配的员工姓名（多人以顿号分隔）")
    assigned_worker_ids = fields.JSONField(
        default=list,
        description="分配的员工ID列表（派工多人时使用）",
    )
    assigned_team_id = fields.IntField(null=True, description="分配的工作小组ID")
    assigned_team_name = fields.CharField(max_length=100, null=True, description="分配的工作小组名称")
    assigned_station_id = fields.IntField(null=True, description="分配的工位ID")
    assigned_station_name = fields.CharField(max_length=200, null=True, description="分配的工位名称")
    assigned_production_line_id = fields.IntField(null=True, description="分配的产线ID（产线排程模式）")
    assigned_production_line_code = fields.CharField(max_length=50, null=True, description="分配的产线编码快照")
    assigned_production_line_name = fields.CharField(max_length=200, null=True, description="分配的产线名称快照")
    assigned_equipment_id = fields.IntField(null=True, description="分配的设备ID（主责/兼容，取 assigned_equipment_ids 首项）")
    assigned_equipment_name = fields.CharField(max_length=500, null=True, description="分配的设备名称（多台以顿号分隔）")
    assigned_equipment_ids = fields.JSONField(
        default=list,
        description="分配的设备ID列表（派工多设备时使用）",
    )
    assigned_mold_id = fields.IntField(null=True, description="分配的模具ID")
    assigned_mold_name = fields.CharField(max_length=200, null=True, description="分配的模具名称")
    assigned_tool_id = fields.IntField(null=True, description="分配的工装ID")
    assigned_tool_name = fields.CharField(max_length=200, null=True, description="分配的工装名称")
    assigned_at = fields.DatetimeField(null=True, description="分配时间")
    assigned_by = fields.IntField(null=True, description="分配人ID")
    assigned_by_name = fields.CharField(max_length=100, null=True, description="分配人姓名")

    # 报工类型和跳转规则（从工艺路线中继承）
    reporting_type = fields.CharField(
        max_length=20,
        default="quantity",
        description="报工类型（quantity:按数量报工, status:按状态报工）"
    )
    allow_jump = fields.BooleanField(
        default=False,
        description="工单头 allow_operation_jump 的行镜像（不作独立关闸真源）",
    )
    is_node_operation = fields.BooleanField(
        default=False,
        description="已废弃关闸语义；保留字段兼容，运行时不参与跳转判定",
    )
    over_report_mode = fields.CharField(
        max_length=20,
        default="none",
        description="超报模式（none/fixed/percent）",
    )
    over_report_value = fields.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=0,
        description="超报值：fixed 为额外数量，percent 为计划数量的百分数",
    )

    # 委外（计划委外落章 / 临时委外）
    outsource_kind = fields.CharField(
        max_length=20,
        default="none",
        description="委外类型：none / planned / ad_hoc",
    )
    outsource_lead_time_days = fields.IntField(null=True, description="委外提前期（天）")
    default_outsource_supplier_id = fields.IntField(null=True, description="默认委外供应商ID")
    default_outsource_supplier_name = fields.CharField(
        max_length=200, null=True, description="默认委外供应商名称"
    )

    # 过程检验（开单时由路线步骤覆盖或工序主数据落章；空则运行时回落工序主数据）
    inspection_mode = fields.CharField(
        max_length=20,
        null=True,
        description="过程检验模式落章（none/simple/plan；空=未落章）",
    )
    inspection_plan_id = fields.IntField(
        null=True,
        description="过程检验方案ID落章（首方案；兼容单方案）",
    )
    inspection_plan_ids = fields.JSONField(
        null=True,
        description="过程检验方案ID有序列表（多方案按序建单）",
    )

    # 备注
    remarks = fields.TextField(null=True, description="备注")

    # 软删除字段
    deleted_at = fields.DatetimeField(null=True, description="删除时间（软删除）")

    def __str__(self):
        """字符串表示"""
        return f"{self.work_order_code}-OP{self.sequence:02d} - {self.operation_name}"


async def work_order_ids_assigned_to_worker(*, tenant_id: int, worker_id: int) -> set[int]:
    """工单列表「分配员工」与「我的工单」共用：主责或多人派工含该员工的工单 ID。"""
    if not worker_id:
        return set()
    from tortoise.expressions import Q

    rows = await WorkOrderOperation.filter(
        tenant_id=tenant_id,
        deleted_at__isnull=True,
    ).filter(
        Q(assigned_worker_id=worker_id) | Q(assigned_worker_ids__contains=worker_id)
    ).values_list("work_order_id", flat=True)
    return {int(wid) for wid in rows if wid is not None}

