/**
 * 应用路由组件
 *
 * 负责异步加载业务应用路由，与系统核心路由完全隔离
 * 应用加载失败不会影响系统核心功能的正常使用
 *
 * 性能优化：按需加载
 * - Spin 占位仅在获取应用列表（getInstalledApplicationList）时显示
 * - 各应用插件在用户访问对应路由时才加载（React.lazy），与系统级页面体验一致
 *
 * ⚠️ 注意：BasicLayout 已提升到 MainRoutes 层级，这里不再包裹 BasicLayout
 */

import React, { Component, useEffect, useState, useMemo, useRef, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { Alert, Button, theme } from 'antd';
import { AlertTriangle, CircleX, Lightbulb, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  getInstalledApplicationList,
  installedApplicationsQueryKey,
  scanPlugins,
} from '../services/application';
import { loadPlugin } from '../utils/pluginLoader';
import { getToken, getTenantId } from '../utils/auth';
import { resolvePostLoginHomePath } from '../utils/tenantHomePath';
import type { Application } from '../services/application';
import PageSkeleton from '../components/page-skeleton';
import ProUpgradePrompt from '../components/pro-upgrade-prompt';
import { PAGE_SPACING } from '../components/layout-templates/constants';

/**
 * 财务管理（含往来账款）的页面与接口都已归快制造，代码里一律直接用 /apps/kuaizhizao/finance-management/...；
 * 这条只接旧书签、外部旧链接里的 /apps/kuaicaiwu/finance-management/...。
 */
function KuaicaiwuFinancePathRedirect() {
  const location = useLocation();
  const next =
    location.pathname.replace('/apps/kuaicaiwu/finance-management', '/apps/kuaizhizao/finance-management') +
    location.search;
  return <Navigate to={next} replace state={location.state} />;
}

/**
 * 延迟显示的 Fallback 组件
 * 初始 delayMs 内渲染 null，超时后才显示 Spin，避免快速加载时的闪烁
 */
const DelayedFallback: React.FC<{ delayMs?: number }> = ({ delayMs = 0 }) => {
  const [show, setShow] = useState(delayMs === 0);
  useEffect(() => {
    if (delayMs === 0) return;
    const t = setTimeout(() => setShow(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);
  return show ? <PageSkeleton variant="content" /> : null;
};

type AppNoticePanelVariant = 'error' | 'warning';

function useAppNoticePanelStyle(variant: AppNoticePanelVariant): {
  panel: React.CSSProperties;
  headingColor: string;
} {
  const { token } = theme.useToken();
  const palette =
    variant === 'error'
      ? { bg: token.colorErrorBg, border: token.colorErrorBorder, heading: token.colorError }
      : { bg: token.colorWarningBg, border: token.colorWarningBorder, heading: token.colorWarningText };
  return {
    panel: {
      // 左右留白由 UniTabs `.uni-tabs-content-page-outer` 承担；此处只保留面板内边距，勿再叠 margin 16
      margin: 0,
      padding: PAGE_SPACING.PADDING,
      background: palette.bg,
      border: `1px solid ${palette.border}`,
      boxSizing: 'border-box',
      color: token.colorText,
    },
    headingColor: palette.heading,
  };
}

/** 插件路由组件缺失时的可见占位（禁止 silent `() => null` 造成内容区纯白） */
const MissingAppRoute: React.FC<{ appCode: string; appName: string }> = ({ appCode, appName }) => {
  const { t } = useTranslation();
  const { panel, headingColor } = useAppNoticePanelStyle('error');
  return (
    <div style={panel}>
      <h3 style={{ color: headingColor, display: 'flex', alignItems: 'center', gap: 8 }}>
        <CircleX size={20} strokeWidth={1.75} aria-hidden />
        {t('appRoutes.missingComponent')}
      </h3>
      <p>
        <strong>{t('appRoutes.app')}:</strong> {appName} ({appCode})
      </p>
      <p>{t('appRoutes.missingComponentHint')}</p>
      <Button style={{ marginTop: 10 }} onClick={() => window.location.reload()}>
        {t('appRoutes.reload')}
      </Button>
    </div>
  );
};

/** 为单个应用创建按需加载的懒组件（仅在该路由被访问时才加载 chunk） */
function createLazyApp(app: Application) {
  return React.lazy(() =>
    loadPlugin(app).then((routes) => {
      const component = routes[0]?.component;
      if (!component) {
        console.error(`❌ [AppRoutes] 应用 ${app.code} 未导出可渲染组件`, {
          routeCount: routes.length,
          entry_point: app.entry_point,
          route_path: app.route_path,
        });
        return {
          default: () => <MissingAppRoute appCode={app.code} appName={app.name || app.code} />,
        };
      }
      return { default: component };
    }),
  );
}

/** 应用内崩溃 UI（仅由真正的 React Error Boundary 触发，勿监听 window.error） */
const AppErrorFallback: React.FC<{
  appName: string;
  error: Error | null;
  onReload: () => void;
}> = ({ appName, error, onReload }) => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const { panel, headingColor } = useAppNoticePanelStyle('error');
  return (
    <div style={panel}>
      <h3 style={{ color: headingColor, display: 'flex', alignItems: 'center', gap: 8 }}>
        <CircleX size={20} strokeWidth={1.75} aria-hidden />
        {t('appRoutes.loadError')}
      </h3>
      <p><strong>{t('appRoutes.app')}:</strong> {appName}</p>
      <p><strong>{t('appRoutes.error')}:</strong> {error?.message || t('common.unknownError')}</p>
      <details>
        <summary
          style={{
            cursor: 'pointer',
            color: token.colorLink,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Search size={14} strokeWidth={1.75} aria-hidden />
          {t('appRoutes.viewDetails')}
        </summary>
        <pre
          style={{
            marginTop: '10px',
            whiteSpace: 'pre-wrap',
            fontSize: '12px',
            color: token.colorText,
            background: token.colorFillQuaternary,
            padding: 8,
            borderRadius: token.borderRadius,
          }}
        >
          {error?.stack || 'No stack trace'}
        </pre>
      </details>
      <Button style={{ marginTop: '10px' }} onClick={onReload}>
        {t('appRoutes.reload')}
      </Button>
    </div>
  );
};

type AppErrorBoundaryProps = { children: ReactNode; appName: string };
type AppErrorBoundaryState = { hasError: boolean; error: Error | null };

/** 捕获应用子树渲染错误；不订阅 window.error（资源加载失败常为 error:null，会误杀整应用） */
class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`❌ AppErrorBoundary: 渲染错误 in ${this.props.appName}:`, error, errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <AppErrorFallback
          appName={this.props.appName}
          error={this.state.error}
          onReload={() => window.location.reload()}
        />
      );
    }
    return this.props.children;
  }
}

/** 路径对应应用未启用/未安装（切换组织、深链、浏览器后退常见）：回本组织首页，禁止卡在黄条告警 */
const UnmatchedAppPathFallback: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [homePath, setHomePath] = useState('/');
  const { panel } = useAppNoticePanelStyle('warning');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let target = '/';
      try {
        target = await resolvePostLoginHomePath();
      } catch {
        target = '/';
      }
      if (cancelled) return;
      setHomePath(target);
      const current = location.pathname || '';
      if (target && target !== current) {
        navigate(target, { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname, navigate]);

  return (
    <div style={panel}>
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AlertTriangle size={20} strokeWidth={1.75} aria-hidden />
        {t('appRoutes.unmatchedAppPath')}
      </h3>
      <p>
        {t('appRoutes.currentPath')}: {location.pathname}
      </p>
      <p>{t('appRoutes.unmatchedAppPathHint')}</p>
      <Button
        type="primary"
        style={{ marginTop: 10 }}
        onClick={() => navigate(homePath || '/', { replace: true })}
      >
        {t('appRoutes.backToHome')}
      </Button>
    </div>
  );
};

// 应用加载错误组件
const AppLoadError: React.FC<{ error: Error; onRetry: () => void }> = ({ error, onRetry }) => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '200px',
        boxSizing: 'border-box',
      }}
    >
      <Alert
        title={t('appRoutes.loadFailed')}
        description={
          <div style={{ color: token.colorTextSecondary }}>
            <p style={{ color: token.colorText }}>{t('appRoutes.loadFailedDesc')}</p>
            <p style={{ marginTop: 8, color: token.colorTextSecondary }}>
              {t('appRoutes.errorDetail')}: {error.message}
            </p>
          </div>
        }
        type="warning"
        showIcon
        action={
          <Button size="small" onClick={onRetry}>
            {t('appRoutes.retryLoad')}
          </Button>
        }
      />
    </div>
  );
};

/**
 * 应用路由组件
 *
 * 异步加载业务应用，确保应用层问题不影响系统层
 */
const AppRoutes: React.FC = () => {
  const { t } = useTranslation();
  const [hasScanned, setHasScanned] = useState(false);

  // 缓存每个 app 的 React.lazy 实例，防止 useMemo 重算时重建 lazy 组件导致子树重新挂载
  const lazyAppsCache = useRef<Map<string, React.ComponentType>>(new Map());

  // 检查用户是否已登录（同步读取，首帧即知；不再走 dynamic import 导致多一帧 Loading）
  const token = getToken() ?? null;
  const tenantId = getTenantId()?.toString() ?? null;
  const isAuthenticated = !!(token && tenantId);

  // 切换组织后清空 lazy 缓存并允许重新扫描，避免沿用上一组织已挂载身份
  useEffect(() => {
    lazyAppsCache.current.clear();
    setHasScanned(false);
  }, [tenantId]);

  const installedQuery = useQuery({
    queryKey: installedApplicationsQueryKey(tenantId),
    queryFn: async () => {
      let apps = await getInstalledApplicationList({ is_active: true });
      if (apps.length === 0 && !hasScanned) {
        try {
          await scanPlugins();
          setHasScanned(true);
          apps = await getInstalledApplicationList({ is_active: true });
        } catch (scanError: any) {
          console.error('❌ [AppRoutes] 扫描应用失败:', scanError);
          setHasScanned(true);
        }
      }
      return apps;
    },
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    // 壳层：网络抖动最多再试 1 次；超时/502 由 apiRequest 快速失败后展示重试按钮
    retry: 1,
    retryDelay: 1000,
  });
  const applications = installedQuery.data ?? [];
  const { isLoading: loading, error, refetch } = installedQuery;

  // 同步计算路由节点（useMemo 在渲染阶段执行，applications 可用时路由立即就绪，
  // 彻底消除 useEffect 异步延迟造成的"空路由"竞态窗口，无需任何延迟兜底）
  const appRoutes = useMemo<React.ReactNode[]>(() => {
    if (!applications.length) return [];
    const routes: React.ReactNode[] = [
      <Route
        key="kuaicaiwu-finance-legacy"
        path="kuaicaiwu/finance-management/*"
        element={<KuaicaiwuFinancePathRedirect />}
      />,
    ];
    for (const app of applications) {
      // 缺省时按约定补齐，避免 DB 空 entry_point 导致整应用无路由、菜单点进去内容纯白
      const entryPoint = (app.entry_point || '').trim() || `../apps/${app.code}/index.tsx`;
      const routePath = (app.route_path || '').trim() || `/apps/${app.code}`;
      const appForLoad: Application = { ...app, entry_point: entryPoint, route_path: routePath };
      const relativePath = routePath.startsWith('/apps/')
        ? routePath.replace('/apps/', '')
        : routePath;
      if (!relativePath || relativePath.includes('..')) {
        console.warn(`⚠️ [AppRoutes] 应用 ${app.code} route_path 非法: ${routePath}`);
        continue;
      }
      // 复用已有的 lazy 实例，避免重新创建导致子树重新挂载
      if (!lazyAppsCache.current.has(app.code)) {
        lazyAppsCache.current.set(app.code, createLazyApp(appForLoad));
      }
      const LazyApp = lazyAppsCache.current.get(app.code)!;
      // 仅显式 can_access===false 时锁定；缺省/undefined 不得当成未授权
      const isProLocked = Boolean(app.is_pro) && app.can_access === false;
      routes.push(
        <Route
          key={`app-${app.code}-${relativePath}`}
          path={`${relativePath}/*`}
          element={
            isProLocked ? (
              <ProUpgradePrompt appName={app.name} appCode={app.code} />
            ) : (
              <Suspense fallback={<DelayedFallback />}>
                <AppErrorBoundary appName={app.name}>
                  <LazyApp />
                </AppErrorBoundary>
              </Suspense>
            )
          }
        />
      );
    }
    // 已启用应用列表未包含目标 app（切换组织残留 URL / 深链）：回首页，禁止纯白或长期卡告警
    routes.push(
      <Route
        key="app-unmatched"
        path="*"
        element={<UnmatchedAppPathFallback />}
      />,
    );
    return routes;
  }, [applications, t]);

  // 加载中状态（应用列表加载中）
  if (isAuthenticated && loading) {
    return <DelayedFallback />;
  }

  // 只有从未拿到应用列表时才整页报错。已有列表时，后续刷新超时不得清掉当前页。
  if (error && installedQuery.data == null) {
    return <AppLoadError error={error as Error} onRetry={() => refetch()} />;
  }

  // 如果用户未登录，不渲染任何内容（应用路由应该在登录后才可用）
  if (!isAuthenticated) {
    return null;
  }

  if (appRoutes.length === 0) {
    // 仅在 applications 有数据但路由为空时警告（可能是配置问题）；applications 为空时可能是加载中
    if (applications.length > 0) {
      console.warn('⚠️ [AppRoutes] 没有应用路由，可能应用未加载或配置异常');
    }
    return (
      <div
        style={{
          // 左右留白由 UniTabs page-outer 承担，勿再叠 margin 16
          margin: 0,
          padding: PAGE_SPACING.PADDING,
          background: '#fff3cd',
          border: '1px solid #ffeaa7',
          boxSizing: 'border-box',
        }}
      >
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={20} strokeWidth={1.75} aria-hidden />
          {t('appRoutes.noAppRoutes')}
        </h3>
        <p>{t('appRoutes.currentPath')}: {window.location.pathname}</p>
        <p>{t('appRoutes.loadedRoutesCount')}: {appRoutes.length}</p>
        <p>{t('appRoutes.noAppRoutesHint')}</p>
        <div style={{ marginTop: '16px', padding: '12px', background: '#f0f0f0', borderRadius: '4px' }}>
          <p><strong>{t('appRoutes.troubleshootTitle')}：</strong></p>
          <ol style={{ marginLeft: '20px' }}>
            <li>{t('appRoutes.troubleshoot1')}</li>
            <li>{t('appRoutes.troubleshoot2')}</li>
            <li>{t('appRoutes.troubleshoot3')}</li>
            <li>{t('appRoutes.troubleshoot4')}</li>
            <li>{t('appRoutes.troubleshoot5')}</li>
          </ol>
          <p style={{ marginTop: '12px', color: '#666', fontSize: '12px', display: 'flex', alignItems: 'flex-start', gap: 6 }}>
            <Lightbulb size={14} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
            <span>{t('appRoutes.troubleshootTip')}</span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      {appRoutes}
    </Routes>
  );
};

export default AppRoutes;
