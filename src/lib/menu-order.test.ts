import { describe, expect, it } from "vitest";
import { migrateMenuOrder, withMissingMenuItems, type MenuItem } from "./menu-order";

const i = (id: string, enabled?: boolean): MenuItem => ({
  id,
  label: id,
  ...(enabled === undefined ? {} : { enabled }),
});

describe("migrateMenuOrder", () => {
  it("merges payroll and records into people at the first position", () => {
    expect(
      migrateMenuOrder([i("overview"), i("payroll"), i("x"), i("records")]).map((o) => o.id),
    ).toEqual(["overview", "people", "x"]);
    expect(migrateMenuOrder([i("records"), i("overview"), i("payroll")]).map((o) => o.id)).toEqual([
      "people",
      "overview",
    ]);
  });
  it("leaves other orders alone and is idempotent", () => {
    const order = [i("overview"), i("settings")];
    expect(migrateMenuOrder(order)).toBe(order);
    const once = migrateMenuOrder([i("payroll"), i("records")]);
    expect(migrateMenuOrder(once)).toEqual(once);
  });
  it("keeps people visible if one was visible, hidden if both were hidden", () => {
    expect(migrateMenuOrder([i("payroll", false), i("records")])[0].enabled).toBeUndefined();
    expect(migrateMenuOrder([i("payroll", false), i("records", false)])[0].enabled).toBe(false);
  });
  it("drops malformed entries of a tampered saved order instead of throwing", () => {
    const tampered: unknown[] = [null, 3, "payroll", { label: "x" }, i("overview"), i("records")];
    expect(migrateMenuOrder(tampered).map((o) => o.id)).toEqual(["overview", "people"]);
    expect(migrateMenuOrder([null, i("overview")]).map((o) => o.id)).toEqual(["overview"]);
  });
  it("drops the old ids when people already exists", () => {
    expect(migrateMenuOrder([i("payroll"), i("people", false), i("records")])).toEqual([
      i("people", false),
    ]);
  });
});

describe("withMissingMenuItems", () => {
  const defaults = ["overview", "people", "recruiting", "org-chart", "documents", "settings"].map(
    (id) => ({ id, label: id }),
  );
  it("adds items missing from a saved order after their closest default predecessor", () => {
    const saved = [i("documents"), i("people", false), i("overview"), i("settings")];
    const merged = withMissingMenuItems(saved, defaults);
    expect(merged.map((o) => o.id)).toEqual([
      "documents",
      "people",
      "recruiting",
      "org-chart",
      "overview",
      "settings",
    ]);
    // New items are visible; saved choices are kept.
    expect(merged.find((o) => o.id === "recruiting")?.enabled).toBeUndefined();
    expect(merged.find((o) => o.id === "people")?.enabled).toBe(false);
  });
  it("puts a missing first item first and leaves complete orders alone", () => {
    expect(withMissingMenuItems([i("people")], defaults.slice(0, 2)).map((o) => o.id)).toEqual([
      "overview",
      "people",
    ]);
    const full = defaults.map((d) => i(d.id));
    expect(withMissingMenuItems(full, defaults)).toBe(full);
  });
  it("keeps saved ids the defaults no longer have", () => {
    expect(withMissingMenuItems([i("x")], [{ id: "overview" }]).map((o) => o.id)).toEqual([
      "overview",
      "x",
    ]);
  });
});
