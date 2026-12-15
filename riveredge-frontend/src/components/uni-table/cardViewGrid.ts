import type { CSSProperties } from 'react'

/** 与 antd Grid 默认断点一致 */
const CARD_VIEW_BREAKPOINTS_PX = {
  xs: 0,
  sm: 576,
  md: 768,
  lg: 992,
  xl: 1200,
  xxl: 1600,
} as const

export type CardViewColumnsSpec =
  | number
  | { xs?: number; sm?: number; md?: number; lg?: number; xl?: number; xxl?: number }

/**
 * 按视口宽度解析卡片列数（避免 auto-fill 在滚动条/限高出现后改列数导致卡片二次变宽）。
 */
type BreakpointScreens = Partial<Record<'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl', boolean>>

/** 列数优先跟 antd Grid 断点（与侧栏布局一致），避免误量窄 width 落到 xs 单列 */
export function resolveCardViewColumnCountFromScreens(
  screens: BreakpointScreens,
  columns: CardViewColumnsSpec | undefined,
): number | undefined {
  if (columns == null) return undefined
  if (typeof columns === 'number') {
    const n = Math.floor(columns)
    return n > 0 ? n : undefined
  }
  if (screens.xxl && columns.xxl) return Math.floor(columns.xxl)
  if (screens.xl && columns.xl) return Math.floor(columns.xl)
  if (screens.lg && columns.lg) return Math.floor(columns.lg)
  if (screens.md && columns.md) return Math.floor(columns.md)
  if (screens.sm && columns.sm) return Math.floor(columns.sm)
  if (columns.xs) return Math.floor(columns.xs)

  const windowW = typeof window !== 'undefined' ? window.innerWidth : 0
  if (windowW >= CARD_VIEW_BREAKPOINTS_PX.xxl && columns.xxl) return Math.floor(columns.xxl)
  if (windowW >= CARD_VIEW_BREAKPOINTS_PX.xl && columns.xl) return Math.floor(columns.xl)
  if (windowW >= CARD_VIEW_BREAKPOINTS_PX.lg && columns.lg) return Math.floor(columns.lg)
  if (windowW >= CARD_VIEW_BREAKPOINTS_PX.md && columns.md) return Math.floor(columns.md)
  if (windowW >= CARD_VIEW_BREAKPOINTS_PX.sm && columns.sm) return Math.floor(columns.sm)
  if (columns.xs) return Math.floor(columns.xs)
  return 2
}

export function resolveCardViewColumnCount(
  viewportWidth: number,
  columns: CardViewColumnsSpec | undefined,
): number | undefined {
  if (columns == null) return undefined
  if (typeof columns === 'number') {
    const n = Math.floor(columns)
    return n > 0 ? n : undefined
  }
  const w = Math.max(0, Math.floor(viewportWidth))
  const pick = (...keys: (keyof typeof CARD_VIEW_BREAKPOINTS_PX)[]) => {
    for (let i = keys.length - 1; i >= 0; i -= 1) {
      const key = keys[i]
      if (w >= CARD_VIEW_BREAKPOINTS_PX[key]) {
        const n = columns[key]
        if (typeof n === 'number' && n > 0) return Math.floor(n)
      }
    }
    return undefined
  }
  return (
    pick('xxl', 'xl', 'lg', 'md', 'sm', 'xs') ??
    (typeof columns.xs === 'number' && columns.xs > 0 ? Math.floor(columns.xs) : undefined) ??
    2
  )
}

export const CARD_VIEW_GRID_GAP_PX = 16

/** 在断点列数基础上，按容器宽度与 minCardWidth 收口，避免列宽低于最小宽度 */
export function clampCardViewColumnCountToHost(
  hostWidth: number,
  minCardWidth: number,
  columnCount: number,
  gap = CARD_VIEW_GRID_GAP_PX,
): number {
  if (columnCount <= 0) return columnCount
  const w = Math.max(0, Math.floor(hostWidth))
  if (w <= 0) return columnCount
  const maxFit = Math.max(1, Math.floor((w + gap) / (minCardWidth + gap)))
  return Math.min(columnCount, maxFit)
}

export function buildCardViewGridStyle(options: {
  layout: 'grid' | 'waterfall'
  minCardWidth: number
  columnCount?: number
}): CSSProperties {
  const { layout, minCardWidth, columnCount } = options
  if (layout === 'waterfall') {
    return { columns: `${minCardWidth}px auto`, columnGap: CARD_VIEW_GRID_GAP_PX }
  }
  const base: CSSProperties = {
    gap: CARD_VIEW_GRID_GAP_PX,
    width: '100%',
    alignItems: 'start',
    alignContent: 'start',
    gridAutoRows: 'auto',
  }
  if (columnCount != null && columnCount > 0) {
    return {
      ...base,
      display: 'grid',
      gridTemplateColumns: `repeat(${columnCount}, minmax(${minCardWidth}px, 1fr))`,
    }
  }
  return {
    ...base,
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${minCardWidth}px, 1fr))`,
  }
}

export function resolveCardViewGridHostWidth(
  containerLayoutWidth: number,
  containerClientWidth: number,
): number {
  const windowW = typeof window !== 'undefined' ? window.innerWidth : 0
  let host = Math.max(containerLayoutWidth, containerClientWidth)
  // 卡片模式下容器限宽有时误量为极窄值，勿用于 auto-fill
  if (host > 0 && host < 400 && windowW >= 768) {
    host = Math.max(containerClientWidth, 0)
  }
  if (host > 0) return host
  if (windowW > 0) return Math.max(576, windowW - 280)
  return 1200
}