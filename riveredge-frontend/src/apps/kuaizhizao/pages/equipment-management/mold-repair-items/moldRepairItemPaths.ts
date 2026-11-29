export const MOLD_REPAIR_ITEM_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-repair-items';

export const moldRepairItemCreatePath = () => `${MOLD_REPAIR_ITEM_LIST_PATH}/new`;

export const moldRepairItemEditPath = (id: number) =>
  `${MOLD_REPAIR_ITEM_LIST_PATH}/${Number(id)}/edit`;