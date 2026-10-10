import { defineConfig, devices } from '@playwright/test';

// The suite never builds the main site. `make e2e` builds first, and CI serves the dist it downloads.
// The sub-path project builds its own copy with SCV_BASE, after syncing the product data the way the
// Pages build does, and writes the item pages the way postbuild.js does for Pages, so the base path is
// tested as deployed, and nothing has to be synced beforehand.
// E2E_PORT, E2E_SUB_PATH_PORT and E2E_BASE_URL let a run use other ports. A server that is already
// listening is reused outside CI only, so CI always starts its own.
const port = Number(process.env.E2E_PORT ?? 4173);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}/`;
const SUB_PATH = '/atlas-test/';
const subPathPort = Number(process.env.E2E_SUB_PATH_PORT ?? 4174);
const SUB_PATH_URL = `http://localhost:${subPathPort}${SUB_PATH}`;
const isCI = !!process.env.CI;
// The visual suite runs only when asked (`npm run visual`, `make visual`), so `npm run e2e` never compares
// screenshots. Its baselines are one platform's pixels: see docs/CONTRIBUTING.md.
const VISUAL = process.env.SCV_VISUAL === '1';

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
      testIgnore: ['**/subpath.spec.ts', '**/visual.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL },
    },
    {
      name: 'sub-path',
      // The catalog spec runs here too: its addresses come from the base path, so it checks the sub-path build.
      testMatch: ['**/subpath.spec.ts', '**/catalog.spec.ts'],
      use: { ...devices['Desktop Chrome'], baseURL: SUB_PATH_URL },
    },
    // Pixel comparison. The threshold is small enough to catch a moved line or a changed colour, and large
    // enough to allow the anti-aliasing of one renderer. Run only in the pinned Playwright image.
    ...(VISUAL
      ? [
          {
            name: 'visual',
            testMatch: ['**/visual.spec.ts'],
            expect: {
              toHaveScreenshot: {
                maxDiffPixelRatio: 0.002,
                animations: 'disabled' as const,
                caret: 'hide' as const,
              },
            },
            use: { ...devices['Desktop Chrome'], baseURL },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: `npx --no-install vite preview --port ${port} --strictPort`,
      url: baseURL,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: `python3 ../../scripts/sync_products.py --require-products && SCV_BASE=${SUB_PATH} npx --no-install vite build --outDir dist/subpath --emptyOutDir && SCV_BASE=${SUB_PATH} node scripts/postbuild.js dist/subpath && SCV_BASE=${SUB_PATH} npx --no-install vite preview --outDir dist/subpath --port ${subPathPort} --strictPort`,
      url: SUB_PATH_URL,
      reuseExistingServer: !isCI,
      timeout: 180_000,
    },
  ],
});
