import { warehouseApi, type EnsureOqcForSalesDeliveryResult } from '../../../services/warehouse-execution';

export async function fetchSalesDeliveryOqcEnsure(
  salesDeliveryId: string | number,
): Promise<EnsureOqcForSalesDeliveryResult> {
  return warehouseApi.salesDelivery.ensureOqc(String(salesDeliveryId));
}

/** 用户关闭出货检确认弹窗（非业务失败，批量汇总应静默跳过） */
export class SalesDeliveryOqcReviewDismissedError extends Error {
  constructor() {
    super('__sales_delivery_oqc_review_dismissed__');
    this.name = 'SalesDeliveryOqcReviewDismissedError';
  }
}

export function isSalesDeliveryOqcReviewDismissed(error: unknown): boolean {
  return error instanceof SalesDeliveryOqcReviewDismissedError;
}
