/**
 * 系统权限契约（前端）
 *
 * 与 docs/notes/core-permission-contract.md、后端 permission_contract.py 对齐。
 * 页面与组件应优先使用本模块 + useResourcePermissions，禁止旁路拼权限。
 *
 * 基线权限与后端 PermissionRegistryService.BASELINE_PERMISSION_CODES 保持一致：
 * 角色矩阵默认勾选且不可取消。
 */

import type { CurrentUser } from '../types/api';
import { buildPermissionCode } from './permissionResource';
import { hasAnyPermission, hasPermission } from './permission';
import { contributedStringRecord, mergeWithPlatformRecord } from './appContributions';

/** 与后端 REVIEW_ACTIONS / 角色树「审核」合并勾选一致 */
export const REVIEW_ACTIONS = ['audit', 'approve', 'reject'] as const;

/** 与后端 BASELINE_PERMISSION_CODES 一致：个人中心等必开权限 */
export const BASELINE_PERMISSION_CODES = [
  'system:user-profile:read',
  'system:user-profile:update',
  'system:user-preference:read',
  'system:user-preference:update',
  'system:user-message:read',
  'system:user-message:update',
  'system:user-task:read',
  'system:user-task:update',
] as const;

const BASELINE_PERMISSION_CODE_SET = new Set<string>(BASELINE_PERMISSION_CODES);

export function isBaselinePermissionCode(code: string | undefined | null): boolean {
  const norm = (code || '').trim().toLowerCase();
  return Boolean(norm) && BASELINE_PERMISSION_CODE_SET.has(norm);
}

export function mergeBaselinePermissionCodes(codes: Iterable<string>): string[] {
  const next = new Set<string>();
  for (const raw of codes) {
    const norm = (raw || '').trim().toLowerCase();
    if (norm) next.add(norm);
  }
  BASELINE_PERMISSION_CODES.forEach((c) => next.add(c));
  return Array.from(next);
}

export type StandardAction =
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'import'
  | 'export'
  | 'print'
  | 'display'
  | 'sync'
  | 'push'
  | 'audit'
  | 'approve'
  | 'reject'
  | 'submit'
  | 'revoke'
  | 'execute'
  | 'complete'
  | 'assign'
  | 'dispatch'
  | 'recall'
  | 'confirm_adjustment'
  | 'claim'
  | 'release'
  | 'recycle';

/** 模块资源前缀，如 kuaizhizao:quality-management-incoming-inspection */
export function reviewPermissionCodes(resourcePrefix: string): string[] {
  return REVIEW_ACTIONS.map((action) => buildPermissionCode(resourcePrefix, action));
}

export function hasModulePermission(
  user: CurrentUser | undefined,
  resourcePrefix: string,
  action: StandardAction,
): boolean {
  return hasPermission(user, buildPermissionCode(resourcePrefix, action));
}

/** 是否具备审核能力（通过/驳回/撤销审核），不含 update */
export function hasReviewPermission(user: CurrentUser | undefined, resourcePrefix: string): boolean {
  return hasAnyPermission(user, reviewPermissionCodes(resourcePrefix));
}

/** 全局档案总查看（与后端 system:document-global-view:read 一致） */
export const DOCUMENT_GLOBAL_VIEW_PERMISSION = 'system:document-global-view:read';

/** 资深制定方可查看历史版本（与后端 system:document-senior-author:read 一致） */
export const DOCUMENT_SENIOR_AUTHOR_PERMISSION = 'system:document-senior-author:read';

export function hasDocumentGlobalView(user: CurrentUser | undefined): boolean {
  return hasPermission(user, DOCUMENT_GLOBAL_VIEW_PERMISSION);
}

export function hasDocumentSeniorAuthor(user: CurrentUser | undefined): boolean {
  return hasPermission(user, DOCUMENT_SENIOR_AUTHOR_PERMISSION);
}

export function canViewDocumentHistory(user: CurrentUser | undefined): boolean {
  return hasDocumentGlobalView(user) || hasDocumentSeniorAuthor(user);
}

const REVIEW_ACTION_LABEL_KEY = 'audit';

/**
 * 完整权限码 → i18n key（与 permission_action_spec.PERMISSION_CODE_DISPLAY_LABELS 对齐）。
 * 平台与官方应用的写在这里；应用自带的由应用经 utils/appContributions 登记。
 */
const PERMISSION_CODE_LABEL_I18N: Record<string, string> = mergeWithPlatformRecord(
  {
    'master-data:process:drawing-loan:complete': 'permission.masterData.drawingLoan.complete',
    'master-data:material-batch:execute': 'permission.masterData.materialBatch.execute',
    'master-data:material-serial:execute': 'permission.masterData.materialSerial.execute',
    'kuaizhizao:quality-management-incoming-inspection:execute':
      'permission.kuaizhizao.qualityManagementIncomingInspection.execute',
    'kuaizhizao:quality-management-process-inspection:execute':
      'permission.kuaizhizao.qualityManagementProcessInspection.execute',
    'kuaizhizao:quality-management-finished-goods-inspection:execute':
      'permission.kuaizhizao.qualityManagementFinishedGoodsInspection.execute',
    'kuaizhizao:quality-management-oqc-inspection:execute':
      'permission.kuaizhizao.qualityManagementOqcInspection.execute',
  },
  contributedStringRecord('permissionCodeLabelI18nKeys'),
  'PERMISSION_CODE_LABEL_I18N',
);

/** 角色矩阵 / 功能权限树：权限码级展示名优先，否则按 action 走 permission.action.* */
export function resolvePermissionLabel(
  permissionCode: string | undefined,
  action: string | undefined,
  backendLabel: string | undefined,
  t: (key: string, opts?: { defaultValue?: string }) => string,
): string {
  const code = (permissionCode || '').trim().toLowerCase();
  const codeKey = code ? PERMISSION_CODE_LABEL_I18N[code] : undefined;
  if (codeKey) {
    const translated = t(codeKey, { defaultValue: '' });
    if (translated && translated !== codeKey) return translated;
  }
  return resolvePermissionActionLabel(action, backendLabel, t);
}

/** 角色矩阵 / 功能权限树操作展示：按 action 走 permission.action.*，与 permission_action_spec 对齐 */
export function resolvePermissionActionLabel(
  action: string | undefined,
  backendLabel: string | undefined,
  t: (key: string, opts?: { defaultValue?: string }) => string,
): string {
  const raw = (action || '').trim().toLowerCase();
  if (!raw) {
    const label = (backendLabel || '').trim();
    return label || '-';
  }

  let actionKey = raw;
  if (raw === 'edit') actionKey = 'update';
  if ((REVIEW_ACTIONS as readonly string[]).includes(raw)) actionKey = REVIEW_ACTION_LABEL_KEY;

  const i18nKey = `permission.action.${actionKey}`;
  const translated = t(i18nKey, { defaultValue: '' });
  if (translated && translated !== i18nKey) return translated;

  const label = (backendLabel || '').trim();
  return label || raw;
}
