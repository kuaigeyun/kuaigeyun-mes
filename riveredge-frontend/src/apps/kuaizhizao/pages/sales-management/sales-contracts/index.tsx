/**
 * 销售合同管理
 * 明细价税合计：contract-line-items-shared 内 DocumentAmountSummaryWatch。
 */


import React, { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { rowActionKind } from '../../../../../components/uni-action';
import { ActionConfirmPopconfirm } from '../../../../../components/action-confirm';
import { UniWorkflowActions } from '../../../../../components/uni-workflow-actions';

import { useLocation, useNavigate } from 'react-router-dom';
import { useLeaveFormTab } from '../../../../../components/uni-tabs/navigateClosingTab';

import { useTranslation } from 'react-i18next';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import { setCustomPageTitle, removeCustomPageTitle } from '../../../../../utils/customPageTitle';
import { useSubmitShortcut } from '../../../../../hooks/useSubmitShortcut';
import { useDocumentFormCommitAndSubmitReview } from '../../../../../hooks/useDocumentFormCommitAndSubmitReview';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { normalizeFormListItems } from '../../../../../utils/formListItems';
import { buildFutureDateShortcutFieldProps } from '../../../../../utils/futureDatePickerShortcuts';
import { toApiDateString, formDateRangeFormItemProps } from '../../../../../utils/formDate';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { deferConvertLineItemsByPriceType } from '../../../../../utils/priceTypeSwitch';
import {
  applyDocumentLineTaxRateChange,
  EXCLUSIVE_UNIT_ANCHOR_KEY,
  stripExclusiveUnitAnchor,
} from '../../../utils/documentLineAmounts';
import {
  DEFAULT_SALES_PRICE_TYPE,
  normalizeSalesPriceType,
  salesFormPriceType,
} from '../shared/salesPriceType';
import type { PriceTypeValue } from '../../../../../components/price-type-switch/PriceTypeSwitch';

import type { ActionType, ProColumns, ProDescriptionsItemProps, ProFormInstance } from '@ant-design/pro-components';

import {

  ProForm,

  ProFormDatePicker,

  ProFormDependency,

  ProFormDigit,

  ProFormSelect,

  ProFormSwitch,

  ProFormText,

  ProFormTextArea,

} from '@ant-design/pro-components';

import {

  App,

  Alert,

  Button,

  Col,

  Descriptions,

  Drawer,

  Empty,

  Input,

  InputNumber,

  List,
  Modal,

  Row,

  Space,

  Spin,

  Switch,

  Table,

  Tooltip,

  Typography,

} from 'antd';

import {

  DeleteOutlined,

  EditOutlined,

  FormOutlined,

  PlusOutlined,

  QuestionCircleOutlined,

  StopOutlined,

  ArrowLeftOutlined,

  PrinterOutlined,

} from '@ant-design/icons';

import dayjs from 'dayjs';
import { formatDateTime, formatQuantity, formatCurrencyAmount, formatCurrencyPrice, todaySiteDateString } from '../../../../../utils/format';
import {
  buildDocumentLineAuxQuantityDetailColumn,
  QuantityWithUnitDisplay,
} from '../../../../../components/quantity-with-unit';
import { pickDocumentLineDualQuantityFields } from '../../../../../utils/materialDualQuantity';

import {

  DetailDrawerTemplate,

  DRAWER_CONFIG,

  ListPageTemplate,

  MODAL_CONFIG,

  DocumentFormPageLayout,
  DocumentFormPageHeaderActions,
  DetailDrawerSection,

  DOCUMENT_DETAIL_PAGE_TITLE_STYLE,
  useDetailDrawerDescriptionItems,

} from '../../../../../components/layout-templates';
import { UniTable, readPersistedUniTableViewType } from '../../../../../components/uni-table';
import { buildDocumentListHelpViewConfig, DOCUMENT_LIST_HELP_KEYS } from '../../../../../components/page-help-wiki';
import {
  UniTableStackedPrimaryCell,
  UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
  UNI_TABLE_STACKED_BADGE_DATE_COLUMN_DEFAULTS,
  MaterialStackedCell,
} from '../../../../../components/uni-table/stackedPrimaryColumn';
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
import { UniPullCreateToolbar } from '../../../../../components/uni-pull';
import { buildUniPushMenuItems, UniPushToolbarButton } from '../../../../../components/uni-push';
import { isPendingReviewStatus } from '../../../constants/documentStatus';

import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';

import {
  repriceUnlockedSalesDocumentLineIfNeeded,
  resolveMaterialForPricing,
  resolveOrderLineSalePrice,
  resolveSalesDocumentMaterialLinesPricing,
  formUnitPriceFromExclusiveBook,
} from '../../../../master-data/utils/resolve-partner-material-price';

import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';

import { DictionarySelect } from '../../../../../components/dictionary-select';

import { DictionaryLabel } from '../../../../../components/dictionary-label';

import { AmountDisplay } from '../../../../../components/permission';
import { KUAIZHIZAO_SALES_CONTRACT_FIELD_RESOURCE as SC } from '../../../constants/fieldPermissionResources';
import { resolveDocumentStackedPartyPrimary } from '../../../utils/documentFieldDisplay';
import { resolveDocumentCurrencyInputPrefix } from '../../../utils/documentCurrencyDisplay';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { useAuditRequired } from '../../../../../hooks/useAuditRequired';
import { useImportDictionaryOptions } from '../../../../../hooks/useImportDictionaryOptions';
import { pickImportExampleValue } from '../../../../../utils/loadImportDictionaryValues';
import { useImportMaterialUnitOptions } from '../../../../master-data/hooks/useImportMaterialUnitOptions';
import {
  salesContractCapabilityReasonMessage,
  salesContractBatchDeleteAllowed,
  salesContractBatchPrintAllowed,
  useSalesContractCapabilities,
} from '../../../../../hooks/useDocumentCapabilities';
import { useKuaizhizaoPrintModal } from '../../../hooks/useKuaizhizaoPrintModal';

import { UniLifecycleStepper } from '../../../../../components/uni-lifecycle';

import {

  DocumentTrackingTimelineBody,

  useDocumentTracking,

} from '../../../../../components/document-tracking-panel';

import type { Material } from '../../../../master-data/types/material';
import {
  collectImportMaterialCodes,
  findMaterialByImportCode,
  normalizeImportMaterialCode,
  resolveMaterialsByCodesForImport,
} from '../../../../master-data/utils/materialImportResolve';

import {
  KUAIZHIZAO_DOC_HOST,
  loadMaterialFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';

import {
  buildSalesContractLifecycleValueEnum,
  getSalesContractLifecycle,
  resolveSalesContractListApiParams,
} from '../../../utils/salesContractLifecycle';

import { LIST_LIFECYCLE_STAGE_FIELD } from '../../../../../utils/listLifecycleStage';

import { ListUniLifecycleCell } from '../shared/ListUniLifecycleCell';
import { createListAuditPhaseColumn } from '../shared/listAuditPhaseColumn';

import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import salesContractApi, {
  type SalesContract,
  type SalesContractChange,
  type SalesContractItem,
  type SalesContractPushPreviewResponse,
} from '../../../services/sales-contract';

import { SalesContractItemsFormTable } from './SalesContractItemsFormTable';
import {
  alignDescriptionColumns,
  alignProColumns,
  getSalesCommonFormLabels,
  GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK,
  SALES_DOC_LIST_FIELD_RANK,
} from '../shared/documentFieldAlignment';
import {
  DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
  renderDocumentLineMaterialsPreview,
} from '../shared/documentLineMaterialsPreview';
import { DocumentPushProgressBar, DOCUMENT_PROGRESS_COLUMN_DEFAULTS, DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS, ratioToPushProgressPercent } from '../shared/DocumentPushProgressBar';
import {
  collectSalesContractPushDocuments,
  salesContractOrderPushPercent,
} from '../shared/pushProgress';
import { applyCustomerFormFields } from '../shared/applyCustomerFormFields';
import {
  buildMaterialModelSpecColumns,
  buildPartnerMaterialLineColumns,
} from '../shared/materialLineColumns';
import { SalesDocumentSalesmanField } from '../shared/SalesDocumentSalesmanField';
import { searchUserDisplay, type User } from '../../../../../services/user';
import { displayItemsToUsers } from '../../../../../utils/userDisplay';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { flattenDocumentDetailRows, resolveDetailTableViewMode } from '../../shared/detailTableFlatRows';
import { isAutoGenerateEnabled, getPageRuleCode } from '../../../../../utils/codeRulePage';
import { testGenerateCode, getCodeRulePageConfig, generateCode } from '../../../../../services/codeRule';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import {
  appendDocumentAttachmentsToSupplementary,
  documentAttachmentsFromRecord,
  hasDocumentAttachments,
} from '../../../components/DocumentAttachmentsReadonly';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { downloadRecordsAsXlsx } from '../../../../../utils/exportRecordsXlsx';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { handoffSalesContractToSalesOrderCreate } from '../../../utils/documentFlowHandoff';

const LazyUniImport = lazy(() =>
  import('../../../../../components/uni-import').then((m) => ({ default: m.UniImport })),
);

import { importInChunksViaPerItemCreate } from '../../../../../utils/chunkedBulkImport';
import {
  buildContractListImportTemplate,
  parseContractListImport,
} from './contractListImport';

import {
  calcContractLineAmounts,

  convertUnitPriceByPriceType,

  defaultContractItem,

  resolveContractLineMaterialFields,

} from './contract-line-items-shared';
import { getAntdModal } from '../../../../../utils/antdAppApis';

const SALES_CONTRACT_RESOURCE = SC;

const CONTRACT_ITEMS_REQUIRED = 'contract_items_required';


function remainingItemQty(item: { contract_quantity?: number; released_quantity?: number }): number {

  return Math.max(0, Number(item.contract_quantity ?? 0) - Number(item.released_quantity ?? 0));

}


const SALES_CONTRACT_LIST_PATH = '/apps/kuaizhizao/sales-management/sales-contracts';
const SALES_CONTRACT_CREATE_PATH = `${SALES_CONTRACT_LIST_PATH}/new`;
const salesContractEditPath = (id: number) => `${SALES_CONTRACT_LIST_PATH}/${id}/edit`;

type SalesContractItemRow = SalesContractItem & {
  _rowKey: string;
  contract_id: number;
  contract_code?: string;
  customer_name?: string;
  contract_date?: string;
  status?: string;
  review_status?: string;
  lifecycle?: Record<string, unknown>;
};

const SALES_CONTRACT_LIST_PERSISTENCE_ID =
  'apps.kuaizhizao.pages.sales-management.sales-contracts-width-v3';

const SalesContractsPage: React.FC = () => {

  const navigate = useNavigate();

  const location = useLocation();

  const isCreatePage = location.pathname.endsWith('/sales-contracts/new');
  const editRouteMatch = location.pathname.match(/\/sales-contracts\/(\d+)\/edit$/);
  const editRouteId = editRouteMatch ? Number(editRouteMatch[1]) : null;
  const isEditPage = editRouteId != null && Number.isFinite(editRouteId) && editRouteId > 0;
  const isFormPage = isCreatePage || isEditPage;

  const formPageInitializedRef = useRef(false);

  const { message: messageApi } = App.useApp();

  const { t, i18n } = useTranslation();
  const amountDecimals = useNumericPrecisionPlaces('amount');
  const priceDecimals = useNumericPrecisionPlaces('price');
  const pushToSalesOrderAction = resolveKuaizhizaoDocumentAction(t, 'sales_order.pull_from_sales_contract');
  const salesCommonLabels = useMemo(() => getSalesCommonFormLabels(t), [t]);
  const contractLifecycleValueEnum = useMemo(
    () => buildSalesContractLifecycleValueEnum(t),
    [t],
  );
  const statusLabels = useMemo(
    () => ({
      草稿: t('app.kuaizhizao.salesContract.statusDraft'),
      SUBMITTED: t('app.kuaizhizao.salesContract.statusSubmitted'),
      待审核: t('app.kuaizhizao.salesContract.statusPending'),
      已生效: t('app.kuaizhizao.salesContract.statusActive'),
      执行中: t('app.kuaizhizao.salesContract.statusExecuting'),
      已完成: t('app.kuaizhizao.salesContract.statusCompleted'),
      已关闭: t('app.kuaizhizao.salesContract.statusClosed'),
      已到期: t('app.kuaizhizao.salesContract.statusExpired'),
    }),
    [t],
  );
  const changeTypeLabels = useMemo(
    () => ({
      amendment: t('app.kuaizhizao.salesContract.changeTypeAmendment'),
      amount_change: t('app.kuaizhizao.salesContract.changeTypeAmount'),
      extension: t('app.kuaizhizao.salesContract.changeTypeExtension'),
    }),
    [t],
  );
  const materialUnitImport = useImportMaterialUnitOptions();
  const contractLineUnitOptions = materialUnitImport.options;
  const contractImportDict = useImportDictionaryOptions([
    'CURRENCY',
    'SHIPPING_METHOD',
    'PAYMENT_TERMS',
  ]);
  const contractImportDictBag = useMemo(
    () => ({
      ...contractImportDict,
      MATERIAL_UNIT: materialUnitImport.options,
      parseDict: (code: string, raw?: string | null) =>
        code === 'MATERIAL_UNIT'
          ? materialUnitImport.parse(raw)
          : contractImportDict.parseDict(code, raw),
    }),
    [contractImportDict, materialUnitImport.options, materialUnitImport.parse],
  );
  const contractLineImportColumnOptions = useMemo(
    () => [
      undefined,
      undefined,
      contractLineUnitOptions,
      undefined,
      undefined,
      undefined,
      undefined,
    ],
    [contractLineUnitOptions],
  );
  const contractListImportTemplate = useMemo(
    () => buildContractListImportTemplate(t, contractImportDictBag),
    [t, i18n.language, contractImportDictBag],
  );
  const contractImportHeaders = useMemo(
    () => [
      t('app.kuaizhizao.salesContract.importHeaders.materialCode'),
      t('app.kuaizhizao.salesContract.importHeaders.spec'),
      t('common.unit'),
      t('common.quantity'),
      t('app.kuaizhizao.salesContract.importHeaders.unitPrice'),
      t('app.kuaizhizao.salesContract.importHeaders.deliveryDate'),
      t('common.remark'),
    ],
    [t],
  );
  const contractImportExampleRow = useMemo(
    () => [
      'MAT001',
      'Spec X',
      pickImportExampleValue(contractLineUnitOptions, t('app.kuaizhizao.salesContract.defaultUnit')),
      '100',
      '1.5',
      '2026-03-01',
      '',
    ],
    [t, contractLineUnitOptions],
  );
  const renderContractStatus = useCallback(
    (status: string | undefined) => statusLabels[status as keyof typeof statusLabels] ?? status ?? '—',
    [statusLabels],
  );
  const { openPrint, PrintModal } = useKuaizhizaoPrintModal();

  const contractPerms = useResourcePermissions(SALES_CONTRACT_RESOURCE);
  const contractAuditRequired = useAuditRequired('sales_contract', false);
  const contractAuditColumn = useMemo(
    () => createListAuditPhaseColumn<SalesContract>({ t, auditEnabled: contractAuditRequired }),
    [t, contractAuditRequired],
  );

  const actionRef = useRef<ActionType>();
  const invalidateMenuBadge = useInvalidateMenuBadgeCounts();
  const [viewTypeState, setViewTypeState] = useState<'table' | 'detailTable' | 'help'>(() =>
    readPersistedUniTableViewType(SALES_CONTRACT_LIST_PERSISTENCE_ID, 'table', [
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

  const formRef = useRef<ProFormInstance>();
  const commitAfterSaveRef = useRef(false);

  const changeFormRef = useRef<ProFormInstance>();

  const contractEditingInclValueRef = useRef<number | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingStatus, setEditingStatus] = useState<string | null>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [effectiveRuleCode, setEffectiveRuleCode] = useState<string | null>(null);
  const [effectiveAutoGen, setEffectiveAutoGen] = useState<boolean | null>(null);

  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);

  const [customerList, setCustomerList] = useState<any[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const currentUser = useCurrentUser();
  const contractCustomerSearchOptions = useMemo(
    () =>
      customerList.map((c: { id?: number; customer_id?: number; name?: string; customer_name?: string; code?: string }) => ({
        value: Number(c.id ?? c.customer_id),
        label: String(c.name ?? c.customer_name ?? c.code ?? ''),
      })),
    [customerList],
  );

  const [materialList, setMaterialList] = useState<Material[]>([]);
  const materialListRef = useRef(materialList);
  materialListRef.current = materialList;

  /** 物料缓存：选中/导入时按需写入，禁止进页预拉全量 */
  const mergeMaterialsCache = useCallback((rows: Material[]) => {
    if (!rows.length) return;
    setMaterialList((prev) => {
      const byId = new Map<number, Material>();
      for (const m of prev) {
        const id = Number(m.id);
        if (Number.isFinite(id) && id > 0) byId.set(id, m);
      }
      for (const m of rows) {
        const id = Number(m.id);
        if (Number.isFinite(id) && id > 0) byId.set(id, m);
      }
      return Array.from(byId.values());
    });
  }, []);

  const [contractEditingIncl, setContractEditingIncl] = useState<{ index: number; value: number | null } | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);

  const [detail, setDetail] = useState<SalesContract | null>(null);
  const permDeniedTitle = t('common.noPermission');
  const detailCapabilityGates = useSalesContractCapabilities(detail, contractPerms, t, permDeniedTitle);

  const [detailLoading, setDetailLoading] = useState(false);

  const [trackingRefreshKey, setTrackingRefreshKey] = useState(0);


  const [pushPreviewOpen, setPushPreviewOpen] = useState(false);
  const [pushPreviewLoading, setPushPreviewLoading] = useState(false);
  const [pushPreviewConfirming, setPushPreviewConfirming] = useState(false);
  const [pushPreviewData, setPushPreviewData] = useState<SalesContractPushPreviewResponse | null>(null);
  const [pushPreviewRecord, setPushPreviewRecord] = useState<SalesContract | null>(null);
  const [pushSelectedItemIds, setPushSelectedItemIds] = useState<number[]>([]);
  const [pushQuantities, setPushQuantities] = useState<Record<number, number>>({});


  const [closeModalOpen, setCloseModalOpen] = useState(false);

  const [closeReason, setCloseReason] = useState('');


  const [changeDrawerOpen, setChangeDrawerOpen] = useState(false);

  const [changes, setChanges] = useState<SalesContractChange[]>([]);

  const [changesLoading, setChangesLoading] = useState(false);

  const [changeSubmitting, setChangeSubmitting] = useState(false);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const tableRowsRef = useRef<SalesContract[]>([]);

  const selectedContractsForBatch = useMemo(
    () =>
      selectedRowKeys
        .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
        .filter((row): row is SalesContract => row != null),
    [selectedRowKeys],
  );
  const leaveSalesContractFormPage = useLeaveFormTab(SALES_CONTRACT_LIST_PATH);

  const { runAfterPersist: runSalesContractSaveAndAudit, initiatorModal: salesContractInitiatorModal } =
    useDocumentFormCommitAndSubmitReview({
      entityType: 'sales_contract',
      entityLabel: t('app.kuaizhizao.salesContract.entityName'),
      commit: (id) => salesContractApi.submit(id),
      submitReview: (id) => salesContractApi.submitForReview(id),
      onSuccess: () => {
        leaveSalesContractFormPage();
        actionRef.current?.reload();
      },
    });

  const contractTracking = useDocumentTracking(

    detailOpen && detail?.id ? 'sales_contract' : undefined,

    detail?.id,

    trackingRefreshKey,

  );


  useEffect(() => {
    if (!isFormPage) return;
    let cancelled = false;
    const loadUsers = async () => {
      try {
        setUsersLoading(true);
        const result = await searchUserDisplay({ page: 1, page_size: 100, is_active: true });
        if (!cancelled) {
          setUsers(displayItemsToUsers(result.items || []));
        }
      } catch {
        if (!cancelled) setUsers([]);
      } finally {
        if (!cancelled) setUsersLoading(false);
      }
    };
    void loadUsers();
    return () => {
      cancelled = true;
    };
  }, [currentUser, isFormPage]);

  const handleContractPriceTypeChange = useCallback((nextChecked: boolean) => {
    const nextType: PriceTypeValue = nextChecked ? 'tax_inclusive' : 'tax_exclusive';
    const fromType: PriceTypeValue = nextChecked ? 'tax_exclusive' : 'tax_inclusive';
    deferConvertLineItemsByPriceType(formRef.current, fromType, nextType, {
      quantityField: 'contract_quantity',
      priceDecimals,
    });
  }, [priceDecimals]);

  const handleContractFormValuesChange = useCallback(
    (changed: Record<string, unknown>, all: Record<string, unknown>) => {
      const changedItems = changed.items;
      if (!Array.isArray(changedItems)) return;
      const priceType = salesFormPriceType(all.price_type);
      const currentItems = normalizeFormListItems<any>(all.items);
      let dirty = false;
      const nextItems = currentItems.map((row, index) => {
        const patch = changedItems[index];
        if (patch == null || typeof patch !== 'object') return row;
        const keys = Object.keys(patch as object);
        if (keys.includes('tax_rate')) {
          const applied = applyDocumentLineTaxRateChange({
            row,
            qty: row.contract_quantity,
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
        if (keys.includes('unit_price') && row[EXCLUSIVE_UNIT_ANCHOR_KEY] != null) {
          dirty = true;
          return stripExclusiveUnitAnchor(row);
        }
        return row;
      });
      if (dirty) {
        formRef.current?.setFieldsValue({ items: nextItems });
      }
    },
    [priceDecimals],
  );


  const refreshContractLinePriceByVariant = useCallback(

    async (index: number, attrs?: Record<string, unknown>) => {

      const customerId = formRef.current?.getFieldValue('customer_id');

      const materialId = formRef.current?.getFieldValue(['items', index, 'material_id']);

      const material = materialList.find((m) => m.id === Number(materialId));

      const contractDate = formRef.current?.getFieldValue('contract_date');

      const asOf =

        contractDate != null ? (dayjs.isDayjs(contractDate) ? contractDate : dayjs(contractDate)) : dayjs();

      const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));

      const full = material
        ? await resolveMaterialForPricing(material, materialList)
        : undefined;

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

        items[index] = {
          ...items[index],
          unit_price: up,
          tax_rate: taxRate,
          variant_attributes: attrs ?? items[index].variant_attributes,
        };

        formRef.current?.setFieldsValue({ items });

      }

    },

    [materialList],

  );


  const appendContractItemsFromMaterials = useCallback(

    async (selected: Material[]) => {
      if (!selected?.length) return;
      mergeMaterialsCache(selected);

      const current = normalizeFormListItems<any>(formRef.current?.getFieldValue('items'));

      const customerId = formRef.current?.getFieldValue('customer_id');

      const contractDate = formRef.current?.getFieldValue('contract_date');

      const asOf =

        contractDate != null ? (dayjs.isDayjs(contractDate) ? contractDate : dayjs(contractDate)) : dayjs();

      const pt = salesFormPriceType(formRef.current?.getFieldValue('price_type'));

      const priced = await resolveSalesDocumentMaterialLinesPricing(selected, {

        customerId: customerId ? Number(customerId) : undefined,

        asOf,

        priceType: pt,

        materialList: materialListRef.current,

      });

      const newRows = selected.map((m, i) => ({

        material_id: m.id,

        material_code: m.mainCode ?? (m as any).code ?? '',

        material_name: m.name ?? '',

        material_spec: priced[i].material_spec ?? m.specification ?? '',

        material_model: priced[i].material_model ?? '',

        partner_material_code: priced[i].partner_material_code ?? '',

        partner_material_name: priced[i].partner_material_name ?? '',

        material_unit: m.baseUnit ?? t('app.kuaizhizao.salesContract.defaultUnit'),

        contract_quantity: 1,

        unit_price: priced[i].unitPrice,

        tax_rate: priced[i].taxRate,

      }));

      if (current.length === 1 && !current[0].material_id && !current[0].material_code) {

        formRef.current?.setFieldsValue({ items: newRows });

      } else {

        formRef.current?.setFieldsValue({ items: [...current, ...newRows] });

      }

      messageApi.success(t('app.kuaizhizao.salesContract.materialsAdded', { count: selected.length }));

    },

    [mergeMaterialsCache, messageApi, t],

  );

  const handleItemImport = useCallback(
    async (data: any[][]) => {
      const priceTypeForm = salesFormPriceType(formRef.current?.getFieldValue('price_type'));
      const rows = data.slice(2);
      const loaded = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.salesContract);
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
          const unit = String(row[2] || '').trim();
          const quantity = parseFloat(row[3]) || 0;
          const price = parseFloat(row[4]) || 0;
          const deliveryDate = row[5];
          const notes = String(row[6] || '').trim();

          if (!materialCode) return null;

          const material = findMaterialByImportCode(materialsForImport, materialCode);
          const taxR =
            Number((material as any)?.defaults?.defaultTaxRate ?? (material as any)?.defaults?.default_tax_rate) || 0;
          let unitPrice =
            price ||
            Number(
              (material as any)?.defaults?.defaultSalePrice ?? (material as any)?.defaults?.default_sale_price,
            ) ||
            0;
          if (priceTypeForm === 'tax_inclusive' && unitPrice > 0) {
            unitPrice = convertUnitPriceByPriceType(unitPrice, taxR, 'tax_exclusive', 'tax_inclusive');
          }

          return {
            material_id: material?.id,
            material_code: material?.mainCode ?? (material as any)?.code ?? materialCode,
            material_name: material?.name ?? '',
            material_spec: material?.specification ?? '',
            material_unit: material?.baseUnit ?? unit,
            contract_quantity: quantity || 1,
            unit_price: unitPrice,
            tax_rate: taxR,
            delivery_date: deliveryDate && dayjs(deliveryDate).isValid() ? dayjs(deliveryDate) : undefined,
            notes: notes || '',
          };
        })
        .filter((it): it is NonNullable<typeof it> => it !== null && (it.material_id != null || it.material_code !== ''));

      if (newItems.length === 0) {
        messageApi.warning(t('app.kuaizhizao.salesContract.importNoValidData'));
        return;
      }

      const currentItems = normalizeFormListItems<any>(formRef.current?.getFieldValue('items'));
      formRef.current?.setFieldsValue({ items: [...currentItems, ...newItems] });
      messageApi.success(t('app.kuaizhizao.salesOrder.importSuccessItems', { count: newItems.length }));
      setImportModalVisible(false);
    },
    [mergeMaterialsCache, messageApi, t],
  );

  const handleListImport = async (data: any[][]) => {
    if (!data || data.length < 2) {
      messageApi.warning(t('app.kuaizhizao.quotation.importDataInvalid'));
      return;
    }
    const rows = (data.slice(2) as any[][]).filter((row) =>
      row?.some((c) => c != null && String(c).trim() !== ''),
    );
    if (rows.length === 0) {
      messageApi.warning(t('app.kuaizhizao.quotation.noImportRows'));
      return;
    }

    const { resolveFactoryImportHeaderIndexMap } = await import(
      '../../../../../utils/spreadsheetImportTemplate'
    );
    const headers = (data[0] || []).map((h: unknown) => String(h || '').trim());
    const matColIdx =
      resolveFactoryImportHeaderIndexMap(headers, contractListImportTemplate.importHeaderMap)
        .material ?? -1;
    const loaded = await loadMaterialFormReferenceList(KUAIZHIZAO_DOC_HOST.salesContract);
    if (loaded.length) mergeMaterialsCache(loaded);
    const materialsForImport = await resolveMaterialsByCodesForImport(
      collectImportMaterialCodes(rows, matColIdx),
      loaded.length ? loaded : materialListRef.current,
    );
    if (materialsForImport.length) mergeMaterialsCache(materialsForImport);

    const { errors, items: toImport } = parseContractListImport(data, {
      t,
      importHeaderMap: contractListImportTemplate.importHeaderMap,
      customers: customerList,
      materials: materialsForImport,
      parseDict: contractImportDictBag.parseDict,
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
                  <Typography.Text type="danger">
                    {t('app.kuaizhizao.quotation.importRowError', {
                      row: item.row,
                      message: item.message,
                    })}
                  </Typography.Text>
                </List.Item>
              )}
            />
          </div>
        ),
      });
      return;
    }

    if (toImport.length === 0) {
      messageApi.warning(t('app.kuaizhizao.quotation.noImportData'));
      return;
    }

    try {
      const result = await importInChunksViaPerItemCreate({
        items: toImport,
        createOne: async (item, _index) => salesContractApi.create(item, false),
        title: t('app.kuaizhizao.salesContract.listImport.importing'),
        chunkSize: 100,
        concurrency: 4,
      });

      if (result.failureCount > 0) {
        getAntdModal().warning({
          title: t('app.kuaizhizao.quotation.importPartialTitle'),
          width: 600,
          content: (
            <div>
              <p>
                <strong>
                  {t('app.kuaizhizao.quotation.importResult', {
                    success: result.successCount,
                    failed: result.failureCount,
                  })}
                </strong>
              </p>
              {result.errors.length > 0 && (
                <List
                  size="small"
                  dataSource={result.errors}
                  renderItem={(e) => (
                    <List.Item>
                      <Typography.Text type="danger">
                        {t('app.kuaizhizao.quotation.importRowError', {
                          row: e.row,
                          message: e.error,
                        })}
                      </Typography.Text>
                    </List.Item>
                  )}
                />
              )}
            </div>
          ),
        });
      } else {
        messageApi.success(
          t('app.kuaizhizao.quotation.importSuccess', { count: result.successCount }),
        );
      }
      if (result.successCount > 0) {
        reload();
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('common.importFailed'));
    }
  };


  const buildFormPayload = (values: any) => {
    const enterLineItems = values.enter_line_items !== false;

    const customerId = Number(values.customer_id);
    if (!Number.isFinite(customerId) || customerId <= 0) {
      messageApi.error(t('app.kuaizhizao.salesContract.selectCustomerRequired'));
      throw new Error('contract_customer_required');
    }

    const contractDate = toApiDateString(values.contract_date);
    if (!contractDate) {
      messageApi.error(t('app.kuaizhizao.salesContract.contractDateRequired'));
      throw new Error('contract_date_required');
    }

    const cust = customerList.find((c: any) => (c.id ?? c.customer_id) === customerId);
    const customerName = (cust?.name ?? cust?.customer_name ?? values.customer_name ?? '').trim();
    if (!customerName) {
      messageApi.error(t('app.kuaizhizao.salesContract.selectCustomerRequired'));
      throw new Error('contract_customer_name_required');
    }

    const validFrom = toApiDateString(values.valid_from) || contractDate;
    const validTo = toApiDateString(values.valid_to);

    if (!enterLineItems) {
      if (!validFrom || !validTo) {
        messageApi.error(t('app.kuaizhizao.salesContract.amountFrameworkValidityRequired'));
        throw new Error('contract_amount_validity_required');
      }
      const totalAmount = Number(values.total_amount);
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        messageApi.error(t('app.kuaizhizao.salesContract.amountFrameworkTotalRequired'));
        throw new Error('contract_amount_total_required');
      }
      return {
        contract_type: 'framework',
        enter_line_items: false,
        customer_id: customerId,
        customer_name: customerName,
        contract_date: contractDate,
        valid_from: validFrom,
        valid_to: validTo,
        price_type: normalizeSalesPriceType(values.price_type),
        currency_code: values.currency_code || 'CNY',
        salesman_id:
          values.salesman_id != null && values.salesman_id !== '' && Number.isFinite(Number(values.salesman_id))
            ? Number(values.salesman_id)
            : undefined,
        salesman_name: values.salesman_name,
        notes: values.notes,
        attachments: normalizeDocumentAttachments(values.attachments),
        discount_amount: Number(values.discount_amount ?? 0) || 0,
        total_amount: totalAmount,
        items: [],
      };
    }

    const validItems = normalizeFormListItems<any>(values.items).filter(
      (it: any) => it.material_id && Number(it.contract_quantity) > 0 && Number(it.unit_price) >= 0,
    );
    if (!validItems.length) {
      messageApi.error(t('app.kuaizhizao.salesContract.itemsRequired'));
      throw new Error(CONTRACT_ITEMS_REQUIRED);
    }

    const missingMaterialMeta = validItems.find((it: any) => {
      const resolved = resolveContractLineMaterialFields(it, materialList);
      return !resolved.material_code || !resolved.material_name || !resolved.material_unit;
    });
    if (missingMaterialMeta) {
      messageApi.error(t('app.kuaizhizao.salesContract.lineMaterialMissing'));
      throw new Error('contract_line_material_missing');
    }

    return {
      contract_type: 'framework',
      enter_line_items: true,
      customer_id: customerId,
      customer_name: customerName,
      contract_date: contractDate,
      valid_from: toApiDateString(values.valid_from),
      valid_to: toApiDateString(values.valid_to),
      price_type: normalizeSalesPriceType(values.price_type),
      currency_code: values.currency_code || 'CNY',
      salesman_id:
        values.salesman_id != null && values.salesman_id !== '' && Number.isFinite(Number(values.salesman_id))
          ? Number(values.salesman_id)
          : undefined,
      salesman_name: values.salesman_name,
      notes: values.notes,
      attachments: normalizeDocumentAttachments(values.attachments),
      discount_amount: Number(values.discount_amount ?? 0) || 0,
      items: validItems.map((it: any) => {
        const resolved = resolveContractLineMaterialFields(it, materialList);
        return {
          material_id: Number(it.material_id),
          material_code: resolved.material_code,
          material_name: resolved.material_name,
          material_spec: it.material_spec,
          material_model: it.material_model ?? '',
          partner_material_code: it.partner_material_code ?? '',
          partner_material_name: it.partner_material_name ?? '',
          material_unit: resolved.material_unit,
          ...pickDocumentLineDualQuantityFields(it as Record<string, unknown>),
          contract_quantity: Number(it.contract_quantity),
          unit_price: Number(it.unit_price),
          tax_rate: Number(it.tax_rate ?? 0),
          total_amount: calcContractLineAmounts(
            it.contract_quantity,
            it.unit_price,
            it.tax_rate,
            values.price_type,
            it.item_amount,
            it.is_gift,
          ).incl,
          delivery_date: toApiDateString(it.delivery_date),
          variant_attributes: it.variant_attributes,
          notes: it.notes,
        };
      }),
    };
  };


  async function initSalesContractCreateForm() {
    setEditingId(null);
    setEditingStatus(null);
    setPreviewCode(null);
    setEffectiveRuleCode(null);
    setEffectiveAutoGen(null);
    formRef.current?.resetFields();
    const copy = (location.state as { salesContractCopy?: Record<string, any> } | null)?.salesContractCopy;
    setTimeout(() => {
      const copiedItems = Array.isArray(copy?.items) ? copy.items : [];
      formRef.current?.setFieldsValue({
        contract_date: dayjs(),
        valid_from: copy?.valid_from ? dayjs(copy.valid_from) : dayjs(),
        valid_to: copy?.valid_to ? dayjs(copy.valid_to) : undefined,
        price_type: normalizeSalesPriceType(copy?.price_type) || DEFAULT_SALES_PRICE_TYPE,
        currency_code: copy?.currency_code || 'CNY',
        discount_amount: Number(copy?.discount_amount ?? 0) || 0,
        enter_line_items: copy ? copy.enter_line_items !== false : true,
        customer_id: copy?.customer_id,
        customer_name: copy?.customer_name,
        salesman_id: copy?.salesman_id,
        salesman_name: copy?.salesman_name,
        notes: copy?.notes,
        attachments: copy ? mapAttachmentsToUploadList(copy.attachments) : undefined,
        items:
          copy && copy.enter_line_items === false
            ? []
            : copiedItems.length
              ? copiedItems.map((it: Record<string, any>) => ({
                  ...it,
                  delivery_date: it.delivery_date ? dayjs(it.delivery_date) : undefined,
                }))
              : [{ ...defaultContractItem }],
      });
    }, 100);
    const applyPreviewCode = async (ruleCode: string, contractDate?: dayjs.Dayjs) => {
      try {
        const codeResponse = await testGenerateCode({
          rule_code: ruleCode,
          context: contractDate ? { date: toApiDateString(contractDate) } : undefined,
        });
        const preview = codeResponse.code;
        setPreviewCode(preview ?? null);
        formRef.current?.setFieldsValue({ contract_code: preview ?? '' });
      } catch (error: unknown) {
        console.warn('销售合同编号预生成失败:', error);
        setPreviewCode(null);
      }
    };
    try {
      const config = await getCodeRulePageConfig('kuaizhizao-sales-contract');
      const autoGen = config?.autoGenerate ?? isAutoGenerateEnabled('kuaizhizao-sales-contract');
      const ruleCode = config?.ruleCode ?? getPageRuleCode('kuaizhizao-sales-contract');
      setEffectiveRuleCode(ruleCode ?? null);
      setEffectiveAutoGen(autoGen);
      if (autoGen && ruleCode) {
        await applyPreviewCode(ruleCode, dayjs());
      }
    } catch {
      const ruleCode = getPageRuleCode('kuaizhizao-sales-contract');
      const autoGen = isAutoGenerateEnabled('kuaizhizao-sales-contract');
      setEffectiveRuleCode(ruleCode ?? null);
      setEffectiveAutoGen(autoGen);
      if (autoGen && ruleCode) {
        await applyPreviewCode(ruleCode, dayjs());
      }
    }
  }

  async function initSalesContractEditForm(contractId: number) {
    try {
      const data = await salesContractApi.get(contractId);
      setEditingId(contractId);
      setEditingStatus(data.status ?? null);
      setTimeout(() => {
        formRef.current?.setFieldsValue({
          contract_code: data.contract_code,
          customer_id: data.customer_id,
          customer_name: data.customer_name,
          contract_date: data.contract_date ? dayjs(data.contract_date) : undefined,
          valid_from: data.valid_from ? dayjs(data.valid_from) : undefined,
          valid_to: data.valid_to ? dayjs(data.valid_to) : undefined,
          price_type: normalizeSalesPriceType(data.price_type),
          currency_code: data.currency_code || 'CNY',
          discount_amount: Number(data.discount_amount ?? 0) || 0,
          total_amount: Number(data.total_amount ?? 0) || 0,
          enter_line_items: data.enter_line_items !== false,
          salesman_id: data.salesman_id,
          salesman_name: data.salesman_name,
          notes: data.notes,
          attachments: mapAttachmentsToUploadList(data.attachments),
          items:
            data.enter_line_items === false
              ? []
              : (data.items ?? []).length
                ? data.items!.map((it) => ({
                    ...it,
                    delivery_date: it.delivery_date ? dayjs(it.delivery_date) : undefined,
                  }))
                : [{ ...defaultContractItem }],
        });
      }, 100);
    } catch (e: any) {
      messageApi.error(e?.message || t('app.kuaizhizao.salesContract.loadContractFailed'));
      leaveSalesContractFormPage();
    }
  }

  const handleCreate = () => {
    navigate(SALES_CONTRACT_CREATE_PATH);
  };

  const handleEdit = (record: SalesContract) => {
    if (!record.id) return;
    navigate(salesContractEditPath(record.id));
  };

  useEffect(() => {
    if (!isFormPage) {
      formPageInitializedRef.current = false;
      return;
    }
    const titleKey = isCreatePage
      ? 'app.kuaizhizao.menu.sales-management.sales-contracts.new'
      : 'app.kuaizhizao.menu.sales-management.sales-contracts.edit';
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

  useEffect(() => {
    if (!isFormPage || formPageInitializedRef.current) return;
    formPageInitializedRef.current = true;
    if (isCreatePage) {
      void initSalesContractCreateForm();
    } else if (editRouteId) {
      void initSalesContractEditForm(editRouteId);
    }
  }, [isFormPage, isCreatePage, editRouteId]);

  const canCommitSubmit =
    isCreatePage ||
    editingStatus === '草稿' ||
    editingStatus === '已驳回' ||
    editingStatus === 'REJECTED';

  const handleFormSubmit = async (values: any, options?: { commit?: boolean }) => {
    const commit = options?.commit === true;
    try {
      let submitValues = values;
      if (isCreatePage && editingId == null) {
        const submitRuleCode = effectiveRuleCode || getPageRuleCode('kuaizhizao-sales-contract');
        const submitAutoEnabled = effectiveAutoGen ?? isAutoGenerateEnabled('kuaizhizao-sales-contract');
        const contractCode = submitValues.contract_code;
        if (
          submitAutoEnabled &&
          submitRuleCode &&
          (contractCode === previewCode || !contractCode)
        ) {
          try {
            const codeResponse = await generateCode({
              rule_code: submitRuleCode,
              context: submitValues.contract_date
                ? { date: toApiDateString(submitValues.contract_date) }
                : undefined,
            });
            submitValues = { ...submitValues, contract_code: codeResponse.code };
          } catch (err: unknown) {
            messageApi.error(
              getApiErrorMessage(err, t('app.kuaizhizao.salesContract.generateCodeFailed')),
            );
            return;
          }
        }
      }
      const payload = buildFormPayload(submitValues);
      if (isCreatePage && submitValues.contract_code?.trim()) {
        payload.contract_code = submitValues.contract_code.trim();
      }

      let savedId = editingId;
      if (editingId) {
        await salesContractApi.update(editingId, payload);
      } else {
        const created = await salesContractApi.create(payload, false);
        savedId = created.id ?? null;
        if (savedId != null) {
          setEditingId(savedId);
        }
      }
      if (commit && savedId) {
        try {
          const { completed } = await runSalesContractSaveAndAudit(savedId);
          if (!completed) {
            return;
          }
        } catch {
          if (isCreatePage) {
            navigate(salesContractEditPath(savedId), { replace: true });
          }
          return;
        }
      } else {
        messageApi.success(t('app.kuaizhizao.salesContract.savedDraft'));
      }

      if (isFormPage) {
        leaveSalesContractFormPage();
      } else {
        setEditingId(null);
        reload();
        if (detail?.id === editingId) openDetail(editingId);
      }
    } catch (err: any) {
      if (err?.message === CONTRACT_ITEMS_REQUIRED) {
        return;
      }
      if (
        err?.message === 'contract_line_material_missing' ||
        err?.message === 'contract_customer_required' ||
        err?.message === 'contract_date_required' ||
        err?.message === 'contract_customer_name_required'
      ) {
        return;
      }
      if (err?.errorFields?.length) {
        messageApi.warning(err?.message ?? t('components.layoutTemplates.formModal.checkFormHint'));
        return;
      }
      messageApi.error(
        getApiErrorMessage(
          err,
          commit
            ? t('app.kuaizhizao.salesContract.commitFailed')
            : t('app.kuaizhizao.salesContract.saveDraftFailed'),
        ),
      );
    }
  };

  const handleSaveDraft = async () => {
    try {
      const values = await formRef.current?.validateFields();
      if (values) await handleFormSubmit(values);
    } catch (err: any) {
      if (err?.errorFields?.length) {
        messageApi.warning(err?.message ?? t('components.layoutTemplates.formModal.checkFormHint'));
      } else if (err?.message) {
        messageApi.error(err.message);
      }
    }
  };

  useSubmitShortcut(() => void handleSaveDraft(), isFormPage);

  const executeDeleteDraft = async (record: SalesContract) => {
    try {

          await salesContractApi.remove(record.id!);

          messageApi.success(t('app.kuaizhizao.salesContract.deleted'));

          if (detail?.id === record.id) setDetailOpen(false);

          reload();

        } catch (e: any) {

          messageApi.error(e?.message || t('common.deleteFailed'));

        }
  };

  const handleDeleteDraft = (record: SalesContract) => {
    getAntdModal().confirm({
      title: t('app.kuaizhizao.salesContract.deleteTitle'),
      content: t('app.kuaizhizao.salesContract.deleteDraftConfirm', {
        code: record.contract_code || record.id,
      }),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      onOk: () => executeDeleteDraft(record),
    });
  };


  const contractCodeAutoEnabled = effectiveAutoGen ?? isAutoGenerateEnabled('kuaizhizao-sales-contract');

  const renderCreateForm = () => (
    <>
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionBasic')}>
        <div className="document-form-untitled-groups">
          <div className="document-form-untitled-group">
            <Row gutter={16} wrap={false}>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormText
                  name="contract_code"
                  label={t('app.kuaizhizao.salesContract.contractCode')}
                  placeholder={
                    contractCodeAutoEnabled
                      ? t('app.kuaizhizao.salesContract.contractCodeAutoPlaceholder')
                      : t('app.kuaizhizao.salesContract.contractCodeRequired')
                  }
                  rules={[{ required: true, whitespace: true, message: t('app.kuaizhizao.salesContract.contractCodeRequired') }]}
                  fieldProps={{ disabled: isEditPage }}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProForm.Item
                  name="customer_id"
                  label={t('app.kuaizhizao.salesContract.customer')}
                  rules={[{ required: true, message: t('app.kuaizhizao.salesContract.selectCustomerRequired') }]}
                >
                  <CustomerSelectDropdown
                    hostResource={KUAIZHIZAO_DOC_HOST.salesContract}
                    placeholder={t('app.kuaizhizao.salesContract.selectCustomer')}
                    style={{ width: '100%' }}
                    onCustomersChange={setCustomerList}
                    onCustomerPick={(cust) => {
                      applyCustomerFormFields(formRef, cust as Record<string, unknown> | null, {
                        customerList,
                        users,
                      });
                      const items = normalizeFormListItems<Record<string, unknown>>(
                        formRef.current?.getFieldValue('items'),
                      );
                      items.forEach((_, idx) => {
                        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                          asOfField: 'contract_date',
                        });
                      });
                    }}
                  />
                </ProForm.Item>
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <SalesDocumentSalesmanField
                  userList={users}
                  loading={usersLoading}
                  label={salesCommonLabels.salesman}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormDatePicker
                  name="contract_date"
                  label={t('app.kuaizhizao.salesContract.contractDate')}
                  rules={[{ required: true, message: t('app.kuaizhizao.salesContract.contractDateRequired') }]}
                  fieldProps={{
                    style: { width: '100%' },
                    onChange: () => {
                      const items = normalizeFormListItems<Record<string, unknown>>(
                        formRef.current?.getFieldValue('items'),
                      );
                      items.forEach((_, idx) => {
                        void repriceUnlockedSalesDocumentLineIfNeeded(formRef.current, idx, {
                          asOfField: 'contract_date',
                        });
                      });
                    },
                  }}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormDatePicker
                  name="valid_from"
                  label={t('app.kuaizhizao.salesContract.validFrom')}
                  fieldProps={{ style: { width: '100%' } }}
                  dependencies={['enter_line_items']}
                  rules={[
                    ({ getFieldValue }) => ({
                      validator: async (_: unknown, value: unknown) => {
                        if (getFieldValue('enter_line_items') === false && !value) {
                          throw new Error(t('app.kuaizhizao.salesContract.amountFrameworkValidityRequired'));
                        }
                      },
                    }),
                  ]}
                />
              </Col>
            </Row>
            <Row gutter={16} wrap={false}>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormDatePicker
                  name="valid_to"
                  label={t('app.kuaizhizao.salesContract.validTo')}
                  fieldProps={buildFutureDateShortcutFieldProps({
                    getForm: () => formRef.current,
                    fieldName: 'valid_to',
                    baseFieldName: 'contract_date',
                    t,
                  })}
                  dependencies={['enter_line_items']}
                  rules={[
                    ({ getFieldValue }) => ({
                      validator: async (_: unknown, value: unknown) => {
                        if (getFieldValue('enter_line_items') === false && !value) {
                          throw new Error(t('app.kuaizhizao.salesContract.amountFrameworkValidityRequired'));
                        }
                      },
                    }),
                  ]}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <DictionarySelect
                  dictionaryCode="CURRENCY"
                  name="currency_code"
                  label={t('app.kuaizhizao.salesContract.currency')}
                  placeholder={t('app.kuaizhizao.salesContract.selectCurrency')}
                  formRef={formRef}
                  initialValue="CNY"
                  valueEqualsLabel={false}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }}>
                <ProFormSwitch
                  name="enter_line_items"
                  label={
                    <Space size={4} align="center">
                      <span>{t('app.kuaizhizao.salesContract.enterLineItems')}</span>
                      <Tooltip title={t('app.kuaizhizao.salesContract.enterLineItemsHint')}>
                        <Button
                          type="text"
                          size="small"
                          icon={<QuestionCircleOutlined />}
                          aria-label={t('app.kuaizhizao.salesContract.enterLineItemsHint')}
                          style={{
                            padding: 0,
                            height: 'auto',
                            color: 'var(--ant-color-text-tertiary)',
                          }}
                          onClick={(e) => e.preventDefault()}
                        />
                      </Tooltip>
                    </Space>
                  }
                  initialValue={true}
                  fieldProps={{
                    checkedChildren: t('app.kuaizhizao.salesContract.enterLineItemsOn'),
                    unCheckedChildren: t('app.kuaizhizao.salesContract.enterLineItemsOff'),
                    onChange: (checked: boolean) => {
                      if (checked) {
                        const cur = normalizeFormListItems(formRef.current?.getFieldValue('items'));
                        if (!cur.length) {
                          formRef.current?.setFieldsValue({ items: [{ ...defaultContractItem }] });
                        }
                      } else {
                        formRef.current?.setFieldsValue({ items: [] });
                      }
                    },
                  }}
                />
              </Col>
              <Col flex="1 1 0" style={{ minWidth: 0 }} aria-hidden />
              <Col flex="1 1 0" style={{ minWidth: 0 }} aria-hidden />
            </Row>
          </div>
        </div>
        <ProFormText name="customer_name" hidden />
        <ProFormText name="price_type" hidden />
      </DetailDrawerSection>

      <ProFormDependency name={['enter_line_items']}>
        {({ enter_line_items }) => {
          const enterLineItems = enter_line_items !== false;
          if (!enterLineItems) {
            return (
              <DetailDrawerSection titleAccent title={t('app.kuaizhizao.salesContract.amountFrameworkSection')}>
                <Row gutter={16}>
                  <Col span={8}>
                    <ProFormDigit
                      name="total_amount"
                      label={t('app.kuaizhizao.salesContract.totalAmount')}
                      rules={[
                        { required: true, message: t('app.kuaizhizao.salesContract.amountFrameworkTotalRequired') },
                        {
                          validator: async (_: unknown, value: number) => {
                            if (value == null || Number(value) <= 0) {
                              throw new Error(t('app.kuaizhizao.salesContract.amountFrameworkTotalRequired'));
                            }
                          },
                        },
                      ]}
                      fieldProps={{
                        style: { width: '100%' },
                        min: 0,
                        precision: amountDecimals,
                      }}
                    />
                  </Col>
                </Row>
                <Alert
                  type="info"
                  showIcon
                  title={t('app.kuaizhizao.salesContract.amountFrameworkAlert')}
                  style={{ marginTop: 8 }}
                />
              </DetailDrawerSection>
            );
          }
          return (
      <DetailDrawerSection titleAccent title={t('app.uniDetail.sectionLines')}>
        <SalesContractItemsFormTable
          formRef={formRef}
          materialList={materialList}
          onMaterialCached={(m) => mergeMaterialsCache([m])}
          onOpenMaterialPicker={() => setMaterialPickerOpen(true)}
          onOpenImport={() => {
            if (!contractPerms.canImport) {
              messageApi.warning(t('app.kuaizhizao.salesContract.noImportPermission'));
              return;
            }
            setImportModalVisible(true);
          }}
          showImportButton={contractPerms.canImport}
          onPriceTypeChange={handleContractPriceTypeChange}
          onRefreshLinePriceByVariant={refreshContractLinePriceByVariant}
          editingIncl={contractEditingIncl}
          setEditingIncl={setContractEditingIncl}
          editingInclValueRef={contractEditingInclValueRef}
        />
      </DetailDrawerSection>
          );
        }}
      </ProFormDependency>

      <DetailDrawerSection titleAccent title={t('common.remark')}>
        <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 2 }} />
      </DetailDrawerSection>

      <DetailDrawerSection
        titleAccent
        title={t('app.uniDetail.sectionAttachments')}
        marginBottom={0}
      >
        <DocumentAttachmentsField category="sales_contract_attachments" label={false} />
      </DetailDrawerSection>
    </>
  );


  const openDetail = async (id: number) => {

    setDetailLoading(true);

    setDetailOpen(true);

    try {

      const data = await salesContractApi.get(id);

      setDetail(data);

    } catch (e: any) {

      messageApi.error(e?.message || t('app.kuaizhizao.salesContract.loadDetailFailed'));

      setDetailOpen(false);

    } finally {

      setDetailLoading(false);

    }

  };


  useEffect(() => {

    const raw = (location.state as { openContractId?: unknown } | null)?.openContractId;

    const id = typeof raw === 'number' ? raw : raw != null ? Number(raw) : NaN;

    if (!Number.isFinite(id) || id <= 0) return;

    navigate(`${location.pathname}${location.search}`, { replace: true, state: {} });

    void openDetail(id);

  }, [location.state, location.pathname, location.search, navigate]);


  const reload = useCallback(() => {
    invalidateMenuBadge();
    actionRef.current?.reload();
  }, [invalidateMenuBadge]);

  const refreshDetail = async (id: number) => {
    const data = await salesContractApi.get(id);
    setDetail(data);
    setTrackingRefreshKey((k) => k + 1);
    reload();
  };

  /** 审核流动作成功后：刷新列表；若详情抽屉正打开同一单据则同步详情/生命周期 */
  const handleContractWorkflowSuccess = useCallback(
    (contractId?: number) => {
      reload();
      const openId = detail?.id;
      const targetId = contractId ?? openId;
      if (detailOpen && targetId != null && (contractId == null || openId === contractId)) {
        void refreshDetail(targetId);
      }
    },
    // refreshDetail/reload 依赖稳定的 actionRef；detail/detailOpen 决定是否同步抽屉
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshDetail 每次 render 新建，刻意用最新闭包
    [detail?.id, detailOpen, reload],
  );

  // 统一审核动作由 UniWorkflowActions 接管（提交/撤回提交/审核/驳回/撤销审核）

  const handlePrint = (record: SalesContract) => {
    if (!record.id) return;
    openPrint({ documentType: 'sales_contract', documentId: record.id });
  };

  const contractAuditBatchHandlers = useMemo(
    () => ({
      submit: (id: number) => salesContractApi.submit(id),
      withdraw: (id: number) => salesContractApi.withdraw(id),
      approve: (id: number) => salesContractApi.approve(id),
      revoke: (id: number) => salesContractApi.revokeReview(id),
    }),
    [],
  );

  const handleContractAuditBatchSuccess = useCallback(() => {
    setSelectedRowKeys([]);
    reload();
    if (detailOpen && detail?.id != null) {
      void refreshDetail(detail.id);
    }
  }, [detail?.id, detailOpen, reload]);

  const {
    runAction: runContractAuditBatch,
    auditModal: salesContractAuditModal,
  } = useAuditBatchRunner<SalesContract>({
    permGates: contractPerms,
    handlers: contractAuditBatchHandlers,
    onBatchComplete: handleContractAuditBatchSuccess,
    auditEntity: {
      entityType: 'sales_contract',
      entityName: t('app.kuaizhizao.salesContract.entityName'),
    },
  });

  const handleBatchDeleteDrafts = useCallback(async (keys: React.Key[]) => {
    if (!keys || keys.length === 0) {
      messageApi.warning(t('app.kuaizhizao.salesContract.selectToDelete'));
      return;
    }
    const selected = keys
      .map((key) => tableRowsRef.current.find((row) => String(row.id) === String(key)))
      .filter((row): row is SalesContract => row != null);
    if (
      selected.length > 0 &&
      !salesContractBatchDeleteAllowed(selected, contractPerms.canDelete)
    ) {
      messageApi.warning(t('app.kuaizhizao.salesContract.batchDeleteNotAllowed'));
      return;
    }
    let success = 0;
    let failed = 0;
    for (const key of keys) {
      const id = Number(key);
      if (!Number.isFinite(id) || id <= 0) {
        failed += 1;
        continue;
      }
      try {
        await salesContractApi.remove(id);
        success += 1;
      } catch {
        failed += 1;
      }
    }
    if (success > 0) messageApi.success(t('app.kuaizhizao.salesContract.batchDeleteSuccess', { count: success }));
    if (failed > 0) messageApi.warning(t('app.kuaizhizao.salesContract.batchDeletePartial', { count: failed }));
    setSelectedRowKeys([]);
    reload();
  }, [contractPerms.canDelete, messageApi, reload, t]);

  const handleCloseContract = async () => {

    if (!detail?.id) return;

    try {

      await salesContractApi.close(detail.id, closeReason.trim() || undefined);

      messageApi.success(t('app.kuaizhizao.salesContract.closed'));

      setCloseModalOpen(false);

      setCloseReason('');

      await refreshDetail(detail.id);

    } catch (e: any) {

      messageApi.error(e?.message || t('app.kuaizhizao.salesContract.closeFailed'));

    }

  };


  const resetPushPreviewModal = () => {
    setPushPreviewOpen(false);
    setPushPreviewData(null);
    setPushPreviewRecord(null);
    setPushSelectedItemIds([]);
    setPushQuantities({});
  };

  const showContractPushPreview = useCallback(
    (record: SalesContract) => {
      if (!record.id) return;
      setPushPreviewOpen(true);
      setPushPreviewLoading(true);
      setPushPreviewConfirming(false);
      setPushPreviewData(null);
      setPushPreviewRecord(record);
      setPushSelectedItemIds([]);
      setPushQuantities({});
      void salesContractApi
        .previewPushToSalesOrder(record.id!)
        .then((res) => {
          setPushPreviewData(res);
          const defaultIds: number[] = [];
          const qtyMap: Record<number, number> = {};
          (res.items || []).forEach((row) => {
            const itemId = Number(row.item_id);
            const maxQty = Number(row.max_push_quantity ?? 0);
            if (!Number.isFinite(itemId) || itemId <= 0 || maxQty <= 0) return;
            defaultIds.push(itemId);
            qtyMap[itemId] = maxQty;
          });
          setPushSelectedItemIds(defaultIds);
          setPushQuantities(qtyMap);
        })
        .catch((error: any) => {
          messageApi.error(
            error?.message || error?.detail || t('app.kuaizhizao.salesContract.pushPreviewFailed'),
          );
          resetPushPreviewModal();
        })
        .finally(() => setPushPreviewLoading(false));
    },
    [messageApi, t],
  );

  const handlePushPreviewConfirm = async () => {
    if (!pushPreviewRecord?.id || !pushPreviewData) return;
    if (pushPreviewData.has_blocking_issues && pushPreviewData.blocking_reason) {
      const reason =
        salesContractCapabilityReasonMessage(pushPreviewData.blocking_reason as string, t) ||
        t('app.kuaizhizao.salesContract.pushOrderStatusRequired');
      messageApi.warning(reason);
      return;
    }

    const rowById = new Map(
      (pushPreviewData.items || []).map((row) => [Number(row.item_id), row]),
    );
    const selectedIds = pushSelectedItemIds.filter((id) => rowById.has(id));
    if (!selectedIds.length) {
      messageApi.warning(t('app.kuaizhizao.salesContract.pushPreviewSelectAtLeastOne'));
      return;
    }

    const lines: { item_id: number; release_quantity: number }[] = [];
    for (const itemId of selectedIds) {
      const row = rowById.get(itemId);
      const qty = Number(pushQuantities[itemId] ?? 0);
      const maxQty = Number(row?.max_push_quantity ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) {
        messageApi.warning(
          t('app.kuaizhizao.salesOrder.pushQtyInvalid', { code: row?.material_code || itemId }),
        );
        return;
      }
      if (Number.isFinite(maxQty) && maxQty > 0 && qty > maxQty) {
        messageApi.warning(
          t('app.kuaizhizao.salesOrder.pushQtyExceedsRemaining', { code: row?.material_code || itemId }),
        );
        return;
      }
      lines.push({ item_id: itemId, release_quantity: qty });
    }

    setPushPreviewConfirming(true);
    try {
      await handoffSalesContractToSalesOrderCreate(navigate, pushPreviewRecord.id, {
        convertPayload: { release_lines: lines },
      });
      messageApi.success(
        t('app.kuaizhizao.documentFlow.openedDownstreamCreate', {
          target: pushToSalesOrderAction.targetLabel,
        }),
      );
      resetPushPreviewModal();
    } catch (e: any) {
      messageApi.error(e?.message || t('app.kuaizhizao.salesContract.pushOrderFailed'));
    } finally {
      setPushPreviewConfirming(false);
    }
  };

  const selectedContractForPush = useMemo(() => {
    if (selectedRowKeys.length !== 1) return null;
    const selectedId = Number(selectedRowKeys[0]);
    if (!Number.isFinite(selectedId) || selectedId <= 0) return null;
    return tableRowsRef.current.find((row) => Number(row.id) === selectedId) ?? null;
  }, [selectedRowKeys]);

  const resolveContractPushOrderReason = useCallback(
    (record: typeof selectedContractForPush) => {
      if (!record) return undefined;
      if (!record.capabilities?.push_to_sales_order?.allowed) {
        return (
          salesContractCapabilityReasonMessage(record.capabilities?.push_to_sales_order?.reason, t) ||
          t('app.kuaizhizao.salesContract.pushOrderStatusRequired')
        );
      }
      return undefined;
    },
    [t],
  );

  const contractToolbarPushDisabledReason = useMemo(() => {
    if (selectedRowKeys.length === 0) {
      return t('app.kuaizhizao.salesContract.selectContract');
    }
    if (selectedRowKeys.length !== 1) {
      return t('app.kuaizhizao.demandComputation.pushSingleOnly');
    }
    if (!selectedContractForPush) {
      return t('app.kuaizhizao.demandComputation.selectedNotInList');
    }
    return undefined;
  }, [selectedContractForPush, selectedRowKeys.length, t]);

  const handleToolbarPushToOrder = useCallback(async () => {
    const record = selectedContractForPush;
    if (!record?.id) {
      messageApi.warning(t('app.kuaizhizao.salesContract.selectContract'));
      return;
    }
    if (!record.capabilities?.push_to_sales_order?.allowed) {
      messageApi.warning(
        salesContractCapabilityReasonMessage(record.capabilities?.push_to_sales_order?.reason, t) ||
          t('app.kuaizhizao.salesContract.pushOrderStatusRequired'),
      );
      return;
    }
    await showContractPushPreview(record);
  }, [messageApi, selectedContractForPush, showContractPushPreview, t]);

  const salesContractToolbarAuditMenus = useMemo(() => {
    const canPerm = (action: AuditBatchAction) => {
      const perm = action === 'approve' ? 'audit' : action === 'submit' ? 'submit' : 'revoke';
      return contractPerms.canAction?.(perm) ?? false;
    };
    const item = (
      key: string,
      action: AuditBatchAction,
      label: string,
      capKey: string,
      rows: SalesContract[],
    ): UniBatchMenuItem => ({
      key,
      label,
      disabled:
        selectedContractsForBatch.length > 0
        && !defaultAuditBatchAllowed(rows, canPerm(action), capKey, (row) => row),
      onClick: (keys) => {
        const idSet = new Set(rows.map((row) => String(row.id)));
        return runContractAuditBatch(
          action,
          keys.filter((rowKey) => idSet.has(String(rowKey))),
          rows,
          contractAuditRequired,
        );
      },
    });
    const capOn = (row: SalesContract, capKey: string) => pickCapability(row, capKey)?.allowed === true;
    const submittedRows = selectedContractsForBatch.filter(
      (row) => String(row.status || '').trim() === 'SUBMITTED' && capOn(row, 'withdraw_submit'),
    );
    const pendingRows = selectedContractsForBatch.filter(
      (row) => isPendingReviewStatus(row.status) && capOn(row, 'withdraw_submit'),
    );
    const submitReviewRows = selectedContractsForBatch.filter((row) =>
      (row.audit?.allowed_actions ?? []).includes('submit_review'),
    );
    const canSubmitReview = contractPerms.canAction?.('submit') ?? false;
    const submitRows = selectedContractsForBatch.filter((row) => capOn(row, 'submit'));
    const submitMenuItem = item('submit', 'submit', t('common.submit'), 'submit', submitRows);
    const submitDisabled = Boolean(submitMenuItem.disabled);
    return {
      submit: withDocumentSubmitCombinedItem(
        [
          submitMenuItem,
          item('withdraw-submit', 'withdraw', t('app.kuaizhizao.salesContract.toolbar.withdrawSubmit'), 'withdraw_submit', submittedRows),
          {
            key: 'submit-review',
            label: t('app.kuaizhizao.salesContract.toolbar.submitReview'),
            disabled: selectedContractsForBatch.length > 0 && !(canSubmitReview && submitReviewRows.length > 0),
            onClick: (keys: React.Key[]) => runCapabilityBatchLoop({
              keys,
              records: submitReviewRows,
              capabilityKey: 'submit_review',
              permAllowed: canSubmitReview,
              notAllowedMessage: t('app.kuaizhizao.salesContract.toolbar.submitReviewNotAllowed'),
              onRun: (id) => salesContractApi.submitForReview(id),
              message: messageApi,
              t,
              onSuccess: handleContractAuditBatchSuccess,
            }),
          },
        ],
        {
          t,
          message: messageApi,
          disabled: submitDisabled,
          commitRecords: submitRows,
          permAllowed: canSubmitReview,
          commit: (id) => salesContractApi.submit(id),
          submitReview: (id) => salesContractApi.submitForReview(id),
          onSuccess: handleContractAuditBatchSuccess,
        },
      ),
      audit: [
        item('approve', 'approve', t('components.uniAction.audit'), 'approve', selectedContractsForBatch.filter((row) => capOn(row, 'approve'))),
        item('withdraw-review', 'withdraw', t('app.kuaizhizao.salesContract.toolbar.withdrawReview'), 'withdraw_submit', pendingRows),
        item('revoke', 'revoke', t('app.kuaizhizao.salesContract.toolbar.revoke'), 'revoke_approval', selectedContractsForBatch.filter((row) => capOn(row, 'revoke_approval'))),
      ] satisfies UniBatchMenuItem[],
    };
  }, [
    contractAuditRequired,
    contractPerms,
    handleContractAuditBatchSuccess,
    messageApi,
    runContractAuditBatch,
    selectedContractsForBatch,
    t,
  ]);

  const salesContractToolbarBatchMenuItems = useMemo<UniBatchMenuItem[]>(() => {
    if (viewTypeState === 'detailTable') return [];
    return [
      ...salesContractToolbarAuditMenus.submit,
      { key: 'sales-contract-batch-div', label: '—', disabled: true, onClick: () => {} },
      ...salesContractToolbarAuditMenus.audit,
    ];
  }, [salesContractToolbarAuditMenus.audit, salesContractToolbarAuditMenus.submit, viewTypeState]);

  async function handleCopySelectedSalesContract() {
    const record = selectedContractForPush;
    if (!record?.id) {
      messageApi.warning(t('app.kuaizhizao.salesContract.selectContract'));
      return;
    }
    try {
      const data = await salesContractApi.get(record.id);
      const items = (data.items ?? []).map((it) => {
        const { id: _id, released_quantity: _released, ...rest } = it;
        return rest;
      });
      navigate(SALES_CONTRACT_CREATE_PATH, {
        state: {
          salesContractCopy: {
            customer_id: data.customer_id,
            customer_name: data.customer_name,
            valid_from: data.valid_from,
            valid_to: data.valid_to,
            price_type: data.price_type,
            currency_code: data.currency_code,
            discount_amount: data.discount_amount,
            enter_line_items: data.enter_line_items,
            salesman_id: data.salesman_id,
            salesman_name: data.salesman_name,
            notes: data.notes,
            attachments: data.attachments,
            items,
          },
        },
      });
    } catch (error: unknown) {
      messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.salesContract.loadContractFailed')));
    }
  }

  const salesContractToolbarRenderItems = useMemo(
    () => [
      <UniPullCreateToolbar
        key="create-sales-contract"
        compactKey="create-sales-contract"
        createIcon={<PlusOutlined />}
        createLabel={t('app.kuaizhizao.salesContract.create')}
        onCreate={handleCreate}
        menuItems={[
          { type: 'divider', key: 'copy-selected-divider' },
          {
            key: 'copy-selected',
            label: t('app.kuaizhizao.salesContract.copySelectedCreate'),
            disabled: !selectedContractForPush,
            onClick: () => void handleCopySelectedSalesContract(),
          },
        ]}
      />,
      ...(viewTypeState === 'detailTable' ? [] : [
      <UniPushToolbarButton
        key={`sales-contract-push-toolbar-${selectedRowKeys.join('-') || 'none'}`}
        disabled={selectedRowKeys.length !== 1 || !selectedContractForPush}
        disabledReason={contractToolbarPushDisabledReason}
        sourceDocument={
          selectedContractForPush?.id
            ? { type: 'sales_contract', id: Number(selectedContractForPush.id) }
            : null
        }
        pushTargets={{ 'push-to-sales-order': 'sales_order' }}
        menuItems={buildUniPushMenuItems([
          {
            key: 'push-to-sales-order',
            label: pushToSalesOrderAction.label,
            disabled: !!resolveContractPushOrderReason(selectedContractForPush),
            title: resolveContractPushOrderReason(selectedContractForPush),
            onClick: () => void handleToolbarPushToOrder(),
          },
        ])}
      />,
      <UniBatchMenuButton
        key="sales-contract-submit"
        selectedRowKeys={selectedRowKeys}
        menuItems={salesContractToolbarAuditMenus.submit}
        buttonText={t('common.submit')}
      />,
      <UniBatchMenuButton
        key="sales-contract-audit"
        selectedRowKeys={selectedRowKeys}
        menuItems={salesContractToolbarAuditMenus.audit}
        buttonText={t('components.uniAction.audit')}
      />,
      ]),
    ],
    [
      contractToolbarPushDisabledReason,
      handleCreate,
      handleToolbarPushToOrder,
      pushToSalesOrderAction.label,
      resolveContractPushOrderReason,
      salesContractToolbarAuditMenus,
      selectedContractForPush,
      selectedRowKeys,
      t,
      viewTypeState,
    ],
  );


  const loadChanges = async (contractId: number) => {

    setChangesLoading(true);

    try {

      const list = await salesContractApi.listChanges(contractId);

      setChanges(Array.isArray(list) ? list : []);

    } catch (e: any) {

      messageApi.error(e?.message || t('app.kuaizhizao.salesContract.loadChangesFailed'));

      setChanges([]);

    } finally {

      setChangesLoading(false);

    }

  };


  const openChangeDrawer = () => {

    if (!detail?.id) return;

    setChangeDrawerOpen(true);

    changeFormRef.current?.resetFields();

    changeFormRef.current?.setFieldsValue({ change_type: 'amendment', delta_amount: 0 });

    void loadChanges(detail.id);

  };


  const handleCreateChange = async (values: any) => {

    if (!detail?.id) return;

    setChangeSubmitting(true);

    try {

      await salesContractApi.createChange(detail.id, {

        change_type: values.change_type,

        delta_amount: Number(values.delta_amount ?? 0),

        new_valid_to: toApiDateString(values.new_valid_to),

        reason: values.reason,

      });

      messageApi.success(t('app.kuaizhizao.salesContract.changeCreated'));

      changeFormRef.current?.resetFields();

      changeFormRef.current?.setFieldsValue({ change_type: 'amendment', delta_amount: 0 });

      await loadChanges(detail.id);

    } catch (e: any) {

      messageApi.error(e?.message || t('app.kuaizhizao.salesContract.createChangeFailed'));

    } finally {

      setChangeSubmitting(false);

    }

  };


  const handleChangeAction = async (changeId: number, action: 'submit' | 'approve' | 'reject') => {

    if (!detail?.id) return;

    try {

      if (action === 'submit') await salesContractApi.submitChange(changeId);

      else if (action === 'approve') await salesContractApi.approveChange(changeId);

      else await salesContractApi.rejectChange(changeId);

      messageApi.success(t('app.kuaizhizao.salesContract.actionSuccess'));

      await loadChanges(detail.id);

      await refreshDetail(detail.id);

    } catch (e: any) {

      messageApi.error(e?.message || t('common.operationFailed'));

    }

  };


  const renderLifecycleCell = (record: SalesContract) => (
    <ListUniLifecycleCell lifecycle={getSalesContractLifecycle(record as Record<string, unknown>, t)} />
  );


  const columns: ProColumns<SalesContract>[] = useMemo(

    () => [

      {
        title: `${t('app.kuaizhizao.salesContract.customer')} / ${t('app.kuaizhizao.salesContract.contractCode')}`,
        key: 'contract_code',
        dataIndex: 'contract_code',
        width: 240,
        minWidth: 240,
        uniTableKeepWidth: true,
        uniTablePrimaryFlex: false,
        resizable: false,
        fixed: 'left',
        sorter: true,
        fieldProps: { placeholder: t('app.kuaizhizao.salesContract.contractCode') },
        render: (_, r) => {
          const party = resolveDocumentStackedPartyPrimary(SC, r);
          return (
            <UniTableStackedPrimaryCell
              primary={party?.primary ?? ''}
              primaryContent={party?.primaryContent}
              secondary={String(r.contract_code ?? '')}
            />
          );
        },
      },

      {
        title: t('app.kuaizhizao.salesContract.customer'),
        dataIndex: 'customer_id',
        hideInTable: true,
        valueType: 'select',
        fieldProps: {
          showSearch: true,
          optionFilterProp: 'label',
          options: contractCustomerSearchOptions,
          placeholder: t('field.customer.name'),
        },
      },

      {
        title: t('app.kuaizhizao.salesContract.contractDate'),
        key: 'contract_date_valid_to_stacked',
        dataIndex: 'contract_date',
        ...UNI_TABLE_STACKED_BADGE_DATE_COLUMN_DEFAULTS,
        sorter: true,
        hideInSearch: true,
        render: (_, record) => (
          <UniTableStackedPrimaryCell
            primary={record.contract_date ? formatDateTime(record.contract_date, 'YYYY-MM-DD') : '-'}
            secondary={record.valid_to ? formatDateTime(record.valid_to, 'YYYY-MM-DD') : '-'}
            secondaryCopyable={false}
            uniformText
            primaryBadge={t('common.start')}
            secondaryBadge={t('common.end')}
          />
        ),
      },

      {
        title: t('app.kuaizhizao.salesContract.contractDate'),
        dataIndex: 'contract_date_range',
        valueType: 'dateRange',
        hideInTable: true,
        fieldProps: {
          placeholder: [t('app.kuaizhizao.quotation.dateRangeStart'), t('app.kuaizhizao.quotation.dateRangeEnd')],
        },
        formItemProps: formDateRangeFormItemProps,
      },

      {
        title: t('app.kuaizhizao.common.colLineMaterials'),
        ...DOCUMENT_LINE_MATERIALS_COLUMN_WIDTH_FLAGS,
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
        title: t('app.kuaizhizao.salesContract.contractAmount'),
        dataIndex: 'total_amount',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        sorter: true,
        hideInSearch: true,
        render: (_, r) => formatCurrencyAmount(r.total_amount),
      },

      {
        title: t('app.kuaizhizao.salesContract.released'),
        dataIndex: 'released_amount',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        sorter: true,
        hideInSearch: true,
        render: (_, r) => formatCurrencyAmount(r.released_amount),
      },

      {
        title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
        dataIndex: 'order_push_progress',
        ...DOCUMENT_PROGRESS_COLUMN_DEFAULTS,
        render: (_, r) => {
          const totalQty = Number(r.total_quantity ?? 0);
          const releasedQty = Number(r.released_quantity ?? 0);
          const percent = salesContractOrderPushPercent(releasedQty, totalQty);
          return (
            <DocumentPushProgressBar
              percent={percent}
              tooltip={t('app.kuaizhizao.salesManagement.pushProgress.orderReleaseTooltip', {
                percent,
                pushed: releasedQty,
                total: totalQty,
              })}
              documents={collectSalesContractPushDocuments(
                r.released_sales_order_codes,
                t('components.documentTrackingPanel.docType.sales_order'),
              )}
              formatMoreDocs={(count) =>
                t('app.kuaizhizao.salesManagement.pushProgress.moreDocs', { count })
              }
            />
          );
        },
      },

      ...buildDocumentAuditColumns<SalesContract>(t),

      ...(contractAuditColumn ? [contractAuditColumn] : []),

      {
        title: t('app.kuaizhizao.salesOrder.lifecycle'),
        dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
        fixed: 'right',
        valueType: 'select',
        valueEnum: contractLifecycleValueEnum,
        render: (_, r) => renderLifecycleCell(r),
      },

      {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,

        render: (_, record) => {
          const canEdit = record.capabilities?.update?.allowed === true && contractPerms.canUpdate;
          const canDelete = record.capabilities?.delete?.allowed === true && contractPerms.canDelete;
          const parts: React.ReactNode[] = [
            <Button {...rowActionKind('read')} key="view" onClick={() => openDetail(record.id!)}>
              {t('common.detail')}
            </Button>,
          ];
          if (canEdit) {
            parts.push(
              <Button {...rowActionKind('update')} key="edit" onClick={() => handleEdit(record)}>
                {t('common.edit')}
              </Button>,
            );
          }
          if (viewTypeState === 'detailTable' && canDelete) {
            parts.push(
              <ActionConfirmPopconfirm title={t('app.kuaizhizao.salesContract.deleteTitle')} description={t('app.kuaizhizao.salesContract.deleteDraftConfirm', {
        code: record.contract_code || record.id,
      })} onConfirm={() => executeDeleteDraft(record)}>
              <Button {...rowActionKind('delete')} key="del" onClick={(e) => e.stopPropagation()}>
                {t('common.delete')}
              </Button>
            </ActionConfirmPopconfirm>,
            );
          }
          if (viewTypeState === 'detailTable') parts.push(
            <UniWorkflowActions
              key="contract-workflow"
              {...rowActionKind('skip')}
              record={record}
              entityName={t('app.kuaizhizao.salesContract.entityName')}
              auditNodeKey="sales_contract"
              resourcePrefix="kuaizhizao:sales-contract"
              unifiedAudit
              statusField="status"
              reviewStatusField="review_status"
              pendingStatuses={['待审核', 'pending_review', 'PENDING_REVIEW', '已发送', 'sent']}
              approvedStatuses={['已审核', '已确认', '审核通过', 'approved', 'APPROVED']}
              rejectedStatuses={['已驳回', 'rejected', 'REJECTED']}
              onSuccess={() => handleContractWorkflowSuccess(record.id)}
            />,
          );
          return parts;
        },

      },

    ],

    [
      t,
      contractAuditColumn,
      contractCustomerSearchOptions,
      contractLifecycleValueEnum,
      statusLabels,
      renderContractStatus,
      contractPerms.canDelete,
      contractPerms.canPrint,
      contractPerms.canUpdate,
      handleContractWorkflowSuccess,
      viewTypeState,
    ],

  );
  const alignedListColumns = useMemo(
    () => alignProColumns(columns, SALES_DOC_LIST_FIELD_RANK),
    [columns],
  );

  const detailTableColumns: ProColumns<SalesContractItemRow>[] = useMemo(
    () =>
      alignProColumns<SalesContractItemRow>(
        [
      {
        title: `${t('app.kuaizhizao.salesContract.customer')} / ${t('app.kuaizhizao.salesContract.contractCode')}`,
        key: 'contract_code',
        dataIndex: 'contract_code',
        ...UNI_TABLE_STACKED_PRIMARY_COLUMN_DEFAULTS,
        fixed: 'left',
        hideInSearch: false,
        fieldProps: { placeholder: t('app.kuaizhizao.salesContract.contractCode') },
        render: (_, record) => {
          const party = resolveDocumentStackedPartyPrimary(SC, record);
          return (
            <UniTableStackedPrimaryCell
              primary={party?.primary ?? ''}
              primaryContent={party?.primaryContent}
              secondary={String(record.contract_code ?? '')}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.salesContract.contractCode'),
        dataIndex: 'contract_code',
        hideInTable: true,
      },
      {
        title: t('app.kuaizhizao.salesOrder.materialName'),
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
        title: t('app.kuaizhizao.salesOrder.materialCode'),
        dataIndex: 'material_code',
        hideInTable: true,
      },
      ...buildMaterialModelSpecColumns(t, { readOnly: true, specWidth: 100, modelWidth: 100 }),
      ...buildPartnerMaterialLineColumns(t, 'customer', { readOnly: true, width: 110 }),
      {
        title: t('app.kuaizhizao.salesContract.contractQuantity'),
        dataIndex: 'contract_quantity',
        width: 120,
        align: 'right',
        render: (val: unknown, record) => (
          <QuantityWithUnitDisplay quantity={val} unit={record.material_unit} />
        ),
      },
      {
        title: t('app.kuaizhizao.salesContract.unitPrice'),
        dataIndex: 'unit_price',
        width: 100,
        align: 'right',
        render: (_, r) => formatCurrencyPrice(r.unit_price ?? 0),
      },
      {
        title: t('app.kuaizhizao.salesContract.contractAmount'),
        dataIndex: 'total_amount',
        width: 110,
        align: 'right',
        render: (_, r) => formatCurrencyAmount(r.total_amount ?? 0),
      },
      {
        title: t('app.kuaizhizao.salesOrder.deliveryDate'),
        dataIndex: 'delivery_date',
        width: 132,
        uniTableKeepWidth: true,
        hideInSearch: true,
        render: (_: unknown, row) =>
          row.delivery_date ? formatDateTime(row.delivery_date, 'YYYY-MM-DD') : '-',
      },
      {
        title: t('app.kuaizhizao.salesContract.contractDate'),
        dataIndex: 'contract_date',
        width: 132,
        uniTableKeepWidth: true,
        hideInSearch: true,
        render: (_: unknown, row) =>
          row.contract_date ? formatDateTime(row.contract_date, 'YYYY-MM-DD') : '-',
      },
      {
        title: t('app.kuaizhizao.salesManagement.pushProgress.title'),
        key: 'line_release_progress',
        ...DETAIL_TABLE_PROGRESS_COLUMN_DEFAULTS,
        render: (_: unknown, record) => {
          const ordered = Number(record.contract_quantity ?? 0);
          const released = Number(record.released_quantity ?? 0);
          const percent = ratioToPushProgressPercent(released, ordered);
          return (
            <DocumentPushProgressBar
              percent={percent}
              tooltip={t('app.kuaizhizao.salesManagement.pushProgress.orderReleaseTooltip', {
                percent,
                pushed: released,
                total: ordered,
              })}
            />
          );
        },
      },
      {
        title: t('app.kuaizhizao.salesOrder.lifecycle'),
        dataIndex: LIST_LIFECYCLE_STAGE_FIELD,
        fixed: 'right',
        hideInSearch: false,
        valueEnum: contractLifecycleValueEnum,
        render: (_, record) => (
          <ListUniLifecycleCell
            lifecycle={getSalesContractLifecycle(record as Record<string, unknown>, t)}
          />
        ),
      },
        ],
        GLOBAL_DOC_DETAIL_TABLE_FIELD_RANK,
      ),
    [contractLifecycleValueEnum, t],
  );


  const detailBasicColumns: ProDescriptionsItemProps<SalesContract>[] = useMemo(
    () => [
    { title: t('app.kuaizhizao.salesContract.contractCode'), dataIndex: 'contract_code' },

    { title: t('app.kuaizhizao.salesContract.customer'), dataIndex: 'customer_name' },

    { title: t('app.kuaizhizao.salesContract.contractDate'), dataIndex: 'contract_date', valueType: 'date' },

    { title: t('app.kuaizhizao.salesContract.validFrom'), dataIndex: 'valid_from', valueType: 'date' },

    { title: t('app.kuaizhizao.salesContract.validTo'), dataIndex: 'valid_to', valueType: 'date' },

    {

      title: t('app.kuaizhizao.salesContract.priceTypeLabel'),

      dataIndex: 'price_type',

      render: (_, r) =>
        r.price_type === 'tax_inclusive'
          ? t('app.kuaizhizao.salesContract.priceTypeTaxInclusive')
          : t('app.kuaizhizao.salesContract.priceTypeTaxExclusive'),

    },

    {

      title: t('app.kuaizhizao.salesOrder.discountAmount'),

      dataIndex: 'discount_amount',

      render: (_, r) =>
        Number(r.discount_amount ?? 0) > 0 ? (
          <AmountDisplay
            resource={SC}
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

      title: t('app.kuaizhizao.salesContract.contractAmount'),

      dataIndex: 'total_amount',

      render: (_, r) => (
        <AmountDisplay
          resource={SC}
          fieldName="total_amount"
          value={r.total_amount}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),

    },

    {

      title: t('app.kuaizhizao.salesContract.releasedAmount'),

      dataIndex: 'released_amount',

      render: (_, r) => (
        <AmountDisplay
          resource={SC}
          fieldName="amount"
          value={r.released_amount}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),

    },

    {

      title: t('app.kuaizhizao.salesContract.remainingAmount'),

      dataIndex: 'remaining_amount',

      render: (_, r) => (
        <AmountDisplay
          resource={SC}
          fieldName="amount"
          value={r.remaining_amount}
          prefix={resolveDocumentCurrencyInputPrefix(r.currency_code)}
        />
      ),

    },

    {

      title: t('app.kuaizhizao.salesContract.currency'),

      dataIndex: 'currency_code',

      render: (_, r) => (

        <DictionaryLabel dictionaryCode="CURRENCY" value={r.currency_code || 'CNY'} />

      ),

    },

    { title: salesCommonLabels.salesman, dataIndex: 'salesman_name' },

    { title: t('common.remark'), dataIndex: 'notes', span: 3 },

  ],
    [t, salesCommonLabels],
  );
  const alignedDetailBasicColumns = useMemo(
    () => alignDescriptionColumns(detailBasicColumns),
    [detailBasicColumns],
  );


  const detailLifecycle = useMemo(
    () => (detail ? getSalesContractLifecycle(detail as Record<string, unknown>, t) : null),
    [detail, t],
  );

  // 须在 isFormPage 提前 return 之前调用，否则列表↔新建/编辑切换会触发 React #300（hooks 数量不一致）
  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    alignedDetailBasicColumns,
    detail,
    'sales_contract',
  );

  const salesContractAttachments = documentAttachmentsFromRecord(detail);
  const salesContractAttLabel = t('app.uniDetail.sectionAttachments');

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
                onClick={leaveSalesContractFormPage}
              />
              <Typography.Title level={4} style={DOCUMENT_DETAIL_PAGE_TITLE_STYLE}>
                {isCreatePage
                  ? t('app.kuaizhizao.menu.sales-management.sales-contracts.new')
                  : t('app.kuaizhizao.menu.sales-management.sales-contracts.edit')}
              </Typography.Title>
            </Space>
            <DocumentFormPageHeaderActions
              onCancel={leaveSalesContractFormPage}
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
                onValuesChange={handleContractFormValuesChange}
                onFinish={(values) => {
                  const commit = commitAfterSaveRef.current;
                  commitAfterSaveRef.current = false;
                  return handleFormSubmit(values, { commit });
                }}
                onFinishFailed={({ errorFields }) => {
                  const first = errorFields?.[0];
                  const msg = first?.errors?.filter(Boolean)[0];
                  messageApi.error(msg || t('components.layoutTemplates.formModal.checkFormHint'));
                }}
                initialValues={isCreatePage ? { items: [{ ...defaultContractItem }], discount_amount: 0, price_type: DEFAULT_SALES_PRICE_TYPE, enter_line_items: true } : undefined}
              >
                {renderCreateForm()}
              </ProForm>
            </div>
        </DocumentFormPageLayout>
        {salesContractInitiatorModal}
        <UniMaterialBatchPicker
          open={materialPickerOpen}
          onCancel={() => setMaterialPickerOpen(false)}
          onConfirm={(selected) => {
            appendContractItemsFromMaterials(selected);
            setMaterialPickerOpen(false);
          }}
        />
        <Suspense fallback={null}>
          <LazyUniImport
            visible={importModalVisible}
            onCancel={() => setImportModalVisible(false)}
            onConfirm={handleItemImport}
            title={t('app.kuaizhizao.salesContract.importItemsTitle')}
            headers={contractImportHeaders}
            exampleRow={contractImportExampleRow}
            columnOptions={contractLineImportColumnOptions}
          />
        </Suspense>
      </>
    );
  }

  return (
    <>
      {salesContractAuditModal}
    <ListPageTemplate>

      <UniTable<SalesContract>

        actionRef={actionRef}

        rowKey={dataViewMode === 'detail' ? '_rowKey' : 'id'}

        permissionResource={SALES_CONTRACT_RESOURCE}

        columnPersistenceId={SALES_CONTRACT_LIST_PERSISTENCE_ID}

        columns={alignedListColumns}

        viewTypes={['table', 'detailTable', 'help']}

        defaultViewType={viewTypeState === 'help' ? 'table' : viewTypeState}

        helpViewConfig={buildDocumentListHelpViewConfig(DOCUMENT_LIST_HELP_KEYS.salesContract)}

        onViewTypeChange={(v) => {

          dataViewModeRef.current = resolveDetailTableViewMode(v as 'table' | 'detailTable' | 'help');

          setViewTypeState(v as 'table' | 'detailTable' | 'help');

          setTimeout(() => actionRef.current?.reload(), 0);

        }}

        detailTableColumns={detailTableColumns}

        showAdvancedSearch

        skipFuzzyPinyinClientFilter

        selectedRowKeys={selectedRowKeys}

        onRowSelectionChange={setSelectedRowKeys}

        enableRowSelection={viewTypeState !== 'detailTable'}

        headerTitle={t('app.kuaizhizao.salesContract.title')}

        showCreateButton={false}
        createButtonText={t('app.kuaizhizao.salesContract.create')}
        onCreate={handleCreate}
        toolBarRender={() => salesContractToolbarRenderItems}

        showDeleteButton={viewTypeState !== 'detailTable' && contractPerms.canDelete}
        deleteButtonText={t('common.delete')}
        onDelete={handleBatchDeleteDrafts}
        deleteConfirmTitle={(count) => t('app.kuaizhizao.salesContract.batchDeleteConfirm', { count })}
        toolBarActionsAfterDelete={[]}
        toolBarActionsAfterBatch={
          viewTypeState !== 'detailTable'
            ? [
                <UniBatchMenuButton
                  key="sales-contract-batch-actions"
                  selectedRowKeys={selectedRowKeys}
                  menuItems={salesContractToolbarBatchMenuItems}
                  buttonText={t('components.uniBatch.batchActions')}
                  appendAuditDetail={false}
                />,
              ]
            : []
        }
        rightToolBarActionsBeforeExport={
          contractPerms.canPrint
            ? [
                <UniCapabilityBatchButton
                  key="contract-batch-print"
                  selectedRowKeys={selectedRowKeys}
                  selectedRecords={selectedContractsForBatch}
                  capabilityKey="print"
                  permAllowed={contractPerms.canPrint}
                  batchAllowed={(recs, perm) => salesContractBatchPrintAllowed(recs, perm)}
                  singleOnly
                  onRun={async (id) => {
                    const latest = await salesContractApi.get(id, false);
                    if (!latest.capabilities?.print?.allowed) {
                      throw new Error(t('app.kuaizhizao.salesContract.printNotAllowed'));
                    }
                    await handlePrint(latest);
                  }}
                  notAllowedMessage={t('app.kuaizhizao.salesContract.printNotAllowed')}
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

        showExportButton={contractPerms.canExport}
        showImportButton={contractPerms.canCreate}
        onImport={handleListImport}
        importHeaders={contractListImportTemplate.importHeaders}
        importExampleRow={contractListImportTemplate.importExampleRow}
        importColumnOptions={contractListImportTemplate.importColumnOptions}
        importFieldMap={contractListImportTemplate.importHeaderMap}

        onExport={async (type, keys, pageData) => {
          try {
            let items = (type === 'currentPage' ? (pageData ?? []) : await fetchAllListItems((p) => salesContractApi.list(p)));
            if (type === 'currentPage' && pageData?.length) {
              items = pageData as SalesContract[];
            } else if (type === 'selected' && keys?.length) {
              items = items.filter((d) => d.id != null && keys.includes(d.id));
            }
            if (items.length === 0) {
              messageApi.warning(t('common.exportNoData'));
              return;
            }
            await downloadRecordsAsXlsx(
              items as Array<Record<string, unknown>>,
              `sales-contracts-${todaySiteDateString()}.xlsx`,
            );
            messageApi.success(t('app.kuaizhizao.salesContract.exportSuccess', { count: items.length }));
          } catch (error: any) {
            messageApi.error(error?.message || t('common.exportFailed'));
          }
        }}

        request={async (params, sort, _filter, searchFormValues) => {

          const res = await salesContractApi.list(
            resolveSalesContractListApiParams(params, sort, searchFormValues),
          );

          const contracts = res.items || [];
          // 行缓存唯一真源：onTableDataChange（prefetchNextPage 也会走本 request，禁止在此覆盖）
          if (dataViewModeRef.current === 'order') {
            return { data: contracts, success: true, total: res.total || 0 };
          }
          const flatRows = flattenDocumentDetailRows<SalesContract, SalesContractItem>({
            headers: contracts,
            getHeaderId: (h) => h.id,
            getItems: (h) => h.items,
            buildRowKey: (h, item, index) =>
              item?.id ? `sc-${h.id}-item-${item.id}` : `sc-${h.id}-idx-${index}`,
            mapItemRow: (h, item) => ({
              ...item,
              contract_id: h.id ?? 0,
              contract_code: h.contract_code,
              customer_name: h.customer_name,
              contract_date: h.contract_date,
              status: h.status,
              review_status: h.review_status,
              lifecycle: h.lifecycle,
            }),
            mapEmptyHeaderRow: (h) => ({
              contract_id: h.id ?? 0,
              contract_code: h.contract_code,
              customer_name: h.customer_name,
              material_id: 0,
              material_code: '-',
              material_name: '-',
              material_unit: '',
              contract_quantity: 0,
              unit_price: 0,
              total_amount: 0,
              status: h.status,
              review_status: h.review_status,
              contract_date: h.contract_date,
              lifecycle: h.lifecycle,
            }),
          }) as SalesContractItemRow[];
          return { data: flatRows, success: true, total: res.total || 0 };

        }}
        onTableDataChange={(rows) => {
          if (dataViewModeRef.current === 'order') {
            tableRowsRef.current = rows as SalesContract[];
          }
        }}

      />


      <DetailDrawerTemplate

        title={
          detail?.contract_code
            ? t('app.kuaizhizao.salesContract.detailWithCode', { code: detail.contract_code })
            : t('app.kuaizhizao.salesContract.detail')
        }

        open={detailOpen}

        onClose={() => {

          setDetailOpen(false);

          setDetail(null);

        }}

        size={DRAWER_CONFIG.HALF_WIDTH}

        loading={detailLoading}

        extra={

          detail ? (

            <Space size="small">

              {!detailCapabilityGates.createChange.disabled && (
                <Button icon={<FormOutlined />} onClick={openChangeDrawer}>{t('app.kuaizhizao.salesContract.contractChange')}</Button>
              )}

              {!detailCapabilityGates.close.disabled && (
                <Button icon={<StopOutlined />} onClick={() => setCloseModalOpen(true)}>{t('app.kuaizhizao.salesContract.closeContract')}</Button>
              )}
              {!detailCapabilityGates.update.disabled && (
                <Button icon={<EditOutlined />} onClick={() => handleEdit(detail)}>{t('common.edit')}</Button>
              )}
              {!detailCapabilityGates.delete.disabled && (
                <Button danger icon={<DeleteOutlined />} onClick={() => handleDeleteDraft(detail)}>{t('common.delete')}</Button>
              )}

              <UniWorkflowActions
                {...rowActionKind('skip')}
                record={detail}
                entityName={t('app.kuaizhizao.salesContract.entityName')}
                theme="default"
                auditNodeKey="sales_contract"
                resourcePrefix="kuaizhizao:sales-contract"
                unifiedAudit
                statusField="status"
                reviewStatusField="review_status"
                pendingStatuses={['待审核', 'pending_review', 'PENDING_REVIEW', '已发送', 'sent']}
                approvedStatuses={['已审核', '已确认', '审核通过', 'approved', 'APPROVED']}
                rejectedStatuses={['已驳回', 'rejected', 'REJECTED']}
                onSuccess={() => handleContractWorkflowSuccess(detail.id)}
              />

              {!detailCapabilityGates.print.disabled && (
                <Button icon={<PrinterOutlined />} onClick={() => void handlePrint(detail)}>{t('components.uniAction.print')}</Button>
              )}

            </Space>

          ) : null

        }

        basic={

          detail ? (

            <Descriptions

              column={3}

              size="small"

              items={timeconfigBasicItems}

            />

          ) : undefined

        }

        collaborationAuditRecord={detail}

        collaboration={
          detail && detailLifecycle?.mainStages?.length ? (
            <UniLifecycleStepper
              steps={detailLifecycle.mainStages}
              status={detailLifecycle.status}
              showLabels
              nextStepSuggestions={detailLifecycle.nextStepSuggestions}
              hideNextStepSuggestions
            />
          ) : undefined
        }

        supplementaryTitle={
          hasDocumentAttachments(salesContractAttachments)
            ? salesContractAttLabel
            : undefined
        }

        supplementary={appendDocumentAttachmentsToSupplementary(
          undefined,
          salesContractAttachments,
          salesContractAttLabel,
        )}

        lines={

          detail ? (

            <>

              {detail.items?.length ? (

                <Table

                  size="small"

                  rowKey="id"

                  pagination={false}

                  scroll={{ x: 'max-content' }}

                  dataSource={detail.items}

                  columns={[

                    { title: t('app.kuaizhizao.salesOrder.materialCode'), dataIndex: 'material_code', width: 120 },

                    { title: t('app.kuaizhizao.salesOrder.materialName'), dataIndex: 'material_name', ellipsis: true },

                    { title: t('app.kuaizhizao.salesOrder.spec', '规格'), dataIndex: 'material_spec', width: 100, ellipsis: true },

                    { title: t('app.master-data.materials.model', '型号'), dataIndex: 'material_model', width: 100, ellipsis: true },

                    ...buildPartnerMaterialLineColumns(t, 'customer', { readOnly: true, width: 110 }).map((col) => ({
                      title: col.title,
                      dataIndex: col.dataIndex as string,
                      width: col.width,
                      ellipsis: true,
                    })),

                    { title: t('app.kuaizhizao.salesContract.contractQuantity'), dataIndex: 'contract_quantity', width: 100, align: 'right' as const, render: formatQuantity },

                    buildDocumentLineAuxQuantityDetailColumn({ t, width: 120 }),

                    { title: t('app.kuaizhizao.salesContract.released'), dataIndex: 'released_quantity', width: 100, align: 'right' as const, render: formatQuantity },

                    {

                      title: t('app.kuaizhizao.salesContract.remaining'),

                      width: 100,
                      align: 'right' as const,

                      render: (_, r) => formatQuantity(remainingItemQty(r)),

                    },

                    { title: t('app.kuaizhizao.salesContract.unitPrice'), dataIndex: 'unit_price', width: 100, align: 'right' as const, render: (v) => formatCurrencyPrice(v) },

                    { title: t('app.kuaizhizao.salesContract.amount'), dataIndex: 'total_amount', width: 120, align: 'right' as const, render: (v) => formatCurrencyAmount(v) },

                  ]}

                />

              ) : null}

            </>

          ) : undefined

        }

        timeline={

          contractTracking.loading ? (

            <div style={{ textAlign: 'center', padding: 24 }}>

              <Spin />

            </div>

          ) : contractTracking.error ? (

            <Typography.Text type="danger">{contractTracking.error}</Typography.Text>

          ) : contractTracking.data ? (

            <DocumentTrackingTimelineBody data={contractTracking.data} />

          ) : (

            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('app.kuaizhizao.salesContract.noOperationRecords')} />

          )

        }

      
        traceDocument={
          detail?.id != null
            ? {
                documentType: 'sales_contract',
                documentId: detail.id,
                selfDocumentId: detail.id
              }
            : undefined
        }
      />


      <Drawer

        title={
          detail?.contract_code
            ? t('app.kuaizhizao.salesContract.changeTitleWithCode', { code: detail.contract_code })
            : t('app.kuaizhizao.salesContract.changeTitle')
        }

        open={changeDrawerOpen}

        onClose={() => setChangeDrawerOpen(false)}

        size={640}

        destroyOnHidden

      >

        <ProForm

          formRef={changeFormRef}

          layout="vertical"

          submitter={{

            searchConfig: { submitText: t('app.kuaizhizao.salesContract.createChange') },

            submitButtonProps: { loading: changeSubmitting },

          }}

          onFinish={handleCreateChange}

        >

          <ProFormSelect

            name="change_type"

            label={t('app.kuaizhizao.salesContract.changeType')}

            options={[

              { label: t('app.kuaizhizao.salesContract.changeTypeAmendment'), value: 'amendment' },

              { label: t('app.kuaizhizao.salesContract.changeTypeAmount'), value: 'amount_change' },

              { label: t('app.kuaizhizao.salesContract.changeTypeExtension'), value: 'extension' },

            ]}

            rules={[{ required: true }]}

          />

          <ProForm.Item name="delta_amount" label={t('app.kuaizhizao.salesContract.deltaAmount')} initialValue={0}>
            <InputNumber style={{ width: '100%' }} precision={amountDecimals} />
          </ProForm.Item>

          <ProFormDatePicker name="new_valid_to" label={t('app.kuaizhizao.salesContract.newValidTo')} fieldProps={buildFutureDateShortcutFieldProps({ getForm: () => formRef.current, fieldName: 'new_valid_to', baseFieldName: 'contract_date', t })} />

          <ProFormTextArea name="reason" label={t('app.kuaizhizao.salesContract.changeReason')} fieldProps={{ rows: 3 }} />

        </ProForm>

        <Typography.Title level={5} style={{ marginTop: 24 }}>{t('app.kuaizhizao.salesContract.changeRecords')}</Typography.Title>

        <Table

          size="small"

          rowKey="id"

          loading={changesLoading}

          pagination={false}

          dataSource={changes}

          columns={[

            { title: t('app.kuaizhizao.salesContract.changeCode'), dataIndex: 'change_code', width: 140 },

            { title: t('app.kuaizhizao.salesContract.changeTypeCol'), dataIndex: 'change_type', width: 100, render: (v) => changeTypeLabels[v as keyof typeof changeTypeLabels] ?? v },

            { title: t('app.kuaizhizao.salesContract.deltaAmount'), dataIndex: 'delta_amount', render: (v) => formatCurrencyAmount(v ?? 0) },

            { title: t('common.status'), dataIndex: 'status', width: 90, render: (v) => renderContractStatus(v) },

            {

              title: t('common.actions'),

              width: 160,

              render: (_, r) => (

                <Space size={0}>

                  {r.status === '草稿' ? (

                    <Button type="link" size="small" onClick={() => handleChangeAction(r.id, 'submit')}>{t('common.submit')}</Button>

                  ) : null}

                  {r.status === '待审核' ? (

                    <>

                      <Button type="link" size="small" onClick={() => handleChangeAction(r.id, 'approve')}>{t('app.kuaizhizao.salesContract.approve')}</Button>

                      <Button type="link" size="small" danger onClick={() => handleChangeAction(r.id, 'reject')}>{t('app.kuaizhizao.salesContract.reject')}</Button>

                    </>

                  ) : null}

                </Space>

              ),

            },

          ]}

        />

      </Drawer>


      <Modal
        title={t('app.kuaizhizao.salesOrder.pushPreviewTitle')}
        open={pushPreviewOpen}
        width={1100}
        onCancel={resetPushPreviewModal}
        okText={t('app.kuaizhizao.salesOrder.confirmPush')}
        cancelText={t('common.cancel')}
        confirmLoading={pushPreviewConfirming}
        onOk={handlePushPreviewConfirm}
        okButtonProps={{
          disabled:
            pushPreviewLoading ||
            !pushPreviewData ||
            (!!pushPreviewData?.has_blocking_issues && !!pushPreviewData?.blocking_reason),
        }}
        destroyOnHidden
      >
        {pushPreviewLoading ? (
          <div
            style={{
              minHeight: 120,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
            }}
          >
            <Spin />
            <div style={{ color: 'var(--ant-color-primary)' }}>
              {t('app.kuaizhizao.salesOrder.loadingPreview')}
            </div>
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
                  salesContractCapabilityReasonMessage(pushPreviewData.blocking_reason, t) ||
                  t('app.kuaizhizao.salesContract.pushOrderStatusRequired')
                }
              />
            ) : null}
            {pushPreviewData.items?.length > 0 ? (
              <Table
                size="small"
                dataSource={pushPreviewData.items}
                rowKey={(row) => String(row.item_id)}
                pagination={false}
                scroll={{ x: 1040 }}
                columns={[
                  {
                    title: t('common.select'),
                    width: 64,
                    render: (_: unknown, row) => {
                      const itemId = Number(row.item_id);
                      const maxQty = Number(row.max_push_quantity ?? 0);
                      const disabled =
                        !Number.isFinite(maxQty) ||
                        maxQty <= 0 ||
                        (!!pushPreviewData.has_blocking_issues && !!pushPreviewData.blocking_reason);
                      return (
                        <Switch
                          size="small"
                          disabled={disabled}
                          checked={pushSelectedItemIds.includes(itemId)}
                          onChange={(checked) => {
                            setPushSelectedItemIds((prev) =>
                              checked
                                ? Array.from(new Set([...prev, itemId]))
                                : prev.filter((id) => id !== itemId),
                            );
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.materialCode'),
                    dataIndex: 'material_code',
                    width: 120,
                    ellipsis: true,
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.materialName'),
                    dataIndex: 'material_name',
                    width: 140,
                    ellipsis: true,
                  },
                  {
                    title: t('app.kuaizhizao.salesContract.contractQuantity'),
                    dataIndex: 'quantity',
                    width: 88,
                    align: 'right',
                    render: formatQuantity,
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushedQty'),
                    dataIndex: 'pushed_quantity',
                    width: 88,
                    align: 'right',
                    render: formatQuantity,
                  },
                  {
                    title: t('app.kuaizhizao.salesOrder.colPushableQty'),
                    dataIndex: 'max_push_quantity',
                    width: 88,
                    align: 'right',
                    render: formatQuantity,
                  },
                  {
                    title: t('app.kuaizhizao.salesContract.thisRelease'),
                    width: 120,
                    render: (_: unknown, row) => {
                      const itemId = Number(row.item_id);
                      const maxQty = Number(row.max_push_quantity ?? 0);
                      const selected = pushSelectedItemIds.includes(itemId);
                      return (
                        <InputNumber
                          min={0.0001}
                          max={maxQty > 0 ? maxQty : undefined}
                          value={pushQuantities[itemId]}
                          disabled={!selected || maxQty <= 0}
                          size="small"
                          style={{ width: '100%' }}
                          onChange={(v) => {
                            setPushQuantities((prev) => ({
                              ...prev,
                              [itemId]: Number(v) || 0,
                            }));
                          }}
                        />
                      );
                    },
                  },
                  {
                    title: t('common.unit'),
                    dataIndex: 'material_unit',
                    width: 60,
                  },
                ]}
              />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('app.kuaizhizao.salesContract.pushPreviewNoLines')}
              />
            )}
            {pushPreviewData.tip ? (
              <p
                style={{
                  marginTop: 12,
                  marginBottom: 0,
                  color: 'var(--ant-color-text-secondary)',
                  fontSize: 12,
                }}
              >
                {pushPreviewData.tip}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>


      <Modal

        title={t('app.kuaizhizao.salesContract.closeContract')}

        open={closeModalOpen}

        okText={t('app.kuaizhizao.salesContract.confirmClose')}

        onOk={handleCloseContract}

        onCancel={() => {

          setCloseModalOpen(false);

          setCloseReason('');

        }}

        destroyOnHidden

      >

        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>

          {t('app.kuaizhizao.salesContract.contractLabel', { code: detail?.contract_code ?? detail?.id ?? '-' })}

        </Typography.Paragraph>

        <Input.TextArea

          rows={3}

          value={closeReason}

          onChange={(e) => setCloseReason(e.target.value)}

          placeholder={t('app.kuaizhizao.salesContract.closeReasonPlaceholder')}

          maxLength={500}

          showCount

        />

      </Modal>


      {PrintModal}


      <UniMaterialBatchPicker

        open={materialPickerOpen}

        onCancel={() => setMaterialPickerOpen(false)}

        onConfirm={(selected) => {

          appendContractItemsFromMaterials(selected);

          setMaterialPickerOpen(false);

        }}

      />

    </ListPageTemplate>
    </>
  );

};


export default SalesContractsPage;


