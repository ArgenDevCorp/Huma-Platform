/** Columns of the "Personas" list per view (B22 decision 4) and visibility (decision 13). */
import type { PeopleView } from "./schemas";
import type { PeopleSortKey } from "./list-search";
import type { PeopleVisibility } from "./visibility";

export type PeopleColumnKey =
  | "fileNumber"
  | "name"
  | "position"
  | "department"
  | "country"
  | "modality"
  | "hireDate"
  | "birthday"
  | "lead"
  | "workEmail"
  | "exitDate"
  | "tenure"
  | "personalEmail"
  | "exitType"
  | "reason"
  | "rehireable"
  | "lifecycle";

export type PeopleColumn = { key: PeopleColumnKey; labelKey: string; sortKey: PeopleSortKey };

const DEF: Record<PeopleColumnKey, PeopleColumn> = {
  fileNumber: {
    key: "fileNumber",
    labelKey: "peopleList.columns.fileNumber",
    sortKey: "fileNumber",
  },
  name: { key: "name", labelKey: "peopleList.columns.name", sortKey: "name" },
  position: { key: "position", labelKey: "peopleList.columns.position", sortKey: "position" },
  department: {
    key: "department",
    labelKey: "peopleList.columns.department",
    sortKey: "department",
  },
  country: { key: "country", labelKey: "peopleList.columns.country", sortKey: "country" },
  modality: { key: "modality", labelKey: "peopleList.columns.modality", sortKey: "modality" },
  hireDate: { key: "hireDate", labelKey: "peopleList.columns.hireDate", sortKey: "hireDate" },
  birthday: { key: "birthday", labelKey: "peopleList.columns.birthday", sortKey: "birthday" },
  lead: { key: "lead", labelKey: "peopleList.columns.lead", sortKey: "lead" },
  workEmail: { key: "workEmail", labelKey: "peopleList.columns.workEmail", sortKey: "workEmail" },
  exitDate: { key: "exitDate", labelKey: "peopleList.columns.exitDate", sortKey: "exitDate" },
  tenure: { key: "tenure", labelKey: "peopleList.columns.tenure", sortKey: "tenure" },
  personalEmail: {
    key: "personalEmail",
    labelKey: "peopleList.columns.personalEmail",
    sortKey: "personalEmail",
  },
  exitType: { key: "exitType", labelKey: "peopleList.columns.exitType", sortKey: "exitType" },
  reason: { key: "reason", labelKey: "peopleList.columns.reason", sortKey: "reason" },
  rehireable: {
    key: "rehireable",
    labelKey: "peopleList.columns.rehireable",
    sortKey: "rehireable",
  },
  lifecycle: { key: "lifecycle", labelKey: "peopleList.columns.lifecycle", sortKey: "lifecycle" },
};

const CURRENT: PeopleColumnKey[] = [
  "fileNumber",
  "name",
  "position",
  "department",
  "country",
  "modality",
  "hireDate",
  "birthday",
  "lead",
  "workEmail",
  "lifecycle",
];

const BY_VIEW: Record<PeopleView, PeopleColumnKey[]> = {
  current: CURRENT,
  upcoming: CURRENT,
  exits: [
    "fileNumber",
    "name",
    "position",
    "department",
    "hireDate",
    "exitDate",
    "tenure",
    "personalEmail",
    "exitType",
    "reason",
    "rehireable",
    "lifecycle",
  ],
  history: [
    "fileNumber",
    "name",
    "position",
    "department",
    "hireDate",
    "exitDate",
    "tenure",
    "workEmail",
    "personalEmail",
    "lifecycle",
  ],
  all: ["fileNumber", "name", "position", "department", "country", "hireDate", "lifecycle"],
};

export const EXIT_DETAIL_COLUMNS: ReadonlySet<PeopleColumnKey> = new Set([
  "exitType",
  "reason",
  "rehireable",
]);

export function peopleColumns(
  view: PeopleView,
  v: Pick<PeopleVisibility, "exitDetails">,
): PeopleColumn[] {
  return BY_VIEW[view]
    .filter((k) => v.exitDetails || !EXIT_DETAIL_COLUMNS.has(k))
    .map((k) => DEF[k]);
}
