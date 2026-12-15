import { describe, expect, it, beforeEach } from 'vitest'
import {
  clearUniTableListViewMemory,
  listSearchSnapshotStillCurrent,
  readUniTableListView,
  uniTableListViewEnabled,
  uniTableListViewKey,
  writeUniTableListView,
} from './listViewMemory'

describe('uniTable list view memory', () => {
  beforeEach(() => {
    clearUniTableListViewMemory()
  })

  it('remembers any list that has a column persistence id', () => {
    expect(uniTableListViewEnabled('apps.kuaicaiwu.pages.finance-management.payments.list-v14')).toBe(true)
    expect(uniTableListViewEnabled('')).toBe(false)
    expect(uniTableListViewEnabled(undefined)).toBe(false)
  })

  it('keeps submitted search until reset writes an empty search', () => {
    const key = uniTableListViewKey(
      '/apps/kuaicaiwu/finance-management/payments',
      'apps.kuaicaiwu.pages.finance-management.payments.list-v14',
    )
    writeUniTableListView(key, {
      current: 2,
      search: { keyword: '武汉', status: 'Confirmed' },
      searchLocked: true,
    })
    expect(readUniTableListView(key)?.search).toEqual({ keyword: '武汉', status: 'Confirmed' })
    expect(readUniTableListView(key)?.current).toBe(2)

    writeUniTableListView(key, {
      current: 1,
      search: {},
      searchLocked: true,
    })
    expect(readUniTableListView(key)?.search).toEqual({})
    expect(readUniTableListView(key)?.current).toBe(1)
  })

  it('does not let a stale request overwrite a newer search', () => {
    expect(listSearchSnapshotStillCurrent({ keyword: '武汉' }, { keyword: '武汉' })).toBe(true)
    expect(listSearchSnapshotStillCurrent({ keyword: '武汉' }, {})).toBe(false)
    expect(listSearchSnapshotStillCurrent({}, undefined)).toBe(true)
  })
})
