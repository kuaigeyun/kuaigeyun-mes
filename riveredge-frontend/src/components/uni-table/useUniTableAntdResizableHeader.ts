import { useMemo } from 'react'
import useAntdResizableHeader from 'use-antd-resizable-header'
import type { ResizableColumnsType } from 'use-antd-resizable-header'
import 'use-antd-resizable-header/dist/style.css'

import {
  getProColumnStateKey,
  isUniTableUserResizableColumn,
  parseUniTableColumnWidthValue,
  UNI_TABLE_USER_COLUMN_WIDTH_MAX,
} from './uniTableLayoutEngine'

function resolveColumnResizeStateKey(
  col: Record<string, unknown>,
  columns: Record<string, unknown>[],
): string {
  const targetKey = getProColumnStateKey(col, 0)
  const index = columns.findIndex((c, i) => getProColumnStateKey(c, i) === targetKey)
  return getProColumnStateKey(col, index >= 0 ? index : 0)
}

/** 将 UniTable 列资格映射为 use-antd-resizable-header 的 resizable + 约束 */
export function prepareColumnsForAntdResizableHeader<T extends Record<string, unknown>>(
  columns: T[],
): T[] {
  return columns.map((col, index) => {
    if (!isUniTableUserResizableColumn(col)) {
      return { ...col, resizable: false as const }
    }
    const minW =
      parseUniTableColumnWidthValue(col.minWidth) ??
      parseUniTableColumnWidthValue(col.width) ??
      48
    return {
      ...col,
      resizable: true as const,
      minConstraints: minW,
      maxConstraints: UNI_TABLE_USER_COLUMN_WIDTH_MAX,
      ellipsis: col.ellipsis ?? false,
    }
  })
}

export function useUniTableAntdResizableHeader<T extends Record<string, unknown>>(options: {
  enabled: boolean
  sourceColumns: T[]
  onResizeEndCommit: (columnKey: string, width: number) => void
}) {
  const { enabled, sourceColumns, onResizeEndCommit } = options

  const preparedColumns = useMemo(
    () => (enabled ? prepareColumnsForAntdResizableHeader(sourceColumns) : []),
    [enabled, sourceColumns],
  )

  const { resizableColumns, components, resetColumns } = useAntdResizableHeader({
    columns: enabled ? (preparedColumns as ResizableColumnsType) : [],
    minConstraints: 48,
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

  return {
    columns: (enabled ? resizableColumns : sourceColumns) as T[],
    components: enabled ? components : undefined,
    resetColumns,
  }
}