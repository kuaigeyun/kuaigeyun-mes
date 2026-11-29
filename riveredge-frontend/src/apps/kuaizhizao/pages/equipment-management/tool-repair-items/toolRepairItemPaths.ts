export const TOOL_REPAIR_ITEM_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-repair-items';

export const toolRepairItemCreatePath = () => `${TOOL_REPAIR_ITEM_LIST_PATH}/new`;

export const toolRepairItemEditPath = (id: number) =>
  `${TOOL_REPAIR_ITEM_LIST_PATH}/${Number(id)}/edit`;