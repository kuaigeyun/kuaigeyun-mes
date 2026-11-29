export const MOLD_BORROW_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-borrows';

export const moldBorrowCreatePath = () => `${MOLD_BORROW_LIST_PATH}/new`;

export const moldBorrowEditPath = (id: number) =>
  `${MOLD_BORROW_LIST_PATH}/${Number(id)}/edit`;