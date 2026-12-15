/**
 * 站点设置页面
 *
 * 用于系统管理员配置组织内的站点设置。
 * 支持站点基本信息、Logo、邀请注册开关等配置。
 */

import React, { useState, useEffect, useLayoutEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { App, Form, Input, Switch, Button, Upload, Space, Select, Row, Col, InputNumber, Card, ColorPicker, Modal, Typography, theme, Radio, Cascader } from 'antd';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import dayjs from 'dayjs';
import { SaveOutlined, ReloadOutlined, UploadOutlined, DeleteOutlined, InfoCircleOutlined, SettingOutlined, CloudDownloadOutlined, ApartmentOutlined, GlobalOutlined, FolderOpenOutlined, BgColorsOutlined } from '@ant-design/icons';
import { DEFAULT_THEME_BORDER_RADIUS } from '../../../utils/themeBorderRadius';
import {
  CHINA_ADMIN_REGION_OPTIONS,
  resolveChinaAdminRegionLabels,
} from '../../../constants/chinaAdminRegions';
import { ThemedSegmented } from '../../../components/themed-segmented';
import { MultiTabListPageTemplate } from '../../../components/layout-templates';
import type { UploadFile, UploadProps } from 'antd';
import {
  getSiteSetting,
  updateSiteSetting,
  getBranchOrganizationCapability,
  getBranchOrganizationList,
  createBranchOrganization,
  updateBranchOrganization,
  BranchOrganizationCapability,
  BranchOrganizationItem,
} from '../../../services/siteSetting';
import { TenantPlan, TenantStatus } from '../../../services/tenant';
import { queryClient } from '../../../config/queryClient';
import { useConfigStore, getPersistedConfigs } from '../../../stores/configStore';
import { useThemeStore } from '../../../stores/themeStore';
import {
  uploadFile,
  getSiteLogoPreview,
  invalidateSiteLogoPreviewCache,
  FileUploadResponse,
  type File as CoreFile,
} from '../../../services/file';
import { parseLottieJsonFile } from '../../../utils/loginDecorationLottie';
import { normalizeLoginTextTone } from '../../../utils/loginTextTone';
import { toRelativeIfLocalhost } from '../../../utils/avatar';
import {
  getPlatformSettingsPublic,
  type PlatformSettings as PublicPlatformSettings,
} from '../../../services/publicPlatformSettings';
import { 
  getDataDictionaryByCode, 
  getDictionaryItemList, 
  DictionaryItem 
} from '../../../services/dataDictionary';
import { getLanguageList } from '../../../services/language';
import ImageCropper from '../../../components/image-cropper';
import { SiteLogoPickerModal } from '../../../components/site-logo-picker/SiteLogoPickerModal';
import { LogoThemeColorModal } from '../../../components/logo-theme-color/LogoThemeColorModal';
import { getSiteSettingsDictCache, setSiteSettingsDictCache } from '../../../utils/siteSettingsDictCache';
import { cacheTenantDefaultLanguage, normalizeUiLanguage } from '../../../utils/localeBootstrap';
import { LANGUAGE_MAP } from '../../../config/i18n';
import {
  mapCurrencyDictionaryOptions,
  mapTimezoneDictionaryOptions,
} from '../../../utils/systemDictionaryLabels';
import { formatDateTimeBySiteSetting } from '../../../utils/format';
import { UniTable } from '../../../components/uni-table';
import { rowActionKind } from '../../../components/uni-action/actionText';
import { alignProColumns } from '../../../apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import {
  UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
  UNI_TABLE_SITE_DATETIME_COLUMN_DEFAULTS,
} from '../../../utils/uniTableLayoutColumns';
import { MarkerTag } from '../../../constants/statusBadges';
import { renderSystemStatusTag } from '../utils/systemListPresentation';
import { TenantInitDataPanel } from '../config-center/TenantInitDataPanel';
import {
  SITE_SETTINGS_SYSTEM_LAYOUT_PILOT,
  SITE_SETTINGS_SYSTEM_SECTION_IDS,
} from './siteSettingsSystemLayoutPilot';
import { SiteSettingsSystemPilotLayout } from './SiteSettingsSystemPilotLayout';
import { SiteSettingsSystemSection } from './SiteSettingsSystemSection';
import {
  LoginLeftColumnPreview,
  LoginPageEditorSplitPanel,
  LoginLocaleSettingsFields,
  LoginLogoSettingsBlock,
  LoginDomainSettingsBlock,
  LoginDecorationKindSettingsBlock,
  LoginBackgroundLinesSettingsBlock,
  LoginBackgroundSettingsBlock,
  LoginFeatureSwitchesBlock,
} from '../../../components/login-page-editor';
import {
  isLoginVisualLayerEnabled,
  readLoginVisualLayerFlags,
  resolveLoginDecorationMode,
  validateLoginVisualLayers,
} from '../../../utils/loginVisualLayers';
import { resolveLoginQuickProviders } from '../../../constants/loginQuickProviders';

/**
 * 站点设置页面组件
 */
/** 从 configStore 构建表单初始值（与 loadSiteSetting 结构一致），用于首屏立即展示，避免空数据再重载 */
function getInitialValuesFromConfigStore(
  configs: Record<string, any>,
  normalizeColorValue: (color: any, defaultVal: string) => string
) {
  const themeConfig = configs.theme_config || {};
  const legacyThemeColor = configs.theme_color;
  const normalizedThemeColor = normalizeColorValue(
    legacyThemeColor || themeConfig.colorPrimary,
    '#1890ff'
  );
  return {
    site_name: configs.site_name ?? '',
    show_site_name: configs.show_site_name !== false,
    site_logo: configs.site_logo ?? '',
    site_logo_dark: configs.site_logo_dark ?? '',
    organization_name: configs.organization_name ?? '',
    organization_address: configs.organization_address ?? '',
    contact_info: configs.contact_info ?? '',
    default_currency: configs.default_currency ?? 'CNY',
    date_format: configs.date_format ?? 'YYYY-MM-DD',
    default_language: configs.default_language ?? 'zh-CN',
    timezone: configs.timezone ?? '',
    theme_color: normalizedThemeColor,
    theme_borderRadius: themeConfig.borderRadius ?? DEFAULT_THEME_BORDER_RADIUS,
    theme_fontSize: themeConfig.fontSize ?? 14,
    theme_compact: false,
    enable_register: configs.enable_register !== false,
    enable_launch_wizard: configs.enable_launch_wizard !== false,
    enable_system_dashboard: configs.enable_system_dashboard !== false,
    tenant_domain: configs.tenant_domain ?? '',
    platform_name: configs.platform_name ?? '',
    platform_name_en: configs.platform_name_en ?? '',
    login_logo: configs.login_logo ?? '',
    login_logo_show_background: configs.login_logo_show_background !== false,
    login_logo_aspect: configs.login_logo_aspect === 'original' ? 'original' : 'square',
    login_logo_height: Number(configs.login_logo_height) || 48,
    login_title: configs.login_title ?? '',
    login_title_en: configs.login_title_en ?? '',
    login_content: configs.login_content ?? '',
    login_content_width: Number(configs.login_content_width) || 400,
    login_text_tone: normalizeLoginTextTone(configs.login_text_tone),
    login_content_en: configs.login_content_en ?? '',
    login_decoration_image: configs.login_decoration_image ?? '',
    login_decoration_lottie_json: configs.login_decoration_lottie_json ?? '',
    login_background_image: configs.login_background_image ?? '',
    login_decoration_enabled: configs.login_decoration_enabled !== false,
    login_decoration_lottie_enabled: configs.login_decoration_lottie_enabled !== false,
    login_background_lines_enabled: configs.login_background_lines_enabled !== false,
    login_background_enabled: configs.login_background_enabled !== false,
    icp_license: configs.icp_license ?? '',
    icp_license_en: configs.icp_license_en ?? '',
    login_theme_color: configs.login_theme_color ?? undefined,
    login_left_background_color: configs.login_left_background_color || undefined,
    login_left_gradient_enabled: configs.login_left_gradient_enabled !== false,
    login_guest_enabled: configs.login_guest_enabled !== false,
    login_client_win_enabled: configs.login_client_win_enabled !== false,
    login_client_android_enabled: configs.login_client_android_enabled !== false,
    login_quick_enabled: configs.login_quick_enabled !== false,
    login_quick_providers: resolveLoginQuickProviders(configs.login_quick_providers),
    copyright: configs.copyright ?? '',
    description: configs.description ?? '',
    'security.token_check_interval': configs['security.token_check_interval'] ?? configs.security?.token_check_interval ?? 60,
    'security.inactivity_timeout': configs['security.inactivity_timeout'] ?? configs.security?.inactivity_timeout ?? 1800,
    'security.user_cache_time': configs['security.user_cache_time'] ?? configs.security?.user_cache_time ?? 300,
    'security.password_mode': configs.security?.password_mode ?? 'simple',
    'security.password_min_length': configs.security?.password_min_length ?? 8,
    'security.password_min_char_classes': configs.security?.password_min_char_classes ?? 3,
    'security.password_check_personal_weak': configs.security?.password_check_personal_weak !== false,
    'security.password_max_age_days': configs.security?.password_max_age_days ?? 90,
    'security.password_reset_help': configs.security?.password_reset_help ?? '',
    'ui.max_tabs': configs['ui.max_tabs'] ?? configs.ui?.max_tabs ?? 20,
    'ui.default_page_size': configs['ui.default_page_size'] ?? configs.ui?.default_page_size ?? 20,
    'ui.table_loading_delay': configs['ui.table_loading_delay'] ?? configs.ui?.table_loading_delay ?? 0,
    'theme_config.colorPrimary': configs['theme_config.colorPrimary'] ?? themeConfig.colorPrimary ?? normalizedThemeColor ?? '#1890ff',
    'user_location.mode': configs['user_location.mode'] ?? configs.user_location?.mode ?? 'ip',
    'user_location.region_codes':
      configs['user_location.region_codes'] ?? configs.user_location?.region_codes ?? [],
    'network.timeout': configs['network.timeout'] ?? configs.network?.timeout ?? 10000,
    'system.max_retries': configs['system.max_retries'] ?? configs.system?.max_retries ?? 3,
  };
}

const DEFAULT_FORM_INITIAL = {
  default_currency: 'CNY',
  date_format: 'YYYY-MM-DD',
  default_language: 'zh-CN',
  timezone: '',
  show_site_name: true,
  enable_register: true,
  enable_launch_wizard: true,
  enable_system_dashboard: true,
} as const;

/** 同步用：仅支持字符串颜色，用于首帧从 localStorage 读出的 configs */
const syncNormalizeColor = (color: any, defaultVal: string): string =>
  typeof color === 'string' ? color : defaultVal;

const SITE_SETTINGS_BASIC_TAB_FIELDS = [
  'site_logo',
  'site_logo_dark',
  'site_name',
  'show_site_name',
  'organization_name',
  'organization_address',
  'contact_info',
  'default_currency',
  'date_format',
  'default_language',
  'timezone',
  'description',
] as const;

const SITE_SETTINGS_LOGIN_PAGE_TAB_FIELDS = [
  'tenant_domain',
  'platform_name',
  'platform_name_en',
  'login_logo',
  'login_logo_show_background',
  'login_logo_aspect',
  'login_logo_height',
  'login_title',
  'login_title_en',
  'login_content',
  'login_content_width',
  'login_text_tone',
  'login_content_en',
  'login_decoration_image',
  'login_decoration_lottie_json',
  'login_background_image',
  'login_decoration_enabled',
  'login_decoration_lottie_enabled',
  'login_background_lines_enabled',
  'login_background_enabled',
  'icp_license',
  'icp_license_en',
  'login_theme_color',
  'login_left_background_color',
  'login_left_gradient_enabled',
  'login_guest_enabled',
  'login_client_win_enabled',
  'login_client_android_enabled',
  'login_quick_enabled',
  'login_quick_providers',
  'enable_register',
] as const;

const SITE_SETTINGS_SYSTEM_TAB_FIELDS = [
  'enable_launch_wizard',
  'enable_system_dashboard',
  'security.token_check_interval',
  'security.inactivity_timeout',
  'security.user_cache_time',
  'security.password_mode',
  'security.password_min_length',
  'security.password_min_char_classes',
  'security.password_check_personal_weak',
  'security.password_max_age_days',
  'security.password_reset_help',
  'ui.max_tabs',
  'ui.default_page_size',
  'ui.table_loading_delay',
  'theme_config.colorPrimary',
  'user_location.mode',
  'user_location.region_codes',
  'network.timeout',
  'system.max_retries',
] as const;

const SiteSettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const { token } = theme.useToken();
  const cardRadius = token.borderRadiusLG;
  const fetchConfigs = useConfigStore((s) => s.fetchConfigs);
  const configs = useConfigStore((s) => s.configs);
  const initialized = useConfigStore((s) => s.initialized);
  const [form] = Form.useForm();
  // 首帧即用持久化 configs 填表，避免 persist 异步注水前的空白或重载感
  const [formInitialValues] = useState<Record<string, any>>(() => {
    const persisted = getPersistedConfigs();
    if (!persisted || !('site_name' in persisted)) return { ...DEFAULT_FORM_INITIAL };
    return getInitialValuesFromConfigStore(persisted, syncNormalizeColor);
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logoFileList, setLogoFileList] = useState<UploadFile[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);
  const [darkLogoFileList, setDarkLogoFileList] = useState<UploadFile[]>([]);
  const [darkLogoUrl, setDarkLogoUrl] = useState<string | undefined>(undefined);
  const [logoEditTarget, setLogoEditTarget] = useState<'site_logo' | 'site_logo_dark' | 'login_logo'>('site_logo');
  const [loginLogoFileList, setLoginLogoFileList] = useState<UploadFile[]>([]);
  const [loginLogoUrl, setLoginLogoUrl] = useState<string | undefined>(undefined);
  const [useCustomLoginLogo, setUseCustomLoginLogo] = useState(false);
  const [publicPlatformSnapshot, setPublicPlatformSnapshot] = useState<PublicPlatformSettings | null>(
    null,
  );
  const [platformLogoPreviewUrl, setPlatformLogoPreviewUrl] = useState<string | undefined>(
    undefined,
  );
  const [decorationFileList, setDecorationFileList] = useState<UploadFile[]>([]);
  const [decorationLottieFileList, setDecorationLottieFileList] = useState<UploadFile[]>([]);
  const [decorationImageUrl, setDecorationImageUrl] = useState<string | undefined>(undefined);
  const [backgroundFileList, setBackgroundFileList] = useState<UploadFile[]>([]);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | undefined>(undefined);
  const [cropModalVisible, setCropModalVisible] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [logoPickerOpen, setLogoPickerOpen] = useState(false);
  const [logoThemeColorOpen, setLogoThemeColorOpen] = useState(false);
  const [activeTabKey, setActiveTabKey] = useState('basic');
  const [currencyOptions, setCurrencyOptions] = useState<DictionaryItem[]>(
    () => (getSiteSettingsDictCache()?.currency ?? []) as DictionaryItem[]
  );
  const systemSettingsRef = React.useRef<Record<string, any>>({});
  const [timezoneOptions, setTimezoneOptions] = useState<DictionaryItem[]>(
    () => (getSiteSettingsDictCache()?.timezone ?? []) as DictionaryItem[]
  );
  const localizedCurrencyOptions = useMemo(
    () => mapCurrencyDictionaryOptions(currencyOptions, t),
    [currencyOptions, t],
  );
  const localizedTimezoneOptions = useMemo(
    () => mapTimezoneDictionaryOptions(timezoneOptions, t),
    [timezoneOptions, t],
  );
  const [branchOrgCapability, setBranchOrgCapability] = useState<BranchOrganizationCapability | null>(null);
  const branchOrgActionRef = React.useRef<ActionType>();
  const [branchOrgModalOpen, setBranchOrgModalOpen] = useState(false);
  const [branchOrgModalMode, setBranchOrgModalMode] = useState<'create' | 'edit'>('create');
  const [editingBranchOrg, setEditingBranchOrg] = useState<BranchOrganizationItem | null>(null);
  const [creatingBranchOrg, setCreatingBranchOrg] = useState(false);
  const [updatingBranchOrg, setUpdatingBranchOrg] = useState(false);
  const [branchOrgForm] = Form.useForm();
  const [useNewBranchAdmin, setUseNewBranchAdmin] = useState(false);
  const tenantDomainValue = Form.useWatch('tenant_domain', form);
  const siteLogoValue = Form.useWatch('site_logo', form);
  const siteLogoDarkValue = Form.useWatch('site_logo_dark', form);
  const themeColorPrimaryValue = Form.useWatch('theme_config.colorPrimary', form);
  const loginLogoValue = Form.useWatch('login_logo', form);
  const loginDecorationValue = Form.useWatch('login_decoration_image', form);
  const loginDecorationLottieValue = Form.useWatch('login_decoration_lottie_json', form);
  const loginBackgroundValue = Form.useWatch('login_background_image', form);
  const loginDecorationEnabledValue = Form.useWatch('login_decoration_enabled', form);
  const loginDecorationLottieEnabledValue = Form.useWatch('login_decoration_lottie_enabled', form);
  const loginBackgroundLinesEnabledValue = Form.useWatch('login_background_lines_enabled', form);
  const loginBackgroundEnabledValue = Form.useWatch('login_background_enabled', form);
  const loginLogoShowBackgroundValue = Form.useWatch('login_logo_show_background', form);
  const loginLogoAspectValue = Form.useWatch('login_logo_aspect', form);
  const loginLogoHeightValue = Form.useWatch('login_logo_height', form);
  const loginContentWidthValue = Form.useWatch('login_content_width', form);
  const loginTextToneValue = Form.useWatch('login_text_tone', form);
  const hasSiteLogoConfigured = Boolean(String(siteLogoValue ?? '').trim());
  const hasSiteLogoDarkConfigured = Boolean(String(siteLogoDarkValue ?? '').trim());
  const siteLogoPreviewMissing = hasSiteLogoConfigured && !logoUrl;
  const siteLogoDarkPreviewMissing = hasSiteLogoDarkConfigured && !darkLogoUrl;
  const siteNameValue = Form.useWatch('site_name', form);
  const platformNameValue = Form.useWatch('platform_name', form);
  const platformNameEnValue = Form.useWatch('platform_name_en', form);
  const loginTitleValue = Form.useWatch('login_title', form);
  const loginTitleEnValue = Form.useWatch('login_title_en', form);
  const loginContentValue = Form.useWatch('login_content', form);
  const loginContentEnValue = Form.useWatch('login_content_en', form);
  const loginThemeColorValue = Form.useWatch('login_theme_color', form);
  const loginLeftBackgroundColorValue = Form.useWatch('login_left_background_color', form);
  const loginLeftGradientEnabledValue = Form.useWatch('login_left_gradient_enabled', form);
  const [loginPreviewLocale, setLoginPreviewLocale] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const currentTenantDomain = String(tenantDomainValue || '').trim().toLowerCase();
  const tenantPathAccessUrl = (() => {
    if (!currentTenantDomain) return '';
    const { protocol, hostname, port } = window.location;
    const hostPart = port ? `${hostname}:${port}` : hostname;
    return `${protocol}//${hostPart}/${currentTenantDomain}`;
  })();
  /**
   * 判断字符串是否是UUID格式
   */
  const isUUID = (str: string): boolean => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
  };

  /**
   * 加载LOGO预览URL
   */
  const loadLogoPreview = async (logoValue: string | undefined) => {
    if (!logoValue || !logoValue.trim()) {
      setLogoUrl(undefined);
      setLogoFileList([]);
      return;
    }

    // 如果是UUID格式，获取文件预览URL
    if (isUUID(logoValue.trim())) {
      const previewInfo = await getSiteLogoPreview(logoValue.trim(), {
        brandingCategory: 'site-logo',
      });
      if (!previewInfo?.preview_url) {
        setLogoUrl(undefined);
        setLogoFileList([]);
        return;
      }
      const previewUrl = toRelativeIfLocalhost(previewInfo.preview_url);
      setLogoUrl(previewUrl);
      setLogoFileList([{
        uid: logoValue.trim(),
        name: t('pages.system.siteSettings.siteLogo'),
        status: 'done',
        url: previewUrl,
      }]);
    } else {
      // 如果是URL格式，直接使用
      setLogoUrl(logoValue.trim());
      setLogoFileList([{
        uid: logoValue.trim(),
        name: t('pages.system.siteSettings.siteLogo'),
        status: 'done',
        url: logoValue.trim(),
      }]);
    }
  };

  const loadDarkLogoPreview = async (logoValue: string | undefined) => {
    if (!logoValue || !logoValue.trim()) {
      setDarkLogoUrl(undefined);
      setDarkLogoFileList([]);
      return;
    }
    if (isUUID(logoValue.trim())) {
      const previewInfo = await getSiteLogoPreview(logoValue.trim(), {
        brandingCategory: 'site-logo',
      });
      if (!previewInfo?.preview_url) {
        setDarkLogoUrl(undefined);
        setDarkLogoFileList([]);
        return;
      }
      const previewUrl = toRelativeIfLocalhost(previewInfo.preview_url);
      setDarkLogoUrl(previewUrl);
      setDarkLogoFileList([{
        uid: logoValue.trim(),
        name: t('pages.system.siteSettings.siteLogoDark'),
        status: 'done',
        url: previewUrl,
      }]);
      return;
    }
    setDarkLogoUrl(logoValue.trim());
    setDarkLogoFileList([{
      uid: logoValue.trim(),
      name: t('pages.system.siteSettings.siteLogoDark'),
      status: 'done',
      url: logoValue.trim(),
    }]);
  };

  const syncDecorationLottieFileList = (raw: string | undefined) => {
    const value = (raw || '').trim();
    if (!value) {
      setDecorationLottieFileList([]);
      return;
    }
    setDecorationLottieFileList([
      {
        uid: value,
        name: value.length <= 40 ? value : 'login-decoration.lottie.json',
        status: 'done',
      },
    ]);
  };

  const loadDecorationPreview = async (imageValue: string | undefined) => {
    if (!imageValue || !imageValue.trim()) {
      setDecorationImageUrl(undefined);
      setDecorationFileList([]);
      return;
    }
    if (isUUID(imageValue.trim())) {
        const previewInfo = await getSiteLogoPreview(imageValue.trim(), {
          brandingCategory: 'site-logo',
        });
      if (!previewInfo?.preview_url) {
        setDecorationImageUrl(undefined);
        setDecorationFileList([]);
        return;
      }
      const previewUrl = toRelativeIfLocalhost(previewInfo.preview_url);
      setDecorationImageUrl(previewUrl);
      setDecorationFileList([{
        uid: imageValue.trim(),
        name: t('pages.system.siteSettings.loginDecorationImage'),
        status: 'done',
        url: previewUrl,
      }]);
      return;
    }
    const normalized = toRelativeIfLocalhost(imageValue.trim());
    setDecorationImageUrl(normalized);
    setDecorationFileList([{
      uid: imageValue.trim(),
      name: t('pages.system.siteSettings.loginDecorationImage'),
      status: 'done',
      url: normalized,
    }]);
  };

  const loadBackgroundPreview = async (imageValue: string | undefined) => {
    if (!imageValue || !imageValue.trim()) {
      setBackgroundImageUrl(undefined);
      setBackgroundFileList([]);
      return;
    }
    if (isUUID(imageValue.trim())) {
        const previewInfo = await getSiteLogoPreview(imageValue.trim(), {
          brandingCategory: 'site-logo',
        });
      if (!previewInfo?.preview_url) {
        setBackgroundImageUrl(undefined);
        setBackgroundFileList([]);
        return;
      }
      const previewUrl = toRelativeIfLocalhost(previewInfo.preview_url);
      setBackgroundImageUrl(previewUrl);
      setBackgroundFileList([{
        uid: imageValue.trim(),
        name: t('pages.system.siteSettings.loginBackgroundImage'),
        status: 'done',
        url: previewUrl,
      }]);
      return;
    }
    const normalized = toRelativeIfLocalhost(imageValue.trim());
    setBackgroundImageUrl(normalized);
    setBackgroundFileList([{
      uid: imageValue.trim(),
      name: t('pages.system.siteSettings.loginBackgroundImage'),
      status: 'done',
      url: normalized,
    }]);
  };

  const loadLoginLogoPreview = async (logoValue: string | undefined) => {
    if (!logoValue || !logoValue.trim()) {
      setLoginLogoUrl(undefined);
      setLoginLogoFileList([]);
      return;
    }
    if (isUUID(logoValue.trim())) {
      const previewInfo = await getSiteLogoPreview(logoValue.trim(), {
        brandingCategory: 'site-logo',
      });
      if (!previewInfo?.preview_url) {
        setLoginLogoUrl(undefined);
        setLoginLogoFileList([]);
        return;
      }
      const previewUrl = toRelativeIfLocalhost(previewInfo.preview_url);
      setLoginLogoUrl(previewUrl);
      setLoginLogoFileList([{
        uid: logoValue.trim(),
        name: t('pages.system.siteSettings.loginLogo'),
        status: 'done',
        url: previewUrl,
      }]);
      return;
    }
    const normalized = toRelativeIfLocalhost(logoValue.trim());
    setLoginLogoUrl(normalized);
    setLoginLogoFileList([{
      uid: logoValue.trim(),
      name: t('pages.system.siteSettings.loginLogo'),
      status: 'done',
      url: normalized,
    }]);
  };

  const [languageOptions, setLanguageOptions] = useState<{ label: string; value: string; key: string }[]>(() => {
    const cached = getSiteSettingsDictCache()?.language;
    return Array.isArray(cached) ? (cached as { label: string; value: string; key: string }[]) : [];
  });

  /**
   * 加载站点设置和字典数据
   */
  useEffect(() => {
    loadSiteSetting();
    loadDictionaryData();
    loadBranchOrganizationCapability();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getPlatformSettingsPublic().then((data) => {
      if (!cancelled) {
        setPublicPlatformSnapshot(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const raw = publicPlatformSnapshot?.platform_logo?.trim();
    if (!raw) {
      setPlatformLogoPreviewUrl(undefined);
      return;
    }
    if (!isUUID(raw)) {
      setPlatformLogoPreviewUrl(toRelativeIfLocalhost(raw));
      return;
    }
    let cancelled = false;
    void getSiteLogoPreview(raw, { brandingCategory: 'platform-logo' }).then((previewInfo) => {
      if (cancelled) return;
      if (previewInfo?.preview_url) {
        setPlatformLogoPreviewUrl(toRelativeIfLocalhost(previewInfo.preview_url));
      } else {
        setPlatformLogoPreviewUrl(undefined);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [publicPlatformSnapshot?.platform_logo]);

  useEffect(() => {
    const value = String(siteLogoValue || '').trim();
    if (!value) {
      setLogoUrl(undefined);
      setLogoFileList([]);
      return;
    }
    if (!isUUID(value)) {
      const normalized = toRelativeIfLocalhost(value);
      setLogoUrl(normalized);
      setLogoFileList([
        {
          uid: value,
          name: t('pages.system.siteSettings.siteLogo'),
          status: 'done',
          url: normalized,
        },
      ]);
      return;
    }
    if (value.length !== 36) return;
    void loadLogoPreview(value);
  }, [siteLogoValue]);

  useEffect(() => {
    const value = String(loginLogoValue || '').trim();
    if (!value) {
      setLoginLogoUrl(undefined);
      setLoginLogoFileList([]);
      return;
    }
    if (!isUUID(value)) {
      const normalized = toRelativeIfLocalhost(value);
      setLoginLogoUrl(normalized);
      setLoginLogoFileList([{
        uid: value,
        name: t('pages.system.siteSettings.loginLogo'),
        status: 'done',
        url: normalized,
      }]);
      return;
    }
    if (value.length !== 36) return;
    void loadLoginLogoPreview(value);
  }, [loginLogoValue]);

  useEffect(() => {
    const value = String(loginDecorationValue || '').trim();
    if (!value) {
      setDecorationImageUrl(undefined);
      setDecorationFileList([]);
      return;
    }
    if (!isUUID(value)) {
      const normalized = toRelativeIfLocalhost(value);
      setDecorationImageUrl(normalized);
      setDecorationFileList([{
        uid: value,
        name: t('pages.system.siteSettings.loginDecorationImage'),
        status: 'done',
        url: normalized,
      }]);
      return;
    }
    if (value.length !== 36) return;
    void loadDecorationPreview(value);
  }, [loginDecorationValue]);

  useEffect(() => {
    const value = String(loginBackgroundValue || '').trim();
    if (!value) {
      setBackgroundImageUrl(undefined);
      setBackgroundFileList([]);
      return;
    }
    if (!isUUID(value)) {
      const normalized = toRelativeIfLocalhost(value);
      setBackgroundImageUrl(normalized);
      setBackgroundFileList([{
        uid: value,
        name: t('pages.system.siteSettings.loginBackgroundImage'),
        status: 'done',
        url: normalized,
      }]);
      return;
    }
    if (value.length !== 36) return;
    void loadBackgroundPreview(value);
  }, [loginBackgroundValue]);

  const decorationLayerEnabled = isLoginVisualLayerEnabled(loginDecorationEnabledValue);
  const decorationLottieLayerEnabled = isLoginVisualLayerEnabled(loginDecorationLottieEnabledValue);
  const loginDecorationPreviewMode = resolveLoginDecorationMode({
    decorationEnabled: decorationLayerEnabled,
    lottieEnabled: decorationLottieLayerEnabled,
  });
  const loginLeftDecorationPreviewUrl = useMemo(() => {
    if (loginDecorationPreviewMode !== 'image') return undefined;
    if (decorationImageUrl) return decorationImageUrl;
    const fromFile = decorationFileList[0]?.url;
    if (typeof fromFile === 'string' && fromFile.trim()) return fromFile;
    const raw = String(loginDecorationValue || '').trim();
    if (raw && !isUUID(raw)) return toRelativeIfLocalhost(raw);
    return undefined;
  }, [
    loginDecorationPreviewMode,
    decorationImageUrl,
    decorationFileList,
    loginDecorationValue,
  ]);
  const loginLeftDecorationLottieJson = useMemo(() => {
    if (loginDecorationPreviewMode !== 'lottie') return undefined;
    const raw = String(loginDecorationLottieValue || '').trim();
    return raw || undefined;
  }, [loginDecorationPreviewMode, loginDecorationLottieValue]);

  const loginLeftPreviewPlatformName = useMemo(() => {
    if (loginPreviewLocale === 'en-US') {
      const localized = String(platformNameEnValue || '').trim();
      if (localized) return localized;
      const platformEn = String(publicPlatformSnapshot?.platform_name_en || '').trim();
      if (platformEn) return platformEn;
      return String(
        publicPlatformSnapshot?.platform_name || platformNameValue || siteNameValue || '',
      ).trim();
    }
    const localized = String(platformNameValue || '').trim();
    if (localized) return localized;
    const site = String(siteNameValue || '').trim();
    if (site) return site;
    return String(publicPlatformSnapshot?.platform_name || '').trim();
  }, [
    loginPreviewLocale,
    platformNameEnValue,
    platformNameValue,
    siteNameValue,
    publicPlatformSnapshot,
  ]);

  const loginLeftPreviewLogoUrl = useMemo(() => {
    const resolveLogoPreviewUrl = (
      resolvedUrl: string | undefined,
      fileList: UploadFile[],
      rawField: string | undefined,
    ) => {
      if (resolvedUrl) return resolvedUrl;
      const fromFile = fileList[0]?.url;
      if (typeof fromFile === 'string' && fromFile.trim()) return fromFile;
      const raw = String(rawField || '').trim();
      if (raw && !isUUID(raw)) return toRelativeIfLocalhost(raw);
      return undefined;
    };
    if (useCustomLoginLogo) {
      return resolveLogoPreviewUrl(
        loginLogoUrl,
        loginLogoFileList,
        typeof loginLogoValue === 'string' ? loginLogoValue : undefined,
      );
    }
    return (
      resolveLogoPreviewUrl(
        logoUrl,
        logoFileList,
        typeof siteLogoValue === 'string' ? siteLogoValue : undefined,
      ) ?? platformLogoPreviewUrl
    );
  }, [
    useCustomLoginLogo,
    loginLogoUrl,
    loginLogoFileList,
    loginLogoValue,
    logoUrl,
    logoFileList,
    siteLogoValue,
    platformLogoPreviewUrl,
  ]);

  const backgroundLinesLayerEnabled = isLoginVisualLayerEnabled(loginBackgroundLinesEnabledValue);
  const backgroundLayerEnabled = isLoginVisualLayerEnabled(loginBackgroundEnabledValue);

  const warnLoginVisualLayerAtLeastOne = () => {
    messageApi.warning(t('pages.system.siteSettings.loginVisualLayerAtLeastOne'));
  };

  const loadBranchOrganizationCapability = async () => {
    try {
      const capability = await getBranchOrganizationCapability();
      setBranchOrgCapability(capability);
    } catch {
      setBranchOrgCapability(null);
    }
  };

  useEffect(() => {
    if (branchOrgCapability?.is_branch_organization && activeTabKey === 'branch-organizations') {
      setActiveTabKey('basic');
    }
  }, [branchOrgCapability, activeTabKey]);

  useEffect(() => {
    if (branchOrgCapability?.is_branch_organization && activeTabKey === 'login-page') {
      setActiveTabKey('basic');
    }
  }, [branchOrgCapability, activeTabKey]);

  /**
   * 加载字典数据
   */
  const loadDictionaryData = async () => {
    try {
      // 加载语言列表
      try {
        const langResponse = await getLanguageList({ is_active: true });
        if (langResponse && langResponse.items) {
          const options = langResponse.items
            .filter((lang) => Boolean(normalizeUiLanguage(lang.code)))
            .map(lang => ({
             label: LANGUAGE_MAP[lang.code] || lang.name || lang.native_name,
             value: lang.code,
             key: lang.uuid || lang.code
          }));
          setLanguageOptions(options);
          setSiteSettingsDictCache({ language: options });
        }
      } catch (e) {
        console.warn('加载语言列表失败', e);
      }

      try {
        const currencyDict = await getDataDictionaryByCode('CURRENCY');
        if (currencyDict && currencyDict.uuid) {
          const items = await getDictionaryItemList(currencyDict.uuid, true);
          setCurrencyOptions(items);
          setSiteSettingsDictCache({ currency: items });
        }
      } catch (e) {
        console.warn('加载货币字典失败', e);
      }

      try {
        const timezoneDict = await getDataDictionaryByCode('TIMEZONE');
        if (timezoneDict && timezoneDict.uuid) {
          const items = await getDictionaryItemList(timezoneDict.uuid, true);
          setTimezoneOptions(items);
          setSiteSettingsDictCache({ timezone: items });
        }
      } catch (e) {
        console.warn('加载时区字典失败', e);
      }
    } catch (error) {
      console.error('加载字典数据失败', error);
    }
  };

  /**
   * 规范化颜色值为字符串格式（用于表单初始化）
   */
  const normalizeColorValue = (color: any, defaultValue: string = '#1890ff'): string => {
    if (!color) return defaultValue;
    if (typeof color === 'string') return color;

    // 处理颜色对象：优先使用 toHexString 方法
    if (color && typeof color.toHexString === 'function') {
      try {
        return color.toHexString();
      } catch (e) {
        console.warn('Color toHexString failed:', e);
      }
    }

    // 处理包含 metaColor 的颜色对象
    if (color && color.metaColor) {
      if (typeof color.metaColor.toHexString === 'function') {
        try {
          return color.metaColor.toHexString();
        } catch (e) {
          console.warn('Color metaColor toHexString failed:', e);
        }
      }
      // 如果 metaColor 有 r, g, b 属性，手动转换为 hex
      if (typeof color.metaColor.r === 'number' && typeof color.metaColor.g === 'number' && typeof color.metaColor.b === 'number') {
        const r = Math.round(color.metaColor.r).toString(16).padStart(2, '0');
        const g = Math.round(color.metaColor.g).toString(16).padStart(2, '0');
        const b = Math.round(color.metaColor.b).toString(16).padStart(2, '0');
        return `#${r}${g}${b}`;
      }
    }

    // 如果 color 有 r, g, b 属性，手动转换为 hex
    if (color && typeof color.r === 'number' && typeof color.g === 'number' && typeof color.b === 'number') {
      const r = Math.round(color.r).toString(16).padStart(2, '0');
      const g = Math.round(color.g).toString(16).padStart(2, '0');
      const b = Math.round(color.b).toString(16).padStart(2, '0');
      return `#${r}${g}${b}`;
    }

    return defaultValue;
  };

  // 有缓存时（已初始化或持久化里含 site_name）用 store 填表；依赖 configs 以便 persist 注水后再填一次
  useLayoutEffect(() => {
    const hasSiteConfig = configs && (initialized || 'site_name' in configs);
    if (!hasSiteConfig) return;
    const values = getInitialValuesFromConfigStore(configs, normalizeColorValue);
    // 保留表单中已上传但尚未同步到 configStore 的 site_logo，避免 persist 注水覆盖
    const currentSiteLogo = form.getFieldValue('site_logo');
    if (
      typeof currentSiteLogo === 'string' &&
      currentSiteLogo.trim() &&
      currentSiteLogo.trim() !== String(values.site_logo ?? '').trim()
    ) {
      values.site_logo = currentSiteLogo;
    }
    const currentSiteLogoDark = form.getFieldValue('site_logo_dark');
    if (
      typeof currentSiteLogoDark === 'string' &&
      currentSiteLogoDark.trim() &&
      currentSiteLogoDark.trim() !== String(values.site_logo_dark ?? '').trim()
    ) {
      values.site_logo_dark = currentSiteLogoDark;
    }
    const touchedSystemValues: Record<string, unknown> = {};
    Object.keys(systemSettingsRef.current).forEach((key) => {
      if (form.isFieldTouched(key)) {
        touchedSystemValues[key] = form.getFieldValue(key);
      }
    });
    form.setFieldsValue(values);
    if (Object.keys(touchedSystemValues).length > 0) {
      form.setFieldsValue(touchedSystemValues);
    }
    systemSettingsRef.current = {
      'security.token_check_interval': values['security.token_check_interval'],
      'security.inactivity_timeout': values['security.inactivity_timeout'],
      'security.user_cache_time': values['security.user_cache_time'],
      'security.password_mode': values['security.password_mode'],
      'security.password_min_length': values['security.password_min_length'],
      'security.password_min_char_classes': values['security.password_min_char_classes'],
      'security.password_check_personal_weak': values['security.password_check_personal_weak'],
      'security.password_max_age_days': values['security.password_max_age_days'],
      'security.password_reset_help': values['security.password_reset_help'],
      'ui.max_tabs': values['ui.max_tabs'],
      'ui.default_page_size': values['ui.default_page_size'],
      'ui.table_loading_delay': values['ui.table_loading_delay'],
      'theme_config.colorPrimary': values['theme_config.colorPrimary'],
      'user_location.mode': values['user_location.mode'],
      'user_location.region_codes': values['user_location.region_codes'],
      'network.timeout': values['network.timeout'],
      'system.max_retries': values['system.max_retries'],
      ...touchedSystemValues,
    };
    const logo = String(values.site_logo ?? '').trim();
    if (logo) loadLogoPreview(logo);
    const darkLogo = String(values.site_logo_dark ?? '').trim();
    if (darkLogo) loadDarkLogoPreview(darkLogo);
    else {
      setDarkLogoUrl(undefined);
      setDarkLogoFileList([]);
    }
  }, [configs, initialized]);

  const loadSiteSetting = async () => {
    try {
      const hasCache = useConfigStore.getState().initialized;
      if (!hasCache) setLoading(true);
      const setting = await getSiteSetting();

      // 设置表单初始值
      // 兼容旧版本：如果存在 theme_color，优先使用；否则使用 theme_config
      const themeConfig = setting.settings?.theme_config || {};
      const legacyThemeColor = setting.settings?.theme_color;

      // 规范化颜色值为字符串，确保 ColorPicker 接收到正确的格式
      const normalizedThemeColor = normalizeColorValue(
        legacyThemeColor || themeConfig.colorPrimary,
        '#1890ff'
      );

      const siteLogoValue = setting.settings?.site_logo || '';

      const newValues = {
        site_name: setting.settings?.site_name || '',
        show_site_name: setting.settings?.show_site_name !== false,
        site_logo: siteLogoValue,
        site_logo_dark: setting.settings?.site_logo_dark || '',
        organization_name: setting.settings?.organization_name || '',
        organization_address: setting.settings?.organization_address || '',
        contact_info: setting.settings?.contact_info || '',
        default_currency: setting.settings?.default_currency || 'CNY',
        date_format: setting.settings?.date_format || 'YYYY-MM-DD',
        default_language: setting.settings?.default_language || 'zh-CN',
        timezone: setting.settings?.timezone,
        theme_color: normalizedThemeColor,
        theme_borderRadius: themeConfig.borderRadius ?? DEFAULT_THEME_BORDER_RADIUS,
        theme_fontSize: themeConfig.fontSize || 14,
        theme_compact: false,
        enable_register: setting.settings?.enable_register !== false,
        enable_launch_wizard: setting.settings?.enable_launch_wizard !== false,
        enable_system_dashboard: setting.settings?.enable_system_dashboard !== false,
        tenant_domain: setting.settings?.tenant_domain || '',
        platform_name: setting.settings?.platform_name || setting.settings?.site_name || '',
        platform_name_en: setting.settings?.platform_name_en || '',
        login_logo: setting.settings?.login_logo || '',
        login_logo_show_background: setting.settings?.login_logo_show_background !== false,
        login_logo_aspect: setting.settings?.login_logo_aspect === 'original' ? 'original' : 'square',
        login_logo_height: Number(setting.settings?.login_logo_height) || 48,
        login_title: setting.settings?.login_title || '',
        login_title_en: setting.settings?.login_title_en || '',
        login_content: setting.settings?.login_content || '',
        login_content_width: Number(setting.settings?.login_content_width) || 400,
        login_text_tone: normalizeLoginTextTone(setting.settings?.login_text_tone),
        login_content_en: setting.settings?.login_content_en || '',
        login_decoration_image: setting.settings?.login_decoration_image || '',
        login_decoration_lottie_json: setting.settings?.login_decoration_lottie_json || '',
        login_background_image: setting.settings?.login_background_image || '',
        login_decoration_enabled: setting.settings?.login_decoration_enabled !== false,
        login_decoration_lottie_enabled: setting.settings?.login_decoration_lottie_enabled !== false,
        login_background_lines_enabled: setting.settings?.login_background_lines_enabled !== false,
        login_background_enabled: setting.settings?.login_background_enabled !== false,
        icp_license: setting.settings?.icp_license || '',
        icp_license_en: setting.settings?.icp_license_en || '',
        login_theme_color: setting.settings?.login_theme_color || undefined,
        login_left_background_color: setting.settings?.login_left_background_color || undefined,
        login_left_gradient_enabled: setting.settings?.login_left_gradient_enabled !== false,
        login_guest_enabled: setting.settings?.login_guest_enabled !== false,
        login_client_win_enabled: setting.settings?.login_client_win_enabled !== false,
        login_client_android_enabled: setting.settings?.login_client_android_enabled !== false,
        login_quick_enabled: setting.settings?.login_quick_enabled !== false,
        login_quick_providers: resolveLoginQuickProviders(setting.settings?.login_quick_providers),
        copyright: setting.settings?.copyright || '',
        description: setting.settings?.description || '',
        'security.token_check_interval': setting.settings?.security?.token_check_interval ?? 60,
        'security.inactivity_timeout': setting.settings?.security?.inactivity_timeout ?? 1800,
        'security.user_cache_time': setting.settings?.security?.user_cache_time ?? 300,
        'security.password_mode': setting.settings?.security?.password_mode ?? 'simple',
        'security.password_min_length': setting.settings?.security?.password_min_length ?? 8,
        'security.password_min_char_classes': setting.settings?.security?.password_min_char_classes ?? 3,
        'security.password_check_personal_weak': setting.settings?.security?.password_check_personal_weak !== false,
        'security.password_max_age_days': setting.settings?.security?.password_max_age_days ?? 90,
        'security.password_reset_help': setting.settings?.security?.password_reset_help ?? '',
        'ui.max_tabs': setting.settings?.ui?.max_tabs ?? 20,
        'ui.default_page_size': setting.settings?.ui?.default_page_size ?? 20,
        'ui.table_loading_delay': setting.settings?.ui?.table_loading_delay ?? 0,
        'theme_config.colorPrimary': setting.settings?.theme_config?.colorPrimary ?? normalizedThemeColor ?? '#1890ff',
        'user_location.mode': setting.settings?.user_location?.mode ?? 'ip',
        'user_location.region_codes': setting.settings?.user_location?.region_codes ?? [],
        'network.timeout': setting.settings?.network?.timeout ?? 10000,
        'system.max_retries': setting.settings?.system?.max_retries ?? 3,
      };
      setUseCustomLoginLogo(Boolean(String(newValues.login_logo || '').trim()));

      if (!hasCache) {
        form.setFieldsValue(newValues);
      } else {
        const current = form.getFieldsValue();
        const keys = Object.keys(newValues) as (keyof typeof newValues)[];
        const changed = keys.some((k) => {
          const a = current[k];
          const b = newValues[k];
          return typeof b === 'object' ? JSON.stringify(a) !== JSON.stringify(b) : a !== b;
        });
        if (changed) form.setFieldsValue(newValues);
      }

      systemSettingsRef.current = {
        'security.token_check_interval': setting.settings?.security?.token_check_interval ?? 60,
        'security.inactivity_timeout': setting.settings?.security?.inactivity_timeout ?? 1800,
        'security.user_cache_time': setting.settings?.security?.user_cache_time ?? 300,
        'security.password_mode': setting.settings?.security?.password_mode ?? 'simple',
        'security.password_min_length': setting.settings?.security?.password_min_length ?? 8,
        'security.password_min_char_classes': setting.settings?.security?.password_min_char_classes ?? 3,
        'security.password_check_personal_weak': setting.settings?.security?.password_check_personal_weak !== false,
        'security.password_max_age_days': setting.settings?.security?.password_max_age_days ?? 90,
        'security.password_reset_help': setting.settings?.security?.password_reset_help ?? '',
        'ui.max_tabs': setting.settings?.ui?.max_tabs ?? 20,
        'ui.default_page_size': setting.settings?.ui?.default_page_size ?? 20,
        'ui.table_loading_delay': setting.settings?.ui?.table_loading_delay ?? 0,
        'theme_config.colorPrimary': setting.settings?.theme_config?.colorPrimary ?? normalizedThemeColor ?? '#1890ff',
        'user_location.mode': setting.settings?.user_location?.mode ?? 'ip',
        'user_location.region_codes': setting.settings?.user_location?.region_codes ?? [],
        'network.timeout': setting.settings?.network?.timeout ?? 10000,
        'system.max_retries': setting.settings?.system?.max_retries ?? 3,
      };

      // 加载LOGO预览
      await loadLogoPreview(siteLogoValue);
      await loadDarkLogoPreview(setting.settings?.site_logo_dark || '');
      await loadLoginLogoPreview(setting.settings?.login_logo || '');
      await loadDecorationPreview(setting.settings?.login_decoration_image || '');
      syncDecorationLottieFileList(setting.settings?.login_decoration_lottie_json || '');
      await loadBackgroundPreview(setting.settings?.login_background_image || '');
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * 处理LOGO文件选择（在剪裁之前）
   */
  const handleLogoFileSelect: UploadProps['beforeUpload'] = (file) => {
    if (!file.type.startsWith('image/')) {
      messageApi.error(t('pages.system.siteSettings.selectImage'));
      return false;
    }

    setLogoEditTarget('site_logo');
    setSelectedImageFile(file);
    setCropModalVisible(true);
    return false;
  };

  const handleDarkLogoFileSelect: UploadProps['beforeUpload'] = (file) => {
    if (!file.type.startsWith('image/')) {
      messageApi.error(t('pages.system.siteSettings.selectImage'));
      return false;
    }

    setLogoEditTarget('site_logo_dark');
    setSelectedImageFile(file);
    setCropModalVisible(true);
    return false;
  };

  const handleCropConfirm = async (croppedImageBlob: Blob) => {
    if (logoEditTarget === 'login_logo') {
      try {
        const croppedFile = new File([croppedImageBlob], selectedImageFile?.name || 'logo.png', {
          type: 'image/png',
          lastModified: Date.now(),
        });
        setCropModalVisible(false);
        setSelectedImageFile(null);
        const response = await uploadFile(croppedFile, {
          category: 'site-logo',
          description: t('pages.system.siteSettings.loginLogo'),
        });
        if (!response.uuid) {
          messageApi.error(t('pages.system.siteSettings.loginLogoUploadFailed'));
          return;
        }
        form.setFieldsValue({ login_logo: response.uuid });
        await loadLoginLogoPreview(response.uuid);
        messageApi.success(t('pages.system.siteSettings.loginLogoUploadSuccess'));
      } catch (error: any) {
        messageApi.error(error?.message || t('pages.system.siteSettings.loginLogoUploadFailed'));
      }
      return;
    }
    const fieldKey = logoEditTarget;
    const isDark = fieldKey === 'site_logo_dark';
    try {
      const croppedFile = new File([croppedImageBlob], selectedImageFile?.name || 'logo.png', {
        type: 'image/png',
        lastModified: Date.now(),
      });

      const localPreviewUrl = URL.createObjectURL(croppedFile);
      if (isDark) {
        setDarkLogoUrl(localPreviewUrl);
      } else {
        setLogoUrl(localPreviewUrl);
      }
      setCropModalVisible(false);
      setSelectedImageFile(null);

      const response: FileUploadResponse = await uploadFile(croppedFile, {
        category: 'site-logo',
        description: isDark
          ? t('pages.system.siteSettings.siteLogoDark')
          : t('pages.system.siteSettings.siteLogo'),
      });

      if (response.uuid) {
        invalidateSiteLogoPreviewCache(response.uuid);
        form.setFieldsValue({ [fieldKey]: response.uuid });
        await updateSiteSetting({ settings: { [fieldKey]: response.uuid } });
        await fetchConfigs(true);

        let previewUrl: string | undefined;
        try {
          const previewInfo = await getSiteLogoPreview(response.uuid, {
            brandingCategory: 'site-logo',
          });
          if (previewInfo?.preview_url) {
            previewUrl = toRelativeIfLocalhost(previewInfo.preview_url);
            URL.revokeObjectURL(localPreviewUrl);
            if (isDark) {
              setDarkLogoUrl(previewUrl);
            } else {
              setLogoUrl(previewUrl);
            }
          }
        } catch (error) {
          console.warn('Failed to get logo preview URL:', error);
        }

        const fileItem = {
          uid: response.uuid,
          name: response.original_name,
          status: 'done' as const,
          url: previewUrl || localPreviewUrl,
        };
        if (isDark) {
          setDarkLogoFileList([fileItem]);
        } else {
          setLogoFileList([fileItem]);
        }

        useThemeStore.getState().initFromApi();
        messageApi.success(t('pages.system.siteSettings.logoUploadSuccess'));
      } else {
        URL.revokeObjectURL(localPreviewUrl);
        if (isDark) {
          setDarkLogoUrl(undefined);
        } else {
          setLogoUrl(undefined);
        }
        throw new Error(t('pages.system.siteSettings.uploadFailed'));
      }
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.siteSettings.logoUploadFailed'));
    }
  };

  /**
   * 处理剪裁取消
   */
  const handleCropCancel = () => {
    setCropModalVisible(false);
    setSelectedImageFile(null);
  };

  const handleSelectExistingLogo = async (file: CoreFile) => {
    const fieldKey = logoEditTarget;
    const isDark = fieldKey === 'site_logo_dark';
    try {
      invalidateSiteLogoPreviewCache(file.uuid);
      form.setFieldsValue({ [fieldKey]: file.uuid });
      await updateSiteSetting({ settings: { [fieldKey]: file.uuid } });
      await fetchConfigs(true);
      if (isDark) {
        await loadDarkLogoPreview(file.uuid);
      } else {
        await loadLogoPreview(file.uuid);
      }
      useThemeStore.getState().initFromApi();
      setLogoPickerOpen(false);
      messageApi.success(t('pages.system.siteSettings.selectLogoSuccess'));
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.selectLogoFailed'));
    }
  };

  const handleApplyLogoThemeColor = async (hex: string) => {
    const color = (hex || '').trim();
    if (!color) return;
    try {
      form.setFieldsValue({
        'theme_config.colorPrimary': color,
        theme_color: color,
      });
      systemSettingsRef.current = {
        ...systemSettingsRef.current,
        'theme_config.colorPrimary': color,
      };
      await updateSiteSetting({
        settings: {
          theme_color: color,
          theme_config: { colorPrimary: color },
        },
      });
      await fetchConfigs(true);
      useThemeStore.getState().initFromApi();
      setLogoThemeColorOpen(false);
      messageApi.success(t('pages.system.siteSettings.logoThemeColorApplySuccess'));
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.logoThemeColorApplyFailed'));
    }
  };

  /**
   * 处理清除LOGO
   */
  const handleClearLogo = async () => {
    try {
      setSaving(true);
      const previousLogo = form.getFieldValue('site_logo');
      setLogoUrl(undefined);
      setLogoFileList([]);
      form.setFieldsValue({
        site_logo: '',
      });
      await updateSiteSetting({ settings: { site_logo: '' } });
      if (typeof previousLogo === 'string' && previousLogo.trim()) {
        invalidateSiteLogoPreviewCache(previousLogo.trim());
      }
      await fetchConfigs(true);
      messageApi.success(t('pages.system.siteSettings.logoClearSuccess'));
      useThemeStore.getState().initFromApi();
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.siteSettings.logoClearFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleClearDarkLogo = async () => {
    try {
      setSaving(true);
      const previousLogo = form.getFieldValue('site_logo_dark');
      setDarkLogoUrl(undefined);
      setDarkLogoFileList([]);
      form.setFieldsValue({
        site_logo_dark: '',
      });
      await updateSiteSetting({ settings: { site_logo_dark: '' } });
      if (typeof previousLogo === 'string' && previousLogo.trim()) {
        invalidateSiteLogoPreviewCache(previousLogo.trim());
      }
      await fetchConfigs(true);
      messageApi.success(t('pages.system.siteSettings.logoClearSuccess'));
      useThemeStore.getState().initFromApi();
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.siteSettings.logoClearFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDecorationUpload: UploadProps['beforeUpload'] = async (file) => {
    try {
      if (!file.type.startsWith('image/')) {
        messageApi.error(t('pages.system.siteSettings.selectImage'));
        return Upload.LIST_IGNORE;
      }
      const response = await uploadFile(file as File, {
        category: 'site-logo',
        description: t('pages.system.siteSettings.loginDecorationImage'),
      });
      if (!response.uuid) {
        messageApi.error(t('pages.system.siteSettings.uploadFailed'));
        return Upload.LIST_IGNORE;
      }
      form.setFieldsValue({ login_decoration_image: response.uuid });
      await loadDecorationPreview(response.uuid);
      messageApi.success(t('pages.system.siteSettings.loginDecorationUploadSuccess'));
      return Upload.LIST_IGNORE;
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.loginDecorationUploadFailed'));
      return Upload.LIST_IGNORE;
    }
  };

  const handleLoginLogoUpload: UploadProps['beforeUpload'] = (file) => {
    if (!file.type.startsWith('image/')) {
      messageApi.error(t('pages.system.siteSettings.selectImage'));
      return Upload.LIST_IGNORE;
    }
    setLogoEditTarget('login_logo');
    setSelectedImageFile(file);
    setCropModalVisible(true);
    return Upload.LIST_IGNORE;
  };

  const handleClearLoginLogo = () => {
    form.setFieldsValue({ login_logo: '' });
    setLoginLogoUrl(undefined);
    setLoginLogoFileList([]);
  };

  const handleDisableCustomLoginLogo = () => {
    handleClearLoginLogo();
    setUseCustomLoginLogo(false);
  };

  const handleClearDecorationImage = () => {
    form.setFieldsValue({ login_decoration_image: '' });
    setDecorationImageUrl(undefined);
    setDecorationFileList([]);
  };

  const handleDecorationLottieUpload: UploadProps['beforeUpload'] = async (file) => {
    const isJson =
      file.type === 'application/json' || String(file.name || '').toLowerCase().endsWith('.json');
    if (!isJson) {
      messageApi.error(t('pages.system.siteSettings.loginDecorationLottieInvalidFile'));
      return Upload.LIST_IGNORE;
    }
    try {
      await parseLottieJsonFile(file as File);
    } catch {
      messageApi.error(t('pages.system.siteSettings.loginDecorationLottieInvalidFile'));
      return Upload.LIST_IGNORE;
    }
    try {
      const response = await uploadFile(file as File, {
        category: 'site-logo',
        description: t('pages.system.siteSettings.loginDecorationLottie'),
      });
      if (!response.uuid) {
        messageApi.error(t('pages.system.siteSettings.uploadFailed'));
        return Upload.LIST_IGNORE;
      }
      form.setFieldsValue({ login_decoration_lottie_json: response.uuid });
      syncDecorationLottieFileList(response.uuid);
      messageApi.success(t('pages.system.siteSettings.loginDecorationLottieUploadSuccess'));
      return Upload.LIST_IGNORE;
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.loginDecorationLottieUploadFailed'));
      return Upload.LIST_IGNORE;
    }
  };

  const handleClearDecorationLottie = () => {
    form.setFieldsValue({ login_decoration_lottie_json: '' });
    setDecorationLottieFileList([]);
  };

  const handleBackgroundUpload: UploadProps['beforeUpload'] = async (file) => {
    try {
      if (!file.type.startsWith('image/')) {
        messageApi.error(t('pages.system.siteSettings.selectImage'));
        return Upload.LIST_IGNORE;
      }
      const response = await uploadFile(file as File, {
        category: 'site-logo',
        description: t('pages.system.siteSettings.loginBackgroundImage'),
      });
      if (!response.uuid) {
        messageApi.error(t('pages.system.siteSettings.uploadFailed'));
        return Upload.LIST_IGNORE;
      }
      form.setFieldsValue({ login_background_image: response.uuid });
      await loadBackgroundPreview(response.uuid);
      messageApi.success(t('pages.system.siteSettings.loginBackgroundUploadSuccess'));
      return Upload.LIST_IGNORE;
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.loginBackgroundUploadFailed'));
      return Upload.LIST_IGNORE;
    }
  };

  const handleClearBackgroundImage = () => {
    form.setFieldsValue({ login_background_image: '' });
    setBackgroundImageUrl(undefined);
    setBackgroundFileList([]);
  };

  /**
   * 处理保存（仅提交当前 Tab 对应字段）
   */
  const handleSave = async () => {
    const saveTab = activeTabKey;
    if (saveTab === 'branch-organizations' || saveTab === 'init-data') {
      return;
    }

    try {
      setSaving(true);
      const settings: Record<string, any> = {};
      let shouldRefreshConfigs = false;
      let shouldRefreshTheme = false;

      if (saveTab === 'basic') {
        const values = await form.validateFields([...SITE_SETTINGS_BASIC_TAB_FIELDS]);
        Object.assign(settings, {
          site_logo: values.site_logo,
          site_logo_dark: values.site_logo_dark,
          site_name: values.site_name,
          show_site_name: values.show_site_name !== false,
          organization_name: values.organization_name,
          organization_address: values.organization_address,
          contact_info: values.contact_info,
          default_currency: values.default_currency,
          date_format: values.date_format,
          default_language: values.default_language,
          timezone: values.timezone,
          description: values.description,
        });
        if (values.default_language) {
          cacheTenantDefaultLanguage(values.default_language);
        }
        shouldRefreshConfigs = true;
      } else if (saveTab === 'login-page') {
        const values = await form.validateFields([...SITE_SETTINGS_LOGIN_PAGE_TAB_FIELDS]);
        try {
          validateLoginVisualLayers(
            readLoginVisualLayerFlags((name) => values[name as keyof typeof values]),
          );
        } catch {
          messageApi.error(t('pages.system.siteSettings.loginVisualLayerAtLeastOne'));
          return;
        }
        Object.assign(settings, {
          tenant_domain: values.tenant_domain,
          platform_name: values.platform_name,
          platform_name_en: values.platform_name_en,
          login_logo: values.login_logo,
          login_logo_show_background: values.login_logo_show_background !== false,
          login_logo_aspect: values.login_logo_aspect === 'original' ? 'original' : 'square',
          login_logo_height: Number(values.login_logo_height) || 48,
          login_title: values.login_title,
          login_title_en: values.login_title_en,
          login_content: values.login_content,
          login_content_width: Number(values.login_content_width) || 400,
          login_text_tone: normalizeLoginTextTone(values.login_text_tone),
          login_content_en: values.login_content_en,
          login_decoration_image: values.login_decoration_image,
          login_decoration_lottie_json: values.login_decoration_lottie_json,
          login_background_image: values.login_background_image,
          login_decoration_enabled: values.login_decoration_enabled,
          login_decoration_lottie_enabled: values.login_decoration_lottie_enabled,
          login_background_lines_enabled: values.login_background_lines_enabled,
          login_background_enabled: values.login_background_enabled,
          icp_license: values.icp_license,
          icp_license_en: values.icp_license_en,
          login_theme_color: values.login_theme_color,
          login_left_background_color: values.login_left_background_color || '',
          login_left_gradient_enabled: values.login_left_gradient_enabled !== false,
          login_guest_enabled: values.login_guest_enabled,
          login_client_win_enabled: values.login_client_win_enabled,
          login_client_android_enabled: values.login_client_android_enabled,
          login_quick_enabled: values.login_quick_enabled,
          login_quick_providers: resolveLoginQuickProviders(values.login_quick_providers),
          enable_register: values.enable_register,
        });
        shouldRefreshConfigs = true;
      } else if (saveTab === 'system') {
        const values = await form.validateFields([...SITE_SETTINGS_SYSTEM_TAB_FIELDS]);
        const sys = { ...systemSettingsRef.current, ...values };
        Object.assign(settings, {
          enable_launch_wizard: values.enable_launch_wizard,
          enable_system_dashboard: values.enable_system_dashboard,
        });
        if (sys['security.token_check_interval'] !== undefined) {
          settings.security = {
            token_check_interval: sys['security.token_check_interval'],
            inactivity_timeout: sys['security.inactivity_timeout'],
            user_cache_time: sys['security.user_cache_time'],
            password_mode: sys['security.password_mode'],
            password_min_length: sys['security.password_min_length'],
            password_min_char_classes: sys['security.password_min_char_classes'],
            password_check_personal_weak: sys['security.password_check_personal_weak'],
            password_max_age_days: sys['security.password_max_age_days'],
            password_reset_help: sys['security.password_reset_help'],
          };
        }
        if (sys['ui.max_tabs'] !== undefined) {
          settings.ui = {
            max_tabs: sys['ui.max_tabs'],
            default_page_size: sys['ui.default_page_size'],
            table_loading_delay: sys['ui.table_loading_delay'],
          };
        }
        if (sys['theme_config.colorPrimary'] !== undefined) {
          settings.theme_config = { colorPrimary: sys['theme_config.colorPrimary'] };
        }
        if (sys['user_location.mode'] !== undefined) {
          const regionCodes = Array.isArray(sys['user_location.region_codes'])
            ? sys['user_location.region_codes'].map(String)
            : [];
          settings.user_location = {
            mode: sys['user_location.mode'] === 'manual' ? 'manual' : 'ip',
            region_codes: regionCodes,
            region_labels: resolveChinaAdminRegionLabels(regionCodes),
          };
        }
        if (sys['network.timeout'] !== undefined) {
          settings.network = { timeout: sys['network.timeout'] };
        }
        if (sys['system.max_retries'] !== undefined) {
          settings.system = { max_retries: sys['system.max_retries'] };
        }
        shouldRefreshConfigs = true;
        shouldRefreshTheme = true;
      } else {
        return;
      }

      await updateSiteSetting({ settings });
      if (typeof settings.network?.timeout === 'number') {
        useConfigStore.setState((state) => ({
          configs: {
            ...state.configs,
            'network.timeout': settings.network.timeout,
          },
        }));
      }
      messageApi.success(t('common.saveSuccess'));
      if (saveTab === 'login-page') {
        queryClient.invalidateQueries({ queryKey: ['tenantClientDownloads'] });
      }

      if (shouldRefreshTheme) {
        useThemeStore.getState().initFromApi();
        systemSettingsRef.current = {
          ...systemSettingsRef.current,
          'security.token_check_interval': settings.security?.token_check_interval,
          'security.inactivity_timeout': settings.security?.inactivity_timeout,
          'security.user_cache_time': settings.security?.user_cache_time,
          'security.password_mode': settings.security?.password_mode,
          'security.password_min_length': settings.security?.password_min_length,
          'security.password_min_char_classes': settings.security?.password_min_char_classes,
          'security.password_check_personal_weak': settings.security?.password_check_personal_weak,
          'security.password_max_age_days': settings.security?.password_max_age_days,
          'security.password_reset_help': settings.security?.password_reset_help,
          'ui.max_tabs': settings.ui?.max_tabs,
          'ui.default_page_size': settings.ui?.default_page_size,
          'ui.table_loading_delay': settings.ui?.table_loading_delay,
          'theme_config.colorPrimary': settings.theme_config?.colorPrimary,
          'user_location.mode': settings.user_location?.mode,
          'user_location.region_codes': settings.user_location?.region_codes,
          'network.timeout': settings.network?.timeout,
          'system.max_retries': settings.system?.max_retries,
        };
      }

      if (shouldRefreshConfigs) {
        await fetchConfigs(true);
      }
      await loadSiteSetting();
    } catch (error: any) {
      if (error?.errorFields) return;
      messageApi.error(error?.message || t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleResetLoginPageSettings = async () => {
    try {
      setSaving(true);
      await updateSiteSetting({
        settings: {
          platform_name: '',
          platform_name_en: '',
          login_logo: '',
          login_logo_show_background: null,
          login_logo_aspect: null,
          login_logo_height: null,
          login_content_width: null,
          login_text_tone: null,
          login_title: '',
          login_title_en: '',
          login_content: '',
          login_content_en: '',
          login_decoration_image: '',
          login_decoration_lottie_json: '',
          login_background_image: '',
          login_decoration_enabled: null,
          login_decoration_lottie_enabled: null,
          login_background_lines_enabled: null,
          login_background_enabled: null,
          icp_license: '',
          icp_license_en: '',
          login_theme_color: '',
          login_left_background_color: '',
          login_left_gradient_enabled: true,
          login_guest_enabled: null,
          login_client_win_enabled: null,
          login_client_android_enabled: null,
          login_quick_enabled: null,
          login_quick_providers: null,
        },
      });
      await loadSiteSetting();
      await fetchConfigs(true);
      messageApi.success(t('pages.system.siteSettings.loginPageResetSuccess'));
      queryClient.invalidateQueries({ queryKey: ['tenantClientDownloads'] });
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.siteSettings.loginPageResetFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBranchOrganization = async () => {
    try {
      const values = await branchOrgForm.validateFields();
      setCreatingBranchOrg(true);
      await createBranchOrganization({
        name: values.name,
        domain: values.domain,
        admin_account: useNewBranchAdmin
          ? {
              username: values.admin_username,
              password: values.admin_password,
              full_name: values.admin_full_name || undefined,
              phone: values.admin_phone || undefined,
            }
          : undefined,
      });
      messageApi.success(t('pages.system.siteSettings.branchOrgCreateSuccess'));
      setBranchOrgModalOpen(false);
      branchOrgForm.resetFields();
      setUseNewBranchAdmin(false);
      await loadBranchOrganizationCapability();
      branchOrgActionRef.current?.reload();
    } catch (error: any) {
      if (error?.errorFields) return;
      messageApi.error(error?.message || t('pages.system.siteSettings.branchOrgCreateFailed'));
    } finally {
      setCreatingBranchOrg(false);
    }
  };

  const openCreateBranchOrgModal = () => {
    setBranchOrgModalMode('create');
    setEditingBranchOrg(null);
    branchOrgForm.resetFields();
    setUseNewBranchAdmin(false);
    setBranchOrgModalOpen(true);
  };

  const openEditBranchOrgModal = (record: BranchOrganizationItem) => {
    setBranchOrgModalMode('edit');
    setEditingBranchOrg(record);
    setUseNewBranchAdmin(false);
    branchOrgForm.setFieldsValue({
      name: record.name,
      domain: record.domain,
      status: record.status,
    });
    setBranchOrgModalOpen(true);
  };

  const handleUpdateBranchOrganization = async () => {
    if (!editingBranchOrg) return;
    try {
      const values = await branchOrgForm.validateFields(['name', 'domain', 'status']);
      setUpdatingBranchOrg(true);
      await updateBranchOrganization(editingBranchOrg.id, {
        name: values.name,
        domain: values.domain,
        status: values.status,
      });
      messageApi.success(t('pages.system.siteSettings.branchOrgUpdateSuccess'));
      setBranchOrgModalOpen(false);
      setEditingBranchOrg(null);
      branchOrgForm.resetFields();
      branchOrgActionRef.current?.reload();
    } catch (error: any) {
      if (error?.errorFields) return;
      messageApi.error(error?.message || t('pages.system.siteSettings.branchOrgUpdateFailed'));
    } finally {
      setUpdatingBranchOrg(false);
    }
  };

  const handleBranchOrgModalOk = () => {
    if (branchOrgModalMode === 'edit') {
      return handleUpdateBranchOrganization();
    }
    return handleCreateBranchOrganization();
  };

  const closeBranchOrgModal = () => {
    setBranchOrgModalOpen(false);
    setEditingBranchOrg(null);
    setUseNewBranchAdmin(false);
    branchOrgForm.resetFields();
  };

  const actionButtons = (
    <div
      className="site-settings-tab-actions"
      style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-start' }}
    >
      <Space>
        <Button
          icon={<ReloadOutlined />}
          onClick={loadSiteSetting}
          loading={loading}
        >
          {t('common.refresh')}
        </Button>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          onClick={handleSave}
          loading={saving}
        >
          {t('common.save')}
        </Button>
      </Space>
    </div>
  );

  const basicInfoContent = (
    <div className="site-settings-basic-info-fields">
    <Row gutter={[24, 16]}>
      <Col xs={24} sm={24} md={24} lg={24}>
        <Form.Item
          name="site_logo"
          label={t('pages.system.siteSettings.siteLogo')}
          tooltip={t('pages.system.siteSettings.siteLogoTooltip')}
        >
          <Space orientation="vertical" style={{ width: '100%' }}>
            {logoUrl && (
              <div style={{ marginBottom: 8 }}>
                <img
                  src={logoUrl}
                  alt={t('pages.system.siteSettings.siteLogo')}
                  style={{
                    maxWidth: '200px',
                    maxHeight: '100px',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              </div>
            )}
            <Space wrap>
              <Upload
                beforeUpload={handleLogoFileSelect}
                fileList={logoFileList}
                maxCount={1}
                accept="image/*"
                showUploadList={false}
              >
                <Button icon={<UploadOutlined />}>{t('pages.system.siteSettings.uploadLogo')}</Button>
              </Upload>
              <Button
                icon={<FolderOpenOutlined />}
                onClick={() => {
                  setLogoEditTarget('site_logo');
                  setLogoPickerOpen(true);
                }}
              >
                {t('pages.system.siteSettings.selectFromLogoFolder')}
              </Button>
              {logoUrl && (
                <Button icon={<BgColorsOutlined />} onClick={() => setLogoThemeColorOpen(true)}>
                  {t('pages.system.siteSettings.logoThemeColorFromLogo')}
                </Button>
              )}
              {hasSiteLogoConfigured && (
                <Button icon={<DeleteOutlined />} danger onClick={handleClearLogo} loading={saving}>
                  {t('pages.system.siteSettings.clearLogo')}
                </Button>
              )}
            </Space>
            {siteLogoPreviewMissing && (
              <Typography.Text type="warning">
                {t('pages.infra.platform.brandingPreviewMissing')}
              </Typography.Text>
            )}
          </Space>
        </Form.Item>
      </Col>
      <Col xs={24} sm={24} md={24} lg={24}>
        <Form.Item
          name="site_logo_dark"
          label={t('pages.system.siteSettings.siteLogoDark')}
          tooltip={t('pages.system.siteSettings.siteLogoDarkTooltip')}
        >
          <Space orientation="vertical" style={{ width: '100%' }}>
            {darkLogoUrl && (
              <div style={{ marginBottom: 8 }}>
                <img
                  src={darkLogoUrl}
                  alt={t('pages.system.siteSettings.siteLogoDark')}
                  style={{
                    maxWidth: '200px',
                    maxHeight: '100px',
                    objectFit: 'contain',
                    border: '1px solid var(--river-border-color)',
                    borderRadius: '4px',
                    padding: '8px',
                    background: '#0b1220',
                  }}
                />
              </div>
            )}
            <Space wrap>
              <Upload
                beforeUpload={handleDarkLogoFileSelect}
                fileList={darkLogoFileList}
                maxCount={1}
                accept="image/*"
                showUploadList={false}
              >
                <Button icon={<UploadOutlined />}>{t('pages.system.siteSettings.uploadLogo')}</Button>
              </Upload>
              <Button
                icon={<FolderOpenOutlined />}
                onClick={() => {
                  setLogoEditTarget('site_logo_dark');
                  setLogoPickerOpen(true);
                }}
              >
                {t('pages.system.siteSettings.selectFromLogoFolder')}
              </Button>
              {hasSiteLogoDarkConfigured && (
                <Button icon={<DeleteOutlined />} danger onClick={handleClearDarkLogo} loading={saving}>
                  {t('pages.system.siteSettings.clearLogo')}
                </Button>
              )}
            </Space>
            {siteLogoDarkPreviewMissing && (
              <Typography.Text type="warning">
                {t('pages.infra.platform.brandingPreviewMissing')}
              </Typography.Text>
            )}
          </Space>
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item
          name="site_name"
          className="site-settings-site-name-item"
          label={
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 22,
                lineHeight: '22px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  height: 22,
                  lineHeight: '22px',
                }}
              >
                {t('pages.system.siteSettings.siteName')}
              </span>
              <Form.Item name="show_site_name" valuePropName="checked" noStyle>
                <Switch
                  size="small"
                  title={t('pages.system.siteSettings.showSiteNameTooltip')}
                  checkedChildren={t('pages.system.siteSettings.showSiteNameOn')}
                  unCheckedChildren={t('pages.system.siteSettings.showSiteNameOff')}
                  style={{ margin: 0, verticalAlign: 'middle' }}
                />
              </Form.Item>
            </span>
          }
          tooltip={t('pages.system.siteSettings.siteNameTooltip')}
        >
          <Input placeholder={t('pages.system.siteSettings.siteNamePlaceholder')} />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item name="organization_name" label={t('pages.system.siteSettings.organizationName')}>
          <Input placeholder={t('pages.system.siteSettings.organizationNamePlaceholder')} />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item name="organization_address" label={t('pages.system.siteSettings.organizationAddress')}>
          <Input placeholder={t('pages.system.siteSettings.organizationAddressPlaceholder')} />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item name="contact_info" label={t('pages.system.siteSettings.contactInfo')}>
          <Input placeholder={t('pages.system.siteSettings.contactInfoPlaceholder')} />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item name="default_currency" label={t('pages.system.siteSettings.defaultCurrency')}>
          <Select placeholder={t('pages.system.siteSettings.defaultCurrencyPlaceholder')} loading={loading} allowClear>
            {localizedCurrencyOptions.map((item) => (
              <Select.Option key={item.value} value={item.value}>
                {item.label}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item name="date_format" label={t('pages.system.siteSettings.dateFormat')}>
          <Select placeholder={t('pages.system.siteSettings.dateFormatPlaceholder')}>
            <Select.Option value="YYYY-MM-DD">{t('pages.system.siteSettings.dateFormatYMD')}</Select.Option>
            <Select.Option value="DD/MM/YYYY">{t('pages.system.siteSettings.dateFormatDMY')}</Select.Option>
            <Select.Option value="MM/DD/YYYY">{t('pages.system.siteSettings.dateFormatMDY')}</Select.Option>
            <Select.Option value="YYYY年MM月DD日">{t('pages.system.siteSettings.dateFormatChinese')}</Select.Option>
          </Select>
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item name="default_language" label={t('pages.system.siteSettings.defaultLanguage')}>
          <Select placeholder={t('pages.system.siteSettings.defaultLanguagePlaceholder')} loading={loading} allowClear>
            {languageOptions.map((item) => (
              <Select.Option key={item.key} value={item.value}>
                {item.label}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
      </Col>
      <Col xs={24} sm={12} md={6} lg={6}>
        <Form.Item
          name="timezone"
          label={t('pages.system.siteSettings.timezone')}
          rules={[{ required: true, message: t('pages.system.siteSettings.timezonePlaceholder') }]}
        >
          <Select placeholder={t('pages.system.siteSettings.timezonePlaceholder')} loading={loading}>
            {localizedTimezoneOptions.map((item) => (
              <Select.Option key={item.value} value={item.value}>
                {item.label}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
      </Col>
      <Col xs={24} sm={24} md={24} lg={24}>
        <Form.Item name="description" label={t('pages.system.siteSettings.description')}>
          <Input.TextArea rows={3} placeholder={t('pages.system.siteSettings.descriptionPlaceholder')} />
        </Form.Item>
      </Col>
    </Row>
    </div>
  );

  const basicInfoWithActions = (
    <>
      {basicInfoContent}
      {actionButtons}
    </>
  );

  const systemSettingsSectionCol = (sectionId: string) =>
    SITE_SETTINGS_SYSTEM_LAYOUT_PILOT
      ? {
          id: sectionId,
          className: 'site-settings-system-pilot__section',
        }
      : {};

  const systemSettingsAnchorKeys = [
    { id: SITE_SETTINGS_SYSTEM_SECTION_IDS.function, titleKey: 'pages.system.siteSettings.tabFunction' },
    { id: SITE_SETTINGS_SYSTEM_SECTION_IDS.security, titleKey: 'pages.system.siteSettings.groupSecurity' },
    { id: SITE_SETTINGS_SYSTEM_SECTION_IDS.ui, titleKey: 'pages.system.siteSettings.groupUi' },
    {
      id: SITE_SETTINGS_SYSTEM_SECTION_IDS.appearance,
      titleKey: 'pages.system.siteSettings.groupAppearance',
    },
    {
      id: SITE_SETTINGS_SYSTEM_SECTION_IDS.network,
      titleKey: 'pages.system.siteSettings.groupNetwork',
    },
    { id: SITE_SETTINGS_SYSTEM_SECTION_IDS.password, titleKey: 'pages.system.siteSettings.groupPasswordPolicy' },
  ] as const;

  const systemSettingsContent = (
    <Row gutter={[0, 16]}>
      <Col span={24} {...systemSettingsSectionCol(SITE_SETTINGS_SYSTEM_SECTION_IDS.function)}>
        <SiteSettingsSystemSection title={t('pages.system.siteSettings.tabFunction')}>
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="enable_launch_wizard"
                label={t('pages.system.siteSettings.enableLaunchWizard')}
                valuePropName="checked"
                tooltip={t('pages.system.siteSettings.enableLaunchWizardTooltip')}
              >
                <Switch />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="enable_system_dashboard"
                label={t('pages.system.siteSettings.enableSystemDashboard')}
                valuePropName="checked"
                tooltip={t('pages.system.siteSettings.enableSystemDashboardTooltip')}
              >
                <Switch />
              </Form.Item>
            </Col>
          </Row>
        </SiteSettingsSystemSection>
      </Col>
      <Col span={24} {...systemSettingsSectionCol(SITE_SETTINGS_SYSTEM_SECTION_IDS.security)}>
        <SiteSettingsSystemSection title={t('pages.system.siteSettings.groupSecurity')}>
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="security.token_check_interval"
                label={t('pages.system.configCenter.param.security_token_check_interval')}
                tooltip={t('pages.system.configCenter.param.security_token_check_interval_desc')}
              >
                <InputNumber min={10} max={300} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="security.inactivity_timeout"
                label={t('pages.system.configCenter.param.security_inactivity_timeout')}
                tooltip={t('pages.system.configCenter.param.security_inactivity_timeout_desc')}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="security.user_cache_time"
                label={t('pages.system.configCenter.param.security_user_cache_time')}
                tooltip={t('pages.system.configCenter.param.security_user_cache_time_desc')}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </SiteSettingsSystemSection>
      </Col>
      <Col span={24} {...systemSettingsSectionCol(SITE_SETTINGS_SYSTEM_SECTION_IDS.ui)}>
        <SiteSettingsSystemSection title={t('pages.system.siteSettings.groupUi')}>
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="ui.max_tabs"
                label={t('pages.system.configCenter.param.ui_max_tabs')}
                tooltip={t('pages.system.configCenter.param.ui_max_tabs_desc')}
              >
                <InputNumber min={5} max={50} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="ui.default_page_size"
                label={t('pages.system.configCenter.param.ui_default_page_size')}
                tooltip={t('pages.system.configCenter.param.ui_default_page_size_desc')}
              >
                <InputNumber min={5} max={100} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="ui.table_loading_delay"
                label={t('pages.system.configCenter.param.ui_table_loading_delay')}
                tooltip={t('pages.system.configCenter.param.ui_table_loading_delay_desc')}
              >
                <InputNumber min={0} max={1000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </SiteSettingsSystemSection>
      </Col>
      <Col span={24} {...systemSettingsSectionCol(SITE_SETTINGS_SYSTEM_SECTION_IDS.appearance)}>
        <SiteSettingsSystemSection title={t('pages.system.siteSettings.groupAppearance')}>
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="theme_config.colorPrimary"
                label={t('pages.system.configCenter.param.theme_config_colorPrimary')}
                tooltip={t('pages.system.configCenter.param.theme_config_colorPrimary_desc')}
                getValueFromEvent={(c: any) => (typeof c?.toHexString === 'function' ? c.toHexString() : c)}
              >
                <ColorPicker showText />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="user_location.mode"
                label={t('pages.system.configCenter.param.user_location')}
                tooltip={t('pages.system.configCenter.param.user_location_desc')}
                initialValue="ip"
              >
                <Radio.Group
                  options={[
                    {
                      label: t('pages.system.configCenter.param.user_location_mode_ip'),
                      value: 'ip',
                    },
                    {
                      label: t('pages.system.configCenter.param.user_location_mode_manual'),
                      value: 'manual',
                    },
                  ]}
                />
              </Form.Item>
            </Col>
            <Form.Item noStyle shouldUpdate={(prev, cur) => prev['user_location.mode'] !== cur['user_location.mode']}>
              {() =>
                form.getFieldValue('user_location.mode') === 'manual' ? (
                  <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                    <Form.Item
                      name="user_location.region_codes"
                      label={t('pages.system.configCenter.param.user_location_region')}
                      tooltip={t('pages.system.configCenter.param.user_location_region_desc')}
                      rules={[
                        {
                          required: true,
                          type: 'array',
                          min: 1,
                          message: t('pages.system.configCenter.param.user_location_region_required'),
                        },
                      ]}
                    >
                      <Cascader
                        options={CHINA_ADMIN_REGION_OPTIONS}
                        placeholder={t('pages.system.configCenter.param.user_location_region_placeholder')}
                        showSearch
                        changeOnSelect
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  </Col>
                ) : null
              }
            </Form.Item>
          </Row>
        </SiteSettingsSystemSection>
      </Col>
      <Col span={24} {...systemSettingsSectionCol(SITE_SETTINGS_SYSTEM_SECTION_IDS.network)}>
        <SiteSettingsSystemSection title={t('pages.system.siteSettings.groupNetwork')}>
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="network.timeout"
                label={t('pages.system.configCenter.param.network_timeout')}
                tooltip={t('pages.system.configCenter.param.network_timeout_desc')}
              >
                <InputNumber min={1000} max={280000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="system.max_retries"
                label={t('pages.system.configCenter.param.system_max_retries')}
                tooltip={t('pages.system.configCenter.param.system_max_retries_desc')}
              >
                <InputNumber min={0} max={5} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </SiteSettingsSystemSection>
      </Col>
      <Col span={24} {...systemSettingsSectionCol(SITE_SETTINGS_SYSTEM_SECTION_IDS.password)}>
        <SiteSettingsSystemSection title={t('pages.system.siteSettings.groupPasswordPolicy')}>
          <Row gutter={[16, 0]}>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="security.password_mode"
                label={t('pages.system.siteSettings.passwordMode')}
                tooltip={t('pages.system.siteSettings.passwordModeTooltip')}
              >
                <ThemedSegmented
                  options={[
                    { label: t('pages.system.siteSettings.passwordModeSimple'), value: 'simple' },
                    { label: t('pages.system.siteSettings.passwordModeStrengthened'), value: 'strengthened' },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
              <Form.Item
                name="security.password_min_length"
                label={t('pages.system.siteSettings.passwordMinLength')}
                tooltip={t('pages.system.siteSettings.passwordMinLengthTooltip')}
              >
                <InputNumber min={6} max={128} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Form.Item noStyle shouldUpdate={(prev, cur) => prev['security.password_mode'] !== cur['security.password_mode']}>
              {({ getFieldValue }) =>
                getFieldValue('security.password_mode') === 'strengthened' ? (
                  <>
                    <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                      <Form.Item
                        name="security.password_min_char_classes"
                        label={t('pages.system.siteSettings.passwordMinCharClasses')}
                        tooltip={t('pages.system.siteSettings.passwordMinCharClassesTooltip')}
                      >
                        <InputNumber min={1} max={4} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                      <Form.Item
                        name="security.password_max_age_days"
                        label={t('pages.system.siteSettings.passwordMaxAgeDays')}
                        tooltip={t('pages.system.siteSettings.passwordMaxAgeDaysTooltip')}
                      >
                        <InputNumber min={0} max={365} style={{ width: '100%' }} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                      <Form.Item
                        name="security.password_check_personal_weak"
                        label={t('pages.system.siteSettings.passwordCheckPersonalWeak')}
                        valuePropName="checked"
                        tooltip={t('pages.system.siteSettings.passwordCheckPersonalWeakTooltip')}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="security.password_reset_help"
                        label={t('pages.system.siteSettings.passwordResetHelp')}
                        tooltip={t('pages.system.siteSettings.passwordResetHelpTooltip')}
                      >
                        <Input.TextArea rows={2} maxLength={500} showCount />
                      </Form.Item>
                    </Col>
                  </>
                ) : (
                  <Col span={24}>
                    <Typography.Text type="secondary">
                      {t('pages.system.siteSettings.passwordModeSimpleHint')}
                    </Typography.Text>
                  </Col>
                )
              }
            </Form.Item>
          </Row>
        </SiteSettingsSystemSection>
      </Col>
    </Row>
  );

  const systemSettingsWithActions = SITE_SETTINGS_SYSTEM_LAYOUT_PILOT ? (
    <SiteSettingsSystemPilotLayout anchors={systemSettingsAnchorKeys} footer={actionButtons}>
      {systemSettingsContent}
    </SiteSettingsSystemPilotLayout>
  ) : (
    <>
      {systemSettingsContent}
      {actionButtons}
    </>
  );

  const loginPageSettingsContent = (
    <Row gutter={[16, 16]}>
      <Col span={24}>
        <LoginPageEditorSplitPanel
                preview={
                  <>
                    <div className="login-page-editor-split-preview-header">
                      <Typography.Text strong>{t('pages.system.siteSettings.loginLeftPreview')}</Typography.Text>
                      <ThemedSegmented
                        size="small"
                        value={loginPreviewLocale}
                        onChange={(value) => setLoginPreviewLocale(value as 'zh-CN' | 'en-US')}
                        options={[
                          { label: t('common.languages.zhCN'), value: 'zh-CN' },
                          { label: t('common.languages.enUS'), value: 'en-US' },
                        ]}
                      />
                    </div>
                    <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                      {t('pages.system.siteSettings.loginLeftPreviewHint')}
                    </Typography.Text>
                    <div className="login-page-editor-split-preview-body">
                      <LoginLeftColumnPreview
                        variant="editor-fill"
                        themeColor={loginThemeColorValue || '#1890ff'}
                        leftBackgroundColor={loginLeftBackgroundColorValue}
                        leftGradientEnabled={loginLeftGradientEnabledValue !== false}
                        locale={loginPreviewLocale}
                        platformName={loginLeftPreviewPlatformName}
                        loginTitle={
                          loginPreviewLocale === 'en-US' ? loginTitleEnValue : loginTitleValue
                        }
                        loginContent={
                          loginPreviewLocale === 'en-US' ? loginContentEnValue : loginContentValue
                        }
                        logoUrl={loginLeftPreviewLogoUrl}
                        logoShowBackground={loginLogoShowBackgroundValue !== false}
                        logoAspect={loginLogoAspectValue === 'original' ? 'original' : 'square'}
                        logoHeight={Number(loginLogoHeightValue) || 48}
                        contentWidth={Number(loginContentWidthValue) || 400}
                        textTone={loginTextToneValue}
                        decorationUrl={loginLeftDecorationPreviewUrl}
                        decorationLottieJson={loginLeftDecorationLottieJson}
                        backgroundUrl={backgroundLayerEnabled ? backgroundImageUrl : undefined}
                        decorationEnabled={loginDecorationPreviewMode === 'image'}
                        decorationLottieEnabled={loginDecorationPreviewMode === 'lottie'}
                        backgroundEnabled={backgroundLayerEnabled}
                        backgroundLinesEnabled={backgroundLinesLayerEnabled}
                      />
                    </div>
                  </>
                }
                settings={
                  <div className="login-page-editor-split-settings-stack">
                    <LoginDomainSettingsBlock tenantPathAccessUrl={tenantPathAccessUrl} />
                    <LoginLogoSettingsBlock
                      useCustomLoginLogo={useCustomLoginLogo}
                      onEnableCustomLoginLogo={() => setUseCustomLoginLogo(true)}
                      onDisableCustomLoginLogo={handleDisableCustomLoginLogo}
                      loginLogoUrl={loginLogoUrl}
                      loginLogoFileList={loginLogoFileList}
                      onLoginLogoUpload={handleLoginLogoUpload}
                      onClearLoginLogo={handleClearLoginLogo}
                      hasLoginLogoValue={
                        Boolean(loginLogoUrl || String(loginLogoValue || '').trim())
                      }
                    />
                    <LoginLocaleSettingsFields
                      key={loginPreviewLocale}
                      locale={loginPreviewLocale}
                      variant="site"
                    />
                    <LoginDecorationKindSettingsBlock
                      variant="site"
                      onAtLeastOneRequired={warnLoginVisualLayerAtLeastOne}
                      decorationUrl={decorationImageUrl}
                      decorationFileList={decorationFileList}
                      onDecorationUpload={handleDecorationUpload}
                      onClearDecoration={handleClearDecorationImage}
                      hasDecorationValue={
                        Boolean(decorationImageUrl || String(loginDecorationValue || '').trim())
                      }
                      onLottieUpload={handleDecorationLottieUpload}
                      onClearLottie={handleClearDecorationLottie}
                      hasLottieValue={Boolean(
                        decorationLottieFileList.length > 0 ||
                          String(loginDecorationLottieValue || '').trim(),
                      )}
                      lottieFileList={decorationLottieFileList}
                    />
                    <LoginBackgroundSettingsBlock
                      variant="site"
                      onAtLeastOneRequired={warnLoginVisualLayerAtLeastOne}
                      backgroundUrl={backgroundImageUrl}
                      backgroundFileList={backgroundFileList}
                      onBackgroundUpload={handleBackgroundUpload}
                      onClearBackground={handleClearBackgroundImage}
                      hasBackgroundValue={
                        Boolean(backgroundImageUrl || String(loginBackgroundValue || '').trim())
                      }
                    />
                    <LoginBackgroundLinesSettingsBlock
                      variant="site"
                      onAtLeastOneRequired={warnLoginVisualLayerAtLeastOne}
                    />
                    <Row gutter={16}>
                      <Col span={8}>
                        <Form.Item
                          name="login_theme_color"
                          label={t('pages.system.siteSettings.loginPageThemeColor')}
                          getValueFromEvent={(c: any) => (typeof c?.toHexString === 'function' ? c.toHexString() : c)}
                        >
                          <ColorPicker showText />
                        </Form.Item>
                      </Col>
                      <Col span={8}>
                        <Form.Item
                          name="login_left_background_color"
                          label={t('pages.system.siteSettings.loginLeftBackgroundColor')}
                          tooltip={t('pages.system.siteSettings.loginLeftBackgroundColorTooltip')}
                          getValueProps={(value) => ({ value: value || undefined })}
                          getValueFromEvent={(c: any) => {
                            if (c == null) return '';
                            return typeof c?.toHexString === 'function' ? c.toHexString() : c;
                          }}
                        >
                          <ColorPicker showText allowClear />
                        </Form.Item>
                      </Col>
                      <Col span={8}>
                        <Form.Item
                          name="login_left_gradient_enabled"
                          label={t('pages.system.siteSettings.loginLeftGradient')}
                          tooltip={t('pages.system.siteSettings.loginLeftGradientTooltip')}
                          valuePropName="checked"
                        >
                          <Switch />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>
                }
        />
      </Col>
      <Col span={24}>
        <LoginFeatureSwitchesBlock />
      </Col>
    </Row>
  );

  const loginPageSettingsWithActions = (
    <>
      {loginPageSettingsContent}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-start' }}>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={loadSiteSetting}
            loading={loading}
          >
            {t('common.refresh')}
          </Button>
          <Button
            onClick={handleResetLoginPageSettings}
            loading={saving}
          >
            {t('common.reset')}
          </Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            onClick={handleSave}
            loading={saving}
          >
            {t('common.save')}
          </Button>
        </Space>
      </div>
    </>
  );

  const branchOrgColumns: ProColumns<BranchOrganizationItem>[] = alignProColumns([
    {
      title: t('pages.system.siteSettings.branchOrgColumnName'),
      dataIndex: 'name',
      key: 'name',
      minWidth: 240,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
    },
    {
      title: t('pages.system.siteSettings.branchOrgColumnDomain'),
      dataIndex: 'domain',
      key: 'branch_org_domain',
      width: 168,
      minWidth: 168,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      hideInSearch: true,
    },
    {
      title: t('pages.system.siteSettings.branchOrgColumnPlan'),
      dataIndex: 'plan',
      key: 'branch_org_plan',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      hideInSearch: true,
      render: (_, record) => {
        const value = record.plan;
        const color =
          value === TenantPlan.ENTERPRISE
            ? 'gold'
            : value === TenantPlan.PROFESSIONAL
              ? 'purple'
              : 'blue';
        const labelMap: Record<string, string> = {
          [TenantPlan.TRIAL]: t('pages.infra.tenant.planTrial'),
          [TenantPlan.BASIC]: t('pages.infra.tenant.planBasic'),
          [TenantPlan.PROFESSIONAL]: t('pages.infra.tenant.planProfessional'),
          [TenantPlan.ENTERPRISE]: t('pages.infra.tenant.planEnterprise'),
        };
        return <MarkerTag color={color}>{labelMap[value] || value}</MarkerTag>;
      },
    },
    {
      title: t('pages.system.siteSettings.branchOrgColumnQuota'),
      key: 'branch_org_quota',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'center',
      hideInSearch: true,
      render: (_, record) => `${record.user_count || 0}/${record.max_users}`,
    },
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at',
      key: 'created_at',
      ...UNI_TABLE_SITE_DATETIME_COLUMN_DEFAULTS,
      render: (_, record) => formatDateTimeBySiteSetting(record.created_at),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      key: 'lifecycle',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const value = record.status;
        const color =
          value === TenantStatus.ACTIVE
            ? 'success'
            : value === TenantStatus.SUSPENDED
              ? 'error'
              : 'default';
        const labelMap: Record<string, string> = {
          [TenantStatus.ACTIVE]: t('pages.infra.tenant.statusActive'),
          [TenantStatus.INACTIVE]: t('pages.infra.tenant.statusInactive'),
          [TenantStatus.EXPIRED]: t('pages.infra.tenant.statusExpired'),
          [TenantStatus.SUSPENDED]: t('pages.infra.tenant.statusSuspended'),
        };
        return renderSystemStatusTag(labelMap[value] || value, color);
      },
    },
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => [
        <Button
          key="edit"
          {...rowActionKind('update')}
          onClick={() => openEditBranchOrgModal(record)}
        />,
      ],
    },
  ]);

  const branchOrganizationsTabContent = (
    <Space orientation="vertical" style={{ width: '100%' }} size={16}>
      <Space size={12}>
        <span>{t('pages.system.siteSettings.branchOrgTitle')}</span>
        <Typography.Text type="secondary">
          {t('pages.system.siteSettings.branchOrgHint')}
        </Typography.Text>
      </Space>
      <UniTable<BranchOrganizationItem>
        columnPersistenceId="pages.system.site-settings.branch-organizations"
        actionRef={branchOrgActionRef}
        rowKey="id"
        viewTypes={['table']}
        showFuzzySearch={false}
        showAdvancedSearch={false}
        showImportButton={false}
        showExportButton={false}
        columns={branchOrgColumns}
        request={async (params) => {
          try {
            const result = await getBranchOrganizationList({
              page: params.current,
              page_size: params.pageSize,
            });
            return {
              data: result.items || [],
              success: true,
              total: result.total || 0,
            };
          } catch (error: any) {
            messageApi.error(error?.message || t('pages.system.siteSettings.branchOrgListLoadFailed'));
            return { data: [], success: false, total: 0 };
          }
        }}
        showCreateButton={!!branchOrgCapability?.can_create_branch_organization}
        createButtonText={t('pages.system.siteSettings.branchOrgCreateButton')}
        onCreate={openCreateBranchOrgModal}
      />
    </Space>
  );

  const tenantInitTabContent = <TenantInitDataPanel />;
  const showBranchOrganizationsTab = !!branchOrgCapability && !branchOrgCapability.is_branch_organization;
  const showLoginPageTab = !branchOrgCapability?.is_branch_organization;

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={formInitialValues}
      style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      <style>{`
        .site-settings-basic-info-fields .ant-form-item-label > label {
          font-weight: 600;
        }
        .site-settings-site-name-item > .ant-form-item-label > label {
          display: inline-flex !important;
          align-items: center !important;
          height: 22px !important;
          line-height: 22px !important;
        }
        .site-settings-site-name-item > .ant-form-item-label > label .anticon {
          display: inline-flex !important;
          align-items: center !important;
          margin-inline-start: 4px;
          line-height: 1 !important;
        }
        .site-settings-site-name-item > .ant-form-item-label > label .ant-switch {
          margin-block: 0 !important;
          vertical-align: middle !important;
        }
      `}</style>
      <MultiTabListPageTemplate
        style={{ flex: 1, minHeight: 0 }}
        activeTabKey={activeTabKey}
        onTabChange={setActiveTabKey}
        tabBodyScroll={activeTabKey === 'login-page'}
        tabs={[
          { key: 'basic', label: (<Space><InfoCircleOutlined /><span>{t('pages.system.siteSettings.tabBasic')}</span></Space>), children: basicInfoWithActions },
          { key: 'system', label: (<Space><SettingOutlined /><span>{t('pages.system.siteSettings.tabSystem')}</span></Space>), children: systemSettingsWithActions },
          ...(showBranchOrganizationsTab
            ? [{ key: 'branch-organizations', label: (<Space><ApartmentOutlined /><span>{t('pages.system.siteSettings.tabBranchOrganizations')}</span></Space>), children: branchOrganizationsTabContent }]
            : []),
          ...(showLoginPageTab
            ? [{ key: 'login-page', label: (<Space><GlobalOutlined /><span>{t('pages.system.siteSettings.tabLoginPage')}</span></Space>), children: loginPageSettingsWithActions }]
            : []),
          { key: 'init-data', label: (<Space><CloudDownloadOutlined /><span>{t('pages.system.siteSettings.tabInitData')}</span></Space>), children: tenantInitTabContent },
        ]}
      />

      {/* 图片剪裁弹窗 */}
      <ImageCropper
        open={cropModalVisible}
        title={t('pages.system.siteSettings.cropTitle')}
        image={selectedImageFile}
        defaultShape="rect"
        onCancel={handleCropCancel}
        onConfirm={handleCropConfirm}
      />
      <SiteLogoPickerModal
        open={logoPickerOpen}
        onCancel={() => setLogoPickerOpen(false)}
        onSelect={handleSelectExistingLogo}
        currentUuid={
          logoEditTarget === 'site_logo_dark'
            ? (typeof siteLogoDarkValue === 'string' ? siteLogoDarkValue : undefined)
            : (typeof siteLogoValue === 'string' ? siteLogoValue : undefined)
        }
      />
      <LogoThemeColorModal
        open={logoThemeColorOpen}
        logoUrl={logoUrl}
        currentThemeHex={
          typeof themeColorPrimaryValue === 'string'
            ? themeColorPrimaryValue
            : normalizeColorValue(themeColorPrimaryValue, '#1890ff')
        }
        onCancel={() => setLogoThemeColorOpen(false)}
        onApply={handleApplyLogoThemeColor}
      />
      <Modal
        title={
          branchOrgModalMode === 'edit'
            ? t('pages.system.siteSettings.branchOrgEditModalTitle')
            : t('pages.system.siteSettings.branchOrgCreateModalTitle')
        }
        open={branchOrgModalOpen}
        onCancel={closeBranchOrgModal}
        onOk={handleBranchOrgModalOk}
        okButtonProps={{ loading: creatingBranchOrg || updatingBranchOrg }}
        destroyOnHidden
      >
        <Form form={branchOrgForm} layout="vertical">
          <Form.Item name="name" label={t('pages.system.siteSettings.branchOrgNameLabel')} rules={[{ required: true, message: t('pages.system.siteSettings.branchOrgNameRequired') }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="domain"
            label={t('pages.system.siteSettings.branchOrgDomainLabel')}
            rules={[
              { required: true, message: t('pages.system.siteSettings.branchOrgDomainRequired') },
              { pattern: /^[a-z0-9-]+$/, message: t('pages.system.siteSettings.branchOrgDomainPattern') },
            ]}
          >
            <Input />
          </Form.Item>
          {branchOrgModalMode === 'edit' && (
            <Form.Item
              name="status"
              label={t('common.status')}
              rules={[{ required: true, message: t('pages.system.siteSettings.branchOrgStatusRequired') }]}
            >
              <Select
                options={[
                  { label: t('pages.infra.tenant.statusActive'), value: TenantStatus.ACTIVE },
                  { label: t('pages.infra.tenant.statusInactive'), value: TenantStatus.INACTIVE },
                  { label: t('pages.infra.tenant.statusExpired'), value: TenantStatus.EXPIRED },
                  { label: t('pages.infra.tenant.statusSuspended'), value: TenantStatus.SUSPENDED },
                ]}
              />
            </Form.Item>
          )}
          {branchOrgModalMode === 'create' && (
            <>
              <Form.Item label={t('pages.system.siteSettings.branchOrgAdminDefaultLabel')}>
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <Typography.Text type="secondary">
                    {t('pages.system.siteSettings.branchOrgAdminDefaultHint')}
                  </Typography.Text>
                  {!useNewBranchAdmin && (
                    <Button onClick={() => setUseNewBranchAdmin(true)}>{t('pages.system.siteSettings.branchOrgAddAdminButton')}</Button>
                  )}
                </Space>
              </Form.Item>
              {useNewBranchAdmin && (
                <>
                  <Form.Item name="admin_username" label={t('pages.system.siteSettings.branchOrgAdminUsernameLabel')} rules={[{ required: true, message: t('pages.system.siteSettings.branchOrgAdminUsernameRequired') }]}>
                    <Input />
                  </Form.Item>
                  <Form.Item name="admin_password" label={t('pages.system.siteSettings.branchOrgAdminPasswordLabel')} rules={[{ required: true, message: t('pages.system.siteSettings.branchOrgAdminPasswordRequired') }, { min: 8, message: t('pages.system.siteSettings.branchOrgAdminPasswordMin') }]}>
                    <Input.Password />
                  </Form.Item>
                  <Form.Item name="admin_full_name" label={t('pages.system.siteSettings.branchOrgAdminFullNameLabel')}>
                    <Input />
                  </Form.Item>
                  <Form.Item name="admin_phone" label={t('pages.system.siteSettings.branchOrgAdminPhoneLabel')} rules={[{ pattern: /^$|^1[3-9]\d{9}$/, message: t('pages.system.siteSettings.branchOrgAdminPhonePattern') }]}>
                    <Input />
                  </Form.Item>
                </>
              )}
            </>
          )}
        </Form>
      </Modal>
    </Form>
  );
};

export default SiteSettingsPage;
