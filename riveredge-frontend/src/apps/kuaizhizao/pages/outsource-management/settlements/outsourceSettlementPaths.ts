export const OUTSOURCE_SETTLEMENT_LIST_PATH = '/apps/kuaizhizao/outsource-management/settlements';

export const outsourceSettlementCreatePath = () => `${OUTSOURCE_SETTLEMENT_LIST_PATH}/new`;

export const outsourceSettlementEditPath = (id: number) =>
  `${OUTSOURCE_SETTLEMENT_LIST_PATH}/${Number(id)}/edit`;