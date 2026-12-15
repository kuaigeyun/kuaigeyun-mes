import React from 'react';
import { Button, Col, Form, Input, InputNumber, Row, Space, Upload } from 'antd';
import {
  LOGIN_LOGO_HEIGHT_DEFAULT,
  LOGIN_LOGO_HEIGHT_MAX,
  LOGIN_LOGO_HEIGHT_MIN,
} from '../login-logo-mark';
import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { UploadFile, UploadProps } from 'antd';
import { ThemedSegmented } from '../themed-segmented';

export type LoginLogoSettingsBlockProps = {
  /** optional：可跟随站点 Logo；always：始终上传本级 Logo（平台登录页） */
  mode?: 'optional' | 'always';
  logoFieldName?: string;
  useCustomLoginLogo?: boolean;
  onEnableCustomLoginLogo?: () => void;
  onDisableCustomLoginLogo?: () => void;
  loginLogoUrl?: string;
  loginLogoFileList: UploadFile[];
  onLoginLogoUpload: UploadProps['beforeUpload'];
  onClearLoginLogo: () => void;
  hasLoginLogoValue: boolean;
};

const LoginLogoSettingsBlock: React.FC<LoginLogoSettingsBlockProps> = ({
  mode = 'optional',
  logoFieldName = 'login_logo',
  useCustomLoginLogo = false,
  onEnableCustomLoginLogo,
  onDisableCustomLoginLogo,
  loginLogoUrl,
  loginLogoFileList,
  onLoginLogoUpload,
  onClearLoginLogo,
  hasLoginLogoValue,
}) => {
  const { t } = useTranslation();
  const showUploader = mode === 'always' || useCustomLoginLogo;

  return (
    <div className="login-page-editor-settings-block">
      {!showUploader ? (
        <Form.Item
          label={t('pages.system.siteSettings.loginLogo')}
          extra={t('pages.system.siteSettings.loginLogoFollowingSiteLogo')}
          style={{ marginBottom: 12 }}
        >
          <Button onClick={onEnableCustomLoginLogo}>
            {t('pages.system.siteSettings.enableCustomLoginLogo')}
          </Button>
        </Form.Item>
      ) : (
        <>
          <Form.Item
            name={logoFieldName}
            label={t('pages.system.siteSettings.loginLogo')}
            extra={
              mode === 'optional' ? t('pages.system.siteSettings.loginLogoFollowSiteLogo') : undefined
            }
          >
            <Input placeholder={t('pages.system.siteSettings.loginLogoPlaceholder')} />
          </Form.Item>
          <Space orientation="vertical" size={8} style={{ width: '100%', marginBottom: 12 }}>
            {loginLogoUrl && (
              <img
                src={loginLogoUrl}
                alt={t('pages.system.siteSettings.loginLogo')}
                style={{
                  width: '100%',
                  maxWidth: 200,
                  maxHeight: 100,
                  objectFit: 'contain',
                  border: '1px solid var(--river-border-color)',
                  borderRadius: 8,
                  background: '#fff',
                  padding: 8,
                }}
              />
            )}
            <Space wrap>
              <Upload
                beforeUpload={onLoginLogoUpload}
                fileList={loginLogoFileList}
                maxCount={1}
                accept="image/*"
                showUploadList={false}
              >
                <Button icon={<UploadOutlined />}>{t('pages.system.siteSettings.uploadLoginLogo')}</Button>
              </Upload>
              {hasLoginLogoValue && (
                <Button icon={<DeleteOutlined />} onClick={onClearLoginLogo} danger>
                  {t('pages.system.siteSettings.clearLoginLogo')}
                </Button>
              )}
              {mode === 'optional' && (
                <Button onClick={onDisableCustomLoginLogo}>
                  {t('pages.system.siteSettings.disableCustomLoginLogo')}
                </Button>
              )}
            </Space>
          </Space>
        </>
      )}
      <Row gutter={12}>
        <Col span={8}>
          <Form.Item
            name="login_logo_show_background"
            label={t('pages.system.siteSettings.loginLogoPlate')}
            style={{ marginBottom: 0 }}
            getValueProps={(value: boolean | undefined) => ({
              value: value === false ? 'hide' : 'show',
            })}
            getValueFromEvent={(value: string | number) => value !== 'hide'}
          >
            <ThemedSegmented
              variant="standard-text"
              options={[
                { label: t('pages.system.siteSettings.loginLogoPlateShow'), value: 'show' },
                { label: t('pages.system.siteSettings.loginLogoPlateHide'), value: 'hide' },
              ]}
            />
          </Form.Item>
        </Col>
        <Col span={8}>
          <Form.Item
            name="login_logo_aspect"
            label={t('pages.system.siteSettings.loginLogoAspect')}
            style={{ marginBottom: 0 }}
            getValueProps={(value: string | undefined) => ({
              value: value === 'original' ? 'original' : 'square',
            })}
            getValueFromEvent={(value: string | number) => (value === 'original' ? 'original' : 'square')}
          >
            <ThemedSegmented
              variant="standard-text"
              options={[
                { label: t('pages.system.siteSettings.loginLogoAspectOriginal'), value: 'original' },
                { label: t('pages.system.siteSettings.loginLogoAspectSquare'), value: 'square' },
              ]}
            />
          </Form.Item>
        </Col>
        <Col span={8}>
          <Form.Item
            name="login_logo_height"
            label={t('pages.system.siteSettings.loginLogoHeight')}
            style={{ marginBottom: 0 }}
          >
            <InputNumber
              min={LOGIN_LOGO_HEIGHT_MIN}
              max={LOGIN_LOGO_HEIGHT_MAX}
              step={1}
              precision={0}
              addonAfter="px"
              placeholder={String(LOGIN_LOGO_HEIGHT_DEFAULT)}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Col>
      </Row>
    </div>
  );
};

export default LoginLogoSettingsBlock;
