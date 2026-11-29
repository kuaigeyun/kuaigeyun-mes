export const EQUIPMENT_ACCEPTANCE_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-acceptances';

export const equipmentAcceptanceCreatePath = () => `${EQUIPMENT_ACCEPTANCE_LIST_PATH}/new`;

export const equipmentAcceptanceEditPath = (id: number) =>
  `${EQUIPMENT_ACCEPTANCE_LIST_PATH}/${Number(id)}/edit`;