export const SPARE_PART_REQUISITION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/spare-part-requisitions';

export const sparePartRequisitionCreatePath = () => `${SPARE_PART_REQUISITION_LIST_PATH}/new`;

export const sparePartRequisitionEditPath = (id: number) =>
  `${SPARE_PART_REQUISITION_LIST_PATH}/${Number(id)}/edit`;