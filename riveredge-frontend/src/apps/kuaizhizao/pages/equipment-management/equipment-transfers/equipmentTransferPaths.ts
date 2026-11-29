export const EQUIPMENT_TRANSFER_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-transfers';

export const equipmentTransferCreatePath = () => `${EQUIPMENT_TRANSFER_LIST_PATH}/new`;

export const equipmentTransferEditPath = (id: number) =>
  `${EQUIPMENT_TRANSFER_LIST_PATH}/${Number(id)}/edit`;