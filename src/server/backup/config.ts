/**
 * Configuration of the Storage → R2 file backup (B10 part C, task C4). Everything is optional:
 * without the full set the cron job is skipped (no-op), so deploys without R2 keep working.
 * Values come from Worker secrets (or the shell for `admin:backup-files`). Never log them.
 */
import { normalizeSupabaseUrl } from "../env";
import type { S3Config } from "./s3";

/** Lock period of the R2 bucket rule (days): objects cannot be deleted or overwritten before. */
export const BACKUP_LOCK_DAYS = 30;
/** Days the legal texts promise for deleting data after a contract ends. */
export const LEGAL_DELETION_DAYS = 90;
export const DEFAULT_RETENTION_DAYS = 35;

export type FilesBackupConfig = {
  source: S3Config;
  backup: S3Config;
  /** Copies whose source object is gone are pruned after this many days. */
  retentionDays: number;
};

function opt(env: Record<string, string | undefined>, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

/**
 * Retention must outlive the bucket lock (or deletes fail) and stay below the legal deletion
 * period (decision C3 of B10). Out-of-range or malformed values fall back to the default.
 */
export function parseRetentionDays(raw: string | undefined): number {
  const n = raw === undefined ? NaN : Number(raw);
  if (!Number.isInteger(n) || n <= BACKUP_LOCK_DAYS || n >= LEGAL_DELETION_DAYS) {
    return DEFAULT_RETENTION_DAYS;
  }
  return n;
}

export function readFilesBackupConfig(
  env: Record<string, string | undefined> = process.env,
): FilesBackupConfig | null {
  const supabaseUrl = opt(env, "SUPABASE_URL");
  const srcKey = opt(env, "SUPABASE_S3_ACCESS_KEY_ID");
  const srcSecret = opt(env, "SUPABASE_S3_SECRET_ACCESS_KEY");
  const endpoint = opt(env, "FILES_BACKUP_S3_ENDPOINT");
  const bucket = opt(env, "FILES_BACKUP_BUCKET");
  const key = opt(env, "FILES_BACKUP_ACCESS_KEY_ID");
  const secret = opt(env, "FILES_BACKUP_SECRET_ACCESS_KEY");
  if (!supabaseUrl || !srcKey || !srcSecret || !endpoint || !bucket || !key || !secret) {
    return null;
  }
  return {
    source: {
      endpoint: `${normalizeSupabaseUrl(supabaseUrl)}/storage/v1/s3`,
      region: opt(env, "SUPABASE_S3_REGION") ?? "sa-east-1",
      bucket: opt(env, "FILES_BACKUP_SOURCE_BUCKET") ?? "org-files",
      accessKeyId: srcKey,
      secretAccessKey: srcSecret,
    },
    backup: {
      endpoint,
      region: opt(env, "FILES_BACKUP_S3_REGION") ?? "auto",
      bucket,
      accessKeyId: key,
      secretAccessKey: secret,
    },
    retentionDays: parseRetentionDays(opt(env, "FILES_BACKUP_RETENTION_DAYS")),
  };
}
