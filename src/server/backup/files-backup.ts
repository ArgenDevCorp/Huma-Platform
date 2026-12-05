/**
 * Daily copy of the `org-files` Storage bucket to an R2 bucket with a 30-day lock (B10 part C,
 * task C4). Stateless: every pass lists both buckets, copies what is missing (never overwrites:
 * the lock forbids it), prunes copies whose source is gone once past the retention, and when
 * nothing is left to copy verifies counts and bytes. Logs carry counts only (no keys, no PII).
 */
import { readFilesBackupConfig, type FilesBackupConfig } from "./config";
import { s3Client, sha256Hex, type S3Object } from "./s3";

/** Prefix of the copies inside the backup bucket (room for other sources later). */
export const BACKUP_PREFIX = "org-files/";

export type BackupStore = {
  list(prefix?: string): Promise<S3Object[]>;
  get(key: string): Promise<{ bytes: Uint8Array; contentType?: string }>;
  put(
    key: string,
    bytes: Uint8Array,
    opts: { contentType?: string; meta?: Record<string, string> },
  ): Promise<void>;
  remove(key: string): Promise<void>;
};

export type FilesBackupDeps = { source: BackupStore; backup: BackupStore; retentionDays: number };

export type FilesBackupReport = {
  source: number;
  backup: number;
  copied: number;
  copiedBytes: number;
  pruned: number;
  failed: number;
  /** Missing copies left for the next pass (time or file budget). */
  remaining: number;
  /** Copies whose size differs from the source (never overwritten; needs a human). */
  mismatched: number;
  /** null when the pass did not finish copying; otherwise counts and bytes matched. */
  verified: boolean | null;
};

export class BackupVerificationError extends Error {
  constructor(readonly report: FilesBackupReport) {
    super("files_backup_verification_failed");
  }
}

const DAY_MS = 86_400_000;

export async function runFilesBackup(
  deps: FilesBackupDeps,
  opts: { maxFiles?: number; budgetMs?: number; clock?: () => number } = {},
): Promise<FilesBackupReport> {
  const clock = opts.clock ?? Date.now;
  const deadline = clock() + (opts.budgetMs ?? 50_000);
  const maxFiles = opts.maxFiles ?? 200;

  const sourceObjects = await deps.source.list();
  const backupObjects = await deps.backup.list(BACKUP_PREFIX);
  const backupByKey = new Map(backupObjects.map((o) => [o.key.slice(BACKUP_PREFIX.length), o]));
  const sourceKeys = new Set(sourceObjects.map((o) => o.key));

  const report: FilesBackupReport = {
    source: sourceObjects.length,
    backup: backupObjects.length,
    copied: 0,
    copiedBytes: 0,
    pruned: 0,
    failed: 0,
    remaining: 0,
    mismatched: 0,
    verified: null,
  };

  const missing: S3Object[] = [];
  for (const obj of sourceObjects) {
    const copy = backupByKey.get(obj.key);
    if (!copy) missing.push(obj);
    else if (copy.size !== obj.size) report.mismatched += 1;
  }

  for (const obj of missing) {
    if (report.copied + report.failed >= maxFiles || clock() >= deadline) {
      report.remaining += 1;
      continue;
    }
    try {
      const { bytes, contentType } = await deps.source.get(obj.key);
      await deps.backup.put(BACKUP_PREFIX + obj.key, bytes, {
        contentType,
        meta: {
          sha256: await sha256Hex(bytes),
          "source-last-modified": obj.lastModified.toISOString(),
        },
      });
      report.copied += 1;
      report.copiedBytes += bytes.byteLength;
    } catch {
      report.failed += 1;
    }
  }

  // Copies of deleted source objects: kept for the retention, then pruned (the backup must
  // not outlive the legal deletion period). Locked objects would refuse the delete anyway.
  const pruneBefore = clock() - deps.retentionDays * DAY_MS;
  for (const [key, copy] of backupByKey) {
    if (sourceKeys.has(key) || copy.lastModified.getTime() >= pruneBefore) continue;
    if (clock() >= deadline) break;
    try {
      await deps.backup.remove(copy.key);
      report.pruned += 1;
    } catch {
      report.failed += 1;
    }
  }

  if (report.remaining === 0 && report.failed === 0) {
    report.verified = await verify(deps, sourceObjects);
  }
  console.info(`backup.files ${JSON.stringify(report)}`);
  if (report.verified === false || report.mismatched > 0) {
    throw new BackupVerificationError(report);
  }
  return report;
}

/** Re-lists the backup and checks that every source object has a copy of the same size. */
async function verify(deps: FilesBackupDeps, sourceObjects: S3Object[]): Promise<boolean> {
  const after = new Map(
    (await deps.backup.list(BACKUP_PREFIX)).map((o) => [o.key.slice(BACKUP_PREFIX.length), o]),
  );
  let sourceBytes = 0;
  let copyBytes = 0;
  let copies = 0;
  for (const obj of sourceObjects) {
    sourceBytes += obj.size;
    const copy = after.get(obj.key);
    if (!copy) continue;
    copies += 1;
    copyBytes += copy.size;
  }
  return copies === sourceObjects.length && copyBytes === sourceBytes;
}

export function filesBackupDeps(cfg: FilesBackupConfig): FilesBackupDeps {
  return {
    source: s3Client(cfg.source),
    backup: s3Client(cfg.backup),
    retentionDays: cfg.retentionDays,
  };
}

/** True when every backup secret is present (the cron job is skipped otherwise). */
export function filesBackupConfigured(): boolean {
  return readFilesBackupConfig() !== null;
}

/** Cron entry point: daily window 04:00–04:25 UTC, one pass every 5 minutes (resumable). */
export async function runConfiguredFilesBackup(): Promise<FilesBackupReport | null> {
  const cfg = readFilesBackupConfig();
  if (!cfg) return null;
  return runFilesBackup(filesBackupDeps(cfg), { maxFiles: 200, budgetMs: 50_000 });
}
