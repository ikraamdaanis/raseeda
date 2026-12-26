import { defineConfig, devices } from "@playwright/test";

// E2E suite lives in ./e2e and uses *.spec.ts so it never collides with the
// Vitest suite (which owns **/*.test.ts). testMatch is pinned to *.spec.ts for
// the same reason: Playwright's default testMatch would otherwise sweep up the
// Vitest files.
// Another checkout's dev server may already hold the default port; E2E_PORT
// runs this one's on its own.
const port = Number(process.env.E2E_PORT ?? 3000);
const isCi = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  // These need the built site, which is what CI serves. Locally,
  // playwright.production.config.ts builds it and runs them.
  testIgnore: isCi ? undefined : "production/**",
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  workers: isCi ? 2 : undefined,
  reporter: isCi ? [["html"], ["github"], ["list"]] : [["list"]],
  use: {
    baseURL: `http://localhost:${port}`,
    // The built site's service worker would answer from its cache what a test
    // holds back or fails. The offline tests turn it on.
    serviceWorkers: "block",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] }
    },
    // Safari is where storage is most fragile (it clears storage after a week
    // unused, and writes during page exit are least reliable), so autosave,
    // multi-tab and undo also run in WebKit.
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      testMatch: ["autosave.spec.ts", "multitab.spec.ts", "undo.spec.ts"]
    }
  ],
  webServer: {
    // The built site loads in half the time the dev server's modules take.
    command: isCi
      ? `bun run build && bun run serve --port ${port} --strictPort`
      : `bun run dev --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !isCi,
    timeout: 120_000
  }
});
