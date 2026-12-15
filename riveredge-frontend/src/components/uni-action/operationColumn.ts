/**
 * 与 UniTable 内操作列判定一致：用于右侧固定列排序、列宽拖拽排除、scroll 配置等。
 */
import { isUniTableFillerColumn } from '../../utils/uniTableLayoutColumns'

export function isUniTableOperationColumn(col: any): boolean {
  if (isUniTableFillerColumn(col)) return false
  const dataIndex = col?.dataIndex
  const fieldName = Array.isArray(dataIndex) ? dataIndex.join('.') : String(dataIndex || '')
  const key = col?.key ?? fieldName
  // 只认显式声明（valueType option / key 或字段为 option、action、operation）。
  // 原先的兜底「无 dataIndex 且带 render 就当操作列」会误伤自定义渲染列
  // （如检验方案的方案编号列，无 dataIndex、render 出 FlatLinkedCode），被操作列
  // 包装链当成「无可点动作」整格吞掉；操作列必须按约定显式声明，不做猜测。
  return (
    col?.valueType === 'option' ||
    key === 'action' ||
    key === 'operation' ||
    key === 'option' ||
    fieldName === 'action' ||
    fieldName === 'operation' ||
    fieldName === 'option'
  )
}
