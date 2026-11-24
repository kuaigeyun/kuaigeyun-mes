/**
 * 采购订单API服务
 *
 * 提供采购订单相关的API调用接口
 *
 * @author RiverEdge Team
 * @date 2025-01-01
 */

import { apiRequest } from '../../../services/api';

const PURCHASE_ORDER_LIST_LIMIT_MAX = 100;

function clampPurchaseOrderListLimit(limit: unknown): number | undefined {
  if (typeof limit !== 'number' || Number.isNaN(limit)) return undefined;
  return Math.max(1, Math.min(PURCHASE_ORDER_LIST_LIMIT_MAX, Math.trunc(limit)));
}

export interface ActionCapability {
  allowed: boolean;
  reason?: string | null;
}

export interface PurchaseOrderCapabilities {
  update?: ActionCapability;
  delete?: ActionCapability;
  submit?: ActionCapability;
  withdraw_submit?: ActionCapability;
  approve?: ActionCapability;
  revoke_approval?: ActionCapability;
  push_receipt_notice?: ActionCapability;
  push_receipt?: ActionCapability;
  push_invoice?: ActionCapability;
  push_prepayment?: ActionCapability;
  push_payment_application?: ActionCapability;
  push_purchase_return?: ActionCapability;
  push_incoming_inspection?: ActionCapability;
  create_change_order?: ActionCapability;
  print?: ActionCapability;
}

export interface DocumentPushPreviewItem {
  item_id: number;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  unit?: string;
  quantity: number;
  pushed_quantity: number;
  max_push_quantity: number;
  supplier_id?: number;
  unit_price?: number;
  required_date?: string | null;
  warehouse_id?: number | null;
  warehouse_name?: string | null;
}

export interface DocumentPushPreview {
  target_type?: string;
  order_id?: number;
  order_code?: string;
  summary: string;
  items: DocumentPushPreviewItem[];
  has_blocking_issues: boolean;
  blocking_reason?: string | null;
  tip?: string | null;
  line_warehouse_required?: boolean;
  /** 采购发票下推：金额与模式 */
  order_total?: number;
  invoiced_total?: number;
  remaining_total?: number;
  prepayment_amount?: number;
  prepayment_bank_account_id?: number | null;
  prepayment_pushable?: number;
  supplier_id?: number | null;
  supplier_name?: string | null;
  invoice_modes?: Array<{
    key: 'remaining' | 'prepayment' | string;
    amount: number;
    allowed: boolean;
    blocking_reason?: string | null;
  }>;
}

export type PurchaseInvoicePushMode = 'remaining' | 'prepayment';

export interface PushToInvoiceRequest {
  invoice_mode?: PurchaseInvoicePushMode;
  total_amount?: number;
  /** 票面发票代码/号码；空则后端仍写「待补全」 */
  invoice_number?: string;
}

export interface PushToPrepaymentRequest {
  amount?: number;
  bank_account_id?: number;
  notes?: string;
}

export interface PushToPrepaymentResponse {
  order_id?: number;
  order_code?: string;
  payment_id?: number;
  payment_code?: string;
  total_amount?: number;
}

export interface PushToReceiptNoticeRequest {
  notice_quantities?: Record<number, number>;
  selected_item_ids?: number[];
  line_warehouses?: Record<number, number>;
}

/**
 * 采购订单接口定义
 */
export interface PurchaseOrderPaymentMilestone {
  id?: number;
  milestone_name: string;
  planned_date: string;
  planned_amount?: number;
  planned_ratio?: number;
  billing_trigger?: string;
  is_prepayment?: boolean;
  auto_generate_payable?: boolean;
  bank_account_id?: number | null;
  status?: string;
  payable_id?: number;
  payable_code?: string;
  notes?: string;
}

export interface PurchaseOrder {
  id?: number;
  tenant_id?: number;
  order_code?: string;
  supplier_id?: number;
  supplier_name?: string;
  supplier_contact?: string;
  supplier_phone?: string;
  order_date?: string;
  delivery_date?: string;
  order_type?: string;
  total_quantity?: number;
  total_amount?: number;
  /** 价格类型：tax_inclusive / tax_exclusive */
  price_type?: string;
  tax_rate?: number;
  tax_amount?: number;
  net_amount?: number;
  currency?: string;
  exchange_rate?: number;
  payment_method_code?: string | null;
  payment_wire_percent?: number | null;
  payment_acceptance_percent?: number | null;
  settlement_terms_code?: string | null;
  payment_terms_days?: number | null;
  payable_recognition?: string | null;
  status?: string;
  source_type?: string;
  source_id?: number;
  review_status?: string;
  reviewer_id?: number;
  reviewer_name?: string;
  review_time?: string;
  review_remarks?: string;
  buyer_id?: number;
  buyer_name?: string;
  department_id?: number | null;
  department_name?: string | null;
  created_by?: number;
  created_by_name?: string | null;
  notes?: string;
  items_count?: number;
  downstream_push_progress?: number;
  downstream_receipt_notice_codes?: string[];
  downstream_purchase_receipt_codes?: string[];
  received_total?: number;
  outstanding_total?: number;
  receipt_progress?: number;
  has_arrival_overdue?: boolean;
  created_at?: string;
  updated_at?: string;
  items?: PurchaseOrderItem[];
  /** 变更原因 (V2 审计) */
  change_reason?: string;
  fee_details?: any[];
  total_fee_amount?: number;
  /** 单据头附件（上传字段 attachments） */
  attachments?: import('../utils/documentAttachments').DocumentAttachmentFile[];
  capabilities?: PurchaseOrderCapabilities;
  audit?: {
    phase?: string;
    allowed_actions?: string[];
  };
  prepayment_amount?: number | null;
  prepayment_bank_account_id?: number | null;
  prepayment_unsettled_balance?: number | null;
  estimated_payable_after_prepayment?: number | null;
  payment_milestones?: PurchaseOrderPaymentMilestone[];
  /** 列表/详情：未付款 unpaid / 部分付款 partial / 已付款 paid */
  payment_settlement?: PurchaseOrderPaymentSettlement | string | null;
}

export type PurchaseOrderPaymentSettlement = 'unpaid' | 'partial' | 'paid';

export interface PurchaseOrderItem {
  id?: number;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string;
  ordered_quantity?: number;
  unit?: string;
  unit_price?: number;
  /** 表单录入单价。含税时与 unit_price（未税）分开保存 */
  display_unit_price?: number | null;
  total_price?: number;
  /** 行税率（百分比，与销售订单行一致） */
  tax_rate?: number;
  received_quantity?: number;
  outstanding_quantity?: number;
  /** 容差后剩余可收（物料覆盖组织默认） */
  max_receivable_quantity?: number;
  over_receipt_tolerance_pct?: number;
  required_date?: string;
  actual_delivery_date?: string;
  source_id?: number;
  notes?: string;
  /** 副数量（与主数量双计量） */
  aux_quantity?: number;
  aux_unit?: string;
  unit_conversion_rate?: number;
  /** 分摊落地成本 (V2) */
  landing_cost?: number;
  /** 杂费明细 (V2) */
  additional_fees_details?: LandingCostFeeItem[];
  capabilities?: PurchaseOrderCapabilities;
}

export interface PurchaseOrderListParams {
  skip?: number;
  limit?: number;
  supplier_id?: number;
  status?: string;
  review_status?: string;
  order_date_from?: string;
  order_date_to?: string;
  delivery_date_from?: string;
  delivery_date_to?: string;
  created_start_date?: string;
  created_end_date?: string;
  order_code?: string;
  buyer_id?: number;
  keyword?: string;
  order_by?: string;
  /** 仅可加载建单；需配合 pull_target */
  pullable_only?: boolean;
  /** 加载目标：purchase_order_change / payment_application */
  pull_target?: 'purchase_order_change' | 'payment_application';
  /** 选单轻量列表，跳过进度/账款/全量 capabilities */
  view?: 'options';
  /** 附带订单明细（明细表格视图） */
  include_items?: boolean;
  /** 高级搜索 / 列筛选 JSON */
  column_filters?: string;
  /** 仅当前登录人待审批 */
  pending_my_review?: boolean;
}

export interface PurchaseOrderListResponse {
  data: PurchaseOrder[];
  total: number;
  success: boolean;
}

/** 采购入库选单弹窗候选项 */
export interface PurchaseReceiptPullCandidate {
  id: number;
  order_code: string;
  supplier_name?: string;
  status: string;
  order_date?: string;
  delivery_date?: string;
  items_count?: number;
  ordered_total?: number;
  received_total?: number;
  outstanding_total?: number;
  pullable: boolean;
  lifecycle?: {
    current_stage_name?: string;
    sub_stages?: Array<{ key: string; label: string; status: string }>;
  };
}

export interface PurchaseReceiptPullCandidateListResponse {
  data: PurchaseReceiptPullCandidate[];
  total: number;
  success: boolean;
}

/** 采购订单统计（用于指标卡片） */
export interface PurchaseOrderStatistics {
  active_count: number;
  pending_review_count: number;
  in_progress_count: number;
  overdue_count: number;
  total_amount: number;
  // 新增指标
  monthly_arrival_rate?: number;
  annual_total_amount?: number;
  supplier_on_time_rate?: number;
  // 趋势数据
  trends?: {
    overdue?: number[];
    arrival_rate?: number[];
    annual_total?: number[];
    efficiency?: number[];
  };
  /** 效率同比（百分比） */
  efficiency_yoy?: number;
  /** 年度总额同比（百分比，如 12.5 表示 12.5%） */
  annual_total_yoy?: number;
}

/** 获取采购订单统计 */
export async function getPurchaseOrderStatistics(): Promise<PurchaseOrderStatistics> {
  return apiRequest<PurchaseOrderStatistics>('/apps/kuaizhizao/purchase-orders/statistics', {
    method: 'GET',
  });
}

/**
 * 获取采购订单列表
 */
export async function listPurchaseOrders(params: PurchaseOrderListParams = {}): Promise<PurchaseOrderListResponse> {
  const limit = clampPurchaseOrderListLimit(params.limit);
  const safeParams = limit != null ? { ...params, limit } : params;
  return apiRequest<PurchaseOrderListResponse>('/apps/kuaizhizao/purchase-orders', {
    method: 'GET',
    params: safeParams,
  });
}

/** 采购入库选单弹窗：单次请求返回订单及入库数量汇总 */
export async function listPurchaseReceiptPullCandidates(params: {
  skip?: number;
  limit?: number;
  keyword?: string;
} = {}): Promise<PurchaseReceiptPullCandidateListResponse> {
  const limit = typeof params.limit === 'number'
    ? Math.max(1, Math.min(200, Math.trunc(params.limit)))
    : 100;
  return apiRequest<PurchaseReceiptPullCandidateListResponse>(
    '/apps/kuaizhizao/purchase-orders/receipt-pull-candidates',
    {
      method: 'GET',
      params: { ...params, limit },
    },
  );
}

/**
 * 获取采购订单详情
 */
export async function getPurchaseOrder(id: number): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/apps/kuaizhizao/purchase-orders/${id}`, {
    method: 'GET',
  });
}

/**
 * 创建采购订单
 */
export async function createPurchaseOrder(data: Partial<PurchaseOrder>): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>('/apps/kuaizhizao/purchase-orders', {
    method: 'POST',
    data,
  });
}

export type DemandComputationToPurchaseOrderDraftEntry = {
  create_payload: Record<string, unknown>;
  document_flow: Record<string, unknown>;
  supplier_id?: number;
  computation_ids?: number[];
};

export type DemandComputationToPurchaseOrderDraftResponse = {
  target_type: 'purchase_order';
  source_type: 'demand_computation';
  drafts: DemandComputationToPurchaseOrderDraftEntry[];
};

export async function draftPurchaseOrdersFromDemandComputationItems(
  selectedItemIds: number[],
  options?: { includeSalesOrderAttachments?: boolean },
): Promise<DemandComputationToPurchaseOrderDraftResponse> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/draft-from-demand-computation-items', {
    method: 'POST',
    data: {
      selected_item_ids: selectedItemIds,
      include_sales_order_attachments: Boolean(options?.includeSalesOrderAttachments),
    },
  });
}

/**
 * 更新采购订单
 */
export async function updatePurchaseOrder(id: number, data: Partial<PurchaseOrder>): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/apps/kuaizhizao/purchase-orders/${id}`, {
    method: 'PUT',
    data,
  });
}

/**
 * 删除采购订单
 */
export async function deletePurchaseOrder(id: number): Promise<void> {
  return apiRequest<void>(`/apps/kuaizhizao/purchase-orders/${id}`, {
    method: 'DELETE',
  });
}

/**
 * 审核采购订单
 */
/**
 * 审核采购订单请求接口
 */
export interface PurchaseOrderApproveRequest {
  approved: boolean;
  review_remarks?: string;
}

/**
 * 审核采购订单
 */
export async function approvePurchaseOrder(id: number, data: PurchaseOrderApproveRequest): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/apps/kuaizhizao/purchase-orders/${id}/approve`, {
    method: 'POST',
    data,
  });
}

/**
 * 确认采购订单
 */
export async function confirmPurchaseOrder(id: number): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/apps/kuaizhizao/purchase-orders/${id}/confirm`, {
    method: 'POST',
  });
}

/**
 * 提交采购订单（非审核）
 */
export async function submitPurchaseOrder(id: number): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/apps/kuaizhizao/purchase-orders/${id}/submit`, {
    method: 'POST',
  });
}

/** 已提交 → 待审核或免审确认 */
export async function submitPurchaseOrderForReview(id: number): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/core/uni-audit/purchase_order/${id}/submit_review`, {
    method: 'POST',
  });
}

/** 撤回提交（待审核 -> 草稿），走统一审核入口 */
export async function withdrawPurchaseOrder(id: number): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/core/uni-audit/purchase_order/${id}/withdraw`, {
    method: 'POST',
  });
}

/** 撤销审核（已确认/已驳回 -> 待审核），走统一审核入口 */
export async function revokePurchaseOrder(id: number): Promise<PurchaseOrder> {
  return apiRequest<PurchaseOrder>(`/core/uni-audit/purchase_order/${id}/revoke`, {
    method: 'POST',
  });
}

/**
 * 下推收货通知预览
 */
export async function previewPushToReceiptNotice(orderId: number): Promise<DocumentPushPreview> {
  return apiRequest<DocumentPushPreview>(`/apps/kuaizhizao/purchase-orders/${orderId}/push-to-receipt-notice/preview`, {
    method: 'GET',
  });
}

/**
 * 下推采购入库预览（数量门禁）
 */
export async function previewPushToReceipt(orderId: number): Promise<DocumentPushPreview> {
  return apiRequest<DocumentPushPreview>(`/apps/kuaizhizao/purchase-orders/${orderId}/push-to-receipt/preview`, {
    method: 'GET',
  });
}

/**
 * 下推采购发票预览
 */
export async function previewPushToInvoice(orderId: number): Promise<DocumentPushPreview> {
  return apiRequest<DocumentPushPreview>(`/apps/kuaizhizao/purchase-orders/${orderId}/push-to-invoice/preview`, {
    method: 'GET',
  });
}

/**
 * 下推预付付款单预览
 */
export async function previewPushToPrepayment(orderId: number): Promise<DocumentPushPreview> {
  return apiRequest<DocumentPushPreview>(
    `/apps/kuaizhizao/purchase-orders/${orderId}/push-to-prepayment/preview`,
    { method: 'GET' },
  );
}

export async function previewPushToPaymentApplication(orderId: number): Promise<DocumentPushPreview & { max_push_quantity?: number }> {
  return apiRequest(`/apps/kuaizhizao/purchase-orders/${orderId}/push-to-payment-application/preview`, {
    method: 'GET',
  });
}

export async function pushPurchaseOrderToPaymentApplication(
  orderId: number,
  data: { amount: number },
): Promise<PaymentApplicationBrief> {
  return apiRequest(`/apps/kuaizhizao/purchase-orders/${orderId}/push-to-payment-application`, {
    method: 'POST',
    data,
  });
}

export type PaymentApplicationBrief = {
  id: number;
  applicationCode: string;
};

/**
 * 下推采购退货预览
 */
export async function previewPushToPurchaseReturn(orderId: number): Promise<DocumentPushPreview> {
  return apiRequest<DocumentPushPreview>(`/apps/kuaizhizao/purchase-orders/${orderId}/push-to-purchase-return/preview`, {
    method: 'GET',
  });
}

/**
 * 下推采购入库预览（返回批号等，供弹窗展示）
 */
export async function pushPurchaseOrderToReceiptPreview(
  id: number,
  receiptQuantities?: Record<number, number>
): Promise<{ items: Array<{ item_id: number; material_code: string; material_name: string; receipt_quantity: number; batch_number?: string }> }> {
  return apiRequest<any>(`/apps/kuaizhizao/purchase-orders/${id}/push-to-receipt-preview`, {
    method: 'POST',
    data: receiptQuantities || {},
  });
}

export type PushPurchaseOrderToReceiptOptions = {
  warehouseId?: number;
  lineWarehouses?: Record<number, number>;
  lineLocationIds?: Record<number, number>;
  lineLocationCodes?: Record<number, string>;
};

/**
 * 下推到采购入库
 */
export async function pushPurchaseOrderToReceipt(
  id: number,
  receiptQuantities?: Record<number, number>,
  batchNumbers?: Record<number, string>,
  options?: number | PushPurchaseOrderToReceiptOptions,
): Promise<any> {
  const opts: PushPurchaseOrderToReceiptOptions =
    typeof options === 'number' ? { warehouseId: options } : (options ?? {});
  return apiRequest<any>(`/apps/kuaizhizao/purchase-orders/${id}/push-to-receipt`, {
    method: 'POST',
    data: {
      receipt_quantities: receiptQuantities || {},
      ...(batchNumbers && Object.keys(batchNumbers).length > 0 ? { batch_numbers: batchNumbers } : {}),
      ...(opts.warehouseId != null && opts.warehouseId > 0 ? { warehouse_id: opts.warehouseId } : {}),
      ...(opts.lineWarehouses && Object.keys(opts.lineWarehouses).length > 0
        ? { line_warehouses: opts.lineWarehouses }
        : {}),
      ...(opts.lineLocationIds && Object.keys(opts.lineLocationIds).length > 0
        ? { line_location_ids: opts.lineLocationIds }
        : {}),
      ...(opts.lineLocationCodes && Object.keys(opts.lineLocationCodes).length > 0
        ? { line_location_codes: opts.lineLocationCodes }
        : {}),
    },
  });
}

/**
 * 下推到收货通知
 */
export type PurchaseOrderReceiptPullLine = {
  id: number;
  order_id: number;
  order_code?: string;
  /** 采购订单单据日期 YYYY-MM-DD */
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
};

export async function listPurchaseOrderReceiptNoticePullLines(params: {
  skip?: number;
  limit?: number;
  keyword?: string;
  order_id?: number;
  pullable_only?: boolean;
}): Promise<{ data: PurchaseOrderReceiptPullLine[]; total: number }> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/receipt-notice-pull-lines', {
    method: 'GET',
    params,
  });
}

export type PurchaseOrderSalesOrderPullCandidate = {
  id: number;
  order_code: string;
  customer_name?: string | null;
  order_date?: string | null;
  total_quantity?: number;
};

export async function listPurchaseOrderSalesOrderPullOrders(params: {
  skip?: number;
  limit?: number;
  keyword?: string;
  pullable_only?: boolean;
}): Promise<{ data: PurchaseOrderSalesOrderPullCandidate[]; total: number; success?: boolean }> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/sales-order-pull-orders', {
    method: 'GET',
    params,
  });
}

export type PurchaseOrderSalesOrderPullLine = {
  id: number;
  sales_order_id: number;
  order_code?: string;
  document_date?: string | null;
  order_date?: string | null;
  customer_name?: string | null;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  material_spec?: string | null;
  unit?: string;
  suggested_quantity?: number;
  pushed_quantity?: number;
  pushed_work_order_quantity?: number;
  pushed_purchase_quantity?: number;
  remaining_quantity?: number;
  supplier_id?: number | null;
  supplier_name?: string | null;
};

export async function listPurchaseOrderSalesOrderPullLines(params: {
  skip?: number;
  limit?: number;
  keyword?: string;
  sales_order_id?: number;
  pullable_only?: boolean;
}): Promise<{ data: PurchaseOrderSalesOrderPullLine[]; total: number }> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/sales-order-pull-lines', {
    method: 'GET',
    params,
  });
}

export type PurchaseRequisitionSalesOrderPullLine = PurchaseOrderSalesOrderPullLine;

export async function listPurchaseRequisitionSalesOrderPullOrders(params: {
  skip?: number;
  limit?: number;
  keyword?: string;
  pullable_only?: boolean;
}): Promise<{ data: PurchaseOrderSalesOrderPullCandidate[]; total: number; success?: boolean }> {
  return apiRequest('/apps/kuaizhizao/sales-orders/purchase-requisition-pull-orders', {
    method: 'GET',
    params,
  });
}

export async function listPurchaseRequisitionSalesOrderPullLines(params: {
  skip?: number;
  limit?: number;
  keyword?: string;
  sales_order_id?: number;
  pullable_only?: boolean;
}): Promise<{ data: PurchaseRequisitionSalesOrderPullLine[]; total: number }> {
  return apiRequest('/apps/kuaizhizao/sales-orders/purchase-requisition-pull-lines', {
    method: 'GET',
    params,
  });
}

export async function pullReceiptNoticesFromPurchaseOrderItems(
  selectedItemIds: number[],
): Promise<{
  success: boolean;
  message: string;
  notice_id?: number;
  notice_code?: string;
  notices?: Array<{ notice_id: number; notice_code: string }>;
}> {
  return apiRequest('/apps/kuaizhizao/receipt-notices/pull-from-purchase-order-items', {
    method: 'POST',
    data: { selected_item_ids: selectedItemIds },
  });
}

export async function pushPurchaseOrderToReceiptNotice(
  id: number,
  data?: PushToReceiptNoticeRequest | Record<number, number>,
): Promise<any> {
  const payload =
    data && typeof data === 'object' && ('notice_quantities' in data || 'selected_item_ids' in data || 'line_warehouses' in data)
      ? data
      : { notice_quantities: data || {} };
  return apiRequest<any>(`/apps/kuaizhizao/purchase-orders/${id}/push-to-receipt-notice`, {
    method: 'POST',
    data: payload,
  });
}

/** 批量下推：先取预览可下推明细与仓库，再提交（与单行预览下推口径一致） */
export async function pushPurchaseOrderToReceiptNoticeFromPreview(id: number): Promise<any> {
  const preview = await previewPushToReceiptNotice(id);
  const rows = (preview.items || []).filter((row) => Number(row.max_push_quantity ?? 0) > 0);
  if (!rows.length) {
    return pushPurchaseOrderToReceiptNotice(id);
  }
  const selected_item_ids: number[] = [];
  const notice_quantities: Record<number, number> = {};
  const line_warehouses: Record<number, number> = {};
  for (const row of rows) {
    const itemId = Number(row.item_id);
    if (!Number.isFinite(itemId) || itemId <= 0) continue;
    selected_item_ids.push(itemId);
    notice_quantities[itemId] = Number(row.max_push_quantity ?? 0);
    const warehouseId = Number(row.warehouse_id);
    if (Number.isFinite(warehouseId) && warehouseId > 0) {
      line_warehouses[itemId] = warehouseId;
    }
  }
  if (!selected_item_ids.length) {
    return pushPurchaseOrderToReceiptNotice(id);
  }
  return pushPurchaseOrderToReceiptNotice(id, {
    selected_item_ids,
    notice_quantities,
    line_warehouses: Object.keys(line_warehouses).length ? line_warehouses : undefined,
  });
}

/**
 * 下推到采购发票
 */
export async function pushPurchaseOrderToInvoice(
  id: number,
  data?: PushToInvoiceRequest,
): Promise<any> {
  return apiRequest<any>(`/apps/kuaizhizao/purchase-orders/${id}/push-to-invoice`, {
    method: 'POST',
    data: data ?? {},
  });
}

/**
 * 下推到预付付款单
 */
export async function pushPurchaseOrderToPrepayment(
  id: number,
  data?: PushToPrepaymentRequest,
): Promise<PushToPrepaymentResponse> {
  return apiRequest<PushToPrepaymentResponse>(
    `/apps/kuaizhizao/purchase-orders/${id}/push-to-prepayment`,
    {
      method: 'POST',
      data: data ?? {},
    },
  );
}

export async function pushPurchaseOrderToPurchaseReturn(data: {
  purchase_order_id: number;
  warehouse_id: number;
  warehouse_name?: string;
  return_quantities?: Record<number, number>;
}): Promise<{ id: number; return_code?: string }> {
  return apiRequest<{ id: number; return_code?: string }>('/apps/kuaizhizao/purchase-returns/pull-from-purchase-order', {
    method: 'POST',
    data,
  });
}

export async function pullPurchaseOrderFromInquiry(data: {
  inquiry_id: number;
  item_ids?: number[];
  persist_default_supplier_to_material?: boolean;
}): Promise<{ purchase_orders?: Array<{ purchase_order_id: number; purchase_order_code: string; supplier_id: number }> }> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/pull-from-inquiry', {
    method: 'POST',
    data,
  });
}

/** 物料价格历史响应接口 */
export interface MaterialPriceHistoryResponse {
  material_id: number;
  history_items: Array<{
    order_id: number;
    order_code: string;
    order_date: string;
    supplier_id: number;
    supplier_name: string;
    unit_price: number;
    currency: string;
  }>;
  average_price: number;
  min_price: number;
  max_price: number;
}

/** 采购追踪响应接口 */
export interface PurchaseTrackingResponse {
  order_id: number;
  order_code: string;
  overall_progress: number;
  nodes: Array<{
    node_name: string;
    status: string;
    time?: string;
    operator?: string;
    detail?: string;
    is_completed: boolean;
    is_warning: boolean;
  }>;
}

/** 获取物料历史成交价 */
export async function getMaterialPriceHistory(materialId: number): Promise<MaterialPriceHistoryResponse> {
  return apiRequest<MaterialPriceHistoryResponse>(`/apps/kuaizhizao/material-price-history/${materialId}`, {
    method: 'GET',
  });
}

/** 采购订单行价格趋势（按供应商 + 物料） */
export interface PurchaseOrderPriceTrendResponse {
  side: 'purchase';
  material_id: number;
  partner_id: number;
  partner_name?: string | null;
  history_items: Array<{
    order_id: number;
    order_code: string;
    order_date: string;
    partner_id: number;
    partner_name: string;
    unit_price: number;
    quantity?: number;
  }>;
  trend_points: Array<{ date: string; price: number; order_code: string }>;
  average_price: number;
  min_price: number;
  max_price: number;
}

export async function getPurchaseOrderPriceTrend(params: {
  materialId: number;
  supplierId: number;
  limit?: number;
}): Promise<PurchaseOrderPriceTrendResponse> {
  return apiRequest<PurchaseOrderPriceTrendResponse>('/apps/kuaizhizao/purchase-orders/price-trend', {
    method: 'GET',
    params: {
      material_id: params.materialId,
      supplier_id: params.supplierId,
      limit: params.limit,
    },
  });
}

/** 获取采购订单履约追踪 */
export async function getPurchaseOrderTracking(orderId: number): Promise<PurchaseTrackingResponse> {
  return apiRequest<PurchaseTrackingResponse>(`/apps/kuaizhizao/purchase-orders/${orderId}/tracking`, {
    method: 'GET',
  });
}

/** 杂费项 (V2) */
export interface LandingCostFeeItem {
  name: string;
  amount: number;
}

/** 杂费分摊请求 (V2) */
export interface LandingCostAllocationRequest {
  fee_items: LandingCostFeeItem[];
  method: 'by_value' | 'by_quantity' | 'by_weight' | 'by_volume';
}

/** 分摊落地成本 (V2) */
export async function allocatePurchaseCosts(orderId: number, data: LandingCostAllocationRequest): Promise<any> {
  return apiRequest<any>(`/apps/kuaizhizao/purchase-orders/${orderId}/allocate-costs`, {
    method: 'POST',
    data,
  });
}

export type PurchaseOrderSyncSourceType = 'api' | 'dataset';

export interface PurchaseOrderSyncBinding {
  source_type?: PurchaseOrderSyncSourceType | null;
  api_uuid?: string | null;
  dataset_uuid?: string | null;
  field_mapping: Record<string, string>;
  match_key_field: string;
  sync_mode: string;
  schedule_interval_minutes?: number;
  last_success_at?: string | null;
  last_attempt_at?: string | null;
  last_error?: string | null;
}

export interface PurchaseOrderSyncFromSourcePayload {
  source_type?: PurchaseOrderSyncSourceType;
  api_uuid?: string;
  dataset_uuid?: string;
  field_mapping?: Record<string, string>;
  save_binding?: boolean;
  sync_mode?: string;
  schedule_interval_minutes?: number;
  incremental?: boolean;
  active_only?: boolean;
  skip_prerequisite_syncs?: boolean;
}

export interface PurchaseOrderSyncFromSourceResult {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: string[];
}

export async function getPurchaseOrderPushBinding(): Promise<{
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
}> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/push-binding');
}

export async function savePurchaseOrderPushBinding(payload: {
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
}): Promise<unknown> {
  return apiRequest('/apps/kuaizhizao/purchase-orders/push-binding', {
    method: 'PUT',
    data: payload,
  });
}

export async function getPurchaseOrderSyncBinding(): Promise<PurchaseOrderSyncBinding> {
  return apiRequest<PurchaseOrderSyncBinding>('/apps/kuaizhizao/purchase-orders/sync-binding');
}

export async function syncPurchaseOrdersFromSource(
  payload: PurchaseOrderSyncFromSourcePayload,
): Promise<PurchaseOrderSyncFromSourceResult> {
  return apiRequest<PurchaseOrderSyncFromSourceResult>('/apps/kuaizhizao/purchase-orders/sync-from-source', {
    method: 'POST',
    data: payload,
    timeoutMs: 600_000,
  });
}
