export const MOLD_SCRAP_APPLICATION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-scrap-applications';

export const moldScrapApplicationCreatePath = () => `${MOLD_SCRAP_APPLICATION_LIST_PATH}/new`;

export const moldScrapApplicationEditPath = (id: number) =>
  `${MOLD_SCRAP_APPLICATION_LIST_PATH}/${Number(id)}/edit`;