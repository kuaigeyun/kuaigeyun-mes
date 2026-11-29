export const QUALITY_INSPECTION_ITEM_LIST_PATH =
  '/apps/kuaizhizao/quality-management/inspection-items';

export const qualityInspectionItemCreatePath = () => `${QUALITY_INSPECTION_ITEM_LIST_PATH}/new`;

export const qualityInspectionItemEditPath = (id: number) =>
  `${QUALITY_INSPECTION_ITEM_LIST_PATH}/${Number(id)}/edit`;