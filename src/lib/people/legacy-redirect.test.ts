import { describe, expect, it } from "vitest";
import { resolveLegacyPerson } from "./legacy-redirect";

const rows = [
  { id: "a1", fileNumber: 7, fullName: "Ana Gómez" },
  { id: "b1", fileNumber: 8, fullName: "Juan Pérez" },
  { id: "b2", fileNumber: 9, fullName: "Juan Pérez" },
];
const UUID = "11111111-2222-4333-8444-555555555555";

describe("resolveLegacyPerson", () => {
  it("sends a uuid to the profile even if it is not in rows", () => {
    expect(resolveLegacyPerson(UUID, rows)).toEqual({ to: "detail", id: UUID });
  });
  it("resolves file numbers and exact unique names", () => {
    expect(resolveLegacyPerson("LG-0007", rows)).toEqual({ to: "detail", id: "a1" });
    expect(resolveLegacyPerson("ana gómez", rows)).toEqual({ to: "detail", id: "a1" });
  });
  it("falls back to the list search", () => {
    expect(resolveLegacyPerson("Juan Pérez", rows)).toEqual({ to: "list", q: "Juan Pérez" });
    expect(resolveLegacyPerson("LG-0099", rows)).toEqual({ to: "list", q: "LG-0099" });
    expect(resolveLegacyPerson("", rows)).toEqual({ to: "list" });
    expect(resolveLegacyPerson(undefined, rows)).toEqual({ to: "list" });
  });
  it("never turns the value into a route", () => {
    for (const v of ["//evil.com", "javascript:alert(1)", "../x"]) {
      expect(resolveLegacyPerson(v, rows)).toEqual({ to: "list", q: v });
    }
    expect(resolveLegacyPerson("x".repeat(300), rows)).toEqual({ to: "list", q: "x".repeat(100) });
  });
});
