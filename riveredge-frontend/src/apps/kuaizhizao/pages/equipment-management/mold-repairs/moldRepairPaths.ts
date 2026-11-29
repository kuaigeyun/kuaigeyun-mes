export const MOLD_REPAIR_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-repairs';

export const moldRepairCreatePath = () => `${MOLD_REPAIR_LIST_PATH}/new`;

export const moldRepairEditPath = (id: number) =>
  `${MOLD_REPAIR_LIST_PATH}/${Number(id)}/edit`;