/**
 * 工作台右栏：系统使用小提示 + 版本信息（单卡，上提示区下版本区，高度随文案换行）
 */

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Button, Card } from 'antd';
import { BulbOutlined, CopyOutlined, UnorderedListOutlined } from '@ant-design/icons';
import type { TFunction } from 'i18next';
import { DASHBOARD_SECTION_CARD_CLASS } from './dashboardCardSurface';
import DeferredTranslations from '../../../components/deferred-translations';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';

const DashboardUpdateLogModal = lazyWithRetry(() => import('./DashboardUpdateLogModal'));

const TIP_COUNT = 12;
const ROTATE_MS = 10000;
const FADE_MS = 320;

export interface DashboardUsageTipsCarouselProps {
  t: TFunction;
  cardRadius?: number | string;
  gitCommit?: string;
  /** 当前运行代码所在分支：develop 显示「开发」、prod 显示「生产」，其它分支原样显示 */
  gitBranch?: string;
  buildTimeDisplay?: string;
  onCopyCommit?: () => void;
}

export function DashboardUsageTipsCarousel({
  t,
  cardRadius,
  gitCommit = '',
  gitBranch = '',
  buildTimeDisplay = '-',
  onCopyCommit,
}: DashboardUsageTipsCarouselProps) {
  const tips = useMemo(() => {
    const list: string[] = [];
    for (let i = 1; i <= TIP_COUNT; i += 1) {
      const key = `pages.dashboard.tip${i}`;
      const text = t(key);
      if (text && text !== key) list.push(text);
    }
    return list;
  }, [t]);

  const [index, setIndex] = useState(0);
  const [fading, setFading] = useState(false);
  const [updateLogOpen, setUpdateLogOpen] = useState(false);

  const commitText = gitCommit.trim() || '-';
  const branchName = gitBranch.trim();
  const branchChannel = branchName === 'prod' ? 'prod' : branchName === 'develop' ? 'dev' : '';
  const branchLabel =
    branchChannel === 'prod'
      ? t('pages.dashboard.channelProd')
      : branchChannel === 'dev'
        ? t('pages.dashboard.channelDev')
        : branchName;

  useEffect(() => {
    if (tips.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      setFading(true);
      window.setTimeout(() => {
        setIndex((prev) => (prev + 1) % tips.length);
        setFading(false);
      }, FADE_MS);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [tips.length]);

  return (
    <Card
      variant="borderless"
      className={`dashboard-usage-tips-card ${DASHBOARD_SECTION_CARD_CLASS}`}
      style={{
        borderRadius: cardRadius,
        flexShrink: 0,
      }}
      styles={{ body: { padding: 0 } }}
    >
      <div className="dashboard-usage-tips__top">
        <div className="dashboard-usage-tips__decor" aria-hidden="true">
          <span className="dashboard-usage-tips__decor-circle dashboard-usage-tips__decor-circle--lg" />
          <span className="dashboard-usage-tips__decor-circle dashboard-usage-tips__decor-circle--sm" />
        </div>
        {tips.length > 0 ? (
          <div className="dashboard-usage-tips__inner">
            <BulbOutlined className="dashboard-usage-tips__icon" aria-hidden />
            <div className="dashboard-usage-tips__viewport" aria-live="polite">
              <span
                className={`dashboard-usage-tips__text${fading ? ' dashboard-usage-tips__text--fading' : ''}`}
              >
                {tips[index]}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      <div className="dashboard-usage-tips-footer">
        <div className="dashboard-usage-tips-footer__row">
          <span className="dashboard-usage-tips-footer__label">{t('pages.dashboard.versionLabel')}</span>
          {/* 版本号、渠道徽章、复制按钮作为一组不拆开换行：窄卡片时整组落到「版本」下一行 */}
          <span className="dashboard-usage-tips-footer__version">
            <span className="dashboard-version-badge">{commitText}</span>
            {branchName && (
              <span
                className={`dashboard-channel-badge${
                  branchChannel ? ` dashboard-channel-badge--${branchChannel}` : ''
                }`}
                title={branchLabel === branchName ? undefined : branchName}
              >
                {branchLabel}
              </span>
            )}
            <Button
              type="text"
              size="small"
              className="dashboard-usage-tips-footer__copy-btn"
              icon={<CopyOutlined />}
              disabled={!gitCommit.trim()}
              onClick={onCopyCommit}
              aria-label={t('pages.dashboard.copyCommitAria')}
            />
          </span>
        </div>
        <div className="dashboard-usage-tips-footer__build">
          <span className="dashboard-usage-tips-footer__build-text">
            {t('pages.dashboard.buildTimeLabel')}: {buildTimeDisplay}
          </span>
          <Button
            type="link"
            size="small"
            className="dashboard-usage-tips-footer__changelog-btn"
            icon={<UnorderedListOutlined />}
            onClick={() => setUpdateLogOpen(true)}
          >
            {t('pages.dashboard.updateLogButton')}
          </Button>
        </div>
      </div>

      {updateLogOpen && (
        <Suspense fallback={null}>
          <DeferredTranslations scope="update-log">
            <DashboardUpdateLogModal
              open
              onClose={() => setUpdateLogOpen(false)}
              t={t}
            />
          </DeferredTranslations>
        </Suspense>
      )}
    </Card>
  );
}

export default DashboardUsageTipsCarousel;
