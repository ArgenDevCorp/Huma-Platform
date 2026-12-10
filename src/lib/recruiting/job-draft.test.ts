import { describe, expect, it } from "vitest";
import { rebaseDraft } from "./job-draft";

describe("rebaseDraft", () => {
  it("keeps the user's edits and takes the latest values for untouched fields", () => {
    const base = { title: "Analista", departmentId: "d1", ownerUserId: "u1" };
    const value = { ...base, title: "Analista Sr" };
    const latest = { title: "Analista", departmentId: "d2", ownerUserId: "u2" };
    expect(rebaseDraft(value, base, latest)).toEqual({
      title: "Analista Sr",
      departmentId: "d2",
      ownerUserId: "u2",
    });
  });

  it("keeps a field both people changed as the user left it", () => {
    const base = { title: "A" };
    expect(rebaseDraft({ title: "B" }, base, { title: "C" })).toEqual({ title: "B" });
  });
});
