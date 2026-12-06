// Runs DB migrations (idempotent), then the Next.js web server. The pg-boss worker
// runs as its own Railway service (Dockerfile.worker), so this no longer launches it.
// Migrations live here so the deploy self-migrates with no Pre-Deploy Command needed.
import { spawn } from "node:child_process";

function runOnce(name, cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", env: process.env });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`"${name}" exited with code ${code}`))));
  });
}

console.log("[start-web] running migrations…");
try {
  await runOnce("migrate", "npm", ["run", "db:migrate"]);
} catch (err) {
  console.error("[start-web] migration failed — aborting startup:", err.message);
  process.exit(1);
}

// One-time identity heal after the Riot key change: re-resolve accounts the new key
// can't read and move their history + crew links onto the fresh PUUID. Self-skips once
// no account is stale, so it's cheap on every boot. Non-fatal.
console.log("[start-web] PUUID remap (skips if nothing stale)…");
try {
  await runOnce("remap-puuids", "npx", ["tsx", "scripts/remap-puuids.ts"]);
} catch (err) {
  console.warn("[start-web] PUUID remap skipped:", err.message);
}

// One-time carry-score backfill for games stored before the formula existed. It runs
// here (private DB reachable) and self-skips once there's nothing left to score, so it's
// cheap on every boot. Non-fatal — a failure must never keep the site down.
console.log("[start-web] carry backfill (skips if already done)…");
try {
  await runOnce("carry-backfill", "npx", ["tsx", "scripts/backfill-carry.ts"]);
} catch (err) {
  console.warn("[start-web] carry backfill skipped:", err.message);
}

// One-time fill of the Wrapped stats ("?" pings, surrenders) from stored match JSON.
// Records itself and skips on later boots. Non-fatal.
console.log("[start-web] wrapped-stats backfill (skips if already done)…");
try {
  await runOnce("wrapped-stats-backfill", "npx", ["tsx", "scripts/backfill-wrapped-stats.ts"]);
} catch (err) {
  console.warn("[start-web] wrapped-stats backfill skipped:", err.message);
}

console.log("[start-web] starting web server…");
const web = spawn("npm", ["run", "start", "--workspace", "apps/web"], { stdio: "inherit", env: process.env });
web.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => web.kill("SIGINT"));
process.on("SIGTERM", () => web.kill("SIGTERM"));
