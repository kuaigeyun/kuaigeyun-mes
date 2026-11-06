import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActionType,
  ProColumns,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Empty, Row, Tag, Alert, Table } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import CodeField from '../../../../../components/code-field';
import { UniTable } from '../../../../../components/uni-table';
import { rowActionKind } from '../../../../../components/uni-action';
import { FormModalTemplate, ListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import PermissionGuard from '../../../../../components/permission/PermissionGuard';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { formatDateTimeBySiteSetting } from '../../../../../utils/format';
import { pickListSearchKeyword, pickSearchString } from '../../../../../utils/tableQueryKey';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import {
  qualityQmsApi,
  QmsManagementReview,
  type QmsEvidenceLink,
} from '../../../services/quality-qms';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { parseEvidenceLinksText, stringifyEvidenceLinks, QMS_REVIEW_STATUS_OPTIONS } from '../qms/qmsMeta';
import QmsReviewInputLinksField, {
  mergeReviewInputLinks,
  splitReviewInputLinks,
} from '../qms/QmsReviewInputLinksField';
import ManagementReviewResolutionsPanel from './ManagementReviewResolutionsPanel';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import { CustomFieldsFormSection } from '../../../../../components/custom-fields';

type BroughtDoc = {
  ref_type: string;
  ref_id: number;
  ref_code?: string | null;
  ref_name?: string | null;
  status?: string | null;
  note?: string | null;
};

const RESOURCE = 'kuaizhizao:quality-management-management-reviews';
const MANAGEMENT_REVIEW_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_qms_management_reviews';

const ManagementReviewsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<QmsManagementReview | null>(null);
  const [inputSummaryText, setInputSummaryText] = useState('');
  const [inputSummaryLoading, setInputSummaryLoading] = useState(false);
  const [inputDocIds, setInputDocIds] = useState<number[]>([]);
  const [inputAuditIds, setInputAuditIds] = useState<number[]>([]);
  const [inputNcIds, setInputNcIds] = useState<number[]>([]);
  const [inputEightDIds, setInputEightDIds] = useState<number[]>([]);
  const [broughtDocs, setBroughtDocs] = useState<BroughtDoc[]>([]);
  const inputLinkCacheRef = useRef<Map<string, QmsEvidenceLink>>(new Map());
  const otherInputLinksRef = useRef<QmsEvidenceLink[]>([]);
  const { canCreate, canUpdate, canDelete } = useResourcePermissions(RESOURCE);
  const { canCreate: canCreateCa } = useResourcePermissions(
    'kuaizhizao:quality-management-corrective-actions',
  );

  const {
    customFields: reviewFormCustomFields,
    customFieldValues: reviewFormCustomFieldValues,
    loadFieldValues: loadReviewFormFieldValues,
    extractFormValues: extractReviewFormValues,
    saveCustomFieldValues: saveReviewCustomFieldValues,
    resetFieldValues: resetReviewFormFieldValues,
  } = useCustomFields({
    tableName: MANAGEMENT_REVIEW_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open,
  });

  const {
    customFields: reviewListCustomFields,
    generateCustomFieldColumns: generateReviewCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichReviewRecordsWithCustomFields,
  } = useCustomFieldsForList<QmsManagementReview>({
    tableName: MANAGEMENT_REVIEW_CUSTOM_FIELD_TABLE,
  });

  const { data: standardsEnvelope } = useQuery({
    queryKey: ['qms-standards'],
    queryFn: () => qualityQmsApi.standards.list({ limit: 200 }),
  });

  const statusEnum = useMemo(
    () =>
      Object.fromEntries(QMS_REVIEW_STATUS_OPTIONS.map((o) => [o.value, { text: t(o.labelKey) }])),
    [t],
  );

  const openCreate = useCallback(() => {
    setEditing(null);
    resetReviewFormFieldValues();
    setOpen(true);
    setTimeout(() => {
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        status: 'draft',
        standard_ids: [],
        training_refs_text: '[]',
        calibration_refs_text: '[]',
        attachments: [],
      });
      setInputDocIds([]);
      setInputAuditIds([]);
      setInputNcIds([]);
      setInputEightDIds([]);
      setBroughtDocs([]);
      setInputSummaryText('');
      otherInputLinksRef.current = [];
    }, 0);
  }, [resetReviewFormFieldValues]);
  useNewShortcut(() => {
    if (canCreate) openCreate();
  });

  const loadInputSummary = useCallback(async () => {
    setInputSummaryLoading(true);
    try {
      const reviewDate = formRef.current?.getFieldValue?.('review_date');
      const res = await qualityQmsApi.managementReviews.inputSummary({
        ...(reviewDate ? { period_end: reviewDate } : {}),
        ...(editing?.id ? { current_review_id: editing.id } : {}),
      });
      setInputSummaryText(res.summary_text || '');
      const current = formRef.current?.getFieldValue?.('inputs_summary');
      if (!String(current || '').trim()) {
        formRef.current?.setFieldsValue({ inputs_summary: res.summary_text });
      }

      const docs = [
        ...(res.documents || []),
        ...(res.open_resolutions_from_last || []),
        ...(res.quality_objectives_unmet || []),
      ];
      setBroughtDocs(docs);

      const nextOther = [...otherInputLinksRef.current];
      const otherKeys = new Set(nextOther.map((l) => `${l.ref_type}:${l.ref_id ?? ''}`));
      const auditIdsToAdd: number[] = [];

      for (const doc of docs) {
        const link: QmsEvidenceLink = {
          ref_type: doc.ref_type,
          ref_id: doc.ref_id,
          ref_code: doc.ref_code,
          ref_name: doc.ref_name,
          note: doc.note,
        };
        const key = `${doc.ref_type}:${doc.ref_id}`;
        inputLinkCacheRef.current.set(key, link);
        if (doc.ref_type === 'qms_internal_audit') {
          auditIdsToAdd.push(doc.ref_id);
        } else if (!otherKeys.has(key)) {
          nextOther.push(link);
          otherKeys.add(key);
        }
      }
      otherInputLinksRef.current = nextOther;
      if (auditIdsToAdd.length) {
        setInputAuditIds((prev) => Array.from(new Set([...prev, ...auditIdsToAdd])));
      }
    } catch (e: any) {
      messageApi.error(e?.message || t('common.loadFailed'));
    } finally {
      setInputSummaryLoading(false);
    }
  }, [editing?.id, messageApi, t]);

  const columns: ProColumns<QmsManagementReview>[] = useMemo(() => {
    const customFieldColumns = generateReviewCustomFieldColumns();
    return alignProColumns(
        [
          {
            title: t('app.kuaizhizao.quality.qms.reviewCode'),
            dataIndex: 'review_code',
            width: 140,
            minWidth: 140,
            uniTableKeepWidth: true,
            resizable: false,
            copyable: true,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.quality.qms.title'),
            dataIndex: 'title',
            minWidth: 200,
            uniTablePrimaryFlex: true,
            uniTableRemainderFlex: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.quality.qms.keyword'),
            dataIndex: 'keyword',
            hideInTable: true,
          },
          {
            title: t('app.kuaizhizao.quality.qms.chairperson'),
            dataIndex: 'chairperson',
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.quality.qms.reviewStandards'),
            dataIndex: 'standard_labels',
            width: 160,
            minWidth: 160,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            ellipsis: true,
            render: (_, row) => (row.standard_labels?.length ? row.standard_labels.join('、') : '-'),
          },
          {
            title: t('app.kuaizhizao.quality.qms.reviewDate'),
            dataIndex: 'review_date',
            width: 140,
            minWidth: 140,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, row) => formatDateTimeBySiteSetting(row.review_date) || '-',
          },
          {
            title: t('common.status'),
            key: 'lifecycle',
            dataIndex: 'status',
            fixed: 'right',
            valueEnum: statusEnum,
            render: (_, row) => <Tag>{statusEnum[row.status]?.text || row.status}</Tag>,
          },
          ...customFieldColumns,
          {
            title: t('common.actions'),
            key: 'option',
            fixed: 'right',
            hideInSearch: true,
            render: (_, row) => [
              canUpdate ? (
                <Button
                  key="edit"
                  {...rowActionKind('update')}
                  onClick={() => {
                    setEditing(row);
                    setOpen(true);
                    setBroughtDocs([]);
                    setInputSummaryText('');
                    const split = splitReviewInputLinks(row.input_links);
                    otherInputLinksRef.current = split.other;
                    setInputDocIds(split.docIds);
                    setInputAuditIds(split.auditIds);
                    setInputNcIds(split.ncIds);
                    setInputEightDIds(split.eightDIds);
                    for (const link of row.input_links || []) {
                      inputLinkCacheRef.current.set(`${link.ref_type}:${link.ref_id ?? ''}`, link);
                    }
                    setTimeout(() => {
                      void (async () => {
                        const customFormValues =
                          row.id != null ? await loadReviewFormFieldValues(row.id) : {};
                        formRef.current?.setFieldsValue({
                          ...row,
                          training_refs_text: stringifyEvidenceLinks(row.training_refs),
                          calibration_refs_text: stringifyEvidenceLinks(row.calibration_refs),
                          attachments: mapAttachmentsToUploadList(row.attachments as any),
                          ...customFormValues,
                        });
                      })();
                    }, 0);
                  }}
                />
              ) : null,
              canDelete ? (
                <Button
                  key="delete"
                  {...rowActionKind('delete')}
                  onClick={async () => {
                    await qualityQmsApi.managementReviews.delete(row.id);
                    messageApi.success(t('common.deleteSuccess'));
                    actionRef.current?.reload();
                  }}
                />
              ) : null,
            ],
          },
        ],
        SALES_DOC_LIST_FIELD_RANK,
      );
  }, [
    canDelete,
    canUpdate,
    generateReviewCustomFieldColumns,
    loadReviewFormFieldValues,
    messageApi,
    reviewListCustomFields,
    statusEnum,
    t,
  ]);

  return (
    <PermissionGuard
      permission="kuaizhizao:quality-management-management-reviews:read"
      fallback={<Empty description={t('app.kuaizhizao.quality.qms.noPermission')} style={{ marginTop: 120 }} />}
    >
      <ListPageTemplate>
        <UniTable<QmsManagementReview>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.managementReview)}
          headerTitle={t('app.kuaizhizao.menu.quality-management.management-reviews')}
          actionRef={actionRef}
          rowKey="id"
          columns={columns}
          showAdvancedSearch
          columnPersistenceId="apps.kuaizhizao.pages.quality-management.management-reviews-cf-v1"
          skipFuzzyPinyinClientFilter
          toolBarRender={() =>
            canCreate
              ? [
                  <Button key="add" type="primary" onClick={openCreate}>
                    {withSingleNewShortcutHint(t('app.kuaizhizao.quality.qms.createReview'))}
                  </Button>,
                ]
              : []
          }
          enableRowSelection={canDelete}
          showDeleteButton={canDelete}
          onDelete={async (keys) => {
            await Promise.all(keys.map((key) => qualityQmsApi.managementReviews.delete(Number(key))));
            messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
            actionRef.current?.reload();
          }}
          request={async (params, _sort, _filter, searchFormValues, meta) => {
            const pageSize = params.pageSize || 20;
            const skip = ((params.current || 1) - 1) * pageSize;
            const res = await qualityQmsApi.managementReviews.list({
              skip,
              limit: pageSize,
              keyword: pickListSearchKeyword(searchFormValues),
              status: pickSearchString(searchFormValues, 'status'),
            });
            const rows = res.items || [];
            const enriched =
              meta?.purpose === 'prefetch'
                ? rows
                : await enrichReviewRecordsWithCustomFields(rows);
            return { success: true, data: enriched, total: res.total || 0 };
          }}
        />

        <FormModalTemplate
          title={
            editing
              ? t('app.kuaizhizao.quality.qms.editReview')
              : t('app.kuaizhizao.quality.qms.createReview')
          }
          open={open}
          width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
          grid={false}
          formRef={formRef}
          onClose={() => {
            setOpen(false);
            setEditing(null);
            setBroughtDocs([]);
            setInputSummaryText('');
            resetReviewFormFieldValues();
          }}
          onFinish={async (values) => {
            try {
              const { customData, standardValues } = extractReviewFormValues(values);
              const payload = {
                ...standardValues,
                input_links: mergeReviewInputLinks(
                  inputDocIds,
                  inputAuditIds,
                  inputNcIds,
                  inputEightDIds,
                  inputLinkCacheRef.current,
                  otherInputLinksRef.current,
                ),
                training_refs: parseEvidenceLinksText(standardValues.training_refs_text),
                calibration_refs: parseEvidenceLinksText(standardValues.calibration_refs_text),
                attachments: normalizeDocumentAttachments(standardValues.attachments),
              };
              delete (payload as any).training_refs_text;
              delete (payload as any).calibration_refs_text;
              if (editing?.id) {
                await qualityQmsApi.managementReviews.update(editing.id, payload);
                await saveReviewCustomFieldValues(editing.id, customData);
              } else {
                const created = await qualityQmsApi.managementReviews.create(payload);
                if (created?.id != null) {
                  await saveReviewCustomFieldValues(created.id, customData);
                }
                setEditing(created);
                messageApi.success(t('common.saveSuccess'));
                actionRef.current?.reload();
                return false;
              }
              messageApi.success(t('common.saveSuccess'));
              setOpen(false);
              resetReviewFormFieldValues();
              actionRef.current?.reload();
              return true;
            } catch (e: any) {
              messageApi.error(e?.message || t('common.saveFailed'));
              return false;
            }
          }}
        >
          <Row gutter={16}>
            <Col span={8}>
              <CodeField
                name="review_code"
                label={t('app.kuaizhizao.quality.qms.reviewCode')}
                pageCode="kuaizhizao-quality-management-review"
                documentId={editing?.id}
              />
            </Col>
            <Col span={8}>
              <ProFormText name="title" label={t('app.kuaizhizao.quality.qms.title')} rules={[{ required: true }]} />
            </Col>
            <Col span={8}>
              <ProFormSelect
                name="status"
                label={t('common.status')}
                options={QMS_REVIEW_STATUS_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
                rules={[{ required: true }]}
              />
            </Col>
            <Col span={24}>
              <ProFormSelect
                name="standard_ids"
                label={t('app.kuaizhizao.quality.qms.reviewStandards')}
                mode="multiple"
                rules={[{ required: true, message: t('app.kuaizhizao.quality.qms.reviewStandardsRequired') }]}
                options={(standardsEnvelope?.items ?? []).map((s) => ({
                  value: s.id,
                  label: `${s.code} ${s.name}`,
                }))}
              />
            </Col>
            <Col span={8}>
              <ProFormText name="chairperson" label={t('app.kuaizhizao.quality.qms.chairperson')} />
            </Col>
            <Col span={8}>
              <ProFormDateTimePicker name="review_date" label={t('app.kuaizhizao.quality.qms.reviewDate')} />
            </Col>
            <Col span={24}>
              <ProFormTextArea name="attendees" label={t('app.kuaizhizao.quality.qms.attendees')} fieldProps={{ rows: 2 }} />
            </Col>
            <Col span={24}>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 8 }}
                title={inputSummaryText || t('app.kuaizhizao.quality.qms.inputSummaryHint')}
                action={
                  <Button size="small" loading={inputSummaryLoading} onClick={() => void loadInputSummary()}>
                    {t('app.kuaizhizao.quality.qms.loadInputSummary')}
                  </Button>
                }
              />
            </Col>
            <Col span={24}>
              <ProFormTextArea
                name="inputs_summary"
                label={t('app.kuaizhizao.quality.qms.inputsSummary')}
                fieldProps={{ rows: 3 }}
              />
            </Col>
            {broughtDocs.length ? (
              <Col span={24}>
                <Table<BroughtDoc>
                  size="small"
                  pagination={false}
                  rowKey={(r) => `${r.ref_type}-${r.ref_id}`}
                  style={{ marginBottom: 12 }}
                  dataSource={broughtDocs}
                  columns={[
                    {
                      title: t('app.kuaizhizao.quality.qms.broughtDocType'),
                      dataIndex: 'ref_type',
                      width: 140,
                      render: (v) => t(`app.kuaizhizao.quality.qms.broughtType.${v}`, { defaultValue: v }),
                    },
                    {
                      title: t('app.kuaizhizao.quality.qms.broughtDocCode'),
                      dataIndex: 'ref_code',
                      width: 140,
                      render: (v) => v || '-',
                    },
                    {
                      title: t('app.kuaizhizao.quality.qms.broughtDocName'),
                      dataIndex: 'ref_name',
                      ellipsis: true,
                      render: (v) => v || '-',
                    },
                    {
                      title: t('common.status'),
                      dataIndex: 'status',
                      width: 100,
                      render: (v) => v || '-',
                    },
                  ]}
                />
              </Col>
            ) : null}
            <Col span={24}>
              <QmsReviewInputLinksField
                docIds={inputDocIds}
                auditIds={inputAuditIds}
                ncIds={inputNcIds}
                eightDIds={inputEightDIds}
                onChange={(links) => {
                  const split = splitReviewInputLinks(links);
                  setInputDocIds(split.docIds);
                  setInputAuditIds(split.auditIds);
                  setInputNcIds(split.ncIds);
                  setInputEightDIds(split.eightDIds);
                  for (const link of links) {
                    inputLinkCacheRef.current.set(`${link.ref_type}:${link.ref_id ?? ''}`, link);
                  }
                }}
              />
            </Col>
            <Col span={24}>
              <ProFormTextArea
                name="training_refs_text"
                label={t('app.kuaizhizao.quality.qms.trainingRefs')}
                tooltip={t('app.kuaizhizao.quality.qms.crossAppRefsHint')}
                fieldProps={{ rows: 2 }}
              />
            </Col>
            <Col span={24}>
              <ProFormTextArea
                name="calibration_refs_text"
                label={t('app.kuaizhizao.quality.qms.calibrationRefs')}
                tooltip={t('app.kuaizhizao.quality.qms.crossAppRefsHint')}
                fieldProps={{ rows: 2 }}
              />
            </Col>
          </Row>

          {editing?.id ? (
            <div style={{ marginTop: 16, marginBottom: 16 }}>
              <ManagementReviewResolutionsPanel
                reviewId={editing.id}
                canUpdate={canUpdate}
                canCreateCa={canCreateCa}
              />
            </div>
          ) : (
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 16, marginBottom: 16 }}
              title={t('app.kuaizhizao.quality.qms.resolutionSaveHint')}
            />
          )}

          <Row gutter={16}>
            <Col span={24}>
              <ProFormTextArea
                name="outputs_summary"
                label={t('app.kuaizhizao.quality.qms.outputsSummaryOptional')}
                fieldProps={{ rows: 2 }}
              />
            </Col>
            <CustomFieldsFormSection
              customFields={reviewFormCustomFields}
              customFieldValues={reviewFormCustomFieldValues}
              gridColumns={2}
              embedInParentRow
            />
            <Col span={24}>
              <ProFormTextArea name="remarks" label={t('common.remark')} fieldProps={{ rows: 2 }} />
            </Col>
            <Col span={24}>
              <DocumentAttachmentsField category="qms_management_review_attachments" />
            </Col>
          </Row>
        </FormModalTemplate>
      </ListPageTemplate>
    </PermissionGuard>
  );
};

export default ManagementReviewsPage;
