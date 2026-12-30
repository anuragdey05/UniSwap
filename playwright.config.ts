import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:3100";

// Start with `npm run test:e2e`, which prepares the services these tests need.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 4,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: url,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    // Set E2E_CHROMIUM to use a browser that is already installed.
    launchOptions: { executablePath: process.env.E2E_CHROMIUM || undefined },
  },
  webServer: { command: "npx next start -p 3100", url: `${url}/login`, reuseExistingServer: false },
});
