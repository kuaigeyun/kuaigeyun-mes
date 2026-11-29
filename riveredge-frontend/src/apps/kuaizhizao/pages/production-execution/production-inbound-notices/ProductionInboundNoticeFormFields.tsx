import React from 'react';
import {
  ProFormDatePicker,
  ProFormItem,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { Form as AntForm, InputNumber, Row, Col, Select, Table } from 'antd';
import { useTranslation } from 'react-i18next';
import { UniTableDetailHeader } from '../../../../../components/uni-table-detail';
import { UniWarehouseSelect } from '../../../../../components/uni-warehouse-select';
import { workOrderApi } from '../../../services/work-order';
type WorkOrderOption = {
  id: number;
  order_code?: string;
  product_id?: number;
  product_code?: string;
  product_name?: string;
  product_unit?: string;
};

export const defaultProductionInboundNoticeItem = {
  material_id: undefined as number | undefined,
  material_code: '',
  material_name: '',
  material_unit: '件',
  notice_quantity: 1,
  receipt_kind: 'finished_goods',
  warehouse_id: undefined as number | undefined,
  warehouse_name: '',
};

export function ProductionInboundNoticeFormFields({
  formRef,
  isCreatePage,
}: {
  formRef: React.RefObject<ProFormInstance | undefined>;
  isCreatePage: boolean;
}) {
  const { t } = useTranslation();

  const syncWorkOrderContext = async (workOrderId: number) => {
    if (!Number.isFinite(workOrderId) || workOrderId <= 0) return;
    try {
      const wo = (await workOrderApi.get(String(workOrderId))) as WorkOrderOption;
      formRef.current?.setFieldsValue({
        work_order_code: wo.order_code,
        product_name: wo.product_name,
        items: [
          {
            material_id: wo.product_id,
            material_code: wo.product_code ?? '',
            material_name: wo.product_name ?? '',
            material_unit: wo.product_unit || '件',
            notice_quantity: 1,
            receipt_kind: 'finished_goods',
          },
        ],
      });
    } catch (error: unknown) {
      // 工单读取失败时不改行，保存时由后端校验
      void error;
    }
  };

  return (
    <>
      <Row gutter={16}>
        <Col span={12}>
          {isCreatePage ? (
            <ProFormSelect
              name="work_order_id"
              label={t('app.kuaizhizao.productionInboundNotice.columns.workOrder')}
              rules={[{ required: true, message: t('app.kuaizhizao.productionInboundNotice.form.selectWorkOrder') }]}
              showSearch
              debounceTime={300}
              fieldProps={{ optionFilterProp: 'label' }}
              request={async ({ keyWords }) => {
                try {
                  const res = (await workOrderApi.list({
                    skip: 0,
                    limit: 100,
                    keyword: keyWords || undefined,
                  })) as { data?: WorkOrderOption[] };
                  return (res.data ?? []).map((wo) => ({
                    label: `${wo.order_code ?? wo.id}${wo.product_name ? ` - ${wo.product_name}` : ''}`,
                    value: wo.id,
                  }));
                } catch {
                  return [];
                }
              }}
              onChange={(val) => {
                const id = Number(val);
                if (Number.isFinite(id) && id > 0) void syncWorkOrderContext(id);
              }}
            />
          ) : (
            <ProFormText
              name="work_order_code"
              label={t('app.kuaizhizao.productionInboundNotice.columns.workOrder')}
              readonly
            />
          )}
        </Col>
        <Col span={12}>
          <ProFormText name="notice_code" label={t('app.kuaizhizao.productionInboundNotice.columns.noticeCode')} />
        </Col>
      </Row>
      <ProFormText name="work_order_id" hidden />
      <ProFormText name="product_name" hidden />
      <Row gutter={16}>
        <Col span={12}>
          <UniWarehouseSelect
            name="warehouse_id"
            label={t('app.kuaizhizao.productionInboundNotice.columns.warehouse')}
            onChange={(_value, warehouse) => {
              formRef.current?.setFieldsValue({
                warehouse_name: warehouse?.name ?? '',
              });
            }}
          />
        </Col>
        <Col span={12}>
          <ProFormDatePicker
            name="planned_inbound_date"
            label={t('app.kuaizhizao.productionInboundNotice.columns.plannedInboundDate')}
            width="100%"
          />
        </Col>
      </Row>
      <ProFormText name="warehouse_name" hidden />
      <div className="uni-table-detail" style={{ width: '100%' }}>
        <UniTableDetailHeader title={t('app.kuaizhizao.productionInboundNotice.form.linesSection')} required />
        <AntForm.Item
          name="items"
          rules={[
            {
              type: 'array',
              min: 1,
              message: t('app.kuaizhizao.productionInboundNotice.form.needValidLines'),
            },
          ]}
        >
          <AntForm.List name="items">
            {(fields) => (
              <Table
                size="small"
                pagination={false}
                rowKey="key"
                dataSource={fields}
                columns={[
                  {
                    title: t('app.kuaizhizao.productionInboundNotice.form.lineMaterial'),
                    render: (_, field) => (
                      <AntForm.Item
                        name={[field.name, 'material_name']}
                        rules={[{ required: true }]}
                        style={{ marginBottom: 0 }}
                      >
                        <AntForm.Item noStyle shouldUpdate>
                          {() => {
                            const row = formRef.current?.getFieldValue(['items', field.name]);
                            return (
                              <span>
                                {[row?.material_code, row?.material_name].filter(Boolean).join(' - ') || '-'}
                              </span>
                            );
                          }}
                        </AntForm.Item>
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('common.quantity'),
                    width: 120,
                    render: (_, field) => (
                      <AntForm.Item
                        name={[field.name, 'notice_quantity']}
                        rules={[{ required: true }]}
                        style={{ marginBottom: 0 }}
                      >
                        <InputNumber min={0.0001} precision={4} style={{ width: '100%' }} />
                      </AntForm.Item>
                    ),
                  },
                  {
                    title: t('app.kuaizhizao.productionInboundNotice.form.receiptKind'),
                    width: 140,
                    render: (_, field) => (
                      <AntForm.Item name={[field.name, 'receipt_kind']} style={{ marginBottom: 0 }}>
                        <Select
                          options={[
                            {
                              value: 'finished_goods',
                              label: t('app.kuaizhizao.productionInboundNotice.form.receiptKindFinished'),
                            },
                            {
                              value: 'semi_finished_goods',
                              label: t('app.kuaizhizao.productionInboundNotice.form.receiptKindSemi'),
                            },
                          ]}
                        />
                      </AntForm.Item>
                    ),
                  },
                ]}
              />
            )}
          </AntForm.List>
        </AntForm.Item>
      </div>
      <Row gutter={16}>
        <Col span={24}>
          <ProFormTextArea name="notes" label={t('common.remark')} fieldProps={{ rows: 3 }} />
        </Col>
      </Row>
    </>
  );
}