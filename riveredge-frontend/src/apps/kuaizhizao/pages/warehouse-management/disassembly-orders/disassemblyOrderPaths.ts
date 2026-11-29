export const DISASSEMBLY_ORDER_LIST_PATH =
  '/apps/kuaizhizao/warehouse-management/disassembly-orders';

export const disassemblyOrderCreatePath = () => `${DISASSEMBLY_ORDER_LIST_PATH}/new`;

export const disassemblyOrderEditPath = (id: number) =>
  `${DISASSEMBLY_ORDER_LIST_PATH}/${Number(id)}/edit`;