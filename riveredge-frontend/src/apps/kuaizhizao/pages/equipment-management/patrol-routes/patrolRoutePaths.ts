export const PATROL_ROUTE_LIST_PATH = '/apps/kuaizhizao/equipment-management/patrol-routes';

export const patrolRouteCreatePath = () => `${PATROL_ROUTE_LIST_PATH}/new`;

export const patrolRouteEditPath = (id: number) =>
  `${PATROL_ROUTE_LIST_PATH}/${Number(id)}/edit`;