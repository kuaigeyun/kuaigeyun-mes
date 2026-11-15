import React, { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Input, InputNumber, Table, theme } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import type { FormListFieldData } from 'antd/es/form/FormList'
import { DOCUMENT_DETAIL_CONTROL_SIZE } from '../../../../components/document-detail-table/documentDetailTable'
import {
  UniTableDetailHeader,
} from '../../../../../../components/uni-table-detail/UniTableDetail'
import {
  UNI_TABLE_DETAIL_DRAG_INDEX_COL_WIDTH,
  UniTableDetailSortableTable,
  buildUniTableDetailDragIndexColumn,
  uniTableDetailSortableComponents,
} from '../../../../../../components/uni-table-detail/sortableFormListTable'

export type WorkOrderOperationFormRow = {
  key: string
  id?: number
  operation_id?: number
  operation_code?: string
  operation_name?: string
  sequence?: number
  workshop_id?: number
  workshop_name?: string
  assigned_equipment_id?: number
  assigned_equipment_name?: string
  assigned_worker_id?: number
  assigned_worker_name?: string
  standard_time?: number
  piece_rate?: number
  work_requirement?: string
  has_reporting?: boolean
}

export interface WorkOrderOperationsEditTableProps {
  rows: WorkOrderOperationFormRow[]
  onChange: (rows: WorkOrderOperationFormRow[]) => void
  disabled?: boolean
  /** 外层已用页签标出分组时不再重复标题 */
  hideSectionTitle?: boolean
  /** 表头右侧「添加工序」，与物料清单「添加子物料」同一位置 */
  onAdd?: () => void
  /** 表头左侧：工单默认超报、超报数值、允许跳转工序 */
  headerLeft?: React.ReactNode
}

const patchRows = (
  rows: WorkOrderOperationFormRow[],
  key: string,
  patch: Partial<WorkOrderOperationFormRow>,
): WorkOrderOperationFormRow[] => rows.map((r) => (r.key === key ? { ...r, ...patch } : r))

const withSequence = (rows: WorkOrderOperationFormRow[]) =>
  rows.map((row, index) => ({ ...row, sequence: index + 1 }))

const moveRows = (rows: WorkOrderOperationFormRow[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return rows
  const next = rows.slice()
  const [item] = next.splice(from, 1)
  if (!item) return rows
  next.splice(to, 0, item)
  return withSequence(next)
}

export const WorkOrderOperationsEditTable: React.FC<WorkOrderOperationsEditTableProps> = ({
  rows,
  onChange,
  disabled = false,
  hideSectionTitle = false,
  onAdd,
  headerLeft,
}) => {
  const { t } = useTranslation()
  const { token } = theme.useToken()
  const dragActive = !disabled && rows.length > 0
  const fields = useMemo(
    () =>
      rows.map((row, name) => ({
        key: row.key,
        name,
      })) as unknown as FormListFieldData[],
    [rows],
  )

  const columns = [
    ...(dragActive ? [buildUniTableDetailDragIndexColumn(t, token)] : [{
      title: t('app.kuaizhizao.workOrder.opColSequence'),
      width: 56,
      render: (_: unknown, __: WorkOrderOperationFormRow, index: number) => index + 1,
    }]),
    {
      title: t('app.kuaizhizao.workOrder.opColOperation'),
      width: 180,
      render: (_: unknown, row: WorkOrderOperationFormRow) =>
        row.operation_name
          ? `${row.operation_name}${row.operation_code ? ` (${row.operation_code})` : ''}`
          : '—',
    },
    {
      title: t('app.kuaizhizao.workOrder.opColWorkshop'),
      dataIndex: 'workshop_name',
      width: 140,
      render: (v: string, row: WorkOrderOperationFormRow) =>
        disabled ? (
          v || '—'
        ) : (
          <Input
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            value={v}
            onChange={(e) => onChange(patchRows(rows, row.key, { workshop_name: e.target.value }))}
          />
        ),
    },
    {
      title: t('app.kuaizhizao.workOrder.opColEquipment'),
      dataIndex: 'assigned_equipment_name',
      width: 140,
      render: (v: string, row: WorkOrderOperationFormRow) =>
        disabled ? (
          v || '—'
        ) : (
          <Input
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            value={v}
            onChange={(e) =>
              onChange(patchRows(rows, row.key, { assigned_equipment_name: e.target.value }))
            }
          />
        ),
    },
    {
      title: t('app.kuaizhizao.workOrder.opColWorkers'),
      dataIndex: 'assigned_worker_name',
      width: 140,
      render: (v: string, row: WorkOrderOperationFormRow) =>
        disabled ? (
          v || '—'
        ) : (
          <Input
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            value={v}
            onChange={(e) =>
              onChange(patchRows(rows, row.key, { assigned_worker_name: e.target.value }))
            }
          />
        ),
    },
    {
      title: t('app.kuaizhizao.workOrder.opColStandardTime'),
      dataIndex: 'standard_time',
      width: 110,
      render: (v: number, row: WorkOrderOperationFormRow) =>
        disabled ? (
          v ?? '—'
        ) : (
          <InputNumber
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            style={{ width: '100%' }}
            min={0}
            value={v}
            onChange={(n) => onChange(patchRows(rows, row.key, { standard_time: Number(n) || 0 }))}
          />
        ),
    },
    {
      title: t('app.kuaizhizao.workOrder.opColPieceRate'),
      dataIndex: 'piece_rate',
      width: 100,
      render: (v: number, row: WorkOrderOperationFormRow) =>
        disabled ? (
          v ?? '—'
        ) : (
          <InputNumber
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            style={{ width: '100%' }}
            min={0}
            value={v}
            onChange={(n) => onChange(patchRows(rows, row.key, { piece_rate: Number(n) || 0 }))}
          />
        ),
    },
    {
      title: t('app.kuaizhizao.workOrder.opColWorkRequirement'),
      dataIndex: 'work_requirement',
      width: 180,
      render: (v: string, row: WorkOrderOperationFormRow) =>
        disabled ? (
          v || '—'
        ) : (
          <Input
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            value={v}
            onChange={(e) => onChange(patchRows(rows, row.key, { work_requirement: e.target.value }))}
          />
        ),
    },
    ...(!disabled
      ? [{
          title: t('common.actions'),
          key: 'operation',
          width: 48,
          align: 'center' as const,
          fixed: 'right' as const,
          onHeaderCell: () => ({ className: 'uni-detail-fixed-op-header' }),
          render: (_: unknown, row: WorkOrderOperationFormRow) => (
            <Button
              type="link"
              danger
              size="small"
              icon={<DeleteOutlined />}
              disabled={row.has_reporting}
              aria-label={t('common.delete')}
              onClick={() => onChange(withSequence(rows.filter((item) => item.key !== row.key)))}
            />
          ),
        }]
      : []),
  ]

  const totalWidth = columns.reduce((sum, col) => sum + (Number(col.width) || 0), 0)

  const table = (
    <Table<WorkOrderOperationFormRow>
      className="uni-detail-table"
      size="small"
      pagination={false}
      rowKey="key"
      dataSource={rows}
      scroll={{ x: Math.max(totalWidth, UNI_TABLE_DETAIL_DRAG_INDEX_COL_WIDTH) }}
      columns={columns}
      components={dragActive ? uniTableDetailSortableComponents : undefined}
    />
  )

  return (
    <div className="uni-table-detail wo-ops-table" style={{ marginBottom: 0 }}>
      <UniTableDetailHeader
        title={hideSectionTitle ? undefined : t('app.kuaizhizao.workOrder.formOperationsSection')}
        required={false}
        leftExtra={headerLeft}
        actions={
          !disabled && onAdd
            ? [{
                key: 'add',
                label: t('app.kuaizhizao.workOrder.modalAddOperation'),
                icon: <PlusOutlined />,
                color: 'primary',
                className: 'uni-detail-action-add',
                onClick: onAdd,
              }]
            : undefined
        }
      />
      <div className="uni-table-detail-body">
        {dragActive ? (
          <UniTableDetailSortableTable
            fields={fields}
            move={(from, to) => onChange(moveRows(rows, from, to))}
          >
            {table}
          </UniTableDetailSortableTable>
        ) : (
          table
        )}
      </div>
    </div>
  )
}

export default WorkOrderOperationsEditTable
