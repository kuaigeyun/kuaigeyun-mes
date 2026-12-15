/** 表单明细表列偏好默认命名空间（组件级，各页无需手写 id） */
const FORM_DETAIL_PERSISTENCE_PREFIX = 'components.uni-table-detail'

export function normalizeUniTableDetailFormListName(
  name: string | (string | number)[],
): string {
  if (Array.isArray(name)) return name.map((part) => String(part)).join('.')
  return String(name)
}

function normalizePathnameForPersistence(pathname: string | undefined): string {
  if (!pathname || !pathname.trim()) return 'unknown'
  return pathname
    .trim()
    .replace(/\/+/g, '/')
    .replace(/^\//, '')
    .replace(/\//g, '.')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
}

/**
 * 列设置 / 列宽持久化真源。显式 `columnPersistenceId` 优先；
 * 否则按当前路由 path + Form.List `name` 自动生成（同页多表靠 name 区分）。
 */
export function resolveUniTableDetailColumnPersistenceId(params: {
  columnPersistenceId?: string
  columnPersistenceScope?: string
  pathname?: string
  formListName: string | (string | number)[]
}): string {
  const explicit = typeof params.columnPersistenceId === 'string' ? params.columnPersistenceId.trim() : ''
  if (explicit) return explicit

  const scope =
    typeof params.columnPersistenceScope === 'string' ? params.columnPersistenceScope.trim() : ''
  const listName = normalizeUniTableDetailFormListName(params.formListName)

  if (scope) {
    return `${FORM_DETAIL_PERSISTENCE_PREFIX}.${scope}.${listName}`
  }

  const pathKey = normalizePathnameForPersistence(params.pathname)
  return `${FORM_DETAIL_PERSISTENCE_PREFIX}.${pathKey}.${listName}`
}