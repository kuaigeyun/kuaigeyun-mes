export const INBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/inbound';

/** 采购中心入库列表（与仓储入库 Hub 同壳，菜单 path 不同） */
export const PURCHASE_INBOUND_LIST_PATH = '/apps/kuaizhizao/purchase-management/inbound';

/** 销售中心退货入库列表（与仓储入库 Hub 同壳，菜单 path 不同） */
export const SALES_INBOUND_LIST_PATH = '/apps/kuaizhizao/sales-management/inbound';

/** 生产执行生产入库列表（与仓储入库 Hub 同壳，菜单 path 不同） */
export const PRODUCTION_INBOUND_LIST_PATH = '/apps/kuaizhizao/production-execution/inbound';

/** 委外收货/退料/退货 Hub（与仓储入库同壳，菜单 path 不同） */
export const OUTSOURCE_RECEIPT_LIST_PATH = '/apps/kuaizhizao/outsource-management/outsource-receipt';
export const OUTSOURCE_MATERIAL_RETURN_LIST_PATH =
  '/apps/kuaizhizao/outsource-management/outsource-material-return';
export const OUTSOURCE_PRODUCT_RETURN_LIST_PATH =
  '/apps/kuaizhizao/outsource-management/outsource-product-return';

export type ProductionReceiptRouteKind = 'finished_goods' | 'semi_finished_goods';

/** 当前 pathname 属于销售/采购/生产执行/委外入库还是仓储入库 Hub */
export function resolveInboundListPath(pathname: string): string {
  if (pathname.includes('/sales-management/')) {
    return SALES_INBOUND_LIST_PATH;
  }
  if (pathname.includes('/purchase-management/')) {
    return PURCHASE_INBOUND_LIST_PATH;
  }
  if (pathname.includes('/production-execution/inbound')) {
    return PRODUCTION_INBOUND_LIST_PATH;
  }
  if (pathname.includes('/outsource-management/outsource-product-return')) {
    return OUTSOURCE_PRODUCT_RETURN_LIST_PATH;
  }
  if (pathname.includes('/outsource-management/outsource-material-return')) {
    return OUTSOURCE_MATERIAL_RETURN_LIST_PATH;
  }
  if (pathname.includes('/outsource-management/outsource-receipt')) {
    return OUTSOURCE_RECEIPT_LIST_PATH;
  }
  return INBOUND_LIST_PATH;
}

export function parseProductionReceiptRouteKind(pathname: string): ProductionReceiptRouteKind | null {
  if (pathname.includes('/semi-finished-goods/')) {
    return 'semi_finished_goods';
  }
  if (pathname.includes('/finished-goods/')) {
    return 'finished_goods';
  }
  return null;
}

export function finishedGoodsReceiptCreatePath(
  listPath: string = PRODUCTION_INBOUND_LIST_PATH,
): string {
  return `${listPath}/finished-goods/new`;
}

export function semiFinishedGoodsReceiptCreatePath(
  listPath: string = PRODUCTION_INBOUND_LIST_PATH,
): string {
  return `${listPath}/semi-finished-goods/new`;
}

export function finishedGoodsReceiptEditPath(
  receiptId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return `${listPath}/finished-goods/${Number(receiptId)}/edit`;
}

export function semiFinishedGoodsReceiptEditPath(
  receiptId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return `${listPath}/semi-finished-goods/${Number(receiptId)}/edit`;
}

export function productionReceiptCreatePath(
  kind: ProductionReceiptRouteKind,
  listPath: string = PRODUCTION_INBOUND_LIST_PATH,
): string {
  return kind === 'semi_finished_goods'
    ? semiFinishedGoodsReceiptCreatePath(listPath)
    : finishedGoodsReceiptCreatePath(listPath);
}

export function productionReceiptEditPath(
  kind: ProductionReceiptRouteKind,
  receiptId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return kind === 'semi_finished_goods'
    ? semiFinishedGoodsReceiptEditPath(receiptId, listPath)
    : finishedGoodsReceiptEditPath(receiptId, listPath);
}

export function purchaseReceiptCreatePath(listPath: string = INBOUND_LIST_PATH): string {
  return `${listPath}/new`;
}

export function purchaseReceiptEditPath(
  receiptId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return `${listPath}/${Number(receiptId)}/edit`;
}

export function purchaseReceiptCopyCreatePath(
  copyFromId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return `${purchaseReceiptCreatePath(listPath)}?copyFrom=${Number(copyFromId)}`;
}

function purchaseReceiptHubDeepLinkPath(
  receiptId: number,
  action: 'detail' | 'edit',
  listPath: string = INBOUND_LIST_PATH,
): string {
  if (action === 'edit') {
    return purchaseReceiptEditPath(receiptId, listPath);
  }
  return `${listPath}?documentType=purchase_receipt&receipt_id=${Number(receiptId)}&action=${action}`;
}

/** 深链打开采购入库详情抽屉（Hub `action=detail`） */
export function purchaseReceiptHubDetailPath(
  receiptId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return purchaseReceiptHubDeepLinkPath(receiptId, 'detail', listPath);
}

/** 深链打开采购入库独立编辑页（UniTab） */
export function purchaseReceiptHubEditPath(
  receiptId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return purchaseReceiptHubDeepLinkPath(receiptId, 'edit', listPath);
}

export const inboundPoEntryPath = (poId: number) =>
  `${INBOUND_LIST_PATH}/entry/purchase-order/${poId}`;

/** 收货通知取单录入页 */
export const inboundReceiptNoticeEntryPath = (noticeId: number) =>
  `${INBOUND_LIST_PATH}/entry/receipt-notice/${noticeId}`;

export const inboundWorkOrderEntryPath = (woId: number) =>
  `${INBOUND_LIST_PATH}/entry/work-order/${woId}`;

export const inboundProductionReturnEntryPath = (workOrderId: number) =>
  `${INBOUND_LIST_PATH}/entry/production-return/${workOrderId}`;

export function inboundSalesReturnEntryPath(
  salesOrderId: number,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return `${listPath}/entry/sales-order/${Number(salesOrderId)}`;
}

export function inboundOutsourceEntryPath(
  woId: number,
  pullType: string,
  listPath: string = INBOUND_LIST_PATH,
): string {
  return `${listPath}/entry/outsource-work-order/${Number(woId)}?pullType=${encodeURIComponent(pullType)}`;
}

export function inboundOutsourceListPathForPullType(pullType: string): string {
  if (pullType === 'outsource_material_return') {
    return OUTSOURCE_MATERIAL_RETURN_LIST_PATH;
  }
  if (pullType === 'outsource_product_return') {
    return OUTSOURCE_PRODUCT_RETURN_LIST_PATH;
  }
  if (pullType === 'outsource_receipt') {
    return OUTSOURCE_RECEIPT_LIST_PATH;
  }
  return INBOUND_LIST_PATH;
}
