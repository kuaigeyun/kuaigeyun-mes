/**
 * UniTable 列宽用户偏好（拖宽）。与列显隐共用 preferences.ui.tables.{tableId}。
 */

import {
  readUiTablePreferenceEntry,
  useUserPreferenceStore,
} from '../../stores/userPreferenceStore'
import {
  clampUniTableUserColumnWidthPx,
  getProColumnStateKey,
  isUniTableUserResizableColumn,
} from './uniTableLayoutEngine'
import {
  listLegacyTablePersistenceIds,
  readTablePreferenceEntry,
  type UniTableStoredPreference,
} from './uniTablePreferenceMigration'

export type UniTableColumnWidthPreferenceField =
  | 'columnsWidth'
  | 'columnsWidthDetailTable'
  | 'columnsWidthFormDetail'

export function uniTableColumnWidthPreferenceField(
  isDetailTable: boolean,
): UniTableColumnWidthPreferenceField {
  return isDetailTable ? 'columnsWidthDetailTable' : 'columnsWidth'
}

export function uniTableFormDetailColumnWidthPreferenceField(): 'columnsWidthFormDetail' {
  return 'columnsWidthFormDetail'
}

export function uniTableColumnWidthPreferencePath(
  tableId: string,
  field: UniTableColumnWidthPreferenceField,
): string {
  return `ui.tables.${tableId}.${field}`
}

export function isColumnWidthPreferenceEmpty(
  map: Record<string, number> | undefined | null,
): boolean {
  return !map || typeof map !== 'object' || Object.keys(map).length === 0
}

function readWidthFieldFromEntry(
  entry: UniTableStoredPreference | undefined,
  field: UniTableColumnWidthPreferenceField,
): Record<string, number> | undefined {
  const raw = entry?.[field]
  if (!raw || typeof raw !== 'object') return undefined
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = Math.round(v)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** 按当前列契约裁剪并钳制用户列宽 */
export function normalizeColumnWidthMap(
  map: Record<string, number> | undefined | null,
  columns: Record<string, unknown>[],
): Record<string, number> {
  if (!map || typeof map !== 'object') return {}
  const out: Record<string, number> = {}
  columns.forEach((col, index) => {
    if (col.hideInTable) return
    if (!isUniTableUserResizableColumn(col)) return
    const stateKey = getProColumnStateKey(col, index)
    const userW = map[stateKey]
    if (userW == null || !Number.isFinite(userW)) return
    out[stateKey] = clampUniTableUserColumnWidthPx(userW)
  })
  return out
}

export function columnWidthPreferenceSignature(
  map: Record<string, number> | undefined | null,
): string {
  if (!map || typeof map !== 'object') return ''
  try {
    return JSON.stringify(map)
  } catch {
    return ''
  }
}

/** 云端 → 旧版 tableId 迁移 */
export function readAccountColumnWidths(
  tableId: string | undefined | null,
  isDetailTable: boolean,
  fieldOverride?: UniTableColumnWidthPreferenceField,
): Record<string, number> {
  if (!tableId) return {}
  const field = fieldOverride ?? uniTableColumnWidthPreferenceField(isDetailTable)
  const getPreference = useUserPreferenceStore.getState().getPreference
  const fromEntry = readUiTablePreferenceEntry(
    useUserPreferenceStore.getState().preferences,
    tableId,
  )?.[field]
  const fromPref =
    fromEntry && typeof fromEntry === 'object'
      ? (fromEntry as Record<string, number>)
      : getPreference<Record<string, number> | undefined>(
          uniTableColumnWidthPreferencePath(tableId, field),
          undefined,
        )
  if (!isColumnWidthPreferenceEmpty(fromPref)) {
    return { ...(fromPref as Record<string, number>) }
  }

  for (const legacyTableId of listLegacyTablePersistenceIds(tableId)) {
    const entry = readTablePreferenceEntry(
      useUserPreferenceStore.getState().preferences,
      legacyTableId,
    )
    const legacy = readWidthFieldFromEntry(entry, field)
    if (legacy) return { ...legacy }
  }

  return {}
}

export function readAccountFormDetailColumnWidths(
  tableId: string | undefined | null,
): Record<string, number> {
  return readAccountColumnWidths(
    tableId,
    false,
    uniTableFormDetailColumnWidthPreferenceField(),
  )
}