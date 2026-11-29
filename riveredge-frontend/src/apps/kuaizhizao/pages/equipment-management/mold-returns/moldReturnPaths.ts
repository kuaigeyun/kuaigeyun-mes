export const MOLD_RETURN_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-returns';

export const moldReturnCreatePath = () => `${MOLD_RETURN_LIST_PATH}/new`;

export const moldReturnEditPath = (id: number) =>
  `${MOLD_RETURN_LIST_PATH}/${Number(id)}/edit`;