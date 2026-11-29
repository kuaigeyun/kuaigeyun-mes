export const INSPECTION_ITEM_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/inspection-items';

export const inspectionItemCreatePath = () => `${INSPECTION_ITEM_LIST_PATH}/new`;

export const inspectionItemEditPath = (id: number) =>
  `${INSPECTION_ITEM_LIST_PATH}/${Number(id)}/edit`;