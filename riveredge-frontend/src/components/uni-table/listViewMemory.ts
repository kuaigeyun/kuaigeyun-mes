/**
 * 列表离开后再回来时，记住页码和已提交的搜索。
 * 普通列表不保活，进详情 / 编辑会卸掉表格，条件只活在 ProTable 内部。
 * 所有带 columnPersistenceId 的 UniTable 都记；点「重置」写成空条件。
 * 登出时清空，避免同一标签页换人后还停在上一用户的页码和条件。
 */

export type UniTableListViewSnapshot = {
  current: number
  /** searchParamsRef 已提交时的条件；空对象表示用户主动清空 */
  search?: Record<string, unknown>
  searchLocked: boolean
}

const memory = new Map<string, UniTableListViewSnapshot>()

/** 有稳定列表身份才记。没有 columnPersistenceId 的临时表与同路由其它表会抢同一条记忆。 */
export function uniTableListViewEnabled(columnPersistenceId?: string | null): boolean {
  return Boolean((columnPersistenceId || '').trim())
}

function searchValueKey(value: unknown): string {
  if (value == null || value === '') return ''
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

/** 请求发出时抓到的条件是否仍是当前已提交条件。过期请求不得覆盖重置后的记忆。 */
export function listSearchSnapshotStillCurrent(
  captured: Record<string, unknown> | undefined,
  live: Record<string, unknown> | undefined,
): boolean {
  if (live === undefined) return true
  const left = captured ?? {}
  const right = live
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  for (const key of keys) {
    if (searchValueKey(left[key]) !== searchValueKey(right[key])) return false
  }
  return true
}

export function uniTableListViewKey(pathname: string, columnPersistenceId?: string): string {
  const path = (pathname || '/').replace(/\/$/, '') || '/'
  const id = (columnPersistenceId || '').trim()
  return id ? `${path}::${id}` : path
}

export function readUniTableListView(key: string): UniTableListViewSnapshot | undefined {
  const snap = memory.get(key)
  if (!snap) return undefined
  const current = Math.floor(Number(snap.current))
  if (!Number.isFinite(current) || current < 1) return undefined
  return {
    current,
    searchLocked: snap.searchLocked,
    search: snap.search ? { ...snap.search } : snap.search,
  }
}

export function writeUniTableListView(key: string, snapshot: UniTableListViewSnapshot): void {
  const current = Math.floor(Number(snapshot.current))
  if (!key || !Number.isFinite(current) || current < 1) return
  memory.set(key, {
    current,
    searchLocked: snapshot.searchLocked,
    search: snapshot.search ? { ...snapshot.search } : undefined,
  })
}

export function clearUniTableListViewMemory(): void {
  memory.clear()
}
