export const SPARE_PART_LIST_PATH = '/apps/kuaizhizao/equipment-management/spare-parts';

export const sparePartCreatePath = () => `${SPARE_PART_LIST_PATH}/new`;

export const sparePartEditPath = (id: number) => `${SPARE_PART_LIST_PATH}/${Number(id)}/edit`;