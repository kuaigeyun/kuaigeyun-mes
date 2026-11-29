export const REWORK_ORDER_LIST_PATH = '/apps/kuaizhizao/production-execution/rework-orders';

export const reworkOrderEditPath = (id: number) =>
  `${REWORK_ORDER_LIST_PATH}/${Number(id)}/edit`;

export const reworkOrderCreatePath = (workOrderId: number) =>
  `${REWORK_ORDER_LIST_PATH}/new?work_order_id=${Number(workOrderId)}`;