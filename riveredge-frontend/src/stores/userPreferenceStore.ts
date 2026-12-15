import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getUserPreference, updateUserPreference } from '../services/userPreference';
import { useConfigStore } from './configStore';
import { getTenantId, getUserInfo, isInfraSuperAdminFromToken } from '../utils/auth';

const PREFERENCE_STORAGE_KEY_BASE = 'user-preference-storage';

/** 列偏好 id 统一后一次性清空本地/缓存中的 ui.tables（不做旧 key 映射） */
const TABLE_COLUMN_PREFS_PURGED_FLAG = 'riveredge-table-column-prefs-purged-20260520';

/** 清除 ProTable 列展示 localStorage（ui.tables.*.columns / columnsWidth） */
function clearTableColumnLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('ui.tables.')) keysToRemove.push(key);
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch (_) {}
}

function stripUiTablesFromPreferences(preferences: Record<string, any>): Record<string, any> {
  if (!preferences || typeof preferences !== 'object') return preferences;
  const prefs = JSON.parse(JSON.stringify(preferences)) as Record<string, any>;
  if (prefs.ui && typeof prefs.ui === 'object' && 'tables' in prefs.ui) {
    delete prefs.ui.tables;
  }
  return prefs;
}

/** 首次访问新版本时清空浏览器侧旧列偏好缓存 */
function purgeLegacyTableColumnPreferences(): void {
  if (typeof window === 'undefined') return;
  if (localStorage.getItem(TABLE_COLUMN_PREFS_PURGED_FLAG)) return;

  clearTableColumnLocalStorage();

  const storageKey = getPreferenceStorageKey();
  if (storageKey) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          state?: { preferences?: Record<string, unknown> };
          preferences?: Record<string, unknown>;
        };
        const prefs = parsed?.state?.preferences ?? parsed?.preferences;
        if (prefs && typeof prefs === 'object') {
          const stripped = stripUiTablesFromPreferences(prefs as Record<string, any>);
          if (parsed.state) parsed.state.preferences = stripped;
          else parsed.preferences = stripped;
          localStorage.setItem(storageKey, JSON.stringify(parsed));
        }
      }
    } catch (_) {}
  }

  localStorage.setItem(TABLE_COLUMN_PREFS_PURGED_FLAG, '1');
}

/** 按租户+用户生成缓存 key，未登录返回空（不读写其他用户缓存） */
function getPreferenceStorageKey(): string | null {
  if (typeof window === 'undefined') return null;
  const userInfo = getUserInfo();
  if (!userInfo) return null;
  const tenantId = getTenantId() ?? userInfo?.tenant_id ?? userInfo?.tenantId;
  const userId = userInfo?.id ?? userInfo?.user_id ?? userInfo?.uuid;
  if (tenantId == null || userId == null) return null;
  return `${PREFERENCE_STORAGE_KEY_BASE}-${tenantId}-${userId}`;
}

/** 自定义 storage：按账户/租户多存一份，互不覆盖 */
const preferenceStorage: any = { // 使用 any 暂时规避类型检查，或者需要导入完整类型
  getItem: (_name: string) => {
    const key = getPreferenceStorageKey();
    if (!key) return null;
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch {
      return null;
    }
  },
  setItem: (_name: string, value: any): void => {
    const key = getPreferenceStorageKey();
    if (!key) return;
    try {
      const str = JSON.stringify(value);
      localStorage.setItem(key, str);
    } catch (_) {}
  },
  removeItem: (_name: string): void => {
    const key = getPreferenceStorageKey();
    if (!key) return;
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  },
};

/**
 * 读取 preferences.ui.tables 下某一张表。
 * tableId 含点（apps.kuaizhizao.pages...），必须作为 ui.tables 的一个键。
 * 旧写入把点拆成了嵌套对象。整键上的新字段盖过嵌套里的同名字段，其余字段仍从嵌套补齐。
 */
export function readUiTablePreferenceEntry(
  preferences: Record<string, unknown> | undefined | null,
  tableId: string,
): Record<string, unknown> | undefined {
  const tables = (preferences as { ui?: { tables?: Record<string, unknown> } } | undefined)?.ui
    ?.tables
  if (!tables || typeof tables !== 'object') return undefined
  let nested: unknown = tables
  for (const part of tableId.split('.')) {
    if (!nested || typeof nested !== 'object' || Array.isArray(nested)) {
      nested = undefined
      break
    }
    nested = (nested as Record<string, unknown>)[part]
  }
  const nestedEntry =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>)
      : undefined
  const flat = tables[tableId]
  const flatEntry =
    flat && typeof flat === 'object' && !Array.isArray(flat)
      ? (flat as Record<string, unknown>)
      : undefined
  if (!nestedEntry && !flatEntry) return undefined
  if (!flatEntry) return nestedEntry
  if (!nestedEntry) return flatEntry
  return mergePreferencesPatch(nestedEntry, flatEntry)
}

/**
 * 将偏好中的表格视图设置同步到 localStorage。
 * 列 show/order 仅由 UniTable writePersistedColumnsState 写入（带布局契约裁剪），
 * 禁止把云端原始 columns 灌进 ui.tables.*.columns，避免与合并逻辑竞争。
 */
function syncTableColumnsToLocalStorage(preferences: Record<string, any>): void {
  if (typeof window === 'undefined') return;
  const tables = preferences?.ui?.tables;
  if (!tables || typeof tables !== 'object') return;
  Object.keys(tables).forEach((tableId) => {
    const tablePref = tables[tableId];
    if (!tablePref || typeof tablePref !== 'object') return;
    if (typeof tablePref.viewType === 'string' && tablePref.viewType && tablePref.viewType !== 'help') {
      try {
        localStorage.setItem(`ui.tables.${tableId}.viewType`, tablePref.viewType);
      } catch (_) {}
    }
  });
}

/** 从 localStorage 当前用户 key 同步恢复偏好，供登录后立即展示缓存、再后台拉取最新（供偏好设置页首帧填表） */
export function readCachedPreferencesForCurrentUser(): Record<string, any> {
  const key = getPreferenceStorageKey();
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { state?: { preferences?: Record<string, any> }; preferences?: Record<string, any> };
    const prefs = parsed?.state?.preferences ?? parsed?.preferences;
    return typeof prefs === 'object' && prefs !== null ? prefs : {};
  } catch {
    return {};
  }
}

/** 从缓存中提取主题配置，供 themeStore 合并逻辑使用 */
export function getThemeFromPreferenceCache(): { theme: string; theme_config: Record<string, any> } | null {
  const prefs = readCachedPreferencesForCurrentUser();
  if (!prefs || Object.keys(prefs).length === 0) return null;
  const theme = prefs.theme;
  const theme_config = prefs.theme_config;
  if (!theme && (!theme_config || Object.keys(theme_config || {}).length === 0)) return null;
  return {
    theme: theme || 'light',
    theme_config: (theme_config && typeof theme_config === 'object') ? theme_config : {},
  };
}

/** 从缓存中提取语言设置，供 i18n 首帧占位使用 */
export function getLanguageFromPreferenceCache(): string | null {
  const prefs = readCachedPreferencesForCurrentUser();
  const language = prefs?.language;
  return typeof language === 'string' && language ? language : null;
}

interface UserPreferenceState {
  preferences: Record<string, any>;
  loading: boolean;
  initialized: boolean;

  fetchPreferences: (options?: { force?: boolean }) => Promise<void>;
  updatePreferences: (newPrefs: Record<string, any>) => Promise<void>;
  getPreference: <T>(key: string, defaultValue?: T) => T;
  syncTablePreference: (tableId: string, state: Record<string, any>) => Promise<void>;
  /** 登出时调用：仅清空内存状态，不删本地缓存（各账户缓存按 key 多存一份） */
  clearForLogout: () => void;
  /** 同步从当前账户缓存恢复偏好，用于登录后首帧展示；不标记 initialized，后续仍须 fetchPreferences 以数据库为准 */
  rehydrateFromStorage: () => void;
  /** Query / 壳层 init 写入云端偏好（唯一入口，含表格列 localStorage 同步） */
  applyPreferencesFromServer: (preferences: Record<string, any>) => void;
}

/** theme / i18n 并行 init 时共用同一次拉取，后来者 await 而非直接 return */
let fetchPreferencesInFlight: Promise<void> | null = null;

/** 与后端 merge_preferences_patch / core_jsonb_merge_preferences 对齐 */
const PREFERENCE_REPLACE_KEYS = new Set([
  'theme_config',
  'uni_tabs_state',
  'columns',
  'columnsDetailTable',
  'columnsWidth',
  'columnsWidthDetailTable',
  'columnsWidthFormDetail',
  'columnsFormDetail',
]);

export function mergePreferencesPatch(
  existing: Record<string, any> | null | undefined,
  patch: Record<string, any> | null | undefined,
): Record<string, any> {
  const out: Record<string, any> = {
    ...(existing && typeof existing === 'object' ? existing : {}),
  };
  if (!patch || typeof patch !== 'object') return out;

  Object.keys(patch).forEach((key) => {
    const value = patch[key];
    if (PREFERENCE_REPLACE_KEYS.has(key)) {
      out[key] = value;
      return;
    }
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      out[key] &&
      typeof out[key] === 'object' &&
      !Array.isArray(out[key])
    ) {
      out[key] = mergePreferencesPatch(out[key], value);
      return;
    }
    out[key] = value;
  });
  return out;
}

/** 将 updatePreferences 入参展开为纯 patch（可含点号路径），禁止附带整包本地 preferences */
function buildPreferencesPatch(newPrefs: Record<string, any>): Record<string, any> {
  const patch: Record<string, any> = {};

  const setDeep = (obj: Record<string, any>, path: string, value: any) => {
    const keys = path.split('.');
    let current = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (!current[k] || typeof current[k] !== 'object' || Array.isArray(current[k])) {
        current[k] = {};
      }
      current = current[k];
    }
    current[keys[keys.length - 1]] = value;
  };

  Object.keys(newPrefs).forEach((key) => {
    if (key.includes('.')) {
      setDeep(patch, key, newPrefs[key]);
    } else {
      patch[key] = newPrefs[key];
    }
  });

  return patch;
}

export const useUserPreferenceStore = create<UserPreferenceState>()(
  persist(
    (set, get) => ({
      preferences: {},
      loading: false,
      initialized: false,

      fetchPreferences: async (options?: { force?: boolean }) => {
        const { initialized } = get();
        if (!options?.force && initialized) return;
        if (fetchPreferencesInFlight) {
          await fetchPreferencesInFlight;
          if (!options?.force && get().initialized) return;
        }

        purgeLegacyTableColumnPreferences();
        // 首帧占位：仅首次拉取前恢复本地缓存；force 或已 initialized 时跳过，避免本地覆盖云端
        if (!options?.force && !get().initialized) {
          get().rehydrateFromStorage();
        }
        // 平台超管无 core_users 行，仅用本机缓存，禁止打 /personal/user-preferences
        if (isInfraSuperAdminFromToken()) {
          set({ loading: false, initialized: true });
          return;
        }
        set({ loading: true });
        fetchPreferencesInFlight = (async () => {
          try {
            const data = await getUserPreference();
            const backendPrefs = data.preferences || {};
            // 仅使用后端数据，保证与当前账户/租户一致，不做跨账户的本地合并
            const finalPrefs = typeof backendPrefs === 'object' && backendPrefs !== null ? backendPrefs : {};
            set({
              preferences: finalPrefs,
              loading: false,
              initialized: true,
            });
            syncTableColumnsToLocalStorage(finalPrefs);
          } catch (error) {
            console.warn('Failed to fetch user preferences:', error);
            // 拉取失败且尚无服务端数据时，才回退到本地缓存
            if (!get().initialized && Object.keys(get().preferences).length === 0) {
              get().rehydrateFromStorage();
            }
            set({ loading: false, initialized: true });
          } finally {
            fetchPreferencesInFlight = null;
          }
        })();
        await fetchPreferencesInFlight;
      },

      clearForLogout: () => {
        fetchPreferencesInFlight = null;
        set({ preferences: {}, loading: false, initialized: false });
        // 偏好缓存按 key 多存一份，不删；riveredge_theme_config 由 themeStore.clearForLogout 清除
        // 注意：不清除 riveredge_saved_tabs* 本机镜像；标签真源为 preferences.uni_tabs_state（云端）
        try {
          if (typeof window !== 'undefined') {
            localStorage.removeItem('riveredge_tabs_persistence');
          }
        } catch (_) {}
      },

      rehydrateFromStorage: () => {
        purgeLegacyTableColumnPreferences();
        const cached = stripUiTablesFromPreferences(readCachedPreferencesForCurrentUser());
        if (Object.keys(cached).length === 0) return;
        // 仅恢复本地缓存供首帧展示；initialized 仅在 fetchPreferences 完成后置 true，避免跳过 API 拉取
        set((s) => ({ ...s, preferences: cached }));
        syncTableColumnsToLocalStorage(cached);
      },

      applyPreferencesFromServer: (preferences) => {
        const finalPrefs =
          typeof preferences === 'object' && preferences !== null ? preferences : {};
        set({
          preferences: finalPrefs,
          loading: false,
          initialized: true,
        });
        syncTableColumnsToLocalStorage(finalPrefs);
      },

      updatePreferences: async (newPrefs) => {
        set({ loading: true });
        try {
          const patch = buildPreferencesPatch(newPrefs);
          if (Object.keys(patch).length === 0) {
            set({ loading: false });
            throw new Error('preferences patch is empty');
          }

          const nextPrefs = mergePreferencesPatch(get().preferences, patch);
          // 平台超管仅落本机，禁止用 infra admin_id 写 core_user_preferences
          if (isInfraSuperAdminFromToken()) {
            set({
              preferences: nextPrefs,
              loading: false,
            });
            syncTableColumnsToLocalStorage(nextPrefs);
            return;
          }

          const saved = await updateUserPreference({ preferences: patch });
          if (!saved?.preferences || typeof saved.preferences !== 'object') {
            throw new Error('用户偏好更新响应缺少 preferences');
          }

          // 只把本次 patch 合入本地，禁止用整包响应覆盖——并发主题/标签写返回乱序时会冲掉兄弟键
          set({
            preferences: nextPrefs,
            loading: false,
          });
          syncTableColumnsToLocalStorage(nextPrefs);
        } catch (error) {
          console.error('Failed to update user preferences:', error);
          set({ loading: false });
          throw error;
        }
      },

      getPreference: <T>(key: string, defaultValue?: T): T => {
        const { preferences } = get();
        // 支持点号路径访问，如 'ui.default_page_size'
        const keys = key.split('.');
        let value: unknown = preferences;
        let pathExists = true;

        for (const k of keys) {
          if (value === undefined || value === null || typeof value !== 'object') {
            pathExists = false;
            value = undefined;
            break;
          }
          const record = value as Record<string, unknown>;
          if (!Object.prototype.hasOwnProperty.call(record, k)) {
            pathExists = false;
            value = undefined;
            break;
          }
          value = record[k];
        }

        // 未设置或显式 null：ui.* 跟随站点配置（避免个人偏好表单误写入 20 永久盖掉站点 50）
        if ((!pathExists || value === undefined || value === null) && key.startsWith('ui.')) {
          const systemConfig = useConfigStore.getState().getConfig(key, undefined);
          if (systemConfig !== undefined) {
            return systemConfig as unknown as T;
          }
        }

        return (value !== undefined && value !== null ? value : defaultValue) as T;
      },
      
      syncTablePreference: async (tableId: string, state: Record<string, any>) => {
        // tableId 含点，必须作为 ui.tables 的一个键。只提交本次字段，避免整段快照盖住并发写入的列宽。
        await get().updatePreferences({
          ui: { tables: { [tableId]: state } },
        })
      }
    }),
    {
      name: PREFERENCE_STORAGE_KEY_BASE,
      storage: preferenceStorage,
      partialize: (state) => ({ preferences: state.preferences }),
      // 禁用启动时自动 rehydrate，避免异步 hydration 在 API 返回后覆盖云端偏好（主题等）
      skipHydration: true,
    }
  )
);
