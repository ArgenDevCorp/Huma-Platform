import { describe, expect, it } from "vitest";
import { fieldsWithLaterRow, jobChanges, jobStateAt } from "./fold";
import { JOB_FIELDS, type JobHistoryRow } from "./types";

let seq = 0;
function row(
  p: Partial<JobHistoryRow> & Pick<JobHistoryRow, "effectiveFrom" | "values">,
): JobHistoryRow {
  seq += 1;
  return {
    id: `r${seq}`,
    seq,
    kind: "change",
    source: "edit",
    changedFields: Object.keys(p.values) as JobHistoryRow["changedFields"],
    reason: null,
    recordedBy: null,
    recordedAt: "2024-01-01T00:00:00Z",
    voidedAt: null,
    voidReason: null,
    ...p,
  };
}

const baseline = row({
  kind: "baseline",
  source: "backfill",
  effectiveFrom: "2021-01-01",
  changedFields: [...JOB_FIELDS],
  values: { position: "Lead", department_id: "d1", modality: "remote" },
});

describe("jobStateAt", () => {
  it("falls back to current values without rows", () => {
    expect(jobStateAt([], "2024-01-01", { position: "Dev" }).position).toBe("Dev");
  });
  it("takes the latest row per field and ignores voided rows", () => {
    const rows = [
      baseline,
      row({ kind: "historical", effectiveFrom: "2023-03-01", values: { position: "Analyst Sr" } }),
      row({
        kind: "historical",
        effectiveFrom: "2022-01-01",
        values: { position: "X" },
        voidedAt: "2024-01-01",
      }),
    ];
    expect(jobStateAt(rows, "2022-06-01").position).toBe("Lead");
    expect(jobStateAt(rows, "2023-03-01").position).toBe("Analyst Sr");
    expect(jobStateAt(rows, "2023-03-01").department_id).toBe("d1");
  });
  it("several rows on the same day: higher seq wins (historical beats baseline)", () => {
    const rows = [
      baseline,
      row({ kind: "historical", effectiveFrom: "2021-01-01", values: { position: "Analyst" } }),
    ];
    expect(jobStateAt(rows, "2021-01-01").position).toBe("Analyst");
  });
  it("a field that never changed keeps the baseline", () => {
    const rows = [baseline, row({ effectiveFrom: "2024-01-01", values: { position: "Head" } })];
    expect(jobStateAt(rows, "2025-01-01").modality).toBe("remote");
  });
});

describe("jobChanges", () => {
  it("computes before and after with a historical row in the middle", () => {
    const rows = [
      baseline,
      row({ effectiveFrom: "2024-06-01", values: { position: "Head" } }),
      row({ kind: "historical", effectiveFrom: "2023-03-01", values: { position: "Analyst Sr" } }),
    ];
    const changes = jobChanges(rows);
    expect(changes.map((c) => c.changes[0])).toEqual([
      { field: "position", from: "Lead", to: "Analyst Sr" },
      { field: "position", from: "Analyst Sr", to: "Head" },
    ]);
  });
});

describe("fieldsWithLaterRow", () => {
  it("lists only fields with a live later row", () => {
    const rows = [baseline, row({ effectiveFrom: "2024-06-01", values: { position: "Head" } })];
    expect(fieldsWithLaterRow(rows, "2023-01-01", ["position", "modality"])).toEqual(["position"]);
    expect(fieldsWithLaterRow(rows, "2024-06-01", ["position"])).toEqual([]);
  });
});
