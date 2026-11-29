import { rowActionKind } from '../../../../../components/uni-action';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
/**
 * 报工管理页面
 *
 * 提供报工记录的管理和查询功能；扫码报工见移动端 kiosk。
 * 新建报工须经加载选源后进入录入表单，禁止手工选工单/工序。
 */

import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import type { ActionType, ProColumns, ProDescriptionsItemProps } from '@ant-design/pro-components';
import {
  ProForm,
  ProFormSelect,
  ProFormRadio,
  ProFormDigit,
  ProFormTextArea,
  ProFormItem,
  ProFormDependency,
  ProFormDateTimePicker,
} from '@ant-design/pro-components';
import {
  App,
  Button,
  Tag,
  Space,
  Modal,
  Card,
  Row,
  Col,
  Spin,
  Descriptions,
  Typography,
  Empty,
  Table,
  Alert,
  theme as AntdTheme,
} from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  WarningOutlined,
  EyeOutlined,
} from '@ant-design/icons';
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table';
import {
  UniBatchMenuButton,
  pickCapability,
  runCapabilityBatchLoop,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { UniPullQueryModal, useUniPullQuery } from '../../../../../components/uni-pull-query';
import { isPendingReviewStatus } from '../../../constants/documentStatus';

import { SyncPushHubButton } from '../../../../../components/sync-push-hub';
import { SyncFreshnessBadge } from '../../../../../components/sync-from-source-modal/SyncFreshnessBadge';
import { useToolbarSyncPushFlags } from '../../../../../hooks/useToolbarSyncPushFlags';
import ReportingPushBatchModal from './ReportingPushBatchModal';
import ReportingSyncFromSourceModal from './ReportingSyncFromSourceModal';
import { UniTableStackedPrimaryCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import {
  ListPageTemplate,
  FormModalTemplate,
  MODAL_CONFIG,
  DetailDrawerTemplate,
  DRAWER_CONFIG,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DocumentFormPageHeaderActions,
  DocumentFormPageLayout,
  useDetailDrawerDescriptionItems,
  type StatCard,
} from '../../../../../components/layout-templates';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { FORM_LAYOUT, MODAL_NESTED_ABOVE_PARENT_OFFSET } from '../../../../../components/layout-templates/constants';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { DefectTypeFormModal } from '../../../../master-data/components/DefectTypeFormModal';
import { renderOperationReportingTypeMarker } from '../../../../master-data/utils/operationMeta';
import {
  operationApi,
  unwrapProcessPagedList,
} from '../../../../master-data/services/process';
import type { DefectType } from '../../../../master-data/types/process';
import { reportingApi, workOrderApi, materialBindingApi, getReportingStatistics, getReportingSyncBinding } from '../../../services/production';
import { getReportingLifecycle, reportingRecordUniAuditProps, buildReportingStatusValueEnum, resolveReportingListStatusParams } from '../../../utils/reportingLifecycle';
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn';
import type { AuditPhaseRecord } from '../../../../../components/uni-audit/AuditPhaseBadge';
import { UniLifecycle, UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import { DocumentTrackingTimelineBody, useDocumentTracking } from '../../../../../components/document-tracking-panel';
import { WarehouseTraceBriefPrimaryActions } from '../../warehouse-management/WarehouseTraceBriefFooter';
import { getSessionCurrentUser } from '../../../../../utils/sessionCurrentUser';
import { hasModulePermission } from '../../../../../utils/permissionContract';
import { useGlobalStore } from '../../../../../stores';
import { resolveUserDisplay, type User } from '../../../../../services/user';
import { getRemainingReportableQuantity, getStatusReportingCompleteQuantity, resolveDefaultReportingQuantityFields } from '../../../utils/workOrderReporting';
import { coerceReportingCreateStrings } from '../../../utils/reportingPayload';
import {
  buildDefaultReportingWorkTime,
  resolveReportingWorkTimeForSubmit,
  toReportingDayjs,
  formatReportingDateTime,
} from '../../../utils/reportingWorkTime';
import ReportableQuantityPanel from '../../../components/ReportableQuantityPanel';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import ReportingInboundWarehouseField from '../../../components/ReportingInboundWarehouseField';
import { ReportingWorkTimeFields } from '../../../components/ReportingWorkTimeFields';
import { ReportingProducerField } from '../../../components/ReportingProducerField';
import { resolveProxyWorkerFromForm } from '../../../utils/reportingProducerResolve';
import {
  buildLastInboundHintOptions,
  isInboundWarehouseRequiredForLastOperation,
  resolveIsLastOperation,
  resolveLastInboundHint,
  showReportingPostActionNotices,
} from '../../../utils/reportingLastOperation';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { DispositionConditionalFields } from '../../quality-management/components/DispositionConditionalFields';
import {formatDateTime, formatQuantity} from '../../../../../utils/format';
import {
  convertBaseQtyToProductionDisplay,
  convertProductionInputToBaseQty,
} from '../../../../../utils/materialScenarioUnit';
import {
  extractProTableSort,
  pickListSearchKeyword,
  pickSearchDateTimeRange,
  pickSearchString,
} from '../../../../../utils/tableQueryKey';
import { formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { alignProColumns, alignDescriptionColumns, SALES_DOC_LIST_FIELD_RANK } from '../../sales-management/shared/documentFieldAlignment';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { MarkerTag } from '../../../../../constants/statusBadges';
import {
  reportingClientChannelSourceI18nKey,
  type ReportingReportMode,
} from '../../../../../utils/clientChannel';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';

const REPORTING_RESOURCE = 'kuaizhizao:production-execution-reporting';
const REPORTING_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_reporting_records';
const REPORTING_LIST_PATH = '/apps/kuaizhizao/production-execution/reporting';
const reportingCreatePath = (workOrderId: number, operationId: number) =>
  `${REPORTING_LIST_PATH}/new?work_order_id=${Number(workOrderId)}&operation_id=${Number(operationId)}`;

/** 报工记录（后端返回 snake_case） */
interface ReportingRecord {
  id: number;
  work_order_code: string;
  work_order_name: string;
  operation_name: string;
  worker_name?: string | null;
  team_id?: number | null;
  team_name?: string | null;
  /** 提交报工的用户姓名（代报工时为录入人） */
  recorded_by_name?: string | null;
  /** 报工来源渠道码 */
  client_channel?: string | null;
  origin?: string | null;
  production_line_id?: number | null;
  production_line_code?: string | null;
  production_line_name?: string | null;
  /** 报工方式 self/proxy/team */
  report_mode?: ReportingReportMode | string | null;
  reported_quantity: number;
  qualified_quantity: number;
  unqualified_quantity: number;
  /** 待登记不合格剩余（已返修/已登记/已直开报废后扣减） */
  unqualified_remaining?: number;
  work_hours: number;
  status: 'pending' | 'approved' | 'rejected';
  reported_at: string;
  remarks?: string;
  sop_parameters?: Record<string, any>;
  capabilities?: {
    approve?: { allowed: boolean; reason?: string | null };
    revoke_approval?: { allowed: boolean; reason?: string | null };
    print?: { allowed: boolean; reason?: string | null };
  };
  audit?: {
    entity_type?: string;
    phase?: string;
    enabled?: boolean;
    allowed_actions?: string[];
  };
  [key: string]: any; // 支持索引访问
}

interface PullReportingWorkOrderCandidate {
  id: number;
  code?: string;
  name?: string;
  product_name?: string;
  quantity?: number;
  status?: string;
  planned_start_date?: string;
  planned_end_date?: string;
}
interface PullReportingOperationCandidate extends PullReportingWorkOrderCandidate {
  pull_row_key: string;
  work_order_id: number;
  operation_id: number;
  operation_code?: string;
  operation_name?: string;
  operation_sequence?: number | string;
  reporting_type?: string;
  reportable_quantity_cap?: number;
  reportable_quantity_pushed?: number;
  reportable_quantity_max?: number;
}

type OperationDefectOption = {
  label: string;
  value: string;
  code?: string;
  name?: string;
};

function getOperationDefectTypeOptions(operation: any): OperationDefectOption[] {
  const raw = operation?.defect_types ?? operation?.defectTypes ?? [];
  if (!Array.isArray(raw)) return [];
  return raw
    .map((d: any) => {
      const uuid = String(d.uuid || '').trim();
      const code = String(d.code || '').trim();
      const name = String(d.name || '').trim();
      return {
        label: `${name || code}${code ? ` (${code})` : ''}`.trim(),
        value: uuid || code || String(d.id ?? ''),
        code: code || undefined,
        name: name || undefined,
      };
    })
    .filter((o) => Boolean(o.value));
}

function normalizeReportingStatus(status?: string): string {
  return String(status ?? '').trim().toLowerCase();
}

const REPORTING_PENDING_STATUSES = ['pending', 'pending_approval', 'pending_review', '待审核'];
const REPORTING_APPROVED_STATUSES = ['approved', 'audited', 'confirmed', '已审核', '审核通过'];
function isReportingPending(record?: { status?: string; review_status?: string } | string): boolean {
  if (record && typeof record === 'object') {
    const review = String(record.review_status || '').trim();
    if (review) return REPORTING_PENDING_STATUSES.includes(normalizeReportingStatus(review)) || review === '待审核';
    return REPORTING_PENDING_STATUSES.includes(normalizeReportingStatus(record.status));
  }
  return REPORTING_PENDING_STATUSES.includes(normalizeReportingStatus(record));
}

function isReportingApproved(record?: { status?: string; review_status?: string } | string): boolean {
  if (record && typeof record === 'object') {
    return REPORTING_APPROVED_STATUSES.includes(normalizeReportingStatus(record.status));
  }
  return REPORTING_APPROVED_STATUSES.includes(normalizeReportingStatus(record));
}

const REPORTING_DETAIL_BINDINGS_MIN_WIDTH = 1100;

function getReportingWorkOrderName(record: ReportingRecord): string {
  return String(record.work_order_name ?? record.workOrderName ?? '').trim() || '-';
}

/** 工单 name 可选；展示/报工落库时回退到产品名称或编码 */
function resolveWorkOrderDisplayName(workOrder?: {
  name?: string | null;
  product_name?: string | null;
  code?: string | null;
} | null): string {
  if (!workOrder) return '';
  return (
    String(workOrder.name ?? '').trim()
    || String(workOrder.product_name ?? '').trim()
    || String(workOrder.code ?? '').trim()
  );
}

function getReportingWorkOrderCode(record: ReportingRecord): string {
  return String(record.work_order_code ?? record.workOrderCode ?? '').trim() || '-';
}

/** 获取报工员工信息：优先使用工序派工的 assigned_worker，否则使用当前登录用户 */
const getWorkerInfo = (operation?: any, translate?: (key: string) => string) => {
  const user = getSessionCurrentUser();
  if (operation?.assigned_worker_id) {
    return {
      worker_id: operation.assigned_worker_id,
      worker_name: String(
        operation.assigned_worker_name || user?.full_name || user?.username || translate?.('app.kuaizhizao.workReporting.fallbackOperator') || '操作员'
      ),
    };
  }
  return {
    worker_id: user?.id ?? 0,
    worker_name: String(user?.full_name || user?.username || translate?.('app.kuaizhizao.workReporting.fallbackCurrentUser') || '当前用户'),
  };
};

/** 代报工：若选择了「生产人员」则以其为准，否则与 getWorkerInfo 一致 */
function resolveProductionWorker(
  operation: any,
  proxyUser: Pick<User, 'id' | 'full_name' | 'username'> | null | undefined,
  translate: (key: string) => string,
): { worker_id: number; worker_name: string } {
  const base = getWorkerInfo(operation, translate);
  if (proxyUser?.id) {
    return {
      worker_id: proxyUser.id,
      worker_name: String(proxyUser.full_name || proxyUser.username || base.worker_name),
    };
  }
  return base;
}

const ReportingPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isCreatePage = location.pathname.endsWith('/reporting/new');
  const isFormPage = isCreatePage;
  const leaveReportingFormPage = useLeaveFormTab(REPORTING_LIST_PATH);
  const reportingCreateInitRef = useRef<string | null>(null);
  const [formPageLoading, setFormPageLoading] = useState(false);
  const { message: messageApi } = App.useApp();
  const queryClient = useQueryClient();
  const { token } = AntdTheme.useToken();
  const reportingDetailDrawerZIndex = token.zIndexPopupBase;
  const actionRef = useRef<ActionType>(null);
  const tableRowsRef = useRef<ReportingRecord[]>([]);
  const reportingPerms = useResourcePermissions(REPORTING_RESOURCE);
  const toolbarSyncPush = useToolbarSyncPushFlags('reporting');
  const reportingAuditEnabled = useAuditRequired('reporting_record', false);
  const reportingAuditColumn = useMemo(
    () => createListAuditPhaseColumn<ReportingRecord>({ t, auditEnabled: reportingAuditEnabled }),
    [t, reportingAuditEnabled],
  );
  const reportingStatusValueEnum = useMemo(() => buildReportingStatusValueEnum(t), [t]);

  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [reportingDetail, setReportingDetail] = useState<ReportingRecord | null>(null);
  const [detailMaterialBindings, setDetailMaterialBindings] = useState<any[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [syncFreshnessKey, setSyncFreshnessKey] = useState(0);
  const loadReportingSyncBinding = useCallback(() => getReportingSyncBinding(), []);

  const selectedRecordsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is ReportingRecord => row != null),
    [selectedRowKeys],
  );
  const selectedReportingIds = useMemo(
    () =>
      selectedRecordsForBatch
        .map((row) => Number(row.id))
        .filter((id) => Number.isFinite(id) && id > 0),
    [selectedRecordsForBatch],
  );

  const [rpTrackingRefreshKey, setRpTrackingRefreshKey] = useState(0);

  const reportingTracking = useDocumentTracking(
    detailDrawerVisible && reportingDetail?.id ? 'reporting_record' : undefined,
    reportingDetail?.id,
    rpTrackingRefreshKey,
  );

  const { data: stats } = useQuery({
    queryKey: ['reportingStatistics'],
    queryFn: getReportingStatistics,
    staleTime: 0,
  });

  const statCards: StatCard[] = useMemo(() => {
    if (!stats) return [];
    return [
      {
        title: t('app.kuaizhizao.reporting.statCumulativeHours'),
        value: (stats.cumulative_hours ?? 0).toFixed(1),
        unit: 'h',
        trend: stats.trends?.hours,
        icon: <ClockCircleOutlined />,
      },
      {
        title: t('app.kuaizhizao.reporting.statEstimatedWages'),
        value: (stats.estimated_wages ?? 0).toLocaleString(),
        unit: '¥',
        trend: stats.trends?.wages,
        icon: <CheckCircleOutlined />,
      },
      {
        title: t('app.kuaizhizao.reporting.statEfficiency'),
        value: ((stats.efficiency ?? 0) * 100).toFixed(1) + '%',
        trend: stats.trends?.efficiency,
        icon: <CheckCircleOutlined />,
        color: 'green',
        subValue: stats.efficiency_yoy != null ? (stats.efficiency_yoy >= 0 ? '+' : '') + stats.efficiency_yoy + '%' : undefined,
        subLabel: t('app.kuaizhizao.reporting.statYoy'),
      },
      {
        title: t('app.kuaizhizao.reporting.statExceptionReports'),
        value: stats.exception_reports ?? 0,
        unit: t('app.kuaizhizao.reporting.statUnitItems'),
        icon: <WarningOutlined />,
        color: (stats.exception_reports ?? 0) > 0 ? 'red' : 'green',
      },
    ];
  }, [stats, t]);

  const invalidateStatistics = () => {
    queryClient.invalidateQueries({ queryKey: ['reportingStatistics'] });
  };

  const handleReportingBatchSuccess = useCallback(() => {
    setSelectedRowKeys([]);
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    invalidateStatistics();
  }, [invalidateMenuBadgeCounts, invalidateStatistics]);

  const reportingToolbarAuditMenus = useMemo(() => {
    const rows = selectedRecordsForBatch;
    const reload = () => handleReportingBatchSuccess();
    const reviewOf = (row: ReportingRecord) => String(row.review_status || '').trim();
    const statusOf = (row: ReportingRecord) => String(row.status || '').trim();
    const isDraft = (row: ReportingRecord) => ['draft', '草稿', 'DRAFT'].includes(statusOf(row));
    const allowed = (row: ReportingRecord, key: string) => pickCapability(row, key)?.allowed === true;
    const run = (
      keys: React.Key[],
      records: ReportingRecord[],
      capabilityKey: string,
      permAllowed: boolean,
      onRun: (id: number) => Promise<unknown>,
      notAllowedMessage?: string,
    ) =>
      runCapabilityBatchLoop({
        keys,
        records,
        capabilityKey,
        permAllowed,
        notAllowedMessage,
        onRun,
        onSuccess: reload,
        message: messageApi,
        t,
      });
    const submitRows = rows.filter((row) => isDraft(row) && allowed(row, 'submit'));
    const committedRows = rows.filter(
      (row) => isDraft(row) && reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit'),
    );
    const pendingRows = rows.filter((row) => {
      const review = reviewOf(row);
      return isDraft(row) && review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'withdraw_submit');
    });
    const reviewRows = rows.filter((row) => isDraft(row) && allowed(row, 'submit_review'));
    const approveRows = rows.filter((row) => {
      const review = reviewOf(row);
      return isDraft(row) && review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'approve');
    });
    const revokeRows = rows.filter((row) => allowed(row, 'revoke_approval'));
    const canSubmit = reportingPerms.canAction?.('submit') ?? false;
    const canApprove = reportingPerms.canAction?.('approve') ?? false;
    const canRevoke = reportingPerms.canAction?.('revoke') ?? false;
    const hasSelection = rows.length > 0;
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0);
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) => run(keys, submitRows, 'submit', canSubmit, (id) => reportingApi.commit(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.workReporting.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(keys, committedRows, 'withdraw_submit', canSubmit, (id) => reportingApi.withdrawSubmit(id)),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.workReporting.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => reportingApi.submitForReview(id),
              t('app.kuaizhizao.workReporting.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => reportingApi.commit(id),
        submitReview: async (id) => {
          const res = await reportingApi.submitForReview(id);
          showReportingPostActionNotices(messageApi, t, res);
          return res;
        },
        onSuccess: reload,
      },
    );
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('common.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) =>
          run(keys, approveRows, 'approve', canApprove, async (id) => {
            const res = await reportingApi.approveViaAudit(id);
            showReportingPostActionNotices(messageApi, t, res);
            return res;
          }),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.workReporting.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canApprove, (id) => reportingApi.withdrawSubmit(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.workReporting.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => reportingApi.revokeApproval(id)),
      },
    ];
    return { submitItems, auditItems };
  }, [handleReportingBatchSuccess, messageApi, reportingPerms, selectedRecordsForBatch, t]);

  const reportingToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(
    () => [
      ...reportingToolbarAuditMenus.submitItems,
      { key: 'reporting-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...reportingToolbarAuditMenus.auditItems,
    ],
    [reportingToolbarAuditMenus.auditItems, reportingToolbarAuditMenus.submitItems],
  );

  const handleSyncComplete = useCallback(() => {
    setSyncFreshnessKey((key) => key + 1);
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    invalidateStatistics();
  }, [invalidateMenuBadgeCounts, invalidateStatistics]);

  const handleReportingWorkflowSuccess = useCallback(
    (record?: ReportingRecord) => {
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      invalidateStatistics();
      if (record?.id != null && reportingDetail?.id === record.id) {
        reportingApi
          .get(record.id.toString())
          .then((d) => {
            setReportingDetail(d as ReportingRecord);
            setRpTrackingRefreshKey((k) => k + 1);
          })
          .catch(() => {});
      }
    },
    [invalidateMenuBadgeCounts, invalidateStatistics, reportingDetail?.id],
  );

  const formRef = useRef<any>(null);

  const {
    customFields: reportingFormCustomFields,
    customFieldValues: reportingFormCustomFieldValues,
    extractFormValues: extractReportingFormValues,
    saveCustomFieldValues: saveReportingCustomFieldValues,
    resetFieldValues: resetReportingFormFieldValues,
  } = useCustomFields({
    tableName: REPORTING_CUSTOM_FIELD_TABLE,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    customFields: reportingListCustomFields,
    generateCustomFieldColumns: generateReportingCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichReportingRecordsWithCustomFields,
    customFieldValues: reportingDetailCustomFieldValues,
    loadFieldValuesForDetail: loadReportingFieldValuesForDetail,
    resetDetailFieldValues: resetReportingDetailFieldValues,
  } = useCustomFieldsForList<ReportingRecord>({ tableName: REPORTING_CUSTOM_FIELD_TABLE });

  const reportingCustomFieldColumns = generateReportingCustomFieldColumns();

  // 报废记录Modal状态
  const [scrapModalVisible, setScrapModalVisible] = useState(false);
  const [currentReportingRecord, setCurrentReportingRecord] = useState<ReportingRecord | null>(null);
  const scrapFormRef = useRef<any>(null);

  // 不良品记录Modal状态
  const [defectModalVisible, setDefectModalVisible] = useState(false);
  const [currentReportingRecordForDefect, setCurrentReportingRecordForDefect] = useState<ReportingRecord | null>(null);
  const defectFormRef = useRef<any>(null);

  // 数据修正Modal状态
  const [correctModalVisible, setCorrectModalVisible] = useState(false);
  const [currentReportingRecordForCorrect, setCurrentReportingRecordForCorrect] = useState<ReportingRecord | null>(null);
  const [correctFormInitialValues, setCorrectFormInitialValues] = useState<Record<string, unknown> | undefined>();
  /** 修正后本条报工数上限 = 本条原数量 + 当前本次可报 */
  const [correctMaxReportedQuantity, setCorrectMaxReportedQuantity] = useState<number | null>(null);
  const correctFormRef = useRef<any>(null);

  // 新建报工状态（工单、工序列表）
  const [reportWorkOrders, setReportWorkOrders] = useState<any[]>([]);
  const [reportOperations, setReportOperations] = useState<any[]>([]);
  const [reportWorkOrderId, setReportWorkOrderId] = useState<number | null>(null);
  const [reportOperationId, setReportOperationId] = useState<number | null>(null);
  const [createFormDefectOptions, setCreateFormDefectOptions] = useState<OperationDefectOption[]>([]);
  const [defectQuickAddOpen, setDefectQuickAddOpen] = useState(false);
  const { data: executionConfig } = useQuery({
    queryKey: ['workOrderExecutionConfig'],
    queryFn: () => workOrderApi.getExecutionConfig(),
    staleTime: 0,
  });

  const currentUser = useCurrentUser();
  const canProxyReporting = useMemo(
    () => hasModulePermission(currentUser ?? undefined, 'kuaizhizao:production-execution-reporting', 'assign'),
    [currentUser],
  );
  const createModalProxyWorkerRef = useRef<Pick<User, 'id' | 'full_name' | 'username'> | null>(null);
  const createModalTeamRef = useRef<{ id: number; name: string } | null>(null);
  const correctModalProxyWorkerRef = useRef<Pick<User, 'id' | 'full_name' | 'username'> | null>(null);
  const correctModalTeamRef = useRef<{ id: number; name: string } | null>(null);

  const primeReportingCreateForm = useCallback((workOrder: any, operations: any[], operation: any) => {
    if (!workOrder?.id || !operation?.operation_id) return;
    formRef.current?.resetFields();
    resetReportingFormFieldValues();
    setReportWorkOrders([workOrder]);
    setReportWorkOrderId(Number(workOrder.id));
    setReportOperations(operations);
    setReportOperationId(Number(operation.operation_id));
    setCreateFormDefectOptions([]);
    setDefectQuickAddOpen(false);
  }, [resetReportingFormFieldValues]);

  const openReportingCreateFromPullContext = useCallback(
    (workOrder: any, operations: any[], operation: any) => {
      if (!workOrder?.id || !operation?.operation_id) return;
      if (!isFormPage) {
        navigate(
          reportingCreatePath(Number(workOrder.id), Number(operation.operation_id)),
        );
        return;
      }
      primeReportingCreateForm(workOrder, operations, operation);
    },
    [isFormPage, navigate, primeReportingCreateForm],
  );

  const loadReportingCreateContext = useCallback(
    async (workOrderId: number, operationId: number) => {
      if (!workOrderId || !operationId) return null;
      setFormPageLoading(true);
      try {
        const [workOrder, operationsRes] = await Promise.all([
          workOrderApi.get(workOrderId.toString()),
          workOrderApi.getOperations(workOrderId.toString()),
        ]);
        const operations = Array.isArray(operationsRes)
          ? operationsRes
          : (operationsRes as any)?.data ?? (operationsRes as any)?.items ?? [];
        if (!Array.isArray(operations) || operations.length === 0) {
          messageApi.warning(t('app.kuaizhizao.workReporting.workOrderOrOperationMissing'));
          return null;
        }
        const operation =
          operations.find((op: any) => Number(op.operation_id) === Number(operationId)) ?? null;
        if (!operation) {
          messageApi.warning(t('app.kuaizhizao.workReporting.workOrderOrOperationMissing'));
          return null;
        }
        const remaining = getRemainingReportableQuantity(
          operation,
          Number(workOrder.quantity ?? 0) || 0,
        );
        if (!(Number(remaining) > 0)) {
          messageApi.warning(t('app.kuaizhizao.workReporting.pullPreviewBlocked'));
          return null;
        }
        return { workOrder, operations, operation };
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.workReporting.pullPreviewFailed')));
        return null;
      } finally {
        setFormPageLoading(false);
      }
    },
    [messageApi, t],
  );

  const openReportingCreateFromSource = useCallback(
    async (workOrderId: number, operationId: number) => {
      const ctx = await loadReportingCreateContext(workOrderId, operationId);
      if (!ctx) return;
      if (!isFormPage) {
        navigate(reportingCreatePath(workOrderId, operationId));
        return;
      }
      primeReportingCreateForm(ctx.workOrder, ctx.operations, ctx.operation);
    },
    [isFormPage, loadReportingCreateContext, navigate, primeReportingCreateForm],
  );

  useEffect(() => {
    if (!isCreatePage) {
      reportingCreateInitRef.current = null;
      return;
    }
    const workOrderId = Number(searchParams.get('work_order_id'));
    const operationId = Number(searchParams.get('operation_id'));
    if (!Number.isFinite(workOrderId) || !Number.isFinite(operationId) || workOrderId <= 0 || operationId <= 0) {
      messageApi.warning(t('app.kuaizhizao.workReporting.workOrderOrOperationMissing'));
      leaveReportingFormPage();
      return;
    }
    const initKey = `${workOrderId}-${operationId}`;
    if (reportingCreateInitRef.current === initKey) return;
    reportingCreateInitRef.current = initKey;
    void loadReportingCreateContext(workOrderId, operationId).then((ctx) => {
      if (ctx) {
        primeReportingCreateForm(ctx.workOrder, ctx.operations, ctx.operation);
      } else {
        leaveReportingFormPage();
      }
    });
  }, [
    isCreatePage,
    searchParams,
    loadReportingCreateContext,
    primeReportingCreateForm,
    messageApi,
    leaveReportingFormPage,
    t,
  ]);

  const pullFromWorkOrderScopeOptions = useMemo(
    () => [
      { label: t('app.kuaizhizao.workReporting.pullScopeReportable'), value: 'reportable' },
      { label: t('app.kuaizhizao.workReporting.pullScopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromWorkOrderQuery = useUniPullQuery<PullReportingOperationCandidate>({
    rowKey: 'pull_row_key',
    selectionType: 'radio',
    scopeOptions: pullFromWorkOrderScopeOptions,
    defaultScope: 'reportable',
    loadData: async ({ keyword, page, pageSize, scope }) => {
      const res = await reportingApi.listPullCandidates({
        work_order_code: keyword.trim() || undefined,
        scope: scope === 'all' ? 'all' : 'reportable',
        skip: (page - 1) * pageSize,
        limit: pageSize,
      });
      const rows: PullReportingOperationCandidate[] = (res.data ?? []).map((row) => ({
        id: Number(row.work_order_id),
        code: row.code,
        name: row.name ?? undefined,
        product_name: row.product_name ?? undefined,
        quantity: Number(row.quantity ?? 0) || 0,
        planned_start_date: row.planned_start_date ?? undefined,
        pull_row_key: row.pull_row_key || `${row.work_order_id}-${row.operation_id}`,
        work_order_id: Number(row.work_order_id),
        operation_id: Number(row.operation_id),
        operation_code: row.operation_code ?? undefined,
        operation_name: row.operation_name ?? undefined,
        operation_sequence: row.operation_sequence ?? undefined,
        reporting_type: row.reporting_type ?? undefined,
        reportable_quantity_cap: Number(row.reportable_quantity_cap ?? 0) || 0,
        reportable_quantity_pushed: Number(row.reportable_quantity_pushed ?? 0) || 0,
        reportable_quantity_max: Number(row.reportable_quantity_max ?? 0) || 0,
      }));
      return {
        data: rows,
        total: Number(res.total ?? rows.length) || 0,
      };
    },
    isRowDisabled: (record) => Number(record.reportable_quantity_max ?? 0) <= 0,
    onConfirm: async (_selectedKeys, selectedRows) => {
      const selected = selectedRows[0];
      if (!selected?.work_order_id || !selected?.operation_id) {
        messageApi.warning(t('app.kuaizhizao.workReporting.formWorkOrderRequired'));
        return;
      }
      if (Number(selected.reportable_quantity_max ?? 0) <= 0) {
        messageApi.warning(t('app.kuaizhizao.workReporting.pullPreviewBlocked'));
        return;
      }
      pullFromWorkOrderQuery.closeModal();
      await openReportingCreateFromSource(selected.work_order_id, selected.operation_id);
    },
  });

  useEffect(() => {
    if (!isFormPage || !canProxyReporting) {
      createModalProxyWorkerRef.current = null;
      createModalTeamRef.current = null;
      return;
    }
    if (!reportOperationId) {
      createModalProxyWorkerRef.current = null;
      createModalTeamRef.current = null;
      formRef.current?.setFieldsValue({
        proxy_worker_uuid: undefined,
        producer_mode: 'worker',
        report_team_id: undefined,
      });
      return;
    }
    const operation = (Array.isArray(reportOperations) ? reportOperations : []).find(
      (op: any) => Number(op.operation_id) === Number(reportOperationId),
    );
    if (!operation) return;
    const b = getWorkerInfo(operation, t);
    createModalProxyWorkerRef.current = { id: b.worker_id, full_name: b.worker_name, username: '' };
    createModalTeamRef.current = null;
    formRef.current?.setFieldsValue({
      proxy_worker_uuid: undefined,
      proxy_worker_id: b.worker_id,
      proxy_worker_name: b.worker_name,
      producer_mode: 'worker',
      report_team_id: undefined,
    });
  }, [isFormPage, canProxyReporting, reportOperationId, reportOperations, t]);

  const reportSelectedOperation = useMemo(
    () =>
      (Array.isArray(reportOperations) ? reportOperations : []).find(
        (op: any) => Number(op.operation_id) === Number(reportOperationId),
      ),
    [reportOperations, reportOperationId],
  );

  useEffect(() => {
    if (!isFormPage || !reportSelectedOperation) {
      setCreateFormDefectOptions([]);
      return;
    }
    setCreateFormDefectOptions(getOperationDefectTypeOptions(reportSelectedOperation));
  }, [isFormPage, reportSelectedOperation]);

  const handleDefectTypeQuickCreated = useCallback(
    async (created: DefectType) => {
      const masterOpId = Number(reportSelectedOperation?.operation_id);
      const opCode = String(reportSelectedOperation?.operation_code || '').trim();
      const newUuid = String(created.uuid || '').trim();
      if (!newUuid) {
        messageApi.error(t('app.kuaizhizao.workReporting.defectBindOperationFailed'));
        return;
      }
      if (!masterOpId && !opCode) {
        messageApi.error(t('app.kuaizhizao.workReporting.defectBindOperationFailed'));
        return;
      }
      try {
        const listRes = await operationApi.list({
          code: opCode || undefined,
          keyword: opCode || undefined,
          limit: 20,
        });
        const items = unwrapProcessPagedList(listRes);
        const master =
          items.find((o) => Number(o.id) === masterOpId) ||
          items.find((o) => String(o.code || '').trim() === opCode) ||
          null;
        if (!master?.uuid) {
          throw new Error(t('app.kuaizhizao.workReporting.defectBindOperationFailed'));
        }
        const detail = await operationApi.get(master.uuid);
        const existing = (detail.defectTypes ?? detail.defect_types ?? [])
          .map((d) => String(d.uuid || '').trim())
          .filter(Boolean);
        const nextUuids = [...new Set([...existing, newUuid])];
        await operationApi.update(master.uuid, { defectTypeUuids: nextUuids });

        const opt: OperationDefectOption = {
          label: `${created.name || created.code || ''}${created.code ? ` (${created.code})` : ''}`.trim(),
          value: newUuid,
          code: created.code,
          name: created.name,
        };
        setCreateFormDefectOptions((prev) =>
          prev.some((p) => p.value === newUuid) ? prev : [...prev, opt],
        );
        setReportOperations((prev) =>
          prev.map((op) => {
            if (Number(op.operation_id) !== masterOpId) return op;
            const dts = [...(op.defect_types ?? op.defectTypes ?? [])];
            if (!dts.some((d: any) => String(d.uuid || '') === newUuid)) {
              dts.push({ uuid: newUuid, code: created.code, name: created.name });
            }
            return { ...op, defect_types: dts, defectTypes: dts };
          }),
        );
        formRef.current?.setFieldsValue({ defect_type: newUuid });
      } catch (err: unknown) {
        messageApi.error(
          getApiErrorMessage(err, t('app.kuaizhizao.workReporting.defectBindOperationFailed')),
        );
      }
    },
    [messageApi, reportSelectedOperation, t],
  );

  const reportIsLastOperation = useMemo(
    () => resolveIsLastOperation(reportSelectedOperation, reportOperations),
    [reportSelectedOperation, reportOperations],
  );

  const reportWarehouseRequired = useMemo(
    () =>
      isInboundWarehouseRequiredForLastOperation(
        reportIsLastOperation,
        executionConfig?.last_operation_auto_inbound_mode,
      ),
    [reportIsLastOperation, executionConfig?.last_operation_auto_inbound_mode],
  );

  const reportLastInboundHint = useMemo(() => {
    if (!reportIsLastOperation) return '';
    return resolveLastInboundHint(t, buildLastInboundHintOptions(executionConfig));
  }, [reportIsLastOperation, executionConfig, t]);

  useEffect(() => {
    if (!isFormPage || !reportIsLastOperation || !reportWorkOrderId) return;
    let cancelled = false;
    workOrderApi
      .getDefaultInboundWarehouse(String(reportWorkOrderId))
      .then((res) => {
        if (cancelled || !res?.warehouse_id) return;
        formRef.current?.setFieldsValue({
          inbound_warehouse_id: res.warehouse_id,
          inbound_warehouse_name: res.warehouse_name ?? undefined,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isFormPage, reportIsLastOperation, reportWorkOrderId]);

  /**
   * 处理新建报工（打开加载选源）
   */
  const handleNewReporting = () => {
    pullFromWorkOrderQuery.openModal();
  };
  useNewShortcut(() => {
    if (!isFormPage) {
      void handleNewReporting();
    }
  });
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.workReporting.createButton')),
    [t],
  );

  const reportSelectedWorkOrder = useMemo(
    () =>
      (Array.isArray(reportWorkOrders) ? reportWorkOrders : []).find(
        (wo: any) => Number(wo.id) === Number(reportWorkOrderId),
      ),
    [reportWorkOrders, reportWorkOrderId],
  );

  useEffect(() => {
    if (!isFormPage || !reportOperationId || !reportWorkOrderId) return;
    const operation = (Array.isArray(reportOperations) ? reportOperations : []).find(
      (op: any) => Number(op.operation_id) === Number(reportOperationId),
    );
    const workOrder = (Array.isArray(reportWorkOrders) ? reportWorkOrders : []).find(
      (wo: any) => Number(wo.id) === Number(reportWorkOrderId),
    );
    if (!operation || !workOrder) return;
    const autoFillValues: Record<string, unknown> = {
      work_order_id: Number(workOrder.id),
      operation_id: Number(operation.operation_id),
    };
    const defaultWorkTime = buildDefaultReportingWorkTime(
      operation.actual_start_date ?? operation.actualStartDate,
    );
    autoFillValues.work_start_time = defaultWorkTime.work_start_time;
    autoFillValues.work_end_time = defaultWorkTime.work_end_time;
    autoFillValues.work_hours = defaultWorkTime.work_hours;
    if (operation.reporting_type === 'quantity') {
      const remainingBase = getRemainingReportableQuantity(
        operation,
        parseFloat(workOrder.quantity?.toString() || '0') || 0,
      )
      const remaining = convertBaseQtyToProductionDisplay(remainingBase, workOrder)
      Object.assign(
        autoFillValues,
        resolveDefaultReportingQuantityFields(
          remaining,
          executionConfig?.default_reporting_quantity_mode,
        ),
      )
    }
    if (operation.reporting_type === 'status') {
      autoFillValues.completed_status = 'completed';
    }
    formRef.current?.setFieldsValue(autoFillValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFormPage, reportOperationId, reportWorkOrderId, reportOperations, reportWorkOrders, executionConfig?.default_reporting_quantity_mode]);

  /**
   * 处理报工提交
   */
  const handleReportingSubmit = async (values: any) => {
    try {
      const { standardValues, customData } = extractReportingFormValues(values);
      const ensurePickingGate = async (workOrderId: number) => {
        if (!executionConfig?.require_confirmed_picking_before_reporting) return true;
        const status = await workOrderApi.getPickingConfirmationStatus(workOrderId.toString());
        if (!status?.has_confirmed_picking) {
          messageApi.warning(t('app.kuaizhizao.workReporting.pickingGateWarning'));
          return false;
        }
        return true;
      };

      // 加载锁定源以 state 为准（隐藏表单项可能是字符串或 Modal 挂载前未写入）
      const workOrderId = Number(reportWorkOrderId ?? standardValues.work_order_id);
      const operationId = Number(reportOperationId ?? standardValues.operation_id);
      const workOrder = (Array.isArray(reportWorkOrders) ? reportWorkOrders : []).find(
        (wo: any) => Number(wo.id) === workOrderId,
      );
      const operation = (Array.isArray(reportOperations) ? reportOperations : []).find(
        (op: any) => Number(op.operation_id) === operationId,
      );
      if (!workOrder || !operation || !Number.isFinite(workOrderId) || !Number.isFinite(operationId)) {
        messageApi.error(t('app.kuaizhizao.workReporting.workOrderOrOperationMissing'));
        return;
      }
      const canContinue = await ensurePickingGate(Number(workOrder.id));
      if (!canContinue) return;
      const producerMode =
        canProxyReporting && standardValues.producer_mode === 'team' ? 'team' : 'worker';
      const workTime = resolveReportingWorkTimeForSubmit(standardValues);
      const reportingData: any = {
        work_order_id: Number(workOrder.id),
        work_order_code: workOrder.code,
        work_order_name: resolveWorkOrderDisplayName(workOrder),
        operation_id: Number(operation.operation_id),
        operation_code: operation.operation_code,
        operation_name: operation.operation_name,
        status: 'draft',
        reported_at: workTime.reported_at,
        remarks: standardValues.remarks,
        work_hours: workTime.work_hours,
        work_start_time: workTime.work_start_time,
        work_end_time: workTime.work_end_time,
      };
      if (producerMode === 'team') {
        const team = createModalTeamRef.current;
        const teamId = Number(team?.id ?? standardValues.report_team_id);
        const teamName = String(team?.name || standardValues.report_team_name || '').trim();
        if (!Number.isFinite(teamId) || teamId <= 0 || !teamName) {
          messageApi.warning(t('app.kuaizhizao.workReporting.formWorkGroupRequired'));
          return;
        }
        reportingData.team_id = teamId;
        reportingData.team_name = teamName;
        reportingData.worker_name = teamName;
      } else {
        const proxyWorker = canProxyReporting
          ? await resolveProxyWorkerFromForm(standardValues, createModalProxyWorkerRef.current)
          : null;
        const { worker_id, worker_name } = resolveProductionWorker(
          operation,
          proxyWorker,
          t,
        );
        reportingData.worker_id = worker_id;
        reportingData.worker_name = worker_name;
      }
      if (operation.reporting_type === 'status') {
        const planQty = parseFloat(workOrder.quantity?.toString() || '0') || 0;
        const completeQty = getStatusReportingCompleteQuantity(operation, planQty);
        reportingData.reported_quantity = standardValues.completed_status === 'completed' ? completeQty : 0;
        reportingData.qualified_quantity = standardValues.completed_status === 'completed' ? completeQty : 0;
        reportingData.unqualified_quantity = 0;
      } else {
        const qq = Number(standardValues.qualified_quantity) || 0;
        const uq = Number(standardValues.unqualified_quantity) || 0;
        const rq = qq + uq;
        if (rq <= 0) {
          messageApi.warning(t('app.kuaizhizao.workReporting.quantityMustBePositive'));
          return;
        }
        const remBase = getRemainingReportableQuantity(
          operation,
          parseFloat(workOrder.quantity?.toString() || '0') || 0,
        )
        const rem = convertBaseQtyToProductionDisplay(remBase, workOrder)
        if (rq > rem + 1e-9) {
          messageApi.warning(
            t('apps.kuaizhizao.workOrder.quickReport.exceedEffectiveSubmit', {
              max: reportSelectedWorkOrder?.product_unit
                ? `${rem} ${reportSelectedWorkOrder.product_unit}`
                : rem,
            }),
          )
          return
        }
        if (uq > 0 && !standardValues.defect_type) {
          messageApi.warning(t('app.kuaizhizao.workOrder.kioskSelectDefectType'));
          return;
        }
        reportingData.reported_quantity = convertProductionInputToBaseQty(rq, workOrder)
        reportingData.qualified_quantity = convertProductionInputToBaseQty(qq, workOrder)
        reportingData.unqualified_quantity = convertProductionInputToBaseQty(uq, workOrder)
      }
      if (reportIsLastOperation) {
        if (reportWarehouseRequired && !standardValues.inbound_warehouse_id) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.workOrder.selectWarehouse'));
          return;
        }
        if (standardValues.inbound_warehouse_id) {
          reportingData.inbound_warehouse_id = Number(standardValues.inbound_warehouse_id);
          reportingData.inbound_warehouse_name = standardValues.inbound_warehouse_name
            ? String(standardValues.inbound_warehouse_name)
            : undefined;
        }
      }
      const created = await reportingApi.create(coerceReportingCreateStrings(reportingData, workOrder));
      const createdId = Number((created as { id?: number } | null)?.id);
      if (createdId && Object.keys(customData).length > 0) {
        await saveReportingCustomFieldValues(createdId, customData);
      }
      if (
        operation.reporting_type === 'quantity' &&
        Number(standardValues.unqualified_quantity) > 0 &&
        standardValues.defect_type &&
        createdId
      ) {
        const uq = Number(standardValues.unqualified_quantity) || 0;
        const defectQtyBase = convertProductionInputToBaseQty(uq, workOrder);
        const selected =
          createFormDefectOptions.find((o) => o.value === standardValues.defect_type) ||
          getOperationDefectTypeOptions(operation).find((o) => o.value === standardValues.defect_type);
        try {
          await reportingApi.recordDefect(String(createdId), {
            defect_quantity: defectQtyBase,
            defect_type: selected?.code || String(standardValues.defect_type),
            defect_reason: selected?.name || selected?.label || String(standardValues.defect_type),
            disposition: 'quarantine',
          });
        } catch (defectErr: unknown) {
          console.error(defectErr);
          const detail = defectErr instanceof Error ? defectErr.message : String(defectErr);
          messageApi.warning(
            detail
              ? `${t('app.kuaizhizao.workReporting.defectCreateAfterReportFailed')}：${detail}`
              : t('app.kuaizhizao.workReporting.defectCreateAfterReportFailed'),
          );
        }
      }
      messageApi.success(t('app.kuaizhizao.workReporting.createSuccess'));
      showReportingPostActionNotices(messageApi, t, created);
      formRef.current?.resetFields();
      resetReportingFormFieldValues();
      setReportWorkOrders([]);
      setReportOperations([]);
      setReportWorkOrderId(null);
      setReportOperationId(null);
      setCreateFormDefectOptions([]);
      setDefectQuickAddOpen(false);
      invalidateMenuBadgeCounts();
      if (isFormPage) {
        leaveReportingFormPage();
      } else {
        actionRef.current?.reload();
      }
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.workReporting.createFailed'));
      throw error;
    }
  };

  const resolveUnqualifiedRemaining = (record: ReportingRecord): number => {
    const remainingRaw = record.unqualified_remaining;
    if (remainingRaw != null && Number.isFinite(Number(remainingRaw))) {
      return Math.max(0, Number(remainingRaw));
    }
    return Math.max(0, Number(record.unqualified_quantity || 0));
  };

  /**
   * 处理创建报废记录
   */
  const handleCreateScrap = (record: ReportingRecord) => {
    const remaining = resolveUnqualifiedRemaining(record);
    if (remaining <= 0) {
      messageApi.warning(t('app.kuaizhizao.workReporting.noUnqualifiedRemainingForScrap'));
      return;
    }
    setCurrentReportingRecord(record);
    setScrapModalVisible(true);
    setTimeout(() => {
      scrapFormRef.current?.setFieldsValue({
        scrap_quantity: remaining,
        scrap_type: 'other',
      });
    }, 100);
  };

  /**
   * 处理提交报废记录
   */
  const handleSubmitScrap = async (values: any): Promise<void> => {
    try {
      if (!currentReportingRecord?.id) {
        throw new Error(t('app.kuaizhizao.workReporting.recordNotFound'));
      }

      await reportingApi.recordScrap(currentReportingRecord.id.toString(), values);
      messageApi.success(t('app.kuaizhizao.workReporting.scrapCreateSuccess'));
      setScrapModalVisible(false);
      setCurrentReportingRecord(null);
      scrapFormRef.current?.resetFields();
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.workReporting.scrapCreateFailed'));
      throw error;
    }
  };

  /**
   * 处理创建不良品记录
   */
  const handleCreateDefect = (record: ReportingRecord) => {
    const remaining = resolveUnqualifiedRemaining(record);
    if (remaining <= 0) {
      messageApi.warning(t('app.kuaizhizao.workReporting.noUnqualifiedRemainingForDefect'));
      return;
    }
    setCurrentReportingRecordForDefect(record);
    setDefectModalVisible(true);
    setTimeout(() => {
      defectFormRef.current?.setFieldsValue({
        defect_quantity: remaining,
        defect_type: 'other',
        disposition: 'quarantine',
      });
    }, 100);
  };

  /**
   * 处理提交不良品记录
   */
  const handleSubmitDefect = async (values: any): Promise<void> => {
    try {
      if (!currentReportingRecordForDefect?.id) {
        throw new Error(t('app.kuaizhizao.workReporting.recordNotFound'));
      }

      await reportingApi.recordDefect(currentReportingRecordForDefect.id.toString(), values);
      messageApi.success(t('app.kuaizhizao.workReporting.defectCreateSuccess'));
      setDefectModalVisible(false);
      setCurrentReportingRecordForDefect(null);
      defectFormRef.current?.resetFields();
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.workReporting.defectCreateFailed'));
      throw error;
    }
  };

  /**
   * 处理修正报工数据
   */
  const handleCorrectReporting = async (record: ReportingRecord) => {
    try {
      if (executionConfig?.data_correction_enabled === false) {
        messageApi.warning(t('app.kuaizhizao.workReporting.dataCorrectionDisabled'));
        return;
      }
      const detail = await reportingApi.get(record.id!.toString());
      const d = detail as ReportingRecord;
      correctModalProxyWorkerRef.current = null;
      correctModalTeamRef.current = null;
      setCorrectMaxReportedQuantity(null);

      const initialValues: Record<string, unknown> = {
        reported_quantity: d.reported_quantity,
        qualified_quantity: d.qualified_quantity,
        unqualified_quantity: d.unqualified_quantity,
        work_hours: d.work_hours,
        work_start_time: toReportingDayjs(d.work_start_time),
        work_end_time: toReportingDayjs(d.work_end_time),
        reported_at: toReportingDayjs(d.reported_at),
        remarks: d.remarks,
      };

      if (d.team_id) {
        const teamId = Number(d.team_id);
        const teamName = String(d.team_name || d.worker_name || '').trim();
        correctModalTeamRef.current = { id: teamId, name: teamName };
        initialValues.producer_mode = 'team';
        initialValues.report_team_id = teamId;
        initialValues.report_team_name = teamName;
      } else if (d.worker_id) {
        const workerId = Number(d.worker_id);
        const workerName = String(d.worker_name || '').trim();
        correctModalProxyWorkerRef.current = {
          id: workerId,
          full_name: workerName,
          username: '',
        };
        initialValues.producer_mode = 'worker';
        initialValues.proxy_worker_id = workerId;
        initialValues.proxy_worker_name = workerName;
        try {
          const resolved = await resolveUserDisplay({ user_ids: [workerId] });
          const item = resolved.find((u) => Number(u.id) === workerId);
          if (item?.uuid) {
            initialValues.proxy_worker_uuid = item.uuid;
            correctModalProxyWorkerRef.current = {
              id: workerId,
              full_name: item.full_name || workerName,
              username: item.username || '',
            };
          }
        } catch {
          /* 展示名解析失败时仍可按 worker_id 提交 */
        }
      } else {
        initialValues.producer_mode = 'worker';
      }

      // 加载工序可报：修正上限 = 本条原报工数 + 当前本次可报
      try {
        const woId = Number(d.work_order_id);
        const opId = Number(d.operation_id);
        if (Number.isFinite(woId) && woId > 0 && Number.isFinite(opId) && opId > 0) {
          const [wo, opsRes] = await Promise.all([
            workOrderApi.get(String(woId)),
            workOrderApi.getOperations(String(woId)),
          ]);
          const ops = Array.isArray(opsRes) ? opsRes : (opsRes as { data?: unknown[] })?.data || [];
          const operation =
            (ops as any[]).find((o) => Number(o.operation_id) === opId) ||
            (ops as any[]).find((o) => Number(o.id) === opId);
          const planQty = parseFloat(String((wo as any)?.quantity ?? 0)) || 0;
          const oldReported = Number(d.reported_quantity) || 0;
          if (operation && String(operation.reporting_type || 'quantity') !== 'status') {
            const remaining = getRemainingReportableQuantity(operation, planQty);
            setCorrectMaxReportedQuantity(Math.max(0, oldReported + remaining));
          } else {
            setCorrectMaxReportedQuantity(null);
          }
        }
      } catch {
        setCorrectMaxReportedQuantity(null);
      }

      setCorrectFormInitialValues(initialValues);
      setCurrentReportingRecordForCorrect(d);
      setCorrectModalVisible(true);
    } catch (error) {
      messageApi.error(t('app.kuaizhizao.workReporting.loadDetailFailed'));
    }
  };

  /**
   * 处理提交数据修正
   */
  const handleSubmitCorrect = async (values: any): Promise<void> => {
    try {
      if (!currentReportingRecordForCorrect?.id) {
        throw new Error(t('app.kuaizhizao.workReporting.recordNotFound'));
      }

      if (!values.correction_reason || !values.correction_reason.trim()) {
        messageApi.error(t('app.kuaizhizao.workReporting.correctionReasonRequired'));
        throw new Error(t('app.kuaizhizao.workReporting.correctionReasonEmpty'));
      }

      const newReported = Number(values.reported_quantity) || 0;
      if (
        correctMaxReportedQuantity != null &&
        newReported > correctMaxReportedQuantity + 1e-9
      ) {
        messageApi.warning(
          t('apps.kuaizhizao.workOrder.quickReport.exceedEffectiveSubmit', {
            max: correctMaxReportedQuantity,
          }),
        );
        throw new Error(
          t('apps.kuaizhizao.workOrder.quickReport.exceedEffectiveSubmit', {
            max: correctMaxReportedQuantity,
          }),
        );
      }

      const correctedId = currentReportingRecordForCorrect.id;
      const workTime = resolveReportingWorkTimeForSubmit(values);
      const reportedAtDayjs = toReportingDayjs(values.reported_at);
      const reported_at = reportedAtDayjs
        ? formatReportingDateTime(reportedAtDayjs)
        : workTime.reported_at;

      const producerMode = values.producer_mode === 'team' ? 'team' : 'worker';
      const correctPayload: Record<string, unknown> = {
        correction_reason: values.correction_reason,
        reported_quantity: values.reported_quantity,
        qualified_quantity: values.qualified_quantity,
        unqualified_quantity: values.unqualified_quantity,
        work_hours: workTime.work_hours,
        work_start_time: workTime.work_start_time ?? null,
        work_end_time: workTime.work_end_time ?? null,
        reported_at,
        remarks: values.remarks,
      };

      if (producerMode === 'team') {
        const team = correctModalTeamRef.current;
        const teamId = Number(team?.id ?? values.report_team_id);
        const teamName = String(team?.name || values.report_team_name || '').trim();
        if (!Number.isFinite(teamId) || teamId <= 0 || !teamName) {
          messageApi.warning(t('app.kuaizhizao.workReporting.formWorkGroupRequired'));
          throw new Error(t('app.kuaizhizao.workReporting.formWorkGroupRequired'));
        }
        correctPayload.team_id = teamId;
        correctPayload.team_name = teamName;
        correctPayload.worker_name = teamName;
      } else {
        const proxyUser = await resolveProxyWorkerFromForm(values, correctModalProxyWorkerRef.current);
        const workerId = Number(proxyUser?.id);
        const workerName = String(
          proxyUser?.full_name || proxyUser?.username || values.proxy_worker_name || '',
        ).trim();
        if (!Number.isFinite(workerId) || workerId <= 0 || !workerName) {
          const workerRequiredMsg = t('app.kuaizhizao.workOrder.formWorkerPlaceholder');
          messageApi.warning(workerRequiredMsg);
          throw new Error(workerRequiredMsg);
        }
        correctPayload.worker_id = workerId;
        correctPayload.worker_name = workerName;
      }

      await reportingApi.correct(currentReportingRecordForCorrect.id.toString(), correctPayload);
      messageApi.success(t('app.kuaizhizao.workReporting.correctSuccess'));
      setCorrectModalVisible(false);
      setCurrentReportingRecordForCorrect(null);
      setCorrectFormInitialValues(undefined);
      setCorrectMaxReportedQuantity(null);
      correctFormRef.current?.resetFields();
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
      invalidateStatistics();
      if (reportingDetail?.id === correctedId) {
        try {
          const fresh = await reportingApi.get(String(correctedId));
          setReportingDetail(fresh as ReportingRecord);
          setRpTrackingRefreshKey((k) => k + 1);
        } catch {
          /* ignore */
        }
      }
    } catch (error: any) {
      const skipMessages = [
        t('app.kuaizhizao.workReporting.correctionReasonEmpty'),
        t('app.kuaizhizao.workReporting.formWorkGroupRequired'),
        t('app.kuaizhizao.workOrder.formWorkerPlaceholder'),
      ];
      const exceedMsg =
        correctMaxReportedQuantity != null
          ? t('apps.kuaizhizao.workOrder.quickReport.exceedEffectiveSubmit', {
              max: correctMaxReportedQuantity,
            })
          : '';
      if (exceedMsg) skipMessages.push(exceedMsg);
      if (!skipMessages.includes(error.message)) {
        const detail = error?.response?.data?.detail;
        const msg =
          (typeof detail === 'string' ? detail : detail?.message) ||
          error?.message ||
          t('app.kuaizhizao.workReporting.correctFailed');
        messageApi.error(msg);
      }
      throw error;
    }
  };

  const handleDetail = async (record: ReportingRecord) => {
    try {
      const detail = await reportingApi.get(record.id!.toString());
      setReportingDetail(detail as ReportingRecord);
      setDetailDrawerVisible(true);
      setRpTrackingRefreshKey((k) => k + 1);
      if (record.id != null) {
        await loadReportingFieldValuesForDetail(record.id);
      }
      try {
        const bindings = await materialBindingApi.getByReportingRecord(String(record.id));
        setDetailMaterialBindings(Array.isArray(bindings) ? bindings : []);
      } catch {
        setDetailMaterialBindings([]);
      }
    } catch {
      messageApi.error(t('app.kuaizhizao.workReporting.loadDetailFailed'));
    }
  };

  const renderReportingRowActionNodes = (record: ReportingRecord): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    const isPending = isReportingPending(record);
    const isApproved = isReportingApproved(record);
    nodes.push(
      <Button {...rowActionKind('read')}
        key="detail"
        type="link"
        size="small"
        onClick={(e) => {
          e.stopPropagation();
          void handleDetail(record);
        }}
      >
        {t('common.detail')}
      </Button>
    );
    if (isPending) {
      if (executionConfig?.data_correction_enabled !== false) {
        nodes.push(
          <Button {...rowActionKind('update')}
            key="corr"
            type="link"
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              void handleCorrectReporting(record);
            }}
          >
            {t('app.kuaizhizao.workReporting.correct')}
          </Button>
        );
      }
    }
    if (isApproved) {
      if (resolveUnqualifiedRemaining(record) > 0) {
        nodes.push(
          <Button {...rowActionKind('create')}
            key="defect"
            type="link"
            size="small"
            style={{ color: '#faad14' }}
            onClick={(e) => {
              e.stopPropagation();
              handleCreateDefect(record);
            }}
          >
            {t('app.kuaizhizao.workReporting.defect')}
          </Button>
        );
        nodes.push(
          <Button {...rowActionKind('obsolete')}
            key="scrap"
            type="link"
            size="small"
            danger
            onClick={(e) => {
              e.stopPropagation();
              handleCreateScrap(record);
            }}
          >
            {t('app.kuaizhizao.workReporting.scrap')}
          </Button>
        );
      }
      if (executionConfig?.data_correction_enabled !== false) {
        nodes.push(
          <Button {...rowActionKind('update')}
            key="corr2"
            type="link"
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              void handleCorrectReporting(record);
            }}
          >
            {t('app.kuaizhizao.workReporting.correct')}
          </Button>
        );
      }
    }
    return nodes;
  };

  /**
   * 表格列定义
   */
  const columns: ProColumns<ReportingRecord>[] = useMemo(() => [
    {
      title: t('app.kuaizhizao.workReporting.colReportedAt'),
      dataIndex: 'reported_at_range',
      valueType: 'dateRange',
      hideInTable: true,
      hideInSearch: false,
      fieldProps: {
        placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
      },
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.workReporting.colWorkOrderStacked'),
      key: 'workOrderStacked',
      dataIndex: 'work_order_code',
      // 无行项目明细：工单叠列吃掉视口剩余（RemainderFlex）
      minWidth: 200,
      uniTablePrimaryFlex: true,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: false,
      fixed: 'left',
      sorter: true,
      hideInSearch: false,
      render: (_, record) => (
        <UniTableStackedPrimaryCell
          primary={getReportingWorkOrderName(record)}
          secondary={getReportingWorkOrderCode(record)}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.workReporting.colWorkOrderCode'),
      dataIndex: 'work_order_code',
      hideInTable: true,
      hideInSearch: false,
    },
    {
      title: t('app.kuaizhizao.workReporting.colWorkOrderName'),
      dataIndex: 'work_order_name',
      hideInTable: true,
      hideInSearch: false,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.workReporting.colOperation'),
      dataIndex: 'operation_name',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: false,
    },
    {
      title: t('app.kuaizhizao.workReporting.colWorker'),
      dataIndex: 'worker_name',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      sorter: true,
      hideInSearch: false,
      render: (_, record) =>
        String(record.worker_name || record.team_name || '').trim() || '—',
    },
    {
      title: t('app.kuaizhizao.workReporting.colClientChannel'),
      dataIndex: 'client_channel',
      key: 'client_channel',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      width: 88,
      minWidth: 88,
      hideInSearch: true,
      render: (_, record) => {
        const key = reportingClientChannelSourceI18nKey(record.client_channel);
        if (!key) return '—';
        return <MarkerTag color="processing">{t(key)}</MarkerTag>;
      },
    },
    {
      title: t('app.kuaizhizao.workReporting.colProductionLine'),
      dataIndex: 'production_line_name',
      width: 120,
      minWidth: 100,
      hideInSearch: true,
      ellipsis: true,
      render: (_, record) =>
        record.production_line_name || record.production_line_code || '—',
    },
    {
      title: t('app.kuaizhizao.workReporting.colReportMode'),
      dataIndex: 'report_mode',
      key: 'report_mode',
      ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
      width: 96,
      minWidth: 96,
      hideInSearch: false,
      valueType: 'select',
      valueEnum: {
        self: { text: t('app.kuaizhizao.workReporting.reportMode.self') },
        proxy: { text: t('app.kuaizhizao.workReporting.reportMode.proxy') },
        team: { text: t('app.kuaizhizao.workReporting.reportMode.team') },
      },
      render: (_, record) => {
        const mode = String(record.report_mode ?? '').trim().toLowerCase();
        if (!mode) return '—';
        if (mode === 'proxy') {
          return <MarkerTag color="warning">{t('app.kuaizhizao.workReporting.reportMode.proxy')}</MarkerTag>;
        }
        if (mode === 'team') {
          return <MarkerTag color="default">{t('app.kuaizhizao.workReporting.reportMode.team')}</MarkerTag>;
        }
        if (mode === 'self') {
          return <MarkerTag color="success">{t('app.kuaizhizao.workReporting.reportMode.self')}</MarkerTag>;
        }
        return '—';
      },
    },
    {
      title: t('app.kuaizhizao.workReporting.colQualifiedQty'),
      dataIndex: 'qualified_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: (_, record) => (
        <Typography.Text type="success">
          {formatQuantity(record.qualified_quantity ?? record.qualifiedQuantity)}
        </Typography.Text>
      ),
    },
    {
      title: t('app.kuaizhizao.workReporting.colUnqualifiedQty'),
      dataIndex: 'unqualified_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: (_, record) => (
        <Typography.Text type="danger">
          {formatQuantity(record.unqualified_quantity ?? record.unqualifiedQuantity)}
        </Typography.Text>
      ),
    },
    {
      title: t('app.kuaizhizao.workReporting.colReportedQty'),
      dataIndex: 'reported_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
    },
    {
      title: t('app.kuaizhizao.workReporting.colWorkHours'),
      dataIndex: 'work_hours',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
    },
    {
      title: t('app.kuaizhizao.workReporting.colWorkStartEndStacked'),
      key: 'work_start_end_stacked',
      dataIndex: 'work_start_time',
      width: 148,
      minWidth: 148,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_, record) => {
        const startRaw = record.work_start_time ?? record.workStartTime
        const endRaw = record.work_end_time ?? record.workEndTime
        const start = startRaw ? formatDateTime(String(startRaw), 'YYYY-MM-DD HH:mm') : '—'
        const end = endRaw ? formatDateTime(String(endRaw), 'YYYY-MM-DD HH:mm') : '—'
        return (
          <UniTableStackedPrimaryCell
            primary={start}
            secondary={end}
            secondaryCopyable={false}
            uniformText
          />
        )
      },
    },
    {
      title: t('app.kuaizhizao.workReporting.colReportedAt'),
      dataIndex: 'reported_at',
      width: 148,
      minWidth: 148,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      render: (_, record) => {
        const operator =
          String(record.recorded_by_name ?? '').trim() ||
          String(record.worker_name ?? '').trim() ||
          '-';
        const time = record.reported_at
          ? formatDateTime(record.reported_at, 'YYYY-MM-DD HH:mm')
          : '-';
        return (
          <UniTableStackedPrimaryCell
            primary={operator}
            secondary={time}
            secondaryCopyable={false}
            primaryBold={false}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.workReporting.colReviewStatus'),
      dataIndex: 'status',
      valueType: 'select',
      valueEnum: reportingStatusValueEnum,
      hideInTable: true,
      hideInSearch: false,
    },
    ...(reportingAuditColumn ? [reportingAuditColumn] : []),
    ...reportingCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => renderReportingRowActionNodes(record),
    },
  ], [t, reportingAuditColumn, reportingStatusValueEnum, reportingCustomFieldColumns, executionConfig?.data_correction_enabled]);


  const reportingDetailBaseColumns: ProDescriptionsItemProps<ReportingRecord>[] = useMemo(
    () =>
      alignDescriptionColumns([
        {
          title: t('app.kuaizhizao.workReporting.colWorkOrderCode'),
          dataIndex: 'work_order_code',
          key: 'linked_work_order_code',
        },
        { title: t('app.kuaizhizao.workReporting.colWorkOrderName'), dataIndex: 'work_order_name' },
        { title: t('app.kuaizhizao.workReporting.colOperation'), dataIndex: 'operation_name' },
        { title: t('app.kuaizhizao.workReporting.colWorker'), dataIndex: 'worker_name' },
        {
          title: t('app.kuaizhizao.workReporting.colRecordedBy'),
          dataIndex: 'recorded_by_name',
          render: (_: unknown, r: ReportingRecord) => r.recorded_by_name || r.worker_name || '—',
        },
        {
          title: t('app.kuaizhizao.workReporting.colClientChannel'),
          dataIndex: 'client_channel',
          render: (_: unknown, r: ReportingRecord) => {
            const key = reportingClientChannelSourceI18nKey(r.client_channel);
            return key ? t(key) : '—';
          },
        },
        {
          title: t('app.kuaizhizao.workReporting.colProductionLine'),
          dataIndex: 'production_line_name',
          render: (_: unknown, r: ReportingRecord) =>
            r.production_line_name || r.production_line_code || '—',
        },
        {
          title: t('app.kuaizhizao.workReporting.colReportMode'),
          dataIndex: 'report_mode',
          render: (_: unknown, r: ReportingRecord) => {
            const mode = String(r.report_mode ?? '').trim().toLowerCase();
            if (mode === 'proxy') return t('app.kuaizhizao.workReporting.reportMode.proxy');
            if (mode === 'team') return t('app.kuaizhizao.workReporting.reportMode.team');
            if (mode === 'self') return t('app.kuaizhizao.workReporting.reportMode.self');
            return '—';
          },
        },
        { title: t('app.kuaizhizao.workReporting.colQualifiedQty'), dataIndex: 'qualified_quantity' },
        { title: t('app.kuaizhizao.workReporting.colUnqualifiedQty'), dataIndex: 'unqualified_quantity' },
        { title: t('app.kuaizhizao.workReporting.colReportedQty'), dataIndex: 'reported_quantity' },
        { title: t('app.kuaizhizao.workReporting.colWorkHours'), dataIndex: 'work_hours' },
        {
          title: t('app.kuaizhizao.workReporting.colWorkStartTime'),
          dataIndex: 'work_start_time',
          valueType: 'dateTime',
        },
        {
          title: t('app.kuaizhizao.workReporting.colWorkEndTime'),
          dataIndex: 'work_end_time',
          valueType: 'dateTime',
        },
        { title: t('app.kuaizhizao.workReporting.colReportedAt'), dataIndex: 'reported_at', valueType: 'dateTime' },
        { title: t('app.kuaizhizao.workReporting.colApprovedAt'), dataIndex: 'approved_at', valueType: 'dateTime' },
        { title: t('app.kuaizhizao.workReporting.colApprovedBy'), dataIndex: 'approved_by_name' },
        {
          title: t('app.kuaizhizao.workReporting.colRejectionReason'),
          dataIndex: 'rejection_reason',
          span: 3,
        },
        {
          title: t('common.remark'),
          dataIndex: 'remarks',
          span: 3,
        },
      ] as ProDescriptionsItemProps<ReportingRecord>[]),
    [t]
  );

  const reportingDetailLifecycle = useMemo(
    () => (reportingDetail ? getReportingLifecycle(reportingDetail as Record<string, unknown>, t) : null),
    [reportingDetail, t],
  );
  const reportingNextSteps = reportingDetailLifecycle?.nextStepSuggestions;
  const reportingShowNextInTitle = Boolean(reportingNextSteps?.length);

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    reportingDetailBaseColumns, reportingDetail,
    'reporting',
  );

  useSubmitShortcut(() => void formRef.current?.submit?.(), isFormPage);

  const reportingFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveReportingFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {t('app.kuaizhizao.menu.production-execution.reporting.new')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveReportingFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage
        showSaveDraft={false}
        showCommitSubmit={false}
      />
    </>
  );

  const reportingCreateFormInner = (
    <>
{!!reportLastInboundHint && (
          <Col span={24} style={{ marginBottom: 12 }}>
            <Alert type="info" showIcon title={reportLastInboundHint} />
          </Col>
        )}
        {reportSelectedWorkOrder && reportSelectedOperation ? (
          <>
            <Col span={24}>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 12 }}
                title={t('app.kuaizhizao.workReporting.formSourceLocked')}
              />
            </Col>
            <Col span={24}>
              <Card size="small" style={{ marginBottom: 12 }}>
                <Descriptions column={3} size="small">
                  <Descriptions.Item label={t('app.kuaizhizao.workReporting.colWorkOrderCode')}>
                    {reportSelectedWorkOrder.code || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('app.kuaizhizao.workReporting.colWorkOrderName')}>
                    {resolveWorkOrderDisplayName(reportSelectedWorkOrder) || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('app.kuaizhizao.workReporting.formOperation')}>
                    {`${reportSelectedOperation.operation_name || reportSelectedOperation.name || '—'} (${reportSelectedOperation.operation_code || '—'})`}
                  </Descriptions.Item>
                </Descriptions>
              </Card>
            </Col>
            <Col span={24} style={{ marginBottom: 12 }}>
              <ReportableQuantityPanel
                operation={reportSelectedOperation}
                workOrderQuantity={Number(reportSelectedWorkOrder.quantity ?? 0) || 0}
                operations={reportOperations}
                workOrderId={reportWorkOrderId ?? undefined}
                workOrder={reportSelectedWorkOrder}
                unitContext={reportSelectedWorkOrder}
              />
            </Col>
          </>
        ) : null}
        <ProFormDigit name="work_order_id" hidden fieldProps={{ precision: 0 }} />
        <ProFormDigit name="operation_id" hidden fieldProps={{ precision: 0 }} />
        {canProxyReporting && (
          <>
            <ReportingProducerField
              colProps={{ span: 24 }}
              onWorkerChange={(u) => {
                createModalProxyWorkerRef.current = u;
              }}
              onTeamChange={(team) => {
                createModalTeamRef.current = team;
              }}
            />
            {currentUser ? (
              <Col span={24}>
                <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                  {t('app.kuaizhizao.workReporting.formRecordedByLogin', {
                    name: currentUser.full_name || currentUser.username || '—',
                  })}
                </Typography.Text>
              </Col>
            ) : null}
          </>
        )}
        {(Array.isArray(reportOperations) ? reportOperations : []).find(
          (op: any) => Number(op.operation_id) === Number(reportOperationId),
        )?.reporting_type === 'status' ? (
          <ProFormRadio.Group
            name="completed_status"
            label={t('app.kuaizhizao.workReporting.formCompletedStatus')}
            rules={[{ required: true, message: t('app.kuaizhizao.workReporting.formCompletedStatusRequired') }]}
            options={[
              { label: t('app.kuaizhizao.workReporting.formCompleted'), value: 'completed' },
              { label: t('app.kuaizhizao.workReporting.formIncomplete'), value: 'incomplete' },
            ]}
            colProps={{ span: 12 }}
          />
        ) : (
          <>
            <ProFormDigit
              name="qualified_quantity"
              label={
                reportSelectedWorkOrder?.product_unit
                  ? `${t('app.kuaizhizao.workReporting.colQualifiedQty')}（${reportSelectedWorkOrder.product_unit}）`
                  : t('app.kuaizhizao.workReporting.colQualifiedQty')
              }
              placeholder={t('app.kuaizhizao.workReporting.formQualifiedQtyRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.formQualifiedQtyRequired') }]}
              min={0}
              fieldProps={{ precision: 2 }}
              colProps={{ span: 12 }}
            />
            <ProFormDigit
              name="unqualified_quantity"
              label={
                reportSelectedWorkOrder?.product_unit
                  ? `${t('app.kuaizhizao.workReporting.colUnqualifiedQty')}（${reportSelectedWorkOrder.product_unit}）`
                  : t('app.kuaizhizao.workReporting.colUnqualifiedQty')
              }
              placeholder={t('app.kuaizhizao.workReporting.unqualifiedQtyRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.unqualifiedQtyRequired') }]}
              min={0}
              fieldProps={{ precision: 2 }}
              colProps={{ span: 12 }}
            />
            <ProFormDependency name={['qualified_quantity', 'unqualified_quantity']}>
              {({ qualified_quantity: qqIn, unqualified_quantity: uqIn }) => {
                const qq = Number(qqIn) || 0;
                const uq = Number(uqIn) || 0;
                const total = qq + uq;
                const remBase =
                  reportSelectedWorkOrder && reportSelectedOperation
                    ? getRemainingReportableQuantity(
                        reportSelectedOperation,
                        Number(reportSelectedWorkOrder.quantity ?? 0) || 0,
                      )
                    : 0;
                const rem = reportSelectedWorkOrder
                  ? convertBaseQtyToProductionDisplay(remBase, reportSelectedWorkOrder)
                  : remBase;
                const unitLabel = reportSelectedWorkOrder?.product_unit
                  ? ` ${reportSelectedWorkOrder.product_unit}`
                  : '';
                const over = total > rem + 1e-9;
                return (
                  <Col span={24} style={{ marginBottom: 16 }}>
                    <div>
                      <span style={{ color: 'var(--ant-color-text-secondary)' }}>
                        {t('app.kuaizhizao.workReporting.formReportedQtyAuto')}
                      </span>
                      <span style={{ fontWeight: 600 }}>
                        {formatQuantity(total)}
                        {unitLabel}
                      </span>
                    </div>
                    {over ? (
                      <Typography.Text type="danger" style={{ display: 'block', marginTop: 8 }}>
                        {t('apps.kuaizhizao.workOrder.quickReport.exceedEffective', {
                          max: `${rem}${unitLabel}`,
                        })}
                      </Typography.Text>
                    ) : null}
                  </Col>
                );
              }}
            </ProFormDependency>
            <ProFormDependency name={['unqualified_quantity']}>
              {({ unqualified_quantity: uqIn }) => {
                const uq = Number(uqIn) || 0;
                if (uq <= 0 || !reportSelectedOperation) {
                  return null;
                }
                return (
                  <Col span={12}>
                    <ProFormItem
                      name="defect_type"
                      label={t('app.kuaizhizao.workReporting.defectReason')}
                      rules={[{ required: true, message: t('app.kuaizhizao.workReporting.defectTypeRequired') }]}
                    >
                      <UniDropdown
                        placeholder={t('app.kuaizhizao.workReporting.defectTypeRequired')}
                        showSearch
                        allowClear
                        optionFilterProp="label"
                        options={createFormDefectOptions}
                        style={{ width: '100%' }}
                        quickCreate={{
                          label: t('field.operation.quickAddDefectType'),
                          onClick: () => setDefectQuickAddOpen(true),
                        }}
                      />
                    </ProFormItem>
                  </Col>
                );
              }}
            </ProFormDependency>
          </>
        )}
        <ReportingWorkTimeFields />
        <ReportingInboundWarehouseField
          isLastOperation={reportIsLastOperation}
          warehouseRequired={reportWarehouseRequired}
        />
        <ProFormTextArea
          name="remarks"
          label={t('common.remark')}
          placeholder={t('app.kuaizhizao.workReporting.formRemarksPlaceholder')}
          fieldProps={{ rows: 3 }}
          colProps={{ span: 24 }}
        />
        <CustomFieldsFormSection
          customFields={reportingFormCustomFields}
          customFieldValues={reportingFormCustomFieldValues}
          gridColumns={3}
        />
    </>
  );


  if (isFormPage) {
    return (
      <>
        <DocumentFormPageLayout header={reportingFormPageHeader}>
          <Spin spinning={formPageLoading}>
            <div className="form-modal-content-inner">
              <ProForm
                formRef={formRef}
                onFinish={handleReportingSubmit}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const errText = first?.errors?.filter(Boolean)[0];
                  messageApi.error(errText || t('components.layoutTemplates.formModal.checkFormHint'));
                }}
                scrollToFirstError={{ behavior: 'smooth', block: 'center' }}
                layout="vertical"
                grid
                rowProps={{ gutter: FORM_LAYOUT.GRID_GUTTER }}
                submitter={false}
              >
                {reportingCreateFormInner}
              </ProForm>
            </div>
          </Spin>
        </DocumentFormPageLayout>
        {defectQuickAddOpen ? (
          <DefectTypeFormModal
            open
            onClose={() => setDefectQuickAddOpen(false)}
            editUuid={null}
            onSuccess={(created) => {
              void handleDefectTypeQuickCreated(created);
            }}
            zIndex={1000 + MODAL_NESTED_ABOVE_PARENT_OFFSET}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <ListPageTemplate statCards={statCards}>
      <UniTable
        headerTitle={t('app.kuaizhizao.menu.production-execution.reporting')}
        viewTypes={['table', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.reporting)}
        columnPersistenceId="apps.kuaizhizao.pages.production-execution.reporting-width-v4"
        actionRef={actionRef}
        rowKey="id"
        columns={alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK)}
        showAdvancedSearch={true}
        skipFuzzyPinyinClientFilter
        pinnedTabsField="status"
        pinnedTabsValueEnum={reportingStatusValueEnum}
        request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
          try {
            const statusParams = resolveReportingListStatusParams(searchFormValues);
            const { sortBy, sortOrder } = extractProTableSort(sort);
            const orderBy =
              sortBy && sortOrder ? (sortOrder === 'desc' ? `-${sortBy}` : sortBy) : undefined;
            const fuzzyKeyword = pickListSearchKeyword(searchFormValues);

            const apiParams: Parameters<typeof reportingApi.list>[0] = {
              skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
              limit: params.pageSize ?? 20,
              ...statusParams,
              order_by: orderBy,
              operation_name: pickSearchString(searchFormValues, 'operation_name'),
              worker_name: pickSearchString(searchFormValues, 'worker_name'),
            };

            if (fuzzyKeyword) {
              apiParams.keyword = fuzzyKeyword;
            } else {
              const workOrderCode = pickSearchString(searchFormValues, 'work_order_code');
              const workOrderName = pickSearchString(searchFormValues, 'work_order_name');
              if (workOrderCode) apiParams.work_order_code = workOrderCode;
              if (workOrderName) apiParams.work_order_name = workOrderName;
            }

            const { from: reportedAtStart, to: reportedAtEnd } = pickSearchDateTimeRange(
              searchFormValues,
              'reported_at_start',
              'reported_at_end',
              'reported_at_range',
            );
            if (reportedAtStart) {
              apiParams.reported_at_start = reportedAtStart;
              apiParams.reported_at_end = reportedAtEnd;
            }

            const result = await reportingApi.list(apiParams);
            const raw = (result.data || []) as ReportingRecord[];
            const data = meta?.purpose === 'prefetch'
              ? raw
              : await enrichReportingRecordsWithCustomFields(raw);
            return {
              data,
              success: result.success,
              total: result.total || 0,
            };
          } catch (error: any) {
            messageApi.error(error.message || t('app.kuaizhizao.workReporting.listLoadFailed'));
            return { data: [], success: false, total: 0 };
          }
        }}
        onTableDataChange={(rows) => {
          tableRowsRef.current = rows;
        }}
        enableRowSelection={true}
        selectedRowKeys={selectedRowKeys}
        onRowSelectionChange={setSelectedRowKeys}
        showCreateButton={false}
        showSyncButton={toolbarSyncPush.hubVisible}
        onSync={() => undefined}
        syncToolbarExtra={
          toolbarSyncPush.hubVisible
            ? () => (
                <SyncPushHubButton
                  syncEnabled={toolbarSyncPush.syncEnabled}
                  pushEnabled={toolbarSyncPush.pushEnabled}
                  historySourceType="reporting_record"
                  historyTargetProfiles={['kingdee_prd_morpt']}
                  size="middle"
                  wrapButton={(hubButton) => (
                    <SyncFreshnessBadge
                      getBinding={loadReportingSyncBinding}
                      refreshKey={syncFreshnessKey}
                    >
                      {hubButton}
                    </SyncFreshnessBadge>
                  )}
                  renderSyncPanel={({ active, close }) => (
                    <ReportingSyncFromSourceModal
                      contentOnly
                      open={active}
                      onClose={close}
                      onComplete={() => {
                        handleSyncComplete();
                        close();
                      }}
                    />
                  )}
                  renderPushPanel={({ active, close }) => (
                    <ReportingPushBatchModal
                      embedded
                      open={active}
                      onClose={close}
                      reportingIds={selectedReportingIds}
                      onComplete={() => {
                        handleSyncComplete();
                        close();
                      }}
                    />
                  )}
                />
              )
            : undefined
        }
        showDeleteButton={true}
        deleteButtonText={t('common.delete')}
        onDelete={async (keys) => {
          try {
            for (const id of keys) {
              await reportingApi.delete(String(id));
            }
    messageApi.success(t('common.batchDeleteSuccess', { count: keys.length }));
            setSelectedRowKeys([]);
            if (reportingDetail?.id != null && keys.includes(reportingDetail.id)) {
              setDetailDrawerVisible(false);
              setReportingDetail(null);
            }
            invalidateMenuBadgeCounts();
    actionRef.current?.reload();
            invalidateStatistics();
          } catch (error: any) {
            messageApi.error(error.message || t('common.deleteFailed'));
          }
        }}
        deleteConfirmTitle={(count) => t('app.kuaizhizao.workReporting.deleteSelectedConfirm', { count })}
        toolBarActionsAfterBatch={[
          <UniBatchMenuButton
            key="reporting-batch-actions"
            selectedRowKeys={selectedRowKeys}
            menuItems={reportingToolbarBatchMenuItems}
            buttonText={t('components.uniBatch.batchActions')}
            appendAuditDetail={false}
          />,
        ]}
        onRow={(record) => ({
          onClick: () => void handleDetail(record),
          style: { cursor: 'pointer' },
        })}
        toolBarRender={() => [
          <UniPullCreateToolbar
            key="create-reporting-with-pull"
            compactKey="create-reporting-with-pull"
            createLabel={createButtonLabel}
            onCreate={handleNewReporting}
            menuItems={[
              { type: 'divider', key: 'copy-selected-divider' },
              {
                key: 'copy-selected',
                label: t('app.kuaizhizao.workReporting.copySelectedCreate'),
                disabled: selectedRecordsForBatch.length !== 1,
                onClick: () => {
                  const row = selectedRecordsForBatch[0];
                  const woId = Number(row?.work_order_id);
                  const opId = Number((row as { operation_id?: number })?.operation_id);
                  if (!Number.isFinite(woId) || !Number.isFinite(opId)) {
                    messageApi.warning(t('app.kuaizhizao.workReporting.workOrderOrOperationMissing'));
                    return;
                  }
                  navigate(reportingCreatePath(woId, opId));
                },
              },
            ]}
          />,
          <UniBatchMenuButton
            key="reporting-submit"
            selectedRowKeys={selectedRowKeys}
            menuItems={reportingToolbarAuditMenus.submitItems}
            buttonText={t('common.submit')}
          />,
          <UniBatchMenuButton
            key="reporting-audit"
            selectedRowKeys={selectedRowKeys}
            menuItems={reportingToolbarAuditMenus.auditItems}
            buttonText={t('components.uniAction.audit')}
          />,
        ]}
      />

      <UniPullQueryModal<PullReportingOperationCandidate>
        open={pullFromWorkOrderQuery.open}
        title={t('app.kuaizhizao.workReporting.pullSelectSource')}
        onCancel={pullFromWorkOrderQuery.closeModal}
        onOk={pullFromWorkOrderQuery.handleConfirm}
        rowKey="pull_row_key"
        isRowDisabled={pullFromWorkOrderQuery.isRowDisabled}
        columns={[
          { title: t('app.kuaizhizao.workReporting.colWorkOrderCode'), dataIndex: 'code', width: 180, ellipsis: true },
          {
            title: t('app.kuaizhizao.workReporting.colWorkOrderName'),
            dataIndex: 'name',
            width: 220,
            ellipsis: true,
            render: (_, row) => resolveWorkOrderDisplayName(row) || '—',
          },
          {
            title: t('app.kuaizhizao.workReporting.formOperation'),
            key: 'operation_display',
            width: 220,
            ellipsis: true,
            render: (_, row) => `${row.operation_name || '-'} (${row.operation_code || '-'})`,
          },
          {
            title: t('field.operation.reportingType'),
            dataIndex: 'reporting_type',
            width: 120,
            render: (value: string | undefined) => renderOperationReportingTypeMarker(t, value),
          },
          {
            title: t('app.kuaizhizao.workReporting.pullColPlanQty'),
            dataIndex: 'quantity',
            width: 100,
            align: 'right',
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.workReporting.pullColOverReportQty'),
            key: 'over_report_quantity',
            width: 110,
            align: 'right',
            render: (_, row) => {
              const plan = Number(row.quantity ?? 0) || 0;
              const cap = Number(row.reportable_quantity_cap ?? 0) || 0;
              return formatQuantity(Math.max(0, cap - plan));
            },
          },
          {
            title: t('app.kuaizhizao.workReporting.pullColReportCap'),
            dataIndex: 'reportable_quantity_cap',
            width: 100,
            align: 'right',
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.workReporting.pullColReported'),
            dataIndex: 'reportable_quantity_pushed',
            width: 100,
            align: 'right',
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.workReporting.pullColReportable'),
            dataIndex: 'reportable_quantity_max',
            width: 100,
            align: 'right',
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.workOrder.colPlannedStart'),
            dataIndex: 'planned_start_date',
            width: 160,
            render: (v) => (v ? formatDateTime(v, 'YYYY-MM-DD HH:mm:ss') : '-'),
          },
        ]}
        dataSource={pullFromWorkOrderQuery.dataSource}
        loading={pullFromWorkOrderQuery.loading}
        confirmLoading={pullFromWorkOrderQuery.confirmLoading}
        selectionType={pullFromWorkOrderQuery.selectionType}
        selectedRowKeys={pullFromWorkOrderQuery.selectedRowKeys}
        selectedRows={pullFromWorkOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromWorkOrderQuery.handleSelectedRowKeysChange}
        searchDraft={pullFromWorkOrderQuery.searchDraft}
        onSearchDraftChange={pullFromWorkOrderQuery.setSearchDraft}
        onSearchApply={pullFromWorkOrderQuery.handleSearchApply}
        onSearchClear={pullFromWorkOrderQuery.handleSearchClear}
        appliedKeyword={pullFromWorkOrderQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.workReporting.formWorkOrderPlaceholder')}
        scopeOptions={pullFromWorkOrderQuery.scopeOptions}
        scope={pullFromWorkOrderQuery.scope}
        onScopeChange={pullFromWorkOrderQuery.handleScopeChange}
        page={pullFromWorkOrderQuery.page}
        pageSize={pullFromWorkOrderQuery.pageSize}
        total={pullFromWorkOrderQuery.total}
        onPageChange={pullFromWorkOrderQuery.handlePageChange}
        okText={t('common.next')}
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        tableScroll={{ x: 1480, y: 360 }}
      />

      {/* 创建报废记录Modal */}
      <FormModalTemplate
        title={t('app.kuaizhizao.workReporting.scrapModalTitle')}
        open={scrapModalVisible}
        onClose={() => {
          setScrapModalVisible(false);
          setCurrentReportingRecord(null);
          scrapFormRef.current?.resetFields();
        }}
        onFinish={handleSubmitScrap}
        formRef={scrapFormRef}
        {...MODAL_CONFIG}
      >
        {currentReportingRecord && (
          <>
            <Card size="small" style={{ marginBottom: 16 }}>
              <Row gutter={16}>
                <Col span={12}>
                  <div>{t('app.kuaizhizao.workReporting.scrapWorkOrderCode')}{currentReportingRecord.work_order_code}</div>
                </Col>
                <Col span={12}>
                  <div>{t('app.kuaizhizao.workReporting.scrapOperation')}{currentReportingRecord.operation_name}</div>
                </Col>
                <Col span={12} style={{ marginTop: 8 }}>
                  <div>{t('app.kuaizhizao.workReporting.scrapUnqualifiedQty')}{currentReportingRecord.unqualified_quantity}</div>
                </Col>
              </Row>
            </Card>
            <ProFormDigit
              name="scrap_quantity"
              label={t('app.kuaizhizao.workReporting.scrapQuantity')}
              placeholder={t('app.kuaizhizao.workReporting.scrapQuantityRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.scrapQuantityRequired') }]}
              min={0}
              max={currentReportingRecord.unqualified_quantity}
              fieldProps={{ precision: 2 }}
            />
            <ProFormSelect
              name="scrap_type"
              label={t('app.kuaizhizao.workReporting.scrapType')}
              placeholder={t('app.kuaizhizao.workReporting.scrapTypeRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.scrapTypeRequired') }]}
              options={[
                { label: t('app.kuaizhizao.workReporting.scrapTypeProcess'), value: 'process' },
                { label: t('app.kuaizhizao.workReporting.scrapTypeMaterial'), value: 'material' },
                { label: t('app.kuaizhizao.workReporting.scrapTypeQuality'), value: 'quality' },
                { label: t('app.kuaizhizao.workReporting.scrapTypeEquipment'), value: 'equipment' },
                { label: t('app.kuaizhizao.workReporting.scrapTypeOther'), value: 'other' },
              ]}
            />
            <ProFormTextArea
              name="scrap_reason"
              label={t('app.kuaizhizao.workReporting.scrapReason')}
              placeholder={t('app.kuaizhizao.workReporting.scrapReasonRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.scrapReasonRequired') }]}
              fieldProps={{ rows: 3 }}
            />
            <ProFormDigit
              name="unit_cost"
              label={t('app.kuaizhizao.workReporting.unitCostOptional')}
              placeholder={t('app.kuaizhizao.workReporting.unitCostPlaceholder')}
              min={0}
              fieldProps={{ precision: 2 }}
            />
            <ProFormTextArea
              name="remarks"
              label={t('app.kuaizhizao.workReporting.remarksOptional')}
              placeholder={t('app.kuaizhizao.workReporting.formRemarksPlaceholder')}
              fieldProps={{ rows: 2 }}
            />
          </>
        )}
      </FormModalTemplate>

      {/* 创建不良品记录Modal */}
      <FormModalTemplate
        title={t('app.kuaizhizao.workReporting.defectModalTitle')}
        open={defectModalVisible}
        onClose={() => {
          setDefectModalVisible(false);
          setCurrentReportingRecordForDefect(null);
          defectFormRef.current?.resetFields();
        }}
        onFinish={handleSubmitDefect}
        formRef={defectFormRef}
        {...MODAL_CONFIG}
      >
        {currentReportingRecordForDefect && (
          <>
            <Card size="small" style={{ marginBottom: 16 }}>
              <Row gutter={16}>
                <Col span={12}>
                  <div>{t('app.kuaizhizao.workReporting.scrapWorkOrderCode')}{currentReportingRecordForDefect.work_order_code}</div>
                </Col>
                <Col span={12}>
                  <div>{t('app.kuaizhizao.workReporting.scrapOperation')}{currentReportingRecordForDefect.operation_name}</div>
                </Col>
                <Col span={12} style={{ marginTop: 8 }}>
                  <div>{t('app.kuaizhizao.workReporting.scrapUnqualifiedQty')}{currentReportingRecordForDefect.unqualified_quantity}</div>
                </Col>
              </Row>
            </Card>
            <ProFormDigit
              name="defect_quantity"
              label={t('app.kuaizhizao.workReporting.defectQuantity')}
              placeholder={t('app.kuaizhizao.workReporting.defectQuantityRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.defectQuantityRequired') }]}
              min={0}
              max={currentReportingRecordForDefect.unqualified_quantity}
              fieldProps={{ precision: 2 }}
            />
            <ProFormSelect
              name="defect_type"
              label={t('app.kuaizhizao.workReporting.defectType')}
              placeholder={t('app.kuaizhizao.workReporting.defectTypeRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.defectTypeRequired') }]}
              options={[
                { label: t('app.kuaizhizao.workReporting.defectTypeDimension'), value: 'dimension' },
                { label: t('app.kuaizhizao.workReporting.defectTypeAppearance'), value: 'appearance' },
                { label: t('app.kuaizhizao.workReporting.defectTypeFunction'), value: 'function' },
                { label: t('app.kuaizhizao.workReporting.defectTypeMaterial'), value: 'material' },
                { label: t('app.kuaizhizao.workReporting.defectTypeOther'), value: 'other' },
              ]}
            />
            <ProFormTextArea
              name="defect_reason"
              label={t('app.kuaizhizao.workReporting.defectReason')}
              placeholder={t('app.kuaizhizao.workReporting.defectReasonRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.defectReasonRequired') }]}
              fieldProps={{ rows: 3 }}
            />
            <ProFormSelect
              name="disposition"
              label={t('app.kuaizhizao.workReporting.disposition')}
              placeholder={t('app.kuaizhizao.workReporting.dispositionRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.dispositionRequired') }]}
              options={[
                { label: t('app.kuaizhizao.workReporting.dispositionQuarantine'), value: 'quarantine' },
                { label: t('app.kuaizhizao.workReporting.dispositionRework'), value: 'rework' },
                { label: t('app.kuaizhizao.workReporting.dispositionScrap'), value: 'scrap' },
                { label: t('app.kuaizhizao.workReporting.dispositionAccept'), value: 'accept' },
                { label: t('app.kuaizhizao.quality.common.disposal.downgrade'), value: 'downgrade' },
                { label: t('app.kuaizhizao.workReporting.dispositionOther'), value: 'other' },
              ]}
            />
            <DispositionConditionalFields />
            <ProFormDependency name={['disposition']}>
              {({ disposition }) => (
                <ProFormTextArea
                  name="remarks"
                  label={t('app.kuaizhizao.workReporting.remarksOptional')}
                  placeholder={t('app.kuaizhizao.workReporting.formRemarksPlaceholder')}
                  fieldProps={{ rows: 2 }}
                  rules={
                    disposition === 'other'
                      ? [
                          {
                            required: true,
                            message: t('app.kuaizhizao.quality.common.validation.requiredOtherRemarks'),
                          },
                        ]
                      : undefined
                  }
                />
              )}
            </ProFormDependency>
          </>
        )}
      </FormModalTemplate>

      {/* 修正报工数据Modal */}
      <FormModalTemplate
        title={t('app.kuaizhizao.workReporting.correctModalTitle')}
        open={correctModalVisible}
        grid
        onClose={() => {
          setCorrectModalVisible(false);
          setCurrentReportingRecordForCorrect(null);
          setCorrectFormInitialValues(undefined);
          setCorrectMaxReportedQuantity(null);
          correctModalProxyWorkerRef.current = null;
          correctModalTeamRef.current = null;
          correctFormRef.current?.resetFields();
        }}
        onFinish={handleSubmitCorrect}
        formRef={correctFormRef}
        initialValues={correctFormInitialValues}
        {...MODAL_CONFIG}
      >
        {currentReportingRecordForCorrect && (
          <>
            <Col span={24}>
              <Card size="small" style={{ marginBottom: 16 }}>
                <Descriptions column={3} size="small">
                  <Descriptions.Item label={t('app.kuaizhizao.workReporting.scrapWorkOrderCode')}>
                    {currentReportingRecordForCorrect.work_order_code || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('app.kuaizhizao.workReporting.scrapOperation')}>
                    {currentReportingRecordForCorrect.operation_name || '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label={t('app.kuaizhizao.workReporting.colReportedAt')}>
                    {currentReportingRecordForCorrect.reported_at
                      ? formatDateTime(currentReportingRecordForCorrect.reported_at, 'YYYY-MM-DD HH:mm')
                      : '—'}
                  </Descriptions.Item>
                </Descriptions>
              </Card>
            </Col>
            <ReportingProducerField
              colProps={{ span: 16 }}
              defaultBadgeUserIds={
                currentReportingRecordForCorrect.worker_id
                  ? [Number(currentReportingRecordForCorrect.worker_id)]
                  : undefined
              }
              onWorkerChange={(u) => {
                correctModalProxyWorkerRef.current = u;
              }}
              onTeamChange={(team) => {
                correctModalTeamRef.current = team;
              }}
            />
            <ProFormDateTimePicker
              name="reported_at"
              label={t('app.kuaizhizao.workReporting.colReportedAt')}
              placeholder={t('app.kuaizhizao.reworkOrder.formReportedAtRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.reworkOrder.formReportedAtRequired') }]}
              fieldProps={{
                format: 'YYYY-MM-DD HH:mm',
                style: { width: '100%' },
              }}
              colProps={{ span: 8 }}
            />
            <ProFormDigit
              name="reported_quantity"
              label={t('app.kuaizhizao.workReporting.colReportedQty')}
              placeholder={t('app.kuaizhizao.workReporting.formReportedQtyRequired')}
              rules={[
                { required: true, message: t('app.kuaizhizao.workReporting.formReportedQtyRequired') },
                {
                  validator: (_: unknown, value: number) => {
                    if (
                      correctMaxReportedQuantity != null &&
                      value != null &&
                      Number(value) > correctMaxReportedQuantity + 1e-9
                    ) {
                      return Promise.reject(
                        new Error(
                          t('apps.kuaizhizao.workOrder.quickReport.exceedEffectiveSubmit', {
                            max: correctMaxReportedQuantity,
                          }),
                        ),
                      );
                    }
                    return Promise.resolve();
                  },
                },
              ]}
              min={0}
              max={correctMaxReportedQuantity ?? undefined}
              fieldProps={{ precision: 2 }}
              colProps={{ span: 8 }}
            />
            <ProFormDigit
              name="qualified_quantity"
              label={t('app.kuaizhizao.workReporting.colQualifiedQty')}
              placeholder={t('app.kuaizhizao.workReporting.formQualifiedQtyRequired')}
              rules={[
                { required: true, message: t('app.kuaizhizao.workReporting.formQualifiedQtyRequired') },
                ({ getFieldValue }: { getFieldValue: (name: string) => number }) => ({
                  validator: (_: any, value: number) => {
                    const reportedQuantity = getFieldValue('reported_quantity');
                    if (reportedQuantity !== undefined && value > reportedQuantity) {
                      return Promise.reject(new Error(t('app.kuaizhizao.workReporting.qualifiedExceedsReported')));
                    }
                    return Promise.resolve();
                  },
                }),
              ]}
              min={0}
              max={correctMaxReportedQuantity ?? undefined}
              fieldProps={{ precision: 2 }}
              colProps={{ span: 8 }}
            />
            <ProFormDigit
              name="unqualified_quantity"
              label={t('app.kuaizhizao.workReporting.colUnqualifiedQty')}
              placeholder={t('app.kuaizhizao.workReporting.unqualifiedQtyRequired')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.unqualifiedQtyRequired') }]}
              min={0}
              max={correctMaxReportedQuantity ?? undefined}
              fieldProps={{ precision: 2 }}
              colProps={{ span: 8 }}
            />
            <ReportingWorkTimeFields colProps={{ span: 8 }} />
            <ProFormTextArea
              name="correction_reason"
              label={t('app.kuaizhizao.workReporting.correctionReason')}
              placeholder={t('app.kuaizhizao.workReporting.correctionReasonPlaceholder')}
              rules={[{ required: true, message: t('app.kuaizhizao.workReporting.correctionReasonRequired') }]}
              fieldProps={{ rows: 3 }}
              colProps={{ span: 24 }}
            />
            <ProFormTextArea
              name="remarks"
              label={t('app.kuaizhizao.workReporting.remarksOptional')}
              placeholder={t('app.kuaizhizao.workReporting.formRemarksPlaceholder')}
              fieldProps={{ rows: 2 }}
              colProps={{ span: 24 }}
            />
          </>
        )}
      </FormModalTemplate>


      <DetailDrawerTemplate
        title={`${t('app.kuaizhizao.workReporting.detailTitle')}${reportingDetail?.work_order_code ? ` - ${reportingDetail.work_order_code}` : ''}`}
        open={detailDrawerVisible}
        zIndex={reportingDetailDrawerZIndex}
        onClose={() => {
          setDetailDrawerVisible(false);
          setReportingDetail(null);
          setDetailMaterialBindings([]);
          resetReportingDetailFieldValues();
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        extra={
          reportingDetail ? (
            <UniWorkflowActions
              {...rowActionKind('skip')}
              record={reportingDetail}
              resourcePrefix={REPORTING_RESOURCE}
              entityName={t('app.kuaizhizao.workReporting.entityName')}
              theme="default"
              {...reportingRecordUniAuditProps(reportingDetail as unknown as Record<string, unknown>)}
              onSuccess={() => handleReportingWorkflowSuccess(reportingDetail)}
            />
          ) : null
        }
        collaborationTitleSuffix={
          reportingDetail && reportingShowNextInTitle ? (
            <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
              {t('common.next')}：
              {reportingNextSteps!.join(t('components.uniLifecycle.nextStepSeparator'))}
            </Typography.Text>
          ) : undefined
        }
        collaborationAuditRecord={reportingDetail as AuditPhaseRecord | null}
        basic={
          reportingDetail ? (
            <>
              <Descriptions
                column={3}
                size="small"
                items={timeconfigBasicItems}
              />
              {hasCustomFieldsDetailContent(reportingListCustomFields, reportingDetailCustomFieldValues) ? (
                <div style={{ marginTop: 16 }}>
                  <CustomFieldsDetailSection
                    customFields={reportingListCustomFields}
                    customFieldValues={reportingDetailCustomFieldValues}
                  />
                </div>
              ) : null}
            </>
          ) : undefined
        }
        collaboration={
          reportingDetail && (reportingDetailLifecycle?.mainStages ?? []).length > 0 ? (
            <UniLifecycleStepper
              steps={reportingDetailLifecycle!.mainStages ?? []}
              status={reportingDetailLifecycle!.status}
              showLabels
              nextStepSuggestions={reportingDetailLifecycle!.nextStepSuggestions}
              hideNextStepSuggestions={reportingShowNextInTitle}
            />
          ) : null
        }
        supplementary={
          reportingDetail?.sop_parameters && Object.keys(reportingDetail.sop_parameters).length > 0 ? (
            <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>
              {JSON.stringify(reportingDetail.sop_parameters, null, 2)}
            </pre>
          ) : undefined
        }
        supplementaryTitle={t('app.kuaizhizao.workReporting.sopParameters')}
        supplementaryVisible={Boolean(
          reportingDetail?.sop_parameters && Object.keys(reportingDetail.sop_parameters).length > 0,
        )}
        linesTitle={t('app.kuaizhizao.workReporting.sectionDetailInfo')}
        lines={
          reportingDetail ? (
            detailMaterialBindings.length > 0 ? (
              <Table
                size="small"
                tableLayout="fixed"
                style={{ minWidth: REPORTING_DETAIL_BINDINGS_MIN_WIDTH }}
                columns={[
                  { title: t('app.kuaizhizao.workReporting.bindingColType'), dataIndex: 'binding_type', width: 100, ellipsis: true },
                  { title: t('app.kuaizhizao.workReporting.bindingColMaterialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.workReporting.bindingColMaterialName'), dataIndex: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', width: 100, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.workReporting.bindingColWarehouse'), dataIndex: 'warehouse_name', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.workReporting.bindingColMethod'), dataIndex: 'binding_method', width: 100 },
                ]}
                dataSource={detailMaterialBindings}
                pagination={false}
                rowKey={(r: { id?: number; material_code?: string; binding_type?: string }) =>
                  String(r.id ?? `${r.material_code}-${r.binding_type}`)
                }
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.workReporting.noMaterialBindings')} />
            )
          ) : undefined
        }
        timeline={
          reportingDetail ? (
            reportingTracking.data && !reportingTracking.loading ? (
              <DocumentTrackingTimelineBody data={reportingTracking.data} />
            ) : reportingTracking.error ? (
              <Typography.Text type="danger">{reportingTracking.error}</Typography.Text>
            ) : !reportingTracking.loading ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.workReporting.noOperationLog')} />
            ) : null
          ) : undefined
        }
        traceDocument={
          reportingDetail?.id != null
            ? {
                documentType: 'reporting_record',
                documentId: reportingDetail.id,
                selfDocumentId: reportingDetail.id,
                renderBriefActions: (doc) => (
                  <WarehouseTraceBriefPrimaryActions
                    doc={doc}
                    t={t}
                    navigate={navigate}
                    closeDrawer={() => {
                      setDetailDrawerVisible(false);
                      setReportingDetail(null);
                      setDetailMaterialBindings([]);
                    }}
                  />
                ),
              }
            : undefined
        }
      />

    </ListPageTemplate>
    </>
  );
};

export default ReportingPage;
