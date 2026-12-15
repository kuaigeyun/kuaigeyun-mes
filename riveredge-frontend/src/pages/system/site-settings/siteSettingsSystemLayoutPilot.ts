/**
 * 站点设置「系统设置」Tab 主流排版试点开关。
 * 设为 false 即回退为原先单列卡片堆叠（不删试点文件即可保留代码）。
 */
export const SITE_SETTINGS_SYSTEM_LAYOUT_PILOT = true;

export const SITE_SETTINGS_SYSTEM_SECTION_IDS = {
  function: 'site-settings-system-function',
  security: 'site-settings-system-security',
  ui: 'site-settings-system-ui',
  appearance: 'site-settings-system-appearance',
  network: 'site-settings-system-network',
  password: 'site-settings-system-password',
} as const;