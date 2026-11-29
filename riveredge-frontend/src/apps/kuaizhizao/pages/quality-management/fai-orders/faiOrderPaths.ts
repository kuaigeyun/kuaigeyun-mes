export const FAI_ORDER_LIST_PATH = '/apps/kuaizhizao/quality-management/fai-orders';

export const faiOrderCreatePath = () => `${FAI_ORDER_LIST_PATH}/new`;

export const faiOrderEditPath = (id: number) => `${FAI_ORDER_LIST_PATH}/${Number(id)}/edit`;