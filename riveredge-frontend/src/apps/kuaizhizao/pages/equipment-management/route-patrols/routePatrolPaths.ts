export const ROUTE_PATROL_LIST_PATH = '/apps/kuaizhizao/equipment-management/route-patrols';

export const routePatrolCreatePath = () => `${ROUTE_PATROL_LIST_PATH}/new`;

export const routePatrolEditPath = (id: number) =>
  `${ROUTE_PATROL_LIST_PATH}/${Number(id)}/edit`;