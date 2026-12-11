import { describe, expect, it } from "vitest";
import type { MemberRole } from "@/lib/admin/types";
import { APP_MODULES, type AccessLevel, type ModuleAccess } from "@/lib/people/types";
import {
  ACCOUNT_PATH,
  LEGACY_SETTINGS_HASH,
  SETTINGS_GROUP_IDS,
  settingsGroups,
  settingsIndexTarget,
  settingsSections,
  type SettingsCtx,
  type SettingsGroupId,
} from "./groups";

const none = Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess;
const acc = (over: Partial<ModuleAccess> = {}): ModuleAccess => ({ ...none, ...over });
const ctx = (
  role: MemberRole | undefined,
  over: Partial<ModuleAccess> = {},
  recruiting: SettingsCtx["recruiting"] = null,
): SettingsCtx => ({ role, access: acc(over), recruiting });

const visible = (c: SettingsCtx) =>
  settingsGroups(c)
    .filter((g) => g.see)
    .map((g) => g.id);
const editable = (c: SettingsCtx) =>
  settingsGroups(c)
    .filter((g) => g.edit)
    .map((g) => g.id);

/**
 * The visibility rules of the single settings page before the split (dashboard.settings.tsx on
 * develop), written out again as the oracle: the hub must not change who sees what.
 */
function legacyPage({ role, access: a, recruiting }: SettingsCtx) {
  const isOrgAdmin = role === "owner" || role === "admin";
  return {
    company: isOrgAdmin,
    automations: isOrgAdmin || a.onboarding !== "none",
    leaderAlerts: isOrgAdmin,
    recruiting: isOrgAdmin && !!recruiting && (recruiting.enabled || recruiting.hasData),
    sandbox: role === "owner",
    structure: ["payroll", "records", "onboarding", "offboarding"].some(
      (m) => a[m as keyof ModuleAccess] !== "none",
    ),
    holidays: a.calendar !== "none" || a.absences !== "none",
    agreements: a.absences !== "none" || a.payroll !== "none" || a.records !== "none",
    buddyKit: a.onboarding !== "none",
    pulses: a.onboarding !== "none",
    // PL-07 (new sections): each checklist template with its module's view.
    onboardingChecklist: a.onboarding !== "none",
    offboardingChecklist: a.offboarding !== "none",
    absenceTypes: a.absences !== "none",
    absenceRequests: a.absences !== "none",
    coverage: a.absences !== "none",
  };
}

const ROLES: (MemberRole | undefined)[] = ["owner", "admin", "leader", "member", undefined];
const LEVELS: AccessLevel[] = ["none", "view", "edit"];
const RECRUITING: SettingsCtx["recruiting"][] = [
  null,
  { enabled: true, hasData: true },
  { enabled: false, hasData: true },
  { enabled: false, hasData: false },
];
const RELEVANT = [
  "payroll",
  "records",
  "onboarding",
  "offboarding",
  "calendar",
  "absences",
] as const;

function* matrix(): Generator<SettingsCtx> {
  const combos = LEVELS.length ** RELEVANT.length;
  for (const role of ROLES) {
    for (let n = 0; n < combos; n++) {
      const over: Partial<ModuleAccess> = {};
      let k = n;
      for (const m of RELEVANT) {
        over[m] = LEVELS[k % LEVELS.length];
        k = Math.floor(k / LEVELS.length);
      }
      for (const recruiting of RECRUITING) yield ctx(role, over, recruiting);
    }
  }
}

describe("settingsSections", () => {
  it("keeps the exact visibility of every section of the old single page", () => {
    let checked = 0;
    for (const c of matrix()) {
      const got = settingsSections(c);
      const want = legacyPage(c);
      for (const [id, see] of Object.entries(want)) {
        expect([id, got[id as keyof typeof got].see]).toEqual([id, see]);
      }
      checked++;
    }
    expect(checked).toBe(ROLES.length * 3 ** RELEVANT.length * RECRUITING.length);
  });

  it("never lets a section be edited without being seen", () => {
    for (const c of matrix()) {
      for (const gate of Object.values(settingsSections(c))) {
        if (gate.edit) expect(gate.see).toBe(true);
      }
    }
  });

  it("uses the primary edit right of each section", () => {
    const s = settingsSections(ctx("member", { payroll: "view", absences: "edit" }));
    // A location's province is editable with absences edit, but areas and sites are not.
    expect(s.structure).toEqual({ see: true, edit: false });
    expect(s.holidays.edit).toBe(true);
    expect(s.agreements.edit).toBe(true);
    expect(settingsSections(ctx("member", { calendar: "edit" })).agreements).toEqual({
      see: false,
      edit: false,
    });
    expect(settingsSections(ctx("member", { payroll: "edit" })).holidays).toEqual({
      see: false,
      edit: false,
    });
  });
});

describe("settingsGroups", () => {
  it("lists the groups in nav order", () => {
    expect(settingsGroups(ctx("owner")).map((g) => g.id)).toEqual([...SETTINGS_GROUP_IDS]);
  });

  it("shows a plain member no group: the preferences live in Mi cuenta (PL-08)", () => {
    expect(visible(ctx("member"))).toEqual([]);
    expect(editable(ctx("member"))).toEqual([]);
    expect(visible(ctx(undefined))).toEqual([]);
    expect(SETTINGS_GROUP_IDS).not.toContain("preferences");
  });

  it("Encuestas: seen with surveys view, edited with surveys edit (OPS-11)", () => {
    expect(visible(ctx("member", { surveys: "view" }))).toEqual(["surveys"]);
    expect(editable(ctx("member", { surveys: "view" }))).toEqual([]);
    expect(editable(ctx("member", { surveys: "edit" }))).toEqual(["surveys"]);
    expect(visible(ctx("admin"))).not.toContain("surveys");
  });

  it("owner with everything and the Selección pilot on", () => {
    const all = Object.fromEntries(APP_MODULES.map((m) => [m, "edit"])) as ModuleAccess;
    const c = ctx("owner", all, { enabled: true, hasData: true });
    expect(visible(c)).toEqual([...SETTINGS_GROUP_IDS]);
    expect(editable(c)).toEqual([...SETTINGS_GROUP_IDS]);
  });

  it("admin sees company and notices but not the owner-only sandbox section", () => {
    const groups = settingsGroups(ctx("admin"));
    const company = groups.find((g) => g.id === "company")!;
    expect(company.see && company.edit).toBe(true);
    expect(company.sections.sandbox.see).toBe(false);
    expect(visible(ctx("admin"))).toEqual(["company", "notifications", "portal"]);
  });

  it("portal directory settings: owners and admins only, never by module access", () => {
    expect(editable(ctx("owner"))).toContain("portal");
    expect(editable(ctx("admin"))).toContain("portal");
    expect(visible(ctx("member", { home: "edit", records: "edit" }))).not.toContain("portal");
  });

  it("absences view only: sees Calendario laboral and Ausencias, edits neither", () => {
    const c = ctx("member", { absences: "view" });
    expect(visible(c)).toEqual(["calendar", "absences"]);
    expect(editable(c)).toEqual([]);
  });

  it("absences edit: Configurar on Ausencias and Calendario laboral", () => {
    const c = ctx("leader", { absences: "edit" });
    expect(editable(c)).toEqual(["calendar", "absences"]);
  });

  it("onboarding view: sees notices (personal opt-in), structure and onboarding read-only", () => {
    const c = ctx("member", { onboarding: "view" });
    expect(visible(c)).toEqual(["structure", "notifications", "onboarding"]);
    expect(editable(c)).toEqual([]);
    expect(editable(ctx("member", { onboarding: "edit" }))).toEqual(["onboarding"]);
  });

  it("PL-07: offboarding users reach the Onboarding group for the offboarding template only", () => {
    const view = settingsGroups(ctx("member", { offboarding: "view" })).find(
      (g) => g.id === "onboarding",
    )!;
    expect(view.see).toBe(true);
    expect(view.edit).toBe(false);
    expect(view.sections.offboardingChecklist).toEqual({ see: true, edit: false });
    expect(view.sections.onboardingChecklist.see).toBe(false);
    expect(view.sections.buddyKit.see).toBe(false);
    const edit = settingsSections(ctx("member", { offboarding: "edit", onboarding: "view" }));
    expect(edit.offboardingChecklist).toEqual({ see: true, edit: true });
    expect(edit.onboardingChecklist).toEqual({ see: true, edit: false });
  });

  it("structure is edited with payroll edit only", () => {
    // Payroll sees the labor agreements (Calendario laboral) but editing them needs absences.
    expect(editable(ctx("member", { payroll: "edit" }))).toEqual(["structure"]);
    expect(visible(ctx("member", { payroll: "edit" }))).toEqual(["structure", "calendar"]);
    expect(editable(ctx("member", { records: "edit" }))).toEqual([]);
  });

  it.each([
    ["owner", null, false, false],
    ["owner", { enabled: true, hasData: false }, true, true],
    ["admin", { enabled: true, hasData: true }, true, true],
    ["admin", { enabled: false, hasData: true }, true, false],
    ["admin", { enabled: false, hasData: false }, false, false],
    // A recruiting member who is not admin never sees the group (the server returns null).
    ["member", { enabled: true, hasData: true }, false, false],
    ["leader", { enabled: true, hasData: true }, false, false],
  ] as const)("Selección for %s with %j: see %s, edit %s", (role, recruiting, see, edit) => {
    const group = settingsGroups(ctx(role, { recruiting: "edit" }, recruiting)).find(
      (g) => g.id === "recruiting",
    )!;
    expect({ see: group.see, edit: group.edit }).toEqual({ see, edit });
  });
});

describe("settingsIndexTarget", () => {
  const groups = (ids: SettingsGroupId[]) =>
    SETTINGS_GROUP_IDS.map((id) => ({ id, see: ids.includes(id) }));

  it("sends the legacy #recruiting anchor (links and mails already sent) to Selección", () => {
    expect(settingsIndexTarget("recruiting", groups([]))).toEqual({
      to: "/dashboard/settings/recruiting",
      hash: undefined,
    });
    expect(settingsIndexTarget("#recruiting", groups([])).to).toBe(
      "/dashboard/settings/recruiting",
    );
  });

  it("otherwise goes to the first visible group", () => {
    expect(settingsIndexTarget("", groups(["company", "absences"]))).toEqual({
      to: "/dashboard/settings/company",
    });
    expect(settingsIndexTarget("", groups(["absences"]))).toEqual({
      to: "/dashboard/settings/absences",
    });
  });

  it("sends someone without groups to Mi cuenta, never back to the index", () => {
    expect(settingsIndexTarget("", groups([]))).toEqual({ to: ACCOUNT_PATH });
    expect(settingsIndexTarget("unknown", groups([]))).toEqual({ to: "/dashboard/account" });
  });

  it("only maps anchors that existed on the single page", () => {
    expect(Object.keys(LEGACY_SETTINGS_HASH)).toEqual(["recruiting"]);
  });
});
