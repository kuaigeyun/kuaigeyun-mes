import React, { useMemo } from 'react';
import { Descriptions, Result, Spin, Table } from 'antd';
import { useTranslation } from 'react-i18next';
import {
  DetailDrawerSection,
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  useDetailDrawerDescriptionItems,
} from '../../../../../../components/layout-templates';
import { LinkedDocumentCode } from '../../../../../../components/linked-document-code';
import { UniLifecycleStepper } from '../../../../../../components/uni-lifecycle';
import { formatBusinessDateOnly, formatQuantity } from '../../../../../../utils/format';
import { getProductionInboundNoticeLifecycle } from '../../../../utils/productionInboundNoticeLifecycle';
import type { ProductionInboundNotice } from '../../../../services/production-inbound-notice';

export type ProductionInboundNoticeDetailRecord = ProductionInboundNotice & {
  items?: Array<{
    id?: number;
    material_code?: string;
    material_name?: string;
    material_unit?: string;
    notice_quantity?: number;
    receipt_kind?: string;
    warehouse_name?: string;
  }>;
};

export type ProductionInboundNoticeDetailDrawerProps = {
  open: boolean;
  onClose: () => void;
  notice: ProductionInboundNoticeDetailRecord | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  extra?: React.ReactNode;
};

export function ProductionInboundNoticeDetailDrawer({
  open,
  onClose,
  notice,
  loading = false,
  error = null,
  onRetry,
  extra,
}: ProductionInboundNoticeDetailDrawerProps) {
  const { t } = useTranslation();
  const contentReady = Boolean(notice?.id);
  const showError = Boolean(error) && !contentReady && !loading;
  const showLoading = loading || (!contentReady && !showError);

  const lifecycle = useMemo(
    () =>
      notice
        ? getProductionInboundNoticeLifecycle(notice as unknown as Record<string, unknown>, t)
        : null,
    [notice, t],
  );

  const basicItems = useDetailDrawerDescriptionItems(
  [
    { title: t('app.kuaizhizao.productionInboundNotice.columns.noticeCode'), dataIndex: 'notice_code' },
    {
      title: t('app.kuaizhizao.productionInboundNotice.columns.workOrder'),
      dataIndex: 'work_order_code',
      render: (_: unknown, record: ProductionInboundNoticeDetailRecord) => (
        <LinkedDocumentCode
          documentType="work_order"
          documentId={record.work_order_id}
          code={record.work_order_code}
        />
      ),
    },
    { title: t('app.kuaizhizao.productionInboundNotice.columns.product'), dataIndex: 'product_name' },
    { title: t('app.kuaizhizao.productionInboundNotice.columns.warehouse'), dataIndex: 'warehouse_name' },
    {
      title: t('app.kuaizhizao.productionInboundNotice.columns.plannedInboundDate'),
      dataIndex: 'planned_inbound_date',
      render: (_: unknown, record: ProductionInboundNoticeDetailRecord) =>
        record.planned_inbound_date ? formatBusinessDateOnly(record.planned_inbound_date) : '-',
    },
    {
      title: t('app.kuaizhizao.productionInboundNotice.columns.quantity'),
      dataIndex: 'total_quantity',
      render: (_: unknown, record: ProductionInboundNoticeDetailRecord) =>
        formatQuantity(record.total_quantity),
    },
    { title: t('common.remark'), dataIndex: 'notes' },
  ],
  notice as Record<string, unknown> | null,
  'production_inbound_notice',
);

  return (
    <DetailDrawerTemplate
      open={open}
      onClose={onClose}
      width={DRAWER_CONFIG.HALF_WIDTH}
      title={t('app.kuaizhizao.productionInboundNotice.detailTitle')}
      loading={showLoading}
      extra={extra}
      plainBody={
        showError ? (
          <Result
            status="error"
            title={t('common.loadFailed')}
            subTitle={error ?? undefined}
            extra={
              onRetry ? (
                <a onClick={() => onRetry()}>{t('common.retry')}</a>
              ) : undefined
            }
          />
        ) : undefined
      }
    >
      {contentReady && notice ? (
        <>
          <DetailDrawerSection title={t('app.uniDetail.sectionBasic')} titleAccent>
            <Descriptions column={2} items={basicItems} />
          </DetailDrawerSection>
          {lifecycle ? (
            <DetailDrawerSection title={t('app.kuaizhizao.salesOrder.lifecycle')} titleAccent>
              <UniLifecycleStepper lifecycle={lifecycle} />
            </DetailDrawerSection>
          ) : null}
          <DetailDrawerSection title={t('app.kuaizhizao.productionInboundNotice.form.linesSection')} titleAccent>
            <Table
              size="small"
              pagination={false}
              rowKey={(row, index) => String(row.id ?? index)}
              dataSource={notice.items ?? []}
              columns={[
                { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code' },
                { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name' },
                {
                  title: t('common.quantity'),
                  dataIndex: 'notice_quantity',
                  align: 'right',
                  render: (v: number) => formatQuantity(v),
                },
                {
                  title: t('app.kuaizhizao.productionInboundNotice.form.receiptKind'),
                  dataIndex: 'receipt_kind',
                  render: (v: string) =>
                    v === 'semi_finished_goods'
                      ? t('app.kuaizhizao.productionInboundNotice.form.receiptKindSemi')
                      : t('app.kuaizhizao.productionInboundNotice.form.receiptKindFinished'),
                },
                { title: t('app.kuaizhizao.productionInboundNotice.columns.warehouse'), dataIndex: 'warehouse_name' },
              ]}
            />
          </DetailDrawerSection>
        </>
      ) : (
        <Spin />
      )}
    </DetailDrawerTemplate>
  );
}