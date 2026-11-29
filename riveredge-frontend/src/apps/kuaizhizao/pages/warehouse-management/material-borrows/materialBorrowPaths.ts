export const MATERIAL_BORROW_LIST_PATH = '/apps/kuaizhizao/warehouse-management/material-borrows';

export const materialBorrowCreatePath = () => `${MATERIAL_BORROW_LIST_PATH}/new`;

export const materialBorrowEditPath = (id: number) =>
  `${MATERIAL_BORROW_LIST_PATH}/${Number(id)}/edit`;