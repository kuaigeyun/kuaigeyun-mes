export const EQUIPMENT_FAULT_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-faults';

export const equipmentFaultCreatePath = () => `${EQUIPMENT_FAULT_LIST_PATH}/new`;

export const equipmentFaultEditPath = (uuid: string) =>
  `${EQUIPMENT_FAULT_LIST_PATH}/${encodeURIComponent(uuid)}/edit`;