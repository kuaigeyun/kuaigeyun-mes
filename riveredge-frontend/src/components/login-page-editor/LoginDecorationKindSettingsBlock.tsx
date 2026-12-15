import React, { useEffect, useRef, useState } from 'react';
import { Form, Switch } from 'antd';
import { useTranslation } from 'react-i18next';
import type { UploadFile, UploadProps } from 'antd';
import { ThemedSegmented } from '../themed-segmented';
import {
  FORM_FIELD_TITLE_SEGMENTED_CLASS,
  FormFieldTitleSegmentedRow,
} from '../form-field-title-segmented';
import LoginDecorationSettingsBlock from './LoginDecorationSettingsBlock';
import LoginDecorationLottieSettingsBlock from './LoginDecorationLottieSettingsBlock';
import {
  canDisableLoginPageDecoration,
  isLoginVisualLayerEnabled,
  resolveLoginDecorationMode,
  type LoginDecorationMode,
} from '../../utils/loginVisualLayers';

export type LoginDecorationKindSettingsBlockProps = {
  variant?: 'site' | 'platform';
  onAtLeastOneRequired?: () => void;
  decorationUrl?: string;
  decorationFileList: UploadFile[];
  onDecorationUpload: UploadProps['beforeUpload'];
  onClearDecoration: () => void;
  hasDecorationValue: boolean;
  onLottieUpload?: UploadProps['beforeUpload'];
  onClearLottie?: () => void;
  hasLottieValue?: boolean;
  lottieFileList?: UploadFile[];
};

const LoginDecorationKindSettingsBlock: React.FC<LoginDecorationKindSettingsBlockProps> = ({
  variant = 'site',
  onAtLeastOneRequired,
  decorationUrl,
  decorationFileList,
  onDecorationUpload,
  onClearDecoration,
  hasDecorationValue,
  onLottieUpload,
  onClearLottie,
  hasLottieValue = false,
  lottieFileList = [],
}) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const isSite = variant === 'site';

  const decorationEnabled = isLoginVisualLayerEnabled(
    Form.useWatch('login_decoration_enabled', form),
  );
  const lottieEnabled = isLoginVisualLayerEnabled(
    Form.useWatch('login_decoration_lottie_enabled', form),
  );

  const modeTouchedRef = useRef(false);
  const [mode, setMode] = useState<LoginDecorationMode>(() =>
    resolveLoginDecorationMode({ decorationEnabled, lottieEnabled }),
  );

  useEffect(() => {
    if (modeTouchedRef.current) return;
    if (decorationEnabled && lottieEnabled) {
      form.setFieldsValue({ login_decoration_lottie_enabled: false });
    }
    setMode(
      resolveLoginDecorationMode({
        decorationEnabled,
        lottieEnabled: decorationEnabled && lottieEnabled ? false : lottieEnabled,
      }),
    );
  }, [decorationEnabled, lottieEnabled, form]);

  const modeHint =
    mode === 'off'
      ? isSite
        ? t('pages.system.siteSettings.loginDecorationKindOffHint')
        : t('pages.infra.platform.loginDecorationKindOffHint')
      : mode === 'image'
        ? isSite
          ? t('pages.system.siteSettings.loginDecorationImageKindHint')
          : t('pages.infra.platform.loginDecorationImageKindHint')
        : isSite
          ? t('pages.system.siteSettings.loginDecorationLottieHint')
          : t('pages.infra.platform.loginDecorationLottieHint');

  const applyDecorationMode = (next: LoginDecorationMode): boolean => {
    if (next === 'off') {
      if (
        !canDisableLoginPageDecoration((name) => form.getFieldValue(name))
      ) {
        onAtLeastOneRequired?.();
        return false;
      }
      form.setFieldsValue({
        login_decoration_enabled: false,
        login_decoration_lottie_enabled: false,
      });
      return true;
    }
    if (next === 'image') {
      form.setFieldsValue({
        login_decoration_enabled: true,
        login_decoration_lottie_enabled: false,
      });
      return true;
    }
    form.setFieldsValue({
      login_decoration_enabled: false,
      login_decoration_lottie_enabled: true,
    });
    return true;
  };

  const handleModeChange = (value: LoginDecorationMode) => {
    modeTouchedRef.current = true;
    if (!applyDecorationMode(value)) return;
    setMode(value);
  };

  const segmentedOptions = [
    {
      label: isSite
        ? t('pages.system.siteSettings.loginDecorationKindOff')
        : t('pages.infra.platform.loginDecorationKindOff'),
      value: 'off' as const,
    },
    {
      label: isSite
        ? t('pages.system.siteSettings.loginDecorationKindImage')
        : t('pages.infra.platform.loginDecorationKindImage'),
      value: 'image' as const,
    },
    {
      label: isSite
        ? t('pages.system.siteSettings.loginDecorationKindLottie')
        : t('pages.infra.platform.loginDecorationKindLottie'),
      value: 'lottie' as const,
    },
  ];

  return (
    <div className="login-page-editor-settings-block">
      <Form.Item name="login_decoration_enabled" valuePropName="checked" hidden noStyle>
        <Switch style={{ display: 'none' }} tabIndex={-1} aria-hidden />
      </Form.Item>
      <Form.Item name="login_decoration_lottie_enabled" valuePropName="checked" hidden noStyle>
        <Switch style={{ display: 'none' }} tabIndex={-1} aria-hidden />
      </Form.Item>
      <div className="login-page-editor-block-header login-page-editor-decoration-mode-header">
        <FormFieldTitleSegmentedRow
          title={
            <span className="login-page-editor-block-header-title">
              {isSite
                ? t('pages.system.siteSettings.loginPageDecoration')
                : t('pages.infra.platform.loginPageDecoration')}
            </span>
          }
        >
          <ThemedSegmented
            className={FORM_FIELD_TITLE_SEGMENTED_CLASS}
            size="small"
            value={mode}
            onChange={(value) => handleModeChange(value as LoginDecorationMode)}
            options={segmentedOptions}
          />
        </FormFieldTitleSegmentedRow>
      </div>
      <div className="login-page-editor-block-hint">{modeHint}</div>
      <div
        className="login-page-editor-decoration-kind-panel"
        hidden={mode !== 'image'}
        aria-hidden={mode !== 'image'}
      >
        <LoginDecorationSettingsBlock
          embedded
          variant={variant}
          decorationUrl={decorationUrl}
          decorationFileList={decorationFileList}
          onDecorationUpload={onDecorationUpload}
          onClearDecoration={onClearDecoration}
          hasDecorationValue={hasDecorationValue}
        />
      </div>
      <div
        className="login-page-editor-decoration-kind-panel"
        hidden={mode !== 'lottie'}
        aria-hidden={mode !== 'lottie'}
      >
        <LoginDecorationLottieSettingsBlock
          embedded
          variant={variant}
          onLottieUpload={onLottieUpload}
          onClearLottie={onClearLottie}
          hasLottieValue={hasLottieValue}
          lottieFileList={lottieFileList}
        />
      </div>
    </div>
  );
};

export default LoginDecorationKindSettingsBlock;