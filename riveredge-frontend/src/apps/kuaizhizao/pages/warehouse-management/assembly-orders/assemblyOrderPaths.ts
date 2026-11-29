export const ASSEMBLY_ORDER_LIST_PATH =
  '/apps/kuaizhizao/warehouse-management/assembly-orders';

export const assemblyOrderCreatePath = () => `${ASSEMBLY_ORDER_LIST_PATH}/new`;

export const assemblyOrderEditPath = (id: number) =>
  `${ASSEMBLY_ORDER_LIST_PATH}/${Number(id)}/edit`;