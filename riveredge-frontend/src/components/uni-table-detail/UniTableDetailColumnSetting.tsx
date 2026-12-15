import React, { useMemo } from 'react'
import { SettingOutlined } from '@ant-design/icons'
import type { ColumnsState } from '@ant-design/pro-components'
import ColumnSetting from '@ant-design/pro-table/es/components/ColumnSetting'
import { Container } from '@ant-design/pro-table/es/Store/Provide'
import type { ColumnsType } from 'antd/es/table'
import { Button, Tooltip } from 'antd'
import { useTranslation } from 'react-i18next'
import { isUniTableOperationColumn } from '../uni-action/operationColumn'
import { UniTableColumnWidthResizeHelp } from '../uni-table/UniTableColumnWidthResizeHelp'
import { getProColumnStateKey } from '../uni-table/uniTableLayoutEngine'

const DRAG_INDEX_KEY = '__uni_detail_drag_index'

function columnsForColumnSetting<T>(columns: ColumnsType<T>): ColumnsType<T> {
  return columns.map((col, index) => {
    const rec = col as Record<string, unknown>
    const locked =
      isUniTableOperationColumn(rec) || rec.key === DRAG_INDEX_KEY || rec.fixed === 'right'
    return {
      ...col,
      // 列设置只用 column.key 做勾选 key；明细列多数只写了 dataIndex，不补 key 时取消勾选对不上明细列
      key: getProColumnStateKey(col, index),
      index,
      ...(locked ? { disable: { checkbox: true } as ColumnsState['disable'] } : {}),
    } as ColumnsType<T>[number] & { index: number }
  })
}

export type UniTableDetailColumnSettingProps = {
  remountKey?: string
  columns: ColumnsType<unknown>
  columnsStateForContainer: {
    value: Record<string, ColumnsState>
    defaultValue: Record<string, ColumnsState>
    onChange: (map: Record<string, ColumnsState> | undefined) => void
    persistenceKey: undefined
    persistenceType: undefined
  }
  onResetAll: () => void
}

/** ProTable 列设置（明细表标题栏最后一个按钮） */
export const UniTableDetailColumnSetting: React.FC<UniTableDetailColumnSettingProps> = ({
  remountKey,
  columns,
  columnsStateForContainer,
  onResetAll,
}) => {
  const { t } = useTranslation()
  const localColumns = useMemo(() => columnsForColumnSetting(columns), [columns])

  const containerInit = useMemo(
    () => ({
      columns: localColumns,
      columnsState: columnsStateForContainer,
    }),
    [localColumns, columnsStateForContainer],
  )

  return (
    <Container key={remountKey} initValue={containerInit}>
      <ColumnSetting
        columns={localColumns}
        listsHeight={360}
        checkedReset={false}
        extra={(
          <>
            <UniTableColumnWidthResizeHelp />
            <Button
              type="link"
              size="small"
              className="uni-table-column-setting-reset"
              onClick={onResetAll}
            >
              {t('common.reset', '重置')}
            </Button>
          </>
        )}
      >
        <Tooltip title={t('components.uniTable.columnSetting', '列设置')}>
          <Button
            className="uni-detail-action-column-setting"
            type="default"
            icon={<SettingOutlined />}
            aria-label={t('components.uniTable.columnSetting', '列设置')}
          />
        </Tooltip>
      </ColumnSetting>
    </Container>
  )
}