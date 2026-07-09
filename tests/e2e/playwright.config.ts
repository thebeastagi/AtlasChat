import { defineConfig, devices } from "@playwright/test";

/**
 * AtlasChat e2e — targets the LIVE deployment by default.
 *
 *   BASE_URL   the site under test (default https://chat.thebeastagi.com)
 *
 * Run everything:            npm test
 * Single browser:            npm run test:chromium
 * Against local wrangler dev: BASE_URL=http://localhost:8787 npm test
 *
 * Browser binaries are shared (PLAYWRIGHT_BROWSERS_PATH=/ms-playwright in CI/container).
 */
const BASE_URL = process.env.BASE_URL || "https://chat.thebeastagi.com";

export default defineConfig({
  testDir: "./specs",
  fullyParallel: false, // rate-limit + shared A100 backend — keep serial & gentle
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000, // 32B reasoning answers can take ~15-25s to stream fully
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    ["json", { outputFile: "results.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 5"] } },
  ],
});
