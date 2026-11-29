export const FINISHED_GOODS_INSPECTION_LIST_PATH =
  '/apps/kuaizhizao/quality-management/finished-goods-inspection';

export const finishedGoodsInspectionConductPath = (id: number) =>
  `${FINISHED_GOODS_INSPECTION_LIST_PATH}/${Number(id)}/conduct`;