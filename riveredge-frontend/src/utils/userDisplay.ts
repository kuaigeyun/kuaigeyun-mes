/**
 * 人员展示（选人/回显）与 system:user:read 解耦。
 */

import {
  getUserList,
  resolveUserDisplay,
  searchUserDisplay,
  type User,
  type UserDisplayItem,
} from '../services/user';
import type { CurrentUser } from '../types/api';
import { hasPermission } from './permission';
import { getSessionCurrentUser } from './sessionCurrentUser';

export const PERM_USER_READ = 'system:user:read';

export function canReadUserDirectory(user: CurrentUser | undefined): boolean {
  return hasPermission(user, PERM_USER_READ);
}

/**
 * 统一策略：前端不再对 display 做显式权限直判。
 * 只要已登录即可发起请求，是否允许由后端 reference_display 统一裁决。
 */
export function canPickUsersForDisplay(user: CurrentUser | undefined): boolean {
  return Boolean(user);
}

export function formatUserDisplayLabel(
  item: {
    full_name?: string | null;
    username?: string | null;
    employee_number?: string | null;
    label?: string | null;
    id?: number;
    department_name?: string | null;
    department?: { name?: string | null } | null;
  },
  options?: { includeDepartment?: boolean },
): string {
  const includeDepartment = Boolean(options?.includeDepartment);
  const name = String(item.full_name ?? '').trim();
  const username = String(item.username ?? '').trim();
  const labelText =
    typeof item.label === 'string' ? normalizeUserDisplayName(item.label) : '';
  let base = name || username || labelText;
  if (!base && item.id != null) {
    base = `用户#${item.id}`;
  }
  if (!base) return '';
  if (!includeDepartment) return base;
  const dept = String(item.department_name ?? item.department?.name ?? '').trim();
  return dept ? `${base} - ${dept}` : base;
}

/** 统一人名展示：去掉尾部括号内账号/ID，如 "张三 (u005)" -> "张三" */
export function normalizeUserDisplayName(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return text.replace(/\s*\([^()]*\)\s*$/, '').trim();
}

export type UserIdSelectOption = {
  label: string;
  value: number;
  employeeNumber?: string;
  departmentUuid?: string;
};

function displayItemToIdOption(item: UserDisplayItem): UserIdSelectOption {
  const employeeNumber = String(item.employee_number ?? '').trim();
  const departmentUuid = String(item.department_uuid ?? '').trim();
  return {
    label: formatUserDisplayLabel(item),
    value: item.id,
    ...(employeeNumber ? { employeeNumber } : {}),
    ...(departmentUuid ? { departmentUuid } : {}),
  };
}

function userToIdOption(u: {
  id: number;
  full_name?: string | null;
  username: string;
  employee_number?: string | null;
  department_uuid?: string | null;
  department?: { uuid?: string | null } | null;
}): UserIdSelectOption {
  const employeeNumber = String(u.employee_number ?? '').trim();
  const departmentUuid = String(u.department_uuid ?? u.department?.uuid ?? '').trim();
  return {
    label: formatUserDisplayLabel(u),
    value: u.id,
    ...(employeeNumber ? { employeeNumber } : {}),
    ...(departmentUuid ? { departmentUuid } : {}),
  };
}

function mergeSelectedIdOptions(
  opts: UserIdSelectOption[],
  selectedIds: number[],
  labelById: Map<number, string>,
): UserIdSelectOption[] {
  const next = opts.slice();
  for (const id of selectedIds) {
    if (!Number.isFinite(id) || next.some((o) => o.value === id)) continue;
    next.unshift({ value: id, label: labelById.get(id) || `用户#${id}` });
  }
  return next;
}

/** ProFormSelect request：按用户 id 搜索（目录读权限优先，否则走展示 API） */
export async function searchUserIdOptions(args: {
  keyword?: string;
  pageSize?: number;
  departmentUuid?: string;
  positionUuid?: string;
  isActive?: boolean;
  selectedIds?: number[];
  labelById?: Map<number, string>;
  currentUser?: CurrentUser;
  /** 宿主 {app}:{module}，供 display-search 隐式鉴权（业务页选人必传） */
  hostResource?: string;
}): Promise<UserIdSelectOption[]> {
  const {
    keyword,
    pageSize = 20,
    departmentUuid,
    positionUuid,
    isActive = true,
    selectedIds = [],
    labelById = new Map<number, string>(),
    hostResource,
  } = args;
  const currentUser = args.currentUser ?? getSessionCurrentUser();
  const host = (hostResource || '').trim() || undefined;

  if (!canPickUsersForDisplay(currentUser)) {
    return mergeSelectedIdOptions([], selectedIds, labelById);
  }

  const keywordText =
    typeof keyword === 'string'
      ? keyword.trim() || undefined
      : undefined;

  let opts: UserIdSelectOption[] = [];
  // 业务选人优先走展示 API（带 host_resource）；目录读仅用于人员管理页。
  if (canReadUserDirectory(currentUser) && !host) {
    const res = await getUserList({
      page: 1,
      page_size: pageSize,
      keyword: keywordText,
      ...(isActive !== undefined ? { is_active: isActive } : {}),
      ...(departmentUuid ? { department_uuid: departmentUuid } : {}),
      ...(positionUuid ? { position_uuid: positionUuid } : {}),
    });
    opts = (res.items || []).map(userToIdOption);
  } else {
    const res = await searchUserDisplay({
      page: 1,
      page_size: pageSize,
      keyword: keywordText,
      ...(isActive !== undefined ? { is_active: isActive } : {}),
      ...(departmentUuid ? { department_uuid: departmentUuid } : {}),
      ...(positionUuid ? { position_uuid: positionUuid } : {}),
      ...(host ? { host_resource: host } : {}),
    });
    opts = (res.items || []).map(displayItemToIdOption);
  }

  const missing = selectedIds.filter((id) => Number.isFinite(id) && !opts.some((o) => o.value === id));
  if (missing.length && canPickUsersForDisplay(currentUser)) {
    try {
      const resolved = await resolveUserDisplay({
        user_ids: missing,
        ...(host ? { host_resource: host } : {}),
      });
      for (const u of resolved) {
        labelById.set(u.id, formatUserDisplayLabel(u));
        if (!opts.some((o) => o.value === u.id)) {
          opts.unshift(displayItemToIdOption(u));
        }
      }
    } catch {
      /* 保留占位 */
    }
  }

  return mergeSelectedIdOptions(opts, selectedIds, labelById);
}

/** ProFormSelect request：值为姓名字符串（如 handler_name） */
export async function searchUserNameOptions(args: {
  keyword?: string;
  pageSize?: number;
  selectedName?: string;
  currentUser?: CurrentUser;
  hostResource?: string;
}): Promise<{ label: string; value: string }[]> {
  const { keyword, pageSize = 20, selectedName, currentUser, hostResource } = args;
  const idOpts = await searchUserIdOptions({
    keyword,
    pageSize,
    currentUser,
    hostResource,
  });
  const opts = idOpts.map((o) => ({ label: o.label, value: o.label }));
  const sel = (selectedName || '').trim();
  if (sel && !opts.some((o) => o.value === sel)) {
    opts.unshift({ label: sel, value: sel });
  }
  return opts;
}

/** 编辑回显：批量解析用户 id → 展示名 */
/** 将 display API 结果转为页面沿用的 User 列表（仅含展示/选人必要字段） */
export function displayItemsToUsers(items: UserDisplayItem[]): User[] {
  return items.map((u) => ({
    id: u.id,
    uuid: u.uuid,
    username: u.username,
    full_name: u.full_name ?? undefined,
    employee_number:
      u.employee_number != null && String(u.employee_number).trim()
        ? String(u.employee_number).trim()
        : undefined,
    department: u.department_uuid
      ? {
          uuid: u.department_uuid,
          name: String(u.department_name ?? ''),
          code: undefined,
        }
      : undefined,
    is_active: true,
    is_tenant_admin: false,
    tenant_id: 0,
    created_at: '',
    updated_at: '',
  }));
}

export async function resolveUserIdLabels(
  userIds: number[],
  currentUser?: CurrentUser,
): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const ids = userIds.filter((id) => Number.isFinite(id) && id > 0);
  if (!ids.length || !canPickUsersForDisplay(currentUser)) return map;
  try {
    const items = await resolveUserDisplay({ user_ids: ids });
    for (const u of items) {
      map.set(u.id, formatUserDisplayLabel(u));
    }
  } catch {
    /* ignore */
  }
  return map;
}
