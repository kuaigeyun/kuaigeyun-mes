export const HOLIDAY_LIST_PATH = '/apps/kuaizhizao/performance/holidays';

export const holidayCreatePath = () => `${HOLIDAY_LIST_PATH}/new`;

export const holidayEditPath = (uuid: string) =>
  `${HOLIDAY_LIST_PATH}/${encodeURIComponent(String(uuid).trim())}/edit`;