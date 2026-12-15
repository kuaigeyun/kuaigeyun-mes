/**
 * 按当前可见表头与表身的单行完整内容测量可拖列宽，再加 4px，上限 480px。
 * 只测量 isUniTableUserResizableColumn 的列；勾选、状态、进度、操作列不写入。
 * 表头 data-uni-col-key 与表身单元格按同一视觉顺序对齐，列被用户调序后仍对得上。
 */

import {
  clampUniTableUserColumnWidthPx,
  getProColumnStateKey,
  isUniTableUserResizableColumn,
} from './uniTableLayoutEngine'

function visibleProTable(root: HTMLElement): HTMLElement | null {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('.uni-table-pro-table'))
  const shown = nodes.find((node) => node.getClientRects().length > 0)
  return shown ?? nodes[0] ?? null
}

function dataCells(row: HTMLTableRowElement): HTMLElement[] {
  const cells: HTMLElement[] = []
  let seenData = false
  for (const child of Array.from(row.children)) {
    if (!(child instanceof HTMLElement)) continue
    if (child.classList.contains('ant-table-cell-scrollbar')) continue
    const chrome =
      child.classList.contains('ant-table-selection-column') ||
      child.classList.contains('ant-table-row-expand-icon-cell')
    if (!seenData && chrome) continue
    seenData = true
    cells.push(child)
  }
  return cells
}

function findHeaderRow(host: HTMLElement): HTMLTableRowElement | null {
  return (
    host.querySelector<HTMLTableRowElement>('.ant-table-header thead tr:last-child') ??
    host.querySelector<HTMLTableRowElement>('.ant-table-content thead tr:last-child')
  )
}

function findBodyRows(host: HTMLElement): HTMLTableRowElement[] {
  const body =
    host.querySelector('.ant-table-body tbody') ?? host.querySelector('.ant-table-content tbody')
  if (!body) return []
  return Array.from(body.querySelectorAll<HTMLTableRowElement>(':scope > tr')).filter(
    (row) =>
      !row.classList.contains('ant-table-measure-row') &&
      !row.classList.contains('ant-table-expanded-row') &&
      !row.classList.contains('ant-table-placeholder'),
  )
}

/** 单行完整内容之外再留的空隙，避免差 1px 就被省略号裁掉。 */
const MEASURE_COLUMN_WIDTH_SLACK_PX = 4
/**
 * 自动测量上限。再长的单行仍省略。
 * 手拖列宽上限仍是 UNI_TABLE_USER_COLUMN_WIDTH_MAX，不受这里约束。
 */
const MEASURE_COLUMN_WIDTH_MAX_PX = 480

function unlockClipping(node: HTMLElement): void {
  node.style.setProperty('max-width', 'none', 'important')
  node.style.setProperty('white-space', 'nowrap', 'important')
  node.style.setProperty('word-break', 'keep-all', 'important')
  node.style.setProperty('overflow-wrap', 'normal', 'important')
  node.style.setProperty('text-overflow', 'clip', 'important')
  node.style.setProperty('overflow', 'visible', 'important')
}

/**
 * 只量内容本身，含行内徽章的固定宽度。
 * 不改子元素的 width / flex：徽章是定宽盒子，改成 max-content 会从测量结果里消失。
 * 不能读单元格 scrollWidth：左固定列的 scrollWidth 是当前列宽，再加 4px 会一次比一次宽。
 */
function measureElementContentWidth(source: HTMLElement): number {
  const clone = source.cloneNode(true) as HTMLElement
  clone.style.setProperty('display', 'inline-block', 'important')
  clone.style.setProperty('position', 'absolute', 'important')
  clone.style.setProperty('left', '0', 'important')
  clone.style.setProperty('top', '0', 'important')
  clone.style.setProperty('visibility', 'hidden', 'important')
  clone.style.setProperty('height', 'auto', 'important')
  clone.style.setProperty('width', 'max-content', 'important')
  unlockClipping(clone)
  clone.querySelectorAll<HTMLElement>('*').forEach(unlockClipping)
  clone.querySelectorAll<HTMLElement>('.ant-table-cell-content').forEach((node) => {
    node.style.setProperty('display', 'inline-block', 'important')
    node.style.setProperty('width', 'max-content', 'important')
  })
  document.body.appendChild(clone)
  const width = Math.ceil(clone.getBoundingClientRect().width)
  clone.remove()
  return width
}

export function measureUniTableContentColumnWidths(
  root: HTMLElement,
  columns: Record<string, unknown>[],
): Record<string, number> {
  const resizable = new Set<string>()
  columns.forEach((col, index) => {
    if (!isUniTableUserResizableColumn(col)) return
    resizable.add(getProColumnStateKey(col, index))
  })
  if (resizable.size === 0) return {}

  const host = visibleProTable(root)
  if (!host) return {}
  const headerRow = findHeaderRow(host)
  if (!headerRow) return {}

  const headerCells = dataCells(headerRow)
  const bodyRows = findBodyRows(host)
  const widths: Record<string, number> = {}

  headerCells.forEach((headerCell, index) => {
    const key = headerCell.getAttribute('data-uni-col-key')
    if (!key || !resizable.has(key)) return
    let max = measureElementContentWidth(headerCell)
    for (const row of bodyRows) {
      const cell = dataCells(row)[index]
      if (!cell) continue
      max = Math.max(max, measureElementContentWidth(cell))
    }
    if (max > 0) {
      widths[key] = clampUniTableUserColumnWidthPx(
        Math.min(max + MEASURE_COLUMN_WIDTH_SLACK_PX, MEASURE_COLUMN_WIDTH_MAX_PX),
      )
    }
  })

  return widths
}
