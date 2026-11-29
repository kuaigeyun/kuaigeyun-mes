import type React from 'react';
import type { GlobalToken } from 'antd/es/theme/interface';

/** 模块看板 / 工作台面板统一外表面（与 ModuleShortcutGrid 一致） */
export function modulePanelSurfaceStyle(token: GlobalToken): React.CSSProperties {
  return {
    borderRadius: token.borderRadiusLG,
    border: `1px solid ${token.colorBorderSecondary}`,
    boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.03)',
  };
}

/** 模块看板 KPI 卡 body 统一高度（与采购/销售等标准三卡一致） */
export const MODULE_KPI_CARD_BODY_HEIGHT = 128;

export const MODULE_KPI_CARD_BODY_STYLE: React.CSSProperties = {
  padding: '14px 20px',
  color: '#fff',
  height: MODULE_KPI_CARD_BODY_HEIGHT,
  minHeight: MODULE_KPI_CARD_BODY_HEIGHT,
  maxHeight: MODULE_KPI_CARD_BODY_HEIGHT,
  boxSizing: 'border-box',
  display: 'flex',
  alignItems: 'center',
  flex: 1,
  overflow: 'hidden',
};

/** 瀑布流事项卡（ModuleActionPanel masonry）正文槽位高度（固定，超出滚动） */
export const MODULE_MASONRY_ACTION_BODY_MIN_HEIGHT = 220;

/** ProCard 标题区含分隔线约占高度 */
export const MODULE_PANEL_HEADER_BLOCK_HEIGHT = 49;

/** 瀑布流事项卡外框最低高度 = 标题区 + 正文槽位 */
export const MODULE_MASONRY_ACTION_CARD_MIN_HEIGHT =
  MODULE_PANEL_HEADER_BLOCK_HEIGHT + MODULE_MASONRY_ACTION_BODY_MIN_HEIGHT;

/** 图表卡（ModuleChartPanel）正文默认最小高度；fitContent 面板不应用 */
export const MODULE_CHART_PANEL_BODY_MIN_HEIGHT = 280;

export const MODULE_CENTER_GUTTER = 16;

/** 模块中心事项卡空态统一 i18n key（zh-CN：暂无数据） */
export const MODULE_CENTER_EMPTY_TEXT_KEY = 'common.noData';

/** 模块看板 action / chart 面板标题统一字号 */
export const MODULE_PANEL_TITLE_FONT_SIZE = 16;
export const MODULE_PANEL_TITLE_STYLE: React.CSSProperties = {
  fontSize: MODULE_PANEL_TITLE_FONT_SIZE,
  fontWeight: 600,
  lineHeight: '24px',
};