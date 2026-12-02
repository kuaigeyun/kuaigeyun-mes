/**
 * 客户/供应商价格本（共用列表页）
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rowActionKind } from '../../../../../components/uni-action';
import { useTranslation } from 'react-i18next';
import { ActionType, ProColumns, ProDescriptionsItemProps } from '@ant-design/pro-components';
import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Typography,
  Row,
  Col,
} from 'antd';
import {
  CheckCircleOutlined,
  FileAddOutlined,
  PlusOutlined,
  StopOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { UniTable } from '../../../../../components/uni-table';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { useResourcePermissions } from '../../../../../hooks/useResourcePermissions';
import { UniBatchMenuButton } from '../../../../../components/uni-batch';
import { ListPageTemplate } from '../../../../../components/layout-templates';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { buildDetailDrawerEditExtra } from '../../../../kuaizhizao/pages/equipment-management/shared/equipmentMasterDataDetail';
import { MasterDataDetailDrawer } from '../../shared/masterDataDetailDrawer';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { CustomerSelectDropdown } from '../../../components/CustomerSelectDropdown';
import { SupplierSelectDropdown } from '../../../components/SupplierSelectDropdown';
import { fetchAllListItems } from '../../../../../utils/fetchAllListPages';
import { PartnerPriceVariantPricesEditor } from '../../../components/PartnerPriceVariantPricesEditor';
import { PartnerPriceVariantPricesTable } from '../../../components/PartnerPriceVariantPricesTable';
import {
  normalizeTierPricesForSubmit,
  PartnerPriceTierLinesEditor,
} from '../../../components/PartnerPriceTierLinesEditor';
import { createPartnerPriceBookApi } from '../../../services/partner-price-book';
import { materialApi } from '../../../services/material';
import { customerApi, supplierApi, unwrapSupplyPagedList } from '../../../services/supply-chain';
import type {
  PartnerPriceBook,
  PartnerPriceBookCreate,
  PartnerPriceBookType,
  PartnerPriceVariantLine,
} from '../../../types/partner-price-book';
import type { Material } from '../../../types/material';
import { useMaterialUnitOptions } from '../../../hooks/useMaterialUnitOptions';
import PriceTypeSwitch, { type PriceTypeValue } from '../../../../../components/price-type-switch/PriceTypeSwitch';
import {
  convertUnitPriceByPriceType,
  getMaterialDefaultTaxRate,
  resolveMaterialForPricing,
} from '../../../utils/resolve-partner-material-price';
import { formatDateTime, formatPrice } from '../../../../../utils/format';
import { alignProColumns } from '../../../../kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import {
  renderMasterActiveTag,
  renderMasterTypeMarker,
} from '../../../utils/masterListPresentation';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../../../utils/uniTableLayoutColumns';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import {
  buildMasterCrudActiveValueEnum,
  MASTER_CRUD_PINNED_ACTIVE_FIELD,
  masterCrudCreatedUpdatedColumns,
  GLOBAL_DOC_LIST_FIELD_RANK,
  partnerPriceBookPartnerSearchColumn,
  resolvePartnerPriceBookListParams,
} from '../../../utils/supplyChainListCore';
import { PartnerPriceBookBatchRegisterModal } from './PartnerPriceBookBatchRegisterModal';
import {
  buildPartnerPriceBookImportTemplate,
  commitPartnerPriceBookImport,
} from '../../../utils/partnerPriceBookImport';
import type { UniImportCommitContext } from '../../../../../components/uni-import';

function getMaterialAllowedUnits(material?: Material | null): string[] {
  if (!material) return [];
  const baseUnit = material.baseUnit ?? (material as { base_unit?: string }).base_unit ?? '';
  const auxiliaryUnits = material.units?.units?.map((u) => u.unit).filter(Boolean) ?? [];
  if (!baseUnit) return auxiliaryUnits;
  return [baseUnit, ...auxiliaryUnits.filter((u) => u !== baseUnit)];
}

function normalizeVariantPricesForSubmit(rows: unknown): PartnerPriceVariantLine[] | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const result: PartnerPriceVariantLine[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const attrsRaw = (row as { variantAttributes?: Record<string, unknown> }).variantAttributes ?? {};
    const variantAttributes = Object.fromEntries(
      Object.entries(attrsRaw).filter(
        ([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0),
      ),
    );
    const unitPrice = Number((row as { unitPrice?: number }).unitPrice);
    if (Object.keys(variantAttributes).length === 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      continue;
    }
    result.push({ variantAttributes, unitPrice });
  }
  return result.length > 0 ? result : undefined;
}

function applyPriceBookPriceTypeChange(
  form: ReturnType<typeof Form.useForm>[0],
  checked: boolean,
) {
  const nextType: PriceTypeValue = checked ? 'tax_inclusive' : 'tax_exclusive';
  const fromType: PriceTypeValue = checked ? 'tax_exclusive' : 'tax_inclusive';
  const taxR = Number(form.getFieldValue('taxRate')) || 0;
  const unitPrice = Number(form.getFieldValue('unitPrice')) || 0;
  if (unitPrice > 0) {
    form.setFieldValue('unitPrice', convertUnitPriceByPriceType(unitPrice, taxR, fromType, nextType));
  }
  const variantPrices = form.getFieldValue('variantPrices') as
    | Array<{ unitPrice?: number; variantAttributes?: Record<string, unknown>; _rowMode?: string }>
    | undefined;
  if (Array.isArray(variantPrices) && variantPrices.length > 0) {
    form.setFieldValue(
      'variantPrices',
      variantPrices.map((row) => {
        const up = Number(row?.unitPrice);
        if (!Number.isFinite(up) || up <= 0) return row;
        return { ...row, unitPrice: convertUnitPriceByPriceType(up, taxR, fromType, nextType) };
      }),
    );
  }
  form.setFieldValue('priceType', nextType);
}

export interface PartnerPriceBooksPageProps {
  partnerType: PartnerPriceBookType;
}

const PartnerPriceBooksPage: React.FC<PartnerPriceBooksPageProps> = ({ partnerType }) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const lastListParamsRef = useRef<Record<string, string | number | boolean | undefined>>({});
  const priceBookApi = useMemo(() => createPartnerPriceBookApi(partnerType), [partnerType]);
  const isCustomer = partnerType === 'customer';
  const pagePermissionResource = isCustomer
    ? 'master-data:supply-chain:customer-price-book'
    : 'master-data:supply-chain:supplier-price-book';
  const { canCreate } = useResourcePermissions(pagePermissionResource);
  const [batchRegisterOpen, setBatchRegisterOpen] = useState(false);
  const [quickPartnerId, setQuickPartnerId] = useState<number | undefined>(undefined);
  const quickPartnerIdRef = useRef<number | undefined>(undefined);

  const priceBookActiveValueEnum = useMemo(
    () => buildMasterCrudActiveValueEnum(t, 'common.enabled', 'common.disabled'),
    [t],
  );

  const [drawerVisible, setDrawerVisible] = useState(false);
  const [detail, setDetail] = useState<PartnerPriceBook | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryUuidRef = useRef<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [editUuid, setEditUuid] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();
  const [aliasPreview, setAliasPreview] = useState<{ code?: string; name?: string }>({});
  const [aliasLocked, setAliasLocked] = useState(false);
  const [partnerOptions, setPartnerOptions] = useState<{ label: string; value: number }[]>([]);
  /** 列表筛选专用：仅价格本中已有数据的客户/供应商 */
  const [partnerFilterOptions, setPartnerFilterOptions] = useState<{ label: string; value: number }[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const { options: unitOptions, isLoading: unitOptionsLoading } = useMaterialUnitOptions();
  const [materialAllowedUnits, setMaterialAllowedUnits] = useState<string[]>([]);
  const watchedUnit = Form.useWatch('unit', form);

  const unitSelectOptions = useMemo(() => {
    const filtered =
      materialAllowedUnits.length > 0
        ? unitOptions.filter((opt) => materialAllowedUnits.includes(opt.value))
        : unitOptions;
    if (watchedUnit && !filtered.some((opt) => opt.value === watchedUnit)) {
      const label = unitOptions.find((opt) => opt.value === watchedUnit)?.label ?? watchedUnit;
      return [...filtered, { value: watchedUnit, label }];
    }
    return filtered;
  }, [materialAllowedUnits, unitOptions, watchedUnit]);

  const loadPartnerFilterOptions = useCallback(async () => {
    try {
      const res = await priceBookApi.listPartnersWithData();
      const opts = (res.data ?? []).map((p) => ({
        label: [p.code, p.name].filter(Boolean).join(' - ') || String(p.id),
        value: p.id,
      }));
      setPartnerFilterOptions(opts);
      const selected = quickPartnerIdRef.current;
      if (selected != null && !opts.some((o) => o.value === selected)) {
        quickPartnerIdRef.current = undefined;
        setQuickPartnerId(undefined);
      }
    } catch {
      setPartnerFilterOptions([]);
    }
  }, [priceBookApi]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const partners = await fetchAllListItems((p) =>
          isCustomer
            ? customerApi.list({ ...p, isActive: true })
            : supplierApi.list({ ...p, isActive: true }),
        );
        if (cancelled) return;
        setPartnerOptions(
          partners.map((p) => ({
            label: `${p.code} - ${p.name}`,
            value: p.id,
          })),
        );
      } catch {
        if (!cancelled) setPartnerOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  useEffect(() => {
    quickPartnerIdRef.current = undefined;
    setQuickPartnerId(undefined);
    void loadPartnerFilterOptions();
  }, [partnerType, loadPartnerFilterOptions]);

  const partnerNameLabel = isCustomer
    ? t('field.customer.name', '客户名称')
    : t('field.supplier.name', '供应商名称');

  const handleQuickPartnerChange = useCallback((value: number | undefined) => {
    quickPartnerIdRef.current = value;
    setQuickPartnerId(value);
    actionRef.current?.reloadAndRest?.() ?? actionRef.current?.reload();
  }, []);

  const reloadListAfterMutation = useCallback(async () => {
    await loadPartnerFilterOptions();
    actionRef.current?.reload();
  }, [loadPartnerFilterOptions]);

  const pageTitle = isCustomer
    ? t('app.master-data.menu.supply-chain.customer-price-books', '客户价格本')
    : t('app.master-data.menu.supply-chain.supplier-price-books', '供应商价格本');

  const priceBookImportTemplate = useMemo(
    () => buildPartnerPriceBookImportTemplate(t, partnerType),
    [t, partnerType],
  );

  const handleImport = useCallback(
    async (data: unknown[][], context?: UniImportCommitContext) => {
      try {
        const [partners, materials] = await Promise.all([
          fetchAllListItems((p) =>
            isCustomer
              ? customerApi.list({ ...p, limit: 500, isActive: true })
              : supplierApi.list({ ...p, limit: 500, isActive: true }),
          ),
          fetchAllListItems((p) => materialApi.list({ ...p, limit: 500, mastersOnly: true })),
        ]);
        const res = await commitPartnerPriceBookImport(partnerType, data, {
          t,
          importHeaderMap: priceBookImportTemplate.importHeaderMap,
          partners,
          materials,
          context,
        });
        if (res.errors.length > 0) {
          messageApi.error(res.errors.slice(0, 5).join('\n'));
          if (res.errors.length > 5) {
            messageApi.warning(
              t('app.master-data.priceBook.import.moreErrors', { count: res.errors.length - 5 }),
            );
          }
          if (res.created + res.updated + res.skipped === 0) return;
        }
        if (res.created + res.updated + res.skipped > 0) {
          messageApi.success(
            t('app.master-data.priceBook.import.resultSummary', {
              created: res.created,
              updated: res.updated,
              skipped: res.skipped,
            }),
          );
          await reloadListAfterMutation();
        }
      } catch (error: unknown) {
        messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
      }
    },
    [isCustomer, messageApi, partnerType, priceBookImportTemplate.importHeaderMap, reloadListAfterMutation, t],
  );

  const handleCreate = () => {
    setEditUuid(null);
    form.resetFields();
    form.setFieldsValue({
      isActive: true,
      syncPartnerAlias: true,
      variantPrices: [],
      tierPrices: [],
      tierPricesEnabled: false,
      priceType: 'tax_inclusive',
      _masterMaterialUuid: undefined,
      materialSpecification: undefined,
      materialModel: undefined,
    });
    setAliasPreview({});
    setAliasLocked(false);
    setMaterialAllowedUnits([]);
    setModalVisible(true);
  };

  useNewShortcut(handleCreate);

  const handleEdit = async (record: PartnerPriceBook) => {
    setEditUuid(record.uuid);
    form.setFieldsValue({
      partnerId: record.partnerId,
      materialId: record.materialId,
      unitPrice: record.unitPrice != null ? Number(record.unitPrice) : undefined,
      priceType: record.priceType === 'tax_exclusive' ? 'tax_exclusive' : 'tax_inclusive',
      variantPrices: (record.variantPrices ?? []).map((line) => ({
        unitPrice: Number(line.unitPrice),
        variantAttributes: { ...line.variantAttributes },
        _rowMode: 'sku' as const,
      })),
      tierPrices: (record.tierPrices ?? []).map((line) => ({
        minQuantity: Number(line.minQuantity),
        maxQuantity: line.maxQuantity != null ? Number(line.maxQuantity) : undefined,
        unitPrice: Number(line.unitPrice),
      })),
      tierPricesEnabled: (record.tierPrices?.length ?? 0) > 0,
      taxRate: record.taxRate != null ? Number(record.taxRate) : undefined,
      unit: record.unit,
      currencyCode: record.currencyCode,
      effectiveFrom: record.effectiveFrom ? dayjs(record.effectiveFrom) : undefined,
      effectiveTo: record.effectiveTo ? dayjs(record.effectiveTo) : undefined,
      remark: record.remark,
      isActive: record.isActive,
      materialSpecification: record.materialSpec?.trim() || undefined,
      materialModel: record.materialModel?.trim() || undefined,
    });
    setAliasPreview({
      code: record.partnerMaterialCode,
      name: record.partnerMaterialName,
    });
    setAliasLocked(Boolean(record.partnerMaterialCode));
    form.setFieldsValue({
      partnerMaterialCode: record.partnerMaterialCode,
      partnerMaterialName: record.partnerMaterialName,
      syncPartnerAlias: !record.partnerMaterialCode,
    });
    if (record.materialCode) {
      try {
        const mRes = await materialApi.list({ code: record.materialCode, mastersOnly: true, limit: 1 });
        const master = mRes.items?.[0];
        if (master?.uuid) {
          form.setFieldValue('_masterMaterialUuid', master.uuid);
        }
        const spec = String(master?.specification ?? record.materialSpec ?? '').trim();
        const model = String(master?.model ?? record.materialModel ?? '').trim();
        if (spec) {
          form.setFieldValue('materialSpecification', spec);
        }
        if (model) {
          form.setFieldValue('materialModel', model);
        }
        setMaterialAllowedUnits(getMaterialAllowedUnits(master));
      } catch {
        setMaterialAllowedUnits([]);
        /* 编辑时无法解析主物料 UUID 时仍可手工维护单价行 */
      }
    } else {
      setMaterialAllowedUnits([]);
    }
    setModalVisible(true);
  };

  const refreshAliasPreview = async (partnerId?: number, materialId?: number) => {
    if (!partnerId || !materialId) {
      setAliasPreview({});
      setAliasLocked(false);
      form.setFieldsValue({
        partnerMaterialCode: undefined,
        partnerMaterialName: undefined,
        syncPartnerAlias: true,
        materialSpecification: undefined,
        materialModel: undefined,
      });
      return;
    }
    try {
      const res = await priceBookApi.resolve({ partnerId, materialId });
      const hasCode = Boolean(res.partnerMaterialCode);
      setAliasPreview({
        code: res.partnerMaterialCode,
        name: res.partnerMaterialName,
      });
      setAliasLocked(hasCode);
      form.setFieldsValue({
        partnerMaterialCode: res.partnerMaterialCode,
        partnerMaterialName: res.partnerMaterialName,
        syncPartnerAlias: !hasCode,
      });
    } catch {
      setAliasPreview({});
      setAliasLocked(false);
      form.setFieldsValue({ partnerMaterialCode: undefined, partnerMaterialName: undefined, syncPartnerAlias: true });
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const variantPrices = normalizeVariantPricesForSubmit(values.variantPrices);
      const tierPricesEnabled = values.tierPricesEnabled === true;
      // 关闭阶梯时显式传空数组，清掉库内阶梯，避免单据仍按旧档取价
      const tierPrices = tierPricesEnabled
        ? normalizeTierPricesForSubmit(values.tierPrices)
        : [];
      if ((!values.unitPrice || values.unitPrice <= 0) && !variantPrices?.length && !tierPrices?.length) {
        messageApi.warning(t('app.master-data.priceBook.priceRequired'));
        return;
      }
      const payload: PartnerPriceBookCreate = {
        partnerId: values.partnerId,
        materialId: values.materialId,
        unitPrice: values.unitPrice > 0 ? values.unitPrice : undefined,
        priceType: values.priceType === 'tax_exclusive' ? 'tax_exclusive' : 'tax_inclusive',
        variantPrices,
        tierPrices,
        taxRate: values.taxRate,
        unit: values.unit,
        currencyCode: values.currencyCode,
        // 不填/清空须显式 null，更新时才能清库内日期；空=一直生效
        effectiveFrom: values.effectiveFrom
          ? formatDateTime(values.effectiveFrom, 'YYYY-MM-DD')
          : null,
        effectiveTo: values.effectiveTo
          ? formatDateTime(values.effectiveTo, 'YYYY-MM-DD')
          : null,
        remark: values.remark,
        isActive: values.isActive ?? true,
      };
      if (!aliasLocked) {
        payload.partnerMaterialCode = values.partnerMaterialCode?.trim() || undefined;
        payload.partnerMaterialName = values.partnerMaterialName?.trim() || undefined;
        payload.syncPartnerAlias = values.syncPartnerAlias ?? true;
      }
      if (editUuid) {
        await priceBookApi.update(editUuid, payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await priceBookApi.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      setModalVisible(false);
      await reloadListAfterMutation();
    } catch (error: any) {
      if (error?.errorFields) return;
      messageApi.error(error?.message || t('common.operationFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (record: PartnerPriceBook) => {
    try {
      await priceBookApi.delete(record.uuid);
      messageApi.success(t('common.deleteSuccess'));
      await reloadListAfterMutation();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.deleteFailed'));
    }
  };

  const handleBatchDelete = async (keys: React.Key[]) => {
    try {
      const results = await Promise.allSettled(keys.map((key) => priceBookApi.delete(String(key))));
      const successCount = results.filter((item) => item.status === 'fulfilled').length;
      const failedCount = keys.length - successCount;
      if (successCount > 0) {
    messageApi.success(t('common.batchDeleteSuccess', { count: successCount }));
      }
      if (failedCount > 0) {
        messageApi.warning(
          t('common.batchDeletePartial', {
            success: successCount,
            failed: failedCount,
          }),
        );
      }
      setSelectedRowKeys([]);
      await reloadListAfterMutation();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.batchDeleteFailed'));
    }
  };

  const handleBatchSetActive = async (keys: React.Key[], isActive: boolean) => {
    try {
      const results = await Promise.allSettled(
        keys.map((key) => priceBookApi.update(String(key), { isActive })),
      );
      const successCount = results.filter((item) => item.status === 'fulfilled').length;
      const failedCount = keys.length - successCount;
      if (successCount > 0) {
        messageApi.success(
          isActive
            ? t('app.master-data.priceBook.batchEnableSuccess', {
                count: successCount,
                defaultValue: '已启用 {{count}} 条价格本',
              })
            : t('app.master-data.priceBook.batchDisableSuccess', {
                count: successCount,
                defaultValue: '已停用 {{count}} 条价格本',
              }),
        );
      }
      if (failedCount > 0) {
        messageApi.warning(
          t('common.batchUpdatePartial', {
            success: successCount,
            failed: failedCount,
            defaultValue: '已成功 {{success}} 条，失败 {{failed}} 条',
          }),
        );
      }
      setSelectedRowKeys([]);
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('common.operationFailed'));
    }
  };

  const loadDetail = async (uuid: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const data = await priceBookApi.get(uuid);
      setDetail(data);
    } catch (error) {
      setDetail(null);
      setDetailError(getApiErrorMessage(error, t('common.loadFailed')));
    } finally {
      setDetailLoading(false);
    }
  };

  const openDetail = (record: PartnerPriceBook) => {
    detailRetryUuidRef.current = record.uuid;
    setDrawerVisible(true);
    setDetail(null);
    setDetailError(null);
    void loadDetail(record.uuid);
  };

  const detailColumns: ProDescriptionsItemProps<PartnerPriceBook>[] = useMemo(
    () => [
      {
        title: isCustomer ? t('field.customer.code', '客户') : t('field.supplier.code', '供应商'),
        dataIndex: 'partnerName',
        key: 'name',
        render: (_, r) => `${r.partnerCode ?? ''} - ${r.partnerName ?? ''}`.trim() || '—',
      },
      {
        title: t('app.master-data.materialForm.mainCode', '物料'),
        dataIndex: 'materialCode',
        key: 'materialCode',
        render: (_, r) => `${r.materialCode ?? ''} - ${r.materialName ?? ''}`.trim() || '—',
      },
      {
        title: t('app.kuaizhizao.salesOrder.spec', '规格'),
        dataIndex: 'materialSpec',
        render: (_, r) => r.materialSpec?.trim() || '—',
      },
      {
        title: t('app.master-data.materials.model', '型号'),
        dataIndex: 'materialModel',
        render: (_, r) => r.materialModel?.trim() || '—',
      },
      { title: isCustomer ? t('app.master-data.priceBook.customerMaterialCode') : t('app.master-data.priceBook.supplierMaterialCode'), dataIndex: 'partnerMaterialCode' },
      { title: isCustomer ? t('app.master-data.priceBook.customerMaterialName') : t('app.master-data.priceBook.supplierMaterialName'), dataIndex: 'partnerMaterialName' },
      { title: t('app.master-data.priceBook.standardUnitPrice', '标准价'), dataIndex: 'unitPrice' },
      {
        title: t('app.kuaizhizao.salesOrder.priceType', '价类'),
        dataIndex: 'priceType',
        render: (_, r) =>
          r?.priceType === 'tax_exclusive'
            ? t('app.kuaizhizao.salesOrder.taxExclusive')
            : t('app.kuaizhizao.salesOrder.taxInclusive'),
      },
      { title: t('app.master-data.defaults.defaultTaxRate', '税率'), dataIndex: 'taxRate' },
      { title: t('app.master-data.materialForm.baseUnit', '单位'), dataIndex: 'unit' },
      {
        title: t('app.master-data.priceBook.effectiveFrom', '生效起始'),
        dataIndex: 'effectiveFrom',
        render: (_, r) =>
          r?.effectiveFrom
            ? r.effectiveFrom
            : t('app.master-data.priceBook.effectiveOpenEnded', '一直生效'),
      },
      {
        title: t('app.master-data.priceBook.effectiveTo', '生效截止'),
        dataIndex: 'effectiveTo',
        render: (_, r) =>
          r?.effectiveTo
            ? r.effectiveTo
            : t('app.master-data.priceBook.effectiveOpenEnded', '一直生效'),
      },
      { title: t('common.remark', '备注'), dataIndex: 'remark' },
      {
        title: t('common.enabled', '状态'),
        dataIndex: 'isActive',
        render: (_, r) => renderMasterActiveTag(t, r?.isActive, 'common.enabled', 'common.disabled'),
      },
    ],
    [isCustomer, t],
  );

  const columns: ProColumns<PartnerPriceBook>[] = useMemo(
    () => [
      partnerPriceBookPartnerSearchColumn(partnerNameLabel, partnerFilterOptions),
      {
        title: isCustomer
          ? t('field.customer.code', '客户编号')
          : t('field.supplier.code', '供应商编号'),
        dataIndex: 'partnerCode',
        key: 'partnerCode',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        ellipsis: true,
        copyable: true,
      },
      {
        title: isCustomer
          ? t('field.customer.name', '客户名称')
          : t('field.supplier.name', '供应商名称'),
        dataIndex: 'partnerName',
        key: 'partnerName',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        ellipsis: true,
      },
      {
        title: t('app.master-data.materialForm.mainCode', '物料主编号'),
        dataIndex: 'materialCode',
        key: 'price_book_material_code',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        ellipsis: true,
        copyable: true,
      },
      {
        title: t('app.master-data.materials.materialName'),
        dataIndex: 'materialName',
        key: 'price_book_material_name',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        ellipsis: true,
      },
      {
        title: t('app.kuaizhizao.salesOrder.spec', '规格'),
        dataIndex: 'materialSpec',
        key: 'price_book_material_spec',
        width: 100,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        ellipsis: true,
        render: (_, r) => r.materialSpec?.trim() || '—',
      },
      {
        title: t('app.master-data.materials.model', '型号'),
        dataIndex: 'materialModel',
        key: 'price_book_material_model',
        width: 100,
        minWidth: 88,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        ellipsis: true,
        render: (_, r) => r.materialModel?.trim() || '—',
      },
      {
        title: isCustomer
          ? t('app.master-data.priceBook.customerMaterialCode')
          : t('app.master-data.priceBook.supplierMaterialCode'),
        dataIndex: 'partnerMaterialCode',
        key: 'partnerMaterialCode',
        width: 120,
        minWidth: 120,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
      },
      {
        // 伙伴品名长短不一：唯一 RemainderFlex（稀疏不叠）
        title: isCustomer
          ? t('app.master-data.priceBook.customerMaterialName')
          : t('app.master-data.priceBook.supplierMaterialName'),
        dataIndex: 'partnerMaterialName',
        key: 'partnerMaterialName',
        minWidth: 140,
        uniTableRemainderFlex: true,
        uniTablePrimaryFlex: true,
        resizable: false,
        ellipsis: true,
      },
      {
        title: t('app.master-data.priceBook.standardUnitPrice', '标准价'),
        dataIndex: 'unitPrice',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'right',
        hideInSearch: true,
        sorter: true,
        render: (_, r) => (r.unitPrice != null ? formatPrice(r.unitPrice) : '—'),
      },
      {
        // 长表头「属性 SKU 单价」+「N 条 SKU 价」徽章：勿标 MarkerBadge（会强制 ~80）
        title: t('app.master-data.priceBook.variantPricesSection'),
        dataIndex: 'variantPrices',
        width: 160,
        minWidth: 160,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'center',
        search: false,
        render: (_, r) =>
          r.variantPrices?.length
            ? renderMasterTypeMarker(
                t('app.master-data.priceBook.variantPriceCount', { count: r.variantPrices.length }),
                'purple',
              )
            : '—',
      },
      {
        title: t('app.master-data.priceBook.effectiveFrom', '生效起始'),
        dataIndex: 'effectiveFrom',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) =>
          r?.effectiveFrom
            ? r.effectiveFrom
            : t('app.master-data.priceBook.effectiveOpenEnded', '一直生效'),
      },
      {
        title: t('app.master-data.priceBook.effectiveTo', '生效截止'),
        dataIndex: 'effectiveTo',
        width: 110,
        minWidth: 110,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        sorter: true,
        render: (_, r) =>
          r?.effectiveTo
            ? r.effectiveTo
            : t('app.master-data.priceBook.effectiveOpenEnded', '一直生效'),
      },
      {
        title: t('common.enabled', '状态'),
        dataIndex: 'isActive',
        hideInTable: true,
        order: 20,
        valueType: 'select',
        valueEnum: priceBookActiveValueEnum,
        fieldProps: { allowClear: true },
      },
      {
        title: t('common.enabled', '状态'),
        dataIndex: 'isActive',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        hideInSearch: true,
        sorter: true,
        valueEnum: priceBookActiveValueEnum,
        render: (_, r) => renderMasterActiveTag(t, r.isActive, 'common.enabled', 'common.disabled'),
      },
      ...masterCrudCreatedUpdatedColumns<PartnerPriceBook>(t),
      {
        title: t('common.actions', '操作'),
        key: 'action',
        fixed: 'right',
        render: (_, record) => [
          <Button
            key="detail"
            type="link"
            size="small"
            {...rowActionKind('read')}
            onClick={(e) => {
              e.stopPropagation();
              openDetail(record);
            }}
          />,
          <Button
            key="edit"
            type="link"
            size="small"
            {...rowActionKind('update')}
            onClick={(e) => {
              e.stopPropagation();
              handleEdit(record);
            }}
          />,
          <Popconfirm
            key="delete"
            title={t('common.confirmDelete')}
            onConfirm={() => handleDelete(record)}
          >
            <Button
              type="link"
              size="small"
              {...rowActionKind('delete')}
              onClick={(e) => e.stopPropagation()}
            />
          </Popconfirm>,
        ],
      },
    ],
    [handleDelete, handleEdit, isCustomer, t, partnerFilterOptions, partnerNameLabel, priceBookActiveValueEnum, openDetail],
  );

  /** 固定宽度外壳：勿直接用 UniDropdown（其外层 width:100% 会挤掉模糊搜索） */
  const partnerQuickFilter = useMemo(
    () => (
      <div style={{ width: 220, flex: '0 0 220px' }}>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder={partnerNameLabel}
          options={partnerFilterOptions}
          value={quickPartnerId}
          onChange={(v) => handleQuickPartnerChange(v != null ? Number(v) : undefined)}
          popupMatchSelectWidth={false}
          style={{ width: '100%' }}
        />
      </div>
    ),
    [handleQuickPartnerChange, partnerNameLabel, partnerFilterOptions, quickPartnerId],
  );

  const createButtonLabel = isCustomer
    ? t('app.master-data.priceBook.createCustomer', '新建客户价格本')
    : t('app.master-data.priceBook.createSupplier', '新建供应商价格本');

  return (
    <>
      <ListPageTemplate>
        <UniTable<PartnerPriceBook>
          actionRef={actionRef}
          rowKey="uuid"
          enableRowSelection
          selectedRowKeys={selectedRowKeys}
          onRowSelectionChange={setSelectedRowKeys}
          columns={alignProColumns(columns, GLOBAL_DOC_LIST_FIELD_RANK)}
          columnPersistenceId={`apps.master-data.pages.supply-chain.partner-price-books.${partnerType}.list-v8`}
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('masterData.partnerPriceBooks')}
          headerTitle={pageTitle}
          showCreateButton
          createButtonText={createButtonLabel}
          onCreate={handleCreate}
          showImportButton={canCreate}
          onImport={handleImport}
          importHeaders={priceBookImportTemplate.importHeaders}
          importExampleRow={priceBookImportTemplate.importExampleRow}
          importColumnOptions={priceBookImportTemplate.importColumnOptions}
          importFieldMap={priceBookImportTemplate.importHeaderMap}
          toolBarActionsAfterCreate={
            canCreate
              ? [
                  <Button
                    key="partner-price-book-bulk-register"
                    icon={<FileAddOutlined />}
                    onClick={() => setBatchRegisterOpen(true)}
                  >
                    {t('app.master-data.priceBook.bulkRegister', '批量登记')}
                  </Button>,
                ]
              : []
          }
          showDeleteButton
          onDelete={handleBatchDelete}
          deleteConfirmTitle={(count) => t('common.confirmBatchDelete', { count })}
          deleteConfirmDescription={(count) =>
            t('common.confirmBatchDeleteContent', { count, defaultValue: `确定删除选中的 ${count} 条记录？` })
          }
          toolBarActionsAfterDelete={[
            <UniBatchMenuButton
              key={`partner-price-book-batch-actions-${partnerType}`}
              selectedRowKeys={selectedRowKeys}
              menuItems={[
                {
                  key: 'batch-enable',
                  label: t('common.enable', '启用'),
                  icon: <CheckCircleOutlined />,
                  onClick: (keys) => handleBatchSetActive(keys, true),
                },
                {
                  key: 'batch-disable',
                  label: t('common.disable', '停用'),
                  icon: <StopOutlined />,
                  onClick: (keys) => handleBatchSetActive(keys, false),
                },
              ]}
            />,
          ]}
          beforeSearchButtons={partnerQuickFilter}
          onSearchReset={() => {
            quickPartnerIdRef.current = undefined;
            setQuickPartnerId(undefined);
          }}
          request={async (params, sort, _filter, searchFormValues) => {
            const listParams = resolvePartnerPriceBookListParams(searchFormValues, sort);
            const partnerId = quickPartnerIdRef.current ?? (listParams.partnerId as number | undefined);
            lastListParamsRef.current = { ...listParams, partnerId };
            const res = await priceBookApi.list({
              skip: ((params.current ?? 1) - 1) * (params.pageSize ?? 20),
              limit: params.pageSize ?? 20,
              partnerId,
              materialId: listParams.materialId as number | undefined,
              keyword: listParams.keyword as string | undefined,
              activeOnly: listParams.activeOnly as boolean | undefined,
              effectiveOn: listParams.effectiveOn as string | undefined,
              created_start_date: listParams.created_start_date as string | undefined,
              created_end_date: listParams.created_end_date as string | undefined,
              updated_start_date: listParams.updated_start_date as string | undefined,
              updated_end_date: listParams.updated_end_date as string | undefined,
              sortBy: listParams.sortBy as string | undefined,
              sortOrder: listParams.sortOrder as 'asc' | 'desc' | undefined,
            });
            return { data: res.data ?? [], success: true, total: res.total ?? 0 };
          }}
          showAdvancedSearch
          skipFuzzyPinyinClientFilter
          pinnedTabsField={MASTER_CRUD_PINNED_ACTIVE_FIELD}
        />
      </ListPageTemplate>

      <PartnerPriceBookBatchRegisterModal
        partnerType={partnerType}
        open={batchRegisterOpen}
        onClose={() => setBatchRegisterOpen(false)}
        onSuccess={() => {
          void reloadListAfterMutation();
        }}
        partnerOptions={partnerOptions}
      />

      <MasterDataDetailDrawer
        title={pageTitle}
        open={drawerVisible}
        onClose={() => {
          setDrawerVisible(false);
          setDetail(null);
          setDetailError(null);
        }}
        loading={detailLoading}
        error={detailError}
        onRetry={() => {
          const uuid = detailRetryUuidRef.current;
          if (uuid) void loadDetail(uuid);
        }}
        extra={
          detail
            ? buildDetailDrawerEditExtra(t, true, () => {
                void handleEdit(detail);
              })
            : null
        }
        detail={detail}
        detailColumns={detailColumns}
        lines={
          detail?.variantPrices?.length ? (
            <PartnerPriceVariantPricesTable rows={detail.variantPrices} />
          ) : undefined
        }
        linesTitle={t('app.master-data.priceBook.variantPricesSection', '属性 SKU 单价')}
      />

      <Modal
        title={editUuid ? t('common.edit') : t('common.create')}
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        onOk={handleSubmit}
        confirmLoading={submitting}
        width={960}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="_masterMaterialUuid" hidden>
            <Input />
          </Form.Item>
          <Form.Item
            name="partnerId"
            label={isCustomer ? t('app.master-data.codeMapping.customerLabel', '客户') : t('app.master-data.codeMapping.supplierLabel', '供应商')}
            rules={[{ required: true, message: t('common.required') }]}
          >
            {isCustomer ? (
              <CustomerSelectDropdown
                hostResource={pagePermissionResource}
                snapshotNameField={false}
                placeholder={t('app.master-data.codeMapping.selectCustomer')}
                onChange={(v) => {
                  const materialId = form.getFieldValue('materialId');
                  refreshAliasPreview(v as number | undefined, materialId);
                }}
              />
            ) : (
              <SupplierSelectDropdown
                hostResource={pagePermissionResource}
                snapshotNameField={false}
                placeholder={t('app.master-data.codeMapping.selectSupplier')}
                onChange={(v) => {
                  const materialId = form.getFieldValue('materialId');
                  refreshAliasPreview(v as number | undefined, materialId);
                }}
              />
            )}
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} sm={8}>
              <UniMaterialSelect
                name="materialId"
                label={t('app.master-data.materialForm.mainCode', '物料主编号')}
                placeholder={t('app.master-data.materialForm.mainCodePlaceholder', '请选择物料')}
                required
                fillMapping={{ unit: 'baseUnit' }}
                onChange={async (materialId, material) => {
                  const partnerId = form.getFieldValue('partnerId');
                  setMaterialAllowedUnits(getMaterialAllowedUnits(material));
                  const patch: Record<string, unknown> = {
                    _masterMaterialUuid: material?.uuid,
                    variantPrices: [],
                    materialSpecification: material
                      ? String(material.specification ?? '').trim() || undefined
                      : undefined,
                    materialModel: material
                      ? String(material.model ?? '').trim() || undefined
                      : undefined,
                  };
                  if (material) {
                    const full = await resolveMaterialForPricing(material);
                    const taxRate = getMaterialDefaultTaxRate(full);
                    if (Number.isFinite(taxRate) && taxRate > 0) {
                      patch.taxRate = taxRate;
                    }
                  }
                  form.setFieldsValue(patch);
                  refreshAliasPreview(partnerId, materialId);
                }}
              />
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item
                name="materialSpecification"
                label={t('app.kuaizhizao.salesOrder.spec', '规格')}
              >
                <Input disabled placeholder="—" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="materialModel" label={t('app.master-data.materials.model', '型号')}>
                <Input disabled placeholder="—" />
              </Form.Item>
            </Col>
          </Row>
          {aliasLocked ? (
            <Form.Item label={t('app.master-data.materialForm.codeMapping', '编号映射')}>
              <Typography.Text type="secondary">
                {[aliasPreview.code, aliasPreview.name].filter(Boolean).join(' / ') || '—'}
              </Typography.Text>
              <div>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('app.master-data.priceBook.aliasReadonlyHint', '已在物料主数据维护，此处只读')}
                </Typography.Text>
              </div>
            </Form.Item>
          ) : (
            <Row gutter={16} align="bottom">
              <Col xs={24} sm={8}>
                <Form.Item
                  name="partnerMaterialCode"
                  label={
                    isCustomer
                      ? t('app.master-data.priceBook.customerMaterialCode')
                      : t('app.master-data.priceBook.supplierMaterialCode')
                  }
                >
                  <Input
                    placeholder={
                      isCustomer
                        ? t('app.master-data.priceBook.customerMaterialCodePlaceholder')
                        : t('app.master-data.priceBook.supplierMaterialCodePlaceholder')
                    }
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item
                  name="partnerMaterialName"
                  label={
                    isCustomer
                      ? t('app.master-data.priceBook.customerMaterialNameOptional')
                      : t('app.master-data.priceBook.supplierMaterialNameOptional')
                  }
                >
                  <Input placeholder={t('app.master-data.priceBook.partnerMaterialNamePlaceholder')} />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item
                  name="syncPartnerAlias"
                  label={t('app.master-data.priceBook.syncPartnerAlias', '同步到物料编号映射')}
                  valuePropName="checked"
                  tooltip={t(
                    'app.master-data.priceBook.syncPartnerAliasHint',
                    '保存价格本时写入物料「编号映射」，仅在该客户/供应商尚无映射时生效',
                  )}
                >
                  <Switch checkedChildren={t('common.yes', '是')} unCheckedChildren={t('common.no', '否')} />
                </Form.Item>
              </Col>
            </Row>
          )}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              columnGap: 16,
              width: '100%',
            }}
          >
            <Form.Item name="priceType" hidden initialValue="tax_inclusive">
              <Input />
            </Form.Item>
            <Form.Item
              label={t('app.master-data.priceBook.standardUnitPrice', '标准价')}
              tooltip={t('app.master-data.priceBook.standardUnitPriceTypeHint')}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                <Form.Item name="unitPrice" noStyle style={{ flex: '1 1 0', minWidth: 0, marginBottom: 0 }}>
                  <InputNumber min={0.0001} precision={4} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item
                  noStyle
                  shouldUpdate={(prev, cur) =>
                    prev.priceType !== cur.priceType ||
                    prev.unitPrice !== cur.unitPrice ||
                    prev.taxRate !== cur.taxRate ||
                    prev.variantPrices !== cur.variantPrices
                  }
                >
                  {() => {
                    const priceType = (form.getFieldValue('priceType') ?? 'tax_inclusive') as PriceTypeValue;
                    return (
                      <PriceTypeSwitch
                        style={{ flexShrink: 0 }}
                        checked={priceType === 'tax_inclusive'}
                        onChange={(checked) => applyPriceBookPriceTypeChange(form, checked)}
                      />
                    );
                  }}
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item
              noStyle
              shouldUpdate={(prev, cur) => prev.priceType !== cur.priceType}
            >
              {() => {
                const priceType = (form.getFieldValue('priceType') ?? 'tax_inclusive') as PriceTypeValue;
                return (
                  <Form.Item
                    name="taxRate"
                    label={t('app.master-data.defaults.defaultTaxRate', '默认税率')}
                    rules={
                      priceType === 'tax_inclusive'
                        ? [
                            {
                              required: true,
                              message: t('app.master-data.priceBook.taxRateRequiredWhenInclusive'),
                            },
                            {
                              type: 'number',
                              min: 0.01,
                              message: t('app.master-data.priceBook.taxRateRequiredWhenInclusive'),
                            },
                          ]
                        : undefined
                    }
                  >
                    <InputNumber min={0} max={100} precision={2} style={{ width: '100%' }} />
                  </Form.Item>
                );
              }}
            </Form.Item>
            <Form.Item name="unit" label={t('app.master-data.materialForm.baseUnit', '基础单位')}>
              <UniDropdown
                placeholder={t('app.master-data.materialForm.baseUnitPlaceholder', '请选择单位')}
                allowClear
                showSearch
                optionFilterProp="label"
                loading={unitOptionsLoading}
                options={unitSelectOptions}
                style={{ width: '100%' }}
              />
            </Form.Item>
          </div>
          <div style={{ marginBottom: 24 }}>
            <PartnerPriceVariantPricesEditor />
          </div>
          <div style={{ marginBottom: 24 }}>
            <PartnerPriceTierLinesEditor
              name="tierPrices"
              showEnableSwitch
              enabledName="tierPricesEnabled"
              sectionTitle={t('app.master-data.priceBook.tierPricesSection')}
            />
          </div>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="effectiveFrom"
                label={t('app.master-data.priceBook.effectiveFrom', '生效起始')}
                extra={t('app.master-data.priceBook.effectiveOpenEndedHelp', '不填表示一直生效')}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  allowClear
                  placeholder={t('app.master-data.priceBook.effectiveOpenEnded', '一直生效')}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="effectiveTo"
                label={t('app.master-data.priceBook.effectiveTo', '生效截止')}
                extra={t('app.master-data.priceBook.effectiveOpenEndedHelp', '不填表示一直生效')}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  allowClear
                  placeholder={t('app.master-data.priceBook.effectiveOpenEnded', '一直生效')}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="remark" label={t('common.remark', '备注')}>
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="isActive" label={t('common.enabled', '启用')} valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export default PartnerPriceBooksPage;
