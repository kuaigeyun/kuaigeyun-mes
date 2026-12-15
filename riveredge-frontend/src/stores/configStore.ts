import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { updateSiteSetting } from '../services/siteSetting';
import { getTenantId } from '../utils/auth';
import { queryClient } from '../config/queryClient';
import {
  buildSiteSettingQueryKey,
  fetchSiteSettingRecord,
  siteSettingQueryOptions,
} from '../config/sessionQueries';

/**
 * 系统配置状态接口
 */
interface ConfigState {
  configs: {
    // 安全与会话
    'security.token_check_interval': number;
    'security.inactivity_timeout': number;
    'security.user_cache_time': number;
    
    // 界面与交互
    'ui.max_tabs': number;
    'ui.default_page_size': number;
    'ui.table_loading_delay': number;
    'ui.theme.primary_color': string;
    
    // 网络与系统
    'network.timeout': number;
    'system.max_retries': number;
    
    // 允许任意其他配置
    [key: string]: any;
  };
  
  loading: boolean;
  initialized: boolean;
  
  // Actions（force=true 时忽略「已初始化」短路，用于站点设置保存后刷新全局配置）
  fetchConfigs: (force?: boolean) => Promise<void>;
  /**
   * 直接以外部已获取的 site settings 对象初始化 store（供 themeStore 复用）。
   * 标记 initialized=true 后，后续 fetchConfigs 会短路，避免重复请求 /site-setting。
   */
  hydrateFromSettings: (settings: Record<string, any> | null | undefined) => void;
  /**
   * 平台超管无租户 / 站点设置缺 timezone 时：从公开平台设置补齐 configs.timezone
   *（真源仍为 infra_settings.TIMEZONE，经 /platform-settings/public 下发）
   */
  ensureTimezoneFromPlatform: () => Promise<void>;
  /** 站点 settings 与本地缓存均无 timezone 时，从平台公开设置补齐 */
  ensureSiteTimezoneConfig: () => Promise<boolean>;
  updateConfig: (key: string, value: any) => Promise<void>;
  updateConfigs: (settings: Record<string, any>) => Promise<void>;
  getConfig: <T>(key: string, defaultValue: T) => T;
}

// 默认配置
const DEFAULT_CONFIGS = {
  'security.token_check_interval': 60,
  'security.inactivity_timeout': 0, // 0=禁用无操作自动退出（与站点默认一致；仍以服务端站点设置为准）
  'security.user_cache_time': 300, // 5分钟
  
  'ui.max_tabs': 20,
  'ui.default_page_size': 20,
  'ui.table_loading_delay': 0, // 0ms，立即显示 loading
  'ui.theme.primary_color': '#1890ff',
  
  'network.timeout': 10000,
  'system.max_retries': 3,
};

/**
 * 递归展平对象为点分隔键的 Record
 */
function flattenObject(obj: any, prefix = ''): Record<string, any> {
  const flattened: Record<string, any> = {};
  if (!obj || typeof obj !== 'object') return flattened;
  
  Object.keys(obj).forEach((key) => {
    const value = obj[key];
    const newKey = prefix ? `${prefix}.${key}` : key;
    
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(flattened, flattenObject(value, newKey));
    } else {
      flattened[newKey] = value;
    }
  });
  
  return flattened;
}

/** 只提交本次补丁，并把 network.timeout 折成 network.timeout 对象，避免整份展平配置盖掉嵌套字段。 */
function nestDottedKeys(flat: Record<string, any>): Record<string, any> {
  const root: Record<string, any> = {};
  Object.keys(flat).forEach((key) => {
    const value = flat[key];
    if (!key.includes('.')) {
      root[key] = value;
      return;
    }
    const parts = key.split('.').filter((part) => part.length > 0);
    if (parts.length < 2) {
      root[key] = value;
      return;
    }
    let cursor = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      const next = cursor[part];
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, any>;
    }
    cursor[parts[parts.length - 1]] = value;
  });
  return root;
}

/** fetchConfigs 进行中又来了强制刷新时，结束后补一次，避免保存后的读取被丢掉。 */
let queuedForceRefresh = false;

/**
 * 当前租户对应的站点配置持久化键（与 zustand persist 一致）
 */
export function getConfigPersistStorageKey(): string {
  try {
    const tid = getTenantId();
    if (tid != null && String(tid).trim() !== '') {
      return `system-config-storage-${tid}`;
    }
  } catch {
    /* ignore */
  }
  return 'system-config-storage-no-tenant';
}

/** createJSONStorage 使用的 Storage 适配器：读写均落在当前租户键上（忽略 persist 传入的 name） */
const tenantScopedLocalStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
  getItem: (_key: string) => localStorage.getItem(getConfigPersistStorageKey()),
  setItem: (_key: string, value: string) => localStorage.setItem(getConfigPersistStorageKey(), value),
  removeItem: (_key: string) => localStorage.removeItem(getConfigPersistStorageKey()),
};

export const useConfigStore = create<ConfigState>()(
  persist(
    (set, get) => ({
      configs: { ...DEFAULT_CONFIGS },
      loading: false,
      initialized: false,
      
      fetchConfigs: async (force?: boolean) => {
        const { loading } = get();
        if (loading) {
          if (force) queuedForceRefresh = true;
          return;
        }

        set({ loading: true });
        try {
          const tenantId = getTenantId();
          const response = await queryClient.fetchQuery({
            queryKey: buildSiteSettingQueryKey(tenantId),
            queryFn: fetchSiteSettingRecord,
            staleTime: force ? 0 : siteSettingQueryOptions.staleTime,
          });
          const backendConfigs = flattenObject(response?.settings || {});
          set({
            configs: {
              ...DEFAULT_CONFIGS,
              ...backendConfigs,
            },
            initialized: true,
          });
          const tz = backendConfigs.timezone;
          if (tz == null || String(tz).trim() === '') {
            await get().ensureSiteTimezoneConfig();
          }
        } catch (error) {
          console.error('获取系统配置失败:', error);
          set({ initialized: true });
          await get().ensureSiteTimezoneConfig();
        } finally {
          set({ loading: false });
        }
        if (queuedForceRefresh) {
          queuedForceRefresh = false;
          await get().fetchConfigs(true);
        }
      },

      hydrateFromSettings: (settings) => {
        const backendConfigs = flattenObject(settings || {});
        set({
          configs: {
            ...DEFAULT_CONFIGS,
            ...backendConfigs,
          },
          initialized: true,
        });
        const tz = backendConfigs.timezone;
        if (tz == null || String(tz).trim() === '') {
          void get().ensureSiteTimezoneConfig();
        }
      },

      ensureSiteTimezoneConfig: async () => {
        const existing = get().configs?.timezone;
        if (existing != null && String(existing).trim() !== '') {
          return true;
        }
        await get().ensureTimezoneFromPlatform();
        const after = get().configs?.timezone;
        return after != null && String(after).trim() !== '';
      },

      ensureTimezoneFromPlatform: async () => {
        const existing = get().configs?.timezone;
        if (existing != null && String(existing).trim() !== '') {
          return;
        }
        try {
          const { getPlatformSettingsPublic } = await import('../services/platformSettings');
          const platform = await getPlatformSettingsPublic();
          const tz = platform?.timezone != null ? String(platform.timezone).trim() : '';
          if (!tz) {
            console.error('平台公开设置未下发 timezone');
            return;
          }
          const { configs } = get();
          set({
            configs: { ...configs, timezone: tz },
            initialized: true,
          });
        } catch (error) {
          console.error('补齐站点时区失败:', error);
        }
      },
      
      updateConfig: async (key, value) => {
        set({ loading: true });
        try {
          const { configs } = get();
          const newConfigs = { ...configs, [key]: value };
          set({ configs: newConfigs });
          await updateSiteSetting({ settings: nestDottedKeys({ [key]: value }) });
        } catch (error) {
          console.error('更新系统配置失败:', error);
          throw error;
        } finally {
          set({ loading: false });
        }
      },
      
      updateConfigs: async (settings) => {
        set({ loading: true });
        try {
          const { configs } = get();
          const flattenedUpdates = flattenObject(settings);
          const newConfigs = { ...configs, ...flattenedUpdates };
          await updateSiteSetting({ settings: nestDottedKeys(flattenedUpdates) });
          set({ configs: newConfigs });
        } catch (error) {
          console.error('批量更新系统配置失败:', error);
          throw error;
        } finally {
          set({ loading: false });
        }
      },
      
      getConfig: (key, defaultValue) => {
        const { configs } = get();
        return configs[key] !== undefined ? configs[key] : defaultValue;
      },
    }),
    {
      name: 'system-config-storage',
      /** 按当前租户隔离 localStorage，避免多组织切换或同浏览器多租户缓存串数据 */
      storage: createJSONStorage(() => tenantScopedLocalStorage),
      partialize: (state) => ({ configs: state.configs }),
      /** 持久化 configs 作首帧占位；initialized 仅内存，避免跨会话跳过 /site-setting */
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.initialized = false;
        }
      },
    }
  )
);

/**
 * 同步从 localStorage 读取已持久化的 configs（用于首帧渲染，避免 persist 异步注水前的空白）
 */
export function getPersistedConfigs(): Record<string, any> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getConfigPersistStorageKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { configs?: Record<string, any> }; configs?: Record<string, any> };
    const configs = parsed?.state?.configs ?? parsed?.configs ?? null;
    return configs && typeof configs === 'object' ? configs : null;
  } catch {
    return null;
  }
}

export const TENANT_HOME_WORKPLACE = '/system/dashboard/workplace';
/** 无角色/菜单首页且关闭系统工作台时的独立兜底页（不再使用应用中心） */
export const TENANT_HOME_FALLBACK = '/system/default-home';

/**
 * 登录/切租户中转占位首页 path：未作为当前有效首页时不得入栏、不得从云端/会话恢复。
 * 不含 `/system/applications`：应用中心是系统配置业务页，须可独立开标签（兜底首页已迁至 default-home）。
 */
export const LEGACY_TENANT_DEFAULT_HOME_PATHS = [
  TENANT_HOME_WORKPLACE,
  TENANT_HOME_FALLBACK,
] as const;

/** 根据配置对象解析租户默认首页（仅在后端 effective-home 不可用时的本地回退） */
export function getTenantHomePathFromConfigs(configs: Record<string, any> | null | undefined): string {
  return configs?.enable_system_dashboard !== false ? TENANT_HOME_WORKPLACE : TENANT_HOME_FALLBACK;
}

/** 租户菜单主页 + 站点工作台开关（不含角色首页；完整链路请用 effective-home API） */
export function resolveTenantHomePath(
  backendHomePath?: string | null,
  configs?: Record<string, any> | null,
): string {
  const custom = backendHomePath?.trim();
  if (custom) return custom;
  return getTenantHomePathFromConfigs(configs ?? getPersistedConfigs() ?? {});
}

export type EffectiveHomeSource = 'role' | 'menu' | 'workplace' | 'fallback';

/** 合并后端 effective-home 与本地回退 */
export function resolveEffectiveHomePath(
  effective: { path: string } | null | undefined,
  backendHomePath?: string | null,
  configs?: Record<string, any> | null,
): string {
  const p = effective?.path?.trim();
  if (p) return p;
  return resolveTenantHomePath(backendHomePath, configs);
}

/** 登录后默认落地（持久化 configs；关闭「系统级仪表盘」时为 default-home） */
export function getDefaultTenantHomePath(): string {
  return getTenantHomePathFromConfigs(getPersistedConfigs() ?? {});
}
