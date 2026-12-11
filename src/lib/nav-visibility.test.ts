import { describe, expect, it } from "vitest";
import { isMenuItemShown, type NavVisibilityCtx } from "@/lib/nav-visibility";
import { APP_MODULES, type ModuleAccess } from "@/lib/people/types";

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
  it("keeps Inicio for everyone and Administración for owners and admins", () => {
    const none = ctx({ access: all("none"), isOrgAdmin: false });
    expect(isMenuItemShown("overview", none)).toBe(true);
    expect(isMenuItemShown("admin", none)).toBe(false);
    expect(isMenuItemShown("absences", none)).toBe(false);
    expect(isMenuItemShown("recruiting", none)).toBe(false);
  });
});

describe("Ajustes in the menu (PL-08: preferences moved to Mi cuenta)", () => {
  const access = (over: Partial<ModuleAccess> = {}): ModuleAccess => ({
    ...(Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess),
    ...over,
  });
  const shown = (over: Partial<ModuleAccess>, isOrgAdmin = false) =>
    isMenuItemShown("settings", ctx({ access: access(over), isOrgAdmin }));
  it("is hidden for someone who sees no settings group", () => {
    expect(shown({})).toBe(false);
    expect(shown({ documents: "edit", templates: "edit", analytics: "edit" })).toBe(false);
  });
  it("is shown to owners and admins (Empresa) and to anyone with a group", () => {
    expect(shown({}, true)).toBe(true);
    expect(shown({ absences: "view" })).toBe(true);
    expect(shown({ surveys: "view" })).toBe(true);
    expect(shown({ onboarding: "view" })).toBe(true);
  });
});

describe("Novedades in the menu", () => {
  const access = (home: "none" | "view" | "edit"): ModuleAccess => ({
    ...(Object.fromEntries(APP_MODULES.map((m) => [m, "edit"])) as ModuleAccess),
    home,
  });
  it("shows to owners/admins and to Inicio edit only", () => {
    expect(isMenuItemShown("news", ctx({ access: access("none"), isOrgAdmin: true }))).toBe(true);
    expect(isMenuItemShown("news", ctx({ access: access("edit"), isOrgAdmin: false }))).toBe(true);
    expect(isMenuItemShown("news", ctx({ access: access("view"), isOrgAdmin: false }))).toBe(false);
  });
});
