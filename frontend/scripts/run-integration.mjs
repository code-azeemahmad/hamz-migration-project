#!/usr/bin/env node
/**
 * Runs the BFF integration suites against a disposable *_test database only.
 *
 * Before this runner, the suites seeded users with backend/.venv python (default
 * DATABASE_URL = hamz_local) and called the developer's backend on :8000 (also
 * hamz_local), which filled the local demo database with test consultants and slots.
 *
 * Now it:
 *   1. migrates the test database (hamz_test unless HAMZ_INTEGRATION_DB names another *_test),
 *   2. starts its own FastAPI on 127.0.0.1:8002 against that database,
 *   3. runs the suites with DATABASE_URL / MIGRATION_DATABASE_URL / INTERNAL_API_BASE_URL
 *      pointing at the test stack (the seed scripts inherit this environment),
 *   4. stops the server and exits with the suites' exit code.
 *
 * Local-only credentials below are the fixed docker-compose development roles,
 * not secrets. Synthetic data only.
 */
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, "..");
const backendDir = path.resolve(frontendDir, "../backend");
const python = path.join(backendDir, ".venv/bin/python");

const DB = process.env.HAMZ_INTEGRATION_DB ?? "hamz_test";
const PORT = Number(process.env.HAMZ_INTEGRATION_PORT ?? 8002);
if (!/^[a-z0-9_]+_test$/.test(DB)) {
  console.error(`Refusing to run integration tests: database ${JSON.stringify(DB)} is not a *_test database.`);
  process.exit(2);
}

const BACKEND_URL = `http://127.0.0.1:${PORT}`;
const testEnv = {
  ...process.env,
  ENVIRONMENT: "local",
  DATABASE_URL: `postgresql+psycopg://hamz_app:hamz_app_local_only@localhost:5432/${DB}`,
  MIGRATION_DATABASE_URL: `postgresql+psycopg://hamz_migration:hamz_migration_local_only@localhost:5432/${DB}`,
};

const SUITES = [
  "tests/bff-auth-integration.test.ts",
  "tests/bff-cases-integration.test.ts",
  "tests/bff-documents-integration.test.ts",
  "tests/bff-appointments-integration.test.ts",
  "tests/bff-notifications.test.ts",
];

function run(cmd, args, options) {
  const res = spawnSync(cmd, args, { stdio: "inherit", ...options });
  if (res.status !== 0) {
    console.error(`${path.basename(cmd)} ${args.join(" ")} failed (exit ${res.status}).`);
    process.exit(res.status ?? 1);
  }
}

async function waitForHealth(server) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`backend exited early (code ${server.exitCode})`);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`backend on ${BACKEND_URL} did not become healthy`);
}

run(python, ["-m", "alembic", "upgrade", "head"], { cwd: backendDir, env: testEnv });

const server = spawn(
  python,
  ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(PORT), "--no-access-log"],
  {
    cwd: backendDir,
    env: {
      ...testEnv,
      ALLOWED_ORIGINS: JSON.stringify(["http://localhost:3000", "http://127.0.0.1:3000"]),
      LOG_LEVEL: "WARNING",
    },
    stdio: ["ignore", "inherit", "inherit"],
  }
);
const stop = () => {
  if (server.exitCode === null) server.kill("SIGTERM");
};
process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

let code = 1;
try {
  await waitForHealth(server);
  console.log(`Integration backend ready on ${BACKEND_URL} (database ${DB}).`);
  const vitest = spawnSync(
    path.join(frontendDir, "node_modules/.bin/vitest"),
    ["run", ...SUITES, ...process.argv.slice(2)],
    {
      cwd: frontendDir,
      stdio: "inherit",
      env: { ...testEnv, HAMZ_BFF_INTEGRATION: "1", INTERNAL_API_BASE_URL: BACKEND_URL },
    }
  );
  code = vitest.status ?? 1;
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
} finally {
  stop();
}
process.exit(code);
