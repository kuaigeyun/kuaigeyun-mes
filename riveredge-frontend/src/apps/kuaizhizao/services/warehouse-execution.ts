/**
 * 生产领料、成品入库、销售出库/退货、采购退货、补货、线边仓、倒冲、采购入库、客户来料等仓储执行 API
 */

import { apiRequest } from '../../../services/api';
import type { SalesReturnListParams, SalesReturnListResult } from './sales-return';

export type PurchaseReceiptReturnPullLine = {
  id: number;
  purchase_receipt_id: number;
  receipt_code?: string;
  purchase_order_id?: number;
  purchase_order_code?: string;
  supplier_id?: number;
  supplier_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  /** 来源单据日期（入库日） */
  document_date?: string | null;
  required_date?: string | null;
  warehouse_id?: number | null;
  warehouse_name?: string | null;
  requires_batch_number?: boolean;
  suggested_batch_number?: string | null;
  location_id?: number | null;
  suggested_location_code?: string | null;
};

export type PurchaseReturnPullLine = {
  id: number;
  order_id: number;
  order_code?: string;
  /** 单据日期（采购订单日）YYYY-MM-DD */
  document_date?: string | null;
  order_date?: string | null;
  supplier_id?: number;
  supplier_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  required_date?: string | null;
  warehouse_id?: number | null;
  warehouse_name?: string | null;
  requires_batch_number?: boolean;
  suggested_batch_number?: string | null;
  available_batches?: Array<{
    batch_number: string;
    purchase_receipt_item_id?: number;
    receipt_quantity?: number;
    location_id?: number | null;
    location_code?: string | null;
  }>;
};

export type SalesReturnOrderPullLine = {
  id: number;
  sales_order_id: number;
  order_code?: string;
  customer_id?: number;
  customer_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  required_date?: string | null;
};

export type PurchaseReceiptOrderPullLine = {
  id: number;
  order_id: number;
  order_code?: string;
  supplier_id?: number;
  supplier_name?: string;
  buyer_name?: string | null;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  suggested_aux_quantity?: number | null;
  pushed_aux_quantity?: number | null;
  remaining_aux_quantity?: number | null;
  aux_unit?: string | null;
  /** 来源单据日期（采购订单日） */
  document_date?: string | null;
  order_date?: string | null;
  required_date?: string | null;
  line_notes?: string | null;
  warehouse_id?: number | null;
  warehouse_name?: string | null;
};

export type ProductionInboundNoticePullLine = {
  id: number;
  notice_id: number;
  notice_code?: string;
  work_order_id?: number;
  work_order_code?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  notice_quantity?: number;
  max_push_quantity?: number;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  receipt_kind?: string;
  warehouse_id?: number;
  warehouse_name?: string;
};

export type PurchaseReceiptNoticePullLine = {
  id: number;
  notice_id: number;
  notice_code?: string;
  /** 单据日期（计划收货日）YYYY-MM-DD */
  document_date?: string | null;
  planned_receipt_date?: string | null;
  purchase_order_id?: number;
  purchase_order_code?: string;
  supplier_id?: number;
  supplier_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
};

export type SalesDeliveryOrderPullLine = {
  id: number;
  sales_order_id: number;
  order_code?: string;
  customer_order_no?: string | null;
  customer_id?: number;
  customer_name?: string;
  customer_contact?: string | null;
  customer_phone?: string | null;
  revenue_recognition?: string | null;
  currency_code?: string | null;
  exchange_rate?: number | null;
  shipping_address?: string | null;
  shipping_method?: string | null;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  material_model?: string | null;
  partner_material_code?: string | null;
  partner_material_name?: string | null;
  unit?: string;
  warehouse_id?: number | null;
  warehouse_name?: string | null;
  suggested_quantity?: number;
  current_stock?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  unit_price?: number;
  tax_rate?: number;
  price_type?: string;
  line_amount?: number;
  document_date?: string | null;
  order_date?: string | null;
  required_date?: string | null;
  line_notes?: string | null;
};

export type SalesDeliveryNoticePullLine = {
  id: number;
  notice_id: number;
  notice_code?: string;
  sales_order_id?: number;
  sales_order_code?: string;
  customer_id?: number;
  customer_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  warehouse_id?: number | null;
  warehouse_name?: string | null;
  suggested_quantity?: number;
  current_stock?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  price_type?: string;
};

export type WorkOrderFinishedGoodsPullLine = {
  id: number;
  work_order_id: number;
  work_order_code?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  can_push?: boolean;
  push_block_reason?: string;
};

export type ProductionReturnPullLine = {
  id: number;
  work_order_id: number;
  work_order_code?: string;
  picking_id?: number;
  picking_code?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
};

export type WorkOrderPickingPullLine = {
  id: number;
  work_order_id: number;
  work_order_code?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  material_model?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  suggested_aux_quantity?: number | null;
  pushed_aux_quantity?: number | null;
  remaining_aux_quantity?: number | null;
  aux_unit?: string | null;
  unit_conversion_rate?: number | null;
};

export type OutsourceIssuePullLine = {
  id: number;
  outsource_work_order_id: number;
  outsource_work_order_code?: string;
  supplier_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
};

export type OutsourceInboundPullLine = {
  id: number;
  outsource_work_order_id: number;
  outsource_work_order_code?: string;
  supplier_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  pull_type?: string;
};

type PullCreateResult = {
  success: boolean;
  message: string;
  pickings?: Array<{ picking_id: number; picking_code: string; work_order_id: number }>;
};

export type SalesReturnDeliveryPullLine = {
  id: number;
  sales_delivery_id: number;
  delivery_code?: string;
  sales_order_id?: number | null;
  sales_order_code?: string | null;
  customer_id?: number;
  customer_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  remaining_quantity?: number;
  required_date?: string | null;
};

/** 销售出库确认前 OQC ensure 结果 */
export interface EnsureOqcForSalesDeliveryLineSummary {
  delivery_item_id: number;
  material_id: number;
  material_code: string;
  material_name: string;
  delivery_quantity: number;
  oqc_required: boolean;
  oqc_mode?: string | null;
  plan_label?: string | null;
  inspection_id?: number | null;
  inspection_code?: string | null;
  inspection_status?: string | null;
  quality_status?: string | null;
  review_status?: string | null;
  release_decision?: string | null;
  passed: boolean;
  can_outbound: boolean;
}

export interface EnsureOqcForSalesDeliveryResult {
  can_confirm_outbound: boolean;
  requires_oqc: boolean;
  gate_enabled: boolean;
  oqc_stage_enabled: boolean;
  created_count: number;
  created_inspections: unknown[];
  pending_inspections: unknown[];
  line_summaries: EnsureOqcForSalesDeliveryLineSummary[];
  message?: string | null;
}

export const warehouseApi = {
  productionPicking: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/production-pickings', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/production-pickings', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/production-pickings/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/production-pickings/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/production-pickings/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: unknown) =>
      apiRequest(`/apps/kuaizhizao/production-pickings/${id}/confirm`, { method: 'POST', data: data ?? {} }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/production-pickings/${id}/withdraw`, { method: 'POST' }),
    submitForReview: async (id: number) =>
      apiRequest(`/core/uni-audit/production_picking/${id}/submit`, { method: 'POST' }),
    withdrawSubmit: async (id: number) =>
      apiRequest(`/core/uni-audit/production_picking/${id}/withdraw`, { method: 'POST' }),
    approve: async (id: number) =>
      apiRequest(`/core/uni-audit/production_picking/${id}/approve`, { method: 'POST' }),
    revokeApproval: async (id: number) =>
      apiRequest(`/core/uni-audit/production_picking/${id}/revoke`, { method: 'POST' }),
    getPushBinding: async () =>
      apiRequest<{
        targets?: Array<{
          target_profile: string;
          connection_code?: string;
          save_api_uuid?: string;
          push_mode?: 'auto' | 'manual';
          trigger_actions?: string[];
          destination_kind?: 'api' | 'data_source';
          data_source_uuid?: string;
          dataset_uuid?: string;
          user_saved?: boolean;
        }>;
        trigger_actions?: string[];
        connection_code?: string;
        save_api_uuid?: string;
        sync_mode?: string;
        schedule_interval_minutes?: number;
        targets_configured?: boolean;
      }>('/apps/kuaizhizao/production-pickings/push-binding'),
    savePushBinding: async (payload: {
      targets: Array<{
        target_profile: string;
        connection_code?: string;
        save_api_uuid?: string;
        push_mode?: 'auto' | 'manual';
        trigger_actions?: string[];
        destination_kind?: 'api' | 'data_source';
        data_source_uuid?: string;
        dataset_uuid?: string;
        user_saved?: boolean;
      }>;
      trigger_actions?: string[];
      connection_code?: string;
      save_api_uuid?: string;
      sync_mode?: string;
      schedule_interval_minutes?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/production-pickings/push-binding', {
        method: 'PUT',
        data: payload,
      }),
    quickPick: async (workOrderId: string) =>
      apiRequest('/apps/kuaizhizao/production-pickings/quick-pick', { method: 'POST', params: { work_order_id: workOrderId } }),
    /** 批量领料：从多个工单下推创建生产领料单 */
    batchPick: async (params: { work_order_ids: number[]; warehouse_id?: number; warehouse_name?: string }) =>
      apiRequest('/apps/kuaizhizao/production-pickings/batch-pick', {
        method: 'POST',
        params: {
          work_order_ids: params.work_order_ids,
          warehouse_id: params.warehouse_id,
          warehouse_name: params.warehouse_name,
        },
      }),
    /** 工单加载创建生产领料单（单条、带明细） */
    pullFromWorkOrder: async (data: {
      work_order_id: number;
      warehouse_id?: number;
      warehouse_name?: string;
      picker_id?: number;
      picker_name?: string;
      picking_time?: string;
      notes?: string;
      lines: Array<{
        material_id: number;
        material_code: string;
        material_name: string;
        material_unit: string;
        issue_quantity: number;
        warehouse_id?: number;
        warehouse_name?: string;
        location_id?: number;
        location_code?: string;
        batch_number?: string;
        serial_numbers?: string[];
      }>;
    }) => apiRequest('/apps/kuaizhizao/production-pickings/pull-from-work-order', { method: 'POST', data }),
    /** 获取仓库主动备料提醒列表 */
    getMaterialPrepReminders: async (params?: { skip?: number; limit?: number }) =>
      apiRequest('/apps/kuaizhizao/production-pickings/material-prep-reminders', { method: 'GET', params }),
    listWorkOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      work_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: WorkOrderPickingPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/production-pickings/work-order-pull-lines', { method: 'GET', params }),
    pullFromWorkOrderItems: async (selectedItemIds: number[]): Promise<PullCreateResult> =>
      apiRequest('/apps/kuaizhizao/production-pickings/pull-from-work-order-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
  },
  productionReturn: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/production-returns', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/production-returns', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/production-returns/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/production-returns/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/production-returns/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: any) => apiRequest(`/apps/kuaizhizao/production-returns/${id}/confirm`, { method: 'POST', data }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/production-returns/${id}/withdraw`, { method: 'POST' }),
    previewFromWorkOrder: async (workOrderId: number) =>
      apiRequest('/apps/kuaizhizao/production-returns/work-order-preview', {
        method: 'GET',
        params: { work_order_id: workOrderId },
      }),
    listPickingItemPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      work_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: ProductionReturnPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/production-returns/picking-item-pull-lines', { method: 'GET', params }),
    pullFromPickingItems: async (selectedItemIds: number[]): Promise<PullCreateResult> =>
      apiRequest('/apps/kuaizhizao/production-returns/pull-from-picking-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
  },
  materialCall: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/material-calls', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/material-calls', { method: 'POST', data }),
    /** 整单叫料：按工单齐套缺料批量生成多条叫料 */
    batchFromWorkOrder: async (data: { work_order_id: number }) =>
      apiRequest('/apps/kuaizhizao/material-calls/batch-from-work-order', { method: 'POST', data }),
    update: async (id: number, data: any) => apiRequest(`/apps/kuaizhizao/material-calls/${id}`, { method: 'PATCH', data }),
    get: async (id: number) => apiRequest(`/apps/kuaizhizao/material-calls/${id}`, { method: 'GET' }),
    cancel: async (id: number) => apiRequest(`/apps/kuaizhizao/material-calls/${id}/cancel`, { method: 'POST' }),
    previewPushProductionPicking: async (id: number) =>
      apiRequest(`/apps/kuaizhizao/material-calls/${id}/push-production-picking/preview`, { method: 'GET' }),
    pushProductionPicking: async (
      id: number,
      data: {
        material_call_id: number;
        warehouse_id?: number;
        warehouse_name?: string;
        picker_id?: number;
        picker_name?: string;
        picking_time?: string;
        notes?: string;
        lines: Array<{
          material_id: number;
          material_code: string;
          material_name: string;
          material_unit: string;
          issue_quantity: number;
          warehouse_id?: number;
          warehouse_name?: string;
          location_id?: number;
          location_code?: string;
          batch_number?: string;
          serial_numbers?: string[];
        }>;
      },
    ) => apiRequest(`/apps/kuaizhizao/material-calls/${id}/push-production-picking`, { method: 'POST', data }),
    previewPushPurchaseRequisition: async (id: number) =>
      apiRequest(`/apps/kuaizhizao/material-calls/${id}/push-purchase-requisition/preview`, { method: 'GET' }),
    pushPurchaseRequisition: async (id: number, data?: { item_ids?: number[] }) =>
      apiRequest(`/apps/kuaizhizao/material-calls/${id}/push-purchase-requisition`, {
        method: 'POST',
        data: data ?? {},
      }),
  },
  otherInbound: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/other-inbounds', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/other-inbounds', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/other-inbounds/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/other-inbounds/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/other-inbounds/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: any) => apiRequest(`/apps/kuaizhizao/other-inbounds/${id}/confirm`, { method: 'POST', data }),
    print: async (id: string, templateUuid?: string) =>
      apiRequest(`/apps/kuaizhizao/other-inbounds/${id}/print`, {
        method: 'GET',
        params: templateUuid ? { template_uuid: templateUuid } : undefined,
      }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/other-inbounds/${id}/withdraw`, { method: 'POST' }),
    /** 软删且曾为已入库、库存未冲回时，按明细扣减即时库存（幂等，成功后状态变为已取消） */
    repairInventoryAfterDelete: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/other-inbounds/${id}/repair-inventory`, { method: 'POST' }),
    getPushBinding: async () =>
      apiRequest<{
        targets?: Array<{
          target_profile: string;
          connection_code?: string;
          save_api_uuid?: string;
          push_mode?: 'auto' | 'manual';
          trigger_actions?: string[];
          destination_kind?: 'api' | 'data_source';
          data_source_uuid?: string;
          dataset_uuid?: string;
          user_saved?: boolean;
        }>;
        trigger_actions?: string[];
        connection_code?: string;
        save_api_uuid?: string;
        sync_mode?: string;
        schedule_interval_minutes?: number;
        targets_configured?: boolean;
      }>('/apps/kuaizhizao/other-inbounds/push-binding'),
    savePushBinding: async (payload: {
      targets: Array<{
        target_profile: string;
        connection_code?: string;
        save_api_uuid?: string;
        push_mode?: 'auto' | 'manual';
        trigger_actions?: string[];
        destination_kind?: 'api' | 'data_source';
        data_source_uuid?: string;
        dataset_uuid?: string;
        user_saved?: boolean;
      }>;
      trigger_actions?: string[];
      connection_code?: string;
      save_api_uuid?: string;
      sync_mode?: string;
      schedule_interval_minutes?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/other-inbounds/push-binding', {
        method: 'PUT',
        data: payload,
      }),
  },
  otherOutbound: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/other-outbounds', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/other-outbounds', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/other-outbounds/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/other-outbounds/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/other-outbounds/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: unknown) =>
      apiRequest(`/apps/kuaizhizao/other-outbounds/${id}/confirm`, { method: 'POST', data: data ?? {} }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/other-outbounds/${id}/withdraw`, { method: 'POST' }),
    print: async (id: string, templateUuid?: string) =>
      apiRequest(`/apps/kuaizhizao/other-outbounds/${id}/print`, {
        method: 'GET',
        params: templateUuid ? { template_uuid: templateUuid } : undefined,
      }),
    getPushBinding: async () =>
      apiRequest<{
        targets?: Array<{
          target_profile: string;
          connection_code?: string;
          save_api_uuid?: string;
          push_mode?: 'auto' | 'manual';
          trigger_actions?: string[];
          destination_kind?: 'api' | 'data_source';
          data_source_uuid?: string;
          dataset_uuid?: string;
          user_saved?: boolean;
        }>;
        trigger_actions?: string[];
        connection_code?: string;
        save_api_uuid?: string;
        sync_mode?: string;
        schedule_interval_minutes?: number;
        targets_configured?: boolean;
      }>('/apps/kuaizhizao/other-outbounds/push-binding'),
    savePushBinding: async (payload: {
      targets: Array<{
        target_profile: string;
        connection_code?: string;
        save_api_uuid?: string;
        push_mode?: 'auto' | 'manual';
        trigger_actions?: string[];
        destination_kind?: 'api' | 'data_source';
        data_source_uuid?: string;
        dataset_uuid?: string;
        user_saved?: boolean;
      }>;
      trigger_actions?: string[];
      connection_code?: string;
      save_api_uuid?: string;
      sync_mode?: string;
      schedule_interval_minutes?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/other-outbounds/push-binding', {
        method: 'PUT',
        data: payload,
      }),
  },
  materialBorrow: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/material-borrows', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/material-borrows', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/material-borrows/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/material-borrows/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/material-borrows/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: unknown) =>
      apiRequest(`/apps/kuaizhizao/material-borrows/${id}/confirm`, { method: 'POST', data: data ?? {} }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/material-borrows/${id}/withdraw`, { method: 'POST' }),
    print: async (id: string, templateUuid?: string) =>
      apiRequest(`/apps/kuaizhizao/material-borrows/${id}/print`, {
        method: 'GET',
        params: templateUuid ? { template_uuid: templateUuid } : undefined,
      }),
  },
  materialReturn: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/material-returns', { method: 'GET', params }),
    create: async (data: any, options?: { autoConfirm?: boolean }) =>
      apiRequest('/apps/kuaizhizao/material-returns', {
        method: 'POST',
        data,
        params: options?.autoConfirm ? { auto_confirm: true } : undefined,
      }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/material-returns/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/material-returns/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/material-returns/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: unknown) =>
      apiRequest(`/apps/kuaizhizao/material-returns/${id}/confirm`, { method: 'POST', data: data ?? {} }),
    print: async (id: string, templateUuid?: string) =>
      apiRequest(`/apps/kuaizhizao/material-returns/${id}/print`, {
        method: 'GET',
        params: templateUuid ? { template_uuid: templateUuid } : undefined,
      }),
  },
  finishedGoodsReceipt: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/finished-goods-receipts', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/finished-goods-receipts', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/finished-goods-receipts/${id}`, { method: 'PUT', data }),
    /** POST /delete：避免部分环境对 DELETE 返回 405 */
    delete: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/finished-goods-receipts/${id}/delete`, { method: 'POST' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/finished-goods-receipts/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: any) => apiRequest(`/apps/kuaizhizao/finished-goods-receipts/${id}/confirm`, { method: 'POST', data }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/finished-goods-receipts/${id}/withdraw`, { method: 'POST' }),
    getPushBinding: async () =>
      apiRequest<{
        targets?: Array<{
          target_profile: string;
          connection_code?: string;
          save_api_uuid?: string;
          push_mode?: 'auto' | 'manual';
          trigger_actions?: string[];
          destination_kind?: 'api' | 'data_source';
          data_source_uuid?: string;
          dataset_uuid?: string;
          user_saved?: boolean;
        }>;
        trigger_actions?: string[];
        connection_code?: string;
        save_api_uuid?: string;
        sync_mode?: string;
        schedule_interval_minutes?: number;
        targets_configured?: boolean;
      }>('/apps/kuaizhizao/finished-goods-receipts/push-binding'),
    savePushBinding: async (payload: {
      targets: Array<{
        target_profile: string;
        connection_code?: string;
        save_api_uuid?: string;
        push_mode?: 'auto' | 'manual';
        trigger_actions?: string[];
        destination_kind?: 'api' | 'data_source';
        data_source_uuid?: string;
        dataset_uuid?: string;
        user_saved?: boolean;
      }>;
      trigger_actions?: string[];
      connection_code?: string;
      save_api_uuid?: string;
      sync_mode?: string;
      schedule_interval_minutes?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/push-binding', {
        method: 'PUT',
        data: payload,
      }),
    previewBlankFromWorkOrders: async (work_order_ids: number[]) =>
      apiRequest<{
        items: Array<{
          work_order_id: number;
          work_order_code: string;
          work_order_quantity: number;
          received_quantity: number;
          receipt_quantity: number;
          material_id: number;
          material_code: string;
          material_name: string;
          material_spec?: string;
          material_unit: string;
        }>;
        message?: string;
      }>('/apps/kuaizhizao/finished-goods-receipts/preview-blank-from-work-orders', {
        method: 'POST',
        data: { work_order_ids },
      }),
    /** 批量入库：从多个工单下推创建成品入库单 */
    batchReceipt: async (params: {
      work_order_ids: number[];
      warehouse_id?: number;
      warehouse_name?: string;
      receipt_code?: string;
      receipt_quantity?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/batch-receipt', {
        method: 'POST',
        params: {
          work_order_ids: params.work_order_ids,
          warehouse_id: params.warehouse_id,
          warehouse_name: params.warehouse_name,
          receipt_code: params.receipt_code,
          receipt_quantity: params.receipt_quantity,
        },
      }),
    previewFromWorkOrder: async (workOrderId: number) =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/work-order-preview', {
        method: 'GET',
        params: { work_order_id: workOrderId },
      }),
    listWorkOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      work_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: WorkOrderFinishedGoodsPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/work-order-pull-lines', { method: 'GET', params }),
    pullFromWorkOrders: async (selectedItemIds: number[]): Promise<PullCreateResult> =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/pull-from-work-orders', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
    listProductionInboundNoticePullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      notice_id?: number;
      pullable_only?: boolean;
      receipt_kind?: string;
    }): Promise<{ data: ProductionInboundNoticePullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/production-inbound-notice-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromProductionInboundNoticeItems: async (
      selectedItemIds: number[],
    ): Promise<{
      success: boolean;
      message?: string;
      notices?: Array<{
        notice_id?: number;
        notice_code?: string;
        finished_goods_receipt_code?: string;
        semi_finished_goods_receipt_code?: string;
      }>;
    }> =>
      apiRequest('/apps/kuaizhizao/finished-goods-receipts/pull-from-production-inbound-notice-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
  },
  semiFinishedGoodsReceipt: {
    list: async (params?: any) =>
      apiRequest('/apps/kuaizhizao/semi-finished-goods-receipts', { method: 'GET', params }),
    create: async (data: any) =>
      apiRequest('/apps/kuaizhizao/semi-finished-goods-receipts', { method: 'POST', data }),
    update: async (id: string, data: any) =>
      apiRequest(`/apps/kuaizhizao/semi-finished-goods-receipts/${id}`, { method: 'PUT', data }),
    delete: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/semi-finished-goods-receipts/${id}/delete`, { method: 'POST' }),
    get: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/semi-finished-goods-receipts/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: any) =>
      apiRequest(`/apps/kuaizhizao/semi-finished-goods-receipts/${id}/confirm`, { method: 'POST', data }),
    withdraw: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/semi-finished-goods-receipts/${id}/withdraw`, { method: 'POST' }),
  },
  salesDelivery: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/sales-deliveries', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/sales-deliveries', { method: 'POST', data }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/sales-deliveries/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/sales-deliveries/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/sales-deliveries/${id}`, { method: 'GET' }),
    ensureOqc: async (id: string) =>
      apiRequest<EnsureOqcForSalesDeliveryResult>(
        `/apps/kuaizhizao/sales-deliveries/${id}/ensure-oqc`,
        { method: 'POST' },
      ),
    confirm: async (
      id: string,
      data?: {
        item_batches?: { item_id: number; batch_no: string }[];
        delivery_time?: string;
        deliverer_id?: number;
        deliverer_name?: string;
        items?: unknown[];
        warehouse_id?: number;
        warehouse_name?: string;
        notes?: string;
      },
    ) => apiRequest(`/apps/kuaizhizao/sales-deliveries/${id}/confirm`, { method: 'POST', data: data ?? {} }),
    getPushBinding: async () =>
      apiRequest<{
        targets?: Array<{
          target_profile: string;
          connection_code?: string;
          save_api_uuid?: string;
          push_mode?: 'auto' | 'manual';
          trigger_actions?: string[];
          destination_kind?: 'api' | 'data_source';
          data_source_uuid?: string;
          dataset_uuid?: string;
          user_saved?: boolean;
        }>;
        trigger_actions?: string[];
        connection_code?: string;
        save_api_uuid?: string;
        sync_mode?: string;
        schedule_interval_minutes?: number;
        targets_configured?: boolean;
      }>('/apps/kuaizhizao/sales-deliveries/push-binding'),
    savePushBinding: async (payload: {
      targets: Array<{
        target_profile: string;
        connection_code?: string;
        save_api_uuid?: string;
        push_mode?: 'auto' | 'manual';
        trigger_actions?: string[];
        destination_kind?: 'api' | 'data_source';
        data_source_uuid?: string;
        dataset_uuid?: string;
        user_saved?: boolean;
      }>;
      trigger_actions?: string[];
      connection_code?: string;
      save_api_uuid?: string;
      sync_mode?: string;
      schedule_interval_minutes?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/sales-deliveries/push-binding', {
        method: 'PUT',
        data: payload,
      }),
    withdraw: async (id: string) => apiRequest(`/apps/kuaizhizao/sales-deliveries/${id}/withdraw`, { method: 'POST' }),
    commit: async (id: number) =>
      apiRequest(`/core/uni-audit/sales_delivery/${id}/submit`, { method: 'POST' }),
    submitForReview: async (id: number) =>
      apiRequest(`/core/uni-audit/sales_delivery/${id}/submit_review`, { method: 'POST' }),
    withdrawSubmit: async (id: number) =>
      apiRequest(`/core/uni-audit/sales_delivery/${id}/withdraw`, { method: 'POST' }),
    approve: async (id: number) =>
      apiRequest(`/core/uni-audit/sales_delivery/${id}/approve`, { method: 'POST' }),
    revokeApproval: async (id: number) =>
      apiRequest(`/core/uni-audit/sales_delivery/${id}/revoke`, { method: 'POST' }),
    import: async (data: any[][]) => apiRequest('/apps/kuaizhizao/sales-deliveries/import', { method: 'POST', data: { data } }),
    export: async (params?: any) =>
      apiRequest('/apps/kuaizhizao/sales-deliveries/export', { method: 'GET', params, responseType: 'blob' }),
    print: async (id: string, templateUuid?: string) =>
      apiRequest(`/apps/kuaizhizao/sales-deliveries/${id}/print`, {
        method: 'GET',
        params: templateUuid ? { template_uuid: templateUuid } : undefined,
      }),
    pullFromSalesOrder: async (data: {
      sales_order_id: number;
      delivery_quantities?: Record<number, number>;
      warehouse_id?: number;
      warehouse_name?: string;
      line_warehouses?: Record<number, number>;
    }) => apiRequest('/apps/kuaizhizao/sales-deliveries/pull-from-sales-order', { method: 'POST', data }),
    pullFromSalesForecast: async (data: {
      sales_forecast_id: number;
      delivery_quantities?: Record<number, number>;
      warehouse_id: number;
      warehouse_name?: string;
    }) => apiRequest('/apps/kuaizhizao/sales-deliveries/pull-from-sales-forecast', { method: 'POST', data }),
    listSalesOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      date_from?: string;
      date_to?: string;
      sales_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: SalesDeliveryOrderPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/sales-deliveries/sales-order-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromSalesOrderItems: async (
      selectedItemIds: number[],
      deliveryQuantities?: Record<number, number>,
      options?: {
        lineWarehouses?: Record<number, number>;
        lineLocationIds?: Record<number, number>;
        pushMode?: 'draft' | 'confirm';
      },
    ): Promise<{
      success: boolean;
      message: string;
      delivery_id?: number;
      delivery_code?: string;
      deliveries?: Array<{ delivery_id: number; delivery_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/sales-deliveries/pull-from-sales-order-items', {
        method: 'POST',
        data: {
          selected_item_ids: selectedItemIds,
          ...(deliveryQuantities ? { delivery_quantities: deliveryQuantities } : {}),
          ...(options?.lineWarehouses && Object.keys(options.lineWarehouses).length > 0
            ? { line_warehouses: options.lineWarehouses }
            : {}),
          ...(options?.lineLocationIds && Object.keys(options.lineLocationIds).length > 0
            ? { line_location_ids: options.lineLocationIds }
            : {}),
          push_mode: options?.pushMode ?? 'draft',
        },
      }),
    listShipmentNoticePullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      notice_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: SalesDeliveryNoticePullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/sales-deliveries/shipment-notice-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromShipmentNoticeItems: async (
      selectedItemIds: number[],
      options?: {
        lineWarehouses?: Record<number, number>;
        pushMode?: 'draft' | 'confirm';
      },
    ): Promise<{
      success: boolean;
      message: string;
      delivery_id?: number;
      delivery_code?: string;
      deliveries?: Array<{ delivery_id: number; delivery_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/sales-deliveries/pull-from-shipment-notice-items', {
        method: 'POST',
        data: {
          selected_item_ids: selectedItemIds,
          ...(options?.lineWarehouses && Object.keys(options.lineWarehouses).length > 0
            ? { line_warehouses: options.lineWarehouses }
            : {}),
          push_mode: options?.pushMode ?? 'draft',
        },
      }),
  },
  wavePicking: {
    generate: async (data: { picking_ids: number[] }) =>
      apiRequest('/apps/kuaizhizao/wave-pickings/generate', { method: 'POST', data }),
  },
  salesReturn: {
    list: async (params?: SalesReturnListParams) =>
      apiRequest<SalesReturnListResult>('/apps/kuaizhizao/sales-returns', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/sales-returns', { method: 'POST', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/sales-returns/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/sales-returns/${id}`, { method: 'GET' }),
    update: async (id: string, data: any) =>
      apiRequest(`/apps/kuaizhizao/sales-returns/${id}`, { method: 'PUT', data }),
    confirm: async (id: string, data?: any) => apiRequest(`/apps/kuaizhizao/sales-returns/${id}/confirm`, { method: 'POST', data }),
    withdraw: async (id: string) => apiRequest(`/apps/kuaizhizao/sales-returns/${id}/withdraw`, { method: 'POST' }),
    pullFromSalesOrder: async (data: {
      sales_order_id: number;
      warehouse_id: number;
      warehouse_name?: string;
      return_quantities?: Record<number, number>;
      batch_numbers?: Record<number, string>;
      return_code?: string;
    }) => apiRequest('/apps/kuaizhizao/sales-returns/pull-from-sales-order', { method: 'POST', data }),
    previewFromSalesOrder: async (salesOrderId: number) =>
      apiRequest('/apps/kuaizhizao/sales-returns/sales-order-preview', {
        method: 'GET',
        params: { sales_order_id: salesOrderId },
      }),
    pullFromSalesDelivery: async (data: {
      sales_delivery_id: number;
      warehouse_id: number;
      warehouse_name?: string;
      return_quantities?: Record<number, number>;
      return_code?: string;
    }) => apiRequest('/apps/kuaizhizao/sales-returns/pull-from-sales-delivery', { method: 'POST', data }),
    previewFromSalesDelivery: async (salesDeliveryId: number) =>
      apiRequest('/apps/kuaizhizao/sales-returns/sales-delivery-preview', {
        method: 'GET',
        params: { sales_delivery_id: salesDeliveryId },
      }),
    listCustomerOutboundBatches: async (params: { customer_id: number; material_id?: number }) =>
      apiRequest('/apps/kuaizhizao/sales-returns/customer-outbound-batches', {
        method: 'GET',
        params,
      }),
    listSalesOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      sales_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: SalesReturnOrderPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/sales-returns/sales-order-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromSalesOrderItems: async (
      selectedItemIds: number[],
    ): Promise<{
      success: boolean;
      message: string;
      return_id?: number;
      return_code?: string;
      returns?: Array<{ return_id: number; return_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/sales-returns/pull-from-sales-order-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
    listSalesDeliveryPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      sales_delivery_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: SalesReturnDeliveryPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/sales-returns/sales-delivery-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromSalesDeliveryItems: async (
      selectedItemIds: number[],
    ): Promise<{
      success: boolean;
      message: string;
      return_id?: number;
      return_code?: string;
      returns?: Array<{ return_id: number; return_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/sales-returns/pull-from-sales-delivery-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
  },
  purchaseReturn: {
    list: async (params?: import('./purchase-return').PurchaseReturnListParams): Promise<import('./purchase-return').PurchaseReturnListResult> =>
      apiRequest('/apps/kuaizhizao/purchase-returns', { method: 'GET', params }),
    statistics: async () =>
      apiRequest<{
        total_count: number;
        pending_count: number;
        done_count: number;
        cancelled_count: number;
        trend_total: number[];
        trend_pending: number[];
        trend_done: number[];
        trend_cancelled: number[];
      }>('/apps/kuaizhizao/purchase-returns/statistics', { method: 'GET' }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/purchase-returns', { method: 'POST', data }),
    update: async (id: string, data: any) =>
      apiRequest(`/apps/kuaizhizao/purchase-returns/${id}`, { method: 'PUT', data }),
    delete: async (id: string) => apiRequest(`/apps/kuaizhizao/purchase-returns/${id}`, { method: 'DELETE' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/purchase-returns/${id}`, { method: 'GET' }),
    confirm: async (id: string) => apiRequest(`/apps/kuaizhizao/purchase-returns/${id}/confirm`, { method: 'POST' }),
    generateRedPayable: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/purchase-returns/${id}/generate-red-payable`, { method: 'POST' }),
    withdraw: async (id: string) => apiRequest(`/apps/kuaizhizao/purchase-returns/${id}/withdraw`, { method: 'POST' }),
    pullFromPurchaseOrder: async (data: {
      purchase_order_id: number;
      warehouse_id: number;
      warehouse_name?: string;
      return_quantities?: Record<number, number>;
    }) => apiRequest('/apps/kuaizhizao/purchase-returns/pull-from-purchase-order', { method: 'POST', data }),
    listPurchaseOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: PurchaseReturnPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/purchase-returns/purchase-order-pull-lines', {
        method: 'GET',
        params,
      }),
    listPurchaseReceiptPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      purchase_receipt_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: PurchaseReceiptReturnPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/purchase-returns/purchase-receipt-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromPurchaseReceiptItems: async (
      selectedItemIds: number[],
      options?: {
        lineBatches?: Record<number, string>;
        lineWarehouses?: Record<number, number>;
        lineQuantities?: Record<number, number>;
        lineLocationCodes?: Record<number, string>;
      },
    ): Promise<{
      success: boolean;
      message: string;
      return_id?: number;
      return_code?: string;
      returns?: Array<{ return_id: number; return_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/purchase-returns/pull-from-purchase-receipt-items', {
        method: 'POST',
        data: {
          selected_item_ids: selectedItemIds,
          ...(options?.lineBatches && Object.keys(options.lineBatches).length
            ? { line_batches: options.lineBatches }
            : {}),
          ...(options?.lineWarehouses && Object.keys(options.lineWarehouses).length > 0
            ? { line_warehouses: options.lineWarehouses }
            : {}),
          ...(options?.lineQuantities && Object.keys(options.lineQuantities).length > 0
            ? { line_quantities: options.lineQuantities }
            : {}),
          ...(options?.lineLocationCodes && Object.keys(options.lineLocationCodes).length > 0
            ? { line_location_codes: options.lineLocationCodes }
            : {}),
        },
      }),
    pullFromPurchaseOrderItems: async (
      selectedItemIds: number[],
      options?: {
        lineBatches?: Record<number, string>;
        lineWarehouses?: Record<number, number>;
        lineLocationCodes?: Record<number, string>;
      },
    ): Promise<{
      success: boolean;
      message: string;
      return_id?: number;
      return_code?: string;
      returns?: Array<{ return_id: number; return_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/purchase-returns/pull-from-purchase-order-items', {
        method: 'POST',
        data: {
          selected_item_ids: selectedItemIds,
          ...(options?.lineBatches && Object.keys(options.lineBatches).length
            ? { line_batches: options.lineBatches }
            : {}),
          ...(options?.lineWarehouses && Object.keys(options.lineWarehouses).length > 0
            ? { line_warehouses: options.lineWarehouses }
            : {}),
          ...(options?.lineLocationCodes && Object.keys(options.lineLocationCodes).length > 0
            ? { line_location_codes: options.lineLocationCodes }
            : {}),
        },
      }),
  },
  replenishmentSuggestion: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/replenishment-suggestions', { method: 'GET', params }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/replenishment-suggestions/${id}`, { method: 'GET' }),
    generateFromAlerts: async (data?: { alert_ids?: number[] }) =>
      apiRequest<{
        items: any[];
        created: number;
        skipped_existing: number;
        skipped_zero_qty: number;
      }>('/apps/kuaizhizao/replenishment-suggestions/generate-from-alerts', { method: 'POST', data: data || {} }),
    generateFromDemandComputation: async (data: { demand_computation_id: number }) =>
      apiRequest<{
        items: any[];
        created: number;
        skipped_existing: number;
        skipped_zero_qty: number;
      }>('/apps/kuaizhizao/replenishment-suggestions/generate-from-demand-computation', {
        method: 'POST',
        data,
      }),
    draftPurchaseRequisition: async (suggestion_ids: number[]) =>
      apiRequest<{
        target_type: 'purchase_requisition';
        source_type: 'replenishment_suggestion';
        create_payload: Record<string, unknown>;
        document_flow: Record<string, unknown>;
      }>('/apps/kuaizhizao/replenishment-suggestions/draft-purchase-requisition', {
        method: 'POST',
        data: { suggestion_ids },
      }),
    draftPurchaseOrders: async (suggestion_ids: number[]) =>
      apiRequest<{
        target_type: 'purchase_order';
        source_type: 'replenishment_suggestion';
        drafts: Array<{
          create_payload: Record<string, unknown>;
          document_flow: Record<string, unknown>;
          supplier_id?: number;
        }>;
      }>('/apps/kuaizhizao/replenishment-suggestions/draft-purchase-orders', {
        method: 'POST',
        data: { suggestion_ids },
      }),
    previewPushToPurchaseRequisition: async (suggestion_ids: number[]) =>
      apiRequest('/apps/kuaizhizao/replenishment-suggestions/push-to-purchase-requisition/preview', {
        method: 'POST',
        data: { suggestion_ids },
      }),
    pushToPurchaseRequisition: async (suggestion_ids: number[]) =>
      apiRequest('/apps/kuaizhizao/replenishment-suggestions/push-to-purchase-requisition', {
        method: 'POST',
        data: { suggestion_ids },
      }),
    previewPushToPurchaseOrder: async (suggestion_ids: number[]) =>
      apiRequest('/apps/kuaizhizao/replenishment-suggestions/push-to-purchase-order/preview', {
        method: 'POST',
        data: { suggestion_ids },
      }),
    pushToPurchaseOrder: async (suggestion_ids: number[]) =>
      apiRequest('/apps/kuaizhizao/replenishment-suggestions/push-to-purchase-order', {
        method: 'POST',
        data: { suggestion_ids },
      }),
    process: async (id: string, data: { status: string; processing_notes?: string }) =>
      apiRequest(`/apps/kuaizhizao/replenishment-suggestions/${id}/process`, { method: 'POST', data }),
    statistics: async () => apiRequest('/apps/kuaizhizao/replenishment-suggestions/statistics', { method: 'GET' }),
  },
  lineSideWarehouse: {
    listWarehouses: async () => apiRequest('/apps/kuaizhizao/line-side-warehouse/warehouses', { method: 'GET' }),
    listInventory: async (params?: {
      warehouse_id?: number;
      material_code?: string;
      material_name?: string;
      skip?: number;
      limit?: number;
    }) => apiRequest<{ items: any[]; total: number }>('/apps/kuaizhizao/line-side-warehouse/inventory', { method: 'GET', params }),
  },
  backflushRecords: {
    list: async (params?: {
      work_order_code?: string;
      material_code?: string;
      status?: string;
      skip?: number;
      limit?: number;
    }) => apiRequest<{ items: any[]; total: number }>('/apps/kuaizhizao/backflush-records', { method: 'GET', params }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/backflush-records/${id}`, { method: 'GET' }),
    retry: async (id: string) =>
      apiRequest<{ message: string; success: boolean }>(`/apps/kuaizhizao/backflush-records/${id}/retry`, { method: 'POST' }),
  },
  purchaseReceipt: {
    list: async (params?: any) => apiRequest('/apps/kuaizhizao/purchase-receipts', { method: 'GET', params }),
    create: async (data: any) => apiRequest('/apps/kuaizhizao/purchase-receipts', { method: 'POST', data }),
    pullFromReceiptNotice: async (data: { receipt_notice_id: number }) =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/pull-from-receipt-notice', { method: 'POST', data }),
    listPurchaseOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: PurchaseReceiptOrderPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/purchase-order-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromPurchaseOrderItems: async (
      selectedItemIds: number[],
      options?: { lineWarehouses?: Record<number, number> },
    ): Promise<{
      success: boolean;
      message: string;
      receipt_id?: number;
      receipt_code?: string;
      receipts?: Array<{ receipt_id: number; receipt_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/pull-from-purchase-order-items', {
        method: 'POST',
        data: {
          selected_item_ids: selectedItemIds,
          ...(options?.lineWarehouses && Object.keys(options.lineWarehouses).length > 0
            ? { line_warehouses: options.lineWarehouses }
            : {}),
        },
      }),
    listReceiptNoticePullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      notice_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: PurchaseReceiptNoticePullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/receipt-notice-pull-lines', {
        method: 'GET',
        params,
      }),
    pullFromReceiptNoticeItems: async (
      selectedItemIds: number[],
    ): Promise<{
      success: boolean;
      message: string;
      receipt_id?: number;
      receipt_code?: string;
      receipts?: Array<{ receipt_id: number; receipt_code: string }>;
    }> =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/pull-from-receipt-notice-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
    update: async (id: string, data: any) => apiRequest(`/apps/kuaizhizao/purchase-receipts/${id}`, { method: 'PUT', data }),
    /** POST /delete：避免部分环境对 DELETE 返回 405 */
    delete: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/purchase-receipts/${id}/delete`, { method: 'POST' }),
    get: async (id: string) => apiRequest(`/apps/kuaizhizao/purchase-receipts/${id}`, { method: 'GET' }),
    confirm: async (id: string, data?: any) => apiRequest(`/apps/kuaizhizao/purchase-receipts/${id}/confirm`, { method: 'POST', data }),
    commit: async (id: number) =>
      apiRequest(`/core/uni-audit/purchase_receipt/${id}/submit`, { method: 'POST' }),
    submitForReview: async (id: number) =>
      apiRequest(`/core/uni-audit/purchase_receipt/${id}/submit_review`, { method: 'POST' }),
    withdrawSubmit: async (id: number) =>
      apiRequest(`/core/uni-audit/purchase_receipt/${id}/withdraw`, { method: 'POST' }),
    approve: async (id: number) =>
      apiRequest(`/core/uni-audit/purchase_receipt/${id}/approve`, { method: 'POST' }),
    revokeApproval: async (id: number) =>
      apiRequest(`/core/uni-audit/purchase_receipt/${id}/revoke`, { method: 'POST' }),
    withdraw: async (id: string) => apiRequest(`/apps/kuaizhizao/purchase-receipts/${id}/withdraw`, { method: 'POST' }),
    getPushBinding: async () =>
      apiRequest<{
        targets?: Array<{
          target_profile: string;
          connection_code?: string;
          save_api_uuid?: string;
          push_mode?: 'auto' | 'manual';
          push_enabled?: boolean;
          trigger_actions?: string[];
          destination_kind?: 'api' | 'data_source';
          data_source_uuid?: string;
          dataset_uuid?: string;
          user_saved?: boolean;
        }>;
        trigger_actions?: string[];
        connection_code?: string;
        save_api_uuid?: string;
        sync_mode?: string;
        schedule_interval_minutes?: number;
        targets_configured?: boolean;
      }>('/apps/kuaizhizao/purchase-receipts/push-binding'),
    savePushBinding: async (payload: {
      targets: Array<{
        target_profile: string;
        push_enabled?: boolean;
        connection_code?: string;
        save_api_uuid?: string;
        push_mode?: 'auto' | 'manual';
        trigger_actions?: string[];
        destination_kind?: 'api' | 'data_source';
        data_source_uuid?: string;
        dataset_uuid?: string;
        user_saved?: boolean;
      }>;
      trigger_actions?: string[];
      connection_code?: string;
      save_api_uuid?: string;
      sync_mode?: string;
      schedule_interval_minutes?: number;
    }) =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/push-binding', {
        method: 'PUT',
        data: payload,
      }),
    import: async (data: any[][]) =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/import', { method: 'POST', data: { data } }),
    export: async (params?: any) =>
      apiRequest('/apps/kuaizhizao/purchase-receipts/export', { method: 'GET', params, responseType: 'blob' }),
  },
  customerMaterialRegistration: {
    parseBarcode: async (data: { barcode: string; barcode_type?: string; customer_id?: number }) =>
      apiRequest('/apps/kuaizhizao/inventory/customer-material-registration/parse-barcode', { method: 'POST', data }),
    list: async (params?: {
      skip?: number;
      limit?: number;
      customer_id?: number;
      status?: string;
      registration_date_start?: string;
      registration_date_end?: string;
    }) =>
      apiRequest('/apps/kuaizhizao/inventory/customer-material-registration', { method: 'GET', params }),
    create: async (data: any) =>
      apiRequest('/apps/kuaizhizao/inventory/customer-material-registration', { method: 'POST', data }),
    get: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/inventory/customer-material-registration/${id}`, { method: 'GET' }),
  },
  barcodeMappingRule: {
    list: async (params?: { skip?: number; limit?: number; customer_id?: number; is_enabled?: boolean }) =>
      apiRequest('/apps/kuaizhizao/inventory/customer-material-registration/mapping-rules', { method: 'GET', params }),
    create: async (data: any) =>
      apiRequest('/apps/kuaizhizao/inventory/customer-material-registration/mapping-rules', { method: 'POST', data }),
    get: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/inventory/customer-material-registration/mapping-rules/${id}`, { method: 'GET' }),
    update: async (id: string, data: any) =>
      apiRequest(`/apps/kuaizhizao/inventory/customer-material-registration/mapping-rules/${id}`, { method: 'PUT', data }),
    delete: async (id: string) =>
      apiRequest(`/apps/kuaizhizao/inventory/customer-material-registration/mapping-rules/${id}`, { method: 'DELETE' }),
  },
  outsourceIssue: {
    listWorkOrderPullLines: async (params: {
      skip?: number;
      limit?: number;
      keyword?: string;
      outsource_work_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: OutsourceIssuePullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/outsource-issues/work-order-pull-lines', { method: 'GET', params }),
    pullFromWorkOrderItems: async (selectedItemIds: number[]): Promise<PullCreateResult> =>
      apiRequest('/apps/kuaizhizao/outsource-issues/pull-from-work-order-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds },
      }),
  },
  outsourceInbound: {
    listPullLines: async (params: {
      pull_type: string;
      skip?: number;
      limit?: number;
      keyword?: string;
      outsource_work_order_id?: number;
      pullable_only?: boolean;
    }): Promise<{ data: OutsourceInboundPullLine[]; total: number }> =>
      apiRequest('/apps/kuaizhizao/outsource-inbound/pull-lines', { method: 'GET', params }),
    pullFromItems: async (selectedItemIds: number[], pullType: string): Promise<PullCreateResult> =>
      apiRequest('/apps/kuaizhizao/outsource-inbound/pull-from-items', {
        method: 'POST',
        data: { selected_item_ids: selectedItemIds, pull_type: pullType },
      }),
  },
};
