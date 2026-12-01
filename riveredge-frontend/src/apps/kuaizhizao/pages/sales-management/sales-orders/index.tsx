/**
 * 销售订单管理页面
 *
 * 提供销售订单的独立管理功能，支持MTO模式。
 * 销售订单可以下推到需求管理（需求计算）。
 *
 * @author Luigi Lu
 * @date 2026-01-27
 */

import React, { useRef, useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { LIST_PAGE_REFRESH_KEYS, useListPageRefreshStore } from '../../../../../stores/listPageRefreshStore';
import { ActionType, ProColumns, ProForm, ProFormText, ProFormDatePicker, ProFormTextArea, ProFormSelect, ProFormDigit, ProFormDependency } from '@ant-design/pro-components';
import { App, Button, Space, Modal, Table, Input, InputNumber, Row, Col, Form as AntForm, DatePicker, Spin, Switch, Tooltip, Dropdown, Select, Segmented, Tag, Alert, Typography, theme as AntdTheme } from 'antd';
import { EyeOutlined, EditOutlined, ArrowDownOutlined, ArrowLeftOutlined, PlusOutlined, DeleteOutlined, RollbackOutlined, FileTextOutlined, SendOutlined, CopyOutlined, BellOutlined, AppstoreAddOutlined, CommentOutlined, StopOutlined, ImportOutlined, PrinterOutlined } from '@ant-design/icons';
import {
  UniTable,
  readPersistedUniTableViewType,
  type UniTableRequestMeta,
} from '../../../../../components/uni-table';
import { UniTableColumnSettingSwitch } from '../../../../../components/uni-table/UniTableColumnSettingSwitch';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import {
  UniTableStackedPrimaryCell,
  UniTableStackedLineBadge,
  UNI_TABLE_STACKED_BADGE_DATE_COLUMN_DEFAULTS,
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import { renderExternalSyncPrimaryExtra } from '../../../../../components/external-sync-source/ExternalSyncSourceIcon';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { warehouseApi as masterWarehouseApi } from '../../../../master-data/services/warehouse';
import OutboundSerialPickerField from '../../warehouse-management/outbound/OutboundSerialPickerField';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { ProductScopeColumnTitle } from '../shared/ProductScopeColumnTitle';
const LazyUniImport = lazy(() =>
  import('../../../../../components/uni-import').then((m) => ({ default: m.UniImport })),
);
import { MaterialUnitSelect } from '../../../../../components/material-unit-select';
import { buildDocumentLineDualQuantityPairColumns } from '../../../../../components/quantity-with-unit';
import { resolveMaterialScenarioUnit } from '../../../../../utils/materialScenarioUnit';
import { DictionarySelect } from '../../../../../components/dictionary-select';
import { MaterialUnitLabel } from '../../../../../components/material-unit-label';
import FeeDetailsTable from '../../../../../components/FeeDetailsTable';
import PriceTypeSwitch, { type PriceTypeValue } from '../../../../../components/price-type-switch/PriceTypeSwitch';
import { deferConvertLineItemsByPriceType } from '../../../../../utils/priceTypeSwitch';
import {
  importDropdownLabelsFromOptions,
  parseImportOptionCell,
  pickImportExampleValue,
} from '../../../../../utils/loadImportDictionaryValues';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import { useImportMaterialUnitOptions } from '../../../../master-data/hooks/useImportMaterialUnitOptions';
import {
  DEFAULT_SALES_PRICE_TYPE,
  normalizeSalesPriceType,
  salesFormPriceType,
} from '../shared/salesPriceType';
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';
import { MaterialInventoryIndicator } from '../../../components/MaterialInventoryIndicator';
import { MaterialBomIndicator } from '../../../components/MaterialBomIndicator';
import { SalesOrderIndicatorsProvider } from '../../../components/SalesOrderIndicatorsProvider';
import { SalesOrderAiCreateTrigger } from './components/SalesOrderAiCreateDrawer';
import { useKuaiaiEntryAvailable } from '../../../../../hooks/useKuaiaiEntryAvailable';
import { SalesOrderDetailDrawer } from './components/SalesOrderDetailDrawer';
import {
  alignProColumns,
  getSalesCommonFormLabels,
  GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK,
  SALES_DOC_LIST_FIELD_RANK,
} from '../shared/documentFieldAlignment';
import {
  buildDocumentMaterialLineExtensionColumns,
  buildPartnerMaterialLineColumns,
} from '../shared/materialLineColumns';
import {
  buildDocumentDetailPartnerMaterialFormColumns,
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../shared/materialLineFormDetail';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../shared/documentLineMaterialsPreview';
import {
  DocumentPushProgressBar,
  DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
  DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS,
  ratioToPushProgressPercent,
} from '../shared/DocumentPushProgressBar';
import { collectSalesOrderPushDocuments } from '../shared/pushProgress';
import {
  DirectPushBomVersionFields,
  type DirectPushBomMaterialRow,
  type DirectPushBomParams,
} from '../../../components/direct-push-bom-version/DirectPushBomVersionFields';
import {
  buildDirectPushBomPayload,
  defaultMaterialBomVersionsFromRows,
  loadDirectPushBomMaterials,
} from '../../../components/direct-push-bom-version/loadDirectPushBomMaterials';
import { applyCustomerFormFields } from '../shared/applyCustomerFormFields';
import { SALES_FORM_ROW_GUTTER } from '../shared/salesFormLayout';
import {
  SalesCustomerContactFormField,
  SalesCustomerPartnerDetailBridge,
  SalesCustomerPhoneFormField,
  SalesCustomerShippingAddressFormField,
} from '../shared/SalesCustomerContactAddressFormFields';
import { useHydrateCustomerOnCreatePrefill } from '../../../../../utils/partnerFormPrefillHydration';
import {
  partnerPaymentMethodSelectOptions,
  partnerSettlementTermsSelectOptions,
} from '../../../../master-data/utils/partner-static-labels';
import { PaymentMethodWithMixFormItems } from '../../../components/PaymentMethodWithMixFormItems';
import { getBusinessConfig, quantizeNumericByPlaces } from '../../../../../services/businessConfig';
import {
  buildRevenueLedgerRecognitionOptions,
  orgFinanceRevenueDefault,
} from '../../../../../utils/documentLedgerRecognition';
import {
  SalesOrderPaymentMilestonesFields,
  SalesOrderContractTermsFields,
} from '../shared/salesOrderTermsMilestonesFields';
import SalesContractTermsManageModal from '../sales-contracts/SalesContractTermsManageModal';
import { salesContractTermApi, type SalesContractTermSnapshot } from '../../../services/sales-contract-term';
import {
  buildTermTemplatesFromGroupItems,
  extractFieldBindingsFromTerms,
  extractPlaceholdersFromTerms,
  resolveContractTermFieldBindings,
  resolveTermsWithPlaceholders,
  type ContractTermFieldBindingContext,
} from '../sales-contracts/contract-term-placeholders';
import { formatBusinessDateOnly } from '../../../../../utils/format';
import { glService } from '../../../services/finance/gl';
import { exchangeRateService } from '../../../services/finance/exchange-rate';
import {
  documentCurrencyTitleVars,
  resolveDocumentCurrencyInputPrefix,
} from '../../../utils/documentCurrencyDisplay';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { ListUniLifecycleCell } from '../shared/ListUniLifecycleCell';
import { createListAuditPhaseColumn } from '../shared/listAuditPhaseColumn';
import {
  SalesDocumentSalesmanListFilter,
  resolveListSalesmanId,
} from '../shared/SalesDocumentSalesmanListFilter';
import { getSalesOrderLifecycle, isSalesOrderDeliveryOverdue, isSalesOrderLineDeliveryOverdue, buildSalesOrderLifecycleValueEnum, resolveSalesOrderListApiParams } from '../../../utils/salesOrderLifecycle';
import { LIST_LIFECYCLE_STAGE_FIELD } from '../../../../../utils/listLifecycleStage';
import {
  isDraftStatus,
  isPendingReviewStatus,
  isRejectedStatus,
  isSubmittedStatus,
} from '../../../constants/documentStatus';
import SalesOrderSyncFromSourceModal from './SalesOrderSyncFromSourceModal';
import SalesOrderDocumentPushPanel from './SalesOrderDocumentPushPanel';
import {
  buildSalesOrderListImportTemplate,
  parseSalesOrderListImport,
} from './salesOrderListImport';
import { SyncFreshnessBadge } from '../../../../../components/sync-from-source-modal/SyncFreshnessBadge';
import { SyncPushHubButton } from '../../../../../components/sync-push-hub';
import { useToolbarSyncPushFlags } from '../../../../../hooks/useToolbarSyncPushFlags';
import { UniUserSelect } from '../../../../../components/uni-user-select';
import { strokeColorWithAlpha } from '../../../../../components/common/StatCardTrendArea';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import {
  ListPageTemplate,
  MODAL_ABOVE_DETAIL_SIDECHAIN_OFFSET,
  MODAL_NESTED_ABOVE_PARENT_OFFSET,
  DocumentFormPageLayout,
  DocumentFormPageHeaderActions,
  DetailDrawerSection,
  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  type StatCard,
} from '../../../../../components/layout-templates';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import {
  UniPullQueryModal,
  UNI_PULL_QUERY_MAX_FETCH_LIMIT,
  buildDefaultPullOpenLineQtyColumns,
  isPullOpenLineSelectable,
  isPullableScope,
  pagePullCandidates,
  renderPullCapabilityTag,
  renderPullQueryDocStatus,
  buildPullQueryMaterialIdentityColumn,
  buildPullQueryPartnerDocumentColumn,
  renderPullQueryOptionalDate,
  renderPullQueryOptionalText,
  renderPullQueryReviewStatus,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';
import {
  UniBatchMenuButton,
  UniCapabilityBatchButton,
  defaultAuditBatchAllowed,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type AuditBatchAction,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { buildUniPushMenuItems, buildUniPushToolbarDisabledReason, UniPushToolbarButton } from '../../../../../components/uni-push';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import {
  DOCUMENT_DETAIL_AMOUNT_STYLE,
  DOCUMENT_DETAIL_COL_WIDTH,
  DOCUMENT_DETAIL_DATE_PICKER_STYLE,
  DOCUMENT_DETAIL_NUM_COL,
  DOCUMENT_DETAIL_CONTROL_SIZE,
  DOCUMENT_DETAIL_TABLE_PROPS,
  DOCUMENT_DETAIL_TEXT_COL,
  DocumentDetailTableStyles,
  TaxRateBatchColumnTitle,
  TaxRateDetailCell,
} from '../../../components/document-detail-table/documentDetailTable';
import { DocumentAmountSummary } from '../../../components/document-amount-summary/DocumentAmountSummary';
import {
  applyDocumentLineInclAmountEdit,
  calcDocumentLineAmounts,
  documentLineInclMatchesDerived,
  applyDocumentLineTaxRateChange,
  computeSalesDocumentTotals,
  EXCLUSIVE_UNIT_ANCHOR_KEY,
  recalcDocumentStoredLineAmount,
  resolveDocumentLineDisplayAmounts,
  resolveSalesDocumentStoredLineAmount,
  resolveSalesDocumentStoredTotalAmount,
  resolveSalesOrderDisplayTotalAmount,
  resolveSalesOrderListTotalQuantity,
  stripExclusiveUnitAnchor,
} from '../../../utils/documentLineAmounts';
import { LineUnitPriceWithTrendTrigger } from '../../../components/partner-material-price-trend';
import {
  applyGiftToggleToLine,
  mapGiftFieldsForSubmit,
  resolveMaterialGiftable,
} from '../../../utils/giftLineUi';
import { AmountDisplay } from '../../../../../components/permission';
import { KUAIZHIZAO_SALES_ORDER_FIELD_RESOURCE as SO } from '../../../constants/fieldPermissionResources';
import { resolveDocumentStackedPartyPrimary } from '../../../utils/documentFieldDisplay';
import { ChartSuspense, LazyArea } from '../../../../../components/common/lazyAntCharts';
import {
  listSalesOrders,
  getSalesOrder,
  createSalesOrder,
  updateSalesOrder,
  submitSalesOrder,
  submitSalesOrderForReview,
  approveSalesOrder,
  unapproveSalesOrder,
  withdrawSalesOrder,
  previewPushSalesOrderToComputation,
  previewPushSalesOrderToWorkOrder,
  previewPushSalesOrderToPurchaseRequisition,
  previewPushSalesOrderToPurchaseOrder,
  previewPushSalesOrderToShipmentNotice,
  previewPushSalesOrderToDelivery,
  previewPushSalesOrderToInvoice,
  previewPushSalesOrderToPrepayment,
  previewPushSalesOrderToSalesReturn,
  previewBackfillSalesContract,
  pushSalesOrderToComputation,
  pushSalesOrderToWorkOrder,
  pushSalesOrderToPurchaseRequisition,
  pushSalesOrderToPurchaseOrder,
  pushSalesOrderToShipmentNotice,
  pushSalesOrderToDelivery,
  pushSalesOrderToInvoice,
  pushSalesOrderToPrepayment,
  pushSalesOrderToSalesReturn,
  withdrawSalesOrderFromComputation,
  createSalesOrderReminder,
  bulkCloseSalesOrders,
  bulkReopenSalesOrders,
  deleteSalesOrder,
  getSalesOrderStatistics,
  listSalesOrderSalesmen,
  getSalesOrderSyncBinding,
  SalesOrder,
  SalesOrderItem,
  resolveDefaultPushQuantity,
  resolveWorkOrderDefaultPushQuantity,
  type SalesOrderListParams,
  type PushPreviewResponse,
} from '../../../services/sales-order';
import { deliveryProjectApi } from '../../../services/delivery-project';
import {
  listQuotations,
  listQuotationSalesOrderPullLines,
  type Quotation,
  type QuotationCapabilities,
  type QuotationSalesOrderPullLine,
} from '../../../services/quotation';
import {
  listSalesContractSalesOrderPullLines,
  type SalesContractSalesOrderPullLine,
} from '../../../services/sales-contract';
import {
  listSalesReviewSalesOrderPullLines,
  type SalesReviewSalesOrderPullLine,
} from '../../../services/sales-review';
import { salesContractApi, type SalesContract, type SalesContractCapabilities } from '../../../services/sales-contract';
import { salesReviewApi, type SalesReviewListItem } from '../../../services/sales-review';
import { formatApiErrorDetail } from '../../../../../services/api';
import {
  quotationCapabilityAllowed,
  quotationCapabilityReasonMessage,
  useSalesOrderCapabilities,
  salesOrderBatchCloseAllowed,
  salesOrderBatchReopenAllowed,
  salesOrderCapabilityReasonMessage,
  salesContractCapabilityReasonMessage,
} from '../../../../../hooks/useDocumentCapabilities';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';

import type { Material } from '../../../../master-data/types/material';
import { workCenterApi, factoryListItems } from '../../../../master-data/services/factory';
import type { WorkCenter } from '../../../../master-data/types/factory';
import { WorkCenterSelectDropdown } from '../../../../master-data/components/WorkCenterSelectDropdown';
import type { Customer } from '../../../../master-data/types/supply-chain';
import {
  applySalesDocumentLineMaterialPricing,
  convertUnitPriceByPriceType,
  getMaterialDefaultTaxRate,
  repriceUnlockedSalesDocumentLineIfNeeded,
  resolveMaterialForPricing,
  resolveOrderLineSalePrice,
  resolveSalesDocumentMaterialLinesPricing,
  formUnitPriceFromExclusiveBook,
} from '../../../../master-data/utils/resolve-partner-material-price';
import { markDocumentLineUnitPriceLocked } from '../../../utils/documentLinePriceLock';
import { OrderLineVariantAttributesCell } from '../../../../master-data/components/OrderLineVariantAttributesCell';
import { parseVariantAttributesValue } from '../../../../master-data/components/VariantAttributeFields';
import dayjs from 'dayjs';
import { normalizeFormListItems, resolveFormListFieldForSubmit } from '../../../../../utils/formListItems';
import {
  buildDocumentCreateDraftKey,
  clearDocumentFormDraft,
  getDocumentFormDraft,
} from '../../../../../utils/documentFormDraftCache';
import {
  handoffSalesReviewToSalesOrderCreate,
  handoffSalesOrderToPurchaseOrderCreate,
  handoffQuotationsToSalesOrderCreate,
  handoffSalesContractsToSalesOrderCreate,
  continuePoHandoffQueueIfAny,
  handoffSalesOrderToPurchaseRequisitionCreate,
  hydrateDocumentFlowCreateFormValues,
} from '../../../utils/documentFlowHandoff';
import { buildFutureDateShortcutFieldProps, FutureDatePicker } from '../../../../../utils/futureDatePickerShortcuts';
import {
  coerceFormDate,
  toApiDateString,
  formDateFormItemProps,
  formDateRangeFormItemProps,
} from '../../../../../utils/formDate';
import { generateCode, testGenerateCode, getCodeRulePageConfig } from '../../../../../services/codeRule';
import { isAutoGenerateEnabled, getPageRuleCode } from '../../../../../utils/codeRulePage';
import CodeField from '../../../../../components/code-field';
import { getFileDownloadUrl } from '../../../../../services/file';
import {
  mapAttachmentsToUploadList,
  normalizeDocumentAttachments,
} from '../../../utils/documentAttachments';
import {
  buildDocumentLineAttachmentsFormColumn,
  DOCUMENT_LINE_ATTACHMENT_UPLOAD_CATEGORY,
} from '../../../components/documentLineAttachmentsColumns';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
/** 用户列表：对接系统管理-用户管理-帐户管理（/core/users） */
import { searchUserDisplay, type User } from '../../../../../services/user';
import { useGlobalStore } from '../../../../../stores';
import { displayItemsToUsers, normalizeUserDisplayName } from '../../../../../utils/userDisplay';
import {
  referenceDisplayToIdOptions,
  searchReferenceDisplay,
} from '../../../../../utils/referenceDisplay';
import {
  KUAIZHIZAO_DOC_HOST,
  loadBankAccountFormOptions,
  loadCustomerFormReferenceList,
  loadMaterialFormReferenceList,
  resolveMaterialFormReference,
} from '../../../../../utils/documentFormReferenceLoad';
import { applyDocumentLineMaterialSpecModelToRow } from '../../../../../utils/documentLineMaterialSpecModel';
import {
  findMaterialByImportCode,
  normalizeImportMaterialCode,
  resolveMaterialsByCodesForImport,
} from '../../../../master-data/utils/materialImportResolve';
import { useConfigStore } from '../../../../../stores/configStore';
import { getDictionaryItemsCached } from '../../../../../services/dataDictionaryCache';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { useTranslation } from 'react-i18next';
import { useNumericPrecision, getNumericAbsMax, buildNumericFormRules } from '../../../../../hooks/useNumericPrecision';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferAfterPaint } from '../../../../../hooks/useDeferAfterPaint';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { isManualAuditEnabled } from '../../../../../utils/auditMode';
import { rowActionKind } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import { CustomerFollowUpFormModal, type CustomerFollowUpPreset } from '../../../components/CustomerFollowUpFormModal';
import { buildKuaizhizaoPullCreateMenuItems, resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
import { formatDateTime, formatQuantity, formatAmount, todaySiteDateString } from '../../../../../utils/format';
import { batchProcess } from '../../../../../utils/batchOperations';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { QuantityWithUnitDisplay } from '../../../../../components/quantity-with-unit';
import { extractProTableSort } from '../../../../../utils/tableQueryKey';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  exportSalesOrderItemsXlsx,
  filterFlatRowsByExportKeys,
  flattenSalesOrdersForExport,
  isSalesOrderFlatExportRow,
} from './salesOrderListExport';

/** API 异常 detail 可能是字符串或 { message, trace_id }，不能直接交给 message.error 渲染 */
function salesOrderCatchMessage(error: unknown, fallback: string): string {
  const e = error as { response?: { data?: { detail?: unknown } }; message?: unknown };
  return (
    formatApiErrorDetail(e?.response?.data?.detail) ||
    formatApiErrorDetail(e?.message) ||
    fallback
  );
}

type SalesOrderListScope = 'all' | 'mine' | 'department';

/** 列表数据范围默认值：全部（可再切「我的」/「我的部门」） */
function resolveDefaultSalesOrderListScope(): SalesOrderListScope {
  return 'all';
}

/** 新建销售订单未填归属业务员时，默认当前登录用户 */
function resolveDefaultSalesOrderSalesman(): {
  salesman_id?: number;
  salesman_name?: string;
} {
  const u = useGlobalStore.getState().currentUser;
  const id = Number(u?.id);
  if (!Number.isFinite(id) || id <= 0) return {};
  const name = normalizeUserDisplayName(
    u?.full_name || u?.fullName || u?.username || u?.name,
  );
  return { salesman_id: id, salesman_name: name };
}

/** 销售明细行（订单 + 明细合并，用于明细表格平铺） */
type SalesOrderItemRow = SalesOrderItem & {
  _rowKey: string;
  currency_code?: string;
  sales_order_id: number;
  order_code?: string;
  customer_name?: string;
  order_date?: string;
  order_delivery_date?: string;
  total_quantity?: number;
  total_amount?: number;
  delivery_progress?: number;
  pushed_work_order_quantity?: number;
  remaining_push_quantity?: number;
  work_order_push_progress?: number;
  purchase_push_progress?: number;
  fulfillment_push_progress?: number;
  procurement_fulfillment_mode?: string;
  pushed_purchase_quantity?: number;
  pushed_purchase_codes?: string[];
  status?: string;
  review_status?: string;
  pushed_to_computation?: boolean;
  lifecycle?: Record<string, unknown>;
  invoice_progress?: number;
  has_shippable_products?: boolean;
  shippable_quantity?: number;
  /** 生命周期阶段名，用于卡片分组 */
  _lifecycleStage?: string;
  items?: { work_order_id?: number | null }[];
};

type PullQuotationCandidate = {
  id: number;
  quotation_code: string;
  customer_name?: string;
  quotation_date?: string;
  delivery_date?: string;
  total_amount?: number;
  status?: string;
  review_status?: string;
  salesman_name?: string;
  sales_order_id?: number;
  sales_order_code?: string;
  capabilities?: QuotationCapabilities;
};

type PullSalesContractCandidate = {
  id: number;
  contract_code: string;
  customer_name?: string;
  contract_date?: string;
  valid_to?: string;
  total_amount?: number;
  status?: string;
  review_status?: string;
  salesman_name?: string;
  capabilities?: SalesContractCapabilities;
};

type PullSalesReviewCandidate = {
  id: number;
  review_code: string;
  customer_name?: string;
  project_name?: string;
  status?: string;
  delivery_date?: string;
  total_amount?: number;
  sales_order_code?: string;
};

const isPullQuotationSelectable = (record: PullQuotationCandidate): boolean =>
  quotationCapabilityAllowed(record as Quotation, 'convert_to_order');

const isPullSalesContractSelectable = (record: PullSalesContractCandidate): boolean =>
  record.capabilities?.push_to_sales_order?.allowed === true;

const isPullSalesReviewSelectable = (record: PullSalesReviewCandidate): boolean =>
  record.status === 'passed' && !record.sales_order_code;

const resolveSaleUnitConversionFactor = (material: Material | undefined, materialUnit: unknown): number => {
  if (!material) return 1;
  const selectedUnit = String(materialUnit ?? '').trim();
  if (!selectedUnit) return 1;

  const baseUnit = String((material as any).baseUnit ?? (material as any).base_unit ?? '').trim();
  if (!baseUnit || selectedUnit === baseUnit) return 1;

  const unitsCfg = (material as any).units;
  const units = Array.isArray(unitsCfg?.units) ? unitsCfg.units : [];
  const matched = units.find((u: any) => String(u?.unit ?? '').trim() === selectedUnit);
  if (!matched) return 1;

  const numerator = Number(matched?.numerator ?? 1);
  const denominator = Number(matched?.denominator ?? 1);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator <= 0 || denominator <= 0) {
    return 1;
  }
  return numerator / denominator;
};

/** 数据字典未配置时的发货方式下拉兜底 */
function getDefaultShippingMethodOptions(t: (key: string) => string) {
  return [
    { label: t('app.kuaizhizao.salesOrder.defaultShipping.express'), value: 'EXPRESS' },
    { label: t('app.kuaizhizao.salesOrder.defaultShipping.logistics'), value: 'LOGISTICS' },
    { label: t('app.kuaizhizao.salesOrder.defaultShipping.selfPickup'), value: 'SELF_PICKUP' },
    { label: t('app.kuaizhizao.salesOrder.defaultShipping.dedicated'), value: 'DEDICATED' },
  ];
}

const SALES_ORDER_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_sales_orders';

const SALES_ORDER_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-orders';
const SALES_ORDER_RESOURCE = 'kuaizhizao:sales-order';
const SALES_ORDER_TABLE_CACHE_ID = 'apps.kuaizhizao.pages.sales-management.sales-orders';
const SALES_CONTRACT_RESOURCE = 'kuaizhizao:sales-contract';
const SALES_ORDER_CREATE_PATH = `${SALES_ORDER_LIST_PATH}/new`;
const salesOrderEditPath = (id: number) => `${SALES_ORDER_LIST_PATH}/${id}/edit`;

/** 归属业务员：与报价单一致，无匹配选项时用 salesman_name 回显 */
const SalesOrderSalesmanField: React.FC<{ userList: User[]; loading: boolean }> = ({ userList, loading }) => {
  const { t } = useTranslation();
  const form = AntForm.useFormInstance();
  const salesmanId = AntForm.useWatch('salesman_id', form);
  const salesmanName = AntForm.useWatch('salesman_name', form);

  const options = useMemo(() => {
    const base = userList.map((u) => ({
      value: Number(u.id),
      label: normalizeUserDisplayName(u.full_name || u.username),
    }));
    const sid =
      salesmanId != null && salesmanId !== '' && Number.isFinite(Number(salesmanId))
        ? Number(salesmanId)
        : NaN;
    if (Number.isFinite(sid) && !base.some((o) => o.value === sid)) {
      const label =
        normalizeUserDisplayName(salesmanName) || t('app.kuaizhizao.quotation.userFallback', { id: sid });
      return [{ value: sid, label }, ...base];
    }
    return base;
  }, [userList, salesmanId, salesmanName, t]);

  return (
    <>
      <ProForm.Item
        name="salesman_id"
        label={t('field.customer.salesman')}
        normalize={(v) =>
          v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined
        }
      >
        <UniDropdown
          placeholder={t('field.customer.salesmanPlaceholder')}
          showSearch
          allowClear
          loading={loading}
          style={{ width: '100%' }}
          options={options}
          onChange={(_val, opt: any) => {
            form.setFieldsValue({ salesman_name: opt?.label });
          }}
        />
      </ProForm.Item>
      <AntForm.Item name="salesman_name" hidden><Input /></AntForm.Item>
    </>
  );
};

const SalesOrdersPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { quantity: quantityDecimals, price: priceDecimals, amount: amountDecimals } = useNumericPrecision();
  const salesOrderQtyMax = getNumericAbsMax('quantity');
  const salesOrderPriceMax = getNumericAbsMax('price');
  const { message: messageApi, modal: modalApi } = App.useApp();
  const kuaiaiAvailable = useKuaiaiEntryAvailable();
  const salesCommonFormLabels = useMemo(() => getSalesCommonFormLabels(t), [t]);
  const defaultSalesOrderCurrency = useConfigStore((s) => {
    const c = s.configs.default_currency;
    return typeof c === 'string' && c.trim() !== '' ? c.trim() : 'CNY';
  });
  const { data: glBookSettings } = useQuery({
    queryKey: ['kuaicaiwu-gl-book-settings'],
    queryFn: () => glService.getSettings(),
    staleTime: 10 * 60 * 1000,
  });
  const salesOrderBaseCurrency = useMemo(() => {
    const fromGl = (glBookSettings?.base_currency as string | undefined)?.trim();
    return fromGl || defaultSalesOrderCurrency;
  }, [glBookSettings, defaultSalesOrderCurrency]);
  const { data: financeBusinessConfig } = useQuery({
    queryKey: ['businessConfigFinanceRecognition'],
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });
  const orgRevenueRecognitionDefault = useMemo(
    () => orgFinanceRevenueDefault(financeBusinessConfig),
    [financeBusinessConfig],
  );
  const revenueLedgerRecognitionOptions = useMemo(
    () => buildRevenueLedgerRecognitionOptions(t),
    [t],
  );
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();
  const pullFromQuotationAction = resolveKuaizhizaoDocumentAction(t, 'sales_order.pull_from_quotation');
  const pullFromSalesContractAction = resolveKuaizhizaoDocumentAction(t, 'sales_order.pull_from_sales_contract');
  const pullFromSalesReviewAction = resolveKuaizhizaoDocumentAction(t, 'sales_order.pull_from_sales_review');
  const pullSourceQuotationIdRef = useRef<number | undefined>(undefined);
  const [pullSourceQuotationId, setPullSourceQuotationId] = useState<number | undefined>();
  const [pullSourceQuotationOptions, setPullSourceQuotationOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const pullSourceContractIdRef = useRef<number | undefined>(undefined);
  const [pullSourceContractId, setPullSourceContractId] = useState<number | undefined>();
  const [pullSourceContractOptions, setPullSourceContractOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const pullSourceReviewIdRef = useRef<number | undefined>(undefined);
  const [pullSourceReviewId, setPullSourceReviewId] = useState<number | undefined>();
  const [pullSourceReviewOptions, setPullSourceReviewOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const pushToDemandComputationAction = resolveKuaizhizaoDocumentAction(t, 'demand_computation.pull_from_sales_order');
  const pushToWorkOrderAction = resolveKuaizhizaoDocumentAction(t, 'work_order.pull_from_sales_order');
  const pushToPurchaseRequisitionAction = resolveKuaizhizaoDocumentAction(t, 'purchase_requisition.pull_from_sales_order');
  const pushToPurchaseOrderAction = resolveKuaizhizaoDocumentAction(t, 'purchase_order.pull_from_sales_order');
  const pushToSalesInvoiceAction = resolveKuaizhizaoDocumentAction(t, 'sales_invoice.pull_from_sales_order');
  const pushToPrepaymentAction = resolveKuaizhizaoDocumentAction(t, 'receipt.pull_from_sales_order');
  const pushToShipmentNoticeAction = resolveKuaizhizaoDocumentAction(t, 'shipment_notice.pull_from_sales_order');
  const pushToSalesDeliveryAction = resolveKuaizhizaoDocumentAction(t, 'sales_delivery.pull_from_sales_order');
  const pushToSalesReturnAction = resolveKuaizhizaoDocumentAction(t, 'sales_return.pull_from_sales_order');
  const pushToSalesOrderChangeAction = resolveKuaizhizaoDocumentAction(t, 'sales_order_change.pull_from_sales_order');
  const pushToBackfillSalesContractAction = resolveKuaizhizaoDocumentAction(t, 'sales_contract.pull_from_sales_order');
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isCreatePage = location.pathname.endsWith('/sales-orders/new');
  const editRouteMatch = location.pathname.match(/\/sales-orders\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;
  const formPageInitializedRef = useRef(false);
  const commitAfterSaveRef = useRef(false);
  /** 新建已 create 但未离页时钉住 id，避免保存并审核中途失败后再点又走 create */
  const createdSalesOrderIdRef = useRef<number | null>(null);
  const salesOrderCreateDraftKeyRef = useRef<string | null>(null);
  const documentFlowSubmitExtrasRef = useRef<Record<string, unknown> | null>(null);
  const queryClient = useQueryClient();
  const actionRef = useRef<ActionType>(null);
  const [listScopeFilter, setListScopeFilter] = useState<SalesOrderListScope>(
    resolveDefaultSalesOrderListScope,
  );
  const formRef = useRef<any>(null);
  const applyExchangeRateFromTable = useCallback(async () => {
    const form = formRef.current;
    if (!form) return;
    const currency = String(form.getFieldValue('currency_code') ?? defaultSalesOrderCurrency)
      .trim()
      .toUpperCase();
    const base = salesOrderBaseCurrency.trim().toUpperCase();
    if (currency === base) {
      form.setFieldValue('exchange_rate', 1);
      return;
    }
    const asOf = toApiDateString(form.getFieldValue('order_date'));
    if (!asOf) return;
    try {
      const res = await exchangeRateService.lookup({
        currency_code: currency,
        as_of_date: asOf,
      });
      if (res.found && res.rate != null) {
        form.setFieldValue('exchange_rate', Number(res.rate));
      }
    } catch {
      /* 无维护记录或无 lookup 权限时不覆盖已填汇率 */
    }
  }, [defaultSalesOrderCurrency, salesOrderBaseCurrency]);
  /** 上一次订单头交货日期，用于改表头时同步曾跟随表头的明细行 */
  const lastHeaderDeliveryRef = useRef<ReturnType<typeof dayjs> | null>(null);

  const applyHeaderDeliveryToItemLines = useCallback((delivery: unknown) => {
    const coerced = coerceFormDate(delivery);
    if (coerced == null) return;
    const prevHeader = lastHeaderDeliveryRef.current;
    const items = normalizeFormListItems<any>(formRef.current?.getFieldValue('items'));
    if (!items.length) return;
    let changed = false;
    const next = items.map((it: Record<string, unknown>) => {
      const lineDate = coerceFormDate(it.delivery_date);
      if (lineDate == null) {
        changed = true;
        return { ...it, delivery_date: coerced };
      }
      if (prevHeader && lineDate.isSame(prevHeader, 'day')) {
        changed = true;
        return { ...it, delivery_date: coerced };
      }
      return it;
    });
    lastHeaderDeliveryRef.current = coerced;
    if (changed) {
      formRef.current?.setFieldsValue({ items: next });
    }
  }, []);

  const {
    customFields: salesOrderFormCustomFields,
    customFieldValues: salesOrderFormCustomFieldValues,
    loadFieldValues: loadSalesOrderFormFieldValues,
    extractFormValues: extractSalesOrderFormValues,
    saveCustomFieldValues: saveSalesOrderCustomFieldValues,
    resetFieldValues: resetSalesOrderFormFieldValues,
  } = useCustomFields({
    tableName: SALES_ORDER_CUSTOM_FIELD_TABLE,
    hostResource: SO,
    loadWhenOpen: true,
    open: isFormPage,
  });

  const {
    customFields: salesOrderListCustomFields,
    generateCustomFieldColumns: generateSalesOrderCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichSalesOrderRecordsWithCustomFields,
    customFieldValues: salesOrderDetailCustomFieldValues,
    loadFieldValuesForDetail: loadSalesOrderFieldValuesForDetail,
    resetDetailFieldValues: resetSalesOrderDetailFieldValues,
  } = useCustomFieldsForList<SalesOrder>({
    tableName: SALES_ORDER_CUSTOM_FIELD_TABLE,
    hostResource: SO,
  });

  /** 表格搜索表单 ref，用于 statCard 点击时设置筛选并刷新 */
  const tableSearchFormRef = useRef<any>(null);
  const [salesmanFilterId, setSalesmanFilterId] = useState<number | undefined>();
  const salesmanFilterIdRef = useRef<number | undefined>(undefined);
  const handleSalesmanFilterChange = useCallback((next: number | undefined) => {
    salesmanFilterIdRef.current = next;
    setSalesmanFilterId(next);
    tableSearchFormRef.current?.setFieldsValue({ salesman_id: next ?? null });
    actionRef.current?.reload();
  }, []);
  const loadSalesmanFilterOptions = useCallback(
    () => listSalesOrderSalesmen({ list_scope: listScopeFilter }),
    [listScopeFilter],
  );
  const rowKeyToOrderIdRef = useRef<Map<string, number>>(new Map());
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const leaveSalesOrderFormPage = useLeaveFormTab(SALES_ORDER_LIST_PATH);

  /** 订单视图表格当前页数据（唯一源：UniTable onTableDataChange，与表格展示一致） */
  const [tableOrders, setTableOrders] = useState<SalesOrder[]>([]);

  /** 将表格 rowKey 解析为销售订单 ID（订单视图 rowKey=id 时可直接数值解析；明细视图走映射表） */
  const resolveOrderIdByRowKey = useCallback((rowKey: React.Key): number | null => {
    const mapped = rowKeyToOrderIdRef.current.get(String(rowKey));
    if (mapped != null) return mapped;
    const numeric = Number(rowKey);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
  }, []);

  const resolveOrderIdsFromRowKeys = useCallback(
    (keys: React.Key[]): number[] => {
      const seen = new Set<number>();
      const ids: number[] = [];
      for (const k of keys) {
        const id = resolveOrderIdByRowKey(k);
        if (id != null && !seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      }
      return ids;
    },
    [resolveOrderIdByRowKey],
  );
  /** 刷新左侧菜单销售订单数量徽章 */
  const invalidateMenuBadge = useInvalidateMenuBadgeCounts();
  /** 刷新销售订单统计（指标卡片） */
  const invalidateStatistics = () => {
    queryClient.invalidateQueries({ queryKey: ['salesOrderStatistics'] });
  };

  const { runAfterPersist: runSalesOrderSaveAndAudit, initiatorModal: salesOrderInitiatorModal } =
    useDocumentFormCommitAndSubmitReview({
      entityType: 'sales_order',
      entityLabel: t('app.kuaizhizao.salesOrder.entityName'),
      commit: submitSalesOrder,
      submitReview: submitSalesOrderForReview,
      onSuccess: () => {
        createdSalesOrderIdRef.current = null;
        leaveSalesOrderFormPage();
        invalidateMenuBadge();
        invalidateStatistics();
        actionRef.current?.reload();
      },
    });

  const listRefreshVersion = useListPageRefreshStore(
    (s) => s.versions[LIST_PAGE_REFRESH_KEYS.salesOrders] ?? 0,
  );
  const listRefreshHandledRef = useRef(0);
  useEffect(() => {
    if (listRefreshVersion <= listRefreshHandledRef.current) return;
    listRefreshHandledRef.current = listRefreshVersion;
    invalidateMenuBadge();
    invalidateStatistics();
    actionRef.current?.reload();
  }, [listRefreshVersion, invalidateMenuBadge]);

  const secondaryStatsReady = useDeferAfterPaint();
  const { data: statistics } = useQuery({
    queryKey: ['salesOrderStatistics', location.pathname, listScopeFilter],
    queryFn: () => getSalesOrderStatistics({ list_scope: listScopeFilter }),
    /** 与页面指标错开：先让列表请求发起，再拉聚合统计（趋势图等） */
    enabled: secondaryStatsReady,
  });

  const { token } = AntdTheme.useToken();
  const salesOrderDetailDrawerZIndex = token.zIndexPopupBase;
  const elevatedModalZIndex = token.zIndexPopupBase + MODAL_ABOVE_DETAIL_SIDECHAIN_OFFSET;
  const nestedElevatedPopupZIndex = elevatedModalZIndex + MODAL_NESTED_ABOVE_PARENT_OFFSET;
  const [feeTypeOptions, setFeeTypeOptions] = useState<any[]>([]);
  useEffect(() => {
    getDictionaryItemsCached('FEE_TYPE')
      .then((res) => {
        setFeeTypeOptions(res || []);
      })
      .catch(() => {
        setFeeTypeOptions([]);
      });
  }, []);

  const auditEnabled = useAuditRequired('sales_order', false);
  const salesOrderPerms = useResourcePermissions(SALES_ORDER_RESOURCE);
  const purchaseRequisitionPerms = useResourcePermissions('kuaizhizao:purchase-requisition');
  const purchaseOrderPerms = useResourcePermissions('kuaizhizao:purchase-order');
  const toolbarSyncPush = useToolbarSyncPushFlags('sales');
  const salesContractPerms = useResourcePermissions(SALES_CONTRACT_RESOURCE);
  const deliveryProjectPerms = useResourcePermissions('kuaizhizao:delivery-project');
  const permDeniedTitle = t('common.noPermission');
  const auditEnabledRef = useRef(auditEnabled);
  useEffect(() => {
    if (auditEnabledRef.current === auditEnabled) return;
    auditEnabledRef.current = auditEnabled;
    invalidateStatistics();
    actionRef.current?.reload();
  }, [auditEnabled]);
  const lifecycleValueEnum = useMemo(
    () => buildSalesOrderLifecycleValueEnum(t, auditEnabled),
    [t, auditEnabled],
  );
  const salesOrderAuditColumn = useMemo(
    () => createListAuditPhaseColumn<SalesOrder>({ t, auditEnabled }),
    [t, auditEnabled],
  );
  const salesNodeEnabled = {
    sales_order: true,
    demand_computation: true,
    work_order: true,
    shipment_notice: true,
    invoice: true,
  };
  // 与 UniTable viewTypes 同步：table=订单维度；其余视图键（明细表格、帮助）走明细数据维度
  const salesOrderListPersistenceId = 'apps.kuaizhizao.pages.sales-management.sales-orders-width-v4';
  const [viewTypeState, setViewTypeState] = useState<'table' | 'detailTable' | 'help'>(() =>
    readPersistedUniTableViewType(salesOrderListPersistenceId, 'table', [
      'table',
      'detailTable',
      'help',
    ]) as 'table' | 'detailTable' | 'help',
  );
  const dataViewMode = viewTypeState === 'table' ? 'order' : 'detail';
  /** 视图模式 ref：切换时同步更新，确保 reload 时 request 使用正确模式（避免 setState 异步导致返回订单级数据） */
  const dataViewModeRef = useRef(dataViewMode);
  useEffect(() => {
    dataViewModeRef.current = dataViewMode;
  }, [dataViewMode]);

  const [formEditOrder, setFormEditOrder] = useState<SalesOrder | null>(null);
  const [termGroupOptions, setTermGroupOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [termTemplateTerms, setTermTemplateTerms] = useState<SalesContractTermSnapshot[]>([]);
  const [termPlaceholderValues, setTermPlaceholderValues] = useState<Record<string, string>>({});
  const [termsPreview, setTermsPreview] = useState<SalesContractTermSnapshot[]>([]);
  const [termsManageOpen, setTermsManageOpen] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  /** 价税合计正在编辑的行：{ index, value }，失焦时反算单价 */
  const [editingIncl, setEditingIncl] = useState<{ index: number; value: number | null } | null>(null);
  const editingInclValueRef = useRef<number | null>(null);
  /** 价税合计写入 unit_price+item_amount 时跳过 onValuesChange 用单价反算冲掉合计 */
  const skipLineAmountResyncRef = useRef(false);
  const lastPriceTypeRef = useRef<PriceTypeValue>(DEFAULT_SALES_PRICE_TYPE);

  const [modalSubmitting, setModalSubmitting] = useState(false);

  const loadTermGroupOptions = useCallback(async () => {
    try {
      const res = await salesContractTermApi.listGroups({ limit: 500, is_active: true });
      setTermGroupOptions(
        (res.items || []).map((g) => ({
          label: g.group_name,
          value: g.id!,
        })),
      );
    } catch {
      setTermGroupOptions([]);
    }
  }, []);

  useEffect(() => {
    if (isFormPage || termsManageOpen) {
      void loadTermGroupOptions();
    }
  }, [isFormPage, termsManageOpen, loadTermGroupOptions]);

  // Drawer 相关状态（详情查看）
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const pendingDetailIdRef = useRef<number | null>(null);
  const [currentSalesOrder, setCurrentSalesOrder] = useState<SalesOrder | null>(null);
  const detailCapabilityGates = useSalesOrderCapabilities(
    currentSalesOrder,
    salesOrderPerms,
    t,
    permDeniedTitle,
  );
  const [trackingRefreshKey, setTrackingRefreshKey] = useState(0);

  // 提醒弹窗状态
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [reminderSubmitting, setReminderSubmitting] = useState(false);
  const [reminderForm] = AntForm.useForm();

  // 产品列表（用于产品选择器）
  const [materials, setMaterials] = useState<Material[]>([]);
  const [productScope, setProductScope] = useState<'make' | 'all'>('make');
  // 客户列表（对接技术数据管理-供应链-客户）
  const [customers, setCustomers] = useState<Customer[]>([]);
  const salesOrderCustomerSearchOptions = useMemo(
    () =>
      customers.map((c) => ({
        value: Number(c.id),
        label: String(c.name ?? c.code ?? ''),
      })),
    [customers],
  );
  // 用户列表（系统管理-用户管理-帐户管理，用于销售员选择）
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  // 新建时预览的订单编号（用于提交时判断是否需正式占号）
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  /** 从 API 获取的编号规则代码（新建时使用，避免本地配置与后端不一致） */
  const [effectiveRuleCode, setEffectiveRuleCode] = useState<string | null>(null);
  const [syncModalVisible, setSyncModalVisible] = useState(false);
  const [syncFreshnessKey, setSyncFreshnessKey] = useState(0);
  const loadSalesOrderSyncBinding = useCallback(() => getSalesOrderSyncBinding(), []);
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [followUpPreset, setFollowUpPreset] = useState<CustomerFollowUpPreset | null>(null);
  /** 与客户跟进列表一致：交货逾期行浅色警示背景 */
  const [highlightDeliveryOverdue, setHighlightDeliveryOverdue] = useState(false);
  /** 发货方式字典选项（数据字典 SHIPPING_METHOD） */
  const [shippingMethodOptions, setShippingMethodOptions] = useState<Array<{ label: string; value: string }>>([]);
  const materialUnitImport = useImportMaterialUnitOptions();
  const salesOrderImportDict = useImportDictionaryOptions(['CURRENCY']);
  const salesOrderLineUnitOptions = materialUnitImport.options;
  const salesOrderLineImportColumnOptions = useMemo(
    () => [undefined, undefined, salesOrderLineUnitOptions, undefined, undefined, undefined],
    [salesOrderLineUnitOptions],
  );
  const salesOrderImportDictBag = useMemo(
    () => ({
      ...salesOrderImportDict,
      MATERIAL_UNIT: materialUnitImport.options,
      SHIPPING_METHOD: importDropdownLabelsFromOptions(shippingMethodOptions),
      parseDict: (code: string, raw?: string | null) =>
        code === 'MATERIAL_UNIT'
          ? materialUnitImport.parse(raw)
          : salesOrderImportDict.parseDict(code, raw),
      parseShippingMethod: (raw?: string | null) =>
        parseImportOptionCell(String(raw ?? '').trim(), shippingMethodOptions),
    }),
    [salesOrderImportDict, materialUnitImport.options, materialUnitImport.parse, shippingMethodOptions],
  );
  const salesOrderListImportTemplate = useMemo(
    () => buildSalesOrderListImportTemplate(t, salesOrderImportDictBag),
    [t, i18n.language, salesOrderImportDictBag],
  );

  const salesOrderPaymentMethodOptions = useMemo(() => partnerPaymentMethodSelectOptions(t), [t]);
  const salesOrderSettlementTermsOptions = useMemo(
    () => partnerSettlementTermsSelectOptions(t),
    [t],
  );
  const [bankAccountOptions, setBankAccountOptions] = useState<Array<{ label: string; value: number }>>([]);

  /** 物料缓存：按选中/编辑行按需写入，禁止进页预拉全量（原先最多 2000 条串行 display-search 会卡死新建页） */
  const materialsRef = React.useRef(materials);
  materialsRef.current = materials;

  const mergeMaterialsCache = React.useCallback((rows: Material[]) => {
    if (!rows.length) return;
    setMaterials((prev) => {
      const byId = new Map<number, Material>();
      for (const m of prev) {
        const id = Number((m as any).id);
        if (Number.isFinite(id) && id > 0) byId.set(id, m);
      }
      for (const m of rows) {
        const id = Number((m as any).id);
        if (Number.isFinite(id) && id > 0) byId.set(id, m);
      }
      return Array.from(byId.values());
    });
  }, []);

  const ensureMaterialsByIds = React.useCallback(
    async (ids: number[]) => {
      const known = new Set(
        materialsRef.current
          .map((m) => Number((m as any).id))
          .filter((id) => Number.isFinite(id) && id > 0),
      );
      const missing = [
        ...new Set(
          ids
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0 && !known.has(id)),
        ),
      ];
      if (!missing.length) return;
      const rows = await resolveMaterialFormReference('kuaizhizao:sales-order', missing);
      mergeMaterialsCache(rows);
    },
    [mergeMaterialsCache],
  );

  const currentUser = useCurrentUser();

  React.useEffect(() => {
    if (!isFormPage) return;
    const loadUsers = async () => {
      try {
        setUsersLoading(true);
        const result = await searchUserDisplay({ page: 1, page_size: 100, is_active: true });
        setUsers(displayItemsToUsers(result.items || []));
      } catch {
        setUsers([]);
      } finally {
        setUsersLoading(false);
      }
    };
    void loadUsers();
  }, [currentUser, isFormPage]);

  React.useEffect(() => {
    if (!isFormPage) return;
    let cancelled = false;
    void loadBankAccountFormOptions('kuaizhizao:sales-order').then((options) => {
      if (!cancelled) setBankAccountOptions(options);
    });
    return () => {
      cancelled = true;
    };
  }, [isFormPage]);

  /**
   * 发货方式：走字典 TTL 缓存，与表单内 DictionarySelect 共用同一请求。
   * 付款周期已改为客商账期天数，不再加载 PAYMENT_TERMS。
   */
  React.useEffect(() => {
    let cancelled = false;
    const loadShippingMethod = async () => {
      try {
        const items = await getDictionaryItemsCached('SHIPPING_METHOD', {
          hostResource: 'kuaizhizao:sales-order',
        });
        if (cancelled) return;
        setShippingMethodOptions(items.map((it) => ({ label: it.label, value: it.value })));
      } catch {
        if (cancelled) return;
        setShippingMethodOptions(getDefaultShippingMethodOptions(t));
        messageApi.info(t('app.kuaizhizao.salesOrder.shippingMethodDictFallback'));
      }
    };
    void loadShippingMethod();
    return () => {
      cancelled = true;
    };
  }, [messageApi, t]);

  const termPlaceholderKeys = useMemo(
    () => extractPlaceholdersFromTerms(termTemplateTerms),
    [termTemplateTerms],
  );
  const termFieldBindingKeys = useMemo(
    () => extractFieldBindingsFromTerms(termTemplateTerms),
    [termTemplateTerms],
  );
  const termFieldBindingContext = useMemo((): ContractTermFieldBindingContext => {
    const fromOptions = (opts: Array<{ label: string; value: string }>) =>
      Object.fromEntries(opts.map((o) => [o.value, o.label]));
    return {
      dictionaryLabelsByCode: {
        SHIPPING_METHOD: fromOptions(shippingMethodOptions),
        CURRENCY: salesOrderImportDict.packs.CURRENCY?.labelByCode,
      },
      formatDate: (value) => formatBusinessDateOnly(value as string, ''),
    };
  }, [shippingMethodOptions, salesOrderImportDict.packs]);

  const syncOrderTermsPreview = useCallback(
    (templates: SalesContractTermSnapshot[], placeholderValues: Record<string, string>) => {
      const raw = (formRef.current?.getFieldsValue(true) ?? {}) as Record<string, unknown>;
      const daysRaw = raw.payment_terms_days;
      const days =
        daysRaw != null && daysRaw !== '' && Number.isFinite(Number(daysRaw))
          ? Math.trunc(Number(daysRaw))
          : undefined;
      // 订单表头无 contract_date：用 order_date 供 {@contract_date} 绑定
      // {@payment_terms} 条款占位：用付款周期天数文案（不再走 PAYMENT_TERMS 字典）
      const formValues = {
        ...raw,
        contract_date: raw.contract_date ?? raw.order_date,
        payment_terms: days != null ? `${days}天` : raw.payment_terms,
      };
      const requestedFields = extractFieldBindingsFromTerms(templates);
      const fieldBindings = resolveContractTermFieldBindings(
        formValues,
        termFieldBindingContext,
        requestedFields.length ? requestedFields : undefined,
      );
      setTermsPreview(resolveTermsWithPlaceholders(templates, placeholderValues, fieldBindings));
    },
    [termFieldBindingContext],
  );

  const handleSalesOrderFormValuesChange = useCallback(
    (changedValues: Record<string, unknown>, allValues: Record<string, unknown>) => {
      const changedItems = changedValues.items;
      if (Array.isArray(changedItems) && !skipLineAmountResyncRef.current) {
        const priceType = salesFormPriceType(allValues.price_type);
        const currentItems = normalizeFormListItems<any>(allValues.items);
        let dirty = false;
        const nextItems = currentItems.map((row, index) => {
          const patch = changedItems[index];
          if (patch == null || typeof patch !== 'object') return row;
          const keys = Object.keys(patch as object);
          const drivers = keys.filter((k) =>
            k === 'required_quantity' || k === 'unit_price' || k === 'tax_rate' || k === 'is_gift',
          );
          if (drivers.length === 0) return row;

          if (drivers.includes('tax_rate')) {
            const applied = applyDocumentLineTaxRateChange({
              row,
              qty: row.required_quantity,
              newTaxRate: row.tax_rate,
              priceType,
              priceDecimals,
            });
            if (
              Number(applied.unit_price) !== Number(row.unit_price) ||
              Number(applied.item_amount) !== Number(row.item_amount) ||
              (applied[EXCLUSIVE_UNIT_ANCHOR_KEY] != null) !== (row[EXCLUSIVE_UNIT_ANCHOR_KEY] != null)
            ) {
              dirty = true;
              // 税率变更若反算了单价，同样锁价，避免随后改数量异步取价再冲掉
              return Number(applied.unit_price) !== Number(row.unit_price)
                ? markDocumentLineUnitPriceLocked(applied)
                : applied;
            }
            return row;
          }

          let nextRow = row;
          if (drivers.includes('unit_price') && row[EXCLUSIVE_UNIT_ANCHOR_KEY] != null) {
            nextRow = stripExclusiveUnitAnchor(row);
            dirty = true;
          }
          // 用户改过单价：锁价，禁止后续改数量/换客户异步取价冲掉（生产价本路径偶发 800→799.99）
          if (drivers.includes('unit_price')) {
            nextRow = markDocumentLineUnitPriceLocked(nextRow);
            dirty = true;
          }
          const item_amount = recalcDocumentStoredLineAmount(
            {
              qty: nextRow.required_quantity,
              unit_price: nextRow.unit_price,
              tax_rate: nextRow.tax_rate,
              is_gift: nextRow.is_gift,
            },
            priceType,
          );
          if (Number(nextRow.item_amount) === item_amount && !drivers.includes('unit_price')) {
            return nextRow;
          }
          dirty = true;
          return { ...nextRow, item_amount };
        });
        if (dirty) {
          formRef.current?.setFieldsValue({ items: nextItems });
        }
      }

      if (!termTemplateTerms.length || !termFieldBindingKeys.length) return;
      const affectsBindings = Object.keys(changedValues).some(
        (key) =>
          termFieldBindingKeys.includes(key) ||
          (key === 'payment_terms_days' && termFieldBindingKeys.includes('payment_terms')),
      );
      if (!affectsBindings) return;
      syncOrderTermsPreview(termTemplateTerms, termPlaceholderValues);
    },
    [termTemplateTerms, termFieldBindingKeys, termPlaceholderValues, syncOrderTermsPreview, priceDecimals],
  );

  useEffect(() => {
    if (!termTemplateTerms.length) return;
    syncOrderTermsPreview(termTemplateTerms, termPlaceholderValues);
  }, [
    shippingMethodOptions,
    salesOrderImportDict.packs,
    termTemplateTerms,
    termPlaceholderValues,
    syncOrderTermsPreview,
  ]);

  const applyOrderTermGroupPreview = useCallback(
    async (groupId?: number, existingTerms?: SalesContractTermSnapshot[]) => {
      if (!groupId) {
        setTermTemplateTerms([]);
        setTermPlaceholderValues({});
        setTermsPreview([]);
        return;
      }
      if (existingTerms?.length) {
        const templates = existingTerms.map((term) => ({
          ...term,
          template_content: term.template_content ?? term.content,
        }));
        const mergedValues: Record<string, string> = {};
        for (const term of existingTerms) {
          if (term.placeholder_values) {
            Object.assign(mergedValues, term.placeholder_values);
          }
        }
        setTermTemplateTerms(templates);
        setTermPlaceholderValues(mergedValues);
        syncOrderTermsPreview(templates, mergedValues);
        return;
      }
      try {
        const group = await salesContractTermApi.getGroup(groupId);
        const templates = buildTermTemplatesFromGroupItems(group.items || []);
        setTermTemplateTerms(templates);
        setTermPlaceholderValues({});
        syncOrderTermsPreview(templates, {});
      } catch (e: unknown) {
        setTermTemplateTerms([]);
        setTermPlaceholderValues({});
        setTermsPreview([]);
        messageApi.error(
          (e as { message?: string })?.message ||
            t('app.kuaizhizao.salesContract.loadTermGroupFailed'),
        );
      }
    },
    [messageApi, syncOrderTermsPreview, t],
  );

  const handleOrderTermPlaceholderChange = useCallback(
    (key: string, value: string) => {
      setTermPlaceholderValues((prev) => {
        const next = { ...prev, [key]: value };
        syncOrderTermsPreview(termTemplateTerms, next);
        return next;
      });
    },
    [termTemplateTerms, syncOrderTermsPreview],
  );

  /**
   * 处理新建销售订单
   * 若启用编号规则，用 testGenerateCode 预填订单编号（不占用序号）
   */
  const defaultOrderItem = {
    material_id: undefined,
    material_code: '',
    material_name: '',
    material_spec: '',
    material_unit: '',
    required_quantity: 1,
    delivery_date: undefined,
    unit_price: 0,
    tax_rate: 0,
    is_gift: false,
    gift_ref_unit_price: undefined,
    variant_attributes: '',
    notes: '',
  };

  const createFormSeed = useMemo(() => {
    if (!isCreatePage) return null;
    const flowBody =
      location.state &&
      typeof location.state === 'object' &&
      (location.state as { documentFlowCreate?: unknown }).documentFlowCreate &&
      typeof (location.state as { documentFlowCreate?: unknown }).documentFlowCreate === 'object'
        ? ((location.state as { documentFlowCreate: Record<string, unknown> }).documentFlowCreate)
        : null;
    if (flowBody) {
      const {
        _documentFlowMeta: _meta,
        documentFlowSourceType: _sourceType,
        documentFlowSourceId: _sourceId,
        documentFlowSourceItemIds: _sourceItemIds,
        documentFlowReleaseLines: _releaseLines,
        ...rawValues
      } = flowBody;
      const hydrated = hydrateDocumentFlowCreateFormValues(rawValues);
      const items = normalizeFormListItems<any>(hydrated.items).map((item) => ({
        ...item,
        material_id: item.material_id != null ? Number(item.material_id) : undefined,
        required_quantity: Number(item.required_quantity) || 0,
        unit_price: item.unit_price != null ? Number(item.unit_price) : undefined,
        tax_rate: item.tax_rate != null ? Number(item.tax_rate) : 0,
        item_amount: item.item_amount != null ? Number(item.item_amount) : undefined,
        is_gift: Boolean(item.is_gift),
        delivery_date:
          item.delivery_date != null ? coerceFormDate(item.delivery_date) ?? undefined : undefined,
        variant_attributes: (() => {
          const va = item.variant_attributes;
          return parseVariantAttributesValue(va) ?? (va == null ? undefined : va);
        })(),
      }));
      const customerIdRaw = hydrated.customer_id;
      return {
        ...hydrated,
        revenue_recognition:
          (hydrated.revenue_recognition as string | undefined) ?? orgRevenueRecognitionDefault,
        items,
        customer_id:
          customerIdRaw != null && Number.isFinite(Number(customerIdRaw))
            ? Number(customerIdRaw)
            : undefined,
        order_date: coerceFormDate(hydrated.order_date) ?? dayjs(),
        delivery_date: coerceFormDate(hydrated.delivery_date) ?? undefined,
      };
    }
    if (new URLSearchParams(location.search || '').get('flow')) return null;
    const customerIdRaw = new URLSearchParams(location.search || '').get('customerId');
    const customerId = customerIdRaw != null ? Number(customerIdRaw) : NaN;
    const seed: Record<string, unknown> = {
      price_type: DEFAULT_SALES_PRICE_TYPE,
      order_date: dayjs(),
      currency_code: defaultSalesOrderCurrency,
      exchange_rate: 1,
      items: [{ ...defaultOrderItem }],
      ...resolveDefaultSalesOrderSalesman(),
    };
    if (Number.isFinite(customerId) && customerId > 0) {
      seed.customer_id = customerId;
    }
    return seed;
  }, [
    defaultSalesOrderCurrency,
    isCreatePage,
    location.search,
    location.state,
    orgRevenueRecognitionDefault,
  ]);

  const { markCustomerHydrated } = useHydrateCustomerOnCreatePrefill({
    enabled: isCreatePage,
    formRef,
    customerId:
      createFormSeed?.customer_id != null ? Number(createFormSeed.customer_id) : undefined,
    customerList: customers as unknown as Array<Record<string, unknown>>,
    users,
    orgRevenueRecognitionDefault,
    hostResource: 'kuaizhizao:sales-order',
  });

  useEffect(() => {
    if (isCreatePage && !salesNodeEnabled.sales_order) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.nodeCreateDisabled'));
      leaveSalesOrderFormPage();
      return;
    }
    if (!isCreatePage || !createFormSeed) {
      if (!isCreatePage) {
        documentFlowSubmitExtrasRef.current = null;
        salesOrderCreateDraftKeyRef.current = null;
        if (!isEditPage) {
          createdSalesOrderIdRef.current = null;
        }
      }
      return;
    }
    const flowBody =
      location.state &&
      typeof location.state === 'object'
        ? (location.state as { documentFlowCreate?: Record<string, unknown> }).documentFlowCreate
        : undefined;
    if (!flowBody) {
      documentFlowSubmitExtrasRef.current = null;
      salesOrderCreateDraftKeyRef.current = null;
      lastPriceTypeRef.current = DEFAULT_SALES_PRICE_TYPE;
      lastHeaderDeliveryRef.current = null;
      return;
    }
    documentFlowSubmitExtrasRef.current = {
      documentFlowSourceType: flowBody.documentFlowSourceType,
      documentFlowSourceId: flowBody.documentFlowSourceId,
      documentFlowSourceItemIds: flowBody.documentFlowSourceItemIds,
      ...(flowBody.documentFlowReleaseLines != null
        ? { documentFlowReleaseLines: flowBody.documentFlowReleaseLines }
        : {}),
    };
    const sp = new URLSearchParams(location.search || '');
    sp.delete('_refresh');
    const draftSearch = sp.toString() ? `?${sp.toString()}` : '';
    salesOrderCreateDraftKeyRef.current = buildDocumentCreateDraftKey(
      'kuaizhizao:sales-order',
      location.pathname,
      draftSearch,
    );
    lastHeaderDeliveryRef.current = coerceFormDate(createFormSeed.delivery_date);
    lastPriceTypeRef.current = normalizeSalesPriceType(createFormSeed.price_type as string | undefined);
  }, [
    createFormSeed,
    isCreatePage,
    leaveSalesOrderFormPage,
    location.pathname,
    location.search,
    location.state,
    messageApi,
    salesNodeEnabled.sales_order,
    t,
  ]);



  const handleCreate = (options?: { customerId?: number }) => {
    if (!salesNodeEnabled.sales_order) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.nodeCreateDisabled'));
      return;
    }
    const qs =
      options?.customerId != null && Number.isFinite(options.customerId)
        ? `?customerId=${options.customerId}`
        : '';
    navigate(`${SALES_ORDER_CREATE_PATH}${qs}`);
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitializedRef.current = false;
      return;
    }
    const titleKey = isCreatePage
      ? 'app.kuaizhizao.menu.sales-management.sales-orders.new'
      : 'app.kuaizhizao.menu.sales-management.sales-orders.edit';
    const title = t(titleKey);
    const sp = new URLSearchParams(location.search || '');
    sp.delete('_refresh');
    const cleanSearch = sp.toString();
    const tabKey = location.pathname + (cleanSearch ? `?${cleanSearch}` : '');
    setCustomPageTitle(location.pathname, title);
    setCustomPageTitle(tabKey, title);
    window.dispatchEvent(
      new CustomEvent('riveredge:update-tab-title', {
        detail: { key: tabKey, path: location.pathname, title },
      }),
    );
    return () => {
      removeCustomPageTitle(location.pathname);
      removeCustomPageTitle(tabKey);
    };
  }, [isFormPage, isCreatePage, location.pathname, location.search, t]);

  async function initSalesOrderEditForm(orderId: number) {
    try {
      const data = await getSalesOrder(orderId, true);
      setFormEditOrder(data);
      const lineMaterialIds = (data.items || [])
        .map((item: SalesOrderItem) =>
          item.material_id != null ? Number(item.material_id) : NaN,
        )
        .filter((id) => Number.isFinite(id) && id > 0);
      const resolvedMaterials = lineMaterialIds.length
        ? await resolveMaterialFormReference('kuaizhizao:sales-order', lineMaterialIds)
        : [];
      if (resolvedMaterials.length) {
        mergeMaterialsCache(resolvedMaterials);
      }
      const materialById = new Map(
        resolvedMaterials.map((m) => [Number((m as any).id), m] as const),
      );
      const items = (data.items || []).map((item: SalesOrderItem) => {
        const mid = item.material_id != null ? Number(item.material_id) : undefined;
        const matchedById = mid ? materialById.get(mid) ?? null : null;
        const matchedByCodeOrName = !mid
          ? resolvedMaterials.find(
              (m: any) =>
                (m.mainCode || m.main_code || m.code) === item.material_code ||
                m.name === item.material_name,
            ) ?? null
          : null;
        const matched = matchedById ?? matchedByCodeOrName;
        const materialCode = item.material_code || (matched ? ((matched as any).mainCode || (matched as any).main_code || (matched as any).code) : undefined);
        const unitPrice = item.unit_price != null ? Number(item.unit_price) : undefined;
        const base = {
          ...item,
          material_id: mid ?? (matched ? matched.id : undefined),
          material_code: materialCode ?? item.material_code ?? '',
          required_quantity: Number(item.required_quantity) || 0,
          unit_price: unitPrice,
          tax_rate: item.tax_rate != null ? Number(item.tax_rate) : 0,
          item_amount: item.item_amount != null ? Number(item.item_amount) : undefined,
          is_gift: Boolean((item as any).is_gift),
          gift_ref_unit_price:
            (item as any).gift_ref_unit_price != null
              ? Number((item as any).gift_ref_unit_price)
              : undefined,
          delivery_date: item.delivery_date ? dayjs(item.delivery_date) : undefined,
          variant_attributes: (() => {
            const va = (item as any).variant_attributes;
            return parseVariantAttributesValue(va) ?? (va == null ? undefined : va);
          })(),
          attachments: mapAttachmentsToUploadList((item as any).attachments),
        };
        const withSpecModel = applyDocumentLineMaterialSpecModelToRow(
          base as Record<string, unknown>,
          matched as Material | null,
        );
        // 已落库单价为真源：禁止换客户/改日期/改数量异步取价剥税乘回冲成 799.999998
        return unitPrice != null && Number.isFinite(unitPrice) && unitPrice > 0
          ? markDocumentLineUnitPriceLocked(withSpecModel)
          : withSpecModel;
      });
      const customerId = data.customer_id ?? customers.find(c => c.name === data.customer_name)?.id;
      const salesmanId = data.salesman_id;
      const salesmanName = data.salesman_name;
      const formData = {
        ...data,
        revenue_recognition:
          (data as { revenue_recognition?: string; revenueRecognition?: string }).revenue_recognition ??
          (data as { revenueRecognition?: string }).revenueRecognition ??
          orgRevenueRecognitionDefault,
        items,
        customer_id: customerId,
        salesman_id: salesmanId,
        salesman_name: salesmanName,
        order_date: data.order_date ? dayjs(data.order_date) : undefined,
        delivery_date: data.delivery_date ? dayjs(data.delivery_date) : undefined,
        attachments: (data as any).attachments || [],
        payment_milestones: ((data as any).payment_milestones ?? []).map((ms: any) => ({
          ...ms,
          id: ms.id && ms.id > 0 ? ms.id : undefined,
          is_prepayment: Boolean(ms.is_prepayment),
          auto_generate_receivable: Boolean(ms.auto_generate_receivable),
          planned_date: ms.planned_date ? dayjs(ms.planned_date) : undefined,
        })),
        term_group_id: (data as any).term_group_id,
      };
      formRef.current?.setFieldsValue(formData);
      lastHeaderDeliveryRef.current = coerceFormDate(formData.delivery_date);
      lastPriceTypeRef.current = normalizeSalesPriceType((formData as any)?.price_type);
      void applyOrderTermGroupPreview(
        (data as any).term_group_id,
        (data as any).contract_terms as SalesContractTermSnapshot[] | undefined,
      );
      if (orderId != null) {
        void loadSalesOrderFormFieldValues(orderId).then((fieldFormValues) => {
          formRef.current?.setFieldsValue(fieldFormValues);
        });
      }
    } catch (error: any) {
      messageApi.error(t('app.kuaizhizao.salesOrder.detailFailed'));
      console.error('编辑销售订单错误:', error);
      leaveSalesOrderFormPage();
    }
  }

  useEffect(() => {
    if (!isEditPage || formPageInitializedRef.current || editRouteId == null) return;
    formPageInitializedRef.current = true;
    void initSalesOrderEditForm(editRouteId);
  }, [isEditPage, editRouteId]);


  /**
   * 处理编辑销售订单
   */
  const handleEdit = (keys: React.Key[]) => {
    if (keys.length !== 1) return;
    const id = Number(keys[0]);
    if (!Number.isFinite(id) || id <= 0) return;
    navigate(salesOrderEditPath(id));
  };

  /**
   * 处理详情查看
   */
  const handleDetail = async (keys: React.Key[]) => {
    if (keys.length !== 1) return;
    const id = Number(keys[0]);
    if (!Number.isFinite(id) || id <= 0) return;
    pendingDetailIdRef.current = id;
    setDrawerVisible(true);
    setDetailLoading(true);
    setDetailError(null);
    resetSalesOrderDetailFieldValues();
    setCurrentSalesOrder(null);
    try {
      const [data] = await Promise.all([
        getSalesOrder(id, true, false),
        loadSalesOrderFieldValuesForDetail(id),
      ]);
      setCurrentSalesOrder(data);
    } catch (error: any) {
      const msg = error?.message || t('app.kuaizhizao.salesOrder.detailFailed');
      setDetailError(msg);
      messageApi.error(msg);
    } finally {
      setDetailLoading(false);
    }
  };

  const handlePriceTypeChange = useCallback((nextChecked: boolean) => {
    const nextType: PriceTypeValue = nextChecked ? 'tax_inclusive' : 'tax_exclusive';
    const fromType: PriceTypeValue = nextChecked ? 'tax_exclusive' : 'tax_inclusive';
    lastPriceTypeRef.current = nextType;
    setEditingIncl(null);
    editingInclValueRef.current = null;
    // 勿先 setFormPriceType：须与明细换算同一次写入，见 deferConvertLineItemsByPriceType
    deferConvertLineItemsByPriceType(formRef.current, fromType, nextType, {
      quantityField: 'required_quantity',
      priceDecimals,
      beginSkipLineAmountResync: () => {
        skipLineAmountResyncRef.current = true;
      },
      endSkipLineAmountResync: () => {
        queueMicrotask(() => {
          skipLineAmountResyncRef.current = false;
        });
      },
    });
  }, [priceDecimals]);

  const openFollowUpFromSalesOrder = (record: SalesOrder) => {
    const cid = record.customer_id;
    if (cid == null || Number.isNaN(Number(cid))) {
      messageApi.warning(t('app.kuaizhizao.customerFollowUp.needCustomerForFollowUp'));
      return;
    }
    setFollowUpPreset({
      customer_id: Number(cid),
      sales_order_id: record.id,
      sales_order_code: record.order_code,
    });
    setFollowUpModalOpen(true);
  };

  const isSalesOrderDeleteBlockedByRelation = useCallback((reason: string) => {
    const text = String(reason || '');
    // 下游关联，或状态不可删（级联路径会先清未执行下游并反审核）
    return (
      text.includes('下游') ||
      text.includes('关联') ||
      text.includes('级联') ||
      text.includes('只能删除草稿') ||
      text.includes('待审核状态的订单') ||
      /downstream/i.test(text) ||
      /related/i.test(text) ||
      /only.*(draft|pending)/i.test(text)
    );
  }, []);

  const showSalesOrderBatchDeleteResultModal = useCallback(
    (opts: {
      targets: Array<{ id: number; label: string }>;
      successCount: number;
      failureCount: number;
      errors: Array<{ index: number; error: string }>;
      allowCascade: boolean;
      onCascade?: () => void | Promise<void>;
    }) => {
      const { targets, successCount, failureCount, errors, allowCascade, onCascade } = opts;
      const errorList = (
        <div>
          <p>
            {t('app.kuaizhizao.salesOrder.batchDeleteResultSummary', {
              success: successCount,
              failed: failureCount,
            })}
          </p>
          <ul
            style={{
              margin: '12px 0 0',
              paddingLeft: 20,
              maxHeight: 320,
              overflow: 'auto',
            }}
          >
            {errors.map((err) => {
              const target = targets[err.index];
              return (
                <li key={`${err.index}-${err.error}`} style={{ marginBottom: 6 }}>
                  {t('app.kuaizhizao.salesOrder.batchDeleteErrorItem', {
                    name:
                      target?.label ||
                      t('app.kuaizhizao.salesOrder.orderFallback'),
                    reason: err.error || t('common.deleteFailed'),
                  })}
                </li>
              );
            })}
          </ul>
          {allowCascade ? (
            <p style={{ marginTop: 12, color: 'rgba(0,0,0,0.65)' }}>
              {t('app.kuaizhizao.salesOrder.batchDeleteCascadeHint')}
            </p>
          ) : null}
        </div>
      );

      if (!allowCascade || !onCascade) {
        modalApi.warning({
          title: t('app.kuaizhizao.salesOrder.batchDeleteCompletePartial'),
          width: 640,
          content: errorList,
          okText: t('app.kuaizhizao.salesOrder.batchDeleteGotIt'),
        });
        return;
      }

      modalApi.confirm({
        title: t('app.kuaizhizao.salesOrder.batchDeleteCompletePartial'),
        width: 640,
        content: errorList,
        okText: t('app.kuaizhizao.salesOrder.batchDeleteCascadeOk'),
        cancelText: t('app.kuaizhizao.salesOrder.batchDeleteGotIt'),
        okButtonProps: { danger: true },
        onOk: async () => {
          await onCascade();
        },
      });
    },
    [modalApi, t],
  );

  const finishSalesOrderDeleteRefresh = useCallback(() => {
    invalidateMenuBadge();
    invalidateStatistics();
    actionRef.current?.reload();
    if (actionRef.current?.clearSelected) actionRef.current.clearSelected();
    setSelectedRowKeys([]);
  }, [invalidateMenuBadge, invalidateStatistics]);

  const deleteSalesOrdersWithProgress = useCallback(
    async (
      targets: Array<{ id: number; label: string }>,
      options?: { cascade?: boolean },
    ) => {
      const cascade = Boolean(options?.cascade);
      const result = await batchProcess(
        targets,
        async (item) => {
          await deleteSalesOrder(item.id, cascade ? { cascade: true } : undefined);
        },
        {
          title: cascade
            ? t('app.kuaizhizao.salesOrder.batchDeletingCascade')
            : t('app.kuaizhizao.salesOrder.batchDeleting'),
          concurrency: 1,
          preparingText: (total) =>
            cascade
              ? t('app.kuaizhizao.salesOrder.batchDeleteCascadePreparing', { count: total })
              : t('app.kuaizhizao.salesOrder.batchDeletePreparing', { count: total }),
          progressText: (current, total) =>
            cascade
              ? t('app.kuaizhizao.salesOrder.batchDeleteCascadeProgress', {
                  current,
                  total,
                })
              : t('app.kuaizhizao.salesOrder.batchDeleteProgress', { current, total }),
        },
      );
      return result;
    },
    [t],
  );

  /**
   * 批量删除（确认由 UniBatchDeleteButton 承担；此处带进度条，关联失败后可级联）
   */
  const handleBatchDelete = async (keys: React.Key[]) => {
    if (!keys || keys.length === 0) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.selectToDelete'));
      return;
    }
    const orderIds = resolveOrderIdsFromRowKeys(keys);
    if (orderIds.length === 0) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.selectToDelete'));
      return;
    }
    const orderMap = new Map(
      tableOrders.map((row) => [Number(row.id), row] as const),
    );
    const targets = orderIds.map((id) => {
      const row = orderMap.get(Number(id));
      return {
        id: Number(id),
        label:
          row?.order_code ||
          row?.customer_name ||
          t('app.kuaizhizao.salesOrder.orderFallback'),
      };
    });

    const result = await deleteSalesOrdersWithProgress(targets);

    if (result.failureCount === 0) {
      messageApi.success(
        t('app.kuaizhizao.salesOrder.batchDeleteComplete', {
          count: result.successCount,
        }),
      );
      finishSalesOrderDeleteRefresh();
      return;
    }

    const failedTargets = result.errors
      .map((err) => targets[err.index])
      .filter((item): item is (typeof targets)[number] => Boolean(item?.id));
    const blockedByRelation = result.errors.some((err) =>
      isSalesOrderDeleteBlockedByRelation(err.error),
    );
    const allowCascade = blockedByRelation && failedTargets.length > 0;

    showSalesOrderBatchDeleteResultModal({
      targets,
      successCount: result.successCount,
      failureCount: result.failureCount,
      errors: result.errors,
      allowCascade,
      onCascade: allowCascade
        ? async () => {
            const cascadeResult = await deleteSalesOrdersWithProgress(failedTargets, {
              cascade: true,
            });
            if (cascadeResult.failureCount === 0) {
              messageApi.success(
                t('app.kuaizhizao.salesOrder.batchDeleteComplete', {
                  count: cascadeResult.successCount,
                }),
              );
            } else {
              showSalesOrderBatchDeleteResultModal({
                targets: failedTargets,
                successCount: cascadeResult.successCount,
                failureCount: cascadeResult.failureCount,
                errors: cascadeResult.errors,
                allowCascade: false,
              });
            }
            finishSalesOrderDeleteRefresh();
          }
        : undefined,
    });

    finishSalesOrderDeleteRefresh();
  };

  const resolveSelectedOrders = useCallback(
    (keys: React.Key[]): SalesOrder[] => {
      return resolveOrderIdsFromRowKeys(keys)
        .map((id) => tableOrders.find((row) => Number(row.id) === Number(id)))
        .filter((o): o is SalesOrder => o != null);
    },
    [tableOrders, resolveOrderIdsFromRowKeys],
  );

  /**
   * 通用批量操作处理器（关单等非审核 capabilities）
   */
  const handleBulkCapabilityBatchSuccess = useCallback(() => {
    invalidateMenuBadge();
    invalidateStatistics();
    actionRef.current?.reload();
    if (actionRef.current?.clearSelected) actionRef.current.clearSelected();
    setSelectedRowKeys([]);
  }, [invalidateMenuBadge, invalidateStatistics]);

  const resolveSalesOrderBatchId = useCallback((key: React.Key) => {
    const mapped = rowKeyToOrderIdRef.current.get(String(key));
    if (mapped != null && Number.isFinite(mapped) && mapped > 0) return mapped;
    const id = Number(key);
    return Number.isFinite(id) && id > 0 ? id : null;
  }, []);

  const salesOrderAuditBatchHandlers = useMemo(
    () => ({
      submit: submitSalesOrder,
      withdraw: withdrawSalesOrder,
      approve: approveSalesOrder,
      revoke: unapproveSalesOrder,
    }),
    [],
  );

  const {
    runAction: runSalesOrderAuditBatch,
    auditModal: salesOrderAuditModal,
  } = useAuditBatchRunner<SalesOrder>({
    permGates: salesOrderPerms,
    handlers: salesOrderAuditBatchHandlers,
    onBatchComplete: handleBulkCapabilityBatchSuccess,
    resolveIdFromKey: resolveSalesOrderBatchId,
    auditEntity: {
      entityType: 'sales_order',
      entityName: t('app.kuaizhizao.salesOrder.entityName'),
    },
  });

  /**
   * 处理删除销售订单（单条；有关联失败时可级联）
   */
  const executeDeleteSingle = async (id: number) => {
    const label =
      tableOrders.find((row) => Number(row.id) === Number(id))?.order_code ||
      currentSalesOrder?.order_code ||
      t('app.kuaizhizao.salesOrder.orderFallback');
    try {
      await deleteSalesOrder(id);
      messageApi.success(t('app.kuaizhizao.salesOrder.deleteSuccess', { count: 1 }));
      invalidateMenuBadge();
      invalidateStatistics();
      actionRef.current?.reload();
      if (currentSalesOrder?.id === id) {
        setDrawerVisible(false);
        setCurrentSalesOrder(null);
      }
    } catch (error: unknown) {
      const reason = salesOrderCatchMessage(error, t('common.deleteFailed'));
      if (!isSalesOrderDeleteBlockedByRelation(reason)) {
        messageApi.error(reason);
        return;
      }
      modalApi.confirm({
        title: t('app.kuaizhizao.salesOrder.batchDeleteCompletePartial'),
        width: 560,
        content: (
          <div>
            <p>
              {t('app.kuaizhizao.salesOrder.batchDeleteErrorItem', {
                name: label,
                reason,
              })}
            </p>
            <p style={{ marginTop: 12, color: 'rgba(0,0,0,0.65)' }}>
              {t('app.kuaizhizao.salesOrder.batchDeleteCascadeHint')}
            </p>
          </div>
        ),
        okText: t('app.kuaizhizao.salesOrder.batchDeleteCascadeOk'),
        cancelText: t('app.kuaizhizao.salesOrder.batchDeleteGotIt'),
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await deleteSalesOrder(id, { cascade: true });
            messageApi.success(t('app.kuaizhizao.salesOrder.deleteSuccess', { count: 1 }));
            invalidateMenuBadge();
            invalidateStatistics();
            actionRef.current?.reload();
            if (currentSalesOrder?.id === id) {
              setDrawerVisible(false);
              setCurrentSalesOrder(null);
            }
          } catch (cascadeError: unknown) {
            messageApi.error(
              salesOrderCatchMessage(cascadeError, t('common.deleteFailed')),
            );
            throw cascadeError;
          }
        },
      });
    }
  };

  const handleSyncComplete = useCallback(() => {
    setSyncFreshnessKey((key) => key + 1);
    invalidateMenuBadge();
    invalidateStatistics();
    actionRef.current?.reload();
  }, [invalidateMenuBadge, invalidateStatistics]);

  /**
   * 处理提交表单
   * 新建且启用编号规则时：若订单编号未改或为空，则正式生成编号再创建
   */
  /**
   * 通用保存逻辑（内部使用）
   * @param values 表单数据
   * @param options.commit 保存后是否提交为已提交（不启审批）
   */
  const handleSaveInternal = async (values: any, options?: { commit?: boolean }) => {
    const commit = options?.commit === true;
    const isDraft = !commit;
    try {
      const { customData, standardValues } = extractSalesOrderFormValues(values, formRef.current);
      Object.keys(values).forEach((key) => {
        if (key.startsWith('custom_')) delete values[key];
      });
      Object.assign(values, standardValues);

      const validItems = normalizeFormListItems<SalesOrderItem>(values.items).filter(
        (it) => it.material_id && Number((it as any).required_quantity) > 0,
      );
      if (!validItems.length) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.itemsRequired'));
        return;
      }

      // 数据处理：回写客户名称、计算金额
      if (values.customer_id != null && customers.length) {
        const c = customers.find(x => x.id === values.customer_id);
        if (c) values.customer_name = c.name;
      }
      const headerCustomerOrderNo = String(values.customer_order_no ?? '').trim();
      values.customer_order_no = headerCustomerOrderNo || undefined;

      // 销售员：后端只需 salesman_id 和 salesman_name
      // salesman_id 已经在表单中了，salesman_name 也在表单中（隐藏域）

      const q = (it: SalesOrderItem) => Number((it as any).required_quantity) || 0;
      const p = (it: SalesOrderItem) => Number((it as any).unit_price) || 0;
      const taxR = (it: SalesOrderItem) => Number((it as any).tax_rate) || 0;

      // 计算金额汇总（对齐采购订单逻辑）
      values.price_type = values.price_type || DEFAULT_SALES_PRICE_TYPE;
      const feeDetails = values.fee_details ?? [];
      const sums = computeSalesDocumentTotals(
        validItems,
        feeDetails,
        values.price_type,
        'required_quantity',
        values.discount_amount ?? 0,
      );
      values.total_amount = resolveSalesDocumentStoredTotalAmount(sums, values.price_type);
      values.discount_amount = sums.discountAmount;
      values.total_fee_amount = sums.ourFees + sums.customerFees;

      // 格式化主表日期字段，避免后端报错
      values.order_date = toApiDateString(values.order_date);
      values.delivery_date = toApiDateString(values.delivery_date);
      values.currency_code = values.currency_code ?? defaultSalesOrderCurrency;
      const orderCurrency = String(values.currency_code).trim().toUpperCase();
      const baseCur = salesOrderBaseCurrency.trim().toUpperCase();
      if (orderCurrency === baseCur) {
        values.exchange_rate = 1;
      } else {
        const rate = Number(values.exchange_rate);
        if (!Number.isFinite(rate) || rate <= 0) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.exchangeRateRequired'));
          return;
        }
        values.exchange_rate = rate;
      }
      if (
        values.order_date &&
        values.delivery_date &&
        String(values.delivery_date) < String(values.order_date)
      ) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.deliveryDateBeforeOrderDate'));
        return;
      }

      const mainDeliveryStr = toApiDateString(values.delivery_date);
      const saveMaterialIds = validItems
        .map((it: any) => Number(it?.material_id))
        .filter((id: number) => Number.isFinite(id) && id > 0);
      await ensureMaterialsByIds(saveMaterialIds);
      values.items = validItems.map((it: SalesOrderItem) => {
        const isGift = Boolean((it as any).is_gift);
        const unitPrice = isGift ? 0 : p(it);
        const line = calcDocumentLineAmounts(
          q(it),
          unitPrice,
          taxR(it),
          salesFormPriceType(values.price_type),
        );
        const material = materialsRef.current.find((m) => m.id === Number((it as any).material_id));
        const conversionFactor = resolveSaleUnitConversionFactor(material, (it as any).material_unit);
        const deliveryDateStr = toApiDateString((it as any).delivery_date) ?? mainDeliveryStr;
        if (
          values.order_date &&
          deliveryDateStr &&
          String(deliveryDateStr) < String(values.order_date)
        ) {
          throw new Error(t('app.kuaizhizao.salesOrder.deliveryDateBeforeOrderDate'));
        }
        const giftFields = mapGiftFieldsForSubmit(it as any);
        return {
          material_id: (it as any).material_id,
          material_code: (it as any).material_code ?? '',
          material_name: (it as any).material_name ?? '',
          material_spec: (it as any).material_spec,
          variant_attributes: (() => {
            const va = (it as any).variant_attributes;
            if (va == null) return undefined;
            if (typeof va === 'object') return va;
            try { return va ? JSON.parse(va) : undefined; } catch { return undefined; }
          })(),
          material_unit: (it as any).material_unit,
          conversion_factor: conversionFactor,
          required_quantity: q(it),
          delivery_date: deliveryDateStr ?? mainDeliveryStr,
          unit_price: giftFields.unit_price,
          tax_rate: taxR(it),
          item_amount: isGift
            ? 0
            : (it as any).item_amount != null && Number.isFinite(Number((it as any).item_amount))
              ? Number((it as any).item_amount)
              : resolveSalesDocumentStoredLineAmount(line, values.price_type),
          is_gift: giftFields.is_gift,
          gift_ref_unit_price: giftFields.gift_ref_unit_price,
          notes: (it as any).notes,
          attachments: normalizeDocumentAttachments((it as any).attachments),
          customer_order_no: headerCustomerOrderNo || undefined,
        };
      });

      // 处理附件
      const formAttachments = values.attachments || [];
      values.attachments = formAttachments.map((f: any) => {
        if (f.response) {
          if (Array.isArray(f.response) && f.response.length > 0) {
            return { uid: f.response[0].uuid, name: f.response[0].original_name, status: 'done', url: getFileDownloadUrl(f.response[0].uuid) };
          }
          if (f.response.uuid) {
            return { uid: f.response.uuid, name: f.response.original_name, status: 'done', url: getFileDownloadUrl(f.response.uuid) };
          }
        }
        return { uid: f.uid, name: f.name, status: 'done', url: f.url };
      });

      const milestoneRows = normalizeFormListItems<any>(
        resolveFormListFieldForSubmit(formRef, values, 'payment_milestones'),
      ).filter(
        (ms: any) =>
          ms?.milestone_name?.trim() ||
          ms?.planned_date ||
          ms?.planned_amount != null ||
          ms?.planned_ratio != null ||
          ms?.is_prepayment,
      );
      const prepayCount = milestoneRows.filter((ms: any) => Boolean(ms?.is_prepayment)).length;
      if (prepayCount > 1) {
        messageApi.error(t('app.kuaizhizao.salesOrder.prepaymentOnlyOne'));
        throw new Error('sales_order_prepayment_only_one');
      }
      for (const ms of milestoneRows) {
        if (!String(ms?.milestone_name || '').trim() || !toApiDateString(ms.planned_date)) {
          messageApi.error(t('app.kuaizhizao.salesOrder.paymentPlanRowIncomplete'));
          throw new Error('sales_order_payment_plan_incomplete');
        }
      }
      values.payment_milestones = milestoneRows.map((ms: any) => ({
          milestone_name: String(ms.milestone_name).trim(),
          planned_date: toApiDateString(ms.planned_date)!,
          planned_amount: ms.planned_amount != null ? Number(ms.planned_amount) : 0,
          planned_ratio: ms.planned_ratio != null ? Number(ms.planned_ratio) : undefined,
          billing_trigger: ms.billing_trigger || 'milestone',
          is_prepayment: Boolean(ms.is_prepayment),
          auto_generate_receivable: ms.is_prepayment ? false : Boolean(ms.auto_generate_receivable),
          bank_account_id: ms.is_prepayment ? ms.bank_account_id ?? undefined : undefined,
          notes: ms.notes,
        }));
      // 预收由收款计划回写订单字段；表单不再单独提交表头预收
      const prepayMs = values.payment_milestones.find((ms: any) => ms.is_prepayment);
      values.prepayment_amount = prepayMs ? prepayMs.planned_amount : null;
      values.prepayment_bank_account_id = prepayMs?.bank_account_id ?? null;
      values.contract_terms = termsPreview.length ? termsPreview : undefined;

      // 新建时若启用编号规则，保存草稿/提交均正式占号，避免预览编号重复导致创建失败
      const ruleCodeToUse = effectiveRuleCode || getPageRuleCode('kuaizhizao-sales-order');
      const shouldAutoGenerateCode =
        isCreatePage &&
        createdSalesOrderIdRef.current == null &&
        !(isEditPage && editRouteId) &&
        ruleCodeToUse &&
        (isAutoGenerateEnabled('kuaizhizao-sales-order') || effectiveRuleCode) &&
        (values.order_code === previewCode || !values.order_code);
      if (shouldAutoGenerateCode) {
        try {
          const codeResponse = await generateCode({
            rule_code: ruleCodeToUse,
            context: values.order_date ? { order_date: values.order_date } : undefined,
          });
          values.order_code = codeResponse.code;
        } catch (error: any) {
          messageApi.error(error?.message || t('app.kuaizhizao.salesOrder.generateCodeFailed'));
          return;
        }
      }

      const editingId =
        (isEditPage && editRouteId) ||
        createdSalesOrderIdRef.current ||
        null;
      let orderId: number | null = editingId;
      let hadFlowHandoff = false;

      // 1. 创建或更新订单
      if (editingId) {
        await updateSalesOrder(editingId, values);
        orderId = editingId;
      } else {
        const flowExtras = documentFlowSubmitExtrasRef.current;
        hadFlowHandoff = Boolean(flowExtras);
        const payload =
          flowExtras ?
            {
              ...values,
              ...flowExtras,
            }
          : values;
        const res = await createSalesOrder(payload);
        orderId = (res as any)?.id;
        if (orderId != null) {
          createdSalesOrderIdRef.current = orderId;
        }
        if (flowExtras && orderId != null) {
          documentFlowSubmitExtrasRef.current = null;
          if (salesOrderCreateDraftKeyRef.current) {
            clearDocumentFormDraft(salesOrderCreateDraftKeyRef.current);
            salesOrderCreateDraftKeyRef.current = null;
          }
          invalidateMenuBadge();
          actionRef.current?.reload();
        }
      }

      if (orderId != null) {
        await saveSalesOrderCustomFieldValues(orderId, customData);
      }

      if (orderId && commit) {
        try {
          const { completed } = await runSalesOrderSaveAndAudit(orderId);
          if (!completed) {
            return;
          }
        } catch (submitError: any) {
          messageApi.error(
            t('app.kuaizhizao.salesOrder.saveSuccessSubmitFailed', {
              message: submitError.message || t('app.kuaizhizao.salesOrder.unknownError'),
            }),
          );
          if (isCreatePage && orderId) {
            navigate(salesOrderEditPath(orderId), { replace: true });
          }
          return;
        }
      } else {
        messageApi.success(
          editingId ? t('app.kuaizhizao.salesOrder.updated') : t('app.kuaizhizao.salesOrder.savedDraft'),
        );
      }

      createdSalesOrderIdRef.current = null;
      setPreviewCode(null);
      setEffectiveRuleCode(null);
      invalidateMenuBadge();
      invalidateStatistics();

      if (!editingId && hadFlowHandoff && continuePoHandoffQueueIfAny(navigate)) {
        return;
      }

      if (isFormPage) {
        leaveSalesOrderFormPage();
      }
      actionRef.current?.reload();
      if (orderId && drawerVisible && currentSalesOrder?.id === orderId) {
        refreshDrawerOrder(orderId);
      }
    } catch (error: any) {
      console.error(error);
      messageApi.error(salesOrderCatchMessage(error, t('common.operationFailed')));
    }
  };

  // (onModalSubmit removed as it was unused)

  const handleSaveDraft = async () => {
    try {
      await formRef.current?.validateFields();
      const values = formRef.current?.getFieldsValue(true);
      if (values) await handleSaveInternal(values);
    } catch (err: any) {
      if (err?.errorFields?.length) {
        messageApi.warning(err?.message ?? t('app.kuaizhizao.salesOrder.completeRequired'));
      } else {
        messageApi.error(err?.message ?? t('common.operationFailed'));
      }
    }
  };

  /**
   * 处理撤销审核
   * 改由 UniWorkflowActions 组件内部管理，保留空壳防止报错或直接删除
   * （在组件级别已经由 UniWorkflowActions 全面接管了审核和提交操作按钮）
   */

  /** 下推预览弹窗状态 */
  const [pushPreviewOpen, setPushPreviewOpen] = useState(false);
  const [pushPreviewLoading, setPushPreviewLoading] = useState(false);
  const [pushPreviewData, setPushPreviewData] = useState<PushPreviewResponse | null>(null);
  const [pushPreviewAction, setPushPreviewAction] = useState<{
    doPush: (payload?: any) => Promise<any>;
    onSuccess: () => void;
    orderId: number;
    targetType: NonNullable<PushPreviewResponse['target_type']>;
  } | null>(null);
  const [pushPreviewConfirming, setPushPreviewConfirming] = useState(false);
  const [workOrderSelectedItemIds, setWorkOrderSelectedItemIds] = useState<number[]>([]);
  const [workOrderPushQuantities, setWorkOrderPushQuantities] = useState<Record<number, number>>({});
  const [workOrderPushRemarks, setWorkOrderPushRemarks] = useState<Record<number, string>>({});
  const [workOrderSelectedWorkCenters, setWorkOrderSelectedWorkCenters] = useState<Record<number, number>>({});
  const [workCenterList, setWorkCenterList] = useState<WorkCenter[]>([]);
  const [workCenterListLoading, setWorkCenterListLoading] = useState(false);
  const [workOrderPushMode, setWorkOrderPushMode] = useState<'draft' | 'confirm'>('draft');
  const [workOrderGranularity, setWorkOrderGranularity] = useState<'grouped' | 'peer_group'>('grouped');
  const [workOrderBomParams, setWorkOrderBomParams] = useState<DirectPushBomParams>({});
  const [workOrderBomMaterials, setWorkOrderBomMaterials] = useState<DirectPushBomMaterialRow[]>([]);
  const [workOrderBomMaterialsLoading, setWorkOrderBomMaterialsLoading] = useState(false);
  const [pushShipmentNoticeWarehouseOptions, setPushShipmentNoticeWarehouseOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [pushShipmentNoticeLineWh, setPushShipmentNoticeLineWh] = useState<Record<number, number>>({});
  const [pushReturnLineBatch, setPushReturnLineBatch] = useState<Record<number, string>>({});
  const [pushReturnLineSerial, setPushReturnLineSerial] = useState<Record<number, string[]>>({});
  const [pushDeliveryNotes, setPushDeliveryNotes] = useState('');
  const [pushPrepaymentAmount, setPushPrepaymentAmount] = useState(0);

  const resolvePushPreviewModalTitle = (
    targetType: NonNullable<PushPreviewResponse['target_type']>,
  ): string => {
    if (targetType === 'work_order') return pushToWorkOrderAction.label;
    if (targetType === 'shipment_notice') return pushToShipmentNoticeAction.label;
    if (targetType === 'demand_computation') return pushToDemandComputationAction.label;
    if (targetType === 'purchase_requisition') return pushToPurchaseRequisitionAction.label;
    if (targetType === 'purchase_order') return pushToPurchaseOrderAction.label;
    if (targetType === 'sales_invoice') return pushToSalesInvoiceAction.label;
    if (targetType === 'receipt') return pushToPrepaymentAction.label;
    if (targetType === 'sales_delivery') return pushToSalesDeliveryAction.label;
    if (targetType === 'sales_return') return pushToSalesReturnAction.label;
    if (targetType === 'sales_contract') return pushToBackfillSalesContractAction.label;
    throw new Error(`Unknown sales order push preview target_type: ${String(targetType)}`);
  };

  /**
   * 打开下推预览：先拉取预览，再展示弹窗
   */
  const showPushPreviewModal = (
    targetType: NonNullable<PushPreviewResponse['target_type']>,
    fetchPreview: () => Promise<PushPreviewResponse>,
    doPush: (payload?: any) => Promise<any>,
    onSuccess: () => void,
    orderId: number,
  ) => {
    setPushPreviewAction({ doPush, onSuccess, orderId, targetType });
    setPushPreviewOpen(true);
    setPushPreviewLoading(true);
    setPushPreviewData(null);
    setWorkOrderSelectedItemIds([]);
    setWorkOrderPushQuantities({});
    setWorkOrderPushRemarks({});
    setWorkOrderSelectedWorkCenters({});
    setWorkOrderPushMode('draft');
    setWorkOrderGranularity('grouped');
    setWorkOrderBomParams({});
    setWorkOrderBomMaterials([]);
    setWorkOrderBomMaterialsLoading(false);
    setPushShipmentNoticeWarehouseOptions([]);
    setPushShipmentNoticeLineWh({});
    setPushReturnLineBatch({});
    setPushReturnLineSerial({});
    setPushDeliveryNotes('');
    setPushPrepaymentAmount(0);
    const ensureWorkCentersLoaded = async () => {
      if (workCenterList.length > 0) return;
      try {
        setWorkCenterListLoading(true);
        const listRes = await workCenterApi.list({ is_active: true, limit: 1000 });
        setWorkCenterList(factoryListItems(listRes as any));
      } catch (error: any) {
        messageApi.warning(error?.message || t('app.kuaizhizao.salesOrder.loadWorkCentersFailed'));
      } finally {
        setWorkCenterListLoading(false);
      }
    };
    fetchPreview()
      .then((res) => {
        setPushPreviewData(res);
        const lineSelectableTargets = new Set([
          'work_order',
          'shipment_notice',
          'demand_computation',
          'purchase_requisition',
          'purchase_order',
          'sales_delivery',
          'sales_return',
        ]);
        if (res?.target_type === 'work_order' || lineSelectableTargets.has(res.target_type)) {
          if (res?.target_type === 'work_order') {
            void ensureWorkCentersLoaded();
          }
          const rows = Array.isArray(res.items) ? res.items : [];
          const ids: number[] = [];
          const qtyMap: Record<number, number> = {};
          const remarksMap: Record<number, string> = {};
          rows.forEach((row) => {
            const itemId = Number((row as any).item_id);
            if (!Number.isFinite(itemId) || itemId <= 0) return;
            // 发货/出库：默认按 base_push（订单可发），不灌超发上限；其它目标无 base 时仍用 max
            const defaultQty =
              res?.target_type === 'work_order'
                ? resolveWorkOrderDefaultPushQuantity(row as any)
                : resolveDefaultPushQuantity(row as any);
            if (Number.isFinite(defaultQty) && defaultQty > 0) {
              ids.push(itemId);
            }
            qtyMap[itemId] = Number.isFinite(defaultQty) && defaultQty > 0 ? defaultQty : 0;
            const lineNotes = String((row as any).item_notes ?? '').trim();
            if (lineNotes) {
              remarksMap[itemId] = lineNotes;
            }
          });
          setWorkOrderSelectedItemIds(ids);
          setWorkOrderPushQuantities(qtyMap);
          if (res.target_type === 'work_order') {
            setWorkOrderPushRemarks(remarksMap);
          }
          if (res.target_type === 'work_order') {
            const defaultMode = res.push_mode_default === 'confirm' ? 'confirm' : 'draft';
            setWorkOrderPushMode(defaultMode);
            if (res.bom_multi_version_allowed) {
              setWorkOrderBomMaterialsLoading(true);
              void loadDirectPushBomMaterials(rows as PushPreviewResponse['items'])
                .then((loaded) => {
                  setWorkOrderBomMaterials(loaded);
                  const defaults = defaultMaterialBomVersionsFromRows(loaded);
                  if (Object.keys(defaults).length > 0) {
                    setWorkOrderBomParams({ material_bom_versions: defaults });
                  }
                })
                .finally(() => setWorkOrderBomMaterialsLoading(false));
            }
          }
          if (res.target_type === 'shipment_notice' || res.target_type === 'sales_delivery' || res.target_type === 'sales_return') {
            void masterWarehouseApi.list({ is_active: true, limit: 500 }).then((whRes) => {
              const whList = Array.isArray(whRes) ? whRes : (whRes as { items?: unknown[] })?.items ?? [];
              const warehouseOptions = (Array.isArray(whList) ? whList : []).map((w) => {
                const row = w as { id: number; code?: string; name?: string };
                const label = `${row.code || ''} ${row.name || ''}`.trim() || String(row.id);
                return { label, value: row.id };
              });
              setPushShipmentNoticeWarehouseOptions(warehouseOptions);
            });
            const lineWh: Record<number, number> = {};
            rows.forEach((row) => {
              const itemId = Number((row as any).item_id);
              const whId = Number((row as any).warehouse_id);
              if (Number.isFinite(itemId) && itemId > 0 && Number.isFinite(whId) && whId > 0) {
                lineWh[itemId] = whId;
              }
            });
            setPushShipmentNoticeLineWh(lineWh);
            if (res.target_type === 'sales_return') {
              const lineBatch: Record<number, string> = {};
              rows.forEach((row) => {
                const itemId = Number((row as any).item_id);
                const suggested = String((row as any).batch_number ?? '').trim();
                if (
                  Number.isFinite(itemId) &&
                  itemId > 0 &&
                  (row as any).requires_batch_number &&
                  suggested
                ) {
                  lineBatch[itemId] = suggested;
                }
              });
              setPushReturnLineBatch(lineBatch);
            }
          }
        } else if (res?.target_type === 'sales_invoice') {
          const ids = (res.items || [])
            .filter((row) => Number((row as any).max_push_quantity ?? 0) > 0)
            .map((row) => Number((row as any).item_id));
          setWorkOrderSelectedItemIds(ids);
        } else if (res?.target_type === 'receipt') {
          setPushPrepaymentAmount(Number(res.prepayment_amount ?? 0));
        }
        setPushPreviewLoading(false);
      })
      .catch((err) => {
        messageApi.error(salesOrderCatchMessage(err, t('app.kuaizhizao.salesOrder.loadPreviewFailed')));
        setPushPreviewOpen(false);
        setPushPreviewLoading(false);
        setWorkOrderSelectedWorkCenters({});
        setWorkOrderPushRemarks({});
        setWorkOrderGranularity('grouped');
      });
  };

  /** 确认下推（执行实际下推） */
  const handlePushPreviewConfirm = async () => {
    if (!pushPreviewAction || !pushPreviewData) return;
    if (pushPreviewData.has_blocking_issues && pushPreviewData.blocking_reason) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(pushPreviewData.blocking_reason, t) ||
          t('app.kuaizhizao.salesOrder.pushFailed'),
      );
      return;
    }
    setPushPreviewConfirming(true);
    try {
      if (pushPreviewData.target_type === 'work_order') {
        const rows = (pushPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0);
        const rowById = new Map<number, any>();
        rows.forEach((row: any) => rowById.set(Number(row.item_id), row));
        const selectedIds = workOrderSelectedItemIds.filter((id) => rowById.has(id));
        if (!selectedIds.length) {
          const hasPushable = rows.some((row: any) => Number(row?.max_push_quantity ?? 0) > 0);
          messageApi.warning(hasPushable ? t('app.kuaizhizao.salesOrder.selectAtLeastOneLine') : t('app.kuaizhizao.salesOrder.pushQtyFullyUsed'));
          return;
        }
        const selectedQuantities: Record<number, number> = {};
        const selectedWorkCenters: Record<number, number> = {};
        const selectedItemRemarks: Record<number, string> = {};
        const selectedBlockingIssues: string[] = [];
        for (const id of selectedIds) {
          const row = rowById.get(id);
          const qty = Number(workOrderPushQuantities[id] ?? 0);
          const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }));
            return;
          }
          if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', { code: row?.material_code || id }));
            return;
          }
          if (Array.isArray(row?.blocking_issues) && row.blocking_issues.length > 0) {
            selectedBlockingIssues.push(...row.blocking_issues.map((m: string) => String(m)));
          }
          const centerId = Number(workOrderSelectedWorkCenters[id] ?? 0);
          if (Number.isFinite(centerId) && centerId > 0) {
            selectedWorkCenters[id] = centerId;
          }
          selectedItemRemarks[id] = String(workOrderPushRemarks[id] ?? '').trim();
          selectedQuantities[id] = qty;
        }
        if (workOrderPushMode === 'confirm' && selectedBlockingIssues.length > 0) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.masterDataMissingForConfirmPush'));
          return;
        }
        const bomPayload = buildDirectPushBomPayload(workOrderBomParams);
        const woPushRes = await pushPreviewAction.doPush({
          push_mode: workOrderPushMode,
          work_order_granularity: workOrderGranularity,
          selected_item_ids: selectedIds,
          selected_quantities: selectedQuantities,
          selected_work_centers: selectedWorkCenters,
          selected_item_remarks: selectedItemRemarks,
          ...bomPayload,
        });
        messageApi.success(t('app.kuaizhizao.salesOrder.workOrderCreated'));
        setPushPreviewOpen(false);
        setPushPreviewData(null);
        setPushPreviewAction(null);
        setWorkOrderSelectedItemIds([]);
        setWorkOrderPushQuantities({});
        setWorkOrderSelectedWorkCenters({});
        setWorkOrderPushMode('draft');
        setWorkOrderGranularity('grouped');
        pushPreviewAction.onSuccess?.();
        const woDocs = (woPushRes?.target_documents ?? []).filter(
          (d: { type?: string; id?: number }) => d?.type === 'work_order' && Number(d?.id) > 0,
        );
        if (workOrderPushMode === 'draft' && woDocs.length === 1) {
          navigate(`/apps/kuaizhizao/production-execution/work-orders/${woDocs[0].id}/edit`);
        } else if (workOrderPushMode === 'draft' && woDocs.length > 1) {
          navigate('/apps/kuaizhizao/production-execution/work-orders');
        }
        return;
      } else if (pushPreviewData.target_type === 'shipment_notice') {
        const rows = (pushPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0);
        const rowById = new Map<number, any>();
        rows.forEach((row: any) => rowById.set(Number(row.item_id), row));
        const selectedIds = workOrderSelectedItemIds.filter((id) => rowById.has(id));
        if (!selectedIds.length) {
          const hasPushable = rows.some((row: any) => Number(row?.max_push_quantity ?? 0) > 0);
          messageApi.warning(hasPushable ? t('app.kuaizhizao.salesOrder.selectAtLeastOneLine') : t('app.kuaizhizao.salesOrder.shippableQtyFullyUsed'));
          return;
        }
        const selectedQuantities: Record<number, number> = {};
        const lineWarehouses: Record<number, number> = {};
        for (const id of selectedIds) {
          const row = rowById.get(id);
          const qty = Number(workOrderPushQuantities[id] ?? 0);
          const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }));
            return;
          }
          if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyExceedsShippable', { code: row?.material_code || id }));
            return;
          }
          const lineWh = pushShipmentNoticeLineWh[id];
          if (lineWh == null || !(lineWh > 0)) {
            messageApi.warning(
              t('app.kuaizhizao.salesOrder.pushShipmentSelectLineWarehouse', {
                material: row?.material_code || row?.material_name || id,
              }),
            );
            return;
          }
          selectedQuantities[id] = qty;
          lineWarehouses[id] = lineWh;
        }
        await pushPreviewAction.doPush({
          selected_item_ids: selectedIds,
          selected_quantities: selectedQuantities,
          line_warehouses: lineWarehouses,
        });
      } else if (pushPreviewData.target_type === 'demand_computation') {
        const rows = (pushPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0);
        const rowById = new Map<number, any>();
        rows.forEach((row: any) => rowById.set(Number(row.item_id), row));
        const selectedIds = workOrderSelectedItemIds.filter((id) => rowById.has(id));
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
          return;
        }
        const selectedQuantities: Record<number, number> = {};
        for (const id of selectedIds) {
          const row = rowById.get(id);
          const qty = Number(workOrderPushQuantities[id] ?? 0);
          const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }));
            return;
          }
          if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', { code: row?.material_code || id }));
            return;
          }
          selectedQuantities[id] = qty;
        }
        await pushPreviewAction.doPush({
          selected_item_ids: selectedIds,
          selected_quantities: selectedQuantities,
        });
      } else if (
        pushPreviewData.target_type === 'purchase_requisition' ||
        pushPreviewData.target_type === 'purchase_order'
      ) {
        const rows = (pushPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0);
        const rowById = new Map<number, any>();
        rows.forEach((row: any) => rowById.set(Number(row.item_id), row));
        const selectedIds = workOrderSelectedItemIds.filter((id) => rowById.has(id));
        if (!selectedIds.length) {
          const hasPushable = rows.some((row: any) => Number(row?.max_push_quantity ?? 0) > 0);
          messageApi.warning(
            hasPushable
              ? t('app.kuaizhizao.salesOrder.selectAtLeastOneLine')
              : t('app.kuaizhizao.salesOrder.pushQtyFullyUsed'),
          );
          return;
        }
        const selectedQuantities: Record<number, number> = {};
        for (const id of selectedIds) {
          const row = rowById.get(id);
          const qty = Number(workOrderPushQuantities[id] ?? 0);
          const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }));
            return;
          }
          if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', { code: row?.material_code || id }));
            return;
          }
          selectedQuantities[id] = qty;
        }
        const pushPayload = {
          selected_item_ids: selectedIds,
          selected_quantities: selectedQuantities,
        };
        if (pushPreviewData.target_type === 'purchase_requisition') {
          await handoffSalesOrderToPurchaseRequisitionCreate(
            navigate,
            pushPreviewAction.orderId,
            pushPayload,
          );
          messageApi.success(
            t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
              target: pushToPurchaseRequisitionAction.targetLabel,
            }),
          );
        } else {
          await handoffSalesOrderToPurchaseOrderCreate(
            navigate,
            pushPreviewAction.orderId,
            pushPayload,
          );
          messageApi.success(
            t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
              target: pushToPurchaseOrderAction.targetLabel,
            }),
          );
        }
        setPushPreviewOpen(false);
        pushPreviewAction.onSuccess?.();
        return;
      } else if (pushPreviewData.target_type === 'sales_delivery') {
        const rows = (pushPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0);
        const rowById = new Map<number, any>();
        rows.forEach((row: any) => rowById.set(Number(row.item_id), row));
        const selectedIds = workOrderSelectedItemIds.filter((id) => rowById.has(id));
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
          return;
        }
        const deliveryQuantities: Record<number, number> = {};
        const lineWarehouses: Record<number, number> = {};
        for (const id of selectedIds) {
          const row = rowById.get(id);
          const qty = Number(workOrderPushQuantities[id] ?? 0);
          const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }));
            return;
          }
          if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', { code: row?.material_code || id }));
            return;
          }
          const lineWh = pushShipmentNoticeLineWh[id];
          if (lineWh == null || !(lineWh > 0)) {
            messageApi.warning(
              t('app.kuaizhizao.salesOrder.pushShipmentSelectLineWarehouse', {
                material: row?.material_code || row?.material_name || id,
              }),
            );
            return;
          }
          deliveryQuantities[id] = qty;
          lineWarehouses[id] = lineWh;
        }
        const res = await pushPreviewAction.doPush({
          delivery_quantities: deliveryQuantities,
          line_warehouses: lineWarehouses,
          notes: pushDeliveryNotes.trim() || undefined,
        });
        messageApi.success(res?.message || t('app.kuaizhizao.salesOrder.deliveryCreated'));
      } else if (pushPreviewData.target_type === 'sales_return') {
        const rows = (pushPreviewData.items || []).filter((row: any) => Number(row?.item_id) > 0);
        const rowById = new Map<number, any>();
        rows.forEach((row: any) => rowById.set(Number(row.item_id), row));
        const selectedIds = workOrderSelectedItemIds.filter((id) => rowById.has(id));
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
          return;
        }
        const returnQuantities: Record<number, number> = {};
        const batchNumbers: Record<number, string> = {};
        const serialNumbers: Record<number, string[]> = {};
        const warehouseIds = new Set<number>();
        for (const id of selectedIds) {
          const row = rowById.get(id);
          const qty = Number(workOrderPushQuantities[id] ?? 0);
          const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(
              t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || id }),
            );
            return;
          }
          if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
            messageApi.error(
              t('app.kuaizhizao.salesOrder.returnQtyExceedsMax', {
                material: row?.material_code || id,
                max: maxQty,
              }),
            );
            return;
          }
          const lineWh = pushShipmentNoticeLineWh[id];
          if (lineWh == null || !(lineWh > 0)) {
            messageApi.warning(
              t('app.kuaizhizao.salesOrder.pushReturnSelectLineWarehouse', {
                material: row?.material_code || row?.material_name || id,
              }),
            );
            return;
          }
          if (row?.requires_batch_number) {
            const batchNo = String(pushReturnLineBatch[id] ?? row?.batch_number ?? '').trim();
            if (!batchNo) {
              messageApi.warning(
                t('app.kuaizhizao.salesOrder.pushReturnSelectLineBatch', {
                  material: row?.material_code || row?.material_name || id,
                }),
              );
              return;
            }
            batchNumbers[id] = batchNo;
          }
          if (row?.requires_serial_number) {
            const serials = (pushReturnLineSerial[id] ?? [])
              .map((s) => String(s ?? '').trim())
              .filter(Boolean);
            const required = Math.round(qty);
            if (serials.length !== required) {
              messageApi.warning(
                t('app.kuaizhizao.warehouseOutbound.entry.serialCountMismatch', {
                  material: row?.material_code || row?.material_name || id,
                  required,
                  actual: serials.length,
                }),
              );
              return;
            }
            serialNumbers[id] = serials;
          }
          returnQuantities[id] = qty;
          warehouseIds.add(lineWh);
        }
        if (!Object.keys(returnQuantities).length) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
          return;
        }
        if (warehouseIds.size !== 1) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.returnLineWarehouseMustSame'));
          return;
        }
        const warehouseId = warehouseIds.values().next().value as number;
        const warehouseOption = pushShipmentNoticeWarehouseOptions.find((opt) => opt.value === warehouseId);
        const result = await pushPreviewAction.doPush({
          warehouse_id: warehouseId,
          warehouse_name: warehouseOption?.label,
          return_quantities: returnQuantities,
          batch_numbers: Object.keys(batchNumbers).length ? batchNumbers : undefined,
          serial_numbers: Object.keys(serialNumbers).length ? serialNumbers : undefined,
        });
        messageApi.success(
          t('app.kuaizhizao.salesOrder.returnCreated', {
            code: result?.return_code || t('app.kuaizhizao.salesOrder.createdFallback'),
          }),
        );
      } else if (pushPreviewData.target_type === 'sales_invoice') {
        const pushableIds = (pushPreviewData.items || [])
          .filter((row) => Number((row as any).max_push_quantity ?? 0) > 0)
          .map((row) => Number((row as any).item_id));
        const selectedIds = workOrderSelectedItemIds.filter((id) => pushableIds.includes(id));
        if (selectedIds.length !== pushableIds.length) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.invoicePushRequiresAllLines'));
          return;
        }
        const res = await pushPreviewAction.doPush();
        messageApi.success(res?.message || t('app.kuaizhizao.salesOrder.invoiceCreated'));
      } else if (pushPreviewData.target_type === 'sales_contract') {
        const res = await pushPreviewAction.doPush();
        messageApi.success(
          t('app.kuaizhizao.salesOrder.backfillSalesContractSuccess', {
            code: res?.contract_code || t('app.kuaizhizao.salesOrder.createdFallback'),
          }),
        );
      } else if (pushPreviewData.target_type === 'receipt') {
        if (!(pushPrepaymentAmount > 0)) {
          messageApi.warning(t('app.kuaizhizao.salesOrder.pushPrepaymentAmountInvalid'));
          return;
        }
        const res = await pushPreviewAction.doPush({ amount: pushPrepaymentAmount });
        messageApi.success(
          res?.message ||
            t('app.kuaizhizao.salesOrder.pushPrepaymentSuccess', {
              code: res?.receipt_code || t('app.kuaizhizao.salesOrder.createdFallback'),
            }),
        );
      }
      if (pushPreviewData.target_type === 'shipment_notice') {
        messageApi.success(t('app.kuaizhizao.salesOrder.shipmentNoticeCreated'));
      } else if (pushPreviewData.target_type === 'demand_computation') {
        messageApi.success(t('app.kuaizhizao.salesOrder.demandComputationCreated'));
        invalidateMenuBadge();
      }
      pushPreviewAction.onSuccess();
      setPushPreviewOpen(false);
      setPushPreviewData(null);
      setPushPreviewAction(null);
      setWorkOrderSelectedItemIds([]);
      setWorkOrderPushQuantities({});
      setWorkOrderSelectedWorkCenters({});
      setWorkOrderPushMode('draft');
      setWorkOrderGranularity('grouped');
      setPushShipmentNoticeWarehouseOptions([]);
      setPushShipmentNoticeLineWh({});
      setPushReturnLineBatch({});
      setPushReturnLineSerial({});
    } catch (error: any) {
      messageApi.error(salesOrderCatchMessage(error, t('app.kuaizhizao.salesOrder.pushFailed')));
    } finally {
      setPushPreviewConfirming(false);
    }
  };

  /**
   * 处理下推到需求计算（含预览）
   */
  const handlePushToComputation = async (id: number, order?: SalesOrder | null) => {
    if (!order?.capabilities?.push_computation?.allowed) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(order?.capabilities?.push_computation?.reason, t) ||
          t('app.kuaizhizao.salesOrder.pushRequiresApproved'),
      );
      return;
    }
    showPushPreviewModal(
      'demand_computation',
      () => previewPushSalesOrderToComputation(id),
      (payload?: any) => pushSalesOrderToComputation(id, payload),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 处理下推到交付项目 */
  const handlePushToDeliveryProject = async (id: number) => {
    if (!deliveryProjectPerms.canCreate) {
      messageApi.warning(permDeniedTitle);
      return;
    }
    try {
      const preview = await deliveryProjectApi.previewPushFromSalesOrder(id) as {
        sales_order_code?: string;
        existing_project_code?: string | null;
      };
      if (preview.existing_project_code) {
        messageApi.warning(
          t('app.kuaizhizao.deliveryProject.alreadyExists', { code: preview.existing_project_code }),
        );
        return;
      }
      modalApi.confirm({
        title: t('app.kuaizhizao.deliveryProject.pushConfirmTitle'),
        content: t('app.kuaizhizao.deliveryProject.pushConfirmContent', {
          order: preview.sales_order_code ?? id,
        }),
        onOk: async () => {
          try {
            const project = await deliveryProjectApi.pushFromSalesOrder(id, {});
            messageApi.success(t('app.kuaizhizao.deliveryProject.pushSuccess'));
            navigate(`/apps/kuaizhizao/delivery-project/projects/${project.id}`);
          } catch (err: unknown) {
            messageApi.error(salesOrderCatchMessage(err, t('app.kuaizhizao.salesOrder.pushFailed')));
            throw err;
          }
        },
      });
    } catch (e: any) {
      messageApi.error(e?.message ?? t('common.operationFailed'));
    }
  };

  /** 处理下推到发货通知单 */
  const handlePushToShipmentNotice = async (id: number) => {
    if (!salesNodeEnabled.shipment_notice) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.nodeShipmentDisabled'));
      return;
    }
    showPushPreviewModal(
      'shipment_notice',
      () => previewPushSalesOrderToShipmentNotice(id),
      (payload?: any) => pushSalesOrderToShipmentNotice(id, payload),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 处理下推到销售发票 */
  const handlePushToInvoice = async (id: number) => {
    if (!salesNodeEnabled.invoice) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.nodeInvoiceDisabled'));
      return;
    }
    showPushPreviewModal(
      'sales_invoice',
      () => previewPushSalesOrderToInvoice(id),
      () => pushSalesOrderToInvoice(id),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 处理下推到预收收款单 */
  const handlePushToPrepayment = async (id: number, order?: SalesOrder | null) => {
    if (!order?.capabilities?.push_prepayment?.allowed) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(order?.capabilities?.push_prepayment?.reason, t) ||
          t('app.kuaizhizao.salesOrder.pushRequiresApproved'),
      );
      return;
    }
    showPushPreviewModal(
      'receipt',
      () => previewPushSalesOrderToPrepayment(id),
      (payload?: { amount?: number; bank_account_id?: number; notes?: string }) =>
        pushSalesOrderToPrepayment(id, payload),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 补签销售合同（预览） */
  const handleBackfillSalesContract = async (id: number) => {
    showPushPreviewModal(
      'sales_contract',
      () => previewBackfillSalesContract(id),
      () => salesContractApi.convertFromSalesOrder(id),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 处理下推到销售出库 */
  const handlePushToDelivery = async (id: number) => {
    showPushPreviewModal(
      'sales_delivery',
      () => previewPushSalesOrderToDelivery(id),
      (payload?: {
        delivery_quantities?: Record<number, number>;
        line_warehouses?: Record<number, number>;
        notes?: string;
      }) => pushSalesOrderToDelivery(id, payload),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 下推销售退货（预览） */
  const handlePushToSalesReturn = async (id: number) => {
    showPushPreviewModal(
      'sales_return',
      () => previewPushSalesOrderToSalesReturn(id),
      (payload?: {
        warehouse_id: number;
        warehouse_name?: string;
        return_quantities?: Record<number, number>;
        batch_numbers?: Record<number, string>;
        serial_numbers?: Record<number, string[]>;
      }) => pushSalesOrderToSalesReturn(id, payload!),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  const handlePushToSalesOrderChange = (id: number) => {
    navigate(
      `/apps/kuaizhizao/sales-management/sales-order-changes/new?source_order_id=${id}`,
    );
  };

  /** 直推工单（含预览） */
  const handlePushToWorkOrder = (id: number, order?: SalesOrder | null) => {
    if (!salesNodeEnabled.work_order) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.nodeWorkOrderDisabled'));
      return;
    }
    if (!order?.capabilities?.push_work_order?.allowed) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(order?.capabilities?.push_work_order?.reason, t) ||
          t('app.kuaizhizao.salesOrder.pushRequiresApproved'),
      );
      return;
    }
    showPushPreviewModal(
      'work_order',
      () => previewPushSalesOrderToWorkOrder(id),
      (payload) => pushSalesOrderToWorkOrder(id, payload),
      () => {
        refreshDrawerOrder(id);
        actionRef.current?.reload();
        invalidateStatistics();
      },
      id,
    );
  };

  /** 下推采购申请（外购件，含预览） */
  const handlePushToPurchaseRequisition = async (id: number, order?: SalesOrder | null) => {
    if (!purchaseRequisitionPerms.canCreate) {
      messageApi.warning(permDeniedTitle);
      return;
    }
    if (!order?.capabilities?.push_purchase_requisition?.allowed) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(order?.capabilities?.push_purchase_requisition?.reason, t) ||
          t('app.kuaizhizao.salesOrder.pushRequiresApproved'),
      );
      return;
    }
    showPushPreviewModal(
      'purchase_requisition',
      () => previewPushSalesOrderToPurchaseRequisition(id),
      (payload?: any) => pushSalesOrderToPurchaseRequisition(id, payload),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  /** 下推采购订单（外购件，含预览；若组织要求先申请则 capability 禁用） */
  const handlePushToPurchaseOrder = async (id: number, order?: SalesOrder | null) => {
    if (!purchaseOrderPerms.canCreate) {
      messageApi.warning(permDeniedTitle);
      return;
    }
    if (!order?.capabilities?.push_purchase_order?.allowed) {
      messageApi.warning(
        salesOrderCapabilityReasonMessage(order?.capabilities?.push_purchase_order?.reason, t) ||
          t('app.kuaizhizao.salesOrder.pushRequiresApproved'),
      );
      return;
    }
    showPushPreviewModal(
      'purchase_order',
      () => previewPushSalesOrderToPurchaseOrder(id),
      (payload?: any) => pushSalesOrderToPurchaseOrder(id, payload),
      () => refreshDrawerOrder(id),
      id,
    );
  };

  const mapPullQuotationRows = useCallback((rows: Quotation[]): PullQuotationCandidate[] => {
    return rows
      .filter((q) => q.id && q.quotation_code)
      .map((q) => ({
        id: Number(q.id),
        quotation_code: String(q.quotation_code),
        customer_name: q.customer_name || '',
        quotation_date: q.quotation_date || '',
        delivery_date: q.delivery_date || '',
        total_amount: q.total_amount != null ? Number(q.total_amount) : undefined,
        status: q.status || '',
        review_status: q.review_status || '',
        salesman_name: q.salesman_name || '',
        sales_order_id: q.sales_order_id ? Number(q.sales_order_id) : undefined,
        sales_order_code: q.sales_order_code || '',
        capabilities: q.capabilities,
      }));
  }, []);

  const pullFromQuotationScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromQuotationQuery = useUniPullQuery<QuotationSalesOrderPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullFromQuotationScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceQuotationIdRef.current = undefined;
      setPullSourceQuotationId(undefined);
      void listQuotations({ skip: 0, limit: 100 })
        .then((result) => {
          const rows: Quotation[] = Array.isArray(result) ? result : result.data || [];
          setPullSourceQuotationOptions(
            rows
              .filter((row) => row.id != null && row.quotation_code && quotationCapabilityAllowed(row, 'convert_to_order'))
              .map((row) => ({ value: Number(row.id), label: String(row.quotation_code) })),
          );
        })
        .catch(() => setPullSourceQuotationOptions([]));
    },
    isRowDisabled: (record) => !isPullOpenLineSelectable(record),
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await listQuotationSalesOrderPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          quotation_id: pullSourceQuotationIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: any) {
        messageApi.error(salesOrderCatchMessage(error, t('app.kuaizhizao.salesOrder.loadQuotationsFailed')));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (_keys, rows) => {
      const selected = rows.filter((row) => isPullOpenLineSelectable(row));
      if (!selected.length) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
        return;
      }
      const byQuotation = new Map<number, number[]>();
      for (const row of selected) {
        const qid = Number(row.quotation_id);
        const itemId = Number(row.id);
        if (qid > 0 && itemId > 0) {
          const bucket = byQuotation.get(qid) ?? [];
          bucket.push(itemId);
          byQuotation.set(qid, bucket);
        }
      }
      try {
        await handoffQuotationsToSalesOrderCreate(
          navigate,
          [...byQuotation.entries()].map(([quotationId, itemIds]) => ({
            quotationId,
            selectedItemIds: itemIds,
          })),
        );
        pullFromQuotationQuery.closeModal();
        messageApi.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pullFromQuotationAction.targetLabel,
          }),
        );
      } catch (error: any) {
        messageApi.error(
          salesOrderCatchMessage(
            error,
            t('app.kuaizhizao.salesOrder.pullCreateFailed', {
              source: pullFromQuotationAction.sourceLabel,
              target: pullFromQuotationAction.targetLabel,
            }),
          ),
        );
        throw error;
      }
    },
  });

  const mapPullSalesContractRows = useCallback((rows: SalesContract[]): PullSalesContractCandidate[] => {
    return rows
      .filter((row) => row.id && row.contract_code)
      .map((row) => ({
        id: Number(row.id),
        contract_code: String(row.contract_code),
        customer_name: row.customer_name || '',
        contract_date: row.contract_date || '',
        valid_to: row.valid_to || '',
        total_amount: row.total_amount != null ? Number(row.total_amount) : undefined,
        status: row.status || '',
        review_status: row.review_status || '',
        salesman_name: row.salesman_name || '',
        capabilities: row.capabilities,
      }));
  }, []);

  const pullFromSalesContractScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromSalesContractQuery = useUniPullQuery<SalesContractSalesOrderPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullFromSalesContractScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceContractIdRef.current = undefined;
      setPullSourceContractId(undefined);
      void salesContractApi
        .list({ skip: 0, limit: 100, pullable_only: true })
        .then((result) => {
          setPullSourceContractOptions(
            (result.items ?? [])
              .filter((row) => row.id != null && row.contract_code)
              .map((row) => ({ value: Number(row.id), label: String(row.contract_code) })),
          );
        })
        .catch(() => setPullSourceContractOptions([]));
    },
    isRowDisabled: (record) => !isPullOpenLineSelectable(record),
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await listSalesContractSalesOrderPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          contract_id: pullSourceContractIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: any) {
        messageApi.error(salesOrderCatchMessage(error, t('app.kuaizhizao.salesOrder.pullContract.loadFailed')));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (_keys, rows) => {
      const selected = rows.filter((row) => isPullOpenLineSelectable(row));
      if (!selected.length) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
        return;
      }
      const byContract = new Map<number, number[]>();
      for (const row of selected) {
        const cid = Number(row.contract_id);
        const itemId = Number(row.id);
        if (cid > 0 && itemId > 0) {
          const bucket = byContract.get(cid) ?? [];
          bucket.push(itemId);
          byContract.set(cid, bucket);
        }
      }
      try {
        await handoffSalesContractsToSalesOrderCreate(
          navigate,
          [...byContract.entries()].map(([contractId, itemIds]) => ({
            contractId,
            convertPayload: { selected_item_ids: itemIds },
          })),
        );
        messageApi.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pullFromSalesContractAction.targetLabel,
          }),
        );
        pullFromSalesContractQuery.closeModal();
      } catch (error: any) {
        messageApi.error(
          salesOrderCatchMessage(
            error,
            t('app.kuaizhizao.salesOrder.pullCreateFailed', {
              source: pullFromSalesContractAction.sourceLabel,
              target: pullFromSalesContractAction.targetLabel,
            }),
          ),
        );
        throw error;
      }
    },
  });

  const mapPullSalesReviewRows = useCallback((rows: SalesReviewListItem[]): PullSalesReviewCandidate[] => {
    return rows
      .filter((row) => row.id && row.review_code)
      .map((row) => ({
        id: Number(row.id),
        review_code: String(row.review_code),
        customer_name: row.customer_name || '',
        project_name: row.project_name || '',
        status: row.status || '',
        delivery_date: row.delivery_date || '',
        total_amount: row.total_amount != null ? Number(row.total_amount) : undefined,
        sales_order_code: row.sales_order_code || '',
      }));
  }, []);

  const pullFromSalesReviewScopeOptions = useMemo(
    () => [
      { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
      { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
    ],
    [t],
  );

  const pullFromSalesReviewQuery = useUniPullQuery<SalesReviewSalesOrderPullLine>({
    rowKey: 'id',
    selectionType: 'checkbox',
    scopeOptions: pullFromSalesReviewScopeOptions,
    defaultScope: 'pullable',
    onOpen: () => {
      pullSourceReviewIdRef.current = undefined;
      setPullSourceReviewId(undefined);
      void salesReviewApi
        .list({ skip: 0, limit: 100, pullable_only: true })
        .then((result) => {
          setPullSourceReviewOptions(
            (result.items ?? [])
              .filter((row) => row.id != null && row.review_code && row.status === 'passed' && !row.sales_order_code)
              .map((row) => ({ value: Number(row.id), label: String(row.review_code) })),
          );
        })
        .catch(() => setPullSourceReviewOptions([]));
    },
    isRowDisabled: (record) => !isPullOpenLineSelectable(record),
    loadData: async ({ keyword, page, pageSize, scope }) => {
      try {
        const listRes = await listSalesReviewSalesOrderPullLines({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          keyword: keyword.trim() || undefined,
          sales_review_id: pullSourceReviewIdRef.current,
          pullable_only: isPullableScope(scope),
        });
        return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
      } catch (error: any) {
        messageApi.error(salesOrderCatchMessage(error, t('app.kuaizhizao.salesReview.loadFailed')));
        return { data: [], total: 0 };
      }
    },
    onConfirm: async (_keys, rows) => {
      const selected = rows.filter((row) => isPullOpenLineSelectable(row));
      if (!selected.length) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.selectAtLeastOneLine'));
        return;
      }
      const reviewIds = new Set(selected.map((row) => Number(row.sales_review_id)).filter((id) => id > 0));
      if (reviewIds.size !== 1) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.selectSalesReviewFirst', { defaultValue: '请每次仅从一张订单评审选取明细' }));
        return;
      }
      const reviewId = [...reviewIds][0];
      try {
        await handoffSalesReviewToSalesOrderCreate(navigate, reviewId);
        messageApi.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pullFromSalesReviewAction.targetLabel,
          }),
        );
        pullFromSalesReviewQuery.closeModal();
      } catch (error: any) {
        messageApi.error(
          salesOrderCatchMessage(
            error,
            t('app.kuaizhizao.salesOrder.pullCreateFailed', {
              source: pullFromSalesReviewAction.sourceLabel,
              target: pullFromSalesReviewAction.targetLabel,
            }),
          ),
        );
        throw error;
      }
    },
  });

  const pullQuotationColumns = useMemo(
    () => [
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'document_date',
        width: 112,
        render: (_: unknown, record: QuotationSalesOrderPullLine) =>
          renderPullQueryOptionalDate(
            record.document_date || record.quotation_date,
            (s) => formatBusinessDateOnly(s),
          ),
      },
      buildPullQueryPartnerDocumentColumn<QuotationSalesOrderPullLine>(t, {
        titleKey: 'app.kuaizhizao.quotation.colQuotationCode',
        codeDataIndex: 'quotation_code',
        partnerField: 'customer_name',
      }),
      buildPullQueryMaterialIdentityColumn<QuotationSalesOrderPullLine>(t),
      ...buildDefaultPullOpenLineQtyColumns(t, {
        keys: {
          suggested: 'app.kuaizhizao.quotation.colQuoteQuantity',
          pushed: 'app.kuaizhizao.purchaseOrder.pull.col.convertedQty',
        },
        includeRemaining: false,
        widths: { suggested: 112, pushed: 112 },
      }),
      {
        title: t('app.kuaizhizao.quotation.form.validUntil'),
        dataIndex: 'valid_until',
        width: 112,
        render: (v: string | null | undefined) =>
          renderPullQueryOptionalDate(v, (s) => formatBusinessDateOnly(s)),
      },
      {
        title: t('app.kuaizhizao.purchaseOrder.form.lineNotes'),
        dataIndex: 'line_notes',
        width: 160,
        ellipsis: true,
        render: (v: string | null | undefined) => renderPullQueryOptionalText(v),
      },
    ],
    [t],
  );

  const pullSalesContractColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.salesContract.contractCode'),
        dataIndex: 'contract_code',
        width: 168,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.salesOrder.materialName'),
        dataIndex: 'material_name',
        ellipsis: true,
        render: (_: unknown, record: SalesContractSalesOrderPullLine) => (
          <MaterialStackedCell
            material_name={record.material_name}
            material_code={record.material_code}
            material_spec={record.material_spec}
          />
        ),
      },
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'document_date',
        width: 112,
        render: (_: unknown, record: SalesContractSalesOrderPullLine) =>
          renderPullQueryOptionalDate(
            record.document_date || record.contract_date,
            (s) => formatBusinessDateOnly(s),
          ),
      },
      ...buildDefaultPullOpenLineQtyColumns(t, {
        includeRemaining: true,
        widths: { suggested: 100, pushed: 100, remaining: 100 },
      }),
      {
        title: t('app.kuaizhizao.purchaseRequisition.pull.convertStatus'),
        key: 'convert_status',
        width: 100,
        align: 'center' as const,
        render: (_: unknown, record: SalesContractSalesOrderPullLine) =>
          renderPullCapabilityTag(
            isPullOpenLineSelectable(record),
            t('app.kuaizhizao.salesOrder.canCreate'),
            t('app.kuaizhizao.salesOrder.pullContract.notAllowed'),
          ),
      },
    ],
    [t],
  );

  const pullSalesReviewColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.salesReview.colReviewCode'),
        dataIndex: 'review_code',
        width: 168,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.salesOrder.materialName'),
        dataIndex: 'material_name',
        ellipsis: true,
        render: (_: unknown, record: SalesReviewSalesOrderPullLine) => (
          <MaterialStackedCell
            material_name={record.material_name}
            material_code={record.material_code}
            material_spec={record.material_spec}
          />
        ),
      },
      {
        title: t('components.uniPullQuery.documentDateColumn'),
        dataIndex: 'document_date',
        width: 112,
        render: (_: unknown, record: SalesReviewSalesOrderPullLine) =>
          renderPullQueryOptionalDate(
            record.document_date || record.delivery_date,
            (s) => formatBusinessDateOnly(s),
          ),
      },
      ...buildDefaultPullOpenLineQtyColumns(t, {
        includeRemaining: false,
        widths: { suggested: 112 },
      }),
      {
        title: t('app.kuaizhizao.purchaseRequisition.pull.convertStatus'),
        key: 'convert_status',
        width: 100,
        align: 'center' as const,
        render: (_: unknown, record: SalesReviewSalesOrderPullLine) =>
          renderPullCapabilityTag(
            isPullOpenLineSelectable(record),
            t('app.kuaizhizao.salesOrder.canCreate'),
            t('app.kuaizhizao.salesOrder.pullSalesReviewNotAllowed'),
          ),
      },
    ],
    [t],
  );

  /** 打开“从报价单创建销售订单”弹窗 */
  const handlePullFromQuotation = () => {
    pullFromQuotationQuery.openModal();
  };

  const handlePullFromSalesContract = () => {
    pullFromSalesContractQuery.openModal();
  };

  const handlePullFromSalesReview = () => {
    pullFromSalesReviewQuery.openModal();
  };

  /** 打开提醒弹窗 */
  const handleOpenReminder = () => {
    reminderForm.resetFields();
    setReminderModalOpen(true);
  };


  /** 提交提醒 */
  const handleReminderSubmit = async () => {
    if (!currentSalesOrder?.id) return;
    try {
      const values = await reminderForm.validateFields();
      setReminderSubmitting(true);
      await createSalesOrderReminder(currentSalesOrder.id, {
        recipient_user_uuid: values.recipient_user_uuid,
        action_type: values.action_type,
        remarks: values.remarks,
      });
      messageApi.success(t('app.kuaizhizao.salesOrder.reminderSent'));
      setReminderModalOpen(false);
    } catch (error: any) {
      if (error?.errorFields) return;
      messageApi.error(salesOrderCatchMessage(error, t('app.kuaizhizao.salesOrder.sendFailed')));
    } finally {
      setReminderSubmitting(false);
    }
  };

  /**
   * 处理撤回需求计算
   * 仅当需求计算尚未下推工单/采购单等下游单据时允许撤回
   */
  const handleWithdrawFromComputation = async (id: number) => {
    modalApi.confirm({
      title: t('app.kuaizhizao.salesOrder.withdrawTitle'),
      content: t('app.kuaizhizao.salesOrder.withdrawConfirm'),
      zIndex: elevatedModalZIndex,
      onOk: async () => {
        try {
          await withdrawSalesOrderFromComputation(id);
          messageApi.success(t('app.kuaizhizao.salesOrder.withdrawSuccess'));
          refreshDrawerOrder(id);
        } catch (error: any) {
          messageApi.error(salesOrderCatchMessage(error, t('app.kuaizhizao.salesOrder.withdrawFailed')));
        }
      },
    });
  };

  /** 刷新抽屉内订单数据并刷新列表 */
  const refreshDrawerOrder = async (id?: number) => {
    const targetId = id ?? currentSalesOrder?.id;
    if (targetId) {
      try {
        const [res] = await Promise.all([
          getSalesOrder(targetId, true, false),
          loadSalesOrderFieldValuesForDetail(targetId),
        ]);
        setCurrentSalesOrder(res);
        setTrackingRefreshKey((k) => k + 1);
      } catch {
        // 忽略
      }
    }
    actionRef.current?.reload();
  };

  /**
   * 处理批量导入（表头 + 产品明细；同订单编号或多行客户+日期合并为一单）
   */
  const handleImport = async (data: any[][]) => {
    if (!data || data.length < 2) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.importDataEmpty'));
      return;
    }
    const rows = (data.slice(2) as any[][]).filter((row) =>
      row?.some((c) => c != null && String(c).trim() !== ''),
    );
    if (rows.length === 0) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.noValidRows'));
      return;
    }

    try {
      let customersForImport = customers;
      if (customersForImport.length < 1) {
        const loadedCustomers = await loadCustomerFormReferenceList(KUAIZHIZAO_DOC_HOST.salesOrder);
        if (loadedCustomers.length) {
          setCustomers(loadedCustomers);
          customersForImport = loadedCustomers;
        }
      }

      const { resolveFactoryImportHeaderIndexMap } = await import(
        '../../../../../utils/spreadsheetImportTemplate'
      );
      const headers = (data[0] || []).map((h: unknown) => String(h || '').trim());
      const matColIdx =
        resolveFactoryImportHeaderIndexMap(headers, salesOrderListImportTemplate.importHeaderMap)
          .material ?? -1;
      const importCodes = rows
        .map((row) =>
          matColIdx >= 0 ? normalizeImportMaterialCode(row[matColIdx]) : '',
        )
        .filter(Boolean);

      // 导入禁止依赖页面内存缓存（常只有几十条）；先拉引用清单，再按缺码精确查 API
      const loaded = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.salesOrder);
      if (loaded.length) {
        mergeMaterialsCache(loaded);
      }
      const materialsForImport = await resolveMaterialsByCodesForImport(
        importCodes,
        loaded.length ? loaded : materialsRef.current,
      );
      if (materialsForImport.length) {
        mergeMaterialsCache(materialsForImport);
      }

      const { errors, items: toImport } = parseSalesOrderListImport(data, {
        t,
        importHeaderMap: salesOrderListImportTemplate.importHeaderMap,
        customers: customersForImport,
        materials: materialsForImport,
        parseDict: salesOrderImportDictBag.parseDict,
        parseShippingMethod: salesOrderImportDictBag.parseShippingMethod,
      });

      if (errors.length > 0) {
        const errorMessages = errors
          .slice(0, 20)
          .map((err) =>
            t('app.kuaizhizao.salesOrder.importRowError', {
              row: err.row,
              error: err.message,
            }),
          )
          .join('\n');
        modalApi.warning({
          title: t('app.kuaizhizao.quotation.validationFailed'),
          content: <pre style={{ whiteSpace: 'pre-wrap' }}>{errorMessages}</pre>,
          width: 600,
          zIndex: elevatedModalZIndex,
        });
        return;
      }

      if (toImport.length === 0) {
        messageApi.warning(t('app.kuaizhizao.salesOrder.noValidRows'));
        return;
      }

      const result = await importInChunksViaPerItemCreate({
        items: toImport,
        createOne: async (order, _index) => createSalesOrder(order),
        title: t('app.kuaizhizao.salesOrder.listImport.importing'),
        chunkSize: 100,
        concurrency: 4,
        showResultModal: false,
      });

      const successCount = result.successCount;
      const failureCount = result.failureCount;
      const createErrors = result.errors;

      if (failureCount === 0) {
        messageApi.success(t('app.kuaizhizao.salesOrder.importSuccess', { count: successCount }));
        invalidateMenuBadge();
        invalidateStatistics();
        actionRef.current?.reload();
      } else {
        messageApi.warning(
          t('app.kuaizhizao.salesOrder.importPartialSuccess', {
            success: successCount,
            failed: failureCount,
          }),
        );
        if (createErrors.length > 0) {
          const errorMessages = createErrors
            .slice(0, 10)
            .map((err) =>
              t('app.kuaizhizao.salesOrder.importRowError', {
                row: err.row,
                error: err.error,
              }),
            )
            .join('\n');
          modalApi.error({
            title: t('app.kuaizhizao.salesOrder.importErrorDetail'),
            content: <pre style={{ whiteSpace: 'pre-wrap' }}>{errorMessages}</pre>,
            width: 600,
            zIndex: elevatedModalZIndex,
          });
        }
        invalidateMenuBadge();
        invalidateStatistics();
        actionRef.current?.reload();
      }
    } catch (error: any) {
      messageApi.error(error.message || t('app.kuaizhizao.salesOrder.batchImportFailed'));
    }
  };

  const handleItemImport = async (data: any[][]) => {
    const priceTypeForm = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
    // 假设数据从第3行开始（0:表头, 1:示例）
    const rows = data.slice(2);
    const importCodes = rows
      .map((row) => normalizeImportMaterialCode(row[0]))
      .filter(Boolean);
    const loaded = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.salesOrder);
    if (loaded.length) {
      mergeMaterialsCache(loaded);
    }
    const materialList = await resolveMaterialsByCodesForImport(
      importCodes,
      loaded.length ? loaded : materialsRef.current,
    );
    if (materialList.length) {
      mergeMaterialsCache(materialList);
    }
    const newItems = rows
      .map((row) => {
        const materialCode = normalizeImportMaterialCode(row[0]);
        const spec = String(row[1] || '').trim();
        const unitRaw = String(row[2] || '').trim();
        const unit = materialUnitImport.parse(unitRaw) || unitRaw;
        const quantity = parseFloat(row[3]) || 0;
        const price = parseFloat(row[4]) || 0;
        const deliveryDate = row[5];

        if (!materialCode) return null;

        const material = findMaterialByImportCode(materialList, materialCode);
        const taxR = Number((material as any)?.defaults?.defaultTaxRate ?? (material as any)?.defaults?.default_tax_rate) || 0;
        let unitPrice =
          price ||
          Number(
            (material as any)?.defaults?.defaultSalePrice ??
              (material as any)?.defaults?.default_sale_price ??
              (material as any)?.defaultSalePrice ??
              (material as any)?.default_sale_price,
          ) ||
          0;
        if (priceTypeForm === 'tax_inclusive' && unitPrice > 0) {
          unitPrice = convertUnitPriceByPriceType(unitPrice, taxR, 'tax_exclusive', 'tax_inclusive');
          unitPrice = quantizeNumericByPlaces(unitPrice, priceDecimals);
        }

        return {
          material_id: material?.id,
          material_code: material?.mainCode || material?.code || materialCode,
          material_name: material?.name || '',
          material_spec: material?.specification ?? '',
          material_unit: material?.baseUnit || unit,
          required_quantity: quantity,
          unit_price: unitPrice,
          delivery_date: deliveryDate ? coerceFormDate(deliveryDate) ?? undefined : undefined,
          tax_rate: taxR,
          item_amount: recalcDocumentStoredLineAmount(
            { qty: quantity, unit_price: unitPrice, tax_rate: taxR },
            priceTypeForm,
          ),
        };
      })
      .filter((it): it is NonNullable<typeof it> => it !== null && (it.material_id !== undefined || it.material_code !== ''));

    if (newItems.length === 0) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.noValidData'));
      return;
    }

    const currentItems = normalizeFormListItems<any>(formRef.current?.getFieldValue('items'));
    formRef.current?.setFieldsValue({
      items: [...currentItems, ...newItems],
    });
    messageApi.success(t('app.kuaizhizao.salesOrder.importSuccessItems', { count: newItems.length }));
  };

  /** 属性变更后按价格本重算行单价 */
  const refreshOrderLinePriceByVariant = React.useCallback(
    async (index: number, attrs?: Record<string, unknown>) => {
      const customerId = formRef.current?.getFieldValue('customer_id');
      const materialId = formRef.current?.getFieldValue(['items', index, 'material_id']);
      if (materialId != null) {
        await ensureMaterialsByIds([Number(materialId)]);
      }
      const material = materialsRef.current.find((m) => m.id === Number(materialId));
      const orderDate = formRef.current?.getFieldValue('order_date');
      const asOf = orderDate != null ? (dayjs.isDayjs(orderDate) ? orderDate : dayjs(orderDate)) : dayjs();
      const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
      const full = material
        ? await resolveMaterialForPricing(material, materialsRef.current)
        : undefined;
      const qty = Number(formRef.current?.getFieldValue(['items', index, 'required_quantity'])) || 0;
      const { unitPrice, taxRate, inflateTaxRate, fromPartnerPriceBook } = await resolveOrderLineSalePrice(
        customerId ? Number(customerId) : undefined,
        materialId ? Number(materialId) : undefined,
        attrs,
        full,
        asOf,
        qty > 0 ? qty : undefined,
      );
      const up = formUnitPriceFromExclusiveBook(
        unitPrice,
        pt,
        inflateTaxRate,
        taxRate,
        fromPartnerPriceBook,
      );
      const items = [...normalizeFormListItems<any>(formRef.current?.getFieldValue('items'))];
      if (items[index]) {
        const nextRow = {
          ...items[index],
          unit_price: up,
          tax_rate: taxRate,
          variant_attributes: attrs ?? items[index].variant_attributes,
        };
        items[index] = {
          ...nextRow,
          item_amount: recalcDocumentStoredLineAmount(
            {
              qty: nextRow.required_quantity,
              unit_price: nextRow.unit_price,
              tax_rate: nextRow.tax_rate,
              is_gift: nextRow.is_gift,
            },
            pt,
          ),
        };
        formRef.current?.setFieldsValue({ items });
      }
    },
    [ensureMaterialsByIds],
  );

  /** 从产品多选面板批量追加明细行（与「添加明细」默认字段一致，数量默认为 1） */
  const appendOrderItemsFromMaterials = React.useCallback(
    async (selected: Material[]) => {
      mergeMaterialsCache(selected);
      const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
      const customerId = formRef.current?.getFieldValue('customer_id');
      const orderDate = formRef.current?.getFieldValue('order_date');
      const asOf = orderDate != null ? (dayjs.isDayjs(orderDate) ? orderDate : dayjs(orderDate)) : dayjs();

      const priced = await resolveSalesDocumentMaterialLinesPricing(selected, {
        customerId: customerId ? Number(customerId) : undefined,
        asOf,
        priceType: pt,
        materialList: materialsRef.current,
      });

      const rowFromMaterial = (m: Material, pricing: (typeof priced)[number]) => {
        const mainCode = m.mainCode ?? m.code ?? '';
        const st = m.sourceType ?? (m as any).source_type;
        const snap = pricing.material as Material;
        return {
          material_id: m.id,
          material_code: mainCode,
          material_name: m.name ?? '',
          material_spec: pricing.material_spec ?? snap.specification ?? m.specification ?? '',
          material_model: pricing.material_model ?? snap.model ?? m.model ?? '',
          partner_material_code: pricing.partner_material_code ?? '',
          partner_material_name: pricing.partner_material_name ?? '',
          material_unit: m.baseUnit ?? '',
          required_quantity: 1,
          delivery_date: coerceFormDate(formRef.current?.getFieldValue('delivery_date')) ?? undefined,
          unit_price: pricing.unitPrice,
          tax_rate: pricing.taxRate,
          item_amount: recalcDocumentStoredLineAmount(
            { qty: 1, unit_price: pricing.unitPrice, tax_rate: pricing.taxRate },
            pt,
          ),
          variant_attributes: undefined,
          _sourceType: st,
          _masterMaterialUuid: m.uuid,
        };
      };
      const isEmptyItemRow = (row: any) => {
        if (row == null) return true;
        if (row.material_id != null && row.material_id !== '') return false;
        const code = row.material_code;
        return code == null || String(code).trim() === '';
      };
      const queue = selected.map((m, i) => rowFromMaterial(m, priced[i]));
      const items = [...normalizeFormListItems<any>(formRef.current?.getFieldValue('items'))].map((row: any) => ({ ...row }));
      for (let i = 0; i < items.length && queue.length > 0; i++) {
        if (isEmptyItemRow(items[i])) {
          items[i] = queue.shift()!;
        }
      }
      while (queue.length > 0) {
        items.push(queue.shift()!);
      }
      formRef.current?.setFieldsValue({ items });
      messageApi.success(t('app.kuaizhizao.salesOrder.materialPickerAdded', { count: selected.length }));
    },
    [messageApi, t, mergeMaterialsCache],
  );

  const appendEmptyOrderItem = React.useCallback(() => {
    const headerDelivery = coerceFormDate(formRef.current?.getFieldValue('delivery_date')) ?? undefined;
    const items = [...normalizeFormListItems<any>(formRef.current?.getFieldValue('items'))];
    items.push({
      material_id: undefined,
      material_code: '',
      material_name: '',
      material_spec: '',
      material_unit: '',
      required_quantity: 0,
      delivery_date: headerDelivery,
      unit_price: 0,
      tax_rate: 0,
      variant_attributes: '',
    });
    formRef.current?.setFieldsValue({ items });
  }, []);

  const selectedOrderForToolbar = useMemo(() => {
    if (selectedRowKeys.length !== 1) return null;
    const orderId = resolveOrderIdByRowKey(selectedRowKeys[0]);
    if (!orderId) return null;
    return tableOrders.find((row) => Number(row.id) === Number(orderId)) ?? null;
  }, [selectedRowKeys, resolveOrderIdByRowKey, tableOrders]);

  const handleTableDataChange = useCallback((data: SalesOrder[]) => {
    if (dataViewModeRef.current !== 'order') return;
    setTableOrders(data);
  }, []);

  /** 明细视图扁平行不含完整 capabilities；列表请求时始终缓存订单级数据供批量操作 */
  const cacheListOrdersForBatch = useCallback((orders: SalesOrder[]) => {
    setTableOrders(orders);
  }, []);

  const selectedOrdersForBatch = useMemo(
    () => resolveSelectedOrders(selectedRowKeys),
    [resolveSelectedOrders, selectedRowKeys],
  );

  const salesOrderBatchExtraMenuItems = useMemo<UniBatchMenuItem[]>(
    () => {
      const items: UniBatchMenuItem[] = [];
      if (salesContractPerms.canUpdate) {
        items.push({
          key: 'terms-manage',
          label: t('app.kuaizhizao.salesContract.terms.manageBtn'),
          icon: <FileTextOutlined />,
          allowWhenNoSelection: true,
          onClick: () => {
            setTermsManageOpen(true);
          },
        });
      }
      items.push({
        key: 'sales-order-add-follow-up',
        label: t('components.uniAction.addFollowUpFromDocument'),
        icon: <CommentOutlined />,
        disabled: selectedRowKeys.length !== 1,
        onClick: () => {
          if (selectedOrderForToolbar) {
            openFollowUpFromSalesOrder(selectedOrderForToolbar);
          }
        },
      });
      items.push({
        key: 'sales-order-more-divider',
        label: '—',
        disabled: true,
        onClick: () => {},
      });
      items.push({
        key: 'sales-order-batch-close',
        label: t('app.kuaizhizao.salesOrder.batchClose'),
        icon: <StopOutlined />,
        disabled: !salesOrderBatchCloseAllowed(selectedOrdersForBatch, salesOrderPerms.canUpdate),
        requireConfirm: true,
        confirmTitle: t('app.kuaizhizao.salesOrder.batchCloseConfirmTitle'),
        confirmDescription: () =>
          t('app.kuaizhizao.salesOrder.batchCloseConfirmDescription', {
            count: selectedOrdersForBatch.filter((o) => o.capabilities?.close?.allowed === true)
              .length,
          }),
        onClick: async (_keys) => {
          const eligible = selectedOrdersForBatch.filter(
            (o) =>
              o.id != null &&
              Number(o.id) > 0 &&
              salesOrderPerms.canUpdate &&
              o.capabilities?.close?.allowed === true,
          );
          const orderIds = [...new Set(eligible.map((o) => Number(o.id)))];
          if (orderIds.length === 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.batchCloseNotAllowed'));
            return;
          }
          try {
            const res = await bulkCloseSalesOrders(orderIds);
            const success = res.success_count ?? 0;
            const failed = res.failed_count ?? 0;
            if (failed === 0 && success > 0) {
              messageApi.success(t('components.uniBatch.capability.success', { count: success }));
            } else if (success > 0 || failed > 0) {
              const reason = res.failed_items?.[0]?.reason;
              messageApi.warning(
                reason
                  ? t('components.uniBatch.capability.partialWithReason', {
                      success,
                      failed,
                      reason,
                    })
                  : t('components.uniBatch.capability.partial', { success, failed }),
              );
            }
            handleBulkCapabilityBatchSuccess();
          } catch (e: unknown) {
            const err = e as { message?: string };
            messageApi.error(err?.message || t('components.uniBatch.capability.failed'));
          }
        },
      });
      items.push({
        key: 'sales-order-batch-reopen',
        label: t('app.kuaizhizao.salesOrder.batchReopen'),
        icon: <RollbackOutlined />,
        disabled: !salesOrderBatchReopenAllowed(selectedOrdersForBatch, salesOrderPerms.canUpdate),
        requireConfirm: true,
        confirmTitle: t('app.kuaizhizao.salesOrder.batchReopenConfirmTitle'),
        confirmDescription: () =>
          t('app.kuaizhizao.salesOrder.batchReopenConfirmDescription', {
            count: selectedOrdersForBatch.filter((o) => o.capabilities?.reopen?.allowed === true)
              .length,
          }),
        onClick: async (_keys) => {
          const eligible = selectedOrdersForBatch.filter(
            (o) =>
              o.id != null &&
              Number(o.id) > 0 &&
              salesOrderPerms.canUpdate &&
              o.capabilities?.reopen?.allowed === true,
          );
          const orderIds = [...new Set(eligible.map((o) => Number(o.id)))];
          if (orderIds.length === 0) {
            messageApi.warning(t('app.kuaizhizao.salesOrder.batchReopenNotAllowed'));
            return;
          }
          try {
            const res = await bulkReopenSalesOrders(orderIds);
            const success = res.success_count ?? 0;
            const failed = res.failed_count ?? 0;
            if (failed === 0 && success > 0) {
              messageApi.success(t('components.uniBatch.capability.success', { count: success }));
            } else if (success > 0 || failed > 0) {
              const reason = res.failed_items?.[0]?.reason;
              messageApi.warning(
                reason
                  ? t('components.uniBatch.capability.partialWithReason', {
                      success,
                      failed,
                      reason,
                    })
                  : t('components.uniBatch.capability.partial', { success, failed }),
              );
            }
            handleBulkCapabilityBatchSuccess();
          } catch (e: unknown) {
            const err = e as { message?: string };
            messageApi.error(err?.message || t('components.uniBatch.capability.failed'));
          }
        },
      });
      return items;
    },
    [
      handleBulkCapabilityBatchSuccess,
      messageApi,
      openFollowUpFromSalesOrder,
      salesContractPerms.canUpdate,
      salesOrderPerms.canUpdate,
      selectedOrderForToolbar,
      selectedOrdersForBatch,
      selectedRowKeys.length,
      t,
    ],
  );

  const buildToolbarPushMenuItems = useCallback((record: SalesOrder) => {
    const resolvePushReason = (
      cap: { allowed?: boolean; reason?: string | null } | undefined,
      permGate: { disabled: boolean; title?: string },
      nodeDisabled?: string,
    ): string | undefined => {
      if (permGate.disabled) return permGate.title ?? permDeniedTitle;
      if (!cap?.allowed) return salesOrderCapabilityReasonMessage(cap?.reason, t);
      if (nodeDisabled) return nodeDisabled;
      return undefined;
    };

    const computationDisabledReason = resolvePushReason(
      record.capabilities?.push_computation,
      { disabled: !salesOrderPerms.canUpdate, title: permDeniedTitle },
      !salesNodeEnabled.demand_computation ? t('app.kuaizhizao.salesOrder.nodeComputationDisabled') : undefined,
    );
    const workOrderDisabledReason = resolvePushReason(
      record.capabilities?.push_work_order,
      { disabled: !salesOrderPerms.canCreate, title: permDeniedTitle },
      !salesNodeEnabled.work_order ? t('app.kuaizhizao.salesOrder.nodeWorkOrderDisabled') : undefined,
    );
    const purchaseRequisitionDisabledReason = resolvePushReason(
      record.capabilities?.push_purchase_requisition,
      { disabled: !purchaseRequisitionPerms.canCreate, title: permDeniedTitle },
    );
    const purchaseOrderDisabledReason = resolvePushReason(
      record.capabilities?.push_purchase_order,
      { disabled: !purchaseOrderPerms.canCreate, title: permDeniedTitle },
    );
    const invoiceDisabledReason = resolvePushReason(
      record.capabilities?.push_invoice,
      { disabled: !salesOrderPerms.canUpdate, title: permDeniedTitle },
      !salesNodeEnabled.invoice ? t('app.kuaizhizao.salesOrder.nodeInvoiceDisabled') : undefined,
    );
    const prepaymentDisabledReason = resolvePushReason(
      record.capabilities?.push_prepayment,
      { disabled: !salesOrderPerms.canUpdate, title: permDeniedTitle },
    );
    const shipmentDisabledReason = resolvePushReason(
      record.capabilities?.push_shipment_notice,
      { disabled: !salesOrderPerms.canUpdate, title: permDeniedTitle },
      !salesNodeEnabled.shipment_notice ? t('app.kuaizhizao.salesOrder.nodeShipmentDisabled') : undefined,
    );
    const deliveryDisabledReason = resolvePushReason(
      record.capabilities?.push_sales_delivery,
      { disabled: !salesOrderPerms.canUpdate, title: permDeniedTitle },
      !salesNodeEnabled.shipment_notice ? t('app.kuaizhizao.salesOrder.nodeDeliveryDisabled') : undefined,
    );
    const canPushComputation = !computationDisabledReason;
    const canPushWorkOrder = !workOrderDisabledReason;
    const canPushPurchaseRequisition = !purchaseRequisitionDisabledReason;
    const canPushPurchaseOrder = !purchaseOrderDisabledReason;
    const canPushShipment = !shipmentDisabledReason;
    const canPushDelivery = !deliveryDisabledReason;
    const canPushInvoice = !invoiceDisabledReason;
    const canPushPrepayment = !prepaymentDisabledReason;
    const salesReturnDisabledReason = resolvePushReason(
      record.capabilities?.push_sales_return,
      { disabled: !salesOrderPerms.canUpdate, title: permDeniedTitle },
    );
    const canPushSalesReturn = !salesReturnDisabledReason;
    const deliveryProjectDisabledReason = resolvePushReason(
      record.capabilities?.push_delivery_project,
      { disabled: !deliveryProjectPerms.canCreate, title: permDeniedTitle },
    );
    const canPushDeliveryProject = !deliveryProjectDisabledReason;
    const withdrawComputationDisabledReason = !salesOrderPerms.canUpdate
      ? permDeniedTitle
      : !record.capabilities?.withdraw_computation?.allowed
      ? salesOrderCapabilityReasonMessage(record.capabilities?.withdraw_computation?.reason, t)
      : undefined;
    const canWithdrawComputation = !withdrawComputationDisabledReason;
    const backfillContractDisabledReason = resolvePushReason(
      record.capabilities?.backfill_sales_contract,
      { disabled: !salesContractPerms.canCreate, title: permDeniedTitle },
    );
    const canBackfillContract = !backfillContractDisabledReason;

    return buildUniPushMenuItems([
      {
        key: 'computation',
        label: pushToDemandComputationAction.label,
        disabled: !!computationDisabledReason,
        title: computationDisabledReason,
        onClick: () => canPushComputation && handlePushToComputation(record.id!, record),
      },
      {
        key: 'workorder',
        label: pushToWorkOrderAction.label,
        disabled: !!workOrderDisabledReason,
        title: workOrderDisabledReason,
        onClick: () => canPushWorkOrder && handlePushToWorkOrder(record.id!, record),
      },
      {
        key: 'purchase-requisition',
        label: pushToPurchaseRequisitionAction.label,
        disabled: !!purchaseRequisitionDisabledReason,
        title: purchaseRequisitionDisabledReason,
        onClick: () => canPushPurchaseRequisition && handlePushToPurchaseRequisition(record.id!, record),
      },
      {
        key: 'purchase-order',
        label: pushToPurchaseOrderAction.label,
        disabled: !!purchaseOrderDisabledReason,
        title: purchaseOrderDisabledReason,
        onClick: () => canPushPurchaseOrder && handlePushToPurchaseOrder(record.id!, record),
      },
      {
        key: 'delivery-project',
        label: t('app.kuaizhizao.deliveryProject.pushFromSalesOrder'),
        disabled: !!deliveryProjectDisabledReason,
        title: deliveryProjectDisabledReason,
        onClick: () => canPushDeliveryProject && handlePushToDeliveryProject(record.id!),
      },
      { type: 'divider' as const },
      {
        key: 'invoice',
        label: pushToSalesInvoiceAction.label,
        disabled: !!invoiceDisabledReason,
        title: invoiceDisabledReason,
        onClick: () => canPushInvoice && handlePushToInvoice(record.id!),
      },
      {
        key: 'prepayment',
        label: pushToPrepaymentAction.label,
        disabled: !!prepaymentDisabledReason,
        title: prepaymentDisabledReason,
        onClick: () => canPushPrepayment && handlePushToPrepayment(record.id!, record),
      },
      {
        key: 'shipment',
        label: pushToShipmentNoticeAction.label,
        disabled: !!shipmentDisabledReason,
        title: shipmentDisabledReason,
        onClick: () => canPushShipment && handlePushToShipmentNotice(record.id!),
      },
      {
        key: 'delivery',
        label: pushToSalesDeliveryAction.label,
        disabled: !!deliveryDisabledReason,
        title: deliveryDisabledReason,
        onClick: () => canPushDelivery && handlePushToDelivery(record.id!),
      },
      {
        key: 'sales-return',
        label: pushToSalesReturnAction.label,
        disabled: !!salesReturnDisabledReason,
        title: salesReturnDisabledReason,
        onClick: () => canPushSalesReturn && handlePushToSalesReturn(record.id!),
      },
      {
        key: 'sales-order-change',
        label: pushToSalesOrderChangeAction.label,
        disabled: !salesOrderPerms.canUpdate,
        title: !salesOrderPerms.canUpdate ? permDeniedTitle : undefined,
        onClick: () => salesOrderPerms.canUpdate && handlePushToSalesOrderChange(record.id!),
      },
      { type: 'divider' as const },
      {
        key: 'backfill-sales-contract',
        label: pushToBackfillSalesContractAction.label,
        disabled: !!backfillContractDisabledReason,
        title: backfillContractDisabledReason,
        onClick: () => canBackfillContract && handleBackfillSalesContract(record.id!),
      },
      { type: 'divider' as const },
      {
        key: 'withdraw',
        label: t('app.kuaizhizao.salesOrder.withdrawComputation'),
        disabled: !canWithdrawComputation,
        title: withdrawComputationDisabledReason,
        onClick: () => canWithdrawComputation && handleWithdrawFromComputation(record.id!),
      },
    ]);
  }, [deliveryProjectPerms.canCreate, handleBackfillSalesContract, handlePushToComputation, handlePushToDelivery, handlePushToDeliveryProject, handlePushToInvoice, handlePushToPrepayment, handlePushToPurchaseOrder, handlePushToPurchaseRequisition, handlePushToSalesOrderChange, handlePushToSalesReturn, handlePushToShipmentNotice, handlePushToWorkOrder, handleWithdrawFromComputation, permDeniedTitle, purchaseOrderPerms.canCreate, purchaseRequisitionPerms.canCreate, pushToBackfillSalesContractAction.label, pushToDemandComputationAction.label, pushToPrepaymentAction.label, pushToPurchaseOrderAction.label, pushToPurchaseRequisitionAction.label, pushToSalesDeliveryAction.label, pushToSalesInvoiceAction.label, pushToSalesOrderChangeAction.label, pushToSalesReturnAction.label, pushToShipmentNoticeAction.label, pushToWorkOrderAction.label, salesContractPerms.canCreate, salesNodeEnabled.demand_computation, salesNodeEnabled.invoice, salesNodeEnabled.shipment_notice, salesNodeEnabled.work_order, salesOrderPerms.canCreate, salesOrderPerms.canUpdate, t]);
  const toolbarPushMenuItems = useMemo(
    () => (selectedOrderForToolbar ? buildToolbarPushMenuItems(selectedOrderForToolbar) : buildUniPushMenuItems([])),
    [buildToolbarPushMenuItems, selectedOrderForToolbar]
  );
  const salesOrderToolbarPushDisabledReason = useMemo(
    () =>
      buildUniPushToolbarDisabledReason(t, {
        selectedCount: selectedRowKeys.length,
        hasSelectedRecord: !!selectedOrderForToolbar,
      }),
    [selectedOrderForToolbar, selectedRowKeys.length, t],
  );

  const salesOrderToolbarAuditMenus = useMemo(() => {
    const canPerm = (action: AuditBatchAction) => {
      const perm = action === 'approve' ? 'audit' : action === 'submit' ? 'submit' : 'revoke';
      return salesOrderPerms.canAction?.(perm) ?? false;
    };
    const item = (
      key: string,
      action: AuditBatchAction,
      label: string,
      capKey: string,
      rows: SalesOrder[],
    ): UniBatchMenuItem => ({
      key,
      label,
      disabled:
        selectedOrdersForBatch.length > 0
        && !defaultAuditBatchAllowed(rows, canPerm(action), capKey, (row) => row),
      onClick: (keys) => {
        const idSet = new Set(rows.map((row) => String(row.id)));
        return runSalesOrderAuditBatch(
          action,
          keys.filter((rowKey) => idSet.has(String(rowKey))),
          rows,
          auditEnabled,
        );
      },
    });
    const capOn = (row: SalesOrder, capKey: string) => pickCapability(row, capKey)?.allowed === true;
    const submittedRows = selectedOrdersForBatch.filter(
      (row) => isSubmittedStatus(row.status) && capOn(row, 'withdraw_submit'),
    );
    const pendingRows = selectedOrdersForBatch.filter(
      (row) => isPendingReviewStatus(row.status) && capOn(row, 'withdraw_submit'),
    );
    const submitReviewRows = selectedOrdersForBatch.filter((row) =>
      (row.audit?.allowed_actions ?? []).includes('submit_review'),
    );
    const canSubmitReview = salesOrderPerms.canAction?.('submit') ?? false;
    const submitRows = selectedOrdersForBatch.filter((row) => capOn(row, 'submit'));
    const submitMenuItem = item('submit', 'submit', t('common.submit'), 'submit', submitRows);
    const submitDisabled = Boolean(submitMenuItem.disabled);
    return {
      submit: withDocumentSubmitCombinedItem(
        [
          submitMenuItem,
          item('withdraw-submit', 'withdraw', t('app.kuaizhizao.salesOrder.toolbar.withdrawSubmit'), 'withdraw_submit', submittedRows),
          {
            key: 'submit-review',
            label: t('app.kuaizhizao.salesOrder.toolbar.submitReview'),
            disabled: selectedOrdersForBatch.length > 0 && !(canSubmitReview && submitReviewRows.length > 0),
            onClick: (keys: React.Key[]) => runCapabilityBatchLoop({
              keys,
              records: submitReviewRows,
              capabilityKey: 'submit_review',
              permAllowed: canSubmitReview,
              notAllowedMessage: t('app.kuaizhizao.salesOrder.toolbar.submitReviewNotAllowed'),
              onRun: (id) => submitSalesOrderForReview(id),
              message: messageApi,
              t,
              onSuccess: handleBulkCapabilityBatchSuccess,
              resolveId: (key) => resolveSalesOrderBatchId(key),
            }),
          },
        ],
        {
          t,
          message: messageApi,
          disabled: submitDisabled,
          commitRecords: submitRows,
          permAllowed: canSubmitReview,
          resolveId: (key) => resolveSalesOrderBatchId(key),
          commit: (id) => submitSalesOrder(id),
          submitReview: (id) => submitSalesOrderForReview(id),
          onSuccess: handleBulkCapabilityBatchSuccess,
        },
      ),
      audit: [
        item('approve', 'approve', t('components.uniAction.audit'), 'approve', selectedOrdersForBatch.filter((row) => capOn(row, 'approve'))),
        item('withdraw-review', 'withdraw', t('app.kuaizhizao.salesOrder.toolbar.withdrawReview'), 'withdraw_submit', pendingRows),
        item('revoke', 'revoke', t('app.kuaizhizao.salesOrder.toolbar.revoke'), 'revoke_approval', selectedOrdersForBatch.filter((row) => capOn(row, 'revoke_approval'))),
      ] satisfies UniBatchMenuItem[],
    };
  }, [
    auditEnabled,
    handleBulkCapabilityBatchSuccess,
    messageApi,
    resolveSalesOrderBatchId,
    runSalesOrderAuditBatch,
    salesOrderPerms,
    selectedOrdersForBatch,
    t,
  ]);

  /** 删除后新增的「批量操作」下拉（与原有提交、审核、更多并列，不替代） */
  const salesOrderToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(() => {
    if (viewTypeState === 'detailTable') return [];
    return [
      ...salesOrderToolbarAuditMenus.submit,
      { key: 'sales-order-batch-div-submit-audit', label: '—', disabled: true, onClick: () => {} },
      ...salesOrderToolbarAuditMenus.audit,
    ];
  }, [salesOrderToolbarAuditMenus.audit, salesOrderToolbarAuditMenus.submit, viewTypeState]);

  async function handleCopySelectedSalesOrder() {
    const record = selectedOrderForToolbar;
    if (!record?.id) {
      messageApi.warning(t('app.kuaizhizao.salesOrder.selectOneToCopy'));
      return;
    }
    try {
      const data = await getSalesOrder(record.id);
      const items = (data.items ?? []).map((it) => {
        const {
          id: _id,
          delivered_quantity: _delivered,
          remaining_quantity: _remaining,
          work_order_id: _wo,
          ...rest
        } = it as SalesOrderItem & {
          id?: number;
          delivered_quantity?: number;
          remaining_quantity?: number;
          work_order_id?: number;
        };
        return rest;
      });
      navigate(SALES_ORDER_CREATE_PATH, {
        state: {
          documentFlowCreate: {
            customer_id: data.customer_id,
            customer_name: data.customer_name,
            customer_contact: data.customer_contact,
            customer_phone: data.customer_phone,
            order_date: data.order_date,
            delivery_date: data.delivery_date,
            price_type: data.price_type,
            currency_code: data.currency_code,
            exchange_rate: data.exchange_rate,
            discount_amount: data.discount_amount,
            salesman_id: data.salesman_id,
            salesman_name: data.salesman_name,
            shipping_address: data.shipping_address,
            shipping_method: data.shipping_method,
            payment_method_code: data.payment_method_code,
            settlement_terms_code: data.settlement_terms_code,
            payment_terms_days: data.payment_terms_days,
            payment_terms: data.payment_terms,
            revenue_recognition: data.revenue_recognition,
            notes: data.notes,
            attachments: data.attachments,
            fee_details: data.fee_details,
            payment_milestones: data.payment_milestones,
            items,
          },
        },
      });
    } catch (error: unknown) {
      messageApi.error(
        error instanceof Error
          ? error.message
          : t('app.kuaizhizao.salesOrder.loadOrderFailed'),
      );
    }
  }

  const salesOrderToolbarRenderItems = useMemo(
    () => [
      <UniPullCreateToolbar
        key="create-sales-order-with-pull"
        compactKey="create-sales-order-with-pull"
        createIcon={<PlusOutlined />}
        createLabel={t('app.kuaizhizao.salesOrder.create')}
        onCreate={handleCreate}
        menuItems={[
          ...buildKuaizhizaoPullCreateMenuItems(t, [
            {
              key: 'pull-from-quotation',
              actionKey: 'sales_order.pull_from_quotation',
              onClick: handlePullFromQuotation,
            },
            {
              key: 'pull-from-sales-contract',
              actionKey: 'sales_order.pull_from_sales_contract',
              onClick: handlePullFromSalesContract,
            },
            {
              key: 'pull-from-sales-review',
              actionKey: 'sales_order.pull_from_sales_review',
              onClick: handlePullFromSalesReview,
            },
          ]),
          { type: 'divider', key: 'copy-selected-divider' },
          {
            key: 'copy-selected',
            label: t('app.kuaizhizao.salesOrder.copySelectedCreate'),
            disabled: selectedRowKeys.length !== 1 || !selectedOrderForToolbar,
            onClick: () => void handleCopySelectedSalesOrder(),
          },
        ]}
      />,
      ...(viewTypeState !== 'detailTable'
        ? [
            <UniPushToolbarButton
              key={`push-toolbar-${selectedRowKeys.join('-') || 'none'}`}
              menuItems={toolbarPushMenuItems}
              disabled={selectedRowKeys.length !== 1 || !selectedOrderForToolbar}
              disabledReason={salesOrderToolbarPushDisabledReason}
              sourceDocument={
                selectedOrderForToolbar?.id
                  ? { type: 'sales_order', id: Number(selectedOrderForToolbar.id) }
                  : null
              }
              pushTargets={{
                computation: 'demand_computation',
                workorder: 'work_order',
                'purchase-requisition': 'purchase_requisition',
                'purchase-order': 'purchase_order',
                'delivery-project': 'delivery_project',
                invoice: 'sales_invoice',
                prepayment: 'receipt',
                shipment: 'shipment_notice',
                delivery: 'sales_delivery',
                'sales-return': 'sales_return',
                'sales-order-change': 'sales_order_change',
                'backfill-sales-contract': 'sales_contract',
              }}
            />,
            <UniBatchMenuButton
              key="sales-order-submit"
              selectedRowKeys={selectedRowKeys}
              menuItems={salesOrderToolbarAuditMenus.submit}
              buttonText={t('common.submit')}
            />,
            <UniBatchMenuButton
              key="sales-order-audit"
              selectedRowKeys={selectedRowKeys}
              menuItems={salesOrderToolbarAuditMenus.audit}
              buttonText={t('components.uniAction.audit')}
            />,
          ]
        : []),
    ],
    [
      handleCreate,
      handlePullFromSalesContract,
      handlePullFromQuotation,
      handlePullFromSalesReview,
      salesOrderToolbarAuditMenus.audit,
      salesOrderToolbarAuditMenus.submit,
      salesOrderToolbarPushDisabledReason,
      selectedOrderForToolbar,
      selectedRowKeys,
      t,
      toolbarPushMenuItems,
      viewTypeState,
    ],
  );

  // 订单视图列（一行一单，可展开明细）
  const salesOrderCustomFieldColumns = generateSalesOrderCustomFieldColumns();
  const orderColumns: ProColumns<SalesOrder>[] = [
    {
      title: t('app.kuaizhizao.salesOrder.colOrderPrimary'),
      key: 'order_code',
      dataIndex: 'order_code',
      width: 240,
      minWidth: 240,
      uniTableKeepWidth: true,
      uniTablePrimaryFlex: false,
      resizable: false,
      fixed: 'left' as const,
      sorter: true,
      hideInSearch: false,
      fieldProps: { placeholder: t('app.kuaizhizao.salesOrder.orderCode') },
      render: (_: unknown, record: SalesOrder) => {
        const party = resolveDocumentStackedPartyPrimary(SO, record);
        return (
          <UniTableStackedPrimaryCell
            primary={party?.primary ?? ''}
            primaryContent={party?.primaryContent}
            secondary={String(record.order_code ?? '')}
            primaryExtra={renderExternalSyncPrimaryExtra(record as unknown as Record<string, unknown>)}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.customerOrderNo'),
      dataIndex: 'customer_order_no',
      key: 'customer_order_no',
      width: 140,
      uniTableKeepWidth: true,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.salesOrder.customerName'),
      dataIndex: 'customer_id',
      hideInTable: true,
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        filterOption: false,
        placeholder: t('app.kuaizhizao.salesOrder.customerName'),
      },
      debounceTime: 300,
      request: async ({ keyWords }) => {
        const res = await searchReferenceDisplay({
          resource: 'master-data:supply-chain:customer',
          hostResource: 'kuaizhizao:sales-order',
          keyword: typeof keyWords === 'string' ? keyWords.trim() : undefined,
          pageSize: 20,
        });
        return referenceDisplayToIdOptions(res.items);
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.orderDate'),
      key: 'order_date_delivery_date_stacked',
      dataIndex: 'order_date',
      ...UNI_TABLE_STACKED_BADGE_DATE_COLUMN_DEFAULTS,
      sorter: true,
      hideInSearch: true,
      render: (_: unknown, record: SalesOrder) => {
        const orderDateText = record.order_date ? formatDateTime(record.order_date, 'YYYY-MM-DD') : '-';
        const deliveryDateText = record.delivery_date ? formatDateTime(record.delivery_date, 'YYYY-MM-DD') : '-';
        const overdue = isSalesOrderDeliveryOverdue(record, auditEnabled);
        return (
          <UniTableStackedPrimaryCell
            primary={orderDateText}
            secondary={deliveryDateText}
            secondaryCopyable={false}
            uniformText
            primaryBadge={t('common.start')}
            secondaryBadge={t('common.end')}
            secondaryExtra={
              overdue ? (
                <UniTableStackedLineBadge tone="danger">
                  {t('app.kuaizhizao.salesOrder.overdueBadge')}
                </UniTableStackedLineBadge>
              ) : null
            }
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.orderDate'),
      dataIndex: 'order_date_range',
      valueType: 'dateRange',
      hideInTable: true,
      fieldProps: {
        placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
      },
      formItemProps: formDateRangeFormItemProps,
    },
    {
      title: t('app.kuaizhizao.salesContract.contractCode'),
      dataIndex: 'contract_code',
      hideInTable: true,
      fieldProps: { placeholder: t('app.kuaizhizao.salesContract.contractCode') },
    },
    {
      title: t('app.kuaizhizao.salesOrder.salesman'),
      dataIndex: 'salesman_id',
      hideInTable: true,
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        filterOption: false,
        placeholder: t('app.kuaizhizao.salesOrder.salesman'),
      },
      debounceTime: 300,
      request: async ({ keyWords }) => {
        const res = await searchUserDisplay({
          page: 1,
          page_size: 20,
          is_active: true,
          keyword: typeof keyWords === 'string' ? keyWords.trim() || undefined : undefined,
        });
        return (res.items || []).map((u) => ({
          label: u.label || u.full_name || u.username || String(u.id),
          value: u.id,
        }));
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.salesman'),
      dataIndex: 'salesman_name',
      width: 96,
      minWidth: 96,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      ellipsis: true,
      render: (_: unknown, record: SalesOrder) => normalizeUserDisplayName(record.salesman_name) || '-',
    },
    {
      title: t('app.kuaizhizao.salesOrder.deliveryDate'),
      dataIndex: 'delivery_date',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      hideInTable: true,
      sorter: true,
      render: (_: unknown, record: SalesOrder) => {
        const raw = record.delivery_date;
        const text = raw ? formatDateTime(raw, 'YYYY-MM-DD') : '-';
        const overdue = isSalesOrderDeliveryOverdue(record, auditEnabled);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
            <span>{text}</span>
            {overdue ? (
              <UniTableStackedLineBadge tone="danger">
                {t('app.kuaizhizao.salesOrder.overdueBadge')}
              </UniTableStackedLineBadge>
            ) : null}
          </span>
        );
      },
    },
    {
      title: t('app.kuaizhizao.common.colLineMaterials'),
      ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
      render: (_: unknown, record: SalesOrder) =>
        renderDocumentLineMaterialsPreview(record.items, t),
    },
    {
      title: t('app.kuaizhizao.salesOrder.totalQuantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      sorter: true,
      render: (_: unknown, record: SalesOrder) =>
        formatQuantity(resolveSalesOrderListTotalQuantity(record)),
    },
    {
      title: t('app.kuaizhizao.salesOrder.totalAmountLabel'),
      dataIndex: 'total_amount',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      sorter: true,
      render: (_: unknown, r: SalesOrder) => (
        <AmountDisplay
          resource={SO}
          fieldName="total_amount"
          value={resolveSalesOrderDisplayTotalAmount(r)}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
      dataIndex: 'work_order_push_progress',
      ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
      render: (_: unknown, record: SalesOrder) => {
        const totalQty = Number(resolveSalesOrderListTotalQuantity(record) ?? 0);
        const pushedQty = Number(record.pushed_work_order_quantity ?? 0);
        const pushedPurchase = Number(record.pushed_purchase_quantity ?? 0);
        const purchasePercent = Number(record.purchase_push_progress ?? 0);
        const workOrderPercent = Number(record.work_order_push_progress ?? 0);
        const ratio = Number(
          record.fulfillment_push_progress ??
            record.work_order_push_progress ??
            (totalQty > 0 ? (pushedQty / totalQty) * 100 : 0),
        );
        return (
          <DocumentPushProgressBar
            percent={ratio}
            tooltip={t('app.kuaizhizao.salesOrder.fulfillmentPushRatioTooltip', {
              percent: Math.round(ratio),
              purchasePercent: Math.round(purchasePercent),
              workOrderPercent: Math.round(workOrderPercent),
              pushedPurchase,
              pushedWorkOrder: pushedQty,
            })}
            documents={collectSalesOrderPushDocuments(record, {
              workOrder: t('components.documentTrackingPanel.docType.work_order'),
              demandComputation: t('components.documentTrackingPanel.docType.demand_computation'),
              purchaseRequisition: t('components.documentTrackingPanel.docType.purchase_requisition'),
              purchaseOrder: t('components.documentTrackingPanel.docType.purchase_order'),
            })}
            formatMoreDocs={(count) =>
              t('app.kuaizhizao.salesManagement.pushProgress.moreDocs', { count })
            }
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.deliveryProgress'),
      dataIndex: 'delivery_progress',
      ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
      render: (_: unknown, record: SalesOrder) => (
        <DocumentPushProgressBar
          percent={record.delivery_progress ?? 0}
          tooltip={t('app.kuaizhizao.salesManagement.pushProgress.percentOnly', {
            percent: Math.round(Number(record.delivery_progress ?? 0)),
          })}
        />
      ),
    },
    ...buildDocumentAuditColumns<SalesOrder>(t),
    salesOrderAuditColumn,
    {
      title: t('app.kuaizhizao.salesOrder.lifecycle'),
      dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
      key: 'lifecycle',
      fixed: 'right' as const,
      valueType: 'select',
      valueEnum: lifecycleValueEnum,
      render: (_: unknown, record: SalesOrder) => {
        const lifecycle = getSalesOrderLifecycle(record, auditEnabled, t);
        return <ListUniLifecycleCell lifecycle={lifecycle} withSubStages />;
      },
    },
    ...salesOrderCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right' as const,
      hideInSearch: true,
      render: (_: any, record: SalesOrder) => {
        const canEdit = record.capabilities?.update?.allowed === true && salesOrderPerms.canUpdate;
        const canDelete = record.capabilities?.delete?.allowed === true && salesOrderPerms.canDelete;
        const parts: React.ReactNode[] = [
          <Button {...rowActionKind('read')} key="detail" onClick={() => handleDetail([record.id!])} />,
        ];
        if (canEdit) {
          parts.push(<Button {...rowActionKind('update')} key="edit" onClick={() => handleEdit([record.id!])} />);
        }
        parts.push(
          <UniWorkflowActions {...rowActionKind('skip')}
            key="workflow-actions"
            record={record}
            entityName={t('app.kuaizhizao.salesOrder.entityName')}
            entityType="sales_order"
            unifiedAudit
            resourcePrefix="kuaizhizao:sales-order"
            theme="link"
            size="small"
            onSuccess={() => {
              if (drawerVisible && currentSalesOrder?.id === record.id && record.id != null) {
                void refreshDrawerOrder(record.id);
              } else {
                invalidateMenuBadge();
                invalidateStatistics();
    actionRef.current?.reload();
              }
            }}
            confirmMessages={{
              submit: isManualAuditEnabled(record.audit)
                ? t('app.kuaizhizao.salesOrder.submitConfirmAudit')
                : t('app.kuaizhizao.salesOrder.submitConfirmAuto'),
            }}
          />
        );
        return parts;
      },
    },
  ];

  /** 明细表格列序：GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK（禁止套用 LIST rank） */
  const detailColumns: ProColumns<SalesOrderItemRow>[] = alignProColumns(
    [
    {
      title: t('app.kuaizhizao.salesOrder.colOrderPrimary'),
      key: 'order_code',
      dataIndex: 'order_code',
      width: 240,
      minWidth: 240,
      uniTableKeepWidth: true,
      uniTablePrimaryFlex: false,
      resizable: false,
      fixed: 'left' as const,
      hideInSearch: false,
      fieldProps: { placeholder: t('app.kuaizhizao.salesOrder.orderCode') },
      render: (_, record) => {
        const party = resolveDocumentStackedPartyPrimary(SO, record);
        return (
          <UniTableStackedPrimaryCell
            primary={party?.primary ?? ''}
            primaryContent={party?.primaryContent}
            secondary={String(record.order_code ?? '')}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.customerName'),
      dataIndex: 'customer_id',
      hideInTable: true,
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        filterOption: false,
        placeholder: t('app.kuaizhizao.salesOrder.customerName'),
      },
      debounceTime: 300,
      request: async ({ keyWords }) => {
        const res = await searchReferenceDisplay({
          resource: 'master-data:supply-chain:customer',
          hostResource: 'kuaizhizao:sales-order',
          keyword: typeof keyWords === 'string' ? keyWords.trim() : undefined,
          pageSize: 20,
        });
        return referenceDisplayToIdOptions(res.items);
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.material'),
      key: 'material_display',
      dataIndex: 'material_name',
      // 明细视图：物料叠列为 RemainderFlex（无头表明细预览列）
      minWidth: 160,
      uniTablePrimaryFlex: true,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: false,
      render: (_, record) => (
        <MaterialStackedCell
          material_name={record.material_name}
          material_code={record.material_code}
          material_spec={record.material_spec}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.materialCode'),
      dataIndex: 'material_code',
      hideInTable: true,
    },
    {
      title: t('app.kuaizhizao.salesOrder.materialName'),
      dataIndex: 'material_name',
      hideInTable: true,
    },
    {
      title: t('app.kuaizhizao.salesOrder.materialSpec'),
      dataIndex: 'material_spec',
      hideInTable: true,
    },
    ...buildDocumentMaterialLineExtensionColumns(t, 'customer'),
    {
      title: t('common.unit'),
      dataIndex: 'material_unit',
      width: 72,
      hideInTable: true,
      render: (_: unknown, row: SalesOrderItemRow) => (
        <MaterialUnitLabel value={row.material_unit} />
      ),
    },
    {
      title: t('common.quantity'),
      dataIndex: 'required_quantity',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      render: (val: any, record: SalesOrderItemRow) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
          <MaterialInventoryIndicator materialId={record.material_id} requiredQuantity={record.required_quantity} />
          <QuantityWithUnitDisplay quantity={val} unit={record.material_unit} />
        </span>
      ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.unitPrice', documentCurrencyTitleVars(undefined, t)),
      dataIndex: 'unit_price',
      width: 90,
      minWidth: 90,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      render: (val: any, r: SalesOrderItemRow) => (
        <AmountDisplay
          resource={SO}
          fieldName="unit_price"
          value={val}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.taxRate'),
      dataIndex: 'tax_rate',
      width: 70,
      minWidth: 70,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      render: (val: any) => val ?? 0,
    },
    {
      title: t('app.kuaizhizao.salesOrder.inclAmount', documentCurrencyTitleVars(undefined, t)),
      dataIndex: 'item_amount',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      render: (val: any, r: SalesOrderItemRow) => (
        <AmountDisplay
          resource={SO}
          fieldName="amount_with_tax"
          value={val}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.deliveredQty'),
      dataIndex: 'delivered_quantity',
      width: 90,
      minWidth: 90,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      render: (text: any) => text ?? 0,
    },
    {
      title: t('app.kuaizhizao.salesOrder.remainingQty'),
      dataIndex: 'remaining_quantity',
      width: 90,
      minWidth: 90,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right' as const,
      render: (text: any) => text ?? 0,
    },
    {
      title: t('app.kuaizhizao.salesOrder.deliveryDate'),
      dataIndex: 'delivery_date',
      width: 132,
      minWidth: 132,
      uniTableKeepWidth: true,
      resizable: false,
      hideInSearch: true,
      render: (_: unknown, row: SalesOrderItemRow) => {
        const raw = row.delivery_date;
        const text = raw ? formatDateTime(raw, 'YYYY-MM-DD') : '-';
        const overdue = isSalesOrderLineDeliveryOverdue(row, auditEnabled);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
            <span>{text}</span>
            {overdue ? (
              <UniTableStackedLineBadge tone="danger">
                {t('app.kuaizhizao.salesOrder.overdueBadge')}
              </UniTableStackedLineBadge>
            ) : null}
          </span>
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.bomCheck'),
      key: 'bom_check',
      dataIndex: 'bom_check',
      width: 80,
      minWidth: 80,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'center' as const,
      hideInSearch: true,
      render: (_: unknown, record: SalesOrderItemRow) => (
        <MaterialBomIndicator materialId={record.material_id} />
      ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.deliveryProgress'),
      key: 'line_delivery_progress',
      dataIndex: 'line_delivery_progress',
      ...DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS,
      render: (_: unknown, record: SalesOrderItemRow) => {
        const required = Number(record.required_quantity ?? record.order_quantity ?? 0);
        const delivered = Number(record.delivered_quantity ?? 0);
        const percent = ratioToPushProgressPercent(delivered, required);
        return (
          <DocumentPushProgressBar
            percent={percent}
            tooltip={t('app.kuaizhizao.salesOrder.col.deliveryProgressTip', {
              delivered: formatQuantity(delivered),
              required: formatQuantity(required),
              percent,
            })}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.salesOrder.customerOrderNo'),
      dataIndex: 'customer_order_no',
      key: 'customer_order_no',
      width: 140,
      uniTableKeepWidth: true,
      ellipsis: true,
    },
    ...buildPartnerMaterialLineColumns(t, 'customer'),
    {
      title: t('common.remark'),
      dataIndex: 'notes',
      width: 120,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.salesOrder.lifecycle'),
      dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
      key: 'lifecycle',
      fixed: 'right' as const,
      hideInSearch: false,
      valueType: 'select',
      valueEnum: lifecycleValueEnum,
      render: (_: unknown, record: SalesOrderItemRow) => {
        const orderRecord = {
          id: record.sales_order_id,
          status: record.status,
          review_status: record.review_status,
          has_shippable_products: record.has_shippable_products,
          shippable_quantity: record.shippable_quantity,
          delivery_progress: record.delivery_progress,
          lifecycle: record.lifecycle,
          invoice_progress: record.invoice_progress,
        } as SalesOrder;
        const lifecycle = getSalesOrderLifecycle(orderRecord, auditEnabled, t);
        return <ListUniLifecycleCell lifecycle={lifecycle} withSubStages />;
      },
    },
  ],
    GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK,
  );
  const alignedOrderColumns = useMemo(
    () => alignProColumns(orderColumns, SALES_DOC_LIST_FIELD_RANK),
    [orderColumns],
  );

  const columns = (dataViewMode === 'detail' ? detailColumns : alignedOrderColumns) as any[];

  /** 较昨日对比：显示 +x / -x 格式 */
  const renderDOD = (today?: number, yesterday?: number) => {
    if (today === undefined || yesterday === undefined) return null;
    const diff = today - yesterday;
    const color = diff > 0 ? '#cf1322' : diff < 0 ? '#3f8600' : 'rgba(0, 0, 0, 0.45)';
    const text = diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '0';
    return (
      <span style={{ marginLeft: 8, fontSize: 13, color }}>
        <span style={{ color: 'rgba(0,0,0,0.45)' }}>{t('app.kuaizhizao.salesOrder.statComparedYesterday')}</span> {text}
      </span>
    );
  };

  /** 折线图渲染（Area 面积图 + 渐变填充） */
  const renderTrendChart = (data: { date: string; value: number }[] = [], color: string) => {
    if (!data || data.length === 0) return null;
    return (
      <ChartSuspense>
        <LazyArea
          data={data}
          xField="date"
          yField="value"
          padding={0}
          axis={false}
          colorField={() => color}
          shapeField="smooth"
          style={{
            fill: `linear-gradient(-90deg, transparent 0%, ${color} 100%)`,
            fillOpacity: 0.1,
            stroke: strokeColorWithAlpha(color),
            lineWidth: 1,
          }}
          autoFit
        />
      </ChartSuspense>
    );
  };

  const statCards: StatCard[] = statistics
    ? [
        {
          title: t('app.kuaizhizao.salesOrder.statOverdue'),
          value: statistics.overdue_count ?? 0,
          description:
            statistics.overdue_count !== undefined && statistics.yesterday_overdue !== undefined ? (
              <div>
                {t('app.kuaizhizao.salesOrder.statTodayPrefix')}: {statistics.overdue_count}{' '}
                {renderDOD(statistics.overdue_count, statistics.yesterday_overdue)}
              </div>
            ) : undefined,
          valueStyle: { color: '#ff4d4f' },
          backgroundChart: renderTrendChart(statistics.trend_overdue ?? [], '#ff4d4f'),
          onClick:
            (statistics.overdue_count ?? 0) > 0
              ? () => {
                  tableSearchFormRef.current?.setFieldsValue?.({ status: 'in_progress' });
                  actionRef.current?.reload?.();
                }
              : undefined,
        },
        {
          title: t('app.kuaizhizao.salesOrder.statTodayNew'),
          value: statistics.today_new_count ?? 0,
          suffix: t('app.kuaizhizao.salesOrder.unitOrders'),
          description:
            statistics.today_new_count !== undefined && statistics.yesterday_today_new !== undefined ? (
              <div>
                {t('app.kuaizhizao.salesOrder.statTodayPrefix')}: {statistics.today_new_count}{' '}
                {renderDOD(statistics.today_new_count, statistics.yesterday_today_new)}
              </div>
            ) : undefined,
          valueStyle: { color: token.colorPrimary },
          backgroundChart: renderTrendChart(statistics.trend_today_new ?? [], token.colorPrimary),
        },
        ...(auditEnabled
          ? [{
              title: t('app.kuaizhizao.salesOrder.lifecyclePendingReview'),
              value: statistics.pending_review_count ?? 0,
              description:
                statistics.pending_review_count !== undefined &&
                statistics.yesterday_pending_review !== undefined ? (
                  <div>
                    {t('app.kuaizhizao.salesOrder.statTodayPrefix')}: {statistics.pending_review_count}{' '}
                    {renderDOD(statistics.pending_review_count, statistics.yesterday_pending_review)}
                  </div>
                ) : (statistics.pending_review_count ?? 0) > 0 ? (
                  <div style={{ color: '#faad14' }}>{t('app.kuaizhizao.salesOrder.statNeedImmediate')}</div>
                ) : undefined,
              valueStyle: (statistics.pending_review_count ?? 0) > 0 ? { color: '#faad14' } : undefined,
              backgroundChart: renderTrendChart(statistics.trend_pending_review ?? [], '#faad14'),
              onClick:
                (statistics.pending_review_count ?? 0) > 0
                  ? () => {
                      tableSearchFormRef.current?.setFieldsValue?.({ status: 'PENDING_REVIEW' });
                      actionRef.current?.reload?.();
                    }
                  : undefined,
            }]
          : []),
        {
          title: t('app.kuaizhizao.salesOrder.statUnfulfilled'),
          value: statistics.unfulfilled_count ?? 0,
          description:
            statistics.unfulfilled_count !== undefined &&
            statistics.yesterday_unfulfilled !== undefined ? (
              <div>
                {t('app.kuaizhizao.salesOrder.statTodayPrefix')}: {statistics.unfulfilled_count}{' '}
                {renderDOD(statistics.unfulfilled_count, statistics.yesterday_unfulfilled)}
              </div>
            ) : undefined,
          valueStyle: { color: '#2f54eb' },
          backgroundChart: renderTrendChart(statistics.trend_unfulfilled ?? [], '#2f54eb'),
        },
        {
          title: t('app.kuaizhizao.salesOrder.statAnnualTotal'),
          value: statistics.annual_total_amount ?? 0,
          prefix: '¥',
          precision: 2,
          valueStyle: { color: token.colorPrimary },
          description: (
            <div style={{ color: (statistics.annual_total_yoy ?? 0) >= 0 ? '#52c41a' : '#ff4d4f' }}>
              {t('app.kuaizhizao.salesOrder.statVsLastYear')} {(statistics.annual_total_yoy ?? 0) > 0 ? '+' : ''}
              {statistics.annual_total_yoy ?? 0}%
            </div>
          ),
          backgroundChart: renderTrendChart(statistics.trend_annual ?? [], token.colorPrimary),
        },
      ]
    : [
        {
          title: t('app.kuaizhizao.salesOrder.statOverdue'),
          value: 0,
          valueStyle: { color: '#ff4d4f' },
        },
        {
          title: t('app.kuaizhizao.salesOrder.statTodayNew'),
          value: 0,
          suffix: t('app.kuaizhizao.salesOrder.unitOrders'),
          valueStyle: { color: token.colorPrimary },
        },
        ...(auditEnabled
          ? [{
              title: t('app.kuaizhizao.salesOrder.lifecyclePendingReview'),
              value: 0,
              valueStyle: { color: '#faad14' },
            }]
          : []),
        {
          title: t('app.kuaizhizao.salesOrder.statUnfulfilled'),
          value: 0,
          valueStyle: { color: '#2f54eb' },
        },
        {
          title: t('app.kuaizhizao.salesOrder.statAnnualTotal'),
          value: 0,
          prefix: '¥',
          precision: 2,
          valueStyle: { color: token.colorPrimary },
        },
      ];

  const triggerSalesOrderFormSubmit = () => formRef.current?.submit?.();

  useSubmitShortcut(() => void handleSaveDraft(), isFormPage);

  const salesOrderFormItemContent = (
    <>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
        <div className="document-form-untitled-groups">
          <div className="document-form-untitled-group">
      {/* 基本信息每行 5 格（flex=1）；币种/汇率合占 1 格 */}
      <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <CodeField
            pageCode="kuaizhizao-sales-order"
            name="order_code"
            label={t('app.kuaizhizao.salesOrder.orderCode')}
            required
            autoGenerateOnCreate={!isEditPage}
            documentId={isEditPage ? formEditOrder?.id : undefined}
            codeEditable={formEditOrder?.order_code_editable}
            lockedReason={formEditOrder?.order_code_locked_reason}
          />
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProForm.Item
            name="customer_id"
            label={t('app.kuaizhizao.salesOrder.customerName')}
            rules={[{ required: true, message: t('app.kuaizhizao.salesOrder.selectCustomerRequired') }]}
          >
            <CustomerSelectDropdown
              hostResource="kuaizhizao:sales-order"
              placeholder={t('app.kuaizhizao.salesOrder.selectCustomer')}
              style={{ width: '100%' }}
              onCustomersChange={setCustomers}
              modalZIndex={nestedElevatedPopupZIndex}
              onCustomerPick={(c) => {
                if (!c) {
                  markCustomerHydrated(null);
                } else {
                  markCustomerHydrated(Number((c as { id?: number }).id));
                }
                applyCustomerFormFields(formRef, c as Record<string, unknown> | null, {
                  users,
                  customerList: customers as unknown as Array<Record<string, unknown>>,
                  orgRevenueRecognitionDefault,
                });
                const items = normalizeFormListItems<Record<string, unknown>>(
                  formRef.current?.getFieldValue('items'),
                );
                const cid = Number((c as { id?: number })?.id);
                items.forEach((_, idx) => {
                  void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                    asOfField: 'order_date',
                    trigger: 'partner',
                    customerId: Number.isFinite(cid) && cid > 0 ? cid : undefined,
                  });
                });
              }}
            />
          </ProForm.Item>
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <SalesOrderSalesmanField userList={users} loading={usersLoading} />
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProFormText
            name="customer_order_no"
            label={t('app.kuaizhizao.salesOrder.customerOrderNo')}
            fieldProps={{ maxLength: 100 }}
          />
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProFormDatePicker
            name="order_date"
            label={t('app.kuaizhizao.salesOrder.orderDate')}
            rules={[{ required: true, message: t('app.kuaizhizao.salesOrder.orderDateRequired') }]}
            {...formDateFormItemProps}
            fieldProps={{
              style: { width: '100%' },
              onChange: (value: unknown) => {
                const orderDay = coerceFormDate(value);
                const deliveryDay = coerceFormDate(formRef.current?.getFieldValue('delivery_date'));
                if (orderDay && deliveryDay && deliveryDay.isBefore(orderDay, 'day')) {
                  formRef.current?.setFieldValue?.('delivery_date', orderDay);
                  applyHeaderDeliveryToItemLines(orderDay);
                }
                formRef.current?.validateFields?.(['delivery_date']).catch(() => undefined);
                void applyExchangeRateFromTable();
                const items = normalizeFormListItems<Record<string, unknown>>(
                  formRef.current?.getFieldValue('items'),
                );
                items.forEach((_, idx) => {
                  void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                    asOfField: 'order_date',
                  });
                });
              },
            }}
          />
        </Col>
      </Row>
      <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false} style={{ marginTop: 0 }}>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProFormDatePicker
            name="delivery_date"
            label={t('app.kuaizhizao.salesOrder.deliveryDate')}
            rules={[
              { required: true, message: t('app.kuaizhizao.salesOrder.deliveryDateRequired') },
              {
                validator: async (_, value) => {
                  const deliveryDay = coerceFormDate(value);
                  const orderDay = coerceFormDate(formRef.current?.getFieldValue('order_date'));
                  if (deliveryDay && orderDay && deliveryDay.isBefore(orderDay, 'day')) {
                    throw new Error(t('app.kuaizhizao.salesOrder.deliveryDateBeforeOrderDate'));
                  }
                },
              },
            ]}
            {...formDateFormItemProps}
            fieldProps={buildFutureDateShortcutFieldProps({
              getForm: () => formRef.current,
              fieldName: 'delivery_date',
              baseFieldName: 'order_date',
              t,
              onApply: (date) => {
                formRef.current?.setFieldValue?.('delivery_date', date);
                applyHeaderDeliveryToItemLines(date);
              },
              fieldProps: {
                onChange: (value: unknown) => {
                  applyHeaderDeliveryToItemLines(value);
                },
              },
            })}
          />
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProForm.Item
            name="revenue_recognition"
            label={t('field.document.ledgerRecognition')}
            initialValue={orgRevenueRecognitionDefault}
            tooltip={t('app.kuaizhizao.salesOrder.revenueRecognitionHelp')}
            rules={[{ required: true, message: t('field.document.ledgerRecognitionRequired') }]}
          >
            <UniDropdown options={revenueLedgerRecognitionOptions} style={{ width: '100%' }} />
          </ProForm.Item>
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProForm.Item
            name="settlement_terms_code"
            label={t('app.kuaizhizao.salesOrder.settlementTerms')}
          >
            <UniDropdown
              allowClear
              showSearch
              optionFilterProp="label"
              options={salesOrderSettlementTermsOptions}
              placeholder={t('app.kuaizhizao.salesOrder.selectSettlementTerms')}
              style={{ width: '100%' }}
            />
          </ProForm.Item>
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <ProFormDigit
            name="payment_terms_days"
            label={t('app.kuaizhizao.salesOrder.paymentCycle')}
            placeholder={t('app.kuaizhizao.salesOrder.paymentCycleDaysPlaceholder')}
            min={0}
            fieldProps={{ precision: 0, style: { width: '100%' } }}
            tooltip={t('app.kuaizhizao.salesOrder.paymentCycleDaysHint')}
          />
        </Col>
        <Col flex="1 1 0" style={{ minWidth: 0 }}>
          <PaymentMethodWithMixFormItems
            formRef={formRef}
            options={salesOrderPaymentMethodOptions}
            methodLabel={t('app.kuaizhizao.salesOrder.paymentMethod')}
            methodPlaceholder={t('app.kuaizhizao.salesOrder.selectPaymentMethod')}
            enableEmployeeAdvance={false}
          />
        </Col>
      </Row>
      <SalesCustomerPartnerDetailBridge
        customerList={customers as unknown as Array<Record<string, unknown>>}
        hostResource="kuaizhizao:sales-order"
      >
        <Row gutter={SALES_FORM_ROW_GUTTER} wrap={false}>
          <Col flex="1 1 0" style={{ minWidth: 0 }}>
            <Row gutter={8} wrap={false}>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <DictionarySelect
                  dictionaryCode="CURRENCY"
                  name="currency_code"
                  label={t('app.kuaizhizao.quotation.form.currency')}
                  placeholder={t('app.kuaizhizao.quotation.form.selectCurrency')}
                  formRef={formRef}
                  hostResource="kuaizhizao:sales-order"
                  initialValue={defaultSalesOrderCurrency}
                  valueEqualsLabel={false}
                  onChange={() => {
                    void applyExchangeRateFromTable();
                  }}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormDependency name={['currency_code']}>
                  {({ currency_code }) => {
                    const code = String(currency_code ?? salesOrderBaseCurrency).trim().toUpperCase();
                    const isBaseCurrency = code === salesOrderBaseCurrency.trim().toUpperCase();
                    return (
                      <ProFormDigit
                        name="exchange_rate"
                        label={t('app.kuaizhizao.salesOrder.exchangeRate')}
                        tooltip={t('app.kuaizhizao.salesOrder.exchangeRateHint')}
                        initialValue={1}
                        min={0.0001}
                        max={9999.9999}
                        fieldProps={{ precision: 4, disabled: isBaseCurrency }}
                        rules={
                          isBaseCurrency
                            ? []
                            : [{ required: true, message: t('app.kuaizhizao.salesOrder.exchangeRateRequired') }]
                        }
                      />
                    );
                  }}
                </ProFormDependency>
              </Col>
            </Row>
          </Col>
          <Col flex="1 1 0" style={{ minWidth: 0 }}>
            <DictionarySelect
              dictionaryCode="SHIPPING_METHOD"
              name="shipping_method"
              label={t('app.kuaizhizao.salesOrder.shippingMethod')}
              placeholder={t('app.kuaizhizao.salesOrder.selectShippingMethod')}
              formRef={formRef}
              hostResource="kuaizhizao:sales-order"
              valueEqualsLabel={false}
            />
          </Col>
          <Col flex="1 1 0" style={{ minWidth: 0 }}>
            <SalesCustomerContactFormField
              formRef={formRef}
              label={salesCommonFormLabels.contact}
              placeholder={t('app.kuaizhizao.salesOrder.contactPlaceholder')}
            />
          </Col>
          <Col flex="1 1 0" style={{ minWidth: 0 }}>
            <SalesCustomerPhoneFormField
              label={salesCommonFormLabels.phone}
              placeholder={t('app.kuaizhizao.salesOrder.phonePlaceholder')}
            />
          </Col>
          <Col flex="1 1 0" style={{ minWidth: 0 }}>
            <SalesCustomerShippingAddressFormField
              label={t('app.kuaizhizao.salesOrder.shippingAddress')}
              placeholder={t('app.kuaizhizao.salesOrder.shippingAddressPlaceholder')}
            />
          </Col>
        </Row>
      </SalesCustomerPartnerDetailBridge>
          </div>
          <CustomFieldsFormSection
            customFields={salesOrderFormCustomFields}
            customFieldValues={salesOrderFormCustomFieldValues}
            gridColumns={4}
          />
        </div>
      <ProFormText name="customer_name" hidden />
      <ProFormText name="price_type" hidden />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
          <AntForm.Item
            noStyle
            shouldUpdate={(prev: any, curr: any) =>
              prev?.price_type !== curr?.price_type || prev?.currency_code !== curr?.currency_code
            }
          >
            {({ getFieldValue: getFormValue }: any) => {
              const priceType = salesFormPriceType(getFormValue('price_type'));
              const showTaxBreakdownColumns = priceType === 'tax_inclusive';
              const currencyVars = documentCurrencyTitleVars(getFormValue('currency_code'), t);
              const materialSourceType = productScope === 'make' ? 'Make' : undefined;
              const productColumnTitle = (
                <ProductScopeColumnTitle productScope={productScope} onProductScopeChange={setProductScope} />
              );
              const salesOrderLineCustomerOrderNoColumn = {
                title: t('app.kuaizhizao.salesOrder.customerOrderNo'),
                dataIndex: 'customer_order_no',
                width: 128,
                ...DOCUMENT_DETAIL_TEXT_COL,
                render: (_: unknown, __: unknown, _index: number) => (
                  <AntForm.Item noStyle shouldUpdate>
                    {({ getFieldValue }) => {
                      const header = String(getFieldValue('customer_order_no') ?? '').trim();
                      return header || '—';
                    }}
                  </AntForm.Item>
                ),
              };
              const orderDetailColumns = [
                    /* 物料组 */
                    {
                      title: productColumnTitle,
                      dataIndex: 'material_id',
                      width: DOCUMENT_DETAIL_COL_WIDTH.material,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: any, __: any, index: number) => (
                        <AntForm.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items?.[index] !== curr?.items?.[index]}>
                          {({ getFieldValue }: any) => {
                            const row = normalizeFormListItems<any>(getFieldValue('items'))[index];
                            const mid = row?.material_id ? Number(row.material_id) : null;
                            const fallback = mid && (row?.material_code || row?.material_name)
                              ? { value: mid, label: `${row.material_code || ''} - ${row.material_name || ''}`.trim() || String(mid) }
                              : undefined;
                            return (
                              <div className="uni-detail-material-cell quotation-material-cell" style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 8 }}>
                                <MaterialInventoryIndicator
                                  materialId={mid}
                                  requiredQuantity={Number(row?.required_quantity) || 0}
                                />
                                <div style={{ flex: 1, minWidth: 200 }}>
                                  <UniMaterialSelect
                                    name={[index, 'material_id']}
                                    listFieldKey={index}
                                    listFieldName="items"
                                    label=""
                                    placeholder={t('app.kuaizhizao.salesOrder.selectMaterial')}
                                    required
                                    size={DOCUMENT_DETAIL_CONTROL_SIZE}
                                    fillMapping={withMaterialLineFillMapping()}
                                    fallbackOption={fallback}
                                    formItemProps={{ style: { margin: 0 } }}
                                    showQuickCreate
                                    showAdvancedSearch
                                    skipFuzzyPinyinClientFilter
                                    hostResource="kuaizhizao:sales-order"
                                    sourceType={materialSourceType}
                                    onChange={(_val, material) => {
                                      if (!material || Array.isArray(material)) return;
                                      mergeMaterialsCache([material]);
                                      formRef.current?.setFieldValue(
                                        ['items', index, 'material_unit'],
                                        resolveMaterialScenarioUnit(material, 'sale'),
                                      );
                                      formRef.current?.setFieldValue(
                                        ['items', index, '_sourceType'],
                                        (material as any)?.sourceType || (material as any)?.source_type,
                                      );
                                      formRef.current?.setFieldValue(
                                        ['items', index, '_masterMaterialUuid'],
                                        material.uuid,
                                      );
                                      formRef.current?.setFieldValue(
                                        ['items', index, 'variant_attributes'],
                                        undefined,
                                      );
                                      void applySalesDocumentLineMaterialPricing(
                                        formRef.current,
                                        index,
                                        material,
                                        { materialList: materialsRef.current, asOfField: 'order_date' },
                                      );
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          }}
                        </AntForm.Item>
                      ),
                    },
                    {
                      title: t('app.kuaizhizao.salesOrder.variantAttributes'),
                      dataIndex: 'variant_attributes',
                      width: DOCUMENT_DETAIL_COL_WIDTH.variantAttributes,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: any, __: any, index: number) =>
                        formRef.current ? (
                          <OrderLineVariantAttributesCell
                            form={formRef.current}
                            rowIndex={index}
                            materials={materials}
                            onAttributesChange={(attrs) => refreshOrderLinePriceByVariant(index, attrs)}
                          />
                        ) : null,
                    },
                    ...buildDocumentDetailSpecModelFormColumns(t),
                    /* 数量组 */
                    ...buildDocumentLineDualQuantityPairColumns({
                      t,
                      getForm: () => formRef.current,
                      quantityField: 'required_quantity',
                      unitField: 'material_unit',
                      scenario: 'sale',
                      quantityPrecision: quantityDecimals,
                      width: 168,
                      columnSpread: DOCUMENT_DETAIL_NUM_COL,
                      onAfterQuantityChange: (index) => {
                        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, index, {
                          asOfField: 'order_date',
                          trigger: 'quantity',
                        });
                      },
                    }),
                    /* 价格组 */
                    {
                      title:
                        priceType === 'tax_inclusive'
                          ? t('app.kuaizhizao.salesOrder.unitPriceColumnTaxInclusive', currencyVars)
                          : t('app.kuaizhizao.salesOrder.unitPriceColumnTaxExclusive', currencyVars),
                      dataIndex: 'unit_price',
                      width: DOCUMENT_DETAIL_COL_WIDTH.unitPrice + 28,
                      ...DOCUMENT_DETAIL_NUM_COL,
                      render: (_: any, __: any, index: number) => (
                        <AntForm.Item
                          noStyle
                          shouldUpdate={(prev: any, curr: any) =>
                            prev?.items !== curr?.items ||
                            prev?.customer_id !== curr?.customer_id ||
                            prev?.currency_code !== curr?.currency_code
                          }
                        >
                          {({ getFieldValue }) => {
                            const row = normalizeFormListItems<any>(getFieldValue('items'))[index] ?? {};
                            const isGift = Boolean(row.is_gift);
                            const moneyPrefix = resolveDocumentCurrencyInputPrefix(getFieldValue('currency_code'));
                            return (
                              <>
                                <AntForm.Item name={[index, 'item_amount']} hidden>
                                  <InputNumber />
                                </AntForm.Item>
                                <AntForm.Item
                                  name={[index, 'unit_price']}
                                  style={{ margin: 0 }}
                                  rules={buildNumericFormRules('price', t)}
                                >
                                  <LineUnitPriceWithTrendTrigger
                                    side="sales"
                                    materialId={row.material_id}
                                    partnerId={getFieldValue('customer_id')}
                                    placeholder={
                                      priceType === 'tax_inclusive'
                                        ? t('app.kuaizhizao.salesOrder.unitPricePlaceholderTaxInclusive')
                                        : t('app.kuaizhizao.salesOrder.unitPricePlaceholder')
                                    }
                                    min={0}
                                    max={salesOrderPriceMax}
                                    precision={priceDecimals}
                                    prefix={moneyPrefix}
                                    size={DOCUMENT_DETAIL_CONTROL_SIZE}
                                    disabled={isGift}
                                  />
                                </AntForm.Item>
                              </>
                            );
                          }}
                        </AntForm.Item>
                      ),
                    },
                    {
                      title: (
                        <TaxRateBatchColumnTitle
                          onBatch={(num) => {
                            const items = normalizeFormListItems<any>(formRef.current?.getFieldValue('items'));
                            if (items.length === 0) return;
                            const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
                            const next = items.map((it: any) =>
                              applyDocumentLineTaxRateChange({
                                row: it,
                                qty: it.required_quantity,
                                newTaxRate: num,
                                priceType: pt,
                                priceDecimals,
                              }),
                            );
                            formRef.current?.setFieldsValue({ items: next });
                          }}
                        />
                      ),
                      dataIndex: 'tax_rate',
                      width: DOCUMENT_DETAIL_COL_WIDTH.taxRate,
                      ...DOCUMENT_DETAIL_NUM_COL,
                      onCell: () => ({ className: 'quotation-tax-rate-col' }),
                      render: (_: any, __: any, index: number) => <TaxRateDetailCell index={index} />,
                    },
                    ...(showTaxBreakdownColumns
                      ? [
                          {
                            title: t('app.kuaizhizao.salesOrder.exclAmount', currencyVars),
                            width: DOCUMENT_DETAIL_COL_WIDTH.exclAmount,
                            ...DOCUMENT_DETAIL_NUM_COL,
                            render: (_: any, __: any, index: number) => (
                              <AntForm.Item
                                noStyle
                                shouldUpdate={(prev: any, curr: any) =>
                                  prev?.items !== curr?.items || prev?.currency_code !== curr?.currency_code
                                }
                              >
                                {({ getFieldValue }: any) => {
                                  const items = normalizeFormListItems<any>(getFieldValue('items'));
                                  const row = items[index];
                                  const moneyPrefix = resolveDocumentCurrencyInputPrefix(getFieldValue('currency_code'));
                                  const line = resolveDocumentLineDisplayAmounts(
                                    {
                                      qty: row?.required_quantity,
                                      unit_price: row?.unit_price,
                                      tax_rate: row?.tax_rate,
                                      item_amount: row?.item_amount,
                                      is_gift: row?.is_gift,
                                    },
                                    priceType,
                                  );
                                  return (
                                    <AmountDisplay
                                      resource={SO}
                                      fieldName="amount_without_tax"
                                      value={line.excl}
                                      prefix={moneyPrefix}
                                      style={DOCUMENT_DETAIL_AMOUNT_STYLE}
                                    />
                                  );
                                }}
                              </AntForm.Item>
                            ),
                          },
                          {
                            title: t('app.kuaizhizao.salesOrder.taxAmount', currencyVars),
                            width: DOCUMENT_DETAIL_COL_WIDTH.taxAmount,
                            ...DOCUMENT_DETAIL_NUM_COL,
                            render: (_: any, __: any, index: number) => (
                              <AntForm.Item
                                noStyle
                                shouldUpdate={(prev: any, curr: any) =>
                                  prev?.items !== curr?.items || prev?.currency_code !== curr?.currency_code
                                }
                              >
                                {({ getFieldValue }: any) => {
                                  const items = normalizeFormListItems<any>(getFieldValue('items'));
                                  const row = items[index];
                                  const moneyPrefix = resolveDocumentCurrencyInputPrefix(getFieldValue('currency_code'));
                                  const line = resolveDocumentLineDisplayAmounts(
                                    {
                                      qty: row?.required_quantity,
                                      unit_price: row?.unit_price,
                                      tax_rate: row?.tax_rate,
                                      item_amount: row?.item_amount,
                                      is_gift: row?.is_gift,
                                    },
                                    priceType,
                                  );
                                  return (
                                    <AmountDisplay
                                      resource={SO}
                                      fieldName="tax_amount"
                                      value={line.tax}
                                      prefix={moneyPrefix}
                                      style={DOCUMENT_DETAIL_AMOUNT_STYLE}
                                    />
                                  );
                                }}
                              </AntForm.Item>
                            ),
                          },
                        ]
                      : []),
                    {
                      title: showTaxBreakdownColumns
                        ? t('app.kuaizhizao.salesOrder.inclAmount', currencyVars)
                        : t('app.kuaizhizao.salesOrder.exclAmount', currencyVars),
                      width: DOCUMENT_DETAIL_COL_WIDTH.lineAmount,
                      ...DOCUMENT_DETAIL_NUM_COL,
                      render: (_: any, __: any, index: number) => (
                        <AntForm.Item
                          noStyle
                          shouldUpdate={(prev: any, curr: any) =>
                            prev?.items !== curr?.items || prev?.currency_code !== curr?.currency_code
                          }
                        >
                          {({ getFieldValue }: any) => {
                            const items = normalizeFormListItems<any>(getFieldValue('items'));
                            const row = items[index];
                            const qty = Number(row?.required_quantity) || 0;
                            const moneyPrefix = resolveDocumentCurrencyInputPrefix(getFieldValue('currency_code'));
                            const line = resolveDocumentLineDisplayAmounts(
                              {
                                qty: row?.required_quantity,
                                unit_price: row?.unit_price,
                                tax_rate: row?.tax_rate,
                                item_amount: row?.item_amount,
                                is_gift: row?.is_gift,
                              },
                              priceType,
                            );
                            if (!showTaxBreakdownColumns) {
                              return (
                                <AmountDisplay
                                  resource={SO}
                                  fieldName="amount_without_tax"
                                  value={line.excl}
                                  prefix={moneyPrefix}
                                  style={DOCUMENT_DETAIL_AMOUNT_STYLE}
                                />
                              );
                            }
                            const totalIncl = line.incl;
                            const isEditing = editingIncl?.index === index;
                            const displayValue = isEditing ? editingIncl.value : totalIncl;
                            return (
                              <InputNumber
                                placeholder={t('app.kuaizhizao.salesOrder.inclAmountPlaceholder')}
                                min={0}
                                precision={amountDecimals}
                                prefix={moneyPrefix}
                                style={{ width: '100%' }}
                                size={DOCUMENT_DETAIL_CONTROL_SIZE}
                                value={displayValue}
                                onChange={(val) => {
                                  const v = val ?? null;
                                  editingInclValueRef.current = v;
                                  setEditingIncl({ index, value: v });
                                }}
                                onFocus={() => {
                                  setEditingIncl((prev) => (prev?.index === index ? prev : { index, value: totalIncl }));
                                  editingInclValueRef.current = totalIncl;
                                }}
                                onBlur={() => {
                                  const incl = editingInclValueRef.current;
                                  if (
                                    editingIncl?.index === index &&
                                    incl != null &&
                                    qty > 0 &&
                                    !documentLineInclMatchesDerived(
                                      incl,
                                      {
                                        qty: row?.required_quantity,
                                        unit_price: row?.unit_price,
                                        tax_rate: row?.tax_rate,
                                        item_amount: row?.item_amount,
                                        is_gift: row?.is_gift,
                                      },
                                      priceType,
                                    )
                                  ) {
                                    const applied = applyDocumentLineInclAmountEdit({
                                      qty,
                                      taxRate: row?.tax_rate,
                                      priceType,
                                      inclAmount: incl,
                                      priceDecimals,
                                    });
                                    const next = [...items];
                                    next[index] = markDocumentLineUnitPriceLocked(
                                      stripExclusiveUnitAnchor({
                                        ...row,
                                        unit_price: applied.unit_price,
                                        item_amount: applied.item_amount,
                                      }),
                                    );
                                    skipLineAmountResyncRef.current = true;
                                    formRef.current?.setFieldsValue({ items: next });
                                    queueMicrotask(() => {
                                      skipLineAmountResyncRef.current = false;
                                    });
                                  }
                                  setEditingIncl(null);
                                }}
                              />
                            );
                          }}
                        </AntForm.Item>
                      ),
                    },
                    /* 其他组（销售订单无行仓库组） */
                    {
                      title: t('app.kuaizhizao.salesOrder.deliveryDate'),
                      dataIndex: 'delivery_date',
                      width: DOCUMENT_DETAIL_COL_WIDTH.deliveryDate,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: any, __: any, index: number) => (
                        <AntForm.Item
                          name={[index, 'delivery_date']}
                          rules={[
                            {
                              validator: async (_, value) => {
                                const headerDelivery = coerceFormDate(formRef.current?.getFieldValue('delivery_date'));
                                if (coerceFormDate(value) != null || headerDelivery != null) return;
                                throw new Error(t('common.required'));
                              },
                            },
                            {
                              validator: async (_, value) => {
                                const deliveryDay = coerceFormDate(value);
                                if (!deliveryDay) return;
                                const orderDay = coerceFormDate(formRef.current?.getFieldValue('order_date'));
                                if (orderDay && deliveryDay.isBefore(orderDay, 'day')) {
                                  throw new Error(t('app.kuaizhizao.salesOrder.deliveryDateBeforeOrderDate'));
                                }
                              },
                            },
                          ]}
                          style={{ margin: 0 }}
                          getValueProps={(value) => ({ value: coerceFormDate(value) ?? undefined })}
                          normalize={(value) => coerceFormDate(value) ?? undefined}
                        >
                          <FutureDatePicker
                            size={DOCUMENT_DETAIL_CONTROL_SIZE}
                            style={DOCUMENT_DETAIL_DATE_PICKER_STYLE}
                            format="YYYY-MM-DD"
                            placeholder={t('components.uniQuery.datePlaceholder')}
                            allowClear
                            getForm={() => formRef.current}
                            baseFieldName="order_date"
                            t={t}
                            onApply={(date) =>
                              formRef.current?.setFieldValue?.(['items', index, 'delivery_date'], date)
                            }
                          />
                        </AntForm.Item>
                      ),
                    },
                    salesOrderLineCustomerOrderNoColumn,
                    ...buildDocumentDetailPartnerMaterialFormColumns(t, 'customer'),
                    {
                      title: t('app.kuaizhizao.sales.isGift'),
                      dataIndex: 'is_gift',
                      width: 72,
                      align: 'center' as const,
                      render: (_: any, __: any, index: number) => (
                        <AntForm.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
                          {({ getFieldValue }) => {
                            const items = normalizeFormListItems<any>(getFieldValue('items'));
                            const row = items[index] ?? {};
                            const materialId = row.material_id;
                            const material = materials.find((m: any) => m.id === Number(materialId));
                            const giftable = resolveMaterialGiftable(material);
                            return (
                              <AntForm.Item name={[index, 'is_gift']} valuePropName="checked" style={{ margin: 0 }}>
                                <Switch
                                  size="small"
                                  disabled={!materialId || !giftable}
                                  title={
                                    materialId && !giftable
                                      ? t('app.kuaizhizao.sales.materialNotGiftable')
                                      : undefined
                                  }
                                  onChange={(checked) => {
                                    const nextItems = [...items];
                                    const toggled = applyGiftToggleToLine(row, checked, material);
                                    const item_amount = recalcDocumentStoredLineAmount(
                                      {
                                        qty: toggled.required_quantity,
                                        unit_price: toggled.unit_price,
                                        tax_rate: toggled.tax_rate,
                                        is_gift: toggled.is_gift,
                                      },
                                      priceType,
                                    );
                                    nextItems[index] = { ...toggled, item_amount };
                                    formRef.current?.setFieldsValue({ items: nextItems });
                                  }}
                                />
                              </AntForm.Item>
                            );
                          }}
                        </AntForm.Item>
                      ),
                    },
                    buildDocumentLineAttachmentsFormColumn(
                      t,
                      DOCUMENT_LINE_ATTACHMENT_UPLOAD_CATEGORY.salesOrder,
                    ),
                    {
                      title: t('common.remark'),
                      dataIndex: 'notes',
                      width: DOCUMENT_DETAIL_COL_WIDTH.notes,
                      ...DOCUMENT_DETAIL_TEXT_COL,
                      render: (_: any, __: any, index: number) => (
                        <AntForm.Item name={[index, 'notes']} style={{ margin: 0 }}>
                          <Input placeholder={t('common.remark')} size={DOCUMENT_DETAIL_CONTROL_SIZE} />
                        </AntForm.Item>
                      ),
                    },
                  ];
              return (
                <>
      {salesOrderAuditModal}
                <DocumentDetailTableStyles />
                <UniTableDetail
                  name="items"
                  enableRowDragSort
                  title={t('app.kuaizhizao.salesOrder.orderItems')}
                  required
                  requiredMessage={t('app.kuaizhizao.salesOrder.itemsRequired')}
                  leftExtra={(
                    <PriceTypeSwitch
                      checked={priceType === 'tax_inclusive'}
                      onChange={handlePriceTypeChange}
                    />
                  )}
                  headerExtra={(
                    <Space size={8}>
                      <Button
                        type="default"
                        icon={<ImportOutlined />}
                        onClick={() => setImportModalVisible(true)}
                      >
                        {t('app.kuaizhizao.salesOrder.importItems')}
                      </Button>
                      <Button
                        type="default"
                        icon={<PlusOutlined />}
                        onClick={appendEmptyOrderItem}
                      >
                        {t('app.kuaizhizao.salesOrder.addItem')}
                      </Button>
                      <Button
                        type="default"
                        icon={<AppstoreAddOutlined />}
                        onClick={() => setMaterialPickerOpen(true)}
                      >
                        {t('app.kuaizhizao.salesOrder.selectProducts')}
                      </Button>
                    </Space>
                  )}
                  columns={orderDetailColumns}
                  disabledAdd
                  initialValue={() => ({
                    material_id: undefined,
                    material_code: '',
                    material_name: '',
                    material_spec: '',
                    material_unit: '',
                    required_quantity: 0,
                    delivery_date: coerceFormDate(formRef.current?.getFieldValue('delivery_date')) ?? undefined,
                    unit_price: 0,
                    tax_rate: 0,
                    variant_attributes: '',
                  })}
                  tableProps={DOCUMENT_DETAIL_TABLE_PROPS}
                />
                </>
              );
            }}
          </AntForm.Item>

        <FeeDetailsTable name="fee_details" label={t('app.kuaizhizao.salesOrder.feeDetailsFormLabel')} />

        <AntForm.Item
          noStyle
          shouldUpdate={(prev: any, curr: any) =>
            prev?.items !== curr?.items ||
            prev?.fee_details !== curr?.fee_details ||
            prev?.price_type !== curr?.price_type ||
            prev?.discount_amount !== curr?.discount_amount ||
            prev?.currency_code !== curr?.currency_code
          }
        >
          {({ getFieldValue }: { getFieldValue: (n: string) => any }) => (
            <DocumentAmountSummary
              variant="sales"
              getFieldValue={getFieldValue}
              quantityField="required_quantity"
              currencyCode={getFieldValue('currency_code') as string | undefined}
              baseCurrencyCode={salesOrderBaseCurrency}
            />
          )}
        </AntForm.Item>

        {/* 与费用明细同为明细区内子表：Form.Item 标签 + 虚线添加，不再单独 Card 板块 */}
        <AntForm.Item
          label={t('app.kuaizhizao.salesOrder.paymentPlan')}
          colon={false}
          style={{ marginBottom: 24 }}
        >
          <SalesOrderPaymentMilestonesFields
            formRef={formRef}
            t={t}
            amountDecimals={amountDecimals}
            bankAccountOptions={bankAccountOptions}
          />
        </AntForm.Item>

        <AntForm.Item
          label={t('app.kuaizhizao.salesOrder.termsSection')}
          colon={false}
          style={{ marginBottom: 24 }}
        >
          <SalesOrderContractTermsFields
            termGroupOptions={termGroupOptions}
            termsPreview={termsPreview}
            onTermGroupChange={(groupId) => void applyOrderTermGroupPreview(groupId)}
            t={t}
            termPlaceholderKeys={termPlaceholderKeys}
            termPlaceholderValues={termPlaceholderValues}
            onTermPlaceholderChange={handleOrderTermPlaceholderChange}
          />
        </AntForm.Item>

          <ProFormTextArea
            name="notes"
            label={t('common.remark')}
            placeholder={t('app.kuaizhizao.salesOrder.notesPlaceholder')}
          />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionAttachments')} marginBottom={0}>
          <DocumentAttachmentsField
            category="sales_order_attachments"
            label={false}
          />
      </DetailDrawerSection>
    </>
  );

  const salesOrderFormAuxModals = (
    <>
        <UniMaterialBatchPicker
          hostResource="kuaizhizao:sales-order"
          open={materialPickerOpen}
          zIndex={nestedElevatedPopupZIndex}
          onCancel={() => setMaterialPickerOpen(false)}
          onConfirm={async (selected) => {
            await appendOrderItemsFromMaterials(selected);
            setMaterialPickerOpen(false);
          }}
        />
        <Suspense fallback={null}>
          <LazyUniImport
            visible={importModalVisible}
            onCancel={() => setImportModalVisible(false)}
            onConfirm={handleItemImport}
            title={t('app.kuaizhizao.salesOrder.importItemsTitle')}
            headers={[t('app.kuaizhizao.salesOrder.materialCode'), t('app.kuaizhizao.salesOrder.spec'), t('common.unit'), t('common.quantity'), t('app.kuaizhizao.salesOrder.unitPrice', documentCurrencyTitleVars(undefined, t)), t('app.kuaizhizao.salesOrder.deliveryDate')]}
            exampleRow={['MAT001', 'Spec X', pickImportExampleValue(salesOrderLineUnitOptions, 'PCS'), '100', '1.5', '2026-03-01']}
            columnOptions={salesOrderLineImportColumnOptions}
          />
        </Suspense>
    </>
  );

  if (isFormPage) {
    const canCommitSubmit =
      isCreatePage ||
      isDraftStatus(formEditOrder?.status) ||
      isRejectedStatus(formEditOrder?.status);
    return (
      <>
        <DocumentFormPageLayout
          header={
            <>
            <Space align="center" size={8}>
              <Button
                type="text"
                icon={<ArrowLeftOutlined />}
                aria-label={t('common.back')}
                onClick={leaveSalesOrderFormPage}
              />
              <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                {isCreatePage
                  ? t('app.kuaizhizao.menu.sales-management.sales-orders.new')
                  : t('app.kuaizhizao.menu.sales-management.sales-orders.edit')}
              </Typography.Title>
            </Space>
            <Space wrap align="center">
              {isCreatePage && kuaiaiAvailable ? (
                <SalesOrderAiCreateTrigger
                  formRef={formRef}
                  customers={customers}
                  materials={materials}
                  users={users}
                  onCustomersChange={setCustomers}
                  onMaterialsChange={setMaterials}
                />
              ) : null}
              <DocumentFormPageHeaderActions
                onCancel={leaveSalesOrderFormPage}
                onSaveDraft={() => void handleSaveDraft()}
                onPrimarySubmit={() => void handleSaveDraft()}
                isCreatePage={isCreatePage}
                showSaveDraft={false}
                canSubmitAfterSave={false}
                showCommitSubmit={canCommitSubmit}
                onCommitSubmit={() => {
                  commitAfterSaveRef.current = true;
                  triggerSalesOrderFormSubmit();
                }}
              />
            </Space>
            </>
          }
        >
          <div className="form-modal-content-inner">
              {isCreatePage && !createFormSeed ? (
                <Alert
                  type="error"
                  showIcon
                  title={t('app.kuaizhizao.documentFlow.draftMissing')}
                />
              ) : (
              <ProForm
                key={isCreatePage ? `sales-order-create:${location.search}` : `sales-order-edit:${editRouteId ?? ''}`}
                formRef={formRef}
                layout="vertical"
                submitter={false}
                scrollToFirstError
                onValuesChange={handleSalesOrderFormValuesChange}
                onFinish={async () => {
                  setModalSubmitting(true);
                  try {
                    const commit = commitAfterSaveRef.current;
                    commitAfterSaveRef.current = false;
                    const values = formRef.current?.getFieldsValue(true);
                    await handleSaveInternal(values, { commit });
                  } finally {
                    setModalSubmitting(false);
                  }
                }}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const text = first?.errors?.filter(Boolean)[0];
                  messageApi.error(text || t('components.layoutTemplates.formModal.checkFormHint'));
                }}
                initialValues={isCreatePage ? createFormSeed ?? undefined : undefined}
              >
                {salesOrderFormItemContent}
              </ProForm>
              )}
            </div>
        </DocumentFormPageLayout>
        {salesOrderInitiatorModal}
        {salesOrderFormAuxModals}
      </>
    );
  }

  return (
    <>
      <style>{`
        .sales-order-row-overdue td.ant-table-cell {
          background: var(--ant-color-warning-bg) !important;
        }
      `}</style>
      <ListPageTemplate statCards={statCards}>
        <SalesOrderIndicatorsProvider>
        <UniTable
          columnPersistenceId={salesOrderListPersistenceId}
          tanstackQuery={{
            queryKeyPrefix: [SALES_ORDER_TABLE_CACHE_ID],
          }}
          params={{ list_scope: listScopeFilter }}
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          onTableDataChange={handleTableDataChange}
          formRef={tableSearchFormRef}
          headerTitle={t('app.kuaizhizao.salesOrder.title')}
          viewTypes={['table', 'detailTable', 'help']}
          defaultViewType={viewTypeState === 'help' ? 'table' : viewTypeState}
          onViewTypeChange={(v) => {
            const nextMode = v === 'table' ? 'order' : 'detail';
            dataViewModeRef.current = nextMode;
            setViewTypeState(v as 'table' | 'detailTable' | 'help');
            setTimeout(() => actionRef.current?.reload(), 0);
          }}
          detailTableColumns={detailColumns}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.salesOrder)}
          actionRef={actionRef}
          options={{
            setting: {
              extra: (
                <UniTableColumnSettingSwitch
                  checked={highlightDeliveryOverdue}
                  onChange={setHighlightDeliveryOverdue}
                  label={t('app.kuaizhizao.salesOrder.highlightOverdue')}
                />
              ),
            },
          }}
          toolBarButtonSize="middle"
          beforeSearchButtons={
            <Space size={8} wrap>
              <ThemedSegmented
                key="sales-order-list-scope"
                surfaceBackground
                size="medium"
                value={listScopeFilter}
                onChange={(v) => setListScopeFilter(v as SalesOrderListScope)}
                options={[
                  { label: t('app.kuaizhizao.salesOrder.listScopeAll'), value: 'all' },
                  { label: t('app.kuaizhizao.salesOrder.listScopeMine'), value: 'mine' },
                  { label: t('app.kuaizhizao.salesOrder.listScopeDepartment'), value: 'department' },
                ]}
              />
              <SalesDocumentSalesmanListFilter
                value={salesmanFilterId}
                onChange={handleSalesmanFilterChange}
                loadOptions={loadSalesmanFilterOptions}
                reloadToken={listScopeFilter}
              />
            </Space>
          }
          columns={columns}
          rowKey={dataViewMode === 'detail' ? '_rowKey' : 'id'}
          rowClassName={(record) => {
            if (!highlightDeliveryOverdue) return '';
            if (dataViewMode === 'order') {
              return isSalesOrderDeliveryOverdue(record as SalesOrder, auditEnabled) ? 'sales-order-row-overdue' : '';
            }
            return isSalesOrderLineDeliveryOverdue(record as SalesOrderItemRow, auditEnabled)
              ? 'sales-order-row-overdue'
              : '';
          }}
          request={async (params: any, sort: any, _filter: any, searchFormValues: any, meta?: UniTableRequestMeta): Promise<any> => {
            const isPrefetch = meta?.purpose === 'prefetch';
            // 订单视图「明细」预览列与明细表格扁平行都依赖 items；须始终 include_items
            //（对标报价单/采购订单列表），禁止仅在 detail 视图才带上导致预览全为「-」）
            const apiParams = resolveSalesOrderListApiParams(params, sort, searchFormValues, {
              salesmanId: resolveListSalesmanId(salesmanFilterIdRef.current, searchFormValues),
              includeItems: true,
            }) as SalesOrderListParams;

            const toFlatRows = (orders: SalesOrder[], writeRowKeyMap: boolean): SalesOrderItemRow[] => {
              const map = new Map<string, number>();
              const flatRows: SalesOrderItemRow[] = [];
              for (const order of orders) {
                const lifecycle = getSalesOrderLifecycle(order as SalesOrder, auditEnabled, t);
                const stageName = lifecycle.stageName ?? order.status ?? '草稿';
                const items = order.items ?? [];
                if (items.length === 0) {
                  const rowKey = `order-${order.id}-empty`;
                  map.set(rowKey, order.id ?? 0);
                  flatRows.push({
                    _rowKey: rowKey,
                    _lifecycleStage: stageName,
                    sales_order_id: order.id ?? 0,
                    order_code: order.order_code,
                    customer_name: order.customer_name,
                    order_date: order.order_date,
                    order_delivery_date: order.delivery_date,
                    total_quantity: order.total_quantity,
                    total_amount: order.total_amount,
                    delivery_progress: order.delivery_progress,
                    pushed_work_order_quantity: order.pushed_work_order_quantity,
                    remaining_push_quantity: order.remaining_push_quantity,
                    work_order_push_progress: order.work_order_push_progress,
                    status: order.status,
                    review_status: order.review_status,
                    pushed_to_computation: order.pushed_to_computation,
                    has_shippable_products: order.has_shippable_products,
                    shippable_quantity: order.shippable_quantity,
                    lifecycle: order.lifecycle,
                    invoice_progress: order.invoice_progress,
                    material_code: '-',
                    material_name: '-',
                    required_quantity: 0,
                    delivery_date: order.delivery_date ?? '',
                    currency_code: order.currency_code,
                  } as SalesOrderItemRow);
                } else {
                  items.forEach((item: SalesOrderItem, idx: number) => {
                    const rowKey = item.id
                      ? `order-${order.id}-item-${item.id}`
                      : `order-${order.id}-idx-${idx}`;
                    map.set(rowKey, order.id ?? 0);
                    flatRows.push({
                      ...item,
                      _rowKey: rowKey,
                      _lifecycleStage: stageName,
                      sales_order_id: order.id ?? 0,
                      order_code: order.order_code,
                      customer_name: order.customer_name,
                      order_date: order.order_date,
                      order_delivery_date: order.delivery_date,
                      total_quantity: order.total_quantity,
                      total_amount: order.total_amount,
                      delivery_progress: order.delivery_progress,
                      pushed_work_order_quantity: order.pushed_work_order_quantity,
                      remaining_push_quantity: order.remaining_push_quantity,
                      work_order_push_progress: order.work_order_push_progress,
                      status: order.status,
                      review_status: order.review_status,
                      pushed_to_computation: order.pushed_to_computation,
                      has_shippable_products: order.has_shippable_products,
                      shippable_quantity: order.shippable_quantity,
                      lifecycle: order.lifecycle,
                      invoice_progress: order.invoice_progress,
                      material_code: item.material_code ?? '',
                      material_name: item.material_name ?? '',
                      material_spec: item.material_spec ?? '',
                      material_unit: item.material_unit ?? '',
                      required_quantity: item.required_quantity ?? item.order_quantity ?? 0,
                      unit_price: item.unit_price,
                      tax_rate: item.tax_rate,
                      item_amount: item.item_amount,
                      delivered_quantity: item.delivered_quantity,
                      remaining_quantity: item.remaining_quantity,
                      delivery_date: item.delivery_date ?? order.delivery_date ?? '',
                      currency_code: order.currency_code,
                    } as SalesOrderItemRow);
                  });
                }
              }
              if (writeRowKeyMap) {
                rowKeyToOrderIdRef.current = map;
              }
              return flatRows;
            };

            const formatOrdersListResponse = async (orders: SalesOrder[], total: number) => {
              const mode = dataViewModeRef.current;
              if (mode === 'order') {
                if (!isPrefetch) {
                  const map = new Map<string, number>();
                  orders.forEach(o => {
                    if (o.id) map.set(String(o.id), o.id);
                  });
                  rowKeyToOrderIdRef.current = map;
                }
                const data = isPrefetch
                  ? orders
                  : await enrichSalesOrderRecordsWithCustomFields(orders);
                return { data, success: true, total };
              }
              return { data: toFlatRows(orders, !isPrefetch), success: true, total };
            };

            try {
              const response = await listSalesOrders(apiParams);
              const orders: SalesOrder[] = Array.isArray(response)
                ? response
                : (response as any).data || [];
              const total: number = (response as any).total ?? orders.length;
              if (!isPrefetch) {
                cacheListOrdersForBatch(orders);
              }
              return formatOrdersListResponse(orders, total);
            } catch (error: any) {
              messageApi.error(error?.message || t('app.kuaizhizao.salesOrder.getListFailed'));
              return { data: [], success: false, total: 0 };
            }
          }}
          showAdvancedSearch={true}
          skipFuzzyPinyinClientFilter
          enableRowSelection={viewTypeState !== 'detailTable'}
          showCreateButton={false}
          createButtonText={t('app.kuaizhizao.salesOrder.create')}
          onCreate={handleCreate}
          toolBarRender={() => salesOrderToolbarRenderItems}
          showDeleteButton={viewTypeState !== 'detailTable'}
          deleteButtonText={t('common.delete')}
          onDelete={handleBatchDelete}
          deleteConfirmTitle={t('app.kuaizhizao.salesOrder.confirmDelete')}
          deleteConfirmDescription={(count) => t('app.kuaizhizao.salesOrder.deleteConfirm', { count })}
          toolBarActionsAfterBatch={
            viewTypeState !== 'detailTable'
              ? [
                  <UniBatchMenuButton
                    key="sales-order-close-reopen"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={salesOrderBatchExtraMenuItems}
                    buttonText={t('common.more')}
                  />,
                  <UniBatchMenuButton
                    key="sales-order-batch-actions"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={salesOrderToolbarBatchMenuItems}
                    buttonText={t('components.uniBatch.batchActions')}
                    appendAuditDetail={false}
                  />,
                ]
              : []
          }
          rightToolBarActionsBeforeExport={[
            <Tooltip
              key="sales-order-batch-print-tip"
              title={
                selectedOrdersForBatch.length === 1 &&
                selectedOrdersForBatch[0]?.capabilities?.print?.allowed !== true
                  ? salesOrderCapabilityReasonMessage(
                      selectedOrdersForBatch[0]?.capabilities?.print?.reason,
                      t,
                    ) || t('components.uniAction.print')
                  : t('components.uniAction.print')
              }
            >
              <span>
                <UniCapabilityBatchButton
                  key="sales-order-batch-print"
                  selectedRowKeys={selectedRowKeys}
                  selectedRecords={selectedOrdersForBatch}
                  capabilityKey="print"
                  permAllowed={salesOrderPerms.canPrint}
                  batchAllowed={(records, perm) =>
                    Boolean(perm) && records.some((record) => record.capabilities?.print?.allowed === true)
                  }
                  singleOnly
                  notAllowedMessage={
                    selectedOrdersForBatch.length === 1
                      ? salesOrderCapabilityReasonMessage(
                          selectedOrdersForBatch[0]?.capabilities?.print?.reason,
                          t,
                        ) || undefined
                      : undefined
                  }
                  onRun={async (id) => {
                    openPrint({ documentType: 'sales_order', documentId: id });
                  }}
                  resolveId={(key, record) => resolveSalesOrderBatchId(key, record)}
                  labels={{
                    single: t('components.uniAction.print'),
                    batch: t('components.uniAction.print'),
                  }}
                  icon={<PrinterOutlined />}
                  size="medium"
                />
              </span>
            </Tooltip>,
          ]}
          // 表头固定；scroll.y 由 UniTable 全局常量模板自动计算（统一行为）
          sticky
          showImportButton={true}
          onImport={handleImport}
          showExportButton
          onExport={async (type, keys, pageData) => {
            try {
              const exportCtx = {
                t,
                auditEnabled,
                dictionaryLabels: {
                  CURRENCY: salesOrderImportDict.packs.CURRENCY?.labelByCode,
                  SHIPPING_METHOD: Object.fromEntries(
                    shippingMethodOptions.map((o) => [o.value, o.label]),
                  ),
                },
              };
              let flatRows: Array<Record<string, unknown>>;
              if (type === 'currentPage' && pageData?.length) {
                const first = pageData[0] as Record<string, unknown>;
                flatRows = isSalesOrderFlatExportRow(first)
                  ? (pageData as Array<Record<string, unknown>>)
                  : flattenSalesOrdersForExport(pageData as SalesOrder[]);
              } else {
                const orders = await fetchAllListItems((p) =>
                  listSalesOrders({
                    ...p,
                    include_items: true,
                    list_scope: listScopeFilter,
                  }),
                );
                flatRows = flattenSalesOrdersForExport(orders);
              }
              const toExport =
                type === 'selected' && keys?.length
                  ? filterFlatRowsByExportKeys(flatRows, keys)
                  : flatRows;
              if (toExport.length === 0) {
                messageApi.warning(t('common.exportNoData'));
                return;
              }
              await exportSalesOrderItemsXlsx(
                toExport,
                `sales-order-items-${todaySiteDateString()}.xlsx`,
                exportCtx,
              );
              messageApi.success(t('app.kuaizhizao.salesOrder.exportSuccess', { count: toExport.length }));
            } catch (error: any) {
              messageApi.error(error?.message || t('common.exportFailed'));
            }
          }}
          showSyncButton={toolbarSyncPush.hubVisible}
          onSync={() => undefined}
          syncToolbarExtra={
            toolbarSyncPush.hubVisible
              ? () => (
                  <SyncPushHubButton
                    syncEnabled={toolbarSyncPush.syncEnabled}
                    pushEnabled={toolbarSyncPush.pushEnabled}
                    historySourceType="sales_order"
                    historyTargetProfiles={['kingdee_sal_saleorder']}
                    size="middle"
                    wrapButton={(hubButton) => (
                      <SyncFreshnessBadge
                        getBinding={loadSalesOrderSyncBinding}
                        refreshKey={syncFreshnessKey}
                      >
                        {hubButton}
                      </SyncFreshnessBadge>
                    )}
                    renderSyncPanel={({ active, close }) => (
                      <SalesOrderSyncFromSourceModal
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
                      <SalesOrderDocumentPushPanel
                        embedded
                        open={active}
                        onClose={close}
                        orderIds={resolveOrderIdsFromRowKeys(selectedRowKeys)}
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
          importHeaders={salesOrderListImportTemplate.importHeaders}
          importExampleRow={salesOrderListImportTemplate.importExampleRow}
          importColumnOptions={salesOrderListImportTemplate.importColumnOptions}
          importFieldMap={salesOrderListImportTemplate.importHeaderMap}
        />
        </SalesOrderIndicatorsProvider>
      </ListPageTemplate>

      <SalesOrderDetailDrawer
        open={drawerVisible}
        loading={detailLoading}
        error={detailError}
        onRetry={
          pendingDetailIdRef.current != null
            ? () => {
                void handleDetail([pendingDetailIdRef.current!]);
              }
            : undefined
        }
        order={currentSalesOrder}
        auditRequired={auditEnabled}
        trackingRefreshKey={trackingRefreshKey}
        shippingMethodOptions={shippingMethodOptions}
        feeTypeOptions={feeTypeOptions}
        customFields={salesOrderListCustomFields}
        customFieldValues={salesOrderDetailCustomFieldValues}
        zIndex={salesOrderDetailDrawerZIndex}
        onClose={() => {
          setDrawerVisible(false);
          setDetailLoading(false);
          setDetailError(null);
          pendingDetailIdRef.current = null;
          resetSalesOrderDetailFieldValues();
        }}
        onWorkflowSuccess={() => {
          invalidateMenuBadge();
          invalidateStatistics();
          refreshDrawerOrder(currentSalesOrder?.id);
        }}
        onAttachmentsUpdated={(updated) => {
          setCurrentSalesOrder(updated);
          void actionRef.current?.reload?.();
        }}
        extra={
          currentSalesOrder ? (
            <Space size="small">
              <Button icon={<BellOutlined />} onClick={handleOpenReminder}>
                {t('app.kuaizhizao.salesOrder.reminder')}
              </Button>
              {!detailCapabilityGates.update.disabled && (
                <Button
                  icon={<EditOutlined />}
                  onClick={() => {
                    setDrawerVisible(false);
                    handleEdit([currentSalesOrder.id!]);
                  }}
                >
                  {t('common.edit')}
                </Button>
              )}
              {!detailCapabilityGates.delete.disabled && (
                <ActionConfirmPopconfirm
                  title={t('app.kuaizhizao.salesOrder.confirmDelete')}
                  description={t('app.kuaizhizao.salesOrder.deleteConfirm', { count: 1 })}
                  okType="danger"
                  onConfirm={() => executeDeleteSingle(currentSalesOrder.id!)}
                >
                  <Button danger icon={<DeleteOutlined />} onClick={(e) => e.stopPropagation()}>
                    {t('common.delete')}
                  </Button>
                </ActionConfirmPopconfirm>
              )}
              <UniWorkflowActions
                {...rowActionKind('skip')}
                record={currentSalesOrder}
                entityName={t('app.kuaizhizao.salesOrder.entityName')}
                entityType="sales_order"
                unifiedAudit
                resourcePrefix="kuaizhizao:sales-order"
                theme="default"
                onSuccess={() => {
                  invalidateMenuBadge();
                  invalidateStatistics();
                  refreshDrawerOrder(currentSalesOrder?.id);
                }}
                confirmMessages={{
                  submit: isManualAuditEnabled(currentSalesOrder.audit)
                    ? t('app.kuaizhizao.salesOrder.submitConfirmAudit')
                    : t('app.kuaizhizao.salesOrder.submitConfirmAuto'),
                }}
              />
              {currentSalesOrder.id != null && (
                <Tooltip
                  title={
                    detailCapabilityGates.print.disabled
                      ? detailCapabilityGates.print.title || t('components.uniAction.print')
                      : t('components.uniAction.print')
                  }
                >
                  <Button
                    icon={<PrinterOutlined />}
                    disabled={detailCapabilityGates.print.disabled}
                    onClick={() =>
                      !detailCapabilityGates.print.disabled &&
                      openPrint({
                        documentType: 'sales_order',
                        documentId: currentSalesOrder.id!,
                      })
                    }
                  >
                    {t('components.uniAction.print')}
                  </Button>
                </Tooltip>
              )}
            </Space>
          ) : null
        }
      />

      <UniPullQueryModal<QuotationSalesOrderPullLine>
        title={pullFromQuotationAction.label}
        open={pullFromQuotationQuery.open}
        zIndex={elevatedModalZIndex}
        onCancel={pullFromQuotationQuery.closeModal}
        onOk={pullFromQuotationQuery.handleConfirm}
        okText={t('app.kuaizhizao.salesOrder.create')}
        rowKey="id"
        columns={pullQuotationColumns}
        dataSource={pullFromQuotationQuery.dataSource}
        loading={pullFromQuotationQuery.loading}
        confirmLoading={pullFromQuotationQuery.confirmLoading}
        selectionType={pullFromQuotationQuery.selectionType}
        selectedRowKeys={pullFromQuotationQuery.selectedRowKeys}
        selectedRows={pullFromQuotationQuery.selectedRows}
        onSelectedRowKeysChange={pullFromQuotationQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromQuotationQuery.isRowDisabled}
        searchDraft={pullFromQuotationQuery.searchDraft}
        onSearchDraftChange={pullFromQuotationQuery.setSearchDraft}
        onSearchApply={pullFromQuotationQuery.handleSearchApply}
        onSearchClear={pullFromQuotationQuery.handleSearchClear}
        appliedKeyword={pullFromQuotationQuery.appliedKeyword}
        page={pullFromQuotationQuery.page}
        pageSize={pullFromQuotationQuery.pageSize}
        total={pullFromQuotationQuery.total}
        onPageChange={pullFromQuotationQuery.handlePageChange}
        scopeOptions={pullFromQuotationQuery.scopeOptions}
        scope={pullFromQuotationQuery.scope}
        onScopeChange={pullFromQuotationQuery.handleScopeChange}
        searchPlaceholder={t('app.kuaizhizao.purchaseOrder.pull.searchPlaceholder')}
        getRowLabel={(row) => [row.quotation_code, row.material_code].filter(Boolean).join(' ')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.quotation.import.code')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceQuotationId}
            options={pullSourceQuotationOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceQuotationIdRef.current = next;
              setPullSourceQuotationId(next);
              pullFromQuotationQuery.handleSearchApply(pullFromQuotationQuery.appliedKeyword);
            }}
          />
        )}
        emptyText={t('app.kuaizhizao.salesOrder.noQuotationAvailable')}
        emptySearchText={t('app.kuaizhizao.salesOrder.quotationNotFound')}
      />

      <UniPullQueryModal<SalesContractSalesOrderPullLine>
        title={pullFromSalesContractAction.label}
        open={pullFromSalesContractQuery.open}
        zIndex={elevatedModalZIndex}
        onCancel={pullFromSalesContractQuery.closeModal}
        onOk={pullFromSalesContractQuery.handleConfirm}
        okText={t('app.kuaizhizao.salesOrder.create')}
        rowKey="id"
        columns={pullSalesContractColumns}
        dataSource={pullFromSalesContractQuery.dataSource}
        loading={pullFromSalesContractQuery.loading}
        confirmLoading={pullFromSalesContractQuery.confirmLoading}
        selectionType={pullFromSalesContractQuery.selectionType}
        selectedRowKeys={pullFromSalesContractQuery.selectedRowKeys}
        selectedRows={pullFromSalesContractQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesContractQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromSalesContractQuery.isRowDisabled}
        searchDraft={pullFromSalesContractQuery.searchDraft}
        onSearchDraftChange={pullFromSalesContractQuery.setSearchDraft}
        onSearchApply={pullFromSalesContractQuery.handleSearchApply}
        onSearchClear={pullFromSalesContractQuery.handleSearchClear}
        appliedKeyword={pullFromSalesContractQuery.appliedKeyword}
        page={pullFromSalesContractQuery.page}
        pageSize={pullFromSalesContractQuery.pageSize}
        total={pullFromSalesContractQuery.total}
        onPageChange={pullFromSalesContractQuery.handlePageChange}
        scopeOptions={pullFromSalesContractQuery.scopeOptions}
        scope={pullFromSalesContractQuery.scope}
        onScopeChange={pullFromSalesContractQuery.handleScopeChange}
        searchPlaceholder={t('app.kuaizhizao.purchaseOrder.pull.searchPlaceholder')}
        getRowLabel={(row) => [row.contract_code, row.material_code].filter(Boolean).join(' ')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.salesContract.contractCode')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceContractId}
            options={pullSourceContractOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceContractIdRef.current = next;
              setPullSourceContractId(next);
              pullFromSalesContractQuery.handleSearchApply(pullFromSalesContractQuery.appliedKeyword);
            }}
          />
        )}
        emptyText={t('components.uniPullQuery.empty')}
        emptySearchText={t('components.uniPullQuery.emptySearch')}
      />

      <UniPullQueryModal<SalesReviewSalesOrderPullLine>
        title={pullFromSalesReviewAction.label}
        open={pullFromSalesReviewQuery.open}
        zIndex={elevatedModalZIndex}
        onCancel={pullFromSalesReviewQuery.closeModal}
        onOk={pullFromSalesReviewQuery.handleConfirm}
        okText={t('app.kuaizhizao.salesOrder.create')}
        rowKey="id"
        columns={pullSalesReviewColumns}
        dataSource={pullFromSalesReviewQuery.dataSource}
        loading={pullFromSalesReviewQuery.loading}
        confirmLoading={pullFromSalesReviewQuery.confirmLoading}
        selectionType={pullFromSalesReviewQuery.selectionType}
        selectedRowKeys={pullFromSalesReviewQuery.selectedRowKeys}
        selectedRows={pullFromSalesReviewQuery.selectedRows}
        onSelectedRowKeysChange={pullFromSalesReviewQuery.handleSelectedRowKeysChange}
        isRowDisabled={pullFromSalesReviewQuery.isRowDisabled}
        searchDraft={pullFromSalesReviewQuery.searchDraft}
        onSearchDraftChange={pullFromSalesReviewQuery.setSearchDraft}
        onSearchApply={pullFromSalesReviewQuery.handleSearchApply}
        onSearchClear={pullFromSalesReviewQuery.handleSearchClear}
        appliedKeyword={pullFromSalesReviewQuery.appliedKeyword}
        page={pullFromSalesReviewQuery.page}
        pageSize={pullFromSalesReviewQuery.pageSize}
        total={pullFromSalesReviewQuery.total}
        onPageChange={pullFromSalesReviewQuery.handlePageChange}
        scopeOptions={pullFromSalesReviewQuery.scopeOptions}
        scope={pullFromSalesReviewQuery.scope}
        onScopeChange={pullFromSalesReviewQuery.handleScopeChange}
        searchPlaceholder={t('app.kuaizhizao.purchaseOrder.pull.searchPlaceholder')}
        getRowLabel={(row) => [row.review_code, row.material_code].filter(Boolean).join(' ')}
        filterExtra={(
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t('app.kuaizhizao.salesReview.colReviewCode')}
            style={{ width: 220, flexShrink: 0 }}
            value={pullSourceReviewId}
            options={pullSourceReviewOptions}
            onChange={(value) => {
              const nextId = Number(value);
              const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
              pullSourceReviewIdRef.current = next;
              setPullSourceReviewId(next);
              pullFromSalesReviewQuery.handleSearchApply(pullFromSalesReviewQuery.appliedKeyword);
            }}
          />
        )}
        emptyText={t('components.uniPullQuery.empty')}
        emptySearchText={t('components.uniPullQuery.emptySearch')}
      />

      <SalesOrderSyncFromSourceModal
        open={syncModalVisible}
        zIndex={elevatedModalZIndex}
        onClose={() => setSyncModalVisible(false)}
        onComplete={handleSyncComplete}
      />

      {/* 提醒弹窗 */}
      <Modal
        title={t('app.kuaizhizao.salesOrder.reminderModalTitle')}
        open={reminderModalOpen}
        zIndex={elevatedModalZIndex}
        onCancel={() => setReminderModalOpen(false)}
        onOk={handleReminderSubmit}
        okText={t('app.kuaizhizao.salesOrder.reminderSend')}
        cancelText={t('common.cancel')}
        confirmLoading={reminderSubmitting}
        destroyOnHidden
      >
        <AntForm form={reminderForm} layout="vertical" style={{ marginTop: 16 }}>
          <UniUserSelect
            name="recipient_user_uuid"
            label={t('app.kuaizhizao.salesOrder.reminderRecipient')}
            placeholder={t('app.kuaizhizao.salesOrder.reminderRecipientPlaceholder')}
            required
            rules={[
              { required: true, message: t('app.kuaizhizao.salesOrder.reminderRecipientRequired') },
            ]}
          />
          <AntForm.Item
            name="action_type"
            label={t('app.kuaizhizao.salesOrder.reminderAction')}
            rules={[{ required: true, message: t('app.kuaizhizao.salesOrder.reminderActionRequired') }]}
          >
            <Select
              placeholder={t('app.kuaizhizao.salesOrder.reminderActionPlaceholder')}
              options={[
                { value: 'review', label: t('app.kuaizhizao.salesOrder.reminderActionReview') },
                { value: 'delivery', label: t('app.kuaizhizao.salesOrder.reminderActionDelivery') },
                { value: 'invoice', label: t('app.kuaizhizao.salesOrder.reminderActionInvoice') },
                { value: 'follow_up', label: t('app.kuaizhizao.salesOrder.reminderActionFollowUp') },
                { value: 'other', label: t('app.kuaizhizao.salesOrder.reminderActionOther') },
              ]}
            />
          </AntForm.Item>
          <AntForm.Item name="remarks" label={t('common.remark')}>
            <Input.TextArea rows={3} placeholder={t('app.kuaizhizao.salesOrder.remarksPlaceholder')} maxLength={500} showCount />
          </AntForm.Item>
        </AntForm>
      </Modal>

      {/* 下推预览弹窗 */}
      <Modal
        title={
          pushPreviewAction
            ? resolvePushPreviewModalTitle(pushPreviewAction.targetType)
            : ''
        }
        open={pushPreviewOpen}
        zIndex={elevatedModalZIndex}
        onCancel={() => {
          setPushPreviewOpen(false);
          setPushPreviewData(null);
          setPushPreviewAction(null);
          setWorkOrderSelectedItemIds([]);
          setWorkOrderPushQuantities({});
          setWorkOrderSelectedWorkCenters({});
          setWorkOrderPushMode('draft');
          setWorkOrderGranularity('grouped');
          setPushShipmentNoticeWarehouseOptions([]);
          setPushShipmentNoticeLineWh({});
          setPushReturnLineBatch({});
          setPushReturnLineSerial({});
          setPushDeliveryNotes('');
        }}
        okText={t('app.kuaizhizao.salesOrder.confirmPush')}
        cancelText={t('common.cancel')}
        width={1200}
        confirmLoading={pushPreviewConfirming}
        onOk={handlePushPreviewConfirm}
        okButtonProps={{
          disabled:
            pushPreviewLoading ||
            !pushPreviewData ||
            (!!pushPreviewData?.has_blocking_issues && !!pushPreviewData?.blocking_reason) ||
            (pushPreviewData?.target_type === 'receipt' && !(pushPrepaymentAmount > 0)),
        }}
      >
        {pushPreviewLoading ? (
          <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
          </div>
        ) : pushPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{pushPreviewData.summary}</p>
            {pushPreviewData.has_blocking_issues && pushPreviewData.blocking_reason ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={
                  salesOrderCapabilityReasonMessage(pushPreviewData.blocking_reason, t) ||
                  t('app.kuaizhizao.salesOrder.pushFailed')
                }
              />
            ) : null}
            {pushPreviewData.target_type === 'receipt' && !pushPreviewData.has_blocking_issues ? (
              <div style={{ marginBottom: 12 }}>
                <div style={{ marginBottom: 8 }}>
                  {t('app.kuaizhizao.salesOrder.pushPrepaymentAmount')}
                </div>
                <InputNumber
                  style={{ width: 280 }}
                  min={0.01}
                  precision={2}
                  value={pushPrepaymentAmount > 0 ? pushPrepaymentAmount : undefined}
                  onChange={(v) => setPushPrepaymentAmount(Number(v) || 0)}
                />
              </div>
            ) : null}
            {pushPreviewData.target_type === 'work_order' && (
              <div style={{ marginBottom: 10 }}>
                <Space>
                  <span>{t('app.kuaizhizao.salesOrder.pushModeLabel')}</span>
                  <Segmented
                    size="medium"
                    value={workOrderPushMode}
                    onChange={(val) => setWorkOrderPushMode(val as 'draft' | 'confirm')}
                    options={[
                      { label: t('app.kuaizhizao.salesOrder.pushModeDraft'), value: 'draft' },
                      { label: t('app.kuaizhizao.salesOrder.pushModeConfirm'), value: 'confirm' },
                    ]}
                  />
                  <span>{t('app.kuaizhizao.salesOrder.workOrderTypeLabel')}</span>
                  <Segmented
                    size="medium"
                    value={workOrderGranularity}
                    onChange={(val) => setWorkOrderGranularity(val as 'grouped' | 'peer_group')}
                    options={[
                      { label: t('app.kuaizhizao.salesOrder.workOrderTypeGrouped'), value: 'grouped' },
                      { label: t('app.kuaizhizao.salesOrder.workOrderTypePerUnit'), value: 'peer_group' },
                    ]}
                  />
                </Space>
              </div>
            )}
            {pushPreviewData.plan_name_preview && (
              <p style={{ marginBottom: 8, color: 'var(--ant-color-text-secondary)' }}>
                {t('app.kuaizhizao.salesOrder.planName')}：{pushPreviewData.plan_name_preview}
              </p>
            )}
            {pushPreviewData.target_type === 'work_order' && pushPreviewData.has_blocking_issues ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 8 }}
                title={t('app.kuaizhizao.salesOrder.masterDataMissingAlert')}
              />
            ) : null}
            {pushPreviewData.target_type === 'work_order' && pushPreviewData.bom_multi_version_allowed ? (
              workOrderBomMaterialsLoading ? (
                <div style={{ marginBottom: 12 }}>
                  <Spin size="small" /> {t('app.kuaizhizao.salesOrder.directPushBomLoading')}
                </div>
              ) : (
                <DirectPushBomVersionFields
                  enabled
                  materials={workOrderBomMaterials}
                  value={workOrderBomParams}
                  onChange={setWorkOrderBomParams}
                />
              )
            ) : null}
            {pushPreviewData.target_type === 'work_order' && pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                scroll={{ x: 1480 }}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 140, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colOnHandQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colOnHandQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'on_hand_quantity',
                    key: 'on_hand_quantity',
                    width: 96,
                    align: 'right' as const,
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colAvailableQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colAvailableQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'available_quantity',
                    key: 'available_quantity',
                    width: 96,
                    align: 'right' as const,
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colOtherSalesCommittedTip')}>
                        {t('app.kuaizhizao.salesOrder.colOtherSalesCommitted')}
                      </Tooltip>
                    ),
                    dataIndex: 'other_sales_committed_quantity',
                    key: 'other_sales_committed_quantity',
                    width: 108,
                    align: 'right' as const,
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colSuggestedMakeQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colSuggestedMakeQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'suggested_make_quantity',
                    key: 'suggested_make_quantity',
                    width: 96,
                    align: 'right' as const,
                    render: (val: unknown) => formatQuantity(val),
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colPushedQtyTip')}>
                        {t('app.kuaizhizao.salesOrder.colPushedQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'pushed_quantity',
                    key: 'pushed_quantity',
                    width: 90,
                    align: 'right' as const,
                    render: formatQuantity,
                  },
                  {
                    title: (
                      <Tooltip title={t('app.kuaizhizao.salesOrder.colPushableQtyTipWorkOrder')}>
                        {t('app.kuaizhizao.salesOrder.colPushableQty')}
                      </Tooltip>
                    ),
                    dataIndex: 'max_push_quantity',
                    key: 'max_push_quantity',
                    width: 90,
                    align: 'right' as const,
                    render: formatQuantity,
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.workCenter'),
                    dataIndex: 'work_center_id',
                    key: 'work_center_id',
                    width: 200,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      return (
                        <WorkCenterSelectDropdown
                          placeholder={t('app.kuaizhizao.salesOrder.selectWorkCenter')}
                          style={{ width: '100%' }}
                          value={workOrderSelectedWorkCenters[itemId]}
                          workCenters={workCenterList}
                          loading={workCenterListLoading}
                          autoLoad={false}
                          onWorkCentersChange={setWorkCenterList}
                          modalZIndex={elevatedModalZIndex}
                          onChange={(val) => {
                            setWorkOrderSelectedWorkCenters((prev) => {
                              const next = { ...prev };
                              const n = Number(val ?? 0);
                              if (Number.isFinite(n) && n > 0) {
                                next[itemId] = n;
                              } else {
                                delete next[itemId];
                              }
                              return next;
                            });
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushQty'),
                    dataIndex: 'push_quantity',
                    key: 'push_quantity',
                    width: 130,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          value={workOrderPushQuantities[itemId]}
                          onChange={(val) => {
                            const next = Number(val ?? 0);
                            setWorkOrderPushQuantities((prev) => ({ ...prev, [itemId]: next }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('common.remark'),
                    dataIndex: 'item_notes',
                    key: 'item_notes',
                    width: 180,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      return (
                        <Input
                          size={DOCUMENT_DETAIL_CONTROL_SIZE}
                          maxLength={500}
                          placeholder={t('common.remark')}
                          value={workOrderPushRemarks[itemId] ?? ''}
                          onChange={(e) => {
                            const text = e.target.value;
                            setWorkOrderPushRemarks((prev) => {
                              const next = { ...prev };
                              if (text.trim()) {
                                next[itemId] = text;
                              } else {
                                delete next[itemId];
                              }
                              return next;
                            });
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colMissingItems'),
                    dataIndex: 'blocking_issues',
                    key: 'blocking_issues',
                    width: 220,
                    render: (_: unknown, row: any) => {
                      const issues = Array.isArray(row?.blocking_issues) ? row.blocking_issues : [];
                      if (!issues.length) return <span style={{ color: 'var(--ant-color-success)' }}>-</span>;
                      return (
                        <Tooltip title={issues.join('\n')}>
                          <span style={{ color: 'var(--ant-color-warning)' }}>
                            {issues[0]}
                            {issues.length > 1 ? t('app.kuaizhizao.salesOrder.andMoreItems', { count: issues.length }) : ''}
                          </span>
                        </Tooltip>
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', key: 'delivery_date', width: 110 },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : pushPreviewData.target_type === 'shipment_notice' && pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                scroll={{ x: 1180 }}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colShippedQty'), dataIndex: 'pushed_quantity', key: 'pushed_quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colShippableQty'), dataIndex: 'max_push_quantity', key: 'max_push_quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  {
                    title: (
                      <>
                        {t('app.kuaizhizao.salesOrder.pushShipmentLineWarehouse')}
                        <Typography.Text type="danger"> *</Typography.Text>
                      </>
                    ),
                    key: 'warehouse_id',
                    width: 160,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const selected = workOrderSelectedItemIds.includes(itemId);
                      return (
                        <Select
                          style={{ width: '100%', minWidth: 140 }}
                          placeholder={t('app.kuaizhizao.shipmentNotice.selectOutboundWarehouse')}
                          showSearch
                          optionFilterProp="label"
                          disabled={!selected}
                          value={pushShipmentNoticeLineWh[itemId]}
                          options={pushShipmentNoticeWarehouseOptions}
                          onChange={(nv) => {
                            setPushShipmentNoticeLineWh((prev) => ({ ...prev, [itemId]: Number(nv) }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colShipQty'),
                    dataIndex: 'push_quantity',
                    key: 'push_quantity',
                    width: 130,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          value={workOrderPushQuantities[itemId]}
                          onChange={(val) => {
                            const next = Number(val ?? 0);
                            setWorkOrderPushQuantities((prev) => ({ ...prev, [itemId]: next }));
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', key: 'delivery_date', width: 110 },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : pushPreviewData.target_type === 'demand_computation' && pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 140, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', key: 'pushed_quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', key: 'max_push_quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  {
                    title: t('app.kuaizhizao.salesOrder.materialPickerHasBom'),
                    dataIndex: 'has_bom',
                    key: 'has_bom',
                    width: 88,
                    align: 'center' as const,
                    render: (hasBom: boolean) => {
                      const text = hasBom
                        ? t('app.kuaizhizao.salesOrder.materialPickerHasBomYes')
                        : t('app.kuaizhizao.salesOrder.materialPickerHasBomNo');
                      const color = hasBom
                        ? 'var(--ant-color-success)'
                        : 'var(--ant-color-text-tertiary)';
                      return (
                        <Tooltip
                          title={
                            hasBom
                              ? t('app.kuaizhizao.salesOrder.materialPickerHasBomConfigured')
                              : t('app.kuaizhizao.salesOrder.materialPickerHasBomNone')
                          }
                        >
                          <span style={{ color, fontSize: 12 }}>{text}</span>
                        </Tooltip>
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushQty'),
                    dataIndex: 'push_quantity',
                    key: 'push_quantity',
                    width: 120,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          value={workOrderPushQuantities[itemId]}
                          onChange={(val) => {
                            const next = Number(val ?? 0);
                            setWorkOrderPushQuantities((prev) => ({ ...prev, [itemId]: next }));
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', key: 'delivery_date', width: 100 },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : (
              pushPreviewData.target_type === 'purchase_requisition' ||
              pushPreviewData.target_type === 'purchase_order'
            ) && pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 140, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', key: 'pushed_quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', key: 'max_push_quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushQty'),
                    dataIndex: 'push_quantity',
                    key: 'push_quantity',
                    width: 120,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          value={workOrderPushQuantities[itemId]}
                          onChange={(val) => {
                            const next = Number(val ?? 0);
                            setWorkOrderPushQuantities((prev) => ({ ...prev, [itemId]: next }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.purchaseRequisition.col.requiredDate'),
                    dataIndex: 'required_date',
                    key: 'required_date',
                    width: 110,
                  },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : pushPreviewData.target_type === 'sales_delivery' && pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                scroll={{ x: 1180 }}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', key: 'pushed_quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', key: 'max_push_quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  {
                    title: (
                      <>
                        {t('app.kuaizhizao.salesOrder.pushShipmentLineWarehouse')}
                        <Typography.Text type="danger"> *</Typography.Text>
                      </>
                    ),
                    key: 'warehouse_id',
                    width: 160,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const selected = workOrderSelectedItemIds.includes(itemId);
                      return (
                        <Select
                          style={{ width: '100%', minWidth: 140 }}
                          placeholder={t('app.kuaizhizao.shipmentNotice.selectOutboundWarehouse')}
                          showSearch
                          optionFilterProp="label"
                          disabled={!selected}
                          value={pushShipmentNoticeLineWh[itemId]}
                          options={pushShipmentNoticeWarehouseOptions}
                          onChange={(nv) => {
                            setPushShipmentNoticeLineWh((prev) => ({ ...prev, [itemId]: Number(nv) }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushQty'),
                    dataIndex: 'push_quantity',
                    key: 'push_quantity',
                    width: 130,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          value={workOrderPushQuantities[itemId]}
                          onChange={(val) => {
                            const next = Number(val ?? 0);
                            setWorkOrderPushQuantities((prev) => ({ ...prev, [itemId]: next }));
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', key: 'delivery_date', width: 110 },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : pushPreviewData.target_type === 'sales_return' && pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                scroll={{ x: 1180 }}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                            if (checked) {
                              setWorkOrderPushQuantities((prev) => {
                                const cur = Number(prev[itemId] ?? 0);
                                if (Number.isFinite(cur) && cur > 0) return prev;
                                return {
                                  ...prev,
                                  [itemId]: Number.isFinite(maxQty) && maxQty > 0 ? maxQty : 0,
                                };
                              });
                            }
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 140, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', key: 'pushed_quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', key: 'max_push_quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  {
                    title: (
                      <>
                        {t('app.kuaizhizao.salesOrder.returnQty')}
                        <Typography.Text type="danger"> *</Typography.Text>
                      </>
                    ),
                    dataIndex: 'push_quantity',
                    key: 'push_quantity',
                    width: 130,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const selected = workOrderSelectedItemIds.includes(itemId);
                      return (
                        <InputNumber
                          min={0}
                          max={Number.isFinite(maxQty) && maxQty > 0 ? maxQty : undefined}
                          precision={quantityDecimals}
                          style={{ width: '100%' }}
                          disabled={!selected}
                          value={workOrderPushQuantities[itemId]}
                          onChange={(val) => {
                            const next = Number(val ?? 0);
                            setWorkOrderPushQuantities((prev) => ({ ...prev, [itemId]: next }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: (
                      <>
                        {t('app.kuaizhizao.salesOrder.pushReturnLineWarehouse')}
                        <Typography.Text type="danger"> *</Typography.Text>
                      </>
                    ),
                    key: 'warehouse_id',
                    width: 160,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const selected = workOrderSelectedItemIds.includes(itemId);
                      return (
                        <Select
                          style={{ width: '100%', minWidth: 140 }}
                          placeholder={t('app.kuaizhizao.salesReturn.selectReturnWarehouse')}
                          showSearch
                          optionFilterProp="label"
                          disabled={!selected}
                          value={pushShipmentNoticeLineWh[itemId]}
                          options={pushShipmentNoticeWarehouseOptions}
                          onChange={(nv) => {
                            setPushShipmentNoticeLineWh((prev) => ({ ...prev, [itemId]: Number(nv) }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.warehouseCommon.colBatchNo'),
                    key: 'batch_number',
                    width: 150,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      if (!row?.requires_batch_number) {
                        return <Typography.Text type="secondary">—</Typography.Text>;
                      }
                      const selected = workOrderSelectedItemIds.includes(itemId);
                      const options = (Array.isArray(row.outbound_batch_options) ? row.outbound_batch_options : [])
                        .map((batch: string) => String(batch || '').trim())
                        .filter(Boolean)
                        .map((batch: string) => ({ label: batch, value: batch }));
                      if (options.length > 1) {
                        return (
                          <Select
                            style={{ width: '100%', minWidth: 120 }}
                            placeholder={t('app.kuaizhizao.salesOrder.pushReturnSelectBatchPlaceholder')}
                            showSearch
                            optionFilterProp="label"
                            disabled={!selected}
                            value={pushReturnLineBatch[itemId] || undefined}
                            options={options}
                            onChange={(nv) => {
                              setPushReturnLineBatch((prev) => ({ ...prev, [itemId]: String(nv ?? '') }));
                            }}
                          />
                        );
                      }
                      return (
                        <Input
                          style={{ width: '100%', minWidth: 120 }}
                          placeholder={t('app.kuaizhizao.salesOrder.pushReturnSelectBatchPlaceholder')}
                          disabled={!selected}
                          value={pushReturnLineBatch[itemId] ?? ''}
                          onChange={(e) => {
                            setPushReturnLineBatch((prev) => ({ ...prev, [itemId]: e.target.value }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.warehouseCommon.colSerialNo'),
                    key: 'serial_numbers',
                    width: 160,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      if (!row?.requires_serial_number) {
                        return <Typography.Text type="secondary">—</Typography.Text>;
                      }
                      const selected = workOrderSelectedItemIds.includes(itemId);
                      const qty = Number(workOrderPushQuantities[itemId] ?? 0);
                      const serialOptions = (
                        Array.isArray(row.outbound_serial_options) ? row.outbound_serial_options : []
                      )
                        .map((sn: string) => String(sn || '').trim())
                        .filter(Boolean)
                        .map((sn: string) => ({ label: sn, value: sn }));
                      const value = pushReturnLineSerial[itemId] ?? [];
                      return (
                        <OutboundSerialPickerField
                          value={value}
                          onChange={(next) =>
                            setPushReturnLineSerial((prev) => ({ ...prev, [itemId]: next }))
                          }
                          options={serialOptions}
                          maxCount={qty > 0 ? Math.round(qty) : undefined}
                          disabled={!selected}
                          materialLabel={String(row?.material_code || row?.material_name || '')}
                        />
                      );
                    },
                  },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : pushPreviewData.target_type === 'sales_invoice' &&
              pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    key: 'select',
                    width: 64,
                    render: (_: unknown, row: any) => {
                      const itemId = Number(row?.item_id);
                      if (!Number.isFinite(itemId) || itemId <= 0) return null;
                      const maxQty = Number(row?.max_push_quantity ?? row?.quantity ?? 0);
                      const disabled =
                        !Number.isFinite(maxQty) ||
                        maxQty <= 0 ||
                        pushPreviewData.target_type === 'sales_invoice' ||
                        (!!pushPreviewData.has_blocking_issues && !!pushPreviewData.blocking_reason);
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={workOrderSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setWorkOrderSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 130, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 160, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', key: 'pushed_quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', key: 'max_push_quantity', width: 90, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', key: 'delivery_date', width: 110 },
                ]}
                rowKey={(r: any, i) => `${r.item_id || r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                columns={[
                  { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', key: 'material_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', key: 'material_name', width: 140, ellipsis: true },
                  { title: t('common.quantity'), dataIndex: 'quantity', key: 'quantity', width: 80, align: 'right' as const, render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', key: 'delivery_date', width: 100 },
                  ...(pushPreviewData.items[0]?.suggested_action
                    ? [{ title: t('app.kuaizhizao.salesOrder.suggestion'), dataIndex: 'suggested_action', key: 'suggested_action', width: 70 }]
                    : []),
                ]}
                rowKey={(r: any, i) => `${r.material_code}-${i}`}
                pagination={false}
                style={{ marginBottom: 8 }}
              />
            ) : null}
            {pushPreviewData.target_type === 'sales_delivery' ? (
              <div style={{ marginTop: 12 }}>
                <Typography.Text strong style={{ display: 'block', marginBottom: 6 }}>
                  {t('app.kuaizhizao.salesOrder.pushDeliveryNotes')}
                </Typography.Text>
                <Input.TextArea
                  value={pushDeliveryNotes}
                  onChange={(e) => setPushDeliveryNotes(e.target.value)}
                  placeholder={t('app.kuaizhizao.salesOrder.pushDeliveryNotesPlaceholder')}
                  rows={2}
                  maxLength={500}
                  showCount
                />
              </div>
            ) : null}
            {pushPreviewData.tip && (
              <p style={{ marginTop: 8, color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>
                {pushPreviewData.tip}
              </p>
            )}
          </div>
        ) : null}
      </Modal>

      <CustomerFollowUpFormModal
        open={followUpModalOpen}
        zIndex={elevatedModalZIndex}
        editing={null}
        preset={followUpPreset}
        onClose={() => {
          setFollowUpModalOpen(false);
          setFollowUpPreset(null);
        }}
      />
      <SalesContractTermsManageModal
        open={termsManageOpen}
        onClose={() => {
          setTermsManageOpen(false);
          void loadTermGroupOptions();
        }}
      />
      {PrintModal}
    </>
  );
};

export default SalesOrdersPage;
