/**
 * Profile tabs registry (B22 decisions 26 and 27). A block that adds a tab adds one entry here
 * and one file in src/components/person/tabs/ (the coordinator serializes edits to this file).
 * Reserved ids: history (B19), compensation (B19 B), payslips (B15).
 */
import type { ModuleAccess } from "@/lib/people/types";
import { hasAny } from "@/lib/people/visibility";

export type PersonTabId =
  | "summary"
  | "personal"
  | "documents"
  | "absences"
  | "onboarding"
  | "history"
  | "compensation"
  | "payslips";

export type PersonTabDef = {
  id: PersonTabId;
  labelKey: string;
  order: number;
  visible: (access: ModuleAccess) => boolean;
};

export const PERSON_TABS: PersonTabDef[] = [
  {
    id: "summary",
    labelKey: "personPage.tabs.summary",
    order: 10,
    visible: (a) => hasAny(a, ["payroll", "records"], "view"),
  },
  {
    id: "personal",
    labelKey: "personPage.tabs.personal",
    order: 20,
    visible: (a) => hasAny(a, ["records"], "view"),
  },
  {
    id: "documents",
    labelKey: "personPage.tabs.documents",
    order: 30,
    visible: (a) => hasAny(a, ["records"], "view"),
  },
  {
    id: "absences",
    labelKey: "personPage.tabs.absences",
    order: 40,
    visible: (a) => hasAny(a, ["absences"], "view"),
  },
  {
    id: "onboarding",
    labelKey: "personPage.tabs.onboarding",
    order: 50,
    visible: (a) => hasAny(a, ["onboarding", "offboarding"], "view"),
  },
  {
    id: "history",
    labelKey: "personPage.tabs.history",
    order: 60,
    visible: (a) => hasAny(a, ["records", "payroll"], "view"),
  },
  {
    id: "compensation",
    labelKey: "personPage.tabs.compensation",
    order: 70,
    visible: (a) => hasAny(a, ["payroll"], "edit"),
  },
  {
    // B15: payslips:view (never documents or payroll), decision 33.
    id: "payslips",
    labelKey: "personPage.tabs.payslips",
    order: 80,
    visible: (a) => hasAny(a, ["payslips"], "view"),
  },
];

export function visiblePersonTabs(access: ModuleAccess): PersonTabDef[] {
  return PERSON_TABS.filter((t) => t.visible(access)).sort((a, b) => a.order - b.order);
}

/** Unknown or hidden tabs fall back to `summary`. */
export function resolvePersonTab(requested: string | undefined, access: ModuleAccess): PersonTabId {
  return visiblePersonTabs(access).find((t) => t.id === requested)?.id ?? "summary";
}
