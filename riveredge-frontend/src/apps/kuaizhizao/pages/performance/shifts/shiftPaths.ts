export const SHIFT_LIST_PATH = '/apps/kuaizhizao/performance/shifts';

export const shiftCreatePath = () => `${SHIFT_LIST_PATH}/new`;

export const shiftEditPath = (uuid: string) =>
  `${SHIFT_LIST_PATH}/${encodeURIComponent(String(uuid).trim())}/edit`;