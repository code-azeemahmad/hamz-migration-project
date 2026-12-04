import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Integration suites that seed data with backend/.venv/bin/python and call a live
// FastAPI backend on :8000. They are opt-in so that `npm test` (and CI, which has no
// backend) runs only self-contained tests. Run them with `npm run test:integration`
// after starting the local backend (see docs/12-testing-strategy.md).
const BACKEND_INTEGRATION_TESTS = [
  "tests/bff-auth-integration.test.ts",
  "tests/bff-cases-integration.test.ts",
  "tests/bff-documents-integration.test.ts",
  "tests/bff-appointments-integration.test.ts",
  "tests/bff-notifications.test.ts",
];
const runBackendIntegration = process.env.HAMZ_BFF_INTEGRATION === "1";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    // Browser end-to-end specs run under Playwright (npm run test:e2e), not Vitest.
    exclude: [
      "**/node_modules/**",
      "e2e/**",
      ...(runBackendIntegration ? [] : BACKEND_INTEGRATION_TESTS),
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
