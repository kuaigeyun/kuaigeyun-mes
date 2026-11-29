export const OUTSOURCE_WORK_ORDER_LIST_PATH =
  '/apps/kuaizhizao/outsource-management/outsource-work-orders';

export const outsourceWorkOrderCreatePath = () => `${OUTSOURCE_WORK_ORDER_LIST_PATH}/new`;

export const outsourceWorkOrderEditPath = (id: number) =>
  `${OUTSOURCE_WORK_ORDER_LIST_PATH}/${Number(id)}/edit`;