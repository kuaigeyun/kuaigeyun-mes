export const TOOL_SCRAP_APPLICATION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/tool-scrap-applications';

export const toolScrapApplicationCreatePath = () => `${TOOL_SCRAP_APPLICATION_LIST_PATH}/new`;

export const toolScrapApplicationEditPath = (id: number) =>
  `${TOOL_SCRAP_APPLICATION_LIST_PATH}/${Number(id)}/edit`;