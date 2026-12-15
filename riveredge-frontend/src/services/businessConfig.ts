/**
 * 业务配置 API 服务
 *
 * 变更说明（2026 重构）：
 * - 业务蓝图设置已下线；功能开关改由菜单管理控制，审核改由流程设置控制。
 * - 本文件仅保留纯「参数」读写（bom / sales / purchase / finance 等）
 *   以及 PRO 功能检查相关接口。旧版 modules/nodes/running-mode/
 *   complexity-presets/templates 接口已删除。
 */

import { apiRequest } from './api';

export interface BusinessConfig {
  parameters: Record<string, Record<string, any>>;
}

export interface ProcessParameterUpdateRequest {
  category: string;
  parameter_key: string;
  value: any;
  migrate_opposite_invoices?: boolean;
}

export interface BatchProcessParameterUpdateRequest {
  parameters: Record<string, Record<string, any>>;
  migrate_opposite_invoices?: boolean;
}

export type InvoiceSettlementModeMigrationPreview = {
  current_mode: string;
  target_mode: string;
  purchase_opposite_count: number;
  sales_opposite_count: number;
  needs_migration: boolean;
};

export async function previewInvoiceSettlementModeMigration(
  targetMode: string,
): Promise<InvoiceSettlementModeMigrationPreview> {
  return apiRequest<InvoiceSettlementModeMigrationPreview>(
    '/infra/business-config/parameters/invoice-settlement-mode-migration-preview',
    {
      method: 'GET',
      params: { target_mode: targetMode },
    },
  );
}

export interface BusinessConfigSchema {
  processRegistry?: Record<string, string[]>;
  processRegistryMeta?: Record<string, { labelKey?: string; descriptionKey?: string }>;
  processRegistryParamMeta?: Record<string, Record<string, { labelKey?: string; descriptionKey?: string }>>;
  processRegistryControlMeta?: Record<
    string,
    Record<string, { type?: 'boolean' | 'number' | 'string' | 'color' | 'select'; min?: number; max?: number; options?: { value: string; labelKey: string }[] }>
  >;
  parameterRegistry?: Record<string, string[]>;
  parameterRegistryMeta?: Record<string, { labelKey?: string; descriptionKey?: string }>;
  parameterRegistryParamMeta?: Record<string, Record<string, { labelKey?: string; descriptionKey?: string }>>;
  parameterRegistryControlMeta?: Record<
    string,
    Record<string, { type?: 'boolean' | 'number' | 'string' | 'color' | 'select'; min?: number; max?: number; options?: { value: string; labelKey: string }[] }>
  >;
  parameterKeys: Record<string, string[]>;
  parameterImplementation?: Record<string, Record<string, boolean>>;
}

export async function getBusinessConfigSchema(): Promise<BusinessConfigSchema> {
  return apiRequest<BusinessConfigSchema>('/infra/business-config/schema', {
    method: 'GET',
  });
}

export async function getBusinessConfig(): Promise<BusinessConfig> {
  return apiRequest<BusinessConfig>('/infra/business-config', {
    method: 'GET',
  });
}

/** 平台文件上传硬上限（与后端 infra MAX_FILE_SIZE 默认一致，单位 MB） */
export const PLATFORM_MAX_UPLOAD_SIZE_MB = 200;

/** 图纸主文件/附件上传大小上限（MB，默认 200，可配至平台硬上限） */
export function resolveDrawingMaxUploadSizeMb(
  config: BusinessConfig | null | undefined,
): number {
  const raw = config?.parameters?.master_data?.drawing_max_upload_size_mb;
  let mb = 200;
  if (raw != null) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      mb = Math.floor(parsed);
    }
  }
  return Math.max(1, Math.min(PLATFORM_MAX_UPLOAD_SIZE_MB, mb));
}

export function resolveDrawingMaxUploadBytes(
  config: BusinessConfig | null | undefined,
): number {
  return resolveDrawingMaxUploadSizeMb(config) * 1024 * 1024;
}

/** 是否开启试运营模式（读取 parameters.common.trial_run_mode，默认 false） */
export function isTrialRunModeEnabled(config: BusinessConfig | null | undefined): boolean {
  return Boolean(config?.parameters?.common?.trial_run_mode);
}

/** 系统管理员是否可反审全单据（parameters.common.admin_revoke_all_documents，默认 false） */
export function isAdminRevokeAllDocumentsEnabled(
  config: BusinessConfig | null | undefined,
): boolean {
  return Boolean(config?.parameters?.common?.admin_revoke_all_documents);
}

/**
 * 单据物料下拉是否允许「快速新增物料」。
 * 读取 parameters.master_data.allow_material_quick_create；缺省 true（保持历史行为）。
 */
export type MaterialCodeSearchMode = 'fuzzy' | 'prefix';

export function resolveMaterialCodeSearchMode(
  config: BusinessConfig | null | undefined,
): MaterialCodeSearchMode {
  const raw = config?.parameters?.master_data?.material_code_search_mode;
  if (raw === 'prefix' || raw === 'fuzzy') return raw;
  const text = String(raw ?? '').trim().toLowerCase();
  return text === 'prefix' ? 'prefix' : 'fuzzy';
}

export function isMaterialQuickCreateAllowed(
  config: BusinessConfig | null | undefined,
): boolean {
  const raw = config?.parameters?.master_data?.allow_material_quick_create;
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  const text = String(raw).trim().toLowerCase();
  if (['0', 'false', 'no', 'off', 'n'].includes(text)) return false;
  if (['1', 'true', 'yes', 'on', 'y'].includes(text)) return true;
  return true;
}

/** 详情抽屉与详情页签全链路模式：关闭 / 启用（含节点时间） / 只显示单据（不展示节点创建时间） */
export type DetailFullChainMode = 'off' | 'on' | 'documents_only';

export function resolveDetailFullChainMode(
  config: BusinessConfig | null | undefined,
): DetailFullChainMode {
  const common = config?.parameters?.common;
  const raw = common?.detail_full_chain_mode ?? common?.detail_full_chain_enabled;
  if (typeof raw === 'boolean') return raw ? 'documents_only' : 'off';
  if (raw === 'off' || raw === 'on' || raw === 'documents_only') return raw;
  return 'documents_only';
}

/** 启用模式下展示节点创建时间 */
export function isDetailFullChainShowCreatedAt(
  config: BusinessConfig | null | undefined,
): boolean {
  return resolveDetailFullChainMode(config) === 'on';
}

/** 详情抽屉与详情页签是否展示全链路跟踪 Tab（mode !== off；默认展示） */
export function isDetailFullChainEnabled(config: BusinessConfig | null | undefined): boolean {
  return resolveDetailFullChainMode(config) !== 'off';
}

/** 详情抽屉与详情页签是否展示操作记录（默认 true） */
export function isDetailOperationLogEnabled(config: BusinessConfig | null | undefined): boolean {
  const raw = config?.parameters?.common?.detail_operation_log_enabled;
  return raw === undefined ? true : Boolean(raw);
}

/** 详情抽屉与详情页签基本信息是否展示更新时间（默认 true） */
export function isDetailBasicUpdatedAtEnabled(config: BusinessConfig | null | undefined): boolean {
  const raw = config?.parameters?.common?.detail_basic_updated_at_enabled;
  return raw === undefined ? true : Boolean(raw);
}

/** 详情抽屉与详情页签按字段隐藏的时间项：key 为 `{documentType}.{dataIndex}`，true 表示隐藏 */
export function resolveDetailTimeFieldHiddenMap(
  config: BusinessConfig | null | undefined,
): Record<string, boolean> {
  const raw = config?.parameters?.common?.detail_time_field_hidden;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && key.trim()) out[key] = Boolean(value);
  }
  return out;
}

/** 配置中心数值精度上限（与 configTree / 后端 parameters.common.* 校验 max 同源） */
export const NUMERIC_PRECISION_STORAGE_CEILING = {
  quantity: 6,
  price: 6,
  amount: 6,
} as const;

export type NumericPrecisionKind = keyof typeof NUMERIC_PRECISION_STORAGE_CEILING;

export type NumericPrecisionSettings = {
  quantity: number;
  price: number;
  amount: number;
};

function clampDecimalPlaces(raw: unknown, defaultPlaces: number, maxPlaces: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return defaultPlaces;
  return Math.max(0, Math.min(maxPlaces, Math.trunc(n)));
}

/** 从业务配置解析数值精度（默认 2；超出库字段上限则截断） */
export function resolveNumericPrecisionFromConfig(
  config: BusinessConfig | null | undefined,
  kind: NumericPrecisionKind,
): number {
  const common = config?.parameters?.common;
  const key =
    kind === 'quantity'
      ? 'quantity_decimal_places'
      : kind === 'price'
        ? 'price_decimal_places'
        : 'amount_decimal_places';
  return clampDecimalPlaces(common?.[key], 2, NUMERIC_PRECISION_STORAGE_CEILING[kind]);
}

/** 按配置小数位量化数字（录入/提交与 formatQuantity 展示对齐） */
export function quantizeNumericByPlaces(value: number, places: number): number {
  if (!Number.isFinite(value)) return 0;
  const safePlaces = Math.max(0, Math.min(6, Math.trunc(places)));
  const factor = 10 ** safePlaces;
  return Math.round(value * factor) / factor;
}

/** 按配置小数位格式化数字（固定位，含尾零） */
export function formatByNumericPrecision(
  value: number | string | null | undefined,
  places: number,
  fallback = '-',
): string {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const safePlaces = Math.max(0, Math.min(6, Math.trunc(places)));
  return n.toLocaleString('zh-CN', {
    minimumFractionDigits: safePlaces,
    maximumFractionDigits: safePlaces,
  });
}

export async function updateProcessParameter(
  request: ProcessParameterUpdateRequest
): Promise<{ success: boolean; message: string; category: string; parameter_key: string; value: any }> {
  return apiRequest('/infra/business-config/parameters/update', {
    method: 'POST',
    data: request,
  });
}

export async function batchUpdateProcessParameters(
  request: BatchProcessParameterUpdateRequest
): Promise<{ success: boolean; message: string; updated_count: number }> {
  return apiRequest('/infra/business-config/parameters/batch-update', {
    method: 'POST',
    data: request,
  });
}

export interface ProFeatureAccessCheck {
  has_access: boolean;
  is_pro_feature: boolean;
  current_plan: string;
  upgrade_message?: string;
}

export interface ProFeaturesList {
  has_pro_access: boolean;
  current_plan: string;
  pro_modules: string[];
  pro_parameters: Record<string, string[]>;
}

export interface AuditRequiredMapResponse {
  audit_required: Record<string, boolean>;
}

export async function getAuditRequiredMap(): Promise<Record<string, boolean>> {
  const res = await apiRequest<AuditRequiredMapResponse>('/infra/business-config/audit-required', {
    method: 'GET',
  });
  return res?.audit_required ?? {};
}

export async function checkProFeatureAccess(
  featureType: string,
  featureCode: string
): Promise<ProFeatureAccessCheck> {
  return apiRequest<ProFeatureAccessCheck>(
    `/infra/business-config/pro-features/check?feature_type=${featureType}&feature_code=${featureCode}`,
    { method: 'GET' }
  );
}

export async function getProFeaturesList(): Promise<ProFeaturesList> {
  return apiRequest<ProFeaturesList>('/infra/business-config/pro-features/list', {
    method: 'GET',
  });
}
