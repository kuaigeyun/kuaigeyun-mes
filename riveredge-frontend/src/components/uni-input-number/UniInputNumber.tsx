import React from 'react';
import { InputNumber, type InputNumberProps } from 'antd';
import { mergeInputSelectAllOnFocus } from '../../utils/inputSelectAllOnFocus';

/** 数量/单价等数字框在明细表内可读的最低宽度（含步进按钮）。 */
export const UNI_INPUT_NUMBER_MIN_WIDTH_PX = 96;

/** 与 antd InputNumber 一致，聚焦默认全选当前值。 */
export const UniInputNumber: React.FC<InputNumberProps> = ({ onFocus, style, ...rest }) => (
  <InputNumber
    onFocus={mergeInputSelectAllOnFocus(onFocus)}
    style={{ minWidth: UNI_INPUT_NUMBER_MIN_WIDTH_PX, ...style }}
    {...rest}
  />
);
