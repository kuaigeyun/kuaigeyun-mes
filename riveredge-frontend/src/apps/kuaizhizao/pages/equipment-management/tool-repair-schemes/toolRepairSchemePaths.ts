export const TOOL_REPAIR_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-repair-schemes';

export const toolRepairSchemeCreatePath = () => `${TOOL_REPAIR_SCHEME_LIST_PATH}/new`;

export const toolRepairSchemeEditPath = (id: number) =>
  `${TOOL_REPAIR_SCHEME_LIST_PATH}/${Number(id)}/edit`;