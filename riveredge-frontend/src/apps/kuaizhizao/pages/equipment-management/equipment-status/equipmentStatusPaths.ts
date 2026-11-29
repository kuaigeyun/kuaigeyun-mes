export const EQUIPMENT_STATUS_LIST_PATH = '/apps/kuaizhizao/equipment-management/equipment-status';

export const equipmentStatusUpdatePath = (equipmentUuid: string) =>
  `${EQUIPMENT_STATUS_LIST_PATH}/${encodeURIComponent(equipmentUuid)}/update`;