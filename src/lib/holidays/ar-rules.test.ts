import { describe, expect, it } from "vitest";
import { argentinaRuleHolidays, easterSunday, moveMovable } from "./ar-rules";

const byKey = (year: number) => new Map(argentinaRuleHolidays(year).map((h) => [h.key, h]));

describe("easterSunday", () => {
  it("matches 2024 to 2028", () => {
    expect([2024, 2025, 2026, 2027, 2028].map(easterSunday)).toEqual([
      "2024-03-31",
      "2025-04-20",
      "2026-04-05",
      "2027-03-28",
      "2028-04-16",
    ]);
  });
});

describe("moveMovable (art. 6)", () => {
  it("moves Tuesday/Wednesday back and Thursday/Friday forward", () => {
    expect(moveMovable("2027-08-17")).toBe("2027-08-16");
    expect(moveMovable("2026-06-17")).toBe("2026-06-15");
    expect(moveMovable("2027-06-17")).toBe("2027-06-21");
    expect(moveMovable("2026-11-20")).toBe("2026-11-23");
    expect(moveMovable("2027-11-20")).toBe("2027-11-20");
  });
});

describe("argentinaRuleHolidays", () => {
  it("2027 by rule", () => {
    const h = byKey(2027);
    expect(h.get("2027-guemes")).toMatchObject({ date: "2027-06-21", originalDate: "2027-06-17" });
    expect(h.get("2027-san-martin")?.date).toBe("2027-08-16");
    expect(h.get("2027-diversidad-cultural")?.date).toBe("2027-10-11");
    expect(h.get("2027-soberania")).toMatchObject({ date: "2027-11-20", originalDate: null });
    expect(h.get("2027-carnaval-lunes")?.date).toBe("2027-02-08");
    expect(h.get("2027-carnaval-martes")?.date).toBe("2027-02-09");
    expect(h.get("2027-jueves-santo")).toMatchObject({ date: "2027-03-25", kind: "non_working" });
    expect(h.get("2027-viernes-santo")?.date).toBe("2027-03-26");
    expect([...h.values()].every((x) => x.status === "provisional" && x.source === "rule")).toBe(
      true,
    );
  });

  it("2026 by rule matches what was confirmed", () => {
    const h = byKey(2026);
    expect(h.get("2026-guemes")?.date).toBe("2026-06-15");
    expect(h.get("2026-soberania")?.date).toBe("2026-11-23");
    expect(h.get("2026-san-martin")?.date).toBe("2026-08-17");
    expect(h.get("2026-diversidad-cultural")?.date).toBe("2026-10-12");
    expect(h.get("2026-carnaval-lunes")?.date).toBe("2026-02-16");
    expect(h.get("2026-jueves-santo")?.date).toBe("2026-04-02");
    expect(h.get("2026-viernes-santo")?.date).toBe("2026-04-03");
  });

  it("keys are unique and start with the year", () => {
    const list = argentinaRuleHolidays(2028);
    expect(new Set(list.map((h) => h.key)).size).toBe(list.length);
    expect(list.every((h) => h.key.startsWith("2028-") && h.date.startsWith("2028-"))).toBe(true);
  });
});
