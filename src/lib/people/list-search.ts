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

/** Views that no longer exist, mapped to the one that replaced them (old links, saved state). */
export const LEGACY_PEOPLE_VIEWS: ReadonlyMap<string, PeopleView> = new Map([["history", "all"]]);

/** Never throws: invalid values fall back to defaults. */
export function parsePeopleSearch(raw: Record<string, unknown>): PeopleSearch {
  const legacy = typeof raw.view === "string" ? LEGACY_PEOPLE_VIEWS.get(raw.view) : undefined;
  const view = oneOf(raw.view, PEOPLE_VIEWS) ?? legacy ?? "current";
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

/**
 * PL-12: the person page's "Volver" returns to the list as the user left it (view, search,
 * filters, sort and page). The last list search is kept per organization in sessionStorage
 * (this tab only; nothing sensitive beyond what the URL already had) and parsed again on read.
 */
export const DEFAULT_PEOPLE_SEARCH: PeopleSearch = { view: "current", q: "", page: 1 };

type SearchStorage = Pick<Storage, "getItem" | "setItem">;

export const peopleSearchStorageKey = (orgId: string) => `huma.people.listSearch.${orgId}`;

export function rememberPeopleSearch(
  storage: SearchStorage | undefined,
  orgId: string | null | undefined,
  search: PeopleSearch,
): void {
  if (!storage || !orgId) return;
  try {
    storage.setItem(peopleSearchStorageKey(orgId), JSON.stringify(search));
  } catch {
    // Storage full or blocked: "Volver" falls back to the default list.
  }
}

export function recallPeopleSearch(
  storage: SearchStorage | undefined,
  orgId: string | null | undefined,
): PeopleSearch {
  if (!storage || !orgId) return DEFAULT_PEOPLE_SEARCH;
  try {
    const raw = storage.getItem(peopleSearchStorageKey(orgId));
    if (!raw) return DEFAULT_PEOPLE_SEARCH;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return DEFAULT_PEOPLE_SEARCH;
    }
    return parsePeopleSearch(parsed as Record<string, unknown>);
  } catch {
    return DEFAULT_PEOPLE_SEARCH;
  }
}

/** The browser's sessionStorage, or undefined on the server / when blocked. */
export function sessionSearchStorage(): SearchStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}
