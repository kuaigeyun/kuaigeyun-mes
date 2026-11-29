export const TOOL_MAINTENANCE_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-maintenance-schemes';

export const toolMaintenanceSchemeCreatePath = () => `${TOOL_MAINTENANCE_SCHEME_LIST_PATH}/new`;

export const toolMaintenanceSchemeEditPath = (id: number) =>
  `${TOOL_MAINTENANCE_SCHEME_LIST_PATH}/${Number(id)}/edit`;