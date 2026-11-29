export const MAINTENANCE_ITEM_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/maintenance-items';

export const maintenanceItemCreatePath = () => `${MAINTENANCE_ITEM_LIST_PATH}/new`;

export const maintenanceItemEditPath = (id: number) =>
  `${MAINTENANCE_ITEM_LIST_PATH}/${Number(id)}/edit`;