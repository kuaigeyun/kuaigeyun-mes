/**
 * 财务列表/表单：客商下拉远程搜索（禁止进页 limit=1000 预拉全量）。
 */
import {
  formatReferenceDisplayLabel,
  referenceDisplayToIdOptions,
  resolveReferenceDisplay,
  searchReferenceDisplay,
} from '../../../../../utils/referenceDisplay';

const SUPPLIER_RESOURCE = 'master-data:supply-chain:supplier';
const CUSTOMER_RESOURCE = 'master-data:supply-chain:customer';

export async function searchFinanceSupplierIdOptions(
  hostResource: string,
  keyWords?: string,
): Promise<{ label: string; value: number }[]> {
  const res = await searchReferenceDisplay({
    resource: SUPPLIER_RESOURCE,
    hostResource,
    keyword: keyWords?.trim() || undefined,
    pageSize: 20,
  });
  return referenceDisplayToIdOptions(res.items);
}

export async function searchFinanceCustomerIdOptions(
  hostResource: string,
  keyWords?: string,
): Promise<{ label: string; value: number }[]> {
  const res = await searchReferenceDisplay({
    resource: CUSTOMER_RESOURCE,
    hostResource,
    keyword: keyWords?.trim() || undefined,
    pageSize: 20,
  });
  return referenceDisplayToIdOptions(res.items);
}

export function makeFinanceSupplierSelectRequest(hostResource: string) {
  return async ({ keyWords }: { keyWords?: string }) =>
    searchFinanceSupplierIdOptions(hostResource, keyWords);
}

export function makeFinanceCustomerSelectRequest(hostResource: string) {
  return async ({ keyWords }: { keyWords?: string }) =>
    searchFinanceCustomerIdOptions(hostResource, keyWords);
}

export async function resolveFinanceSupplierDisplayName(
  hostResource: string,
  supplierId: number,
): Promise<string> {
  if (!(supplierId > 0)) return '';
  const items = await resolveReferenceDisplay({
    resource: SUPPLIER_RESOURCE,
    recordIds: [supplierId],
    hostResource,
  });
  const hit = items[0];
  return hit ? formatReferenceDisplayLabel(hit) : '';
}

export async function resolveFinanceCustomerDisplayName(
  hostResource: string,
  customerId: number,
): Promise<string> {
  if (!(customerId > 0)) return '';
  const items = await resolveReferenceDisplay({
    resource: CUSTOMER_RESOURCE,
    recordIds: [customerId],
    hostResource,
  });
  const hit = items[0];
  return hit ? formatReferenceDisplayLabel(hit) : '';
}