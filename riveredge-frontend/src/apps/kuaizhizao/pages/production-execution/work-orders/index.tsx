/**
 * 工单管理页面
 *
 * 提供工单的 CRUD 功能，包括列表展示、创建、编辑、删除等操作。
 * 支持MTS/MTO模式工单管理。
 * 支持工单拆分、冻结、优先级管理、合并、工序修改等高级功能。
 *
 * Author: Luigi Lu
 * Date: 2026-01-05
 */

import React, { useRef, useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react'
import { DatePicker } from 'antd'
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
const { RangePicker } = DatePicker
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision'
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry'
import {
  ActionType,
  ProColumns,
  ProFormText,
  ProFormSelect,
  ProFormDatePicker,
  ProFormDateRangePicker,
  ProFormDigit,
  ProFormTextArea,
  ProFormRadio,
  ProFormSwitch,
  ProForm,
  ProFormGroup,
  ProFormDependency,
  ProFormItem,
  ProFormField,
} from '@ant-design/pro-components'
import {
  App,
  Button,
  ConfigProvider,
  Tag,
  Space,
  Modal,
  Card,
  Row,
  Col,
  Table,
  InputNumber,
  Popconfirm,
  Select,
  Progress,
  Spin,
  Input,
  Form,
  theme,
  Typography,
  Empty,
  Dropdown,
  List,
  Switch,
  Statistic,
  Alert,
  Tooltip,
  Tabs,
} from 'antd'
import type { GlobalToken } from 'antd/es/theme/interface'
import {
  PlusOutlined,
  EditOutlined,
  EyeOutlined,
  RightOutlined,
  PlayCircleOutlined,
  QrcodeOutlined,
  DeleteOutlined,
  PrinterOutlined,
  StopOutlined,
  TeamOutlined,
  ShoppingOutlined,
  FileTextOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  InboxOutlined,
  SendOutlined,
  RetweetOutlined,
  SplitCellsOutlined,
  GroupOutlined,
  FlagOutlined,
  LockOutlined,
  UnlockOutlined,
  MoreOutlined,
  QuestionCircleOutlined,
  ArrowLeftOutlined,
} from '@ant-design/icons'
import { UniTable, type UniTableRequestMeta } from '../../../../../components/uni-table'
import { UniTableToolbarSwitch } from '../../../../../components/uni-table/UniTableToolbarSwitch'
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki'
import { LinkedDocumentCode } from '../../../../../components/linked-document-code'
import {
  UniBatchButton,
  UniBatchMenuButton,
  UniCapabilityBatchButton,
  pickCapability,
  runCapabilityBatchLoop,
  withDocumentSubmitCombinedItem,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch'
import {
  UniTableStackedPrimaryCell,
  UniTableStackedLineBadge,
  UNI_TABLE_STACKED_IDENTITY_CLASS,
  UNI_TABLE_STACKED_BADGE_DATETIME_COLUMN_DEFAULTS,
  UNI_TABLE_OPERATION_STEPS_COLUMN_MIN_WIDTH,
} from '../../../../../components/uni-table/stackedPrimaryColumn'
import { renderExternalSyncPrimaryExtra } from '../../../../../components/external-sync-source/ExternalSyncSourceIcon'
import { SyncPushHubButton } from '../../../../../components/sync-push-hub'
import { useToolbarSyncPushFlags } from '../../../../../hooks/useToolbarSyncPushFlags'
import { useUserPreferenceStore } from '../../../../../stores/userPreferenceStore'
import { useConfigStore } from '../../../../../stores/configStore'
import {
  fetchWorkOrderListForTable,
  hydrateDefaultWorkOrderListPageFromSession,
  prefetchDefaultWorkOrderList,
  resolveDissolvableWorkOrderGroupIdsFromRowKeys,
  resolveMergeableWorkOrderIdsFromRowKeys,
  resolveWorkOrderGroupIdFromListRow,
  resolveWorkOrderIdsFromListRowKeys,
  isWorkOrderListRowPrintTarget,
  WORK_ORDER_LIST_STALE_MS,
  WORK_ORDER_LIST_UNITABLE_QUERY_KEY,
} from './workOrderListTable'
import {
  collectDefaultExpandedWorkOrderTreeKeys,
  isBomTreeWorkOrderGroup,
  WORK_ORDER_GROUP_ROW_KIND,
} from './workOrderListGroupTree'
import { ThemedSegmented } from '../../../../../components/themed-segmented'
import {
  FORM_FIELD_TITLE_SEGMENTED_CLASS,
  FormFieldTitleSegmentedRow,
} from '../../../../../components/form-field-title-segmented'
const SyncFreshnessBadge = lazy(() =>
  import('../../../../../components/sync-from-source-modal/SyncFreshnessBadge'),
)
const WorkOrderSyncFromSourceModal = lazy(
  () => import('./WorkOrderSyncFromSourceModal'),
)
const WorkOrderPushToKingdeeModal = lazy(
  () => import('./WorkOrderPushToKingdeeModal'),
)
import {
  ListPageTemplate,
  FormModalTemplate,
  DetailDrawerActions,
  MODAL_CONFIG,
  TOUCH_SCREEN_CONFIG,
  type StatCard,
  DocumentFormPageLayout,
  DocumentFormPageHeaderActions,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  DetailDrawerSection,
} from '../../../../../components/layout-templates'
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab'

/** React.Children.toArray 不会拆开 Fragment，标记要先摊平才能按明细/附件切开 */
function flattenWorkOrderFormNodes(nodes: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = []
  React.Children.forEach(nodes, (node) => {
    if (React.isValidElement(node) && node.type === React.Fragment) {
      out.push(...flattenWorkOrderFormNodes((node.props as { children?: React.ReactNode }).children))
      return
    }
    out.push(node)
  })
  return out
}

function WorkOrderTabGroups({
  enabled,
  children,
}: {
  enabled: boolean
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  if (!enabled) {
    return <>{children}</>
  }
  const items = flattenWorkOrderFormNodes(children)
  const markerIndex = (name: string) =>
    items.findIndex(
      (node) =>
        React.isValidElement(node) &&
        (node.props as { 'data-wo-section'?: string })['data-wo-section'] === name,
    )
  const linesAt = markerIndex('lines')
  const attachmentsAt = markerIndex('attachments')
  const basic = linesAt >= 0 ? items.slice(0, linesAt) : items
  const lines =
    linesAt >= 0 ? items.slice(linesAt + 1, attachmentsAt >= 0 ? attachmentsAt : undefined) : null
  const attachments = attachmentsAt >= 0 ? items.slice(attachmentsAt + 1) : null
  return (
    <>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
        <div className="document-form-untitled-groups">
          <div className="document-form-untitled-group wo-tab-basic">{basic}</div>
        </div>
      </DetailDrawerSection>
      {lines != null ? (
        <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
          {lines}
        </DetailDrawerSection>
      ) : null}
      {attachments != null ? (
        <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionAttachments')} marginBottom={0}>
          {attachments}
        </DetailDrawerSection>
      ) : null}
    </>
  )
}

import { UniPullCreateToolbar } from '../../../../../components/uni-pull'
import {
  UniPullQueryModal,
  UNI_PULL_QUERY_MAX_FETCH_LIMIT,
  filterByPullScope,
  isPullableScope,
  isPullOpenLineSelectable,
  pagePullCandidates,
  paginatePullRows,
  renderPullCapabilityTag,
  renderPullQueryDocStatus,
  renderPullQueryReviewStatus,
  toUniPullQueryHttpParams,
  useUniPullQuery,
  buildPullQueryMaterialIdentityColumn,
  buildPullQueryPartnerDocumentColumn,
} from '../../../../../components/uni-pull-query'
import { buildUniPushMenuItems, buildUniPushToolbarDisabledReason, UniPushToolbarButton } from '../../../../../components/uni-push'
import { useCustomFields } from '../../../../../hooks/useCustomFields'
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList'
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions'
import {
  demandComputationCapabilityReasonMessage,
  qualityInspectionCapabilityReasonMessage,
  salesOrderCapabilityReasonMessage,
  workOrderBatchCancelAllowed,
  workOrderBatchDeleteAllowed,
  workOrderBatchFreezeAllowed,
  workOrderBatchPrintAllowed,
  workOrderBatchReleaseAllowed,
  workOrderBatchSetPriorityAllowed,
  workOrderBatchPushProductionPickingAllowed,
  workOrderCapabilityReasonMessage,
} from '../../../../../hooks/useDocumentCapabilities'

const WORK_ORDER_RESOURCE = 'kuaizhizao:work-order'
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields'

const WORK_ORDER_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_work_orders'
import { qrcodeApi } from '../../../../../services/qrcode'
import {
  workOrderApi,
  reworkOrderApi,
  outsourceOrderApi,
  getWorkOrderStatistics,
  productionControlApi,
  reportingApi,
} from '../../../services/production'
import { getWorkOrderSyncBinding } from '../../../services/work-order'
import { UniDropdown } from '../../../../../components/uni-dropdown'
import { listSalesOrders } from '../../../services/sales'
import {
  getSalesOrder,
  listSalesOrderWorkOrderPullLines,
  previewPushSalesOrderToWorkOrder,
  pushSalesOrderToWorkOrder,
  resolveWorkOrderDefaultPushQuantity,
  type SalesOrderWorkOrderPullLine,
} from '../../../services/sales-order'
import { listSalesForecasts } from '../../../services/sales-forecast'
import {
  listDemandPlanWorkOrderPullLines,
  type DemandPlanWorkOrderPullLine,
} from '../../../services/demand'
import {
  listWorkOrderPullComputations,
  getPushPreview,
  generateOrdersFromComputation,
  type PushPreview,
} from '../../../services/demand-computation'
import { demandPushPreviewRowKey } from '../../plan-management/demand-computation/demandPushPreviewFilter'
import {
  DirectPushBomVersionFields,
  type DirectPushBomMaterialRow,
  type DirectPushBomParams,
} from '../../../components/direct-push-bom-version/DirectPushBomVersionFields'
import {
  buildDirectPushBomPayload,
  defaultMaterialBomVersionsFromRows,
  loadDirectPushBomMaterials,
} from '../../../components/direct-push-bom-version/loadDirectPushBomMaterials'
import { operationApi, processRouteApi, unwrapProcessPagedList } from '../../../../master-data/services/process'
import { productProcessApi } from '../../../../master-data/services/productProcess'
import {
  workshopApi,
  workCenterApi,
  workGroupApi,
  workstationApi,
  factoryListItems,
} from '../../../../master-data/services/factory'
import type { Workshop, WorkCenter } from '../../../../master-data/types/factory'
import { WorkCenterSelectDropdown } from '../../../../master-data/components/WorkCenterSelectDropdown'
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown'
import { bomApi } from '../../../../master-data/services/material'
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select'
import { getDepartmentTree } from '../../../../../services/department'
import { warehouseApi } from '../../../services/warehouse-execution'
import {
  KUAIZHIZAO_DOC_HOST,
  loadMaterialFormReferenceList,
  loadSupplierFormReferenceList,
  resolveMaterialFormReference,
} from '../../../../../utils/documentFormReferenceLoad'
import {
  collectImportMaterialCodes,
  findMaterialByImportCode,
  normalizeImportMaterialCode,
  resolveMaterialsByCodesForImport,
} from '../../../../master-data/utils/materialImportResolve'
import { OperationPickPanel } from '../../../../master-data/components/OperationSequenceEditor'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import {
  completeDeliveryNodeDocumentLinkIfPending,
  isDeliveryCreateQuery,
  stripDeliveryCreateQuery,
} from '../../delivery-project/shared/deliveryNodeDocumentLink'
import { inboundProductionReturnEntryPath, inboundWorkOrderEntryPath } from '../../warehouse-management/inbound/inboundPaths'
import { outboundWorkOrderEntryPath } from '../../warehouse-management/outbound/outboundPaths'
import { navigateToOutboundHubAfterBatchPicking } from '../../warehouse-management/outbound/outboundHubNavigation'
import { buildDocumentCreateDraftKey, setDocumentFormDraft } from '../../../../../utils/documentFormDraftCache'
import { qualityApi } from '../../../services/production'
import type { PushPreviewResponse } from '../../../services/sales-order'
import { mapOutsourceOptionsToPullPreview } from '../../../utils/outsourceOrderPullPreview'
import {
  consumeDemandComputationToWorkOrderHandoff,
  type DemandComputationToWorkOrderHandoffPayload,
} from '../../../utils/documentFlowHandoff'
import { renderDemandBusinessModeMarkerTag } from '../../../utils/businessMode'
import dayjs from 'dayjs'
import { isPendingReviewStatus } from '../../../constants/documentStatus'
import CodeField from '../../../../../components/code-field'
import { searchUserDisplay, type User } from '../../../../../services/user'
import { displayItemsToUsers } from '../../../../../utils/userDisplay'
import { getEquipmentList } from '../../../../../services/equipment'
import { getMoldList } from '../../../../../services/mold'
import { toolApi } from '../../../services/equipment'
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal'
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
/** 指标卡趋势图：首屏不拉 @ant-design/charts，减少工单页 JS 解析与主线程占用 */
const LazyStatTrendArea = lazy(() =>
  import('../../../../../components/common/StatCardTrendArea').then((m) => ({ default: m.StatCardTrendArea }))
)
const LazyCreateWorkOrderOperationsList = lazy(() => import('./components/WorkOrderCreateDndList'))
const LazyWorkOrderBomLinesDetail = lazy(() => import('./components/WorkOrderBomLinesDetail'))
import {
  bomFormRowsToPreviewPayload,
  mapApiBomLineToFormRow,
  type WorkOrderBomLineRow,
} from './components/WorkOrderBomLinesDetail'
const LazyWorkOrderOperationsEditTable = lazy(() => import('./components/WorkOrderOperationsEditTable'))
const LazyWorkOrderPeerGroupCreateDetail = lazy(
  () => import('./components/WorkOrderPeerGroupCreateDetail')
)
import { EMPTY_PEER_GROUP_ITEM } from './components/WorkOrderPeerGroupCreateDetail'
import {
  buildOperationsForCreatePayload,
  mergeMissingAssignmentFromProductProcess,
  workOrderOperationAssignmentPayload,
} from './workOrderCreateOperations'
import {
  parseWorkOrderOperationsFromRouteSequence,
  workOrderOperationRowFromProductProcessLine,
  workOrderOperationRowFromOperationMaster,
  type WorkOrderOpListContext,
} from './workOrderOperationFromSources'
import {
  pickSalesOrderDeliveryDate,
  toWorkOrderRequiredDateDayjs,
} from './workOrderRequiredDateFromSalesOrder'
const LazyWorkOrderReadinessModal = lazy(() =>
  import('./components/WorkOrderReadinessPopover').then((m) => ({ default: m.WorkOrderReadinessModal })),
)
import { WorkOrderOperationStepsStrip } from './components/WorkOrderOperationStepsStrip'
import EquipmentDispatchPreviewModal from './components/EquipmentDispatchPreviewModal'
import { type EquipmentDispatchSnapshot } from './components/EquipmentDispatchCardPicker'
import EquipmentDispatchSelectModal from './components/EquipmentDispatchSelectModal'
import EquipmentDispatchFieldTrigger from './components/EquipmentDispatchFieldTrigger'
import { equipmentApi } from '../../../services/equipment'
import {
  WorkOrderDetailDrawer,
  WORK_ORDER_WORKFLOW_PROPS,
  type WorkOrderDetailRecord,
} from './components/WorkOrderDetailDrawer'
import WorkOrderTrackingFields from './components/WorkOrderTrackingFields'
import WorkOrderTrackingEditFields from './components/WorkOrderTrackingEditFields'
import WorkOrderCompleteTrackingModal, {
  type WorkOrderTrackingConfirmValues,
} from './components/WorkOrderCompleteTrackingModal'
import {
  asRouteOnlyWorkOrderOperationSteps,
  type WorkOrderOperationStep,
} from './workOrderOperationSteps'
import {
  WORK_ORDER_ROW_EXPAND_STALE_MS,
  parseWorkOrderOperationsBundle,
  patchWorkOrderRowExpandOperation,
  syncWorkOrderRowExpand,
  workOrderRowExpandQueryKey,
  type WorkOrderOperationsBundle,
} from './workOrderRowExpandCache'
import {
  captureWorkOrderListScrollSnapshot,
  reloadWorkOrderListPreservingScroll,
} from './workOrderListScrollPreserve'
const LazyUniMaterialSelect = lazy(() => import('../../../../../components/uni-material-select'))
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker'
import { getWorkOrderLifecycle, buildWorkOrderLifecycleValueEnum, translateWorkOrderLifecycleStatus, LIST_LIFECYCLE_STAGE_FIELD, isWorkOrderPlannedEndOverdue, isWorkOrderPlannedDatesLocked, isWorkOrderPendingReleaseDisplay } from '../../../utils/workOrderLifecycle'
import { getReworkOrderLifecycle } from '../../../utils/reworkOrderLifecycle'
import { getOutsourceOrderLifecycle } from '../../../utils/outsourceOrderLifecycle'
import { commitListPageSearchParams } from '../../../../../utils/listLifecycleStage'
import { useRegisterAiContext } from '../../../../../hooks/useRegisterAiContext';
import { WorkOrderEsopSidebar } from './components/WorkOrderEsopSidebar';
import { OperationInspectionOverviewTooltip } from './components/OperationInspectionOverviewTooltip';
import {
  isOperationAssignedWorkGroup,
  OperationPauseOverviewTooltip,
  OperationTeamMembersTooltip,
} from './components/OperationCardHoverTooltips';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import { UniLifecycle } from '../../../../../components/uni-lifecycle'
import {
  formatOperationInspectionSummary,
  buildProcessInspectionPageUrl,
  getOperationCardPhase,
  getOperationInspectionMode,
  getOperationProgressPercent,
  getOperationQualityMetrics,
  getProcessInspectionCardStatus,
  getProcessInspectionStatusTagColor,
  getRemainingReportableQuantity,
  getStatusReportingCompleteQuantity,
  isOperationEffectivelyCompleted,
  isReportBlockedByUpstreamQc,
  resolveDefaultReportingQuantityFields,
} from '../../../utils/workOrderReporting'
import ReportableQuantityPanel from '../../../components/ReportableQuantityPanel'
import ReportingInboundWarehouseField from '../../../components/ReportingInboundWarehouseField'
import { resolveProxyWorkerFromForm } from '../../../utils/reportingProducerResolve'
import { ReportingProducerField } from '../../../components/ReportingProducerField'
import { ReportingWorkTimeFields } from '../../../components/ReportingWorkTimeFields'
import {
  buildDefaultReportingWorkTime,
  resolveReportingWorkTimeForSubmit,
} from '../../../utils/reportingWorkTime'
import {
  buildLastInboundHintOptions,
  isInboundWarehouseRequiredForLastOperation,
  resolveIsLastOperation,
  resolveLastInboundHint,
  showReportingPostActionNotices,
} from '../../../utils/reportingLastOperation'
import { coerceReportingCreateStrings } from '../../../utils/reportingPayload'
import { getSessionCurrentUser } from '../../../../../utils/sessionCurrentUser'
import type { CurrentUser } from '../../../../../types/api'
import { hasModulePermission } from '../../../../../utils/permissionContract';
import { rowActionKind, rowActionLabelKeep } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { Ungroup } from 'lucide-react';
import { useGlobalStore } from '../../../../../stores'

const dissolveWorkOrderGroupIcon = <Ungroup size={14} strokeWidth={2} aria-hidden />

const WORK_ORDER_STATISTICS_STALE_MS = 60_000
const WORK_ORDER_EXECUTION_CONFIG_STALE_MS = 5 * 60_000

/** 工序开工要求工单已下达或进行中 */
function isWorkOrderReleasedForStart(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase()
  return s === 'released' || s === 'in_progress' || s === '已下达' || s === '执行中'
}
import { getFileDownloadUrl } from '../../../../../services/file'
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField'
import ReworkOrderCreateModal from '../../../components/ReworkOrderCreateModal'
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { buildFutureDateShortcutFieldProps } from '../../../../../utils/futureDatePickerShortcuts'
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../../utils/spreadsheetImportTemplate'
import { IMPORT_YES_NO_OPTIONS } from '../../../../../utils/loadImportDictionaryValues'
import {
  formatBusinessDateOnly,
  formatDateTime,
  formatDateTimeBySiteSetting,
  formatQuantity,
  todaySiteDateString,
} from '../../../../../utils/format'
import {
  convertBaseQtyToProductionDisplay,
  convertProductionInputToBaseQty,
  formatWorkOrderDisplayQuantity,
  resolveWorkOrderFormQuantity,
} from '../../../../../utils/materialScenarioUnit'
import { formatQuantityWithUnit } from '../../../../../utils/materialUnitDisplay'
import type { Material } from '../../../../master-data/types/material'
import { formDateRangeFormItemProps, formDateFormItemProps, toApiDateTimeString } from '../../../../../utils/formDate'
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns'
import { DocumentPushProgressBar, DOCUMENT_PROGRESS_COLUMN_DEFAULTS } from '../../sales-management/shared/DocumentPushProgressBar'
import { resolveDownstreamPushPercent } from '../../sales-management/shared/pushProgress'
import { createListAuditPhaseColumn } from '../../sales-management/shared/listAuditPhaseColumn'
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions'
import { useAuditRequired } from '../../../../../hooks/useAuditRequired'
import { useDeferAfterPaint } from '../../../../../hooks/useDeferAfterPaint'
import { isManualAuditEnabled } from '../../../../../utils/auditMode'
import { getAntdModal } from '../../../../../utils/antdAppApis';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle'
const getFirstNonEmptyString = (...candidates: Array<unknown>): string | undefined => {
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim()
      if (trimmed) return trimmed
    }
  }
  return undefined
}

const extractUploadedAttachmentMeta = (response: any): { uuid?: string; name?: string; url?: string } => {
  if (!response) return {}
  const payload = Array.isArray(response)
    ? response[0]
    : Array.isArray(response?.data)
      ? response.data[0]
      : response?.data || response
  const uuid = getFirstNonEmptyString(
    payload?.uuid,
    payload?.uid,
    payload?.file_uuid,
    payload?.fileUuid,
  )
  const name = getFirstNonEmptyString(
    payload?.original_name,
    payload?.originalName,
    payload?.name,
    payload?.file_name,
    payload?.filename,
  )
  const url = getFirstNonEmptyString(payload?.url, payload?.download_url, payload?.downloadUrl)
  return { uuid, name, url }
}

const mapWorkOrderAttachmentsToUploadList = (attachments: any[] | null | undefined) => {
  return (attachments || []).map((file: any, index: number) => {
    if (typeof file === 'string') {
      const uid = file
      return {
        uid,
        name: `附件${index + 1}`,
        status: 'done' as const,
        url: getFileDownloadUrl(uid),
      }
    }
    const uid = getFirstNonEmptyString(file?.uid, file?.uuid, file?.file_uuid, file?.fileUuid) || `attachment-${index}`
    const name =
      getFirstNonEmptyString(
        file?.name,
        file?.original_name,
        file?.originalName,
        file?.file_name,
        file?.filename,
      ) || `附件${index + 1}`
    const url =
      getFirstNonEmptyString(file?.url, file?.download_url, file?.downloadUrl) ||
      (getFirstNonEmptyString(file?.uid, file?.uuid, file?.file_uuid, file?.fileUuid)
        ? getFileDownloadUrl(getFirstNonEmptyString(file?.uid, file?.uuid, file?.file_uuid, file?.fileUuid)!)
        : undefined)
    return {
      uid,
      name,
      status: 'done' as const,
      url,
    }
  })
}

const normalizeWorkOrderAttachmentsForSave = (attachments: any[] | null | undefined) => {
  return (attachments || [])
    .map((file: any, index: number) => {
      const uploaded = extractUploadedAttachmentMeta(file?.response)
      const uid = uploaded.uuid || getFirstNonEmptyString(file?.uid, file?.uuid, file?.file_uuid, file?.fileUuid)
      const name =
        uploaded.name ||
        getFirstNonEmptyString(file?.name, file?.original_name, file?.originalName, file?.file_name, file?.filename)
      const url =
        uploaded.url ||
        getFirstNonEmptyString(file?.url, file?.download_url, file?.downloadUrl) ||
        (uid ? getFileDownloadUrl(uid) : undefined)
      if (!uid && !name && !url) return null
      return {
        uid: uid || `attachment-${index}`,
        name: name || `附件${index + 1}`,
        status: 'done',
        url,
      }
    })
    .filter(Boolean)
}

interface WorkOrder {
  id?: number
  tenant_id?: number
  code?: string
  name?: string
  product_id?: number
  product_code?: string
  product_name?: string
  quantity?: number
  display_quantity?: number
  displayQuantity?: number
  split_remaining_quantity?: number
  display_split_remaining_quantity?: number
  displaySplitRemainingQuantity?: number
  product_unit?: string
  productUnit?: string
  base_unit?: string
  baseUnit?: string
  unit_to_base_factor?: number
  unitToBaseFactor?: number
  production_mode?: 'MTS' | 'MTO'
  sales_order_id?: number
  sales_order_code?: string
  sales_order_name?: string
  customer_id?: number
  customer_name?: string
  workshop_id?: number
  workshop_name?: string
  work_center_id?: number
  work_center_name?: string
  status?: string
  priority?: string
  review_status?: string
  reviewer_id?: number
  reviewer_name?: string
  review_time?: string
  review_remarks?: string
  planned_start_date?: string
  planned_end_date?: string
  actual_start_date?: string
  actual_end_date?: string
  completed_quantity?: number
  qualified_quantity?: number
  unqualified_quantity?: number
  is_frozen?: boolean
  freeze_reason?: string
  frozen_at?: string
  frozen_by?: number
  frozen_by_name?: string
  allow_operation_jump?: boolean
  over_report_mode?: string
  over_report_value?: number
  manually_completed?: boolean
  remarks?: string
  attachments?: Array<{
    uid?: string
    name?: string
    url?: string
    original_name?: string
    originalName?: string
    file_uuid?: string
    fileUuid?: string
  }>
  created_at?: string
  updated_at?: string
  created_by_name?: string
  updated_by_name?: string
  /** 制造模式定义在物料档案；工单以 product_id 关联「本单制造的产品物料」，接口从该物料 source_config 带出（fabrication / assembly） */
  manufacturing_mode?: 'fabrication' | 'assembly'
  /** 齐套率 (%) */
  readiness_rate?: number
  /** 工序步骤摘要（include_operation_steps=true） */
  operation_steps?: WorkOrderOperationStep[]
  /** 列表行类型 */
  row_kind?: 'work_order' | 'work_order_group' | 'split' | 'rework' | 'outsource'
  /** 主表树形缩进深度（组节点 / BOM / 拆分子行） */
  list_tree_depth?: number
  member_count?: number
  parent_work_order_id?: number
  work_order_group_id?: number
  group_code?: string
  group_name?: string
  group_role?: 'root' | 'component' | 'outsource_component' | string
  bom_parent_work_order_id?: number
  demand_item_id?: number
  supply_mode?: 'stocked' | 'direct' | string
  children?: WorkOrder[]
  rework_type?: string
  rework_operation_names?: string
  operation_name?: string
  supplier_name?: string
  scheduling_score?: number
  scheduling_rank_band?: string
  scheduling_score_breakdown?: Record<string, any>
  picking_score?: number
  picking_rank_band?: string
  picking_score_breakdown?: Record<string, any>
  tracking_mode?: string
  planned_batch_no?: string | null
  confirmed_batch_no?: string | null
  planned_serial_no?: string | null
  confirmed_serial_no?: string | null
  effective_batch_no?: string | null
  effective_serial_no?: string | null
  batch_rule_id?: number | null
  serial_rule_id?: number | null
  serial_split_child_count?: number | null
  allocated_serial_nos?: string[] | null
  product_serial_managed?: boolean | null
  downstream_push_progress?: number
  audit?: {
    entity_type?: string
    phase?: string
    enabled?: boolean
    allowed_actions?: string[]
  }
  capabilities?: {
    release?: { allowed: boolean; reason?: string | null }
    revoke?: { allowed: boolean; reason?: string | null }
    withdraw_manual_complete?: { allowed: boolean; reason?: string | null }
    freeze?: { allowed: boolean; reason?: string | null }
    cancel?: { allowed: boolean; reason?: string | null }
    set_priority?: { allowed: boolean; reason?: string | null }
    print?: { allowed: boolean; reason?: string | null }
  }
}

type PullDemandComputationCandidate = {
  id: number
  computation_code?: string
  business_mode?: string
  computation_status?: string
  created_at?: string
  updated_at?: string
  can_push_work_order?: boolean
  disabled_reason?: string
}


type PullSalesOrderCandidate = SalesOrderWorkOrderPullLine

type PullDemandPlanWorkOrderLine = DemandPlanWorkOrderPullLine

type PullSalesForecastWorkOrderLine = {
  id: string
  forecast_id: number
  forecast_code?: string
  forecast_name?: string
  material_id: number
  material_code?: string
  material_name?: string
  material_spec?: string
  forecast_quantity: number
  forecast_date?: string
  variant_attributes?: Record<string, unknown>
}

function isPullWorkOrderSalesForecastSelectable(record: PullSalesForecastWorkOrderLine): boolean {
  return Number(record.material_id) > 0 && Number(record.forecast_quantity) > 0
}

/** 报工数量框：失焦时若为空则视为未填写，需恢复打开弹窗时的默认值 */
function isBlankNumericInput(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true
  if (typeof value === 'number' && Number.isNaN(value)) return true
  return false
}

/** 报工默认生产人员：优先工序派工，否则当前登录用户 */
function formatOperationAssignedPersonnel(operation?: any): string {
  const workerName = String(operation?.assigned_worker_name || '').trim()
  if (workerName) return workerName
  const teamName = String(operation?.assigned_team_name || '').trim()
  if (teamName) return teamName
  return '-'
}

/** 详情「编辑工序」弹窗回填：字段名与日期类型对齐 ProForm */
function buildWorkOrderOperationFormValues(
  operation: Record<string, unknown> | null | undefined,
): Record<string, unknown> | undefined {
  if (!operation) return undefined
  const toDayjsOrUndef = (value: unknown) => {
    if (value == null || value === '') return undefined
    const parsed = dayjs(value as string | number | Date)
    return parsed.isValid() ? parsed : undefined
  }
  const toNumOrUndef = (value: unknown) => {
    if (value == null || value === '') return undefined
    const n = Number(value)
    return Number.isFinite(n) ? n : undefined
  }
  return {
    operation_id: toNumOrUndef(operation.operation_id ?? operation.operationId),
    operation_code: operation.operation_code ?? operation.operationCode ?? '',
    operation_name: operation.operation_name ?? operation.operationName ?? '',
    workshop_id: toNumOrUndef(operation.workshop_id ?? operation.workshopId),
    workshop_name: operation.workshop_name ?? operation.workshopName ?? '',
    standard_time: toNumOrUndef(operation.standard_time ?? operation.standardTime) ?? 0,
    setup_time: toNumOrUndef(operation.setup_time ?? operation.setupTime) ?? 0,
    planned_start_date: toDayjsOrUndef(
      operation.planned_start_date ?? operation.plannedStartDate,
    ),
    planned_end_date: toDayjsOrUndef(operation.planned_end_date ?? operation.plannedEndDate),
    remarks: operation.remarks ?? '',
  }
}

/** 解析工序已派工人员 ID（兼容旧单人员字段） */
function getOperationAssignedWorkerIds(operation?: any): number[] {
  const raw = operation?.assigned_worker_ids
  if (Array.isArray(raw) && raw.length > 0) {
    const ids = raw
      .map((id: unknown) => Number(id))
      .filter((id: number) => Number.isInteger(id) && id > 0)
    if (ids.length > 0) return ids
  }
  const single = Number(operation?.assigned_worker_id)
  return Number.isInteger(single) && single > 0 ? [single] : []
}

/** 解析工序已派工设备 ID（兼容旧单设备字段） */
function getOperationAssignedEquipmentIds(operation?: any): number[] {
  const raw = operation?.assigned_equipment_ids
  if (Array.isArray(raw) && raw.length > 0) {
    const ids = raw
      .map((id: unknown) => Number(id))
      .filter((id: number) => Number.isInteger(id) && id > 0)
    if (ids.length > 0) {
      return ids
    }
  }
  const single = Number(operation?.assigned_equipment_id)
  return Number.isInteger(single) && single > 0 ? [single] : []
}

/** 报工默认生产人员：优先工序派工，否则当前登录用户 */
function getWorkerInfoForReporting(operation?: any) {
  const user = getSessionCurrentUser() || {}
  if (operation?.assigned_worker_id) {
    return {
      worker_id: operation.assigned_worker_id,
      worker_name: String(
        operation.assigned_worker_name || user.full_name || user.username || '操作员'
      ),
    }
  }
  return {
    worker_id: user.id ?? 0,
    worker_name: String(user.full_name || user.username || '未知'),
  }
}

/** 与业务配置 parameters.reporting.default_production_worker_mode 对齐 */
function pickDefaultProductionWorker(
  mode: string | undefined,
  operation: any,
  currentUser: CurrentUser | null | undefined
): { id: number; full_name: string; username?: string; uuid?: string } {
  const gu = getSessionCurrentUser() || {}
  const curId = Number(currentUser?.id ?? gu.id ?? 0) || 0
  const curName = String(
    currentUser?.full_name || gu.full_name || currentUser?.username || gu.username || '当前用户'
  )
  const curUuid = currentUser?.uuid

  const m = mode || 'auto'
  if (m === 'current_user') {
    return {
      id: curId,
      full_name: curName,
      username: currentUser?.username || gu.username,
      uuid: curUuid,
    }
  }

  if (m === 'operation_assigned') {
    if (operation?.assigned_worker_id) {
      return {
        id: Number(operation.assigned_worker_id),
        full_name: String(operation.assigned_worker_name || curName),
        username: currentUser?.username || gu.username,
        uuid: undefined,
      }
    }
    return {
      id: curId,
      full_name: curName,
      username: currentUser?.username || gu.username,
      uuid: curUuid,
    }
  }

  if (operation?.assigned_worker_id) {
    return {
      id: Number(operation.assigned_worker_id),
      full_name: String(operation.assigned_worker_name || curName),
      username: undefined,
      uuid: undefined,
    }
  }
  const defs = operation?.default_operators
  if (Array.isArray(defs) && defs.length > 0) {
    const d = defs[0]
    return {
      id: Number(d.id),
      full_name: String(d.name || curName),
      username: undefined,
      uuid: d.uuid,
    }
  }
  return {
    id: curId,
    full_name: curName,
    username: currentUser?.username || gu.username,
    uuid: curUuid,
  }
}

function getQuickReportWorkerPayload(
  operation: any,
  proxy: Pick<User, 'id' | 'full_name' | 'username'> | null,
  mode: string | undefined,
  currentUser: CurrentUser | null | undefined
): { worker_id: number; worker_name: string } {
  if (proxy?.id) {
    return {
      worker_id: proxy.id,
      worker_name: String(proxy.full_name || proxy.username || ''),
    }
  }
  const picked = pickDefaultProductionWorker(mode, operation, currentUser)
  return {
    worker_id: picked.id,
    worker_name: String(picked.full_name || picked.username || ''),
  }
}

/** 列表展示：值由后端按工单 product_id → 产品物料上的制造模式定义解析 */
const MANUFACTURING_MODE_TAG_STYLE: React.CSSProperties = {
  margin: 0,
  width: 'fit-content',
  maxWidth: '100%',
}

function manufacturingModeTag(mode: string | undefined | null) {
  if (mode === 'assembly') {
    return (
      <Tag color="cyan" variant="filled" style={MANUFACTURING_MODE_TAG_STYLE}>
        装配型
      </Tag>
    )
  }
  if (mode === 'fabrication') {
    return (
      <Tag color="geekblue" variant="filled" style={MANUFACTURING_MODE_TAG_STYLE}>
        工艺型
      </Tag>
    )
  }
  return <span style={{ color: '#999' }}>—</span>
}

function getProductionModeLabel(mode?: string | null): string {
  return mode === 'MTO' ? '按订单生产' : '按库存生产'
}

function formLabelWithHint(title: string, hint: string): React.ReactNode {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      {title}
      <Tooltip title={hint}>
        <Button
          type="text"
          size="small"
          icon={<QuestionCircleOutlined />}
          aria-label={title}
          style={{ padding: 0, width: 16, height: 16, color: 'var(--ant-color-text-quaternary)' }}
        />
      </Tooltip>
    </span>
  )
}

const MATERIAL_SOURCE_LABEL_KEYS: Record<string, string> = {
  Make: 'app.kuaizhizao.outsourceWorkOrder.sourceTypeMake',
  Buy: 'app.kuaizhizao.outsourceWorkOrder.sourceTypeBuy',
  Phantom: 'app.kuaizhizao.outsourceWorkOrder.sourceTypePhantom',
  Outsource: 'app.kuaizhizao.outsourceWorkOrder.sourceTypeOutsource',
  Configure: 'app.kuaizhizao.outsourceWorkOrder.sourceTypeConfigure',
}

function resolveMaterialSourceValidation(
  sourceType: string | undefined,
  t: (key: string) => string
): {
  sourceType?: string
  sourceTypeName?: string
  validationErrors?: string[]
  canCreateWorkOrder: boolean
} {
  const validationErrors: string[] = []
  let canCreateWorkOrder = true
  if (sourceType === 'Buy') {
    canCreateWorkOrder = false
    validationErrors.push(t('app.kuaizhizao.workOrder.validationMaterialBuy'))
  } else if (sourceType === 'Phantom') {
    canCreateWorkOrder = false
    validationErrors.push(t('app.kuaizhizao.workOrder.validationMaterialPhantom'))
  } else if (sourceType === 'Make') {
    validationErrors.push(t('app.kuaizhizao.workOrder.validationMaterialMake'))
  } else if (sourceType === 'Outsource') {
    validationErrors.push(t('app.kuaizhizao.workOrder.validationMaterialOutsource'))
  } else if (sourceType === 'Configure') {
    validationErrors.push(t('app.kuaizhizao.workOrder.validationMaterialConfigure'))
  }
  const labelKey = sourceType ? MATERIAL_SOURCE_LABEL_KEYS[sourceType] : undefined
  return {
    sourceType,
    sourceTypeName: labelKey ? t(labelKey) : sourceType,
    validationErrors: validationErrors.length > 0 ? validationErrors : undefined,
    canCreateWorkOrder,
  }
}

function resolveWorkOrderManufacturingMode(record: {
  manufacturing_mode?: string | null
  manufacturingMode?: string | null
}): string {
  return record.manufacturing_mode ?? record.manufacturingMode ?? 'fabrication'
}

/** 列表：制造模式 / 生产模式堆叠（上行徽章、下行文案） */
function renderProductionManufacturingStacked(record: {
  production_mode?: string | null
  manufacturing_mode?: string | null
  manufacturingMode?: string | null
}): React.ReactNode {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        minWidth: 0,
        alignItems: 'flex-start',
      }}
    >
      {manufacturingModeTag(resolveWorkOrderManufacturingMode(record))}
      <Typography.Text type="secondary" style={{ fontSize: 12, lineHeight: 1.2 }}>
        {getProductionModeLabel(record.production_mode)}
      </Typography.Text>
    </div>
  )
}

function renderWorkOrderListLifecycle(record: WorkOrder): React.ReactNode {
  const kind = record.row_kind || 'work_order'
  const lifecycle =
    kind === 'rework'
      ? getReworkOrderLifecycle(record as Record<string, unknown>)
      : kind === 'outsource'
        ? getOutsourceOrderLifecycle(record as Record<string, unknown>)
        : getWorkOrderLifecycle(record)
  const activeStage = lifecycle.mainStages?.find((s) => s.status === 'active')
  const displayLabel = activeStage?.label ?? lifecycle.stageName
  return (
    <UniLifecycle
      percent={lifecycle.percent}
      stageName={displayLabel}
      status={lifecycle.status}
      showLabel
      showCircleTooltip
    />
  )
}

function getWorkOrderStackedSecondaryTextStyle(token: GlobalToken): React.CSSProperties {
  return {
    fontSize: token.fontSizeSM,
    fontWeight: 400,
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
  }
}

function getWorkOrderStackedSecondaryTagStyle(token: GlobalToken): React.CSSProperties {
  return {
    margin: 0,
    width: 'fit-content',
    fontSize: token.fontSizeSM,
    lineHeight: 1.2,
    padding: '2px 6px',
    display: 'inline-flex',
    alignItems: 'center',
    boxSizing: 'border-box',
  }
}

const WORK_ORDER_PRIORITY_MAP: Record<string, { text: string; color: string }> = {
  low: { text: '低', color: 'default' },
  normal: { text: '正常', color: 'blue' },
  high: { text: '高', color: 'orange' },
  urgent: { text: '紧急', color: 'red' },
}

function getWorkOrderReadinessStrokeColor(percent: number): string {
  if (percent === 100) return '#52c41a'
  if (percent >= 80) return '#faad14'
  return '#ff4d4f'
}

function renderWorkOrderReadinessRing(rate: number): React.ReactNode {
  const percent = Math.min(100, Math.max(0, Math.round(Number(rate))))
  const stroke = getWorkOrderReadinessStrokeColor(percent)
  // 纯 CSS 圆环：避免每行挂载 antd Progress（低配机列表卡顿主因）
  return (
    <div className="wo-readiness-ring-wrap" aria-label={`${percent}%`}>
      <div
        className="wo-readiness-ring"
        style={{
          background: `conic-gradient(${stroke} ${percent * 3.6}deg, var(--ant-color-fill-secondary) 0)`,
        }}
      >
        <span className="wo-readiness-ring-inner">{percent}%</span>
      </div>
    </div>
  )
}

function renderWorkOrderPriorityTag(
  priority: string | undefined,
  tagStyle: React.CSSProperties,
): React.ReactNode {
  const key = (priority || 'normal').trim()
  if (!key || key === 'normal') return null
  const config = WORK_ORDER_PRIORITY_MAP[key] || { text: key, color: 'blue' }
  return (
    <Tag color={config.color} variant="filled" style={tagStyle}>
      {config.text}
    </Tag>
  )
}

function formatWorkOrderListQuantity(record: WorkOrder): string {
  const planned = formatWorkOrderDisplayQuantity(record, 'quantity')
  const qtyLabel = formatQuantityWithUnit(planned.value, planned.unit)
  const isSplitParent =
    (record.row_kind || 'work_order') === 'work_order' &&
    ['split', '已拆分'].includes(record.status || '')
  if (isSplitParent && record.split_remaining_quantity != null) {
    const remaining = formatWorkOrderDisplayQuantity(record, 'split_remaining_quantity')
    const remainingLabel = formatQuantityWithUnit(
      remaining.value,
      remaining.unit || planned.unit,
    )
    if (remainingLabel !== '—') {
      return `${qtyLabel}(${remainingLabel})`
    }
  }
  return qtyLabel
}

function isSplitParentWorkOrder(record: WorkOrder): boolean {
  return (
    (record.row_kind || 'work_order') === 'work_order' &&
    ['split', '已拆分'].includes(record.status || '')
  )
}

/** 工具栏下推：普通主工单与拆分子工单；排除组行、返工/委外、已拆分主工单 */
function resolveWorkOrderForToolbarPush(row: WorkOrder | null | undefined): WorkOrder | null {
  if (!row?.id) return null
  const kind = row.row_kind || 'work_order'
  if (kind === 'work_order_group' || kind === 'rework' || kind === 'outsource') return null
  if (isSplitParentWorkOrder(row)) return null
  if (kind === 'work_order' || kind === 'split') return row
  return null
}

/** 是否允许点击工序列展开工序卡（数量为 0 时不展开） */
function isWorkOrderGroupListRow(record: WorkOrder): boolean {
  return record.row_kind === 'work_order_group'
}

function canExpandWorkOrderOperationPanel(record: WorkOrder): boolean {
  const kind = record.row_kind || 'work_order'
  if (kind === 'work_order_group' || kind === 'rework' || kind === 'outsource') return false
  if (record.id == null) return false
  // 已拆分且无剩余：仅作容器，报工应在子/孙拆分行上；仍允许展开看下级摘要时除外——无剩余则不可点工序卡报工
  if (isSplitParentWorkOrder(record)) {
    const remaining = Number(record.split_remaining_quantity)
    if (record.split_remaining_quantity != null && Number.isFinite(remaining)) {
      return remaining > 0
    }
    // 未带剩余字段的已拆分行：有下级拆分则不当作可报工容器
    if ((record.children || []).some((c) => (c.row_kind || '') === 'split')) {
      return false
    }
  }
  const qty = Number(record.quantity)
  return Number.isFinite(qty) && qty > 0
}

/** Ant Design 默认 token 无 colorPurple，委外工序卡使用 purple 色阶 + 固定 fallback */
function getOutsourceOperationCardTheme(token: GlobalToken) {
  const tk = token as GlobalToken & Record<string, string | undefined>
  return {
    accent: tk.purple6 ?? tk['purple-6'] ?? '#722ed1',
    bg: tk.purple1 ?? tk['purple-1'] ?? '#f9f0ff',
    bgHover: tk.purple2 ?? tk['purple-2'] ?? '#efdbff',
    border: tk.purple5 ?? tk['purple-5'] ?? '#9254de',
    footerText: tk.purple7 ?? tk['purple-7'] ?? '#531dab',
  }
}

/** 与主行品名字号行高一致，保证「品名 + 徽章」垂直中心对齐 */
function getWorkOrderStackedPrimaryTagStyle(token: GlobalToken): React.CSSProperties {
  const rowHeight = Math.round(token.fontSize * 1.25)
  return {
    margin: 0,
    fontSize: token.fontSizeSM,
    height: rowHeight,
    lineHeight: 1,
    padding: '0 6px',
    display: 'inline-flex',
    alignItems: 'center',
    boxSizing: 'border-box',
    flexShrink: 0,
  }
}

function renderWorkOrderSourceOrderLine(
  record: WorkOrder,
  secondaryTextStyle: React.CSSProperties,
): React.ReactNode {
  if (record.production_mode !== 'MTO') return null
  const code = record.sales_order_code?.trim()
  if (!code) return null
  const label = `来源订单 ${code}`
  return (
    <Typography.Text
      type="secondary"
      ellipsis={{ tooltip: label }}
      style={secondaryTextStyle}
    >
      来源订单{' '}
      <LinkedDocumentCode
        documentType="sales_order"
        documentId={record.sales_order_id}
        code={code}
        ellipsis={false}
        style={{ fontSize: 'inherit' }}
      />
    </Typography.Text>
  )
}

/** 有效投产批号 / 序列号（空或「-」视为无） */
function resolveWorkOrderBatchSerialParts(record: WorkOrder): {
  batch?: string
  serial?: string
} {
  const batch = String(
    record.effective_batch_no || record.confirmed_batch_no || record.planned_batch_no || '',
  ).trim()
  const serial = String(
    record.effective_serial_no || record.confirmed_serial_no || record.planned_serial_no || '',
  ).trim()
  return {
    batch: batch && batch !== '-' ? batch : undefined,
    serial: serial && serial !== '-' ? serial : undefined,
  }
}

function isWorkOrderSerialTracking(record: WorkOrder): boolean {
  const mode = String(record.tracking_mode ?? '').toLowerCase()
  return mode === 'serial' || mode === 'both'
}

/** 拆分工单是否展示「按投产序列号」（工单追踪或产品物料启用序列号管理） */
function supportsWorkOrderSerialSplit(record: WorkOrder): boolean {
  if (isWorkOrderSerialTracking(record)) return true
  if (record.product_serial_managed === true) return true
  if ((record as { productSerialManaged?: boolean }).productSerialManaged === true) return true
  return false
}

function renderWorkOrderBatchSerialLine(
  record: WorkOrder,
  secondaryTextStyle: React.CSSProperties,
): React.ReactNode {
  const kind = record.row_kind || 'work_order'
  if (kind === 'work_order_group' || kind === 'rework' || kind === 'outsource') return null
  const { batch, serial } = resolveWorkOrderBatchSerialParts(record)
  const serialOnBadge = isWorkOrderSerialTracking(record)
  if (!batch && !(serial && !serialOnBadge)) return null
  const parts: string[] = []
  if (batch) parts.push(`批 ${batch}`)
  if (serial && !serialOnBadge) parts.push(`序 ${serial}`)
  const label = parts.join(' - ')
  return (
    <Typography.Text
      type="secondary"
      ellipsis={{ tooltip: label }}
      style={secondaryTextStyle}
    >
      {label}
    </Typography.Text>
  )
}

/** 工单列表列结构版本：列增删改时递增，避免 HMR 下 columns useMemo 沿用旧缓存 */
const WORK_ORDER_LIST_COLUMNS_REV = 'work-order-customer-name-v1'

function summarizeWorkOrderTreeChildren(record: WorkOrder) {
  const children = record.children ?? []
  let split = 0
  let rework = 0
  let outsource = 0
  for (const child of children) {
    const kind = child.row_kind || 'work_order'
    if (kind === 'split') split += 1
    else if (kind === 'rework') rework += 1
    else if (kind === 'outsource') outsource += 1
  }
  return { split, rework, outsource, total: split + rework + outsource }
}

function renderWorkOrderTreeChildTags(record: WorkOrder, tagStyle: React.CSSProperties) {
  const { split, rework, outsource, total } = summarizeWorkOrderTreeChildren(record)
  if (total <= 0) return null
  return (
    <>
      {split > 0 ? (
        <Tag color="cyan" variant="filled" style={tagStyle}>
          拆{split}
        </Tag>
      ) : null}
      {rework > 0 ? (
        <Tag color="orange" variant="filled" style={tagStyle}>
          返{rework}
        </Tag>
      ) : null}
      {outsource > 0 ? (
        <Tag color="purple" variant="filled" style={tagStyle}>
          委{outsource}
        </Tag>
      ) : null}
    </>
  )
}

/** 仅拆分子工单 SN 独占一行；工单组 / 主工单等与品名同一行 */
function shouldWorkOrderSerialSnOnOwnLine(record: WorkOrder): boolean {
  return (record.row_kind || 'work_order') === 'split'
}

function renderWorkOrderSerialSnDisplay(
  record: WorkOrder,
  tagStyle: React.CSSProperties,
  layout: 'inline' | 'stacked',
): React.ReactNode {
  if (!isWorkOrderSerialTracking(record)) return null
  const { serial } = resolveWorkOrderBatchSerialParts(record)
  const inner = (
    <>
      <Tag color="blue" variant="filled" style={{ margin: 0, flexShrink: 0, ...tagStyle }}>
        SN
      </Tag>
      {serial ? (
        <Typography.Text
          type={layout === 'stacked' ? 'secondary' : undefined}
          ellipsis={{ tooltip: serial }}
          style={{
            fontSize: 12,
            ...(layout === 'stacked' ? { flex: '1 1 auto', minWidth: 0 } : { maxWidth: 160 }),
          }}
        >
          {serial}
        </Typography.Text>
      ) : null}
    </>
  )
  if (layout === 'stacked') {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          columnGap: 6,
          minWidth: 0,
          width: '100%',
          lineHeight: 1.2,
        }}
      >
        {inner}
      </div>
    )
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, flexShrink: 1 }}>
      {inner}
    </span>
  )
}

function renderWorkOrderCodeSecondaryRow(
  record: WorkOrder,
  token: GlobalToken,
  secondaryExtra?: React.ReactNode,
): React.ReactNode {
  const code = String(record.code ?? '').trim() || '-'
  const copyIconStyle: React.CSSProperties = { color: '#d48806', fontSize: 11 }
  return (
    <div
      className={UNI_TABLE_STACKED_IDENTITY_CLASS}
      style={{
        display: 'flex',
        alignItems: 'center',
        columnGap: 6,
        flexWrap: 'nowrap',
        marginTop: 1,
      }}
    >
      <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM, lineHeight: 1.2, whiteSpace: 'nowrap' }}>
        {code}
      </Typography.Text>
      {code !== '-' ? (
        <Typography.Text
          copyable={{
            text: code,
            icon: [
              <CopyOutlined key="copy" style={copyIconStyle} />,
              <CopyOutlined key="copied" style={{ ...copyIconStyle, color: '#52c41a' }} />,
            ],
            tooltips: ['复制', '已复制'],
          }}
          style={{ margin: 0 }}
        />
      ) : null}
      {secondaryExtra}
    </div>
  )
}

const WorkOrderProductCodeCell = React.memo(function WorkOrderProductCodeCell({
  record,
  primaryExtra,
}: {
  record: WorkOrder
  primaryExtra?: React.ReactNode
}) {
  const { token } = theme.useToken()
  const secondaryTextStyle = getWorkOrderStackedSecondaryTextStyle(token)
  const secondaryTagStyle = getWorkOrderStackedSecondaryTagStyle(token)
  const primaryTagStyle = getWorkOrderStackedPrimaryTagStyle(token)
  const serialSnOwnLine = shouldWorkOrderSerialSnOnOwnLine(record)
  const serialSnLine = serialSnOwnLine
    ? renderWorkOrderSerialSnDisplay(record, primaryTagStyle, 'stacked')
    : null
  const serialSnInline = !serialSnOwnLine
    ? renderWorkOrderSerialSnDisplay(record, primaryTagStyle, 'inline')
    : null
  const productName = String(record.product_name ?? record.product_code ?? '').trim() || '-'
  const secondaryExtraNode = (
    <>
      {renderWorkOrderPriorityTag(record.priority, secondaryTagStyle)}
      {renderWorkOrderTreeChildTags(record, secondaryTagStyle)}
      {record.is_frozen ? (
        <Tag color="warning" style={secondaryTagStyle}>
          已冻结
        </Tag>
      ) : null}
    </>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
      {serialSnLine ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              columnGap: 6,
              flexWrap: 'nowrap',
              minWidth: 0,
              width: '100%',
            }}
          >
            <Typography.Text
              ellipsis={{ tooltip: productName }}
              style={{
                fontWeight: 500,
                minWidth: 0,
                margin: 0,
                lineHeight: 1.25,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ...(primaryExtra
                  ? { flex: '0 1 auto', maxWidth: '100%' }
                  : { flex: '1 1 auto', width: '100%' }),
              }}
            >
              {productName}
            </Typography.Text>
            {primaryExtra}
          </div>
          {serialSnLine}
          {renderWorkOrderCodeSecondaryRow(record, token, secondaryExtraNode)}
        </div>
      ) : (
        <UniTableStackedPrimaryCell
          primary={productName}
          secondary={String(record.code ?? '')}
          primaryExtra={
            <>
              {serialSnInline}
              {primaryExtra}
            </>
          }
          secondaryExtra={secondaryExtraNode}
        />
      )}
      {renderWorkOrderBatchSerialLine(record, secondaryTextStyle)}
      {renderWorkOrderSourceOrderLine(record, secondaryTextStyle)}
    </div>
  )
})

function getWorkOrderListRowKey(record: WorkOrder): string {
  const kind = record.row_kind || 'work_order'
  if (kind === 'work_order_group') {
    const gid =
      record.work_order_group_id ??
      (record.id != null && Number(record.id) < 0 ? -Number(record.id) : null)
    return `work_order_group-${gid ?? record.code ?? 'row'}`
  }
  return `${kind}-${record.id ?? record.code ?? 'row'}`
}

/** 工序卡行左右内边距：全表统一，不随树深度 / 展开图标变化 */
const WO_TABLE_OPERATION_PANEL_INSET_LEFT = 64 // 勾选列 48 + 首列 padding 16
const WO_TABLE_OPERATION_PANEL_INSET_RIGHT = 16

/** 工序/报工 API 使用的工单 ID（拆分工单用自身 ID，独立报工） */
function getWorkOrderOperationSourceId(record: WorkOrder): number | undefined {
  return record.id ?? undefined
}

function getWorkOrderOperationApiId(record: WorkOrder): string {
  return String(record.id ?? '')
}

function findWorkOrderListRowById(
  rowByKey: Map<string, WorkOrder> | undefined,
  id: number | null | undefined,
): WorkOrder | undefined {
  if (rowByKey == null || id == null) return undefined
  return (
    rowByKey.get(`work_order-${id}`)
    || rowByKey.get(`split-${id}`)
    || [...rowByKey.values()].find((row) => row.id === id)
  )
}

function resolveWorkOrderOperationSteps(
  record: WorkOrder,
  rowByKey?: Map<string, WorkOrder>,
): WorkOrderOperationStep[] | undefined {
  if (record.operation_steps?.length) {
    return record.operation_steps
  }
  const kind = record.row_kind || 'work_order'
  if (kind === 'split' && record.parent_work_order_id != null) {
    // 父行可能是主工单或上级拆分行（多级拆分），不能写死 work_order- key
    const parent = findWorkOrderListRowById(rowByKey, record.parent_work_order_id)
    if (parent?.operation_steps?.length) {
      // 仅借路线名，不借父行完工进度
      return asRouteOnlyWorkOrderOperationSteps(parent.operation_steps)
    }
    // 主工单工序已归档时，从兄弟拆分子行取工艺路线名（不含兄弟进度）
    const sibling = (parent?.children || []).find(
      (c) =>
        (c.row_kind || '') === 'split' &&
        c.id !== record.id &&
        Array.isArray(c.operation_steps) &&
        c.operation_steps.length > 0,
    )
    if (sibling?.operation_steps?.length) {
      return asRouteOnlyWorkOrderOperationSteps(sibling.operation_steps)
    }
  }
  // 已拆分主工单/中间拆分行：自身工序已归档，用下级拆分子工单路线名展示（不含子行进度）
  if (['split', '已拆分'].includes(record.status || '')) {
    const child = (record.children || []).find(
      (c) =>
        (c.row_kind || '') === 'split' &&
        Array.isArray(c.operation_steps) &&
        c.operation_steps.length > 0,
    )
    return asRouteOnlyWorkOrderOperationSteps(child?.operation_steps)
  }
  return undefined
}

function indexWorkOrderListRows(rows: WorkOrder[], map: Map<string, WorkOrder>) {
  for (const row of rows) {
    map.set(getWorkOrderListRowKey(row), row)
    if (row.children?.length) {
      indexWorkOrderListRows(row.children, map)
    }
  }
}

/**
 * 工序卡插入锚点 → 面板根行。
 * 始终紧跟被展开的工单行本身（不挪到 BOM/拆分子树末尾），避免树形组下归属错位。
 */
function buildWorkOrderOperationPanelAnchorToRoot(
  panelRootKeys: readonly React.Key[],
): Map<string, string> {
  const anchorToRoot = new Map<string, string>()
  for (const rootKey of panelRootKeys) {
    const rootStr = String(rootKey)
    anchorToRoot.set(rootStr, rootStr)
  }
  return anchorToRoot
}

function isWorkOrderOperationExpandTriggerRow(record: WorkOrder): boolean {
  return canExpandWorkOrderOperationPanel(record)
}


function isWorkOrderListSelectableRow(record: WorkOrder): boolean {
  const kind = record.row_kind || 'work_order'
  return kind === 'work_order' || kind === 'split' || kind === 'work_order_group'
}

function renderWorkOrderGroupMemberCountTag(
  record: WorkOrder,
  tagStyle: React.CSSProperties,
): React.ReactNode {
  const count = record.member_count
  if (count == null || count <= 0) return null
  return (
    <Tag color="geekblue" variant="filled" style={tagStyle}>
      {count} 张
    </Tag>
  )
}

const WorkOrderListPrimaryCell = React.memo(function WorkOrderListPrimaryCell({
  record,
}: {
  record: WorkOrder
}) {
  const kind = record.row_kind || 'work_order'
  const { token } = theme.useToken()
  const splitTagStyle = getWorkOrderStackedPrimaryTagStyle(token)
  const syncExtra = renderExternalSyncPrimaryExtra(record as unknown as Record<string, unknown>)

  if (kind === 'work_order_group') {
    const groupCode = String(record.group_code ?? record.code ?? '').trim() || '-'
    const title = String(record.product_name ?? groupCode).trim() || '-'
    return (
      <UniTableStackedPrimaryCell
        primary={title}
        primaryExtra={
          <>
            <Tag color="geekblue" variant="filled" style={{ margin: 0, ...splitTagStyle }}>
              工单组
            </Tag>
            {syncExtra}
          </>
        }
        secondary={groupCode}
        secondaryCopyable={groupCode !== '-'}
        secondaryExtra={renderWorkOrderGroupMemberCountTag(record, splitTagStyle)}
      />
    )
  }

  if (kind === 'rework') {
    const operationLabel =
      String(record.rework_operation_names ?? '').trim() || '起始工序'
    const reworkCode = String(record.code ?? '').trim() || '-'
    return (
      <UniTableStackedPrimaryCell
        primary={operationLabel}
        primaryExtra={
          <>
            <Tag color="orange" variant="filled" style={{ margin: 0, ...splitTagStyle }}>
              返工单
            </Tag>
            {syncExtra}
          </>
        }
        secondary={reworkCode}
        secondaryCopyable={reworkCode !== '-'}
      />
    )
  }

  if (kind === 'outsource') {
    const operationName =
      String(record.operation_name ?? record.name ?? record.product_name ?? '').trim() || '-'
    const outsourceCode = String(record.code ?? '').trim() || '-'
    return (
      <UniTableStackedPrimaryCell
        primary={operationName}
        primaryExtra={
          <>
            <Tag color="purple" variant="filled" style={{ margin: 0, ...splitTagStyle }}>
              委外单
            </Tag>
            {syncExtra}
          </>
        }
        secondary={outsourceCode}
        secondaryCopyable={outsourceCode !== '-'}
      />
    )
  }

  if (kind === 'split') {
    return (
      <WorkOrderProductCodeCell
        record={record}
        primaryExtra={
          <>
            <Tag color="cyan" variant="filled" style={{ margin: 0, ...splitTagStyle }}>
              拆分工单
            </Tag>
            {syncExtra}
          </>
        }
      />
    )
  }

  return <WorkOrderProductCodeCell record={record} primaryExtra={syncExtra} />
})

const WorkOrderTreeProductCodeCell = React.memo(function WorkOrderTreeProductCodeCell({
  record,
}: {
  record: WorkOrder
}) {
  const { token } = theme.useToken()
  const secondaryTextStyle = getWorkOrderStackedSecondaryTextStyle(token)
  const secondaryTagStyle = getWorkOrderStackedSecondaryTagStyle(token)
  const primaryTagStyle = getWorkOrderStackedPrimaryTagStyle(token)
  const serialSnOwnLine = shouldWorkOrderSerialSnOnOwnLine(record)
  const serialSnLine = serialSnOwnLine
    ? renderWorkOrderSerialSnDisplay(record, primaryTagStyle, 'stacked')
    : null
  const serialSnInline = !serialSnOwnLine
    ? renderWorkOrderSerialSnDisplay(record, primaryTagStyle, 'inline')
    : null
  const productName = String(record.product_name ?? record.product_code ?? '').trim() || '-'
  const priorityTag = renderWorkOrderPriorityTag(record.priority, secondaryTagStyle)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
      {serialSnLine ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, minWidth: 0 }}>
          <Typography.Text ellipsis={{ tooltip: productName }} style={{ fontWeight: 500 }}>
            {productName}
          </Typography.Text>
          {serialSnLine}
          {renderWorkOrderCodeSecondaryRow(record, token, priorityTag)}
        </div>
      ) : (
        <UniTableStackedPrimaryCell
          primary={productName}
          secondary={String(record.code ?? '')}
          primaryExtra={serialSnInline}
          secondaryExtra={priorityTag}
        />
      )}
      {renderWorkOrderBatchSerialLine(record, secondaryTextStyle)}
    </div>
  )
})

const WorkOrderPlannedRangeCell = React.memo(function WorkOrderPlannedRangeCell({
  record,
}: {
  record: WorkOrder
}) {
  const { t } = useTranslation()
  const overdue = isWorkOrderPlannedEndOverdue(record)
  return (
    <UniTableStackedPrimaryCell
      primary={formatDateTimeBySiteSetting(record.planned_start_date)}
      secondary={formatDateTimeBySiteSetting(record.planned_end_date)}
      primaryBadge={t('common.start')}
      secondaryBadge={t('common.end')}
      secondaryExtra={
        overdue ? (
          <UniTableStackedLineBadge tone="danger">
            {t('app.kuaizhizao.workOrder.tagOverdue')}
          </UniTableStackedLineBadge>
        ) : undefined
      }
      secondaryCopyable={false}
      uniformText
    />
  )
})

const WORK_ORDER_FORECAST_PULL_KEY = 'kuaizhizao:work-order-sales-forecast-pull'
/** 列表「复制选中创建」→ UniTab 新建页 handoff（与销售预测取单同走 sessionStorage） */
const WORK_ORDER_COPY_KEY = 'kuaizhizao:work-order-copy-create'

type WorkOrderCopyHandoffPayload = {
  type: 'copy'
  detail: Record<string, unknown>
  operations: Array<Record<string, unknown>>
  bom_lines?: Array<Record<string, unknown>>
  materials?: Material[]
}

const WorkOrdersPage: React.FC = () => {
  const { t, i18n } = useTranslation()
  const quantityDecimals = useNumericPrecisionPlaces('quantity')
  const { message: messageApi } = App.useApp()
  const workOrderPerms = useResourcePermissions(WORK_ORDER_RESOURCE)
  const equipmentReadPerms = useResourcePermissions('kuaizhizao:equipment-management-equipment')
  const toolbarSyncPush = useToolbarSyncPushFlags('work_order')
  const outboundPerms = useResourcePermissions('kuaizhizao:outbound')
  const workOrderAuditEnabled = useAuditRequired('work_order', false)
  const { runAfterPersist: runWorkOrderSaveAndAudit, initiatorModal: workOrderInitiatorModal } =
    useDocumentFormCommitAndSubmitReview({
      entityType: 'work_order',
      entityLabel: t('app.kuaizhizao.workOrder.entityName'),
      commit: (id) => workOrderApi.commit(id),
      submitReview: (id) => workOrderApi.submitForReview(id),
    })
  const workOrderAuditColumn = useMemo(
    () => createListAuditPhaseColumn<WorkOrder>({ t, auditEnabled: workOrderAuditEnabled }),
    [t, workOrderAuditEnabled],
  )
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal()

  const workOrderProductionModeImportOptions = useMemo(
    () => [
      t('app.kuaizhizao.workOrder.productionModeMTS'),
      t('app.kuaizhizao.workOrder.productionModeMTO'),
    ],
    [t, i18n.language],
  )
  const workOrderPriorityImportOptions = useMemo(
    () => [
      t('app.kuaizhizao.workOrder.priorityLow'),
      t('app.kuaizhizao.workOrder.priorityNormal'),
      t('app.kuaizhizao.workOrder.priorityHigh'),
      t('app.kuaizhizao.workOrder.priorityUrgent'),
    ],
    [t, i18n.language],
  )
  const workOrderImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          { field: 'code', labelKey: 'app.kuaizhizao.workOrder.import.code', aliases: ['工单编号', '编号'] },
          {
            field: 'product',
            required: true,
            labelKey: 'app.kuaizhizao.workOrder.import.productCode',
            aliases: ['产品编号', '物料编号'],
          },
          {
            field: 'plannedQty',
            required: true,
            labelKey: 'app.kuaizhizao.workOrder.import.plannedQty',
            aliases: ['计划数量', '数量'],
          },
          {
            field: 'workshop',
            labelKey: 'app.kuaizhizao.workOrder.import.workshopCode',
            aliases: ['车间编号', '车间'],
          },
          {
            field: 'productionMode',
            labelKey: 'app.kuaizhizao.workOrder.colProductionMode',
            aliases: ['生产模式', 'production_mode'],
            options: workOrderProductionModeImportOptions,
          },
          {
            field: 'priority',
            labelKey: 'app.kuaizhizao.workOrder.colPriority',
            aliases: ['优先级', 'priority'],
            options: workOrderPriorityImportOptions,
          },
          {
            field: 'plannedStart',
            labelKey: 'app.kuaizhizao.workOrder.colPlannedStart',
            aliases: ['计划开始', 'planned_start_date'],
          },
          {
            field: 'plannedEnd',
            labelKey: 'app.kuaizhizao.workOrder.colPlannedEnd',
            aliases: ['计划结束', 'planned_end_date'],
          },
          {
            field: 'remarks',
            labelKey: 'common.remark',
            aliases: ['备注', 'remarks'],
          },
          {
            field: 'allowOperationJump',
            labelKey: 'app.kuaizhizao.workOrder.colAllowOpJump',
            aliases: ['允许跳转工序', 'allow_operation_jump'],
            options: [...IMPORT_YES_NO_OPTIONS],
          },
        ],
        [
          t('app.kuaizhizao.workOrder.importExample.code'),
          t('app.kuaizhizao.workOrder.importExample.productCode'),
          t('app.kuaizhizao.workOrder.importExample.plannedQty'),
          t('app.kuaizhizao.workOrder.importExample.workshopCode'),
          t('app.kuaizhizao.workOrder.productionModeMTS'),
          t('app.kuaizhizao.workOrder.priorityNormal'),
          '',
          '',
          '',
          '否',
        ],
      ),
    [t, i18n.language, workOrderProductionModeImportOptions, workOrderPriorityImportOptions],
  )
  const pullFromDemandComputationAction = resolveKuaizhizaoDocumentAction(t, 'work_order.pull_from_demand_computation')
  const pullFromSalesOrderAction = resolveKuaizhizaoDocumentAction(t, 'work_order.pull_from_sales_order')
  const pullFromSalesForecastAction = resolveKuaizhizaoDocumentAction(t, 'work_order.pull_from_sales_forecast')
  const pullFromDemandPlanAction = resolveKuaizhizaoDocumentAction(t, 'work_order.pull_from_demand_plan')
  const [searchParams, setSearchParams] = useSearchParams()
  const soPullFromSalesOrderDeepLinkRef = useRef<string | null>(null)
  const dcPullFromComputationDeepLinkRef = useRef<string | null>(null)
  const pushToOutboundAction = resolveKuaizhizaoDocumentAction(t, 'outbound.pull_from_work_order')
  const pushToInboundAction = resolveKuaizhizaoDocumentAction(t, 'inbound.pull_from_work_order')
  const pushToFinishedGoodsInspectionAction = resolveKuaizhizaoDocumentAction(
    t,
    'finished_goods_inspection.pull_from_work_order',
  )
  const pushToProductionReturnInboundAction = resolveKuaizhizaoDocumentAction(
    t,
    'inbound.pull_from_work_order_for_production_return',
  )
  const { token } = theme.useToken()
  const workOrderDetailDrawerZIndex = token.zIndexPopupBase
  const queryClient = useQueryClient()
  const getPreference = useUserPreferenceStore((s) => s.getPreference)
  const getConfig = useConfigStore((s) => s.getConfig)
  const workOrderListDefaultPageSize = getPreference(
    'ui.default_page_size',
    getConfig('ui.default_page_size', 20)
  )
  const location = useLocation()
  const navigate = useNavigate()
  const WORK_ORDER_LIST_PATH = '/apps/kuaizhizao/production-execution/work-orders'
  const isCreatePage = location.pathname.endsWith('/work-orders/new')
  const editRouteMatch = location.pathname.match(/\/work-orders\/(\d+)\/edit$/)
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null
  const isEditPage =
    editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0
  const isFormPage = isCreatePage || isEditPage
  const leaveWorkOrderFormPage = useLeaveFormTab(WORK_ORDER_LIST_PATH)
  const formPageInitRef = useRef(false)

  useEffect(() => {
    if (!isFormPage) return undefined
    const title = t(
      isCreatePage
        ? 'app.kuaizhizao.menu.production-execution.work-orders.new'
        : 'app.kuaizhizao.menu.production-execution.work-orders.edit',
    )
    const sp = new URLSearchParams(location.search || '')
    sp.delete('_refresh')
    const cleanSearch = sp.toString()
    const tabKey = location.pathname + (cleanSearch ? `?${cleanSearch}` : '')
    setCustomPageTitle(location.pathname, title)
    setCustomPageTitle(tabKey, title)
    window.dispatchEvent(
      new CustomEvent('riveredge:update-tab-title', {
        detail: { key: tabKey, path: location.pathname, title },
      }),
    )
    return () => {
      removeCustomPageTitle(location.pathname)
      removeCustomPageTitle(tabKey)
    }
  }, [isFormPage, isCreatePage, location.pathname, location.search, t])
  const actionRef = useRef<ActionType>(null)
  const tableSearchFormRef = useRef<any>(null)
  const tableSearchParamsRef = useRef<Record<string, any> | undefined>(undefined)

  const workOrderLifecycleValueEnum = useMemo(
    () => buildWorkOrderLifecycleValueEnum(t),
    [t, i18n.language],
  )

  const applyWorkOrderListLifecycleFilter = useCallback((stage: string) => {
    const params = { [LIST_LIFECYCLE_STAGE_FIELD]: stage }
    commitListPageSearchParams(tableSearchParamsRef, params)
    tableSearchFormRef.current?.setFieldsValue?.(params)
    actionRef.current?.reload?.()
  }, [])

  /** F1-14：逾期卡 = 进行中 + 计划结束日早于今天 */
  const applyWorkOrderOverdueListFilter = useCallback(() => {
    const endBeforeToday = dayjs().subtract(1, 'day').endOf('day')
    const params = {
      [LIST_LIFECYCLE_STAGE_FIELD]: 'in_progress',
      planned_end_date: [dayjs('1970-01-01').startOf('day'), endBeforeToday],
    }
    commitListPageSearchParams(tableSearchParamsRef, params)
    tableSearchFormRef.current?.setFieldsValue?.(params)
    setHighlightPlannedEndOverdue(true)
    actionRef.current?.reload?.()
  }, [])
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([])
  const [highlightPlannedEndOverdue, setHighlightPlannedEndOverdue] = useState(false)
  /** 工序列提示：页面刷新后流光引导一次 */

  const [computationPullPreviewOpen, setComputationPullPreviewOpen] = useState(false)
  const [computationPullPreviewLoading, setComputationPullPreviewLoading] = useState(false)
  const [computationPullPreviewConfirming, setComputationPullPreviewConfirming] = useState(false)
  const [computationPullPreviewData, setComputationPullPreviewData] = useState<PushPreview | null>(null)
  const [computationPullPreviewError, setComputationPullPreviewError] = useState<string | null>(null)
  const [computationPullSourceId, setComputationPullSourceId] = useState<number | null>(null)
  const [computationPullMode, setComputationPullMode] = useState<'draft' | 'confirm'>('draft')
  const [computationPullSelectedItemIds, setComputationPullSelectedItemIds] = useState<number[]>([])

  const [soPullPreviewOpen, setSoPullPreviewOpen] = useState(false)
  const [soPullPreviewLoading, setSoPullPreviewLoading] = useState(false)
  const [soPullPreviewConfirming, setSoPullPreviewConfirming] = useState(false)
  const [soPullPreviewData, setSoPullPreviewData] = useState<any>(null)
  const [soPullSourceId, setSoPullSourceId] = useState<number | null>(null)
  const [soPullSelectedItemIds, setSoPullSelectedItemIds] = useState<number[]>([])
  const [soPullQuantities, setSoPullQuantities] = useState<Record<number, number>>({})
  const [soPullWorkCenters, setSoPullWorkCenters] = useState<Record<number, number>>({})
  const [soPullWorkCenterList, setSoPullWorkCenterList] = useState<WorkCenter[]>([])
  const [soPullWorkCenterLoading, setSoPullWorkCenterLoading] = useState(false)
  const [soPullMode, setSoPullMode] = useState<'draft' | 'confirm'>('draft')
  const [soPullGranularity, setSoPullGranularity] = useState<'grouped' | 'peer_group'>('grouped')
  const [soPullBomParams, setSoPullBomParams] = useState<DirectPushBomParams>({})
  const [soPullBomMaterials, setSoPullBomMaterials] = useState<DirectPushBomMaterialRow[]>([])
  const [soPullBomMaterialsLoading, setSoPullBomMaterialsLoading] = useState(false)
  const [soPullBomExpand, setSoPullBomExpand] = useState<Record<number, boolean>>({})

  const [notifyInboundPreviewOpen, setNotifyInboundPreviewOpen] = useState(false)
  const [notifyInboundPreviewLoading, setNotifyInboundPreviewLoading] = useState(false)
  const [notifyInboundPreviewConfirming, setNotifyInboundPreviewConfirming] = useState(false)
  const [notifyInboundPreviewData, setNotifyInboundPreviewData] = useState<any>(null)
  const [notifyInboundWorkOrder, setNotifyInboundWorkOrder] = useState<WorkOrder | null>(null)

  type WorkOrderToolbarPushKind =
    | 'production_picking'
    | 'finished_goods_inbound'
    | 'finished_goods_inspection'
    | 'production_return'
  const [toolbarPushConfirming, setToolbarPushConfirming] = useState(false)
  const [toolbarPushPreviewOpen, setToolbarPushPreviewOpen] = useState(false)
  const [toolbarPushPreviewLoading, setToolbarPushPreviewLoading] = useState(false)
  const [toolbarPushPreviewKind, setToolbarPushPreviewKind] = useState<WorkOrderToolbarPushKind | null>(null)
  const [toolbarPushPreviewWorkOrderId, setToolbarPushPreviewWorkOrderId] = useState<number | null>(null)
  const [toolbarPushPreviewData, setToolbarPushPreviewData] = useState<PushPreviewResponse | null>(null)
  const [toolbarPushFqcQuantity, setToolbarPushFqcQuantity] = useState(0)
  const toolbarPushReturnRawRef = useRef<{
    pickings: Array<{
      picking_id: number
      picking_code?: string
      lines: Array<{ picking_item_id: number; source_pending_quantity?: number }>
    }>
    work_order_code?: string
  } | null>(null)
  const [toolbarPushReturnPickingId, setToolbarPushReturnPickingId] = useState<number | null>(null)

  const invalidateStatistics = () => {
    queryClient.invalidateQueries({ queryKey: ['workOrderStatistics'] })
    queryClient.invalidateQueries({
      queryKey: [...WORK_ORDER_LIST_UNITABLE_QUERY_KEY],
      exact: false,
    })
  }

  /** 业务主动刷新时重算齐套率与下推进度；首屏与翻页保持轻量读库 */
  const workOrderListHeavyMetricsRef = useRef(false)
  /** 齐套「库位与补料」Modal 打开中：禁止 softReload，避免表格重挂载把弹窗卸掉 */
  const readinessModalOpenRef = useRef(false)
  const [readinessModalTarget, setReadinessModalTarget] = useState<{
    workOrderId: number
    workOrderCode?: string
  } | null>(null)

  /** 静默刷新列表：拉持久化/重算后的齐套率与下推进度（UniTable 无 useQuery 观察者，须 reload） */
  const softReloadWorkOrderList = useCallback(() => {
    if (readinessModalOpenRef.current) return
    workOrderListHeavyMetricsRef.current = true
    void queryClient.invalidateQueries({
      queryKey: [...WORK_ORDER_LIST_UNITABLE_QUERY_KEY],
      exact: false,
    })
    void reloadWorkOrderListPreservingScroll(actionRef)
  }, [queryClient])

  const openWorkOrderReadinessModal = useCallback((workOrderId: number, workOrderCode?: string) => {
    readinessModalOpenRef.current = true
    setReadinessModalTarget({ workOrderId, workOrderCode })
  }, [])

  const closeWorkOrderReadinessModal = useCallback(() => {
    const snapshot = captureWorkOrderListScrollSnapshot()
    readinessModalOpenRef.current = false
    setReadinessModalTarget(null)
    // 关闭后再拉一次列表，刷新圆环（打开查看时后端可能已写回齐套率）
    workOrderListHeavyMetricsRef.current = true
    void queryClient.invalidateQueries({
      queryKey: [...WORK_ORDER_LIST_UNITABLE_QUERY_KEY],
      exact: false,
    })
    // 须在 Modal 关闭、滚动锁释放后再 reload，并用关闭前的滚动快照恢复（含 uni-tabs-content）
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        void reloadWorkOrderListPreservingScroll(actionRef, snapshot)
      })
    })
  }, [queryClient])

  const secondaryStatsReady = useDeferAfterPaint()
  const { data: statistics } = useQuery({
    queryKey: ['workOrderStatistics'],
    queryFn: getWorkOrderStatistics,
    staleTime: WORK_ORDER_STATISTICS_STALE_MS,
    enabled: secondaryStatsReady,
  })
  const { data: executionConfig } = useQuery({
    queryKey: ['workOrderExecutionConfig'],
    queryFn: () => workOrderApi.getExecutionConfig(),
    staleTime: WORK_ORDER_EXECUTION_CONFIG_STALE_MS,
    enabled: secondaryStatsReady,
  })

  /** 指标卡折线推迟到空闲再挂载，避免与首屏表格抢主线程 */
  const [statChartsReady, setStatChartsReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    const enable = () => {
      if (!cancelled) setStatChartsReady(true)
    }
    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }).requestIdleCallback
    if (typeof ric === 'function') {
      const id = ric(enable, { timeout: 1200 })
      return () => {
        cancelled = true
        ;(window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id)
      }
    }
    const timer = window.setTimeout(enable, 300)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    hydrateDefaultWorkOrderListPageFromSession(
      queryClient,
      workOrderListDefaultPageSize,
      WORK_ORDER_LIST_STALE_MS,
    )
    prefetchDefaultWorkOrderList(queryClient, workOrderListDefaultPageSize)
  }, [queryClient, workOrderListDefaultPageSize])

  const workOrderRowByKeyRef = useRef<Map<string, WorkOrder>>(new Map())
  const [workOrderListRowIndexVersion, setWorkOrderListRowIndexVersion] = useState(0)
  const operationPanelRecordByKeyRef = useRef<Map<string, WorkOrder>>(new Map())

  /** 仅同步「当前表格展示页」行索引；禁止在 list request / prefetch 内调用 */
  const syncWorkOrderListRowIndexFromTableData = useCallback((rows: WorkOrder[]) => {
    if (!Array.isArray(rows)) return
    const map = new Map<string, WorkOrder>()
    indexWorkOrderListRows(rows, map)
    workOrderRowByKeyRef.current = map
    setWorkOrderListRowIndexVersion((v) => v + 1)

    const defaults = collectDefaultExpandedWorkOrderTreeKeys(rows, getWorkOrderListRowKey)
    const defaultKeySet = new Set(defaults.map(String))
    setWorkOrderTreeExpandedRowKeys((prev) => {
      const next = new Set<string>([...defaultKeySet])
      for (const k of prev) {
        const sk = String(k)
        if (defaultKeySet.has(sk)) continue
        const row = map.get(sk)
        if (!row?.children?.length) continue
        const kind = row.row_kind || 'work_order'
        if (kind === WORK_ORDER_GROUP_ROW_KIND && !isBomTreeWorkOrderGroup(row)) continue
        // 拆分行 / 带更深子树的主工单：保留用户展开，避免二次拆分后孙单被收起
        if (kind === 'split') {
          next.add(sk)
          continue
        }
        if (kind === 'work_order') {
          const onlySplitReworkOutsource = row.children.every((c) => {
            const ck = c.row_kind || 'work_order'
            return ck === 'split' || ck === 'rework' || ck === 'outsource'
          })
          const hasDeeperTree = row.children.some((c) => (c.children?.length ?? 0) > 0)
          if (onlySplitReworkOutsource && !hasDeeperTree) continue
        }
        next.add(sk)
      }
      return [...next]
    })
  }, [])

  const selectedWorkOrderIds = useMemo(
    () => resolveWorkOrderIdsFromListRowKeys(selectedRowKeys, workOrderRowByKeyRef.current),
    [selectedRowKeys, workOrderListRowIndexVersion]
  )

  const selectedWorkOrdersForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => workOrderRowByKeyRef.current.get(String(key)))
        .filter((row): row is WorkOrder => row != null && (row.row_kind ?? 'work_order') === 'work_order'),
    [selectedRowKeys, workOrderListRowIndexVersion],
  )

  const selectedWorkOrdersForPrint = useMemo(
    () =>
      selectedRowKeys
        .map((key) => workOrderRowByKeyRef.current.get(String(key)))
        .filter((row): row is WorkOrder => row != null && isWorkOrderListRowPrintTarget(row)),
    [selectedRowKeys, workOrderListRowIndexVersion],
  )

  const canToolbarBatchDelete = useMemo(
    () => workOrderBatchDeleteAllowed(selectedWorkOrdersForBatch, workOrderPerms.canDelete),
    [selectedWorkOrdersForBatch, workOrderPerms.canDelete],
  )

  const workOrderToolbarAuditMenus = useMemo(() => {
    const reload = () => {
      setSelectedRowKeys([])
      invalidateStatistics()
      actionRef.current?.reload()
    }
    const reviewOf = (row: WorkOrder) => String(row.review_status || '').trim()
    const statusOf = (row: WorkOrder) => String(row.status || '').trim()
    const isDraft = (row: WorkOrder) => ['draft', '草稿', 'DRAFT'].includes(statusOf(row))
    const allowed = (row: WorkOrder, key: string) => pickCapability(row, key)?.allowed === true
    const run = (
      keys: React.Key[],
      records: WorkOrder[],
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
        resolveId: (key) =>
          resolveWorkOrderIdsFromListRowKeys([key], workOrderRowByKeyRef.current)[0] ?? null,
        onRun,
        onSuccess: reload,
        message: messageApi,
        t,
      })
    const submitRows = selectedWorkOrdersForBatch.filter(
      (row) => isDraft(row) && allowed(row, 'submit'),
    )
    const committedRows = selectedWorkOrdersForBatch.filter(
      (row) => isDraft(row) && reviewOf(row) === 'SUBMITTED' && allowed(row, 'withdraw_submit'),
    )
    const pendingRows = selectedWorkOrdersForBatch.filter((row) => {
      const review = reviewOf(row)
      return isDraft(row) && review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'withdraw_submit')
    })
    const reviewRows = selectedWorkOrdersForBatch.filter(
      (row) => isDraft(row) && allowed(row, 'submit_review'),
    )
    const approveRows = selectedWorkOrdersForBatch.filter((row) => {
      const review = reviewOf(row)
      return isDraft(row) && review !== 'SUBMITTED' && isPendingReviewStatus(review) && allowed(row, 'approve')
    })
    const revokeRows = selectedWorkOrdersForBatch.filter(
      (row) => isDraft(row) && allowed(row, 'revoke_approval'),
    )
    const canSubmit = workOrderPerms.canAction?.('submit') ?? false
    const canApprove = workOrderPerms.canAction?.('approve') ?? false
    const canRevoke = workOrderPerms.canAction?.('revoke') ?? false
    const hasSelection = selectedRowKeys.length > 0
    const submitDisabled = hasSelection && !(canSubmit && submitRows.length > 0)
    const submitItems: UniBatchMenuItem[] = withDocumentSubmitCombinedItem(
      [
        {
          key: 'submit',
          label: t('common.submit'),
          disabled: submitDisabled,
          onClick: (keys) => run(keys, submitRows, 'submit', canSubmit, (id) => workOrderApi.commit(id)),
        },
        {
          key: 'withdraw-submit',
          label: t('app.kuaizhizao.workOrder.toolbar.withdrawSubmit'),
          disabled: hasSelection && committedRows.length === 0,
          onClick: (keys) =>
            run(keys, committedRows, 'withdraw_submit', canSubmit, (id) => workOrderApi.withdrawSubmit(id)),
        },
        {
          key: 'submit-review',
          label: t('app.kuaizhizao.workOrder.toolbar.submitReview'),
          disabled: hasSelection && !(canSubmit && reviewRows.length > 0),
          onClick: (keys) =>
            run(
              keys,
              reviewRows,
              'submit_review',
              canSubmit,
              (id) => workOrderApi.submitForReview(id),
              t('app.kuaizhizao.workOrder.toolbar.submitReviewNotAllowed'),
            ),
        },
      ],
      {
        t,
        message: messageApi,
        disabled: submitDisabled,
        commitRecords: submitRows,
        permAllowed: canSubmit,
        commit: (id) => workOrderApi.commit(id),
        submitReview: (id) => workOrderApi.submitForReview(id),
        resolveId: (key) =>
          resolveWorkOrderIdsFromListRowKeys([key], workOrderRowByKeyRef.current)[0] ?? null,
        onSuccess: reload,
      },
    )
    const auditItems: UniBatchMenuItem[] = [
      {
        key: 'approve',
        label: t('common.audit'),
        disabled: hasSelection && !(canApprove && approveRows.length > 0),
        onClick: (keys) => run(keys, approveRows, 'approve', canApprove, (id) => workOrderApi.approve(id)),
      },
      {
        key: 'withdraw-review',
        label: t('app.kuaizhizao.workOrder.toolbar.withdrawReview'),
        disabled: hasSelection && pendingRows.length === 0,
        onClick: (keys) =>
          run(keys, pendingRows, 'withdraw_submit', canSubmit, (id) => workOrderApi.withdrawSubmit(id)),
      },
      {
        key: 'revoke',
        label: t('app.kuaizhizao.workOrder.toolbar.revoke'),
        disabled: hasSelection && !(canRevoke && revokeRows.length > 0),
        onClick: (keys) =>
          run(keys, revokeRows, 'revoke_approval', canRevoke, (id) => workOrderApi.revokeApproval(id)),
      },
    ]
    return { submitItems, auditItems }
  }, [
    actionRef,
    invalidateStatistics,
    messageApi,
    selectedRowKeys,
    selectedWorkOrdersForBatch,
    t,
    workOrderPerms,
  ])

  const {
    customFields: workOrderListCustomFields,
    generateCustomFieldColumns: generateWorkOrderCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichWorkOrderRecordsWithCustomFields,
    customFieldValues: workOrderDetailCustomFieldValues,
    loadFieldValuesForDetail: loadWorkOrderFieldValuesForDetail,
    resetDetailFieldValues: resetWorkOrderDetailFieldValues,
  } = useCustomFieldsForList<WorkOrder>({ tableName: WORK_ORDER_CUSTOM_FIELD_TABLE })

  const handleWorkOrderTableRequest = useCallback(
    async (params: any, sort: any, _filter: any, searchFormValues: any, meta?: UniTableRequestMeta) => {
      try {
        const isPrefetch = meta?.purpose === 'prefetch'
        const heavyMetrics = workOrderListHeavyMetricsRef.current
        if (!isPrefetch) {
          workOrderListHeavyMetricsRef.current = false
        }
        const result = await fetchWorkOrderListForTable(
          { current: params.current!, pageSize: params.pageSize! },
          sort,
          _filter,
          searchFormValues,
          {
            include_readiness: !isPrefetch && heavyMetrics,
            include_downstream_push_progress: !isPrefetch,
            // 工序列是展示列；prefetch 结果在 staleTime 内会直接当展示页，不能关
            include_operation_steps: true,
            persistSnapshot: !isPrefetch,
          },
        )
        if (result.success && Array.isArray(result.data)) {
          // 行索引不得在此同步：UniTable prefetchNextPage 也走本 request，
          // 若此处重建 map 会用下一页数据覆盖当前页，导致下推误报「不在当前列表」。
          // 唯一真源：onTableDataChange（仅当前展示页）。
          const data = isPrefetch
            ? result.data
            : await enrichWorkOrderRecordsWithCustomFields(result.data)
          return { ...result, data }
        }
        return result
      } catch (error) {
      window.console.error('获取工单列表失败:', error)
        messageApi.error('获取工单列表失败')
        return {
          data: [],
          success: false,
          total: 0,
        }
      }
    },
    [messageApi, enrichWorkOrderRecordsWithCustomFields]
  )

  // 产品列表状态（按需缓存，禁止弹窗打开时全量预拉）
  const [productList, setProductList] = useState<any[]>([])
  const mergeProductCache = useCallback((rows: any[]) => {
    if (!rows?.length) return
    setProductList((prev) => {
      const byId = new Map<number, any>()
      for (const p of prev) {
        if (p?.id != null) byId.set(Number(p.id), p)
      }
      for (const r of rows) {
        if (r?.id != null) byId.set(Number(r.id), r)
      }
      return Array.from(byId.values())
    })
  }, [])
  // 销售订单列表状态（MTO模式）
  const [salesOrderList, setSalesOrderList] = useState<any[]>([])
  // 生产模式状态（用于控制MTO相关字段显示）
  const [productionMode, setProductionMode] = useState<'MTS' | 'MTO'>('MTS')
  // 工序列表状态
  const [operationList, setOperationList] = useState<any[]>([])
  // 工艺路线列表状态
  const [processRouteList, setProcessRouteList] = useState<any[]>([])
  /** 工艺路线去重：保留首条，避免下拉出现重复项 */
  const uniqueProcessRouteList = useMemo(() => {
    const seen = new Set<string>()
    return processRouteList.filter((route: any) => {
      const key =
        route?.id != null
          ? `id:${route.id}`
          : route?.uuid
            ? `uuid:${route.uuid}`
            : `name:${String(route?.code ?? '')}|${String(route?.name ?? '')}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [processRouteList])
  
  const [workerList, setWorkerList] = useState<any[]>([])
  const [teamList, setTeamList] = useState<any[]>([])
  const [stationList, setStationList] = useState<any[]>([])
  const [equipmentList, setEquipmentList] = useState<any[]>([])
  const [moldList, setMoldList] = useState<any[]>([])
  const [toolList, setToolList] = useState<any[]>([])
  const [workshopList, setWorkshopList] = useState<any[]>([])
  const [workCenterList, setWorkCenterList] = useState<any[]>([])
  const [personnelOptions, setPersonnelOptions] = useState<any[]>([])
  const [resourceOptions, setResourceOptions] = useState<any[]>([])
  const resolveWorkOrderOpListContext = useCallback((): WorkOrderOpListContext => ({
    workshops: workshopList,
    equipments: equipmentList,
    personnelOptions,
  }), [workshopList, equipmentList, personnelOptions])
  // 选中的工序列表（用于创建工单时）
  const [selectedOperations, setSelectedOperations] = useState<any[]>([])
  const [createProcessRouteId, setCreateProcessRouteId] = useState<number | undefined>()
  const [createAddOperationsModalVisible, setCreateAddOperationsModalVisible] = useState(false)
  const [createAddOperationUuids, setCreateAddOperationUuids] = useState<string[]>([])
  const [createAddBomMaterialModalVisible, setCreateAddBomMaterialModalVisible] = useState(false)
  // 当前选中产品的物料来源信息
  const [selectedMaterialSourceInfo, setSelectedMaterialSourceInfo] = useState<{
    sourceType?: string
    sourceTypeName?: string
    validationErrors?: string[]
    canCreateWorkOrder?: boolean
  } | null>(null)
  const [formProductMaterial, setFormProductMaterial] = useState<Material | null>(null)
  const [productBomVersionOptions, setProductBomVersionOptions] = useState<
    Array<{ label: string; value: string }>
  >([])
  const [manufacturingDepartmentOptions, setManufacturingDepartmentOptions] = useState<
    Array<{ label: string; value: number }>
  >([])
  // 与物料档案基础单位下拉同一套：展示单位名称，不把单位编码原样拼进标题
  const [completeTrackingModalOpen, setCompleteTrackingModalOpen] = useState(false)
  const [completeTrackingLoading, setCompleteTrackingLoading] = useState(false)
  const [completeTrackingWorkOrder, setCompleteTrackingWorkOrder] = useState<WorkOrder | null>(null)

  /** 按统一优先级加载生效工艺（产品工艺 API 已聚合路线与工序行） */
  const loadProcessRouteForMaterial = useCallback(async (materialUuid: string) => {
    try {
      const pp = await productProcessApi.get(materialUuid)
      const routeId = pp.processRouteId
      if (!routeId) {
        setCreateProcessRouteId(undefined)
        formRef.current?.setFieldsValue({
          process_route_id: undefined,
          allow_operation_jump: false,
          operations: undefined,
        })
        setSelectedOperations([])
        return
      }

      setCreateProcessRouteId(Number(routeId))
      formRef.current?.setFieldsValue({
        process_route_id: routeId,
        allow_operation_jump: pp.allowOperationJump ?? false,
      })

      const ppAllowJump = Boolean(pp.allowOperationJump)
      const listCtx = resolveWorkOrderOpListContext()
      const mapLinesToOperations = () =>
        (pp.lines ?? [])
          .map((ln, index) => {
            const op =
              operationList.find((o: any) => o.id === ln.operationId) ??
              operationList.find((o: any) => (o.uuid ?? '') === ln.operationUuid)
            if (!op) return null
            const row = workOrderOperationRowFromProductProcessLine(ln, op, {
              sequence: index + 1,
              allowJump: ppAllowJump,
              listContext: listCtx,
            })
            return {
              ...row,
              allow_jump: ppAllowJump,
              is_node_operation: false,
            }
          })
          .filter(Boolean)

      const fromLines = mapLinesToOperations()
      if (fromLines.length > 0) {
        setSelectedOperations(fromLines)
        formRef.current?.setFieldsValue({
          operations: fromLines.map((o) => o.operation_id),
        })
        messageApi.success(`已加载产品工艺及 ${fromLines.length} 个工序`)
        return
      }

      setSelectedOperations([])
      formRef.current?.setFieldsValue({ operations: undefined })
      messageApi.info('已指派工艺路线，暂无工序行；请手工添加工序或到产品工艺页维护')
    } catch (e: any) {
      console.warn('加载产品工艺失败:', e)
      setCreateProcessRouteId(undefined)
      formRef.current?.setFieldsValue({ process_route_id: undefined, operations: undefined })
      setSelectedOperations([])
    }
  }, [operationList, messageApi, resolveWorkOrderOpListContext])

  const availableCreateOperations = useMemo(() => {
    const existingIds = new Set(
      selectedOperations
        .map((o: any) => Number(o?.operation_id))
        .filter((id: number) => Number.isFinite(id) && id > 0),
    )
    return operationList.filter((op: any) => !existingIds.has(Number(op?.id)))
  }, [operationList, selectedOperations])

  const handleAppendCreateOperations = useCallback(() => {
    if (!createAddOperationUuids.length) {
      messageApi.warning('请先选择要添加的工序')
      return
    }

    const operationByUuid = new Map(
      operationList.map((op: any) => [String(op?.uuid), op]),
    )
    const appendRows = createAddOperationUuids
      .map((uuid) => operationByUuid.get(String(uuid)))
      .filter((op): op is any => !!op)
      .filter(
        (op: any) =>
          !selectedOperations.some((exist: any) => Number(exist?.operation_id) === Number(op?.id)),
      )
      .map((op: any, index: number) =>
        workOrderOperationRowFromOperationMaster(op, {
          sequence: selectedOperations.length + index + 1,
          listContext: resolveWorkOrderOpListContext(),
        }),
      )

    if (!appendRows.length) {
      messageApi.warning('所选工序已在清单中')
      return
    }

    const newOps = [...selectedOperations, ...appendRows]
    setSelectedOperations(newOps)
    formRef.current?.setFieldsValue({
      operations: newOps.map((o: any) => o.operation_id),
    })
    setCreateAddOperationsModalVisible(false)
    setCreateAddOperationUuids([])
    messageApi.success(`已添加 ${appendRows.length} 个工序`)
  }, [
    createAddOperationUuids,
    messageApi,
    operationList,
    selectedOperations,
    resolveWorkOrderOpListContext,
  ])
  // 只显示自制件
  const [onlyShowMake, setOnlyShowMake] = useState(true)
  // 从文档加载的产品列表（销售订单/销售预测/需求）
  const [productSourceData, setProductSourceData] = useState<{
    type: string
    materials: any[]
    items?: {
      productId: number
      quantity: number
      variant_attributes?: Record<string, unknown>
      /** 来源销售订单行/头交货日（YYYY-MM-DD） */
      deliveryDate?: string
    }[]
    /** 从销售订单加载时写入，提交时带出 MTO 与销售订单快照 */
    salesOrderRef?: { id: number; code?: string; name?: string }
    demandItemId?: number
  } | null>(null)
  // 紧急插单模拟状态
  const [urgentSimulationVisible, setUrgentSimulationVisible] = useState(false);
  const [simulationLoading, setSimulationLoading] = useState(false);
  const [simulationResult, setSimulationResult] = useState<any>(null);
  const [simulationParams, setSimulationParams] = useState<any>(null);

  // Modal 相关状态（创建/编辑工单）
  const [modalVisible, setModalVisible] = useState(false)
  const [bomFormLines, setBomFormLines] = useState<WorkOrderBomLineRow[]>([])
  const bomFormLinesRef = useRef(bomFormLines)
  const bomPreviewSeqRef = useRef(0)
  const deliveryCreatePrefillRef = useRef<{ salesOrderId?: number } | null>(null)
  const [createWorkOrderMode, setCreateWorkOrderMode] = useState<'normal' | 'peer_group'>('normal')
  const [isEdit, setIsEdit] = useState(false)
  const [currentWorkOrder, setCurrentWorkOrder] = useState<WorkOrder | null>(null)
  const formRef = useRef<any>(null)
  const productBomVersionLoadSeqRef = useRef(0)
  const commitAfterSaveRef = useRef(false)
  const saveAndAuditAfterSaveRef = useRef(false)
  /** 编辑工单打开时的工艺路线 ID，用于识别换路线后须全量替换工序行 */
  const editInitialProcessRouteIdRef = useRef<number | null>(null)
  const workOrderPlannedDatesLocked = useMemo(
    () => isEdit && isWorkOrderPlannedDatesLocked(currentWorkOrder?.status),
    [isEdit, currentWorkOrder?.status],
  )
  const workOrderBomFormReadOnly = useMemo(
    () => isEdit && ['completed', 'cancelled', 'split'].includes(String(currentWorkOrder?.status || '')),
    [currentWorkOrder?.status, isEdit],
  )
  useEffect(() => {
    bomFormLinesRef.current = bomFormLines
  }, [bomFormLines])
  const scheduleWorkOrderBomPreview = useCallback(
    async (
      reason: 'product' | 'quantity' | 'bom_version',
      overrides?: {
        product_id?: number
        quantity?: number
        product_bom_version?: string | null
      },
    ) => {
      if (!(isFormPage || modalVisible) || createWorkOrderMode !== 'normal' || workOrderBomFormReadOnly) return
      const productId =
        overrides?.product_id != null
          ? Number(overrides.product_id)
          : Number(formRef.current?.getFieldValue('product_id'))
      const rawQuantity =
        overrides?.quantity != null
          ? Number(overrides.quantity)
          : Number(formRef.current?.getFieldValue('quantity'))
      const quantity = Number.isFinite(rawQuantity) && rawQuantity > 0 ? rawQuantity : 1
      if (!Number.isFinite(productId) || productId <= 0) return
      const variantRaw = formRef.current?.getFieldValue('variant_attributes')
      let variant_attributes: Record<string, unknown> | undefined
      if (variantRaw) {
        try {
          variant_attributes =
            typeof variantRaw === 'string'
              ? (JSON.parse(variantRaw) as Record<string, unknown>)
              : (variantRaw as Record<string, unknown>)
        } catch {
          variant_attributes = undefined
        }
      }
      const productBomVersion =
        overrides?.product_bom_version !== undefined
          ? overrides.product_bom_version || undefined
          : formRef.current?.getFieldValue('product_bom_version') || undefined
      const seq = bomPreviewSeqRef.current + 1
      bomPreviewSeqRef.current = seq
      const currentLines = bomFormLinesRef.current
      const existingForPreview = reason === 'product' ? [] : bomFormRowsToPreviewPayload(currentLines)
      try {
        const preview = await workOrderApi.previewBomLines({
          product_id: productId,
          quantity,
          product_bom_version: productBomVersion,
          variant_attributes,
          lines: existingForPreview.length ? existingForPreview : undefined,
        })
        if (seq !== bomPreviewSeqRef.current) return
        if (!preview?.length) {
          if (reason === 'product') setBomFormLines([])
          return
        }
        const bomRows = (preview as Array<Record<string, unknown>>).map((line, idx) =>
          mapApiBomLineToFormRow(line, idx),
        )
        const bomMaterialIds = new Set(bomRows.map((row) => Number(row.material_id)))
        const extraKeep =
          reason === 'product'
            ? []
            : currentLines.filter(
                (row) => Number(row.material_id) > 0 && !bomMaterialIds.has(Number(row.material_id)),
              )
        setBomFormLines([...bomRows, ...extraKeep])
      } catch (error: unknown) {
        if (seq !== bomPreviewSeqRef.current) return
        if (reason === 'product') setBomFormLines([])
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.workOrder.formBomPreviewFailed')))
      }
    },
    [createWorkOrderMode, isFormPage, messageApi, modalVisible, t, workOrderBomFormReadOnly],
  )
  useEffect(() => {
    if (isEdit || workOrderBomFormReadOnly) return
    if (!(isFormPage || modalVisible) || createWorkOrderMode !== 'normal') return
    const materialId = Number(formProductMaterial?.id)
    if (!Number.isFinite(materialId) || materialId <= 0) return
    const formProductId = Number(formRef.current?.getFieldValue('product_id'))
    if (!Number.isFinite(formProductId) || formProductId !== materialId) return
    void scheduleWorkOrderBomPreview('product', { product_id: materialId })
  }, [
    createWorkOrderMode,
    formProductMaterial?.id,
    isEdit,
    isFormPage,
    modalVisible,
    scheduleWorkOrderBomPreview,
    workOrderBomFormReadOnly,
  ])
  const openBomLineAddModal = useCallback(() => {
    setCreateAddBomMaterialModalVisible(true)
  }, [])
  const handleAppendBomMaterials = useCallback((selected: Material[]) => {
    if (!selected.length) {
      setCreateAddBomMaterialModalVisible(false)
      return
    }
    const current = bomFormLinesRef.current
    const existingIds = new Set(
      current
        .map((row) => Number(row.material_id))
        .filter((id) => Number.isFinite(id) && id > 0),
    )
    const productBomVersion = formRef.current?.getFieldValue('product_bom_version')
    const stamp = Date.now()
    const nextRows: WorkOrderBomLineRow[] = []
    let duplicateCount = 0
    selected.forEach((mat, idx) => {
      const materialId = Number(mat.id)
      if (!Number.isFinite(materialId) || materialId <= 0) return
      if (existingIds.has(materialId)) {
        duplicateCount += 1
        return
      }
      existingIds.add(materialId)
      nextRows.push({
        key: `bom-manual-${materialId}-${stamp}-${idx}`,
        material_id: materialId,
        material_code: String(mat.mainCode ?? mat.code ?? ''),
        material_name: String(mat.name ?? ''),
        material_spec: mat.specification != null ? String(mat.specification) : undefined,
        unit: mat.baseUnit != null ? String(mat.baseUnit) : undefined,
        required_quantity: 0,
        bom_version: productBomVersion != null ? String(productBomVersion) : undefined,
        issued_quantity: 0,
      })
    })
    if (nextRows.length) {
      mergeProductCache(selected)
      setBomFormLines([...current, ...nextRows])
      messageApi.success(t('app.kuaizhizao.common.materialBatchAdded', { count: nextRows.length }))
    }
    if (duplicateCount > 0 && nextRows.length === 0) {
      messageApi.warning(t('app.kuaizhizao.workOrder.formBomLineDuplicateMaterial'))
    } else if (duplicateCount > 0) {
      messageApi.warning(t('app.kuaizhizao.workOrder.formBomLineDuplicateMaterialSkipped', {
        count: duplicateCount,
      }))
    }
    setCreateAddBomMaterialModalVisible(false)
  }, [mergeProductCache, messageApi, t])
  const manufacturingDepartmentSelectOptions = useMemo(() => {
    const savedId = Number(
      (currentWorkOrder as { manufacturing_department_id?: number } | null)?.manufacturing_department_id,
    )
    const savedName = String(
      (currentWorkOrder as { manufacturing_department_name?: string } | null)?.manufacturing_department_name
        ?? '',
    ).trim()
    if (!Number.isFinite(savedId) || savedId <= 0 || !savedName) {
      return manufacturingDepartmentOptions
    }
    if (manufacturingDepartmentOptions.some((item) => item.value === savedId)) {
      return manufacturingDepartmentOptions
    }
    return [{ label: savedName, value: savedId }, ...manufacturingDepartmentOptions]
  }, [currentWorkOrder, manufacturingDepartmentOptions])

  useEffect(() => {
    if (!isFormPage && !modalVisible) return
    let cancelled = false
    const flattenDepts = (
      nodes: Array<{ id: number; name: string; children?: typeof nodes }>,
      acc: Array<{ label: string; value: number }> = [],
    ) => {
      nodes.forEach((node) => {
        acc.push({ label: node.name, value: node.id })
        if (node.children?.length) flattenDepts(node.children, acc)
      })
      return acc
    }
    void (async () => {
      try {
        const tree = await getDepartmentTree({
          is_active: true,
          host_resource: KUAIZHIZAO_DOC_HOST.workOrder,
        })
        if (cancelled) return
        setManufacturingDepartmentOptions(flattenDepts(tree?.items ?? []))
      } catch (error: unknown) {
        if (cancelled) return
        setManufacturingDepartmentOptions([])
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.workOrder.formDepartmentLoadFailed')))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isFormPage, modalVisible, messageApi, t])

  useEffect(() => {
    if (!isFormPage && !modalVisible) return
    const materialId = Number(formProductMaterial?.id)
    const seq = productBomVersionLoadSeqRef.current + 1
    productBomVersionLoadSeqRef.current = seq
    if (!Number.isFinite(materialId) || materialId <= 0) {
      setProductBomVersionOptions([])
      return
    }
    void (async () => {
      try {
        const items = await bomApi.getByMaterial(materialId, undefined, true)
        if (seq !== productBomVersionLoadSeqRef.current) return
        const versions = new Map<string, { label: string; value: string }>()
        for (const item of items) {
          const version = String(item.version ?? '').trim()
          if (!version || versions.has(version)) continue
          versions.set(version, { label: version, value: version })
        }
        const current = String(formRef.current?.getFieldValue('product_bom_version') ?? '').trim()
        const options = [...versions.values()]
        if (current && !versions.has(current)) {
          options.unshift({ label: current, value: current })
        }
        setProductBomVersionOptions(options)
        if (!current && !isEdit) {
          const defaultVersion = items.find((item) => item.isDefault)?.version
          if (defaultVersion) {
            formRef.current?.setFieldsValue({ product_bom_version: String(defaultVersion) })
            const qty = Number(formRef.current?.getFieldValue('quantity'))
            void scheduleWorkOrderBomPreview('bom_version', {
              product_bom_version: String(defaultVersion),
              quantity: Number.isFinite(qty) && qty > 0 ? qty : undefined,
            })
          }
        }
      } catch (error: unknown) {
        if (seq !== productBomVersionLoadSeqRef.current) return
        setProductBomVersionOptions([])
        messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.workOrder.formProductBomVersionLoadFailed')))
      }
    })()
  }, [formProductMaterial?.id, isEdit, isFormPage, modalVisible, messageApi, scheduleWorkOrderBomPreview, t])

  const {
    customFields: workOrderFormCustomFields,
    customFieldValues: workOrderFormCustomFieldValues,
    loadFieldValues: loadWorkOrderFormFieldValues,
    extractFormValues: extractWorkOrderFormValues,
    saveCustomFieldValues: saveWorkOrderCustomFieldValues,
    resetFieldValues: resetWorkOrderFormFieldValues,
  } = useCustomFields({ tableName: WORK_ORDER_CUSTOM_FIELD_TABLE, loadWhenOpen: true, open: modalVisible })

  // 从加载来源填充表单：当 productSourceData 有 items 且新建工单弹窗打开时，自动填充产品与数量
  useEffect(() => {
    if (
      !productSourceData?.items?.length ||
      (!modalVisible && !isFormPage) ||
      isEdit ||
      !formRef.current
    ) {
      return
    }
    const first = productSourceData.items[0]
    const so = productSourceData.salesOrderRef
    formRef.current.setFieldsValue({
      product_id: first.productId,
      quantity: first.quantity,
      ...(productSourceData.demandItemId
        ? { demand_item_id: productSourceData.demandItemId }
        : {}),
      variant_attributes: first.variant_attributes != null
        ? (typeof first.variant_attributes === 'string'
            ? first.variant_attributes
            : JSON.stringify(first.variant_attributes, null, 2))
        : undefined,
      ...(so?.id
        ? {
            sales_order_id: so.id,
            sales_order_code: so.code,
            sales_order_name: so.name,
            production_mode: 'MTO',
          }
        : {}),
      ...(first.deliveryDate
        ? { required_date: toWorkOrderRequiredDateDayjs(first.deliveryDate) }
        : {}),
    })
    if (so?.id) {
      setProductionMode('MTO')
    }
    // 同步加载物料来源信息与计划数量单位（须写入 formProductMaterial，禁止沿用上次弹窗缓存）
    const selectedMaterial = productSourceData.materials.find((p: any) => p.id === first.productId)
    let cancelled = false
    if (selectedMaterial) {
      const sourceType = selectedMaterial.sourceType || selectedMaterial.source_type
      setSelectedMaterialSourceInfo(resolveMaterialSourceValidation(sourceType, t))
      setFormProductMaterial(selectedMaterial as Material)
      mergeProductCache([selectedMaterial])
      void resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [Number(first.productId)]).then(
        (mats) => {
          if (!cancelled && mats[0]) {
            setFormProductMaterial(mats[0])
            mergeProductCache([mats[0]])
          }
        },
      )
    } else {
      setSelectedMaterialSourceInfo(null)
      setFormProductMaterial(null)
    }
    // 自动加载物料绑定的工艺路线及工序
    if (selectedMaterial?.uuid) loadProcessRouteForMaterial(selectedMaterial.uuid)
    void scheduleWorkOrderBomPreview('product', {
      product_id: Number(first.productId),
      quantity: Number(first.quantity) > 0 ? Number(first.quantity) : undefined,
    })
    return () => {
      cancelled = true
    }
  }, [productSourceData, modalVisible, isFormPage, isEdit, scheduleWorkOrderBomPreview, t])

  // 创建/编辑弹窗所需数据是否已加载
  const [modalDataLoaded, setModalDataLoaded] = useState(false)
  const [modalDataLoading, setModalDataLoading] = useState(false)

  // 延迟加载：打开创建/编辑弹窗或表单页时拉工序/路线/人员/设备/车间等；产品物料走 UniMaterialSelect 按需缓存
  useEffect(() => {
    if (!modalVisible && !isFormPage) return
    if (modalDataLoaded) return
    let cancelled = false
    const loadData = async () => {
      setModalDataLoading(true)
      try {
        const [
          operations,
          routes,
          usersRes,
          teamsRes,
          equipmentRes,
          moldsRes,
          toolsRes,
          workshopsRes,
        ] =
          await Promise.all([
            operationApi.list({ isActive: true, limit: 500 }).catch(() => ({ data: [], total: 0 })),
            processRouteApi.list({ isActive: true, limit: 500 }).catch(() => ({ data: [], total: 0 })),
            searchUserDisplay({ is_active: true, page_size: 200 }).catch(() => ({ items: [] })),
            workGroupApi.list({ is_active: true, limit: 500 }).catch(() => ({ items: [], total: 0 })),
            getEquipmentList({ is_active: true, limit: 300 }).catch(() => ({ items: [] })),
            getMoldList({ is_active: true, limit: 100 }).catch(() => ({ items: [] })),
            toolApi.list({ limit: 100 }).catch(() => ({ items: [] })),
            workshopApi.list({ is_active: true, limit: 500 }).catch(() => ({ items: [], total: 0 })),
          ])
        if (cancelled) return
        setOperationList(unwrapProcessPagedList(operations))
        setProcessRouteList(unwrapProcessPagedList(routes))
        setWorkerList(displayItemsToUsers(usersRes?.items || []))
        const teams = factoryListItems(teamsRes as any)
        setTeamList(teams)
        const personnelOpts: Array<{ label: string; value: string }> = []
        for (const user of (usersRes as any)?.items || []) {
          personnelOpts.push({
            label: `[人员] ${user.full_name || user.username}`,
            value: `U_${user.id}`,
          })
        }
        for (const team of teams) {
          personnelOpts.push({ label: `[小组] ${team.name}`, value: `T_${team.id}` })
        }
        setPersonnelOptions(personnelOpts)
        setEquipmentList(equipmentRes?.items || [])
        setMoldList(moldsRes?.items || [])
        setToolList(toolsRes?.items || [])
        setWorkshopList(factoryListItems(workshopsRes as any))
        setModalDataLoaded(true)
      } catch (error) {
        if (!cancelled) {
          console.error('获取弹窗数据失败:', error)
        }
      } finally {
        if (!cancelled) setModalDataLoading(false)
      }
    }
    loadData()
    return () => { cancelled = true }
  }, [modalVisible, isFormPage, modalDataLoaded])

  // 加载销售订单列表（MTO模式或编辑时）
  useEffect(() => {
    const loadSalesOrders = async () => {
      // 如果是MTO模式，或者正在编辑且工单是MTO模式，加载销售订单列表
      if (
        productionMode === 'MTO' ||
        (modalVisible && currentWorkOrder?.production_mode === 'MTO')
      ) {
        try {
          const orders = await listSalesOrders({ order_type: 'MTO', status: '已确认' })
          setSalesOrderList(orders)
        } catch (error) {
          console.error('获取销售订单列表失败:', error)
          setSalesOrderList([])
        }
      }
    }
    loadSalesOrders()
  }, [productionMode, modalVisible, currentWorkOrder])

  // Drawer 相关状态（详情查看）
  const [drawerVisible, setDrawerVisible] = useState(false)
  const [workOrderDetail, setWorkOrderDetail] = useState<WorkOrder | null>(null)
  const [sopSidebarOpen, setSopSidebarOpen] = useState(false)
  const handleWorkOrderAuditSuccess = useCallback(async () => {
    invalidateStatistics()
    actionRef.current?.reload()
    if (workOrderDetail?.id != null) {
      try {
        const updated = await workOrderApi.get(String(workOrderDetail.id))
        setWorkOrderDetail(updated)
      } catch {
        /* 详情刷新失败不影响列表 */
      }
    }
  }, [workOrderDetail?.id])
  useRegisterAiContext(
    drawerVisible && workOrderDetail
      ? {
          screenLabel: t('app.kuaizhizao.workOrder.pageTitle'),
          resourceKey: 'kuaizhizao:work_order',
          recordId: workOrderDetail.id,
          recordLabel: workOrderDetail.code,
        }
      : { screenLabel: t('app.kuaizhizao.workOrder.pageTitle') },
  )
  /** 详情抽屉：单据跟踪 refresh（生命周期时间线共用） */
  const [woTrackingRefreshKey, setWoTrackingRefreshKey] = useState(0)

  const [workOrderOperations, setWorkOrderOperations] = useState<any[]>([])
  const [operationsModalVisible, setOperationsModalVisible] = useState(false)
  const [currentOperation, setCurrentOperation] = useState<any>(null)
  const operationFormRef = useRef<any>()

  // 行展开相关状态
  const [operationExpandedRowKeys, setOperationExpandedRowKeys] = useState<React.Key[]>([])
  const [workOrderTreeExpandedRowKeys, setWorkOrderTreeExpandedRowKeys] = useState<React.Key[]>([])
  const operationExpandedRowKeysRef = useRef(operationExpandedRowKeys)
  operationExpandedRowKeysRef.current = operationExpandedRowKeys
  const [expandedOperationsMap, setExpandedOperationsMap] = useState<Record<number, any[]>>({})
  const expandedOperationsMapRef = useRef(expandedOperationsMap)
  expandedOperationsMapRef.current = expandedOperationsMap
  const [expandedWorkOrderDetailMap, setExpandedWorkOrderDetailMap] = useState<Record<number, WorkOrder>>({})
  const expandedWorkOrderDetailMapRef = useRef(expandedWorkOrderDetailMap)
  expandedWorkOrderDetailMapRef.current = expandedWorkOrderDetailMap
  const [loadingOperationsMap, setLoadingOperationsMap] = useState<Record<number, boolean>>({})
  const loadingOperationsMapRef = useRef(loadingOperationsMap)
  loadingOperationsMapRef.current = loadingOperationsMap

  // 创建返工单相关状态
  const [reworkModalVisible, setReworkModalVisible] = useState(false)
  const [currentWorkOrderForRework, setCurrentWorkOrderForRework] = useState<WorkOrder | null>(null)
  const [reworkModalOperations, setReworkModalOperations] = useState<any[]>([])
  const [reworkableQuantity, setReworkableQuantity] = useState<number>(0)
  const [reworkDefaultStartOpId, setReworkDefaultStartOpId] = useState<number | undefined>()
  const [reworkSubmitLoading, setReworkSubmitLoading] = useState(false)

  // 创建工序委外相关状态
  const [outsourceModalVisible, setOutsourceModalVisible] = useState(false)
  const [currentWorkOrderForOutsource, setCurrentWorkOrderForOutsource] =
    useState<WorkOrder | null>(null)
  const outsourceFormRef = useRef<any>(null)
  const [supplierList, setSupplierList] = useState<any[]>([])
  const [outsourceOptionsByOpId, setOutsourceOptionsByOpId] = useState<
    Record<number, { outsourceable_quantity: number }>
  >({})
  const [outsourceOptionsList, setOutsourceOptionsList] = useState<any[]>([])
  const [outsourcePreviewOpen, setOutsourcePreviewOpen] = useState(false)
  const [outsourcePreviewData, setOutsourcePreviewData] = useState<PushPreviewResponse | null>(null)
  const [outsourcePreviewSelectedOpIds, setOutsourcePreviewSelectedOpIds] = useState<number[]>([])
  const [outsourceLockedOperationId, setOutsourceLockedOperationId] = useState<number | null>(null)
  const [outsourceLockedMaxQty, setOutsourceLockedMaxQty] = useState(0)

  // 冻结/解冻相关状态
  const [freezeModalVisible, setFreezeModalVisible] = useState(false)
  const [currentWorkOrderForFreeze, setCurrentWorkOrderForFreeze] = useState<WorkOrder | null>(null)
  const freezeFormRef = useRef<any>(null)

  // 批量冻结相关状态
  const [batchFreezeModalVisible, setBatchFreezeModalVisible] = useState(false)
  const [batchFreezeReason, setBatchFreezeReason] = useState<string>('')

  // 批量设置优先级相关状态
  const [batchPriorityModalVisible, setBatchPriorityModalVisible] = useState(false)
  const [batchPriority, setBatchPriority] = useState<string>('normal')

  // 合并工单相关状态
  const [mergeModalVisible, setMergeModalVisible] = useState(false)
  const [mergeTargetWorkOrderIds, setMergeTargetWorkOrderIds] = useState<number[]>([])
  const mergeFormRef = useRef<any>(null)
  const [mergeLoading, setMergeLoading] = useState(false)
  const [dissolveGroupLoading, setDissolveGroupLoading] = useState(false)

  // 拆分工单相关状态
  const [splitModalVisible, setSplitModalVisible] = useState(false)
  const [currentWorkOrderForSplit, setCurrentWorkOrderForSplit] = useState<WorkOrder | null>(null)
  const [splitCount, setSplitCount] = useState<number>(2)
  const [splitType, setSplitType] = useState<'count' | 'quantity' | 'serial'>('count')
  const [splitQuantities, setSplitQuantities] = useState<number[]>([])
  const [splitSerialNos, setSplitSerialNos] = useState<string[]>([])

  // 派工相关状态
  const [dispatchModalVisible, setDispatchModalVisible] = useState(false)
  const [currentOperationForDispatch, setCurrentOperationForDispatch] = useState<any>(null)
  const [equipmentDispatchPreviewOpen, setEquipmentDispatchPreviewOpen] = useState(false)
  const [equipmentDispatchPreviewUuid, setEquipmentDispatchPreviewUuid] = useState<string | null>(null)
  const [equipmentDispatchPreviewMeta, setEquipmentDispatchPreviewMeta] = useState<{ code: string; name: string }>({
    code: '',
    name: '',
  })
  const [equipmentDispatchSnapshotsById, setEquipmentDispatchSnapshotsById] = useState<
    Record<number, EquipmentDispatchSnapshot>
  >({})
  const [equipmentDispatchSnapshotsLoading, setEquipmentDispatchSnapshotsLoading] = useState(false)
  const [equipmentDispatchSelectOpen, setEquipmentDispatchSelectOpen] = useState(false)
  const [currentWorkOrderForDispatch, setCurrentWorkOrderForDispatch] = useState<WorkOrder | null>(
    null
  )
  const [dispatchPickListsLoading, setDispatchPickListsLoading] = useState(false)
  const dispatchFormRef = useRef<any>(null)

  /** 工序卡点击环形进度：快速报工 */
  const [quickReportingModalVisible, setQuickReportingModalVisible] = useState(false)
  const [quickReportingWorkOrder, setQuickReportingWorkOrder] = useState<WorkOrder | null>(null)
  const [quickReportingOperation, setQuickReportingOperation] = useState<any>(null)
  const [quickReportingRouteOperations, setQuickReportingRouteOperations] = useState<any[]>([])
  const quickReportingFormRef = useRef<any>(null)
  const quickReportingProxyWorkerRef = useRef<Pick<User, 'id' | 'full_name' | 'username'> | null>(null)
  const quickReportingTeamRef = useRef<{ id: number; name: string } | null>(null)
  const currentUser = useCurrentUser()
  const canProxyReporting = useMemo(
    () =>
      hasModulePermission(
        currentUser ?? undefined,
        'kuaizhizao:production-execution-reporting',
        'assign',
      ),
    [currentUser]
  )

  /** 快速报工：通过 ProForm initialValues 在挂载时填入（避免 destroyOnHidden 下 setFieldsValue 早于表单挂载导致空白） */
  const quickReportingInitialValues = useMemo(() => {
    if (!quickReportingModalVisible || !quickReportingWorkOrder || !quickReportingOperation) {
      return undefined
    }
    const qtyBase = Number(quickReportingWorkOrder.quantity) || 0
    const defaultWorkTime = buildDefaultReportingWorkTime(
      quickReportingOperation.actual_start_date ?? quickReportingOperation.actualStartDate,
    )
    const workTimeFields = {
      work_start_time: defaultWorkTime.work_start_time,
      work_end_time: defaultWorkTime.work_end_time,
      work_hours: defaultWorkTime.work_hours,
    }
    if (quickReportingOperation.reporting_type === 'status') {
      return {
        completed_status: 'completed',
        ...workTimeFields,
        remarks: undefined,
        producer_mode: 'worker',
        report_team_id: undefined,
      }
    }
    const remBase = getRemainingReportableQuantity(
      quickReportingOperation,
      qtyBase,
      quickReportingWorkOrder,
      quickReportingRouteOperations,
    )
    const rem = convertBaseQtyToProductionDisplay(remBase, quickReportingWorkOrder)
    return {
      ...resolveDefaultReportingQuantityFields(
        rem,
        executionConfig?.default_reporting_quantity_mode,
      ),
      defect_type: undefined,
      defect_reason_text: undefined,
      ...workTimeFields,
      remarks: undefined,
      producer_mode: 'worker',
      report_team_id: undefined,
    }
  }, [
    quickReportingModalVisible,
    quickReportingWorkOrder,
    quickReportingOperation,
    quickReportingRouteOperations,
    executionConfig?.default_reporting_quantity_mode,
  ])

  /** 创建返工单：通过 initialValues 在挂载时填入（避免 destroyOnHidden 下 setFieldsValue 时序问题） */
  const reworkFormInitialValues = useMemo(() => {
    if (!reworkModalVisible || !currentWorkOrderForRework) {
      return undefined
    }
    const defaultQty = reworkableQuantity > 0 ? reworkableQuantity : undefined
    return {
      quantity: defaultQty,
      rework_type: '返工',
      routing_mode: 'DYNAMIC',
      verification_required: false,
      start_work_order_operation_id: reworkDefaultStartOpId,
    }
  }, [reworkModalVisible, currentWorkOrderForRework, reworkableQuantity, reworkDefaultStartOpId])

  /** 快速报工：解析路线工序列表（用于判断是否末道） */
  useEffect(() => {
    if (!quickReportingModalVisible || !quickReportingWorkOrder?.id) {
      setQuickReportingRouteOperations([])
      return
    }
    const wid = quickReportingWorkOrder.id
    const cached = expandedOperationsMap[wid]
    if (cached?.length) {
      setQuickReportingRouteOperations(cached)
      return
    }
    let cancelled = false
    workOrderApi.getOperations(wid.toString()).then((ops) => {
      if (!cancelled) setQuickReportingRouteOperations(ops || [])
    })
    return () => {
      cancelled = true
    }
  }, [quickReportingModalVisible, quickReportingWorkOrder?.id, expandedOperationsMap])

  const quickReportingIsLastOperation = useMemo(
    () => resolveIsLastOperation(quickReportingOperation, quickReportingRouteOperations),
    [quickReportingOperation, quickReportingRouteOperations],
  )

  const quickReportingWarehouseRequired = useMemo(
    () =>
      isInboundWarehouseRequiredForLastOperation(
        quickReportingIsLastOperation,
        executionConfig?.last_operation_auto_inbound_mode,
      ),
    [quickReportingIsLastOperation, executionConfig?.last_operation_auto_inbound_mode],
  )

  const quickReportingLastInboundHint = useMemo(() => {
    if (!quickReportingIsLastOperation) return ''
    return resolveLastInboundHint(t, buildLastInboundHintOptions(executionConfig))
  }, [quickReportingIsLastOperation, executionConfig, t])

  useEffect(() => {
    if (!quickReportingModalVisible || !quickReportingIsLastOperation || !quickReportingWorkOrder?.id) {
      return
    }
    let cancelled = false
    workOrderApi
      .getDefaultInboundWarehouse(String(quickReportingWorkOrder.id))
      .then((res) => {
        if (cancelled || !res?.warehouse_id) return
        quickReportingFormRef.current?.setFieldsValue({
          inbound_warehouse_id: res.warehouse_id,
          inbound_warehouse_name: res.warehouse_name ?? undefined,
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [quickReportingModalVisible, quickReportingIsLastOperation, quickReportingWorkOrder?.id])

  useEffect(() => {
    if (!quickReportingModalVisible || !canProxyReporting || !quickReportingOperation) {
      if (!quickReportingModalVisible) quickReportingProxyWorkerRef.current = null
      return
    }
    let cancelled = false
    const mode = executionConfig?.default_production_worker_mode
    ;(async () => {
      const picked = pickDefaultProductionWorker(mode, quickReportingOperation, currentUser)
      let uuid = picked.uuid
      if (!uuid && picked.id) {
        try {
          const res = await searchUserDisplay({ is_active: true, page_size: 200 })
          const u = res.items?.find((x) => x.id === picked.id)
          if (u) {
            uuid = u.uuid
            quickReportingProxyWorkerRef.current = {
              id: u.id,
              full_name: u.full_name || u.username || picked.full_name,
              username: u.username,
            }
          }
        } catch {
          /* ignore */
        }
      }
      if (cancelled) return
      if (!quickReportingProxyWorkerRef.current) {
        quickReportingProxyWorkerRef.current = {
          id: picked.id,
          full_name: picked.full_name,
          username: picked.username || '',
        }
      }
      setTimeout(() => {
        const worker = quickReportingProxyWorkerRef.current
        quickReportingFormRef.current?.setFieldsValue({
          proxy_worker_uuid: uuid || undefined,
          proxy_worker_id: worker?.id,
          proxy_worker_name: worker ? worker.full_name || worker.username : undefined,
        })
      }, 0)
    })()
    return () => {
      cancelled = true
    }
  }, [
    quickReportingModalVisible,
    canProxyReporting,
    quickReportingOperation?.operation_id,
    quickReportingOperation?.assigned_worker_id,
    quickReportingOperation?.assigned_worker_name,
    // 工序档案默认人员变化时需重算默认选中
    JSON.stringify(quickReportingOperation?.default_operators || []),
    quickReportingWorkOrder?.id,
    executionConfig?.default_production_worker_mode,
    currentUser?.id,
    currentUser?.uuid,
    currentUser?.full_name,
    currentUser?.username,
  ])

  // 工序派工弹窗：打开时拉取派工下拉数据（含车间/工作中心），不依赖新建工单弹窗是否打开过
  useEffect(() => {
    if (!dispatchModalVisible) return
    let cancelled = false
    const assignedEquipmentId = Number(currentOperationForDispatch?.assigned_equipment_id ?? 0)
    const load = async () => {
      setDispatchPickListsLoading(true)
      try {
        const equipmentParams: {
          is_active: boolean
          limit: number
          include_equipment_id?: number
        } = { is_active: true, limit: 300 }
        if (Number.isInteger(assignedEquipmentId) && assignedEquipmentId > 0) {
          equipmentParams.include_equipment_id = assignedEquipmentId
        }
        const [users, teams, stations, equipment, molds, tools, workshops, workCenters] = await Promise.all([
          searchUserDisplay({ is_active: true, page_size: 200 }).catch(() => ({ items: [] })),
          workGroupApi.list({ is_active: true, limit: 500 }).catch(() => ({ items: [], total: 0 })),
          workstationApi.list({ is_active: true, limit: 1000 }).catch(() => ({ items: [], total: 0 })),
          getEquipmentList(equipmentParams).catch(() => ({ items: [] })),
          getMoldList({ is_active: true, limit: 300 }).catch(() => ({ items: [] })),
          toolApi.list({ limit: 300 }).catch(() => ({ items: [] })),
          workshopApi.list({ is_active: true, limit: 500 }).catch(() => ({ items: [], total: 0 })),
          workCenterApi.list({ is_active: true, limit: 500 }).catch(() => ({ items: [], total: 0 })),
        ])
        if (cancelled) return
        setWorkerList(displayItemsToUsers(users?.items ?? []))
        setTeamList(factoryListItems(teams as any))
        setStationList(factoryListItems(stations as any))
        setEquipmentList(equipment?.items ?? [])
        setMoldList(molds?.items ?? [])
        setToolList(
          (tools as any)?.items ?? (Array.isArray(tools) ? tools : [])
        )
        setWorkshopList(factoryListItems(workshops as any))
        setWorkCenterList(factoryListItems(workCenters as any))

        const pOpts: any[] = [];
        ((users as any)?.items || []).forEach((u: any) => pOpts.push({ label: `[人员] ${u.full_name || u.username}`, value: `U_${u.id}` }));
        factoryListItems(teams as any).forEach((t: any) => pOpts.push({ label: `[小组] ${t.name}`, value: `T_${t.id}` }));
        setPersonnelOptions(pOpts);

        const rOpts: any[] = [];
        factoryListItems(workCenters as any).forEach((wc: any) => rOpts.push({ label: `[中心] ${wc.code || ''} ${wc.name || ''}`.trim(), value: `WC_${wc.id}` }));
        factoryListItems(stations as any).forEach((s: any) => rOpts.push({ label: `[工位] ${s.code || ''} ${s.name || ''}`.trim(), value: `S_${s.id}` }));
        setResourceOptions(rOpts);
      } finally {
        if (!cancelled) setDispatchPickListsLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [dispatchModalVisible, currentOperationForDispatch])

  useEffect(() => {
    if (!equipmentDispatchSelectOpen) {
      return
    }
    if (!equipmentReadPerms.canRead) {
      return
    }
    const ids = equipmentList.map((row) => Number(row.id)).filter((id) => Number.isInteger(id) && id > 0)
    if (!ids.length) {
      setEquipmentDispatchSnapshotsById({})
      return
    }
    let cancelled = false
    const loadSnapshots = async () => {
      setEquipmentDispatchSnapshotsLoading(true)
      try {
        const res = await equipmentApi.getDispatchSnapshots({
          equipment_ids: ids,
        })
        if (cancelled) {
          return
        }
        const next: Record<number, EquipmentDispatchSnapshot> = {}
        for (const item of res?.items ?? []) {
          next[item.equipment_id] = item as EquipmentDispatchSnapshot
        }
        setEquipmentDispatchSnapshotsById(next)
      } catch {
        if (!cancelled) {
          setEquipmentDispatchSnapshotsById({})
          messageApi.warning(t('app.kuaizhizao.workOrder.equipmentDispatchPreview.cardSnapshotLoadFailed'))
        }
      } finally {
        if (!cancelled) {
          setEquipmentDispatchSnapshotsLoading(false)
        }
      }
    }
    void loadSnapshots()
    return () => {
      cancelled = true
    }
  }, [equipmentDispatchSelectOpen, equipmentList, equipmentReadPerms.canRead, messageApi, t])

  useEffect(() => {
    if (!dispatchModalVisible) {
      setEquipmentDispatchSelectOpen(false)
      setEquipmentDispatchSnapshotsById({})
    }
  }, [dispatchModalVisible])

  const [syncModalVisible, setSyncModalVisible] = useState(false)
  const [syncFreshnessKey, setSyncFreshnessKey] = useState(0)
  const loadWorkOrderSyncBinding = useCallback(() => getWorkOrderSyncBinding(), [])

  const selectedRows = useMemo(() => {
    return selectedRowKeys.map(key => {
      // Try to find in current list via actionRef or other state if possible, 
      // but for simple consistency we can just use the key-based approach in the components that need it
      // or define it here if we have a way to access the full data.
      // Since ProTable actionRef.current?.asRow?.(key) is ideal but might not be available yet:
      return (actionRef.current as any)?.asRow?.(key);
    }).filter(Boolean);
  }, [selectedRowKeys, actionRef.current]);

  /** 解析工艺路线工序序列：工时/工价/资源与产品工艺路线编辑同源 */
  const parseOperationSequence = useCallback(
    (seq: any, opList: any[]) =>
      parseWorkOrderOperationsFromRouteSequence(
        seq,
        opList,
        false,
        resolveWorkOrderOpListContext(),
      ),
    [resolveWorkOrderOpListContext],
  )


  /** 参考销售订单：先打开弹窗，再让 CodeField 自动生成编号 */
  const handleCreate = () => {
    if (createWorkOrderMode === 'peer_group') {
      setIsEdit(false)
      setCurrentWorkOrder(null)
      editInitialProcessRouteIdRef.current = null
      setProductionMode('MTS')
      setSelectedOperations([])
      setSelectedMaterialSourceInfo(null)
      setFormProductMaterial(null)
      setProductList([])
      setModalVisible(true)
      return
    }
    navigate(`${WORK_ORDER_LIST_PATH}/new`)
    return
  }

  const initWorkOrderCreateForm = () => {
    setIsEdit(false)
    setCurrentWorkOrder(null)
    editInitialProcessRouteIdRef.current = null
    setCreateWorkOrderMode('normal')
    setProductionMode('MTS') // 重置为MTS模式
    setSelectedOperations([]) // 清空选中的工序
    setSelectedMaterialSourceInfo(null) // 清空物料来源信息
    setFormProductMaterial(null) // 计划数量单位依赖此缓存，须与上次编辑/选料隔离
    setProductList([]) // 与上次弹窗选料缓存隔离；选料/编辑/来源单据时再按需 merge
    setBomFormLines([])
    setModalVisible(true)
    // FormModalTemplate 设置了 destroyOnHidden，每次打开 ProForm 都会重新挂载为空，
    // 不需要用 setTimeout 等 ref 就绪再 resetFields
  }

  useEffect(() => {
    if (!isDeliveryCreateQuery(location.search)) return
    const sp = new URLSearchParams(location.search)
    const salesOrderIdRaw = sp.get('sales_order_id')
    deliveryCreatePrefillRef.current = {
      salesOrderId: salesOrderIdRaw ? Number(salesOrderIdRaw) : undefined,
    }
    navigate(`${WORK_ORDER_LIST_PATH}/new${location.search}`, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search])

  useEffect(() => {
    if (
      (!modalVisible && !isFormPage) ||
      isEdit ||
      !deliveryCreatePrefillRef.current?.salesOrderId
    ) {
      return
    }
    const salesOrderId = deliveryCreatePrefillRef.current.salesOrderId
    deliveryCreatePrefillRef.current = null
    let cancelled = false
    void (async () => {
      try {
        const order = await getSalesOrder(salesOrderId, { includeItems: true })
        if (cancelled) return
        const items = order.items ?? []
        const line =
          items.find((it) => Number(it.material_id) > 0 && Number(it.order_quantity) > 0) ?? items[0]
        const materialId = Number(line?.material_id)
        const quantity = Number(line?.order_quantity ?? 0)
        if (!Number.isFinite(materialId) || materialId <= 0) {
          formRef.current?.setFieldsValue({
            sales_order_id: salesOrderId,
            sales_order_code: order.order_code,
            production_mode: 'MTO',
          })
          setProductionMode('MTO')
          return
        }
        const mats = await resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [materialId])
        if (cancelled) return
        if (mats.length) mergeProductCache(mats)
        const deliveryDate = pickSalesOrderDeliveryDate(order, {
          productId: materialId,
          salesOrderItemId: line?.id,
        })
        setProductSourceData({
          type: 'sales_order',
          materials: mats,
          items: [
            {
              productId: materialId,
              quantity: quantity > 0 ? quantity : 1,
              deliveryDate,
            },
          ],
          salesOrderRef: {
            id: order.id,
            code: order.order_code,
            name: order.order_name ?? order.order_code,
          },
        })
      } catch (error: unknown) {
        if (!cancelled) {
          messageApi.error(getApiErrorMessage(error, t('common.loadFailed')))
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isFormPage, mergeProductCache, messageApi, modalVisible, isEdit, t])

  const resetComputationPullPreview = useCallback(() => {
    setComputationPullPreviewOpen(false)
    setComputationPullSourceId(null)
    setComputationPullPreviewData(null)
    setComputationPullPreviewError(null)
    setComputationPullMode('draft')
    setComputationPullSelectedItemIds([])
  }, [])

  const openComputationPullPreview = useCallback(
    async (
      computationId: number,
      handoff?: Omit<DemandComputationToWorkOrderHandoffPayload, 'computationId'>,
    ) => {
      setComputationPullPreviewOpen(true)
      setComputationPullPreviewLoading(true)
      setComputationPullPreviewConfirming(false)
      setComputationPullSourceId(computationId)
      setComputationPullPreviewData(null)
      setComputationPullPreviewError(null)
      setComputationPullMode(handoff?.pushMode === 'confirm' ? 'confirm' : 'draft')
      setComputationPullSelectedItemIds([])
      try {
        const data = await getPushPreview(computationId, {
          production: 'work_order',
          generate_mode: 'work_order_only',
          ...(handoff?.workOrderGranularity
            ? { work_order_granularity: handoff.workOrderGranularity }
            : {}),
          ...(handoff?.pushMode ? { push_mode: handoff.pushMode } : {}),
        })
        setComputationPullPreviewData(data)
        const prodRows = (data.items || []).filter(
          (row) =>
            (row.target_document === 'work_order' ||
              row.target_document === 'outsource_work_order') &&
            Number(row.max_push_quantity ?? 0) > 0,
        )
        const defaultIds = prodRows.map((row) => Number(row.item_id))
        if (handoff?.selectedItemIds?.length) {
          const allowed = new Set(defaultIds)
          setComputationPullSelectedItemIds(
            handoff.selectedItemIds.filter((id) => allowed.has(id)),
          )
        } else {
          setComputationPullSelectedItemIds(defaultIds)
        }
      } catch (e: any) {
        setComputationPullPreviewError(
          e?.response?.data?.detail || e?.message || t('app.kuaizhizao.workOrder.computationPullPreviewFailed'),
        )
      } finally {
        setComputationPullPreviewLoading(false)
      }
    },
    [t],
  )

  const handleComputationPullConfirm = useCallback(async () => {
    if (!computationPullSourceId || computationPullPreviewError) return
    if (computationPullPreviewData?.has_blocking_issues) return
    if (
      computationPullMode === 'confirm' &&
      (computationPullPreviewData?.validation_failures?.length ?? 0) > 0
    ) {
      return
    }
    const prodRows = (computationPullPreviewData?.items || []).filter(
      (row) =>
        (row.target_document === 'work_order' || row.target_document === 'outsource_work_order') &&
        Number(row.max_push_quantity ?? 0) > 0,
    )
    const selectedIds = computationPullSelectedItemIds.filter((id) =>
      prodRows.some((row) => Number(row.item_id) === id),
    )
    if (prodRows.length > 0 && !selectedIds.length) {
      messageApi.warning(t('app.kuaizhizao.workOrder.computationPull.selectLinesFirst'))
      return
    }
    setComputationPullPreviewConfirming(true)
    try {
      const res = await generateOrdersFromComputation(computationPullSourceId, 'work_order_only', {
        allowDraft: computationPullMode === 'draft',
        pushMode: computationPullMode,
        selected_item_ids: prodRows.length > 0 ? selectedIds : undefined,
      })
      const count = Number(res?.work_order_count ?? res?.work_orders?.length ?? 0)
      messageApi.success(
        count > 0
          ? t('app.kuaizhizao.workOrder.pullFromComputationSuccessWithCount', {
              source: pullFromDemandComputationAction.sourceLabel,
              target: pullFromDemandComputationAction.targetLabel,
              count,
            })
          : t('app.kuaizhizao.workOrder.pullFromComputationSuccess', {
              source: pullFromDemandComputationAction.sourceLabel,
              target: pullFromDemandComputationAction.targetLabel,
            }),
      )
      resetComputationPullPreview()
      actionRef.current?.reload()
      invalidateStatistics()
    } catch (e: any) {
      messageApi.error(
        e?.response?.data?.detail ||
          t('app.kuaizhizao.workOrder.pullFromComputationFailed', {
            source: pullFromDemandComputationAction.sourceLabel,
            target: pullFromDemandComputationAction.targetLabel,
          }),
      )
    } finally {
      setComputationPullPreviewConfirming(false)
    }
  }, [
    computationPullMode,
    computationPullPreviewData?.has_blocking_issues,
    computationPullPreviewData?.items,
    computationPullPreviewData?.validation_failures?.length,
    computationPullPreviewError,
    computationPullSelectedItemIds,
    computationPullSourceId,
    messageApi,
    pullFromDemandComputationAction.sourceLabel,
    pullFromDemandComputationAction.targetLabel,
    resetComputationPullPreview,
    t,
  ])

  const resetSoPullPreview = useCallback(() => {
    setSoPullPreviewOpen(false)
    setSoPullSourceId(null)
    setSoPullPreviewData(null)
    setSoPullSelectedItemIds([])
    setSoPullQuantities({})
    setSoPullWorkCenters({})
    setSoPullMode('draft')
    setSoPullGranularity('grouped')
    setSoPullBomParams({})
    setSoPullBomMaterials([])
    setSoPullBomMaterialsLoading(false)
    setSoPullBomExpand({})
  }, [])

  const ensureSoPullWorkCenters = useCallback(async () => {
    if (soPullWorkCenterList.length > 0) return
    try {
      setSoPullWorkCenterLoading(true)
      const listRes = await workCenterApi.list({ is_active: true, limit: 1000 })
      setSoPullWorkCenterList(factoryListItems(listRes as any))
    } catch (e: any) {
      messageApi.warning(e?.message || t('app.kuaizhizao.salesOrder.loadWorkCentersFailed'))
    } finally {
      setSoPullWorkCenterLoading(false)
    }
  }, [messageApi, soPullWorkCenterList.length, t])

  const openSoPullPreview = useCallback(
    async (salesOrderId: number, preferredItemIds?: number[]) => {
      setSoPullPreviewOpen(true)
      setSoPullPreviewLoading(true)
      setSoPullPreviewConfirming(false)
      setSoPullSourceId(salesOrderId)
      setSoPullPreviewData(null)
      setSoPullSelectedItemIds([])
      setSoPullQuantities({})
      setSoPullWorkCenters({})
      setSoPullMode('draft')
      setSoPullGranularity('grouped')
      setSoPullBomParams({})
      setSoPullBomMaterials([])
      setSoPullBomExpand({})
      try {
        const [res] = await Promise.all([
          previewPushSalesOrderToWorkOrder(salesOrderId),
          ensureSoPullWorkCenters(),
        ])
        setSoPullPreviewData(res)
        const preferred = new Set(
          (preferredItemIds || []).map((id) => Number(id)).filter((id) => id > 0),
        )
        const ids: number[] = []
        const qtyMap: Record<number, number> = {}
        const bomExpandMap: Record<number, boolean> = {}
        ;(res.items || []).forEach((row: any) => {
          const itemId = Number(row.item_id)
          if (!Number.isFinite(itemId) || itemId <= 0) return
          const defaultQty = resolveWorkOrderDefaultPushQuantity(row)
          qtyMap[itemId] = defaultQty > 0 ? defaultQty : 0
          bomExpandMap[itemId] = row.has_bom === true
          if (defaultQty <= 0) return
          if (preferred.size > 0) {
            if (preferred.has(itemId)) ids.push(itemId)
          } else {
            ids.push(itemId)
          }
        })
        setSoPullSelectedItemIds(ids)
        setSoPullQuantities(qtyMap)
        setSoPullBomExpand(bomExpandMap)
        if (res.push_mode_default === 'confirm') setSoPullMode('confirm')
        const shouldLoadBomVersions =
          (res.items || []).some((row: any) => row?.has_bom) || res.bom_multi_version_allowed
        if (shouldLoadBomVersions) {
          setSoPullBomMaterialsLoading(true)
          void loadDirectPushBomMaterials(res.items || [])
            .then((loaded) => {
              setSoPullBomMaterials(loaded)
              const defaults = defaultMaterialBomVersionsFromRows(loaded)
              if (Object.keys(defaults).length > 0) {
                setSoPullBomParams({ material_bom_versions: defaults })
              }
            })
            .finally(() => setSoPullBomMaterialsLoading(false))
        }
      } catch (e: any) {
        messageApi.error(e?.message || e?.response?.data?.detail || t('app.kuaizhizao.workOrder.soPullPreviewFailed'))
        resetSoPullPreview()
      } finally {
        setSoPullPreviewLoading(false)
      }
    },
    [ensureSoPullWorkCenters, messageApi, resetSoPullPreview, t],
  )

  useEffect(() => {
    const raw = searchParams.get('pullFromSalesOrderId')
    const id = raw ? Number(raw) : NaN
    if (!Number.isFinite(id) || id <= 0) return
    const sig = String(id)
    if (soPullFromSalesOrderDeepLinkRef.current === sig) return
    soPullFromSalesOrderDeepLinkRef.current = sig
    void openSoPullPreview(id)
    const next = new URLSearchParams(searchParams)
    next.delete('pullFromSalesOrderId')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, openSoPullPreview])

  useEffect(() => {
    const raw = searchParams.get('pullFromDemandComputationId')
    const id = raw ? Number(raw) : NaN
    if (!Number.isFinite(id) || id <= 0) return
    const sig = String(id)
    if (dcPullFromComputationDeepLinkRef.current === sig) return
    dcPullFromComputationDeepLinkRef.current = sig
    const handoff = consumeDemandComputationToWorkOrderHandoff(id)
    void openComputationPullPreview(id, handoff ?? undefined)
    const next = new URLSearchParams(searchParams)
    next.delete('pullFromDemandComputationId')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, openComputationPullPreview])

  const handleSoPullConfirm = useCallback(async () => {
    if (!soPullSourceId || !soPullPreviewData) return
    if (soPullPreviewData.has_blocking_issues && soPullPreviewData.blocking_reason) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(soPullPreviewData.blocking_reason, t) ||
          t('app.kuaizhizao.salesOrder.pushFailed'),
      )
      return
    }
    const rows = (soPullPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0)
    const rowById = new Map<number, any>()
    rows.forEach((row: any) => rowById.set(Number(row.item_id), row))
    const selectedIds = soPullSelectedItemIds.filter((id) => rowById.has(id))
    if (!selectedIds.length) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'))
      return
    }
    const selectedQuantities: Record<number, number> = {}
    const selectedWorkCenters: Record<number, number> = {}
    const selectedBlockingIssues: string[] = []
    for (const id of selectedIds) {
      const row = rowById.get(id)
      const qty = Number(soPullQuantities[id] ?? 0)
      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0)
      if (!Number.isFinite(qty) || qty <= 0) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }))
        return
      }
      if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', { code: row?.material_code || id }))
        return
      }
      if (Array.isArray(row?.blocking_issues) && row.blocking_issues.length > 0) {
        selectedBlockingIssues.push(...row.blocking_issues.map((m: string) => String(m)))
      }
      const centerId = Number(soPullWorkCenters[id] ?? 0)
      if (Number.isFinite(centerId) && centerId > 0) selectedWorkCenters[id] = centerId
      selectedQuantities[id] = qty
    }
    if (soPullMode === 'confirm' && selectedBlockingIssues.length > 0) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.masterDataMissingForConfirmPush'))
      return
    }
    setSoPullPreviewConfirming(true)
    try {
      const bomPayload = buildDirectPushBomPayload(soPullBomParams)
      const selectedBomExpand: Record<number, boolean> = {}
      for (const id of selectedIds) {
        selectedBomExpand[id] = soPullBomExpand[id] ?? Boolean(rowById.get(id)?.has_bom)
      }
      const res = await pushSalesOrderToWorkOrder(soPullSourceId, {
        push_mode: soPullMode,
        work_order_granularity: soPullGranularity,
        selected_item_ids: selectedIds,
        selected_quantities: selectedQuantities,
        selected_work_centers: selectedWorkCenters,
        selected_item_bom_expand: selectedBomExpand,
        ...bomPayload,
      })
      const count = Number(res?.target_documents?.length ?? 0)
      messageApi.success(
        count > 0
          ? t('app.kuaizhizao.shipmentNotice.createFromSourceSuccessWithCount', {
              source: pullFromSalesOrderAction.sourceLabel,
              target: pullFromSalesOrderAction.targetLabel,
              count,
            })
          : t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
              source: pullFromSalesOrderAction.sourceLabel,
              target: pullFromSalesOrderAction.targetLabel,
            }),
      )
      resetSoPullPreview()
      actionRef.current?.reload()
      invalidateStatistics()
      const woDocs = (res?.target_documents ?? []).filter(
        (d) => d?.type === 'work_order' && Number(d?.id) > 0,
      )
      if (soPullMode === 'draft' && woDocs.length === 1) {
        navigate(`${WORK_ORDER_LIST_PATH}/${woDocs[0].id}/edit`)
      }
    } catch (e: any) {
      const detail = e?.response?.data?.detail
      const msg = typeof detail === 'string' ? detail : detail?.message
      messageApi.error(
        msg ||
          t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
            source: pullFromSalesOrderAction.sourceLabel,
            target: pullFromSalesOrderAction.targetLabel,
          }),
      )
    } finally {
      setSoPullPreviewConfirming(false)
    }
  }, [
    messageApi,
    pullFromSalesOrderAction.sourceLabel,
    pullFromSalesOrderAction.targetLabel,
    resetSoPullPreview,
    soPullGranularity,
    soPullMode,
    soPullPreviewData,
    soPullQuantities,
    soPullSelectedItemIds,
    soPullSourceId,
    soPullWorkCenters,
    soPullBomExpand,
    soPullBomParams,
    navigate,
    t,
  ])

  const resetNotifyInboundPreview = useCallback(() => {
    setNotifyInboundPreviewOpen(false)
    setNotifyInboundWorkOrder(null)
    setNotifyInboundPreviewData(null)
  }, [])

  const openNotifyInboundPreview = useCallback(
    async (record: WorkOrder) => {
      if (!record.id) return
      setNotifyInboundPreviewOpen(true)
      setNotifyInboundPreviewLoading(true)
      setNotifyInboundPreviewConfirming(false)
      setNotifyInboundWorkOrder(record)
      setNotifyInboundPreviewData(null)
      try {
        const data = await warehouseApi.finishedGoodsReceipt.previewFromWorkOrder(record.id)
        setNotifyInboundPreviewData(data)
      } catch (e: any) {
        messageApi.error(e?.message || e?.response?.data?.detail || t('app.kuaizhizao.workOrder.notifyInboundPreviewFailed'))
        resetNotifyInboundPreview()
      } finally {
        setNotifyInboundPreviewLoading(false)
      }
    },
    [messageApi, resetNotifyInboundPreview, t],
  )

  const handleNotifyInboundConfirm = useCallback(async () => {
    if (!notifyInboundWorkOrder?.id || !notifyInboundPreviewData) return
    const lines = notifyInboundPreviewData.lines || []
    const hasPending = lines.some((line: any) => Number(line.source_pending_quantity ?? 0) > 0)
    if (!hasPending) {
      messageApi.warning(t('app.kuaizhizao.workOrder.notifyInboundNoPending'))
      return
    }
    setNotifyInboundPreviewConfirming(true)
    try {
      await warehouseApi.finishedGoodsReceipt.batchReceipt({
        work_order_ids: [notifyInboundWorkOrder.id],
      })
      messageApi.success(t('app.kuaizhizao.workOrder.notifyInboundSuccess'))
      resetNotifyInboundPreview()
      actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.workOrder.notifyInboundFailed'))
    } finally {
      setNotifyInboundPreviewConfirming(false)
    }
  }, [messageApi, notifyInboundPreviewData, notifyInboundWorkOrder, resetNotifyInboundPreview, t])

  const pullFromWorkOrderScopeOptions = useMemo(
    () => [
      { label: t('app.kuaizhizao.workOrder.pullScopePushable'), value: 'pushable' },
      { label: t('app.kuaizhizao.workOrder.pullScopeAll'), value: 'all' },
    ],
    [t],
  )

  const isPullWorkOrderComputationSelectable = useCallback(
    (record: PullDemandComputationCandidate) => record.can_push_work_order !== false,
    [],
  )

  const pullFromComputationQuery = useUniPullQuery<PullDemandComputationCandidate>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullFromWorkOrderScopeOptions,
    defaultScope: 'pushable',
    loadData: async (params) => {
      try {
        const { scope } = params
        const listRes = await listWorkOrderPullComputations({
          ...toUniPullQueryHttpParams(params),
          pullable_only: isPullableScope(scope),
        })
        const rows = (listRes?.data ?? []).map(
          (row) =>
            ({
              id: row.id,
              computation_code: row.computation_code,
              business_mode: row.business_mode,
              computation_status: row.computation_status,
              created_at: row.created_at,
              updated_at: row.updated_at,
              can_push_work_order: row.can_push_work_order,
              disabled_reason: row.disabled_reason,
            }) as PullDemandComputationCandidate,
        )
        const filtered = filterByPullScope(rows, scope, isPullWorkOrderComputationSelectable)
        return paginatePullRows(filtered, params.page, params.pageSize)
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.workOrder.pull.computationListLoadFailed')),
        )
        return { data: [], total: 0 }
      }
    },
    isRowDisabled: (record) => record.can_push_work_order === false,
    onConfirm: async (keys, rows) => {
      const selectedRows = rows.filter((row) => keys.some((k) => String(k) === String(row.id)))
      const selected = selectedRows[0]
      const selectedId = Number(selected?.id ?? keys[0])
      if (!selectedId) {
        messageApi.warning(t('app.kuaizhizao.workOrder.pull.selectComputation', { source: pullFromDemandComputationAction.sourceLabel }))
        return
      }
      if (selected?.can_push_work_order === false) {
        messageApi.warning(selected.disabled_reason || t('app.kuaizhizao.workOrder.pull.computationUnavailable'))
        return
      }
      pullFromComputationQuery.closeModal()
      if (selectedRows.length > 1) {
        messageApi.info(t('components.uniPullQuery.multiSelectedFirstOnly'))
      }
      void openComputationPullPreview(selectedId)
    },
  })

  const isPullWorkOrderSalesOrderSelectable = useCallback(
    (record: PullSalesOrderCandidate) =>
      isPullOpenLineSelectable(record) && record.capabilities?.push_work_order?.allowed !== false,
    [],
  )

  const pullFromSalesOrderQuery = useUniPullQuery<PullSalesOrderCandidate>({
    rowKey: 'id',
    selectionType: 'radio',
    scopeOptions: pullFromWorkOrderScopeOptions,
    defaultScope: 'pushable',
    loadData: async (params) => {
      try {
        const { scope } = params
        const listRes = await listSalesOrderWorkOrderPullLines({
          ...toUniPullQueryHttpParams(params),
          pullable_only: isPullableScope(scope),
        })
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 }
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.workOrder.pull.salesOrderLinesLoadFailed')),
        )
        return { data: [], total: 0 }
      }
    },
    isRowDisabled: (record) => !isPullWorkOrderSalesOrderSelectable(record),
    onConfirm: async (keys, rows) => {
      const selected = rows.find(
        (row) =>
          keys.some((k) => String(k) === String(row.id)) && isPullWorkOrderSalesOrderSelectable(row),
      )
      if (!selected) {
        messageApi.warning(
          t('app.kuaizhizao.demandComputation.selectSource', {
            source: pullFromSalesOrderAction.sourceLabel,
          }),
        )
        return
      }
      const orderId = Number(selected.sales_order_id)
      const lineId = Number(selected.id)
      if (!orderId || !lineId) {
        messageApi.warning(
          t('app.kuaizhizao.demandComputation.selectSource', {
            source: pullFromSalesOrderAction.sourceLabel,
          }),
        )
        return
      }
      pullFromSalesOrderQuery.closeModal()
      void openSoPullPreview(orderId, [lineId])
    },
  })

  const isPullDemandPlanWorkOrderLineSelectable = useCallback(
    (record: PullDemandPlanWorkOrderLine) => Number(record.remaining_quantity ?? 0) > 0,
    [],
  )

  const fillWorkOrderFromDemandPlanLine = useCallback(
    async (line: PullDemandPlanWorkOrderLine) => {
      const materialId = Number(line.material_id)
      if (!Number.isFinite(materialId) || materialId <= 0) {
        messageApi.warning(
          t('app.kuaizhizao.demandComputation.selectSource', {
            source: pullFromDemandPlanAction.sourceLabel,
          }),
        )
        return
      }
      const qty = Number(line.remaining_quantity ?? 0)
      if (qty <= 0) {
        messageApi.warning(t('app.kuaizhizao.workOrder.pull.computationUnavailable'))
        return
      }
      handleCreate()
      const mats = await resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [materialId])
      if (mats.length) mergeProductCache(mats)
      const demandItemId = Number(line.demand_item_id ?? line.line_id ?? line.id)
      const deliveryRaw = line.required_date ?? line.delivery_date
      const deliveryDate = deliveryRaw ? String(deliveryRaw).slice(0, 10) : undefined
      setProductSourceData({
        type: 'demand',
        materials: mats,
        items: [{ productId: materialId, quantity: qty, deliveryDate }],
        demandItemId: demandItemId > 0 ? demandItemId : undefined,
      })
    },
    [handleCreate, mergeProductCache, messageApi, pullFromDemandPlanAction.sourceLabel, t],
  )

  const pullFromDemandPlanQuery = useUniPullQuery<PullDemandPlanWorkOrderLine>({
    rowKey: 'id',
    selectionType: 'radio',
    scopeOptions: pullFromWorkOrderScopeOptions,
    defaultScope: 'pushable',
    loadData: async (params) => {
      try {
        const { scope } = params
        const listRes = await listDemandPlanWorkOrderPullLines({
          ...toUniPullQueryHttpParams(params),
          pullable_only: isPullableScope(scope),
        })
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 }
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.workOrder.pull.demandPlanLinesLoadFailed')),
        )
        return { data: [], total: 0 }
      }
    },
    isRowDisabled: (record) => !isPullDemandPlanWorkOrderLineSelectable(record),
    onConfirm: async (keys, rows) => {
      const selected = rows.find(
        (row) =>
          keys.some((k) => String(k) === String(row.id)) &&
          isPullDemandPlanWorkOrderLineSelectable(row),
      )
      if (!selected) {
        messageApi.warning(
          t('app.kuaizhizao.demandComputation.selectSource', {
            source: pullFromDemandPlanAction.sourceLabel,
          }),
        )
        return
      }
      pullFromDemandPlanQuery.closeModal()
      await fillWorkOrderFromDemandPlanLine(selected)
    },
  })

  const openCreateFromDemandPlan = useCallback(() => {
    pullFromDemandPlanQuery.openModal()
  }, [pullFromDemandPlanQuery])

  const pullFromSalesForecastQuery = useUniPullQuery<PullSalesForecastWorkOrderLine>({
    rowKey: 'id',
    selectionType: 'radio',
    scopeOptions: pullFromWorkOrderScopeOptions,
    defaultScope: 'pushable',
    loadData: async (params) => {
      try {
        const res = await listSalesForecasts({
          skip: 0,
          limit: UNI_PULL_QUERY_MAX_FETCH_LIMIT,
          include_items: true,
          keyword: params.keyword.trim() || undefined,
        })
        const flat: PullSalesForecastWorkOrderLine[] = []
        for (const forecast of res?.data ?? []) {
          const forecastId = Number(forecast.id)
          if (!Number.isFinite(forecastId) || forecastId <= 0) continue
          const items = forecast.items ?? forecast.forecast_items ?? []
          items.forEach((item, idx) => {
            const materialId = Number(item.material_id)
            const lineId = 'id' in item && item.id != null ? Number(item.id) : idx
            flat.push({
              id: `${forecastId}-${lineId}-${Number.isFinite(materialId) ? materialId : idx}`,
              forecast_id: forecastId,
              forecast_code: forecast.forecast_code,
              forecast_name: forecast.forecast_name,
              material_id: Number.isFinite(materialId) ? materialId : 0,
              material_code: item.material_code,
              material_name: item.material_name,
              material_spec: item.material_spec,
              forecast_quantity: Number(item.forecast_quantity ?? 0),
              forecast_date: 'forecast_date' in item ? item.forecast_date : undefined,
              variant_attributes: item.variant_attributes,
            })
          })
        }
        return pagePullCandidates(
          flat,
          params.scope,
          params.page,
          params.pageSize,
          isPullWorkOrderSalesForecastSelectable,
        )
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.workOrder.pull.salesForecastLinesLoadFailed')),
        )
        return { data: [], total: 0 }
      }
    },
    isRowDisabled: (record) => !isPullWorkOrderSalesForecastSelectable(record),
    onConfirm: async (keys, rows) => {
      const selected = rows.find(
        (row) =>
          keys.some((key) => String(key) === String(row.id)) &&
          isPullWorkOrderSalesForecastSelectable(row),
      )
      if (!selected) {
        messageApi.warning(
          t('app.kuaizhizao.demandComputation.selectSource', {
            source: pullFromSalesForecastAction.sourceLabel,
          }),
        )
        return
      }
      let mats: Awaited<ReturnType<typeof resolveMaterialFormReference>> = []
      try {
        mats = await resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [selected.material_id])
      } catch (error: unknown) {
        messageApi.error(
          getApiErrorMessage(error, t('app.kuaizhizao.workOrder.pull.salesForecastLinesLoadFailed')),
        )
        return
      }
      if (mats.length) mergeProductCache(mats)
      sessionStorage.setItem(
        WORK_ORDER_FORECAST_PULL_KEY,
        JSON.stringify({
          type: 'sales_forecast',
          materials: mats,
          items: [
            {
              productId: selected.material_id,
              quantity: selected.forecast_quantity,
              variant_attributes: selected.variant_attributes,
            },
          ],
        }),
      )
      pullFromSalesForecastQuery.closeModal()
      navigate(`${WORK_ORDER_LIST_PATH}/new`)
    },
  })

  /**
   * 处理编辑工单
   */
  const loadWorkOrderIntoForm = async (record: WorkOrder) => {
    try {
      // 加载完整详情
      const detail = await workOrderApi.get(record.id!.toString())
      let requiredDate = toWorkOrderRequiredDateDayjs((detail as { required_date?: string }).required_date)
      if (!requiredDate && detail.sales_order_id) {
        try {
          const order = await getSalesOrder(detail.sales_order_id, { includeItems: true })
          const picked = pickSalesOrderDeliveryDate(order, {
            salesOrderItemId: (detail as { sales_order_item_id?: number }).sales_order_item_id,
            productId: detail.product_id,
          })
          requiredDate = toWorkOrderRequiredDateDayjs(picked)
        } catch (error: unknown) {
          console.warn('按销售订单回填工单需求日失败', error)
        }
      }
      setIsEdit(true)
      setCreateWorkOrderMode('normal')
      setCurrentWorkOrder(detail)
      const initialRouteId = (detail as any).process_route_id ?? (detail as any).processRouteId
      editInitialProcessRouteIdRef.current =
        initialRouteId != null && initialRouteId !== ''
          ? Number(initialRouteId)
          : null
      if (!isFormPage) {
        setModalVisible(true)
      } else {
        setModalVisible(true)
      }
      const bomFromDetail = (detail as { bom_lines?: unknown[] }).bom_lines
      if (Array.isArray(bomFromDetail) && bomFromDetail.length) {
        setBomFormLines(
          bomFromDetail.map((line: Record<string, unknown>, idx: number) => ({
            key: `bom-${line.material_id ?? idx}`,
            material_id: Number(line.material_id),
            material_code: String(line.material_code ?? ''),
            material_name: String(line.material_name ?? ''),
            material_spec: line.material_spec != null ? String(line.material_spec) : undefined,
            warehouse_id: line.warehouse_id != null ? Number(line.warehouse_id) : undefined,
            warehouse_name: line.warehouse_name != null ? String(line.warehouse_name) : undefined,
            unit: line.unit != null ? String(line.unit) : undefined,
            required_quantity: Number(line.required_quantity ?? 0),
            issued_quantity: line.issued_quantity != null ? Number(line.issued_quantity) : undefined,
            current_stock: line.current_stock != null ? Number(line.current_stock) : undefined,
            batch_no: line.batch_no != null ? String(line.batch_no) : undefined,
            bom_version: line.bom_version != null ? String(line.bom_version) : undefined,
            line_remarks: line.line_remarks != null ? String(line.line_remarks) : undefined,
          })),
        )
      } else {
        // 直推半成品等历史单可能未落子件：可编辑态按 BOM 预览回填表单，保存后才落库
        setBomFormLines([])
        const productId = Number(detail.product_id)
        const qty = Number(detail.quantity)
        const status = String(detail.status || '')
        const bomReadonly = ['completed', 'cancelled', 'split'].includes(status)
        if (
          !bomReadonly &&
          Number.isFinite(productId) &&
          productId > 0 &&
          Number.isFinite(qty) &&
          qty > 0
        ) {
          try {
            const preview = await workOrderApi.previewBomLines({
              product_id: productId,
              quantity: qty,
              product_bom_version:
                (detail as { product_bom_version?: string }).product_bom_version || undefined,
            })
            if (preview?.length) {
              setBomFormLines(
                (preview as Array<Record<string, unknown>>).map((line, idx) =>
                  mapApiBomLineToFormRow(line, idx),
                ),
              )
            }
          } catch (previewErr) {
            console.warn('编辑工单按 BOM 回填子件失败', previewErr)
          }
        }
      }
      // 加载工单工序列表，用于编辑时展示
      let ops: any[] = []
      try {
        const operations = await workOrderApi.getOperations(record.id!.toString())
        const idList = (raw: unknown, camel: unknown): number[] => {
          const source = Array.isArray(raw) ? raw : (Array.isArray(camel) ? camel : [])
          const out: number[] = []
          for (const item of source) {
            const id = Number(item)
            if (Number.isInteger(id) && id > 0 && !out.includes(id)) out.push(id)
          }
          return out
        }
        ops = (operations || []).map((op: any) => {
          const completedQty = Number(op.completed_quantity ?? op.completedQuantity ?? 0) || 0
          const status = op.status || 'pending'
          const workerIds = idList(op.assigned_worker_ids, op.assignedWorkerIds)
          const workerId = Number(op.assigned_worker_id ?? op.assignedWorkerId)
          const equipmentIds = idList(op.assigned_equipment_ids, op.assignedEquipmentIds)
          const equipmentId = Number(op.assigned_equipment_id ?? op.assignedEquipmentId)
          const teamId = Number(op.assigned_team_id ?? op.assignedTeamId)
          return {
            id: op.id,
            operation_id: op.operation_id,
            operation_code: op.operation_code || op.operationCode,
            operation_name: op.operation_name || op.operationName,
            sequence: op.sequence ?? 0,
            status,
            completed_quantity: completedQty,
            // 与后端「已有审核报工不可改内容/删除」对齐的前端门控
            has_reporting: completedQty > 0 || status === 'completed',
            is_node_operation: op.is_node_operation ?? op.isNodeOperation ?? false,
            reporting_type: op.reporting_type ?? op.reportingType ?? 'quantity',
            over_report_mode: op.over_report_mode ?? op.overReportMode ?? 'none',
            over_report_value: Number(op.over_report_value ?? op.overReportValue ?? 0) || 0,
            workshop_id: op.workshop_id,
            workshop_name: op.workshop_name,
            work_center_id: op.work_center_id,
            work_center_name: op.work_center_name,
            planned_start_date: op.planned_start_date,
            planned_end_date: op.planned_end_date,
            standard_time: op.standard_time,
            setup_time: op.setup_time,
            piece_rate: op.piece_rate ?? op.pieceRate,
            work_requirement: op.work_requirement ?? op.workRequirement,
            remarks: op.remarks,
            assigned_worker_ids: workerIds.length
              ? workerIds
              : (Number.isInteger(workerId) && workerId > 0 ? [workerId] : []),
            assigned_worker_id: workerIds[0] ?? (Number.isInteger(workerId) && workerId > 0 ? workerId : undefined),
            assigned_worker_name: op.assigned_worker_name ?? op.assignedWorkerName,
            assigned_team_id: Number.isInteger(teamId) && teamId > 0 ? teamId : undefined,
            assigned_team_name: op.assigned_team_name ?? op.assignedTeamName,
            assigned_equipment_ids: equipmentIds.length
              ? equipmentIds
              : (Number.isInteger(equipmentId) && equipmentId > 0 ? [equipmentId] : []),
            assigned_equipment_id: equipmentIds[0] ?? (Number.isInteger(equipmentId) && equipmentId > 0 ? equipmentId : undefined),
            assigned_equipment_name: op.assigned_equipment_name ?? op.assignedEquipmentName,
          }
        })
      } catch (e) {
        console.error('加载工单工序失败', e)
        ops = []
      }
      // 编辑时 product_id 禁用，仍须按 id 解析物料（计划数量单位），写入按需缓存
      let editProductMaterial: Material | null = null
      if (detail.product_id) {
        const mats = await resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [
          detail.product_id,
        ])
        editProductMaterial = mats[0] ?? null
        setFormProductMaterial(editProductMaterial)
        if (editProductMaterial) mergeProductCache([editProductMaterial])
      } else {
        setFormProductMaterial(null)
      }
      if (ops.length && editProductMaterial?.uuid) {
        try {
          const productProcess = await productProcessApi.get(String(editProductMaterial.uuid))
          ops = mergeMissingAssignmentFromProductProcess(ops, productProcess.lines ?? [])
        } catch (error) {
          console.warn('按产品工艺补工序设备与人员失败', error)
        }
      }
      setSelectedOperations(ops)
      // 延迟设置表单值，确保表单已渲染
      setTimeout(() => {
        const mode = detail.production_mode || 'MTS'
        setProductionMode(mode)
        const variantAttrs = detail.variant_attributes
        formRef.current?.setFieldsValue({
          code: detail.code,
          name: detail.name,
          product_id: detail.product_id,
          product_code: detail.product_code,
          product_name: detail.product_name,
          quantity: editProductMaterial
            ? (Number(detail.quantity) || undefined)
            : resolveWorkOrderFormQuantity(detail, 'quantity', editProductMaterial),
          production_mode: mode,
          variant_attributes: variantAttrs != null
            ? (typeof variantAttrs === 'string' ? variantAttrs : JSON.stringify(variantAttrs, null, 2))
            : undefined,
          sales_order_id: detail.sales_order_id,
          sales_order_code: detail.sales_order_code,
          sales_order_name: detail.sales_order_name,
          warehouse_id: (detail as any).warehouse_id,
          warehouse_name: (detail as any).warehouse_name,
          manufacturing_department_id: (detail as any).manufacturing_department_id,
          manufacturing_department_name: (detail as any).manufacturing_department_name,
          customer_id: (detail as any).customer_id,
          customer_name: (detail as any).customer_name,
          customer_order_no: (detail as any).customer_order_no,
          required_date: requiredDate,
          product_bom_version: (detail as any).product_bom_version,
          workshop_id: detail.workshop_id,
          workshop_name: detail.workshop_name,
          work_center_id: detail.work_center_id,
          work_center_name: detail.work_center_name,
          status: detail.status,
          priority: detail.priority,
          planned_start_date: detail.planned_start_date,
          planned_end_date: detail.planned_end_date,
          allow_operation_jump: detail.allow_operation_jump ?? false,
          process_route_id: (detail as any).process_route_id ?? (detail as any).processRouteId,
          over_report_mode: (detail as any).over_report_mode ?? (detail as any).overReportMode ?? 'none',
          over_report_value: Number((detail as any).over_report_value ?? (detail as any).overReportValue ?? 0) || 0,
          planned_batch_no: detail.planned_batch_no,
          confirmed_batch_no: detail.confirmed_batch_no,
          planned_serial_no: detail.planned_serial_no,
          confirmed_serial_no: detail.confirmed_serial_no,
          remarks: detail.remarks,
          attachments: mapWorkOrderAttachmentsToUploadList((detail as any).attachments),
        })
        if (detail.id != null) {
          loadWorkOrderFormFieldValues(detail.id).then((fieldFormValues) => {
            formRef.current?.setFieldsValue(fieldFormValues)
          })
        }
      }, 100)
    } catch (error) {
      messageApi.error('获取工单详情失败')
    }
  }

  const handleEdit = async (record: WorkOrder) => {
    if (record?.id == null) return
    if (!isFormPage) {
      navigate(`${WORK_ORDER_LIST_PATH}/${record.id}/edit`)
      return
    }
    await loadWorkOrderIntoForm(record)
  }

  const applyWorkOrderCopyHandoff = useCallback(
    (payload: WorkOrderCopyHandoffPayload) => {
      const detail = payload.detail
      setIsEdit(false)
      setCurrentWorkOrder(null)
      editInitialProcessRouteIdRef.current = null
      setCreateWorkOrderMode('normal')
      setProductionMode(String(detail.production_mode || 'MTS'))
      setSelectedOperations(
        (payload.operations || []).map((op: Record<string, unknown>, idx: number) => ({
          operation_id: op.operation_id,
          operation_code: op.operation_code || op.operationCode,
          operation_name: op.operation_name || op.operationName,
          sequence: Number(op.sequence ?? idx + 1) || idx + 1,
          status: 'pending',
          completed_quantity: 0,
          has_reporting: false,
          is_node_operation: op.is_node_operation ?? op.isNodeOperation ?? false,
          reporting_type: op.reporting_type ?? op.reportingType ?? 'quantity',
          over_report_mode: op.over_report_mode ?? op.overReportMode ?? 'none',
          over_report_value: Number(op.over_report_value ?? op.overReportValue ?? 0) || 0,
          workshop_id: op.workshop_id,
          workshop_name: op.workshop_name,
          work_center_id: op.work_center_id,
          work_center_name: op.work_center_name,
          standard_time: op.standard_time,
          setup_time: op.setup_time,
          remarks: op.remarks,
        })),
      )
      const bomFromCopy = payload.bom_lines
      if (Array.isArray(bomFromCopy) && bomFromCopy.length) {
        setBomFormLines(
          bomFromCopy.map((line, idx) => ({
            key: `bom-copy-${line.material_id ?? idx}`,
            material_id: Number(line.material_id),
            material_code: String(line.material_code ?? ''),
            material_name: String(line.material_name ?? ''),
            material_spec: line.material_spec != null ? String(line.material_spec) : undefined,
            warehouse_id: line.warehouse_id != null ? Number(line.warehouse_id) : undefined,
            warehouse_name: line.warehouse_name != null ? String(line.warehouse_name) : undefined,
            unit: line.unit != null ? String(line.unit) : undefined,
            required_quantity: Number(line.required_quantity ?? 0) || 0,
            issued_quantity: 0,
            current_stock: line.current_stock != null ? Number(line.current_stock) : undefined,
            batch_no: line.batch_no != null ? String(line.batch_no) : undefined,
            bom_version: line.bom_version != null ? String(line.bom_version) : undefined,
            line_remarks: line.line_remarks != null ? String(line.line_remarks) : undefined,
          })),
        )
      } else {
        setBomFormLines([])
      }
      const productMaterial = payload.materials?.[0] ?? null
      setFormProductMaterial(productMaterial)
      if (payload.materials?.length) mergeProductCache(payload.materials)
      window.setTimeout(() => {
        const mode = String(detail.production_mode || 'MTS')
        formRef.current?.setFieldsValue({
          name: detail.name,
          product_id: detail.product_id,
          product_code: detail.product_code,
          product_name: detail.product_name,
          quantity: productMaterial
            ? Number(detail.quantity) || undefined
            : resolveWorkOrderFormQuantity(detail as WorkOrder, 'quantity', productMaterial),
          production_mode: mode,
          variant_attributes:
            detail.variant_attributes != null
              ? typeof detail.variant_attributes === 'string'
                ? detail.variant_attributes
                : JSON.stringify(detail.variant_attributes, null, 2)
              : undefined,
          workshop_id: detail.workshop_id,
          workshop_name: detail.workshop_name,
          work_center_id: detail.work_center_id,
          work_center_name: detail.work_center_name,
          warehouse_id: detail.warehouse_id,
          warehouse_name: detail.warehouse_name,
          manufacturing_department_id: detail.manufacturing_department_id,
          manufacturing_department_name: detail.manufacturing_department_name,
          customer_id: detail.customer_id,
          customer_name: detail.customer_name,
          customer_order_no: detail.customer_order_no,
          required_date: detail.required_date ? dayjs(String(detail.required_date)) : undefined,
          product_bom_version: detail.product_bom_version,
          priority: detail.priority,
          planned_start_date: detail.planned_start_date ? dayjs(String(detail.planned_start_date)) : dayjs(),
          planned_end_date: detail.planned_end_date ? dayjs(String(detail.planned_end_date)) : undefined,
          allow_operation_jump: detail.allow_operation_jump ?? false,
          process_route_id: detail.process_route_id ?? detail.processRouteId,
          over_report_mode: detail.over_report_mode ?? detail.overReportMode ?? 'none',
          over_report_value: Number(detail.over_report_value ?? detail.overReportValue ?? 0) || 0,
          remarks: detail.remarks,
        })
        void scheduleWorkOrderBomPreview('quantity', {
          product_id: Number(detail.product_id),
          quantity: productMaterial
            ? Number(detail.quantity) || undefined
            : resolveWorkOrderFormQuantity(detail as WorkOrder, 'quantity', productMaterial),
          product_bom_version:
            detail.product_bom_version != null ? String(detail.product_bom_version) : null,
        })
      }, 100)
    },
    [mergeProductCache, scheduleWorkOrderBomPreview],
  )

  useEffect(() => {
    if (!isFormPage) {
      formPageInitRef.current = false
      return
    }
    if (formPageInitRef.current) return
    formPageInitRef.current = true
    if (isCreatePage) {
      initWorkOrderCreateForm()
      const copyRaw = sessionStorage.getItem(WORK_ORDER_COPY_KEY)
      if (copyRaw) {
        sessionStorage.removeItem(WORK_ORDER_COPY_KEY)
        try {
          const parsed = JSON.parse(copyRaw) as WorkOrderCopyHandoffPayload
          if (parsed?.type === 'copy' && parsed.detail) {
            applyWorkOrderCopyHandoff(parsed)
            return
          }
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('common.loadFailed')))
          return
        }
      }
      const raw = sessionStorage.getItem(WORK_ORDER_FORECAST_PULL_KEY)
      if (raw) {
        sessionStorage.removeItem(WORK_ORDER_FORECAST_PULL_KEY)
        let parsed: {
          type: 'sales_forecast'
          materials: any[]
          items: { productId: number; quantity: number }[]
        }
        try {
          parsed = JSON.parse(raw)
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.workOrder.pull.salesForecastLinesLoadFailed')))
          return
        }
        if (!parsed?.items?.length) {
          messageApi.error(t('app.kuaizhizao.workOrder.pull.salesForecastLinesLoadFailed'))
          return
        }
        setProductSourceData(parsed)
      }
    } else if (isEditPage && editRouteId) {
      void loadWorkOrderIntoForm({ id: editRouteId } as WorkOrder)
    }
  }, [isCreatePage, isEditPage, isFormPage, editRouteId, applyWorkOrderCopyHandoff, messageApi, t])

  const handleCopySelectedWorkOrder = async () => {
    const source = selectedWorkOrdersForBatch.length === 1 ? selectedWorkOrdersForBatch[0] : null
    if (source?.id == null) {
      messageApi.warning(t('app.kuaizhizao.workOrder.selectToCopy'))
      return
    }
    try {
      const detail = await workOrderApi.get(String(source.id))
      const operations = await workOrderApi.getOperations(String(source.id))
      let materials: Material[] = []
      if (detail.product_id) {
        materials = await resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [detail.product_id])
      }
      const bomFromDetail = (detail as { bom_lines?: Array<Record<string, unknown>> }).bom_lines
      const payload: WorkOrderCopyHandoffPayload = {
        type: 'copy',
        detail: detail as unknown as Record<string, unknown>,
        operations: (operations || []) as Array<Record<string, unknown>>,
        bom_lines: Array.isArray(bomFromDetail) ? bomFromDetail : undefined,
        materials,
      }
      sessionStorage.setItem(WORK_ORDER_COPY_KEY, JSON.stringify(payload))
      navigate(`${WORK_ORDER_LIST_PATH}/new`)
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('common.loadFailed')))
    }
  }

  /**
   * 处理行展开
   */
  const applyWorkOrderExpandBundle = useCallback(
    (panelWorkOrderId: number, bundle: WorkOrderOperationsBundle, listRecord?: WorkOrder) => {
      setExpandedWorkOrderDetailMap((prev) => ({
        ...prev,
        [panelWorkOrderId]: { manufacturing_mode: bundle.manufacturing_mode } as WorkOrder,
      }))
      setExpandedOperationsMap((prev) => ({ ...prev, [panelWorkOrderId]: bundle.operations || [] }))
      if (!listRecord) return
      const listStatus = String(listRecord.status || '')
      const syncedStatus = String(bundle.status || '')
      const listProgress = Number(listRecord.downstream_push_progress ?? 0)
      const syncedProgress = Number(bundle.downstream_push_progress ?? listProgress)
      if (
        (syncedStatus && syncedStatus !== listStatus) ||
        Math.abs(syncedProgress - listProgress) > 0.05
      ) {
        softReloadWorkOrderList()
      }
    },
    [softReloadWorkOrderList],
  )

  const handleExpand = async (expanded: boolean, record: WorkOrder) => {
    if (!expanded || !record.id) return
    const panelWorkOrderId = record.id
    const operationSourceId = getWorkOrderOperationSourceId(record) ?? panelWorkOrderId
    const queryKey = workOrderRowExpandQueryKey(panelWorkOrderId, operationSourceId)

    // 有缓存先上屏，避免重复展开时整表转圈
    const cached = queryClient.getQueryData(queryKey) as WorkOrderOperationsBundle | undefined
    if (cached) {
      applyWorkOrderExpandBundle(panelWorkOrderId, cached, record)
    } else {
      setLoadingOperationsMap((prev) => ({ ...prev, [panelWorkOrderId]: true }))
    }

    try {
      const bundle = await queryClient.fetchQuery({
        queryKey,
        staleTime: WORK_ORDER_ROW_EXPAND_STALE_MS,
        queryFn: async () => {
          const res = await workOrderApi.getOperations(String(operationSourceId), { includeMeta: true })
          const parsed = parseWorkOrderOperationsBundle(res)
          if (parsed.operations.length > 0 || (res && typeof res === 'object' && !Array.isArray(res))) {
            return parsed
          }
          const detail = await workOrderApi.get(String(operationSourceId))
          return {
            manufacturing_mode: (detail as WorkOrder)?.manufacturing_mode || 'fabrication',
            operations: parsed.operations,
          }
        },
      })
      applyWorkOrderExpandBundle(panelWorkOrderId, bundle, record)
    } catch (error) {
      console.error('获取工单工序列表失败:', error)
      if (!cached) {
        setExpandedOperationsMap((prev) => ({ ...prev, [panelWorkOrderId]: [] }))
      }
    } finally {
      setLoadingOperationsMap((prev) => ({ ...prev, [panelWorkOrderId]: false }))
    }
  }

  /**
   * 工序列点击：在表格行下方展开原有人机料法工序卡（renderOperationCard）。
   */
  const WO_ROW_EXPAND_TRIGGER_CLASS = 'wo-row-expand-trigger'

  const pruneWorkOrderOperationPanelState = (panelWorkOrderId: number) => {
    setExpandedOperationsMap((prev) => {
      if (!(panelWorkOrderId in prev)) return prev
      const next = { ...prev }
      delete next[panelWorkOrderId]
      return next
    })
    setExpandedWorkOrderDetailMap((prev) => {
      if (!(panelWorkOrderId in prev)) return prev
      const next = { ...prev }
      delete next[panelWorkOrderId]
      return next
    })
    setLoadingOperationsMap((prev) => {
      if (!(panelWorkOrderId in prev)) return prev
      const next = { ...prev }
      delete next[panelWorkOrderId]
      return next
    })
  }

  const toggleWorkOrderOperationPanel = (record: WorkOrder, e?: React.SyntheticEvent) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (!canExpandWorkOrderOperationPanel(record)) return
    const rowKey = getWorkOrderListRowKey(record)
    setOperationExpandedRowKeys((prev) => {
      const isExpanded = prev.includes(rowKey)
      const nextExpanded = !isExpanded
      if (nextExpanded) {
        operationPanelRecordByKeyRef.current.set(rowKey, record)
      } else {
        operationPanelRecordByKeyRef.current.delete(rowKey)
        if (record.id != null) pruneWorkOrderOperationPanelState(Number(record.id))
      }
      void handleExpand(nextExpanded, record)
      return nextExpanded ? [...prev, rowKey] : prev.filter((k) => k !== rowKey)
    })
  }

  const handleWorkOrderTreeExpandChange = useCallback((keys: readonly React.Key[]) => {
    setWorkOrderTreeExpandedRowKeys([...keys])
  }, [])

  /**
   * 打开派工弹窗
   */
  const handleOpenDispatchModal = (operation: any, workOrder: WorkOrder) => {
    setCurrentOperationForDispatch(operation)
    setCurrentWorkOrderForDispatch(workOrder)
    setDispatchModalVisible(true)
    // 如果已有派工信息，设置初始值
    window.setTimeout(() => {
      if (dispatchFormRef.current) {
        const combinedPersonnelValues: string[] = [];
        getOperationAssignedWorkerIds(operation).forEach((workerId) => {
          combinedPersonnelValues.push(`U_${workerId}`);
        });
        if (operation.assigned_team_id) combinedPersonnelValues.push(`T_${operation.assigned_team_id}`);

        const combinedResourceValues: string[] = [];
        if (operation.work_center_id) combinedResourceValues.push(`WC_${operation.work_center_id}`);
        if (operation.assigned_station_id) combinedResourceValues.push(`S_${operation.assigned_station_id}`);

        dispatchFormRef.current.setFieldsValue({
          workshop_id: operation.workshop_id ?? operation.workshopId,
          assigned_personnel: combinedPersonnelValues.length > 0 ? combinedPersonnelValues : undefined,
          assigned_resource: combinedResourceValues.length > 0 ? combinedResourceValues : undefined,
          assigned_equipment_ids: getOperationAssignedEquipmentIds(operation),
          assigned_mold_id: operation.assigned_mold_id,
          assigned_tool_id: operation.assigned_tool_id,
          remarks: operation.remarks,
        })
      }
    }, 100)
  }

  const handleOpenEquipmentDispatchPreviewFromSnapshot = useCallback(
    (snapshot: EquipmentDispatchSnapshot) => {
      if (!equipmentReadPerms.canRead) {
        messageApi.error(t('app.kuaizhizao.workOrder.equipmentDispatchPreview.forbidden'))
        return
      }
      setEquipmentDispatchPreviewUuid(snapshot.equipment_uuid)
      setEquipmentDispatchPreviewMeta({ code: snapshot.code, name: snapshot.name })
      setEquipmentDispatchPreviewOpen(true)
    },
    [equipmentReadPerms.canRead, messageApi, t],
  )

  /**
   * 处理派工
   */
  const handleDispatch = async (values: any) => {
    try {
      if (!currentOperationForDispatch || !currentWorkOrderForDispatch) return

      const workshop = workshopList.find(
        (w: any) => w.id === values.workshop_id || w.id === values.workshopId
      )
      
      let assigned_worker_id: number | undefined;
      let assigned_team_id: number | undefined;
      const assigned_worker_ids: number[] = [];
      const personnel = Array.isArray(values.assigned_personnel) ? values.assigned_personnel : [values.assigned_personnel].filter(Boolean);
      personnel.forEach((p: string) => {
        if (p.startsWith('U_')) {
          const workerId = Number(p.substring(2));
          if (Number.isInteger(workerId) && workerId > 0 && !assigned_worker_ids.includes(workerId)) {
            assigned_worker_ids.push(workerId);
          }
        }
        if (p.startsWith('T_')) assigned_team_id = Number(p.substring(2));
      });
      assigned_worker_id = assigned_worker_ids[0];

      let work_center_id: number | undefined;
      let assigned_station_id: number | undefined;
      const resources = Array.isArray(values.assigned_resource) ? values.assigned_resource : [values.assigned_resource].filter(Boolean);
      resources.forEach((r: string) => {
        if (r.startsWith('WC_')) work_center_id = Number(r.substring(3));
        if (r.startsWith('S_')) assigned_station_id = Number(r.substring(2));
      });

      const worker = workerList.find((w) => Number(w.id) === Number(assigned_worker_id))
      const team = teamList.find((t) => Number(t.id) === Number(assigned_team_id))
      const assigned_equipment_ids = Array.isArray(values.assigned_equipment_ids)
        ? values.assigned_equipment_ids
            .map((id: unknown) => Number(id))
            .filter((id: number) => Number.isInteger(id) && id > 0)
        : []
      const assigned_equipment_id = assigned_equipment_ids[0] ?? null
      const assigned_equipment_name = assigned_equipment_ids
        .map((equipmentId: number) => {
          const matched = equipmentList.find((e) => Number(e.id) === equipmentId)
          if (!matched) {
            return ''
          }
          return `${matched.code ?? ''} ${matched.name ?? ''}`.trim()
        })
        .filter(Boolean)
        .join('、') || null
      const mold = moldList.find((m) => Number(m.id) === Number(values.assigned_mold_id))
      const tool = toolList.find((t) => Number(t.id) === Number(values.assigned_tool_id))
      const station = stationList.find((s) => Number(s.id) === Number(assigned_station_id))
      const workCenter = workCenterList.find((w) => Number(w.id) === Number(work_center_id))
      const workerNames = assigned_worker_ids
        .map((workerId) => {
          const matchedWorker = workerList.find((w) => Number(w.id) === Number(workerId))
          const workerLabel = personnelOptions.find((o) => o.value === `U_${workerId}`)?.label
          const workerNameFromOption =
            typeof workerLabel === 'string' ? workerLabel.replace(/^\[人员\]\s*/, '').trim() : ''
          return matchedWorker?.full_name || matchedWorker?.username || workerNameFromOption || ''
        })
        .filter(Boolean)
      const teamLabel = personnelOptions.find((o) => o.value === `T_${assigned_team_id}`)?.label
      const teamNameFromOption =
        typeof teamLabel === 'string' ? teamLabel.replace(/^\[小组\]\s*/, '').trim() : ''

      const dispatchData = {
        workshop_id: values.workshop_id ?? null,
        workshop_name: workshop?.name ?? null,
        // 人员/资源来自 assigned_personnel / assigned_resource 前缀解析，勿读 values 上不存在的扁平字段
        work_center_id: work_center_id ?? null,
        work_center_name: workCenter?.name ?? null,
        assigned_station_id: assigned_station_id ?? null,
        assigned_station_name: station?.name ?? null,
        assigned_worker_id: assigned_worker_id ?? null,
        assigned_worker_ids: assigned_worker_ids,
        assigned_worker_name:
          workerNames.join('、') || worker?.full_name || worker?.username || null,
        assigned_team_id: assigned_team_id ?? null,
        assigned_team_name: team?.name || teamNameFromOption || null,
        assigned_equipment_id,
        assigned_equipment_ids,
        assigned_equipment_name,
        assigned_mold_id: values.assigned_mold_id ?? null,
        assigned_mold_name: mold?.name || null,
        assigned_tool_id: values.assigned_tool_id ?? null,
        assigned_tool_name: tool?.name || null,
        remarks: values.remarks,
      }

      const panelWorkOrderId = Number(currentWorkOrderForDispatch.id)
      const operationSourceId =
        getWorkOrderOperationSourceId(currentWorkOrderForDispatch) ?? panelWorkOrderId

      const updatedOperation = await workOrderApi.dispatchOperation(
        getWorkOrderOperationApiId(currentWorkOrderForDispatch),
        currentOperationForDispatch.id,
        dispatchData
      )

      messageApi.success('派工成功')
      setDispatchModalVisible(false)

      // 先用派工响应补丁上屏，再写穿展开缓存，避免 15s/5s stale 复开仍显示旧人名
      if (updatedOperation && Number.isFinite(panelWorkOrderId)) {
        setExpandedOperationsMap((prev) => {
          const list = prev[panelWorkOrderId] || []
          if (!list.length) return prev
          return {
            ...prev,
            [panelWorkOrderId]: list.map((op) =>
              Number(op.id) === Number(updatedOperation.id) ? { ...op, ...updatedOperation } : op,
            ),
          }
        })
        patchWorkOrderRowExpandOperation(
          queryClient,
          panelWorkOrderId,
          operationSourceId,
          updatedOperation,
        )
      }

      const bundle = await syncWorkOrderRowExpand(
        queryClient,
        panelWorkOrderId,
        operationSourceId,
        expandedWorkOrderDetailMap[panelWorkOrderId]?.manufacturing_mode || 'fabrication',
      )
      applyWorkOrderExpandBundle(panelWorkOrderId, bundle, currentWorkOrderForDispatch)
      if (workOrderDetail?.id === panelWorkOrderId) {
        setWorkOrderOperations(bundle.operations || [])
      }
    } catch (error: any) {
      messageApi.error(error.message || '派工失败')
    }
  }

  /** 与触屏终端一致：工序档案「简易质检」或已绑定不良品项时，不合格需说明原因 */
  const operationHasSimpleInspection = (operation: any) => {
    if (!operation) return false
    const mode = operation.inspection_mode ?? operation.inspectionMode
    if (mode === 'simple') return true
    const dt = operation.defect_types ?? operation.defectTypes
    return Array.isArray(dt) && dt.length > 0
  }

  const getOperationDefectTypeOptions = (operation: any) => {
    const raw = operation?.defect_types ?? operation?.defectTypes ?? []
    if (!Array.isArray(raw)) return [] as Array<{ label: string; value: string }>
    return raw.map((d: any) => ({
      label: `${d.name || d.code || ''}${d.code ? ` (${d.code})` : ''}`.trim(),
      value: d.code || d.uuid || String(d.id ?? ''),
    }))
  }

  /** 工序卡环形进度：打开快速报工（与报工管理页提交逻辑一致） */
  const openQuickReportingFromOperationCard = (operation: any, workOrder: WorkOrder) => {
    if (executionConfig?.quick_reporting_enabled === false) {
      messageApi.warning('当前组织未开启快捷报工，请在配置中心启用后再操作')
      return
    }
    if (isSplitParentWorkOrder(workOrder)) {
      messageApi.warning('已拆分主工单不可报工，请将剩余数量拆分为子工单后执行')
      return
    }
    if (isOperationEffectivelyCompleted(operation, Number(workOrder.quantity) || 0)) {
      messageApi.info('该工序已完成')
      return
    }
    if (operation.status === 'pending') {
      messageApi.warning('请先开工后再报工')
      return
    }
    const opStatus = String(operation.status || '').trim().toLowerCase()
    if (opStatus === 'paused' || opStatus === '已暂停' || opStatus === '暂停') {
      messageApi.warning('工序已暂停，请先恢复后再报工')
      return
    }
    if (operation.reporting_type === 'quantity') {
      const woQty = Number(workOrder.quantity) || 0
      const rem = getRemainingReportableQuantity(
        operation,
        woQty,
        workOrder,
        expandedOperationsMap[workOrder.id],
      )
      if (rem <= 0) {
        if (isReportBlockedByUpstreamQc(operation, woQty)) {
          messageApi.warning(t('app.kuaizhizao.workOrder.reportBlockedByPrevQc'))
        } else {
          messageApi.warning('该工序已无可报数量')
        }
        return
      }
    }
    setQuickReportingWorkOrder(workOrder)
    setQuickReportingOperation(operation)
    setQuickReportingModalVisible(true)
  }

  const handleQuickReportQualifiedFocus = useCallback(() => {
    quickReportingFormRef.current?.setFieldValue('qualified_quantity', null)
  }, [])

  const handleQuickReportQualifiedBlur = useCallback(() => {
    const form = quickReportingFormRef.current
    if (!form || !quickReportingOperation || !quickReportingWorkOrder) return
    window.setTimeout(() => {
      const f = quickReportingFormRef.current
      if (!f || !quickReportingOperation || !quickReportingWorkOrder) return
      const v = f.getFieldValue('qualified_quantity')
      if (!isBlankNumericInput(v)) return
      const rem = getRemainingReportableQuantity(
        quickReportingOperation,
        Number(quickReportingWorkOrder.quantity) || 0,
        quickReportingWorkOrder,
        quickReportingRouteOperations,
      )
      const remDisplay = convertBaseQtyToProductionDisplay(rem, quickReportingWorkOrder)
      const fallback = resolveDefaultReportingQuantityFields(
        remDisplay,
        executionConfig?.default_reporting_quantity_mode,
      ).qualified_quantity
      f.setFieldValue('qualified_quantity', fallback)
    }, 0)
  }, [
    quickReportingOperation,
    quickReportingWorkOrder,
    quickReportingRouteOperations,
    executionConfig?.default_reporting_quantity_mode,
  ])

  const handleQuickReportUnqualifiedFocus = useCallback(() => {
    quickReportingFormRef.current?.setFieldValue('unqualified_quantity', null)
  }, [])

  const handleQuickReportUnqualifiedBlur = useCallback(() => {
    const form = quickReportingFormRef.current
    if (!form || !quickReportingOperation || !quickReportingWorkOrder) return
    window.setTimeout(() => {
      const f = quickReportingFormRef.current
      if (!f || !quickReportingOperation || !quickReportingWorkOrder) return
      const v = f.getFieldValue('unqualified_quantity')
      if (!isBlankNumericInput(v)) return
      f.setFieldValue('unqualified_quantity', 0)
    }, 0)
  }, [quickReportingOperation, quickReportingWorkOrder])

  const handleQuickReportingSubmit = async (values: any) => {
    if (!quickReportingWorkOrder?.id || !quickReportingOperation) return
    try {
      if (executionConfig?.quick_reporting_enabled === false) {
        messageApi.warning('当前组织未开启快捷报工，请在配置中心启用后再操作')
        return
      }
      if (executionConfig?.require_confirmed_picking_before_reporting) {
        const status = await workOrderApi.getPickingConfirmationStatus(quickReportingWorkOrder.id.toString())
        if (!status?.has_confirmed_picking) {
          messageApi.warning('当前配置要求先确认领料，未确认时不可报工')
          return
        }
      }
      const producerMode = canProxyReporting && values.producer_mode === 'team' ? 'team' : 'worker'
      const workTime = resolveReportingWorkTimeForSubmit(values)
      const reportingData: any = {
        work_order_id: quickReportingWorkOrder.id,
        work_order_code: quickReportingWorkOrder.code,
        work_order_name: quickReportingWorkOrder.name,
        operation_id: quickReportingOperation.operation_id,
        operation_code: quickReportingOperation.operation_code,
        operation_name: quickReportingOperation.operation_name,
        status: 'pending',
        reported_at: workTime.reported_at,
        remarks: values.remarks,
        work_hours: workTime.work_hours,
        work_start_time: workTime.work_start_time,
        work_end_time: workTime.work_end_time,
      }
      if (producerMode === 'team') {
        const team = quickReportingTeamRef.current
        const teamId = Number(team?.id ?? values.report_team_id)
        const teamName = String(team?.name || values.report_team_name || '').trim()
        if (!Number.isFinite(teamId) || teamId <= 0 || !teamName) {
          messageApi.warning(t('app.kuaizhizao.workReporting.formWorkGroupRequired'))
          return
        }
        reportingData.team_id = teamId
        reportingData.team_name = teamName
        reportingData.worker_name = teamName
      } else {
        const proxyWorker = canProxyReporting
          ? await resolveProxyWorkerFromForm(values, quickReportingProxyWorkerRef.current)
          : null
        const { worker_id, worker_name } = canProxyReporting
          ? getQuickReportWorkerPayload(
              quickReportingOperation,
              proxyWorker,
              executionConfig?.default_production_worker_mode,
              currentUser
            )
          : getWorkerInfoForReporting(quickReportingOperation)
        reportingData.worker_id = worker_id
        reportingData.worker_name = worker_name
      }
      if (quickReportingOperation.reporting_type === 'status') {
        const planQty = Number(quickReportingWorkOrder.quantity) || 0
        const completeQty = getStatusReportingCompleteQuantity(quickReportingOperation, planQty)
        reportingData.reported_quantity = values.completed_status === 'completed' ? completeQty : 0
        reportingData.qualified_quantity = values.completed_status === 'completed' ? completeQty : 0
        reportingData.unqualified_quantity = 0
      } else {
        const qq = Number(values.qualified_quantity) || 0
        const uq = Number(values.unqualified_quantity) || 0
        const rq = qq + uq
        if (rq <= 0) {
          messageApi.warning('合格数与不合格数之和须大于 0')
          return
        }
        const remBase = getRemainingReportableQuantity(
          quickReportingOperation,
          Number(quickReportingWorkOrder.quantity) || 0,
          quickReportingWorkOrder,
          quickReportingRouteOperations,
        )
        const rem = convertBaseQtyToProductionDisplay(remBase, quickReportingWorkOrder)
        if (rq > rem + 1e-9) {
          messageApi.warning(
            t('apps.kuaizhizao.workOrder.quickReport.exceedEffectiveSubmit', { max: rem })
          )
          return
        }
        const defectOpts = getOperationDefectTypeOptions(quickReportingOperation)
        if (uq > 0 && operationHasSimpleInspection(quickReportingOperation)) {
          if (defectOpts.length > 0 && !values.defect_type) {
            messageApi.warning(t('app.kuaizhizao.workOrder.kioskSelectDefectType'))
            return
          }
          if (defectOpts.length === 0 && !(values.defect_reason_text || '').toString().trim()) {
            messageApi.warning('请输入不良品原因')
            return
          }
        }
        reportingData.reported_quantity = convertProductionInputToBaseQty(rq, quickReportingWorkOrder)
        reportingData.qualified_quantity = convertProductionInputToBaseQty(qq, quickReportingWorkOrder)
        reportingData.unqualified_quantity = convertProductionInputToBaseQty(uq, quickReportingWorkOrder)
      }
      if (quickReportingIsLastOperation) {
        if (quickReportingWarehouseRequired && !values.inbound_warehouse_id) {
          messageApi.warning(t('app.kuaizhizao.warehouseInbound.entry.workOrder.selectWarehouse'))
          return
        }
        if (values.inbound_warehouse_id) {
          reportingData.inbound_warehouse_id = Number(values.inbound_warehouse_id)
          reportingData.inbound_warehouse_name = values.inbound_warehouse_name
            ? String(values.inbound_warehouse_name)
            : undefined
        }
      }
      const wid = quickReportingWorkOrder.id
      const created = await reportingApi.quickCreate(
        coerceReportingCreateStrings(reportingData, quickReportingWorkOrder)
      )
      const createdId = Number((created as any)?.id)
      if (!Number.isFinite(createdId) || createdId <= 0) {
        throw new Error('报工创建返回异常：未返回有效记录ID')
      }
      if (
        quickReportingOperation.reporting_type === 'quantity' &&
        Number(values.unqualified_quantity) > 0 &&
        operationHasSimpleInspection(quickReportingOperation) &&
        createdId
      ) {
        const uq = Number(values.unqualified_quantity) || 0
        const defectQtyBase = convertProductionInputToBaseQty(uq, quickReportingWorkOrder)
        const defectOpts = getOperationDefectTypeOptions(quickReportingOperation)
        try {
          if (defectOpts.length > 0 && values.defect_type) {
            await reportingApi.recordDefect(String(createdId), {
              defect_quantity: defectQtyBase,
              defect_type: values.defect_type,
              defect_reason: '工单列表快速报工录入',
              disposition: 'quarantine',
            })
          } else if (defectOpts.length === 0 && (values.defect_reason_text || '').toString().trim()) {
            await reportingApi.recordDefect(String(createdId), {
              defect_quantity: defectQtyBase,
              defect_type: 'other',
              defect_reason: String(values.defect_reason_text).trim(),
              disposition: 'quarantine',
            })
          }
        } catch (defectErr: unknown) {
          console.error(defectErr)
          const detail = defectErr instanceof Error ? defectErr.message : String(defectErr)
          messageApi.warning(
            detail
              ? `${t('app.kuaizhizao.workReporting.defectCreateAfterReportFailed')}：${detail}`
              : t('app.kuaizhizao.workReporting.defectCreateAfterReportFailed'),
          )
        }
      }
      messageApi.success('报工成功')
      showReportingPostActionNotices(messageApi, t, created)
      const reportedWorkOrder = quickReportingWorkOrder
      const reportedOperationId = quickReportingOperation.id
      const reportedWorkerPatch =
        producerMode === 'team'
          ? {
              assigned_team_id: reportingData.team_id,
              assigned_team_name: reportingData.team_name,
              assigned_worker_id: null,
              assigned_worker_name: null,
              assigned_worker_ids: [],
            }
          : reportingData.worker_id
            ? {
                assigned_worker_id: reportingData.worker_id,
                assigned_worker_name: reportingData.worker_name,
                assigned_worker_ids: [reportingData.worker_id],
                assigned_team_id: null,
                assigned_team_name: null,
              }
            : null
      setQuickReportingModalVisible(false)
      setQuickReportingWorkOrder(null)
      setQuickReportingOperation(null)
      quickReportingProxyWorkerRef.current = null
      quickReportingTeamRef.current = null
      quickReportingFormRef.current?.resetFields()
      const panelId = Number(wid)
      const sourceId = getWorkOrderOperationSourceId(reportedWorkOrder) ?? panelId
      if (reportedOperationId && reportedWorkerPatch) {
        patchWorkOrderRowExpandOperation(queryClient, panelId, sourceId, {
          id: reportedOperationId,
          ...reportedWorkerPatch,
        })
        setExpandedOperationsMap((prev) => {
          const list = prev[panelId] || []
          if (!list.length) return prev
          return {
            ...prev,
            [panelId]: list.map((op) =>
              Number(op.id) === Number(reportedOperationId)
                ? { ...op, ...reportedWorkerPatch }
                : op,
            ),
          }
        })
      }
      const bundle = await syncWorkOrderRowExpand(
        queryClient,
        panelId,
        sourceId,
        expandedWorkOrderDetailMap[panelId]?.manufacturing_mode || 'fabrication',
      )
      applyWorkOrderExpandBundle(panelId, bundle, reportedWorkOrder)
      invalidateStatistics()
    } catch (error: any) {
      messageApi.error(error?.message || '报工失败')
      throw error
    }
  }

  /**
   * 计算工序进度百分比（方案质检按检验合格数）
   */
  const calculateProgress = (operation: any, workOrder: WorkOrder) => {
    return getOperationProgressPercent(operation, Number(workOrder.quantity || 0))
  }

  /**
   * 获取工序进度颜色
   */
  const getProgressColor = (operation: any, progress: number) => {
    if (operation.status === 'completed') {
      return token.colorSuccess
    }
    if (progress >= 95) {
      return token.colorSuccess
    }
    if (progress >= 80) {
      return token.colorWarning
    }
    return token.colorError
  }

  /**
   * 渲染工序卡片（人机料法，按制造模式区分展示）
   */
  const renderOperationCard = (
    operation: any,
    workOrder: WorkOrder,
    index: number,
    total: number,
    manufacturingMode: 'fabrication' | 'assembly' = 'fabrication'
  ) => {
    const progress = calculateProgress(operation, workOrder)
    const qualityMetrics = getOperationQualityMetrics(operation)
    const qualifiedRate = qualityMetrics.rate
    const plannedQty = Number(workOrder.quantity || 0)
    const phase = getOperationCardPhase(operation, plannedQty)
    const isCompleted = phase === 'completed'
    const isPaused = phase === 'paused'
    const isInProgress = phase === 'in_progress'
    /** 已开工（含暂停）：卡片样式与进行中一致；暂停态不可报工 */
    const isStarted = isInProgress || isPaused
    const outsourceKind = String(
      operation.outsource_kind || operation.outsourceKind || 'none',
    ).toLowerCase()
    const isOutsourced = Boolean(
      outsourceKind === 'planned' ||
        outsourceKind === 'ad_hoc' ||
        operation.is_outsourced ||
        operation.isOutsourced ||
        operation.outsource_supplier_name ||
        operation.outsource_order_code,
    )
    const outsourceBadgeLabel =
      outsourceKind === 'planned'
        ? '计划委外'
        : outsourceKind === 'ad_hoc'
          ? '临时委外'
          : '委外'
    const outsourceTheme = getOutsourceOperationCardTheme(token)
    const progressColor =
      isOutsourced && !isCompleted
        ? outsourceTheme.accent
        : getProgressColor(
            isCompleted ? { ...operation, status: 'completed' } : operation,
            qualifiedRate ?? progress,
          )
    /** 待开始与进行中标题栏区分，避免徽章看起来「全是一种颜色」 */
    const themeAccent = isCompleted
      ? token.colorSuccess
      : isPaused
        ? token.colorWarning
        : isStarted
        ? isOutsourced
          ? outsourceTheme.accent
          : token.colorPrimary
        : isOutsourced
          ? outsourceTheme.accent
          : token.colorTextSecondary
    const headerBg = themeAccent
    const statusLabel = isCompleted
      ? '已完成'
      : isPaused
        ? '已暂停'
        : isInProgress
          ? '进行中'
          : '待开始'
    const personnelText = formatOperationAssignedPersonnel(operation)
    /** 标题栏已有底色，徽章需对比色：完成=浅绿底、进行中=金、暂停=橙、待开始=灰 */
    const statusTagColor = isCompleted
      ? 'success'
      : isPaused
        ? 'warning'
        : isInProgress
          ? 'gold'
          : 'default'
    const footerBg = isCompleted
      ? token.colorSuccessBg
      : isOutsourced
        ? outsourceTheme.bg
        : isStarted
          ? token.colorPrimaryBg
          : token.colorFillQuaternary
    const footerAccent = isCompleted
      ? token.colorSuccess
      : isOutsourced
        ? outsourceTheme.footerText
        : isStarted
          ? token.colorPrimary
          : token.colorTextSecondary
    const footerHoverBg = isCompleted
      ? token.colorSuccessBgHover
      : isOutsourced
        ? outsourceTheme.bgHover
        : isStarted
          ? token.colorPrimaryBgHover
          : token.colorFillTertiary

    return (
      <React.Fragment key={operation.id || index}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: 200,
            minHeight: 200,
            flexShrink: 0,
            borderRadius: token.borderRadiusLG,
            overflow: 'hidden',
            border: isCompleted
              ? `2px solid ${token.colorSuccess}`
              : isOutsourced || isStarted
                ? `2px solid ${isOutsourced ? outsourceTheme.border : themeAccent}`
                : `1px solid ${token.colorBorder}`,
            backgroundColor: isOutsourced && !isCompleted ? outsourceTheme.bg : token.colorBgContainer,
          }}
        >
          {/* 顶部：工序名 + 委外/状态（主题色 header） */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              padding: '6px 10px',
              flexShrink: 0,
              backgroundColor: headerBg,
              color: token.colorTextLightSolid,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                minWidth: 0,
                flex: 1,
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: token.colorTextLightSolid,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {operation.operation_name}
              </div>
              {isOutsourced ? (
                <Tag color="purple" variant="solid" style={{ margin: 0, flexShrink: 0 }}>
                  {outsourceBadgeLabel}
                </Tag>
              ) : null}
            </div>
            {isPaused ? (
              <Tooltip title={<OperationPauseOverviewTooltip operation={operation} />}>
                <span style={{ display: 'inline-flex', flexShrink: 0, cursor: 'help' }}>
                  <Tag color={statusTagColor} variant="solid" style={{ margin: 0 }}>
                    {statusLabel}
                  </Tag>
                </span>
              </Tooltip>
            ) : (
              <Tag color={statusTagColor} variant="solid" style={{ margin: 0, flexShrink: 0 }}>
                {statusLabel}
              </Tag>
            )}
          </div>
          {/* 中部：进度与信息（参考图：环形图左、文字右） */}
          <div style={{ flex: 1, padding: '8px 10px', overflow: 'hidden', minHeight: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {/* 左侧：环形进度（点击打开快速报工） */}
              <div
                role="button"
                tabIndex={0}
                title={
                  executionConfig?.quick_reporting_enabled === false
                    ? '当前组织未开启快捷报工'
                    : isPaused
                      ? '工序已暂停'
                      : '点击报工'
                }
                onClick={e => {
                  e.stopPropagation()
                  openQuickReportingFromOperationCard(operation, workOrder)
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    openQuickReportingFromOperationCard(operation, workOrder)
                  }
                }}
                style={{
                  cursor: executionConfig?.quick_reporting_enabled === false ? 'not-allowed' : 'pointer',
                  flexShrink: 0,
                  lineHeight: 0,
                  borderRadius: '50%',
                  opacity: executionConfig?.quick_reporting_enabled === false ? 0.55 : 1,
                }}
              >
                <Progress
                  type="circle"
                  percent={progress}
                  size={56}
                  strokeColor={progressColor}
                  format={percent => `${percent}%`}
                />
              </div>
              {/* 右侧：完成/合格/合格率文字 */}
              <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: token.colorTextSecondary, lineHeight: 1.5 }}>
                {operation.reporting_type === 'status' ? (
                  <div style={{ whiteSpace: 'nowrap' }}>状态：{isCompleted ? '已完成' : '未完成'}</div>
                ) : (
                  <>
                    <div style={{ whiteSpace: 'nowrap' }}>
                      完成:{' '}
                      {qualityMetrics.fromInspection &&
                      qualityMetrics.qualified + qualityMetrics.unqualified > 0
                        ? qualityMetrics.qualified
                        : Number(operation.completed_quantity || 0)}{' '}
                      / {Number(workOrder.quantity || 0)}
                    </div>
                    <div style={{ whiteSpace: 'nowrap' }}>
                      合格: {qualityMetrics.qualified} / 不合格: {qualityMetrics.unqualified}
                    </div>
                    <div
                      style={{
                        whiteSpace: 'nowrap',
                        color:
                          qualifiedRate != null
                            ? qualifiedRate >= 95
                              ? token.colorSuccess
                              : qualifiedRate >= 80
                                ? token.colorWarning
                                : token.colorError
                            : token.colorTextTertiary,
                      }}
                    >
                      合格率: {qualifiedRate != null ? `${qualifiedRate}%` : '-'}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 工序信息：人机料法 + 车间/时间 */}
            <div style={{ fontSize: 12, color: token.colorTextSecondary }}>
              <div style={{ marginTop: 4, paddingTop: 4, borderTop: `1px dashed ${token.colorBorderSecondary}` }}>
                {/* 料：合格/不合格/剩余物料（参考图：图标+文字，数字着色） */}
                {(manufacturingMode === 'fabrication' || manufacturingMode === 'assembly') && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    {manufacturingMode === 'assembly' && index === 0 ? (
                      operation.material_picked_count != null && operation.material_picked_count > 0 ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 12 }}>
                          <InboxOutlined style={{ marginRight: 4, color: token.colorTextSecondary }} />
                          已领 {operation.material_picked_count} 种物料
                          {operation.assembly_kit_sets != null && ` / 可装配 ${operation.assembly_kit_sets} 套`}
                        </span>
                      ) : null
                    ) : (
                      <>
                        {manufacturingMode === 'fabrication' && (operation.material_remaining != null || (index < total - 1 && operation.next_op_planned_qty != null)) && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontSize: 12, flexWrap: 'wrap' }}>
                            <InboxOutlined style={{ marginRight: 4, color: token.colorText }} />
                            {operation.material_remaining != null && (
                              <span style={{ marginRight: 8 }}>剩余物料 {Number(operation.material_remaining)}</span>
                            )}
                            {index < total - 1 && operation.next_op_planned_qty != null && (
                              <>转下道: <span style={{ borderBottom: operation.next_op_has_reporting ? '1px solid' : '1px dashed', borderColor: token.colorTextTertiary }}>{Number(operation.next_op_planned_qty)}</span></>
                            )}
                          </span>
                        )}
                        {manufacturingMode === 'fabrication' && operation.material_scrap_qty != null && Number(operation.material_scrap_qty) > 0 && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 12 }}>
                            <CloseCircleOutlined style={{ marginRight: 4, color: token.colorError }} />
                            报废 <span style={{ color: token.colorError }}>{operation.material_scrap_qty}</span>
                          </span>
                        )}
                        {manufacturingMode === 'assembly' && index > 0 && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 12 }}>
                            计划 {workOrder.quantity} / 已产出 {operation.qualified_quantity ?? 0}
                            {operation.material_scrap_qty != null && Number(operation.material_scrap_qty) > 0 && (
                              <span style={{ marginLeft: 4, color: token.colorError }}>报废 {operation.material_scrap_qty}</span>
                            )}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
                {manufacturingMode === 'fabrication' && index === 0 && operation.material_picked_count != null && operation.material_picked_count > 0 && (
                  <div style={{ marginBottom: 2, fontSize: 12 }}>
                    <InboxOutlined style={{ marginRight: 4, color: token.colorTextSecondary }} />
                    已领 {operation.material_picked_count} 种物料
                  </div>
                )}
                <div
                  style={{
                    marginBottom: 6,
                    fontSize: 12,
                    color:
                      getOperationInspectionMode(operation) === 'none'
                        ? token.colorTextTertiary
                        : token.colorTextSecondary,
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'nowrap',
                    gap: 6,
                    minWidth: 0,
                    width: '100%',
                  }}
                >
                  {(() => {
                    const inspectionSummary = formatOperationInspectionSummary(operation, {
                      none: t('app.kuaizhizao.workOrder.opCard.inspectionNone'),
                      simple: t('app.kuaizhizao.workOrder.opCard.inspectionSimple'),
                      planFallback: t('app.kuaizhizao.workOrder.opCard.inspectionPlanFallback'),
                    })
                    const qcStatus = getProcessInspectionCardStatus(operation)
                    const targetUrl = qcStatus
                      ? buildProcessInspectionPageUrl(operation, workOrder.id)
                      : null
                    return (
                      <>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minWidth: 0,
                            flex: '1 1 auto',
                            overflow: 'hidden',
                          }}
                        >
                          <strong style={{ flexShrink: 0 }}>
                            {t('app.kuaizhizao.workOrder.opCard.inspection')}:{' '}
                          </strong>
                          <Tooltip
                            title={<OperationInspectionOverviewTooltip operation={operation} />}
                          >
                            <span
                              style={{
                                minWidth: 0,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                cursor: 'help',
                              }}
                            >
                              {inspectionSummary}
                            </span>
                          </Tooltip>
                        </span>
                        {qcStatus ? (
                          <Tag
                            color={getProcessInspectionStatusTagColor(qcStatus)}
                            variant="solid"
                            style={{
                              marginInlineEnd: 0,
                              lineHeight: '18px',
                              flexShrink: 0,
                              cursor: targetUrl ? 'pointer' : 'default',
                            }}
                            onClick={(e) => {
                              if (!targetUrl) return
                              e.stopPropagation()
                              navigate(targetUrl)
                            }}
                          >
                            {t(`app.kuaizhizao.workOrder.opCard.processInspectionStatus.${qcStatus}`)}
                          </Tag>
                        ) : null}
                      </>
                    )
                  })()}
                </div>
                {!isOutsourced ? (
                  <>
                    {isOperationAssignedWorkGroup(operation) ? (
                      <Tooltip title={<OperationTeamMembersTooltip operation={operation} />}>
                        <div
                          style={{
                            marginBottom: 2,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            cursor: 'help',
                          }}
                        >
                          <strong>人员: </strong>
                          {personnelText}
                        </div>
                      </Tooltip>
                    ) : (
                      <div
                        style={{ marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        title={personnelText}
                      >
                        <strong>人员: </strong>
                        {personnelText}
                      </div>
                    )}
                    <div style={{ marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>车间: </strong>
                      {operation.workshop_name || '-'}
                    </div>
                    <div style={{ marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>工位: </strong>
                      {operation.assigned_station_name || '-'}
                    </div>
                    <div style={{ marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>设备: </strong>
                      {operation.assigned_equipment_name || '-'}
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>委外供应商: </strong>
                      {operation.outsource_supplier_name || '-'}
                    </div>
                    <div style={{ marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>委外单号: </strong>
                      {operation.outsource_order_code || '-'}
                    </div>
                  </>
                )}
                <div style={{ marginBottom: 2, whiteSpace: 'nowrap' }}>
                  <strong>计划时间: </strong>
                  {operation.planned_start_date
                    ? formatDateTime(operation.planned_start_date, 'MM-DD HH:mm')
                    : '-'}
                </div>
                <div style={{ marginBottom: 2, whiteSpace: 'nowrap' }}>
                  <strong>实际开始: </strong>
                  {operation.actual_start_date
                    ? formatDateTime(operation.actual_start_date, 'MM-DD HH:mm')
                    : '-'}
                </div>
              </div>
            </div>
          </div>

          {!isOutsourced ? (
          <div
            style={{
              display: 'flex',
              flexShrink: 0,
              backgroundColor: footerBg,
              borderTop: `1px solid ${token.colorBorderSecondary}`,
            }}
          >
            {workOrderPerms.canAction?.('assign') ? (
            <div
              onClick={() => !isCompleted && handleOpenDispatchModal(operation, workOrder)}
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '8px 4px',
                fontSize: 13,
                fontWeight: 500,
                color: isCompleted ? token.colorTextDisabled : footerAccent,
                backgroundColor: 'transparent',
                cursor: isCompleted ? 'default' : 'pointer',
                borderRight: `1px solid ${token.colorBorderSecondary}`,
                transition: 'background-color 0.2s',
              }}
              onMouseEnter={(e) => {
                if (!isCompleted) {
                  e.currentTarget.style.backgroundColor = footerHoverBg
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent'
              }}
            >
              <TeamOutlined style={{ marginRight: 4, fontSize: 13 }} />
              派工
            </div>
            ) : null}
            {(() => {
              const canStart =
                operation.status === 'pending' && !isSplitParentWorkOrder(workOrder)
              const canReport = isInProgress && !isCompleted
              const canWithdrawStart =
                isStarted &&
                !isCompleted &&
                !isSplitParentWorkOrder(workOrder) &&
                Number(operation.completed_quantity || 0) <= 0 &&
                Number(operation.qualified_quantity || 0) <= 0 &&
                Number((operation as { unqualified_quantity?: number }).unqualified_quantity || 0) <= 0
              const refreshOpCard = async () => {
                const panelId = Number(workOrder.id)
                const sourceId = getWorkOrderOperationSourceId(workOrder) ?? panelId
                const bundle = await syncWorkOrderRowExpand(
                  queryClient,
                  panelId,
                  sourceId,
                  expandedWorkOrderDetailMap[panelId]?.manufacturing_mode || 'fabrication',
                )
                applyWorkOrderExpandBundle(panelId, bundle, workOrder)
                invalidateStatistics()
              }
              const footerActionClickable = canStart || canReport || canWithdrawStart
              const actionBtnStyle = (clickable: boolean): React.CSSProperties => ({
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '8px 4px',
                fontSize: 13,
                fontWeight: clickable ? 600 : 500,
                color: isCompleted
                  ? token.colorSuccess
                  : clickable
                    ? footerAccent
                    : token.colorTextSecondary,
                backgroundColor: 'transparent',
                cursor: clickable ? 'pointer' : 'default',
                transition: 'background-color 0.2s',
              })
              const bindHover = (clickable: boolean) => ({
                onMouseEnter: (e: React.MouseEvent<HTMLDivElement>) => {
                  if (clickable) e.currentTarget.style.backgroundColor = footerHoverBg
                },
                onMouseLeave: (e: React.MouseEvent<HTMLDivElement>) => {
                  e.currentTarget.style.backgroundColor = 'transparent'
                },
              })
              return (
                <>
                  {canWithdrawStart ? (
                    <div
                      onClick={async () => {
                        try {
                          await workOrderApi.withdrawOperationStart(
                            getWorkOrderOperationApiId(workOrder),
                            operation.id,
                          )
                          messageApi.success(t('app.kuaizhizao.workOrder.kioskOpStartWithdrawn'))
                          await refreshOpCard()
                        } catch (error: any) {
                          const detail = error?.response?.data?.detail || error?.message || ''
                          messageApi.error(
                            (typeof detail === 'string' && detail) ||
                              t('app.kuaizhizao.workOrder.msgWithdrawStartFailed'),
                          )
                        }
                      }}
                      style={{
                        ...actionBtnStyle(true),
                        borderRight: `1px solid ${token.colorBorderSecondary}`,
                      }}
                      {...bindHover(true)}
                    >
                      <CloseCircleOutlined style={{ marginRight: 4, fontSize: 13 }} />
                      {t('app.kuaizhizao.workOrder.actionWithdrawStart')}
                    </div>
                  ) : null}
                  <div
                    onClick={
                      canStart
                        ? async () => {
                            if (!isWorkOrderReleasedForStart(workOrder.status)) {
                              messageApi.warning(t('app.kuaizhizao.workOrder.msgReleaseBeforeStart'))
                              return
                            }
                            try {
                              await workOrderApi.startOperation(
                                getWorkOrderOperationApiId(workOrder),
                                operation.id,
                              )
                              messageApi.success(t('app.kuaizhizao.workOrder.kioskOpStarted'))
                              await refreshOpCard()
                            } catch (error: any) {
                              const detail = error?.response?.data?.detail || error?.message || ''
                              if (
                                typeof detail === 'string' &&
                                (detail.includes('只能开始已下达') || detail.includes('需要先下达'))
                              ) {
                                messageApi.warning(t('app.kuaizhizao.workOrder.msgReleaseBeforeStart'))
                              } else {
                                messageApi.error(
                                  detail || t('app.kuaizhizao.workOrder.msgStartOperationFailed'),
                                )
                              }
                            }
                          }
                        : canReport
                          ? () => openQuickReportingFromOperationCard(operation, workOrder)
                          : undefined
                    }
                    style={actionBtnStyle(canStart || canReport)}
                    {...bindHover(canStart || canReport)}
                  >
                    {canStart ? <PlayCircleOutlined style={{ marginRight: 4, fontSize: 13 }} /> : null}
                    {canReport ? <FileTextOutlined style={{ marginRight: 4, fontSize: 13 }} /> : null}
                    {isCompleted
                      ? '已完成'
                      : isPaused
                        ? '工序已暂停'
                        : canReport
                          ? t('app.kuaizhizao.workOrder.actionReport')
                          : canStart
                            ? t('app.kuaizhizao.workOrder.actionStart')
                            : footerActionClickable
                              ? t('app.kuaizhizao.workOrder.actionReport')
                              : '待开始'}
                  </div>
                </>
              )
            })()}
          </div>
          ) : null}
        </div>
        {/* 箭头连接（不是最后一个） */}
        {index < total - 1 && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              marginLeft: 0,
              marginRight: 0,
              alignSelf: 'center',
            }}
          >
            <RightOutlined style={{ fontSize: 24, color: token.colorBorder }} />
          </div>
        )}
      </React.Fragment>
    )
  }

  const renderOperationCardRef = useRef(renderOperationCard)
  renderOperationCardRef.current = renderOperationCard

  /**
   * 展开行：原有人机料法工序卡（派工 / 开始→报工 / 环形报工）
   */
  const renderWorkOrderOperationCardsPanel = useCallback(
    (record: WorkOrder) => {
      const operations = expandedOperationsMapRef.current[record.id!] || []
      const loading = loadingOperationsMapRef.current[record.id!]

      if (loading) {
        return (
          <div style={{ padding: '20px', textAlign: 'center' }}>
            <Spin size="large" />
          </div>
        )
      }

      if (operations.length === 0) {
        return (
          <div style={{ padding: '20px', textAlign: 'center', color: token.colorTextTertiary }}>
            暂无工序信息
          </div>
        )
      }

      const manufacturingMode = (expandedWorkOrderDetailMapRef.current[record.id!]?.manufacturing_mode ||
        'fabrication') as 'fabrication' | 'assembly'
      return (
        <div className="wo-operation-cards-panel">
          <div style={{ display: 'flex', alignItems: 'stretch', flexWrap: 'wrap', gap: 8 }}>
            {operations.map((operation: any, index: number) =>
              renderOperationCardRef.current(
                operation,
                record,
                index,
                operations.length,
                manufacturingMode,
              ),
            )}
          </div>
        </div>
      )
    },
    [token.colorTextTertiary],
  )

  const renderWorkOrderOperationCardsPanelRef = useRef(renderWorkOrderOperationCardsPanel)
  renderWorkOrderOperationCardsPanelRef.current = renderWorkOrderOperationCardsPanel

  /**
   * 处理批量生成二维码
   */
  const handleBatchGenerateQRCode = async () => {
    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('请先选择要生成二维码的工单')
      return
    }

    try {
      const workOrders = await Promise.all(
        selectedWorkOrderIds.map(async (id) => {
          try {
            return await workOrderApi.get(String(id))
          } catch (error) {
            console.error(`获取工单失败: ${id}`, error)
            return null
          }
        })
      )

      const validWorkOrders = workOrders.filter(wo => wo !== null) as WorkOrder[]

      if (validWorkOrders.length === 0) {
        messageApi.error('无法获取选中的工单数据')
        return
      }

      // 生成二维码
      const qrcodePromises = validWorkOrders.map(workOrder =>
        qrcodeApi.generateWorkOrder({
          work_order_uuid: workOrder.id?.toString() || '',
          work_order_code: workOrder.code || '',
          material_code: workOrder.product_code || '',
        })
      )

      const qrcodes = await Promise.all(qrcodePromises)
      messageApi.success(`成功生成 ${qrcodes.length} 个工单二维码`)

      // TODO: 可以打开一个Modal显示所有二维码，或者提供下载功能
    } catch (error: any) {
      messageApi.error(`批量生成二维码失败: ${error.message || '未知错误'}`)
    }
  }

  /**
   * 处理查看详情
   */
  const handleDetail = async (record: WorkOrder) => {
    try {
      // 加载完整详情数据
      const detail = await workOrderApi.get(record.id!.toString())
      setWorkOrderDetail(detail)
      setDrawerVisible(true)
      setWoTrackingRefreshKey((k) => k + 1)
      if (detail.id != null) {
        await loadWorkOrderFieldValuesForDetail(detail.id)
      }

      // 加载工单工序列表
      try {
        const operations = await workOrderApi.getOperations(record.id!.toString())
        setWorkOrderOperations(operations)
      } catch (error) {
        console.error('获取工单工序列表失败:', error)
        setWorkOrderOperations([])
      }

    } catch (error) {
      messageApi.error('获取工单详情失败')
    }
  }

  /**
   * 处理删除工单
   */
  const handleSyncComplete = useCallback(() => {
    setSyncFreshnessKey((key) => key + 1)
    invalidateStatistics()
    actionRef.current?.reload()
  }, [invalidateStatistics])

  const handleListImport = async (data: any[][]) => {
    if (!data || data.length < 2) {
      messageApi.warning('导入数据为空或格式不正确')
      return
    }
    const headers = (data[0] || []).map((h: any) => String(h || '').trim())
    const rows = data.slice(2).filter((row: any[]) => row?.some((c: any) => c != null && String(c).trim() !== ''))

    if (rows.length === 0) {
      messageApi.warning('没有可导入的数据行（请从第3行开始填写）')
      return
    }

    const headerIndexMap = resolveFactoryImportHeaderIndexMap(
      headers,
      workOrderImportTemplate.importHeaderMap,
    )
    const idx = {
      code: headerIndexMap.code,
      product: headerIndexMap.product,
      qty: headerIndexMap.plannedQty,
      workshop: headerIndexMap.workshop,
      productionMode: headerIndexMap.productionMode,
      priority: headerIndexMap.priority,
      plannedStart: headerIndexMap.plannedStart,
      plannedEnd: headerIndexMap.plannedEnd,
      remarks: headerIndexMap.remarks,
      allowOperationJump: headerIndexMap.allowOperationJump,
    }

    if (idx.product === undefined || idx.qty === undefined) {
      messageApi.error('缺少必需列：产品编号、计划数量')
      return
    }

    const seedMaterials = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.workOrder)
    const [materials, workshopsRes] = await Promise.all([
      resolveMaterialsByCodesForImport(
        collectImportMaterialCodes(rows, idx.product ?? -1),
        seedMaterials,
      ),
      workshopApi.list({ limit: 1000 }),
    ])
    const workshops: Workshop[] = factoryListItems(workshopsRes as any)

    const errors: Array<{ row: number; message: string }> = []
    const toImport: any[] = []

    rows.forEach((row: any[], i: number) => {
      const rowNum = i + 3
      const productCode = normalizeImportMaterialCode(row[idx.product])
      const qtyVal = Number(row[idx.qty])
      if (!productCode) {
        errors.push({ row: rowNum, message: '产品编号不能为空' })
        return
      }
      if (isNaN(qtyVal) || qtyVal <= 0) {
        errors.push({ row: rowNum, message: '计划数量必须大于0' })
        return
      }

      const mat = findMaterialByImportCode(materials, productCode)
      if (!mat) {
        errors.push({
          row: rowNum,
          message: t('app.kuaizhizao.quotation.validation.materialNotFound', { code: productCode }),
        })
        return
      }

      const woCode = idx.code !== undefined ? (row[idx.code] ?? '').toString().trim() : undefined
      const workshopCode = idx.workshop !== undefined ? (row[idx.workshop] ?? '').toString().trim() : undefined
      let workshopId: number | undefined
      if (workshopCode) {
        const ws = workshops.find((w: any) => (w.code || '').toUpperCase() === workshopCode.toUpperCase())
        workshopId = ws?.id
      }

      const productionModeCell =
        idx.productionMode !== undefined ? (row[idx.productionMode] ?? '').toString().trim() : ''
      const productionModeUpper = productionModeCell.toUpperCase()
      const productionMode =
        productionModeUpper === 'MTO' ||
        productionModeCell === t('app.kuaizhizao.workOrder.productionModeMTO')
          ? 'MTO'
          : 'MTS'
      const priorityCell =
        idx.priority !== undefined ? (row[idx.priority] ?? '').toString().trim() : ''
      const priorityLower = priorityCell.toLowerCase()
      const priorityByCode = ['low', 'normal', 'high', 'urgent'].includes(priorityLower)
        ? priorityLower
        : undefined
      const priorityByLabel =
        priorityCell === t('app.kuaizhizao.workOrder.priorityLow')
          ? 'low'
          : priorityCell === t('app.kuaizhizao.workOrder.priorityNormal')
            ? 'normal'
            : priorityCell === t('app.kuaizhizao.workOrder.priorityHigh')
              ? 'high'
              : priorityCell === t('app.kuaizhizao.workOrder.priorityUrgent')
                ? 'urgent'
                : undefined
      const priority = priorityByCode || priorityByLabel || 'normal'
      const plannedStart =
        idx.plannedStart !== undefined ? (row[idx.plannedStart] ?? '').toString().trim() || undefined : undefined
      const plannedEnd =
        idx.plannedEnd !== undefined ? (row[idx.plannedEnd] ?? '').toString().trim() || undefined : undefined
      const remarks =
        idx.remarks !== undefined ? (row[idx.remarks] ?? '').toString().trim() || undefined : undefined
      const allowJumpRaw =
        idx.allowOperationJump !== undefined
          ? String(row[idx.allowOperationJump] ?? '').trim()
          : ''
      const allow_operation_jump =
        !!allowJumpRaw &&
        !['0', 'false', 'no', 'n', '否', '停用', 'inactive'].includes(allowJumpRaw.toLowerCase())

      toImport.push({
        code: woCode || undefined,
        product_id: mat.id,
        product_code: mat.mainCode || mat.code,
        product_name: mat.name,
        quantity: qtyVal,
        production_mode: productionMode,
        priority,
        planned_start_date: plannedStart,
        planned_end_date: plannedEnd,
        remarks,
        allow_operation_jump,
        workshop_id: workshopId,
      })
    })

    if (errors.length > 0) {
      getAntdModal().warning({
        title: t('app.kuaizhizao.workOrder.modalImportValidating'),
        width: 600,
        content: (
          <div>
            <p>以下行存在错误，请修正后重新导入：</p>
            <List size="small" dataSource={errors} renderItem={(item) => (
              <List.Item><Typography.Text type="danger">第 {item.row} 行：{item.message}</Typography.Text></List.Item>
            )} />
          </div>
        ),
      })
      return
    }

    if (toImport.length === 0) {
      messageApi.warning('没有可导入的数据')
      return
    }

    try {
      const result = await importInChunksViaPerItemCreate({
        items: toImport,
        createOne: async (item, _index) => workOrderApi.create(item),
        title: t('app.kuaizhizao.workOrder.modalImporting'),
        chunkSize: 100,
        concurrency: 4,
      })

      if (result.failureCount > 0) {
        getAntdModal().warning({
          title: t('app.kuaizhizao.workOrder.modalImportPartialFail'),
          width: 600,
          content: (
            <div>
              <p><strong>导入结果：成功 {result.successCount} 条，失败 {result.failureCount} 条</strong></p>
              {result.errors.length > 0 && (
                <List size="small" dataSource={result.errors} renderItem={(e) => (
                  <List.Item><Typography.Text type="danger">第 {e.row} 行：{e.error}</Typography.Text></List.Item>
                )} />
              )}
            </div>
          ),
        })
      } else {
        messageApi.success(`成功导入 ${result.successCount} 条工单`)
      }
      if (result.successCount > 0) {
        invalidateStatistics()
        actionRef.current?.reload()
      }
    } catch (error: any) {
      messageApi.error(error?.message || '导入失败')
    }
  }

  const handleDelete = async (keys: React.Key[]) => {
    const workOrderIds = resolveWorkOrderIdsFromListRowKeys(keys, workOrderRowByKeyRef.current)
    if (workOrderIds.length === 0) {
      messageApi.warning('未找到可删除的工单')
      return
    }
    try {
      await Promise.all(workOrderIds.map((id) => workOrderApi.delete(String(id))))
      messageApi.success('删除成功')
      setSelectedRowKeys([])
      invalidateStatistics()
      actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '删除失败')
    }
  }

  /**
   * 处理提交表单（创建/更新）
   */
  const handleSubmit = async (values: any): Promise<void> => {
    const shouldCommit = commitAfterSaveRef.current
    commitAfterSaveRef.current = false
    const shouldSaveAndAudit = saveAndAuditAfterSaveRef.current
    saveAndAuditAfterSaveRef.current = false
    try {
      const { customData, standardValues } = extractWorkOrderFormValues(values)
      Object.keys(values).forEach((key) => {
        if (key.startsWith('custom_')) delete values[key]
      })
      Object.assign(values, standardValues)

      if (!isEdit && createWorkOrderMode === 'peer_group') {
        const items = (values.group_items || []).filter(
          (row: { product_id?: number }) => row?.product_id != null
        )
        if (items.length < 2) {
          messageApi.error('平级组工单至少需要 2 条有效明细')
          throw new Error('平级组工单至少需要 2 条有效明细')
        }
        const result = await workOrderApi.createPeerGroup({
          group_name: values.group_name,
          production_mode: values.sales_order_id ? 'MTO' : values.production_mode || 'MTS',
          sales_order_id: values.sales_order_id,
          planned_start_date: toApiDateTimeString(values.planned_start_date),
          planned_end_date: toApiDateTimeString(values.planned_end_date),
          items: items.map(
            (row: {
              product_id: number
              quantity: number
              priority?: string
              process_route_id?: number
              allow_operation_jump?: boolean
              over_report_mode?: string
              over_report_value?: number
            }) => ({
              product_id: Number(row.product_id),
              quantity: Number(row.quantity),
              priority: row.priority || 'normal',
              process_route_id:
                row.process_route_id != null ? Number(row.process_route_id) : undefined,
              allow_operation_jump: row.allow_operation_jump,
              over_report_mode: row.over_report_mode || 'none',
              over_report_value: Number(row.over_report_value ?? 0) || 0,
            })
          ),
        })
        messageApi.success(`已创建平级组工单：${result.group_code}`)
        setModalVisible(false)
        setCreateWorkOrderMode('normal')
        invalidateStatistics()
        actionRef.current?.reload()
        return
      }

      // 处理附件
      values.attachments = normalizeWorkOrderAttachmentsForSave(values.attachments)

      values.planned_start_date = toApiDateTimeString(values.planned_start_date)
      values.planned_end_date = toApiDateTimeString(values.planned_end_date)
      if (values.required_date != null) {
        values.required_date = toApiDateTimeString(values.required_date)
      }
      if (!values.planned_start_date || !values.planned_end_date) {
        messageApi.error(t('app.kuaizhizao.workOrder.formPlannedStartRequired'))
        throw new Error('计划开始/结束时间必填')
      }

      // 物料来源验证（核心功能，新增）
      if (values.product_id && selectedMaterialSourceInfo) {
        if (selectedMaterialSourceInfo.canCreateWorkOrder === false) {
          messageApi.error(t('app.kuaizhizao.workOrder.validationMaterialSourceNotAllowed'))
          throw new Error('物料来源类型不允许创建工单')
        }
      }

      // 工单编号由CodeField组件自动处理，无需额外逻辑

      // 确保生产模式：如果选择了销售订单，自动设置为MTO，否则为MTS
      if (values.sales_order_id) {
        values.production_mode = 'MTO'
      } else {
        values.production_mode = values.production_mode || 'MTS'
      }

      const quantityContext =
        formProductMaterial ??
        (currentWorkOrder
          ? {
              unit_to_base_factor: currentWorkOrder.unit_to_base_factor ?? currentWorkOrder.unitToBaseFactor,
              product_unit: currentWorkOrder.product_unit ?? currentWorkOrder.productUnit,
              base_unit: currentWorkOrder.base_unit ?? currentWorkOrder.baseUnit,
            }
          : null)
      if (values.quantity != null && quantityContext) {
        if (formProductMaterial) {
          const qty = Number(values.quantity)
          values.quantity = Number.isFinite(qty) ? qty : values.quantity
        } else {
          values.quantity = convertProductionInputToBaseQty(Number(values.quantity), quantityContext)
        }
      }

      if (bomFormLines.length > 0 && createWorkOrderMode === 'normal') {
        values.bom_lines = bomFormLines
          .filter((line) => line.material_id != null)
          .map((line, idx) => ({
            material_id: Number(line.material_id),
            material_code: line.material_code,
            material_name: line.material_name,
            material_spec: line.material_spec,
            warehouse_id: line.warehouse_id,
            warehouse_name: line.warehouse_name,
            unit: line.unit,
            required_quantity: line.required_quantity,
            batch_no: line.batch_no,
            bom_version: line.bom_version,
            line_remarks: line.line_remarks,
            sequence: idx + 1,
          }))
      }

      // 处理工序设置
      const opsPayload = buildOperationsForCreatePayload(
        values,
        selectedOperations as Array<Record<string, unknown>>,
        operationList,
      )
      if (opsPayload) {
        values.operations = opsPayload
      } else {
        delete values.operations
      }

      // 如果选择了产品，需要转换为产品编号和名称（按需缓存 / formProductMaterial）
      if (values.product_id && !isEdit) {
        const selectedProduct =
          productList.find((product) => Number(product.id) === Number(values.product_id)) ??
          (formProductMaterial && Number(formProductMaterial.id) === Number(values.product_id)
            ? formProductMaterial
            : null)
        if (selectedProduct) {
          values.product_code =
            (selectedProduct as any).mainCode ||
            (selectedProduct as any).main_code ||
            (selectedProduct as any).code
          values.product_name = (selectedProduct as any).name
        }
      }

      // 配置件：解析 variant_attributes（表单可能为 JSON 字符串）
      if (values.variant_attributes != null) {
        const va = values.variant_attributes
        if (typeof va === 'string') {
          try {
            values.variant_attributes = va.trim() ? JSON.parse(va) : undefined
          } catch {
            values.variant_attributes = undefined
          }
        }
        if (values.variant_attributes && Object.keys(values.variant_attributes).length === 0) {
          values.variant_attributes = undefined
        }
      }
      // 编辑时属性字段不展示，保留原有值
      if (isEdit && currentWorkOrder?.id && values.variant_attributes == null && (currentWorkOrder as any).variant_attributes != null) {
        values.variant_attributes = (currentWorkOrder as any).variant_attributes
      }

      if (isEdit && isWorkOrderPlannedDatesLocked(currentWorkOrder?.status)) {
        delete values.planned_start_date
        delete values.planned_end_date
      }

      if (isEdit && currentWorkOrder?.id) {
        for (const key of [
          'planned_batch_no',
          'confirmed_batch_no',
          'planned_serial_no',
          'confirmed_serial_no',
        ] as const) {
          if (key in values) {
            const trimmed = String(values[key] ?? '').trim()
            if (trimmed) values[key] = trimmed
            else delete values[key]
          }
        }
        await workOrderApi.update(currentWorkOrder.id.toString(), values)
        // 编辑保存必须以当前清单为准同步工序（含删除）；换路线后不得携带旧工单工序行 id，避免误匹配残留
        const submittedRouteId =
          values.process_route_id != null ? Number(values.process_route_id) : null
        const routeChangedOnEdit =
          editInitialProcessRouteIdRef.current != null &&
          submittedRouteId != null &&
          submittedRouteId !== Number(editInitialProcessRouteIdRef.current)
        const opsSource = routeChangedOnEdit
          ? selectedOperations.map(({ id: _woOpId, ...op }) => op)
          : selectedOperations
        const headerOrm = String(values.over_report_mode ?? 'none').trim() || 'none'
        const headerOrv = Number(values.over_report_value ?? 0) || 0
        const headerOverReportChanged =
          String(currentWorkOrder?.over_report_mode ?? 'none') !== headerOrm ||
          Number(currentWorkOrder?.over_report_value ?? 0) !== headerOrv
        const opsPayload = opsSource.map((op: any, i: number) => {
          const opReported =
            Boolean(op.has_reporting) ||
            Number(op.completed_quantity ?? op.completedQuantity ?? 0) > 0
          // 已报工：保留行快照。未报工且头超报有变更：跟头（含改为 none，避免清单 merge 又灌回档案）。
          // 未报工且头未改：不传超报字段，保留开单落好的档案/行快照。
          const overReportFields = opReported
            ? {
                over_report_mode: String(op.over_report_mode ?? 'none'),
                over_report_value: Number(op.over_report_value ?? 0) || 0,
              }
            : headerOverReportChanged
              ? { over_report_mode: headerOrm, over_report_value: headerOrv }
              : {}
          return {
            ...(routeChangedOnEdit || op.id == null ? {} : { id: Number(op.id) }),
            operation_id: op.operation_id,
            operation_code: op.operation_code,
            operation_name: op.operation_name,
            sequence: i + 1,
            workshop_id: op.workshop_id,
            workshop_name: op.workshop_name,
            work_center_id: op.work_center_id,
            work_center_name: op.work_center_name,
            // 工序计划时刻由后端按工单头计划起止窗口继承；勿回写打开表单时的旧系统排程时间
            standard_time: op.standard_time,
            setup_time: op.setup_time,
            piece_rate: op.piece_rate,
            work_requirement: op.work_requirement,
            remarks: op.remarks,
            reporting_type: op.reporting_type ?? 'quantity',
            allow_jump: Boolean(
              values.allow_operation_jump ?? currentWorkOrder?.allow_operation_jump,
            ),
            is_node_operation: false,
            ...overReportFields,
            ...workOrderOperationAssignmentPayload(op),
          }
        })
        await workOrderApi.updateOperations(currentWorkOrder.id.toString(), {
          operations: opsPayload,
        })
        if (submittedRouteId != null) {
          editInitialProcessRouteIdRef.current = submittedRouteId
        }
        // 超报等头字段变更后写穿工序展开缓存，避免可报/剩余物料仍用旧 maxReportable
        const editedWoId = Number(currentWorkOrder.id)
        if (Number.isFinite(editedWoId) && editedWoId > 0) {
          const sourceId =
            getWorkOrderOperationSourceId(currentWorkOrder) ?? editedWoId
          try {
            const bundle = await syncWorkOrderRowExpand(
              queryClient,
              editedWoId,
              sourceId,
              expandedWorkOrderDetailMap[editedWoId]?.manufacturing_mode ||
                (currentWorkOrder as any).manufacturing_mode ||
                'fabrication',
            )
            applyWorkOrderExpandBundle(editedWoId, bundle, currentWorkOrder)
            if (workOrderDetail?.id === editedWoId) {
              setWorkOrderOperations(bundle.operations || [])
            }
          } catch (syncErr) {
            console.warn('编辑后刷新工序可报缓存失败', syncErr)
          }
          const orPatch = {
            over_report_mode: values.over_report_mode,
            over_report_value: values.over_report_value,
          }
          setCurrentWorkOrder((prev) =>
            prev && Number(prev.id) === editedWoId ? { ...prev, ...orPatch } : prev,
          )
          setWorkOrderDetail((prev) =>
            prev && Number(prev.id) === editedWoId ? { ...prev, ...orPatch } : prev,
          )
        }
        if (currentWorkOrder.id != null) {
          await saveWorkOrderCustomFieldValues(currentWorkOrder.id, customData)
        }
        if (shouldSaveAndAudit && currentWorkOrder.id != null) {
          try {
            const { completed } = await runWorkOrderSaveAndAudit(Number(currentWorkOrder.id))
            if (!completed) {
              return
            }
          } catch {
            return
          }
        } else if (shouldCommit && currentWorkOrder.id != null) {
          await workOrderApi.commit(Number(currentWorkOrder.id))
          messageApi.success(t('app.kuaizhizao.workOrder.committed'))
        } else {
          messageApi.success('工单更新成功')
        }
      } else {
        if (!values.enable_production_tracking) {
          delete values.enable_production_tracking
          delete values.tracking_assign_mode
          delete values.batch_rule_id
          delete values.serial_rule_id
          delete values.planned_batch_no
          delete values.planned_serial_nos
        } else {
          const assignMode = values.tracking_assign_mode as string | undefined
          if (assignMode === 'batch') {
            delete values.planned_serial_nos
            delete values.serial_rule_id
          } else if (assignMode === 'serial') {
            delete values.planned_batch_no
            delete values.batch_rule_id
          }
          if (values.serial_entry_mode === 'manual') {
            delete values.serial_rule_id
          }
        }
        delete values.serial_entry_mode
        if (Array.isArray(values.planned_serial_nos)) {
          values.planned_serial_nos = values.planned_serial_nos
            .map((s: string) => String(s).trim())
            .filter(Boolean)
          if (!values.planned_serial_nos.length) {
            delete values.planned_serial_nos
          }
        }
        const created = await workOrderApi.create(values)
        const childHint =
          created?.serial_split_child_count && created.serial_split_child_count > 0
            ? `，已按序列号拆分为 ${created.serial_split_child_count} 张子工单`
            : ''
        if (created?.id != null) {
          await saveWorkOrderCustomFieldValues(created.id, customData)
        }
        if (shouldSaveAndAudit) {
          if (created?.id == null) {
            messageApi.error(t('common.operationFailed'))
            return
          }
          try {
            const { completed } = await runWorkOrderSaveAndAudit(Number(created.id))
            if (!completed) {
              setIsEdit(true)
              setCurrentWorkOrder(created)
              actionRef.current?.reload()
              return
            }
          } catch {
            setIsEdit(true)
            setCurrentWorkOrder(created)
            actionRef.current?.reload()
            return
          }
        } else if (shouldCommit) {
          if (created?.id == null) {
            messageApi.error(t('common.operationFailed'))
            return
          }
          try {
            await workOrderApi.commit(Number(created.id))
          } catch (error: unknown) {
            setIsEdit(true)
            setCurrentWorkOrder(created)
            messageApi.error(getApiErrorMessage(error, t('common.operationFailed')))
            actionRef.current?.reload()
            return
          }
          messageApi.success(t('app.kuaizhizao.workOrder.committed'))
        } else {
          messageApi.success(`工单创建成功！系统已自动匹配工艺路线并生成工序单${childHint}`)
        }
        if (created?.id != null) {
          const linked = await completeDeliveryNodeDocumentLinkIfPending({
            docType: 'work_order',
            docId: Number(created.id),
            docCode: String(created.code ?? created.work_order_code ?? created.id),
            title: created.product_name ?? null,
            navigate,
            message: messageApi,
            t,
          })
          if (linked) {
            if (isFormPage) leaveWorkOrderFormPage()
            else setModalVisible(false)
            resetWorkOrderFormFieldValues()
            invalidateStatistics()
            actionRef.current?.reload()
            return
          }
        }
      }
      if (isFormPage) leaveWorkOrderFormPage()
      else setModalVisible(false)
      resetWorkOrderFormFieldValues()
      invalidateStatistics(); actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(getApiErrorMessage(error, t('common.operationFailed')))
      throw error
    }
  }

  // 批量下达相关状态
  const [batchReleaseModalVisible, setBatchReleaseModalVisible] = useState(false)
  const [batchReleaseCheckResults, setBatchReleaseCheckResults] = useState<any[]>([])
  const [batchReleaseLoading, setBatchReleaseLoading] = useState(false)

  /**
   * 处理批量下达工单（核心功能，新增）
   */
  const handleBatchRelease = async () => {
    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('请至少选择一个工单')
      return
    }

    setBatchReleaseLoading(true)
    setBatchReleaseModalVisible(true)

    try {
      const workOrders = await Promise.all(
        selectedWorkOrderIds.map((id) => workOrderApi.get(String(id)))
      )

      // 执行智能检查
      const checkResults = await Promise.all(
        workOrders.map(async wo => {
          const checks: any = {
            workOrder: wo,
            passed: true,
            errors: [],
            warnings: [],
          }

          // 检查1：冻结工单检查
          if (wo.is_frozen) {
            checks.passed = false
            checks.errors.push('工单已冻结，不能下达')
          }

          // 检查2：状态检查（只能下达草稿或已排产的工单）
          if (wo.status !== 'draft' && wo.status !== 'released') {
            checks.passed = false
            checks.errors.push(`工单状态为"${wo.status}"，不能下达`)
          }

          if (wo.capabilities?.release?.allowed !== true) {
            checks.passed = false
            checks.errors.push(t('app.kuaizhizao.workOrder.batchRelease.auditOrStatusBlocked'))
          }

          // 检查3：齐套料检查（调用后端API）
          try {
            const materialCheck = await workOrderApi.checkShortage(String(wo.id));
            if (materialCheck && !materialCheck.available && materialCheck.missing_materials?.length) {
              const names = materialCheck.missing_materials.map((m: any) => `${m.material_code}(${m.material_name})`).join(', ');
              checks.warnings.push(`物料不齐套：${names}`);
            }
          } catch {
            // 忽略检查失败，不阻塞下达
          }

          // 检查4：交期风险评估（后端暂无独立API，由 detect-delay 在异常模块处理）
          if (wo.planned_end_date && wo.due_date) {
            const endDate = new Date(wo.planned_end_date);
            const dueDate = new Date(wo.due_date);
            if (endDate > dueDate) {
              const delayDays = Math.ceil((endDate.getTime() - dueDate.getTime()) / (24 * 3600 * 1000));
              checks.warnings.push(`交期风险：计划结束晚于交货期约${delayDays}天`);
            }
          }

          // 检查5：工作中心能力检查（后端待实现，暂跳过）

          // 检查6：计划时间检查（优化，新增）
          if (wo.planned_start_date && wo.planned_end_date) {
            const startDate = new Date(wo.planned_start_date)
            const endDate = new Date(wo.planned_end_date)
            const now = new Date()

            if (startDate > now) {
              checks.warnings.push(`计划开始时间在未来：${wo.planned_start_date}`)
            }

            if (endDate < now) {
              checks.errors.push(`计划结束时间已过期：${wo.planned_end_date}`)
              checks.passed = false
            }

            if (startDate > endDate) {
              checks.errors.push('计划开始时间晚于结束时间')
              checks.passed = false
            }
          }

          // 检查7：数量检查（优化，新增）
          if (!wo.quantity || wo.quantity <= 0) {
            checks.errors.push('工单数量无效或为0')
            checks.passed = false
          }

          return checks
        })
      )

      setBatchReleaseCheckResults(checkResults)
    } catch (error: any) {
      messageApi.error(error.message || '批量检查失败')
    } finally {
      setBatchReleaseLoading(false)
    }
  }

  /**
   * 处理提交批量下达
   */
  const executeSubmitBatchRelease = async (ignoreErrors: boolean = false) => {
    const idsToRelease = ignoreErrors
      ? selectedWorkOrderIds
      : batchReleaseCheckResults
          .filter((result) => result.passed)
          .map((result) => result.workOrder.id);

    if (idsToRelease.length === 0) {
      messageApi.warning('没有可下达的工单');
      return;
    }

    try {
      await Promise.all(
        idsToRelease.map((id) =>
          workOrderApi.release(id.toString(), { ignoreShortage: ignoreErrors }),
        ),
      );
      messageApi.success(`已批量下达 ${idsToRelease.length} 个工单`);
      setBatchReleaseModalVisible(false);
      setSelectedRowKeys([]);
      setBatchReleaseCheckResults([]);
      invalidateStatistics();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || '批量下达失败');
    }
  };

  const handleSubmitBatchRelease = async (ignoreErrors: boolean = false) => {
    try {
      const idsToRelease = ignoreErrors
        ? selectedWorkOrderIds
        : batchReleaseCheckResults
            .filter((result) => result.passed)
            .map((result) => result.workOrder.id);

      if (idsToRelease.length === 0) {
        messageApi.warning('没有可下达的工单');
        return;
      }

      getAntdModal().confirm({
        title: t('app.kuaizhizao.workOrder.modalConfirmBatchRelease'),
        content: `确定要${ignoreErrors ? '强制' : ''}下达 ${idsToRelease.length} 个工单吗？${ignoreErrors ? '（将忽略所有错误和警告）' : ''}`,
        onOk: () => executeSubmitBatchRelease(ignoreErrors),
      });
    } catch (error: any) {
      messageApi.error(error.message || '批量下达失败');
    }
  };

  /** 齐套自动下达 (Phase 2) */
  const executeSmartReleaseKitted = async () => {
    try {
          const res = await productionControlApi.releaseKitted([]);
          messageApi.success(`齐套下达成功：共下达 ${res.count} 个工单`);
          invalidateStatistics();
    actionRef.current?.reload();
        } catch (error: any) {
          messageApi.error(error.message || '齐套下达失败');
        }
  };

  const handleSmartReleaseKitted = async () => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.actionSmartRelease'),
      content: '系统将自动扫描所有未下达的工单，并将其中 100% 齐套的工单批量下达。是否确认？',
      onOk: () => executeSmartReleaseKitted(),
    });
  };

  /** 紧急插单模拟 (Phase 4) */
  const handleUrgentOrderSimulation = async (values: any) => {
    setSimulationLoading(true);
    setSimulationParams(values);
    try {
      const res = await productionControlApi.simulateImpact({
        ...values,
        planned_start_date: values.planned_range[0].format('YYYY-MM-DD HH:mm:ss'),
        planned_end_date: values.planned_range[1].format('YYYY-MM-DD HH:mm:ss'),
      });
      setSimulationResult(res);
    } catch (error: any) {
      messageApi.error(error.message || '模拟分析失败');
    } finally {
      setSimulationLoading(false);
    }
  };

  /**
   * 处理下达工单：缺料时提示，确认后可继续下达
   */
  const handleRelease = async (record: WorkOrder) => {
    if (!record.id) return
    const releaseBlocked =
      record.capabilities?.release?.allowed !== true &&
      !isWorkOrderPendingReleaseDisplay(record)
    if (releaseBlocked) {
      messageApi.warning(t('app.kuaizhizao.workOrder.batchRelease.auditOrStatusBlocked'))
      return
    }
    const doRelease = async (ignoreShortage: boolean) => {
      await workOrderApi.release(record.id!.toString(), { ignoreShortage })
      messageApi.success(t('app.kuaizhizao.workOrder.msgReleaseSuccess'))
      invalidateStatistics()
      await reloadWorkOrderListPreservingScroll(actionRef)
    }
    try {
      let shortageLines: string[] = []
      let missingCount = 0
      try {
        const materialCheck = await workOrderApi.checkShortage(String(record.id))
        const missing = materialCheck.missing_materials || []
        if (!materialCheck.available && missing.length) {
          missingCount = missing.length
          shortageLines = missing.slice(0, 5).map((m) => {
            const need = m.required != null ? String(m.required) : '-'
            const avail = m.available != null ? String(m.available) : '-'
            return `${m.material_code || ''} ${m.material_name || ''}（需 ${need} / 有 ${avail}）`.trim()
          })
        }
      } catch {
        const rate = Number((record as any).readiness_rate)
        if (Number.isFinite(rate) && rate < 100) {
          shortageLines = [
            t('app.kuaizhizao.workOrder.releaseShortageRateOnly', { rate: rate.toFixed(0) }),
          ]
        }
      }

      if (shortageLines.length > 0) {
        getAntdModal().confirm({
          title: t('app.kuaizhizao.workOrder.modalConfirmReleaseShortage'),
          content: (
            <div>
              <p style={{ marginBottom: 8 }}>
                {t('app.kuaizhizao.workOrder.releaseShortageHint', {
                  code: record.code || '',
                })}
              </p>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {shortageLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {missingCount > 5 ? (
                <p style={{ marginTop: 8, marginBottom: 0 }}>
                  {t('app.kuaizhizao.workOrder.releaseShortageMore', { count: missingCount })}
                </p>
              ) : null}
            </div>
          ),
          okText: t('app.kuaizhizao.workOrder.actionContinueRelease'),
          cancelText: t('common.cancel'),
          onOk: async () => {
            try {
              await doRelease(true)
            } catch (error: any) {
              messageApi.error(
                error?.response?.data?.detail ||
                  error?.message ||
                  t('app.kuaizhizao.workOrder.msgReleaseFailed'),
              )
              throw error
            }
          },
        })
        return
      }

      await doRelease(false)
    } catch (error: any) {
      messageApi.error(
        error?.response?.data?.detail ||
          error?.message ||
          t('app.kuaizhizao.workOrder.msgReleaseFailed'),
      )
    }
  }

  /**
   * 处理撤回工单
   */
  const executeRevoke = async (record: WorkOrder) => {
    try {
          await workOrderApi.revoke(record.id!.toString())
          messageApi.success(t('app.kuaizhizao.workOrder.msgRevokeSuccess'))
          invalidateStatistics(); actionRef.current?.reload()
        } catch (error: any) {
          messageApi.error(error.message || t('app.kuaizhizao.workOrder.msgRevokeFailed'))
        }
  };

  const handleRevoke = async (record: WorkOrder) => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.modalConfirmRevoke'),
      content: t('app.kuaizhizao.workOrder.modalRevokeContent', { code: record.code }),
      onOk: () => executeRevoke(record),
    });
  };

  /**
   * 撤回指定结束
   */
  const executeWithdrawManualComplete = async (record: WorkOrder) => {
    try {
          await workOrderApi.withdrawManualComplete(record.id!.toString())
          messageApi.success(t('app.kuaizhizao.workOrder.msgWithdrawManualCompleteSuccess'))
          invalidateStatistics(); actionRef.current?.reload()
        } catch (error: any) {
          messageApi.error(error.message || t('app.kuaizhizao.workOrder.msgWithdrawManualCompleteFailed'))
        }
  };

  const handleWithdrawManualComplete = async (record: WorkOrder) => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.modalConfirmWithdrawManualComplete'),
      content: t('app.kuaizhizao.workOrder.modalWithdrawManualCompleteContent', { code: record.code }),
      onOk: () => executeWithdrawManualComplete(record),
    });
  };

  /**
   * 处理指定结束工单
   */
  const executeComplete = async (record: WorkOrder) => {
    try {
          await workOrderApi.complete(record.id!.toString())
          messageApi.success('工单已指定结束')
          invalidateStatistics(); actionRef.current?.reload()
        } catch (error: any) {
          messageApi.error(error.message || '指定结束失败')
        }
  };

  const handleComplete = async (record: WorkOrder) => {
    const needsTracking =
      record.tracking_mode && record.tracking_mode !== 'none' && record.status !== 'split';
    if (needsTracking) {
      try {
        const detail = await workOrderApi.get(record.id!.toString());
        setCompleteTrackingWorkOrder(detail);
        setCompleteTrackingModalOpen(true);
      } catch (error: any) {
        messageApi.error(error.message || '获取工单详情失败');
      }
      return;
    }
    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.modalConfirmComplete'),
      content: t('app.kuaizhizao.workOrder.modalCompleteContent', { code: record.code }),
      onOk: () => executeComplete(record),
    });
  };

  const handleConfirmCompleteTracking = async (values: WorkOrderTrackingConfirmValues) => {
    if (!completeTrackingWorkOrder?.id) return
    setCompleteTrackingLoading(true)
    try {
      await workOrderApi.complete(completeTrackingWorkOrder.id.toString(), {
        confirmed_batch_no: values.confirmed_batch_no?.trim() || undefined,
        confirmed_serial_no: values.confirmed_serial_no?.trim() || undefined,
      })
      messageApi.success('工单已指定结束')
      setCompleteTrackingModalOpen(false)
      setCompleteTrackingWorkOrder(null)
      invalidateStatistics()
      actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '指定结束失败')
    } finally {
      setCompleteTrackingLoading(false)
    }
  }

  /**
   * 处理创建返工单
   */
  const refreshReworkablePreview = useCallback(
    async (workOrderId: number, startWorkOrderOperationId?: number) => {
      const preview = await reworkOrderApi.previewFromWorkOrder(String(workOrderId), {
        start_work_order_operation_id: startWorkOrderOperationId,
      })
      setReworkableQuantity(Number(preview.reworkable_quantity) || 0)
    },
    [],
  )

  const handleCreateRework = async (record: WorkOrder) => {
    try {
      const detail = await workOrderApi.get(record.id!.toString())
      const operations = await workOrderApi.getOperations(record.id!.toString())
      setReworkModalOperations(operations || [])

      const defaultStartOp = (operations || []).find(
        (op: any) => getOperationQualityMetrics(op).unqualified > 0,
      )
      const defaultStartOpId =
        defaultStartOp?.id != null ? Number(defaultStartOp.id) : undefined
      setReworkDefaultStartOpId(defaultStartOpId)
      await refreshReworkablePreview(record.id!, defaultStartOpId)

      setCurrentWorkOrderForRework(detail)
      setReworkModalVisible(true)
    } catch (error) {
      messageApi.error('获取工单详情失败')
    }
  }

  /**
   * 处理提交返工单表单
   */
  const handleSubmitRework = async (values: any): Promise<void> => {
    setReworkSubmitLoading(true)
    try {
      if (!currentWorkOrderForRework?.id) {
        throw new Error('原工单信息不存在')
      }

      const qty = Number(values.quantity)
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('返工数量必须大于 0')
      }
      if (qty > reworkableQuantity) {
        throw new Error(`返工数量不能超过可返工数量（${reworkableQuantity}）`)
      }

      const submitData = {
        rework_reason: values.rework_reason,
        rework_type: values.rework_type,
        business_type: values.business_type || 'simple_exec',
        product_line_code: values.product_line_code || undefined,
        routing_mode: values.routing_mode || 'DYNAMIC',
        verification_required: Boolean(values.verification_required),
        quantity: qty,
        route_id: values.route_id || undefined,
        work_center_id:
          values.work_center_id || currentWorkOrderForRework.work_center_id || undefined,
        start_work_order_operation_id: values.start_work_order_operation_id || undefined,
        predefined_operation_ids: values.predefined_operation_ids || undefined,
        planned_start_date: toApiDateTimeString(values.planned_start_date),
        planned_end_date: toApiDateTimeString(values.planned_end_date),
        remarks: values.remarks || undefined,
      }
      await reworkOrderApi.createFromWorkOrder(currentWorkOrderForRework.id.toString(), submitData)
      messageApi.success('返工单创建成功')
      setReworkModalVisible(false)
      setCurrentWorkOrderForRework(null)
      setReworkModalOperations([])
      setReworkableQuantity(0)
      setReworkDefaultStartOpId(undefined)
      actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '创建返工单失败')
      throw error
    } finally {
      setReworkSubmitLoading(false)
    }
  }

  /**
   * 处理创建工序委外
   */
  const resetOutsourcePreview = useCallback(() => {
    setOutsourcePreviewOpen(false)
    setOutsourcePreviewData(null)
    setOutsourcePreviewSelectedOpIds([])
  }, [])

  const handleOutsourcePreviewConfirm = useCallback(() => {
    if (!outsourcePreviewData || outsourcePreviewData.has_blocking_issues) return
    const rowById = new Map(
      (outsourcePreviewData.items || []).map((row) => [Number(row.item_id), row]),
    )
    const selectedId = outsourcePreviewSelectedOpIds.find((id) => {
      const row = rowById.get(id)
      return row && Number(row.max_push_quantity ?? 0) > 0
    })
    if (!selectedId) {
      messageApi.warning(t('app.kuaizhizao.outsourceOrder.pullSelectOperationFirst'))
      return
    }
    const row = rowById.get(selectedId)
    const maxQty = Number(
      row?.max_push_quantity ?? outsourceOptionsByOpId[selectedId]?.outsourceable_quantity ?? 0,
    )
    resetOutsourcePreview()
    setOutsourceLockedOperationId(selectedId)
    setOutsourceLockedMaxQty(maxQty)
    setOutsourceModalVisible(true)
  }, [
    messageApi,
    outsourceOptionsByOpId,
    outsourcePreviewData,
    outsourcePreviewSelectedOpIds,
    resetOutsourcePreview,
    t,
  ])

  useEffect(() => {
    if (!outsourceModalVisible || !outsourceLockedOperationId) return
    outsourceFormRef.current?.setFieldsValue({
      work_order_operation_id: outsourceLockedOperationId,
      outsource_quantity: undefined,
    })
  }, [outsourceModalVisible, outsourceLockedOperationId])

  const handleCreateOutsource = async (record: WorkOrder) => {
    try {
      const detail = await workOrderApi.get(record.id!.toString())

      // 加载供应商列表
      try {
        const suppliers = await loadSupplierFormReferenceList(KUAIZHIZAO_DOC_HOST.workOrder)
        setSupplierList(suppliers || [])
      } catch (error) {
        console.error('加载供应商列表失败:', error)
        setSupplierList([])
      }

      const [operations, outsourceOptions] = await Promise.all([
        workOrderApi.getOperations(record.id!.toString()),
        outsourceOrderApi.getOutsourceOptions(record.id!.toString()),
      ])
      setCurrentWorkOrderForOutsource(detail)
      setWorkOrderOperations(operations)
      const options = Array.isArray(outsourceOptions) ? outsourceOptions : []
      setOutsourceOptionsList(options)
      const optionMap: Record<number, { outsourceable_quantity: number }> = {}
      for (const opt of options) {
        if (opt?.work_order_operation_id != null) {
          optionMap[Number(opt.work_order_operation_id)] = {
            outsourceable_quantity: Number(opt.outsourceable_quantity ?? 0),
          }
        }
      }
      setOutsourceOptionsByOpId(optionMap)
      setOutsourceLockedOperationId(null)
      setOutsourceLockedMaxQty(0)
      outsourceFormRef.current?.resetFields()

      const preview = mapOutsourceOptionsToPullPreview(String(detail.code ?? ''), options, t)
      setOutsourcePreviewData(preview)
      setOutsourcePreviewSelectedOpIds(
        (preview.items || [])
          .filter((row) => Number(row.max_push_quantity ?? 0) > 0)
          .map((row) => Number(row.item_id)),
      )
      setOutsourcePreviewOpen(true)
    } catch (error) {
      messageApi.error('获取工单详情失败')
    }
  }

  const resetToolbarPushPreview = useCallback(() => {
    setToolbarPushPreviewOpen(false)
    setToolbarPushPreviewKind(null)
    setToolbarPushPreviewWorkOrderId(null)
    setToolbarPushPreviewData(null)
    toolbarPushReturnRawRef.current = null
    setToolbarPushReturnPickingId(null)
    setToolbarPushConfirming(false)
    setToolbarPushFqcQuantity(0)
  }, [])

  const mapWorkOrderInboundPreview = useCallback(
    (preview: {
      work_order_code?: string
      lines?: Array<{
        material_id?: number
        material_code?: string
        material_name?: string
        source_doc_quantity?: number
        source_received_quantity?: number
        source_pending_quantity?: number
      }>
      message?: string
    }): PushPreviewResponse => {
      const items = (preview.lines ?? []).map((line) => ({
        item_id: Number(line.material_id),
        material_code: String(line.material_code ?? ''),
        material_name: String(line.material_name ?? ''),
        quantity: Number(line.source_doc_quantity ?? 0),
        pushed_quantity: Number(line.source_received_quantity ?? 0),
        max_push_quantity: Number(line.source_pending_quantity ?? 0),
      }))
      const pushableCount = items.filter((row) => Number(row.max_push_quantity ?? 0) > 0).length
      let blockingReason: string | null = null
      if (!items.length || pushableCount === 0) {
        blockingReason = preview.message || t('app.kuaizhizao.warehouseInbound.pull.workOrder.previewNoLines')
      }
      return {
        target_type: 'finished_goods_receipt',
        summary: t('app.kuaizhizao.warehouseInbound.pull.workOrder.previewSummary', {
          code: preview.work_order_code ?? '',
          pushable: pushableCount,
          total: items.length,
        }),
        items,
        tip: t('app.kuaizhizao.warehouseInbound.pull.workOrder.previewTip'),
        has_blocking_issues: !!blockingReason,
        blocking_reason: blockingReason,
      }
    },
    [t],
  )

  const openToolbarPushPreview = useCallback(
    async (kind: WorkOrderToolbarPushKind, record: WorkOrder) => {
      if (!record.id) return
      if (kind === 'production_picking') return
      setToolbarPushPreviewOpen(true)
      setToolbarPushPreviewLoading(true)
      setToolbarPushPreviewKind(kind)
      setToolbarPushPreviewWorkOrderId(record.id)
      setToolbarPushPreviewData(null)
      setToolbarPushFqcQuantity(0)
      toolbarPushReturnRawRef.current = null
      setToolbarPushReturnPickingId(null)
      try {
        if (kind === 'finished_goods_inspection') {
          const res = await qualityApi.finishedGoodsInspection.previewPullFromWorkOrder(String(record.id))
          setToolbarPushPreviewData(res as PushPreviewResponse)
          const line = (res as PushPreviewResponse).items?.[0]
          const defaultQty = Number(line?.max_push_quantity ?? 0)
          setToolbarPushFqcQuantity(Number.isFinite(defaultQty) && defaultQty > 0 ? defaultQty : 0)
        } else if (kind === 'finished_goods_inbound') {
          const res = await warehouseApi.finishedGoodsReceipt.previewFromWorkOrder(record.id)
          setToolbarPushPreviewData(mapWorkOrderInboundPreview(res as Parameters<typeof mapWorkOrderInboundPreview>[0]))
        } else {
          const res = await warehouseApi.productionReturn.previewFromWorkOrder(record.id)
          const raw = res as {
            work_order_code?: string
            message?: string
            pickings?: Array<{
              picking_id: number
              picking_code?: string
              lines?: Array<{
                picking_item_id: number
                material_code?: string
                material_name?: string
                source_doc_quantity?: number
                source_received_quantity?: number
                source_pending_quantity?: number
              }>
            }>
          }
          toolbarPushReturnRawRef.current = {
            pickings: raw.pickings ?? [],
            work_order_code: raw.work_order_code,
          }
          const firstPicking = (raw.pickings ?? []).find((picking) =>
            (picking.lines ?? []).some((line) => Number(line.source_pending_quantity ?? 0) > 0),
          )
          if (firstPicking) {
            setToolbarPushReturnPickingId(firstPicking.picking_id)
          }
          const flatLines = (raw.pickings ?? []).flatMap((picking) => picking.lines ?? [])
          const items = flatLines
            .filter((line) => Number(line.source_pending_quantity ?? 0) > 0)
            .map((line) => ({
              item_id: Number(line.picking_item_id),
              material_code: String(line.material_code ?? ''),
              material_name: String(line.material_name ?? ''),
              quantity: Number(line.source_doc_quantity ?? 0),
              pushed_quantity: Number(line.source_received_quantity ?? 0),
              max_push_quantity: Number(line.source_pending_quantity ?? 0),
            }))
          const pushableCount = items.length
          let blockingReason: string | null = null
          if (!items.length) {
            blockingReason = raw.message || t('app.kuaizhizao.warehouseInbound.pull.productionReturn.previewNoLines')
          }
          setToolbarPushPreviewData({
            target_type: 'production_return',
            summary: t('app.kuaizhizao.warehouseInbound.pull.productionReturn.previewSummary', {
              code: raw.work_order_code ?? '',
              pushable: pushableCount,
              total: flatLines.length,
            }),
            items,
            tip: t('app.kuaizhizao.warehouseInbound.pull.productionReturn.previewTip'),
            has_blocking_issues: !!blockingReason,
            blocking_reason: blockingReason,
          })
        }
      } catch (e: any) {
        messageApi.error(e?.message || t('app.kuaizhizao.salesOrder.loadingPreview'))
        resetToolbarPushPreview()
      } finally {
        setToolbarPushPreviewLoading(false)
      }
    },
    [mapWorkOrderInboundPreview, messageApi, resetToolbarPushPreview, t],
  )

  const handleToolbarPushPreviewConfirm = useCallback(async () => {
    if (!toolbarPushPreviewWorkOrderId || !toolbarPushPreviewData || toolbarPushPreviewData.has_blocking_issues) return
    if (toolbarPushPreviewKind === 'finished_goods_inspection') {
      const line = toolbarPushPreviewData.items?.[0]
      const maxQty = Number(line?.max_push_quantity ?? 0)
      const qty = Number(toolbarPushFqcQuantity)
      if (!Number.isFinite(qty) || qty <= 0) {
        messageApi.warning(
          t('app.kuaizhizao.salesOrder.pushQtyInvalid', {
            code: line?.material_code || toolbarPushPreviewWorkOrderId,
          }),
        )
        return
      }
      if (qty > maxQty) {
        messageApi.warning(
          t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', {
            code: line?.material_code || toolbarPushPreviewWorkOrderId,
          }),
        )
        return
      }
      setToolbarPushConfirming(true)
      try {
        await qualityApi.finishedGoodsInspection.createFromWorkOrder(String(toolbarPushPreviewWorkOrderId), {
          inspection_quantity: qty,
        })
        messageApi.success(t('app.kuaizhizao.workOrder.push.fqcCreateSuccess'))
        resetToolbarPushPreview()
      } catch (error: any) {
        messageApi.warning(
          qualityInspectionCapabilityReasonMessage(error?.message, t) ||
            error?.message ||
            t('app.kuaizhizao.workOrder.push.fqcCreateFailed'),
        )
      } finally {
        setToolbarPushConfirming(false)
      }
      return
    }
    if (toolbarPushPreviewKind === 'finished_goods_inbound') {
      const firstLine = toolbarPushPreviewData.items?.[0]
      const receiptQty = Number(firstLine?.max_push_quantity ?? 0)
      const entryPath = inboundWorkOrderEntryPath(toolbarPushPreviewWorkOrderId)
      const draftKey = buildDocumentCreateDraftKey('kuaizhizao:inbound-work-order-pull', entryPath, '')
      // 仅写入正数；0 会冲掉录入页「待入库数量」默认
      if (receiptQty > 0) {
        setDocumentFormDraft(draftKey, { receiptQty })
      }
      resetToolbarPushPreview()
      navigate(entryPath)
      return
    }
    if (toolbarPushPreviewKind === 'production_return') {
      const raw = toolbarPushReturnRawRef.current
      if (!raw || !toolbarPushReturnPickingId) {
        messageApi.warning(t('app.kuaizhizao.warehouseInbound.pull.productionReturn.selectPickingFirst'))
        return
      }
      const picking = raw.pickings.find((row) => row.picking_id === toolbarPushReturnPickingId)
      const lineReturnQty: Record<number, number> = {}
      ;(picking?.lines ?? []).forEach((line) => {
        const pending = Number(line.source_pending_quantity ?? 0)
        if (pending > 0) {
          lineReturnQty[Number(line.picking_item_id)] = pending
        }
      })
      if (!Object.keys(lineReturnQty).length) {
        messageApi.warning(t('app.kuaizhizao.warehouseInbound.pull.productionReturn.selectLinesFirst'))
        return
      }
      const entryPath = inboundProductionReturnEntryPath(toolbarPushPreviewWorkOrderId)
      const draftKey = buildDocumentCreateDraftKey('kuaizhizao:inbound-production-return-pull', entryPath, '')
      setDocumentFormDraft(draftKey, {
        pickingId: toolbarPushReturnPickingId,
        pickingCode: picking?.picking_code,
        lineReturnQty,
      })
      resetToolbarPushPreview()
      navigate(entryPath)
    }
  }, [
    messageApi,
    navigate,
    resetToolbarPushPreview,
    t,
    toolbarPushPreviewData,
    toolbarPushPreviewKind,
    toolbarPushPreviewWorkOrderId,
    toolbarPushReturnPickingId,
    toolbarPushFqcQuantity,
  ])

  const toolbarPushPreviewTitle = useMemo(() => {
    if (toolbarPushPreviewKind === 'production_picking') return pushToOutboundAction.label
    if (toolbarPushPreviewKind === 'finished_goods_inspection') {
      return pushToFinishedGoodsInspectionAction.label
    }
    if (toolbarPushPreviewKind === 'finished_goods_inbound') return pushToInboundAction.label
    if (toolbarPushPreviewKind === 'production_return') return pushToProductionReturnInboundAction.label
    return t('app.kuaizhizao.salesOrder.pushPreviewTitle')
  }, [
    pushToFinishedGoodsInspectionAction.label,
    pushToInboundAction.label,
    pushToOutboundAction.label,
    pushToProductionReturnInboundAction.label,
    t,
    toolbarPushPreviewKind,
  ])

  /**
   * 通知入库（从工单下推创建待入库单）
   */
  const handleNotifyInbound = async (record: WorkOrder) => {
    void openNotifyInboundPreview(record)
  }

  const handlePushToProductionReturnInbound = (record: WorkOrder) => {
    void openToolbarPushPreview('production_return', record)
  }

  const handlePushToFinishedGoodsInbound = (record: WorkOrder) => {
    void openToolbarPushPreview('finished_goods_inbound', record)
  }

  const handlePushToFinishedGoodsInspection = (record: WorkOrder) => {
    void openToolbarPushPreview('finished_goods_inspection', record)
  }

  const handlePushToProductionPickingOutbound = (record: WorkOrder) => {
    void (async () => {
      if (!record.id) return
      try {
        const res = await workOrderApi.previewPushProductionPicking(record.id)
        const data = res as PushPreviewResponse
        if (
          (data.has_blocking_issues && !(data.items || []).length) ||
          !(data.items || []).some((row) => Number(row.max_push_quantity ?? 0) > 0)
        ) {
          messageApi.warning(
            workOrderCapabilityReasonMessage(data.blocking_reason, t) ||
              data.blocking_reason ||
              t('app.kuaizhizao.workOrder.push.outboundStatusBlocked'),
          )
          return
        }
        const issueQuantities: Record<number, number> = {}
        const maxQuantities: Record<number, number> = {}
        ;(data.items || []).forEach((row) => {
          const materialId = Number(row.item_id)
          maxQuantities[materialId] = Number(row.max_push_quantity ?? 0)
          issueQuantities[materialId] = 0
        })
        const entryPath = outboundWorkOrderEntryPath(record.id)
        const draftKey = buildDocumentCreateDraftKey('kuaizhizao:outbound-work-order-pull', entryPath, '')
        setDocumentFormDraft(draftKey, { issueQuantities, maxQuantities })
        navigate(entryPath)
      } catch (e: any) {
        messageApi.error(e?.message || t('app.kuaizhizao.salesOrder.loadingPreview'))
      }
    })()
  }

  const selectedRowForToolbarPush = useMemo(() => {
    if (selectedRowKeys.length !== 1) return null
    return workOrderRowByKeyRef.current.get(String(selectedRowKeys[0])) ?? null
  }, [selectedRowKeys, workOrderListRowIndexVersion])

  const selectedWorkOrderForToolbarPush = useMemo(
    () => resolveWorkOrderForToolbarPush(selectedRowForToolbarPush),
    [selectedRowForToolbarPush],
  )

  const canCreateFinishedGoodsInspection = useMemo(
    () =>
      hasModulePermission(
        currentUser ?? undefined,
        'kuaizhizao:quality-management-finished-goods-inspection',
        'create',
      ),
    [currentUser],
  )

  const toolbarPushMenuItems = useMemo(() => {
    if (!selectedWorkOrderForToolbarPush?.id) return [];
    const rawStatus = String(selectedWorkOrderForToolbarPush.status ?? '').trim();
    const canPushOutbound = ['released', '已下达', 'in_progress', '执行中'].includes(rawStatus);
    // 与后端 push_finished_goods_receipt / quick_receipt 一致：执行中或已完成可下推成品入库
    const canPushInbound = ['in_progress', '执行中', '进行中', 'completed', '已完成'].includes(rawStatus);
    const canPushFqc = [
      'released',
      '已下达',
      'in_progress',
      '执行中',
      '进行中',
      'completed',
      '已完成',
    ].includes(rawStatus);
    return buildUniPushMenuItems([
      {
        key: 'push-production-picking-outbound',
        label: pushToOutboundAction.label,
        disabled: !canPushOutbound,
        title: canPushOutbound ? undefined : t('app.kuaizhizao.workOrder.push.outboundStatusBlocked'),
        onClick: () => handlePushToProductionPickingOutbound(selectedWorkOrderForToolbarPush),
      },
      {
        key: 'push-finished-goods-inspection',
        label: pushToFinishedGoodsInspectionAction.label,
        disabled: !canPushFqc || !canCreateFinishedGoodsInspection,
        title: !canCreateFinishedGoodsInspection
          ? t('app.kuaizhizao.workOrder.push.fqcNoPermission')
          : canPushFqc
            ? undefined
            : t('app.kuaizhizao.workOrder.push.fqcStatusBlocked'),
        onClick: () => handlePushToFinishedGoodsInspection(selectedWorkOrderForToolbarPush),
      },
      {
        key: 'push-finished-goods-inbound',
        label: pushToInboundAction.label,
        disabled: !canPushInbound,
        title: canPushInbound ? undefined : t('app.kuaizhizao.workOrder.push.inboundStatusBlocked'),
        onClick: () => handlePushToFinishedGoodsInbound(selectedWorkOrderForToolbarPush),
      },
      {
        key: 'push-production-return-inbound',
        label: pushToProductionReturnInboundAction.label,
        disabled: !canPushInbound,
        title: canPushInbound ? undefined : t('app.kuaizhizao.workOrder.push.productionReturnStatusBlocked'),
        onClick: () => handlePushToProductionReturnInbound(selectedWorkOrderForToolbarPush),
      },
    ])
  }, [
    selectedWorkOrderForToolbarPush,
    pushToOutboundAction.label,
    pushToFinishedGoodsInspectionAction.label,
    pushToInboundAction.label,
    pushToProductionReturnInboundAction.label,
    canCreateFinishedGoodsInspection,
    t,
  ])

  const canUseToolbarPush = useMemo(
    () => !!selectedWorkOrderForToolbarPush,
    [selectedWorkOrderForToolbarPush],
  )

  const toolbarPushDisabledReason = useMemo(() => {
    if (
      selectedRowKeys.length === 1 &&
      selectedRowForToolbarPush &&
      isSplitParentWorkOrder(selectedRowForToolbarPush)
    ) {
      return t('app.kuaizhizao.workOrder.push.selectSplitChild')
    }
    return buildUniPushToolbarDisabledReason(t, {
      selectedCount: selectedRowKeys.length,
      hasSelectedRecord: !!selectedWorkOrderForToolbarPush,
    })
  }, [selectedRowKeys.length, selectedRowForToolbarPush, selectedWorkOrderForToolbarPush, t])

  /**
   * 处理提交工序委外表单
   */
  const handleSubmitOutsource = async (values: any): Promise<void> => {
    try {
      if (!currentWorkOrderForOutsource?.id) {
        throw new Error('工单信息不存在')
      }

      const selectedOpId = Number(values.work_order_operation_id) || outsourceLockedOperationId
      if (!selectedOpId) {
        throw new Error('请选择工序')
      }
      const maxOutsourceQty =
        outsourceLockedOperationId === selectedOpId && outsourceLockedMaxQty > 0
          ? outsourceLockedMaxQty
          : (outsourceOptionsByOpId[selectedOpId]?.outsourceable_quantity ?? 0)
      const outsourceQty = Number(values.outsource_quantity)
      if (!Number.isFinite(outsourceQty) || outsourceQty <= 0) {
        throw new Error('委外数量必须大于 0')
      }
      if (outsourceQty > maxOutsourceQty) {
        throw new Error(`委外数量不能超过可委外数量（${maxOutsourceQty}）`)
      }

      const submitData = {
        work_order_operation_id: selectedOpId,
        supplier_id: values.supplier_id,
        outsource_quantity: values.outsource_quantity,
        unit_price: values.unit_price,
        planned_start_date: toApiDateTimeString(values.planned_start_date),
        planned_end_date: toApiDateTimeString(values.planned_end_date),
        remarks: values.remarks,
      }

      await outsourceOrderApi.createFromWorkOrder(
        currentWorkOrderForOutsource.id.toString(),
        submitData
      )
      messageApi.success('工序委外创建成功')
      setOutsourceModalVisible(false)
      setCurrentWorkOrderForOutsource(null)
      setOutsourceOptionsByOpId({})
      setOutsourceOptionsList([])
      setOutsourceLockedOperationId(null)
      setOutsourceLockedMaxQty(0)
      outsourceFormRef.current?.resetFields()
      actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '创建工序委外失败')
      throw error
    }
  }

  /**
   * 处理冻结工单
   */
  const handleFreeze = async (record: WorkOrder) => {
    try {
      const detail = await workOrderApi.get(record.id!.toString())
      setCurrentWorkOrderForFreeze(detail)
      setFreezeModalVisible(true)
      freezeFormRef.current?.resetFields()
    } catch (error) {
      messageApi.error('获取工单详情失败')
    }
  }

  /**
   * 处理解冻工单
   */
  const executeUnfreeze = async (record: WorkOrder) => {
    try {
          await workOrderApi.unfreeze(record.id!.toString())
          messageApi.success('工单解冻成功')
          invalidateStatistics(); actionRef.current?.reload()
          // 如果详情页打开，刷新详情
          if (workOrderDetail?.id === record.id) {
            const detail = await workOrderApi.get(record.id!.toString())
            setWorkOrderDetail(detail)
            setWoTrackingRefreshKey(k => k + 1)
          }
        } catch (error: any) {
          messageApi.error(error.message || '工单解冻失败')
        }
  };

  const handleUnfreeze = async (record: WorkOrder) => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.modalConfirmUnfreeze'),
      content: `确定要解冻工单"${record.code}"吗？`,
      onOk: () => executeUnfreeze(record),
    });
  };

  /**
   * 处理批量冻结工单
   */
  const handleBatchFreeze = () => {
    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('请至少选择一个工单')
      return
    }
    setBatchFreezeReason('')
    setBatchFreezeModalVisible(true)
  }

  /**
   * 处理提交批量冻结
   */
  const handleSubmitBatchFreeze = async (): Promise<void> => {
    if (!batchFreezeReason.trim()) {
      messageApi.error('请输入冻结原因')
      return
    }

    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('未找到可冻结的工单')
      return
    }

    try {
      await Promise.all(
        selectedWorkOrderIds.map((id) =>
          workOrderApi.freeze(String(id), { freeze_reason: batchFreezeReason })
        )
      )
      messageApi.success(`已批量冻结 ${selectedWorkOrderIds.length} 个工单`)
      setBatchFreezeModalVisible(false)
      setBatchFreezeReason('')
      setSelectedRowKeys([])
      invalidateStatistics(); actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '批量冻结失败')
    }
  }

  /**
   * 处理批量取消工单
   */
  const executeBatchCancel = async () => {
    try {
          await Promise.all(
            selectedWorkOrderIds.map((id) =>
              workOrderApi.update(String(id), { status: 'cancelled' })
            )
          )
          messageApi.success(`已批量取消 ${selectedWorkOrderIds.length} 个工单`)
          setSelectedRowKeys([])
          invalidateStatistics(); actionRef.current?.reload()
        } catch (error: any) {
          messageApi.error(error.message || '批量取消失败')
        }
  };

  const handleBatchCancel = async () => {
    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('请至少选择一个工单');
      return;
    }

    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.modalConfirmBatchCancel'),
      content: `确定要取消 ${selectedWorkOrderIds.length} 个工单吗？`,
      onOk: () => executeBatchCancel(),
    });
  };

  /**
   * 处理提交冻结表单
   */
  const handleSubmitFreeze = async (values: any): Promise<void> => {
    try {
      if (!currentWorkOrderForFreeze?.id) {
        throw new Error('工单信息不存在')
      }
      await workOrderApi.freeze(currentWorkOrderForFreeze.id.toString(), values)
      messageApi.success('工单冻结成功')
      setFreezeModalVisible(false)
      setCurrentWorkOrderForFreeze(null)
      freezeFormRef.current?.resetFields()
      invalidateStatistics(); actionRef.current?.reload()
      // 如果详情页打开，刷新详情
      if (workOrderDetail?.id === currentWorkOrderForFreeze.id) {
        const detail = await workOrderApi.get(currentWorkOrderForFreeze.id.toString())
        setWorkOrderDetail(detail)
        setWoTrackingRefreshKey(k => k + 1)
      }
    } catch (error: any) {
      messageApi.error(error.message || '工单冻结失败')
      throw error
    }
  }

  /**
   * 处理设置工单优先级
   */
  const handleSetPriority = async (record: WorkOrder, newPriority: string) => {
    try {
      await workOrderApi.setPriority(record.id!.toString(), { priority: newPriority })
      messageApi.success('优先级设置成功')
      invalidateStatistics(); actionRef.current?.reload()
      // 如果详情页打开，刷新详情
      if (workOrderDetail?.id === record.id) {
        const detail = await workOrderApi.get(record.id!.toString())
        setWorkOrderDetail(detail)
        setWoTrackingRefreshKey(k => k + 1)
      }
    } catch (error: any) {
      messageApi.error(error.message || '优先级设置失败')
    }
  }

  /**
   * 处理批量设置优先级
   */
  const handleBatchSetPriority = () => {
    if (executionConfig?.priority_enabled === false) {
      messageApi.warning('当前组织未开启工单优先级，请在配置中心启用后再操作')
      return
    }
    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('请至少选择一个工单')
      return
    }
    setBatchPriority('normal')
    setBatchPriorityModalVisible(true)
  }

  /**
   * 处理提交批量设置优先级
   */
  const handleSubmitBatchPriority = async () => {
    if (selectedWorkOrderIds.length === 0) {
      messageApi.warning('未找到可设置优先级的工单')
      return
    }

    try {
      await workOrderApi.batchSetPriority({
        work_order_ids: selectedWorkOrderIds,
        priority: batchPriority,
      })
      messageApi.success(`已批量设置 ${selectedWorkOrderIds.length} 个工单的优先级`)
      setBatchPriorityModalVisible(false)
      setSelectedRowKeys([])
      invalidateStatistics(); actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '批量设置优先级失败')
    }
  }

  /**
   * 提交合并为组工单（默认虚拟组根，成员平级）
   */
  const handleSubmitMerge = async (values: any): Promise<void> => {
    setMergeLoading(true)
    try {
      const result = await workOrderApi.mergeIntoGroup({
        work_order_ids: mergeTargetWorkOrderIds,
        remarks: values.remarks,
      })
      messageApi.success(`已合并为组工单：${result.group_code}`)
      setMergeModalVisible(false)
      setMergeTargetWorkOrderIds([])
      mergeFormRef.current?.resetFields()
      setSelectedRowKeys([])
      invalidateStatistics()
      actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '合并为组工单失败')
      throw error
    } finally {
      setMergeLoading(false)
    }
  }

  const formatDissolveGroupLabels = useCallback((groupIds: number[]) => {
    const map = workOrderRowByKeyRef.current
    return groupIds
      .map((gid) => {
        const row = map.get(`work_order_group-${gid}`)
        const code = row?.group_code ?? `ID ${gid}`
        const title = String(row?.product_name ?? row?.group_name ?? '').trim()
        return title ? `${title}（${code}）` : code
      })
      .join('、')
  }, [])

  /**
   * 解除编组：组内工单保留，仅取消组展示关系
   */
  const handleDissolveGroups = useCallback(
    (groupIds: number[]) => {
      const uniqueIds = [...new Set(groupIds.filter((id) => id > 0))]
      if (uniqueIds.length === 0) {
        messageApi.warning('请选择工单组行，或勾选组内主工单')
        return
      }
      const label = formatDissolveGroupLabels(uniqueIds)
      getAntdModal().confirm({
        title: t('app.kuaizhizao.workOrder.actionDissolveGroup'),
        content: (
          <div>
            <p>
              将解除以下工单组的编组关系，组内各张工单恢复为独立工单单独展示；工单本身不会被删除或取消。
            </p>
            <p>
              <strong>{label}</strong>
            </p>
            <p>确定继续？</p>
          </div>
        ),
        okText: t('app.kuaizhizao.workOrder.actionDissolveGroup'),
        okType: 'danger',
        cancelText: '取消',
        onOk: async () => {
          setDissolveGroupLoading(true)
          try {
            const result = await workOrderApi.dissolveGroup({
              work_order_group_ids: uniqueIds,
            })
            const codes = result.groups.map((g) => g.group_code).join('、')
            messageApi.success(
              result.groups.length > 1
                ? `已解除编组 ${result.groups.length} 个工单组：${codes}`
                : `已解除编组：${codes}`
            )
            setWorkOrderTreeExpandedRowKeys((prev) =>
              prev.filter((k) => !uniqueIds.some((gid) => k === `work_order_group-${gid}`))
            )
            setSelectedRowKeys([])
            invalidateStatistics()
            actionRef.current?.reload()
          } catch (error: any) {
            messageApi.error(error.message || '解除编组失败')
            throw error
          } finally {
            setDissolveGroupLoading(false)
          }
        },
      })
    },
    [formatDissolveGroupLabels, messageApi]
  )

  const dissolvableWorkOrderGroupIds = useMemo(
    () =>
      resolveDissolvableWorkOrderGroupIdsFromRowKeys(
        selectedRowKeys,
        workOrderRowByKeyRef.current
      ),
    [selectedRowKeys, workOrderListRowIndexVersion]
  )

  const mergeableWorkOrderIds = useMemo(
    () =>
      resolveMergeableWorkOrderIdsFromRowKeys(
        selectedRowKeys,
        workOrderRowByKeyRef.current
      ),
    [selectedRowKeys, workOrderListRowIndexVersion]
  )

  const handleBatchPushProductionPicking = useCallback(async () => {
    const ids = resolveWorkOrderIdsFromListRowKeys(
      selectedRowKeys,
      workOrderRowByKeyRef.current,
    )
    if (!ids.length) {
      messageApi.warning(t('app.kuaizhizao.workOrder.batchPicking.selectWorkOrdersFirst'))
      return
    }
    const hideLoading = messageApi.loading(
      t('app.kuaizhizao.workOrder.batchPicking.submitting', { count: ids.length }),
      0,
    )
    try {
      const created = await warehouseApi.productionPicking.batchPick({
        work_order_ids: ids,
      })
      const createdCount = Array.isArray(created) ? created.length : 0
      if (createdCount <= 0) {
        messageApi.warning(t('app.kuaizhizao.workOrder.batchPicking.noneCreated'))
        return
      }
      const pickingCode = String(created[0]?.picking_code || '').trim()
      messageApi.success(
        t('app.kuaizhizao.warehouseOutbound.msg.batchPickingMergedSuccess', {
          workOrderCount: ids.length,
          code: pickingCode ? ` ${pickingCode}` : '',
        }),
      )
      setSelectedRowKeys([])
      navigateToOutboundHubAfterBatchPicking(navigate)
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.workOrder.batchPicking.failed')))
    } finally {
      hideLoading()
    }
  }, [messageApi, navigate, selectedRowKeys, t])

  const workOrderToolBarActionsAfterDelete = useMemo(
    () => [
      ...(mergeableWorkOrderIds.length >= 2 && executionConfig?.merge_enabled !== false
        ? [
            <UniBatchButton
              key="merge-into-group"
              selectedRowKeys={selectedRowKeys}
              size="medium"
              icon={<GroupOutlined />}
              onAction={(keys) => {
                const ids = resolveMergeableWorkOrderIdsFromRowKeys(
                  keys,
                  workOrderRowByKeyRef.current
                )
                if (ids.length < 2) {
                  messageApi.warning('请至少选择 2 张主工单（不含拆分子行、工单组行）')
                  return
                }
                setMergeTargetWorkOrderIds(ids)
                setMergeModalVisible(true)
              }}
            >
              {t('app.kuaizhizao.workOrder.actionMergeIntoGroup')}
            </UniBatchButton>,
          ]
        : []),
      ...(dissolvableWorkOrderGroupIds.length > 0
        ? [
            <UniBatchButton
              key="dissolve-group"
              selectedRowKeys={selectedRowKeys}
              size="medium"
              icon={dissolveWorkOrderGroupIcon}
              loading={dissolveGroupLoading}
              onAction={(keys) =>
                handleDissolveGroups(
                  resolveDissolvableWorkOrderGroupIdsFromRowKeys(
                    keys,
                    workOrderRowByKeyRef.current
                  )
                )
              }
            >
              {t('app.kuaizhizao.workOrder.actionDissolveGroup')}
            </UniBatchButton>,
          ]
        : []),
      <UniBatchMenuButton
        key="work-order-batch-more-actions"
        selectedRowKeys={selectedRowKeys}
        toolBarButtonSize="middle"
        menuItems={[
          {
            key: 'batch-release',
            label: t('app.kuaizhizao.workOrder.actionBatchRelease'),
            icon: <SendOutlined />,
            disabled:
              selectedWorkOrdersForBatch.length > 0 &&
              !workOrderBatchReleaseAllowed(
                selectedWorkOrdersForBatch,
                workOrderPerms.canAction?.('submit') ?? false,
              ),
            onClick: () => void handleBatchRelease(),
          },
          {
            key: 'batch-push-production-picking',
            label: t('app.kuaizhizao.workOrder.batchPicking.action'),
            icon: <ShoppingOutlined />,
            disabled:
              selectedWorkOrdersForBatch.length > 0 &&
              !workOrderBatchPushProductionPickingAllowed(
                selectedWorkOrdersForBatch,
                outboundPerms.canCreate,
              ),
            onClick: () => void handleBatchPushProductionPicking(),
          },
          {
            key: 'batch-qrcode',
            label: t('app.kuaizhizao.workOrder.batchGenerateQrcode'),
            icon: <QrcodeOutlined />,
            disabled:
              selectedWorkOrdersForPrint.length > 0 &&
              !workOrderBatchPrintAllowed(selectedWorkOrdersForPrint, workOrderPerms.canPrint),
            onClick: () => void handleBatchGenerateQRCode(),
          },
          {
            key: 'batch-set-priority',
            label: t('app.kuaizhizao.workOrder.batchSetPriority'),
            icon: <FlagOutlined />,
            disabled:
              executionConfig?.priority_enabled === false ||
              (selectedWorkOrdersForBatch.length > 0 &&
                !workOrderBatchSetPriorityAllowed(selectedWorkOrdersForBatch, workOrderPerms.canUpdate)),
            onClick: () => handleBatchSetPriority(),
          },
          {
            key: 'batch-freeze',
            label: t('app.kuaizhizao.workOrder.batchFreeze'),
            icon: <LockOutlined />,
            disabled:
              selectedWorkOrdersForBatch.length > 0 &&
              !workOrderBatchFreezeAllowed(
                selectedWorkOrdersForBatch,
                workOrderPerms.canAction?.('revoke') ?? false,
              ),
            onClick: () => handleBatchFreeze(),
          },
          {
            key: 'batch-cancel',
            label: t('app.kuaizhizao.workOrder.batchCancel'),
            icon: <CloseCircleOutlined />,
            disabled:
              selectedWorkOrdersForBatch.length > 0 &&
              !workOrderBatchCancelAllowed(selectedWorkOrdersForBatch, workOrderPerms.canUpdate),
            onClick: () => void handleBatchCancel(),
          },
        ]}
      />,
    ],
    [
      selectedRowKeys,
      selectedWorkOrdersForBatch,
      mergeableWorkOrderIds,
      dissolvableWorkOrderGroupIds,
      dissolveGroupLoading,
      workOrderPerms,
      outboundPerms,
      executionConfig?.merge_enabled,
      executionConfig?.priority_enabled,
      handleDissolveGroups,
      handleBatchGenerateQRCode,
      handleBatchSetPriority,
      handleBatchFreeze,
      handleBatchCancel,
      handleBatchRelease,
      handleBatchPushProductionPicking,
      messageApi,
      t,
    ],
  )

  /**
   * 处理拆分工单
   */
  const handleSplit = async (record: WorkOrder) => {
    try {
      if (executionConfig?.split_enabled === false) {
        messageApi.warning('当前组织未开启工单拆分，请在配置中心启用后再操作')
        return
      }
      const detail = (await workOrderApi.get(record.id!.toString())) as WorkOrder
      if (detail.product_serial_managed == null && record.product_serial_managed != null) {
        detail.product_serial_managed = record.product_serial_managed
      }
      setCurrentWorkOrderForSplit(detail)
      const isFollowUpSplit = ['split', '已拆分'].includes(detail.status || '')
      const serialTracking = supportsWorkOrderSerialSplit(detail as WorkOrder)
      setSplitSerialNos([])
      if (isFollowUpSplit) {
        const remaining = Number(detail.split_remaining_quantity ?? 0)
        setSplitType(serialTracking ? 'serial' : 'quantity')
        setSplitCount(1)
        setSplitQuantities(remaining > 0 ? [remaining] : [0])
      } else {
        setSplitType(serialTracking ? 'serial' : 'count')
        setSplitCount(2)
        setSplitQuantities([])
      }
      setSplitModalVisible(true)
    } catch (error) {
      messageApi.error('获取工单详情失败')
    }
  }

  /**
   * 处理提交拆分表单
   */
  const handleSubmitSplit = async (): Promise<void> => {
    try {
      if (!currentWorkOrderForSplit?.id) {
        throw new Error('原工单信息不存在')
      }

      let splitData: any = {
        split_type: 'quantity',
        remarks: '',
      }

      if (splitType === 'serial') {
        const cleaned = splitSerialNos.map((s) => String(s).trim()).filter(Boolean)
        if (cleaned.length === 0) {
          messageApi.error(t('app.kuaizhizao.workOrder.msgSplitSerialRequired'))
          return
        }
        if (new Set(cleaned).size !== cleaned.length) {
          messageApi.error(t('app.kuaizhizao.workOrder.msgSerialManualDuplicate'))
          return
        }
        const budgetRaw = ['split', '已拆分'].includes(currentWorkOrderForSplit.status || '')
          ? Number(currentWorkOrderForSplit.split_remaining_quantity ?? 0)
          : Number(currentWorkOrderForSplit.quantity ?? 0)
        const budgetInt = Math.floor(budgetRaw)
        if (budgetRaw !== budgetInt) {
          messageApi.error(t('app.kuaizhizao.workOrder.formSplitSerialIntegerOnly'))
          return
        }
        if (cleaned.length > budgetInt) {
          messageApi.error(
            t('app.kuaizhizao.workOrder.msgSplitSerialOverBudget', {
              count: cleaned.length,
              budget: budgetInt,
            })
          )
          return
        }
        splitData = {
          split_type: 'serial',
          split_serial_nos: cleaned,
          remarks: '',
        }
      } else if (splitType === 'count') {
        // 等量拆分
        splitData.split_type = 'quantity'
        splitData.split_count = splitCount
      } else {
        // 指定数量拆分
        splitData.split_type = 'quantity'
        if (splitQuantities.length === 0 || splitQuantities.some(q => q <= 0)) {
          messageApi.error('请输入有效的拆分数量')
          return
        }
        splitData.split_quantities = splitQuantities
      }

      const result = await workOrderApi.split(currentWorkOrderForSplit.id.toString(), splitData)
      messageApi.success(`工单拆分成功，已拆分为 ${result.total_count} 个工单`)
      setSplitModalVisible(false)
      setCurrentWorkOrderForSplit(null)
      setSplitQuantities([])
      invalidateStatistics(); actionRef.current?.reload()
    } catch (error: any) {
      messageApi.error(error.message || '工单拆分失败')
    }
  }

  const isSplitChildRevocable = (child: WorkOrder): boolean => {
    const st = child.status || ''
    const isDraftChild = ['draft', '草稿'].includes(st)
    const isReleasedChild = ['released', '已下达'].includes(st)
    const isCancelledChild = ['cancelled', '已取消'].includes(st)
    const childHasWork = Number(child.completed_quantity || 0) > 0
    if (isCancelledChild || isDraftChild) return true
    return isReleasedChild && !child.actual_start_date && !childHasWork
  }

  const executeUnsplit = async (record: WorkOrder) => {
    try {
          await workOrderApi.unsplit(record.id!.toString())
          messageApi.success(t('app.kuaizhizao.workOrder.unsplitSuccess'))
          invalidateStatistics()
          actionRef.current?.reload()
        } catch (error: any) {
          messageApi.error(error.message || t('app.kuaizhizao.workOrder.unsplitFailed'))
          throw error
        }
  };

  const handleUnsplit = (record: WorkOrder) => {
    if (record.id == null) return;
    getAntdModal().confirm({
      title: t('app.kuaizhizao.workOrder.modalConfirmUnsplit'),
      content: t('app.kuaizhizao.workOrder.modalUnsplitContent'),
      onOk: () => executeUnsplit(record),
    });
  };

  /**
   * 添加拆分数量输入框
   */
  const handleAddSplitQuantity = () => {
    setSplitQuantities([...splitQuantities, 0])
  }

  /**
   * 移除拆分数量输入框
   */
  const handleRemoveSplitQuantity = (index: number) => {
    const newQuantities = [...splitQuantities]
    newQuantities.splice(index, 1)
    setSplitQuantities(newQuantities)
  }

  /**
   * 更新拆分数量
   */
  const handleUpdateSplitQuantity = (index: number, value: number | null) => {
    const newQuantities = [...splitQuantities]
    newQuantities[index] = value || 0
    setSplitQuantities(newQuantities)
  }

  /**
   * 触屏视图卡片渲染函数
   */
  const renderTouchCard = (workOrder: WorkOrder, index: number) => {
    const lifecycle = getWorkOrderLifecycle(workOrder)
    const colorMap: Record<string, string> = {
      success: 'success',
      exception: 'error',
      active: 'processing',
      normal: 'default',
    }
    const statusColor = colorMap[lifecycle.status || 'normal'] || 'default'

    return (
      <Card
        key={workOrder.id}
        style={{
          marginBottom: TOUCH_SCREEN_CONFIG.ELEMENT_MIN_GAP,
          fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE,
        }}
        styles={{ body: { padding: `${TOUCH_SCREEN_CONFIG.ELEMENT_MIN_GAP}px` } }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: TOUCH_SCREEN_CONFIG.ELEMENT_MIN_GAP,
          }}
        >
          {/* 工单编号和状态 */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: TOUCH_SCREEN_CONFIG.TITLE_FONT_SIZE, fontWeight: 600 }}>
              {workOrder.code}
            </div>
            <Space>
              <Tag
                color={statusColor}
                variant="solid"
                style={{ fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE, padding: '8px 16px' }}
              >
                {lifecycle.stageName || '-'}
              </Tag>
              {isWorkOrderPlannedEndOverdue(workOrder) && (
                  <Tag color="error" variant="solid">{t('app.kuaizhizao.workOrder.tagOverdue')}</Tag>
                )}
            </Space>
          </div>

          {/* 工单名称 */}
          {workOrder.name && (
            <div style={{ fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE, color: token.colorTextSecondary }}>
              {workOrder.name}
            </div>
          )}

          {/* 产品信息 */}
          <div style={{ fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE }}>
            <strong>产品：</strong>
            {workOrder.product_name || workOrder.product_code}
          </div>

          {/* 数量信息 */}
          <div style={{ fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE }}>
            <strong>数量：</strong>
            {workOrder.quantity}
            {workOrder.completed_quantity !== undefined && workOrder.completed_quantity > 0 && (
              <span style={{ marginLeft: 16, color: '#52c41a' }}>
                已完成：{workOrder.completed_quantity}
              </span>
            )}
          </div>

          {/* 生产模式 */}
          <div style={{ fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE }}>
            <strong>生产模式：</strong>
            <Tag
              color={workOrder.production_mode === 'MTO' ? 'blue' : 'default'}
              variant="filled"
              style={{ marginLeft: 8 }}
            >
              {workOrder.production_mode === 'MTO' ? '按订单生产' : '按库存生产'}
            </Tag>
          </div>

          {/* 操作按钮 */}
          <div
            style={{
              display: 'flex',
              gap: TOUCH_SCREEN_CONFIG.ELEMENT_MIN_GAP,
              marginTop: TOUCH_SCREEN_CONFIG.ELEMENT_MIN_GAP,
            }}
          >
            <Button
              type="primary"
              size="large"
              icon={<EyeOutlined />}
              onClick={() => handleDetail(workOrder)}
              style={{
                height: TOUCH_SCREEN_CONFIG.BUTTON_MIN_HEIGHT,
                fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE,
                flex: 1,
              }}
            >
              查看详情
            </Button>
            {workOrder.status === '草稿' && (
              <Button
                type="default"
                size="large"
                icon={<EditOutlined />}
                onClick={() => handleEdit(workOrder)}
                style={{
                  height: TOUCH_SCREEN_CONFIG.BUTTON_MIN_HEIGHT,
                  fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE,
                  flex: 1,
                }}
              >
                编辑
              </Button>
            )}
            {['draft', '草稿'].includes(String(workOrder.status || '').trim()) &&
            workOrder.capabilities?.release?.allowed === true ? (
              <Button
                type="primary"
                size="large"
                onClick={() => handleRelease(workOrder)}
                style={{
                  height: TOUCH_SCREEN_CONFIG.BUTTON_MIN_HEIGHT,
                  fontSize: TOUCH_SCREEN_CONFIG.FONT_MIN_SIZE,
                  flex: 1,
                }}
              >
                下达
              </Button>
            ) : null}
          </div>
        </div>
      </Card>
    )
  }

  /** 未完成工单状态集合（排除已完成、已取消） */
  const IN_PROGRESS_STATUSES = ['draft', 'released', 'in_progress', '草稿', '已下达', '执行中']

  /**
   * 在制产品视图：以产品为维度树形展示未完成工单
   */
  const renderProductTree = (data: WorkOrder[]) => {
    const inProgress = data.filter((r) => r.status && IN_PROGRESS_STATUSES.includes(r.status))
    const byProduct = new Map<string, WorkOrder[]>()
    inProgress.forEach((wo) => {
      const key = String(wo.product_id ?? wo.product_code ?? wo.product_name ?? '未知')
      if (!byProduct.has(key)) byProduct.set(key, [])
      byProduct.get(key)!.push(wo)
    })
    const treeData = Array.from(byProduct.entries()).map(([key, orders]) => ({
      key: `product-${key}`,
      title: orders[0]?.product_name || orders[0]?.product_code || key,
      product_name: orders[0]?.product_name || orders[0]?.product_code || key,
      quantity: orders.reduce((s, o) => s + Number(o.quantity ?? 0), 0),
      orderCount: orders.length,
      isParent: true,
      children: orders.map((wo) => ({
        key: `wo-${wo.id}`,
        ...wo,
        title: wo.code,
        quantity: Number(wo.quantity ?? 0),
        isParent: false,
      })),
    }))
    const treeColumns = [
      {
        title: t('app.kuaizhizao.workOrder.colProductWorkOrder'),
        dataIndex: 'title',
        key: 'title',
        width: 180,
        render: (_: any, record: any) =>
          record.isParent ? (
            <strong>{record.product_name}</strong>
          ) : (
            <WorkOrderTreeProductCodeCell record={record} />
          ),
      },
      {
        title: t('common.quantity'),
        dataIndex: 'quantity',
        key: 'quantity',
        width: 100,
        align: 'right' as const,
        render: (_: any, record: any) => formatQuantity(record.quantity),
      },
      {
        title: t('app.kuaizhizao.workOrder.colMode'),
        key: 'productionManufacturingMode',
        dataIndex: 'production_mode',
        width: 120,
        render: (_: any, r: any) => (r.isParent ? null : renderProductionManufacturingStacked(r)),
      },
      {
        title: t('app.kuaizhizao.workOrder.colSalesOrder'),
        dataIndex: 'sales_order_code',
        key: 'sales_order_code',
        width: 130,
        render: (_: any, record: any) =>
          record.isParent ? null : (
            record.production_mode === 'MTO' ? <Tag color="blue" variant="filled">{record.sales_order_code || '-'}</Tag> : <span style={{ color: '#999' }}>{t('app.kuaizhizao.workOrder.none')}</span>
          ),
      },
      {
        title: t('app.kuaizhizao.workOrder.colWorkshop'),
        dataIndex: 'workshop_name',
        key: 'workshop_name',
        width: 100,
        render: (_: any, r: any) => (r.isParent ? null : (r.workshop_name || '-')),
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 140,
        render: (_: any, record: any) => {
          if (record.isParent) return null
          const lifecycle = getWorkOrderLifecycle(record)
          const colorMap: Record<string, string> = { success: 'success', exception: 'error', active: 'processing', normal: 'default' }
          const isOverdue = isWorkOrderPlannedEndOverdue(record)
          return (
            <Space size={4}>
              <Tag color={colorMap[lifecycle.status || 'normal'] || 'default'} variant="solid">{lifecycle.stageName || '-'}</Tag>
              {isOverdue && <Tag color="error" variant="solid">{t('app.kuaizhizao.workOrder.tagOverdue')}</Tag>}
              {record.is_frozen && <Tag color="warning" variant="solid">{t('app.kuaizhizao.workOrder.tagFrozen')}</Tag>}
            </Space>
          )
        },
      },
      {
        title: t('app.kuaizhizao.workOrder.colPlannedStartSearch'),
        dataIndex: 'planned_start_date',
        key: 'planned_start_date',
        width: 110,
        render: (_: any, record: any) => (record.isParent ? null : (record.planned_start_date ? formatDateTime(record.planned_start_date, 'YYYY-MM-DD') : '-')),
      },
      {
        title: t('app.kuaizhizao.workOrder.colPlannedEndSearch'),
        dataIndex: 'planned_end_date',
        key: 'planned_end_date',
        width: 110,
        render: (_: any, record: any) => (record.isParent ? null : (record.planned_end_date ? formatDateTime(record.planned_end_date, 'YYYY-MM-DD') : '-')),
      },
    ]
    if (treeData.length === 0) {
      return (
        <Empty
          description="暂无在制工单"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          style={{ marginTop: 60 }}
        />
      )
    }
    return (
      <Table
        columns={treeColumns}
        dataSource={treeData}
        pagination={false}
        size="small"
        defaultExpandAllRows
        rowKey="key"
        scroll={{ x: 'max-content' }}
      />
    )
  }

  /**
   * 在制订单视图：以销售订单为维度树形展示未完成工单
   */
  const renderOrderTree = (data: WorkOrder[]) => {
    const inProgress = data.filter((r) => r.status && IN_PROGRESS_STATUSES.includes(r.status))
    const byOrder = new Map<string, WorkOrder[]>()
    inProgress.forEach((wo) => {
      const key = wo.sales_order_code || (wo.sales_order_id != null ? String(wo.sales_order_id) : '_no_sales_')
      if (!byOrder.has(key)) byOrder.set(key, [])
      byOrder.get(key)!.push(wo)
    })
    const treeData = Array.from(byOrder.entries()).map(([key, orders]) => ({
      key: `order-${key}`,
      title: key === '_no_sales_' ? '无销售订单' : (orders[0]?.sales_order_name || orders[0]?.sales_order_code || key),
      sales_order_code: key === '_no_sales_' ? '' : (orders[0]?.sales_order_code ?? key),
      quantity: orders.reduce((s, o) => s + Number(o.quantity ?? 0), 0),
      orderCount: orders.length,
      isParent: true,
      children: orders.map((wo) => ({
        key: `wo-${wo.id}`,
        ...wo,
        title: wo.code,
        quantity: Number(wo.quantity ?? 0),
        isParent: false,
      })),
    }))
    const treeColumns = [
      {
        title: t('app.kuaizhizao.workOrder.colSalesOrderWorkOrder'),
        dataIndex: 'title',
        key: 'title',
        width: 180,
        render: (_: any, record: any) =>
          record.isParent ? (
            <strong>{record.title}</strong>
          ) : (
            <WorkOrderTreeProductCodeCell record={record} />
          ),
      },
      {
        title: t('common.quantity'),
        dataIndex: 'quantity',
        key: 'quantity',
        width: 100,
        align: 'right' as const,
        render: (_: any, record: any) => formatQuantity(record.quantity),
      },
      {
        title: t('app.kuaizhizao.workOrder.colMode'),
        key: 'productionManufacturingMode',
        dataIndex: 'production_mode',
        width: 120,
        render: (_: any, r: any) => (r.isParent ? null : renderProductionManufacturingStacked(r)),
      },
      {
        title: t('app.kuaizhizao.workOrder.colWorkshop'),
        dataIndex: 'workshop_name',
        key: 'workshop_name',
        width: 100,
        render: (_: any, r: any) => (r.isParent ? null : (r.workshop_name || '-')),
      },
      {
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: 140,
        render: (_: any, record: any) => {
          if (record.isParent) return null
          const lifecycle = getWorkOrderLifecycle(record)
          const colorMap: Record<string, string> = { success: 'success', exception: 'error', active: 'processing', normal: 'default' }
          const isOverdue = isWorkOrderPlannedEndOverdue(record)
          return (
            <Space size={4}>
              <Tag color={colorMap[lifecycle.status || 'normal'] || 'default'} variant="solid">{lifecycle.stageName || '-'}</Tag>
              {isOverdue && <Tag color="error" variant="solid">{t('app.kuaizhizao.workOrder.tagOverdue')}</Tag>}
              {record.is_frozen && <Tag color="warning" variant="solid">{t('app.kuaizhizao.workOrder.tagFrozen')}</Tag>}
            </Space>
          )
        },
      },
      {
        title: t('app.kuaizhizao.workOrder.colPlannedStartSearch'),
        dataIndex: 'planned_start_date',
        key: 'planned_start_date',
        width: 110,
        render: (_: any, record: any) => (record.isParent ? null : (record.planned_start_date ? formatDateTime(record.planned_start_date, 'YYYY-MM-DD') : '-')),
      },
      {
        title: t('app.kuaizhizao.workOrder.colPlannedEndSearch'),
        dataIndex: 'planned_end_date',
        key: 'planned_end_date',
        width: 110,
        render: (_: any, record: any) => (record.isParent ? null : (record.planned_end_date ? formatDateTime(record.planned_end_date, 'YYYY-MM-DD') : '-')),
      },
    ]
    if (treeData.length === 0) {
      return (
        <Empty
          description="暂无在制工单"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          style={{ marginTop: 60 }}
        />
      )
    }
    return (
      <Table
        columns={treeColumns}
        dataSource={treeData}
        pagination={false}
        size="small"
        defaultExpandAllRows
        rowKey="key"
        scroll={{ x: 'max-content' }}
      />
    )
  }

  /**
   * 表格列定义
   */
  const workOrderCustomFieldColumns = useMemo(
    () => generateWorkOrderCustomFieldColumns(),
    [generateWorkOrderCustomFieldColumns],
  )
  const columns = useMemo<ProColumns<WorkOrder>[]>(() => [
    {
      title: t('app.kuaizhizao.workOrder.colProductWorkOrderCode'),
      key: 'code',
      dataIndex: 'code',
      // 定宽：禁止 primaryFlex，否则会先吃掉视口余量，工序列 RemainderFlex 分不到宽
      width: 280,
      minWidth: 280,
      uniTableKeepWidth: true,
      uniTablePrimaryFlex: false,
      resizable: false,
      fixed: 'left',
      sorter: true,
      hideInSearch: false,
      render: (_, record) => <WorkOrderListPrimaryCell record={record} />,
    },
    {
      title: t('app.kuaizhizao.workOrder.colCode'),
      key: 'code_search',
      dataIndex: 'code',
      hideInTable: true,
      sorter: true,
      hideInSearch: false,
    },
    {
      title: t('app.kuaizhizao.workOrder.colName'),
      dataIndex: 'name',
      hideInTable: true,
      sorter: true,
      hideInSearch: false,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.workOrder.colProduct'),
      dataIndex: 'product_name',
      hideInTable: true,
      sorter: true,
      hideInSearch: false,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.workOrder.colProductCode'),
      dataIndex: 'product_code',
      hideInTable: true,
      hideInSearch: false,
    },
    {
      title: t('app.kuaizhizao.workOrder.colGroup'),
      dataIndex: 'group_code',
      width: 120,
      ellipsis: true,
      hideInTable: true,
      hideInSearch: false,
      render: (_, record) => record.group_code || <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: t('common.quantity'),
      dataIndex: 'quantity',
      width: 148,
      minWidth: 148,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      className: 'wo-quantity-cell',
      onCell: () => ({ className: 'wo-quantity-cell' }),
      onHeaderCell: () => ({ className: 'wo-quantity-cell' }),
      sorter: true,
      render: (_, record) =>
        isWorkOrderGroupListRow(record) ? null : formatWorkOrderListQuantity(record),
    },
      {
        title: t('app.kuaizhizao.workOrder.colMode'),
        key: 'productionManufacturingMode',
        dataIndex: 'production_mode',
        width: 96,
        minWidth: 96,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_, record) => {
        if (isWorkOrderGroupListRow(record)) {
          return null
        }
        const kind = record.row_kind || 'work_order'
        if (kind === 'rework' || kind === 'outsource') {
          return <Typography.Text type="secondary">—</Typography.Text>
        }
        return renderProductionManufacturingStacked(record)
      },
      },
      {
        title: t('app.kuaizhizao.workOrder.colProductionMode'),
        dataIndex: 'production_mode',
        hideInTable: true,
        width: 132,
        valueEnum: {
          MTS: { text: t('app.kuaizhizao.workOrder.productionModeMTS'), status: 'processing' },
          MTO: { text: t('app.kuaizhizao.workOrder.productionModeMTO'), status: 'success' },
        },
        hideInSearch: false,
      },
      {
        title: t('app.kuaizhizao.workOrder.colManufacturingMode'),
        dataIndex: 'manufacturing_mode',
        hideInTable: true,
        width: 100,
        hideInSearch: false,
        valueEnum: {
          fabrication: { text: t('app.kuaizhizao.workOrder.manufacturingModeFabrication'), status: 'processing' },
          assembly: { text: t('app.kuaizhizao.workOrder.manufacturingModeAssembly'), status: 'success' },
        },
      },
    {
      title: t('app.kuaizhizao.workOrder.colReadiness'),
      dataIndex: 'readiness_rate',
      width: 72,
      minWidth: 72,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'center',
      valueType: 'digit',
      className: 'wo-readiness-cell',
      onCell: () => ({ className: 'wo-readiness-cell' }),
      render: (_text, record) => {
        if (isWorkOrderGroupListRow(record)) {
          return null
        }
        const kind = record.row_kind || 'work_order'
        if (kind === 'rework' || kind === 'outsource') {
          return <Typography.Text type="secondary">—</Typography.Text>
        }
        const wid = record.id
        const rate =
          record.readiness_rate != null && !Number.isNaN(Number(record.readiness_rate))
            ? Number(record.readiness_rate)
            : null
        let inner: React.ReactNode
        if (rate == null) {
          inner = <Typography.Text type="secondary">—</Typography.Text>
        } else {
          inner = renderWorkOrderReadinessRing(rate)
        }
        if (wid == null) return inner
        return (
          <span
            role="button"
            tabIndex={0}
            className="wo-readiness-trigger"
            onClick={(e) => {
              e.stopPropagation()
              openWorkOrderReadinessModal(wid, record.code)
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                openWorkOrderReadinessModal(wid, record.code)
              }
            }}
          >
            {inner}
          </span>
        )
      },
      fieldProps: {
        placeholder: t('app.kuaizhizao.workOrder.formReadinessPlaceholder'),
        min: 0,
        max: 100,
      },
      sorter: true,
      hideInSearch: false,
    },
    {
      title: t('app.kuaizhizao.workOrder.colOperations'),
      tooltip: t('app.kuaizhizao.workOrder.colOperationsHint'),
      key: 'operation_steps',
      dataIndex: 'operation_steps',
      // RemainderFlex：工序步骤轴吃掉视口剩余宽度（工单无行项目明细列）
      minWidth: UNI_TABLE_OPERATION_STEPS_COLUMN_MIN_WIDTH,
      uniTablePrimaryFlex: true,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: false,
      className: 'uni-table-operation-steps-cell',
      onHeaderCell: () => ({ className: 'uni-table-operation-steps-cell' }),
      onCell: () => ({ className: 'uni-table-operation-steps-cell' }),
      hideInSearch: true,
      render: (_, record) => {
        if (isWorkOrderGroupListRow(record)) {
          return null
        }
        const kind = record.row_kind || 'work_order'
        if (kind === 'rework' || kind === 'outsource' || record.id == null) {
          return <Typography.Text type="secondary">—</Typography.Text>
        }
        const steps = resolveWorkOrderOperationSteps(record, workOrderRowByKeyRef.current)
        const expandable = canExpandWorkOrderOperationPanel(record)
        const rowKey = getWorkOrderListRowKey(record)
        const expanded = operationExpandedRowKeysRef.current.includes(rowKey)
        const inner = steps?.length ? (
          <WorkOrderOperationStepsStrip steps={steps} />
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        )
        if (!expandable) {
          return (
            <div style={{ width: 'max-content', maxWidth: 'none', minWidth: 0, cursor: 'default' }}>{inner}</div>
          )
        }
        return (
          <div
            className={WO_ROW_EXPAND_TRIGGER_CLASS}
            role="button"
            tabIndex={0}
            aria-expanded={expanded}
            title={expanded ? t('app.kuaizhizao.workOrder.formCollapseOpCards') : t('app.kuaizhizao.workOrder.formExpandOpCards')}
            onClick={(e) => toggleWorkOrderOperationPanel(record, e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                toggleWorkOrderOperationPanel(record, e)
              }
            }}
            style={{ width: 'max-content', maxWidth: 'none', minWidth: 0, cursor: 'pointer' }}
          >
            {inner}
          </div>
        )
      },
    },
    {
      title: t('app.kuaizhizao.workOrder.colSourceOrder'),
      dataIndex: 'sales_order_code',
      hideInTable: true,
      hideInSearch: false,
      fieldProps: { placeholder: t('app.kuaizhizao.workOrder.formSourceOrderPlaceholder') },
    },
    ...(executionConfig?.show_customer_name
      ? [
          {
            title: t('app.kuaizhizao.workOrder.colCustomer'),
            dataIndex: 'customer_name',
            key: 'customer_name',
            width: 140,
            minWidth: 140,
            uniTableKeepWidth: true,
            resizable: false,
            ellipsis: true,
            hideInSearch: false,
            fieldProps: {
              placeholder: t('app.kuaizhizao.workOrder.formCustomerNamePlaceholder'),
            },
            render: (_: unknown, record: WorkOrder) =>
              isWorkOrderGroupListRow(record) ? null : (
                <Typography.Text ellipsis={{ tooltip: true }}>
                  {record.customer_name?.trim() || '—'}
                </Typography.Text>
              ),
          } as ProColumns<WorkOrder>,
        ]
      : []),
    {
      title: t('app.kuaizhizao.workOrder.colPriority'),
      dataIndex: 'priority',
      width: 100,
      sorter: true,
      hideInTable: true,
      hideInSearch: false,
      valueType: 'select',
      valueEnum: {
        low: { text: t('app.kuaizhizao.workOrder.priorityLow') },
        normal: { text: t('app.kuaizhizao.workOrder.priorityNormal') },
        high: { text: t('app.kuaizhizao.workOrder.priorityHigh') },
        urgent: { text: t('app.kuaizhizao.workOrder.priorityUrgent') },
      },
    },
    {
      title: t('app.kuaizhizao.workOrder.colPlannedRange'),
      key: 'plannedRange',
      dataIndex: 'planned_start_date',
      ...UNI_TABLE_STACKED_BADGE_DATETIME_COLUMN_DEFAULTS,
      sorter: true,
      hideInSearch: true,
      render: (_, record) =>
        isWorkOrderGroupListRow(record) ? null : <WorkOrderPlannedRangeCell record={record} />,
    },
    {
      title: t('app.kuaizhizao.workOrder.colPlannedStart'),
      dataIndex: 'planned_start_date',
      valueType: 'dateTime',
      hideInTable: true,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('app.kuaizhizao.workOrder.colPlannedStartSearch'),
      dataIndex: 'planned_start_date',
      valueType: 'dateRange',
      width: 160,
      hideInTable: true,
      hideInSearch: false,
      fieldProps: { placeholder: [t('app.kuaizhizao.workOrder.formDateRangeStart'), t('app.kuaizhizao.workOrder.formDateRangeEnd')], style: { width: '100%' } },
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.workOrder.colPlannedEnd'),
      dataIndex: 'planned_end_date',
      valueType: 'dateTime',
      hideInTable: true,
      hideInSearch: true,
      sorter: true,
    },
    {
      title: t('app.kuaizhizao.workOrder.colPlannedEndSearch'),
      dataIndex: 'planned_end_date',
      valueType: 'dateRange',
      width: 160,
      hideInTable: true,
      hideInSearch: false,
      fieldProps: { placeholder: [t('app.kuaizhizao.workOrder.formDateRangeStart'), t('app.kuaizhizao.workOrder.formDateRangeEnd')], style: { width: '100%' } },
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.workOrder.colCompletionProgress'),
      dataIndex: 'downstream_push_progress',
      ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
      render: (_, record) => {
        // 工单组无独立完工进度，避免展示误导的 0%
        if (isWorkOrderGroupListRow(record)) return null
        const percent = resolveDownstreamPushPercent(record.downstream_push_progress)
        return (
          <DocumentPushProgressBar
            percent={percent}
            tooltip={t('app.kuaizhizao.workOrder.completionProgressTooltip', {
              percent: Math.round(percent),
            })}
          />
        )
      },
    },
    ...buildDocumentAuditColumns<WorkOrder>(t).map((col) => ({
      ...col,
      render: (text: any, record: WorkOrder, index: number, action: any) => {
        if (isWorkOrderGroupListRow(record)) return null
        const original = (col as { render?: Function }).render
        return original ? original(text, record, index, action) : text
      },
    })),
    {
      ...workOrderAuditColumn,
      render: (_: unknown, record: WorkOrder) => {
        if (isWorkOrderGroupListRow(record)) return null
        const original = workOrderAuditColumn.render as
          | ((text: unknown, record: WorkOrder, index: number, action: unknown) => React.ReactNode)
          | undefined
        return original ? original(_, record, 0, undefined) : null
      },
    },
    {
      title: t('app.kuaizhizao.workOrder.colLifecycle'),
      key: 'lifecycle',
      dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
      fixed: 'right' as const,
      hideInSearch: false,
      valueType: 'select',
      valueEnum: workOrderLifecycleValueEnum,
      render: (_, record) => {
        // 工单组无独立执行状态，避免展示误导的草稿
        if (isWorkOrderGroupListRow(record)) return null
        return renderWorkOrderListLifecycle(record)
      },
    },
    ...workOrderCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      valueType: 'option',
      fixed: 'right' as const,
      hideInSearch: true,
      render: (_, record) => {
        const rowKind = record.row_kind || 'work_order'
        if (rowKind === 'rework' || rowKind === 'outsource') {
          return null
        }
        if (rowKind === 'work_order_group') {
          const groupId = resolveWorkOrderGroupIdFromListRow(record)
          if (groupId == null) return null
          return [
              <Button
                {...rowActionKind('skip')}
                {...rowActionLabelKeep()}
                key="dissolve-group"
                type="link"
                size="small"
                danger
                icon={dissolveWorkOrderGroupIcon}
                loading={dissolveGroupLoading}
                onClick={() => handleDissolveGroups([groupId])}
              >
                {t('app.kuaizhizao.workOrder.actionDissolveGroup')}
              </Button>,
            ];
        }

        const rawStatus = record.status || ''
        const isDraft = ['draft', '草稿'].includes(rawStatus)
        const isReleased = ['released', '已下达'].includes(rawStatus)
        const isInProgress = ['in_progress', '执行中'].includes(rawStatus)
        const isCompleted = ['completed', '已完成'].includes(rawStatus)
        const isCancelled = ['cancelled', '已取消'].includes(rawStatus)
        const isSplit = ['split', '已拆分'].includes(rawStatus)
        const isSplitChild = rowKind === 'split'
        const splitChildren = (record.children || []).filter(
          (c) => (c.row_kind || 'work_order') === 'split',
        )
        const splitRemaining = Number(record.split_remaining_quantity)
        const hasSplitRemaining = isSplit && Number.isFinite(splitRemaining) && splitRemaining > 0
        const isTerminal = isCancelled || isSplit

        const hasWork = Number(record.completed_quantity || 0) > 0

        // 撤回下达：以后端 capabilities.revoke 为准（含报工/领料/入库等下游单据）
        const canRevoke =
          record.capabilities?.revoke?.allowed === true &&
          (workOrderPerms.canAction?.('revoke') ?? false)

        // 撤回指定结束
        const canWithdrawManualComplete =
          record.capabilities?.withdraw_manual_complete?.allowed === true &&
          (workOrderPerms.canAction?.('revoke') ?? false)

        // 删除：优先后端 capabilities；拆分子单/无子主单仍走服务端特例
        const splitDeleteAllowed =
          (isSplitChild && isSplitChildRevocable(record)) ||
          (isSplit && splitChildren.length === 0)
        const canDelete =
          workOrderPerms.canDelete &&
          (record.capabilities?.delete?.allowed === true || splitDeleteAllowed)

        const canUnsplit =
          isSplit &&
          splitChildren.length > 0 &&
          splitChildren.every((c) => isSplitChildRevocable(c)) &&
          (workOrderPerms.canCreate ?? false)

        // 指定结束条件：非已完成且非终态
        const canComplete = !isCompleted && !isTerminal

        const canSplit =
          executionConfig?.split_enabled !== false && (isDraft || isReleased || hasSplitRemaining)
        const canFreeze = !isTerminal && !isCompleted
        const canSubmitRelease = workOrderPerms.canAction?.('submit') ?? false
        const canEditWorkOrder = record.capabilities?.update?.allowed === true
        const releaseAllowedByCapability = record.capabilities?.release?.allowed === true
        const releaseAllowedByAudit = isDraft && isWorkOrderPendingReleaseDisplay(record)
        const canRelease =
          isDraft &&
          canSubmitRelease &&
          (releaseAllowedByCapability || releaseAllowedByAudit)

        const executeDeleteClick = async () => {
          try {
            await workOrderApi.delete(record.id!.toString());
            messageApi.success('删除成功');
            invalidateStatistics();
            actionRef.current?.reload();
          } catch (error: any) {
            messageApi.error(error.message || '删除失败');
          }
        };

        const handleDeleteClick = () => {
          if (!canDelete) {
            const reason = record.capabilities?.delete?.reason;
            if (reason && !splitDeleteAllowed) {
              messageApi.warning(workOrderCapabilityReasonMessage(reason, t));
            }
            return;
          }
          getAntdModal().confirm({
            title: t('app.kuaizhizao.workOrder.modalConfirmDelete'),
            content: t('app.kuaizhizao.workOrder.modalDeleteContent'),
            onOk: () => executeDeleteClick(),
          });
        };

        const makeItem = (
          key: string,
          label: React.ReactNode,
          onClick: () => void,
          options?: { icon?: React.ReactNode; danger?: boolean; disabled?: boolean },
        ) => ({
          key,
          icon: options?.icon,
          label,
          danger: options?.danger,
          disabled: options?.disabled,
          onClick: ({ domEvent }: { domEvent?: { stopPropagation?: () => void } }) => {
            domEvent?.stopPropagation?.()
            if (options?.disabled) return
            onClick()
          },
        })

        const derivedItems: any[] = []
        if (!isTerminal) {
          derivedItems.push(
            makeItem('rework', t('app.kuaizhizao.workOrder.actionCreateRework'), () => handleCreateRework(record), { icon: <RetweetOutlined /> }),
          )
          if (isCompleted) {
            derivedItems.push(
              makeItem(
                'notifyInbound',
                t('app.kuaizhizao.workOrder.actionNotifyInbound'),
                () => {
                  void handleNotifyInbound(record)
                },
                { icon: <InboxOutlined /> },
              ),
            )
          } else {
            derivedItems.push(
              makeItem('outsource', t('app.kuaizhizao.workOrder.actionCreateOutsource'), () => handleCreateOutsource(record), {
                icon: <TeamOutlined />,
              }),
            )
          }
        }
        if (canSplit) {
          derivedItems.push(
            makeItem('split', hasSplitRemaining ? t('app.kuaizhizao.workOrder.actionSplitRemaining') : t('app.kuaizhizao.workOrder.actionSplit'), () => handleSplit(record), {
              icon: <SplitCellsOutlined />,
            }),
          )
        }
        if (canUnsplit) {
          derivedItems.push(
            makeItem('unsplit', t('app.kuaizhizao.workOrder.actionUnsplit'), () => handleUnsplit(record), {
              icon: <SplitCellsOutlined />,
              danger: true,
            }),
          )
        }

        const statusControlItems: any[] = []
        if (canRelease) {
          statusControlItems.push(
            makeItem('release', t('app.kuaizhizao.workOrder.actionRelease'), () => handleRelease(record), {
              icon: <SendOutlined />,
            }),
          )
        }
        if (canComplete) {
          statusControlItems.push(
            makeItem('complete', t('app.kuaizhizao.workOrder.actionComplete'), () => handleComplete(record), { icon: <StopOutlined /> }),
          )
        }
        if (canWithdrawManualComplete) {
          statusControlItems.push(
            makeItem(
              'withdrawManualComplete',
              t('app.kuaizhizao.workOrder.actionWithdrawManualComplete'),
              () => handleWithdrawManualComplete(record),
              { icon: <CloseCircleOutlined />, danger: true },
            ),
          )
        }
        if (canRevoke) {
          statusControlItems.push(
            makeItem('revoke', t('app.kuaizhizao.workOrder.actionRevoke'), () => handleRevoke(record), {
              icon: <CloseCircleOutlined />,
              danger: true,
            }),
          )
        }
        if (record.is_frozen) {
          statusControlItems.push(
            makeItem('unfreeze', t('app.kuaizhizao.workOrder.actionUnfreeze'), () => handleUnfreeze(record), { icon: <UnlockOutlined /> }),
          )
        } else if (canFreeze) {
          statusControlItems.push(
            makeItem('freeze', t('app.kuaizhizao.workOrder.actionFreeze'), () => handleFreeze(record), {
              icon: <LockOutlined />,
              danger: true,
            }),
          )
        }

        const dangerItems = [
          makeItem('delete', t('common.delete'), handleDeleteClick, {
            icon: <DeleteOutlined />,
            danger: true,
            disabled: !canDelete,
          }),
        ]

        const moreItems: any[] = []
        if (derivedItems.length) {
          moreItems.push({ type: 'group', label: t('app.kuaizhizao.workOrder.groupDerived'), children: derivedItems })
        }
        if (statusControlItems.length) {
          moreItems.push({ type: 'group', label: t('app.kuaizhizao.workOrder.groupStatusControl'), children: statusControlItems })
        }
        if (dangerItems.length) {
          moreItems.push({ type: 'group', label: t('app.kuaizhizao.workOrder.groupDanger'), children: dangerItems })
        }

        return (
          <Space size={0} wrap>
            <Button
              {...rowActionKind('read')}
              key="detail"
              type="link"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => handleDetail(record)}
            >
              {t('common.detail')}
            </Button>
            {canEditWorkOrder ? (
              <Button
                {...rowActionKind('update')}
                key="edit"
                type="link"
                size="small"
                icon={<EditOutlined />}
                onClick={() => handleEdit(record)}
              >
                {t('common.edit')}
              </Button>
            ) : null}
            {canRelease ? (
              <Button
                {...rowActionKind('release')}
                key="release"
                type="link"
                size="small"
                icon={<SendOutlined />}
                onClick={() => handleRelease(record)}
              >
                {t('app.kuaizhizao.workOrder.actionRelease')}
              </Button>
            ) : null}
            {moreItems.length > 0 ? (
              <Dropdown
                {...rowActionKind('skip')}
                key="more"
                trigger={['click']}
                menu={{ items: moreItems }}
              >
                <Button
                  {...rowActionKind('skip')}
                  type="text"
                  size="small"
                  className="ant-btn-row-action"
                  icon={<MoreOutlined />}
                >
                  {t('common.more')}
                </Button>
              </Dropdown>
            ) : null}
          </Space>
        )
      },
    },
  ], [
    t,
    dissolveGroupLoading,
    workOrderCustomFieldColumns,
    workOrderLifecycleValueEnum,
    WORK_ORDER_LIST_COLUMNS_REV,
    openWorkOrderReadinessModal,
    workOrderPerms,
    workOrderAuditEnabled,
    workOrderAuditColumn,
    handleWorkOrderAuditSuccess,
    executionConfig?.show_customer_name,
    executionConfig?.split_enabled,
    executionConfig?.quick_reporting_enabled,
  ])

  const workOrderTableBodyColSpan = useMemo(() => {
    const visibleDataCols = columns.filter((col) => !col.hideInTable).length
    return visibleDataCols + 2
  }, [columns])

  const operationPanelAnchorToRoot = useMemo(
    () => buildWorkOrderOperationPanelAnchorToRoot(operationExpandedRowKeys),
    [operationExpandedRowKeys],
  )

  const workOrderTableComponents = useMemo(() => {
    const Wrapper = React.forwardRef<
      HTMLTableSectionElement,
      React.HTMLAttributes<HTMLTableSectionElement>
    >((props, ref) => {
      const { children, ...rest } = props
      const rows: React.ReactNode[] = []
      React.Children.forEach(children, (child) => {
        rows.push(child)
        if (!React.isValidElement(child)) return
        const bodyRowKey = (child.props as { rowKey?: React.Key })?.rowKey
        const rowKeyStr =
          bodyRowKey != null ? String(bodyRowKey) : child.key != null ? String(child.key) : ''
        if (!rowKeyStr) return
        const panelRootKey = operationPanelAnchorToRoot.get(rowKeyStr)
        if (!panelRootKey) return
        const panelRecord =
          workOrderRowByKeyRef.current.get(panelRootKey) ??
          operationPanelRecordByKeyRef.current.get(panelRootKey)
        if (!panelRecord) return
        rows.push(
          <tr
            key={`${panelRootKey}__operation-cards`}
            className="wo-operation-cards-expand-row"
            data-row-key={`${panelRootKey}__operation-cards`}
          >
            <td
              colSpan={workOrderTableBodyColSpan}
              className="wo-operation-cards-expand-cell"
              style={
                {
                  '--wo-op-panel-inset-left': `${WO_TABLE_OPERATION_PANEL_INSET_LEFT}px`,
                  '--wo-op-panel-inset-right': `${WO_TABLE_OPERATION_PANEL_INSET_RIGHT}px`,
                } as React.CSSProperties
              }
              onClick={(e) => e.stopPropagation()}
            >
              {renderWorkOrderOperationCardsPanelRef.current(panelRecord)}
            </td>
          </tr>,
        )
      })
      return (
        <tbody ref={ref} {...rest}>
          {rows}
        </tbody>
      )
    })
    Wrapper.displayName = 'WorkOrderTableBodyWrapper'
    return { body: { wrapper: Wrapper } }
  }, [operationPanelAnchorToRoot, workOrderTableBodyColSpan])

  const workOrderTableRowClassName = useCallback(
    (record: WorkOrder) => {
      const key = getWorkOrderListRowKey(record)
      if (operationPanelAnchorToRoot.has(key)) {
        return 'wo-operation-panel-anchor-row'
      }
      if (highlightPlannedEndOverdue && isWorkOrderPlannedEndOverdue(record)) {
        return 'work-order-row-overdue'
      }
      return ''
    },
    [operationPanelAnchorToRoot, highlightPlannedEndOverdue],
  )

  const workOrderHighlightOverdueToolbar = useMemo(
    () => (
      <UniTableToolbarSwitch
        key="highlight-overdue-switch"
        checked={highlightPlannedEndOverdue}
        onChange={setHighlightPlannedEndOverdue}
        label={t('app.kuaizhizao.workOrder.highlightOverdue')}
      />
    ),
    [highlightPlannedEndOverdue, t],
  )

  const workOrderTableExpandable = useMemo(
    () => ({
      expandedRowKeys: workOrderTreeExpandedRowKeys,
      onExpandedRowsChange: handleWorkOrderTreeExpandChange,
      indentSize: 16,
      childrenColumnName: 'children',
      expandRowByClick: false,
    }),
    [workOrderTreeExpandedRowKeys, handleWorkOrderTreeExpandChange],
  )

  /** 较昨日对比：显示 +x / -x 格式 */
  const renderDOD = (today?: number, yesterday?: number) => {
    if (today === undefined || yesterday === undefined) return null;
    const diff = today - yesterday;
    const color = diff > 0 ? '#cf1322' : diff < 0 ? '#3f8600' : 'rgba(0, 0, 0, 0.45)';
    const text = diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '0';
    return (
      <span style={{ marginLeft: 8, fontSize: 13, color }}>
        <span style={{ color: 'rgba(0,0,0,0.45)' }}>{t('app.kuaizhizao.workOrder.statVsYesterday')}</span>{' '}
        {text}
      </span>
    );
  };

  /** 折线图渲染（与 StatCardTrendArea / 销售订单指标卡一致）；首屏空闲后再挂载 */
  const renderTrendChart = (data: { date: string; value: number }[] = [], color: string) => {
    if (!statChartsReady || !data || data.length === 0) return null
    return (
      <Suspense fallback={null}>
        <LazyStatTrendArea data={data} color={color} />
      </Suspense>
    )
  }

  const statCards: StatCard[] = statistics
    ? [
        {
          title: t('app.kuaizhizao.workOrder.statOverdue'),
          value: statistics.overdue_count ?? 0,
          description:
            statistics.overdue_count !== undefined &&
            statistics.yesterday_overdue_count !== undefined ? (
              <div>
                {t('app.kuaizhizao.workOrder.statTodayPrefix')}: {statistics.overdue_count}{' '}
                {renderDOD(statistics.overdue_count, statistics.yesterday_overdue_count)}
              </div>
            ) : undefined,
          valueStyle: { color: '#ff4d4f' },
          backgroundChart: renderTrendChart(statistics.trend_overdue ?? [], '#ff4d4f'),
          onClick:
            (statistics.overdue_count ?? 0) > 0
              ? () => {
                  applyWorkOrderOverdueListFilter()
                }
              : undefined,
        },
        {
          title: t('app.kuaizhizao.workOrder.statCompletedToday'),
          value: statistics.completed_today_count ?? 0,
          description:
            statistics.completed_today_count !== undefined &&
            statistics.yesterday_completed_count !== undefined ? (
              <div>
                {t('app.kuaizhizao.workOrder.statTodayPrefix')}: {statistics.completed_today_count}{' '}
                {renderDOD(statistics.completed_today_count, statistics.yesterday_completed_count)}
              </div>
            ) : undefined,
          valueStyle: { color: token.colorPrimary },
          backgroundChart: renderTrendChart(statistics.trend_completed ?? [], token.colorPrimary),
          onClick:
            (statistics.completed_today_count ?? 0) > 0
              ? () => {
                  applyWorkOrderListLifecycleFilter('completed')
                }
              : undefined,
        },
        {
          title: t('app.kuaizhizao.workOrder.statTotalWip'),
          value: statistics.total_wip ?? 0,
          description:
            statistics.total_wip !== undefined && statistics.yesterday_wip !== undefined ? (
              <div>
                {t('app.kuaizhizao.workOrder.statTodayPrefix')}: {statistics.total_wip}{' '}
                {renderDOD(statistics.total_wip, statistics.yesterday_wip)}
              </div>
            ) : undefined,
          valueStyle: { color: '#2f54eb' },
          backgroundChart: renderTrendChart(statistics.trend_wip ?? [], '#2f54eb'),
          onClick:
            (statistics.total_wip ?? 0) > 0
              ? () => {
                  applyWorkOrderListLifecycleFilter('in_progress')
                }
              : undefined,
        },
        {
          title: t('app.kuaizhizao.workOrder.statQualifiedOutputToday'),
          value: statistics.qualified_output_today ?? 0,
          description:
            statistics.qualified_output_today !== undefined &&
            statistics.yesterday_qualified_output !== undefined ? (
              <div>
                {t('app.kuaizhizao.workOrder.statTodayPrefix')}: {statistics.qualified_output_today}{' '}
                {renderDOD(statistics.qualified_output_today, statistics.yesterday_qualified_output)}
              </div>
            ) : undefined,
          valueStyle: { color: '#52c41a' },
          backgroundChart: renderTrendChart(statistics.trend_output ?? [], '#52c41a'),
        },
        {
          title: t('app.kuaizhizao.workOrder.statPendingRelease'),
          value: statistics.draft_count ?? 0,
          description:
            statistics.draft_count !== undefined &&
            statistics.yesterday_draft_count !== undefined ? (
              <div>
                {t('app.kuaizhizao.workOrder.statTodayPrefix')}: {statistics.draft_count}{' '}
                {renderDOD(statistics.draft_count, statistics.yesterday_draft_count)}
              </div>
            ) : undefined,
          valueStyle: { color: '#fa8c16' },
          backgroundChart: renderTrendChart(statistics.trend_draft ?? [], '#fa8c16'),
          onClick:
            (statistics.draft_count ?? 0) > 0
              ? () => {
                  applyWorkOrderListLifecycleFilter('draft')
                }
              : undefined,
        },
      ]
    : [
        {
          title: t('app.kuaizhizao.workOrder.statOverdue'),
          value: 0,
          valueStyle: { color: '#ff4d4f' },
        },
        {
          title: t('app.kuaizhizao.workOrder.statCompletedToday'),
          value: 0,
          valueStyle: { color: token.colorPrimary },
        },
        {
          title: t('app.kuaizhizao.workOrder.statTotalWip'),
          value: 0,
          valueStyle: { color: '#2f54eb' },
        },
        {
          title: t('app.kuaizhizao.workOrder.statQualifiedOutputToday'),
          value: 0,
          valueStyle: { color: '#52c41a' },
        },
        {
          title: t('app.kuaizhizao.workOrder.statPendingRelease'),
          value: 0,
          valueStyle: { color: '#fa8c16' },
        },
      ]

  const workOrderMainModalChildren = (
    <WorkOrderTabGroups enabled={isFormPage}>
        {!isEdit ? (
          <>
            {!isFormPage ? (
              <Col span={6}>
                <Form.Item label={t('app.kuaizhizao.workOrder.formCreateMode')} style={{ marginBottom: 24 }}>
                  <ThemedSegmented
                    block
                    className="form-field-segmented"
                    value={createWorkOrderMode}
                    onChange={(v) => {
                      const mode = v as 'normal' | 'peer_group'
                      setCreateWorkOrderMode(mode)
                      if (mode === 'peer_group') {
                        setSelectedOperations([])
                        const items = formRef.current?.getFieldValue('group_items')
                        if (!items?.length) {
                          formRef.current?.setFieldsValue({
                            group_items: [
                              { ...EMPTY_PEER_GROUP_ITEM },
                              { ...EMPTY_PEER_GROUP_ITEM },
                            ],
                          })
                        }
                      } else {
                        setSelectedOperations([])
                        formRef.current?.setFieldsValue({
                          process_route_id: undefined,
                          operations: undefined,
                          allow_operation_jump: false,
                          over_report_mode: 'none',
                          over_report_value: 0,
                        })
                      }
                    }}
                    options={[
                      { label: t('app.kuaizhizao.workOrder.formCreateModeNormal'), value: 'normal' },
                      { label: t('app.kuaizhizao.workOrder.formCreateModePeerGroup'), value: 'peer_group' },
                    ]}
                  />
                </Form.Item>
              </Col>
            ) : null}
            {createWorkOrderMode === 'normal' ? (
              <CodeField
                pageCode="kuaizhizao-production-work-order"
                name="code"
                label={t('app.kuaizhizao.workOrder.colCode')}
                required={true}
                autoGenerateOnCreate={!isEdit}
                showGenerateButton={false}
                documentId={isEdit ? currentWorkOrder?.id : undefined}
                context={{}}
                colProps={{ span: 6 }}
              />
            ) : (
              <ProFormText
                name="group_name"
                label={t('app.kuaizhizao.workOrder.formGroupName')}
                placeholder={t('app.kuaizhizao.workOrder.formGroupNamePlaceholder')}
                colProps={{ span: 6 }}
              />
            )}
          </>
        ) : (
          <>
            <CodeField
              pageCode="kuaizhizao-production-work-order"
              name="code"
              label={t('app.kuaizhizao.workOrder.colCode')}
              required={true}
              autoGenerateOnCreate={false}
              showGenerateButton={false}
              documentId={isEdit ? currentWorkOrder?.id : undefined}
              context={{}}
              colProps={{ span: 6 }}
            />
          </>
        )}
        <ProFormText name="production_mode" initialValue="MTS" hidden />

        {!isEdit && createWorkOrderMode === 'peer_group' && (
          <Col span={24}>
            <Suspense fallback={<Spin />}>
              <LazyWorkOrderPeerGroupCreateDetail processRouteList={uniqueProcessRouteList} />
            </Suspense>
          </Col>
        )}

        {createWorkOrderMode === 'normal' && (
          <>
        <Col span={isFormPage ? 5 : isEdit ? 24 : 6}>
          <ProFormField
            name="product_id"
            label={
              isEdit ? (
                t('app.kuaizhizao.workOrder.colProduct')
              ) : (
                <FormFieldTitleSegmentedRow title={t('app.kuaizhizao.workOrder.colProduct')}>
                  <ThemedSegmented
                    className={FORM_FIELD_TITLE_SEGMENTED_CLASS}
                    size="small"
                    value={onlyShowMake ? 'make' : 'all'}
                    onChange={(v) => setOnlyShowMake(v === 'make')}
                    options={[
                      { label: t('app.kuaizhizao.workOrder.formSegmentMake'), value: 'make' },
                      { label: t('app.kuaizhizao.workOrder.formSegmentAll'), value: 'all' },
                    ]}
                  />
                </FormFieldTitleSegmentedRow>
              )
            }
            rules={[{ required: true, message: t('app.kuaizhizao.workOrder.formSelectProduct') }]}
            formItemProps={{ style: { marginBottom: 24 } }}
            renderFormItem={(_, { onChange: notifyProForm }) => (
              <Suspense fallback={<Spin style={{ margin: '12px 0' }} />}>
                <LazyUniMaterialSelect
                  embedInProFormField
                  proFormFieldOnChange={
                    notifyProForm as (value: number | number[] | undefined) => void
                  }
                  name="product_id"
                  placeholder={t('app.kuaizhizao.workOrder.formSelectProduct')}
                  disabled={isEdit}
                  sourceType={onlyShowMake ? 'Make' : undefined}
                  hostResource={KUAIZHIZAO_DOC_HOST.workOrder}
                  fallbackOption={
                    isEdit && currentWorkOrder?.product_id
                      ? {
                          value: currentWorkOrder.product_id,
                          label:
                            `${currentWorkOrder.product_code || ''} - ${currentWorkOrder.product_name || ''}`.trim() ||
                            String(currentWorkOrder.product_id),
                        }
                      : undefined
                  }
                  onChange={async (value, material) => {
                formRef.current?.setFieldsValue({ product_bom_version: undefined })
                if (value) {
                  const productId = Number(value)
                  setFormProductMaterial(null)
                  // 选料后按 id 重拉物料，计划数量单位用该物料的基础单位名称
                  let resolved =
                    material && !Array.isArray(material) ? (material as Material) : undefined
                  if (Number.isFinite(productId) && productId > 0) {
                    const mats = await resolveMaterialFormReference(KUAIZHIZAO_DOC_HOST.workOrder, [
                      productId,
                    ])
                    if (mats[0]) resolved = mats[0]
                  }
                  if (resolved) {
                    setFormProductMaterial(resolved)
                    mergeProductCache([resolved])
                    const sourceType = resolved.sourceType || (resolved as any).source_type
                    setSelectedMaterialSourceInfo(resolveMaterialSourceValidation(sourceType, t))
                    if (resolved.uuid) {
                      loadProcessRouteForMaterial(resolved.uuid)
                    }
                  } else {
                    setSelectedMaterialSourceInfo(null)
                    setFormProductMaterial(null)
                  }
                } else {
                  setSelectedMaterialSourceInfo(null)
                  setFormProductMaterial(null)
                }
                void scheduleWorkOrderBomPreview('product')
                  }}
                />
              </Suspense>
            )}
          />
        </Col>
        {selectedMaterialSourceInfo?.sourceType === 'Configure' && !isEdit && (
          <ProFormText
            name="variant_attributes"
            label={t('app.kuaizhizao.workOrder.formAttributes')}
            placeholder={t('app.kuaizhizao.workOrder.formAttributesPlaceholder')}
            rules={[
              { required: true, message: t('app.kuaizhizao.workOrder.formAttributesRequired') },
              {
                validator: (_, value) => {
                  if (!value) return Promise.resolve()
                  try {
                    const parsed = typeof value === 'string' ? JSON.parse(value) : value
                    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
                      return Promise.reject(
                        new Error(t('app.kuaizhizao.workOrder.formAttributesJsonInvalid'))
                      )
                    }
                    return Promise.resolve()
                  } catch {
                    return Promise.reject(
                      new Error(t('app.kuaizhizao.workOrder.formAttributesJsonFormatInvalid'))
                    )
                  }
                },
              },
            ]}
            colProps={{ span: 12 }}
          />
        )}

        <ProFormDigit
          name="quantity"
          label={(() => {
            const code = String(formProductMaterial?.baseUnit ?? '').trim()
            if (!code) return t('app.kuaizhizao.workOrder.colPlannedQty')
            return `${t('app.kuaizhizao.workOrder.colPlannedQty')}（${code}）`
          })()}
          placeholder={t('app.kuaizhizao.workOrder.formEnter')}
          min={0}
          precision={quantityDecimals}
          fieldProps={{
            formatter: (value) => {
              if (value === undefined || value === null || value === '') return '';
              const n = Number(value);
              return Number.isFinite(n) ? formatQuantity(n) : String(value);
            },
            parser: (display) => {
              if (display === undefined || display === null || display === '') return display as '';
              const n = Number(String(display).replace(/,/g, ''));
              return Number.isFinite(n) ? n : (display as string);
            },
            onChange: (value) => {
              const qty = Number(value)
              void scheduleWorkOrderBomPreview('quantity', {
                quantity: Number.isFinite(qty) ? qty : undefined,
              })
            },
          }}
          rules={[{ required: true, message: t('app.kuaizhizao.workOrder.formPlannedQtyRequired') }]}
          colProps={{ span: 6 }}
        />
        <ProFormSelect
          name="product_bom_version"
          label={t('app.kuaizhizao.workOrder.formProductBomVersion')}
          placeholder={t('app.kuaizhizao.workOrder.formSelect')}
          options={productBomVersionOptions}
          rules={[
            { required: true, message: t('app.kuaizhizao.workOrder.formProductBomVersionRequired') },
          ]}
          fieldProps={{
            showSearch: true,
            allowClear: false,
            optionFilterProp: 'label',
            disabled: !formProductMaterial?.id,
            onChange: (value) => {
              void scheduleWorkOrderBomPreview('bom_version', {
                product_bom_version: value != null ? String(value) : null,
              })
            },
          }}
          colProps={{ span: 6 }}
        />
        <ProFormSelect
          name="priority"
          label={t('app.kuaizhizao.workOrder.colPriority')}
          options={[
            { label: t('app.kuaizhizao.workOrder.priorityLow'), value: 'low' },
            { label: t('app.kuaizhizao.workOrder.priorityNormal'), value: 'normal' },
            { label: t('app.kuaizhizao.workOrder.priorityHigh'), value: 'high' },
            { label: t('app.kuaizhizao.workOrder.priorityUrgent'), value: 'urgent' },
          ]}
          initialValue="normal"
          colProps={{ span: 6 }}
        />
        <ProFormDatePicker
          name="planned_start_date"
          label={t('app.kuaizhizao.workOrder.colPlannedStart')}
          placeholder={t('app.kuaizhizao.workOrder.formSelect')}
          required
          rules={[{ required: true, message: t('app.kuaizhizao.workOrder.formPlannedStartRequired') }]}
          colProps={{ span: 6 }}
          formItemProps={{
            ...formDateFormItemProps,
            extra: workOrderPlannedDatesLocked
              ? t('app.kuaizhizao.workOrder.formPlannedDatesLocked')
              : formDateFormItemProps?.extra,
          }}
          fieldProps={{
            showTime: true,
            style: { width: '100%' },
            format: 'YYYY-MM-DD HH:mm:ss',
            disabled: workOrderPlannedDatesLocked,
          }}
        />
        <ProFormDatePicker
          name="planned_end_date"
          label={t('app.kuaizhizao.workOrder.colPlannedEnd')}
          placeholder={t('app.kuaizhizao.workOrder.formSelect')}
          required
          rules={[{ required: true, message: t('app.kuaizhizao.workOrder.formPlannedEndRequired') }]}
          colProps={{ span: 6 }}
          formItemProps={{
            ...formDateFormItemProps,
            extra: workOrderPlannedDatesLocked
              ? t('app.kuaizhizao.workOrder.formPlannedDatesLocked')
              : formDateFormItemProps?.extra,
          }}
          fieldProps={buildFutureDateShortcutFieldProps({
            getForm: () => formRef.current,
            fieldName: 'planned_end_date',
            baseFieldName: 'planned_start_date',
            t,
            fieldProps: {
              showTime: true,
              style: { width: '100%' },
              format: 'YYYY-MM-DD HH:mm:ss',
              disabled: workOrderPlannedDatesLocked,
            },
          })}
        />
        <ProFormDatePicker
          name="required_date"
          label={t('app.kuaizhizao.workOrder.formRequiredDate')}
          placeholder={t('app.kuaizhizao.workOrder.formSelect')}
          colProps={{ span: 6 }}
          fieldProps={{ style: { width: '100%' } }}
        />

        <Col span={isFormPage ? 5 : 24}>
          <Form.Item name="process_route_id" label={t('app.kuaizhizao.workOrder.colProcessRoute')} style={{ marginBottom: 16 }}>
            <UniDropdown
              placeholder={t('app.kuaizhizao.workOrder.formProcessRoutePlaceholder')}
              options={uniqueProcessRouteList.map(route => ({
                label: `${route.code} - ${route.name}`,
                value: route.id,
              }))}
              disabled={isEdit && String(currentWorkOrder?.status || '') !== 'draft'}
              showSearch
              allowClear
              advancedSearch={{
                label: t('app.kuaizhizao.workOrder.formAdvancedSearch'),
                fields: [
                  { name: 'code', label: t('app.kuaizhizao.workOrder.formProcessRouteCode') },
                  { name: 'name', label: t('app.kuaizhizao.workOrder.formProcessRouteName') },
                ],
                onSearch: async (values) => {
                  try {
                    const res = await processRouteApi.list({ ...values, limit: 100 });
                    const list = Array.isArray(res) ? res : (res as any)?.data || [];
                    return list.map((r: any) => ({
                      value: r.id,
                      label: `${r.code ?? ''} - ${r.name ?? ''}`.trim() || String(r.id),
                    }));
                  } catch {
                    return [];
                  }
                },
              }}
              onChange={async (value) => {
                if (value) {
                  try {
                    const route = uniqueProcessRouteList.find(r => r.id === value)
                    if (!route || !route.uuid) {
                      setCreateProcessRouteId(undefined)
                      messageApi.warning(t('app.kuaizhizao.workOrder.msgProcessRouteNotFound'))
                      return
                    }
                    setCreateProcessRouteId(Number(value))
                    const routeDetail = await processRouteApi.get(route.uuid)
                    let routeJump = Boolean(
                      (routeDetail as any)?.allow_operation_jump ??
                        (routeDetail as any)?.allowOperationJump ??
                        false,
                    )
                    // 当前产品若有产品工艺且指向该路线，优先用产品工艺的「允许工序跳转」
                    try {
                      const productId = formRef.current?.getFieldValue('product_id')
                      const mat =
                        (productId != null
                          ? productList.find((p: any) => Number(p.id) === Number(productId))
                          : null) ?? formProductMaterial
                      const matUuid = (mat as any)?.uuid
                      if (matUuid) {
                        const pp = await productProcessApi.get(String(matUuid))
                        if (
                          pp?.processRouteId != null &&
                          Number(pp.processRouteId) === Number(value)
                        ) {
                          routeJump = Boolean(pp.allowOperationJump)
                        }
                      }
                    } catch {
                      // 忽略产品工艺读取失败，回退路线开关
                    }
                    formRef.current?.setFieldsValue({ allow_operation_jump: routeJump })
                    const operations = parseOperationSequence(
                      routeDetail?.operation_sequence,
                      operationList
                    )
                    if (operations.length > 0) {
                      setSelectedOperations(
                        operations.map((op: any) => {
                          const { id: _woOpId, ...rest } = op
                          return {
                            ...rest,
                            is_node_operation: false,
                            allow_jump: routeJump,
                          }
                        }),
                      )
                      formRef.current?.setFieldsValue({
                        operations: operations.map((op: any) => op.operation_id),
                      })
                      messageApi.success(
                        t('app.kuaizhizao.workOrder.msgOperationsLoaded', { count: operations.length })
                      )
                    } else {
                      setSelectedOperations([])
                      formRef.current?.setFieldsValue({ operations: undefined })
                      if (routeDetail?.operation_sequence) {
                        messageApi.warning(t('app.kuaizhizao.workOrder.msgProcessRouteParseFailed'))
                      } else {
                        messageApi.warning(t('app.kuaizhizao.workOrder.msgProcessRouteNoSequence'))
                      }
                    }
                  } catch (error: any) {
                    console.error('获取工艺路线工序失败:', error)
                    messageApi.error(error.message || t('app.kuaizhizao.workOrder.msgLoadProcessRouteOpsFailed'))
                    setCreateProcessRouteId(undefined)
                    setSelectedOperations([])
                    formRef.current?.setFieldsValue({ operations: undefined })
                  }
                } else {
                  setCreateProcessRouteId(undefined)
                  formRef.current?.setFieldsValue({
                    allow_operation_jump: false,
                  })
                }
              }}
            />
          </Form.Item>
        </Col>
        <UniWarehouseSelect
          name="warehouse_id"
          label={t('app.kuaizhizao.workOrder.formWarehouse')}
          placeholder={t('app.kuaizhizao.workOrder.formSelect')}
          hostResource={KUAIZHIZAO_DOC_HOST.workOrder}
          onChange={(_id, warehouse) => {
            formRef.current?.setFieldsValue({
              warehouse_name: warehouse?.name,
            })
          }}
        />
        <ProFormSelect
          name="manufacturing_department_id"
          label={t('app.kuaizhizao.workOrder.formManufacturingDepartment')}
          placeholder={t('app.kuaizhizao.workOrder.formSelect')}
          options={manufacturingDepartmentSelectOptions}
          fieldProps={{
            showSearch: true,
            allowClear: true,
            optionFilterProp: 'label',
            onChange: (value: number | undefined, option) => {
              const picked = Array.isArray(option) ? undefined : option
              const label = typeof picked?.label === 'string' ? picked.label : undefined
              formRef.current?.setFieldsValue({
                manufacturing_department_name: value == null ? undefined : label,
              })
            },
          }}
        />
        <ProForm.Item
          name="customer_id"
          label={t('app.kuaizhizao.workOrder.formCustomer')}
          style={{ marginBottom: 16 }}
        >
          <CustomerSelectDropdown
            hostResource={KUAIZHIZAO_DOC_HOST.workOrder}
            placeholder={t('app.kuaizhizao.workOrder.formSelect')}
            style={{ width: '100%' }}
            onCustomerPick={(customer) => {
              formRef.current?.setFieldsValue({
                customer_name: customer?.name,
              })
            }}
          />
        </ProForm.Item>
        <ProFormText
          name="customer_order_no"
          label={t('app.kuaizhizao.workOrder.formCustomerOrderNo')}
          placeholder={t('app.kuaizhizao.workOrder.formEnter')}
          colProps={{ span: 6 }}
        />
        <div style={{ display: 'none' }}>
          <ProFormText name="warehouse_name" />
          <ProFormText name="manufacturing_department_name" />
          <ProFormText name="customer_name" />
        </div>
        {!isFormPage ? (
          <>
        <Col span={12}>
          <Form.Item
            name="over_report_mode"
            label={t('app.kuaizhizao.workOrder.formDefaultOverReport')}
            initialValue="none"
            style={{ marginBottom: 24 }}
          >
            <ThemedSegmented
              className="form-field-segmented"
              style={{ width: 'fit-content', maxWidth: '100%' }}
              options={[
                { label: t('field.operation.overReportModeNone'), value: 'none' },
                { label: t('field.operation.overReportModeFixed'), value: 'fixed' },
                { label: t('field.operation.overReportModePercent'), value: 'percent' },
              ]}
            />
          </Form.Item>
        </Col>
        <ProFormDependency name={['over_report_mode']}>
          {({ over_report_mode }) => (
            <ProFormDigit
              name="over_report_value"
              label={formLabelWithHint(
                t('field.operation.overReportValue'),
                t('field.operation.overReportValueExtra')
              )}
              placeholder={t('app.kuaizhizao.workOrder.formEnter')}
              colProps={{ span: 12 }}
              min={0}
              max={over_report_mode === 'percent' ? 100 : undefined}
              fieldProps={{
                precision: 4,
                max: over_report_mode === 'percent' ? 100 : undefined,
              }}
            />
          )}
        </ProFormDependency>
          </>
        ) : null}
        {!isFormPage ? (
        <ProFormSwitch
          name="allow_operation_jump"
          label={formLabelWithHint(
            t('app.kuaizhizao.workOrder.colAllowOpJump'),
            t('app.kuaizhizao.workOrder.formAllowOpJumpExtra')
          )}
          initialValue={false}
          colProps={{ span: 12 }}
        />
        ) : null}
        {!isEdit && createWorkOrderMode === 'normal' && (
          <ProFormDependency name={['product_id']}>
            {({ product_id }) => (
              <WorkOrderTrackingFields
                formRef={formRef}
                productId={product_id}
                productList={productList}
                disabled={isEdit}
              />
            )}
          </ProFormDependency>
        )}
        {isEdit && createWorkOrderMode === 'normal' && (
          <ProFormDependency name={['product_id']}>
            {({ product_id }) => (
              <WorkOrderTrackingEditFields
                productId={product_id ?? currentWorkOrder?.product_id}
                productList={productList}
                workOrderStatus={currentWorkOrder?.status}
              />
            )}
          </ProFormDependency>
        )}
        {isFormPage ? (
          <div className="wo-tab-basic-full">
            <CustomFieldsFormSection
              customFields={workOrderFormCustomFields}
              customFieldValues={workOrderFormCustomFieldValues}
              gridColumns={5}
            />
          </div>
        ) : (
        <CustomFieldsFormSection
          customFields={workOrderFormCustomFields}
          customFieldValues={workOrderFormCustomFieldValues}
          gridColumns={4}
        />
        )}
        {isFormPage ? <span data-wo-section="lines" hidden /> : null}
        <Form.Item name="operations" hidden />
        {isFormPage ? (
          <Col span={24}>
            <Tabs
              className="wo-form-line-tabs"
              items={[
                {
                  key: 'operations',
                  label: t('app.kuaizhizao.workOrder.formOperationsSection'),
                  children: (
                    <>
                      <Suspense
                        fallback={
                          <div style={{ padding: 24, textAlign: 'center' }}>
                            <Spin />
                          </div>
                        }
                      >
                        <LazyWorkOrderOperationsEditTable
                          hideSectionTitle
                          workshopOptions={(workshopList || []).flatMap((item: any) => {
                            const id = Number(item?.id)
                            if (!Number.isInteger(id) || id <= 0) return []
                            const label = String(item?.name ?? item?.code ?? '').trim()
                            return [{ value: id, label: label || String(id) }]
                          })}
                          equipmentOptions={(equipmentList || []).flatMap((item: any) => {
                            const id = Number(item?.id)
                            if (!Number.isInteger(id) || id <= 0) return []
                            const label = `${item.code ?? ''} ${item.name ?? ''}`.trim()
                            return [{ value: id, label: label || String(id) }]
                          })}
                          personnelOptions={personnelOptions}
                          rows={selectedOperations.map((op: any, idx: number) => ({
                            key: op.id != null ? `woo-${op.id}` : `new-${op.operation_id ?? idx}`,
                            ...op,
                          }))}
                          onChange={(rows) =>
                            setSelectedOperations(
                              rows.map((row, idx) => ({
                                ...row,
                                sequence: idx + 1,
                              })),
                            )
                          }
                          onAdd={() => {
                            setCreateAddOperationUuids([])
                            setCreateAddOperationsModalVisible(true)
                          }}
                          disabled={
                            isEdit &&
                            ['completed', 'cancelled', 'split'].includes(String(currentWorkOrder?.status || ''))
                          }
                          headerLeft={(
                            <div className="wo-ops-meta-row">
                              <Form.Item
                                name="over_report_mode"
                                layout="horizontal"
                                colon={false}
                                label={t('app.kuaizhizao.workOrder.formDefaultOverReport')}
                                initialValue="none"
                              >
                                <ThemedSegmented
                                  className="form-field-segmented"
                                  block={false}
                                  options={[
                                    { label: t('field.operation.overReportModeNone'), value: 'none' },
                                    { label: t('field.operation.overReportModeFixed'), value: 'fixed' },
                                    { label: t('field.operation.overReportModePercent'), value: 'percent' },
                                  ]}
                                />
                              </Form.Item>
                              <ProFormDependency name={['over_report_mode']}>
                                {({ over_report_mode }) => (
                                  <ProFormDigit
                                    name="over_report_value"
                                    layout="horizontal"
                                    colon={false}
                                    label={formLabelWithHint(
                                      t('field.operation.overReportValue'),
                                      t('field.operation.overReportValueExtra')
                                    )}
                                    placeholder={t('app.kuaizhizao.workOrder.formEnter')}
                                    min={0}
                                    max={over_report_mode === 'percent' ? 100 : undefined}
                                    width={96}
                                    fieldProps={{
                                      precision: 4,
                                      max: over_report_mode === 'percent' ? 100 : undefined,
                                      style: { width: 96 },
                                    }}
                                  />
                                )}
                              </ProFormDependency>
                              <ProFormSwitch
                                name="allow_operation_jump"
                                layout="horizontal"
                                colon={false}
                                label={formLabelWithHint(
                                  t('app.kuaizhizao.workOrder.colAllowOpJump'),
                                  t('app.kuaizhizao.workOrder.formAllowOpJumpExtra')
                                )}
                                initialValue={false}
                              />
                            </div>
                          )}
                        />
                      </Suspense>
                    </>
                  ),
                },
                {
                  key: 'bom',
                  label: t('app.kuaizhizao.workOrder.formBomLinesSection'),
                  children: (
                    <Suspense fallback={<Spin />}>
                      <LazyWorkOrderBomLinesDetail
                        hideSectionTitle
                        rows={bomFormLines}
                        onChange={setBomFormLines}
                        onAdd={workOrderBomFormReadOnly ? undefined : openBomLineAddModal}
                        readOnly={workOrderBomFormReadOnly}
                      />
                    </Suspense>
                  ),
                },
              ]}
            />
          </Col>
        ) : (
          <>
        <Col span={24}>
          <Suspense fallback={<Spin />}>
            <LazyWorkOrderBomLinesDetail
              rows={bomFormLines}
              onChange={setBomFormLines}
              onAdd={workOrderBomFormReadOnly ? undefined : openBomLineAddModal}
              readOnly={workOrderBomFormReadOnly}
            />
          </Suspense>
        </Col>
        <Form.Item
          label={t('app.kuaizhizao.workOrder.colOperations')}
          colon
          style={{
            gridColumn: '1 / -1',
            marginBottom: 24,
            width: '100%',
            minWidth: 0,
            paddingLeft: 8,
            paddingRight: 8,
          }}
        >
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden', boxSizing: 'border-box' }}>
            <Suspense
              fallback={
                <div style={{ padding: 24, textAlign: 'center' }}>
                  <Spin />
                </div>
              }
            >
              <LazyCreateWorkOrderOperationsList
                selectedOperations={selectedOperations}
                setSelectedOperations={setSelectedOperations}
                operationList={operationList}
                formRef={formRef}
                disabled={
                  isEdit && ['completed', 'cancelled', 'split'].includes(String(currentWorkOrder?.status || ''))
                }
              />
            </Suspense>
          </div>
          {(!isEdit ||
            !['completed', 'cancelled', 'split'].includes(String(currentWorkOrder?.status || ''))) && (
            <Button
              type="dashed"
              block
              icon={<PlusOutlined />}
              onClick={() => {
                setCreateAddOperationUuids([])
                setCreateAddOperationsModalVisible(true)
              }}
              style={{
                marginTop: 12,
                borderStyle: 'dashed',
                borderColor: 'var(--ant-color-primary)',
                color: 'var(--ant-color-primary)',
              }}
            >
              {t('app.kuaizhizao.workOrder.modalAddOperation')}
            </Button>
          )}
        </Form.Item>
          </>
        )}
        <ProFormTextArea
          name="remarks"
          label={t('common.remark')}
          placeholder={t('app.kuaizhizao.workOrder.formOptionalPlaceholder')}
          fieldProps={{ rows: 3 }}
          colProps={{ span: 24 }}
        />
        {isFormPage ? <span data-wo-section="attachments" hidden /> : null}
        <DocumentAttachmentsField
          category="work_order_attachments"
          label={isFormPage ? false : t('app.kuaizhizao.workOrder.colAttachments')}
        />
          </>
        )}

        {!isEdit && createWorkOrderMode === 'peer_group' && (
          <>
            <ProFormDatePicker
              name="planned_start_date"
              label={t('app.kuaizhizao.workOrder.colPlannedStart')}
              placeholder={t('app.kuaizhizao.workOrder.formSelect')}
              required
              rules={[{ required: true, message: t('app.kuaizhizao.workOrder.formPlannedStartRequired') }]}
              colProps={{ span: 12 }}
              fieldProps={{ style: { width: '100%' } }}
            />
            <ProFormDatePicker
              name="planned_end_date"
              label={t('app.kuaizhizao.workOrder.colPlannedEnd')}
              placeholder={t('app.kuaizhizao.workOrder.formSelect')}
              required
              rules={[{ required: true, message: t('app.kuaizhizao.workOrder.formPlannedEndRequired') }]}
              colProps={{ span: 12 }}
              fieldProps={buildFutureDateShortcutFieldProps({
                getForm: () => formRef.current,
                fieldName: 'planned_end_date',
                baseFieldName: 'planned_start_date',
                t,
                fieldProps: { style: { width: '100%' } },
              })}
            />
          </>
        )}
    </WorkOrderTabGroups>
  )

  const workOrderFormPageHeader = (
    <>
      <Space align="center" size={8}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          aria-label={t('common.back')}
          onClick={leaveWorkOrderFormPage}
        />
        <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
          {isCreatePage
            ? t('app.kuaizhizao.workOrder.modalCreate')
            : t('app.kuaizhizao.workOrder.modalEdit')}
        </Typography.Title>
      </Space>
      <DocumentFormPageHeaderActions
        onCancel={leaveWorkOrderFormPage}
        onSaveDraft={() => void formRef.current?.submit?.()}
        onPrimarySubmit={() => void formRef.current?.submit?.()}
        isCreatePage={isCreatePage}
        showSaveDraft={false}
        canSubmitAfterSave={false}
        showCommitSubmit={
          isCreatePage ||
          (currentWorkOrder != null &&
            ['', 'draft', '草稿', 'DRAFT'].includes(String(currentWorkOrder.status || '').trim()))
        }
        onCommitSubmit={() => {
          saveAndAuditAfterSaveRef.current = true
          void formRef.current?.submit?.()
        }}
      />
    </>
  )

  const workOrderMainFormModalProps = {
    title: isEdit ? t('app.kuaizhizao.workOrder.modalEdit') : t('app.kuaizhizao.workOrder.modalCreate'),
    loading: modalDataLoading,
    onFinish: handleSubmit,
    isEdit,
    formRef,
    grid: !isFormPage,
    onValuesChange: (changedValues: Record<string, unknown>, allValues: Record<string, unknown>) => {
      if (createWorkOrderMode !== 'normal' || workOrderBomFormReadOnly) return
      if (
        changedValues.product_id === undefined &&
        changedValues.quantity === undefined &&
        changedValues.product_bom_version === undefined
      ) {
        return
      }
      const reason =
        changedValues.product_id !== undefined
          ? 'product'
          : changedValues.quantity !== undefined
            ? 'quantity'
            : 'bom_version'
      const qty = allValues.quantity != null ? Number(allValues.quantity) : undefined
      void scheduleWorkOrderBomPreview(reason, {
        product_id:
          allValues.product_id != null ? Number(allValues.product_id) : undefined,
        quantity: qty != null && Number.isFinite(qty) ? qty : undefined,
        product_bom_version:
          allValues.product_bom_version != null ? String(allValues.product_bom_version) : null,
      })
    },
    onClose: () => {
      commitAfterSaveRef.current = false
      saveAndAuditAfterSaveRef.current = false
      if (isFormPage) {
        leaveWorkOrderFormPage()
        return
      }
      setModalVisible(false)
      setCurrentWorkOrder(null)
      setCreateWorkOrderMode('normal')
      setSelectedMaterialSourceInfo(null)
      setFormProductMaterial(null)
      setProductSourceData(null)
      setSelectedOperations([])
      setCreateProcessRouteId(undefined)
      setCreateAddOperationsModalVisible(false)
      setCreateAddOperationUuids([])
      resetWorkOrderFormFieldValues()
      formRef.current?.resetFields()
    },
    width: MODAL_CONFIG.LARGE_WIDTH,
    extraFooterAfter:
      createWorkOrderMode !== 'peer_group' &&
      (!isEdit ||
        (['', 'draft', '草稿', 'DRAFT'].includes(String(currentWorkOrder?.status || '').trim()) &&
          ['', '草稿', 'draft', 'DRAFT', '已驳回', '审核驳回', 'rejected', 'REJECTED'].includes(
            String(currentWorkOrder?.review_status || '').trim(),
          ))) ? (
        <Button
          onClick={() => {
            commitAfterSaveRef.current = true
            void formRef.current?.submit?.()
          }}
        >
          {t('common.submit')}
        </Button>
      ) : null,
  }

  return (
    <>
      <style>{`
        .work-order-row-overdue td.ant-table-cell {
          background: var(--ant-color-warning-bg) !important;
        }
        .wo-tab-basic {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          column-gap: 16px;
        }
        .wo-tab-basic > .ant-col,
        .wo-tab-basic > .ant-form-item {
          max-width: none !important;
          width: auto !important;
          flex: none !important;
          min-width: 0;
        }
        .wo-tab-basic > .ant-col-24,
        .wo-tab-basic > .wo-tab-basic-full {
          grid-column: 1 / -1;
        }
        .wo-form-line-tabs {
          margin-bottom: 24px;
        }
        .wo-form-line-tabs > .ant-tabs-nav {
          margin-bottom: 12px;
        }
        .wo-ops-table .uni-table-detail-header {
          align-items: center;
          flex-wrap: nowrap;
        }
        .wo-ops-meta-row {
          display: flex;
          align-items: center;
          flex-wrap: nowrap;
          gap: 16px;
          width: max-content;
          max-width: 100%;
        }
        .wo-ops-meta-row > * {
          flex: 0 0 auto;
          width: auto;
          min-width: 0;
        }
        .wo-ops-meta-row .ant-form-item {
          margin-bottom: 0;
          width: auto;
        }
        .wo-ops-meta-row .ant-form-item .ant-form-item-row {
          flex-flow: row nowrap;
          align-items: center;
          width: auto;
        }
        .wo-ops-meta-row .ant-form-item .ant-form-item-label {
          flex: 0 0 auto !important;
          width: auto !important;
          max-width: none !important;
          padding: 0 8px 0 0 !important;
          white-space: nowrap;
        }
        .wo-ops-meta-row .ant-form-item .ant-form-item-label > label {
          height: 32px;
        }
        .wo-ops-meta-row .ant-form-item .ant-form-item-control {
          flex: 0 0 auto !important;
          width: auto !important;
          max-width: none !important;
        }
        .wo-ops-meta-row .ant-form-item-control-input,
        .wo-ops-meta-row .ant-form-item-control-input-content {
          width: auto !important;
          max-width: none !important;
          flex: none !important;
        }
        .wo-ops-meta-row .ant-segmented {
          width: max-content !important;
          max-width: max-content !important;
        }
        .wo-ops-meta-row .ant-input-number {
          width: 96px !important;
        }
      `}</style>
      {isFormPage && createWorkOrderMode === 'normal' ? (
        <DocumentFormPageLayout header={workOrderFormPageHeader}>
          <Spin spinning={modalDataLoading}>
            <FormModalTemplate
              {...workOrderMainFormModalProps}
              embedded
              open
              submitHidden
            >
              {workOrderMainModalChildren}
            </FormModalTemplate>
          </Spin>
        </DocumentFormPageLayout>
      ) : null}
      {!isFormPage ? (
      <ListPageTemplate statCards={statCards}>
        <UniTable<WorkOrder>
          className="kuaizhizao-work-orders-table"
          scroll={{ scrollToFirstRowOnChange: false }}
          columnPersistenceId="apps.kuaizhizao.pages.production-execution.work-orders-width-v4"
          headerTitle={t('app.kuaizhizao.workOrder.pageTitle')}
          formRef={tableSearchFormRef}
          searchParamsRef={tableSearchParamsRef}
          actionRef={actionRef}
          rowKey={getWorkOrderListRowKey}
          columns={columns}
          showAdvancedSearch={true}
          skipFuzzyPinyinClientFilter
          pinnedTabsField={LIST_LIFECYCLE_STAGE_FIELD}
          pinnedTabsValueEnum={workOrderLifecycleValueEnum}
          rowClassName={workOrderTableRowClassName}
          components={workOrderTableComponents}
          expandable={workOrderTableExpandable}
          tanstackQuery={{
            queryKeyPrefix: ['kuaizhizao', 'work-orders', 'list'],
            staleTime: WORK_ORDER_LIST_STALE_MS,
            gcTime: 5 * 60 * 1000,
            prefetchNextPage: true,
            staleWhileRevalidate: false,
          }}
          request={handleWorkOrderTableRequest}
          onTableDataChange={syncWorkOrderListRowIndexFromTableData}
          showCreateButton={false}
          createButtonText={t('app.kuaizhizao.workOrder.actionCreateWorkOrder')}
          onCreate={handleCreate}
          toolBarButtonSize="middle"
          selectedRowKeys={selectedRowKeys}
          enableRowSelection
          rowSelectionGetCheckboxProps={(record) => ({
            disabled: !isWorkOrderListSelectableRow(record),
          })}
          onRowSelectionChange={setSelectedRowKeys}
          showDeleteButton
          deleteButtonText={t('common.delete')}
          showImportButton={true}
          onImport={handleListImport}
          importHeaders={workOrderImportTemplate.importHeaders}
          importExampleRow={workOrderImportTemplate.importExampleRow}
          importColumnOptions={workOrderImportTemplate.importColumnOptions}
          importFieldMap={workOrderImportTemplate.importHeaderMap}
          showExportButton
          onExport={async (type, keys, pageData) => {
            try {
              let items =
                type === 'currentPage' && pageData?.length
                  ? pageData
                  : await fetchAllListItems((p) =>
                      workOrderApi.list({ ...p, include_readiness: false }),
                    )
              if (type === 'selected' && keys?.length) {
                const selectedIds = new Set(
                  resolveWorkOrderIdsFromListRowKeys(keys, workOrderRowByKeyRef.current)
                )
                items = items.filter(
                  (d: WorkOrder) => d.id != null && selectedIds.has(Number(d.id))
                )
              }
              items = items.filter(
                (d: WorkOrder) => d.id != null && !isWorkOrderGroupListRow(d),
              )
              if (items.length === 0) {
                messageApi.warning(t('common.exportNoData'))
                return
              }
              const productionModeLabel = (mode?: string | null) => {
                if (mode === 'MTS') return t('app.kuaizhizao.workOrder.productionModeMTS')
                if (mode === 'MTO') return t('app.kuaizhizao.workOrder.productionModeMTO')
                return mode || ''
              }
              const manufacturingModeLabel = (mode?: string | null) => {
                if (mode === 'fabrication') return t('app.kuaizhizao.workOrder.manufacturingModeFabrication')
                if (mode === 'assembly') return t('app.kuaizhizao.workOrder.manufacturingModeAssembly')
                return mode || ''
              }
              const priorityLabel = (priority?: string | null) => {
                if (priority === 'low') return t('app.kuaizhizao.workOrder.priorityLow')
                if (priority === 'normal') return t('app.kuaizhizao.workOrder.priorityNormal')
                if (priority === 'high') return t('app.kuaizhizao.workOrder.priorityHigh')
                if (priority === 'urgent') return t('app.kuaizhizao.workOrder.priorityUrgent')
                return priority || ''
              }
              const exportColumns = [
                { key: 'code', title: t('app.kuaizhizao.workOrder.colCode') },
                { key: 'name', title: t('app.kuaizhizao.workOrder.colName') },
                { key: 'product_code', title: t('app.kuaizhizao.workOrder.colProductCode') },
                { key: 'product_name', title: t('app.kuaizhizao.workOrder.colProduct') },
                { key: 'quantity', title: t('common.quantity') },
                { key: 'completed_quantity', title: t('app.kuaizhizao.workOrder.colCompletedQty') },
                { key: 'qualified_quantity', title: t('app.kuaizhizao.workOrder.colQualifiedQty') },
                { key: 'unqualified_quantity', title: t('app.kuaizhizao.workOrder.colUnqualifiedQty') },
                { key: 'production_mode', title: t('app.kuaizhizao.workOrder.colProductionMode') },
                { key: 'manufacturing_mode', title: t('app.kuaizhizao.workOrder.colManufacturingMode') },
                { key: 'status', title: t('app.kuaizhizao.workOrder.colLifecycle') },
                { key: 'priority', title: t('app.kuaizhizao.workOrder.colPriority') },
                { key: 'readiness_rate', title: t('app.kuaizhizao.workOrder.colReadiness') },
                { key: 'workshop_name', title: t('app.kuaizhizao.workOrder.colWorkshop') },
                { key: 'sales_order_code', title: t('app.kuaizhizao.workOrder.colSalesOrder') },
                { key: 'group_code', title: t('app.kuaizhizao.workOrder.colGroup') },
                { key: 'effective_batch_no', title: t('app.kuaizhizao.workOrder.colBatchNo') },
                { key: 'effective_serial_no', title: t('app.kuaizhizao.workOrder.colSerialNo') },
                { key: 'planned_start_date', title: t('app.kuaizhizao.workOrder.colPlannedStart') },
                { key: 'planned_end_date', title: t('app.kuaizhizao.workOrder.colPlannedEnd') },
                { key: 'actual_start_date', title: t('app.kuaizhizao.workOrder.colActualStart') },
                { key: 'actual_end_date', title: t('app.kuaizhizao.workOrder.colActualEnd') },
                { key: 'created_at', title: t('common.createdAt') },
                { key: 'updated_at', title: t('common.updatedAt') },
                { key: 'remarks', title: t('common.remark') },
              ]
              const exportRows = items.map((row: WorkOrder) => {
                const r = row as WorkOrder & Record<string, unknown>
                return {
                  ...r,
                  status: translateWorkOrderLifecycleStatus(t, String(r.status ?? '')),
                  production_mode: productionModeLabel(
                    r.production_mode == null ? null : String(r.production_mode),
                  ),
                  manufacturing_mode: manufacturingModeLabel(
                    r.manufacturing_mode == null ? null : String(r.manufacturing_mode),
                  ),
                  priority: priorityLabel(r.priority == null ? null : String(r.priority)),
                }
              })
              await downloadRecordsAsXlsx(
                exportRows as Array<Record<string, unknown>>,
                `work-orders-${todaySiteDateString()}.xlsx`,
                {
                  columns: exportColumns,
                  sheetName: t('app.kuaizhizao.workOrder.pageTitle'),
                },
              )
              messageApi.success(t('app.kuaizhizao.workOrder.msgExportSuccess', { count: items.length }))
            } catch (error: any) {
              messageApi.error(error?.message || t('common.exportFailed'))
            }
          }}
          showSyncButton={
            toolbarSyncPush.hubVisible
          }
          onSync={() => undefined}
          syncToolbarExtra={
            toolbarSyncPush.hubVisible
              ? () => (
                  <Suspense fallback={null}>
                    <SyncPushHubButton
                      syncEnabled={toolbarSyncPush.syncEnabled}
                      pushEnabled={toolbarSyncPush.pushEnabled}
                      historySourceType="work_order"
                      historyTargetProfiles={['kingdee_prd_mo']}
                      size="medium"
                      wrapButton={(hubButton) => (
                        <SyncFreshnessBadge
                          getBinding={loadWorkOrderSyncBinding}
                          refreshKey={syncFreshnessKey}
                        >
                          {hubButton}
                        </SyncFreshnessBadge>
                      )}
                      renderSyncPanel={({ active, close }) => (
                        <WorkOrderSyncFromSourceModal
                          contentOnly
                          open={active}
                          onClose={close}
                          onComplete={() => {
                            handleSyncComplete()
                            close()
                          }}
                        />
                      )}
                      renderPushPanel={({ active, close }) => (
                        <WorkOrderPushToKingdeeModal
                          embedded
                          open={active}
                          onClose={close}
                          workOrderIds={selectedWorkOrderIds}
                          onComplete={() => {
                            handleSyncComplete()
                            close()
                          }}
                        />
                      )}
                    />
                  </Suspense>
                )
              : undefined
          }
          toolBarActionsEnd={[workOrderHighlightOverdueToolbar]}
          toolBarRender={() => [
            <UniPullCreateToolbar
              key="create-work-order-with-pull"
              compactKey="create-work-order-with-pull"
              createIcon={<PlusOutlined />}
              createLabel={t('app.kuaizhizao.workOrder.actionCreateWorkOrder')}
              onCreate={handleCreate}
              menuItems={[
                ...buildKuaizhizaoPullCreateMenuItems(t, [
                  {
                    key: 'pull-from-demand-computation',
                    actionKey: 'work_order.pull_from_demand_computation',
                    onClick: pullFromComputationQuery.openModal,
                  },
                  {
                    key: 'pull-from-sales-order',
                    actionKey: 'work_order.pull_from_sales_order',
                    onClick: pullFromSalesOrderQuery.openModal,
                  },
                  {
                    key: 'pull-from-sales-forecast',
                    actionKey: 'work_order.pull_from_sales_forecast',
                    onClick: pullFromSalesForecastQuery.openModal,
                  },
                  {
                    key: 'pull-from-demand-plan',
                    actionKey: 'work_order.pull_from_demand_plan',
                    onClick: openCreateFromDemandPlan,
                  },
                ]),
                { type: 'divider', key: 'copy-selected-divider' },
                {
                  key: 'copy-selected',
                  label: t('app.kuaizhizao.workOrder.copySelectedCreate'),
                  disabled: selectedWorkOrdersForBatch.length !== 1,
                  onClick: () => void handleCopySelectedWorkOrder(),
                },
              ]}
            />,
            <UniPushToolbarButton
              key={`work-order-push-${selectedWorkOrderForToolbarPush?.id ?? 'none'}`}
              menuItems={toolbarPushMenuItems}
              disabled={!canUseToolbarPush}
              disabledReason={toolbarPushDisabledReason}
              sourceDocument={
                selectedWorkOrderForToolbarPush?.id
                  ? { type: 'work_order', id: Number(selectedWorkOrderForToolbarPush.id) }
                  : null
              }
              pushTargets={{
                'push-production-picking-outbound': 'production_picking',
                'push-finished-goods-inspection': 'finished_goods_inspection',
                'push-finished-goods-inbound': 'finished_goods_receipt',
                'push-production-return-inbound': 'production_return',
              }}
            />,
            <UniBatchMenuButton
              key="work-order-submit"
              selectedRowKeys={selectedRowKeys}
              menuItems={workOrderToolbarAuditMenus.submitItems}
              buttonText={t('common.submit')}
            />,
            <UniBatchMenuButton
              key="work-order-audit"
              selectedRowKeys={selectedRowKeys}
              menuItems={workOrderToolbarAuditMenus.auditItems}
              buttonText={t('components.uniAction.audit')}
            />,
          ]}
          toolBarActionsAfterDelete={workOrderToolBarActionsAfterDelete}
          toolBarActionsAfterBatch={[
            <Button {...rowActionKind('release')}
              key="smartRelease"
              size="medium"
              style={{ backgroundColor: '#52c41a', color: '#fff', borderColor: '#52c41a' }}
              icon={<PlayCircleOutlined />}
              onClick={handleSmartReleaseKitted}
            >
              {t('app.kuaizhizao.workOrder.actionSmartRelease')}
            </Button>,
          ]}
          rightToolBarActionsBeforeExport={
            workOrderPerms.canPrint
              ? [
                  <UniCapabilityBatchButton
                    key="work-order-print"
                    selectedRowKeys={selectedRowKeys}
                    selectedRecords={selectedWorkOrdersForPrint}
                    capabilityKey="print"
                    permAllowed={workOrderPerms.canPrint}
                    batchAllowed={(records, perm) => workOrderBatchPrintAllowed(records, perm)}
                    singleOnly
                    resolveId={(key) =>
                      resolveWorkOrderIdsFromListRowKeys(
                        [key],
                        workOrderRowByKeyRef.current,
                      )[0] ?? null
                    }
                    onRun={async (id) => {
                      openPrint({ documentType: 'work_order', documentId: id })
                    }}
                    labels={{
                      single: t('components.uniAction.print'),
                      batch: t('components.uniAction.print'),
                    }}
                    icon={<PrinterOutlined />}
                    size="medium"
                  />,
                ]
              : []
          }
          onDelete={handleDelete}
          deleteButtonDisabled={!canToolbarBatchDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.workOrder.msgConfirmDeleteCount', { count })}
          viewTypes={['table', 'productTree', 'orderTree', 'help']}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.workOrder)}
          customViews={[
            { key: 'productTree', label: t('app.kuaizhizao.workOrder.viewProductTree'), icon: ShoppingOutlined, render: renderProductTree },
            { key: 'orderTree', label: t('app.kuaizhizao.workOrder.viewOrderTree'), icon: FileTextOutlined, render: renderOrderTree },
          ]}
          touchViewConfig={{
            renderCard: renderTouchCard,
            columns: 1,
          }}
        />
      </ListPageTemplate>
      ) : null}

      <Suspense fallback={null}>
        <WorkOrderSyncFromSourceModal
          open={syncModalVisible}
          onClose={() => setSyncModalVisible(false)}
          onComplete={handleSyncComplete}
        />
      </Suspense>

      {readinessModalTarget ? (
        <Suspense fallback={null}>
          <LazyWorkOrderReadinessModal
            open
            onClose={closeWorkOrderReadinessModal}
            workOrderId={readinessModalTarget.workOrderId}
            workOrderCode={readinessModalTarget.workOrderCode}
            onReadinessSynced={softReloadWorkOrderList}
          />
        </Suspense>
      ) : null}

      <UniPullQueryModal<PullDemandComputationCandidate>
        open={pullFromComputationQuery.open}
        title={pullFromDemandComputationAction.label}
        onCancel={pullFromComputationQuery.closeModal}
        onOk={pullFromComputationQuery.handleConfirm}
        rowKey="id"
        columns={[
              { title: t('app.kuaizhizao.workOrder.colComputationCode'), dataIndex: 'computation_code', width: 220, ellipsis: true },
              {
                title: t('app.kuaizhizao.workOrder.colBusinessMode'),
                dataIndex: 'business_mode',
                width: 110,
                align: 'center',
                render: (v) => renderDemandBusinessModeMarkerTag(t, v),
              },
              {
                title: t('app.kuaizhizao.workOrder.colComputationStatus'),
                dataIndex: 'computation_status',
                width: 110,
                align: 'center',
                render: (v) => renderPullQueryDocStatus(t, v),
              },
              {
                title: t('common.createdAt'),
                dataIndex: 'created_at',
                width: 180,
                render: (v) => (v ? formatDateTime(v, 'YYYY-MM-DD HH:mm:ss') : '-'),
              },
              {
                title: t('common.updatedAt'),
                dataIndex: 'updated_at',
                width: 180,
                render: (v) => (v ? formatDateTime(v, 'YYYY-MM-DD HH:mm:ss') : '-'),
              },
              {
                title: t('app.kuaizhizao.workOrder.colConvertStatus'),
                key: 'convert_status',
                width: 180,
                align: 'center',
                render: (_, record) =>
                  renderPullCapabilityTag(
                    record.can_push_work_order !== false,
                    t('app.kuaizhizao.workOrder.tagCanCreate'),
                    record.disabled_reason
                      ? demandComputationCapabilityReasonMessage(record.disabled_reason, t)
                      : t('app.kuaizhizao.workOrder.tagCannotCreate'),
                  ),
              },
            ]}
        dataSource={pullFromComputationQuery.dataSource}
        loading={pullFromComputationQuery.loading}
        confirmLoading={pullFromComputationQuery.confirmLoading}
        selectionType={pullFromComputationQuery.selectionType}
        selectedRowKeys={pullFromComputationQuery.selectedRowKeys}
        selectedRows={pullFromComputationQuery.selectedRows}
        onSelectedRowKeysChange={pullFromComputationQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromComputationQuery.isRowDisabled}
        searchDraft={pullFromComputationQuery.searchDraft}
        onSearchDraftChange={pullFromComputationQuery.setSearchDraft}
        onSearchApply={pullFromComputationQuery.handleSearchApply}
        onSearchClear={pullFromComputationQuery.handleSearchClear}
        appliedKeyword={pullFromComputationQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.workOrder.pull.searchByComputationCode')}
        page={pullFromComputationQuery.page}
        pageSize={pullFromComputationQuery.pageSize}
        total={pullFromComputationQuery.total}
        onPageChange={pullFromComputationQuery.handlePageChange}
        scopeOptions={pullFromComputationQuery.scopeOptions}
        scope={pullFromComputationQuery.scope}
        onScopeChange={pullFromComputationQuery.handleScopeChange}
        okText={t('app.kuaizhizao.workOrder.pull.okCreateWorkOrder')}
      />

      <UniPullQueryModal<PullSalesOrderCandidate>
        open={pullFromSalesOrderQuery.open}
        title={pullFromSalesOrderAction.label}
        onCancel={pullFromSalesOrderQuery.closeModal}
        onOk={pullFromSalesOrderQuery.handleConfirm}
        rowKey="id"
        columns={[
          {
            title: t('components.uniPullQuery.documentDateColumn'),
            dataIndex: 'document_date',
            width: 112,
            render: (_: unknown, record: PullSalesOrderCandidate) => {
              const raw = record.document_date || record.order_date
              return raw ? formatBusinessDateOnly(String(raw)) : '-'
            },
          },
          buildPullQueryPartnerDocumentColumn<PullSalesOrderCandidate>(t, {
            titleKey: 'app.kuaizhizao.warehouseOutbound.pull.colSalesOrderCode',
            codeDataIndex: 'order_code',
            partnerField: 'customer_name',
          }),
          buildPullQueryMaterialIdentityColumn<PullSalesOrderCandidate>(t),
          {
            title: t('app.kuaizhizao.warehouseOutbound.pull.colOrderQty'),
            dataIndex: 'suggested_quantity',
            width: 100,
            align: 'right' as const,
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.warehouseOutbound.pull.colCurrentStock'),
            dataIndex: 'current_stock',
            width: 112,
            align: 'right' as const,
            render: (v: number | undefined) => formatQuantity(Number(v ?? 0)),
          },
          {
            title: t('app.kuaizhizao.workOrder.pull.colPushedWorkOrderQty'),
            dataIndex: 'pushed_work_order_quantity',
            width: 112,
            align: 'right' as const,
            render: (v: number | undefined, record: PullSalesOrderCandidate) =>
              formatQuantity(Number(v ?? record.pushed_quantity ?? 0)),
          },
          {
            title: t('app.kuaizhizao.workOrder.pull.colPushedPurchaseQty'),
            dataIndex: 'pushed_purchase_quantity',
            width: 112,
            align: 'right' as const,
            render: (v: number | undefined) => formatQuantity(Number(v ?? 0)),
          },
          {
            title: t('app.kuaizhizao.salesOrder.deliveryDate'),
            dataIndex: 'required_date',
            width: 112,
            render: (v: string | null | undefined) => (v ? formatBusinessDateOnly(String(v)) : '-'),
          },
          {
            title: t('app.kuaizhizao.purchaseOrder.form.lineNotes'),
            dataIndex: 'line_notes',
            width: 160,
            ellipsis: true,
            render: (v: string | null | undefined) => (v && String(v).trim() ? String(v) : '-'),
          },
        ]}
        dataSource={pullFromSalesOrderQuery.dataSource}
        loading={pullFromSalesOrderQuery.loading}
        confirmLoading={pullFromSalesOrderQuery.confirmLoading}
        selectionType={pullFromSalesOrderQuery.selectionType}
        selectedRowKeys={pullFromSalesOrderQuery.selectedRowKeys}
        selectedRows={pullFromSalesOrderQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesOrderQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromSalesOrderQuery.isRowDisabled}
        searchDraft={pullFromSalesOrderQuery.searchDraft}
        onSearchDraftChange={pullFromSalesOrderQuery.setSearchDraft}
        onSearchApply={pullFromSalesOrderQuery.handleSearchApply}
        onSearchClear={pullFromSalesOrderQuery.handleSearchClear}
        appliedKeyword={pullFromSalesOrderQuery.appliedKeyword}
        searchPlaceholder={t('components.uniPullQuery.searchPlaceholder')}
        page={pullFromSalesOrderQuery.page}
        pageSize={pullFromSalesOrderQuery.pageSize}
        total={pullFromSalesOrderQuery.total}
        onPageChange={pullFromSalesOrderQuery.handlePageChange}
        scopeOptions={pullFromSalesOrderQuery.scopeOptions}
        scope={pullFromSalesOrderQuery.scope}
        onScopeChange={pullFromSalesOrderQuery.handleScopeChange}
        okText={t('app.kuaizhizao.workOrder.pull.okCreateWorkOrder')}
      />

      <UniPullQueryModal<PullDemandPlanWorkOrderLine>
        open={pullFromDemandPlanQuery.open}
        title={pullFromDemandPlanAction.label}
        onCancel={pullFromDemandPlanQuery.closeModal}
        onOk={pullFromDemandPlanQuery.handleConfirm}
        rowKey="id"
        width={MODAL_CONFIG.PULL_QUERY_WIDTH}
        columns={[
          {
            title: t('app.kuaizhizao.demandComputation.pull.colPlanDate'),
            dataIndex: 'plan_date',
            width: 112,
            render: (v) => (v ? formatBusinessDateOnly(String(v)) : '-'),
          },
          { title: t('app.kuaizhizao.demandComputation.colDemandCode'), dataIndex: 'demand_code', width: 148, ellipsis: true },
          buildPullQueryMaterialIdentityColumn<PullDemandPlanWorkOrderLine>(t),
          { title: t('app.kuaizhizao.demandComputation.pull.colBomVersion'), dataIndex: 'bom_version', width: 88, ellipsis: true },
          {
            title: t('app.kuaizhizao.warehouseOutbound.pull.colOrderQty'),
            dataIndex: 'quantity',
            width: 100,
            align: 'right' as const,
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.demandComputation.pull.colTransferredQty'),
            dataIndex: 'transferred_quantity',
            width: 112,
            align: 'right' as const,
            render: formatQuantity,
          },
        ]}
        dataSource={pullFromDemandPlanQuery.dataSource}
        loading={pullFromDemandPlanQuery.loading}
        confirmLoading={pullFromDemandPlanQuery.confirmLoading}
        selectionType={pullFromDemandPlanQuery.selectionType}
        selectedRowKeys={pullFromDemandPlanQuery.selectedRowKeys}
        selectedRows={pullFromDemandPlanQuery.selectedRows}
        onSelectedRowKeysChange={pullFromDemandPlanQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromDemandPlanQuery.isRowDisabled}
        searchDraft={pullFromDemandPlanQuery.searchDraft}
        onSearchDraftChange={pullFromDemandPlanQuery.setSearchDraft}
        onSearchApply={pullFromDemandPlanQuery.handleSearchApply}
        onSearchClear={pullFromDemandPlanQuery.handleSearchClear}
        appliedKeyword={pullFromDemandPlanQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.demandComputation.searchDemandPlaceholder')}
        getRowLabel={(row) =>
          [row.demand_code, row.material_code, row.material_name].filter(Boolean).join(' ')
        }
        page={pullFromDemandPlanQuery.page}
        pageSize={pullFromDemandPlanQuery.pageSize}
        total={pullFromDemandPlanQuery.total}
        onPageChange={pullFromDemandPlanQuery.handlePageChange}
        scopeOptions={pullFromDemandPlanQuery.scopeOptions}
        scope={pullFromDemandPlanQuery.scope}
        onScopeChange={pullFromDemandPlanQuery.handleScopeChange}
        okText={t('app.kuaizhizao.workOrder.pull.okCreateWorkOrder')}
      />

      <UniPullQueryModal<PullSalesForecastWorkOrderLine>
        open={pullFromSalesForecastQuery.open}
        title={pullFromSalesForecastAction.label}
        onCancel={pullFromSalesForecastQuery.closeModal}
        onOk={pullFromSalesForecastQuery.handleConfirm}
        rowKey="id"
        width={MODAL_CONFIG.PULL_QUERY_WIDTH}
        columns={[
          {
            title: t('app.kuaizhizao.workOrder.colForecastCode'),
            dataIndex: 'forecast_code',
            width: 160,
            ellipsis: true,
          },
          {
            title: t('app.kuaizhizao.workOrder.colForecastName'),
            dataIndex: 'forecast_name',
            width: 160,
            ellipsis: true,
          },
          {
            title: t('app.kuaizhizao.purchaseOrder.col.materialCode'),
            dataIndex: 'material_code',
            width: 128,
            ellipsis: true,
          },
          {
            title: t('app.kuaizhizao.purchaseOrder.col.materialName'),
            dataIndex: 'material_name',
            width: 160,
            ellipsis: true,
          },
          {
            title: t('app.kuaizhizao.purchaseOrder.col.spec'),
            dataIndex: 'material_spec',
            width: 140,
            ellipsis: true,
            render: (value: string | null | undefined) => (value && String(value).trim() ? String(value) : '-'),
          },
          {
            title: t('app.kuaizhizao.warehouseOutbound.pull.colOrderQty'),
            dataIndex: 'forecast_quantity',
            width: 100,
            align: 'right' as const,
            render: formatQuantity,
          },
          {
            title: t('app.kuaizhizao.salesForecast.forecastDate'),
            dataIndex: 'forecast_date',
            width: 112,
            render: (value: string | null | undefined) => (value ? formatBusinessDateOnly(String(value)) : '-'),
          },
        ]}
        dataSource={pullFromSalesForecastQuery.dataSource}
        loading={pullFromSalesForecastQuery.loading}
        confirmLoading={pullFromSalesForecastQuery.confirmLoading}
        selectionType={pullFromSalesForecastQuery.selectionType}
        selectedRowKeys={pullFromSalesForecastQuery.selectedRowKeys}
        selectedRows={pullFromSalesForecastQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesForecastQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromSalesForecastQuery.isRowDisabled}
        searchDraft={pullFromSalesForecastQuery.searchDraft}
        onSearchDraftChange={pullFromSalesForecastQuery.setSearchDraft}
        onSearchApply={pullFromSalesForecastQuery.handleSearchApply}
        onSearchClear={pullFromSalesForecastQuery.handleSearchClear}
        appliedKeyword={pullFromSalesForecastQuery.appliedKeyword}
        searchPlaceholder={t('app.kuaizhizao.workOrder.searchProductSourceForecast')}
        getRowLabel={(row) =>
          [row.forecast_code, row.material_code, row.material_name].filter(Boolean).join(' ')
        }
        page={pullFromSalesForecastQuery.page}
        pageSize={pullFromSalesForecastQuery.pageSize}
        total={pullFromSalesForecastQuery.total}
        onPageChange={pullFromSalesForecastQuery.handlePageChange}
        scopeOptions={pullFromSalesForecastQuery.scopeOptions}
        scope={pullFromSalesForecastQuery.scope}
        onScopeChange={pullFromSalesForecastQuery.handleScopeChange}
        okText={t('app.kuaizhizao.workOrder.pull.okCreateWorkOrder')}
      />

      <Modal
        title={t('app.kuaizhizao.workOrder.computationPullPreviewTitle', {
          source: pullFromDemandComputationAction.sourceLabel,
        })}
        open={computationPullPreviewOpen}
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onCancel={resetComputationPullPreview}
        okText={t('app.kuaizhizao.salesOrder.confirmPush')}
        cancelText={t('common.cancel')}
        confirmLoading={computationPullPreviewConfirming}
        onOk={handleComputationPullConfirm}
        okButtonProps={{
          disabled:
            computationPullPreviewLoading ||
            !!computationPullPreviewError ||
            !!computationPullPreviewData?.has_blocking_issues ||
            !(computationPullPreviewData?.items || []).some(
              (row) => Number(row.max_push_quantity ?? 0) > 0,
            ) ||
            (computationPullMode === 'confirm' &&
              (computationPullPreviewData?.validation_failures?.length ?? 0) > 0) ||
            (() => {
              const prodRows = (computationPullPreviewData?.items || []).filter(
                (row) =>
                  (row.target_document === 'work_order' ||
                    row.target_document === 'outsource_work_order') &&
                  Number(row.max_push_quantity ?? 0) > 0,
              )
              return (
                prodRows.length > 0 &&
                !computationPullSelectedItemIds.some((id) =>
                  prodRows.some((row) => Number(row.item_id) === id),
                )
              )
            })(),
        }}
      >
        {computationPullPreviewLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {computationPullPreviewError ? (
              <Alert type="error" showIcon title={computationPullPreviewError} />
            ) : null}
            {computationPullPreviewData ? (
              <>
                {computationPullPreviewData.summary ? (
                  <p style={{ marginBottom: 0, fontWeight: 500 }}>{computationPullPreviewData.summary}</p>
                ) : null}
                {computationPullPreviewData.has_blocking_issues && computationPullPreviewData.blocking_reason ? (
                  <Alert
                    type="warning"
                    showIcon
                    title={
                      demandComputationCapabilityReasonMessage(
                        computationPullPreviewData.blocking_reason,
                        t,
                      ) || computationPullPreviewData.blocking_reason
                    }
                  />
                ) : null}
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <span>{t('app.kuaizhizao.salesOrder.pushModeLabel')}</span>
                  <ThemedSegmented
                    size="small"
                    value={computationPullMode}
                    onChange={(val) => setComputationPullMode(val as 'draft' | 'confirm')}
                    options={[
                      { label: t('app.kuaizhizao.salesOrder.pushModeDraft'), value: 'draft' },
                      { label: t('app.kuaizhizao.salesOrder.pushModeConfirm'), value: 'confirm' },
                    ]}
                  />
                </div>
                {(computationPullPreviewData.items?.length ?? 0) > 0 ? (
                  <Table
                    size="small"
                    dataSource={computationPullPreviewData.items}
                    rowKey={demandPushPreviewRowKey}
                    pagination={false}
                    scroll={{ x: 1000 }}
                    rowSelection={{
                      selectedRowKeys: (computationPullPreviewData.items || [])
                        .filter((row) =>
                          computationPullSelectedItemIds.includes(Number(row.item_id)),
                        )
                        .map(demandPushPreviewRowKey),
                      onChange: (_keys, selectedRows) => {
                        setComputationPullSelectedItemIds(
                          Array.from(
                            new Set(selectedRows.map((row) => Number(row.item_id))),
                          ),
                        )
                      },
                      getCheckboxProps: (row) => ({
                        disabled:
                          Number(row.max_push_quantity ?? 0) <= 0 ||
                          (row.target_document !== 'work_order' &&
                            row.target_document !== 'outsource_work_order'),
                      }),
                    }}
                    columns={[
                      { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 130, ellipsis: true },
                      { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 160, ellipsis: true },
                      {
                        title: t('app.kuaizhizao.workOrder.computationPullPreviewColTarget'),
                        dataIndex: 'target_document',
                        width: 110,
                        render: (v: string) =>
                          v === 'outsource_work_order'
                            ? t('app.kuaizhizao.workOrder.computationPullPreviewTargetOutsource')
                            : t('app.kuaizhizao.workOrder.computationPullPreviewTargetWorkOrder'),
                      },
                      { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right', render: formatQuantity },
                      { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', width: 90, align: 'right', render: formatQuantity },
                      { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', width: 90, align: 'right', render: formatQuantity },
                    ]}
                  />
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.workOrder.computationPullPreviewNoLines')} />
                )}
                <p style={{ marginBottom: 0 }}>{t('app.kuaizhizao.demandComputation.pushWillGenerate')}</p>
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {computationPullPreviewData.work_order_count > 0 ? (
                    <li>
                      {t('app.kuaizhizao.demandComputation.pushWorkOrders', {
                        count: computationPullPreviewData.work_order_count,
                      })}
                    </li>
                  ) : null}
                  {computationPullPreviewData.outsource_work_order_count > 0 ? (
                    <li>
                      {t('app.kuaizhizao.demandComputation.pushOutsourceWorkOrders', {
                        count: computationPullPreviewData.outsource_work_order_count,
                      })}
                    </li>
                  ) : null}
                </ul>
                {computationPullPreviewData.validation_failures?.length ? (
                  <Alert
                    type="warning"
                    showIcon
                    title={t('app.kuaizhizao.demandComputation.validationFailedMaterials')}
                    description={
                      <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                        {computationPullPreviewData.validation_failures.map((v, i) => (
                          <li key={i}>
                            {v.material_code} ({v.material_name}): {v.errors.join(', ')}
                          </li>
                        ))}
                      </ul>
                    }
                  />
                ) : null}
                {computationPullPreviewData.tip ? (
                  <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                    {computationPullPreviewData.tip}
                  </Typography.Paragraph>
                ) : null}
              </>
            ) : null}
          </div>
        )}
      </Modal>

      <Modal
        title={pullFromSalesOrderAction.label}
        open={soPullPreviewOpen}
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onCancel={resetSoPullPreview}
        okText={t('app.kuaizhizao.salesOrder.confirmPush')}
        cancelText={t('common.cancel')}
        confirmLoading={soPullPreviewConfirming}
        onOk={handleSoPullConfirm}
        okButtonProps={{
          disabled:
            soPullPreviewLoading ||
            !soPullPreviewData ||
            (!!soPullPreviewData?.has_blocking_issues && !!soPullPreviewData?.blocking_reason),
        }}
      >
        {soPullPreviewLoading ? (
          <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
          </div>
        ) : soPullPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{soPullPreviewData.summary}</p>
            {soPullPreviewData.has_blocking_issues && soPullPreviewData.blocking_reason ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={
                  salesOrderCapabilityReasonMessage(soPullPreviewData.blocking_reason, t) ||
                  t('app.kuaizhizao.salesOrder.pushFailed')
                }
              />
            ) : null}
            {soPullPreviewData.has_blocking_issues && !soPullPreviewData.blocking_reason ? (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 12 }}
                title={t('app.kuaizhizao.salesOrder.masterDataMissingAlert')}
              />
            ) : null}
            <div style={{ marginBottom: 10 }}>
              <Space wrap>
                <span>{t('app.kuaizhizao.salesOrder.pushModeLabel')}</span>
                <ThemedSegmented
                  size="small"
                  value={soPullMode}
                  onChange={(val) => setSoPullMode(val as 'draft' | 'confirm')}
                  options={[
                    { label: t('app.kuaizhizao.salesOrder.pushModeDraft'), value: 'draft' },
                    { label: t('app.kuaizhizao.salesOrder.pushModeConfirm'), value: 'confirm' },
                  ]}
                />
                <span>{t('app.kuaizhizao.salesOrder.workOrderTypeLabel')}</span>
                <ThemedSegmented
                  size="small"
                  value={soPullGranularity}
                  onChange={(val) => setSoPullGranularity(val as 'grouped' | 'peer_group')}
                  options={[
                    { label: t('app.kuaizhizao.salesOrder.workOrderTypeGrouped'), value: 'grouped' },
                    { label: t('app.kuaizhizao.salesOrder.workOrderTypePerUnit'), value: 'peer_group' },
                  ]}
                />
              </Space>
            </div>
            {(soPullPreviewData.items || []).some((row: { has_bom?: boolean }) => row?.has_bom) ||
            soPullPreviewData.bom_multi_version_allowed ||
            soPullBomMaterials.length > 0 ||
            soPullBomMaterialsLoading ? (
              soPullBomMaterialsLoading ? (
                <div style={{ marginBottom: 12 }}>
                  <Spin size="small" /> {t('app.kuaizhizao.salesOrder.directPushBomLoading')}
                </div>
              ) : soPullBomMaterials.length > 0 ? (
                <DirectPushBomVersionFields
                  enabled
                  materials={soPullBomMaterials}
                  value={soPullBomParams}
                  onChange={setSoPullBomParams}
                />
              ) : null
            ) : null}
            {soPullPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={soPullPreviewData.items}
                rowKey={(row: any) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 1380 }}
                columns={[
                  {
                    title: t('common.select'),
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id)
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0)
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={soPullSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setSoPullSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            )
                          }}
                        />
                      )
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 140, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right', render: formatQuantity },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colOnHandQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colOnHandQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'on_hand_quantity',
                    width: 96,
                    align: 'right',
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colAvailableQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colAvailableQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'available_quantity',
                    width: 96,
                    align: 'right',
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colOtherSalesCommittedTip')}>
                        {t('app.kuaizhizao.salesOrder.colOtherSalesCommitted')}
                      </Tooltip>
                    ),
                    dataIndex: 'other_sales_committed_quantity',
                    width: 108,
                    align: 'right',
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colSuggestedMakeQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colSuggestedMakeQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'suggested_make_quantity',
                    width: 96,
                    align: 'right',
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colPushedQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colPushedQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'pushed_quantity',
                    width: 90,
                    align: 'right',
                    render: formatQuantity,
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colPushableQtyTipWorkOrder')}>
                        {t('app.kuaizhizao.salesOrder.colPushableQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'max_push_quantity',
                    width: 90,
                    align: 'right',
                    render: formatQuantity,
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colBomExpandChildrenTip')}>
                        {t('app.kuaizhizao.salesOrder.colBomExpandChildren')}
                      </Tooltip>
                    ),
                    width: 108,
                    align: 'center' as const,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id)
                      const hasBom = row?.has_bom === true
                      if (hasBom) {
                        return (
                          <Tooltip title={t('app.kuaizhizao.salesOrder.colBomExpandChildrenTip')}>
                            <Switch
                              size="small"
                              checked={soPullBomExpand[itemId] !== false}
                              disabled={!soPullSelectedItemIds.includes(itemId)}
                              onChange={(checked) => {
                                setSoPullBomExpand((prev) => ({ ...prev, [itemId]: checked }))
                              }}
                            />
                          </Tooltip>
                        )
                      }
                      return (
                        <Switch
                          size="small"
                          checked={!!soPullBomExpand[itemId]}
                          disabled={!soPullSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setSoPullBomExpand((prev) => ({ ...prev, [itemId]: checked }))
                          }}
                        />
                      )
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.workCenter'),
                    width: 200,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id)
                      return (
                        <WorkCenterSelectDropdown
                          placeholder={t('app.kuaizhizao.salesOrder.selectWorkCenter')}
                          style={{ width: '100%' }}
                          value={soPullWorkCenters[itemId]}
                          workCenters={soPullWorkCenterList}
                          loading={soPullWorkCenterLoading}
                          autoLoad={false}
                          onWorkCentersChange={setSoPullWorkCenterList}
                          modalZIndex={token.zIndexPopupBase}
                          onChange={(val) => {
                            setSoPullWorkCenters((prev) => {
                              const next = { ...prev }
                              const n = Number(val ?? 0)
                              if (Number.isFinite(n) && n > 0) next[itemId] = n
                              else delete next[itemId]
                              return next
                            })
                          }}
                        />
                      )
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushQty'),
                    width: 130,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id)
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0)
                      const selected = soPullSelectedItemIds.includes(itemId)
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          disabled={!selected}
                          value={soPullQuantities[itemId]}
                          onChange={(val) => {
                            setSoPullQuantities((prev) => ({ ...prev, [itemId]: Number(val ?? 0) }))
                          }}
                        />
                      )
                    },
                  },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.workOrder.soPullPreviewNoLines')} />
            )}
            {soPullPreviewData.tip ? (
              <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
                {soPullPreviewData.tip}
              </Typography.Paragraph>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        title={t('app.kuaizhizao.workOrder.actionNotifyInbound')}
        open={notifyInboundPreviewOpen}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        onCancel={resetNotifyInboundPreview}
        okText={t('app.kuaizhizao.workOrder.actionNotifyInbound')}
        cancelText={t('common.cancel')}
        confirmLoading={notifyInboundPreviewConfirming}
        onOk={handleNotifyInboundConfirm}
        okButtonProps={{
          disabled:
            notifyInboundPreviewLoading ||
            !notifyInboundPreviewData?.lines?.length ||
            !notifyInboundPreviewData.lines.some(
              (line: any) => Number(line.source_pending_quantity ?? 0) > 0,
            ),
        }}
      >
        {notifyInboundPreviewLoading ? (
          <div style={{ minHeight: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spin />
          </div>
        ) : notifyInboundPreviewData ? (
          <div>
            <p style={{ marginBottom: 12 }}>
              {t('app.kuaizhizao.workOrder.notifyInboundPreviewHint', {
                code: notifyInboundWorkOrder?.code || notifyInboundWorkOrder?.id || '',
              })}
            </p>
            <Table
              size="small"
              pagination={false}
              dataSource={notifyInboundPreviewData.lines || []}
              rowKey={(row: any, index) => String(row.material_id ?? index)}
              columns={[
                { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
                { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 140, ellipsis: true },
                { title: t('common.quantity'), dataIndex: 'source_doc_quantity', width: 88, align: 'right' },
                { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'source_received_quantity', width: 88, align: 'right' },
                { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'source_pending_quantity', width: 88, align: 'right' },
                { title: t('app.kuaizhizao.workOrder.notifyInboundReceiptQty'), dataIndex: 'receipt_quantity', width: 100, align: 'right' },
              ]}
            />
          </div>
        ) : null}
      </Modal>

      <Modal
        title={toolbarPushPreviewTitle}
        open={toolbarPushPreviewOpen}
        destroyOnHidden
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onCancel={resetToolbarPushPreview}
        okText={
          toolbarPushPreviewKind === 'finished_goods_inspection'
            ? t('app.kuaizhizao.workOrder.push.fqcConfirmCreate')
            : t('common.next')
        }
        cancelText={t('common.cancel')}
        onOk={() => void handleToolbarPushPreviewConfirm()}
        confirmLoading={toolbarPushConfirming}
        okButtonProps={{
          disabled:
            toolbarPushPreviewLoading ||
            toolbarPushConfirming ||
            !toolbarPushPreviewData ||
            !!toolbarPushPreviewData?.has_blocking_issues ||
            !(toolbarPushPreviewData?.items || []).some((row) => Number(row.max_push_quantity ?? 0) > 0) ||
            (toolbarPushPreviewKind === 'finished_goods_inspection' && !(Number(toolbarPushFqcQuantity) > 0)),
        }}
      >
        {toolbarPushPreviewLoading ? (
          <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
          </div>
        ) : toolbarPushPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{toolbarPushPreviewData.summary}</p>
            {toolbarPushPreviewData.has_blocking_issues && toolbarPushPreviewData.blocking_reason ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={
                  qualityInspectionCapabilityReasonMessage(toolbarPushPreviewData.blocking_reason, t) ||
                  workOrderCapabilityReasonMessage(toolbarPushPreviewData.blocking_reason, t) ||
                  toolbarPushPreviewData.blocking_reason
                }
              />
            ) : null}
            {toolbarPushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={toolbarPushPreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 860 }}
                columns={[
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', width: 90, align: 'right', render: formatQuantity },
                  ...(toolbarPushPreviewKind === 'finished_goods_inspection'
                    ? [
                        {
                          title: t('app.kuaizhizao.salesOrder.colPushQty'),
                          width: 130,
                          render: (_: unknown, row: PushPreviewResponse['items'][number]) => {
                            const maxQty = Number(row.max_push_quantity ?? 0)
                            return (
                              <InputNumber
                                min={0}
                                max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                                precision={2}
                                style={{ width: '100%' }}
                                disabled={!(maxQty > 0)}
                                value={toolbarPushFqcQuantity}
                                onChange={(val) => setToolbarPushFqcQuantity(Number(val ?? 0))}
                              />
                            )
                          },
                        },
                      ]
                    : []),
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.workOrder.soPullPreviewNoLines')} />
            )}
            {toolbarPushPreviewData.tip ? (
              <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
                {toolbarPushPreviewData.tip}
              </Typography.Paragraph>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {PrintModal}
      {workOrderInitiatorModal}

      {/* 工序卡报工：与报工管理共用开始/结束/工时三向联动与提交口径 */}
      <FormModalTemplate
        key={
          quickReportingModalVisible && quickReportingWorkOrder?.id != null
            ? `quick-report-${quickReportingWorkOrder.id}-${quickReportingOperation?.operation_id ?? 'op'}`
            : 'quick-report-closed'
        }
        title={
          quickReportingOperation
            ? `${t('app.kuaizhizao.workReporting.createModalTitle')} — ${quickReportingOperation.operation_name || ''}`
            : t('app.kuaizhizao.workReporting.createModalTitle')
        }
        open={quickReportingModalVisible}
        onClose={() => {
          setQuickReportingModalVisible(false)
          setQuickReportingWorkOrder(null)
          setQuickReportingOperation(null)
          setQuickReportingRouteOperations([])
          quickReportingProxyWorkerRef.current = null
          quickReportingTeamRef.current = null
          quickReportingFormRef.current?.resetFields()
        }}
        onFinish={handleQuickReportingSubmit}
        isEdit={false}
        initialValues={quickReportingInitialValues}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        formRef={quickReportingFormRef}
        grid
      >
        <>
          {!!quickReportingLastInboundHint && (
            <Col span={24} style={{ marginBottom: 12 }}>
              <Alert type="info" showIcon title={quickReportingLastInboundHint} />
            </Col>
          )}
        {quickReportingOperation?.reporting_type === 'status' ? (
          <ProFormRadio.Group
            name="completed_status"
            label="完成状态"
            rules={[{ required: true, message: '请选择完成状态' }]}
            options={[
              { label: t('app.kuaizhizao.workOrder.formCompleted'), value: 'completed' },
              { label: t('app.kuaizhizao.workOrder.formIncomplete'), value: 'incomplete' },
            ]}
            colProps={{ span: 24 }}
          />
        ) : (
          <>
            {quickReportingWorkOrder && quickReportingOperation && (
              <Col span={24} style={{ marginBottom: 16 }}>
                <ReportableQuantityPanel
                  operation={quickReportingOperation}
                  workOrderQuantity={Number(quickReportingWorkOrder.quantity) || 0}
                  operations={quickReportingRouteOperations}
                  workOrderId={quickReportingWorkOrder.id}
                  workOrder={quickReportingWorkOrder}
                  unitContext={quickReportingWorkOrder}
                />
              </Col>
            )}
            <ProFormDigit
              name="qualified_quantity"
              label={
                quickReportingWorkOrder?.product_unit
                  ? `合格数量（${quickReportingWorkOrder.product_unit}）`
                  : '合格数量'
              }
              placeholder="合格数量"
              rules={[{ required: true, message: '请输入合格数量' }]}
              min={0}
              fieldProps={{
                precision: 2,
                onFocus: handleQuickReportQualifiedFocus,
                onBlur: handleQuickReportQualifiedBlur,
              }}
              colProps={{ span: 12 }}
            />
            <ProFormDigit
              name="unqualified_quantity"
              label={
                quickReportingWorkOrder?.product_unit
                  ? `不合格数量（${quickReportingWorkOrder.product_unit}）`
                  : '不合格数量'
              }
              placeholder="不合格数量"
              rules={[{ required: true, message: '请输入不合格数量' }]}
              min={0}
              fieldProps={{
                precision: 2,
                onFocus: handleQuickReportUnqualifiedFocus,
                onBlur: handleQuickReportUnqualifiedBlur,
              }}
              colProps={{ span: 12 }}
            />
            <ProFormDependency name={['qualified_quantity', 'unqualified_quantity']}>
              {({ qualified_quantity: qqIn, unqualified_quantity: uqIn }) => {
                const qq = Number(qqIn) || 0
                const uq = Number(uqIn) || 0
                const total = qq + uq
                const remBase =
                  quickReportingWorkOrder && quickReportingOperation
                    ? getRemainingReportableQuantity(
                        quickReportingOperation,
                        Number(quickReportingWorkOrder.quantity) || 0,
                        quickReportingWorkOrder,
                        quickReportingRouteOperations,
                      )
                    : 0
                const rem = quickReportingWorkOrder
                  ? convertBaseQtyToProductionDisplay(remBase, quickReportingWorkOrder)
                  : remBase
                const unitLabel = quickReportingWorkOrder?.product_unit
                  ? ` ${quickReportingWorkOrder.product_unit}`
                  : ''
                const over = total > rem + 1e-9
                return (
                  <Col span={24} style={{ marginBottom: 16 }}>
                    <div>
                      <span style={{ color: token.colorTextSecondary }}>报工数量（自动合计）：</span>
                      <span style={{ fontWeight: 600 }}>
                        {total}
                        {unitLabel}
                      </span>
                    </div>
                    {over && (
                      <Typography.Text type="danger" style={{ display: 'block', marginTop: 8 }}>
                        {t('apps.kuaizhizao.workOrder.quickReport.exceedEffective', {
                          max: `${rem}${unitLabel}`,
                        })}
                      </Typography.Text>
                    )}
                  </Col>
                )
              }}
            </ProFormDependency>
            <ProFormDependency name={['qualified_quantity', 'unqualified_quantity']}>
              {({ unqualified_quantity: uqIn }) => {
                const uq = Number(uqIn) || 0
                if (uq <= 0 || !quickReportingOperation || !operationHasSimpleInspection(quickReportingOperation)) {
                  return null
                }
                const defectOpts = getOperationDefectTypeOptions(quickReportingOperation)
                if (defectOpts.length > 0) {
                  return (
                    <ProFormSelect
                      name="defect_type"
                      label="不良品类型"
                      placeholder="请选择不良品类型"
                      rules={[{ required: true, message: '请选择不良品类型' }]}
                      options={defectOpts}
                      showSearch
                      fieldProps={{ optionFilterProp: 'label' }}
                      colProps={{ span: 24 }}
                    />
                  )
                }
                return (
                  <ProFormTextArea
                    name="defect_reason_text"
                    label="不良品原因"
                    placeholder="请输入不良品原因"
                    rules={[{ required: true, message: '请输入不良品原因' }]}
                    fieldProps={{ rows: 2 }}
                    colProps={{ span: 24 }}
                  />
                )
              }}
            </ProFormDependency>
          </>
        )}
        {canProxyReporting && (
          <>
            <ReportingProducerField
              defaultBadgeUserIds={(quickReportingOperation?.default_operators || [])
                .map((d: { id?: number }) => d.id)
                .filter((n: number | undefined): n is number => typeof n === 'number')}
              onWorkerChange={(u) => {
                quickReportingProxyWorkerRef.current = u
              }}
              onTeamChange={(team) => {
                quickReportingTeamRef.current = team
              }}
              colProps={{ span: 12 }}
            />
            <Col span={24}>
              {currentUser ? (
                <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                  {t('app.kuaizhizao.workReporting.formRecordedByLogin', {
                    name: currentUser.full_name || currentUser.username || '—',
                  })}
                </Typography.Text>
              ) : null}
            </Col>
          </>
        )}
        <ReportingWorkTimeFields />
        <ReportingInboundWarehouseField
          isLastOperation={quickReportingIsLastOperation}
          warehouseRequired={quickReportingWarehouseRequired}
        />
        <ProFormTextArea
          name="remarks"
          label={t('common.remark')}
          placeholder={t('app.kuaizhizao.workReporting.formRemarksPlaceholder')}
          fieldProps={{ rows: 3 }}
          colProps={{ span: 24 }}
        />
        </>
      </FormModalTemplate>

      {!isFormPage ? (
        <FormModalTemplate
          {...workOrderMainFormModalProps}
          open={modalVisible && createWorkOrderMode === 'peer_group'}
        >
          {workOrderMainModalChildren}
        </FormModalTemplate>
      ) : null}

      <Modal
        title={t('app.kuaizhizao.workOrder.modalAddOperation')}
        open={createAddOperationsModalVisible}
        width={520}
        destroyOnHidden
        onOk={handleAppendCreateOperations}
        onCancel={() => {
          setCreateAddOperationsModalVisible(false)
          setCreateAddOperationUuids([])
        }}
        okText={t('common.confirm')}
        cancelText={t('common.cancel')}
        okButtonProps={{ disabled: !createAddOperationUuids.length }}
      >
        <OperationPickPanel
          key={createAddOperationsModalVisible ? 'work-order-op-picker-open' : 'work-order-op-picker-closed'}
          mode="multiple"
          operations={availableCreateOperations as any}
          loading={false}
          multipleValue={createAddOperationUuids}
          onMultipleChange={setCreateAddOperationUuids}
          searchPlaceholder={t('app.kuaizhizao.workOrder.searchOperationPlaceholder')}
        />
      </Modal>

      <UniMaterialBatchPicker
        open={createAddBomMaterialModalVisible}
        hostResource={KUAIZHIZAO_DOC_HOST.workOrder}
        onCancel={() => setCreateAddBomMaterialModalVisible(false)}
        onConfirm={handleAppendBomMaterials}
      />

      <WorkOrderDetailDrawer
        open={drawerVisible}
        zIndex={workOrderDetailDrawerZIndex}
        onClose={() => {
          setDrawerVisible(false)
          setSopSidebarOpen(false)
          setWorkOrderDetail(null)
          setWorkOrderOperations([])
          resetWorkOrderDetailFieldValues()
        }}
        workOrder={workOrderDetail as WorkOrderDetailRecord | null}
        operations={workOrderOperations}
        trackingRefreshKey={woTrackingRefreshKey}
        customFields={workOrderListCustomFields}
        customFieldValues={workOrderDetailCustomFieldValues}
        onOperationsUpdate={async () => {
          if (!workOrderDetail?.id) return
          const panelWorkOrderId = Number(workOrderDetail.id)
          const operationSourceId =
            getWorkOrderOperationSourceId(workOrderDetail) ?? panelWorkOrderId
          const bundle = await syncWorkOrderRowExpand(
            queryClient,
            panelWorkOrderId,
            operationSourceId,
            expandedWorkOrderDetailMapRef.current[panelWorkOrderId]?.manufacturing_mode ||
              (workOrderDetail as WorkOrder).manufacturing_mode ||
              'fabrication',
          )
          applyWorkOrderExpandBundle(panelWorkOrderId, bundle, workOrderDetail)
          setWorkOrderOperations(bundle.operations || [])
        }}
        onEditOperation={(operation) => {
          setCurrentOperation(operation)
          setOperationsModalVisible(true)
        }}
        extra={
          workOrderDetail ? (
            <DetailDrawerActions
              items={[
                {
                  key: 'sop',
                  render: () => (
                    <Button onClick={() => setSopSidebarOpen(true)}>
                      {t('app.kuaizhizao.workOrder.actionRelatedSop')}
                    </Button>
                  ),
                },
                {
                  key: 'release',
                  visible:
                    ['draft', '草稿'].includes(workOrderDetail.status || '') &&
                    (workOrderPerms.canAction?.('submit') ?? false) &&
                    (workOrderDetail.capabilities?.release?.allowed === true ||
                      isWorkOrderPendingReleaseDisplay(workOrderDetail)),
                  render: () => (
                    <Button type="primary" onClick={() => handleRelease(workOrderDetail)}>
                      {t('app.kuaizhizao.workOrder.actionRelease')}
                    </Button>
                  ),
                },
                {
                  key: 'revoke',
                  visible:
                    workOrderDetail.capabilities?.revoke?.allowed === true &&
                    (workOrderPerms.canAction?.('revoke') ?? false),
                  render: () => (
                    <ActionConfirmPopconfirm title={t('app.kuaizhizao.workOrder.modalConfirmRevoke')} description={t('app.kuaizhizao.workOrder.modalRevokeContent', { code: workOrderDetail.code })} onConfirm={() => executeRevoke(workOrderDetail)}>
              <Button danger onClick={(e) => e.stopPropagation()}>
                      {t('app.kuaizhizao.workOrder.actionRevoke')}
                    </Button>
            </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'withdraw-manual-complete',
                  visible:
                    workOrderDetail.capabilities?.withdraw_manual_complete?.allowed === true &&
                    (workOrderPerms.canAction?.('revoke') ?? false),
                  render: () => (
                    <ActionConfirmPopconfirm title={t('app.kuaizhizao.workOrder.modalConfirmWithdrawManualComplete')} description={t('app.kuaizhizao.workOrder.modalWithdrawManualCompleteContent', { code: workOrderDetail.code })} onConfirm={() => executeWithdrawManualComplete(workOrderDetail)}>
              <Button danger onClick={(e) => e.stopPropagation()}>
                      {t('app.kuaizhizao.workOrder.actionWithdrawManualComplete')}
                    </Button>
            </ActionConfirmPopconfirm>
                  ),
                },
                {
                  key: 'add-operation',
                  visible: ['draft', 'released'].includes(workOrderDetail.status || ''),
                  render: () => (
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => {
                        setCurrentOperation(null)
                        setOperationsModalVisible(true)
                        operationFormRef.current?.resetFields()
                      }}
                    >
                      {t('app.kuaizhizao.workOrder.modalAddOperation')}
                    </Button>
                  ),
                },
                {
                  key: 'priority',
                  visible: executionConfig?.priority_enabled !== false,
                  render: () => (
                    <Select
                      value={workOrderDetail.priority || 'normal'}
                      onChange={(value) => handleSetPriority(workOrderDetail, value)}
                      style={{ width: 120 }}
                      options={[
                        { value: 'low', label: t('app.kuaizhizao.workOrder.priorityLow') },
                        { value: 'normal', label: t('app.kuaizhizao.workOrder.priorityNormal') },
                        { value: 'high', label: t('app.kuaizhizao.workOrder.priorityHigh') },
                        { value: 'urgent', label: t('app.kuaizhizao.workOrder.priorityUrgent') },
                      ]}
                    />
                  ),
                },
                {
                  key: 'workflow',
                  visible: workOrderAuditEnabled,
                  render: () => (
                    <UniWorkflowActions
                      {...rowActionKind('skip')}
                      record={workOrderDetail}
                      entityName={t('app.kuaizhizao.workOrder.entityName')}
                      {...WORK_ORDER_WORKFLOW_PROPS}
                      theme="default"
                      onSuccess={() => {
                        void handleWorkOrderAuditSuccess()
                      }}
                      confirmMessages={{
                        submit: isManualAuditEnabled(workOrderDetail.audit)
                          ? t('app.kuaizhizao.workOrder.submitConfirmAudit')
                          : t('app.kuaizhizao.workOrder.submitConfirmAuto'),
                      }}
                    />
                  ),
                },
                {
                  key: 'print',
                  visible: workOrderDetail.id != null && workOrderPerms.canPrint,
                  render: () => (
                    <Button
                      icon={<PrinterOutlined />}
                      onClick={() =>
                        openPrint({ documentType: 'work_order', documentId: workOrderDetail.id! })
                      }
                    >
                      {t('components.uniAction.print')}
                    </Button>
                  ),
                },
              ]}
            />
          ) : null
        }
      />

      <ReworkOrderCreateModal
        key={currentWorkOrderForRework?.id ? String(currentWorkOrderForRework.id) : 'rework-create-empty'}
        open={reworkModalVisible}
        title={t('app.kuaizhizao.reworkOrder.createFromWorkOrderModalTitle')}
        loading={reworkSubmitLoading}
        initialValues={reworkFormInitialValues}
        workOrderCode={currentWorkOrderForRework?.code}
        productName={currentWorkOrderForRework?.product_name}
        reworkableQuantity={reworkableQuantity}
        operations={reworkModalOperations.map((op: any) => ({
          id: op.id,
          sequence: op.sequence,
          operation_code: op.operation_code,
          operation_name: op.operation_name,
          workshop_name: op.workshop_name,
          standard_time: op.standard_time,
        }))}
        formatOperationOption={(op) => ({
          label: `工序${op.sequence || ''} - ${op.operation_name || op.operation_code || op.id}`,
          value: op.id,
        })}
        onClose={() => {
          setReworkModalVisible(false)
          setCurrentWorkOrderForRework(null)
          setReworkModalOperations([])
          setReworkableQuantity(0)
          setReworkDefaultStartOpId(undefined)
        }}
        onStartOperationChange={(startOpId) => {
          if (!currentWorkOrderForRework?.id) return
          void refreshReworkablePreview(currentWorkOrderForRework.id, startOpId)
        }}
        onFinish={handleSubmitRework}
      />

      {/* 工序委外加载预览 */}
      <Modal
        title={t('app.kuaizhizao.outsourceOrder.pullPreviewTitle')}
        open={outsourcePreviewOpen}
        destroyOnHidden
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        onCancel={resetOutsourcePreview}
        okText={t('common.next')}
        cancelText={t('common.cancel')}
        onOk={() => handleOutsourcePreviewConfirm()}
        okButtonProps={{
          disabled:
            !outsourcePreviewData ||
            !!outsourcePreviewData?.has_blocking_issues ||
            !outsourcePreviewSelectedOpIds.some((id) => {
              const row = (outsourcePreviewData?.items || []).find((item) => Number(item.item_id) === id)
              return row && Number(row.max_push_quantity ?? 0) > 0
            }),
        }}
      >
        {outsourcePreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{outsourcePreviewData.summary}</p>
            {outsourcePreviewData.has_blocking_issues && outsourcePreviewData.blocking_reason ? (
              <Alert type="warning" showIcon style={{ marginBottom: 12 }} title={outsourcePreviewData.blocking_reason} />
            ) : null}
            {outsourcePreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={outsourcePreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 960 }}
                rowSelection={{
                  type: 'radio',
                  selectedRowKeys: outsourcePreviewSelectedOpIds.map(String),
                  onChange: (keys) => setOutsourcePreviewSelectedOpIds(keys.map((k) => Number(k))),
                  getCheckboxProps: (row) => ({
                    disabled: Number(row.max_push_quantity ?? 0) <= 0,
                  }),
                }}
                columns={[
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', width: 90, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', width: 90, align: 'right', render: formatQuantity },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.outsourceOrder.pullPreviewNoLines')} />
            )}
            {outsourcePreviewData.tip ? (
              <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
                {outsourcePreviewData.tip}
              </Typography.Paragraph>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* 创建工序委外Modal */}
      <FormModalTemplate
        title={t('app.kuaizhizao.outsourceOrder.createModalTitle')}
        open={outsourceModalVisible}
        onClose={() => {
          setOutsourceModalVisible(false)
          setCurrentWorkOrderForOutsource(null)
          setOutsourceOptionsByOpId({})
          setOutsourceOptionsList([])
          setOutsourceLockedOperationId(null)
          setOutsourceLockedMaxQty(0)
          outsourceFormRef.current?.resetFields()
        }}
        onFinish={handleSubmitOutsource}
        formRef={outsourceFormRef}
        initialValues={
          outsourceLockedOperationId
            ? { work_order_operation_id: outsourceLockedOperationId }
            : undefined
        }
        {...MODAL_CONFIG}
      >
        {currentWorkOrderForOutsource && (
          <>
            <Card size="small" style={{ marginBottom: 16 }}>
              <Row gutter={16}>
                <Col span={12}>
                  <div>
                    <strong>工单编号：</strong>
                    {currentWorkOrderForOutsource.code}
                  </div>
                </Col>
                <Col span={12}>
                  <div>
                    <strong>产品名称：</strong>
                    {currentWorkOrderForOutsource.product_name}
                  </div>
                </Col>
              </Row>
            </Card>
            {outsourceLockedOperationId ? (
              <>
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  title={t('app.kuaizhizao.outsourceOrder.formSourceLocked')}
                />
                <Card size="small" style={{ marginBottom: 16 }}>
                  {(() => {
                    const opt = outsourceOptionsList.find(
                      (row) => Number(row.work_order_operation_id) === Number(outsourceLockedOperationId),
                    )
                    return (
                      <div>
                        <strong>{t('app.kuaizhizao.workReporting.formOperation')}：</strong>
                        {`${opt?.operation_name || '—'} (${opt?.operation_code || '—'})`}
                      </div>
                    )
                  })()}
                </Card>
                <ProFormText name="work_order_operation_id" hidden />
                <Alert
                  type={outsourceLockedMaxQty > 0 ? 'info' : 'warning'}
                  showIcon
                  title={`可委外数量：${outsourceLockedMaxQty}`}
                  style={{ marginBottom: 16 }}
                />
              </>
            ) : null}
            <ProFormSelect
              name="supplier_id"
              label="供应商"
              placeholder="请选择供应商"
              rules={[{ required: true, message: '请选择供应商' }]}
              options={supplierList.map(s => ({
                label: `${s.code} - ${s.name}`,
                value: s.id,
              }))}
              fieldProps={{
                showSearch: true,
                filterOption: (input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase()),
              }}
            />
            {outsourceLockedOperationId ? (
              <ProFormDigit
                name="outsource_quantity"
                label="委外数量"
                placeholder="请输入委外数量"
                rules={[
                  { required: true, message: '请输入委外数量' },
                  {
                    validator: async (_, value) => {
                      if (value == null || value === '') return
                      const qty = Number(value)
                      if (!Number.isFinite(qty) || qty <= 0) {
                        throw new Error('委外数量必须大于 0')
                      }
                      if (qty > outsourceLockedMaxQty) {
                        throw new Error(`委外数量不能超过可委外数量（${outsourceLockedMaxQty}）`)
                      }
                    },
                  },
                ]}
                min={0}
                max={outsourceLockedMaxQty > 0 ? outsourceLockedMaxQty : undefined}
                fieldProps={{ precision: 2 }}
                extra={`最多可委外 ${outsourceLockedMaxQty}`}
              />
            ) : null}
            <ProFormDigit
              name="unit_price"
              label="单价"
              placeholder="请输入单价（可选）"
              min={0}
              fieldProps={{ precision: 2 }}
            />
            <ProFormDatePicker
              name="planned_start_date"
              label="计划开始时间"
              placeholder="请选择计划开始时间"
              fieldProps={{ showTime: true }}
            />
            <ProFormDatePicker
              name="planned_end_date"
              label="计划结束时间"
              placeholder="请选择计划结束时间"
              fieldProps={buildFutureDateShortcutFieldProps({
                getForm: () => outsourceFormRef.current,
                fieldName: 'planned_end_date',
                baseFieldName: 'planned_start_date',
                t,
                fieldProps: { showTime: true },
              })}
            />
            <ProFormTextArea
              name="remarks"
              label="备注"
              placeholder="请输入备注（可选）"
              fieldProps={{ rows: 3 }}
            />
          </>
        )}
      </FormModalTemplate>

      {/* 派工Modal */}
      <FormModalTemplate
        title="工序派工"
        className="form-modal-no-title-accent"
        open={dispatchModalVisible}
        onClose={() => {
          setDispatchModalVisible(false)
          setCurrentOperationForDispatch(null)
          setCurrentWorkOrderForDispatch(null)
        }}
        onFinish={handleDispatch}
        formRef={dispatchFormRef}
        loading={dispatchPickListsLoading}
        grid={false}
        width={MODAL_CONFIG.LARGE_WIDTH}
        {...MODAL_CONFIG}
      >
        {currentOperationForDispatch && currentWorkOrderForDispatch && (
          <>
            <Row gutter={[16, 16]} style={{ width: '100%' }}>
              <Col span={24}>
                <Card size="small" style={{ marginBottom: 0, backgroundColor: token.colorFillTertiary }}>
                  <Row gutter={16}>
                    <Col span={12}>
                      <div style={{ marginBottom: 4 }}>
                        <strong>工单编号：</strong>
                        {currentWorkOrderForDispatch.code}
                      </div>
                      <div>
                        <strong>产品名称：</strong>
                        {currentWorkOrderForDispatch.product_name}
                      </div>
                    </Col>
                    <Col span={12}>
                      <div style={{ marginBottom: 4 }}>
                        <strong>当前工序：</strong>
                        {currentOperationForDispatch.operation_name}
                      </div>
                      <div>
                        <strong>计划数量：</strong>
                        <span style={{ color: token.colorPrimary, fontWeight: 'bold' }}>
                          {currentWorkOrderForDispatch.quantity}
                        </span>
                      </div>
                    </Col>
                  </Row>
                </Card>
              </Col>

              <Col xs={24} sm={12}>
                <ProFormItem name="workshop_id" label="分配车间">
                  <UniDropdown
                    placeholder="请选择车间（可选）"
                    allowClear
                    showSearch
                    options={workshopList.map((w: any) => ({
                      label: `${w.code ?? ''} - ${w.name ?? ''}`.trim() || String(w.id),
                      value: w.id,
                    }))}
                    advancedSearch={{
                      label: '高级搜索车间',
                      fields: [
                        { name: 'code', label: '车间编号', type: 'text' },
                        { name: 'name', label: '车间名称', type: 'text' },
                      ],
                      onSearch: async (params: Record<string, string>) => {
                        const list = await workshopApi.list({ is_active: true, limit: 500 }).catch(() => ({
                          items: [],
                          total: 0,
                        }))
                        const arr = factoryListItems(list as any)
                        const codeQ = (params?.code || '').toString().trim().toLowerCase()
                        const nameQ = (params?.name || '').toString().trim().toLowerCase()
                        return arr
                          .filter((w: any) => {
                            const c = String(w.code ?? '').toLowerCase()
                            const n = String(w.name ?? '').toLowerCase()
                            if (codeQ && !c.includes(codeQ)) return false
                            if (nameQ && !n.includes(nameQ)) return false
                            return true
                          })
                          .map((w: any) => ({
                            value: w.id,
                            label: `${w.code ?? ''} - ${w.name ?? ''}`.trim() || String(w.id),
                          }))
                      },
                    }}
                  />
                </ProFormItem>
              </Col>

              <Col xs={24} sm={12}>
                <ProFormItem
                  name="assigned_personnel"
                  label="分配人员/小组"
                  tooltip="可同时选择具体的生产人员或整个工作小组"
                >
                  <UniDropdown
                    placeholder="请选择人员或小组"
                    allowClear
                    showSearch
                    mode="multiple"
                    options={personnelOptions}
                    advancedSearch={{
                      label: t('app.kuaizhizao.workOrder.formAdvancedSearch'),
                      fields: [
                        { name: 'name', label: '名称/用户名', type: 'text' },
                      ],
                      onSearch: async (params: Record<string, string>) => {
                        const nameQ = (params?.name || '').toString().trim().toLowerCase();
                        return personnelOptions.filter(opt => opt.label.toLowerCase().includes(nameQ));
                      },
                    }}
                  />
                </ProFormItem>
              </Col>

              <Col xs={24} sm={12}>
                <ProFormItem
                  name="assigned_resource"
                  label="分配工位/工作中心"
                  tooltip="可同时选择具体的工作中心或具体的工位"
                >
                  <UniDropdown
                    placeholder="请选择工位或工作中心"
                    allowClear
                    showSearch
                    mode="multiple"
                    options={resourceOptions}
                    advancedSearch={{
                      label: t('app.kuaizhizao.workOrder.formAdvancedSearch'),
                      fields: [
                        { name: 'name', label: '名称/编号', type: 'text' },
                      ],
                      onSearch: async (params: Record<string, string>) => {
                        const nameQ = (params?.name || '').toString().trim().toLowerCase();
                        return resourceOptions.filter(opt => opt.label.toLowerCase().includes(nameQ));
                      },
                    }}
                  />
                </ProFormItem>
              </Col>

              <Col xs={24} sm={12}>
            <ProFormItem
              name="assigned_equipment_ids"
              label={t('app.kuaizhizao.workOrder.equipmentDispatchPreview.assignEquipmentLabel')}
              tooltip={
                Number(currentOperationForDispatch?.operation_id ?? currentOperationForDispatch?.operationId ?? 0) > 0
                  ? t('app.kuaizhizao.workOrder.equipmentDispatchPreview.capableEquipmentTooltip')
                  : undefined
              }
              trigger="onChange"
            >
              <EquipmentDispatchFieldTrigger
                equipmentList={equipmentList}
                snapshotsById={equipmentDispatchSnapshotsById}
                onOpenSelect={() => setEquipmentDispatchSelectOpen(true)}
              />
            </ProFormItem>
              </Col>

              <Col xs={24} sm={12}>
            <ProFormItem
              name="assigned_mold_id"
              label="分配模具"
            >
              <UniDropdown
                placeholder="请选择模具（可选）"
                allowClear
                showSearch
                options={moldList.map((item: any) => ({
                  label: `${item.code || ''} - ${item.name}`,
                  value: item.id,
                }))}
                advancedSearch={{
                  label: '高级搜索模具',
                  fields: [
                    { name: 'code', label: '模具编号', type: 'text' },
                    { name: 'name', label: '模具名称', type: 'text' },
                  ],
                  onSearch: async (params: Record<string, string>) => {
                    const res = await getMoldList({
                      is_active: true,
                      limit: 300,
                    }).catch(() => ({ items: [] }))
                    const items = res?.items ?? []
                    const codeQ = (params?.code || '').toString().trim().toLowerCase()
                    const nameQ = (params?.name || '').toString().trim().toLowerCase()
                    return items
                      .filter((m: any) => {
                        const c = String(m.code ?? '').toLowerCase()
                        const n = String(m.name ?? '').toLowerCase()
                        if (codeQ && !c.includes(codeQ)) return false
                        if (nameQ && !n.includes(nameQ)) return false
                        return true
                      })
                      .map((m: any) => ({
                        value: m.id,
                        label: `${m.code || ''} - ${m.name}`,
                      }))
                  },
                }}
              />
            </ProFormItem>
              </Col>

              <Col xs={24} sm={12}>
            <ProFormItem
              name="assigned_tool_id"
              label="分配工装"
            >
              <UniDropdown
                placeholder="请选择工装（可选）"
                allowClear
                showSearch
                options={toolList.map((item: any) => ({
                  label: `${item.code || ''} - ${item.name}`,
                  value: item.id,
                }))}
                advancedSearch={{
                  label: '高级搜索工装',
                  fields: [
                    { name: 'code', label: '工装编号', type: 'text' },
                    { name: 'name', label: '工装名称', type: 'text' },
                  ],
                  onSearch: async (params: Record<string, string>) => {
                    const res = await toolApi.list({ limit: 300 }).catch(() => ({ items: [] }))
                    const items = (res as any)?.items ?? (Array.isArray(res) ? res : [])
                    const codeQ = (params?.code || '').toString().trim().toLowerCase()
                    const nameQ = (params?.name || '').toString().trim().toLowerCase()
                    return (Array.isArray(items) ? items : [])
                      .filter((t: any) => {
                        const c = String(t.code ?? '').toLowerCase()
                        const n = String(t.name ?? '').toLowerCase()
                        if (codeQ && !c.includes(codeQ)) return false
                        if (nameQ && !n.includes(nameQ)) return false
                        return true
                      })
                      .map((t: any) => ({
                        value: t.id,
                        label: `${t.code || ''} - ${t.name}`,
                      }))
                  },
                }}
              />
            </ProFormItem>
              </Col>

              <Col span={24}>
                <ProFormTextArea
                  name="remarks"
                  label="派工备注"
                  placeholder="请输入派工说明（可选）"
                  fieldProps={{ rows: 3 }}
                />
              </Col>
            </Row>
            <ProFormDependency name={['assigned_equipment_ids']}>
              {({ assigned_equipment_ids: assignedEquipmentIds }) => (
                <EquipmentDispatchSelectModal
                  open={equipmentDispatchSelectOpen}
                  onClose={() => setEquipmentDispatchSelectOpen(false)}
                  value={Array.isArray(assignedEquipmentIds) ? assignedEquipmentIds : []}
                  onConfirm={(equipmentIds) => {
                    dispatchFormRef.current?.setFieldsValue?.({ assigned_equipment_ids: equipmentIds })
                  }}
                  equipmentList={equipmentList}
                  snapshotsById={equipmentDispatchSnapshotsById}
                  listLoading={dispatchPickListsLoading}
                  snapshotsLoading={equipmentDispatchSnapshotsLoading}
                  canReadSnapshots={equipmentReadPerms.canRead}
                  onOpenDetail={handleOpenEquipmentDispatchPreviewFromSnapshot}
                  dispatchOperationPlannedStart={currentOperationForDispatch?.planned_start_date}
                  dispatchOperationPlannedEnd={currentOperationForDispatch?.planned_end_date}
                  dispatchOperationId={Number(
                    currentOperationForDispatch?.operation_id ??
                      currentOperationForDispatch?.operationId ??
                      0,
                  )}
                />
              )}
            </ProFormDependency>
          </>
        )}
      </FormModalTemplate>

      <EquipmentDispatchPreviewModal
        open={equipmentDispatchPreviewOpen}
        onClose={() => {
          setEquipmentDispatchPreviewOpen(false)
          setEquipmentDispatchPreviewUuid(null)
        }}
        equipmentUuid={equipmentDispatchPreviewUuid}
        equipmentCode={equipmentDispatchPreviewMeta.code}
        equipmentName={equipmentDispatchPreviewMeta.name}
      />

      {/* 拆分工单Modal */}
      <Modal
        title={
          currentWorkOrderForSplit &&
          ['split', '已拆分'].includes(currentWorkOrderForSplit.status || '')
            ? '拆分剩余数量'
            : '拆分工单'
        }
        open={splitModalVisible}
        onCancel={() => {
          setSplitModalVisible(false)
          setCurrentWorkOrderForSplit(null)
          setSplitQuantities([])
          setSplitSerialNos([])
          setSplitCount(2)
          setSplitType('count')
        }}
        onOk={handleSubmitSplit}
        width={MODAL_CONFIG.SMALL_WIDTH}
        okText="确认拆分"
        cancelText="取消"
      >
        {currentWorkOrderForSplit && (() => {
          const isFollowUpSplit = ['split', '已拆分'].includes(currentWorkOrderForSplit.status || '')
          const splitBudget = isFollowUpSplit
            ? Number(currentWorkOrderForSplit.split_remaining_quantity ?? 0)
            : Number(currentWorkOrderForSplit.quantity ?? 0)
          const splitTotal = splitQuantities.reduce((sum, q) => sum + q, 0)
          const serialTracking = supportsWorkOrderSerialSplit(currentWorkOrderForSplit)
          const splitBudgetInt = Number.isFinite(splitBudget) ? Math.floor(splitBudget) : 0
          const allocatedSerials = (currentWorkOrderForSplit.allocated_serial_nos ?? []).filter(Boolean)
          const splitTypeOptions = [
            { label: '等量拆分', value: 'count' as const },
            { label: '指定数量拆分', value: 'quantity' as const },
            ...(serialTracking
              ? [{ label: t('app.kuaizhizao.workOrder.formSplitBySerial'), value: 'serial' as const }]
              : []),
          ]
          return (
          <div>
            <div style={{ marginBottom: 16 }}>
              <div>
                <strong>原工单编号：</strong>
                {currentWorkOrderForSplit.code}
              </div>
              <div>
                <strong>原工单名称：</strong>
                {currentWorkOrderForSplit.name}
              </div>
              <div>
                <strong>{isFollowUpSplit ? '原数量（剩余数量）：' : '原工单数量：'}</strong>
                {isFollowUpSplit
                  ? formatWorkOrderListQuantity(currentWorkOrderForSplit)
                  : currentWorkOrderForSplit.quantity}
              </div>
            </div>

            <ProForm
              submitter={false}
              initialValues={{
                splitType: splitType,
                splitCount: splitCount,
              }}
              onValuesChange={changedValues => {
                if (changedValues.splitType !== undefined) {
                  setSplitType(changedValues.splitType)
                  if (changedValues.splitType === 'count') {
                    setSplitQuantities([])
                  } else {
                    setSplitCount(2)
                  }
                }
                if (changedValues.splitCount !== undefined) {
                  setSplitCount(changedValues.splitCount)
                }
              }}
            >
              <ProFormRadio.Group
                name="splitType"
                label="拆分方式"
                options={splitTypeOptions}
              />

              {splitType === 'serial' ? (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ marginBottom: 8, fontWeight: 'bold' }}>
                    {t('app.kuaizhizao.workOrder.formSplitSerialNosLabel')}
                  </div>
                  <Select
                    mode="tags"
                    style={{ width: '100%' }}
                    placeholder={t('app.kuaizhizao.workOrder.formSplitSerialNosPlaceholder')}
                    value={splitSerialNos}
                    onChange={(vals) => setSplitSerialNos(vals as string[])}
                    tokenSeparators={[',', ' ', '\n']}
                  />
                  <div style={{ marginTop: 8, color: '#999', fontSize: 12 }}>
                    {t('app.kuaizhizao.workOrder.formSplitSerialNosHint', {
                      selected: splitSerialNos.filter((s) => String(s).trim()).length,
                      budget: splitBudgetInt,
                    })}
                    {splitBudgetInt > 0 && splitBudget !== splitBudgetInt && (
                      <span style={{ color: '#ff4d4f' }}>
                        {t('app.kuaizhizao.workOrder.formSplitSerialIntegerOnly')}
                      </span>
                    )}
                  </div>
                  {allocatedSerials.length > 0 && (
                    <div style={{ marginTop: 8, color: '#999', fontSize: 12 }}>
                      {t('app.kuaizhizao.workOrder.formSplitSerialAllocated', {
                        list: allocatedSerials.join('、'),
                      })}
                    </div>
                  )}
                </div>
              ) : splitType === 'count' ? (
                <ProFormDigit
                  name="splitCount"
                  label="拆分成几个工单"
                  min={isFollowUpSplit ? 1 : 2}
                  max={100}
                  placeholder={isFollowUpSplit ? '请输入拆分数（1-100）' : '请输入拆分数（2-100）'}
                  fieldProps={{
                    onChange: value => setSplitCount(value || (isFollowUpSplit ? 1 : 2)),
                  }}
                  extra={
                    <div style={{ marginTop: 8, color: '#999', fontSize: 12 }}>
                      每个工单数量：
                      {splitBudget
                        ? (splitBudget / splitCount).toFixed(2)
                        : 0}
                      {splitBudget && splitBudget % splitCount !== 0 && (
                          <span style={{ color: '#ff4d4f' }}>（不能整除，请使用指定数量拆分）</span>
                        )}
                    </div>
                  }
                />
              ) : (
                <div>
                  <div style={{ marginBottom: 8, fontWeight: 'bold' }}>每个拆分工单的数量</div>
                  {splitQuantities.map((quantity, index) => (
                    <div
                      key={index}
                      style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <InputNumber
                        min={0}
                        value={quantity}
                        onChange={value => handleUpdateSplitQuantity(index, value)}
                        style={{ flex: 1 }}
                        placeholder={`工单${index + 1}数量`}
                        precision={quantityDecimals}
                      />
                      <Button
                        type="link"
                        danger
                        onClick={() => handleRemoveSplitQuantity(index)}
                        disabled={splitQuantities.length <= 1}
                      >
                        删除
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="dashed"
                    onClick={handleAddSplitQuantity}
                    style={{ width: '100%', marginTop: 8 }}
                  >
                    + 添加工单
                  </Button>
                  <div style={{ marginTop: 8, color: '#999', fontSize: 12 }}>
                    总数量：{splitTotal.toFixed(2)} / {splitBudget}
                    {!isFollowUpSplit && splitTotal !== splitBudget && (
                      <span style={{ color: '#ff4d4f' }}>（数量总和必须等于原工单数量）</span>
                    )}
                    {isFollowUpSplit && splitTotal > splitBudget && (
                      <span style={{ color: '#ff4d4f' }}>（数量总和不能大于剩余数量）</span>
                    )}
                  </div>
                </div>
              )}
            </ProForm>
          </div>
          )
        })()}
      </Modal>

      {/* 工单工序编辑Modal */}
      <FormModalTemplate
        title={
          currentOperation
            ? t('app.kuaizhizao.workOrder.modalEditOperation')
            : t('app.kuaizhizao.workOrder.modalAddOperation')
        }
        open={operationsModalVisible}
        onClose={() => {
          setOperationsModalVisible(false)
          setCurrentOperation(null)
          operationFormRef.current?.resetFields()
        }}
        afterOpenChange={(opened) => {
          // destroyOnHidden：打开后表单才挂载，须在此回填；打开前 setFieldsValue 会落空
          if (!opened) return
          const values = buildWorkOrderOperationFormValues(currentOperation)
          if (values) {
            operationFormRef.current?.setFieldsValue(values)
          } else {
            operationFormRef.current?.resetFields()
          }
        }}
        initialValues={buildWorkOrderOperationFormValues(currentOperation)}
        isEdit={Boolean(currentOperation)}
        onFinish={async (values: any) => {
          try {
            if (!workOrderDetail?.id) {
              throw new Error('工单ID不存在')
            }

            const formValues =
              operationFormRef.current?.getFieldsValue(true) ?? values
            const mergedValues = { ...values, ...formValues }
            let operationCode = String(mergedValues.operation_code ?? '').trim()
            let operationName = String(mergedValues.operation_name ?? '').trim()
            const operationId = mergedValues.operation_id
            if ((!operationCode || !operationName) && operationId) {
              const operations = unwrapProcessPagedList(
                await operationApi.list({ isActive: true, limit: 1000 })
              )
              const masterOp = operations.find((op: any) => op.id === operationId)
              if (masterOp) {
                operationCode = String(masterOp.code ?? masterOp.mainCode ?? '').trim()
                operationName = String(masterOp.name ?? '').trim()
              }
            }
            if (!operationCode || !operationName) {
              throw new Error('请选择工序并确保工序编号与名称有效')
            }

            const operationPayload = {
              ...mergedValues,
              operation_code: operationCode,
              operation_name: operationName,
              planned_start_date: toApiDateTimeString(mergedValues.planned_start_date),
              planned_end_date: toApiDateTimeString(mergedValues.planned_end_date),
            }

            const operationsRaw = await workOrderApi.getOperations(
              workOrderDetail.id.toString()
            )
            const currentOperations = Array.isArray(operationsRaw)
              ? operationsRaw
              : Array.isArray((operationsRaw as { operations?: unknown })?.operations)
                ? ((operationsRaw as { operations: any[] }).operations)
                : []

            // 如果是编辑，更新对应工序；如果是新增，添加到列表
            let updatedOperations: any[]
            if (currentOperation) {
              const editingOpId = Number(currentOperation.id)
              // 编辑：更新对应工序（id 须 Number 比较，避免 string/number 严格相等漏改）
              updatedOperations = currentOperations.map((op: any) => {
                if (Number(op.id) === editingOpId) {
                  return {
                    ...op,
                    ...operationPayload,
                    sequence: op.sequence, // 保持sequence不变
                  }
                }
                return op
              })
              if (
                Number.isFinite(editingOpId) &&
                !updatedOperations.some((op: any) => Number(op.id) === editingOpId)
              ) {
                throw new Error('未找到要更新的工序，请关闭后重试')
              }
            } else {
              // 新增：计算新的sequence
              const maxSequence =
                currentOperations.length > 0
                  ? Math.max(...currentOperations.map((op: any) => op.sequence || 0))
                  : 0
              updatedOperations = [
                ...currentOperations,
                {
                  ...operationPayload,
                  sequence: maxSequence + 1,
                },
              ]
            }

            // 更新工序列表（重新排序sequence）
            const sortedOperations = updatedOperations.map((op, index) => ({
              ...op,
              sequence: index + 1,
            }))

            await workOrderApi.updateOperations(workOrderDetail.id.toString(), {
              operations: sortedOperations,
            })

            messageApi.success(currentOperation ? '工序更新成功' : '工序添加成功')
            setOperationsModalVisible(false)
            setCurrentOperation(null)
            operationFormRef.current?.resetFields()

            // 刷新详情抽屉工序列表，并写穿列表展开工序卡缓存（计划时间等）
            const panelWorkOrderId = Number(workOrderDetail.id)
            const operationSourceId =
              getWorkOrderOperationSourceId(workOrderDetail) ?? panelWorkOrderId
            const bundle = await syncWorkOrderRowExpand(
              queryClient,
              panelWorkOrderId,
              operationSourceId,
              expandedWorkOrderDetailMapRef.current[panelWorkOrderId]?.manufacturing_mode ||
                (workOrderDetail as WorkOrder).manufacturing_mode ||
                'fabrication',
            )
            applyWorkOrderExpandBundle(panelWorkOrderId, bundle, workOrderDetail)
            setWorkOrderOperations(bundle.operations || [])
          } catch (error: any) {
            messageApi.error(getApiErrorMessage(error, t('common.operationFailed')))
            throw error
          }
        }}
        formRef={operationFormRef}
        width={MODAL_CONFIG.LARGE_WIDTH}
      >
        <ProFormSelect
          name="operation_id"
          label="工序"
          placeholder="请选择工序"
          rules={[{ required: true, message: '请选择工序' }]}
          params={{
            ensureOperationId: currentOperation?.operation_id ?? currentOperation?.operationId,
            ensureOperationCode:
              currentOperation?.operation_code ?? currentOperation?.operationCode,
            ensureOperationName:
              currentOperation?.operation_name ?? currentOperation?.operationName,
          }}
          request={async (params) => {
            try {
              const operations = unwrapProcessPagedList(await operationApi.list({ isActive: true, limit: 1000 }))
              const options = operations.map((op: any) => ({
                label: `${op.code} - ${op.name}`,
                value: op.id,
                operation: op,
              }))
              // 编辑时若主数据未启用/不在列表，仍展示当前工序选项，避免下拉空白
              const ensureId = Number(params?.ensureOperationId)
              if (
                Number.isFinite(ensureId) &&
                ensureId > 0 &&
                !options.some((opt) => Number(opt.value) === ensureId)
              ) {
                const code = String(params?.ensureOperationCode ?? '').trim()
                const name = String(params?.ensureOperationName ?? '').trim()
                options.unshift({
                  label: code && name ? `${code} - ${name}` : name || code || String(ensureId),
                  value: ensureId,
                  operation: {
                    id: ensureId,
                    code,
                    name,
                  },
                })
              }
              return options
            } catch (error) {
              return []
            }
          }}
          fieldProps={{
            onChange: async (value: number, option: any) => {
              if (option?.operation) {
                const op = option.operation
                operationFormRef.current?.setFieldsValue({
                  operation_code: op.code,
                  operation_name: op.name,
                })
              }
            },
          }}
        />
        <ProFormText name="operation_code" label="工序编号" disabled />
        <ProFormText name="operation_name" label="工序名称" disabled />
        <ProFormSelect
          name="workshop_id"
          label="车间"
          placeholder="请选择车间"
          params={{
            ensureWorkshopId: currentOperation?.workshop_id ?? currentOperation?.workshopId,
            ensureWorkshopName:
              currentOperation?.workshop_name ?? currentOperation?.workshopName,
          }}
          request={async (params) => {
            try {
              const workshops = factoryListItems(await workshopApi.list({ limit: 1000 }))
              const options = workshops.map((ws: any) => ({
                label: ws.name,
                value: ws.id,
                workshop: ws,
              }))
              const ensureId = Number(params?.ensureWorkshopId)
              if (
                Number.isFinite(ensureId) &&
                ensureId > 0 &&
                !options.some((opt) => Number(opt.value) === ensureId)
              ) {
                const name = String(params?.ensureWorkshopName ?? '').trim()
                options.unshift({
                  label: name || String(ensureId),
                  value: ensureId,
                  workshop: { id: ensureId, name },
                })
              }
              return options
            } catch (error) {
              return []
            }
          }}
          fieldProps={{
            onChange: async (value: number, option: any) => {
              if (option?.workshop) {
                const ws = option.workshop
                operationFormRef.current?.setFieldsValue({
                  workshop_name: ws.name,
                })
              }
            },
          }}
        />
        <ProFormText name="workshop_name" label="车间名称" disabled />
        <ProFormDigit
          name="standard_time"
          label="标准工时（小时）"
          placeholder="请输入标准工时"
          min={0}
          precision={2}
          initialValue={0}
        />
        <ProFormDigit
          name="setup_time"
          label="准备时间（小时）"
          placeholder="请输入准备时间"
          min={0}
          precision={2}
          initialValue={0}
        />
        <ProFormDatePicker
          name="planned_start_date"
          label="计划开始时间"
          placeholder="请选择计划开始时间"
          fieldProps={{ showTime: true }}
        />
        <ProFormDatePicker
          name="planned_end_date"
          label="计划结束时间"
          placeholder="请选择计划结束时间"
          fieldProps={buildFutureDateShortcutFieldProps({
            getForm: () => operationFormRef.current,
            fieldName: 'planned_end_date',
            baseFieldName: 'planned_start_date',
            t,
            fieldProps: { showTime: true },
          })}
        />
        <ProFormTextArea
          name="remarks"
          label="备注"
          placeholder="请输入备注"
          fieldProps={{ rows: 3 }}
        />
      </FormModalTemplate>

      {/* 冻结工单Modal */}
      <FormModalTemplate
        title="冻结工单"
        open={freezeModalVisible}
        onClose={() => {
          setFreezeModalVisible(false)
          setCurrentWorkOrderForFreeze(null)
          freezeFormRef.current?.resetFields()
        }}
        onFinish={handleSubmitFreeze}
        isEdit={false}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        formRef={freezeFormRef}
      >
        <ProFormTextArea
          name="freeze_reason"
          label="冻结原因"
          placeholder="请输入冻结原因（必填）"
          rules={[{ required: true, message: '请输入冻结原因' }]}
          fieldProps={{
            rows: 4,
          }}
        />
      </FormModalTemplate>

      {/* 批量下达+智能检查Modal */}
      <Modal
        title="批量下达工单 - 智能检查结果"
        open={batchReleaseModalVisible}
        onCancel={() => {
          setBatchReleaseModalVisible(false)
          setBatchReleaseCheckResults([])
        }}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        footer={[
          <Button {...rowActionKind('revoke')}
            key="cancel"
            onClick={() => {
              setBatchReleaseModalVisible(false)
              setBatchReleaseCheckResults([])
            }}
          >
            取消
          </Button>,
          <Button {...rowActionKind('skip')}
            key="ignore"
            onClick={() => handleSubmitBatchRelease(true)}
            disabled={batchReleaseLoading}
          >
            忽略异常，强制下达所有
          </Button>,
          <Button {...rowActionKind('submit')}
            key="submit"
            type="primary"
            onClick={() => handleSubmitBatchRelease(false)}
            disabled={
              batchReleaseLoading || batchReleaseCheckResults.filter(r => r.passed).length === 0
            }
          >
            确认下达正常工单 ({batchReleaseCheckResults.filter(r => r.passed).length}个)
          </Button>,
        ]}
      >
        <Spin spinning={batchReleaseLoading}>
          <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {batchReleaseCheckResults.length > 0 ? (
              <Space orientation="vertical" style={{ width: '100%' }} size="medium">
                {batchReleaseCheckResults.map((result, index) => (
                  <Card
                    key={index}
                    size="small"
                    style={{
                      border: result.passed ? '1px solid #52c41a' : '1px solid #ff4d4f',
                      backgroundColor: result.passed ? '#f6ffed' : '#fff2f0',
                    }}
                  >
                    <Row gutter={16}>
                      <Col span={6}>
                        <div>
                          <strong>工单编号：</strong>
                          {result.workOrder.code}
                        </div>
                      </Col>
                      <Col span={6}>
                        <div>
                          <strong>产品：</strong>
                          {result.workOrder.product_name}
                        </div>
                      </Col>
                      <Col span={6}>
                        <div>
                          <strong>状态：</strong>
                          <Tag color={result.passed ? 'success' : 'error'}>
                            {result.passed ? '通过' : '异常'}
                          </Tag>
                        </div>
                      </Col>
                      <Col span={6}>
                        {result.workOrder.is_frozen && <Tag color="error" variant="solid">{t('app.kuaizhizao.workOrder.tagFrozen')}</Tag>}
                      </Col>
                    </Row>
                    {result.errors.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ color: '#ff4d4f', fontWeight: 'bold' }}>错误：</div>
                        <ul style={{ margin: '4px 0', paddingLeft: 20 }}>
                          {result.errors.map((error: string, i: number) => (
                            <li key={i} style={{ color: '#ff4d4f' }}>
                              {error}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {result.warnings.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ color: '#faad14', fontWeight: 'bold' }}>警告：</div>
                        <ul style={{ margin: '4px 0', paddingLeft: 20 }}>
                          {result.warnings.map((warning: string, i: number) => (
            <li key={i} style={{ color: '#faad14' }}>
                              {warning}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </Card>
                ))}
              </Space>
            ) : (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#999' }}>
                正在检查工单...
              </div>
            )}
          </div>
        </Spin>
      </Modal>

      {/* 批量冻结Modal */}
      <Modal
        title="批量冻结工单"
        open={batchFreezeModalVisible}
        onOk={handleSubmitBatchFreeze}
        onCancel={() => {
          setBatchFreezeModalVisible(false)
          setBatchFreezeReason('')
        }}
      >
        <div style={{ marginBottom: 16 }}>
          已选择 <strong>{selectedWorkOrderIds.length}</strong> 个工单进行冻结
        </div>
        <div style={{ marginBottom: 16 }}>
          <div style={{ marginBottom: 8, fontWeight: 500 }}>
            冻结原因 <span style={{ color: '#ff4d4f' }}>*</span>
          </div>
          <Input.TextArea
            rows={4}
            value={batchFreezeReason}
            onChange={e => setBatchFreezeReason(e.target.value)}
            placeholder="请输入冻结原因（必填）"
          />
        </div>
      </Modal>

      {/* 合并为组工单 Modal */}
      <FormModalTemplate
        title="合并为组工单"
        open={mergeModalVisible}
        onClose={() => {
          setMergeModalVisible(false)
          setMergeTargetWorkOrderIds([])
          mergeFormRef.current?.resetFields()
        }}
        onFinish={handleSubmitMerge}
        formRef={mergeFormRef}
        loading={mergeLoading}
        width={MODAL_CONFIG.STANDARD_WIDTH}
      >
        <div style={{ marginBottom: 16 }}>
          已选择 <strong>{mergeTargetWorkOrderIds.length}</strong> 张主工单编入同一工单组。
          <br />
          原工单均保留；列表以虚拟工单组为父行，成员平级展示，无需指定组成品。
        </div>
        <ProFormTextArea
          name="remarks"
          label="工单组名称"
          placeholder="请输入工单组名称（可选；未填则显示默认名称）"
          fieldProps={{ rows: 3 }}
        />
      </FormModalTemplate>

      {/* 批量设置优先级Modal */}
      <Modal
        title="批量设置优先级"
        open={batchPriorityModalVisible}
        onOk={handleSubmitBatchPriority}
        onCancel={() => setBatchPriorityModalVisible(false)}
        okText="确定"
        cancelText="取消"
      >
        <div style={{ padding: '16px 0' }}>
          <div style={{ marginBottom: 16 }}>
            已选择 <strong>{selectedWorkOrderIds.length}</strong> 个工单
          </div>
          <div>
            <div style={{ marginBottom: 8 }}>优先级：</div>
            <Select
              value={batchPriority}
              onChange={value => setBatchPriority(value)}
              style={{ width: '100%' }}
            >
              <Select.Option value="low">{t('app.kuaizhizao.workOrder.priorityLow')}</Select.Option>
              <Select.Option value="normal">{t('app.kuaizhizao.workOrder.priorityNormal')}</Select.Option>
              <Select.Option value="high">{t('app.kuaizhizao.workOrder.priorityHigh')}</Select.Option>
              <Select.Option value="urgent">{t('app.kuaizhizao.workOrder.priorityUrgent')}</Select.Option>
            </Select>
          </div>
        </div>
      </Modal>

      {/* 紧急插单模拟 Modal (Phase 4) */}
      <Modal
        title="紧急插单影响模拟"
        open={urgentSimulationVisible}
        onCancel={() => {
          setUrgentSimulationVisible(false);
          setSimulationResult(null);
        }}
        width={1000}
        footer={null}
        destroyOnHidden
      >
        <Row gutter={24}>
          <Col span={10}>
            <Card title="插单基本信息" size="small">
              <ProForm
                onFinish={handleUrgentOrderSimulation}
                submitter={{
                  searchConfig: { submitText: '开始模拟分析' },
                  render: (_, dom) => <div style={{ marginTop: 16 }}>{dom}</div>,
                }}
              >
                <Suspense fallback={<Spin style={{ margin: '12px 0' }} />}>
                  <LazyUniMaterialSelect
                    name="product_id"
                    label={t('app.kuaizhizao.workOrder.colProduct')}
                    placeholder={t('app.kuaizhizao.workOrder.formSelectProduct')}
                    required
                    hostResource={KUAIZHIZAO_DOC_HOST.workOrder}
                    showQuickCreate={false}
                    showAdvancedSearch
                    fillMapping={{}}
                  />
                </Suspense>
                <ProFormDigit name="quantity" label="计划数量" initialValue={1} min={1} required />
                <ProFormDateRangePicker
                  name="planned_range"
                  label="计划起止日期"
                  required
                  fieldProps={{ showTime: true, style: { width: '100%' } }}
                />
                <ProFormSelect
                  name="priority"
                  label="优先级"
                  initialValue="urgent"
                  options={[
                    { label: t('app.kuaizhizao.workOrder.priorityUrgent'), value: 'urgent' },
                    { label: '特急', value: 'critical' },
                  ]}
                />
              </ProForm>
            </Card>
          </Col>
          <Col span={14}>
            <Card title="模拟分析结果" size="small" loading={simulationLoading}>
              {!simulationResult ? (
                <Empty description="请在左侧填写信息并点击“开始模拟分析”" />
              ) : (
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <div style={{ backgroundColor: '#f5f5f5', padding: 12, borderRadius: 4 }}>
                    <Typography.Title level={5}>建议：{simulationResult.recommendation}</Typography.Title>
                    <Space size="large">
                      <span>齐套率: <Typography.Text strong style={{ color: simulationResult.readiness_rate === 100 ? '#52c41a' : '#faad14' }}>{simulationResult.readiness_rate}%</Typography.Text></span>
                      <span>涉及产能: <Typography.Text strong>{simulationResult.resource_load_change?.length || 0} 个站点</Typography.Text></span>
                    </Space>
                  </div>


                  {simulationResult.shortage_items?.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <Typography.Text type="danger" strong>缺料明细：</Typography.Text>
                      <Table
                        size="small"
                        dataSource={simulationResult.shortage_items}
                        pagination={false}
                        columns={[
                          { title: t('app.kuaizhizao.workOrder.colMaterial'), dataIndex: 'material_name' },
                          { title: '短缺量', dataIndex: 'shortage_quantity' },
                        ]}
                      />
                    </div>
                  )}

                  {simulationResult.impacted_orders?.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <Typography.Text type="warning" strong>受影响的现有工单：</Typography.Text>
                      <Table
                        size="small"
                        dataSource={simulationResult.impacted_orders}
                        pagination={false}
                        columns={[
                          { title: '工单', dataIndex: 'work_order_code' },
                          { title: '冲突类型', dataIndex: 'impact_type', render: (t) => t === 'material_conflict' ? '物料抢占' : '资源排队' },
                          { title: '可能延期', dataIndex: 'delay_days', render: (d) => d > 0 ? `${d}天` : '未知' },
                        ]}
                      />
                    </div>
                  )}

                  <div style={{ marginTop: 24, textAlign: 'right' }}>
                    <Button onClick={() => setUrgentSimulationVisible(false)}>取消</Button>
                    <Button 
                      type="primary" 
                      danger 
                      style={{ marginLeft: 8 }}
                      onClick={() => {
                        setUrgentSimulationVisible(false);
                        // 预填逻辑：关闭模拟框，打开创建框
                        handleCreate();
                        
                        // 将模拟参数同步到创建工单表单中
                        setTimeout(() => {
                          if (formRef.current && simulationParams) {
                            formRef.current.setFieldsValue({
                              product_id: simulationParams.product_id,
                              quantity: simulationParams.quantity,
                              priority: simulationParams.priority,
                              planned_start_date: simulationParams.planned_range[0],
                              planned_end_date: simulationParams.planned_range[1],
                            });
                          }
                          messageApi.success('模拟数据已预填至创建表单');
                        }, 200);
                        messageApi.success('模拟结果与申请参数已载入工单表单，请进一步完善信息');
                      }}
                    >
                      确认并转正式工单
                    </Button>
                  </div>
                </Space>
              )}
            </Card>
          </Col>
        </Row>
      </Modal>

      <WorkOrderCompleteTrackingModal
        open={completeTrackingModalOpen}
        loading={completeTrackingLoading}
        workOrderCode={completeTrackingWorkOrder?.code}
        trackingMode={completeTrackingWorkOrder?.tracking_mode}
        plannedBatchNo={
          completeTrackingWorkOrder?.planned_batch_no ??
          completeTrackingWorkOrder?.effective_batch_no
        }
        plannedSerialNo={
          completeTrackingWorkOrder?.planned_serial_no ??
          completeTrackingWorkOrder?.effective_serial_no
        }
        onCancel={() => {
          setCompleteTrackingModalOpen(false)
          setCompleteTrackingWorkOrder(null)
        }}
        onConfirm={handleConfirmCompleteTracking}
      />
      <WorkOrderEsopSidebar
        open={sopSidebarOpen}
        onClose={() => setSopSidebarOpen(false)}
        workOrderId={workOrderDetail?.id}
        operations={workOrderOperations}
        zIndex={workOrderDetailDrawerZIndex + 50}
      />
    </>
  )
}

export default WorkOrdersPage
