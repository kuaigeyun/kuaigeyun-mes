import React from 'react'
import { InfoCircleOutlined } from '@ant-design/icons'
import { Button, Tooltip } from 'antd'
import { useTranslation } from 'react-i18next'

/** 列设置浮层：列宽拖动规则（图标 + Tooltip，不占标题栏宽度） */
export const UniTableColumnWidthResizeHelp: React.FC = () => {
  const { t } = useTranslation()
  const hint = t('components.uniTable.columnWidthResizeHint')
  return (
    <Tooltip title={hint} placement="topLeft" styles={{ body: { maxWidth: 300 } }}>
      <Button
        type="text"
        size="small"
        className="uni-table-column-width-resize-help"
        icon={<InfoCircleOutlined />}
        aria-label={t('components.uniTable.columnWidthResizeHintAria')}
      />
    </Tooltip>
  )
}