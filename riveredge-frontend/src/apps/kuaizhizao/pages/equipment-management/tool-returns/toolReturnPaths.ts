export const TOOL_RETURN_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-returns';

export const toolReturnCreatePath = () => `${TOOL_RETURN_LIST_PATH}/new`;

export const toolReturnEditPath = (id: number) =>
  `${TOOL_RETURN_LIST_PATH}/${Number(id)}/edit`;

export const toolReturnCreatePathWithBorrow = (borrowId: number) => {
  const qs = new URLSearchParams();
  qs.set('borrow_id', String(borrowId));
  return `${toolReturnCreatePath()}?${qs.toString()}`;
};