/**
 * 非审核类 capabilities 批量按钮（单选/多选文案混合，置于批量菜单外层）。
 */

import React, { useCallback, useMemo } from 'react';
import { App, Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import { batchSomeCapabilityAllowed } from '../../hooks/useDocumentCapabilities';
import { pickCapability, defaultAuditBatchAllowed } from './auditBatchMenu';
import { UniBatchButton, type UniBatchButtonProps } from './index';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { isSubmitReviewUserCancelled } from '../../utils/submitReviewUserCancelled';
import { useUniTableDataActionIconOnly } from '../uni-table/dataActionIconOnlyContext';

export type BulkCapabilityResult = {
  success_count?: number;
  failed_count?: number;
  failed_items?: Array<{ reason?: string }>;
};

export interface RunCapabilityBatchOptions<T extends { id?: number }> {
  keys: React.Key[];
  records: T[];
  capabilityKey: string;
  permAllowed: boolean;
  resolveId?: (key: React.Key, record: T | undefined) => number | null;
  notAllowedMessage?: string;
  onSuccess?: () => void;
  i18nPrefix?: string;
}

/** 工具栏「审核」禁止走 capability 直调 API，须经 useAuditBatchRunner / UniAuditBatchMenuButton 开 UniAuditModal */
const AUDIT_MODAL_ONLY_CAPABILITY_KEYS = new Set(['approve']);

function readExternalPushMessage(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const msg = (result as { externalPushMessage?: unknown }).externalPushMessage;
  const text = typeof msg === 'string' ? msg.trim() : '';
  return text || undefined;
}

export async function runCapabilityBatchLoop(
  options: RunCapabilityBatchOptions<unknown> & {
    onRun: (id: number) => Promise<unknown>;
    message: ReturnType<typeof App.useApp>['message'];
    t: (key: string, opts?: Record<string, unknown>) => string;
  },
): Promise<void> {
  const {
    keys,
    records,
    capabilityKey,
    permAllowed,
    resolveId,
    notAllowedMessage,
    onSuccess,
    onRun,
    message,
    t,
    i18nPrefix = 'components.uniBatch.capability',
  } = options;

  if (AUDIT_MODAL_ONLY_CAPABILITY_KEYS.has(capabilityKey)) {
    message.error(t('components.uniBatch.audit.approveMustUseModal'));
    return;
  }

  const eligibleIds: number[] = [];
  const seen = new Set<number>();
  for (const key of keys) {
    const resolved = resolveId
      ? resolveId(key, records.find((r) => String(r.id) === String(key)))
      : Number(key);
    const id = resolved == null ? NaN : Number(resolved);
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
    const record = records.find((r) => Number(r.id) === id);
    if (!record || !permAllowed) continue;
    if (pickCapability(record, capabilityKey)?.allowed !== true) continue;
    seen.add(id);
    eligibleIds.push(id);
  }

  if (eligibleIds.length === 0) {
    message.warning(notAllowedMessage ?? t(`${i18nPrefix}.notAllowed`));
    return;
  }

  const selectedDistinct = new Set(keys.map((k) => String(k))).size;
  if (eligibleIds.length < selectedDistinct) {
    message.warning(
      t(`${i18nPrefix}.skippedIneligible`, {
        count: selectedDistinct - eligibleIds.length,
      }),
    );
  }

  let success = 0;
  let failed = 0;
  let cancelled = 0;
  let lastError: unknown = null;
  const pushWarnings: string[] = [];
  for (const id of eligibleIds) {
    try {
      const result = await onRun(id);
      success += 1;
      const pushMessage = readExternalPushMessage(result);
      if (pushMessage) pushWarnings.push(pushMessage);
    } catch (error) {
      if (isSubmitReviewUserCancelled(error)) {
        cancelled += 1;
      } else {
        failed += 1;
        lastError = error;
      }
    }
  }

  if (success > 0) {
    message.success(t(`${i18nPrefix}.success`, { count: success }));
  }
  if (pushWarnings.length > 0) {
    message.warning(pushWarnings.slice(0, 3).join('；'));
  }
  if (failed > 0) {
    const reason = getApiErrorMessage(lastError, '');
    if (reason) {
      message.warning(t(`${i18nPrefix}.partialWithReason`, { success, failed, reason }));
    } else {
      message.warning(t(`${i18nPrefix}.partial`, { success, failed }));
    }
  } else if (cancelled > 0) {
    if (success > 0) {
      message.info(
        t('components.uniBatch.submitReviewCancelledPartial', { success, cancelled }),
      );
    } else {
      message.info(t('components.uniBatch.submitReviewCancelled'));
    }
  }
  if (success > 0 || failed > 0) {
    onSuccess?.();
  }
}

export async function runCapabilityBatchBulk(
  options: RunCapabilityBatchOptions<unknown> & {
    onRunBulk: (ids: number[]) => Promise<BulkCapabilityResult>;
    message: ReturnType<typeof App.useApp>['message'];
    t: (key: string, opts?: Record<string, unknown>) => string;
  },
): Promise<void> {
  const {
    keys,
    records,
    capabilityKey,
    permAllowed,
    resolveId,
    notAllowedMessage,
    onSuccess,
    onRunBulk,
    message,
    t,
    i18nPrefix = 'components.uniBatch.capability',
  } = options;

  if (AUDIT_MODAL_ONLY_CAPABILITY_KEYS.has(capabilityKey)) {
    message.error(t('components.uniBatch.audit.approveMustUseModal'));
    return;
  }

  const eligibleIds: number[] = [];
  const seen = new Set<number>();
  for (const key of keys) {
    const resolved = resolveId
      ? resolveId(key, records.find((r) => String(r.id) === String(key)))
      : Number(key);
    const id = resolved == null ? NaN : Number(resolved);
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
    const record = records.find((r) => Number(r.id) === id);
    if (!record || !permAllowed) continue;
    if (pickCapability(record, capabilityKey)?.allowed !== true) continue;
    seen.add(id);
    eligibleIds.push(id);
  }

  if (eligibleIds.length === 0) {
    message.warning(notAllowedMessage ?? t(`${i18nPrefix}.notAllowed`));
    return;
  }

  const selectedDistinctBulk = new Set(keys.map((k) => String(k))).size;
  if (eligibleIds.length < selectedDistinctBulk) {
    message.warning(
      t(`${i18nPrefix}.skippedIneligible`, {
        count: selectedDistinctBulk - eligibleIds.length,
      }),
    );
  }

  try {
    const res = await onRunBulk(eligibleIds);
    const success = res.success_count ?? 0;
    const failed = res.failed_count ?? 0;
    if (failed === 0 && success > 0) {
      message.success(t(`${i18nPrefix}.success`, { count: success }));
    } else if (success > 0 || failed > 0) {
      const reason = res.failed_items?.[0]?.reason;
      if (reason) {
        message.warning(t(`${i18nPrefix}.partialWithReason`, { success, failed, reason }));
      } else {
        message.warning(t(`${i18nPrefix}.partial`, { success, failed }));
      }
    }
    onSuccess?.();
  } catch (e: unknown) {
    const err = e as { message?: string };
    message.error(err?.message || t(`${i18nPrefix}.failed`));
  }
}

export interface CapabilityBatchLabels {
  single: string;
  batch: string;
  singleConfirmTitle?: React.ReactNode | ((count: number) => React.ReactNode);
  batchConfirmTitle?: React.ReactNode | ((count: number) => React.ReactNode);
  singleConfirmDescription?: React.ReactNode | ((count: number) => React.ReactNode);
  batchConfirmDescription?: React.ReactNode | ((count: number) => React.ReactNode);
}

export type UniCapabilityBatchButtonProps<T extends { id?: number }> = Omit<
  UniBatchButtonProps,
  'onAction' | 'disabled' | 'children' | 'confirmTitle' | 'confirmDescription'
> & {
  selectedRecords: T[];
  capabilityKey: string;
  permAllowed: boolean;
  labels: CapabilityBatchLabels;
  onRun?: (id: number) => Promise<unknown>;
  onRunBulk?: (ids: number[]) => Promise<BulkCapabilityResult>;
  /**
   * 对全部可执行 id 一次回调（如批量打印预览）；不弹「操作成功 N 条」。
   * 与 onRun / onRunBulk 三选一，优先本回调。
   */
  onRunSelected?: (ids: number[]) => Promise<void> | void;
  batchAllowed?: (records: T[], permAllowed: boolean) => boolean;
  notAllowedMessage?: string;
  onSuccess?: () => void;
  resolveId?: (key: React.Key, record: T | undefined) => number | null;
  /** 仅允许选中一条（如打印） */
  singleOnly?: boolean;
  i18nPrefix?: string;
  /** 仅图标；未传时跟随 UniTable 右侧数据能力簇的宽窄切换 */
  iconOnly?: boolean;
  /** 禁用态悬停说明（如 capability 原因：须先审核） */
  disabledTitle?: React.ReactNode;
};

export function UniCapabilityBatchButton<T extends { id?: number }>({
  selectedRowKeys,
  selectedRecords,
  capabilityKey,
  permAllowed,
  labels,
  onRun,
  onRunBulk,
  onRunSelected,
  batchAllowed,
  notAllowedMessage,
  onSuccess,
  resolveId,
  singleOnly = false,
  i18nPrefix,
  requireConfirm = false,
  disabled: disabledProp,
  iconOnly: iconOnlyProp,
  disabledTitle,
  ...buttonProps
}: UniCapabilityBatchButtonProps<T>) {
  const { message } = App.useApp();
  const { t } = useTranslation();
  const count = selectedRowKeys.length;
  const toolbarIconOnly = useUniTableDataActionIconOnly();
  const iconOnly = iconOnlyProp ?? toolbarIconOnly;
  const capabilityI18nPrefix = i18nPrefix ?? 'components.uniBatch.capability';

  const toolbarEnabled = useMemo(() => {
    if (singleOnly && count !== 1) return false;
    const fn =
      batchAllowed ??
      ((recs: T[], perm: boolean) =>
        defaultAuditBatchAllowed(recs, perm, capabilityKey, (r) => r));
    return fn(selectedRecords, permAllowed);
  }, [batchAllowed, capabilityKey, count, permAllowed, selectedRecords, singleOnly]);

  const disabled = disabledProp ?? !toolbarEnabled;

  const collectEligibleIds = useCallback(
    (keys: React.Key[]) => {
      const eligibleIds: number[] = [];
      const seen = new Set<number>();
      for (const key of keys) {
        const resolved = resolveId
          ? resolveId(key, selectedRecords.find((r) => String(r.id) === String(key)))
          : Number(key);
        const id = resolved == null ? NaN : Number(resolved);
        if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
        const record = selectedRecords.find((r) => Number(r.id) === id);
        if (!record || !permAllowed) continue;
        if (pickCapability(record, capabilityKey)?.allowed !== true) continue;
        seen.add(id);
        eligibleIds.push(id);
      }
      return eligibleIds;
    },
    [capabilityKey, permAllowed, resolveId, selectedRecords],
  );

  const handleAction = useCallback(
    async (keys: React.Key[]) => {
      if (onRunSelected) {
        const eligibleIds = collectEligibleIds(keys);
        if (eligibleIds.length === 0) {
          message.warning(notAllowedMessage ?? t(`${capabilityI18nPrefix}.notAllowed`));
          return;
        }
        const selectedDistinctSelected = new Set(keys.map((k) => String(k))).size;
        if (eligibleIds.length < selectedDistinctSelected) {
          message.warning(
            t(`${capabilityI18nPrefix}.skippedIneligible`, {
              count: selectedDistinctSelected - eligibleIds.length,
            }),
          );
        }
        await onRunSelected(eligibleIds);
        onSuccess?.();
        return;
      }
      const base = {
        keys,
        records: selectedRecords,
        capabilityKey,
        permAllowed,
        resolveId,
        notAllowedMessage,
        onSuccess,
        message,
        t,
        i18nPrefix,
      };
      if (onRunBulk) {
        await runCapabilityBatchBulk({ ...base, onRunBulk });
      } else if (onRun) {
        await runCapabilityBatchLoop({ ...base, onRun });
      }
    },
    [
      capabilityI18nPrefix,
      capabilityKey,
      collectEligibleIds,
      i18nPrefix,
      message,
      notAllowedMessage,
      onRun,
      onRunBulk,
      onRunSelected,
      onSuccess,
      permAllowed,
      resolveId,
      selectedRecords,
      t,
    ],
  );

  const isSingle = count <= 1;
  const pickLabel = (
    single?: React.ReactNode | ((count: number) => React.ReactNode),
    batch?: React.ReactNode | ((count: number) => React.ReactNode),
  ) => {
    const pick = isSingle ? single : batch ?? single;
    return typeof pick === 'function' ? pick(count) : pick;
  };
  const confirmTitle = requireConfirm
    ? pickLabel(labels.singleConfirmTitle ?? labels.single, labels.batchConfirmTitle ?? labels.batch)
    : undefined;
  const confirmDescription = requireConfirm
    ? pickLabel(labels.singleConfirmDescription, labels.batchConfirmDescription)
    : undefined;

  const textLabel = isSingle ? labels.single : labels.batch;
  const ariaLabel =
    typeof textLabel === 'string' || typeof textLabel === 'number' ? String(textLabel) : undefined;

  const button = (
    <UniBatchButton
      selectedRowKeys={selectedRowKeys}
      onAction={handleAction}
      disabled={disabled}
      requireConfirm={requireConfirm}
      confirmTitle={confirmTitle}
      confirmDescription={confirmDescription}
      aria-label={ariaLabel}
      {...buttonProps}
    >
      {iconOnly ? null : textLabel}
    </UniBatchButton>
  );

  const tip =
    (disabled && disabledTitle) || (iconOnly && ariaLabel) || undefined;
  if (tip) {
    return <Tooltip title={tip}>{button}</Tooltip>;
  }
  return button;
}

export type CapabilityExclusiveSide<T extends { id?: number }> = Omit<
  UniCapabilityBatchButtonProps<T>,
  'selectedRowKeys' | 'selectedRecords'
>;

export type UniCapabilityExclusiveBatchButtonProps<T extends { id?: number }> = {
  selectedRowKeys: React.Key[];
  selectedRecords: T[];
  confirmSide: CapabilityExclusiveSide<T>;
  withdrawSide: CapabilityExclusiveSide<T>;
};

function resolveCapabilityBatchAllowed<T extends { id?: number }>(
  records: T[],
  permAllowed: boolean,
  capabilityKey: string,
  batchAllowed?: UniCapabilityBatchButtonProps<T>['batchAllowed'],
): boolean {
  const fn =
    batchAllowed ??
    ((recs: T[], perm: boolean) =>
      defaultAuditBatchAllowed(recs, perm, capabilityKey, (r) => r));
  return fn(records, permAllowed);
}

/** 确认/撤回等互斥能力：按选中行只渲染一个工具栏按钮 */
export function UniCapabilityExclusiveBatchButton<T extends { id?: number }>({
  selectedRowKeys,
  selectedRecords,
  confirmSide,
  withdrawSide,
}: UniCapabilityExclusiveBatchButtonProps<T>) {
  const count = selectedRowKeys.length;
  const { activeSide, enabled } = useMemo(() => {
    const confirmOk = resolveCapabilityBatchAllowed(
      selectedRecords,
      confirmSide.permAllowed,
      confirmSide.capabilityKey,
      confirmSide.batchAllowed,
    );
    const withdrawOk = resolveCapabilityBatchAllowed(
      selectedRecords,
      withdrawSide.permAllowed,
      withdrawSide.capabilityKey,
      withdrawSide.batchAllowed,
    );
    if (confirmSide.singleOnly && count !== 1) {
      return { activeSide: confirmSide, enabled: false as const };
    }
    if (withdrawSide.singleOnly && count !== 1) {
      return { activeSide: withdrawSide, enabled: false as const };
    }
    if (confirmOk) {
      return { activeSide: confirmSide, enabled: true as const };
    }
    if (withdrawOk) {
      return { activeSide: withdrawSide, enabled: true as const };
    }
    return { activeSide: confirmSide, enabled: false as const };
  }, [confirmSide, count, selectedRecords, withdrawSide]);

  return (
    <UniCapabilityBatchButton
      selectedRowKeys={selectedRowKeys}
      selectedRecords={selectedRecords}
      {...activeSide}
      batchAllowed={() => enabled}
    />
  );
}
