/**
 * 开口行取单契约：可加载 = remaining_quantity > 0。
 * 已取数量含草稿下游；下游审核/执行态不参与是否开口。
 */

export type PullOpenLineQtyRow = {
  suggested_quantity?: number | null;
  pushed_quantity?: number | null;
  remaining_quantity?: number | null;
};

/** 开口行是否可勾选（可加载分段唯一门禁） */
export function isPullOpenLineSelectable(row: PullOpenLineQtyRow): boolean {
  return Number(row.remaining_quantity ?? 0) > 0;
}

/** 与 isRowDisabled 对接：不可选时返回 true */
export function isPullOpenLineRowDisabled(row: PullOpenLineQtyRow): boolean {
  return !isPullOpenLineSelectable(row);
}

export function readPullOpenLineSuggestedQty(row: PullOpenLineQtyRow): number {
  return Number(row.suggested_quantity ?? 0);
}

export function readPullOpenLinePushedQty(row: PullOpenLineQtyRow): number {
  return Number(row.pushed_quantity ?? 0);
}

export function readPullOpenLineRemainingQty(row: PullOpenLineQtyRow): number {
  return Number(row.remaining_quantity ?? 0);
}
