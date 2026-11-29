import React, { Children } from 'react';
import { Col, Table, theme } from 'antd';
import { ProCard } from '@ant-design/pro-components';
import {
  MODULE_MASONRY_ACTION_BODY_MIN_HEIGHT,
  MODULE_MASONRY_ACTION_CARD_MIN_HEIGHT,
  MODULE_PANEL_TITLE_STYLE,
} from './constants';
import './module-center.less';

export type ModuleActionPanelBodyVariant = 'default' | 'table';

export interface ModuleActionPanelProps {
  title: string;
  extra?: React.ReactNode;
  lg?: number;
  xs?: number;
  children: React.ReactNode;
  loading?: boolean;
  /** ModuleActionMasonry balanced 装箱权重；默认 2 */
  masonryWeight?: number;
  /** grid：Ant Row 栅格；masonry：ModuleActionMasonry 纵列瀑布流内块 */
  layout?: 'grid' | 'masonry';
  /** masonry 正文 min-height；默认 MODULE_MASONRY_ACTION_BODY_MIN_HEIGHT；传 0 则不设 */
  bodyMinHeight?: number;
  /**
   * 正文区样式：table 贴边无内边距（单子元素 Ant Table 时自动判定）
   * @default default
   */
  bodyVariant?: ModuleActionPanelBodyVariant;
}

function isAntTableElement(child: React.ReactNode): boolean {
  if (!React.isValidElement(child)) return false;
  if (child.type === Table) return true;
  const type = child.type as { displayName?: string; name?: string };
  return type?.displayName === 'Table' || type?.name === 'Table';
}

function resolveBodyVariant(
  children: React.ReactNode,
  bodyVariant?: ModuleActionPanelBodyVariant,
): ModuleActionPanelBodyVariant {
  if (bodyVariant) return bodyVariant;
  const items = Children.toArray(children).filter(Boolean);
  if (items.length !== 1) return 'default';
  if (isAntTableElement(items[0])) {
    return 'table';
  }
  return 'default';
}

export function ModuleActionPanel({
  title,
  extra,
  lg = 12,
  xs = 24,
  children,
  loading,
  layout = 'grid',
  bodyMinHeight = MODULE_MASONRY_ACTION_BODY_MIN_HEIGHT,
  bodyVariant,
}: ModuleActionPanelProps) {
  const { token } = theme.useToken();
  const resolvedVariant = resolveBodyVariant(children, bodyVariant);
  const isTableBody = layout === 'masonry' && resolvedVariant === 'table';
  const isMasonry = layout === 'masonry';
  const masonryBodyStyle =
    isMasonry && bodyMinHeight > 0
      ? {
          flex: 1,
          minHeight: bodyMinHeight,
          overflow: 'auto',
          boxSizing: 'border-box' as const,
        }
      : {};
  const bodyPadding = isTableBody ? 0 : 8 ;

  const card = (
    <ProCard
      className={[
        'detail-drawer-section-title-accent',
        isMasonry ? 'module-action-panel--masonry' : '',
        isTableBody ? 'module-action-panel--table-body' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      title={title}
      headerBordered
      bordered
      loading={loading}
      style={{
        borderRadius: token.borderRadiusLG,
        boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.03)',
        ...(layout === 'grid'
          ? { height: '100%' }
          : {
              flex: 1,
              width: '100%',
              minHeight: MODULE_MASONRY_ACTION_CARD_MIN_HEIGHT,
            }),
      }}
      styles={{
        header: { minHeight: 48, paddingBlock: 12, paddingInline: 16 },
        title: MODULE_PANEL_TITLE_STYLE,
        body: {
          padding: isTableBody ? 0 : bodyPadding,
          paddingInline: isTableBody ? 0 : undefined,
          ...masonryBodyStyle,
        },
      }}
      extra={extra}
    >
      {isMasonry ? (
        <div className="module-action-panel__body-inner">{children}</div>
      ) : (
        children
      )}
    </ProCard>
  );

  if (layout === 'masonry') {
    return (
      <div
        className="module-action-masonry-panel-host"
        style={{
          width: '100%',
          minWidth: 0,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100%',
          alignSelf: 'stretch',
        }}
      >
        {card}
      </div>
    );
  }

  return (
    <Col xs={xs} lg={lg} style={{ minWidth: 0 }}>
      {card}
    </Col>
  );
}

export default ModuleActionPanel;
ModuleActionPanel.displayName = 'ModuleActionPanel';