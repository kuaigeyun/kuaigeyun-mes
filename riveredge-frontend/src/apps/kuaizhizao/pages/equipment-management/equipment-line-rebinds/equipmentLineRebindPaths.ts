export const EQUIPMENT_LINE_REBIND_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/equipment-line-rebinds';

export const equipmentLineRebindCreatePath = () => `${EQUIPMENT_LINE_REBIND_LIST_PATH}/new`;

export const equipmentLineRebindContinuePath = (id: number) =>
  `${EQUIPMENT_LINE_REBIND_LIST_PATH}/${Number(id)}/continue`;