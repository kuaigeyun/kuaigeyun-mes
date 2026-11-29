import type { ColumnsState } from '@ant-design/pro-components'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { useUserPreferenceStore } from '../../stores/userPreferenceStore'
import {
  buildDefaultColumnsStateMap,
  clearPersistedColumnsState,
  lockCodeOwnedFixedInColumnsState,
  mergeColumnsStateWithCodeContract,
  stripColumnsStateForPersistence,
  writePersistedColumnsState,
} from '../uni-table/uniTableLayoutEngine'
import {
  columnsStatePreferenceSignature,
  readAccountFormDetailColumnsState,
  uniTableFormDetailColumnsLocalStorageKey,
  uniTableFormDetailColumnsPreferenceField,
} from '../uni-table/uniTableColumnPreference'

export function useUniTableDetailColumnsState(options: {
  columnPersistenceId?: string
  columns: ColumnsType<unknown>
}) {
  const { columnPersistenceId, columns } = options
  const tableId =
    typeof columnPersistenceId === 'string' && columnPersistenceId.trim()
      ? columnPersistenceId.trim()
      : undefined
  const columnsField = uniTableFormDetailColumnsPreferenceField()
  const columnsPersistenceFullKey = tableId
    ? uniTableFormDetailColumnsLocalStorageKey(tableId)
    : undefined

  const syncTablePreference = useUserPreferenceStore((s) => s.syncTablePreference)
  const serverColumnsPreference = useUserPreferenceStore((s) =>
    tableId
      ? s.getPreference<Record<string, Partial<ColumnsState>> | undefined>(
          `ui.tables.${tableId}.${columnsField}`,
          undefined,
        )
      : undefined,
  )

  const columnContractSig = useMemo(
    () =>
      JSON.stringify(
        columns.map((c, i) => [
          i,
          c?.key ?? null,
          c?.dataIndex ?? null,
          c?.fixed ?? null,
        ]),
      ),
    [columns],
  )

  const [columnsStateValue, setColumnsStateValue] = useState<Record<string, ColumnsState>>(() =>
    mergeColumnsStateWithCodeContract(
      columns as Record<string, unknown>[],
      tableId ? readAccountFormDetailColumnsState(tableId, columnsPersistenceFullKey) : undefined,
    ),
  )

  useLayoutEffect(() => {
    if (!tableId) {
      setColumnsStateValue(buildDefaultColumnsStateMap(columns as Record<string, unknown>[]))
      return
    }
    setColumnsStateValue(
      mergeColumnsStateWithCodeContract(
        columns as Record<string, unknown>[],
        readAccountFormDetailColumnsState(tableId, columnsPersistenceFullKey),
      ),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId, columnContractSig])

  useEffect(() => {
    if (!tableId || serverColumnsPreference === undefined) return
    const stripped = stripColumnsStateForPersistence(
      serverColumnsPreference as Record<string, ColumnsState>,
      columns as Record<string, unknown>[],
    ) as Record<string, Partial<ColumnsState>>
    if (!stripped || Object.keys(stripped).length === 0) return
    setColumnsStateValue((prev) => {
      const next = mergeColumnsStateWithCodeContract(
        columns as Record<string, unknown>[],
        stripped,
      )
      const nextSig = columnsStatePreferenceSignature(stripColumnsStateForPersistence(next, columns as Record<string, unknown>[]))
      const prevSig = columnsStatePreferenceSignature(
        stripColumnsStateForPersistence(prev, columns as Record<string, unknown>[]),
      )
      if (nextSig === prevSig) return prev
      return next
    })
  }, [tableId, serverColumnsPreference, columns, columnContractSig])

  const columnsSyncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingColumnsSyncRef = useRef<{
    tableId: string
    columns: Record<string, Partial<ColumnsState>>
  } | null>(null)

  const handleColumnsStateChange = useCallback(
    (map: Record<string, ColumnsState> | undefined) => {
      const merged = mergeColumnsStateWithCodeContract(
        columns as Record<string, unknown>[],
        stripColumnsStateForPersistence(map, columns as Record<string, unknown>[]) as Record<
          string,
          Partial<ColumnsState>
        >,
      )
      setColumnsStateValue(merged)
      writePersistedColumnsState(columnsPersistenceFullKey, merged, columns as Record<string, unknown>[])
      if (!tableId) return
      const columnsPayload = stripColumnsStateForPersistence(
        merged,
        columns as Record<string, unknown>[],
      ) as Record<string, Partial<ColumnsState>>
      pendingColumnsSyncRef.current = { tableId, columns: columnsPayload }
      if (columnsSyncDebounceRef.current) clearTimeout(columnsSyncDebounceRef.current)
      columnsSyncDebounceRef.current = setTimeout(() => {
        columnsSyncDebounceRef.current = null
        const pending = pendingColumnsSyncRef.current
        pendingColumnsSyncRef.current = null
        if (!pending) return
        syncTablePreference(pending.tableId, {
          [columnsField]: pending.columns,
        }).catch((err) => {
          console.error('[UniTableDetail] sync column preference failed', err)
        })
      }, 800)
    },
    [columns, columnsPersistenceFullKey, tableId, syncTablePreference, columnsField],
  )

  const lockedColumnsState = useMemo(
    () =>
      lockCodeOwnedFixedInColumnsState(columnsStateValue, columns as Record<string, unknown>[]),
    [columnsStateValue, columns],
  )

  const columnsStateForContainer = useMemo(() => {
    const columnDefaults = buildDefaultColumnsStateMap(columns as Record<string, unknown>[])
    return {
      value: lockedColumnsState,
      defaultValue: columnDefaults,
      onChange: handleColumnsStateChange,
      persistenceKey: undefined,
      persistenceType: undefined,
    }
  }, [columns, lockedColumnsState, handleColumnsStateChange])

  const resetColumnsState = useCallback(() => {
    const defaults = buildDefaultColumnsStateMap(columns as Record<string, unknown>[])
    setColumnsStateValue(defaults)
    clearPersistedColumnsState(columnsPersistenceFullKey)
    if (tableId) {
      syncTablePreference(tableId, { [columnsField]: {} }).catch((err) => {
        console.error('[UniTableDetail] reset column preference failed', err)
      })
    }
  }, [columns, columnsPersistenceFullKey, tableId, syncTablePreference, columnsField])

  return {
    enabled: Boolean(tableId),
    columnsStateValue: lockedColumnsState,
    columnsStateForContainer,
    resetColumnsState,
  }
}