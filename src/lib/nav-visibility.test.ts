import { describe, expect, it } from "vitest";
import { isMenuItemShown, type NavVisibilityCtx } from "@/lib/nav-visibility";
import type { ModuleAccess } from "@/lib/people/types";

const all = (level: "none" | "view" | "edit") =>
  new Proxy({}, { get: () => level }) as unknown as ModuleAccess;

const ctx = (over: Partial<NavVisibilityCtx> = {}): NavVisibilityCtx => ({
  access: all("edit"),
  isOrgAdmin: true,
  payslipsOn: true,
  recruitingOn: true,
  ...over,
});

describe("isMenuItemShown", () => {
  it("hides Recibos and Selección while their feature switch is off", () => {
    expect(isMenuItemShown("payslips", ctx())).toBe(true);
    expect(isMenuItemShown("payslips", ctx({ payslipsOn: false }))).toBe(false);
    expect(isMenuItemShown("recruiting", ctx())).toBe(true);
    expect(isMenuItemShown("recruiting", ctx({ recruitingOn: false }))).toBe(false);
  });
  it("keeps Inicio and Ajustes for everyone and Administración for owners and admins", () => {
    const none = ctx({ access: all("none"), isOrgAdmin: false });
    expect(isMenuItemShown("overview", none)).toBe(true);
    expect(isMenuItemShown("settings", none)).toBe(true);
    expect(isMenuItemShown("admin", none)).toBe(false);
    expect(isMenuItemShown("absences", none)).toBe(false);
    expect(isMenuItemShown("recruiting", none)).toBe(false);
  });
});
