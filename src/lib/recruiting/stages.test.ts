import { describe, expect, it } from "vitest";
import { newStageTypes, stageDeletable } from "./stages";

const circuit = [
  { id: "a", type: "applied" },
  { id: "s", type: "screening" },
  { id: "o", type: "offer" },
  { id: "h", type: "hired" },
  { id: "r", type: "rejected" },
] as const;

describe("newStageTypes", () => {
  it("offers only regular types when the circuit has its final stages", () => {
    expect(newStageTypes(circuit)).toEqual(["screening", "interview", "offer"]);
  });
  it("offers a missing final stage", () => {
    expect(newStageTypes([{ id: "a", type: "applied" }])).toEqual([
      "screening",
      "interview",
      "offer",
      "hired",
      "rejected",
    ]);
    expect(newStageTypes(circuit.filter(({ type }) => type !== "rejected"))).toEqual([
      "screening",
      "interview",
      "offer",
      "rejected",
    ]);
  });
});

describe("stageDeletable", () => {
  it("never offers to delete Recibida or the only final stage", () => {
    expect(stageDeletable(circuit[0], circuit)).toBe(false);
    expect(stageDeletable(circuit[3], circuit)).toBe(false);
    expect(stageDeletable(circuit[4], circuit)).toBe(false);
  });
  it("offers to delete regular stages and duplicated final ones", () => {
    expect(stageDeletable(circuit[1], circuit)).toBe(true);
    const duplicated = [...circuit, { id: "h2", type: "hired" } as const];
    expect(stageDeletable(duplicated[5], duplicated)).toBe(true);
    expect(stageDeletable(duplicated[3], duplicated)).toBe(true);
  });
});
