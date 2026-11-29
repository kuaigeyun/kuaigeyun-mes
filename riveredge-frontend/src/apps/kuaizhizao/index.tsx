/**
 * 快格轻制造 APP 入口文件
 *
 * 路由级代码分割：各页面使用 React.lazy 按需加载，避免 70+ 页面打包成单一 10MB chunk
 *
 * 路由约定（与 pages/ 一一对应，无重复）：
 * - 文件: pages/{path}/index.tsx
 * - Route path: {path}
 * - 完整 URL: /apps/kuaizhizao/{path}
 */

import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import PageSkeleton from '../../components/page-skeleton';
import { LinkedDocumentDetailProvider } from '../../components/linked-document-detail';
import { FinanceManagementRoutes } from './financeManagementRoutes';

/** 页面懒加载包装：Suspense + Spin fallback */
const withPageSuspense = (LazyComponent: React.LazyExoticComponent<React.ComponentType<any>>) => (
  <Suspense fallback={<PageSkeleton variant="content" />}>
    <LazyComponent />
  </Suspense>
);

/** 兼容旧链 /equipment-faults/:id，避免无匹配路由导致空白页 */
function EquipmentFaultsLegacyPathRedirect() {
  const { legacySegment } = useParams<{ legacySegment: string }>();
  const seg = String(legacySegment ?? '').trim();
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(seg)
  ) {
    return (
      <Navigate
        to={`equipment-management/equipment-faults?uuid=${encodeURIComponent(seg)}`}
        replace
      />
    );
  }
  return <Navigate to="equipment-management/equipment-faults" replace />;
}

// 计划管理页面
const DemandManagementPage = lazy(() => import('./pages/plan-management/demand-management'));
const DemandComputationPage = lazy(() => import('./pages/plan-management/demand-computation'));
const DemandReplanDashboardPage = lazy(() => import('./pages/plan-management/demand-replan-dashboard'));
const SchedulingPage = lazy(() => import('./pages/plan-management/scheduling'));
const RollingSchedulingPage = lazy(() => import('./pages/plan-management/rolling-scheduling'));
const ProductionControlTower = lazy(() => import('./pages/plan-management/production-plans/ProductionControlTower'));
const MESDashboard = lazy(() => import('./pages/dashboard'));
const TimeconfigPage = lazy(() => import('./pages/timeconfig'));
// 流程造数：本机页面存在时才注册路由（目录 gitignore，其它环境无此页）
const _flowDataGenerateModules = import.meta.glob('./pages/app-management/flow-data-generate/index.tsx');
const _flowDataGenerateLoader = _flowDataGenerateModules['./pages/app-management/flow-data-generate/index.tsx'];
const FlowDataGeneratePage = _flowDataGenerateLoader
  ? lazy(_flowDataGenerateLoader as () => Promise<{ default: React.ComponentType<any> }>)
  : null;
// 生产执行页面
const ManufacturingDashboardPage = lazy(() => import('./pages/production-execution/dashboard'));
const WorkOrdersPage = lazy(() => import('./pages/production-execution/work-orders'));
const WorkOrderFormPage = lazy(() => import('./pages/production-execution/work-orders/WorkOrderFormPage'));
const ProductionOutboundPage = lazy(() => import('./pages/production-execution/outbound'));
const ProductionInboundPage = lazy(() => import('./pages/production-execution/inbound'));
// 生产终端路由已下线，页面保留：./pages/production-execution/work-orders/kiosk.tsx
// const WorkOrdersTerminalPage = lazy(() => import('./pages/production-execution/work-orders/kiosk'));
const WorkOrderDetailKioskPage = lazy(() => import('./pages/production-execution/work-orders/detail-kiosk'));
const ReportingPage = lazy(() => import('./pages/production-execution/reporting'));
const ReportingFormPage = lazy(() => import('./pages/production-execution/reporting/ReportingFormPage'));
const ReportingKioskPage = lazy(() => import('./pages/production-execution/reporting/kiosk'));
const ReportingStatisticsPage = lazy(() => import('./pages/production-execution/reporting/statistics'));
const ProductionInboundNoticesPage = lazy(
  () => import('./pages/production-execution/production-inbound-notices'),
);
const SOPViewerKioskPage = lazy(() => import('./pages/production-execution/sop-viewer/kiosk'));
const DrawingViewerKioskPage = lazy(() => import('./pages/production-execution/drawing-viewer/kiosk'));
const ProgramViewerKioskPage = lazy(() => import('./pages/production-execution/program-viewer/kiosk'));
const ReworkOrdersPage = lazy(() => import('./pages/production-execution/rework-orders'));
const ReworkOrderFormPage = lazy(() => import('./pages/production-execution/rework-orders/ReworkOrderFormPage'));
const ReworkOrderWorkbenchPage = lazy(
  () => import('./pages/production-execution/rework-orders/workbench'),
);
const ReworkPositionPlanTemplatesPage = lazy(
  () => import('./pages/production-execution/rework-position-plan-templates'),
);
const OutsourceWorkOrdersPage = lazy(() => import('./pages/outsource-management/outsource-work-orders'));
const OutsourceWorkOrderFormPage = lazy(
  () => import('./pages/outsource-management/outsource-work-orders/OutsourceWorkOrderFormPage'),
);
const OutsourceOrdersPage = lazy(() => import('./pages/outsource-management/outsource-orders'));
const OutsourceOrderFormPage = lazy(
  () => import('./pages/outsource-management/outsource-orders/OutsourceOrderFormPage'),
);
const OutsourceDashboardPage = lazy(() => import('./pages/outsource-management/dashboard'));
const OutsourceIssuePage = lazy(() => import('./pages/outsource-management/outsource-issue'));
const OutsourceReceiptPage = lazy(() => import('./pages/outsource-management/outsource-receipt'));
const OutsourceMaterialReturnPage = lazy(() => import('./pages/outsource-management/outsource-material-return'));
const OutsourceProductReturnPage = lazy(() => import('./pages/outsource-management/outsource-product-return'));
const OutsourceSettlementsPage = lazy(() => import('./pages/outsource-management/settlements'));
const OutsourceSettlementFormPage = lazy(
  () => import('./pages/outsource-management/settlements/OutsourceSettlementFormPage'),
);

// 采购管理页面
const PurchaseDashboardPage = lazy(() => import('./pages/purchase-management/dashboard'));
const PurchaseOrdersPage = lazy(() => import('./pages/purchase-management/purchase-orders'));
const PaymentApplicationsPage = lazy(() => import('./pages/purchase-management/payment-applications'));
const PurchaseOrderChangesPage = lazy(() => import('./pages/purchase-management/purchase-order-changes'));
const PurchaseArrivalWarningsPage = lazy(() => import('./pages/purchase-management/arrival-warnings'));
const PurchaseRequisitionsPage = lazy(() => import('./pages/purchase-management/purchase-requisitions'));
const PurchaseInquiriesPage = lazy(() => import('./pages/purchase-management/purchase-inquiries'));
const PurchaseDemandPartiesPage = lazy(() => import('./pages/purchase-management/purchase-demand-parties'));
const ReceiptNoticesPage = lazy(() => import('./pages/purchase-management/receipt-notices'));
const PurchaseReturnsPage = lazy(() => import('./pages/purchase-management/purchase-returns'));
const PurchaseInboundPage = lazy(() => import('./pages/purchase-management/inbound'));
const PurchaseOutboundPage = lazy(() => import('./pages/purchase-management/outbound'));

// 销售管理页面
const SalesDashboardPage = lazy(() => import('./pages/sales-management/dashboard'));
const CustomerPoolPage = lazy(() => import('./pages/sales-management/customer-pool'));
const SalesForecastsPage = lazy(() => import('./pages/sales-management/sales-forecasts'));
const QuotationsPage = lazy(() => import('./pages/sales-management/quotations'));
const SalesContractsPage = lazy(() => import('./pages/sales-management/sales-contracts'));
const SalesOrdersPage = lazy(() => import('./pages/sales-management/sales-orders'));
const SalesOrderChangesPage = lazy(() => import('./pages/sales-management/sales-order-changes'));
const DeliveryNotesPage = lazy(() => import('./pages/warehouse-management/delivery-notes'));
const DeliveryNoteFormPage = lazy(
  () => import('./pages/warehouse-management/delivery-notes/DeliveryNoteFormPage'),
);
const LogisticsCarriersPage = lazy(() => import('./pages/logistics-management/carriers'));
const LogisticsVehiclesPage = lazy(() => import('./pages/logistics-management/vehicles'));
const LogisticsDriversPage = lazy(() => import('./pages/logistics-management/drivers'));
const LogisticsFreightOrdersPage = lazy(() => import('./pages/logistics-management/freight-orders'));
const LogisticsTrackingPage = lazy(() => import('./pages/logistics-management/tracking'));
const LogisticsFreightBillsPage = lazy(() => import('./pages/logistics-management/freight-bills'));
const ShipmentNoticesPage = lazy(() => import('./pages/sales-management/shipment-notices'));
const CustomerFollowUpsPage = lazy(() => import('./pages/sales-management/customer-follow-ups'));
const SalesReviewsPage = lazy(() => import('./pages/sales-management/sales-reviews'));
const AfterSalesTicketsPage = lazy(() => import('./pages/after-sales-service/tickets'));
const SalesReturnsPage = lazy(() => import('./pages/sales-management/sales-returns'));
const SalesOutboundPage = lazy(() => import('./pages/sales-management/outbound'));
const SalesInboundPage = lazy(() => import('./pages/sales-management/inbound'));

// 交付项目（订单交机）
const DeliveryProjectDashboardPage = lazy(() => import('./pages/delivery-project/dashboard'));
const DeliveryProjectsPage = lazy(() => import('./pages/delivery-project/projects'));
const DeliveryProjectDetailPage = lazy(() => import('./pages/delivery-project/projects/detail'));
const DeliveryProcessTemplatesPage = lazy(() => import('./pages/delivery-project/process-templates'));
const DeliveryNodeReportsPage = lazy(() => import('./pages/delivery-project/node-reports'));
const DeliverySchedulesPage = lazy(() => import('./pages/delivery-project/schedules'));
const DeliveryWorkshopBoardPage = lazy(() => import('./pages/delivery-project/workshop-board'));
const DeliveryIssuesPage = lazy(() => import('./pages/delivery-project/issues'));
const DeliveryProgressSummaryReportPage = lazy(() => import('./pages/delivery-project/reports/progress-summary'));
const DeliveryProcessProgressReportPage = lazy(() => import('./pages/delivery-project/reports/process-progress'));
const DeliveryIssueProgressReportPage = lazy(() => import('./pages/delivery-project/reports/issue-progress'));

// 质量管理页面
const InspectionCenterPage = lazy(() => import('./pages/quality-management/inspection-center'));
const IncomingInspectionFormPage = lazy(
  () => import('./pages/quality-management/incoming-inspection/IncomingInspectionFormPage'),
);
const IncomingInspectionPage = lazy(() => import('./pages/quality-management/incoming-inspection'));
const ProcessInspectionFormPage = lazy(
  () => import('./pages/quality-management/process-inspection/ProcessInspectionFormPage'),
);
const ProcessInspectionPage = lazy(() => import('./pages/quality-management/process-inspection'));
const FinishedGoodsInspectionFormPage = lazy(
  () => import('./pages/quality-management/finished-goods-inspection/FinishedGoodsInspectionFormPage'),
);
const FinishedGoodsInspectionPage = lazy(() => import('./pages/quality-management/finished-goods-inspection'));
const TraceabilityPage = lazy(() => import('./pages/quality-management/traceability'));
const InspectionPlanFormPage = lazy(() => import('./pages/quality-management/inspection-plans/InspectionPlanFormPage'));
const InspectionPlansPage = lazy(() => import('./pages/quality-management/inspection-plans'));
const QualityInspectionItemFormPage = lazy(
  () => import('./pages/quality-management/inspection-items/QualityInspectionItemFormPage'),
);
const QualityInspectionItemsPage = lazy(() => import('./pages/quality-management/inspection-items'));
const NonconformingLedgerPage = lazy(() => import('./pages/quality-management/nonconforming-ledger'));
const EightDReportFormPage = lazy(() => import('./pages/quality-management/eight-d-reports/EightDReportFormPage'));
const EightDReportsPage = lazy(() => import('./pages/quality-management/eight-d-reports'));
const EightDWorkbenchPage = lazy(() => import('./pages/quality-management/eight-d-reports/workbench/EightDWorkbench'));
const QualityComplaintFormPage = lazy(() => import('./pages/quality-management/quality-complaints/QualityComplaintFormPage'));
const QualityComplaintsPage = lazy(() => import('./pages/quality-management/quality-complaints'));
const SupplierEvaluationFormPage = lazy(
  () => import('./pages/quality-management/supplier-evaluations/SupplierEvaluationFormPage'),
);
const SupplierEvaluationsPage = lazy(() => import('./pages/quality-management/supplier-evaluations'));
const OQCInspectionFormPage = lazy(
  () => import('./pages/quality-management/oqc-inspection/OQCInspectionFormPage'),
);
const OQCInspectionPage = lazy(() => import('./pages/quality-management/oqc-inspection'));
const OutsourceInspectionFormPage = lazy(
  () => import('./pages/quality-management/outsource-inspection/OutsourceInspectionFormPage'),
);
const OutsourceInspectionPage = lazy(() => import('./pages/quality-management/outsource-inspection'));
const QualityPatrolFormPage = lazy(
  () => import('./pages/quality-management/quality-patrol/QualityPatrolFormPage'),
);
const QualityPatrolPage = lazy(() => import('./pages/quality-management/quality-patrol'));
const SPCMonitorPage = lazy(() => import('./pages/quality-management/spc-monitor'));
const SystemDocumentsPage = lazy(() => import('./pages/quality-management/system-documents'));
const QcSopPage = lazy(() => import('./pages/quality-management/qc-sop'));
const InternalAuditsPage = lazy(() => import('./pages/quality-management/internal-audits'));
const InternalAuditAnnualPlansPage = lazy(
  () => import('./pages/quality-management/internal-audit-annual-plans'),
);
const NonconformityReportsPage = lazy(
  () => import('./pages/quality-management/nonconformity-reports'),
);
const CorrectiveActionsPage = lazy(
  () => import('./pages/quality-management/corrective-actions'),
);
const QualityObjectivesPage = lazy(
  () => import('./pages/quality-management/quality-objectives'),
);
const LegalRegulationsPage = lazy(
  () => import('./pages/quality-management/legal-regulations'),
);
const ExternalAuditsPage = lazy(
  () => import('./pages/quality-management/external-audits'),
);
const ManagementReviewsPage = lazy(() => import('./pages/quality-management/management-reviews'));
const ClauseManagementPage = lazy(() => import('./pages/quality-management/clause-management'));
const FaiOrderFormPage = lazy(() => import('./pages/quality-management/fai-orders/FaiOrderFormPage'));
const FaiOrdersPage = lazy(() => import('./pages/quality-management/fai-orders'));
const FaiBalloonLegacyRedirect = lazy(() => import('./pages/quality-management/fai-orders/balloon'));
const DrawingBalloonSheetsPage = lazy(
  () => import('./pages/quality-management/drawing-balloon-sheets'),
);
const DrawingBalloonSheetEditorPage = lazy(
  () => import('./pages/quality-management/drawing-balloon-sheets/editor'),
);

// 设备管理页面
const EquipmentDashboardPage = lazy(() => import('./pages/equipment-management/dashboard'));
const EquipmentBusinessBoardPage = lazy(() => import('./pages/equipment-management/equipment-board'));
const EquipmentPage = lazy(() => import('./pages/equipment-management/equipment'));
const EquipmentFormPage = lazy(() => import('./pages/equipment-management/equipment/EquipmentFormPage'));
const EquipmentDetailPage = lazy(() => import('./pages/equipment-management/equipment/detail'));
const EquipmentFaultFormPage = lazy(
  () => import('./pages/equipment-management/equipment-faults/EquipmentFaultFormPage'),
);
const EquipmentFaultsPage = lazy(() => import('./pages/equipment-management/equipment-faults'));
const MaintenancePlanFormPage = lazy(
  () => import('./pages/equipment-management/maintenance-plans/MaintenancePlanFormPage'),
);
const MaintenancePlansPage = lazy(() => import('./pages/equipment-management/maintenance-plans'));
const MoldsPage = lazy(() => import('./pages/equipment-management/molds'));
const MoldFormPage = lazy(() => import('./pages/equipment-management/molds/MoldFormPage'));
const MoldDetailPage = lazy(() => import('./pages/equipment-management/molds/detail'));
const ToolLedgerPage = lazy(() => import('./pages/equipment-management/tool-ledger'));
const ToolLedgerFormPage = lazy(() => import('./pages/equipment-management/tool-ledger/ToolLedgerFormPage'));
const ToolLedgerDetailPage = lazy(() => import('./pages/equipment-management/tool-ledger/detail'));
const MeasuringInstrumentsPage = lazy(() => import('./pages/equipment-management/measuring-instruments'));
const MeasuringInstrumentFormPage = lazy(
  () => import('./pages/equipment-management/measuring-instruments/MeasuringInstrumentFormPage'),
);
const MeasuringInstrumentDetailPage = lazy(() => import('./pages/equipment-management/measuring-instruments/detail'));
const MeasuringInstrumentCalibrationsPage = lazy(
  () => import('./pages/equipment-management/measuring-instruments/calibrations'),
);
const MeasuringInstrumentCalibrationFormPage = lazy(
  () =>
    import('./pages/equipment-management/measuring-instruments/calibrations/MeasuringInstrumentCalibrationFormPage'),
);
const MeasuringInstrumentCalibrationRemindersPage = lazy(
  () => import('./pages/equipment-management/measuring-instruments/calibration-reminders'),
);
const MeasuringInstrumentCalibrationAlertsReportPage = lazy(
  () => import('./pages/equipment-management/measuring-instruments/reports/calibration-alerts'),
);
const MeasuringInstrumentCalibrationDetailReportPage = lazy(
  () => import('./pages/equipment-management/measuring-instruments/reports/calibration-detail'),
);
const EquipmentStatusPage = lazy(() => import('./pages/equipment-management/equipment-status'));
const EquipmentStatusFormPage = lazy(
  () => import('./pages/equipment-management/equipment-status/EquipmentStatusFormPage'),
);
const MaintenanceReminderFormPage = lazy(
  () => import('./pages/equipment-management/maintenance-reminders/MaintenanceReminderFormPage'),
);
const MaintenanceRemindersPage = lazy(() => import('./pages/equipment-management/maintenance-reminders'));
const MoldCalibrationFormPage = lazy(
  () => import('./pages/equipment-management/mold-calibrations/MoldCalibrationFormPage'),
);
const MoldCalibrationsPage = lazy(() => import('./pages/equipment-management/mold-calibrations'));
const MoldMaintenanceRemindersPage = lazy(() => import('./pages/equipment-management/mold-maintenance-reminders'));
const MoldScrapApplicationFormPage = lazy(
  () =>
    import('./pages/equipment-management/mold-scrap-applications/MoldScrapApplicationFormPage'),
);
const MoldScrapApplicationsPage = lazy(() => import('./pages/equipment-management/mold-scrap-applications'));
const MoldMaintenanceItemFormPage = lazy(
  () => import('./pages/equipment-management/mold-maintenance-items/MoldMaintenanceItemFormPage'),
);
const MoldMaintenanceItemsPage = lazy(() => import('./pages/equipment-management/mold-maintenance-items'));
const MoldMaintenanceSchemeFormPage = lazy(
  () => import('./pages/equipment-management/mold-maintenance-schemes/MoldMaintenanceSchemeFormPage'),
);
const MoldMaintenanceSchemesPage = lazy(() => import('./pages/equipment-management/mold-maintenance-schemes'));
const MoldRepairItemFormPage = lazy(
  () => import('./pages/equipment-management/mold-repair-items/MoldRepairItemFormPage'),
);
const MoldRepairItemsPage = lazy(() => import('./pages/equipment-management/mold-repair-items'));
const MoldRepairSchemeFormPage = lazy(
  () => import('./pages/equipment-management/mold-repair-schemes/MoldRepairSchemeFormPage'),
);
const MoldRepairSchemesPage = lazy(() => import('./pages/equipment-management/mold-repair-schemes'));
const MoldTrialFormPage = lazy(
  () => import('./pages/equipment-management/mold-trials/MoldTrialFormPage'),
);
const MoldTrialsPage = lazy(() => import('./pages/equipment-management/mold-trials'));
const MoldBorrowFormPage = lazy(
  () => import('./pages/equipment-management/mold-borrows/MoldBorrowFormPage'),
);
const MoldBorrowsPage = lazy(() => import('./pages/equipment-management/mold-borrows'));
const MoldReturnFormPage = lazy(
  () => import('./pages/equipment-management/mold-returns/MoldReturnFormPage'),
);
const MoldReturnsPage = lazy(() => import('./pages/equipment-management/mold-returns'));
const MoldMaintenanceFormPage = lazy(
  () => import('./pages/equipment-management/mold-maintenances/MoldMaintenanceFormPage'),
);
const MoldMaintenancesPage = lazy(() => import('./pages/equipment-management/mold-maintenances'));
const MoldRepairFormPage = lazy(
  () => import('./pages/equipment-management/mold-repairs/MoldRepairFormPage'),
);
const MoldRepairsPage = lazy(() => import('./pages/equipment-management/mold-repairs'));
const ToolMaintenanceItemFormPage = lazy(
  () => import('./pages/equipment-management/tool-maintenance-items/ToolMaintenanceItemFormPage'),
);
const ToolMaintenanceItemsPage = lazy(() => import('./pages/equipment-management/tool-maintenance-items'));
const ToolMaintenanceSchemeFormPage = lazy(
  () => import('./pages/equipment-management/tool-maintenance-schemes/ToolMaintenanceSchemeFormPage'),
);
const ToolMaintenanceSchemesPage = lazy(() => import('./pages/equipment-management/tool-maintenance-schemes'));
const ToolRepairItemFormPage = lazy(
  () => import('./pages/equipment-management/tool-repair-items/ToolRepairItemFormPage'),
);
const ToolRepairItemsPage = lazy(() => import('./pages/equipment-management/tool-repair-items'));
const ToolRepairSchemeFormPage = lazy(
  () => import('./pages/equipment-management/tool-repair-schemes/ToolRepairSchemeFormPage'),
);
const ToolRepairSchemesPage = lazy(() => import('./pages/equipment-management/tool-repair-schemes'));
const ToolBorrowFormPage = lazy(
  () => import('./pages/equipment-management/tool-borrows/ToolBorrowFormPage'),
);
const ToolBorrowsPage = lazy(() => import('./pages/equipment-management/tool-borrows'));
const ToolReturnFormPage = lazy(
  () => import('./pages/equipment-management/tool-returns/ToolReturnFormPage'),
);
const ToolReturnsPage = lazy(() => import('./pages/equipment-management/tool-returns'));
const ToolMaintenanceFormPage = lazy(
  () => import('./pages/equipment-management/tool-maintenances/ToolMaintenanceFormPage'),
);
const ToolMaintenancesPage = lazy(() => import('./pages/equipment-management/tool-maintenances'));
const ToolRepairFormPage = lazy(
  () => import('./pages/equipment-management/tool-repairs/ToolRepairFormPage'),
);
const ToolRepairsPage = lazy(() => import('./pages/equipment-management/tool-repairs'));
const ToolScrapApplicationFormPage = lazy(
  () => import('./pages/equipment-management/tool-scrap-applications/ToolScrapApplicationFormPage'),
);
const ToolScrapApplicationsPage = lazy(() => import('./pages/equipment-management/tool-scrap-applications'));
const ToolCalibrationFormPage = lazy(
  () => import('./pages/equipment-management/tool-calibrations/ToolCalibrationFormPage'),
);
const ToolCalibrationsPage = lazy(() => import('./pages/equipment-management/tool-calibrations'));
const ToolMaintenanceRemindersPage = lazy(() => import('./pages/equipment-management/tool-maintenance-reminders'));

// 设备运营与备件
const InspectionItemFormPage = lazy(
  () => import('./pages/equipment-management/inspection-items/InspectionItemFormPage'),
);
const InspectionItemsPage = lazy(() => import('./pages/equipment-management/inspection-items'));
const InspectionSchemeFormPage = lazy(
  () => import('./pages/equipment-management/inspection-schemes/InspectionSchemeFormPage'),
);
const InspectionSchemesPage = lazy(() => import('./pages/equipment-management/inspection-schemes'));
const PatrolRouteFormPage = lazy(
  () => import('./pages/equipment-management/patrol-routes/PatrolRouteFormPage'),
);
const PatrolRoutesPage = lazy(() => import('./pages/equipment-management/patrol-routes'));
const MaintenanceItemFormPage = lazy(
  () => import('./pages/equipment-management/maintenance-items/MaintenanceItemFormPage'),
);
const MaintenanceItemsPage = lazy(() => import('./pages/equipment-management/maintenance-items'));
const MaintenanceSchemeFormPage = lazy(
  () => import('./pages/equipment-management/maintenance-schemes/MaintenanceSchemeFormPage'),
);
const MaintenanceSchemesPage = lazy(() => import('./pages/equipment-management/maintenance-schemes'));
const SpotCheckFormPage = lazy(
  () => import('./pages/equipment-management/spot-checks/SpotCheckFormPage'),
);
const SpotChecksPage = lazy(() => import('./pages/equipment-management/spot-checks'));
const RoutePatrolFormPage = lazy(
  () => import('./pages/equipment-management/route-patrols/RoutePatrolFormPage'),
);
const RoutePatrolsPage = lazy(() => import('./pages/equipment-management/route-patrols'));
const EquipmentScrapFormPage = lazy(
  () => import('./pages/equipment-management/equipment-scrap/EquipmentScrapFormPage'),
);
const EquipmentScrapPage = lazy(() => import('./pages/equipment-management/equipment-scrap'));
const SparePartFormPage = lazy(
  () => import('./pages/equipment-management/spare-parts/SparePartFormPage'),
);
const SparePartsPage = lazy(() => import('./pages/equipment-management/spare-parts'));
const SparePartRequisitionFormPage = lazy(
  () => import('./pages/equipment-management/spare-part-requisitions/SparePartRequisitionFormPage'),
);
const SparePartRequisitionsPage = lazy(() => import('./pages/equipment-management/spare-part-requisitions'));
const EquipmentTransferFormPage = lazy(
  () => import('./pages/equipment-management/equipment-transfers/EquipmentTransferFormPage'),
);
const EquipmentTransfersPage = lazy(() => import('./pages/equipment-management/equipment-transfers'));
const MaintenancePlanCalendarPage = lazy(() => import('./pages/equipment-management/maintenance-plan-calendar'));
const MaintenanceExecutionsPage = lazy(() => import('./pages/equipment-management/maintenance-executions'));
const EquipmentRepairsPage = lazy(() => import('./pages/equipment-management/equipment-repairs'));
const EquipmentCalibrationsPage = lazy(() => import('./pages/equipment-management/equipment-calibrations'));
const EquipmentCalibrationFormPage = lazy(
  () => import('./pages/equipment-management/equipment-calibrations/EquipmentCalibrationFormPage'),
);
const EquipmentAcceptanceFormPage = lazy(
  () => import('./pages/equipment-management/equipment-acceptances/EquipmentAcceptanceFormPage'),
);
const EquipmentAcceptancesPage = lazy(() => import('./pages/equipment-management/equipment-acceptances'));
const EquipmentLineRebindFormPage = lazy(
  () => import('./pages/equipment-management/equipment-line-rebinds/EquipmentLineRebindFormPage'),
);
const EquipmentLineRebindsPage = lazy(() => import('./pages/equipment-management/equipment-line-rebinds'));

// 仓储管理页面
const WarehouseDashboard = lazy(() => import('./pages/warehouse-management/dashboard'));
const InventoryPage = lazy(() => import('./pages/warehouse-management/inventory'));
const InboundPage = lazy(() => import('./pages/warehouse-management/inbound'));
const PurchaseReceiptFormPage = lazy(
  () => import('./pages/warehouse-management/inbound/PurchaseReceiptCreateModal'),
);
const InboundPoPullEntryPage = lazy(() => import('./pages/warehouse-management/inbound/InboundPoPullEntryPage'));
const InboundWorkOrderPullEntryPage = lazy(() => import('./pages/warehouse-management/inbound/InboundWorkOrderPullEntryPage'));
const InboundSalesReturnPullEntryPage = lazy(() => import('./pages/warehouse-management/inbound/InboundSalesReturnPullEntryPage'));
const InboundProductionReturnPullEntryPage = lazy(() => import('./pages/warehouse-management/inbound/InboundProductionReturnPullEntryPage'));
const InboundOutsourcePullEntryPage = lazy(() => import('./pages/warehouse-management/inbound/InboundOutsourcePullEntryPage'));
const InboundReceiptNoticePullEntryPage = lazy(
  () => import('./pages/warehouse-management/inbound/InboundReceiptNoticePullEntryPage'),
);
const OtherInboundPage = lazy(() => import('./pages/warehouse-management/other-inbound'));
const OtherInboundFormPage = lazy(
  () => import('./pages/warehouse-management/other-inbound/OtherInboundFormPage'),
);
const OtherOutboundPage = lazy(() => import('./pages/warehouse-management/other-outbound'));
const OtherOutboundFormPage = lazy(
  () => import('./pages/warehouse-management/other-outbound/OtherOutboundFormPage'),
);
const MaterialBorrowsPage = lazy(() => import('./pages/warehouse-management/material-borrows'));
const MaterialBorrowFormPage = lazy(
  () => import('./pages/warehouse-management/material-borrows/MaterialBorrowFormPage'),
);
const MaterialReturnsPage = lazy(() => import('./pages/warehouse-management/material-returns'));
const MaterialReturnFormPage = lazy(
  () => import('./pages/warehouse-management/material-returns/MaterialReturnFormPage'),
);
const OutboundPage = lazy(() => import('./pages/warehouse-management/outbound'));
const SalesDeliveryFormPage = lazy(
  () => import('./pages/warehouse-management/outbound/SalesDeliveryCreateModal'),
);
const ProductionPickingFormPage = lazy(
  () => import('./pages/warehouse-management/outbound/ProductionPickingFormPage'),
);
const FinishedGoodsReceiptFormPage = lazy(
  () => import('./pages/warehouse-management/inbound/FinishedGoodsReceiptFormPage'),
);
const OutboundWorkOrderPullEntryPage = lazy(
  () => import('./pages/warehouse-management/outbound/OutboundWorkOrderPullEntryPage'),
);
const OutboundSalesOrderPullEntryPage = lazy(
  () => import('./pages/warehouse-management/outbound/OutboundSalesOrderPullEntryPage'),
);
const OutboundOutsourcePullEntryPage = lazy(
  () => import('./pages/warehouse-management/outbound/OutboundOutsourcePullEntryPage'),
);
const CustomerMaterialRegistrationPage = lazy(
  () => import('./pages/warehouse-management/customer-material-registration'),
);
const CustomerMaterialRegistrationFormPage = lazy(
  () => import('./pages/warehouse-management/customer-material-registration/CustomerMaterialRegistrationFormPage'),
);
const BarcodeMappingRulesPage = lazy(() => import('./pages/warehouse-management/barcode-mapping-rules'));
const MaterialShortageExceptionsPage = lazy(() => import('./pages/production-execution/material-shortage-exceptions'));
const DeliveryDelayExceptionsPage = lazy(() => import('./pages/production-execution/delivery-delay-exceptions'));
const QualityExceptionsPage = lazy(() => import('./pages/production-execution/quality-exceptions'));
const ExceptionStatisticsPage = lazy(() => import('./pages/production-execution/exception-statistics'));
const ExceptionProcessPage = lazy(() => import('./pages/production-execution/exception-process'));
const ReplenishmentSuggestionsPage = lazy(() => import('./pages/warehouse-management/replenishment-suggestions'));
const BatchInventoryQueryPage = lazy(() => import('./pages/warehouse-management/batch-inventory-query'));
const LineSideWarehousePage = lazy(() => import('./pages/warehouse-management/line-side-warehouse'));
const BackflushRecordsPage = lazy(() => import('./pages/warehouse-management/backflush-records'));
const StocktakingPage = lazy(() => import('./pages/warehouse-management/stocktaking'));
const StocktakingFormPage = lazy(
  () => import('./pages/warehouse-management/stocktaking/StocktakingFormPage'),
);
const InventoryTransferPage = lazy(() => import('./pages/warehouse-management/inventory-transfer'));
const InventoryTransferFormPage = lazy(
  () => import('./pages/warehouse-management/inventory-transfer/InventoryTransferFormPage'),
);
const AssemblyOrdersPage = lazy(() => import('./pages/warehouse-management/assembly-orders'));
const AssemblyOrdersFormPage = lazy(
  () => import('./pages/warehouse-management/assembly-orders/AssemblyOrdersFormPage'),
);
const BatchingCenterPage = lazy(() => import('./pages/warehouse-management/batching-center'));
const MaterialCallsPage = lazy(() => import('./pages/warehouse-management/material-calls'));
const DisassemblyOrdersPage = lazy(() => import('./pages/warehouse-management/disassembly-orders'));
const DisassemblyOrdersFormPage = lazy(
  () => import('./pages/warehouse-management/disassembly-orders/DisassemblyOrdersFormPage'),
);
const InventoryAlertPage = lazy(() => import('./pages/warehouse-management/inventory-alert'));
const PackingBindingPage = lazy(() => import('./pages/production-execution/packing-binding'));
const PackingBindingFormPage = lazy(() => import('./pages/production-execution/packing-binding/PackingBindingFormPage'));
const LabelStationPage = lazy(() => import('./pages/production-execution/label-station'));
const InstallExecutionPage = lazy(() => import('./pages/after-sales-service/install-execution'));

// 售后服务模块
const AfterSalesServiceAssetsPage = lazy(() => import('./pages/after-sales-service/service-assets'));
const AfterSalesRepairOrdersPage = lazy(() => import('./pages/after-sales-service/repair-orders'));
const AfterSalesDispatchOrdersPage = lazy(() => import('./pages/after-sales-service/dispatch-orders'));
const AfterSalesSparePartRequisitionsPage = lazy(() => import('./pages/after-sales-service/spare-part-requisitions'));
const AfterSalesServiceSettlementsPage = lazy(() => import('./pages/after-sales-service/service-settlements'));
const AfterSalesReturnVisitsPage = lazy(() => import('./pages/after-sales-service/return-visits'));

// 绩效管理页面
const HolidaysPage = lazy(() => import('./pages/performance/holidays'));
const HolidayFormPage = lazy(() => import('./pages/performance/holidays/HolidayFormPage'));
const ShiftsPage = lazy(() => import('./pages/performance/shifts'));
const ShiftFormPage = lazy(() => import('./pages/performance/shifts/ShiftFormPage'));
const ShiftRostersPage = lazy(() => import('./pages/performance/shift-rosters'));
const WorkCalendarPage = lazy(() => import('./pages/performance/work-calendar'));

const OUTSOURCE_BASE = '/apps/kuaizhizao/outsource-management';

/** 旧生产执行委外合页 → 工单委外 */
const RedirectLegacyOutsourceManagement: React.FC = () => {
  const loc = useLocation();
  const tab = new URLSearchParams(loc.search).get('tab');
  if (tab === 'process') {
    return <Navigate to={`${OUTSOURCE_BASE}/outsource-orders${loc.search}`} replace />;
  }
  return <Navigate to={`${OUTSOURCE_BASE}/outsource-work-orders${loc.search}`} replace />;
};

const RedirectLegacyOutsourceWorkOrders: React.FC = () => {
  const loc = useLocation();
  return <Navigate to={`${OUTSOURCE_BASE}/outsource-work-orders${loc.search}`} replace />;
};

/** 分析中心已迁至快报表：旧书签 /apps/kuaizhizao/analysis-center/... 跳转至对应快报表路径 */
const RedirectAnalysisCenterToKuaireport: React.FC = () => {
  const loc = useLocation();
  const raw = loc.pathname.replace(/^\/apps\/kuaizhizao\/analysis-center\/?/, '').replace(/\/$/, '');
  const to = raw
    ? `/apps/kuaireport/analysis-center/${raw}`
    : '/apps/kuaireport/analysis-center/document-timing';
  return <Navigate to={to} replace />;
};

// 销售管理报表
const SalesOrderQueryPage = lazy(() => import('./pages/sales-management/reports/SalesOrderQuery'));
const SalesDeliveryDetailPage = lazy(() => import('./pages/sales-management/reports/SalesDeliveryDetail'));
const SalesReturnDetailPage = lazy(() => import('./pages/sales-management/reports/SalesReturnDetail'));
const OrderExecutionTrackingPage = lazy(() => import('./pages/sales-management/reports/OrderExecutionTracking'));
const MaterialSalesSummaryPage = lazy(() => import('./pages/sales-management/reports/MaterialSalesSummary'));
const CustomerSalesSummaryPage = lazy(() => import('./pages/sales-management/reports/CustomerSalesSummary'));
const CustomerSalesReconciliationPage = lazy(() => import('./pages/sales-management/reports/CustomerSalesReconciliation'));
const ProductSalesRankingPage = lazy(() => import('./pages/sales-management/reports/ProductSalesRanking'));
const QuotationQueryPage = lazy(() => import('./pages/sales-management/reports/QuotationQuery'));
const SalespersonPerformancePage = lazy(() => import('./pages/sales-management/reports/SalespersonPerformance'));
const ContractExecutionReportPage = lazy(() => import('./pages/sales-management/reports/contract-execution'));

// 计划管理报表
const DemandPlanDetailPage = lazy(() => import('./pages/plan-management/reports/DemandPlanDetail'));
const MaterialShortageAlertPage = lazy(() => import('./pages/plan-management/reports/MaterialShortageAlert'));
const PlanFulfillmentRatePage = lazy(() => import('./pages/plan-management/reports/PlanFulfillmentRate'));

// 采购管理报表
const PurchaseRequisitionTrackingPage = lazy(() => import('./pages/purchase-management/reports/PurchaseRequisitionTracking'));
const PurchaseOrderQueryPage = lazy(() => import('./pages/purchase-management/reports/PurchaseOrderQuery'));
const PurchaseOrderProgressPage = lazy(() => import('./pages/purchase-management/reports/PurchaseOrderProgress'));
const SupplierDeliverySummaryPage = lazy(() => import('./pages/purchase-management/reports/SupplierDeliverySummary'));
const PurchaseReconciliationPage = lazy(() => import('./pages/purchase-management/reports/PurchaseReconciliation'));
const PurchaseReceiptDetailPage = lazy(() => import('./pages/purchase-management/reports/PurchaseReceiptDetail'));
const MaterialPurchaseSummaryPage = lazy(() => import('./pages/purchase-management/reports/MaterialPurchaseSummary'));

// 生产执行报表
const WorkOrderQueryPage = lazy(() => import('./pages/production-execution/reports/WorkOrderQuery'));
const WorkOrderTrackingPage = lazy(() => import('./pages/production-execution/reports/WorkOrderTracking'));
const WorkOrderMaterialUsagePage = lazy(() => import('./pages/production-execution/reports/WorkOrderMaterialUsage'));
const WorkOrderLaborDetailPage = lazy(() => import('./pages/production-execution/reports/WorkOrderLaborDetail'));
const OutsourceOrderQueryPage = lazy(() => import('./pages/outsource-management/reports/OutsourceOrderQuery'));
const OutsourceMaterialReconciliationPage = lazy(
  () => import('./pages/outsource-management/reports/OutsourceMaterialReconciliation'),
);
const ScrapDefectAnalysisPage = lazy(() => import('./pages/production-execution/reports/ScrapDefectAnalysis'));
const FirstPassYieldAnalysisPage = lazy(() => import('./pages/production-execution/reports/FirstPassYieldAnalysis'));
const ProductionDelayWarningPage = lazy(() => import('./pages/production-execution/reports/ProductionDelayWarning'));
const ProductionDailySummaryPage = lazy(() => import('./pages/production-execution/reports/ProductionDaily'));
const ProductionDailyReportsPage = lazy(() => import('./pages/production-execution/production-daily-reports/index'));
const ProductionDailyTemplatesPage = lazy(() => import('./pages/production-execution/production-daily-templates/index'));

// 质量管理报表
const IncomingInspectionReportPage = lazy(() => import('./pages/quality-management/reports/IncomingInspectionReport'));
const OutsourceInspectionReportPage = lazy(() => import('./pages/quality-management/reports/OutsourceInspectionReport'));
const ProcessInspectionReportPage = lazy(() => import('./pages/quality-management/reports/ProcessInspectionReport'));
const FinishedInspectionReportPage = lazy(() => import('./pages/quality-management/reports/FinishedInspectionReport'));
const QualityPatrolReportPage = lazy(() => import('./pages/quality-management/reports/QualityPatrolReport'));
const QualityExceptionTrackingPage = lazy(() => import('./pages/quality-management/reports/QualityExceptionTracking'));
const NonconformingSummaryPage = lazy(() => import('./pages/quality-management/reports/NonconformingSummary'));
const QualityRateTrendPage = lazy(() => import('./pages/quality-management/reports/QualityRateTrend'));
const QualityComplaintAnalysisPage = lazy(
  () => import('./pages/quality-management/reports/QualityComplaintAnalysis'),
);

// 设备管理报表
const EquipmentMaintenanceDetailPage = lazy(() => import('./pages/equipment-management/reports/EquipmentMaintenanceDetail'));
const EquipmentMaintenancePlanPage = lazy(() => import('./pages/equipment-management/reports/EquipmentMaintenancePlan'));
const EquipmentFaultAnalysisPage = lazy(() => import('./pages/equipment-management/reports/EquipmentFaultAnalysis'));
const EquipmentStatusLogPage = lazy(() => import('./pages/equipment-management/reports/EquipmentStatusLog'));
const EquipmentSpotCheckSummaryPage = lazy(() => import('./pages/equipment-management/reports/EquipmentSpotCheckSummary'));
const EquipmentRoutePatrolSummaryPage = lazy(() => import('./pages/equipment-management/reports/EquipmentRoutePatrolSummary'));
const EquipmentMttrMtbfAnalysisPage = lazy(() => import('./pages/equipment-management/reports/EquipmentMttrMtbfAnalysis'));
const MoldTrialRecordsReportPage = lazy(() => import('./pages/equipment-management/reports/mold-trial-records'));
const MoldMaintenanceAlertsReportPage = lazy(() => import('./pages/equipment-management/reports/mold-maintenance-alerts'));
const MoldBorrowReturnLogReportPage = lazy(() => import('./pages/equipment-management/reports/mold-borrow-return-log'));
const MoldRepairAnalysisReportPage = lazy(() => import('./pages/equipment-management/reports/mold-repair-analysis'));
const ToolMaintenanceAlertsReportPage = lazy(() => import('./pages/equipment-management/reports/tool-maintenance-alerts'));
const ToolCalibrationAlertsReportPage = lazy(() => import('./pages/equipment-management/reports/tool-calibration-alerts'));
const ToolBorrowReturnLogReportPage = lazy(() => import('./pages/equipment-management/reports/tool-borrow-return-log'));
const ToolRepairAnalysisReportPage = lazy(() => import('./pages/equipment-management/reports/tool-repair-analysis'));

// 仓储管理报表
const InventorySummaryPage = lazy(() => import('./pages/warehouse-management/reports/InventorySummary'));
const InventoryLedgerPage = lazy(() => import('./pages/warehouse-management/reports/InventoryLedger'));
const SlowMovingInventoryPage = lazy(() => import('./pages/warehouse-management/reports/SlowMovingInventory'));
const FifoExceptionAuditPage = lazy(() => import('./pages/warehouse-management/reports/FifoExceptionAudit'));
const StocktakingHistoryPage = lazy(() => import('./pages/warehouse-management/reports/StocktakingHistory'));
const TransferTrackingPage = lazy(() => import('./pages/warehouse-management/reports/TransferTracking'));
const InboundDetailPage = lazy(() => import('./pages/warehouse-management/reports/InboundDetail'));
const OutboundDetailPage = lazy(() => import('./pages/warehouse-management/reports/OutboundDetail'));

const KuaizhizaoApp: React.FC = () => {
  return (
    <LinkedDocumentDetailProvider>
      <Routes>
      <Route path="analysis-center/*" element={<RedirectAnalysisCenterToKuaireport />} />
      {/* 交付项目路由 */}
      <Route path="delivery-project/dashboard" element={withPageSuspense(DeliveryProjectDashboardPage)} />
      <Route path="delivery-project/projects/:id" element={withPageSuspense(DeliveryProjectDetailPage)} />
      <Route path="delivery-project/projects" element={withPageSuspense(DeliveryProjectsPage)} />
      <Route path="delivery-project/process-templates" element={withPageSuspense(DeliveryProcessTemplatesPage)} />
      <Route path="delivery-project/node-reports" element={withPageSuspense(DeliveryNodeReportsPage)} />
      <Route
        path="delivery-project/follow-up"
        element={<Navigate to="/apps/kuaizhizao/delivery-project/projects" replace />}
      />
      <Route path="delivery-project/schedules" element={withPageSuspense(DeliverySchedulesPage)} />
      <Route path="delivery-project/workshop-board" element={withPageSuspense(DeliveryWorkshopBoardPage)} />
      <Route path="delivery-project/issues" element={withPageSuspense(DeliveryIssuesPage)} />
      <Route path="delivery-project/reports/progress-summary" element={withPageSuspense(DeliveryProgressSummaryReportPage)} />
      <Route path="delivery-project/reports/process-progress" element={withPageSuspense(DeliveryProcessProgressReportPage)} />
      <Route path="delivery-project/reports/issue-progress" element={withPageSuspense(DeliveryIssueProgressReportPage)} />
      {/* 计划管理路由 */}
      <Route path="plan-management/demand-management/new" element={withPageSuspense(DemandManagementPage)} />
      <Route path="plan-management/demand-management/:id/edit" element={withPageSuspense(DemandManagementPage)} />
      <Route path="plan-management/demand-management" element={withPageSuspense(DemandManagementPage)} />
      <Route path="plan-management/demand-computation" element={withPageSuspense(DemandComputationPage)} />
      <Route path="plan-management/demand-change" element={withPageSuspense(DemandReplanDashboardPage)} />
      <Route path="plan-management/dashboard" element={withPageSuspense(ProductionControlTower)} />
      <Route path="plan-management/production-control-tower" element={withPageSuspense(ProductionControlTower)} />
      <Route path="plan-management/scheduling" element={withPageSuspense(SchedulingPage)} />
      <Route path="plan-management/rolling-scheduling" element={withPageSuspense(RollingSchedulingPage)} />

      {/* 采购管理路由 */}
      <Route path="purchase-management/dashboard" element={withPageSuspense(PurchaseDashboardPage)} />
      <Route path="purchase-management/purchase-orders/new" element={withPageSuspense(PurchaseOrdersPage)} />
      <Route path="purchase-management/purchase-orders/:id/edit" element={withPageSuspense(PurchaseOrdersPage)} />
      <Route path="purchase-management/purchase-orders" element={withPageSuspense(PurchaseOrdersPage)} />
      <Route path="purchase-management/payment-applications/new" element={withPageSuspense(PaymentApplicationsPage)} />
      <Route path="purchase-management/payment-applications/:id/edit" element={withPageSuspense(PaymentApplicationsPage)} />
      <Route path="purchase-management/payment-applications" element={withPageSuspense(PaymentApplicationsPage)} />
      <Route path="purchase-management/purchase-order-changes/:id/edit" element={withPageSuspense(PurchaseOrderChangesPage)} />
      <Route path="purchase-management/purchase-order-changes" element={withPageSuspense(PurchaseOrderChangesPage)} />
      <Route path="purchase-management/arrival-warnings" element={withPageSuspense(PurchaseArrivalWarningsPage)} />
      <Route path="purchase-management/purchase-requisitions/new" element={withPageSuspense(PurchaseRequisitionsPage)} />
      <Route path="purchase-management/purchase-requisitions/:id/edit" element={withPageSuspense(PurchaseRequisitionsPage)} />
      <Route path="purchase-management/purchase-requisitions" element={withPageSuspense(PurchaseRequisitionsPage)} />
      <Route path="purchase-management/purchase-inquiries/new" element={withPageSuspense(PurchaseInquiriesPage)} />
      <Route path="purchase-management/purchase-inquiries/:id/edit" element={withPageSuspense(PurchaseInquiriesPage)} />
      <Route path="purchase-management/purchase-inquiries" element={withPageSuspense(PurchaseInquiriesPage)} />
      <Route path="purchase-management/purchase-demand-parties" element={withPageSuspense(PurchaseDemandPartiesPage)} />
      <Route path="purchase-management/receipt-notices/new" element={withPageSuspense(ReceiptNoticesPage)} />
      <Route path="purchase-management/receipt-notices/:id/edit" element={withPageSuspense(ReceiptNoticesPage)} />
      <Route path="purchase-management/receipt-notices" element={withPageSuspense(ReceiptNoticesPage)} />
      <Route path="purchase-management/purchase-returns/new" element={withPageSuspense(PurchaseReturnsPage)} />
      <Route path="purchase-management/purchase-returns/:id/edit" element={withPageSuspense(PurchaseReturnsPage)} />
      <Route path="purchase-management/purchase-returns" element={withPageSuspense(PurchaseReturnsPage)} />
      <Route path="purchase-management/outbound" element={withPageSuspense(PurchaseOutboundPage)} />
      <Route path="purchase-management/inbound/new" element={withPageSuspense(PurchaseReceiptFormPage)} />
      <Route path="purchase-management/inbound/:id/edit" element={withPageSuspense(PurchaseReceiptFormPage)} />
      <Route path="purchase-management/inbound" element={withPageSuspense(PurchaseInboundPage)} />

      {/* 生产执行路由 */}
      <Route path="production-execution/dashboard" element={withPageSuspense(ManufacturingDashboardPage)} />
      <Route path="production-execution/work-orders/new" element={withPageSuspense(WorkOrderFormPage)} />
      <Route path="production-execution/work-orders/:id/edit" element={withPageSuspense(WorkOrderFormPage)} />
      <Route path="production-execution/work-orders" element={withPageSuspense(WorkOrdersPage)} />
      <Route
        path="production-execution/outbound/production-picking/new"
        element={withPageSuspense(ProductionPickingFormPage)}
      />
      <Route
        path="production-execution/outbound/production-picking/:id/edit"
        element={withPageSuspense(ProductionPickingFormPage)}
      />
      <Route path="production-execution/outbound" element={withPageSuspense(ProductionOutboundPage)} />
      <Route
        path="production-execution/inbound/finished-goods/new"
        element={withPageSuspense(FinishedGoodsReceiptFormPage)}
      />
      <Route
        path="production-execution/inbound/finished-goods/:id/edit"
        element={withPageSuspense(FinishedGoodsReceiptFormPage)}
      />
      <Route
        path="production-execution/inbound/semi-finished-goods/new"
        element={withPageSuspense(FinishedGoodsReceiptFormPage)}
      />
      <Route
        path="production-execution/inbound/semi-finished-goods/:id/edit"
        element={withPageSuspense(FinishedGoodsReceiptFormPage)}
      />
      <Route path="production-execution/inbound" element={withPageSuspense(ProductionInboundPage)} />
      {/* 生产终端路由已下线：/apps/kuaizhizao/production-execution/terminal */}
      <Route
        path="production-execution/production-inbound-notices/new"
        element={withPageSuspense(ProductionInboundNoticesPage)}
      />
      <Route
        path="production-execution/production-inbound-notices/:id/edit"
        element={withPageSuspense(ProductionInboundNoticesPage)}
      />
      <Route
        path="production-execution/production-inbound-notices"
        element={withPageSuspense(ProductionInboundNoticesPage)}
      />
      <Route path="production-execution/reporting/new" element={withPageSuspense(ReportingFormPage)} />
      <Route path="production-execution/reporting" element={withPageSuspense(ReportingPage)} />
      <Route path="production-execution/reporting/kiosk" element={withPageSuspense(ReportingKioskPage)} />
      <Route path="production-execution/reporting/statistics" element={withPageSuspense(ReportingStatisticsPage)} />
      <Route path="production-execution/sop-viewer/kiosk" element={withPageSuspense(SOPViewerKioskPage)} />
      <Route path="production-execution/drawing-viewer/kiosk" element={withPageSuspense(DrawingViewerKioskPage)} />
      <Route path="production-execution/program-viewer/kiosk" element={withPageSuspense(ProgramViewerKioskPage)} />
      <Route path="production-execution/rework-orders/new" element={withPageSuspense(ReworkOrderFormPage)} />
      <Route path="production-execution/rework-orders/:id/edit" element={withPageSuspense(ReworkOrderFormPage)} />
      <Route path="production-execution/rework-orders" element={withPageSuspense(ReworkOrdersPage)} />
      <Route
        path="production-execution/rework-orders/:id/workbench"
        element={withPageSuspense(ReworkOrderWorkbenchPage)}
      />
      <Route
        path="production-execution/rework-position-plan-templates"
        element={withPageSuspense(ReworkPositionPlanTemplatesPage)}
      />
      <Route path="production-execution/outsource-management" element={<RedirectLegacyOutsourceManagement />} />
      <Route path="production-execution/outsource-work-orders" element={<RedirectLegacyOutsourceWorkOrders />} />
      <Route
        path="production-execution/outsource-orders"
        element={<Navigate to={`${OUTSOURCE_BASE}/outsource-orders`} replace />}
      />
      <Route
        path="production-execution/reports/outsource-order-query"
        element={<Navigate to={`${OUTSOURCE_BASE}/reports/outsource-order-query`} replace />}
      />
      <Route
        path="production-execution/reports/outsource-material-reconciliation"
        element={<Navigate to={`${OUTSOURCE_BASE}/reports/outsource-material-reconciliation`} replace />}
      />

      {/* 委外管理 */}
      <Route path="outsource-management/dashboard" element={withPageSuspense(OutsourceDashboardPage)} />
      <Route
        path="outsource-management/outsource-work-orders/new"
        element={withPageSuspense(OutsourceWorkOrderFormPage)}
      />
      <Route
        path="outsource-management/outsource-work-orders/:id/edit"
        element={withPageSuspense(OutsourceWorkOrderFormPage)}
      />
      <Route path="outsource-management/outsource-work-orders" element={withPageSuspense(OutsourceWorkOrdersPage)} />
      <Route path="outsource-management/outsource-orders/new" element={withPageSuspense(OutsourceOrderFormPage)} />
      <Route path="outsource-management/outsource-orders/:id/edit" element={withPageSuspense(OutsourceOrderFormPage)} />
      <Route path="outsource-management/outsource-orders" element={withPageSuspense(OutsourceOrdersPage)} />
      <Route
        path="outsource-management/outsource-issue/entry/outsource-work-order/:woId"
        element={withPageSuspense(OutboundOutsourcePullEntryPage)}
      />
      <Route path="outsource-management/outsource-issue" element={withPageSuspense(OutsourceIssuePage)} />
      <Route
        path="outsource-management/outsource-receipt/entry/outsource-work-order/:woId"
        element={withPageSuspense(InboundOutsourcePullEntryPage)}
      />
      <Route path="outsource-management/outsource-receipt" element={withPageSuspense(OutsourceReceiptPage)} />
      <Route
        path="outsource-management/outsource-material-return/entry/outsource-work-order/:woId"
        element={withPageSuspense(InboundOutsourcePullEntryPage)}
      />
      <Route
        path="outsource-management/outsource-material-return"
        element={withPageSuspense(OutsourceMaterialReturnPage)}
      />
      <Route
        path="outsource-management/outsource-product-return/entry/outsource-work-order/:woId"
        element={withPageSuspense(InboundOutsourcePullEntryPage)}
      />
      <Route
        path="outsource-management/outsource-product-return"
        element={withPageSuspense(OutsourceProductReturnPage)}
      />
      <Route path="outsource-management/settlements/new" element={withPageSuspense(OutsourceSettlementFormPage)} />
      <Route
        path="outsource-management/settlements/:id/edit"
        element={withPageSuspense(OutsourceSettlementFormPage)}
      />
      <Route path="outsource-management/settlements" element={withPageSuspense(OutsourceSettlementsPage)} />
      <Route
        path="outsource-management/reports/outsource-order-query"
        element={withPageSuspense(OutsourceOrderQueryPage)}
      />
      <Route
        path="outsource-management/reports/outsource-material-reconciliation"
        element={withPageSuspense(OutsourceMaterialReconciliationPage)}
      />
      <Route path="production-execution/packing-binding/new" element={withPageSuspense(PackingBindingFormPage)} />
      <Route path="production-execution/packing-binding/:id/edit" element={withPageSuspense(PackingBindingFormPage)} />
      <Route path="production-execution/packing-binding" element={withPageSuspense(PackingBindingPage)} />
      <Route path="production-execution/label-station" element={withPageSuspense(LabelStationPage)} />
      <Route path="production-execution/material-shortage-exceptions" element={withPageSuspense(MaterialShortageExceptionsPage)} />
      <Route path="production-execution/delivery-delay-exceptions" element={withPageSuspense(DeliveryDelayExceptionsPage)} />
      <Route path="production-execution/quality-exceptions" element={withPageSuspense(QualityExceptionsPage)} />
      <Route path="production-execution/exception-statistics" element={withPageSuspense(ExceptionStatisticsPage)} />
      <Route path="production-execution/exception-process" element={withPageSuspense(ExceptionProcessPage)} />

      {/* 销售管理路由 */}
      <Route path="sales-management/dashboard" element={withPageSuspense(SalesDashboardPage)} />
      <Route path="sales-management/customer-pool" element={withPageSuspense(CustomerPoolPage)} />
      <Route path="sales-management/sales-forecasts/new" element={withPageSuspense(SalesForecastsPage)} />
      <Route path="sales-management/sales-forecasts/:id/edit" element={withPageSuspense(SalesForecastsPage)} />
      <Route path="sales-management/sales-forecasts" element={withPageSuspense(SalesForecastsPage)} />
      <Route path="sales-management/quotations/new" element={withPageSuspense(QuotationsPage)} />
      <Route path="sales-management/quotations/:id/edit" element={withPageSuspense(QuotationsPage)} />
      <Route path="sales-management/quotations" element={withPageSuspense(QuotationsPage)} />
      <Route path="sales-management/sales-contracts/new" element={withPageSuspense(SalesContractsPage)} />
      <Route path="sales-management/sales-contracts/:id/edit" element={withPageSuspense(SalesContractsPage)} />
      <Route path="sales-management/sales-contracts" element={withPageSuspense(SalesContractsPage)} />
      <Route path="sales-management/sales-orders/new" element={withPageSuspense(SalesOrdersPage)} />
      <Route path="sales-management/sales-orders/:id/edit" element={withPageSuspense(SalesOrdersPage)} />
      <Route path="sales-management/sales-orders" element={withPageSuspense(SalesOrdersPage)} />
      <Route path="sales-management/sales-order-changes/new" element={withPageSuspense(SalesOrderChangesPage)} />
      <Route path="sales-management/sales-order-changes/:id/edit" element={withPageSuspense(SalesOrderChangesPage)} />
      <Route path="sales-management/sales-order-changes" element={withPageSuspense(SalesOrderChangesPage)} />
      <Route path="sales-management/shipment-notices/new" element={withPageSuspense(ShipmentNoticesPage)} />
      <Route path="sales-management/shipment-notices/:id/edit" element={withPageSuspense(ShipmentNoticesPage)} />
      <Route path="sales-management/shipment-notices" element={withPageSuspense(ShipmentNoticesPage)} />
      <Route path="sales-management/customer-follow-ups" element={withPageSuspense(CustomerFollowUpsPage)} />
      <Route path="sales-management/sales-reviews/new" element={withPageSuspense(SalesReviewsPage)} />
      <Route path="sales-management/sales-reviews/:id/edit" element={withPageSuspense(SalesReviewsPage)} />
      <Route path="sales-management/sales-reviews" element={withPageSuspense(SalesReviewsPage)} />
      <Route path="sales-management/sales-returns/new" element={withPageSuspense(SalesReturnsPage)} />
      <Route path="sales-management/sales-returns/:id/edit" element={withPageSuspense(SalesReturnsPage)} />
      <Route path="sales-management/sales-returns" element={withPageSuspense(SalesReturnsPage)} />
      <Route
        path="sales-management/inbound/entry/sales-order/:salesOrderId"
        element={withPageSuspense(InboundSalesReturnPullEntryPage)}
      />
      <Route path="sales-management/outbound" element={withPageSuspense(SalesOutboundPage)} />
      <Route
        path="sales-management/outbound/entry/sales-order/:soId"
        element={withPageSuspense(OutboundSalesOrderPullEntryPage)}
      />
      <Route path="sales-management/inbound" element={withPageSuspense(SalesInboundPage)} />

      <Route path="production-execution/work-orders/:id/kiosk" element={withPageSuspense(WorkOrderDetailKioskPage)} />

      {/* 质量管理路由 */}
      <Route path="quality-management/dashboard" element={withPageSuspense(InspectionCenterPage)} />
      <Route path="quality-management/inspection-center" element={withPageSuspense(InspectionCenterPage)} />
      <Route
        path="quality-management/incoming-inspection/:id/conduct"
        element={withPageSuspense(IncomingInspectionFormPage)}
      />
      <Route path="quality-management/incoming-inspection" element={withPageSuspense(IncomingInspectionPage)} />
      <Route
        path="quality-management/process-inspection/:id/conduct"
        element={withPageSuspense(ProcessInspectionFormPage)}
      />
      <Route path="quality-management/process-inspection" element={withPageSuspense(ProcessInspectionPage)} />
      <Route
        path="quality-management/finished-goods-inspection/:id/conduct"
        element={withPageSuspense(FinishedGoodsInspectionFormPage)}
      />
      <Route path="quality-management/finished-goods-inspection" element={withPageSuspense(FinishedGoodsInspectionPage)} />
      <Route path="quality-management/traceability" element={withPageSuspense(TraceabilityPage)} />
      <Route path="quality-management/inspection-items/new" element={withPageSuspense(QualityInspectionItemFormPage)} />
      <Route path="quality-management/inspection-items/:id/edit" element={withPageSuspense(QualityInspectionItemFormPage)} />
      <Route path="quality-management/inspection-items" element={withPageSuspense(QualityInspectionItemsPage)} />
      <Route path="quality-management/inspection-plans/new" element={withPageSuspense(InspectionPlanFormPage)} />
      <Route path="quality-management/inspection-plans/:id/edit" element={withPageSuspense(InspectionPlanFormPage)} />
      <Route path="quality-management/inspection-plans" element={withPageSuspense(InspectionPlansPage)} />
      <Route path="quality-management/nonconforming-ledger" element={withPageSuspense(NonconformingLedgerPage)} />
      <Route path="quality-management/eight-d-reports/new" element={withPageSuspense(EightDReportFormPage)} />
      <Route path="quality-management/eight-d-reports/:id/edit" element={withPageSuspense(EightDReportFormPage)} />
      <Route path="quality-management/eight-d-reports/:id" element={withPageSuspense(EightDWorkbenchPage)} />
      <Route path="quality-management/eight-d-reports" element={withPageSuspense(EightDReportsPage)} />
      <Route path="quality-management/quality-complaints/new" element={withPageSuspense(QualityComplaintFormPage)} />
      <Route path="quality-management/quality-complaints/:id/edit" element={withPageSuspense(QualityComplaintFormPage)} />
      <Route path="quality-management/quality-complaints" element={withPageSuspense(QualityComplaintsPage)} />
      <Route
        path="quality-management/supplier-evaluations/evaluation-plans/new"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/evaluation-plans/:id/edit"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/evaluations/new"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/evaluations/:id/edit"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/env-documents/new"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/env-documents/:id/edit"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/templates/new"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route
        path="quality-management/supplier-evaluations/templates/:id/edit"
        element={withPageSuspense(SupplierEvaluationFormPage)}
      />
      <Route path="quality-management/supplier-evaluations" element={withPageSuspense(SupplierEvaluationsPage)} />
      <Route
        path="quality-management/oqc-inspection/:id/conduct"
        element={withPageSuspense(OQCInspectionFormPage)}
      />
      <Route path="quality-management/oqc-inspection" element={withPageSuspense(OQCInspectionPage)} />
      <Route
        path="quality-management/outsource-inspection/:id/conduct"
        element={withPageSuspense(OutsourceInspectionFormPage)}
      />
      <Route path="quality-management/outsource-inspection" element={withPageSuspense(OutsourceInspectionPage)} />
      <Route path="quality-management/quality-patrol/new" element={withPageSuspense(QualityPatrolFormPage)} />
      <Route
        path="quality-management/quality-patrol/:id/conduct"
        element={withPageSuspense(QualityPatrolFormPage)}
      />
      <Route path="quality-management/quality-patrol" element={withPageSuspense(QualityPatrolPage)} />
      <Route path="quality-management/spc-monitor" element={withPageSuspense(SPCMonitorPage)} />
      <Route path="quality-management/clause-management" element={withPageSuspense(ClauseManagementPage)} />
      <Route path="quality-management/iso-clauses" element={<Navigate to="/apps/kuaizhizao/quality-management/clause-management" replace />} />
      <Route path="quality-management/system-documents" element={withPageSuspense(SystemDocumentsPage)} />
      <Route path="quality-management/qc-sop" element={withPageSuspense(QcSopPage)} />
      <Route path="quality-management/internal-audits" element={withPageSuspense(InternalAuditsPage)} />
      <Route
        path="quality-management/internal-audit-annual-plans"
        element={withPageSuspense(InternalAuditAnnualPlansPage)}
      />
      <Route
        path="quality-management/nonconformity-reports"
        element={withPageSuspense(NonconformityReportsPage)}
      />
      <Route
        path="quality-management/corrective-actions"
        element={withPageSuspense(CorrectiveActionsPage)}
      />
      <Route
        path="quality-management/quality-objectives"
        element={withPageSuspense(QualityObjectivesPage)}
      />
      <Route
        path="quality-management/legal-regulations"
        element={withPageSuspense(LegalRegulationsPage)}
      />
      <Route
        path="quality-management/external-audits"
        element={withPageSuspense(ExternalAuditsPage)}
      />
      <Route path="quality-management/management-reviews" element={withPageSuspense(ManagementReviewsPage)} />
      <Route
        path="quality-management/fai-orders/:id/balloon"
        element={withPageSuspense(FaiBalloonLegacyRedirect)}
      />
      <Route
        path="quality-management/drawing-balloon-sheets/:id/editor"
        element={withPageSuspense(DrawingBalloonSheetEditorPage)}
      />
      <Route
        path="quality-management/drawing-balloon-sheets"
        element={withPageSuspense(DrawingBalloonSheetsPage)}
      />
      <Route path="quality-management/fai-orders/new" element={withPageSuspense(FaiOrderFormPage)} />
      <Route path="quality-management/fai-orders/:id/edit" element={withPageSuspense(FaiOrderFormPage)} />
      <Route path="quality-management/fai-orders" element={withPageSuspense(FaiOrdersPage)} />

      {/* 设备管理路由 */}
      <Route path="equipment-management/dashboard" element={withPageSuspense(EquipmentDashboardPage)} />
      <Route path="equipment-management/equipment-board" element={withPageSuspense(EquipmentBusinessBoardPage)} />
      <Route path="equipment-management/equipment/new" element={withPageSuspense(EquipmentFormPage)} />
      <Route
        path="equipment-management/equipment/:uuid/edit"
        element={withPageSuspense(EquipmentFormPage)}
      />
      <Route path="equipment-management/equipment/:uuid" element={withPageSuspense(EquipmentDetailPage)} />
      <Route path="equipment-management/equipment" element={withPageSuspense(EquipmentPage)} />
      <Route
        path="equipment-management/equipment-faults/new"
        element={withPageSuspense(EquipmentFaultFormPage)}
      />
      <Route
        path="equipment-management/equipment-faults/:uuid/edit"
        element={withPageSuspense(EquipmentFaultFormPage)}
      />
      <Route
        path="equipment-management/equipment-faults/:legacySegment"
        element={<EquipmentFaultsLegacyPathRedirect />}
      />
      <Route path="equipment-management/equipment-faults" element={withPageSuspense(EquipmentFaultsPage)} />
      <Route
        path="equipment-management/maintenance-plans/new"
        element={withPageSuspense(MaintenancePlanFormPage)}
      />
      <Route
        path="equipment-management/maintenance-plans/:uuid/edit"
        element={withPageSuspense(MaintenancePlanFormPage)}
      />
      <Route path="equipment-management/maintenance-plans" element={withPageSuspense(MaintenancePlansPage)} />
      <Route path="equipment-management/maintenance-plan-calendar" element={withPageSuspense(MaintenancePlanCalendarPage)} />
      <Route path="equipment-management/maintenance-executions" element={withPageSuspense(MaintenanceExecutionsPage)} />
      <Route path="equipment-management/equipment-repairs" element={withPageSuspense(EquipmentRepairsPage)} />
      <Route
        path="equipment-management/equipment-calibrations/new"
        element={withPageSuspense(EquipmentCalibrationFormPage)}
      />
      <Route path="equipment-management/equipment-calibrations" element={withPageSuspense(EquipmentCalibrationsPage)} />
      <Route
        path="equipment-management/equipment-acceptances/new"
        element={withPageSuspense(EquipmentAcceptanceFormPage)}
      />
      <Route
        path="equipment-management/equipment-acceptances/:id/edit"
        element={withPageSuspense(EquipmentAcceptanceFormPage)}
      />
      <Route path="equipment-management/equipment-acceptances" element={withPageSuspense(EquipmentAcceptancesPage)} />
      <Route
        path="equipment-management/equipment-line-rebinds/new"
        element={withPageSuspense(EquipmentLineRebindFormPage)}
      />
      <Route
        path="equipment-management/equipment-line-rebinds/:id/continue"
        element={withPageSuspense(EquipmentLineRebindFormPage)}
      />
      <Route path="equipment-management/equipment-line-rebinds" element={withPageSuspense(EquipmentLineRebindsPage)} />
      <Route path="equipment-management/molds/new" element={withPageSuspense(MoldFormPage)} />
      <Route path="equipment-management/molds/:uuid/edit" element={withPageSuspense(MoldFormPage)} />
      <Route path="equipment-management/molds/:uuid" element={withPageSuspense(MoldDetailPage)} />
      <Route path="equipment-management/molds" element={withPageSuspense(MoldsPage)} />
      <Route path="equipment-management/tool-ledger/new" element={withPageSuspense(ToolLedgerFormPage)} />
      <Route
        path="equipment-management/tool-ledger/:uuid/edit"
        element={withPageSuspense(ToolLedgerFormPage)}
      />
      <Route path="equipment-management/tool-ledger/:uuid" element={withPageSuspense(ToolLedgerDetailPage)} />
      <Route path="equipment-management/tool-ledger" element={withPageSuspense(ToolLedgerPage)} />
      <Route
        path="equipment-management/measuring-instruments/reports/calibration-alerts"
        element={withPageSuspense(MeasuringInstrumentCalibrationAlertsReportPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/reports/calibration-detail"
        element={withPageSuspense(MeasuringInstrumentCalibrationDetailReportPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/calibrations/new"
        element={withPageSuspense(MeasuringInstrumentCalibrationFormPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/calibrations/:uuid/edit"
        element={withPageSuspense(MeasuringInstrumentCalibrationFormPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/calibrations"
        element={withPageSuspense(MeasuringInstrumentCalibrationsPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/calibration-reminders"
        element={withPageSuspense(MeasuringInstrumentCalibrationRemindersPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/new"
        element={withPageSuspense(MeasuringInstrumentFormPage)}
      />
      <Route
        path="equipment-management/measuring-instruments/:uuid/edit"
        element={withPageSuspense(MeasuringInstrumentFormPage)}
      />
      <Route path="equipment-management/measuring-instruments/:uuid" element={withPageSuspense(MeasuringInstrumentDetailPage)} />
      <Route path="equipment-management/measuring-instruments" element={withPageSuspense(MeasuringInstrumentsPage)} />
      <Route
        path="equipment-management/equipment-status/:uuid/update"
        element={withPageSuspense(EquipmentStatusFormPage)}
      />
      <Route path="equipment-management/equipment-status" element={withPageSuspense(EquipmentStatusPage)} />
      <Route
        path="equipment-management/maintenance-reminders/:uuid/handle"
        element={withPageSuspense(MaintenanceReminderFormPage)}
      />
      <Route path="equipment-management/maintenance-reminders" element={withPageSuspense(MaintenanceRemindersPage)} />
      <Route path="equipment-management/mold-usages" element={<Navigate to="/apps/kuaizhizao/equipment-management/mold-borrows" replace />} />
      <Route
        path="equipment-management/mold-calibrations/new"
        element={withPageSuspense(MoldCalibrationFormPage)}
      />
      <Route path="equipment-management/mold-calibrations" element={withPageSuspense(MoldCalibrationsPage)} />
      <Route path="equipment-management/mold-maintenance-reminders" element={withPageSuspense(MoldMaintenanceRemindersPage)} />
      <Route
        path="equipment-management/mold-scrap-applications/new"
        element={withPageSuspense(MoldScrapApplicationFormPage)}
      />
      <Route
        path="equipment-management/mold-scrap-applications/:id/edit"
        element={withPageSuspense(MoldScrapApplicationFormPage)}
      />
      <Route path="equipment-management/mold-scrap-applications" element={withPageSuspense(MoldScrapApplicationsPage)} />
      <Route
        path="equipment-management/mold-maintenance-items/new"
        element={withPageSuspense(MoldMaintenanceItemFormPage)}
      />
      <Route
        path="equipment-management/mold-maintenance-items/:id/edit"
        element={withPageSuspense(MoldMaintenanceItemFormPage)}
      />
      <Route path="equipment-management/mold-maintenance-items" element={withPageSuspense(MoldMaintenanceItemsPage)} />
      <Route
        path="equipment-management/mold-maintenance-schemes/new"
        element={withPageSuspense(MoldMaintenanceSchemeFormPage)}
      />
      <Route
        path="equipment-management/mold-maintenance-schemes/:id/edit"
        element={withPageSuspense(MoldMaintenanceSchemeFormPage)}
      />
      <Route path="equipment-management/mold-maintenance-schemes" element={withPageSuspense(MoldMaintenanceSchemesPage)} />
      <Route
        path="equipment-management/mold-repair-items/new"
        element={withPageSuspense(MoldRepairItemFormPage)}
      />
      <Route
        path="equipment-management/mold-repair-items/:id/edit"
        element={withPageSuspense(MoldRepairItemFormPage)}
      />
      <Route path="equipment-management/mold-repair-items" element={withPageSuspense(MoldRepairItemsPage)} />
      <Route
        path="equipment-management/mold-repair-schemes/new"
        element={withPageSuspense(MoldRepairSchemeFormPage)}
      />
      <Route
        path="equipment-management/mold-repair-schemes/:id/edit"
        element={withPageSuspense(MoldRepairSchemeFormPage)}
      />
      <Route path="equipment-management/mold-repair-schemes" element={withPageSuspense(MoldRepairSchemesPage)} />
      <Route path="equipment-management/mold-trials/new" element={withPageSuspense(MoldTrialFormPage)} />
      <Route
        path="equipment-management/mold-trials/:id/edit"
        element={withPageSuspense(MoldTrialFormPage)}
      />
      <Route path="equipment-management/mold-trials" element={withPageSuspense(MoldTrialsPage)} />
      <Route path="equipment-management/mold-borrows/new" element={withPageSuspense(MoldBorrowFormPage)} />
      <Route
        path="equipment-management/mold-borrows/:id/edit"
        element={withPageSuspense(MoldBorrowFormPage)}
      />
      <Route path="equipment-management/mold-borrows" element={withPageSuspense(MoldBorrowsPage)} />
      <Route path="equipment-management/mold-returns/new" element={withPageSuspense(MoldReturnFormPage)} />
      <Route
        path="equipment-management/mold-returns/:id/edit"
        element={withPageSuspense(MoldReturnFormPage)}
      />
      <Route path="equipment-management/mold-returns" element={withPageSuspense(MoldReturnsPage)} />
      <Route
        path="equipment-management/mold-maintenances/new"
        element={withPageSuspense(MoldMaintenanceFormPage)}
      />
      <Route
        path="equipment-management/mold-maintenances/:id/edit"
        element={withPageSuspense(MoldMaintenanceFormPage)}
      />
      <Route path="equipment-management/mold-maintenances" element={withPageSuspense(MoldMaintenancesPage)} />
      <Route path="equipment-management/mold-repairs/new" element={withPageSuspense(MoldRepairFormPage)} />
      <Route
        path="equipment-management/mold-repairs/:id/edit"
        element={withPageSuspense(MoldRepairFormPage)}
      />
      <Route path="equipment-management/mold-repairs" element={withPageSuspense(MoldRepairsPage)} />
      <Route
        path="equipment-management/tool-maintenance-items/new"
        element={withPageSuspense(ToolMaintenanceItemFormPage)}
      />
      <Route
        path="equipment-management/tool-maintenance-items/:id/edit"
        element={withPageSuspense(ToolMaintenanceItemFormPage)}
      />
      <Route path="equipment-management/tool-maintenance-items" element={withPageSuspense(ToolMaintenanceItemsPage)} />
      <Route
        path="equipment-management/tool-maintenance-schemes/new"
        element={withPageSuspense(ToolMaintenanceSchemeFormPage)}
      />
      <Route
        path="equipment-management/tool-maintenance-schemes/:id/edit"
        element={withPageSuspense(ToolMaintenanceSchemeFormPage)}
      />
      <Route path="equipment-management/tool-maintenance-schemes" element={withPageSuspense(ToolMaintenanceSchemesPage)} />
      <Route
        path="equipment-management/tool-repair-items/new"
        element={withPageSuspense(ToolRepairItemFormPage)}
      />
      <Route
        path="equipment-management/tool-repair-items/:id/edit"
        element={withPageSuspense(ToolRepairItemFormPage)}
      />
      <Route path="equipment-management/tool-repair-items" element={withPageSuspense(ToolRepairItemsPage)} />
      <Route
        path="equipment-management/tool-repair-schemes/new"
        element={withPageSuspense(ToolRepairSchemeFormPage)}
      />
      <Route
        path="equipment-management/tool-repair-schemes/:id/edit"
        element={withPageSuspense(ToolRepairSchemeFormPage)}
      />
      <Route path="equipment-management/tool-repair-schemes" element={withPageSuspense(ToolRepairSchemesPage)} />
      <Route path="equipment-management/tool-borrows/new" element={withPageSuspense(ToolBorrowFormPage)} />
      <Route
        path="equipment-management/tool-borrows/:id/edit"
        element={withPageSuspense(ToolBorrowFormPage)}
      />
      <Route path="equipment-management/tool-borrows" element={withPageSuspense(ToolBorrowsPage)} />
      <Route path="equipment-management/tool-returns/new" element={withPageSuspense(ToolReturnFormPage)} />
      <Route
        path="equipment-management/tool-returns/:id/edit"
        element={withPageSuspense(ToolReturnFormPage)}
      />
      <Route path="equipment-management/tool-returns" element={withPageSuspense(ToolReturnsPage)} />
      <Route
        path="equipment-management/tool-maintenances/new"
        element={withPageSuspense(ToolMaintenanceFormPage)}
      />
      <Route
        path="equipment-management/tool-maintenances/:id/edit"
        element={withPageSuspense(ToolMaintenanceFormPage)}
      />
      <Route path="equipment-management/tool-maintenances" element={withPageSuspense(ToolMaintenancesPage)} />
      <Route path="equipment-management/tool-repairs/new" element={withPageSuspense(ToolRepairFormPage)} />
      <Route
        path="equipment-management/tool-repairs/:id/edit"
        element={withPageSuspense(ToolRepairFormPage)}
      />
      <Route path="equipment-management/tool-repairs" element={withPageSuspense(ToolRepairsPage)} />
      <Route
        path="equipment-management/tool-scrap-applications/new"
        element={withPageSuspense(ToolScrapApplicationFormPage)}
      />
      <Route
        path="equipment-management/tool-scrap-applications/:id/edit"
        element={withPageSuspense(ToolScrapApplicationFormPage)}
      />
      <Route path="equipment-management/tool-scrap-applications" element={withPageSuspense(ToolScrapApplicationsPage)} />
      <Route
        path="equipment-management/tool-calibrations/new"
        element={withPageSuspense(ToolCalibrationFormPage)}
      />
      <Route path="equipment-management/tool-calibrations" element={withPageSuspense(ToolCalibrationsPage)} />
      <Route path="equipment-management/tool-maintenance-reminders" element={withPageSuspense(ToolMaintenanceRemindersPage)} />
      <Route path="equipment-management/inspection" element={<Navigate to="/apps/kuaizhizao/equipment-management/spot-checks" replace />} />
      <Route
        path="equipment-management/inspection-items/new"
        element={withPageSuspense(InspectionItemFormPage)}
      />
      <Route
        path="equipment-management/inspection-items/:id/edit"
        element={withPageSuspense(InspectionItemFormPage)}
      />
      <Route path="equipment-management/inspection-items" element={withPageSuspense(InspectionItemsPage)} />
      <Route
        path="equipment-management/inspection-schemes/new"
        element={withPageSuspense(InspectionSchemeFormPage)}
      />
      <Route
        path="equipment-management/inspection-schemes/:id/edit"
        element={withPageSuspense(InspectionSchemeFormPage)}
      />
      <Route path="equipment-management/inspection-schemes" element={withPageSuspense(InspectionSchemesPage)} />
      <Route
        path="equipment-management/patrol-routes/new"
        element={withPageSuspense(PatrolRouteFormPage)}
      />
      <Route
        path="equipment-management/patrol-routes/:id/edit"
        element={withPageSuspense(PatrolRouteFormPage)}
      />
      <Route path="equipment-management/patrol-routes" element={withPageSuspense(PatrolRoutesPage)} />
      <Route
        path="equipment-management/maintenance-items/new"
        element={withPageSuspense(MaintenanceItemFormPage)}
      />
      <Route
        path="equipment-management/maintenance-items/:id/edit"
        element={withPageSuspense(MaintenanceItemFormPage)}
      />
      <Route path="equipment-management/maintenance-items" element={withPageSuspense(MaintenanceItemsPage)} />
      <Route
        path="equipment-management/maintenance-schemes/new"
        element={withPageSuspense(MaintenanceSchemeFormPage)}
      />
      <Route
        path="equipment-management/maintenance-schemes/:id/edit"
        element={withPageSuspense(MaintenanceSchemeFormPage)}
      />
      <Route path="equipment-management/maintenance-schemes" element={withPageSuspense(MaintenanceSchemesPage)} />
      <Route
        path="equipment-management/spot-checks/new"
        element={withPageSuspense(SpotCheckFormPage)}
      />
      <Route
        path="equipment-management/spot-checks/:id/edit"
        element={withPageSuspense(SpotCheckFormPage)}
      />
      <Route path="equipment-management/spot-checks" element={withPageSuspense(SpotChecksPage)} />
      <Route
        path="equipment-management/route-patrols/new"
        element={withPageSuspense(RoutePatrolFormPage)}
      />
      <Route
        path="equipment-management/route-patrols/:id/edit"
        element={withPageSuspense(RoutePatrolFormPage)}
      />
      <Route path="equipment-management/route-patrols" element={withPageSuspense(RoutePatrolsPage)} />
      <Route
        path="equipment-management/equipment-scrap/new"
        element={withPageSuspense(EquipmentScrapFormPage)}
      />
      <Route
        path="equipment-management/equipment-scrap/:id/edit"
        element={withPageSuspense(EquipmentScrapFormPage)}
      />
      <Route path="equipment-management/equipment-scrap" element={withPageSuspense(EquipmentScrapPage)} />
      <Route path="equipment-management/spare-parts/new" element={withPageSuspense(SparePartFormPage)} />
      <Route path="equipment-management/spare-parts/:id/edit" element={withPageSuspense(SparePartFormPage)} />
      <Route path="equipment-management/spare-parts" element={withPageSuspense(SparePartsPage)} />
      <Route
        path="equipment-management/spare-part-requisitions/new"
        element={withPageSuspense(SparePartRequisitionFormPage)}
      />
      <Route
        path="equipment-management/spare-part-requisitions/:id/edit"
        element={withPageSuspense(SparePartRequisitionFormPage)}
      />
      <Route path="equipment-management/spare-part-requisitions" element={withPageSuspense(SparePartRequisitionsPage)} />
      <Route
        path="equipment-management/equipment-transfers/new"
        element={withPageSuspense(EquipmentTransferFormPage)}
      />
      <Route
        path="equipment-management/equipment-transfers/:id/edit"
        element={withPageSuspense(EquipmentTransferFormPage)}
      />
      <Route path="equipment-management/equipment-transfers" element={withPageSuspense(EquipmentTransfersPage)} />

      {/* 排班管理路由（原绩效管理中的排班簇）；技能/计薪页已迁入轻办公人事 */}
      <Route
        path="performance/dashboard"
        element={<Navigate to="/apps/kuaizhizao/performance/holidays" replace />}
      />
      <Route path="performance/holidays/new" element={withPageSuspense(HolidayFormPage)} />
      <Route path="performance/holidays/:uuid/edit" element={withPageSuspense(HolidayFormPage)} />
      <Route path="performance/holidays" element={withPageSuspense(HolidaysPage)} />
      <Route path="performance/shifts/new" element={withPageSuspense(ShiftFormPage)} />
      <Route path="performance/shifts/:uuid/edit" element={withPageSuspense(ShiftFormPage)} />
      <Route path="performance/shifts" element={withPageSuspense(ShiftsPage)} />
      <Route path="performance/shift-rosters" element={withPageSuspense(ShiftRostersPage)} />
      <Route path="performance/work-calendar" element={withPageSuspense(WorkCalendarPage)} />
      <Route path="performance/skills" element={<Navigate to="/apps/kuaioa/hr/skills" replace />} />
      <Route
        path="performance/employee-configs"
        element={<Navigate to="/apps/kuaioa/hr/employee-configs" replace />}
      />
      <Route
        path="performance/hourly-rates"
        element={<Navigate to="/apps/kuaioa/hr/hourly-rates" replace />}
      />
      <Route
        path="performance/kpi-definitions"
        element={<Navigate to="/apps/kuaioa/hr/kpi-definitions" replace />}
      />
      <Route
        path="performance/summaries"
        element={<Navigate to="/apps/kuaioa/hr/performance-summaries" replace />}
      />
      <Route
        path="performance/reports/employee-efficiency-ranking"
        element={<Navigate to="/apps/kuaioa/hr/reports/employee-efficiency-ranking" replace />}
      />
      <Route
        path="performance/reports/piece-rate-salary-summary"
        element={<Navigate to="/apps/kuaioa/hr/reports/piece-rate-salary-summary" replace />}
      />

      {/* 仓储管理路由 */}
      <Route path="warehouse-management/dashboard" element={withPageSuspense(WarehouseDashboard)} />
      <Route path="warehouse-management/inventory" element={withPageSuspense(InventoryPage)} />
      <Route path="warehouse-management/replenishment-suggestions" element={withPageSuspense(ReplenishmentSuggestionsPage)} />
      <Route
        path="warehouse-management/inbound/entry/purchase-order/:poId"
        element={withPageSuspense(InboundPoPullEntryPage)}
      />
      <Route
        path="warehouse-management/inbound/entry/work-order/:woId"
        element={withPageSuspense(InboundWorkOrderPullEntryPage)}
      />
      <Route
        path="warehouse-management/inbound/entry/sales-order/:salesOrderId"
        element={withPageSuspense(InboundSalesReturnPullEntryPage)}
      />
      <Route
        path="warehouse-management/inbound/entry/production-return/:workOrderId"
        element={withPageSuspense(InboundProductionReturnPullEntryPage)}
      />
      <Route
        path="warehouse-management/inbound/entry/outsource-work-order/:woId"
        element={withPageSuspense(InboundOutsourcePullEntryPage)}
      />
      <Route
        path="warehouse-management/inbound/entry/receipt-notice/:noticeId"
        element={withPageSuspense(InboundReceiptNoticePullEntryPage)}
      />
      <Route path="warehouse-management/inbound/new" element={withPageSuspense(PurchaseReceiptFormPage)} />
      <Route path="warehouse-management/inbound/:id/edit" element={withPageSuspense(PurchaseReceiptFormPage)} />
      <Route
        path="warehouse-management/inbound/finished-goods/:id/edit"
        element={withPageSuspense(FinishedGoodsReceiptFormPage)}
      />
      <Route
        path="warehouse-management/inbound/semi-finished-goods/:id/edit"
        element={withPageSuspense(FinishedGoodsReceiptFormPage)}
      />
      <Route path="warehouse-management/inbound" element={withPageSuspense(InboundPage)} />
      <Route path="warehouse-management/other-inbound/new" element={withPageSuspense(OtherInboundFormPage)} />
      <Route path="warehouse-management/other-inbound/:id/edit" element={withPageSuspense(OtherInboundFormPage)} />
      <Route path="warehouse-management/other-inbound" element={withPageSuspense(OtherInboundPage)} />
      <Route path="warehouse-management/other-outbound/new" element={withPageSuspense(OtherOutboundFormPage)} />
      <Route path="warehouse-management/other-outbound/:id/edit" element={withPageSuspense(OtherOutboundFormPage)} />
      <Route path="warehouse-management/other-outbound" element={withPageSuspense(OtherOutboundPage)} />
            <Route path="warehouse-management/material-borrows/new" element={withPageSuspense(MaterialBorrowFormPage)} />
      <Route path="warehouse-management/material-borrows/:id/edit" element={withPageSuspense(MaterialBorrowFormPage)} />
      <Route path="warehouse-management/material-borrows" element={withPageSuspense(MaterialBorrowsPage)} />
            <Route path="warehouse-management/material-returns/new" element={withPageSuspense(MaterialReturnFormPage)} />
      <Route path="warehouse-management/material-returns/:id/edit" element={withPageSuspense(MaterialReturnFormPage)} />
      <Route path="warehouse-management/material-returns" element={withPageSuspense(MaterialReturnsPage)} />
      <Route
        path="sales-management/outbound/sales-delivery/new"
        element={withPageSuspense(SalesDeliveryFormPage)}
      />
      <Route
        path="sales-management/outbound/sales-delivery/:id/edit"
        element={withPageSuspense(SalesDeliveryFormPage)}
      />
      <Route
        path="warehouse-management/outbound/sales-delivery/new"
        element={withPageSuspense(SalesDeliveryFormPage)}
      />
      <Route
        path="warehouse-management/outbound/sales-delivery/:id/edit"
        element={withPageSuspense(SalesDeliveryFormPage)}
      />
      <Route
        path="warehouse-management/outbound/production-picking/:id/edit"
        element={withPageSuspense(ProductionPickingFormPage)}
      />
      <Route
        path="warehouse-management/outbound/entry/work-order/:woId"
        element={withPageSuspense(OutboundWorkOrderPullEntryPage)}
      />
      <Route
        path="warehouse-management/outbound/entry/sales-order/:soId"
        element={withPageSuspense(OutboundSalesOrderPullEntryPage)}
      />
      <Route
        path="warehouse-management/outbound/entry/outsource-work-order/:woId"
        element={withPageSuspense(OutboundOutsourcePullEntryPage)}
      />
      <Route path="warehouse-management/outbound" element={withPageSuspense(OutboundPage)} />
                  <Route
              path="warehouse-management/customer-material-registration/new"
              element={withPageSuspense(CustomerMaterialRegistrationFormPage)}
            />
            <Route
              path="warehouse-management/customer-material-registration"
              element={withPageSuspense(CustomerMaterialRegistrationPage)}
            />
      <Route path="warehouse-management/barcode-mapping-rules" element={withPageSuspense(BarcodeMappingRulesPage)} />
      <Route path="warehouse-management/initial-data" element={<Navigate to="/system/initial-data" replace />} />
            <Route path="warehouse-management/stocktaking/new" element={withPageSuspense(StocktakingFormPage)} />
      <Route path="warehouse-management/stocktaking" element={withPageSuspense(StocktakingPage)} />
            <Route
              path="warehouse-management/inventory-transfer/new"
              element={withPageSuspense(InventoryTransferFormPage)}
            />
            <Route
              path="warehouse-management/inventory-transfer/:id/edit"
              element={withPageSuspense(InventoryTransferFormPage)}
            />
            <Route
              path="warehouse-management/inventory-transfer"
              element={withPageSuspense(InventoryTransferPage)}
            />
            <Route path="warehouse-management/delivery-notes/new" element={withPageSuspense(DeliveryNoteFormPage)} />
      <Route path="warehouse-management/delivery-notes/:id/edit" element={withPageSuspense(DeliveryNoteFormPage)} />
      <Route path="warehouse-management/delivery-notes" element={withPageSuspense(DeliveryNotesPage)} />
      <Route path="warehouse-management/batching-center" element={withPageSuspense(BatchingCenterPage)} />
      <Route path="warehouse-management/material-calls" element={withPageSuspense(MaterialCallsPage)} />
                  <Route
              path="warehouse-management/assembly-orders/new"
              element={withPageSuspense(AssemblyOrdersFormPage)}
            />
            <Route
              path="warehouse-management/assembly-orders/:id/edit"
              element={withPageSuspense(AssemblyOrdersFormPage)}
            />
            <Route
              path="warehouse-management/assembly-orders"
              element={withPageSuspense(AssemblyOrdersPage)}
            />
                  <Route
              path="warehouse-management/disassembly-orders/new"
              element={withPageSuspense(DisassemblyOrdersFormPage)}
            />
            <Route
              path="warehouse-management/disassembly-orders/:id/edit"
              element={withPageSuspense(DisassemblyOrdersFormPage)}
            />
            <Route
              path="warehouse-management/disassembly-orders"
              element={withPageSuspense(DisassemblyOrdersPage)}
            />
      <Route path="warehouse-management/batch-inventory-query" element={withPageSuspense(BatchInventoryQueryPage)} />
      <Route path="warehouse-management/inventory-alert" element={withPageSuspense(InventoryAlertPage)} />
      <Route path="warehouse-management/line-side-warehouse" element={withPageSuspense(LineSideWarehousePage)} />
      <Route path="warehouse-management/backflush-records" element={withPageSuspense(BackflushRecordsPage)} />

      {/* 售后服务路由 */}
      <Route
        path="after-sales-service/dashboard"
        element={<Navigate to="/apps/kuaizhizao/after-sales-service/tickets" replace />}
      />
      <Route path="after-sales-service/tickets" element={withPageSuspense(AfterSalesTicketsPage)} />
      <Route path="after-sales-service/service-assets" element={withPageSuspense(AfterSalesServiceAssetsPage)} />
      <Route path="after-sales-service/install-execution" element={withPageSuspense(InstallExecutionPage)} />
      <Route path="after-sales-service/repair-orders" element={withPageSuspense(AfterSalesRepairOrdersPage)} />
      <Route path="after-sales-service/dispatch-orders" element={withPageSuspense(AfterSalesDispatchOrdersPage)} />
      <Route path="after-sales-service/spare-part-requisitions" element={withPageSuspense(AfterSalesSparePartRequisitionsPage)} />
      <Route path="after-sales-service/service-settlements" element={withPageSuspense(AfterSalesServiceSettlementsPage)} />
      <Route path="after-sales-service/return-visits" element={withPageSuspense(AfterSalesReturnVisitsPage)} />

      <Route path="logistics-management/carriers" element={withPageSuspense(LogisticsCarriersPage)} />
      <Route path="logistics-management/vehicles" element={withPageSuspense(LogisticsVehiclesPage)} />
      <Route path="logistics-management/drivers" element={withPageSuspense(LogisticsDriversPage)} />
      <Route path="logistics-management/freight-orders" element={withPageSuspense(LogisticsFreightOrdersPage)} />
      <Route path="logistics-management/tracking" element={withPageSuspense(LogisticsTrackingPage)} />
      <Route path="logistics-management/freight-bills" element={withPageSuspense(LogisticsFreightBillsPage)} />

      {FinanceManagementRoutes()}

      {/* 成本管理已归属快财务；旧路径跳转 */}
      <Route path="cost-management/dashboard" element={<Navigate to="/apps/kuaizhizao/finance-management/dashboard" replace />} />
      <Route path="cost-management/cost-calculations" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations" replace />} />
      <Route path="cost-management/cost-comparison" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?cat=compare" replace />} />
      <Route path="cost-management/cost-rules" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-rules" replace />} />
      <Route path="cost-management/cost-details" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?cat=trial&sub=production" replace />} />
      <Route path="cost-management/cost-optimization" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?cat=optimization" replace />} />
      <Route path="cost-management/cost-report" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-report" replace />} />
      <Route path="cost-management/production-cost" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?cat=trial&sub=production" replace />} />
      <Route path="cost-management/outsource-cost" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?tab=outsource" replace />} />
      <Route path="cost-management/purchase-cost" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?cat=trial&sub=purchase" replace />} />
      <Route path="cost-management/quality-cost" element={<Navigate to="/apps/kuaicaiwu/cost-management/cost-calculations?cat=trial&sub=quality" replace />} />

      <Route path="sales-management/reports/sales-order-query" element={withPageSuspense(SalesOrderQueryPage)} />
      <Route path="sales-management/reports/sales-delivery-detail" element={withPageSuspense(SalesDeliveryDetailPage)} />
      <Route path="sales-management/reports/sales-return-detail" element={withPageSuspense(SalesReturnDetailPage)} />
      <Route path="sales-management/reports/order-execution-tracking" element={withPageSuspense(OrderExecutionTrackingPage)} />
      <Route path="sales-management/reports/material-sales-summary" element={withPageSuspense(MaterialSalesSummaryPage)} />
      <Route path="sales-management/reports/customer-sales-summary" element={withPageSuspense(CustomerSalesSummaryPage)} />
      <Route path="sales-management/reports/customer-sales-reconciliation" element={withPageSuspense(CustomerSalesReconciliationPage)} />
      <Route path="sales-management/reports/salesperson-performance" element={withPageSuspense(SalespersonPerformancePage)} />
      <Route path="sales-management/reports/product-sales-ranking" element={withPageSuspense(ProductSalesRankingPage)} />
      <Route path="sales-management/reports/quotation-query" element={withPageSuspense(QuotationQueryPage)} />
      <Route path="sales-management/reports/contract-execution" element={withPageSuspense(ContractExecutionReportPage)} />

      {/* 计划管理报表 */}
      <Route path="plan-management/reports/demand-plan-detail" element={withPageSuspense(DemandPlanDetailPage)} />
      <Route path="plan-management/reports/material-shortage-alert" element={withPageSuspense(MaterialShortageAlertPage)} />
      <Route path="plan-management/reports/plan-fulfillment-rate" element={withPageSuspense(PlanFulfillmentRatePage)} />

      {/* 采购管理报表 */}
      <Route path="purchase-management/reports/purchase-requisition-tracking" element={withPageSuspense(PurchaseRequisitionTrackingPage)} />
      <Route path="purchase-management/reports/purchase-order-query" element={withPageSuspense(PurchaseOrderQueryPage)} />
      <Route path="purchase-management/reports/purchase-receipt-detail" element={withPageSuspense(PurchaseReceiptDetailPage)} />
      <Route path="purchase-management/reports/material-purchase-summary" element={withPageSuspense(MaterialPurchaseSummaryPage)} />
      <Route path="purchase-management/reports/purchase-order-progress" element={withPageSuspense(PurchaseOrderProgressPage)} />
      <Route path="purchase-management/reports/supplier-delivery-summary" element={withPageSuspense(SupplierDeliverySummaryPage)} />
      <Route path="purchase-management/reports/purchase-reconciliation" element={withPageSuspense(PurchaseReconciliationPage)} />

      {/* 生产执行报表 */}
      <Route path="production-execution/reports/work-order-query" element={withPageSuspense(WorkOrderQueryPage)} />
      <Route path="production-execution/reports/work-order-tracking" element={withPageSuspense(WorkOrderTrackingPage)} />
      <Route path="production-execution/reports/work-order-material-usage" element={withPageSuspense(WorkOrderMaterialUsagePage)} />
      <Route path="production-execution/reports/work-order-labor-detail" element={withPageSuspense(WorkOrderLaborDetailPage)} />
      <Route path="production-execution/reports/scrap-defect-analysis" element={withPageSuspense(ScrapDefectAnalysisPage)} />
      <Route path="production-execution/reports/first-pass-yield" element={withPageSuspense(FirstPassYieldAnalysisPage)} />
      <Route path="production-execution/reports/production-delay-warning" element={withPageSuspense(ProductionDelayWarningPage)} />
      <Route path="production-execution/reports/production-daily" element={withPageSuspense(ProductionDailySummaryPage)} />
      <Route path="production-execution/production-daily-reports" element={withPageSuspense(ProductionDailyReportsPage)} />
      <Route path="production-execution/production-daily-templates" element={withPageSuspense(ProductionDailyTemplatesPage)} />

      {/* 质量管理报表 */}
      <Route path="quality-management/reports/incoming-inspection-report" element={withPageSuspense(IncomingInspectionReportPage)} />
      <Route path="quality-management/reports/outsource-inspection-report" element={withPageSuspense(OutsourceInspectionReportPage)} />
      <Route path="quality-management/reports/process-inspection-report" element={withPageSuspense(ProcessInspectionReportPage)} />
      <Route path="quality-management/reports/finished-inspection-report" element={withPageSuspense(FinishedInspectionReportPage)} />
      <Route path="quality-management/reports/quality-patrol-report" element={withPageSuspense(QualityPatrolReportPage)} />
      <Route path="quality-management/reports/quality-exception-tracking" element={withPageSuspense(QualityExceptionTrackingPage)} />
      <Route path="quality-management/reports/nonconforming-summary" element={withPageSuspense(NonconformingSummaryPage)} />
      <Route path="quality-management/reports/quality-rate-trend" element={withPageSuspense(QualityRateTrendPage)} />
      <Route
        path="quality-management/reports/quality-complaint-analysis"
        element={withPageSuspense(QualityComplaintAnalysisPage)}
      />

      {/* 设备管理报表 */}
      <Route path="equipment-management/reports/equipment-maintenance-detail" element={withPageSuspense(EquipmentMaintenanceDetailPage)} />
      <Route path="equipment-management/reports/equipment-maintenance-plan" element={withPageSuspense(EquipmentMaintenancePlanPage)} />
      <Route path="equipment-management/reports/equipment-fault-analysis" element={withPageSuspense(EquipmentFaultAnalysisPage)} />
      <Route path="equipment-management/reports/equipment-status-log" element={withPageSuspense(EquipmentStatusLogPage)} />
      <Route path="equipment-management/reports/equipment-spot-check-summary" element={withPageSuspense(EquipmentSpotCheckSummaryPage)} />
      <Route path="equipment-management/reports/equipment-route-patrol-summary" element={withPageSuspense(EquipmentRoutePatrolSummaryPage)} />
      <Route path="equipment-management/reports/equipment-mttr-mtbf" element={withPageSuspense(EquipmentMttrMtbfAnalysisPage)} />
      <Route path="equipment-management/reports/mold-trial-records" element={withPageSuspense(MoldTrialRecordsReportPage)} />
      <Route path="equipment-management/reports/mold-maintenance-alerts" element={withPageSuspense(MoldMaintenanceAlertsReportPage)} />
      <Route path="equipment-management/reports/mold-borrow-return-log" element={withPageSuspense(MoldBorrowReturnLogReportPage)} />
      <Route path="equipment-management/reports/mold-repair-analysis" element={withPageSuspense(MoldRepairAnalysisReportPage)} />
      <Route path="equipment-management/reports/tool-maintenance-alerts" element={withPageSuspense(ToolMaintenanceAlertsReportPage)} />
      <Route path="equipment-management/reports/tool-calibration-alerts" element={withPageSuspense(ToolCalibrationAlertsReportPage)} />
      <Route path="equipment-management/reports/tool-borrow-return-log" element={withPageSuspense(ToolBorrowReturnLogReportPage)} />
      <Route path="equipment-management/reports/tool-repair-analysis" element={withPageSuspense(ToolRepairAnalysisReportPage)} />

      {/* 仓储管理报表 */}
      <Route path="warehouse-management/reports/inventory-summary" element={withPageSuspense(InventorySummaryPage)} />
      <Route path="warehouse-management/reports/inventory-ledger" element={withPageSuspense(InventoryLedgerPage)} />
      <Route path="warehouse-management/reports/inbound-summary" element={withPageSuspense(InboundDetailPage)} />
      <Route path="warehouse-management/reports/outbound-summary" element={withPageSuspense(OutboundDetailPage)} />
      <Route path="warehouse-management/reports/slow-moving-inventory" element={withPageSuspense(SlowMovingInventoryPage)} />
      <Route path="warehouse-management/reports/fifo-exception-audit" element={withPageSuspense(FifoExceptionAuditPage)} />
      <Route path="warehouse-management/reports/stocktaking-history" element={withPageSuspense(StocktakingHistoryPage)} />
      <Route path="warehouse-management/reports/transfer-tracking" element={withPageSuspense(TransferTrackingPage)} />

      {/* 详情抽屉时间显示：不进菜单，仅地址栏 /apps/kuaizhizao/timeconfig */}
      <Route path="timeconfig" element={withPageSuspense(TimeconfigPage)} />
      {/* 流程造数：不进菜单，仅手输 /apps/kuaizhizao/app-management/flow-data-generate */}
      {FlowDataGeneratePage ? (
        <Route
          path="app-management/flow-data-generate"
          element={withPageSuspense(FlowDataGeneratePage)}
        />
      ) : null}
      {/* 默认路由 - 应用首页 */}
      <Route path="" element={withPageSuspense(MESDashboard)} />
      </Routes>
    </LinkedDocumentDetailProvider>
  );
};

export default KuaizhizaoApp;
