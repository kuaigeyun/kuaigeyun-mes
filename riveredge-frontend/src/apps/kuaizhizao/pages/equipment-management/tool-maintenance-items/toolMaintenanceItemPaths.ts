export const TOOL_MAINTENANCE_ITEM_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-maintenance-items';

export const toolMaintenanceItemCreatePath = () => `${TOOL_MAINTENANCE_ITEM_LIST_PATH}/new`;

export const toolMaintenanceItemEditPath = (id: number) =>
  `${TOOL_MAINTENANCE_ITEM_LIST_PATH}/${Number(id)}/edit`;