"""
工单数据模型模块

定义工单数据模型，支持MTS/MTO两种生产模式。
"""

from tortoise import fields
from core.models.base import BaseModel


class WorkOrder(BaseModel):
    """
    工单模型

    支持MTS（按库存生产）和MTO（按订单生产）两种模式。

    Attributes:
        id: 主键ID（自增ID，内部使用）
        uuid: 业务ID（UUID，对外暴露，安全且唯一，继承自BaseModel）
        tenant_id: 组织ID（用于多组织数据隔离，继承自BaseModel）
        code: 工单编码（组织内唯一）
        name: 工单名称
        product_id: 产品ID（关联物料）
        product_code: 产品编码
        product_name: 产品名称
        quantity: 计划生产数量
        production_mode: 生产模式（MTS/MTO）
        sales_order_id: 销售订单ID（MTO模式时关联）
        sales_order_code: 销售订单编码
        sales_order_name: 销售订单名称
        workshop_id: 车间ID
        workshop_name: 车间名称
        work_center_id: 工作中心ID
        work_center_name: 工作中心名称
        status: 工单状态（draft/released/in_progress/completed/cancelled/split）
        priority: 优先级（low/normal/high/urgent）
        planned_start_date: 计划开始时间
        planned_end_date: 计划结束时间
        actual_start_date: 实际开始时间
        actual_end_date: 实际结束时间
        completed_quantity: 已完成数量
        qualified_quantity: 合格数量
        unqualified_quantity: 不合格数量
        remarks: 备注
        created_by: 创建人ID
        created_by_name: 创建人姓名
        updated_by: 更新人ID
        updated_by_name: 更新人姓名
        created_at: 创建时间（继承自BaseModel）
        updated_at: 更新时间（继承自BaseModel）
        deleted_at: 删除时间（软删除）
    """

    class Meta:
        """
        模型元数据
        """
        table = "apps_kuaizhizao_work_orders"
        table_description = "快格轻制造 - 工单"
        indexes = [
            ("tenant_id",),
            ("code",),
            ("product_id",),
            ("workshop_id",),
            ("work_center_id",),
            ("status",),
            ("production_mode",),
            ("sales_order_id",),
            ("sales_order_item_id",),
            ("planned_start_date",),
            ("planned_end_date",),
            ("created_at",),
            ("process_route_id",),
            ("parent_work_order_id",),
            ("work_order_group_id",),
            ("bom_parent_work_order_id",),
            ("demand_item_id",),
        ]
        unique_together = [("tenant_id", "code")]

    # 主键（BaseModel 不包含 id 字段，需要自己定义）
    id = fields.IntField(pk=True, description="主键ID")

    # 基本信息
    code = fields.CharField(max_length=50, description="工单编码（组织内唯一）")
    name = fields.CharField(max_length=200, null=True, description="工单名称（可选）")

    # 产品信息
    product_id = fields.IntField(description="产品ID（关联物料）")
    product_code = fields.CharField(max_length=50, description="产品编码")
    product_name = fields.CharField(max_length=200, description="产品名称")

    # 生产信息
    quantity = fields.DecimalField(max_digits=14, decimal_places=4, description="计划生产数量")
    production_mode = fields.CharField(max_length=10, description="生产模式（MTS/MTO）", default="MTS")

    # 销售订单关联（MTO模式）
    sales_order_id = fields.IntField(null=True, description="销售订单ID（MTO模式时关联）")
    sales_order_item_id = fields.IntField(
        null=True,
        description="来源销售订单明细ID（直推工单按行占用与取单展示）",
    )
    sales_order_code = fields.CharField(max_length=50, null=True, description="销售订单编码")
    sales_order_name = fields.CharField(max_length=200, null=True, description="销售订单名称")

    warehouse_id = fields.IntField(null=True, description="仓库ID")
    warehouse_name = fields.CharField(max_length=200, null=True, description="仓库名称")
    manufacturing_department_id = fields.IntField(null=True, description="生产部门ID")
    manufacturing_department_name = fields.CharField(max_length=200, null=True, description="生产部门名称")
    customer_id = fields.IntField(null=True, description="客户ID")
    customer_name = fields.CharField(max_length=200, null=True, description="客户名称")
    customer_order_no = fields.CharField(max_length=100, null=True, description="客户订单号")
    required_date = fields.DatetimeField(null=True, description="需求日")

    # 车间工作中心信息
    workshop_id = fields.IntField(null=True, description="车间ID")
    workshop_name = fields.CharField(max_length=200, null=True, description="车间名称")
    work_center_id = fields.IntField(null=True, description="工作中心ID")
    work_center_name = fields.CharField(max_length=200, null=True, description="工作中心名称")

    # 状态和优先级
    status = fields.CharField(max_length=20, description="工单状态", default="DRAFT")
    priority = fields.CharField(max_length=10, description="优先级", default="normal")

    # 审核信息（UniAudit；默认关闭时创建写已通过，开启后走提交/审驳）
    reviewer_id = fields.IntField(null=True, description="审核人ID")
    reviewer_name = fields.CharField(max_length=100, null=True, description="审核人姓名")
    review_time = fields.DatetimeField(null=True, description="审核时间")
    review_status = fields.CharField(max_length=20, null=True, description="审核状态")
    review_remarks = fields.TextField(null=True, description="审核备注")
    
    # 指定结束标记
    manually_completed = fields.BooleanField(default=False, description="是否指定结束（true:手动指定结束, false:正常完成）")
    
    # 工序跳转控制（快照：创建时默认来自来源工艺路线，开工单时可再改）
    allow_operation_jump = fields.BooleanField(
        default=False,
        description="是否允许跳转工序（工单唯一控制源；true=可跳过前序，false=须按序）",
    )

    # 来源工艺路线（开工单选择，草稿下可修改）
    process_route = fields.ForeignKeyField(
        "models.ProcessRoute",
        related_name="+",
        null=True,
        description="来源工艺路线",
    )

    # 超报（工单头默认，工序行可覆盖）
    over_report_mode = fields.CharField(
        max_length=20,
        default="none",
        description="超报模式（none/fixed/percent）",
    )
    over_report_value = fields.DecimalField(
        max_digits=12,
        decimal_places=4,
        default=0,
        description="超报值",
    )
    
    # 冻结信息
    is_frozen = fields.BooleanField(default=False, description="是否冻结")
    freeze_reason = fields.TextField(null=True, description="冻结原因")
    frozen_at = fields.DatetimeField(null=True, description="冻结时间")
    frozen_by = fields.IntField(null=True, description="冻结人ID")
    frozen_by_name = fields.CharField(max_length=100, null=True, description="冻结人姓名")

    # 时间信息
    planned_start_date = fields.DatetimeField(null=True, description="计划开始时间")
    planned_end_date = fields.DatetimeField(null=True, description="计划结束时间")
    actual_start_date = fields.DatetimeField(null=True, description="实际开始时间")
    actual_end_date = fields.DatetimeField(null=True, description="实际结束时间")

    # 完成信息
    completed_quantity = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="已完成数量")
    qualified_quantity = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="合格数量")
    unqualified_quantity = fields.DecimalField(max_digits=14, decimal_places=4, default=0, description="不合格数量")

    # 批号/序列号追踪（模式由物料主数据快照；计划值开单/下达，确认值完工）
    tracking_mode = fields.CharField(
        max_length=20,
        default="none",
        description="追踪模式 none/batch/serial/both",
    )
    planned_batch_no = fields.CharField(max_length=100, null=True, description="计划批号")
    confirmed_batch_no = fields.CharField(max_length=100, null=True, description="确认批号")
    planned_serial_no = fields.CharField(max_length=100, null=True, description="计划序列号")
    confirmed_serial_no = fields.CharField(max_length=100, null=True, description="确认序列号")
    batch_rule_id = fields.IntField(null=True, description="批号规则ID")
    serial_rule_id = fields.IntField(null=True, description="序列号规则ID")

    # 拆分工单：指向被拆分的原工单
    parent_work_order_id = fields.IntField(null=True, description="原工单 ID（拆分工单）")

    # 工单组（BOM 层级，与拆分工单 parent 无关）
    work_order_group_id = fields.IntField(null=True, description="所属工单组 ID")
    bom_parent_work_order_id = fields.IntField(null=True, description="BOM 上级生产工单 ID")
    group_role = fields.CharField(max_length=30, null=True, description="组内角色 root/component/outsource_component")
    demand_item_id = fields.IntField(null=True, description="触发该工单的需求行 ID")
    supply_mode = fields.CharField(
        max_length=20,
        default="stocked",
        description="供应模式 stocked=入库领料 direct=直接供给上级",
    )

    # 齐套率（BOM+库存持久化；库存/工单变更时后台刷新）
    readiness_rate = fields.DecimalField(
        max_digits=5, decimal_places=2, null=True, description="齐套率 (%)"
    )
    readiness_rate_updated_at = fields.DatetimeField(null=True, description="齐套率最后计算时间")
    readiness_component_ids = fields.JSONField(
        null=True, description="齐套 BOM 组件物料 ID 列表（库存变动定向刷新）"
    )

    # MRP 下推时的 BOM 快照（齐套/领料/缺料与计算时一致；手工/销售直推为空则仍按默认或最新 BOM）
    bom_id = fields.IntField(null=True, description="下推时锁定的成品 BOM 头 ID")
    bom_version = fields.CharField(
        max_length=20, null=True, description="需求计算全局 BOM 版本参数（computation_params.bom_version）"
    )
    material_bom_versions = fields.JSONField(
        null=True, description="下推时复制的按物料 BOM 版本（computation_params.material_bom_versions）"
    )
    product_bom_version = fields.CharField(
        max_length=20, null=True, description="本工单成品实际采用的 BOM 版本号（展示与审计）"
    )

    # 配置件属性（Configure 产品时用于 BOM 匹配）
    variant_attributes = fields.JSONField(null=True, description="属性（配置件专用）")
    # 配置位选择（BOM 配置位，格式 {"parentMaterialId_configurableGroupId": componentId}）
    configurable_selections = fields.JSONField(null=True, description="配置位选择（用户在开工单时选择的配置位物料）")

    # 备注和附件
    remarks = fields.TextField(null=True, description="备注")
    attachments = fields.JSONField(null=True, description="附件列表")

    external_sync_at = fields.DatetimeField(null=True, description="最近从外部接口/数据集同步时间")

    # 创建更新信息

    # 软删除字段
    deleted_at = fields.DatetimeField(null=True, description="删除时间（软删除）")
