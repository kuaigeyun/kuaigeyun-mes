export const INVENTORY_TRANSFER_LIST_PATH = '/apps/kuaizhizao/warehouse-management/inventory-transfer';

export const inventoryTransferCreatePath = () => `${INVENTORY_TRANSFER_LIST_PATH}/new`;

export const inventoryTransferEditPath = (id: number) =>
  `${INVENTORY_TRANSFER_LIST_PATH}/${Number(id)}/edit`;