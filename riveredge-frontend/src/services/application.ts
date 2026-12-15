/**
 * 应用管理服务
 * 
 * 提供应用的 CRUD 操作和安装/卸载功能。
 * 注意：所有 API 自动过滤当前组织的应用
 */

import { apiRequest, buildWriteAuthHeaders } from './api';

export interface Application {
  uuid: string;
  tenant_id: number;
  name: string;
  code: string;
  description?: string;
  icon?: string;
  version?: string;
  changelog?: string;
  route_path?: string;
  entry_point?: string;
  menu_config?: Record<string, any>;
  permission_code?: string;
  is_system: boolean;
  /** 专用应用：仅平台绑定本组织后可在租户侧列出；平台管理员可见全部 */
  is_dedicated?: boolean;
  is_active: boolean;
  is_installed: boolean;
  is_pro?: boolean;
  /** 应用中心分类：base / industry / dedicated（来自 manifest） */
  market_category?: string | null;
  can_access?: boolean;
  is_custom_name: boolean;
  is_custom_sort: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ApplicationCreate {
  name: string;
  code: string;
  description?: string;
  icon?: string;
  version?: string;
  changelog?: string;
  route_path?: string;
  entry_point?: string;
  menu_config?: Record<string, any>;
  permission_code?: string;
  is_system?: boolean;
  is_active?: boolean;
  is_custom_name?: boolean;
  is_custom_sort?: boolean;
  sort_order?: number;
}

export interface ApplicationUpdate {
  name?: string;
  description?: string;
  icon?: string;
  version?: string;
  changelog?: string;
  route_path?: string;
  entry_point?: string;
  menu_config?: Record<string, any>;
  permission_code?: string;
  is_active?: boolean;
  is_custom_name?: boolean;
  is_custom_sort?: boolean;
  sort_order?: number;
}

/** 扫描接口应快速返回；超时中止以免按钮长时间 loading */
const SCAN_APPLICATIONS_TIMEOUT_MS = 90_000;

async function postApplicationsScan(): Promise<Application[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCAN_APPLICATIONS_TIMEOUT_MS);
  try {
    return await apiRequest<Application[]>('/core/applications/scan', {
      method: 'POST',
      signal: controller.signal,
    });
  } catch (e: any) {
    const aborted =
      e?.name === 'AbortError' ||
      e?.originalError?.name === 'AbortError' ||
      /aborted/i.test(String(e?.message || ''));
    if (aborted) {
      throw new Error(
        `扫描应用超时（超过 ${SCAN_APPLICATIONS_TIMEOUT_MS / 1000} 秒），请查看后端日志或稍后重试`,
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 扫描并注册应用
 *
 * 从 riveredge-backend/src/apps 扫描 manifest.json 并注册到数据库。
 * 用于生产环境首次部署或应用中心为空时。
 *
 * @returns 已注册的应用列表
 */
export async function scanApplications(): Promise<Application[]> {
  return postApplicationsScan();
}

/**
 * 获取应用列表
 * 
 * 自动过滤当前组织的应用。
 * 
 * @param params - 查询参数
 * @returns 应用列表
 */
/** 同参 in-flight 合并。应用中心一次打开会并行打出多条相同列表，打满连接池后整页超时。 */
const _applicationListInflight = new Map<string, Promise<Application[]>>();

/** 扫描写入后丢掉进行中的列表，避免刷新仍拿到扫描前的结果（占位版本 PRO）。 */
export function clearApplicationListInflight(): void {
  _applicationListInflight.clear();
}

export async function getApplicationList(params?: {
  skip?: number;
  limit?: number;
  is_installed?: boolean;
  is_active?: boolean;
}): Promise<Application[]> {
  const inflightKey = JSON.stringify(params ?? {});
  const existing = _applicationListInflight.get(inflightKey);
  if (existing) return existing;

  const pending = apiRequest<Application[]>('/core/applications', {
    params,
  }).finally(() => {
    if (_applicationListInflight.get(inflightKey) === pending) {
      _applicationListInflight.delete(inflightKey);
    }
  });
  _applicationListInflight.set(inflightKey, pending);
  return pending;
}

/**
 * 已启用应用列表的 React Query 真源 key（须含 tenantId，切换组织不可复用）。
 * 各处须共用此 key，否则会并行打爆 /applications/installed 导致超时。
 */
export function installedApplicationsQueryKey(
  tenantId: string | null | undefined,
): readonly ['installedApplications', { is_active: true; tenantId: string | null }] {
  return ['installedApplications', { is_active: true, tenantId: tenantId ?? null }] as const;
}

/** 同参 in-flight 合并，防止壳层多 hook 在 query key 未对齐时并发打穿后端 */
const _installedListInflight = new Map<string, Promise<Application[]>>();

/**
 * 获取已安装的应用列表
 * 
 * @param params - 查询参数
 * @returns 已安装的应用列表
 */
export async function getInstalledApplicationList(params?: {
  is_active?: boolean;
}): Promise<Application[]> {
  const inflightKey = JSON.stringify(params ?? {});
  const existing = _installedListInflight.get(inflightKey);
  if (existing) return existing;

  const pending = apiRequest<Application[]>('/core/applications/installed', {
    params,
    // 壳层启动接口。15 秒在库稍忙时会整页失败；放宽到 30 秒，超时仍不自动连打。
    timeoutMs: 30_000,
    maxRetries: 1,
  }).finally(() => {
    if (_installedListInflight.get(inflightKey) === pending) {
      _installedListInflight.delete(inflightKey);
    }
  });
  _installedListInflight.set(inflightKey, pending);
  return pending;
}

/**
 * 获取应用详情
 * 
 * 自动验证组织权限：只能获取当前组织的应用。
 * 
 * @param applicationUuid - 应用 UUID
 * @returns 应用信息
 */
export async function getApplicationByUuid(applicationUuid: string): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}`);
}

/**
 * 创建应用
 * 
 * 自动设置当前组织的 tenant_id。
 * 
 * @param data - 应用创建数据
 * @returns 创建的应用信息
 */
export async function createApplication(data: ApplicationCreate): Promise<Application> {
  return apiRequest<Application>('/core/applications', {
    method: 'POST',
    data,
  });
}

/**
 * 更新应用
 * 
 * 自动验证组织权限：只能更新当前组织的应用。
 * 
 * @param applicationUuid - 应用 UUID
 * @param data - 应用更新数据
 * @returns 更新后的应用信息
 */
export async function updateApplication(
  applicationUuid: string,
  data: ApplicationUpdate
): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}`, {
    method: 'PUT',
    data,
  });
}

/**
 * 删除应用
 * 
 * 自动验证组织权限：只能删除当前组织的应用。
 * 系统应用不可删除。
 * 
 * @param applicationUuid - 应用 UUID
 */
export async function deleteApplication(applicationUuid: string): Promise<void> {
  return apiRequest<void>(`/core/applications/${applicationUuid}`, {
    method: 'DELETE',
  });
}

/**
 * 安装应用
 * 
 * @param applicationUuid - 应用 UUID
 * @returns 安装后的应用信息
 */
export async function installApplication(applicationUuid: string): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}/install`, {
    method: 'POST',
  });
}

/**
 * 卸载应用
 * 
 * 系统应用不可卸载。
 * 
 * @param applicationUuid - 应用 UUID
 * @returns 卸载后的应用信息
 */
export async function uninstallApplication(applicationUuid: string): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}/uninstall`, {
    method: 'POST',
  });
}

/**
 * 启用应用
 * 
 * @param applicationUuid - 应用 UUID
 * @returns 启用后的应用信息
 */
export async function enableApplication(applicationUuid: string): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}/enable`, {
    method: 'POST',
  });
}

/**
 * 禁用应用
 * 
 * @param applicationUuid - 应用 UUID
 * @returns 禁用后的应用信息
 */
export async function disableApplication(applicationUuid: string): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}/disable`, {
    method: 'POST',
  });
}

/**
 * 使用 Key 激活 PRO 应用访问权限
 *
 * @param applicationUuid - 应用 UUID
 * @param key - 激活 Key（仅用于校验，服务端不会保存明文）
 * @returns 激活后的应用信息
 */
export async function activateProApplication(
  applicationUuid: string,
  licenseKey: string
): Promise<Application> {
  return apiRequest<Application>(`/core/applications/${applicationUuid}/activate-pro`, {
    method: 'POST',
    data: { license_key: licenseKey },
  });
}

/**
 * 扫描插件目录并自动注册插件应用
 *
 * 从 riveredge-apps 目录扫描所有插件的 manifest.json 文件，
 * 自动在数据库中创建或更新应用记录。
 *
 * @returns 已注册的应用列表
 */
export async function scanPlugins(): Promise<Application[]> {
  return postApplicationsScan();
}

/**
 * 同步应用清单配置
 *
 * 从后端应用的 manifest.json 文件同步菜单配置到数据库。
 * 解决应用菜单更新后需要重新安装的问题。
 *
 * @param appCode - 应用代码
 * @returns 同步结果
 */
function formatSyncManifestApiError(
  errorData: unknown,
  status: number,
  statusText: string,
): string {
  if (!errorData || typeof errorData !== 'object') {
    return `HTTP ${status}: ${statusText}`;
  }
  const body = errorData as Record<string, unknown>;
  if (typeof body.detail === 'string' && body.detail.trim()) {
    return body.detail;
  }
  const err = body.error;
  if (err && typeof err === 'object') {
    const nested = err as Record<string, unknown>;
    const details = nested.details;
    if (details && typeof details === 'object') {
      const detailMessage = (details as Record<string, unknown>).message;
      if (typeof detailMessage === 'string' && detailMessage.trim()) {
        return detailMessage;
      }
    }
    if (typeof nested.message === 'string' && nested.message.trim()) {
      return nested.message;
    }
  }
  return `HTTP ${status}: ${statusText}`;
}

/** 全量同步实测约 200–240s（534 菜单 + 权限/接管）；须高于后端慢请求，避免前端先 abort 看起来像卡住 */
const SYNC_ALL_MANIFESTS_AND_MENUS_TIMEOUT_MS = 360_000;

export const MENU_SYNC_STATUS_QUERY_KEY = ['menuSyncStatus'] as const;

export type MenuSyncStatus = {
  needs_sync: boolean;
  stale_app_count: number;
  stale_app_codes: string[];
  manifest_fingerprint: string;
};

/** 检测已启用应用菜单是否与当前 manifest 一致（租户管理员登录提示用） */
export async function getMenuSyncStatus(): Promise<MenuSyncStatus | null> {
  try {
    return await apiRequest<MenuSyncStatus>('/core/applications/menu-sync-status');
  } catch (error: unknown) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    // 非组织管理员：静默跳过，避免弹全局 403
    if (status === 403) {
      return null;
    }
    throw error;
  }
}

export type SyncAllManifestsAndMenusResult = {
  success: boolean;
  message: string;
  manifest_synced: number;
  manifest_total: number;
  manifest_errors: Array<{ code: string; detail: string }>;
  /** 库内已登记但 src/apps 未部署 manifest 的应用（PRO 未 compose），不参与同步 */
  skipped_not_deployed?: string[];
  menu_count?: number;
};

export type SyncAllManifestsAndMenusOptions = {
  /** 菜单管理「恢复默认」：清除行内排序并回写 manifest 默认序 */
  resetTenantMenuSort?: boolean;
};

/** 批量从 manifest 刷新清单并一次性同步菜单（应用中心「一键同步菜单」） */
export async function syncAllManifestsAndMenus(
  options?: SyncAllManifestsAndMenusOptions,
): Promise<SyncAllManifestsAndMenusResult> {
  const baseUrl = window.location.origin;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_ALL_MANIFESTS_AND_MENUS_TIMEOUT_MS);
  const resetQuery =
    options?.resetTenantMenuSort === true ? '?reset_tenant_menu_sort=true' : '';
  try {
    const response = await fetch(
      `${baseUrl}/api/v1/core/applications/sync-all-manifests-and-menus${resetQuery}`,
      {
      method: 'POST',
      headers: buildWriteAuthHeaders(),
      signal: controller.signal,
    },
    );
    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      throw new Error(formatSyncManifestApiError(errorData, response.status, response.statusText));
    }
    return (await response.json()) as SyncAllManifestsAndMenusResult;
  } catch (e: any) {
    const aborted =
      e?.name === 'AbortError' ||
      e?.originalError?.name === 'AbortError' ||
      /aborted/i.test(String(e?.message || ''));
    if (aborted) {
      throw new Error(
        `菜单同步超时（超过 ${SYNC_ALL_MANIFESTS_AND_MENUS_TIMEOUT_MS / 1000} 秒），请查看后端日志或稍后重试`,
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function syncApplicationManifest(appCode: string): Promise<{
  success: boolean;
  message: string;
  data?: any;
}> {
  // ⚠️ 特殊处理：sync-manifest API 返回的是 { success: true, message: ..., data: ... }
  // 但 apiRequest 会返回 data 字段的内容，我们需要整个响应对象
  const baseUrl = window.location.origin;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SYNC_ALL_MANIFESTS_AND_MENUS_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/api/v1/core/applications/sync-manifest/${appCode}`, {
      method: 'POST',
      headers: buildWriteAuthHeaders(),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      throw new Error(formatSyncManifestApiError(errorData, response.status, response.statusText));
    }

    return (await response.json()) as { success: boolean; message: string; data?: any };
  } catch (e: any) {
    const aborted =
      e?.name === 'AbortError' ||
      e?.originalError?.name === 'AbortError' ||
      /aborted/i.test(String(e?.message || ''));
    if (aborted) {
      throw new Error(
        `菜单同步超时（超过 ${SYNC_ALL_MANIFESTS_AND_MENUS_TIMEOUT_MS / 1000} 秒），请查看后端日志或稍后重试`,
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export type AppCenterCategory = 'basic' | 'pro' | 'industry' | 'dedicated';

export interface ApplicationCenterCategoryPermission {
  allow_self_service_toggle: boolean;
}

export interface ApplicationCenterEffectiveCategory {
  allow_self_service_toggle: boolean;
  package_allows: boolean;
  can_self_service_toggle: boolean;
}

export interface ApplicationCenterCapabilities {
  is_infra_admin: boolean;
  is_tenant_admin: boolean;
  /** 组织管理员 / 平台管理员 / 具备 system:application:update 时为 true */
  can_manage_lifecycle?: boolean;
  category_permissions: Record<AppCenterCategory, ApplicationCenterCategoryPermission>;
  package: {
    allow_pro_apps: boolean;
    allowed_app_codes: string[];
  };
  effective: Record<AppCenterCategory, ApplicationCenterEffectiveCategory>;
}

/** 当前组织应用中心自主启停能力（分类权限 + 套餐 PRO 硬顶） */
export async function getApplicationCenterCapabilities(): Promise<ApplicationCenterCapabilities> {
  return apiRequest<ApplicationCenterCapabilities>('/core/applications/center-capabilities');
}

