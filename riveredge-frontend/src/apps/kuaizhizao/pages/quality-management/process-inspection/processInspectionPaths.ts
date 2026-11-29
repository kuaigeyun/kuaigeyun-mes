export const PROCESS_INSPECTION_LIST_PATH =
  '/apps/kuaizhizao/quality-management/process-inspection';

export const processInspectionConductPath = (id: number) =>
  `${PROCESS_INSPECTION_LIST_PATH}/${Number(id)}/conduct`;