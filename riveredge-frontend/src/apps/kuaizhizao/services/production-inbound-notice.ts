/**
 * 生产入库通知 API
 */

import { apiRequest } from '../../../services/api';
import type { ActionCapability } from './receipt-notice';
import type { AuditPhaseRecord } from '../../../components/uni-audit/AuditPhaseBadge';

export interface ProductionInboundNoticeCapabilities {
  update?: ActionCapability;
  delete?: ActionCapability;
  notify?: ActionCapability;
  withdraw?: ActionCapability;
  print?: ActionCapability;
  submit?: ActionCapability;
  withdraw_submit?: ActionCapability;
  approve?: ActionCapability;
  revoke_approval?: ActionCapability;
}

export interface ProductionInboundNotice extends AuditPhaseRecord {
  id?: number;
  notice_code?: string;
  work_order_id?: number;
  work_order_code?: string;
  product_name?: string;
  warehouse_id?: number;
  warehouse_name?: string;
  planned_inbound_date?: string;
  status?: string;
  review_status?: string;
  notified_at?: string;
  finished_goods_receipt_code?: string;
  semi_finished_goods_receipt_code?: string;
  total_quantity?: number;
  notes?: string;
  capabilities?: ProductionInboundNoticeCapabilities;
  items?: Array<{
    id?: number;
    material_code?: string;
    material_name?: string;
    notice_quantity?: number;
    receipt_kind?: string;
  }>;
}

export const productionInboundNoticeApi = {
  list: async (params?: Record<string, unknown>) =>
    apiRequest('/apps/kuaizhizao/production-inbound-notices', { method: 'GET', params }),
  create: async (data: unknown) =>
    apiRequest('/apps/kuaizhizao/production-inbound-notices', { method: 'POST', data }),
  createFromWorkOrder: async (data: Record<string, unknown>) =>
    apiRequest('/apps/kuaizhizao/production-inbound-notices/from-work-order', {
      method: 'POST',
      data,
    }),
  update: async (id: number, data: unknown) =>
    apiRequest(`/apps/kuaizhizao/production-inbound-notices/${id}`, { method: 'PUT', data }),
  delete: async (id: number) =>
    apiRequest(`/apps/kuaizhizao/production-inbound-notices/${id}`, { method: 'DELETE' }),
  get: async (id: number) =>
    apiRequest(`/apps/kuaizhizao/production-inbound-notices/${id}`, { method: 'GET' }),
  previewNotify: async (id: number) =>
    apiRequest(`/apps/kuaizhizao/production-inbound-notices/${id}/notify/preview`, { method: 'GET' }),
  notify: async (id: number) =>
    apiRequest(`/apps/kuaizhizao/production-inbound-notices/${id}/notify`, { method: 'POST' }),
  submit: async (id: number) =>
    apiRequest(`/core/uni-audit/production_inbound_notice/${id}/submit`, { method: 'POST' }),
  submitForReview: async (id: number) =>
    apiRequest(`/core/uni-audit/production_inbound_notice/${id}/submit_review`, { method: 'POST' }),
  approve: async (id: number) =>
    apiRequest(`/core/uni-audit/production_inbound_notice/${id}/approve`, { method: 'POST' }),
  reject: async (id: number, reason?: string) =>
    apiRequest(`/core/uni-audit/production_inbound_notice/${id}/reject`, {
      method: 'POST',
      data: { reason },
    }),
  withdrawSubmit: async (id: number) =>
    apiRequest(`/core/uni-audit/production_inbound_notice/${id}/withdraw`, { method: 'POST' }),
  revokeApproval: async (id: number) =>
    apiRequest(`/core/uni-audit/production_inbound_notice/${id}/revoke`, { method: 'POST' }),
};