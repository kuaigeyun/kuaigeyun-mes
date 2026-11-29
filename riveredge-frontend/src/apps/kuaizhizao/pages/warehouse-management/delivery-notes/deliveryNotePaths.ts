export const DELIVERY_NOTE_LIST_PATH = '/apps/kuaizhizao/warehouse-management/delivery-notes';

export const deliveryNoteCreatePath = () => `${DELIVERY_NOTE_LIST_PATH}/new`;

export const deliveryNoteEditPath = (id: number) =>
  `${DELIVERY_NOTE_LIST_PATH}/${Number(id)}/edit`;