export const HOURLY_RATE_LIST_PATH = '/apps/kuaioa/hr/hourly-rates';

export const hourlyRateCreatePath = () => `${HOURLY_RATE_LIST_PATH}/new`;

export const hourlyRateEditPath = (id: number) =>
  `${HOURLY_RATE_LIST_PATH}/${Number(id)}/edit`;