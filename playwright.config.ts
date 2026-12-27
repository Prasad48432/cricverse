import { defineConfig, devices } from "@playwright/test";

const port = process.env.CRICVERSE_TEST_WEB_PORT ?? "8081";
const api = process.env.CRICVERSE_TEST_API_URL;
const url = "http://localhost:" + port;
export default defineConfig({
  testDir: "./tests/web",
  use: { baseURL: url, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-web", use: { ...devices["Pixel 7"], defaultBrowserType: "chromium" } },
  ],
  webServer: {
    command: "npm run web -w @cricverse/mobile -- --port " + port,
    url,
    reuseExistingServer: !process.env.CI,
    env: { CI: "1", ...(api ? { EXPO_PUBLIC_API_URL: api } : {}) },
    timeout: 120_000,
  },
});
