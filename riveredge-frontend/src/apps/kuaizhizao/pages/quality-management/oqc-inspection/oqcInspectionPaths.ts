export const OQC_INSPECTION_LIST_PATH = '/apps/kuaizhizao/quality-management/oqc-inspection';

export const oqcInspectionConductPath = (id: number) =>
  `${OQC_INSPECTION_LIST_PATH}/${Number(id)}/conduct`;