export const EIGHT_D_REPORT_LIST_PATH = '/apps/kuaizhizao/quality-management/eight-d-reports';

export const eightDReportCreatePath = () => `${EIGHT_D_REPORT_LIST_PATH}/new`;

export const eightDReportEditPath = (id: number) =>
  `${EIGHT_D_REPORT_LIST_PATH}/${Number(id)}/edit`;

export const eightDReportWorkbenchPath = (id: number) =>
  `${EIGHT_D_REPORT_LIST_PATH}/${Number(id)}`;