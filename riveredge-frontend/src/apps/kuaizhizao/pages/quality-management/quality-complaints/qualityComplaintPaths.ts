export const QUALITY_COMPLAINT_LIST_PATH = '/apps/kuaizhizao/quality-management/quality-complaints';

export const qualityComplaintCreatePath = () => `${QUALITY_COMPLAINT_LIST_PATH}/new`;

export const qualityComplaintEditPath = (id: number) =>
  `${QUALITY_COMPLAINT_LIST_PATH}/${Number(id)}/edit`;