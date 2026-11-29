export const RECEIPT_LIST_PATH = '/apps/kuaizhizao/finance-management/receipts';

export const receiptCreatePath = () => `${RECEIPT_LIST_PATH}/new`;

export const receiptEditPath = (id: number) =>
  `${RECEIPT_LIST_PATH}/${Number(id)}/edit`;

export type ReceiptCopySeedState = {
  receiptCopySeed?: Record<string, unknown>;
};