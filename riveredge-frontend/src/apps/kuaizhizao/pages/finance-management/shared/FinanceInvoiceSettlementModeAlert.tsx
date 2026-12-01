/**
 * 组织「发票开立粒度」与当前列表页（汇总 / 明细）不一致时：整页工作区不透明遮罩 + 模式说明与引导。
 */
import React, { useMemo } from 'react';
import { Button, Spin, Tag, Typography, theme } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getBusinessConfig } from '../../../../../services/businessConfig';
import { orgFinanceInvoiceSettlementMode } from '../../../../../utils/documentLedgerRecognition';
import './financeInvoiceSettlementModeGuard.less';

export type FinanceInvoiceSettlementPageKind = 'sales' | 'purchase';

const LIST_PATHS: Record<
  FinanceInvoiceSettlementPageKind,
  { summary: string; detail: string; summaryMenuKey: string; detailMenuKey: string }
> = {
  sales: {
    summary: '/apps/kuaizhizao/finance-management/sales-invoices',
    detail: '/apps/kuaizhizao/finance-management/sales-detail-invoices',
    summaryMenuKey: 'app.kuaicaiwu.menu.finance-management.sales-invoices',
    detailMenuKey: 'app.kuaicaiwu.menu.finance-management.sales-detail-invoices',
  },
  purchase: {
    summary: '/apps/kuaizhizao/finance-management/purchase-invoices',
    detail: '/apps/kuaizhizao/finance-management/purchase-detail-invoices',
    summaryMenuKey: 'app.kuaicaiwu.menu.finance-management.purchase-invoices',
    detailMenuKey: 'app.kuaicaiwu.menu.finance-management.purchase-detail-invoices',
  },
};

export type FinanceInvoiceSettlementModeAlertProps = {
  /** 本页固定粒度 */
  pageMode: 'summary' | 'detail';
  kind: FinanceInvoiceSettlementPageKind;
  children: React.ReactNode;
};

function ModeScenarioList({ items }: { items: string[] }) {
  return (
    <ul className="finance-invoice-settlement-mode-guard__scenario-list">
      {items.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

export const FinanceInvoiceSettlementModeAlert: React.FC<FinanceInvoiceSettlementModeAlertProps> = ({
  pageMode,
  kind,
  children,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token } = theme.useToken();
  const { data: businessConfig, isPending } = useQuery({
    queryKey: ['businessConfig'],
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });

  const orgMode = orgFinanceInvoiceSettlementMode(businessConfig);
  const paths = LIST_PATHS[kind];

  const mismatch = businessConfig != null ? orgMode !== pageMode : null;

  if (isPending && businessConfig == null) {
    return (
      <div className="finance-invoice-settlement-mode-guard finance-invoice-settlement-mode-guard--boot">
        <div
          className="finance-invoice-settlement-mode-guard__overlay"
          style={{ background: token.colorBgContainer }}
          aria-busy
        >
          <Spin size="large" />
        </div>
      </div>
    );
  }

  if (!mismatch) {
    return <>{children}</>;
  }

  const useDetailMenu = orgMode === 'detail';
  const targetPath = useDetailMenu ? paths.detail : paths.summary;
  const targetMenuLabel = t(useDetailMenu ? paths.detailMenuKey : paths.summaryMenuKey);
  const currentPageMenuLabel = t(pageMode === 'detail' ? paths.detailMenuKey : paths.summaryMenuKey);

  const summaryMenuExamples = t(
    kind === 'purchase'
      ? 'app.kuaicaiwu.finance.invoiceSettlementGuard.summaryMenuPurchase'
      : 'app.kuaicaiwu.finance.invoiceSettlementGuard.summaryMenuSales',
  );
  const detailMenuExamples = t(
    kind === 'purchase'
      ? 'app.kuaicaiwu.finance.invoiceSettlementGuard.detailMenuPurchase'
      : 'app.kuaicaiwu.finance.invoiceSettlementGuard.detailMenuSales',
  );

  const summaryScenarios = [
    t('app.kuaicaiwu.finance.invoiceSettlementGuard.summaryScene1'),
    t('app.kuaicaiwu.finance.invoiceSettlementGuard.summaryScene2'),
    t('app.kuaicaiwu.finance.invoiceSettlementGuard.summaryScene3'),
  ];
  const detailScenarios = [
    t('app.kuaicaiwu.finance.invoiceSettlementGuard.detailScene1'),
    t('app.kuaicaiwu.finance.invoiceSettlementGuard.detailScene2'),
    t('app.kuaicaiwu.finance.invoiceSettlementGuard.detailScene3'),
  ];

  return (
    <div className="finance-invoice-settlement-mode-guard finance-invoice-settlement-mode-guard--mismatch">
      <div
        className="finance-invoice-settlement-mode-guard__overlay"
        style={{ background: token.colorBgContainer }}
        role="alertdialog"
        aria-modal
        aria-labelledby="finance-invoice-settlement-mode-guard-title"
      >
        <div
          className="finance-invoice-settlement-mode-guard__panel"
          style={{
            background: token.colorBgContainer,
            borderRadius: token.borderRadiusLG,
            boxShadow: token.boxShadowSecondary,
            border: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <Typography.Title level={4} id="finance-invoice-settlement-mode-guard-title" style={{ marginTop: 0 }}>
            {t('app.kuaicaiwu.finance.invoiceSettlementGuard.title')}
          </Typography.Title>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            {t('app.kuaicaiwu.finance.invoiceSettlementGuard.lead', {
              orgMode: t(
                orgMode === 'detail'
                  ? 'app.kuaicaiwu.purchaseInvoice.settlementMode.detail'
                  : 'app.kuaicaiwu.purchaseInvoice.settlementMode.summary',
              ),
              pageLabel: currentPageMenuLabel,
            })}
          </Typography.Paragraph>

          <div className="finance-invoice-settlement-mode-guard__modes">
            <section
              className={[
                'finance-invoice-settlement-mode-guard__mode-card',
                orgMode === 'summary' ? 'finance-invoice-settlement-mode-guard__mode-card--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <div className="finance-invoice-settlement-mode-guard__mode-title-row">
                <Typography.Text className="finance-invoice-settlement-mode-guard__mode-title">
                  {t('app.kuaicaiwu.purchaseInvoice.settlementMode.summary')}
                </Typography.Text>
                {orgMode === 'summary' ? (
                  <Tag color="processing" variant="filled">
                    {t('app.kuaicaiwu.finance.invoiceSettlementGuard.orgActive')}
                  </Tag>
                ) : null}
              </div>
              <Typography.Text className="finance-invoice-settlement-mode-guard__mode-label">
                {t('app.kuaicaiwu.finance.invoiceSettlementGuard.menuHint', { menu: summaryMenuExamples })}
              </Typography.Text>
              <Typography.Paragraph className="finance-invoice-settlement-mode-guard__mode-body">
                {t('app.kuaicaiwu.finance.invoiceSettlementGuard.summaryPosition')}
              </Typography.Paragraph>
              <Typography.Text className="finance-invoice-settlement-mode-guard__mode-label">
                {t('app.kuaicaiwu.finance.invoiceSettlementGuard.scenariosLabel')}
              </Typography.Text>
              <ModeScenarioList items={summaryScenarios} />
            </section>

            <section
              className={[
                'finance-invoice-settlement-mode-guard__mode-card',
                orgMode === 'detail' ? 'finance-invoice-settlement-mode-guard__mode-card--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <div className="finance-invoice-settlement-mode-guard__mode-title-row">
                <Typography.Text className="finance-invoice-settlement-mode-guard__mode-title">
                  {t('app.kuaicaiwu.purchaseInvoice.settlementMode.detail')}
                </Typography.Text>
                {orgMode === 'detail' ? (
                  <Tag color="processing" variant="filled">
                    {t('app.kuaicaiwu.finance.invoiceSettlementGuard.orgActive')}
                  </Tag>
                ) : null}
              </div>
              <Typography.Text className="finance-invoice-settlement-mode-guard__mode-label">
                {t('app.kuaicaiwu.finance.invoiceSettlementGuard.menuHint', { menu: detailMenuExamples })}
              </Typography.Text>
              <Typography.Paragraph className="finance-invoice-settlement-mode-guard__mode-body">
                {t('app.kuaicaiwu.finance.invoiceSettlementGuard.detailPosition')}
              </Typography.Paragraph>
              <Typography.Text className="finance-invoice-settlement-mode-guard__mode-label">
                {t('app.kuaicaiwu.finance.invoiceSettlementGuard.scenariosLabel')}
              </Typography.Text>
              <ModeScenarioList items={detailScenarios} />
            </section>
          </div>

          <div className="finance-invoice-settlement-mode-guard__actions">
            <Button type="primary" size="middle" onClick={() => navigate(targetPath)}>
              {t('app.kuaicaiwu.finance.invoiceSettlementGoMenu', { menu: targetMenuLabel })}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FinanceInvoiceSettlementModeAlert;