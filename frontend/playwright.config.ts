import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * Browser end-to-end tests against an isolated local stack:
 *   - FastAPI on :8001 against the hamz_test database (never hamz_local),
 *   - Next.js production build on :3101 (never the developer's :3000 server).
 * Synthetic data only; see e2e/README.md.
 */
const FRONTEND_PORT = 3101;
const BACKEND_PORT = 8001;
const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const TEST_DB = process.env.E2E_DATABASE_NAME ?? "hamz_test";

if (!TEST_DB.endsWith("_test")) {
  throw new Error(`E2E tests must target a *_test database, got ${TEST_DB}`);
}

export const E2E_ENV = {
  frontendUrl: FRONTEND_URL,
  backendUrl: BACKEND_URL,
  databaseUrl: `postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/${TEST_DB}`,
  migrationUrl: `postgresql+psycopg://hamz_migration:hamz_migration_local_only@localhost:5432/${TEST_DB}`,
  backendDir: path.resolve(__dirname, "../backend"),
};

// Optional: a folder with extra shared libraries for the browser, for machines where the
// system packages Chromium needs are missing and cannot be installed (see e2e/README.md).
const browserLibDir = process.env.E2E_BROWSER_LIB_DIR;
const launchEnv = browserLibDir
  ? {
      ...process.env,
      LD_LIBRARY_PATH: [browserLibDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":"),
    }
  : undefined;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  outputDir: "./test-results/e2e",
  use: {
    baseURL: FRONTEND_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    timezoneId: "Asia/Karachi",
    launchOptions: launchEnv ? { env: launchEnv as Record<string, string> } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      name: "backend",
      command: `"${E2E_ENV.backendDir}/.venv/bin/python" -m uvicorn app.main:app --host 127.0.0.1 --port ${BACKEND_PORT}`,
      cwd: E2E_ENV.backendDir,
      url: `${BACKEND_URL}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ENVIRONMENT: "local",
        DATABASE_URL: E2E_ENV.databaseUrl,
        ALLOWED_ORIGINS: JSON.stringify([FRONTEND_URL]),
        PUBLIC_BASE_URL: FRONTEND_URL,
        LOG_LEVEL: "WARNING",
        // HM-031: scripted browsers fill forms in well under the human minimum, and repeated
        // runs share one client IP. Limits and timing are covered by backend pytest suites.
        RATE_LIMIT_ENABLED: "false",
        BOT_MIN_FORM_FILL_SECONDS: "0",
      },
    },
    {
      name: "frontend",
      command: "node e2e/start-frontend.mjs",
      url: `${FRONTEND_URL}/`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        E2E_PORT: String(FRONTEND_PORT),
        INTERNAL_API_BASE_URL: BACKEND_URL,
        BFF_ALLOWED_ORIGINS: FRONTEND_URL,
      },
    },
  ],
});
