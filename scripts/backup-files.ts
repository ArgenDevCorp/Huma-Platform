/**
 * Storage → R2 file backup by hand (B10 part C, task C4). Same code as the cron job.
 *
 *   bun run admin:backup-files [--env-file <path>] [--remote]            full pass + verification
 *   bun run admin:backup-files -- --restore <object-key> [--out <file>]  restore one file
 *
 * `--restore` reads `org-files/<object-key>` from the backup bucket, checks its stored SHA-256
 * and puts it back into the source bucket (only if the key is missing there), or writes it to
 * `--out`. Refuses a non-local SUPABASE_URL without `--remote`. Never prints keys or contents.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";

const { values } = parseArgs({
  options: {
    ...envFileOption,
    remote: { type: "boolean", default: false },
    restore: { type: "string" },
    out: { type: "string" },
  },
});
loadEnv(values["env-file"]);

const url = process.env.SUPABASE_URL;
if (!url) fail("SUPABASE_URL is required");
const guard = remoteGuardError(url, values.remote, "back up its files");
if (guard) fail(guard);
console.log(`target: ${targetHost(url)}`);

const { readFilesBackupConfig } = await import("../src/server/backup/config");
const { BACKUP_PREFIX, filesBackupDeps, runFilesBackup } =
  await import("../src/server/backup/files-backup");
const { s3Client, sha256Hex } = await import("../src/server/backup/s3");

const cfg = readFilesBackupConfig();
if (!cfg) {
  fail(
    "backup not configured: SUPABASE_S3_ACCESS_KEY_ID, SUPABASE_S3_SECRET_ACCESS_KEY, " +
      "FILES_BACKUP_S3_ENDPOINT, FILES_BACKUP_BUCKET, FILES_BACKUP_ACCESS_KEY_ID and " +
      "FILES_BACKUP_SECRET_ACCESS_KEY are required",
  );
}
console.log(`backup: ${new URL(cfg.backup.endpoint).host} bucket=${cfg.backup.bucket}`);

if (values.restore !== undefined) {
  const key = values.restore.replace(/^\/+/, "");
  if (!key || key.includes("..")) fail("--restore needs an object key like <org>/documents/<id>");
  const backup = s3Client(cfg.backup);
  const source = s3Client(cfg.source);
  const copy = await backup.get(BACKUP_PREFIX + key);
  const digest = await sha256Hex(copy.bytes);
  if (copy.meta.sha256 && copy.meta.sha256 !== digest) fail("sha256 mismatch: copy is corrupt");
  console.log(`copy: ${copy.bytes.byteLength} bytes sha256=${digest}`);
  if (values.out) {
    writeFileSync(values.out, copy.bytes);
    console.log(`written to ${values.out}`);
  } else {
    if (await source.head(key)) fail("the object still exists in the source; use --out");
    await source.put(key, copy.bytes, { contentType: copy.contentType });
    console.log("restored into the source bucket");
  }
  process.exit(0);
}

const started = Date.now();
try {
  const report = await runFilesBackup(filesBackupDeps(cfg), {
    maxFiles: 100_000,
    budgetMs: 3_600_000,
  });
  console.log(`done in ${Date.now() - started} ms: ${JSON.stringify(report)}`);
  process.exit(report.verified ? 0 : 1);
} catch (err) {
  console.error(`error: ${err instanceof Error ? err.message : "backup_failed"}`);
  process.exit(1);
}
