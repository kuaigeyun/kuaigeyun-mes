import { isUniTableFillerColumn } from '../../utils/uniTableLayoutColumns'
import { widenListFieldColumnForSorter } from '../../apps/kuaizhizao/pages/sales-management/shared/listFieldColumnWidths'
import { isUniTableOperationColumn } from '../uni-action'

/** 系统配置、个人中心列表：可比较的列默认打开排序。 */
export function isSystemListSortTable(columnPersistenceId?: string | null): boolean {
  if (!columnPersistenceId) return false
  return (
    columnPersistenceId.startsWith('pages.system.')
    || columnPersistenceId.startsWith('pages.personal.')
  )
}

const SKIP_SORT_FIELDS = new Set(['avatar', 'option', 'action'])

/** 未声明 sorter 的数据列打开排序；页面写了 sorter: false 的列保持关闭。 */
export function applySystemListColumnSorters<T extends Record<string, any>>(columns: T[]): T[] {
  if (!columns?.length) return columns
  return columns.map((col) => {
    if (!col || col.hideInTable) return col
    if (isUniTableOperationColumn(col) || isUniTableFillerColumn(col)) return col
    if (col.sorter != null) return col
    const dataIndex = col.dataIndex
    if (dataIndex == null || dataIndex === '') return col
    const field = Array.isArray(dataIndex) ? dataIndex.join('.') : String(dataIndex)
    const key = String(col.key ?? field)
    if (SKIP_SORT_FIELDS.has(field) || SKIP_SORT_FIELDS.has(key)) return col
    // 字段表给宽时没算这个排序钮：表头放不下就按表头放宽
    return widenListFieldColumnForSorter({ ...col, sorter: true })
  })
}

export function readActiveProTableSort(
  sort: Record<string, unknown> | null | undefined,
): { field: string; desc: boolean } | null {
  const entries = Object.entries(sort || {}).filter(
    ([, order]) => order === 'ascend' || order === 'descend',
  )
  if (!entries.length) return null
  const [field, order] = entries[0]
  return { field, desc: order === 'descend' }
}

function readPath(record: any, field: string): unknown {
  if (record == null || !field) return undefined
  if (!field.includes('.')) return record[field]
  let cur = record
  for (const key of field.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = cur[key]
  }
  return cur
}

function relationLabel(value: unknown): string {
  if (value == null) return ''
  if (typeof value !== 'object') return String(value)
  const row = value as Record<string, unknown>
  const text = row.name ?? row.full_name ?? row.label ?? row.username ?? row.code ?? row.title
  return text == null ? '' : String(text)
}

/** 排序值：原始字段优先；外键列改读关联名称，多选读名称连写。 */
export function readUniTableSortValue(record: any, field: string): unknown {
  const direct = readPath(record, field)
  if (field.endsWith('_uuid')) {
    const related = record?.[field.slice(0, -'_uuid'.length)]
    const label = relationLabel(related)
    if (label) return label
  }
  if (typeof direct === 'number' || typeof direct === 'boolean') return direct
  if (typeof direct === 'string') return direct
  if (Array.isArray(direct)) {
    return direct.map(relationLabel).filter(Boolean).join('、')
  }
  if (direct && typeof direct === 'object') return relationLabel(direct)
  if (field.endsWith('_uuid')) {
    const related = record?.[field.slice(0, -'_uuid'.length)]
    const label = relationLabel(related)
    if (label) return label
  }
  return direct
}

function compareSortValue(a: unknown, b: unknown, desc: boolean): number {
  const aEmpty = a == null || a === ''
  const bEmpty = b == null || b === ''
  if (aEmpty && bEmpty) return 0
  if (aEmpty) return 1
  if (bEmpty) return -1
  let base = 0
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    base = Number(Boolean(a)) - Number(Boolean(b))
  } else if (typeof a === 'number' || typeof b === 'number') {
    base = Number(a) - Number(b)
  } else {
    base = String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' })
  }
  return desc ? -base : base
}

/** 同一层级一起排；有 children 的树每一层都排。未点表头时保持原顺序。 */
export function sortUniTableRows<T>(
  rows: T[],
  sort: Record<string, unknown> | null | undefined,
): T[] {
  const active = readActiveProTableSort(sort)
  if (!active || !rows?.length) return rows
  const next = rows.map((row) => {
    const children = (row as { children?: T[] } | null)?.children
    if (!Array.isArray(children) || children.length === 0) return row
    return { ...(row as object), children: sortUniTableRows(children, sort) } as T
  })
  next.sort((left, right) =>
    compareSortValue(
      readUniTableSortValue(left, active.field),
      readUniTableSortValue(right, active.field),
      active.desc,
    ),
  )
  return next
}

export function rowsAreTree<T>(rows: T[]): boolean {
  return rows.some((row) => Array.isArray((row as { children?: unknown })?.children))
}

/** 分页接口单次可取回的上限。超过后只排当前页，避免把整表日志拉进浏览器。 */
export const SYSTEM_LIST_FULL_SORT_MAX = 200
