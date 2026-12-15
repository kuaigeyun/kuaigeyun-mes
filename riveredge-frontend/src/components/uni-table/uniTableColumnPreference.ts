/**
 * UniTable 列显示/顺序用户偏好（字段隐藏）。
 * 与视图偏好一致：账号偏好为真源，localStorage 仅作同设备缓存。
 */

import type { ColumnsState } from '@ant-design/pro-components'
import { useUserPreferenceStore } from '../../stores/userPreferenceStore'
import { readPersistedColumnsState } from './uniTableLayoutEngine'
import {
  isColumnsPreferenceEmpty,
  listLegacyTablePersistenceIds,
  readAccountColumnsStateWithMigration,
  readTablePreferenceEntry,
} from './uniTablePreferenceMigration'

export type UniTableColumnsPreferenceField = 'columns' | 'columnsDetailTable' | 'columnsFormDetail'

export function uniTableColumnsPreferenceField(isDetailTable: boolean): UniTableColumnsPreferenceField {
  return isDetailTable ? 'columnsDetailTable' : 'columns'
}

export function uniTableFormDetailColumnsPreferenceField(): 'columnsFormDetail' {
  return 'columnsFormDetail'
}

export function uniTableColumnsPreferencePath(
  tableId: string,
  field: UniTableColumnsPreferenceField,
): string {
  return `ui.tables.${tableId}.${field}`
}

export function uniTableColumnsLocalStorageKey(tableId: string, isDetailTable: boolean): string {
  const base = `ui.tables.${tableId}.columns`
  return isDetailTable ? `${base}::detailTable` : base
}

export function uniTableFormDetailColumnsLocalStorageKey(tableId: string): string {
  return `ui.tables.${tableId}.columns::formDetail`
}

/** 从账号偏好读取列状态；无则回落旧版 key / localStorage */
export function readAccountColumnsState(
  tableId: string | undefined | null,
  persistenceKey: string | undefined,
  isDetailTable: boolean,
): Record<string, Partial<ColumnsState>> | undefined {
  return readAccountColumnsStateWithMigration(
    tableId,
    persistenceKey,
    isDetailTable,
    useUserPreferenceStore.getState().getPreference,
  )
}

/** 表单 UniTableDetail 列展示偏好 */
export function readAccountFormDetailColumnsState(
  tableId: string | undefined | null,
  persistenceKey: string | undefined,
): Record<string, Partial<ColumnsState>> | undefined {
  if (!tableId) return undefined
  const field = uniTableFormDetailColumnsPreferenceField()
  const getPreference = useUserPreferenceStore.getState().getPreference
  const fromPref = getPreference<Record<string, Partial<ColumnsState>> | undefined>(
    uniTableColumnsPreferencePath(tableId, field),
    undefined,
  )
  if (!isColumnsPreferenceEmpty(fromPref)) return fromPref

  for (const legacyTableId of listLegacyTablePersistenceIds(tableId)) {
    const legacyCols = readTablePreferenceEntry(
      useUserPreferenceStore.getState().preferences,
      legacyTableId,
    )?.[field]
    if (!isColumnsPreferenceEmpty(legacyCols)) return legacyCols
  }

  const fromLs = readPersistedColumnsState(persistenceKey)
  if (!isColumnsPreferenceEmpty(fromLs)) return fromLs

  for (const legacyTableId of listLegacyTablePersistenceIds(tableId)) {
    const legacyKey = uniTableFormDetailColumnsLocalStorageKey(legacyTableId)
    const fromLegacyLs = readPersistedColumnsState(legacyKey)
    if (!isColumnsPreferenceEmpty(fromLegacyLs)) return fromLegacyLs
  }

  return undefined
}

export function columnsStatePreferenceSignature(
  map: Record<string, Partial<ColumnsState>> | Record<string, ColumnsState> | undefined | null,
): string {
  if (!map || typeof map !== 'object') return ''
  try {
    return JSON.stringify(map)
  } catch {
    return ''
  }
}
