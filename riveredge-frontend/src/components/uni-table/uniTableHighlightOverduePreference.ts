/**
 * 列表齿轮里的「高亮逾期」。
 * 真源是账号偏好 ui.tables[tableId].highlightOverdue，localStorage 只作本机首帧缓存。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  readUiTablePreferenceEntry,
  useUserPreferenceStore,
} from '../../stores/userPreferenceStore'

export function tableHighlightOverdueStorageKey(tableId: string): string {
  return `ui.tables.${tableId}.highlightOverdue`
}

export function readPersistedTableHighlightOverdue(tableId: string, defaultValue: boolean): boolean {
  if (!tableId || typeof window === 'undefined') return defaultValue
  try {
    const raw = window.localStorage.getItem(tableHighlightOverdueStorageKey(tableId))
    if (raw === '1' || raw === 'true') return true
    if (raw === '0' || raw === 'false') return false
  } catch {
    /* ignore */
  }
  return defaultValue
}

export function writePersistedTableHighlightOverdue(tableId: string, enabled: boolean): void {
  if (!tableId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(tableHighlightOverdueStorageKey(tableId), enabled ? '1' : '0')
  } catch {
    /* ignore quota */
  }
}

/** 未保存过时用 defaultValue。用户改过之后，晚到的旧云端值不再盖回。 */
export function usePersistedTableHighlightOverdue(tableId: string, defaultValue: boolean) {
  const [enabled, setEnabled] = useState(() =>
    readPersistedTableHighlightOverdue(tableId, defaultValue),
  )
  const touchedRef = useRef(false)
  const serverValue = useUserPreferenceStore((s) => {
    const value = readUiTablePreferenceEntry(s.preferences, tableId)?.highlightOverdue
    return typeof value === 'boolean' ? value : undefined
  })

  useEffect(() => {
    if (touchedRef.current || serverValue === undefined) return
    setEnabled(serverValue)
    writePersistedTableHighlightOverdue(tableId, serverValue)
  }, [serverValue, tableId])

  const onChange = useCallback((next: boolean) => {
    touchedRef.current = true
    setEnabled(next)
    writePersistedTableHighlightOverdue(tableId, next)
    useUserPreferenceStore.getState().syncTablePreference(tableId, {
      highlightOverdue: next,
    }).catch((err) => {
      console.error('[UniTable] sync highlight overdue preference failed', err)
    })
  }, [tableId])

  return [enabled, onChange] as const
}
