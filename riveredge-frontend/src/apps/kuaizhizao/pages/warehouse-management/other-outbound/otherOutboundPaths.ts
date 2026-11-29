export const OTHER_OUTBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/other-outbound';

export const otherOutboundCreatePath = () => `${OTHER_OUTBOUND_LIST_PATH}/new`;

export const otherOutboundEditPath = (id: number) =>
  `${OTHER_OUTBOUND_LIST_PATH}/${Number(id)}/edit`;