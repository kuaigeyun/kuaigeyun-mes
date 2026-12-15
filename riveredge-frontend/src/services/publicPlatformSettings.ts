/**
 * 登录页专用公开平台设置（轻量）
 */

import { resolveTenantDomainFromUrl } from '../utils/tenantDomainAccess';

export interface PlatformSettings {
  id?: number;
  platform_name: string;
  platform_name_en?: string;
  platform_logo?: string;
  favicon?: string;
  platform_description?: string;
  platform_contact_email?: string;
  platform_contact_phone?: string;
  platform_website?: string;
  login_title?: string;
  login_title_en?: string;
  login_content?: string;
  login_content_en?: string;
  login_decoration_image?: string;
  login_decoration_lottie_json?: string;
  login_background_image?: string;
  login_decoration_enabled?: boolean;
  login_decoration_lottie_enabled?: boolean;
  login_background_lines_enabled?: boolean;
  login_background_enabled?: boolean;
  /** 登录页 Logo 是否显示圆形背景 */
  login_logo_show_background?: boolean;
  /** 登录页 Logo 显示比例：original 或 square */
  login_logo_aspect?: string;
  /** 登录页 Logo 高度（像素），宽度按比例锁定 */
  login_logo_height?: number;
  /** 登录页内容容器宽度（像素） */
  login_content_width?: number;
  /** 登录页左栏文字：auto、light 或 dark */
  login_text_tone?: string;
  icp_license?: string;
  icp_license_en?: string;
  theme_color?: string;
  /** 登录页左栏背景色；空则左栏使用主题色 */
  login_left_background_color?: string;
  /** 登录页左栏是否加同色渐变暗影 */
  login_left_gradient_enabled?: boolean;
  tenant_auto_approve?: boolean;
  /** 平台默认登录租户（私有单体部署可跳过企微选组织） */
  default_tenant_id?: number | null;
  float_button_enabled?: boolean;
  /** 是否显示顶栏用户菜单中的版权声明入口 */
  copyright_menu_enabled?: boolean;
  /** 是否显示应用中心定制应用空态的商务咨询二维码（默认否） */
  custom_apps_contact_qr_enabled?: boolean;
  /** 是否接受被搜索引擎收录（默认是） */
  search_engine_indexing_enabled?: boolean;
  login_guest_enabled?: boolean;
  login_client_win_enabled?: boolean;
  login_client_android_enabled?: boolean;
  login_quick_enabled?: boolean;
  login_quick_providers?: Record<string, boolean>;
  enable_register?: boolean;
  /** 站点时区（infra_settings.TIMEZONE，只读；写入 configs.timezone） */
  timezone?: string;
  created_at?: string;
  updated_at?: string;
}

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platform_name: 'RiverEdge SaaS Framework',
  theme_color: '#1890ff',
};

/** 登录页拉取公开设置；失败或 HTTP 非 2xx 时返回 null（勿用默认开关冒充已开启）。 */
export async function fetchPlatformSettingsPublic(): Promise<PlatformSettings | null> {
  try {
    const url = new URL('/api/v1/infra/platform-settings/public', window.location.origin);
    const tenantDomain = resolveTenantDomainFromUrl();
    if (tenantDomain) {
      url.searchParams.set('tenant_domain', tenantDomain);
    }
    const response = await fetch(url.toString());
    if (!response.ok) return null;
    return (await response.json()) as PlatformSettings;
  } catch {
    return null;
  }
}

export async function getPlatformSettingsPublic(): Promise<PlatformSettings> {
  const data = await fetchPlatformSettingsPublic();
  return data ?? DEFAULT_PLATFORM_SETTINGS;
}

/** 登录页底部能力：须 API 成功且字段显式为 true 才展示 */
export function isLoginPageFeatureExplicitlyEnabled(
  settings: PlatformSettings | null | undefined,
  settingsLoadedFromApi: boolean,
  field:
    | 'login_guest_enabled'
    | 'login_quick_enabled'
    | 'login_client_win_enabled'
    | 'login_client_android_enabled'
    | 'enable_register',
): boolean {
  if (!settingsLoadedFromApi || !settings) return false;
  return settings[field] === true;
}

