import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActionType,
  ProColumns,
  ProFormDateTimePicker,
  ProFormDependency,
  ProFormItem,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Col, Empty, Row, Alert } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import CodeField from '../../../../../components/code-field';
import { UniTable } from '../../../../../components/uni-table';
import { rowActionKind } from '../../../../../components/uni-action';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { FormModalTemplate, ListPageTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import PermissionGuard from '../../../../../components/permission/PermissionGuard';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { formatDateTimeBySiteSetting } from '../../../../../utils/format';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import { pickListSearchKeyword, pickSearchString } from '../../../../../utils/tableQueryKey';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import {
  qualityQmsApi,
  QmsInternalAudit,
  QmsInternalAuditAnnualPlan,
} from '../../../services/quality-qms';
import QmsFindingLinksField, { mergeFindingLinks, splitFindingLinks } from '../qms/QmsFindingLinksField';
import {
  parseEvidenceLinksText,
  stringifyEvidenceLinks,
  QMS_AUDIT_STATUS_OPTIONS,
} from '../qms/qmsMeta';
import QmsClauseSelect from '../qms/QmsClauseSelect';
import InternalAuditChecklistPanel from './InternalAuditChecklistPanel';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';

const RESOURCE = 'kuaizhizao:quality-management-internal-audits';
type PageZone = 'audits' | 'plans';

const InternalAuditsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const planActionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  const planFormRef = useRef<any>(null);
  const tableRowsRef = useRef<QmsInternalAudit[]>([]);
  const [zone, setZone] = useState<PageZone>('audits');
  const [open, setOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [editing, setEditing] = useState<QmsInternalAudit | null>(null);
  const [editingPlan, setEditingPlan] = useState<QmsInternalAuditAnnualPlan | null>(null);
  const [findingNcIds, setFindingNcIds] = useState<number[]>([]);
  const [finding8dIds, setFinding8dIds] = useState<number[]>([]);
  const findingLinkCacheRef = useRef(new Map<string, import('../../../services/quality-qms').QmsEvidenceLink>());
  const { canCreate, canUpdate, canDelete, canAction } = useResourcePermissions(RESOURCE);
  const canClose = !!canAction?.('close');

  const statusEnum = useMemo(
    () =>
      Object.fromEntries(QMS_AUDIT_STATUS_OPTIONS.map((o) => [o.value, { text: t(o.labelKey) }])),
    [t],
  );

  const { data: standardsEnvelope } = useQuery({
    queryKey: ['qms-standards'],
    queryFn: () => qualityQmsApi.standards.list({ limit: 200 }),
  });

  const { data: plansEnvelope, refetch: refetchPlans } = useQuery({
    queryKey: ['qms-internal-audit-annual-plans'],
    queryFn: () => qualityQmsApi.annualPlans.list({ limit: 200 }),
  });

  const standardValueEnum = useMemo(() => {
    const items = standardsEnvelope?.items ?? [];
    return Object.fromEntries(items.map((s) => [s.id, { text: s.code }]));
  }, [standardsEnvelope?.items]);

  const planOptions = useMemo(
    () =>
      (plansEnvelope?.items ?? []).map((p) => ({
        value: p.id,
        label: `${p.plan_year}${p.lead_auditor ? ` / ${p.lead_auditor}` : ''}`,
      })),
    [plansEnvelope?.items],
  );

  const openCreate = useCallback(() => {
    if (!(plansEnvelope?.items?.length)) {
      messageApi.warning(t('app.kuaizhizao.quality.qms.annualPlan.requiredFirst'));
      setZone('plans');
      return;
    }
    setEditing(null);
    setOpen(true);
    setTimeout(() => {
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        status: 'planned',
        annual_plan_id: plansEnvelope.items[0]?.id,
        training_refs_text: '[]',
        calibration_refs_text: '[]',
        attachments: [],
      });
      setFindingNcIds([]);
      setFinding8dIds([]);
    }, 0);
  }, [messageApi, plansEnvelope?.items, t]);

  useNewShortcut(() => {
    if (zone === 'audits' && canCreate) openCreate();
  });

  const columns: ProColumns<QmsInternalAudit>[] = useMemo(
    () =>
      alignProColumns(
        [
          {
            title: t('app.kuaizhizao.quality.qms.auditCode'),
            dataIndex: 'audit_code',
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
            title: t('app.kuaizhizao.quality.qms.annualPlan.year'),
            dataIndex: 'annual_plan_year',
            width: 88,
            minWidth: 88,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, row) => row.annual_plan_year ?? '-',
          },
          {
            title: t('app.kuaizhizao.quality.qms.applicableStandard'),
            dataIndex: 'standard_id',
            width: 120,
            minWidth: 120,
            uniTableKeepWidth: true,
            resizable: false,
            valueEnum: standardValueEnum,
            render: (_, row) =>
              (row.standard_id != null && standardValueEnum[row.standard_id]?.text) || '-',
          },
          {
            title: t('app.kuaizhizao.quality.qms.leadAuditor'),
            dataIndex: 'lead_auditor',
            width: 100,
            minWidth: 100,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
          },
          {
            title: t('app.kuaizhizao.quality.qms.plannedDate'),
            dataIndex: 'planned_date',
            width: 140,
            minWidth: 140,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, row) => formatDateTimeBySiteSetting(row.planned_date) || '-',
          },
          {
            title: t('app.kuaizhizao.quality.qms.openNcCount'),
            dataIndex: 'open_nc_count',
            width: 96,
            minWidth: 96,
            uniTableKeepWidth: true,
            resizable: false,
            hideInSearch: true,
            render: (_, row) => row.open_nc_count ?? 0,
          },
          {
            title: t('common.status'),
            key: 'lifecycle',
            dataIndex: 'status',
            fixed: 'right',
            valueEnum: statusEnum,
            render: (_, row) =>
              renderDocumentStatusTag(
                statusEnum[row.status]?.text || row.status || '-',
                row.status || undefined,
              ),
          },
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
                    const split = splitFindingLinks(row.finding_links);
                    setFindingNcIds(split.ncIds);
                    setFinding8dIds(split.eightDIds);
                    setTimeout(() => {
                      formRef.current?.setFieldsValue({
                        ...row,
                        training_refs_text: stringifyEvidenceLinks(row.training_refs),
                        calibration_refs_text: stringifyEvidenceLinks(row.calibration_refs),
                        attachments: mapAttachmentsToUploadList(row.attachments as any),
                      });
                    }, 0);
                  }}
                />
              ) : null,
              canDelete ? (
                <Button
                  key="delete"
                  {...rowActionKind('delete')}
                  onClick={async () => {
                    await qualityQmsApi.internalAudits.delete(row.id);
                    messageApi.success(t('common.deleteSuccess'));
                    actionRef.current?.reload();
                  }}
                />
              ) : null,
            ],
          },
        ],
        GLOBAL_DOC_LIST_FIELD_RANK,
      ),
    [canDelete, canUpdate, messageApi, standardValueEnum, statusEnum, t],
  );

  const planColumns: ProColumns<QmsInternalAuditAnnualPlan>[] = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.quality.qms.annualPlan.year'),
        dataIndex: 'plan_year',
        width: 100,
      },
      {
        title: t('app.kuaizhizao.quality.qms.annualPlan.coveredProcesses'),
        dataIndex: 'covered_processes',
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.quality.qms.annualPlan.months'),
        dataIndex: 'planned_months',
        width: 160,
        render: (_, row) => (row.planned_months || []).join('、') || '-',
      },
      {
        title: t('app.kuaizhizao.quality.qms.leadAuditor'),
        dataIndex: 'lead_auditor',
        width: 120,
      },
      {
        title: t('common.actions'),
        key: 'option',
        width: 120,
        render: (_, row) => [
          canUpdate ? (
            <Button
              key="edit"
              {...rowActionKind('update')}
              onClick={() => {
                setEditingPlan(row);
                setPlanOpen(true);
                setTimeout(() => planFormRef.current?.setFieldsValue(row), 0);
              }}
            />
          ) : null,
          canDelete ? (
            <Button
              key="delete"
              {...rowActionKind('delete')}
              onClick={async () => {
                await qualityQmsApi.annualPlans.delete(row.id);
                messageApi.success(t('common.deleteSuccess'));
                planActionRef.current?.reload();
                void refetchPlans();
              }}
            />
          ) : null,
        ],
      },
    ],
    [canDelete, canUpdate, messageApi, refetchPlans, t],
  );

  return (
    <PermissionGuard
      permission="kuaizhizao:quality-management-internal-audits:read"
      fallback={<Empty description={t('app.kuaizhizao.quality.qms.noPermission')} style={{ marginTop: 120 }} />}
    >
      <ListPageTemplate>
        {zone === 'audits' ? (
          <UniTable<QmsInternalAudit>
            viewTypes={['table', 'help']}
            helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.internalAudit)}
            headerTitle={t('app.kuaizhizao.menu.quality-management.internal-audits')}
            actionRef={actionRef}
            rowKey="id"
            columns={columns}
            showAdvancedSearch
            columnPersistenceId="apps.kuaizhizao.pages.quality-management.internal-audits-width-v5"
            skipFuzzyPinyinClientFilter
            params={{ zone }}
            beforeSearchButtons={
              <ThemedSegmented
                surfaceBackground
                size="medium"
                value={zone}
                onChange={(v) => setZone(v as PageZone)}
                options={[
                  { label: t('app.kuaizhizao.quality.qms.zone.audits'), value: 'audits' },
                  { label: t('app.kuaizhizao.quality.qms.zone.annualPlans'), value: 'plans' },
                ]}
              />
            }
            toolBarRender={() =>
              canCreate
                ? [
                    <Button key="add" type="primary" onClick={openCreate}>
                      {withSingleNewShortcutHint(t('app.kuaizhizao.quality.qms.createAudit'))}
                    </Button>,
                  ]
                : []
            }
            enableRowSelection={canDelete}
            showDeleteButton={canDelete}
            onTableDataChange={(rows) => {
              tableRowsRef.current = rows;
            }}
            onDelete={async (keys) => {
              await Promise.all(keys.map((key) => qualityQmsApi.internalAudits.delete(Number(key))));
              messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
              actionRef.current?.reload();
            }}
            request={async (params, _sort, _filter, searchFormValues) => {
              const pageSize = params.pageSize || 20;
              const skip = ((params.current || 1) - 1) * pageSize;
              const standardIdRaw = pickSearchString(searchFormValues, 'standard_id');
              const res = await qualityQmsApi.internalAudits.list({
                skip,
                limit: pageSize,
                keyword: pickListSearchKeyword(searchFormValues),
                status: pickSearchString(searchFormValues, 'status'),
                standard_id:
                  standardIdRaw != null && Number.isFinite(Number(standardIdRaw))
                    ? Number(standardIdRaw)
                    : undefined,
              });
              return { success: true, data: res.items || [], total: res.total || 0 };
            }}
          />
        ) : (
          <UniTable<QmsInternalAuditAnnualPlan>
            headerTitle={t('app.kuaizhizao.menu.quality-management.internal-audits')}
            actionRef={planActionRef}
            rowKey="id"
            columns={planColumns}
            columnPersistenceId="apps.kuaizhizao.pages.quality-management.internal-audit-plans-width-v1"
            params={{ zone }}
            beforeSearchButtons={
              <ThemedSegmented
                surfaceBackground
                size="medium"
                value={zone}
                onChange={(v) => setZone(v as PageZone)}
                options={[
                  { label: t('app.kuaizhizao.quality.qms.zone.audits'), value: 'audits' },
                  { label: t('app.kuaizhizao.quality.qms.zone.annualPlans'), value: 'plans' },
                ]}
              />
            }
            toolBarRender={() =>
              canCreate
                ? [
                    <Button
                      key="add-plan"
                      type="primary"
                      onClick={() => {
                        setEditingPlan(null);
                        setPlanOpen(true);
                        setTimeout(() => {
                          planFormRef.current?.resetFields();
                          planFormRef.current?.setFieldsValue({
                            plan_year: new Date().getFullYear(),
                          });
                        }, 0);
                      }}
                    >
                      {t('app.kuaizhizao.quality.qms.annualPlan.create')}
                    </Button>,
                  ]
                : []
            }
            request={async (params) => {
              const pageSize = params.pageSize || 20;
              const skip = ((params.current || 1) - 1) * pageSize;
              const res = await qualityQmsApi.annualPlans.list({ skip, limit: pageSize });
              return { success: true, data: res.items || [], total: res.total || 0 };
            }}
          />
        )}

        <FormModalTemplate
          title={
            editing
              ? t('app.kuaizhizao.quality.qms.editAudit')
              : t('app.kuaizhizao.quality.qms.createAudit')
          }
          open={open}
          width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
          grid={false}
          formRef={formRef}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
          onFinish={async (values) => {
            try {
              if (values.status === 'closed' && (editing?.open_nc_count || 0) > 0) {
                messageApi.error(
                  t('app.kuaizhizao.quality.qms.messages.auditCloseBlocked', {
                    count: editing?.open_nc_count,
                  }),
                );
                return false;
              }
              if (values.status === 'closed' && !canClose && !canUpdate) {
                messageApi.error(t('common.noPermission'));
                return false;
              }
              const payload = {
                ...values,
                finding_links: mergeFindingLinks(findingNcIds, finding8dIds, findingLinkCacheRef.current),
                training_refs: parseEvidenceLinksText(values.training_refs_text),
                calibration_refs: parseEvidenceLinksText(values.calibration_refs_text),
                attachments: normalizeDocumentAttachments(values.attachments),
              };
              delete (payload as any).training_refs_text;
              delete (payload as any).calibration_refs_text;
              delete (payload as any).checklist;
              delete (payload as any).findings;
              if (editing?.id) {
                await qualityQmsApi.internalAudits.update(editing.id, payload);
              } else {
                await qualityQmsApi.internalAudits.create(payload);
              }
              messageApi.success(t('common.saveSuccess'));
              setOpen(false);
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
                name="audit_code"
                label={t('app.kuaizhizao.quality.qms.auditCode')}
                pageCode="kuaizhizao-quality-internal-audit"
                documentId={editing?.id}
              />
            </Col>
            <Col span={8}>
              <ProFormText name="title" label={t('app.kuaizhizao.quality.qms.title')} rules={[{ required: true }]} />
            </Col>
            <Col span={8}>
              <ProFormSelect
                name="annual_plan_id"
                label={t('app.kuaizhizao.quality.qms.annualPlan.label')}
                options={planOptions}
                rules={[{ required: true, message: t('app.kuaizhizao.quality.qms.annualPlan.required') }]}
              />
            </Col>
            <Col span={8}>
              <ProFormSelect
                name="status"
                label={t('common.status')}
                options={QMS_AUDIT_STATUS_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
                rules={[{ required: true }]}
              />
            </Col>
            <Col span={8}>
              <ProFormText name="audit_scope" label={t('app.kuaizhizao.quality.qms.auditScope')} />
            </Col>
            <Col span={8}>
              <ProFormSelect
                name="standard_id"
                label={t('app.kuaizhizao.quality.qms.auditStandard')}
                options={(standardsEnvelope?.items ?? []).map((s) => ({
                  value: s.id,
                  label: `${s.code} ${s.name}`,
                }))}
              />
            </Col>
            <Col span={16}>
              <ProFormDependency name={['standard_id']}>
                {({ standard_id }) => (
                  <ProFormItem name="clause_ids" label={t('app.kuaizhizao.quality.qms.clauseLabel')}>
                    <QmsClauseSelect
                      standardId={standard_id as number | undefined}
                      multiple
                      disabled={!standard_id}
                    />
                  </ProFormItem>
                )}
              </ProFormDependency>
            </Col>
            <Col span={8}>
              <ProFormText name="lead_auditor" label={t('app.kuaizhizao.quality.qms.leadAuditor')} />
            </Col>
            <Col span={8}>
              <ProFormDateTimePicker name="planned_date" label={t('app.kuaizhizao.quality.qms.plannedDate')} />
            </Col>
            <Col span={8}>
              <ProFormDateTimePicker name="completed_date" label={t('app.kuaizhizao.quality.qms.completedDate')} />
            </Col>
            <Col span={24}>
              <ProFormTextArea name="audit_team" label={t('app.kuaizhizao.quality.qms.auditTeam')} fieldProps={{ rows: 2 }} />
            </Col>
            {editing?.checklist || editing?.findings ? (
              <Col span={24}>
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 8 }}
                  title={t('app.kuaizhizao.quality.qms.checklist.legacyReadonly')}
                />
                {editing.checklist ? (
                  <ProFormTextArea
                    name="checklist"
                    label={t('app.kuaizhizao.quality.qms.checklist')}
                    fieldProps={{ rows: 2, readOnly: true }}
                  />
                ) : null}
                {editing.findings ? (
                  <ProFormTextArea
                    name="findings"
                    label={t('app.kuaizhizao.quality.qms.findings')}
                    fieldProps={{ rows: 2, readOnly: true }}
                  />
                ) : null}
              </Col>
            ) : null}
            {editing?.id ? (
              <Col span={24}>
                <ProFormDependency name={['standard_id', 'status']}>
                  {({ standard_id, status }) => (
                    <InternalAuditChecklistPanel
                      auditId={editing.id}
                      standardId={standard_id}
                      canUpdate={canUpdate}
                      readOnly={status === 'closed'}
                      onChanged={() => actionRef.current?.reload()}
                    />
                  )}
                </ProFormDependency>
              </Col>
            ) : (
              <Col span={24}>
                <Alert
                  type="info"
                  showIcon
                  title={t('app.kuaizhizao.quality.qms.checklist.saveFirst')}
                />
              </Col>
            )}
            <Col span={24}>
              <ProFormTextArea name="conclusion" label={t('app.kuaizhizao.quality.qms.conclusion')} fieldProps={{ rows: 2 }} />
            </Col>
            <Col span={24}>
              <QmsFindingLinksField
                ncIds={findingNcIds}
                eightDIds={finding8dIds}
                onChange={(links) => {
                  const split = splitFindingLinks(links);
                  setFindingNcIds(split.ncIds);
                  setFinding8dIds(split.eightDIds);
                  for (const link of links) {
                    findingLinkCacheRef.current.set(`${link.ref_type}:${link.ref_id}`, link);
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
            <Col span={24}>
              <ProFormTextArea name="remarks" label={t('common.remark')} fieldProps={{ rows: 2 }} />
            </Col>
            <Col span={24}>
              <DocumentAttachmentsField category="qms_internal_audit_attachments" />
            </Col>
          </Row>
        </FormModalTemplate>

        <FormModalTemplate
          title={
            editingPlan
              ? t('app.kuaizhizao.quality.qms.annualPlan.edit')
              : t('app.kuaizhizao.quality.qms.annualPlan.create')
          }
          open={planOpen}
          width={MODAL_CONFIG.STANDARD_WIDTH}
          grid
          formRef={planFormRef}
          onClose={() => {
            setPlanOpen(false);
            setEditingPlan(null);
          }}
          onFinish={async (values) => {
            try {
              const payload = {
                ...values,
                planned_months: (values.planned_months || []).map((m: string | number) => Number(m)),
              };
              if (editingPlan?.id) {
                await qualityQmsApi.annualPlans.update(editingPlan.id, payload);
              } else {
                await qualityQmsApi.annualPlans.create(payload);
              }
              messageApi.success(t('common.saveSuccess'));
              setPlanOpen(false);
              planActionRef.current?.reload();
              void refetchPlans();
              return true;
            } catch (e: any) {
              messageApi.error(e?.message || t('common.saveFailed'));
              return false;
            }
          }}
        >
          <ProFormSelect
            name="plan_year"
            label={t('app.kuaizhizao.quality.qms.annualPlan.year')}
            options={Array.from({ length: 8 }).map((_, i) => {
              const year = new Date().getFullYear() - 2 + i;
              return { value: year, label: String(year) };
            })}
            rules={[{ required: true }]}
            disabled={!!editingPlan}
            colProps={{ span: 12 }}
          />
          <ProFormText
            name="lead_auditor"
            label={t('app.kuaizhizao.quality.qms.leadAuditor')}
            colProps={{ span: 12 }}
          />
          <ProFormSelect
            name="planned_months"
            label={t('app.kuaizhizao.quality.qms.annualPlan.months')}
            mode="multiple"
            options={Array.from({ length: 12 }).map((_, i) => ({
              value: i + 1,
              label: t('app.kuaizhizao.quality.qms.annualPlan.monthN', { n: i + 1 }),
            }))}
            colProps={{ span: 24 }}
          />
          <ProFormTextArea
            name="covered_processes"
            label={t('app.kuaizhizao.quality.qms.annualPlan.coveredProcesses')}
            fieldProps={{ rows: 3 }}
            colProps={{ span: 24 }}
          />
          <ProFormTextArea
            name="remarks"
            label={t('common.remark')}
            fieldProps={{ rows: 2 }}
            colProps={{ span: 24 }}
          />
        </FormModalTemplate>
      </ListPageTemplate>
    </PermissionGuard>
  );
};

export default InternalAuditsPage;
