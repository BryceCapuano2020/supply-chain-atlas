import { defineConfig, devices } from '@playwright/test';

// The suite never builds the main site. `make e2e` builds first, and CI serves the dist it downloads.
// The sub-path project builds its own copy with SCV_BASE, so the base path is tested as deployed.
// E2E_PORT and E2E_BASE_URL let the main run point elsewhere.
const port = Number(process.env.E2E_PORT ?? 4173);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}/`;
const SUB_PATH = '/atlas-test/';
const SUB_PATH_PORT = 4174;
const SUB_PATH_URL = `http://localhost:${SUB_PATH_PORT}${SUB_PATH}`;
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
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `SCV_BASE=${SUB_PATH} npx --no-install vite build --outDir dist/subpath --emptyOutDir && SCV_BASE=${SUB_PATH} npx --no-install vite preview --outDir dist/subpath --port ${SUB_PATH_PORT} --strictPort`,
      url: SUB_PATH_URL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
