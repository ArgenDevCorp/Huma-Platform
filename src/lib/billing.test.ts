import { describe, expect, it } from "vitest";
import { fmtDate, planById } from "@/lib/billing";

describe("planById", () => {
  it("finds current plan ids", () => {
    expect(planById("pro").id).toBe("pro");
  });
  it("maps legacy ids", () => {
    expect(planById("start").id).toBe("essential");
    expect(planById("esencial").id).toBe("essential");
    expect(planById("scale").id).toBe("humaplus");
  });
});

describe("fmtDate", () => {
  it("formats ISO dates as dd/mm/yyyy", () => {
    expect(fmtDate("2026-03-15")).toBe("15/03/2026");
  });
});
