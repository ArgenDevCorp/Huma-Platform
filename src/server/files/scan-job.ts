/**
 * Cron re-scan of `pending` files (B10 part C, task C3). A file is `pending` when the inline
 * scan at upload time did not answer; this job downloads it with the admin client, scans it
 * and records the verdict with `public.record_file_scan` (service role only, audited, only
 * moves files out of `pending`). Logs carry ids and counts only.
 */
import { createAdminClient } from "../supabase";
import { getScanner, type FileScanner, type ScanVerdict } from "./scanner";
import { ORG_FILES_BUCKET } from "./storage";

export type PendingFile = {
  id: string;
  objectPath: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
};

export type ScanJobDeps = {
  scanner: FileScanner;
  listPending(limit: number): Promise<PendingFile[]>;
  download(objectPath: string): Promise<Uint8Array>;
  record(fileId: string, verdict: ScanVerdict): Promise<void>;
};

export type ScanJobReport = {
  scanned: number;
  clean: number;
  infected: number;
  pending: number;
  failed: number;
};

export async function scanPendingFiles(
  deps: ScanJobDeps,
  opts: { maxFiles?: number; budgetMs?: number; now?: () => number } = {},
): Promise<ScanJobReport> {
  const report: ScanJobReport = { scanned: 0, clean: 0, infected: 0, pending: 0, failed: 0 };
  if (!deps.scanner.enabled) return report;
  const now = opts.now ?? Date.now;
  const deadline = now() + (opts.budgetMs ?? 40_000);
  const files = await deps.listPending(opts.maxFiles ?? 20);
  for (const file of files) {
    if (now() >= deadline) break;
    try {
      const bytes = await deps.download(file.objectPath);
      const verdict = await deps.scanner.scan(bytes, {
        mime: file.mimeType,
        size: file.sizeBytes,
        sha256: file.sha256,
      });
      report.scanned += 1;
      if (verdict.status === "clean" || verdict.status === "infected") {
        await deps.record(file.id, verdict);
        report[verdict.status] += 1;
        if (verdict.status === "infected") console.warn(`files.scan infected file=${file.id}`);
      } else {
        report.pending += 1;
      }
    } catch {
      report.failed += 1;
      console.error(`files.scan job_failed file=${file.id}`);
    }
  }
  console.info(`files.scan job ${JSON.stringify(report)}`);
  return report;
}

export function defaultScanJobDeps(scanner: FileScanner = getScanner()): ScanJobDeps {
  const admin = createAdminClient();
  return {
    scanner,
    async listPending(limit) {
      const { data, error } = await admin
        .from("stored_files")
        .select("id, object_path, mime_type, size_bytes, sha256")
        .eq("scan_status", "pending")
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error("list_pending_failed");
      return (data ?? []).map((r) => ({
        id: String(r.id),
        objectPath: String(r.object_path),
        mimeType: String(r.mime_type),
        sizeBytes: Number(r.size_bytes),
        sha256: String(r.sha256),
      }));
    },
    async download(objectPath) {
      const { data, error } = await admin.storage.from(ORG_FILES_BUCKET).download(objectPath);
      if (error || !data) throw new Error("download_failed");
      return new Uint8Array(await data.arrayBuffer());
    },
    async record(fileId, verdict) {
      const { error } = await admin.rpc("record_file_scan", {
        p_file: fileId,
        p_status: verdict.status,
        p_engine: verdict.engine ?? null,
      });
      if (error) throw new Error("record_failed");
    },
  };
}
