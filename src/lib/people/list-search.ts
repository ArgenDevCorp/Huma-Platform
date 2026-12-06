/** "Personas" list state in the URL (B22 decision 5): parse, defaults and server input. */
import {
  EXIT_TYPES,
  LIFECYCLES,
  WORK_MODALITIES,
  type ExitType,
  type Lifecycle,
  type WorkModality,
} from "./types";
import {
  PEOPLE_VIEWS,
  type ExportPeopleInput,
  type PeoplePageInput,
  type PeopleView,
} from "./schemas";

export const PEOPLE_PAGE_SIZE = 25;

export const PEOPLE_SORT_KEYS = [
  "name",
  "position",
  "department",
  "country",
  "hireDate",
  "exitDate",
  "tenure",
  "fileNumber",
  "modality",
  "birthday",
  "lead",
  "workEmail",
  "personalEmail",
  "exitType",
  "reason",
  "rehireable",
  "lifecycle",
] as const;
export type PeopleSortKey = (typeof PEOPLE_SORT_KEYS)[number];

export type PeopleSearch = {
  view: PeopleView;
  q: string;
  page: number;
  sort?: PeopleSortKey;
  dir?: "asc" | "desc";
  dept?: string;
  position?: string;
  country?: string;
  modality?: WorkModality;
  joinedYear?: number;
  lifecycle?: Lifecycle;
  exitType?: ExitType;
  reason?: string;
};

/** Filters each view accepts (decision 4). */
export const VIEW_FILTERS: Record<PeopleView, readonly (keyof PeopleSearch)[]> = {
  current: ["dept", "position", "country", "modality", "joinedYear"],
  upcoming: ["dept", "position", "country", "modality", "joinedYear"],
  exits: ["dept", "position", "lifecycle", "joinedYear", "exitType", "reason"],
  history: ["dept", "position", "lifecycle", "joinedYear"],
  all: ["dept", "position", "country", "lifecycle", "joinedYear"],
};

const str = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
const oneOf = <T extends string>(v: unknown, list: readonly T[]) =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined;
const int = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) ? n : undefined;
};

/** Never throws: invalid values fall back to defaults. */
export function parsePeopleSearch(raw: Record<string, unknown>): PeopleSearch {
  const view = oneOf(raw.view, PEOPLE_VIEWS) ?? "current";
  const page = int(raw.page);
  const year = int(raw.joinedYear);
  const out: PeopleSearch = {
    view,
    q: typeof raw.q === "string" ? raw.q.slice(0, 100) : "",
    page: page && page >= 1 ? page : 1,
  };
  const sort = oneOf(raw.sort, PEOPLE_SORT_KEYS);
  if (sort) {
    out.sort = sort;
    out.dir = raw.dir === "desc" ? "desc" : "asc";
  }
  const filters: Partial<PeopleSearch> = {
    dept: str(raw.dept, 120),
    position: str(raw.position, 120),
    country: str(raw.country, 120),
    modality: oneOf(raw.modality, WORK_MODALITIES),
    joinedYear: year && year >= 1900 && year <= 2100 ? year : undefined,
    lifecycle: oneOf(raw.lifecycle, LIFECYCLES),
    exitType: oneOf(raw.exitType, EXIT_TYPES),
    reason: str(raw.reason, 120),
  };
  for (const key of VIEW_FILTERS[view]) {
    const value = filters[key];
    if (value !== undefined) Object.assign(out, { [key]: value });
  }
  return out;
}

/** Default order per view (decision 4): file number in `all`, name elsewhere. */
export function defaultSort(view: PeopleView): { key: PeopleSortKey; asc: boolean } {
  return { key: view === "all" ? "fileNumber" : "name", asc: true };
}

/** Sort keys that reveal exit details (the server answers 403 without them, decision 13). */
const EXIT_SORT_KEYS: ReadonlySet<PeopleSortKey> = new Set(["exitType", "reason", "rehireable"]);

/**
 * Server input for the list. Without `exitDetails` (e.g. a shared link opened by someone with
 * only records:view) the exit filters and sorts are dropped instead of failing with 403.
 */
export function toPeopleQuery(search: PeopleSearch, exitDetails = true): ExportPeopleInput {
  const allowed = new Set(VIEW_FILTERS[search.view]);
  const pick = <K extends keyof PeopleSearch>(k: K) => (allowed.has(k) ? search[k] : undefined);
  const filters: NonNullable<ExportPeopleInput["filters"]> = {};
  const dept = pick("dept");
  if (dept) filters.departmentName = dept as string;
  const position = pick("position");
  if (position) filters.position = position as string;
  const country = pick("country");
  if (country) filters.country = country as string;
  const modality = pick("modality");
  if (modality) filters.modality = modality as WorkModality;
  const joinedYear = pick("joinedYear");
  if (joinedYear) filters.joinedYear = joinedYear as number;
  const lifecycle = pick("lifecycle");
  if (lifecycle) filters.lifecycle = lifecycle as Lifecycle;
  if (search.view === "exits" && exitDetails) {
    const exitType = pick("exitType");
    if (exitType) filters.exitType = exitType as ExitType;
    const reason = pick("reason");
    if (reason) filters.reason = reason as string;
  }
  const sort =
    search.sort && (exitDetails || !EXIT_SORT_KEYS.has(search.sort))
      ? { key: search.sort, asc: search.dir !== "desc" }
      : defaultSort(search.view);
  return { view: search.view, q: search.q.trim(), filters, sort };
}

/** Same function in the loader and the component, so SSR and client share the query key. */
export function toPeoplePageInput(search: PeopleSearch, exitDetails = true): PeoplePageInput {
  return { ...toPeopleQuery(search, exitDetails), page: search.page, pageSize: PEOPLE_PAGE_SIZE };
}
