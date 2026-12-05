/**
 * Pluggable antivirus hook (design 3.1). Cloudflare Workers cannot run ClamAV and no scanning
 * service is contracted yet, so B3 ships the no-op scanner: every file is stored as
 * `not_scanned` and is only ever served as an attachment from the Supabase origin. Adding a
 * scanner = implement `FileScanner` and return it from `getScanner()` (known gap, docs/AUTH.md).
 */
import type { FileScanStatus } from "@/lib/files/types";

export type ScanVerdict = { status: FileScanStatus; engine?: string };

export interface FileScanner {
  readonly name: string;
  scan(
    bytes: Uint8Array,
    meta: { mime: string; size: number; sha256: string },
  ): Promise<ScanVerdict>;
}

export const noopScanner: FileScanner = {
  name: "none",
  scan: async () => ({ status: "not_scanned" }),
};

/** The single switch point for a future scanner. */
export function getScanner(): FileScanner {
  return noopScanner;
}
