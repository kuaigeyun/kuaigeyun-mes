/**
 * 销售出库空白建单（无来源销售订单/发货通知）。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Col, Form as AntForm, Input, InputNumber, Row, Space } from 'antd';
import {
  ProFormDatePicker,
  ProFormItem,
  ProFormText,
  ProFormTextArea,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { useQuery } from '@tanstack/react-query';
import { FormModalTemplate, MODAL_CONFIG } from '../../../../../components/layout-templates';
import { UniTableDetail } from '../../../../../components/uni-table-detail';
import {
  DOCUMENT_DETAIL_COL_WIDTH,
  DOCUMENT_DETAIL_CONTROL_SIZE,
  DOCUMENT_DETAIL_NUM_COL,
  DOCUMENT_DETAIL_TABLE_PROPS,
  DOCUMENT_DETAIL_TEXT_COL,
  DocumentDetailTableStyles,
} from '../../../components/document-detail-table/documentDetailTable';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select';
import { CustomerSelectDropdown } from '../../../../master-data/components/CustomerSelectDropdown';
import { warehouseApi } from '../../../services/production';
import { useNumericPrecisionPlaces } from '../../../../../hooks/useNumericPrecision';
import { toApiBusinessDocumentDateTime } from '../../../../../utils/formDate';
import {
  buildDocumentDetailSpecModelFormColumns,
  withMaterialLineFillMapping,
} from '../../sales-management/shared/materialLineFormDetail';
import { resolveMaterialScenarioUnit } from '../../../../../utils/materialScenarioUnit';
import { DocumentLineDualQuantityFormCell } from '../../../../../components/quantity-with-unit/documentLineDualQuantityColumn';
import { validateDualQuantityBeforeSave } from '../../../../../utils/materialDualQuantity';
import { fetchMaterialForUnitSelectCache } from '../../../../../components/material-unit-select';
import type { Material } from '../../../../master-data/types/material';
import { getBusinessConfig } from '../../../../../services/businessConfig';
import { applyCustomerFormFields } from '../../sales-management/shared/applyCustomerFormFields';
import {
  buildRevenueLedgerRecognitionOptions,
  orgFinanceRevenueDefault,
} from '../../../../../utils/documentLedgerRecognition';
import { UniDropdown } from '../../../../../components/uni-dropdown';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import type { User } from '../../../../../services/user';
import { searchUserDisplay } from '../../../../../services/user';
import {
  displayItemsToUsers,
  normalizeUserDisplayName,
} from '../../../../../utils/userDisplay';

const OUTBOUND_HOST_RESOURCE = 'kuaizhizao:outbound';

const defaultLineItem = {
  delivery_quantity: 1,
  unit_price: 0,
  aux_quantity: undefined,
  aux_unit: undefined,
  unit_conversion_rate: undefined,
};

export type SalesDeliveryCreateModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
};

function UserPickField({
  name,
  nameField,
  label,
  placeholder,
  required,
  userList,
  loading,
}: {
  name: string;
  nameField: string;
  label: string;
  placeholder: string;
  required?: boolean;
  userList: User[];
  loading: boolean;
}) {
  const { t } = useTranslation();
  const form = AntForm.useFormInstance();
  const pickedId = AntForm.useWatch(name, form);
  const pickedName = AntForm.useWatch(nameField, form);

  const options = useMemo(() => {
    const base = userList.map((u) => ({
      value: Number(u.id),
      label: normalizeUserDisplayName(u.full_name || u.username),
    }));
    const bid =
      pickedId != null && pickedId !== '' && Number.isFinite(Number(pickedId))
        ? Number(pickedId)
        : NaN;
    if (Number.isFinite(bid) && !base.some((o) => o.value === bid)) {
      const labelText =
        normalizeUserDisplayName(pickedName) ||
        t('app.kuaizhizao.quotation.userFallback', { id: bid });
      return [{ value: bid, label: labelText }, ...base];
    }
    return base;
  }, [userList, pickedId, pickedName, t]);

  return (
    <>
      <ProFormItem
        name={name}
        label={label}
        rules={required ? [{ required: true, message: placeholder }] : undefined}
        normalize={(v) =>
          v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined
        }
      >
        <UniDropdown
          placeholder={placeholder}
          showSearch
          allowClear={!required}
          loading={loading}
          style={{ width: '100%' }}
          options={options}
          onChange={(_val, opt: { label?: React.ReactNode } | undefined) => {
            form.setFieldsValue({
              [nameField]: typeof opt?.label === 'string' ? opt.label : undefined,
            });
          }}
        />
      </ProFormItem>
      <AntForm.Item name={nameField} hidden>
        <Input />
      </AntForm.Item>
    </>
  );
}

export const SalesDeliveryCreateModal: React.FC<SalesDeliveryCreateModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const formRef = useRef<ProFormInstance>();
  const currentUser = useCurrentUser();
  const quantityDecimals = useNumericPrecisionPlaces('quantity');
  const [users, setUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const { data: businessConfig } = useQuery({
    queryKey: ['businessConfigFinanceRecognition'],
    queryFn: getBusinessConfig,
    staleTime: 60_000,
  });
  const revenueLedgerRecognitionOptions = useMemo(
    () => buildRevenueLedgerRecognitionOptions(t),
    [t],
  );
  const orgRevenueRecognitionDefault = useMemo(
    () => orgFinanceRevenueDefault(businessConfig),
    [businessConfig],
  );

  const defaultPerson = useMemo(() => {
    if (!currentUser) return { id: undefined as number | undefined, name: '' };
    const id = currentUser.id != null && currentUser.id > 0 ? Number(currentUser.id) : undefined;
    const name = String(currentUser.full_name || currentUser.username || '').trim();
    return { id, name };
  }, [currentUser]);

  const resetForm = useCallback(() => {
    formRef.current?.resetFields();
    formRef.current?.setFieldsValue({
      items: [{ ...defaultLineItem }],
      delivery_time: dayjs(),
      currency_code: 'CNY',
      exchange_rate: 1,
      deliverer_id: defaultPerson.id,
      deliverer_name: defaultPerson.name,
      revenue_recognition: orgRevenueRecognitionDefault,
    });
  }, [defaultPerson, orgRevenueRecognitionDefault]);

  useEffect(() => {
    if (!open) return;
    resetForm();
    let cancelled = false;
    (async () => {
      setUsersLoading(true);
      try {
        const res = await searchUserDisplay({ page_size: 100, is_active: true });
        if (!cancelled) setUsers(displayItemsToUsers(res.items || []));
      } catch {
        if (!cancelled) setUsers([]);
      } finally {
        if (!cancelled) setUsersLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, resetForm]);

  const formItemColumns = useMemo(
    () => [
      {
        title: t('app.kuaizhizao.shipmentNotice.import.materialName'),
        dataIndex: 'material_id',
        width: DOCUMENT_DETAIL_COL_WIDTH.material,
        ...DOCUMENT_DETAIL_TEXT_COL,
        render: (_: unknown, __: unknown, index: number) => (
          <UniMaterialSelect
            name={[index, 'material_id']}
            label=""
            placeholder={t('common.selectMaterial')}
            required
            size={DOCUMENT_DETAIL_CONTROL_SIZE}
            listFieldKey={index}
            listFieldName="items"
            fillMapping={withMaterialLineFillMapping({ material_unit: 'baseUnit' })}
            showAdvancedSearch
            skipFuzzyPinyinClientFilter
            onChange={(_v, material) => {
              if (material) {
                formRef.current?.setFieldValue(
                  ['items', index, 'material_unit'],
                  resolveMaterialScenarioUnit(material, 'sales'),
                );
              }
            }}
          />
        ),
      },
      ...buildDocumentDetailSpecModelFormColumns(t),
      {
        title: t('common.quantity'),
        dataIndex: 'delivery_quantity',
        width: DOCUMENT_DETAIL_COL_WIDTH.quantity + 80,
        ...DOCUMENT_DETAIL_NUM_COL,
        render: (_: unknown, __: unknown, index: number) => (
          <AntForm.Item
            noStyle
            shouldUpdate={(prev, curr) =>
              prev?.items?.[index]?.material_id !== curr?.items?.[index]?.material_id
            }
          >
            {({ getFieldValue }) => {
              const materialId = getFieldValue(['items', index, 'material_id']);
              if (!formRef.current) return null;
              return (
                <DocumentLineDualQuantityFormCell
                  form={formRef.current}
                  listName="items"
                  rowIndex={index}
                  quantityField="delivery_quantity"
                  unitField="material_unit"
                  scenario="sales"
                  quantityPrecision={quantityDecimals}
                  materialId={materialId}
                  inlineUnitWithQuantity
                />
              );
            }}
          </AntForm.Item>
        ),
      },
      {
        title: t('app.kuaizhizao.warehouseOutbound.field.unitPrice'),
        dataIndex: 'unit_price',
        width: DOCUMENT_DETAIL_COL_WIDTH.unitPrice,
        ...DOCUMENT_DETAIL_NUM_COL,
        render: (_: unknown, __: unknown, index: number) => (
          <AntForm.Item name={[index, 'unit_price']} noStyle>
            <InputNumber
              size={DOCUMENT_DETAIL_CONTROL_SIZE}
              style={{ width: '100%' }}
              min={0}
              prefix="¥"
            />
          </AntForm.Item>
        ),
      },
    ],
    [quantityDecimals, t],
  );

  const needValidLineKey = 'app.kuaizhizao.warehouseOutbound.msg.needValidSalesDeliveryLine';

  const handleFinish = async (values: Record<string, unknown>) => {
    const items = (values.items as Record<string, unknown>[]) ?? [];
    const validItems = items.filter(
      (it) => it.material_id && (Number(it.delivery_quantity) || 0) > 0,
    );
    if (!validItems.length) {
      const msg = t(needValidLineKey);
      messageApi.error(msg);
      throw new Error(msg);
    }

    const customerId = Number(values.customer_id) || 0;
    if (customerId <= 0) {
      const msg = t('app.kuaizhizao.warehouseOutbound.selectCustomerRequired');
      messageApi.error(msg);
      throw new Error(msg);
    }

    for (const it of validItems) {
      const material = await fetchMaterialForUnitSelectCache(Number(it.material_id));
      const dualErr = validateDualQuantityBeforeSave({
        material: material as Material | null,
        value: {
          quantity: Number(it.delivery_quantity),
          material_unit: String(it.material_unit ?? ''),
          aux_quantity: it.aux_quantity != null ? Number(it.aux_quantity) : undefined,
          aux_unit: it.aux_unit != null ? String(it.aux_unit) : undefined,
          unit_conversion_rate:
            it.unit_conversion_rate != null ? Number(it.unit_conversion_rate) : undefined,
        },
      });
      if (dualErr) {
        messageApi.error(dualErr);
        throw new Error(dualErr);
      }
    }

    try {
      await warehouseApi.salesDelivery.create({
        sales_order_id: null,
        sales_order_code: '',
        customer_id: customerId,
        customer_name: String(values.customer_name ?? '').trim(),
        revenue_recognition: values.revenue_recognition,
        warehouse_id: Number(values.warehouse_id),
        warehouse_name: String(values.warehouse_name ?? ''),
        delivery_time:
          values.delivery_time &&
          typeof (values.delivery_time as { format?: unknown }).format === 'function'
            ? toApiBusinessDocumentDateTime(values.delivery_time as dayjs.Dayjs)
            : undefined,
        deliverer_id: values.deliverer_id != null ? Number(values.deliverer_id) : undefined,
        deliverer_name: String(values.deliverer_name ?? '').trim() || undefined,
        currency_code: String(values.currency_code ?? 'CNY').trim() || 'CNY',
        exchange_rate: values.exchange_rate != null ? Number(values.exchange_rate) : 1,
        notes: String(values.notes ?? '').trim() || undefined,
        items: validItems.map((it) => {
          const qty = Number(it.delivery_quantity) || 0;
          const price = Number(it.unit_price) || 0;
          return {
            sales_order_item_id: null,
            material_id: Number(it.material_id),
            material_code: String(it.material_code ?? ''),
            material_name: String(it.material_name ?? ''),
            material_spec: it.material_spec != null ? String(it.material_spec) : undefined,
            material_unit: String(it.material_unit ?? ''),
            aux_quantity: it.aux_quantity != null ? Number(it.aux_quantity) : undefined,
            aux_unit: it.aux_unit != null ? String(it.aux_unit) : undefined,
            unit_conversion_rate:
              it.unit_conversion_rate != null ? Number(it.unit_conversion_rate) : undefined,
            delivery_quantity: qty,
            unit_price: price,
            total_amount: Number((qty * price).toFixed(2)),
          };
        }),
      });
      messageApi.success(t('common.createSuccess'));
      onClose();
      onSuccess?.();
    } catch (error: unknown) {
      const err = error as { message?: string };
      if (err?.message !== t(needValidLineKey)) {
        messageApi.error(err?.message || t('common.createFailed'));
      }
      throw error;
    }
  };

  return (
    <FormModalTemplate
      title={t('app.kuaizhizao.warehouseOutbound.createSalesDeliveryModal')}
      open={open}
      onClose={onClose}
      formRef={formRef}
      onFinish={handleFinish}
      width={MODAL_CONFIG.EXTRA_LARGE_WIDTH}
      grid={false}
      initialValues={{
        delivery_time: dayjs(),
        items: [{ ...defaultLineItem }],
        currency_code: 'CNY',
        exchange_rate: 1,
      }}
    >
      <Row gutter={16}>
        <Col span={12}>
          <ProFormItem
            name="customer_id"
            label={t('app.kuaizhizao.warehouseOutbound.field.customer')}
            rules={[
              {
                required: true,
                message: t('app.kuaizhizao.warehouseOutbound.selectCustomerRequired'),
              },
            ]}
          >
            <CustomerSelectDropdown
              hostResource={OUTBOUND_HOST_RESOURCE}
              style={{ width: '100%' }}
              allowClear
              placeholder={t('app.kuaizhizao.warehouseOutbound.selectCustomerRequired')}
              onCustomerPick={(customer) => {
                if (!customer) {
                  formRef.current?.setFieldsValue({ customer_id: undefined, customer_name: '' });
                  applyCustomerFormFields(formRef, null, {
                    orgRevenueRecognitionDefault,
                  });
                  return;
                }
                applyCustomerFormFields(formRef, customer as Record<string, unknown>, {
                  orgRevenueRecognitionDefault,
                });
                formRef.current?.setFieldsValue({
                  customer_id: customer.id,
                  customer_name: customer.name ?? '',
                });
              }}
              onChange={(val) => {
                if (val == null || val === '') {
                  formRef.current?.setFieldsValue({ customer_id: undefined, customer_name: '' });
                }
              }}
            />
          </ProFormItem>
          <ProFormText name="customer_name" hidden />
        </Col>
        <Col span={12}>
          <ProFormItem
            name="revenue_recognition"
            label={t('field.document.ledgerRecognition')}
            initialValue={orgRevenueRecognitionDefault}
            rules={[{ required: true, message: t('field.document.ledgerRecognitionRequired') }]}
          >
            <UniDropdown options={revenueLedgerRecognitionOptions} style={{ width: '100%' }} />
          </ProFormItem>
        </Col>
        <Col span={12}>
          <UniWarehouseSelect
            name="warehouse_id"
            label={t('app.kuaizhizao.warehouseOutbound.field.warehouse')}
            placeholder={t('app.kuaizhizao.warehouseOutbound.field.selectWarehouse')}
            required
            hostResource={OUTBOUND_HOST_RESOURCE}
            onChange={(_value, wh) => {
              formRef.current?.setFieldsValue({
                warehouse_name: (wh as { name?: string })?.name ?? '',
              });
            }}
            rules={[
              {
                required: true,
                message: t('app.kuaizhizao.warehouseOutbound.field.selectWarehouse'),
              },
            ]}
          />
          <ProFormText name="warehouse_name" hidden />
        </Col>
        <Col span={12}>
          <UserPickField
            name="deliverer_id"
            nameField="deliverer_name"
            label={t('app.kuaizhizao.warehouseOutbound.field.operator')}
            placeholder={t('app.kuaizhizao.warehouseOutbound.field.operator')}
            userList={users}
            loading={usersLoading}
          />
        </Col>
        <Col span={12}>
          <ProFormDatePicker
            name="delivery_time"
            label={t('app.kuaizhizao.warehouseOutbound.field.documentDate')}
            fieldProps={{ style: { width: '100%' } }}
          />
        </Col>
        <Col span={12}>
          <ProFormText
            name="currency_code"
            label={t('app.kuaizhizao.warehouseInbound.field.currency')}
            initialValue="CNY"
            rules={[
              { required: true, message: t('app.kuaizhizao.warehouseInbound.field.currencyRequired') },
            ]}
          />
        </Col>
      </Row>

      <DocumentDetailTableStyles />
      <UniTableDetail
        name="items"
        title={t('app.kuaizhizao.warehouseOutbound.createLinesTitle')}
        required
        requiredMessage={t(needValidLineKey)}
        headerExtra={(
          <Space size={8}>
            <Button
              type="default"
              icon={<PlusOutlined />}
              onClick={() => {
                const next = [
                  ...(formRef.current?.getFieldValue('items') ?? []),
                  { ...defaultLineItem },
                ];
                formRef.current?.setFieldsValue({ items: next });
              }}
            >
              {t('common.addDetail')}
            </Button>
          </Space>
        )}
        columns={formItemColumns}
        disabledAdd
        initialValue={{ ...defaultLineItem }}
        tableProps={DOCUMENT_DETAIL_TABLE_PROPS}
      />

      <Row gutter={16}>
        <Col span={24}>
          <ProFormTextArea
            name="notes"
            label={t('common.remark')}
            placeholder={t('app.kuaizhizao.warehouseOutbound.field.remarksPlaceholder')}
            fieldProps={{ rows: 3 }}
          />
        </Col>
      </Row>
    </FormModalTemplate>
  );
};

export default SalesDeliveryCreateModal;
