export const SPOT_CHECK_LIST_PATH = '/apps/kuaizhizao/equipment-management/spot-checks';

export const spotCheckCreatePath = () => `${SPOT_CHECK_LIST_PATH}/new`;

export const spotCheckEditPath = (id: number) =>
  `${SPOT_CHECK_LIST_PATH}/${Number(id)}/edit`;