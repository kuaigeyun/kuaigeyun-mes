import { rowActionKind, rowActionAddFollowUpFromDocument } from '../../../../../components/uni-action';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
/**
 * 报价单管理页面
 *
 * 提供报价单的创建、查看、编辑、删除和转销售订单功能。
 *
 * @author RiverEdge Team
 * @date 2026-02-19
 */

import React, { useRef, useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { useInvalidateSalesOrderList } from '../../../../../hooks/useInvalidateSalesOrderList';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useCustomFields } from '../../../../../hooks/useCustomFields';
import { useCustomFieldsForList } from '../../../../../hooks/useCustomFieldsForList';
import {
  CustomFieldsFormSection,
  CustomFieldsDetailSection,
  hasCustomFieldsDetailContent,
} from '../../../../../components/custom-fields';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';
import { ActionType, ProColumns, ProDescriptionsItemProps } from '@ant-design/pro-components';
import { App, Button, Tag, Space, Modal, Table, Form, InputNumber, Input, Row, Col, DatePicker, List, Typography, theme as AntdTheme, Descriptions, Empty, Spin, Tooltip, Switch, Alert } from 'antd';
import { PlusOutlined, EyeOutlined, EditOutlined, DeleteOutlined, SwapOutlined, PrinterOutlined, ImportOutlined, AppstoreAddOutlined, SendOutlined, CommentOutlined, RollbackOutlined, CheckOutlined, CloseCircleOutlined, UndoOutlined, BranchesOutlined, ReloadOutlined, FileTextOutlined, FormOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { ProForm, ProFormText, ProFormDatePicker, ProFormTextArea } from '@ant-design/pro-components';
import { UniTable, invalidateUniTableListCache, readPersistedUniTableViewType, type UniTableRequestMeta } from '../../../../../components/uni-table';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import {
  UniTableStackedPrimaryCell,
  UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
  UNI_TABLE_STACKED_AUDIT_COLUMN_DEFAULTS,
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
import { MarkerTag } from '../../../../../constants/statusBadges';
import { renderDocumentLineMaterialsPreview } from '../shared/documentLineMaterialsPreview';
import { ThemedSegmented } from '../../../../../components/themed-segmented';
import { ProductScopeColumnTitle } from '../shared/ProductScopeColumnTitle';
import {
  UniBatchButton,
  UniBatchMenuButton,
  defaultAuditBatchAllowed,
  pickCapability,
  runCapabilityBatchLoop,
  useAuditBatchRunner,
  withDocumentSubmitCombinedItem,
  type AuditBatchAction,
  type UniBatchMenuItem,
} from '../../../../../components/uni-batch';
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { buildUniPushMenuItems, UniPushToolbarButton } from '../../../../../components/uni-push';
import { isPendingReviewStatus } from '../../../constants/documentStatus';
import {
  handoffQuotationToSalesOrderCreate,
  handoffQuotationToSalesReviewCreate,
} from '../../../utils/documentFlowHandoff';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import {
  prefetchMaterialsForUnitSelect,
  registerMaterialsForUnitSelect,
} from '../../../../../components/material-unit-select';
import {
  buildDocumentLineAuxQuantityDetailColumn,
  buildDocumentLineDualQuantityPairColumns,
} from '../../../../../components/quantity-with-unit';
import { pickDocumentLineDualQuantityFields } from '../../../../../utils/materialDualQuantity';
import { DictionarySelect } from '../../../../../components/dictionary-select';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import PriceTypeSwitch, { type PriceTypeValue } from '../../../../../components/price-type-switch/PriceTypeSwitch';
import { deferConvertLineItemsByPriceType } from '../../../../../utils/priceTypeSwitch';
import {
  buildImportPriceTypeOptions,
  DEFAULT_SALES_PRICE_TYPE,
  normalizeSalesPriceType,
  parseImportPriceType,
  salesFormPriceType,
} from '../shared/salesPriceType';
import {
  buildDocumentDetailPartnerMaterialFormColumns,
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../shared/materialLineFormDetail';
import {
  buildMaterialModelSpecColumns,
  buildPartnerMaterialLineColumns,
} from '../shared/materialLineColumns';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import { getMaterialField } from '../../../../../components/uni-material-batch-picker/utils';
import type { Material } from '../../../../master-data/types/material';
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';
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
import { resolveMaterialScenarioUnit } from '../../../../../utils/materialScenarioUnit';
import { OrderLineVariantAttributesCell } from '../../../../master-data/components/OrderLineVariantAttributesCell';
import { parseVariantAttributesValue } from '../../../../master-data/components/VariantAttributeFields';
import { ListPageTemplate, DetailDrawerTemplate, DetailDrawerSection, DRAWER_CONFIG, MODAL_CONFIG, MODAL_ABOVE_DETAIL_SIDECHAIN_OFFSET, MODAL_NESTED_ABOVE_PARENT_OFFSET, DocumentFormPageLayout, DocumentFormPageHeaderActions, DOCUMENT_DETAIL_PAGE_TITLE_STYLE, useDetailDrawerDescriptionItems } from '../../../../../components/layout-templates';
import { LIST_LIFECYCLE_STAGE_FIELD } from '../../../../../utils/listLifecycleStage';
import { ListUniLifecycleCell } from '../shared/ListUniLifecycleCell';
import { createListAuditPhaseColumn } from '../shared/listAuditPhaseColumn';
import {
  SalesDocumentSalesmanListFilter,
  resolveListSalesmanId,
} from '../shared/SalesDocumentSalesmanListFilter';
import { AmountDisplay } from '../../../../../components/permission';
import { DocumentAmountSummaryWatch } from '../../../components/document-amount-summary/DocumentAmountSummary';
import { DictionaryLabel } from '../../../../../components/dictionary-label';
import { MaterialUnitLabel } from '../../../../../components/material-unit-label';
import {
  listQuotations,
  listQuotationSalesmen,
  getQuotation,
  createQuotation,
  updateQuotation,
  deleteQuotation,
  previewPushQuotationToSalesOrder,
  previewPushQuotationToSalesReview,
  type QuotationPushPreviewResponse,
  submitQuotation,
  submitQuotationForReview,
  withdrawQuotation,
  approveQuotation,
  rejectQuotation,
  revokeReviewQuotation,
  confirmCustomerQuotation,
  cancelCustomerConfirmQuotation,
  reopenQuotation,
  revokePushQuotation,
  createQuotationRevision,
  recordQuotationPrint,
  Quotation,
  type QuotationItem,
} from '../../../services/quotation';
import { useOptionalLinkedDocumentDetail } from '../../../../../components/linked-document-detail';
import { getQuotationLifecycle, buildQuotationLifecycleValueEnum, resolveQuotationListLifecycleParams } from '../../../utils/quotationLifecycle';
import { UniLifecycleStepper } from '../../../../../components/uni-lifecycle';
import { apiRequest, formatApiErrorDetail } from '../../../../../services/api';
import { getDataDictionaryByCode, getDictionaryItemList } from '../../../../../services/dataDictionary';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';
import dayjs from 'dayjs';
import { formatDateTime, formatQuantity, todaySiteDateString } from '../../../../../utils/format';
import { QuantityWithUnitDisplay } from '../../../../../components/quantity-with-unit';
import { generateCode, testGenerateCode, getCodeRulePageConfig } from '../../../../../services/codeRule';
import { isAutoGenerateEnabled, getPageRuleCode } from '../../../../../utils/codeRulePage';
import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { normalizeFormListItems } from '../../../../../utils/formListItems';
import { coerceFormDate, formDateFormItemProps, formDateRangeFormItemProps } from '../../../../../utils/formDate';
import {
  extractProTableSort,
  pickListSearchKeyword,
  pickSearchString,
} from '../../../../../utils/tableQueryKey';
import { parseSalesReportDateRange } from '../../../services/reports';
import { buildFutureDateShortcutFieldProps, FutureDatePicker } from '../../../../../utils/futureDatePickerShortcuts';
import { useTranslation } from 'react-i18next';
import { useNumericPrecision } from '../../../../../hooks/useNumericPrecision';
import {
  buildFactoryImportTemplate,
  resolveFactoryImportHeaderIndexMap,
} from '../../../../../utils/spreadsheetImportTemplate';
import {
  pickImportExampleValue,
} from '../../../../../utils/loadImportDictionaryValues';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import { useImportMaterialUnitOptions } from '../../../../master-data/hooks/useImportMaterialUnitOptions';
import { useConfigStore } from '../../../../../stores/configStore';
import { useGlobalStore } from '../../../../../stores';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import {
  isQuotationRowSelectable,
  quotationBatchDeleteAllowed,
  quotationCanPushToSalesOrder,
  quotationCapabilityAllowed,
  quotationCapabilityReasonMessage,
  useQuotationCapabilities,
} from '../../../../../hooks/useDocumentCapabilities';
import { hasModulePermission, hasReviewPermission } from '../../../../../utils/permissionContract';
import { searchUserDisplay, type User } from '../../../../../services/user';
import { displayItemsToUsers, normalizeUserDisplayName } from '../../../../../utils/userDisplay';
import {
  referenceDisplayToIdOptions,
  searchReferenceDisplay,
} from '../../../../../utils/referenceDisplay';
import {
  KUAIZHIZAO_DOC_HOST,
  loadMaterialFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import {
  collectImportMaterialCodes,
  findMaterialByImportCode,
  normalizeImportMaterialCode,
  resolveMaterialsByCodesForImport,
} from '../../../../master-data/utils/materialImportResolve';
import { CustomerFollowUpFormModal, type CustomerFollowUpPreset } from '../../../components/CustomerFollowUpFormModal';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  DocumentAttachmentsReadonly,
  documentAttachmentsFromRecord,
  hasDocumentAttachments,
} from '../../../components/DocumentAttachmentsReadonly';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import {
  buildDocumentLineAttachmentsFormColumn,
  buildDocumentLineAttachmentsDrawerColumn,
  DOCUMENT_LINE_ATTACHMENT_UPLOAD_CATEGORY,
} from '../../../components/documentLineAttachmentsColumns';
import {
  applyGiftToggleToLine,
  isValidSalesLineForSubmit,
  mapGiftFieldsForSubmit,
  resolveMaterialGiftable,
} from '../../../utils/giftLineUi';
import {
  applyDocumentLineInclAmountEdit,
  documentLineInclMatchesDerived,
  applyDocumentLineTaxRateChange,
  calcDocumentLineAmountsFromInclTotal,
  recalcDocumentStoredLineAmount,
  resolveDocumentLineDisplayAmounts,
  stripExclusiveUnitAnchor,
  EXCLUSIVE_UNIT_ANCHOR_KEY,
} from '../../../utils/documentLineAmounts';
import {
  documentCurrencyTitleVars,
  resolveDocumentCurrencyInputPrefix,
} from '../../../utils/documentCurrencyDisplay';
import {
  DOCUMENT_DETAIL_COL_WIDTH,
  DOCUMENT_DETAIL_CONTROL_SIZE,
  DOCUMENT_DETAIL_TABLE_PROPS,
  TaxRateBatchColumnTitle,
  TaxRateDetailCell,
} from '../../../components/document-detail-table/documentDetailTable';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle';
import {
  alignDescriptionColumns,
  alignProColumns,
  getSalesCommonFormLabels,
  SALES_DOC_LIST_FIELD_RANK,
  GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK,
} from '../shared/documentFieldAlignment';
import { DocumentPushProgressBar, DOCUMENT_PROGRESS_COLUMN_DEFAULTS, DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS } from '../shared/DocumentPushProgressBar';
import {
  collectQuotationPushDocuments,
  quotationDownstreamPushPercent,
} from '../shared/pushProgress';
import { applyCustomerFormFields } from '../shared/applyCustomerFormFields';
import {
  SalesCustomerContactFormField,
  SalesCustomerPartnerDetailBridge,
  SalesCustomerPhoneFormField,
  SalesCustomerShippingAddressFormField,
} from '../shared/SalesCustomerContactAddressFormFields';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { flattenDocumentDetailRows, resolveDetailTableViewMode } from '../../shared/detailTableFlatRows';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';

const QUOTATION_LIST_PATH = '/apps/kuaizhizao/sales-management/quotations';
const QUOTATION_TABLE_CACHE_ID = 'apps.kuaizhizao.pages.sales-management.quotations';
const QUOTATION_CREATE_PATH = `${QUOTATION_LIST_PATH}/new`;
const quotationEditPath = (id: number) => `${QUOTATION_LIST_PATH}/${id}/edit`;
import { KUAIZHIZAO_QUOTATION_FIELD_RESOURCE as QUOTATION_FIELD_RESOURCE } from '../../../../../constants/fieldPermissionResources';
import { resolveDocumentStackedPartyPrimary } from '../../../utils/documentFieldDisplay';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import {
  exportQuotationItemsXlsx,
  exportQuotationsXlsx,
  filterQuotationItemExportRowsByKeys,
  flattenQuotationsForItemExport,
  isQuotationDetailExportRow,
} from './quotationListExport';
import { getAntdModal } from '../../../../../utils/antdAppApis';
const LazyUniImport = lazy(() =>
  import('../../../../../components/uni-import').then((m) => ({ default: m.UniImport }))
);
const LazySyncFromDatasetModal = lazy(() => import('../../../../../components/sync-from-dataset-modal'));
const LazyQuotationDetailTimelinePane = lazy(
  () => import('./components/QuotationDetailTimelinePane'),
);

/** 列表快速筛选：DB status → 生命周期展示（筛选值仍为后端 status） */
function getQuotationStatusFilterEnum(t: (key: string) => string) {
  return {
    草稿: { text: t('app.kuaizhizao.quotation.statusFilter.draft') },
    已发送: { text: t('app.kuaizhizao.quotation.statusFilter.sent') },
    已接受: { text: t('app.kuaizhizao.quotation.statusFilter.accepted') },
    已转订单: { text: t('app.kuaizhizao.quotation.statusFilter.converted') },
    已拒绝: { text: t('app.kuaizhizao.quotation.statusFilter.rejected') },
  } as const;
}

type QuotationListScope = 'all' | 'mine' | 'department';

/** 列表数据范围默认值：管理员看全部，其余看「我的」（与 main 中 persist 预水合后的 currentUser 一致） */
function resolveDefaultQuotationListScope(): QuotationListScope {
  const u = useGlobalStore.getState().currentUser;
  if (u?.is_tenant_admin || u?.is_infra_admin) return 'all';
  return 'mine';
}

function quotationStatusNorm(q: Quotation): string {
  return (q.status || '').trim();
}

/** 系列已有更新修订版，不可再从旧版下推 */
function isQuotationSuperseded(q: Quotation): boolean {
  return (
    q.is_latest_in_series === false &&
    q.superseded_by_id != null &&
    Number(q.superseded_by_id) > 0
  );
}

/** ProForm 提交时日期可能是 dayjs、字符串或 Date，避免直接调用 .format 报错 */
function toApiDateString(v: unknown): string | undefined {
  if (v == null || v === '') return undefined;
  if (dayjs.isDayjs(v)) return v.isValid() ? v.format('YYYY-MM-DD') : undefined;
  const d = dayjs(v as string | Date | number);
  return d.isValid() ? d.format('YYYY-MM-DD') : undefined;
}

/** 报价明细表最小横向滚动宽度（避免列换行，以横向滚动为主） */
const QUOTATION_DETAIL_ITEMS_SCROLL_X = 1180;

/** 报价单详情内打开下游销售订单时：二层抽屉宽度（zIndex 见组件内 token.zIndexPopupBase + 50） */
/** 列表树形行（antd Table children） */
type QuotationTableRow = Quotation & { children?: QuotationTableRow[] };

type QuotationItemRow = QuotationItem & {
  _rowKey: string;
  quotation_id: number;
  quotation_code?: string;
  customer_name?: string;
  quotation_date?: string;
  currency_code?: string;
  status?: string;
  review_status?: string;
  sales_order_id?: number;
  sales_order_code?: string;
  contract_id?: number;
  contract_code?: string;
  lifecycle?: Record<string, unknown>;
  conversion_downstream_missing?: boolean;
  contract_downstream_missing?: boolean;
};

const QUOTATION_CUSTOM_FIELD_TABLE = 'apps_kuaizhizao_quotations';
const QUOTATION_LIST_PERSISTENCE_ID = 'apps.kuaizhizao.pages.sales-management.quotations-width-v3';

function pickQuotationCustomFieldProps(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key.startsWith('custom_')));
}

/** 同一系列的分组键：优先后端 series_code；否则从编号剥 `-Vn` 后缀 */
function quotationSeriesGroupKey(r: Quotation): string {
  const series = (r.quotation_series_code || '').trim();
  if (series) return series;
  const qc = String(r.quotation_code || '').trim();
  if (!qc) return `__id_${r.id ?? 'unknown'}`;
  const m = qc.match(/^(.*)-V(\d+)$/i);
  if (m) return m[1];
  return qc;
}

function pickQuotationSeriesParent(group: Quotation[]): Quotation {
  const latest = group.find((x) => x.is_latest_in_series === true);
  if (latest) return latest;
  return group.reduce((a, b) => ((b.version_no ?? 0) > (a.version_no ?? 0) ? b : a));
}

/**
 * 将当前页的扁平列表按系列合成树：父行为「最新版」（或 version 最高），其余版本为子行。
 * 仅作用于本页数据；跨分页的系列只在同一页内合并。
 */
function buildQuotationSeriesTree(rows: Quotation[]): QuotationTableRow[] {
  if (!rows?.length) return [];
  const groups = new Map<string, Quotation[]>();
  const firstIndex = new Map<string, number>();
  rows.forEach((r, i) => {
    const k = quotationSeriesGroupKey(r);
    if (!firstIndex.has(k)) firstIndex.set(k, i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  });
  /** 子行须严格剔除可能由后端附带的 children（即使为 []），否则 antd Table 会把该行当作可展开行，
   *  渲染出隐形的展开占位符，导致行高 / 缩进与同级兄弟节点不一致。 */
  const stripChildren = (q: Quotation): QuotationTableRow => {
    const { ...rest } = q as Quotation & { children?: unknown };
    delete (rest as { children?: unknown }).children;
    return rest as QuotationTableRow;
  };
  const roots: QuotationTableRow[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      roots.push(stripChildren(group[0]));
      continue;
    }
    const parent = pickQuotationSeriesParent(group);
    const children = group
      .filter((x) => x.id !== parent.id)
      .sort((a, b) => (b.version_no ?? 0) - (a.version_no ?? 0))
      .map(stripChildren);
    roots.push({ ...stripChildren(parent), children });
  }
  roots.sort((a, b) => (firstIndex.get(quotationSeriesGroupKey(a)) ?? 0) - (firstIndex.get(quotationSeriesGroupKey(b)) ?? 0));
  return roots;
}

function flattenQuotationTableRows(rows: QuotationTableRow[]): Quotation[] {
  const out: Quotation[] = [];
  const walk = (r: QuotationTableRow) => {
    const { children, ...rest } = r;
    out.push(rest);
    children?.forEach(walk);
  };
  rows.forEach(walk);
  return out;
}

function renderQuotationRowActions(nodes: React.ReactNode[], keyPrefix: string): React.ReactNode {
  return nodes;
}

/** 与销售订单明细价税列一致；数量字段为 quote_quantity。有 item_amount 时以其为金额真源。 */
const calcQuotationLineAmounts = (
  qtyInput: unknown,
  priceInput: unknown,
  taxRateInput: unknown,
  priceTypeInput?: string,
  itemAmountInput?: unknown,
  isGift?: unknown,
) =>
  resolveDocumentLineDisplayAmounts(
    {
      qty: qtyInput,
      unit_price: priceInput,
      tax_rate: taxRateInput,
      item_amount: itemAmountInput,
      is_gift: isGift,
    },
    salesFormPriceType(priceTypeInput),
  );

/** 报价明细表：表头左对齐，表身文字左 / 数字右 */
const QUOTATION_DETAIL_TEXT_COL = { align: 'left' as const };
const QUOTATION_DETAIL_NUM_COL = {
  align: 'right' as const,
  onHeaderCell: () => ({ style: { textAlign: 'left' as const } }),
};
const QUOTATION_DETAIL_AMOUNT_STYLE: React.CSSProperties = { display: 'block', textAlign: 'right' };

/** 归属业务员：与销售订单一致，用 display API 选项并在无匹配时用 salesman_name 回显 */
const QuotationSalesmanField: React.FC<{ userList: User[]; loading: boolean }> = ({ userList, loading }) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const salesmanId = Form.useWatch('salesman_id', form);
  const salesmanName = Form.useWatch('salesman_name', form);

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
  }, [userList, salesmanId, salesmanName]);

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
          onChange={(val, opt: any) => {
            const option = Array.isArray(opt) ? opt[0] : opt;
            const label = typeof option?.label === 'string' ? option.label : undefined;
            form.setFieldsValue({
              salesman_id:
                val != null && val !== '' && Number.isFinite(Number(val)) ? Number(val) : undefined,
              salesman_name: label,
            });
          }}
        />
      </ProForm.Item>
      <Form.Item name="salesman_name" hidden>
        <Input />
      </Form.Item>
    </>
  );
};

const QuotationMaterialSelectCell: React.FC<{
  index: number;
  materialList: Material[];
  sourceType?: string;
  onMaterialCached?: (material: Material) => void;
}> = ({
  index,
  materialList,
  sourceType,
  onMaterialCached,
}) => {
  const { t } = useTranslation();
  const form = Form.useFormInstance();
  const row = Form.useWatch(['items', index]);
  const mid =
    row?.material_id != null && row?.material_id !== ''
      ? Number(row.material_id)
      : null;
  const fallback =
    mid != null &&
    Number.isFinite(mid) &&
    (row?.material_code || row?.material_name)
      ? {
          value: mid,
          label: `${row.material_code || ''} - ${row.material_name || ''}`.trim() || String(mid),
        }
      : undefined;
  const onMaterialPicked = useCallback(
    (_val: number | undefined, material: Material | undefined) => {
      if (!material) return;
      onMaterialCached?.(material);
      form.setFieldValue(
        ['items', index, '_sourceType'],
        (material as any)?.sourceType || (material as any)?.source_type,
      );
      form.setFieldValue(['items', index, '_masterMaterialUuid'], material.uuid);
      form.setFieldValue(['items', index, 'variant_attributes'], undefined);
      form.setFieldValue(
        ['items', index, 'material_unit'],
        resolveMaterialScenarioUnit(material, 'sale'),
      );
      void applySalesDocumentLineMaterialPricing(form, index, material, {
        materialList,
        asOfField: 'quotation_date',
      });
    },
    [form, index, materialList, onMaterialCached],
  );
  return (
    <div
      className="quotation-material-cell"
      style={{ display: 'flex', alignItems: 'center', width: '100%', minWidth: 0 }}
    >
      <div style={{ flex: 1, minWidth: 200 }}>
        <UniMaterialSelect
          name={[index, 'material_id']}
          label=""
          placeholder={t('app.kuaizhizao.quotation.form.selectMaterial')}
          required
          size={DOCUMENT_DETAIL_CONTROL_SIZE}
          listFieldKey={index}
          listFieldName="items"
          fillMapping={withMaterialLineFillMapping()}
          fallbackOption={fallback}
          formItemProps={{ style: { margin: 0 } }}
          showQuickCreate
          showAdvancedSearch
          skipFuzzyPinyinClientFilter
          sourceType={sourceType}
          onChange={onMaterialPicked}
        />
        <Form.Item name={[index, 'material_code']} hidden>
          <Input />
        </Form.Item>
        <Form.Item name={[index, 'material_name']} hidden>
          <Input />
        </Form.Item>
      </div>
    </div>
  );
};

/** 不含税模式下仅展示未税金额列；含税模式下列为可编辑价税合计，本组件仅用于不含税简化列 */
const QuotationAmountCell: React.FC<{ index: number }> = ({ index }) => {
  const row = Form.useWatch(['items', index]);
  const priceType = salesFormPriceType(Form.useWatch('price_type'));
  const moneyPrefix = resolveDocumentCurrencyInputPrefix(Form.useWatch('currency_code'));
  const line = resolveDocumentLineDisplayAmounts(
    {
      qty: row?.quote_quantity,
      unit_price: row?.unit_price,
      tax_rate: row?.tax_rate,
      item_amount: row?.item_amount,
      is_gift: row?.is_gift,
    },
    priceType,
  );
  return (
    <AmountDisplay
      resource={QUOTATION_FIELD_RESOURCE}
      fieldName="amount_without_tax"
      value={line.excl}
      prefix={moneyPrefix}
      style={QUOTATION_DETAIL_AMOUNT_STYLE}
    />
  );
};

function resolveQuotationLineMaterialFields(
  it: any,
  materialList: any[],
): { material_code: string; material_name: string } {
  const mid = it?.material_id != null ? Number(it.material_id) : NaN;
  const matched = Number.isFinite(mid)
    ? materialList.find((m: any) => Number(m.id) === mid)
    : undefined;
  const material_code =
    String(it?.material_code ?? '').trim() ||
    String(getMaterialField(matched ?? {}, 'mainCode') ?? getMaterialField(matched ?? {}, 'code') ?? '').trim();
  const material_name =
    String(it?.material_name ?? '').trim() ||
    String(getMaterialField(matched ?? {}, 'name') ?? '').trim();
  return { material_code, material_name };
}

function resolveQuotationFormLineItemAmount(
  storedInclusiveTotal: number | undefined,
  taxRate: number,
  priceType: string,
): number | undefined {
  if (storedInclusiveTotal == null || !Number.isFinite(Number(storedInclusiveTotal))) {
    return undefined;
  }
  const incl = Number(storedInclusiveTotal);
  const pt = salesFormPriceType(priceType);
  if (pt === 'tax_inclusive') {
    return incl;
  }
  return calcDocumentLineAmountsFromInclTotal(incl, taxRate).excl;
}

function mapQuotationSubmitItem(
  it: any,
  materialList: any[],
  priceType: string,
  mainDeliveryStr?: string,
) {
  const { material_code, material_name } = resolveQuotationLineMaterialFields(it, materialList);
  const giftFields = mapGiftFieldsForSubmit(it);
  const pt = salesFormPriceType(priceType);
  const line = resolveDocumentLineDisplayAmounts(
    {
      qty: it.quote_quantity,
      unit_price: giftFields.unit_price,
      tax_rate: it.tax_rate ?? 0,
      item_amount: it.item_amount,
      is_gift: giftFields.is_gift,
    },
    pt,
  );
  const total_amount = giftFields.is_gift ? 0 : line.incl;
  return {
    material_id: it.material_id,
    material_code,
    material_name,
    material_spec: it.material_spec,
    material_model: (it as { material_model?: string }).material_model,
    partner_material_code: (it as { partner_material_code?: string }).partner_material_code,
    partner_material_name: (it as { partner_material_name?: string }).partner_material_name,
    material_unit: it.material_unit,
    ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
    quote_quantity: it.quote_quantity,
    unit_price: giftFields.unit_price,
    tax_rate: it.tax_rate ?? 0,
    total_amount,
    is_gift: giftFields.is_gift,
    gift_ref_unit_price: giftFields.gift_ref_unit_price,
    variant_attributes: parseVariantAttributesValue(it.variant_attributes) ?? it.variant_attributes,
    delivery_date: toApiDateString(it.delivery_date) ?? mainDeliveryStr,
    notes: it.notes,
    attachments: normalizeDocumentAttachments(it.attachments),
  };
}

const QuotationFormSummary: React.FC = () => (
  <DocumentAmountSummaryWatch variant="lines" quantityField="quote_quantity" />
);

const QUOTATION_RESOURCE = 'kuaizhizao:quotation';
const SALES_CONTRACT_RESOURCE = 'kuaizhizao:sales-contract';

const QuotationsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { quantity: quantityDecimals, price: priceDecimals, amount: amountDecimals } = useNumericPrecision();
  const pushToSalesOrderAction = resolveKuaizhizaoDocumentAction(t, 'sales_order.pull_from_quotation');
  const pushToSalesReviewAction = resolveKuaizhizaoDocumentAction(t, 'sales_review.pull_from_quotation');
  const salesCommonFormLabels = useMemo(() => getSalesCommonFormLabels(t), [t]);
  const quotationLifecycleValueEnum = useMemo(
    () => buildQuotationLifecycleValueEnum(t),
    [t, i18n.language],
  );
  const { token } = AntdTheme.useToken();
  const quotationDetailDrawerZIndex = token.zIndexPopupBase;
  const linkedDetail = useOptionalLinkedDocumentDetail();
  const quotationElevatedModalZIndex = token.zIndexPopupBase + MODAL_ABOVE_DETAIL_SIDECHAIN_OFFSET;
  const quotationNestedElevatedPopupZIndex = quotationElevatedModalZIndex + MODAL_NESTED_ABOVE_PARENT_OFFSET;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isCreatePage = location.pathname.endsWith('/quotations/new');
  const editRouteMatch = location.pathname.match(/\/quotations\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;
  const formPageInitializedRef = useRef(false);
  const {
    customFields: quotationFormCustomFields,
    customFieldValues: quotationFormCustomFieldValues,
    loadFieldValues: loadQuotationFormFieldValues,
    extractFormValues: extractQuotationFormValues,
    saveCustomFieldValues: saveQuotationCustomFieldValues,
    resetFieldValues: resetQuotationFormFieldValues,
  } = useCustomFields({
    tableName: QUOTATION_CUSTOM_FIELD_TABLE,
    hostResource: QUOTATION_FIELD_RESOURCE,
    loadWhenOpen: true,
    open: isFormPage,
  });
  const {
    customFields: quotationListCustomFields,
    generateCustomFieldColumns: generateQuotationCustomFieldColumns,
    enrichRecordsWithCustomFields: enrichQuotationRecordsWithCustomFields,
    customFieldValues: quotationDetailCustomFieldValues,
    loadFieldValuesForDetail: loadQuotationFieldValuesForDetail,
    resetDetailFieldValues: resetQuotationDetailFieldValues,
  } = useCustomFieldsForList<Quotation>({
    tableName: QUOTATION_CUSTOM_FIELD_TABLE,
    hostResource: QUOTATION_FIELD_RESOURCE,
  });
  const quotationCustomFieldColumns = generateQuotationCustomFieldColumns();
  const { message: messageApi } = App.useApp();
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal({
    onAfterPrint: async (target) => {
      await recordQuotationPrint(target.documentId).catch(() => undefined);
    },
  });
  const defaultQuotationCurrency = useConfigStore((s) => {
    const c = s.configs.default_currency;
    return typeof c === 'string' && c.trim() !== '' ? c.trim() : 'CNY';
  });
  const actionRef = useRef<ActionType>(null);
  const [viewTypeState, setViewTypeState] = useState<'table' | 'detailTable' | 'help'>(() =>
    readPersistedUniTableViewType(QUOTATION_LIST_PERSISTENCE_ID, 'table', [
      'table',
      'detailTable',
      'help',
    ]) as 'table' | 'detailTable' | 'help',
  );
  const dataViewMode = resolveDetailTableViewMode(viewTypeState);
  const dataViewModeRef = useRef(dataViewMode);
  useEffect(() => {
    dataViewModeRef.current = dataViewMode;
  }, [dataViewMode]);
  const lastQuotationsFlatCacheRef = useRef<Quotation[]>([]);
  const pendingListReloadRef = useRef(false);
  const queryClient = useQueryClient();
  const [listScopeFilter, setListScopeFilter] = useState<QuotationListScope>(resolveDefaultQuotationListScope);
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const invalidateSalesOrderList = useInvalidateSalesOrderList();

  const materialUnitImport = useImportMaterialUnitOptions();
  const quotationImportDict = useImportDictionaryOptions([
    'CURRENCY',
    'SHIPPING_METHOD',
    'PAYMENT_TERMS',
  ]);
  const quotationLineUnitOptions = materialUnitImport.options;
  const quotationLineImportColumnOptions = useMemo(
    () => [undefined, undefined, quotationLineUnitOptions, undefined, undefined, undefined],
    [quotationLineUnitOptions],
  );
  const quotationImportTemplate = useMemo(
    () =>
      buildFactoryImportTemplate(
        t,
        [
          { field: 'code', labelKey: 'app.kuaizhizao.quotation.import.code', aliases: ['报价单编号', '编号'] },
          {
            field: 'customer',
            required: true,
            labelKey: 'app.kuaizhizao.quotation.import.customerName',
            aliases: ['客户', '客户名称'],
          },
          {
            field: 'date',
            required: true,
            labelKey: 'app.kuaizhizao.quotation.import.quotationDate',
            aliases: ['报价日期', '日期'],
          },
          {
            field: 'material',
            required: true,
            labelKey: 'app.kuaizhizao.quotation.import.materialCode',
            aliases: ['产品', '产品编号'],
          },
          { field: 'quantity', required: true, labelKey: 'common.quantity', aliases: ['数量'] },
          { field: 'unitPrice', labelKey: 'app.kuaizhizao.quotation.import.unitPrice', aliases: ['单价'] },
          { field: 'delivery', labelKey: 'app.kuaizhizao.quotation.import.deliveryDate', aliases: ['交货日期'] },
          { field: 'validUntil', labelKey: 'app.kuaizhizao.quotation.form.validUntil', aliases: ['有效期至'] },
          { field: 'customerContact', labelKey: 'app.kuaizhizao.quotation.import.customerContact', aliases: ['客户联系人'] },
          { field: 'customerPhone', labelKey: 'app.kuaizhizao.quotation.import.customerPhone', aliases: ['客户电话'] },
          { field: 'shippingAddress', labelKey: 'app.kuaizhizao.quotation.import.shippingAddress', aliases: ['收货地址'] },
          { field: 'shippingMethod', labelKey: 'app.kuaizhizao.quotation.import.shippingMethod', aliases: ['发货方式'] , options: quotationImportDict.SHIPPING_METHOD },
          { field: 'paymentTerms', labelKey: 'app.kuaizhizao.quotation.import.paymentTerms', aliases: ['付款条件'] , options: quotationImportDict.PAYMENT_TERMS },
          { field: 'currency', labelKey: 'app.kuaizhizao.quotation.form.currency', aliases: ['币种'] , options: quotationImportDict.CURRENCY },
          { field: 'priceType', labelKey: 'app.kuaizhizao.salesOrder.priceType', aliases: ['价格类型'] , options: buildImportPriceTypeOptions(t) },
          { field: 'salesman', labelKey: 'app.kuaizhizao.quotation.import.salesman', aliases: ['业务员'] },
          { field: 'notes', labelKey: 'common.remark', aliases: ['备注'] },
        ],
        [
          t('app.kuaizhizao.quotation.importExample.code'),
          t('app.kuaizhizao.quotation.importExample.customerName'),
          t('app.kuaizhizao.quotation.importExample.quotationDate'),
          t('app.kuaizhizao.quotation.importExample.materialCode'),
          t('app.kuaizhizao.quotation.importExample.quantity'),
          t('app.kuaizhizao.quotation.importExample.unitPrice'),
          t('app.kuaizhizao.quotation.importExample.deliveryDate'),
          '',
          '',
          '',
          '',
          '',
          '',
          pickImportExampleValue(quotationImportDict.CURRENCY, 'CNY'),
          pickImportExampleValue(buildImportPriceTypeOptions(t), t('app.kuaizhizao.salesContract.priceTypeTaxInclusive')),
          '',
          '',
        ],
      ),
    [t, i18n.language, quotationImportDict],
  );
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
    () => listQuotationSalesmen({ list_scope: listScopeFilter }),
    [listScopeFilter],
  );
  const [listTotal, setListTotal] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  /** 列表当前页扁平数据（唯一源：UniTable onTableDataChange，与表格展示一致） */
  const [tableQuotationsFlat, setTableQuotationsFlat] = useState<Quotation[]>([]);
  const invalidateQuotationListCache = useCallback(() => {
    invalidateUniTableListCache(queryClient, QUOTATION_TABLE_CACHE_ID);
    lastQuotationsFlatCacheRef.current = [];
    setTableQuotationsFlat([]);
  }, [queryClient]);
  const scheduleQuotationListReload = useCallback(() => {
    invalidateQuotationListCache();
    pendingListReloadRef.current = true;
  }, [invalidateQuotationListCache]);
  const reloadQuotationList = useCallback(() => {
    invalidateQuotationListCache();
    actionRef.current?.reloadAndRest?.() ?? actionRef.current?.reload?.();
  }, [invalidateQuotationListCache]);
  const clearTableSelection = useCallback(() => {
    actionRef.current?.clearSelected?.();
    setSelectedRowKeys([]);
  }, []);
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [quotationDetail, setQuotationDetail] = useState<Quotation | null>(null);
  /** 默认 false：配置未加载时不应误判为「已开审核」，否则会出现未开审核仍显示「撤回提交」等 */
  const quotationAuditRequired = useAuditRequired('quotation', false);
  const quotationLifecycleDetail = useMemo(
    () => (quotationDetail ? getQuotationLifecycle(quotationDetail, quotationAuditRequired, t) : null),
    [quotationDetail, quotationAuditRequired, t],
  );
  const quotationNextSteps = quotationLifecycleDetail?.nextStepSuggestions;
  const hideQuotationStepperNextRow = Boolean(quotationNextSteps?.length);
  const showQuotationLifecycleNextInTitle =
    Boolean(quotationNextSteps?.length) && !quotationDetail?.conversion_downstream_missing;
  const [syncModalVisible, setSyncModalVisible] = useState(false);

  const [importModalVisible, setImportModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingStatus, setEditingStatus] = useState<string | null>(null);
  /** 新建已 create 但未离页时钉住 id，避免保存并审核中途失败后再点又走 create */
  const createdQuotationIdRef = useRef<number | null>(null);
  const commitAfterSaveRef = useRef(false);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [pendingCreateCustomerId, setPendingCreateCustomerId] = useState<number | null>(null);
  const [effectiveRuleCode, setEffectiveRuleCode] = useState<string | null>(null);
  const [effectiveAutoGen, setEffectiveAutoGen] = useState<boolean | null>(null);
  const formRef = useRef<any>(null);
  /** 上一次表头预计交货日期，改表头时同步曾跟随表头的明细行 */
  const lastHeaderDeliveryRef = useRef<ReturnType<typeof dayjs> | null>(null);
  const lastPriceTypeRef = useRef<PriceTypeValue>(DEFAULT_SALES_PRICE_TYPE);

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
  const [quotationEditingIncl, setQuotationEditingIncl] = useState<{ index: number; value: number | null } | null>(
    null,
  );
  const quotationEditingInclValueRef = useRef<number | null>(null);
  const skipLineAmountResyncRef = useRef(false);

  const handleQuotationPriceTypeChange = useCallback((nextChecked: boolean) => {
    const nextType: PriceTypeValue = nextChecked ? 'tax_inclusive' : 'tax_exclusive';
    const fromType: PriceTypeValue = nextChecked ? 'tax_exclusive' : 'tax_inclusive';
    lastPriceTypeRef.current = nextType;
    setQuotationEditingIncl(null);
    quotationEditingInclValueRef.current = null;
    deferConvertLineItemsByPriceType(formRef.current, fromType, nextType, {
      quantityField: 'quote_quantity',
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

  const [customerList, setCustomerList] = useState<any[]>([]);
  const [userList, setUserList] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const quotationSalesmanSearchOptions = useMemo(
    () =>
      userList.map((u) => ({
        label: normalizeUserDisplayName(u.full_name || u.username) || String(u.id),
        value: u.id,
      })),
    [userList],
  );
  const quotationCustomerSearchOptions = useMemo(
    () =>
      customerList
        .map((c: any) => ({
          label: String(c.name ?? c.customer_name ?? '').trim() || String(c.id ?? ''),
          value: Number(c.id ?? c.customer_id),
        }))
        .filter((o) => Number.isFinite(o.value) && o.value > 0),
    [customerList],
  );
  const [materialList, setMaterialList] = useState<any[]>([]);
  const materialListRef = React.useRef(materialList);
  materialListRef.current = materialList;

  /** 物料缓存：选中/导入时按需写入，禁止进页预拉全量 */
  const mergeMaterialsCache = useCallback((rows: Material[]) => {
    if (!rows.length) return;
    setMaterialList((prev) => {
      const byId = new Map<number, any>();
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

  const [productScope, setProductScope] = useState<'make' | 'all'>('make');
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const materialSourceType = productScope === 'make' ? 'Make' : undefined;
  const productColumnTitle = (
    <ProductScopeColumnTitle productScope={productScope} onProductScopeChange={setProductScope} />
  );

  /** 发货方式字典选项（数据字典 SHIPPING_METHOD） */
  const [shippingMethodOptions, setShippingMethodOptions] = useState<Array<{ label: string; value: string }>>([]);
  /** 付款条件字典选项（数据字典 PAYMENT_TERMS） */
  const [paymentTermsOptions, setPaymentTermsOptions] = useState<Array<{ label: string; value: string }>>([]);
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [followUpPreset, setFollowUpPreset] = useState<CustomerFollowUpPreset | null>(null);
  type QuotationPushTarget = 'sales_order' | 'sales_review';
  const [pushPreviewOpen, setPushPreviewOpen] = useState(false);
  const [pushPreviewLoading, setPushPreviewLoading] = useState(false);
  const [pushPreviewConfirming, setPushPreviewConfirming] = useState(false);
  const [pushPreviewData, setPushPreviewData] = useState<QuotationPushPreviewResponse | null>(null);
  const [pushPreviewTarget, setPushPreviewTarget] = useState<QuotationPushTarget | null>(null);
  const [pushPreviewRecord, setPushPreviewRecord] = useState<Quotation | null>(null);
  const [pushSelectedItemIds, setPushSelectedItemIds] = useState<number[]>([]);
  const leaveQuotationFormPage = useLeaveFormTab(QUOTATION_LIST_PATH);

  const { runAfterPersist: runQuotationSaveAndAudit, initiatorModal: quotationInitiatorModal } =
    useDocumentFormCommitAndSubmitReview({
      entityType: 'quotation',
      entityLabel: t('app.kuaizhizao.quotation.entityName'),
      commit: submitQuotation,
      submitReview: submitQuotationForReview,
      onSuccess: () => {
        createdQuotationIdRef.current = null;
        scheduleQuotationListReload();
        leaveQuotationFormPage();
        invalidateMenuBadgeCounts();
      },
    });

  const currentUser = useCurrentUser();
  const quotationPerms = useResourcePermissions(QUOTATION_RESOURCE);
  const salesContractPerms = useResourcePermissions(SALES_CONTRACT_RESOURCE);
  const permDeniedTitle = t('common.permissionDenied');
  const detailCapabilityGates = useQuotationCapabilities(
    quotationDetail,
    quotationPerms,
    salesContractPerms,
    t,
    permDeniedTitle,
  );
  const canSubmitQuotation = hasModulePermission(currentUser ?? undefined, QUOTATION_RESOURCE, 'submit');
  const canRevokeQuotation = hasModulePermission(currentUser ?? undefined, QUOTATION_RESOURCE, 'revoke');
  const canReviewQuotation = hasReviewPermission(currentUser ?? undefined, QUOTATION_RESOURCE);

  useEffect(() => {
    if (!isFormPage) return;
    let cancelled = false;
    const loadUsers = async () => {
      setUsersLoading(true);
      try {
        const userRes = await searchUserDisplay({ page: 1, page_size: 100, is_active: true });
        if (!cancelled) {
          setUserList(displayItemsToUsers(userRes.items || []));
        }
      } catch {
        if (!cancelled) setUserList([]);
      } finally {
        if (!cancelled) setUsersLoading(false);
      }
    };
    void loadUsers();
    return () => {
      cancelled = true;
    };
  }, [currentUser, isFormPage]);

  useEffect(() => {
    if (materialList.length > 0) {
      registerMaterialsForUnitSelect(materialList);
    }
  }, [materialList]);

  const applyCustomerToQuotationForm = useCallback(
    (c: Record<string, any> | null) => {
      applyCustomerFormFields(formRef, c, {
        users: userList,
        customerList,
        includeCustomerId: true,
        paymentTermsOptions,
      });
      const items = normalizeFormListItems<Record<string, unknown>>(formRef.current?.getFieldValue('items'));
      items.forEach((_, idx) => {
        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
          asOfField: 'quotation_date',
        });
      });
    },
    [userList, customerList, paymentTermsOptions],
  );

  const applyCustomerById = useCallback(
    (customerId: number) => {
      const customer = customerList.find((x: any) => Number(x.id ?? x.customer_id) === Number(customerId));
      if (!customer) return false;
      applyCustomerToQuotationForm(customer as Record<string, any>);
      return true;
    },
    [customerList, applyCustomerToQuotationForm],
  );

  useEffect(() => {
    if (isFormPage) return;
    if (!pendingListReloadRef.current) return;
    pendingListReloadRef.current = false;
    const timer = window.setTimeout(() => {
      actionRef.current?.reloadAndRest?.() ?? actionRef.current?.reload?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isFormPage, location.pathname]);

  useEffect(() => {
    if (!isFormPage) {
      formPageInitializedRef.current = false;
      return;
    }
    const titleKey = isCreatePage
      ? 'app.kuaizhizao.menu.sales-management.quotations.new'
      : 'app.kuaizhizao.menu.sales-management.quotations.edit';
    const title = t(titleKey);
    const searchParams = new URLSearchParams(location.search || '');
    searchParams.delete('_refresh');
    const cleanSearch = searchParams.toString();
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

  useEffect(() => {
    if (!isFormPage || formPageInitializedRef.current) return;
    formPageInitializedRef.current = true;
    if (isCreatePage) {
      const raw = searchParams.get('customerId');
      const customerId = raw != null ? Number(raw) : NaN;
      void initQuotationCreateForm(
        Number.isFinite(customerId) && customerId > 0 ? { customerId } : undefined,
      );
    } else if (editRouteId) {
      void initQuotationEditForm(editRouteId);
    }
  }, [isFormPage, isCreatePage, editRouteId, searchParams]);

  useEffect(() => {
    const loadShippingMethod = async () => {
      try {
        const dict = await getDataDictionaryByCode('SHIPPING_METHOD');
        const items = await getDictionaryItemList(dict.uuid, true);
        setShippingMethodOptions(
          items.sort((a, b) => a.sort_order - b.sort_order).map((it) => ({ label: it.label, value: it.value }))
        );
      } catch (e: any) {
        setShippingMethodOptions([]);
      }
    };
    const loadPaymentTerms = async () => {
      try {
        const dict = await getDataDictionaryByCode('PAYMENT_TERMS');
        const items = await getDictionaryItemList(dict.uuid, true);
        setPaymentTermsOptions(
          items.sort((a, b) => a.sort_order - b.sort_order).map((it) => ({ label: it.label, value: it.value }))
        );
      } catch (e: any) {
        setPaymentTermsOptions([]);
      }
    };
    loadShippingMethod();
    loadPaymentTerms();
  }, []);

  /** 高级搜索与列表列统一定义，避免 dataIndex 重复 */
  const quotationAuditColumn = createListAuditPhaseColumn<Quotation>({
    t,
    auditEnabled: quotationAuditRequired,
  });
  const columns: ProColumns<Quotation>[] = [
    {
      title: t('app.kuaizhizao.quotation.colCustomerQuotation'),
      key: 'quotation_code',
      dataIndex: 'quotation_code',
      width: 240,
      minWidth: 240,
      uniTableKeepWidth: true,
      uniTablePrimaryFlex: false,
      resizable: false,
      fixed: 'left',
      order: 10,
      sorter: true,
      fieldProps: { placeholder: t('app.kuaizhizao.quotation.colQuotationCode') },
      render: (_, r) => {
        const party = resolveDocumentStackedPartyPrimary(QUOTATION_FIELD_RESOURCE, r);
        return (
          <UniTableStackedPrimaryCell
            primary={party?.primary ?? ''}
            primaryContent={party?.primaryContent}
            secondary={String(r.quotation_code ?? '')}
          />
        );
      },
    },
    {
      title: t('app.kuaizhizao.quotation.colSeries'),
      dataIndex: 'quotation_series_code',
      width: 140,
      ellipsis: true,
      hideInTable: true,
      order: 12,
      fieldProps: { placeholder: t('app.kuaizhizao.quotation.colSeries') },
      render: (_, r) => r.quotation_series_code || r.quotation_code || '-',
    },
    {
      title: t('app.kuaizhizao.customerFollowUp.colCustomer'),
      dataIndex: 'customer_id',
      hideInTable: true,
      order: 20,
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        filterOption: false,
        placeholder: t('field.customer.name'),
      },
      debounceTime: 300,
      request: async ({ keyWords }) => {
        const res = await searchReferenceDisplay({
          resource: 'master-data:supply-chain:customer',
          hostResource: 'kuaizhizao:quotation',
          keyword: typeof keyWords === 'string' ? keyWords.trim() : undefined,
          pageSize: 20,
        });
        return referenceDisplayToIdOptions(res.items);
      },
    },
    {
      title: t('app.kuaizhizao.quotation.colSalesman'),
      dataIndex: 'salesman_id',
      hideInTable: true,
      order: 21,
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        filterOption: false,
        placeholder: t('field.customer.salesmanPlaceholder'),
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
      title: t('app.kuaizhizao.quotation.colVersion'),
      dataIndex: 'version_no',
      width: 88,
      minWidth: 88,
      uniTableKeepWidth: true,
      resizable: false,
      sorter: true,
      hideInSearch: true,
      order: 11,
      render: (_, r) => (
        <MarkerTag color="processing">
          {t('app.kuaizhizao.quotation.versionDisplay', { n: r.version_no ?? 1 })}
        </MarkerTag>
      ),
    },
    {
      title: t('app.kuaizhizao.quotation.colLineMaterials'),
      key: 'quotation_line_materials',
      dataIndex: 'quotation_line_materials',
      // RemainderFlex：明细物料名预览；身份 key 进 rank，不改其它列 key
      minWidth: 160,
      uniTablePrimaryFlex: true,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: false,
      hideInSearch: true,
      onCell: () => ({ style: { whiteSpace: 'normal' } }),
      render: (_, r) => renderDocumentLineMaterialsPreview(r.items, t),
    },
    {
      title: t('app.kuaizhizao.salesOrder.totalQuantity'),
      dataIndex: 'total_quantity',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: formatQuantity,
    },
    {
      title: t('app.kuaizhizao.quotation.colTotalAmount'),
      dataIndex: 'total_amount',
      width: 110,
      minWidth: 110,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
      sorter: true,
      hideInSearch: true,
      render: (_, r) => <AmountDisplay resource={QUOTATION_FIELD_RESOURCE} fieldName="total_amount" value={r.total_amount} prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)} />,
    },
    {
      title: t('app.kuaizhizao.quotation.colSalesPersonnel'),
      key: 'salesman_quotation_date_stacked',
      dataIndex: 'salesman_name',
      ...UNI_TABLE_STACKED_AUDIT_COLUMN_DEFAULTS,
      sorter: true,
      hideInSearch: true,
      render: (_, r) => (
        <UniTableStackedPrimaryCell
          primary={normalizeUserDisplayName(r.salesman_name) || '-'}
          secondary={r.quotation_date ? formatDateTime(r.quotation_date, 'YYYY-MM-DD') : '-'}
          secondaryCopyable={false}
          primaryBold={false}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quotation.colDateRange'),
      dataIndex: 'date_range',
      valueType: 'dateRange',
      hideInTable: true,
      fieldProps: { placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')] },
      formItemProps: formDateRangeFormItemProps,
      order: 30,
    },
    {
      title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
      dataIndex: 'downstream_push_progress',
      ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
      render: (_, r) => {
        const percent = quotationDownstreamPushPercent(r);
        return (
          <DocumentPushProgressBar
            percent={percent}
            tooltip={t('app.kuaizhizao.salesManagement.pushProgress.downstreamTooltip', {
              percent,
              status: percent >= 100
                ? t('app.kuaizhizao.salesManagement.pushProgress.pushed')
                : t('app.kuaizhizao.salesManagement.pushProgress.notPushed'),
            })}
            documents={collectQuotationPushDocuments(r, {
              salesOrder: t('components.documentTrackingPanel.docType.sales_order'),
              salesContract: t('components.documentTrackingPanel.docType.sales_contract'),
              salesReview: t('components.documentTrackingPanel.docType.sales_review'),
            })}
            formatMoreDocs={(count) =>
              t('app.kuaizhizao.salesManagement.pushProgress.moreDocs', { count })
            }
          />
        );
      },
    },
    ...buildDocumentAuditColumns<Quotation>(t),
    ...(quotationAuditColumn ? [quotationAuditColumn] : []),
    {
      title: t('app.kuaizhizao.quotation.colLifecycle'),
      dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
      fixed: 'right',
      order: 40,
      valueType: 'select',
      valueEnum: quotationLifecycleValueEnum,
      render: (_, record) => (
        <ListUniLifecycleCell
          lifecycle={getQuotationLifecycle(record, quotationAuditRequired, t)}
          withSubStages
        />
      ),
    },
    ...quotationCustomFieldColumns,
    {
      title: t('common.actions'),
      key: 'action',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => {
        const parts: React.ReactNode[] = [
          <Button {...rowActionKind('read')} key="d" onClick={() => handleDetail(record.id!)}>
            {t('common.detail')}
          </Button>,
        ];
        const canEdit = record.capabilities?.update?.allowed === true && quotationPerms.canUpdate;
        const deletable = record.capabilities?.delete?.allowed === true && quotationPerms.canDelete;
        if (canEdit) {
          parts.push(
            <Button {...rowActionKind('update')} key="e" onClick={() => handleEdit(record)}>
              {t('common.edit')}
            </Button>,
          );
        }
        parts.push(
          <UniWorkflowActions
            key="quotation-workflow"
            {...rowActionKind('skip')}
            record={record}
            entityName={t('app.kuaizhizao.quotation.entityName')}
            auditNodeKey="quotation"
            resourcePrefix="kuaizhizao:quotation"
            unifiedAudit
            statusField="status"
            reviewStatusField="review_status"
            pendingStatuses={['待审核', 'pending_review', 'PENDING_REVIEW', '已发送', 'sent']}
            approvedStatuses={['已审核', '审核通过', 'approved', 'APPROVED']}
            rejectedStatuses={['已驳回', 'rejected', 'REJECTED']}
            onSuccess={() => {
    actionRef.current?.reload();
              if (quotationDetail?.id === record.id) {
                void loadQuotationDetail(record.id!);
              }
            }}
          />
        );
        if (record.capabilities?.reopen?.allowed === true && quotationPerms.canUpdate) {
          parts.push(
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.reopenEdit')} description={t('app.kuaizhizao.quotation.reopenContent')} onConfirm={() => executeReopen(record)}>
              <Button {...rowActionKind('read')} key="ro" onClick={(e) => e.stopPropagation()}>
              {t('app.kuaizhizao.quotation.reopenEdit')}
            </Button>
            </ActionConfirmPopconfirm>
          );
        }
        if (record.capabilities?.revoke_push?.allowed === true && quotationPerms.canUpdate) {
          parts.push(
            <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.revokePush')} description={t('app.kuaizhizao.quotation.revokePushContent')} onConfirm={() => executeRevokePush(record)}>
              <Button {...rowActionKind('skip')} key="rp" icon={<RollbackOutlined />} onClick={(e) => e.stopPropagation()}>
              {t('app.kuaizhizao.quotation.revokePush')}
            </Button>
            </ActionConfirmPopconfirm>
          );
        }
        if (record.customer_id != null && Number.isFinite(Number(record.customer_id))) {
          parts.push(
            <Button {...rowActionAddFollowUpFromDocument()} key="fu" onClick={() => openFollowUpFromQuotation(record)} />
          );
        }
        return parts;
      },
    },
  ];
  const alignedListColumns = alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK);

  const detailTableColumns: ProColumns<QuotationItemRow>[] = useMemo(
    () =>
      alignProColumns<QuotationItemRow>(
        [
          {
            title: t('app.kuaizhizao.quotation.colCustomerQuotation'),
            key: 'quotation_code',
            dataIndex: 'quotation_code',
            ...UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
            fixed: 'left',
            hideInSearch: false,
            fieldProps: { placeholder: t('app.kuaizhizao.quotation.colQuotationCode') },
            render: (_, record) => {
              const party = resolveDocumentStackedPartyPrimary(QUOTATION_FIELD_RESOURCE, record);
              return (
                <UniTableStackedPrimaryCell
                  primary={party?.primary ?? ''}
                  primaryContent={party?.primaryContent}
                  secondary={String(record.quotation_code ?? '')}
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.quotation.colQuotationCode'),
            dataIndex: 'quotation_code',
            hideInTable: true,
          },
          {
            title: t('app.kuaizhizao.quotation.import.materialName'),
            key: 'material_display',
            dataIndex: 'material_name',
            ...UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
            render: (_, record) => (
              <MaterialStackedCell
                material_name={record.material_name}
                material_code={record.material_code}
                material_spec={record.material_spec}
              />
            ),
          },
          {
            title: t('app.kuaizhizao.quotation.import.materialCode'),
            dataIndex: 'material_code',
            hideInTable: true,
          },
          ...buildMaterialModelSpecColumns(t, { readOnly: true, specWidth: 100, modelWidth: 100 }),
          ...buildPartnerMaterialLineColumns(t, 'customer', { readOnly: true, width: 110 }),
          {
            title: t('common.quantity'),
            dataIndex: 'quote_quantity',
            width: 120,
            align: 'right',
            render: (val: unknown, record) => (
              <QuantityWithUnitDisplay quantity={val} unit={record.material_unit} />
            ),
          },
          {
            title: t('app.kuaizhizao.quotation.import.unitPrice'),
            dataIndex: 'unit_price',
            width: 100,
            align: 'right',
            render: (_, record) => (
              <AmountDisplay
                resource={QUOTATION_FIELD_RESOURCE}
                fieldName="unit_price"
                value={record.unit_price}
                prefix={resolveDocumentCurrencyInputPrefix(record.currency_code)}
              />
            ),
          },
          {
            title: t('app.kuaizhizao.quotation.colTotalAmount'),
            dataIndex: 'total_amount',
            width: 110,
            align: 'right',
            render: (_, record) => (
              <AmountDisplay
                resource={QUOTATION_FIELD_RESOURCE}
                fieldName="total_amount"
                value={record.total_amount}
                prefix={resolveDocumentCurrencyInputPrefix(record.currency_code)}
              />
            ),
          },
          {
            title: t('app.kuaizhizao.quotation.colQuotationDate'),
            dataIndex: 'quotation_date',
            width: 132,
            uniTableKeepWidth: true,
            hideInSearch: true,
            render: (_: unknown, row) =>
              row.quotation_date ? formatDateTime(row.quotation_date, 'YYYY-MM-DD') : '-',
          },
          {
            title: t('app.kuaizhizao.quotation.import.deliveryDate'),
            dataIndex: 'delivery_date',
            width: 132,
            uniTableKeepWidth: true,
            hideInSearch: true,
            render: (_: unknown, row) =>
              row.delivery_date ? formatDateTime(row.delivery_date, 'YYYY-MM-DD') : '-',
          },
          {
            title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
            key: 'line_push_progress',
            dataIndex: 'line_push_progress',
            ...DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS,
            render: (_: unknown, record) => {
              const percent = quotationDownstreamPushPercent(record);
              return (
                <DocumentPushProgressBar
                  percent={percent}
                  tooltip={t('app.kuaizhizao.salesManagement.pushProgress.downstreamTooltip', {
                    percent,
                    status: percent >= 100
                      ? t('app.kuaizhizao.salesManagement.pushProgress.pushed')
                      : t('app.kuaizhizao.salesManagement.pushProgress.notPushed'),
                  })}
                  documents={collectQuotationPushDocuments(record, {
                    salesOrder: t('components.documentTrackingPanel.docType.sales_order'),
                    salesContract: t('components.documentTrackingPanel.docType.sales_contract'),
                    salesReview: t('components.documentTrackingPanel.docType.sales_review'),
                  })}
                  formatMoreDocs={(count) =>
                    t('app.kuaizhizao.salesManagement.pushProgress.moreDocs', { count })
                  }
                />
              );
            },
          },
          {
            title: t('app.kuaizhizao.quotation.colLifecycle'),
            dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
            fixed: 'right',
            hideInSearch: false,
            valueEnum: quotationLifecycleValueEnum,
            render: (_, record) => (
              <ListUniLifecycleCell
                lifecycle={getQuotationLifecycle(record, quotationAuditRequired, t)}
                withSubStages
              />
            ),
          },
        ],
        GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK,
      ),
    [quotationAuditRequired, quotationLifecycleValueEnum, t],
  );

  // columns 定义已合并

  const handleDetail = async (id: number) => {
    try {
      const res = await getQuotation(id);
      if (res) {
        setQuotationDetail(res);
        setDetailDrawerVisible(true);
        if (res.id != null) {
          await loadQuotationFieldValuesForDetail(res.id);
        }
      }
    } catch (e: any) {
      messageApi.error(t('app.kuaizhizao.quotation.detailFailed'));
    }
  };

  const loadQuotationDetail = useCallback(
    async (id: number) => {
      try {
        const res = await getQuotation(id);
        if (res) {
          setQuotationDetail(res);
          if (res.id != null) {
            await loadQuotationFieldValuesForDetail(res.id);
          }
        }
      } catch (e: any) {
        messageApi.error(e?.message || t('app.kuaizhizao.quotation.detailFailed'));
      }
    },
    [loadQuotationFieldValuesForDetail, messageApi, t],
  );

  /** 从销售订单全链路浮层「打开报价单」跳转携带 state，到达本页后自动打开详情 */
  useEffect(() => {
    const raw = (location.state as { openQuotationDetailId?: unknown } | null)?.openQuotationDetailId;
    const id = typeof raw === 'number' ? raw : raw != null ? Number(raw) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: {} });
    void (async () => {
      try {
        const res = await getQuotation(id);
        if (res) {
          setQuotationDetail(res);
          setDetailDrawerVisible(true);
          if (res.id != null) {
            await loadQuotationFieldValuesForDetail(res.id);
          }
        }
      } catch {
        messageApi.error(t('app.kuaizhizao.quotation.detailFailed'));
      }
    })();
  }, [loadQuotationFieldValuesForDetail, location.state, location.pathname, location.search, navigate, messageApi, t]);

  const openFollowUpFromQuotation = (record: Quotation) => {
    const cid = record.customer_id;
    if (cid == null || !Number.isFinite(Number(cid))) {
      messageApi.warning(t('app.kuaizhizao.customerFollowUp.needCustomerForFollowUp'));
      return;
    }
    setFollowUpPreset({
      customer_id: Number(cid),
      quotation_id: record.id != null ? record.id : undefined,
      quotation_code: record.quotation_code ?? undefined,
    });
    setFollowUpModalOpen(true);
  };

  const handleEdit = (record: Quotation) => {
    if (!record.id) return;
    navigate(quotationEditPath(record.id));
  };

  const executeDelete = async (record: Quotation) => {
    try {
      await deleteQuotation(record.id!);
      messageApi.success(t('common.deleteSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      setSelectedRowKeys((prev) => prev.filter((k) => Number(k) !== record.id!));
      if (quotationDetail?.id === record.id) {
        closeQuotationDetailDrawer();
      }
    } catch (error: any) {
      messageApi.error(error.message || t('common.deleteFailed'));
    }
  };

  const handleItemImport = async (data: any[][]) => {
    const priceTypeForm = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
    const rows = data.slice(2);
    const loaded = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.quotation);
    if (loaded.length) mergeMaterialsCache(loaded);
    const materialsForImport = await resolveMaterialsByCodesForImport(
      collectImportMaterialCodes(rows, 0),
      loaded.length ? loaded : materialListRef.current,
    );
    if (materialsForImport.length) mergeMaterialsCache(materialsForImport);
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

        const material = findMaterialByImportCode(materialsForImport, materialCode);
        const taxR = material ? getMaterialDefaultTaxRate(material) : 0;
        let unitPrice = price || Number(material?.defaults?.defaultSalePrice ?? material?.default_sale_price) || 0;
        if (priceTypeForm === 'tax_inclusive' && unitPrice > 0) {
          unitPrice = convertUnitPriceByPriceType(unitPrice, taxR, 'tax_exclusive', 'tax_inclusive');
        }

        return {
          material_id: material?.id ?? material?.material_id,
          material_code: material?.main_code ?? material?.mainCode ?? material?.code ?? materialCode,
          material_name: material?.name ?? material?.material_name ?? '',
          material_spec: material?.specification ?? '',
          material_unit: material?.base_unit ?? material?.baseUnit ?? material?.material_unit ?? unit,
          quote_quantity: quantity,
          unit_price: unitPrice,
          tax_rate: taxR,
          item_amount: recalcDocumentStoredLineAmount(
            { qty: quantity, unit_price: unitPrice, tax_rate: taxR },
            priceTypeForm,
          ),
          delivery_date: deliveryDate ? (dayjs(deliveryDate).isValid() ? dayjs(deliveryDate) : undefined) : undefined,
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

  const handleBatchDelete = async (keys: React.Key[]) => {
    const deletableKeys = keys.filter((k) => {
      const q = resolveQuotationByRowKey(k);
      return q != null && q.capabilities?.delete?.allowed === true && quotationPerms.canDelete;
    });
    if (deletableKeys.length === 0) return;
    try {
      for (const k of deletableKeys) {
        await deleteQuotation(Number(k));
      }
      messageApi.success(t('app.kuaizhizao.quotation.batchDeleteSuccess', { count: deletableKeys.length }));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      clearTableSelection();
    } catch (error: any) {
      messageApi.error(error.message || t('common.batchDeleteFailed'));
      throw error;
    }
  };

  const handleBatchOperation = async (
    keys: React.Key[],
    actionName: string,
    action: (id: number) => Promise<any>
  ) => {
    if (keys.length === 0) return;
    let successCount = 0;
    let failedCount = 0;
    const failedItems: Array<{ id: number; error: string }> = [];
    for (const k of keys) {
      const id = Number(k);
      try {
        await action(id);
        successCount += 1;
      } catch (error: any) {
        failedCount += 1;
        failedItems.push({ id, error: error?.message || t('app.kuaizhizao.quotation.batchOperationFailed', { action: actionName }) });
      }
    }
    if (failedCount === 0) {
      messageApi.success(t('app.kuaizhizao.quotation.batchOperationSuccess', { action: actionName, count: successCount }));
    } else {
      messageApi.warning(t('app.kuaizhizao.quotation.batchOperationPartial', { action: actionName, success: successCount, failed: failedCount }));
      if (failedItems.length > 0) {
        console.error(`${actionName}失败详情:`, failedItems);
      }
    }
    invalidateMenuBadgeCounts();

    actionRef.current?.reload();
    clearTableSelection();
  };

  const resolveQuotationByRowKey = useCallback(
    (key: React.Key): Quotation | null => {
      const id = Number(key);
      if (!Number.isFinite(id) || id <= 0) return null;
      return (
        tableQuotationsFlat.find((row) => Number(row.id) === id) ??
        lastQuotationsFlatCacheRef.current.find((row) => Number(row.id) === id) ??
        null
      );
    },
    [tableQuotationsFlat],
  );

  const quotationAuditBatchHandlers = useMemo(
    () => ({
      submit: submitQuotation,
      withdraw: withdrawQuotation,
      approve: approveQuotation,
      revoke: revokeReviewQuotation,
    }),
    [],
  );

  const handleQuotationAuditBatchSuccess = useCallback(() => {
    invalidateMenuBadgeCounts();
    actionRef.current?.reload();
    clearTableSelection();
  }, [invalidateMenuBadgeCounts, clearTableSelection]);

  const {
    runAction: runQuotationAuditBatch,
    auditModal: quotationAuditModal,
  } = useAuditBatchRunner<Quotation>({
    permGates: quotationPerms,
    handlers: quotationAuditBatchHandlers,
    onBatchComplete: handleQuotationAuditBatchSuccess,
    auditEntity: {
      entityType: 'quotation',
      entityName: t('app.kuaizhizao.quotation.entityName'),
    },
  });

  const handleBatchConfirmCustomer = (keys: React.Key[]) => {
    const confirmableKeys = keys.filter((key) => {
      const q = resolveQuotationByRowKey(key);
      return q != null && q.capabilities?.confirm_customer?.allowed === true && quotationPerms.canAction?.('execute');
    });
    if (confirmableKeys.length === 0) return;
    return handleBatchOperation(
      confirmableKeys,
      t('app.kuaizhizao.quotation.batchConfirmCustomer'),
      (id) => confirmCustomerQuotation(id),
    );
  };

  const handleBatchCancelCustomerConfirm = (keys: React.Key[]) => {
    const cancelableKeys = keys.filter((key) => {
      const q = resolveQuotationByRowKey(key);
      return (
        q != null &&
        q.capabilities?.cancel_customer_confirm?.allowed === true &&
        quotationPerms.canAction?.('execute')
      );
    });
    if (cancelableKeys.length === 0) return;
    return handleBatchOperation(
      cancelableKeys,
      t('app.kuaizhizao.quotation.batchCancelCustomerConfirm'),
      (id) => cancelCustomerConfirmQuotation(id),
    );
  };

  const handleSyncConfirm = async (rows: Record<string, any>[]) => {
    try {
      let successCount = 0;
      for (const row of rows) {
        const payload: Partial<Quotation> = {
          quotation_code: row.quotation_code || row.quotationCode,
          quotation_date: row.quotation_date || row.quotationDate,
          customer_name: row.customer_name || row.customerName,
          total_amount: row.total_amount ?? row.totalAmount,
          status: row.status || '草稿',
          items: Array.isArray(row.items) ? row.items : [],
        };
        await createQuotation(payload, {
          autoSubmit: (payload.status || '草稿') !== '草稿',
        });
        successCount += 1;
      }
      messageApi.success(t('app.kuaizhizao.quotation.syncSuccess', { count: successCount }));
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('app.kuaizhizao.salesOrder.syncFailed'));
    }
  };

  /**
   * 处理列表页批量导入报价单
   * 导入格式：报价单编号, 客户名称, 报价日期, 产品编号, 数量, 单价, 交货日期, 备注
   * 同一报价单编号的多行会合并为一条报价单的多个明细
   */
  const handleListImport = async (data: any[][]) => {
    if (!data || data.length < 2) {
      messageApi.warning(t('app.kuaizhizao.quotation.importDataInvalid'));
      return;
    }
    const headers = (data[0] || []).map((h: any) => String(h || '').trim());
    const rows = data.slice(2).filter((row: any[]) => row?.some((c: any) => c != null && String(c).trim() !== ''));

    if (rows.length === 0) {
      messageApi.warning(t('app.kuaizhizao.quotation.noImportRows'));
      return;
    }

    const headerIndexMap = resolveFactoryImportHeaderIndexMap(
      headers,
      quotationImportTemplate.importHeaderMap,
    );
    const idx = {
      code: headerIndexMap['code'] ?? -1,
      customer: headerIndexMap['customer'] ?? -1,
      date: headerIndexMap['date'] ?? -1,
      material: headerIndexMap['material'] ?? -1,
      qty: headerIndexMap['quantity'] ?? -1,
      price: headerIndexMap['unitPrice'] ?? -1,
      delivery: headerIndexMap['delivery'] ?? -1,
      validUntil: headerIndexMap['validUntil'] ?? -1,
      customerContact: headerIndexMap['customerContact'] ?? -1,
      customerPhone: headerIndexMap['customerPhone'] ?? -1,
      shippingAddress: headerIndexMap['shippingAddress'] ?? -1,
      shippingMethod: headerIndexMap['shippingMethod'] ?? -1,
      paymentTerms: headerIndexMap['paymentTerms'] ?? -1,
      currency: headerIndexMap['currency'] ?? -1,
      priceType: headerIndexMap['priceType'] ?? -1,
      salesman: headerIndexMap['salesman'] ?? -1,
      notes: headerIndexMap['notes'] ?? -1,
    };

    if (idx.customer < 0 || idx.date < 0 || idx.material < 0 || idx.qty < 0) {
      messageApi.error(t('app.kuaizhizao.quotation.missingRequiredColumns'));
      return;
    }

    const loaded = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.quotation);
    if (loaded.length) mergeMaterialsCache(loaded);
    const materialsForListImport = await resolveMaterialsByCodesForImport(
      collectImportMaterialCodes(rows, idx.material),
      loaded.length ? loaded : materialListRef.current,
    );
    if (materialsForListImport.length) mergeMaterialsCache(materialsForListImport);

    const errors: Array<{ row: number; message: string }> = [];
    const groupMap = new Map<
      string,
      {
        code?: string;
        customer: string;
        date: string;
        validUntil?: string;
        customerContact?: string;
        customerPhone?: string;
        shippingAddress?: string;
        shippingMethod?: string;
        paymentTerms?: string;
        currency?: string;
        priceType?: string;
        salesman?: string;
        items: any[];
      }
    >();
    const cell = (row: any[], i: number) => (i >= 0 ? String(row[i] ?? '').trim() : '');

    rows.forEach((row: any[], i: number) => {
      const rowNum = i + 3;
      const customerName = cell(row, idx.customer);
      const dateVal = cell(row, idx.date);
      const materialCode = normalizeImportMaterialCode(cell(row, idx.material));
      const qtyVal = row[idx.qty];
      const qty = Number(qtyVal);
      if (!customerName) {
        errors.push({ row: rowNum, message: t('app.kuaizhizao.quotation.validation.customerRequired') });
        return;
      }
      if (!dateVal) {
        errors.push({ row: rowNum, message: t('app.kuaizhizao.quotation.validation.dateRequired') });
        return;
      }
      if (!materialCode) {
        errors.push({ row: rowNum, message: t('app.kuaizhizao.quotation.validation.materialRequired') });
        return;
      }
      if (isNaN(qty) || qty <= 0) {
        errors.push({ row: rowNum, message: t('app.kuaizhizao.quotation.validation.qtyPositive') });
        return;
      }

      const mat = findMaterialByImportCode(materialsForListImport, materialCode);
      if (!mat) {
        errors.push({ row: rowNum, message: t('app.kuaizhizao.quotation.validation.materialNotFound', { code: materialCode }) });
        return;
      }

      const code = cell(row, idx.code);
      const price = idx.price >= 0 ? (Number(row[idx.price]) || 0) : 0;
      const delivery = cell(row, idx.delivery) || undefined;
      const notes = cell(row, idx.notes) || undefined;

      const groupKey = code || `${customerName}|${dateVal}`;
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, {
          code: code || undefined,
          customer: customerName,
          date: dateVal,
          validUntil: cell(row, idx.validUntil) || undefined,
          customerContact: cell(row, idx.customerContact) || undefined,
          customerPhone: cell(row, idx.customerPhone) || undefined,
          shippingAddress: cell(row, idx.shippingAddress) || undefined,
          shippingMethod: quotationImportDict.parseDict('SHIPPING_METHOD', cell(row, idx.shippingMethod)),
          paymentTerms: quotationImportDict.parseDict('PAYMENT_TERMS', cell(row, idx.paymentTerms)),
          currency: quotationImportDict.parseDict('CURRENCY', cell(row, idx.currency)) || defaultQuotationCurrency,
          priceType: parseImportPriceType(cell(row, idx.priceType), t),
          salesman: cell(row, idx.salesman) || undefined,
          items: [],
        });
      }
      const g = groupMap.get(groupKey)!;
      g.items.push({
        material_id: mat.id,
        material_code: mat.mainCode || mat.code,
        material_name: mat.name,
        material_spec: mat.specification || '',
        material_unit: mat.baseUnit || '件',
        quote_quantity: qty,
        unit_price: price,
        tax_rate: 0,
        delivery_date: delivery || undefined,
        notes: notes || undefined,
      });
    });

    if (errors.length > 0) {
      getAntdModal().warning({
        title: t('app.kuaizhizao.quotation.validationFailed'),
        width: 600,
        content: (
          <div>
            <p>{t('app.master-data.validationFailedIntro')}</p>
            <List
              size="small"
              dataSource={errors}
              renderItem={(item) => (
                <List.Item>
                  <Typography.Text type="danger">{t('app.kuaizhizao.quotation.importRowError', { row: item.row, message: item.message })}</Typography.Text>
                </List.Item>
              )}
            />
          </div>
        ),
      });
      return;
    }

    const toImport: Partial<Quotation>[] = [];
    groupMap.forEach((g) => {
      const cust = customerList.find((c: any) => ((c.name || c.code || '').trim() === g.customer.trim()) || ((c.customer_name || '').trim() === g.customer.trim()));
      toImport.push({
        quotation_code: g.code,
        quotation_date: g.date,
        valid_until: g.validUntil,
        customer_id: cust?.id,
        customer_name: g.customer,
        customer_contact: g.customerContact,
        customer_phone: g.customerPhone,
        shipping_address: g.shippingAddress,
        shipping_method: g.shippingMethod,
        payment_terms: g.paymentTerms,
        currency_code: g.currency,
        price_type: g.priceType,
        salesman_name: g.salesman,
        status: '草稿',
        items: g.items,
      });
    });

    if (toImport.length === 0) {
      messageApi.warning(t('app.kuaizhizao.quotation.noImportData'));
      return;
    }

    try {
      const result = await importInChunksViaPerItemCreate({
        items: toImport,
        createOne: async (item, _index) =>
          createQuotation(item, {
            autoSubmit: (item.status || '草稿') !== '草稿',
          }),
        title: t('app.kuaizhizao.quotation.importing'),
        chunkSize: 100,
        concurrency: 4,
      });

      if (result.failureCount > 0) {
        getAntdModal().warning({
          title: t('app.kuaizhizao.quotation.importPartialTitle'),
          width: 600,
          content: (
            <div>
              <p><strong>{t('app.kuaizhizao.quotation.importResult', { success: result.successCount, failed: result.failureCount })}</strong></p>
              {result.errors.length > 0 && (
                <List
                  size="small"
                  dataSource={result.errors}
                  renderItem={(e) => (
                    <List.Item><Typography.Text type="danger">{t('app.kuaizhizao.quotation.importRowError', { row: e.row, message: e.error })}</Typography.Text></List.Item>
                  )}
                />
              )}
            </div>
          ),
        });
      } else {
        messageApi.success(t('app.kuaizhizao.quotation.importSuccess', { count: result.successCount }));
      }
      if (result.successCount > 0) {
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('common.importFailed'));
    }
  };

  const showQuotationPushPreview = useCallback(
    (record: Quotation, target: QuotationPushTarget) => {
      setPushPreviewOpen(true);
      setPushPreviewLoading(true);
      setPushPreviewConfirming(false);
      setPushPreviewData(null);
      setPushPreviewTarget(target);
      setPushPreviewRecord(record);
      setPushSelectedItemIds([]);
      const fetchPreview =
        target === 'sales_order'
          ? () => previewPushQuotationToSalesOrder(record.id!)
          : () => previewPushQuotationToSalesReview(record.id!);
      void fetchPreview()
        .then((res) => {
          setPushPreviewData(res);
          const defaultIds = (res.items || [])
            .filter((row) => Number(row.max_push_quantity) > 0)
            .map((row) => Number(row.item_id));
          setPushSelectedItemIds(defaultIds);
        })
        .catch((error: any) => {
          messageApi.error(error?.message || error?.detail || t('app.kuaizhizao.quotation.pushPreviewFailed'));
          setPushPreviewOpen(false);
          setPushPreviewRecord(null);
          setPushPreviewTarget(null);
        })
        .finally(() => setPushPreviewLoading(false));
    },
    [messageApi, t],
  );

  const resetPushPreviewModal = () => {
    setPushPreviewOpen(false);
    setPushPreviewData(null);
    setPushPreviewRecord(null);
    setPushPreviewTarget(null);
    setPushSelectedItemIds([]);
  };

  const handlePushPreviewConfirm = async () => {
    if (!pushPreviewRecord?.id || !pushPreviewData || !pushPreviewTarget) return;
    const selectedIds = pushSelectedItemIds.filter((id) => Number.isFinite(id) && id > 0);
    if (pushPreviewData.has_blocking_issues) return;
    if (selectedIds.length === 0) {
      messageApi.warning(t('app.kuaizhizao.quotation.pushPreviewSelectAtLeastOne'));
      return;
    }
    const pushableIds = (pushPreviewData.items || [])
      .filter((row) => Number(row.max_push_quantity) > 0)
      .map((row) => Number(row.item_id));
    if (
      selectedIds.length !== pushableIds.length ||
      !pushableIds.every((id) => selectedIds.includes(id))
    ) {
      messageApi.warning(t('app.kuaizhizao.quotation.pushPreviewRequiresAllLines'));
      return;
    }

    setPushPreviewConfirming(true);
    try {
      if (pushPreviewTarget === 'sales_order') {
        await handoffQuotationToSalesOrderCreate(navigate, pushPreviewRecord.id, {
          selectedItemIds: selectedIds,
        });
        messageApi.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pushToSalesOrderAction.targetLabel,
          }),
        );
        resetPushPreviewModal();
        closeQuotationDetailDrawer();
        return;
      } else {
        await handoffQuotationToSalesReviewCreate(navigate, pushPreviewRecord.id, {
          selectedItemIds: selectedIds,
        });
        messageApi.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pushToSalesReviewAction.targetLabel,
          }),
        );
        resetPushPreviewModal();
        closeQuotationDetailDrawer();
        return;
      }
      resetPushPreviewModal();
    } catch (error: any) {
      messageApi.error(
        formatApiErrorDetail(error?.response?.data?.detail) ||
          error?.message ||
          error?.detail ||
          (pushPreviewTarget === 'sales_order'
            ? t('app.kuaizhizao.quotation.convertFailed')
            : t('app.kuaizhizao.quotation.pushToSalesReviewFailed', { defaultValue: '下推订单评审失败' })),
      );
    } finally {
      setPushPreviewConfirming(false);
    }
  };

  const handleConvert = (record: Quotation) => {
    void (async () => {
      if (!record.id) return;
      try {
        const preview = await previewPushQuotationToSalesOrder(record.id);
        if (preview.has_blocking_issues) {
          messageApi.warning(
            quotationCapabilityReasonMessage(preview.blocking_reason as any, t) ||
              t('app.kuaizhizao.quotation.pushPreviewNoLines'),
          );
          return;
        }
        const pushableIds = (preview.items || [])
          .filter((row) => Number(row.max_push_quantity) > 0)
          .map((row) => Number(row.item_id));
        if (!pushableIds.length) {
          messageApi.warning(t('app.kuaizhizao.quotation.pushPreviewNoLines'));
          return;
        }
        await handoffQuotationToSalesOrderCreate(navigate, record.id, {
          selectedItemIds: pushableIds,
        });
        messageApi.success(
          t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
            target: pushToSalesOrderAction.targetLabel,
          }),
        );
      } catch (error: any) {
        messageApi.error(
          error?.message || error?.detail || t('app.kuaizhizao.quotation.pushPreviewFailed'),
        );
      }
    })();
  };

  const handleConvertToSalesReview = (record: Quotation) => {
    showQuotationPushPreview(record, 'sales_review');
  };

  const executeConfirmCustomer = async (record: Quotation) => {
    try {
      const updated = await confirmCustomerQuotation(record.id!);
      messageApi.success(t('app.kuaizhizao.quotation.customerConfirmSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      setQuotationDetail((prev) => (prev?.id === record.id ? updated : prev));
    } catch (e: any) {
      messageApi.error(e?.message || e?.detail || t('common.operationFailed'));
    }
  };

  const executeCancelCustomerConfirm = async (record: Quotation) => {
    try {
      const updated = await cancelCustomerConfirmQuotation(record.id!);
      messageApi.success(t('app.kuaizhizao.quotation.cancelCustomerConfirmSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      setQuotationDetail((prev) => (prev?.id === record.id ? updated : prev));
    } catch (e: any) {
      messageApi.error(e?.message || e?.detail || t('common.operationFailed'));
    }
  };

  const executeReopen = async (record: Quotation) => {
    try {
      const updated = await reopenQuotation(record.id!);
      messageApi.success(t('app.kuaizhizao.quotation.reopenSuccess'));
      invalidateMenuBadgeCounts();
      actionRef.current?.reload();
      setQuotationDetail((prev) => (prev?.id === record.id ? updated : prev));
    } catch (e: any) {
      messageApi.error(e?.message || e?.detail || t('common.operationFailed'));
    }
  };

  const executeRevokePush = async (record: Quotation) => {
    try {
          const updated = await revokePushQuotation(record.id!);
          messageApi.success(t('app.kuaizhizao.quotation.revokePushSuccess'));
          invalidateMenuBadgeCounts();
    actionRef.current?.reload();
          setQuotationDetail((prev) => (prev?.id === record.id ? updated : prev));
        } catch (e: any) {
          messageApi.error(e?.message || e?.detail || t('common.operationFailed'));
        }
  };

  const executeRevision = async (record: Quotation) => {
    try {
          const created = await createQuotationRevision(record.id!);
          messageApi.success(
            created.quotation_code
              ? t('app.kuaizhizao.quotation.revisionCreatedWithCode', { code: created.quotation_code })
              : t('app.kuaizhizao.quotation.revisionCreated')
          );
          invalidateMenuBadgeCounts();
    actionRef.current?.reload();
          // 创建新版后直接进入编辑页（与「新建」一致），不再跳详情抽屉。
          closeQuotationDetailDrawer();
          if (created.id) {
            navigate(quotationEditPath(created.id));
          }
        } catch (e: any) {
          messageApi.error(e?.message || e?.detail || t('common.operationFailed'));
        }
  };

  const handlePrint = useCallback(
    (record: Quotation) => {
      if (!record.id) return;
      openPrint({
        documentType: 'quotation',
        documentId: record.id,
        pdfDownloadFilename: record.quotation_code
          ? `${record.quotation_code}.pdf`
          : `quotation-${record.id}.pdf`,
      });
    },
    [openPrint],
  );

  const handleToolbarPrint = useCallback(
    async (keys: React.Key[]) => {
      if (!keys || keys.length !== 1) {
        messageApi.warning(t('app.kuaizhizao.quotation.selectOneValid'));
        return;
      }
      const numericId = Number(keys[0]);
      if (!Number.isFinite(numericId) || numericId <= 0) {
        messageApi.warning(t('app.kuaizhizao.quotation.selectOneValid'));
        return;
      }
      try {
        const latest = await getQuotation(numericId);
        if (!latest.capabilities?.print_formal?.allowed) {
          messageApi.warning(
            quotationCapabilityReasonMessage(latest.capabilities?.print_formal?.reason, t) ||
              t('app.kuaizhizao.quotation.formalPrintDenied'),
          );
          return;
        }
        await handlePrint(latest);
      } catch (error: any) {
        messageApi.error(error?.message || t('app.kuaizhizao.quotation.loadFailed'));
      }
    },
    [handlePrint, messageApi, quotationAuditRequired, t],
  );

  const handleToolbarRevision = useCallback(
    async (keys: React.Key[]) => {
      if (!keys || keys.length !== 1) return;
      const numericId = Number(keys[0]);
      if (!Number.isFinite(numericId) || numericId <= 0) {
        messageApi.warning(t('app.kuaizhizao.quotation.selectOneValid'));
        return;
      }
      try {
        const latest = await getQuotation(numericId);
        if (!latest.capabilities?.create_revision?.allowed) {
          messageApi.warning(t('app.kuaizhizao.quotation.revisionOnlyLatest'));
          return;
        }
        executeRevision(latest);
      } catch (error: any) {
        messageApi.error(error?.message || t('app.kuaizhizao.quotation.loadFailed'));
      }
    },
    [executeRevision, messageApi, t]
  );

  const selectedQuotationIdForToolbar = useMemo(() => {
    if (selectedRowKeys.length !== 1) return null;
    const id = Number(selectedRowKeys[0]);
    return Number.isFinite(id) && id > 0 ? id : null;
  }, [selectedRowKeys]);

  /**
   * 工具栏单选：始终拉详情 capabilities（会同步解除无效下游关联）。
   * 禁止仅用列表行 capabilities——客户确认/审核后列表未刷新或跨页缓存会导致下推误灰。
   */
  const [toolbarDetailQuotation, setToolbarDetailQuotation] = useState<Quotation | null>(null);
  const [toolbarDetailQuotationLoading, setToolbarDetailQuotationLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!selectedQuotationIdForToolbar) {
      setToolbarDetailQuotation(null);
      setToolbarDetailQuotationLoading(false);
      return;
    }
    setToolbarDetailQuotationLoading(true);
    void getQuotation(selectedQuotationIdForToolbar)
      .then((full) => {
        if (!cancelled) setToolbarDetailQuotation(full);
      })
      .catch(() => {
        if (!cancelled) {
          setToolbarDetailQuotation(resolveQuotationByRowKey(selectedQuotationIdForToolbar));
        }
      })
      .finally(() => {
        if (!cancelled) setToolbarDetailQuotationLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedQuotationIdForToolbar, resolveQuotationByRowKey, tableQuotationsFlat]);

  const quotationForToolbarPush = toolbarDetailQuotation;
  /** 工具栏单选能力判定统一使用详情 capabilities，与下推菜单一致。 */
  const toolbarSingleSelectionQuotation = toolbarDetailQuotationLoading ? null : toolbarDetailQuotation;

  const quotationRowSelectionGetCheckboxProps = useCallback(
    (record: Quotation) => ({
      disabled: !isQuotationRowSelectable(record, quotationAuditRequired),
    }),
    [quotationAuditRequired],
  );

  /** 工具栏「客户确认」：仅当选中项均可确认（已发送且审核通过/未开审核）时可点 */
  const canToolbarConfirmCustomer = useMemo(() => {
    if (selectedRowKeys.length === 0) return false;
    if (selectedRowKeys.length === 1) {
      const q = toolbarSingleSelectionQuotation;
      return Boolean(q?.capabilities?.confirm_customer?.allowed) && quotationPerms.canAction?.('execute');
    }
    const selected = selectedRowKeys
      .map((key) => resolveQuotationByRowKey(key))
      .filter((q): q is Quotation => q != null);
    if (selected.length !== selectedRowKeys.length) return false;
    return selected.every(
      (q) => q.capabilities?.confirm_customer?.allowed === true && quotationPerms.canAction?.('execute'),
    );
  }, [selectedRowKeys, quotationPerms, resolveQuotationByRowKey, toolbarSingleSelectionQuotation]);

  const canToolbarCancelCustomerConfirm = useMemo(() => {
    if (selectedRowKeys.length === 0) return false;
    if (selectedRowKeys.length === 1) {
      const q = toolbarSingleSelectionQuotation;
      return Boolean(q?.capabilities?.cancel_customer_confirm?.allowed) && quotationPerms.canAction?.('execute');
    }
    const selected = selectedRowKeys
      .map((key) => resolveQuotationByRowKey(key))
      .filter((q): q is Quotation => q != null);
    if (selected.length !== selectedRowKeys.length) return false;
    return selected.every(
      (q) =>
        q.capabilities?.cancel_customer_confirm?.allowed === true &&
        quotationPerms.canAction?.('execute'),
    );
  }, [selectedRowKeys, quotationPerms, resolveQuotationByRowKey, toolbarSingleSelectionQuotation]);

  const selectedQuotationsForToolbar = useMemo(
    () =>
      selectedRowKeys
        .map((key) => resolveQuotationByRowKey(key))
        .filter((q): q is Quotation => q != null),
    [selectedRowKeys, resolveQuotationByRowKey],
  );

  const quotationToolbarAuditMenus = useMemo(() => {
    const canPerm = (action: AuditBatchAction) => {
      const perm = action === 'approve' ? 'audit' : action === 'submit' ? 'submit' : 'revoke';
      return quotationPerms.canAction?.(perm) ?? false;
    };
    const item = (
      key: string,
      action: AuditBatchAction,
      label: string,
      capKey: string,
      rows: Quotation[],
    ): UniBatchMenuItem => ({
      key,
      label,
      disabled:
        selectedQuotationsForToolbar.length > 0
        && !defaultAuditBatchAllowed(rows, canPerm(action), capKey, (row) => row),
      onClick: (keys) => {
        const idSet = new Set(rows.map((row) => String(row.id)));
        return runQuotationAuditBatch(
          action,
          keys.filter((rowKey) => idSet.has(String(rowKey))),
          rows,
          quotationAuditRequired,
        );
      },
    });
    const capOn = (row: Quotation, capKey: string) => pickCapability(row, capKey)?.allowed === true;
    const submittedRows = selectedQuotationsForToolbar.filter(
      (row) => String(row.review_status || '').trim() === 'SUBMITTED' && capOn(row, 'withdraw_submit'),
    );
    const pendingRows = selectedQuotationsForToolbar.filter((row) => {
      const review = String(row.review_status || '').trim();
      return review !== 'SUBMITTED' && isPendingReviewStatus(review) && capOn(row, 'withdraw_submit');
    });
    const submitReviewRows = selectedQuotationsForToolbar.filter((row) =>
      (row.audit?.allowed_actions ?? []).includes('submit_review'),
    );
    const canSubmitReview = quotationPerms.canAction?.('submit') ?? false;
    const submitRows = selectedQuotationsForToolbar.filter((row) => capOn(row, 'submit'));
    const submitMenuItem = item('submit', 'submit', t('common.submit'), 'submit', submitRows);
    const submitDisabled = Boolean(submitMenuItem.disabled);
    return {
      submit: withDocumentSubmitCombinedItem(
        [
          submitMenuItem,
          item('withdraw-submit', 'withdraw', t('app.kuaizhizao.quotation.toolbar.withdrawSubmit'), 'withdraw_submit', submittedRows),
          {
            key: 'submit-review',
            label: t('app.kuaizhizao.quotation.toolbar.submitReview'),
            disabled: selectedQuotationsForToolbar.length > 0 && !(canSubmitReview && submitReviewRows.length > 0),
            onClick: (keys: React.Key[]) => runCapabilityBatchLoop({
              keys,
              records: submitReviewRows,
              capabilityKey: 'submit_review',
              permAllowed: canSubmitReview,
              notAllowedMessage: t('app.kuaizhizao.quotation.toolbar.submitReviewNotAllowed'),
              onRun: (id) => submitQuotationForReview(id),
              message: messageApi,
              t,
              onSuccess: handleQuotationAuditBatchSuccess,
            }),
          },
        ],
        {
          t,
          message: messageApi,
          disabled: submitDisabled,
          commitRecords: submitRows,
          permAllowed: canSubmitReview,
          commit: (id) => submitQuotation(id),
          submitReview: (id) => submitQuotationForReview(id),
          onSuccess: handleQuotationAuditBatchSuccess,
        },
      ),
      audit: [
        item('approve', 'approve', t('components.uniAction.audit'), 'approve', selectedQuotationsForToolbar.filter((row) => capOn(row, 'approve'))),
        item('withdraw-review', 'withdraw', t('app.kuaizhizao.quotation.toolbar.withdrawReview'), 'withdraw_submit', pendingRows),
        item('revoke', 'revoke', t('app.kuaizhizao.quotation.toolbar.revoke'), 'revoke_approval', selectedQuotationsForToolbar.filter((row) => capOn(row, 'revoke_approval'))),
      ] satisfies UniBatchMenuItem[],
    };
  }, [
    handleQuotationAuditBatchSuccess,
    messageApi,
    quotationAuditRequired,
    quotationPerms,
    runQuotationAuditBatch,
    selectedQuotationsForToolbar,
    t,
  ]);

  const quotationToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(() => {
    if (viewTypeState === 'detailTable') return [];
    return [
      ...quotationToolbarAuditMenus.submit,
      { key: 'quotation-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...quotationToolbarAuditMenus.audit,
    ];
  }, [quotationToolbarAuditMenus.audit, quotationToolbarAuditMenus.submit, viewTypeState]);

  const canToolbarBatchDelete = useMemo(
    () => quotationBatchDeleteAllowed(selectedQuotationsForToolbar, quotationPerms.canDelete),
    [selectedQuotationsForToolbar, quotationPerms.canDelete],
  );

  const canToolbarCreateRevision = useMemo(() => {
    if (selectedRowKeys.length !== 1) return false;
    const q = toolbarSingleSelectionQuotation;
    return q?.capabilities?.create_revision?.allowed === true && quotationPerms.canCreate;
  }, [selectedRowKeys.length, toolbarSingleSelectionQuotation, quotationPerms.canCreate]);

  const toolbarPrintDisabledReason = useMemo(() => {
    if (!quotationPerms.canPrint) return permDeniedTitle;
    if (selectedRowKeys.length !== 1) return undefined;
    const q = toolbarSingleSelectionQuotation;
    if (!q) return undefined;
    if (q.capabilities?.print_formal?.allowed === true) return undefined;
    return (
      quotationCapabilityReasonMessage(q.capabilities?.print_formal?.reason, t) ||
      t('app.kuaizhizao.quotation.formalPrintDenied')
    );
  }, [
    quotationPerms.canPrint,
    permDeniedTitle,
    selectedRowKeys.length,
    toolbarSingleSelectionQuotation,
    t,
  ]);

  const handleTableDataChange = useCallback((data: QuotationTableRow[]) => {
    const flat = flattenQuotationTableRows(data);
    lastQuotationsFlatCacheRef.current = flat;
    setTableQuotationsFlat(flat);
  }, []);

  const buildToolbarPushMenuItems = useCallback(
    (record: Quotation) => {
      const superseded = isQuotationSuperseded(record);
      const orderBizAllowed = quotationCapabilityAllowed(record, 'convert_to_order');
      const reviewBizAllowed = quotationCapabilityAllowed(record, 'convert_to_sales_review');
      const orderPushPermAllowed = quotationCanPushToSalesOrder(quotationPerms);
      const convertible = orderBizAllowed && orderPushPermAllowed;
      const hasContract =
        record.contract_id != null &&
        Number(record.contract_id) > 0 &&
        record.contract_downstream_missing !== true;
      const notLatest = record.is_latest_in_series === false;
      const orderPushTitle = superseded
        ? t('app.kuaizhizao.quotation.supersededConvertHint')
        : hasContract
          ? t('app.kuaizhizao.quotation.alreadyLinkedContract')
          : notLatest
            ? t('app.kuaizhizao.quotation.historyVersionPushHint')
            : !convertible
              ? !orderBizAllowed
                ? quotationCapabilityReasonMessage(record.capabilities?.convert_to_order?.reason, t) ||
                  t('app.kuaizhizao.quotation.pushBlockedStatus', {
                    status: quotationStatusNorm(record) || '-',
                  })
                : permDeniedTitle
              : undefined;
      const reviewPushTitle = superseded
        ? t('app.kuaizhizao.quotation.supersededConvertHint')
        : !reviewBizAllowed
          ? quotationCapabilityReasonMessage(record.capabilities?.convert_to_sales_review?.reason, t) ||
            t('app.kuaizhizao.quotation.pushBlockedStatus', {
              status: quotationStatusNorm(record) || '-',
            })
          : undefined;
      return buildUniPushMenuItems([
        {
          key: 'sales-order',
          label: pushToSalesOrderAction.label,
          disabled: superseded || !convertible,
          title: orderPushTitle,
          onClick: () => {
            if (superseded || !convertible) return;
            void (async () => {
              try {
                const latest = await getQuotation(record.id!);
                handleConvert(latest);
              } catch (error: any) {
                messageApi.error(error?.message || t('app.kuaizhizao.quotation.loadFailed'));
              }
            })();
          },
        },
        {
          key: 'sales-review',
          label: pushToSalesReviewAction.label,
          disabled: superseded || !reviewBizAllowed,
          title: reviewPushTitle,
          onClick: () => {
            if (superseded || !reviewBizAllowed) return;
            void (async () => {
              try {
                const latest = await getQuotation(record.id!);
                handleConvertToSalesReview(latest);
              } catch (error: any) {
                messageApi.error(error?.message || t('app.kuaizhizao.quotation.loadFailed'));
              }
            })();
          },
        },
      ]);
    },
    [
      handleConvert,
      handleConvertToSalesReview,
      messageApi,
      quotationPerms,
      permDeniedTitle,
      pushToSalesOrderAction.label,
      pushToSalesReviewAction.label,
      t,
    ],
  );

  const toolbarPushMenuItems = useMemo(
    () => (quotationForToolbarPush ? buildToolbarPushMenuItems(quotationForToolbarPush) : []),
    [buildToolbarPushMenuItems, quotationForToolbarPush],
  );
  const quotationPushDisabledReason = useMemo(() => {
    if (selectedRowKeys.length === 0) {
      return t('app.kuaizhizao.quotation.push.selectOne', { defaultValue: '请先选择一条报价单' });
    }
    if (selectedRowKeys.length !== 1) {
      return t('app.kuaizhizao.quotation.push.singleOnly', {
        count: selectedRowKeys.length,
        defaultValue: '下推仅支持单条，请仅保留一条选中记录',
      });
    }
    if (toolbarDetailQuotationLoading) {
      return t('app.kuaizhizao.quotation.push.loadingCapabilities', {
        defaultValue: '正在加载下推条件，请稍候',
      });
    }
    if (!quotationForToolbarPush) {
      return t('app.kuaizhizao.quotation.push.rowUnavailable', {
        defaultValue: '当前选中记录暂不可用，请刷新后重试',
      });
    }
    return undefined;
  }, [quotationForToolbarPush, selectedRowKeys.length, t, toolbarDetailQuotationLoading]);

  /**
   * 处理新建报价单
   * 参考销售订单：先打开弹窗，再请求 testGenerateCode 预填编号（不占用序号）
   */
  const defaultQuoteItem = {
    material_id: undefined,
    material_code: '',
    material_name: '',
    material_spec: '',
    material_model: '',
    partner_material_code: '',
    partner_material_name: '',
    material_unit: '件',
    quote_quantity: 1,
    unit_price: undefined,
    tax_rate: 0,
    is_gift: false,
    gift_ref_unit_price: undefined,
    variant_attributes: undefined,
    delivery_date: undefined,
    notes: '',
  };

  async function initQuotationCreateForm(options?: { customerId?: number }) {
    setEditingStatus(null);
    commitAfterSaveRef.current = false;
    createdQuotationIdRef.current = null;
    const prefillCustomerId = options?.customerId;
    lastHeaderDeliveryRef.current = null;
    resetQuotationFormFieldValues();
    formRef.current?.resetFields();
    setEditingId(null);
    setPendingCreateCustomerId(prefillCustomerId ?? null);
    setPreviewCode(null);
    setEffectiveRuleCode(null);
    setEffectiveAutoGen(null);
    lastPriceTypeRef.current = DEFAULT_SALES_PRICE_TYPE;
    const copy = (location.state as { quotationCopy?: Record<string, any> } | null)?.quotationCopy;
    formRef.current?.setFieldsValue({
      items: [defaultQuoteItem],
      currency_code: defaultQuotationCurrency,
      price_type: DEFAULT_SALES_PRICE_TYPE,
      quotation_date: dayjs(),
    });
    setTimeout(() => {
      const copiedItems = Array.isArray(copy?.items) ? copy.items : [];
      if (copy) {
        lastPriceTypeRef.current = normalizeSalesPriceType(copy.price_type) || DEFAULT_SALES_PRICE_TYPE;
        formRef.current?.setFieldsValue({
          quotation_date: copy.quotation_date ? dayjs(copy.quotation_date) : dayjs(),
          valid_until: copy.valid_until ? dayjs(copy.valid_until) : undefined,
          delivery_date: copy.delivery_date ? dayjs(copy.delivery_date) : undefined,
          customer_id: copy.customer_id,
          customer_name: copy.customer_name,
          customer_contact: copy.customer_contact,
          customer_phone: copy.customer_phone,
          salesman_id: copy.salesman_id,
          salesman_name: copy.salesman_name,
          shipping_address: copy.shipping_address,
          shipping_method: copy.shipping_method,
          payment_terms: copy.payment_terms,
          currency_code: copy.currency_code ?? defaultQuotationCurrency,
          price_type: normalizeSalesPriceType(copy.price_type) || DEFAULT_SALES_PRICE_TYPE,
          discount_amount: Number(copy.discount_amount ?? 0) || 0,
          notes: copy.notes,
          attachments: mapAttachmentsToUploadList(copy.attachments),
          items: copiedItems.length
            ? copiedItems.map((it: Record<string, any>) => ({
                ...it,
                delivery_date: it.delivery_date ? dayjs(it.delivery_date) : undefined,
              }))
            : [defaultQuoteItem],
        });
        setPendingCreateCustomerId(null);
      } else {
        formRef.current?.setFieldsValue({
          items: [defaultQuoteItem],
          currency_code: defaultQuotationCurrency,
          price_type: DEFAULT_SALES_PRICE_TYPE,
          quotation_date: dayjs(),
        });
        if (prefillCustomerId != null) {
          const applied = applyCustomerById(prefillCustomerId);
          if (!applied) {
            messageApi.info(t('app.kuaizhizao.quotation.customerLoading'));
          } else {
            setPendingCreateCustomerId(null);
          }
        }
      }
    }, 100);
    try {
      const config = await getCodeRulePageConfig('kuaizhizao-quotation');
      const autoGen = config?.autoGenerate ?? isAutoGenerateEnabled('kuaizhizao-quotation');
      const ruleCode = config?.ruleCode ?? getPageRuleCode('kuaizhizao-quotation');
      setEffectiveRuleCode(ruleCode ?? null);
      setEffectiveAutoGen(autoGen);
      if (autoGen && ruleCode) {
        try {
          const codeResponse = await testGenerateCode({ rule_code: ruleCode });
          const preview = codeResponse.code;
          setPreviewCode(preview ?? null);
          formRef.current?.setFieldsValue({ quotation_code: preview ?? '' });
        } catch (e) {
          console.warn('报价单编号预生成失败:', e);
          setPreviewCode(null);
        }
      } else {
        setPreviewCode(null);
      }
    } catch {
      const ruleCode = getPageRuleCode('kuaizhizao-quotation');
      setEffectiveRuleCode(ruleCode ?? null);
      setEffectiveAutoGen(isAutoGenerateEnabled('kuaizhizao-quotation'));
      if (isAutoGenerateEnabled('kuaizhizao-quotation') && ruleCode) {
        try {
          const codeResponse = await testGenerateCode({ rule_code: ruleCode });
          const preview = codeResponse.code;
          setPreviewCode(preview ?? null);
          formRef.current?.setFieldsValue({ quotation_code: preview ?? '' });
        } catch (e) {
          console.warn('报价单编号预生成失败:', e);
          setPreviewCode(null);
        }
      } else {
        setPreviewCode(null);
      }
    }
  }

  async function initQuotationEditForm(quotationId: number) {
    try {
      const detail = await getQuotation(quotationId, true);
      const lineMaterialIds = (detail.items ?? [])
        .map((it) => (it.material_id != null ? Number(it.material_id) : NaN))
        .filter((id) => Number.isFinite(id) && id > 0);
      const loadedMaterials = await prefetchMaterialsForUnitSelect(lineMaterialIds);
      if (loadedMaterials.size) {
        mergeMaterialsCache([...loadedMaterials.values()]);
      }
      setEditingId(quotationId);
      setEditingStatus(detail.status ?? null);
      commitAfterSaveRef.current = false;
      const editValues = {
        quotation_code: detail.quotation_code,
        quotation_date: detail.quotation_date ? dayjs(detail.quotation_date) : undefined,
        valid_until: detail.valid_until ? dayjs(detail.valid_until) : undefined,
        delivery_date: detail.delivery_date ? dayjs(detail.delivery_date) : undefined,
        customer_id: detail.customer_id,
        customer_name: detail.customer_name,
        customer_contact: detail.customer_contact,
        customer_phone: detail.customer_phone,
        salesman_id: detail.salesman_id != null ? Number(detail.salesman_id) : undefined,
        salesman_name: detail.salesman_name,
        shipping_address: detail.shipping_address,
        shipping_method: detail.shipping_method,
        payment_terms: detail.payment_terms,
        currency_code: detail.currency_code ?? defaultQuotationCurrency,
        notes: detail.notes,
        attachments: mapAttachmentsToUploadList(detail.attachments),
        price_type: normalizeSalesPriceType(detail.price_type),
        discount_amount: Number(detail.discount_amount ?? 0) || 0,
        items: (detail.items || []).map((it) => {
          const taxRate = Number(it.tax_rate) || 0;
          const priceType = normalizeSalesPriceType(detail.price_type);
          return {
          material_id: it.material_id!,
          material_code: it.material_code || '',
          material_name: it.material_name || '',
          material_spec: it.material_spec,
          material_model: (it as { material_model?: string }).material_model ?? '',
          partner_material_code: (it as { partner_material_code?: string }).partner_material_code ?? '',
          partner_material_name: (it as { partner_material_name?: string }).partner_material_name ?? '',
          material_unit: it.material_unit || '',
          quote_quantity: Number(it.quote_quantity) || 0,
          unit_price: Number(it.unit_price) || 0,
          tax_rate: taxRate,
          item_amount: resolveQuotationFormLineItemAmount(
            it.total_amount != null ? Number(it.total_amount) : undefined,
            taxRate,
            priceType,
          ),
          is_gift: Boolean((it as any).is_gift),
          gift_ref_unit_price:
            (it as any).gift_ref_unit_price != null
              ? Number((it as any).gift_ref_unit_price)
              : undefined,
          variant_attributes: parseVariantAttributesValue((it as any).variant_attributes) ?? (it as any).variant_attributes,
          delivery_date: it.delivery_date ? dayjs(it.delivery_date) : undefined,
          notes: it.notes,
          attachments: mapAttachmentsToUploadList(it.attachments),
        };
        }),
      };
      setTimeout(() => {
        formRef.current?.setFieldsValue(editValues);
        lastHeaderDeliveryRef.current = coerceFormDate(editValues.delivery_date);
        lastPriceTypeRef.current = normalizeSalesPriceType(editValues.price_type);
        void loadQuotationFormFieldValues(quotationId).then((fieldFormValues) => {
          formRef.current?.setFieldsValue(fieldFormValues);
        });
      }, 100);
    } catch {
      messageApi.error(t('app.kuaizhizao.quotation.detailFailed'));
      leaveQuotationFormPage();
    }
  }

  function handleCreate(options?: { customerId?: number }) {
    const qs =
      options?.customerId != null && Number.isFinite(options.customerId)
        ? `?customerId=${options.customerId}`
        : '';
    navigate(`${QUOTATION_CREATE_PATH}${qs}`);
  }

  async function handleCopySelectedQuotation() {
    const record = toolbarSingleSelectionQuotation;
    if (!record?.id) {
      messageApi.warning(t('app.kuaizhizao.quotation.selectOneToCopy'));
      return;
    }
    try {
      const data = await getQuotation(record.id, true);
      const items = (data.items ?? []).map((it) => {
        const { id: _id, ...rest } = it as QuotationItem & { id?: number };
        return rest;
      });
      navigate(QUOTATION_CREATE_PATH, {
        state: {
          quotationCopy: {
            customer_id: data.customer_id,
            customer_name: data.customer_name,
            customer_contact: data.customer_contact,
            customer_phone: data.customer_phone,
            quotation_date: data.quotation_date,
            valid_until: data.valid_until,
            delivery_date: data.delivery_date,
            price_type: data.price_type,
            currency_code: data.currency_code,
            discount_amount: data.discount_amount,
            salesman_id: data.salesman_id,
            salesman_name: data.salesman_name,
            shipping_address: data.shipping_address,
            shipping_method: data.shipping_method,
            payment_terms: data.payment_terms,
            notes: data.notes,
            attachments: data.attachments,
            items,
          },
        },
      });
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.quotation.loadQuotationFailed')));
    }
  }

  const canCommitSubmit =
    isCreatePage ||
    editingStatus === '草稿' ||
    editingStatus === '已拒绝' ||
    editingStatus === 'rejected';

  const submitCreate = async (values: any, options?: { commit?: boolean }) => {
    const commit = options?.commit === true;
    const { customData, standardValues } = extractQuotationFormValues(values, formRef.current);
    Object.keys(values).forEach((key) => {
      if (key.startsWith('custom_')) delete values[key];
    });
    Object.assign(values, standardValues);
    const validItems = normalizeFormListItems<any>(values.items).filter((it: any) =>
      isValidSalesLineForSubmit(it, 'quote_quantity'),
    );
    if (!validItems.length) {
      messageApi.error(t('app.kuaizhizao.quotation.validLineHint'));
      throw new Error(t('app.kuaizhizao.quotation.validLineHint'));
    }
    const mainDeliveryStr = toApiDateString(values.delivery_date);
    const submitItems = validItems.map((it: any) =>
      mapQuotationSubmitItem(it, materialList, values.price_type, mainDeliveryStr),
    );
    const missingMaterialMeta = submitItems.find((it) => !it.material_code || !it.material_name);
    if (missingMaterialMeta) {
      messageApi.error(t('app.kuaizhizao.quotation.lineMaterialMissing'));
      throw new Error(t('app.kuaizhizao.quotation.lineMaterialMissing'));
    }
    let quotationCode = values.quotation_code;
    const submitRuleCode = effectiveRuleCode || getPageRuleCode('kuaizhizao-quotation');
    const submitAutoEnabled = effectiveAutoGen ?? isAutoGenerateEnabled('kuaizhizao-quotation');
    if (submitAutoEnabled && submitRuleCode && (quotationCode === previewCode || !quotationCode)) {
      try {
        const codeResponse = await generateCode({ rule_code: submitRuleCode });
        quotationCode = codeResponse.code;
      } catch (e) {
        const msg = getApiErrorMessage(e, t('app.kuaizhizao.quotation.generateCodeFailed'));
        messageApi.error(msg);
        throw e;
      }
    }
    const cust = customerList.find((c: any) => (c.id ?? c.customer_id) === values.customer_id);
    const customerName = cust?.name ?? cust?.customer_name ?? values.customer_name ?? '';
    const created = await createQuotation(
      {
        quotation_code: quotationCode || undefined,
        quotation_date: toApiDateString(values.quotation_date),
        valid_until: toApiDateString(values.valid_until),
        delivery_date: toApiDateString(values.delivery_date),
        customer_id: values.customer_id,
        customer_name: customerName,
        customer_contact: values.customer_contact,
        customer_phone: values.customer_phone,
        salesman_id: values.salesman_id,
        salesman_name: normalizeUserDisplayName(values.salesman_name),
        shipping_address: values.shipping_address,
        shipping_method: values.shipping_method,
        payment_terms: values.payment_terms,
        currency_code: values.currency_code ?? defaultQuotationCurrency,
        notes: values.notes,
        attachments: normalizeDocumentAttachments(values.attachments),
        price_type: normalizeSalesPriceType(values.price_type),
        discount_amount: Number(values.discount_amount ?? 0) || 0,
        items: submitItems,
      },
      { autoSubmit: false },
    );
    if (created?.id != null) {
      createdQuotationIdRef.current = created.id;
      setEditingId(created.id);
      await saveQuotationCustomFieldValues(created.id, customData);
      if (commit) {
        try {
          const { completed } = await runQuotationSaveAndAudit(created.id);
          if (!completed) {
            return;
          }
        } catch {
          navigate(quotationEditPath(created.id), { replace: true });
          return;
        }
      } else {
        messageApi.success(t('app.kuaizhizao.quotation.savedDraft'));
      }
    }
    createdQuotationIdRef.current = null;
    setEffectiveRuleCode(null);
    setEffectiveAutoGen(null);
    invalidateMenuBadgeCounts();

    if (isFormPage) {
      scheduleQuotationListReload();
      leaveQuotationFormPage();
      return;
    }
    reloadQuotationList();
  };

  const submitEdit = async (values: any, options?: { commit?: boolean }) => {
    const commit = options?.commit === true;
    // 编辑页标签 keep-alive：保存成功后若清空 editingId，回到未关的编辑标签再保存会静默失败。
    // 与销售订单一致，以路由 id 为真源；新建钉住 id 亦走 update。
    const quotationId =
      editingId ??
      createdQuotationIdRef.current ??
      (editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0 ? editRouteId : null);
    if (quotationId == null) {
      messageApi.error(t('app.kuaizhizao.quotation.updateFailed'));
      throw new Error(t('app.kuaizhizao.quotation.updateFailed'));
    }
    const { customData, standardValues } = extractQuotationFormValues(values, formRef.current);
    Object.keys(values).forEach((key) => {
      if (key.startsWith('custom_')) delete values[key];
    });
    Object.assign(values, standardValues);
    const validItems = normalizeFormListItems<any>(values.items).filter((it: any) =>
      isValidSalesLineForSubmit(it, 'quote_quantity'),
    );
    if (!validItems.length) {
      messageApi.error(t('app.kuaizhizao.quotation.validLineHint'));
      throw new Error(t('app.kuaizhizao.quotation.validLineHint'));
    }
    const mainDeliveryStr = toApiDateString(values.delivery_date);
    const submitItems = validItems.map((it: any) =>
      mapQuotationSubmitItem(it, materialList, values.price_type, mainDeliveryStr),
    );
    const missingMaterialMeta = submitItems.find((it) => !it.material_code || !it.material_name);
    if (missingMaterialMeta) {
      messageApi.error(t('app.kuaizhizao.quotation.lineMaterialMissing'));
      throw new Error(t('app.kuaizhizao.quotation.lineMaterialMissing'));
    }
    const cust = customerList.find((c: any) => (c.id ?? c.customer_id) === values.customer_id);
    const customerName = cust?.name ?? cust?.customer_name ?? values.customer_name ?? '';
    await updateQuotation(quotationId, {
      quotation_date: toApiDateString(values.quotation_date),
      valid_until: toApiDateString(values.valid_until),
      delivery_date: toApiDateString(values.delivery_date),
      customer_id: values.customer_id,
      customer_name: customerName,
      customer_contact: values.customer_contact,
      customer_phone: values.customer_phone,
      salesman_id: values.salesman_id,
      salesman_name: normalizeUserDisplayName(values.salesman_name),
      shipping_address: values.shipping_address,
      shipping_method: values.shipping_method,
      payment_terms: values.payment_terms,
      currency_code: values.currency_code ?? defaultQuotationCurrency,
      notes: values.notes,
      attachments: normalizeDocumentAttachments(values.attachments),
      price_type: normalizeSalesPriceType(values.price_type),
      discount_amount: Number(values.discount_amount ?? 0) || 0,
      items: submitItems,
    });
    await saveQuotationCustomFieldValues(quotationId, customData);
    if (commit) {
      const { completed } = await runQuotationSaveAndAudit(quotationId);
      if (!completed) {
        return;
      }
    } else {
      messageApi.success(t('app.kuaizhizao.quotation.savedDraft'));
    }
    setEffectiveRuleCode(null);
    setEffectiveAutoGen(null);
    invalidateMenuBadgeCounts();

    if (isFormPage) {
      scheduleQuotationListReload();
      leaveQuotationFormPage();
      return;
    }
    reloadQuotationList();
  };

  const handleFormSubmit = async (values: any, options?: { commit?: boolean }) => {
    const commit = options?.commit === true;
    const pinnedId =
      editingId ??
      createdQuotationIdRef.current ??
      (isEditPage && editRouteId != null && editRouteId > 0 ? editRouteId : null);
    try {
      if (isCreatePage && pinnedId == null) {
        await submitCreate(values, { commit });
      } else {
        await submitEdit(values, { commit });
      }
    } catch (err: any) {
      if (err?.errorFields?.length) {
        messageApi.warning(err?.message ?? t('app.kuaizhizao.quotation.completeRequired'));
        return;
      }
      if (err?.message === t('app.kuaizhizao.quotation.validLineHint')) {
        return;
      }
      messageApi.error(
        getApiErrorMessage(
          err,
          commit
            ? t('app.kuaizhizao.quotation.commitFailed')
            : isCreatePage && pinnedId == null
              ? t('app.kuaizhizao.quotation.createFailed')
              : t('app.kuaizhizao.quotation.updateFailed'),
        ),
      );
    }
  };

  const handleSaveDraft = async () => {
    try {
      await formRef.current?.validateFields();
      const values = formRef.current?.getFieldsValue(true);
      if (values) await handleFormSubmit(values);
    } catch (err: any) {
      if (err?.errorFields?.length) {
        messageApi.warning(err?.message ?? t('app.kuaizhizao.quotation.completeRequired'));
      } else if (err?.message !== t('app.kuaizhizao.quotation.validLineHint')) {
        messageApi.error(getApiErrorMessage(err, t('app.kuaizhizao.quotation.completeRequired')));
      }
    }
  };
  const detailBasicColumns: ProDescriptionsItemProps<Quotation>[] = [
    // —— 单据标识与状态 ——
    { title: t('app.kuaizhizao.quotation.import.code'), dataIndex: 'quotation_code' },
    {
      title: t('app.kuaizhizao.quotation.colVersion'),
      dataIndex: 'version_no',
      render: (_: unknown, r: Quotation) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span>{t('app.kuaizhizao.quotation.versionDisplay', { n: r.version_no ?? 1 })}</span>
          {r.is_latest_in_series === false ? (
            <Tag variant="filled">{t('app.kuaizhizao.quotation.historyTag')}</Tag>
          ) : (
            <Tag color="blue" variant="filled">{t('app.kuaizhizao.quotation.latestTag')}</Tag>
          )}
        </span>
      ),
    },
    // —— 客户信息 ——
    { title: t('app.kuaizhizao.quotation.form.customer'), dataIndex: 'customer_name' },
    { title: salesCommonFormLabels.contact, dataIndex: 'customer_contact' },
    { title: salesCommonFormLabels.phone, dataIndex: 'customer_phone' },
    // —— 商务条款（日期、金额、支付、本方责任人）——
    { title: t('app.kuaizhizao.quotation.colQuotationDate'), dataIndex: 'quotation_date', valueType: 'date' },
    { title: t('app.kuaizhizao.quotation.form.validUntil'), dataIndex: 'valid_until', valueType: 'date' },
    {
      title: t('app.kuaizhizao.quotation.form.isTaxInclusive'),
      dataIndex: 'price_type',
      render: (_: unknown, r: Quotation) =>
        r.price_type === 'tax_inclusive' ? t('app.kuaizhizao.salesOrder.taxInclusive') : t('app.kuaizhizao.salesOrder.taxExclusive'),
    },
    {
      title: t('app.kuaizhizao.salesOrder.discountAmount'),
      dataIndex: 'discount_amount',
      render: (_, r) =>
        Number(r.discount_amount ?? 0) > 0 ? (
          <AmountDisplay
            resource={QUOTATION_FIELD_RESOURCE}
            fieldName="amount"
            value={r.discount_amount}
            prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
          />
        ) : (
          '-'
        ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.totalQuantity'),
      dataIndex: 'total_quantity',
      render: formatQuantity,
    },
    {
      title: t('app.kuaizhizao.quotation.colTotalAmount'),
      dataIndex: 'total_amount',
      render: (_, r) => (
        <AmountDisplay
          resource={QUOTATION_FIELD_RESOURCE}
          fieldName="total_amount"
          value={r.total_amount}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),
    },
    {
      title: t('app.kuaizhizao.quotation.form.currency'),
      dataIndex: 'currency_code',
      render: (_: unknown, record: Quotation) => (
        <DictionaryLabel dictionaryCode="CURRENCY" value={record.currency_code || defaultQuotationCurrency} />
      ),
    },
    {
      title: t('app.kuaizhizao.salesOrder.paymentTerms'),
      dataIndex: 'payment_terms',
      render: (_, record) => {
        const val = record.payment_terms;
        const opt = paymentTermsOptions.find((o) => o.value === val);
        return opt?.label ?? val ?? '-';
      },
    },
    {
      title: salesCommonFormLabels.salesman,
      dataIndex: 'salesman_name',
      render: (_: unknown, r: Quotation) => normalizeUserDisplayName(r.salesman_name) || '-',
    },
    // —— 交货履约 ——
    { title: t('app.kuaizhizao.quotation.form.expectedDeliveryDate'), dataIndex: 'delivery_date', valueType: 'date' },
    {
      title: t('app.kuaizhizao.salesOrder.shippingMethod'),
      dataIndex: 'shipping_method',
      render: (_, record) => {
        const val = record.shipping_method;
        const opt = shippingMethodOptions.find((o) => o.value === val);
        return opt?.label ?? val ?? '-';
      },
    },
    { title: t('app.kuaizhizao.salesOrder.shippingAddress'), dataIndex: 'shipping_address', span: 3 },
    // —— 关联与其它 ——
    { title: t('app.kuaizhizao.quotation.form.linkedSalesOrder'), dataIndex: 'sales_order_code' },
    { title: t('common.remark'), dataIndex: 'notes', span: 3 },
    // —— 系统信息 ——
    { title: t('common.updatedAt'), dataIndex: 'updated_at', valueType: 'dateTime' },
  ];
  const alignedDetailBasicColumns = alignDescriptionColumns(detailBasicColumns);
  const quotationDetailBasicItems = useDetailDrawerDescriptionItems(
    alignedDetailBasicColumns,
    quotationDetail,
    'quotation',
  );

  const closeQuotationDetailDrawer = useCallback(() => {
    setDetailDrawerVisible(false);
    setQuotationDetail(null);
    resetQuotationDetailFieldValues();
  }, [resetQuotationDetailFieldValues]);

  const refreshQuotationLinePriceByVariant = useCallback(
    async (index: number, attrs?: Record<string, unknown>) => {
      const customerId = formRef.current?.getFieldValue('customer_id');
      const materialId = formRef.current?.getFieldValue(['items', index, 'material_id']);
      const material = materialList.find((m: any) => m.id === Number(materialId));
      const full = material
        ? await resolveMaterialForPricing(material as Material, materialList as Material[])
        : undefined;
      const quotationDate = formRef.current?.getFieldValue('quotation_date');
      const asOf =
        quotationDate != null ? (dayjs.isDayjs(quotationDate) ? quotationDate : dayjs(quotationDate)) : dayjs();
      const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
      const { unitPrice, taxRate, inflateTaxRate, fromPartnerPriceBook } = await resolveOrderLineSalePrice(
        customerId ? Number(customerId) : undefined,
        materialId ? Number(materialId) : undefined,
        attrs,
        full,
        asOf,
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
              qty: nextRow.quote_quantity,
              unit_price: nextRow.unit_price,
              tax_rate: nextRow.tax_rate,
              is_gift: nextRow.is_gift,
            },
            pt,
          ),
        };
        formRef.current?.setFieldsValue({ items });
        formRef.current?.setFieldValue(['items', index, 'unit_price'], up);
        formRef.current?.setFieldValue(['items', index, 'tax_rate'], taxRate);
      }
    },
    [materialList],
  );

  const appendQuotationItemsFromMaterials = useCallback(
    async (selected: Material[]) => {
      if (!selected?.length) return;
      mergeMaterialsCache(selected);
      const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
      const defaultDelivery = coerceFormDate(formRef.current?.getFieldValue('delivery_date')) ?? undefined;
      const customerId = formRef.current?.getFieldValue('customer_id');
      const quotationDate = formRef.current?.getFieldValue('quotation_date');
      const asOf =
        quotationDate != null ? (dayjs.isDayjs(quotationDate) ? quotationDate : dayjs(quotationDate)) : dayjs();

      const priced = await resolveSalesDocumentMaterialLinesPricing(selected, {
        customerId: customerId ? Number(customerId) : undefined,
        asOf,
        priceType: pt,
        materialList: materialListRef.current as Material[],
      });

      const rowFromMaterial = (m: Material, pricing: (typeof priced)[number]) => ({
        material_id: m.id,
        material_code: String(getMaterialField(m as Record<string, unknown>, 'mainCode') ?? getMaterialField(m as Record<string, unknown>, 'code') ?? ''),
        material_name: String(getMaterialField(m as Record<string, unknown>, 'name') ?? ''),
        material_spec: pricing.material_spec ?? String(getMaterialField(m as Record<string, unknown>, 'specification') ?? ''),
        material_model: pricing.material_model ?? '',
        partner_material_code: pricing.partner_material_code ?? '',
        partner_material_name: pricing.partner_material_name ?? '',
        material_unit: String(getMaterialField(m as Record<string, unknown>, 'baseUnit') ?? ''),
        quote_quantity: 1,
        unit_price: pricing.unitPrice,
        tax_rate: pricing.taxRate,
        item_amount: recalcDocumentStoredLineAmount(
          { qty: 1, unit_price: pricing.unitPrice, tax_rate: pricing.taxRate },
          pt,
        ),
        variant_attributes: undefined,
        _sourceType: m.sourceType ?? (m as any).source_type,
        _masterMaterialUuid: m.uuid,
        delivery_date: defaultDelivery,
        notes: '',
      });
      const isEmptyItemRow = (row: any) => {
        if (row == null) return true;
        if (row.material_id != null && row.material_id !== '') return false;
        const code = row.material_code;
        return code == null || String(code).trim() === '';
      };
      const queue = selected.map((m, idx) => rowFromMaterial(m, priced[idx]));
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
      messageApi.success(t('app.kuaizhizao.common.materialBatchAdded', { count: selected.length }));
    },
    [mergeMaterialsCache, messageApi, t]
  );

  useEffect(() => {
    if (!isCreatePage || pendingCreateCustomerId == null) return;
    if (applyCustomerById(pendingCreateCustomerId)) {
      setPendingCreateCustomerId(null);
    }
  }, [isCreatePage, pendingCreateCustomerId, customerList, applyCustomerById]);

  const quotationFormOnValuesChange = useCallback(
    (changed: Record<string, unknown>, all: Record<string, unknown>) => {
      if ('customer_id' in changed) {
        const customerId = changed.customer_id;
        if (customerId != null) {
          const c = customerList.find((x: any) => Number(x.id ?? x.customer_id) === Number(customerId));
          if (c) {
            applyCustomerFormFields(formRef, c as Record<string, unknown>, {
              users: userList,
              customerList,
              paymentTermsOptions,
            });
          }
        }
      }
      const changedItems = changed.items;
      if (Array.isArray(changedItems) && !skipLineAmountResyncRef.current) {
        const priceType = salesFormPriceType(all.price_type);
        const currentItems = normalizeFormListItems<any>(all.items);
        let dirty = false;
        const nextItems = currentItems.map((row, index) => {
          const patch = changedItems[index];
          if (patch == null || typeof patch !== 'object') return row;
          const keys = Object.keys(patch as object);
          const drivers = keys.filter((k) =>
            k === 'quote_quantity' || k === 'unit_price' || k === 'tax_rate' || k === 'is_gift',
          );
          if (drivers.length === 0) return row;

          if (drivers.includes('tax_rate')) {
            const applied = applyDocumentLineTaxRateChange({
              row,
              qty: row.quote_quantity,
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
              return applied;
            }
            return row;
          }

          let nextRow = row;
          if (drivers.includes('unit_price') && row[EXCLUSIVE_UNIT_ANCHOR_KEY] != null) {
            nextRow = stripExclusiveUnitAnchor(row);
            dirty = true;
          }
          const item_amount = recalcDocumentStoredLineAmount(
            {
              qty: nextRow.quote_quantity,
              unit_price: nextRow.unit_price,
              tax_rate: nextRow.tax_rate,
              is_gift: nextRow.is_gift,
            },
            priceType,
          );
          if (Number(nextRow.item_amount) === item_amount) return nextRow;
          dirty = true;
          return { ...nextRow, item_amount };
        });
        if (dirty) {
          formRef.current?.setFieldsValue({ items: nextItems });
        }
      }
    },
    [customerList, userList, paymentTermsOptions, priceDecimals],
  );

  useSubmitShortcut(() => void handleSaveDraft(), isFormPage);

  const appendEmptyQuotationItem = useCallback(() => {
    const headerDelivery = coerceFormDate(formRef.current?.getFieldValue('delivery_date')) ?? undefined;
    const items = [...normalizeFormListItems<any>(formRef.current?.getFieldValue('items'))];
    items.push({
      material_id: undefined,
      material_code: '',
      material_name: '',
      material_spec: '',
      material_model: '',
      partner_material_code: '',
      partner_material_name: '',
      material_unit: '',
      quote_quantity: 1,
      unit_price: undefined,
      tax_rate: 0,
      delivery_date: headerDelivery,
      notes: '',
    });
    formRef.current?.setFieldsValue({ items });
  }, []);

  const formItemContent = (
    <>
      <DetailDrawerSection titleAccent title={t('app.kuaizhizao.quotation.form.section.basicInfo')}>
      <div className="document-form-untitled-groups">
        {/* 一行 5 格（与销售订单表头一致：Col flex=1） */}
        <div className="document-form-untitled-group">
          <Row gutter={16} wrap={false}>
            <Col flex="1 1 0" style={{ minWidth: 0 }}>
              <ProFormText
                name="quotation_code"
                label={t('app.kuaizhizao.quotation.import.code')}
                placeholder={isAutoGenerateEnabled('kuaizhizao-quotation') ? t('app.kuaizhizao.quotation.form.codeAutoGenerate') : t('app.kuaizhizao.quotation.form.codeRequired')}
                fieldProps={{ disabled: isEditPage || !!editingId }}
                rules={[{ required: true, whitespace: true, message: t('app.kuaizhizao.quotation.form.codeRequired') }]}
              />
            </Col>
            <Col flex="1 1 0" style={{ minWidth: 0 }}>
              <ProForm.Item name="customer_id" label={t('field.customer.name')} rules={[{ required: true, message: t('app.kuaizhizao.quotation.form.selectCustomer') }]}>
                <CustomerSelectDropdown
                  hostResource={KUAIZHIZAO_DOC_HOST.quotation}
                  placeholder={t('app.kuaizhizao.quotation.form.selectCustomer')}
                  style={{ width: '100%' }}
                  onCustomersChange={setCustomerList}
                  modalZIndex={quotationNestedElevatedPopupZIndex}
                  onCustomerPick={(c) => {
                    applyCustomerToQuotationForm(c as Record<string, any> | null);
                  }}
                />
              </ProForm.Item>
            </Col>
            <Col flex="1 1 0" style={{ minWidth: 0 }}>
              <QuotationSalesmanField userList={userList} loading={usersLoading} />
            </Col>
            <Col flex="1 1 0" style={{ minWidth: 0 }}>
              <ProFormDatePicker
                name="quotation_date"
                label={t('app.kuaizhizao.quotation.colQuotationDate')}
                rules={[{ required: true }]}
                formItemProps={formDateFormItemProps}
                fieldProps={{
                  style: { width: '100%' },
                  onChange: () => {
                    const items = normalizeFormListItems<Record<string, unknown>>(
                      formRef.current?.getFieldValue('items'),
                    );
                    items.forEach((_, idx) => {
                      void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                        asOfField: 'quotation_date',
                      });
                    });
                  },
                }}
              />
            </Col>
            <Col flex="1 1 0" style={{ minWidth: 0 }}>
              <ProFormDatePicker
                name="valid_until"
                label={t('app.kuaizhizao.quotation.form.validUntil')}
                formItemProps={formDateFormItemProps}
                fieldProps={buildFutureDateShortcutFieldProps({
                  getForm: () => formRef.current,
                  fieldName: 'valid_until',
                  baseFieldName: 'quotation_date',
                  t,
                })}
              />
            </Col>
          </Row>
        </div>
        <SalesCustomerPartnerDetailBridge
          customerList={customerList as unknown as Array<Record<string, unknown>>}
          hostResource="kuaizhizao:quotation"
        >
          <div className="document-form-untitled-group">
            <Row gutter={16} wrap={false}>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormDatePicker
                  name="delivery_date"
                  label={t('app.kuaizhizao.quotation.form.expectedDeliveryDate')}
                  formItemProps={formDateFormItemProps}
                  fieldProps={buildFutureDateShortcutFieldProps({
                    getForm: () => formRef.current,
                    fieldName: 'delivery_date',
                    baseFieldName: 'quotation_date',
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
                <DictionarySelect
                  dictionaryCode="SHIPPING_METHOD"
                  name="shipping_method"
                  label={t('app.kuaizhizao.salesOrder.shippingMethod')}
                  placeholder={t('app.kuaizhizao.quotation.form.selectShippingMethod')}
                  formRef={formRef}
                  simpleQuickCreate
                  quickCreatePopoverZIndex={quotationNestedElevatedPopupZIndex}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <SalesCustomerContactFormField
                  formRef={formRef}
                  label={salesCommonFormLabels.contact}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <SalesCustomerPhoneFormField label={salesCommonFormLabels.phone} />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <DictionarySelect
                  dictionaryCode="PAYMENT_TERMS"
                  name="payment_terms"
                  label={t('app.kuaizhizao.salesOrder.paymentTerms')}
                  placeholder={t('app.kuaizhizao.quotation.form.selectPaymentTerms')}
                  formRef={formRef}
                  simpleQuickCreate
                  quickCreatePopoverZIndex={quotationNestedElevatedPopupZIndex}
                />
              </Col>
            </Row>
            <Row gutter={16} wrap={false}>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <DictionarySelect
                  dictionaryCode="CURRENCY"
                  name="currency_code"
                  label={t('app.kuaizhizao.quotation.form.currency')}
                  placeholder={t('app.kuaizhizao.quotation.form.selectCurrency')}
                  formRef={formRef}
                  valueEqualsLabel={false}
                  quickCreatePopoverZIndex={quotationNestedElevatedPopupZIndex}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <SalesCustomerShippingAddressFormField
                  label={t('app.kuaizhizao.salesOrder.shippingAddress')}
                  placeholder={t('app.kuaizhizao.quotation.form.shippingAddressPlaceholder')}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }} aria-hidden />
              <Col flex="1 1 0" style={{ minWidth: 0 }} aria-hidden />
              <Col flex="1 1 0" style={{ minWidth: 0 }} aria-hidden />
            </Row>
          </div>
        </SalesCustomerPartnerDetailBridge>
        <CustomFieldsFormSection
          customFields={quotationFormCustomFields}
          customFieldValues={quotationFormCustomFieldValues}
          gridColumns={4}
        />
      </div>
      <ProFormText name="customer_name" hidden />
      <ProFormText name="price_type" hidden />
      </DetailDrawerSection>

      <DetailDrawerSection titleAccent title={t('app.kuaizhizao.quotation.form.section.detailInfo')}>
      <Form.Item
        noStyle
        shouldUpdate={(prev: any, curr: any) =>
          prev?.price_type !== curr?.price_type || prev?.currency_code !== curr?.currency_code
        }
      >
        {({ getFieldValue }: any) => {
          const priceType = salesFormPriceType(getFieldValue('price_type'));
          const showTaxBreakdownColumns = priceType === 'tax_inclusive';
          const currencyVars = documentCurrencyTitleVars(getFieldValue('currency_code'), t);
          const moneyPrefix = resolveDocumentCurrencyInputPrefix(getFieldValue('currency_code'));
          const quotationDetailColumns = [
                      /* 物料组 */
                      {
                        title: productColumnTitle,
                        dataIndex: 'material_id',
                        width: 280,
                        ...QUOTATION_DETAIL_TEXT_COL,
                        render: (_: unknown, __: unknown, index: number) => (
                          <QuotationMaterialSelectCell
                            index={index}
                            materialList={materialList as Material[]}
                            sourceType={materialSourceType}
                            onMaterialCached={(m) => mergeMaterialsCache([m])}
                          />
                        ),
                      },
                      {
                        title: t('app.kuaizhizao.salesOrder.variantAttributes'),
                        dataIndex: 'variant_attributes',
                        width: 240,
                        ...QUOTATION_DETAIL_TEXT_COL,
                        render: (_: unknown, __: unknown, index: number) =>
                          formRef.current ? (
                            <OrderLineVariantAttributesCell
                              form={formRef.current}
                              rowIndex={index}
                              materials={materialList as Material[]}
                              onAttributesChange={(attrs) =>
                                refreshQuotationLinePriceByVariant(index, attrs)
                              }
                            />
                          ) : null,
                      },
                      ...buildDocumentDetailSpecModelFormColumns(t, {
                        width: 140,
                        textCol: QUOTATION_DETAIL_TEXT_COL,
                      }),
                      /* 数量组 */
                      ...buildDocumentLineDualQuantityPairColumns({
                        t,
                        getForm: () => formRef.current,
                        quantityField: 'quote_quantity',
                        unitField: 'material_unit',
                        scenario: 'sale',
                        quantityPrecision: quantityDecimals,
                        width: 168,
                        columnSpread: QUOTATION_DETAIL_NUM_COL,
                        onAfterQuantityChange: (index) => {
                          void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, index, {
                            trigger: 'quantity',
                            asOfField: 'quotation_date',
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
                        width: 132,
                        ...QUOTATION_DETAIL_NUM_COL,
                        render: (_: unknown, __: unknown, index: number) => (
                          <Form.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
                            {({ getFieldValue: gfPrice }) => {
                              const row = normalizeFormListItems<any>(gfPrice('items'))[index] ?? {};
                              const isGift = Boolean(row.is_gift);
                              return (
                                <>
                                  <Form.Item name={[index, 'item_amount']} hidden>
                                    <InputNumber />
                                  </Form.Item>
                                  <Form.Item
                                    name={[index, 'unit_price']}
                                    style={{ margin: 0 }}
                                    rules={
                                      isGift
                                        ? []
                                        : [
                                            { required: true, message: t('app.kuaizhizao.salesOrder.unitPriceRequired') },
                                            {
                                              validator: (_: unknown, value: unknown) => {
                                                const n = Number(value);
                                                if (value == null || value === '') {
                                                  return Promise.resolve();
                                                }
                                                if (Number.isNaN(n) || n <= 0) {
                                                  return Promise.reject(
                                                    new Error(t('app.kuaizhizao.salesOrder.unitPricePositive')),
                                                  );
                                                }
                                                return Promise.resolve();
                                              },
                                            },
                                          ]
                                    }
                                  >
                                    <InputNumber
                                      placeholder={
                                        priceType === 'tax_inclusive'
                                          ? t('app.kuaizhizao.salesOrder.unitPricePlaceholderTaxInclusive')
                                          : t('app.kuaizhizao.salesOrder.unitPricePlaceholder')
                                      }
                                      min={0}
                                      precision={priceDecimals}
                                      prefix={moneyPrefix}
                                      style={{ width: '100%' }}
                                      size={DOCUMENT_DETAIL_CONTROL_SIZE}
                                      disabled={isGift}
                                    />
                                  </Form.Item>
                                </>
                              );
                            }}
                          </Form.Item>
                        ),
                      },
                      {
                        title: (
                          <TaxRateBatchColumnTitle
                            onBatch={(num) => {
                              const itemsVal = normalizeFormListItems<any>(formRef.current?.getFieldValue('items'));
                              if (itemsVal.length === 0) return;
                              const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
                              const next = itemsVal.map((it: any) =>
                                applyDocumentLineTaxRateChange({
                                  row: it,
                                  qty: it.quote_quantity,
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
                        ...QUOTATION_DETAIL_NUM_COL,
                        onCell: () => ({ className: 'quotation-tax-rate-col' }),
                        render: (_: unknown, __: unknown, index: number) => (
                          <TaxRateDetailCell index={index} />
                        ),
                      },
                      ...(showTaxBreakdownColumns
                        ? [
                            {
                              title: t('app.kuaizhizao.salesOrder.exclAmount', currencyVars),
                              width: 120,
                              ...QUOTATION_DETAIL_NUM_COL,
                              render: (_: unknown, __: unknown, index: number) => (
                                <Form.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
                                  {({ getFieldValue: gf2 }: any) => {
                                    const itemsVal = gf2('items') ?? [];
                                    const row = itemsVal[index];
                                    const line = calcQuotationLineAmounts(
                                      row?.quote_quantity,
                                      row?.unit_price,
                                      row?.tax_rate,
                                      priceType,
                                      row?.item_amount,
                                      row?.is_gift,
                                    );
                                    return (
                                      <AmountDisplay
                                        resource={QUOTATION_FIELD_RESOURCE}
                                        fieldName="amount_without_tax"
                                        value={line.excl}
                                        prefix={moneyPrefix}
                                        style={QUOTATION_DETAIL_AMOUNT_STYLE}
                                      />
                                    );
                                  }}
                                </Form.Item>
                              ),
                            },
                            {
                              title: t('app.kuaizhizao.salesOrder.taxAmount', currencyVars),
                              width: 112,
                              ...QUOTATION_DETAIL_NUM_COL,
                              render: (_: unknown, __: unknown, index: number) => (
                                <Form.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
                                  {({ getFieldValue: gf2 }: any) => {
                                    const itemsVal = gf2('items') ?? [];
                                    const row = itemsVal[index];
                                    const line = calcQuotationLineAmounts(
                                      row?.quote_quantity,
                                      row?.unit_price,
                                      row?.tax_rate,
                                      priceType,
                                      row?.item_amount,
                                      row?.is_gift,
                                    );
                                    return (
                                      <AmountDisplay
                                        resource={QUOTATION_FIELD_RESOURCE}
                                        fieldName="tax_amount"
                                        value={line.tax}
                                        prefix={moneyPrefix}
                                        style={QUOTATION_DETAIL_AMOUNT_STYLE}
                                      />
                                    );
                                  }}
                                </Form.Item>
                              ),
                            },
                          ]
                        : []),
                      {
                        title: showTaxBreakdownColumns
                          ? t('app.kuaizhizao.salesOrder.inclAmount', currencyVars)
                          : t('app.kuaizhizao.salesOrder.exclAmount', currencyVars),
                        width: 132,
                        ...QUOTATION_DETAIL_NUM_COL,
                        render: (_: unknown, __: unknown, index: number) =>
                          showTaxBreakdownColumns ? (
                            <Form.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
                              {({ getFieldValue: gf2 }: any) => {
                                const itemsVal = gf2('items') ?? [];
                                const row = itemsVal[index];
                                const qty = Number(row?.quote_quantity) || 0;
                                const taxRate = Number(row?.tax_rate) || 0;
                                const line = calcQuotationLineAmounts(
                                  row?.quote_quantity,
                                  row?.unit_price,
                                  row?.tax_rate,
                                  priceType,
                                  row?.item_amount,
                                  row?.is_gift,
                                );
                                const totalIncl = line.incl;
                                const isEditing = quotationEditingIncl?.index === index;
                                const displayValue = isEditing ? quotationEditingIncl.value : totalIncl;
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
                                      quotationEditingInclValueRef.current = v;
                                      setQuotationEditingIncl({ index, value: v });
                                    }}
                                    onFocus={() => {
                                      setQuotationEditingIncl((prev) =>
                                        prev?.index === index ? prev : { index, value: totalIncl },
                                      );
                                      quotationEditingInclValueRef.current = totalIncl;
                                    }}
                                    onBlur={() => {
                                      const incl = quotationEditingInclValueRef.current;
                                      if (
                                        quotationEditingIncl?.index === index &&
                                        incl != null &&
                                        qty > 0 &&
                                        !documentLineInclMatchesDerived(
                                          incl,
                                          {
                                            qty: row?.quote_quantity,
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
                                        const next = [...itemsVal];
                                        next[index] = stripExclusiveUnitAnchor({
                                          ...row,
                                          unit_price: applied.unit_price,
                                          item_amount: applied.item_amount,
                                        });
                                        skipLineAmountResyncRef.current = true;
                                        formRef.current?.setFieldsValue({ items: next });
                                        queueMicrotask(() => {
                                          skipLineAmountResyncRef.current = false;
                                        });
                                      }
                                      setQuotationEditingIncl(null);
                                    }}
                                  />
                                );
                              }}
                            </Form.Item>
                          ) : (
                            <QuotationAmountCell index={index} />
                          ),
                      },
                      /* 其他组 */
                      {
                        title: t('app.kuaizhizao.salesOrder.deliveryDate'),
                        dataIndex: 'delivery_date',
                        width: 152,
                        ...QUOTATION_DETAIL_TEXT_COL,
                        render: (_: unknown, __: unknown, index: number) => (
                          <Form.Item
                            name={[index, 'delivery_date']}
                            style={{ margin: 0 }}
                            getValueProps={(value) => ({ value: coerceFormDate(value) ?? undefined })}
                            normalize={(value) => coerceFormDate(value) ?? undefined}
                            {...formDateFormItemProps}
                          >
                            <FutureDatePicker
                              size={DOCUMENT_DETAIL_CONTROL_SIZE}
                              style={{ width: '100%', minWidth: 140 }}
                              format="YYYY-MM-DD"
                              allowClear
                              getForm={() => formRef.current}
                              baseFieldName="quotation_date"
                              t={t}
                              onApply={(date) =>
                                formRef.current?.setFieldValue?.(['items', index, 'delivery_date'], date)
                              }
                            />
                          </Form.Item>
                        ),
                      },
                      ...buildDocumentDetailPartnerMaterialFormColumns(t, 'customer'),
                      {
                        title: t('app.kuaizhizao.sales.isGift'),
                        dataIndex: 'is_gift',
                        width: 72,
                        align: 'center' as const,
                        render: (_: unknown, __: unknown, index: number) => (
                          <Form.Item noStyle shouldUpdate={(prev: any, curr: any) => prev?.items !== curr?.items}>
                            {({ getFieldValue: gfGift }) => {
                              const itemsVal = normalizeFormListItems<any>(gfGift('items'));
                              const row = itemsVal[index] ?? {};
                              const material = materialList.find(
                                (m: any) => m.id === Number(row.material_id),
                              );
                              const giftable = resolveMaterialGiftable(material);
                              return (
                                <Form.Item name={[index, 'is_gift']} valuePropName="checked" style={{ margin: 0 }}>
                                  <Switch
                                    size="small"
                                    disabled={!row.material_id || !giftable}
                                    title={
                                      row.material_id && !giftable
                                        ? t('app.kuaizhizao.sales.materialNotGiftable')
                                        : undefined
                                    }
                                    onChange={(checked) => {
                                      const nextItems = [...itemsVal];
                                      const toggled = applyGiftToggleToLine(row, checked, material);
                                      const item_amount = recalcDocumentStoredLineAmount(
                                        {
                                          qty: toggled.quote_quantity,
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
                                </Form.Item>
                              );
                            }}
                          </Form.Item>
                        ),
                      },
                      buildDocumentLineAttachmentsFormColumn(
                        t,
                        DOCUMENT_LINE_ATTACHMENT_UPLOAD_CATEGORY.quotation,
                      ),
                      {
                        title: t('common.remark'),
                        dataIndex: 'notes',
                        width: 140,
                        ...QUOTATION_DETAIL_TEXT_COL,
                        render: (_: unknown, __: unknown, index: number) => (
                          <Form.Item name={[index, 'notes']} style={{ margin: 0 }}>
                            <Input placeholder={t('common.remark')} size={DOCUMENT_DETAIL_CONTROL_SIZE} />
                          </Form.Item>
                        ),
                      },
                    ];
          return (
            <>
              {/* 业务专属样式：1) 产品列让 Select 占满；2) 数字/文本输入选中态颜色。 */}
              <style>{`
                    .quotation-detail-table .quotation-material-cell .ant-form-item,
                    .quotation-detail-table .quotation-material-cell .ant-form-item-control,
                    .quotation-detail-table .quotation-material-cell .ant-form-item-control-input,
                    .quotation-detail-table .quotation-material-cell .ant-select {
                      width: 100% !important;
                      min-width: 0;
                    }
                    .quotation-detail-table .ant-input-number-input::selection,
                    .quotation-detail-table .ant-input::selection {
                      background-color: var(--ant-color-primary, #1677ff);
                      color: #fff;
                      border-radius: 0;
                    }
                    .quotation-detail-table td.ant-table-cell-align-right .ant-input-number-input {
                      text-align: right;
                    }
                    .quotation-detail-table td.quotation-tax-rate-col {
                      overflow: hidden;
                    }
                    .quotation-detail-table .quotation-tax-rate-cell,
                    .quotation-detail-table .quotation-tax-rate-cell .ant-form-item,
                    .quotation-detail-table .quotation-tax-rate-cell .ant-form-item-control-input {
                      max-width: 100%;
                      min-width: 0;
                    }
                    .quotation-detail-table .quotation-tax-rate-cell .ant-input-number-group-wrapper {
                      display: flex;
                      width: 100%;
                      max-width: 100%;
                    }
                    .quotation-detail-table .quotation-tax-rate-cell .ant-input-number {
                      flex: 1 1 auto;
                      min-width: 0;
                      width: auto !important;
                    }
                    .quotation-detail-table .quotation-tax-rate-cell .ant-input-number-group-addon {
                      flex: 0 0 auto;
                      padding-inline: 6px;
                    }
                  `}</style>
              <UniTableDetail
                name="items"
                enableRowDragSort
                title={t('app.kuaizhizao.quotation.form.itemsTitle')}
                required
                leftExtra={(
                  <PriceTypeSwitch
                    checked={priceType === 'tax_inclusive'}
                    onChange={handleQuotationPriceTypeChange}
                  />
                )}
                headerExtra={(
                  <Space size={8}>
                    <Button
                      type="default"
                      icon={<ImportOutlined />}
                      onClick={() => setImportModalVisible(true)}
                    >
                      {t('common.importDetail')}
                    </Button>
                    <Button
                      type="default"
                      icon={<PlusOutlined />}
                      onClick={appendEmptyQuotationItem}
                    >
                      {t('common.addDetail')}
                    </Button>
                    <Button
                      type="default"
                      icon={<AppstoreAddOutlined />}
                      onClick={() => setMaterialPickerOpen(true)}
                    >
                      {t('app.kuaizhizao.sales.common.productBatchSelect')}
                    </Button>
                  </Space>
                )}
                requiredMessage={t('app.kuaizhizao.quotation.form.itemsRequired')}
                columns={quotationDetailColumns}
                disabledAdd
                initialValue={{
                  material_id: undefined,
                  material_code: '',
                  material_name: '',
                  material_spec: '',
                  material_model: '',
                  partner_material_code: '',
                  partner_material_name: '',
                  material_unit: '',
                  quote_quantity: 1,
                  unit_price: undefined,
                  tax_rate: 0,
                  delivery_date: undefined,
                  notes: '',
                }}
                tableProps={DOCUMENT_DETAIL_TABLE_PROPS}
              />
            </>
          );
        }}
      </Form.Item>
      <QuotationFormSummary />
      <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 2 }} />
      </DetailDrawerSection>

      <DetailDrawerSection
        titleAccent
        title={t('app.kuaizhizao.quotation.form.section.attachments')}
        marginBottom={0}
      >
        <DocumentAttachmentsField category="quotation_attachments" label={false} />
      </DetailDrawerSection>
      <UniMaterialBatchPicker
        hostResource="kuaizhizao:quotation"
        open={materialPickerOpen}
        zIndex={quotationNestedElevatedPopupZIndex}
        onCancel={() => setMaterialPickerOpen(false)}
        onConfirm={appendQuotationItemsFromMaterials}
      />
    </>
  );

  const quotationFormModals = (
    <>
      <Suspense fallback={null}>
        <LazyUniImport
          visible={importModalVisible}
          onCancel={() => setImportModalVisible(false)}
          onConfirm={handleItemImport}
          title={t('app.kuaizhizao.quotation.importItemsTitle')}
          headers={[t('app.kuaizhizao.salesOrder.materialCode'), t('app.kuaizhizao.salesOrder.spec'), t('common.unit'), t('common.quantity'), t('app.kuaizhizao.salesOrder.unitPrice', documentCurrencyTitleVars(undefined, t)), t('app.kuaizhizao.salesOrder.deliveryDate')]}
          exampleRow={['MAT001', 'Spec X', pickImportExampleValue(quotationLineUnitOptions, 'PCS'), '100', '1.5', '2026-03-01']}
          columnOptions={quotationLineImportColumnOptions}
        />
      </Suspense>
    </>
  );

  if (isFormPage) {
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
                onClick={leaveQuotationFormPage}
              />
              <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                {isCreatePage
                  ? t('app.kuaizhizao.menu.sales-management.quotations.new')
                  : t('app.kuaizhizao.menu.sales-management.quotations.edit')}
              </Typography.Title>
            </Space>
            <DocumentFormPageHeaderActions
              onCancel={leaveQuotationFormPage}
              onSaveDraft={() => void handleSaveDraft()}
              onPrimarySubmit={() => void handleSaveDraft()}
              isCreatePage={isCreatePage}
              showSaveDraft={false}
              canSubmitAfterSave={false}
              showCommitSubmit={canCommitSubmit}
              onCommitSubmit={() => {
                commitAfterSaveRef.current = true;
                formRef.current?.submit?.();
              }}
            />
            </>
          }
        >
          <div className="form-modal-content-inner">
              <ProForm
                formRef={formRef}
                layout="vertical"
                submitter={false}
                scrollToFirstError
                onFinish={(values) => {
                  const commit = commitAfterSaveRef.current;
                  commitAfterSaveRef.current = false;
                  return handleFormSubmit(values, { commit });
                }}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const text = first?.errors?.filter(Boolean)[0];
                  messageApi.error(text || t('components.layoutTemplates.formModal.checkFormHint'));
                }}
                onValuesChange={quotationFormOnValuesChange}
                initialValues={
                  isCreatePage
                    ? {
                        quotation_date: dayjs(),
                        currency_code: defaultQuotationCurrency,
                        price_type: DEFAULT_SALES_PRICE_TYPE,
                        discount_amount: 0,
                      }
                    : undefined
                }
              >
                {formItemContent}
              </ProForm>
            </div>
        </DocumentFormPageLayout>
        {quotationInitiatorModal}
        {quotationFormModals}
      </>
    );
  }

  const quotationAttachments = documentAttachmentsFromRecord(quotationDetail);
  const showQuotationAttachments =
    Boolean(quotationDetail) && hasDocumentAttachments(quotationAttachments);

  return (
    <>
      {quotationAuditModal}
      <ListPageTemplate>
        <UniTable
          className="kuaizhizao-quotations-table"
          columnPersistenceId={QUOTATION_LIST_PERSISTENCE_ID}
          permissionResource={QUOTATION_FIELD_RESOURCE}
          tanstackQuery={{
            queryKeyPrefix: [QUOTATION_TABLE_CACHE_ID],
          }}
          params={{ list_scope: listScopeFilter }}
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          headerTitle={t('app.kuaizhizao.quotation.title')}
          formRef={tableSearchFormRef}
          actionRef={actionRef}
          rowKey={dataViewMode === 'detail' ? '_rowKey' : 'id'}
          columns={alignedListColumns}
          viewTypes={['table', 'detailTable', 'help']}
          defaultViewType={viewTypeState === 'help' ? 'table' : viewTypeState}
          helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.quotation)}
          onViewTypeChange={(v) => {
            dataViewModeRef.current = resolveDetailTableViewMode(v as 'table' | 'detailTable' | 'help');
            setViewTypeState(v as 'table' | 'detailTable' | 'help');
            setTimeout(() => actionRef.current?.reload(), 0);
          }}
          detailTableColumns={detailTableColumns}
          onTableDataChange={handleTableDataChange}
          showAdvancedSearch
          skipFuzzyPinyinClientFilter
          beforeSearchButtons={
            <Space size={8} wrap>
              <ThemedSegmented
                key="quotation-list-scope"
                surfaceBackground
                size="medium"
                value={listScopeFilter}
                onChange={(v) => setListScopeFilter(v as QuotationListScope)}
                options={[
                  { label: t('app.kuaizhizao.quotation.listScopeAll'), value: 'all' },
                  { label: t('app.kuaizhizao.quotation.listScopeMine'), value: 'mine' },
                  { label: t('app.kuaizhizao.quotation.listScopeDepartment'), value: 'department' },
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
          toolBarButtonSize="middle"
          showCreateButton={false}
          enableRowSelection={viewTypeState !== 'detailTable'}
          rowSelectionGetCheckboxProps={quotationRowSelectionGetCheckboxProps}
          showDeleteButton={viewTypeState !== 'detailTable'}
          deleteButtonText={t('common.delete')}
          onDelete={handleBatchDelete}
          deleteButtonDisabled={!canToolbarBatchDelete}
          deleteConfirmTitle={(count) => t('app.kuaizhizao.quotation.confirmBatchDelete', { count })}
          toolBarActionsAfterDelete={[]}
          toolBarRender={() => [
            <UniPullCreateToolbar
              key="create-quotation"
              compactKey="create-quotation"
              createIcon={<PlusOutlined />}
              createLabel={t('app.kuaizhizao.quotation.createButton')}
              onCreate={handleCreate}
              menuItems={[
                { type: 'divider', key: 'copy-selected-divider' },
                {
                  key: 'copy-selected',
                  label: t('app.kuaizhizao.quotation.copySelectedCreate'),
                  disabled: selectedRowKeys.length !== 1 || !toolbarSingleSelectionQuotation,
                  onClick: () => void handleCopySelectedQuotation(),
                },
              ]}
            />,
            ...(viewTypeState === 'detailTable' ? [] : [
              <UniPushToolbarButton
                key={`quotation-push-${quotationForToolbarPush?.id ?? 'none'}`}
                menuItems={toolbarPushMenuItems}
                disabled={
                  selectedRowKeys.length !== 1 ||
                  toolbarDetailQuotationLoading ||
                  !quotationForToolbarPush
                }
                disabledReason={quotationPushDisabledReason}
                sourceDocument={
                  quotationForToolbarPush?.id
                    ? { type: 'quotation', id: Number(quotationForToolbarPush.id) }
                    : null
                }
                pushTargets={{
                  'sales-order': 'sales_order',
                  'sales-review': 'sales_contract',
                }}
              />,
              <UniBatchMenuButton
                key="quotation-submit"
                selectedRowKeys={selectedRowKeys}
                menuItems={quotationToolbarAuditMenus.submit}
                buttonText={t('common.submit')}
              />,
              <UniBatchMenuButton
                key="quotation-audit"
                selectedRowKeys={selectedRowKeys}
                menuItems={quotationToolbarAuditMenus.audit}
                buttonText={t('components.uniAction.audit')}
              />,
            ]),
          ]}
          toolBarActionsAfterBatch={[
            ...(viewTypeState !== 'detailTable'
              ? [
                  <UniBatchMenuButton
                    key="quotation-batch-actions"
                    selectedRowKeys={selectedRowKeys}
                    menuItems={quotationToolbarBatchMenuItems}
                    buttonText={t('components.uniBatch.batchActions')}
                    appendAuditDetail={false}
                  />,
                ]
              : []),
            <UniBatchButton
              key="quotation-confirm-customer"
              selectedRowKeys={selectedRowKeys}
              onAction={handleBatchConfirmCustomer}
              disabled={!canToolbarConfirmCustomer}
              icon={<CommentOutlined />}
              size="medium"
              color="green"
              variant="solid"
              requireConfirm
              confirmTitle={(count) =>
                count === 1
                  ? t('app.kuaizhizao.quotation.customerConfirm')
                  : t('app.kuaizhizao.quotation.batchConfirm')
              }
              confirmDescription={(count) =>
                count === 1
                  ? t('app.kuaizhizao.quotation.customerConfirmContent')
                  : t('app.kuaizhizao.quotation.batchConfirmCustomerConfirm', { count })
              }
            >
              {selectedRowKeys.length <= 1
                ? t('app.kuaizhizao.quotation.customerConfirm')
                : t('app.kuaizhizao.quotation.batchConfirm')}
            </UniBatchButton>,
            <UniBatchButton
              key="quotation-cancel-customer-confirm"
              selectedRowKeys={selectedRowKeys}
              onAction={handleBatchCancelCustomerConfirm}
              disabled={!canToolbarCancelCustomerConfirm}
              icon={<CloseCircleOutlined />}
              size="medium"
              color="orange"
              variant="solid"
              requireConfirm
              confirmTitle={(count) =>
                count === 1
                  ? t('app.kuaizhizao.quotation.cancelCustomerConfirm')
                  : t('app.kuaizhizao.quotation.batchCancelCustomerConfirm')
              }
              confirmDescription={(count) =>
                count === 1
                  ? t('app.kuaizhizao.quotation.cancelCustomerConfirmContent')
                  : t('app.kuaizhizao.quotation.batchCancelCustomerConfirmContent', { count })
              }
            >
              {selectedRowKeys.length <= 1
                ? t('app.kuaizhizao.quotation.cancelCustomerConfirm')
                : t('app.kuaizhizao.quotation.batchCancelCustomerConfirm')}
            </UniBatchButton>,
            <Button
              key="toolbar-revision-direct"
              icon={<BranchesOutlined />}
              disabled={!canToolbarCreateRevision}
              onClick={() => void handleToolbarRevision(selectedRowKeys)}
            >
              {t('app.kuaizhizao.quotation.saveAsRevision')}
            </Button>,
          ]}
          rightToolBarActionsBeforeExport={
            quotationPerms.canPrint
              ? [
                  <Tooltip
                    key="toolbar-print-direct-tip"
                    title={toolbarPrintDisabledReason || t('components.uniAction.print')}
                  >
                    <span>
                      <Button
                        key="toolbar-print-direct"
                        icon={<PrinterOutlined />}
                        disabled={Boolean(toolbarPrintDisabledReason) || selectedRowKeys.length !== 1}
                        onClick={() => void handleToolbarPrint(selectedRowKeys)}
                      >
                        {t('components.uniAction.print')}
                      </Button>
                    </span>
                  </Tooltip>,
                ]
              : undefined
          }
          showImportButton={true}
          onImport={handleListImport}
          importHeaders={quotationImportTemplate.importHeaders}
          importExampleRow={quotationImportTemplate.importExampleRow}
          importColumnOptions={quotationImportTemplate.importColumnOptions}
          importFieldMap={quotationImportTemplate.importHeaderMap}
          showExportButton
          exportDatasets={[
            { key: 'list', label: t('components.uniTable.exportList') },
            { key: 'detail', label: t('components.uniTable.exportDetail') },
          ]}
          onExport={async (type, keys, pageData, dataset = 'list') => {
            try {
              const exportCtx = {
                t,
                quotationAuditRequired,
                dictionaryLabels: {
                  CURRENCY: quotationImportDict.packs.CURRENCY?.labelByCode,
                  PAYMENT_TERMS: quotationImportDict.packs.PAYMENT_TERMS?.labelByCode,
                  SHIPPING_METHOD: quotationImportDict.packs.SHIPPING_METHOD?.labelByCode,
                },
              };
              if (dataset === 'detail') {
                let flatRows: Array<Record<string, unknown>>;
                if (type === 'currentPage' && pageData?.length) {
                  const first = pageData[0] as Record<string, unknown>;
                  flatRows = isQuotationDetailExportRow(first)
                    ? (pageData as Array<Record<string, unknown>>)
                    : flattenQuotationsForItemExport(
                        flattenQuotationTableRows(pageData as QuotationTableRow[]),
                      );
                } else {
                  const quotations = await fetchAllListItems((p) =>
                    listQuotations({
                      ...p,
                      list_scope: listScopeFilter,
                      include_items: true,
                    }),
                  );
                  flatRows = flattenQuotationsForItemExport(quotations);
                }
                const toExport =
                  type === 'selected' && keys?.length
                    ? filterQuotationItemExportRowsByKeys(flatRows, keys)
                    : flatRows;
                if (toExport.length === 0) {
                  messageApi.warning(t('common.exportNoData'));
                  return;
                }
                await exportQuotationItemsXlsx(
                  toExport,
                  `quotations-items-${todaySiteDateString()}.xlsx`,
                  exportCtx,
                );
                messageApi.success(t('common.exportSuccess', { count: toExport.length }));
                return;
              }

              let items =
                type === 'currentPage' && pageData?.length
                  ? flattenQuotationTableRows(pageData as QuotationTableRow[])
                  : await fetchAllListItems((p) =>
                      listQuotations({ ...p, list_scope: listScopeFilter }),
                    );
              if (type === 'selected' && keys?.length) {
                items = items.filter((d) => d.id != null && keys.includes(d.id));
              }
              if (items.length === 0) {
                messageApi.warning(t('common.exportNoData'));
                return;
              }
              await exportQuotationsXlsx(
                items,
                `quotations-list-${todaySiteDateString()}.xlsx`,
                exportCtx,
              );
              messageApi.success(t('common.exportSuccess', { count: items.length }));
            } catch (error: any) {
              messageApi.error(error?.message || t('common.exportFailed'));
            }
          }}
          showSyncButton
          onSync={() => setSyncModalVisible(true)}
          request={async (params, sort, _filter, searchFormValues, meta?: UniTableRequestMeta) => {
            const isPrefetch = meta?.purpose === 'prefetch';
            try {
              const { date_start: startDate, date_end: endDate } = parseSalesReportDateRange(
                searchFormValues ?? {},
                ['date_range'],
              );
              const { sortBy, sortOrder } = extractProTableSort(sort);
              const lifecycleParams = resolveQuotationListLifecycleParams(searchFormValues, params);
              const orderBy =
                sortBy && sortOrder ? (sortOrder === 'desc' ? `-${sortBy}` : sortBy) : undefined;
              const customerIdRaw = pickSearchString(searchFormValues, 'customer_id');
              const response = await listQuotations({
                skip: ((params.current || 1) - 1) * (params.pageSize || 20),
                limit: params.pageSize || 20,
                ...lifecycleParams,
                keyword: pickListSearchKeyword(searchFormValues),
                quotation_code: pickSearchString(searchFormValues, 'quotation_code'),
                quotation_series_code: pickSearchString(searchFormValues, 'quotation_series_code'),
                customer_id:
                  customerIdRaw != null && Number.isFinite(Number(customerIdRaw))
                    ? Number(customerIdRaw)
                    : undefined,
                salesman_id: resolveListSalesmanId(salesmanFilterIdRef.current, searchFormValues),
                start_date: startDate,
                end_date: endDate,
                order_by: orderBy,
                list_scope: params.list_scope,
                include_items: true,
              });
              if (!isPrefetch) {
                setListTotal(response.total ?? 0);
              }
              const raw = response.data || [];
              const flat = isPrefetch
                ? raw
                : await enrichQuotationRecordsWithCustomFields(raw);
              if (dataViewModeRef.current === 'order') {
                return {
                  data: buildQuotationSeriesTree(flat),
                  success: true,
                  total: response.total ?? 0,
                };
              }
              const flatRows = flattenDocumentDetailRows<Quotation, QuotationItem>({
                headers: flat,
                getHeaderId: (h) => h.id,
                getItems: (h) => h.items,
                buildRowKey: (h, item, index) =>
                  item?.id ? `qt-${h.id}-item-${item.id}` : `qt-${h.id}-idx-${index}`,
                mapItemRow: (h, item) => ({
                  ...item,
                  ...pickQuotationCustomFieldProps(h as unknown as Record<string, unknown>),
                  quotation_id: h.id ?? 0,
                  quotation_code: h.quotation_code,
                  customer_name: h.customer_name,
                  quotation_date: h.quotation_date,
                  currency_code: h.currency_code,
                  status: h.status,
                  review_status: h.review_status,
                  sales_order_id: h.sales_order_id,
                  sales_order_code: h.sales_order_code,
                  contract_id: h.contract_id,
                  contract_code: h.contract_code,
                  lifecycle: h.lifecycle,
                  conversion_downstream_missing: h.conversion_downstream_missing,
                  contract_downstream_missing: h.contract_downstream_missing,
                }),
                mapEmptyHeaderRow: (h) => ({
                  ...pickQuotationCustomFieldProps(h as unknown as Record<string, unknown>),
                  quotation_id: h.id ?? 0,
                  quotation_code: h.quotation_code,
                  customer_name: h.customer_name,
                  material_id: 0,
                  material_code: '-',
                  material_name: '-',
                  material_unit: '',
                  quote_quantity: 0,
                  unit_price: 0,
                  total_amount: 0,
                  currency_code: h.currency_code,
                  status: h.status,
                  review_status: h.review_status,
                  quotation_date: h.quotation_date,
                  sales_order_id: h.sales_order_id,
                  sales_order_code: h.sales_order_code,
                  contract_id: h.contract_id,
                  contract_code: h.contract_code,
                  lifecycle: h.lifecycle,
                  conversion_downstream_missing: h.conversion_downstream_missing,
                  contract_downstream_missing: h.contract_downstream_missing,
                }),
              }) as QuotationItemRow[];
              return {
                data: flatRows,
                success: true,
                total: response.total ?? 0,
              };
            } catch {
              if (!isPrefetch) {
                messageApi.error(t('app.kuaizhizao.quotation.listFailed'));
                setListTotal(0);
              }
              return { data: [], success: false, total: 0 };
            }
          }}
          expandable={
            dataViewMode === 'order'
              ? {
                  defaultExpandAllRows: true,
                  indentSize: 16,
                }
              : undefined
          }
        />
      </ListPageTemplate>

      <DetailDrawerTemplate
        title={quotationDetail?.quotation_code ? t('app.kuaizhizao.quotation.detailTitleWithCode', { code: quotationDetail.quotation_code }) : t('app.kuaizhizao.quotation.detailTitle')}
        open={detailDrawerVisible}
        zIndex={quotationDetailDrawerZIndex}
        onClose={closeQuotationDetailDrawer}
        size={DRAWER_CONFIG.HALF_WIDTH}
        extra={
          quotationDetail && (
            <Space size="small">
              {!detailCapabilityGates.confirmCustomer.disabled && (
                <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.customerConfirm')} description={t('app.kuaizhizao.quotation.customerConfirmContent')} onConfirm={() => executeConfirmCustomer(quotationDetail)}>
              <Button color="green" variant="solid" icon={<SendOutlined />} onClick={(e) => e.stopPropagation()}>{t('app.kuaizhizao.quotation.customerConfirm')}</Button>
            </ActionConfirmPopconfirm>
              )}
              {!detailCapabilityGates.cancelCustomerConfirm.disabled && (
                <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.cancelCustomerConfirm')} description={t('app.kuaizhizao.quotation.cancelCustomerConfirmContent')} onConfirm={() => executeCancelCustomerConfirm(quotationDetail)}>
              <Button color="orange" variant="solid" icon={<CloseCircleOutlined />} onClick={(e) => e.stopPropagation()}>{t('app.kuaizhizao.quotation.cancelCustomerConfirm')}</Button>
            </ActionConfirmPopconfirm>
              )}
              {!detailCapabilityGates.revokePush.disabled && (
                <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.revokePush')} description={t('app.kuaizhizao.quotation.revokePushContent')} onConfirm={() => executeRevokePush(quotationDetail)}>
                  <Button icon={<RollbackOutlined />} onClick={(e) => e.stopPropagation()}>{t('app.kuaizhizao.quotation.revokePush')}</Button>
                </ActionConfirmPopconfirm>
              )}
              {!detailCapabilityGates.createRevision.disabled && (
                <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.saveAsRevision')} description={t('app.kuaizhizao.quotation.saveAsRevisionHint')} onConfirm={() => executeRevision(quotationDetail)}>
              <Button icon={<BranchesOutlined />} onClick={(e) => e.stopPropagation()}>
                  {t('app.kuaizhizao.quotation.saveAsRevision')}
                </Button>
            </ActionConfirmPopconfirm>
              )}
              {!detailCapabilityGates.reopen.disabled && (
                <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.reopenEdit')} description={t('app.kuaizhizao.quotation.reopenContent')} onConfirm={() => executeReopen(quotationDetail)}>
                  <Button icon={<EditOutlined />} onClick={(e) => e.stopPropagation()}>{t('app.kuaizhizao.quotation.reopenEdit')}</Button>
                </ActionConfirmPopconfirm>
              )}
              {!detailCapabilityGates.delete.disabled && (
                <ActionConfirmPopconfirm title={t('app.kuaizhizao.quotation.deleteModalTitle')} description={t('app.kuaizhizao.quotation.confirmDelete', { code: quotationDetail.quotation_code })} onConfirm={() => executeDelete(quotationDetail)}>
                  <Button danger icon={<DeleteOutlined />} onClick={(e) => e.stopPropagation()}>{t('common.delete')}</Button>
                </ActionConfirmPopconfirm>
              )}
              <UniWorkflowActions
                {...rowActionKind('skip')}
                record={quotationDetail}
                entityName={t('app.kuaizhizao.quotation.entityName')}
                auditNodeKey="quotation"
                resourcePrefix="kuaizhizao:quotation"
                unifiedAudit
                theme="default"
                statusField="status"
                reviewStatusField="review_status"
                pendingStatuses={['待审核', 'pending_review', 'PENDING_REVIEW', '已发送', 'sent']}
                approvedStatuses={['已审核', '审核通过', 'approved', 'APPROVED']}
                rejectedStatuses={['已驳回', 'rejected', 'REJECTED']}
                onSuccess={() => {
    actionRef.current?.reload();
                  void loadQuotationDetail(quotationDetail.id!);
                }}
              />
              <Tooltip
                title={
                  detailCapabilityGates.printFormal.disabled
                    ? detailCapabilityGates.printFormal.title || t('app.kuaizhizao.quotation.formalPrintDenied')
                    : t('components.uniAction.print')
                }
              >
                <Button
                  icon={<PrinterOutlined />}
                  disabled={detailCapabilityGates.printFormal.disabled}
                  onClick={() =>
                    !detailCapabilityGates.printFormal.disabled && handlePrint(quotationDetail)
                  }
                >
                  {t('components.uniAction.print')}
                </Button>
              </Tooltip>
            </Space>
          )
        }
        basic={
          quotationDetail ? (
            <>
              <Descriptions
                column={3}
                size="small"
                items={quotationDetailBasicItems}
              />
              {hasCustomFieldsDetailContent(quotationListCustomFields, quotationDetailCustomFieldValues) ? (
                <div style={{ marginTop: 16 }}>
                  <CustomFieldsDetailSection
                    customFields={quotationListCustomFields}
                    customFieldValues={quotationDetailCustomFieldValues}
                  />
                </div>
              ) : null}
            </>
          ) : undefined
        }
        collaborationTitleSuffix={
          showQuotationLifecycleNextInTitle ? (
            <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
              {t('common.next')}：
              {quotationNextSteps!.join(t('components.uniLifecycle.nextStepSeparator'))}
            </Typography.Text>
          ) : undefined
        }
        collaborationAuditRecord={quotationDetail}
        collaborationLifecycle={
          quotationDetail && quotationLifecycleDetail
            ? (() => {
                const lifecycle = quotationLifecycleDetail;
                const mainStages = lifecycle.mainStages ?? [];
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {mainStages.length > 0 ? (
                      <UniLifecycleStepper
                        steps={mainStages}
                        status={lifecycle.status}
                        showLabels
                        nextStepSuggestions={lifecycle.nextStepSuggestions}
                        hideNextStepSuggestions={hideQuotationStepperNextRow}
                      />
                    ) : null}
                  </div>
                );
              })()
            : undefined
        }
        supplementary={
          showQuotationAttachments ? (
            <DocumentAttachmentsReadonly attachments={quotationAttachments} />
          ) : undefined
        }
        supplementaryTitle={
          showQuotationAttachments ? t('app.uniDetail.sectionAttachments') : undefined
        }
        supplementaryVisible={showQuotationAttachments}
        lines={
          quotationDetail ? (
            <>
              {quotationDetail.items && quotationDetail.items.length > 0 ? (
                <Table
                    size="small"
                    rowKey="id"
                    tableLayout="fixed"
                    style={{ minWidth: QUOTATION_DETAIL_ITEMS_SCROLL_X }}
                    columns={(() => {
                      const pt = normalizeSalesPriceType(quotationDetail.price_type);
                      const showTax = pt === 'tax_inclusive';
                      const currencyVars = documentCurrencyTitleVars(quotationDetail.currency_code, t);
                      const moneyPrefix = resolveDocumentCurrencyInputPrefix(quotationDetail.currency_code);
                      type LineIt = NonNullable<Quotation['items']>[number];
                      return [
                        { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 120, ellipsis: true, ...QUOTATION_DETAIL_TEXT_COL },
                        { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', width: 160, ellipsis: true, ...QUOTATION_DETAIL_TEXT_COL },
                        ...buildMaterialModelSpecColumns(t, { readOnly: true, specWidth: 120, modelWidth: 100 }).map(
                          (col) => ({ ...col, ellipsis: true, ...QUOTATION_DETAIL_TEXT_COL }),
                        ),
                        {
                          title: t('common.unit'),
                          dataIndex: 'material_unit',
                          width: 72,
                          ellipsis: true,
                          ...QUOTATION_DETAIL_TEXT_COL,
                          render: (v: string) => <MaterialUnitLabel value={v} />,
                        },
                        { title: t('app.kuaizhizao.quotation.form.quoteQuantity'), dataIndex: 'quote_quantity', width: 100, ...QUOTATION_DETAIL_NUM_COL },
                        buildDocumentLineAuxQuantityDetailColumn({ t, width: 120 }),
                        {
                          title: t('app.kuaizhizao.salesOrder.unitPrice', currencyVars),
                          dataIndex: 'unit_price',
                          width: 100,
                          ...QUOTATION_DETAIL_NUM_COL,
                          render: (v: number) => (
                            <AmountDisplay
                              resource={QUOTATION_FIELD_RESOURCE}
                              fieldName="unit_price"
                              value={v}
                              prefix={moneyPrefix}
                              style={QUOTATION_DETAIL_AMOUNT_STYLE}
                            />
                          ),
                        },
                        ...(showTax
                          ? [
                              {
                                title: t('app.kuaizhizao.salesOrder.taxRate'),
                                dataIndex: 'tax_rate',
                                width: 108,
                                ...QUOTATION_DETAIL_NUM_COL,
                              },
                              {
                                title: t('app.kuaizhizao.salesOrder.exclAmount', currencyVars),
                                key: 'line_excl',
                                width: 100,
                                ...QUOTATION_DETAIL_NUM_COL,
                                render: (_: unknown, it: LineIt) => {
                                  const line = calcQuotationLineAmounts(
                                    it.quote_quantity,
                                    it.unit_price,
                                    it.tax_rate,
                                    pt,
                                    it.item_amount,
                                    it.is_gift,
                                  );
                                  return (
                                    <AmountDisplay
                                      resource={QUOTATION_FIELD_RESOURCE}
                                      fieldName="amount_without_tax"
                                      value={line.excl}
                                      prefix={moneyPrefix}
                                      style={QUOTATION_DETAIL_AMOUNT_STYLE}
                                    />
                                  );
                                },
                              },
                              {
                                title: t('app.kuaizhizao.salesOrder.taxAmount', currencyVars),
                                key: 'line_tax',
                                width: 90,
                                ...QUOTATION_DETAIL_NUM_COL,
                                render: (_: unknown, it: LineIt) => {
                                  const line = calcQuotationLineAmounts(
                                    it.quote_quantity,
                                    it.unit_price,
                                    it.tax_rate,
                                    pt,
                                    it.item_amount,
                                    it.is_gift,
                                  );
                                  return (
                                    <AmountDisplay
                                      resource={QUOTATION_FIELD_RESOURCE}
                                      fieldName="tax_amount"
                                      value={line.tax}
                                      prefix={moneyPrefix}
                                      style={QUOTATION_DETAIL_AMOUNT_STYLE}
                                    />
                                  );
                                },
                              },
                            ]
                          : []),
                        {
                          title: showTax
                            ? t('app.kuaizhizao.salesOrder.inclAmount', currencyVars)
                            : t('app.kuaizhizao.salesOrder.exclAmount', currencyVars),
                          key: 'line_amount_display',
                          width: 100,
                          ...QUOTATION_DETAIL_NUM_COL,
                          render: (_: unknown, it: LineIt) => {
                            const line = calcQuotationLineAmounts(
                              it.quote_quantity,
                              it.unit_price,
                              it.tax_rate,
                              pt,
                              it.item_amount,
                              it.is_gift,
                            );
                            return (
                              <AmountDisplay
                                resource={QUOTATION_FIELD_RESOURCE}
                                fieldName={showTax ? 'amount_with_tax' : 'amount_without_tax'}
                                value={showTax ? line.incl : line.excl}
                                prefix={moneyPrefix}
                                style={QUOTATION_DETAIL_AMOUNT_STYLE}
                              />
                            );
                          },
                        },
                        { title: t('app.kuaizhizao.salesOrder.deliveryDate'), dataIndex: 'delivery_date', width: 120, ellipsis: true, ...QUOTATION_DETAIL_TEXT_COL },
                        ...buildPartnerMaterialLineColumns(t, 'customer', { readOnly: true, width: 120 }).map((col) => ({
                          ...col,
                          ellipsis: true,
                          ...QUOTATION_DETAIL_TEXT_COL,
                        })),
                        { title: t('common.remark'), dataIndex: 'notes', width: 160, ellipsis: true, ...QUOTATION_DETAIL_TEXT_COL },
                        buildDocumentLineAttachmentsDrawerColumn(
                          t,
                          DOCUMENT_LINE_ATTACHMENT_UPLOAD_CATEGORY.quotation,
                        ),
                      ];
                    })()}
                    dataSource={quotationDetail.items}
                    pagination={false}
                  />
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.quotation.noDetailItems')} />
              )}
            </>
          ) : undefined
        }
        timeline={
          quotationDetail?.id != null ? (
            <Suspense
              fallback={
                <div style={{ textAlign: 'center', padding: 24 }}>
                  <Spin />
                </div>
              }
            >
              <LazyQuotationDetailTimelinePane
                open={detailDrawerVisible}
                quotationId={quotationDetail.id}
              />
            </Suspense>
          ) : undefined
        }
      
        traceDocument={
          quotationDetail?.id != null
            ? {
                documentType: 'quotation',
                documentId: quotationDetail.id,
                selfDocumentId: quotationDetail.id,
              renderBriefActions: (doc) =>
                        doc.document_type === 'sales_order' ? (
                          <Button
                            type="primary"
                            size="small"
                            onClick={() =>
                              linkedDetail?.openLinkedDocumentDetail('sales_order', doc.document_id)
                            }
                          >
                            {t('components.documentTrackingPanel.traceBriefOpenSalesOrder')}
                          </Button>
                        ) : null
              }
            : undefined
        }
      />

      <Modal
        title={t('app.kuaizhizao.salesOrder.pushPreviewTitle')}
        open={pushPreviewOpen}
        width={1100}
        onCancel={resetPushPreviewModal}
        okText={t('app.kuaizhizao.salesOrder.confirmPush')}
        cancelText={t('common.cancel')}
        confirmLoading={pushPreviewConfirming}
        onOk={handlePushPreviewConfirm}
        okButtonProps={{ disabled: pushPreviewLoading || !pushPreviewData || !!pushPreviewData?.has_blocking_issues }}
      >
        {pushPreviewLoading ? (
          <div style={{ minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>{t('app.kuaizhizao.salesOrder.loadingPreview')}</div>
          </div>
        ) : pushPreviewData ? (
          <div>
            <p style={{ marginBottom: 12, fontWeight: 500 }}>{pushPreviewData.summary}</p>
            {pushPreviewData.has_blocking_issues ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                title={
                  quotationCapabilityReasonMessage(pushPreviewData.blocking_reason as any, t) ||
                  t('app.kuaizhizao.quotation.pushBlockedStatus', { status: quotationStatusNorm(pushPreviewRecord) || '-' })
                }
              />
            ) : null}
            {pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 960 }}
                columns={[
                  {
                    title: t('common.select'),
                    dataIndex: 'item_id',
                    width: 64,
                    render: (_: unknown, row) => {
                      const itemId = Number(row.item_id);
                      const maxQty = Number(row.max_push_quantity ?? 0);
                      const disabled = !Number.isFinite(maxQty) || maxQty <= 0 || !!pushPreviewData.has_blocking_issues;
                      const selectionLocked = true;
                      return (
                        <Switch
                          size="small"
                          disabled={disabled || selectionLocked}
                          checked={pushSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setPushSelectedItemIds((prev) =>
                              checked ? Array.from(new Set([...prev, itemId])) : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  { title: t('app.kuaizhizao.quotation.colMaterialCode'), dataIndex: 'material_code', width: 120, ellipsis: true },
                  { title: t('app.kuaizhizao.quotation.colMaterialName'), dataIndex: 'material_name', width: 140, ellipsis: true },
                  { title: t('app.kuaizhizao.quotation.colQuoteQuantity'), dataIndex: 'quantity', width: 88, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushedQty'), dataIndex: 'pushed_quantity', width: 88, align: 'right', render: formatQuantity },
                  { title: t('app.kuaizhizao.salesOrder.colPushableQty'), dataIndex: 'max_push_quantity', width: 88, align: 'right', render: formatQuantity },
                  {
                    title: t('app.kuaizhizao.quotation.colDeliveryDate'),
                    dataIndex: 'delivery_date',
                    width: 112,
                    render: (v: string) => (v ? v.slice(0, 10) : '-'),
                  },
                ]}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.quotation.pushPreviewNoLines')} />
            )}
            {pushPreviewData.tip ? (
              <p style={{ marginTop: 12, marginBottom: 0, color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>
                {pushPreviewData.tip}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {quotationFormModals}

      <Suspense fallback={null}>
        <LazySyncFromDatasetModal
          open={syncModalVisible}
          zIndex={quotationElevatedModalZIndex}
          onClose={() => setSyncModalVisible(false)}
          onConfirm={handleSyncConfirm}
          title={t('app.kuaizhizao.quotation.syncFromDataset')}
        />
      </Suspense>

      <CustomerFollowUpFormModal
        open={followUpModalOpen}
        zIndex={quotationElevatedModalZIndex}
        editing={null}
        preset={followUpPreset}
        onClose={() => {
          setFollowUpModalOpen(false);
          setFollowUpPreset(null);
        }}
      />

      {PrintModal}

    </>
  );
};

export default QuotationsPage;
