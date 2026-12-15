/**
 * i18n 配置文件
 *
 * UI 文案唯一真源：src/locales/*.ts。运行时只加载本地语言包，不拉取、不合并、不覆盖 core_languages。
 * 语言管理页的「从本地同步」仅用于把 locales 写入库（管理/导出），不参与页面渲染。
 *
 * 当前界面语言选择（与文案内容无关）：
 * 1. 模块同步 init：resolveInitialLanguage()（个人缓存 || 租户默认缓存）
 * 2. initLanguageFromApi：先拉租户默认语言码并切换，再 fetchPreferences，有个人 language 则覆盖
 * 3. syncLanguageFromPreferences：偏好变更时按 resolveLanguageFromCloud 同步语言码
 *
 * 租户默认语言码来源：语言管理 is_default > 站点 settings.default_language
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/zh-tw';
import 'dayjs/locale/en';
import 'dayjs/locale/ja';
import 'dayjs/locale/vi';
import 'dayjs/locale/lo';
import { getSiteSetting } from '../services/siteSetting';
import { getLanguageList, type Language } from '../services/language';
import { getToken } from '../utils/auth';
import { isKuaireportSharedBrowsePath } from '../utils/kuaireportSharedPath';
import {
  useUserPreferenceStore,
} from '../stores/userPreferenceStore';
import { useConfigStore } from '../stores/configStore';
import {
  cacheTenantDefaultLanguage,
  LANGUAGE_MAP,
  normalizeUiLanguage,
  resolveInitialLanguage,
  resolveTenantDefaultFromCache,
  UI_LANGUAGE_FALLBACK,
  type SupportedUiLanguage,
} from '../utils/localeBootstrap';
import { syncUiLocaleChrome } from '../constants/fonts';

export { LANGUAGE_MAP };

import zhCN from 'virtual:ui-locale/zh-CN/core';
import localeLoaders from 'virtual:ui-locales';

const LOCALE_BUNDLES: Record<string, Record<string, string>> = {
  'zh-CN': zhCN,
};

const FALLBACK_LANGUAGE: SupportedUiLanguage = UI_LANGUAGE_FALLBACK;
const LANGUAGE_ALIASES: Record<string, SupportedUiLanguage> = {
  zh: 'zh-CN',
  'zh-cn': 'zh-CN',
  en: 'en-US',
  'en-us': 'en-US',
  'zh-hant': 'zh-Hant',
  'zh-tw': 'zh-Hant',
  ja: 'ja-JP',
  'ja-jp': 'ja-JP',
  vi: 'vi-VN',
  'vi-vn': 'vi-VN',
  lo: 'lo-LA',
  'lo-la': 'lo-LA',
};

const DAYJS_LOCALE: Record<string, string> = {
  'zh-CN': 'zh-cn',
  'zh-Hant': 'zh-tw',
  'en-US': 'en',
  'ja-JP': 'ja',
  'vi-VN': 'vi',
  'lo-LA': 'lo',
};

function syncDayjsLocale(language: string): void {
  dayjs.locale(DAYJS_LOCALE[language] ?? 'zh-cn');
}

function resolveRegisteredUiLanguage(languageCode: string): SupportedUiLanguage {
  return (
    normalizeUiLanguage(languageCode) ??
    normalizeUiLanguage(LANGUAGE_ALIASES[languageCode.toLowerCase()] ?? '') ??
    FALLBACK_LANGUAGE
  );
}

/** 最近一次云端租户默认语言（语言管理 is_default / 站点 default_language） */
let tenantDefaultLanguage: SupportedUiLanguage | null = null;
/** 最近一次站点 settings，供 sync 使用 */
let siteLanguageSettings: Record<string, unknown> | null = null;

function resolveTenantDefaultFromCloud(
  siteSettings?: Record<string, unknown> | null,
  languages?: Language[] | null,
): SupportedUiLanguage {
  const fromLangMgmt = normalizeUiLanguage(languages?.find((item) => item.is_default)?.code);
  if (fromLangMgmt) return fromLangMgmt;

  const site = siteSettings && typeof siteSettings === 'object' ? siteSettings : {};
  const fromSite = normalizeUiLanguage(site.default_language);
  if (fromSite) return fromSite;

  return resolveTenantDefaultFromCache() ?? FALLBACK_LANGUAGE;
}

/** 个人 language 优先，否则租户默认 */
export function resolveLanguageFromCloud(
  userPreferences: Record<string, unknown> | null | undefined,
  siteSettings?: Record<string, unknown> | null,
  tenantDefault?: SupportedUiLanguage | null,
): string {
  const prefs = userPreferences && typeof userPreferences === 'object' ? userPreferences : {};
  const userLang = prefs.language;
  if (typeof userLang === 'string' && userLang) {
    const registered = normalizeUiLanguage(userLang);
    if (registered) return registered;
  }

  const tenant =
    tenantDefault ??
    tenantDefaultLanguage ??
    resolveTenantDefaultFromCloud(siteSettings ?? siteLanguageSettings, null);
  return tenant;
}

/** @deprecated 请使用 resolveLanguageFromCloud */
export function resolveLanguageFromPreferences(
  preferences: Record<string, unknown> | null | undefined,
  tenantDefault?: string | null,
): string {
  return resolveLanguageFromCloud(
    preferences,
    siteLanguageSettings,
    normalizeUiLanguage(tenantDefault),
  );
}

let languageInitialized = false;
let languageLoading = false;

export function isLanguageInitialized(): boolean {
  return languageInitialized;
}

function buildInitResources(languageCode: SupportedUiLanguage): Record<string, { translation: Record<string, string> }> {
  const resources: Record<string, { translation: Record<string, string> }> = {
    'zh-CN': { translation: zhCN },
  };
  if (languageCode !== 'zh-CN' && LOCALE_BUNDLES[languageCode]) {
    resources[languageCode] = { translation: LOCALE_BUNDLES[languageCode] };
  }
  return resources;
}

async function ensureLanguageLoaded(languageCode: string): Promise<void> {
  if (languageCode === 'zh-CN' || LOCALE_BUNDLES[languageCode]) return;

  const load = localeLoaders[`${languageCode}/core`];
  if (!load) {
    throw new Error(`Unsupported UI language (no locale bundle): ${languageCode}`);
  }

  const bundle = await load();
  LOCALE_BUNDLES[languageCode] = bundle;
  if (i18n.isInitialized) {
    i18n.addResourceBundle(languageCode, 'translation', bundle, true, true);
  }
}

const deferredLoads = new Map<string, Promise<void>>();
const loadedDeferred = new Set<string>();

function deferredLanguages(language: string): string[] {
  return [...new Set([FALLBACK_LANGUAGE, resolveRegisteredUiLanguage(language)])];
}

export function hasDeferredTranslations(scope: string, language = i18n.language): boolean {
  return deferredLanguages(language).every((code) =>
    !localeLoaders[`${code}/${scope}`] || loadedDeferred.has(`${code}/${scope}`),
  );
}

/** Load the same scope in Chinese too, retaining the existing missing-key fallback. */
export async function ensureDeferredTranslations(scope: string, language = i18n.language): Promise<void> {
  await Promise.all(deferredLanguages(language).map(async (code) => {
    const key = `${code}/${scope}`;
    const load = localeLoaders[key];
    if (!load || loadedDeferred.has(key)) return;
    let pending = deferredLoads.get(key);
    if (!pending) {
      pending = load().then((bundle) => {
        i18n.addResourceBundle(code, 'translation', bundle, true, true);
        loadedDeferred.add(key);
      }).finally(() => {
        deferredLoads.delete(key);
      });
      deferredLoads.set(key, pending);
    }
    await pending;
  }));
}

/** Administrative sync/export still receives the complete, unmerged source dictionary. */
export async function loadFullLanguageBundle(language: string): Promise<Record<string, string> | null> {
  if (!localeLoaders[`${language}/core`]) return null;
  const entries = Object.entries(localeLoaders).filter(([key]) => key.startsWith(`${language}/`));
  const bundles = await Promise.all(entries.map(([, load]) => load()));
  return Object.assign({}, ...bundles);
}

/** 首屏挂载前：确保初始语言包已加载（避免 en-US 异步 chunk 未就绪） */
export async function prepareInitialLanguageBundle(): Promise<void> {
  const lang = resolveInitialLanguage();
  await ensureLanguageLoaded(lang);
  if (lang !== 'zh-CN' && LOCALE_BUNDLES[lang] && i18n.isInitialized) {
    i18n.addResourceBundle(lang, 'translation', LOCALE_BUNDLES[lang], true, true);
    if (i18n.language !== lang) {
      await i18n.changeLanguage(lang);
    }
  }
}

const initialLang = resolveInitialLanguage();

i18n.use(initReactI18next).init({
  lng: initialLang,
  fallbackLng: FALLBACK_LANGUAGE,
  debug: false,
  interpolation: { escapeValue: false },
  keySeparator: false,
  nsSeparator: false,
  resources: buildInitResources(initialLang),
});

syncUiLocaleChrome(initialLang);
syncDayjsLocale(initialLang);

const originalChangeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = async (language: string) => {
  await ensureLanguageLoaded(language);
  const result = await originalChangeLanguage(language);
  syncUiLocaleChrome(language);
  syncDayjsLocale(language);
  return result;
};

async function applyLanguage(languageCode: string): Promise<void> {
  await i18n.changeLanguage(resolveRegisteredUiLanguage(languageCode));
}

/** 偏好变更时同步；有个人 language 则覆盖租户默认 */
export async function syncLanguageFromPreferences(
  preferences: Record<string, unknown> | null | undefined,
): Promise<void> {
  const resolvedLanguage = resolveLanguageFromCloud(preferences, siteLanguageSettings, tenantDefaultLanguage);
  const languageCode = resolveRegisteredUiLanguage(resolvedLanguage);
  if (i18n.language === languageCode) {
    return;
  }
  await applyLanguage(languageCode);
}

let languageInitInFlight: Promise<void> | null = null;

async function runInitLanguageFromApi(): Promise<void> {
  if (!getToken() || isKuaireportSharedBrowsePath()) {
    await applyLanguage(resolveInitialLanguage());
    languageInitialized = true;
    return;
  }

  languageLoading = true;
  try {
    const [siteSetting, languageListResponse] = await Promise.all([
      getSiteSetting().catch(() => null),
      getLanguageList({ page_size: 20 }).catch(() => null),
    ]);

    const siteSettings =
      siteSetting?.settings && typeof siteSetting.settings === 'object'
        ? siteSetting.settings
        : null;

    if (siteSettings) {
      try {
        useConfigStore.getState().hydrateFromSettings(siteSettings);
      } catch {
        // 不阻塞语言流程
      }
    }

    siteLanguageSettings = siteSettings;
    const tenantDefault = resolveTenantDefaultFromCloud(
      siteSettings,
      languageListResponse?.items ?? null,
    );
    tenantDefaultLanguage = tenantDefault;
    cacheTenantDefaultLanguage(tenantDefault);

    await applyLanguage(tenantDefault);

    await useUserPreferenceStore.getState().fetchPreferences();
    const prefs = useUserPreferenceStore.getState().preferences || {};
    const finalLanguage = resolveLanguageFromCloud(prefs, siteSettings, tenantDefault);
    if (finalLanguage !== tenantDefault) {
      await applyLanguage(finalLanguage);
    }

    languageInitialized = true;
  } catch (error) {
    console.warn('Failed to init language:', error);
    await applyLanguage(resolveInitialLanguage());
    languageInitialized = true;
  } finally {
    languageLoading = false;
  }
}

/**
 * 登录后初始化语言码：先租户默认，再个人偏好（与 themeStore.initFromApi 并行，供 App 壳层等待）
 * 不加载后端翻译字典。
 */
export async function initLanguageFromApi(): Promise<void> {
  if (languageInitialized) return;
  if (!languageInitInFlight) {
    languageInitInFlight = runInitLanguageFromApi().finally(() => {
      languageInitInFlight = null;
    });
  }
  return languageInitInFlight;
}

export async function applyLanguageWithPersist(languageCode: string): Promise<void> {
  const normalizedLanguage = resolveRegisteredUiLanguage(languageCode);

  const preferenceState = useUserPreferenceStore.getState();
  const currentPrefs = preferenceState.preferences || {};
  if (currentPrefs.language !== normalizedLanguage) {
    useUserPreferenceStore.setState({
      preferences: {
        ...currentPrefs,
        language: normalizedLanguage,
      },
    });
  }

  await applyLanguage(normalizedLanguage);
  if (!getToken()) return;
  await useUserPreferenceStore.getState().updatePreferences({ language: normalizedLanguage });
}

/** 登录/切换账户首帧：本地缓存语言码，不等待站点设置 API */
export async function applyLanguageFromLocalCache(): Promise<void> {
  await applyLanguage(resolveInitialLanguage());
  languageInitialized = true;
}

/** 云端站点设置与个人偏好就绪后同步语言码（不再重复拉 API） */
export async function applyAppShellLanguageFromCloud(
  siteSettings: Record<string, unknown> | null,
  languages: Language[] | null | undefined,
  prefs: Record<string, unknown>,
): Promise<void> {
  siteLanguageSettings = siteSettings;
  const tenantDefault = resolveTenantDefaultFromCloud(siteSettings, languages ?? null);
  tenantDefaultLanguage = tenantDefault;
  cacheTenantDefaultLanguage(tenantDefault);

  const finalLanguage = resolveLanguageFromCloud(prefs, siteSettings, tenantDefault);
  await applyLanguage(finalLanguage);
  languageInitialized = true;
}

/** 登录或切换账户前调用，强制重新拉取租户/个人语言偏好 */
export function resetLanguageInitState(): void {
  languageInitialized = false;
  languageLoading = false;
}

export function clearLanguageForLogout(): void {
  languageLoading = false;
  siteLanguageSettings = null;
  tenantDefaultLanguage = null;
  const lang = resolveTenantDefaultFromCache() ?? FALLBACK_LANGUAGE;
  void i18n.changeLanguage(lang);
}

/** @deprecated 请使用 initLanguageFromApi */
export async function loadUserLanguage(): Promise<void> {
  await initLanguageFromApi();
}

/** 重新从本地 locales 装载当前语言包（不访问后端翻译） */
export async function refreshTranslations(): Promise<void> {
  const currentLanguage = i18n.language;
  if (currentLanguage === 'zh-CN') {
    LOCALE_BUNDLES['zh-CN'] = zhCN;
    i18n.addResourceBundle('zh-CN', 'translation', zhCN, true, true);
    return;
  }
  delete LOCALE_BUNDLES[currentLanguage];
  await ensureLanguageLoaded(currentLanguage);
  const bundle = LOCALE_BUNDLES[currentLanguage];
  if (!bundle) {
    throw new Error(`Locale bundle missing after reload: ${currentLanguage}`);
  }
  i18n.addResourceBundle(currentLanguage, 'translation', bundle, true, true);
}

export default i18n;
