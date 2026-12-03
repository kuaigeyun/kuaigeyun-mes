import React from 'react';
import { Button, Form, Input, Space, Switch, Upload } from 'antd';
import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { UploadFile, UploadProps } from 'antd';
import {
  guardLoginVisualLayerDisable,
  isLoginVisualLayerEnabled,
} from '../../utils/loginVisualLayers';

export type LoginDecorationSettingsBlockProps = {
  variant?: 'site' | 'platform';
  embedded?: boolean;
  onAtLeastOneRequired?: () => void;
  decorationUrl?: string;
  decorationFileList: UploadFile[];
  onDecorationUpload: UploadProps['beforeUpload'];
  onClearDecoration: () => void;
  hasDecorationValue: boolean;
};

const LoginDecorationSettingsBlock: React.FC<LoginDecorationSettingsBlockProps> = ({
  variant = 'site',
  embedded = false,
  onAtLeastOneRequired,
  decorationUrl,
  decorationFileList,
  onDecorationUpload,
  onClearDecoration,
  hasDecorationValue,
}) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const enabled = isLoginVisualLayerEnabled(Form.useWatch('login_decoration_enabled', form));
  const isSite = variant === 'site';
  const label = isSite
    ? t('pages.system.siteSettings.loginDecorationImage')
    : t('pages.infra.platform.loginDecorationImage');
  const placeholder = isSite
    ? t('pages.system.siteSettings.loginDecorationImagePlaceholder')
    : t('pages.infra.platform.loginDecorationImagePlaceholder');
  const sizeHint = isSite
    ? t('pages.system.siteSettings.loginDecorationRecommendedSize')
    : t('pages.infra.platform.loginDecorationRecommendedSize');
  const uploadText = isSite
    ? t('pages.system.siteSettings.uploadDecorationImage')
    : t('pages.infra.platform.uploadDecorationImage');
  const clearText = isSite
    ? t('pages.system.siteSettings.clearDecorationImage')
    : t('pages.infra.platform.clearDecorationImage');

  const fields = (
    <>
      <Form.Item name="login_decoration_image" style={{ marginBottom: 0 }}>
        <Input placeholder={placeholder} maxLength={isSite ? undefined : 500} disabled={!enabled} />
      </Form.Item>
      <div className="login-page-editor-field-extra">{sizeHint}</div>
      <Space orientation="vertical" size={8} style={{ width: '100%' }}>
        {decorationUrl && (
          <img
            src={decorationUrl}
            alt={label}
            style={{
              width: '100%',
              maxWidth: 280,
              maxHeight: 180,
              objectFit: 'contain',
              border: '1px solid var(--river-border-color)',
              borderRadius: 8,
              background: '#fff',
              padding: 8,
              opacity: enabled ? 1 : 0.45,
            }}
          />
        )}
        <Space wrap>
          <Upload
            beforeUpload={onDecorationUpload}
            fileList={decorationFileList}
            maxCount={1}
            accept="image/*"
            showUploadList={false}
            disabled={!enabled}
          >
            <Button icon={<UploadOutlined />} disabled={!enabled}>
              {uploadText}
            </Button>
          </Upload>
          {hasDecorationValue && (
            <Button icon={<DeleteOutlined />} onClick={onClearDecoration} danger disabled={!enabled}>
              {clearText}
            </Button>
          )}
        </Space>
      </Space>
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
          name="login_decoration_enabled"
          valuePropName="checked"
          getValueFromEvent={(checked: boolean) => {
            if (
              !guardLoginVisualLayerDisable({
                getFieldValue: (name) => form.getFieldValue(name),
                field: 'login_decoration_enabled',
                nextEnabled: checked,
              })
            ) {
              onAtLeastOneRequired?.();
              return isLoginVisualLayerEnabled(form.getFieldValue('login_decoration_enabled'));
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
      {fields}
    </div>
  );
};

export default LoginDecorationSettingsBlock;
