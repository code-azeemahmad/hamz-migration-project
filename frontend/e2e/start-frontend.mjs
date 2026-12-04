// Builds and serves the Next.js app for the E2E suite on a dedicated port.
// `next build` rewrites next-env.d.ts; it is restored so the working tree stays clean.
// Set E2E_SKIP_BUILD=1 to reuse an existing production build.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";

const port = process.env.E2E_PORT ?? "3101";
const envFile = "next-env.d.ts";
const original = existsSync(envFile) ? readFileSync(envFile) : null;

if (process.env.E2E_SKIP_BUILD !== "1") {
  const backup = `${envFile}.e2e-backup`;
  if (original) copyFileSync(envFile, backup);
  const build = spawnSync("npx", ["next", "build"], { stdio: "inherit" });
  if (original) copyFileSync(backup, envFile);
  spawnSync("rm", ["-f", backup]);
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const server = spawn("npx", ["next", "start", "--port", port], { stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.kill(sig));
server.on("exit", (code) => process.exit(code ?? 0));
