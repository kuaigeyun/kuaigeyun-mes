export type PullReceiptFinanceDetailLine = {
  line_no: number;
  purchase_receipt_item_id: number;
  material_code: string;
  material_name: string;
  material_spec?: string | null;
  unit: string;
  quantity: number;
  unit_price: number;
  amount: number;
  occupied_amount: number;
  max_push_amount: number;
  max_push_quantity: number;
};

export function initPullReceiptLineSelection(lines: PullReceiptFinanceDetailLine[]) {
  const selectedItemIds: number[] = [];
  const amounts: Record<number, number> = {};
  for (const row of lines) {
    const cap = Number(row.max_push_amount ?? 0);
    if (cap > 0) {
      selectedItemIds.push(row.purchase_receipt_item_id);
      amounts[row.purchase_receipt_item_id] = cap;
    }
  }
  return { selectedItemIds, amounts };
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
): { purchase_receipt_item_id: number; amount: number }[] {
  return selectedItemIds
    .map((id) => ({
      purchase_receipt_item_id: id,
      amount: Number(amounts[id] ?? 0),
    }))
    .filter((row) => row.amount > 0);
}
