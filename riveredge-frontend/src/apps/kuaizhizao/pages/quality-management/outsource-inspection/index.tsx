/**
 * 委外检验列表（OSQC）
 * 以委外收货为来源取单；交互对齐出货检验取单模式。
 */
import { rowActionKind } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionType,
  ProColumns,
  ProDescriptionsItemProps,
  ProForm,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined, EyeOutlined, PlusOutlined, RollbackOutlined } from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UniTable } from '../../../../../components/uni-table';
import {
  UniPullQueryModal,
  filterByPullScope,
  paginatePullRows,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import {
  buildInspectorNameColumn,
  buildQualityInspectionListCodeColumn,
  buildQualityInspectionListKindColumn,
  buildQualityInspectionListMaterialColumn,
  buildQualityInspectionListMaterialHiddenColumns,
  buildQualityInspectionListNotesColumn,
  buildQualityInspectionListQuantityResultColumns,
  buildQualityInspectionPartnerStackedColumn,
  renderQualityInspectionPartyField,
} from '../components/qualityTableColumns';
import {
  buildQualityInspectionDetailCodeColumn,
  buildQualityInspectionDetailMaterialColumns,
  buildQualityInspectionDetailNotesColumn,
  buildQualityInspectionDetailPeopleColumns,
  buildQualityInspectionDetailQuantityStatusColumns,
} from '../components/qualityDetailColumns';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
  MODAL_CONFIG,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import {
  OUTSOURCE_INSPECTION_LIST_PATH,
  outsourceInspectionConductPath,
} from './outsourceInspectionPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { formatApiErrorDetail } from '../../../../../services/api';
import { qualityApi } from '../../../services/quality-execution';
import InspectionTemplateConductFields from '../components/InspectionTemplateConductFields';
import { InspectionConductInfoCard } from '../components/InspectionConductInfoCard';
import { QualityInspectionDetailDrawer } from '../components/QualityInspectionDetailDrawer';
import {
  buildConductStepResultDefaults,
  getInspectionTemplateSource,
  hasInspectionPlanSteps,
  pickInspectionConductExtras,
} from '../components/inspectionTemplateUtils';
import {
  InspectionConductQuantityFields,
  normalizeInspectionConductPayload,
} from '../../../../../components/quantity-with-unit/inspectionConductQuantities';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useQualityStageCreateEnabled } from '../components/QualityMasterDataHint';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import PermissionGuard from '../../../../../components/permission/PermissionGuard';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { UniAuditBatchMenuButton, createUniAuditBatchHandlers } from '../../../../../components/uni-batch';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { qualityInspectionRowGates } from '../../../../../hooks/useDocumentCapabilities';
import {
  filterDeletableQualityInspectionRecords,
  filterRevokeConductQualityInspectionRecords,
} from '../components/qualityRevokeConduct';
import {
  buildQualityInspectionDocStatusValueEnum,
  buildQualityInspectionQualityStatusValueEnum,
  normalizeQualityInspectionListResponse,
  QUALITY_INSPECTION_PINNED_STATUS_FIELD,
  resolveQualityInspectionListParams,
} from '../../../utils/qualityInspectionListCore';
import {
  getQualityInspectionResultValueEnum,
  getQualityQualityStatusValueEnum,
  qualityInspectionUniAuditProps,
  renderQualityDocStatusTag,
  renderQualityQualityStatusTag,
} from '../components/qualityMeta';
import { renderQualityInspectionPlanSummary } from '../components/QualityInspectionDetailSupplement';
import type { QualityPullCandidateBase } from '../components/qualityPullQueryColumns';

type OutsourceInspectionRow = Record<string, any>;

type ReceiptPullCandidate = QualityPullCandidateBase & {
  code?: string;
  outsource_work_order_code?: string;
  supplier_name?: string;
  material_code?: string;
  material_name?: string;
  quantity?: number;
  can_pull?: boolean;
};

const RESOURCE = 'kuaizhizao:quality-management-outsource-inspection';

const OutsourceInspectionPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const conductRouteMatch = location.pathname.match(/\/outsource-inspection\/(\d+)\/conduct$/);
  const conductRouteId = conductRouteMatch ? Number(conductRouteMatch[1]) : null;
  const isConductPage =
    conductRouteId != null && Number.isFinite(conductRouteId) && conductRouteId > 0;
  const isFormPage = isConductPage;
  const leaveOutsourceConductPage = useLeaveFormTab(OUTSOURCE_INSPECTION_LIST_PATH);
  const conductFormInitRef = useRef<string | null>(null);
  const [conductFormLoading, setConductFormLoading] = useState(false);
  const conductFormRef = useRef<any>(null);
  const { message } = App.useApp();
  const actionRef = useRef<ActionType>();
  const tableRowsRef = useRef<OutsourceInspectionRow[]>([]);
  const pullCloseRef = useRef<(() => void) | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRow, setDetailRow] = useState<OutsourceInspectionRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [conductRow, setConductRow] = useState<OutsourceInspectionRow | null>(null);
  const [conductSubmitting, setConductSubmitting] = useState(false);
  useSubmitShortcut(() => {
    void conductFormRef.current?.submit?.();
  }, isFormPage);

  const osqcPerms = useResourcePermissions(RESOURCE);
  const { canRead, canCreate, canDelete, canUpdate } = osqcPerms;
  const { enabled: stageEnabled } = useQualityStageCreateEnabled('osqc');
  const osqcAuditEnabled = useAuditRequired('outsource_inspection', false);
  const selectedRecordsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is OutsourceInspectionRow => row != null),
    [selectedRowKeys],
  );
  const osqcAuditBatchHandlers = useMemo(
    () => createUniAuditBatchHandlers('outsource_inspection'),
    [],
  );

  const reload = useCallback(() => actionRef.current?.reload?.(), []);

  const executeBatchRevokeConduct = useCallback(async () => {
    const targets = filterRevokeConductQualityInspectionRecords(selectedRecordsForBatch);
    if (!targets.length) {
      message.warning(t('app.kuaizhizao.quality.common.messages.revokeConductBatchEmpty'));
      return;
    }
    try {
      for (const row of targets) {
        await qualityApi.outsourceInspection.revokeConduct(row.id);
      }
      message.success(
        t('app.kuaizhizao.quality.common.messages.revokeConductBatchSuccess', {
          count: targets.length,
        }),
      );
      setSelectedRowKeys([]);
      reload();
    } catch (e: any) {
      message.error(e?.message || t('app.kuaizhizao.quality.common.messages.revokeConductFailed'));
    }
  }, [message, reload, selectedRecordsForBatch, t]);

  const executeRevokeConduct = useCallback(
    async (row: OutsourceInspectionRow) => {
      try {
        await qualityApi.outsourceInspection.revokeConduct(row.id);
        message.success(t('app.kuaizhizao.quality.common.messages.revokeConductSuccess'));
        if (detailRow?.id != null && String(detailRow.id) === String(row.id)) {
          const detail = await qualityApi.outsourceInspection.get(row.id);
          setDetailRow(detail as OutsourceInspectionRow);
        }
        reload();
      } catch (e: any) {
        message.error(e?.message || t('app.kuaizhizao.quality.common.messages.revokeConductFailed'));
      }
    },
    [detailRow?.id, message, reload, t],
  );

  const openDetail = useCallback(
    async (row: OutsourceInspectionRow) => {
      setDetailOpen(true);
      setDetailLoading(true);
      try {
        const detail = await qualityApi.outsourceInspection.get(row.id);
        setDetailRow(detail as OutsourceInspectionRow);
      } catch (e: any) {
        message.error(e?.message || t('common.loadFailed'));
        setDetailOpen(false);
      } finally {
        setDetailLoading(false);
      }
    },
    [message, t],
  );

  const refreshDetailIfOpen = useCallback(async () => {
    if (detailRow?.id == null) return;
    try {
      const detail = await qualityApi.outsourceInspection.get(detailRow.id);
      setDetailRow(detail as OutsourceInspectionRow);
    } catch {
      /* keep current */
    }
  }, [detailRow?.id]);

  const handleConductNavigate = useCallback(
    (row: OutsourceInspectionRow) => {
      const id = row.id != null ? Number(row.id) : NaN;
      if (!Number.isFinite(id) || id <= 0) return;
      navigate(outsourceInspectionConductPath(id));
    },
    [navigate],
  );

  const fillOutsourceConductForm = useCallback((row: OutsourceInspectionRow) => {
    const templateSource = getInspectionTemplateSource(row);
    conductFormRef.current?.resetFields();
    conductFormRef.current?.setFieldsValue({
      quality_status: '合格',
      inspection_result: '合格',
      qualified_quantity: row.inspection_quantity,
      unqualified_quantity: 0,
      ...(hasInspectionPlanSteps(row) ? buildConductStepResultDefaults(templateSource) : {}),
    });
  }, []);

  useEffect(() => {
    if (!isConductPage || conductRouteId == null) {
      conductFormInitRef.current = null;
      if (!isConductPage) {
        setConductRow(null);
      }
      return;
    }
    const initKey = `conduct-${conductRouteId}`;
    if (conductFormInitRef.current === initKey) return;
    conductFormInitRef.current = initKey;
    setConductFormLoading(true);
    void (async () => {
      try {
        const row = (await qualityApi.outsourceInspection.get(conductRouteId)) as OutsourceInspectionRow;
        const gates = qualityInspectionRowGates(row, osqcPerms, osqcPerms, t);
        if (!gates.conduct.allowed) {
          message.error(
            gates.conduct.title || t('app.kuaizhizao.quality.common.messages.inspectFailed'),
          );
          leaveOutsourceConductPage();
          return;
        }
        setConductRow(row);
        fillOutsourceConductForm(row);
      } catch (error: unknown) {
        message.error(getApiErrorMessage(error, t('common.loadFailed')));
        leaveOutsourceConductPage();
      } finally {
        setConductFormLoading(false);
      }
    })();
  }, [
    conductRouteId,
    fillOutsourceConductForm,
    isConductPage,
    leaveOutsourceConductPage,
    message,
    osqcPerms,
    t,
  ]);

  const isPullSelectable = useCallback((row: ReceiptPullCandidate) => row.can_pull !== false, []);

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromReceiptQuery = useUniPullQuery<ReceiptPullCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const res = await qualityApi.outsourceInspection.listReceiptPullCandidates({
          skip: 0,
          limit: 100,
          keyword: keyword.trim() || undefined,
        });
        const rows = ((res as any)?.data || (res as any)?.items || []) as ReceiptPullCandidate[];
        const filtered = filterByPullScope(rows, scope, isPullSelectable);
        return paginatePullRows(filtered, page, pageSize);
      } catch (e: any) {
        message.error(e?.message || t('common.loadFailed'));
        return { data: [], total: 0 };
      }
    },
    isRowDisabled: (row) => !isPullSelectable(row),
    onConfirm: async (_keys, rows) => {
      const selectable = rows.filter(isPullSelectable);
      if (!selectable.length) {
        message.warning(
          t('app.kuaizhizao.quality.pullQuery.noSelectable', { defaultValue: '没有可拉取的单据' }),
        );
        return;
      }
      let created = 0;
      for (const row of selectable) {
        const res = await qualityApi.outsourceInspection.createFromReceipt(row.id);
        const list = Array.isArray(res) ? res : (res as any)?.data ?? [];
        created += Array.isArray(list) ? list.length : 1;
      }
      message.success(
        t('app.kuaizhizao.quality.pullQuery.createdCount', {
          count: created,
          defaultValue: `已创建 ${created} 张检验单`,
        }),
      );
      pullCloseRef.current?.();
      reload();
    },
  });
  pullCloseRef.current = pullFromReceiptQuery.closeModal;

  const receiptPullColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.quality.pullQuery.receiptCode', { defaultValue: '收货单号' }),
        dataIndex: 'code',
      },
      {
        title: t('app.kuaizhizao.quality.common.workOrder', { defaultValue: '委外工单' }),
        dataIndex: 'outsource_work_order_code',
      },
      {
        title: t('app.kuaizhizao.quality.common.supplier', { defaultValue: '供应商' }),
        dataIndex: 'supplier_name',
      },
      {
        title: t('app.kuaizhizao.quality.common.material', { defaultValue: '物料' }),
        dataIndex: 'material_code',
        render: (_: unknown, r: ReceiptPullCandidate) =>
          `${r.material_code || ''} ${r.material_name || ''}`.trim(),
      },
      {
        title: t('app.kuaizhizao.quality.common.quantity', { defaultValue: '数量' }),
        dataIndex: 'quantity',
      },
    ],
    [t],
  );

  const auditCol = useMemo(
    () => createListAuditPhaseColumn<OutsourceInspectionRow>({ t, auditEnabled: true }),
    [t],
  );

  const detailBaseColumns: ProDescriptionsItemProps<OutsourceInspectionRow>[] = useMemo(
    () => [
      buildQualityInspectionDetailCodeColumn<OutsourceInspectionRow>(t),
      {
        title: t('app.kuaizhizao.quality.common.columns.inspectionKind'),
        key: 'inspection_plan_summary',
        render: (_, row) => renderQualityInspectionPlanSummary(row as Record<string, unknown>, t),
      },
      {
        title: t('app.kuaizhizao.quality.pullQuery.receiptCode', { defaultValue: '收货单号' }),
        dataIndex: 'outsource_receipt_code',
      },
      {
        title: t('app.kuaizhizao.quality.common.supplier', { defaultValue: '供应商' }),
        dataIndex: 'supplier_name',
        render: (_, row) =>
          renderQualityInspectionPartyField(row.supplier_name, {
            resource: RESOURCE,
            fieldName: 'supplier_name',
          }),
      },
      ...buildQualityInspectionDetailMaterialColumns<OutsourceInspectionRow>(t),
      ...buildQualityInspectionDetailQuantityStatusColumns<OutsourceInspectionRow>(t),
      ...buildQualityInspectionDetailPeopleColumns<OutsourceInspectionRow>(t),
      buildQualityInspectionDetailNotesColumn<OutsourceInspectionRow>(t),
    ],
    [t],
  );

  const columns = useMemo(() => {
    const cols: ProColumns<OutsourceInspectionRow>[] = [
      buildQualityInspectionListCodeColumn(t),
      buildQualityInspectionListKindColumn(t),
      buildQualityInspectionPartnerStackedColumn(
        t('app.kuaizhizao.quality.common.supplier', { defaultValue: '供应商' }),
        ['supplier_name'],
        ['outsource_receipt_code'],
        { partyFieldPermission: { resource: RESOURCE, fieldName: 'supplier_name' } },
      ),
      buildQualityInspectionListMaterialColumn(t),
      ...buildQualityInspectionListMaterialHiddenColumns(t),
      ...buildQualityInspectionListQuantityResultColumns(t),
      buildInspectorNameColumn(
        t('app.kuaizhizao.quality.common.inspector', { defaultValue: '检验员' }),
      ),
      auditCol,
      {
        ...QUALITY_INSPECTION_PINNED_STATUS_FIELD,
        title: t('app.kuaizhizao.quality.common.docStatus', { defaultValue: '单据状态' }),
        dataIndex: 'status',
        valueEnum: buildQualityInspectionDocStatusValueEnum(t),
        render: (_, row) => renderQualityDocStatusTag(t, row.status),
      },
      {
        title: t('app.kuaizhizao.quality.common.qualityStatus', { defaultValue: '质量状态' }),
        dataIndex: 'quality_status',
        valueEnum: buildQualityInspectionQualityStatusValueEnum(t),
        search: false,
        render: (_, row) => renderQualityQualityStatusTag(t, row.quality_status),
      },
      buildQualityInspectionListNotesColumn(t),
      ...buildDocumentAuditColumns(t),
      {
        title: t('common.action'),
        valueType: 'option',
        key: 'option',
        fixed: 'right',
        render: (_, row) => {
          const gates = qualityInspectionRowGates(row, osqcPerms, osqcPerms, t);
          const actions: React.ReactNode[] = [
            <Button
              key="view"
              {...rowActionKind('read')}
              type="link"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => openDetail(row)}
            >
              {t('common.detail')}
            </Button>,
          ];
          if (gates.conduct.allowed) {
            actions.push(
              <Button
                key="conduct"
                {...rowActionKind('execute')}
                type="link"
                size="small"
                disabled={gates.conduct.disabled}
                title={gates.conduct.title}
                onClick={() => handleConductNavigate(row)}
              >
                {t('app.kuaizhizao.quality.common.conduct', { defaultValue: '检验' })}
              </Button>,
            );
          }
          actions.push(
            <UniWorkflowActions
              {...rowActionKind('skip')}
              key="wf"
              record={row}
              {...qualityInspectionUniAuditProps({
                entityType: 'outsource_inspection',
                resourcePrefix: RESOURCE,
                entityName: t('app.kuaizhizao.quality.common.entity.outsourceInspection', {
                  defaultValue: '委外检验单',
                }),
                onSuccess: () => {
                  reload();
                  void refreshDetailIfOpen();
                },
              })}
            />,
          );
          if (gates.revokeConduct.allowed) {
            actions.push(
              <ActionConfirmPopconfirm
                key="revoke-conduct"
                title={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmTitle')}
                description={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmContent', {
                  code: row.inspection_code || row.id,
                })}
                onConfirm={() => executeRevokeConduct(row)}
              >
                <Button
                  {...rowActionKind('update')}
                  type="link"
                  size="small"
                  icon={<RollbackOutlined />}
                  disabled={gates.revokeConduct.disabled}
                  title={gates.revokeConduct.title}
                  onClick={(e) => e.stopPropagation()}
                >
                  {t('app.kuaizhizao.quality.common.actions.revokeConduct')}
                </Button>
              </ActionConfirmPopconfirm>,
            );
          }
          return <Space size={0}>{actions}</Space>;
        },
      },
    ];
    return alignProColumns(cols, SALES_DOC_LIST_FIELD_RANK);
  }, [
    t,
    auditCol,
    handleConductNavigate,
    openDetail,
    osqcPerms,
    executeRevokeConduct,
    reload,
    refreshDetailIfOpen,
  ]);

  const handleConductSubmit = useCallback(
    async (values: Record<string, any>) => {
      if (!conductRow?.id) return;
      setConductSubmitting(true);
      try {
        const normalized = await normalizeInspectionConductPayload(values, {
          materialId: conductRow.material_id,
          materialUnit: conductRow.material_unit,
          scenario: 'purchase',
        });
        const extras = pickInspectionConductExtras(values);
        await qualityApi.outsourceInspection.conduct(conductRow.id, {
          ...normalized,
          ...extras,
          inspection_result: values.inspection_result || values.quality_status,
          quality_status: values.quality_status,
        });
        message.success(t('common.success'));
        conductFormRef.current?.resetFields();
        reload();
        leaveOutsourceConductPage();
      } catch (error: unknown) {
        const err = error as { message?: string; response?: { data?: { detail?: unknown } } };
        message.error(
          formatApiErrorDetail(err?.response?.data?.detail) ||
            err?.message ||
            t('app.kuaizhizao.quality.common.messages.inspectFailed'),
        );
        throw error;
      } finally {
        setConductSubmitting(false);
      }
    },
    [conductRow, leaveOutsourceConductPage, message, reload, t],
  );

  if (!canRead) {
    return (
      <ListPageTemplate>
        <PermissionGuard resource={RESOURCE} action="read" />
      </ListPageTemplate>
    );
  }

  const pullLabel = t('app.kuaizhizao.quality.outsource.pullFromReceipt', {
    defaultValue: '从委外收货取单',
  });

  const conductTemplateSource = conductRow ? getInspectionTemplateSource(conductRow) : null;

  const outsourceConductFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveOutsourceConductPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {conductRow?.inspection_code
            ? t('app.kuaizhizao.quality.outsource.modal.conductTitle', {
                code: conductRow.inspection_code,
              })
            : t('app.kuaizhizao.quality.common.conduct', { defaultValue: '执行检验' })}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveOutsourceConductPage}
        onSaveDraft={() => void conductFormRef.current?.submit?.()}
        onPrimarySubmit={() => void conductFormRef.current?.submit?.()}
        isCreatePage={false}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={conductSubmitting}
        primarySubmitLabel={t('app.kuaizhizao.quality.common.conduct', { defaultValue: '检验' })}
        canSubmitAfterSave
      />
    </>
  );

  const renderOutsourceConductFormFields = () =>
    conductRow ? (
      <>
        <InspectionConductInfoCard inspection={conductRow as Record<string, unknown>} />
        <InspectionConductQuantityFields
          t={t}
          scenario="purchase"
          materialId={conductRow.material_id}
          materialUnit={conductRow.material_unit}
          inspectionQuantity={Number(conductRow.inspection_quantity || 0)}
          inspection={conductRow}
        />
        <ProFormSelect
          name="quality_status"
          label={t('app.kuaizhizao.quality.common.qualityStatus', { defaultValue: '质量状态' })}
          valueEnum={getQualityQualityStatusValueEnum(t)}
          rules={[{ required: true }]}
        />
        <ProFormSelect
          name="inspection_result"
          label={t('app.kuaizhizao.quality.common.inspectionResult', { defaultValue: '检验结果' })}
          valueEnum={getQualityInspectionResultValueEnum(t)}
          rules={[{ required: true }]}
        />
        {hasInspectionPlanSteps(conductRow) ? (
          <InspectionTemplateConductFields templateSource={conductTemplateSource} />
        ) : null}
        <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 2 }} />
      </>
    ) : null;

  if (isConductPage) {
    return (
      <DocumentFormPageLayout
        header={outsourceConductFormPageHeader}
        style={{
          maxWidth: MODAL_CONFIG.LARGE_WIDTH,
          margin: '0 auto',
          width: '100%',
        }}
      >
        <Spin spinning={conductFormLoading || conductSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={conductFormRef}
              layout="vertical"
              submitter={false}
              onFinish={handleConductSubmit}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                message.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              {renderOutsourceConductFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <ListPageTemplate>
      <UniTable<OutsourceInspectionRow>
        actionRef={actionRef}
        columns={columns}
        rowKey="id"
        columnPersistenceId="kuaizhizao-outsource-inspection-v2"
        permissionResource={RESOURCE}
        enableRowSelection
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        showAdvancedSearch
        pinnedTabsField={QUALITY_INSPECTION_PINNED_STATUS_FIELD}
        skipFuzzyPinyinClientFilter
        showCreateButton={false}
        toolBarActionsBeforeCreate={
          canCreate && stageEnabled
            ? [
                <Button
                  key="pull"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => pullFromReceiptQuery.openModal()}
                >
                  {withSingleNewShortcutHint(pullLabel)}
                </Button>,
              ]
            : []
        }
        showDeleteButton={!!canDelete}
        deleteButtonText={t('common.delete')}
        onDelete={async () => {
          try {
            const deletable = filterDeletableQualityInspectionRecords(selectedRecordsForBatch);
            if (!deletable.length) {
              message.warning(t('app.kuaizhizao.quality.common.messages.deleteBatchEmpty'));
              return;
            }
            for (const row of deletable) {
              await qualityApi.outsourceInspection.delete(row.id);
            }
            message.success(
              t('app.kuaizhizao.quality.common.messages.deleteSuccess', { count: deletable.length }),
            );
            setSelectedRowKeys([]);
            if (detailRow?.id != null && deletable.some((r) => String(r.id) === String(detailRow.id))) {
              setDetailOpen(false);
              setDetailRow(null);
            }
            reload();
          } catch (e: any) {
            message.error(e?.message || t('common.deleteFailed'));
          }
        }}
        deleteConfirmTitle={(count) =>
          t('app.kuaizhizao.quality.outsource.messages.deleteConfirm', { count })
        }
        toolBarActionsAfterDelete={[
          ...(canUpdate
            ? [
                <ActionConfirmPopconfirm
                  key="revoke-conduct-batch"
                  title={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmTitle')}
                  description={t('app.kuaizhizao.quality.common.messages.revokeConductBatchConfirm', {
                    count: filterRevokeConductQualityInspectionRecords(selectedRecordsForBatch)
                      .length,
                  })}
                  onConfirm={() => executeBatchRevokeConduct()}
                >
                  <Button icon={<RollbackOutlined />} onClick={(e) => e.stopPropagation()}>
                    {t('app.kuaizhizao.quality.common.actions.revokeConduct')}
                  </Button>
                </ActionConfirmPopconfirm>,
              ]
            : []),
          <UniAuditBatchMenuButton
            key="outsource-inspection-batch-menu"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedRecordsForBatch}
            auditEnabled={osqcAuditEnabled}
            permGates={osqcPerms}
            handlers={osqcAuditBatchHandlers}
            auditEntity={{
              entityType: 'outsource_inspection',
              entityName: t('app.kuaizhizao.menu.quality-management.outsource-inspection'),
            }}
            onSuccess={() => {
              setSelectedRowKeys([]);
              reload();
            }}
            toolBarButtonSize="middle"
          />,
        ]}
        request={async (params, sort) => {
          const q = resolveQualityInspectionListParams(params, sort);
          const res = await qualityApi.outsourceInspection.list(q);
          return normalizeQualityInspectionListResponse(res);
        }}
        onRow={(row) => ({
          onDoubleClick: () => openDetail(row),
        })}
      />

      <UniPullQueryModal<ReceiptPullCandidate>
        open={pullFromReceiptQuery.open}
        title={t('app.kuaizhizao.quality.outsource.pullFromReceipt', {
          defaultValue: '从委外收货取单',
        })}
        onCancel={pullFromReceiptQuery.closeModal}
        onOk={pullFromReceiptQuery.handleConfirm}
        rowKey="id"
        columns={receiptPullColumns}
        dataSource={pullFromReceiptQuery.dataSource}
        loading={pullFromReceiptQuery.loading}
        confirmLoading={pullFromReceiptQuery.confirmLoading}
        selectionType={pullFromReceiptQuery.selectionType}
        selectedRowKeys={pullFromReceiptQuery.selectedRowKeys}
        selectedRows={pullFromReceiptQuery.selectedRows}
        onSelectedRowKeysChange={pullFromReceiptQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromReceiptQuery.isRowDisabled}
        searchDraft={pullFromReceiptQuery.searchDraft}
        onSearchDraftChange={pullFromReceiptQuery.setSearchDraft}
        onSearchApply={pullFromReceiptQuery.handleSearchApply}
        onSearchClear={pullFromReceiptQuery.handleSearchClear}
        appliedKeyword={pullFromReceiptQuery.appliedKeyword}
        page={pullFromReceiptQuery.page}
        pageSize={pullFromReceiptQuery.pageSize}
        total={pullFromReceiptQuery.total}
        onPageChange={pullFromReceiptQuery.handlePageChange}
        scopeOptions={pullFromReceiptQuery.scopeOptions}
        scope={pullFromReceiptQuery.scope}
        onScopeChange={pullFromReceiptQuery.handleScopeChange}
      />

      <QualityInspectionDetailDrawer
        title={t('app.kuaizhizao.quality.outsource.modal.detailTitle', {
          code: detailRow?.inspection_code || '',
        })}
        open={detailOpen}
        onClose={() => {
          setDetailOpen(false);
          setDetailRow(null);
        }}
        inspection={detailRow}
        documentType="outsource_inspection"
        loading={detailLoading && !detailRow}
        extra={
          detailRow ? (
            <Space wrap size="small">
              {(() => {
                const gates = qualityInspectionRowGates(detailRow, osqcPerms, osqcPerms, t);
                return (
                  <>
                    {gates.conduct.allowed ? (
                      <Button
                        {...rowActionKind('execute')}
                        type="primary"
                        size="small"
                        disabled={gates.conduct.disabled}
                        title={gates.conduct.title}
                        onClick={() => handleConductNavigate(detailRow)}
                      >
                        {t('app.kuaizhizao.quality.common.conduct', { defaultValue: '检验' })}
                      </Button>
                    ) : null}
                    <UniWorkflowActions
                      {...rowActionKind('skip')}
                      record={detailRow}
                      {...qualityInspectionUniAuditProps({
                        entityType: 'outsource_inspection',
                        resourcePrefix: RESOURCE,
                        entityName: t('app.kuaizhizao.quality.common.entity.outsourceInspection', {
                          defaultValue: '委外检验单',
                        }),
                        onSuccess: () => {
                          reload();
                          void refreshDetailIfOpen();
                        },
                      })}
                    />
                    {gates.revokeConduct.allowed ? (
                      <ActionConfirmPopconfirm
                        title={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmTitle')}
                        description={t(
                          'app.kuaizhizao.quality.common.actions.revokeConductConfirmContent',
                          { code: detailRow.inspection_code || detailRow.id },
                        )}
                        onConfirm={() => executeRevokeConduct(detailRow)}
                      >
                        <Button
                          {...rowActionKind('update')}
                          size="small"
                          icon={<RollbackOutlined />}
                          disabled={gates.revokeConduct.disabled}
                          title={gates.revokeConduct.title}
                        >
                          {t('app.kuaizhizao.quality.common.actions.revokeConduct')}
                        </Button>
                      </ActionConfirmPopconfirm>
                    ) : null}
                  </>
                );
              })()}
            </Space>
          ) : null
        }
        basicColumns={detailBaseColumns}
      />

    </ListPageTemplate>
  );
};

export default OutsourceInspectionPage;
