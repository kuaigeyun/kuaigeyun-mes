import type { FormInstance } from 'antd/es/form';
import { quantizeNumericByPlaces } from '../../services/businessConfig';
import {
  recalcDocumentStoredLineAmount,
  syncFormListLineItemAmountAfterQuantityChange,
} from '../../apps/kuaizhizao/utils/documentLineAmounts';
import { normalizeFormListItems } from '../../utils/formListItems';
import {
  coerceDocumentLineQuantity,
  documentLineDualQuantityForPush,
} from '../../utils/materialDualQuantity';

/**
 * 明细行主数量列携带的「数量绑定」：行复制 / 行拆分据此找到主数量字段，
 * 并与手改数量走同一条写入管线（行金额同步 + 页面的数量后续）。
 */
export type DocumentLineQuantityBinding = {
  listName: string;
  quantityField: string;
  unitField: string;
  materialIdField: string;
  /** 数量小数位 */
  precision: number;
  /** 主数量变化后的页面后续（未锁价行阶梯重价等） */
  onAfterQuantityChange?: (rowIndex: number) => void;
};

/** 绑定挂在列对象上的键。列设置 / 拖宽会展开列对象，Symbol 会丢，所以用可枚举字符串键 */
export const DOCUMENT_LINE_QUANTITY_BINDING_PROP = 'uniDetailLineQuantity';

/** 价税合计列身份：UniTableDetail 据此挂金额批量（与数量绑定同一套可枚举键） */
export const DOCUMENT_LINE_AMOUNT_BATCH_PROP = 'uniDetailLineAmount';

function rowStoresLineAmount(row: Record<string, unknown>): boolean {
  if (Object.prototype.hasOwnProperty.call(row, 'item_amount')) return true;
  const raw = row.item_amount;
  if (raw == null || raw === '') return false;
  return Number.isFinite(Number(raw));
}

/** 批量写主数量：副数量按行换算缩放，行金额按 qty×单价重算，不改单价 */
export function applyDocumentLineQuantityBatchRow(
  row: Record<string, unknown>,
  params: {
    quantity: number;
    quantityField: string;
    precision: number;
    priceType?: string;
  },
): Record<string, unknown> {
  const quantity = quantizeNumericByPlaces(params.quantity, params.precision);
  const sourceQty = coerceDocumentLineQuantity(row[params.quantityField]) ?? 0;
  const dual = documentLineDualQuantityForPush(row, {
    sourcePrimaryQty: sourceQty,
    pushPrimaryQty: quantity,
  });
  const next: Record<string, unknown> = {
    ...row,
    [params.quantityField]: quantity,
    aux_quantity: dual.aux_quantity,
    aux_unit: dual.aux_unit ?? row.aux_unit,
    unit_conversion_rate: dual.unit_conversion_rate ?? row.unit_conversion_rate,
  };
  if (rowStoresLineAmount(row)) {
    next.item_amount = recalcDocumentStoredLineAmount(
      {
        qty: quantity,
        unit_price: row.unit_price,
        tax_rate: row.tax_rate,
        is_gift: row.is_gift,
      },
      params.priceType,
    );
  }
  return next;
}

export function applyDocumentLineQuantityBatchToForm(params: {
  form: FormInstance;
  listName: string;
  quantityField: string;
  quantity: number;
  precision: number;
  onAfterQuantityChange?: (rowIndex: number) => void;
}): void {
  const items = normalizeFormListItems<Record<string, unknown>>(params.form.getFieldValue(params.listName));
  if (items.length === 0) return;
  const priceTypeRaw = String(params.form.getFieldValue('price_type') ?? '').trim();
  const priceType =
    priceTypeRaw === 'tax_inclusive' || priceTypeRaw === 'tax_exclusive' ? priceTypeRaw : undefined;
  const next = items.map((row) =>
    applyDocumentLineQuantityBatchRow(row, {
      quantity: params.quantity,
      quantityField: params.quantityField,
      precision: params.precision,
      priceType,
    }),
  );
  params.form.setFieldsValue({ [params.listName]: next });
  if (params.quantity > 0) {
    next.forEach((_, index) => params.onAfterQuantityChange?.(index));
  }
}

/** 从明细列定义里找数量绑定（含分组表头的子列） */
export function findDocumentLineQuantityBinding(columns: unknown): DocumentLineQuantityBinding | null {
  if (!Array.isArray(columns)) return null;
  for (const col of columns as Record<string, unknown>[]) {
    if (!col || typeof col !== 'object') continue;
    const own = col[DOCUMENT_LINE_QUANTITY_BINDING_PROP];
    if (own && typeof own === 'object') return own as DocumentLineQuantityBinding;
    const nested = findDocumentLineQuantityBinding(col.children);
    if (nested) return nested;
  }
  return null;
}

/**
 * 主数量写进表单后的统一收尾（手改数量与行拆分共用）：
 * setFieldValue 不触发 Form onValuesChange，行金额须在此同步，
 * 再交给页面的数量后续（未锁价行阶梯重价等）。
 */
export function afterDocumentLinePrimaryQuantityChanged(params: {
  form: FormInstance;
  listName: string;
  rowIndex: number;
  quantityField: string;
  quantity: number;
  onAfterQuantityChange?: (rowIndex: number) => void;
}): void {
  syncFormListLineItemAmountAfterQuantityChange(
    params.form,
    params.rowIndex,
    params.quantityField,
    params.quantity,
    params.listName,
  );
  if (params.quantity > 0) params.onAfterQuantityChange?.(params.rowIndex);
}

type DocumentLineDualSnapshot = {
  aux_quantity: number | undefined;
  aux_unit: string | undefined;
  unit_conversion_rate: number | undefined;
};

export type DocumentLineSplitPlan = {
  splitQuantity: number;
  remainingQuantity: number;
  /** 新行的副数量三字段 */
  splitDual: DocumentLineDualSnapshot;
  /** 原行的副数量三字段 */
  remainingDual: DocumentLineDualSnapshot;
};

/**
 * 把一行按拆出数量分成两行：副数量按主数量比例缩放，行换算率原样带出。
 * 拆出数量或剩余数量不是正数时返回 null。
 */
export function planDocumentLineSplit(params: {
  row: Record<string, unknown>;
  quantityField: string;
  splitQuantity: number;
  precision: number;
}): DocumentLineSplitPlan | null {
  const total = coerceDocumentLineQuantity(params.row[params.quantityField]);
  if (total == null || !Number.isFinite(params.splitQuantity)) return null;
  const splitQuantity = quantizeNumericByPlaces(params.splitQuantity, params.precision);
  const remainingQuantity = quantizeNumericByPlaces(total - splitQuantity, params.precision);
  if (splitQuantity <= 0 || remainingQuantity <= 0) return null;

  const scale = (quantity: number): DocumentLineDualSnapshot => {
    const dual = documentLineDualQuantityForPush(params.row, {
      sourcePrimaryQty: total,
      pushPrimaryQty: quantity,
    });
    const aux = dual.aux_quantity == null ? undefined : quantizeNumericByPlaces(dual.aux_quantity, params.precision);
    return { ...dual, aux_quantity: aux != null && aux > 0 ? aux : undefined };
  };
  return {
    splitQuantity,
    remainingQuantity,
    splitDual: scale(splitQuantity),
    remainingDual: scale(remainingQuantity),
  };
}
