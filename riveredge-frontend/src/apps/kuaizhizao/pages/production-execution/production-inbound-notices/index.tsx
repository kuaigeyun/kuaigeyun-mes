/**
 * 生产入库通知单列表（精简版，对齐收货通知交互骨架）
 */

import React, { useRef, useState, useMemo, useCallback } from 'react';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { App, Button, Modal, Space } from 'antd';
import { SendOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { UniTable } from '../../../../../components/uni-table';
import { ListPageTemplate } from '../../../../../components/layout-templates';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import { rowActionKind } from '../../../../../components/uni-action';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { productionInboundNoticeApi, type ProductionInboundNotice } from '../../../services/production-inbound-notice';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { useNavigate } from 'react-router-dom';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';

const COLUMN_PERSISTENCE_ID = 'kuaizhizao-production-inbound-notice-v1';
const PRODUCTION_INBOUND_NOTICE_RESOURCE = 'kuaizhizao:production-inbound-notice';

export default function ProductionInboundNoticesPage() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const actionRef = useRef<ActionType>();
  const perms = useResourcePermissions('production-inbound-notice');
  const pushFromWorkOrder = resolveKuaizhizaoDocumentAction(
    t,
    'production_inbound_notice.pull_from_work_order',
  );
  const [notifyLoadingId, setNotifyLoadingId] = useState<number | null>(null);

  const reload = useCallback(() => {
    actionRef.current?.reload?.();
  }, []);

  const handleNotify = async (record: ProductionInboundNotice) => {
    if (!record.id) return;
    setNotifyLoadingId(record.id);
    try {
      const preview = await productionInboundNoticeApi.previewNotify(record.id);
      Modal.confirm({
        title: t('app.kuaizhizao.productionInboundNotice.notify.title'),
        content: String(preview?.summary ?? t('app.kuaizhizao.productionInboundNotice.notify.confirm')),
        okText: t('common.confirm'),
        cancelText: t('common.cancel'),
        onOk: async () => {
          await productionInboundNoticeApi.notify(record.id!);
          message.success(t('app.kuaizhizao.productionInboundNotice.notify.success'));
          reload();
        },
      });
    } catch (e: unknown) {
      message.error(String((e as Error)?.message ?? t('common.operationFailed')));
    } finally {
      setNotifyLoadingId(null);
    }
  };

  const columns: ProColumns<ProductionInboundNotice>[] = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.productionInboundNotice.columns.noticeCode'),
        dataIndex: 'notice_code',
        width: 160,
        uniTableKeepWidth: true,
      },
      {
        title: t('app.kuaizhizao.productionInboundNotice.columns.workOrder'),
        dataIndex: 'work_order_code',
        width: 140,
        uniTableKeepWidth: true,
      },
      {
        title: t('app.kuaizhizao.productionInboundNotice.columns.product'),
        dataIndex: 'product_name',
        width: 180,
        uniTableRemainderFlex: true,
      },
      {
        title: t('app.kuaizhizao.productionInboundNotice.columns.warehouse'),
        dataIndex: 'warehouse_name',
        width: 120,
        uniTableKeepWidth: true,
      },
      {
        title: t('app.kuaizhizao.productionInboundNotice.columns.quantity'),
        dataIndex: 'total_quantity',
        width: 96,
        uniTableKeepWidth: true,
      },
      {
        title: t('app.kuaizhizao.productionInboundNotice.columns.businessStatus'),
        dataIndex: 'status',
        width: 108,
        uniTableKeepWidth: true,
        fixed: 'right',
        render: (_, row) => renderDocumentStatusTag(row.status),
      },
      {
        title: t('common.reviewStatus'),
        dataIndex: 'review_status',
        width: 108,
        uniTableKeepWidth: true,
        fixed: 'right',
        key: 'lifecycle',
        render: (_, row) => renderDocumentStatusTag(row.review_status),
      },
      {
        title: t('common.actions'),
        valueType: 'option',
        width: 200,
        fixed: 'right',
        render: (_, record) => {
          const cap = record.capabilities;
          return (
            <Space size={4} wrap className="uni-table-operation-actions">
              <UniWorkflowActions
                {...rowActionKind('skip')}
                record={record}
                entityName={t('app.kuaizhizao.productionInboundNotice.entityName')}
                entityType="production_inbound_notice"
                auditNodeKey="production_inbound_notice"
                unifiedAudit
                resourcePrefix={PRODUCTION_INBOUND_NOTICE_RESOURCE}
                statusField="status"
                reviewStatusField="review_status"
                draftStatuses={['待入库']}
                pendingStatuses={['待审核']}
                approvedStatuses={['审核通过', '已通过', '已审核']}
                rejectedStatuses={['审核驳回', '已驳回']}
                onSuccess={reload}
              />
              {cap?.notify?.allowed ? (
                <Button
                  type="link"
                  size="small"
                  icon={<SendOutlined />}
                  loading={notifyLoadingId === record.id}
                  onClick={() => handleNotify(record)}
                >
                  {t('app.kuaizhizao.productionInboundNotice.actions.notify')}
                </Button>
              ) : null}
            </Space>
          );
        },
      },
    ],
    [t, perms, reload, notifyLoadingId],
  );

  return (
    <ListPageTemplate
      title={t('app.kuaizhizao.menu.production-execution.production-inbound-notices')}
    >
      <UniTable<ProductionInboundNotice>
        actionRef={actionRef}
        columnPersistenceId={COLUMN_PERSISTENCE_ID}
        resource="production-inbound-notice"
        createButtonText={pushFromWorkOrder.targetLabel}
        rowKey="id"
        columns={columns}
        request={async (params) => {
          const res = await productionInboundNoticeApi.list({
            skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
            limit: params.pageSize ?? 20,
            keyword: params.keyword,
            status: params.status,
          });
          return {
            data: res?.data ?? [],
            total: res?.total ?? 0,
            success: true,
          };
        }}
        beforeSearchButtons={
          perms.canCreate ? (
            <Button type="primary" onClick={() => navigate('/apps/kuaizhizao/production-execution/work-orders')}>
              {pushFromWorkOrder.label}
            </Button>
          ) : null
        }
      />
    </ListPageTemplate>
  );
}