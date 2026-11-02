import { materialApi, materialBatchApi } from '../../../../master-data/services/material';
import { fetchWarehouseTrackingFlags } from './warehouseTrackingFlags';

/**
 * 入库确认预览：对启用批号管理且批号为空的明细，按默认批号规则预生成（preview）。
 */
export async function prefetchInboundConfirmBatchNumbers(
  items: { id?: number; material_code?: string; batch_number?: string }[] | undefined,
  initialBatch: Record<number, string>,
): Promise<Record<number, string>> {
  const out: Record<number, string> = { ...initialBatch };
  const { batchManagement } = await fetchWarehouseTrackingFlags();
  if (!batchManagement) return out;
  const rowsNeed = (items || []).filter((it) => {
    if (it?.id == null) return false;
    const id = Number(it.id);
    const existing = String(out[id] ?? it.batch_number ?? '').trim();
    return !existing && String(it.material_code || '').trim() !== '';
  });
  if (rowsNeed.length === 0) return out;

  const codes = [...new Set(rowsNeed.map((it) => String(it.material_code || '').trim()))];
  const materialByCode = new Map<
    string,
    { uuid: string; batchManaged: boolean; defaultBatchRuleId: number | null }
  >();

  await Promise.all(
    codes.map(async (code) => {
      try {
        const res = await materialApi.list({ code, limit: 1 });
        const m = res.items?.[0] ?? null;
        if (!m?.uuid) return;
        const batchManaged = !!(m.batchManaged ?? (m as { batch_managed?: boolean }).batch_managed);
        const defaultBatchRuleId = (m.defaultBatchRuleId ??
          (m as { default_batch_rule_id?: number | null }).default_batch_rule_id ??
          null) as number | null;
        materialByCode.set(code, {
          uuid: m.uuid,
          batchManaged,
          defaultBatchRuleId:
            defaultBatchRuleId != null && Number(defaultBatchRuleId) > 0 ? Number(defaultBatchRuleId) : null,
        });
      } catch {
        /* 主数据不可用时跳过自动批号 */
      }
    }),
  );

  const previewOffsetByCode = new Map<string, number>();
  const rowPreviewOffset = new Map<number, number>();
  for (const it of rowsNeed) {
    const code = String(it.material_code || '').trim();
    const id = Number(it.id);
    const n = previewOffsetByCode.get(code) ?? 0;
    rowPreviewOffset.set(id, n);
    previewOffsetByCode.set(code, n + 1);
  }

  await Promise.all(
    rowsNeed.map(async (it) => {
      const id = Number(it.id);
      const code = String(it.material_code || '').trim();
      const meta = materialByCode.get(code);
      if (!meta?.batchManaged || !meta.uuid) return;
      const off = rowPreviewOffset.get(id) ?? 0;
      try {
        const res = await materialBatchApi.generate(meta.uuid, {
          ruleId: meta.defaultBatchRuleId != null ? meta.defaultBatchRuleId : undefined,
          preview: true,
          previewOffset: off,
        });
        if (res?.batch_no) out[id] = res.batch_no;
      } catch {
        /* 生成失败则保留空，由用户手工填写 */
      }
    }),
  );

  return out;
}
