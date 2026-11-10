import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { App, Button, Flex, InputNumber, Select } from 'antd';
import { formatQuantity, formatBusinessDateOnly } from '../../../../../utils/format';
import { resolveKuaizhizaoDocumentAction } from '../../../constants/documentActionRegistry';
import { deliveryNoticeApi, type DeliveryNoticePullLine } from '../../../services/delivery-notice';
import { useInvalidateMenuBadgeCounts } from '../../../../../hooks/useInvalidateMenuBadgeCounts';
import {
  UniPullQueryModal,
  PULL_SOURCE_REFERENCE,
  isPullableScope,
  loadPullSourceReferenceOptions,
  loadPullWarehouseReferenceOptions,
  renderPullCapabilityTag,
  toUniPullQueryHttpParams,
  useUniPullQuery,
} from '../../../../../components/uni-pull-query';

const OUTBOUND_HOST_RESOURCE = 'kuaizhizao:outbound';
import { MaterialStackedCell } from '../../../../../components/uni-table/stackedPrimaryColumn';
import {
  warehouseApi,
  type OutsourceIssuePullLine,
  type SalesDeliveryNoticePullLine,
  type SalesDeliveryOrderPullLine,
  type WorkOrderPickingPullLine,
} from '../../../services/warehouse-execution';
import { getApiErrorMessage } from '../../../../../utils/errorHandler';
import {
  UniWhLocationDropdown,
  probeWarehouseHasLocations,
} from '../../../../../components/uni-wh-dropdown';
import type { OutboundQuickPullKey } from './outboundPullEntryTypes';

export type { OutboundQuickPullKey };

export type OutboundQuickPullSuccessDetail = {
  pullKey: OutboundQuickPullKey;
  createdCount?: number;
};

export type OutboundQuickPullModalsRef = {
  open: (key: OutboundQuickPullKey) => void;
};

type PullWorkOrderCandidate = WorkOrderPickingPullLine;
type PullOutsourceWoCandidate = OutsourceIssuePullLine;
type PullSalesOrderCandidate = SalesDeliveryOrderPullLine;
type PullShipmentNoticeCandidate = SalesDeliveryNoticePullLine;
type PullDeliveryNoticeCandidate = DeliveryNoticePullLine;

type OutboundQuickPullModalsProps = {
  onSuccess?: (detail?: OutboundQuickPullSuccessDetail) => void;
};

const OutboundQuickPullModals = forwardRef<OutboundQuickPullModalsRef, OutboundQuickPullModalsProps>(
  ({ onSuccess }, ref) => {
    const { t } = useTranslation();
    const { message: messageApi } = App.useApp();
    const invalidateMenuBadgeCounts = useInvalidateMenuBadgeCounts();
    const pullFromWorkOrderAction = resolveKuaizhizaoDocumentAction(t, 'outbound.pull_from_work_order');
    const pullFromSalesOrderAction = resolveKuaizhizaoDocumentAction(t, 'sales_delivery.pull_from_sales_order');
    const pullFromShipmentNoticeAction = resolveKuaizhizaoDocumentAction(t, 'sales_delivery.pull_from_shipment_notice');
    const pullFromOutsourceWorkOrderAction = resolveKuaizhizaoDocumentAction(t, 'outbound.pull_from_outsource_work_order');
    const pullFromSalesDeliveryAction = resolveKuaizhizaoDocumentAction(t, 'delivery_note.pull_from_sales_delivery');

    const pullSourceSalesOrderIdRef = useRef<number | undefined>(undefined);
    const pullSourceNoticeIdRef = useRef<number | undefined>(undefined);
    const pullSourceWorkOrderIdRef = useRef<number | undefined>(undefined);
    const pullSourceOutsourceIdRef = useRef<number | undefined>(undefined);
    const pullSourceDeliveryIdRef = useRef<number | undefined>(undefined);
    /** 销售出库取单：draft=保存为草稿；confirm=提交审核 */
    const salesDeliveryPushModeRef = useRef<'draft' | 'confirm'>('draft');
    const [pullSourceSalesOrderId, setPullSourceSalesOrderId] = useState<number | undefined>();
    const [pullSourceNoticeId, setPullSourceNoticeId] = useState<number | undefined>();
    const [pullSourceWorkOrderId, setPullSourceWorkOrderId] = useState<number | undefined>();
    const [pullSourceOutsourceId, setPullSourceOutsourceId] = useState<number | undefined>();
    const [pullSourceDeliveryId, setPullSourceDeliveryId] = useState<number | undefined>();
    const [pullSourceSalesOrderOptions, setPullSourceSalesOrderOptions] = useState<Array<{ value: number; label: string }>>([]);
    const [pullSourceNoticeOptions, setPullSourceNoticeOptions] = useState<Array<{ value: number; label: string }>>([]);
    const [pullSourceWorkOrderOptions, setPullSourceWorkOrderOptions] = useState<Array<{ value: number; label: string }>>([]);
    const [pullSourceOutsourceOptions, setPullSourceOutsourceOptions] = useState<Array<{ value: number; label: string }>>([]);
    const [pullSourceDeliveryOptions, setPullSourceDeliveryOptions] = useState<Array<{ value: number; label: string }>>([]);
    /** 销售订单取单：本次下推数量（与销售订单下推预览同契约，上限为可发货） */
    const [salesOrderPullQtys, setSalesOrderPullQtys] = useState<Record<number, number>>({});
    const [salesDeliveryPullWarehouseOptions, setSalesDeliveryPullWarehouseOptions] = useState<
      Array<{ label: string; value: number }>
    >([]);
    const [salesOrderPullLineWh, setSalesOrderPullLineWh] = useState<Record<number, number>>({});
    const [salesOrderPullLineLoc, setSalesOrderPullLineLoc] = useState<Record<number, number>>({});
    /** 仓库是否已有可用库位；false 时建单走系统「整仓」 */
    const [salesOrderPullWhHasLoc, setSalesOrderPullWhHasLoc] = useState<Record<number, boolean>>({});
    const [salesOrderPullBatchWarehouseId, setSalesOrderPullBatchWarehouseId] = useState<number | undefined>();
    const [shipmentNoticePullLineWh, setShipmentNoticePullLineWh] = useState<Record<number, number>>({});
    const [shipmentNoticePullBatchWarehouseId, setShipmentNoticePullBatchWarehouseId] = useState<
      number | undefined
    >();

    const pullDocumentScopeOptions = useMemo(
      () => [
        { label: t('components.uniPullQuery.scopePullable'), value: 'pullable' },
        { label: t('components.uniPullQuery.scopeAll'), value: 'all' },
      ],
      [t],
    );


    const isPullLineSelectable = useCallback(
      (record: { remaining_quantity?: number }) => Number(record.remaining_quantity ?? 0) > 0,
      [],
    );


    const pullFromWorkOrderQuery = useUniPullQuery<PullWorkOrderCandidate>({
      rowKey: 'id',
      selectionType: 'checkbox',
      scopeOptions: pullDocumentScopeOptions,
      defaultScope: 'pullable',
      onOpen: () => {
        pullSourceWorkOrderIdRef.current = undefined;
        setPullSourceWorkOrderId(undefined);
        void loadPullSourceReferenceOptions({
          resource: PULL_SOURCE_REFERENCE.workOrder,
          hostResource: OUTBOUND_HOST_RESOURCE,
        })
          .then(setPullSourceWorkOrderOptions)
          .catch((error: unknown) => {
            messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.wo.loadSourceFailed')));
            setPullSourceWorkOrderOptions([]);
          });
      },
      loadData: async (params) => {
        const { scope } = params;
        try {
          const listRes = await warehouseApi.productionPicking.listWorkOrderPullLines({
            ...toUniPullQueryHttpParams(params),
            work_order_id: pullSourceWorkOrderIdRef.current,
            pullable_only: isPullableScope(scope),
          });
          return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadWorkOrdersFailed')));
          return { data: [], total: 0 };
        }
      },
      isRowDisabled: (record) => !isPullLineSelectable(record),
      onConfirm: async (_keys, rows) => {
        const selectedIds = rows
          .filter((row) => isPullLineSelectable(row))
          .map((row) => Number(row.id))
          .filter((id) => id > 0);
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.wo.selectLinesFirst'));
          return;
        }
        try {
          const res = await warehouseApi.productionPicking.pullFromWorkOrderItems(selectedIds);
          messageApi.success(
            res.message ||
              t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
                source: pullFromWorkOrderAction.sourceLabel,
                target: pullFromWorkOrderAction.targetLabel,
              }),
          );
          pullFromWorkOrderQuery.closeModal();
          invalidateMenuBadgeCounts();
          onSuccess?.({
            pullKey: 'work_order',
            createdCount: res.pickings?.length ?? selectedIds.length,
          });
        } catch (error: unknown) {
          messageApi.error(
            getApiErrorMessage(
              error,
              t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
                source: pullFromWorkOrderAction.sourceLabel,
                target: pullFromWorkOrderAction.targetLabel,
              }),
            ),
          );
        }
      },
    });

    const pullFromSalesOrderQuery = useUniPullQuery<PullSalesOrderCandidate>({
      rowKey: 'id',
      selectionType: 'checkbox',
      scopeOptions: pullDocumentScopeOptions,
      defaultScope: 'pullable',
      onOpen: () => {
        pullSourceSalesOrderIdRef.current = undefined;
        setPullSourceSalesOrderId(undefined);
        setSalesOrderPullQtys({});
        setSalesOrderPullLineWh({});
        setSalesOrderPullLineLoc({});
        setSalesOrderPullWhHasLoc({});
        setSalesOrderPullBatchWarehouseId(undefined);
        void loadPullSourceReferenceOptions({
          resource: PULL_SOURCE_REFERENCE.salesOrder,
          hostResource: OUTBOUND_HOST_RESOURCE,
        })
          .then(setPullSourceSalesOrderOptions)
          .catch((error: unknown) => {
            messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadSourceFailed')));
            setPullSourceSalesOrderOptions([]);
          });
        void loadPullWarehouseReferenceOptions(OUTBOUND_HOST_RESOURCE)
          .then(setSalesDeliveryPullWarehouseOptions)
          .catch((error: unknown) => {
            messageApi.error(
              getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadWarehouseFailed')),
            );
            setSalesDeliveryPullWarehouseOptions([]);
          });
      },
      loadData: async (params) => {
        const { scope } = params;
        try {
          const listRes = await warehouseApi.salesDelivery.listSalesOrderPullLines({
            ...toUniPullQueryHttpParams(params),
            sales_order_id: pullSourceSalesOrderIdRef.current,
            pullable_only: isPullableScope(scope),
          });
          const rows = listRes?.data ?? [];
          setSalesOrderPullQtys((prev) => {
            const next = { ...prev };
            for (const row of rows) {
              const id = Number(row.id);
              if (!Number.isFinite(id) || id <= 0) continue;
              if (next[id] == null) {
                next[id] = Number(row.remaining_quantity ?? 0);
              }
            }
            return next;
          });
          return { data: rows, total: listRes?.total ?? 0 };
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadSalesOrdersFailed')));
          return { data: [], total: 0 };
        }
      },
      isRowDisabled: (record) => !isPullLineSelectable(record),
      onConfirm: async (_keys, rows) => {
        const selected = rows.filter((row) => isPullLineSelectable(row));
        if (!selected.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.soSelectLinesFirst'));
          return;
        }
        const deliveryQuantities: Record<number, number> = {};
        const lineWarehouses: Record<number, number> = {};
        const lineLocationIds: Record<number, number> = {};
        for (const row of selected) {
          const id = Number(row.id);
          const maxQty = Number(row.remaining_quantity ?? 0);
          const qty = Number(salesOrderPullQtys[id] ?? maxQty);
          if (!Number.isFinite(id) || id <= 0) continue;
          if (!Number.isFinite(qty) || qty <= 0) {
            messageApi.warning(
              t('app.kuaizhizao.salesOrder.pushQtyInvalid', {
                code: row.material_code || id,
              }),
            );
            return;
          }
          if (qty > maxQty) {
            messageApi.warning(
              t('app.kuaizhizao.salesOrder.pushQtyExceedsShippable', {
                code: row.material_code || id,
              }),
            );
            return;
          }
          const wh =
            salesOrderPullLineWh[id] ??
            (row.warehouse_id != null && Number(row.warehouse_id) > 0
              ? Number(row.warehouse_id)
              : undefined);
          if (wh == null || !(wh > 0)) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.pull.selectWarehouseForMaterial', {
                material: row.material_code || row.material_name || '-',
              }),
            );
            return;
          }
          deliveryQuantities[id] = qty;
          lineWarehouses[id] = wh;
          const loc = salesOrderPullLineLoc[id];
          if (loc != null && loc > 0) {
            lineLocationIds[id] = loc;
            continue;
          }
          let hasLoc = salesOrderPullWhHasLoc[wh];
          if (hasLoc === undefined) {
            hasLoc = await probeWarehouseHasLocations(wh);
            setSalesOrderPullWhHasLoc((prev) => ({ ...prev, [wh]: hasLoc }));
          }
          if (hasLoc) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.msg.selectLocationForMaterial', {
                material: row.material_code || row.material_name || '-',
              }),
            );
            return;
          }
        }
        const selectedIds = Object.keys(deliveryQuantities).map((k) => Number(k));
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.soSelectLinesFirst'));
          return;
        }
        try {
          const res = await warehouseApi.salesDelivery.pullFromSalesOrderItems(
            selectedIds,
            deliveryQuantities,
            {
              lineWarehouses,
              lineLocationIds,
              pushMode: salesDeliveryPushModeRef.current,
            },
          );
          messageApi.success(
            res.message ||
              t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
                source: pullFromSalesOrderAction.sourceLabel,
                target: pullFromSalesOrderAction.targetLabel,
              }),
          );
          pullFromSalesOrderQuery.closeModal();
          onSuccess?.({
            pullKey: 'sales_order',
            createdCount: res.deliveries?.length ?? selectedIds.length,
          });
        } catch (error: unknown) {
          messageApi.error(
            getApiErrorMessage(
              error,
              t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
                source: pullFromSalesOrderAction.sourceLabel,
                target: pullFromSalesOrderAction.targetLabel,
              }),
            ),
          );
        }
      },
    });

    const probeSalesOrderPullWarehouseLocations = useCallback((warehouseId: number) => {
      const wid = Number(warehouseId);
      if (!(wid > 0)) return;
      void probeWarehouseHasLocations(wid)
        .then((nextHas) => {
          setSalesOrderPullWhHasLoc((prev) => {
            if (prev[wid] === nextHas) return prev;
            return { ...prev, [wid]: nextHas };
          });
        })
        .catch(() => {
          setSalesOrderPullWhHasLoc((prev) => ({ ...prev, [wid]: true }));
        });
    }, []);

    useEffect(() => {
      if (!pullFromSalesOrderQuery.open) return;
      const rows = pullFromSalesOrderQuery.dataSource;
      if (!rows.length) return;
      const prefill: Array<{ id: number; wh: number }> = [];
      for (const row of rows) {
        const id = Number(row.id);
        if (!(id > 0) || salesOrderPullLineWh[id] != null) continue;
        const suggested = Number(row.warehouse_id);
        if (Number.isFinite(suggested) && suggested > 0) {
          prefill.push({ id, wh: suggested });
        }
      }
      if (prefill.length) {
        setSalesOrderPullLineWh((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const row of prefill) {
            if (next[row.id] != null) continue;
            next[row.id] = row.wh;
            changed = true;
          }
          return changed ? next : prev;
        });
      }
      const toProbe = new Set<number>();
      for (const row of prefill) toProbe.add(row.wh);
      for (const row of rows) {
        const id = Number(row.id);
        const wh = salesOrderPullLineWh[id] ?? Number(row.warehouse_id);
        if (Number.isFinite(wh) && wh > 0) toProbe.add(wh);
      }
      for (const wid of toProbe) probeSalesOrderPullWarehouseLocations(wid);
    }, [
      pullFromSalesOrderQuery.open,
      pullFromSalesOrderQuery.dataSource,
      probeSalesOrderPullWarehouseLocations,
      salesOrderPullLineWh,
    ]);

    const applySalesOrderPullBatchWarehouse = useCallback(
      (warehouseId: number) => {
        setSalesOrderPullBatchWarehouseId(warehouseId);
        const targetIds =
          pullFromSalesOrderQuery.selectedRowKeys.length > 0
            ? pullFromSalesOrderQuery.selectedRowKeys.map((k) => Number(k)).filter((id) => id > 0)
            : pullFromSalesOrderQuery.dataSource.map((row) => Number(row.id)).filter((id) => id > 0);
        if (!targetIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.batchWarehouseNoLines'));
          return;
        }
        setSalesOrderPullLineWh((prev) => {
          const next = { ...prev };
          for (const id of targetIds) next[id] = warehouseId;
          return next;
        });
        setSalesOrderPullLineLoc((prev) => {
          const next = { ...prev };
          for (const id of targetIds) delete next[id];
          return next;
        });
        probeSalesOrderPullWarehouseLocations(warehouseId);
        messageApi.success(
          t('app.kuaizhizao.warehouseOutbound.pull.batchWarehouseApplied', { count: targetIds.length }),
        );
      },
      [
        messageApi,
        probeSalesOrderPullWarehouseLocations,
        pullFromSalesOrderQuery.dataSource,
        pullFromSalesOrderQuery.selectedRowKeys,
        t,
      ],
    );

    const pullFromShipmentNoticeQuery = useUniPullQuery<PullShipmentNoticeCandidate>({
      rowKey: 'id',
      selectionType: 'checkbox',
      scopeOptions: pullDocumentScopeOptions,
      defaultScope: 'pullable',
      onOpen: () => {
        pullSourceNoticeIdRef.current = undefined;
        setPullSourceNoticeId(undefined);
        setShipmentNoticePullLineWh({});
        setShipmentNoticePullBatchWarehouseId(undefined);
        void loadPullSourceReferenceOptions({
          resource: PULL_SOURCE_REFERENCE.shipmentNotice,
          hostResource: OUTBOUND_HOST_RESOURCE,
        })
          .then(setPullSourceNoticeOptions)
          .catch((error: unknown) => {
            messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadSourceFailed')));
            setPullSourceNoticeOptions([]);
          });
        void loadPullWarehouseReferenceOptions(OUTBOUND_HOST_RESOURCE)
          .then(setSalesDeliveryPullWarehouseOptions)
          .catch((error: unknown) => {
            messageApi.error(
              getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadWarehouseFailed')),
            );
            setSalesDeliveryPullWarehouseOptions([]);
          });
      },
      loadData: async (params) => {
        const { scope } = params;
        try {
          const listRes = await warehouseApi.salesDelivery.listShipmentNoticePullLines({
            ...toUniPullQueryHttpParams(params),
            notice_id: pullSourceNoticeIdRef.current,
            pullable_only: isPullableScope(scope),
          });
          return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadShipmentNoticesFailed')));
          return { data: [], total: 0 };
        }
      },
      isRowDisabled: (record) => !isPullLineSelectable(record),
      onConfirm: async (_keys, rows) => {
        const selectedRows = rows.filter((row) => isPullLineSelectable(row));
        const selectedIds = selectedRows.map((row) => Number(row.id)).filter((id) => id > 0);
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.snSelectLinesFirst'));
          return;
        }
        const lineWarehouses: Record<number, number> = {};
        for (const row of selectedRows) {
          const id = Number(row.id);
          const wh =
            shipmentNoticePullLineWh[id] ??
            (row.warehouse_id != null && Number(row.warehouse_id) > 0
              ? Number(row.warehouse_id)
              : undefined);
          if (wh == null || !(wh > 0)) {
            messageApi.error(
              t('app.kuaizhizao.warehouseOutbound.pull.selectWarehouseForMaterial', {
                material: row.material_code || row.material_name || '-',
              }),
            );
            return;
          }
          lineWarehouses[id] = wh;
        }
        try {
          const res = await warehouseApi.salesDelivery.pullFromShipmentNoticeItems(selectedIds, {
            lineWarehouses,
            pushMode: salesDeliveryPushModeRef.current,
          });
          messageApi.success(
            res.message ||
              t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
                source: pullFromShipmentNoticeAction.sourceLabel,
                target: pullFromShipmentNoticeAction.targetLabel,
              }),
          );
          pullFromShipmentNoticeQuery.closeModal();
          onSuccess?.({
            pullKey: 'shipment_notice',
            createdCount: res.deliveries?.length ?? selectedIds.length,
          });
        } catch (error: unknown) {
          messageApi.error(
            getApiErrorMessage(
              error,
              t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
                source: pullFromShipmentNoticeAction.sourceLabel,
                target: pullFromShipmentNoticeAction.targetLabel,
              }),
            ),
          );
        }
      },
    });

    useEffect(() => {
      if (!pullFromShipmentNoticeQuery.open) return;
      const rows = pullFromShipmentNoticeQuery.dataSource;
      if (!rows.length) return;
      setShipmentNoticePullLineWh((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const row of rows) {
          const id = Number(row.id);
          if (!(id > 0) || next[id] != null) continue;
          const suggested = Number(row.warehouse_id);
          if (Number.isFinite(suggested) && suggested > 0) {
            next[id] = suggested;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, [pullFromShipmentNoticeQuery.open, pullFromShipmentNoticeQuery.dataSource]);

    const applyShipmentNoticePullBatchWarehouse = useCallback(
      (warehouseId: number) => {
        setShipmentNoticePullBatchWarehouseId(warehouseId);
        const targetIds =
          pullFromShipmentNoticeQuery.selectedRowKeys.length > 0
            ? pullFromShipmentNoticeQuery.selectedRowKeys.map((k) => Number(k)).filter((id) => id > 0)
            : pullFromShipmentNoticeQuery.dataSource.map((row) => Number(row.id)).filter((id) => id > 0);
        if (!targetIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.batchWarehouseNoLines'));
          return;
        }
        setShipmentNoticePullLineWh((prev) => {
          const next = { ...prev };
          for (const id of targetIds) next[id] = warehouseId;
          return next;
        });
        messageApi.success(
          t('app.kuaizhizao.warehouseOutbound.pull.batchWarehouseApplied', { count: targetIds.length }),
        );
      },
      [
        messageApi,
        pullFromShipmentNoticeQuery.dataSource,
        pullFromShipmentNoticeQuery.selectedRowKeys,
        t,
      ],
    );

    const pullFromOutsourceWorkOrderQuery = useUniPullQuery<PullOutsourceWoCandidate>({
      rowKey: 'id',
      selectionType: 'checkbox',
      scopeOptions: pullDocumentScopeOptions,
      defaultScope: 'pullable',
      onOpen: () => {
        pullSourceOutsourceIdRef.current = undefined;
        setPullSourceOutsourceId(undefined);
        void loadPullSourceReferenceOptions({
          resource: PULL_SOURCE_REFERENCE.outsourceWorkOrder,
          hostResource: OUTBOUND_HOST_RESOURCE,
        })
          .then(setPullSourceOutsourceOptions)
          .catch((error: unknown) => {
            messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.os.loadSourceFailed')));
            setPullSourceOutsourceOptions([]);
          });
      },
      loadData: async (params) => {
        const { scope } = params;
        try {
          const listRes = await warehouseApi.outsourceIssue.listWorkOrderPullLines({
            ...toUniPullQueryHttpParams(params),
            outsource_work_order_id: pullSourceOutsourceIdRef.current,
            pullable_only: isPullableScope(scope),
          });
          return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.warehouseOutbound.pull.loadOutsourceFailed')));
          return { data: [], total: 0 };
        }
      },
      isRowDisabled: (record) => !isPullLineSelectable(record),
      onConfirm: async (_keys, rows) => {
        const selectedIds = rows
          .filter((row) => isPullLineSelectable(row))
          .map((row) => Number(row.id))
          .filter((id) => id > 0);
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.warehouseOutbound.pull.os.selectLinesFirst'));
          return;
        }
        try {
          const res = await warehouseApi.outsourceIssue.pullFromWorkOrderItems(selectedIds);
          messageApi.success(
            res.message ||
              t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
                source: pullFromOutsourceWorkOrderAction.sourceLabel,
                target: pullFromOutsourceWorkOrderAction.targetLabel,
              }),
          );
          pullFromOutsourceWorkOrderQuery.closeModal();
          onSuccess();
        } catch (error: unknown) {
          messageApi.error(
            getApiErrorMessage(
              error,
              t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
                source: pullFromOutsourceWorkOrderAction.sourceLabel,
                target: pullFromOutsourceWorkOrderAction.targetLabel,
              }),
            ),
          );
        }
      },
    });

    const pullFromSalesDeliveryQuery = useUniPullQuery<PullDeliveryNoticeCandidate>({
      rowKey: 'id',
      selectionType: 'checkbox',
      scopeOptions: pullDocumentScopeOptions,
      defaultScope: 'pullable',
      onOpen: () => {
        pullSourceDeliveryIdRef.current = undefined;
        setPullSourceDeliveryId(undefined);
        void warehouseApi.salesDelivery.list({ skip: 0, limit: 100 })
          .then((res: { items?: Array<{ id?: number; delivery_code?: string }>; data?: Array<{ id?: number; delivery_code?: string }> }) => {
            const rows = res?.items ?? res?.data ?? [];
            setPullSourceDeliveryOptions(
              rows
                .filter((row) => row.id != null && row.delivery_code)
                .map((row) => ({ value: row.id!, label: String(row.delivery_code) })),
            );
          })
          .catch((error: unknown) => {
            messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.deliveryNote.pull.loadSourceFailed')));
            setPullSourceDeliveryOptions([]);
          });
      },
      loadData: async (params) => {
        const { scope } = params;
        try {
          const listRes = await deliveryNoticeApi.listSalesDeliveryPullLines({
            ...toUniPullQueryHttpParams(params),
            sales_delivery_id: pullSourceDeliveryIdRef.current,
            pullable_only: isPullableScope(scope),
          });
          return { data: listRes?.data ?? [], total: listRes?.total ?? 0 };
        } catch (error: unknown) {
          messageApi.error(getApiErrorMessage(error, t('app.kuaizhizao.deliveryNote.msg.loadListFailed')));
          return { data: [], total: 0 };
        }
      },
      isRowDisabled: (record) => !isPullLineSelectable(record),
      onConfirm: async (_keys, rows) => {
        const selectedIds = rows
          .filter((row) => isPullLineSelectable(row))
          .map((row) => Number(row.id))
          .filter((id) => id > 0);
        if (!selectedIds.length) {
          messageApi.warning(t('app.kuaizhizao.deliveryNote.pull.selectLinesFirst'));
          return;
        }
        try {
          const res = await deliveryNoticeApi.pullFromSalesDeliveryItems(selectedIds);
          messageApi.success(
            res.message ||
              t('app.kuaizhizao.shipmentNotice.createFromSourceSuccess', {
                source: pullFromSalesDeliveryAction.sourceLabel,
                target: pullFromSalesDeliveryAction.targetLabel,
              }),
          );
          pullFromSalesDeliveryQuery.closeModal();
          invalidateMenuBadgeCounts();
          onSuccess();
        } catch (error: unknown) {
          messageApi.error(
            getApiErrorMessage(
              error,
              t('app.kuaizhizao.shipmentNotice.createFromSourceFailed', {
                source: pullFromSalesDeliveryAction.sourceLabel,
                target: pullFromSalesDeliveryAction.targetLabel,
              }),
            ),
          );
        }
      },
    });

    useImperativeHandle(ref, () => ({
      open: (key: OutboundQuickPullKey) => {
        if (key === 'work_order') {
          pullFromWorkOrderQuery.openModal();
        } else if (key === 'sales_order') {
          pullFromSalesOrderQuery.openModal();
        } else if (key === 'shipment_notice') {
          pullFromShipmentNoticeQuery.openModal();
        } else if (key === 'delivery_note') {
          pullFromSalesDeliveryQuery.openModal();
        } else {
          pullFromOutsourceWorkOrderQuery.openModal();
        }
      },
    }));

    const workOrderColumns = useMemo(
      () => [
        { title: t('app.kuaizhizao.warehouseOutbound.pull.colWorkOrderCode'), dataIndex: 'work_order_code', width: 168, ellipsis: true },
        {
          title: t('app.kuaizhizao.salesOrder.materialName'),
          dataIndex: 'material_name',
          ellipsis: true,
          render: (_: unknown, record: PullWorkOrderCandidate) => (
            <MaterialStackedCell
              material_name={record.material_name}
              material_code={record.material_code}
              material_spec={record.material_spec}
            />
          ),
        },
        {
          title: t('common.quantity'),
          dataIndex: 'suggested_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippedQty'),
          dataIndex: 'pushed_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippableQty'),
          dataIndex: 'remaining_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.pull.convertStatus'),
          key: 'convert_status',
          width: 100,
          align: 'center' as const,
          render: (_: unknown, record: PullWorkOrderCandidate) =>
            renderPullCapabilityTag(
              Number(record.remaining_quantity ?? 0) > 0,
              t('app.kuaizhizao.warehouseOutbound.pull.canCreate'),
              t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
            ),
        },
      ],
      [t],
    );

    const salesOrderColumns = useMemo(
      () => [
        { title: t('app.kuaizhizao.warehouseOutbound.pull.colOrderCode'), dataIndex: 'order_code', width: 168, ellipsis: true },
        {
          title: t('app.kuaizhizao.salesOrder.materialName'),
          dataIndex: 'material_name',
          ellipsis: true,
          render: (_: unknown, record: PullSalesOrderCandidate) => (
            <MaterialStackedCell
              material_name={record.material_name}
              material_code={record.material_code}
              material_spec={record.material_spec}
            />
          ),
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.col.warehouse'),
          key: 'warehouse',
          width: 150,
          render: (_: unknown, record: PullSalesOrderCandidate) => (
            <Select
              style={{ width: '100%', minWidth: 118 }}
              size="small"
              showSearch
              optionFilterProp="label"
              placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
              value={salesOrderPullLineWh[record.id]}
              options={salesDeliveryPullWarehouseOptions}
              onChange={(value) => {
                const nextId = Number(value);
                if (!(Number.isFinite(nextId) && nextId > 0)) return;
                const rowId = Number(record.id);
                setSalesOrderPullLineWh((prev) => ({ ...prev, [rowId]: nextId }));
                setSalesOrderPullLineLoc((prev) => {
                  if (prev[rowId] == null) return prev;
                  const next = { ...prev };
                  delete next[rowId];
                  return next;
                });
                probeSalesOrderPullWarehouseLocations(nextId);
              }}
            />
          ),
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.col.location'),
          key: 'location',
          width: 168,
          render: (_: unknown, record: PullSalesOrderCandidate) => {
            const rowId = Number(record.id);
            const whId = salesOrderPullLineWh[rowId];
            if (whId != null && salesOrderPullWhHasLoc[whId] === false) {
              return t('app.kuaizhizao.warehouseOutbound.pull.wholeLocationAuto');
            }
            return (
              <UniWhLocationDropdown
                size="small"
                allowClear={false}
                warehouseId={whId}
                materialId={record.material_id}
                value={salesOrderPullLineLoc[rowId]}
                placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectLocation')}
                onChange={(nextId) => {
                  if (!Number.isFinite(rowId) || rowId <= 0) return;
                  setSalesOrderPullLineLoc((prev) => {
                    if (nextId == null || !(nextId > 0)) {
                      if (prev[rowId] == null) return prev;
                      const next = { ...prev };
                      delete next[rowId];
                      return next;
                    }
                    return { ...prev, [rowId]: nextId };
                  });
                }}
              />
            );
          },
        },
        {
          title: t('common.quantity'),
          dataIndex: 'suggested_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippedQty'),
          dataIndex: 'pushed_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippableQty'),
          dataIndex: 'remaining_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.warehouseCommon.colUnitPrice'),
          dataIndex: 'unit_price',
          width: 100,
          align: 'right' as const,
        },
        {
          title: t('app.kuaizhizao.salesOrder.taxRate'),
          dataIndex: 'tax_rate',
          width: 80,
          align: 'right' as const,
        },
        {
          title: t('app.kuaizhizao.warehouseCommon.colAmount'),
          dataIndex: 'line_amount',
          width: 110,
          align: 'right' as const,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colPushQty'),
          key: 'push_quantity',
          width: 130,
          render: (_: unknown, record: PullSalesOrderCandidate) => {
            const id = Number(record.id);
            const maxQty = Number(record.remaining_quantity ?? 0);
            const disabled = !Number.isFinite(maxQty) || maxQty <= 0;
            return (
              <InputNumber
                min={0}
                max={maxQty > 0 ? maxQty : undefined}
                step={1}
                disabled={disabled}
                style={{ width: '100%' }}
                value={Number.isFinite(id) ? salesOrderPullQtys[id] : undefined}
                onChange={(v) => {
                  if (!Number.isFinite(id) || id <= 0) return;
                  setSalesOrderPullQtys((prev) => ({
                    ...prev,
                    [id]: Number(v ?? 0),
                  }));
                }}
              />
            );
          },
        },
        { title: t('app.kuaizhizao.warehouseOutbound.col.customer'), dataIndex: 'customer_name', width: 140, ellipsis: true },
        {
          title: t('app.kuaizhizao.warehouseOutbound.pull.convertStatus'),
          key: 'convert_status',
          width: 100,
          align: 'center' as const,
          render: (_: unknown, record: PullSalesOrderCandidate) =>
            renderPullCapabilityTag(
              Number(record.remaining_quantity ?? 0) > 0,
              t('app.kuaizhizao.warehouseOutbound.pull.canCreate'),
              t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
            ),
        },
      ],
      [
        probeSalesOrderPullWarehouseLocations,
        salesDeliveryPullWarehouseOptions,
        salesOrderPullLineLoc,
        salesOrderPullLineWh,
        salesOrderPullQtys,
        salesOrderPullWhHasLoc,
        t,
      ],
    );

    const shipmentNoticeColumns = useMemo(
      () => [
        { title: t('app.kuaizhizao.warehouseOutbound.pull.colShipmentNoticeCode'), dataIndex: 'notice_code', width: 168, ellipsis: true },
        {
          title: t('app.kuaizhizao.salesOrder.materialName'),
          dataIndex: 'material_name',
          ellipsis: true,
          render: (_: unknown, record: PullShipmentNoticeCandidate) => (
            <MaterialStackedCell
              material_name={record.material_name}
              material_code={record.material_code}
              material_spec={record.material_spec}
            />
          ),
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.col.warehouse'),
          key: 'warehouse',
          width: 150,
          render: (_: unknown, record: PullShipmentNoticeCandidate) => (
            <Select
              style={{ width: '100%', minWidth: 118 }}
              size="small"
              showSearch
              optionFilterProp="label"
              placeholder={t('app.kuaizhizao.warehouseOutbound.msg.selectWarehouse')}
              value={shipmentNoticePullLineWh[record.id]}
              options={salesDeliveryPullWarehouseOptions}
              onChange={(value) => {
                const nextId = Number(value);
                if (!(Number.isFinite(nextId) && nextId > 0)) return;
                setShipmentNoticePullLineWh((prev) => ({ ...prev, [record.id]: nextId }));
              }}
            />
          ),
        },
        {
          title: t('common.quantity'),
          dataIndex: 'suggested_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippedQty'),
          dataIndex: 'pushed_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippableQty'),
          dataIndex: 'remaining_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        { title: t('app.kuaizhizao.warehouseOutbound.col.customer'), dataIndex: 'customer_name', width: 140, ellipsis: true },
        {
          title: t('app.kuaizhizao.warehouseOutbound.pull.convertStatus'),
          key: 'convert_status',
          width: 100,
          align: 'center' as const,
          render: (_: unknown, record: PullShipmentNoticeCandidate) =>
            renderPullCapabilityTag(
              Number(record.remaining_quantity ?? 0) > 0,
              t('app.kuaizhizao.warehouseOutbound.pull.canCreate'),
              t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
            ),
        },
      ],
      [salesDeliveryPullWarehouseOptions, shipmentNoticePullLineWh, t],
    );

    const outsourceColumns = useMemo(
      () => [
        { title: t('app.kuaizhizao.warehouseOutbound.pull.colOutsourceCode'), dataIndex: 'outsource_work_order_code', width: 168, ellipsis: true },
        {
          title: t('app.kuaizhizao.salesOrder.materialName'),
          dataIndex: 'material_name',
          ellipsis: true,
          render: (_: unknown, record: PullOutsourceWoCandidate) => (
            <MaterialStackedCell
              material_name={record.material_name}
              material_code={record.material_code}
              material_spec={record.material_spec}
            />
          ),
        },
        {
          title: t('common.quantity'),
          dataIndex: 'suggested_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippedQty'),
          dataIndex: 'pushed_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippableQty'),
          dataIndex: 'remaining_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        { title: t('app.kuaizhizao.warehouseOutbound.pull.colSupplier'), dataIndex: 'supplier_name', width: 140, ellipsis: true },
        {
          title: t('app.kuaizhizao.warehouseOutbound.pull.convertStatus'),
          key: 'convert_status',
          width: 100,
          align: 'center' as const,
          render: (_: unknown, record: PullOutsourceWoCandidate) =>
            renderPullCapabilityTag(
              Number(record.remaining_quantity ?? 0) > 0,
              t('app.kuaizhizao.warehouseOutbound.pull.canCreate'),
              t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
            ),
        },
      ],
      [t],
    );

    const salesDeliveryColumns = useMemo(
      () => [
        {
          title: t('app.kuaizhizao.deliveryNote.col.salesDeliveryCode'),
          dataIndex: 'delivery_code',
          width: 168,
          ellipsis: true,
        },
        {
          title: t('app.kuaizhizao.salesOrder.materialName'),
          dataIndex: 'material_name',
          ellipsis: true,
          render: (_: unknown, record: PullDeliveryNoticeCandidate) => (
            <MaterialStackedCell
              material_name={record.material_name}
              material_code={record.material_code}
              material_spec={record.material_spec}
            />
          ),
        },
        {
          title: t('common.quantity'),
          dataIndex: 'suggested_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippedQty'),
          dataIndex: 'pushed_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.salesOrder.colShippableQty'),
          dataIndex: 'remaining_quantity',
          width: 100,
          align: 'right' as const,
          render: formatQuantity,
        },
        {
          title: t('app.kuaizhizao.deliveryNote.field.customer'),
          dataIndex: 'customer_name',
          width: 140,
          ellipsis: true,
        },
        {
          title: t('app.kuaizhizao.warehouseOutbound.pull.colOutboundDate'),
          dataIndex: 'required_date',
          width: 112,
          render: (v: string) => (v ? formatBusinessDateOnly(v) : '-'),
        },
        {
          title: t('app.kuaizhizao.deliveryNote.pull.gateStatus'),
          key: 'convert_status',
          width: 100,
          align: 'center' as const,
          render: (_: unknown, record: PullDeliveryNoticeCandidate) =>
            renderPullCapabilityTag(
              Number(record.remaining_quantity ?? 0) > 0,
              t('app.kuaizhizao.deliveryNote.pull.canCreate'),
              t('app.kuaizhizao.purchaseRequisition.pull.cannotCreate'),
            ),
        },
      ],
      [t],
    );

    return (
      <>
        <UniPullQueryModal<PullWorkOrderCandidate>
          title={t('app.kuaizhizao.warehouseOutbound.pull.fromWorkOrder')}
          pullQuery={pullFromWorkOrderQuery.pullQuery}
          open={pullFromWorkOrderQuery.open}
          onCancel={pullFromWorkOrderQuery.closeModal}
          onOk={pullFromWorkOrderQuery.handleConfirm}
          rowKey="id"
          columns={workOrderColumns}
          dataSource={pullFromWorkOrderQuery.dataSource}
          loading={pullFromWorkOrderQuery.loading}
          confirmLoading={pullFromWorkOrderQuery.confirmLoading}
          selectionType={pullFromWorkOrderQuery.selectionType}
          selectedRowKeys={pullFromWorkOrderQuery.selectedRowKeys}
          selectedRows={pullFromWorkOrderQuery.selectedRows}
          onSelectedRowKeysChange={pullFromWorkOrderQuery.handleSelectedRowKeysChange}
          isRowDisabled={pullFromWorkOrderQuery.isRowDisabled}
          searchDraft={pullFromWorkOrderQuery.searchDraft}
          onSearchDraftChange={pullFromWorkOrderQuery.setSearchDraft}
          onSearchApply={pullFromWorkOrderQuery.handleSearchApply}
          onSearchClear={pullFromWorkOrderQuery.handleSearchClear}
          appliedKeyword={pullFromWorkOrderQuery.appliedKeyword}
          searchPlaceholder={t('app.kuaizhizao.warehouseOutbound.pull.wo.searchPlaceholder')}
          filterExtra={(
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t('app.kuaizhizao.warehouseOutbound.pull.wo.sourceDocPlaceholder')}
              style={{ width: 220, flexShrink: 0 }}
              value={pullSourceWorkOrderId}
              options={pullSourceWorkOrderOptions}
              onChange={(value) => {
                const nextId = Number(value);
                const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
                pullSourceWorkOrderIdRef.current = next;
                setPullSourceWorkOrderId(next);
                pullFromWorkOrderQuery.handleSelectedRowKeysChange([], []);
                pullFromWorkOrderQuery.handleSearchApply(pullFromWorkOrderQuery.appliedKeyword);
              }}
            />
          )}
          getRowLabel={(row) => [row.work_order_code, row.material_code].filter(Boolean).join(' ')}
          page={pullFromWorkOrderQuery.page}
          pageSize={pullFromWorkOrderQuery.pageSize}
          total={pullFromWorkOrderQuery.total}
          onPageChange={pullFromWorkOrderQuery.handlePageChange}
          scopeOptions={pullFromWorkOrderQuery.scopeOptions}
          scope={pullFromWorkOrderQuery.scope}
          onScopeChange={pullFromWorkOrderQuery.handleScopeChange}
          okText={t('app.kuaizhizao.warehouseOutbound.pull.wo.ok')}
          footerHint={t('app.kuaizhizao.warehouseOutbound.pull.wo.batchHint')}
        />

        <UniPullQueryModal<PullSalesOrderCandidate>
          title={pullFromSalesOrderAction.label}
          pullQuery={pullFromSalesOrderQuery.pullQuery}
          open={pullFromSalesOrderQuery.open}
          onCancel={pullFromSalesOrderQuery.closeModal}
          onOk={pullFromSalesOrderQuery.handleConfirm}
          rowKey="id"
          columns={salesOrderColumns}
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
          searchPlaceholder={t('app.kuaizhizao.warehouseOutbound.pull.searchSalesOrder')}
          filterExtra={(
            <>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder={t('app.kuaizhizao.warehouseOutbound.pull.so.sourceDocPlaceholder')}
                style={{ width: 220, flexShrink: 0 }}
                value={pullSourceSalesOrderId}
                options={pullSourceSalesOrderOptions}
                onChange={(value) => {
                  const nextId = Number(value);
                  const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
                  pullSourceSalesOrderIdRef.current = next;
                  setPullSourceSalesOrderId(next);
                  pullFromSalesOrderQuery.handleSelectedRowKeysChange([], []);
                  pullFromSalesOrderQuery.handleSearchApply(pullFromSalesOrderQuery.appliedKeyword);
                }}
              />
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder={t('app.kuaizhizao.warehouseOutbound.pull.batchWarehousePlaceholder')}
                style={{ width: 180, flexShrink: 0 }}
                value={salesOrderPullBatchWarehouseId}
                options={salesDeliveryPullWarehouseOptions}
                onChange={(value) => {
                  if (value == null) {
                    setSalesOrderPullBatchWarehouseId(undefined);
                    return;
                  }
                  const nextId = Number(value);
                  if (Number.isFinite(nextId) && nextId > 0) {
                    applySalesOrderPullBatchWarehouse(nextId);
                  }
                }}
              />
            </>
          )}
          getRowLabel={(row) => [row.order_code, row.material_code].filter(Boolean).join(' ')}
          page={pullFromSalesOrderQuery.page}
          pageSize={pullFromSalesOrderQuery.pageSize}
          total={pullFromSalesOrderQuery.total}
          onPageChange={pullFromSalesOrderQuery.handlePageChange}
          scopeOptions={pullFromSalesOrderQuery.scopeOptions}
          scope={pullFromSalesOrderQuery.scope}
          onScopeChange={pullFromSalesOrderQuery.handleScopeChange}
          okText={t('app.kuaizhizao.warehouseOutbound.pull.so.ok')}
          footerHint={t('app.kuaizhizao.warehouseOutbound.pull.warehouseLocationHint')}
          footer={(
            <Flex justify="flex-end" gap={8}>
              <Button
                onClick={pullFromSalesOrderQuery.closeModal}
                disabled={pullFromSalesOrderQuery.confirmLoading}
              >
                {t('common.cancel')}
              </Button>
              <Button
                loading={pullFromSalesOrderQuery.confirmLoading}
                onClick={() => {
                  salesDeliveryPushModeRef.current = 'draft';
                  void pullFromSalesOrderQuery.handleConfirm();
                }}
              >
                {t('components.layoutTemplates.documentFormPage.saveDraft')}
              </Button>
              <Button
                type="primary"
                loading={pullFromSalesOrderQuery.confirmLoading}
                onClick={() => {
                  salesDeliveryPushModeRef.current = 'confirm';
                  void pullFromSalesOrderQuery.handleConfirm();
                }}
              >
                {t('app.kuaizhizao.warehouseOutbound.toolbar.submitReview')}
              </Button>
            </Flex>
          )}
        />

        <UniPullQueryModal<PullShipmentNoticeCandidate>
          title={pullFromShipmentNoticeAction.label}
          pullQuery={pullFromShipmentNoticeQuery.pullQuery}
          open={pullFromShipmentNoticeQuery.open}
          onCancel={() => {
            if (pullFromShipmentNoticeQuery.confirmLoading) return;
            pullFromShipmentNoticeQuery.closeModal();
          }}
          onOk={pullFromShipmentNoticeQuery.handleConfirm}
          rowKey="id"
          columns={shipmentNoticeColumns}
          dataSource={pullFromShipmentNoticeQuery.dataSource}
          loading={pullFromShipmentNoticeQuery.loading}
          confirmLoading={pullFromShipmentNoticeQuery.confirmLoading}
          selectionType={pullFromShipmentNoticeQuery.selectionType}
          selectedRowKeys={pullFromShipmentNoticeQuery.selectedRowKeys}
          selectedRows={pullFromShipmentNoticeQuery.selectedRows}
          onSelectedRowKeysChange={pullFromShipmentNoticeQuery.handleSelectedRowKeysChange}
          isRowDisabled={pullFromShipmentNoticeQuery.isRowDisabled}
          searchDraft={pullFromShipmentNoticeQuery.searchDraft}
          onSearchDraftChange={pullFromShipmentNoticeQuery.setSearchDraft}
          onSearchApply={pullFromShipmentNoticeQuery.handleSearchApply}
          onSearchClear={pullFromShipmentNoticeQuery.handleSearchClear}
          appliedKeyword={pullFromShipmentNoticeQuery.appliedKeyword}
          searchPlaceholder={t('app.kuaizhizao.warehouseOutbound.pull.searchShipmentNotice')}
          filterExtra={(
            <>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder={t('app.kuaizhizao.warehouseOutbound.pull.sn.sourceDocPlaceholder')}
                style={{ width: 220, flexShrink: 0 }}
                value={pullSourceNoticeId}
                options={pullSourceNoticeOptions}
                onChange={(value) => {
                  const nextId = Number(value);
                  const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
                  pullSourceNoticeIdRef.current = next;
                  setPullSourceNoticeId(next);
                  pullFromShipmentNoticeQuery.handleSelectedRowKeysChange([], []);
                  pullFromShipmentNoticeQuery.handleSearchApply(pullFromShipmentNoticeQuery.appliedKeyword);
                }}
              />
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder={t('app.kuaizhizao.warehouseOutbound.pull.batchWarehousePlaceholder')}
                style={{ width: 180, flexShrink: 0 }}
                value={shipmentNoticePullBatchWarehouseId}
                options={salesDeliveryPullWarehouseOptions}
                onChange={(value) => {
                  if (value == null) {
                    setShipmentNoticePullBatchWarehouseId(undefined);
                    return;
                  }
                  const nextId = Number(value);
                  if (Number.isFinite(nextId) && nextId > 0) {
                    applyShipmentNoticePullBatchWarehouse(nextId);
                  }
                }}
              />
            </>
          )}
          getRowLabel={(row) => [row.notice_code, row.material_code].filter(Boolean).join(' ')}
          page={pullFromShipmentNoticeQuery.page}
          pageSize={pullFromShipmentNoticeQuery.pageSize}
          total={pullFromShipmentNoticeQuery.total}
          onPageChange={pullFromShipmentNoticeQuery.handlePageChange}
          scopeOptions={pullFromShipmentNoticeQuery.scopeOptions}
          scope={pullFromShipmentNoticeQuery.scope}
          onScopeChange={pullFromShipmentNoticeQuery.handleScopeChange}
          okText={t('app.kuaizhizao.warehouseOutbound.pull.sn.ok')}
          footerHint={t('app.kuaizhizao.warehouseOutbound.pull.warehouseHint')}
          footer={(
            <Flex justify="flex-end" gap={8}>
              <Button
                onClick={() => {
                  if (pullFromShipmentNoticeQuery.confirmLoading) return;
                  pullFromShipmentNoticeQuery.closeModal();
                }}
                disabled={pullFromShipmentNoticeQuery.confirmLoading}
              >
                {t('common.cancel')}
              </Button>
              <Button
                loading={pullFromShipmentNoticeQuery.confirmLoading}
                onClick={() => {
                  salesDeliveryPushModeRef.current = 'draft';
                  void pullFromShipmentNoticeQuery.handleConfirm();
                }}
              >
                {t('components.layoutTemplates.documentFormPage.saveDraft')}
              </Button>
              <Button
                type="primary"
                loading={pullFromShipmentNoticeQuery.confirmLoading}
                onClick={() => {
                  salesDeliveryPushModeRef.current = 'confirm';
                  void pullFromShipmentNoticeQuery.handleConfirm();
                }}
              >
                {t('app.kuaizhizao.warehouseOutbound.toolbar.submitReview')}
              </Button>
            </Flex>
          )}
        />

        <UniPullQueryModal<PullOutsourceWoCandidate>
          title={pullFromOutsourceWorkOrderAction.label}
          pullQuery={pullFromOutsourceWorkOrderQuery.pullQuery}
          open={pullFromOutsourceWorkOrderQuery.open}
          onCancel={pullFromOutsourceWorkOrderQuery.closeModal}
          onOk={pullFromOutsourceWorkOrderQuery.handleConfirm}
          rowKey="id"
          columns={outsourceColumns}
          dataSource={pullFromOutsourceWorkOrderQuery.dataSource}
          loading={pullFromOutsourceWorkOrderQuery.loading}
          confirmLoading={pullFromOutsourceWorkOrderQuery.confirmLoading}
          selectionType={pullFromOutsourceWorkOrderQuery.selectionType}
          selectedRowKeys={pullFromOutsourceWorkOrderQuery.selectedRowKeys}
          selectedRows={pullFromOutsourceWorkOrderQuery.selectedRows}
          onSelectedRowKeysChange={pullFromOutsourceWorkOrderQuery.handleSelectedRowKeysChange}
          isRowDisabled={pullFromOutsourceWorkOrderQuery.isRowDisabled}
          searchDraft={pullFromOutsourceWorkOrderQuery.searchDraft}
          onSearchDraftChange={pullFromOutsourceWorkOrderQuery.setSearchDraft}
          onSearchApply={pullFromOutsourceWorkOrderQuery.handleSearchApply}
          onSearchClear={pullFromOutsourceWorkOrderQuery.handleSearchClear}
          appliedKeyword={pullFromOutsourceWorkOrderQuery.appliedKeyword}
          searchPlaceholder={t('app.kuaizhizao.warehouseOutbound.pull.os.searchPlaceholder')}
          filterExtra={(
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t('app.kuaizhizao.warehouseOutbound.pull.os.sourceDocPlaceholder')}
              style={{ width: 220, flexShrink: 0 }}
              value={pullSourceOutsourceId}
              options={pullSourceOutsourceOptions}
              onChange={(value) => {
                const nextId = Number(value);
                const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
                pullSourceOutsourceIdRef.current = next;
                setPullSourceOutsourceId(next);
                pullFromOutsourceWorkOrderQuery.handleSelectedRowKeysChange([], []);
                pullFromOutsourceWorkOrderQuery.handleSearchApply(pullFromOutsourceWorkOrderQuery.appliedKeyword);
              }}
            />
          )}
          getRowLabel={(row) => [row.outsource_work_order_code, row.material_code].filter(Boolean).join(' ')}
          page={pullFromOutsourceWorkOrderQuery.page}
          pageSize={pullFromOutsourceWorkOrderQuery.pageSize}
          total={pullFromOutsourceWorkOrderQuery.total}
          onPageChange={pullFromOutsourceWorkOrderQuery.handlePageChange}
          scopeOptions={pullFromOutsourceWorkOrderQuery.scopeOptions}
          scope={pullFromOutsourceWorkOrderQuery.scope}
          onScopeChange={pullFromOutsourceWorkOrderQuery.handleScopeChange}
          okText={t('app.kuaizhizao.warehouseOutbound.pull.os.ok')}
        />

        <UniPullQueryModal<PullDeliveryNoticeCandidate>
          title={pullFromSalesDeliveryAction.label}
          pullQuery={pullFromSalesDeliveryQuery.pullQuery}
          open={pullFromSalesDeliveryQuery.open}
          onCancel={pullFromSalesDeliveryQuery.closeModal}
          onOk={pullFromSalesDeliveryQuery.handleConfirm}
          rowKey="id"
          columns={salesDeliveryColumns}
          dataSource={pullFromSalesDeliveryQuery.dataSource}
          loading={pullFromSalesDeliveryQuery.loading}
          confirmLoading={pullFromSalesDeliveryQuery.confirmLoading}
          selectionType={pullFromSalesDeliveryQuery.selectionType}
          selectedRowKeys={pullFromSalesDeliveryQuery.selectedRowKeys}
          selectedRows={pullFromSalesDeliveryQuery.selectedRows}
          onSelectedRowKeysChange={pullFromSalesDeliveryQuery.handleSelectedRowKeysChange}
          isRowDisabled={pullFromSalesDeliveryQuery.isRowDisabled}
          searchDraft={pullFromSalesDeliveryQuery.searchDraft}
          onSearchDraftChange={pullFromSalesDeliveryQuery.setSearchDraft}
          onSearchApply={pullFromSalesDeliveryQuery.handleSearchApply}
          onSearchClear={pullFromSalesDeliveryQuery.handleSearchClear}
          appliedKeyword={pullFromSalesDeliveryQuery.appliedKeyword}
          searchPlaceholder={t('app.kuaizhizao.deliveryNote.pull.searchPlaceholder')}
          filterExtra={(
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t('app.kuaizhizao.deliveryNote.pull.sourceDocPlaceholder')}
              style={{ width: 220, flexShrink: 0 }}
              value={pullSourceDeliveryId}
              options={pullSourceDeliveryOptions}
              onChange={(value) => {
                const nextId = Number(value);
                const next = Number.isFinite(nextId) && nextId > 0 ? nextId : undefined;
                pullSourceDeliveryIdRef.current = next;
                setPullSourceDeliveryId(next);
                pullFromSalesDeliveryQuery.handleSelectedRowKeysChange([], []);
                pullFromSalesDeliveryQuery.handleSearchApply(pullFromSalesDeliveryQuery.appliedKeyword);
              }}
            />
          )}
          getRowLabel={(row) => [row.delivery_code, row.material_code].filter(Boolean).join(' ')}
          page={pullFromSalesDeliveryQuery.page}
          pageSize={pullFromSalesDeliveryQuery.pageSize}
          total={pullFromSalesDeliveryQuery.total}
          onPageChange={pullFromSalesDeliveryQuery.handlePageChange}
          scopeOptions={pullFromSalesDeliveryQuery.scopeOptions}
          scope={pullFromSalesDeliveryQuery.scope}
          onScopeChange={pullFromSalesDeliveryQuery.handleScopeChange}
          okText={t('app.kuaizhizao.deliveryNote.pull.ok')}
        />
      </>
    );
  },
);

OutboundQuickPullModals.displayName = 'OutboundQuickPullModals';

export default OutboundQuickPullModals;
