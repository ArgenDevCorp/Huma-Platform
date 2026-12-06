import { describe, expect, it } from "vitest";
import { daysBetween, seniorityDays, statusAt } from "./status-at";

describe("statusAt", () => {
  const emp = { hireDate: "2020-01-01", exitDate: null };
  it("before hire", () => expect(statusAt("2019-12-31", emp)).toBe("not_hired"));
  it("active", () => expect(statusAt("2020-01-01", emp)).toBe("employed"));
  it("exited", () =>
    expect(statusAt("2024-06-01", { hireDate: "2020-01-01", exitDate: "2024-05-31" })).toBe(
      "exited",
    ));
  it("future exit: still employed before it", () =>
    expect(statusAt("2024-05-30", { hireDate: "2020-01-01", exitDate: "2024-05-31" })).toBe(
      "employed",
    ));
  it("rehire: exited between the old exit and the reactivation", () => {
    const spans = [{ exitDate: "2022-01-01", reactivatedOn: "2023-01-01" }];
    expect(statusAt("2021-12-31", emp, spans)).toBe("employed");
    expect(statusAt("2022-06-01", emp, spans)).toBe("exited");
    expect(statusAt("2023-01-01", emp, spans)).toBe("employed");
  });
});

describe("seniority", () => {
  it("counts calendar days", () => {
    expect(daysBetween("2024-02-28", "2024-03-01")).toBe(2);
    expect(seniorityDays("2019-01-01", "2020-01-01")).toBe(0);
    expect(seniorityDays("2021-01-01", "2020-01-01")).toBe(366);
  });
});
