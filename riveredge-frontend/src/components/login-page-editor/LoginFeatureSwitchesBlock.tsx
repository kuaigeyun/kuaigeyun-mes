import React from 'react';
import { Form, Switch } from 'antd';
import { useTranslation } from 'react-i18next';
import LoginQuickProvidersSwitchesRow from './LoginQuickProvidersSwitchesRow';
import './login-page-editor.less';

export type LoginFeatureSwitchesBlockProps = {
  /** 仅平台管理：GITEE 旁「配置」打开 OAuth 凭证弹窗 */
  showGiteeOauthCredentials?: boolean;
  giteeSecretConfigured?: boolean;
};

const SWITCH_ROW = 'login-feature-switch-row';

const LoginFeatureSwitchesBlock: React.FC<LoginFeatureSwitchesBlockProps> = ({
  showGiteeOauthCredentials = false,
  giteeSecretConfigured = false,
}) => {
  const { t } = useTranslation();

  return (
    <div className="login-page-feature-switches">
      <Form.Item
        className={SWITCH_ROW}
        colon={false}
        name="enable_register"
        label={t('pages.system.siteSettings.enableRegister')}
        valuePropName="checked"
      >
        <Switch />
      </Form.Item>
      <Form.Item
        className={SWITCH_ROW}
        colon={false}
        name="login_guest_enabled"
        label={t('pages.infra.platform.loginGuestEnabled')}
        valuePropName="checked"
      >
        <Switch />
      </Form.Item>
      <Form.Item
        className={SWITCH_ROW}
        colon={false}
        name="login_client_win_enabled"
        label={t('pages.infra.platform.loginClientWinEnabled')}
        valuePropName="checked"
      >
        <Switch />
      </Form.Item>
      <Form.Item
        className={SWITCH_ROW}
        colon={false}
        name="login_client_android_enabled"
        label={t('pages.infra.platform.loginClientAndroidEnabled')}
        valuePropName="checked"
      >
        <Switch />
      </Form.Item>
      <div className="login-feature-switch-group">
        <Form.Item
          className={SWITCH_ROW}
          colon={false}
          name="login_quick_enabled"
          label={t('pages.infra.platform.loginQuickEnabled')}
          valuePropName="checked"
        >
          <Switch />
        </Form.Item>
        <Form.Item noStyle shouldUpdate={(prev, cur) => prev.login_quick_enabled !== cur.login_quick_enabled}>
          {({ getFieldValue }) =>
            getFieldValue('login_quick_enabled') ? (
              <LoginQuickProvidersSwitchesRow
                showGiteeOauthCredentials={showGiteeOauthCredentials}
                giteeSecretConfigured={giteeSecretConfigured}
              />
            ) : null
          }
        </Form.Item>
      </div>
    </div>
  );
};

export default LoginFeatureSwitchesBlock;
