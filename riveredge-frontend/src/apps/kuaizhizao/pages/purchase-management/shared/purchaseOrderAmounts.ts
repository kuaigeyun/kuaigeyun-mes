/**
 * 采购订单金额展示：库内 unit_price / total_amount 为未税；
 * 列表/详情「订单金额」应对齐价税合计（net_amount）。
 */
import { getCachedNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import {
  calcDocumentLineAmounts,
  calcDocumentLineAmountsFromExclTotal,
  documentLineAmountsEqual,
} from '../../../utils/documentLineAmounts';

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

/** 详情/只读：行未税、税额、价税（库内 unit_price / total_price 为未税） */
export function calcPurchaseOrderDetailLineAmounts(
  row: {
    ordered_quantity?: number | null;
    unit_price?: number | null;
    total_price?: number | null;
    tax_rate?: number | null;
  },
  headerTaxRate?: unknown,
): { excl: number; tax: number; incl: number; taxPct: number } {
  const taxPct = resolvePurchaseOrderLineTaxPercent(row, headerTaxRate);
  const storedExcl = Number(row.total_price);
  if (Number.isFinite(storedExcl) && storedExcl > 0) {
    const split = calcDocumentLineAmountsFromExclTotal(storedExcl, taxPct);
    return { excl: storedExcl, tax: split.tax, incl: split.incl, taxPct };
  }
  const qty = Number(row.ordered_quantity) || 0;
  const unit = Number(row.unit_price) || 0;
  const line = calcDocumentLineAmounts(qty, unit, taxPct, 'tax_exclusive');
  return { excl: line.excl, tax: line.tax, incl: line.incl, taxPct };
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
    const split = calcDocumentLineAmountsFromExclTotal(storedExcl, taxPct);
    return { excl: storedExcl, tax: split.tax, incl: split.incl, taxPct };
  }
  const qty = Number(row.receipt_quantity) || 0;
  const unit = Number(row.unit_price) || 0;
  const line = calcDocumentLineAmounts(qty, unit, taxPct, 'tax_exclusive');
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
  total_amount?: number | null;
  totalAmount?: number | null;
  tax_amount?: number | null;
  taxAmount?: number | null;
  tax_rate?: number | null;
  taxRate?: number | null;
}): number {
  const hasSettlement =
    receipt.settlement_gross != null || receipt.settlementGross != null;
  if (hasSettlement) {
    const settlement = Number(receipt.settlement_gross ?? receipt.settlementGross);
    if (Number.isFinite(settlement)) return settlement;
  }

  const net = Number(receipt.net_amount ?? receipt.netAmount);
  if (Number.isFinite(net) && net > 0) return net;

  const excl = Number(receipt.total_amount ?? receipt.totalAmount) || 0;
  const tax = Number(receipt.tax_amount ?? receipt.taxAmount);
  if (Number.isFinite(tax) && tax >= 0 && (excl > 0 || tax > 0)) {
    return excl + tax;
  }
  const pct = purchaseOrderTaxRateToPercent(receipt.tax_rate ?? receipt.taxRate);
  if (excl > 0 || pct > 0) {
    return calcDocumentLineAmountsFromExclTotal(excl, pct).incl;
  }
  return calcDocumentLineAmounts(1, excl, pct, 'tax_exclusive').incl;
}

/** 列表/详情订单金额：优先头表税额汇总（支持行级多税率），再回退单税率重算 */
export function resolvePurchaseOrderDisplayAmount(order: {
  net_amount?: number | null;
  total_amount?: number | null;
  tax_amount?: number | null;
  tax_rate?: number | null;
}): number {
  const excl = Number(order.total_amount) || 0;
  const tax = Number(order.tax_amount);
  if (Number.isFinite(tax) && tax >= 0 && (excl > 0 || tax > 0)) {
    return excl + tax;
  }
  const net = Number(order.net_amount);
  if (Number.isFinite(net) && net > 0) return net;
  const pct = purchaseOrderTaxRateToPercent(order.tax_rate);
  if (excl > 0 || pct > 0) {
    return calcDocumentLineAmountsFromExclTotal(excl, pct).incl;
  }
  return calcDocumentLineAmounts(1, excl, pct, 'tax_exclusive').incl;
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

/** 保存落库：表单单价 → 未税单价 + 行未税合计（与明细价税拆分同一套整数单位算法） */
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
  const line = calcDocumentLineAmounts(qty, unit, taxRate, pt);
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
