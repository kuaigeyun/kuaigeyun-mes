/**
 * 工作小组绩效权重：组内合计上限为 1（单人亦可为 1）。
 * 分配时按人数均分，尾差补到最后一人，保证合计精确等于上限。
 */

/** 组内绩效权重合计上限（亦为单人允许最大值） */
export const WORK_GROUP_PERFORMANCE_WEIGHT_TOTAL_LIMIT = 1;

/** 按人数均分合计上限；返回长度 = count 的权重数组（两位小数） */
export function equalPerformanceWeights(
  count: number,
  total: number = WORK_GROUP_PERFORMANCE_WEIGHT_TOTAL_LIMIT,
): number[] {
  if (count <= 0) return [];
  if (count === 1) return [Number(total.toFixed(2))];
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  const weights = Array.from({ length: count }, () => base / 100);
  const remainder = cents - base * count;
  weights[count - 1] = (base + remainder) / 100;
  return weights;
}

export function sumPerformanceWeights(
  members: Array<{ performanceWeight?: number | null; performance_weight?: number | null }>,
): number {
  return members.reduce((sum, m) => {
    const w = Number(m.performanceWeight ?? m.performance_weight ?? 0);
    return sum + (Number.isFinite(w) ? w : 0);
  }, 0);
}

/**
 * 手动改某一成员权重后：该成员取钳位值，其余成员均分剩余额度。
 * 返回与 members 等长的权重数组。
 */
export function redistributeRemainingAmongOthers(
  memberCount: number,
  changedIndex: number,
  changedWeight: number,
  total: number = WORK_GROUP_PERFORMANCE_WEIGHT_TOTAL_LIMIT,
): number[] {
  if (memberCount <= 0) return [];
  const clamped = Math.min(
    Math.max(Number.isFinite(changedWeight) ? changedWeight : 0, 0),
    total,
  );
  if (memberCount === 1) return [Number(clamped.toFixed(2))];
  const remainingCents = Math.round(total * 100) - Math.round(clamped * 100);
  const remaining = Math.max(remainingCents, 0) / 100;
  const others = equalPerformanceWeights(memberCount - 1, remaining);
  const result: number[] = [];
  let otherIdx = 0;
  for (let i = 0; i < memberCount; i += 1) {
    if (i === changedIndex) {
      result.push(Math.round(clamped * 100) / 100);
    } else {
      result.push(others[otherIdx] ?? 0);
      otherIdx += 1;
    }
  }
  return result;
}
