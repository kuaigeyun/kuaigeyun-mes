/**
 * 角色权限管理合并页面
 * 
 * 左侧：角色树形菜单
 * 右侧：选中角色的权限编辑界面
 * 
 * 整合了角色管理和权限分配功能，提供更直观的管理体验。
 * 布局壳与自定义字段 / 编号规则一致：外层 height 100%，内层 width 100% + border；水平留白仅 UniTabs 16px。
 */

import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Badge,
  Checkbox,
  Space,
  Tag,
  Tree,
  Modal,
  Popconfirm,
  Input,
  Empty,
  Spin,
  Divider,
  Tooltip,
  App,
  theme,
  Select,
  Tabs,
  Flex,
  Table,
  List,
  Typography,
  Alert,
} from 'antd';
import { useTranslation } from 'react-i18next';
import { useNewShortcut } from '../../../hooks/useNewShortcut';
import { useSubmitShortcut } from '../../../hooks/useSubmitShortcut';
import { toolbarCreateIcon, toolbarLoadPresetIcon } from '../../../components/uni-table/toolbarActionSpec';
import { NEW_SHORTCUT_HINT } from '../../../utils/globalNewShortcut';
import { SUBMIT_SHORTCUT_HINT } from '../../../utils/globalSubmitShortcut';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  SaveOutlined,
  ReloadOutlined,
  SearchOutlined,
  AppstoreOutlined,
  CopyOutlined,
  NodeCollapseOutlined,
  NodeExpandOutlined,
  TeamOutlined,
  ClearOutlined,
} from '@ant-design/icons';
import type { DataNode } from 'antd/es/tree';
import {
  getRoleList,
  getRoleByUuid,
  deleteRole,
  getRoleFunctionGrants,
  replaceRoleFunctionGrants,
  type RoleFunctionGrants,
  loadPresetRoles,
  getRolePresetPreview,
  type PresetRoleItem,
  cleanupLegacyRoles,
  getRoleDataPolicies,
  saveRoleDataPolicies,
  getRoleFieldPolicies,
  saveRoleFieldPolicies,
  getRoleUsers,
  addRoleUsers,
  removeRoleUser,
  Role,
  Permission,
  DataPermissionPolicy,
  FieldPermissionPolicy,
  RoleUserListItem,
} from '../../../services/role';
import { searchUserDisplay } from '../../../services/user';
import { formatUserDisplayLabel } from '../../../utils/userDisplay';
import { ActionConfirmPopconfirm } from '../../../components/action-confirm';
import { useResourcePermissions } from '../../../hooks/useResourcePermissions';
import { refreshCurrentUserInStore } from '../../../services/auth';
import { useGlobalStore } from '../../../stores';
import { MarkerTag } from '../../../constants/statusBadges';
import { RoleFormModal } from '../roles/components/RoleFormModal';
import { UserFormModal } from '../users/components/UserFormModal';
import { filterPermissionCodesByTemplate } from '../../../config/permission-modules';
import { ThemedSegmented } from '../../../components/themed-segmented';
import { getNavigationMenuTree, type MenuTree } from '../../../services/menu';
import { useTrialRunMode } from '../../../hooks/useTrialRunMode';
import {
  resolvePresetRoleDescription,
  resolvePresetRoleName,
} from '../../../utils/presetEntityI18n';
import {
  extractAppCodeFromPath,
  getAppDisplayName,
  getMenuDisplayNameOverride,
  isSyncedI18nMenuName,
  translateAppMenuItemName,
  translateMenuName,
} from '../../../utils/menuTranslation';
import { KUAIZHIZAO_PRICING_VIEW } from '../../../utils/kuaizhizaoPricingPermission';
import { getApiErrorMessage } from '../../../utils/errorHandler';
import './roles-permissions.less';
import {
  FunctionGrantTree,
  collectCodesFromGrantTree,
  collectMenuExpandKeysFromGrantTree,
} from './components/FunctionGrantTree';
import {
  collectGrantPickOptions,
  filterFunctionGrantTreeDeep,
  filterGrantTreeToSubtree,
  type FunctionGrantFilterMode,
} from './components/functionGrantTreeFilters';
import {
  collectDataAppPickOptions,
  collectDataModulePickOptions,
  filterDataResourceOptions,
  type DataPermissionFilterMode,
  type ResourceOption,
} from './components/dataPermissionFilters';
import { filterVisibleFieldPolicyIndexes, upsertFieldPolicyMask } from './components/fieldPermissionFilters';
import {
  buildDataPolicySavePayload,
  defaultCustomPayloadForResource,
} from './components/dataPolicySave';
import {
  collectGrantedResourceKeysExcludingDisplayOnly,
  collectGrantedResourceKeysFromGrantTree,
  collectGrantedResourceOptionsFromGrantTree,
  isGenericPolicyResourceCode,
  normalizeResourceKey,
} from './components/roleGrantedResourceScope';
import { FIELD_PERMISSION_KIND_OPTIONS, resolveFieldPermissionLabel } from '../../../utils/fieldPermissionI18n';
import {
  isBaselinePermissionCode,
  mergeBaselinePermissionCodes,
  resolvePermissionLabel,
} from '../../../utils/permissionContract';
import { TWO_COLUMN_LEFT_PANEL_BACKGROUND } from '../../../components/layout-templates/constants';
import { TwoColumnLayoutResizer } from '../../../components/layout-templates/TwoColumnLayoutResizer';
import { useResizableLeftPanelWidth } from '../../../components/layout-templates/useResizableLeftPanelWidth';
import { RoleMemberSearchHint } from './components/RoleMemberSearchHint';

const ROLE_MEMBER_SEARCH_NEW_HINT_STORAGE_KEY = 'riveredge.rolesPermissions.memberSearchNewHint.v4';

const ROLE_FUNCTIONAL_DOMAIN_I18N: Record<string, string> = {
  sales: 'field.role.functionalDomainSales',
  purchase: 'field.role.functionalDomainPurchase',
  production: 'field.role.functionalDomainProduction',
  equipment: 'field.role.functionalDomainEquipment',
  warehouse: 'field.role.functionalDomainWarehouse',
  quality: 'field.role.functionalDomainQuality',
  rd: 'field.role.functionalDomainRd',
  finance: 'field.role.functionalDomainFinance',
  general: 'field.role.functionalDomainGeneral',
};

/** 权限树叶子节点展示名：数据范围走 permission.scope，其余走 permission.action */
function permissionLeafDisplayLabel(
  permission: Permission,
  t: (key: string, opts?: { defaultValue?: string }) => string
): string {
  const code = permission.code || '';
  if (code === KUAIZHIZAO_PRICING_VIEW) {
    return t('permission.kuaizhizao.pricingView', { defaultValue: '查看价格与金额' });
  }
  if (code === 'kuaizhizao:work-order:assign') {
    return t('permission.kuaizhizao.workOrderAssign', { defaultValue: '工单派工' });
  }
  if (code === 'kuaizhizao:customer-pool:assign') {
    return t('permission.kuaizhizao.customerPoolAssign', { defaultValue: '客户池 - 分配客户' });
  }
  if (code === 'kuaizhizao:customer-pool:release') {
    return t('permission.kuaizhizao.customerPoolRelease', { defaultValue: '客户池 - 释放客户' });
  }
  if (code === 'kuaizhizao:customer-pool:recycle') {
    return t('permission.kuaizhizao.customerPoolRecycle', { defaultValue: '客户池 - 强制回收' });
  }
  if (code === 'kuaizhizao:customer-pool:claim') {
    return t('permission.kuaizhizao.customerPoolClaim', { defaultValue: '客户池 - 领取客户' });
  }
  const parts = code.split(':').filter(Boolean);
  const n = parts.length;
  if (n === 0) return permission.name || '';

  const lower = parts.map((x) => x.toLowerCase());
  if (n >= 3 && lower[n - 2] === 'data') {
    const scopeSeg = parts[n - 1] || '';
    const scopeKey = `permission.scope.${scopeSeg.toLowerCase()}`;
    const tr = t(scopeKey, { defaultValue: '' });
    if (tr && tr !== scopeKey) return tr;
    return scopeSeg;
  }

  const actionSeg = parts[n - 1] || permission.action || '';
  return resolvePermissionLabel(code, actionSeg, permission.name, t);
}

const normCache = new Map<string, string>();
/** 功能权限 code 比较用规范化（与后端 manifest / 同步一致） */
function normalizeFunctionPermissionCode(code: string): string {
  if (!code) return '';
  let res = normCache.get(code);
  if (res !== undefined) return res;
  res = code.trim().toLowerCase();
  normCache.set(code, res);
  return res;
}

/** 功能权限树操作项；UI 勾选真源为 permissionCode（与后端 code 一致，避免权限同步后 UUID 变化导致无法回显） */
type PermissionActionItem = {
  key: string;
  label: string;
  permissionCode: string;
  mergedCodes?: string[];
};

function permissionCodesFromActionItem(item: PermissionActionItem): string[] {
  if (item.mergedCodes?.length) return item.mergedCodes;
  if (item.permissionCode) return [item.permissionCode];
  return [];
}

function isActionItemChecked(item: PermissionActionItem, selectedCodes: Set<string>): boolean {
  const codes = permissionCodesFromActionItem(item);
  if (codes.length === 0) return false;
  return codes.every((c) => selectedCodes.has(c));
}

function applyActionItemToggle(
  selectedCodes: Set<string>,
  item: PermissionActionItem,
  checked: boolean
): Set<string> {
  const next = new Set(selectedCodes);
  permissionCodesFromActionItem(item).forEach((c) => {
    if (checked) next.add(c);
    else next.delete(c);
  });
  return next;
}

function collectPermissionCodesFromTree(nodes: DataNode[]): string[] {
  const codes: string[] = [];
  const walk = (list: DataNode[]) => {
    for (const node of list) {
      const items = (node as { _actionItems?: PermissionActionItem[] })._actionItems;
      if (items?.length) {
        items.forEach((item) => {
          codes.push(...permissionCodesFromActionItem(item));
        });
      }
      const ch = node.children as DataNode[] | undefined;
      if (ch?.length) walk(ch);
    }
  };
  walk(nodes);
  return [...new Set(codes)];
}

function permissionCodesFromRolePermissions(rolePermissions: Permission[]): string[] {
  const codes = rolePermissions
    .map((p) => normalizeFunctionPermissionCode(p.code || ''))
    .filter(Boolean);
  return [...new Set(codes)];
}

function permissionUuidsFromCodes(codes: Iterable<string>, pool: Permission[]): string[] {
  const byCode = new Map<string, string>();
  pool.forEach((p) => {
    const c = normalizeFunctionPermissionCode(p.code || '');
    if (c) byCode.set(c, p.uuid);
  });
  const uuids: string[] = [];
  for (const code of codes) {
    const uuid = byCode.get(code);
    if (uuid) uuids.push(uuid);
  }
  return [...new Set(uuids)];
}

/** 分组/占位菜单码（非页面级资源，不得用前缀吞并子菜单权限） */
function isGenericMenuPermissionCode(norm: string): boolean {
  return isGenericPolicyResourceCode(norm);
}

function appCodeFromMenu(menu: MenuTree): string | null {
  const code = menu.permission_code?.trim();
  if (!code) return null;
  const parts = normalizeFunctionPermissionCode(code).split(':').filter(Boolean);
  if (parts.length < 3) return null;
  return parts[0];
}

/**
 * 解析菜单对应的功能资源（唯一绑定依据，仅认 permission_code）。
 */
function resolveMenuTargetResource(menu: MenuTree): string | null {
  const code = menu.permission_code?.trim() || '';
  const norm = normalizeFunctionPermissionCode(code);
  const parsed = code ? parseResourceAndAction(code) : null;
  if (!parsed || isGenericMenuPermissionCode(norm)) return null;
  return parsed.resource;
}

/**
 * 菜单节点可勾选权限：仅同一 app + 同一 resource 精确匹配。
 */
function permissionsForMenu(menu: MenuTree, pool: Permission[]): Permission[] {
  const targetResource = resolveMenuTargetResource(menu);
  const app = appCodeFromMenu(menu);
  if (!targetResource || !app) return [];

  const targetResourceKey = normalizeResourceKey(targetResource);

  const seen = new Set<string>();
  const out: Permission[] = [];
  for (const p of pool) {
    if (!p.code) continue;
    const pNorm = normalizeFunctionPermissionCode(p.code);
    const parts = pNorm.split(':').filter(Boolean);
    if (parts.length < 3) continue;
    if (parts[0] !== app) continue;
    const pr = parseResourceAndAction(p.code);
    if (!pr) continue;
    if (normalizeResourceKey(pr.resource) !== targetResourceKey) continue;
    if (seen.has(p.uuid)) continue;
    seen.add(p.uuid);
    out.push(p);
  }
  out.sort((a, b) => {
    const aa = parseResourceAndAction(a.code || '')?.action || '';
    const bb = parseResourceAndAction(b.code || '')?.action || '';
    const order: Record<string, number> = {
      read: 0,
      display: 1,
      create: 2,
      delete: 3,
      update: 4,
      import: 5,
      export: 6,
      submit: 7,
      revoke: 8,
      approve: 9,
      audit: 10,
      reject: 11,
      print: 12,
      sync: 13,
      push: 14,
    };
    const da = order[aa] ?? 1000;
    const db = order[bb] ?? 1000;
    if (da !== db) return da - db;
    return (a.code || '').localeCompare(b.code || '');
  });
  return out;
}

/** 仅保留「子树内仍有可展示权限」的菜单分支 */
function filterMenusForDisplay(menus: MenuTree[], pool: Permission[]): MenuTree[] {
  const result: MenuTree[] = [];
  const sorted = [...menus].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  for (const m of sorted) {
    const sub = m.children?.length ? filterMenusForDisplay(m.children, pool) : [];
    const myPerms = permissionsForMenu(m, pool);
    if (sub.length > 0 || myPerms.length > 0) {
      result.push({ ...m, children: sub });
    }
  }
  return result;
}

function menuTreeNodeTitle(menu: MenuTree, t: (key: string, opts?: { defaultValue?: string }) => string): string {
  const path = menu.path;
  const isAppMenu = (path || '').startsWith('/apps/');
  if (isAppMenu) {
    const normalized = (path || '').replace(/\/$/, '');
    const isAppRoot = !path || /^\/apps\/[^/]+$/.test(normalized);
    if (isAppRoot) {
      const appCode = extractAppCodeFromPath(path);
      if (appCode) {
        const dn = getAppDisplayName(appCode, t, menu.name || appCode);
        if (dn) return dn;
      }
    }
    return translateAppMenuItemName(menu.name, path, t, menu.children, menu.meta);
  }
  const override = getMenuDisplayNameOverride(menu.meta);
  if (override && isSyncedI18nMenuName(menu.name)) return override;
  return translateMenuName(menu.name, t, menu.path);
}

const REVIEW_ACTIONS = new Set(['approve', 'audit', 'reject']);

const parseCache = new Map<string, { app: string; resource: string; action: string } | null>();
function parseResourceAndAction(code: string): { app: string; resource: string; action: string } | null {
  if (!code) return null;
  let res = parseCache.get(code);
  if (res !== undefined) return res;
  const parts = (code || '').split(':').filter(Boolean);
  if (parts.length < 3) {
    parseCache.set(code, null);
    return null;
  }
  const computed = {
    app: parts[0],
    resource: parts.slice(1, -1).join(':'),
    action: parts[parts.length - 1].toLowerCase(),
  };
  parseCache.set(code, computed);
  return computed;
}

function buildMenuPermissionTreeData(
  menus: MenuTree[],
  pool: Permission[],
  expandKeys: React.Key[],
  t: (key: string, opts?: { defaultValue?: string }) => string,
  token: { colorPrimary: string }
): DataNode[] {
  const sorted = [...menus].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const nodes: DataNode[] = [];

  for (const m of sorted) {
    const key = `menu-${m.uuid}`;
    expandKeys.push(key);

    const childMenus = m.children?.length
      ? buildMenuPermissionTreeData(m.children, pool, expandKeys, t, token)
      : [];

    let actionItems: PermissionActionItem[] = [];
    const matched = permissionsForMenu(m, pool);
    if (matched.length > 0) {
      const preferredByAction = new Map<string, Permission>();
      matched.forEach((permission) => {
        const parsed = parseResourceAndAction(permission.code || '');
        const actionKey = (parsed?.action || permission.action || permission.code || '').toLowerCase();
        preferredByAction.set(actionKey, permission);
      });
      const matchedUnique = [...preferredByAction.values()];

      const plainActionItems: PermissionActionItem[] = matchedUnique.map((permission) => {
        const actionLabel = permissionLeafDisplayLabel(permission, t);
        const permCode = normalizeFunctionPermissionCode(permission.code || '');
        return {
          key: `${m.uuid}:${permCode}`,
          label: actionLabel,
          permissionCode: permCode,
        };
      });

      const reviewGroup = new Map<string, string[]>();
      matchedUnique.forEach((permission) => {
        const parsed = parseResourceAndAction(permission.code || '');
        if (!parsed || !REVIEW_ACTIONS.has(parsed.action)) return;
        const permCode = normalizeFunctionPermissionCode(permission.code || '');
        if (!permCode) return;
        if (!reviewGroup.has(parsed.resource)) reviewGroup.set(parsed.resource, []);
        reviewGroup.get(parsed.resource)!.push(permCode);
      });

      const mergedReviewItems: PermissionActionItem[] = [];
      reviewGroup.forEach((codes, resource) => {
        if (codes.length < 2) return;
        const mergedKey = `merged-review:${m.uuid}:${resource}`;
        mergedReviewItems.push({
          key: mergedKey,
          label: t('permission.action.audit', { defaultValue: '审核' }),
          permissionCode: codes[0],
          mergedCodes: codes,
        });
      });

      const covered = new Set(
        mergedReviewItems.flatMap((item) => item.mergedCodes ?? [])
      );
      const remaining = plainActionItems.filter(
        (n) => !n.permissionCode || !covered.has(n.permissionCode)
      );
      actionItems = [...mergedReviewItems, ...remaining];
    }

    const children = [...childMenus];
    const actionKeys = actionItems.map((a) => a.key);
    if (children.length === 0 && actionItems.length === 0) continue;

    nodes.push({
      title: menuTreeNodeTitle(m, t),
      _actionItems: actionItems,
      key,
      disableCheckbox: true,
      icon: <AppstoreOutlined />,
      className: actionItems.length > 0 ? 'permission-menu-with-actions' : undefined,
      actionKeys,
      children,
    } as DataNode);
  }
  return nodes;
}

function stablePermissionJson(value: unknown): string {
  if (value == null) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stablePermissionJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stablePermissionJson(record[key])}`)
    .join(',')}}`;
}

function dataPoliciesSignature(policies: DataPermissionPolicy[]): string {
  return policies
    .map((p) => `${normalizeResourceKey(p.resource)}\t${p.scope_type}\t${stablePermissionJson(p.scope_payload ?? null)}`)
    .sort()
    .join('\n');
}

function fieldPoliciesSignature(policies: FieldPermissionPolicy[]): string {
  return policies
    .map((p) => `${normalizeResourceKey(p.resource)}\t${String(p.field_name || '').trim().toLowerCase()}\t${p.mask_level}`)
    .sort()
    .join('\n');
}

/**
 * 角色权限管理合并页面组件
 */
const RolesPermissionsPage: React.FC = () => {
  const { message: messageApi } = App.useApp();
  const { token } = theme.useToken();
  const { t } = useTranslation();
  const trialRunMode = useTrialRunMode();
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    minWidthPx,
    maxWidthPx,
    handleResizeStart,
    resolvedWidth: roleListPanelWidth,
  } = useResizableLeftPanelWidth({
    layoutPersistenceId: 'pages.system.roles-permissions',
  });

  // 角色列表相关状态
  const [roles, setRoles] = useState<Role[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [roleSearchKeyword, setRoleSearchKeyword] = useState('');
  const [roleSearchNewHintOpen, setRoleSearchNewHintOpen] = useState(false);
  const roleSearchAnchorRef = useRef<HTMLDivElement>(null);
  const selectedRoleUuidRef = useRef<string | undefined>(undefined);
  const roleSearchNewHintWatchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [filteredRoleTreeData, setFilteredRoleTreeData] = useState<DataNode[]>([]);
  const [expandedRoleKeys, setExpandedRoleKeys] = useState<React.Key[]>([]);
  const [selectedRoleKeys, setSelectedRoleKeys] = useState<React.Key[]>([]);

  // 选中角色相关状态
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  selectedRoleUuidRef.current = selectedRole?.uuid;
  const [selectedRoleLoading, setSelectedRoleLoading] = useState(false);
  const [roleUsers, setRoleUsers] = useState<RoleUserListItem[]>([]);
  const [roleUsersLoading, setRoleUsersLoading] = useState(false);
  const [userFormOpen, setUserFormOpen] = useState(false);
  const [userEditUuid, setUserEditUuid] = useState<string | null>(null);
  const [addRoleUsersOpen, setAddRoleUsersOpen] = useState(false);
  const [addRoleUserUuids, setAddRoleUserUuids] = useState<string[]>([]);
  const [addRoleUsersSubmitting, setAddRoleUsersSubmitting] = useState(false);
  const [addRoleUserOptions, setAddRoleUserOptions] = useState<Array<{ label: string; value: string }>>([]);
  const [addRoleUserOptionsLoading, setAddRoleUserOptionsLoading] = useState(false);
  const addRoleUserSearchSeqRef = useRef(0);
  const addRoleUserSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addRoleUserUuidsRef = useRef<string[]>([]);
  addRoleUserUuidsRef.current = addRoleUserUuids;
  const [removingRoleUserUuid, setRemovingRoleUserUuid] = useState<string | null>(null);
  const roleResourcePerms = useResourcePermissions('system:role');
  const canAssignRoleUsers = Boolean(roleResourcePerms.canAction?.('assign'));
  // 权限相关状态
  /** 功能权限：服务端矩阵（菜单树 + granted_codes） */
  const [functionGrants, setFunctionGrants] = useState<RoleFunctionGrants | null>(null);
  const [grantedCodes, setGrantedCodes] = useState<string[]>([]);
  /** 已入库的功能权限码；数据/字段 TAB 仅据此推导资源，避免未保存的功能勾选导致保存数据权限 400 */
  const [persistedGrantedCodes, setPersistedGrantedCodes] = useState<string[]>([]);
  const [menuTreeLoading, setMenuTreeLoading] = useState(false);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [permissionLayer, setPermissionLayer] = useState<'function' | 'data' | 'field'>('function');
  const [permissionSearchKeyword, setPermissionSearchKeyword] = useState('');
  const [functionFilterMode, setFunctionFilterMode] = useState<FunctionGrantFilterMode>('all');
  const [functionFilterMenuUuid, setFunctionFilterMenuUuid] = useState<string>('');
  const [functionTemplateKey, setFunctionTemplateKey] = useState<'viewer' | 'editor' | 'manager'>('viewer');
  const [permissionTreeExpandedKeys, setPermissionTreeExpandedKeys] = useState<React.Key[]>([]);
  const centerToolbarRef = useRef<HTMLDivElement>(null);
  const [centerToolbarIconOnly, setCenterToolbarIconOnly] = useState(false);

  useLayoutEffect(() => {
    const toolbar = centerToolbarRef.current;
    const host = toolbar?.parentElement;
    if (!toolbar || !host) return;

    const fit = () => {
      const clone = toolbar.cloneNode(true) as HTMLElement;
      clone.classList.remove('is-icon-only');
      clone.style.position = 'absolute';
      clone.style.visibility = 'hidden';
      clone.style.pointerEvents = 'none';
      clone.style.width = 'max-content';
      clone.style.height = 'auto';
      clone.style.overflow = 'visible';
      host.appendChild(clone);
      const needed = clone.getBoundingClientRect().width;
      clone.remove();
      const next = needed > toolbar.clientWidth + 1;
      setCenterToolbarIconOnly((prev) => (prev === next ? prev : next));
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [
    selectedRole?.uuid,
    selectedRole?.code,
    selectedRole?.name,
    selectedRole?.is_system,
    permissionTreeExpandedKeys.length,
  ]);
  const [dataPolicies, setDataPolicies] = useState<DataPermissionPolicy[]>([]);
  const [persistedDataPolicies, setPersistedDataPolicies] = useState<DataPermissionPolicy[]>([]);
  const [fieldPolicies, setFieldPolicies] = useState<FieldPermissionPolicy[]>([]);
  const [persistedFieldPolicies, setPersistedFieldPolicies] = useState<FieldPermissionPolicy[]>([]);
  const [dataBatchScope, setDataBatchScope] = useState<DataPermissionPolicy['scope_type']>('scope_all');
  const [dataFilterMode, setDataFilterMode] = useState<DataPermissionFilterMode>('all');
  const [dataFilterTarget, setDataFilterTarget] = useState<string>('');
  const [dataSearchKeyword, setDataSearchKeyword] = useState('');
  const [selectedDataResources, setSelectedDataResources] = useState<string[]>([]);
  const [selectedFieldIndexes, setSelectedFieldIndexes] = useState<number[]>([]);
  const [fieldBatchMaskLevel, setFieldBatchMaskLevel] = useState<FieldPermissionPolicy['mask_level']>('full');
  const [fieldFilterMode, setFieldFilterMode] = useState<DataPermissionFilterMode>('all');
  const [fieldFilterTarget, setFieldFilterTarget] = useState<string>('');
  const [fieldSearchKeyword, setFieldSearchKeyword] = useState('');
  const [fieldKindFilter, setFieldKindFilter] = useState('');
  const initializedExpandRef = useRef(false);
  const grantedCodeSet = useMemo(
    () =>
      new Set(
        grantedCodes.map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean),
      ),
    [grantedCodes],
  );
  // 角色编辑 Modal 相关状态
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [currentEditRole, setCurrentEditRole] = useState<Role | null>(null);
  
  // 复制权限相关状态
  const [copyModalVisible, setCopyModalVisible] = useState(false);
  const [sourceRoleUuid, setSourceRoleUuid] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);

  // 加载初始相关状态
  const [loadPresetLoading, setLoadPresetLoading] = useState(false);
  const [cleanupLegacyLoading, setCleanupLegacyLoading] = useState(false);
  const [presetModalVisible, setPresetModalVisible] = useState(false);
  const [presetRoleList, setPresetRoleList] = useState<PresetRoleItem[]>([]);
  const [selectedPresetRoleCodes, setSelectedPresetRoleCodes] = useState<string[]>([]);
  const [presetConfirmLoading, setPresetConfirmLoading] = useState(false);

  /** 与侧栏一致的菜单树（数据/字段权限筛选用，按需加载） */
  const [menuTree, setMenuTree] = useState<MenuTree[]>([]);
  const menuTreeLoadPromiseRef = useRef<Promise<void> | null>(null);

  // 按业务单据流排序：销售 -> 采购 -> 生产 -> 设备 -> 质量 -> 仓储 -> 研发 -> 财务 -> 行政 -> 通用
  const ROLE_ORDER_BY_CODE: Record<string, number> = {
    SALES_MANAGER: 100,
    SALES_PERSON: 120,
    PURCHASE_MANAGER: 200,
    PURCHASE_PERSON: 220,
    PRODUCTION_MANAGER: 300,
    PRODUCTION_STAFF: 330,
    EQUIPMENT_MANAGER: 350,
    EQUIPMENT_OPERATOR: 360,
    QUALITY_MANAGER: 400,
    QUALITY_OPERATOR: 410,
    WAREHOUSE_MANAGER: 500,
    WAREHOUSE_OPERATOR: 510,
    RD_MANAGER: 550,
    RD_STAFF: 560,
    FINANCE_MANAGER: 600,
    FINANCE_OPERATOR: 610,
    ADMIN_OFFICE: 700,
    EMPLOYEE: 800,
  };

  /**
   * 加载角色列表
   */
  const loadRoles = async () => {
    try {
      setRolesLoading(true);
      const response = await getRoleList({ page_size: 100 });
      setRoles(response.items);
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.roles.loadRolesFailed'));
    } finally {
      setRolesLoading(false);
    }
  };

  /**
   * 编辑角色（RoleFormModal 内部根据 editUuid 拉取详情并填表）
   */
  const handleEditRole = useCallback((role: Role) => {
    setCurrentEditRole(role);
    setRoleModalVisible(true);
  }, []);

  /**
   * 删除角色
   */
  const handleDeleteRole = useCallback(async (role: Role) => {
    try {
      await deleteRole(role.uuid);
      messageApi.success(t('common.deleteSuccess'));

      // 如果删除的是当前选中的角色，清空选择
      setSelectedRole((prev) => {
        if (prev?.uuid === role.uuid) {
          setFunctionGrants(null);
          setGrantedCodes([]);
          setPersistedGrantedCodes([]);
          setDataPolicies([]);
          setPersistedDataPolicies([]);
          setFieldPolicies([]);
          setPersistedFieldPolicies([]);
          setSelectedRoleKeys([]);
          return null;
        }
        return prev;
      });

      // 重新加载角色列表
      setRolesLoading(true);
      try {
        const response = await getRoleList({ page_size: 100 });
        setRoles(response.items);
      } catch (error: any) {
        messageApi.error(error.message || t('pages.system.roles.loadRolesFailed'));
      } finally {
        setRolesLoading(false);
      }
    } catch (error: any) {
      messageApi.error(error.message || t('common.deleteFailed'));
    }
  }, [messageApi, t]);

  /**
   * 过滤角色列表
   */
  const filteredRoles = useMemo(() => {
    return roles
      .filter(role => {
        if (!roleSearchKeyword) return true;
        const keyword = roleSearchKeyword.toLowerCase();
        return (
          role.name.toLowerCase().includes(keyword) ||
          role.code.toLowerCase().includes(keyword) ||
          (role.description && role.description.toLowerCase().includes(keyword)) ||
          (role.member_search_labels ?? []).some((label) => label.toLowerCase().includes(keyword))
        );
      })
      .sort((a, b) => {
        const aOrder = ROLE_ORDER_BY_CODE[a.code] ?? 9999;
        const bOrder = ROLE_ORDER_BY_CODE[b.code] ?? 9999;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return a.name.localeCompare(b.name, 'zh-CN');
      });
  }, [roles, roleSearchKeyword]);

  /**
   * 构建角色树形数据
   */
  useEffect(() => {
    const treeNodes: DataNode[] = filteredRoles.map(role => ({
      title: (
        <div className="role-tree-row">
          {/* 不用 Space：space-item 是按文字基线排的行内盒，徽标/图标/按钮会各偏各的；统一做 flex item 居中 */}
          <span className="role-tree-row__label">
            <TeamOutlined className="role-tree-row__icon" style={{ color: token.colorPrimary }} />
            <span className="role-tree-row__name">{resolvePresetRoleName(role, t)}</span>
            <span className="role-tree-row__tags">
            {(role.user_count ?? 0) > 0 && (
              <Tooltip title={t('field.department.userCountTag', { count: role.user_count ?? 0 })}>
                <Badge
                  count={role.user_count}
                  size="small"
                  color={token.colorPrimary}
                  style={{ flexShrink: 0 }}
                />
              </Tooltip>
            )}
            {role.role_type === 'external' && role.external_partner_type === 'supplier' && (
              <Tag color="cyan">{t('pages.system.roles.externalSupplier', { defaultValue: '供应商' })}</Tag>
            )}
            {role.role_type === 'external' && role.external_partner_type === 'manufacturer' && (
              <Tag color="gold">{t('pages.system.roles.externalManufacturer', { defaultValue: '设备制造商' })}</Tag>
            )}
            {role.role_type === 'station' && (
              <Tag color="purple">{t('field.role.roleTypeStation', { defaultValue: '触屏专用' })}</Tag>
            )}
            {role.is_system && <Tag color="default">{t('pages.system.roles.system')}</Tag>}
            {!role.is_active && <Tag color="default">{t('common.disabled')}</Tag>}
            </span>
          </span>
          {(role.role_type === 'internal' || role.role_type === 'station') &&
            role.functional_domain?.trim() && (
              <MarkerTag color="blue" className="role-tree-row__domain">
                {t(ROLE_FUNCTIONAL_DOMAIN_I18N[role.functional_domain] ?? '', {
                  defaultValue: role.functional_domain,
                })}
              </MarkerTag>
            )}
          <span className="role-tree-row__actions" onClick={(e) => e.stopPropagation()}>
            <Tooltip title={t('common.edit')}>
              <Button
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  handleEditRole(role);
                }}
                disabled={role.is_system}
              />
            </Tooltip>
            <Popconfirm
              title={t('pages.system.roles.deleteConfirm')}
              onConfirm={(e) => {
                e?.stopPropagation();
                handleDeleteRole(role);
              }}
              disabled={role.is_system}
            >
              <Tooltip title={t('common.delete')}>
                <Button
                  type="text"
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  onClick={(e) => e.stopPropagation()}
                  disabled={role.is_system}
                />
              </Tooltip>
            </Popconfirm>
          </span>
        </div>
      ),
      key: role.uuid,
      isLeaf: true,
    }));

    setFilteredRoleTreeData(treeNodes);
    if (roleSearchKeyword.trim() && treeNodes.length > 0) {
      setExpandedRoleKeys(treeNodes.map((node) => String(node.key)));
    }
  }, [filteredRoles, roleSearchKeyword, handleEditRole, handleDeleteRole, t, token]);

  /**
   * 数据/字段权限筛选所需菜单树（按需加载，避免首屏多一次全量菜单请求）
   */
  const ensureMenuTreeLoaded = useCallback(async () => {
    if (menuTree.length > 0) return;
    if (!menuTreeLoadPromiseRef.current) {
      menuTreeLoadPromiseRef.current = (async () => {
        try {
          setMenuTreeLoading(true);
          const trees = await getNavigationMenuTree();
          setMenuTree(Array.isArray(trees) ? trees : []);
        } catch {
          setMenuTree([]);
        } finally {
          setMenuTreeLoading(false);
        }
      })();
    }
    await menuTreeLoadPromiseRef.current;
  }, [menuTree.length]);

  /**
   * 按菜单树结构展示权限：菜单标题与侧栏翻译一致，带 permission_code 的节点下挂同资源前缀的操作权限
   */
  const toggleGrantedCodes = useCallback((codes: string[], checked: boolean) => {
    setGrantedCodes((prev) => {
      const next = new Set(
        [...prev].map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean),
      );
      codes.forEach((raw) => {
        const c = String(raw ?? '').trim().toLowerCase();
        if (!c) return;
        if (checked) next.add(c);
        else if (!isBaselinePermissionCode(c)) next.delete(c);
      });
      return mergeBaselinePermissionCodes(next);
    });
  }, []);

  const loadFunctionGrantsForRole = useCallback(async (roleUuid: string) => {
    const data = await getRoleFunctionGrants(roleUuid);
    setFunctionGrants(data);
    const merged = mergeBaselinePermissionCodes(data.granted_codes || []);
    setGrantedCodes(merged);
    setPersistedGrantedCodes(merged);
    if (!initializedExpandRef.current && data.tree?.length) {
      setPermissionTreeExpandedKeys(collectMenuExpandKeysFromGrantTree(data.tree, 1));
      initializedExpandRef.current = true;
    }
    return data;
  }, []);

  const functionGrantBaseTree = functionGrants?.tree ?? [];

  const functionGrantPermissionCodes = useMemo(
    () => collectCodesFromGrantTree(functionGrantBaseTree),
    [functionGrantBaseTree],
  );

  const functionFilterPickOptions = useMemo(() => {
    if (functionFilterMode === 'app') {
      return collectGrantPickOptions(functionGrantBaseTree, 0, t);
    }
    if (functionFilterMode === 'module') {
      return collectGrantPickOptions(functionGrantBaseTree, 1, t);
    }
    return [];
  }, [functionGrantBaseTree, functionFilterMode, t]);

  const filteredFunctionGrantTree = useMemo(() => {
    if (functionFilterMode === 'all') {
      return functionGrantBaseTree;
    }
    if (functionFilterMode === 'app' || functionFilterMode === 'module') {
      if (!functionFilterMenuUuid) return [];
      return filterGrantTreeToSubtree(functionGrantBaseTree, functionFilterMenuUuid);
    }
    return filterFunctionGrantTreeDeep(functionGrantBaseTree, permissionSearchKeyword, t);
  }, [
    functionGrantBaseTree,
    functionFilterMode,
    functionFilterMenuUuid,
    permissionSearchKeyword,
    t,
  ]);

  const visibleFunctionPermissionCodes = useMemo(
    () => collectCodesFromGrantTree(filteredFunctionGrantTree),
    [filteredFunctionGrantTree]
  );

  const assignedFunctionPermissionCount = grantedCodes.length;
  const treeVisibleAssignedCount = functionGrants?.stats?.granted_visible_on_tree ?? 0;
  const grantedNotOnTree = functionGrants?.stats?.granted_not_on_tree ?? 0;

  const hasUnsavedFunctionGrants = useMemo(() => {
    const live = new Set(grantedCodes.map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean));
    const saved = new Set(
      persistedGrantedCodes.map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean),
    );
    if (live.size !== saved.size) return true;
    for (const c of live) {
      if (!saved.has(c)) return true;
    }
    return false;
  }, [grantedCodes, persistedGrantedCodes]);

  const hasUnsavedDataPolicies = useMemo(
    () => dataPoliciesSignature(dataPolicies) !== dataPoliciesSignature(persistedDataPolicies),
    [dataPolicies, persistedDataPolicies],
  );
  const hasUnsavedFieldPolicies = useMemo(
    () => fieldPoliciesSignature(fieldPolicies) !== fieldPoliciesSignature(persistedFieldPolicies),
    [fieldPolicies, persistedFieldPolicies],
  );
  const hasUnsavedPermissions = hasUnsavedFunctionGrants || hasUnsavedDataPolicies || hasUnsavedFieldPolicies;

  /** 功能权限树已勾选页 → 数据/字段权限可配置资源（唯一前端范围推导，对齐已保存功能权限） */
  const functionScopedResourceOptions = useMemo(
    () => collectGrantedResourceOptionsFromGrantTree(functionGrantBaseTree, persistedGrantedCodes, t),
    [functionGrantBaseTree, persistedGrantedCodes, t]
  );

  const grantedDataResourceKeys = useMemo(
    () => collectGrantedResourceKeysFromGrantTree(functionGrantBaseTree, persistedGrantedCodes),
    [functionGrantBaseTree, persistedGrantedCodes]
  );

  useEffect(() => {
    setSelectedDataResources((prev) =>
      prev.filter((r) => grantedDataResourceKeys.has(normalizeResourceKey(r))),
    );
  }, [grantedDataResourceKeys]);

  const grantedFieldResourceKeys = useMemo(
    () =>
      collectGrantedResourceKeysExcludingDisplayOnly(functionGrantBaseTree, persistedGrantedCodes),
    [functionGrantBaseTree, persistedGrantedCodes]
  );

  const dataFilterPickOptions = useMemo(() => {
    if (dataFilterMode === 'app') {
      return collectDataAppPickOptions(menuTree, t);
    }
    if (dataFilterMode === 'module') {
      return collectDataModulePickOptions(menuTree, t);
    }
    return [];
  }, [menuTree, dataFilterMode, t]);

  const visibleDataResourceOptions = useMemo(
    () =>
      filterDataResourceOptions(
        functionScopedResourceOptions,
        menuTree,
        dataFilterMode,
        dataFilterTarget,
        dataSearchKeyword
      ),
    [
      functionScopedResourceOptions,
      menuTree,
      dataFilterMode,
      dataFilterTarget,
      dataSearchKeyword,
    ]
  );

  const visibleDataResourceKeys = useMemo(
    () => visibleDataResourceOptions.map((o) => o.value),
    [visibleDataResourceOptions]
  );

  const dataPolicyByResource = useMemo(() => {
    const map = new Map<string, DataPermissionPolicy>();
    dataPolicies.forEach((p) => map.set(normalizeResourceKey(p.resource), p));
    return map;
  }, [dataPolicies]);

  const DATA_SCOPE_OPTIONS: Array<{ value: DataPermissionPolicy['scope_type']; label: string }> = [
    { value: 'scope_all', label: t('permission.scope.all', { defaultValue: '全部' }) },
    { value: 'scope_department', label: t('permission.scope.department', { defaultValue: '本部门' }) },
    { value: 'scope_self', label: t('permission.scope.self', { defaultValue: '本人' }) },
  ];

  const dataScopeResultLabel = (policy?: DataPermissionPolicy) => {
    const scopeType = policy?.scope_type ?? 'scope_all';
    if (scopeType !== 'scope_custom') {
      return DATA_SCOPE_OPTIONS.find((item) => item.value === scopeType)?.label ?? scopeType;
    }
    const payload = policy?.scope_payload ?? {};
    const resolver = String(payload.resolver ?? '');
    const dimension = String(payload.dimension ?? '');
    if (resolver === 'outsourced_unit') {
      return t('pages.system.roles.dataScopeOutsourcedUnit', { defaultValue: '按外协单位' });
    }
    if (resolver === 'partner' && dimension === 'supplier') {
      return t('pages.system.roles.dataScopeBoundSupplier', { defaultValue: '按绑定供应商' });
    }
    if (resolver === 'partner' && dimension === 'manufacturer') {
      return t('pages.system.roles.dataScopeBoundManufacturer', { defaultValue: '按绑定制造商' });
    }
    if (resolver === 'partner' && dimension === 'customer') {
      return t('pages.system.roles.dataScopeBoundCustomer', { defaultValue: '按绑定客户' });
    }
    if (resolver === 'partner') {
      return t('pages.system.roles.dataScopeBoundPartner', { defaultValue: '按绑定合作方' });
    }
    if (resolver === 'customer_salesman_pool' || resolver === 'customer_followable_via_customer_id') {
      return t('pages.system.roles.dataScopeCustomerPool', { defaultValue: '本人负责与公海' });
    }
    if (resolver === 'customer_owned_only' || resolver === 'customer_owned_via_customer_id') {
      return t('pages.system.roles.dataScopeCustomerOwned', { defaultValue: '本人负责与协作' });
    }
    return t('pages.system.roles.dataScopeSystemRule', { defaultValue: '按系统规则' });
  };

  const dataScopeMarkerColor = (policy?: DataPermissionPolicy) => {
    const scopeType = policy?.scope_type ?? 'scope_all';
    if (scopeType === 'scope_department') return 'cyan';
    if (scopeType === 'scope_self') return 'orange';
    if (scopeType === 'scope_custom') return 'purple';
    return 'blue';
  };

  const fieldMaskMarkerColor = (level: FieldPermissionPolicy['mask_level']) => {
    if (level === 'masked') return 'orange';
    if (level === 'hidden') return 'red';
    return 'green';
  };

  const FIELD_MASK_OPTIONS: Array<{ value: FieldPermissionPolicy['mask_level']; label: string }> = [
    { value: 'full', label: t('permission.field.full', { defaultValue: '明文' }) },
    { value: 'masked', label: t('permission.field.masked', { defaultValue: '脱敏' }) },
    { value: 'hidden', label: t('permission.field.hidden', { defaultValue: '隐藏' }) },
  ];

  const fieldResourceLabelByKey = useMemo(() => {
    const map = new Map<string, string>();
    functionScopedResourceOptions.forEach((o) => map.set(normalizeResourceKey(o.value), o.label));
    return map;
  }, [functionScopedResourceOptions]);

  const fieldNameDisplayLabel = useCallback(
    (item: FieldPermissionPolicy) =>
      resolveFieldPermissionLabel(item.field_name, item.field_label, t),
    [t],
  );

  const fieldFilterPickOptions = useMemo(() => {
    if (fieldFilterMode === 'app') {
      return collectDataAppPickOptions(menuTree, t);
    }
    if (fieldFilterMode === 'module') {
      return collectDataModulePickOptions(menuTree, t);
    }
    return [];
  }, [menuTree, fieldFilterMode, t]);

  const visibleFieldPolicyIndexes = useMemo(
    () =>
      filterVisibleFieldPolicyIndexes(
        fieldPolicies,
        grantedFieldResourceKeys,
        fieldResourceLabelByKey,
        menuTree,
        fieldFilterMode,
        fieldFilterTarget,
        fieldSearchKeyword,
        fieldNameDisplayLabel,
        fieldKindFilter
      ),
    [
      fieldPolicies,
      grantedFieldResourceKeys,
      fieldResourceLabelByKey,
      menuTree,
      fieldFilterMode,
      fieldFilterTarget,
      fieldSearchKeyword,
      fieldNameDisplayLabel,
      fieldKindFilter,
    ]
  );

  useEffect(() => {
    const visible = new Set(visibleFieldPolicyIndexes);
    setSelectedFieldIndexes((prev) => prev.filter((i) => visible.has(i)));
  }, [visibleFieldPolicyIndexes]);

  useEffect(() => {
    if (permissionLayer !== 'field' || !selectedRole?.uuid) return;
    void getRoleFieldPolicies(selectedRole.uuid)
      .then((rows) => {
        setFieldPolicies(rows);
        setPersistedFieldPolicies(rows);
      })
      .catch(() => {});
  }, [permissionLayer, selectedRole?.uuid, grantedCodes.length]);

  const applyScopeToResources = useCallback(
    (resources: string[], scope: DataPermissionPolicy['scope_type']) => {
      if (resources.length === 0) return 0;
      setDataPolicies((prev) => {
        const map = new Map(prev.map((x) => [normalizeResourceKey(x.resource), x]));
        resources.forEach((r) => {
          const nk = normalizeResourceKey(r);
          const row = map.get(nk);
          const defaultCustomPayload =
            scope === 'scope_custom' ? defaultCustomPayloadForResource(nk) : undefined;
          if (row) {
            map.set(nk, {
              ...row,
              resource: nk,
              scope_type: scope,
              scope_payload:
                scope === 'scope_custom'
                  ? row.scope_payload ?? defaultCustomPayload
                  : undefined,
            });
          } else {
            map.set(nk, {
              uuid: `tmp-data-${Date.now()}-${nk}`,
              role_uuid: selectedRole?.uuid || '',
              resource: nk,
              scope_type: scope,
              scope_payload: scope === 'scope_custom' ? defaultCustomPayload : undefined,
            });
          }
        });
        return Array.from(map.values()).sort((a, b) => a.resource.localeCompare(b.resource));
      });
      return resources.length;
    },
    [selectedRole?.uuid]
  );

  const applyFieldMaskToIndexes = useCallback(
    (indexes: number[], level: FieldPermissionPolicy['mask_level'], source: FieldPermissionPolicy[]) => {
      if (indexes.length === 0) return 0;
      setFieldPolicies((prev) => {
        let next = prev;
        for (const idx of indexes) {
          const item = source[idx];
          if (item) next = upsertFieldPolicyMask(next, item, level);
        }
        return next;
      });
      return indexes.length;
    },
    []
  );

  const selectAllVisibleFieldPolicies = useCallback(() => {
    setSelectedFieldIndexes(visibleFieldPolicyIndexes);
  }, [visibleFieldPolicyIndexes]);

  const clearVisibleFieldPolicies = useCallback(() => {
    setSelectedFieldIndexes([]);
  }, []);

  const invertVisibleFieldPolicies = useCallback(() => {
    const visible = new Set(visibleFieldPolicyIndexes);
    setSelectedFieldIndexes((prev) => {
      const next = prev.filter((i) => !visible.has(i));
      visible.forEach((i) => {
        if (!prev.includes(i)) next.push(i);
      });
      return next;
    });
  }, [visibleFieldPolicyIndexes]);

  const applyFieldMaskToVisibleSelection = useCallback(() => {
    const visible = new Set(visibleFieldPolicyIndexes);
    const targets = selectedFieldIndexes.filter((i) => visible.has(i));
    if (targets.length === 0) {
      messageApi.warning(
        t('pages.system.roles.selectFieldPolicyFirst', { defaultValue: '请先勾选要批量处理的字段策略' })
      );
      return;
    }
    const n = applyFieldMaskToIndexes(targets, fieldBatchMaskLevel, fieldPolicies);
    messageApi.success(
      t('pages.system.roles.fieldMaskApplied', {
        defaultValue: '已更新 {{count}} 条字段权限',
        count: n,
      })
    );
  }, [
    applyFieldMaskToIndexes,
    fieldPolicies,
    fieldBatchMaskLevel,
    messageApi,
    selectedFieldIndexes,
    t,
    visibleFieldPolicyIndexes,
  ]);

  /**
   * 处理角色树选择
   */
  const handleRoleTreeSelect = (selectedKeys: React.Key[]) => {
    if (selectedKeys.length > 0) {
      const roleUuid = selectedKeys[0] as string;
      setSelectedRoleKeys(selectedKeys);
      const role = roles.find(r => r.uuid === roleUuid);
      if (role) {
        handleSelectRole(role);
      }
    }
  };

  /**
   * 选择角色
   */
  useEffect(() => {
    if (functionFilterMode === 'search') {
      const kw = permissionSearchKeyword.trim();
      if (!kw || filteredFunctionGrantTree.length === 0) return;
      setPermissionTreeExpandedKeys(collectMenuExpandKeysFromGrantTree(filteredFunctionGrantTree));
      return;
    }
    if (filteredFunctionGrantTree.length > 0) {
      const depth = functionFilterMode === 'all' ? 1 : Number.POSITIVE_INFINITY;
      setPermissionTreeExpandedKeys(collectMenuExpandKeysFromGrantTree(filteredFunctionGrantTree, depth));
    }
  }, [functionFilterMode, permissionSearchKeyword, filteredFunctionGrantTree]);

  useEffect(() => {
    if (functionFilterMode === 'search' || functionFilterMode === 'all') return;
    if (functionFilterPickOptions.length === 0) {
      setFunctionFilterMenuUuid('');
      return;
    }
    if (!functionFilterPickOptions.some((o) => o.value === functionFilterMenuUuid)) {
      setFunctionFilterMenuUuid(functionFilterPickOptions[0].value);
    }
  }, [functionFilterMode, functionFilterPickOptions, functionFilterMenuUuid]);

  useEffect(() => {
    if (dataFilterMode === 'search' || dataFilterMode === 'all') return;
    if (dataFilterPickOptions.length === 0) {
      setDataFilterTarget('');
      return;
    }
    if (!dataFilterPickOptions.some((o) => o.value === dataFilterTarget)) {
      setDataFilterTarget(dataFilterPickOptions[0].value);
    }
  }, [dataFilterMode, dataFilterPickOptions, dataFilterTarget]);

  useEffect(() => {
    if (fieldFilterMode === 'search' || fieldFilterMode === 'all') return;
    if (fieldFilterPickOptions.length === 0) {
      setFieldFilterTarget('');
      return;
    }
    if (!fieldFilterPickOptions.some((o) => o.value === fieldFilterTarget)) {
      setFieldFilterTarget(fieldFilterPickOptions[0].value);
    }
  }, [fieldFilterMode, fieldFilterPickOptions, fieldFilterTarget]);

  const selectAllVisibleDataResources = useCallback(() => {
    setSelectedDataResources(visibleDataResourceKeys);
  }, [visibleDataResourceKeys]);

  const clearVisibleDataResources = useCallback(() => {
    setSelectedDataResources([]);
  }, []);

  const invertVisibleDataResources = useCallback(() => {
    const visible = new Set(visibleDataResourceKeys);
    setSelectedDataResources((prev) => {
      const next = prev.filter((r) => !visible.has(r));
      visible.forEach((r) => {
        if (!prev.includes(r)) next.push(r);
      });
      return next;
    });
  }, [visibleDataResourceKeys]);

  const applyDataScopeToSelected = useCallback(() => {
    const visible = new Set(visibleDataResourceKeys);
    const targets = selectedDataResources.filter((r) => visible.has(r));
    if (targets.length === 0) {
      messageApi.warning(
        t('pages.system.roles.dataSelectFirst', { defaultValue: '请先勾选资源' }),
      );
      return;
    }
    const n = applyScopeToResources(targets, dataBatchScope);
    messageApi.success(
      t('pages.system.roles.dataScopeApplied', {
        defaultValue: '已对 {{count}} 条资源应用数据范围',
        count: n,
      }),
    );
  }, [applyScopeToResources, dataBatchScope, messageApi, selectedDataResources, t, visibleDataResourceKeys]);

  const applyRoleUsersResult = useCallback((roleUuid: string, res: { items?: RoleUserListItem[]; total?: number }) => {
    const items = res.items || [];
    const total = res.total ?? items.length;
    const memberSearchLabels = items.flatMap((user) => {
      const labels: string[] = [];
      const fullName = (user.full_name || '').trim();
      if (fullName) labels.push(fullName);
      const username = (user.username || '').trim();
      if (username && username !== fullName) labels.push(username);
      return labels;
    });
    setRoleUsers(items);
    setSelectedRole((prev) =>
      prev?.uuid === roleUuid ? { ...prev, user_count: total, member_search_labels: memberSearchLabels } : prev,
    );
    setRoles((prev) =>
      prev.map((r) =>
        r.uuid === roleUuid ? { ...r, user_count: total, member_search_labels: memberSearchLabels } : r,
      ),
    );
  }, []);

  const loadRoleUsers = useCallback(async (roleUuid: string) => {
    try {
      setRoleUsersLoading(true);
      const res = await getRoleUsers(roleUuid);
      applyRoleUsersResult(roleUuid, res);
    } catch {
      setRoleUsers([]);
    } finally {
      setRoleUsersLoading(false);
    }
  }, [applyRoleUsersResult]);

  const loadAddRoleUserOptions = useCallback(async (keyword: string, selectedUuids: string[]) => {
    const search = keyword.trim();
    const selected = new Set(selectedUuids);
    if (!search) {
      addRoleUserSearchSeqRef.current += 1;
      setAddRoleUserOptionsLoading(false);
      setAddRoleUserOptions((prev) => prev.filter((o) => selected.has(o.value)));
      return;
    }
    const seq = ++addRoleUserSearchSeqRef.current;
    setAddRoleUserOptionsLoading(true);
    try {
      const res = await searchUserDisplay({
        page: 1,
        page_size: 20,
        is_active: true,
        keyword: search,
      });
      if (seq !== addRoleUserSearchSeqRef.current) return;
      const linked = new Set(roleUsers.map((u) => u.uuid));
      const pageOptions = (res.items || [])
        .filter((u) => u.uuid && !linked.has(u.uuid))
        .map((u) => ({
          value: u.uuid,
          label: formatUserDisplayLabel(u),
        }));
      setAddRoleUserOptions((prev) => {
        const kept = prev.filter(
          (o) => selected.has(o.value) && !pageOptions.some((n) => n.value === o.value),
        );
        return [...kept, ...pageOptions];
      });
    } catch (e: any) {
      if (seq !== addRoleUserSearchSeqRef.current) return;
      messageApi.error(getApiErrorMessage(e, t('common.loadFailed')));
    } finally {
      if (seq === addRoleUserSearchSeqRef.current) {
        setAddRoleUserOptionsLoading(false);
      }
    }
  }, [roleUsers, messageApi, t]);

  const scheduleAddRoleUserSearch = useCallback((keyword: string) => {
    if (addRoleUserSearchTimerRef.current) {
      clearTimeout(addRoleUserSearchTimerRef.current);
    }
    addRoleUserSearchTimerRef.current = setTimeout(() => {
      void loadAddRoleUserOptions(keyword, addRoleUserUuidsRef.current);
    }, 300);
  }, [loadAddRoleUserOptions]);

  const openAddRoleUsersModal = useCallback(() => {
    if (!selectedRole?.uuid || !canAssignRoleUsers) return;
    if (addRoleUserSearchTimerRef.current) {
      clearTimeout(addRoleUserSearchTimerRef.current);
    }
    addRoleUserSearchSeqRef.current += 1;
    setAddRoleUserUuids([]);
    setAddRoleUserOptions([]);
    setAddRoleUserOptionsLoading(false);
    setAddRoleUsersOpen(true);
  }, [selectedRole?.uuid, canAssignRoleUsers]);

  const handleConfirmAddRoleUsers = useCallback(async () => {
    if (!selectedRole?.uuid || addRoleUserUuids.length === 0) return;
    try {
      setAddRoleUsersSubmitting(true);
      const res = await addRoleUsers(selectedRole.uuid, addRoleUserUuids);
      applyRoleUsersResult(selectedRole.uuid, res);
      setAddRoleUsersOpen(false);
      setAddRoleUserUuids([]);
      messageApi.success(t('pages.system.roles.roleUsersAddSuccess'));
    } catch (e: any) {
      messageApi.error(getApiErrorMessage(e, t('common.operationFailed')));
    } finally {
      setAddRoleUsersSubmitting(false);
    }
  }, [selectedRole?.uuid, addRoleUserUuids, applyRoleUsersResult, messageApi, t]);

  const handleRemoveRoleUser = useCallback(async (userUuid: string) => {
    if (!selectedRole?.uuid || !canAssignRoleUsers) return;
    try {
      setRemovingRoleUserUuid(userUuid);
      const res = await removeRoleUser(selectedRole.uuid, userUuid);
      applyRoleUsersResult(selectedRole.uuid, res);
      messageApi.success(t('pages.system.roles.roleUsersRemoveSuccess'));
    } catch (e: any) {
      messageApi.error(getApiErrorMessage(e, t('common.operationFailed')));
    } finally {
      setRemovingRoleUserUuid(null);
    }
  }, [selectedRole?.uuid, canAssignRoleUsers, applyRoleUsersResult, messageApi, t]);

  const handleSelectRole = async (role: Role) => {
    try {
      setSelectedRoleLoading(true);
      setRoleUsers([]);
      setPermissionSearchKeyword('');
      setFunctionFilterMode('all');
      setFunctionFilterMenuUuid('');
      setDataFilterMode('all');
      setDataFilterTarget('');
      setDataSearchKeyword('');
      setSelectedDataResources([]);
      setFieldFilterMode('all');
      setFieldFilterTarget('');
      setFieldSearchKeyword('');
      setFieldKindFilter('');
      setSelectedFieldIndexes([]);
      selectedRoleUuidRef.current = role.uuid;
      setSelectedRole(role);
      setRoleSearchNewHintOpen(false);

      initializedExpandRef.current = false;
      await loadFunctionGrantsForRole(role.uuid);
      void loadRoleUsers(role.uuid);
      const [dataRes, fieldRes] = await Promise.allSettled([
        getRoleDataPolicies(role.uuid),
        getRoleFieldPolicies(role.uuid),
      ]);
      const loadedData = dataRes.status === 'fulfilled' ? dataRes.value : [];
      const loadedField = fieldRes.status === 'fulfilled' ? fieldRes.value : [];
      setDataPolicies(loadedData);
      setPersistedDataPolicies(loadedData);
      setFieldPolicies(loadedField);
      setPersistedFieldPolicies(loadedField);
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.roles.loadRolePermissionsFailed'));
    } finally {
      setSelectedRoleLoading(false);
    }
  };

  /**
   * 保存权限分配
   */
  const handleSavePermissions = async () => {
    if (!selectedRole) {
      messageApi.warning(t('pages.system.roles.selectRoleFirst'));
      return;
    }

    try {
      setSavingPermissions(true);
      let savedFunction = false;
      let grantTree = functionGrants?.tree ?? [];
      let grantedSnapshot = persistedGrantedCodes;
      // 保存权限写当前页。功能权限若还有未落库勾选，一并写入，避免数据/字段页仍提示未保存。
      if (permissionLayer === 'function' || hasUnsavedFunctionGrants) {
        const refreshed = await replaceRoleFunctionGrants(selectedRole.uuid, grantedCodes);
        setFunctionGrants(refreshed);
        const mergedGranted = mergeBaselinePermissionCodes(refreshed.granted_codes || []);
        setGrantedCodes(mergedGranted);
        setPersistedGrantedCodes(mergedGranted);
        grantTree = refreshed.tree ?? grantTree;
        grantedSnapshot = mergedGranted;
        savedFunction = true;
        try {
          const roleFieldPolicies = await getRoleFieldPolicies(selectedRole.uuid);
          setFieldPolicies(roleFieldPolicies);
          setPersistedFieldPolicies(roleFieldPolicies);
        } catch {
          /* 字段策略刷新失败不阻断功能权限已保存 */
        }
        if (permissionLayer === 'function') {
          messageApi.success(t('pages.system.roles.functionGrantSuccess', { count: refreshed.granted_codes?.length ?? 0, defaultValue: `功能权限保存成功：${refreshed.granted_codes?.length ?? 0} 项` }));
        }
      }
      if (permissionLayer === 'data') {
        const grantedKeys = collectGrantedResourceKeysFromGrantTree(grantTree, grantedSnapshot);
        const payload = buildDataPolicySavePayload({
          dataPolicies,
          grantedKeys,
        });
        if (payload.length === 0) {
          messageApi.warning(
            t('pages.system.roles.dataSaveEmpty', {
              defaultValue: '请先勾选资源，选择数据范围并点「应用到已选」，再保存',
            })
          );
          if (!savedFunction) return;
        } else {
        const saved = await saveRoleDataPolicies(selectedRole.uuid, payload);
        setDataPolicies(saved);
        setPersistedDataPolicies(saved);
          messageApi.success(
            t('pages.system.roles.dataGrantSuccess', {
              count: saved.length,
              defaultValue: `数据权限保存成功：${saved.length} 条`,
            })
          );
        }
      } else if (permissionLayer === 'field') {
        const fieldKeys = collectGrantedResourceKeysExcludingDisplayOnly(grantTree, grantedSnapshot);
        const dedupMap = new Map<string, Pick<FieldPermissionPolicy, 'resource' | 'field_name' | 'mask_level'>>();
        fieldPolicies.forEach((x) => {
          const resource = (x.resource || '').trim();
          const fieldName = (x.field_name || '').trim();
          if (!resource || !fieldName) return;
          if (!fieldKeys.has(normalizeResourceKey(resource))) return;
          if (x.mask_level === 'full') return;
          const key = `${normalizeResourceKey(resource)}::${fieldName}`;
          dedupMap.set(key, {
            resource: normalizeResourceKey(resource),
            field_name: fieldName,
            mask_level: x.mask_level,
          });
        });
        const payload = Array.from(dedupMap.values());
        const savedFieldPolicies = await saveRoleFieldPolicies(
          selectedRole.uuid,
          payload
        );
        setFieldPolicies(savedFieldPolicies);
        setPersistedFieldPolicies(savedFieldPolicies);
        messageApi.success(t('pages.system.roles.fieldGrantSuccess', { count: payload.length, defaultValue: `字段权限保存成功：${payload.length} 条（已自动去重）` }));
      }

      // 重新加载角色列表（更新权限数）
      await loadRoles();

      if (
        permissionLayer === 'function' ||
        permissionLayer === 'field' ||
        permissionLayer === 'data'
      ) {
        try {
          await refreshCurrentUserInStore();
        } catch {
          /* 非阻塞：当前账号刷新失败时仍提示用户重新登录 */
        }
      }
      if (savedFunction) {
        useGlobalStore.getState().incrementApplicationMenuVersion();
      }
    } catch (error: any) {
      const detail = String(error?.response?.data?.detail ?? error?.message ?? '');
      const dataGrantMismatch = detail.match(/数据权限资源未在功能权限中勾选:\s*(\S+)/);
      if (dataGrantMismatch) {
        messageApi.error(
          t('pages.system.roles.dataGrantFunctionNotGranted', {
            resource: dataGrantMismatch[1],
            defaultValue: `资源 ${dataGrantMismatch[1]} 未授予功能权限。请先在「功能权限」勾选对应模块并保存，再保存数据权限。`,
          }),
        );
        return;
      }
      messageApi.error(
        getApiErrorMessage(error, t('pages.system.roles.assignFailed', { defaultValue: '权限保存失败' }))
      );
    } finally {
      setSavingPermissions(false);
    }
  };

  const handleCreateRole = () => {
    setCurrentEditRole(null);
    setRoleModalVisible(true);
  };

  useNewShortcut(handleCreateRole);

  /**
   * 处理从角色复制权限
   */
  const handleCopyPermissions = async () => {
    if (!sourceRoleUuid || !selectedRole) return;
    
    try {
      setCopying(true);
      const sourceGrants = await getRoleFunctionGrants(sourceRoleUuid);
      const mergedCodes = mergeBaselinePermissionCodes(sourceGrants.granted_codes || []);
      setGrantedCodes(mergedCodes);
      setFunctionGrants((prev) =>
        prev ? { ...prev, granted_codes: mergedCodes } : prev
      );
      messageApi.success(t('pages.system.roles.copySuccess'));
      setCopyModalVisible(false);
      setSourceRoleUuid(null);
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.roles.copySourceFailed'));
    } finally {
      setCopying(false);
    }
  };

  useSubmitShortcut(copyModalVisible ? handleCopyPermissions : undefined, copyModalVisible);

  // 初始化：仅加载角色列表；权限矩阵随选中角色按需拉取
  useEffect(() => {
    loadRoles();
  }, []);

  useEffect(() => {
    if (selectedRole?.uuid) setRoleSearchNewHintOpen(false);
  }, [selectedRole?.uuid]);

  const dismissRoleSearchNewHint = useCallback(() => {
    setRoleSearchNewHintOpen(false);
    try {
      localStorage.setItem(ROLE_MEMBER_SEARCH_NEW_HINT_STORAGE_KEY, '1');
    } catch {
      /* quota / private mode */
    }
  }, []);

  useEffect(() => {
    let intersectionObserver: IntersectionObserver | null = null;
    const stopWatch = () => {
      if (roleSearchNewHintWatchTimerRef.current != null) {
        window.clearInterval(roleSearchNewHintWatchTimerRef.current);
        roleSearchNewHintWatchTimerRef.current = null;
      }
      intersectionObserver?.disconnect();
      intersectionObserver = null;
    };

    const tryOpenHint = () => {
      if (selectedRoleUuidRef.current) {
        setRoleSearchNewHintOpen(false);
        stopWatch();
        return true;
      }
      try {
        if (localStorage.getItem(ROLE_MEMBER_SEARCH_NEW_HINT_STORAGE_KEY)) {
          stopWatch();
          return true;
        }
      } catch {
        stopWatch();
        return true;
      }
      const anchor = roleSearchAnchorRef.current;
      if (!anchor || document.visibilityState !== 'visible') {
        return false;
      }
      const rect = anchor.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) {
        return false;
      }
      setRoleSearchNewHintOpen(true);
      stopWatch();
      return true;
    };

    try {
      if (localStorage.getItem(ROLE_MEMBER_SEARCH_NEW_HINT_STORAGE_KEY)) {
        return undefined;
      }
    } catch {
      return undefined;
    }

    if (tryOpenHint()) {
      return undefined;
    }

    intersectionObserver = new IntersectionObserver(
      () => {
        tryOpenHint();
      },
      { threshold: 0.01 },
    );
    const anchor = roleSearchAnchorRef.current;
    if (anchor) {
      intersectionObserver.observe(anchor);
    }
    roleSearchNewHintWatchTimerRef.current = window.setInterval(() => {
      tryOpenHint();
    }, 400);

    return () => {
      stopWatch();
    };
  }, []);

  /**
   * 处理 URL 参数（从账户管理等页面跳转时自动选中角色并打开编辑）
   */
  useEffect(() => {
    const roleUuid = searchParams.get('uuid');
    const action = searchParams.get('action');
    if (!roleUuid || roles.length === 0) return;

    const role = roles.find((item) => item.uuid === roleUuid);
    if (!role) return;

    setSelectedRoleKeys([roleUuid]);
    void handleSelectRole(role);

    if (action === 'edit') {
      setCurrentEditRole(role);
      setRoleModalVisible(true);
    }

    setSearchParams({}, { replace: true });
  }, [searchParams, roles, setSearchParams]);

  useEffect(() => {
    if (permissionLayer === 'data' || permissionLayer === 'field') {
      void ensureMenuTreeLoaded();
    }
  }, [permissionLayer, ensureMenuTreeLoaded]);

  /**
   * 一键展开/收起权限树
   */
  const togglePermissionTreeExpand = useCallback(() => {
    if (permissionTreeExpandedKeys.length > 0) {
      setPermissionTreeExpandedKeys([]);
    } else {
      const allKeys: React.Key[] = [];
      const traverse = (nodes: any[]) => {
        nodes.forEach((node) => {
          if (node.children && node.children.length > 0) {
            allKeys.push(node.key);
            traverse(node.children);
          }
        });
      };
      const traverseGrant = (nodes: RoleFunctionGrants['tree']) => {
        nodes.forEach((node) => {
          if (node.children?.length) {
            allKeys.push(`menu-${node.menu_uuid}`);
            traverseGrant(node.children);
          }
        });
      };
      if (functionGrants?.tree) traverseGrant(functionGrants.tree);
      setPermissionTreeExpandedKeys(allKeys);
    }
  }, [permissionTreeExpandedKeys, functionGrants]);

  const selectAllVisibleFunctionPermissions = useCallback(() => {
    if (!visibleFunctionPermissionCodes.length) return;
    setGrantedCodes((prev) =>
      mergeBaselinePermissionCodes([...prev, ...visibleFunctionPermissionCodes]),
    );
  }, [visibleFunctionPermissionCodes]);

  const clearVisibleFunctionPermissions = useCallback(() => {
    if (!visibleFunctionPermissionCodes.length) return;
    const target = new Set(visibleFunctionPermissionCodes);
    setGrantedCodes((prev) =>
      mergeBaselinePermissionCodes(prev.filter((c) => !target.has(c) || isBaselinePermissionCode(c))),
    );
  }, [visibleFunctionPermissionCodes]);

  const invertVisibleFunctionPermissions = useCallback(() => {
    if (!visibleFunctionPermissionCodes.length) return;
    const visible = new Set(visibleFunctionPermissionCodes);
    setGrantedCodes((prev) => {
      const curr = new Set(prev);
      visible.forEach((c) => {
        if (isBaselinePermissionCode(c)) {
          curr.add(c);
          return;
        }
        if (curr.has(c)) curr.delete(c);
        else curr.add(c);
      });
      return mergeBaselinePermissionCodes(curr);
    });
  }, [visibleFunctionPermissionCodes]);

  const applyFunctionTemplateToVisible = useCallback(
    (templateKey: string) => {
      if (!visibleFunctionPermissionCodes.length) {
        messageApi.warning(t('pages.system.roles.selectScopeFirst', { defaultValue: '请先选择筛选范围' }));
        return;
      }
      const visible = new Set(visibleFunctionPermissionCodes);
      const templateCodes = new Set(
        filterPermissionCodesByTemplate(templateKey, functionGrantPermissionCodes)
      );
      setGrantedCodes((prev) => {
        const kept = prev.filter((c) => !visible.has(c) || isBaselinePermissionCode(c));
        const next = [...kept];
        visible.forEach((code) => {
          if (templateCodes.has(code) || isBaselinePermissionCode(code)) next.push(code);
        });
        return mergeBaselinePermissionCodes(next);
      });
      const name =
        templateKey === 'manager'
          ? t('pages.system.roles.templateManager', { defaultValue: '管理权限' })
          : templateKey === 'editor'
            ? t('pages.system.roles.templateEditor', { defaultValue: '编辑权限' })
            : t('pages.system.roles.templateViewer', { defaultValue: '查看权限' });
      messageApi.success(
        t('pages.system.roles.templateAppliedToVisible', {
          defaultValue: '已对当前范围应用「{{name}}」模板',
          name,
        })
      );
    },
    [functionGrantPermissionCodes, messageApi, t, visibleFunctionPermissionCodes]
  );

  /** 当前可见范围内勾选全部「回显」(:display)，不改动其它已勾选操作 */
  const grantAllVisibleDisplayPermissions = useCallback(() => {
    if (!visibleFunctionPermissionCodes.length) {
      messageApi.warning(t('pages.system.roles.selectScopeFirst', { defaultValue: '请先选择筛选范围' }));
      return;
    }
    const displayCodes = visibleFunctionPermissionCodes.filter((code) => {
      const parts = String(code || '')
        .trim()
        .toLowerCase()
        .split(':')
        .filter(Boolean);
      return parts.length >= 3 && parts[parts.length - 1] === 'display';
    });
    if (!displayCodes.length) {
      messageApi.warning(
        t('pages.system.roles.noDisplayInVisibleScope', {
          defaultValue: '当前可见范围没有回显权限',
        }),
      );
      return;
    }
    setGrantedCodes((prev) =>
      mergeBaselinePermissionCodes([...prev, ...displayCodes]),
    );
    messageApi.success(
      t('pages.system.roles.displayGrantedToVisible', {
        defaultValue: '已勾选当前范围内全部回显（{{count}} 项）',
        count: displayCodes.length,
      }),
    );
  }, [messageApi, t, visibleFunctionPermissionCodes]);

  return (
    <>
      <div
        className="roles-permissions-page"
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          border: `1px solid ${token.colorBorder}`,
          borderRadius: token.borderRadiusLG || token.borderRadius,
          overflow: 'hidden',
        }}
      >
        {/* 左侧角色列表：固定宽度不参与收缩，由右侧区域伸缩 */}
        <div
          className="two-column-layout-left"
          style={{
            width: `${roleListPanelWidth}px`,
            minWidth: `${minWidthPx}px`,
            maxWidth: `${maxWidthPx}px`,
            flexShrink: 0,
            borderRight: 'none',
            background: TWO_COLUMN_LEFT_PANEL_BACKGROUND,
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
          }}
        >
          {/* 左侧栏 Header：首行搜索与中间/右侧首行同高 */}
          <div
            ref={roleSearchAnchorRef}
            className="roles-permissions-column-header-row roles-permissions-column-header-row--primary roles-permissions-column-header-row--left"
          >
            <RoleMemberSearchHint open={roleSearchNewHintOpen} onDismiss={dismissRoleSearchNewHint}>
              <span style={{ display: 'block', width: '100%' }}>
                <Input
                  placeholder={t('pages.system.roles.searchRole')}
                  prefix={<SearchOutlined />}
                  value={roleSearchKeyword}
                  onChange={(e) => setRoleSearchKeyword(e.target.value)}
                  allowClear
                  size="medium"
                  style={{ width: '100%' }}
                />
              </span>
            </RoleMemberSearchHint>
          </div>
          <div className="roles-permissions-column-header-row roles-permissions-column-header-row--secondary roles-permissions-column-header-row--left">
            <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                <Button type="primary" block icon={toolbarCreateIcon()} onClick={handleCreateRole}>
                  {t('pages.system.roles.createRole')}
                </Button>
                {trialRunMode && (
                <Button
                  block
                  icon={toolbarLoadPresetIcon()}
                  loading={loadPresetLoading}
                  onClick={async () => {
                    try {
                      setLoadPresetLoading(true);
                      const list = await getRolePresetPreview();
                      setPresetRoleList(list);
                      setSelectedPresetRoleCodes(list.map((x) => x.code));
                      setPresetModalVisible(true);
                    } catch (e: any) {
                      messageApi.error(e?.message || t('common.operationFailed'));
                    } finally {
                      setLoadPresetLoading(false);
                    }
                  }}
                >
                  {t('field.role.loadPreset')}
                </Button>
                )}
                {trialRunMode && (
                <Tooltip title={t('pages.system.roles.cleanOldRoles', { defaultValue: '清理旧角色' })}>
                  <Button
                    icon={<ClearOutlined />}
                    style={{ width: 32, minWidth: 32, padding: 0, flexShrink: 0 }}
                    loading={cleanupLegacyLoading}
                    onClick={async () => {
                      try {
                        setCleanupLegacyLoading(true);
                        const res = await cleanupLegacyRoles();
                        messageApi.success(
                          t('pages.system.roles.cleanOldRolesResult', {
                            message: res.message,
                            renamed: res.renamed,
                            merged: res.merged,
                            deleted: res.soft_deleted,
                            defaultValue: `${res.message}（重命名${res.renamed}，合并${res.merged}，删除${res.soft_deleted}）`
                          })
                        );
                        await loadRoles();
                      } catch (e: any) {
                        messageApi.error(e?.message || t('common.operationFailed'));
                      } finally {
                        setCleanupLegacyLoading(false);
                      }
                    }}
                  />
                </Tooltip>
                )}
              </div>
          </div>
          {/* 角色列表：滚动条在白底列表容器上，灰边留在容器外 */}
          <div
            className="scrollbar-like-modal"
            style={{
              flex: 1,
              minHeight: 0,
              overflow: 'auto',
              margin: 8,
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusLG,
              background: token.colorBgContainer,
            }}
          >
            {rolesLoading ? (
              <div style={{ textAlign: 'center', padding: '40px' }}>
                <Spin size="large" />
                <div style={{ marginTop: '16px', color: token.colorTextSecondary }}>
                  {t('pages.system.roles.loadingRoles', { defaultValue: '加载角色中...' })}
                </div>
              </div>
            ) : roles.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('pages.system.roles.roleListEmpty')}
                style={{ marginTop: 48 }}
              />
            ) : filteredRoleTreeData.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('pages.system.roles.searchRoleEmpty')}
                style={{ marginTop: 48 }}
              />
            ) : (
              <Tree
                className="roles-permissions-tree"
                treeData={filteredRoleTreeData}
                selectedKeys={selectedRoleKeys}
                expandedKeys={expandedRoleKeys}
                onSelect={handleRoleTreeSelect}
                onExpand={setExpandedRoleKeys}
                blockNode
              />
            )}
          </div>
        </div>

        <TwoColumnLayoutResizer onMouseDown={handleResizeStart} />

        {/* 右侧配置区域：占据剩余空间，不足时可收缩并滚动 */}
        <div
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'row',
          backgroundColor: token.colorBgContainer,
        }}
      >
        {selectedRole ? (
          <>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
        {/* 顶部工具栏：首行与左/右栏首行同高 */}
        <div className="roles-permissions-column-header-row roles-permissions-column-header-row--primary roles-permissions-column-header-row--center">
          <div
            ref={centerToolbarRef}
            className={`roles-permissions-center-toolbar${centerToolbarIconOnly ? ' is-icon-only' : ''}`}
          >
            <div className="roles-permissions-center-toolbar__meta">
              <Space size="small" style={{ minWidth: 0, flex: 1 }} wrap={false}>
                <span className="roles-permissions-center-toolbar__role-name">
                  {resolvePresetRoleName(selectedRole, t)}
                </span>
                <Tag color="blue" variant="filled" style={{ margin: 0 }}>{selectedRole.code}</Tag>
                {selectedRole.is_system && <Tag color="default" variant="filled">{t('pages.system.roles.systemRole')}</Tag>}
              </Space>
            </div>
            <div className="roles-permissions-center-toolbar__actions">
                <Tooltip title={centerToolbarIconOnly ? t('common.refresh') : undefined}>
                  <Button
                    aria-label={t('common.refresh')}
                    icon={<ReloadOutlined />}
                    onClick={() => {
                      loadRoles();
                      if (selectedRole) {
                        handleSelectRole(selectedRole);
                      }
                    }}
                  >
                    <span className="roles-permissions-toolbar-btn-label">{t('common.refresh')}</span>
                  </Button>
                </Tooltip>
                <Tooltip
                  title={
                    centerToolbarIconOnly
                      ? permissionTreeExpandedKeys.length > 0
                        ? t('pages.system.roles.collapseAll')
                        : t('pages.system.roles.expandAll')
                      : undefined
                  }
                >
                  <Button
                    aria-label={
                      permissionTreeExpandedKeys.length > 0
                        ? t('pages.system.roles.collapseAll')
                        : t('pages.system.roles.expandAll')
                    }
                    icon={permissionTreeExpandedKeys.length > 0 ? <NodeCollapseOutlined /> : <NodeExpandOutlined />}
                    onClick={togglePermissionTreeExpand}
                  >
                    <span className="roles-permissions-toolbar-btn-label">
                      {permissionTreeExpandedKeys.length > 0
                        ? t('pages.system.roles.collapseAll')
                        : t('pages.system.roles.expandAll')}
                    </span>
                  </Button>
                </Tooltip>
                <Tooltip title={centerToolbarIconOnly ? t('pages.system.roles.copyFromRole') : undefined}>
                  <Button
                    aria-label={t('pages.system.roles.copyFromRole')}
                    icon={<CopyOutlined />}
                    onClick={() => setCopyModalVisible(true)}
                  >
                    <span className="roles-permissions-toolbar-btn-label">{t('pages.system.roles.copyFromRole')}</span>
                  </Button>
                </Tooltip>
                <Tooltip
                  placement="bottom"
                  open={hasUnsavedPermissions && !savingPermissions ? true : undefined}
                  title={
                    hasUnsavedPermissions
                      ? t('pages.system.roles.savePermissionsDirtyTip', { defaultValue: '权限已修改，请记得保存' })
                      : centerToolbarIconOnly
                        ? t('pages.system.roles.savePermissions')
                        : undefined
                  }
                >
                  <Button
                    type="primary"
                    aria-label={t('pages.system.roles.savePermissions')}
                    icon={<SaveOutlined />}
                    onClick={handleSavePermissions}
                    loading={savingPermissions}
                  >
                    <span className="roles-permissions-toolbar-btn-label">{t('pages.system.roles.savePermissions')}</span>
                  </Button>
                </Tooltip>
            </div>
          </div>
        </div>

          <div className="roles-permissions-column-header-row roles-permissions-column-header-row--secondary roles-permissions-column-header-row--center">
            <Tabs
              activeKey={permissionLayer}
              onChange={(key) => setPermissionLayer(key as 'function' | 'data' | 'field')}
              items={[
                { key: 'function', label: t('pages.system.roles.functionPermission', { defaultValue: '功能权限' }) },
                { key: 'data', label: t('pages.system.roles.dataPermission', { defaultValue: '数据权限' }) },
                { key: 'field', label: t('pages.system.roles.fieldPermission', { defaultValue: '字段权限' }) },
              ]}
            />
          </div>

        {/* 标签与筛选操作区固定，权限树/列表在剩余高度内滚动 */}
        <div className="roles-permissions-grant-body">
            <Spin
              classNames={{
                root: 'roles-permissions-grant-spin',
                container: 'roles-permissions-grant-spin-container',
              }}
              spinning={selectedRoleLoading || (permissionLayer !== 'function' && menuTreeLoading)}
            >
              {permissionLayer === 'function' && (
                <div className="roles-permissions-grant-layer">
                  <div className="roles-permissions-grant-ops">
                  <div className="roles-permissions-grant-hint">
                    {t('pages.system.roles.functionGrantHint', {
                      defaultValue:
                        '勾选能打开的菜单和能做的操作，改完保存。',
                    })}
                  </div>
                  <Flex gap={8} wrap="wrap" align="center">
                    <ThemedSegmented
                      surfaceBackground
                      size="medium"
                      value={functionFilterMode}
                      options={[
                        {
                          label: t('pages.system.roles.filterAll', { defaultValue: '全部' }),
                          value: 'all',
                        },
                        {
                          label: t('pages.system.roles.filterByApp', { defaultValue: '按应用' }),
                          value: 'app',
                        },
                        {
                          label: t('pages.system.roles.filterByModule', { defaultValue: '按模块' }),
                          value: 'module',
                        },
                        {
                          label: t('pages.system.roles.filterBySearch', { defaultValue: '按搜索' }),
                          value: 'search',
                        },
                      ]}
                      onChange={(value) => {
                        setFunctionFilterMode(value as FunctionGrantFilterMode);
                        setFunctionFilterMenuUuid('');
                        if (value !== 'search') setPermissionSearchKeyword('');
                      }}
                    />
                    {functionFilterMode === 'app' || functionFilterMode === 'module' ? (
                      <Select
                        style={{ width: 168, flex: '0 0 auto' }}
                        value={functionFilterMenuUuid || undefined}
                        showSearch
                        optionFilterProp="label"
                        placeholder={
                          functionFilterMode === 'app'
                            ? t('pages.system.roles.pickAppPlaceholder', { defaultValue: '选择应用' })
                            : t('pages.system.roles.pickModulePlaceholder', { defaultValue: '选择模块' })
                        }
                        options={functionFilterPickOptions}
                        onChange={(val) => setFunctionFilterMenuUuid(val)}
                      />
                    ) : functionFilterMode === 'search' ? (
                      <Input
                        placeholder={t('pages.system.roles.searchPermission')}
                        prefix={<SearchOutlined />}
                        value={permissionSearchKeyword}
                        onChange={(e) => setPermissionSearchKeyword(e.target.value)}
                        allowClear
                        style={{ width: 168, flex: '0 0 auto' }}
                      />
                    ) : null}
                    <Divider orientation="vertical" style={{ margin: 0, height: 32 }} />
                    <Space
                      className="roles-permissions-text-actions"
                      size={4}
                      separator={<Divider orientation="vertical" style={{ margin: 0, height: 14 }} />}
                    >
                      <Typography.Link onClick={selectAllVisibleFunctionPermissions}>
                        {t('pages.system.roles.selectAllVisible', { defaultValue: '全选' })}
                      </Typography.Link>
                      <Typography.Link onClick={clearVisibleFunctionPermissions}>
                        {t('pages.system.roles.clearAllVisible', { defaultValue: '全不选' })}
                      </Typography.Link>
                      <Typography.Link onClick={invertVisibleFunctionPermissions}>
                        {t('pages.system.roles.invertVisible', { defaultValue: '反选' })}
                      </Typography.Link>
                    </Space>
                    <Select
                      style={{ width: 120, flex: '0 0 auto' }}
                      value={functionTemplateKey}
                      options={[
                        { value: 'viewer', label: t('pages.system.roles.templateViewer', { defaultValue: '查看权限' }) },
                        { value: 'editor', label: t('pages.system.roles.templateEditor', { defaultValue: '编辑权限' }) },
                        { value: 'manager', label: t('pages.system.roles.templateManager', { defaultValue: '管理权限' }) },
                      ]}
                      onChange={(val) => setFunctionTemplateKey(val)}
                    />
                    <Button type="primary" onClick={() => applyFunctionTemplateToVisible(functionTemplateKey)}>
                      {t('pages.system.roles.applyScopeToSelected', { defaultValue: '应用到已选' })}
                    </Button>
                    <Button variant="outlined" onClick={grantAllVisibleDisplayPermissions}>
                      {t('pages.system.roles.grantAllDisplayVisible', { defaultValue: '一键回显' })}
                    </Button>
                  </Flex>
                  </div>
                  <div className="scrollbar-like-modal roles-permissions-grant-scroll">
                  {functionGrants?.tree?.length ? (
                    filteredFunctionGrantTree.length > 0 ? (
                      <FunctionGrantTree
                        tree={filteredFunctionGrantTree}
                        grantedCodes={grantedCodeSet}
                        expandedKeys={permissionTreeExpandedKeys}
                        onExpand={(keys) => setPermissionTreeExpandedKeys(keys)}
                        onToggle={toggleGrantedCodes}
                        t={t}
                      />
                    ) : (
                      <Empty
                        description={
                          functionFilterMode === 'search' && !permissionSearchKeyword.trim()
                            ? t('pages.system.roles.searchPermissionNeedKeyword', {
                                defaultValue: '请输入关键词搜索菜单或操作',
                              })
                            : t('pages.system.roles.searchPermissionEmpty', {
                                defaultValue: '未找到匹配的权限，请尝试其他关键词',
                              })
                        }
                      />
                    )
                  ) : (
                    <Empty description={t('pages.system.roles.noFunctionTree')} />
                  )}
                  </div>
                </div>
              )}
              {permissionLayer === 'data' && (
                <div className="roles-permissions-grant-layer">
                  <div className="roles-permissions-grant-ops">
                  {hasUnsavedFunctionGrants ? (
                    <Alert
                      type="warning"
                      showIcon
                      title={t('pages.system.roles.dataGrantUnsavedFunctionTitle', {
                        defaultValue: '功能权限尚未保存',
                      })}
                      description={t('pages.system.roles.dataGrantUnsavedFunctionDesc', {
                        defaultValue:
                          '能看到哪些单据，要等功能权限保存后才会生效。请先在「功能权限」里点「保存权限」，再回来设置。',
                      })}
                    />
                  ) : null}
                  <div className="roles-permissions-grant-hint">
                    {t('pages.system.roles.dataGrantHint', {
                      defaultValue:
                        '勾选单据，选择全部、本部门或本人，点「应用到已选」后保存。',
                    })}
                  </div>
                  <Flex gap={8} wrap="wrap" align="center">
                    <ThemedSegmented
                      surfaceBackground
                      size="medium"
                      value={dataFilterMode}
                      options={[
                        {
                          label: t('pages.system.roles.filterAll', { defaultValue: '全部' }),
                          value: 'all',
                        },
                        {
                          label: t('pages.system.roles.filterByApp', { defaultValue: '按应用' }),
                          value: 'app',
                        },
                        {
                          label: t('pages.system.roles.filterByModule', { defaultValue: '按模块' }),
                          value: 'module',
                        },
                        {
                          label: t('pages.system.roles.filterBySearch', { defaultValue: '按搜索' }),
                          value: 'search',
                        },
                      ]}
                      onChange={(value) => {
                        setDataFilterMode(value as DataPermissionFilterMode);
                        setDataFilterTarget('');
                        if (value !== 'search') setDataSearchKeyword('');
                      }}
                    />
                    {dataFilterMode === 'app' || dataFilterMode === 'module' ? (
                      <Select
                        style={{ width: 168, flex: '0 0 auto' }}
                        value={dataFilterTarget || undefined}
                        showSearch
                        optionFilterProp="label"
                        placeholder={
                          dataFilterMode === 'app'
                            ? t('pages.system.roles.pickAppPlaceholder', { defaultValue: '选择应用' })
                            : t('pages.system.roles.pickModulePlaceholder', { defaultValue: '选择模块' })
                        }
                        options={dataFilterPickOptions}
                        onChange={(val) => setDataFilterTarget(val)}
                      />
                    ) : dataFilterMode === 'search' ? (
                      <Input
                        placeholder={t('pages.system.roles.searchDataResource', {
                          defaultValue: '搜索资源名称或编码',
                        })}
                        prefix={<SearchOutlined />}
                        value={dataSearchKeyword}
                        onChange={(e) => setDataSearchKeyword(e.target.value)}
                        allowClear
                        style={{ width: 168, flex: '0 0 auto' }}
                      />
                    ) : null}
                    <Divider orientation="vertical" style={{ margin: 0, height: 32 }} />
                    <Space
                      className="roles-permissions-text-actions"
                      size={4}
                      separator={<Divider orientation="vertical" style={{ margin: 0, height: 14 }} />}
                    >
                      <Typography.Link onClick={selectAllVisibleDataResources}>
                        {t('pages.system.roles.selectAllVisible', { defaultValue: '全选' })}
                      </Typography.Link>
                      <Typography.Link onClick={clearVisibleDataResources}>
                        {t('pages.system.roles.clearAllVisible', { defaultValue: '全不选' })}
                      </Typography.Link>
                      <Typography.Link onClick={invertVisibleDataResources}>
                        {t('pages.system.roles.invertVisible', { defaultValue: '反选' })}
                      </Typography.Link>
                    </Space>
                    <Select
                      style={{ width: 120, flex: '0 0 auto' }}
                      value={dataBatchScope}
                      options={DATA_SCOPE_OPTIONS}
                      onChange={(val) => setDataBatchScope(val as DataPermissionPolicy['scope_type'])}
                    />
                    <Button type="primary" onClick={applyDataScopeToSelected}>
                      {t('pages.system.roles.applyScopeToSelected', { defaultValue: '应用到已选' })}
                    </Button>
                  </Flex>
                  </div>
                  <div className="scrollbar-like-modal roles-permissions-grant-scroll">
                  {visibleDataResourceOptions.length > 0 ? (
                      <Space orientation="vertical" style={{ width: '100%' }} size={8}>
                        {visibleDataResourceOptions.map((opt) => {
                          const policy = dataPolicyByResource.get(normalizeResourceKey(opt.value));
                          const scopeLabel = dataScopeResultLabel(policy);
                          return (
                            <Flex key={opt.value} gap={8} align="center" style={{ width: '100%', minHeight: 32 }}>
                              <Checkbox
                                checked={selectedDataResources.includes(opt.value)}
                                onChange={(e) =>
                                  setSelectedDataResources((prev) =>
                                    e.target.checked
                                      ? Array.from(new Set([...prev, opt.value]))
                                      : prev.filter((x) => x !== opt.value),
                                  )
                                }
                              />
                              <span style={{ flex: 1, minWidth: 0 }}>{opt.label}</span>
                              <span className="roles-permissions-data-scope-result">
                                <MarkerTag color={dataScopeMarkerColor(policy)}>{scopeLabel}</MarkerTag>
                              </span>
                            </Flex>
                          );
                        })}
                      </Space>
                  ) : (
                    <Empty
                      description={
                        grantedDataResourceKeys.size === 0
                          ? t('pages.system.roles.dataGrantNeedFunction', {
                              defaultValue: '请先在「功能权限」中勾选至少一项，再配置数据范围',
                            })
                          : dataFilterMode === 'search' && !dataSearchKeyword.trim()
                            ? t('pages.system.roles.searchDataNeedKeyword', {
                                defaultValue: '请输入关键词搜索数据资源',
                              })
                            : t('pages.system.roles.searchDataEmpty', {
                                defaultValue: '当前筛选下无匹配的数据资源',
                              })
                      }
                    />
                  )}
                  </div>
                </div>
              )}
              {permissionLayer === 'field' && (
                <div className="roles-permissions-grant-layer">
                  <div className="roles-permissions-grant-ops">
                  {hasUnsavedFunctionGrants ? (
                    <Alert
                      type="warning"
                      showIcon
                      title={t('pages.system.roles.dataGrantUnsavedFunctionTitle', {
                        defaultValue: '功能权限尚未保存',
                      })}
                      description={t('pages.system.roles.fieldGrantUnsavedFunctionDesc', {
                        defaultValue:
                          '金额和名称怎么显示，要等功能权限保存后才会生效。请先在「功能权限」里点「保存权限」，再回来设置。',
                      })}
                    />
                  ) : null}
                  <div className="roles-permissions-grant-hint">
                    {t('pages.system.roles.fieldGrantHint', {
                      defaultValue:
                        '勾选后选择明文、脱敏或隐藏，点「应用到已选」后保存。',
                    })}
                  </div>
                  <Flex gap={8} wrap="wrap" align="center">
                    <ThemedSegmented
                      surfaceBackground
                      size="medium"
                      value={fieldFilterMode}
                      options={[
                        {
                          label: t('pages.system.roles.filterAll', { defaultValue: '全部' }),
                          value: 'all',
                        },
                        {
                          label: t('pages.system.roles.filterByApp', { defaultValue: '按应用' }),
                          value: 'app',
                        },
                        {
                          label: t('pages.system.roles.filterByModule', { defaultValue: '按模块' }),
                          value: 'module',
                        },
                        {
                          label: t('pages.system.roles.filterBySearch', { defaultValue: '按搜索' }),
                          value: 'search',
                        },
                      ]}
                      onChange={(value) => {
                        setFieldFilterMode(value as DataPermissionFilterMode);
                        setFieldFilterTarget('');
                        if (value !== 'search') setFieldSearchKeyword('');
                      }}
                    />
                    {fieldFilterMode === 'app' || fieldFilterMode === 'module' ? (
                      <Select
                        style={{ width: 168, flex: '0 0 auto' }}
                        value={fieldFilterTarget || undefined}
                        showSearch
                        optionFilterProp="label"
                        placeholder={
                          fieldFilterMode === 'app'
                            ? t('pages.system.roles.pickAppPlaceholder', { defaultValue: '选择应用' })
                            : t('pages.system.roles.pickModulePlaceholder', { defaultValue: '选择模块' })
                        }
                        options={fieldFilterPickOptions}
                        onChange={(val) => setFieldFilterTarget(val)}
                      />
                    ) : fieldFilterMode === 'search' ? (
                      <Input
                        placeholder={t('pages.system.roles.searchFieldPolicy', {
                          defaultValue: '搜索资源或字段名',
                        })}
                        prefix={<SearchOutlined />}
                        value={fieldSearchKeyword}
                        onChange={(e) => setFieldSearchKeyword(e.target.value)}
                        allowClear
                        style={{ width: 168, flex: '0 0 auto' }}
                      />
                    ) : null}
                    <Select
                      style={{ width: 168, flex: '0 0 auto' }}
                      value={fieldKindFilter || 'all'}
                      options={[
                        {
                          value: 'all',
                          label: t('pages.system.roles.filterFieldAll', { defaultValue: '全部字段' }),
                        },
                        ...FIELD_PERMISSION_KIND_OPTIONS.map((opt) => ({
                          value: opt.value,
                          label: t(opt.labelKey, { defaultValue: opt.defaultLabel }),
                        })),
                      ]}
                      onChange={(val) => setFieldKindFilter(val === 'all' ? '' : val)}
                    />
                    <Divider orientation="vertical" style={{ margin: 0, height: 32 }} />
                    <Space
                      className="roles-permissions-text-actions"
                      size={4}
                      separator={<Divider orientation="vertical" style={{ margin: 0, height: 14 }} />}
                    >
                      <Typography.Link onClick={selectAllVisibleFieldPolicies}>
                        {t('pages.system.roles.selectAllVisible', { defaultValue: '全选' })}
                      </Typography.Link>
                      <Typography.Link onClick={clearVisibleFieldPolicies}>
                        {t('pages.system.roles.clearAllVisible', { defaultValue: '全不选' })}
                      </Typography.Link>
                      <Typography.Link onClick={invertVisibleFieldPolicies}>
                        {t('pages.system.roles.invertVisible', { defaultValue: '反选' })}
                      </Typography.Link>
                    </Space>
                    <Select
                      style={{ width: 120, flex: '0 0 auto' }}
                      value={fieldBatchMaskLevel}
                      options={FIELD_MASK_OPTIONS}
                      onChange={(val) => setFieldBatchMaskLevel(val as FieldPermissionPolicy['mask_level'])}
                    />
                    <Button type="primary" onClick={applyFieldMaskToVisibleSelection}>
                      {t('pages.system.roles.applyFieldMaskToSelected', { defaultValue: '应用到已选' })}
                    </Button>
                  </Flex>
                  </div>
                  <div className="scrollbar-like-modal roles-permissions-grant-scroll">
                  {visibleFieldPolicyIndexes.length > 0 ? (
                    <Space orientation="vertical" style={{ width: '100%' }} size={8}>
                      {visibleFieldPolicyIndexes.map((idx) => {
                        const item = fieldPolicies[idx];
                        if (!item) return null;
                        const rowKey = `${normalizeResourceKey(item.resource)}::${item.field_name}`;
                        const resourceLabel =
                          fieldResourceLabelByKey.get(normalizeResourceKey(item.resource)) || item.resource;
                        const maskLabel =
                          FIELD_MASK_OPTIONS.find((opt) => opt.value === item.mask_level)?.label ||
                          item.mask_level;
                        return (
                          <Flex key={`field-${rowKey}`} gap={8} align="center" style={{ width: '100%', minHeight: 32 }}>
                            <Checkbox
                              checked={selectedFieldIndexes.includes(idx)}
                              onChange={(e) =>
                                setSelectedFieldIndexes((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, idx]))
                                    : prev.filter((x) => x !== idx)
                                )
                              }
                            />
                            <span style={{ flex: 1, minWidth: 0 }}>{resourceLabel}</span>
                            <span className="roles-permissions-field-name">{fieldNameDisplayLabel(item)}</span>
                            <span className="roles-permissions-data-scope-result">
                              <MarkerTag color={fieldMaskMarkerColor(item.mask_level)}>{maskLabel}</MarkerTag>
                            </span>
                          </Flex>
                        );
                      })}
                    </Space>
                  ) : (
                    <Empty
                      description={
                        grantedFieldResourceKeys.size === 0
                          ? t('pages.system.roles.fieldGrantNeedFunction', {
                              defaultValue: '请先在「功能权限」中勾选至少一项，再配置字段显示方式',
                            })
                          : fieldFilterMode === 'search' && !fieldSearchKeyword.trim()
                            ? t('pages.system.roles.searchFieldNeedKeyword', {
                                defaultValue: '请输入关键词搜索资源或字段名',
                              })
                            : t('pages.system.roles.searchFieldEmpty', {
                                defaultValue: '当前筛选下无匹配的字段策略',
                              })
                      }
                    />
                  )}
                  </div>
                </div>
              )}
            </Spin>
        </div>

          <div
            style={{
              flexShrink: 0,
              borderTop: `1px solid ${token.colorBorder}`,
              padding: '8px 24px',
              display: 'flex',
              fontSize: '12px',
              color: token.colorTextSecondary,
            }}
          >
            <Space separator={<Divider orientation="vertical" />}>
              <span>
                {t('pages.system.roles.systemFunctionPermissions')}
                {functionGrants?.stats?.total_function_codes ?? functionGrantPermissionCodes.length}
                {t('pages.system.roles.statsItemUnit')}
              </span>
              <span>
                {t('pages.system.roles.currentAssigned')}
                <span style={{ color: token.colorPrimary, fontWeight: 500 }}>{assignedFunctionPermissionCount}</span>
                {t('pages.system.roles.statsItemUnit')}
                {permissionLayer === 'function' && grantedNotOnTree > 0 && (
                  <span style={{ color: token.colorTextSecondary, marginLeft: 4 }}>
                    {t('pages.system.roles.assignedDetail', {
                      visible: treeVisibleAssignedCount,
                      unmounted: grantedNotOnTree,
                    })}
                  </span>
                )}
              </span>
              <span>
                {t('pages.system.roles.roleUsers')}
                <span style={{ color: token.colorSuccess, fontWeight: 500 }}>{selectedRole.user_count || 0}</span>
                {t('pages.system.roles.statsUserUnit')}
              </span>
            </Space>
          </div>
        </div>

        <div
          className="roles-permissions-users-panel"
          style={{
            width: 280,
            minWidth: 280,
            flexShrink: 0,
            borderLeft: `1px solid ${token.colorBorder}`,
            backgroundColor: token.colorBgContainer,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
          }}
        >
          <div className="roles-permissions-column-header-row roles-permissions-column-header-row--primary roles-permissions-column-header-row--right">
            <Space size={6} style={{ flex: 1, minWidth: 0 }}>
              <TeamOutlined />
              <span style={{ fontWeight: 600 }}>
                {t('pages.system.roles.roleUsersPanelTitle', { defaultValue: '关联用户' })}
              </span>
              <Tag color="blue">{roleUsers.length}</Tag>
            </Space>
            {canAssignRoleUsers ? (
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => void openAddRoleUsersModal()}
                style={{ paddingInline: 4, flexShrink: 0 }}
              >
                {t('pages.system.roles.roleUsersAdd')}
              </Button>
            ) : null}
          </div>
          <div className="roles-permissions-users-panel-body">
            <div className="scrollbar-like-modal roles-permissions-users-list-body">
            <Spin spinning={roleUsersLoading}>
              {roleUsers.length > 0 ? (
                <List
                  size="small"
                  dataSource={roleUsers}
                  renderItem={(user) => {
                    const displayName = (user.full_name || '').trim() || user.username;
                    return (
                      <List.Item
                        style={{ paddingInline: 16, cursor: 'pointer' }}
                        onClick={() => {
                          setUserEditUuid(user.uuid);
                          setUserFormOpen(true);
                        }}
                        actions={
                          canAssignRoleUsers
                            ? [
                                <span
                                  key="remove"
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => e.stopPropagation()}
                                >
                                  <ActionConfirmPopconfirm
                                    title={t('pages.system.roles.roleUsersRemoveConfirmTitle')}
                                    description={t('pages.system.roles.roleUsersRemoveConfirm', {
                                      name: displayName,
                                    })}
                                    onConfirm={() => handleRemoveRoleUser(user.uuid)}
                                  >
                                    <Button
                                      type="link"
                                      size="small"
                                      danger
                                      icon={<DeleteOutlined />}
                                      loading={removingRoleUserUuid === user.uuid}
                                    />
                                  </ActionConfirmPopconfirm>
                                </span>,
                              ]
                            : undefined
                        }
                      >
                        <List.Item.Meta
                          title={
                            <Space size={6} wrap>
                              <Typography.Text ellipsis style={{ maxWidth: canAssignRoleUsers ? 120 : 160 }}>
                                {displayName}
                              </Typography.Text>
                              {!user.is_active ? (
                                <Tag color="default">{t('common.disabled', { defaultValue: '禁用' })}</Tag>
                              ) : null}
                            </Space>
                          }
                          description={
                            <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
                              {user.department_name
                                ? `${user.department_name} - ${user.username}`
                                : user.username}
                            </Typography.Text>
                          }
                        />
                      </List.Item>
                    );
                  }}
                />
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    canAssignRoleUsers ? (
                      <Space orientation="vertical" size={8}>
                        <span>{t('pages.system.roles.roleUsersEmpty', { defaultValue: '暂无用户拥有此角色' })}</span>
                        <Button type="link" icon={<PlusOutlined />} onClick={() => void openAddRoleUsersModal()}>
                          {t('pages.system.roles.roleUsersAdd')}
                        </Button>
                      </Space>
                    ) : (
                      t('pages.system.roles.roleUsersEmpty', { defaultValue: '暂无用户拥有此角色' })
                    )
                  }
                  style={{ margin: '32px 0' }}
                />
              )}
            </Spin>
          </div>
          </div>
        </div>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: token.colorTextSecondary,
              backgroundColor: token.colorFillAlter,
            }}
          >
            {t('pages.system.roles.selectRoleToEdit')}
          </div>
        )}
        </div>
      </div>

      {/* 角色编辑 Modal - 复用 RoleFormModal（Schema 驱动，代码在名称前） */}
      <RoleFormModal
        open={roleModalVisible}
        onClose={() => { setRoleModalVisible(false); setCurrentEditRole(null); }}
        editUuid={currentEditRole?.uuid ?? null}
        onSuccess={async () => {
          const editedUuid = currentEditRole?.uuid;
          await loadRoles();
          if (editedUuid && selectedRole?.uuid === editedUuid) {
            try {
              const updated = await getRoleByUuid(editedUuid);
              setSelectedRole(updated);
              await handleSelectRole(updated);
            } catch (e: any) {
              messageApi.error(e?.message || t('common.loadFailed'));
            }
          }
        }}
      />

      <UserFormModal
        open={userFormOpen}
        editUuid={userEditUuid}
        onClose={() => {
          setUserFormOpen(false);
          setUserEditUuid(null);
        }}
        onSuccess={() => {
          if (selectedRole?.uuid) {
            void loadRoleUsers(selectedRole.uuid);
          }
        }}
      />

      <Modal
        title={t('pages.system.roles.roleUsersAddTitle')}
        open={addRoleUsersOpen}
        onCancel={() => {
          if (addRoleUsersSubmitting) return;
          if (addRoleUserSearchTimerRef.current) {
            clearTimeout(addRoleUserSearchTimerRef.current);
          }
          setAddRoleUsersOpen(false);
          setAddRoleUserUuids([]);
          setAddRoleUserOptions([]);
        }}
        onOk={() => void handleConfirmAddRoleUsers()}
        okButtonProps={{ disabled: addRoleUserUuids.length === 0, loading: addRoleUsersSubmitting }}
        confirmLoading={addRoleUsersSubmitting}
        destroyOnHidden
        width={480}
      >
        <Select
          mode="multiple"
          showSearch
          allowClear
          style={{ width: '100%' }}
          placeholder={t('pages.system.roles.roleUsersAddPlaceholder')}
          value={addRoleUserUuids}
          onChange={(vals) => setAddRoleUserUuids(vals as string[])}
          options={addRoleUserOptions}
          loading={addRoleUserOptionsLoading}
          filterOption={false}
          notFoundContent={t('pages.system.roles.roleUsersAddSearchHint')}
          onSearch={(text) => {
            scheduleAddRoleUserSearch(text);
          }}
          maxTagCount="responsive"
        />
      </Modal>

      {/* 加载角色预设预览：可勾选后确认 */}
      <Modal
        title={t('field.role.loadPreset')}
        open={presetModalVisible}
        onCancel={() => setPresetModalVisible(false)}
        width={1000}
        destroyOnHidden
        footer={[
          <Button key="cancel" onClick={() => setPresetModalVisible(false)}>
            {t('common.cancel')}
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={presetConfirmLoading}
            disabled={selectedPresetRoleCodes.length === 0}
            onClick={async () => {
              try {
                setPresetConfirmLoading(true);
                const res = await loadPresetRoles(selectedPresetRoleCodes);
                messageApi.success(res.message);
                setPresetModalVisible(false);
                await loadRoles();
              } catch (e: any) {
                messageApi.error(e?.message || t('common.operationFailed'));
              } finally {
                setPresetConfirmLoading(false);
              }
            }}
          >
            {t('common.confirm')}
          </Button>,
        ]}
      >
        <p style={{ marginBottom: 12, color: token.colorTextSecondary }}>
          {t('app.master-data.presetModalDesc')}
        </p>
        <Table<PresetRoleItem>
          size="small"
          rowKey="code"
          dataSource={presetRoleList}
          pagination={false}
          scroll={{ x: 920, y: 280 }}
          rowSelection={{
            selectedRowKeys: selectedPresetRoleCodes,
            onChange: (keys) => setSelectedPresetRoleCodes(keys as string[]),
          }}
          columns={[
            {
              title: t('field.role.name'),
              dataIndex: 'name',
              width: 140,
              ellipsis: true,
              render: (_: unknown, row: PresetRoleItem) => resolvePresetRoleName(row, t),
            },
            {
              title: t('field.role.code'),
              dataIndex: 'code',
              width: 220,
              ellipsis: { showTitle: true },
            },
            {
              title: t('common.remark'),
              dataIndex: 'description',
              ellipsis: true,
              render: (_: unknown, row: PresetRoleItem) => resolvePresetRoleDescription(row, t),
            },
          ]}
        />
      </Modal>

      {/* 复制权限 Modal */}
      <Modal
        title={t('pages.system.roles.copyFromRoleTitle')}
        open={copyModalVisible}
        onCancel={() => {
          setCopyModalVisible(false);
          setSourceRoleUuid(null);
        }}
        onOk={handleCopyPermissions}
        okText={t('common.confirm') + SUBMIT_SHORTCUT_HINT}
        confirmLoading={copying}
        okButtonProps={{ disabled: !sourceRoleUuid }}
      >
        <div style={{ marginBottom: 16 }}>
          <p>{t('pages.system.roles.copySourceHint')}</p>
          <Select
            placeholder={t('pages.system.roles.selectSourceRole')}
            style={{ width: '100%' }}
            onChange={setSourceRoleUuid}
            value={sourceRoleUuid}
            showSearch
            filterOption={(input, option) =>
              (option?.label ?? '').toString().toLowerCase().includes(input.toLowerCase())
            }
            options={roles
              .filter(r => r.uuid !== selectedRole?.uuid)
              .map(r => ({
                label: r.name + ' (' + r.code + ')',
                value: r.uuid,
              }))}
          />
        </div>
        <p style={{ color: token.colorTextSecondary, fontSize: '12px' }}>
          {t('pages.system.roles.copyWarning')}
        </p>
      </Modal>
    </>
  );
};

export default RolesPermissionsPage;
