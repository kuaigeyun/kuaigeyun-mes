/**
 * 客户/供应商价格本 — 批量登记
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  App,
  Button,
  Checkbox,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Space,
  Switch,
  Tabs,
  Typography,
} from 'antd';
import type { ProFormInstance } from '@ant-design/pro-components';
import { AppstoreAddOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { FormModalTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniMaterialBatchPicker } from '../../../../../components/uni-material-batch-picker';
import PriceTypeSwitch, { type PriceTypeValue } from '../../../../../components/price-type-switch/PriceTypeSwitch';
import { createPartnerPriceBookApi } from '../../../services/partner-price-book';
import type {
  PartnerPriceBookBulkConflictItem,
  PartnerPriceBookBulkConflictPolicy,
  PartnerPriceBookBulkCreate,
  PartnerPriceBookBulkRegistrationMode,
  PartnerPriceBookType,
} from '../../../types/partner-price-book';
import type { Material } from '../../../types/material';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import { convertUnitPriceByPriceType } from '../../../utils/resolve-partner-material-price';
import { useMaterialUnitOptions } from '../../../hooks/useMaterialUnitOptions';
import {
  normalizeTierPricesForSubmit,
  PartnerPriceTierLinesEditor,
} from '../../../components/PartnerPriceTierLinesEditor';
import type { PartnerPriceTierLine } from '../../../types/partner-price-book';

export interface PartnerPriceBookBatchRegisterModalProps {
  partnerType: PartnerPriceBookType;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  partnerOptions: { label: string; value: number }[];
}

type BulkLineForm = {
  materialId?: number;
  materialCode?: string;
  materialName?: string;
  unit?: string;
  unitPrice?: number;
  tierPrices?: PartnerPriceTierLine[];
  partnerMaterialCode?: string;
  partnerMaterialName?: string;
};

type BulkPartnerLineForm = {
  partnerId?: number;
  unit?: string;
  unitPrice?: number;
  tierPrices?: PartnerPriceTierLine[];
  partnerMaterialCode?: string;
  partnerMaterialName?: string;
};

function parseBulkConflicts(error: unknown): PartnerPriceBookBulkConflictItem[] {
  const data = (error as { response?: { data?: { error?: { details?: { conflicts?: unknown } } } } })
    ?.response?.data;
  const raw = data?.error?.details?.conflicts;
  if (!Array.isArray(raw)) return [];
  return raw as PartnerPriceBookBulkConflictItem[];
}

function applyBulkPriceTypeChange(
  form: ProFormInstance,
  checked: boolean,
) {
  const nextType: PriceTypeValue = checked ? 'tax_inclusive' : 'tax_exclusive';
  const fromType: PriceTypeValue = checked ? 'tax_exclusive' : 'tax_inclusive';
  const taxR = Number(form.getFieldValue('taxRate')) || 0;
  const mapUnitPrices = <T extends { unitPrice?: number }>(rows: T[]) =>
    rows.map((row) => {
      const up = Number(row?.unitPrice);
      if (!Number.isFinite(up) || up <= 0) return row;
      return {
        ...row,
        unitPrice: convertUnitPriceByPriceType(up, taxR, fromType, nextType),
      };
    });

  const lines = (form.getFieldValue('lines') as BulkLineForm[] | undefined) ?? [];
  if (lines.length > 0) {
    form.setFieldValue('lines', mapUnitPrices(lines));
  }
  const partnerLines = (form.getFieldValue('partnerLines') as BulkPartnerLineForm[] | undefined) ?? [];
  if (partnerLines.length > 0) {
    form.setFieldValue('partnerLines', mapUnitPrices(partnerLines));
  }
  form.setFieldValue('priceType', nextType);
}

export const PartnerPriceBookBatchRegisterModal: React.FC<PartnerPriceBookBatchRegisterModalProps> = ({
  partnerType,
  open,
  onClose,
  onSuccess,
  partnerOptions,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const isCustomer = partnerType === 'customer';
  const bulkPartnerLinesRequiredMsg = isCustomer
    ? t('app.master-data.priceBook.bulkPartnerLinesRequiredCustomer')
    : t('app.master-data.priceBook.bulkPartnerLinesRequiredSupplier');
  const bulkDuplicatePartnerMsg = isCustomer
    ? t('app.master-data.priceBook.bulkDuplicatePartnerCustomer')
    : t('app.master-data.priceBook.bulkDuplicatePartnerSupplier');
  const bulkPartnerRequiredMsg = isCustomer
    ? t('app.master-data.priceBook.bulkPartnerRequiredCustomer')
    : t('app.master-data.priceBook.bulkPartnerRequiredSupplier');
  const priceBookApi = useMemo(() => createPartnerPriceBookApi(partnerType), [partnerType]);
  const formRef = useRef<ProFormInstance>(null);
  const [submitting, setSubmitting] = useState(false);
  const [materialPickerOpen, setMaterialPickerOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflicts, setConflicts] = useState<PartnerPriceBookBulkConflictItem[]>([]);
  const [applyToAllConflicts, setApplyToAllConflicts] = useState(true);
  const [tierEditIndex, setTierEditIndex] = useState<number | null>(null);
  const [partnerTierEditIndex, setPartnerTierEditIndex] = useState<number | null>(null);
  const [registrationTab, setRegistrationTab] = useState<PartnerPriceBookBulkRegistrationMode>('partner');
  const [partnerPickerOpen, setPartnerPickerOpen] = useState(false);
  const [partnerPickerIds, setPartnerPickerIds] = useState<number[]>([]);
  const pendingPayloadRef = useRef<Omit<PartnerPriceBookBulkCreate, 'conflictPolicy'> | null>(null);
  const { options: unitOptions, isLoading: unitOptionsLoading } = useMaterialUnitOptions();

  const resetConflictState = () => {
    setConflictOpen(false);
    setConflicts([]);
    pendingPayloadRef.current = null;
  };

  const sharedBulkFields = useCallback(
    (values: {
      priceType?: PriceTypeValue;
      taxRate?: number;
      effectiveFrom?: dayjs.Dayjs;
      effectiveTo?: dayjs.Dayjs;
      remark?: string;
      isActive?: boolean;
      syncPartnerAlias?: boolean;
    }) => ({
      priceType: values.priceType === 'tax_exclusive' ? 'tax_exclusive' : 'tax_inclusive',
      taxRate: values.taxRate != null ? Number(values.taxRate) : undefined,
      effectiveFrom: values.effectiveFrom ? values.effectiveFrom.format('YYYY-MM-DD') : null,
      effectiveTo: values.effectiveTo ? values.effectiveTo.format('YYYY-MM-DD') : null,
      remark: values.remark?.trim() || undefined,
      isActive: values.isActive !== false,
      syncPartnerAlias: values.syncPartnerAlias !== false,
    }),
    [],
  );

  const buildPayload = useCallback((): Omit<PartnerPriceBookBulkCreate, 'conflictPolicy'> | null => {
    const form = formRef.current;
    if (!form) return null;
    const values = form.getFieldsValue(true) as {
      partnerIds?: number[];
      materialId?: number;
      headerUnit?: string;
      priceType?: PriceTypeValue;
      taxRate?: number;
      effectiveFrom?: dayjs.Dayjs;
      effectiveTo?: dayjs.Dayjs;
      remark?: string;
      isActive?: boolean;
      syncPartnerAlias?: boolean;
      lines?: BulkLineForm[];
      partnerLines?: BulkPartnerLineForm[];
    };
    const common = sharedBulkFields(values);

    if (registrationTab === 'material') {
      const materialId = Number(values.materialId);
      if (!Number.isFinite(materialId) || materialId <= 0) {
        messageApi.error(t('app.master-data.priceBook.bulkMaterialRequired'));
        return null;
      }
      const defaultUnit = values.headerUnit?.trim() || undefined;
      const partnerLines = (values.partnerLines ?? [])
        .map((row) => {
          const tierPrices = normalizeTierPricesForSubmit(row.tierPrices);
          const unitPrice = Number(row.unitPrice);
          return {
            partnerId: Number(row.partnerId),
            unitPrice: Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : undefined,
            tierPrices: tierPrices ?? undefined,
            unit: row.unit?.trim() || defaultUnit,
            partnerMaterialCode: row.partnerMaterialCode?.trim() || undefined,
            partnerMaterialName: row.partnerMaterialName?.trim() || undefined,
          };
        })
        .filter(
          (row) =>
            row.partnerId > 0 &&
            ((row.unitPrice != null && row.unitPrice > 0) ||
              (row.tierPrices != null && row.tierPrices.length > 0)),
        );

      if (partnerLines.length === 0) {
        messageApi.error(bulkPartnerLinesRequiredMsg);
        return null;
      }
      const partnerIds = partnerLines.map((l) => l.partnerId);
      if (new Set(partnerIds).size !== partnerIds.length) {
        messageApi.error(bulkDuplicatePartnerMsg);
        return null;
      }

      return {
        registrationMode: 'material',
        materialId,
        partnerLines,
        ...common,
      };
    }

    const partnerIds = (values.partnerIds ?? []).filter((id) => id != null);
    const lines = (values.lines ?? [])
      .map((row) => {
        const tierPrices = normalizeTierPricesForSubmit(row.tierPrices);
        const unitPrice = Number(row.unitPrice);
        return {
          materialId: Number(row.materialId),
          unitPrice: Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : undefined,
          tierPrices: tierPrices ?? undefined,
          unit: row.unit?.trim() || undefined,
          partnerMaterialCode: row.partnerMaterialCode?.trim() || undefined,
          partnerMaterialName: row.partnerMaterialName?.trim() || undefined,
        };
      })
      .filter(
        (row) =>
          row.materialId > 0 &&
          ((row.unitPrice != null && row.unitPrice > 0) ||
            (row.tierPrices != null && row.tierPrices.length > 0)),
      );

    if (partnerIds.length === 0) {
      messageApi.error(bulkPartnerRequiredMsg);
      return null;
    }
    if (lines.length === 0) {
      messageApi.error(t('app.master-data.priceBook.bulkLinesRequired'));
      return null;
    }

    const materialIds = lines.map((l) => l.materialId);
    if (new Set(materialIds).size !== materialIds.length) {
      messageApi.error(t('app.master-data.priceBook.bulkDuplicateMaterial'));
      return null;
    }

    return {
      registrationMode: 'partner',
      partnerIds,
      lines,
      ...common,
    };
  }, [
    bulkDuplicatePartnerMsg,
    bulkPartnerLinesRequiredMsg,
    bulkPartnerRequiredMsg,
    messageApi,
    registrationTab,
    sharedBulkFields,
    t,
  ]);

  const submitBulk = useCallback(
    async (payload: PartnerPriceBookBulkCreate) => {
      setSubmitting(true);
      try {
        const res = await priceBookApi.bulkCreate(payload);
        messageApi.success(
          t('app.master-data.priceBook.bulkResultSummary', {
            created: res.createdCount,
            skipped: res.skippedCount,
            overwritten: res.overwrittenCount,
          }),
        );
        resetConflictState();
        onClose();
        onSuccess();
      } catch (error: unknown) {
        const list = parseBulkConflicts(error);
        if (list.length > 0 && !payload.conflictPolicy) {
          pendingPayloadRef.current = {
            registrationMode: payload.registrationMode,
            partnerIds: payload.partnerIds,
            lines: payload.lines,
            materialId: payload.materialId,
            partnerLines: payload.partnerLines,
            priceType: payload.priceType,
            taxRate: payload.taxRate,
            effectiveFrom: payload.effectiveFrom,
            effectiveTo: payload.effectiveTo,
            remark: payload.remark,
            isActive: payload.isActive,
            syncPartnerAlias: payload.syncPartnerAlias,
          };
          setConflicts(list);
          setApplyToAllConflicts(true);
          setConflictOpen(true);
          return;
        }
        messageApi.error(getApiErrorMessage(error, t('common.operationFailed')));
      } finally {
        setSubmitting(false);
      }
    },
    [messageApi, onClose, onSuccess, priceBookApi, t],
  );

  const handleFinish = useCallback(async () => {
    const payload = buildPayload();
    if (!payload) return;
    await submitBulk({ ...payload, conflictPolicy: null });
  }, [buildPayload, submitBulk]);

  const resolveConflicts = useCallback(
    async (policy: PartnerPriceBookBulkConflictPolicy) => {
      const base = pendingPayloadRef.current;
      if (!base) return;
      setConflictOpen(false);
      await submitBulk({ ...base, conflictPolicy: policy });
    },
    [submitBulk],
  );

  const appendMaterials = useCallback((materials: Material[]) => {
    const form = formRef.current;
    if (!form || materials.length === 0) return;
    const lines = [...((form.getFieldValue('lines') as BulkLineForm[] | undefined) ?? [])];
    const existing = new Set(lines.map((r) => r.materialId).filter(Boolean));
    for (const m of materials) {
      if (existing.has(m.id)) continue;
      existing.add(m.id);
      lines.push({
        materialId: m.id,
        materialCode: m.mainCode ?? m.code,
        materialName: m.name,
        unit: m.baseUnit ?? (m as { base_unit?: string }).base_unit,
        unitPrice: undefined,
        partnerMaterialCode: undefined,
        partnerMaterialName: undefined,
      });
    }
    form.setFieldsValue({ lines });
    setMaterialPickerOpen(false);
  }, []);

  const appendPartners = useCallback(
    (ids: number[]) => {
      const form = formRef.current;
      if (!form || ids.length === 0) return;
      const headerUnit = (form.getFieldValue('headerUnit') as string | undefined)?.trim();
      const lines = [...((form.getFieldValue('partnerLines') as BulkPartnerLineForm[] | undefined) ?? [])];
      const existing = new Set(lines.map((r) => r.partnerId).filter(Boolean));
      for (const id of ids) {
        if (existing.has(id)) continue;
        existing.add(id);
        lines.push({
          partnerId: id,
          unit: headerUnit || undefined,
          unitPrice: undefined,
          partnerMaterialCode: undefined,
          partnerMaterialName: undefined,
        });
      }
      form.setFieldsValue({ partnerLines: lines });
      setPartnerPickerOpen(false);
      setPartnerPickerIds([]);
    },
    [],
  );

  const partnerLabel = isCustomer
    ? t('app.master-data.codeMapping.customerLabel', '客户')
    : t('app.master-data.codeMapping.supplierLabel', '供应商');

  const bulkTabPartnerDimensionLabel = isCustomer
    ? t('app.master-data.priceBook.bulkTabPartnerDimensionCustomer', '客户维度')
    : t('app.master-data.priceBook.bulkTabPartnerDimensionSupplier', '供应商维度');
  const bulkPartnerLinesTitle = isCustomer
    ? t('app.master-data.priceBook.bulkPartnerLinesCustomer', '客户明细')
    : t('app.master-data.priceBook.bulkPartnerLinesSupplier', '供应商明细');
  const bulkBatchSelectPartnersLabel = isCustomer
    ? t('app.master-data.priceBook.bulkBatchSelectPartnersCustomer')
    : t('app.master-data.priceBook.bulkBatchSelectPartnersSupplier');

  const partnerMaterialCodeLabel = isCustomer
    ? t('app.master-data.priceBook.customerMaterialCode')
    : t('app.master-data.priceBook.supplierMaterialCode');
  const partnerMaterialNameLabel = isCustomer
    ? t('app.master-data.priceBook.customerMaterialName')
    : t('app.master-data.priceBook.supplierMaterialName');
  const partnerMaterialCodePlaceholder = isCustomer
    ? t('app.master-data.priceBook.customerMaterialCodePlaceholder')
    : t('app.master-data.priceBook.supplierMaterialCodePlaceholder');

  const lineColumns = useMemo(
    () => [
      {
        title: t('app.master-data.materialForm.mainCode', '内部物料'),
        dataIndex: 'materialId',
        width: 260,
        render: (_: unknown, __: unknown, index: number) => (
          <>
            <UniMaterialSelect
              name={[index, 'materialId']}
              label=""
              placeholder={t('app.master-data.materialForm.mainCodePlaceholder', '请选择物料')}
              required
              size="small"
              listFieldKey={index}
              listFieldName="lines"
              mastersOnly
              fillMapping={{
                materialCode: 'mainCode',
                materialName: 'name',
                unit: 'baseUnit',
              }}
              formItemProps={{ style: { margin: 0 } }}
            />
            <Form.Item name={[index, 'materialCode']} hidden>
              <Input />
            </Form.Item>
            <Form.Item name={[index, 'materialName']} hidden>
              <Input />
            </Form.Item>
          </>
        ),
      },
      {
        title: partnerMaterialCodeLabel,
        dataIndex: 'partnerMaterialCode',
        width: 150,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item name={[index, 'partnerMaterialCode']} style={{ margin: 0 }}>
            <Input size="small" allowClear placeholder={partnerMaterialCodePlaceholder} />
          </Form.Item>
        ),
      },
      {
        title: partnerMaterialNameLabel,
        dataIndex: 'partnerMaterialName',
        width: 150,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item name={[index, 'partnerMaterialName']} style={{ margin: 0 }}>
            <Input
              size="small"
              allowClear
              placeholder={t('app.master-data.priceBook.partnerMaterialNamePlaceholder')}
            />
          </Form.Item>
        ),
      },
      {
        title: t('app.master-data.priceBook.standardUnitPrice', '标准价'),
        dataIndex: 'unitPrice',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item
            name={[index, 'unitPrice']}
            rules={[
              { type: 'number', min: 0.0001, message: t('app.master-data.priceBook.unitPriceMin') },
            ]}
            style={{ margin: 0 }}
          >
            <InputNumber min={0.0001} precision={4} style={{ width: '100%' }} size="small" />
          </Form.Item>
        ),
      },
      {
        title: t('app.master-data.priceBook.tierPricesSection'),
        dataIndex: 'tierPrices',
        width: 88,
        render: (_: unknown, __: unknown, index: number) => (
          <Button
            type="link"
            size="small"
            onClick={() => {
              setPartnerTierEditIndex(null);
              setTierEditIndex(index);
            }}
          >
            {t('common.edit')}
          </Button>
        ),
      },
      {
        title: t('app.master-data.materialForm.baseUnit', '基础单位'),
        dataIndex: 'unit',
        width: 110,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item name={[index, 'unit']} style={{ margin: 0 }}>
            <UniDropdown
              placeholder={t('app.master-data.materialForm.baseUnitPlaceholder', '请选择单位')}
              allowClear
              showSearch
              optionFilterProp="label"
              loading={unitOptionsLoading}
              options={unitOptions}
              size="small"
              style={{ width: '100%' }}
            />
          </Form.Item>
        ),
      },
    ],
    [
      t,
      unitOptions,
      unitOptionsLoading,
      partnerMaterialCodeLabel,
      partnerMaterialNameLabel,
      partnerMaterialCodePlaceholder,
    ],
  );

  const partnerLineColumns = useMemo(
    () => [
      {
        title: partnerLabel,
        dataIndex: 'partnerId',
        width: 260,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item
            name={[index, 'partnerId']}
            rules={[{ required: true, message: t('common.required') }]}
            style={{ margin: 0 }}
          >
            <UniDropdown
              placeholder={
                isCustomer
                  ? t('app.master-data.priceBook.bulkSelectPartnersCustomer')
                  : t('app.master-data.priceBook.bulkSelectPartnersSupplier')
              }
              showSearch
              optionFilterProp="label"
              options={partnerOptions}
              size="small"
              style={{ width: '100%' }}
            />
          </Form.Item>
        ),
      },
      {
        title: partnerMaterialCodeLabel,
        dataIndex: 'partnerMaterialCode',
        width: 150,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item name={[index, 'partnerMaterialCode']} style={{ margin: 0 }}>
            <Input size="small" allowClear placeholder={partnerMaterialCodePlaceholder} />
          </Form.Item>
        ),
      },
      {
        title: partnerMaterialNameLabel,
        dataIndex: 'partnerMaterialName',
        width: 150,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item name={[index, 'partnerMaterialName']} style={{ margin: 0 }}>
            <Input
              size="small"
              allowClear
              placeholder={t('app.master-data.priceBook.partnerMaterialNamePlaceholder')}
            />
          </Form.Item>
        ),
      },
      {
        title: t('app.master-data.priceBook.standardUnitPrice', '标准价'),
        dataIndex: 'unitPrice',
        width: 120,
        align: 'right' as const,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item
            name={[index, 'unitPrice']}
            rules={[
              { type: 'number', min: 0.0001, message: t('app.master-data.priceBook.unitPriceMin') },
            ]}
            style={{ margin: 0 }}
          >
            <InputNumber min={0.0001} precision={4} style={{ width: '100%' }} size="small" />
          </Form.Item>
        ),
      },
      {
        title: t('app.master-data.priceBook.tierPricesSection'),
        dataIndex: 'tierPrices',
        width: 88,
        render: (_: unknown, __: unknown, index: number) => (
          <Button
            type="link"
            size="small"
            onClick={() => {
              setTierEditIndex(null);
              setPartnerTierEditIndex(index);
            }}
          >
            {t('common.edit')}
          </Button>
        ),
      },
      {
        title: t('app.master-data.materialForm.baseUnit', '基础单位'),
        dataIndex: 'unit',
        width: 110,
        render: (_: unknown, __: unknown, index: number) => (
          <Form.Item name={[index, 'unit']} style={{ margin: 0 }}>
            <UniDropdown
              placeholder={t('app.master-data.materialForm.baseUnitPlaceholder', '请选择单位')}
              allowClear
              showSearch
              optionFilterProp="label"
              loading={unitOptionsLoading}
              options={unitOptions}
              size="small"
              style={{ width: '100%' }}
            />
          </Form.Item>
        ),
      },
    ],
    [
      t,
      unitOptions,
      unitOptionsLoading,
      partnerLabel,
      partnerMaterialCodeLabel,
      partnerMaterialNameLabel,
      partnerMaterialCodePlaceholder,
      partnerOptions,
      isCustomer,
    ],
  );

  const modalTitle = isCustomer
    ? t('app.master-data.priceBook.bulkRegisterCustomer', '批量登记客户价格本')
    : t('app.master-data.priceBook.bulkRegisterSupplier', '批量登记供应商价格本');

  return (
    <>
      <FormModalTemplate
        title={modalTitle}
        open={open}
        onClose={() => {
          resetConflictState();
          setRegistrationTab('partner');
          onClose();
        }}
        onFinish={handleFinish}
        isEdit={false}
        formRef={formRef as React.RefObject<ProFormInstance>}
        width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
        loading={submitting}
        grid={false}
        initialValues={{
          partnerIds: [],
          priceType: 'tax_inclusive',
          isActive: true,
          syncPartnerAlias: true,
          lines: [],
          partnerLines: [],
          materialId: undefined,
          materialCode: '',
          materialName: '',
          headerUnit: undefined,
        }}
      >
        <Tabs
          activeKey={registrationTab}
          onChange={(key) => setRegistrationTab(key as PartnerPriceBookBulkRegistrationMode)}
          items={[
            {
              key: 'partner',
              label: bulkTabPartnerDimensionLabel,
              children: (
                <Row gutter={16}>
                  <Col span={24}>
                    <Form.Item
                      name="partnerIds"
                      label={partnerLabel}
                      rules={[
                        {
                          validator: async (_, value: number[] | undefined) => {
                            if (registrationTab !== 'partner') return;
                            if (!value?.length) {
                              throw new Error(bulkPartnerRequiredMsg);
                            }
                          },
                        },
                      ]}
                    >
                      <UniDropdown
                        mode="multiple"
                        placeholder={
                          isCustomer
                            ? t('app.master-data.priceBook.bulkSelectPartnersCustomer')
                            : t('app.master-data.priceBook.bulkSelectPartnersSupplier')
                        }
                        showSearch
                        optionFilterProp="label"
                        options={partnerOptions}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  </Col>
                </Row>
              ),
            },
            {
              key: 'material',
              label: t('app.master-data.priceBook.bulkTabMaterialDimension', '物料维度'),
              children: (
                <Row gutter={16}>
                  <Col span={24}>
                    <UniMaterialSelect
                      name="materialId"
                      label={t('app.master-data.materialForm.mainCode', '物料')}
                      placeholder={t('app.master-data.materialForm.mainCodePlaceholder', '请选择物料')}
                      required={registrationTab === 'material'}
                      mastersOnly
                      fillMapping={{
                        materialCode: 'mainCode',
                        materialName: 'name',
                        headerUnit: 'baseUnit',
                      }}
                    />
                    <Form.Item name="materialCode" hidden>
                      <Input />
                    </Form.Item>
                    <Form.Item name="materialName" hidden>
                      <Input />
                    </Form.Item>
                    <Form.Item name="headerUnit" hidden>
                      <Input />
                    </Form.Item>
                  </Col>
                </Row>
              ),
            },
          ]}
          style={{ marginBottom: 16 }}
        />

        <Row gutter={16}>
          <Col xs={24} sm={6}>
            <Form.Item
              noStyle
              shouldUpdate={(prev, cur) => prev.priceType !== cur.priceType}
            >
              {() => {
                const priceType = (formRef.current?.getFieldValue('priceType') ??
                  'tax_inclusive') as PriceTypeValue;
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
          </Col>
          <Col xs={24} sm={6}>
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
          <Col xs={24} sm={6}>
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
          <Col xs={24} sm={2}>
            <Form.Item name="priceType" hidden initialValue="tax_inclusive">
              <Input />
            </Form.Item>
            <Form.Item
              label={t('app.master-data.priceBook.bulkSharedPriceType', '共用价类')}
              tooltip={t('app.master-data.priceBook.standardUnitPriceTypeHint')}
            >
              <Form.Item noStyle shouldUpdate>
                {() => {
                  const priceType = (formRef.current?.getFieldValue('priceType') ?? 'tax_inclusive') as PriceTypeValue;
                  return (
                    <PriceTypeSwitch
                      checked={priceType === 'tax_inclusive'}
                      onChange={(checked) => {
                        if (formRef.current) applyBulkPriceTypeChange(formRef.current, checked);
                      }}
                    />
                  );
                }}
              </Form.Item>
            </Form.Item>
          </Col>
          <Col xs={24} sm={4}>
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

        {registrationTab === 'partner' ? (
          <UniTableDetail
            name="lines"
            title={t('app.master-data.priceBook.bulkMaterialLines', '物料明细')}
            required={registrationTab === 'partner'}
            requiredMessage={t('app.master-data.priceBook.bulkLinesRequired')}
            disabledAdd
            headerExtra={(
              <Space size={8}>
                <Button
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    const lines = [...((formRef.current?.getFieldValue('lines') as BulkLineForm[] | undefined) ?? [])];
                    lines.push({
                      materialId: undefined,
                      materialCode: '',
                      materialName: '',
                      unit: undefined,
                      unitPrice: undefined,
                      partnerMaterialCode: undefined,
                      partnerMaterialName: undefined,
                    });
                    formRef.current?.setFieldsValue({ lines });
                  }}
                >
                  {t('app.master-data.priceBook.bulkAddLine')}
                </Button>
                <Button type="default" icon={<AppstoreAddOutlined />} onClick={() => setMaterialPickerOpen(true)}>
                  {t('app.kuaizhizao.common.materialBatchSelect')}
                </Button>
              </Space>
            )}
            columns={lineColumns}
            initialValue={{
              materialId: undefined,
              materialCode: '',
              materialName: '',
              unit: undefined,
              unitPrice: undefined,
              partnerMaterialCode: undefined,
              partnerMaterialName: undefined,
            }}
            tableProps={{
              size: 'small',
              style: { width: '100%', margin: 0 },
              scroll: { x: 960 },
            }}
          />
        ) : (
          <UniTableDetail
            name="partnerLines"
            title={bulkPartnerLinesTitle}
            required={registrationTab === 'material'}
            requiredMessage={bulkPartnerLinesRequiredMsg}
            disabledAdd
            headerExtra={(
              <Space size={8}>
                <Button
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    const lines = [
                      ...((formRef.current?.getFieldValue('partnerLines') as BulkPartnerLineForm[] | undefined) ?? []),
                    ];
                    const headerUnit = (formRef.current?.getFieldValue('headerUnit') as string | undefined)?.trim();
                    lines.push({
                      partnerId: undefined,
                      unit: headerUnit || undefined,
                      unitPrice: undefined,
                      partnerMaterialCode: undefined,
                      partnerMaterialName: undefined,
                    });
                    formRef.current?.setFieldsValue({ partnerLines: lines });
                  }}
                >
                  {t('app.master-data.priceBook.bulkAddLine')}
                </Button>
                <Button
                  type="default"
                  icon={<AppstoreAddOutlined />}
                  onClick={() => setPartnerPickerOpen(true)}
                >
                  {bulkBatchSelectPartnersLabel}
                </Button>
              </Space>
            )}
            columns={partnerLineColumns}
            initialValue={{
              partnerId: undefined,
              unit: undefined,
              unitPrice: undefined,
              partnerMaterialCode: undefined,
              partnerMaterialName: undefined,
            }}
            tableProps={{
              size: 'small',
              style: { width: '100%', margin: 0 },
              scroll: { x: 960 },
            }}
          />
        )}

        <Row gutter={16}>
          <Col span={24}>
            <Form.Item name="remark" label={t('common.remark', '备注')}>
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="isActive" label={t('common.enabled', '启用')} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </FormModalTemplate>

      <UniMaterialBatchPicker
        open={materialPickerOpen}
        onCancel={() => setMaterialPickerOpen(false)}
        onConfirm={appendMaterials}
      />

      <Modal
        title={t('app.master-data.priceBook.tierPricesSection')}
        open={tierEditIndex != null || partnerTierEditIndex != null}
        onCancel={() => {
          setTierEditIndex(null);
          setPartnerTierEditIndex(null);
        }}
        onOk={() => {
          setTierEditIndex(null);
          setPartnerTierEditIndex(null);
        }}
        destroyOnHidden
        width={640}
      >
        {tierEditIndex != null ? (
          <PartnerPriceTierLinesEditor name={['lines', tierEditIndex, 'tierPrices']} />
        ) : null}
        {partnerTierEditIndex != null ? (
          <PartnerPriceTierLinesEditor name={['partnerLines', partnerTierEditIndex, 'tierPrices']} />
        ) : null}
      </Modal>

      <Modal
        title={
          isCustomer
            ? t('app.master-data.priceBook.bulkBatchSelectPartnersCustomer')
            : t('app.master-data.priceBook.bulkBatchSelectPartnersSupplier')
        }
        open={partnerPickerOpen}
        onCancel={() => {
          setPartnerPickerOpen(false);
          setPartnerPickerIds([]);
        }}
        onOk={() => appendPartners(partnerPickerIds)}
        destroyOnHidden
        width={480}
      >
        <UniDropdown
          mode="multiple"
          placeholder={
            isCustomer
              ? t('app.master-data.priceBook.bulkSelectPartnersCustomer')
              : t('app.master-data.priceBook.bulkSelectPartnersSupplier')
          }
          showSearch
          optionFilterProp="label"
          options={partnerOptions}
          value={partnerPickerIds}
          onChange={(value) => setPartnerPickerIds((value as number[]) ?? [])}
          style={{ width: '100%' }}
        />
      </Modal>

      <Modal
        title={t('app.master-data.priceBook.bulkConflictTitle')}
        open={conflictOpen}
        onCancel={() => setConflictOpen(false)}
        footer={null}
        destroyOnHidden
        width={560}
      >
        <Typography.Paragraph type="secondary">
          {t('app.master-data.priceBook.bulkConflictHint', { count: conflicts.length })}
        </Typography.Paragraph>
        <div style={{ maxHeight: 240, overflow: 'auto', marginBottom: 16 }}>
          {conflicts.map((c) => (
            <div key={`${c.partnerId}-${c.materialId}-${c.existingUuid}`} style={{ marginBottom: 8 }}>
              <Typography.Text>
                {[c.partnerCode, c.partnerName].filter(Boolean).join(' ')}
                {' / '}
                {[c.materialCode, c.materialName].filter(Boolean).join(' ')}
              </Typography.Text>
            </div>
          ))}
        </div>
        <Checkbox checked={applyToAllConflicts} onChange={(e) => setApplyToAllConflicts(e.target.checked)}>
          {t('app.master-data.priceBook.bulkConflictApplyAll')}
        </Checkbox>
        <Space style={{ marginTop: 16 }}>
          <Button onClick={() => setConflictOpen(false)}>{t('common.cancel')}</Button>
          <Button loading={submitting} onClick={() => resolveConflicts('skip')}>
            {t('app.master-data.priceBook.bulkConflictSkip')}
          </Button>
          <Button type="primary" loading={submitting} onClick={() => resolveConflicts('overwrite')}>
            {t('app.master-data.priceBook.bulkConflictOverwrite')}
          </Button>
        </Space>
      </Modal>
    </>
  );
};
