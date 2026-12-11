import { describe, expect, it } from "vitest";
import { archivedCopyOf } from "./types";

describe("archivedCopyOf (OPS-06 review)", () => {
  it("asks only for a catalog entry whose company copy is archived", () => {
    expect(archivedCopyOf({ id: null, archivedCopyId: "a1" })).toBe("a1");
    expect(archivedCopyOf({ id: null, archivedCopyId: null })).toBeNull();
    expect(archivedCopyOf({ id: null })).toBeNull();
  });
  it("never asks for a company template (it already has an id)", () => {
    expect(archivedCopyOf({ id: "t1", archivedCopyId: "a1" })).toBeNull();
  });
});
