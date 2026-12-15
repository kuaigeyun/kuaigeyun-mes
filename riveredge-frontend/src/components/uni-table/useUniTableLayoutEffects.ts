/**
 * UniTable 布局相关 useLayoutEffect（fillViewport / report / overflow /
 * syncContainerLayout / selectionAlertLayout）。
 * 统一经 observeLayoutTargets（单例 RO + resize bus）。
 * sticky 偏移留在 index（须排在操作列实测之后）。
 */

import React from 'react'
import {
  measureTableBodyOverflowsViewport,
  measureCardViewBodyMaxHeight,
  measureFillViewportTableBodyScrollY,
  measureTableFixedSummaryChromePx,
  measureUniTableFullscreenBodyScrollY,
} from './uniTableScrollPolicy'
import { LIST_PAGE_TABLE_SCROLL } from '../layout-templates/constants'
import { resolveUniReportTableBodyScrollY } from '../uni-report/uniReportScrollPolicy'
import { observeLayoutTargets } from './observeLayoutTargets'
import {
  measureOccupiedWidth,
  readStableTableBudgetWidth,
} from './uniTableDomMeasure'
import { TOOLBAR_CLUSTER_GAP } from './toolbarOverflow'

/** 工具栏 DOM 尚未就绪时的回退：整表宽度低于此值则打印/导入/导出/同步仅图标 */
const DATA_ACTION_ICON_ONLY_MAX_WIDTH = 1280

/** 右侧数据能力已 icon-only 仍不够时，为收纳下拉预留宽度 */
const DATA_ACTION_MENU_ONLY_RESERVE = 80

/** 临界宽度迟滞：有空间时优先展示文案（进入 icon-only 更保守，退出更早） */
const ICON_ONLY_ENTER_SLACK = 12
const ICON_ONLY_EXIT_SLACK = 56

/** 尚未实测到带文案数据能力宽时的决策占位（避免长期卡在 icon-only） */
const DATA_ACTION_LABELED_WIDTH_ESTIMATE = 300

/** 右侧数据能力最小占位（icon / 更多下拉），用于左侧预算 */
const DATA_ACTION_RIGHT_FLOOR = 96

export type UseUniTableLayoutEffectsParams = {
  containerRef: React.RefObject<HTMLDivElement>
  tableBodyPaneRef: React.RefObject<HTMLDivElement>
  fillViewportBody: boolean
  proTableBodyScrollYEnabled: boolean
  setFillViewportMeasuredScrollY: React.Dispatch<React.SetStateAction<number | undefined>>
  setFullscreenMeasuredScrollY: React.Dispatch<React.SetStateAction<number | undefined>>
  setListFixedSummaryChromePx: React.Dispatch<React.SetStateAction<number>>
  reportLayout: boolean
  reportHasFixedSummary: boolean
  reportMeasuredScrollYRef: React.MutableRefObject<number | undefined>
  setReportMeasuredScrollY: React.Dispatch<React.SetStateAction<number | undefined>>
  policyScrollYEnabled: boolean
  setViewportScrollForced: React.Dispatch<React.SetStateAction<boolean>>
  viewportRemeasureKey: string
  viewportRemeasureKeyRef: React.MutableRefObject<string>
  currentViewType: string
  columnStructureSig: string
  showDelayedLoading: boolean
  tableSummaryProp: unknown
  tableDataLength: number
  /** 加载中与实测行数取 min，避免限高把分页挤出视口 */
  scrollPolicyTableDataLength: number
  setDisplayedBodyRowCount: React.Dispatch<React.SetStateAction<number>>
  setContainerLayoutWidth: React.Dispatch<React.SetStateAction<number>>
  setDataActionIconOnly: React.Dispatch<React.SetStateAction<boolean>>
  dataActionIconOnlyRef: React.MutableRefObject<boolean>
  labeledDataActionsWidthRef: React.MutableRefObject<number>
  setDataActionMenuOnly: React.Dispatch<React.SetStateAction<boolean>>
  iconOnlyDataActionsWidthRef: React.MutableRefObject<number>
  setToolbarRightReservePx: React.Dispatch<React.SetStateAction<number>>
  enableRowSelection: boolean
  selectedRowKeysLength: number
  isMobile: boolean
  setSelectionAlertLayout: React.Dispatch<
    React.SetStateAction<{ top: number; height: number } | null>
  >
}

export function useUniTableLayoutEffects(p: UseUniTableLayoutEffectsParams): void {
  const {
    containerRef,
    tableBodyPaneRef,
    fillViewportBody,
    proTableBodyScrollYEnabled,
    setFillViewportMeasuredScrollY,
    setFullscreenMeasuredScrollY,
    setListFixedSummaryChromePx,
    reportLayout,
    reportHasFixedSummary,
    reportMeasuredScrollYRef,
    setReportMeasuredScrollY,
    policyScrollYEnabled,
    setViewportScrollForced,
    viewportRemeasureKey,
    viewportRemeasureKeyRef,
    currentViewType,
    columnStructureSig,
    showDelayedLoading,
    tableSummaryProp,
    tableDataLength,
    scrollPolicyTableDataLength,
    setDisplayedBodyRowCount,
    setContainerLayoutWidth,
    setDataActionIconOnly,
    dataActionIconOnlyRef,
    labeledDataActionsWidthRef,
    setDataActionMenuOnly,
    iconOnlyDataActionsWidthRef,
    setToolbarRightReservePx,
    enableRowSelection,
    selectedRowKeysLength,
    isMobile,
    setSelectionAlertLayout,
  } = p

  React.useLayoutEffect(() => {
    if (reportLayout || fillViewportBody || tableSummaryProp == null) {
      setListFixedSummaryChromePx(0)
      return
    }
    const root = containerRef.current
    if (!root) return

    const measure = () => {
      const measured = measureTableFixedSummaryChromePx(root)
      const next =
        measured > 0 ? Math.ceil(measured) : LIST_PAGE_TABLE_SCROLL.TABLE_FIXED_SUMMARY_EXTRA_PX
      setListFixedSummaryChromePx((prev) => (prev === next ? prev : next))
    }

    measure()
    return observeLayoutTargets(
      [root, root.querySelector('.ant-table-wrapper'), root.querySelector('.ant-table-summary')],
      measure,
    )
  }, [
    containerRef,
    fillViewportBody,
    reportLayout,
    tableSummaryProp,
    columnStructureSig,
    showDelayedLoading,
    tableDataLength,
    setListFixedSummaryChromePx,
  ])

  React.useLayoutEffect(() => {
    const root = containerRef.current
    if (!root) return

    const measure = () => {
      const next = measureUniTableFullscreenBodyScrollY(root)
      setFullscreenMeasuredScrollY((prev) => (prev === next ? prev : next))
    }

    measure()
    document.addEventListener('fullscreenchange', measure)
    const stop = observeLayoutTargets(
      [
        root.querySelector('.uni-table-pro-table'),
        root.querySelector('.ant-pro-table-list-toolbar'),
        root.querySelector('.ant-table-header'),
        root.querySelector('.ant-table-summary'),
        root.querySelector('.ant-table-pagination'),
      ],
      measure,
    )
    return () => {
      document.removeEventListener('fullscreenchange', measure)
      stop()
    }
  }, [
    containerRef,
    setFullscreenMeasuredScrollY,
    tableDataLength,
    showDelayedLoading,
    columnStructureSig,
    tableSummaryProp,
    currentViewType,
  ])

  React.useLayoutEffect(() => {
    if (!fillViewportBody || !proTableBodyScrollYEnabled) {
      setFillViewportMeasuredScrollY(undefined)
      return
    }
    const root = containerRef.current
    if (!root) return

    const measure = () => {
      const next = measureFillViewportTableBodyScrollY(root)
      if (next == null) return
      setFillViewportMeasuredScrollY((prev) => (prev === next ? prev : next))
    }

    measure()
    return observeLayoutTargets(
      [
        root,
        // chrome 计分的元素必须全部在观察列表内：工具栏/搜索行/表头挂载或换行变高时
        // 若不触发重测，scroll.y 会停留旧值，把分页连同其下边距挤出 overflow:hidden 的卡底。
        root.querySelector('.pro-table-button-container'),
        root.querySelector('.ant-pro-table-list-toolbar'),
        root.querySelector('.ant-table-wrapper'),
        root.querySelector('.ant-table-header'),
        root.querySelector('.ant-table-summary'),
        root.querySelector('.ant-table-pagination'),
      ],
      measure,
    )
  }, [
    containerRef,
    fillViewportBody,
    proTableBodyScrollYEnabled,
    setFillViewportMeasuredScrollY,
    tableDataLength,
    showDelayedLoading,
    columnStructureSig,
    tableSummaryProp,
    currentViewType,
  ])

  React.useLayoutEffect(() => {
    if (!reportLayout) {
      reportMeasuredScrollYRef.current = undefined
      setReportMeasuredScrollY(undefined)
      return
    }
    if (currentViewType !== 'table' && currentViewType !== 'detailTable') {
      reportMeasuredScrollYRef.current = undefined
      setReportMeasuredScrollY(undefined)
      return
    }

    const root = containerRef.current
    if (!root) return

    const allowTurnOff = viewportRemeasureKeyRef.current !== viewportRemeasureKey
    viewportRemeasureKeyRef.current = viewportRemeasureKey

    const applyMeasure = (canTurnOff: boolean) => {
      const next = resolveUniReportTableBodyScrollY(root, reportHasFixedSummary)
      setReportMeasuredScrollY((prev) => {
        if (next == null) {
          if (prev == null) return prev
          if (canTurnOff) {
            reportMeasuredScrollYRef.current = undefined
            return undefined
          }
          return prev
        }
        if (prev === next) return prev
        reportMeasuredScrollYRef.current = next
        return next
      })
    }

    applyMeasure(allowTurnOff)
    return observeLayoutTargets(
      [
        root,
        root.querySelector('.ant-table-wrapper'),
        root.querySelector('.ant-table-summary'),
        root.querySelector('.ant-table-pagination'),
        root.querySelector('.ant-table-body'),
      ],
      () => applyMeasure(false),
      { onWindowResize: () => applyMeasure(true) },
    )
  }, [
    containerRef,
    reportLayout,
    reportHasFixedSummary,
    reportMeasuredScrollYRef,
    setReportMeasuredScrollY,
    viewportRemeasureKey,
    viewportRemeasureKeyRef,
    currentViewType,
    columnStructureSig,
    showDelayedLoading,
    tableSummaryProp,
  ])

  React.useLayoutEffect(() => {
    const turnOffForced = () => setViewportScrollForced((prev) => (prev ? false : prev))
    const turnOnForced = () => setViewportScrollForced((prev) => (prev ? prev : true))

    if (reportLayout) {
      turnOffForced()
      return
    }

    if (policyScrollYEnabled) {
      viewportRemeasureKeyRef.current = viewportRemeasureKey
      turnOffForced()
      return
    }
    if (scrollPolicyTableDataLength === 0) {
      viewportRemeasureKeyRef.current = viewportRemeasureKey
      turnOffForced()
      return
    }
    if (currentViewType !== 'table' && currentViewType !== 'detailTable') {
      viewportRemeasureKeyRef.current = viewportRemeasureKey
      turnOffForced()
      return
    }

    const root = containerRef.current
    if (!root) return

    // 数据/分页/视图变化才允许关回。列宽、loading、拆表后的二次测量只能开不能关，
    // 否则 natural ↔ scroll.y 在 useLayoutEffect 里同步振荡（生产 React #185）。
    const allowTurnOff = viewportRemeasureKeyRef.current !== viewportRemeasureKey
    viewportRemeasureKeyRef.current = viewportRemeasureKey
    const overflows = measureTableBodyOverflowsViewport(root)
    if (overflows) {
      turnOnForced()
    } else if (allowTurnOff) {
      turnOffForced()
    }

    const observeOverflowOn = () => {
      if (!measureTableBodyOverflowsViewport(root)) return
      turnOnForced()
    }

    const scrollBody = root.querySelector('.ant-table-body')
    const tbody = (scrollBody?.querySelector('.ant-table-tbody') ??
      root.querySelector('.ant-table-tbody')) as Element | null
    return observeLayoutTargets(
      [
        tbody,
        scrollBody,
        root.querySelector('.ant-table-wrapper'),
        root.querySelector('.ant-table-summary'),
      ],
      observeOverflowOn,
    )
    // 依赖列结构签名而非 effectiveTableColumns：实测会改列宽并生成新 columns 引用，
    // 若再依赖 columns 会在树表展开时 useLayoutEffect → setState → 同步死循环。
  }, [
    containerRef,
    policyScrollYEnabled,
    viewportRemeasureKey,
    viewportRemeasureKeyRef,
    setViewportScrollForced,
    currentViewType,
    columnStructureSig,
    showDelayedLoading,
    reportLayout,
    tableSummaryProp,
    scrollPolicyTableDataLength,
  ])

  React.useLayoutEffect(() => {
    const root = containerRef.current
    const clearLimit = () => {
      const el = root?.querySelector('.uni-table-card-view-body') as HTMLElement | null
      if (!el) return
      el.style.maxHeight = ''
      el.style.overflowY = ''
      el.style.overflowX = ''
      el.classList.remove('hide-scrollbar')
    }
    if (!root || currentViewType !== 'card' || fillViewportBody) {
      clearLimit()
      return
    }

    const apply = () => {
      const el = root.querySelector('.uni-table-card-view-body') as HTMLElement | null
      if (!el) return
      const max = measureCardViewBodyMaxHeight(root)
      if (max == null) {
        el.style.maxHeight = ''
        el.style.overflowY = ''
        el.style.overflowX = ''
        el.classList.remove('hide-scrollbar')
        return
      }
      const next = `${max}px`
      if (el.style.maxHeight !== next) el.style.maxHeight = next
      if (el.style.overflowY !== 'auto') el.style.overflowY = 'auto'
      if (el.style.overflowX !== 'hidden') el.style.overflowX = 'hidden'
      el.classList.add('hide-scrollbar')
    }

    apply()
    return observeLayoutTargets(
      [
        root.querySelector('.uni-table-card-view-body'),
        root.querySelector('.uni-table-alt-view-shell'),
      ],
      apply,
    )
  }, [containerRef, currentViewType, fillViewportBody, scrollPolicyTableDataLength, showDelayedLoading])

  React.useLayoutEffect(() => {
    if (currentViewType !== 'table' && currentViewType !== 'detailTable') {
      setDisplayedBodyRowCount((prev) => (prev === 0 ? prev : 0))
      return
    }
    const root = containerRef.current
    if (!root) return

    const measureDisplayedRows = () => {
      const count = root.querySelectorAll('.ant-table-tbody > tr.ant-table-row').length
      setDisplayedBodyRowCount((prev) => (prev === count ? prev : count))
    }

    measureDisplayedRows()
    return observeLayoutTargets(
      [
        root.querySelector('.ant-table-tbody'),
        root.querySelector('.ant-table-body'),
        root.querySelector('.ant-table-placeholder'),
      ],
      measureDisplayedRows,
    )
  }, [
    containerRef,
    currentViewType,
    columnStructureSig,
    showDelayedLoading,
    setDisplayedBodyRowCount,
  ])

  React.useLayoutEffect(() => {
    const root = containerRef.current
    if (!root) return

    const syncContainerLayout = () => {
      // 列宽预算只读滚动口。该宽度已不含纵向滚动条，布局计划用 layoutWidthIsScrollHost。
      let width = readStableTableBudgetWidth(root)
      if (width <= 0) {
        const altScroll = root.querySelector('.uni-table-alt-view-scroll') as HTMLElement | null
        const altBody = root.querySelector(
          '.uni-table-alt-view-shell > .ant-pro-card > .ant-pro-card-body',
        ) as HTMLElement | null
        const fallback = altScroll?.clientWidth ?? altBody?.clientWidth ?? root.clientWidth
        if (fallback > 0) width = Math.round(fallback)
      }
      if (width > 0) {
        setContainerLayoutWidth((prev) => (prev === width ? prev : width))
      }

      const toolbar = root.querySelector(
        '.ant-pro-table-list-toolbar-container',
      ) as HTMLElement | null
      if (!toolbar) {
        const next = width > 0 && width < DATA_ACTION_ICON_ONLY_MAX_WIDTH
        setDataActionIconOnly((prev) => (prev === next ? prev : next))
        setDataActionMenuOnly(false)
        return
      }

      const left = toolbar.querySelector('.ant-pro-table-list-toolbar-left') as HTMLElement | null
      const dataActions = toolbar.querySelector('.uni-table-data-actions') as HTMLElement | null
      const settings = toolbar.querySelector(
        '.ant-pro-table-list-toolbar-setting-items',
      ) as HTMLElement | null

      const iconOnlyMode = dataActionIconOnlyRef.current
      if (dataActions && iconOnlyMode) {
        iconOnlyDataActionsWidthRef.current = measureOccupiedWidth(dataActions)
      }
      const domRight = measureOccupiedWidth(
        toolbar.querySelector('.ant-pro-table-list-toolbar-right') as HTMLElement | null,
      )
      const measuredLabeled = dataActions && !iconOnlyMode ? measureOccupiedWidth(dataActions) : 0
      if (measuredLabeled > 0) {
        labeledDataActionsWidthRef.current = measuredLabeled
      }
      const labeledNeed =
        labeledDataActionsWidthRef.current ||
        measuredLabeled ||
        DATA_ACTION_LABELED_WIDTH_ESTIMATE
      const iconOnlyNeed = iconOnlyMode
        ? iconOnlyDataActionsWidthRef.current || measureOccupiedWidth(dataActions) || 0
        : iconOnlyDataActionsWidthRef.current || 0

      const optionsWidth = measureOccupiedWidth(settings)
      const toolbarWidth = toolbar.clientWidth
      const rightHost = toolbar.querySelector(
        '.ant-pro-table-list-toolbar-right',
      ) as HTMLElement | null
      const rightColumnWidth = rightHost
        ? rightHost.clientWidth
        : Math.max(0, toolbarWidth - measureOccupiedWidth(left) - TOOLBAR_CLUSTER_GAP)
      /**
       * 右列是 flex:0，宽度会跟着文案变宽，不能拿它判断放不放得下。
       * 用左侧按钮的固有宽度（离屏测量条）从整条工具栏里扣掉，剩下的才是右侧文案预算。
       */
      const leftMeasure = toolbar.querySelector('.uni-table-list-toolbar-measure') as HTMLElement | null
      const leftIntrinsic = measureOccupiedWidth(leftMeasure)
      let searchWidth = 0
      if (left) {
        left
          .querySelectorAll('.uni-search-fuzzy-input, .uni-table-toolbar-search, .uni-toolbar-inline-controls')
          .forEach((node) => {
            searchWidth = Math.max(searchWidth, measureOccupiedWidth(node as HTMLElement))
          })
      }
      const rightLabeledBudget =
        toolbarWidth > 0 && leftIntrinsic > 0
          ? Math.max(0, toolbarWidth - leftIntrinsic - searchWidth - optionsWidth - TOOLBAR_CLUSTER_GAP * 2)
          : Math.max(0, rightColumnWidth - optionsWidth - TOOLBAR_CLUSTER_GAP)

      const prevIconOnly = dataActionIconOnlyRef.current
      const nextIconOnly =
        labeledNeed > 0 &&
        toolbarWidth > 0 &&
        (prevIconOnly
          ? labeledNeed > rightLabeledBudget - ICON_ONLY_EXIT_SLACK
          : labeledNeed > rightLabeledBudget + ICON_ONLY_ENTER_SLACK)

      setDataActionIconOnly((prev) => (prev === nextIconOnly ? prev : nextIconOnly))

      const totalIconNeed = Math.max(iconOnlyNeed, DATA_ACTION_RIGHT_FLOOR) + optionsWidth + TOOLBAR_CLUSTER_GAP

      // 仅极端窄屏才收成单钮「更多」；常规只做到 icon-only，避免有空间仍折叠且菜单文案丢失
      const nextMenuOnly =
        rightColumnWidth > 0 &&
        toolbarWidth < 520 &&
        nextIconOnly &&
        totalIconNeed > rightColumnWidth
      setDataActionMenuOnly((prev) => (prev === nextMenuOnly ? prev : nextMenuOnly))

      const rightReserve = Math.max(
        domRight,
        nextMenuOnly
          ? DATA_ACTION_MENU_ONLY_RESERVE
          : nextIconOnly
            ? Math.max(iconOnlyNeed, DATA_ACTION_RIGHT_FLOOR)
            : labeledNeed,
        DATA_ACTION_RIGHT_FLOOR,
      )
      setToolbarRightReservePx((prev) =>
        Math.abs(prev - rightReserve) < 1 ? prev : rightReserve + TOOLBAR_CLUSTER_GAP,
      )
    }

    syncContainerLayout()
    return observeLayoutTargets(
      [
        root,
        root.querySelector('.uni-table-pro-table .ant-table-body'),
        root.querySelector('.uni-table-pro-table .ant-table-content'),
        root.querySelector('.ant-pro-table-list-toolbar-container'),
        root.querySelector('.ant-pro-table-list-toolbar-left'),
        root.querySelector('.ant-pro-table-list-toolbar-right'),
        root.querySelector('.uni-table-data-actions'),
        root.querySelector('.ant-pro-table-list-toolbar-setting-items'),
      ],
      syncContainerLayout,
    )
  }, [
    containerRef,
    currentViewType,
    setContainerLayoutWidth,
    setDataActionIconOnly,
    dataActionIconOnlyRef,
    labeledDataActionsWidthRef,
    setDataActionMenuOnly,
    iconOnlyDataActionsWidthRef,
    setToolbarRightReservePx,
  ])

  React.useLayoutEffect(() => {
    if (!enableRowSelection || selectedRowKeysLength === 0) return
    const host = tableBodyPaneRef.current
    if (!host) return

    const syncLayout = () => {
      const pager = host.querySelector('.ant-table-wrapper .ant-table-pagination') as HTMLElement | null
      if (!pager) return
      const hostRect = host.getBoundingClientRect()
      const pagerRect = pager.getBoundingClientRect()
      const next = {
        top: Math.max(0, pagerRect.top - hostRect.top),
        height: Math.max(1, pagerRect.height),
      }
      setSelectionAlertLayout((prev) => {
        if (!prev) return next
        if (Math.abs(prev.top - next.top) < 0.5 && Math.abs(prev.height - next.height) < 0.5) return prev
        return next
      })
    }

    syncLayout()
    return observeLayoutTargets(
      [host, host.querySelector('.ant-table-wrapper .ant-table-pagination')],
      syncLayout,
    )
  }, [
    tableBodyPaneRef,
    enableRowSelection,
    selectedRowKeysLength,
    currentViewType,
    isMobile,
    setSelectionAlertLayout,
  ])
}
