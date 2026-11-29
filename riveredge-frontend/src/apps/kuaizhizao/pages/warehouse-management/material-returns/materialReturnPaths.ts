export const MATERIAL_RETURN_LIST_PATH = '/apps/kuaizhizao/warehouse-management/material-returns';

export const materialReturnCreatePath = () => `${MATERIAL_RETURN_LIST_PATH}/new`;

export const materialReturnEditPath = (id: number) =>
  `${MATERIAL_RETURN_LIST_PATH}/${Number(id)}/edit`;