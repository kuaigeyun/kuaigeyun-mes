export const MAINTENANCE_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/maintenance-schemes';

export const maintenanceSchemeCreatePath = () => `${MAINTENANCE_SCHEME_LIST_PATH}/new`;

export const maintenanceSchemeEditPath = (id: number) =>
  `${MAINTENANCE_SCHEME_LIST_PATH}/${Number(id)}/edit`;