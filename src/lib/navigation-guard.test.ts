import { describe, expect, it } from "vitest";
import { leavesPage } from "./navigation-guard";

describe("leavesPage", () => {
  const edit = { pathname: "/dashboard/recruiting/jobs/j1/edit" };
  it("ignores a change of tab on the same page (drafts stay mounted)", () => {
    expect(leavesPage(edit, { pathname: "/dashboard/recruiting/jobs/j1/edit" })).toBe(false);
  });
  it("blocks leaving the page or opening another vacancy", () => {
    expect(leavesPage(edit, { pathname: "/dashboard/recruiting/jobs" })).toBe(true);
    expect(leavesPage(edit, { pathname: "/dashboard/recruiting/jobs/j2/edit" })).toBe(true);
  });
  it("blocks when a location is unknown", () => {
    expect(leavesPage(undefined, edit)).toBe(true);
  });
});
