import type { ColumnsState } from '@ant-design/pro-components'
import type { ColumnsType } from 'antd/es/table'
import { columnSort } from '@ant-design/pro-table/es/utils/columnSort'

import {
  getProColumnStateKey,
  lockCodeOwnedFixedInColumnsState,
} from '../uni-table/uniTableLayoutEngine'

type ColumnWithIndex<T> = ColumnsType<T>[number] & { index: number }

/** 按列设置过滤显隐并排序（对齐 ProTable columnSort） */
export function applyColumnsStateToAntdColumns<T>(
  columns: ColumnsType<T>,
  columnsState: Record<string, ColumnsState> | undefined,
): ColumnsType<T> {
  if (!columnsState || !Object.keys(columnsState).length) return columns
  const cols = columns as Record<string, unknown>[]
  const locked = lockCodeOwnedFixedInColumnsState(columnsState, cols)
  const withIndex: ColumnWithIndex<T>[] = columns.map((col, index) => ({
    ...col,
    index,
  }))
  const visible = withIndex.filter((col, index) => {
    const stateKey = getProColumnStateKey(col, index)
    return locked[stateKey]?.show !== false
  })
  return [...visible].sort(columnSort(locked)).map(({ index: _i, ...col }) => col) as ColumnsType<T>
}