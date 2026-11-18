import React from 'react';
import { Alert, Button, Descriptions, Modal, Space, Table, Tag, Typography } from 'antd';
import type { TFunction } from 'i18next';
import type { NavigateFunction } from 'react-router-dom';
import { MODAL_CONFIG } from '../../../../../components/layout-templates/constants';
import { ROUTES } from '../../../constants/routes';
import type {
  EnsureOqcForSalesDeliveryLineSummary,
  EnsureOqcForSalesDeliveryResult,
} from '../../../services/warehouse-execution';

type Props = {
  open: boolean;
  loading?: boolean;
  salesDeliveryId?: number | string;
  ensure: EnsureOqcForSalesDeliveryResult | null;
  t: TFunction;
  navigate: NavigateFunction;
  onCancel: () => void;
  onContinue: () => void;
};

function renderOutboundTag(t: TFunction, canOutbound: boolean, oqcRequired: boolean) {
  if (!oqcRequired) {
    return <Tag>{t('app.kuaizhizao.warehouseOutbound.oqcReview.notRequired')}</Tag>;
  }
  return canOutbound ? (
    <Tag color="success">{t('app.kuaizhizao.warehouseOutbound.oqcReview.canOutbound')}</Tag>
  ) : (
    <Tag color="warning">{t('app.kuaizhizao.warehouseOutbound.oqcReview.pendingOutbound')}</Tag>
  );
}

export const SalesDeliveryOqcReviewModal: React.FC<Props> = ({
  open,
  loading,
  salesDeliveryId,
  ensure,
  t,
  navigate,
  onCancel,
  onContinue,
}) => {
  const lines = ensure?.line_summaries ?? [];
  const canConfirm = ensure?.can_confirm_outbound === true;

  const columns = [
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.materialCode'),
      dataIndex: 'material_code',
      width: 130,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.materialName'),
      dataIndex: 'material_name',
      width: 180,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.col.deliveryQty'),
      dataIndex: 'delivery_quantity',
      width: 100,
      align: 'right' as const,
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.oqcReview.colRequired'),
      dataIndex: 'oqc_required',
      width: 100,
      render: (v: boolean) => (v ? t('common.yes') : t('common.no')),
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.oqcReview.colPlan'),
      dataIndex: 'plan_label',
      width: 200,
      ellipsis: true,
      render: (_: unknown, row: EnsureOqcForSalesDeliveryLineSummary) =>
        row.oqc_required ? row.plan_label || '—' : '—',
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.oqcReview.colInspection'),
      dataIndex: 'inspection_code',
      width: 180,
      ellipsis: true,
      render: (_: unknown, row: EnsureOqcForSalesDeliveryLineSummary) => row.inspection_code || '—',
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.oqcReview.colStatus'),
      key: 'status',
      width: 140,
      render: (_: unknown, row: EnsureOqcForSalesDeliveryLineSummary) => {
        if (!row.oqc_required) return '—';
        if (!row.inspection_status) {
          return t('app.kuaizhizao.warehouseOutbound.oqcReview.statusNotCreated');
        }
        return [row.inspection_status, row.quality_status].filter(Boolean).join(' / ');
      },
    },
    {
      title: t('app.kuaizhizao.warehouseOutbound.oqcReview.colCanOutbound'),
      key: 'can_outbound',
      width: 96,
      align: 'center' as const,
      render: (_: unknown, row: EnsureOqcForSalesDeliveryLineSummary) =>
        renderOutboundTag(t, row.can_outbound, row.oqc_required),
    },
  ];

  return (
    <Modal
      open={open}
      title={t('app.kuaizhizao.warehouseOutbound.oqcReview.title')}
      width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
      style={{ maxWidth: 'min(1400px, calc(100vw - 48px))' }}
      destroyOnHidden
      confirmLoading={loading}
      onCancel={onCancel}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          {salesDeliveryId != null && ensure?.requires_oqc && !canConfirm ? (
            <Button
              type="primary"
              onClick={() => {
                onCancel();
                const pending = (ensure?.line_summaries ?? []).find(
                  (row) => row.oqc_required && !row.passed && row.inspection_id != null,
                );
                const qs = new URLSearchParams({
                  sales_delivery_id: String(salesDeliveryId),
                });
                if (pending?.inspection_id != null) {
                  qs.set('oqc_inspection_id', String(pending.inspection_id));
                }
                navigate(`${ROUTES.OQC_INSPECTION}?${qs.toString()}`);
              }}
            >
              {t('app.kuaizhizao.warehouseOutbound.oqcReview.goInspect')}
            </Button>
          ) : null}
          <Button type="primary" disabled={!canConfirm} onClick={onContinue}>
            {t('app.kuaizhizao.warehouseOutbound.oqcReview.continueConfirm')}
          </Button>
        </Space>
      }
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        {ensure?.created_count ? (
          <Alert
            type="info"
            showIcon
            title={t('app.kuaizhizao.warehouseOutbound.oqcReview.autoCreated', {
              count: ensure.created_count,
            })}
          />
        ) : null}
        {!canConfirm ? (
          <Alert
            type="warning"
            showIcon
            title={
              ensure?.message || t('app.kuaizhizao.warehouseOutbound.oqcReview.blockedHint')
            }
          />
        ) : null}
        <Descriptions size="small" column={2} bordered>
          <Descriptions.Item label={t('app.kuaizhizao.warehouseOutbound.oqcReview.oqcStage')}>
            {ensure?.oqc_stage_enabled
              ? t('app.kuaizhizao.warehouseOutbound.oqcReview.enabled')
              : t('app.kuaizhizao.warehouseOutbound.oqcReview.disabled')}
          </Descriptions.Item>
          <Descriptions.Item label={t('app.kuaizhizao.warehouseOutbound.oqcReview.gate')}>
            {ensure?.gate_enabled
              ? t('app.kuaizhizao.warehouseOutbound.oqcReview.gateOn')
              : t('app.kuaizhizao.warehouseOutbound.oqcReview.gateOff')}
          </Descriptions.Item>
        </Descriptions>
        <Typography.Text type="secondary">
          {t('app.kuaizhizao.warehouseOutbound.oqcReview.hint')}
        </Typography.Text>
        <Table
          size="small"
          rowKey="delivery_item_id"
          pagination={false}
          scroll={{ x: 1200, y: 360 }}
          columns={columns}
          dataSource={lines}
        />
      </Space>
    </Modal>
  );
};
