import React from 'react';
import { Form, Switch } from 'antd';
import { useTranslation } from 'react-i18next';
import {
  guardLoginVisualLayerDisable,
  isLoginVisualLayerEnabled,
} from '../../utils/loginVisualLayers';

export type LoginBackgroundLinesSettingsBlockProps = {
  variant?: 'site' | 'platform';
  onAtLeastOneRequired?: () => void;
};

const LoginBackgroundLinesSettingsBlock: React.FC<LoginBackgroundLinesSettingsBlockProps> = ({
  variant = 'site',
  onAtLeastOneRequired,
}) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const isSite = variant === 'site';
  const label = isSite
    ? t('pages.system.siteSettings.loginBackgroundLines')
    : t('pages.infra.platform.loginBackgroundLines');
  const hint = isSite
    ? t('pages.system.siteSettings.loginBackgroundLinesHint')
    : t('pages.infra.platform.loginBackgroundLinesHint');

  return (
    <div className="login-page-editor-settings-block">
      <div className="login-page-editor-block-header">
        <span className="login-page-editor-block-header-title">{label}</span>
        <Form.Item
          name="login_background_lines_enabled"
          valuePropName="checked"
          getValueFromEvent={(checked: boolean) => {
            if (
              !guardLoginVisualLayerDisable({
                getFieldValue: (name) => form.getFieldValue(name),
                field: 'login_background_lines_enabled',
                nextEnabled: checked,
              })
            ) {
              onAtLeastOneRequired?.();
              return isLoginVisualLayerEnabled(form.getFieldValue('login_background_lines_enabled'));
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
    </div>
  );
};

export default LoginBackgroundLinesSettingsBlock;