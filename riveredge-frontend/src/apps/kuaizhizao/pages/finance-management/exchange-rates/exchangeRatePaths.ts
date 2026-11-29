export const EXCHANGE_RATE_LIST_PATH = '/apps/kuaizhizao/finance-management/exchange-rates';

export const exchangeRateCreatePath = () => `${EXCHANGE_RATE_LIST_PATH}/new`;

export const exchangeRateEditPath = (id: number) =>
  `${EXCHANGE_RATE_LIST_PATH}/${Number(id)}/edit`;