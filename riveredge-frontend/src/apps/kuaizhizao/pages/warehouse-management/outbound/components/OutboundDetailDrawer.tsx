/**
 * 出库单原版详情抽屉（列表 / 关联嵌套共用）。
 * 单一 DetailDrawerTemplate：加载中遮罩，失败 Result+重试。
 */

import React, { useMemo } from 'react';
import { Button, Descriptions, Empty, Result, Table, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import type { ProDescriptionsItemProps } from '@ant-design/pro-components';
import {
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  WAREHOUSE_DETAIL_TABLE_STYLES,
  detailDrawerBasicColumn,
  useDetailDrawerDescriptionItems,
} from '../../../../../../components/layout-templates';
import { UniLifecycleStepper } from '../../../../../../components/uni-lifecycle';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../../../../../../components/document-tracking-panel';
import { alignDescriptionColumns } from '../../../sales-management/shared/documentFieldAlignment';
import { formatDateTimeBySiteSetting } from '../../../../../../utils/format';
import { useWarehouseTrackingFlags } from '../../shared/warehouseTrackingFlags';
import { buildOutboundHubDetailLineColumns } from '../../shared/warehouseLineDetailColumns';
import {
  KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
  renderWarehouseAmountDisplay,
  renderWarehousePartyNameDisplay,
  useWarehouseShowAmount,
} from '../../shared/warehouseAmountDisplay';
import { getOutboundLifecycle } from '../../../../utils/outboundLifecycle';
import { renderOutboundIssueTypeMarkerTag } from '../../shared/warehouseMarkerTags';
import {
  outboundDocumentTrackingType,
  resolveOutboundHubDateRaw,
  resolveOutboundHubOperator,
  type OutboundHubOrder,
} from '../outboundHubTypes';

export type OutboundDetailRecord = OutboundHubOrder & {
  items?: unknown[];
};

const PLACEHOLDER: OutboundDetailRecord = { id: 0 };

export type OutboundDetailDrawerProps = {
  open: boolean;
  onClose: () => void;
  order: OutboundDetailRecord | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  zIndex?: number;
  trackingRefreshKey?: number;
  extra?: React.ReactNode;
  supplementary?: React.ReactNode;
  lines?: React.ReactNode;
  linesTitle?: string;
  timeline?: React.ReactNode;
  notesEditor?: React.ReactNode;
  traceDocument?: React.ComponentProps<typeof DetailDrawerTemplate>['traceDocument'];
  showReadonlyActions?: boolean;
  editMode?: boolean;
};

export const OutboundDetailDrawer: React.FC<OutboundDetailDrawerProps> = ({
  open,
  onClose,
  order,
  loading = false,
  error = null,
  onRetry,
  zIndex,
  trackingRefreshKey = 0,
  extra,
  supplementary,
  lines,
  linesTitle,
  timeline,
  notesEditor,
  traceDocument,
  editMode = false,
}) => {
  const { t } = useTranslation();
  const trackingFlags = useWarehouseTrackingFlags();
  const [showAmount] = useWarehouseShowAmount();

  const contentReady = Boolean(order);
  const showError = Boolean(error) && !contentReady && !loading;
  const showLoading = loading || (!contentReady && !showError);
  const effective = order ?? PLACEHOLDER;
  const trackingType = outboundDocumentTrackingType(effective);
  const tracking = useDocumentTracking(
    open && contentReady ? trackingType : undefined,
    effective.id,
    trackingRefreshKey,
  );

  const lifecycle = useMemo(
    () => (contentReady ? getOutboundLifecycle(effective as Record<string, unknown>, t) : null),
    [contentReady, effective, t],
  );
  const nextSteps = lifecycle?.nextStepSuggestions;

  const code = String(effective.delivery_code || effective.picking_code || '').trim();
  const title = editMode
    ? `${t('common.edit')}${code ? ` - ${code}` : ''}`
    : `${t('app.kuaizhizao.warehouseOutbound.detail.title')}${code ? ` - ${code}` : ''}`;

  const showNotes = Boolean(notesEditor || effective.notes);

  const basicColumns = useMemo(
    () =>
      alignDescriptionColumns([
        {
          title: t('app.kuaizhizao.warehouseOutbound.field.outboundCode'),
          dataIndex: 'delivery_code',
          render: (_, record) => {
            const display = String(record.delivery_code || record.picking_code || '').trim();
            return (
              <Typography.Text copyable={display ? { text: display } : undefined}>
                {display || '-'}
              </Typography.Text>
            );
          },
        },
        {
          title: t('app.kuaizhizao.warehouse.field.kingdeeBillNo'),
          key: 'kingdee_bill_no',
          dataIndex: 'kingdee_bill_no',
          render: (_, record) => {
            const display = String(record.kingdee_bill_no || '').trim();
            return display ? (
              <Typography.Text copyable={{ text: display }}>{display}</Typography.Text>
            ) : (
              '—'
            );
          },
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.field.outboundType'),
          dataIndex: 'outbound_type',
          render: (_, record) => renderOutboundIssueTypeMarkerTag(t, record.outbound_type),
        },
        ...(effective.customer_name
          ? [
              {
                title: t('app.kuaizhizao.warehouseOutbound.col.customer'),
                dataIndex: 'customer_name' as const,
                render: (_: unknown, record: OutboundDetailRecord) =>
                  renderWarehousePartyNameDisplay(
                    record.customer_name,
                    KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
                    'customer_name',
                  ),
              },
            ]
          : []),
        ...(effective.outbound_type === 'sales_delivery' &&
        String((effective as { customer_order_no?: string }).customer_order_no ?? '').trim()
          ? [
              {
                title: t('app.kuaizhizao.salesOrder.customerOrderNo'),
                dataIndex: 'customer_order_no' as const,
              },
            ]
          : []),
        ...(effective.supplier_name
          ? [
              {
                title: t('app.kuaizhizao.warehouseInbound.field.supplier'),
                dataIndex: 'supplier_name' as const,
                render: (_: unknown, record: OutboundDetailRecord) =>
                  renderWarehousePartyNameDisplay(
                    record.supplier_name,
                    KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
                    'supplier_name',
                  ),
              },
            ]
          : []),
        ...(effective.work_order_code
          ? [
              {
                title: t('app.kuaizhizao.warehouseOutbound.col.workOrderCode'),
                dataIndex: 'work_order_code' as const,
                key: 'linked_work_order_code',
              },
            ]
          : []),
        {
          title: t('app.kuaizhizao.warehouseOutbound.field.warehouse'),
          dataIndex: 'warehouse_name',
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.col.outboundDate'),
          dataIndex: 'delivery_date',
          render: (_, record) => {
            const raw = resolveOutboundHubDateRaw(record);
            return raw ? formatDateTimeBySiteSetting(String(raw)) : '-';
          },
        },
        {
          title:
            effective.outbound_type === 'production_picking'
              ? t('app.kuaizhizao.warehouseOutbound.field.picker')
              : t('app.kuaizhizao.warehouseOutbound.col.operatorPerson'),
          dataIndex: 'operator_name',
          render: (_, record) => resolveOutboundHubOperator(record) || '-',
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.col.totalQty'),
          dataIndex: 'total_quantity',
          render: (_, record) => {
            const fromApi = record.total_quantity;
            if (fromApi != null && fromApi !== '') return fromApi;
            const lines = Array.isArray(record.items) ? record.items : [];
            if (!lines.length) return '-';
            const sum = lines.reduce((acc, row) => {
              const r = row as Record<string, unknown>;
              const n = Number(
                r.required_quantity ?? r.delivery_quantity ?? r.picked_quantity ?? r.quantity ?? 0,
              );
              return acc + (Number.isFinite(n) ? n : 0);
            }, 0);
            return sum;
          },
        },
        ...(showAmount && effective.outbound_type === 'sales_delivery'
          ? [
              {
                title: t('app.kuaizhizao.warehouseCommon.colAmount'),
                dataIndex: 'total_amount' as const,
                render: (_: unknown, record: OutboundDetailRecord) =>
                  renderWarehouseAmountDisplay(
                    record.total_amount,
                    'amount',
                    KUAIZHIZAO_OUTBOUND_FIELD_RESOURCE,
                    'total_amount',
                  ),
              },
            ]
          : []),
        {
          title: t('app.kuaizhizao.warehouseOutbound.col.totalSku'),
          dataIndex: 'total_items',
          render: (_, record) => {
            const fromApi = record.total_items;
            if (fromApi != null && fromApi !== '') return fromApi;
            const lines = Array.isArray(record.items) ? record.items : [];
            return lines.length || '-';
          },
        },
        ...(showNotes
          ? [
              {
                title: t('common.remark'),
                dataIndex: 'notes' as const,
                span: 3,
                render: (_: unknown, record: OutboundDetailRecord) =>
                  notesEditor ?? (
                    <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>
                      {record.notes}
                    </Typography.Paragraph>
                  ),
              },
            ]
          : []),
      ] as ProDescriptionsItemProps<OutboundDetailRecord>[]),
    [
      effective.customer_name,
      effective.supplier_name,
      effective.outbound_type,
      effective.work_order_code,
      notesEditor,
      showAmount,
      showNotes,
      t,
    ],
  );

  const items = (Array.isArray(effective.items) ? effective.items : []) as Array<Record<string, unknown>>;
  const showLineWorkOrder = items.some((row) => String(row.work_order_code || '').trim());

  const detailLineColumns = useMemo(() => {
    const base = buildOutboundHubDetailLineColumns({
      t,
      outboundType: effective.outbound_type,
      trackingFlags,
      showAmount,
    });
    if (!showLineWorkOrder) return base;
    return [
      {
        title: t('app.kuaizhizao.warehouseOutbound.col.workOrderCode'),
        dataIndex: 'work_order_code',
        width: 140,
        render: (v: unknown) => String(v || '').trim() || '—',
      },
      ...base,
    ];
  }, [effective.outbound_type, showAmount, showLineWorkOrder, t, trackingFlags]);

  const defaultLines = (
    <>
      <style>{WAREHOUSE_DETAIL_TABLE_STYLES}</style>
      {items.length > 0 ? (
        <Table
          className="warehouse-detail-table"
          size="small"
          rowKey={(r, idx) => String(r.id ?? r.material_id ?? idx)}
          pagination={false}
          scroll={{ x: showLineWorkOrder ? 1180 : 1040 }}
          dataSource={items}
          columns={detailLineColumns}
        />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t('app.kuaizhizao.warehouseOutbound.detail.noOperationLog')}
        />
      )}
    </>
  );

  const defaultTimeline =
    contentReady && effective.id != null ? (
      tracking.data && !tracking.loading ? (
        <DocumentTrackingTimelineBody data={tracking.data} />
      ) : tracking.error ? (
        <Typography.Text type="danger">{tracking.error}</Typography.Text>
      ) : null
    ) : null;

  const defaultTrace =
    contentReady && effective.id != null && trackingType
      ? {
          documentType: trackingType,
          documentId: Number(effective.id),
          selfDocumentId: Number(effective.id),
        }
      : undefined;

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    basicColumns, effective,
    'outbound',
  );

  if (!open) return null;

  return (
    <DetailDrawerTemplate
      title={title}
      open={open}
      onClose={onClose}
      size={DRAWER_CONFIG.HALF_WIDTH}
      collaborationPlacement="afterLines"
      zIndex={zIndex}
      loading={showLoading}
      plainBody={
        showError ? (
          <Result
            status="error"
            title={error}
            extra={
              onRetry ? (
                <Button type="primary" onClick={onRetry}>
                  {t('common.retry', { defaultValue: '重试' })}
                </Button>
              ) : null
            }
          />
        ) : undefined
      }
      extra={contentReady ? extra ?? null : null}
      collaborationTitleSuffix={
        contentReady && nextSteps?.length ? (
          <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
            {t('common.next')}：
            {nextSteps.join(t('components.uniLifecycle.nextStepSeparator'))}
          </Typography.Text>
        ) : undefined
      }
      collaborationAuditRecord={contentReady ? (effective as Record<string, unknown>) : null}
      basic={
        contentReady ? (
          <Descriptions
            column={detailDrawerBasicColumn(false)}
            size="small"
            items={timeconfigBasicItems}
          />
        ) : showError ? null : (
          <div style={{ minHeight: 80 }} />
        )
      }
      collaboration={
        contentReady && lifecycle && (lifecycle.mainStages ?? []).length > 0 ? (
          <UniLifecycleStepper
            steps={lifecycle.mainStages ?? []}
            status={lifecycle.status}
            showLabels
            nextStepSuggestions={lifecycle.nextStepSuggestions}
          />
        ) : null
      }
      supplementary={contentReady ? supplementary : undefined}
      linesTitle={linesTitle ?? t('app.kuaizhizao.warehouseOutbound.section.outboundDetails')}
      lines={contentReady ? (lines ?? defaultLines) : undefined}
      timeline={contentReady ? (timeline ?? defaultTimeline) : undefined}
      traceDocument={contentReady ? (traceDocument ?? defaultTrace) : undefined}
    />
  );
};
