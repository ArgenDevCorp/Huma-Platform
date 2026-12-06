/**
 * Calendar company events and Inicio's weekly news. Reads use the user's client (RLS applies);
 * writes are `security definer` RPCs that check calendar edit again and write the audit log.
 */
import type { z } from "zod";
import type { Lang } from "@/lib/i18n";
import type { companyEventInput } from "@/lib/calendar/schemas";
import { kindFromDb, kindToDb, type CompanyEvent } from "@/lib/calendar/types";
import { allowedNewsCategories, homeNews, type HomeNews } from "@/lib/home-news";
import { orgToday } from "@/lib/org-today";
import { weekOf, type HolidayLite } from "@/lib/weekly-news";
import type { CalendarHoliday } from "@/lib/holidays/types";
import { listCalendarHolidays } from "../holidays/service";
import type { RosterRow } from "@/lib/people/types";
import { failDb, type PeopleContext } from "../people/context";
import { fetchAllPages, fetchAllRoster } from "../people/roster";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type EventInput = z.output<typeof companyEventInput>;
type Raw = Record<string, unknown>;

const COLUMNS =
  "id, title, description, kind, starts_on, ends_on, all_day, location, audience, visibility";

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function toCompanyEvent(r: Raw): CompanyEvent {
  return {
    id: String(r.id),
    title: String(r.title ?? ""),
    description: str(r.description),
    kind: kindFromDb(String(r.kind)),
    startsOn: String(r.starts_on),
    endsOn: str(r.ends_on),
    allDay: r.all_day !== false,
    location: str(r.location),
    audience: str(r.audience),
    visibility: r.visibility === "editors" ? "editors" : "organization",
  };
}

/** camelCase payload of the RPCs (kind in its database spelling). */
export function toPayload(e: EventInput) {
  return { ...e, kind: kindToDb(e.kind) };
}

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data as T;
}

export async function listCompanyEvents(ctx: Ctx): Promise<{ events: CompanyEvent[] }> {
  const raw = await fetchAllPages<Raw>((from, to) =>
    ctx.db
      .from("company_events")
      .select(COLUMNS)
      .eq("organization_id", ctx.orgId)
      .order("starts_on")
      .order("id")
      .range(from, to)
      .returns<Raw[]>(),
  );
  return { events: raw.map(toCompanyEvent) };
}

export async function createCompanyEvent(ctx: Ctx, event: EventInput): Promise<{ id: string }> {
  const id = await rpc<string>(ctx, "create_company_event", {
    p_org: ctx.orgId,
    p_event: toPayload(event),
    p_ip: ctx.ip,
  });
  return { id };
}

export async function updateCompanyEvent(ctx: Ctx, id: string, event: EventInput) {
  await rpc(ctx, "update_company_event", {
    p_org: ctx.orgId,
    p_id: id,
    p_event: toPayload(event),
    p_ip: ctx.ip,
  });
  return { ok: true as const };
}

export async function deleteCompanyEvent(ctx: Ctx, id: string) {
  await rpc(ctx, "delete_company_event", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function importCompanyEvents(ctx: Ctx, events: EventInput[]) {
  const count = await rpc<number>(ctx, "import_company_events", {
    p_org: ctx.orgId,
    p_events: events.map(toPayload),
    p_ip: ctx.ip,
  });
  return { count };
}

/** Week of Inicio, honoring module access and the organization's timezone. */
export async function getHomeNews(ctx: PeopleContext, lang?: Lang): Promise<HomeNews> {
  const allowed = allowedNewsCategories(ctx.access);
  const needsPeople = [...allowed].some((c) => c !== "events" && c !== "holidays");
  const [rows, events, holidays] = await Promise.all([
    needsPeople ? fetchAllRoster(ctx.db, ctx.orgId) : Promise.resolve<RosterRow[]>([]),
    allowed.has("events") ? listCompanyEvents(ctx).then((r) => r.events) : Promise.resolve([]),
    allowed.has("holidays") ? weekHolidays(ctx, lang) : Promise.resolve([]),
  ]);
  return homeNews({ rows, events, holidays, access: ctx.access, timezone: ctx.timezone, lang });
}

/** Days off of this week (organization timezone) with the names of their locations (B17). */
async function weekHolidays(ctx: PeopleContext, lang?: Lang): Promise<HolidayLite[]> {
  const { start, end } = weekOf(orgToday(ctx.timezone));
  const [{ holidays }, locs] = await Promise.all([
    listCalendarHolidays(ctx, { from: start, to: end, lang }),
    ctx.db
      .from("locations")
      .select("id, country, city")
      .eq("organization_id", ctx.orgId)
      .limit(2000)
      .returns<{ id: string; country: string | null; city: string | null }[]>(),
  ]);
  if (locs.error) failDb(locs.error, "locations");
  const names = new Map((locs.data ?? []).map((l) => [l.id, l.city || l.country || ""]));
  return inicioHolidays(holidays, names);
}

/**
 * Pure part of the Inicio holidays (tested). Agreement days only apply to the people with that
 * agreement and Inicio would show them as "whole company", so it lists national, provincial and
 * company days only (B17 T10); the Calendar keeps them with their own label.
 */
export function inicioHolidays(
  holidays: readonly CalendarHoliday[],
  names: ReadonlyMap<string, string>,
): HolidayLite[] {
  return holidays
    .filter((h) => h.scope !== "agreement")
    .map((h) => ({
      date: h.date,
      name: h.name,
      kind: h.kind,
      places:
        h.locationIds === null
          ? null
          : h.locationIds.map((id) => names.get(id) ?? "").filter(Boolean),
      provisional: h.status === "provisional",
    }));
}
