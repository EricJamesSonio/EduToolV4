import { defineConfig } from "@playwright/test";
import path from "path";

const runDir = process.env.E2E_RUN_DIR ?? path.join(__dirname, "e2e-ui/.data/manual");

export default defineConfig({
  testDir: "./e2e-ui",
  testMatch: "**/*.e2e.ts",
  outputDir: path.join(runDir, "artifacts"),
  fullyParallel: false,
  workers: 1,
  retries: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["./e2e-ui/reporter.ts"]],
  use: {
    baseURL: "http://localhost:3000",
    headless: false,
    viewport: null,
    launchOptions: { args: ["--start-fullscreen"] },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    video: "on",
    screenshot: "on",
    trace: "retain-on-failure",
  },
});