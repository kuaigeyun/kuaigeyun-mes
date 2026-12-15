/**
 * UniTable 列表工具栏宽度溢出：左侧功能区收纳进「更多」、右侧数据能力极端窄时进下拉。
 * 主流程动作（新建/下推/删除/提交/审核/批量操作）优先直出；其余动作按宽度折行。
 */

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button, Dropdown, Space, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { MoreOutlined } from '@ant-design/icons'
import { useTranslation } from 'react-i18next'
import type { UniBatchMenuItem } from '../uni-batch'
import {
  getMoreButtonLabel,
  isSelfManagedMenuDropdown,
  mergeOverflowIntoSelfManagedDropdown,
  toMenuItem,
} from '../uni-action/overflow'
import { observeLayoutTargets } from './observeLayoutTargets'
import { measureOccupiedWidth } from './uniTableDomMeasure'
import { UniTableDataActionIconOnlyContext } from './dataActionIconOnlyContext'

/** ProTable 工具栏左簇 / 数据能力 / 设定之间的间距预算（与 useUniTableLayoutEffects 一致） */
export const TOOLBAR_CLUSTER_GAP = 8

/** 功能区相邻按钮间距（与 uni-table.less 工具栏 Space gap 一致） */
export const TOOLBAR_ITEM_GAP = 4
/** 为溢出「更多」按钮预留的宽度 */
const TOOLBAR_MORE_RESERVE = 80

export const LIST_TOOLBAR_ACTIONS_STRIP_CLASS = 'uni-table-list-toolbar-actions'
const LIST_TOOLBAR_MEASURE_STRIP_CLASS = 'uni-table-list-toolbar-measure'

function getElementDisplayName(node: React.ReactElement): string {
  const t = node.type
  if (typeof t === 'function') {
    return (t as { displayName?: string; name?: string }).displayName || (t as { name?: string }).name || ''
  }
  return ''
}

function readToolbarItemKey(node: React.ReactNode): string | undefined {
  if (!React.isValidElement(node)) return undefined
  if (node.key != null) return String(node.key)
  return undefined
}

/** 单据列表主流程：新建/下推/删除/提交/审核/批量操作，优先占用工具栏宽度 */
export function isToolbarDocumentCoreAction(node: React.ReactNode): boolean {
  if (!React.isValidElement(node)) return false
  const name = getElementDisplayName(node)
  const key = readToolbarItemKey(node) ?? ''
  if (name === 'UniBatchDeleteButton' || name === 'UniPullCreateToolbar') return true
  if (name === 'UniPushToolbarButton') return true
  if (name === 'UniDocAuditSubmitButton' || name === 'UniDocAuditMenuButton') return true
  if (key === 'create' || key === 'delete') return true
  if (/create|pull-create/i.test(key)) return true
  if (/push-toolbar|uni-push|push$/i.test(key)) return true
  if (name === 'UniBatchMenuButton') {
    if (/more|extra|close-reopen/i.test(key)) return false
    const text = (node.props as { buttonText?: string }).buttonText
    if (typeof text === 'string') {
      const norm = text.trim().toLowerCase()
      if (norm === '更多' || norm === 'more') return false
    }
    return true
  }
  return false
}

/** 工具栏末尾开关等：窄屏时优先折进「更多」，避免与右侧数据能力抢位 */
function isToolbarLowPriorityFlex(node: React.ReactNode): boolean {
  if (!React.isValidElement(node)) return false
  const name = getElementDisplayName(node)
  if (name === 'UniTableToolbarSwitch') return true
  const key = readToolbarItemKey(node) ?? ''
  return /switch|highlight|overdue/i.test(key)
}

/** 页面已有「更多」批量下拉：溢出项并入其 menu，避免叠第二层「更多」 */
function isToolbarMergeMoreTarget(node: React.ReactNode): boolean {
  if (!React.isValidElement(node)) return false
  if (isSelfManagedMenuDropdown(node)) return true
  const name = getElementDisplayName(node)
  if (name !== 'UniBatchMenuButton') return false
  const key = readToolbarItemKey(node) ?? ''
  if (/more|extra|close-reopen/i.test(key)) return true
  const text = (node.props as { buttonText?: string }).buttonText
  if (typeof text === 'string') {
    const norm = text.trim().toLowerCase()
    if (norm === '更多' || norm === 'more') return true
  }
  return false
}

/** Composite controls own their handlers, permissions and confirmation state. */
export function toToolbarMenuItem(node: React.ReactNode, key: string) {
  const item = toMenuItem(node, key)
  if (item.onClick || !React.isValidElement(node)) return item
  return {
    ...item,
    icon: undefined,
    label: <div onClick={(event) => event.stopPropagation()}>{node}</div>,
  }
}

function mergeOverflowIntoUniBatchMenuButton(
  btn: React.ReactElement,
  overflow: React.ReactNode[],
  keyPrefix: string,
): React.ReactElement {
  const props = btn.props as { menuItems?: UniBatchMenuItem[] }
  const existing = Array.isArray(props.menuItems) ? [...props.menuItems] : []
  const extras: UniBatchMenuItem[] = overflow.map((node, i) => {
    const menuItem = toToolbarMenuItem(node, `${keyPrefix}-merged-${i}`)
    return {
      key: String(menuItem.key ?? `${keyPrefix}-merged-${i}`),
      label: menuItem.label,
      icon: menuItem.icon,
      disabled: menuItem.disabled,
      onClick: (_keys) => {
        menuItem.onClick?.({ domEvent: undefined })
      },
    }
  })
  const needsDivider = existing.length > 0 && extras.length > 0
  const menuItems = needsDivider
    ? [
        ...existing,
        { key: `${keyPrefix}-merged-divider`, label: '-', disabled: true, onClick: () => {} },
        ...extras,
      ]
    : [...existing, ...extras]
  return React.cloneElement(btn, { menuItems })
}

export function flattenToolbarActionItems(input: React.ReactNode): React.ReactNode[] {
  if (input == null || input === false) return []
  if (Array.isArray(input)) {
    return input.flatMap((n) => flattenToolbarActionItems(n))
  }
  if (React.isValidElement(input) && input.type === Space) {
    return React.Children.toArray((input.props as { children?: React.ReactNode }).children)
  }
  return [input]
}

export function planToolbarLeftVisibility(
  items: React.ReactNode[],
  widths: number[],
  budget: number,
): { visible: number[]; overflow: number[] } {
  if (items.length === 0) return { visible: [], overflow: [] }
  if (budget <= 0 || widths.length !== items.length) {
    return { visible: items.map((_, i) => i), overflow: [] }
  }

  const visible: number[] = []
  const overflow: number[] = []
  let used = 0

  const widthAt = (i: number) => Math.max(0, widths[i] ?? 0)

  // 主流程动作始终直出（极窄时允许轻微溢出，由外层 minWidth:0 裁剪）
  for (let i = 0; i < items.length; i += 1) {
    if (!isToolbarDocumentCoreAction(items[i])) continue
    used += (visible.length > 0 ? TOOLBAR_ITEM_GAP : 0) + widthAt(i)
    visible.push(i)
  }

  const flexIndices = items
    .map((_, idx) => idx)
    .filter((idx) => !isToolbarDocumentCoreAction(items[idx]))
  const flexNormal = flexIndices.filter((idx) => !isToolbarLowPriorityFlex(items[idx]))
  const flexLow = flexIndices.filter((idx) => isToolbarLowPriorityFlex(items[idx]))

  const tryPackFlex = (index: number) => {
    const w = widthAt(index)
    const gap = visible.length > 0 ? TOOLBAR_ITEM_GAP : 0
    const pendingAfter = flexIndices.filter(
      (idx) => !visible.includes(idx) && idx !== index && !overflow.includes(idx),
    )
    const moreReserve = pendingAfter.length > 0 ? TOOLBAR_MORE_RESERVE + TOOLBAR_ITEM_GAP : 0
    if (used + gap + w + moreReserve <= budget) {
      used += gap + w
      visible.push(index)
    } else {
      overflow.push(index)
    }
  }

  for (const i of flexNormal) {
    tryPackFlex(i)
  }
  for (const i of flexLow) {
    tryPackFlex(i)
  }

  // 与行操作一致：仅剩 1 项溢出则直出
  if (overflow.length === 1) {
    visible.push(overflow[0])
    overflow.length = 0
  }

  visible.sort((a, b) => a - b)
  return { visible, overflow }
}

function sumToolbarPlanWidth(
  indices: number[],
  widths: number[],
  overflowCount: number,
): number {
  let used = 0
  for (const i of indices) {
    used += (used > 0 ? TOOLBAR_ITEM_GAP : 0) + Math.max(0, widths[i] ?? 0)
  }
  if (overflowCount > 0) {
    used += (used > 0 ? TOOLBAR_ITEM_GAP : 0) + TOOLBAR_MORE_RESERVE
  }
  return used
}

/** 按预算逐级收紧，避免临界宽度「测得过宽但仍画出一行」 */
export function tightenToolbarLeftPlan(
  items: React.ReactNode[],
  widths: number[],
  budget: number,
): { visible: number[]; overflow: number[] } {
  let b = budget
  let plan = planToolbarLeftVisibility(items, widths, b)
  for (let round = 0; round < 10; round += 1) {
    const need = sumToolbarPlanWidth(plan.visible, widths, plan.overflow.length)
    if (need <= b + 1) return plan
    b = Math.max(0, b - (need - b) - TOOLBAR_ITEM_GAP)
    const next = planToolbarLeftVisibility(items, widths, b)
    if (
      next.visible.length === plan.visible.length &&
      next.overflow.length === plan.overflow.length
    ) {
      return next
    }
    plan = next
  }
  return plan
}

function assembleToolbarLeftNodes(
  items: React.ReactNode[],
  visible: number[],
  overflow: number[],
  keyPrefix: string,
): React.ReactNode[] {
  const inline = visible.map((i) => items[i])
  if (overflow.length === 0) {
    return inline
  }

  const mergeIdx = inline.findIndex((node) => isToolbarMergeMoreTarget(node))
  if (mergeIdx >= 0 && React.isValidElement(inline[mergeIdx])) {
  const target = inline[mergeIdx] as React.ReactElement
    const overflowNodes = overflow.map((i) => items[i])
    const merged = isSelfManagedMenuDropdown(target)
      ? mergeOverflowIntoSelfManagedDropdown(target, overflowNodes, keyPrefix)
      : mergeOverflowIntoUniBatchMenuButton(target, overflowNodes, keyPrefix)
    return [...inline.slice(0, mergeIdx), merged, ...inline.slice(mergeIdx + 1)]
  }

  const menuItems = overflow.map((i, idx) => toToolbarMenuItem(items[i], `${keyPrefix}-more-${idx}`)) as MenuProps['items']
  return [
    ...inline,
    <Dropdown
      key={`${keyPrefix}-overflow-more`}
      destroyOnHidden={false}
      menu={{ items: menuItems }}
      trigger={['click']}
    >
      <Button type="default" icon={<MoreOutlined />}>
        {getMoreButtonLabel()}
      </Button>
    </Dropdown>,
  ]
}

export type UniTableListToolbarLeftActionsProps = {
  items: React.ReactNode[]
  isMobile?: boolean
  /** 布局引擎给出的右侧+间距预留（文案/icon/更多），避免左右互抢 */
  rightReservePx?: number
}

export function UniTableListToolbarLeftActions({
  items,
  isMobile = false,
  rightReservePx = 0,
}: UniTableListToolbarLeftActionsProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const itemsList = useMemo(() => items.filter((n) => n != null && n !== false), [items])
  const [plan, setPlan] = useState<{ visible: number[]; overflow: number[] }>(() => ({
    visible: itemsList.map((_, i) => i),
    overflow: [],
  }))

  useLayoutEffect(() => {
    if (isMobile || itemsList.length === 0) {
      setPlan({ visible: itemsList.map((_, i) => i), overflow: [] })
      return
    }
    const sync = () => {
      const toolbar = containerRef.current?.closest('.ant-pro-table-list-toolbar-container') as HTMLElement | null
      const measureHost = measureRef.current
      if (!toolbar || !measureHost) return

      const settings = toolbar.querySelector('.ant-pro-table-list-toolbar-setting-items') as HTMLElement | null
      const leftHost = toolbar.querySelector('.ant-pro-table-list-toolbar-left') as HTMLElement | null
      let searchWidth = 0
      if (leftHost && containerRef.current) {
        const searchNodes = leftHost.querySelectorAll(
          '.uni-search-fuzzy-input, .uni-table-toolbar-search, .uni-toolbar-inline-controls',
        )
        searchNodes.forEach((node) => {
          if (node.contains(containerRef.current)) return
          searchWidth = Math.max(searchWidth, measureOccupiedWidth(node as HTMLElement))
        })
      }

      const rightReserve = Math.max(
        rightReservePx,
        measureOccupiedWidth(toolbar.querySelector('.ant-pro-table-list-toolbar-right') as HTMLElement),
      )

      const budget =
        toolbar.clientWidth -
        rightReserve -
        measureOccupiedWidth(settings) -
        TOOLBAR_CLUSTER_GAP -
        searchWidth

      const measureItems = measureHost.querySelectorAll('[data-uni-toolbar-measure-item]')
      const widths: number[] = []
      measureItems.forEach((el) => {
        widths.push(Math.ceil((el as HTMLElement).getBoundingClientRect().width))
      })

      const next = tightenToolbarLeftPlan(itemsList, widths, Math.max(0, budget))
      setPlan((prev) => {
        if (
          prev.visible.length === next.visible.length &&
          prev.overflow.length === next.overflow.length &&
          prev.visible.every((v, idx) => v === next.visible[idx]) &&
          prev.overflow.every((v, idx) => v === next.overflow[idx])
        ) {
          return prev
        }
        return next
      })
    }

    const toolbar = containerRef.current?.closest('.ant-pro-table-list-toolbar-container')
    return observeLayoutTargets(
      [
        containerRef.current,
        measureRef.current,
        toolbar,
        toolbar?.querySelector('.ant-pro-table-list-toolbar-right'),
        toolbar?.querySelector('.ant-pro-table-list-toolbar-setting-items'),
      ].filter(Boolean) as Element[],
      sync,
    )
  }, [isMobile, itemsList, rightReservePx])

  const rendered = useMemo(() => {
    if (isMobile) {
      return (
        <Space size="small" wrap className={LIST_TOOLBAR_ACTIONS_STRIP_CLASS}>
          {itemsList}
        </Space>
      )
    }
    const nodes = assembleToolbarLeftNodes(itemsList, plan.visible, plan.overflow, 'uni-tb-left')
    return (
      <Space
        className={LIST_TOOLBAR_ACTIONS_STRIP_CLASS}
        size="small"
        wrap={false}
        style={{ whiteSpace: 'nowrap', minWidth: 0 }}
      >
        {nodes}
      </Space>
    )
  }, [isMobile, itemsList, plan.overflow, plan.visible])

  return (
    <div ref={containerRef} className="uni-table-list-toolbar-left-host" style={{ minWidth: 0 }}>
      {rendered}
      {!isMobile ? (
        <div ref={measureRef} className={LIST_TOOLBAR_MEASURE_STRIP_CLASS} aria-hidden>
          {itemsList.map((node, index) => (
            <div key={readToolbarItemKey(node) ?? `measure-${index}`} data-uni-toolbar-measure-item>
              {node}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export type UniTableListToolbarRightActionsProps = {
  children: React.ReactNode
  menuOnly?: boolean
  /** 宽度不足：打印/导入/导出/同步/指标卡以及同簇能力按钮只留图标 */
  iconOnly?: boolean
}

/** 右侧打印/导入/导出：宽度不足时 icon-only；仍不够则收入一个「更多」下拉 */
export function UniTableListToolbarRightActions({
  children,
  menuOnly = false,
  iconOnly = false,
}: UniTableListToolbarRightActionsProps) {
  const { t } = useTranslation()
  const nodes = useMemo(() => React.Children.toArray(children), [children])
  if (nodes.length === 0) return null

  if (!menuOnly) {
    return (
      <UniTableDataActionIconOnlyContext.Provider value={iconOnly}>
        <Space className="uni-table-data-actions" size="small" wrap={false}>
          {nodes}
        </Space>
      </UniTableDataActionIconOnlyContext.Provider>
    )
  }

  const menuItems = nodes.map((node, i) => toToolbarMenuItem(node, `uni-tb-right-${i}`)) as MenuProps['items']
  return (
    <UniTableDataActionIconOnlyContext.Provider value={true}>
      <Dropdown destroyOnHidden={false} menu={{ items: menuItems }} trigger={['click']}>
        <Tooltip title={t('common.more', { defaultValue: '更多' })}>
          <Button type="default" icon={<MoreOutlined />} aria-label={t('common.more', { defaultValue: '更多' })} />
        </Tooltip>
      </Dropdown>
    </UniTableDataActionIconOnlyContext.Provider>
  )
}
