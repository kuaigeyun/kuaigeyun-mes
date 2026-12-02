import type { SalesOrder } from '../services/sales-order';

/** 与后端 SALES_ORDER_CHANGE_HEADER_FIELDS 一致 */
export const SALES_ORDER_CHANGE_HEADER_CUSTOMER_ORDER_NO_FIELD = 'header_customer_order_no';

export function normalizeHeaderCustomerOrderNo(value: unknown): string {
  return String(value ?? '').trim();
}

export function resolveSourceCustomerOrderNo(order: SalesOrder | null | undefined): string {
  return normalizeHeaderCustomerOrderNo(order?.customer_order_no);
}

/** 编辑态：header_changes 存变更后值，否则与源单一致 */
export function resolveHeaderCustomerOrderNoAfter(
  sourceOrder: SalesOrder | null | undefined,
  headerChanges?: Record<string, unknown> | null,
): string {
  if (headerChanges && Object.prototype.hasOwnProperty.call(headerChanges, 'customer_order_no')) {
    return normalizeHeaderCustomerOrderNo(headerChanges.customer_order_no);
  }
  return resolveSourceCustomerOrderNo(sourceOrder);
}

export function buildSalesOrderChangeHeaderChanges(
  sourceOrder: SalesOrder | null | undefined,
  afterCustomerOrderNo: unknown,
): Record<string, string> | undefined {
  const before = resolveSourceCustomerOrderNo(sourceOrder);
  const after = normalizeHeaderCustomerOrderNo(afterCustomerOrderNo);
  if (after === before) {
    return undefined;
  }
  return { customer_order_no: after };
}