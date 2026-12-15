/**
 * UniTable：统一 ProTable 封装（列表页表格区）
 *
 * 分层约定（与 uni-* 抽象对齐，便于页面与文档一致描述）：
 *
 * 1. **uni-staticcard（若有）**：统计/指标卡片不在本组件内；由 `ListPageTemplate.statCards` 或页面放在表格上方。
 * 2. **第一行工具区**（搜索行，`ProCard` 内 flex）：
 *    - **2.1 左侧**：**uni-search** — `UniSearch`（模糊/高级搜索、重置等）。
 *    - **2.2 右侧**：**uni-view** — `UniView`（表格/明细/卡片/看板/… 及 `customViews`）。
 * 3. **第二行工具区**（`ProTable` 的标题行 + 工具栏）：
 *    - **3.1 左侧功能按钮区** — `headerTitle` ← `buildLeftActions()`：新建 / 下推 / 批量 / 编辑 / 详情等；**开关类列表偏好**（高亮逾期、显示金额）须用 **`options.setting.extra` + `UniTableColumnSettingSwitch`**，与斑马纹同面板，禁止 `toolBarActionsEnd`。
 *    - **3.2 右侧** — 组件内 `buildRightActions()` + `toolbar.actions`：**打印**、**uni-import**、**uni-export**、**uni-sync**、**指标卡**（有 ListPageTemplate.statCards 时）、**数据集**（可选）；**表格设定**为 ProTable 原生 **`options`**。宽度够时显示文案，不足时仅图标（`.uni-table-data-actions`）。
 *
 * **重要**：传入的 **`toolBarRender` 会被剥离后只在左侧复用**：其返回值并入 `headerTitle`，**不会**出现在 ProTable 默认右侧工具栏；传给 `ProTable` 的 `toolBarRender` 由本组件重写，仅负责同步选中行并渲染 **3.2** 内建按钮。
 *
 * 4. **表格**：固定列由布局引擎契约（`normalizeFixedColumnOrder` + 数值 `scroll.x` + 显式 width）对齐 antd 原生 sticky 列；右固定组内 **uni-lifecycle** → **uni-action**。
 *    **主从堆叠列**（减横滚）：见 `stackedPrimaryColumn.tsx` — `UniTableStackedPrimaryCell` + `uniTablePrimaryFlex` + `UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS`。
 *    **行点击选中**（唯一控制源）：只要启用行选择（`enableRowSelection` 或 `rowSelection`），默认点击表身切换勾选；用 `disableRowClickSelection` 关闭。
 * 5. **详情 uni-detail**：列表侧由 `onDetail`、行内操作列等与页面级 **uni-detail**（如 `DetailDrawerTemplate`）配合；本文件不渲染详情壳。
 *
 * **组装清单（子模块）**：`UniSearch`、`UniView`、`UniPushToolbarButton`、`UniBatchDeleteButton`（及通用 `UniBatchButton`）、`UniImportToolbarButton` + `UniImport`、`UniExportMenuButton`、`UniSyncButton`；列侧 `uni-action` / `uni-lifecycle` 在列定义中接入。
 */

import React, {
  useRef,
  ReactNode,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  Suspense,
  lazy,
} from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { translatePathTitle } from '../../utils/menuTranslation'
import type { ImportColumnDropdownSpec } from '../../utils/spreadsheetImportTemplate'
import { isRequestCancellation, swallowRequestCancellation } from '../../utils/requestCancellation'
import { useRouteSoftRefresh } from '../../hooks/useRouteSoftRefresh'
import {
  listSearchSnapshotStillCurrent,
  readUniTableListView,
  uniTableListViewEnabled,
  uniTableListViewKey,
  writeUniTableListView,
} from './listViewMemory'
import {
  ProTable,
  ProCard,
  ActionType,
  ProColumns,
  ProFormInstance,
  ProTableProps,
} from '@ant-design/pro-components'
import type { ColumnsState } from '@ant-design/pro-table'
import { Button, Space, theme, Empty, ConfigProvider, Grid, Descriptions, Card, Tag, Tooltip, Checkbox, Typography } from 'antd'
import { notifyDataRefreshed } from '../../utils/notifyDataRefreshed'
import {
  PlusOutlined,
  EditOutlined,
  EyeOutlined,
  PrinterOutlined,
  TableOutlined,
  AppstoreOutlined,
  BarsOutlined,
  BarChartOutlined,
  PieChartOutlined,
  TabletOutlined,
  QuestionCircleOutlined,
  ProjectOutlined,
} from '@ant-design/icons'
import { Maximize2, Minimize2, RefreshCw, Settings, type LucideIcon } from 'lucide-react'
import { isPinyinKeyword, matchPinyinInitialsAsync } from '../../utils/pinyin'
import {
  isListDocumentNumberField,
  resolveLinkedDocumentColumn,
  shouldInjectLinkedDocumentRender,
} from '../../apps/kuaizhizao/utils/linkedDocumentAutoLink'
import { LinkedDocumentAutoCell } from '../linked-document-code/LinkedDocumentAutoCell'
import { FlatLinkedCode } from './flatListCell'
import { UniTableCellFieldContext } from './uniTableCellFieldContext'
import { INLINE_MARKER_TAG_GROUP_CLASS } from '../inline-marker-tag-preview'
import UniSearch from '../uni-search'
import UniView from '../uni-view'
import { UniBatchDeleteButton } from '../uni-batch'
import {
  hasPermittedDocAuditAction,
  UniDocAuditMenuButton,
  UniDocAuditSubmitButton,
  type UniTableDocAuditConfig,
} from '../uni-batch/docAuditToolbar'
import { UniSyncButton } from '../uni-sync'
// 深路径导入工具栏按钮，避免经 uni-import/uni-export barrel 静态拉起 Univer
import { UniImportToolbarButton } from '../uni-import/UniImportToolbarButton'
import { UniExportMenuButton } from '../uni-export/UniExportMenuButton'
import {
  flattenToolbarActionItems,
  UniTableListToolbarLeftActions,
  UniTableListToolbarRightActions,
} from './toolbarOverflow'
// 懒加载：UniImport 内含 UniverJS（约 2MB+），仅在用户点击导入时加载
const LazyUniImport = lazy(() => import('../uni-import'))

/** 行选中 key 按内容比较（避免 `[]` 新引用误触发受控同步） */
function areRowKeysEqual(a: React.Key[], b: React.Key[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index])
}

/** 功能区审核按钮未勾选任何行时的共用空数组（保持引用稳定，避免工具栏每帧重算） */
const NO_DOC_AUDIT_ROWS: never[] = []

/** 行点击切换勾选：命中可操作子元素时不切换，避免误选（成本仅一次 DOM closest） */
function shouldIgnoreRowClickForSelection(target: Element): boolean {
  return !!target.closest(
    [
      'a',
      'button',
      'input',
      'textarea',
      'select',
      'label',
      '[contenteditable="true"]',
      '[role="button"]',
      '[role="menuitemcheckbox"]',
      '[role="switch"]',
      '.ant-checkbox',
      '.ant-radio',
      '.ant-select',
      '.ant-picker',
      '.ant-btn',
      '.ant-switch',
      '.ant-table-selection-column',
      '.ant-table-row-expand-icon',
      '.ant-slider',
      '.ant-rate',
      '.ant-typography-copy',
    ].join(','),
  )
}
// 内联的 useProTableSearch hook（简化实现）
const useProTableSearch = () => {
  const searchParamsRef = useRef<Record<string, any> | undefined>(undefined)
  const formRef = useRef<ProFormInstance>()
  const actionRef = useRef<ActionType>()

  return {
    searchParamsRef,
    formRef,
    actionRef,
  }
}
import { useConfigStore } from '../../stores/configStore'
import { useListPageStatCardsContext } from '../layout-templates/listPageStatCardsContext'
import { readUiTablePreferenceEntry, useUserPreferenceStore } from '../../stores/userPreferenceStore'
import { readExplicitPreferenceTablePageSize, readPositiveTablePageSize } from '../../utils/resolveDefaultTablePageSize'
import { TableContext } from '@ant-design/pro-table/es/Store/Provide'
/* 布局 CSS 唯一入口：global.less @import uni-table.less（禁止本文件再引一份） */
import { formatDateBySiteSetting, formatDateTimeBySiteSetting } from '../../utils/format'
import { useNewShortcut } from '../../hooks/useNewShortcut'
import { usePagePermissionResource } from '../../hooks/usePagePermissionResource'
import { useResourcePermissions } from '../../hooks/useResourcePermissions'
import { withSingleNewShortcutHint } from '../../utils/globalNewShortcut'
import { MaterialUnitLabel } from '../material-unit-label'
import { DictionaryLabel } from '../dictionary-label'
import { resolveSystemDictionaryFieldCode } from '../../utils/systemDictionaryFields'
import { pickListSearchKeyword, stableJsonForQueryKey } from '../../utils/tableQueryKey'
import { runWhenIdle } from '../../utils/runWhenIdle'
import {
  applySystemListColumnSorters,
  isSystemListSortTable,
  readActiveProTableSort,
  rowsAreTree,
  sortUniTableRows,
  SYSTEM_LIST_FULL_SORT_MAX,
} from './uniTableListSort'
import {
  isUniTableOperationColumn,
  renderUniTableOperationCell,
  ROW_ACTIONS_STRIP_CLASS,
} from '../uni-action'
import { UNI_TABLE_STACKED_IDENTITY_CLASS } from './stackedPrimaryColumn'
import { LIST_PAGE_TABLE_SCROLL, getViewportHeightExpr } from '../layout-templates/constants'
import { shouldEnableUniTableBodyScrollY } from './uniTableScrollPolicy'
import {
  buildCardViewGridStyle,
  clampCardViewColumnCountToHost,
  resolveCardViewColumnCount,
  resolveCardViewColumnCountFromScreens,
  resolveCardViewGridHostWidth,
} from './cardViewGrid'
import { useUniTableLayoutEffects } from './useUniTableLayoutEffects'
import { resolveUniTableLayoutBudgetWidth, syncFixedColumnStickyOffsets } from './uniTableDomMeasure'
import {
  buildUniTableFillerColumn,
  getUniTableAuditPhaseCellClassName,
  getUniTableLifecycleCellClassName,
  getUniTablePaymentSettlementCellClassName,
  isUniTableAuditPhaseColumn,
  isUniTableAuditStackedColumn,
  isUniTableFlatAuditTimeColumn,
  isUniTableDetailProgressColumn,
  isUniTableFillerColumn,
  isUniTableLifecycleColumn,
  isUniTableMarkerBadgeColumn,
  isUniTablePaymentSettlementColumn,
  isUniTableProgressColumn,
  isUniTableStatusBadgeColumn,
  resolveUniTableAuditStackedColumnWidth,
  resolveUniTableDetailProgressColumnWidth,
  resolveUniTableAuditPhaseColumnWidth,
  resolveUniTableLifecycleColumnWidth,
  resolveUniTablePaymentSettlementColumnWidth,
  resolveUniTableMarkerBadgeColumnWidth,
  resolveUniTableProgressColumnWidth,
  resolveUniTableOperationColumnWidth,
  resolveUniTableEmptyOperationColumnWidth,
  resolveUniTableOperationWidthFromContent,
  resolveUniTablePrimaryFlexWidthFromContent,
  UNI_TABLE_OPERATION_MIN_WIDTH,
  UNI_TABLE_SELECTION_COL_WIDTH,
  UNI_TABLE_EXPAND_COL_WIDTH,
  UNI_TABLE_SITE_DATETIME_COLUMN_WIDTH,
} from '../../utils/uniTableLayoutColumns'
import {
  resolveLayoutPlan,
  hasUniTableFixedColumns,
  hasUniTableFixedLeftColumns,
  normalizeFixedColumnOrder,
  ensureDetailProgressImmediatelyBeforeLifecycle,
  buildDefaultColumnsStateMap,
  mergeColumnsStateWithCodeContract,
  mergeColumnsStatePreservingHidden,
  lockCodeOwnedFixedInColumnsState,
  stripColumnsStateForPersistence,
  writePersistedColumnsState,
  clearPersistedColumnsState,
  getProColumnStateKey,
  applyUserColumnWidthOverrides,
} from './uniTableLayoutEngine'
import {
  readPersistedUniTableViewType,
  writePersistedUniTableViewType,
  uniTableViewTypePreferencePath,
  UNI_TABLE_VIEW_TYPE_HELP,
} from './uniTableViewPreference'
import {
  columnsStatePreferenceSignature,
  readAccountColumnsState,
  uniTableColumnsPreferenceField,
} from './uniTableColumnPreference'
import {
  isColumnWidthPreferenceEmpty,
  normalizeColumnWidthMap,
  readAccountColumnWidths,
  uniTableColumnWidthPreferenceField,
} from './uniTableColumnWidthPreference'
import { useUniTableAntdResizableHeader } from './useUniTableAntdResizableHeader'
import { measureUniTableContentColumnWidths } from './measureUniTableContentColumnWidths'
import { getAntdMessage } from '../../utils/antdAppApis'
import {
  ensureUniTablePreferenceMigrated,
  readAccountViewTypeWithMigration,
} from './uniTablePreferenceMigration'
import {
  TABLE_ZEBRA_STRIPE_PREFERENCE_PATH,
  readPersistedTableZebraStripe,
  writePersistedTableZebraStripe,
} from './uniTableZebraPreference'

export { readPersistedUniTableViewType, uniTableViewTypePreferencePath } from './uniTableViewPreference'

function isStatusFieldNoSortColumn(col: unknown): boolean {
  if (!col || typeof col !== 'object') return false
  const c = col as { key?: unknown; dataIndex?: unknown }
  const key = String(c.key ?? '')
  const dataIndex = Array.isArray(c.dataIndex)
    ? c.dataIndex.join('.')
    : String(c.dataIndex ?? '')
  return key === 'status' || dataIndex === 'status' || dataIndex === 'approval_status'
}

/**
 * 列表列默认 ellipsis：table-layout:fixed + 全局 nowrap 时，未裁剪的单元格会把内容画进邻列。
 * 显式 `ellipsis: false` 保留（叠列 / 关联单号完整展示等）；操作列、余量列、堆叠主列不参与。
 *
 * 统一接管为 `{ showTitle: false }`（纯 CSS 裁剪省略），禁止 ProTable genCopyable 产出
 * 带 tooltip 的 Typography.Text：该形态会在挂载阶段对每个单元格执行 isEleEllipsis JS
 * 测量（appendChild + 双 getBoundingClientRect 强制整页重排），N 行 × M 列 × 多轮测量
 * 在打开页面时形成秒级主线程冻结（生产环境采购明细发票实测 ~7s、应付账款 ~4.5s，
 * 全部 UniTable 取值列页面随数据量线性放大）。
 * 悬停提示改走原生 title：onCell 注入 dataIndex 原值（valueEnum 映射其 text），
 * 表头截断提示由 rc-table 对 header 行自动补 title。
 */
function readUniTableRecordValue(record: any, dataIndex: unknown): unknown {
  if (record == null || typeof record !== 'object') return undefined
  if (Array.isArray(dataIndex)) {
    let cur: any = record
    for (const key of dataIndex) {
      if (cur == null || typeof cur !== 'object') return undefined
      cur = cur[key]
    }
    return cur
  }
  if (typeof dataIndex !== 'string' || !dataIndex) return undefined
  const direct = record[dataIndex]
  if (direct != null) return direct
  if (!dataIndex.includes('.')) return undefined
  let cur: any = record
  for (const key of dataIndex.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = cur[key]
  }
  return cur
}

/** onCell 注入原生 title（页面已有 onCell.title 时完全让位） */
function mergeUniTableColumnTitleOnCell(col: Record<string, any>) {
  const baseOnCell = typeof col.onCell === 'function' ? col.onCell : undefined
  return (data: any, index?: number) => {
    const base = baseOnCell ? baseOnCell(data, index) || {} : {}
    if (base && base.title != null) return base
    const raw = readUniTableRecordValue(data, col?.dataIndex)
    if (raw == null || raw === '') return base
    let text: unknown = raw
    const valueEnum = col?.valueEnum
    const enumMap = typeof valueEnum === 'function' ? valueEnum() : valueEnum
    if (enumMap && typeof enumMap === 'object') {
      const entry = (enumMap as Record<string, any>)[String(raw)]
      const mapped = entry && typeof entry === 'object' ? entry.text : entry
      if (typeof mapped === 'string' || typeof mapped === 'number') text = mapped
    }
    if (typeof text !== 'string' && typeof text !== 'number') return base
    return { ...base, title: String(text) }
  }
}

function resolveUniTableCopyText(copyable: unknown, record: any, dataIndex: unknown): string {
  const raw = readUniTableRecordValue(record, dataIndex)
  const rawText = raw == null ? '' : String(raw)
  if (typeof copyable === 'function') {
    const result = (copyable as (value: unknown, row: any) => unknown)(raw, record)
    if (!result) return ''
    if (result === true) return rawText
    if (typeof result === 'object' && result && 'text' in result && (result as { text?: unknown }).text != null) {
      return String((result as { text: unknown }).text)
    }
    return rawText
  }
  if (copyable && typeof copyable === 'object' && 'text' in copyable && (copyable as { text?: unknown }).text != null) {
    return String((copyable as { text: unknown }).text)
  }
  return copyable ? rawText : ''
}

/** 快捷复制：文字与按钮同一行。省略只发生在文字上，按钮不换行、不被裁掉。 */
function standardizeDocumentNumberColumn(col: any) {
  if (
    !col
    || col.hideInTable
    || col.skipLinkedDocumentLink
    || col.uniTableKeepDocumentCodeRender
    || typeof col.dataIndex !== 'string'
    || !isListDocumentNumberField(col.dataIndex)
  ) {
    return wrapUniTableCellField(col)
  }
  const field = col.dataIndex as string
  return {
    ...col,
    render: (_: unknown, record: any) => (
      <UniTableCellFieldContext.Provider value={{ field, link: true }}>
        <FlatLinkedCode
          record={record}
          code={readUniTableRecordValue(record, field)}
          secondaryKeys={[field]}
        />
      </UniTableCellFieldContext.Provider>
    ),
  }
}

function wrapUniTableCellField(col: any) {
  if (!col || col.hideInTable || typeof col.dataIndex !== 'string' || typeof col.render !== 'function') {
    return col
  }
  const field = col.dataIndex as string
  const prev = col.render as (...args: unknown[]) => React.ReactNode
  const value = { field, link: col.skipLinkedDocumentLink !== true }
  return {
    ...col,
    render: (...args: unknown[]) => (
      <UniTableCellFieldContext.Provider value={value}>
        {prev(...args)}
      </UniTableCellFieldContext.Provider>
    ),
  }
}

function applyUniTableCopyableCell(col: any) {
  if (!col || col.hideInTable || !col.copyable || typeof col.render === 'function') return col
  const copyable = col.copyable
  const dataIndex = col.dataIndex
  return {
    ...col,
    copyable: false,
    render: (dom: React.ReactNode, record: any) => {
      const text = resolveUniTableCopyText(copyable, record, dataIndex).trim()
      if (!text || text === '-') return dom
      return (
        <span className="uni-table-copyable">
          <span className="uni-table-copyable-text" title={text}>
            {dom}
          </span>
          <Typography.Text
            className="uni-table-copyable-icon"
            copyable={{ text, tooltips: ['', ''] }}
            style={{ flex: 'none', margin: 0, width: 'auto', padding: 0 }}
          />
        </span>
      )
    },
  }
}

function applyUniTableEllipsisPolicy(columns: any[]): any[] {
  if (!columns?.length) return columns
  return columns.map((col) => {
    if (col.hideInTable) return col
    if (isUniTableOperationColumn(col)) return col
    if (isUniTableFillerColumn(col)) return col
    if (col.uniTablePrimaryFlex === true) return col
    if (isUniTableAuditStackedColumn(col)) return col
    // 页面显式关掉：完整展示（叠列 / 关联单号等）
    if (col.ellipsis === false) return col
    const wantsEllipsis = col.ellipsis != null ? Boolean(col.ellipsis) : true
    if (!wantsEllipsis) return col
    return {
      ...col,
      ellipsis: { showTitle: false },
      onCell: mergeUniTableColumnTitleOnCell(col),
    }
  })
}

/** 审核 / 生命周期 / status 状态列：徽章列居中。未声明 sorter 时不排序；页面显式 sorter 保留。 */
function applyStatusBadgeColumnPolicy<T extends Record<string, any>>(columns: T[]): T[] {
  if (!columns?.length) return columns
  return columns.map((col: any) => {
    const isBadge = isUniTableStatusBadgeColumn(col)
    const isStatusField = isStatusFieldNoSortColumn(col)
    if (!isBadge && !isStatusField) return col
    const declaredSorter = col.sorter === true || typeof col.sorter === 'function'
    const { sorter, defaultSortOrder, ...rest } = col
    return {
      ...rest,
      ...(isBadge ? { align: 'center' as const } : {}),
      ...(declaredSorter
        ? {
            sorter,
            ...(defaultSortOrder != null ? { defaultSortOrder } : {}),
          }
        : { sorter: false }),
    }
  })
}

/** 表头语义 class（nowrap 由 uni-table.less 唯一控制，禁止再注 inline style）。 */
function mergeUniTableHeaderCell(col: any, cellClassName?: string, columnStateKey?: string): any {
  const userOnHeaderCell = col.onHeaderCell
  return {
    ...col,
    onHeaderCell: (...args: any[]) => {
      const base =
        typeof userOnHeaderCell === 'function'
          ? userOnHeaderCell(...args) || {}
          : userOnHeaderCell || {}
      const mergedClass = [cellClassName, base.className].filter(Boolean).join(' ').trim()
      return {
        ...base,
        ...(mergedClass ? { className: mergedClass } : {}),
        ...(columnStateKey ? { 'data-uni-col-key': columnStateKey } : {}),
      }
    },
  }
}

/** 为所有可见表格列注入表头 onHeaderCell，与表身 nowrap / 生命周期 / 操作列 class 一致。 */
function applyUniTableHeaderCellPolicy(columns: any[]): any[] {
  return columns.map((col, index) => {
    if (col.hideInTable) return col
    const stateKey = getProColumnStateKey(col, index)
    if (isUniTableOperationColumn(col)) {
      return mergeUniTableHeaderCell(col, 'uni-table-operation-cell', stateKey)
    }
    if (isUniTableFillerColumn(col)) {
      return mergeUniTableHeaderCell(col, 'uni-table-filler-cell', stateKey)
    }
    if (isUniTableAuditPhaseColumn(col)) {
      return mergeUniTableHeaderCell(col, getUniTableAuditPhaseCellClassName(), stateKey)
    }
    if (isUniTablePaymentSettlementColumn(col)) {
      return mergeUniTableHeaderCell(col, getUniTablePaymentSettlementCellClassName(), stateKey)
    }
    if (isUniTableLifecycleColumn(col)) {
      return mergeUniTableHeaderCell(col, getUniTableLifecycleCellClassName(col), stateKey)
    }
    if (isUniTableMarkerBadgeColumn(col)) {
      return mergeUniTableHeaderCell(col, 'uni-table-marker-badge-cell', stateKey)
    }
    return mergeUniTableHeaderCell(col, undefined, stateKey)
  })
}

/**
 * 余量列被用户拖宽钉住的 key 集合（宽度偏好里存在该列即视为钉住）。
 * 用于 finalize 之后的二次 filler 挂载：effectiveTableColumns 未经宽度覆写、没有
 * uniTableUserWidth 标记，必须显式传入钉住集合才能看到同一契约。
 */
/**
 * 渲染列与布局计划的宽度回填映射键：key ?? dataIndex（数组 join）。
 * 不可用 index 兜底：布局计划经过 normalizeFixedColumnOrder 重排 + 列显隐过滤，
 * 下标在两侧不对齐；此前用 `String(col.key ?? '')` 导致「只有 dataIndex 的列」
 * （如部门管理）拖宽保存成功但刷新后宽度回填落空。
 */
function resolveRenderColumnKey(col: unknown): string {
  if (!col || typeof col !== 'object') return ''
  const c = col as { key?: unknown; dataIndex?: unknown }
  const raw = c.key ?? c.dataIndex
  if (raw == null || raw === '') return ''
  return Array.isArray(raw) ? raw.join('.') : String(raw)
}

function collectPinnedRemainderKeys(
  columns: Record<string, unknown>[],
  widthMap: Record<string, number> | undefined | null,
): Set<string> {
  const keys = new Set<string>()
  if (!widthMap || typeof widthMap !== 'object' || !Object.keys(widthMap).length) return keys
  columns.forEach((col, index) => {
    if (col?.hideInTable || col?.uniTableRemainderFlex !== true) return
    const key = getProColumnStateKey(col, index)
    const w = widthMap[key]
    if (w != null && Number.isFinite(Number(w))) keys.add(key)
  })
  return keys
}

function attachUniTableFillerColumn(columns: any[], pinnedRemainderKeys?: Set<string>): any[] {
  // 余量列不再依赖「存在右固定列」：任何页面 Σ声明列宽 < 容器时都由 filler 吸收剩余，
  // 避免 min-width:100% 把表格拉伸、所有列按比例变形（表头错乱）。
  // 页面列的 fixed 若被历史偏好冲掉，列宽也不会跟着错乱。
  if (columns.some((c) => isUniTableFillerColumn(c))) return columns
  // 三桶契约：RemainderFlex 与 filler 互斥；有余量列时禁止 filler（否则状态/操作间挤出死列）。
  // 例外：余量列被用户拖宽钉住后退出 flex，剩余空间仍由 filler 吸收
  const remainderBlocked = columns.some((c, i) => {
    if (c?.uniTableRemainderFlex !== true || c.hideInTable) return false
    if (pinnedRemainderKeys) return !pinnedRemainderKeys.has(getProColumnStateKey(c, i))
    return c?.uniTableUserWidth !== true
  })
  if (remainderBlocked) return columns
  const opIdx = columns.findIndex((c) => !c.hideInTable && isUniTableOperationColumn(c))
  const insertIdx = opIdx >= 0 ? opIdx : columns.length
  const filler = buildUniTableFillerColumn()
  return [...columns.slice(0, insertIdx), filler, ...columns.slice(insertIdx)]
}

function finalizeUniTableColumns(columns: any[], enableDataColumnSort = false): any[] {
  const prepared = enableDataColumnSort ? applySystemListColumnSorters(columns) : columns
  return applyUniTableHeaderCellPolicy(
    applyStatusBadgeColumnPolicy(
      applyUniTableEllipsisPolicy(
        normalizeFixedColumnOrder(attachUniTableFillerColumn(prepared)),
      ),
    ),
  )
}

/** 工具栏节点并入 Space 前补 key（toolBarRender / toolBarActions* 常返回无 key 的组件） */
function withToolbarItemKeys(nodes: ReactNode[], keyPrefix: string): ReactNode[] {
  return React.Children.toArray(nodes).map((node, index) => {
    if (React.isValidElement(node) && node.key != null) {
      return node
    }
    const key = `${keyPrefix}-${index}`
    if (React.isValidElement(node)) {
      return React.cloneElement(node, { key })
    }
    return <React.Fragment key={key}>{node}</React.Fragment>
  })
}

/** 刷新 / 列设置 / 全屏共用同一套 Lucide 线框，避免三套图标字形不在一条中线上 */
function UniTableToolbarLucideIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon size={16} strokeWidth={2} className="uni-table-toolbar-lucide" aria-hidden />
}

const uniTableReloadIcon = <UniTableToolbarLucideIcon icon={RefreshCw} />
/**
 * 列设置的点击挂在 Tooltip 的子节点上。
 * 工具栏这一格的原生可点区域是 `> span`（铺满整格），不能把点击只留在 16px 的 SVG 上。
 */
const UniTableSettingTrigger = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  function UniTableSettingTrigger(props, ref) {
    const { className, ...rest } = props
    return (
      <span
        ref={ref}
        {...rest}
        className={className ? `uni-table-setting-trigger ${className}` : 'uni-table-setting-trigger'}
      >
        <Settings size={16} strokeWidth={2} className="uni-table-toolbar-lucide" aria-hidden />
      </span>
    )
  },
)
const uniTableSettingIcon = <UniTableSettingTrigger />

function reactComponentName(type: unknown): string {
  if (typeof type === 'function') return type.name
  if (type && typeof type === 'object' && 'type' in type) {
    return reactComponentName((type as { type: unknown }).type)
  }
  return ''
}

function isProTableFullscreenOption(node: React.ReactElement): boolean {
  const child = (node.props as { children?: React.ReactNode }).children
  return React.isValidElement(child) && reactComponentName(child.type) === 'FullScreenIcon'
}

function UniTableFullscreenLucideIcon() {
  const { t } = useTranslation()
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement != null)
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  return (
    <Tooltip title={fullscreen ? t('ui.fullscreen.exit') : t('ui.fullscreen.enter')}>
      <span className="uni-table-toolbar-lucide-hit">
        <UniTableToolbarLucideIcon icon={fullscreen ? Minimize2 : Maximize2} />
      </span>
    </Tooltip>
  )
}

function withLucideFullscreenOption(
  defaultDom: React.ReactNode[],
  pageOptionsRender?: (props: unknown, dom: React.ReactNode[]) => React.ReactNode[],
  toolbarProps?: unknown,
): React.ReactNode[] {
  const next = defaultDom.map((node) => {
    if (React.isValidElement(node) && isProTableFullscreenOption(node)) {
      return React.cloneElement(node, undefined, <UniTableFullscreenLucideIcon />)
    }
    return node
  })
  return pageOptionsRender ? pageOptionsRender(toolbarProps, next) : next
}

function TableZebraStripeSwitch({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <Checkbox
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="uni-table-zebra-stripe-switch"
    >
      {t('components.uniTable.zebraStripe')}
    </Checkbox>
  )
}

/** 列展示重置按钮：同时恢复列显示和列宽到系统默认（需在 ProTable 内部渲染以访问 TableContext） */
function TableColumnResetButton({
  onResetResizable,
}: {
  onResetResizable: () => void
}) {
  const { t } = useTranslation()
  const counter = React.useContext(TableContext)
  const { clearPersistenceStorage, setColumnsMap, defaultColumnKeyMap } = counter || {}
  const handleClick = () => {
    clearPersistenceStorage?.()
    setColumnsMap?.(defaultColumnKeyMap || {})
    onResetResizable()
  }
  return (
    <Button type="link" size="small" className="uni-table-column-setting-reset" onClick={handleClick}>
      {t('common.reset', '重置')}
    </Button>
  )
}

/** 列设置：按当前页内容测量可拖列宽，并写入该用户的列宽偏好 */
function TableColumnMeasureButton({ onMeasure }: { onMeasure: () => void }) {
  const { t } = useTranslation()
  return (
    <Button type="link" size="small" className="uni-table-column-setting-measure" onClick={onMeasure}>
      {t('components.uniTable.measureColumnWidths')}
    </Button>
  )
}

/**
 * 从 columns 自动生成导入配置
 *
 * @param columns - 表格列定义
 * @param options - 配置选项
 * @returns 导入配置（表头、示例数据、字段映射、验证规则）
 */
function generateImportConfigFromColumns<T extends Record<string, any>>(
  columns: ProColumns<T>[],
  options?: {
    excludeFields?: string[]
    includeFields?: string[]
    fieldMap?: Record<string, string>
    fieldRules?: Record<
      string,
      { required?: boolean; validator?: (value: any) => boolean | string }
    >
    t?: (key: string, opts?: { [key: string]: any }) => string
  }
) {
  const {
    excludeFields = ['id', 'created_at', 'updated_at', 'deleted_at'],
    includeFields,
    fieldMap: customFieldMap = {},
    fieldRules: customFieldRules = {},
    t = (k: string, o?: any) => (typeof o?.defaultValue === 'string' ? o.defaultValue : k),
  } = options || {}

  const headers: string[] = []
  const exampleRow: string[] = []
  const fieldMap: Record<string, string> = { ...customFieldMap }
  const fieldRules: Record<
    string,
    { required?: boolean; validator?: (value: any) => boolean | string }
  > = { ...customFieldRules }

  // 过滤可导入的列
  const importableColumns = columns.filter(col => {
    const dataIndex = col.dataIndex
    if (!dataIndex) return false

    const fieldName = Array.isArray(dataIndex) ? dataIndex.join('.') : String(dataIndex)

    // 排除字段
    if (excludeFields.includes(fieldName)) return false

    // 如果指定了包含字段，只包含这些字段
    if (includeFields && !includeFields.includes(fieldName)) return false

    // 排除隐藏的列（hideInTable）
    if (col.hideInTable) return false

    // 排除操作列（通常没有 dataIndex 或 dataIndex 为 'option'）
    if (fieldName === 'option' || fieldName === 'action') return false

    return true
  })

  // 生成表头、示例数据和字段映射
  importableColumns.forEach(col => {
    const dataIndex = col.dataIndex
    const fieldName = Array.isArray(dataIndex) ? dataIndex.join('.') : String(dataIndex)
    const title = (col.title as string) || fieldName

    // 生成表头（支持必填标识）
    // 检查是否必填：通过 required 属性或 fieldProps.required
    const isRequired = (col as any).required === true || (col.fieldProps as any)?.required === true
    const headerTitle = isRequired ? `*${title}` : title
    headers.push(headerTitle)

    // 生成示例数据
    let exampleValue = ''
    if (col.valueType === 'select' || col.valueEnum) {
      // 枚举类型，使用第一个选项
      const valueEnum = col.valueEnum as any
      if (valueEnum && typeof valueEnum === 'object') {
        const firstOption = Object.keys(valueEnum)[0]
        exampleValue = valueEnum[firstOption]?.text || firstOption || ''
      } else {
        exampleValue = t('components.uniTable.exampleValue')
      }
    } else if (col.valueType === 'date' || col.valueType === 'dateTime') {
      exampleValue = '2024-01-01'
    } else if (col.valueType === 'digit') {
      exampleValue = '0'
    } else if (col.valueType === 'switch' || col.valueType === 'checkbox') {
      exampleValue = t('common.yes')
    } else {
      exampleValue = t('components.uniTable.exampleField', { title })
    }
    exampleRow.push(exampleValue)

    // 生成字段映射（支持多种表头名称映射到同一个字段）
    const normalizedTitle = title.trim()
    const normalizedHeaderTitle = headerTitle.trim()

    // 支持多种映射方式
    fieldMap[normalizedTitle] = fieldName
    fieldMap[normalizedHeaderTitle] = fieldName
    fieldMap[fieldName] = fieldName // 直接使用字段名也可以

    // 如果字段名和标题不同，也建立映射
    if (fieldName !== normalizedTitle) {
      fieldMap[fieldName] = fieldName
    }

    // 生成验证规则
    if (!fieldRules[fieldName]) {
      fieldRules[fieldName] = {}
    }

    // 检查是否必填
    if (isRequired || (col as any).required === true) {
      fieldRules[fieldName].required = true
    }

    // 添加类型验证
    if (col.valueType === 'digit') {
      fieldRules[fieldName].validator = (value: any) => {
        if (value && isNaN(Number(value))) {
          return t('components.uniTable.validatorNumber', { title })
        }
        return true
      }
    } else if (col.valueType === 'date' || col.valueType === 'dateTime') {
      fieldRules[fieldName].validator = (value: any) => {
        if (value && isNaN(new Date(value).getTime())) {
          return t('components.uniTable.validatorDate', { title })
        }
        return true
      }
    }
  })

  return {
    headers,
    exampleRow,
    fieldMap,
    fieldRules,
  }
}

/**
 * 统一 ProTable 组件属性
 */
/** 清除 UniTable 列表 TanStack 缓存（与工具栏 refresh 相同语义），便于跨页 mutation 后其它列表立即拉新数据。 */
export function invalidateUniTableListCache(
  queryClient: QueryClient,
  ...columnPersistenceIds: string[]
): void {
  for (const id of columnPersistenceIds) {
    const trimmed = id.trim()
    if (!trimmed) continue
    const queryKey = ['uniTable', trimmed] as const
    void queryClient.cancelQueries({ queryKey, exact: false })
    queryClient.removeQueries({ queryKey, exact: false })
  }
}

/** UniTable request 调用意图：展示页 vs 后台预取下一页 */
export type UniTableRequestMeta = {
  purpose: 'display' | 'prefetch'
}

export interface UniTableProps<T extends Record<string, any> = Record<string, any>>
  extends Omit<ProTableProps<T, any>, 'request'> {
  /**
   * 数据请求函数
   * 已内置排序参数处理，直接使用即可
   *
   * @param params - 分页参数（current, pageSize）
   * @param sort - 排序参数
   * @param filter - 筛选参数
   * @param searchFormValues - 搜索表单值（从 searchParamsRef 或 formRef 获取）
   * @param meta - `purpose=prefetch` 时为下一页预取；禁止在此路径同步「当前页选中行」缓存
   * @returns 数据响应
   *
   * 列表选中行 / 下推 / 批量操作解析记录时，唯一真源是 `onTableDataChange`
   *（仅展示页会触发）。不得在 request 内写 `tableRowsRef`，否则预取会冲掉当前页导致
   * 「所选记录不在当前列表」。
   */
  request: (
    params: any,
    sort: Record<string, 'ascend' | 'descend' | null>,
    filter: Record<string, React.ReactText[] | null>,
    searchFormValues?: Record<string, any>,
    meta?: UniTableRequestMeta,
  ) => Promise<{
    data: T[]
    success: boolean
    total: number
  }>
  /**
   * 表格列定义
   */
  columns: ProColumns<T>[]
  /**
   * 表格标题（已废弃，使用 headerActions 替代）
   * @deprecated 使用 headerActions 替代
   */
  headerTitle?: string
  /**
   * 完全自定义 **3.1 左侧功能按钮区**（若提供则不再走 `buildLeftActions` 默认拼装）。
   * uni-pull / uni-push / uni-batch 等请与此区或 `toolBarActions` / `toolBarRender` 保持一致。
   */
  headerActions?: ReactNode
  /**
   * 行主键字段名（默认：'id'）
   */
  rowKey?: string | ((record: T, index?: number) => string)
  /**
   * 是否显示基础模糊搜索框（默认：true）
   */
  showFuzzySearch?: boolean
  /**
   * 为 true 时关闭本地数据的拼音首字母过滤。
   * 使用 request 的列表始终由请求方负责搜索，保留其返回行和分页总数。
   */
  skipFuzzyPinyinClientFilter?: boolean
  /** 模糊搜索框占位文案（传给 UniSearch） */
  fuzzySearchPlaceholder?: string
  /**
   * 是否显示高级搜索按钮（默认：true）
   */
  showAdvancedSearch?: boolean
  /**
   * uni-search 位置：`searchRow` 为表格上方独立搜索行（默认）；`toolbarLeft` 为表格工具栏左侧；`toolbarRight` 为工具栏右侧（刷新/列设置左侧）
   */
  searchPlacement?: 'searchRow' | 'toolbarLeft' | 'toolbarRight'
  /**
   * 高级搜索按钮前的自定义按钮
   */
  beforeSearchButtons?: ReactNode
  /**
   * 模糊搜索与高级搜索之间的自定义节点（典型：列表快速筛选 Segmented）
   */
  betweenFuzzyAndAdvancedButtons?: ReactNode
  /**
   * 高级搜索按钮后的自定义按钮
   */
  afterSearchButtons?: ReactNode
  /**
   * 重置搜索时保留的默认条件（如报表期间默认本月）
   */
  searchResetSeed?: Record<string, unknown> | (() => Record<string, unknown>)
  /** 搜索重置完成后回调（同步外部期间控件等） */
  onSearchReset?: () => void
  /**
   * 是否启用行选择（默认：false）
   */
  enableRowSelection?: boolean
  /**
   * 行选择变化回调
   */
  onRowSelectionChange?: (selectedRowKeys: React.Key[]) => void
  /**
   * 表格当前展示页数据变更（含 TanStack 缓存命中 / SWR 后台刷新）。
   * 选中行解析、下推、批量操作的行缓存须只在此同步；勿在 request 内写入。
   */
  onTableDataChange?: (data: T[]) => void
  /**
   * 选中的行键数组（用于受控模式，例如在外部清除选中状态）
   */
  selectedRowKeys?: React.Key[]
  /**
   * 行选择 checkbox 的 getCheckboxProps（用于树形表禁止勾选子行等）
   */
  rowSelectionGetCheckboxProps?: (record: T) => { disabled?: boolean }
  /**
   * 关闭「点击表身切换勾选」（默认 false；仅特殊交互表需要显式关闭）
   */
  disableRowClickSelection?: boolean
  /**
   * 是否启用行编辑（默认：false）
   */
  enableRowEdit?: boolean
  /**
   * 行编辑保存回调
   */
  onRowEditSave?: (key: React.Key, row: T) => Promise<void>
  /**
   * 行编辑删除回调
   */
  onRowEditDelete?: (key: React.Key, row: T) => Promise<void>
  /**
   * **3.1 左侧**，在新建按钮之前的节点（典型：从外部单据创建入口）。
   */
  toolBarActionsBeforeCreate?: ReactNode[]
  /**
   * **3.1 左侧**，紧接在新建之后：下推。加载预设不要放这里。
   */
  toolBarActionsAfterCreate?: ReactNode[]
  /**
   * **3.1 左侧**，紧接在删除之后：提交。业务单据再挂按钮。
   */
  toolBarActionsSubmit?: ReactNode[]
  /**
   * **3.1 左侧**，紧接在提交之后：审核。业务单据再挂按钮。
   */
  toolBarActionsAudit?: ReactNode[]
  /**
   * **3.1 左侧**追加的功能节点（与新建、`toolBarRender` 注入、删除、编辑等同一 `Space`）。
   */
  toolBarActions?: ReactNode[]
  /**
   * **3.1 左侧**，紧接在审核之后：批量操作。与新建、下推、删除、提交、审核挨在一起。
   */
  toolBarActionsAfterDelete?: ReactNode[]
  /**
   * **3.1 左侧**，固定按钮组之后：加载预设、一键展开及其他。
   */
  toolBarActionsAfterBatch?: ReactNode[]
  /**
   * **3.1 左侧功能区最后一个插槽**（编辑/详情之后）。如「高亮逾期」开关，勿放 `toolbar.actions`（那是右侧）。
   */
  toolBarActionsEnd?: ReactNode[]
  /**
   * 是否显示导入按钮（默认：true）。
   * 实际渲染还须 onImport + 完整模板（或 autoGenerateImportConfig）+ canImport。
   */
  showImportButton?: boolean
  /**
   * 确认导入回调。接收 sheet-host 同步的字符串矩阵（行0 表头 / 行1 示例 / 行2+ 数据）。
   * 禁止仅用本回调打开第二个导入弹窗。
   */
  /** 返回 false 表示校验/导入未成功，保留导入弹窗 */
  onImport?: (
    data: any[][],
    context?: import('../uni-import/uni-import-duplicate-types').UniImportCommitContext,
  ) => void | boolean | Promise<void | boolean>
  /**
   * 导入重复键策略（编码/单号等）：预检弹窗可选更新、跳过、遇重复失败
   */
  importDuplicateConfig?: import('../uni-import/uni-import-duplicate-types').UniImportDuplicateConfig
  /**
   * 导入入库前预检（UniImport 预览弹窗内调用；返回 errors 时禁止确认入库）
   */
  onImportPrecheck?: (data: any[][]) => Promise<{
    canImport?: boolean
    errors?: string[]
    warnings?: string[]
  } | void>
  /**
   * 导入表头（行 0）。启用导入时须与 importExampleRow、importFieldMap 一并显式提供
   *（推荐 buildFactoryImportTemplate），除非 autoGenerateImportConfig=true。
   * 缺任一则开发态 console.error 且不渲染导入按钮。
   */
  importHeaders?: string[]
  /**
   * 导入示例行（行 1，提交时跳过）
   */
  importExampleRow?: string[]
  /**
   * 与 importHeaders 等长的列下拉选项（传给 UniImport；字典/枚举字段试点）
   */
  importColumnOptions?: Array<ImportColumnDropdownSpec | undefined>
  /**
   * 导入模板文件名中的单据/页面名称（默认：headerTitle 或当前路由菜单标题）
   */
  importTemplateName?: string
  /**
   * 表头文案 → 字段名（与 buildFactoryImportTemplate.importHeaderMap 一致；内部传给 UniImport.importFieldMap）
   */
  importFieldMap?: Record<string, string>
  /** 导入模板修订号（传给 UniImport，模板列变更时 bump） */
  importTemplateRevision?: string
  /**
   * 是否启用自定义导入字段选择
   */
  enableCustomImport?: boolean
  /**
   * 是否启用高级关联导入
   */
  enableRelationImport?: boolean
  /**
   * 高级关联导入配置（必填列见 requiredFieldKeys / entityRequiredFieldKeys）
   */
  relationImportConfig?: {
    entities?: Array<'material' | 'processRoute' | 'operation' | 'performance'>
    defaultWriteStrategy?: 'upsert' | 'create_only' | 'link_only' | 'strict_fail'
    supportedStrategies?: Array<'upsert' | 'create_only' | 'link_only' | 'strict_fail'>
    requiredFieldKeys?: string[]
    entityRequiredFieldKeys?: Partial<
      Record<'material' | 'processRoute' | 'operation' | 'performance', string[]>
    >
  }
  /**
   * 高级关联导入预检
   */
  onRelationImportPrecheck?: (payload: {
    rawRows: string[][]
    entities: Array<'material' | 'processRoute' | 'operation' | 'performance'>
    writeStrategy: 'upsert' | 'create_only' | 'link_only' | 'strict_fail'
  }) => Promise<{
    success?: boolean
    message?: string
    summary?: { created?: number; updated?: number; linked?: number; failed?: number }
    errors?: string[]
    warnings?: string[]
  } | void>
  /**
   * 高级关联导入提交
   */
  onRelationImportSubmit?: (payload: {
    rawRows: string[][]
    entities: Array<'material' | 'processRoute' | 'operation' | 'performance'>
    writeStrategy: 'upsert' | 'create_only' | 'link_only' | 'strict_fail'
  }) => Promise<{
    success?: boolean
    message?: string
    summary?: { created?: number; updated?: number; linked?: number; failed?: number }
    errors?: string[]
    warnings?: string[]
  } | void>
  /**
   * 是否从 columns 自动生成导入模板（默认 false）。
   * 正式列表页应传显式 importHeaders/exampleRow/fieldMap；仅过渡页可开此项。
   */
  autoGenerateImportConfig?: boolean
  /**
   * 是否显示导出按钮（默认：true）
   */
  showExportButton?: boolean
  /**
   * 导出按钮点击回调
   * @param type - 导出类型：'selected' 导出选中、'currentPage' 导出本页、'all' 导出全部
   * @param selectedRowKeys - 选中的行键数组（仅当 type 为 'selected' 时有效）
   * @param currentPageData - 当前页数据（仅当 type 为 'currentPage' 时有效）
   * @param dataset - 导出来源数据集（传了 exportDatasets 时有值，如 list / detail）
   */
  onExport?: (
    type: 'selected' | 'currentPage' | 'all',
    selectedRowKeys?: React.Key[],
    currentPageData?: T[],
    dataset?: string,
  ) => void
  /**
   * 导出数据集（如「导出列表」「导出明细」）。有值时导出菜单为二级。
   */
  exportDatasets?: Array<{ key: string; label: React.ReactNode }>
  /**
   * 导出按钮主文案（默认：i18n 的 components.uniTable.export）
   */
  exportButtonText?: string
  /**
   * 右侧工具栏：插入在「打印」之后、「导入」之前（如单据 UniCapabilityBatchButton 打印）。
   * 右侧顺序：打印（`showPrintButton`）→ **本插槽** → 导入 → 导出 → 同步；勿把打印放左侧 `toolBarActionsAfterBatch`。
   */
  rightToolBarActionsBeforeExport?: ReactNode[]
  /**
   * 是否显示同步按钮（默认：false）
   * 用于从数据集同步数据，仅业务主数据/单据类页面使用
   */
  showSyncButton?: boolean
  /**
   * 同步按钮点击回调
   * 可选择数据集并从其他系统同步数据
   */
  onSync?: () => void
  /**
   * 同步按钮文案（默认：'同步'）
   */
  syncButtonText?: string
  /**
   * 同步按钮旁附加内容：ReactNode 显示在按钮左侧；
   * 或传入 `(syncButton) => node`，把按钮包进 Tooltip（如上次同步时间）。
   */
  syncToolbarExtra?: ReactNode | ((syncButton: React.ReactElement) => React.ReactNode)
  /**
   * 是否显示「数据集」配置入口按钮（默认：false；位于同步按钮之后）
   */
  showDatasetConfigButton?: boolean
  /** 「数据集」配置入口点击回调（如打开绑定数据集弹窗） */
  onDatasetConfig?: () => void
  /** 按钮文案（不传则用 i18n `components.uniTable.datasetConfig`） */
  datasetConfigButtonText?: string
  /**
   * 是否显示打印按钮（默认：false；右侧数据能力簇最前：打印 → 导入 → 导出 → 同步）
   */
  showPrintButton?: boolean
  /**
   * 打印按钮点击回调（默认按选中行触发；未选中或多选时按钮禁用）。
   */
  onPrint?: (selectedRowKeys: React.Key[], currentPageData?: T[]) => void
  /**
   * 打印按钮文案（不传则用 i18n `components.uniTable.print`）
   */
  printButtonText?: string
  /** 额外禁用打印（如选中行不可打印时），与「非单行选中」条件叠加 */
  printButtonDisabled?: boolean
  /**
   * 功能资源前缀（app:module），用于按权限隐藏工具栏/行内按钮。
   * 不传时从当前路由在导航菜单上的 permission_code 自动解析。
   */
  permissionResource?: string
  /**
   * 与 permissionResource 配合：新建按钮接受「来源单据 :complete」或「本页 :create」。
   * 值为来源单据资源前缀（app:module）。
   */
  completeCreateSourceResource?: string
  /**
   * 是否显示新建按钮（默认：false）
   */
  showCreateButton?: boolean
  /**
   * 新建按钮点击回调
   */
  onCreate?: () => void
  /**
   * 新建按钮文案（默认：'新建'，可设为 '新建用户' 等）
   */
  createButtonText?: string
  /**
   * 是否显示修改按钮（默认：false）
   * 需要先选中一行才能点击
   */
  showEditButton?: boolean
  /**
   * 修改按钮点击回调
   * @param selectedRowKeys - 选中的行键数组
   */
  onEdit?: (selectedRowKeys: React.Key[]) => void
  /**
   * 查看详情（需选中一行，行为与「修改」一致）
   */
  onDetail?: (selectedRowKeys: React.Key[]) => void | Promise<void>
  /**
   * 详情按钮文案
   */
  detailButtonText?: string
  /**
   * 是否显示删除按钮（默认：false）
   * 需要先选中一行才能点击
   */
  showDeleteButton?: boolean
  /**
   * 删除按钮点击回调
   * @param selectedRowKeys - 选中的行键数组
   */
  onDelete?: (selectedRowKeys: React.Key[]) => void
  /**
   * 删除按钮文案（默认「删除」；与操作列一致，禁止「批量删除」）
   */
  deleteButtonText?: string
  /**
   * 删除二次确认标题（与仓库管理页 Popconfirm 模式对齐，不传则用 common.confirmBatchDelete）
   */
  deleteConfirmTitle?: string | ((count: number) => string)
  /**
   * 删除二次确认描述（不传则用 common.confirmBatchDeleteContent）
   */
  deleteConfirmDescription?: string | ((count: number) => string)
  /**
   * 删除按钮禁用（如选中行均不可删）；无选中时仍由组件内部 disableWhenEmpty 处理
   */
  deleteButtonDisabled?: boolean
  /**
   * 功能区审核按钮：自有状态机的单据（提交 / 审核 / 驳回 / 反审核打本单据自己的接口）。
   * 传入后功能区在「新建」与「删除」之间出现「提交」「审核」，按勾选行的业务态逐条执行；
   * 操作列不再放这些按钮（统一审核体系的单据仍走 `buildDocumentAuditMenus` + `UniBatchMenuButton`）。
   * 至少一个动作有权限时自动开启行选择。
   */
  docAudit?: UniTableDocAuditConfig<T>
  /**
   * 默认分页大小。不传则走站点「表格默认每页条数」与个人偏好（见 resolveDefaultTablePageSize）。
   * 意图覆盖请用本 prop；勿再写 pagination.defaultPageSize: 20 分叉。
   */
  defaultPageSize?: number
  /**
   * 是否显示快速跳转（默认：true）
   */
  showQuickJumper?: boolean
  /**
   * 视图类型配置
   * 支持：'table' | 'detailTable' | 'help' | 'card' | 'kanban' | 'stats' | 'touch' | 'gantt'
   * 默认：['table', 'help'] - 表格视图 + 帮助视图
   */
  viewTypes?: Array<'table' | 'detailTable' | 'help' | 'card' | 'kanban' | 'stats' | 'touch' | 'gantt' | (string & {})>
  /**
   * 默认视图类型（默认：'table'）
   */
  defaultViewType?: 'table' | 'detailTable' | 'help' | 'card' | 'kanban' | 'stats' | 'touch' | 'gantt' | (string & {})
  /**
   * 是否记住上次业务视图。关闭后每次进入都用 defaultViewType。
   */
  persistViewType?: boolean
  /**
   * 视图切换回调
   */
  onViewTypeChange?: (viewType: string) => void
  /**
   * 使用表格展示的视图类型（除 table/detailTable 外，自定义视图也可复用 ProTable 展示）
   * 例如：['productBom', 'allBom'] 时，成品BOM/全部BOM 切换时仍显示同一表格，仅数据过滤不同
   */
  tableViewTypes?: string[]
  /**
   * 帮助视图配置（仅当 viewTypes 包含 'help' 时生效）
   */
  helpViewConfig?: {
    /** 自定义帮助内容 */
    content?: ReactNode
    /** 帮助标题（默认：使用帮助） */
    title?: string
  }
  /**
   * 明细表格视图列（仅当 viewTypes 包含 'detailTable' 时生效，用于明细平铺表格）
   */
  detailTableColumns?: ProColumns<T>[]
  /**
   * 甘特图视图配置（仅当 viewTypes 包含 'gantt' 时生效）
   */
  ganttViewConfig?: {
    /** 自定义甘特图渲染 */
    renderGantt?: (data: T[]) => ReactNode
  }
  /**
   * 卡片视图配置（仅当 viewTypes 包含 'card' 时生效）
   */
  cardViewConfig?: {
    /**
     * 卡片渲染函数
     * @param item - 数据项
     * @param index - 索引
     */
    renderCard?: (item: T, index: number) => ReactNode
    /**
     * 每行卡片数量（响应式，默认：[2, 3, 4]）
     */
    columns?:
      | number
      | { xs?: number; sm?: number; md?: number; lg?: number; xl?: number; xxl?: number }
    /**
     * 网格卡片最小宽度（px）。默认 300；看板等大图场景可调大（如 520）。
     */
    minCardWidth?: number
    /**
     * 分组字段（如按生命周期分组），分组后每组内使用瀑布流布局
     */
    groupByField?: string
    /**
     * 布局：grid 网格 | waterfall 瀑布流
     */
    layout?: 'grid' | 'waterfall'
    /**
     * 卡片视图无数据时的占位（不传则使用全局默认空状态文案）
     */
    emptyCard?: ReactNode
    /**
     * 叠放组：同一组内卡片合并为一个网格位
     * codes 顺序决定组内展示顺序
     */
    cardStackGroups?: Array<{
      codes: string[]
      renderStack: (
        items: T[],
        renderCard: (item: T, index: number) => ReactNode,
      ) => ReactNode
    }>
  }
  /**
   * 看板视图配置（仅当 viewTypes 包含 'kanban' 时生效）
   */
  kanbanViewConfig?: {
    /**
     * 状态字段名（用于分组，默认：'status'）
     */
    statusField?: string
    /**
     * 状态分组配置
     * @example { 'pending': '待处理', 'processing': '处理中', 'completed': '已完成' }
     */
    statusGroups?: Record<string, { title: string; color?: string }>
    /**
     * 卡片渲染函数
     * @param item - 数据项
     * @param status - 状态值
     */
    renderCard?: (item: T, status: string) => ReactNode
  }
  /**
   * 统计视图配置（仅当 viewTypes 包含 'stats' 时生效）
   */
  statsViewConfig?: {
    /**
     * 统计指标配置
     */
    metrics?: Array<{
      key: string
      label: string
      value: (data: T[]) => number | string
      formatter?: (value: number | string) => string
    }>
    /**
     * 图表配置
     */
    charts?: Array<{
      type: 'bar' | 'line' | 'pie' | 'area'
      title: string
      data: (data: T[]) => any[]
      config?: any
    }>
  }
  /**
   * 自定义视图配置（用于扩展视图类型，如树形表格等）
   * 每个视图需提供 key、label、icon、render 函数
   */
  customViews?: Array<{
    key: string
    label: string
    icon: React.ComponentType<any>
    render: (data: T[]) => React.ReactNode
  }>
  /**
   * 触屏视图配置（仅当 viewTypes 包含 'touch' 时生效）
   */
  touchViewConfig?: {
    /**
     * 卡片渲染函数
     * @param item - 数据项
     * @param index - 索引
     */
    renderCard?: (item: T, index: number) => ReactNode
    /**
     * 每行卡片数量（默认：1，触屏模式通常单列显示）
     */
    columns?: number
  }
  /**
   * 延迟显示 loading 的时间（毫秒）
   * 当请求在 delay 内完成时不显示 loading，避免快速请求时的闪烁
   * 设为 0 时不延迟。仅当 showLoading 为 true 时生效
   */
  loadingDelay?: number
  /**
   * 是否显示加载动画/骨架屏（默认：false，尽量不使用以提升感知性能）
   * 为 false 时表格直接展示数据，无 loading 遮罩
   */
  showLoading?: boolean
  /**
   * 是否启用 antd Table 虚拟滚动（适合单行高大致固定、单页行数较多的列表）
   * 为 true 时若未通过 scroll 传入 y，将使用 virtualTableBodyMaxHeight
   */
  virtualized?: boolean
  /**
   * 与 virtualized 配合：未传入 scroll.y 时的表体纵向滚动高度（px）
   */
  virtualTableBodyMaxHeight?: number
  /**
   * 是否允许页面层自定义 `scroll.y`（默认 false）。
   * 为 false 时，UniTable 会忽略调用方传入的 `scroll.y`，统一使用全局动态限高策略；
   * 仅在极少数白名单页面需要特例时设为 true。
   */
  allowCustomScrollY?: boolean
  /**
   * 表体始终占满视口剩余高度（忽略「当前页未装满」时的 natural-height）。
   * 非报表场景；报表限高只走 `reportLayout` + `uniReportScrollPolicy`。
   */
  fillViewportBody?: boolean
  /**
   * 报表账表：直角表体 + 限高唯一路径 `uniReportScrollPolicy`（有固定合计 / 无合计）。
   */
  reportLayout?: boolean
  /**
   * 是否允许页面层自定义 `scroll.x`（默认 false）。
   * 为 false 时，UniTable 会忽略调用方传入的 `scroll.x`，统一使用内容自适应横向策略。
   */
  allowCustomScrollX?: boolean
  /**
   * 可选：由页面持有，与钉住条件 / 指标卡筛选共用 searchParamsRef（唯一筛选数据源）
   */
  searchParamsRef?: React.MutableRefObject<Record<string, any> | undefined>
  /**
   * 内置钉住 Tab 只从该列 valueEnum 生成（传给 QuerySearchButton；未传则按列打分取最高一列；支持多列）
   */
  pinnedTabsField?: string | string[]
  /**
   * 工具栏按钮尺寸（新建、删除、导入、导出、同步等）
   * middle 为 Ant Design 默认尺寸
   */
  toolBarButtonSize?: 'large' | 'middle' | 'small'
  /**
   * 用 TanStack Query 管理列表请求：相同分页+筛选在并发去重；默认实时拉数（staleTime=0）。
   * 不改变 ProTable 外观，仅替换底层请求去重（与 patch 后 debounceTime=0 配合）。
   *
   * **默认启用**：当传入稳定的 `columnPersistenceId` 时，组件会自动启用：
   * - `queryKeyPrefix = [columnPersistenceId]`
   * - `staleTime = 0`，`gcTime = 300_000`，`staleWhileRevalidate = false`
   *
   * 若需关闭：传 `tanstackQuery={{ enabled: false }}`。如需自定义则传完整对象覆盖。
   */
  tanstackQuery?: {
    /** 显式 false 可关闭自动缓存（默认启用） */
    enabled?: boolean
    queryKeyPrefix?: readonly unknown[]
    staleTime?: number
    gcTime?: number
    /**
     * 当前页数据返回后，在后台预取「下一页」同一筛选/排序条件的数据；
     * 用户翻页时优先命中 TanStack 缓存。启用拼音首字母前端过滤时不预取（避免缓存与展示不一致）。
     * 预取会调用页面 request 且 `meta.purpose='prefetch'`，不会触发 onTableDataChange；
     * 页面不得在 request 内用预取结果覆盖当前页行缓存。
     */
    prefetchNextPage?: boolean
    /**
     * 缓存已存在但已过期时：先同步返回旧数据（即点即显），后台 fetch 完成后 reload 刷新为新数据。
     */
    staleWhileRevalidate?: boolean
  }
  /**
   * 列展示/列宽 localStorage 的稳定 key（默认用 headerTitle，易随文案变化而漂移）。
   *
   * **命名规范**（列表页必须显式传入）：
   * - 取 `src/` 下页面文件相对路径，目录用 `.` 连接；`index.tsx` 省略文件名。
   * - 例：`pages/system/users/list/index.tsx` → `pages.system.users.list`
   * - 例：`apps.kuaizhizao.pages.sales-management.sales-orders`
   * - 同文件多表 / 多 Tab 共用一表时：第二张表用 `:2`，第三张 `:3`（见 settlement、inventory-alert）。
   * - 非 index 页面文件：保留文件名，如 `...reports.BaseReport`、`...ComputationHistoryTab`。
   */
  columnPersistenceId?: string
  /**
   * 嵌入模式（Modal / Drawer / Tab 内）：去掉 ProTable 外层卡片边框，减少嵌套视觉层级。
   */
  embedded?: boolean
  /**
   * @deprecated 历史占位；组件内不使用，仅从 props 剥离以免传入 ProTable。
   */
  searchFormItems?: unknown
}

/** @see 文件顶部 JSDoc 分层（uni-search / uni-view / uni-batch / uni-import 等） */
export function UniTable<T extends Record<string, any> = Record<string, any>>({
  request,
  columns,
  headerTitle,
  headerActions,
  rowKey = 'id',
  showFuzzySearch = true, // 默认显示模糊搜索
  skipFuzzyPinyinClientFilter = false,
  fuzzySearchPlaceholder,
  showAdvancedSearch = true, // 默认显示高级搜索
  searchPlacement = 'searchRow',
  beforeSearchButtons,
  betweenFuzzyAndAdvancedButtons,
  afterSearchButtons,
  searchResetSeed,
  onSearchReset,
  enableRowSelection = false,
  onRowSelectionChange,
  onTableDataChange,
  selectedRowKeys: selectedRowKeysProp,
  rowSelectionGetCheckboxProps,
  disableRowClickSelection = false,
  enableRowEdit = false,
  onRowEditSave,
  onRowEditDelete,
  toolBarActionsBeforeCreate = [],
  toolBarActionsAfterCreate = [],
  toolBarActionsSubmit = [],
  toolBarActionsAudit = [],
  toolBarActions = [],
  toolBarActionsAfterDelete = [],
  toolBarActionsAfterBatch = [],
  toolBarActionsEnd = [],
  showImportButton = true,
  onImport,
  onImportPrecheck,
  importDuplicateConfig,
  importHeaders,
  importExampleRow,
  importColumnOptions,
  importTemplateName,
  importFieldMap,
  importTemplateRevision,
  enableCustomImport = false,
  enableRelationImport = false,
  relationImportConfig,
  onRelationImportPrecheck,
  onRelationImportSubmit,
  autoGenerateImportConfig = false,
  showExportButton = true,
  onExport,
  exportDatasets,
  exportButtonText,
  rightToolBarActionsBeforeExport = [],
  showSyncButton = false,
  onSync,
  syncButtonText,
  syncToolbarExtra,
  showDatasetConfigButton = false,
  onDatasetConfig,
  datasetConfigButtonText,
  showPrintButton = false,
  onPrint,
  printButtonText,
  printButtonDisabled = false,
  permissionResource: permissionResourceProp,
  completeCreateSourceResource,
  showCreateButton = false,
  onCreate,
  createButtonText,
  showEditButton = false,
  onEdit,
  onDetail,
  detailButtonText,
  showDeleteButton = false,
  onDelete,
  deleteButtonText,
  deleteConfirmTitle,
  deleteConfirmDescription,
  deleteButtonDisabled = false,
  docAudit,
  defaultPageSize: defaultPageSizeProp,
  showQuickJumper = true,
  viewTypes = ['table', 'help'],
  defaultViewType = 'table',
  persistViewType = true,
  onViewTypeChange,
  tableViewTypes,
  detailTableColumns,
  ganttViewConfig,
  helpViewConfig,
  cardViewConfig,
  kanbanViewConfig,
  statsViewConfig,
  customViews,
  touchViewConfig,
  toolBarButtonSize,
  loadingDelay: loadingDelayProp,
  showLoading = false,
  virtualized = false,
  virtualTableBodyMaxHeight = 520,
  allowCustomScrollY = false,
  fillViewportBody = false,
  reportLayout = false,
  allowCustomScrollX = false,
  actionRef: externalActionRef,
  formRef: externalFormRef,
  searchParamsRef: externalSearchParamsRef,
  pinnedTabsField,
  tanstackQuery,
  columnPersistenceId,
  embedded = false,
  columnsState: userColumnsState,
  searchFormItems: _unusedSearchFormItems,
  ...restProps
}: UniTableProps<T>) {
  const { t } = useTranslation()
  const location = useLocation()
  const pagePermissionResource = usePagePermissionResource(location.pathname)
  const permissionGates = useResourcePermissions(
    permissionResourceProp ?? pagePermissionResource,
    completeCreateSourceResource
      ? { completeCreateSourceResource }
      : undefined,
  )
  const gatedShowCreateButton = showCreateButton && permissionGates.canCreate
  const gatedShowDeleteButton = showDeleteButton && permissionGates.canDelete
  const gatedShowEditButton = showEditButton && permissionGates.canUpdate
  const gatedShowImportButton = showImportButton && permissionGates.canImport
  const gatedShowExportButton = showExportButton && permissionGates.canExport
  const { token } = theme.useToken()
  const queryClient = useQueryClient()
  const getConfig = useConfigStore((s) => s.getConfig);
  const getPreference = useUserPreferenceStore((s) => s.getPreference);
  const syncTablePreference = useUserPreferenceStore((s) => s.syncTablePreference);
  const updatePreferences = useUserPreferenceStore((s) => s.updatePreferences);
  const statCardsCtx = useListPageStatCardsContext();
  const screens = Grid.useBreakpoint()
  const isMobile = !screens.md && screens.xs // 手机端判定：小于 768px 且有 xs

  // 全局 Alt+N：只要传入 onCreate 即注册（含 showCreateButton=false、自定义工具栏新建）
  useNewShortcut(onCreate);

  // 分页大小：显式 Prop > 本表云端 pageSize > 个人偏好（仅显式设置）> 站点 ui.default_page_size > 20
  // 订阅 store 切片，保证站点设置或云端每页条数到达后已打开列表能跟上
  const tableIdForPageSize =
    typeof columnPersistenceId === 'string' && columnPersistenceId.trim()
      ? columnPersistenceId.trim()
      : typeof headerTitle === 'string' && headerTitle.trim()
        ? headerTitle.trim()
        : undefined
  const tableCloudPageSize = useUserPreferenceStore((s) => {
    if (!tableIdForPageSize) return undefined
    return readPositiveTablePageSize(
      readUiTablePreferenceEntry(s.preferences, tableIdForPageSize)?.pageSize,
    )
  })
  const preferencePageSize = useUserPreferenceStore((s) =>
    readExplicitPreferenceTablePageSize(s.preferences),
  )
  const configPageSize = useConfigStore((s) => {
    const n = Number(s.configs['ui.default_page_size'])
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 20
  })
  const defaultPageSize =
    defaultPageSizeProp != null && Number(defaultPageSizeProp) > 0
      ? Math.floor(Number(defaultPageSizeProp))
      : (tableCloudPageSize ?? preferencePageSize ?? configPageSize)

  const serverZebraStripe = useUserPreferenceStore((s) => {
    const ui = s.preferences?.ui as Record<string, unknown> | undefined
    const value = ui?.table_zebra_stripe
    return typeof value === 'boolean' ? value : undefined
  })

  const [zebraStripeEnabled, setZebraStripeEnabled] = useState(() =>
    readPersistedTableZebraStripe(false),
  )

  useEffect(() => {
    if (serverZebraStripe === undefined) return
    setZebraStripeEnabled(serverZebraStripe)
    writePersistedTableZebraStripe(serverZebraStripe)
  }, [serverZebraStripe])

  const handleZebraStripeChange = useCallback(
    (enabled: boolean) => {
      setZebraStripeEnabled(enabled)
      writePersistedTableZebraStripe(enabled)
      updatePreferences({ [TABLE_ZEBRA_STRIPE_PREFERENCE_PATH]: enabled }).catch((err) => {
        console.error('[UniTable] sync zebra stripe preference failed', err)
      })
    },
    [updatePreferences],
  )

  const loadingDelay = loadingDelayProp ?? getConfig('ui.table_loading_delay', 0)

  /** 已 patch @ant-design/pro-table：`debounceTime != null ? debounceTime : 30`，0 为同步触发 */
  const tableRequestDebounce = restProps.debounceTime ?? 0

  const viewTypePersistenceId = columnPersistenceId || undefined

  const isAllowedPersistedViewType = useCallback(
    (viewType: string, allowed?: readonly string[]) => {
      if (!viewType || viewType === UNI_TABLE_VIEW_TYPE_HELP) return false
      if (allowed && allowed.length > 0 && !allowed.includes(viewType)) return false
      return true
    },
    [],
  )

  // 视图类型状态（支持内置类型及 customViews 的 key）；恢复用户上次非 help 视图
  const [currentViewType, setCurrentViewType] = useState<string>(() => {
    if (!viewTypePersistenceId || !persistViewType) return defaultViewType
    return readAccountViewTypeWithMigration(
      viewTypePersistenceId,
      defaultViewType,
      viewTypes,
      useUserPreferenceStore.getState().getPreference,
      isAllowedPersistedViewType,
    )
  })
  const viewTypeSyncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 表格数据状态（用于其他视图）
  const [tableData, setTableData] = useState<T[]>([])
  const [requestInFlight, setRequestInFlight] = useState(true)
  /** ProTable 当前 tbody 实测数据行数；加载中表体已空但 tableData 未提交时用于 scroll 策略 */
  const [displayedBodyRowCount, setDisplayedBodyRowCount] = useState(0)
  const [containerLayoutWidth, setContainerLayoutWidth] = useState(0)
  const [fillViewportMeasuredScrollY, setFillViewportMeasuredScrollY] = useState<number | undefined>()
  /** 表格浏览器全屏时的表体限高；非全屏为 undefined，沿用页面视口公式 */
  const [fullscreenMeasuredScrollY, setFullscreenMeasuredScrollY] = useState<number | undefined>()
  const [listFixedSummaryChromePx, setListFixedSummaryChromePx] = useState(0)
  const [reportMeasuredScrollY, setReportMeasuredScrollY] = useState<number | undefined>()
  const reportMeasuredScrollYRef = React.useRef<number | undefined>(undefined)
  const tableSummaryProp = (restProps as { summary?: unknown }).summary
  const reportHasFixedSummary = reportLayout && tableSummaryProp != null
  /** 当前分页大小：受控；用于 request / scroll.y；站点配置变更时同步（用户手动改过后不再覆盖） */
  const [currentPageSize, setCurrentPageSize] = useState<number>(defaultPageSize)
  const userChangedPageSizeRef = useRef(false)
  const prevResolvedPageSizeRef = useRef(defaultPageSize)
  const pageSizeSyncRef = useRef<number | undefined>(undefined)

  // ⭐ 关键：使用 useProTableSearch Hook 管理搜索参数
  const { searchParamsRef: hookSearchParamsRef, formRef: hookFormRef, actionRef: hookActionRef } =
    useProTableSearch()
  const searchParamsRef = (externalSearchParamsRef ||
    hookSearchParamsRef) as React.MutableRefObject<Record<string, any> | undefined>
  const listViewEnabled = uniTableListViewEnabled(columnPersistenceId)
  const listViewKey = uniTableListViewKey(location.pathname, columnPersistenceId)
  const listViewKeyRef = useRef(listViewKey)
  listViewKeyRef.current = listViewKey
  const listViewEnabledRef = useRef(listViewEnabled)
  listViewEnabledRef.current = listViewEnabled
  const listViewRestoredRef = useRef(false)
  if (!listViewRestoredRef.current) {
    listViewRestoredRef.current = true
    const snap = listViewEnabled ? readUniTableListView(listViewKey) : undefined
    if (snap?.searchLocked && snap.search) {
      searchParamsRef.current = { ...snap.search }
    }
  }
  // 模糊搜索关键词状态（深链 ?keyword= 首帧即显示，避免闪空）
  const [fuzzySearchKeyword, setFuzzySearchKeyword] = useState<string>(() => {
    const urlKw = (new URLSearchParams(location.search || '').get('keyword') || '').trim()
    if (urlKw) return urlKw
    if (!listViewEnabled) return ''
    const kw = readUniTableListView(listViewKey)?.search?.keyword
    return typeof kw === 'string' ? kw.trim() : ''
  })
  /** 递增以使 QuerySearchButton 重算钉住条件激活态（searchParamsRef 变更不触发渲染） */
  const [pinnedSearchUiEpoch, setPinnedSearchUiEpoch] = useState(() =>
    listViewEnabled && readUniTableListView(listViewKey)?.searchLocked ? 1 : 0,
  )
  // 防抖定时器引用
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null)
  /** UniPush「转到」等深链：已应用的 pathname+keyword，避免重置搜索后被 URL 反复灌入 */
  const urlKeywordBootstrapKeyRef = useRef('')
  // 首帧同步灌入 keyword，避免 layout 前偶发读到空 searchParamsRef
  if (urlKeywordBootstrapKeyRef.current === '') {
    const seedKw = (new URLSearchParams(location.search || '').get('keyword') || '').trim()
    if (seedKw) {
      searchParamsRef.current = { ...(searchParamsRef.current || {}), keyword: seedKw }
    }
  }

  const internalActionRef = useRef<ActionType>()
  const internalFormRef = useRef<ProFormInstance>()
  const containerRef = useRef<HTMLDivElement>(null)
  const [dataActionIconOnly, setDataActionIconOnly] = useState(false)
  const dataActionIconOnlyRef = useRef(false)
  dataActionIconOnlyRef.current = dataActionIconOnly
  const [dataActionMenuOnly, setDataActionMenuOnly] = useState(false)
  const [toolbarRightReservePx, setToolbarRightReservePx] = useState(120)
  /** 带文案时数据能力簇（打印/导入/导出/同步）固有宽；icon-only 时仍用此值判断，避免振荡 */
  const labeledDataActionsWidthRef = useRef(0)
  /** icon-only 时数据能力簇实测宽；用于极端窄屏收入一个「更多」下拉 */
  const iconOnlyDataActionsWidthRef = useRef(0)
  /** 操作列 key → 实测内容宽度；见 utils/uniTableLayoutColumns.ts 的两段式推导 */
  const [measuredOperationWidths, setMeasuredOperationWidths] = useState<Record<string, number>>({})
  /** 堆叠主列 key → 不可截断内容（标识行 + 树形缩进）的实测宽度下界 */
  const [measuredPrimaryFlexWidths, setMeasuredPrimaryFlexWidths] = useState<Record<string, number>>(
    {},
  )
  const buttonContainerRef = useRef<HTMLDivElement>(null)
  const tableBodyPaneRef = useRef<HTMLDivElement>(null)

  /**
   * ProTable 实际挂载的 action ref（始终独立持有，避免与页面 ref 互相覆盖）。
   * 页面 / hook / 内部 ref 通过 layout effect 同步「带 TanStack 强刷新的 reload」。
   */
  const nativeTableActionRef = useRef<ActionType>()
  const actionRefForProTable = nativeTableActionRef as React.MutableRefObject<ActionType | undefined>
  const outwardActionRef = (externalActionRef ||
    hookActionRef ||
    internalActionRef) as React.MutableRefObject<ActionType | undefined>
  const formRef = (externalFormRef || hookFormRef || internalFormRef) as React.MutableRefObject<
    ProFormInstance | undefined
  >

  useEffect(() => {
    if (userChangedPageSizeRef.current) return
    if (prevResolvedPageSizeRef.current === defaultPageSize) return
    prevResolvedPageSizeRef.current = defaultPageSize
    setCurrentPageSize(defaultPageSize)
    // 配置从默认 20 异步变为站点值后重新取数
    actionRefForProTable.current?.reload?.()
  }, [defaultPageSize, actionRefForProTable])

  /** 父组件常写内联 request，避免其引用每帧变化触发 ProTable 重复拉数 */
  const requestRef = useRef(request)
  requestRef.current = request
  const staticDataSourceRef = useRef<T[] | undefined>(Array.isArray(restProps.dataSource) ? (restProps.dataSource as T[]) : undefined)
  staticDataSourceRef.current = Array.isArray(restProps.dataSource) ? (restProps.dataSource as T[]) : undefined
  const onTableDataChangeRef = useRef(onTableDataChange)
  onTableDataChangeRef.current = onTableDataChange

  /**
   * 自动启用 TanStack Query（实时列表）：
   * - 全量列表页已带稳定 `columnPersistenceId`，可直接作为 query 命名空间。
   * - 默认 staleTime=0，禁止 staleWhileRevalidate 展示过期行。
   * - 显式传入 `tanstackQuery` 时与默认值合并（`queryKeyPrefix` 缺省时取 `columnPersistenceId`）。
   * - 显式传入 `tanstackQuery={{ enabled: false }}` 可彻底关闭。
   */
  const resolvedTanstackQuery = useMemo(() => {
    if (tanstackQuery && (tanstackQuery as any).enabled === false) return undefined
    const fallbackPrefix = columnPersistenceId
      ? ([columnPersistenceId] as readonly unknown[])
      : undefined
    const queryKeyPrefix = tanstackQuery?.queryKeyPrefix ?? fallbackPrefix
    if (!queryKeyPrefix || queryKeyPrefix.length === 0) return undefined
    return {
      queryKeyPrefix,
      staleTime: tanstackQuery?.staleTime ?? 0,
      gcTime: tanstackQuery?.gcTime ?? 300_000,
      prefetchNextPage: tanstackQuery?.prefetchNextPage ?? true,
      staleWhileRevalidate: tanstackQuery?.staleWhileRevalidate ?? false,
    }
  }, [tanstackQuery, columnPersistenceId])

  const tanstackQueryRef = useRef(resolvedTanstackQuery)
  tanstackQueryRef.current = resolvedTanstackQuery

  const dropUniTableTanstackCache = useCallback(() => {
    const liveTq = tanstackQueryRef.current
    if (liveTq?.queryKeyPrefix && liveTq.queryKeyPrefix.length > 0) {
      const queryKey = ['uniTable', ...liveTq.queryKeyPrefix] as const
      void queryClient.cancelQueries({ queryKey, exact: false })
      queryClient.removeQueries({ queryKey, exact: false })
    }
  }, [queryClient])

  /** mutation / 工具栏 refresh 后的下一次 request 必须绕过 TanStack fresh 短路 */
  const forceFreshNextRequestRef = useRef(false)
  /** 丢弃过期 in-flight 响应时，避免 ProTable 被旧 request 返回值覆盖 */
  const lastCommittedRequestResultRef = useRef<{
    data?: T[]
    success?: boolean
    total?: number
  } | null>(null)

  const reloadWithTanstackCacheBust = useCallback((...args: any[]) => {
    forceFreshNextRequestRef.current = true
    dropUniTableTanstackCache()
    return (nativeTableActionRef.current?.reload as any)?.(...args)
  }, [dropUniTableTanstackCache])

  const reloadAndRestWithTanstackCacheBust = useCallback((...args: any[]) => {
    forceFreshNextRequestRef.current = true
    dropUniTableTanstackCache()
    return (nativeTableActionRef.current?.reloadAndRest as any)?.(...args)
  }, [dropUniTableTanstackCache])

  /**
   * 深链筛选：URL ?keyword= 写入模糊搜索（UniPush「转到」等）。
   * useLayoutEffect 赶在 ProTable 首次 request（子树 useEffect）之前灌入 searchParamsRef。
   */
  useLayoutEffect(() => {
    const keyword = (new URLSearchParams(location.search || '').get('keyword') || '').trim()
    if (!keyword) return
    const bootstrapKey = `${location.pathname}?${keyword}`
    if (urlKeywordBootstrapKeyRef.current === bootstrapKey) return
    const hadPrior = urlKeywordBootstrapKeyRef.current !== ''
    urlKeywordBootstrapKeyRef.current = bootstrapKey
    setFuzzySearchKeyword(keyword)
    const next: Record<string, any> = { ...(searchParamsRef.current || {}) }
    next.keyword = keyword
    searchParamsRef.current = next
    setPinnedSearchUiEpoch((e) => e + 1)
    if (hadPrior) {
      reloadAndRestWithTanstackCacheBust()
    }
  }, [location.pathname, location.search, reloadAndRestWithTanstackCacheBust, searchParamsRef])

  useEffect(() => {
    if (!listViewEnabledRef.current) return
    const snap = readUniTableListView(listViewKeyRef.current)
    if (!snap?.searchLocked || !snap.search) return
    formRef.current?.setFieldsValue?.(snap.search)
  }, [formRef])

  useRouteSoftRefresh(() => {
    void reloadWithTanstackCacheBust()
  })

  /**
   * 请求序号：用户翻页/改筛选时，旧请求若仍在飞行（含 SWR 后台 revalidate），
   * 其结果不应再 setState 或触发 reload。仅最新一次请求允许写状态。
   */
  const requestSeqRef = useRef(0)
  /** 尚未执行的「空闲预取下一页」的取消函数；新的列表请求到来或组件卸载时取消 */
  const idlePrefetchCancelRef = useRef<(() => void) | null>(null)
  useEffect(() => () => {
    idlePrefetchCancelRef.current?.()
    idlePrefetchCancelRef.current = null
  }, [])
  const systemListSortEnabled = isSystemListSortTable(columnPersistenceId)
  const systemListSortEnabledRef = useRef(systemListSortEnabled)
  systemListSortEnabledRef.current = systemListSortEnabled

  // 存储选中的行键（支持外部受控与内部自持两种模式）
  const [internalSelectedRowKeys, setInternalSelectedRowKeys] = useState<React.Key[]>([])
  const selectedRowKeys = selectedRowKeysProp !== undefined ? selectedRowKeysProp : internalSelectedRowKeys
  const selectedRowKeysRef = useRef(selectedRowKeys)
  selectedRowKeysRef.current = selectedRowKeys
  /** 上次已同步的受控选中键（按内容），避免 `[]` 引用抖动触发 clearSelected 死循环 */
  const lastSyncedSelectedRowKeysPropRef = useRef<React.Key[] | undefined>(undefined)

  /** 同步清空 ProTable 与受控/内部选中态（删除后避免「已选择 N 项」残留） */
  const clearAllRowSelection = useCallback(() => {
    if (!areRowKeysEqual(selectedRowKeysRef.current, [])) {
      setInternalSelectedRowKeys([])
      onRowSelectionChange?.([])
    }
    // ProTable clearSelected 会再调 onChange([])；下方 handleRowSelectionChange 按内容去重，不会回写父级
    nativeTableActionRef.current?.clearSelected?.()
  }, [onRowSelectionChange])

  const handleBatchDeleteConfirm = useCallback(
    async (keys: React.Key[]) => {
      if (!onDelete) return
      // 统一去重，避免上游选中态出现重复 key 时触发“前端一次、后端多次删同一记录”误报。
      const uniqueKeys = Array.from(new Set(keys))
      await Promise.resolve(onDelete(uniqueKeys))
      clearAllRowSelection()
    },
    [onDelete, clearAllRowSelection],
  )

  useEffect(() => {
    if (selectedRowKeysProp === undefined) return
    const prevSynced = lastSyncedSelectedRowKeysPropRef.current
    if (prevSynced !== undefined && areRowKeysEqual(prevSynced, selectedRowKeysProp)) {
      return
    }
    const wasNonEmpty = (prevSynced?.length ?? 0) > 0
    lastSyncedSelectedRowKeysPropRef.current = selectedRowKeysProp
    setInternalSelectedRowKeys(selectedRowKeysProp)
    // 仅在「有选中 → 空选」时清 ProTable；空选时反复 clearSelected 会 onChange([]) 把父级 setState([]) 打成死循环
    if (selectedRowKeysProp.length === 0 && wasNonEmpty) {
      nativeTableActionRef.current?.clearSelected?.()
    }
  }, [selectedRowKeysProp])

  /** 功能区审核按钮：至少一个动作有权限才出按钮，并连带开启行选择（否则勾了也没处用） */
  const docAuditSelectionEnabled = hasPermittedDocAuditAction(docAudit)
  const rowSelectionEnabled = enableRowSelection || docAuditSelectionEnabled
  /** 勾选的行按行键从当前页数据里解析；解析不到的键（翻页前的旧选中）按不可执行跳过 */
  const docAuditSelectedRows = React.useMemo(() => {
    if (!docAuditSelectionEnabled || selectedRowKeys.length === 0) return NO_DOC_AUDIT_ROWS
    const keys = new Set(selectedRowKeys.map((key) => String(key)))
    return tableData.filter((row, index) => {
      const recordKey =
        typeof rowKey === 'function'
          ? (rowKey as (r: T, i?: number) => React.Key)(row, index)
          : ((row as Record<string, unknown>)[rowKey as string] as React.Key | undefined)
      return recordKey != null && keys.has(String(recordKey))
    })
  }, [docAuditSelectionEnabled, rowKey, selectedRowKeys, tableData])
  const handleDocAuditSuccess = useCallback(() => {
    clearAllRowSelection()
    void reloadWithTanstackCacheBust()
  }, [clearAllRowSelection, reloadWithTanstackCacheBust])

  // 导入弹窗可见状态（用于 showImportButton 时）
  const [importModalVisible, setImportModalVisible] = useState(false)

  // 延迟 loading：仅在 loadingDelay 毫秒后才显示，避免快速请求时的闪烁
  const [showDelayedLoading, setShowDelayedLoading] = useState(false)
  const [selectionAlertLayout, setSelectionAlertLayout] = useState<{ top: number; height: number } | null>(null)
  const loadingDelayTimerRef = useRef<NodeJS.Timeout | null>(null)
  const isLoadingRef = useRef(false)
  const columnsSyncDebounceRef = useRef<NodeJS.Timeout | null>(null)
  const columnsWriteEpochRef = useRef(0)
  const columnsAckEpochRef = useRef(0)
  const columnsSyncingRef = useRef(false)
  const flushPendingColumnsSyncRef = useRef<() => void>(() => {})
  /** 卸载 / 关页时 flush，避免防抖未发出就刷新，云端仍是旧的「显示」 */
  const pendingColumnsSyncRef = useRef<{
    tableId: string
    field: string
    columns: Record<string, Partial<ColumnsState>>
  } | null>(null)
  const pendingViewTypeSyncRef = useRef<{ tableId: string; viewType: string } | null>(null)
  /** 避免每个列表页挂载都抢跑 pinyin-pro；聚焦模糊搜索框时再预加载 */
  const pinyinWarmupRef = useRef(false)

  const warmupPinyinIfNeeded = useCallback(() => {
    if (pinyinWarmupRef.current) return
    pinyinWarmupRef.current = true
    import('../../utils/pinyin').then(({ preloadPinyinLib }) => {
      preloadPinyinLib().catch((err: any) => {
        console.warn('预加载拼音库失败:', err)
      })
    })
  }, [])

  // 拼音首字母过滤时遍历的列：排除 hideInSearch，减少大表列定义下的 CPU 开销
  const columnsForPinyinSearch = useMemo(() => {
    return columns.filter((col: ProColumns<T>) => {
      if (!col.dataIndex) return false
      if (col.hideInSearch === true) return false
      return true
    })
  }, [columns])

  /**
   * 把所有「会变」的运行期值都收敛到一个 ref，让 `handleRequest` 的 useCallback
   * 依赖永远稳定（仅 [queryClient]），避免父级重渲染时回调身份抖动导致 ProTable
   * 内部失效检查、上层 actionRef 闭包错乱。
   */
  const requestRuntimeRef = useRef({
    showLoading,
    loadingDelay,
    defaultPageSize,
    columnsForPinyinSearch,
    resolvedTanstackQuery,
    skipFuzzyPinyinClientFilter,
  })
  requestRuntimeRef.current = {
    showLoading,
    loadingDelay,
    defaultPageSize,
    columnsForPinyinSearch,
    resolvedTanstackQuery,
    skipFuzzyPinyinClientFilter,
  }

  // 站点日期格式（用于表格日期列展示，变更时触发列重新计算）
  const dateFormatKey = getConfig('date_format', 'YYYY-MM-DD')

  // 明细表格视图使用 detailTableColumns，否则使用 columns
  const effectiveColumns = React.useMemo(() => {
    const base =
      currentViewType === 'detailTable' && detailTableColumns && detailTableColumns.length > 0
        ? detailTableColumns
        : columns
    return ensureDetailProgressImmediatelyBeforeLifecycle(base as Record<string, unknown>[]) as ProColumns<T>[]
  }, [currentViewType, columns, detailTableColumns])

  // 检测是否为操作列（用于操作列样式与宽度处理；与 normalizeFixedColumnOrder 共用判定）
  const isOperationColumn = (col: any) => isUniTableOperationColumn(col)
  // 为 date/dateTime 列注入站点格式的展示，使站点设置中的日期格式在单据表格中生效
  const processedColumns = React.useMemo(() => {
    const mapped = effectiveColumns.map((col: any) => {
      /**
       * 关联单号全局自动挂链：dataIndex 命中约定且列尚未自定义 render 时挂嵌套抽屉链接。
       * 已有叠列/自定义 render 不得覆盖（否则报价单客户名会被单号顶掉）。
       * 页面设 skipLinkedDocumentLink 可退出。
       */
      if (shouldInjectLinkedDocumentRender(col)) {
        const linkedBinding = resolveLinkedDocumentColumn(col.dataIndex)
        if (linkedBinding) {
          return {
            ...col,
            render: (_: unknown, record: T) => (
              <LinkedDocumentAutoCell
                binding={linkedBinding}
                record={record as Record<string, unknown>}
                // 列 ellipsis:false 时完整展示单号（LinkedDocumentCode 默认会省略）
                ellipsis={col.ellipsis !== false}
              />
            ),
          }
        }
      }

      // 自动处理日期和时间列的展示
      if ((col.valueType === 'date' || col.valueType === 'dateTime') && !col.render && !col.valueFormatter) {
        const dataIndex = col.dataIndex
        return {
          ...col,
          render: (_: any, record: T) => {
            const val = dataIndex != null
              ? (Array.isArray(dataIndex)
                  ? dataIndex.reduce((acc: any, key: string) => acc?.[key], record)
                  : record[dataIndex])
              : null
            return col.valueType === 'dateTime'
              ? formatDateTimeBySiteSetting(val, '-')
              : formatDateBySiteSetting(val, '-')
          },
        }
      }
      
      // 系统字典列：systemDictionary.{code}.item.{value}.label（禁止裸码、禁止页面第二套 map）
      if (typeof col.dataIndex === 'string' && !col.render) {
        const dictionaryCode = resolveSystemDictionaryFieldCode(col.dataIndex)
        if (dictionaryCode) {
          const dataIndex = col.dataIndex
          return {
            ...col,
            render: (_: unknown, record: T) => {
              const val = record?.[dataIndex as keyof T]
              return (
                <DictionaryLabel dictionaryCode={dictionaryCode} value={val as string} />
              )
            },
          }
        }
      }
      // 单位列：主数据单位目录为唯一真源（禁止 DictionaryLabel "unit"，该码不存在会渲染空串）
      // ProTable render 首参是已渲染 dom，须从 record 取真值（否则 String(ReactNode)=[object Object]）
      const unitFields = [
        'material_unit',
        'unit',
        'baseUnit',
        'base_unit',
        'product_unit',
        'productUnit',
      ];
      if (typeof col.dataIndex === 'string' && unitFields.includes(col.dataIndex) && !col.render) {
        const dataIndex = col.dataIndex
        const unitWidth = typeof col.width === 'number' ? col.width : 80
        return {
          ...col,
          width: unitWidth,
          minWidth: typeof col.minWidth === 'number' ? col.minWidth : unitWidth,
          uniTableKeepWidth: true,
          render: (_: unknown, record: T) => {
            const val = record?.[dataIndex as keyof T]
            return <MaterialUnitLabel value={val as string | null} />
          },
        }
      }
      /** 列表头表进度列：全局 90px，禁止页面/持久化漂移 */
      if (isUniTableProgressColumn(col)) {
        const { width: _w, minWidth: _mw, ...progressRest } = col
        return {
          ...progressRest,
          width: resolveUniTableProgressColumnWidth(),
          minWidth: resolveUniTableProgressColumnWidth(),
          resizable: false,
          align: 'center' as const,
          uniTableKeepWidth: true,
        }
      }
      /** 明细表格下推进度列：与执行状态同宽、右固定，禁止页面/持久化漂移 */
      if (isUniTableDetailProgressColumn(col)) {
        const { width: _w, minWidth: _mw, ...progressRest } = col
        return {
          ...progressRest,
          fixed: 'right' as const,
          width: resolveUniTableDetailProgressColumnWidth(),
          minWidth: resolveUniTableDetailProgressColumnWidth(),
          resizable: false,
          align: 'center' as const,
          uniTableKeepWidth: true,
        }
      }
      /** 审核状态列：四字徽章，与执行/付款状态同宽 SystemFixed */
      if (isUniTableAuditPhaseColumn(col)) {
        const { width: _w, minWidth: _mw, sorter: _sorter, defaultSortOrder: _dso, ...auditRest } = col
        const userOnCell = auditRest.onCell
        const cellClass = getUniTableAuditPhaseCellClassName()
        return {
          ...auditRest,
          width: resolveUniTableAuditPhaseColumnWidth(),
          minWidth: resolveUniTableAuditPhaseColumnWidth(),
          resizable: false,
          align: 'center' as const,
          uniTableKeepWidth: true,
          sorter: false,
          onCell: (record: unknown, rowIndex?: number) => {
            const base =
              typeof userOnCell === 'function' ? userOnCell(record, rowIndex) || {} : {}
            return {
              ...base,
              className: `${cellClass} ${base.className || ''}`.trim(),
            }
          },
        }
      }
      if (isUniTablePaymentSettlementColumn(col)) {
        const { width: _w, minWidth: _mw, sorter: _sorter, defaultSortOrder: _dso, ...payRest } = col
        const userOnCell = payRest.onCell
        const cellClass = getUniTablePaymentSettlementCellClassName()
        return {
          ...payRest,
          width: resolveUniTablePaymentSettlementColumnWidth(),
          minWidth: resolveUniTablePaymentSettlementColumnWidth(),
          resizable: false,
          align: 'center' as const,
          uniTableKeepWidth: true,
          sorter: false,
          onCell: (record: unknown, rowIndex?: number) => {
            const base =
              typeof userOnCell === 'function' ? userOnCell(record, rowIndex) || {} : {}
            return {
              ...base,
              className: `${cellClass} ${base.className || ''}`.trim(),
            }
          },
        }
      }
      /** 更新时间堆叠列：SystemFixed 120px，禁止页面/持久化漂移 */
      if (isUniTableAuditStackedColumn(col)) {
        const { width: _w, minWidth: _mw, ...auditStackedRest } = col
        return {
          ...auditStackedRest,
          width: resolveUniTableAuditStackedColumnWidth(),
          minWidth: resolveUniTableAuditStackedColumnWidth(),
          resizable: false,
          uniTableKeepWidth: true,
        }
      }
      /** 纯墙钟「更新时间」单列：200px，完整展示站点 YYYY-MM-DD HH:MM:SS */
      if (isUniTableFlatAuditTimeColumn(col) && col.uniTableKeepWidth !== true && col.width == null) {
        return {
          ...col,
          width: UNI_TABLE_SITE_DATETIME_COLUMN_WIDTH,
          minWidth: UNI_TABLE_SITE_DATETIME_COLUMN_WIDTH,
          uniTableKeepWidth: true,
          uniTableAuditStackedColumn: false,
          resizable: false,
          ellipsis: col.ellipsis === true,
        }
      }
      /** 非流程 MarkerTag 窄列（启用/类型等）：与 lifecycle 同宽 90px */
      if (isUniTableMarkerBadgeColumn(col)) {
        const { width: _w, minWidth: _mw, ...markerRest } = col
        const userOnCell = markerRest.onCell
        return {
          ...markerRest,
          width: resolveUniTableMarkerBadgeColumnWidth(),
          minWidth: resolveUniTableMarkerBadgeColumnWidth(),
          resizable: false,
          align: 'center' as const,
          uniTableKeepWidth: true,
          onCell: (record: any, rowIndex?: number) => {
            const base =
              typeof userOnCell === 'function' ? userOnCell(record, rowIndex) || {} : {}
            return {
              ...base,
              className: `uni-table-marker-badge-cell ${base.className || ''}`.trim(),
            }
          },
        }
      }
      /** 生命周期列统一策略：固定收缩锚点 + 最小宽度，屏蔽历史固定宽度带来的留白；不排序。 */
      if (isUniTableLifecycleColumn(col)) {
        const { width: _w, minWidth: _mw, sorter: _sorter, defaultSortOrder: _dso, ...lifecycleRest } = col
        const userOnCell = lifecycleRest.onCell
        const lifecycleCellClass = getUniTableLifecycleCellClassName(lifecycleRest)
        return {
          ...lifecycleRest,
          width: resolveUniTableLifecycleColumnWidth(),
          minWidth: resolveUniTableLifecycleColumnWidth(),
          resizable: false,
          sorter: false,
          onCell: (record: any, rowIndex?: number) => {
            const base =
              typeof userOnCell === 'function' ? userOnCell(record, rowIndex) || {} : {}
            return {
              ...base,
              className: `${lifecycleCellClass} ${base.className || ''}`.trim(),
            }
          },
        }
      }
      if (isOperationColumn(col)) {
        const {
          uniActionRenderOptions,
          render: baseRender,
          width: _pageWidth,
          minWidth: _minWidth,
          ...rest
        } = col
        // 稳定 key：避免无 dataIndex 时用列下标，columnsState / sticky 右固定错位
        const operationColumnKey = String(rest.key ?? 'option')
        // 宽度真源是实测内容宽；页面自写的 pageWidth 已在此丢弃（禁止第二真源）
        // 首帧预算只用默认槽位：页面 minPrimaryVisible 只管直出/折叠，勿灌进预算否则多直出页留白
        // 空表无动作条：用紧凑表头宽，禁止三槽最坏预算把右固定组撑出大块留白
        const resolvedWidth =
          measuredOperationWidths[operationColumnKey] ??
          (tableData.length === 0
            ? resolveUniTableEmptyOperationColumnWidth()
            : resolveUniTableOperationColumnWidth({
                fixed: rest.fixed,
              }))
        return {
          ...rest,
          key: operationColumnKey,
          width: resolvedWidth,
          minWidth: resolvedWidth ?? UNI_TABLE_OPERATION_MIN_WIDTH,
          uniTableKeepWidth: true,
          resizable: false,
          render: baseRender
            ? (...args: any[]) => {
                const rendered = baseRender(...args)
                const record = args[1] as Record<string, any> | undefined
                const rowKey = String(record?.id ?? record?.uuid ?? args[2] ?? 'row')
                return renderUniTableOperationCell(rendered, `uni-op-${rowKey}`, {
                  permissionGates,
                  ...(uniActionRenderOptions && typeof uniActionRenderOptions === 'object'
                    ? uniActionRenderOptions
                    : {}),
                })
              }
            : undefined,
        }
      }
      /**
       * 堆叠主列：宽度下界取「页面预算」与「不可截断内容实测宽」的较大者。
       * 只放宽下界，不改 uniTablePrimaryFlex 的余量分配（仍由布局引擎按 max 扩宽）。
       */
      if (col.uniTablePrimaryFlex === true) {
        const primaryFlexKey = String(
          col.key ?? (Array.isArray(col.dataIndex) ? col.dataIndex.join('.') : col.dataIndex) ?? '',
        )
        const measuredFloor = measuredPrimaryFlexWidths[primaryFlexKey]
        const userOnCell = col.onCell
        const tagged = {
          ...col,
          onCell: (record: any, rowIndex?: number) => {
            const base = typeof userOnCell === 'function' ? userOnCell(record, rowIndex) || {} : {}
            return {
              ...base,
              className: `uni-table-primary-flex-cell ${base.className || ''}`.trim(),
              'data-uni-flex-col': primaryFlexKey,
            }
          },
        }
        if (measuredFloor == null) return tagged
        const declaredMinWidth = typeof col.minWidth === 'number' ? col.minWidth : 0
        const declaredWidth = typeof col.width === 'number' ? col.width : undefined
        return {
          ...tagged,
          minWidth: Math.max(declaredMinWidth, measuredFloor),
          ...(declaredWidth != null && declaredWidth < measuredFloor
            ? { width: measuredFloor }
            : {}),
        }
      }
      return col
    })
    // 列宽由 resolveLayoutPlan（uniTableLayoutEngine）统一物化，此处只产出语义列
    return mapped.map((col) => standardizeDocumentNumberColumn(applyUniTableCopyableCell(col)))
  }, [
    effectiveColumns,
    dateFormatKey,
    permissionGates,
    measuredOperationWidths,
    measuredPrimaryFlexWidths,
    tableData.length,
  ])

  // 列宽：引擎三桶为默认；ContentKeepWidth 列支持表头拖宽，个人宽度进云端 preferences.columnsWidth*。
  const tableId = tableIdForPageSize

  React.useEffect(() => {
    if (!tableId) return
    void ensureUniTablePreferenceMigrated(tableId)
  }, [tableId])

  // 操作列：不换行；列宽与 scroll 由布局引擎统一产出
  const effectiveTableColumns = React.useMemo(() => {
    const baseCols = processedColumns.filter((c: any) => !isOperationColumn(c) && !c.hideInTable)
    const opCols = processedColumns.filter((c: any) => isOperationColumn(c))
    if (opCols.length === 0 && !processedColumns.some(c => c.hideInTable)) {
      return finalizeUniTableColumns(baseCols, systemListSortEnabled)
    }
    
    // 将操作列按原顺序插回（通常为最后一列）
    const opIndices = processedColumns
      .map((c: any, i: number) => (isOperationColumn(c) ? i : -1))
      .filter((i: number) => i >= 0)
    const result: any[] = []
    let baseIdx = 0
    let opIdx = 0
    for (let i = 0; i < processedColumns.length; i++) {
      const col = processedColumns[i];
      if (opIndices.includes(i)) {
        const opCol = opCols[opIdx++]
        const baseOnCell = opCol.onCell
        // 标出所属列，供列宽实测按列聚合（一张表可有多个操作列）
        const opColKey = String(opCol.key ?? 'option')
        const mergedOnCell =
          baseOnCell && typeof baseOnCell === 'function'
            ? (record: any, rowIndex?: number) => {
                const base = baseOnCell(record, rowIndex) || {}
                return {
                  ...base,
                  className: `uni-table-operation-cell ${base?.className || ''}`.trim(),
                  style: {
                    whiteSpace: 'nowrap',
                    ...(base?.style || {}),
                  },
                  'data-uni-op-col': opColKey,
                }
              }
            : () => ({
                className: 'uni-table-operation-cell',
                style: { whiteSpace: 'nowrap' },
                'data-uni-op-col': opColKey,
              })
        result.push({
          ...opCol,
          resizable: false,
          ellipsis: false,
          onCell: mergedOnCell,
        })
      } else if (col.hideInTable) {
        // 搜索专用列不参与 resize 也不参与 baseCols 映射，直接透传原定义以保持 ProTable 搜索表单功能
        result.push(col)
      } else {
        result.push(baseCols[baseIdx++] ?? col)
      }
    }
    return finalizeUniTableColumns(result, systemListSortEnabled)
  }, [processedColumns, systemListSortEnabled])

  // 导入配置：显式模板优先；仅 autoGenerateImportConfig 时从 columns 生成
  const effectiveImportConfig = React.useMemo(() => {
    if (importHeaders && importHeaders.length > 0) {
      return {
        headers: importHeaders,
        exampleRow: importExampleRow ?? [],
        fieldMap: importFieldMap ?? {},
        columnOptions: importColumnOptions,
        complete: Boolean(importExampleRow && importFieldMap && Object.keys(importFieldMap).length > 0),
      }
    }
    if (autoGenerateImportConfig && processedColumns) {
      const generated = generateImportConfigFromColumns(processedColumns, { t })
      return {
        headers: generated.headers,
        exampleRow: generated.exampleRow,
        fieldMap: { ...generated.fieldMap, ...(importFieldMap ?? {}) },
        columnOptions: importColumnOptions,
        complete: Boolean(generated.headers?.length),
      }
    }
    return {
      headers: undefined as string[] | undefined,
      exampleRow: undefined as string[] | undefined,
      fieldMap: importFieldMap,
      columnOptions: importColumnOptions,
      complete: false,
    }
  }, [
    importHeaders,
    importExampleRow,
    importColumnOptions,
    importFieldMap,
    autoGenerateImportConfig,
    processedColumns,
    t,
  ])

  const importTemplateReady = Boolean(
    onImport &&
      effectiveImportConfig.complete &&
      effectiveImportConfig.headers &&
      effectiveImportConfig.headers.length > 0,
  )

  React.useEffect(() => {
    if (!gatedShowImportButton || !onImport) return
    if (importTemplateReady) return
    if (process.env.NODE_ENV !== 'production') {
      console.error(
        '[UniTable] 启用导入须提供 importHeaders + importExampleRow + importFieldMap，' +
          '或显式设置 autoGenerateImportConfig={true}。导入按钮已隐藏。',
        { path: location.pathname },
      )
    }
  }, [gatedShowImportButton, onImport, importTemplateReady, location.pathname])

  const importTemplateDocumentName = useMemo(() => {
    if (importTemplateName?.trim()) return importTemplateName.trim()
    if (typeof headerTitle === 'string' && headerTitle.trim()) return headerTitle.trim()
    return translatePathTitle(location.pathname, t)?.trim() || undefined
  }, [importTemplateName, headerTitle, location.pathname, t])

  /** 与 mergedColumnsStateProp.persistenceKey 一致；明细表格独立持久化，禁止污染列表列序 */
  const isDetailTableColumns = currentViewType === 'detailTable'
  const columnsPersistenceFullKey = React.useMemo(() => {
    const base =
      (userColumnsState as any)?.persistenceKey ??
      (tableId != null && tableId !== '' ? `ui.tables.${tableId}.columns` : undefined)
    if (!base) return undefined
    return isDetailTableColumns ? `${base}::detailTable` : base
  }, [userColumnsState, tableId, isDetailTableColumns])
  const columnsPreferenceField = uniTableColumnsPreferenceField(isDetailTableColumns)
  const columnsWidthPreferenceField = uniTableColumnWidthPreferenceField(isDetailTableColumns)

  /** 账号偏好中的列快照（登录后拉取 / 他端同步后写入）；与视图偏好同一真源 */
  const serverColumnsPreference = useUserPreferenceStore((s) => {
    if (!tableId) return undefined
    const cols = readUiTablePreferenceEntry(s.preferences, tableId)?.[columnsPreferenceField]
    return cols && typeof cols === 'object' ? cols : undefined
  })

  const serverColumnsWidth = useUserPreferenceStore((s) => {
    if (!tableId) return undefined
    const widths = readUiTablePreferenceEntry(s.preferences, tableId)?.[columnsWidthPreferenceField]
    if (widths && typeof widths === 'object' && !Array.isArray(widths)) {
      return widths as Record<string, number>
    }
    return undefined
  })

  /** 会话内拖宽覆盖；账号/云端宽度在 effectiveUserColumnWidths 首帧同步合并 */
  const [userColumnWidths, setUserColumnWidths] = React.useState<Record<string, number>>({})
  const columnWidthSyncDebounceRef = useRef<NodeJS.Timeout | null>(null)
  const pendingColumnWidthSyncRef = useRef<{
    tableId: string
    field: ReturnType<typeof uniTableColumnWidthPreferenceField>
    widths: Record<string, number>
  } | null>(null)

  /** 列结构签名：内容不变时避免因 columns 引用抖动重复合并 */
  const columnStructureSig = React.useMemo(
    () =>
      JSON.stringify(
        (effectiveTableColumns || []).map((c: any, i: number) => [
          i,
          c?.fixed ?? null,
          c?.dataIndex ?? null,
          c?.key ?? null,
          c?.valueType ?? null,
        ])
      ),
    [effectiveTableColumns],
  )

  const [columnsStateValue, setColumnsStateValue] = React.useState<Record<string, ColumnsState>>(() =>
    mergeColumnsStateWithCodeContract(
      effectiveTableColumns,
      readAccountColumnsState(tableId, columnsPersistenceFullKey, isDetailTableColumns),
    ),
  )

  const columnStructureSigRef = React.useRef(columnStructureSig)
  const columnsPersistenceKeyRef = React.useRef(columnsPersistenceFullKey)
  React.useLayoutEffect(() => {
    const keyChanged = columnsPersistenceKeyRef.current !== columnsPersistenceFullKey
    const structureChanged = columnStructureSigRef.current !== columnStructureSig
    if (!keyChanged && !structureChanged) return
    columnsPersistenceKeyRef.current = columnsPersistenceFullKey
    columnStructureSigRef.current = columnStructureSig
    if (keyChanged) {
      setColumnsStateValue(
        mergeColumnsStateWithCodeContract(
          effectiveTableColumns,
          readAccountColumnsState(tableId, columnsPersistenceFullKey, isDetailTableColumns),
        ),
      )
      return
    }
    setColumnsStateValue((prev) =>
      mergeColumnsStateWithCodeContract(
        effectiveTableColumns,
        stripColumnsStateForPersistence(prev, effectiveTableColumns) as Record<
          string,
          Partial<ColumnsState>
        >,
      ),
    )
  }, [
    columnStructureSig,
    effectiveTableColumns,
    columnsPersistenceFullKey,
    tableId,
    isDetailTableColumns,
  ])

  React.useLayoutEffect(() => {
    setUserColumnWidths({})
  }, [tableId, isDetailTableColumns, columnStructureSig])

  const persistedUserColumnWidths = React.useMemo(() => {
    if (!tableId) return {}
    const fromAccount = readAccountColumnWidths(tableId, isDetailTableColumns)
    const merged =
      serverColumnsWidth != null && !isColumnWidthPreferenceEmpty(serverColumnsWidth)
        ? { ...fromAccount, ...serverColumnsWidth }
        : fromAccount
    return normalizeColumnWidthMap(merged, effectiveTableColumns as Record<string, unknown>[])
  }, [
    tableId,
    isDetailTableColumns,
    columnStructureSig,
    serverColumnsWidth,
    effectiveTableColumns,
  ])

  const effectiveUserColumnWidths = React.useMemo(() => {
    if (!Object.keys(userColumnWidths).length) return persistedUserColumnWidths
    return normalizeColumnWidthMap(
      { ...persistedUserColumnWidths, ...userColumnWidths },
      effectiveTableColumns as Record<string, unknown>[],
    )
  }, [persistedUserColumnWidths, userColumnWidths, effectiveTableColumns])

  const persistedUserColumnWidthsRef = React.useRef(persistedUserColumnWidths)
  persistedUserColumnWidthsRef.current = persistedUserColumnWidths

  /** 早于拖宽 hook 的 layoutEffect：首帧尽量量到滚动口，避免 0 宽计划与库内重置叠层 */
  React.useLayoutEffect(() => {
    const root = containerRef.current
    if (!root) return
    const measured = resolveUniTableLayoutBudgetWidth(0, root)
    if (measured > 0) {
      setContainerLayoutWidth((prev) => (prev === measured ? prev : measured))
    }
  }, [columnStructureSig, currentViewType, showDelayedLoading])

  const scheduleColumnWidthSync = React.useCallback(
    (widths: Record<string, number>) => {
      if (!tableId) return
      pendingColumnWidthSyncRef.current = {
        tableId,
        field: columnsWidthPreferenceField,
        widths,
      }
      if (columnWidthSyncDebounceRef.current) clearTimeout(columnWidthSyncDebounceRef.current)
      columnWidthSyncDebounceRef.current = setTimeout(() => {
        columnWidthSyncDebounceRef.current = null
        const pending = pendingColumnWidthSyncRef.current
        pendingColumnWidthSyncRef.current = null
        if (!pending) return
        syncTablePreference(pending.tableId, {
          [pending.field]: pending.widths,
        }).catch((err) => {
          console.error('[UniTable] sync column width preference failed', err)
        })
      }, 800)
    },
    [tableId, columnsWidthPreferenceField, syncTablePreference],
  )

  const resetResizableHeaderRef = useRef<((resetStorage?: boolean) => void) | null>(null)

  const handleColumnWidthResizeEnd = React.useCallback(
    (columnKey: string, width: number) => {
      setUserColumnWidths((prev) => {
        const next = normalizeColumnWidthMap(
          { ...persistedUserColumnWidthsRef.current, ...prev, [columnKey]: width },
          effectiveTableColumns as Record<string, unknown>[],
        )
        scheduleColumnWidthSync(next)
        return next
      })
    },
    [effectiveTableColumns, scheduleColumnWidthSync],
  )

  /** 服务端列偏好到达或变更后灌入表格。用户刚改过且尚未写完云端时，不用旧快照打回勾选。 */
  React.useEffect(() => {
    if (!tableId || serverColumnsPreference === undefined) return
    if (columnsWriteEpochRef.current !== columnsAckEpochRef.current) return
    const stripped = stripColumnsStateForPersistence(
      serverColumnsPreference as Record<string, ColumnsState>,
      effectiveTableColumns,
    ) as Record<string, Partial<ColumnsState>>
    setColumnsStateValue((prev) => {
      const next = mergeColumnsStatePreservingHidden(
        effectiveTableColumns,
        prev,
        stripped,
      )
      const nextSig = columnsStatePreferenceSignature(
        stripColumnsStateForPersistence(next, effectiveTableColumns),
      )
      const currentSig = columnsStatePreferenceSignature(
        stripColumnsStateForPersistence(prev, effectiveTableColumns),
      )
      if (nextSig === currentSig) return prev
      writePersistedColumnsState(columnsPersistenceFullKey, next, effectiveTableColumns)
      return next
    })
  }, [tableId, serverColumnsPreference, effectiveTableColumns, columnsPersistenceFullKey])

  const flushPendingColumnsSync = React.useCallback(() => {
    if (columnsSyncingRef.current) return
    if (columnsSyncDebounceRef.current) {
      clearTimeout(columnsSyncDebounceRef.current)
      columnsSyncDebounceRef.current = null
    }
    const pending = pendingColumnsSyncRef.current
    if (!pending) return
    pendingColumnsSyncRef.current = null
    columnsSyncingRef.current = true
    const epoch = columnsWriteEpochRef.current
    useUserPreferenceStore
      .getState()
      .syncTablePreference(pending.tableId, {
        [pending.field]: pending.columns,
      })
      .then(() => {
        if (columnsWriteEpochRef.current === epoch) {
          columnsAckEpochRef.current = epoch
        }
      })
      .catch((err) => {
        console.error('[UniTable] sync column preference failed', err)
      })
      .finally(() => {
        columnsSyncingRef.current = false
        if (pendingColumnsSyncRef.current) flushPendingColumnsSyncRef.current()
      })
  }, [])
  flushPendingColumnsSyncRef.current = flushPendingColumnsSync

  React.useEffect(() => {
    const flush = () => flushPendingColumnsSyncRef.current()
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  /** columnsState：持久化 show/order；fixed 由代码契约注入（禁止 LS overlay + remount） */
  const mergedColumnsStateProp = React.useMemo(() => {
    const columnDefaults = buildDefaultColumnsStateMap(effectiveTableColumns)
    const lockedValue = lockCodeOwnedFixedInColumnsState(
      columnsStateValue,
      effectiveTableColumns,
    )
    const user = userColumnsState || {}
    return {
      ...user,
      value: lockedValue,
      defaultValue: columnDefaults,
      onChange: (map: Record<string, ColumnsState> | undefined) => {
        const merged = mergeColumnsStateWithCodeContract(
          effectiveTableColumns,
          stripColumnsStateForPersistence(map, effectiveTableColumns) as Record<
            string,
            Partial<ColumnsState>
          >,
        )
        setColumnsStateValue(merged)
        writePersistedColumnsState(columnsPersistenceFullKey, merged, effectiveTableColumns)
        user.onChange?.(merged)
        if (!tableId) return
        const columnsPayload = stripColumnsStateForPersistence(
          merged,
          effectiveTableColumns,
        ) as Record<string, Partial<ColumnsState>>
        columnsWriteEpochRef.current += 1
        pendingColumnsSyncRef.current = {
          tableId,
          field: columnsPreferenceField,
          columns: columnsPayload,
        }
        if (columnsSyncDebounceRef.current) clearTimeout(columnsSyncDebounceRef.current)
        columnsSyncDebounceRef.current = setTimeout(() => {
          columnsSyncDebounceRef.current = null
          flushPendingColumnsSyncRef.current()
        }, 200)
      },
      // UniTable 自管 LS（仅 show/order）；禁止 ProTable 再读写含 fixed 的 persistence
      persistenceKey: undefined,
      persistenceType: undefined,
    }
  }, [
    tableId,
    effectiveTableColumns,
    userColumnsState,
    columnsStateValue,
    columnsPersistenceFullKey,
    columnsPreferenceField,
  ])

  const handleMeasureColumnWidths = React.useCallback(() => {
    const root = containerRef.current
    if (!root || !tableId) return
    const measured = measureUniTableContentColumnWidths(
      root,
      effectiveTableColumns as Record<string, unknown>[],
    )
    if (Object.keys(measured).length === 0) {
      getAntdMessage().warning(t('components.uniTable.measureColumnWidthsEmpty'))
      return
    }
    setUserColumnWidths((prev) => {
      const next = normalizeColumnWidthMap(
        { ...persistedUserColumnWidthsRef.current, ...prev, ...measured },
        effectiveTableColumns as Record<string, unknown>[],
      )
      scheduleColumnWidthSync(next)
      return next
    })
    getAntdMessage().success(t('components.uniTable.measureColumnWidthsDone'))
  }, [tableId, effectiveTableColumns, scheduleColumnWidthSync, t])

  const handleColumnReset = React.useCallback(() => {
    const defaults = buildDefaultColumnsStateMap(effectiveTableColumns)
    setColumnsStateValue(defaults)
    clearPersistedColumnsState(columnsPersistenceFullKey)
    setUserColumnWidths({})
    if (columnWidthSyncDebounceRef.current) {
      clearTimeout(columnWidthSyncDebounceRef.current)
      columnWidthSyncDebounceRef.current = null
    }
    pendingColumnWidthSyncRef.current = null
    resetResizableHeaderRef.current?.(false)
    if (columnsSyncDebounceRef.current) {
      clearTimeout(columnsSyncDebounceRef.current)
      columnsSyncDebounceRef.current = null
    }
    pendingColumnsSyncRef.current = null
    if (tableId) {
      try {
        localStorage.removeItem(`ui.tables.${tableId}.columnsWidth`)
      } catch (_) {}
      columnsWriteEpochRef.current += 1
      const epoch = columnsWriteEpochRef.current
      syncTablePreference(tableId, {
        [columnsPreferenceField]: {},
        columnsWidth: {},
        columnsWidthDetailTable: {},
      })
        .then(() => {
          if (columnsWriteEpochRef.current === epoch) {
            columnsAckEpochRef.current = epoch
          }
        })
        .catch((err) => {
          console.error('[UniTable] reset column preference failed', err)
        })
    }
  }, [
    tableId,
    effectiveTableColumns,
    columnsPersistenceFullKey,
    columnsPreferenceField,
    syncTablePreference,
  ])

  /**
   * 将按钮容器移动到 ant-pro-table 内部
   */
  /**
   * 将按钮容器移动到 ant-pro-table 内部
   * 
   * fix: 不再移动按钮容器。
   * 原因：当切换到卡片/看板等视图时，ProTable 会被隐藏 (display: none)，導致内部的按钮容器也不可见。
   * 为了在所有视图模式下都能看到搜索和切换按钮，需要保持容器在 ProTable 外部。
   */
  /*
  useLayoutEffect(() => {
    // 移动搜索框到 ProTable 内部
    // ... logic removed ...
  }, [currentViewType])
  */

  /**
   * 当视图类型是卡片/看板/统计视图时，确保数据已加载
   * 如果 tableData 为空且 actionRef 可用，主动触发数据加载
   */
  useEffect(() => {
    if (currentViewType !== 'table' && currentViewType !== 'detailTable' && tableData.length === 0 && actionRefForProTable?.current) {
      // 延迟执行，确保组件完全初始化
      setTimeout(() => {
        actionRefForProTable.current?.reload()
      }, 100)
    }
  }, [currentViewType, tableData.length])

  /**
   * 处理模糊搜索（带防抖）
   *
   * 根据最佳实践：
   * 1. 使用防抖（300ms）来优化性能，避免频繁请求
   * 2. 搜索关键词存储到 searchParamsRef 中，作为 keyword 参数传递给后端
   * 3. 支持清除搜索，清除时重新加载数据
   */
  const handleFuzzySearch = (value: string) => {
    setFuzzySearchKeyword(value)

    // 清除之前的防抖定时器
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    // 设置防抖定时器（300ms）
    debounceTimerRef.current = setTimeout(() => {
      const trimmed = value.trim()
      // 合并 keyword，保留钉住/高级搜索中的其它条件（如 warehouseType）
      const next: Record<string, any> = { ...(searchParamsRef.current || {}) }
      if (trimmed) {
        next.keyword = trimmed
      } else {
        delete next.keyword
      }
      // 空对象表示「已主动清空」；勿写 undefined，否则 request 会回退到 ProForm 残留值
      searchParamsRef.current = Object.keys(next).length > 0 ? next : {}
      setPinnedSearchUiEpoch((e) => e + 1)
      if (listViewEnabledRef.current) {
        writeUniTableListView(listViewKeyRef.current, {
          current: 1,
          search: { ...searchParamsRef.current },
          searchLocked: true,
        })
      }

      // 必须回第一页并清 TanStack 缓存：仅 reload 会停在旧页导致「有数据却搜空」
      reloadAndRestWithTanstackCacheBust()
    }, 300)
  }

  /** 重置模糊关键词与表单筛选条件并刷新列表（与搜索条「重置」一致） */
  const handleSearchReset = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    setFuzzySearchKeyword('')
    const seed =
      typeof searchResetSeed === 'function' ? searchResetSeed() : searchResetSeed
    // 必须用 {} 而非 undefined：undefined 会让 request 回退 getFieldsValue()，
    // 钉住 Tab 看似未选中，但 lifecycle_stage/日期等仍随表单残留筛成空表。
    searchParamsRef.current =
      seed && Object.keys(seed).length > 0 ? { ...seed } : {}
    setPinnedSearchUiEpoch((e) => e + 1)
    if (listViewEnabledRef.current) {
      writeUniTableListView(listViewKeyRef.current, {
        current: 1,
        search: { ...(searchParamsRef.current || {}) },
        searchLocked: true,
      })
    }
    try {
      formRef.current?.resetFields?.()
    } catch {
      /* ignore */
    }
    onSearchReset?.()
    reloadAndRestWithTanstackCacheBust()
  }, [onSearchReset, reloadAndRestWithTanstackCacheBust, searchResetSeed])

  /**
   * 组件卸载：清搜索/loading 防抖；列/视图偏好防抖改为立即 flush，禁止丢弃未上传的账号偏好
   */
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
      if (loadingDelayTimerRef.current) {
        clearTimeout(loadingDelayTimerRef.current)
      }
      if (columnsSyncDebounceRef.current) {
        clearTimeout(columnsSyncDebounceRef.current)
        columnsSyncDebounceRef.current = null
      }
      if (columnWidthSyncDebounceRef.current) {
        clearTimeout(columnWidthSyncDebounceRef.current)
        columnWidthSyncDebounceRef.current = null
      }
      flushPendingColumnsSyncRef.current()
      const pendingColumnWidths = pendingColumnWidthSyncRef.current
      pendingColumnWidthSyncRef.current = null
      if (pendingColumnWidths) {
        useUserPreferenceStore
          .getState()
          .syncTablePreference(pendingColumnWidths.tableId, {
            [pendingColumnWidths.field]: pendingColumnWidths.widths,
          })
          .catch(() => {})
      }
      const pendingColumns = pendingColumnsSyncRef.current
      pendingColumnsSyncRef.current = null
      if (pendingColumns) {
        useUserPreferenceStore
          .getState()
          .syncTablePreference(pendingColumns.tableId, {
            [pendingColumns.field]: pendingColumns.columns,
          })
          .catch((err) => {
            console.error('[UniTable] flush column preference on unmount failed', err)
          })
      }
      if (viewTypeSyncDebounceRef.current) {
        clearTimeout(viewTypeSyncDebounceRef.current)
        viewTypeSyncDebounceRef.current = null
      }
      const pendingView = pendingViewTypeSyncRef.current
      pendingViewTypeSyncRef.current = null
      if (pendingView) {
        useUserPreferenceStore
          .getState()
          .updatePreferences({
            [uniTableViewTypePreferencePath(pendingView.tableId)]: pendingView.viewType,
          })
          .catch((err) => {
            console.error('[UniTable] flush viewType preference on unmount failed', err)
          })
      }
    }
  }, [])

  /**
   * 同步 ProTable 原生 action 到页面 ref，并对 reload / reloadAndRest 包一层 TanStack 强刷新。
   */
  React.useLayoutEffect(() => {
    const inner = nativeTableActionRef.current
    if (!inner) {
      outwardActionRef.current = undefined as any
      return
    }
    outwardActionRef.current = {
      ...inner,
      reload: (...args: any[]) => reloadWithTanstackCacheBust(...args),
      reloadAndRest: (...args: any[]) => reloadAndRestWithTanstackCacheBust(...args),
      resetSearch: () => handleSearchReset(),
      clearSelected: () => clearAllRowSelection(),
    } as ActionType
  }, [outwardActionRef, reloadWithTanstackCacheBust, reloadAndRestWithTanstackCacheBust, handleSearchReset, clearAllRowSelection])

  /**
   * 表格数据请求（核心性能路径）
   *
   * 设计原则（与 TanStack Query 原生模型对齐）：
   * 1. 缓存命中（fresh）→ 同步从 `queryClient.getQueryData` 取值；不发起网络请求。
   * 2. 缓存命中（stale）+ `staleWhileRevalidate` → 立刻返回旧数据；后台用 `fetchQuery`
   *    revalidate；TanStack 默认开启 `structuralSharing`，结果与旧数据「内容相同」时
   *    返回同一引用，因此用 `===` 判断是否需要 `reload`，避免无变更时多余渲染。
   * 3. 缓存未命中 / 已禁用 SWR → `fetchQuery` 发起请求；`fetchQuery` 内部按 queryKey
   *    去重并发，相同 key 的并发请求只会触发一次网络往返。
   * 4. `prefetchNextPage`：成功拿到当前页后，推迟到浏览器空闲，再用与「下一页正常请求一致」的 key
   *    预取下一页（拼音前端过滤场景跳过，避免缓存与展示不一致）。
   * 5. 竞态：`requestSeqRef` 单调自增，仅最新一次请求允许写状态 / 触发 reload。
   * 6. `useCallback` 依赖仅 `[queryClient]`，永远稳定 —— 所有「会变」的运行期值都从
   *    `requestRuntimeRef.current` 读取，避免父组件重渲染时回调身份抖动。
   */
  const handleRequest = useCallback(async (
    params: any,
    sort: Record<string, 'ascend' | 'descend' | null>,
    filter: Record<string, React.ReactText[] | null>
  ) => {
    const seq = ++requestSeqRef.current
    // 新的列表请求到来：放弃上一次尚未执行的空闲预取
    idlePrefetchCancelRef.current?.()
    idlePrefetchCancelRef.current = null
    setRequestInFlight(true)
    const {
      showLoading: liveShowLoading,
      loadingDelay: liveLoadingDelay,
      defaultPageSize: liveDefaultPageSize,
      columnsForPinyinSearch: livePinyinCols,
      resolvedTanstackQuery: tq,
      skipFuzzyPinyinClientFilter: liveSkipFuzzyPinyinClientFilter,
    } = requestRuntimeRef.current

    if (liveShowLoading && liveLoadingDelay > 0) {
      isLoadingRef.current = true
      if (loadingDelayTimerRef.current) {
        clearTimeout(loadingDelayTimerRef.current)
      }
      loadingDelayTimerRef.current = setTimeout(() => {
        loadingDelayTimerRef.current = null
        if (isLoadingRef.current) {
          setShowDelayedLoading(true)
        }
      }, liveLoadingDelay)
    }

    /**
     * 取搜索表单值：
     * - `{}`：主动清空（重置/清关键词），禁止回退 ProForm，避免残留筛条件
     * - `undefined`：尚未提交过筛选，可回退 ProForm（首屏/仅表单搜索）
     * - 其它对象：钉住/高级搜索/模糊词已提交的条件
     */
    const formValues = formRef.current?.getFieldsValue() || {}
    const searchFormValues =
      searchParamsRef.current !== undefined ? searchParamsRef.current : formValues

    const keywordForPrefetch = pickListSearchKeyword(searchFormValues)
    const skipPrefetchForPinyin = !!(
      keywordForPrefetch &&
      isPinyinKeyword(keywordForPrefetch) &&
      !liveSkipFuzzyPinyinClientFilter
    )

    try {
      const reqPageSize = params.pageSize ?? liveDefaultPageSize
      setCurrentPageSize((prev) => (prev === reqPageSize ? prev : reqPageSize))

      const runRequest = (meta: UniTableRequestMeta = { purpose: 'display' }) => {
        if (typeof requestRef.current === 'function') {
          return requestRef.current(params, sort, filter, searchFormValues, meta)
        }
        const rows = staticDataSourceRef.current ?? []
        const current = Number(params?.current ?? 1)
        const fallbackPageSize = rows.length > 0 ? rows.length : liveDefaultPageSize
        const pageSize = Number(params?.pageSize ?? fallbackPageSize)
        const start = Math.max(0, (current - 1) * pageSize)
        return Promise.resolve({
          data: rows.slice(start, start + pageSize),
          success: true,
          total: rows.length,
        })
      }
      let result: Awaited<ReturnType<typeof runRequest>>
      const forceFresh = forceFreshNextRequestRef.current
      if (forceFresh) {
        forceFreshNextRequestRef.current = false
      }

      if (tq?.queryKeyPrefix && tq.queryKeyPrefix.length > 0) {
        const pageSize = reqPageSize
        const current = params.current ?? 1
        const staleTimeMs = tq.staleTime ?? 0
        const gcTimeMs = tq.gcTime ?? 300_000
        const paramsKey = stableJsonForQueryKey(params)
        const sortKey = stableJsonForQueryKey(sort)
        const filterKey = stableJsonForQueryKey(filter)
        const searchKey = stableJsonForQueryKey(searchFormValues ?? {})
        const fullQueryKey = [
          'uniTable',
          ...tq.queryKeyPrefix,
          paramsKey,
          sortKey,
          filterKey,
          searchKey,
        ] as const

        const fetchOpts = {
          queryKey: [...fullQueryKey],
          queryFn: runRequest,
          staleTime: staleTimeMs,
          gcTime: gcTimeMs,
        } as const

        if (forceFresh) {
          result = await queryClient.fetchQuery({
            ...fetchOpts,
            staleTime: 0,
          })
        } else if (tq.staleWhileRevalidate) {
          const cached = queryClient.getQueryData(fullQueryKey) as
            | Awaited<ReturnType<typeof runRequest>>
            | undefined
          const state = queryClient.getQueryState(fullQueryKey)
          const updatedAt = state?.dataUpdatedAt ?? 0
          const cacheStale =
            !cached || state?.isInvalidated === true || Date.now() - updatedAt > staleTimeMs
          if (cached != null && cacheStale) {
            void queryClient
              .fetchQuery({ ...fetchOpts, staleTime: 0 })
              .then((fresh) => {
                if (requestSeqRef.current !== seq) return
                if (fresh === cached) return
                lastCommittedRequestResultRef.current = fresh
                if (fresh.data) {
                  setTableData(fresh.data)
                  onTableDataChangeRef.current?.(fresh.data as T[])
                }
                nativeTableActionRef.current?.reload?.()
              })
              .catch(() => {
                /* 失败由全局错误处理；旧数据继续展示 */
              })
            result = cached
          } else {
            result = await queryClient.fetchQuery(fetchOpts)
          }
        } else {
          result = await queryClient.fetchQuery(fetchOpts)
        }

        if (
          tq.prefetchNextPage &&
          !skipPrefetchForPinyin &&
          result &&
          typeof result.total === 'number' &&
          Number.isFinite(result.total) &&
          current * pageSize < result.total
        ) {
          const nextCurrent = current + 1
          const nextParams = { ...params, current: nextCurrent, pageSize }
          const nextKey = [
            'uniTable',
            ...tq.queryKeyPrefix,
            stableJsonForQueryKey(nextParams),
            sortKey,
            filterKey,
            searchKey,
          ] as const
          // 推迟到浏览器空闲再预取：首屏请求与首屏渲染期间不与当前页争抢后端和主线程。
          // 期间发起了新的列表请求（翻页 / 改筛选）或组件已卸载，则放弃这一次。
          // prefetchQuery 会按 queryKey 去重；若已在飞行或缓存仍 fresh，则直接返回。
          // purpose=prefetch：不触发 onTableDataChange；页面 request 内禁止写当前页行缓存。
          const runPrefetch = () => {
            idlePrefetchCancelRef.current = null
            if (requestSeqRef.current !== seq) return
            void queryClient.prefetchQuery({
              queryKey: [...nextKey],
              queryFn: () =>
                requestRef.current(nextParams, sort, filter, searchFormValues, {
                  purpose: 'prefetch',
                }),
              staleTime: staleTimeMs,
              gcTime: gcTimeMs,
            }).catch(swallowRequestCancellation)
          }
          idlePrefetchCancelRef.current = runWhenIdle(runPrefetch, { timeout: 3000, fallbackDelay: 1200 })
        }
      } else {
        result = await runRequest()
      }

      // 请求方掌握完整数据集；不能用当前页过滤结果覆盖服务端搜索及总数。
      const keyword = pickListSearchKeyword(searchFormValues)
      if (
        typeof requestRef.current !== 'function' &&
        !liveSkipFuzzyPinyinClientFilter &&
        keyword &&
        isPinyinKeyword(keyword) &&
        result.data &&
        Array.isArray(result.data)
      ) {
        // 避免改写 TanStack 缓存中的对象引用
        const keywordLower = keyword.toLowerCase()
        const keywordUpper = keyword.toUpperCase()

        const compactToken = (s: string) => s.toLowerCase().replace(/[\s\-_]+/g, '')
        const keywordCompact = compactToken(keyword)

        const filteredDataPromises = result.data.map(async (record: any) => {
          for (const column of livePinyinCols) {
            if (!column.dataIndex) continue
            const getFieldValue = (obj: any, path: string | string[] | number): any => {
              if (Array.isArray(path)) {
                return path.reduce((acc, key) => acc?.[key], obj)
              }
              if (typeof path === 'number') return obj?.[path]
              const keys = String(path).split('.')
              return keys.reduce((acc, key) => acc?.[key], obj)
            }
            const fieldValue = getFieldValue(record, column.dataIndex as string | string[] | number)
            if (!fieldValue) continue
            const valueStr = String(fieldValue)
            if (valueStr.toLowerCase().includes(keywordLower)) return record
            // 编码忽略分隔符：LBXGW 可命中 LBX-GW-GW0001（避免拼音二次过滤误杀）
            if (keywordCompact && compactToken(valueStr).includes(keywordCompact)) return record
            const pinyinMatch = await matchPinyinInitialsAsync(valueStr, keywordUpper)
            if (pinyinMatch) return record
          }
          return null
        })

        const filteredResults = await Promise.all(filteredDataPromises)
        const filteredData = filteredResults.filter((item) => item !== null)
        result = {
          ...result,
          data: filteredData,
          ...(result.total !== undefined ? { total: filteredData.length } : {}),
        }
      }

      if (
        systemListSortEnabledRef.current
        && result?.data
        && Array.isArray(result.data)
        && readActiveProTableSort(sort)
      ) {
        const pageRows = result.data as any[]
        const total = Number(result.total ?? pageRows.length)
        const pageSize = Number(params?.pageSize ?? pageRows.length) || pageRows.length
        const current = Number(params?.current ?? 1) || 1
        const canLoadAll =
          !rowsAreTree(pageRows)
          && total > pageRows.length
          && total <= SYSTEM_LIST_FULL_SORT_MAX
          && typeof requestRef.current === 'function'
        if (canLoadAll) {
          const full = await requestRef.current(
            { ...params, current: 1, pageSize: total },
            sort,
            filter,
            searchFormValues,
            { purpose: 'display' },
          )
          const fullRows = Array.isArray(full?.data) ? full.data : []
          if (fullRows.length >= total) {
            const sortedAll = sortUniTableRows(fullRows, sort)
            const start = Math.max(0, (current - 1) * pageSize)
            result = {
              ...result,
              data: sortedAll.slice(start, start + pageSize),
              total: full?.total ?? total,
            }
          } else {
            result = { ...result, data: sortUniTableRows(pageRows, sort) }
          }
        } else {
          result = { ...result, data: sortUniTableRows(pageRows, sort) }
        }
      }

      // 竞态：仅最新 seq 可写 state；旧请求不得把「空表」成功结果交给 ProTable。
      // 有已提交结果则回声，避免闪空；否则回退本次 result（与注释一致），禁止伪造 total=0。
      if (requestSeqRef.current !== seq) {
        return lastCommittedRequestResultRef.current ?? result
      }

      // 仅在数据引用变化时 setState（forceFresh 或 TanStack 结构共享豁免）
      if (result.data) {
        setTableData((prev) => {
          if (forceFresh) return result.data
          return prev === result.data ? prev : result.data
        })
        onTableDataChangeRef.current?.(result.data as T[])
      }

      lastCommittedRequestResultRef.current = result

      const requestedPage = Number(params?.current) || 1
      const requestedPageSize = Number(params?.pageSize) || 0
      const reportedTotal = Number(result?.total)
      let pageToRemember = requestedPage
      if (
        result?.success !== false
        && Number.isFinite(reportedTotal)
        && reportedTotal >= 0
        && requestedPageSize > 0
      ) {
        const lastPage = Math.max(1, Math.ceil(reportedTotal / requestedPageSize) || 1)
        if (requestedPage > lastPage) {
          pageToRemember = lastPage
          nativeTableActionRef.current?.setPageInfo?.({ current: lastPage })
        }
      }
      if (
        listViewEnabledRef.current
        && listSearchSnapshotStillCurrent(searchFormValues, searchParamsRef.current)
      ) {
        writeUniTableListView(listViewKeyRef.current, {
          current: pageToRemember,
          search: searchParamsRef.current !== undefined ? { ...searchFormValues } : undefined,
          searchLocked: searchParamsRef.current !== undefined,
        })
      }

      return result
    } catch (error) {
      if (isRequestCancellation(error)) {
        // 取消时禁止伪造空表；无已提交结果则继续抛出，让 ProTable 丢弃本代请求。
        if (lastCommittedRequestResultRef.current) {
          return lastCommittedRequestResultRef.current
        }
        throw error
      }
      throw error
    } finally {
      if (requestSeqRef.current === seq) {
        setRequestInFlight(false)
      }
      if (liveShowLoading && liveLoadingDelay > 0 && requestSeqRef.current === seq) {
        isLoadingRef.current = false
        if (loadingDelayTimerRef.current) {
          clearTimeout(loadingDelayTimerRef.current)
          loadingDelayTimerRef.current = null
        }
        setShowDelayedLoading(false)
      }
    }
  }, [queryClient])

  const mergedToolbarOptions = (restProps.options || (restProps.toolbar as any)?.options || {}) as any

  /**
   * 处理视图类型切换；非 help 视图写入用户偏好（LS + 服务端）
   */
  const handleViewTypeChange = (viewType: string) => {
    setCurrentViewType(viewType)
    if (onViewTypeChange) {
      onViewTypeChange(viewType)
    }
    if (!persistViewType || !viewTypePersistenceId || viewType === UNI_TABLE_VIEW_TYPE_HELP) return
    writePersistedUniTableViewType(viewTypePersistenceId, viewType)
    pendingViewTypeSyncRef.current = { tableId: viewTypePersistenceId, viewType }
    if (viewTypeSyncDebounceRef.current) clearTimeout(viewTypeSyncDebounceRef.current)
    viewTypeSyncDebounceRef.current = setTimeout(() => {
      viewTypeSyncDebounceRef.current = null
      const pending = pendingViewTypeSyncRef.current
      pendingViewTypeSyncRef.current = null
      if (!pending) return
      updatePreferences({
        [uniTableViewTypePreferencePath(pending.tableId)]: pending.viewType,
      }).catch((err) => {
        console.error('[UniTable] sync viewType preference failed', err)
      })
    }, 400)
  }

  /** 3.1 左侧功能按钮区：`headerTitle` 内容（含 uni-batch、下推类按钮约定落此区）。 */
  const buildLeftActions = () => {
    const actions: ReactNode[] = []

    // 如果提供了自定义 headerActions，直接使用
    if (headerActions) {
      return (
        <UniTableListToolbarLeftActions
          items={flattenToolbarActionItems(headerActions)}
          isMobile={isMobile}
          rightReservePx={toolbarRightReservePx}
        />
      )
    }

    if (toolBarActionsBeforeCreate.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsBeforeCreate, 'uni-tb-before'))
    }

    // 新建按钮，带 Alt+N 快捷键提示
    if (gatedShowCreateButton && onCreate) {
      actions.push(
        <Button key="create" type="primary" icon={<PlusOutlined />} onClick={onCreate} size={toolBarButtonSize}>
          {withSingleNewShortcutHint(createButtonText ?? t('common.create'))}
        </Button>
      )
    }

    if (toolBarActionsAfterCreate.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsAfterCreate, 'uni-tb-after-create'))
    }

    // ProTable `toolBarRender`：在 UniTable 中仅用于向左侧注入节点（非右侧工具栏）
    if (restProps.toolBarRender) {
      const mockAction = {
        reload: reloadWithTanstackCacheBust,
        reloadAndRest: reloadAndRestWithTanstackCacheBust,
      } as any
      const mockSelectedRowKeys = selectedRowKeys as any
      const userResult = restProps.toolBarRender(mockAction, {
        selectedRowKeys: mockSelectedRowKeys,
      })

      if (Array.isArray(userResult)) {
        actions.push(...withToolbarItemKeys(userResult, 'uni-tb-render'))
      } else if (userResult) {
        actions.push(...withToolbarItemKeys([userResult], 'uni-tb-render'))
      }
    }

    // 合并 toolBarActions（兼容历史用法，与 toolBarRender 等效）
    if (toolBarActions.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActions, 'uni-tb-actions'))
    }

    // 提交 / 审核（自有状态机单据的功能区审核按钮；顺序：新建 → … → 提交 → 审核 → 删除）
    if (docAuditSelectionEnabled) {
      actions.push(
        <UniDocAuditSubmitButton
          key="doc-audit-submit"
          config={docAudit!}
          selectedRowKeys={selectedRowKeys}
          selectedRows={docAuditSelectedRows}
          onSuccess={handleDocAuditSuccess}
          toolBarButtonSize={toolBarButtonSize}
        />,
        <UniDocAuditMenuButton
          key="doc-audit-audit"
          config={docAudit!}
          selectedRowKeys={selectedRowKeys}
          selectedRows={docAuditSelectedRows}
          onSuccess={handleDocAuditSuccess}
          toolBarButtonSize={toolBarButtonSize}
        />,
      )
    }

    // 删除（uni-batch；工具栏文案统一「删除」，禁止「批量删除」）
    if (gatedShowDeleteButton && onDelete) {
      actions.push(
        <UniBatchDeleteButton
          key="delete"
          selectedRowKeys={selectedRowKeys}
          onConfirm={handleBatchDeleteConfirm}
          toolBarButtonSize={toolBarButtonSize}
          buttonText={deleteButtonText ?? t('common.delete')}
          confirmTitle={deleteConfirmTitle}
          confirmDescription={deleteConfirmDescription}
          disabled={deleteButtonDisabled}
        />
      )
    }

    if (toolBarActionsSubmit.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsSubmit, 'uni-tb-submit'))
    }

    if (toolBarActionsAudit.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsAudit, 'uni-tb-audit'))
    }

    if (toolBarActionsAfterDelete.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsAfterDelete, 'uni-tb-after-delete'))
    }

    if (toolBarActionsAfterBatch.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsAfterBatch, 'uni-tb-after-batch'))
    }

    // 修改按钮（需要选中一行）
    if (gatedShowEditButton && onEdit) {
      actions.push(
        <Button
          key="edit"
          icon={<EditOutlined />}
          size={toolBarButtonSize}
          onClick={() => {
            if (selectedRowKeys.length === 1) {
              onEdit(selectedRowKeys)
            }
          }}
          disabled={selectedRowKeys.length !== 1}
        >
          {t('common.edit')}
        </Button>
      )
    }

    if (onDetail && permissionGates.canRead) {
      actions.push(
        <Button
          key="detail"
          icon={<EyeOutlined />}
          size={toolBarButtonSize}
          onClick={() => {
            if (selectedRowKeys.length === 1) {
              void onDetail(selectedRowKeys)
            }
          }}
          disabled={selectedRowKeys.length !== 1}
        >
          {detailButtonText ?? t('common.detail')}
        </Button>
      )
    }

    if (toolBarActionsEnd.length > 0) {
      actions.push(...withToolbarItemKeys(toolBarActionsEnd, 'uni-tb-end'))
    }

    return actions.length > 0 ? (
      <UniTableListToolbarLeftActions
        items={actions}
        isMobile={isMobile}
        rightReservePx={toolbarRightReservePx}
      />
    ) : undefined
  }

  /** 3.2 右侧：打印 → uni-import → uni-export → uni-sync → 指标卡 → 数据集（可选）；表格设定见 `memoizedOptions` */
  const buildRightActions = (iconOnly = false, menuOnly = false) => {
    const showIconOnly = menuOnly ? false : iconOnly
    const rightButtons: ReactNode[] = []

    if (showPrintButton && onPrint) {
      const printLabel = printButtonText ?? t('common.print')
      const printBtn = (
        <Button
          size={toolBarButtonSize}
          icon={<PrinterOutlined />}
          disabled={selectedRowKeys.length !== 1 || printButtonDisabled}
          onClick={() => onPrint(selectedRowKeys, tableData)}
          aria-label={printLabel}
        >
          {showIconOnly ? null : printLabel}
        </Button>
      )
      rightButtons.push(
        showIconOnly ? (
          <Tooltip key="print" title={printLabel}>
            {printBtn}
          </Tooltip>
        ) : (
          <React.Fragment key="print">{printBtn}</React.Fragment>
        ),
      )
    }

    const beforeExportActions = withToolbarItemKeys(
      rightToolBarActionsBeforeExport,
      'right-before-export',
    )
    if (beforeExportActions.length > 0) {
      rightButtons.push(...beforeExportActions)
    }

    if (gatedShowImportButton && onImport && importTemplateReady) {
      rightButtons.push(
        <UniImportToolbarButton
          key="import"
          size={toolBarButtonSize}
          iconOnly={showIconOnly}
          onOpen={() => setImportModalVisible(true)}
        />
      )
    }

    if (gatedShowExportButton && onExport) {
      rightButtons.push(
        <UniExportMenuButton<T>
          key="export"
          size={toolBarButtonSize}
          iconOnly={showIconOnly}
          buttonText={exportButtonText}
          datasets={exportDatasets}
          onExport={onExport}
          selectedRowKeys={selectedRowKeys}
          tableData={tableData}
        />
      )
    }

    if (showSyncButton && onSync) {
      const syncButton = (
        <UniSyncButton
          key="sync"
          size={toolBarButtonSize}
          iconOnly={showIconOnly}
          onSync={onSync}
          buttonText={syncButtonText}
        />
      )
      if (typeof syncToolbarExtra === 'function') {
        rightButtons.push(
          <React.Fragment key="sync-wrapped">{syncToolbarExtra(syncButton)}</React.Fragment>,
        )
      } else {
        if (syncToolbarExtra) {
          rightButtons.push(
            <React.Fragment key="sync-extra">{syncToolbarExtra}</React.Fragment>,
          )
        }
        rightButtons.push(syncButton)
      }
    }

    if (statCardsCtx?.enabled) {
      const statCardsLabel = t('components.uniTable.statCards')
      const statCardsHint = t(
        statCardsCtx.visible
          ? 'components.uniTable.hideStatCards'
          : 'components.uniTable.showStatCards',
      )
      const statCardsBtn = (
        <Button
          size={toolBarButtonSize}
          type={statCardsCtx.visible ? 'primary' : 'default'}
          icon={<PieChartOutlined />}
          onClick={statCardsCtx.toggle}
          aria-label={statCardsHint}
          aria-pressed={statCardsCtx.visible}
        >
          {showIconOnly ? null : statCardsLabel}
        </Button>
      )
      rightButtons.push(
        showIconOnly ? (
          <Tooltip key="stat-cards" title={statCardsHint}>
            {statCardsBtn}
          </Tooltip>
        ) : (
          <React.Fragment key="stat-cards">{statCardsBtn}</React.Fragment>
        ),
      )
    }

    if (showDatasetConfigButton && onDatasetConfig) {
      const datasetLabel = datasetConfigButtonText ?? t('components.uniTable.datasetConfig')
      const datasetBtn = (
        <Button
          key="dataset-config"
          type="default"
          size={toolBarButtonSize}
          icon={<TableOutlined />}
          onClick={() => onDatasetConfig()}
          aria-label={datasetLabel}
        >
          {showIconOnly ? null : datasetLabel}
        </Button>
      )
      rightButtons.push(
        showIconOnly ? (
          <Tooltip key="dataset-config" title={datasetLabel}>
            {datasetBtn}
          </Tooltip>
        ) : (
          datasetBtn
        ),
      )
    }

    if (rightButtons.length === 0) return undefined

    return (
      <UniTableListToolbarRightActions menuOnly={menuOnly} iconOnly={showIconOnly}>
        {rightButtons}
      </UniTableListToolbarRightActions>
    )
  }

  const buildHeaderActions = () => {
    return buildLeftActions()
  }

  /** 选中行变化时需重算左侧工具栏（下推/编辑等依赖 selectedRowKeys） */
  const memoizedHeaderActions = React.useMemo(
    () => buildHeaderActions() || undefined,
    [
      selectedRowKeys,
      headerActions,
      toolBarActionsBeforeCreate,
      toolBarActionsAfterCreate,
      toolBarActionsSubmit,
      toolBarActionsAudit,
      toolBarActions,
      toolBarActionsAfterDelete,
      toolBarActionsAfterBatch,
      toolBarActionsEnd,
      gatedShowCreateButton,
      gatedShowDeleteButton,
      deleteButtonDisabled,
      // docAudit 多为页面内联对象，不按引用进依赖：选中行或数据变化时按钮已随之重建
      docAuditSelectionEnabled,
      docAuditSelectedRows,
      handleDocAuditSuccess,
      toolBarButtonSize,
      gatedShowEditButton,
      permissionGates.canRead,
      restProps.toolBarRender,
      isMobile,
      toolbarRightReservePx,
    ],
  )

  /**
   * 处理行选择变化（与 ProTable `rowSelection.selectedRowKeys` 受控联动，保证点行勾选与勾选列一致）
   */
  const handleRowSelectionChange = useCallback(
    (keys: React.Key[]) => {
      // 按内容去重：ProTable clearSelected 总会 onChange([])，空选时不能再回写父级新 [] 引用
      if (areRowKeysEqual(selectedRowKeysRef.current, keys)) {
        return
      }
      setInternalSelectedRowKeys(keys)
      onRowSelectionChange?.(keys)
    },
    [onRowSelectionChange],
  )

  const handleToolbarReload = useCallback(() => {
    const customReload = mergedToolbarOptions.reload
    if (typeof customReload === 'function') {
      customReload()
    }
    void reloadWithTanstackCacheBust()
    // 与平台看板刷新一致：点击即给出成功反馈（不等待请求完成）
    notifyDataRefreshed()
  }, [mergedToolbarOptions.reload, reloadWithTanstackCacheBust])

  const memoizedOptions = React.useMemo(() => {
    const { setting: pageSettingProp, ...restToolbarOptions } = mergedToolbarOptions
    const pageSetting =
      pageSettingProp && typeof pageSettingProp === 'object' ? (pageSettingProp as Record<string, unknown>) : {}
    const { extra: pageSettingExtra, ...pageSettingRest } = pageSetting
    return {
      setting: {
        listsHeight: 360,
        checkedReset: false,
        ...pageSettingRest,
        settingIcon: uniTableSettingIcon,
        /** 自定义功能在「列展示」之上，标题与操作同一行，偏好开关下一行 */
        extra: (
          <div className="uni-table-column-setting-custom-block">
            <div className="uni-table-column-setting-custom-head">
              <div className="uni-table-column-setting-custom-title">
                {t('components.uniTable.columnSettingCustom')}
              </div>
              <div className="uni-table-column-setting-custom-actions">
                {tableId ? <TableColumnMeasureButton onMeasure={handleMeasureColumnWidths} /> : null}
                <TableColumnResetButton onResetResizable={handleColumnReset} />
              </div>
            </div>
            <div className="uni-table-column-setting-custom-prefs">
              <TableZebraStripeSwitch checked={zebraStripeEnabled} onChange={handleZebraStripeChange} />
              {pageSettingExtra as React.ReactNode}
            </div>
          </div>
        ),
      },
      ...restToolbarOptions,
      reloadIcon: uniTableReloadIcon,
      density: false,
      /** 工具栏展示全屏；须写在页面 options 之后，库内合并会先把 fullScreen 盖成 false */
      fullScreen: true,
      reload: handleToolbarReload,
    }
  }, [
    mergedToolbarOptions,
    handleColumnReset,
    handleMeasureColumnWidths,
    handleToolbarReload,
    zebraStripeEnabled,
    handleZebraStripeChange,
    tableId,
    t,
  ])

  const memoizedRightActions = !isMobile
    ? buildRightActions(dataActionIconOnly, dataActionMenuOnly)
    : undefined

  const memoizedToolbar = React.useMemo(() => ({
    actions: [
      ...(memoizedRightActions ? [memoizedRightActions] : []),
      ...(restProps.toolbar?.actions
        ? Array.isArray(restProps.toolbar.actions)
          ? restProps.toolbar.actions
          : [restProps.toolbar.actions]
        : []),
    ],
  }), [memoizedRightActions, restProps.toolbar?.actions])

  const normalizedUserRowSelection = React.useMemo(() => {
    const userRowSelection = (restProps as { rowSelection?: unknown }).rowSelection
    if (!userRowSelection || typeof userRowSelection !== 'object') {
      return userRowSelection as
        | ({
            columnWidth?: number
            fixed?: boolean | 'left' | 'right'
          } & Record<string, unknown>)
        | undefined
    }
    const rowSelectionObj = userRowSelection as {
      columnWidth?: number
      fixed?: boolean | 'left' | 'right'
    } & Record<string, unknown>
    if (rowSelectionObj.columnWidth != null) return rowSelectionObj
    return {
      ...rowSelectionObj,
      columnWidth: UNI_TABLE_SELECTION_COL_WIDTH,
    }
  }, [restProps])

  /** 有左固定列时勾选列一并固定（antd 原生契约）；调用方显式 fixed 优先。
   * 空表取消钉列：rc-table sticky 空态会吞掉中间表头，只剩左右固定列。 */
  const selectionFixedForNativePin = React.useMemo(() => {
    if (tableData.length === 0) return undefined
    const userFixed =
      normalizedUserRowSelection && typeof normalizedUserRowSelection === 'object'
        ? normalizedUserRowSelection.fixed
        : undefined
    if (userFixed !== undefined) return userFixed
    return hasUniTableFixedLeftColumns(effectiveTableColumns) ? true : undefined
  }, [normalizedUserRowSelection, effectiveTableColumns, tableData.length])

  const memoizedRowSelection = React.useMemo(
    () =>
      rowSelectionEnabled
        ? {
            ...(normalizedUserRowSelection && typeof normalizedUserRowSelection === 'object'
              ? normalizedUserRowSelection
              : {}),
            type: 'checkbox' as const,
            columnWidth:
              normalizedUserRowSelection &&
              typeof normalizedUserRowSelection === 'object' &&
              normalizedUserRowSelection.columnWidth != null
                ? normalizedUserRowSelection.columnWidth
                : UNI_TABLE_SELECTION_COL_WIDTH,
            selectedRowKeys,
            onChange: handleRowSelectionChange,
            ...(selectionFixedForNativePin !== undefined
              ? { fixed: selectionFixedForNativePin }
              : {}),
            ...(rowSelectionGetCheckboxProps
              ? { getCheckboxProps: rowSelectionGetCheckboxProps }
              : {}),
          }
        : normalizedUserRowSelection && typeof normalizedUserRowSelection === 'object'
          ? {
              ...normalizedUserRowSelection,
              ...(selectionFixedForNativePin !== undefined
                ? { fixed: selectionFixedForNativePin }
                : {}),
            }
          : normalizedUserRowSelection,
    [
      rowSelectionEnabled,
      normalizedUserRowSelection,
      selectedRowKeys,
      handleRowSelectionChange,
      rowSelectionGetCheckboxProps,
      selectionFixedForNativePin,
    ],
  )

  const memoizedEditable = React.useMemo(() => (
    enableRowEdit
      ? {
          type: 'multiple' as const,
          onSave: onRowEditSave as any,
          onDelete: onRowEditDelete as any,
        }
      : undefined
  ), [enableRowEdit, onRowEditSave, onRowEditDelete])

  const handleClearSelection = clearAllRowSelection

  const commitTablePageSize = useCallback((size: number) => {
    const next = readPositiveTablePageSize(size)
    if (next == null || next === currentPageSize) return
    userChangedPageSizeRef.current = true
    setCurrentPageSize(next)
    if (!tableId || pageSizeSyncRef.current === next) return
    pageSizeSyncRef.current = next
    syncTablePreference(tableId, { pageSize: next }).catch((err) => {
      if (pageSizeSyncRef.current === next) pageSizeSyncRef.current = undefined
      console.error('[UniTable] sync page size preference failed', err)
    })
  }, [currentPageSize, tableId, syncTablePreference])

  const memoizedPagination = React.useMemo(() => {
    if (restProps.pagination === false) return false

    const restPagination =
      restProps.pagination && typeof restProps.pagination === 'object'
        ? { ...(restProps.pagination as Record<string, unknown>) }
        : {}
    // 页面 pagination.defaultPageSize: 20 是历史分叉，会盖掉站点「表格默认每页条数」；忽略之。
    // 意图覆盖请用 UniTable 的 defaultPageSize prop。
    delete restPagination.defaultPageSize

    const restSizeChanger = restPagination.showSizeChanger
    const hasCustomPageSizeOptions =
      restSizeChanger != null &&
      typeof restSizeChanger === 'object' &&
      Array.isArray((restSizeChanger as { options?: unknown }).options)

    const restOnChange = restPagination.onChange as
      | ((page: number, size: number) => void)
      | undefined
    const restOnShowSizeChange = restPagination.onShowSizeChange as
      | ((page: number, size: number) => void)
      | undefined

    const rememberedPage = listViewEnabled ? readUniTableListView(listViewKey)?.current : undefined
    const callerControlsCurrent = restPagination.current != null

    return {
      showSizeChanger: true,
      ...(hasCustomPageSizeOptions ? {} : { pageSizeOptions: ['10', '20', '50', '100'] }),
      showQuickJumper: true,
      showTotal: (total: number, range: [number, number]) =>
        t('components.uniTable.paginationTotal', { total, start: range[0], end: range[1] }),
      ...restPagination,
      // 受控 pageSize：本表云端条数优先于站点默认；改条数写入 ui.tables[tableId].pageSize
      pageSize: currentPageSize,
      ...(!callerControlsCurrent && rememberedPage != null && rememberedPage > 1
        ? { defaultCurrent: rememberedPage }
        : {}),
      onChange: (page: number, size: number) => {
        commitTablePageSize(size)
        restOnChange?.(page, size)
      },
      onShowSizeChange: (page: number, size: number) => {
        commitTablePageSize(size)
        restOnShowSizeChange?.(page, size)
      },
    }
  }, [commitTablePageSize, currentPageSize, listViewEnabled, listViewKey, t, restProps.pagination])
  const effectiveTableAlertRender = (restProps as any).tableAlertRender ?? false
  const restTableVirtual = (restProps as any).virtual === true
  const restTableScrollY = (restProps as any).scroll?.y

  const scrollPolicyTableDataLength = React.useMemo(() => {
    if (!requestInFlight) return tableData.length
    return Math.min(tableData.length, displayedBodyRowCount)
  }, [requestInFlight, tableData.length, displayedBodyRowCount])

  const scrollPolicyInput = React.useMemo(
    () => ({
      allowCustomScrollY,
      restTableScrollY,
      fillViewportBody,
      reportLayout,
      virtualized,
      restTableVirtual,
      tableDataLength: scrollPolicyTableDataLength,
      currentPageSize,
      requestInFlight,
    }),
    [
      allowCustomScrollY,
      restTableScrollY,
      fillViewportBody,
      reportLayout,
      virtualized,
      restTableVirtual,
      scrollPolicyTableDataLength,
      currentPageSize,
      requestInFlight,
    ],
  )

  /** 策略层 scroll.y（按行数）；未装满页默认 natural-height */
  const policyScrollYEnabled = React.useMemo(
    () => shouldEnableUniTableBodyScrollY(scrollPolicyInput),
    [scrollPolicyInput],
  )
  /** 实测表体超出视口时补开 scroll.y（多行单元格、树表展开等） */
  const [viewportScrollForced, setViewportScrollForced] = useState(false)
  const proTableBodyScrollYEnabled = reportLayout
    ? reportMeasuredScrollY != null
  : (policyScrollYEnabled || viewportScrollForced) &&
    !(requestInFlight && scrollPolicyTableDataLength === 0)
  /** 仅数据/分页/视图变化时允许关回 natural；列宽与 loading 重跑不得当关限高的理由 */
  const viewportRemeasureKey = `${currentViewType}|${currentPageSize}|${scrollPolicyTableDataLength}|${displayedBodyRowCount}`
  const viewportRemeasureKeyRef = React.useRef(viewportRemeasureKey)

  const isEmptyTable = tableData.length === 0
  /** 与 tbody 实测对齐：加载中 ProTable 已空而 tableData 未提交时仍按空表布局 */
  const isVisuallyEmptyTable = isEmptyTable || displayedBodyRowCount === 0
  const emptyTableHasFixedColumns =
    isVisuallyEmptyTable && hasUniTableFixedColumns(effectiveTableColumns)
  const tableHasRowSelection = rowSelectionEnabled || !!normalizedUserRowSelection
  const tableHasExpandable = Boolean(
    (restProps as { expandable?: { expandedRowRender?: unknown; rowExpandable?: unknown } })
      .expandable?.expandedRowRender,
  )

  const layoutBudgetWidth = React.useMemo(
    () => resolveUniTableLayoutBudgetWidth(containerLayoutWidth, containerRef.current),
    [containerLayoutWidth, columnStructureSig, showDelayedLoading, currentViewType],
  )

  const pinnedRemainderKeys = React.useMemo(
    () =>
      collectPinnedRemainderKeys(
        effectiveTableColumns as Record<string, unknown>[],
        effectiveUserColumnWidths,
      ),
    [effectiveTableColumns, effectiveUserColumnWidths],
  )

  const columnsForLayoutPlan = React.useMemo(() => {
    // 与 ProTable 实际绘制同一套 show：操作列始终显示；其它固定列可隐藏。
    // 宽度预算须与 lock 后 visibleState 一致，否则 scroll.x 不含操作列会画在视口外。
    const visibleState = lockCodeOwnedFixedInColumnsState(
      columnsStateValue,
      effectiveTableColumns,
    )
    const visible = effectiveTableColumns.filter((col: any, index: number) => {
      if (col.hideInTable) return false
      const stateKey = getProColumnStateKey(col, index)
      return visibleState[stateKey]?.show !== false
    })
    let withWidths = visible as Record<string, unknown>[]
    if (tableId && Object.keys(effectiveUserColumnWidths).length) {
      withWidths = applyUserColumnWidthOverrides(withWidths, effectiveUserColumnWidths)
    }
    // 余量列被钉住后退出 flex：Σ声明宽 < 视口的剩余此时才允许 filler 吸收（覆写后重挂）
    return attachUniTableFillerColumn(withWidths)
  }, [effectiveTableColumns, columnsStateValue, tableId, effectiveUserColumnWidths])

  const layoutPlan = React.useMemo(
    () =>
      resolveLayoutPlan({
        columns: columnsForLayoutPlan,
        containerWidth: layoutBudgetWidth,
        includeSelection: tableHasRowSelection,
        includeExpandable: tableHasExpandable,
        scrollYEnabled: proTableBodyScrollYEnabled,
        layoutWidthIsScrollHost: true,
      }),
    [
      columnsForLayoutPlan,
      layoutBudgetWidth,
      tableHasRowSelection,
      tableHasExpandable,
      proTableBodyScrollYEnabled,
    ],
  )

  const tableColumnsForRender = React.useMemo(() => {
    const widthByKey = new Map<string, { width?: unknown; minWidth?: unknown }>()
    for (const col of layoutPlan.columns) {
      const key = resolveRenderColumnKey(col)
      if (!key) continue
      widthByKey.set(key, { width: (col as any).width, minWidth: (col as any).minWidth })
    }
    const withWidths = effectiveTableColumns.map((col: any) => {
      const key = resolveRenderColumnKey(col)
      const patch = key ? widthByKey.get(key) : undefined
      if (!patch) return col
      return { ...col, width: patch.width, minWidth: patch.minWidth }
    })
    // 渲染列与布局计划同一 filler 契约：余量列被钉住时布局侧新挂 filler，这里同步补挂
    const withFiller = attachUniTableFillerColumn(withWidths, pinnedRemainderKeys)
    // 空表 + 固定列：取消 fixed，避免 sticky 分表导致中间表头被吞（半宽双栏空态尤甚）
    if (!isVisuallyEmptyTable || !hasUniTableFixedColumns(withFiller)) return withFiller
    return withFiller.map((col: any) => {
      if (!col || typeof col !== 'object') return col
      const fixed = col.fixed
      if (fixed == null || fixed === false) return col
      const { fixed: _omitFixed, ...rest } = col
      return rest
    })
  }, [
    effectiveTableColumns,
    layoutPlan.columns,
    isVisuallyEmptyTable,
    pinnedRemainderKeys,
  ])

  const {
    columns: proTableColumns,
    components: resizableHeaderComponents,
    resetColumns: resetResizableHeaderColumns,
  } = useUniTableAntdResizableHeader({
    enabled: Boolean(tableId),
    sourceColumns: tableColumnsForRender as Record<string, unknown>[],
    onResizeEndCommit: handleColumnWidthResizeEnd,
  })

  resetResizableHeaderRef.current = tableId ? resetResizableHeaderColumns : null

  const restUserTableComponents = (restProps as { components?: Record<string, unknown> }).components
  const mergedTableComponents = React.useMemo(() => {
    if (!tableId || !resizableHeaderComponents) return restUserTableComponents
    return {
      ...(restUserTableComponents ?? {}),
      header: {
        ...((restUserTableComponents as { header?: Record<string, unknown> })?.header ?? {}),
        ...resizableHeaderComponents.header,
      },
    }
  }, [tableId, restUserTableComponents, resizableHeaderComponents])

  const computedTableScrollX = layoutPlan.scrollX
  /**
   * 空表已取消钉列：仍用布局引擎 scroll.x。
   * 若压成视口宽，KeepWidth/主列会被挤扁，表头 nowrap 文案叠在一起（客户池等有右固定操作列的页尤甚）。
   * 空表允许真实横滚，优于假挤扁叠字。
   */
  const emptySafeTableScrollX = computedTableScrollX

  const rowClickSelectionEnabled =
    !disableRowClickSelection && tableHasRowSelection && !!memoizedRowSelection

  const userOnRowProp = (restProps as { onRow?: (record: T, index: number) => Record<string, unknown> }).onRow

  const getEffectiveSelectedRowKeys = useCallback((): React.Key[] => {
    const fromRowSelection = memoizedRowSelection?.selectedRowKeys
    if (Array.isArray(fromRowSelection)) return fromRowSelection as React.Key[]
    return selectedRowKeys
  }, [memoizedRowSelection, selectedRowKeys])

  const notifyRowSelectionChange = useCallback(
    (nextKeys: React.Key[]) => {
      const rsOnChange = memoizedRowSelection?.onChange as
        | ((keys: React.Key[], selectedRows: T[], info: { type: string }) => void)
        | undefined
      if (typeof rsOnChange === 'function') {
        rsOnChange(nextKeys, [], { type: 'multiple' })
        return
      }
      handleRowSelectionChange(nextKeys)
    },
    [memoizedRowSelection, handleRowSelectionChange],
  )

  const mergeOnRowWithRowClickSelection = useCallback(
    (record: T, index: number) => {
      const base =
        typeof userOnRowProp === 'function' ? userOnRowProp(record, index) ?? {} : {}
      if (!rowClickSelectionEnabled) return Object.keys(base).length > 0 ? base : undefined

      return {
        ...base,
        onClick: (e: React.MouseEvent<HTMLElement>) => {
          const el = e.target
          if (!(el instanceof Element)) return
          if (shouldIgnoreRowClickForSelection(el)) return

          ;(base as { onClick?: (ev: React.MouseEvent<HTMLElement>) => void }).onClick?.(e)
          if (e.defaultPrevented) return

          const recordKey =
            typeof rowKey === 'function'
              ? (rowKey as (r: T, i?: number) => React.Key)(record, index)
              : ((record as Record<string, unknown>)[rowKey as string] as React.Key)
          if (recordKey === undefined || recordKey === null) return

          if (rowSelectionGetCheckboxProps) {
            const p = rowSelectionGetCheckboxProps(record)
            if (p?.disabled) return
          }

          const key = recordKey as React.Key
          const currentKeys = getEffectiveSelectedRowKeys()
          const selectionType = memoizedRowSelection?.type === 'radio' ? 'radio' : 'checkbox'
          let next: React.Key[]
          if (selectionType === 'radio') {
            next = [key]
          } else {
            const has = currentKeys.includes(key)
            next = has ? currentKeys.filter((k) => k !== key) : [...currentKeys, key]
          }
          notifyRowSelectionChange(next)
        },
      }
    },
    [
      userOnRowProp,
      rowClickSelectionEnabled,
      rowKey,
      rowSelectionGetCheckboxProps,
      getEffectiveSelectedRowKeys,
      memoizedRowSelection?.type,
      notifyRowSelectionChange,
    ],
  )

  const listPageScrollY = React.useMemo(() => {
    if (fullscreenMeasuredScrollY != null) return fullscreenMeasuredScrollY
    if (!proTableBodyScrollYEnabled) return undefined
    if (reportLayout) return reportMeasuredScrollY
    if (fillViewportBody && fillViewportMeasuredScrollY != null) {
      return fillViewportMeasuredScrollY
    }
    const summaryExtraPx =
      tableSummaryProp != null && !reportLayout ? listFixedSummaryChromePx : 0
    const summaryScrollDeduction =
      summaryExtraPx > 0 ? ` - ${summaryExtraPx}px` : ''
    const offsetPx = statCardsCtx?.tableScrollOffsetPx
    if (offsetPx != null) {
      return getViewportHeightExpr(offsetPx + summaryExtraPx, { compensateHeaderInFullscreen: true })
    }
    return `calc(100vh - var(--uni-table-scroll-offset, ${LIST_PAGE_TABLE_SCROLL.DEFAULT_FALLBACK_OFFSET_PX}px)${summaryScrollDeduction} + (${LIST_PAGE_TABLE_SCROLL.HEADER_HEIGHT_PX}px - var(--header-height, ${LIST_PAGE_TABLE_SCROLL.HEADER_HEIGHT_PX}px)))`
  }, [
    fullscreenMeasuredScrollY,
    proTableBodyScrollYEnabled,
    reportLayout,
    reportMeasuredScrollY,
    fillViewportBody,
    fillViewportMeasuredScrollY,
    statCardsCtx?.tableScrollOffsetPx,
    tableSummaryProp,
    listFixedSummaryChromePx,
  ])

  useUniTableLayoutEffects({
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
    tableDataLength: tableData.length,
    scrollPolicyTableDataLength,
    setDisplayedBodyRowCount,
    setContainerLayoutWidth,
    setDataActionIconOnly,
    dataActionIconOnlyRef,
    labeledDataActionsWidthRef,
    setDataActionMenuOnly,
    iconOnlyDataActionsWidthRef,
    setToolbarRightReservePx,
    enableRowSelection: rowSelectionEnabled,
    selectedRowKeysLength: selectedRowKeys.length,
    isMobile,
    setSelectionAlertLayout,
  })

  /**
   * 操作列宽度实测：动作条是 max-content，量到的是内容固有宽度，不随列宽变化，
   * 所以「量 → 定宽 → 再量」不会自反馈。放在 useLayoutEffect 里，
   * 首帧的槽位预算在浏览器绘制前就被实测值替换，用户看不到跳变。
   */
  React.useLayoutEffect(() => {
    const root = containerRef.current
    if (!root) return

    const commit = (
      measured: Record<string, number>,
      setter: React.Dispatch<React.SetStateAction<Record<string, number>>>,
    ) => {
      if (Object.keys(measured).length === 0) return
      setter((prev) => {
        const changed = Object.keys(measured).some((k) => prev[k] !== measured[k])
        return changed ? { ...prev, ...measured } : prev
      })
    }

    const measure = () => {
      const operationWidths: Record<string, number> = {}
      root.querySelectorAll<HTMLElement>('td[data-uni-op-col]').forEach((cell) => {
        const colKey = cell.dataset.uniOpCol
        if (!colKey) return
        const strip = cell.querySelector<HTMLElement>(`.${ROW_ACTIONS_STRIP_CLASS}`)
        if (!strip) return
        // scrollWidth：单元格 overflow:hidden 时仍能拿到动作条固有宽（避免被列宽反压后量到收缩值）
        const contentPx = Math.max(strip.scrollWidth, strip.getBoundingClientRect().width)
        const width = resolveUniTableOperationWidthFromContent(contentPx)
        if (!(width > 0)) return
        operationWidths[colKey] = Math.max(operationWidths[colKey] ?? 0, width)
      })
      // 空表：清掉上一页实测，否则会一直占着三动作级宽
      if (tableData.length === 0) {
        setMeasuredOperationWidths((prev) => (Object.keys(prev).length === 0 ? prev : {}))
      } else {
        commit(operationWidths, setMeasuredOperationWidths)
      }

      const primaryFlexWidths: Record<string, number> = {}
      root.querySelectorAll<HTMLElement>('td[data-uni-flex-col]').forEach((cell) => {
        const colKey = cell.dataset.uniFlexCol
        if (!colKey) return
        const identity = cell.querySelector<HTMLElement>(`.${UNI_TABLE_STACKED_IDENTITY_CLASS}`)
        const markerGroup = cell.querySelector<HTMLElement>(`.${INLINE_MARKER_TAG_GROUP_CLASS}`)
        if (!identity && !markerGroup) return
        let requiredPx = 0
        if (identity) {
          const cellLeft = cell.getBoundingClientRect().left
          const visibleRight = identity.getBoundingClientRect().right - cellLeft
          // scrollWidth：省略号展示时仍保留全文固有宽，供 primaryFlex 列宽下界实测
          const intrinsicPx = identity.scrollWidth + Math.max(0, identity.getBoundingClientRect().left - cellLeft)
          requiredPx = Math.max(visibleRight, intrinsicPx)
        } else if (markerGroup) {
          // overflow:hidden 下 scrollWidth 仍为徽章组固有宽
          requiredPx =
            markerGroup.scrollWidth +
            Math.max(0, markerGroup.getBoundingClientRect().left - cell.getBoundingClientRect().left)
        }
        const width = resolveUniTablePrimaryFlexWidthFromContent(requiredPx)
        if (!(width > 0)) return
        primaryFlexWidths[colKey] = Math.max(primaryFlexWidths[colKey] ?? 0, width)
      })
      commit(primaryFlexWidths, setMeasuredPrimaryFlexWidths)
    }

    measure()
    // 不监听 tbody：列宽一变 tbody 就变，观察它会在首帧之后再改一版标题列宽。
    // 行数据与列结构变化已在依赖里，绘制前完成实测。
    // 同 viewport 实测：不可依赖 effectiveTableColumns（实测改宽会换新引用 → 同步死循环）
  }, [tableData, columnStructureSig, currentViewType, showDelayedLoading])

  React.useLayoutEffect(() => {
    const root = containerRef.current
    if (!root) return
    // 列宽 state 提交后的这一帧：测宽行已是最终 col 宽，固定列偏移仍是上一轮记录。
    // 绘制前写回，避免左右固定列在首帧之后再挪一次。
    syncFixedColumnStickyOffsets(root)
  }, [
    containerLayoutWidth,
    measuredOperationWidths,
    measuredPrimaryFlexWidths,
    tableData,
    columnStructureSig,
    currentViewType,
    showDelayedLoading,
    layoutPlan.mode,
  ])

  const showViewSwitcher = !isMobile && Boolean(viewTypes && viewTypes.length > 1)
  const showSearchToolbarRow =
    searchPlacement === 'searchRow'
      ? showFuzzySearch ||
        showAdvancedSearch ||
        Boolean(beforeSearchButtons) ||
        Boolean(afterSearchButtons) ||
        Boolean(betweenFuzzyAndAdvancedButtons) ||
        showViewSwitcher ||
        (isMobile && gatedShowCreateButton && onCreate)
      : showViewSwitcher || (isMobile && gatedShowCreateButton && onCreate)

  const isTableLikeView =
    currentViewType === 'table' ||
    currentViewType === 'detailTable' ||
    Boolean(tableViewTypes && tableViewTypes.includes(currentViewType))

  /** 卡片/帮助等非表格视图：ProTable 隐藏，需单独 bordered 容器包裹工具栏与内容 */
  const showAltViewBorderedShell = !embedded && !isMobile && !isTableLikeView

  const cardViewGridLayout = React.useMemo(() => {
    if (!cardViewConfig) return null
    const layout = cardViewConfig.layout ?? 'grid'
    const minCardWidth = Math.max(200, Number(cardViewConfig.minCardWidth) || 300)
    const hostWidth = resolveCardViewGridHostWidth(
      containerLayoutWidth,
      containerRef.current?.clientWidth ?? 0,
    )
    const desiredColumnCount =
      resolveCardViewColumnCountFromScreens(screens, cardViewConfig.columns) ??
      resolveCardViewColumnCount(hostWidth, cardViewConfig.columns)
    const widthForClamp = Math.max(
      hostWidth,
      typeof window !== 'undefined' ? Math.max(576, window.innerWidth - 280) : 0,
    )
    const columnCount =
      desiredColumnCount != null
        ? clampCardViewColumnCountToHost(widthForClamp, minCardWidth, desiredColumnCount)
        : undefined
    const gridStyle = buildCardViewGridStyle({ layout, minCardWidth, columnCount })
    const gridItemStyle: React.CSSProperties =
      layout === 'waterfall'
        ? { breakInside: 'avoid' as const, marginBottom: 16 }
        : {
            alignSelf: 'start',
            minHeight: 0,
            width: '100%',
            minWidth: minCardWidth,
            maxWidth: '100%',
            boxSizing: 'border-box',
          }
    return { layout, gridStyle, gridItemStyle, groupByField: cardViewConfig.groupByField }
  }, [cardViewConfig, containerLayoutWidth, currentViewType, screens])

  const effectiveToolbarButtonSize =
    toolBarButtonSize ?? (searchPlacement === 'toolbarLeft' ? 'small' : 'middle')

  const memoizedUniSearch = React.useMemo(
    () => (
      <UniSearch
        beforeSearch={beforeSearchButtons}
        betweenFuzzyAndAdvanced={
          betweenFuzzyAndAdvancedButtons || (isMobile && gatedShowCreateButton && onCreate) ? (
            <>
              {betweenFuzzyAndAdvancedButtons}
              {isMobile && gatedShowCreateButton && onCreate ? (
                <Button
                  key="mobile-create"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={onCreate}
                  size={effectiveToolbarButtonSize}
                  style={{ flexShrink: 0 }}
                >
                  {withSingleNewShortcutHint(createButtonText ?? t('common.create'))}
                </Button>
              ) : null}
            </>
          ) : null
        }
        showFuzzySearch={showFuzzySearch}
        fuzzyPlaceholder={fuzzySearchPlaceholder}
        fuzzyValue={fuzzySearchKeyword}
        onFuzzyChange={handleFuzzySearch}
        onFuzzyPressEnter={(v) => handleFuzzySearch(v)}
        onFuzzyFocus={warmupPinyinIfNeeded}
        showAdvancedSearch={showAdvancedSearch}
        advancedSearchTableProps={{
          columns: processedColumns,
          formRef: formRef as React.MutableRefObject<ProFormInstance>,
          actionRef: outwardActionRef as React.MutableRefObject<ActionType>,
          searchParamsRef,
          pinnedSearchUiEpoch,
          onSearchParamsApplied: () => setPinnedSearchUiEpoch((e) => e + 1),
          pinnedTabsField,
        }}
        afterSearch={afterSearchButtons}
        showReset={!isMobile && (showFuzzySearch || showAdvancedSearch)}
        onReset={handleSearchReset}
        isMobile={isMobile}
        toolBarButtonSize={effectiveToolbarButtonSize}
      />
    ),
    [
      afterSearchButtons,
      beforeSearchButtons,
      betweenFuzzyAndAdvancedButtons,
      createButtonText,
      effectiveToolbarButtonSize,
      formRef,
      fuzzySearchKeyword,
      fuzzySearchPlaceholder,
      gatedShowCreateButton,
      handleFuzzySearch,
      handleSearchReset,
      isMobile,
      onCreate,
      pinnedSearchUiEpoch,
      pinnedTabsField,
      processedColumns,
      searchParamsRef,
      outwardActionRef,
      showAdvancedSearch,
      showFuzzySearch,
      t,
      warmupPinyinIfNeeded,
    ],
  )

  const memoizedHeaderTitle = React.useMemo(() => {
    const leftActions = memoizedHeaderActions || headerTitle
    if (searchPlacement === 'toolbarLeft') {
      return (
        <div
          className="uni-table-toolbar-left"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'nowrap',
            minWidth: 0,
            width: '100%',
          }}
        >
          {memoizedUniSearch}
          {leftActions ? <div style={{ flexShrink: 0 }}>{leftActions}</div> : null}
        </div>
      )
    }
    return leftActions || undefined
  },     [headerTitle, memoizedHeaderActions, memoizedUniSearch, searchPlacement])

  const memoizedToolbarResolved = React.useMemo(() => {
    if (searchPlacement !== 'toolbarRight') {
      return memoizedToolbar
    }
    return {
      actions: [
        <div key="uni-search-toolbar-right" className="uni-search-toolbar-right-host">
          {memoizedUniSearch}
        </div>,
        ...(memoizedToolbar.actions ?? []),
      ],
    }
  }, [memoizedToolbar, memoizedUniSearch, searchPlacement])

  const hasListToolbarActions = Boolean(memoizedHeaderActions || memoizedRightActions)

  const altViewToolbarNode =
    !isMobile && !isTableLikeView && hasListToolbarActions ? (
      <div
        className="uni-table-alt-view-toolbar"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          minHeight: 32,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {memoizedHeaderActions}
        </div>
        {memoizedRightActions ? (
          <div style={{ flexShrink: 0 }}>{memoizedRightActions}</div>
        ) : null}
      </div>
    ) : null

  const wrapAltViewBody = (body: React.ReactNode) =>
    showAltViewBorderedShell ? (
      <div
        className="uni-table-pro-table uni-table-alt-view-shell"
        style={
          fillViewportBody
            ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }
            : undefined
        }
      >
        <ProCard
          bordered
          style={fillViewportBody ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : undefined}
          styles={{
            body: fillViewportBody
              ? {
                  padding: 16,
                  flex: 1,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                }
              : { padding: 16 },
          }}
        >
          {altViewToolbarNode}
          {body}
        </ProCard>
      </div>
    ) : fillViewportBody ? (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {altViewToolbarNode}
        {body}
      </div>
    ) : (
      <>
        {altViewToolbarNode}
        {body}
      </>
    )

  return (
    <>
      <div
        ref={containerRef}
        className={[
          'uni-table-container',
          embedded ? 'uni-table-embedded' : '',
          requestInFlight ? 'uni-table-request-in-flight' : '',
          layoutPlan.mode === 'scrollY' ? 'uni-table-scroll-y-mode' : 'uni-table-natural-height',
          layoutBudgetWidth > 0 &&
          computedTableScrollX > 0 &&
          computedTableScrollX <= layoutBudgetWidth
            ? 'uni-table-x-fit'
            : '',
          isVisuallyEmptyTable ? 'uni-table-empty' : '',
          emptyTableHasFixedColumns ? 'uni-table-empty-has-fixed' : '',
          hasListToolbarActions ? 'uni-table-has-list-toolbar' : '',
          fillViewportBody ? 'uni-table-fill-viewport' : '',
          reportLayout ? 'uni-table-report' : '',
          isMobile ? 'uni-table-mobile' : '',
          zebraStripeEnabled ? 'uni-table-zebra' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
          {showSearchToolbarRow ? (
          <div
            ref={buttonContainerRef}
            className="pro-table-button-container"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: isMobile ? 'wrap' : 'nowrap',
              gap: 8,
              rowGap: 8,
              width: '100%',
              marginTop: isMobile ? 8 : 0,
              minWidth: 0,
            }}
          >
            {searchPlacement === 'searchRow' ? memoizedUniSearch : null}
            {showViewSwitcher ? (
              <div style={{ flexShrink: 0, marginLeft: 'auto' }}>
                <UniView
                  viewTypes={viewTypes}
                  value={currentViewType}
                  onChange={handleViewTypeChange}
                  customViews={customViews}
                  style={{ marginLeft: 0 }}
                />
              </div>
            ) : null}
          </div>
          ) : null}

          <ConfigProvider getPopupContainer={() => document.body}>
            <div
              ref={tableBodyPaneRef}
              data-uni-table-body-pane={fillViewportBody ? '' : undefined}
              style={{
                display: isTableLikeView && !isMobile ? (fillViewportBody ? 'flex' : 'block') : 'none',
                flexDirection: fillViewportBody ? 'column' : undefined,
                width: '100%',
                position: 'relative',
                ...(fillViewportBody ? { flex: 1, minHeight: 0 } : {}),
              }}
            >
              <ProTable<T>
              key={`uni-pt-cols-${String(columnsPersistenceFullKey ?? 'np')}`}
              headerTitle={memoizedHeaderTitle}
              actionRef={actionRefForProTable}
              formRef={formRef}
              columns={proTableColumns}
              request={handleRequest}
              debounceTime={tableRequestDebounce}
              rowKey={rowKey}
              search={false}
              tableLayout="fixed"
              style={{
                margin: 0,
                padding: 0,
                ...(fillViewportBody
                  ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' as const }
                  : {}),
              }}
              bordered={false}
              cardBordered={!embedded}
              {...(!showLoading ? { loading: false } : loadingDelay > 0 ? { loading: showDelayedLoading } : {})}
              columnsState={mergedColumnsStateProp}
              toolbar={memoizedToolbarResolved}
              rowSelection={memoizedRowSelection}
              editable={memoizedEditable}
              pagination={memoizedPagination}
              tableAlertRender={effectiveTableAlertRender}
              toolBarRender={(_action, { selectedRowKeys: toolBarSelectedRowKeys }) => {
                // 非受控模式：同步 ProTable 工具栏选中到内部 state；受控模式以 props 为准，避免删除后残留 ghost keys
                if (selectedRowKeysProp === undefined && toolBarSelectedRowKeys) {
                  const currentKeys = selectedRowKeys
                  const newKeys = toolBarSelectedRowKeys
                  if (
                    currentKeys.length !== newKeys.length ||
                    currentKeys.some((key, index) => key !== newKeys[index])
                  ) {
                    requestAnimationFrame(() => {
                      setInternalSelectedRowKeys(newKeys)
                    })
                  }
                }
                return memoizedRightActions ? [memoizedRightActions] : []
              }}
              {...(() => {
                // 过滤 toolBarRender/search；scroll：调用方优先，否则默认 x 为 max-content（antd）；拖拽开启时注入数值 x
                const {
                  toolBarRender,
                  search,
                  toolbar: _omitToolbar,
                  pagination: _omitPagination,
                  scroll: userScroll,
                  rowSelection: _omitRowSelection,
                  components: userComponents,
                  virtual: userVirtual,
                  tableAlertRender: _omitTableAlertRender,
                  debounceTime: _omitDebounce,
                  onRow: userOnRow,
                  size: _omitTableSize,
                  options: _omitTableOptions,
                  onSizeChange: _omitOnSizeChange,
                  sticky: userSticky,
                  className: userTableClassName,
                  expandable: userExpandable,
                  ...otherProps
                } = restProps
                const mergedExpandable =
                  userExpandable && typeof userExpandable === 'object'
                    ? {
                        ...userExpandable,
                        columnWidth:
                          (userExpandable as { columnWidth?: number }).columnWidth ??
                          UNI_TABLE_EXPAND_COL_WIDTH,
                      }
                    : userExpandable
                const mergedProTableClassName = [
                  'uni-table-pro-table',
                  layoutPlan.mode === 'scrollY' ? 'uni-table-scroll-y' : '',
                  userTableClassName,
                ]
                  .filter(Boolean)
                  .join(' ')
                /** 统一滚动策略：scroll.x 仅来自布局引擎；scroll.y 由策略层决定。 */
                const normalizedUserScroll =
                  (!allowCustomScrollY || !allowCustomScrollX) && userScroll
                    ? ({
                        ...userScroll,
                        ...(allowCustomScrollX ? {} : { x: undefined }),
                        ...(allowCustomScrollY ? {} : { y: undefined }),
                      } as typeof userScroll)
                    : userScroll
                let mergedScroll =
                  allowCustomScrollX && normalizedUserScroll?.x !== undefined
                    ? normalizedUserScroll
                    : { ...(normalizedUserScroll || {}), x: emptySafeTableScrollX }
                const useVirtual = virtualized || userVirtual === true
                if (!useVirtual && mergedScroll?.y === undefined && listPageScrollY) {
                  mergedScroll = {
                    ...(mergedScroll || {}),
                    y: listPageScrollY,
                  }
                }
                if (useVirtual) {
                  mergedScroll = {
                    ...(mergedScroll || {}),
                    y: mergedScroll?.y ?? virtualTableBodyMaxHeight,
                  }
                }
                if (!proTableBodyScrollYEnabled && mergedScroll?.y !== undefined) {
                  const { y: _omitScrollY, ...scrollWithoutY } = mergedScroll
                  mergedScroll = scrollWithoutY
                }

                const mergedOnRow = rowClickSelectionEnabled
                  ? mergeOnRowWithRowClickSelection
                  : userOnRow

                // sticky 仅表示页内粘性表头，与列固定无关；有固定列时禁止默认强开
                return {
                  ...otherProps,
                  className: mergedProTableClassName,
                  showSorterTooltip:
                    (otherProps as { showSorterTooltip?: boolean | Record<string, unknown> }).showSorterTooltip ?? {
                      target: 'sorter-icon',
                      placement: 'bottom',
                    },
                  ...(userSticky !== undefined ? { sticky: userSticky } : {}),
                  ...(mergedOnRow ? { onRow: mergedOnRow } : {}),
                  ...(useVirtual ? { virtual: true } : userVirtual !== undefined ? { virtual: userVirtual } : {}),
                  ...(mergedTableComponents ? { components: mergedTableComponents } : {}),
                  ...(mergedExpandable != null ? { expandable: mergedExpandable } : {}),
                  ...(mergedScroll != null ? { scroll: mergedScroll } : {}),
                }
              })()}
              size="small"
              options={memoizedOptions}
              optionsRender={(toolbarProps, defaultDom) =>
                withLucideFullscreenOption(
                  defaultDom,
                  (restProps as { optionsRender?: (props: unknown, dom: React.ReactNode[]) => React.ReactNode[] })
                    .optionsRender,
                  toolbarProps,
                )
              }
              revalidateOnFocus={false}
              />
              {rowSelectionEnabled && selectedRowKeys.length > 0 ? (
                <div
                  style={{
                    position: 'absolute',
                    left: 16,
                    top: selectionAlertLayout?.top ?? 0,
                    zIndex: 2,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    height: selectionAlertLayout?.height ?? 32,
                    color: 'var(--ant-color-text-secondary)',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      height: selectionAlertLayout?.height ?? 32,
                      lineHeight: `${selectionAlertLayout?.height ?? 32}px`,
                    }}
                  >
                    {t('components.uniTable.selectedCountFooter', { count: selectedRowKeys.length })}
                  </span>
                  <a
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      height: selectionAlertLayout?.height ?? 32,
                      lineHeight: `${selectionAlertLayout?.height ?? 32}px`,
                    }}
                    onClick={handleClearSelection}
                  >
                    {t('components.uniTable.clearSelectionFooter')}
                  </a>
                </div>
              ) : null}
            </div>
          </ConfigProvider>

          {!isTableLikeView
            ? wrapAltViewBody(
            <>
          {/* 甘特图视图 */}
          {currentViewType === 'gantt' && viewTypes.includes('gantt') && (
            <div style={{ padding: 0, minHeight: '400px' }}>
              {ganttViewConfig?.renderGantt ? (
                ganttViewConfig.renderGantt(tableData)
              ) : (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '60px 20px',
                    color: '#999',
                    background: '#fafafa',
                    borderRadius: '4px',
                    border: '1px dashed var(--river-border-color)',
                  }}
                >
                  <ProjectOutlined style={{ fontSize: '48px', marginBottom: '16px', color: 'var(--river-border-color)' }} />
                  <div style={{ fontSize: '16px', marginBottom: '8px' }}>{t('components.uniTable.ganttViewHint')}</div>
                </div>
              )}
            </div>
          )}

          {/* 卡片视图 */}
          {currentViewType === 'card' && viewTypes.includes('card') && (
            <div
              className={fillViewportBody ? 'uni-table-alt-view-scroll' : 'uni-table-card-view-body'}
              style={{ padding: 0 }}
            >
              {cardViewConfig?.renderCard ? (
                tableData.length > 0 ? (
                  (() => {
                    const layout = cardViewGridLayout?.layout ?? cardViewConfig.layout ?? 'grid'
                    const groupByField =
                      cardViewGridLayout?.groupByField ?? cardViewConfig.groupByField
                    const gridStyle = cardViewGridLayout?.gridStyle ?? {
                      display: 'grid',
                      gridTemplateColumns: `repeat(auto-fill, minmax(${Math.max(200, Number(cardViewConfig.minCardWidth) || 300)}px, 1fr))`,
                      gap: 16,
                      width: '100%',
                    }
                    const gridItemStyle = cardViewGridLayout?.gridItemStyle ?? {
                      alignSelf: 'start' as const,
                      minHeight: 0,
                      width: '100%',
                    }
                    if (groupByField) {
                      const groups = new Map<string, T[]>()
                      tableData.forEach(item => {
                        const key = String((item as any)[groupByField] ?? '-')
                        if (!groups.has(key)) groups.set(key, [])
                        groups.get(key)!.push(item)
                      })
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                          {Array.from(groups.entries()).map(([groupKey, items]) => (
                            <div key={groupKey}>
                              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: '#666' }}>{groupKey}</div>
                              <div style={gridStyle}>
                                {items.map((item, index) => (
                                  <div
                                    key={index}
                                    style={gridItemStyle}
                                  >
                                    {cardViewConfig!.renderCard!(item, index)}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    }
                    return (
                      <div style={gridStyle}>
                        {(() => {
                          const stackGroups = cardViewConfig.cardStackGroups ?? []
                          const renderedStackKeys = new Set<string>()
                          type CardSlot =
                            | { kind: 'item'; item: T; index: number; key: string }
                            | { kind: 'stack'; items: T[]; key: string; groupIndex: number }
                          const cardSlots: CardSlot[] = []
                          tableData.forEach((item, index) => {
                            const code = String((item as Record<string, unknown>).code ?? '')
                            const groupIndex = stackGroups.findIndex((g) => g.codes.includes(code))
                            if (groupIndex >= 0) {
                              const group = stackGroups[groupIndex]
                              const stackKey = group.codes.join('|')
                              if (renderedStackKeys.has(stackKey)) return
                              renderedStackKeys.add(stackKey)
                              const items = group.codes
                                .map((c) =>
                                  tableData.find(
                                    (row) => String((row as Record<string, unknown>).code ?? '') === c,
                                  ),
                                )
                                .filter((row): row is T => Boolean(row))
                              if (items.length > 0) {
                                cardSlots.push({ kind: 'stack', items, key: stackKey, groupIndex })
                              }
                              return
                            }
                            cardSlots.push({
                              kind: 'item',
                              item,
                              index,
                              key: String((item as Record<string, unknown>).uuid ?? `row-${index}`),
                            })
                          })
                          return cardSlots.map((slot) => (
                            <div
                              key={slot.key}
                              style={gridItemStyle}
                            >
                              {slot.kind === 'stack'
                                ? stackGroups[slot.groupIndex].renderStack(
                                    slot.items,
                                    cardViewConfig!.renderCard!,
                                  )
                                : cardViewConfig!.renderCard!(slot.item, slot.index)}
                            </div>
                          ))
                        })()}
                      </div>
                    )
                  })()
                ) : (
                  cardViewConfig?.emptyCard ?? (
                    <Empty
                      description={t('components.uniTable.emptyCard')}
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      style={{ marginTop: '60px' }}
                    />
                  )
                )
              ) : (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '60px 20px',
                    color: '#999',
                    background: '#fafafa',
                    borderRadius: '4px',
                    border: '1px dashed var(--river-border-color)',
                  }}
                >
                  <AppstoreOutlined
                    style={{ fontSize: '48px', marginBottom: '16px', color: 'var(--river-border-color)' }}
                  />
                  <div style={{ fontSize: '16px', marginBottom: '8px' }}>{t('components.uniTable.cardViewTitle')}</div>
                  <div style={{ fontSize: '14px', color: '#999' }}>
                    {t('components.uniTable.cardViewHint')}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 看板视图 */}
          {currentViewType === 'kanban' && viewTypes.includes('kanban') && (
            <div style={{ minHeight: '400px' }}>
              {kanbanViewConfig?.renderCard && kanbanViewConfig.statusGroups ? (
                <div
                  style={{ display: 'flex', gap: '16px', overflowX: 'auto', minHeight: '400px' }}
                >
                  {Object.entries(kanbanViewConfig.statusGroups).map(([status, config]) => {
                    const statusData = tableData.filter(
                      item => (item as any)[kanbanViewConfig?.statusField || 'status'] === status
                    )
                    return (
                      <div
                        key={status}
                        style={{
                          flex: '0 0 300px',
                          border: '1px solid #d9d9d9',
                          borderRadius: '4px',
                          padding: '16px',
                          background: '#fafafa',
                          minHeight: '400px',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '16px',
                            fontWeight: 'bold',
                            marginBottom: '16px',
                            paddingBottom: '12px',
                            borderBottom: '2px solid #d9d9d9',
                          }}
                        >
                          {config.title}
                          <span
                            style={{
                              marginLeft: '8px',
                              fontSize: '12px',
                              color: '#999',
                              fontWeight: 'normal',
                            }}
                          >
                            ({statusData.length})
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {statusData.map(item => kanbanViewConfig.renderCard!(item, status))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '60px 20px',
                    color: '#999',
                    background: '#fafafa',
                    borderRadius: '4px',
                    border: '1px dashed var(--river-border-color)',
                  }}
                >
                  <BarsOutlined
                    style={{ fontSize: '48px', marginBottom: '16px', color: 'var(--river-border-color)' }}
                  />
                  <div style={{ fontSize: '16px', marginBottom: '8px' }}>{t('components.uniTable.kanbanViewTitle')}</div>
                  <div style={{ fontSize: '14px', color: '#999' }}>
                    {t('components.uniTable.kanbanViewHint')}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 统计视图 */}
          {currentViewType === 'stats' && viewTypes.includes('stats') && (
            <div style={{ minHeight: '400px' }}>
              {statsViewConfig?.metrics ? (
                <div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: '16px',
                      marginBottom: '24px',
                    }}
                  >
                    {statsViewConfig.metrics.map(metric => (
                      <div
                        key={metric.key}
                        style={{
                          padding: '20px',
                          border: '1px solid #d9d9d9',
                          borderRadius: '4px',
                          background: '#fff',
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: '14px', color: '#666', marginBottom: '8px' }}>
                          {metric.label}
                        </div>
                        <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#1890ff' }}>
                          {metric.formatter
                            ? metric.formatter(metric.value(tableData))
                            : metric.value(tableData)}
                        </div>
                      </div>
                    ))}
                  </div>
                  {statsViewConfig.charts && statsViewConfig.charts.length > 0 && (
                    <div style={{ marginTop: '24px' }}>
                      {/* TODO: 实现图表渲染 */}
                      <div
                        style={{
                          textAlign: 'center',
                          padding: '40px',
                          color: '#999',
                          border: '1px dashed #d9d9d9',
                          borderRadius: '4px',
                        }}
                      >
                        {t('components.uniTable.chartDeveloping')}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '60px 20px',
                    color: '#999',
                    background: '#fafafa',
                    borderRadius: '4px',
                    border: '1px dashed var(--river-border-color)',
                  }}
                >
                  <BarChartOutlined
                    style={{ fontSize: '48px', marginBottom: '16px', color: 'var(--river-border-color)' }}
                  />
                  <div style={{ fontSize: '16px', marginBottom: '8px' }}>{t('components.uniTable.statsViewTitle')}</div>
                  <div style={{ fontSize: '14px', color: '#999' }}>
                    {t('components.uniTable.statsViewHint')}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 帮助视图 */}
          {currentViewType === 'help' && viewTypes.includes('help') && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                overflow: 'hidden',
                ...(showAltViewBorderedShell
                  ? {}
                  : {
                      background: token.colorBgContainer,
                      borderRadius: token.borderRadius,
                      border: `1px solid rgba(0, 0, 0, 0.12)`,
                      boxShadow: 'none',
                    }),
              }}
            >
              {helpViewConfig?.content ?? (
                <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                  <QuestionCircleOutlined
                    style={{ fontSize: '48px', marginBottom: '16px', color: '#1890ff' }}
                  />
                  <div style={{ fontSize: '18px', marginBottom: '8px', fontWeight: 500 }}>
                    {helpViewConfig?.title ?? t('components.uniTable.helpTitle')}
                  </div>
                  <div style={{ fontSize: '14px', color: '#666', maxWidth: 400, margin: '0 auto' }}>
                    {t('components.uniTable.helpHint')}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 自定义视图（customViews）- 与表格视图保持相同容器结构（操作按钮、导入导出等） */}
          {/* 若视图在 tableViewTypes 中，则已由 ProTable 展示，不重复渲染 */}
          {customViews?.map(
            cv =>
              currentViewType === cv.key &&
              viewTypes.includes(cv.key) &&
              !(tableViewTypes && tableViewTypes.includes(cv.key)) &&
              (showAltViewBorderedShell ? (
                <div
                  key={cv.key}
                  style={
                    fillViewportBody
                      ? {
                          flex: 1,
                          minHeight: 0,
                          display: 'flex',
                          flexDirection: 'column',
                        }
                      : { minHeight: '200px' }
                  }
                >
                  {cv.render(tableData)}
                </div>
              ) : (
                <div
                  key={cv.key}
                  className="uni-table-pro-table"
                  style={{
                    display: 'block',
                    width: '100%',
                    margin: 0,
                    padding: 0,
                  }}
                >
                  <ProCard
                    bordered
                    style={{
                      border: `1px solid ${token.colorBorderSecondary}`,
                      boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.03), 0 1px 6px -1px rgba(0, 0, 0, 0.02), 0 2px 4px 0 rgba(0, 0, 0, 0.02)',
                      borderRadius: token.borderRadius,
                      overflow: 'visible',
                    }}
                    styles={{ body: { paddingLeft: 16, paddingRight: 16, paddingBottom: 16 } }}
                  >
                    <div style={{ minHeight: '200px' }}>{cv.render(tableData)}</div>
                  </ProCard>
                </div>
              ))
          )}

          {/* 触屏视图 (移动端/平板优化) */}
          {currentViewType === 'touch' && viewTypes.includes('touch') && (
            <div
              style={{
                padding: '16px',
                minHeight: '400px',
                fontSize: '16px',
              }}
            >
              {touchViewConfig?.renderCard ? (
                tableData.length > 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    {tableData.map((item, index) => (
                      <div key={index}>{touchViewConfig.renderCard!(item, index)}</div>
                    ))}
                  </div>
                ) : (
                  <Empty
                    description={t('components.uniTable.emptyData')}
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    style={{ marginTop: '60px' }}
                  />
                )
              ) : (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '60px 20px',
                    color: '#999',
                    background: '#fafafa',
                    borderRadius: '8px',
                    border: '1px dashed var(--river-border-color)',
                  }}
                >
                  <TabletOutlined
                    style={{ fontSize: '48px', marginBottom: '16px', color: 'var(--ant-colorTextQuaternary)' }}
                  />
                  <div style={{ fontSize: '18px', marginBottom: '8px', fontWeight: 500 }}>{t('components.uniTable.touchViewTitle')}</div>
                  <div style={{ fontSize: '14px', color: '#999' }}>
                    {t('components.uniTable.touchViewHint')}
                  </div>
                </div>
              )}
            </div>
          )}
            </>
          )
            : null}

          {/* 手机端专用卡片视图 - 自动触发 */}
          {isMobile && (currentViewType === 'table' || currentViewType === 'detailTable' || (tableViewTypes && tableViewTypes.includes(currentViewType))) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '4px 0 16px 0' }}>
              {tableData.length > 0 ? (
                tableData.map((record, index) => {
                  // 找到主显示列（通常是第一列，排除索引、勾选等）
                  const mainCol = effectiveTableColumns.find(c => c.dataIndex && !c.hideInTable && !isUniTableOperationColumn(c))
                  const otherCols = effectiveTableColumns.filter(c => c.dataIndex && !c.hideInTable && !isUniTableOperationColumn(c) && c !== mainCol).slice(0, 5)
                  const opCol = effectiveTableColumns.find(c => isUniTableOperationColumn(c))
                  
                  const getVal = (col: any) => {
                    const di = col.dataIndex
                    if (!di) return null
                    const val = Array.isArray(di) ? di.reduce((acc, k) => acc?.[k], record) : record[di]
                    if (col.render) return col.render(val, record, index)
                    if (col.valueEnum) {
                      const enumItem = col.valueEnum[val]
                      return enumItem?.text || val
                    }
                    return val
                  }

                  return (
                    <Card 
                      key={record[rowKey as string] || index}
                      variant="borderless"
                      styles={{ body: { padding: '16px' } }}
                      style={{ 
                        borderRadius: 12, 
                        background: token.colorBgContainer,
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                        border: `1px solid ${token.colorBorderSecondary}`
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                        <div style={{ fontSize: 16, fontWeight: 600, color: token.colorText }}>
                          {mainCol ? getVal(mainCol) : `#${index + 1}`}
                        </div>
                        {opCol && (
                          <div className="uni-table-mobile-op">
                            {getVal(opCol)}
                          </div>
                        )}
                      </div>
                      
                      <Descriptions 
                        column={1} 
                        size="small" 
                        colon={false}
                        styles={{
                          label: { color: token.colorTextSecondary, width: 80 },
                          content: { color: token.colorText },
                        }}
                      >
                        {otherCols.map((col, idx) => (
                          <Descriptions.Item key={idx} label={col.title as string}>
                            {getVal(col)}
                          </Descriptions.Item>
                        ))}
                      </Descriptions>
                    </Card>
                  )
                })
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
              )}
              {/* 手机端简单的分页提示 */}
              <div style={{ textAlign: 'center', padding: '16px 0', opacity: 0.5, fontSize: 12 }}>
                {t('components.uniTable.paginationTotal', { total: tableData.length, start: 1, end: tableData.length })}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* 导入弹窗：仅当用户点击导入时才加载 UniverJS 相关 chunk，显著减轻首屏体积 */}
      {gatedShowImportButton && onImport && importTemplateReady && importModalVisible && (
        <Suspense fallback={null}>
          <LazyUniImport
            visible={importModalVisible}
            onCancel={() => setImportModalVisible(false)}
            onConfirm={async (data, context) => {
              // 必须 await：否则校验失败/接口抛错会被当成成功立刻关窗，表现为「点确认无反应」
              const result = await Promise.resolve(onImport(data, context))
              if (result === false) return false
              setImportModalVisible(false)
              void reloadWithTanstackCacheBust()
              return undefined
            }}
            headers={effectiveImportConfig.headers}
            exampleRow={effectiveImportConfig.exampleRow}
            columnOptions={effectiveImportConfig.columnOptions}
            importFieldMap={effectiveImportConfig.fieldMap}
            importTemplateRevision={importTemplateRevision}
            enableXlsxTemplate
            enableMappingImport
            enableImportPreview
            enableCustomImport={enableCustomImport}
            enableRelationImport={enableRelationImport}
            relationImportConfig={relationImportConfig}
            onRelationImportPrecheck={onRelationImportPrecheck}
            onRelationImportSubmit={onRelationImportSubmit}
            templateDocumentName={importTemplateDocumentName}
            onImportPrecheck={onImportPrecheck}
            importDuplicateConfig={importDuplicateConfig}
          />
        </Suspense>
      )}
    </>
  )
}

export default UniTable

// 导出工具函数，供其他组件使用
export { generateImportConfigFromColumns }
