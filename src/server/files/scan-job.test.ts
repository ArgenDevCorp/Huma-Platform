import { describe, expect, it, vi } from "vitest";
import { scanPendingFiles, type PendingFile, type ScanJobDeps } from "./scan-job";
import { noopScanner, type FileScanner, type ScanVerdict } from "./scanner";

vi.mock("../supabase", () => ({ createAdminClient: () => ({}) }));

function file(id: string): PendingFile {
  return {
    id,
    objectPath: `o/${id}`,
    mimeType: "application/pdf",
    sizeBytes: 1,
    sha256: "ab".repeat(32),
  };
}

function deps(scanner: FileScanner, files: PendingFile[], failDownload = new Set<string>()) {
  const recorded: Array<[string, ScanVerdict]> = [];
  const d: ScanJobDeps = {
    scanner,
    listPending: async () => files,
    download: async (path) => {
      if (failDownload.has(path)) throw new Error("x");
      return new Uint8Array([1]);
    },
    record: async (id, v) => {
      recorded.push([id, v]);
    },
  };
  return { d, recorded };
}

function scripted(verdicts: ScanVerdict[]): FileScanner {
  let i = 0;
  return { name: "test", enabled: true, scan: async () => verdicts[i++] ?? { status: "pending" } };
}

describe("scanPendingFiles", () => {
  it("does nothing without a scanner", async () => {
    const list = vi.fn(async () => [file("a")]);
    const { d } = deps(noopScanner, []);
    const report = await scanPendingFiles({ ...d, listPending: list });
    expect(list).not.toHaveBeenCalled();
    expect(report.scanned).toBe(0);
  });

  it("records clean and infected, leaves pending, counts failures", async () => {
    const { d, recorded } = deps(
      scripted([{ status: "clean", engine: "E" }, { status: "infected" }, { status: "pending" }]),
      [file("a"), file("b"), file("c"), file("d")],
      new Set(["o/d"]),
    );
    const report = await scanPendingFiles(d);
    expect(report).toEqual({ scanned: 3, clean: 1, infected: 1, pending: 1, failed: 1 });
    expect(recorded).toEqual([
      ["a", { status: "clean", engine: "E" }],
      ["b", { status: "infected" }],
    ]);
  });

  it("stops at the time budget", async () => {
    let t = 0;
    const { d, recorded } = deps(
      { name: "t", enabled: true, scan: async () => ((t += 100), { status: "clean" }) },
      [file("a"), file("b"), file("c")],
    );
    const report = await scanPendingFiles(d, { budgetMs: 150, now: () => t });
    expect(report.scanned).toBe(2);
    expect(recorded).toHaveLength(2);
  });
});
