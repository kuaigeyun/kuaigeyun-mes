/**
 * 平台设置API服务
 *
 * 提供平台设置相关的API调用接口
 *
 * @author Auto (AI Assistant)
 * @date 2026-01-06
 */

import { api, apiRequest } from './api';
import { webClientChannelHeaders } from '../utils/clientChannel';

/**
 * 平台设置接口定义
 */
export interface PlatformSettings {
  id?: number;
  platform_name: string;
  platform_name_en?: string;
  platform_logo?: string | null;
  favicon?: string | null;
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
  /** Gitee OAuth Client ID（平台级） */
  gitee_oauth_client_id?: string | null;
  /** 是否已配置 Client Secret（不回传明文） */
  gitee_oauth_client_secret_configured?: boolean;
  enable_register?: boolean;
  /** 站点时区（infra_settings.TIMEZONE，只读；写入 configs.timezone） */
  timezone?: string;
  created_at?: string;
  updated_at?: string;
}

export interface PlatformSettingsUpdateRequest {
  platform_name?: string;
  platform_name_en?: string;
  platform_logo?: string | null;
  favicon?: string | null;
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
  gitee_oauth_client_id?: string | null;
  /** 省略或空字符串表示不修改已有密钥 */
  gitee_oauth_client_secret?: string | null;
  enable_register?: boolean;
}

/**
 * 获取平台设置
 */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  return api.get<PlatformSettings>('/infra/platform-settings');
}

/**
 * 更新平台设置
 */
export async function updatePlatformSettings(
  data: PlatformSettingsUpdateRequest
): Promise<PlatformSettings> {
  return api.put<PlatformSettings>('/infra/platform-settings', data);
}

/**
 * 创建平台设置
 */
export async function createPlatformSettings(
  data: PlatformSettings
): Promise<PlatformSettings> {
  return api.post<PlatformSettings>('/infra/platform-settings', data);
}

/** 默认平台设置（API 失败时降级使用） */
const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platform_name: 'RiverEdge SaaS Framework',
  theme_color: '#1890ff',
};

/**
 * 获取平台设置（公开接口，不需要认证）
 * 用于登录页等公开页面
 * API 失败时返回默认值，确保登录页可加载
 */
export async function getPlatformSettingsPublic(): Promise<PlatformSettings> {
  try {
    const response = await fetch('/api/v1/infra/platform-settings/public');
    if (!response.ok) {
      return DEFAULT_PLATFORM_SETTINGS;
    }
    return response.json();
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

/** 平台版本信息（用于悬浮按钮） */
export interface PlatformVersion {
  build_time: string;
  /** 当前运行代码的短 commit，未注入或旧版后端时可能缺省 */
  git_commit?: string;
  /** 当前运行代码所在的 Git 分支：develop=开发版 / prod=生产版；旧版后端不返回 */
  git_branch?: string;
  git_latest_commit_time: string;
  git_repo_url: string;
  iteration_notice?: string;
}

function resolveBuildTime(): string {
  // 仅用于前端兜底（后端不可用时），避免生产每次刷新都动态变化
  const globalBuildTime =
    typeof __BUILD_TIME__ !== 'undefined' && typeof __BUILD_TIME__ === 'string'
      ? __BUILD_TIME__
      : '';
  const envBuildTime = typeof import.meta.env.VITE_BUILD_TIME === 'string' ? import.meta.env.VITE_BUILD_TIME : '';
  const value = (globalBuildTime || envBuildTime || '').trim();
  return value || '-';
}

/**
 * 获取平台版本与迭代信息（公开接口）
 * 用于右下角悬浮按钮展示
 */
export async function getPlatformVersion(): Promise<PlatformVersion> {
  const fallbackBuildTime = resolveBuildTime();
  try {
    const response = await fetch('/api/v1/infra/platform/version');
    let data: PlatformVersion;
    if (!response.ok) {
      data = getDefaultVersion();
    } else {
      data = await response.json();
    }
    // 优先使用后端返回的发布时刻；仅后端缺失时才使用前端兜底
    return {
      ...data,
      build_time: (data.build_time || '').trim() || fallbackBuildTime,
    };
  } catch {
    const data = getDefaultVersion();
    return {
      ...data,
      build_time: (data.build_time || '').trim() || fallbackBuildTime,
    };
  }
}

function getDefaultVersion(): PlatformVersion {
  const sha = import.meta.env.VITE_GIT_SHA;
  const buildTime = resolveBuildTime();
  return {
    build_time: buildTime,
    git_commit: typeof sha === 'string' && sha ? sha : '',
    git_latest_commit_time: '-',
    git_repo_url: 'https://gitee.com/kuaigeyun/kuaigeyun',
  };
}

/** 构建来源状态 */
export type BuildProvenanceStatus =
  | 'official_self_hosted'
  | 'official_unknown_commit'
  | 'unverified_commit'
  | 'unverified_build'
  | 'unknown';

/** 构建来源与可选统计配置 */
export interface BuildProvenance {
  status: BuildProvenanceStatus;
  git_commit: string;
  build_time: string;
  build_git_remote: string;
  build_git_branch: string;
  build_git_remote_is_official: boolean;
  official_repos: string[];
  official_site: string;
  install_instance_id: string;
  telemetry_enabled: boolean;
  telemetry_disclosure_path: string;
  registered: boolean;
  registry_summary_admin_available?: boolean;
}

export interface InstallRegisterPayload {
  install_instance_id: string;
  git_commit?: string;
  build_time?: string;
  provenance_status?: string;
  app_version?: string;
  build_git_remote?: string;
  build_git_branch?: string;
  host_hint?: string;
}

export interface InstallRegisterResult {
  registered: boolean;
  reason?: string;
  official_repos?: string[];
  official_site?: string;
  message?: string;
}

/**
 * 获取构建来源信息（公开接口）
 */
export async function getBuildProvenance(): Promise<BuildProvenance | null> {
  try {
    const response = await fetch('/api/v1/infra/platform/provenance');
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

/**
 * 可选实例登记（公开接口，失败静默由调用方处理）
 */
export async function registerInstallInstance(
  payload: InstallRegisterPayload
): Promise<InstallRegisterResult | null> {
  try {
    const response = await fetch('/api/v1/infra/install/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...webClientChannelHeaders(),
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

const OFFICIAL_REPO_BLOB_BASE = 'https://gitee.com/kuaigeyun/kuaigeyun/blob/develop';

/** 遥测披露文档外链（仓库内 docs 路径） */
export function getTelemetryDisclosureUrl(path = 'docs/telemetry-disclosure.md'): string {
  return `${OFFICIAL_REPO_BLOB_BASE}/${path.replace(/^\//, '')}`;
}

export interface InstallRepoSummaryItem {
  build_git_remote: string;
  instance_count: number;
  last_seen_at?: string | null;
}

export interface InstallRepoSummary {
  non_official_remotes: InstallRepoSummaryItem[];
  official_remote_count: number;
  disclaimer: string;
}

/** 构建来源汇总（仅 kuaigeyun.com 官方 SaaS + 平台超管） */
export async function getInstallRepoSummary(): Promise<InstallRepoSummary> {
  return apiRequest<InstallRepoSummary>('/infra/install/repo-summary', {
    method: 'GET',
  });
}
