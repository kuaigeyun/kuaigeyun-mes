/**
 * 批量建位弹窗
 *
 * 按仓库或库区 + 货架排数/层数/分区批量建立库位，支持预览与二次确认。
 */

import React, { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Form, InputNumber, Select, Input, App, Table, Steps, Typography, Button, Space } from 'antd';
import { storageLocationApi, storageAreaApi, warehouseApi } from '../services/warehouse';
import type { StorageLocationCreate, StorageArea, Warehouse } from '../types/warehouse';
import { importInChunksViaPerItemCreate } from '../../../utils/chunkedBulkImport';

/** 批量建位参数 */
export interface BatchCreateStorageLocationParams {
  warehouseId?: number | null;
  storageAreaId?: number | null;
  codePrefix?: string;
  shelfRows: number;
  shelfLayers?: number;
  layerPartitions?: number;
}

/**
 * 根据参数生成库位列表（纯函数，便于复用与测试）
 */
export function generateStorageLocations(params: BatchCreateStorageLocationParams): StorageLocationCreate[] {
  const {
    warehouseId,
    storageAreaId,
    codePrefix = '',
    shelfRows = 1,
    shelfLayers = 0,
    layerPartitions = 0,
  } = params;

  const areaId =
    storageAreaId != null && Number.isFinite(Number(storageAreaId)) ? Number(storageAreaId) : null;
  const whId =
    warehouseId != null && Number.isFinite(Number(warehouseId)) ? Number(warehouseId) : null;

  const rows = Math.max(1, Number(shelfRows) || 1);
  const layers = Math.max(0, Number(shelfLayers) || 0);
  const partitions = Math.max(0, Number(layerPartitions) || 0);

  const items: StorageLocationCreate[] = [];
  const prefix = (codePrefix || '').trim().toUpperCase();
  const sep = prefix ? '-' : '';

  const layerCount = layers > 0 ? layers : 1;
  const partCount = partitions > 0 ? partitions : 1;

  for (let r = 1; r <= rows; r++) {
    for (let l = 1; l <= layerCount; l++) {
      for (let p = 1; p <= partCount; p++) {
        const parts: string[] = [String(r).padStart(2, '0')];
        if (layers > 0) parts.push(String(l).padStart(2, '0'));
        if (partitions > 0) parts.push(String(p).padStart(2, '0'));
        const suffix = parts.join('-');
        const code = prefix ? `${prefix}${sep}${suffix}` : suffix;
        const name = prefix ? `${prefix}-${suffix}` : suffix;
        const row: StorageLocationCreate = {
          code,
          name,
          isActive: true,
        };
        if (areaId != null) {
          row.storageAreaId = areaId;
        } else if (whId != null) {
          row.warehouseId = whId;
        }
        items.push(row);
      }
    }
  }

  return items;
}

const STEP_FORM = 0;
const STEP_PREVIEW = 1;
const PREVIEW_DISPLAY_LIMIT = 20;
const MAX_ITEMS = 500;

export interface BatchCreateStorageLocationModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const BatchCreateStorageLocationModal: React.FC<BatchCreateStorageLocationModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { message: messageApi } = App.useApp();
  const [form] = Form.useForm();
  const [step, setStep] = useState(STEP_FORM);
  const [loading, setLoading] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [storageAreas, setStorageAreas] = useState<StorageArea[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number | null>(null);
  const [previewItems, setPreviewItems] = useState<StorageLocationCreate[]>([]);

  React.useEffect(() => {
    if (open) {
      warehouseApi.list({ limit: 1000, is_active: true }).then((res) => setWarehouses(res.items)).catch(() => {});
      storageAreaApi.list({ limit: 1000, is_active: true }).then((res) => setStorageAreas(res.items)).catch(() => {});
      form.resetFields();
      setSelectedWarehouseId(null);
      setStep(STEP_FORM);
      setPreviewItems([]);
    }
  }, [open, form]);

  const filteredStorageAreas = useMemo(() => {
    if (selectedWarehouseId == null) return storageAreas;
    return storageAreas.filter((s) => Number(s.warehouseId) === selectedWarehouseId);
  }, [storageAreas, selectedWarehouseId]);

  const handlePreview = useCallback(async () => {
    try {
      const values = await form.validateFields();
      const warehouseId =
        values.warehouseId != null && Number(values.warehouseId) > 0
          ? Number(values.warehouseId)
          : null;
      const storageAreaId =
        values.storageAreaId != null && Number(values.storageAreaId) > 0
          ? Number(values.storageAreaId)
          : null;

      if (warehouseId == null && storageAreaId == null) {
        messageApi.warning(t('field.storageLocation.batchCreateAffiliationRequired'));
        return;
      }

      const params: BatchCreateStorageLocationParams = {
        warehouseId,
        storageAreaId,
        codePrefix: values.codePrefix,
        shelfRows: values.shelfRows ?? 1,
        shelfLayers: values.shelfLayers ?? 0,
        layerPartitions: values.layerPartitions ?? 0,
      };

      const items = generateStorageLocations(params);

      if (items.length === 0) {
        messageApi.warning(t('field.storageLocation.batchCreateNoItems'));
        return;
      }

      if (items.length > MAX_ITEMS) {
        messageApi.warning(t('field.storageLocation.batchCreateTooMany', { max: MAX_ITEMS }));
        return;
      }

      setPreviewItems(items);
      setStep(STEP_PREVIEW);
    } catch (e: any) {
      if (e?.errorFields) return;
      messageApi.error(e?.message || t('common.operationFailed'));
    }
  }, [form, messageApi, t]);

  const handleBack = useCallback(() => {
    setStep(STEP_FORM);
    setPreviewItems([]);
  }, []);

  const handleConfirmCreate = useCallback(async () => {
    if (previewItems.length === 0) return;

    setLoading(true);
    try {
      const result = await importInChunksViaPerItemCreate({
        items: previewItems,
        createOne: async (item, _index) => storageLocationApi.create(item),
        title: t('field.storageLocation.batchCreateTitle'),
        chunkSize: 100,
        concurrency: 4,
      });

      if (result.failureCount > 0) {
        messageApi.warning(
          t('app.master-data.warehouses.importResult', {
            success: result.successCount,
            failure: result.failureCount,
          })
        );
      } else {
        messageApi.success(t('app.master-data.importSuccess', { count: result.successCount }));
      }

      if (result.successCount > 0) {
        onSuccess();
        onClose();
      }
    } catch (e: any) {
      messageApi.error(e?.message || t('common.operationFailed'));
    } finally {
      setLoading(false);
    }
  }, [previewItems, messageApi, t, onSuccess, onClose]);

  const handleCancel = useCallback(() => {
    onClose();
  }, [onClose]);

  const getStorageAreaName = (id?: number | null) => {
    if (id == null) return '—';
    const area = storageAreas.find((s) => s.id === id);
    return area ? `${area.code} - ${area.name}` : String(id);
  };

  const getWarehouseName = (id?: number | null) => {
    if (id == null) return '—';
    const wh = warehouses.find((w) => w.id === id);
    return wh ? `${wh.code} - ${wh.name}` : String(id);
  };

  const previewColumns = [
    { title: t('app.master-data.storageLocations.code'), dataIndex: 'code', width: 120 },
    { title: t('app.master-data.storageLocations.name'), dataIndex: 'name', width: 120 },
    {
      title: t('field.storageLocation.warehouseId'),
      dataIndex: 'warehouseId',
      width: 160,
      render: (id: number | null | undefined) => getWarehouseName(id),
    },
    {
      title: t('field.storageLocation.storageAreaId'),
      dataIndex: 'storageAreaId',
      width: 160,
      render: (id: number | null | undefined) => getStorageAreaName(id),
    },
  ];

  const displayItems = previewItems.slice(0, PREVIEW_DISPLAY_LIMIT);
  const hasMore = previewItems.length > PREVIEW_DISPLAY_LIMIT;

  const steps = [
    { title: t('field.storageLocation.batchCreateStepConfig') },
    { title: t('field.storageLocation.batchCreateStepPreview') },
  ];

  const renderFooter = () => {
    if (step === STEP_FORM) {
      return (
        <Space>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="primary" onClick={handlePreview}>
            {t('field.storageLocation.batchCreatePreview')}
          </Button>
        </Space>
      );
    }
    return (
      <Space>
        <Button onClick={handleBack}>{t('common.previous')}</Button>
        <Button type="primary" loading={loading} onClick={handleConfirmCreate}>
          {t('field.storageLocation.batchCreateConfirm')}
        </Button>
      </Space>
    );
  };

  return (
    <Modal
      title={t('field.storageLocation.batchCreateTitle')}
      open={open}
      onCancel={handleCancel}
      footer={renderFooter()}
      width={step === STEP_FORM ? 480 : 640}
      destroyOnHidden
      className="batch-create-storage-location-modal"
      styles={{ body: { maxHeight: 'none', overflow: 'visible' } }}
    >
      <Steps
        current={step}
        size="small"
        style={{ marginBottom: 24 }}
        items={steps.map((s, i) => ({ key: i, title: s.title }))}
      />

      {step === STEP_FORM && (
        <Form
          form={form}
          layout="vertical"
          initialValues={{ shelfRows: 1, shelfLayers: 0, layerPartitions: 0 }}
          onValuesChange={(changed, all) => {
            if ('warehouseId' in changed) {
              const nextWh =
                changed.warehouseId != null && Number(changed.warehouseId) > 0
                  ? Number(changed.warehouseId)
                  : null;
              setSelectedWarehouseId(nextWh);
              const areaId = all.storageAreaId != null ? Number(all.storageAreaId) : null;
              if (areaId != null) {
                const area = storageAreas.find((s) => s.id === areaId);
                if (!area || (nextWh != null && Number(area.warehouseId) !== nextWh)) {
                  form.setFieldValue('storageAreaId', undefined);
                }
              }
              if (nextWh != null && !all.storageAreaId) {
                const wh = warehouses.find((w) => w.id === nextWh);
                if (wh?.code && !all.codePrefix) {
                  form.setFieldValue('codePrefix', wh.code);
                }
              }
            }
            if ('storageAreaId' in changed) {
              const areaId =
                changed.storageAreaId != null && Number(changed.storageAreaId) > 0
                  ? Number(changed.storageAreaId)
                  : null;
              if (areaId != null) {
                const area = storageAreas.find((s) => s.id === areaId);
                if (area?.warehouseId != null) {
                  const wh = Number(area.warehouseId);
                  setSelectedWarehouseId(wh);
                  form.setFieldValue('warehouseId', wh);
                  if (area.code) {
                    form.setFieldValue('codePrefix', area.code);
                  }
                }
              }
            }
          }}
        >
          <Form.Item
            name="warehouseId"
            label={t('field.storageLocation.warehouseId')}
            rules={[{ required: true, message: t('field.storageLocation.batchCreateWarehouseRequired') }]}
          >
            <Select
              placeholder={t('field.storageLocation.warehouseIdPlaceholder')}
              options={warehouses.map((w) => ({ label: `${w.code} - ${w.name}`, value: w.id }))}
              showSearch
              allowClear
              filterOption={(input, opt) =>
                (opt?.label ?? '').toString().toLowerCase().includes(input.toLowerCase())
              }
            />
          </Form.Item>
          <Form.Item name="storageAreaId" label={t('field.storageLocation.storageAreaId')}>
            <Select
              placeholder={t('field.storageLocation.storageAreaIdPlaceholder')}
              options={filteredStorageAreas.map((s) => ({ label: `${s.code} - ${s.name}`, value: s.id }))}
              showSearch
              allowClear
              filterOption={(input, opt) =>
                (opt?.label ?? '').toString().toLowerCase().includes(input.toLowerCase())
              }
            />
          </Form.Item>
          <Form.Item
            name="codePrefix"
            label={t('field.storageLocation.codePrefix')}
            extra={t('field.storageLocation.codePrefixExtraBatch')}
          >
            <Input
              placeholder={t('field.storageLocation.codePrefixPlaceholderBatch')}
              allowClear
              maxLength={20}
            />
          </Form.Item>
          <Form.Item
            name="shelfRows"
            label={t('field.storageLocation.shelfRows')}
            rules={[{ required: true, message: t('field.storageLocation.shelfRowsRequired') }]}
          >
            <InputNumber
              min={1}
              max={99}
              placeholder={t('field.storageLocation.shelfRowsPlaceholder')}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name="shelfLayers"
            label={t('field.storageLocation.shelfLayers')}
            extra={t('field.storageLocation.shelfLayersExtra')}
          >
            <InputNumber
              min={0}
              max={99}
              placeholder={t('field.storageLocation.shelfLayersPlaceholder')}
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item
            name="layerPartitions"
            label={t('field.storageLocation.layerPartitions')}
            extra={t('field.storageLocation.layerPartitionsExtra')}
          >
            <InputNumber
              min={0}
              max={99}
              placeholder={t('field.storageLocation.layerPartitionsPlaceholder')}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Form>
      )}

      {step === STEP_PREVIEW && (
        <div>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
            {t('field.storageLocation.batchCreatePreviewSummary', { count: previewItems.length })}
          </Typography.Paragraph>
          <Table
            size="small"
            columns={previewColumns}
            dataSource={displayItems}
            rowKey="code"
            pagination={false}
            scroll={{ x: 'max-content' }}
          />
          {hasMore && (
            <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
              {t('field.storageLocation.batchCreatePreviewMore', {
                shown: PREVIEW_DISPLAY_LIMIT,
                total: previewItems.length,
              })}
            </Typography.Text>
          )}
        </div>
      )}
    </Modal>
  );
};