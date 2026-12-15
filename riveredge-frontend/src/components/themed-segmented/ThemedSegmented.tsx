/**
 * 统一分段控制器主题：通过 ConfigProvider 的组件 token 设置选中态，
 * 与 thumb 动画同源，避免手写 .item-selected 样式在切换后失效。
 */

import React, { useMemo } from 'react';
import { ConfigProvider, Segmented, theme } from 'antd';
import type { SegmentedProps } from 'antd';
import type { ThemeConfig } from 'antd/es/config-provider/context';
import {
  computeSegmentedInsetBorderRadius,
  getUniToolbarControlShellStyle,
  UNI_TOOLBAR_CONTROL_HEIGHT,
  UNI_TOOLBAR_SEGMENTED_CLASS,
  UNI_TOOLBAR_SEGMENTED_TRACK_PADDING,
} from '../uni-search/toolbarChrome';
import {
  uniSegmentStyleClass,
  type UniSegmentStyleName,
} from '../uni-segment-style';

export const THEMED_SEGMENTED_CLASS = 'themed-segmented';

export type { UniSegmentStyleName };

export type ThemedSegmentedProps<ValueType = string | number> = SegmentedProps<ValueType> & {
  /** 轨道使用卡片白底（colorBgContainer），适合灰底工具栏上的分段选择 */
  surfaceBackground?: boolean;
  /**
   * 四档之一。不传时：`block` 为标准大小适应容器，`size="small"` 为紧凑大小适应文字，
   * 带 `form-field-segmented-sm` 为标题专用，其余为标准大小适应文字。
   */
  variant?: UniSegmentStyleName;
};

function resolveUniSegmentStyleName(
  variant: UniSegmentStyleName | undefined,
  className: string | undefined,
  size: SegmentedProps['size'],
  block: boolean | undefined,
): UniSegmentStyleName {
  if (variant) {
    return variant;
  }
  if (className?.includes('form-field-segmented-sm')) {
    return 'title';
  }
  if (size === 'small') {
    return 'compact-text';
  }
  if (block) {
    return 'standard-container';
  }
  return 'standard-text';
}

export function useSegmentedComponentTheme(_options?: {
  surfaceBackground?: boolean;
}): ThemeConfig {
  const { token } = theme.useToken();
  const trackPadding = UNI_TOOLBAR_SEGMENTED_TRACK_PADDING;
  const insetBorderRadius = computeSegmentedInsetBorderRadius(token.borderRadius, trackPadding);
  return useMemo(() => {
    const radiusTokens: ThemeConfig = {
      token: {
        /** middle / sm 档 thumb 与选项内圆角，跟随系统 borderRadius 而非 antd 封顶的 borderRadiusSM */
        borderRadiusSM: insetBorderRadius,
        borderRadiusXS: insetBorderRadius,
      },
    };
    return {
      ...radiusTokens,
      components: {
        Segmented: {
          trackBg: 'transparent',
          trackPadding: UNI_TOOLBAR_SEGMENTED_TRACK_PADDING,
          itemColor: token.colorTextSecondary,
          itemHoverColor: token.colorText,
          itemHoverBg: token.colorFillTertiary,
          /** 选中态：实心主题色 + 浅色文字（与 thumb 同源 token，切换不丢样式） */
          itemSelectedBg: token.colorPrimary,
          itemSelectedColor: token.colorTextLightSolid,
        },
      },
    };
  }, [
    insetBorderRadius,
    token.colorFillTertiary,
    token.colorTextSecondary,
    token.colorText,
    token.colorPrimary,
    token.colorTextLightSolid,
  ]);
}

function ThemedSegmentedInner<ValueType = string | number>(
  { surfaceBackground, variant, block, style, className, size, ...props }: ThemedSegmentedProps<ValueType>,
  ref: React.ForwardedRef<HTMLDivElement>,
) {
    const { token } = theme.useToken();
    const segmentedTheme = useSegmentedComponentTheme({ surfaceBackground });
    const styleName = resolveUniSegmentStyleName(variant, className, size, block);
    const isStandard = styleName === 'standard-container' || styleName === 'standard-text';
    const shellHeight = token.controlHeight ?? UNI_TOOLBAR_CONTROL_HEIGHT;
    return (
      <ConfigProvider theme={segmentedTheme}>
        <Segmented<ValueType>
          ref={ref}
          block={styleName === 'standard-container'}
          size={
            styleName === 'title'
              ? undefined
              : styleName === 'compact-text'
                ? 'small'
                : size === 'small'
                  ? 'medium'
                  : size
          }
          className={
            [
              THEMED_SEGMENTED_CLASS,
              uniSegmentStyleClass(styleName),
              surfaceBackground && isStandard ? UNI_TOOLBAR_SEGMENTED_CLASS : '',
              surfaceBackground && isStandard && size === 'large' ? 'uni-toolbar-segmented--lg' : '',
              className,
            ]
              .filter(Boolean)
              .join(' ')
          }
          style={
            surfaceBackground && isStandard
              ? {
                  ...getUniToolbarControlShellStyle(token),
                  height: shellHeight,
                  display: styleName === 'standard-container' ? 'flex' : 'inline-flex',
                  alignItems: 'center',
                  width: styleName === 'standard-container' ? '100%' : undefined,
                  padding: UNI_TOOLBAR_SEGMENTED_TRACK_PADDING,
                  ...style,
                }
              : style
          }
          {...props}
        />
      </ConfigProvider>
    );
}

const ThemedSegmentedWithRef = React.forwardRef(ThemedSegmentedInner);
ThemedSegmentedWithRef.displayName = 'ThemedSegmented';

export const ThemedSegmented = ThemedSegmentedWithRef as <ValueType = string | number>(
  props: ThemedSegmentedProps<ValueType> & React.RefAttributes<HTMLDivElement>,
) => React.ReactElement;
