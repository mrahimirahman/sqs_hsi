import { test, expect } from '@playwright/test';

/** Screenshot of the queue settings screen as ADMIN (REQ-38); not part of the main walking-skeleton report. */
const FRONT = (process.env.QMS_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');

test('settings screen renders the seeded series', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // the apps read localStorage['hqs.lang'] at startup; store EN so the screenshot shows the English UI
  await page.addInitScript(() => {
    try {
      localStorage.setItem('hqs.lang', 'en');
    } catch {
      // storage unavailable: the app falls back to BM
    }
  });
  await page.goto(`${FRONT}/staff/login`);
  await page.getByLabel('Username').fill('admin1');
  await page.getByLabel('ADMIN', { exact: true }).check();
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  // the first login after a fresh stack start can take a while (JIT warm-up)
  await expect(page.getByTestId('identity')).toContainText('admin1', { timeout: 30000 });
  await page.goto(`${FRONT}/staff/settings`);
  await expect(page.getByRole('tab', { name: 'Series', exact: true })).toBeVisible();
  await expect.poll(() => page.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)), { timeout: 15000 })
    .toContain('Pangkal 3');
  await page.screenshot({ path: 'test-results/settings-series.png', fullPage: true });
});
