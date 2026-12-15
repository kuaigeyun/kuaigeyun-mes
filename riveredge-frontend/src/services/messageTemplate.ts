/**
 * 消息模板管理服务
 * 
 * 提供消息模板的 CRUD 操作。
 * 注意：所有 API 自动过滤当前组织的消息模板
 */

import { apiRequest } from './api';

export interface MessageTemplate {
  uuid: string;
  tenant_id: number;
  name: string;
  code: string;
  type: 'email' | 'sms' | 'internal' | 'push';
  description?: string;
  subject?: string;
  content: string;
  variables?: Record<string, any>;
  is_active: boolean;
  category_uuid?: string | null;
  category_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessageTemplateListParams {
  skip?: number;
  limit?: number;
  type?: string;
  is_active?: boolean;
  keyword?: string;
  category_uuid?: string;
  no_category?: boolean;
  /** 列表摘要：不返回模板正文与变量 */
  summary?: boolean;
}

export type MessageTemplateCountParams = Omit<MessageTemplateListParams, 'skip' | 'limit'>;

export interface CreateMessageTemplateData {
  name: string;
  code: string;
  type: 'email' | 'sms' | 'internal' | 'push';
  description?: string;
  subject?: string;
  content: string;
  variables?: Record<string, any>;
  is_active?: boolean;
  category_uuid?: string;
}

export interface UpdateMessageTemplateData {
  name?: string;
  description?: string;
  subject?: string;
  content?: string;
  variables?: Record<string, any>;
  is_active?: boolean;
  category_uuid?: string | null;
}

/**
 * 获取消息模板列表
 */
export async function getMessageTemplateList(params?: MessageTemplateListParams): Promise<MessageTemplate[]> {
  return apiRequest<MessageTemplate[]>('/core/message-templates', {
    params,
  });
}

/**
 * 获取消息模板总数：筛选条件与列表一致，分页组件取 total 用，不要逐页拉全量再数
 */
export async function getMessageTemplateCount(params?: MessageTemplateCountParams): Promise<number> {
  const res = await apiRequest<{ total: number }>('/core/message-templates/count', { params });
  return res.total;
}

/**
 * 获取消息模板详情
 */
export async function getMessageTemplateByUuid(messageTemplateUuid: string): Promise<MessageTemplate> {
  return apiRequest<MessageTemplate>(`/core/message-templates/${messageTemplateUuid}`);
}

/**
 * 创建消息模板
 */
export async function createMessageTemplate(data: CreateMessageTemplateData): Promise<MessageTemplate> {
  return apiRequest<MessageTemplate>('/core/message-templates', {
    method: 'POST',
    data,
  });
}

/**
 * 加载消息模板预设
 */
export async function loadPresetMessageTemplates(): Promise<{ created: number; message: string }> {
  return apiRequest<{ created: number; message: string }>('/core/message-templates/load-preset', {
    method: 'POST',
  });
}

/**
 * 更新消息模板
 */
export async function updateMessageTemplate(messageTemplateUuid: string, data: UpdateMessageTemplateData): Promise<MessageTemplate> {
  return apiRequest<MessageTemplate>(`/core/message-templates/${messageTemplateUuid}`, {
    method: 'PUT',
    data,
  });
}

/**
 * 删除消息模板
 */
export async function deleteMessageTemplate(messageTemplateUuid: string): Promise<void> {
  return apiRequest<void>(`/core/message-templates/${messageTemplateUuid}`, {
    method: 'DELETE',
  });
}

