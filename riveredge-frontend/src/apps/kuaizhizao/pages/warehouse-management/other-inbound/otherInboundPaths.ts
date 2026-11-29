export const OTHER_INBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/other-inbound';

export const otherInboundCreatePath = () => `${OTHER_INBOUND_LIST_PATH}/new`;

export const otherInboundEditPath = (id: number) =>
  `${OTHER_INBOUND_LIST_PATH}/${Number(id)}/edit`;