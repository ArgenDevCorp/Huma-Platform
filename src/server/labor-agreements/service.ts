/**
 * Labor agreements (B17 T6). Reads use the user's client: agreements, defaults and assignments
 * are readable with absences, payroll or records view (private.can_read_labor_agreements);
 * agreement days by any member. Writes are security definer RPCs that check the permission
 * again and write audit_log in the same transaction. `notes` never goes to logs.
 */
import type { z } from "zod";
import { resolveRegion } from "@/lib/holidays/day-set";
import { AR_REGIONS } from "@/lib/holidays/regions";
import { vacationEntitlement } from "@/lib/labor-agreements/entitlement";
import { resolveAgreement } from "@/lib/labor-agreements/resolve";
import { AGREEMENT_TEMPLATES, findTemplate } from "@/lib/labor-agreements/templates";
import type {
  AgreementAssignment,
  AgreementCounts,
  AgreementDays,
  AgreementDefault,
  AgreementRules,
  AgreementsOverview,
  AgreementTemplateSummary,
  EmployeeRegime,
  LaborAgreement,
} from "@/lib/labor-agreements/types";
import type {
  agreementPatchSchema,
  assignAgreementInput,
  saveAgreementDaysInput,
  setDefaultInput,
} from "@/lib/labor-agreements/schemas";
import { orgToday } from "@/lib/org-today";
import { failDb, PeopleError, type PeopleContext } from "../people/context";
import { fetchAllPages, fetchAllRoster } from "../people/roster";
import { AGREEMENT_COLUMNS, toAgreement, toSettings } from "../time-off/context";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip" | "timezone">;
type Raw = Record<string, unknown>;

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data as T;
}

async function read<T>(
  p: PromiseLike<{ data: T | null; error: unknown }>,
  where: string,
): Promise<T | null> {
  const { data, error } = await p;
  if (error) failDb(error as never, where);
  return data;
}

function templateMeta(templateKey: string | null) {
  const t = templateKey ? findTemplate(templateKey) : undefined;
  return { needsReview: t?.needsReview ?? false, sources: t?.sources ?? [] };
}

const toDefault = (d: Raw): AgreementDefault => ({
  scope: d.scope as AgreementDefault["scope"],
  locationId: str(d.location_id),
  departmentId: str(d.department_id),
  agreementId: String(d.agreement_id),
});

const toAssignment = (a: Raw): AgreementAssignment => ({
  id: String(a.id),
  employeeId: String(a.employee_id),
  agreementId: str(a.agreement_id),
  effectiveFrom: String(a.effective_from),
  category: str(a.category),
});

async function readAgreements(ctx: Ctx): Promise<LaborAgreement[]> {
  const data = await read(
    ctx.db
      .from("labor_agreements")
      .select(AGREEMENT_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .order("name")
      .limit(200)
      .returns<Raw[]>(),
    "labor_agreements",
  );
  return (data ?? []).map(toAgreement);
}

async function readDefaults(ctx: Ctx): Promise<AgreementDefault[]> {
  const data = await read(
    ctx.db
      .from("labor_agreement_defaults")
      .select("scope, location_id, department_id, agreement_id")
      .eq("organization_id", ctx.orgId)
      .limit(5000)
      .returns<Raw[]>(),
    "labor_agreement_defaults",
  );
  return (data ?? []).map(toDefault);
}

async function readAssignments(ctx: Ctx, employeeId?: string): Promise<AgreementAssignment[]> {
  const rows = await fetchAllPages<Raw>((f, t) => {
    let q = ctx.db
      .from("employee_labor_agreements")
      .select("id, employee_id, agreement_id, effective_from, category")
      .eq("organization_id", ctx.orgId);
    if (employeeId) q = q.eq("employee_id", employeeId);
    return q.order("effective_from").order("id").range(f, t).returns<Raw[]>();
  });
  return rows.map(toAssignment);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listLaborAgreements(ctx: Ctx): Promise<AgreementsOverview> {
  const today = orgToday(ctx.timezone);
  const [agreements, defaults, assignments, roster, departments, locations] = await Promise.all([
    readAgreements(ctx),
    readDefaults(ctx),
    readAssignments(ctx),
    fetchAllRoster(ctx.db, ctx.orgId),
    read(
      ctx.db
        .from("departments")
        .select("id, name, archived_at")
        .eq("organization_id", ctx.orgId)
        .order("name")
        .limit(2000)
        .returns<Raw[]>(),
      "departments",
    ),
    read(
      ctx.db
        .from("locations")
        .select("id, country, city, archived_at")
        .eq("organization_id", ctx.orgId)
        .order("country")
        .order("city")
        .limit(2000)
        .returns<Raw[]>(),
      "locations",
    ),
  ]);
  const byId = new Map(agreements.map((a) => [a.id, a]));
  const byEmployee = new Map<string, AgreementAssignment[]>();
  for (const a of assignments) {
    const list = byEmployee.get(a.employeeId);
    if (list) list.push(a);
    else byEmployee.set(a.employeeId, [a]);
  }
  const counts = new Map<string, AgreementCounts>();
  const people: AgreementsOverview["people"] = [];
  for (const p of roster) {
    // PL-04: a cancelled hire (its exit date may be the future hire date) is not on the payroll.
    if (p.hireCancelled || (p.exitDate && p.exitDate < today)) continue;
    const r = resolveAgreement({
      employee: { id: p.id, departmentId: p.departmentId, locationId: p.locationId },
      on: today,
      assignments: byEmployee.get(p.id) ?? [],
      defaults,
      agreements: byId,
    });
    people.push({
      id: p.id,
      name: p.fullName,
      departmentId: p.departmentId,
      locationId: p.locationId,
      agreementId: r.agreement?.id ?? null,
    });
    if (!r.agreement) continue;
    const c = counts.get(r.agreement.id) ?? {
      employee: 0,
      department: 0,
      location: 0,
      organization: 0,
      fallback: 0,
    };
    c[r.origin] += 1;
    counts.set(r.agreement.id, c);
  }
  people.sort((a, b) => a.name.localeCompare(b.name));
  return {
    today,
    agreements: agreements.map((a) => ({
      ...a,
      ...templateMeta(a.templateKey),
      counts: counts.get(a.id) ?? {
        employee: 0,
        department: 0,
        location: 0,
        organization: 0,
        fallback: 0,
      },
    })),
    defaults,
    departments: (departments ?? [])
      .filter((d) => !d.archived_at)
      .map((d) => ({ id: String(d.id), name: String(d.name ?? "") })),
    locations: (locations ?? [])
      .filter((l) => !l.archived_at)
      .map((l) => ({
        id: String(l.id),
        name: [l.city, l.country].filter(Boolean).map(String).join(", "),
      })),
    people,
  };
}

export function listAgreementTemplates(): { templates: AgreementTemplateSummary[] } {
  return {
    templates: AGREEMENT_TEMPLATES.map((t) => ({
      key: t.key,
      kind: t.kind,
      name: t.name,
      code: t.code,
      needsReview: t.needsReview,
      sources: t.sources,
      notes: t.notes,
    })),
  };
}

export async function getAgreementDays(
  ctx: Ctx,
  input: { agreementId: string; year: number },
): Promise<AgreementDays> {
  const [agreement, days] = await Promise.all([
    read(
      ctx.db
        .from("labor_agreements")
        .select("id, template_key")
        .eq("organization_id", ctx.orgId)
        .eq("id", input.agreementId)
        .maybeSingle<Raw>(),
      "labor_agreements",
    ),
    read(
      ctx.db
        .from("labor_agreement_days")
        .select("on_date, name, kind")
        .eq("organization_id", ctx.orgId)
        .eq("agreement_id", input.agreementId)
        .gte("on_date", `${input.year}-01-01`)
        .lte("on_date", `${input.year}-12-31`)
        .order("on_date")
        .limit(50)
        .returns<Raw[]>(),
      "labor_agreement_days",
    ),
  ]);
  if (!agreement) throw new PeopleError("not_found");
  const saved = (days ?? []).map((d) => ({
    onDate: String(d.on_date),
    name: String(d.name ?? ""),
    kind: d.kind === "non_working" ? ("non_working" as const) : ("holiday" as const),
  }));
  if (saved.length > 0) {
    return { agreementId: input.agreementId, year: input.year, days: saved, proposed: false };
  }
  const t = findTemplate(str(agreement.template_key) ?? "");
  return {
    agreementId: input.agreementId,
    year: input.year,
    proposed: (t?.days.length ?? 0) > 0,
    days: (t?.days ?? []).map((d) => ({
      onDate: `${input.year}-${d.monthDay}`,
      name: d.name,
      kind: d.kind,
    })),
  };
}

export async function getEmployeeRegime(ctx: Ctx, employeeId: string): Promise<EmployeeRegime> {
  const today = orgToday(ctx.timezone);
  const [employee, agreements, defaults, assignments, settings] = await Promise.all([
    read(
      ctx.db
        .from("employee_roster")
        .select(
          "id, department_id, department_name, location_id, country, city, hire_date, exit_date",
        )
        .eq("organization_id", ctx.orgId)
        .eq("id", employeeId)
        .maybeSingle<Raw>(),
      "employee_roster",
    ),
    readAgreements(ctx),
    readDefaults(ctx),
    readAssignments(ctx, employeeId),
    read(
      ctx.db
        .from("org_time_off_settings")
        .select("*")
        .eq("organization_id", ctx.orgId)
        .maybeSingle<Raw>(),
      "org_time_off_settings",
    ),
  ]);
  if (!employee) throw new PeopleError("not_found");
  const locationId = str(employee.location_id);
  const location = locationId
    ? await read(
        ctx.db
          .from("locations")
          .select("country_code, subdivision_code")
          .eq("organization_id", ctx.orgId)
          .eq("id", locationId)
          .maybeSingle<Raw>(),
        "locations",
      )
    : null;
  const departmentId = str(employee.department_id);
  const byId = new Map(agreements.map((a) => [a.id, a]));
  const exitDate = str(employee.exit_date);
  const on = exitDate && exitDate < today ? exitDate : today;
  const r = resolveAgreement({
    employee: { id: employeeId, departmentId, locationId },
    on,
    assignments,
    defaults,
    agreements: byId,
  });
  const region = resolveRegion({
    location: location
      ? {
          countryCode: str(location.country_code),
          subdivisionCode: str(location.subdivision_code),
        }
      : null,
    settings: toSettings(settings),
  });
  const year = Number(on.slice(0, 4));
  const ent = r.agreement
    ? vacationEntitlement({
        rules: r.agreement.rules,
        seniorityStart: String(employee.hire_date),
        exitDate,
        year,
      })
    : null;
  const originName =
    r.origin === "department"
      ? str(employee.department_name)
      : r.origin === "location"
        ? [employee.city, employee.country].filter(Boolean).map(String).join(", ") || null
        : null;
  return {
    employeeId,
    today,
    agreement: r.agreement
      ? {
          id: r.agreement.id,
          name: r.agreement.name,
          kind: r.agreement.kind,
          needsReview: templateMeta(r.agreement.templateKey).needsReview,
        }
      : null,
    origin: r.origin,
    originName,
    category: r.assignment?.category ?? null,
    unit: ent?.unit ?? null,
    seniorityYears: ent?.seniorityYears ?? 0,
    region: {
      ...region,
      subdivisionName: AR_REGIONS.find((x) => x.code === region.subdivisionCode)?.name ?? null,
    },
    history: assignments
      .slice()
      .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))
      .map((a) => ({
        id: a.id,
        agreementId: a.agreementId,
        agreementName: a.agreementId ? (byId.get(a.agreementId)?.name ?? null) : null,
        effectiveFrom: a.effectiveFrom,
        category: a.category,
      })),
  };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
export async function upsertLaborAgreement(
  ctx: Ctx,
  input: {
    id: string | null;
    version: number | null;
    patch: z.output<typeof agreementPatchSchema>;
  },
): Promise<{ id: string; version: number }> {
  const out = await rpc<{ id: string; version: number }>(ctx, "upsert_labor_agreement", {
    p_org: ctx.orgId,
    p_id: input.id,
    p_agreement: input.patch,
    p_version: input.version,
    p_ip: ctx.ip,
  });
  return { id: String(out.id), version: Number(out.version) };
}

/** Payload of upsert_labor_agreement for a template (rules camelCase, as the RPC expects). */
export function templatePayload(templateKey: string, name: string) {
  const t = findTemplate(templateKey);
  if (!t) throw new PeopleError("invalid");
  const rules: AgreementRules = t.rules;
  return {
    name,
    code: t.code,
    kind: t.kind,
    templateKey: t.key,
    notes: [t.notes, ...t.sources].join("\n").slice(0, 1000),
    countryCode: "AR",
    ...rules,
  };
}

/** Unique name: "Name", "Name (2)", … (the table has a unique index on lower(name)). */
export function uniqueName(base: string, taken: readonly string[]): string {
  const set = new Set(taken.map((n) => n.toLowerCase()));
  if (!set.has(base.toLowerCase())) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base} (${i})`.slice(0, 120);
    if (!set.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} (${Date.now()})`.slice(0, 120);
}

export async function createAgreementFromTemplate(ctx: Ctx, templateKey: string) {
  const t = findTemplate(templateKey);
  if (!t) throw new PeopleError("invalid");
  const existing = await readAgreements(ctx);
  const name = uniqueName(
    t.name,
    existing.map((a) => a.name),
  );
  return upsertLaborAgreement(ctx, {
    id: null,
    version: null,
    patch: templatePayload(templateKey, name),
  });
}

export async function archiveLaborAgreement(ctx: Ctx, id: string, archived: boolean) {
  await rpc(ctx, "archive_labor_agreement", {
    p_org: ctx.orgId,
    p_id: id,
    p_archived: archived,
    p_ip: ctx.ip,
  });
  return { ok: true as const };
}

export async function saveAgreementDays(ctx: Ctx, input: z.output<typeof saveAgreementDaysInput>) {
  const count = await rpc<number>(ctx, "save_labor_agreement_days", {
    p_org: ctx.orgId,
    p_agreement: input.agreementId,
    p_year: input.year,
    p_days: input.days,
    p_ip: ctx.ip,
  });
  return { count: Number(count) };
}

export async function assignLaborAgreement(ctx: Ctx, input: z.output<typeof assignAgreementInput>) {
  const count = await rpc<number>(ctx, "assign_labor_agreement", {
    p_org: ctx.orgId,
    p_employees: input.employeeIds,
    p_agreement: input.agreementId,
    p_effective_from: input.effectiveFrom,
    p_category: input.category ?? null,
    p_ip: ctx.ip,
  });
  return { count: Number(count) };
}

export async function deleteAgreementAssignment(ctx: Ctx, id: string) {
  await rpc(ctx, "delete_labor_agreement_assignment", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function setAgreementDefault(ctx: Ctx, input: z.output<typeof setDefaultInput>) {
  await rpc(ctx, "set_labor_agreement_default", {
    p_org: ctx.orgId,
    p_scope: input.scope,
    p_target: input.targetId,
    p_agreement: input.agreementId,
    p_ip: ctx.ip,
  });
  return { ok: true as const };
}
