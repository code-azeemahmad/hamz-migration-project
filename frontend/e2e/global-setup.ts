import { execFileSync } from "node:child_process";
import { E2E_ENV } from "../playwright.config";

/**
 * Migrates the *_test database and seeds fresh synthetic users for this run.
 * Credentials are passed to the tests via process.env only (inherited by workers);
 * nothing is written to disk.
 */
export default function globalSetup(): void {
  const python = `${E2E_ENV.backendDir}/.venv/bin/python`;
  const env = {
    ...process.env,
    ENVIRONMENT: "local",
    DATABASE_URL: E2E_ENV.databaseUrl,
    MIGRATION_DATABASE_URL: E2E_ENV.migrationUrl,
  };
  execFileSync(python, ["-m", "alembic", "upgrade", "head"], {
    cwd: E2E_ENV.backendDir,
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const out = execFileSync(python, ["scripts/seed_e2e.py"], {
    cwd: E2E_ENV.backendDir,
    env,
    encoding: "utf8",
  });
  process.env.E2E_FIXTURE = out.trim().split("\n").pop();
}
