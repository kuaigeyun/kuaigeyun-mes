export const TOOL_REPAIR_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-repairs';

export const toolRepairCreatePath = () => `${TOOL_REPAIR_LIST_PATH}/new`;

export const toolRepairEditPath = (id: number) =>
  `${TOOL_REPAIR_LIST_PATH}/${Number(id)}/edit`;