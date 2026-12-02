import { defineConfig } from "@playwright/test";

/**
 * E2E against the local dev stack (Next on :3000 + the Convex dev deployment).
 * Uses the installed Google Chrome (channel "chrome"), so no browser download is needed.
 * Run `pnpm dev` and `npx convex dev` first, then `pnpm e2e`.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
