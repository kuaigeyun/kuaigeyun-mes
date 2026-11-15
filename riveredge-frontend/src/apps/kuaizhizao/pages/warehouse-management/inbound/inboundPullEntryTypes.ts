import type { InboundReceiptType } from './inboundHubTypes';

export type PurchaseReceiptEntryHandoff = {
  lineWhByPoItemId: Record<number, number>;
  lineLocByPoItemId: Record<number, number | undefined>;
  lineLocCodeByPoItemId: Record<number, string>;
  lineBatchByPoItemId: Record<number, string>;
  lineSerialByPoItemId: Record<number, string[]>;
};

export type InboundPullDirectConfirmTarget = {
  id: number;
  receipt_type: InboundReceiptType;
  purchaseReceiptHandoff?: PurchaseReceiptEntryHandoff;
};

/** 取单/录入建单后打开入库 Hub 详情抽屉（二次确认） */
export type InboundPullOpenDetailTarget = {
  id: number;
  receipt_type: 'finished_goods' | 'semi_finished_goods';
};

export type InboundHubEntryIntent = {
  receiptTypeFilter?: InboundReceiptType | 'all';
  toastMessage?: string;
};

/** 采购订单取单页 → Hub 新建弹窗：尚未调用下推 API，保存时才建单 */
export type PurchaseReceiptPoComposePayload = {
  purchaseOrderId: number;
  quantities: Record<number, number>;
  batchNumbers: Record<number, string>;
  lineWh: Record<number, number>;
  lineLoc: Record<number, number | undefined>;
  lineLocCode: Record<number, string>;
  lineSerials: Record<number, string[]>;
  defaultWarehouseId?: number;
  receiptTimeIso?: string;
  receiverId?: number;
  receiverName?: string;
  deliveryNote?: string;
  notes?: string;
  attachments?: unknown[];
};

export type InboundPullEntryNavigationState = {
  inboundDirectConfirm?: InboundPullDirectConfirmTarget;
  inboundOpenDetail?: InboundPullOpenDetailTarget;
  inboundHubEntry?: InboundHubEntryIntent;
  purchaseReceiptPoCompose?: PurchaseReceiptPoComposePayload;
};
