import type { Material } from '../types/material';

/** 与后端 resolve_primary_default_warehouse_from_material 及物料 defaults 写入格式一致 */
export function resolvePrimaryDefaultWarehouseId(material?: Material | null): number | undefined {
  const defaults = material?.defaults;
  if (!defaults || typeof defaults !== 'object') return undefined;
  const rawList = (defaults as { defaultWarehouses?: Array<{ warehouseId?: number; warehouse_id?: number; priority?: number }> })
    .defaultWarehouses;
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  const sorted = [...rawList].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const first = sorted[0];
  const id = first?.warehouseId ?? first?.warehouse_id;
  if (id == null || !Number.isFinite(Number(id))) return undefined;
  return Number(id);
}