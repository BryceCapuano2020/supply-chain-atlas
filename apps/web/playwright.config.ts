import { defineConfig, devices } from '@playwright/test';

// The suite never builds the main site. `make e2e` builds first, and CI serves the dist it downloads.
// The sub-path project builds its own copy with SCV_BASE, after syncing the product data the way the
// Pages build does, so the base path is tested as deployed, and nothing has to be synced beforehand.
// E2E_PORT, E2E_SUB_PATH_PORT and E2E_BASE_URL let a run use other ports. A server that is already
// listening is reused outside CI only, so CI always starts its own.
const port = Number(process.env.E2E_PORT ?? 4173);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}/`;
const SUB_PATH = '/atlas-test/';
const subPathPort = Number(process.env.E2E_SUB_PATH_PORT ?? 4174);
const SUB_PATH_URL = `http://localhost:${subPathPort}${SUB_PATH}`;
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: 0,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: ['**/subpath.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'sub-path',
      testMatch: ['**/subpath.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL: SUB_PATH_URL },
    },
  ],
  webServer: [
    {
      command: `npx --no-install vite preview --port ${port} --strictPort`,
      url: baseURL,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: `python3 ../../scripts/sync_products.py --require-products && SCV_BASE=${SUB_PATH} npx --no-install vite build --outDir dist/subpath --emptyOutDir && SCV_BASE=${SUB_PATH} npx --no-install vite preview --outDir dist/subpath --port ${subPathPort} --strictPort`,
      url: SUB_PATH_URL,
      reuseExistingServer: !isCI,
      timeout: 180_000,
    },
  ],
});
