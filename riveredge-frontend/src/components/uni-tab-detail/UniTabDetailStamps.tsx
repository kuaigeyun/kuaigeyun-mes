/**
 * UniTabDetail 基本信息区印章：单据状态、打印次数（从销售订单详情页抽出）。
 * 打印次数只计打印弹窗里的打印按钮，且只有后端会记的单据才出这枚章。
 * 单据专属印章（如同步接口）由页面经 extra 传入。状态不传时读上下文里的当前单据。
 */

import React, { useEffect, useState } from 'react';
import { App } from 'antd';
import { useTranslation } from 'react-i18next';
import { resolveDocumentStatusSemantic } from '../../constants/documentStatusColors';
import { translateLifecycleStageByKey } from '../../utils/globalLifecycleI18n';
import {
  DOCUMENT_PRINT_COUNT_EVENT,
  getDocumentPrintCount,
  type DocumentPrintCountDetail,
} from '../../apps/kuaizhizao/services/documentPrintCount';
import { getApiErrorMessage } from '../../utils/errorHandler';
import { useOptionalUniTabDetail } from './UniTabDetailContext';
import './UniTabDetail.less';

const STATUS_LABEL_KEY: Record<string, string> = {
  DRAFT: 'documentStatus.draft',
  草稿: 'documentStatus.draft',
  SUBMITTED: 'documentStatus.submitted',
  已提交: 'documentStatus.submitted',
  PENDING_REVIEW: 'documentStatus.pending_review',
  待审核: 'documentStatus.pending_review',
  PENDING: 'documentStatus.pending_review',
  AUDITED: 'documentStatus.audited',
  已审核: 'documentStatus.audited',
  APPROVED: 'documentStatus.audited',
  REJECTED: 'documentStatus.rejected',
  已驳回: 'documentStatus.rejected',
  CONFIRMED: 'documentStatus.confirmed',
  已确认: 'documentStatus.confirmed',
  CANCELLED: 'documentStatus.cancelled',
  已取消: 'documentStatus.cancelled',
  EFFECTIVE: 'documentStatus.effective',
  已生效: 'documentStatus.effective',
  IN_PROGRESS: 'documentStatus.in_progress',
  执行中: 'documentStatus.in_progress',
  COMPLETED: 'documentStatus.completed',
  已完成: 'documentStatus.completed',
  CLOSED: 'documentStatus.closed',
  已关闭: 'documentStatus.closed',
};

/** 状态码 → 同义的可识别状态：变更单回写原单后的生效态写作 APPLIED，印章按「已生效」出 */
const STATUS_ALIAS: Record<string, string> = {
  APPLIED: 'EFFECTIVE',
};

function stampTone(raw: string): string {
  const semantic = resolveDocumentStatusSemantic(raw) ?? 'muted';
  if (semantic === 'success') return 'var(--ant-color-success)';
  if (semantic === 'danger') return 'var(--ant-color-error)';
  if (semantic === 'active') return 'var(--ant-color-primary)';
  if (semantic === 'pending') return 'var(--ant-color-warning)';
  return 'var(--ant-color-text-secondary)';
}

/** 蓝色印泥。页面另有 80% 透明度，取色略深，盖上去仍是蓝印。 */
const STAMP_BLUE_INK = '#1a4fbe';

function resolveStampTitle(raw: string, t: (key: string) => string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase().replace(/[\s-]+/g, '_');
  const aliased = STATUS_ALIAS[trimmed] ?? STATUS_ALIAS[upper] ?? trimmed;
  const aliasedUpper = aliased.toUpperCase().replace(/[\s-]+/g, '_');
  const labelKey = STATUS_LABEL_KEY[aliased] ?? STATUS_LABEL_KEY[aliasedUpper];
  if (labelKey) return t(labelKey);
  return translateLifecycleStageByKey(t, aliased);
}

export function UniTabDetailStamp({
  color,
  title,
  detail,
  wide,
}: {
  color: string;
  title: string;
  detail?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={wide ? 'uni-tab-detail-stamp uni-tab-detail-stamp--wide' : 'uni-tab-detail-stamp'}
      style={{ color }}
      title={detail ? `${title} ${detail}` : title}
    >
      <span className="uni-tab-detail-stamp-title">{title}</span>
      {detail ? <span className="uni-tab-detail-stamp-detail">{detail}</span> : null}
    </div>
  );
}

export function UniTabDetailStamps({
  status,
  printCount,
  extra,
}: {
  /** 单据状态原值；不传读上下文当前单据的 status */
  status?: string | null;
  /**
   * 打印次数。销售订单传入订单上的次数。
   * 不传时，详情页按单据类型读取共用的打印次数；读不到则不出打印章。
   */
  printCount?: number | null;
  /** 单据专属印章 */
  extra?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const detail = useOptionalUniTabDetail();
  const record = detail?.record ?? null;

  const statusRaw = String(status ?? record?.status ?? '').trim();
  const statusUpper = statusRaw.toUpperCase().replace(/[\s-]+/g, '_');
  const stampStatus = STATUS_ALIAS[statusRaw] ?? STATUS_ALIAS[statusUpper] ?? statusRaw;
  const statusLabel = resolveStampTitle(stampStatus, t);
  const documentType = String(detail?.documentType ?? '').trim();
  const documentId = Number(detail?.documentId);
  const tracksSharedCount = printCount == null && documentType !== '' && documentType !== 'sales_order' && documentId > 0;
  const [sharedCount, setSharedCount] = useState<number | null>(null);

  useEffect(() => {
    if (!tracksSharedCount) {
      setSharedCount(null);
      return;
    }
    let cancelled = false;
    void getDocumentPrintCount(documentType, documentId)
      .then((count) => {
        if (!cancelled) setSharedCount(count);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSharedCount(null);
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 400 || status === 403 || status === 404) return;
        message.error(getApiErrorMessage(error, t('components.uniTabDetail.stampPrintCountFailed')));
      });
    const onCount = (event: Event) => {
      const next = (event as CustomEvent<DocumentPrintCountDetail>).detail;
      if (next?.documentType === documentType && Number(next.documentId) === documentId) {
        setSharedCount(Number(next.printCount));
      }
    };
    window.addEventListener(DOCUMENT_PRINT_COUNT_EVENT, onCount);
    return () => {
      cancelled = true;
      window.removeEventListener(DOCUMENT_PRINT_COUNT_EVENT, onCount);
    };
  }, [documentId, documentType, message, t, tracksSharedCount]);

  const resolvedCount = printCount != null ? Number(printCount) : sharedCount;
  const printed = resolvedCount != null && Number.isFinite(resolvedCount) && resolvedCount > 0;

  return (
    <div className="uni-tab-detail-stamps">
      {statusLabel ? (
        <UniTabDetailStamp color={stampTone(stampStatus)} title={statusLabel} />
      ) : null}
      {resolvedCount != null ? (
        <UniTabDetailStamp
          color={printed ? STAMP_BLUE_INK : 'var(--ant-color-text-secondary)'}
          wide={printed}
          title={printed
            ? t('components.uniTabDetail.stampPrintedLine', { count: resolvedCount })
            : t('components.uniTabDetail.stampUnprinted')}
        />
      ) : null}
      {extra}
    </div>
  );
}
