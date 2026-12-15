"""业务附件上传：category 白名单 → 模块写权限（create / update 等），替代强依赖 system.file:create。"""

from __future__ import annotations

from typing import Final

# category → 满足其一即可上传（新建/编辑业务单据时均可传附件）
BUSINESS_FILE_UPLOAD_PERMISSIONS: Final[dict[str, tuple[str, ...]]] = {
    # kuaizhizao — 销售管理
    "customer_follow_up_attachments": (
        "kuaizhizao:customer-follow-up:create",
        "kuaizhizao:customer-follow-up:update",
    ),
    "sales_contract_attachments": (
        "kuaizhizao:sales-contract:create",
        "kuaizhizao:sales-contract:update",
    ),
    "sales_order_attachments": (
        "kuaizhizao:sales-order:create",
        "kuaizhizao:sales-order:update",
    ),
    "quotation_attachments": (
        "kuaizhizao:quotation:create",
        "kuaizhizao:quotation:update",
    ),
    "sales_forecast_attachments": (
        "kuaizhizao:sales-forecast:create",
        "kuaizhizao:sales-forecast:update",
    ),
    "sales_order_change_attachments": (
        "kuaizhizao:sales-order-change:create",
        "kuaizhizao:sales-order-change:update",
    ),
    "shipment_notice_attachments": (
        "kuaizhizao:shipment-notice:create",
        "kuaizhizao:shipment-notice:update",
    ),
    "sales_return_attachments": (
        "kuaizhizao:sales-return:create",
        "kuaizhizao:sales-return:update",
    ),
    # kuaizhizao — 采购管理
    "purchase_requisition_attachments": (
        "kuaizhizao:purchase-requisition:create",
        "kuaizhizao:purchase-requisition:update",
    ),
    "purchase_inquiry_attachments": (
        "kuaizhizao:purchase-inquiry:create",
        "kuaizhizao:purchase-inquiry:update",
    ),
    "purchase_order_attachments": (
        "kuaizhizao:purchase-order:create",
        "kuaizhizao:purchase-order:update",
    ),
    "purchase_order_change_attachments": (
        "kuaizhizao:purchase-order-change:create",
        "kuaizhizao:purchase-order-change:update",
    ),
    "receipt_notice_attachments": (
        "kuaizhizao:receipt-notice:create",
        "kuaizhizao:receipt-notice:update",
    ),
    "purchase_return_attachments": (
        "kuaizhizao:purchase-return:create",
        "kuaizhizao:purchase-return:update",
    ),
    "payment_application_attachments": (
        "kuaizhizao:payment-application:create",
        "kuaizhizao:payment-application:update",
    ),
    "purchase_arrival_delay_attachments": (
        "kuaizhizao:purchase-arrival-delay:create",
        "kuaizhizao:purchase-arrival-delay:update",
    ),
    # kuaizhizao — 计划管理
    "demand_attachments": (
        "kuaizhizao:plan-management-demand-management:create",
        "kuaizhizao:plan-management-demand-management:update",
    ),
    # kuaizhizao — 生产执行
    "work_order_attachments": (
        "kuaizhizao:work-order:create",
        "kuaizhizao:work-order:update",
    ),
    "rework_order_attachments": (
        "kuaizhizao:rework-order:create",
        "kuaizhizao:rework-order:update",
    ),
    "rework_order_inventory_plan": (
        "kuaizhizao:rework-order:create",
        "kuaizhizao:rework-order:update",
    ),
    "rework_order_inventory_summary": (
        "kuaizhizao:rework-order:create",
        "kuaizhizao:rework-order:update",
    ),
    "reporting_record_attachments": (
        "kuaizhizao:production-execution-reporting:create",
        "kuaizhizao:production-execution-reporting:update",
    ),
    "scrap_record_attachments": (
        "kuaizhizao:production-execution-reporting:create",
        "kuaizhizao:production-execution-reporting:update",
    ),
    "outsource_work_order_attachments": (
        "kuaizhizao:outsource-order:create",
        "kuaizhizao:outsource-order:update",
    ),
    "outsource_order_attachments": (
        "kuaizhizao:outsource-order:create",
        "kuaizhizao:outsource-order:update",
    ),
    "outsource_issue_attachments": (
        "kuaizhizao:outsource-issue:create",
        "kuaizhizao:outsource-issue:update",
    ),
    "packing_binding_attachments": (
        "kuaizhizao:production-execution-packing-binding:create",
        "kuaizhizao:production-execution-packing-binding:update",
    ),
    "install_execution_task_attachments": (
        "kuaizhizao:after-sales-install:assign",
        "kuaizhizao:after-sales-install:update",
    ),
    # kuaizhizao — 质量管理
    "incoming_inspection_attachments": (
        "kuaizhizao:quality-management-incoming-inspection:create",
        "kuaizhizao:quality-management-incoming-inspection:update",
        "kuaizhizao:quality-management-incoming-inspection:execute",
    ),
    "process_inspection_attachments": (
        "kuaizhizao:quality-management-process-inspection:create",
        "kuaizhizao:quality-management-process-inspection:update",
        "kuaizhizao:quality-management-process-inspection:execute",
    ),
    "finished_goods_inspection_attachments": (
        "kuaizhizao:quality-management-finished-goods-inspection:create",
        "kuaizhizao:quality-management-finished-goods-inspection:update",
        "kuaizhizao:quality-management-finished-goods-inspection:execute",
    ),
    "oqc_inspection_attachments": (
        "kuaizhizao:quality-management-oqc-inspection:create",
        "kuaizhizao:quality-management-oqc-inspection:update",
        "kuaizhizao:quality-management-oqc-inspection:execute",
    ),
    "nonconforming_ledger_attachments": (
        "kuaizhizao:quality-management-nonconforming-ledger:create",
        "kuaizhizao:quality-management-nonconforming-ledger:update",
    ),
    "quality_8d_report_attachments": (
        "kuaizhizao:quality-management-eight-d-reports:create",
        "kuaizhizao:quality-management-eight-d-reports:update",
    ),
    "inspection_plan_attachments": (
        "kuaizhizao:quality-management-inspection-plans:create",
        "kuaizhizao:quality-management-inspection-plans:update",
    ),
    "qms_system_document_attachments": (
        "kuaizhizao:quality-management-system-documents:create",
        "kuaizhizao:quality-management-system-documents:update",
    ),
    "qms_internal_audit_attachments": (
        "kuaizhizao:quality-management-internal-audits:create",
        "kuaizhizao:quality-management-internal-audits:update",
    ),
    "qms_management_review_attachments": (
        "kuaizhizao:quality-management-management-reviews:create",
        "kuaizhizao:quality-management-management-reviews:update",
    ),
    "fai_order_attachments": (
        "kuaizhizao:quality-management-fai-orders:create",
        "kuaizhizao:quality-management-fai-orders:update",
    ),
    "inspection_step_photos": (
        "kuaizhizao:quality-management-incoming-inspection:create",
        "kuaizhizao:quality-management-incoming-inspection:update",
        "kuaizhizao:quality-management-incoming-inspection:execute",
        "kuaizhizao:quality-management-process-inspection:create",
        "kuaizhizao:quality-management-process-inspection:update",
        "kuaizhizao:quality-management-process-inspection:execute",
        "kuaizhizao:quality-management-finished-goods-inspection:create",
        "kuaizhizao:quality-management-finished-goods-inspection:update",
        "kuaizhizao:quality-management-finished-goods-inspection:execute",
        "kuaizhizao:quality-management-oqc-inspection:create",
        "kuaizhizao:quality-management-oqc-inspection:update",
        "kuaizhizao:quality-management-oqc-inspection:execute",
        "kuaizhizao:quality-management-outsource-inspection:create",
        "kuaizhizao:quality-management-outsource-inspection:update",
        "kuaizhizao:quality-management-outsource-inspection:execute",
        "kuaizhizao:quality-management-quality-patrol:create",
        "kuaizhizao:quality-management-quality-patrol:update",
        "kuaizhizao:quality-management-quality-patrol:execute",
    ),
    # kuaizhizao — 设备管理
    "equipment_attachments": (
        "kuaizhizao:equipment-management-equipment:create",
        "kuaizhizao:equipment-management-equipment:update",
    ),
    "equipment_photo": (
        "kuaizhizao:equipment-management-equipment:create",
        "kuaizhizao:equipment-management-equipment:update",
    ),
    "equipment_calibration_attachments": (
        "kuaizhizao:equipment-management-equipment:create",
        "kuaizhizao:equipment-management-equipment:update",
    ),
    "equipment_acceptance_attachments": (
        "kuaizhizao:equipment-acceptance:create",
        "kuaizhizao:equipment-acceptance:update",
    ),
    "mold_attachments": (
        "kuaizhizao:equipment-management-molds:create",
        "kuaizhizao:equipment-management-molds:update",
    ),
    "tool_ledger_attachments": (
        "kuaizhizao:equipment-management-tool-ledger:create",
        "kuaizhizao:equipment-management-tool-ledger:update",
    ),
    "equipment_fault_attachments": (
        "kuaizhizao:equipment-fault:create",
        "kuaizhizao:equipment-fault:update",
    ),
    "equipment_repair_attachments": (
        "kuaizhizao:equipment-fault:create",
        "kuaizhizao:equipment-fault:update",
    ),
    "equipment_spot_check": (
        "kuaizhizao:equipment-spot-check:create",
        "kuaizhizao:equipment-spot-check:update",
        "kuaizhizao:equipment-spot-check:submit",
    ),
    "equipment_spot_check_line": (
        "kuaizhizao:equipment-spot-check:create",
        "kuaizhizao:equipment-spot-check:update",
        "kuaizhizao:equipment-spot-check:submit",
    ),
    "equipment_route_patrol_line": (
        "kuaizhizao:equipment-route-patrol:create",
        "kuaizhizao:equipment-route-patrol:update",
        "kuaizhizao:equipment-route-patrol:submit",
    ),
    "maintenance_plan_attachments": (
        "kuaizhizao:maintenance-plan:create",
        "kuaizhizao:maintenance-plan:update",
    ),
    "maintenance_execution_attachments": (
        "kuaizhizao:maintenance-plan:create",
        "kuaizhizao:maintenance-plan:update",
    ),
    "maintenance_execution_item": (
        "kuaizhizao:maintenance-plan:create",
        "kuaizhizao:maintenance-plan:update",
    ),
    "maintenance_reminder_attachments": (
        "kuaizhizao:maintenance-reminder:create",
        "kuaizhizao:maintenance-reminder:update",
    ),
    "equipment_status_attachments": (
        "kuaizhizao:equipment-status:create",
        "kuaizhizao:equipment-status:update",
    ),
    "mold_usage_attachments": (
        "kuaizhizao:mold-borrow:create",
        "kuaizhizao:mold-borrow:update",
    ),
    "mold_calibration_attachments": (
        "kuaizhizao:mold-calibration:create",
        "kuaizhizao:mold-calibration:update",
    ),
    "tool_usage_attachments": (
        "kuaizhizao:tool-usage:create",
        "kuaizhizao:tool-usage:update",
    ),
    "tool_maintenance_attachments": (
        "kuaizhizao:tool-maintenance:create",
        "kuaizhizao:tool-maintenance:update",
    ),
    "tool_calibration_attachments": (
        "kuaizhizao:tool-calibration:create",
        "kuaizhizao:tool-calibration:update",
    ),
    # kuaizhizao — 仓储管理
    "batching_order_attachments": (
        "kuaizhizao:warehouse-management-batching-center:create",
        "kuaizhizao:warehouse-management-batching-center:update",
    ),
    "purchase_receipt_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "outsource_material_return_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "outsource_material_receipt_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "outsource_product_return_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "outsource_settlement_attachments": (
        "kuaizhizao:outsource-settlement:create",
        "kuaizhizao:outsource-settlement:update",
    ),
    "production_return_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "finished_goods_receipt_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "semi_finished_goods_receipt_attachments": (
        "kuaizhizao:inbound:create",
        "kuaizhizao:inbound:update",
    ),
    "production_inbound_notice_attachments": (
        "kuaizhizao:production-inbound-notice:create",
        "kuaizhizao:production-inbound-notice:update",
    ),
    "other_inbound_attachments": (
        "kuaizhizao:other-inbound:create",
        "kuaizhizao:other-inbound:update",
    ),
    "material_return_attachments": (
        "kuaizhizao:material-return:create",
        "kuaizhizao:material-return:update",
    ),
    "customer_material_registration_attachments": (
        "kuaizhizao:warehouse-management-customer-material-registration:create",
        "kuaizhizao:warehouse-management-customer-material-registration:update",
    ),
    "sales_delivery_attachments": (
        "kuaizhizao:outbound:create",
        "kuaizhizao:outbound:update",
    ),
    "production_picking_attachments": (
        "kuaizhizao:outbound:create",
        "kuaizhizao:outbound:update",
    ),
    "other_outbound_attachments": (
        "kuaizhizao:other-outbound:create",
        "kuaizhizao:other-outbound:update",
    ),
    "material_borrow_attachments": (
        "kuaizhizao:material-borrow:create",
        "kuaizhizao:material-borrow:update",
    ),
    "delivery_notice_attachments": (
        "kuaizhizao:delivery-notice:create",
        "kuaizhizao:delivery-notice:update",
    ),
    "delivery_node_task_attachments": (
        "kuaizhizao:delivery-project:create",
        "kuaizhizao:delivery-project:update",
        "kuaizhizao:delivery-project:execute",
    ),
    "stocktaking_attachments": (
        "kuaizhizao:warehouse-management-stocktaking:create",
        "kuaizhizao:warehouse-management-stocktaking:update",
    ),
    "inventory_transfer_attachments": (
        "kuaizhizao:warehouse-management-inventory-transfer:create",
        "kuaizhizao:warehouse-management-inventory-transfer:update",
    ),
    "assembly_order_attachments": (
        "kuaizhizao:warehouse-management-assembly-orders:create",
        "kuaizhizao:warehouse-management-assembly-orders:update",
    ),
    "disassembly_order_attachments": (
        "kuaizhizao:warehouse-management-disassembly-orders:create",
        "kuaizhizao:warehouse-management-disassembly-orders:update",
    ),
    "inventory_alert_rule_attachments": (
        "kuaizhizao:warehouse-management-inventory-alert:create",
        "kuaizhizao:warehouse-management-inventory-alert:update",
    ),
    "barcode_mapping_rule_attachments": (
        "kuaizhizao:warehouse-management-barcode-mapping-rules:create",
        "kuaizhizao:warehouse-management-barcode-mapping-rules:update",
    ),
    # kuaicaiwu — 财务管理
    "receivable_attachments": (
        "kuaicaiwu:receivable:create",
        "kuaicaiwu:receivable:update",
    ),
    "receipt_attachments": (
        "kuaicaiwu:receipt:create",
        "kuaicaiwu:receipt:update",
    ),
    "payable_attachments": (
        "kuaicaiwu:payable:create",
        "kuaicaiwu:payable:update",
    ),
    "payment_attachments": (
        "kuaicaiwu:payment:create",
        "kuaicaiwu:payment:update",
    ),
    "sales_invoice_attachments": (
        "kuaicaiwu:sales-invoice:create",
        "kuaicaiwu:sales-invoice:update",
    ),
    "purchase_invoice_attachments": (
        "kuaicaiwu:purchase-invoice:create",
        "kuaicaiwu:purchase-invoice:update",
    ),
    "partner_statement_attachments": (
        "kuaicaiwu:partner-statement:create",
        "kuaicaiwu:partner-statement:update",
    ),
    "bank_account_attachments": (
        "kuaicaiwu:bank-account:create",
        "kuaicaiwu:bank-account:update",
    ),
    "gl_voucher_attachments": (
        "kuaicaiwu:gl:create",
        "kuaicaiwu:gl:update",
    ),
    "other_income_attachments": (
        "kuaicaiwu:other-income:create",
        "kuaicaiwu:other-income:update",
    ),
    "other_expense_attachments": (
        "kuaicaiwu:other-expense:create",
        "kuaicaiwu:other-expense:update",
        "kuaicaiwu:other-expense-application:create",
        "kuaicaiwu:other-expense-application:update",
    ),
    # kuaiplm — 项目文档 / 实验（与 PC 上传 category 一致）
    "product_firmware": (
        "kuaiplm:product-firmware:create",
        "kuaiplm:product-firmware:update",
    ),
    "production_file": (
        "kuaiplm:production-file:create",
        "kuaiplm:production-file:update",
    ),
    "rd_deliverable": (
        "kuaiplm:project:create",
        "kuaiplm:project:update",
    ),
    "sample_process": (
        "kuaiplm:sample-process:create",
        "kuaiplm:sample-process:update",
    ),
    "mold_sample_order": (
        "kuaiplm:mold-sample:create",
        "kuaiplm:mold-sample:update",
    ),
    "lab-report": (
        "kuaiplm:lab-request:create",
        "kuaiplm:lab-request:update",
    ),
    "lab-request-attachment": (
        "kuaiplm:lab-request:create",
        "kuaiplm:lab-request:update",
    ),
    # 主数据 / 个人头像 / 视觉模型（与 PC 上传 category 一致）
    "engineering_bom_attachments": (
        "master-data:process:engineering-bom:create",
        "master-data:process:engineering-bom:update",
    ),
    "material_images": (
        "master-data:material:create",
        "master-data:material:update",
    ),
    "partner_price_book_attachments": (
        "master-data:supply-chain:customer-price-book:create",
        "master-data:supply-chain:customer-price-book:update",
        "master-data:supply-chain:supplier-price-book:create",
        "master-data:supply-chain:supplier-price-book:update",
    ),
    "sop-node-attachment": (
        "master-data:process:sop:create",
        "master-data:process:sop:update",
    ),
    "sop_controlled_original": (
        "master-data:process:sop:create",
        "master-data:process:sop:update",
    ),
    "avatar": (
        "system:user-profile:update",
    ),
    "kuaivision-model": (
        "kuaivision:model:create",
        "kuaivision:model:update",
    ),
}

# app_code → 该应用自有的 category → 业务写权限码（定制应用在 extension_hooks 导入时登记）
_APP_BUSINESS_UPLOAD_PERMISSIONS: dict[str, dict[str, tuple[str, ...]]] = {}


def register_app_business_upload_permissions(
    app_code: str, permissions: dict[str, tuple[str, ...]]
) -> None:
    """登记某个应用自有的上传 category → 业务写权限码；与内核或其它应用的 category 重复即抛错。"""
    owner = (app_code or "").strip()
    if not owner:
        raise ValueError("上传业务访问登记必须提供 app_code")
    taken = set(BUSINESS_FILE_UPLOAD_PERMISSIONS)
    for other_app, other in _APP_BUSINESS_UPLOAD_PERMISSIONS.items():
        if other_app != owner:
            taken.update(other)
    registered: dict[str, tuple[str, ...]] = {}
    for raw_category, codes in permissions.items():
        category = str(raw_category or "").strip()
        if not category or not codes:
            raise ValueError(f"应用 {owner} 的上传 category 登记不完整: {raw_category!r}")
        if category in taken:
            raise ValueError(f"应用 {owner} 的上传 category 与已有登记重复: {category}")
        registered[category] = tuple(str(code).strip() for code in codes)
    _APP_BUSINESS_UPLOAD_PERMISSIONS[owner] = registered


def business_upload_permission_codes(category: str | None) -> list[str] | None:
    """返回 category 对应的业务写权限码；未登记则 None（须走 system.file:create）。"""
    from core.config.extension_hooks_loader import ensure_dedicated_runtime_hooks_loaded

    key = (category or "").strip()
    if not key:
        return None
    perms = BUSINESS_FILE_UPLOAD_PERMISSIONS.get(key)
    if not perms:
        ensure_dedicated_runtime_hooks_loaded()
        for app_permissions in _APP_BUSINESS_UPLOAD_PERMISSIONS.values():
            perms = app_permissions.get(key)
            if perms:
                break
    if not perms:
        return None
    return list(perms)
