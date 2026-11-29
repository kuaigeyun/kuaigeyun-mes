export const MOLD_MAINTENANCE_ITEM_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-maintenance-items';

export const moldMaintenanceItemCreatePath = () => `${MOLD_MAINTENANCE_ITEM_LIST_PATH}/new`;

export const moldMaintenanceItemEditPath = (id: number) =>
  `${MOLD_MAINTENANCE_ITEM_LIST_PATH}/${Number(id)}/edit`;