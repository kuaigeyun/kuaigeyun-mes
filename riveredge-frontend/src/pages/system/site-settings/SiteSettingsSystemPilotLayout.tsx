import React, { useCallback, useMemo } from 'react';
import { Affix, Anchor, Col, Grid, Row, Typography } from 'antd';
import type { AnchorProps } from 'antd';
import { useTranslation } from 'react-i18next';
import './site-settings-system-pilot.less';

const TAB_BODY_SCROLL_SELECTOR = '.multi-tab-list-page-card-body.scrollbar-like-modal';

export type SiteSettingsSystemPilotAnchor = {
  id: string;
  titleKey: string;
};

type SiteSettingsSystemPilotLayoutProps = {
  children: React.ReactNode;
  footer: React.ReactNode;
  anchors: readonly SiteSettingsSystemPilotAnchor[];
};

export const SiteSettingsSystemPilotLayout: React.FC<SiteSettingsSystemPilotLayoutProps> = ({
  children,
  footer,
  anchors,
}) => {
  const { t } = useTranslation();
  const screens = Grid.useBreakpoint();
  const showNav = Boolean(screens.lg);

  const getScrollContainer = useCallback((): HTMLElement => {
    const el = document.querySelector(TAB_BODY_SCROLL_SELECTOR);
    if (el instanceof HTMLElement) return el;
    return document.documentElement;
  }, []);

  const anchorItems: AnchorProps['items'] = useMemo(
    () =>
      anchors.map((item) => ({
        key: item.id,
        href: `#${item.id}`,
        title: t(item.titleKey),
      })),
    [anchors, t],
  );

  return (
    <div className="site-settings-system-pilot">
      <Typography.Paragraph type="secondary" className="site-settings-system-pilot__intro">
        {t('pages.system.siteSettings.systemPilotIntro')}
      </Typography.Paragraph>
      <Row gutter={24} wrap={false} className="site-settings-system-pilot__body">
        <Col flex="auto" className="site-settings-system-pilot__main">
          {children}
        </Col>
        {showNav ? (
          <Col flex="0 0 168px" className="site-settings-system-pilot__nav">
            <Affix offsetTop={16} target={getScrollContainer}>
              <div className="site-settings-system-pilot__nav-card">
                <div className="site-settings-system-pilot__nav-title">
                  {t('pages.system.siteSettings.systemPilotNavTitle')}
                </div>
                <Anchor
                  affix={false}
                  bounds={8}
                  items={anchorItems}
                  getContainer={getScrollContainer}
                />
              </div>
            </Affix>
          </Col>
        ) : null}
      </Row>
      <div className="site-settings-system-pilot__footer">{footer}</div>
    </div>
  );
};