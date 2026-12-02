import { defineConfig } from '@playwright/test';

/** 复用已登录会话探测菜单，不跑 global-setup（避免 E2E 默认租户登录失败）。 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/output/test-results',
  timeout: 3 * 60 * 60 * 1000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'e2e/output/menu-probe-results.json' }],
  ],
  use: {
    baseURL: 'http://localhost:8100',
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
    viewport: { width: 1600, height: 900 },
    locale: 'zh-CN',
    storageState: './e2e/.auth/state-tenant2.json',
  },
});