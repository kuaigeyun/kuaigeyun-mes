/**
 * 过程检验页面
 *
 * 提供生产报工环节关键工序的检验功能
 *
 * @author RiverEdge Team
 * @date 2025-12-29
 */

import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  ActionType,
  ProColumns,
  ProForm,
  ProFormSelect,
  ProFormTextArea,
  ProFormDigit,
  ProFormItem,
  ProFormDependency,
  ProDescriptionsItemProps,
} from '@ant-design/pro-components';
import {
  App,
  Alert,
  Button,
  Modal,
  Space,
  Card,
  Row,
  Col,
  Typography,
  Spin,
  Empty,
  Table,
  theme as AntdTheme,
} from 'antd';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { getDataDictionaryList, getDictionaryItemList } from '../../../../../services/dataDictionary';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta} from '../../../../../components/uni-table';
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
  buildQualityInspectionListSearchColumns,
  buildQualityInspectionPartnerStackedColumn,
} from '../components/qualityTableColumns';
import {
  buildQualityInspectionDetailCodeColumn,
  buildQualityInspectionDetailMaterialColumns,
  buildQualityInspectionDetailNotesColumn,
  buildQualityInspectionDetailPeopleColumns,
  buildQualityInspectionDetailQuantityStatusColumns,
} from '../components/qualityDetailColumns';
import {
  buildProcessWorkOrderPullColumns,
  type QualityPullCandidateBase,
} from '../components/qualityPullQueryColumns';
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
  PROCESS_INSPECTION_LIST_PATH,
  processInspectionConductPath,
} from './processInspectionPaths';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { formatApiErrorDetail } from '../../../../../services/api';
import { UniLifecycle } from '../../../../../components/uni-lifecycle';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { useDocumentTracking } from '../../../../../components/document-tracking-panel';
import { WarehouseTraceBriefPrimaryActions } from '../../warehouse-management/WarehouseTraceBriefFooter';
import { getIncomingInspectionLifecycle } from '../../../utils/incomingInspectionLifecycle';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../../../../../services/api';
import { qualityApi } from '../../../services/production';
import type { DocumentPushPreview } from '../../../services/purchase-requisition';
import InspectionTemplateConductFields from '../components/InspectionTemplateConductFields';
import { InspectionConductInfoCard } from '../components/InspectionConductInfoCard';
import { QualityInspectionDetailDrawer } from '../components/QualityInspectionDetailDrawer';
import {
  buildQualityInspectionDetailSupplementNode,
  renderQualityInspectionPlanSummary,
} from '../components/QualityInspectionDetailSupplement';
import {
  InspectionUnqualifiedBanner,
  buildInspectionQualityExtraButtons,
} from '../components/InspectionDetailQualityActions';
import {
  buildConductStepResultDefaults,
  buildInspectionConductFormValues,
  getInspectionTemplateSource,
  hasInspectionPlanSteps,
  pickInspectionConductExtras,
} from '../components/inspectionTemplateUtils';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { downloadFile } from '../../../services/common';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { alignProColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import {
  buildQualityInspectionDocStatusValueEnum,
  buildQualityInspectionQualityStatusValueEnum,
  normalizeQualityInspectionListResponse,
  QUALITY_INSPECTION_PINNED_STATUS_FIELD,
  resolveQualityInspectionListParams,
} from '../../../utils/qualityInspectionListCore';
import dayjs from 'dayjs';
import { formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import { formatQuantityWithUnit } from '../../../../../utils/materialUnitDisplay';
import {
  InspectionConductQuantityFields,
  InspectionNonconformanceReasonField,
  normalizeInspectionConductPayload,
} from '../../../../../components/quantity-with-unit/inspectionConductQuantities';
import { CreateInspectionDefectModal } from '../components/CreateInspectionDefectModal';
import { useTranslation } from 'react-i18next';
import { buildFactoryImportTemplate } from '../../../../../utils/spreadsheetImportTemplate';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import { pickImportExampleValue } from '../../../../../utils/loadImportDictionaryValues';
import { useGlobalStore } from '../../../../../stores/globalStore';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { UniAuditBatchMenuButton, createUniAuditBatchHandlers } from '../../../../../components/uni-batch';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useQualityStageCreateEnabled } from '../components/QualityMasterDataHint';
import { qualityInspectionCapabilityReasonMessage, qualityInspectionRowGates } from '../../../../../hooks/useDocumentCapabilities';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
} from '../../../../../components/custom-fields';
import {
  getQualityFinishedDisposalFallback,
  mergeQualityDisposalOptions,
  renderQualityDocStatusTag,
  renderQualityQualityStatusTag,
  qualityInspectionUniAuditProps,
} from '../components/qualityMeta';
import {
  filterDeletableQualityInspectionRecords,
  filterRevokeConductQualityInspectionRecords,
} from '../components/qualityRevokeConduct';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import {
  buildProcessInspectionExportColumns,
  mapProcessInspectionExportRows,
} from '../components/qualityInspectionExport';
import { importExcelMatrixInChunks } from '../../../../../utils/chunkedBulkImport';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
const PROCESS_RESOURCE = 'kuaizhizao:quality-management-process-inspection';
const PROCESS_INSPECTION_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_process_inspections';
const NC_RESOURCE = 'kuaizhizao:quality-management-nonconforming-ledger';

type ProcessPullWorkOrderCandidate = QualityPullCandidateBase & {
  work_order_code?: string;
  product_name?: string;
  material_code?: string;
  sales_order_code?: string;
  planned_quantity?: number | null;
  completed_quantity?: number | null;
  capabilities?: { pull_process_inspection?: { allowed?: boolean; reason?: string } };
};

// 过程检验接口定义
interface ProcessInspection {
  id?: number;
  tenant_id?: number;
  inspection_code?: string;
  work_order_id?: number;
  work_order_code?: string;
  operation_id?: number;
  operation_code?: string;
  operation_name?: string;
  workshop_id?: number;
  workshop_name?: string;
  workstation_id?: number;
  workstation_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  batch_number?: string;
  inspection_quantity?: number;
  qualified_quantity?: number;
  unqualified_quantity?: number;
  inspection_result?: string;
  quality_status?: string;
  inspector_id?: number;
  inspector_name?: string;
  inspection_time?: string;
  reviewer_id?: number;
  reviewer_name?: string;
  review_time?: string;
  review_status?: string;
  review_remarks?: string;
  status?: string;
  notes?: string;
  attachments?: Array<{ uid?: string; name?: string; url?: string; status?: string }>;
  created_at?: string;
  updated_at?: string;
  lifecycle?: { main_stages?: Array<unknown> };
  capabilities?: {
    conduct?: { allowed?: boolean; reason?: string };
    create_defect?: { allowed?: boolean; reason?: string };
  };
}

const ProcessInspectionPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const conductRouteMatch = location.pathname.match(/\/process-inspection\/(\d+)\/conduct$/);
  const conductRouteId = conductRouteMatch ? Number(conductRouteMatch[1]) : null;
  const isConductPage =
    conductRouteId != null && Number.isFinite(conductRouteId) && conductRouteId > 0;
  const isFormPage = isConductPage;
  const leaveProcessConductPage = useLeaveFormTab(PROCESS_INSPECTION_LIST_PATH);
  const conductFormInitRef = useRef<string | null>(null);
  const [conductFormLoading, setConductFormLoading] = useState(false);
  const [conductFormSubmitting, setConductFormSubmitting] = useState(false);
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const pullFromWorkOrderAction = resolveKuaizhizaoDocumentAction(t, 'process_inspection.pull_from_work_order');

  const importDictOptions = useImportDictionaryOptions(['DISPOSAL_METHOD']);
  const disposalImportOptions = importDictOptions.DISPOSAL_METHOD ?? [];

  const processInspectionImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          {
            field: 'workOrderCode',
            labelKey: 'app.kuaizhizao.quality.process.import.workOrderCode',
            aliases: ['工单编号'],
          },
          {
            field: 'operationCode',
            labelKey: 'app.kuaizhizao.quality.process.import.operationCode',
            aliases: ['工序编号'],
          },
          { field: 'inspectionQty', labelKey: 'app.kuaizhizao.quality.process.import.inspectionQty', aliases: ['检验数量'] },
          { field: 'qualifiedQty', labelKey: 'app.kuaizhizao.quality.process.import.qualifiedQty', aliases: ['合格数量'] },
          { field: 'unqualifiedQty', labelKey: 'app.kuaizhizao.quality.process.import.unqualifiedQty', aliases: ['不合格数量'] },
          {
            field: 'disposition',
            labelKey: 'app.kuaizhizao.quality.common.form.disposition',
            aliases: ['处置方式', 'disposition'],
            options: disposalImportOptions,
          },
          { field: 'remark', labelKey: 'common.remark', aliases: ['备注'] },
        ],
        [
          t('app.kuaizhizao.quality.process.importExample.workOrderCode'),
          t('app.kuaizhizao.quality.process.importExample.operationCode'),
          t('app.kuaizhizao.quality.process.importExample.inspectionQty'),
          t('app.kuaizhizao.quality.process.importExample.qualifiedQty'),
          t('app.kuaizhizao.quality.process.importExample.unqualifiedQty'),
          pickImportExampleValue(disposalImportOptions, 'rework'),
          '',
        ],
      ),
    [t, i18n.language, disposalImportOptions],
  );
  const queryClient = useQueryClient();
  const { message: messageApi } = App.useApp();
  const currentUser = useCurrentUser();
  const { token } = AntdTheme.useToken();
  const processInspectionDetailDrawerZIndex = token.zIndexPopupBase;
  const processPerms = useResourcePermissions(PROCESS_RESOURCE);
  const { enabled: ipqcCreateEnabled } = useQualityStageCreateEnabled('ipqc');
  const processAuditEnabled = useAuditRequired('process_inspection');
  const processAuditColumn = useMemo(
    () => createListAuditPhaseColumn<ProcessInspection>({ t, auditEnabled: processAuditEnabled }),
    [t, processAuditEnabled],
  );
  const inspectionDocStatusValueEnum = useMemo(
    () => buildQualityInspectionDocStatusValueEnum(t),
    [t],
  );
  const inspectionQualityStatusValueEnum = useMemo(
    () => buildQualityInspectionQualityStatusValueEnum(t),
    [t],
  );
  const ncPerms = useResourcePermissions(NC_RESOURCE);
  const { canRead: canReadNcLedger } = useResourcePermissions(NC_RESOURCE);
  const actionRef = useRef<ActionType>(null);
  const urlListFiltersRef = useRef<{ id?: number; work_order_id?: number; operation_id?: number }>({});
  const deepLinkOpenedRef = useRef(false);
  const tableRowsRef = useRef<ProcessInspection[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const selectedRecordsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is ProcessInspection => row != null),
    [selectedRowKeys],
  );
  const processAuditBatchHandlers = useMemo(
    () => createUniAuditBatchHandlers('process_inspection'),
    [],
  );
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(pullFromWorkOrderAction.label),
    [pullFromWorkOrderAction.label],
  );

  const invalidateStats = () => queryClient.invalidateQueries({ queryKey: ['process-inspection-statistics'] });
  const disposalFallback = useMemo(() => getQualityFinishedDisposalFallback(t), [t]);
  const [disposalOptions, setDisposalOptions] = useState<Array<{ label: string; value: string }>>(disposalFallback);
  const [disposalLoading, setDisposalLoading] = useState(false);

  useEffect(() => {
    setDisposalOptions(disposalFallback);
  }, [disposalFallback]);

  useEffect(() => {
    const load = async () => {
      setDisposalLoading(true);
      try {
        const dictList = await getDataDictionaryList({ code: 'DISPOSAL_METHOD', page: 1, page_size: 1 });
        const dict = dictList.items?.[0];
        if (!dict) {
          setDisposalOptions(disposalFallback);
          return;
        }
        const items = await getDictionaryItemList(dict.uuid, true);
        setDisposalOptions(
          mergeQualityDisposalOptions(
            items.sort((a, b) => a.sort_order - b.sort_order).map((it) => ({ label: it.label, value: it.value })),
            disposalFallback,
          ),
        );
      } catch {
        setDisposalOptions(disposalFallback);
      } finally {
        setDisposalLoading(false);
      }
    };
    load();
  }, [disposalFallback]);
  const [currentInspection, setCurrentInspection] = useState<ProcessInspection | null>(null);
  const formRef = useRef<any>(null);
  useSubmitShortcut(() => {
    void formRef.current?.submit?.();
  }, isFormPage);

  const {
    customFields: inspectionFormCustomFields,
    customFieldValues: inspectionFormCustomFieldValues,
    extractFormValues: extractInspectionFormValues,
    saveCustomFieldValues: saveInspectionCustomFieldValues,
    loadFieldValues: loadInspectionFormFieldValues,
    resetFieldValues: resetInspectionFormFieldValues,
  } = useCustomFields({
    tableName: PROCESS_INSPECTION_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: isConductPage,
  });

  const {
    customFields: inspectionListCustomFields,
    generateCustomFieldColumns: generateInspectionCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichInspectionRecordsWithCustomFields,
    customFieldValues: inspectionDetailCustomFieldValues,
    loadFieldValuesForDetail: loadInspectionFieldValuesForDetail,
    resetDetailFieldValues: resetInspectionDetailFieldValues,
  } = useCustomFieldsForList<ProcessInspection>({ tableName: PROCESS_INSPECTION_CUSTOM_FIELD_TABLE });
  // 详情Drawer状态
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [inspectionDetail, setInspectionDetail] = useState<ProcessInspection | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailInspectionId, setDetailInspectionId] = useState<number | null>(null);

  const [piTrackingRefreshKey, setPiTrackingRefreshKey] = useState(0);

  const processTracking = useDocumentTracking(
    detailDrawerVisible && inspectionDetail?.id ? 'process_inspection' : undefined,
    inspectionDetail?.id,
    piTrackingRefreshKey,
  );

  const [pullPreviewOpen, setPullPreviewOpen] = useState(false);
  const [pullPreviewLoading, setPullPreviewLoading] = useState(false);
  const [pullPreviewConfirming, setPullPreviewConfirming] = useState(false);
  const [pullPreviewData, setPullPreviewData] = useState<DocumentPushPreview | null>(null);
  const [pullPreviewSourceId, setPullPreviewSourceId] = useState<number | null>(null);
  const [pullSelectedOperationId, setPullSelectedOperationId] = useState<number | undefined>(undefined);
  const pullFromWorkOrderCloseRef = useRef<(() => void) | null>(null);

  // 创建不合格品记录Modal状态
  const [createDefectModalVisible, setCreateDefectModalVisible] = useState(false);
  const [currentDefectInspection, setCurrentDefectInspection] = useState<ProcessInspection | null>(null);

  // 统计数据（从接口获取）
  const { data: statsData } = useQuery({
    queryKey: ['process-inspection-statistics'],
    queryFn: () => qualityApi.processInspection.statistics(),
    staleTime: 0,
  });
  const stats = {
    pendingCount: statsData?.pending_count ?? 0,
    qualifiedCount: statsData?.qualified_count ?? 0,
    unqualifiedCount: statsData?.unqualified_count ?? 0,
    totalInspected: statsData?.total_count ?? 0,
  };

  // 处理详情查看
  const loadInspectionDetail = async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const detail = await qualityApi.processInspection.get(id.toString());
      setInspectionDetail(detail);
      setPiTrackingRefreshKey((k) => k + 1);
      await loadInspectionFieldValuesForDetail(id);
      return detail;
    } catch (error: any) {
      setDetailError(error?.message || t('app.kuaizhizao.quality.common.messages.loadDetailFailed'));
      setInspectionDetail((prev) => (prev?.id === id ? prev : null));
      return null;
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDetail = (record: ProcessInspection) => {
    if (record.id == null) return;
    setDetailInspectionId(record.id);
    setDetailDrawerVisible(true);
    setInspectionDetail((prev) => (prev?.id === record.id ? prev : null));
    void loadInspectionDetail(record.id);
  };

  // URL 深链：process_inspection_id 打开详情；work_order_id+operation_id 仅过滤列表
  useEffect(() => {
    if (deepLinkOpenedRef.current) return;
    const piId = searchParams.get('process_inspection_id');
    const woId = searchParams.get('work_order_id');
    const opId = searchParams.get('operation_id');
    if (piId && /^\d+$/.test(piId)) {
      deepLinkOpenedRef.current = true;
      const inspectionId = Number(piId);
      urlListFiltersRef.current = { id: inspectionId };
      setDetailInspectionId(inspectionId);
      setDetailDrawerVisible(true);
      setInspectionDetail((prev) => (prev?.id === inspectionId ? prev : null));
      void loadInspectionDetail(inspectionId);
      actionRef.current?.reload();
      return;
    }
    if (woId && /^\d+$/.test(woId) && opId && /^\d+$/.test(opId)) {
      deepLinkOpenedRef.current = true;
      urlListFiltersRef.current = {
        work_order_id: Number(woId),
        operation_id: Number(opId),
      };
      actionRef.current?.reload();
    }
  }, [searchParams]);

  const handleInspect = useCallback(
    (record: ProcessInspection) => {
      if (record.id == null) return;
      navigate(processInspectionConductPath(record.id));
    },
    [navigate],
  );

  const fillInspectionConductForm = useCallback(
    async (record: ProcessInspection) => {
      const baseValues = {
        ...buildInspectionConductFormValues(record as unknown as Record<string, unknown>),
        attachments: mapAttachmentsToUploadList(record.attachments),
      };
      if (record.id != null) {
        const customFormValues = await loadInspectionFormFieldValues(record.id);
        formRef.current?.resetFields();
        formRef.current?.setFieldsValue({ ...baseValues, ...customFormValues });
      } else {
        formRef.current?.setFieldsValue(baseValues);
      }
    },
    [loadInspectionFormFieldValues],
  );

  useEffect(() => {
    if (!isConductPage || conductRouteId == null) {
      conductFormInitRef.current = null;
      if (!isConductPage) {
        setCurrentInspection(null);
      }
      return;
    }
    const initKey = `conduct-${conductRouteId}`;
    if (conductFormInitRef.current === initKey) return;
    conductFormInitRef.current = initKey;
    setConductFormLoading(true);
    void (async () => {
      try {
        const record = (await qualityApi.processInspection.get(
          String(conductRouteId),
        )) as ProcessInspection;
        const gates = qualityInspectionRowGates(record, processPerms, ncPerms, t);
        if (!gates.conduct.allowed) {
          messageApi.error(
            gates.conduct.title || t('app.kuaizhizao.quality.common.messages.inspectFailed'),
          );
          leaveProcessConductPage();
          return;
        }
        setCurrentInspection(record);
        await fillInspectionConductForm(record);
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('common.loadFailed')));
        leaveProcessConductPage();
      } finally {
        setConductFormLoading(false);
      }
    })();
  }, [
    conductRouteId,
    fillInspectionConductForm,
    isConductPage,
    leaveProcessConductPage,
    messageApi,
    ncPerms,
    processPerms,
    t,
  ]);

  // 处理检验提交
  const handleInspectionSubmit = async (values: any) => {
    setConductFormSubmitting(true);
    try {
      const normalized = await normalizeInspectionConductPayload(values, {
        materialId: currentInspection?.material_id,
        materialUnit: currentInspection?.material_unit,
        scenario: 'production',
      });
      const { standardValues, customData } = extractInspectionFormValues(normalized);
      if (currentInspection?.id) {
        await qualityApi.processInspection.conduct(currentInspection.id.toString(), {
          qualified_quantity: standardValues.qualified_quantity,
          unqualified_quantity: standardValues.unqualified_quantity,
          notes: standardValues.notes,
          nonconformance_reason: standardValues.nonconformance_reason,
          attachments: normalizeDocumentAttachments(standardValues.attachments),
          ...pickInspectionConductExtras(standardValues),
        });
        if (Object.keys(customData).length > 0) {
          await saveInspectionCustomFieldValues(currentInspection.id, customData);
        }
      }

      messageApi.success(t('app.kuaizhizao.quality.process.messages.inspectSuccess'));
      formRef.current?.resetFields();
      resetInspectionFormFieldValues();
      invalidateStats();
      actionRef.current?.reload();
      if (inspectionDetail?.id === currentInspection?.id && currentInspection?.id != null) {
        await loadInspectionFieldValuesForDetail(currentInspection.id);
      }
      leaveProcessConductPage();
    } catch (error: any) {
      messageApi.error(
        formatApiErrorDetail(error?.response?.data?.detail) ||
          error?.message ||
          t('app.kuaizhizao.quality.common.messages.inspectFailed'),
      );
      throw error;
    } finally {
      setConductFormSubmitting(false);
    }
  };

  // 处理批量导入（UniTable 内置，分片避免大文件超时）
  const handleImport = async (data: any[][]) => {
    try {
      const result = await importExcelMatrixInChunks({
        data,
        hasExampleRow: true,
        title: t('common.importing', { defaultValue: '正在导入数据' }),
        importChunk: (matrix) => qualityApi.processInspection.import(matrix),
      });
      const successCount = result.success_count;
      const failureCount = result.failure_count;
      if (failureCount > 0) {
        messageApi.warning(t('common.importResult', { success_count: successCount, failure_count: failureCount }));
      } else {
        messageApi.success(t('common.importSuccess', { count: successCount }));
      }
      invalidateStats();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.quality.common.messages.importFailed'));
    }
  };

  // 处理批量导出（UniTable 内置）
  const handleExport = async (type: 'selected' | 'currentPage' | 'all', selectedRowKeys?: React.Key[], currentPageData?: ProcessInspection[]) => {
    try {
      if (type === 'all') {
        const blob = await qualityApi.processInspection.export();
        const exportDate = todaySiteDateString();
        const filename = `${t('app.kuaizhizao.quality.common.entity.processInspection')}_${exportDate}.xlsx`;
        downloadFile(blob, filename);
        messageApi.success(t('app.kuaizhizao.quality.common.messages.exportSuccess'));
      } else {
        const toExport = type === 'selected' && selectedRowKeys?.length
          ? (currentPageData || []).filter((r) => r.id != null && selectedRowKeys.includes(r.id))
          : currentPageData || [];
        if (toExport.length === 0) {
          messageApi.warning(t('common.exportNoData'));
          return;
        }
        await downloadRecordsAsXlsx(
          mapProcessInspectionExportRows(t, toExport as Array<Record<string, unknown>>),
          `${t('app.kuaizhizao.quality.common.entity.processInspection')}_${todaySiteDateString()}.xlsx`,
          { columns: buildProcessInspectionExportColumns(t) },
        );
        messageApi.success(t('common.exportCountSuccess', { count: toExport.length }));
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('common.exportFailed'));
    }
  };

  const isPullProcessInspectionSelectable = useCallback(
    (row: ProcessPullWorkOrderCandidate) => row.capabilities?.pull_process_inspection?.allowed !== false,
    [],
  );

  const pullQueryScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const processWorkOrderPullColumns = useMemo(() => buildProcessWorkOrderPullColumns(t), [t]);

  const pullFromWorkOrderQuery = useUniPullQuery<ProcessPullWorkOrderCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullQueryScopeOptions,
    defaultScope: 'pullable',
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const res = await qualityApi.processInspection.listWorkOrderPullCandidates({
          skip: 0,
          limit: 100,
          code: keyword.trim() || undefined,
        });
        const rows = (res.data || []) as ProcessPullWorkOrderCandidate[];
        const filtered = filterByPullScope(rows, scope, isPullProcessInspectionSelectable);
        return paginatePullRows(filtered, page, pageSize);
      } catch {
        messageApi.error(t('app.kuaizhizao.quality.process.messages.loadWorkOrderFailed'));
        return { data: [], total: 0 };
      }
    },
    isRowDisabled: (row) => !isPullProcessInspectionSelectable(row),
    onConfirm: async (keys, rows) => {
      const selectedRows = rows.filter((x) => keys.some((k) => String(k) === String(x.id)));
      const selected = selectedRows[0];
      if (!selected?.id) {
        messageApi.warning(t('app.kuaizhizao.quality.process.form.selectWorkOrder'));
        return;
      }
      pullFromWorkOrderCloseRef.current?.();
      if (selectedRows.length > 1) {
        messageApi.info(t('components.uniPullQuery.multiSelectedFirstOnly'));
      }
      setPullPreviewOpen(true);
      setPullPreviewLoading(true);
      setPullPreviewConfirming(false);
      setPullPreviewData(null);
      setPullPreviewSourceId(selected.id);
      setPullSelectedOperationId(undefined);
      try {
        const data = await qualityApi.processInspection.previewPullFromWorkOrder(String(selected.id));
        setPullPreviewData(data as DocumentPushPreview);
        const firstPushable = (data.items || []).find(
          (row) => Number(row.max_push_quantity ?? 0) > 0,
        );
        if (firstPushable) {
          setPullSelectedOperationId(Number(firstPushable.item_id));
        }
      } catch (error: any) {
        messageApi.error(error?.message || t('app.kuaizhizao.purchaseReturn.pull.previewFailed'));
        setPullPreviewOpen(false);
        setPullPreviewSourceId(null);
      } finally {
        setPullPreviewLoading(false);
      }
    },
  });
  pullFromWorkOrderCloseRef.current = pullFromWorkOrderQuery.closeModal;

  const resetPullPreview = () => {
    setPullPreviewOpen(false);
    setPullPreviewSourceId(null);
    setPullPreviewData(null);
    setPullSelectedOperationId(undefined);
  };

  const handlePullPreviewConfirm = async () => {
    if (!pullPreviewSourceId || !pullPreviewData) return;
    if (pullPreviewData.has_blocking_issues) return;
    const row = (pullPreviewData.items || []).find(
      (item) => Number(item.item_id) === pullSelectedOperationId,
    );
    if (!row || Number(row.max_push_quantity ?? 0) <= 0) {
      messageApi.warning(t('app.kuaizhizao.quality.process.pull.selectOperationFirst'));
      return;
    }
    setPullPreviewConfirming(true);
    try {
      const created = (await qualityApi.processInspection.createFromWorkOrder(
        String(pullPreviewSourceId),
        String(pullSelectedOperationId),
      )) as ProcessInspection;
      messageApi.success(t('app.kuaizhizao.quality.process.messages.createSuccess'));
      resetPullPreview();
      invalidateStats();
      actionRef.current?.reload();
      // 新建或复用待检单后直接打开详情，避免列表翻页/筛选后「找不到刚下推的单」
      if (created?.id != null) {
        handleDetail(created);
      }
    } catch (error: any) {
      messageApi.error(
        qualityInspectionCapabilityReasonMessage(error?.message, t) ||
          error?.message ||
          t('app.kuaizhizao.quality.process.messages.createFailed'),
      );
    } finally {
      setPullPreviewConfirming(false);
    }
  };
  useNewShortcut(ipqcCreateEnabled ? pullFromWorkOrderQuery.openModal : () => undefined);

  // 处理创建不合格品记录
  const handleCreateDefect = (record: ProcessInspection) => {
    setCurrentDefectInspection(record);
    setCreateDefectModalVisible(true);
  };

  const processDetailSupplement = useMemo(() => {
    if (!inspectionDetail?.id) return null;
    const gates = qualityInspectionRowGates(inspectionDetail, processPerms, ncPerms, t);
    return buildQualityInspectionDetailSupplementNode({
      inspection: inspectionDetail as Record<string, unknown>,
      attachmentCategory: 'process_inspection_attachments',
      updateAttachmentsGate: gates.updateAttachments,
      patchAttachments: (attachments) =>
        qualityApi.processInspection.patchAttachments(String(inspectionDetail.id), attachments),
      onUpdated: (record) => {
        setInspectionDetail(record as ProcessInspection);
        setPiTrackingRefreshKey((k) => k + 1);
        actionRef.current?.reload();
      },
    });
  }, [inspectionDetail, processPerms, ncPerms, t]);

  const processConductPlanSwitch = useMemo(() => {
    if (!currentInspection?.id) return undefined;
    if (currentInspection.capabilities?.apply_plan?.allowed !== true) return undefined;
    const gates = qualityInspectionRowGates(currentInspection, processPerms, ncPerms, t);
    return {
      planType: 'process' as const,
      materialId: currentInspection.material_id,
      operationId: currentInspection.operation_id,
      disabled: gates.applyPlan.disabled,
      disabledTitle: gates.applyPlan.title,
      onApplyPlan: async (planId: number) => {
        const updated = (await qualityApi.processInspection.applyPlan(
          String(currentInspection.id),
          planId,
        )) as ProcessInspection;
        setCurrentInspection(updated);
        formRef.current?.setFieldsValue({
          conduct_step_results: buildConductStepResultDefaults(updated as Record<string, unknown>),
        });
      },
    };
  }, [currentInspection, processPerms, ncPerms, t]);

  const detailBaseColumns: ProDescriptionsItemProps<ProcessInspection>[] = useMemo(
    () => [
      buildQualityInspectionDetailCodeColumn<ProcessInspection>(t),
      {
        title: t('app.kuaizhizao.quality.common.columns.inspectionKind'),
        key: 'inspection_plan_summary',
        render: (_, row) => renderQualityInspectionPlanSummary(row as Record<string, unknown>, t),
      },
      ...buildQualityInspectionDetailMaterialColumns<ProcessInspection>(t),
      { title: t('app.kuaizhizao.quality.common.columns.materialSpec'), dataIndex: 'material_spec' },
      { title: t('app.kuaizhizao.quality.common.columns.batchNo'), dataIndex: 'batch_number' },
      {
        title: t('app.kuaizhizao.quality.common.columns.workOrderCode'),
        dataIndex: 'work_order_code',
      },
      { title: t('app.kuaizhizao.quality.common.columns.operationName'), dataIndex: 'operation_name' },
      { title: t('app.kuaizhizao.quality.common.columns.workshop'), dataIndex: 'workshop_name' },
      { title: t('app.kuaizhizao.quality.common.columns.workstation'), dataIndex: 'workstation_name' },
      ...buildQualityInspectionDetailQuantityStatusColumns<ProcessInspection>(t),
      ...buildQualityInspectionDetailPeopleColumns<ProcessInspection>(t),
      buildQualityInspectionDetailNotesColumn<ProcessInspection>(t),
    ],
    [t]
  );

  const inspectionCustomFieldColumns = generateInspectionCustomFieldColumns();

  const executeRevokeConduct = useCallback(async (record: ProcessInspection) => {
    await qualityApi.processInspection.revokeConduct(String(record.id));
          messageApi.success(t('app.kuaizhizao.quality.common.messages.revokeConductSuccess'));
          if (inspectionDetail?.id === record.id) {
            setDetailDrawerVisible(false);
            setInspectionDetail(null);
          }
          invalidateStats();
    actionRef.current?.reload();
  }, [inspectionDetail?.id, messageApi, t]);

  const executeBatchRevokeConduct = useCallback(async () => {
    const targets = filterRevokeConductQualityInspectionRecords(selectedRecordsForBatch);
    if (!targets.length) {
      messageApi.warning(t('app.kuaizhizao.quality.common.messages.revokeConductBatchEmpty'));
      return;
    }
    try {
      for (const row of targets) {
        if (row.id == null) continue;
        await qualityApi.processInspection.revokeConduct(String(row.id));
      }
      messageApi.success(
        t('app.kuaizhizao.quality.common.messages.revokeConductBatchSuccess', { count: targets.length }),
      );
      setSelectedRowKeys([]);
      invalidateStats();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(
        qualityInspectionCapabilityReasonMessage(error?.message, t) ||
          error?.message ||
          t('app.kuaizhizao.quality.common.messages.revokeConductFailed'),
      );
    }
  }, [messageApi, selectedRecordsForBatch, t]);

  const renderProcessRowNodes = (record: ProcessInspection): React.ReactNode[] => {
    const gates = qualityInspectionRowGates(record, processPerms, ncPerms, t);
    const nodes: React.ReactNode[] = [
      <Button {...rowActionKind('read')}
        key="detail"
        size="small"
        type="link"
        icon={<EyeOutlined />}
        onClick={(e) => {
          e.stopPropagation();
          void handleDetail(record);
        }}
      >
        {t('common.detail')}
      </Button>,
    ];
    if (gates.conduct.allowed) {
      nodes.push(
        <Button
          {...rowActionKind('execute')}
          {...rowActionLabelKeep()}
          key="inspect"
          // 主业务动作：排在详情之后、删除之前，避免被「更多」折叠
          data-action-priority={15}
          size="small"
          type="primary"
          disabled={gates.conduct.disabled}
          title={gates.conduct.title}
          onClick={(e) => {
            e.stopPropagation();
            void handleInspect(record);
          }}
        >
          {t('app.kuaizhizao.quality.common.actions.inspect')}
        </Button>,
      );
    }
    nodes.push(
      <UniWorkflowActions
        {...rowActionKind('skip')}
        key="wf"
        record={record}
        {...qualityInspectionUniAuditProps({
          entityType: 'process_inspection',
          resourcePrefix: PROCESS_RESOURCE,
          entityName: t('app.kuaizhizao.quality.common.entity.processInspection'),
          onSuccess: () => {
    actionRef.current?.reload();
            if (inspectionDetail?.id === record.id) {
              qualityApi.processInspection
                .get(record.id!.toString())
                .then(async (d) => {
                  setInspectionDetail(d);
                  setPiTrackingRefreshKey((k) => k + 1);
                  if (record.id != null) {
                    await loadInspectionFieldValuesForDetail(record.id);
                  }
                })
                .catch(() => {});
            }
          },
        })}
      />,
    );
    if (gates.createDefect.allowed) {
      nodes.push(
        <Button
          {...rowActionKind('skip')}
          key="defect"
          size="small"
          type="link"
          danger
          disabled={gates.createDefect.disabled}
          title={gates.createDefect.title}
          onClick={(e) => {
            e.stopPropagation();
            handleCreateDefect(record);
          }}
        >
          {t('app.kuaizhizao.quality.common.actions.createDefect')}
        </Button>
      );
    }
    if (gates.revokeConduct.allowed) {
      nodes.push(
        <ActionConfirmPopconfirm title={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmTitle')} description={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmContent', {
          code: record.inspection_code || record.id,
        })} onConfirm={() => executeRevokeConduct(record)}>
              <Button
          {...rowActionKind('update')}
          key="revoke-conduct"
          size="small"
          type="link"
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
    return nodes;
  };

  // 表格列定义
  const columns: ProColumns<ProcessInspection>[] = useMemo(
    () => alignProColumns<ProcessInspection>([
    ...buildQualityInspectionListSearchColumns<ProcessInspection>(
      t,
      inspectionDocStatusValueEnum,
      inspectionQualityStatusValueEnum,
    ),
    buildQualityInspectionListCodeColumn<ProcessInspection>(t),
    buildQualityInspectionListMaterialColumn<ProcessInspection>(t),
    ...buildQualityInspectionListMaterialHiddenColumns<ProcessInspection>(t),
    buildQualityInspectionPartnerStackedColumn<ProcessInspection>(
      t('app.kuaizhizao.quality.common.columns.operationWorkOrder'),
      ['operation_name', 'operationName'],
      ['work_order_code', 'workOrderCode'],
      { dataIndex: 'operation_name' },
    ),
    {
      title: t('app.kuaizhizao.quality.common.columns.workOrderCode'),
      dataIndex: 'work_order_code',
      hideInTable: true,
    },
    {
      title: t('app.kuaizhizao.quality.common.columns.operationName'),
      dataIndex: 'operation_name',
      hideInTable: true,
      ellipsis: true,
    },
    buildQualityInspectionListKindColumn<ProcessInspection>(t),
    buildInspectorNameColumn<ProcessInspection>(t('app.kuaizhizao.quality.common.columns.inspector')),
    ...buildQualityInspectionListQuantityResultColumns<ProcessInspection>(t),
    buildQualityInspectionListNotesColumn<ProcessInspection>(t),
    ...buildDocumentAuditColumns<ProcessInspection>(t),
    ...inspectionCustomFieldColumns,
    ...(processAuditColumn ? [processAuditColumn] : []),
    {
      title: t('app.kuaizhizao.quality.common.columns.lifecycle'),
      dataIndex: 'lifecycle_stage',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const lifecycle = getIncomingInspectionLifecycle(record as Record<string, unknown>);
        return (
          <UniLifecycle
            percent={lifecycle.percent}
            stageName={lifecycle.stageName}
            status={lifecycle.status}
            subStages={lifecycle.subStages}
            showLabel
            size="small"
            showCircleTooltip={false}
          />
        );
      },
    },
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => renderProcessRowNodes(record),
    },
  ], SALES_DOC_LIST_FIELD_RANK),
    [t, processAuditColumn, inspectionCustomFieldColumns, inspectionDocStatusValueEnum, inspectionQualityStatusValueEnum],
  );

  const conductFormUsesLargeWidth = hasInspectionPlanSteps(
    getInspectionTemplateSource(currentInspection as Record<string, unknown>),
  );

  const processConductFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveProcessConductPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {t('app.kuaizhizao.quality.process.modal.inspectTitle', {
            code: currentInspection?.inspection_code || '',
          })}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveProcessConductPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={false}
        showSaveDraft={false}
        showCommitSubmit={false}
        primaryLoading={conductFormSubmitting}
        primarySubmitLabel={t('app.kuaizhizao.quality.common.actions.inspect')}
        canSubmitAfterSave
      />
    </>
  );

  const renderProcessConductFormFields = () => (
    <>
      {currentInspection ? (
        <Col span={24}>
          <InspectionConductInfoCard
            inspection={currentInspection as Record<string, unknown>}
            leading={
              <>
                <Col span={8}>
                  <strong>{t('app.kuaizhizao.quality.common.label.workOrderCode')}：</strong>
                  {currentInspection.work_order_code}
                </Col>
                <Col span={8}>
                  <strong>{t('app.kuaizhizao.quality.common.label.operationName')}：</strong>
                  {currentInspection.operation_name}
                </Col>
              </>
            }
          />
        </Col>
      ) : null}
      <InspectionTemplateConductFields
        inspection={currentInspection as Record<string, unknown>}
        photoCategory="process_inspection_attachments"
        planSwitch={processConductPlanSwitch}
      />
      <InspectionConductQuantityFields
        materialId={currentInspection?.material_id}
        materialUnit={currentInspection?.material_unit}
        scenario="production"
        inspectionQuantity={Number(currentInspection?.inspection_quantity || 0)}
        inspection={currentInspection as Record<string, unknown> | undefined}
        t={t}
      />
      <InspectionNonconformanceReasonField t={t} />
      <CustomFieldsFormSection
        customFields={inspectionFormCustomFields}
        customFieldValues={inspectionFormCustomFieldValues}
        gridColumns={2}
      />
      <ProFormTextArea
        name="notes"
        label={t('app.kuaizhizao.quality.common.form.notes')}
        placeholder={t('app.kuaizhizao.quality.common.placeholder.notes')}
        fieldProps={{ rows: 2 }}
        colProps={{ span: 24 }}
      />
      <DocumentAttachmentsField category="process_inspection_attachments" />
    </>
  );

  if (isConductPage) {
    return (
      <DocumentFormPageLayout
        header={processConductFormPageHeader}
        style={
          conductFormUsesLargeWidth
            ? { maxWidth: MODAL_CONFIG.LARGE_WIDTH, margin: '0 auto', width: '100%' }
            : undefined
        }
      >
        <Spin spinning={conductFormLoading || conductFormSubmitting}>
          <div className="form-modal-content-inner">
            <ProForm
              formRef={formRef}
              grid
              layout="vertical"
              submitter={false}
              onFinish={handleInspectionSubmit}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields?.[0];
                const errText = first?.errors?.filter(Boolean)[0];
                messageApi.error(
                  errText || t('components.layoutTemplates.formModal.checkFormHint'),
                );
              }}
              scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
            >
              {renderProcessConductFormFields()}
            </ProForm>
          </div>
        </Spin>
      </DocumentFormPageLayout>
    );
  }

  return (
    <ListPageTemplate
      statCards={[
        {
          title: t('app.kuaizhizao.quality.common.stats.pendingCount'),
          value: stats.pendingCount,
          prefix: <CheckCircleOutlined />,
          valueStyle: { color: '#faad14' },
        },
        {
          title: t('app.kuaizhizao.quality.common.stats.qualifiedCount'),
          value: stats.qualifiedCount,
          prefix: <CheckCircleOutlined />,
          valueStyle: { color: '#52c41a' },
        },
        {
          title: t('app.kuaizhizao.quality.common.stats.unqualifiedCount'),
          value: stats.unqualifiedCount,
          prefix: <CloseCircleOutlined />,
          valueStyle: { color: '#f5222d' },
        },
        {
          title: t('app.kuaizhizao.quality.common.stats.totalInspected'),
          value: stats.totalInspected,
          prefix: <CheckCircleOutlined />,
          valueStyle: { color: '#1890ff' },
        },
      ]}
    >
      <UniTable<ProcessInspection>
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.processInspection)}
        headerTitle={t('app.kuaizhizao.quality.process.pageTitle')}
        columnPersistenceId="apps.kuaizhizao.pages.quality-management.process-inspection-width-v5"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        showAdvancedSearch={true}
        pinnedTabsField={QUALITY_INSPECTION_PINNED_STATUS_FIELD}
        skipFuzzyPinyinClientFilter
        request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
          try {
            const listParams = resolveQualityInspectionListParams(searchFormValues, sort);
            const response = await qualityApi.processInspection.list({
              skip: (params.current! - 1) * params.pageSize!,
              limit: params.pageSize,
              ...listParams,
              ...urlListFiltersRef.current,
            });
            const { data: raw, total } = normalizeQualityInspectionListResponse(response);
            const data = meta?.purpose === 'prefetch'
              ? raw as ProcessInspection[]
              : await enrichInspectionRecordsWithCustomFields(raw as ProcessInspection[]);
            return {
              data,
              success: true,
              total,
            };
          } catch (error) {
            messageApi.error(t('app.kuaizhizao.quality.process.messages.loadListFailed'));
            return {
              data: [],
              success: false,
              total: 0,
            };
          }
        }}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        showCreateButton={ipqcCreateEnabled}
        createButtonText={createButtonLabel}
        onCreate={pullFromWorkOrderQuery.openModal}
        enableRowSelection={true}
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        showImportButton={true}
        onImport={handleImport}
        importHeaders={processInspectionImportTemplate.importHeaders}
        importExampleRow={processInspectionImportTemplate.importExampleRow}
        importColumnOptions={processInspectionImportTemplate.importColumnOptions}
        importFieldMap={processInspectionImportTemplate.importHeaderMap}
        showExportButton={true}
        onExport={handleExport}
        showDeleteButton={true}
        deleteButtonText={t('common.delete')}
        onDelete={async () => {
          try {
            const deletable = filterDeletableQualityInspectionRecords(selectedRecordsForBatch);
            if (!deletable.length) {
              messageApi.warning(t('app.kuaizhizao.quality.common.messages.deleteBatchEmpty'));
              return;
            }
            const ids = deletable.map((row) => Number(row.id)).filter((id) => Number.isFinite(id));
            for (const id of ids) {
              await qualityApi.processInspection.delete(String(id));
            }
            messageApi.success(t('app.kuaizhizao.quality.common.messages.deleteSuccess', { count: ids.length }));
            setSelectedRowKeys([]);
            if (inspectionDetail?.id != null && ids.includes(inspectionDetail.id)) {
              setDetailDrawerVisible(false);
              setInspectionDetail(null);
            }
            invalidateStats();
    actionRef.current?.reload();
          } catch (error: any) {
            messageApi.error(error.message || t('common.deleteFailed'));
          }
        }}
        toolBarActionsAfterDelete={[
          <ActionConfirmPopconfirm title={t('app.kuaizhizao.quality.common.actions.revokeConductConfirmTitle')} description={t('app.kuaizhizao.quality.common.messages.revokeConductBatchConfirm', { count: filterRevokeConductQualityInspectionRecords(selectedRecordsForBatch).length })} onConfirm={() => executeBatchRevokeConduct()}>
              <Button key="revoke-conduct-batch" icon={<RollbackOutlined />} onClick={(e) => e.stopPropagation()}>
            {t('app.kuaizhizao.quality.common.actions.revokeConduct')}
          </Button>
            </ActionConfirmPopconfirm>,
          <UniAuditBatchMenuButton
            key="process-inspection-batch-menu"
            selectedRowKeys={selectedRowKeys}
            selectedRecords={selectedRecordsForBatch}
            auditEnabled={processAuditEnabled}
            permGates={processPerms}
            handlers={processAuditBatchHandlers}
            auditEntity={{
              entityType: 'process_inspection',
              entityName: t('app.kuaizhizao.menu.quality-management.process-inspection'),
            }}
            onSuccess={() => {
              setSelectedRowKeys([]);
              invalidateStats();
    actionRef.current?.reload();
            }}
            toolBarButtonSize="middle"
          />,
        ]}
        deleteConfirmTitle={(count) => t('app.kuaizhizao.quality.process.messages.deleteConfirm', { count })}
      />

      <UniPullQueryModal<ProcessPullWorkOrderCandidate>
        open={pullFromWorkOrderQuery.open}
        title={pullFromWorkOrderAction.label}
        onCancel={pullFromWorkOrderQuery.closeModal}
        onOk={pullFromWorkOrderQuery.handleConfirm}
        rowKey="id"
        columns={processWorkOrderPullColumns}
        dataSource={pullFromWorkOrderQuery.dataSource}
        loading={pullFromWorkOrderQuery.loading}
        confirmLoading={pullFromWorkOrderQuery.confirmLoading}
        selectionType={pullFromWorkOrderQuery.selectionType}
        selectedRowKeys={pullFromWorkOrderQuery.selectedRowKeys}
        selectedRows={pullFromWorkOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromWorkOrderQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromWorkOrderQuery.isRowDisabled}
        searchDraft={pullFromWorkOrderQuery.searchDraft}
        onSearchDraftChange={pullFromWorkOrderQuery.setSearchDraft}
        onSearchApply={pullFromWorkOrderQuery.handleSearchApply}
        onSearchClear={pullFromWorkOrderQuery.handleSearchClear}
        appliedKeyword={pullFromWorkOrderQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.quality.common.label.workOrderCode')}
        page={pullFromWorkOrderQuery.page}
        pageSize={pullFromWorkOrderQuery.pageSize}
        total={pullFromWorkOrderQuery.total}
        onPageChange={pullFromWorkOrderQuery.handlePageChange}
        scopeOptions={pullFromWorkOrderQuery.scopeOptions}
        scope={pullFromWorkOrderQuery.scope}
        onScopeChange={pullFromWorkOrderQuery.handleScopeChange}
      />

      <Modal
        title={t('app.kuaizhizao.salesOrder.pushPreviewTitle')}
        open={pullPreviewOpen}
        destroyOnHidden
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onCancel={resetPullPreview}
        okText={pullFromWorkOrderAction.label}
        cancelText={t('common.cancel')}
        confirmLoading={pullPreviewConfirming}
        onOk={() => void handlePullPreviewConfirm()}
        okButtonProps={{
          disabled:
            pullPreviewLoading ||
            !pullPreviewData ||
            !!pullPreviewData?.has_blocking_issues ||
            !pullSelectedOperationId ||
            !(pullPreviewData?.items || []).some(
              (row) =>
                Number(row.item_id) === pullSelectedOperationId &&
                Number(row.max_push_quantity ?? 0) > 0,
            ),
        }}
      >
        {pullPreviewLoading ? (
          <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
          </div>
        ) : pullPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{pullPreviewData.summary}</p>
            {pullPreviewData.has_blocking_issues && pullPreviewData.blocking_reason ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={qualityInspectionCapabilityReasonMessage(pullPreviewData.blocking_reason, t)}
              />
            ) : null}
            {pullPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pullPreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 960 }}
                rowSelection={{
                  type: 'radio',
                  selectedRowKeys: pullSelectedOperationId ? [String(pullSelectedOperationId)] : [],
                  onChange: (keys) => setPullSelectedOperationId(keys[0] ? Number(keys[0]) : undefined),
                  getCheckboxProps: (row) => ({
                    disabled: Number(row.max_push_quantity ?? 0) <= 0,
                  }),
                }}
                columns={[
                  { title: t('app.kuaizhizao.quality.common.columns.operationCode'), dataIndex: 'operation_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.quality.common.columns.operationName'), dataIndex: 'operation_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right' , render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colShippedQty'), dataIndex: 'pushed_quantity', width: 90, align: 'right' , render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colShippableQty'), dataIndex: 'max_push_quantity', width: 90, align: 'right' , render: formatQuantity },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.purchaseReturn.pull.previewNoLines')} />
            )}
            {pullPreviewData.tip ? (
              <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
                {pullPreviewData.tip}
              </Typography.Paragraph>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* 过程检验详情 Drawer */}
      <QualityInspectionDetailDrawer
        title={t('app.kuaizhizao.quality.process.modal.detailTitle', { code: inspectionDetail?.inspection_code || '' })}
        open={detailDrawerVisible}
        zIndex={processInspectionDetailDrawerZIndex}
        onClose={() => {
          setDetailDrawerVisible(false);
          setInspectionDetail(null);
          setDetailError(null);
          setDetailInspectionId(null);
          resetInspectionDetailFieldValues();
        }}
        inspection={inspectionDetail}
        documentType="process_inspection"
        loading={detailLoading}
        error={detailError}
        onRetry={detailInspectionId != null ? () => void loadInspectionDetail(detailInspectionId) : undefined}
        extra={
          inspectionDetail ? (
            <Space wrap size="small">
              {buildInspectionQualityExtraButtons({
                inspection: inspectionDetail,
                inspectionType: 'process',
                t,
                navigate,
                onRegisterDefect: () => handleCreateDefect(inspectionDetail),
                canRegisterDefect:
                  qualityInspectionRowGates(inspectionDetail, processPerms, ncPerms, t).createDefect.allowed &&
                  !qualityInspectionRowGates(inspectionDetail, processPerms, ncPerms, t).createDefect.disabled,
                onCloseDrawer: () => {
                  setDetailDrawerVisible(false);
                  setInspectionDetail(null);
                },
              })}
              <UniWorkflowActions
                {...rowActionKind('skip')}
                record={inspectionDetail}
                {...qualityInspectionUniAuditProps({
                  entityType: 'process_inspection',
                  resourcePrefix: PROCESS_RESOURCE,
                  entityName: t('app.kuaizhizao.quality.common.entity.processInspection'),
                  theme: 'default',
                  onSuccess: () => {
    actionRef.current?.reload();
                    if (inspectionDetail?.id) {
                      qualityApi.processInspection
                        .get(inspectionDetail.id.toString())
                        .then(async (d) => {
                          setInspectionDetail(d);
                          setPiTrackingRefreshKey((k) => k + 1);
                          await loadInspectionFieldValuesForDetail(inspectionDetail.id!);
                        })
                        .catch(() => {});
                    }
                  },
                })}
              />
            </Space>
          ) : null
        }
        banner={<InspectionUnqualifiedBanner inspection={inspectionDetail} />}
        basicColumns={detailBaseColumns}
        supplement={processDetailSupplement}
        customFields={inspectionListCustomFields}
        customFieldValues={inspectionDetailCustomFieldValues}
        tracking={processTracking}
        renderBriefActions={(doc) => (
          <WarehouseTraceBriefPrimaryActions
            doc={doc}
            t={t}
            navigate={navigate}
            closeDrawer={() => {
              setDetailDrawerVisible(false);
              setInspectionDetail(null);
            }}
          />
        )}
      />

      <CreateInspectionDefectModal
        open={createDefectModalVisible}
        onClose={() => {
          setCreateDefectModalVisible(false);
          setCurrentDefectInspection(null);
        }}
        onSuccess={() => {
          invalidateStats();
          actionRef.current?.reload();
        }}
        inspection={currentDefectInspection}
        source="process"
        defaultDisposition="rework"
        disposalOptions={disposalOptions}
        disposalLoading={disposalLoading}
        canReadNcLedger={canReadNcLedger}
        ledgerQueryParam="process_inspection_id"
        createDefectBatch={(inspectionId, lines) =>
          qualityApi.processInspection.createDefectBatch(inspectionId, { lines })
        }
      />
    </ListPageTemplate>
  );
};

export default ProcessInspectionPage;
