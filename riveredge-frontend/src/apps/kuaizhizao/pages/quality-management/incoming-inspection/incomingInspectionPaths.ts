export const INCOMING_INSPECTION_LIST_PATH =
  '/apps/kuaizhizao/quality-management/incoming-inspection';

export const incomingInspectionConductPath = (id: number) =>
  `${INCOMING_INSPECTION_LIST_PATH}/${Number(id)}/conduct`;