/**
 * 条码映射规则管理页面
 *
 * 提供条码映射规则的CRUD功能，用于配置客户来料条码到内部物料的映射规则。
 *
 * @author Luigi Lu
 * @date 2025-01-15
 */

import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import { ActionType, ProColumns, ProDescriptionsItemProps, ProForm, ProFormText, ProFormSelect, ProFormSwitch, ProFormDigit, ProFormTextArea } from '@ant-design/pro-components';
import { App, Tag, Button, Space, Popconfirm, Modal, Typography, Descriptions } from 'antd';
import { EditOutlined, DeleteOutlined, PlusOutlined, EyeOutlined } from '@ant-design/icons';
import { UniTable } from '../../../../../components/uni-table';
import { ListPageTemplate, FormModalTemplate, DetailDrawerTemplate,   useDetailDrawerDescriptionItems, MODAL_CONFIG, DRAWER_CONFIG } from '../../../../../components/layout-templates';
import { warehouseApi } from '../../../services/production';
import {
  KUAIZHIZAO_DOC_HOST,
  loadCustomerFormReferenceList,
} from '../../../../../utils/documentFormReferenceLoad';
import { UniMaterialSelect } from '../../../../../components/uni-material-select';
import DocumentAttachmentsField from '../../../components/DocumentAttachmentsField';
import { mapAttachmentsToUploadList, normalizeDocumentAttachments } from '../../../utils/documentAttachments';
import { rowActionKind } from '../../../../../components/uni-action';
import { useNewShortcut } from '../../../../../hooks/useNewShortcut';
import { withSingleNewShortcutHint } from '../../../../../utils/globalNewShortcut';
import { alignProColumns } from '../../sales-management/shared/documentFieldAlignment';
import { WAREHOUSE_DOC_LIST_FIELD_RANK } from '../shared/warehouseDocListFieldRank';
import { buildDocumentAuditColumns } from '../../shared/documentAuditColumns';
import { buildListPageHelpViewConfig } from '../../../../../components/page-help-wiki';
import {
  normalizeWarehouseListResponse,
  resolveBarcodeMappingRuleListParams,
} from '../../../utils/warehouseListCore';

/**
 * 条码映射规则接口定义
 */
interface BarcodeMappingRule {
  id?: number;
  code?: string;
  name?: string;
  customer_id?: number;
  customer_name?: string;
  barcode_pattern?: string;
  barcode_type?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  is_enabled?: boolean;
  priority?: number;
  created_at?: string;
  updated_at?: string;
  created_by_name?: string;
  updated_by_name?: string;
}

/**
 * 条码映射规则管理页面组件
 */
const BarcodeMappingRulesPage: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const actionRef = useRef<ActionType>(null);
  const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
  const formRef = useRef<any>(null);

  // Modal 相关状态
  const [modalVisible, setModalVisible] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [pendingFormValues, setPendingFormValues] = useState<Record<string, any> | null>(null);

  // Drawer 相关状态
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [currentRecord, setCurrentRecord] = useState<BarcodeMappingRule | null>(null);

  /**
   * 处理新建
   */
  const handleCreate = () => {
    setIsEdit(false);
    setCurrentId(null);
    setPendingFormValues(null);
    setModalVisible(true);
  };
  useNewShortcut(handleCreate);
  const createButtonLabel = useMemo(
    () => withSingleNewShortcutHint(t('app.kuaizhizao.barcodeMapping.createButton')),
    [t],
  );

  /**
   * 处理编辑
   */
  const handleEdit = async (record: BarcodeMappingRule) => {
    if (record.id) {
      setIsEdit(true);
      setCurrentId(record.id);
      setModalVisible(true);
      // 加载数据到表单
      try {
        const detailData = await warehouseApi.barcodeMappingRule.get(record.id.toString());
        setPendingFormValues({
          name: detailData.name,
          customer_id: detailData.customer_id,
          barcode_pattern: detailData.barcode_pattern,
          barcode_type: detailData.barcode_type,
          material_id: detailData.material_id,
          material_code: detailData.material_code,
          material_name: detailData.material_name,
          is_enabled: detailData.is_enabled,
          priority: detailData.priority,
          remarks: detailData.remarks,
          attachments: mapAttachmentsToUploadList(detailData.attachments),
        });
      } catch (error) {
        messageApi.error(t('app.kuaizhizao.barcodeMapping.loadDetailFailed'));
      }
    }
  };

  /**
   * 处理删除
   */
  const handleDelete = async (record: BarcodeMappingRule) => {
    if (record.id) {
      try {
        await warehouseApi.barcodeMappingRule.delete(record.id.toString());
        messageApi.success(t('app.kuaizhizao.warehouseCommon.deleteSuccess', { count: 1 }));
        invalidateMenuBadgeCounts();
    actionRef.current?.reload();
      } catch (error) {
        messageApi.error(t('common.deleteFailed'));
      }
    }
  };

  /**
   * 处理查看详情
   */
  const handleDetail = async (record: BarcodeMappingRule) => {
    if (!record.id) return;
    setDetailDrawerVisible(true);
    setDetailLoading(true);
    setCurrentRecord(null);
    try {
      const detailData = await warehouseApi.barcodeMappingRule.get(record.id.toString());
      setCurrentRecord(detailData);
    } catch {
      messageApi.error(t('app.kuaizhizao.barcodeMapping.loadDetailFailed'));
      setDetailDrawerVisible(false);
    } finally {
      setDetailLoading(false);
    }
  };

  /**
   * 表格列定义
   */
  const columns: ProColumns<BarcodeMappingRule>[] = useMemo(() => [
    {
      title: t('app.kuaizhizao.barcodeMapping.colRuleCode'),
      dataIndex: 'code',
      width: 140,
      minWidth: 140,
      uniTableKeepWidth: true,
      resizable: false,
      fixed: 'left',
      render: (_, r) => (
        <Typography.Text copyable={{ text: String(r.code ?? '') }} ellipsis>
          {r.code ?? '-'}
        </Typography.Text>
      ),
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colRuleName'),
      dataIndex: 'name',
      minWidth: 160,
      uniTablePrimaryFlex: true,
      uniTableRemainderFlex: true,
      resizable: false,
      ellipsis: true,
      render: (_, r) => (r.name != null && r.name !== '' ? String(r.name) : '-'),
    },
    {
      title: t('app.kuaizhizao.warehouseCommon.colCustomer'),
      dataIndex: 'customer_name',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
      render: (_, record) => record.customer_name || t('app.kuaizhizao.barcodeMapping.allCustomers'),
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colBarcodePattern'),
      dataIndex: 'barcode_pattern',
      width: 200,
      minWidth: 200,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colBarcodeType'),
      dataIndex: 'barcode_type',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_, record) => (
        <Tag color={record.barcode_type === '2d' ? 'blue' : 'default'}>
          {record.barcode_type === '2d'
            ? t('app.kuaizhizao.warehouseCommon.barcodeType2d')
            : t('app.kuaizhizao.warehouseCommon.barcodeType1d')}
        </Tag>
      ),
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colMappedMaterialCode'),
      dataIndex: 'material_code',
      width: 120,
      minWidth: 120,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colMappedMaterialName'),
      dataIndex: 'material_name',
      width: 150,
      minWidth: 150,
      uniTableKeepWidth: true,
      resizable: false,
      ellipsis: true,
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colEnabledStatus'),
      dataIndex: 'is_enabled',
      width: 100,
      minWidth: 100,
      uniTableKeepWidth: true,
      resizable: false,
      render: (_, record) => (
        <Tag color={record.is_enabled ? 'success' : 'default'}>
          {record.is_enabled
            ? t('common.enabled')
            : t('common.disabled')}
        </Tag>
      ),
    },
    {
      title: t('app.kuaizhizao.barcodeMapping.colPriority'),
      dataIndex: 'priority',
      width: 80,
      minWidth: 80,
      uniTableKeepWidth: true,
      resizable: false,
      align: 'right',
    },
    ...buildDocumentAuditColumns<BarcodeMappingRule>(t),
    {
      title: t('common.actions'),
      key: 'option',
      fixed: 'right',
      hideInSearch: true,
      render: (_, record) => (
        <Space>
          <Button {...rowActionKind('read')} onClick={() => handleDetail(record)} />
          <Button {...rowActionKind('update')} onClick={() => handleEdit(record)} />
          <Popconfirm
            title={t('app.kuaizhizao.barcodeMapping.deleteConfirm')}
            onConfirm={() => handleDelete(record)}
            okText={t('common.confirm')}
            cancelText={t('common.cancel')}
          >
            <Button {...rowActionKind('delete')} />
          </Popconfirm>
        </Space>
      ),
    },
  ], [t]);

  const detailColumns: ProDescriptionsItemProps<BarcodeMappingRule>[] = useMemo(
    () => [
      { title: t('app.kuaizhizao.barcodeMapping.colRuleCode'), dataIndex: 'code' },
      { title: t('app.kuaizhizao.barcodeMapping.colRuleName'), dataIndex: 'name' },
      {
        title: t('app.kuaizhizao.warehouseCommon.colCustomer'),
        dataIndex: 'customer_name',
        render: (_, record) => record.customer_name || t('app.kuaizhizao.barcodeMapping.allCustomers'),
      },
      { title: t('app.kuaizhizao.barcodeMapping.colBarcodePattern'), dataIndex: 'barcode_pattern', span: 2 },
      {
        title: t('app.kuaizhizao.barcodeMapping.colBarcodeType'),
        dataIndex: 'barcode_type',
        render: (_, record) => (
          <Tag color={record.barcode_type === '2d' ? 'blue' : 'default'}>
            {record.barcode_type === '2d'
              ? t('app.kuaizhizao.warehouseCommon.barcodeType2d')
              : t('app.kuaizhizao.warehouseCommon.barcodeType1d')}
          </Tag>
        ),
      },
      { title: t('app.kuaizhizao.barcodeMapping.colMappedMaterialCode'), dataIndex: 'material_code' },
      { title: t('app.kuaizhizao.barcodeMapping.colMappedMaterialName'), dataIndex: 'material_name' },
      {
        title: t('app.kuaizhizao.barcodeMapping.colEnabledStatus'),
        dataIndex: 'is_enabled',
        render: (_, record) => (
          <Tag color={record.is_enabled ? 'success' : 'default'}>
            {record.is_enabled
              ? t('common.enabled')
              : t('common.disabled')}
          </Tag>
        ),
      },
      { title: t('app.kuaizhizao.barcodeMapping.colPriority'), dataIndex: 'priority' },
      { title: t('common.remark'), dataIndex: 'remarks', span: 2 },
    ],
    [t],
  );

  /**
   * 处理表单提交
   */
  const handleFormFinish = async (values: any) => {
    try {
      setFormLoading(true);
      const payload = {
        ...values,
        attachments: normalizeDocumentAttachments(values.attachments),
      };
      if (isEdit && currentId) {
        await warehouseApi.barcodeMappingRule.update(currentId.toString(), payload);
        messageApi.success(t('common.updateSuccess'));
      } else {
        await warehouseApi.barcodeMappingRule.create(payload);
        messageApi.success(t('common.createSuccess'));
      }
      setModalVisible(false);
      setPendingFormValues(null);
      formRef.current?.resetFields();
      invalidateMenuBadgeCounts();

      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('common.operationFailed'));
      throw error;
    } finally {
      setFormLoading(false);
    }
  };

  const timeconfigBasicItems = useDetailDrawerDescriptionItems(
    detailColumns, currentRecord
  );

  return (
    <ListPageTemplate>
      <UniTable
        headerTitle={t('app.kuaizhizao.barcodeMapping.headerTitle')}
        actionRef={actionRef}
        rowKey="id"
        columns={alignProColumns(columns, WAREHOUSE_DOC_LIST_FIELD_RANK)}
        columnPersistenceId="apps.kuaizhizao.pages.warehouse-management.barcode-mapping-rules-width-v2"
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('kuaizhizao.barcodeMappingRules')}
        showCreateButton={true}
        createButtonText={createButtonLabel}
        onCreate={handleCreate}
        enableRowSelection={true}
        showDeleteButton={true}
        onDelete={async (keys) => {
          try {
            for (const id of keys) {
              await warehouseApi.barcodeMappingRule.delete(String(id));
            }
            messageApi.success(t('app.kuaizhizao.warehouseCommon.deleteSuccess', { count: keys.length }));
            invalidateMenuBadgeCounts();
    actionRef.current?.reload();
          } catch (error: any) {
            messageApi.error(error.message || t('common.deleteFailed'));
          }
        }}
        deleteConfirmTitle={(count) => t('app.kuaizhizao.barcodeMapping.deleteBatchConfirm', { count })}
        request={async (params, sort, _filter, searchFormValues) => {
          try {
            const pageSize = params.pageSize || 20;
            const skip = (params.current! - 1) * pageSize;
            const listParams = resolveBarcodeMappingRuleListParams(searchFormValues, sort);
            const result = await warehouseApi.barcodeMappingRule.list({
              skip,
              limit: pageSize,
              ...listParams,
            });
            const { data, total } = normalizeWarehouseListResponse(result);
            return { data, success: true, total };
          } catch (error) {
            messageApi.error(t('app.kuaizhizao.barcodeMapping.loadListFailed'));
            return {
              data: [],
              success: false,
              total: 0,
            };
          }
        }}
        showAdvancedSearch
        skipFuzzyPinyinClientFilter
      />

      {/* 创建/编辑 Modal */}
      <FormModalTemplate
        title={isEdit ? t('app.kuaizhizao.barcodeMapping.editModalTitle') : t('app.kuaizhizao.barcodeMapping.createModalTitle')}
        open={modalVisible}
        onClose={() => {
          setModalVisible(false);
          setPendingFormValues(null);
          formRef.current?.resetFields();
        }}
        afterOpenChange={(open) => {
          if (open) {
            if (pendingFormValues) {
              formRef.current?.setFieldsValue(pendingFormValues);
            }
            return;
          }
          formRef.current?.resetFields?.();
          setPendingFormValues(null);
        }}
        onFinish={handleFormFinish}
        isEdit={isEdit}
        loading={formLoading}
        width={MODAL_CONFIG.STANDARD_WIDTH}
        formRef={formRef}
        layout="vertical"
        grid={true}
        initialValues={{
          barcode_type: '1d',
          is_enabled: true,
          priority: 0,
        }}
      >
        <ProFormText
          name="name"
          label={t('app.kuaizhizao.barcodeMapping.colRuleName')}
          placeholder={t('app.kuaizhizao.barcodeMapping.enterRuleName')}
          rules={[{ required: true, message: t('app.kuaizhizao.barcodeMapping.enterRuleName') }]}
          colProps={{ span: 24 }}
        />
        <ProFormSelect
          name="customer_id"
          label={t('app.kuaizhizao.warehouseCommon.colCustomer')}
          placeholder={t('app.kuaizhizao.barcodeMapping.selectCustomerOptional')}
          request={async () => {
            const customers = await loadCustomerFormReferenceList(
              KUAIZHIZAO_DOC_HOST.barcodeMappingRules,
            );
            return customers.map((c) => ({
              label: c.name ?? String(c.id),
              value: c.id as number,
            }));
          }}
          colProps={{ span: 12 }}
        />
        <ProFormSelect
          name="barcode_type"
          label={t('app.kuaizhizao.barcodeMapping.colBarcodeType')}
          placeholder={t('app.kuaizhizao.barcodeMapping.selectBarcodeType')}
          rules={[{ required: true, message: t('app.kuaizhizao.barcodeMapping.selectBarcodeType') }]}
          options={[
            { label: t('app.kuaizhizao.warehouseCommon.barcodeType1d'), value: '1d' },
            { label: t('app.kuaizhizao.warehouseCommon.barcodeType2d'), value: '2d' },
          ]}
          colProps={{ span: 12 }}
        />
        <ProFormText
          name="barcode_pattern"
          label={t('app.kuaizhizao.barcodeMapping.barcodePatternLabel')}
          placeholder={t('app.kuaizhizao.barcodeMapping.barcodePatternPlaceholder')}
          rules={[{ required: true, message: t('app.kuaizhizao.barcodeMapping.enterBarcodePattern') }]}
          colProps={{ span: 24 }}
          extra={t('app.kuaizhizao.barcodeMapping.barcodePatternExtra')}
        />
        <ProForm.Item colProps={{ span: 24 }} style={{ marginBottom: 0 }}>
          <UniMaterialSelect
            name="material_id"
            label={t('app.kuaizhizao.barcodeMapping.mappedMaterial')}
            placeholder={t('app.kuaizhizao.barcodeMapping.selectMappedMaterial')}
            required
            hostResource={KUAIZHIZAO_DOC_HOST.barcodeMappingRules}
            showQuickCreate={false}
            showAdvancedSearch
            fillMapping={{}}
            fallbackOption={(() => {
              const mid = Number(pendingFormValues?.material_id ?? 0);
              if (!Number.isFinite(mid) || mid <= 0) return undefined;
              const code = String(pendingFormValues?.material_code ?? '').trim();
              const name = String(pendingFormValues?.material_name ?? '').trim();
              const label = [code, name].filter(Boolean).join(' - ') || String(mid);
              return { value: mid, label };
            })()}
            formItemProps={{
              rules: [{ required: true, message: t('app.kuaizhizao.barcodeMapping.selectMappedMaterial') }],
            }}
          />
        </ProForm.Item>
        <ProFormSwitch
          name="is_enabled"
          label={t('app.kuaizhizao.barcodeMapping.colEnabledStatus')}
          colProps={{ span: 12 }}
        />
        <ProFormDigit
          name="priority"
          label={t('app.kuaizhizao.barcodeMapping.colPriority')}
          placeholder={t('app.kuaizhizao.barcodeMapping.priorityPlaceholder')}
          fieldProps={{ min: 0 }}
          colProps={{ span: 12 }}
        />
        <DocumentAttachmentsField category="barcode_mapping_rule_attachments" />
        <ProFormTextArea
          name="remarks"
          label={t('common.remark')}
          placeholder={t('app.kuaizhizao.warehouseCommon.placeholderRemarks')}
          colProps={{ span: 24 }}
        />
      </FormModalTemplate>

      {/* 详情 Drawer */}
      <DetailDrawerTemplate
        title={`${t('app.kuaizhizao.barcodeMapping.detailTitle')}${currentRecord?.code ? ` - ${currentRecord.code}` : ''}`}
        open={detailDrawerVisible}
        loading={detailLoading}
        onClose={() => {
          setDetailDrawerVisible(false);
          setCurrentRecord(null);
        }}
        size={DRAWER_CONFIG.HALF_WIDTH}
        basic={
          currentRecord ? (
            <Descriptions
              column={2}
              size="small"
              items={timeconfigBasicItems}
            />
          ) : undefined
        }
      />
    </ListPageTemplate>
  );
};

export default BarcodeMappingRulesPage;
