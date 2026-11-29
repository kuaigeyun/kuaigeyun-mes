export const OUTSOURCE_INSPECTION_LIST_PATH =
  '/apps/kuaizhizao/quality-management/outsource-inspection';

export const outsourceInspectionConductPath = (id: number) =>
  `${OUTSOURCE_INSPECTION_LIST_PATH}/${Number(id)}/conduct`;