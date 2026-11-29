export const QUALITY_PATROL_LIST_PATH = '/apps/kuaizhizao/quality-management/quality-patrol';

export const qualityPatrolCreatePath = () => `${QUALITY_PATROL_LIST_PATH}/new`;

export const qualityPatrolConductPath = (id: number) =>
  `${QUALITY_PATROL_LIST_PATH}/${Number(id)}/conduct`;