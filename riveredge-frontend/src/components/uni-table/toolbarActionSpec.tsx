/**
 * 列表功能区左侧按钮顺序与图标（唯一真源）。
 *
 * 固定挨在一起：新建 → 下推 → 删除 → 提交 → 审核 → 批量操作。
 * 加载预设、一键展开及其他按钮排在这组后面。
 * 下推、提交、审核先留槽位，业务单据再挂按钮。
 * 右侧导入、导出、同步、数据集不在此序。
 * 只有「新建」用主色。页面把按钮放进对应 UniTable 槽位，图标从这里取。
 */
import type { ReactNode } from 'react'
import {
  ApiOutlined,
  CheckCircleOutlined,
  CloudDownloadOutlined,
  NodeCollapseOutlined,
  NodeExpandOutlined,
  PlusOutlined,
  StopOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons'

export const TOOLBAR_ACTION_RANK = {
  create: 10,
  push: 20,
  delete: 30,
  submit: 40,
  audit: 50,
  batch: 60,
  preset: 70,
  expand: 80,
  other: 90,
} as const

export function toolbarCreateIcon(): ReactNode {
  return <PlusOutlined />
}

export function toolbarLoadPresetIcon(): ReactNode {
  return <CloudDownloadOutlined />
}

export function toolbarExpandIcon(expanded: boolean): ReactNode {
  return expanded ? <NodeCollapseOutlined /> : <NodeExpandOutlined />
}

export function toolbarBatchMenuIcon(): ReactNode {
  return <UnorderedListOutlined />
}

export function toolbarBatchEnableIcon(): ReactNode {
  return <CheckCircleOutlined />
}

export function toolbarBatchDisableIcon(): ReactNode {
  return <StopOutlined />
}

export function toolbarBatchTestIcon(): ReactNode {
  return <ApiOutlined />
}
