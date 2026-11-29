"""单据业务态 capabilities 类型（不含 RBAC）。"""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class ActionCapability(BaseModel):
    allowed: bool = Field(..., description="当前业务态是否允许该动作")
    reason: Optional[str] = Field(
        None,
        description="不允许时的稳定原因码（前端 i18n key 或后端默认文案）",
    )


class QuotationCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    confirm_customer: ActionCapability
    cancel_customer_confirm: ActionCapability
    convert_to_order: ActionCapability
    convert_to_contract: ActionCapability
    convert_to_sales_review: ActionCapability
    revoke_push: ActionCapability
    reopen: ActionCapability
    create_revision: ActionCapability
    print_formal: ActionCapability


class SalesOrderCapabilities(BaseModel):
    update: ActionCapability
    update_attachments: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    approve: ActionCapability
    close: ActionCapability
    reopen: ActionCapability
    print: ActionCapability
    withdraw_submit: ActionCapability
    revoke_approval: ActionCapability
    push_computation: ActionCapability
    withdraw_computation: ActionCapability
    push_work_order: ActionCapability
    push_shipment_notice: ActionCapability
    push_sales_delivery: ActionCapability
    push_invoice: ActionCapability
    push_prepayment: ActionCapability
    push_sales_return: ActionCapability
    push_delivery_project: ActionCapability
    push_purchase_requisition: ActionCapability
    push_purchase_order: ActionCapability
    create_change_order: ActionCapability
    backfill_sales_contract: ActionCapability


class SalesOrderChangeCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    apply: ActionCapability
    preview_impact: ActionCapability
    print: ActionCapability
    reopen: ActionCapability


class SalesContractCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    reject: ActionCapability
    revoke_approval: ActionCapability
    push_to_sales_order: ActionCapability
    push_to_work_order: ActionCapability
    print: ActionCapability
    close: ActionCapability
    create_change: ActionCapability


class SalesForecastCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    reject: ActionCapability
    revoke_approval: ActionCapability
    print: ActionCapability
    push_computation: ActionCapability


class ShipmentNoticeCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    notify: ActionCapability
    withdraw: ActionCapability
    print: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability


class SalesDeliveryPullCapabilities(BaseModel):
    push_delivery_notice: ActionCapability


class DeliveryNoticeCapabilities(BaseModel):
    push_freight_order: ActionCapability


class SalesReturnCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    confirm: ActionCapability
    withdraw: ActionCapability
    print: ActionCapability
    submit: ActionCapability
    submit_review: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability


class AfterSalesTicketCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    close: ActionCapability
    push_sales_return: ActionCapability
    push_repair_order: ActionCapability
    push_return_visit: ActionCapability


class InstallExecutionCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    close: ActionCapability
    assign_task: ActionCapability
    advance_stage: ActionCapability
    register_cost: ActionCapability
    push_dispatch: ActionCapability
    push_settlement: ActionCapability


class RepairOrderCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    close: ActionCapability
    push_dispatch: ActionCapability
    push_settlement: ActionCapability
    push_return_visit: ActionCapability


class DemandComputationCapabilities(BaseModel):
    execute: ActionCapability
    recompute: ActionCapability
    compare: ActionCapability
    export: ActionCapability


class DemandCapabilities(BaseModel):
    merge_computation: ActionCapability
    delete: ActionCapability
    update: Optional[ActionCapability] = None
    submit: Optional[ActionCapability] = None
    submit_review: Optional[ActionCapability] = None
    withdraw_submit: Optional[ActionCapability] = None
    approve: Optional[ActionCapability] = None
    revoke_approval: Optional[ActionCapability] = None


class PurchaseRequisitionCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    push_purchase_order: ActionCapability
    push_inquiry: ActionCapability
    print: ActionCapability


class PurchaseInquiryCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    push_purchase_order: ActionCapability


class PurchaseOrderCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    push_receipt_notice: ActionCapability
    push_receipt: ActionCapability
    push_invoice: ActionCapability
    push_prepayment: ActionCapability
    push_payment_application: ActionCapability
    push_purchase_return: ActionCapability
    push_incoming_inspection: ActionCapability
    create_change_order: ActionCapability
    print: ActionCapability


class PurchaseOrderChangeCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    apply: ActionCapability
    withdraw_apply: ActionCapability
    preview_impact: ActionCapability
    print: ActionCapability
    reopen: ActionCapability


class ReceiptNoticeCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    notify: ActionCapability
    withdraw: ActionCapability
    print: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability


class ProductionInboundNoticeCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    notify: ActionCapability
    withdraw: ActionCapability
    print: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability


class PurchaseReturnCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    confirm: ActionCapability
    withdraw: ActionCapability
    print: ActionCapability
    submit: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability


class WorkOrderCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    submit_review: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    release: ActionCapability
    revoke: ActionCapability
    withdraw_manual_complete: ActionCapability
    freeze: ActionCapability
    unfreeze: ActionCapability
    cancel: ActionCapability
    set_priority: ActionCapability
    print: ActionCapability
    push_production_picking: ActionCapability
    push_finished_goods_receipt: ActionCapability
    push_production_inbound_notice: ActionCapability
    push_production_return: ActionCapability
    push_purchase_requisition: ActionCapability


class OutsourceWorkOrderCapabilities(BaseModel):
    push_outsource_issue: ActionCapability
    push_outsource_receipt: ActionCapability
    push_outsource_material_return: ActionCapability
    push_outsource_product_return: ActionCapability
    cancel: ActionCapability
    close: ActionCapability
    print: ActionCapability


class ReworkOrderCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    submit_review: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    release: ActionCapability
    execute: ActionCapability
    assign: ActionCapability
    advance_next: ActionCapability
    request_complete: ActionCapability
    quality_release: ActionCapability
    finance_sign: ActionCapability
    pqc_check: ActionCapability
    oqc_notify: ActionCapability
    close: ActionCapability
    cancel: ActionCapability
    hold: ActionCapability
    resume: ActionCapability
    print: ActionCapability



class ReportingRecordCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    submit: ActionCapability
    submit_review: ActionCapability
    withdraw_submit: ActionCapability
    approve: ActionCapability
    revoke_approval: ActionCapability
    print: ActionCapability



class ExceptionProcessRecordCapabilities(BaseModel):
    cancel: ActionCapability
    print: ActionCapability


class PackingBindingCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    print: ActionCapability
    seal: ActionCapability = ActionCapability(allowed=True)


class InboundHubCapabilities(BaseModel):
    confirm: ActionCapability
    withdraw: ActionCapability
    update: ActionCapability
    print: ActionCapability
    push_payment_application: Optional[ActionCapability] = None
    push_purchase_return: Optional[ActionCapability] = None
    submit: Optional[ActionCapability] = None
    submit_review: Optional[ActionCapability] = None
    withdraw_submit: Optional[ActionCapability] = None
    approve: Optional[ActionCapability] = None
    revoke_approval: Optional[ActionCapability] = None


class OutboundHubCapabilities(BaseModel):
    confirm: ActionCapability
    withdraw: ActionCapability
    print: ActionCapability
    delete: ActionCapability
    update: ActionCapability
    # 仅销售出库列表/详情附带；其它出库类型为 None
    push_delivery_notice: Optional[ActionCapability] = None
    submit: Optional[ActionCapability] = None
    submit_review: Optional[ActionCapability] = None
    withdraw_submit: Optional[ActionCapability] = None
    approve: Optional[ActionCapability] = None
    revoke_approval: Optional[ActionCapability] = None


class CustomerMaterialRegistrationCapabilities(BaseModel):
    confirm: ActionCapability
    withdraw: ActionCapability
    cancel: ActionCapability
    delete: ActionCapability
    print: ActionCapability


class InventoryAlertCapabilities(BaseModel):
    resolve: ActionCapability
    ignore: ActionCapability
    print: ActionCapability


class ReplenishmentSuggestionCapabilities(BaseModel):
    process: ActionCapability
    ignore: ActionCapability
    push_purchase_requisition: ActionCapability
    push_purchase_order: ActionCapability
    print: ActionCapability


class QualityInspectionCapabilities(BaseModel):
    conduct: ActionCapability
    approve: ActionCapability
    reject: ActionCapability
    revoke_approval: ActionCapability
    revoke_conduct: ActionCapability
    create_defect: ActionCapability
    push_purchase_return: ActionCapability
    push_rework: ActionCapability
    push_inbound: ActionCapability
    update: ActionCapability
    update_attachments: ActionCapability
    apply_plan: ActionCapability
    delete: ActionCapability
    print: ActionCapability


class OQCInspectionCapabilities(BaseModel):
    conduct: ActionCapability
    approve: ActionCapability
    reject: ActionCapability
    revoke_approval: ActionCapability
    revoke_conduct: ActionCapability
    update_attachments: ActionCapability
    apply_plan: ActionCapability
    delete: ActionCapability
    print: ActionCapability


class EightDReportCapabilities(BaseModel):
    update: ActionCapability
    delete: ActionCapability
    transition: ActionCapability
    close: ActionCapability
    print: ActionCapability


class NonconformingLedgerCapabilities(BaseModel):
    update_disposition: ActionCapability
    revoke_disposition: ActionCapability
    start_8d: ActionCapability
    print: ActionCapability


# 稳定原因码 → 默认中文（API 错误与日志）
CAPABILITY_REASON_MESSAGES: dict[str, str] = {
    "quotation.delete.not_allowed": "只能删除草稿或已驳回状态的报价单",
    "quotation.delete.submitted": "已提交或待审核的报价单不可删除，请先撤销提交或撤回审核",
    "quotation.delete.linked_sales_order": "已关联有效销售订单的报价单不能删除",
    "quotation.delete.linked_contract": "已关联销售合同的报价单不能删除",
    "quotation.update.not_draft": "只能更新草稿状态的报价单",
    "quotation.update.submitted": "已提交或待审核的报价单不可编辑，请先撤销提交或撤回审核",
    "quotation.withdraw_submit.not_pending": "仅已提交或待审核的报价单可撤回",
    "quotation.approve.not_pending": "仅待审核的报价单可审核通过",
    "quotation.revoke_approval.not_allowed": "当前状态不可撤回审核",
    "quotation.revoke_approval.not_approved": "仅已审核通过的报价单可撤回审核",
    "quotation.confirm.not_sent": "仅已发送状态的报价单可客户确认",
    "quotation.confirm.not_approved": "请先完成审核通过后再标记客户确认",
    "quotation.cancel_customer_confirm.not_allowed": "当前状态不可取消客户确认",
    "quotation.cancel_customer_confirm.linked_contract": "已关联有效销售合同，请先处理合同后再取消确认",
    "quotation.cancel_customer_confirm.linked_sales_review": "已关联订单评审，请先处理评审后再取消确认",
    "quotation.convert_order.not_allowed": "当前状态不可转销售订单",
    "quotation.convert_order.linked_contract": "该报价已关联销售合同，请从销售合同下推订单",
    "quotation.convert_order.linked_sales_review": "该报价已关联订单评审，请从订单评审下推销售订单",
    "quotation.convert_order.not_latest": "仅能对当前系列的最新版本报价单转销售订单",
    "quotation.convert_order.already_converted": "该报价单已转为销售订单",
    "quotation.convert_contract.removed": "报价单已不再下推销售合同，请直接下推销售订单",
    "quotation.convert_contract.linked_contract": "该报价单已关联销售合同",
    "quotation.convert_contract.linked_sales_order": "该报价单已关联销售订单",
    "quotation.convert_contract.linked_sales_review": "该报价已关联订单评审，请先完成评审链路或解除关联",
    "quotation.convert_contract.superseded": "此为历史版本报价单，请使用系列最新版",
    "quotation.convert_sales_review.not_allowed": "当前状态不可转订单评审",
    "quotation.convert_sales_review.linked_contract": "该报价已关联销售合同",
    "quotation.convert_sales_review.linked_sales_order": "该报价已关联销售订单",
    "quotation.convert_sales_review.linked_sales_review": "该报价单已关联订单评审",
    "quotation.convert_sales_review.not_latest": "仅能对当前系列的最新版本报价单转订单评审",
    "quotation.revoke_push.not_allowed": "仅已转订单且下游销售订单已删除时可撤回下推",
    "quotation.reopen.not_rejected": "仅已驳回的报价单可重新编辑",
    "quotation.revision.not_allowed": "仅非草稿的最新系列版本可新建修订版",
    "quotation.print.not_allowed": "正式报价 PDF 须在审核通过、客户确认或已转单后生成",
    "document.print.unaudited_denied": "未审核单据不可打印（系统参数已关闭未审核打印）",
    "sales_order.update.not_allowed": "只能更新草稿或待审核的销售订单",
    "sales_order.update.locked": "销售订单已生效或执行中，禁止直接修改，请通过销售变更单变更",
    "sales_order.update_attachments.cancelled": "已取消的销售订单不可补充附件",
    "sales_order.delete.not_allowed": "只能删除草稿或已驳回状态的订单",
    "sales_order.delete.submitted": "已提交的销售订单请先撤销提交后再删除",
    "sales_order.delete.has_downstream": "该销售订单已有下游单据，请先反审核并删除下游后再删除",
    "sales_order.submit.not_draft": "只能提交草稿或已驳回状态的订单",
    "sales_order.close.not_allowed": "当前状态不可关闭订单",
    "sales_order.close.already_closed": "订单已关闭",
    "sales_order.close.cancelled": "已取消的订单不能关闭",
    "sales_order.close.completed": "已完成的订单无需关闭",
    "sales_order.close.draft_use_delete": "草稿订单请使用删除，不能关闭",
    "sales_order.close.pending_review": "待审核订单不能关闭，请先撤回或完成审核",
    "sales_order.close.rejected": "已驳回订单不能关闭",
    "sales_order.close.not_approved": "只有已审核通过的订单才能关闭",
    "sales_order.reopen.not_allowed": "当前状态不可撤回关闭",
    "sales_order.reopen.not_closed": "仅已关闭的订单可撤回关闭",
    "sales_order.withdraw_submit.not_allowed": "只能撤销已提交，或撤回待审核的销售订单",
    "sales_order.withdraw_submit.computation_pushed": "订单已下推需求计算，请先在「下推」菜单中撤回计算后再撤回提交",
    "sales_order.approve.not_pending": "只有待审核状态的订单可审核",
    "sales_order.revoke_approval.not_allowed": "当前状态不可撤销审核（仅已审核/已生效且审核通过，或已驳回时可撤销）",
    "sales_order.revoke_approval.has_downstream": "该销售订单已有下游单据，请先反审核并删除下游后再撤销审核",
    "sales_order.push.requires_approved": "只能下推已审核的销售订单",
    "sales_order.push.closed": "订单已关闭，无法继续执行",
    "sales_order.push.cancelled": "订单已取消，无法继续执行",
    "sales_order.push.completed": "订单已完成，无法继续执行",
    "sales_order.push.no_items": "销售订单无明细，无法下推",
    "sales_order.push_computation.not_allowed": "当前状态不可下推需求计算",
    "sales_order.push_computation.already_pushed": "已下推需求计算",
    "sales_order.push_computation.line_work_orders": "明细已挂工单，与需求计算下推互斥",
    "sales_order.withdraw_computation.not_allowed": "当前状态不可撤回需求计算",
    "sales_order.push_work_order.not_allowed": "当前状态不可直推工单",
    "sales_order.push_work_order.no_items": "销售订单无明细，无法直推工单",
    "sales_order.push_work_order.no_remaining": "订单数量已全部下推工单，无可下推量",
    "sales_order.push_work_order.computation_pushed": "销售订单已下推需求计算，不可再直推工单；请到需求计算下推工单，或先撤回计算",
    "sales_order.push_shipment.not_allowed": "当前状态不可下推发货通知单",
    "sales_order.push_shipment.no_backorder": "销售订单无欠发数量，无法下推发货通知单",
    "sales_order.push_delivery.not_allowed": "当前状态不可下推销售出库",
    "sales_order.push_delivery.no_backorder": "销售订单无欠发数量，无法下推销售出库",
    "sales_order.push_delivery.require_shipment_notice": "当前组织要求先发货通知后出库，请先下推发货通知",
    "sales_order.push_invoice.not_allowed": "当前状态不可下推销售发票",
    "sales_order.push_invoice.already_fully_invoiced": "销售订单可开票金额已全部开票，删除未审核发票后可再次下推",
    "sales_order.push_return.not_allowed": "当前状态不可下推销售退货单",
    "sales_order.push_return.no_delivered": "销售订单暂无可退货数量（已交货数量为 0）",
    "sales_order.push_delivery_project.not_allowed": "当前状态不可下推交付项目",
    "sales_order.push_delivery_project.no_items": "销售订单无明细，无法下推交付项目",
    "sales_order.push_delivery_project.already_exists": "该销售订单已存在交付项目",
    "sales_order.push_purchase_requisition.not_allowed": "当前状态不可下推采购申请",
    "sales_order.push_purchase_requisition.no_buy_items": "销售订单明细无剩余可采购件，无法下推采购申请",
    "sales_order.push_purchase_order.not_allowed": "当前状态不可下推采购订单",
    "sales_order.push_purchase_order.no_buy_items": "销售订单明细无剩余可采购件，无法下推采购订单",
    "sales_order.push_purchase_order.require_requisition": "当前组织要求先采购申请后下单，请下推采购申请",
    "sales_order.push_purchase_requisition.mode_locked_order": "该销售订单已走采购订单履单路径，不可再下推采购申请",
    "sales_order.push_purchase_order.mode_locked_requisition": "该销售订单已走采购申请履单路径，不可再下推采购订单",
    "sales_order.create_change.not_allowed": "当前状态不可新建销售变更单",
    "sales_order.backfill_contract.not_allowed": "当前状态不可补签销售合同",
    "sales_order.backfill_contract.already_linked": "销售订单已关联销售合同",
    "sales_order.backfill_contract.release_order": "框架合同释放单不可补签合同",
    "sales_order.backfill_contract.already_backfilled": "该销售订单已补签销售合同",
    "sales_order_change.update.not_draft": "仅草稿或待审核状态可编辑变更单",
    "sales_order_change.delete.not_draft": "仅草稿状态可删除",
    "sales_order_change.submit.not_draft": "仅草稿或已驳回可提交",
    "sales_order_change.submit.no_changes": "变更单无任何变更内容，无法提交",
    "sales_order_change.withdraw_submit.not_pending": "只能撤销已提交，或撤回待审核的销售变更单",
    "sales_order_change.approve.not_pending": "仅待审核状态可审批",
    "sales_order_change.revoke_approval.not_allowed": "当前状态不可撤销审核",
    "sales_order_change.revoke_approval.applied": "已生效的销售变更单不可撤销审核",
    "sales_order_change.apply.not_audited": "变更单未审核通过，无法生效",
    "sales_order_change.reopen.not_rejected": "仅已驳回的变更单可重新编辑",
    "sales_contract.update.not_draft": "仅草稿或待审核状态合同可编辑",
    "sales_contract.delete.not_draft": "仅草稿或待审核状态合同可删除",
    "sales_contract.submit.not_draft": "仅草稿或已驳回可提交",
    "sales_contract.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "sales_contract.approve.not_pending": "仅待审核合同可审批",
    "sales_contract.reject.not_pending": "仅待审核合同可驳回",
    "sales_contract.revoke_approval.not_effective": "仅已生效/执行中且无有效下推单据的合同可撤回审核",
    "sales_contract.revoke_approval.has_release": "合同已有释放记录，无法撤回审核",
    "sales_contract.revoke_approval.not_allowed": "当前状态不可撤回审核",
    "sales_contract.push.not_effective": "合同须已生效后方可下推销售订单",
    "sales_contract.push.not_approved": "合同未审核通过",
    "sales_contract.push.expired": "合同已过期，无法下推订单",
    "sales_contract.push.not_yet_valid": "合同尚未到生效日期",
    "sales_contract.push.no_items": "合同无明细",
    "sales_contract.push.amount_framework": "金额总框不支持按明细下推，请在销售订单中关联本合同",
    "sales_contract.push.no_remaining": "合同剩余额度不足",
    "sales_contract.push.no_releasable_items": "无可释放的合同明细",
    "sales_contract.push_to_work_order.removed": "框架合同不再直推工单，请先释放销售订单",
    "sales_contract.print.not_allowed": "正式合同打印须在已生效、执行中或已关闭且审核通过后",
    "sales_contract.close.already_closed": "合同已关闭或已到期",
    "sales_contract.create_change.not_effective": "仅生效中合同可发起变更",
    "sales_forecast.update.not_allowed": "仅草稿或已驳回状态可编辑销售预测",
    "sales_forecast.update.submitted": "已提交或待审核的销售预测不可编辑，请先撤销提交或撤回审核",
    "sales_forecast.delete.not_allowed": "仅草稿状态可删除销售预测",
    "sales_forecast.delete.submitted": "已提交或待审核的销售预测不可删除，请先撤销提交或撤回审核",
    "sales_forecast.submit.not_draft": "只有草稿状态的销售预测才能提交",
    "sales_forecast.withdraw_submit.not_pending": "只有待审核状态的销售预测可撤回提交",
    "sales_forecast.approve.not_pending": "仅待审核销售预测可审批",
    "sales_forecast.reject.not_pending": "仅待审核销售预测可驳回",
    "sales_forecast.revoke_approval.not_audited": "仅已审核的销售预测支持撤回审核",
    "sales_forecast.revoke_approval.not_approved": "销售预测未审核通过，无法撤回审核",
    "sales_forecast.revoke_approval.has_downstream": "该销售预测已下推下游单据，不能撤回审核",
    "sales_forecast.push.not_approved": "只有已审核通过的销售预测才能下推到需求计算",
    "sales_forecast.push.already_pushed": "已下推需求计算",
    "sales_forecast.push.rejected": "已驳回的销售预测不能下推",
    "sales_forecast.push.cancelled": "已取消的销售预测不能下推",
    "sales_forecast.push.completed": "已完成的销售预测不能下推",
    "sales_forecast.push.no_items": "销售预测无明细，无法下推",
    "shipment_notice.update.not_pending": "只能更新待发货状态的发货通知单",
    "shipment_notice.delete.not_pending": "只能删除待发货状态的发货通知单",
    "shipment_notice.update.submitted": "已提交的发货通知单不可编辑，请先撤销提交",
    "shipment_notice.update.not_draft": "只有草稿或已驳回的发货通知单才能编辑",
    "shipment_notice.notify.not_pending": "只有待发货状态的通知单才能通知仓库",
    "shipment_notice.notify.not_audited": "发货通知单须审核通过后才能通知仓库",
    "shipment_notice.notify.no_warehouse": "发货通知单缺少仓库，无法通知仓库",
    "shipment_notice.notify.no_items": "发货通知单无明细，无法通知仓库",
    "shipment_notice.withdraw.not_notified": "只有已通知状态的发货通知单才能撤回",
    "shipment_notice.withdraw.delivery_processing": "关联的销售出库单已在处理中，无法撤回",
    "shipment_notice.submit.not_draft": "只有草稿或已驳回的发货通知单才能提交",
    "shipment_notice.submit.no_items": "发货通知单无明细，无法提交",
    "shipment_notice.withdraw_submit.not_allowed": "只能撤销已提交，或撤回待审核的发货通知单",
    "shipment_notice.approve.not_pending": "仅待审核状态可审批",
    "shipment_notice.revoke_approval.not_allowed": "当前状态不可反审核",
    "sales_return.update.not_editable": "仅「待退货」或「草稿」状态的销售退货单可编辑",
    "sales_return.delete.not_pending": "只有待退货状态的销售退货单才能删除",
    "sales_return.confirm.not_pending": "只有待退货状态的销售退货单才能确认退货",
    "sales_return.confirm.no_items": "销售退货单无明细，无法确认退货",
    "sales_return.confirm.already_returned": "销售退货单已确认退货",
    "sales_return.confirm.cancelled": "已取消的销售退货单不能确认退货",
    "sales_return.withdraw.not_returned": "只有已退货状态的销售退货单才能撤回",
    "sales_return.submit.not_draft": "只有草稿或已驳回的销售退货单才能提交",
    "sales_return.submit.no_items": "销售退货单无明细，无法提交",
    "sales_return.submit_review.not_allowed": "请先提交销售退货单，再提交审核",
    "sales_return.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "sales_return.approve.not_pending": "仅待审核状态的销售退货单可审核",
    "sales_return.revoke_approval.not_allowed": "当前状态不可反审核",
    "sales_return.confirm.not_audited": "销售退货单须审核通过后才能确认退货",
    "demand_computation.execute.not_allowed": "只能执行进行中或失败状态的计算",
    "demand_computation.recompute.not_allowed": "只能对已完成或失败的计算执行重新计算",
    "demand_computation.compare.not_completed": "只能对比已完成的需求计算",
    "demand.merge_computation.not_audited": "只能对已审核或已确认的需求合并计算",
    "demand.delete.not_allowed": "只能删除草稿或已驳回状态的计划生产",
    "demand.delete.submitted": "已提交的计划生产不可删除，请先撤销提交",
    "demand.delete.synced_upstream": "由销售预测或销售订单同步的需求不可删除，请在对应上游单据中处理",
    "demand.push_computation.already_pushed": "需求已下推需求计算，不可重复合并",
    "demand.update.not_allowed": "当前状态的计划生产不可编辑",
    "demand.update.submitted": "已提交的计划生产不可编辑，请先撤销提交",
    "demand.submit.not_draft": "只有草稿或已驳回的计划生产才能提交",
    "demand.submit_review.not_allowed": "请先提交计划生产，再提交审核",
    "demand.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "demand.approve.not_pending": "仅待审核状态的计划生产可审核",
    "demand.revoke_approval.not_allowed": "仅已审核且未下推计算的计划生产可反审核",
    "purchase_requisition.update.not_allowed": "当前状态不可编辑采购申请",
    "purchase_requisition.delete.not_allowed": "当前状态不可删除采购申请",
    "purchase_requisition.delete.has_purchase_order": "采购申请已有明细转采购订单，不能删除",
    "purchase_requisition.submit.not_draft": "仅草稿或已驳回可提交",
    "purchase_requisition.withdraw_submit.not_allowed": "仅已提交可撤销提交，仅待审核可撤回审核",
    "purchase_requisition.approve.not_pending": "只有待审核状态的采购申请可审核",
    "purchase_requisition.revoke_approval.not_allowed": "只有已通过且未转采购订单的采购申请可撤回审核",
    "purchase_requisition.revoke_approval.has_purchase_order": "采购申请已有明细转采购订单，不能撤销审核",
    "purchase_requisition.push_purchase_order.not_allowed": "当前状态不可下推采购订单",
    "purchase_requisition.push_purchase_order.no_lines": "没有可下推的采购申请明细",
    "purchase_requisition.push_inquiry.not_allowed": "当前状态不可下推询价单",
    "purchase_requisition.push_inquiry.no_lines": "没有可询价的采购申请明细",
    "demand_computation.push_purchase_requisition.not_completed": "只能下推已完成的需求计算",
    "demand_computation.push.covered_by_supply": "净需求已被库存/在途冲抵，无需下推工单或采购；也不会展开 BOM 子件",
    "demand_computation.push.no_suggested_qty": "计算结果无建议下推数量，无需下推工单或采购",
    "demand_computation.push_purchase_requisition.already_pushed": "该需求计算已下推采购申请且仍存在，请勿重复下推",
    "demand_computation.push_purchase_requisition.no_purchase_items": "需求计算中无采购件，无法下推采购申请",
    "purchase_inquiry.update.not_draft": "只有草稿状态可编辑询价单",
    "purchase_inquiry.update.submitted": "已提交的询价单不可编辑",
    "purchase_inquiry.delete.not_draft": "只有草稿状态可删除询价单",
    "purchase_inquiry.delete.submitted": "已提交的询价单不可删除",
    "purchase_inquiry.submit.not_draft": "仅草稿或已驳回可提交",
    "purchase_inquiry.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "purchase_inquiry.revoke_approval.not_approved": "仅审核通过且尚未发布的询价单可反审核",
    "purchase_inquiry.approve.not_pending": "只有待审核询价单可审批",
    "purchase_inquiry.push_purchase_order.not_allowed": "只有已定标状态的询价单可下推采购订单",
    "purchase_inquiry.push_purchase_order.no_lines": "没有可下推的已定标询价明细",
    "purchase_order.update.not_allowed": "只能更新草稿或待审核的采购订单",
    "purchase_order.delete.not_allowed": "只能删除草稿或待审核的采购订单",
    "purchase_order.delete.has_downstream": "该采购订单已有下游单据或收货记录，请先反审核并删除下游后再删除",
    "purchase_order.submit.not_draft": "只能提交草稿状态的订单",
    "purchase_order.withdraw_submit.not_pending": "只有待审核状态的采购订单可撤回提交",
    "purchase_order.approve.not_pending": "只有待审核状态的采购订单可审核",
    "purchase_order.revoke_approval.not_allowed": "只能撤销审核已确认或已驳回的采购订单",
    "purchase_order.revoke_approval.has_downstream": "该采购订单已有下游单据或收货记录，请先反审核并删除下游后再撤销审核",
    "purchase_order.push.no_supplier": "采购订单未指定供应商，无法下推",
    "purchase_order.push_receipt.not_audited": "只有已审核或已确认的采购单才能下推收货/入库",
    "purchase_order.push_receipt.no_items": "采购单没有明细，无法下推收货/入库",
    "purchase_order.push_receipt.no_outstanding": "采购单已全部入库，无法下推收货/入库",
    "purchase_order.push_receipt.qty_occupied": "该采购单存在未完成的采购入库单，请处理后再下推",
    "purchase_order.push_receipt_notice.already_exists": "该采购单已存在收货通知单，不能重复下推",
    "purchase_order.push_receipt_notice.qty_occupied": "可通知数量已被现有收货通知占用，请调整通知单后再下推",
    "sales_delivery.push_delivery_notice.not_allowed": "当前销售出库单不可下推送货单",
    "sales_delivery.push_delivery_notice.cancelled": "销售出库单已取消，不可下推送货单",
    "sales_delivery.push_delivery_notice.no_customer": "销售出库单缺少客户，不可下推送货单",
    "sales_delivery.push_delivery_notice.already_created": "该销售出库单已创建送货单",
    "sales_delivery.push_delivery_notice.no_lines": "销售出库单无可通知明细",
    "delivery_notice.push_freight_order.not_sent": "送货单未发送，不可下推发货管理单",
    "delivery_notice.push_freight_order.already_linked": "已关联未取消的发货管理单",
    "delivery_notice.push_freight_order.not_allowed": "当前送货单不可下推发货管理单",
    "purchase_order.push_invoice.not_audited": "只有已审核或已确认的采购单才能下推采购发票",
    "purchase_order.push_invoice.no_items": "采购单没有明细，无法下推采购发票",
    "purchase_order.push_invoice.already_exists": "该采购单可开票金额已全部开票",
    "purchase_order.push_invoice.already_fully_invoiced": "该采购单可开票金额已全部开票，删除未审核发票后可再次下推",
    "purchase_order.push_invoice.no_prepayment": "采购单未填写预付款金额，无法按预付款开票",
    "purchase_order.push_invoice.prepayment_exceeds_remaining": "预付款金额已超过可开票余额",
    "purchase_order.push_prepayment.not_audited": "只有已审核或已确认的采购单才能下推预付付款单",
    "purchase_order.push_prepayment.no_amount": "采购单未填写预付款金额，无法下推预付付款单",
    "purchase_order.push_prepayment.already_exists": "该采购订单已关联预付付款单",
    "purchase_order.push_prepayment.application_exists": "该采购订单已有预付类付款申请，请从付款申请加载预付款",
    "purchase_order.push_prepayment.require_application": "组织已启用「预付款须走付款申请」，请下推付款申请单",
    "purchase_order.push_payment_application.not_audited": "只有已审核或已确认的采购单才能下推付款申请",
    "purchase_order.push_payment_application.no_amount": "采购单无可请款额度或额度已用尽",
    "purchase_order.push_payment_application.no_department": "采购订单未填写申请部门，无法下推付款申请",
    "purchase_receipt.confirm.not_audited": "采购入库单须审核通过后才能确认入库",
    "purchase_receipt.submit.not_draft": "仅草稿或已驳回可提交",
    "purchase_receipt.submit.no_items": "采购入库单无明细，无法提交",
    "purchase_receipt.submit_review.not_allowed": "请先提交采购入库单，再提交审核",
    "purchase_receipt.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "purchase_receipt.approve.not_pending": "仅待审核可审核",
    "purchase_receipt.revoke_approval.not_allowed": "仅已审核且未入库的采购入库单可反审核",
    "purchase_receipt.update.submitted": "已提交的采购入库单不可编辑，请先撤销提交",
    "purchase_receipt.update.not_draft": "当前审核状态不可编辑",
    "purchase_receipt.delete.submitted": "已提交的采购入库单不可删除，请先撤销提交",
    "purchase_receipt.push_payment_application.not_posted": "仅已过账的采购入库可下推付款申请",
    "purchase_receipt.push_payment_application.no_open_amount": "该入库应付无可请款余额",
    "purchase_receipt.push_purchase_return.not_posted": "仅已入库的采购入库单可下推采购退货",
    "purchase_receipt.push_purchase_return.no_lines": "采购入库单无可退货明细",
    "purchase_receipt.push_purchase_return.no_returnable": "采购入库单可退数量已全部占用",
    "payment_application.pull_from_purchase_order.no_amount": "该采购订单预付请款额度已用尽",
    "payment.pull_from_payment_application.not_allowed": "付款申请单不可取单生成付款（须已批准且有余额）",
    "payment_application.update.not_allowed": "当前状态不可编辑付款申请",
    "payment_application.delete.not_allowed": "仅草稿或已驳回可删除付款申请",
    "payment_application.submit.not_allowed": "仅草稿或已驳回可提交",
    "payment_application.approve.not_allowed": "当前状态不可审核",
    "payment_application.withdraw.not_allowed": "仅已提交可撤销提交，仅待审核可撤回审核",
    "payment_application.revoke_approval.not_allowed": "仅已批准且尚未付款可反审核",
    "payment_application.revoke_approval.has_payment": "已有付款单或已付款，无法撤销审核",
    "payment_application.push_payment.not_allowed": "须已批准且有余额才可下推付款单",
    "other_expense.update.not_allowed": "仅草稿或已驳回的其他费用支出可编辑",
    "other_expense.delete.not_allowed": "仅草稿状态的其他费用支出可删除",
    "other_expense.submit.not_allowed": "仅草稿或已驳回的其他费用支出可提交",
    "other_expense.submit_review.not_allowed": "请先提交其他费用支出，再提交审核",
    "other_expense.withdraw.not_allowed": "仅已提交或待审核的其他费用支出可撤回",
    "other_expense.approve.not_allowed": "仅待审核的其他费用支出可审核",
    "other_expense.reject.not_allowed": "仅待审核的其他费用支出可驳回",
    "other_expense.revoke_approval.not_allowed": "仅已审核且未确认过账的其他费用支出可反审核",
    "other_expense.revoke_approval.has_payment": "已确认付款过账，请先反确认后再反审核",
    "other_expense.revoke_approval.confirmed": "已确认过账，请先反确认后再反审核",
    "other_expense.confirm.not_allowed": "当前状态不可确认过账",
    "other_expense.confirm.need_supplier": "往来类型须为供应商才可确认付款过账",
    "other_expense.confirm.no_payable": "尚未生成应付单，请先完成审核挂账",
    "other_expense.confirm.need_bank": "请先选择出账银行账户后再确认过账",
    "other_expense.confirm.already_posted": "已确认过账，请勿重复操作",
    "other_expense.unconfirm.not_allowed": "仅已确认的其他费用支出可取消确认",
    "other_expense.cancel.not_allowed": "当前状态不可作废",
    "other_expense.action.not_allowed": "当前不可执行该操作",
    "other_income.update.not_allowed": "仅草稿或已驳回的其他费用收入可编辑",
    "other_income.delete.not_allowed": "仅草稿状态的其他费用收入可删除",
    "other_income.submit.not_allowed": "仅草稿或已驳回的其他费用收入可提交",
    "other_income.approve.not_allowed": "仅待审核的其他费用收入可审核",
    "other_income.reject.not_allowed": "仅待审核的其他费用收入可驳回",
    "other_income.confirm.not_allowed": "当前状态不可确认过账",
    "other_income.confirm.need_customer": "往来类型须为客户才可确认收款过账",
    "other_income.confirm.no_receivable": "尚未生成应收单，请先完成审核挂账",
    "other_income.confirm.need_bank": "请先选择入账银行账户后再确认过账",
    "other_income.confirm.already_posted": "已确认过账，请勿重复操作",
    "other_income.unconfirm.not_allowed": "仅已确认的其他费用收入可取消确认",
    "other_income.cancel.not_allowed": "当前状态不可作废",
    "other_income.action.not_allowed": "当前不可执行该操作",
    "sales_order.push_prepayment.not_audited": "只有已审核或已确认的销售订单才能下推预收收款单",
    "sales_order.push_prepayment.no_amount": "销售订单未填写预收款金额，无法下推预收收款单",
    "sales_order.push_prepayment.already_exists": "该销售订单已关联预收收款单",
    "purchase_order.push_purchase_return.not_audited": "只有已审核或已确认的采购单才能下推采购退货",
    "purchase_order.push_purchase_return.no_received": "采购单尚无已入库数量，无法下推采购退货",
    "purchase_order.push_purchase_return.no_lines": "没有可退货的采购单明细",
    "purchase_order.push_incoming_inspection.not_audited": "只有已审核、已确认或执行中的采购单才能下推来料检验",
    "purchase_order.push_incoming_inspection.no_items": "采购单没有明细，无法下推来料检验",
    "purchase_order.push_incoming_inspection.no_iqc_lines": "采购单无可检明细（物料未配置来料检验，或可检数量已全部下推）",
    "purchase_order.create_change.not_allowed": "当前状态不可新建采购变更单",
    "purchase_order.create_change.not_audited": "只有已审核或已确认的采购单可创建变更单",
    "purchase_order.create_change.no_items": "采购单没有明细，无法创建变更单",
    "purchase_order.create_change.pending_exists": "该采购订单存在未完成的变更单，请先处理后再创建",
    "purchase_order_change.update.not_draft": "当前状态不可编辑变更单",
    "purchase_order_change.delete.not_draft": "仅草稿状态可删除",
    "purchase_order_change.submit.not_draft": "仅草稿或已驳回可提交",
    "purchase_order_change.submit.no_changes": "变更单无任何变更内容，无法提交",
    "purchase_order_change.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "purchase_order_change.approve.not_pending": "仅待审核状态可审批",
    "purchase_order_change.revoke_approval.not_allowed": "当前状态不可撤销审核",
    "purchase_order_change.revoke_approval.applied": "请先撤销生效后再反审核",
    "purchase_order_change.apply.not_audited": "变更单未审核通过，无法生效",
    "purchase_order_change.withdraw_apply.not_applied": "仅已生效的采购变更单可撤销生效",
    "purchase_order_change.reopen.not_supported": "采购变更单不支持重新编辑",
    "receipt_notice.update.not_pending": "只能更新待收货状态的通知单",
    "receipt_notice.delete.not_pending": "只能删除待收货状态的通知单",
    "receipt_notice.notify.not_pending": "只有待收货状态的通知单才能通知仓库",
    "receipt_notice.notify.already_notified": "该收货通知单已关联采购入库单",
    "receipt_notice.notify.no_items": "收货通知单无明细，无法通知仓库",
    "receipt_notice.notify.no_warehouse": "收货通知单缺少仓库，无法通知仓库",
    "receipt_notice.notify.overdelivery": "通知数量超过采购订单未入库数量",
    "receipt_notice.withdraw.not_notified": "只有已通知状态的收货通知单才能撤回",
    "receipt_notice.withdraw.receipt_processing": "关联的采购入库单已在处理中，无法撤回",
    "receipt_notice.notify.not_audited": "收货通知单须审核通过后才能通知仓库",
    "receipt_notice.submit.not_draft": "只有草稿或已驳回的收货通知单才能提交",
    "receipt_notice.submit.no_items": "收货通知单无明细，无法提交",
    "receipt_notice.withdraw_submit.not_allowed": "当前审核状态不可撤销提交或撤回审核",
    "receipt_notice.approve.not_pending": "只有待审核的收货通知单才能审核",
    "receipt_notice.revoke_approval.not_allowed": "当前状态不可反审核",
    "receipt_notice.update.submitted": "已提交的收货通知单不可编辑，请先撤销提交",
    "receipt_notice.update.not_draft": "当前审核状态不可编辑",
    "receipt_notice.delete.submitted": "已提交的收货通知单不可删除，请先撤销提交",
    "production_inbound_notice.update.not_pending": "只能更新待入库状态的生产入库通知",
    "production_inbound_notice.update.submitted": "已提交的生产入库通知不可编辑，请先撤销提交",
    "production_inbound_notice.update.not_draft": "当前审核状态不可编辑",
    "production_inbound_notice.delete.not_allowed": "当前状态不可删除生产入库通知",
    "production_inbound_notice.notify.not_approved": "生产入库通知须审核通过后才能通知仓库",
    "production_inbound_notice.notify.not_allowed": "当前状态不可通知仓库",
    "production_inbound_notice.withdraw.not_allowed": "只有已通知状态的生产入库通知才能撤回",
    "production_inbound_notice.submit.not_allowed": "只有草稿或已驳回的生产入库通知才能提交",
    "production_inbound_notice.withdraw_submit.not_allowed": "当前审核状态不可撤销提交或撤回审核",
    "production_inbound_notice.approve.not_allowed": "只有待审核的生产入库通知才能审核",
    "production_inbound_notice.revoke_approval.not_allowed": "当前状态不可反审核",
    "purchase_return.update.not_pending": "只有待退货状态的采购退货单可编辑",
    "purchase_return.delete.not_pending": "只有待退货状态的采购退货单才能删除",
    "purchase_return.confirm.not_pending": "只有待退货状态的采购退货单才能确认退货",
    "purchase_return.confirm.no_items": "采购退货单无明细，无法确认退货",
    "purchase_return.confirm.already_returned": "采购退货单已确认退货",
    "purchase_return.confirm.cancelled": "已取消的采购退货单不能确认退货",
    "purchase_return.confirm.not_audited": "采购退货单须审核通过后才能确认退货",
    "purchase_return.withdraw.not_returned": "只有已退货状态的采购退货单才能撤回",
    "purchase_return.submit.not_draft": "仅草稿或已驳回可提交",
    "purchase_return.submit.no_items": "采购退货单无明细，无法提交",
    "purchase_return.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "purchase_return.approve.not_pending": "仅待审核状态的采购退货单可审核",
    "purchase_return.revoke_approval.not_allowed": "当前状态不可撤销审核",
    "work_order.not_applicable": "该行不是可操作的工单",
    "work_order.update.not_draft": "仅草稿状态工单可编辑",
    "work_order.delete.not_allowed": "当前状态不可删除工单",
    "work_order.update.submitted": "已提交的工单不可编辑，请先撤销提交",
    "work_order.update.approved": "已审核的工单不可编辑，请先反审核",
    "work_order.delete.submitted": "已提交的工单不可删除，请先撤销提交",
    "work_order.delete.approved": "已审核的工单不可删除，请先反审核",
    "work_order.delete.need_revoke_then_unaudit": "已下达且已审核的工单不可删除，请先撤回下达并反审核",
    "work_order.release.not_draft": "只能下达草稿状态的工单",
    "work_order.release.frozen": "工单已冻结，不能下达",
    "work_order.release.split": "已拆分主工单不可下达",
    "work_order.release.pending_audit": "工单待审核，通过后方可下达",
    "work_order.release.audit_rejected": "工单审核已驳回，请修改后重新提交审核",
    "work_order.release.audit_required": "请先提交并通过工单审核后再下达",
    "work_order.submit.not_draft": "仅草稿或已驳回的工单可提交",
    "work_order.submit_review.not_allowed": "请先提交工单，再提交审核",
    "work_order.withdraw_submit.not_allowed": "当前工单不可撤销提交",
    "work_order.approve.not_pending": "仅待审核工单可审核",
    "work_order.revoke_approval.not_allowed": "当前工单不可撤回审核",
    "work_order.revoke_approval.has_downstream": "工单已有下游单据，不能撤回审核",
    "work_order.revoke.not_allowed": "当前状态不可撤回工单",
    "work_order.revoke.has_work": "工单已有完工数量，不允许撤回",
    "work_order.revoke.has_downstream": "工单已有下游单据（如报工/领料/入库），不允许撤回",
    "work_order.withdraw_manual_complete.not_allowed": "仅指定结束的工单可撤回指定结束",
    "work_order.freeze.already_frozen": "工单已冻结，不能重复冻结",
    "work_order.freeze.not_allowed": "当前状态不可冻结工单",
    "work_order.unfreeze.not_frozen": "工单未冻结，不能解冻",
    "work_order.cancel.not_allowed": "当前状态不可取消工单",
    "work_order.set_priority.not_allowed": "当前状态不可调整优先级",
    "work_order.push_production_picking.not_allowed": "仅「已下达」或「执行中」的工单可下推生产领料，当前状态不符合",
    "work_order.push_production_picking.draft": "工单仍为草稿，请先下达后再确认生产领料",
    "work_order.push_production_picking.completed": "工单已完工，不能再下推生产领料",
    "work_order.push_production_picking.cancelled": "工单已取消，不能下推生产领料",
    "work_order.push_production_picking.split": "工单已拆分，不能下推生产领料",
    "work_order.push_production_picking.frozen": "工单已冻结，请先解冻后再下推生产领料",
    "work_order.push_production_picking.pending_picking": "该工单已有待处理的生产领料单，请先完成或取消后再下推",
    "batching_order.pull_from_work_order.not_allowed": "工单状态不可生成线边备料单",
    "batching_order.pull_from_work_order.no_product": "工单未关联产品，无法备料",
    "batching_order.pull_from_work_order.existing_draft": "工单已有进行中的线边备料单",
    "batching_order.pull_from_work_order.no_shortage_lines": "工单无待备料缺料行",
    "work_order.push_finished_goods_receipt.not_allowed": "当前状态不可下推成品入库",
    "work_order.push_finished_goods_receipt.frozen": "工单已冻结，不可下推成品入库",
    "finished_goods_inbound.pull.pick_incomplete": "事前领料未发齐，不可从工单取单成品入库",
    "finished_goods_inbound.pull.operation_not_reported": "存在尚未报工的工序，不可从工单取单成品入库",
    "work_order.push_production_return.not_allowed": "当前状态不可下推生产退料",
    "work_order.push_production_return.frozen": "工单已冻结，不可下推生产退料",
    "work_order.push_production_return.no_returnable_lines": "工单无可退料明细",
    "work_order.push_purchase_requisition.not_allowed": "仅「已下达」或「执行中」的工单可下推采购申请",
    "work_order.push_purchase_requisition.frozen": "工单已冻结，不可下推采购申请",
    "work_order.push_purchase_requisition.no_shortage_lines": "工单齐套分析无采购件缺料，无法下推采购申请",
    "material_call.push_purchase_requisition.not_allowed": "仅待处理状态的补料申请可下推采购申请",
    "material_call.push_purchase_requisition.no_remaining_qty": "补料申请明细均已处理完毕，无可请购数量",
    "outsource_work_order.push_outsource_issue.not_allowed": "当前状态不可委外发料",
    "outsource_work_order.push_outsource_issue.frozen": "委外工单已冻结，不可发料",
    "outsource_work_order.push_outsource_receipt.not_allowed": "当前状态不可委外收货",
    "outsource_work_order.push_outsource_receipt.frozen": "委外工单已冻结，不可收货",
    "outsource_work_order.push_outsource_material_return.not_allowed": "当前状态不可委外退料",
    "outsource_work_order.push_outsource_material_return.frozen": "委外工单已冻结，不可退料",
    "outsource_work_order.push_outsource_product_return.not_allowed": "当前状态不可委外退货",
    "outsource_work_order.push_outsource_product_return.frozen": "委外工单已冻结，不可退货",
    "outsource_work_order.cancel.not_allowed": "当前状态不可取消委外工单",
    "outsource_work_order.cancel.already_cancelled": "委外工单已取消",
    "outsource_work_order.cancel.completed": "已完成的委外工单不能取消",
    "outsource_work_order.cancel.in_progress_use_close": "执行中的委外工单不能取消，请使用强制结案",
    "outsource_work_order.cancel.has_activity": "已发料或已收货的委外工单不能取消，请使用强制结案",
    "outsource_work_order.close.not_allowed": "当前状态不可强制结案",
    "outsource_work_order.close.already_completed": "委外工单已完成",
    "outsource_work_order.close.cancelled": "已取消的委外工单不能结案",
    "outsource_work_order.close.fully_received": "委外数量已全部收货，无需强制结案",
    "outsource_work_order.close.no_activity_use_cancel": "未发生发料/收货时请使用取消，而非强制结案",
    "rework_order.update.not_draft": "仅草稿态返工单可编辑",
    "rework_order.update.submitted": "已提交的返工单请先撤销提交后再编辑",
    "rework_order.delete.not_allowed": "当前状态不可删除返工单",
    "rework_order.delete.submitted": "已提交的返工单请先撤销提交后再删除",
    "rework_order.submit.not_draft": "仅草稿或已驳回的会签型返工单可提交",
    "rework_order.submit.not_signoff": "仅会签型/库存验证返工单需要提交；简化执行请直接下达",
    "rework_order.submit_review.not_allowed": "请先提交返工单，再提交审核",
    "rework_order.withdraw_submit.not_allowed": "只能撤销已提交，或撤回待审核的返工单",
    "rework_order.approve.not_pending": "只有待审核状态的返工单才可以审核",
    "rework_order.revoke_approval.not_allowed": "仅审核通过且未下达的返工单可反审核",
    "rework_order.release.not_draft": "仅草稿态返工单可下达",
    "rework_order.release.awaiting_approval": "会签型返工单须审核通过后方可下达",
    "rework_order.release.signoff_workflow": "多部门会签返工单请在工作台提交与会签，不走工序路线下达",
    "rework_order.release.no_route": "简化执行须关联原工单并配置工序路线后方可下达",

    "rework_order.execute.not_allowed": "当前状态不可报工",
    "rework_order.execute.awaiting_decision": "当前工序已完成，请选择下一工序或申请完修",
    "rework_order.assign.not_allowed": "当前状态不可指派人员",
    "rework_order.advance.not_dynamic": "仅动态路线可追加下一工序",
    "rework_order.advance.not_allowed": "当前不可追加下一工序",
    "rework_order.request_complete.not_allowed": "当前不可申请完修",
    "rework_order.quality_release.not_allowed": "当前状态不可质量放行",
    "rework_order.quality_release.verification_pending": "复检尚未通过，无法质量放行",
    "rework_order.close.not_allowed": "当前状态不可关闭",
    "rework_order.close.awaiting_finance": "会签型返工单须财务会签后方可关闭",
    "rework_order.finance_sign.not_allowed": "当前不可财务会签",
    "rework_order.finance_sign.already_signed": "财务已会签",
    "rework_order.pqc_check.not_inventory_verify": "仅库存验证返工单可核对 PQC 汇总",
    "rework_order.pqc_check.already_checked": "PQC 汇总已核对",
    "rework_order.pqc_check.summary_required": "请先填写 PQC 质量记录汇总",
    "rework_order.pqc_check.not_allowed": "当前状态不可核对 PQC 汇总",
    "rework_order.oqc_notify.not_inventory_verify": "仅库存验证返工单可发送 OQC 结果通知",
    "rework_order.oqc_notify.pqc_required": "须先完成 PQC 主管核对",
    "rework_order.oqc_notify.not_allowed": "当前不可发送 OQC 结果通知",
    "rework_order.cancel.not_allowed": "当前状态不可取消",
    "rework_order.cancel.already_cancelled": "返工单已取消",
    "rework_order.cancel.terminal": "已关闭的返工单不能取消",
    "rework_order.hold.not_allowed": "当前状态不可暂停",
    "rework_order.resume.not_on_hold": "仅暂停中的返工单可恢复",
    "reporting_record.update.not_pending": "仅草稿或已驳回报工记录可编辑",
    "reporting_record.update.submitted": "已提交的报工记录请先撤销提交后再编辑",
    "reporting_record.delete.not_pending": "仅草稿或已驳回报工记录可删除",
    "reporting_record.delete.has_sales_outbound": "关联销售订单已出库，不能删除报工记录",
    "reporting_record.delete.has_inbound": "关联生产入库单已审核且未删除，请先反审核并删除入库单后再删除报工",
    "reporting_record.submit.not_draft": "仅草稿或已驳回报工记录可提交",
    "reporting_record.submit_review.not_allowed": "请先提交报工记录，再提交审核",
    "reporting_record.withdraw_submit.not_allowed": "只能撤销已提交，或撤回待审核的报工记录",
    "reporting_record.approve.not_pending": "只有待审核状态的报工记录才可以审核",
    "reporting_record.revoke_approval.not_approved": "只有已审核通过的报工记录才可以撤回审核",
    "reporting_record.revoke_approval.has_sales_outbound": "关联销售订单已出库，不能撤回报工审核",
    "reporting_record.revoke_approval.has_inbound": "关联生产入库单已审核且未删除，请先反审核并删除入库单后再撤回报工审核",
    "exception_process.cancel.already_finished": "该异常处理流程已结束，无法取消",
    "packing_binding.deleted": "装箱绑定记录已删除",
    "packing_binding.sealed": "装箱已封箱，不可修改或删除",
    "packing_binding.consumed": "装箱已核销，不可修改或删除",
    "inbound_hub.confirm.not_pending": "当前状态不可确认入库",
    "inbound_hub.confirm.use_single_preview": "委外退料/退货请使用单行确认预览",
    "inbound_hub.confirm.outsource_already_posted": "委外退料/退货已在取单建单时过账，无需在入库 Hub 再次确认",
    "inbound_hub.confirm.outsource_use_pull_entry": "委外退料/退货请在委外取单页保存并确认，Hub 不支持二次确认",
    "inbound_hub.update.not_allowed": "当前状态不可编辑",
    "inbound_hub.update.posted": "已入库单据不可编辑，请先撤回",
    "inbound_hub.update.unsupported_type": "当前入库类型不支持编辑",
    "inbound_hub.withdraw.not_posted": "当前状态不可撤回入库",
    "inbound_hub.withdraw.unsupported_type": "当前入库类型不支持撤回",
    "customer_material.confirm.not_pending": "仅待入库状态可确认入库",
    "customer_material.withdraw.not_processed": "仅已入库状态可撤回",
    "customer_material.cancel.not_pending": "仅待入库状态可取消",
    "customer_material.delete.not_pending": "仅待入库状态可删除",
    "outbound_hub.confirm.not_pending": "当前状态不可确认出库",
    "outbound_hub.confirm.pending_audit": "单据待审核，通过后方可确认出库",
    "outbound_hub.confirm.outsource_issue": "委外发料不支持在此确认",
    "sales_delivery.confirm.not_audited": "销售出库单须审核通过后才能确认出库",
    "production_picking.submit.not_draft": "只有草稿状态的生产领料单才能提交审核",
    "production_picking.submit.no_items": "生产领料单无明细，无法提交审核",
    "production_picking.withdraw_submit.not_pending": "只有待审核状态的生产领料单才能撤回提交",
    "production_picking.approve.not_pending": "只能审核待审核状态的生产领料单",
    "production_picking.revoke_approval.not_allowed": "只有待领料且已审核通过的单据才能反审核",
    "sales_delivery.submit.not_draft": "只有草稿或已驳回的销售出库单才能提交",
    "sales_delivery.submit.no_items": "销售出库单无明细，无法提交",
    "sales_delivery.submit_review.not_allowed": "请先提交销售出库单，再提交审核",
    "sales_delivery.withdraw_submit.not_pending": "仅已提交可撤销提交，仅待审核可撤回审核",
    "sales_delivery.approve.not_pending": "仅待审核状态可审批",
    "sales_delivery.revoke_approval.not_allowed": "仅已审核且未出库的销售出库单可反审核",
    "sales_delivery.update.submitted": "已提交的销售出库单不可编辑，请先撤销提交",
    "sales_delivery.delete.submitted": "已提交的销售出库单不可删除，请先撤销提交",
    "outbound_hub.withdraw.not_posted": "当前状态不可撤回出库",
    "outbound_hub.withdraw.outsource_issue": "委外发料不支持撤回",
    "outbound_hub.withdraw.has_delivery_notice": "存在非待发送状态的送货单，请先原路处理后再撤回出库",
    "outbound_hub.withdraw.has_sales_return": "存在已确认的销售退货单，无法撤回出库",
    "outbound_hub.delete.not_allowed": "当前状态不可删除出库单",
    "outbound_hub.delete.audited": "已审核通过，请先撤销审核后再删除",
    "outbound_hub.delete.posted": "已出库单据不可删除，请先撤回出库",
    "outbound_hub.delete.outsource_issue": "委外发料不支持在此删除",
    "outbound_hub.update.not_allowed": "当前状态不可编辑",
    "outbound_hub.update.posted": "已领料/已出库单据不可编辑，请先撤回",
    "outbound_hub.update.outsource_issue": "委外发料不支持在此编辑",
    "outbound_hub.update.unsupported_type": "当前出库类型不支持编辑",
    "inventory_alert.handle.already_handled": "该预警已处理，无法再次标记",
    "replenishment_suggestion.process.not_pending": "仅待处理状态的补货建议可处理",
    "replenishment_suggestion.push.not_pending": "仅待处理状态的补货建议可下推",
    "replenishment_suggestion.push.no_quantity": "建议补货数量须大于 0 才可下推",
    "replenishment_suggestion.push_purchase_order.require_requisition": "当前组织要求先采购申请后下单，请下推采购申请",
    "quality_inspection.conduct.not_pending": "只有待检验状态的检验单才能执行检验",
    "quality_inspection.conduct.approved_locked": "已审核的检验单不可执行检验，请先撤销审核",
    "quality_inspection.approve.not_pending": "检验单审核状态不是待审核",
    "quality_inspection.revoke_approval.not_approved": "仅已审核通过的检验单可撤销审核",
    "quality_inspection.revoke_conduct.not_allowed": "当前状态不可撤回检验",
    "quality_inspection.revoke_conduct.not_conducted": "检验单尚未执行检验，无需撤回",
    "quality_inspection.revoke_conduct.need_revoke_approval": "请先撤销审核，再撤回检验",
    "quality_inspection.revoke_conduct.has_downstream": "该检验单已有下游单据，请先处理后再撤回检验",
    "quality_inspection.create_defect.not_allowed": "只有已检验且不合格的检验单才能登记不良",
    "quality_inspection.push_purchase_return.not_allowed": "只有已检验或已审核且存在不合格数量的来料检验单才能下推采购退货单",
    "quality_inspection.push_purchase_return.already_pushed": "不合格数量已全部下推采购退货，删除待退货单后可再次下推",
    "incoming_inspection.pull_from_purchase_receipt.not_allowed": "当前状态的采购入库单不可加载来料检验",
    "incoming_inspection.pull_from_purchase_receipt.no_lines": "采购入库单无需要来料检验的明细",
    "incoming_inspection.pull_from_purchase_receipt.already_pulled": "相关物料均已存在来料检验单，删除后可再次加载",
    "outsource_inspection.pull_from_receipt.not_allowed": "当前状态的委外收货单不可加载委外检验",
    "outsource_inspection.pull_from_receipt.no_inspection_required": "物料未配置委外检验，无需加载",
    "outsource_inspection.pull_from_receipt.already_pulled": "该委外收货单已存在委外检验单，删除后可再次加载",
    "incoming_inspection.pull_from_purchase_order.not_allowed": "当前状态的采购订单不可加载来料检验",
    "incoming_inspection.pull_from_purchase_order.no_lines": "采购订单无需要来料检验的明细",
    "incoming_inspection.pull_from_purchase_order.already_pulled": "可检数量已全部下推，调整后可再次加载",
    "incoming_inspection.pull_from_customer_material_registration.not_allowed": "当前状态的代工来料单不可加载来料检验",
    "incoming_inspection.pull_from_customer_material_registration.no_lines": "代工来料单无需要来料检验的明细",
    "incoming_inspection.pull_from_customer_material_registration.already_pulled": "相关物料均已存在来料检验单，删除后可再次加载",
    "finished_goods_inspection.push_rework.not_allowed": "只有不合格的成品检验单才能下推返工单",
    "finished_goods_inspection.push_rework.already_pushed": "不合格数量已全部下推返工单",
    "finished_goods_inspection.push_rework.no_unqualified": "不合格数量为 0，无需下推返工单",
    "finished_goods_inspection.push_inbound.not_allowed": "当前成品检验单不可下推入库",
    "finished_goods_inspection.push_inbound.not_passed": "成品检验尚未合格或未通过审核，无法下推入库",
    "finished_goods_inspection.push_inbound.already_pushed": "合格数量已全部下推入库",
    "finished_goods_inspection.push_inbound.no_qualified": "合格数量为 0，无需下推入库",
    "finished_goods_inspection.push_inbound.no_work_order": "成品检验单未关联工单，无法下推入库",
    "finished_goods_inspection.push_inbound.no_remaining": "工单成品检验合格可入余量已用尽",
    "incoming_inspection.push_inbound.not_allowed": "当前来料检验单不可下推采购入库",
    "incoming_inspection.push_inbound.not_passed": "来料检验尚未合格或未通过审核，无法下推采购入库",
    "incoming_inspection.push_inbound.already_pushed": "合格数量已全部下推采购入库",
    "incoming_inspection.push_inbound.no_qualified": "合格数量为 0，无需下推采购入库",
    "incoming_inspection.push_inbound.no_purchase_order": "仅采购订单来源的来料检验可下推采购入库",
    "incoming_inspection.push_inbound.no_remaining": "采购订单可入余量已用尽",
    "warehouse.inbound.no_default_warehouse": "未解析到默认入库仓库，请指定仓库或维护物料/工单关联仓库",
    "finished_goods_inspection.pull_from_work_order.not_allowed": "当前状态的工单不可加载成品检验",
    "finished_goods_inspection.pull_from_work_order.no_product": "工单未关联产品物料，无法加载成品检验",
    "finished_goods_inspection.pull_from_work_order.no_inspection_required": "成品物料未配置成品检验，无需加载",
    "finished_goods_inspection.pull_from_work_order.already_pulled": "工单计划量对应的成品检验已全部加载，无可加载余量",
    "finished_goods_inspection.pull_from_work_order.no_remaining": "工单计划量对应的成品检验已全部加载，无可加载余量",
    "finished_goods_inspection.pull_from_work_order.quantity_invalid": "本次加载检验数量须大于 0",
    "finished_goods_inspection.pull_from_work_order.quantity_exceeded": "本次加载检验数量超过工单剩余可加载数量",
    "process_inspection.pull_from_work_order.not_allowed": "当前状态的工单不可加载过程检验",
    "process_inspection.pull_from_work_order.no_product": "工单未关联产品物料，无法加载过程检验",
    "process_inspection.pull_from_work_order.no_inspection_required": "工单工序均未配置过程检验，无需加载",
    "process_inspection.pull_from_work_order.no_lines": "工单无工序明细，无法加载过程检验",
    "process_inspection.pull_from_work_order.already_pulled": "该工序已有过程检验单（待检验或已检验），请在列表按工单号查找；仅待检验单删除后方可再次下推",
    "quality_inspection.update.not_pending": "只能更新待检验状态的检验单",
    "quality_inspection.update.not_editable": "已审核的检验单不可编辑，请先撤销审核",
    "quality_inspection.apply_plan.not_pending": "仅待检验状态可切换检验方案",
    "quality_inspection.apply_plan.invalid": "检验方案无效或与当前环节不匹配",
    "quality_inspection.delete.not_pending": "只能删除待检验状态的检验单",
    "oqc_inspection.conduct.not_pending": "只有待检验状态的出货检验单可执行检验",
    "oqc_inspection.conduct.approved_locked": "已审核的出货检验单不可执行检验，请先撤销审核",
    "oqc_inspection.apply_plan.not_pending": "仅待检验状态可切换检验方案",
    "oqc_inspection.apply_plan.invalid": "检验方案无效或与当前环节不匹配",
    "oqc_inspection.approve.not_pending": "出货检验单当前不可审核",
    "oqc_inspection.revoke_approval.not_approved": "仅已审核通过的出货检验单可撤销审核",
    "oqc_inspection.revoke_conduct.not_allowed": "当前状态不可撤回检验",
    "oqc_inspection.revoke_conduct.not_conducted": "出货检验单尚未执行检验，无需撤回",
    "oqc_inspection.revoke_conduct.need_revoke_approval": "请先撤销审核，再撤回检验",
    "oqc_inspection.revoke_conduct.has_downstream": "该出货检验单已有下游单据，请先处理后再撤回检验",
    "oqc_inspection.delete.not_pending": "仅待检验状态的出货检验单可删除",
    "oqc_inspection.pull_from_shipment_notice.not_allowed": "当前状态的发货通知单不可加载出货检验",
    "oqc_inspection.pull_from_shipment_notice.no_lines": "发货通知单无需要出货检验的明细",
    "oqc_inspection.pull_from_shipment_notice.already_pulled": "相关明细均已存在出货检验单，删除后可再次加载",
    "oqc_inspection.pull_from_sales_delivery.not_allowed": "当前状态的销售出库单不可加载出货检验",
    "oqc_inspection.pull_from_sales_delivery.no_lines": "销售出库单无需要出货检验的明细",
    "oqc_inspection.pull_from_sales_delivery.already_pulled": "相关明细均已存在出货检验单，删除后可再次加载",
    "eight_d_report.update.closed": "已关闭的 8D 报告不可编辑",
    "eight_d_report.delete.closed": "已关闭的 8D 报告不可删除",
    "eight_d_report.transition.closed": "已关闭的 8D 报告不可推进阶段",
    "eight_d_report.transition.no_next": "当前阶段不可推进",
    "eight_d_report.transition.stage_incomplete": "推进前需先完善当前阶段内容",
    "eight_d_report.close.already_closed": "8D 报告已关闭",
    "eight_d_report.close.not_at_final_stage": "仅 D8 总结阶段可关闭报告",
    "eight_d_report.close.stage_incomplete": "关闭前需先完善 D8 总结内容",
    "eight_d_report.transition.stage_not_approved": "推进前需牵头人确认当前阶段",
    "eight_d_report.transition.actions_not_verified": "推进前需验证当前阶段全部行动项",
    "nonconforming_ledger.update.closed": "已处理或已取消的台账不可更新处置",
    "nonconforming_ledger.revoke_disposition.not_processed": "仅已处理的台账可撤回处置",
    "nonconforming_ledger.revoke_disposition.has_downstream": "该台账已有退货/返工/报废/入库等下游单据，请先处理后撤回处置",
    "nonconforming_ledger.start_8d.closed": "已处理或已取消的台账不可发起 8D",
    "nonconforming_ledger.start_8d.already_linked": "该台账已关联 8D 报告",
    "after_sales_ticket.update.closed": "已关闭的售后服务工单不可编辑",
    "after_sales_ticket.close.already_closed": "售后服务工单已关闭",
    "after_sales_ticket.push_sales_return.not_allowed": "当前售后服务工单不可下推销售退货单",
    "after_sales_ticket.push_sales_return.closed": "已关闭的售后服务工单不可下推",
    "after_sales_ticket.push_sales_return.request_type": "仅退货或换货诉求可下推销售退货单",
    "after_sales_ticket.push_sales_return.no_sales_order": "请先关联销售订单后再下推销售退货单",
    "after_sales_ticket.push_sales_return.already_pushed": "该售后服务工单已下推销售退货单",
    "after_sales_ticket.push_sales_return.no_items": "售后服务工单无明细，无法下推销售退货单",
    "after_sales_ticket.push_sales_return.no_returnable": "关联销售订单当前无可退货数量",
    "after_sales_ticket.push_repair_order.not_allowed": "当前售后服务工单不可下推维修单",
    "after_sales_ticket.push_repair_order.closed": "已关闭的售后服务工单不可下推维修单",
    "after_sales_ticket.push_repair_order.request_type": "仅维修类型工单可下推维修单",
    "after_sales_ticket.push_repair_order.already_exists": "该售后服务工单已存在维修单",
    "after_sales_ticket.push_return_visit.not_allowed": "当前售后服务工单不可下推客户回访",
    "after_sales_ticket.push_return_visit.closed": "已关闭的售后服务工单不可下推客户回访",
    "after_sales_ticket.push_return_visit.already_exists": "该售后服务工单已存在客户回访",
    "repair_order.update.closed": "已关闭的维修单不可编辑",
    "repair_order.delete.closed": "已关闭的维修单不可删除",
    "repair_order.close.already_closed": "维修单已关闭",
    "repair_order.push.closed": "已关闭的维修单不可下推",
    "repair_order.push_dispatch.not_allowed": "当前维修单状态不可下推服务派工",
    "repair_order.push_dispatch.already_exists": "该维修单已存在未取消的服务派工",
    "repair_order.push_settlement.not_allowed": "当前维修单状态不可下推服务结算",
    "repair_order.push_settlement.not_ready": "请先完成派工后再下推服务结算",
    "repair_order.push_settlement.already_exists": "该维修单已存在服务结算",
    "repair_order.push_return_visit.not_allowed": "当前维修单状态不可下推客户回访",
    "repair_order.push_return_visit.already_exists": "该维修单已存在客户回访",
    "install_execution.update.closed": "已关闭的安装执行单不可编辑",
    "install_execution.delete.closed": "已关闭的安装执行单不可删除",
    "install_execution.close.already_closed": "安装执行单已关闭",
    "install_execution.assign_task.closed": "已关闭的安装执行单不可登记任务",
    "install_execution.advance_stage.closed": "已关闭的安装执行单不可推进阶段",
    "install_execution.advance_stage.no_pending": "所有安装阶段均已完成，无需推进",
    "install_execution.advance_stage.no_stages": "未配置安装阶段，无法推进",
    "install_execution.register_cost.closed": "已关闭的安装执行单不可登记费用",
    "install_execution.push.closed": "已关闭的安装执行单不可下推",
    "install_execution.push_dispatch.not_allowed": "当前安装执行单状态不可下推服务派工",
    "install_execution.push_dispatch.already_exists": "该安装执行单已存在未取消的服务派工",
    "install_execution.push_settlement.not_allowed": "当前安装执行单状态不可下推服务结算",
    "install_execution.push_settlement.not_ready": "请先派工或推进安装后再下推服务结算",
    "install_execution.push_settlement.already_exists": "该安装执行单已存在服务结算",
}
