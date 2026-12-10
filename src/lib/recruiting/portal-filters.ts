import { readCareersSource, type CareersSource } from "./careers-seo";
import { WORK_MODES, type WorkMode } from "./posting-facts";

/**
 * Search and filters of the public portal (P1.2), kept in the URL (?q=&area=&loc=&mode=). The
 * listing RPC already returns at most 100 postings, so filtering runs over what the server
 * rendered: no new RPC, no new public read. Pure functions.
 */

export const QUERY_MAX = 100;
const VALUE_MAX = 200;

export type PortalFilters = {
  q?: string;
  area?: string;
  loc?: string;
  /** Work modes, any of them (checkboxes). */
  mode?: WorkMode[];
};
/**
 * The URL form: the modes as one comma list ("hybrid,remote"), so the router writes them back
 * exactly as they came (an array would be re-serialized as JSON and redirect).
 */
export type PortalSearch = Omit<PortalFilters, "mode"> & { mode?: string; source?: CareersSource };

function text(raw: unknown, max: number): string | undefined {
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const value = String(raw).replace(/\s+/g, " ").trim().slice(0, max);
  return value || undefined;
}

export function readModes(raw: unknown): WorkMode[] | undefined {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  const picked = WORK_MODES.filter((mode) => list.includes(mode));
  return picked.length ? picked : undefined;
}

/** validateSearch of the portal: length-capped text, closed list of modes, a valid source. */
export function portalSearch(search: Record<string, unknown>): PortalSearch {
  const out: PortalSearch = {};
  const q = text(search.q, QUERY_MAX);
  const area = text(search.area, VALUE_MAX);
  const loc = text(search.loc, VALUE_MAX);
  const mode = readModes(search.mode)?.join(",");
  const source = readCareersSource(search.source);
  if (q) out.q = q;
  if (area) out.area = area;
  if (loc) out.loc = loc;
  if (mode) out.mode = mode;
  if (source) out.source = source;
  return out;
}

/** Filters as the page uses them (modes as a list). */
export function searchFilters(search: PortalSearch): PortalFilters {
  const { source: _source, mode, ...rest } = search;
  const modes = readModes(mode);
  return modes ? { ...rest, mode: modes } : rest;
}

/** Search params for a link: the mode list travels as "remote,hybrid". */
export function portalSearchParams(
  search: PortalFilters & { source?: CareersSource },
): PortalSearch {
  const out: PortalSearch = {};
  if (search.q) out.q = search.q;
  if (search.area) out.area = search.area;
  if (search.loc) out.loc = search.loc;
  if (search.mode?.length) out.mode = search.mode.join(",");
  if (search.source) out.source = search.source;
  return out;
}

export type FilterableJob = {
  title: string;
  department: string | null;
  location: string | null;
  work_mode: WorkMode | null;
};

/** Lower case without accents: "Córdoba" matches "cordoba". */
export function foldText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function matchesQuery(job: FilterableJob, q: string | undefined): boolean {
  if (!q) return true;
  const haystack = foldText([job.title, job.department, job.location].filter(Boolean).join(" "));
  return foldText(q)
    .split(" ")
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

type Dimension = "area" | "loc" | "mode";
function matches(job: FilterableJob, filters: PortalFilters, skip?: Dimension): boolean {
  if (!matchesQuery(job, filters.q)) return false;
  if (skip !== "area" && filters.area && job.department !== filters.area) return false;
  if (skip !== "loc" && filters.loc && job.location !== filters.loc) return false;
  if (
    skip !== "mode" &&
    filters.mode?.length &&
    !(job.work_mode && filters.mode.includes(job.work_mode))
  )
    return false;
  return true;
}

export type FacetOption<T extends string = string> = { value: T; count: number };
export type PortalFacets = {
  area: FacetOption[];
  loc: FacetOption[];
  mode: FacetOption<WorkMode>[];
};

function countBy<T extends string>(values: (T | null)[], pool: (T | null)[]): FacetOption<T>[] {
  const all = [...new Set(values.filter((value): value is T => Boolean(value)))];
  return all.map((value) => ({ value, count: pool.filter((item) => item === value).length }));
}

/**
 * Filters that point at nothing on this page (an old link, a renamed area) are dropped, so a
 * stale URL never shows an empty list with no visible reason.
 */
export function effectiveFilters(
  jobs: readonly FilterableJob[],
  filters: PortalFilters,
): PortalFilters {
  const out: PortalFilters = {};
  if (filters.q) out.q = filters.q;
  if (filters.area && jobs.some((job) => job.department === filters.area)) out.area = filters.area;
  if (filters.loc && jobs.some((job) => job.location === filters.loc)) out.loc = filters.loc;
  const mode = filters.mode?.filter((value) => jobs.some((job) => job.work_mode === value));
  if (mode?.length) out.mode = mode;
  return out;
}

/**
 * The postings that match, plus the count of each option given the other filters (picking an
 * option shows how many postings it would leave). Options keep the listing's order of first
 * appearance; areas and locations sorted alphabetically, modes in their fixed order.
 */
export function filterPostings<T extends FilterableJob>(
  jobs: readonly T[],
  requested: PortalFilters,
  locale = "es",
): { jobs: T[]; facets: PortalFacets; filters: PortalFilters; active: number } {
  const filters = effectiveFilters(jobs, requested);
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const pool = (skip: Dimension) => jobs.filter((job) => matches(job, filters, skip));
  const area = countBy(
    jobs.map((job) => job.department),
    pool("area").map((job) => job.department),
  ).sort((a, b) => collator.compare(a.value, b.value));
  const loc = countBy(
    jobs.map((job) => job.location),
    pool("loc").map((job) => job.location),
  ).sort((a, b) => collator.compare(a.value, b.value));
  const modePool = pool("mode").map((job) => job.work_mode);
  const mode = WORK_MODES.filter((value) => jobs.some((job) => job.work_mode === value)).map(
    (value) => ({ value, count: modePool.filter((item) => item === value).length }),
  );
  const active =
    (filters.q ? 1 : 0) +
    (filters.area ? 1 : 0) +
    (filters.loc ? 1 : 0) +
    (filters.mode?.length ?? 0);
  return {
    jobs: jobs.filter((job) => matches(job, filters)),
    facets: { area, loc, mode },
    filters,
    active,
  };
}

/**
 * What the search box shows when the URL's `q` changes. The URL change is either the echo of a
 * value the box itself sent (`lastSent`), which must not overwrite letters typed while the
 * navigation was confirming, or a change from elsewhere (back/forward, "Limpiar filtros"), which
 * the box follows. The caller records in `lastSent` every value it sends and every URL value it
 * adopts, so a later URL equal to a stale value is never taken for an echo.
 */
export function searchBoxAfterUrlChange(
  current: string,
  urlQuery: string,
  lastSent: string | null,
): string {
  if (urlQuery === lastSent) return current;
  return current.trim() === urlQuery ? current : urlQuery;
}
