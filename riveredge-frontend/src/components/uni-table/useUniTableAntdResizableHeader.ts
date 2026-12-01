import { useMemo } from 'react'
import useAntdResizableHeader from 'use-antd-resizable-header'
import type { ResizableColumnsType } from 'use-antd-resizable-header'
import 'use-antd-resizable-header/dist/style.css'

import {
  getProColumnStateKey,
  isUniTableUserResizableColumn,
  UNI_TABLE_USER_COLUMN_WIDTH_MAX,
  UNI_TABLE_USER_COLUMN_WIDTH_MIN,
} from './uniTableLayoutEngine'

function resolveColumnResizeStateKey(
  col: Record<string, unknown>,
  columns: Record<string, unknown>[],
): string {
  const targetKey = getProColumnStateKey(col, 0)
  const index = columns.findIndex((c, i) => getProColumnStateKey(c, i) === targetKey)
  return getProColumnStateKey(col, index >= 0 ? index : 0)
}

/** 仅可拖宽列纳入 hook 入参签名；余量或 flex 列视口变化不触发库内整表重置 */
function buildResizableHookFeedSig(columns: Record<string, unknown>[]): string {
  return JSON.stringify(
    columns.map((col, index) => {
      const key = getProColumnStateKey(col, index)
      if (!isUniTableUserResizableColumn(col)) {
        return [key, 'fixed']
      }
      const c = col as { width?: unknown; minWidth?: unknown }
      return [key, 'resizable', c.width, c.minWidth]
    }),
  )
}

/** 将 UniTable 列资格映射为 use-antd-resizable-header 的 resizable + 约束 */
export function prepareColumnsForAntdResizableHeader<T extends Record<string, unknown>>(
  columns: T[],
): T[] {
  return columns.map((col, index) => {
    if (!isUniTableUserResizableColumn(col)) {
      return { ...col, resizable: false as const }
    }
    return {
      ...col,
      resizable: true as const,
      minConstraints: UNI_TABLE_USER_COLUMN_WIDTH_MIN,
      maxConstraints: UNI_TABLE_USER_COLUMN_WIDTH_MAX,
      ellipsis: col.ellipsis ?? false,
    }
  })
}

function mergeLayoutColumnsWithResizableHeaders<T extends Record<string, unknown>>(
  layoutColumns: T[],
  resizableColumns: T[],
): T[] {
  if (!resizableColumns.length) return layoutColumns

  const headerMetaByKey = new Map<
    string,
    { onHeaderCell?: unknown; resizable?: boolean }
  >()
  resizableColumns.forEach((col, index) => {
    const key = getProColumnStateKey(col, index)
    const row = col as { onHeaderCell?: unknown; resizable?: boolean }
    headerMetaByKey.set(key, {
      onHeaderCell: row.onHeaderCell,
      resizable: row.resizable,
    })
  })

  return layoutColumns.map((col, index) => {
    const key = getProColumnStateKey(col, index)
    const meta = headerMetaByKey.get(key)
    if (!meta || !isUniTableUserResizableColumn(col)) {
      return { ...col, resizable: false as const }
    }
    const base = col as { onHeaderCell?: unknown }
    return {
      ...col,
      resizable: true as const,
      onHeaderCell: meta.onHeaderCell ?? base.onHeaderCell,
    }
  })
}

export function useUniTableAntdResizableHeader<T extends Record<string, unknown>>(options: {
  enabled: boolean
  sourceColumns: T[]
  onResizeEndCommit: (columnKey: string, width: number) => void
}) {
  const { enabled, sourceColumns, onResizeEndCommit } = options

  const resizableHookFeedSig = useMemo(
    () => buildResizableHookFeedSig(sourceColumns as Record<string, unknown>[]),
    [sourceColumns],
  )

  const preparedColumns = useMemo(
    () => (enabled ? prepareColumnsForAntdResizableHeader(sourceColumns) : []),
    // feedSig 与 sourceColumns 同帧；禁止余量列视口变宽重复灌入 hook
    [enabled, resizableHookFeedSig],
  )

  const { resizableColumns, components, resetColumns } = useAntdResizableHeader({
    columns: enabled ? (preparedColumns as ResizableColumnsType) : [],
    minConstraints: UNI_TABLE_USER_COLUMN_WIDTH_MIN,
    maxConstraints: UNI_TABLE_USER_COLUMN_WIDTH_MAX,
    onResizeEnd: (col) => {
      const width = Number(col.width)
      if (!Number.isFinite(width) || width <= 0) return
      const columnKey = resolveColumnResizeStateKey(
        col as Record<string, unknown>,
        sourceColumns as Record<string, unknown>[],
      )
      onResizeEndCommit(columnKey, Math.round(width))
    },
  })

  const columns = useMemo(() => {
    if (!enabled) return sourceColumns
    return mergeLayoutColumnsWithResizableHeaders(
      sourceColumns,
      resizableColumns as T[],
    )
  }, [enabled, sourceColumns, resizableColumns, resizableHookFeedSig])

  return {
    columns,
    components: enabled ? components : undefined,
    resetColumns,
  }
}