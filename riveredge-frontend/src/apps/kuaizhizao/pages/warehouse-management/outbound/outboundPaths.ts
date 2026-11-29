export const OUTBOUND_LIST_PATH = '/apps/kuaizhizao/warehouse-management/outbound';

/** 销售中心出库列表（与仓储出库 Hub 同壳，菜单 path 不同） */
export const SALES_OUTBOUND_LIST_PATH = '/apps/kuaizhizao/sales-management/outbound';

/** 采购中心采购退货出库列表（与仓储出库 Hub 同壳，菜单 path 不同） */
export const PURCHASE_OUTBOUND_LIST_PATH = '/apps/kuaizhizao/purchase-management/outbound';

/** 生产执行生产领料列表（与仓储出库 Hub 同壳，菜单 path 不同） */
export const PRODUCTION_OUTBOUND_LIST_PATH = '/apps/kuaizhizao/production-execution/outbound';

/** 委外发料 Hub（与仓储出库同壳，菜单 path 不同） */
export const OUTSOURCE_ISSUE_LIST_PATH = '/apps/kuaizhizao/outsource-management/outsource-issue';

/** 当前 pathname 属于销售/采购/生产执行/委外发料出库还是仓储出库 Hub */
export function resolveOutboundListPath(pathname: string): string {
  if (pathname.includes('/sales-management/')) {
    return SALES_OUTBOUND_LIST_PATH;
  }
  if (pathname.includes('/purchase-management/')) {
    return PURCHASE_OUTBOUND_LIST_PATH;
  }
  if (pathname.includes('/production-execution/outbound')) {
    return PRODUCTION_OUTBOUND_LIST_PATH;
  }
  if (pathname.includes('/outsource-management/outsource-issue')) {
    return OUTSOURCE_ISSUE_LIST_PATH;
  }
  return OUTBOUND_LIST_PATH;
}

export function salesDeliveryCreatePath(listPath: string = OUTBOUND_LIST_PATH): string {
  return `${listPath}/sales-delivery/new`;
}

export function salesDeliveryEditPath(
  deliveryId: number,
  listPath: string = OUTBOUND_LIST_PATH,
): string {
  return `${listPath}/sales-delivery/${Number(deliveryId)}/edit`;
}

export function productionPickingCreatePath(
  listPath: string = PRODUCTION_OUTBOUND_LIST_PATH,
): string {
  return `${listPath}/production-picking/new`;
}

export function productionPickingEditPath(
  pickingId: number,
  listPath: string = OUTBOUND_LIST_PATH,
): string {
  return `${listPath}/production-picking/${Number(pickingId)}/edit`;
}

export const outboundWorkOrderEntryPath = (woId: number, materialCallId?: number) => {
  const base = `${OUTBOUND_LIST_PATH}/entry/work-order/${woId}`;
  if (materialCallId != null && materialCallId > 0) {
    return `${base}?materialCallId=${materialCallId}`;
  }
  return base;
};

export function outboundSalesOrderEntryPath(soId: number, listPath: string = OUTBOUND_LIST_PATH): string {
  return `${listPath}/entry/sales-order/${Number(soId)}`;
}

export function outboundShipmentNoticeEntryPath(
  noticeId: number,
  listPath: string = OUTBOUND_LIST_PATH,
): string {
  return `${listPath}/entry/shipment-notice/${Number(noticeId)}`;
}

export function outboundOutsourceEntryPath(
  woId: number,
  listPath: string = OUTBOUND_LIST_PATH,
): string {
  return `${listPath}/entry/outsource-work-order/${Number(woId)}`;
}
