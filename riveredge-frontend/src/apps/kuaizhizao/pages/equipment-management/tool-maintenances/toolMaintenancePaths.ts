export const TOOL_MAINTENANCE_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-maintenances';

export const toolMaintenanceCreatePath = () => `${TOOL_MAINTENANCE_LIST_PATH}/new`;

export const toolMaintenanceEditPath = (id: number) =>
  `${TOOL_MAINTENANCE_LIST_PATH}/${Number(id)}/edit`;

export const toolMaintenanceCreatePathWithTool = (toolId: number) => {
  const qs = new URLSearchParams();
  qs.set('tool_id', String(toolId));
  return `${toolMaintenanceCreatePath()}?${qs.toString()}`;
};