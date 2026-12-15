import { defineConfig } from '@playwright/test';

/**
 * 采购财务 API 链：不走 globalSetup（租户由 E2E_TENANT_ID 等环境变量指定，如无锡卓越）。
 */
export default defineConfig({
  testDir: './',
  testMatch: '**/kz-purchase-finance-chain.spec.ts',
  outputDir: './output/finance-chain-results',
  timeout: 300_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_FRONTEND_URL || 'http://127.0.0.1:8100',
  },
});
