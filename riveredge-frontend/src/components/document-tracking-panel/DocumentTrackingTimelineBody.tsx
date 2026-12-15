/**
 * 单据操作时间线（无外层 Card）
 */

import React, { useCallback, useMemo } from 'react';
import { Timeline, Empty, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useOptionalLinkedDocumentDetail } from '../linked-document-detail';
import {
  canOpenLinkedDocumentDetail,
  normalizeLinkedDocumentType,
} from '../../apps/kuaizhizao/utils/linkedDocumentDetail';
import {
  SwapOutlined,
  CheckCircleOutlined,
  ArrowRightOutlined,
  LinkOutlined,
  EditOutlined,
  PlusOutlined,
  FormOutlined,
} from '@ant-design/icons';
import type {
  DocumentTrackingResponse,
  DocumentTrackingTimelineItem,
  DocumentTrackingFieldChange,
} from '../../services/documentTracking';
import { DOCUMENT_STATUS_SEMANTIC_COLOR, type DocumentStatusSemantic } from '../../constants/documentStatusColors';
import { StatusTag } from '../../constants/statusBadges';
import { renderDocumentStatusTag } from '../../utils/documentLifecycleStatusTag';
import { formatDateTimeBySiteSetting } from '../../utils/format';

/**
 * 原始状态值 -> lifecycle 阶段 i18n key
 * 状态变更直接显示 lifecycle 的阶段名称（草稿、待审核、已审核、已生效、执行中、已交货、已完成等），
 * 与 UniLifecycleStepper 保持一致。
 */
const STATUS_TO_LIFECYCLE_I18N: Record<string, string> = {
  DRAFT: 'documentStatus.draft',
  草稿: 'documentStatus.draft',
  PENDING_REVIEW: 'documentStatus.pending_review',
  待审核: 'documentStatus.pending_review',
  PENDING: 'documentStatus.pending_review',
  已提交: 'documentStatus.submitted',
  SUBMITTED: 'documentStatus.submitted',
  AUDITED: 'documentStatus.audited',
  已审核: 'documentStatus.audited',
  APPROVED: 'documentStatus.audited',
  审核通过: 'documentStatus.audited',
  通过: 'documentStatus.audited',
  已通过: 'documentStatus.audited',
  REJECTED: 'documentStatus.rejected',
  已驳回: 'documentStatus.rejected',
  审核驳回: 'documentStatus.rejected',
  CONFIRMED: 'documentStatus.effective',
  已确认: 'documentStatus.effective',
  CANCELLED: 'documentStatus.cancelled',
  已取消: 'documentStatus.cancelled',
  EFFECTIVE: 'documentStatus.effective',
  已生效: 'documentStatus.effective',
  IN_PROGRESS: 'documentStatus.in_progress',
  执行中: 'documentStatus.in_progress',
  DELIVERED: 'documentStatus.delivered',
  已交货: 'documentStatus.delivered',
  COMPLETED: 'documentStatus.completed',
  已完成: 'documentStatus.completed',
};

const STATUS_TO_I18N = STATUS_TO_LIFECYCLE_I18N;

const APPROVAL_ACTION_KEYS = new Set([
  'approve',
  'approved',
  'reject',
  'rejected',
  'submit',
  'submitted',
  'submit_review',
  'cancel',
  'cancelled',
  'canceled',
  'withdraw',
  'withdrawn',
  'revoke',
  'revoked',
  'revoke_noop',
  'recall_own',
  'transfer',
  'transferred',
  'condition_route',
  'document_edit',
  'timeout_escalate',
]);

function approvalActionText(t: TFunction, result?: string): string {
  const code = (result || '').trim();
  if (!code) return '';
  if (!APPROVAL_ACTION_KEYS.has(code)) return code;
  return t(`components.documentTrackingPanel.approvalAction.${code}`);
}

function TrackingMarker({
  semantic,
  children,
}: {
  semantic: DocumentStatusSemantic;
  children: React.ReactNode;
}) {
  return (
    <StatusTag color={DOCUMENT_STATUS_SEMANTIC_COLOR[semantic]} style={{ marginInlineEnd: 0 }}>
      {children}
    </StatusTag>
  );
}

function useTrackingStatusRender(t: TFunction) {
  const renderStatusBadge = (raw: string) => {
    if (!raw || raw === '空') return raw || '-';
    const i18nKey = STATUS_TO_I18N[raw] || STATUS_TO_I18N[raw.trim()];
    const text = i18nKey ? t(i18nKey) : raw;
    return renderDocumentStatusTag(text, raw);
  };

  const renderFieldChangeValue = (val: string, field: string) => {
    const isStatusField = field === 'status' || field === 'review_status';
    const isKnownStatus =
      isStatusField ||
      (val && STATUS_TO_I18N[val] != null) ||
      (val && STATUS_TO_I18N[val.trim()] != null);
    if (isKnownStatus && val && val !== '空') {
      return renderStatusBadge(val);
    }
    return val || '-';
  };

  return { renderStatusBadge, renderFieldChangeValue };
}

function RelationCodeLink({
  code,
  documentType,
  documentId,
  linkable,
  onOpen,
}: {
  code: string;
  documentType: string;
  documentId: number;
  linkable: boolean;
  onOpen: (type: string, id: number) => void;
}) {
  const normType = normalizeLinkedDocumentType(documentType);
  const id = Number(documentId);
  if (!code) return <span>-</span>;
  if (!(id > 0) || !canOpenLinkedDocumentDetail(normType) || !linkable) {
    return <span>{code}</span>;
  }
  return (
    <Typography.Link
      onClick={(e) => {
        e.preventDefault();
        onOpen(normType, id);
      }}
    >
      {code}
    </Typography.Link>
  );
}

export const DocumentTrackingTimelineBody: React.FC<{
  data: DocumentTrackingResponse;
  onDocumentClick?: (type: string, id: number) => void;
}> = ({ data, onDocumentClick }) => {
  const { t } = useTranslation();
  const linked = useOptionalLinkedDocumentDetail();
  const { renderStatusBadge, renderFieldChangeValue } = useTrackingStatusRender(t);
  const timeline = Array.isArray(data.timeline) ? data.timeline : [];

  const openLinkedDocument = useCallback(
    (documentType: string, documentId: number) => {
      if (onDocumentClick) {
        onDocumentClick(documentType, documentId);
        return;
      }
      linked?.openLinkedDocumentDetail(documentType, documentId);
    },
    [linked, onDocumentClick],
  );

  const canOpenRelationLink = Boolean(onDocumentClick || linked);

  const typeLabel: Record<string, string> = useMemo(
    () => ({
      create: t('components.documentTrackingPanel.typeCreate'),
      state_transition: t('components.documentTrackingPanel.typeStateTransition'),
      edit: t('common.edit'),
      approve: t('components.documentTrackingPanel.typeApprove'),
      push: t('components.documentTrackingPanel.typePush'),
      pull: t('components.documentTrackingPanel.typePull'),
      from: t('components.documentTrackingPanel.typeFrom'),
      report: t('components.documentTrackingPanel.typeReport'),
    }),
    [t],
  );

  const renderTimelineItem = (item: DocumentTrackingTimelineItem) => {
    const icon =
      item.type === 'create' ? (
        <PlusOutlined />
      ) : item.type === 'state_transition' ? (
        <SwapOutlined />
      ) : item.type === 'edit' ? (
        <EditOutlined />
      ) : item.type === 'approve' ? (
        <CheckCircleOutlined />
      ) : item.type === 'report' ? (
        <FormOutlined />
      ) : item.type === 'push' || item.type === 'from' ? (
        <ArrowRightOutlined />
      ) : (
        <LinkOutlined />
      );
    const label = item.step === 'submit'
      ? t('components.documentTrackingPanel.approvalAction.submit')
      : item.step === 'submit_review'
        ? t('components.documentTrackingPanel.approvalAction.submit_review')
        : item.step === 'approve'
          ? t('components.documentTrackingPanel.typeApprove')
          : typeLabel[item.type] || item.type;
    const time = item.at ? formatDateTimeBySiteSetting(item.at) : '';
    const fieldChanges = item.type === 'edit' && item.field_changes && item.field_changes.length > 0;

    const isStateTransition =
      item.type === 'state_transition' && item.from_state != null && item.to_state != null;
    const isSameStateWithReason = isStateTransition && item.from_state === item.to_state && item.detail;

    const resolveDocTypeLabel = (documentType: string) =>
      t(`components.documentTrackingPanel.docType.${documentType}`, {
        defaultValue: documentType,
      });

    let relationDetailNode: React.ReactNode = item.detail;
    if (item.type === 'create') {
      relationDetailNode = t('components.documentTrackingPanel.detailCreate', {
        type: resolveDocTypeLabel(data.document_type),
      });
    } else if (item.type === 'approve') {
      if (item.step === 'submit' || item.step === 'submit_review') {
        relationDetailNode = item.comment || '';
      } else {
        const actionText = approvalActionText(t, item.result);
        relationDetailNode = [actionText, item.comment].filter(Boolean).join(' ');
      }
    } else if (
      (item.type === 'from' || item.type === 'pull') &&
      item.source_type
    ) {
      const code = (item.source_code || '').trim() || String(item.source_id ?? '');
      const typeLbl = resolveDocTypeLabel(item.source_type);
      relationDetailNode = (
        <span>
          {t('components.documentTrackingPanel.relationActionFrom', { type: typeLbl })}
          <span>（</span>
          <RelationCodeLink
            code={code}
            documentType={item.source_type}
            documentId={Number(item.source_id)}
            linkable={canOpenRelationLink}
            onOpen={openLinkedDocument}
          />
          <span>）</span>
        </span>
      );
    } else if (item.type === 'push' && item.target_type) {
      const code = (item.target_code || '').trim() || String(item.target_id ?? '');
      const typeLbl = resolveDocTypeLabel(item.target_type);
      relationDetailNode = (
        <span>
          {t('components.documentTrackingPanel.relationActionPush', { type: typeLbl })}
          <span>（</span>
          <RelationCodeLink
            code={code}
            documentType={item.target_type}
            documentId={Number(item.target_id)}
            linkable={canOpenRelationLink && !item.is_deleted}
            onOpen={openLinkedDocument}
          />
          <span>）</span>
        </span>
      );
    }

    const detailContent =
      isStateTransition && !isSameStateWithReason ? (
        <span className="document-tracking-record-event">
          {renderStatusBadge(item.from_state!)}
          <span className="document-tracking-record-arrow">→</span>
          {renderStatusBadge(item.to_state!)}
          {item.is_auto_approve ? (
            <TrackingMarker semantic="success">{t('components.documentTrackingPanel.autoApprove')}</TrackingMarker>
          ) : null}
        </span>
      ) : (
        <span className="document-tracking-record-event">
          <span>{relationDetailNode}</span>
          {item.type === 'push' && item.is_deleted ? (
            <TrackingMarker semantic="muted">{t('components.documentTrackingPanel.relationDeleted')}</TrackingMarker>
          ) : null}
          {item.type === 'push' && !item.is_deleted && (item.target_code || item.target_id) ? (
            <TrackingMarker semantic="success">{t('components.documentTrackingPanel.pushSuccess')}</TrackingMarker>
          ) : null}
          {item.type === 'push' && item.is_repush ? (
            <TrackingMarker semantic="active">{t('components.documentTrackingPanel.repush')}</TrackingMarker>
          ) : null}
          {item.is_auto_created ? (
            <TrackingMarker semantic="active">{t('components.documentTrackingPanel.autoGenerated')}</TrackingMarker>
          ) : null}
        </span>
      );

    return {
      icon,
      content: (
        <div className="document-tracking-record">
          <div className="document-tracking-record-line document-tracking-record-action">{label}</div>
          {item.step === 'submit' || (item.step === 'submit_review' && !item.comment) ? null : (
            <div className="document-tracking-record-line">{detailContent}</div>
          )}
          {fieldChanges
            ? item.field_changes!.map((c: DocumentTrackingFieldChange, i: number) => (
                <div className="document-tracking-record-line document-tracking-record-change" key={i}>
                  <span>{c.label}</span>
                  <span>：</span>
                  <span className="document-tracking-record-change-from">
                    {c.field === 'status' || c.field === 'review_status'
                      ? renderStatusBadge(c.from || '')
                      : c.from || '空'}
                  </span>
                  <span className="document-tracking-record-arrow">→</span>
                  <span>{renderFieldChangeValue(c.to || '', c.field)}</span>
                </div>
              ))
            : null}
          {item.by || time ? (
            <div className="document-tracking-record-line document-tracking-record-audit">
              {item.by ? <span>{item.by}</span> : null}
              {time ? <span>{time}</span> : null}
            </div>
          ) : null}
        </div>
      ),
    };
  };

  if (timeline.length === 0) {
    return <Empty description={t('components.documentTrackingPanel.noOperations')} />;
  }
  return (
    <Timeline
      styles={{ item: { paddingBottom: 10 } }}
      items={timeline.map(renderTimelineItem)}
    />
  );
};
