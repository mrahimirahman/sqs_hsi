import { defineConfig } from '@playwright/test';

/**
 * End-to-end run of the walking skeleton against a running stack (docs/plan/01 §6).
 * Targets are the Compose stack by default; override with QMS_FRONTEND_URL, QMS_CORE_URL,
 * QMS_ADAPTER_URL and QMS_GRAFANA_URL. One worker, one long test: the steps depend on each other.
 */
export default defineConfig({
  testDir: './tests',
  timeout: 15 * 60 * 1000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'test-results/html' }]],
  outputDir: 'test-results/artifacts',
  use: {
    // the apps register a service worker in production builds; route interception in these tests must see every request
    serviceWorkers: 'block',
    headless: true,
    locale: 'ms-MY',
    timezoneId: 'Asia/Kuala_Lumpur',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
