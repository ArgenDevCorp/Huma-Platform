/**
 * Loads the demo roster (329 people) into an EXISTING organization (design section 4).
 *
 *   bun run admin:seed-demo -- --slug acme [--dry-run] [--remote] [--force]
 *
 * Refuses a non-local SUPABASE_URL without --remote, and an organization that already has
 * non-demo employees without --force (scripts/seed-guard.ts).
 *
 * Reads SUPABASE_URL and SUPABASE_SECRET_KEY from the shell, `--env-file <path>` or .dev.vars. Never prints
 * secrets. Idempotent, keyed on `external_ref`: people already present are not updated, and
 * every child step only fills what is missing, so a run that died halfway is completed by
 * the next one. To reseed from scratch, delete the organization.
 *
 * Surveys (B5, docs/B5-DESIGN.md section 7): copies of the HUMA templates and four closed
 * campaigns with synthetic anonymous responses (scripts/survey-demo.ts), created through the
 * service_role-only seed functions `survey_seed_campaign` / `survey_seed_responses`, which refuse
 * an organization without the demo roster. No invitations and no mails. A campaign that already
 * has responses is left as is.
 */
import { sealAmount } from "../src/server/crypto/compensation";
import { keyring } from "./sensitive-io";
import { wrappersFromEnv } from "./sensitive-plan";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";
import {
  buildDemoRows,
  planFileNumbers,
  resolveLead,
  type DemoRow,
} from "../src/lib/people/demo-rows";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, seedGuardError, targetHost } from "./seed-guard";
import {
  DEMO_CAMPAIGNS,
  generateResponses,
  loadSurveyCatalog,
  opensOn,
  type DemoPerson,
} from "./survey-demo";
import { seedPulses } from "./pulse-demo";

const BATCH = 200;
const PAGE = 1000;

type Row = Record<string, unknown>;

function chunks<T>(items: T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Reads every page of `table` for the org (PostgREST caps responses at 1000 rows). */
async function readAll(
  db: SupabaseClient,
  table: string,
  columns: string,
  orgId: string,
  order: string,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from(table)
      .select(columns)
      .eq("organization_id", orgId)
      .order(order)
      .range(from, from + PAGE - 1)
      .returns<Row[]>();
    if (error) fail(`reading ${table}: ${error.message}`);
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return out;
  }
}

async function insertAll(db: SupabaseClient, table: string, rows: Row[], onConflict?: string) {
  for (const batch of chunks(rows)) {
    const q = onConflict
      ? db.from(table).upsert(batch, { onConflict, ignoreDuplicates: true })
      : db.from(table).insert(batch);
    const { error } = await q;
    if (error) fail(`writing ${table}: ${error.message}`);
  }
}

/** Stage the person had before any exit (the `hired` event's to_stage). */
function initialStage(r: DemoRow) {
  return r.stage === "upcoming_hire" ? "upcoming_hire" : "active";
}

async function main() {
  const { values } = parseArgs({
    options: {
      slug: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const slug = values.slug?.trim().toLowerCase();
  const dryRun = values["dry-run"] === true;
  const url = process.env.SUPABASE_URL ?? "";
  console.log(`target: ${targetHost(url)}`);
  if (!slug) fail("usage: --slug <org> [--dry-run] [--remote] [--force] [--env-file <path>]");
  // Refuse a remote project before any request; the full guard runs after reading the org.
  const remoteGuard = remoteGuardError(url, values.remote === true);
  if (remoteGuard) fail(remoteGuard);
  const db = adminClient();

  // 1. Organization (never created here).
  const { data: org, error: orgError } = await db
    .from("organizations")
    .select("id, name")
    .eq("slug", slug)
    .maybeSingle<{ id: string; name: string }>();
  if (orgError) fail(`reading organization: ${orgError.message}`);
  if (!org) fail(`organization "${slug}" not found (run admin:bootstrap first)`);
  const orgId = org.id;

  const demo = buildDemoRows();
  const demoRefs = new Set(demo.map((r) => r.externalRef));
  const warnings: string[] = [];

  // 3. Existing people of the org.
  const existing = await readAll(
    db,
    "employees",
    "id, external_ref, file_number, work_email, full_name, manager_id",
    orgId,
    "file_number",
  );
  const presentRefs = new Set(existing.map((e) => e.external_ref as string | null));
  const guard = seedGuardError({
    url,
    remote: values.remote === true,
    force: values.force === true,
    nonDemoEmployees: existing.filter((e) => !demoRefs.has(String(e.external_ref))).length,
  });
  if (guard) fail(guard);
  const fresh = demo.filter((r) => !presentRefs.has(r.externalRef));
  const skipped = demo.length - fresh.length;

  // 4. File numbers for new rows.
  const numbers = planFileNumbers(
    fresh,
    existing.map((e) => Number(e.file_number)),
  );

  // 5. Duplicate work emails → null + warning.
  const emails = new Set(
    existing.map((e) => String(e.work_email ?? "").toLowerCase()).filter(Boolean),
  );
  const emailFor = fresh.map((r) => {
    if (!r.workEmail) return null;
    if (emails.has(r.workEmail)) {
      warnings.push(`duplicate work email for ${r.externalRef}: stored without email`);
      return null;
    }
    emails.add(r.workEmail);
    return r.workEmail;
  });

  if (dryRun) {
    for (const w of warnings) console.warn(`warning: ${w}`);
    console.log(
      `dry run for ${org.name} (${slug}): inserted ${fresh.length}, skipped ${skipped}, warnings ${warnings.length}`,
    );
    return;
  }

  // 2. Departments and locations.
  const deptNames = [...new Set(demo.map((r) => r.departmentName))];
  await insertAll(
    db,
    "departments",
    deptNames.map((name) => ({ organization_id: orgId, name })),
    "organization_id,name",
  );
  const locKeys = new Map<string, { country: string; city: string }>();
  for (const r of demo) {
    if (r.country)
      locKeys.set(`${r.country}|${r.city ?? ""}`, { country: r.country, city: r.city ?? "" });
  }
  await insertAll(
    db,
    "locations",
    [...locKeys.values()].map((l) => ({ organization_id: orgId, ...l })),
    "organization_id,country,city",
  );
  const deptId = new Map(
    (await readAll(db, "departments", "id, name", orgId, "name")).map((d) => [
      String(d.name),
      String(d.id),
    ]),
  );
  const locId = new Map(
    (await readAll(db, "locations", "id, country, city", orgId, "country")).map((l) => [
      `${l.country}|${l.city ?? ""}`,
      String(l.id),
    ]),
  );

  // 6. Employees (only the missing ones).
  await insertAll(
    db,
    "employees",
    fresh.map((r, i) => ({
      organization_id: orgId,
      external_ref: r.externalRef,
      file_number: numbers[i],
      first_name: r.firstName,
      last_name: r.lastName,
      work_email: emailFor[i],
      position: r.position,
      department_id: deptId.get(r.departmentName),
      location_id: r.country ? locId.get(`${r.country}|${r.city ?? ""}`) : null,
      modality: r.modality,
      gender: r.gender,
      birth_date: r.birthDate,
      hire_date: r.hireDate,
      exit_date: r.exitDate,
      stage: r.stage,
    })),
  );

  // Children work on every demo employee of the org and fill only what is missing.
  const all = await readAll(
    db,
    "employees",
    "id, external_ref, full_name, manager_id",
    orgId,
    "file_number",
  );
  const idByRef = new Map(
    all
      .filter((e) => demoRefs.has(String(e.external_ref)))
      .map((e) => [String(e.external_ref), String(e.id)]),
  );
  const seeded = demo.filter((r) => idByRef.has(r.externalRef));
  const id = (r: DemoRow) => idByRef.get(r.externalRef)!;

  await insertAll(
    db,
    "employee_personal",
    seeded.map((r) => ({
      organization_id: orgId,
      employee_id: id(r),
      personal_email: r.personalEmail,
    })),
    "employee_id",
  );

  const withExit = new Set(
    (await readAll(db, "exit_details", "employee_id", orgId, "employee_id")).map((x) =>
      String(x.employee_id),
    ),
  );
  const now = new Date().toISOString();
  await insertAll(
    db,
    "exit_details",
    seeded
      .filter((r) => r.exit && r.exitDate && !withExit.has(id(r)))
      .map((r) => ({
        organization_id: orgId,
        employee_id: id(r),
        exit_date: r.exitDate,
        exit_type: r.exit!.exitType,
        reason: r.exit!.reason,
        status: r.exit!.status,
        completed_at: r.exit!.status === "completed" ? now : null,
      })),
  );

  const hasEvent = new Set(
    (await readAll(db, "employment_lifecycle_events", "employee_id, event_type", orgId, "id")).map(
      (e) => `${e.employee_id}|${e.event_type}`,
    ),
  );
  const events: Row[] = [];
  const event = (r: DemoRow, type: string, date: string, from: string | null, to: string) => {
    if (hasEvent.has(`${id(r)}|${type}`)) return;
    events.push({
      organization_id: orgId,
      employee_id: id(r),
      event_type: type,
      effective_date: date,
      from_stage: from,
      to_stage: to,
      changes: { source: "seed" },
      actor_user_id: null,
    });
  };
  for (const r of seeded) {
    event(r, "hired", r.hireDate, null, initialStage(r));
    if (r.exitDate && (r.stage === "offboarding" || r.stage === "exited")) {
      event(r, "offboarding_started", r.exitDate, initialStage(r), "offboarding");
    }
    if (r.exitDate && r.stage === "exited") {
      event(r, "exit_completed", r.exitDate, "offboarding", "exited");
    }
  }
  await insertAll(db, "employment_lifecycle_events", events);

  // 7. Managers by unique full name; missing or ambiguous leads stay null ("—").
  const byName = new Map<string, string[]>();
  for (const e of all) {
    const name = String(e.full_name);
    byName.set(name, [...(byName.get(name) ?? []), String(e.id)]);
  }
  const managerOf = new Map(all.map((e) => [String(e.id), e.manager_id as string | null]));
  const assign = new Map<string, string[]>();
  for (const r of seeded) {
    if (managerOf.get(id(r))) continue;
    const manager = resolveLead(r.leadName, byName);
    if (!manager || manager === id(r)) {
      if (r.leadName && !manager)
        warnings.push(`lead "${r.leadName}" not found for ${r.externalRef}`);
      continue;
    }
    assign.set(manager, [...(assign.get(manager) ?? []), id(r)]);
  }
  for (const [manager, ids] of assign) {
    for (const batch of chunks(ids)) {
      const { error } = await db
        .from("employees")
        .update({ manager_id: manager })
        .eq("organization_id", orgId)
        .in("id", batch)
        .is("manager_id", null);
      if (error) fail(`assigning managers: ${error.message}`);
    }
  }

  // 7b. Job and salary history (B19): about a third of the demo, only when it has none.
  const history = await seedHistory(db, orgId, seeded, id);

  // 8. Audit (private.write_audit is not exposed through the Data API).
  const { error: auditError } = await db.from("audit_log").insert({
    organization_id: orgId,
    action: "employees.seeded",
    target_type: "organization",
    target_id: orgId,
    metadata: { inserted: fresh.length, skipped, warnings: warnings.length, source: "seed-demo" },
  });
  if (auditError) fail(`writing audit: ${auditError.message}`);

  // 9. Surveys (B5): closed demo campaigns with synthetic anonymous responses.
  const surveys = await seedSurveys(db, orgId, idByRef);

  // 9b. Onboarding check-ins (B20 T9): answered pulses of recent hires; turns pulses on.
  const { data: localeRow } = await db
    .from("organizations")
    .select("default_locale")
    .eq("id", orgId)
    .maybeSingle<{ default_locale: string | null }>();
  let pulses = { inserted: 0, hires: 0 };
  try {
    pulses = await seedPulses(
      db,
      orgId,
      new Set(idByRef.values()),
      new Date().toISOString().slice(0, 10),
      localeRow?.default_locale ?? "es",
    );
  } catch (e) {
    warnings.push(`pulses: ${e instanceof Error ? e.message : String(e)}`);
  }

  // 10. Summary.
  for (const w of warnings) console.warn(`warning: ${w}`);
  console.log(
    `${org.name} (${slug}): inserted ${fresh.length}, skipped ${skipped}, warnings ${warnings.length}`,
  );
  console.log(
    `history: ${history.jobRows} job row(s), ${history.salaries} salary row(s)${history.salarySkipped ? " (salaries skipped: no DATA_MASTER_KEY)" : ""}`,
  );
  console.log(
    `surveys: ${surveys.campaigns} campaign(s), ${surveys.responses} response(s) inserted, ${surveys.kept} campaign(s) already had responses`,
  );
  console.log(
    `pulses: ${pulses.inserted} answered check-in(s) for ${pulses.hires} recent hire(s); signal after the next cron tick`,
  );
}

/** YYYY-MM-DD plus `months`. */
function plusMonths(iso: string, months: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/**
 * B19 demo history: for every third demo employee hired over 18 months ago, a "Jr" position
 * from the hire date (historical row) and the current position from the middle of the tenure.
 * Salaries (hire + raise) only when DATA_MASTER_KEY is set; amounts are synthetic.
 */
async function seedHistory(
  db: SupabaseClient,
  orgId: string,
  seeded: DemoRow[],
  id: (r: DemoRow) => string,
) {
  const today = new Date().toISOString().slice(0, 10);
  const withHistory = new Set(
    (await readAll(db, "employee_job_history", "employee_id, kind", orgId, "seq"))
      .filter((r) => r.kind !== "baseline")
      .map((r) => String(r.employee_id)),
  );
  const picked = seeded.filter(
    (r, i) =>
      i % 3 === 0 &&
      r.position &&
      !r.exitDate &&
      plusMonths(r.hireDate, 18) < today &&
      !withHistory.has(id(r)),
  );
  const rows: Row[] = [];
  for (const r of picked) {
    const months = Math.max(
      6,
      Math.floor((Date.parse(today) - Date.parse(r.hireDate)) / (2 * 30.44 * 86400000)),
    );
    const base = {
      organization_id: orgId,
      employee_id: id(r),
      kind: "historical",
      source: "seed",
      changed_fields: ["position"],
      reason: "Demo",
    };
    rows.push({ ...base, effective_from: r.hireDate, position: `${r.position} Jr`.slice(0, 120) });
    rows.push({ ...base, effective_from: plusMonths(r.hireDate, months), position: r.position });
  }
  await insertAll(db, "employee_job_history", rows);

  if (!process.env.DATA_MASTER_KEY)
    return { jobRows: rows.length, salaries: 0, salarySkipped: true };
  const withSalary = new Set(
    (await readAll(db, "employee_compensations", "employee_id", orgId, "id")).map((r) =>
      String(r.employee_id),
    ),
  );
  const ring = await keyring(db, await wrappersFromEnv(), orgId, true);
  if (!ring) fail("could not open the org keys for salaries");
  const salaries: Row[] = [];
  for (const [i, r] of seeded.entries()) {
    if (i % 3 !== 0 || r.exitDate || withSalary.has(id(r))) continue;
    const start = 800000 + (i % 7) * 150000;
    const entries: [string, number, string][] = [[r.hireDate, start, "hire"]];
    const raiseOn = plusMonths(r.hireDate, 12);
    if (raiseOn < today) entries.push([raiseOn, Math.round(start * 1.35), "raise"]);
    for (const [on, amount, reason] of entries) {
      const rowId = crypto.randomUUID();
      salaries.push({
        id: rowId,
        organization_id: orgId,
        employee_id: id(r),
        effective_from: on,
        amount: await sealAmount(ring, orgId, rowId, `${amount}.00`),
        currency: "ARS",
        period: "monthly",
        reason,
      });
    }
  }
  await insertAll(db, "employee_compensations", salaries);
  return { jobRows: rows.length, salaries: salaries.length, salarySkipped: false };
}

/**
 * Demo survey campaigns (docs/B5-DESIGN.md section 7). Responses are only inserted into a
 * campaign that has none (survey_seed_responses appends), so a rerun changes nothing.
 */
async function seedSurveys(db: SupabaseClient, orgId: string, idByRef: Map<string, string>) {
  const { data: orgRow, error: localeError } = await db
    .from("organizations")
    .select("default_locale")
    .eq("id", orgId)
    .maybeSingle<{ default_locale: string | null }>();
  if (localeError) fail(`reading organization locale: ${localeError.message}`);
  const lang = orgRow?.default_locale === "en" ? "en" : "es";

  const demoIds = new Set(idByRef.values());
  const departments = new Map(
    (await readAll(db, "departments", "id, name", orgId, "name")).map((d) => [
      String(d.id),
      String(d.name),
    ]),
  );
  const people: DemoPerson[] = (
    await readAll(
      db,
      "employees",
      "id, department_id, location_id, hire_date, exit_date, work_email",
      orgId,
      "file_number",
    )
  )
    .filter((e) => demoIds.has(String(e.id)))
    .map((e) => ({
      id: String(e.id),
      departmentId: (e.department_id as string | null) ?? null,
      departmentName: e.department_id ? (departments.get(String(e.department_id)) ?? null) : null,
      locationId: (e.location_id as string | null) ?? null,
      hireDate: String(e.hire_date),
      exitDate: (e.exit_date as string | null) ?? null,
      hasWorkEmail: Boolean(e.work_email),
    }));

  const { catalogTemplate, findCatalogEntry } = await loadSurveyCatalog();
  let responses = 0;
  let kept = 0;
  for (const c of DEMO_CAMPAIGNS) {
    const entry = findCatalogEntry(c.humaKey);
    if (!entry) fail(`survey catalog has no template "${c.humaKey}"`);
    const template = catalogTemplate(entry, lang);
    const { invited, rows } = generateResponses(c, template.questions, people);
    if (rows.length < 5) fail(`survey "${c.name}": only ${rows.length} synthetic responses`);
    const { data: campaignId, error } = await db.rpc("survey_seed_campaign", {
      p_organization_id: orgId,
      p_payload: {
        humaKey: template.humaKey,
        categoryKey: template.categoryKey,
        templateName: template.name,
        templateDescription: template.description,
        questions: template.questions,
        name: c.name,
        // Noon UTC keeps both days inside the organization's local calendar.
        opensAt: `${opensOn(c)}T12:00:00Z`,
        closesAt: `${c.closesOn}T12:00:00Z`,
        invitedCount: invited,
      },
    });
    if (error || typeof campaignId !== "string")
      fail(`seeding survey "${c.name}": ${error?.message ?? "no id"}`);

    // service_role can read the anonymous responses (B10 export), only to count them here.
    const { count, error: countError } = await db
      .from("survey_responses")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("campaign_id", campaignId);
    if (countError) fail(`counting survey responses: ${countError.message}`);
    if ((count ?? 0) > 0) {
      kept++;
      continue;
    }
    const { data: inserted, error: rowsError } = await db.rpc("survey_seed_responses", {
      p_organization_id: orgId,
      p_campaign: campaignId,
      p_rows: rows,
    });
    if (rowsError) fail(`seeding responses of "${c.name}": ${rowsError.message}`);
    responses += Number(inserted ?? 0);
  }
  return { campaigns: DEMO_CAMPAIGNS.length, responses, kept };
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
