export const MOLD_TRIAL_LIST_PATH = '/apps/kuaizhizao/equipment-management/mold-trials';

export const moldTrialCreatePath = () => `${MOLD_TRIAL_LIST_PATH}/new`;

export const moldTrialEditPath = (id: number) =>
  `${MOLD_TRIAL_LIST_PATH}/${Number(id)}/edit`;