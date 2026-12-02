/**
 * 当前可见菜单：列表 →（若有）新建 →（若有）首行详情/查看。
 * 依赖 e2e/routes.json + e2e/.auth/state-tenant2.json（由浏览器会话导出）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, Page } from '@playwright/test';

const ROUTES_PATH = path.join(__dirname, 'routes.json');

interface PageIssues {
  pageErrors: string[];
  serverErrors: string[];
  consoleErrors: string[];
}

function watchPage(page: Page): PageIssues {
  const issues: PageIssues = { pageErrors: [], serverErrors: [], consoleErrors: [] };
  page.on('pageerror', (err) => {
    issues.pageErrors.push(String(err?.message || err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const t = msg.text();
      if (!/favicon|ResizeObserver|websocket/i.test(t)) {
        issues.consoleErrors.push(t.slice(0, 500));
      }
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 500 && res.url().includes('/api/')) {
      issues.serverErrors.push(
        `${res.status()} ${res.request().method()} ${res.url().slice(0, 200)}`,
      );
    }
    const u = res.url();
    if (
      res.status() >= 400 &&
      /\.(tsx|jsx|ts|js)(\?|$)/.test(u) &&
      !u.includes('node_modules')
    ) {
      issues.pageErrors.push(`chunk ${res.status()} ${u.slice(0, 300)}`);
    }
  });
  return issues;
}

function flushIssues(
  route: string,
  phase: string,
  issues: PageIssues,
  bag: Failure[],
) {
  const push = (kind: string, msgs: string[]) => {
    if (msgs.length) {
      bag.push({ route, phase, kind, messages: [...new Set(msgs)] });
    }
  };
  push('pageerror', issues.pageErrors);
  push('console', issues.consoleErrors);
  push('api5xx', issues.serverErrors);
  issues.pageErrors.length = 0;
  issues.consoleErrors.length = 0;
  issues.serverErrors.length = 0;
}

interface Failure {
  route: string;
  phase: string;
  kind: string;
  messages: string[];
}

async function waitListSettled(page: Page, route: string, fast = false) {
  const isDashboard = /\/dashboard\/?$/.test(route);
  const layoutTimeout = isDashboard ? 90_000 : fast ? 35_000 : 60_000;
  try {
    await page.waitForSelector('.ant-layout', { timeout: layoutTimeout });
  } catch {
    await page.waitForSelector(
      '.ant-pro-page-container, .uni-table, .module-action-masonry, .module-center-layout',
      { timeout: layoutTimeout },
    );
  }
  await page
    .waitForLoadState('networkidle', { timeout: fast ? 8_000 : 25_000 })
    .catch(() => undefined);
  const errBoundary = page.locator('text=页面出现错误');
  await expect(errBoundary).toHaveCount(0, { timeout: 3_000 }).catch(() => undefined);
}

test.describe('可见菜单全量探测（列表 / 新建 / 详情）', () => {
  test('遍历叶子路由', async ({ page }) => {
    test.setTimeout(3 * 60 * 60 * 1000);

    if (!fs.existsSync(ROUTES_PATH)) {
      throw new Error('缺少 e2e/routes.json，请先用当前会话 token 拉取 navigation-tree');
    }
    const routes: string[] = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf-8'));
    const failures: Failure[] = [];
    const summary = {
      total: routes.length,
      listOk: 0,
      createTried: 0,
      createFail: 0,
      detailTried: 0,
      detailFail: 0,
    };

    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      const issues = watchPage(page);
      // eslint-disable-next-line no-console
      console.log(`[${i + 1}/${routes.length}] ${route}`);

      try {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await waitListSettled(page, route, true);
      } catch (e) {
        failures.push({
          route,
          phase: 'list',
          kind: 'timeout',
          messages: [String(e)],
        });
        continue;
      }

      if (new URL(page.url()).pathname === '/login') {
        failures.push({
          route,
          phase: 'list',
          kind: 'auth',
          messages: ['被重定向到 /login'],
        });
        continue;
      }

      flushIssues(route, 'list', issues, failures);
      if (!failures.some((f) => f.route === route && f.phase === 'list')) {
        summary.listOk += 1;
      }

      if ((i + 1) % 20 === 0) {
        const reportPath = path.join(__dirname, 'output', 'menu-probe-failures.json');
        fs.mkdirSync(path.dirname(reportPath), { recursive: true });
        fs.writeFileSync(
          reportPath,
          JSON.stringify({ summary: { ...summary, index: i + 1 }, failures }, null, 2),
          'utf-8',
        );
      }

      const createBtn = page.getByRole('button', { name: /^新建/ }).first();
      if (await createBtn.isVisible().catch(() => false)) {
        summary.createTried += 1;
        try {
          await createBtn.click({ timeout: 8_000 });
          await page.waitForLoadState('domcontentloaded').catch(() => undefined);
          await waitListSettled(page, route, true);
          flushIssues(route, 'create', issues, failures);
          if (failures.some((f) => f.route === route && f.phase === 'create')) {
            summary.createFail += 1;
          }
        } catch (e) {
          failures.push({
            route,
            phase: 'create',
            kind: 'click',
            messages: [String(e)],
          });
          summary.createFail += 1;
        }
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await waitListSettled(page, route, true);
      }

      const detailLink = page
        .locator(
          '.ant-table-tbody tr:first-child a, .ant-table-tbody tr:first-child button:has-text("查看"), .ant-table-tbody tr:first-child button:has-text("详情")',
        )
        .first();
      if (await detailLink.isVisible().catch(() => false)) {
        summary.detailTried += 1;
        try {
          await detailLink.click({ timeout: 8_000 });
          await waitListSettled(page, route, true);
          flushIssues(route, 'detail', issues, failures);
          if (failures.some((f) => f.route === route && f.phase === 'detail')) {
            summary.detailFail += 1;
          }
          await page.keyboard.press('Escape').catch(() => undefined);
        } catch (e) {
          failures.push({
            route,
            phase: 'detail',
            kind: 'click',
            messages: [String(e)],
          });
          summary.detailFail += 1;
        }
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await waitListSettled(page, route, true);
      }
    }

    const reportPath = path.join(__dirname, 'output', 'menu-probe-failures.json');
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ summary, failures }, null, 2),
      'utf-8',
    );
    // eslint-disable-next-line no-console
    console.log('SUMMARY', JSON.stringify(summary));
    // eslint-disable-next-line no-console
    console.log('Failures written:', reportPath, 'count', failures.length);

    const fatals = failures.filter(
      (f) => f.kind === 'pageerror' || f.kind === 'auth' || f.kind === 'api5xx',
    );
    expect.soft(fatals.length, `致命错误 ${fatals.length} 条，见 ${reportPath}`).toBe(0);
  });
});