/**
 * Private Supabase stack per agent, so `db reset` never breaks the shared stack (443xx).
 *
 *   bun run stack -- <start|reset|test|lint|env|stop> --name <name> [--prefix 446]
 *
 * - start: copies supabase/ to .stacks/<name>/supabase (git-ignored), rewrites project_id to
 *   huma-<name>, every 443xx port to <prefix>xx and inspector_port, then `supabase start`.
 * - reset: copies migrations/ and tests/ again, then `db reset`.
 * - test / lint: `test db` / `db lint --schema public,private`.
 * - env: prints `export SUPABASE_URL=...` and both keys of the stack (eval it in bash).
 * - stop: `supabase stop --no-backup`.
 *
 * The default prefix is derived from the name so two agents do not collide. Never touches
 * .dev.vars.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

export const SHARED_PREFIX = "443";
/** Prefixes handed out by name: 444..459 (443 is the shared stack). */
const PREFIX_MIN = 444;
const PREFIX_COUNT = 16;
const COMMANDS = ["start", "reset", "test", "lint", "env", "stop"] as const;
type Command = (typeof COMMANDS)[number];

export function isValidStackName(name: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && name.length <= 40;
}

/** Deterministic prefix for a name (FNV-1a), never the shared 443. */
export function defaultPrefix(name: string): string {
  let h = 0x811c9dc5;
  for (const ch of name) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return String(PREFIX_MIN + (h % PREFIX_COUNT));
}

export function isValidPrefix(prefix: string): boolean {
  return /^\d{3}$/.test(prefix) && prefix !== SHARED_PREFIX && +prefix >= 100 && +prefix <= 654;
}

/** Rewrites project_id, every 443xx port and inspector_port of config.jsonc. */
export function rewriteConfig(config: string, name: string, prefix: string): string {
  return config
    .replace(/("project_id"\s*:\s*)"[^"]*"/, `$1"huma-${name}"`)
    .replace(/("inspector_port"\s*:\s*)\d+/, `$1${prefix}83`)
    .replace(new RegExp(`\\b${SHARED_PREFIX}(\\d{2})\\b`, "g"), `${prefix}$1`);
}

/** Every port of a rewritten config (to check they are free before starting). */
export function configPorts(config: string): number[] {
  const ports = new Set<number>();
  for (const m of config.matchAll(/^\s*"(?:port|shadow_port|inspector_port)"\s*:\s*(\d+)/gm)) {
    ports.add(Number(m[1]));
  }
  return [...ports].sort((a, b) => a - b);
}

/** Maps `supabase status -o env` output to shell exports (local values only). */
export function statusToExports(statusEnv: string): string[] {
  const map: Record<string, string> = {
    API_URL: "SUPABASE_URL",
    PUBLISHABLE_KEY: "SUPABASE_PUBLISHABLE_KEY",
    SECRET_KEY: "SUPABASE_SECRET_KEY",
  };
  const out: string[] = [];
  for (const line of statusEnv.split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (m && map[m[1]]) out.push(`export ${map[m[1]]}=${m[2]}`);
  }
  return out;
}

/** Something already answers on the port (Docker on 0.0.0.0 does not block a listen on Windows). */
function portAnswers(port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect({ port, host: "127.0.0.1" });
    socket.setTimeout(500);
    socket.once("connect", () => (socket.destroy(), done(true)));
    socket.once("timeout", () => (socket.destroy(), done(false)));
    socket.once("error", () => done(false));
  });
}

/** The port can be bound (fails when in use or reserved by Windows). */
function portBindable(port: number): Promise<boolean> {
  return new Promise((done) => {
    const srv = createServer();
    srv.once("error", () => done(false));
    srv.listen(port, "127.0.0.1", () => srv.close(() => done(true)));
  });
}

async function portFree(port: number): Promise<boolean> {
  return !(await portAnswers(port)) && (await portBindable(port));
}

function die(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function supabase(workdir: string, args: string[], capture = false): string {
  const r = spawnSync("bunx", ["supabase", ...args, "--workdir", workdir], {
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (r.status !== 0) die(`supabase ${args.join(" ")} failed (exit ${r.status ?? "signal"})`);
  return capture ? (r.stdout ?? "") : "";
}

function copyDbFiles(src: string, dest: string) {
  for (const dir of ["migrations", "tests"]) {
    rmSync(join(dest, dir), { recursive: true, force: true });
    if (existsSync(join(src, dir))) cpSync(join(src, dir), join(dest, dir), { recursive: true });
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { name: { type: "string" }, prefix: { type: "string" } },
  });
  const command = positionals[0] as Command | undefined;
  const name = values.name?.trim().toLowerCase() ?? "";
  if (!command || !COMMANDS.includes(command) || !name) {
    die(`usage: bun run stack -- <${COMMANDS.join("|")}> --name <name> [--prefix 446]`);
  }
  if (!isValidStackName(name)) die("name must be lower-case words joined by - (max 40 chars)");
  const prefix = values.prefix ?? defaultPrefix(name);
  if (!isValidPrefix(prefix)) die(`invalid --prefix ${prefix} (3 digits, not ${SHARED_PREFIX})`);

  const source = resolve("supabase");
  const workdir = resolve(".stacks", name);
  const target = join(workdir, "supabase");
  if (command !== "start" && !existsSync(target)) {
    die(`stack "${name}" does not exist; run: bun run stack -- start --name ${name}`);
  }

  switch (command) {
    case "start": {
      const config = rewriteConfig(
        readFileSync(join(source, "config.jsonc"), "utf8"),
        name,
        prefix,
      );
      const busy: number[] = [];
      for (const port of configPorts(config)) if (!(await portFree(port))) busy.push(port);
      if (busy.length) {
        die(
          `port(s) ${busy.join(", ")} already in use (stack running, or reserved by Windows: ` +
            "`netsh int ipv4 show excludedportrange tcp`). Stop it or pass another --prefix",
        );
      }
      rmSync(target, { recursive: true, force: true });
      cpSync(source, target, { recursive: true });
      writeFileSync(join(target, "config.jsonc"), config);
      console.log(`stack ${name}: project huma-${name}, ports ${prefix}xx, workdir ${workdir}`);
      supabase(workdir, ["start"]);
      break;
    }
    case "reset":
      copyDbFiles(source, target);
      supabase(workdir, ["db", "reset"]);
      break;
    case "test":
      copyDbFiles(source, target);
      supabase(workdir, ["test", "db"]);
      break;
    case "lint":
      copyDbFiles(source, target);
      supabase(workdir, ["db", "lint", "--schema", "public,private"]);
      break;
    case "env":
      for (const line of statusToExports(supabase(workdir, ["status", "-o", "env"], true))) {
        console.log(line);
      }
      break;
    case "stop":
      supabase(workdir, ["stop", "--no-backup"]);
      break;
  }
}

if (import.meta.main) {
  main().catch((e: unknown) => die(e instanceof Error ? e.message : String(e)));
}
