// Browser smoke tests (npm run test:ui): Chromium headless shell only, against a production
// build served with fixture data (WAR_ROOM_FIXTURES=1), so no Linear or GitHub token is needed.
// CI builds in its own step first, so there the web server only starts the app.
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const start = `npm run start -- --port ${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.CI ? start : `npm run build && ${start}`,
    url: `http://localhost:${PORT}`,
    env: { WAR_ROOM_FIXTURES: "1" },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
