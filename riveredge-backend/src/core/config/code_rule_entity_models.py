"""
编码规则 rule_code → ORM 实体映射（序号校准唯一真源之一）。

``ENTITY_MODEL_BY_RULE_CODE`` 只保存内核与通用应用的绑定；定制应用在自己的 extension_hooks
导入时经 ``register_app_code_rule_pages`` 登记，读取统一走 ``all_entity_model_by_rule_code``。
与编码规则页面中 ``auto_generate=True`` 的 ``rule_code`` 一一对应；
``code_rule_pages.build_rule_code_entity_for_seq_sync`` 启动时校验完整性并派生
``RULE_CODE_ENTITY_FOR_SEQ_SYNC``（含 ``seq_sync_code_field``，默认取页面 ``code_field``）。
"""

from typing import Dict, Optional, Tuple

from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

ENTITY_MODEL_BY_RULE_CODE: Dict[str, Tuple[str, str]] = {
    "ALERT_RULE_CODE": ("apps.kuaizhizao.models.inventory_alert", "InventoryAlertRule"),
    "ASSEMBLY_ORDER_CODE": ("apps.kuaizhizao.models.assembly_order", "AssemblyOrder"),
    "ASSEMBLY_TEMPLATE_CODE": ("apps.kuaizhizao.models.assembly_template", "AssemblyTemplate"),
    "BATCHING_ORDER_CODE": ("apps.kuaizhizao.models.batching_order", "BatchingOrder"),
    "COST_CALCULATION_CODE": ("apps.kuaicaiwu.models.cost_calculation", "CostCalculation"),
    "COST_RULE_CODE": ("apps.kuaicaiwu.models.cost_rule", "CostRule"),
    "CUSTOMER_MATERIAL_REGISTRATION_CODE": (
        "apps.kuaizhizao.models.customer_material_registration",
        "CustomerMaterialRegistration",
    ),
    "DEFECT_RECORD_CODE": ("apps.kuaizhizao.models.defect_record", "DefectRecord"),
    "DEFECT_TYPE_CODE": ("apps.master_data.models.process", "DefectType"),
    "DELIVERY_NOTICE_CODE": ("apps.kuaizhizao.models.delivery_notice", "DeliveryNotice"),
    "DELIVERY_PROJECT_CODE": ("apps.kuaizhizao.models.delivery_project", "DeliveryProject"),
    "DELIVERY_PROCESS_TEMPLATE_CODE": ("apps.kuaizhizao.models.delivery_project", "DeliveryProcessTemplate"),
    "DELIVERY_NODE_REPORT_CODE": ("apps.kuaizhizao.models.delivery_project", "DeliveryNodeReport"),
    "DELIVERY_ISSUE_CODE": ("apps.kuaizhizao.models.delivery_project", "DeliveryIssue"),
    "DEMAND_COMPUTATION_CODE": ("apps.kuaizhizao.models.demand_computation", "DemandComputation"),
    "DEMAND_PLAN_CODE": ("apps.kuaizhizao.models.demand", "Demand"),
    "DEPARTMENT_CODE": ("core.models.department", "Department"),
    "DISASSEMBLY_ORDER_CODE": ("apps.kuaizhizao.models.disassembly_order", "DisassemblyOrder"),
    "DRIVER_CODE": ("apps.kuaizhizao.models.logistics", "Driver"),
    "EIGHT_D_REPORT_CODE": ("apps.kuaizhizao.models.quality_8d_report", "Quality8DReport"),
    "QMS_SYSTEM_DOCUMENT_CODE": ("apps.kuaizhizao.models.qms_system_document", "QmsSystemDocument"),
    "QMS_INTERNAL_AUDIT_CODE": ("apps.kuaizhizao.models.qms_internal_audit", "QmsInternalAudit"),
    "QMS_CORRECTIVE_ACTION_CODE": (
        "apps.kuaizhizao.models.qms_corrective_action",
        "QmsCorrectiveAction",
    ),
    "QMS_QUALITY_OBJECTIVE_CODE": (
        "apps.kuaizhizao.models.qms_quality_objective",
        "QmsQualityObjective",
    ),
    "QMS_EXTERNAL_AUDIT_CODE": ("apps.kuaizhizao.models.qms_external_audit", "QmsExternalAudit"),
    "QMS_NONCONFORMITY_REPORT_CODE": (
        "apps.kuaizhizao.models.qms_nonconformity_report",
        "QmsNonconformityReport",
    ),
    "QMS_MANAGEMENT_REVIEW_CODE": ("apps.kuaizhizao.models.qms_management_review", "QmsManagementReview"),
    "FAI_ORDER_CODE": ("apps.kuaizhizao.models.fai_order", "FaiOrder"),
    "DRAWING_BALLOON_SHEET_CODE": (
        "apps.kuaizhizao.models.drawing_balloon_sheet",
        "DrawingBalloonSheet",
    ),
    "ENGINEERING_BOM_CODE": ("apps.master_data.models.material", "BOM"),
    "ENGINEERING_DRAWING_CODE": ("apps.master_data.models.drawing", "EngineeringDrawing"),
    "EQUIPMENT_CODE": ("apps.kuaizhizao.models.equipment", "Equipment"),
    "EQUIPMENT_ACCEPTANCE_CODE": (
        "apps.kuaizhizao.models.equipment_acceptance",
        "EquipmentAcceptance",
    ),
    "EQUIPMENT_INSPECTION_ITEM_CODE": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentInspectionItem",
    ),
    "EQUIPMENT_INSPECTION_SCHEME_CODE": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentInspectionScheme",
    ),
    "EQUIPMENT_MAINTENANCE_ITEM_CODE": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentMaintenanceItem",
    ),
    "EQUIPMENT_MAINTENANCE_SCHEME_CODE": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentMaintenanceScheme",
    ),
    "EQUIPMENT_PATROL_ROUTE_CODE": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentPatrolRoute",
    ),
    "MOLD_MAINTENANCE_ITEM_CODE": ("apps.kuaizhizao.models.mold_ops", "MoldMaintenanceItem"),
    "MOLD_MAINTENANCE_SCHEME_CODE": ("apps.kuaizhizao.models.mold_ops", "MoldMaintenanceScheme"),
    "MOLD_REPAIR_ITEM_CODE": ("apps.kuaizhizao.models.mold_ops", "MoldRepairItem"),
    "MOLD_REPAIR_SCHEME_CODE": ("apps.kuaizhizao.models.mold_ops", "MoldRepairScheme"),
    "TOOL_MAINTENANCE_ITEM_CODE": ("apps.kuaizhizao.models.tool_ops", "ToolMaintenanceItem"),
    "TOOL_MAINTENANCE_SCHEME_CODE": ("apps.kuaizhizao.models.tool_ops", "ToolMaintenanceScheme"),
    "TOOL_REPAIR_ITEM_CODE": ("apps.kuaizhizao.models.tool_ops", "ToolRepairItem"),
    "TOOL_REPAIR_SCHEME_CODE": ("apps.kuaizhizao.models.tool_ops", "ToolRepairScheme"),
    "EQUIPMENT_LINE_REBIND_CODE": (
        "apps.kuaizhizao.models.equipment_line_rebind",
        "EquipmentLineRebind",
    ),
    "equipment_spot_check_code": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentSpotCheck",
    ),
    "equipment_route_patrol_code": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentRoutePatrol",
    ),
    "equipment_fault_code": ("apps.kuaizhizao.models.equipment_fault", "EquipmentFault"),
    "equipment_repair_code": ("apps.kuaizhizao.models.equipment_fault", "EquipmentRepair"),
    "maintenance_plan_code": (
        "apps.kuaizhizao.models.maintenance_plan",
        "MaintenancePlan",
    ),
    "maintenance_execution_code": (
        "apps.kuaizhizao.models.maintenance_plan",
        "MaintenanceExecution",
    ),
    "equipment_scrap_application_code": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentScrapApplication",
    ),
    "equipment_transfer_application_code": (
        "apps.kuaizhizao.models.equipment_ops",
        "EquipmentTransferApplication",
    ),
    "mold_trial_code": ("apps.kuaizhizao.models.mold_ops", "MoldTrial"),
    "mold_borrow_code": ("apps.kuaizhizao.models.mold_ops", "MoldBorrow"),
    "mold_return_code": ("apps.kuaizhizao.models.mold_ops", "MoldReturn"),
    "mold_maintenance_code": ("apps.kuaizhizao.models.mold_ops", "MoldMaintenance"),
    "mold_repair_code": ("apps.kuaizhizao.models.mold_ops", "MoldRepair"),
    "mold_scrap_application_code": (
        "apps.kuaizhizao.models.mold_ops",
        "MoldScrapApplication",
    ),
    "tool_borrow_code": ("apps.kuaizhizao.models.tool_ops", "ToolBorrow"),
    "tool_return_code": ("apps.kuaizhizao.models.tool_ops", "ToolReturn"),
    "tool_maintenance_code": ("apps.kuaizhizao.models.tool_ops", "ToolMaintenance"),
    "tool_repair_code": ("apps.kuaizhizao.models.tool_ops", "ToolRepair"),
    "tool_calibration_code": ("apps.kuaizhizao.models.tool_ops", "ToolOpsCalibration"),
    "tool_scrap_application_code": (
        "apps.kuaizhizao.models.tool_ops",
        "ToolScrapApplication",
    ),
    "FINISHED_GOODS_INSPECTION_CODE": (
        "apps.kuaizhizao.models.finished_goods_inspection",
        "FinishedGoodsInspection",
    ),
    "FINISHED_GOODS_RECEIPT_CODE": (
        "apps.kuaizhizao.models.finished_goods_receipt",
        "FinishedGoodsReceipt",
    ),
    "FREIGHT_BILL_CODE": ("apps.kuaizhizao.models.logistics", "FreightBill"),
    "FREIGHT_ORDER_CODE": ("apps.kuaizhizao.models.logistics", "FreightOrder"),
    "INCOMING_INSPECTION_CODE": ("apps.kuaizhizao.models.incoming_inspection", "IncomingInspection"),
    "INSPECTION_PLAN_CODE": ("apps.kuaizhizao.models.inspection_plan", "InspectionPlan"),
    "QUALITY_INSPECTION_ITEM_CODE": (
        "apps.kuaizhizao.models.quality_inspection_item",
        "QualityInspectionItem",
    ),
    "INVENTORY_TRANSFER_CODE": ("apps.kuaizhizao.models.inventory_transfer", "InventoryTransfer"),
    "KUAIZHIZAO_SALES_CONTRACT": ("apps.kuaizhizao.models.sales_contract", "SalesContract"),
    "KUAIZHIZAO_SALES_CONTRACT_CHANGE": (
        "apps.kuaizhizao.models.sales_contract_change",
        "SalesContractChange",
    ),
    "LOGISTICS_CARRIER_CODE": ("apps.kuaizhizao.models.logistics", "LogisticsCarrier"),
    "MASTER_DATA_FACTORY_PLANT": ("apps.master_data.models.factory", "Plant"),
    "MASTER_DATA_FACTORY_PRODUCTION_LINE": ("apps.master_data.models.factory", "ProductionLine"),
    "MASTER_DATA_FACTORY_WORKSHOP": ("apps.master_data.models.factory", "Workshop"),
    "MASTER_DATA_FACTORY_WORKSTATION": ("apps.master_data.models.factory", "Workstation"),
    "MASTER_DATA_MATERIAL_GROUP": ("apps.master_data.models.material", "MaterialGroup"),
    "MASTER_DATA_WAREHOUSE_STORAGE_AREA": ("apps.master_data.models.warehouse", "StorageArea"),
    "MASTER_DATA_WAREHOUSE_STORAGE_LOCATION": (
        "apps.master_data.models.warehouse",
        "StorageLocation",
    ),
    "MASTER_DATA_WAREHOUSE_WAREHOUSE": ("apps.master_data.models.warehouse", "Warehouse"),
    "MATERIAL_BORROW_CODE": ("apps.kuaizhizao.models.material_borrow", "MaterialBorrow"),
    "MATERIAL_CALL_CODE": ("apps.kuaizhizao.models.material_call_request", "MaterialCallRequest"),
    "MATERIAL_CODE": ("apps.master_data.models.material", "Material"),
    "MATERIAL_RETURN_CODE": ("apps.kuaizhizao.models.material_return", "MaterialReturn"),
    "MOLD_CODE": ("apps.kuaizhizao.models.mold", "Mold"),
    "OPERATION_CODE": ("apps.master_data.models.process", "Operation"),
    "OQC_INSPECTION_CODE": ("apps.kuaizhizao.models.oqc_inspection", "OQCInspection"),
    "OTHER_INBOUND_CODE": ("apps.kuaizhizao.models.other_inbound", "OtherInbound"),
    "OTHER_OUTBOUND_CODE": ("apps.kuaizhizao.models.other_outbound", "OtherOutbound"),
    "OUTSOURCE_MATERIAL_RECEIPT_CODE": (
        "apps.kuaizhizao.models.outsource_work_order",
        "OutsourceMaterialReceipt",
    ),
    "OUTSOURCE_MATERIAL_RETURN_CODE": (
        "apps.kuaizhizao.models.outsource_work_order",
        "OutsourceMaterialReturn",
    ),
    "OUTSOURCE_INSPECTION_CODE": (
        "apps.kuaizhizao.models.outsource_inspection",
        "OutsourceInspection",
    ),
    "OUTSOURCE_ORDER_CODE": ("apps.kuaizhizao.models.outsource_order", "OutsourceOrder"),
    "OUTSOURCE_PRODUCT_RETURN_CODE": (
        "apps.kuaizhizao.models.outsource_work_order",
        "OutsourceProductReturn",
    ),
    "OUTSOURCE_WORK_ORDER_CODE": ("apps.kuaizhizao.models.outsource_work_order", "OutsourceWorkOrder"),
    "PARTNER_STATEMENT_CODE": (
        "apps.kuaizhizao.finance.models.partner_statement",
        "PartnerStatement",
    ),
    "PAYABLE_CODE": ("apps.kuaizhizao.finance.models.payable", "Payable"),
    "PAYMENT_APPLICATION_CODE": (
        "apps.kuaizhizao.models.payment_application",
        "PaymentApplication",
    ),
    "PAYMENT_CODE": ("apps.kuaizhizao.finance.models.payment", "Payment"),
    "PAYMENT_REFUND_CODE": ("apps.kuaizhizao.finance.models.payment", "Payment"),
    "FUND_TRANSFER_CODE": ("apps.kuaizhizao.finance.models.fund_transfer", "FundTransfer"),
    "POSITION_CODE": ("core.models.position", "Position"),
    "PROCESS_INSPECTION_CODE": ("apps.kuaizhizao.models.process_inspection", "ProcessInspection"),
    "PROCESS_ROUTE_CODE": ("apps.master_data.models.process", "ProcessRoute"),
    "PRODUCTION_PICKING_CODE": ("apps.kuaizhizao.models.production_picking", "ProductionPicking"),
    "PRODUCTION_RETURN_CODE": ("apps.kuaizhizao.models.production_return", "ProductionReturn"),
    "PURCHASE_INQUIRY_CODE": ("apps.kuaizhizao.models.purchase_inquiry", "PurchaseInquiry"),
    "PURCHASE_INVOICE_CODE": (
        "apps.kuaizhizao.finance.models.purchase_invoice",
        "PurchaseInvoice",
    ),
    "PURCHASE_ORDER_CHANGE_CODE": (
        "apps.kuaizhizao.models.purchase_order_change_order",
        "PurchaseOrderChangeOrder",
    ),
    "PURCHASE_ORDER_CODE": ("apps.kuaizhizao.models.purchase_order", "PurchaseOrder"),
    "PURCHASE_ARRIVAL_DELAY_CODE": (
        "apps.kuaizhizao.models.purchase_arrival_delay_report",
        "PurchaseArrivalDelayReport",
    ),
    "PURCHASE_RECEIPT_CODE": ("apps.kuaizhizao.models.purchase_receipt", "PurchaseReceipt"),
    "PURCHASE_REQUISITION_CODE": ("apps.kuaizhizao.models.purchase_requisition", "PurchaseRequisition"),
    "PURCHASE_RETURN_CODE": ("apps.kuaizhizao.models.purchase_return", "PurchaseReturn"),
    "QUOTATION_CODE": ("apps.kuaizhizao.models.quotation", "Quotation"),
    "RD_DESIGN_REVIEW_CODE": ("apps.kuaiplm.models.phase2", "RdDesignReview"),
    "RD_FMEA_CODE": ("apps.kuaiplm.models.phase2", "RdFmeaRecord"),
    "RD_PROJECT_CODE": ("apps.kuaiplm.models.rd_project", "RdProject"),
    "KUAI_PLM_PRODUCT_FIRMWARE_CODE": ("apps.kuaiplm.models.product_firmware", "ProductFirmware"),
    "KUAI_PLM_PRODUCTION_FILE_CODE": ("apps.kuaiplm.models.production_file", "ProductionFile"),
    "KUAI_PLM_TRIAL_FLOW_CODE": ("apps.kuaiplm.models.trial_flow", "TrialFlow"),
    "KUAI_PLM_LAB_REQUEST_CODE": ("apps.kuaiplm.models.lab_request", "LabRequest"),
    "KUAI_PLM_LAB_JUDGMENT_RULE_CODE": (
        "apps.kuaiplm.models.lab_judgment_rule",
        "LabJudgmentRule",
    ),
    "KUAI_PLM_ANNUAL_LAB_PLAN_CODE": (
        "apps.kuaiplm.models.annual_lab_plan",
        "AnnualLabPlan",
    ),
    "KUAI_PLM_ECN_CODE": ("apps.kuaiplm.models.engineering_change", "EngineeringChange"),
    "KUAI_PLM_SAMPLE_PROCESS_CODE": ("apps.kuaiplm.models.sample_process", "SampleProcessApplication"),
    "KUAI_PLM_MATERIAL_REVIEW_CODE": ("apps.kuaiplm.models.material_review", "MaterialReview"),
    "KUAI_PLM_BOM_COLLAB_CODE": ("apps.kuaiplm.models.bom_collaboration", "BomCollaboration"),
    "KUAI_PLM_PROJECT_PROPOSAL_CODE": ("apps.kuaiplm.models.project_proposal", "ProjectProposal"),
    "KUAI_PLM_MOLD_SAMPLE_CODE": ("apps.kuaiplm.models.mold_sample_order", "MoldSampleOrder"),
    "KUAI_PLM_PROTOTYPE_BUILD_SHEET_CODE": (
        "apps.kuaiplm.models.prototype_build_sheet",
        "PrototypeBuildSheet",
    ),
    "RD_REQUIREMENT_CODE": ("apps.kuaiplm.models.phase2", "RdRequirement"),
    "OTHER_INCOME_CODE": ("apps.kuaizhizao.models.other_voucher", "OtherIncome"),
    "OTHER_EXPENSE_CODE": ("apps.kuaizhizao.models.other_voucher", "OtherExpense"),
    "OTHER_EXPENSE_APPLICATION_CODE": (
        "apps.kuaizhizao.models.other_expense_application",
        "OtherExpenseApplication",
    ),
    "RECEIPT_CODE": ("apps.kuaizhizao.finance.models.receipt", "Receipt"),
    "RECEIPT_NOTICE_CODE": ("apps.kuaizhizao.models.receipt_notice", "ReceiptNotice"),
    "RECEIPT_REFUND_CODE": ("apps.kuaizhizao.finance.models.receipt", "Receipt"),
    "RECEIVABLE_CODE": ("apps.kuaizhizao.finance.models.receivable", "Receivable"),
    "REWORK_ORDER_CODE": ("apps.kuaizhizao.models.rework_order", "ReworkOrder"),
    "REWORK_POSITION_PLAN_TEMPLATE_CODE": (
        "apps.kuaizhizao.models.rework_position_plan_template",
        "ReworkPositionPlanTemplate",
    ),
    "PRODUCTION_DAILY_TEMPLATE_CODE": (
        "apps.kuaizhizao.models.production_daily",
        "ProductionDailyTemplate",
    ),
    "PRODUCTION_DAILY_REPORT_CODE": (
        "apps.kuaizhizao.models.production_daily",
        "ProductionDailyReport",
    ),
    "PRODUCTION_INBOUND_NOTICE_CODE": (
        "apps.kuaizhizao.models.production_inbound_notice",
        "ProductionInboundNotice",
    ),
    "LABEL_MODEL_CONFIG_CODE": (
        "apps.kuaizhizao.models.label_station",
        "LabelModelConfig",
    ),
    "LABEL_STATION_CODE": (
        "apps.kuaizhizao.models.label_station",
        "LabelStation",
    ),
    "LABEL_STATION_BOX_CODE": (
        "apps.kuaizhizao.models.label_station",
        "LabelOuterBox",
    ),
    "INDUSTRY_PACKING_BOX": (
        "apps.kuaizhizao.models.packing_binding",
        "PackingBinding",
    ),
    "LABEL_STATION_JOB_CODE": (
        "apps.kuaizhizao.models.label_station",
        "LabelOuterBox",
    ),
    "QUALITY_COMPLAINT_CODE": ("apps.kuaizhizao.models.quality_complaint", "QualityComplaint"),
    "QUALITY_COMPLAINT_IQC_CODE": ("apps.kuaizhizao.models.quality_complaint", "QualityComplaint"),
    "QUALITY_COMPLAINT_LINE_CODE": ("apps.kuaizhizao.models.quality_complaint", "QualityComplaint"),
    "QUALITY_COMPLAINT_PQC_CODE": ("apps.kuaizhizao.models.quality_complaint", "QualityComplaint"),
    "QUALITY_COMPLAINT_OQC_CODE": ("apps.kuaizhizao.models.quality_complaint", "QualityComplaint"),
    "QUALITY_COMPLAINT_CUSTOMER_CODE": ("apps.kuaizhizao.models.quality_complaint", "QualityComplaint"),
    "QUALITY_PATROL_CODE": ("apps.kuaizhizao.models.quality_patrol", "QualityPatrol"),
    "SUPPLIER_EVALUATION_CODE": (
        "apps.kuaizhizao.models.supplier_evaluation",
        "SupplierEvaluation",
    ),
    "SUPPLIER_EVAL_TEMPLATE_CODE": (
        "apps.kuaizhizao.models.supplier_evaluation",
        "SupplierEvalTemplate",
    ),
    "SUPPLIER_EVAL_PLAN_CODE": (
        "apps.kuaizhizao.models.supplier_evaluation",
        "SupplierEvalPlan",
    ),
    "ROLE_CODE": ("core.models.role", "Role"),
    "SALES_DELIVERY_CODE": ("apps.kuaizhizao.models.sales_delivery", "SalesDelivery"),
    "SALES_FORECAST_CODE": ("apps.kuaizhizao.models.sales_forecast", "SalesForecast"),
    "SALES_REVIEW_CODE": ("apps.kuaizhizao.models.sales_review", "SalesReview"),
    "SALES_INVOICE_CODE": ("apps.kuaizhizao.finance.models.invoice", "Invoice"),
    "SALES_ORDER_CHANGE_CODE": ("apps.kuaizhizao.models.sales_order_change_order", "SalesOrderChangeOrder"),
    "SALES_ORDER_CODE": ("apps.kuaizhizao.models.sales_order", "SalesOrder"),
    "SALES_RETURN_CODE": ("apps.kuaizhizao.models.sales_return", "SalesReturn"),
    "SCRAP_RECORD_CODE": ("apps.kuaizhizao.models.scrap_record", "ScrapRecord"),
    "SEMI_FINISHED_GOODS_RECEIPT_CODE": (
        "apps.kuaizhizao.models.semi_finished_goods_receipt",
        "SemiFinishedGoodsReceipt",
    ),
    "SETTLEMENT_CODE": ("apps.kuaizhizao.finance.models.settlement", "SettlementRecord"),
    "SHIPMENT_NOTICE_CODE": ("apps.kuaizhizao.models.shipment_notice", "ShipmentNotice"),
    "SOP_CODE": ("apps.master_data.models.process", "SOP"),
    "STOCKTAKING_CODE": ("apps.kuaizhizao.models.stocktaking", "Stocktaking"),
    "TOOL_CODE": ("apps.kuaizhizao.models.tool", "Tool"),
    "WORK_CENTER_CODE": ("apps.master_data.models.factory", "WorkCenter"),
    "WORK_GROUP_CODE": ("apps.master_data.models.factory", "WorkGroup"),
    "WORK_ORDER_CODE": ("apps.kuaizhizao.models.work_order", "WorkOrder"),
    "customer": ("apps.master_data.models.customer", "Customer"),
    "supplier": ("apps.master_data.models.supplier", "Supplier"),
}


# app_code → 该应用自有的 rule_code → ORM 实体
_APP_ENTITY_MODELS_BY_APP: Dict[str, Dict[str, Tuple[str, str]]] = {}


def validate_app_code_rule_entity_models(
    app_code: str, mapping: Dict[str, Tuple[str, str]]
) -> Dict[str, Tuple[str, str]]:
    """校验并归一某个应用自有的实体绑定；与内核或其它应用的 rule_code 重复即抛错。"""
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("编码规则实体登记必须提供 app_code")
    normalized: Dict[str, Tuple[str, str]] = {}
    for raw_rule_code, raw_binding in mapping.items():
        rule_code = str(raw_rule_code or "").strip()
        module_path, class_name = raw_binding
        if not rule_code or not module_path or not class_name:
            raise ValueError(f"应用 {owner} 的编码规则实体绑定不完整: {raw_rule_code!r}")
        if rule_code in ENTITY_MODEL_BY_RULE_CODE:
            raise ValueError(f"应用 {owner} 的 rule_code 与内核重复: {rule_code}")
        for other_app, other_models in _APP_ENTITY_MODELS_BY_APP.items():
            if other_app != owner and rule_code in other_models:
                raise ValueError(f"应用 {owner} 的 rule_code 与应用 {other_app} 重复: {rule_code}")
        normalized[rule_code] = (str(module_path), str(class_name))
    return normalized


def store_app_entity_models(app_code: str, normalized: Dict[str, Tuple[str, str]]) -> None:
    """保存已校验的实体绑定；供 code_rule_pages.register_app_code_rule_pages 在一致性预检通过后提交。"""
    _APP_ENTITY_MODELS_BY_APP[app_code] = normalized


def register_app_code_rule_entity_models(
    app_code: str, mapping: Dict[str, Tuple[str, str]]
) -> None:
    """登记某个应用自有的 rule_code → ORM 实体；同一应用重复登记时整体替换。"""
    owner = (app_code or "").strip()
    store_app_entity_models(owner, validate_app_code_rule_entity_models(owner, mapping))


def merged_entity_models(exclude_app: Optional[str] = None) -> Dict[str, Tuple[str, str]]:
    """内核 + 已登记应用的 rule_code → ORM 实体（不触发钩子加载；登记流程里做一致性预检时使用）。

    exclude_app：某个应用重新登记时，预检要排除它上一次的登记。
    """
    merged: Dict[str, Tuple[str, str]] = dict(ENTITY_MODEL_BY_RULE_CODE)
    for app_code, app_models in _APP_ENTITY_MODELS_BY_APP.items():
        if app_code != exclude_app:
            merged.update(app_models)
    return merged


def all_entity_model_by_rule_code() -> Dict[str, Tuple[str, str]]:
    """内核 + 已登记应用的 rule_code → ORM 实体（每次返回新字典，调用方只读）。"""
    ensure_dedicated_runtime_hooks_loaded()
    return merged_entity_models()


def entity_model_for_rule_code(rule_code: str) -> Optional[Tuple[str, str]]:
    return all_entity_model_by_rule_code().get((rule_code or "").strip())
