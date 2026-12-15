/**
 * 单行省略文本：纯 CSS 截断 + 原生 title 悬浮提示，不做 DOM 测量。
 *
 * 列表单元格里不要给 Typography 的 ellipsis 传 tooltip：那种写法每个实例挂载时都会插入 <em>
 * 量一次宽度，每量一次就逼整张表同步重排，行数一多就是秒级卡顿（工单列表 20 行约 2 秒、50 行约 5.8 秒）。
 * 盒模型与带省略的 Typography.Text 一致（inline-block、max-width 100%、底部对齐），可直接替换。
 */
import React from 'react';
import { theme } from 'antd';

export interface UniEllipsisTextProps {
  children?: React.ReactNode;
  /** 悬浮提示；缺省时取 children 为纯文本的内容 */
  title?: string;
  /** 次级文字颜色（等同 Typography 的 type="secondary"） */
  secondary?: boolean;
  /** 附加样式；布局相关属性以传入的为准 */
  style?: React.CSSProperties;
  className?: string;
}

const baseStyle: React.CSSProperties = {
  display: 'inline-block',
  maxWidth: '100%',
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  verticalAlign: 'bottom',
};

export function UniEllipsisText({
  children,
  title,
  secondary = false,
  style,
  className,
}: UniEllipsisTextProps) {
  const { token } = theme.useToken();
  const text = typeof children === 'string' || typeof children === 'number' ? String(children).trim() : '';
  const resolvedTitle = title ?? (text && text !== '-' ? text : undefined);
  return (
    <span
      className={className}
      title={resolvedTitle}
      style={{
        ...baseStyle,
        ...(secondary ? { color: token.colorTextDescription } : undefined),
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export default UniEllipsisText;
