/**
 * 菜单管理列表页面
 * 
 * 用于系统管理员查看和管理组织内的菜单。
 * 使用树形表格展示，支持统计、创建、编辑、删除等功能。
 * 布局与部门管理对齐。
 */

import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { rowActionKind, rowActionLabelKeep } from '../../../components/uni-action';
import './menus.less';
import {
  type ActionType,
  ProFormText,
  ProFormSwitch,
  ProColumns,
  ProFormTreeSelect,
  ProFormSelect,
  ProFormItem,
  ProDescriptionsItemProps,
  ProFormInstance,
} from '@ant-design/pro-components';
import { useLocation } from 'react-router-dom';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { usePagePermissionResource } from '../../../hooks/usePagePermissionResource';
import { useResourcePermissions } from '../../../hooks/useResourcePermissions';
import {
  PlusOutlined,
  AppstoreOutlined,
  LinkOutlined,
  CheckCircleOutlined,
  HomeOutlined,
  UndoOutlined,
  NodeCollapseOutlined,
  NodeExpandOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
} from '@ant-design/icons';
import { App, Button, Space, Popconfirm, Tooltip, Col, Modal, Spin, Switch, Typography } from 'antd';
import { alignProColumns, GLOBAL_DOC_LIST_FIELD_RANK } from '../../../apps/kuaizhizao/pages/sales-management/shared/documentFieldAlignment';
import { renderSystemActiveTag, renderSystemTypeMarker } from '../utils/systemListPresentation';
import { UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS } from '../../../utils/uniTableLayoutColumns';
import { ListPageTemplate, FormModalTemplate, MODAL_CONFIG } from '../../../components/layout-templates';
import { SystemMasterDetailDrawer } from '../shared/systemMasterDetailDrawer';
import { getApiErrorMessage } from '../../../utils/errorHandler';
import { isVirtualMenuGroupHomePath } from '../../../utils/menuHomePathOptions';
import { UniTable } from '../../../components/uni-table';
import { UniBatchDeleteButton } from '../../../components/uni-batch';
import {
  pickListSearchKeywordOrFields,
  pickSearchTriStateBoolean,
} from '../../../utils/tableQueryKey';
import MenuIconPicker, { renderMenuIconByKey } from '../../../components/MenuIconPicker';
import {
  getMenuTree,
  getMenuDetail,
  createMenu,
  updateMenu,
  deleteMenu,
  updateMenuOrder,
  Menu,
  MenuTree,
  getTenantBackendHome,
  setMenuAsBackendHome,
  clearTenantBackendHome,
  TENANT_BACKEND_HOME_QUERY_KEY,
  EFFECTIVE_HOME_QUERY_KEY,
  buildMenuCustomLayoutQueryKey,
  getMenuCustomLayout,
  updateMenuCustomLayout,
  getNavigationMenuTree,
} from '../../../services/menu';
import { getApplicationList, syncAllManifestsAndMenus, MENU_SYNC_STATUS_QUERY_KEY } from '../../../services/application';
import { useGlobalStore } from '../../../stores';
import { useConfigStore } from '../../../stores/configStore';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  mapMenuTreeWithTranslatedLabels,
  translateAppMenuItemName,
  getMenuDisplayNameOverride,
  isSyncedI18nMenuName,
} from '../../../utils/menuTranslation';
import CustomMenuLayoutEditor, {
  buildCustomLayoutPayload,
  collectMenuUuidsFromSourceTree,
  parseCustomLayoutEditorState,
  pruneStaleMenuRefsFromEditorState,
  sanitizeCustomLayoutNodes,
  type CustomLayoutEditorState,
} from './CustomMenuLayoutEditor';
import { downloadRecordsAsXlsx } from '../../../utils/exportRecordsXlsx';
import { renderMenuIconMarker, renderMenuSourceMarker } from './menuMeta';
import { todaySiteDateString } from '../../../utils/format';
import { buildListPageHelpViewConfig } from '../../../components/page-help-wiki';

const SYSTEM_CONFIG_ROOT_SORT_ORDER = 999;

function isAppRootMenuPath(path?: string | null): boolean {
  if (!path) return false;
  const normalized = String(path).trim().replace(/\/$/, '');
  return /^\/apps\/[^/]+$/.test(normalized);
}

function isManifestSyncedAppMenuName(name?: string | null): boolean {
  const n = (name || '').trim();
  return n.startsWith('app.') && n.includes('.menu.');
}

function canMenuBeBackendHome(record: Menu): boolean {
  const pathText = record.path ? String(record.path).trim() : '';
  return (
    record.is_active &&
    !record.is_external &&
    !!pathText &&
    !isVirtualMenuGroupHomePath(pathText, record)
  );
}

function isApplicationRootMenu(record: Menu | MenuTree): boolean {
  return isAppRootMenuPath(record.path) && !!record.application_uuid;
}

/** 平台系统配置根（/system），不参与行内排序，固定同级底部 */
function isSystemConfigRootMenu(record: Menu | MenuTree): boolean {
  if (record.application_uuid) return false;
  if (!record.path) return false;
  const normalized = String(record.path).trim().replace(/\/$/, '');
  return normalized === '/system';
}

function siblingSortOrder(item: MenuTree, siblings: MenuTree[]): number {
  if (isSystemConfigRootMenu(item)) return SYSTEM_CONFIG_ROOT_SORT_ORDER;
  const movable = siblings.filter((s) => !isSystemConfigRootMenu(s));
  const movableIdx = movable.findIndex((m) => m.uuid === item.uuid);
  return movableIdx >= 0 ? movableIdx * 10 : item.sort_order;
}

function applySiblingReorder(
  tree: MenuTree[],
  targetUuid: string,
  reordered: MenuTree[],
): MenuTree[] {
  if (tree.some((n) => n.uuid === targetUuid)) {
    return reordered.map((item) => {
      const node = tree.find((t) => t.uuid === item.uuid) ?? item;
      return { ...node, sort_order: siblingSortOrder(item, reordered) };
    });
  }
  return tree.map((node) => {
    if (!node.children?.length) return node;
    const childHit = node.children.some((c) => c.uuid === targetUuid);
    if (childHit) {
      return {
        ...node,
        children: reordered.map((item) => {
          const child = node.children!.find((c) => c.uuid === item.uuid) ?? item;
          return { ...child, sort_order: siblingSortOrder(item, reordered) };
        }),
      };
    }
    return { ...node, children: applySiblingReorder(node.children, targetUuid, reordered) };
  });
}

/** 强制新引用，避免 ProTable 树表对局部重排不刷新行序 */
function cloneMenuTreeStructure(nodes: MenuTree[]): MenuTree[] {
  return nodes.map((node) => {
    const nextChildren = node.children?.length ? cloneMenuTreeStructure(node.children) : undefined;
    if (!nextChildren?.length) {
      const { children: _children, ...rest } = node;
      return { ...(rest as MenuTree) };
    }
    return { ...node, children: nextChildren };
  });
}

function locateMenuSiblings(
  tree: MenuTree[],
  record: Menu,
): { siblings: MenuTree[]; index: number } | null {
  const walk = (nodes: MenuTree[]): { siblings: MenuTree[]; index: number } | null => {
    const index = nodes.findIndex((item) => item.uuid === record.uuid);
    if (index >= 0) return { siblings: nodes, index };
    for (const node of nodes) {
      if (!node.children?.length) continue;
      const nested = walk(node.children);
      if (nested) return nested;
    }
    return null;
  };
  return walk(tree);
}

// 菜单图标展示（与侧栏 ManufacturingIcons 一致）
function MenuNameIcon({ icon }: { icon?: string }) {
  const node = renderMenuIconByKey(icon, 16);
  if (!node) return null;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 16,
        height: 16,
        flexShrink: 0,
        lineHeight: 0,
      }}
    >
      {node}
    </span>
  );
}

function findMenuInTree(uuid: string | undefined | null, nodes: MenuTree[]): MenuTree | undefined {
  if (!uuid) return undefined;
  for (const node of nodes) {
    if (node.uuid === uuid) return node;
    if (node.children?.length) {
      const found = findMenuInTree(uuid, node.children);
      if (found) return found;
    }
  }
  return undefined;
}

/** 父菜单候选：编辑时排除自身及子树，避免循环引用 */
function omitMenuSubtree(nodes: MenuTree[], excludeUuid: string): MenuTree[] {
  const out: MenuTree[] = [];
  for (const node of nodes) {
    if (node.uuid === excludeUuid) continue;
    out.push({
      ...node,
      children: node.children?.length ? omitMenuSubtree(node.children, excludeUuid) : node.children,
    });
  }
  return out;
}

/** 叶子节点去掉空 children，避免表格把 [] 当成可展开而画出加号 */
function stripEmptyMenuChildren(nodes: MenuTree[]): MenuTree[] {
  return nodes.map((node) => {
    const nextChildren = node.children?.length ? stripEmptyMenuChildren(node.children) : [];
    if (!nextChildren.length) {
      const { children: _omit, ...rest } = node;
      return rest as MenuTree;
    }
    return { ...node, children: nextChildren };
  });
}

function filterMenuTreeByKeyword(nodes: MenuTree[], keyword: string): MenuTree[] {
  if (!keyword) return nodes;
  return nodes.reduce((acc: MenuTree[], node) => {
    const matches =
      node.name.toLowerCase().includes(keyword.toLowerCase()) ||
      (node.path && node.path.toLowerCase().includes(keyword.toLowerCase()));
    const filteredChildren = node.children ? filterMenuTreeByKeyword(node.children, keyword) : [];
    if (matches || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren });
    }
    return acc;
  }, []);
}

function buildMenuTreeTableSnapshot(
  response: MenuTree[],
  searchFormValues?: Record<string, unknown>,
): {
  finalData: MenuTree[];
  flatList: Menu[];
  stats: { totalCount: number; activeCount: number; externalCount: number };
} {
  const keyword = pickListSearchKeywordOrFields(searchFormValues, 'name');
  const finalData = stripEmptyMenuChildren(filterMenuTreeByKeyword(response, keyword));
  let active = 0;
  let external = 0;
  let total = 0;
  const flatList: Menu[] = [];
  const traverse = (nodes: MenuTree[]) => {
    nodes.forEach((node) => {
      total++;
      if (node.is_active) active++;
      if (node.is_external) external++;
      const { children, ...rest } = node;
      flatList.push(rest as Menu);
      if (children) traverse(children);
    });
  };
  traverse(response);
  return {
    finalData,
    flatList,
    stats: { totalCount: total, activeCount: active, externalCount: external },
  };
}

const trimField = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const CUSTOM_LAYOUT_QUERY_KEY = ['menuCustomLayout'] as const;

  /**
   * 递归获取所有菜单 UUID（用于一键展开）
   */
  const getAllKeys = (data: MenuTree[]): string[] => {
    let keys: string[] = [];
    data.forEach((item) => {
      keys.push(item.uuid);
      if (item.children && item.children.length > 0) {
        keys.push(...getAllKeys(item.children));
      }
    });
    return keys;
  };
  
const MenuListPage: React.FC = () => {
  const { message: messageApi } = App.useApp();
  const currentUser = useCurrentUser();
  const location = useLocation();
  const pagePermissionResource = usePagePermissionResource(location.pathname);
  const { canDelete: canDeleteMenuBatch, canUpdate: canUpdateMenu } =
    useResourcePermissions(pagePermissionResource);
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { data: backendHome } = useQuery({
    queryKey: TENANT_BACKEND_HOME_QUERY_KEY,
    queryFn: getTenantBackendHome,
    enabled: !!currentUser,
    staleTime: 30 * 1000,
  });
  const actionRef = useRef<ActionType>();
  const menuFormRef = useRef<ProFormInstance>();
  const lastSearchFormValuesRef = useRef<Record<string, unknown>>({});

  const menuDetailDescColumns = useMemo<ProDescriptionsItemProps<Menu>[]>(
    () => [
      {
        title: t('common.name'),
        dataIndex: 'name',
        render: (_: unknown, row: Menu) =>
          translateAppMenuItemName(row?.name, row?.path, t, (row as any)?.children, row?.meta),
      },
      { title: t('pages.system.menus.path'), dataIndex: 'path' },
      {
        title: t('pages.system.menus.icon'),
        dataIndex: 'icon',
        render: (_: unknown, row: Menu) => renderMenuIconMarker(row?.icon, 16),
      },
      { title: t('pages.system.menus.component'), dataIndex: 'component' },
      { title: t('pages.system.menus.permissionCode'), dataIndex: 'permission_code' },
      { title: t('pages.system.menus.sort'), dataIndex: 'sort_order' },
      {
        title: t('common.status'),
        dataIndex: 'is_active',
        render: (_: unknown, entity: Menu) =>
          renderSystemActiveTag(t, entity?.is_active, 'common.enabled', 'common.disabled'),
      },
      {
        title: t('pages.system.menus.externalLink'),
        dataIndex: 'is_external',
        render: (_: unknown, entity: Menu) =>
          renderSystemTypeMarker(
            entity?.is_external ? t('common.yes') : t('common.no'),
            entity?.is_external ? 'processing' : 'default',
          ),
      },
      { title: t('pages.system.menus.externalUrl'), dataIndex: 'external_url' },
      { title: t('common.createdAt'), dataIndex: 'created_at', valueType: 'dateTime' },
      { title: t('common.updatedAt'), dataIndex: 'updated_at', valueType: 'dateTime' },
    ],
    [t]
  );

  // 统计数据状态
  const [stats, setStats] = useState({
    totalCount: 0,
    activeCount: 0,
    externalCount: 0,
  });

  // Modal 相关状态（创建/编辑）
  const [modalVisible, setModalVisible] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [currentMenuUuid, setCurrentMenuUuid] = useState<string | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formInitialValues, setFormInitialValues] = useState<Record<string, any> | undefined>(undefined);

  const editingMenuMeta = useMemo(() => {
    const path = formInitialValues?.path as string | undefined;
    const structuralName = (formInitialValues?._structuralName || formInitialValues?.name) as
      | string
      | undefined;
    const isAppRoot = isAppRootMenuPath(path);
    const isManifestMenu =
      !!formInitialValues?.application_uuid && isManifestSyncedAppMenuName(structuralName) && !isAppRoot;
    const useDisplayOverride = isEdit && !isAppRoot && isSyncedI18nMenuName(structuralName);
    return { isAppRoot, isManifestMenu, useDisplayOverride, structuralName };
  }, [formInitialValues, isEdit]);
  
  // 菜单树数据缓存（用于父菜单选择）
  const [menuTreeData, setMenuTreeData] = useState<MenuTree[]>([]);
  const menuTreeFreshRef = useRef(false);
  /** 行内排序：下一次 request 用内存树，不再打 /tree */
  const menuTreeLocalOverrideRef = useRef<MenuTree[] | null>(null);
  /** 父菜单 TreeSelect：展示译文，与列表列 translateAppMenuItemName 一致 */
  const parentMenuTreeData = useMemo(
    () => mapMenuTreeWithTranslatedLabels(menuTreeData, t),
    [menuTreeData, t, i18n.language],
  );
  const parentMenuTreeSelectData = useMemo(() => {
    const base =
      isEdit && currentMenuUuid ? omitMenuSubtree(menuTreeData, currentMenuUuid) : menuTreeData;
    return mapMenuTreeWithTranslatedLabels(base, t);
  }, [menuTreeData, t, i18n.language, isEdit, currentMenuUuid]);
  // 应用列表
  const [applications, setApplications] = useState<Array<{ label: string; value: string }>>([]);

  // 展开/收起状态
  const [expandedRowKeys, setExpandedRowKeys] = useState<React.Key[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [restoreDefaultLoading, setRestoreDefaultLoading] = useState(false);
  // 缓存扁平化数据
  const [allMenus, setAllMenus] = useState<Menu[]>([]);
  const reloadMenuTableLocal = useCallback(async (tree: MenuTree[]) => {
    menuTreeLocalOverrideRef.current = cloneMenuTreeStructure(tree);
    await actionRef.current?.reload();
  }, []);
  const [showAppMenuNames, setShowAppMenuNames] = useState(true);
  const [showAppMenuNamesSaving, setShowAppMenuNamesSaving] = useState(false);
  const [customLayoutModalOpen, setCustomLayoutModalOpen] = useState(false);
  const [customLayoutLoading, setCustomLayoutLoading] = useState(false);
  const [customLayoutSaving, setCustomLayoutSaving] = useState(false);
  const [customLayoutEditorState, setCustomLayoutEditorState] = useState<CustomLayoutEditorState>({
    enabled: false,
    appGroups: [],
    menuOverrides: {},
  });
  const customLayoutEditorStateRef = useRef(customLayoutEditorState);
  customLayoutEditorStateRef.current = customLayoutEditorState;
  const [customLayoutSourceTree, setCustomLayoutSourceTree] = useState<MenuTree[]>([]);
  const [customLayoutMenuSearch, setCustomLayoutMenuSearch] = useState('');
  const [customLayoutActiveGroupId, setCustomLayoutActiveGroupId] = useState<string | undefined>(
    undefined,
  );
  const showAppMenuNamesRef = useRef(showAppMenuNames);
  showAppMenuNamesRef.current = showAppMenuNames;
  const configShowAppMenuNames = useConfigStore((s) => s.configs.show_app_menu_names !== false);
  const patchShowAppMenuNamesConfig = useCallback((show: boolean) => {
    useConfigStore.setState((s) => ({
      configs: { ...s.configs, show_app_menu_names: show },
    }));
  }, []);

  // Drawer 相关状态（详情查看）
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [detailData, setDetailData] = useState<Menu | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailRetryUuidRef = useRef<string | null>(null);

  /** 菜单元数据变更后刷新导航树（不重刷自组布局，避免侧栏短暂回退 manifest 默认序） */
  const refreshNavigationMenus = useCallback(() => {
    useGlobalStore.getState().incrementApplicationMenuVersion();
    queryClient.invalidateQueries({ queryKey: ['navigationMenuTree'] });
    queryClient.invalidateQueries({ queryKey: ['applicationMenus'] });
    queryClient.invalidateQueries({ queryKey: [...TENANT_BACKEND_HOME_QUERY_KEY] });
    queryClient.invalidateQueries({ queryKey: [...EFFECTIVE_HOME_QUERY_KEY] });
  }, [queryClient]);

  const refreshCustomMenuLayoutCache = useCallback(
    (layout?: Awaited<ReturnType<typeof getMenuCustomLayout>>) => {
      const queryKey = buildMenuCustomLayoutQueryKey(currentUser?.tenant_id);
      if (layout) {
        queryClient.setQueryData(queryKey, layout);
        return;
      }
      queryClient.invalidateQueries({ queryKey: [...CUSTOM_LAYOUT_QUERY_KEY] });
    },
    [currentUser?.tenant_id, queryClient],
  );

  useEffect(() => {
    setShowAppMenuNames(configShowAppMenuNames);
  }, [configShowAppMenuNames]);

  useEffect(() => {
    let cancelled = false;
    void getMenuCustomLayout()
      .then((layout) => {
        if (cancelled) return;
        const show = layout.show_app_names !== false;
        setShowAppMenuNames(show);
        patchShowAppMenuNamesConfig(show);
      })
      .catch(() => {
        /* 无菜单读权限时沿用 configStore / 默认显示 */
      });
    return () => {
      cancelled = true;
    };
  }, [patchShowAppMenuNamesConfig]);

  const handleOpenCustomLayoutModal = useCallback(async () => {
    try {
      setCustomLayoutLoading(true);
      const [layout, sourceTree] = await Promise.all([
        getMenuCustomLayout(),
        getNavigationMenuTree({ fresh: true }),
      ]);
      setCustomLayoutSourceTree(sourceTree);
      const validMenuUuids = collectMenuUuidsFromSourceTree(sourceTree);
      const parsed = parseCustomLayoutEditorState(layout.nodes || [], t);
      const { state: prunedState, removedCount } = pruneStaleMenuRefsFromEditorState(
        { ...parsed, enabled: !!layout.enabled },
        validMenuUuids,
      );
      setCustomLayoutEditorState(prunedState);
      setCustomLayoutActiveGroupId(prunedState.appGroups[0]?.id);
      setShowAppMenuNames(layout.show_app_names !== false);
      setCustomLayoutModalOpen(true);
      if (removedCount > 0) {
        messageApi.warning(
          t('pages.system.menus.customLayoutStaleRefsRemoved', { count: removedCount }),
        );
      }
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.menus.customLayoutLoadFailed'));
    } finally {
      setCustomLayoutLoading(false);
    }
  }, [messageApi, t]);

  const handleSaveCustomLayout = useCallback(async () => {
    try {
      setCustomLayoutSaving(true);
      const editorState = customLayoutEditorStateRef.current;
      const showNames = showAppMenuNamesRef.current;
      const sourceTree = await getNavigationMenuTree({ fresh: true });
      const validMenuUuids = collectMenuUuidsFromSourceTree(sourceTree);
      const { state: prunedState, removedCount } = pruneStaleMenuRefsFromEditorState(
        editorState,
        validMenuUuids,
      );
      const menuLookup = new Map<string, MenuTree>();
      const walk = (nodes: MenuTree[]) => {
        nodes.forEach((node) => {
          menuLookup.set(node.uuid, node);
          if (node.children?.length) walk(node.children);
        });
      };
      walk(sourceTree);
      const payload = buildCustomLayoutPayload(prunedState, menuLookup);
      const requestedEnabled = !!prunedState.enabled;
      const saved = await updateMenuCustomLayout({
        ...payload,
        enabled: requestedEnabled,
        show_app_names: showNames,
      });
      if (!!saved.enabled !== requestedEnabled) {
        throw new Error(t('pages.system.menus.customLayoutEnabledFlippedByServer'));
      }
      setCustomLayoutEditorState({ ...prunedState, enabled: !!saved.enabled });
      patchShowAppMenuNamesConfig(showNames);
      if (removedCount > 0) {
        messageApi.warning(
          t('pages.system.menus.customLayoutStaleRefsRemoved', { count: removedCount }),
        );
      }
      messageApi.success(t('pages.system.menus.customLayoutSaveSuccess'));
      setCustomLayoutModalOpen(false);
      refreshCustomMenuLayoutCache(saved);
      refreshNavigationMenus();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.menus.customLayoutSaveFailed'));
    } finally {
      setCustomLayoutSaving(false);
    }
  }, [
    messageApi,
    patchShowAppMenuNamesConfig,
    refreshCustomMenuLayoutCache,
    refreshNavigationMenus,
    t,
  ]);

  const handleToggleShowAppMenuNames = useCallback(
    async (checked: boolean) => {
      const previous = showAppMenuNames;
      setShowAppMenuNames(checked);
      setShowAppMenuNamesSaving(true);
      try {
        const [layout, sourceTree] = await Promise.all([
          getMenuCustomLayout(),
          getNavigationMenuTree({ fresh: true }),
        ]);
        const validMenuUuids = collectMenuUuidsFromSourceTree(sourceTree);
        const { nodes, removedCount } = sanitizeCustomLayoutNodes(
          layout.nodes || [],
          validMenuUuids,
        );
        const saved = await updateMenuCustomLayout({
          enabled: !!layout.enabled,
          show_app_names: checked,
          nodes,
        });
        patchShowAppMenuNamesConfig(checked);
        refreshCustomMenuLayoutCache(saved);
        refreshNavigationMenus();
        if (removedCount > 0) {
          messageApi.warning(
            t('pages.system.menus.customLayoutStaleRefsRemoved', { count: removedCount }),
          );
        }
        messageApi.success(
          checked
            ? t('pages.system.menus.showAppNamesEnabled')
            : t('pages.system.menus.showAppNamesDisabled'),
        );
      } catch (error: any) {
        setShowAppMenuNames(previous);
        messageApi.error(error?.message || t('pages.system.menus.showAppNamesSaveFailed'));
      } finally {
        setShowAppMenuNamesSaving(false);
      }
    },
    [
      messageApi,
      patchShowAppMenuNamesConfig,
      refreshCustomMenuLayoutCache,
      refreshNavigationMenus,
      showAppMenuNames,
      t,
    ],
  );

  const handleMoveMenu = useCallback(
    async (record: Menu, delta: -1 | 1) => {
      if (isSystemConfigRootMenu(record)) return;
      const located = locateMenuSiblings(menuTreeData, record);
      if (!located) return;
      const pinned = located.siblings.filter(isSystemConfigRootMenu);
      const movable = located.siblings.filter((s) => !isSystemConfigRootMenu(s));
      const index = movable.findIndex((s) => s.uuid === record.uuid);
      if (index < 0) return;
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= movable.length) return;
      const reorderedMovable = [...movable];
      const [moved] = reorderedMovable.splice(index, 1);
      reorderedMovable.splice(targetIndex, 0, moved);
      const finalOrder = [...reorderedMovable, ...pinned];
      const orderPayload = [
        ...reorderedMovable.map((item, idx) => ({ uuid: item.uuid, sort_order: idx * 10 })),
        ...pinned.map((item) => ({
          uuid: item.uuid,
          sort_order: SYSTEM_CONFIG_ROOT_SORT_ORDER,
        })),
      ];
      const prevTree = menuTreeData;
      const nextTree = applySiblingReorder(menuTreeData, record.uuid, finalOrder);
      await reloadMenuTableLocal(nextTree);
      try {
        await updateMenuOrder(orderPayload);
        messageApi.success(t('pages.system.menus.moveSortSuccess'));
        refreshNavigationMenus();
      } catch (error: unknown) {
        await reloadMenuTableLocal(prevTree);
        messageApi.error((error as Error)?.message || t('pages.system.menus.moveSortFailed'));
      }
    },
    [menuTreeData, messageApi, refreshNavigationMenus, reloadMenuTableLocal, t],
  );

  const handleSetBackendHome = useCallback(
    async (record: Menu) => {
      try {
        await setMenuAsBackendHome(record.uuid);
        messageApi.success(t('pages.system.menus.setBackendHomeSuccess'));
        await queryClient.invalidateQueries({ queryKey: [...TENANT_BACKEND_HOME_QUERY_KEY] });
        await queryClient.invalidateQueries({ queryKey: [...EFFECTIVE_HOME_QUERY_KEY] });
      } catch (e: unknown) {
        messageApi.error((e as Error)?.message || t('pages.system.menus.setBackendHomeFailed'));
      }
    },
    [messageApi, queryClient, t],
  );

  const handleClearBackendHome = useCallback(async () => {
    try {
      await clearTenantBackendHome();
      messageApi.success(t('pages.system.menus.clearBackendHomeSuccess'));
      await queryClient.invalidateQueries({ queryKey: [...TENANT_BACKEND_HOME_QUERY_KEY] });
      await queryClient.invalidateQueries({ queryKey: [...EFFECTIVE_HOME_QUERY_KEY] });
    } catch (e: unknown) {
      messageApi.error((e as Error)?.message || t('pages.system.menus.clearBackendHomeFailed'));
    }
  }, [messageApi, queryClient, t]);

  /**
   * 加载应用列表（用于新建/编辑表单的关联应用下拉）
   * 页面挂载时即请求，与菜单树并行，不阻塞首屏
   */
  const loadApplications = useCallback(async () => {
    try {
      const apps = await getApplicationList();
      setApplications(
        apps.map(app => ({
          label: app.name,
          value: app.uuid,
        }))
      );
    } catch (error: any) {
      console.warn('Failed to load applications:', error);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.uuid && applications.length === 0) {
      loadApplications();
    }
  }, [currentUser, applications.length, loadApplications]);

  /**
   * 加载数据（仅请求菜单树，应用列表已在上方并行加载）
   */
  const loadData = useCallback(async (_params: any, _sort: any, _filter: any, searchFormValues?: any) => {
    if (!currentUser) return { data: [], success: false, total: 0 };

    try {
      lastSearchFormValuesRef.current = searchFormValues ?? {};
      const localOverride = menuTreeLocalOverrideRef.current;
      if (localOverride) {
        menuTreeLocalOverrideRef.current = null;
      }
      const useFresh = !localOverride && menuTreeFreshRef.current;
      menuTreeFreshRef.current = false;
      const response =
        localOverride ??
        (await getMenuTree({
          is_active: pickSearchTriStateBoolean(searchFormValues, 'is_active'),
          ...(useFresh ? { fresh: true } : {}),
        }));

      const keyword = pickListSearchKeywordOrFields(searchFormValues, 'name');
      const { finalData, stats, flatList } = buildMenuTreeTableSnapshot(response, searchFormValues);

      setStats(stats);
      setAllMenus(flatList);
      setMenuTreeData(response);

      // 默认只展开一级，避免整树展开导致大量 DOM 渲染卡顿；有关键词时展开过滤后的整树便于查看
      if (expandedRowKeys.length === 0 && !keyword) {
        setExpandedRowKeys(finalData.map((node: MenuTree) => node.uuid));
      } else if (keyword) {
        setExpandedRowKeys(getAllKeys(finalData));
      }

      return {
        data: finalData,
        success: true,
        total: finalData.length,
      };
    } catch (error: any) {
      messageApi.error(error.message || t('pages.system.menus.loadMenuFailed'));
      return { data: [], success: false, total: 0 };
    }
  }, [currentUser, expandedRowKeys.length, messageApi, t]);

  /**
   * 校验是否可删除
   */
  const checkCanDelete = useCallback((record: Menu): { can: boolean; reason?: string } => {
     // UniTable 的 record 是来自 loadData 返回的 tree items
     const item = record as unknown as MenuTree; 
     if (item.children && item.children.length > 0) {
         return { can: false, reason: t('pages.system.menus.deleteChildFirst') };
     }
     return { can: true };
  }, [t]);

  /**
   * 处理删除
   */
  const handleDelete = useCallback(async (record: Menu) => {
    try {
      await deleteMenu(record.uuid);
      messageApi.success(t('common.deleteSuccess'));
      refreshNavigationMenus();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error.message || t('common.deleteFailed'));
    }
  }, [messageApi, refreshNavigationMenus, t]);

  const handleBatchDelete = useCallback(async (keys: React.Key[]) => {
    if (keys.length === 0) return;
    const deletable: string[] = [];
    for (const key of keys) {
      const uuid = String(key);
      const item = findMenuInTree(uuid, menuTreeData);
      if (!item) continue;
      if (item.application_uuid) continue;
      if (item.children && item.children.length > 0) continue;
      deletable.push(uuid);
    }
    if (deletable.length === 0) {
      messageApi.warning(t('pages.system.menus.batchDeleteEmpty'));
      return;
    }
    try {
      await Promise.all(deletable.map((uuid) => deleteMenu(uuid)));
      messageApi.success(t('pages.system.menus.batchDeleteSuccess'));
      setSelectedRowKeys([]);
      refreshNavigationMenus();
      actionRef.current?.reload();
    } catch (error: any) {
      messageApi.error(error?.message || t('pages.system.menus.batchDeleteFailed'));
      actionRef.current?.reload();
    }
  }, [menuTreeData, messageApi, refreshNavigationMenus, t]);

  const toolBarActionsAfterCreate = useMemo(
    () =>
      canDeleteMenuBatch
        ? [
            <UniBatchDeleteButton
              key="delete"
              selectedRowKeys={selectedRowKeys}
              onConfirm={(keys) => handleBatchDelete(keys)}
              buttonText={t('common.delete')}
              confirmTitle={t('pages.system.menus.batchDeleteTitle')}
              confirmDescription={(c) => t('pages.system.menus.batchDeleteDescription', { count: c })}
            />,
          ]
        : [],
    [canDeleteMenuBatch, handleBatchDelete, selectedRowKeys, t],
  );

  const setBackendHomeToolbarButton = useMemo(() => {
    const selected =
      selectedRowKeys.length === 1
        ? findMenuInTree(String(selectedRowKeys[0]), menuTreeData)
        : undefined;
    const canSetHome = selected ? canMenuBeBackendHome(selected) : false;
    const setHomeTooltip =
      selectedRowKeys.length !== 1
        ? t('pages.system.menus.setBackendHomeSelectOne')
        : !canSetHome
          ? t('pages.system.menus.setBackendHomeDisabled')
          : undefined;
    return (
      <Tooltip key="setBackendHomeToolbar" title={setHomeTooltip}>
        <span>
          <Button
            {...rowActionKind('skip')}
            icon={<HomeOutlined />}
            disabled={!canSetHome}
            onClick={() => {
              if (selected) void handleSetBackendHome(selected);
            }}
          >
            {t('pages.system.menus.setAsBackendHome')}
          </Button>
        </span>
      </Tooltip>
    );
  }, [handleSetBackendHome, menuTreeData, selectedRowKeys, t]);

  const handleRestoreDefault = useCallback(async () => {
    setRestoreDefaultLoading(true);
    messageApi.loading({
      content: t('pages.system.menus.restoreDefaultLoading'),
      key: 'restore-default',
    });
    try {
      menuTreeLocalOverrideRef.current = null;
      const result = await syncAllManifestsAndMenus({ resetTenantMenuSort: true });
      menuTreeFreshRef.current = true;
      refreshNavigationMenus();
      queryClient.invalidateQueries({ queryKey: [...MENU_SYNC_STATUS_QUERY_KEY] });
      await actionRef.current?.reload();
      messageApi.success({
        content: t('pages.system.menus.restoreDefaultSuccess', {
          count: result.menu_count ?? 0,
        }),
        key: 'restore-default',
      });
    } catch (error: any) {
      messageApi.error({
        content: error?.message || t('pages.system.menus.restoreDefaultFailed'),
        key: 'restore-default',
      });
    } finally {
      setRestoreDefaultLoading(false);
    }
  }, [messageApi, queryClient, refreshNavigationMenus, t]);

  const handleCreate = useCallback((parentUuid?: string) => {
    const parent = findMenuInTree(parentUuid, menuTreeData);
    setIsEdit(false);
    setCurrentMenuUuid(null);
    setFormInitialValues({
      parent_uuid: parentUuid || null,
      application_uuid: parent?.application_uuid || undefined,
      is_active: true,
      is_external: false,
      sort_order: 0,
    });
    setModalVisible(true);
  }, [menuTreeData]);

  const handleEdit = useCallback(async (record: Menu) => {
    try {
        setIsEdit(true);
        setCurrentMenuUuid(record.uuid);
        const treeNode = findMenuInTree(record.uuid, menuTreeData);
        const detail = await getMenuDetail(record.uuid);
        const { meta, ...detailWithoutMeta } = detail;
        const structuralName = detail.name;
        const override = getMenuDisplayNameOverride(meta);
        const defaultLabel = isAppRootMenuPath(detail.path)
          ? structuralName
          : translateAppMenuItemName(structuralName, detail.path, t);
        setFormInitialValues({
          ...detailWithoutMeta,
          parent_uuid: detail.parent_uuid ?? treeNode?.parent_uuid ?? null,
          _structuralName: structuralName,
          name: override || defaultLabel,
        });
        setModalVisible(true);
    } catch (error: any) {
        messageApi.error(error.message || t('pages.system.menus.getDetailFailed'));
    }
  }, [menuTreeData, messageApi, t]);
  
  const loadDetail = useCallback(
    async (uuid: string) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const detail = await getMenuDetail(uuid);
        setDetailData(detail);
      } catch (error) {
        setDetailData(null);
        setDetailError(getApiErrorMessage(error, t('pages.system.menus.getDetailFailed')));
      } finally {
        setDetailLoading(false);
      }
    },
    [t]
  );

  const handleView = useCallback(
    async (record: Menu) => {
      detailRetryUuidRef.current = record.uuid;
      setDrawerVisible(true);
      setDetailData(null);
      setDetailError(null);
      void loadDetail(record.uuid);
    },
    [loadDetail]
  );

  const handleSubmit = useCallback(async (values: any) => {
    try {
        setFormLoading(true);
        // 只提交后端支持的字段，去掉详情里可能混入的只读字段；meta 由 manifest 同步维护，不在此整包编辑
        const payload: Record<string, any> = {
          name: values.name,
          path: values.path,
          icon: values.icon,
          component: values.component,
          permission_code: values.permission_code,
          application_uuid: values.application_uuid,
          parent_uuid: values.parent_uuid,
          sort_order: values.sort_order,
          is_active: values.is_active,
          is_external: values.is_external,
          external_url: values.external_url,
        };
        const structuralName = String(
          formInitialValues?._structuralName || formInitialValues?.name || values.name || '',
        );
        const useDisplayOverride =
          isEdit &&
          !isAppRootMenuPath(values.path || formInitialValues?.path) &&
          isSyncedI18nMenuName(structuralName);
        if (useDisplayOverride) {
          const typed = trimField(values.name);
          const defaultLabel = translateAppMenuItemName(
            structuralName,
            values.path || formInitialValues?.path,
            t,
          );
          payload.display_name = !typed || typed === defaultLabel ? '' : typed;
          delete payload.name;
        }
        Object.keys(payload).forEach((k) => {
          const v = payload[k];
          if (v === undefined) delete payload[k];
        });
        if (!isEdit) {
          const parent = findMenuInTree(values.parent_uuid, menuTreeData);
          if (parent?.application_uuid) {
            payload.application_uuid = parent.application_uuid;
          } else {
            delete payload.application_uuid;
          }
        }
        
        if (isEdit && currentMenuUuid) {
            await updateMenu(currentMenuUuid, payload as any);
            messageApi.success(t('common.updateSuccess'));
        } else {
            await createMenu(payload as any);
            messageApi.success(t('common.createSuccess'));
        }
        setModalVisible(false);
        refreshNavigationMenus();
    actionRef.current?.reload();
    } catch (error: any) {
        messageApi.error(error.message || t('common.operationFailed'));
    } finally {
        setFormLoading(false);
    }
  }, [currentMenuUuid, formInitialValues, isEdit, menuTreeData, messageApi, refreshNavigationMenus, t]);

  const columns: ProColumns<Menu>[] = useMemo(() => alignProColumns([
    {
        title: t('pages.system.menus.menuName'),
        dataIndex: 'name',
        width: 220,
        minWidth: 220,
        uniTableKeepWidth: true,
        resizable: false,
        ellipsis: true,
        render: (_: any, record: Menu) => {
             const treeItem = record as unknown as MenuTree;
             const displayName = translateAppMenuItemName(
               record.name,
               record.path,
               t,
               treeItem.children,
               record.meta,
             );
             const dbName = (record.name || '').trim();
             const showDbHint = dbName.length > 0 && dbName !== displayName;
             return (
               <span
                 style={{
                   display: 'inline-flex',
                   alignItems: 'center',
                   gap: 6,
                   verticalAlign: 'middle',
                   minWidth: 0,
                 }}
               >
                 <MenuNameIcon icon={record.icon} />
                 {showDbHint ? (
                   <Tooltip title={t('pages.system.menus.dbMenuName', { name: dbName })}>
                     <span style={{ fontWeight: 500, lineHeight: '22px' }}>{displayName}</span>
                   </Tooltip>
                 ) : (
                   <span style={{ fontWeight: 500, lineHeight: '22px' }}>{displayName}</span>
                 )}
                 {backendHome?.menu_uuid === record.uuid ? (
                   renderSystemTypeMarker(t('pages.system.menus.backendHomeCurrent'), 'warning')
                 ) : null}
               </span>
             );
        }
    },
    {
        // 路径长短不一：唯一 RemainderFlex
        title: t('pages.system.menus.path'),
        dataIndex: 'path',
        minWidth: 180,
        uniTableRemainderFlex: true,
        uniTablePrimaryFlex: true,
        resizable: false,
        copyable: true,
        ellipsis: true,
    },
    {
        title: t('pages.system.menus.icon'),
        dataIndex: 'icon',
        width: 148,
        minWidth: 148,
        uniTableKeepWidth: true,
        resizable: false,
        hideInSearch: true,
        render: (_: any, record: Menu) => renderMenuIconMarker(record.icon, 14),
    },
    {
        title: t('pages.system.menus.sort'),
        dataIndex: 'sort_order',
        width: 100,
        minWidth: 100,
        uniTableKeepWidth: true,
        resizable: false,
        valueType: 'digit',
        hideInSearch: true,
    },
    {
        title: t('common.status'),
        dataIndex: 'is_active',
        ...UNI_TABLE_MARKER_BADGE_COLUMN_DEFAULTS,
        valueType: 'select',
        valueEnum: {
            true: { text: t('common.enabled'), status: 'Success' },
            false: { text: t('common.disabled'), status: 'Default' },
        },
        render: (_: any, record: Menu) =>
            renderSystemActiveTag(t, record.is_active, 'common.enabled', 'common.disabled'),
    },
    {
        title: t('pages.system.menus.source'),
        dataIndex: 'application_uuid',
        width: 96,
        minWidth: 96,
        uniTableKeepWidth: true,
        resizable: false,
        align: 'center',
        hideInSearch: true,
        render: (_: any, record: Menu) =>
          record.application_uuid ? (
            <Tooltip title={t('menu.system.appMenuSyncTip')}>
              {renderMenuSourceMarker(t, record.application_uuid)}
            </Tooltip>
          ) : (
            renderMenuSourceMarker(t, record.application_uuid)
          ),
    },
    {
        title: t('common.actions'),
        key: 'action',
        fixed: 'right',
        hideInSearch: true,
        uniActionRenderOptions: { directMax: 7 },
        render: (_: any, record: Menu) => {
            const isAppMenu = !!record.application_uuid;
            const deleteCheck = checkCanDelete(record);
            const canDelete = !isAppMenu && deleteCheck.can;
            const isAppRoot = isApplicationRootMenu(record);
            const isSystemConfigRoot = isSystemConfigRootMenu(record);
            const siblingInfo = locateMenuSiblings(menuTreeData, record);
            const movableSiblings =
              siblingInfo?.siblings.filter((s) => !isSystemConfigRootMenu(s)) ?? [];
            const siblingIndex = movableSiblings.findIndex((s) => s.uuid === record.uuid);
            const siblingCount = movableSiblings.length;
            const canSwapSibling = (delta: -1 | 1) => {
              const targetIndex = siblingIndex + delta;
              if (targetIndex < 0 || targetIndex >= siblingCount) return false;
              if (!isAppRoot) return true;
              const peer = movableSiblings[targetIndex];
              return isApplicationRootMenu(peer);
            };
            const canMoveUp = canUpdateMenu && !isSystemConfigRoot && siblingIndex > 0 && canSwapSibling(-1);
            const canMoveDown =
              canUpdateMenu && !isSystemConfigRoot && siblingIndex >= 0 && canSwapSibling(1);
            const sortLockTip =
              isAppRoot && (siblingIndex > 0 || siblingIndex < siblingCount - 1)
                ? !canMoveUp && !canMoveDown
                  ? t('pages.system.menus.appRootSortHint')
                  : undefined
                : undefined;
            const actions: React.ReactNode[] = [
              <Button {...rowActionKind('read')} key="detail" onClick={() => handleView(record)} />,
              <Button {...rowActionKind('update')} key="edit" onClick={() => handleEdit(record)} />,
              ...(isSystemConfigRoot
                ? []
                : [
                    <Tooltip
                      key="moveUp"
                      data-row-action-visible-when-disabled
                      title={sortLockTip ?? (!canUpdateMenu ? t('common.noPermission') : t('pages.system.menus.moveUp'))}
                    >
                      <span className="uni-menu-row-move-sort">
                        <Button
                          {...rowActionKind('skip')}
                          {...rowActionLabelKeep()}
                          variant="filled"
                          color="primary"
                          data-menu-move-sort-btn
                          icon={<ArrowUpOutlined />}
                          disabled={!canMoveUp}
                          aria-label={t('pages.system.menus.moveUp')}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveMenu(record, -1);
                          }}
                        />
                      </span>
                    </Tooltip>,
                    <Tooltip
                      key="moveDown"
                      data-row-action-visible-when-disabled
                      title={sortLockTip ?? (!canUpdateMenu ? t('common.noPermission') : t('pages.system.menus.moveDown'))}
                    >
                      <span className="uni-menu-row-move-sort">
                        <Button
                          {...rowActionKind('skip')}
                          {...rowActionLabelKeep()}
                          variant="filled"
                          color="primary"
                          data-menu-move-sort-btn
                          icon={<ArrowDownOutlined />}
                          disabled={!canMoveDown}
                          aria-label={t('pages.system.menus.moveDown')}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveMenu(record, 1);
                          }}
                        />
                      </span>
                    </Tooltip>,
                  ]),
              <Popconfirm
                key="delete"
                title={t('pages.system.menus.deleteConfirm')}
                onConfirm={() => handleDelete(record)}
                disabled={!canDelete}
              >
                <Tooltip
                  title={
                    isAppMenu
                      ? t('menu.system.appMenuDeleteDisabled')
                      : deleteCheck.reason
                  }
                >
                  <span>
                    <Button {...rowActionKind('delete')} disabled={!canDelete} />
                  </span>
                </Tooltip>
              </Popconfirm>,
              <Button
                {...rowActionKind('create')}
                {...rowActionLabelKeep()}
                key="addChild"
                onClick={() => handleCreate(record.uuid)}
              >
                {t('pages.system.menus.addChild')}
              </Button>,
            ];
            return actions;
        }
    }
  ], GLOBAL_DOC_LIST_FIELD_RANK), [
    backendHome?.menu_uuid,
    canUpdateMenu,
    checkCanDelete,
    handleCreate,
    handleDelete,
    handleEdit,
    handleMoveMenu,
    handleView,
    menuTreeData,
    t,
  ]);

  if (!currentUser) return null;

  return (
    <ListPageTemplate>
        <UniTable<Menu>
        viewTypes={['table', 'help']}
          helpViewConfig={buildListPageHelpViewConfig('system.menus')}
            columnPersistenceId="pages.system.menus.list-v10"
            showAdvancedSearch
            actionRef={actionRef}
            headerTitle={t('pages.system.menus.listTitle')}
            rowKey="uuid"
            columns={columns}
            request={loadData}
            showCreateButton
            createButtonText={t('pages.system.menus.createMenu')}
            onCreate={() => handleCreate()}
            toolBarActionsAfterCreate={toolBarActionsAfterCreate}
            enableRowSelection
            selectedRowKeys={selectedRowKeys}
            onRowSelectionChange={setSelectedRowKeys}
            showImportButton={false}
            showExportButton={true}
            onExport={async (type, keys, pageData) => {
              const flattenTree = (nodes: any[]): Menu[] =>
                nodes.flatMap((n) => {
                  const { children, ...rest } = n;
                  return [rest as Menu, ...(children ? flattenTree(children) : [])];
                });
              let items: Menu[] = [];
              if (type === 'currentPage' && pageData?.length) {
                items = flattenTree(pageData);
              } else if (type === 'selected' && keys?.length) {
                items = allMenus.filter((d) => keys.includes(d.uuid));
              } else {
                items = allMenus;
              }
              if (items.length === 0) {
                messageApi.warning(t('common.exportNoData'));
                return;
              }
              await downloadRecordsAsXlsx(
                items as Array<Record<string, unknown>>,
                `menus-${todaySiteDateString()}.xlsx`,
              );
              messageApi.success(t('pages.system.menus.exportedCount', { count: items.length }));
            }}
            toolBarRender={() => [
              <Button
                key="customLayout"
                icon={<AppstoreOutlined />}
                onClick={() => void handleOpenCustomLayoutModal()}
              >
                {t('pages.system.menus.customLayoutButton')}
              </Button>,
              ...(backendHome?.menu_uuid
                ? [
                    <Popconfirm {...rowActionKind('update')}
                      key="clearBackendHome"
                      title={t('pages.system.menus.clearBackendHomeConfirm')}
                      onConfirm={() => void handleClearBackendHome()}
                    >
                      <Button icon={<HomeOutlined />}>{t('pages.system.menus.restoreDefaultBackendHome')}</Button>
                    </Popconfirm>,
                  ]
                : []),
                 <Button {...rowActionKind('skip')}
                    key="toggleExpand"
                    icon={
                      expandedRowKeys.length > 0 ? (
                        <NodeCollapseOutlined />
                      ) : (
                        <NodeExpandOutlined />
                      )
                    }
                    onClick={() => {
                    if (expandedRowKeys.length > 0) {
                        setExpandedRowKeys([]);
                    } else {
                        setExpandedRowKeys(getAllKeys(menuTreeData));
                    }
                    }}
                >
                    {expandedRowKeys.length > 0 ? t('pages.system.menus.collapseAll') : t('pages.system.menus.expandAll')}
                </Button>,
              setBackendHomeToolbarButton,
              <Popconfirm
                {...rowActionKind('update')}
                key="restoreDefault"
                title={t('pages.system.menus.restoreDefaultTitle')}
                description={t('pages.system.menus.restoreDefaultConfirm')}
                onConfirm={() => void handleRestoreDefault()}
              >
                <Button
                  icon={<UndoOutlined />}
                  loading={restoreDefaultLoading}
                >
                  {t('pages.system.menus.restoreDefault')}
                </Button>
              </Popconfirm>,
              <Space key="showAppNames" align="center" size={8}>
                <Typography.Text>{t('pages.system.menus.showAppNames')}</Typography.Text>
                <Switch
                  checked={showAppMenuNames}
                  loading={showAppMenuNamesSaving}
                  onChange={(checked) => void handleToggleShowAppMenuNames(checked)}
                />
              </Space>,
            ]}
            pagination={{ defaultPageSize: 50, showSizeChanger: true }}
             expandable={{
                expandedRowKeys,
                onExpandedRowsChange: (keys) => setExpandedRowKeys(keys as React.Key[]),
            }}
            showAdvancedSearch={true}
        />

        <FormModalTemplate
            title={isEdit ? t('pages.system.menus.editMenu') : t('pages.system.menus.createMenu')}
            open={modalVisible}
            onClose={() => setModalVisible(false)}
            onFinish={handleSubmit}
            isEdit={isEdit}
            initialValues={formInitialValues}
            loading={formLoading}
            width={MODAL_CONFIG.STANDARD_WIDTH}
            grid
            formRef={menuFormRef}
            onValuesChange={(changed, all) => {
              if (!('parent_uuid' in changed)) return;
              const parent = findMenuInTree(all.parent_uuid, menuTreeData);
              menuFormRef.current?.setFieldValue(
                'application_uuid',
                parent?.application_uuid ?? undefined,
              );
            }}
            extraFooter={
              isEdit && editingMenuMeta.useDisplayOverride ? (
                <Tooltip title={t('pages.system.menus.resetDisplayNameHint')}>
                  <Button
                    icon={<UndoOutlined />}
                    onClick={() => {
                      const defaultLabel = translateAppMenuItemName(
                        editingMenuMeta.structuralName,
                        formInitialValues?.path,
                        t,
                      );
                      menuFormRef.current?.setFieldsValue({ name: defaultLabel });
                    }}
                  >
                    {t('common.reset')}
                  </Button>
                </Tooltip>
              ) : undefined
            }
        >
             <ProFormText
               name="name"
               label={t('pages.system.menus.menuName')}
               rules={[{ required: true, message: t('pages.system.menus.menuNameRequired') }]}
               placeholder={t('pages.system.menus.menuNamePlaceholder')}
               tooltip={
                 editingMenuMeta.isAppRoot
                   ? t('pages.system.menus.appRootNameHint')
                   : editingMenuMeta.useDisplayOverride
                     ? t('pages.system.menus.menuNameDisplayHint')
                     : undefined
               }
               fieldProps={{ maxLength: 100 }}
               colProps={{ span: 12 }}
             />
             <ProFormText name="path" label={t('pages.system.menus.path')} placeholder={t('pages.system.menus.pathPlaceholder')} colProps={{ span: 12 }} />
             <Col span={12}>
               <ProFormItem name="icon" label={t('pages.system.menus.icon')}>
                 <MenuIconPicker
                   placeholder={t('pages.system.menus.iconPickerPlaceholder')}
                   searchPlaceholder={t('pages.system.menus.iconSearchPlaceholder')}
                   clearText={t('common.clear')}
                   emptyText={t('pages.system.menus.iconSearchEmpty')}
                 />
               </ProFormItem>
             </Col>
             <ProFormText name="component" label={t('pages.system.menus.componentPath')} placeholder={t('pages.system.menus.componentPathPlaceholder')} colProps={{ span: 12 }} />
             <ProFormTreeSelect
                name="parent_uuid"
                label={t('pages.system.menus.parentMenu')}
                placeholder={t('pages.system.menus.parentMenuPlaceholder')}
                disabled={isEdit && editingMenuMeta.isAppRoot}
                tooltip={
                  isEdit && editingMenuMeta.isAppRoot
                    ? t('pages.system.menus.parentMenuAppRootLockedHint')
                    : isEdit && editingMenuMeta.isManifestMenu
                      ? t('pages.system.menus.parentMenuManifestOverrideHint')
                      : undefined
                }
                fieldProps={{
                    treeData: parentMenuTreeSelectData,
                    fieldNames: { label: 'name', value: 'uuid', children: 'children' },
                    showSearch: true,
                    allowClear: !(isEdit && editingMenuMeta.isAppRoot),
                    treeDefaultExpandAll: true,
                    variant: 'outlined',
                }}
                colProps={{ span: 24 }}
             />
             <ProFormSelect
                name="application_uuid"
                label={t('pages.system.menus.relatedApp')}
                options={applications}
                placeholder={t('pages.system.menus.relatedAppPlaceholder')}
                disabled
                tooltip={t('pages.system.menus.relatedAppInheritedHint')}
                fieldProps={{ variant: 'outlined' }}
                colProps={{ span: 12 }}
             />
             <ProFormText
               name="permission_code"
               label={t('pages.system.menus.permissionCode')}
               dependencies={['is_external', 'path']}
               rules={[
                 ({ getFieldValue }) => ({
                   validator: async (_, value) => {
                     if (getFieldValue('is_external')) return;
                     const path = trimField(getFieldValue('path'));
                     if (path && !trimField(value)) {
                       throw new Error(t('pages.system.menus.permissionCodeRequired'));
                     }
                   },
                 }),
               ]}
               colProps={{ span: 12 }}
             />
             <ProFormText
               name="sort_order"
               label={t('pages.system.menus.sort')}
               tooltip={
                 editingMenuMeta.isAppRoot
                   ? t('pages.system.menus.appRootSortHint')
                   : editingMenuMeta.isManifestMenu
                     ? t('pages.system.menus.sortOrderManifestHint')
                     : t('pages.system.menus.sortOrderAppMenuHint')
               }
               fieldProps={{ type: 'number' }}
               disabled={isEdit && editingMenuMeta.isManifestMenu}
               colProps={{ span: 12 }}
             />
             <ProFormSwitch name="is_active" label={t('common.enabled')} colProps={{ span: 12 }} />
             <ProFormSwitch name="is_external" label={t('pages.system.menus.externalLink')} colProps={{ span: 12 }} />
             <ProFormText
               name="external_url"
               label={t('pages.system.menus.externalUrl')}
               dependencies={['is_external']}
               rules={[
                 ({ getFieldValue }) => ({
                   validator: async (_, value) => {
                     if (!getFieldValue('is_external')) return;
                     if (!trimField(value)) {
                       throw new Error(t('pages.system.menus.externalUrlRequired'));
                     }
                   },
                 }),
               ]}
               colProps={{ span: 12 }}
             />
        </FormModalTemplate>

        <SystemMasterDetailDrawer
            title={t('pages.system.menus.detailTitle')}
            open={drawerVisible}
            onClose={() => {
              setDrawerVisible(false);
              setDetailData(null);
              setDetailError(null);
            }}
            detail={detailData}
            detailColumns={menuDetailDescColumns}
            loading={detailLoading}
            error={detailError}
            onRetry={() => {
              const uuid = detailRetryUuidRef.current;
              if (uuid) void loadDetail(uuid);
            }}
        />

        <Modal
          title={t('pages.system.menus.customLayoutTitle')}
          open={customLayoutModalOpen}
          onCancel={() => setCustomLayoutModalOpen(false)}
          onOk={() => void handleSaveCustomLayout()}
          width={1200}
          confirmLoading={customLayoutSaving}
          destroyOnHidden
        >
          <Spin spinning={customLayoutLoading}>
            <CustomMenuLayoutEditor
              sourceTree={customLayoutSourceTree}
              state={customLayoutEditorState}
              activeGroupId={customLayoutActiveGroupId}
              menuSearch={customLayoutMenuSearch}
              onStateChange={(patch) => setCustomLayoutEditorState((prev) => ({ ...prev, ...patch }))}
              onActiveGroupIdChange={setCustomLayoutActiveGroupId}
              onMenuSearchChange={setCustomLayoutMenuSearch}
            />
          </Spin>
        </Modal>

    </ListPageTemplate>
  );
};

export default MenuListPage;
