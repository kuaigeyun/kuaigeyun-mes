/**
 * 租户管理员：manifest 与库内菜单不一致时，右下角通知征求同意后再同步。
 * 「立即同步」实际执行：扫描应用 + 一键同步菜单。不阻断操作；禁止读路径静默写库。
 */

import React, { useEffect, useRef } from 'react';
import { App, Button, Space } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  getMenuSyncStatus,
  scanApplications,
  syncAllManifestsAndMenus,
  MENU_SYNC_STATUS_QUERY_KEY,
} from '../../services/application';
import { getBootstrapStatus } from '../../services/tenantInit';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useGlobalStore } from '../../stores';
import { NAVIGATION_MENU_TREE_QUERY_KEY } from '../../hooks/useUnifiedMenuData';

const DISMISS_STORAGE_KEY_PREFIX = 'menu-sync-prompt:dismissed';
const SESSION_SHOWN_KEY_PREFIX = 'menu-sync-prompt:session-shown';
const NOTIFICATION_KEY_PREFIX = 'menu-sync-prompt';
/** 抬高于右下角 IterationFloatButton（bottom: 24），避免被盖住 */
const NOTIFICATION_BOTTOM_OFFSET = 88;

function buildDismissStorageKey(tenantId: number, manifestFingerprint: string): string {
  return `${DISMISS_STORAGE_KEY_PREFIX}:${tenantId}:${manifestFingerprint}`;
}

function buildSessionShownKey(tenantId: number, manifestFingerprint: string): string {
  return `${SESSION_SHOWN_KEY_PREFIX}:${tenantId}:${manifestFingerprint}`;
}

function buildNotificationKey(tenantId: number, manifestFingerprint: string): string {
  return `${NOTIFICATION_KEY_PREFIX}-${tenantId}-${manifestFingerprint}`;
}

const MenuSyncPrompt: React.FC = () => {
  const { t } = useTranslation();
  const { message: messageApi, notification } = App.useApp();
  const queryClient = useQueryClient();
  const currentUser = useCurrentUser();
  const tenantId = currentUser?.tenant_id;
  const shownFingerprintRef = useRef<string | null>(null);
  const openKeyRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  /** 同步进行中：effect 不得因 refetch 把通知又拉回 idle */
  const syncingRef = useRef(false);

  const { data: bootstrapStatus } = useQuery({
    queryKey: ['tenantBootstrapStatus'],
    queryFn: getBootstrapStatus,
    enabled: tenantId != null,
    staleTime: 60_000,
  });

  const { data: syncStatus } = useQuery({
    queryKey: [...MENU_SYNC_STATUS_QUERY_KEY, tenantId],
    queryFn: getMenuSyncStatus,
    enabled: tenantId != null && !!currentUser && bootstrapStatus?.pending !== true,
    staleTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const destroyKey = (key: string | null | undefined) => {
      if (!key) {
        return;
      }
      notification.destroy(key);
      if (openKeyRef.current === key) {
        openKeyRef.current = null;
      }
    };

    if (tenantId == null || bootstrapStatus?.pending) {
      destroyKey(openKeyRef.current);
      return;
    }

    const fingerprint = syncStatus?.manifest_fingerprint;
    if (!fingerprint) {
      destroyKey(openKeyRef.current);
      return;
    }

    const notificationKey = buildNotificationKey(tenantId, fingerprint);
    const dismissKey = buildDismissStorageKey(tenantId, fingerprint);
    const dismissed = localStorage.getItem(dismissKey) === '1';

    // 已对齐、或本指纹已「稍后 / 同步成功」：必须关掉（不可被 shownFingerprint 提前 return 跳过）
    if (!syncStatus?.needs_sync || dismissed) {
      destroyKey(notificationKey);
      destroyKey(openKeyRef.current);
      shownFingerprintRef.current = fingerprint;
      return;
    }

    // 正在同步：只保持 busy 通知，禁止 effect 重入再 openIdle
    if (syncingRef.current) {
      return;
    }

    if (shownFingerprintRef.current === fingerprint && openKeyRef.current === notificationKey) {
      return;
    }

    const sessionShownKey = buildSessionShownKey(tenantId, fingerprint);
    if (sessionStorage.getItem(sessionShownKey) === '1') {
      // 本会话已自动弹出过：不再二次打扰；若仍挂着旧实例则保持，由用户点同步/稍后处理
      shownFingerprintRef.current = fingerprint;
      return;
    }

    shownFingerprintRef.current = fingerprint;
    sessionStorage.setItem(sessionShownKey, '1');
    const staleCount = syncStatus.stale_app_count;

    const markDismissedAndClose = () => {
      localStorage.setItem(dismissKey, '1');
      destroyKey(notificationKey);
      destroyKey(openKeyRef.current);
    };

    const openIdle = () => {
      if (localStorage.getItem(dismissKey) === '1') {
        destroyKey(notificationKey);
        return;
      }
      openKeyRef.current = notificationKey;
      notification.open({
        key: notificationKey,
        title: t('components.menuSyncPrompt.title'),
        description: t('components.menuSyncPrompt.description', { count: staleCount }),
        placement: 'bottomRight',
        bottom: NOTIFICATION_BOTTOM_OFFSET,
        duration: 0,
        icon: <SyncOutlined style={{ color: 'var(--ant-color-primary)' }} />,
        actions: (
          <Space>
            <Button
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                markDismissedAndClose();
              }}
            >
              {t('components.menuSyncPrompt.later')}
            </Button>
            <Button
              type="primary"
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                void runSync();
              }}
            >
              {t('components.menuSyncPrompt.action')}
            </Button>
          </Space>
        ),
        onClose: markDismissedAndClose,
      });
    };

    const openBusy = () => {
      openKeyRef.current = notificationKey;
      notification.open({
        key: notificationKey,
        title: t('components.menuSyncPrompt.title'),
        description: t('components.menuSyncPrompt.syncing'),
        placement: 'bottomRight',
        bottom: NOTIFICATION_BOTTOM_OFFSET,
        duration: 0,
        icon: <SyncOutlined spin style={{ color: 'var(--ant-color-primary)' }} />,
        actions: (
          <Button type="primary" size="small" loading disabled>
            {t('components.menuSyncPrompt.action')}
          </Button>
        ),
      });
    };

    const runSync = async () => {
      if (busyRef.current || syncingRef.current) {
        return;
      }
      busyRef.current = true;
      syncingRef.current = true;
      openBusy();
      try {
        await scanApplications();
        const result = await syncAllManifestsAndMenus();
        // 先落关闭标记再 destroy：即使后端仍报 needs_sync，本指纹也不再弹
        markDismissedAndClose();
        messageApi.success(
          result.message
          || t('components.menuSyncPrompt.syncSuccess', {
            count: result.menu_count ?? 0,
          }),
        );
        useGlobalStore.getState().incrementApplicationMenuVersion();
        queryClient.invalidateQueries({ queryKey: [NAVIGATION_MENU_TREE_QUERY_KEY] });
        queryClient.invalidateQueries({ queryKey: [...MENU_SYNC_STATUS_QUERY_KEY] });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error || '');
        messageApi.error(msg || t('components.menuSyncPrompt.syncFailed'));
        // 失败允许重试：未写 dismiss；重新展示 idle
        openIdle();
      } finally {
        busyRef.current = false;
        syncingRef.current = false;
      }
    };

    openIdle();
  }, [
    bootstrapStatus?.pending,
    messageApi,
    notification,
    queryClient,
    syncStatus,
    t,
    tenantId,
  ]);

  return null;
};

export default MenuSyncPrompt;

export function invalidateMenuSyncStatusQuery(queryClient: QueryClient, tenantId?: number | null): void {
  queryClient.invalidateQueries({
    queryKey: tenantId != null ? [...MENU_SYNC_STATUS_QUERY_KEY, tenantId] : MENU_SYNC_STATUS_QUERY_KEY,
  });
}
