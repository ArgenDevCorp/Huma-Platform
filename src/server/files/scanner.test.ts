import { describe, expect, it, vi } from "vitest";
import {
  httpScanner,
  isAllowedScannerUrl,
  noopScanner,
  parseScanResponse,
  scannerFromEnv,
} from "./scanner";

const meta = { mime: "application/pdf", size: 3, sha256: "ab".repeat(32) };
const bytes = new Uint8Array([1, 2, 3]);
const TOKEN = "t".repeat(40);

function fakeFetch(impl: () => Promise<Response>) {
  return vi.fn(impl) as unknown as typeof fetch;
}

describe("scanner", () => {
  it("noop scanner keeps files not_scanned", async () => {
    expect(noopScanner.enabled).toBe(false);
    expect(await noopScanner.scan(bytes, meta)).toEqual({ status: "not_scanned" });
  });

  it("allows https and loopback http only", () => {
    expect(isAllowedScannerUrl("https://av.internal.example/scan")).toBe(true);
    expect(isAllowedScannerUrl("http://127.0.0.1:3310/scan")).toBe(true);
    expect(isAllowedScannerUrl("http://av.localhost:8080/scan")).toBe(true);
    expect(isAllowedScannerUrl("http://av.example.com/scan")).toBe(false);
    expect(isAllowedScannerUrl("https://u:p@av.example.com/scan")).toBe(false);
    expect(isAllowedScannerUrl("ftp://x")).toBe(false);
    expect(isAllowedScannerUrl("nope")).toBe(false);
  });

  it("parses only clean / infected answers", () => {
    expect(parseScanResponse({ status: "clean", engine: " ClamAV 1.4 " })).toEqual({
      status: "clean",
      engine: "ClamAV 1.4",
    });
    expect(parseScanResponse({ status: "infected" })).toEqual({ status: "infected" });
    expect(parseScanResponse({ status: "not_scanned" })).toBeNull();
    expect(parseScanResponse(null)).toBeNull();
    expect(parseScanResponse({ status: "clean", engine: "x".repeat(300) })?.engine).toHaveLength(
      100,
    );
  });

  it("posts the bytes with the bearer token and returns the verdict", async () => {
    const f = fakeFetch(async () => Response.json({ status: "infected", engine: "ClamAV" }));
    const s = httpScanner({ url: "https://av.example/scan", token: TOKEN, fetchImpl: f });
    expect(await s.scan(bytes, meta)).toEqual({ status: "infected", engine: "ClamAV" });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://av.example/scan");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(init.headers["x-content-sha256"]).toBe(meta.sha256);
    expect(init.redirect).toBe("error");
  });

  it("fails to pending on 5xx, malformed body, network error and timeout", async () => {
    const cases = [
      fakeFetch(async () => new Response("boom", { status: 503 })),
      fakeFetch(async () => new Response("not json", { status: 200 })),
      fakeFetch(async () => Response.json({ status: "maybe" })),
      fakeFetch(async () => {
        throw new TypeError("network");
      }),
    ];
    for (const f of cases) {
      const s = httpScanner({ url: "https://av.example/scan", token: TOKEN, fetchImpl: f });
      expect(await s.scan(bytes, meta)).toEqual({ status: "pending" });
    }
    const slow = ((_: unknown, init: RequestInit) =>
      new Promise((_r, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;
    const s = httpScanner({
      url: "https://av.example/scan",
      token: TOKEN,
      fetchImpl: slow,
      timeoutMs: 10,
    });
    expect(await s.scan(bytes, meta)).toEqual({ status: "pending" });
  });

  it("builds from env: none, valid, and fail-closed misconfiguration", async () => {
    expect(scannerFromEnv({})).toBe(noopScanner);
    expect(
      scannerFromEnv({ AV_SCANNER_URL: "https://av.example/scan", AV_SCANNER_TOKEN: TOKEN }).name,
    ).toBe("http");
    const bad = [
      { AV_SCANNER_URL: "https://av.example/scan" },
      { AV_SCANNER_TOKEN: TOKEN },
      { AV_SCANNER_URL: "https://av.example/scan", AV_SCANNER_TOKEN: "short" },
      { AV_SCANNER_URL: "http://av.example.com/scan", AV_SCANNER_TOKEN: TOKEN },
    ];
    for (const env of bad) {
      const s = scannerFromEnv(env);
      expect(s.enabled).toBe(true);
      expect(await s.scan(bytes, meta)).toEqual({ status: "pending" });
    }
  });
});
