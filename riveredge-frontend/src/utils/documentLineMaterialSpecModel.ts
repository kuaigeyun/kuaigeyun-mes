import type { Material } from '../apps/master-data/types/material';
import { resolveMaterialFormReference } from './documentFormReferenceLoad';

export function resolveDocumentLineMaterialSpec(
  line: Record<string, unknown>,
  material?: Pick<Material, 'specification'> | null,
): string | undefined {
  const fromLine = String(line.material_spec ?? line.materialSpec ?? '').trim();
  if (fromLine) return fromLine;
  const fromMat = String(material?.specification ?? '').trim();
  return fromMat || undefined;
}

export function resolveDocumentLineMaterialModel(
  line: Record<string, unknown>,
  material?: Pick<Material, 'model'> | null,
): string | undefined {
  const fromLine = String(line.material_model ?? line.materialModel ?? '').trim();
  if (fromLine) return fromLine;
  const fromMat = String(material?.model ?? '').trim();
  return fromMat || undefined;
}

export function applyDocumentLineMaterialSpecModelToRow<T extends Record<string, unknown>>(
  line: T,
  material?: Material | null,
): T {
  return {
    ...line,
    material_spec: resolveDocumentLineMaterialSpec(line, material),
    material_model: resolveDocumentLineMaterialModel(line, material),
  };
}

export async function enrichFormLinesMaterialSpecModel<T extends Record<string, unknown>>(
  hostResource: string,
  lines: T[],
): Promise<T[]> {
  const ids = [
    ...new Set(
      lines
        .map((line) => Number(line.material_id ?? line.materialId))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ];
  if (ids.length === 0) {
    return lines.map((line) => applyDocumentLineMaterialSpecModelToRow(line));
  }
  const materials = await resolveMaterialFormReference(hostResource, ids);
  const byId = new Map(materials.map((m) => [Number(m.id), m] as const));
  return lines.map((line) => {
    const mid = Number(line.material_id ?? line.materialId);
    const material = Number.isFinite(mid) && mid > 0 ? byId.get(mid) : undefined;
    return applyDocumentLineMaterialSpecModelToRow(line, material);
  });
}