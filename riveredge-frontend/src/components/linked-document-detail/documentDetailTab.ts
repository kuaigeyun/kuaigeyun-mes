import type { NavigateFunction } from 'react-router-dom';
import { normalizeLinkedDocumentType } from '../../apps/kuaizhizao/utils/linkedDocumentDetail';

export const SALES_ORDER_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-orders';

export function salesOrderDetailPath(id: number): string {
  return `${SALES_ORDER_LIST_PATH}/${id}`;
}

export function salesOrderEditPath(id: number): string {
  return `${SALES_ORDER_LIST_PATH}/${id}/edit`;
}

export const SALES_FORECAST_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-forecasts';

export function salesForecastDetailPath(id: number): string {
  return `${SALES_FORECAST_LIST_PATH}/${id}`;
}

export function salesForecastEditPath(id: number): string {
  return `${SALES_FORECAST_LIST_PATH}/${id}/edit`;
}

export const SALES_REVIEW_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-reviews';

export function salesReviewDetailPath(id: number): string {
  return `${SALES_REVIEW_LIST_PATH}/${id}`;
}

export function salesReviewEditPath(id: number): string {
  return `${SALES_REVIEW_LIST_PATH}/${id}/edit`;
}

export const QUOTATION_LIST_PATH = '/apps/kuaizhizao/sales-management/quotations';

export function quotationDetailPath(id: number): string {
  return `${QUOTATION_LIST_PATH}/${id}`;
}

export function quotationEditPath(id: number): string {
  return `${QUOTATION_LIST_PATH}/${id}/edit`;
}

export const SALES_ORDER_CHANGE_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-order-changes';

export function salesOrderChangeDetailPath(id: number): string {
  return `${SALES_ORDER_CHANGE_LIST_PATH}/${id}`;
}

export function salesOrderChangeEditPath(id: number): string {
  return `${SALES_ORDER_CHANGE_LIST_PATH}/${id}/edit`;
}

export const SALES_CONTRACT_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-contracts';

export function salesContractDetailPath(id: number): string {
  return `${SALES_CONTRACT_LIST_PATH}/${id}`;
}

export function salesContractEditPath(id: number): string {
  return `${SALES_CONTRACT_LIST_PATH}/${id}/edit`;
}

export const SHIPMENT_NOTICE_LIST_PATH = '/apps/kuaizhizao/sales-management/shipment-notices';

export function shipmentNoticeDetailPath(id: number): string {
  return `${SHIPMENT_NOTICE_LIST_PATH}/${id}`;
}

export function shipmentNoticeEditPath(id: number): string {
  return `${SHIPMENT_NOTICE_LIST_PATH}/${id}/edit`;
}

export const SALES_RETURN_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-returns';

export function salesReturnDetailPath(id: number): string {
  return `${SALES_RETURN_LIST_PATH}/${id}`;
}

export function salesReturnEditPath(id: number): string {
  return `${SALES_RETURN_LIST_PATH}/${id}/edit`;
}

export const PURCHASE_ORDER_LIST_PATH = '/apps/kuaizhizao/purchase-management/purchase-orders';

export function purchaseOrderDetailPath(id: number): string {
  return `${PURCHASE_ORDER_LIST_PATH}/${id}`;
}

export function purchaseOrderEditPath(id: number): string {
  return `${PURCHASE_ORDER_LIST_PATH}/${id}/edit`;
}

export const PURCHASE_REQUISITION_LIST_PATH = '/apps/kuaizhizao/purchase-management/purchase-requisitions';

export function purchaseRequisitionDetailPath(id: number): string {
  return `${PURCHASE_REQUISITION_LIST_PATH}/${id}`;
}

export function purchaseRequisitionEditPath(id: number): string {
  return `${PURCHASE_REQUISITION_LIST_PATH}/${id}/edit`;
}

export const PURCHASE_INQUIRY_LIST_PATH = '/apps/kuaizhizao/purchase-management/purchase-inquiries';

export function purchaseInquiryDetailPath(id: number): string {
  return `${PURCHASE_INQUIRY_LIST_PATH}/${id}`;
}

export function purchaseInquiryEditPath(id: number): string {
  return `${PURCHASE_INQUIRY_LIST_PATH}/${id}/edit`;
}

export const PURCHASE_ORDER_CHANGE_LIST_PATH = '/apps/kuaizhizao/purchase-management/purchase-order-changes';

export function purchaseOrderChangeDetailPath(id: number): string {
  return `${PURCHASE_ORDER_CHANGE_LIST_PATH}/${id}`;
}

export function purchaseOrderChangeEditPath(id: number): string {
  return `${PURCHASE_ORDER_CHANGE_LIST_PATH}/${id}/edit`;
}

export const PAYMENT_APPLICATION_LIST_PATH = '/apps/kuaizhizao/purchase-management/payment-applications';

export function paymentApplicationDetailPath(id: number): string {
  return `${PAYMENT_APPLICATION_LIST_PATH}/${id}`;
}

export function paymentApplicationEditPath(id: number): string {
  return `${PAYMENT_APPLICATION_LIST_PATH}/${id}/edit`;
}

export const RECEIPT_NOTICE_LIST_PATH = '/apps/kuaizhizao/purchase-management/receipt-notices';

export function receiptNoticeDetailPath(id: number): string {
  return `${RECEIPT_NOTICE_LIST_PATH}/${id}`;
}

export function receiptNoticeEditPath(id: number): string {
  return `${RECEIPT_NOTICE_LIST_PATH}/${id}/edit`;
}

export const PURCHASE_RETURN_LIST_PATH = '/apps/kuaizhizao/purchase-management/purchase-returns';

export function purchaseReturnDetailPath(id: number): string {
  return `${PURCHASE_RETURN_LIST_PATH}/${id}`;
}

export function purchaseReturnEditPath(id: number): string {
  return `${PURCHASE_RETURN_LIST_PATH}/${id}/edit`;
}

export const OTHER_INBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/other-inbound';

export function otherInboundDetailPath(id: number): string {
  return `${OTHER_INBOUND_LIST_PATH}/${id}`;
}

export function otherInboundEditPath(id: number): string {
  return `${OTHER_INBOUND_LIST_PATH}/${id}/edit`;
}

export const OTHER_OUTBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/other-outbound';

export function otherOutboundDetailPath(id: number): string {
  return `${OTHER_OUTBOUND_LIST_PATH}/${id}`;
}

export function otherOutboundEditPath(id: number): string {
  return `${OTHER_OUTBOUND_LIST_PATH}/${id}/edit`;
}

export const MATERIAL_BORROW_LIST_PATH = '/apps/kuaizhizao/warehouse-management/material-borrows';

export function materialBorrowDetailPath(id: number): string {
  return `${MATERIAL_BORROW_LIST_PATH}/${id}`;
}

export function materialBorrowEditPath(id: number): string {
  return `${MATERIAL_BORROW_LIST_PATH}/${id}/edit`;
}

export const MATERIAL_RETURN_LIST_PATH = '/apps/kuaizhizao/warehouse-management/material-returns';

export function materialReturnDetailPath(id: number): string {
  return `${MATERIAL_RETURN_LIST_PATH}/${id}`;
}

export function materialReturnEditPath(id: number): string {
  return `${MATERIAL_RETURN_LIST_PATH}/${id}/edit`;
}

export const STOCKTAKING_LIST_PATH = '/apps/kuaizhizao/warehouse-management/stocktaking';

export function stocktakingDetailPath(id: number): string {
  return `${STOCKTAKING_LIST_PATH}/${id}`;
}

export const INVENTORY_TRANSFER_LIST_PATH = '/apps/kuaizhizao/warehouse-management/inventory-transfer';

export function inventoryTransferDetailPath(id: number): string {
  return `${INVENTORY_TRANSFER_LIST_PATH}/${id}`;
}

export function inventoryTransferEditPath(id: number): string {
  return `${INVENTORY_TRANSFER_LIST_PATH}/${id}/edit`;
}

export const CUSTOMER_MATERIAL_REGISTRATION_LIST_PATH =
  '/apps/kuaizhizao/warehouse-management/customer-material-registration';

export function customerMaterialRegistrationDetailPath(id: number): string {
  return `${CUSTOMER_MATERIAL_REGISTRATION_LIST_PATH}/${id}`;
}

export const DELIVERY_NOTE_LIST_PATH = '/apps/kuaizhizao/warehouse-management/delivery-notes';

export function deliveryNoteDetailPath(id: number): string {
  return `${DELIVERY_NOTE_LIST_PATH}/${id}`;
}

export function deliveryNoteEditPath(id: number): string {
  return `${DELIVERY_NOTE_LIST_PATH}/${id}/edit`;
}

export const ASSEMBLY_ORDER_LIST_PATH = '/apps/kuaizhizao/warehouse-management/assembly-orders';

export function assemblyOrderDetailPath(id: number): string {
  return `${ASSEMBLY_ORDER_LIST_PATH}/${id}`;
}

export function assemblyOrderEditPath(id: number): string {
  return `${ASSEMBLY_ORDER_LIST_PATH}/${id}/edit`;
}

export const DISASSEMBLY_ORDER_LIST_PATH = '/apps/kuaizhizao/warehouse-management/disassembly-orders';

export function disassemblyOrderDetailPath(id: number): string {
  return `${DISASSEMBLY_ORDER_LIST_PATH}/${id}`;
}

export function disassemblyOrderEditPath(id: number): string {
  return `${DISASSEMBLY_ORDER_LIST_PATH}/${id}/edit`;
}

export const INBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/inbound';

export function inboundHubDetailPath(receiptType: string, id: number): string {
  return `${INBOUND_LIST_PATH}/detail/${encodeURIComponent(receiptType)}/${id}`;
}

export const OUTBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/outbound';

export function outboundHubDetailPath(outboundType: string, id: number): string {
  return `${OUTBOUND_LIST_PATH}/detail/${encodeURIComponent(outboundType)}/${id}`;
}

export function purchaseReceiptDetailPath(id: number): string {
  return inboundHubDetailPath('purchase', id);
}

export function finishedGoodsReceiptDetailPath(id: number): string {
  return inboundHubDetailPath('finished_goods', id);
}

export function semiFinishedGoodsReceiptDetailPath(id: number): string {
  return inboundHubDetailPath('semi_finished_goods', id);
}

export function productionReturnDetailPath(id: number): string {
  return inboundHubDetailPath('production_return', id);
}

export function salesDeliveryDetailPath(id: number): string {
  return outboundHubDetailPath('sales_delivery', id);
}

export function productionPickingDetailPath(id: number): string {
  return outboundHubDetailPath('production_picking', id);
}

export const OUTSOURCE_ORDER_LIST_PATH = '/apps/kuaizhizao/outsource-management/outsource-orders';

export function outsourceOrderDetailPath(id: number): string {
  return `${OUTSOURCE_ORDER_LIST_PATH}/${id}`;
}

export function outsourceOrderEditPath(id: number): string {
  return `${OUTSOURCE_ORDER_LIST_PATH}/${id}/edit`;
}

export const OUTSOURCE_WORK_ORDER_LIST_PATH = '/apps/kuaizhizao/outsource-management/outsource-work-orders';

export function outsourceWorkOrderDetailPath(id: number): string {
  return `${OUTSOURCE_WORK_ORDER_LIST_PATH}/${id}`;
}

export function outsourceWorkOrderEditPath(id: number): string {
  return `${OUTSOURCE_WORK_ORDER_LIST_PATH}/${id}/edit`;
}

export const OUTSOURCE_SETTLEMENT_LIST_PATH = '/apps/kuaizhizao/outsource-management/settlements';

export function outsourceSettlementDetailPath(id: number): string {
  return `${OUTSOURCE_SETTLEMENT_LIST_PATH}/${id}`;
}

export function outsourceSettlementEditPath(id: number): string {
  return `${OUTSOURCE_SETTLEMENT_LIST_PATH}/${id}/edit`;
}

export const WORK_ORDER_LIST_PATH = '/apps/kuaizhizao/production-execution/work-orders';

export function workOrderDetailPath(id: number): string {
  return `${WORK_ORDER_LIST_PATH}/${id}`;
}

export function workOrderEditPath(id: number): string {
  return `${WORK_ORDER_LIST_PATH}/${id}/edit`;
}

export const REPORTING_LIST_PATH = '/apps/kuaizhizao/production-execution/reporting';

export function reportingDetailPath(id: number): string {
  return `${REPORTING_LIST_PATH}/${id}`;
}

export const REWORK_ORDER_LIST_PATH = '/apps/kuaizhizao/production-execution/rework-orders';

export function reworkOrderDetailPath(id: number): string {
  return `${REWORK_ORDER_LIST_PATH}/${id}`;
}

export function reworkOrderEditPath(id: number): string {
  return `${REWORK_ORDER_LIST_PATH}/${id}/edit`;
}

export const PACKING_BINDING_LIST_PATH = '/apps/kuaizhizao/production-execution/packing-binding';

export function packingBindingDetailPath(id: number): string {
  return `${PACKING_BINDING_LIST_PATH}/${id}`;
}

export function packingBindingEditPath(id: number): string {
  return `${PACKING_BINDING_LIST_PATH}/${id}/edit`;
}

export const PRODUCTION_INBOUND_NOTICE_LIST_PATH =
  '/apps/kuaizhizao/production-execution/production-inbound-notices';

export function productionInboundNoticeDetailPath(id: number): string {
  return `${PRODUCTION_INBOUND_NOTICE_LIST_PATH}/${id}`;
}

export function productionInboundNoticeEditPath(id: number): string {
  return `${PRODUCTION_INBOUND_NOTICE_LIST_PATH}/${id}/edit`;
}

export const INCOMING_INSPECTION_LIST_PATH = '/apps/kuaizhizao/quality-management/incoming-inspection';
export function incomingInspectionDetailPath(id: number): string {
  return `${INCOMING_INSPECTION_LIST_PATH}/${id}`;
}

export const PROCESS_INSPECTION_LIST_PATH = '/apps/kuaizhizao/quality-management/process-inspection';
export function processInspectionDetailPath(id: number): string {
  return `${PROCESS_INSPECTION_LIST_PATH}/${id}`;
}

export const FINISHED_GOODS_INSPECTION_LIST_PATH =
  '/apps/kuaizhizao/quality-management/finished-goods-inspection';
export function finishedGoodsInspectionDetailPath(id: number): string {
  return `${FINISHED_GOODS_INSPECTION_LIST_PATH}/${id}`;
}

export const OQC_INSPECTION_LIST_PATH = '/apps/kuaizhizao/quality-management/oqc-inspection';
export function oqcInspectionDetailPath(id: number): string {
  return `${OQC_INSPECTION_LIST_PATH}/${id}`;
}

export const OUTSOURCE_INSPECTION_LIST_PATH = '/apps/kuaizhizao/quality-management/outsource-inspection';
export function outsourceInspectionDetailPath(id: number): string {
  return `${OUTSOURCE_INSPECTION_LIST_PATH}/${id}`;
}

export const QUALITY_PATROL_LIST_PATH = '/apps/kuaizhizao/quality-management/quality-patrol';
export function qualityPatrolDetailPath(id: number): string {
  return `${QUALITY_PATROL_LIST_PATH}/${id}`;
}

export const FAI_ORDER_LIST_PATH = '/apps/kuaizhizao/quality-management/fai-orders';
export function faiOrderDetailPath(id: number): string {
  return `${FAI_ORDER_LIST_PATH}/${id}`;
}

export const INSPECTION_PLAN_LIST_PATH = '/apps/kuaizhizao/quality-management/inspection-plans';
export function inspectionPlanDetailPath(id: number): string {
  return `${INSPECTION_PLAN_LIST_PATH}/${id}`;
}

export const QUALITY_COMPLAINT_LIST_PATH = '/apps/kuaizhizao/quality-management/quality-complaints';
export function qualityComplaintDetailPath(id: number): string {
  return `${QUALITY_COMPLAINT_LIST_PATH}/${id}`;
}

export const SYSTEM_DOCUMENT_LIST_PATH = '/apps/kuaizhizao/quality-management/system-documents';
export function systemDocumentDetailPath(id: number): string {
  return `${SYSTEM_DOCUMENT_LIST_PATH}/${id}`;
}

export const SUPPLIER_EVALUATION_LIST_PATH = '/apps/kuaizhizao/quality-management/supplier-evaluations';
export function supplierEvaluationDetailPath(id: number): string {
  return `${SUPPLIER_EVALUATION_LIST_PATH}/evaluations/${id}`;
}
export function supplierEvalEnvDocDetailPath(id: number): string {
  return `${SUPPLIER_EVALUATION_LIST_PATH}/env-documents/${id}`;
}
export function supplierEvalPlanDetailPath(id: number): string {
  return `${SUPPLIER_EVALUATION_LIST_PATH}/evaluation-plans/${id}`;
}
export function supplierEvalTemplateDetailPath(id: number): string {
  return `${SUPPLIER_EVALUATION_LIST_PATH}/templates/${id}`;
}

export const INTERNAL_AUDIT_LIST_PATH = '/apps/kuaizhizao/quality-management/internal-audits';
export function internalAuditDetailPath(id: number): string {
  return `${INTERNAL_AUDIT_LIST_PATH}/${id}`;
}

export const EXTERNAL_AUDIT_LIST_PATH = '/apps/kuaizhizao/quality-management/external-audits';
export function externalAuditDetailPath(id: number): string {
  return `${EXTERNAL_AUDIT_LIST_PATH}/${id}`;
}

export const MANAGEMENT_REVIEW_LIST_PATH = '/apps/kuaizhizao/quality-management/management-reviews';
export function managementReviewDetailPath(id: number): string {
  return `${MANAGEMENT_REVIEW_LIST_PATH}/${id}`;
}

export const CORRECTIVE_ACTION_LIST_PATH = '/apps/kuaizhizao/quality-management/corrective-actions';
export function correctiveActionDetailPath(id: number): string {
  return `${CORRECTIVE_ACTION_LIST_PATH}/${id}`;
}

export const NONCONFORMITY_REPORT_LIST_PATH = '/apps/kuaizhizao/quality-management/nonconformity-reports';
export function nonconformityReportDetailPath(id: number): string {
  return `${NONCONFORMITY_REPORT_LIST_PATH}/${id}`;
}

export const QUALITY_OBJECTIVE_LIST_PATH = '/apps/kuaizhizao/quality-management/quality-objectives';
export function qualityObjectiveDetailPath(id: number): string {
  return `${QUALITY_OBJECTIVE_LIST_PATH}/${id}`;
}

export const PRODUCTION_DAILY_REPORT_LIST_PATH =
  '/apps/kuaizhizao/production-execution/production-daily-reports';
export function productionDailyReportDetailPath(id: number): string {
  return `${PRODUCTION_DAILY_REPORT_LIST_PATH}/${id}`;
}

export const EQUIPMENT_ACCEPTANCE_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-acceptances';
export function equipmentAcceptanceDetailPath(id: number): string {
  return `${EQUIPMENT_ACCEPTANCE_LIST_PATH}/${id}`;
}

export const EQUIPMENT_FAULT_LIST_PATH = '/apps/kuaizhizao/equipment-management/equipment-faults';
export function equipmentFaultDetailPath(idOrUuid: number | string): string {
  return `${EQUIPMENT_FAULT_LIST_PATH}/${idOrUuid}`;
}

export const MAINTENANCE_PLAN_LIST_PATH = '/apps/kuaizhizao/equipment-management/maintenance-plans';
export function maintenancePlanDetailPath(idOrUuid: number | string): string {
  return `${MAINTENANCE_PLAN_LIST_PATH}/${idOrUuid}`;
}

export const EQUIPMENT_CALIBRATION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-calibrations';
export function equipmentCalibrationDetailPath(idOrUuid: number | string): string {
  return `${EQUIPMENT_CALIBRATION_LIST_PATH}/${idOrUuid}`;
}

export const MEASURING_CALIBRATION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/measuring-instruments/calibrations';
export function measuringCalibrationDetailPath(idOrUuid: number | string): string {
  return `${MEASURING_CALIBRATION_LIST_PATH}/${idOrUuid}`;
}

export const EQUIPMENT_LINE_REBIND_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-line-rebinds';
export function equipmentLineRebindDetailPath(id: number): string {
  return `${EQUIPMENT_LINE_REBIND_LIST_PATH}/${id}`;
}

export const EQUIPMENT_SCRAP_LIST_PATH = '/apps/kuaizhizao/equipment-management/equipment-scrap';
export function equipmentScrapDetailPath(id: number): string {
  return `${EQUIPMENT_SCRAP_LIST_PATH}/${id}`;
}

export const EQUIPMENT_TRANSFER_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-transfers';
export function equipmentTransferDetailPath(id: number): string {
  return `${EQUIPMENT_TRANSFER_LIST_PATH}/${id}`;
}

export const EQUIPMENT_SPOT_CHECK_LIST_PATH = '/apps/kuaizhizao/equipment-management/spot-checks';
export function equipmentSpotCheckDetailPath(id: number): string {
  return `${EQUIPMENT_SPOT_CHECK_LIST_PATH}/${id}`;
}

export const EQUIPMENT_ROUTE_PATROL_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/route-patrols';
export function equipmentRoutePatrolDetailPath(id: number): string {
  return `${EQUIPMENT_ROUTE_PATROL_LIST_PATH}/${id}`;
}

export const SPARE_PART_REQUISITION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/spare-part-requisitions';
export function sparePartRequisitionDetailPath(id: number): string {
  return `${SPARE_PART_REQUISITION_LIST_PATH}/${id}`;
}

export const EQUIPMENT_INSPECTION_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/inspection-schemes';
export function equipmentInspectionSchemeDetailPath(id: number): string {
  return `${EQUIPMENT_INSPECTION_SCHEME_LIST_PATH}/${id}`;
}

export const EQUIPMENT_MAINTENANCE_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/maintenance-schemes';
export function equipmentMaintenanceSchemeDetailPath(id: number): string {
  return `${EQUIPMENT_MAINTENANCE_SCHEME_LIST_PATH}/${id}`;
}

export const EQUIPMENT_PATROL_ROUTE_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/patrol-routes';
export function equipmentPatrolRouteDetailPath(id: number): string {
  return `${EQUIPMENT_PATROL_ROUTE_LIST_PATH}/${id}`;
}

export const MOLD_TRIAL_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-trials';
export function moldTrialDetailPath(id: number): string {
  return `${MOLD_TRIAL_LIST_PATH}/${id}`;
}

export const MOLD_BORROW_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-borrows';
export function moldBorrowDetailPath(id: number): string {
  return `${MOLD_BORROW_LIST_PATH}/${id}`;
}

export const MOLD_RETURN_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-returns';
export function moldReturnDetailPath(id: number): string {
  return `${MOLD_RETURN_LIST_PATH}/${id}`;
}

export const MOLD_MAINTENANCE_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-maintenances';
export function moldMaintenanceDetailPath(id: number): string {
  return `${MOLD_MAINTENANCE_LIST_PATH}/${id}`;
}

export const MOLD_REPAIR_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-repairs';
export function moldRepairDetailPath(id: number): string {
  return `${MOLD_REPAIR_LIST_PATH}/${id}`;
}

export const MOLD_SCRAP_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-scrap-applications';
export function moldScrapDetailPath(id: number): string {
  return `${MOLD_SCRAP_LIST_PATH}/${id}`;
}

export const MOLD_MAINTENANCE_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-maintenance-schemes';
export function moldMaintenanceSchemeDetailPath(id: number): string {
  return `${MOLD_MAINTENANCE_SCHEME_LIST_PATH}/${id}`;
}

export const MOLD_REPAIR_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-repair-schemes';
export function moldRepairSchemeDetailPath(id: number): string {
  return `${MOLD_REPAIR_SCHEME_LIST_PATH}/${id}`;
}

export const TOOL_BORROW_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-borrows';
export function toolBorrowDetailPath(id: number): string {
  return `${TOOL_BORROW_LIST_PATH}/${id}`;
}

export const TOOL_RETURN_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-returns';
export function toolReturnDetailPath(id: number): string {
  return `${TOOL_RETURN_LIST_PATH}/${id}`;
}

export const TOOL_MAINTENANCE_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-maintenances';
export function toolMaintenanceDetailPath(id: number): string {
  return `${TOOL_MAINTENANCE_LIST_PATH}/${id}`;
}

export const TOOL_REPAIR_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-repairs';
export function toolRepairDetailPath(id: number): string {
  return `${TOOL_REPAIR_LIST_PATH}/${id}`;
}

export const TOOL_SCRAP_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-scrap-applications';
export function toolScrapDetailPath(id: number): string {
  return `${TOOL_SCRAP_LIST_PATH}/${id}`;
}

export const TOOL_CALIBRATION_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-calibrations';
export function toolCalibrationDetailPath(id: number): string {
  return `${TOOL_CALIBRATION_LIST_PATH}/${id}`;
}

export const TOOL_MAINTENANCE_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-maintenance-schemes';
export function toolMaintenanceSchemeDetailPath(id: number): string {
  return `${TOOL_MAINTENANCE_SCHEME_LIST_PATH}/${id}`;
}

export const TOOL_REPAIR_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-repair-schemes';
export function toolRepairSchemeDetailPath(id: number): string {
  return `${TOOL_REPAIR_SCHEME_LIST_PATH}/${id}`;
}

export const DEMAND_LIST_PATH = '/apps/kuaizhizao/plan-management/demand-management';
export function demandDetailPath(id: number): string {
  return `${DEMAND_LIST_PATH}/${id}`;
}
export function demandEditPath(id: number): string {
  return `${DEMAND_LIST_PATH}/${id}/edit`;
}

export const RECEIPT_LIST_PATH = '/apps/kuaizhizao/finance-management/receipts';
export function receiptDetailPath(id: number): string {
  return `${RECEIPT_LIST_PATH}/${id}`;
}

export const RECEIPT_REFUND_LIST_PATH = '/apps/kuaizhizao/finance-management/receipt-refunds';
export function receiptRefundDetailPath(id: number): string {
  return `${RECEIPT_REFUND_LIST_PATH}/${id}`;
}

export const PAYMENT_LIST_PATH = '/apps/kuaizhizao/finance-management/payments';
export function paymentDetailPath(id: number): string {
  return `${PAYMENT_LIST_PATH}/${id}`;
}

export const PAYMENT_REFUND_LIST_PATH = '/apps/kuaizhizao/finance-management/payment-refunds';
export function paymentRefundDetailPath(id: number): string {
  return `${PAYMENT_REFUND_LIST_PATH}/${id}`;
}

export const OTHER_INCOME_LIST_PATH = '/apps/kuaizhizao/finance-management/other-incomes';
export function otherIncomeDetailPath(id: number): string {
  return `${OTHER_INCOME_LIST_PATH}/${id}`;
}

export const OTHER_EXPENSE_LIST_PATH = '/apps/kuaizhizao/finance-management/other-expenses';
export function otherExpenseDetailPath(id: number): string {
  return `${OTHER_EXPENSE_LIST_PATH}/${id}`;
}

export const OTHER_EXPENSE_APPLICATION_LIST_PATH =
  '/apps/kuaizhizao/finance-management/other-expense-applications';
export function otherExpenseApplicationDetailPath(id: number): string {
  return `${OTHER_EXPENSE_APPLICATION_LIST_PATH}/${id}`;
}

export const FUND_TRANSFER_LIST_PATH = '/apps/kuaizhizao/finance-management/fund-transfers';
export function fundTransferDetailPath(id: number): string {
  return `${FUND_TRANSFER_LIST_PATH}/${id}`;
}

export const NOTES_RECEIVABLE_LIST_PATH = '/apps/kuaizhizao/finance-management/notes-receivable';
export function notesReceivableDetailPath(id: number): string {
  return `${NOTES_RECEIVABLE_LIST_PATH}/${id}`;
}

export const RECEIVABLE_LIST_PATH = '/apps/kuaizhizao/finance-management/receivables';
export function receivableDetailPath(id: number): string {
  return `${RECEIVABLE_LIST_PATH}/${id}`;
}

export const PAYABLE_LIST_PATH = '/apps/kuaizhizao/finance-management/payables';
export function payableDetailPath(id: number): string {
  return `${PAYABLE_LIST_PATH}/${id}`;
}

export const SALES_INVOICE_LIST_PATH = '/apps/kuaizhizao/finance-management/sales-invoices';
export function salesInvoiceDetailPath(id: number): string {
  return `${SALES_INVOICE_LIST_PATH}/${id}`;
}

export const PURCHASE_INVOICE_LIST_PATH = '/apps/kuaizhizao/finance-management/purchase-invoices';
export function purchaseInvoiceDetailPath(id: number): string {
  return `${PURCHASE_INVOICE_LIST_PATH}/${id}`;
}

export const NOTES_PAYABLE_LIST_PATH = '/apps/kuaizhizao/finance-management/notes-payable';
export function notesPayableDetailPath(id: number): string {
  return `${NOTES_PAYABLE_LIST_PATH}/${id}`;
}

/**
 * 详情走 UniTab 的单据。每迁一批详情页签在此登记一条 path builder，
 * 关联单号跳转即自动升级为页签（契约见 .agents/skills/document-detail-unitab）。
 */
const DETAIL_TAB_PATH: Record<string, (id: number) => string> = {
  sales_order: salesOrderDetailPath,
  sales_forecast: salesForecastDetailPath,
  quotation: quotationDetailPath,
  sales_review: salesReviewDetailPath,
  sales_order_change: salesOrderChangeDetailPath,
  sales_contract: salesContractDetailPath,
  shipment_notice: shipmentNoticeDetailPath,
  sales_return: salesReturnDetailPath,
  purchase_order: purchaseOrderDetailPath,
  purchase_requisition: purchaseRequisitionDetailPath,
  purchase_inquiry: purchaseInquiryDetailPath,
  purchase_order_change: purchaseOrderChangeDetailPath,
  payment_application: paymentApplicationDetailPath,
  receipt_notice: receiptNoticeDetailPath,
  purchase_return: purchaseReturnDetailPath,
  other_inbound: otherInboundDetailPath,
  other_outbound: otherOutboundDetailPath,
  material_borrow: materialBorrowDetailPath,
  material_return: materialReturnDetailPath,
  stocktaking: stocktakingDetailPath,
  inventory_transfer: inventoryTransferDetailPath,
  customer_material_registration: customerMaterialRegistrationDetailPath,
  delivery_notice: deliveryNoteDetailPath,
  assembly_order: assemblyOrderDetailPath,
  disassembly_order: disassemblyOrderDetailPath,
  purchase_receipt: purchaseReceiptDetailPath,
  finished_goods_receipt: finishedGoodsReceiptDetailPath,
  semi_finished_goods_receipt: semiFinishedGoodsReceiptDetailPath,
  production_return: productionReturnDetailPath,
  sales_delivery: salesDeliveryDetailPath,
  production_picking: productionPickingDetailPath,
  outsource_order: outsourceOrderDetailPath,
  outsource_work_order: outsourceWorkOrderDetailPath,
  outsource_settlement: outsourceSettlementDetailPath,
  work_order: workOrderDetailPath,
  reporting_record: reportingDetailPath,
  rework_order: reworkOrderDetailPath,
  packing_binding: packingBindingDetailPath,
  production_inbound_notice: productionInboundNoticeDetailPath,
  incoming_inspection: incomingInspectionDetailPath,
  process_inspection: processInspectionDetailPath,
  finished_goods_inspection: finishedGoodsInspectionDetailPath,
  oqc_inspection: oqcInspectionDetailPath,
  outsource_inspection: outsourceInspectionDetailPath,
  quality_patrol: qualityPatrolDetailPath,
  fai_order: faiOrderDetailPath,
  inspection_plan: inspectionPlanDetailPath,
  quality_complaint: qualityComplaintDetailPath,
  qms_system_document: systemDocumentDetailPath,
  supplier_evaluation: supplierEvaluationDetailPath,
  supplier_eval_env_doc: supplierEvalEnvDocDetailPath,
  supplier_eval_plan: supplierEvalPlanDetailPath,
  supplier_eval_template: supplierEvalTemplateDetailPath,
  qms_internal_audit: internalAuditDetailPath,
  qms_external_audit: externalAuditDetailPath,
  qms_management_review: managementReviewDetailPath,
  qms_corrective_action: correctiveActionDetailPath,
  qms_nonconformity_report: nonconformityReportDetailPath,
  qms_quality_objective: qualityObjectiveDetailPath,
  production_daily_report: productionDailyReportDetailPath,
  equipment_acceptance: equipmentAcceptanceDetailPath,
  equipment_fault: equipmentFaultDetailPath,
  maintenance_plan: maintenancePlanDetailPath,
  equipment_calibration: equipmentCalibrationDetailPath,
  equipment_line_rebind: equipmentLineRebindDetailPath,
  equipment_scrap_application: equipmentScrapDetailPath,
  equipment_transfer_application: equipmentTransferDetailPath,
  equipment_spot_check: equipmentSpotCheckDetailPath,
  equipment_route_patrol: equipmentRoutePatrolDetailPath,
  spare_part_requisition: sparePartRequisitionDetailPath,
  equipment_inspection_scheme: equipmentInspectionSchemeDetailPath,
  equipment_maintenance_scheme: equipmentMaintenanceSchemeDetailPath,
  equipment_patrol_route: equipmentPatrolRouteDetailPath,
  mold_trial: moldTrialDetailPath,
  mold_borrow: moldBorrowDetailPath,
  mold_return: moldReturnDetailPath,
  mold_maintenance: moldMaintenanceDetailPath,
  mold_repair: moldRepairDetailPath,
  mold_scrap_application: moldScrapDetailPath,
  mold_maintenance_scheme: moldMaintenanceSchemeDetailPath,
  mold_repair_scheme: moldRepairSchemeDetailPath,
  tool_borrow: toolBorrowDetailPath,
  tool_return: toolReturnDetailPath,
  tool_maintenance: toolMaintenanceDetailPath,
  tool_repair: toolRepairDetailPath,
  tool_scrap_application: toolScrapDetailPath,
  tool_ops_calibration: toolCalibrationDetailPath,
  tool_maintenance_scheme: toolMaintenanceSchemeDetailPath,
  tool_repair_scheme: toolRepairSchemeDetailPath,
  demand: demandDetailPath,
  receipt: receiptDetailPath,
  receipt_refund: receiptRefundDetailPath,
  payment: paymentDetailPath,
  payment_refund: paymentRefundDetailPath,
  other_income: otherIncomeDetailPath,
  other_expense: otherExpenseDetailPath,
  other_expense_application: otherExpenseApplicationDetailPath,
  fund_transfer: fundTransferDetailPath,
  notes_receivable: notesReceivableDetailPath,
  notes_payable: notesPayableDetailPath,
  receivable: receivableDetailPath,
  payable: payableDetailPath,
  sales_invoice: salesInvoiceDetailPath,
  purchase_invoice: purchaseInvoiceDetailPath,
};

export function documentDetailTabPath(documentType: string, documentId: number): string | null {
  const type = normalizeLinkedDocumentType(documentType);
  const id = Number(documentId);
  const build = DETAIL_TAB_PATH[type];
  if (!build || !Number.isFinite(id) || id <= 0) return null;
  return build(id);
}

export function openDocumentDetail(
  navigate: NavigateFunction,
  openLinked: (documentType: string, documentId: number) => boolean,
  documentType: string,
  documentId: number,
): boolean {
  const tabPath = documentDetailTabPath(documentType, documentId);
  if (tabPath) {
    navigate(tabPath);
    return true;
  }
  return openLinked(documentType, documentId);
}
