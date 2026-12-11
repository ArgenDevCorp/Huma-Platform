/**
 * Settings hub: which groups and sections the caller sees and edits. Pure (no React), so the
 * layout nav, each group page and the in-module "Configurar" buttons share one source of truth.
 * UI gating only: every server function checks the role and the module access again.
 */
import type { MemberRole } from "@/lib/admin/types";
import { holidayAccess } from "@/lib/holidays/access";
import { agreementAccess } from "@/lib/labor-agreements/access";
import type { ModuleAccess } from "@/lib/people/types";

export const SETTINGS_GROUP_IDS = [
  "company",
  "structure",
  "calendar",
  "notifications",
  "portal",
  "absences",
  "onboarding",
  "surveys",
  "recruiting",
] as const;
export type SettingsGroupId = (typeof SETTINGS_GROUP_IDS)[number];

/**
 * Nav headings, in order. Personal preferences (theme, language, menu) live in "Mi cuenta"
 * (`/dashboard/account`, PL-08/OPS-13): Ajustes is only for the company and its modules.
 */
export const SETTINGS_NAV_SECTIONS = ["company", "modules"] as const;
export type SettingsNavSection = (typeof SETTINGS_NAV_SECTIONS)[number];

export type SettingsSectionId =
  | "company"
  | "sandbox"
  | "structure"
  | "holidays"
  | "agreements"
  | "automations"
  | "leaderAlerts"
  | "portalDirectory"
  | "absenceTypes"
  | "absenceRequests"
  | "coverage"
  | "buddyKit"
  | "pulses"
  | "onboardingChecklist"
  | "onboardingTaskMail"
  | "offboardingChecklist"
  | "surveysLifecycle"
  | "recruiting";

export const SETTINGS_GROUPS: ReadonlyArray<{
  id: SettingsGroupId;
  nav: SettingsNavSection;
  sections: readonly SettingsSectionId[];
}> = [
  { id: "company", nav: "company", sections: ["company", "sandbox"] },
  { id: "structure", nav: "company", sections: ["structure"] },
  { id: "calendar", nav: "company", sections: ["holidays", "agreements"] },
  { id: "notifications", nav: "company", sections: ["automations", "leaderAlerts"] },
  // Employee portal: directory fields and the calendar's absences (owner/admin).
  { id: "portal", nav: "company", sections: ["portalDirectory"] },
  {
    id: "absences",
    nav: "modules",
    sections: ["absenceTypes", "absenceRequests", "coverage"],
  },
  // PL-07: the checklist templates of both modules live here (offboarding viewers see the group
  // for its offboarding template only).
  {
    id: "onboarding",
    nav: "modules",
    sections: [
      "onboardingChecklist",
      "onboardingTaskMail",
      "buddyKit",
      "pulses",
      "offboardingChecklist",
    ],
  },
  { id: "surveys", nav: "modules", sections: ["surveysLifecycle"] },
  { id: "recruiting", nav: "modules", sections: ["recruiting"] },
];

export type SettingsCtx = {
  role: MemberRole | undefined;
  access: ModuleAccess;
  /** Selección settings of the company; null while not loaded, on error, or for non-admins. */
  recruiting: { enabled: boolean; hasData: boolean } | null;
};

export type Gate = { see: boolean; edit: boolean };

/** Modules whose viewers see departments and locations (same as `listCatalogFn`). */
const CATALOG_VIEW = ["payroll", "records", "onboarding", "offboarding"] as const;

/** `edit` only counts where the section is visible. */
const gate = (see: boolean, edit: boolean): Gate => ({ see, edit: see && edit });

/**
 * Same rules the single settings page used before the split. `edit` is the section's primary
 * edit right (it decides the "Configurar" buttons); secondary rights such as a location's
 * province (absences edit) stay inside the section.
 */
export function settingsSections({
  role,
  access,
  recruiting,
}: SettingsCtx): Record<SettingsSectionId, Gate> {
  const isOrgAdmin = role === "owner" || role === "admin";
  const holidays = holidayAccess(access);
  const agreements = agreementAccess(access);
  const onboarding = access.onboarding !== "none";
  const absences = access.absences !== "none";
  return {
    company: gate(isOrgAdmin, isOrgAdmin),
    sandbox: gate(role === "owner", role === "owner"),
    structure: gate(
      CATALOG_VIEW.some((m) => access[m] !== "none"),
      access.payroll === "edit",
    ),
    holidays: gate(holidays.canView, holidays.canEdit),
    agreements: gate(agreements.canView, agreements.canEdit),
    // Automation rows: owner/admin; the preboarding notice opt-in: anyone with onboarding view.
    automations: gate(isOrgAdmin || onboarding, isOrgAdmin),
    leaderAlerts: gate(isOrgAdmin, isOrgAdmin),
    portalDirectory: gate(isOrgAdmin, isOrgAdmin),
    absenceTypes: gate(absences, access.absences === "edit"),
    absenceRequests: gate(absences, access.absences === "edit"),
    coverage: gate(absences, access.absences === "edit"),
    buddyKit: gate(onboarding, access.onboarding === "edit"),
    pulses: gate(onboarding, access.onboarding === "edit"),
    onboardingChecklist: gate(onboarding, access.onboarding === "edit"),
    // Mail to the responsible of an onboarding task: an email automation (owner/admin edit).
    onboardingTaskMail: gate(onboarding, isOrgAdmin),
    offboardingChecklist: gate(access.offboarding !== "none", access.offboarding === "edit"),
    // OPS-11: the automatic onboarding and exit surveys (same rights as the server functions).
    surveysLifecycle: gate(access.surveys !== "none", access.surveys === "edit"),
    // B12: with the pilot off only the data requests stay, while the company still has data.
    recruiting: gate(
      isOrgAdmin && !!recruiting && (recruiting.enabled || recruiting.hasData),
      isOrgAdmin && !!recruiting?.enabled,
    ),
  };
}

export type SettingsGroup = Gate & {
  id: SettingsGroupId;
  nav: SettingsNavSection;
  sections: Record<SettingsSectionId, Gate>;
};

/** Every group in nav order; a group is seen (edited) when any of its sections is. */
export function settingsGroups(ctx: SettingsCtx): SettingsGroup[] {
  const sections = settingsSections(ctx);
  return SETTINGS_GROUPS.map((group) => ({
    id: group.id,
    nav: group.nav,
    see: group.sections.some((s) => sections[s].see),
    edit: group.sections.some((s) => sections[s].edit),
    sections,
  }));
}

export const settingsGroupPath = (id: SettingsGroupId) => `/dashboard/settings/${id}` as const;

/** Anchors of the single settings page that links (and mails already sent) still carry. */
export const LEGACY_SETTINGS_HASH: Readonly<
  Record<string, { group: SettingsGroupId; hash?: string }>
> = {
  recruiting: { group: "recruiting" },
};

/** Personal preferences and account security (PL-08/OPS-13): always reachable. */
export const ACCOUNT_PATH = "/dashboard/account" as const;

/**
 * Where `/dashboard/settings` (the index) sends the user: a legacy anchor wins, otherwise the
 * first visible group; someone who sees no group goes to "Mi cuenta" (never back to the index,
 * so a page gate that redirects to the index cannot loop).
 */
export function settingsIndexTarget(
  hash: string,
  groups: Pick<SettingsGroup, "id" | "see">[],
): { to: string; hash?: string } {
  const legacy = LEGACY_SETTINGS_HASH[hash.replace(/^#/, "")];
  if (legacy) return { to: settingsGroupPath(legacy.group), hash: legacy.hash };
  const first = groups.find((g) => g.see)?.id;
  return { to: first ? settingsGroupPath(first) : ACCOUNT_PATH };
}

/**
 * Whether the sidebar shows "Ajustes": owners and admins always (Empresa), anyone else only with
 * a group to see. The Selección group needs owner/admin, so its settings are not needed here.
 */
export function settingsNavVisible(access: ModuleAccess, isOrgAdmin: boolean): boolean {
  if (isOrgAdmin) return true;
  return settingsGroups({ role: undefined, access, recruiting: null }).some((g) => g.see);
}
