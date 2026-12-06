import { describe, expect, it } from "vitest";
import { migrateMenuOrder, type MenuItem } from "./menu-order";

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
