export const MOLD_REPAIR_SCHEME_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/mold-repair-schemes';

export const moldRepairSchemeCreatePath = () => `${MOLD_REPAIR_SCHEME_LIST_PATH}/new`;

export const moldRepairSchemeEditPath = (id: number) =>
  `${MOLD_REPAIR_SCHEME_LIST_PATH}/${Number(id)}/edit`;