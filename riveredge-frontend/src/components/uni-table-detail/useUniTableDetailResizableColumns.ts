import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ColumnsType } from 'antd/es/table'

import { useUserPreferenceStore } from '../../stores/userPreferenceStore'
import {
  applyUserColumnWidthOverrides,
  parseUniTableColumnWidthValue,
} from '../uni-table/uniTableLayoutEngine'
import {
  columnWidthPreferenceSignature,
  normalizeColumnWidthMap,
  readAccountFormDetailColumnWidths,
  uniTableFormDetailColumnWidthPreferenceField,
} from '../uni-table/uniTableColumnWidthPreference'
import { useUniTableAntdResizableHeader } from '../uni-table/useUniTableAntdResizableHeader'

function sumColumnWidths(columns: ColumnsType<unknown>): number {
  return columns.reduce((sum, col) => sum + (parseUniTableColumnWidthValue(col.width) ?? 0), 0)
}

export function useUniTableDetailResizableColumns(options: {
  columnPersistenceId?: string
  columns: ColumnsType<unknown>
}) {
  const { columnPersistenceId, columns } = options
  const tableId =
    typeof columnPersistenceId === 'string' && columnPersistenceId.trim()
      ? columnPersistenceId.trim()
      : undefined
  const widthField = uniTableFormDetailColumnWidthPreferenceField()

  const syncTablePreference = useUserPreferenceStore((s) => s.syncTablePreference)
  const serverColumnWidths = useUserPreferenceStore((s) =>
    tableId
      ? s.getPreference<Record<string, number> | undefined>(
          `ui.tables.${tableId}.${widthField}`,
          undefined,
        )
      : undefined,
  )

  const columnStructureSig = useMemo(
    () =>
      JSON.stringify(
        columns.map((c, i) => [i, c?.key ?? null, c?.dataIndex ?? null, c?.width ?? null]),
      ),
    [columns],
  )

  const [userColumnWidths, setUserColumnWidths] = useState<Record<string, number>>({})
  const columnWidthSyncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingColumnWidthSyncRef = useRef<{
    tableId: string
    widths: Record<string, number>
  } | null>(null)

  useLayoutEffect(() => {
    if (!tableId) {
      setUserColumnWidths({})
      return
    }
    setUserColumnWidths(
      normalizeColumnWidthMap(
        readAccountFormDetailColumnWidths(tableId),
        columns as Record<string, unknown>[],
      ),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- columnStructureSig 与 columns 宽度契约同步
  }, [tableId, columnStructureSig])

  useEffect(() => {
    if (!tableId || serverColumnWidths === undefined) return
    const stripped = normalizeColumnWidthMap(
      serverColumnWidths,
      columns as Record<string, unknown>[],
    )
    setUserColumnWidths((prev) => {
      const nextSig = columnWidthPreferenceSignature(stripped)
      const prevSig = columnWidthPreferenceSignature(prev)
      if (nextSig === prevSig) return prev
      return stripped
    })
  }, [tableId, serverColumnWidths, columns])

  const scheduleColumnWidthSync = useCallback(
    (widths: Record<string, number>) => {
      if (!tableId) return
      pendingColumnWidthSyncRef.current = { tableId, widths }
      if (columnWidthSyncDebounceRef.current) clearTimeout(columnWidthSyncDebounceRef.current)
      columnWidthSyncDebounceRef.current = setTimeout(() => {
        columnWidthSyncDebounceRef.current = null
        const pending = pendingColumnWidthSyncRef.current
        pendingColumnWidthSyncRef.current = null
        if (!pending) return
        syncTablePreference(pending.tableId, {
          [widthField]: pending.widths,
        }).catch((err) => {
          console.error('[UniTableDetail] sync column width preference failed', err)
        })
      }, 800)
    },
    [tableId, syncTablePreference, widthField],
  )

  const handleColumnWidthResizeEnd = useCallback(
    (columnKey: string, width: number) => {
      setUserColumnWidths((prev) => {
        const next = normalizeColumnWidthMap(
          { ...prev, [columnKey]: width },
          columns as Record<string, unknown>[],
        )
        scheduleColumnWidthSync(next)
        return next
      })
    },
    [columns, scheduleColumnWidthSync],
  )

  const columnsWithUserWidths = useMemo(
    () =>
      applyUserColumnWidthOverrides(
        columns as Record<string, unknown>[],
        userColumnWidths,
      ) as ColumnsType<unknown>,
    [columns, userColumnWidths],
  )

  const resizableEnabled = Boolean(tableId)

  const { columns: displayColumns, components: resizeComponents } = useUniTableAntdResizableHeader({
    enabled: resizableEnabled,
    sourceColumns: columnsWithUserWidths as Record<string, unknown>[],
    onResizeEndCommit: handleColumnWidthResizeEnd,
  })

  const totalWidth = useMemo(() => sumColumnWidths(displayColumns), [displayColumns])

  const resetColumnWidths = useCallback(() => {
    setUserColumnWidths({})
    if (columnWidthSyncDebounceRef.current) {
      clearTimeout(columnWidthSyncDebounceRef.current)
      columnWidthSyncDebounceRef.current = null
    }
    pendingColumnWidthSyncRef.current = null
    if (!tableId) return
    syncTablePreference(tableId, { [widthField]: {} }).catch((err) => {
      console.error('[UniTableDetail] reset column width preference failed', err)
    })
  }, [tableId, syncTablePreference, widthField])

  return {
    displayColumns,
    resizeComponents,
    totalWidth,
    resizableEnabled,
    resetColumnWidths,
  }
}