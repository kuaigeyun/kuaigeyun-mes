/**
 * 全局业务状态徽章约定。
 *
 * 外观真源：`components/uni-badge-style`（类名 `uni-badge-style`）。
 * `re-status-badge` 只标记「这是状态徽章」，供表格对齐等选择；颜色、字号不写在页面上。
 *
 * 约定（唯一路径，禁止逐页补丁）：
 * - 状态类外观只改 `uni-badge-style.less`：浅底描边，简约与多彩同一套；字号用 `--ant-font-size`
 * - `app.tsx` ConfigProvider 仍 `tag={{ variant: 'solid' }}`，由 `uni-badge-style` 覆盖实心色
 * - 分类 / 模式 / 编组 / 版本 / 计数等**非状态**标识：`MarkerTag`（`variant="filled"`），不挂 `uni-badge-style`
 * - 草稿：`color={RE_STATUS_BADGE_DRAFT}` 或 `resolveStatusTagDisplayProps`；`StatusTag` 自动挂草稿类名
 * - 执行/审核状态色：`constants/documentStatusColors.ts`（唯一语义色板）
 */

import React from 'react';
import { Tag } from 'antd';
import type { TagProps } from 'antd';
import { UNI_BADGE_STYLE_CLASS } from '../components/uni-badge-style';

/** 占位 color：表示使用全局草稿徽章样式类 */
export const RE_STATUS_BADGE_DRAFT = '__re_status_badge_draft__';

/** 草稿状态额外类名，外观仍由 `uni-badge-style` 决定 */
export const RE_STATUS_BADGE_DRAFT_CLASS = 're-status-badge-draft';

/** 状态徽章标记类。外观见 `UNI_BADGE_STYLE_CLASS` */
export const RE_STATUS_BADGE_CLASS = 're-status-badge';

export { UNI_BADGE_STYLE_CLASS };

/** 状态徽章类名：外观类 + 标记类，可再拼草稿类或页面追加类 */
export function statusBadgeClassName(...extra: Array<string | undefined | null | false>): string {
  return [UNI_BADGE_STYLE_CLASS, RE_STATUS_BADGE_CLASS, ...extra].filter(Boolean).join(' ');
}

/** 状态类 Tag（与 ConfigProvider 默认一致；可省略） */
export const STATUS_TAG_VARIANT = 'solid' as const;

/** 非状态标识 Tag（模式/编组/版本等）须显式使用，避免抢焦点 */
export const MARKER_TAG_VARIANT = 'filled' as const;

/**
 * 将 { text, color } 转为 Ant Design Tag 的 className / color / variant。
 * 草稿挂草稿类名，配色仍由 uni-badge-style 决定。
 */
export function resolveStatusTagDisplayProps(display: {
  text: string;
  color: string;
}): Pick<TagProps, 'className' | 'color' | 'variant'> {
  if (display.color === RE_STATUS_BADGE_DRAFT) {
    return {
      className: statusBadgeClassName(RE_STATUS_BADGE_DRAFT_CLASS),
      variant: STATUS_TAG_VARIANT,
    };
  }
  return { color: display.color, variant: STATUS_TAG_VARIANT, className: statusBadgeClassName() };
}

/**
 * 状态类徽章（默认 solid，与全局 ConfigProvider 一致）。
 * `color={RE_STATUS_BADGE_DRAFT}` 时自动挂草稿类名，勿把占位符当 antd 预设色。
 */
export function StatusTag({ variant = STATUS_TAG_VARIANT, color, className, ...rest }: TagProps) {
  const statusClassName = statusBadgeClassName(
    color === RE_STATUS_BADGE_DRAFT ? RE_STATUS_BADGE_DRAFT_CLASS : undefined,
    className,
  );
  if (color === RE_STATUS_BADGE_DRAFT) {
    return React.createElement(Tag, {
      ...rest,
      variant,
      className: statusClassName,
    });
  }
  return React.createElement(Tag, { variant, color, className: statusClassName, ...rest });
}

/**
 * 非状态标识徽章（模式/编组/版本/计数等）：强制 filled，不抢状态列焦点。
 */
export function MarkerTag({ variant: _variant, className, ...rest }: TagProps) {
  return React.createElement(Tag, {
    ...rest,
    className: ['re-marker-tag', className].filter(Boolean).join(' ') || undefined,
    variant: MARKER_TAG_VARIANT,
  });
}
