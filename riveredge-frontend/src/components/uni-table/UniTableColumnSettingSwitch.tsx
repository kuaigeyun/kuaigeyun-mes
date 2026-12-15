/**
 * 表格设置（齿轮）面板内的列表偏好开关，与「斑马纹」等同区展示。
 * 禁止放在 toolBarActionsEnd / toolBarActionsAfterBatch。
 */
import React from 'react'
import { Checkbox } from 'antd'

export function UniTableColumnSettingSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: React.ReactNode
}) {
  return (
    <Checkbox
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="uni-table-column-setting-pref-switch"
    >
      {label}
    </Checkbox>
  )
}