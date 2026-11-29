export const TOOL_BORROW_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-borrows';

export const toolBorrowCreatePath = () => `${TOOL_BORROW_LIST_PATH}/new`;

export const toolBorrowEditPath = (id: number) =>
  `${TOOL_BORROW_LIST_PATH}/${Number(id)}/edit`;