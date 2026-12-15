/**
 * 单据「提交」「审核」下拉菜单（与销售订单详情顶栏同一组）：
 * 提交 = 提交 / 撤销提交 / 提交审核（+「保存并审核」合一步）；审核 = 审核 / 撤回审核 / 反审核。
 * 列表工具栏传勾选的行，详情页签传单张单据；执行走各自的 useAuditBatchRunner。
 * 各单据只需给出「已提交」「待审核」的状态判定、文案与提交 / 送审接口（见各页的 xxxAuditMenus）。
 */

import type { MessageInstance } from 'antd/es/message/interface';
import type { TFunction } from 'i18next';
import type React from 'react';
import type { ResourcePermissionGates } from '../../hooks/useResourcePermissions';
import { defaultAuditBatchAllowed, pickCapability, type AuditBatchAction } from './auditBatchMenu';
import { runCapabilityBatchLoop } from './capabilityBatchButton';
import { withDocumentSubmitCombinedItem } from './commitAndSubmitReview';
import type { UniBatchMenuItem } from './index';

type CapabilitySource = Parameters<typeof pickCapability>[0];

export interface DocumentAuditMenuProfile<Row> {
  /** 该单据「已提交」的判定（「撤销提交」可用） */
  isSubmitted: (row: Row) => boolean;
  /** 该单据「待审核」的判定（「撤回审核」可用） */
  isPendingReview: (row: Row) => boolean;
  /** 「提交」；「保存并审核」合一步先走它 */
  submit: (id: number) => Promise<unknown>;
  /** 「提交审核」 */
  submitForReview: (id: number) => Promise<unknown>;
  labels: {
    withdrawSubmit: string;
    submitReview: string;
    submitReviewNotAllowed: string;
    withdrawReview: string;
    revoke: string;
  };
}

export interface DocumentAuditMenuArgs<Row> {
  /** 当前列表勾选的行；详情页签传单张单据 */
  selected: Row[];
  permGates: ResourcePermissionGates;
  auditEnabled: boolean;
  runAction: (
    action: AuditBatchAction,
    keys: React.Key[],
    records: Row[],
    auditEnabled: boolean,
  ) => Promise<void>;
  onSuccess: () => void;
  t: TFunction;
  message: MessageInstance;
  profile: DocumentAuditMenuProfile<Row>;
}

export function buildDocumentAuditMenus<Row extends { id?: number }>({
  selected,
  permGates,
  auditEnabled,
  runAction,
  onSuccess,
  t,
  message,
  profile,
}: DocumentAuditMenuArgs<Row>): {
  submit: UniBatchMenuItem[];
  audit: UniBatchMenuItem[];
} {
  const asCapabilitySource = (row: Row) => row as unknown as CapabilitySource;
  const canPerm = (action: AuditBatchAction) => {
    const perm = action === 'approve' ? 'audit' : action === 'submit' ? 'submit' : 'revoke';
    return permGates.canAction?.(perm) ?? false;
  };
  const item = (
    key: string,
    action: AuditBatchAction,
    label: string,
    capKey: string,
    rows: Row[],
  ): UniBatchMenuItem => ({
    key,
    label,
    disabled:
      selected.length > 0 &&
      !defaultAuditBatchAllowed(
        rows.map(asCapabilitySource),
        canPerm(action),
        capKey,
        (row) => row,
      ),
    onClick: (keys) => {
      const idSet = new Set(rows.map((row) => String(row.id)));
      return runAction(
        action,
        keys.filter((rowKey) => idSet.has(String(rowKey))),
        rows,
        auditEnabled,
      );
    },
  });
  const capOn = (row: Row, capKey: string) =>
    pickCapability(asCapabilitySource(row), capKey)?.allowed === true;
  const hasAuditAction = (row: Row, action: string) =>
    ((row as { audit?: { allowed_actions?: string[] } }).audit?.allowed_actions ?? []).includes(action);
  const submittedRows = selected.filter(
    (row) => profile.isSubmitted(row) && capOn(row, 'withdraw_submit'),
  );
  const pendingRows = selected.filter(
    (row) => profile.isPendingReview(row) && capOn(row, 'withdraw_submit'),
  );
  const submitReviewRows = selected.filter((row) => hasAuditAction(row, 'submit_review'));
  const canSubmitReview = permGates.canAction?.('submit') ?? false;
  const submitRows = selected.filter((row) => capOn(row, 'submit'));
  const submitMenuItem = item('submit', 'submit', t('common.submit'), 'submit', submitRows);
  const submitDisabled = Boolean(submitMenuItem.disabled);
  return {
    submit: withDocumentSubmitCombinedItem<Row>(
      [
        submitMenuItem,
        item('withdraw-submit', 'withdraw', profile.labels.withdrawSubmit, 'withdraw_submit', submittedRows),
        {
          key: 'submit-review',
          label: profile.labels.submitReview,
          disabled: selected.length > 0 && !(canSubmitReview && submitReviewRows.length > 0),
          onClick: (keys: React.Key[]) =>
            runCapabilityBatchLoop({
              keys,
              records: submitReviewRows,
              capabilityKey: 'submit_review',
              permAllowed: canSubmitReview,
              notAllowedMessage: profile.labels.submitReviewNotAllowed,
              onRun: (id) => profile.submitForReview(id),
              message,
              t,
              onSuccess,
            }),
        },
      ],
      {
        t,
        message,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmitReview,
        commit: (id) => profile.submit(id),
        submitReview: (id) => profile.submitForReview(id),
        onSuccess,
      },
    ),
    audit: [
      item('approve', 'approve', t('components.uniAction.audit'), 'approve', selected.filter((row) => capOn(row, 'approve'))),
      item('withdraw-review', 'withdraw', profile.labels.withdrawReview, 'withdraw_submit', pendingRows),
      item('revoke', 'revoke', profile.labels.revoke, 'revoke_approval', selected.filter((row) => capOn(row, 'revoke_approval'))),
    ] satisfies UniBatchMenuItem[],
  };
}
