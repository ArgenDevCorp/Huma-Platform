import { describe, expect, it } from "vitest";
import { areaOptions, optionsWithCurrent, personOptions } from "./options";

describe("optionsWithCurrent", () => {
  const opts = [
    { value: "IT", label: "IT" },
    { value: "RR.HH.", label: "RR.HH." },
    { value: "IT", label: "IT dup" },
  ];
  it("keeps the whole catalog (no filtering by the current value) without duplicates", () => {
    expect(optionsWithCurrent(opts, { value: "IT" }).map((o) => o.value)).toEqual(["IT", "RR.HH."]);
  });
  it("adds a current value that is not in the catalog, first", () => {
    expect(optionsWithCurrent(opts, { value: "Líder de área" }).map((o) => o.value)).toEqual([
      "Líder de área",
      "IT",
      "RR.HH.",
    ]);
  });
  it("no current value, catalog only", () => {
    expect(optionsWithCurrent(opts, null)).toHaveLength(2);
    expect(optionsWithCurrent(opts, { value: "" })).toHaveLength(2);
  });
});

describe("areaOptions", () => {
  it("departments by name, unique case-insensitively, sorted", () => {
    expect(
      areaOptions([{ name: "Ventas" }, { name: " IT " }, { name: "ventas" }, { name: "" }]).map(
        (o) => o.label,
      ),
    ).toEqual(["IT", "Ventas"]);
  });
});

describe("personOptions", () => {
  const people = [
    { id: "1", name: "Zoe", dept: "IT" },
    { id: "2", name: "Ana", dept: "Ventas" },
    { id: "3", name: "Bruno", dept: "IT" },
  ];
  it("people of the area first, then the rest, by name", () => {
    expect(personOptions(people, "it").map((o) => o.label)).toEqual(["Bruno", "Zoe", "Ana"]);
    expect(personOptions(people, "Ventas / IT").map((o) => o.label)).toEqual([
      "Ana",
      "Bruno",
      "Zoe",
    ]);
    expect(personOptions(people, "").map((o) => o.label)).toEqual(["Ana", "Bruno", "Zoe"]);
  });
});
