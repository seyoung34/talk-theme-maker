// Run only against a disposable Supabase project named tt-role-smoke on port 55421.
// Usage: node scripts/run-role-authority-local-smoke.mjs <supabase-executable> <isolated-workdir>
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [cli, workdir] = process.argv.slice(2);
if (!cli || !workdir) throw new Error("Supply the Supabase executable and isolated workdir.");
const config = readFileSync(join(workdir, "supabase", "config.toml"), "utf8");
if (!/^project_id\s*=\s*"tt-role-smoke"\s*$/m.test(config)) throw new Error("Expected disposable tt-role-smoke project.");
const status = JSON.parse(execFileSync(cli, ["status", "-o", "json", "--workdir", workdir], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
if (status.API_URL !== "http://127.0.0.1:55421" || !status.ANON_KEY || !status.SERVICE_ROLE_KEY) throw new Error("Unexpected local stack.");
const env = { ...process.env, ROLE_SMOKE: "1", ROLE_SMOKE_ANON: status.ANON_KEY, ROLE_SMOKE_SERVICE: status.SERVICE_ROLE_KEY };
const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "scripts/role-authority-local.test.ts"], { env, stdio: "inherit" });
process.exitCode = result.status ?? 1;
