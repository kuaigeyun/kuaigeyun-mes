/**
 * 平台设置页面
 *
 * 用于管理平台设置信息（平台名称、Logo、联系方式等）
 * 支持LOGO上传和登录页配置
 *
 * @author Auto (AI Assistant)
 * @date 2026-01-06
 */

import { useTranslation } from 'react-i18next';
import { ProForm, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { App, Card, Button, Space, Upload, Form, ColorPicker, Row, Col, Input, Switch, Typography, Spin } from 'antd';
import { UploadOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { UploadFile, UploadProps } from 'antd';
import { ListPageTemplate } from '../../../../components/layout-templates';
import { ThemedSegmented } from '../../../../components/themed-segmented';
import {
  getPlatformSettings,
  updatePlatformSettings,
  type PlatformSettingsUpdateRequest,
} from '../../../../services/platformSettings';
import { uploadFile, getSiteLogoPreview, invalidateSiteLogoPreviewCache, FileUploadResponse } from '../../../../services/file';
import { parseLottieJsonFile } from '../../../../utils/loginDecorationLottie';
import ImageCropper from '../../../../components/image-cropper';
import { applyFavicon } from '../../../../utils/favicon';
import { applySearchEngineIndexing } from '../../../../utils/searchEngineIndexing';
import {
  LoginLeftColumnPreview,
  LoginPageEditorSplitPanel,
  LoginLocaleSettingsFields,
  LoginDecorationKindSettingsBlock,
  LoginBackgroundLinesSettingsBlock,
  LoginBackgroundSettingsBlock,
  LoginFeatureSwitchesBlock,
  LoginLogoSettingsBlock,
} from '../../../../components/login-page-editor';
import {
  isLoginVisualLayerEnabled,
  readLoginVisualLayerFlags,
  resolveLoginDecorationMode,
  validateLoginVisualLayers,
} from '../../../../utils/loginVisualLayers';
import { resolveLoginQuickProviders } from '../../../../constants/loginQuickProviders';
import { normalizeLoginTextTone } from '../../../../utils/loginTextTone';

/**
 * 平台设置页面组件
 */
type PlatformSettingsPageMode = 'basic' | 'login';

interface PlatformSettingsPageProps {
  mode?: PlatformSettingsPageMode;
}

export default function PlatformSettingsPage({ mode = 'basic' }: PlatformSettingsPageProps) {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = ProForm.useForm<PlatformSettingsUpdateRequest>();
  
  // LOGO上传相关状态
  const [logoFileList, setLogoFileList] = useState<UploadFile[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);
  const [cropModalVisible, setCropModalVisible] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);

  // Favicon 上传相关状态
  const [faviconFileList, setFaviconFileList] = useState<UploadFile[]>([]);
  const [faviconUrl, setFaviconUrl] = useState<string | undefined>(undefined);
  const [faviconCropModalVisible, setFaviconCropModalVisible] = useState(false);
  const [selectedFaviconFile, setSelectedFaviconFile] = useState<File | null>(null);
  const [decorationFileList, setDecorationFileList] = useState<UploadFile[]>([]);
  const [decorationLottieFileList, setDecorationLottieFileList] = useState<UploadFile[]>([]);
  const [decorationUrl, setDecorationUrl] = useState<string | undefined>(undefined);
  const [backgroundFileList, setBackgroundFileList] = useState<UploadFile[]>([]);
  const [backgroundUrl, setBackgroundUrl] = useState<string | undefined>(undefined);
  const [loginPreviewLocale, setLoginPreviewLocale] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const platformNameValue = Form.useWatch('platform_name', form);
  const platformNameEnValue = Form.useWatch('platform_name_en', form);
  const platformLogoValue = Form.useWatch('platform_logo', form);
  const faviconFieldValue = Form.useWatch('favicon', form);
  const loginTitleValue = Form.useWatch('login_title', form);
  const loginTitleEnValue = Form.useWatch('login_title_en', form);
  const loginContentValue = Form.useWatch('login_content', form);
  const loginContentEnValue = Form.useWatch('login_content_en', form);
  const themeColorValue = Form.useWatch('theme_color', form);
  const loginLeftBackgroundColorValue = Form.useWatch('login_left_background_color', form);
  const loginLeftGradientEnabledValue = Form.useWatch('login_left_gradient_enabled', form);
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

  const { data: settings, isLoading } = useQuery({
    queryKey: ['platformSettings'],
    queryFn: getPlatformSettings,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const decorationLayerEnabled = isLoginVisualLayerEnabled(loginDecorationEnabledValue);
  const decorationLottieLayerEnabled = isLoginVisualLayerEnabled(loginDecorationLottieEnabledValue);
  const loginDecorationPreviewMode = resolveLoginDecorationMode({
    decorationEnabled: decorationLayerEnabled,
    lottieEnabled: decorationLottieLayerEnabled,
  });
  const loginLeftDecorationPreviewUrl = useMemo(() => {
    if (loginDecorationPreviewMode !== 'image') return undefined;
    if (decorationUrl) return decorationUrl;
    const fromFile = decorationFileList[0]?.url;
    if (typeof fromFile === 'string' && fromFile.trim()) return fromFile;
    const raw = String(loginDecorationValue || '').trim();
    if (raw && !isUUID(raw)) return raw.trim();
    return undefined;
  }, [loginDecorationPreviewMode, decorationUrl, decorationFileList, loginDecorationValue]);
  const loginLeftDecorationLottieJson = useMemo(() => {
    if (loginDecorationPreviewMode !== 'lottie') return undefined;
    const raw = String(loginDecorationLottieValue || '').trim();
    return raw || undefined;
  }, [loginDecorationPreviewMode, loginDecorationLottieValue]);

  const loginLeftPreviewPlatformName = useMemo(() => {
    if (loginPreviewLocale === 'en-US') {
      const localized = String(platformNameEnValue || '').trim();
      if (localized) return localized;
      return String(settings?.platform_name_en || platformNameValue || settings?.platform_name || '').trim();
    }
    return String(platformNameValue || settings?.platform_name || '').trim();
  }, [loginPreviewLocale, platformNameEnValue, platformNameValue, settings]);

  const loginLeftPreviewLogoUrl = useMemo(() => {
    if (logoUrl) return logoUrl;
    const fromFile = logoFileList[0]?.url;
    if (typeof fromFile === 'string' && fromFile.trim()) return fromFile;
    const raw = String(platformLogoValue ?? settings?.platform_logo ?? '').trim();
    if (raw && !isUUID(raw)) return raw;
    return undefined;
  }, [logoUrl, logoFileList, platformLogoValue, settings?.platform_logo]);

  const backgroundLinesLayerEnabled = isLoginVisualLayerEnabled(loginBackgroundLinesEnabledValue);
  const backgroundLayerEnabled = isLoginVisualLayerEnabled(loginBackgroundEnabledValue);
  const hasPlatformLogoConfigured = Boolean(
    String(platformLogoValue ?? settings?.platform_logo ?? '').trim(),
  );
  const hasFaviconConfigured = Boolean(
    String(faviconFieldValue ?? settings?.favicon ?? '').trim(),
  );
  const platformLogoPreviewMissing = hasPlatformLogoConfigured && !logoUrl;
  const faviconPreviewMissing = hasFaviconConfigured && !faviconUrl;

  // 更新平台设置
  const updateMutation = useMutation({
    mutationFn: (data: PlatformSettingsUpdateRequest) => updatePlatformSettings(data),
    onSuccess: (data) => {
      messageApi.success(t('pages.infra.platform.updateSuccess'));
      // 立即同步本地表单与缓存，避免 UI 仍短暂显示旧值造成“没保存”的错觉
      // 默认登录组织仅在组织管理维护，本页不读写 default_tenant_id
      form.setFieldsValue({
        platform_name: data.platform_name,
        platform_name_en: data.platform_name_en,
        platform_logo: data.platform_logo,
        favicon: data.favicon,
        login_title: data.login_title,
        login_title_en: data.login_title_en,
        login_content: data.login_content,
        login_content_width: Number(data.login_content_width) || 400,
        login_text_tone: normalizeLoginTextTone(data.login_text_tone),
        login_content_en: data.login_content_en,
        login_decoration_image: data.login_decoration_image,
        login_decoration_lottie_json: data.login_decoration_lottie_json,
        login_background_image: data.login_background_image,
        login_decoration_enabled: data.login_decoration_enabled ?? true,
        login_decoration_lottie_enabled: data.login_decoration_lottie_enabled ?? true,
        login_background_lines_enabled: data.login_background_lines_enabled ?? true,
        login_background_enabled: data.login_background_enabled ?? true,
        login_logo_show_background: data.login_logo_show_background !== false,
        login_logo_aspect: data.login_logo_aspect === 'original' ? 'original' : 'square',
        login_logo_height: Number(data.login_logo_height) || 48,
        icp_license: data.icp_license,
        icp_license_en: data.icp_license_en,
        theme_color: data.theme_color || '#1890ff',
        login_left_background_color: data.login_left_background_color || undefined,
        login_left_gradient_enabled: data.login_left_gradient_enabled !== false,
        tenant_auto_approve: data.tenant_auto_approve ?? false,
        float_button_enabled: data.float_button_enabled === true,
        copyright_menu_enabled: data.copyright_menu_enabled ?? true,
        custom_apps_contact_qr_enabled: data.custom_apps_contact_qr_enabled ?? false,
        search_engine_indexing_enabled: data.search_engine_indexing_enabled !== false,
        login_guest_enabled: data.login_guest_enabled ?? true,
        login_client_win_enabled: data.login_client_win_enabled ?? true,
        login_client_android_enabled: data.login_client_android_enabled ?? true,
        login_quick_enabled: data.login_quick_enabled ?? true,
        login_quick_providers: resolveLoginQuickProviders(data.login_quick_providers),
        gitee_oauth_client_id: data.gitee_oauth_client_id || undefined,
        gitee_oauth_client_secret: undefined,
        enable_register: data.enable_register ?? true,
      });
      queryClient.setQueryData(['platformSettings'], data);
      queryClient.invalidateQueries({ queryKey: ['platformSettings'] });
      queryClient.invalidateQueries({ queryKey: ['platformSettingsPublic'] });
      queryClient.invalidateQueries({ queryKey: ['tenantClientDownloads'] });
      applyFavicon(data.favicon).catch(() => applyFavicon(undefined));
      applySearchEngineIndexing(data.search_engine_indexing_enabled);
    },
    onError: (error: any) => {
      messageApi.error(error?.message || t('pages.infra.platform.updateFailed'));
    },
  });

  /**
   * 判断字符串是否是UUID格式
   */
  const isUUID = (str: string): boolean => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
  };

  /**
   * 加载 Favicon 预览 URL
   */
  const loadFaviconPreview = async (faviconValue: string | null | undefined) => {
    if (!faviconValue || !faviconValue.trim()) {
      setFaviconUrl(undefined);
      setFaviconFileList([]);
      return;
    }
    if (isUUID(faviconValue.trim())) {
      const previewInfo = await getSiteLogoPreview(faviconValue.trim(), {
        brandingCategory: 'platform-favicon',
      });
      if (!previewInfo?.preview_url) {
        setFaviconUrl(undefined);
        setFaviconFileList([]);
        return;
      }
      setFaviconUrl(previewInfo.preview_url);
      setFaviconFileList([{
        uid: faviconValue.trim(),
        name: 'Favicon',
        status: 'done',
        url: previewInfo.preview_url,
      }]);
    } else {
      setFaviconUrl(faviconValue.trim());
      setFaviconFileList([{
        uid: faviconValue.trim(),
        name: 'Favicon',
        status: 'done',
        url: faviconValue.trim(),
      }]);
    }
  };

  /**
   * 加载LOGO预览URL
   */
  const loadLogoPreview = async (logoValue: string | null | undefined) => {
    if (!logoValue || !logoValue.trim()) {
      setLogoUrl(undefined);
      setLogoFileList([]);
      return;
    }

    // 如果是UUID格式，获取文件预览URL
    if (isUUID(logoValue.trim())) {
      const previewInfo = await getSiteLogoPreview(logoValue.trim(), {
        brandingCategory: 'platform-logo',
      });
      if (!previewInfo?.preview_url) {
        setLogoUrl(undefined);
        setLogoFileList([]);
        return;
      }
      setLogoUrl(previewInfo.preview_url);
      setLogoFileList([{
        uid: logoValue.trim(),
        name: t('pages.infra.platform.platformLogo'),
        status: 'done',
        url: previewInfo.preview_url,
      }]);
    } else {
      // 如果是URL格式，直接使用
      setLogoUrl(logoValue.trim());
      setLogoFileList([{
        uid: logoValue.trim(),
        name: t('pages.infra.platform.platformLogo'),
        status: 'done',
        url: logoValue.trim(),
      }]);
    }
  };

  const loadDecorationPreview = async (imageValue: string | undefined) => {
    if (!imageValue || !imageValue.trim()) {
      setDecorationUrl(undefined);
      setDecorationFileList([]);
      return;
    }
    if (isUUID(imageValue.trim())) {
      try {
        const previewInfo = await getSiteLogoPreview(imageValue.trim(), {
          brandingCategory: 'platform-logo',
        });
        if (!previewInfo?.preview_url) {
          setDecorationUrl(undefined);
          setDecorationFileList([]);
          return;
        }
        setDecorationUrl(previewInfo.preview_url);
        setDecorationFileList([{
          uid: imageValue.trim(),
          name: t('pages.infra.platform.loginDecorationImage'),
          status: 'done',
          url: previewInfo.preview_url,
        }]);
      } catch {
        setDecorationUrl(undefined);
        setDecorationFileList([]);
      }
      return;
    }
    setDecorationUrl(imageValue.trim());
    setDecorationFileList([{
      uid: imageValue.trim(),
      name: t('pages.infra.platform.loginDecorationImage'),
      status: 'done',
      url: imageValue.trim(),
    }]);
  };

  const loadBackgroundPreview = async (imageValue: string | undefined) => {
    if (!imageValue || !imageValue.trim()) {
      setBackgroundUrl(undefined);
      setBackgroundFileList([]);
      return;
    }
    if (isUUID(imageValue.trim())) {
      try {
        const previewInfo = await getSiteLogoPreview(imageValue.trim(), {
          brandingCategory: 'platform-logo',
        });
        if (!previewInfo?.preview_url) {
          setBackgroundUrl(undefined);
          setBackgroundFileList([]);
          return;
        }
        setBackgroundUrl(previewInfo.preview_url);
        setBackgroundFileList([{
          uid: imageValue.trim(),
          name: t('pages.infra.platform.loginBackgroundImage'),
          status: 'done',
          url: previewInfo.preview_url,
        }]);
      } catch {
        setBackgroundUrl(undefined);
        setBackgroundFileList([]);
      }
      return;
    }
    setBackgroundUrl(imageValue.trim());
    setBackgroundFileList([{
      uid: imageValue.trim(),
      name: t('pages.infra.platform.loginBackgroundImage'),
      status: 'done',
      url: imageValue.trim(),
    }]);
  };

  const warnLoginVisualLayerAtLeastOne = () => {
    messageApi.warning(t('pages.system.siteSettings.loginVisualLayerAtLeastOne'));
  };

  // 当设置数据加载完成时，填充表单
  useEffect(() => {
    if (settings) {
      form.setFieldsValue({
        platform_name: settings.platform_name,
        platform_name_en: settings.platform_name_en,
        platform_logo: settings.platform_logo,
        favicon: settings.favicon,
        login_title: settings.login_title,
        login_title_en: settings.login_title_en,
        login_content: settings.login_content,
        login_content_width: Number(settings.login_content_width) || 400,
        login_text_tone: normalizeLoginTextTone(settings.login_text_tone),
        login_content_en: settings.login_content_en,
        login_decoration_image: settings.login_decoration_image,
        login_decoration_lottie_json: settings.login_decoration_lottie_json,
        login_background_image: settings.login_background_image,
        login_decoration_enabled: settings.login_decoration_enabled !== false,
        login_decoration_lottie_enabled: settings.login_decoration_lottie_enabled !== false,
        login_background_lines_enabled: settings.login_background_lines_enabled !== false,
        login_background_enabled: settings.login_background_enabled !== false,
        login_logo_show_background: settings.login_logo_show_background !== false,
        login_logo_aspect: settings.login_logo_aspect === 'original' ? 'original' : 'square',
        login_logo_height: Number(settings.login_logo_height) || 48,
        icp_license: settings.icp_license,
        icp_license_en: settings.icp_license_en,
        theme_color: settings.theme_color || '#1890ff',
        login_left_background_color: settings.login_left_background_color || undefined,
        login_left_gradient_enabled: settings.login_left_gradient_enabled !== false,
        tenant_auto_approve: settings.tenant_auto_approve ?? false,
        float_button_enabled: settings.float_button_enabled === true,
        copyright_menu_enabled: settings.copyright_menu_enabled ?? true,
        custom_apps_contact_qr_enabled: settings.custom_apps_contact_qr_enabled ?? false,
        search_engine_indexing_enabled: settings.search_engine_indexing_enabled !== false,
        login_guest_enabled: settings.login_guest_enabled ?? true,
        login_client_win_enabled: settings.login_client_win_enabled ?? true,
        login_client_android_enabled: settings.login_client_android_enabled ?? true,
        login_quick_enabled: settings.login_quick_enabled ?? true,
        login_quick_providers: resolveLoginQuickProviders(settings.login_quick_providers),
        gitee_oauth_client_id: settings.gitee_oauth_client_id || undefined,
        gitee_oauth_client_secret: undefined,
        enable_register: settings.enable_register !== false,
      });
      
      // 加载LOGO预览
      loadLogoPreview(settings.platform_logo);
      // 加载 Favicon 预览
      loadFaviconPreview(settings.favicon);
      loadDecorationPreview(settings.login_decoration_image);
      syncDecorationLottieFileList(settings.login_decoration_lottie_json);
      loadBackgroundPreview(settings.login_background_image);
    }
  }, [settings, form]);

  useEffect(() => {
    const value = String(platformLogoValue || '').trim();
    if (!value) {
      setLogoUrl(undefined);
      setLogoFileList([]);
      return;
    }
    if (!isUUID(value)) {
      setLogoUrl(value);
      setLogoFileList([
        {
          uid: value,
          name: t('pages.infra.platform.platformLogo'),
          status: 'done',
          url: value,
        },
      ]);
      return;
    }
    if (value.length !== 36) return;
    void loadLogoPreview(value);
  }, [platformLogoValue]);

  /**
   * 处理LOGO文件选择（在剪裁之前）
   */
  const handleLogoFileSelect: UploadProps['beforeUpload'] = (file) => {
    if (!file.type.startsWith('image/')) {
      messageApi.error(t('pages.infra.platform.selectImage'));
      return false;
    }
    
    // 保存选中的文件，显示剪裁弹窗
    setSelectedImageFile(file);
    setCropModalVisible(true);
    
    // 阻止默认上传行为
    return false;
  };

  /**
   * 处理剪裁确认
   */
  const handleCropConfirm = async (croppedImageBlob: Blob) => {
    try {
      // 将Blob转换为File对象
      const croppedFile = new File([croppedImageBlob], selectedImageFile?.name || 'logo.png', {
        type: 'image/png',
        lastModified: Date.now(),
      });

      // 先使用本地文件创建预览URL（立即显示）
      const localPreviewUrl = URL.createObjectURL(croppedFile);
      setLogoUrl(localPreviewUrl);
      
      // 关闭剪裁弹窗
      setCropModalVisible(false);
      setSelectedImageFile(null);
      
      // 上传剪裁后的文件（使用category标记为平台logo）
      const response: FileUploadResponse = await uploadFile(croppedFile, {
        category: 'platform-logo',
        description: t('pages.infra.platform.platformLogo'),
      });
      
      if (response.uuid) {
        invalidateSiteLogoPreviewCache(response.uuid);
        form.setFieldsValue({
          platform_logo: response.uuid,
        });
        
        // 获取服务器预览URL
        let previewUrl: string | undefined = undefined;
        try {
          const previewInfo = await getSiteLogoPreview(response.uuid, {
            brandingCategory: 'platform-logo',
          });
          previewUrl = previewInfo?.preview_url;
          // 释放本地预览URL
          URL.revokeObjectURL(localPreviewUrl);
          // 使用服务器预览URL
          if (previewUrl) {
            setLogoUrl(previewUrl);
          }
        } catch (error) {
          // 如果获取预览URL失败，继续使用本地预览URL
          console.error('获取LOGO预览URL失败:', error);
        }
        
        // 更新LOGO文件列表
        setLogoFileList([{
          uid: response.uuid,
          name: response.original_name,
          status: 'done',
          url: previewUrl || localPreviewUrl,
        }]);
        
        messageApi.success(t('pages.infra.platform.logoUploadSuccess'));
      } else {
        URL.revokeObjectURL(localPreviewUrl);
        setLogoUrl(undefined);
        messageApi.error(t('pages.infra.platform.logoUploadFailed'));
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.logoUploadFailed'));
      setLogoUrl(undefined);
    }
  };

  /**
   * 处理剪裁取消
   */
  const handleCropCancel = () => {
    setCropModalVisible(false);
    setSelectedImageFile(null);
  };

  /**
   * 清除LOGO（立即保存，恢复默认图标）
   */
  const handleClearLogo = async () => {
    const previous = String(form.getFieldValue('platform_logo') ?? '').trim();
    try {
      await updateMutation.mutateAsync({ platform_logo: null });
      form.setFieldsValue({ platform_logo: null });
      setLogoUrl(undefined);
      setLogoFileList([]);
      if (previous && isUUID(previous)) {
        invalidateSiteLogoPreviewCache(previous);
      }
      messageApi.success(t('pages.infra.platform.logoCleared'));
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.updateFailed'));
    }
  };

  /**
   * 处理 Favicon 文件选择
   */
  const handleFaviconFileSelect: UploadProps['beforeUpload'] = (file) => {
    if (!file.type.startsWith('image/')) {
      messageApi.error(t('pages.infra.platform.selectImage'));
      return false;
    }
    setSelectedFaviconFile(file);
    setFaviconCropModalVisible(true);
    return false;
  };

  /**
   * 处理 Favicon 剪裁确认
   */
  const handleFaviconCropConfirm = async (croppedImageBlob: Blob) => {
    try {
      const croppedFile = new File([croppedImageBlob], selectedFaviconFile?.name || 'favicon.png', {
        type: 'image/png',
        lastModified: Date.now(),
      });
      const localPreviewUrl = URL.createObjectURL(croppedFile);
      setFaviconUrl(localPreviewUrl);
      setFaviconCropModalVisible(false);
      setSelectedFaviconFile(null);
      const response: FileUploadResponse = await uploadFile(croppedFile, {
        category: 'platform-favicon',
        description: t('pages.infra.platform.favicon'),
      });
      if (response.uuid) {
        invalidateSiteLogoPreviewCache(response.uuid);
        form.setFieldsValue({ favicon: response.uuid });
        let previewUrl: string | undefined;
        try {
          const previewInfo = await getSiteLogoPreview(response.uuid, {
            brandingCategory: 'platform-favicon',
          });
          URL.revokeObjectURL(localPreviewUrl);
          previewUrl = previewInfo?.preview_url;
        } catch {
          console.error('获取 Favicon 预览 URL 失败');
          previewUrl = localPreviewUrl;
        }
        setFaviconUrl(previewUrl);
        setFaviconFileList([{
          uid: response.uuid,
          name: response.original_name,
          status: 'done',
          url: previewUrl,
        }]);
        messageApi.success(t('pages.infra.platform.faviconUploadSuccess'));
      } else {
        URL.revokeObjectURL(localPreviewUrl);
        setFaviconUrl(undefined);
        messageApi.error(t('pages.infra.platform.faviconUploadFailed'));
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.faviconUploadFailed'));
      setFaviconUrl(undefined);
    }
  };

  /**
   * 处理 Favicon 剪裁取消
   */
  const handleFaviconCropCancel = () => {
    setFaviconCropModalVisible(false);
    setSelectedFaviconFile(null);
  };

  /**
   * 清除 Favicon（立即保存，恢复默认图标）
   */
  const handleClearFavicon = async () => {
    const previous = String(form.getFieldValue('favicon') ?? '').trim();
    try {
      await updateMutation.mutateAsync({ favicon: null });
      form.setFieldsValue({ favicon: null });
      setFaviconUrl(undefined);
      setFaviconFileList([]);
      if (previous && isUUID(previous)) {
        invalidateSiteLogoPreviewCache(previous);
      }
      await applyFavicon(undefined);
      messageApi.success(t('pages.infra.platform.faviconCleared'));
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.updateFailed'));
    }
  };

  const handleDecorationUpload: UploadProps['beforeUpload'] = async (file) => {
    try {
      if (!file.type.startsWith('image/')) {
        messageApi.error(t('pages.infra.platform.selectImage'));
        return Upload.LIST_IGNORE;
      }
      const response: FileUploadResponse = await uploadFile(file as File, {
        category: 'platform-logo',
        description: t('pages.infra.platform.loginDecorationImage'),
      });
      if (response.uuid) {
        form.setFieldsValue({ login_decoration_image: response.uuid });
        await loadDecorationPreview(response.uuid);
        messageApi.success(t('pages.infra.platform.loginDecorationUploadSuccess'));
      } else {
        messageApi.error(t('pages.infra.platform.loginDecorationUploadFailed'));
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.loginDecorationUploadFailed'));
    }
    return Upload.LIST_IGNORE;
  };

  const handleClearDecoration = () => {
    form.setFieldsValue({ login_decoration_image: undefined });
    setDecorationUrl(undefined);
    setDecorationFileList([]);
    messageApi.success(t('pages.infra.platform.loginDecorationCleared'));
  };

  const syncDecorationLottieFileList = (raw: string | null | undefined) => {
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

  const handleDecorationLottieUpload: UploadProps['beforeUpload'] = async (file) => {
    const isJson =
      file.type === 'application/json' || String(file.name || '').toLowerCase().endsWith('.json');
    if (!isJson) {
      messageApi.error(t('pages.infra.platform.loginDecorationLottieInvalidFile'));
      return Upload.LIST_IGNORE;
    }
    try {
      await parseLottieJsonFile(file as File);
    } catch {
      messageApi.error(t('pages.infra.platform.loginDecorationLottieInvalidFile'));
      return Upload.LIST_IGNORE;
    }
    try {
      const response: FileUploadResponse = await uploadFile(file as File, {
        category: 'platform-logo',
        description: t('pages.infra.platform.loginDecorationLottie'),
      });
      if (!response.uuid) {
        messageApi.error(t('pages.infra.platform.loginDecorationLottieUploadFailed'));
        return Upload.LIST_IGNORE;
      }
      form.setFieldsValue({ login_decoration_lottie_json: response.uuid });
      syncDecorationLottieFileList(response.uuid);
      messageApi.success(t('pages.infra.platform.loginDecorationLottieUploadSuccess'));
      return Upload.LIST_IGNORE;
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.loginDecorationLottieUploadFailed'));
      return Upload.LIST_IGNORE;
    }
  };

  const handleClearDecorationLottie = () => {
    form.setFieldsValue({ login_decoration_lottie_json: undefined });
    setDecorationLottieFileList([]);
    messageApi.success(t('pages.infra.platform.loginDecorationLottieCleared'));
  };

  const handleBackgroundUpload: UploadProps['beforeUpload'] = async (file) => {
    try {
      if (!file.type.startsWith('image/')) {
        messageApi.error(t('pages.infra.platform.selectImage'));
        return Upload.LIST_IGNORE;
      }
      const response: FileUploadResponse = await uploadFile(file as File, {
        category: 'platform-logo',
        description: t('pages.infra.platform.loginBackgroundImage'),
      });
      if (response.uuid) {
        form.setFieldsValue({ login_background_image: response.uuid });
        await loadBackgroundPreview(response.uuid);
        messageApi.success(t('pages.infra.platform.loginBackgroundUploadSuccess'));
      } else {
        messageApi.error(t('pages.infra.platform.loginBackgroundUploadFailed'));
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.infra.platform.loginBackgroundUploadFailed'));
    }
    return Upload.LIST_IGNORE;
  };

  const handleClearBackground = () => {
    form.setFieldsValue({ login_background_image: undefined });
    setBackgroundUrl(undefined);
    setBackgroundFileList([]);
    messageApi.success(t('pages.infra.platform.loginBackgroundCleared'));
  };

  const handleResetLoginPageSettings = async () => {
    try {
      await updateMutation.mutateAsync({
        login_title: '',
        login_title_en: '',
        login_content: '',
        login_content_width: 400,
        login_text_tone: 'light',
        login_content_en: '',
        login_decoration_image: '',
        login_decoration_lottie_json: '',
        login_background_image: '',
        login_decoration_enabled: true,
        login_decoration_lottie_enabled: true,
        login_background_lines_enabled: true,
        login_background_enabled: true,
        login_logo_show_background: true,
        login_logo_aspect: 'square',
        login_logo_height: 48,
        icp_license: '',
        icp_license_en: '',
        theme_color: '#1890ff',
        login_left_background_color: '',
        login_left_gradient_enabled: true,
        login_guest_enabled: true,
        login_client_win_enabled: true,
        login_client_android_enabled: true,
        login_quick_enabled: true,
        login_quick_providers: resolveLoginQuickProviders(undefined),
        enable_register: true,
      });
      setDecorationUrl(undefined);
      setDecorationFileList([]);
      setDecorationLottieFileList([]);
      setBackgroundUrl(undefined);
      setBackgroundFileList([]);
      messageApi.success(t('pages.infra.platform.loginPageResetSuccess'));
    } catch {
      messageApi.error(t('pages.infra.platform.loginPageResetFailed'));
    }
  };

  /**
   * 处理保存
   */
  const handleSave = async (values: PlatformSettingsUpdateRequest) => {
    const mergedValues = { ...form.getFieldsValue(true), ...values };
    // 默认登录组织由组织管理维护，保存本页时不得带上以免误改
    const { default_tenant_id: _omitDefaultTenantId, ...payload } = mergedValues;
    try {
      validateLoginVisualLayers(readLoginVisualLayerFlags((name) => payload[name]));
    } catch {
      messageApi.error(t('pages.system.siteSettings.loginVisualLayerAtLeastOne'));
      return;
    }
    await updateMutation.mutateAsync({
      ...payload,
      platform_name: payload.platform_name?.trim(),
    });
  };

  const settingsForm = (
        <ProForm<PlatformSettingsUpdateRequest>
          form={form}
          layout="vertical"
          onFinish={handleSave}
          submitter={
            mode === 'login'
              ? {
                  searchConfig: {
                    submitText: t('pages.infra.platform.saveButton'),
                  },
                  resetButtonProps: {
                    style: { display: 'none' },
                  },
                  render: (_props, dom) => (
                    <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-start' }}>
                      <Space>
                        <Button
                          icon={<ReloadOutlined />}
                          onClick={() => queryClient.invalidateQueries({ queryKey: ['platformSettings'] })}
                          loading={isLoading}
                        >
                          {t('common.refresh')}
                        </Button>
                        <Button onClick={handleResetLoginPageSettings} loading={updateMutation.isPending}>
                          {t('common.reset')}
                        </Button>
                        {dom}
                      </Space>
                    </div>
                  ),
                }
              : {
                  searchConfig: {
                    submitText: t('pages.infra.platform.saveButton'),
                  },
                  resetButtonProps: {
                    style: { display: 'none' },
                  },
                }
          }
        >
          {mode === 'basic' ? (
            <>
              <Row gutter={[16, 0]}>
                <Col xs={24} sm={12}>
                  <ProFormText
                    name="platform_name"
                    label={t('pages.infra.platform.platformName')}
                    placeholder={t('pages.infra.platform.platformNamePlaceholder')}
                    rules={[
                      { required: true, message: t('pages.infra.platform.platformNameRequired') },
                      { max: 200, message: t('pages.infra.platform.platformNameMax') },
                    ]}
                    fieldProps={{ maxLength: 200 }}
                  />
                </Col>
                <Col xs={24} sm={12}>
                  <ProFormText
                    name="platform_name_en"
                    label={t('pages.infra.platform.platformNameEn')}
                    placeholder={t('pages.infra.platform.platformNameEnPlaceholder')}
                    rules={[{ max: 200, message: t('pages.infra.platform.platformNameMax') }]}
                    fieldProps={{ maxLength: 200 }}
                  />
                </Col>
              </Row>
              <Form.Item
                label={t('pages.infra.platform.platformLogo')}
                tooltip={t('pages.infra.platform.platformLogoTooltip')}
              >
                <Space orientation="vertical" style={{ width: '100%' }}>
                  {logoUrl && (
                    <div style={{ marginBottom: 8 }}>
                      <img
                        src={logoUrl}
                        alt={t('pages.infra.platform.platformLogo')}
                        style={{
                          maxWidth: '200px',
                          maxHeight: '100px',
                          objectFit: 'contain',
                          border: '1px solid var(--river-border-color)',
                          borderRadius: '4px',
                          padding: '8px',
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
                      <Button icon={<UploadOutlined />}>{t('pages.infra.platform.uploadLogo')}</Button>
                    </Upload>
                    {hasPlatformLogoConfigured && (
                      <Button
                        icon={<DeleteOutlined />}
                        danger
                        onClick={handleClearLogo}
                        loading={updateMutation.isPending}
                      >
                        {t('pages.infra.platform.clearLogo')}
                      </Button>
                    )}
                  </Space>
                  {platformLogoPreviewMissing && (
                    <Typography.Text type="warning">
                      {t('pages.infra.platform.brandingPreviewMissing')}
                    </Typography.Text>
                  )}
                  <ProFormText
                    name="platform_logo"
                    placeholder={t('pages.infra.platform.logoUrlPlaceholder')}
                    fieldProps={{ maxLength: 500 }}
                    style={{ marginTop: 8 }}
                  />
                </Space>
              </Form.Item>
              <Form.Item
                label={t('pages.infra.platform.favicon')}
                tooltip={t('pages.infra.platform.faviconTooltip')}
              >
                <Space orientation="vertical" style={{ width: '100%' }}>
                  {faviconUrl && (
                    <div style={{ marginBottom: 8 }}>
                      <img
                        src={faviconUrl}
                        alt={t('pages.infra.platform.favicon')}
                        style={{
                          width: 32,
                          height: 32,
                          objectFit: 'contain',
                          border: '1px solid var(--river-border-color)',
                          borderRadius: '4px',
                          padding: '4px',
                        }}
                      />
                    </div>
                  )}
                  <Space wrap>
                    <Upload
                      beforeUpload={handleFaviconFileSelect}
                      fileList={faviconFileList}
                      maxCount={1}
                      accept="image/*"
                      showUploadList={false}
                    >
                      <Button icon={<UploadOutlined />}>{t('pages.infra.platform.uploadFavicon')}</Button>
                    </Upload>
                    {hasFaviconConfigured && (
                      <Button
                        icon={<DeleteOutlined />}
                        danger
                        onClick={handleClearFavicon}
                        loading={updateMutation.isPending}
                      >
                        {t('pages.infra.platform.clearFavicon')}
                      </Button>
                    )}
                  </Space>
                  {faviconPreviewMissing && (
                    <Typography.Text type="warning">
                      {t('pages.infra.platform.brandingPreviewMissing')}
                    </Typography.Text>
                  )}
                  <ProFormText
                    name="favicon"
                    placeholder={t('pages.infra.platform.faviconUrlPlaceholder')}
                    fieldProps={{ maxLength: 500 }}
                    style={{ marginTop: 8 }}
                  />
                </Space>
              </Form.Item>
              <Row gutter={[16, 0]} style={{ marginTop: 4 }}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="tenant_auto_approve"
                    label={t('pages.infra.platform.tenantAutoApprove')}
                    tooltip={t('pages.infra.platform.tenantAutoApproveTooltip')}
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="float_button_enabled"
                    label={t('pages.infra.platform.floatButtonEnabled')}
                    tooltip={t('pages.infra.platform.floatButtonEnabledTooltip')}
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="copyright_menu_enabled"
                    label={t('pages.infra.platform.copyrightMenuEnabled')}
                    tooltip={t('pages.infra.platform.copyrightMenuEnabledTooltip')}
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="custom_apps_contact_qr_enabled"
                    label={t('pages.infra.platform.customAppsContactQrEnabled')}
                    tooltip={t('pages.infra.platform.customAppsContactQrEnabledTooltip')}
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="search_engine_indexing_enabled"
                    label={t('pages.infra.platform.searchEngineIndexingEnabled')}
                    tooltip={t('pages.infra.platform.searchEngineIndexingEnabledTooltip')}
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Col>
              </Row>
            </>
          ) : (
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
                                themeColor={themeColorValue || '#1890ff'}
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
                                backgroundUrl={backgroundLayerEnabled ? backgroundUrl : undefined}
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
                            <LoginLogoSettingsBlock
                              mode="always"
                              logoFieldName="platform_logo"
                              loginLogoUrl={logoUrl}
                              loginLogoFileList={logoFileList}
                              onLoginLogoUpload={handleLogoFileSelect}
                              onClearLoginLogo={() => {
                                void handleClearLogo();
                              }}
                              hasLoginLogoValue={hasPlatformLogoConfigured}
                            />
                            <LoginLocaleSettingsFields
                              key={loginPreviewLocale}
                              locale={loginPreviewLocale}
                              variant="platform"
                            />
                            <LoginDecorationKindSettingsBlock
                              variant="platform"
                              onAtLeastOneRequired={warnLoginVisualLayerAtLeastOne}
                              decorationUrl={decorationUrl}
                              decorationFileList={decorationFileList}
                              onDecorationUpload={handleDecorationUpload}
                              onClearDecoration={handleClearDecoration}
                              hasDecorationValue={
                                Boolean(decorationUrl || String(loginDecorationValue || '').trim())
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
                              variant="platform"
                              onAtLeastOneRequired={warnLoginVisualLayerAtLeastOne}
                              backgroundUrl={backgroundUrl}
                              backgroundFileList={backgroundFileList}
                              onBackgroundUpload={handleBackgroundUpload}
                              onClearBackground={handleClearBackground}
                              hasBackgroundValue={
                                Boolean(backgroundUrl || String(loginBackgroundValue || '').trim())
                              }
                            />
                            <LoginBackgroundLinesSettingsBlock
                              variant="platform"
                              onAtLeastOneRequired={warnLoginVisualLayerAtLeastOne}
                            />
                            <Row gutter={16}>
                              <Col span={8}>
                                <Form.Item
                                  name="theme_color"
                                  label={t('pages.system.siteSettings.loginPageThemeColor')}
                                  tooltip={t('pages.infra.platform.themeColorTooltip')}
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
                      <LoginFeatureSwitchesBlock
                        showGiteeOauthCredentials
                        giteeSecretConfigured={Boolean(settings?.gitee_oauth_client_secret_configured)}
                      />
                    </Col>
                  </Row>
          )}
        </ProForm>
  );

  return (
    <ListPageTemplate>
      {mode === 'login' ? (
        <Spin spinning={isLoading}>{settingsForm}</Spin>
      ) : (
        <Card loading={isLoading}>{settingsForm}</Card>
      )}

      <ImageCropper
        open={cropModalVisible}
        title={t('pages.infra.platform.cropLogoTitle')}
        image={selectedImageFile}
        defaultShape="rect"
        onCancel={handleCropCancel}
        onConfirm={handleCropConfirm}
      />
      <ImageCropper
        open={faviconCropModalVisible}
        title={t('pages.infra.platform.cropFaviconTitle')}
        image={selectedFaviconFile}
        defaultShape="rect"
        onCancel={handleFaviconCropCancel}
        onConfirm={handleFaviconCropConfirm}
      />
    </ListPageTemplate>
  );
}
