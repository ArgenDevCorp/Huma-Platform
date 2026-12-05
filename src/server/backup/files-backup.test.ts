import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRetentionDays, readFilesBackupConfig } from "./config";
import { BACKUP_PREFIX, runFilesBackup, type BackupStore } from "./files-backup";
import type { S3Object } from "./s3";

const NOW = Date.parse("2026-12-05T04:00:00Z");
const DAY = 86_400_000;

type Entry = { bytes: Uint8Array; lastModified: Date; meta?: Record<string, string> };

function memoryStore(initial: Record<string, Entry> = {}) {
  const items = new Map(Object.entries(initial));
  const store: BackupStore & { items: Map<string, Entry>; failGet?: Set<string> } = {
    items,
    async list(prefix = "") {
      const out: S3Object[] = [];
      for (const [key, e] of items) {
        if (key.startsWith(prefix)) {
          out.push({ key, size: e.bytes.byteLength, lastModified: e.lastModified });
        }
      }
      return out;
    },
    async get(key) {
      if (store.failGet?.has(key)) throw new Error("boom");
      const e = items.get(key);
      if (!e) throw new Error("missing");
      return { bytes: e.bytes };
    },
    async put(key, bytes, opts) {
      if (items.has(key)) throw new Error("locked: overwrite");
      items.set(key, { bytes, lastModified: new Date(NOW), meta: opts.meta });
    },
    async remove(key) {
      items.delete(key);
    },
  };
  return store;
}

const bytes = (s: string) => new TextEncoder().encode(s);
const entry = (s: string, ageDays = 0): Entry => ({
  bytes: bytes(s),
  lastModified: new Date(NOW - ageDays * DAY),
});

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("runFilesBackup", () => {
  it("copies missing objects with their sha256, verifies, and a second pass copies nothing", async () => {
    const source = memoryStore({
      "o1/documents/f1": entry("hello"),
      "o1/documents/f2": entry("x"),
    });
    const backup = memoryStore();
    const deps = { source, backup, retentionDays: 35 };
    const first = await runFilesBackup(deps, { clock: () => NOW });
    expect(first).toMatchObject({ source: 2, copied: 2, copiedBytes: 6, verified: true });
    expect(backup.items.get(`${BACKUP_PREFIX}o1/documents/f1`)?.meta?.sha256).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    const second = await runFilesBackup(deps, { clock: () => NOW });
    expect(second).toMatchObject({ copied: 0, backup: 2, verified: true });
  });

  it("respects the file budget and leaves the rest for the next pass", async () => {
    const source = memoryStore({ a: entry("1"), b: entry("2"), c: entry("3") });
    const backup = memoryStore();
    const report = await runFilesBackup(
      { source, backup, retentionDays: 35 },
      { maxFiles: 2, clock: () => NOW },
    );
    expect(report).toMatchObject({ copied: 2, remaining: 1, verified: null });
  });

  it("prunes copies of deleted sources only after the retention", async () => {
    const source = memoryStore({ keep: entry("k") });
    const backup = memoryStore({
      [`${BACKUP_PREFIX}keep`]: entry("k", 60),
      [`${BACKUP_PREFIX}gone-old`]: entry("o", 40),
      [`${BACKUP_PREFIX}gone-recent`]: entry("r", 10),
    });
    const report = await runFilesBackup(
      { source, backup, retentionDays: 35 },
      { clock: () => NOW },
    );
    expect(report).toMatchObject({ pruned: 1, verified: true });
    expect([...backup.items.keys()].sort()).toEqual([
      `${BACKUP_PREFIX}gone-recent`,
      `${BACKUP_PREFIX}keep`,
    ]);
  });

  it("never overwrites a copy whose size differs and fails the pass", async () => {
    const source = memoryStore({ a: entry("new-bytes") });
    const backup = memoryStore({ [`${BACKUP_PREFIX}a`]: entry("old") });
    await expect(
      runFilesBackup({ source, backup, retentionDays: 35 }, { clock: () => NOW }),
    ).rejects.toMatchObject({ report: { mismatched: 1 } });
    expect(new TextDecoder().decode(backup.items.get(`${BACKUP_PREFIX}a`)?.bytes)).toBe("old");
  });

  it("counts failed copies and skips verification", async () => {
    const source = memoryStore({ a: entry("1"), b: entry("2") });
    source.failGet = new Set(["a"]);
    const report = await runFilesBackup(
      { source, backup: memoryStore(), retentionDays: 35 },
      { clock: () => NOW },
    );
    expect(report).toMatchObject({ copied: 1, failed: 1, verified: null });
  });
});

describe("config", () => {
  const full = {
    SUPABASE_URL: "http://127.0.0.1:44621/",
    SUPABASE_S3_ACCESS_KEY_ID: "a",
    SUPABASE_S3_SECRET_ACCESS_KEY: "b",
    SUPABASE_S3_REGION: "local",
    FILES_BACKUP_S3_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
    FILES_BACKUP_BUCKET: "huma-files-backup",
    FILES_BACKUP_ACCESS_KEY_ID: "c",
    FILES_BACKUP_SECRET_ACCESS_KEY: "d",
  };

  it("is null (job skipped) unless every value is present", () => {
    expect(readFilesBackupConfig({})).toBeNull();
    expect(readFilesBackupConfig({ ...full, FILES_BACKUP_BUCKET: " " })).toBeNull();
  });

  it("derives the Supabase S3 endpoint and defaults", () => {
    const cfg = readFilesBackupConfig(full);
    expect(cfg?.source).toMatchObject({
      endpoint: "http://127.0.0.1:44621/storage/v1/s3",
      region: "local",
      bucket: "org-files",
    });
    expect(cfg?.backup).toMatchObject({ region: "auto", bucket: "huma-files-backup" });
    expect(cfg?.retentionDays).toBe(35);
  });

  it("keeps the retention between the lock (30) and the legal deletion period (90)", () => {
    expect(parseRetentionDays("45")).toBe(45);
    expect(parseRetentionDays("30")).toBe(35);
    expect(parseRetentionDays("90")).toBe(35);
    expect(parseRetentionDays("abc")).toBe(35);
  });
});
