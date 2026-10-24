/**
 * 登录页专用公开接口（轻量）
 *
 * 避免引入 services/api.ts 的全局依赖链，缩短登录首包解析与执行时间。
 */

import { webClientChannelHeaders } from '../utils/clientChannel';

export interface LoginRequest {
  username: string;
  password: string;
  tenant_id?: number;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: {
    id: number;
    uuid: string;
    username: string;
    email?: string;
    full_name?: string;
    tenant_id?: number;
    tenant_name?: string;
    is_infra_admin?: boolean;
    is_tenant_admin?: boolean;
    permissions?: string[];
    permission_version?: number;
    department?: { uuid: string; name: string };
    position?: { uuid: string; name: string };
    roles?: Array<{ uuid: string; name: string; code: string }>;
  };
  tenants?: Array<{
    id: number;
    uuid: string;
    name: string;
    domain: string;
    status: string;
  }>;
  default_tenant_id?: number;
  requires_tenant_selection?: boolean;
  requires_password_change?: boolean;
}

/** 登录响应中的组织名称（唯一来源：后端 user.tenant_name） */
export function tenantNameFromLoginResponse(response: LoginResponse): string {
  return response.user?.tenant_name?.trim() ?? '';
}

export interface TenantCheckResponse {
  exists: boolean;
  tenant_id?: number;
  tenant_name?: string;
}

export interface TenantSearchOption {
  tenant_id: number;
  tenant_name: string;
  tenant_domain: string;
}

export interface TenantSearchResponse {
  items: TenantSearchOption[];
  total: number;
}

export interface PersonalRegisterRequest {
  username: string;
  phone: string;
  email?: string;
  password: string;
  full_name?: string;
  tenant_id?: number;
  invite_code?: string;
}

export interface PersonalRegisterResponse {
  success: boolean;
  message: string;
  user_id?: number;
}

export interface OrganizationRegisterRequest {
  tenant_name: string;
  phone: string;
  password: string;
  tenant_domain?: string;
  email?: string;
  full_name?: string;
}

export interface OrganizationRegisterResponse {
  success: boolean;
  message: string;
  tenant_id?: number;
  user_id?: number;
}

const API_BASE_URL = '/api/v1';

async function publicRequest<T>(url: string, options?: { method?: string; data?: unknown; params?: Record<string, unknown> }): Promise<T> {
  let requestUrl = `${API_BASE_URL}${url}`;

  if (options?.params) {
    const params = new URLSearchParams();
    Object.entries(options.params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    });
    const query = params.toString();
    if (query) requestUrl += `?${query}`;
  }

  const response = await fetch(requestUrl, {
    method: options?.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...webClientChannelHeaders(),
    },
    body: options?.data !== undefined ? JSON.stringify(options.data) : undefined,
  });

  let data: any = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail = data?.error?.message || data?.detail || data?.message || `HTTP error: ${response.status}`;
    const error = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail)) as any;
    error.response = { status: response.status, data };
    throw error;
  }

  if (data && typeof data === 'object') {
    if (data.success === true && 'data' in data) return data.data as T;
    if (data.success === false && data.error) {
      throw new Error(data.error.message || '请求失败');
    }
  }

  return data as T;
}

export async function login(data: LoginRequest): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/login', { method: 'POST', data });
}

/** 临时开发用：清除登录暴力破解 lock/fail 缓存 */
export async function clearLoginBruteForceLock(): Promise<{
  success: boolean;
  message: string;
  lock_deleted?: number;
  fail_deleted?: number;
}> {
  return publicRequest('/auth/dev-clear-login-lock', { method: 'POST' });
}

export async function guestLogin(): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/guest-login', { method: 'POST' });
}

export interface WeComAuthorizeUrlResponse {
  authorize_url: string;
  state: string;
}

export interface WeComResolveTenantResponse {
  tenant_id: number;
  tenant_domain: string;
  candidates_count: number;
}

export async function resolveWecomTenant(params: {
  corp_id: string;
  agent_id: number;
}): Promise<WeComResolveTenantResponse> {
  return publicRequest<WeComResolveTenantResponse>('/auth/wecom/resolve-tenant', {
    params: {
      corp_id: params.corp_id,
      agent_id: params.agent_id,
    },
  });
}

export async function getWecomAuthorizeUrl(params: {
  redirect_uri: string;
  tenant_id: number;
  redirect?: string;
}): Promise<WeComAuthorizeUrlResponse> {
  return publicRequest<WeComAuthorizeUrlResponse>('/auth/wecom/authorize-url', {
    params: {
      redirect_uri: params.redirect_uri,
      tenant_id: params.tenant_id,
      redirect: params.redirect,
    },
  });
}

export interface WeComWWLoginConfigResponse {
  corp_id: string;
  agent_id: number;
  redirect_uri: string;
  state: string;
}

export async function getWecomWWLoginConfig(params: {
  redirect_uri: string;
  tenant_id: number;
  redirect?: string;
}): Promise<WeComWWLoginConfigResponse> {
  return publicRequest<WeComWWLoginConfigResponse>('/auth/wecom/wwlogin-config', {
    params: {
      redirect_uri: params.redirect_uri,
      tenant_id: params.tenant_id,
      redirect: params.redirect,
    },
  });
}

export async function wecomLoginCallback(data: {
  code: string;
  state?: string;
  tenant_id?: number;
}): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/wecom/callback', { method: 'POST', data });
}

export interface GiteeAuthorizeUrlResponse {
  authorize_url: string;
  state: string;
}

export async function getGiteeAuthorizeUrl(params: {
  redirect_uri: string;
  tenant_id: number;
  redirect?: string;
}): Promise<GiteeAuthorizeUrlResponse> {
  return publicRequest<GiteeAuthorizeUrlResponse>('/auth/gitee/authorize-url', {
    params: {
      redirect_uri: params.redirect_uri,
      tenant_id: params.tenant_id,
      redirect: params.redirect,
    },
  });
}

export interface GiteeProfilePreview {
  id: string;
  login?: string | null;
  email?: string | null;
  name?: string | null;
  avatar_url?: string | null;
  starred_official_repo?: boolean;
}

export type GiteeLoginCallbackResponse =
  | (LoginResponse & { status: 'ok'; starred_official_repo?: boolean | null })
  | {
      status: 'needs_link';
      ticket: string;
      gitee: GiteeProfilePreview;
      starred_official_repo?: boolean | null;
    };

export async function giteeLoginCallback(data: {
  code: string;
  state?: string;
  tenant_id?: number;
  redirect_uri?: string;
}): Promise<GiteeLoginCallbackResponse> {
  return publicRequest<GiteeLoginCallbackResponse>('/auth/gitee/callback', {
    method: 'POST',
    data,
  });
}

export async function giteeFirstLogin(data: {
  ticket: string;
  username: string;
  password: string;
  phone?: string;
  email?: string;
}): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/gitee/first-login', { method: 'POST', data });
}

export async function giteeLinkLogin(data: {
  ticket: string;
  username: string;
  password: string;
}): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/gitee/link-login', { method: 'POST', data });
}

export async function giteeStarOfficial(data: {
  ticket: string;
}): Promise<{ starred: boolean; message: string }> {
  return publicRequest<{ starred: boolean; message: string }>('/auth/gitee/star-official', {
    method: 'POST',
    data,
  });
}

export interface DingTalkAuthorizeUrlResponse {
  authorize_url: string;
  state: string;
}

export async function getDingtalkAuthorizeUrl(params: {
  redirect_uri: string;
  tenant_id: number;
  redirect?: string;
}): Promise<DingTalkAuthorizeUrlResponse> {
  return publicRequest<DingTalkAuthorizeUrlResponse>('/auth/dingtalk/authorize-url', {
    params: {
      redirect_uri: params.redirect_uri,
      tenant_id: params.tenant_id,
      redirect: params.redirect,
    },
  });
}

export async function dingtalkLoginCallback(data: {
  code: string;
  state?: string;
  tenant_id?: number;
}): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/dingtalk/callback', { method: 'POST', data });
}

export interface FeishuAuthorizeUrlResponse {
  authorize_url: string;
  state: string;
}

export async function getFeishuAuthorizeUrl(params: {
  redirect_uri: string;
  tenant_id: number;
  redirect?: string;
}): Promise<FeishuAuthorizeUrlResponse> {
  return publicRequest<FeishuAuthorizeUrlResponse>('/auth/feishu/authorize-url', {
    params: {
      redirect_uri: params.redirect_uri,
      tenant_id: params.tenant_id,
      redirect: params.redirect,
    },
  });
}

export async function feishuLoginCallback(data: {
  code: string;
  state?: string;
  tenant_id?: number;
  redirect_uri?: string;
}): Promise<LoginResponse> {
  return publicRequest<LoginResponse>('/auth/feishu/callback', { method: 'POST', data });
}

export async function searchTenants(keyword: string): Promise<TenantSearchResponse> {
  return publicRequest<TenantSearchResponse>('/tenants/search', { params: { keyword, page: 1, page_size: 10 } });
}

export async function checkTenantDomain(domain: string): Promise<TenantCheckResponse> {
  return publicRequest<TenantCheckResponse>(`/tenants/check-domain/${encodeURIComponent(domain.trim())}`);
}

export async function registerPersonal(data: PersonalRegisterRequest): Promise<PersonalRegisterResponse> {
  return publicRequest<PersonalRegisterResponse>('/auth/register/personal', { method: 'POST', data });
}

export async function registerOrganization(data: OrganizationRegisterRequest): Promise<OrganizationRegisterResponse> {
  return publicRequest<OrganizationRegisterResponse>('/auth/register/organization', { method: 'POST', data });
}
