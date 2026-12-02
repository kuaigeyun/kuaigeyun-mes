import React from 'react';
import { Card, Typography } from 'antd';
import { SITE_SETTINGS_SYSTEM_LAYOUT_PILOT } from './siteSettingsSystemLayoutPilot';

type SiteSettingsSystemSectionProps = {
  title: React.ReactNode;
  children: React.ReactNode;
  /** 关闭试点时是否仍保留旧版并列双卡（外观与网络），不套外层 Card */
  legacyPlainChildren?: boolean;
};

/** 试点：留白小标题分区；关闭试点时仍用带色条标题的 Card。 */
export const SiteSettingsSystemSection: React.FC<SiteSettingsSystemSectionProps> = ({
  title,
  children,
  legacyPlainChildren = false,
}) => {
  if (!SITE_SETTINGS_SYSTEM_LAYOUT_PILOT) {
    if (legacyPlainChildren) {
      return <>{children}</>;
    }
    return (
      <Card title={title} size="small" className="detail-drawer-section-title-accent">
        {children}
      </Card>
    );
  }

  return (
    <>
      <Typography.Text strong className="site-settings-system-pilot__section-title">
        {title}
      </Typography.Text>
      <div className="site-settings-system-pilot__section-body">{children}</div>
    </>
  );
};

type SiteSettingsSystemPanelProps = {
  legacyTitle: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
  bodyStyle?: React.CSSProperties;
};

/** 外观与网络等并列子区：试点下无内层 Card 标题，避免重复线条。 */
export const SiteSettingsSystemPanel: React.FC<SiteSettingsSystemPanelProps> = ({
  legacyTitle,
  children,
  style,
  bodyStyle,
}) => {
  if (SITE_SETTINGS_SYSTEM_LAYOUT_PILOT) {
    return <div className="site-settings-system-pilot__subpanel">{children}</div>;
  }

  return (
    <Card
      title={legacyTitle}
      size="small"
      className="detail-drawer-section-title-accent"
      style={style}
      styles={{ body: bodyStyle }}
    >
      {children}
    </Card>
  );
};