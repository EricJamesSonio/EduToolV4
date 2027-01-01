import { defineConfig } from "@playwright/test";
import path from "path";

const runDir = process.env.E2E_RUN_DIR ?? path.join(__dirname, "e2e-ui/.data/manual");

export default defineConfig({
  testDir: "./e2e-ui",
  testMatch: "**/*.e2e.ts",
  outputDir: path.join(runDir, "artifacts"),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["./e2e-ui/reporter.ts"]],
  use: {
    baseURL: "http://localhost:3000",
    headless: false,
    viewport: null,
    launchOptions: { args: ["--start-fullscreen"] },
    actionTimeout: 20_000,
    video: "on",
    screenshot: "on",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npm run start:dev",
      url: "http://localhost:5000/check",
      reuseExistingServer: true,
      timeout: 120_000,
      cwd: "../backend",
      env: { PORT: "5000" },
    },
    {
      command: "npm run dev",
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});