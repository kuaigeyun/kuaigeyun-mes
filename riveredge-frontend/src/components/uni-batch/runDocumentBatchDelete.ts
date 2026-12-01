/**
 * 列表批量删除：能删的执行，不可删的跳过并提示；逐条失败不中断其余项。
 */

import type { MessageInstance } from 'antd/es/message/interface';
import type { TFunction } from 'i18next';
import { getApiErrorMessage } from '../../utils/errorHandler';

export type RunDocumentBatchDeleteOptions<T> = {
  keys: React.Key[];
  resolveRecord: (key: React.Key) => T | null | undefined;
  isDeletable: (record: T) => boolean;
  deleteRecord: (record: T) => Promise<void>;
  message: MessageInstance;
  t: TFunction;
  /** 所选均不可删 */
  noneDeletableMessage?: string;
  /** 跳过不可删项（入参 count = 跳过条数） */
  skippedMessage?: (skippedCount: number) => string;
  /** 全部成功 */
  successMessage?: (successCount: number) => string;
  /** 部分删失败 */
  partialMessage?: (success: number, failed: number, reason?: string) => string;
  /** 全部失败 */
  allFailedMessage?: (reason?: string) => string;
  onAnySuccess?: () => void;
};

export type RunDocumentBatchDeleteResult = {
  successCount: number;
  failureCount: number;
  skippedCount: number;
};

export async function runDocumentBatchDelete<T>(
  options: RunDocumentBatchDeleteOptions<T>,
): Promise<RunDocumentBatchDeleteResult> {
  const {
    keys,
    resolveRecord,
    isDeletable,
    deleteRecord,
    message,
    t,
    noneDeletableMessage,
    skippedMessage,
    successMessage,
    partialMessage,
    allFailedMessage,
    onAnySuccess,
  } = options;

  const resolved = keys
    .map((key) => resolveRecord(key))
    .filter((row): row is T => row != null);
  const deletable = resolved.filter((row) => isDeletable(row));
  const skippedCount = resolved.length - deletable.length;

  if (deletable.length === 0) {
    message.warning(
      noneDeletableMessage ??
        t('components.uniBatch.delete.noneDeletable'),
    );
    return { successCount: 0, failureCount: 0, skippedCount };
  }

  if (skippedCount > 0) {
    message.warning(
      skippedMessage?.(skippedCount) ??
        t('components.uniBatch.delete.skippedIneligible', { count: skippedCount }),
    );
  }

  let successCount = 0;
  let failureCount = 0;
  let lastError: unknown = null;

  for (const row of deletable) {
    try {
      await deleteRecord(row);
      successCount += 1;
    } catch (error) {
      failureCount += 1;
      lastError = error;
    }
  }

  if (successCount > 0) {
    onAnySuccess?.();
  }

  const reason = getApiErrorMessage(lastError, '');

  if (failureCount === 0 && successCount > 0) {
    message.success(
      successMessage?.(successCount) ??
        t('common.batchDeleteSuccess', { count: successCount }),
    );
  } else if (successCount > 0 && failureCount > 0) {
    message.warning(
      partialMessage?.(successCount, failureCount, reason) ??
        (reason
          ? t('components.uniBatch.capability.partialWithReason', {
              success: successCount,
              failed: failureCount,
              reason,
            })
          : t('components.uniBatch.capability.partial', {
              success: successCount,
              failed: failureCount,
            })),
    );
  } else if (failureCount > 0) {
    message.error(allFailedMessage?.(reason) ?? reason ?? t('common.batchDeleteFailed'));
  }

  return { successCount, failureCount, skippedCount };
}