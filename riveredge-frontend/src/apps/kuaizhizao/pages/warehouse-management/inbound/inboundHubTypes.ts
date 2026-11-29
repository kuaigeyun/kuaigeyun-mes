/** Hub 聚合列表统一行类型 */

import type { TFunction } from 'i18next';
import type {
  KuaizhizaoDocumentActionKey,
  KuaizhizaoPullCreateMenuItemSpec,
} from '../../../constants/documentActionRegistry';
import {
  inboundHubCapabilityReasonMessage,
  salesReturnCapabilityReasonMessage,
} from '../../../../../hooks/useDocumentCapabilities';

export type InboundReceiptType =
  | 'purchase'
  | 'finished_goods'
  | 'semi_finished_goods'
  | 'production_return'
  | 'customer_material'
  | 'sales_return'
  | 'outsource_receipt'
  | 'outsource_material_return'
  | 'outsource_product_return'
  | 'other_inbound'
  | 'material_return';

/** 模块级 scoped 入库 Hub 包装页 props */
export type InboundHubPageProps = {
  fixedReceiptType?: InboundReceiptType;
  scopedReceiptTypes?: readonly InboundReceiptType[];
  headerTitle?: string;
  columnPersistenceId?: string;
  /** 功能权限资源；缺省为仓储入库。委外收货/退料/退货等独立菜单须传对应 manifest 模块。 */
  permissionResource?: string;
};

export interface InboundHubOrder {
  id?: number;
  receipt_type?: InboundReceiptType;
  receipt_code?: string;
  return_code?: string;
  inbound_code?: string;
  registration_code?: string;
  status?: string;
  receipt_date?: string;
  receipt_time?: string;
  /** 委外收货业务收货时刻 */
  received_at?: string;
  registration_date?: string;
  return_time?: string;
  /** 委外退料/退货业务时刻 */
  returned_at?: string;
  supplier_id?: number;
  supplier_name?: string;
  buyer_id?: number;
  buyer_name?: string;
  buyer_operator_number?: string;
  pay_mode?: string;
  tax_rate?: number;
  currency?: string;
  customer_id?: number;
  customer_name?: string;
  work_order_id?: number;
  work_order_code?: string;
  picking_code?: string;
  purchase_order_id?: number;
  purchase_order_code?: string;
  sales_order_id?: number;
  sales_order_code?: string;
  outsource_work_order_id?: number;
  outsource_work_order_code?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  /** 外推金蝶单号（详情） */
  kingdee_bill_no?: string | null;
  total_quantity?: number;
  /** 明细单位一致时的单位；不一致为 null */
  quantity_unit?: string | null;
  unit_price?: number;
  /** 未税合计（采购入库等） */
  total_amount?: number;
  tax_amount?: number;
  /** 价税合计（采购入库等） */
  net_amount?: number;
  /** 列表/详情：按 PO 行比例重算的价税合计 */
  settlement_gross?: number;
  total_items?: number;
  /** 列表「明细」列预览（仅 material_name） */
  items?: { material_name?: string | null }[];
  /** 采购等：操作员姓名；委外收货：用户 ID（勿当姓名展示） */
  received_by?: string | number;
  received_by_name?: string;
  receiver_name?: string;
  returner_name?: string;
  returned_by_name?: string;
  processed_by_name?: string;
  registered_by_name?: string;
  created_by_name?: string;
  updated_by_name?: string;
  created_at?: string;
  updated_at?: string;
  capabilities?: {
    confirm?: { allowed?: boolean; reason?: string };
    withdraw?: { allowed?: boolean; reason?: string };
    print?: { allowed?: boolean; reason?: string };
    delete?: { allowed?: boolean; reason?: string };
    update?: { allowed?: boolean; reason?: string };
    submit?: { allowed?: boolean; reason?: string };
    submit_review?: { allowed?: boolean; reason?: string };
    withdraw_submit?: { allowed?: boolean; reason?: string };
    approve?: { allowed?: boolean; reason?: string };
    revoke_approval?: { allowed?: boolean; reason?: string };
    push_payment_application?: { allowed?: boolean; reason?: string };
    push_purchase_return?: { allowed?: boolean; reason?: string };
  };
  [key: string]: unknown;
}

export const INBOUND_PENDING_STATUSES = new Set([
  '待入库',
  '草稿',
  '待退货',
  '待退料',
  '待收货',
  'pending',
  'draft',
  '待归还',
  '待确认',
]);

export const INBOUND_RECEIPT_TYPE_LABELS: Record<InboundReceiptType, string> = {
  purchase: '采购入库',
  finished_goods: '成品入库',
  semi_finished_goods: '半成品入库',
  production_return: '生产退料',
  customer_material: '代工来料',
  sales_return: '销售退货',
  outsource_receipt: '委外收货',
  outsource_material_return: '委外退料',
  outsource_product_return: '委外退货',
  other_inbound: '其他入库',
  material_return: '还料单',
};

export const INBOUND_RECEIPT_TYPES: InboundReceiptType[] = [
  'purchase',
  'finished_goods',
  'semi_finished_goods',
  'production_return',
  'customer_material',
  'sales_return',
  'outsource_receipt',
  'outsource_material_return',
  'outsource_product_return',
  'other_inbound',
  'material_return',
];

/** 制造「生产入库」菜单：成品/半成品/生产退料，不含采购入库 */
export function isProductionInboundHubScope(
  scoped?: readonly InboundReceiptType[],
): boolean {
  if (!scoped?.length) return false;
  const set = new Set(scoped);
  return (
    set.has('finished_goods') &&
    set.has('semi_finished_goods') &&
    set.has('production_return') &&
    !set.has('purchase')
  );
}

/** SyncPushHub 出站面板：采购入库 vs 成品入库（生产完工入库→其他入库） */
export type InboundDocumentPushMode = 'purchase' | 'finished_goods' | 'mixed';

/**
 * 解析入库 Hub 外推面板。
 * 生产入库 scoped 页不含采购：一律成品入库面板，禁止回落到采购入库绑定（会误出 purinbill）。
 */
export function resolveInboundDocumentPushMode(params: {
  fixedReceiptType?: InboundReceiptType;
  scopedReceiptTypes?: readonly InboundReceiptType[];
  receiptTypeFilter: string;
  selectedReceiptTypes: ReadonlyArray<InboundReceiptType | undefined>;
}): InboundDocumentPushMode {
  const {
    fixedReceiptType,
    scopedReceiptTypes,
    receiptTypeFilter,
    selectedReceiptTypes,
  } = params;

  if (fixedReceiptType === 'purchase') return 'purchase';
  if (
    fixedReceiptType === 'finished_goods' ||
    fixedReceiptType === 'semi_finished_goods'
  ) {
    return 'finished_goods';
  }

  if (isProductionInboundHubScope(scopedReceiptTypes)) {
    return 'finished_goods';
  }

  if (receiptTypeFilter === 'purchase') return 'purchase';
  if (
    receiptTypeFilter === 'finished_goods' ||
    receiptTypeFilter === 'semi_finished_goods'
  ) {
    return 'finished_goods';
  }

  const types = new Set(
    selectedReceiptTypes.filter((t): t is InboundReceiptType => Boolean(t)),
  );
  if (types.size === 1) {
    const only = [...types][0];
    if (only === 'purchase') return 'purchase';
    if (only === 'finished_goods' || only === 'semi_finished_goods') {
      return 'finished_goods';
    }
  }
  return 'mixed';
}

export function inboundReceiptTypeLabel(t: TFunction, type: InboundReceiptType): string {
  return t(`app.kuaizhizao.warehouseInbound.receiptType.${type}`);
}

export function inboundReceiptTypeValueEnum(
  t: TFunction,
): Record<string, { text: string; status: string }> {
  const colors: Record<InboundReceiptType, string> = {
    purchase: 'blue',
    finished_goods: 'success',
    semi_finished_goods: 'cyan',
    production_return: 'warning',
    customer_material: 'geekblue',
    sales_return: 'orange',
    outsource_receipt: 'purple',
    outsource_material_return: 'volcano',
    outsource_product_return: 'magenta',
    other_inbound: 'gold',
    material_return: 'lime',
  };
  return Object.fromEntries(
    INBOUND_RECEIPT_TYPES.map((key) => [
      key,
      { text: inboundReceiptTypeLabel(t, key), status: colors[key] },
    ]),
  );
}

/** 列表工具栏快速筛选：全部 + 各入库类型（可选 scoped 子集） */
export function inboundReceiptTypeSegmentOptions(
  t: TFunction,
  scopedTypes?: readonly InboundReceiptType[],
): Array<{ label: string; value: string }> {
  const types = scopedTypes?.length
    ? INBOUND_RECEIPT_TYPES.filter((type) => scopedTypes.includes(type))
    : INBOUND_RECEIPT_TYPES;
  const showAll = !scopedTypes?.length || scopedTypes.length > 1;
  return [
    ...(showAll ? [{ label: t('app.kuaizhizao.warehouseCommon.allTypes'), value: 'all' }] : []),
    ...types.map((type) => ({
      label: inboundReceiptTypeLabel(t, type),
      value: type,
    })),
  ];
}

export function isInboundConfirmable(record: InboundHubOrder): boolean {
  return record.capabilities?.confirm?.allowed === true;
}

export function isInboundWithdrawable(record: InboundHubOrder): boolean {
  return record.capabilities?.withdraw?.allowed === true;
}

export function isInboundEditable(record: InboundHubOrder): boolean {
  if (record.capabilities?.update != null) {
    return record.capabilities.update.allowed === true;
  }
  const st = String(record.status || '').trim();
  const rt = record.receipt_type;
  if (rt === 'purchase') {
    return ['草稿', 'draft', 'DRAFT', '待入库'].includes(st);
  }
  return ['草稿', 'draft', 'DRAFT', '待入库', '待退货', '待退料', '待收货', '待归还', '待确认', 'pending'].includes(st);
}

export function inboundWithdrawCapabilityReasonMessage(record: InboundHubOrder, t: TFunction): string {
  return inboundHubCapabilityReasonMessage(record.capabilities?.withdraw?.reason, t);
}

export function inboundUpdateCapabilityReasonMessage(record: InboundHubOrder, t: TFunction): string {
  return inboundHubCapabilityReasonMessage(record.capabilities?.update?.reason, t);
}

export function inboundConfirmCapabilityReasonMessage(record: InboundHubOrder, t: TFunction): string {
  const reason = record.capabilities?.confirm?.reason;
  if (!reason) return '';
  if (record.receipt_type === 'sales_return') {
    return salesReturnCapabilityReasonMessage(reason, t);
  }
  return inboundHubCapabilityReasonMessage(reason, t);
}

function pushUniqueRef(parts: string[], value: unknown) {
  const s = String(value ?? '').trim();
  if (s && !parts.includes(s)) parts.push(s);
}

export function inboundSourceDocNo(record: InboundHubOrder): string {
  const parts: string[] = [];
  pushUniqueRef(parts, record.purchase_order_code);
  pushUniqueRef(parts, record.sales_order_code);
  pushUniqueRef(parts, record.outsource_work_order_code);
  pushUniqueRef(parts, record.work_order_code);
  pushUniqueRef(parts, record.picking_code);
  pushUniqueRef(parts, record.source_doc_no);
  return parts.join(' / ');
}

/** 入库 Hub「来源单号」列挂链字段序（与 inboundSourceDocNo 一致） */
export const INBOUND_SOURCE_DOC_CODE_FIELDS = [
  'purchase_order_code',
  'sales_order_code',
  'outsource_work_order_code',
  'work_order_code',
  'picking_code',
  'source_doc_no',
] as const;

/** Hub 统一「日期」原始值：各入库类型字段名不一致（receipt_date / receipt_time / received_at / return_time 等） */
export function resolveInboundHubDateRaw(record: InboundHubOrder): unknown {
  const row = record as Record<string, unknown>;
  // 勿用 ?? 直接链：空字符串会挡住后面的 receipt_time（制单日期列变「-」）
  const candidates = [
    row.receipt_date,
    row.receipt_time,
    row.receiptTime,
    row.received_at,
    row.receivedAt,
    row.return_time,
    row.returnTime,
    row.returned_at,
    row.returnedAt,
    row.registration_date,
    row.registrationDate,
  ];
  for (const value of candidates) {
    if (value == null) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    return value;
  }
  return null;
}

/** Hub 统一「操作员」：姓名字段优先；received_by 在委外收货上是用户 ID，不可当姓名 */
export function inboundDocumentTrackingType(
  order: Pick<InboundHubOrder, 'receipt_type'>,
):
  | 'purchase_receipt'
  | 'finished_goods_receipt'
  | 'semi_finished_goods_receipt'
  | 'production_return'
  | 'sales_return'
  | 'material_return'
  | 'other_inbound'
  | undefined {
  if (order.receipt_type === 'purchase') return 'purchase_receipt';
  if (order.receipt_type === 'finished_goods') return 'finished_goods_receipt';
  if (order.receipt_type === 'semi_finished_goods') return 'semi_finished_goods_receipt';
  if (order.receipt_type === 'production_return') return 'production_return';
  if (order.receipt_type === 'sales_return') return 'sales_return';
  if (order.receipt_type === 'material_return') return 'material_return';
  if (order.receipt_type === 'other_inbound') return 'other_inbound';
  return undefined;
}

export function resolveInboundHubOperator(record: InboundHubOrder): string {
  const named = [
    record.received_by_name,
    record.receiver_name,
    record.returner_name,
    record.returned_by_name,
    record.processed_by_name,
    record.registered_by_name,
    record.created_by_name,
    record.updated_by_name,
  ];
  for (const candidate of named) {
    const s = String(candidate ?? '').trim();
    if (s) return s;
  }
  // 采购入库等：received_by 本身就是姓名字符串
  if (typeof record.received_by === 'string') {
    const s = record.received_by.trim();
    if (s) return s;
  }
  return '';
}

/** 与 InboundQuickPullModals.open 键一致 */
export type InboundHubQuickPullKey =
  | 'purchase_order'
  | 'receipt_notice'
  | 'production_inbound_notice'
  | 'work_order'
  | 'production_return'
  | 'sales_return'
  | 'outsource'
  | 'finished_goods_inspection'
  | 'incoming_inspection';

const INBOUND_PULL_ACTION_RECEIPT_TYPES: Partial<
  Record<KuaizhizaoDocumentActionKey, readonly InboundReceiptType[]>
> = {
  'purchase_receipt.pull_from_purchase_order': ['purchase'],
  'purchase_receipt.pull_from_receipt_notice': ['purchase'],
  'finished_goods_receipt.pull_from_production_inbound_notice': ['finished_goods', 'semi_finished_goods'],
  'inbound.pull_from_work_order': ['finished_goods', 'semi_finished_goods'],
  'inbound.pull_from_work_order_for_production_return': ['production_return'],
  'inbound.pull_from_sales_order': ['sales_return'],
  'inbound.pull_from_outsource_work_order': [
    'outsource_receipt',
    'outsource_material_return',
    'outsource_product_return',
  ],
  'inbound.pull_from_finished_goods_inspection': ['finished_goods', 'semi_finished_goods'],
  'inbound.pull_from_incoming_inspection': ['purchase'],
};

const INBOUND_QUICK_PULL_KEY_RECEIPT_TYPES: Record<
  InboundHubQuickPullKey,
  readonly InboundReceiptType[]
> = {
  purchase_order: ['purchase'],
  receipt_notice: ['purchase'],
  production_inbound_notice: ['finished_goods', 'semi_finished_goods'],
  work_order: ['finished_goods', 'semi_finished_goods'],
  production_return: ['production_return'],
  sales_return: ['sales_return'],
  outsource: ['outsource_receipt', 'outsource_material_return', 'outsource_product_return'],
  finished_goods_inspection: ['finished_goods', 'semi_finished_goods'],
  incoming_inspection: ['purchase'],
};

function inboundPullTargetsOverlapScope(
  targets: readonly InboundReceiptType[],
  scopedTypes?: readonly InboundReceiptType[],
): boolean {
  if (!scopedTypes?.length) return true;
  return targets.some((type) => scopedTypes.includes(type));
}

export function isInboundPullActionInHubScope(
  actionKey: KuaizhizaoDocumentActionKey,
  scopedTypes?: readonly InboundReceiptType[],
): boolean {
  const targets = INBOUND_PULL_ACTION_RECEIPT_TYPES[actionKey];
  if (!targets?.length) return !scopedTypes?.length;
  return inboundPullTargetsOverlapScope(targets, scopedTypes);
}

export function filterInboundPullCreateMenuSpecs(
  specs: KuaizhizaoPullCreateMenuItemSpec[],
  scopedTypes?: readonly InboundReceiptType[],
): KuaizhizaoPullCreateMenuItemSpec[] {
  if (!scopedTypes?.length) return specs;
  return specs.filter((spec) => isInboundPullActionInHubScope(spec.actionKey, scopedTypes));
}

export function resolveDefaultInboundQuickPullKey(
  scopedTypes?: readonly InboundReceiptType[],
): InboundHubQuickPullKey {
  if (!scopedTypes?.length) return 'work_order';
  const order: InboundHubQuickPullKey[] = [
    'purchase_order',
    'receipt_notice',
    'production_inbound_notice',
    'incoming_inspection',
    'work_order',
    'finished_goods_inspection',
    'production_return',
    'sales_return',
    'outsource',
  ];
  for (const key of order) {
    if (inboundPullTargetsOverlapScope(INBOUND_QUICK_PULL_KEY_RECEIPT_TYPES[key], scopedTypes)) {
      return key;
    }
  }
  return 'work_order';
}
