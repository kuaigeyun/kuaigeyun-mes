export const FUND_TRANSFER_LIST_PATH = '/apps/kuaizhizao/finance-management/fund-transfers';

export const fundTransferCreatePath = () => `${FUND_TRANSFER_LIST_PATH}/new`;

export const fundTransferEditPath = (id: number) =>
  `${FUND_TRANSFER_LIST_PATH}/${Number(id)}/edit`;

export type FundTransferCopySeedState = {
  fundTransferCopySeed?: Record<string, unknown>;
};