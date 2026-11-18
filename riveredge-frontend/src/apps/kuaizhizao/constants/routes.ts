/**
 * 快格轻制造 - 路由路径常量
 *
 * 约定说明（与 pages/ 目录一一对应，无重复）：
 * - 文件路径: pages/{routePath}/index.tsx
 * - 路由 path: {routePath}（在 index.tsx 中配置）
 * - 完整 URL: /apps/kuaizhizao/{routePath}
 *
 * 例如采购申请：
 * - 文件: pages/purchase-management/purchase-requisitions/index.tsx
 * - 路由: purchase-management/purchase-requisitions
 * - 完整 URL: /apps/kuaizhizao/purchase-management/purchase-requisitions
 */

const APP_BASE = '/apps/kuaizhizao';

/** 完整 URL（用于 navigate、Link、菜单 path 等） */
export const ROUTES = {
  PURCHASE_REQUISITIONS: `${APP_BASE}/purchase-management/purchase-requisitions`,
  PURCHASE_INQUIRIES: `${APP_BASE}/purchase-management/purchase-inquiries`,
  PURCHASE_ORDERS: `${APP_BASE}/purchase-management/purchase-orders`,
  RECEIPT_NOTICES: `${APP_BASE}/purchase-management/receipt-notices`,
  PURCHASE_RETURNS: `${APP_BASE}/purchase-management/purchase-returns`,
  SALES_ORDERS: `${APP_BASE}/sales-management/sales-orders`,
  AFTER_SALES_TICKETS: `${APP_BASE}/after-sales-service/tickets`,
  AFTER_SALES_SERVICE_ASSETS: `${APP_BASE}/after-sales-service/service-assets`,
  AFTER_SALES_INSTALL_EXECUTION: `${APP_BASE}/after-sales-service/install-execution`,
  AFTER_SALES_REPAIR_ORDERS: `${APP_BASE}/after-sales-service/repair-orders`,
  AFTER_SALES_DISPATCH_ORDERS: `${APP_BASE}/after-sales-service/dispatch-orders`,
  AFTER_SALES_SPARE_PART_REQUISITIONS: `${APP_BASE}/after-sales-service/spare-part-requisitions`,
  AFTER_SALES_SERVICE_SETTLEMENTS: `${APP_BASE}/after-sales-service/service-settlements`,
  AFTER_SALES_RETURN_VISITS: `${APP_BASE}/after-sales-service/return-visits`,
  SALES_FORECASTS: `${APP_BASE}/sales-management/sales-forecasts`,
  SALES_RETURNS: `${APP_BASE}/sales-management/sales-returns`,
  SHIPMENT_NOTICES: `${APP_BASE}/sales-management/shipment-notices`,
  QUOTATIONS: `${APP_BASE}/sales-management/quotations`,
  DEMAND_MANAGEMENT: `${APP_BASE}/plan-management/demand-management`,
  DEMAND_COMPUTATION: `${APP_BASE}/plan-management/demand-computation`,
  WORK_ORDERS: `${APP_BASE}/production-execution/work-orders`,
  OUTSOURCE_WORK_ORDERS: `${APP_BASE}/outsource-management/outsource-work-orders`,
  OUTSOURCE_ORDERS: `${APP_BASE}/outsource-management/outsource-orders`,
  OUTSOURCE_RECEIPT: `${APP_BASE}/outsource-management/outsource-receipt`,
  OUTSOURCE_SETTLEMENTS: `${APP_BASE}/outsource-management/settlements`,
  REPORTING: `${APP_BASE}/production-execution/reporting`,
  PACKING_BINDING: `${APP_BASE}/production-execution/packing-binding`,
  INSTALL_EXECUTION: `${APP_BASE}/after-sales-service/install-execution`,
  REWORK_ORDERS: `${APP_BASE}/production-execution/rework-orders`,
  INCOMING_INSPECTION: `${APP_BASE}/quality-management/incoming-inspection`,
  PROCESS_INSPECTION: `${APP_BASE}/quality-management/process-inspection`,
  FINISHED_GOODS_INSPECTION: `${APP_BASE}/quality-management/finished-goods-inspection`,
  OQC_INSPECTION: `${APP_BASE}/quality-management/oqc-inspection`,
  EQUIPMENT: `${APP_BASE}/equipment-management/equipment`,
  EQUIPMENT_FAULTS: `${APP_BASE}/equipment-management/equipment-faults`,
  EQUIPMENT_SPOT_CHECKS: `${APP_BASE}/equipment-management/spot-checks`,
  EQUIPMENT_ROUTE_PATROLS: `${APP_BASE}/equipment-management/route-patrols`,
  EQUIPMENT_REPAIRS: `${APP_BASE}/equipment-management/equipment-repairs`,
  MAINTENANCE_PLANS: `${APP_BASE}/equipment-management/maintenance-plans`,
  MAINTENANCE_EXECUTIONS: `${APP_BASE}/equipment-management/maintenance-executions`,
  MAINTENANCE_REMINDERS: `${APP_BASE}/equipment-management/maintenance-reminders`,
  EQUIPMENT_STATUS: `${APP_BASE}/equipment-management/equipment-status`,
  MOLDS: `${APP_BASE}/equipment-management/molds`,
  TOOL_LEDGER: `${APP_BASE}/equipment-management/tool-ledger`,
  /** 仓储管理 */
  WM_INBOUND: `${APP_BASE}/warehouse-management/inbound`,
  WM_OUTBOUND: `${APP_BASE}/warehouse-management/outbound`,
  WM_OTHER_INBOUND: `${APP_BASE}/warehouse-management/other-inbound`,
  WM_OTHER_OUTBOUND: `${APP_BASE}/warehouse-management/other-outbound`,
  WM_MATERIAL_BORROWS: `${APP_BASE}/warehouse-management/material-borrows`,
  WM_MATERIAL_RETURNS: `${APP_BASE}/warehouse-management/material-returns`,
  WM_DELIVERY_NOTES: `${APP_BASE}/warehouse-management/delivery-notes`,
  WM_STOCKTAKING: `${APP_BASE}/warehouse-management/stocktaking`,
  WM_INVENTORY_TRANSFER: `${APP_BASE}/warehouse-management/inventory-transfer`,
  /** 物流管理 */
  LOGISTICS_TRACKING: `${APP_BASE}/logistics-management/tracking`,
  LOGISTICS_FREIGHT_ORDERS: `${APP_BASE}/logistics-management/freight-orders`,
  /** 绩效管理 */
  PERF_HOLIDAYS: `${APP_BASE}/performance/holidays`,
  PERF_SHIFTS: `${APP_BASE}/performance/shifts`,
  PERF_SHIFT_ROSTERS: `${APP_BASE}/performance/shift-rosters`,
  PERF_WORK_CALENDAR: `${APP_BASE}/performance/work-calendar`,
  PERF_SKILLS: `${APP_BASE}/performance/skills`,
  PERF_SUMMARIES: `${APP_BASE}/performance/summaries`,
} as const;

/** 报修维修列表或详情抽屉深链（与 equipment-faults 页 ?uuid= 契约一致） */
export function buildEquipmentFaultDetailPath(uuid?: string | null): string {
  if (uuid?.trim()) {
    return `${ROUTES.EQUIPMENT_FAULTS}?uuid=${encodeURIComponent(uuid.trim())}`;
  }
  return ROUTES.EQUIPMENT_FAULTS;
}

/** 点检单列表或详情深链 */
export function buildEquipmentSpotCheckDetailPath(uuid?: string | null): string {
  if (uuid?.trim()) {
    return `${ROUTES.EQUIPMENT_SPOT_CHECKS}?uuid=${encodeURIComponent(uuid.trim())}`;
  }
  return ROUTES.EQUIPMENT_SPOT_CHECKS;
}

/** 运维看板预警 link_path + link_uuid 合成可导航地址 */
export function resolveEquipmentBoardAlertLink(row: {
  link_path?: string | null;
  link_uuid?: string | null;
}): string | undefined {
  const path = row.link_path?.trim();
  if (!path) return undefined;
  const uuid = row.link_uuid?.trim();
  if (!uuid) return path;
  if (path.includes('equipment-faults')) return buildEquipmentFaultDetailPath(uuid);
  if (path.includes('spot-checks')) return buildEquipmentSpotCheckDetailPath(uuid);
  return path;
}

export { APP_BASE };
