export const INSPECTION_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/inspection-schemes';

export const inspectionSchemeCreatePath = () => `${INSPECTION_SCHEME_LIST_PATH}/new`;

export const inspectionSchemeEditPath = (id: number) =>
  `${INSPECTION_SCHEME_LIST_PATH}/${Number(id)}/edit`;