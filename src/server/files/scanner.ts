/**
 * Pluggable antivirus hook (B3 design 3.1, B10 part C decision 4).
 *
 * - No scanner configured (default): every file is stored as `not_scanned` and is only ever
 *   served as an attachment from the Supabase origin, exactly as in B3.
 * - `AV_SCANNER_URL` + `AV_SCANNER_TOKEN` set: the bytes are POSTed to an internal, authenticated
 *   scanning endpoint (the ClamAV sidecar in `ops/clamav-scanner/`). A clean / infected answer
 *   is final; anything else (timeout, network error, 5xx, malformed answer) stores the file as
 *   `pending`, which blocks downloads (`file_pending_scan`) until the cron re-scan
 *   (`scan-job.ts`) records a verdict.
 *
 * Never point this at a service that shares the files with third parties (e.g. the public
 * VirusTotal API): the endpoint must be one we operate.
 */
import type { FileScanStatus } from "@/lib/files/types";

export type ScanVerdict = { status: FileScanStatus; engine?: string };

export type ScanMeta = { mime: string; size: number; sha256: string };

export interface FileScanner {
  readonly name: string;
  /** False for the no-op scanner: nothing is ever `pending`. */
  readonly enabled: boolean;
  scan(bytes: Uint8Array, meta: ScanMeta): Promise<ScanVerdict>;
}

export const noopScanner: FileScanner = {
  name: "none",
  enabled: false,
  scan: async () => ({ status: "not_scanned" }),
};

export const DEFAULT_SCAN_TIMEOUT_MS = 8_000;
const MAX_ENGINE_LENGTH = 100;

export type HttpScannerOptions = {
  url: string;
  token: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

/** https only, except loopback / `*.localhost` for the local sidecar. */
export function isAllowedScannerUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  const host = url.hostname;
  return (
    host === "127.0.0.1" || host === "[::1]" || host === "localhost" || host.endsWith(".localhost")
  );
}

/** Parses the sidecar answer `{ "status": "clean" | "infected", "engine"?: string }`. */
export function parseScanResponse(body: unknown): ScanVerdict | null {
  if (!body || typeof body !== "object") return null;
  const { status, engine } = body as { status?: unknown; engine?: unknown };
  if (status !== "clean" && status !== "infected") return null;
  const name =
    typeof engine === "string" && engine.trim()
      ? engine.trim().slice(0, MAX_ENGINE_LENGTH)
      : undefined;
  return name ? { status, engine: name } : { status };
}

export function httpScanner(options: HttpScannerOptions): FileScanner {
  const timeoutMs = options.timeoutMs ?? DEFAULT_SCAN_TIMEOUT_MS;
  const doFetch = options.fetchImpl ?? fetch;
  return {
    name: "http",
    enabled: true,
    async scan(bytes, meta) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await doFetch(options.url, {
          method: "POST",
          headers: {
            authorization: `Bearer ${options.token}`,
            "content-type": "application/octet-stream",
            "x-content-sha256": meta.sha256,
          },
          body: bytes as Uint8Array<ArrayBuffer>,
          signal: controller.signal,
          redirect: "error",
        });
        if (!res.ok) {
          console.warn(`files.scan unavailable status=${res.status}`);
          return { status: "pending" };
        }
        const verdict = parseScanResponse(await res.json().catch(() => null));
        if (!verdict) {
          console.warn("files.scan malformed_response");
          return { status: "pending" };
        }
        return verdict;
      } catch {
        console.warn("files.scan unavailable error=fetch");
        return { status: "pending" };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Builds the scanner from the environment. A half or invalid configuration fails closed to
 * an always-`pending` scanner (uploads work, downloads wait) instead of silently skipping. */
export function scannerFromEnv(env: Record<string, string | undefined>): FileScanner {
  const url = env.AV_SCANNER_URL?.trim();
  const token = env.AV_SCANNER_TOKEN?.trim();
  if (!url && !token) return noopScanner;
  if (!url || !token || token.length < 32 || !isAllowedScannerUrl(url)) {
    console.error("files.scan misconfigured");
    return {
      name: "misconfigured",
      enabled: true,
      scan: async () => ({ status: "pending" }),
    };
  }
  const timeout = Number.parseInt(env.AV_SCANNER_TIMEOUT_MS ?? "", 10);
  return httpScanner({
    url,
    token,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : undefined,
  });
}

/** The single switch point for the scanner. */
export function getScanner(): FileScanner {
  return scannerFromEnv(process.env);
}
