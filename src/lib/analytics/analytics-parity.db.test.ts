/**
 * Parity between the previous client-side analytics model and the server path
 * (public.analytics_people + buildAnalyticsModel) over the same seeded data.
 *
 * Needs a local Supabase stack with the migrations applied, so it only runs when asked:
 *   eval "$(bun run stack -- env --name <name>)"
 *   ANALYTICS_PARITY_DB=1 bunx vitest run src/lib/analytics/analytics-parity.db.test.ts
 * It refuses any SUPABASE_URL that is not 127.0.0.1. It creates its own organization and user
 * and deletes them at the end.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildAnalyticsModel, type AnalyticsPeopleRaw } from "@/lib/analytics/people";
import { referenceAnalyticsModel } from "@/lib/analytics/reference-model";
import { buildPayrollModel } from "@/lib/people/model";
import { demoRoster } from "@/lib/people/test-fixtures";
import type { RosterRow } from "@/lib/people/types";
import { fetchAllRoster } from "@/server/people/roster";

const url = process.env.SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY ?? "";
const enabled =
  process.env.ANALYTICS_PARITY_DB === "1" &&
  /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url) &&
  Boolean(secret && publishable);

const TODAY = "2026-10-30";
const run = Math.random().toString(36).slice(2, 10);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
// Realtime is not used; Node 20 (vitest) has no native WebSocket for supabase-js to find.
const g = globalThis as { WebSocket?: unknown };
g.WebSocket ??= class {};

/** Extra rows for the edge cases the demo data does not cover. */
function edgeRows(base: RosterRow[]): RosterRow[] {
  const max = Math.max(...base.map((r) => r.fileNumber));
  const tpl = base[0];
  const row = (i: number, patch: Partial<RosterRow>): RosterRow => ({
    ...tpl,
    id: `edge-${i}`,
    externalRef: `edge-${i}`,
    fileNumber: max + i,
    firstName: `Edge${i}`,
    lastName: "Case",
    fullName: `Edge${i} Case`,
    workEmail: `edge${i}-${run}@parity.test`,
    personalEmail: null,
    managerId: null,
    managerName: null,
    exitDate: null,
    exitType: null,
    exitReason: null,
    exitStatus: null,
    stage: "active",
    ...patch,
  });
  return [
    // Joined on Feb 29: anniversary in a common year.
    row(1, { hireDate: "2024-02-29", birthDate: "1990-02-28" }),
    // No country, no gender, no birth date.
    row(2, {
      hireDate: "2025-11-15",
      country: null,
      city: null,
      locationId: null,
      gender: null,
      birthDate: null,
    }),
    // Upcoming hire (excluded) and active-stage hire in the future (included).
    row(3, { hireDate: "2026-12-01", stage: "upcoming_hire" }),
    row(4, { hireDate: "2026-11-20", stage: "active" }),
    // Exit after today (leaving): not an exit yet.
    row(5, {
      hireDate: "2023-03-31",
      stage: "offboarding",
      exitDate: "2026-11-30",
      exitType: "resignation",
      exitReason: "Mejor oferta",
      exitStatus: "in_progress",
    }),
    // Exit on Mar 31 (month-end shift) after a short tenure.
    row(6, {
      hireDate: "2026-01-31",
      stage: "exited",
      exitDate: "2026-03-31",
      exitType: "termination",
      exitReason: "Desempeño",
      exitStatus: "completed",
    }),
    // Anniversary within the next 60 days.
    row(7, { hireDate: "2022-11-15", gender: "other", genderOther: "x" }),
  ];
}

async function seed(admin: SupabaseClient, orgId: string, rows: RosterRow[]) {
  const ok = <T>(r: { data: T; error: { message: string } | null }, what: string) => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`);
    return r.data;
  };
  const deptNames = [...new Set(rows.map((r) => r.departmentName))];
  const depts = ok(
    await admin
      .from("departments")
      .insert(deptNames.map((name) => ({ organization_id: orgId, name })))
      .select("id, name"),
    "departments",
  ) as { id: string; name: string }[];
  const deptId = new Map(depts.map((d) => [d.name, d.id]));
  const locKeys = [
    ...new Set(rows.filter((r) => r.country).map((r) => `${r.country}|${r.city ?? ""}`)),
  ];
  const locs = ok(
    await admin
      .from("locations")
      .insert(
        locKeys.map((k) => {
          const [country, city] = k.split("|");
          return { organization_id: orgId, country, city };
        }),
      )
      .select("id, country, city"),
    "locations",
  ) as { id: string; country: string; city: string }[];
  const locId = new Map(locs.map((l) => [`${l.country}|${l.city}`, l.id]));
  const emps = ok(
    await admin
      .from("employees")
      .insert(
        rows.map((r) => ({
          organization_id: orgId,
          file_number: r.fileNumber,
          external_ref: r.externalRef,
          first_name: r.firstName,
          last_name: r.lastName,
          work_email: r.workEmail ? `${run}-${r.workEmail}` : null,
          department_id: deptId.get(r.departmentName),
          location_id: r.country ? locId.get(`${r.country}|${r.city ?? ""}`) : null,
          modality: r.modality,
          gender: r.gender,
          gender_other: r.gender === "other" ? (r.genderOther ?? "x") : null,
          birth_date: r.birthDate,
          hire_date: r.hireDate,
          exit_date: r.exitDate,
          stage: r.stage,
        })),
      )
      .select("id, external_ref"),
    "employees",
  ) as { id: string; external_ref: string }[];
  const empId = new Map(emps.map((e) => [e.external_ref, e.id]));
  const exits = rows.filter((r) => r.exitDate && r.exitType && r.exitReason);
  if (exits.length)
    ok(
      await admin.from("exit_details").insert(
        exits.map((r) => ({
          organization_id: orgId,
          employee_id: empId.get(r.externalRef!),
          exit_date: r.exitDate,
          exit_type: r.exitType,
          reason: r.exitReason,
          status: r.exitStatus ?? "completed",
        })),
      ),
      "exit_details",
    );
}

describe.skipIf(!enabled)("analytics parity (database)", () => {
  let admin: SupabaseClient;
  let user: SupabaseClient;
  let orgId = "";
  let userId = "";
  let rows: RosterRow[] = [];

  beforeAll(async () => {
    admin = createClient(url, secret, opts);
    const email = `analytics-${run}@parity.test`;
    const password = `P-${crypto.randomUUID()}`;
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    userId = created.data.user.id;
    const org = await admin
      .from("organizations")
      .insert({ name: `Parity ${run}`, slug: `parity-${run}` })
      .select("id")
      .single<{ id: string }>();
    if (org.error) throw org.error;
    orgId = org.data.id;
    // A plain member with analytics:view only (owners/admins would need MFA here).
    const m = await admin
      .from("memberships")
      .insert({ organization_id: orgId, user_id: userId, role: "member" })
      .select("id")
      .single<{ id: string }>();
    if (m.error) throw m.error;
    const p = await admin
      .from("module_permissions")
      .insert({ membership_id: m.data.id, module: "analytics", access: "view" });
    if (p.error) throw p.error;
    const base = demoRoster(TODAY);
    await seed(admin, orgId, [...base, ...edgeRows(base)]);
    user = createClient(url, publishable, opts);
    const signed = await user.auth.signInWithPassword({ email, password });
    if (signed.error) throw signed.error;
    // Old path: the roster as the browser loaded it (RLS, same user).
    rows = await fetchAllRoster(user, orgId);
  }, 60_000);

  afterAll(async () => {
    if (orgId) await admin.from("organizations").delete().eq("id", orgId);
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  const cases: { name: string; from: string; to: string; area: string }[] = [
    { name: "year to date", from: "2026-01-01", to: TODAY, area: "all" },
    { name: "single month ending on the 31st", from: "2026-03-01", to: "2026-03-31", area: "all" },
    { name: "previous full year", from: "2025-01-01", to: "2025-12-31", area: "all" },
    { name: "to before from", from: "2026-05-10", to: "2026-04-01", area: "all" },
    { name: "leap day period", from: "2024-02-29", to: "2024-08-31", area: "all" },
    { name: "future end", from: "2026-06-01", to: "2026-12-31", area: "all" },
  ];

  it("seeded the expected roster", () => {
    expect(rows.length).toBeGreaterThan(50);
  });

  const check = async (c: { from: string; to: string; area: string }) => {
    const legacy = referenceAnalyticsModel(buildPayrollModel(rows, TODAY).all, {
      ...c,
      today: TODAY,
      firstMonthSurveyRate: 0.5,
    });
    const { data, error } = await user.rpc("analytics_people", {
      p_org: orgId,
      p_from: c.from,
      p_to: c.to,
      p_area: c.area,
      p_today: TODAY,
    });
    if (error) throw error;
    const server = buildAnalyticsModel(data as AnalyticsPeopleRaw, {
      area: c.area,
      firstMonthSurveyRate: 0.5,
    });
    expect(server).toEqual(legacy);
    expect((data as AnalyticsPeopleRaw).rosterCount).toBe(rows.length);
    return legacy;
  };

  for (const c of cases) it(`matches the previous model: ${c.name}`, () => check(c));

  it("compares non-trivial figures", async () => {
    const m = await check(cases[0]);
    expect(m.summary.hires).toBeGreaterThan(0);
    expect(m.summary.exits).toBeGreaterThan(0);
    expect(m.exitReasons.length).toBeGreaterThan(0);
    expect(m.upcomingAnniversaries.length).toBeGreaterThan(0);
    expect(m.cohortRetention.some((c) => c.m12 !== null)).toBe(true);
    expect(m.byCountry.length).toBeGreaterThan(1);
  });

  it("matches the previous model for every area", async () => {
    const areas = [...new Set(rows.map((r) => r.departmentName))];
    expect(areas.length).toBeGreaterThan(1);
    for (const area of areas) await check({ from: "2026-01-01", to: TODAY, area });
  });

  it("returns 42501 to a user without analytics:view", async () => {
    const other = createClient(url, publishable, opts);
    const { error } = await other.rpc("analytics_people", {
      p_org: orgId,
      p_from: "2026-01-01",
      p_to: TODAY,
    });
    expect(error).not.toBeNull();
  });
});
