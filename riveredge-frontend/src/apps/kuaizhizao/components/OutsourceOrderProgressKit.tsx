/**
 * 工序委外后续操作：下达 / 开始执行 / 委外入库 / 登记收货 / 完成 / 结算
 */

import React, { useCallback, useEffect, useState } from 'react';
import { App, Button, Form, InputNumber, Modal, Space } from 'antd';
import type { NavigateFunction } from 'react-router-dom';
import type { TFunction } from 'i18next';
import { SendOutlined, PlayCircleOutlined, InboxOutlined, CheckOutlined, RollbackOutlined } from '@ant-design/icons';
import { outsourceOrderApi } from '../services/production';
import { getApiErrorMessage } from '../../../utils/errorHandler';
import { getOutsourceOrderProgressFlags } from '../utils/outsourceOrderLifecycle';
import { ROUTES } from '../constants/routes';
import { canOpenLinkedDocumentDetail } from '../utils/linkedDocumentDetail';
import type { useOptionalLinkedDocumentDetail } from '../../../components/linked-document-detail';
import { ActionConfirmPopconfirm } from '../../../components/action-confirm';
import { rowActionKind } from '../../../components/uni-action';

type LinkedDocumentDetailCtx = ReturnType<typeof useOptionalLinkedDocumentDetail>;

export type OutsourceOrderProgressRecord = {
  id?: number;
  code?: string;
  status?: string;
  outsource_quantity?: number;
  received_quantity?: number;
  qualified_quantity?: number;
  unqualified_quantity?: number;
  purchase_receipt_id?: number;
};

type RefreshFn = (updated: OutsourceOrderProgressRecord) => void;

export type OutsourceOrderProgressHandlers = {
  release: (record: OutsourceOrderProgressRecord) => Promise<void>;
  revokeRelease: (record: OutsourceOrderProgressRecord) => Promise<void>;
  start: (record: OutsourceOrderProgressRecord) => Promise<void>;
  processIssue: (record: OutsourceOrderProgressRecord) => Promise<void>;
  complete: (record: OutsourceOrderProgressRecord) => Promise<void>;
};

export function useOutsourceOrderProgressHandlers(
  t: TFunction,
  onRefreshed: RefreshFn,
): OutsourceOrderProgressHandlers {
  const { message } = App.useApp();

  const afterSuccess = useCallback(
    (updated: OutsourceOrderProgressRecord, successKey: string) => {
      message.success(t(successKey));
      onRefreshed(updated);
    },
    [message, onRefreshed, t],
  );

  const release = useCallback(
    async (record: OutsourceOrderProgressRecord) => {
      if (record.id == null) return;
      try {
        const updated = await outsourceOrderApi.release(String(record.id));
        afterSuccess(updated as OutsourceOrderProgressRecord, 'app.kuaizhizao.outsourceOrder.releaseSuccess');
      } catch (error) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.releaseFailed')));
      }
    },
    [afterSuccess, message, t],
  );

  const revokeRelease = useCallback(
    async (record: OutsourceOrderProgressRecord) => {
      if (record.id == null) return;
      try {
        const updated = await outsourceOrderApi.revokeRelease(String(record.id));
        afterSuccess(updated as OutsourceOrderProgressRecord, 'app.kuaizhizao.outsourceOrder.revokeReleaseSuccess');
      } catch (error) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.revokeReleaseFailed')));
      }
    },
    [afterSuccess, message, t],
  );

  const start = useCallback(
    async (record: OutsourceOrderProgressRecord) => {
      if (record.id == null) return;
      try {
        const updated = await outsourceOrderApi.start(String(record.id));
        afterSuccess(updated as OutsourceOrderProgressRecord, 'app.kuaizhizao.outsourceOrder.startSuccess');
      } catch (error) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.startFailed')));
      }
    },
    [afterSuccess, message, t],
  );

  const processIssue = useCallback(
    async (record: OutsourceOrderProgressRecord) => {
      if (record.id == null) return;
      try {
        await outsourceOrderApi.processIssue(String(record.id));
        const refreshed = await outsourceOrderApi.get(String(record.id));
        afterSuccess(refreshed as OutsourceOrderProgressRecord, 'app.kuaizhizao.outsourceOrder.processIssueSuccess');
      } catch (error) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.processIssueFailed')));
      }
    },
    [afterSuccess, message, t],
  );

  const complete = useCallback(
    async (record: OutsourceOrderProgressRecord) => {
      if (record.id == null) return;
      try {
        const updated = await outsourceOrderApi.complete(String(record.id));
        afterSuccess(updated as OutsourceOrderProgressRecord, 'app.kuaizhizao.outsourceOrder.completeSuccess');
      } catch (error) {
        message.error(getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.completeFailed')));
      }
    },
    [afterSuccess, message, t],
  );

  return { release, revokeRelease, start, processIssue, complete };
}

type BuildProgressActionsArgs = {
  record: OutsourceOrderProgressRecord;
  t: TFunction;
  navigate: NavigateFunction;
  linkedDetail: LinkedDocumentDetailCtx;
  handlers: OutsourceOrderProgressHandlers;
  onOpenRegisterReceipt: (record: OutsourceOrderProgressRecord) => void;
  layout: 'drawer' | 'row';
  closeDrawer?: () => void;
};

/** 每个后续动作单独一个节点，供操作列直出（禁止包在单组件 Fragment 里）。 */
export function buildOutsourceOrderProgressActionNodes(args: BuildProgressActionsArgs): React.ReactNode[] {
  const { record, t, navigate, linkedDetail, handlers, onOpenRegisterReceipt, layout, closeDrawer } = args;
  const flags = getOutsourceOrderProgressFlags(record as Record<string, unknown>);
  const isRow = layout === 'row';
  const primaryBtn = isRow ? { type: 'link' as const, size: 'small' as const } : { type: 'primary' as const };
  const defaultBtn = isRow ? { type: 'link' as const, size: 'small' as const } : {};

  const goInbound = () => {
    closeDrawer?.();
    navigate(`${ROUTES.WM_INBOUND}?receipt_type=purchase`);
  };

  const openInboundDoc = () => {
    if (record.purchase_receipt_id == null || !linkedDetail || !canOpenLinkedDocumentDetail('purchase_receipt')) {
      return;
    }
    linkedDetail.openLinkedDocumentDetail('purchase_receipt', Number(record.purchase_receipt_id));
  };

  const nodes: React.ReactNode[] = [];

  if (flags.canRevokeRelease) {
    nodes.push(
      <ActionConfirmPopconfirm
        key="oo-progress-revoke-pop"
        title={t('app.kuaizhizao.outsourceOrder.revokeReleaseConfirmTitle')}
        description={t('app.kuaizhizao.outsourceOrder.revokeReleaseConfirmContent', { code: record.code ?? '' })}
        onConfirm={() => handlers.revokeRelease(record)}
      >
        <Button
          {...(isRow ? rowActionKind('revoke') : {})}
          {...(isRow ? primaryBtn : defaultBtn)}
          icon={isRow ? undefined : <RollbackOutlined />}
          onClick={(e) => e.stopPropagation()}
        >
          {t('app.kuaizhizao.outsourceOrder.actionRevokeRelease')}
        </Button>
      </ActionConfirmPopconfirm>,
    );
  }
  if (flags.canRelease) {
    nodes.push(
      <Button
        key="oo-progress-release"
        {...(isRow ? rowActionKind('submit') : {})}
        {...primaryBtn}
        icon={isRow ? undefined : <SendOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          void handlers.release(record);
        }}
      >
        {t('app.kuaizhizao.outsourceOrder.actionRelease')}
      </Button>,
    );
  }
  if (flags.canStart) {
    nodes.push(
      <Button
        key="oo-progress-start"
        {...(isRow ? rowActionKind('submit') : {})}
        {...primaryBtn}
        icon={isRow ? undefined : <PlayCircleOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          void handlers.processIssue(record);
        }}
      >
        {t('app.kuaizhizao.outsourceOrder.actionProcessIssue')}
      </Button>,
    );
  }
  if (flags.canGoInbound) {
    nodes.push(
      <Button
        key="oo-progress-inbound"
        {...(isRow ? rowActionKind('submit') : {})}
        {...primaryBtn}
        icon={isRow ? undefined : <InboxOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          goInbound();
        }}
      >
        {t('app.kuaizhizao.outsourceOrder.actionInbound')}
      </Button>,
    );
  }
  if (flags.canOpenInboundDoc) {
    nodes.push(
      <Button
        key="oo-progress-open-inbound"
        {...(isRow ? rowActionKind('read') : {})}
        {...defaultBtn}
        onClick={(e) => {
          e.stopPropagation();
          openInboundDoc();
        }}
      >
        {t('app.kuaizhizao.outsourceOrder.actionOpenInboundDoc')}
      </Button>,
    );
  }
  if (flags.canRegisterReceipt) {
    nodes.push(
      <Button
        key="oo-progress-register"
        {...(isRow ? rowActionKind('submit') : {})}
        {...primaryBtn}
        onClick={(e) => {
          e.stopPropagation();
          onOpenRegisterReceipt(record);
        }}
      >
        {t('app.kuaizhizao.outsourceOrder.actionRegisterReceipt')}
      </Button>,
    );
  }
  if (flags.canComplete) {
    nodes.push(
      <ActionConfirmPopconfirm
        key="oo-progress-complete-pop"
        title={t('app.kuaizhizao.outsourceOrder.completeConfirmTitle')}
        description={t('app.kuaizhizao.outsourceOrder.completeConfirmContent', { code: record.code ?? '' })}
        onConfirm={() => handlers.complete(record)}
      >
        <Button
          {...(isRow ? rowActionKind('complete') : {})}
          {...primaryBtn}
          icon={isRow ? undefined : <CheckOutlined />}
          onClick={(e) => e.stopPropagation()}
        >
          {t('app.kuaizhizao.outsourceOrder.actionComplete')}
        </Button>
      </ActionConfirmPopconfirm>,
    );
  }
  if (flags.canSettlement) {
    nodes.push(
      <Button
        key="oo-progress-settlement"
        {...(isRow ? rowActionKind('read') : {})}
        {...defaultBtn}
        onClick={(e) => {
          e.stopPropagation();
          closeDrawer?.();
          navigate(ROUTES.OUTSOURCE_SETTLEMENTS);
        }}
      >
        {t('app.kuaizhizao.outsourceOrder.actionSettlement')}
      </Button>,
    );
  }

  return nodes;
}

export function appendOutsourceOrderProgressRowActions(
  target: React.ReactNode[],
  args: Omit<BuildProgressActionsArgs, 'layout'>,
): void {
  target.push(...buildOutsourceOrderProgressActionNodes({ ...args, layout: 'row' }));
}

export function OutsourceOrderRegisterReceiptModal(props: {
  open: boolean;
  record: OutsourceOrderProgressRecord | null;
  onClose: () => void;
  onSaved: (updated: OutsourceOrderProgressRecord) => void;
  t: TFunction;
}) {
  const { open, record, onClose, onSaved, t } = props;
  const { message } = App.useApp();
  const [form] = Form.useForm<{ received_quantity: number; qualified_quantity: number; unqualified_quantity: number }>();
  const [submitting, setSubmitting] = useState(false);
  const outQty = Number(record?.outsource_quantity ?? 0);
  const accumulated = Number(record?.received_quantity ?? 0);
  const remainingQty = Math.max(0, outQty - accumulated);
  const batchReceived = Form.useWatch('received_quantity', form);
  const batchQualified = Form.useWatch('qualified_quantity', form);

  useEffect(() => {
    if (!open || !record) return;
    const defaultRecv = remainingQty > 0 ? remainingQty : undefined;
    form.setFieldsValue({
      received_quantity: defaultRecv,
      qualified_quantity: defaultRecv,
      unqualified_quantity: 0,
    });
  }, [open, record, form, remainingQty]);

  const handleOk = async () => {
    if (record?.id == null) return;
    try {
      const values = await form.validateFields();
      const recv = Number(values.received_quantity ?? 0);
      const qual = Number(values.qualified_quantity ?? 0);
      values.unqualified_quantity = Math.max(0, recv - qual);
      setSubmitting(true);
      const updated = await outsourceOrderApi.registerReceipt(String(record.id), values);
      message.success(t('app.kuaizhizao.outsourceOrder.registerReceiptSuccess'));
      onSaved(updated as OutsourceOrderProgressRecord);
      onClose();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) return;
      message.error(getApiErrorMessage(error, t('app.kuaizhizao.outsourceOrder.registerReceiptFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={t('app.kuaizhizao.outsourceOrder.registerReceiptTitle')}
      open={open}
      onCancel={onClose}
      onOk={() => void handleOk()}
      confirmLoading={submitting}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item
          name="received_quantity"
          label={t('app.kuaizhizao.outsourceOrder.fieldBatchCompletedQty')}
          rules={[{ required: true, message: t('app.kuaizhizao.outsourceOrder.placeholderReceivedQty') }]}
        >
          <InputNumber
            min={0}
            max={remainingQty > 0 ? remainingQty : undefined}
            precision={2}
            style={{ width: '100%' }}
            onChange={(val) => {
              const n = Number(val ?? 0);
              form.setFieldValue('qualified_quantity', n);
            }}
          />
        </Form.Item>
        <Form.Item
          name="qualified_quantity"
          label={t('app.kuaizhizao.outsourceOrder.fieldQualifiedQty')}
          rules={[{ required: true, message: t('app.kuaizhizao.outsourceOrder.placeholderQualifiedQty') }]}
        >
          <InputNumber
            min={0}
            max={batchReceived != null ? Number(batchReceived) : undefined}
            precision={2}
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          name="unqualified_quantity"
          label={t('app.kuaizhizao.outsourceOrder.fieldUnqualifiedQty')}
        >
          <InputNumber
            value={
              batchReceived != null && batchQualified != null
                ? Math.max(0, Number(batchReceived) - Number(batchQualified))
                : undefined
            }
            readOnly
            disabled
            precision={2}
            style={{ width: '100%' }}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function OutsourceOrderProgressButtons(props: {
  record: OutsourceOrderProgressRecord;
  t: TFunction;
  navigate: NavigateFunction;
  linkedDetail: LinkedDocumentDetailCtx;
  handlers: OutsourceOrderProgressHandlers;
  onOpenRegisterReceipt: (record: OutsourceOrderProgressRecord) => void;
  closeDrawer?: () => void;
}) {
  const nodes = buildOutsourceOrderProgressActionNodes({ ...props, layout: 'drawer' });
  if (nodes.length === 0) return null;
  return <Space wrap>{nodes}</Space>;
}
