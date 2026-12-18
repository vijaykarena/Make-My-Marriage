import { defineConfig } from "@playwright/test";
const isolated = process.env.WEDDING_TEST_URL;
const baseURL = isolated ?? "http://localhost:3000";
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 90000,
  expect: { timeout: 25000 },
  use: {
    baseURL,
    trace: "off",
    channel: process.env.CHROME_CHANNEL,
    extraHTTPHeaders: isolated
      ? { "x-test-client-ip": "192.0.2.1" }
      : undefined,
  },
  webServer: isolated
    ? undefined
    : {
        command: "npm run dev -- --hostname localhost --port 3000",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120000,
      },
});
