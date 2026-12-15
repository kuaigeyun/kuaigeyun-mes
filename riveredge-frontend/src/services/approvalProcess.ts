/**
 * 审批流程管理服务
 * 
 * 提供审批流程的 CRUD 操作。
 * 注意：所有 API 自动过滤当前组织的审批流程
 */

import { apiRequest } from './api';

export interface ApprovalProcess {
  uuid: string;
  tenant_id: number;
  name: string;
  code: string;
  description?: string;
  nodes: Record<string, any>;
  config: Record<string, any>;
  draft_nodes?: Record<string, any> | null;
  version?: number;
  published_version?: number;
  is_active: boolean;
  category_uuid?: string | null;
  category_name?: string | null;
  created_at: string;
  updated_at: string;
  pending_instance_count?: number;
  pending_documents?: PendingApprovalDocument[];
}

export interface PendingApprovalDocument {
  instance_id: number;
  title: string;
  document_code: string;
  document_status: string;
}

export interface ApprovalProcessListParams {
  skip?: number;
  limit?: number;
  is_active?: boolean;
  keyword?: string;
  /** 配置中心审核设置：返回全部审核开关流程（不受已安装应用过滤） */
  for_audit_config?: boolean;
  category_uuid?: string;
  no_category?: boolean;
  /** 列表摘要：不返回流程节点与配置 */
  summary?: boolean;
}

export interface CreateApprovalProcessData {
  name: string;
  code: string;
  description?: string;
  nodes: Record<string, any>;
  config: Record<string, any>;
  is_active?: boolean;
  category_uuid?: string;
}

export interface UpdateApprovalProcessData {
  name?: string;
  description?: string;
  nodes?: Record<string, any>;
  config?: Record<string, any>;
  is_active?: boolean;
  category_uuid?: string | null;
}

/**
 * 获取审批流程列表
 */
export async function getApprovalProcessList(params?: ApprovalProcessListParams): Promise<ApprovalProcess[]> {
  return apiRequest<ApprovalProcess[]>('/core/approval-processes', {
    params,
  });
}

export type ApprovalProcessCountParams = Omit<
  ApprovalProcessListParams,
  'skip' | 'limit' | 'summary' | 'for_audit_config'
>;

/** 与列表同一套筛选的总数，不要把整表拉下来再数 */
export async function getApprovalProcessCount(params?: ApprovalProcessCountParams): Promise<number> {
  const res = await apiRequest<{ total: number }>('/core/approval-processes/count', { params });
  return res.total;
}

/**
 * 获取审批流程详情
 */
export async function getApprovalProcessByUuid(approvalProcessUuid: string): Promise<ApprovalProcess> {
  return apiRequest<ApprovalProcess>(`/core/approval-processes/${approvalProcessUuid}`);
}

/**
 * 创建审批流程
 */
export async function createApprovalProcess(data: CreateApprovalProcessData): Promise<ApprovalProcess> {
  return apiRequest<ApprovalProcess>('/core/approval-processes', {
    method: 'POST',
    data,
  });
}

export async function getConditionFields(entityType: string): Promise<{ fields: Array<{ field: string; label: string; type: string; operators: string[] }> }> {
  return apiRequest(`/core/approval-processes/condition-fields`, { params: { entity_type: entityType } });
}

export type EditableFieldOption = { field: string; label: string; type: string };

export async function getEditableFields(entityType: string): Promise<{ fields: EditableFieldOption[] }> {
  return apiRequest(`/core/approval-processes/editable-fields`, { params: { entity_type: entityType } });
}

/**
 * 更新审批流程
 */
export async function updateApprovalProcess(approvalProcessUuid: string, data: UpdateApprovalProcessData): Promise<ApprovalProcess> {
  return apiRequest<ApprovalProcess>(`/core/approval-processes/${approvalProcessUuid}`, {
    method: 'PUT',
    data,
  });
}

export async function publishApprovalProcess(approvalProcessUuid: string): Promise<ApprovalProcess> {
  return apiRequest<ApprovalProcess>(`/core/approval-processes/${approvalProcessUuid}/publish`, {
    method: 'POST',
  });
}

/**
 * 删除审批流程
 */
export async function deleteApprovalProcess(approvalProcessUuid: string): Promise<void> {
  return apiRequest<void>(`/core/approval-processes/${approvalProcessUuid}`, {
    method: 'DELETE',
  });
}

