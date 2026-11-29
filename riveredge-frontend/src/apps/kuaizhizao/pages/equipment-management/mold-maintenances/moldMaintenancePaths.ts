export const MOLD_MAINTENANCE_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-maintenances';

export const moldMaintenanceCreatePath = () => `${MOLD_MAINTENANCE_LIST_PATH}/new`;

export const moldMaintenanceEditPath = (id: number) =>
  `${MOLD_MAINTENANCE_LIST_PATH}/${Number(id)}/edit`;