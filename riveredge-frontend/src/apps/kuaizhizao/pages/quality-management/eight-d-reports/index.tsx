import { rowActionKind, rowActionLabelKeep, rowActionOpenWorkbench } from '../../../../../components/uni-action';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, Empty, Space, Spin, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { stackedPrimarySecondaryColumn } from '../components/qualityTableColumns';
import { UniTable } from '../../../../../components/uni-table';
import { UniUserSelect } from '../../../../../components/uni-user-select';
import {
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  ListPageTemplate,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import {
  EIGHT_D_REPORT_LIST_PATH,
  eightDReportCreatePath,
  eightDReportEditPath,
  eightDReportWorkbenchPath,
} from './eightDReportPaths';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { renderDocumentStatusTag } from '../../../../../utils/documentLifecycleStatusTag';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { qualityImprovementApi, Quality8DReport } from '../../../services/quality-improvement';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { eightDReportRowGates } from '../../../../../hooks/useDocumentCapabilities';
import { hasModulePermission } from '../../../../../utils/permissionContract';
import PermissionGuard from '../../../../../components/permission/PermissionGuard';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { normalizeDocumentAttachments, mapAttachmentsToUploadList } from '../../../utils/documentAttachments';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { WorkOrderOperationStepsStrip } from '../../production-execution/work-orders/components/WorkOrderOperationStepsStrip';
import {
  buildEightDListStepNodes,
  EIGHT_D_LIST_STAGE_COLUMN_WIDTH,
  EIGHT_D_LIST_STEP_SLOT_PX,
  resolveEightDSeverityDisplay,
  resolveEightDSourceDisplay,
  stripEightDHtml,
} from './components/eightDMeta';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildFutureDateShortcutFieldProps } from '../../../../../utils/futureDatePickerShortcuts';
import { formDateRangeFormItemProps, toApiDateTimeString } from '../../../../../utils/formDate';
import { formatDateTime } from '../../../../../utils/format';
import { resolveUserDisplay } from '../../../../../services/user';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  buildEightDSeverityValueEnum,
  buildEightDStatusValueEnum,
  EIGHT_D_PINNED_STATUS_FIELD,
  resolveEightDReportListParams,
} from '../../../utils/qualityImprovementListCore';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import { CustomFieldsFormSection } from '../../../../../components/custom-fields';

const EIGHT_D_RESOURCE = 'kuaizhizao:quality-management-eight-d-reports';
const EIGHT_D_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_quality_8d_reports';

const EightDReportsPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const editRouteMatch = location.pathname.match(/\/eight-d-reports\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isCreatePage = location.pathname.endsWith('/eight-d-reports/new');
  const isFormPage = isCreatePage || isEditPage;
  const leaveEightDFormPage = useLeaveFormTab(EIGHT_D_REPORT_LIST_PATH);
  const formPageInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const currentUser = useCurrentUser();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<any>(null);
  const editOwnerRef = useRef<{ id?: number; name?: string }>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);
  const { canCreate, canUpdate, canDelete, canPrint } = useResourcePermissions(EIGHT_D_RESOURCE);
  const canClose = hasModulePermission(currentUser ?? undefined, EIGHT_D_RESOURCE, 'close');
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const eightDStatusValueEnum = useMemo(() => buildEightDStatusValueEnum(t), [t]);
  const eightDSeverityValueEnum = useMemo(() => buildEightDSeverityValueEnum(t), [t]);

  const {
    customFields: eightDFormCustomFields,
    customFieldValues: eightDFormCustomFieldValues,
    loadFieldValues: loadEightDFormFieldValues,
    extractFormValues: extractEightDFormValues,
    saveCustomFieldValues: saveEightDCustomFieldValues,
    resetFieldValues: resetEightDFormFieldValues,
  } = useCustomFields({
    tableName: EIGHT_D_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    customFields: eightDListCustomFields,
    generateCustomFieldColumns: generateEightDCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichEightDRecordsWithCustomFields,
  } = useCustomFieldsForList<Quality8DReport>({ tableName: EIGHT_D_CUSTOM_FIELD_TABLE });

  const openWorkbench = useCallback(
    (row: Quality8DReport) => {
      if (!row.id) return;
      navigate(eightDReportWorkbenchPath(row.id));
    },
    [navigate],
  );

  const openEdit = useCallback(
    (row: Quality8DReport) => {
      if (!row.id) return;
      navigate(eightDReportEditPath(row.id));
    },
    [navigate],
  );

  const handleCreate = useCallback(() => {
    navigate(eightDReportCreatePath());
  }, [navigate]);

  useNewShortcut(
    isFormPage
      ? undefined
      : () => {
          if (canCreate) handleCreate();
        },
  );

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = null;
      return;
    }
    if (isCreatePage) {
      const initKey = `create-${location.key}`;
      if (formPageInitRef.current === initKey) return;
      formPageInitRef.current = initKey;
      editOwnerRef.current = {};
      resetEightDFormFieldValues();
      formRef.current?.resetFields();
      formRef.current?.setFieldsValue({
        severity: 'major',
        status: 'd0_prepare',
      });
      return;
    }
    if (!isEditPage || editRouteId == null) return;
    const initKey = `edit-${editRouteId}`;
    if (formPageInitRef.current === initKey) return;
    formPageInitRef.current = initKey;
    setFormPageLoading(true);
    void (async () => {
      try {
        const detail = await qualityImprovementApi.eightD.getById(editRouteId);
        editOwnerRef.current = {
          id: detail.owner_id ?? undefined,
          name: detail.owner_name ?? undefined,
        };
        let ownerUuid: string | undefined;
        if (detail.owner_id) {
          try {
            const resolved = await resolveUserDisplay({ user_ids: [detail.owner_id] });
            ownerUuid = resolved[0]?.uuid;
            if (resolved[0]) {
              editOwnerRef.current = {
                id: resolved[0].id,
                name: resolved[0].full_name || resolved[0].username || detail.owner_name || '',
              };
            }
          } catch {
            ownerUuid = undefined;
          }
        }
        const customFormValues = await loadEightDFormFieldValues(editRouteId);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({
          title: detail.title,
          severity: detail.severity,
          owner_uuid: ownerUuid,
          owner_id: detail.owner_id ?? undefined,
          owner_name: detail.owner_name ?? undefined,
          due_date: detail.due_date ? dayjs(detail.due_date) : undefined,
          attachments: mapAttachmentsToUploadList(detail.attachments),
          ...customFormValues,
        });
      } catch (e: unknown) {
        messageApi.error((e as Error)?.message || t('app.kuaizhizao.eightD.loadDetailFailed'));
        leaveEightDFormPage();
      } finally {
        setFormPageLoading(false);
      }
    })();
  }, [
    editRouteId,
    isCreatePage,
    isEditPage,
    isFormPage,
    leaveEightDFormPage,
    loadEightDFormFieldValues,
    location.key,
    messageApi,
    resetEightDFormFieldValues,
    t,
  ]);

  const handleEightDFormFinish = async (values: Record<string, unknown>) => {
    setFormSubmitting(true);
    try {
      const { customData, standardValues } = extractEightDFormValues(values);
      if (isCreatePage) {
        const payload = {
          ...standardValues,
          status: 'd0_prepare',
          owner_id: standardValues.owner_id ?? null,
          owner_name: standardValues.owner_name ?? null,
          attachments: normalizeDocumentAttachments(standardValues.attachments),
        } as Record<string, unknown>;
        delete payload.owner_uuid;
        const created = await qualityImprovementApi.eightD.create(payload);
        if (created?.id != null) {
          await saveEightDCustomFieldValues(created.id, customData);
        }
        messageApi.success(t('app.kuaizhizao.eightD.createSuccess'));
        resetEightDFormFieldValues();
        actionRef.current?.reload();
        if (created.id) {
          navigate(eightDReportWorkbenchPath(created.id));
        }
        return;
      }
      if (!editRouteId) return;
      await qualityImprovementApi.eightD.update(editRouteId, {
        title: standardValues.title,
        severity: standardValues.severity,
        owner_id: editOwnerRef.current.id ?? standardValues.owner_id ?? null,
        owner_name: editOwnerRef.current.name ?? standardValues.owner_name ?? null,
        due_date: standardValues.due_date ? toApiDateTimeString(standardValues.due_date) : null,
        attachments: normalizeDocumentAttachments(standardValues.attachments),
      });
      await saveEightDCustomFieldValues(editRouteId, customData);
      messageApi.success(t('common.saveSuccess'));
      resetEightDFormFieldValues();
      actionRef.current?.reload();
      leaveEightDFormPage();
    } catch (e: unknown) {
      messageApi.error((e as Error)?.message || t('common.saveFailed'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const eightDFormPageTitle = isCreatePage
    ? t('app.kuaizhizao.eightD.createTitle')
    : t('app.kuaizhizao.eightD.editTitle');

  const eightDFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveEightDFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {eightDFormPageTitle}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveEightDFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={formSubmitting}
        primaryCreateLabel={t('common.save')}
      />
    </>
  );

  const renderEightDFormFields = () => (
    <>
      <ProFormText
        name="title"
        label={t('app.kuaizhizao.eightD.columns.title')}
        rules={[{ required: true }]}
        colProps={{ span: 24 }}
      />
      <ProFormSelect
        name="severity"
        label={t('app.kuaizhizao.eightD.columns.severity')}
        valueEnum={{
          minor: t('app.kuaizhizao.eightD.severity.minor'),
          major: t('app.kuaizhizao.eightD.severity.major'),
          critical: t('app.kuaizhizao.eightD.severity.critical'),
        }}
        initialValue="major"
        colProps={{ span: 8 }}
      />
      <UniUserSelect
        name="owner_uuid"
        label={t('app.kuaizhizao.eightD.columns.owner')}
        colProps={{ span: 8 }}
        onChange={(_value, user) => {
          const picked = Array.isArray(user) ? user[0] : user;
          editOwnerRef.current = {
            id: picked?.id,
            name: picked?.full_name || picked?.username || '',
          };
          formRef.current?.setFieldsValue?.({
            owner_id: picked?.id ?? undefined,
            owner_name: picked?.full_name || picked?.username || undefined,
          });
        }}
      />
      <ProFormDateTimePicker
        name="due_date"
        label={t('app.kuaizhizao.eightD.columns.dueDate')}
        colProps={{ span: 8 }}
        fieldProps={buildFutureDateShortcutFieldProps({
          getForm: () => formRef.current,
          fieldName: 'due_date',
          t,
          fieldProps: { style: { width: '100%' } },
        })}
      />
      <ProFormText name="owner_name" hidden />
      <ProFormText name="owner_id" hidden />
      {isCreatePage ? (
        <>
          <ProFormText name="status" hidden initialValue="d0_prepare" />
          <ProFormTextArea
            name="d0_prepare"
            label={t('app.kuaizhizao.eightD.status.d0_prepare')}
            colProps={{ span: 24 }}
          />
        </>
      ) : null}
      <CustomFieldsFormSection
        customFields={eightDFormCustomFields}
        customFieldValues={eightDFormCustomFieldValues}
        gridColumns={2}
      />
      <DocumentAttachmentsField category="quality_8d_report_attachments" />
    </>
  );

  // 旧抽屉深链 ?report_id=：只 replace 到工作台路径（path 变化会自然丢掉 query）。
  // 禁止再 setSearchParams：相对 navigate('?') 会在绝对跳转未落地前抢回列表。
  React.useEffect(() => {
    const reportId = Number(searchParams.get('report_id'));
    if (!Number.isFinite(reportId) || reportId <= 0) return;
    navigate(eightDReportWorkbenchPath(reportId), { replace: true });
  }, [searchParams, navigate]);

  const columns: ProColumns<Quality8DReport>[] = useMemo(() => {
    const customFieldColumns = generateEightDCustomFieldColumns();
    return alignProColumns<Quality8DReport>([
    {
      title: t('common.createdAt'),
      dataIndex: 'created_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 10 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.columns.dueDate'),
      dataIndex: 'due_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      formItemProps: formDateRangeFormItemProps,
      search: { order: 11 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.columns.stage'),
      dataIndex: 'status',
      valueType: 'select',
      valueEnum: eightDStatusValueEnum,
      hideInTable: true,
      search: { order: 20 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.columns.severity'),
      dataIndex: 'severity',
      valueType: 'select',
      valueEnum: eightDSeverityValueEnum,
      hideInTable: true,
      search: { order: 21 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.columns.overdueFilter'),
      dataIndex: 'overdue_only',
      valueType: 'select',
      hideInTable: true,
      valueEnum: {
        true: { text: t('app.kuaizhizao.eightD.columns.overdueOnly') },
      },
      search: { order: 22 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.collab.filterMyStage'),
      dataIndex: 'my_stage_pending',
      valueType: 'select',
      hideInTable: true,
      valueEnum: {
        true: { text: t('app.kuaizhizao.eightD.collab.filterMyStageOnly') },
      },
      search: { order: 23 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.collab.filterMyAction'),
      dataIndex: 'my_action_pending',
      valueType: 'select',
      hideInTable: true,
      valueEnum: {
        true: { text: t('app.kuaizhizao.eightD.collab.filterMyActionOnly') },
      },
      search: { order: 24 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.columns.reportCode'),
      dataIndex: 'report_code',
      hideInTable: true,
      search: { order: 30 } as ProColumns['search'],
    },
    {
      title: t('app.kuaizhizao.eightD.columns.title'),
      dataIndex: 'title',
      hideInTable: true,
      search: { order: 31 } as ProColumns['search'],
    },
    stackedPrimarySecondaryColumn<Quality8DReport>(
      t('app.kuaizhizao.eightD.columns.titleAndCode'),
      'eightDStacked',
      ['title'],
      ['report_code', 'reportCode'],
      { dataIndex: 'title', fixed: 'left', widthMode: 'remainder' },
    ),
    {
      title: t('app.kuaizhizao.eightD.columns.severity'),
      dataIndex: 'severity',
      key: 'severity',
      sorter: true,
      hideInSearch: true,
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      render: (_, row) => {
        const { label, color } = resolveEightDSeverityDisplay(t, row.severity);
        if (label === '-') return '-';
        return <MarkerTag color={color}>{label}</MarkerTag>;
      },
    },
    {
      title: t('app.kuaizhizao.eightD.columns.stage'),
      key: 'eight_d_stages',
      dataIndex: 'lifecycle_stages',
      width: EIGHT_D_LIST_STAGE_COLUMN_WIDTH,
      minWidth: EIGHT_D_LIST_STAGE_COLUMN_WIDTH,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: false,
      hideInSearch: true,
      className: 'uni-table-operation-steps-cell uni-table-operation-steps-cell-fit',
      onHeaderCell: () => ({
        className: 'uni-table-operation-steps-cell uni-table-operation-steps-cell-fit',
      }),
      onCell: () => ({
        className: 'uni-table-operation-steps-cell uni-table-operation-steps-cell-fit',
      }),
      render: (_, row) => (
        <WorkOrderOperationStepsStrip
          steps={buildEightDListStepNodes(t, row.status, row.lifecycle_stages)}
          slotWidth={EIGHT_D_LIST_STEP_SLOT_PX}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.eightD.columns.source'),
      key: 'eight_d_source',
      dataIndex: 'quality_exception_id',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      ellipsis: true,
      render: (_, row) => resolveEightDSourceDisplay(t, row)?.label ?? '-',
    },
    {
      title: t('app.kuaizhizao.eightD.collab.openActions'),
      dataIndex: 'open_action_items_count',
      width: 88,
      minWidth: 88,
      uniTableKeepWidth: true,
      hideInSearch: true,
      render: (_, row) =>
        row.coordination_mode === 'collaborative' ? String(row.open_action_items_count ?? 0) : '—',
    },
    {
      title: t('app.kuaizhizao.eightD.columns.owner'),
      key: 'eight_d_owner',
      dataIndex: 'owner_name',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
    },
    {
      title: t('app.kuaizhizao.eightD.columns.verificationResult'),
      dataIndex: 'verification_result',
      width: 160,
      minWidth: 160,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      ellipsis: true,
      render: (_, row) => {
        const display = stripEightDHtml(
          typeof row.verification_result === 'string' ? row.verification_result : String(row.verification_result ?? ''),
        );
        if (display) {
          return <span title={display}>{display}</span>;
        }
        return '-';
      },
    },
    {
      title: t('app.kuaizhizao.eightD.columns.dueDate'),
      dataIndex: 'due_date',
      width: 168,
      minWidth: 168,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, row) =>
        row.due_date ? formatDateTime(row.due_date, 'YYYY-MM-DD HH:mm:ss') : '-',
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      key: 'lifecycle',
      hideInSearch: true,
      fixed: 'right',
      render: (_, row) => {
        const code = String(row.status || '').trim();
        if (!code) return '-';
        const label =
          eightDStatusValueEnum[code]?.text ||
          t(`app.kuaizhizao.eightD.status.${code}`, { defaultValue: code });
        return renderDocumentStatusTag(String(label), code);
      },
    },
    ...buildDocumentAuditColumns<Quality8DReport>(t),
    ...customFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, row) => {
        const gates = eightDReportRowGates(row, canUpdate, canDelete, canClose, t, undefined, canPrint);
        return [
          <Button
            key="detail"
            {...rowActionOpenWorkbench()}
            onClick={(e) => {
              e.stopPropagation();
              openWorkbench(row);
            }}
          />,
          gates.update.allowed ? (
            <Button
              key="edit"
              {...rowActionKind('update')}
              disabled={gates.update.disabled}
              title={gates.update.title}
              onClick={() => void openEdit(row)}
            />
          ) : null,
          gates.print.allowed ? (
            <Button
              key="print"
              {...rowActionKind('print')}
              disabled={gates.print.disabled}
              title={gates.print.title}
              onClick={() => openPrint({ documentType: 'eight_d_report', documentId: row.id! })}
            />
          ) : null,
          gates.transition.allowed ? (
            <Button
              key="execute"
              {...rowActionKind('execute')}
              {...rowActionLabelKeep()}
              disabled={gates.transition.disabled}
              title={gates.transition.title}
              onClick={(e) => {
                e.stopPropagation();
                openWorkbench(row);
              }}
            >
              {t('app.kuaizhizao.eightD.actions.transition')}
            </Button>
          ) : null,
        ];
      },
    },
  ], GLOBAL_DOC_LIST_FIELD_RANK);
  }, [
    t,
    canUpdate,
    canDelete,
    canClose,
    canPrint,
    eightDListCustomFields,
    eightDStatusValueEnum,
    eightDSeverityValueEnum,
    generateEightDCustomFieldColumns,
    messageApi,
    openPrint,
    openEdit,
    openWorkbench,
  ]);

  if (isFormPage) {
    return (
      <DocumentFormPageLayout header={eightDFormPageHeader}>
        <Spin spinning={formPageLoading || formSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={formRef}
              grid
              layout="vertical"
              submitter={false}
              onFinish={handleEightDFormFinish}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              {renderEightDFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <PermissionGuard
      permission="kuaizhizao:quality-management-eight-d-reports:read"
      fallback={<Empty description={t('app.kuaizhizao.eightD.noReadPermission')} style={{ marginTop: 120 }} />}
    >
      <ListPageTemplate>
        <UniTable<Quality8DReport>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.eightDReport)}
          actionRef={actionRef}
          rowKey="id"
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          permissionResource={EIGHT_D_RESOURCE}
          columns={columns}
          columnPersistenceId="apps.kuaizhizao.pages.quality-management.eight-d-reports-cf-v1"
          showAdvancedSearch
          pinnedTabsField={EIGHT_D_PINNED_STATUS_FIELD}
          skipFuzzyPinyinClientFilter
          showCreateButton={canCreate}
          createButtonText={t('app.kuaizhizao.eightD.createButton')}
          onCreate={handleCreate}
          showDeleteButton={canDelete}
          deleteButtonText={t('common.delete')}
          onDelete={async (keys) => {
            try {
              for (const key of keys) {
                await qualityImprovementApi.eightD.delete(Number(key));
              }
              messageApi.success(t('app.kuaizhizao.eightD.batchDeleteSuccess', { count: keys.length }));
              setSelectedRowKeys([]);
              actionRef.current?.reload();
            } catch (e: any) {
              messageApi.error(e?.message || t('common.deleteFailed'));
            }
          }}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.eightD.deleteConfirmTitle', { count })}
          deleteConfirmDescription={t('app.kuaizhizao.eightD.deleteConfirmDescription')}
          request={async (params, sort, _filter, searchFormValues, meta) => {
            const pageSize = params.pageSize || 20;
            const skip = ((params.current || 1) - 1) * pageSize;
            const listParams = resolveEightDReportListParams(searchFormValues, sort);
            const result = await qualityImprovementApi.eightD.list({
              skip,
              limit: pageSize,
              ...listParams,
            });
            const rows = result.items || [];
            const enriched =
              meta?.purpose === 'prefetch'
                ? rows
                : await enrichEightDRecordsWithCustomFields(rows);
            return {
              success: true,
              data: enriched,
              total: result.total || 0,
            };
          }}
        />
        {PrintModal}
      </ListPageTemplate>
    </PermissionGuard>
  );
};

export default EightDReportsPage;
