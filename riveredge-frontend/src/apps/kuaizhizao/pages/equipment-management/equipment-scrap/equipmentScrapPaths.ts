export const EQUIPMENT_SCRAP_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-scrap';

export const equipmentScrapCreatePath = () => `${EQUIPMENT_SCRAP_LIST_PATH}/new`;

export const equipmentScrapEditPath = (id: number) =>
  `${EQUIPMENT_SCRAP_LIST_PATH}/${Number(id)}/edit`;