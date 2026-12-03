import React from 'react';
import { Button, Form, Input, Switch, Upload } from 'antd';
import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { UploadFile, UploadProps } from 'antd';
import {
  guardLoginVisualLayerDisable,
  isLoginVisualLayerEnabled,
} from '../../utils/loginVisualLayers';

export type LoginDecorationLottieSettingsBlockProps = {
  variant?: 'site' | 'platform';
  embedded?: boolean;
  onAtLeastOneRequired?: () => void;
  onLottieUpload?: UploadProps['beforeUpload'];
  onClearLottie?: () => void;
  hasLottieValue?: boolean;
  lottieFileList?: UploadFile[];
};

const LoginDecorationLottieSettingsBlock: React.FC<LoginDecorationLottieSettingsBlockProps> = ({
  variant = 'site',
  embedded = false,
  onAtLeastOneRequired,
  onLottieUpload,
  onClearLottie,
  hasLottieValue,
  lottieFileList = [],
}) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const enabled = isLoginVisualLayerEnabled(Form.useWatch('login_decoration_lottie_enabled', form));
  const isSite = variant === 'site';
  const label = isSite
    ? t('pages.system.siteSettings.loginDecorationLottie')
    : t('pages.infra.platform.loginDecorationLottie');
  const hint = isSite
    ? t('pages.system.siteSettings.loginDecorationLottieHint')
    : t('pages.infra.platform.loginDecorationLottieHint');
  const placeholder = isSite
    ? t('pages.system.siteSettings.loginDecorationLottiePlaceholder')
    : t('pages.infra.platform.loginDecorationLottiePlaceholder');
  const uploadText = isSite
    ? t('pages.system.siteSettings.uploadDecorationLottie')
    : t('pages.infra.platform.uploadDecorationLottie');
  const clearText = isSite
    ? t('pages.system.siteSettings.clearDecorationLottie')
    : t('pages.infra.platform.clearDecorationLottie');
  const formatHint = isSite
    ? t('pages.system.siteSettings.loginDecorationLottieFormatHint')
    : t('pages.infra.platform.loginDecorationLottieFormatHint');

  const fields = (
    <>
      <Form.Item name="login_decoration_lottie_json" style={{ marginBottom: 0 }}>
        <Input placeholder={placeholder} maxLength={isSite ? undefined : 500} disabled={!enabled} />
      </Form.Item>
      <div className="login-page-editor-field-extra">{formatHint}</div>
      <div className="login-page-editor-upload-actions">
        {onLottieUpload ? (
          <Upload
            beforeUpload={onLottieUpload}
            fileList={lottieFileList}
            maxCount={1}
            accept=".json,application/json"
            showUploadList={false}
            disabled={!enabled}
          >
            <Button icon={<UploadOutlined />} disabled={!enabled}>
              {uploadText}
            </Button>
          </Upload>
        ) : null}
        {hasLottieValue && onClearLottie ? (
          <Button icon={<DeleteOutlined />} onClick={onClearLottie} danger disabled={!enabled}>
            {clearText}
          </Button>
        ) : null}
      </div>
    </>
  );

  if (embedded) {
    return fields;
  }

  return (
    <div className="login-page-editor-settings-block">
      <div className="login-page-editor-block-header">
        <span className="login-page-editor-block-header-title">{label}</span>
        <Form.Item
          name="login_decoration_lottie_enabled"
          valuePropName="checked"
          getValueFromEvent={(checked: boolean) => {
            if (
              !guardLoginVisualLayerDisable({
                getFieldValue: (name) => form.getFieldValue(name),
                field: 'login_decoration_lottie_enabled',
                nextEnabled: checked,
              })
            ) {
              onAtLeastOneRequired?.();
              return isLoginVisualLayerEnabled(form.getFieldValue('login_decoration_lottie_enabled'));
            }
            return checked;
          }}
          noStyle
        >
          <Switch
            checkedChildren={t('common.enabled')}
            unCheckedChildren={t('common.disabled')}
          />
        </Form.Item>
      </div>
      <div className="login-page-editor-block-hint">{hint}</div>
      {fields}
    </div>
  );
};

export default LoginDecorationLottieSettingsBlock;