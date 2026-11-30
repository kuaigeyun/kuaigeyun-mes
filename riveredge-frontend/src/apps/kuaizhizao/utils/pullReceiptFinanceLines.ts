/**
 * 财务拉单明细真源契约（见 .cursor/rules/pull-preview-finance-source.mdc）：
 * - 可开价税 / 可开票件数上限只认 pull-preview 的 max_push_amount、max_push_quantity
 * - 默认件数走 resolveDefaultInvoiceLineQty；禁止按行金额比例推件数
 * - 对账单路径禁止 reconcile / 比例缩行；行额记到对应占用明细
 * - 非对账表头改价税可用 allocatePullReceiptLineAmountsToHeader；不联动改 quantity
 */

/** 取单明细表 rowKey（与 Table selectedRowKeys 须同为 string） */
export function pullReceiptDetailLineRowKey(row: PullReceiptFinanceDetailLine): string {
  return String(row.purchase_receipt_item_id);
}

export function pullReceiptSelectedIdsAsRowKeys(ids: number[]): string[] {
  return ids.map((id) => String(id));
}

import { getCachedNumericPrecisionPlaces } from '../../../hooks/useNumericPrecision';

export function quantizePullLineQuantity(value: number): number {
  const places = Math.max(0, getCachedNumericPrecisionPlaces('quantity'));
  const factor = 10 ** places;
  return Math.round((Number(value) || 0) * factor) / factor;
}

export type PullReceiptFinanceDetailLine = {
  line_no: number;
  source_doc_code?: string;
  gross_amount?: number;
  purchase_receipt_item_id: number;
  purchase_receipt_id?: number;
  material_code: string;
  material_name: string;
  material_spec?: string | null;
  unit: string;
  quantity: number;
  invoiced_quantity?: number;
  unit_price: number;
  amount: number;
  gross_amount?: number;
  source_unit_price_incl?: number;
  tax_rate?: number;
  tax_amount?: number;
  occupied_amount: number;
  max_push_amount: number;
  max_push_quantity: number;
  warehouse_name?: string;
  location_code?: string;
  batch_number?: string;
  secondary_source_quantity?: number | null;
  partner_statement_line_id?: number | null;
  outsource_order_receipt_id?: number;
  sales_delivery_id?: number;
  sales_order_id?: number;
  sales_order_item_id?: number;
};

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export type PurchaseInvoiceNumberCreateSlice = {
  invoiceNumber: string;
  items: PurchaseInvoiceDetailItemPayload[];
  /** 该号码的含税票面，优惠已从行价税合计中分出 */
  totalIncl: number;
  discountAmount: number;
};

/**
 * 一个发票号码一张采购发票。优惠按各组行价税合计分摊，末组吃余数。
 * 行价税合计是源单占用；票面 = 占用 − 本组优惠。
 */
export function planPurchaseInvoicesByInvoiceNumber(
  items: PurchaseInvoiceDetailItemPayload[],
  discountAmount: number,
): PurchaseInvoiceNumberCreateSlice[] {
  const order: string[] = [];
  const buckets = new Map<string, PurchaseInvoiceDetailItemPayload[]>();
  for (const item of items) {
    const invoiceNumber = String(item.invoice_number ?? '').trim();
    let bucket = buckets.get(invoiceNumber);
    if (!bucket) {
      bucket = [];
      buckets.set(invoiceNumber, bucket);
      order.push(invoiceNumber);
    }
    bucket.push(item);
  }
  const groups = order.map((invoiceNumber) => {
    const groupItems = buckets.get(invoiceNumber) ?? [];
    const lineIncl = roundMoney(
      groupItems.reduce((sum, row) => sum + Number(row.amount) + Number(row.tax_amount), 0),
    );
    return { invoiceNumber, items: groupItems, lineIncl };
  });
  const totalDiscount = roundMoney(discountAmount);
  const discounts = groups.map(() => 0);
  if (groups.length === 1) {
    discounts[0] = totalDiscount;
  } else if (totalDiscount !== 0 && groups.length > 1) {
    const totalIncl = roundMoney(groups.reduce((sum, group) => sum + group.lineIncl, 0));
    if (totalIncl > 0) {
      let used = 0;
      groups.forEach((group, index) => {
        if (index === groups.length - 1) {
          discounts[index] = roundMoney(totalDiscount - used);
          return;
        }
        const share = roundMoney((totalDiscount * group.lineIncl) / totalIncl);
        used = roundMoney(used + share);
        discounts[index] = share;
      });
    }
  }
  return groups.map((group, index) => ({
    invoiceNumber: group.invoiceNumber,
    items: group.items,
    totalIncl: roundMoney(group.lineIncl - discounts[index]),
    discountAmount: discounts[index],
  }));
}

export function seedPullReceiptLineInvoiceNumbers(
  selectedIds: number[],
  headerInvoiceNumber: string,
  prev: Record<number, string>,
): Record<number, string> {
  const header = String(headerInvoiceNumber ?? '').trim();
  if (!header) {
    return prev;
  }
  const next = { ...prev };
  for (const id of selectedIds) {
    const cur = String(next[id] ?? '').trim();
    if (!cur) {
      next[id] = header;
    }
  }
  return next;
}

export function applyHeaderInvoiceNumberToPullLines(
  selectedIds: number[],
  headerInvoiceNumber: string,
  prev: Record<number, string>,
  previousHeader: string,
): Record<number, string> {
  const header = String(headerInvoiceNumber ?? '').trim();
  const prevHeader = String(previousHeader ?? '').trim();
  const next = { ...prev };
  for (const id of selectedIds) {
    const cur = String(next[id] ?? '').trim();
    if (!cur || (prevHeader && cur === prevHeader)) {
      if (header) {
        next[id] = header;
      } else if (!cur) {
        delete next[id];
      }
    }
  }
  return next;
}

/** 来源单价展示：价税合计口径（与表头含税录入口径一致）。 */
export function resolveSourceUnitPriceIncl(line: PullReceiptFinanceDetailLine): number {
  const direct = Number(line.source_unit_price_incl ?? 0);
  if (direct > 0) {
    return direct;
  }
  const q = Number(line.quantity ?? 0);
  const g = Number(line.gross_amount ?? 0);
  if (q > 0 && g > 0) {
    return g / q;
  }
  const excl = Number(line.unit_price ?? 0);
  const ratePct = Number(line.tax_rate ?? 0);
  if (excl > 0 && ratePct > 0) {
    return Math.round(excl * (1 + ratePct / 100) * 10000) / 10000;
  }
  return excl;
}

/** 明细收票默认开票数量：接口给出的可开票件数，不按开票金额反算。 */
export function resolveDefaultInvoiceLineQty(line: PullReceiptFinanceDetailLine): number {
  const maxQty = Number(line.max_push_quantity ?? 0);
  if (maxQty > 0) {
    return quantizePullLineQuantity(maxQty);
  }
  const sourceQty = Number(line.quantity ?? 0);
  return sourceQty > 0 ? quantizePullLineQuantity(sourceQty) : 0;
}

/** 仅在缺省件数时，用 pull-preview 的 max_push_quantity 填位；**不**读行金额。 */
export function seedPullReceiptLineQuantitiesFromPullPreview(
  selectedItemIds: number[],
  detailLines: PullReceiptFinanceDetailLine[],
  prev?: Record<number, number>,
): Record<number, number> {
  const byId = new Map(detailLines.map((row) => [row.purchase_receipt_item_id, row]));
  const out: Record<number, number> = { ...(prev ?? {}) };
  for (const id of selectedItemIds) {
    if (Number(out[id]) > 0) {
      continue;
    }
    const line = byId.get(id);
    if (!line) continue;
    out[id] = resolveDefaultInvoiceLineQty(line);
  }
  return out;
}

/** 对账单拉单：行占用金额只认 preview 已钉死的 max_push_amount，禁止前端再 reconcile 盖写。 */
export function pullLineAmountsFromPullPreviewCaps(
  selectedItemIds: number[],
  detailLines: PullReceiptFinanceDetailLine[],
): Record<number, number> {
  const byId = new Map(detailLines.map((row) => [row.purchase_receipt_item_id, row]));
  const amounts: Record<number, number> = {};
  for (const id of selectedItemIds) {
    const cap = Number(byId.get(id)?.max_push_amount ?? 0);
    if (cap > 0) {
      amounts[id] = cap;
    }
  }
  return amounts;
}

/**
 * 对账单首次打开：行占用合计超过对账可开票预算时，按行序在各行 max_push_amount 内分摊预算价税；
 * 不推件数、不按比例缩行上限字段。
 */
export function seedPartnerStatementPullLineAmounts(
  selectedItemIds: number[],
  detailLines: PullReceiptFinanceDetailLine[],
  statementInvoiceBudget: number,
): { amounts: Record<number, number>; lineSum: number } {
  const amounts = pullLineAmountsFromPullPreviewCaps(selectedItemIds, detailLines);
  const activeIds = selectedItemIds.filter((id) => Number(amounts[id] ?? 0) > 0);
  let lineSum = sumPullReceiptLineAmounts(activeIds, amounts);
  const cap = Math.round(Number(statementInvoiceBudget) * 100) / 100;
  if (cap > 0 && lineSum > cap + 0.009) {
    const allocated = allocatePullReceiptLineAmountsToHeader(activeIds, detailLines, cap);
    const allocatedIds = activeIds.filter((id) => Number(allocated[id] ?? 0) > 0);
    lineSum = sumPullReceiptLineAmounts(allocatedIds, allocated);
    return { amounts: allocated, lineSum };
  }
  return { amounts, lineSum };
}

/** 对账单路径同步表头价税：行合计不得超过 partner_statement_invoice_budget。 */
export function resolvePullInvoiceHeaderInclForStatement(
  lineSumIncl: number,
  statementInvoiceBudget: number,
  fromPartnerStatement: boolean,
): number {
  const cap = Math.round(Number(statementInvoiceBudget) * 100) / 100;
  const sum = Math.round(Number(lineSumIncl) * 100) / 100;
  if (sum > 0) {
    if (fromPartnerStatement && cap > 0 && sum > cap + 0.009) {
      return cap;
    }
    return sum;
  }
  return cap > 0 ? cap : 0;
}

export type PurchaseInvoiceDetailItemPayload = {
  item_name: string;
  spec_model?: string | null;
  unit?: string;
  quantity?: number;
  unit_price?: number;
  amount: number;
  tax_rate: number;
  tax_amount: number;
  source_doc_type: string;
  source_doc_id: number;
  source_line_id: number;
  partner_statement_line_id?: number | null;
  invoice_number?: string;
};

export function buildPurchaseDetailItemsFromPullLines(
  selectedItemIds: number[],
  lineAmounts: Record<number, number>,
  detailLines: PullReceiptFinanceDetailLine[],
  taxRatePercent: number,
  fallbackSourceType: string,
  fallbackSourceDocId: number,
  lineQuantities?: Record<number, number>,
  lineInvoiceNumbers?: Record<number, string>,
  headerInvoiceNumber?: string,
): PurchaseInvoiceDetailItemPayload[] {
  const rateDec = taxRatePercent / 100;
  const detailById = new Map(detailLines.map((row) => [row.purchase_receipt_item_id, row]));
  const items: PurchaseInvoiceDetailItemPayload[] = [];
  for (const itemId of selectedItemIds) {
    const line = detailById.get(itemId);
    if (!line) continue;
    const incl = Math.round((Number(lineAmounts[itemId] ?? 0) || 0) * 100) / 100;
    if (!(incl > 0)) continue;
    const excl = Math.round((incl / (1 + rateDec)) * 100) / 100;
    const tax = Math.round((incl - excl) * 100) / 100;
    const explicitQty = lineQuantities?.[itemId];
    if (explicitQty == null || !(Number(explicitQty) > 0)) {
      continue;
    }
    const qty = Math.round(Number(explicitQty) * 10000) / 10000;
    const unitExcl =
      qty > 0 ? Math.round((excl / qty) * 10000) / 10000 : Number(line.unit_price ?? 0);
    const salesDeliveryId = line.sales_delivery_id;
    const salesOrderId = line.sales_order_id;
    const outsourceReceiptId = line.outsource_order_receipt_id;
    const receiptId = line.purchase_receipt_id;
    const docType = salesDeliveryId
      ? 'sales_delivery'
      : salesOrderId
        ? 'sales_order'
        : outsourceReceiptId
          ? 'outsource_order_receipt'
          : receiptId
            ? 'purchase_receipt'
            : fallbackSourceType;
    const multiReceiptPull = detailLines.some(
      (d) => Number(d.purchase_receipt_id) > 0 && Number(d.purchase_receipt_id) !== Number(fallbackSourceDocId),
    );
    if (docType === 'purchase_receipt' && !(Number(receiptId) > 0)) {
      if (multiReceiptPull || fallbackSourceType !== 'purchase_receipt') {
        continue;
      }
    }
    const resolvedDocId =
      salesDeliveryId
      ?? salesOrderId
      ?? outsourceReceiptId
      ?? receiptId
      ?? fallbackSourceDocId;
    const stmtLineId = line.partner_statement_line_id;
    const lineInvoiceNumber = String(
      lineInvoiceNumbers?.[itemId] ?? headerInvoiceNumber ?? '',
    ).trim();
    items.push({
      item_name: line.material_name,
      spec_model: line.material_spec,
      unit: line.unit,
      quantity: qty,
      unit_price: unitExcl,
      amount: excl,
      tax_rate: rateDec,
      tax_amount: tax,
      source_doc_type: docType,
      source_doc_id: resolvedDocId,
      source_line_id: itemId,
      ...(stmtLineId && stmtLineId > 0 ? { partner_statement_line_id: stmtLineId } : {}),
      ...(lineInvoiceNumber ? { invoice_number: lineInvoiceNumber } : {}),
    });
  }
  return items;
}

/** 勾选/取消行时合并金额数量：新勾选的行默认带入可开票上限。 */
export function mergePullReceiptLineSelectionState(
  selectedIds: number[],
  detailLines: PullReceiptFinanceDetailLine[],
  prevAmounts: Record<number, number>,
  prevQuantities: Record<number, number>,
): { amounts: Record<number, number>; quantities: Record<number, number> } {
  const byId = new Map(detailLines.map((d) => [d.purchase_receipt_item_id, d]));
  const amounts: Record<number, number> = {};
  const quantities: Record<number, number> = {};
  for (const id of selectedIds) {
    const prevAmt = Number(prevAmounts[id] ?? 0);
    if (prevAmt > 0) {
      amounts[id] = prevAmt;
      const prevQty = Number(prevQuantities[id] ?? 0);
      if (prevQty > 0) {
        quantities[id] = prevQty;
      } else {
        const line = byId.get(id);
        quantities[id] = line ? resolveDefaultInvoiceLineQty(line) : 0;
      }
      continue;
    }
    const line = byId.get(id);
    if (!line) continue;
    const cap = Number(line.max_push_amount ?? 0);
    if (cap <= 0) continue;
    amounts[id] = cap;
    quantities[id] = resolveDefaultInvoiceLineQty(line);
  }
  return { amounts, quantities };
}

export function narrowPullPreviewToSelectedReceiptLines<
  T extends { detail_lines?: PullReceiptFinanceDetailLine[]; max_push_total?: number },
>(data: T, selectedItemIds: number[] | null | undefined): T {
  const ids = (selectedItemIds ?? []).map((id) => Number(id)).filter((id) => id > 0);
  const lines = data.detail_lines ?? [];
  if (!ids.length || !lines.length) return data;
  const idSet = new Set(ids);
  const picked = lines.filter((row) => idSet.has(Number(row.purchase_receipt_item_id)));
  if (!picked.length) return data;
  const maxPush = picked.reduce((sum, row) => sum + Number(row.max_push_amount ?? 0), 0);
  return { ...data, detail_lines: picked, max_push_total: maxPush };
}

export function initPullReceiptLineSelection(lines: PullReceiptFinanceDetailLine[]) {
  const selectedItemIds: number[] = [];
  const amounts: Record<number, number> = {};
  const quantities: Record<number, number> = {};
  for (const row of lines) {
    const cap = Number(row.max_push_amount ?? 0);
    const id = row.purchase_receipt_item_id;
    if (cap > 0) {
      selectedItemIds.push(id);
      amounts[id] = cap;
      quantities[id] = resolveDefaultInvoiceLineQty(row);
    }
  }
  return { selectedItemIds, amounts, quantities };
}

export function sumPullReceiptLineAmounts(
  selectedItemIds: number[],
  amounts: Record<number, number>,
): number {
  let sum = 0;
  for (const id of selectedItemIds) {
    sum += Number(amounts[id] ?? 0);
  }
  return Math.round(sum * 100) / 100;
}

export function buildPullReceiptLinesPayload(
  selectedItemIds: number[],
  amounts: Record<number, number>,
  quantities?: Record<number, number>,
): { purchase_receipt_item_id: number; amount: number; quantity?: number }[] {
  return selectedItemIds
    .map((id) => {
      const amount = Number(amounts[id] ?? 0);
      const qtyRaw = quantities?.[id];
      const row: {
        purchase_receipt_item_id: number;
        amount: number;
        quantity?: number;
      } = {
        purchase_receipt_item_id: id,
        amount,
      };
      const qty = Number(qtyRaw ?? 0);
      if (qty > 0) {
        row.quantity = qty;
      }
      return row;
    })
    .filter((row) => row.amount > 0);
}

export function buildPullReceiptLinesFromDetailItems(
  items: PurchaseInvoiceDetailItemPayload[],
): { purchase_receipt_item_id: number; amount: number; quantity: number }[] {
  const rows: { purchase_receipt_item_id: number; amount: number; quantity: number }[] = [];
  for (const item of items) {
    if (item.source_doc_type !== 'purchase_receipt') continue;
    const lineId = Number(item.source_line_id ?? 0);
    if (lineId <= 0) continue;
    const incl = Math.round((Number(item.amount) + Number(item.tax_amount)) * 100) / 100;
    const qty = Number(item.quantity ?? 0);
    if (!(incl > 0) || !(qty > 0)) continue;
    rows.push({
      purchase_receipt_item_id: lineId,
      amount: incl,
      quantity: qty,
    });
  }
  return rows;
}

/** 按行号顺序将表头价税合计分摊到已选行（不超过各行 max_push_amount），用于分批开票/立应付。 */
export function allocatePullReceiptLineAmountsToHeader(
  selectedItemIds: number[],
  detailLines: PullReceiptFinanceDetailLine[],
  targetHeaderAmount: number,
): Record<number, number> {
  const target = Math.round(Number(targetHeaderAmount) * 100) / 100;
  if (!(target > 0) || selectedItemIds.length === 0) {
    return {};
  }
  const capById = new Map(
    detailLines.map((d) => [d.purchase_receipt_item_id, Number(d.max_push_amount ?? 0)]),
  );
  const lineNoById = new Map(
    detailLines.map((d) => [d.purchase_receipt_item_id, Number(d.line_no ?? 0)]),
  );
  const orderedIds = [...selectedItemIds].sort(
    (a, b) => (lineNoById.get(a) ?? 0) - (lineNoById.get(b) ?? 0),
  );
  let remaining = target;
  const out: Record<number, number> = {};
  for (const id of orderedIds) {
    if (remaining <= 0) {
      out[id] = 0;
      continue;
    }
    const cap = Math.max(0, capById.get(id) ?? 0);
    const take = Math.min(cap, remaining);
    out[id] = Math.round(take * 100) / 100;
    remaining = Math.round((remaining - take) * 100) / 100;
  }
  return out;
}

export function reconcilePullReceiptLinesForHeaderAmount(
  selectedItemIds: number[],
  detailLines: PullReceiptFinanceDetailLine[],
  targetHeaderAmount: number,
  currentAmounts?: Record<number, number>,
): {
  selectedItemIds: number[];
  amounts: Record<number, number>;
  payload: { purchase_receipt_item_id: number; amount: number }[];
  lineSum: number;
} {
  const target = Math.round(Number(targetHeaderAmount) * 100) / 100;
  if (currentAmounts && selectedItemIds.length > 0) {
    const currentSum = sumPullReceiptLineAmounts(selectedItemIds, currentAmounts);
    if (Math.abs(currentSum - target) <= 0.009) {
      const effectiveIds = selectedItemIds.filter((id) => Number(currentAmounts[id] ?? 0) > 0);
      return {
        selectedItemIds: effectiveIds,
        amounts: currentAmounts,
        payload: buildPullReceiptLinesPayload(effectiveIds, currentAmounts),
        lineSum: currentSum,
      };
    }
  }
  const amounts = allocatePullReceiptLineAmountsToHeader(
    selectedItemIds,
    detailLines,
    target,
  );
  const effectiveIds = selectedItemIds.filter((id) => Number(amounts[id] ?? 0) > 0);
  const lineSum = sumPullReceiptLineAmounts(effectiveIds, amounts);
  return {
    selectedItemIds: effectiveIds,
    amounts,
    payload: buildPullReceiptLinesPayload(effectiveIds, amounts),
    lineSum,
  };
}
