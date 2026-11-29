export const MAINTENANCE_PLAN_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/maintenance-plans';

export const maintenancePlanCreatePath = () => `${MAINTENANCE_PLAN_LIST_PATH}/new`;

export const maintenancePlanEditPath = (uuid: string) =>
  `${MAINTENANCE_PLAN_LIST_PATH}/${encodeURIComponent(uuid)}/edit`;