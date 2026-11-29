export const MOLD_MAINTENANCE_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-maintenance-schemes';

export const moldMaintenanceSchemeCreatePath = () => `${MOLD_MAINTENANCE_SCHEME_LIST_PATH}/new`;

export const moldMaintenanceSchemeEditPath = (id: number) =>
  `${MOLD_MAINTENANCE_SCHEME_LIST_PATH}/${Number(id)}/edit`;