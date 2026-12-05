import { describe, expect, it } from "vitest";
import type { RosterRow } from "@/lib/people/types";
import { sortInMemory } from "./service";

const row = (fileNumber: number, birthDate: string | null, hireDate = "2020-01-01") =>
  ({ fileNumber, birthDate, hireDate, exitDate: null }) as unknown as RosterRow;

describe("sortInMemory", () => {
  it("sorts birthdays by month and day, ignoring the year, empty last", () => {
    const rows = [row(1, "1990-12-01"), row(2, null), row(3, "2001-01-15"), row(4, "1985-03-02")];
    expect(
      sortInMemory([...rows], "birthday", true, "2026-01-01").map((r) => r.fileNumber),
    ).toEqual([3, 4, 1, 2]);
    expect(
      sortInMemory([...rows], "birthday", false, "2026-01-01").map((r) => r.fileNumber),
    ).toEqual([1, 4, 3, 2]);
  });
  it("sorts tenure with file number as tie breaker", () => {
    const rows = [
      row(2, null, "2020-01-01"),
      row(1, null, "2020-01-01"),
      row(3, null, "2024-01-01"),
    ];
    expect(sortInMemory(rows, "tenure", true, "2026-01-01").map((r) => r.fileNumber)).toEqual([
      3, 1, 2,
    ]);
  });
});
