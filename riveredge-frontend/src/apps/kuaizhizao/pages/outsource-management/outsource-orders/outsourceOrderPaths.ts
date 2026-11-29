export const OUTSOURCE_ORDER_LIST_PATH = '/apps/kuaizhizao/outsource-management/outsource-orders';

export const outsourceOrderEditPath = (id: number) =>
  `${OUTSOURCE_ORDER_LIST_PATH}/${Number(id)}/edit`;

export const outsourceOrderCreatePath = (
  workOrderId: number,
  workOrderOperationId: number,
) =>
  `${OUTSOURCE_ORDER_LIST_PATH}/new?work_order_id=${Number(workOrderId)}&work_order_operation_id=${Number(workOrderOperationId)}`;