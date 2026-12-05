/**
 * Runs one cron tick by hand (`bun run cron:tick`): in `vite dev` there is no Nitro, so the
 * outbox is not drained by itself (B4 design §7.3). Refuses a non-local SUPABASE_URL
 * without `--remote`. Usage: bun run cron:tick [--env-file <path>] [--remote] [--at <iso>]
 */
import { parseArgs } from "node:util";
import { envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";

const { values } = parseArgs({
  options: {
    ...envFileOption,
    remote: { type: "boolean", default: false },
    at: { type: "string" },
  },
});
loadEnv(values["env-file"]);

const url = process.env.SUPABASE_URL;
if (!url || !process.env.SUPABASE_SECRET_KEY) {
  fail("SUPABASE_URL and SUPABASE_SECRET_KEY are required");
}
const guard = remoteGuardError(url, values.remote, "run the cron against it");
if (guard) fail(guard);
console.log(`target: ${targetHost(url)}`);

const now = values.at ? new Date(values.at) : new Date();
if (Number.isNaN(now.getTime())) fail("--at must be an ISO date");

const { runCronTick } = await import("../src/server/cron/dispatcher");
const report = await runCronTick(now);
process.exit(Object.values(report.jobs).includes("error") ? 1 : 0);
