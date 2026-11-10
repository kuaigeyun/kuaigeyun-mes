/**
 * 采购订单：落库/回填专用（库内 unit_price、total_price 为未税）。
 * 行价税、头表汇总、列表/详情展示一律走 documentLineAmounts 公共契约，禁止本文件另起拆税算法。
 */
import { getCachedNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import {
  calcDocumentLineAmounts,
  computeDocumentGoodsTotals,
  documentLineAmountsEqual,
  mapDocumentGoodsTotalsToPurchaseHeader,
  resolveDocumentLineDisplayAmounts,
  resolveDocumentStoredNetGrossAmount,
  type DocumentGoodsTotals,
} from '../../../utils/documentLineAmounts';
import { purchaseFormPriceType } from './purchasePriceType';

/** 头表 tax_rate 存小数（0.13），表单与详情展示用百分比 */
export function purchaseOrderTaxRateToPercent(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n <= 1 ? n * 100 : n;
}

export function purchaseOrderTaxRateToDecimal(percent: unknown): number {
  const n = Number(percent);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n / 100;
}

/** 采购入库单列表/取单金额：与后端 settlement_gross / purchase_receipt_settlement_gross 同源 */
/** 入库行税率：行优先，否则头表（百分比） */
export function resolvePurchaseReceiptLineTaxPercent(
  lineTax: unknown,
  headerTax: unknown,
): number {
  const fromLine = purchaseOrderTaxRateToPercent(lineTax);
  if (fromLine > 0) return fromLine;
  return purchaseOrderTaxRateToPercent(headerTax);
}

/** 采购订单行税率：行优先，否则头表（百分比） */
export function resolvePurchaseOrderLineTaxPercent(
  item: { tax_rate?: number | null },
  headerTaxRate?: unknown,
): number {
  const lineRaw = Number(item.tax_rate);
  if (Number.isFinite(lineRaw) && lineRaw > 0) {
    return purchaseOrderTaxRateToPercent(lineRaw);
  }
  return purchaseOrderTaxRateToPercent(headerTaxRate);
}

export type PurchaseOrderLineAmountRow = {
  ordered_quantity?: number | null;
  unit_price?: number | null;
  tax_rate?: number | null;
  item_amount?: unknown;
  is_gift?: unknown;
};

/**
 * 采购订单行价税（表单 / 详情共用）：与明细列、DocumentAmountSummary 同一 resolveDocumentLineDisplayAmounts。
 * stored=true 时先将库内未税单价还原为表单单价再拆分。
 */
export function resolvePurchaseOrderLineAmounts(
  row: PurchaseOrderLineAmountRow,
  priceType: string,
  opts?: {
    headerTaxRate?: unknown;
    stored?: boolean;
    priceDecimals?: number;
  },
): { excl: number; tax: number; incl: number; taxPct: number } {
  const taxPct = resolvePurchaseOrderLineTaxPercent(row, opts?.headerTaxRate);
  const qty = row.ordered_quantity;
  let unitPrice = Number(row.unit_price) || 0;
  if (opts?.stored && unitPrice > 0) {
    const qn = Number(qty) || 0;
    unitPrice = purchaseOrderStoredUnitPriceToForm(
      unitPrice,
      taxPct,
      purchaseFormPriceType(priceType),
      qn > 0 ? qn : 1,
      opts?.priceDecimals,
    );
  }
  const line = resolveDocumentLineDisplayAmounts(
    {
      qty,
      unit_price: unitPrice,
      tax_rate: taxPct,
      item_amount: row.item_amount,
      is_gift: row.is_gift,
    },
    priceType,
  );
  return { ...line, taxPct };
}

/** @deprecated 使用 resolvePurchaseOrderLineAmounts(..., { stored: true }) */
export function calcPurchaseOrderDetailLineAmounts(
  row: PurchaseOrderLineAmountRow & { total_price?: number | null },
  headerTaxRate?: unknown,
  priceType: string = 'tax_inclusive',
  priceDecimals?: number,
): { excl: number; tax: number; incl: number; taxPct: number } {
  return resolvePurchaseOrderLineAmounts(row, priceType, {
    stored: true,
    headerTaxRate,
    priceDecimals,
  });
}

/** 表单提交头表货值（与 DocumentAmountSummary variant=purchase 同源） */
export function computePurchaseOrderHeaderGoodsTotals(
  items: unknown[] | undefined,
  priceType: string,
  quantityField = 'ordered_quantity',
): DocumentGoodsTotals {
  return computeDocumentGoodsTotals(items, priceType, (row) => ({
    qty: row[quantityField],
    price: row.unit_price,
    taxRate: row.tax_rate,
  }));
}

/** 保存头表字段映射 */
export function computePurchaseOrderHeaderAmountsForSave(
  items: unknown[] | undefined,
  priceType: string,
  quantityField = 'ordered_quantity',
): { total_amount: number; tax_amount: number; net_amount: number } {
  return mapDocumentGoodsTotalsToPurchaseHeader(
    computePurchaseOrderHeaderGoodsTotals(items, priceType, quantityField),
  );
}

/** 列表/详情订单金额 = net_amount（保存时与汇总区 goodsIncl 一致） */
export function resolvePurchaseOrderDisplayAmount(order: {
  net_amount?: number | null;
}): number {
  return resolveDocumentStoredNetGrossAmount(order);
}

/** 详情展示用含税单价（库内未税单价反推，与编辑表单一致） */
export function purchaseOrderDetailUnitPriceIncl(
  row: {
    unit_price?: number | null;
    ordered_quantity?: number | null;
    tax_rate?: number | null;
  },
  headerTaxRate?: unknown,
  priceType: 'tax_inclusive' | 'tax_exclusive' = 'tax_inclusive',
  priceDecimals?: number,
): number {
  const unitExcl = Number(row.unit_price) || 0;
  if (!(unitExcl > 0)) return 0;
  const qty = Number(row.ordered_quantity) || 0;
  const taxPct = resolvePurchaseOrderLineTaxPercent(row, headerTaxRate);
  return purchaseOrderStoredUnitPriceToForm(
    unitExcl,
    taxPct,
    priceType,
    qty > 0 ? qty : 1,
    priceDecimals,
  );
}

/** 详情/只读：行未税、税额、价税（与后端行 total_amount + 行税率一致） */
export function calcPurchaseReceiptDetailLineAmounts(
  row: {
    receipt_quantity?: number | null;
    unit_price?: number | null;
    total_amount?: number | null;
    tax_rate?: number | null;
    settlement_excl?: number | null;
    settlementExcl?: number | null;
    settlement_tax?: number | null;
    settlementTax?: number | null;
    settlement_gross?: number | null;
    settlementGross?: number | null;
  },
  headerTaxRate?: number | null,
): { excl: number; tax: number; incl: number; taxPct: number } {
  const fromApiExcl = row.settlement_excl ?? row.settlementExcl;
  const fromApiTax = row.settlement_tax ?? row.settlementTax;
  const fromApiGross = row.settlement_gross ?? row.settlementGross;
  if (
    fromApiExcl != null &&
    fromApiTax != null &&
    fromApiGross != null &&
    Number.isFinite(Number(fromApiExcl)) &&
    Number.isFinite(Number(fromApiTax)) &&
    Number.isFinite(Number(fromApiGross))
  ) {
    const taxPct = resolvePurchaseReceiptLineTaxPercent(row.tax_rate, headerTaxRate);
    return {
      excl: Number(fromApiExcl),
      tax: Number(fromApiTax),
      incl: Number(fromApiGross),
      taxPct,
    };
  }
  const taxPct = resolvePurchaseReceiptLineTaxPercent(row.tax_rate, headerTaxRate);
  const storedExcl = Number(row.total_amount);
  if (Number.isFinite(storedExcl) && storedExcl > 0) {
    const line = resolveDocumentLineDisplayAmounts(
      { qty: row.receipt_quantity, unit_price: row.unit_price, tax_rate: taxPct, item_amount: storedExcl },
      'tax_exclusive',
    );
    return { excl: storedExcl, tax: line.tax, incl: line.incl, taxPct };
  }
  const qty = Number(row.receipt_quantity) || 0;
  const unit = Number(row.unit_price) || 0;
  const line = resolveDocumentLineDisplayAmounts(
    { qty, unit_price: unit, tax_rate: taxPct },
    'tax_exclusive',
  );
  return { excl: line.excl, tax: line.tax, incl: line.incl, taxPct };
}

/**
 * 采购入库详情「含税单价」：只读展示库内 display_unit_price（保存时写入的表单单价），禁止反算。
 */
export function purchaseReceiptDetailUnitPriceIncl(row: {
  display_unit_price?: number | null;
  displayUnitPrice?: number | null;
}): number | null {
  const raw = row.display_unit_price ?? row.displayUnitPrice;
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function resolvePurchaseReceiptDisplayAmount(receipt: {
  settlement_gross?: number | null;
  settlementGross?: number | null;
  net_amount?: number | null;
  netAmount?: number | null;
}): number {
  const hasSettlement =
    receipt.settlement_gross != null || receipt.settlementGross != null;
  if (hasSettlement) {
    const settlement = Number(receipt.settlement_gross ?? receipt.settlementGross);
    if (Number.isFinite(settlement)) return settlement;
  }
  return resolveDocumentStoredNetGrossAmount({
    net_amount: receipt.net_amount ?? receipt.netAmount,
  });
}

const roundToPricePlaces = (value: number, priceDecimals?: number): number => {
  const places = priceDecimals ?? getCachedNumericPrecisionPlaces('price');
  if (!Number.isFinite(value) || !Number.isFinite(places) || places < 0) return value;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

/**
 * 编辑回填：库内未税单价 → 含税表单单价。
 * 须带行数量：禁止对 qty=1 做价税拆分反推单价（会与整行 qty×单价舍入不一致，出现 100→100.01）。
 */
export function purchaseOrderStoredUnitPriceToForm(
  storedUnitPrice: number,
  taxRatePercent: number,
  priceType: 'tax_inclusive' | 'tax_exclusive',
  orderedQty: number,
  priceDecimals?: number,
): number {
  if (!(storedUnitPrice > 0)) return storedUnitPrice || 0;
  if (priceType !== 'tax_inclusive' || !(taxRatePercent > 0)) return storedUnitPrice;
  const qty = orderedQty > 0 ? orderedQty : 1;
  const taxFactor = 1 + taxRatePercent / 100;
  const naiveInclUnit = roundToPricePlaces(storedUnitPrice * taxFactor, priceDecimals);
  const fromNaiveLine = calcDocumentLineAmounts(qty, naiveInclUnit, taxRatePercent, 'tax_inclusive');
  const fromStoredLine = calcDocumentLineAmounts(qty, storedUnitPrice, taxRatePercent, 'tax_exclusive');
  if (documentLineAmountsEqual(fromNaiveLine.incl, fromStoredLine.incl)) {
    return naiveInclUnit;
  }
  return roundToPricePlaces(fromStoredLine.incl / qty, priceDecimals);
}

/** 保存落库：表单单价 → 未税单价 + 行未税合计（行价税与 resolvePurchaseOrderLineAmounts 表单模式一致） */
export function purchaseOrderFormLineToStored(
  formUnitPrice: number,
  orderedQty: number,
  taxRatePercent: number,
  priceType: 'tax_inclusive' | 'tax_exclusive',
  priceDecimals?: number,
): { unit_price: number; total_price: number; excl: number; tax: number; incl: number } {
  const qty = orderedQty > 0 ? orderedQty : 0;
  const unit = Number(formUnitPrice) || 0;
  const taxRate = Number(taxRatePercent) || 0;
  const pt = priceType ?? 'tax_exclusive';
  const line = resolvePurchaseOrderLineAmounts(
    { ordered_quantity: qty, unit_price: unit, tax_rate: taxRate },
    pt,
  );
  const storedUnit =
    qty > 0
      ? roundToPricePlaces(line.excl / qty, priceDecimals)
      : pt === 'tax_inclusive' && taxRate >= 0 && unit > 0
        ? roundToPricePlaces(unit / (1 + taxRate / 100), priceDecimals)
        : unit;
  return {
    unit_price: storedUnit,
    total_price: line.excl,
    excl: line.excl,
    tax: line.tax,
    incl: line.incl,
  };
}
