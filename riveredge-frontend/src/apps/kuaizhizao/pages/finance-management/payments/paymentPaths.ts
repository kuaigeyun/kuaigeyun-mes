export const PAYMENT_LIST_PATH = '/apps/kuaizhizao/finance-management/payments';

export const paymentCreatePath = () => `${PAYMENT_LIST_PATH}/new`;

export const paymentEditPath = (id: number) =>
  `${PAYMENT_LIST_PATH}/${Number(id)}/edit`;

export type PaymentCopySeedState = {
  paymentCopySeed?: Record<string, unknown>;
};