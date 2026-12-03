/**
 * 销售发票列表/详情共用展示逻辑（编码 UUID 隐藏、类型码转中文）
 */

export interface SalesInvoiceCodeRow {
  id: number;
  invoice_code: string;
}

export const INVOICE_TYPE_OPTIONS = [
  { label: '增值税专用发票', value: '增值税专用发票' },
  { label: '增值税普通发票', value: '增值税普通发票' },
  { label: '电子发票', value: '电子发票' },
  { label: '收据', value: '收据' },
];

const SALES_INVOICE_TYPE_CODE_TO_ZH: Record<string, string> = {
  VAT_SPECIAL: '增值税专用发票',
  VAT_NORMAL: '增值税普通发票',
  VAT_ELECTRONIC: '电子发票',
  ELECTRONIC: '电子发票',
  E_INVOICE: '电子发票',
  RECEIPT: '收据',
};

const UUID_INVOICE_CODE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuidInvoiceCode(code: string | undefined | null): boolean {
  if (!code || typeof code !== 'string') return false;
  return UUID_INVOICE_CODE_RE.test(code.trim());
}

export function formatSalesInvoiceTypeZh(raw: string | undefined | null): string {
  const t = (raw || '').trim();
  if (!t) return '—';
  if (SALES_INVOICE_TYPE_CODE_TO_ZH[t]) return SALES_INVOICE_TYPE_CODE_TO_ZH[t];
  if (t.includes('发票') || t === '收据' || t === '电子发票') return t;
  return t;
}

/** 列表/确认框：系统编号为 UUID 时显示 #id（历史数据；新单据应已使用 SI 业务编码） */
export function displaySalesInvoiceListCode(r: SalesInvoiceCodeRow): string {
  if (isUuidInvoiceCode(r.invoice_code)) return `#${r.id}`;
  return String(r.invoice_code ?? '—');
}

const SALES_INVOICE_NON_DELETABLE_STATUSES = new Set(['已审核', '已开票', '已作废', '已红冲']);
const SALES_INVOICE_AUDITED_STATUSES = new Set(['已审核', '已开票']);
const SALES_INVOICE_FACE_LOCKED_STATUSES = new Set(['已作废', '已红冲']);

const SALES_INVOICE_EDITABLE_REVIEW = new Set(['', '草稿', 'draft', '驳回', 'rejected', '已驳回']);

export function salesInvoiceReviewRaw(record: { review_status?: string | null }): string {
  return String(record.review_status || '').trim();
}

export function salesInvoiceReviewEditable(record: { review_status?: string | null }): boolean {
  return SALES_INVOICE_EDITABLE_REVIEW.has(salesInvoiceReviewRaw(record));
}

/** 是否已审核/已开票（仅允许补全发票号码与附件） */
export function isSalesInvoiceAudited(record: { status?: string | null }): boolean {
  return SALES_INVOICE_AUDITED_STATUSES.has(String(record.status || '').trim());
}

/** 是否允许编辑票面全部字段（草稿 / 已驳回 / 反审核回到未审核+草稿） */
export function canEditSalesInvoice(record: {
  status?: string | null;
  review_status?: string | null;
}): boolean {
  const st = String(record.status || '').trim();
  if (SALES_INVOICE_NON_DELETABLE_STATUSES.has(st)) return false;
  return salesInvoiceReviewEditable(record);
}

/** 是否允许物理删除（与后端 delete 接口一致：草稿/已驳回，且未终态） */
export function canDeleteSalesInvoice(record: {
  status?: string | null;
  review_status?: string | null;
}): boolean {
  const st = String(record.status || '').trim();
  if (!st) return false;
  if (SALES_INVOICE_NON_DELETABLE_STATUSES.has(st)) return false;
  return salesInvoiceReviewEditable(record);
}

/** 是否允许填写/更正票面发票号码（与后端 PUT 门禁一致；已审核仍可补全） */
export function canFillSalesInvoiceNumber(record: { status?: string | null }): boolean {
  const st = String(record.status || '').trim();
  return !SALES_INVOICE_FACE_LOCKED_STATUSES.has(st);
}

/** 填号弹窗初始值：占位「待补全」视为空 */
export function faceInvoiceNumberForEdit(invoiceNumber?: string | null): string {
  const s = String(invoiceNumber ?? '').trim();
  if (!s || s === '待补全') return '';
  return s;
}

/** 详情页标题：销售发票 + 发票号码（无号码时不展示内部序号） */
export function formatSalesInvoiceDetailPageTitle(invoiceNumber?: string | null): string {
  const num = String(invoiceNumber ?? '').trim();
  return num ? `销售发票 ${num}` : '销售发票';
}

/** 详情 Tab 标题：优先发票号码 */
export function formatSalesInvoiceTabTitle(invoiceNumber?: string | null): string {
  const num = String(invoiceNumber ?? '').trim();
  return num || '销售发票';
}
