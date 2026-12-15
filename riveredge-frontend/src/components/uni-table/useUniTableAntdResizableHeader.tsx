/**
 * UniTable 表头拖宽（自研，antd 官方 resizable 模式）。
 *
 * 设计：**没有独立指示层，拖拽热路径完全脱离 React**。
 * - 把手 Pointer Capture + 直写该列 `<col>` / 表格总宽：列边缘每帧精确等于指针位置；
 * - 拖拽期间任何原因的重渲染（RO 级联等）都会在 layout effect 里用最新宽度自愈，
 *   不会被 colgroup 的旧值闪覆盖；
 * - 松手经 onCommit 交给布局引擎/持久化接管（一次渲染，交接无缝）。
 * 单一几何：所见即所得，指示线与分隔线分离在此架构下不可能发生。
 */
import React from 'react'

import {
  getProColumnStateKey,
  isUniTableUserResizableColumn,
  parseUniTableColumnWidthValue,
  UNI_TABLE_USER_COLUMN_WIDTH_MIN,
  UNI_TABLE_USER_COLUMN_WIDTH_MAX,
} from './uniTableLayoutEngine'
import { isUniTableFillerColumn } from '../../utils/uniTableLayoutColumns'

const UNI_TABLE_RESIZE_PROP = 'uniTableResize' as const
const UNI_TABLE_FLEX_MIN_ATTR = 'data-uni-flex-min' as const

type UniTableResizePayload = {
  key: string
  width: number
  minWidth: number
  maxWidth: number
  onCommit: (columnKey: string, width: number) => void
}

/** 表头单元格：无拖拽元数据的列原样透传 th，绝不改 className/style；带元数据的列附加拖宽把手 */
const UniResizableHeaderCell: React.FC<Record<string, unknown>> = (props) => {
  const resize = props[UNI_TABLE_RESIZE_PROP] as UniTableResizePayload | undefined
  if (!resize) {
    const { [UNI_TABLE_RESIZE_PROP]: _unused, ...rest } = props
    return <th {...rest} />
  }
  return <UniResizableHeaderCellInner {...props} />
}

const UniResizableHeaderCellInner: React.FC<Record<string, unknown>> = (props) => {
  const {
    [UNI_TABLE_RESIZE_PROP]: resize,
    className,
    children,
    style,
    ...rest
  } = props as {
    [UNI_TABLE_RESIZE_PROP]: UniTableResizePayload
    className?: string
    children?: React.ReactNode
    style?: React.CSSProperties
  } & Record<string, unknown>
  const [dragging, setDragging] = React.useState(false)
  /** 拖拽会话句柄：layout effect 自愈用（React 重渲染后以最新宽度重写 col） */
  const sessionRef = React.useRef<{
    th: HTMLTableCellElement
    col: HTMLElement | null
    table: HTMLTableElement | null
    flexCol: HTMLElement | null
    baseColWidth: number
    baseFlexWidth: number
    flexMinWidth: number
    baseTableWidth: number
    layoutWidth: number
    last: number
  } | null>(null)

  const writeCol = React.useCallback(() => {
    const s = sessionRef.current
    if (!s) return
    if (s.col) s.col.style.width = `${s.last}px`
    if (!s.table) return
    if (s.flexCol && s.flexCol !== s.col) {
      // 与布局引擎 applyPrimaryFlexWidthPatch 同公式：拉窄/拉宽由余量列同步伸缩，
      // 既避免表格总宽跌破 min-width:100% 触发浏览器按比例拉胖被拖列，又保证松手零跳变
      const othersWidth = s.baseTableWidth - s.baseColWidth - s.baseFlexWidth + s.last
      const nextFlex = Math.max(s.flexMinWidth, s.layoutWidth - othersWidth)
      s.flexCol.style.width = `${nextFlex}px`
      s.table.style.width = `${Math.max(0, othersWidth + nextFlex)}px`
    } else {
      if (s.flexCol === s.col) {
        // 自拖余量列：松开 min-width:100%（否则拖窄的赤字按比例摊回所有列）
        s.table.style.minWidth = '0'
      }
      s.table.style.width = `${Math.max(0, s.baseTableWidth - s.baseColWidth + s.last)}px`
    }
  }, [])

  // 拖拽期间每次渲染后都用最新宽度自愈（无依赖数组：RO 级联等任何重渲染
  // 都会重置 colgroup / 表格宽度，须在提交后、绘制前以指针位置重写）
  React.useLayoutEffect(() => {
    if (dragging) writeCol()
  })

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLSpanElement>) => {
      if (!resize) return
      // 不触发表头点击（排序等）
      event.stopPropagation()
      event.preventDefault()
      const el = event.currentTarget
      const startX = event.clientX
      const th = el.closest('th') as HTMLTableCellElement | null
      const table = th?.closest('table') as HTMLTableElement | null
      const colIndex = th?.cellIndex ?? -1
      const cols = table ? Array.from(table.querySelectorAll(':scope > colgroup > col')) : []
      const col = (cols[colIndex] ?? null) as HTMLElement | null
      if (!th || !col || !table) return
      // 基准用「按下瞬间的实际渲染宽」：fixed 布局会把 col 声明宽按表格总宽比例
      // 拉伸/压缩，声明宽 ≠ 渲染宽；用渲染宽做基准，拖动全程指针与列边缘 1:1
      const base = Math.max(
        resize.minWidth,
        th.getBoundingClientRect().width || resize.width || 150,
      )
      const baseColWidth = parseFloat(col.style.width) || base
      const baseTableWidth = cols.reduce(
        (sum, c) => sum + (parseFloat((c as HTMLElement).style.width) || 0),
        0,
      )
      const flexTh = table.querySelector(
        `thead th[${UNI_TABLE_FLEX_MIN_ATTR}]`,
      ) as HTMLTableCellElement | null
      const flexCol =
        flexTh && flexTh !== th
          ? ((cols[flexTh.cellIndex] ?? null) as HTMLElement | null)
          : null
      const baseFlexWidth = flexCol
        ? parseFloat(flexCol.style.width) || flexTh!.getBoundingClientRect().width || 0
        : 0
      const flexMinWidth = flexTh
        ? Number(flexTh.getAttribute(UNI_TABLE_FLEX_MIN_ATTR)) || 0
        : 0
      const scrollbarTh = table.querySelector('thead th.ant-table-cell-scrollbar')
      const scrollbarSlot = scrollbarTh ? scrollbarTh.getBoundingClientRect().width : 0
      const hostWidth = table.parentElement?.clientWidth ?? 0
      const layoutWidth = Math.max(0, hostWidth - scrollbarSlot)
      let last = base
      sessionRef.current = {
        th,
        col,
        table,
        flexCol,
        baseColWidth,
        baseFlexWidth,
        flexMinWidth,
        baseTableWidth,
        layoutWidth,
        last,
      }
      setDragging(true)
      document.body.style.userSelect = 'none'
      // 指针捕获：拖出视口/窗口外事件仍送达把手，任何浏览器都跟手
      try {
        el.setPointerCapture(event.pointerId)
      } catch {
        /* 指针已释放等场景忽略 */
      }

      const onMove = (moveEvent: PointerEvent) => {
        last = Math.min(
          resize.maxWidth,
          Math.max(resize.minWidth, base + (moveEvent.clientX - startX)),
        )
        if (sessionRef.current) sessionRef.current.last = last
        writeCol()
      }
      const finish = (commit: boolean) => {
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerup', onUp)
        el.removeEventListener('pointercancel', onCancel)
        try {
          el.releasePointerCapture(event.pointerId)
        } catch {
          /* 已释放 */
        }
        document.body.style.userSelect = ''
        // 清掉自拖余量列期间的 min-width 豁免，交回提交后的布局引擎/filler
        if (sessionRef.current?.table) sessionRef.current.table.style.minWidth = ''
        sessionRef.current = null
        setDragging(false)
        if (commit) resize.onCommit(resize.key, Math.round(last))
      }
      const onUp = () => finish(true)
      const onCancel = () => finish(false)
      el.addEventListener('pointermove', onMove)
      el.addEventListener('pointerup', onUp)
      el.addEventListener('pointercancel', onCancel)
    },
    [resize, writeCol],
  )

  return (
    <th
      {...rest}
      className={`${className || ''} uni-table-resizable-th${dragging ? ' uni-table-resizable-th--dragging' : ''}`.trim()}
      style={{ ...style, overflow: resize ? 'unset' : style?.overflow }}
    >
      {children}
      {resize ? (
        <span
          className="uni-table-resize-handle"
          onPointerDown={onPointerDown}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        />
      ) : null}
    </th>
  )
}

/** onHeaderCell 返回的拖拽元数据（挂在 th props 上，由 UniResizableHeaderCell 消费） */
function buildUniTableResizeHeaderCellProps<T extends Record<string, unknown>>(
  col: T,
  index: number,
  onCommit: (columnKey: string, width: number) => void,
): Record<string, unknown> {
  const key = getProColumnStateKey(col, index)
  const widthRaw = (col as { width?: unknown }).width
  const toNumber = (v: unknown, fallback: number) => {
    const n = Number(v)
    return Number.isFinite(n) && n > 0 ? n : fallback
  }
  return {
    [UNI_TABLE_RESIZE_PROP]: {
      key,
      width: toNumber(widthRaw, 0),
      // 允许拖窄到全局最小像素（48px）：布局引擎会把已保存/固定列的 width 同步写进 col.minWidth，
      // 若读 col.minWidth 会形成只能拉宽不能拉窄的单向棘轮
      minWidth: UNI_TABLE_USER_COLUMN_WIDTH_MIN,
      maxWidth: UNI_TABLE_USER_COLUMN_WIDTH_MAX,
      onCommit,
    } satisfies UniTableResizePayload,
  }
}

export function useUniTableAntdResizableHeader<T extends Record<string, unknown>>(options: {
  enabled: boolean
  sourceColumns: T[]
  onResizeEndCommit: (columnKey: string, width: number) => void
}) {
  const { enabled, sourceColumns, onResizeEndCommit } = options

  const components = React.useMemo(() => {
    if (!enabled) return undefined
    return { header: { cell: UniResizableHeaderCell } }
  }, [enabled])

  const columns = React.useMemo(() => {
    if (!enabled) return sourceColumns
    return (sourceColumns as Record<string, unknown>[]).map((col, index) => {
      const isRemainder = col.uniTableRemainderFlex === true
      if (!isUniTableUserResizableColumn(col)) {
        const isFiller = isUniTableFillerColumn(col)
        if (!isFiller && !isRemainder) {
          return { ...col, resizable: false as const }
        }
        const flexMin = isFiller
          ? 0
          : parseUniTableColumnWidthValue(col.minWidth) ?? 200
        return {
          ...col,
          resizable: false as const,
          onHeaderCell: (data?: Record<string, unknown>) =>
            wrapHeaderCellProps((col as { onHeaderCell?: unknown }).onHeaderCell, {
              [UNI_TABLE_FLEX_MIN_ATTR]: flexMin,
            })(data),
        }
      }
      const resizeProps = buildUniTableResizeHeaderCellProps(col, index, onResizeEndCommit)
      return {
        ...col,
        resizable: true as const,
        onHeaderCell: (data?: Record<string, unknown>) =>
          wrapHeaderCellProps(
            (col as { onHeaderCell?: unknown }).onHeaderCell,
            // 余量列同时携带 flex 最小宽标记：其它列拖动时按此联动余量列伸缩
            isRemainder
              ? {
                  [UNI_TABLE_FLEX_MIN_ATTR]:
                    parseUniTableColumnWidthValue(col.minWidth) ?? 200,
                  ...resizeProps,
                }
              : resizeProps,
          )(data),
      }
    })
  }, [enabled, sourceColumns, onResizeEndCommit]) as T[]

  return {
    columns,
    components: enabled ? components : undefined,
    resetColumns: () => {},
  }
}

function wrapHeaderCellProps(
  base: unknown,
  extra: Record<string, unknown>,
): (data?: Record<string, unknown>) => Record<string, unknown> {
  return (data?: Record<string, unknown>) => ({
    ...(typeof base === 'function' ? (base as (d?: Record<string, unknown>) => Record<string, unknown>)(data) : {}),
    ...extra,
  })
}
