/**
 * API 基础配置
 * 
 * 定义 API 基础 URL 和通用配置
 */

// 使用 Fetch API 进行 HTTP 请求
import {
  clearAuth,
  getToken,
  getTokenTenantId,
  isTokenExpired,
  isInfraSuperAdminFromToken,
  syncStoredTenantId,
} from '../utils/auth';
import { updateLastActivity, incrementPendingRequests, decrementPendingRequests } from '../utils/activityUtils';
import { handleNetworkError, handleServerError, withRetry } from '../utils/errorRecovery';
import { navigateTo } from '../utils/navigation';
import { redirectAfterLogout } from '../utils/loginEntry';
import { isTenantExpiredApiDetail, TENANT_EXPIRED_MESSAGE } from '../utils/tenantAccess';
import { isKuaireportSharedApiPath, isKuaireportSharedBrowsePath } from '../utils/kuaireportSharedPath';
import { webClientChannelHeaders } from '../utils/clientChannel';
import {
  isRequestCancellation,
  trackInflightApiAbortController,
} from '../utils/requestCancellation';
// 站点设置「网络与重试 → 请求超时时间」的运行时真源（weather.ts 同款先例；
// 仅在请求时才解引用 store，模块级循环引用安全）
import { useConfigStore } from '../stores/configStore';
import { readApiResponseData, resolveApiResponseType, type ApiResponseType } from './apiResponse';

export type { ApiResponseType } from './apiResponse';

/**
 * 站点设置 network.timeout（毫秒）。
 * 默认 10000 从 2026-12-03 起被套到所有未单独指定超时的接口上，
 * 超过 10 秒的页面被浏览器中止（此前该值只保存、不生效）。
 * 低于服务端 30 秒上限的值不再作为浏览器中止线。
 */
const SITE_TIMEOUT_APPLIES_ABOVE_MS = 30000;

function resolveDefaultRequestTimeoutMs(): number | undefined {
  const configured = useConfigStore.getState().getConfig('network.timeout', undefined) as unknown;
  const n = typeof configured === 'number' ? configured : Number(configured);
  if (!Number.isFinite(n) || n < SITE_TIMEOUT_APPLIES_ABOVE_MS) return undefined;
  return n;
}

/**
 * API 基础 URL
 */
export const API_BASE_URL = '/api/v1';

function readTenantIdFromStorageOrUserInfo(): string | null {
  try {
    const tenantId = localStorage.getItem('tenant_id');
    if (tenantId !== null && tenantId !== undefined && tenantId !== '') {
      const trimmedTenantId = tenantId.trim();
      if (trimmedTenantId !== '') {
        return trimmedTenantId;
      }
    }
  } catch (error) {
    console.warn('⚠️ 读取 localStorage tenant_id 失败:', error);
  }

  try {
    const userInfoStr = localStorage.getItem('user_info');
    if (userInfoStr) {
      const userInfo = JSON.parse(userInfoStr);
      const tenantIdFromUserInfo = userInfo?.tenant_id || userInfo?.tenantId;
      if (tenantIdFromUserInfo !== undefined && tenantIdFromUserInfo !== null) {
        const tenantIdStr = String(tenantIdFromUserInfo).trim();
        if (tenantIdStr !== '') {
          syncStoredTenantId(tenantIdStr);
          return tenantIdStr;
        }
      }
    }
  } catch (error) {
    console.warn('⚠️ 解析 user_info 失败:', error);
  }

  return null;
}

/**
 * 获取当前 API 请求应携带的组织 ID
 *
 * - 平台超管：localStorage / user_info 中选定的组织（JWT 不含 tenant_id）
 * - 普通用户：JWT tenant_id 为真源，并回写 localStorage，避免切换后仍带上一组织请求头
 */
export function getCurrentTenantId(): string | null {
  if (!isInfraSuperAdminFromToken()) {
    const jwtTenantId = getTokenTenantId();
    if (jwtTenantId != null) {
      const jwtStr = String(jwtTenantId);
      syncStoredTenantId(jwtStr);
      return jwtStr;
    }
  }
  return readTenantIdFromStorageOrUserInfo();
}

/**
 * P3-D-X：非 apiRequest 的 raw fetch 统一拼 Authorization + X-Tenant-ID + X-Client-Channel
 *（禁止业务页/服务各自手写 localStorage 租户头；写接口缺渠道会被后端 403）
 */
export function buildAuthTenantHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    ...webClientChannelHeaders(),
  };
  const token = getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const tenantId = getCurrentTenantId();
  if (tenantId) {
    headers['X-Tenant-ID'] = tenantId;
  }
  return headers;
}

/** 写请求用的 raw fetch 头（渠道 + 鉴权 + 幂等键） */
export function buildWriteAuthHeaders(
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...buildAuthTenantHeaders(),
    ...extra,
  };
  const hasIdempotency = Object.keys(headers).some(
    (k) => k.toLowerCase() === 'idempotency-key',
  );
  if (!hasIdempotency) {
    headers['Idempotency-Key'] =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
  return headers;
}

/**
 * 将接口错误里的 detail / message 等统一为字符串（避免对数组、对象调用 .includes 报错；供 message/notification 展示）
 */
export function formatApiErrorDetail(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    const first = raw[0] as { msg?: string } | undefined;
    return first?.msg != null ? String(first.msg) : JSON.stringify(raw);
  }
  if (typeof raw === 'object') {
    const d = raw as { message?: string; trace_id?: string };
    // 面向客户只展示业务文案；trace_id 留在响应体供排查，不拼进 Toast
    if (d.message != null) {
      return String(d.message);
    }
    return JSON.stringify(raw);
  }
  return String(raw);
}

/**
 * 通用 API 响应接口
 */
export interface ApiResponse<T = any> {
  code: number;
  message: string;
  data: T;
}

/**
 * 分页响应接口
 */
export interface PageResponse<T = any> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

/**
 * 通用 API 请求函数
 *
 * @param url - 请求 URL
 * @param options - 请求选项
 * @param options.method - HTTP 方法（GET, POST, PUT, DELETE 等）
 * @param options.data - 请求体数据（会自动序列化为 JSON）
 * @param options.body - 请求体（如果提供了 data，则忽略此字段）
 * @param options.headers - 请求头
 * @param options.responseType - 响应体读取方式：json（缺省，解析并解包）/ blob（Excel、PDF 等文件）/ text（CSV 等文本）
 * @returns 响应数据
 */
export async function apiRequest<T = any>(
  url: string,
  options?: {
    method?: string;
    data?: any;
    body?: any;
    params?: Record<string, any>; // 查询参数
    headers?: Record<string, string>;
    /** 请求超时（毫秒）。启动壳层接口建议 12–15s，避免后端 reload 时长时间转圈 */
    timeoutMs?: number;
    /** 覆盖默认网络重试次数（默认 2）；启动壳层建议 1 */
    maxRetries?: number;
    signal?: AbortSignal;
    /** 为 true 时不弹出全局 5xx 网关弹窗（调用方自行处理；用于并行预取、轮询等） */
    suppressErrorToast?: boolean;
    /** 与 suppressErrorToast 同义：后台/轮询请求，网关 5xx 不打扰用户 */
    background?: boolean;
    /**
     * 仅 GET：为 true 时仍弹出 502/503/504 全局弹窗（默认 GET 不弹，避免空闲轮询误报「操作超时」）
     */
    notifyOnGatewayError?: boolean;
    /** 响应体读取方式，缺省 json；blob / text 用于文件导出等非 JSON 响应，原样返回 */
    responseType?: ApiResponseType;
    [key: string]: any;
  }
): Promise<T> {
  // ⚠️ 关键修复：确保 url 是字符串类型
  if (typeof url !== 'string') {
    console.error('❌ apiRequest: url 必须是字符串类型，当前类型:', typeof url, '值:', url);
    throw new Error(`apiRequest: url 必须是字符串类型，当前类型: ${typeof url}`);
  }
  
  // 使用相对路径，确保代理生效
  // 相对路径会被 Vite 的 proxy 配置自动代理到后端服务器
  let requestUrl = `${API_BASE_URL}${url}`;
  
  // 处理查询参数（数组会序列化为重复的 key，如 material_ids=1&material_ids=2）
  if (options?.params) {
    const searchParams = new URLSearchParams();
    Object.entries(options.params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        if (Array.isArray(value)) {
          value.forEach((v) => searchParams.append(key, String(v)));
        } else {
          searchParams.append(key, String(value));
        }
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      requestUrl += `?${queryString}`;
    }
  }

  // 检查是否是公开接口（登录、注册等接口不应该携带 token）
  // ⚠️ 关键修复：使用精确匹配，避免误匹配包含 '/login' 的其他路径（如 '/core/login-logs'）
  const isShareBrowse = isKuaireportSharedBrowsePath();
  const isPublicEndpoint =
    url === '/auth/login' ||
    url.startsWith('/auth/login?') ||
    url === '/auth/guest-login' ||
    url.startsWith('/auth/guest-login?') ||
    (url === '/login' || url === '/infra/login') ||
    url.startsWith('/login?') ||
    url === '/auth/register' ||
    url.startsWith('/auth/register?') ||
    url === '/register' ||
    url.startsWith('/register?') ||
    url.startsWith('/tenants/search') ||
    url.startsWith('/tenants/check-domain') ||
    isKuaireportSharedApiPath(url) ||
    isShareBrowse;
  
  // ========== 重写：简化 Token 和 Tenant ID 获取逻辑 ==========
  
  // 1. 获取 Token（公开接口不需要）
  const token = !isPublicEndpoint ? getToken() : null;
  
  // 调试日志：检查 Token（已禁用以减少控制台输出）
  // if (!isPublicEndpoint) {
  //   console.log('🔍 apiRequest 调试:', {
  //     url,
  //     hasToken: !!token,
  //     tokenLength: token?.length || 0,
  //     tokenPreview: token ? `${token.substring(0, 20)}...` : 'null',
  //   });
  // }
  
  // 2. 获取 Tenant ID（公开接口不需要）
  let tenantId: string | null = null;

  if (!isPublicEndpoint) {
    tenantId = getCurrentTenantId();
  }
  
  // 3. 构建请求头
  const headers: Record<string, string> = {};

  // Content-Type（FormData 时不设置，让浏览器自动设置）
  const isFormData = options?.body instanceof FormData;
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  // 客户端渠道（登录日志设备识别；PC / 工位由 VITE_CLIENT_CHANNEL 区分）
  Object.assign(headers, webClientChannelHeaders());

  // 写请求自动带幂等键（后端可回放/去重；调用方已传则不覆盖）
  const method = String(options?.method || 'GET').toUpperCase();
  const isWriteMethod = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const hasIdempotency = Object.keys(headers).some((k) => k.toLowerCase() === 'idempotency-key');
  if (isWriteMethod && !hasIdempotency && !isPublicEndpoint) {
    const uuid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    headers['Idempotency-Key'] = uuid;
  }

  // Authorization（公开接口不需要）
  if (token && !isPublicEndpoint) {
    headers['Authorization'] = `Bearer ${token}`;
    // console.log('✅ apiRequest: 添加 Authorization 头');
  }

  // X-Tenant-ID（所有非公开接口都需要添加，因为后端所有需要租户上下文的API都需要这个请求头）
  if (!isPublicEndpoint && tenantId) {
    headers['X-Tenant-ID'] = tenantId;
    // console.log('✅ apiRequest: 添加 X-Tenant-ID 头:', tenantId);
  }
  
  // 5. 验证必需信息（需要认证的接口必须有 Token）
  // ⚠️ 移除前端检查，让请求发送到后端，由后端统一处理认证失败
  // 这样可以避免前端和后端认证逻辑不一致的问题
  // if (!isPublicEndpoint && !token) {
  //   console.error('❌ apiRequest: 前端检查 Token 缺失，拒绝请求', {
  //     url,
  //     isPublicEndpoint,
  //   });
  //   return Promise.reject({
  //     response: {
  //       status: 401,
  //       data: { detail: 'Token缺失' },
  //     },
  //     message: 'Token缺失',
  //   });
  // }
  
  // 合并用户自定义的 headers（如果是 FormData，需要删除 Content-Type）
  if (options?.headers) {
    Object.entries(options.headers).forEach(([key, value]) => {
      // 如果是 FormData，忽略 Content-Type，让浏览器自动设置
      if (isFormData && key.toLowerCase() === 'content-type') {
        return;
      }
      headers[key] = value;
    });
  }

  // 构建请求配置
  const fetchOptions: RequestInit = {
    method: options?.method || 'GET',
    headers,
    // 避免浏览器对同源 GET（如列表）使用启发式缓存，导致确认后仍看到旧状态
    cache: 'no-store',
  };

  // 处理请求体：如果提供了 data，则序列化为 JSON；否则使用 body
  if (options?.data !== undefined) {
    fetchOptions.body = JSON.stringify(options.data);
  } else if (options?.body !== undefined) {
    if (isFormData) {
      // FormData 直接使用，不序列化
      fetchOptions.body = options.body;
    } else {
      fetchOptions.body = typeof options.body === 'string' 
        ? options.body 
        : JSON.stringify(options.body);
    }
  }

  // 合并其他选项（排除已单独处理的字段，避免 timeoutMs 等污染 RequestInit）
  const {
    data: _optionsData,
    body: _optionsBody,
    headers: userHeaders,
    timeoutMs,
    maxRetries,
    signal: userSignal,
    responseType: _optionsResponseType,
    ...otherOptions
  } = options || {};

  // ⚠️ 关键修复：确保 headers 不被覆盖
  // Object.assign 会覆盖 headers，所以我们需要在最后再次设置 headers
  Object.assign(fetchOptions, otherOptions);

  // 确保 headers 始终使用我们构建的 headers（包含 X-Tenant-ID）
  fetchOptions.headers = headers;

  // ⚠️ 关键：在请求发起时即更新活动时间（而非仅响应成功时）
  // 避免长耗时请求（导出、报表等）期间因未收到响应而被误判为无操作导致登出
  if (!isPublicEndpoint) {
    updateLastActivity(true);
    incrementPendingRequests();
  }

  let response: Response;
  let data: any;
  // responseType 为 blob / text 且后端确实回了文件 / 文本：响应体原样返回，不走 JSON 解包
  let rawBody = false;
  const responseType = resolveApiResponseType(options?.responseType);

  // 调用方显式 timeoutMs 优先；未指定时回落到站点设置 network.timeout（此前该设置只写不读）
  const effectiveTimeoutMs =
    typeof timeoutMs === 'number' && timeoutMs > 0
      ? timeoutMs
      : resolveDefaultRequestTimeoutMs();

  try {
    // 连接重置/不稳定时自动重试，减少「多刷新几次才能出来」的现象
    // 每次 attempt 新建 AbortController：超时 abort 后信号不可复用
    const result = await withRetry(
      async () => {
        const attemptController = new AbortController();
        const untrackInflight = trackInflightApiAbortController(attemptController);
        const onUserAbort = () => attemptController.abort(userSignal?.reason);
        if (userSignal) {
          if (userSignal.aborted) {
            attemptController.abort(userSignal.reason);
          } else {
            userSignal.addEventListener('abort', onUserAbort, { once: true });
          }
        }
        let attemptTimeoutId: ReturnType<typeof setTimeout> | undefined;
        if (typeof effectiveTimeoutMs === 'number' && effectiveTimeoutMs > 0) {
          attemptTimeoutId = setTimeout(() => {
            attemptController.abort(
              new DOMException(`请求超时（${effectiveTimeoutMs}ms）`, 'TimeoutError'),
            );
          }, effectiveTimeoutMs);
        }
        try {
          const res = await fetch(requestUrl, {
            ...fetchOptions,
            signal: attemptController.signal,
          });
          const { data: body, isRawBody } = await readApiResponseData(res, responseType);
          return { res, data: body, isRawBody };
        } finally {
          untrackInflight();
          if (attemptTimeoutId) clearTimeout(attemptTimeoutId);
          if (userSignal) userSignal.removeEventListener('abort', onUserAbort);
        }
      },
      {
        maxRetries: typeof maxRetries === 'number' ? maxRetries : 2,
        retryDelay: 800,
        shouldRetry: (error: any, attempt: number) => {
          if (isRequestCancellation(error) || isRequestCancellation(error?.originalError)) {
            return false;
          }
          const msg = String(error?.message || error?.name || '').toLowerCase();
          if (msg.includes('timeout') || error?.name === 'TimeoutError') return false;
          if ([401, 400].includes(error?.response?.status)) return false;
          // 超时和网关错误不再自动重试：用户已经等满时限，再打一次只会延长卡顿。
          if ([502, 503, 504].includes(error?.response?.status)) return false;
          return (
            msg.includes('fetch') ||
            msg.includes('network') ||
            msg.includes('failed to fetch') ||
            msg.includes('connection reset') ||
            msg.includes('econnreset')
          );
        },
      }
    );
    response = result.res;
    data = result.data;
    rawBody = result.isRawBody;
  } catch (fetchError: any) {
    if (!isPublicEndpoint) {
      // 请求已结束（失败）：仍视为一次交互，避免长耗时/失败后仅沿用「发起时刻」被判无操作
      updateLastActivity(true);
      decrementPendingRequests();
    }
    if (isRequestCancellation(fetchError) || isRequestCancellation(fetchError?.originalError)) {
      throw fetchError;
    }
    handleNetworkError(fetchError?.originalError || fetchError);
    const err = new Error(fetchError?.message || '网络连接失败') as any;
    err.originalError = fetchError;
    throw err;
  }

  try {
    // 文件 / 文本类响应（responseType: 'blob' | 'text'）原样返回
    if (rawBody) {
      return data as T;
    }

    // 检查响应状态
    if (!response.ok) {
      // 处理网络错误
      if (!response.ok && response.status === 0) {
        handleNetworkError(new Error('网络连接失败'));
        const error = new Error('网络连接失败') as any;
        error.response = { data, status: response.status };
        throw error;
      }
      
      // 网关 5xx：写请求或显式要求时弹窗；只读 GET 默认不弹（顶栏 IM/菜单徽章等轮询）
      const httpMethod = String(options?.method || 'GET').toUpperCase();
      const shouldNotifyGatewayError =
        !options?.suppressErrorToast &&
        options?.background !== true &&
        (httpMethod !== 'GET' || options?.notifyOnGatewayError === true);
      if (response.status >= 500 && response.status < 600 && shouldNotifyGatewayError) {
        handleServerError({ response: { status: response.status, data } });
      }
      
      // 处理 401 未授权错误
      if (response.status === 401) {
        // ⚠️ 关键修复：区分公开接口和其他接口的错误处理
        // ⚠️ 关键修复：使用精确匹配，避免误匹配包含 '/login' 的其他路径（如 '/core/login-logs'）
        const isPublicEndpoint =
          url === '/auth/login' ||
          url.startsWith('/auth/login?') ||
          url === '/infra/auth/login' ||
          url.startsWith('/infra/auth/login?') ||
          url === '/auth/guest-login' ||
          url.startsWith('/auth/guest-login?') ||
          (url === '/login' || url === '/infra/login') ||
          url.startsWith('/login?') ||
          url === '/auth/register' ||
          url.startsWith('/auth/register?') ||
          url === '/register' ||
          url.startsWith('/register?') ||
          url.startsWith('/tenants/search') ||
          url.startsWith('/tenants/check-domain') ||
          isKuaireportSharedApiPath(url);
        if (isPublicEndpoint) {
          // 公开接口返回 401，说明认证失败（登录：用户名或密码错误；注册：可能的问题）
          // 尝试从响应中提取错误信息
          const errorMessage = data?.detail || data?.message || (url.includes('/register') ? '注册失败' : '用户名或密码错误');
          const error = new Error(errorMessage) as any;
          error.response = { data, status: response.status };
          throw error;
        } else {
          const sessionDetail = formatApiErrorDetail(data?.detail || data?.message || '');
          if (isTenantExpiredApiDetail(sessionDetail)) {
            clearAuth();
            try {
              const { useGlobalStore } = await import('../stores/globalStore');
              useGlobalStore.getState().setCurrentUser(undefined);
            } catch {
              /* ignore */
            }
            const currentPath = window.location.pathname;
            if (
              !isKuaireportSharedBrowsePath(currentPath) &&
              currentPath !== '/login' &&
              currentPath !== '/infra/login'
            ) {
              redirectAfterLogout();
            }
            const error = new Error(sessionDetail || TENANT_EXPIRED_MESSAGE) as any;
            error.response = { data, status: response.status };
            throw error;
          }

          // 其它接口 401：只允许「访问令牌已失效且续期被服务端明确拒绝」时结束会话。
          // 续期成功后同一接口仍 401 = 业务/权限/上下文问题，禁止 clearAuth。
          const throwTransient401 = (message: string) => {
            const error = new Error(message) as any;
            error.response = { data, status: response.status };
            error.isTransientAuthRefreshFailure = true;
            throw error;
          };

          if (options?.__skipAuthRefresh) {
            const error = new Error(
              formatApiErrorDetail(data?.detail) || data?.message || '请求未被授权',
            ) as any;
            error.response = { data, status: response.status };
            throw error;
          }

          let refreshResult: Awaited<
            ReturnType<
              typeof import('../utils/tokenRefresh').refreshAccessTokenDetailed
            >
          >;
          try {
            const { refreshAccessTokenDetailed } = await import('../utils/tokenRefresh');
            refreshResult = await refreshAccessTokenDetailed();
          } catch {
            throwTransient401('网络异常，请重试');
          }
          if (refreshResult.ok) {
            return apiRequest<T>(url, { ...options, __skipAuthRefresh: true });
          }
          if (refreshResult.reason === 'network') {
            throwTransient401('网络异常，请重试');
          }

          const tokenNow = getToken();
          if (tokenNow && !isTokenExpired(tokenNow)) {
            throwTransient401(
              formatApiErrorDetail(data?.detail) || data?.message || '请求未被授权',
            );
          }
          if (refreshResult.reason !== 'rejected' && refreshResult.reason !== 'no_token') {
            throwTransient401('网络异常，请重试');
          }

          clearAuth();

          try {
            const { useGlobalStore } = await import('../stores/globalStore');
            const store = useGlobalStore.getState();
            store.setCurrentUser(undefined);
          } catch (e) {
            // 忽略导入错误
          }

          const currentPath = window.location.pathname;
          if (
            !isKuaireportSharedBrowsePath(currentPath) &&
            currentPath !== '/login' &&
            currentPath !== '/infra/login'
          ) {
            redirectAfterLogout();
          }

          const error = new Error('认证已过期，请重新登录') as any;
          error.response = { data, status: response.status };
          throw error;
        }
      }
      
      // 组织已过期等业务禁用：清会话并回登录页
      if (response.status === 403) {
        const forbiddenDetail = formatApiErrorDetail(
          data?.detail || data?.message || '',
        );
        if (isTenantExpiredApiDetail(forbiddenDetail)) {
          clearAuth();
          try {
            const { useGlobalStore } = await import('../stores/globalStore');
            useGlobalStore.getState().setCurrentUser(undefined);
          } catch {
            /* ignore */
          }
          const currentPath = window.location.pathname;
          if (
            !isKuaireportSharedBrowsePath(currentPath) &&
            currentPath !== '/login' &&
            currentPath !== '/infra/login'
          ) {
            redirectAfterLogout();
          }
          const error = new Error(forbiddenDetail || TENANT_EXPIRED_MESSAGE) as any;
          error.response = { data, status: response.status };
          throw error;
        }
      }

      // 处理 400 错误（可能是组织上下文未设置或其他验证错误）
      if (response.status === 400) {
        const rawErrorDetail =
          data?.detail ||
          data?.message ||
          (data?.success === false && data?.error?.message ? data.error.message : '');
        const errorDetail = formatApiErrorDetail(rawErrorDetail);
        if (import.meta.env.DEV) {
          console.error('❌ 400 错误详情:', {
            url,
            errorDetail,
            rawErrorDetail,
            fullResponse: data,
            localStorage_tenant_id: localStorage.getItem('tenant_id'),
            user_info: localStorage.getItem('user_info'),
          });
        }
        
        if (errorDetail.includes('组织上下文未设置') || errorDetail.includes('tenant')) {
          // 尝试再次获取 tenant_id
          const retryTenantId = getCurrentTenantId();
          if (!retryTenantId) {
            const error = new Error('组织上下文未设置，请重新登录') as any;
            error.response = { data, status: response.status };
            throw error;
          }
        }
        
        // 如果是其他 400 错误，直接抛出详细错误信息
        if (errorDetail) {
          const error = new Error(errorDetail) as any;
          error.response = { data, status: response.status };
          throw error;
        }
      }
      
      // 尝试从响应体中提取错误信息
      if (data && typeof data === 'object') {
        // 如果是统一错误格式 { success: false, error: ... }
        if (data.success === false && data.error) {
          const detailMsg =
            typeof data.error.details?.message === 'string' ? data.error.details.message : '';
          const errorMessage = data.error.message || data.error.details || '请求失败';
          // INTERNAL_SERVER_ERROR 常把真实原因放在 details.message（如库存不足 ValueError）
          const resolved =
            data.error.code === 'INTERNAL_SERVER_ERROR' && detailMsg
              ? detailMsg
              : errorMessage;
          const error = new Error(
            import.meta.env.DEV &&
              detailMsg &&
              resolved !== detailMsg &&
              data.error.code !== 'INTERNAL_SERVER_ERROR'
              ? `${resolved}: ${detailMsg}`
              : resolved,
          ) as any;
          error.response = { data, status: response.status };
          throw error;
        }
        // 如果是 FastAPI 错误格式 { detail: ... }
        if (data.detail) {
          let errorMessage: string;
          if (typeof data.detail === 'string') {
            errorMessage = data.detail;
          } else if (Array.isArray(data.detail)) {
            // Pydantic 校验：带上字段路径，避免只显示无上下文的 "Field required"
            errorMessage =
              data.detail
                .map((e: { loc?: unknown[]; msg?: string }) => {
                  const msg = e?.msg != null ? String(e.msg) : '';
                  const locParts = Array.isArray(e?.loc)
                    ? e.loc.filter((p) => p !== 'body' && p !== 'query' && p !== 'path').map(String)
                    : [];
                  const field = locParts.length ? locParts.join('.') : '';
                  if (field && msg) return `${field}: ${msg}`;
                  return msg || field;
                })
                .filter(Boolean)
                .join('；') || JSON.stringify(data.detail);
          } else {
            // 新兼容：支持后端 detail 结构化对象 { message, trace_id }
            // 客户 Toast 只展示 message；trace_id 挂到 error 上供控制台/支持排查
            const detailObj = data.detail as { message?: string; trace_id?: string };
            errorMessage = detailObj?.message || JSON.stringify(data.detail);
          }
          // 对于 404 错误，如果 detail 是 "Not Found"，提供更友好的错误信息
          if (response.status === 404) {
            if (errorMessage === 'Not Found' || errorMessage.includes('Not Found')) {
              errorMessage = `接口不存在: ${url}`;
            }
            // 其他情况直接使用后端返回的错误信息（不进行任何拼接）
          }
          const error = new Error(errorMessage) as any;
          error.response = { data, status: response.status };
          const detailTrace =
            data.detail && typeof data.detail === 'object' && !Array.isArray(data.detail)
              ? (data.detail as { trace_id?: string }).trace_id
              : undefined;
          if (detailTrace) {
            error.traceId = detailTrace;
          }
          throw error;
        }
        // 如果是旧格式 { code: ..., message: ... }
        if (data.code && data.code !== 200) {
          const error = new Error(data.message || '请求失败') as any;
          error.response = { data, status: response.status };
          throw error;
        }
      }
      // 如果无法提取错误信息，使用默认错误
      // 对于 404 错误，提供更友好的错误信息
      let errorMessage = `HTTP error! status: ${response.status}`;
      if (response.status === 404) {
        errorMessage = `接口不存在: ${url}`;
      }
      const error = new Error(errorMessage) as any;
      error.response = { data, status: response.status };
      throw error;
    }

    // 检查后端响应格式
    if (data && typeof data === 'object') {
      const responseObj = data as any;

      // 如果是列表响应格式 { success: true, data: [...], total: ... }
      // 需要返回整个对象，而不是只返回 data，因为前端需要 total 和 success
      if (responseObj.success === true && 'data' in responseObj && 'total' in responseObj) {
        return responseObj;
      }

      // 如果是成功响应 { success: true, data: ... }（非列表响应）
      if (responseObj.success === true && 'data' in responseObj) {
        const inner = responseObj.data;
        // 批量操作结果：{ success_count / failed_count }。若只解包 data，
        // 调用方读 result.success 会得到 undefined，误报「部分删除失败」。
        if (
          inner &&
          typeof inner === 'object' &&
          !Array.isArray(inner) &&
          ('failed_count' in inner || 'success_count' in inner)
        ) {
          return {
            ...inner,
            success: true,
            message: typeof responseObj.message === 'string' ? responseObj.message : '',
            data: inner,
          } as T;
        }
        return inner;
      }

      // 数据集查询 ExecuteQueryResponse：HTTP 200、success=false 时 error 为字符串（非 { message } 对象）
      // 须整包返回，否则下方会把 error 当对象读 .message 变成泛化的「请求失败」
      if (
        responseObj.success === false &&
        Array.isArray(responseObj.data) &&
        'elapsed_time' in responseObj &&
        (responseObj.error === null ||
          responseObj.error === undefined ||
          typeof responseObj.error === 'string')
      ) {
        return responseObj as T;
      }

      // 批量操作部分失败：{ success: false, message, data: { failed_count, ... } }（无 error 字段）
      if (
        responseObj.success === false &&
        responseObj.data &&
        typeof responseObj.data === 'object' &&
        !Array.isArray(responseObj.data) &&
        ('failed_count' in responseObj.data || 'success_count' in responseObj.data) &&
        !('error' in responseObj)
      ) {
        const inner = responseObj.data;
        return {
          ...inner,
          success: false,
          message: typeof responseObj.message === 'string' ? responseObj.message : '',
          data: inner,
        } as T;
      }

      // 如果是错误响应 { success: false, error: string | object }
      if (responseObj.success === false && 'error' in responseObj) {
        const err = responseObj.error;
        const msg =
          typeof err === 'string'
            ? err
            : err && typeof err === 'object'
              ? err.message || err.details || '请求失败'
              : '请求失败';
        throw new Error(msg);
      }

      // 如果是旧格式 { code: 200, message: ..., data: ... }
      if ('data' in responseObj && 'code' in responseObj) {
        if (responseObj.code === 200) {
          return responseObj.data;
        } else {
          throw new Error(responseObj.message || '请求失败');
        }
      }
    }

    // 直接返回响应（兼容简单数据响应）
    return data;
  } catch (error: any) {
    // 如果错误已经有 response 信息（我们在上面已经处理过了），直接抛出
    if (error.response) {
      throw error;
    }
    
    // 如果是网络错误或其他错误，包装后抛出
    const wrappedError = new Error(error.message || '请求失败') as any;
    wrappedError.originalError = error;
    throw wrappedError;
  } finally {
    if (!isPublicEndpoint) {
      // 任意完成态（成功、HTTP 错误、业务抛错）均刷新活动时间，与 pending 归零同步，消除「长请求刚结束即判 idle」的窗口
      updateLastActivity(true);
      decrementPendingRequests();
    }
  }
}

/** api 便捷方法的可选项（字段含义同 apiRequest） */
type ApiRequestOptions = {
  params?: Record<string, any>;
  headers?: Record<string, string>;
  /** 响应体读取方式，缺省 json；blob / text 用于文件导出等非 JSON 响应，原样返回 */
  responseType?: ApiResponseType;
};

/**
 * API 便捷对象
 * 
 * 提供 get、post、put、delete 等便捷方法，内部调用 apiRequest
 */
export const api = {
  /**
   * GET 请求
   */
  get: <T = any>(url: string, options?: ApiRequestOptions): Promise<T> => {
    return apiRequest<T>(url, { ...options, method: 'GET' });
  },

  /**
   * POST 请求
   */
  post: <T = any>(url: string, data?: any, options?: ApiRequestOptions): Promise<T> => {
    return apiRequest<T>(url, { ...options, method: 'POST', data });
  },

  /**
   * PUT 请求
   */
  put: <T = any>(url: string, data?: any, options?: ApiRequestOptions): Promise<T> => {
    return apiRequest<T>(url, { ...options, method: 'PUT', data });
  },

  /**
   * DELETE 请求
   */
  delete: <T = any>(url: string, options?: ApiRequestOptions): Promise<T> => {
    return apiRequest<T>(url, { ...options, method: 'DELETE' });
  },

  /**
   * PATCH 请求
   */
  patch: <T = any>(url: string, data?: any, options?: ApiRequestOptions): Promise<T> => {
    return apiRequest<T>(url, { ...options, method: 'PATCH', data });
  },
};
