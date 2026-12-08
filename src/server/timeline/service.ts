/**
 * B19 parts C and D: person timeline and snapshot, assembled in the app server from one RLS
 * read per source (each only when the caller has that source's permission; RLS filters
 * again). Explicit columns only; free text (notes, decline reasons, messages), evidence, IPs
 * and raw `changes` never leave this module (sanitize.ts). If a source fails, the call fails;
 * the only exception is the salary without keys (`unavailable`).
 */
import { jobChanges, jobStateAt } from "@/lib/job-history/fold";
import { JOB_FIELDS, type JobField, type JobHistoryRow } from "@/lib/job-history/types";
import { addDays, orgDayStart, orgToday } from "@/lib/org-today";
import { derivedMilestones, isLegacyJobEvent, sortTimeline } from "@/lib/timeline/merge";
import {
  canEditJobHistory,
  canSeeSensitiveLabels,
  visibleSources,
} from "@/lib/timeline/permissions";
import { daysBetween, seniorityDays, statusAt } from "@/lib/timeline/status-at";
import type {
  EmployeeSnapshot,
  JobChange,
  TimelineItem,
  TimelineResponse,
  TimelineSource,
} from "@/lib/timeline/types";
import {
  auditCompensationView,
  fetchCompensationRows,
  openCompensations,
} from "../compensation/service";
import { EncryptionUnavailableError } from "../crypto/errors";
import { fetchJobRows } from "../job-history/service";
import { failDb, PeopleError, type PeopleContext } from "../people/context";
import {
  legacyJobChange,
  legacyProfileJobChanges,
  sanitizeEvent,
  sanitizeRecipient,
  type Actor,
  type RawEvent,
  type RawRecipient,
} from "./sanitize";

/** Max rows per source (decision 15); reaching it marks the source as truncated. */
export const SOURCE_CAP = 500;

type Employee = {
  id: string;
  hire_date: string;
  exit_date: string | null;
  probation_end_on: string | null;
  contract_type: string | null;
};

type Q<T> = PromiseLike<{ data: T[] | null; error: { code?: string; message: string } | null }>;

type RawAbsenceRequest = {
  id: string;
  type_id: string;
  kind: "request" | "notice";
  status: "pending" | "approved" | "rejected" | "withdrawn" | "cancelled";
  start_on: string;
  end_on: string;
  submitted_at: string;
  decided_at: string | null;
};

export type PulseRow = {
  invitationId: string;
  audience: "new_hire" | "buddy" | "manager";
  offsetDays: number;
  dueOn: string;
  status: "sent" | "responded" | "expired" | "revoked";
  sentAt: string | null;
  respondedAt: string | null;
};

const PULSE_AUDIENCES = new Set(["new_hire", "buddy", "manager"]);
const PULSE_STATUSES = new Set(["sent", "responded", "expired", "revoked"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Real invitations only (projected `scheduled`/`skipped` entries are not history). Only the
 * whitelisted fields leave: never answers nor the attention signal (B19 / B20).
 */
export function pulseRows(data: unknown): PulseRow[] {
  const out: PulseRow[] = [];
  if (!Array.isArray(data)) return out;
  for (const e of data as { pulses?: unknown }[]) {
    if (!Array.isArray(e?.pulses)) continue;
    for (const p of e.pulses as Record<string, unknown>[]) {
      if (typeof p?.invitationId !== "string") continue;
      if (!PULSE_AUDIENCES.has(p.audience as string) || !PULSE_STATUSES.has(p.status as string))
        continue;
      if (typeof p.dueOn !== "string" || !ISO_DATE.test(p.dueOn)) continue;
      out.push({
        invitationId: p.invitationId,
        audience: p.audience as PulseRow["audience"],
        offsetDays: Number(p.offsetDays) || 0,
        dueOn: p.dueOn,
        status: p.status as PulseRow["status"],
        sentAt: typeof p.sentAt === "string" ? p.sentAt : null,
        respondedAt: typeof p.respondedAt === "string" ? p.respondedAt : null,
      });
    }
  }
  return out;
}

/** Done, visible onboarding steps with a server-stamped doneOn (B20 decision 16). */
export function checklistSteps(state: unknown): { id: string; title: string; doneOn: string }[] {
  if (!state || typeof state !== "object") return [];
  const st = state as { phases?: unknown; hiddenStepIds?: unknown; hiddenPhaseIds?: unknown };
  const hiddenSteps = new Set(Array.isArray(st.hiddenStepIds) ? st.hiddenStepIds : []);
  const hiddenPhases = new Set(Array.isArray(st.hiddenPhaseIds) ? st.hiddenPhaseIds : []);
  const out: { id: string; title: string; doneOn: string }[] = [];
  const seen = new Set<number>();
  if (!Array.isArray(st.phases)) return out;
  for (const ph of st.phases as Record<string, unknown>[]) {
    if (!ph || typeof ph !== "object" || hiddenPhases.has(ph.id)) continue;
    if (!Array.isArray(ph.steps)) continue;
    for (const s of ph.steps as Record<string, unknown>[]) {
      if (!s || typeof s !== "object" || typeof s.id !== "number") continue;
      if (hiddenSteps.has(s.id) || s.done !== true) continue;
      if (typeof s.doneOn !== "string" || !ISO_DATE.test(s.doneOn) || seen.has(s.id)) continue;
      seen.add(s.id);
      const title = typeof s.title === "string" && s.title.trim() ? s.title.trim() : "-";
      out.push({ id: String(s.id), title: title.slice(0, 200), doneOn: s.doneOn });
    }
  }
  return out.sort((a, b) => b.doneOn.localeCompare(a.doneOn));
}

async function rows<T>(query: Q<T>, where: string): Promise<T[]> {
  const { data, error } = await query;
  if (error) failDb(error, where);
  return data ?? [];
}

async function loadEmployee(ctx: PeopleContext, employeeId: string) {
  const [emp, org] = await Promise.all([
    ctx.db
      .from("employees")
      .select("id, hire_date, exit_date, probation_end_on, contract_type")
      .eq("organization_id", ctx.orgId)
      .eq("id", employeeId)
      .maybeSingle<Employee>(),
    ctx.db
      .from("organizations")
      .select("probation_months")
      .eq("id", ctx.orgId)
      .maybeSingle<{ probation_months: number }>(),
  ]);
  if (emp.error) failDb(emp.error, "employees");
  if (!emp.data) throw new PeopleError("not_found");
  return { employee: emp.data, probationMonths: org.data?.probation_months ?? 0 };
}

function capped<T>(list: T[], source: TimelineSource, truncated: Set<TimelineSource>): T[] {
  if (list.length > SOURCE_CAP) {
    truncated.add(source);
    return list.slice(0, SOURCE_CAP);
  }
  return list;
}

/** Display names for job values: departments, locations and people by id (current names). */
async function nameMaps(ctx: PeopleContext, employeeIds: string[]) {
  const ids = [...new Set(employeeIds.filter(Boolean))];
  const [deps, locs, people] = await Promise.all([
    rows<{ id: string; name: string }>(
      ctx.db.from("departments").select("id, name").eq("organization_id", ctx.orgId),
      "departments",
    ),
    rows<{ id: string; country: string; city: string }>(
      ctx.db.from("locations").select("id, country, city").eq("organization_id", ctx.orgId),
      "locations",
    ),
    ids.length
      ? rows<{ id: string; full_name: string }>(
          ctx.db
            .from("employees")
            .select("id, full_name")
            .eq("organization_id", ctx.orgId)
            .in("id", ids),
          "employees",
        )
      : Promise.resolve([]),
  ]);
  const dep = new Map(deps.map((d) => [d.id, d.name]));
  const loc = new Map(locs.map((l) => [l.id, [l.city, l.country].filter(Boolean).join(", ")]));
  const person = new Map(people.map((p) => [p.id, p.full_name]));
  const display = (field: JobField, value: string | null): string | null => {
    if (value === null) return null;
    if (field === "department_id") return dep.get(value) ?? null;
    if (field === "location_id") return loc.get(value) ?? null;
    if (field === "manager_id") return person.get(value) ?? null;
    return value;
  };
  return { display, personName: (id: string | null) => (id ? (person.get(id) ?? null) : null) };
}

/** Decision 20: profile name, "former user" when unreadable, "system" without id. */
async function actorResolver(ctx: PeopleContext, userIds: (string | null)[]) {
  const ids = [...new Set(userIds.filter((u): u is string => !!u))];
  const profiles = ids.length
    ? await rows<{ user_id: string; first_name: string | null; last_name: string | null }>(
        ctx.db.from("profiles").select("user_id, first_name, last_name").in("user_id", ids),
        "profiles",
      )
    : [];
  const names = new Map(
    profiles.map((p) => [p.user_id, [p.first_name, p.last_name].filter(Boolean).join(" ")]),
  );
  return (userId: string | null): Actor => {
    if (!userId) return { actorName: null, actor: "system" };
    const name = names.get(userId);
    return name ? { actorName: name, actor: "user" } : { actorName: null, actor: "former" };
  };
}

function dateIn(timeZone: string) {
  return (ts: string) => orgToday(timeZone, new Date(ts));
}

export async function getEmployeeTimeline(
  ctx: PeopleContext,
  employeeId: string,
): Promise<TimelineResponse> {
  const { employee, probationMonths } = await loadEmployee(ctx, employeeId);
  const today = orgToday(ctx.timezone);
  const toDate = dateIn(ctx.timezone);
  const sources = visibleSources(ctx.access, ctx.role);
  const can = new Set(sources);
  const truncated = new Set<TimelineSource>();
  const unavailable: TimelineSource[] = [];
  const db = ctx.db;
  const org = ctx.orgId;
  const lim = SOURCE_CAP + 1;
  const none = <T>() => Promise.resolve([] as T[]);

  const [
    events,
    exits,
    jobRows,
    preboarding,
    compRaw,
    absences,
    absenceTypes,
    recipients,
    files,
    generated,
    surveys,
    alerts,
    agreements,
  ] = await Promise.all([
    rows<RawEvent>(
      db
        .from("employment_lifecycle_events")
        .select(
          "id, event_type, effective_date, from_stage, to_stage, changes, actor_user_id, created_at",
        )
        .eq("organization_id", org)
        .eq("employee_id", employeeId)
        .order("created_at", { ascending: false })
        .limit(lim),
      "employment_lifecycle_events",
    ),
    can.has("exit_details")
      ? rows<{
          id: string;
          exit_date: string;
          exit_type: string | null;
          reason: string | null;
          created_at: string;
        }>(
          db
            .from("exit_details")
            .select("id, exit_date, exit_type, reason, created_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .order("created_at", { ascending: false })
            .limit(lim),
          "exit_details",
        )
      : none<{
          id: string;
          exit_date: string;
          exit_type: string | null;
          reason: string | null;
          created_at: string;
        }>(),
    fetchJobRows(ctx, employeeId, lim),
    can.has("preboarding")
      ? rows<{
          id: string;
          submitted_at: string;
          fields_submitted: string[] | null;
          files_submitted: number | null;
        }>(
          db
            .from("preboarding_submissions")
            .select("id, submitted_at, fields_submitted, files_submitted")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .not("submitted_at", "is", null)
            .limit(lim),
          "preboarding_submissions",
        )
      : none<{
          id: string;
          submitted_at: string;
          fields_submitted: string[] | null;
          files_submitted: number | null;
        }>(),
    can.has("compensation") ? fetchCompensationRows(ctx, employeeId, lim) : Promise.resolve([]),
    can.has("absence")
      ? rows<{
          id: string;
          type_id: string;
          start_on: string;
          end_on: string;
          proof_file_id: string | null;
          created_by: string | null;
          created_at: string;
        }>(
          db
            .from("absences")
            .select("id, type_id, start_on, end_on, proof_file_id, created_by, created_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .is("cancelled_at", null)
            .order("start_on", { ascending: false })
            .limit(lim),
          "absences",
        )
      : none<{
          id: string;
          type_id: string;
          start_on: string;
          end_on: string;
          proof_file_id: string | null;
          created_by: string | null;
          created_at: string;
        }>(),
    can.has("absence")
      ? rows<{ id: string; key: string | null; name: string | null }>(
          db.from("absence_types").select("id, key, name").eq("organization_id", org),
          "absence_types",
        )
      : none<{ id: string; key: string | null; name: string | null }>(),
    can.has("document")
      ? rows<Omit<RawRecipient, "document"> & { document_id: string }>(
          db
            .from("document_recipients")
            .select("id, status, sent_on, signed_on, declined_at, created_at, document_id")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .order("created_at", { ascending: false })
            .limit(lim),
          "document_recipients",
        )
      : none<Omit<RawRecipient, "document"> & { document_id: string }>(),
    can.has("file")
      ? rows<{
          id: string;
          name: string;
          category: string | null;
          created_by: string | null;
          created_at: string;
        }>(
          db
            .from("employee_files")
            .select("id, name, category, created_by, created_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .in("source", ["record", "preboarding"])
            .order("created_at", { ascending: false })
            .limit(lim),
          "employee_files",
        )
      : none<{
          id: string;
          name: string;
          category: string | null;
          created_by: string | null;
          created_at: string;
        }>(),
    can.has("generated")
      ? rows<{ id: string; title: string; created_by: string | null; created_at: string }>(
          db
            .from("generated_documents")
            .select("id, title, created_by, created_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .order("created_at", { ascending: false })
            .limit(lim),
          "generated_documents",
        )
      : none<{ id: string; title: string; created_by: string | null; created_at: string }>(),
    can.has("survey")
      ? (async () => {
          const { data, error } = await db.rpc("employee_survey_invitations", {
            p_org: org,
            p_employee: employeeId,
          });
          if (error) failDb(error, "employee_survey_invitations");
          return (data ?? []) as {
            campaign_id: string;
            campaign_name: string;
            kind: string;
            campaign_status: string;
            invited_on: string;
          }[];
        })()
      : Promise.resolve([]),
    can.has("leader_alert")
      ? rows<{
          id: string;
          milestone: string;
          milestone_on: string;
          sent_at: string | null;
          done_at: string | null;
        }>(
          db
            .from("leader_alert_log")
            .select("id, milestone, milestone_on, sent_at, done_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .order("milestone_on", { ascending: false })
            .limit(lim),
          "leader_alert_log",
        )
      : none<{
          id: string;
          milestone: string;
          milestone_on: string;
          sent_at: string | null;
          done_at: string | null;
        }>(),
    can.has("labor_agreement")
      ? rows<{
          id: string;
          agreement_id: string | null;
          effective_from: string;
          category: string | null;
          created_by: string | null;
          created_at: string;
        }>(
          db
            .from("employee_labor_agreements")
            .select("id, agreement_id, effective_from, category, created_by, created_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .order("effective_from", { ascending: false })
            .limit(lim),
          "employee_labor_agreements",
        )
      : none<{
          id: string;
          agreement_id: string | null;
          effective_from: string;
          category: string | null;
          created_by: string | null;
          created_at: string;
        }>(),
  ]);

  // B14 part B and B20 sources (merged after the first B19 batch).
  const [requests, pulses, checklist] = await Promise.all([
    can.has("absence_request")
      ? rows<RawAbsenceRequest>(
          db
            .from("absence_requests")
            .select("id, type_id, kind, status, start_on, end_on, submitted_at, decided_at")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .order("submitted_at", { ascending: false })
            .limit(lim),
          "absence_requests",
        )
      : none<RawAbsenceRequest>(),
    can.has("onboarding_pulse")
      ? (async () => {
          const { data, error } = await db.rpc("onboarding_pulse_status", {
            p_org: org,
            p_employee: employeeId,
          });
          if (error) failDb(error, "onboarding_pulse_status");
          return pulseRows(data);
        })()
      : Promise.resolve([] as PulseRow[]),
    can.has("onboarding_step")
      ? rows<{ state: unknown }>(
          db
            .from("employee_checklists")
            .select("state")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .eq("kind", "onboarding")
            .limit(1),
          "employee_checklists",
        )
      : none<{ state: unknown }>(),
  ]);

  // Second wave: documents and agreement names.
  const docIds = [...new Set(recipients.map((r) => r.document_id))];
  const agreementIds = [
    ...new Set(agreements.map((a) => a.agreement_id).filter((x): x is string => !!x)),
  ];
  const [docs, agreementNames] = await Promise.all([
    docIds.length
      ? rows<{ id: string; name: string; category: string | null; created_by: string | null }>(
          db
            .from("documents")
            .select("id, name, category, created_by")
            .eq("organization_id", org)
            .in("id", docIds),
          "documents",
        )
      : Promise.resolve(
          [] as { id: string; name: string; category: string | null; created_by: string | null }[],
        ),
    agreementIds.length
      ? rows<{ id: string; name: string }>(
          db
            .from("labor_agreements")
            .select("id, name")
            .eq("organization_id", org)
            .in("id", agreementIds),
          "labor_agreements",
        )
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);

  const evs = capped(events, "lifecycle", truncated);
  const jobs = capped(jobRows, "job", truncated);
  const baseline = jobs.find((r) => r.kind === "baseline") ?? null;

  // Names for managers (job values and legacy events) and buddies.
  const personIds: string[] = [];
  for (const r of jobs) if (r.values.manager_id) personIds.push(r.values.manager_id);
  for (const e of evs) {
    const c = (e.changes ?? {}) as Record<string, Record<string, unknown> | undefined>;
    for (const side of ["from", "to"] as const) {
      const v = c[side]?.managerId;
      if (typeof v === "string") personIds.push(v);
    }
    const b = (c.buddyEmployeeId ?? {}) as Record<string, unknown>;
    for (const v of [b.from, b.to]) if (typeof v === "string") personIds.push(v);
  }
  const names = await nameMaps(ctx, personIds);

  // Compensation (decrypt; without keys the source is omitted, not the whole call).
  let comps: Awaited<ReturnType<typeof openCompensations>> = [];
  if (can.has("compensation")) {
    try {
      comps = await openCompensations(
        ctx,
        capped(compRaw, "compensation", truncated).filter((c) => c.voided_at === null),
      );
    } catch (error) {
      if (!(error instanceof EncryptionUnavailableError)) throw error;
      console.error("timeline: compensation unavailable");
      unavailable.push("compensation");
    }
  }

  const actorOf = await actorResolver(ctx, [
    ...evs.map((e) => e.actor_user_id),
    ...jobs.map((r) => r.recordedBy),
    ...comps.map((c) => c.recordedBy),
    ...absences.map((a) => a.created_by),
    ...docs.map((d) => d.created_by),
    ...files.map((f) => f.created_by),
    ...generated.map((g) => g.created_by),
    ...agreements.map((a) => a.created_by),
  ]);

  const items: TimelineItem[] = [];
  const sensitiveLabels = canSeeSensitiveLabels(ctx.access);

  // Lifecycle events.
  for (const ev of evs) {
    if (
      ["position_changed", "department_changed", "location_changed", "manager_changed"].includes(
        ev.event_type,
      )
    ) {
      if (!isLegacyJobEvent(ev.created_at, baseline?.recordedAt ?? null)) continue;
      const change = legacyJobChange(ev, names.personName);
      if (change) {
        items.push({
          id: `event:${ev.id}`,
          kind: "job_changed",
          on: ev.effective_date,
          at: ev.created_at,
          upcoming: false,
          ...actorOf(ev.actor_user_id),
          data: { kind: "job_changed", changes: [change], reason: null, entryId: null },
        });
      }
      continue;
    }
    if (
      ev.event_type === "profile_updated" &&
      isLegacyJobEvent(ev.created_at, baseline?.recordedAt ?? null)
    ) {
      const changes = legacyProfileJobChanges(ev);
      if (changes.length > 0) {
        items.push({
          id: `event:${ev.id}:job`,
          kind: "job_changed",
          on: ev.effective_date,
          at: ev.created_at,
          upcoming: false,
          ...actorOf(ev.actor_user_id),
          data: { kind: "job_changed", changes, reason: null, entryId: null },
        });
      }
    }
    let exit: { exitType: string | null; reason: string | null } | null = null;
    if (ev.event_type === "offboarding_started" && can.has("exit_details")) {
      const match = exits
        .filter((x) => x.exit_date === ev.effective_date && x.created_at <= ev.created_at)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
      exit = match ? { exitType: match.exit_type, reason: match.reason } : null;
    }
    const item = sanitizeEvent(ev, {
      actorOf,
      employeeName: names.personName,
      sensitiveLabels,
      exit,
    });
    if (item) items.push(item);
  }

  // Job history (non-baseline, live).
  for (const { row, changes } of jobChanges(jobs)) {
    const shown: JobChange[] = changes.map((c) => ({
      field: c.field,
      from: names.display(c.field, c.from),
      to: names.display(c.field, c.to),
    }));
    items.push({
      id: `job:${row.id}`,
      kind: "job_changed",
      on: row.effectiveFrom,
      at: row.recordedAt,
      upcoming: false,
      ...actorOf(row.recordedBy),
      data: { kind: "job_changed", changes: shown, reason: row.reason, entryId: row.id },
    });
  }

  for (const p of capped(preboarding, "preboarding", truncated)) {
    items.push({
      id: `preboarding:${p.id}`,
      kind: "preboarding_submitted",
      on: toDate(p.submitted_at),
      at: p.submitted_at,
      upcoming: false,
      actorName: null,
      actor: null,
      data: {
        kind: "preboarding_submitted",
        fieldsCount: p.fields_submitted?.length ?? 0,
        filesCount: p.files_submitted ?? 0,
      },
    });
  }

  for (const c of comps) {
    items.push({
      id: `compensation:${c.id}`,
      kind: "compensation_changed",
      on: c.effectiveFrom,
      at: c.recordedAt,
      upcoming: false,
      ...actorOf(c.recordedBy),
      data: {
        kind: "compensation_changed",
        amount: c.amount,
        currency: c.currency,
        period: c.period,
        reason: c.reason,
      },
    });
  }
  if (comps.length > 0) await auditCompensationView(ctx, employeeId, "timeline");

  const types = new Map(absenceTypes.map((t) => [t.id, t]));
  for (const a of capped(absences, "absence", truncated)) {
    const type = types.get(a.type_id);
    items.push({
      id: `absence:${a.id}`,
      kind: "absence",
      on: a.start_on,
      at: a.created_at,
      upcoming: false,
      ...actorOf(a.created_by),
      data: {
        kind: "absence",
        typeName: type?.name ?? null,
        typeKey: type?.key ?? null,
        startOn: a.start_on,
        endOn: a.end_on,
        days: daysBetween(a.start_on, a.end_on) + 1,
        withProof: a.proof_file_id !== null,
      },
    });
  }

  const docById = new Map(docs.map((d) => [d.id, d]));
  for (const r of capped(recipients, "document", truncated)) {
    const d = docById.get(r.document_id);
    items.push(
      ...sanitizeRecipient(
        {
          ...r,
          document: d ? { name: d.name, category: d.category, created_by: d.created_by } : null,
        },
        actorOf,
        toDate,
      ),
    );
  }

  for (const f of capped(files, "file", truncated)) {
    items.push({
      id: `file:${f.id}`,
      kind: "file_added",
      on: toDate(f.created_at),
      at: f.created_at,
      upcoming: false,
      ...actorOf(f.created_by),
      data: { kind: "file_added", name: f.name, category: f.category },
    });
  }

  for (const g of capped(generated, "generated", truncated)) {
    items.push({
      id: `generated:${g.id}`,
      kind: "document_generated",
      on: toDate(g.created_at),
      at: g.created_at,
      upcoming: false,
      ...actorOf(g.created_by),
      data: { kind: "document_generated", title: g.title },
    });
  }

  for (const s of capped(surveys, "survey", truncated)) {
    items.push({
      id: `survey:${s.campaign_id}`,
      kind: "survey_invited",
      on: s.invited_on,
      at: null,
      upcoming: false,
      actorName: null,
      actor: null,
      data: {
        kind: "survey_invited",
        campaignName: s.campaign_name,
        surveyKind: s.kind,
        campaignStatus: s.campaign_status,
      },
    });
  }

  for (const a of capped(alerts, "leader_alert", truncated)) {
    items.push({
      id: `leader_alert:${a.id}`,
      kind: "leader_alert_sent",
      on: a.sent_at ? toDate(a.sent_at) : a.milestone_on,
      at: a.sent_at,
      upcoming: false,
      actorName: null,
      actor: "system",
      data: {
        kind: "leader_alert_sent",
        milestone: a.milestone,
        milestoneOn: a.milestone_on,
        done: a.done_at !== null,
      },
    });
  }

  const agreementName = new Map(agreementNames.map((a) => [a.id, a.name]));
  for (const a of capped(agreements, "labor_agreement", truncated)) {
    items.push({
      id: `labor_agreement:${a.id}`,
      kind: "labor_agreement_changed",
      on: a.effective_from,
      at: a.created_at,
      upcoming: false,
      ...actorOf(a.created_by),
      data: {
        kind: "labor_agreement_changed",
        agreementName: a.agreement_id ? (agreementName.get(a.agreement_id) ?? null) : null,
        category: a.category,
      },
    });
  }

  for (const r of capped(requests, "absence_request", truncated)) {
    const type = types.get(r.type_id);
    items.push({
      id: `absence_request:${r.id}`,
      kind: "absence_request",
      on: toDate(r.submitted_at),
      at: r.submitted_at,
      upcoming: false,
      // Only the person submits (submit_absence_request via the portal account, which has no
      // membership and so no readable profile): no actor line instead of "former user".
      actorName: null,
      actor: null,
      data: {
        kind: "absence_request",
        requestKind: r.kind,
        typeName: type?.name ?? null,
        typeKey: type?.key ?? null,
        startOn: r.start_on,
        endOn: r.end_on,
        status: r.status,
        decidedOn: r.decided_at ? toDate(r.decided_at) : null,
      },
    });
  }

  for (const p of capped(pulses, "onboarding_pulse", truncated)) {
    items.push({
      id: `onboarding_pulse:${p.invitationId}`,
      kind: "onboarding_pulse",
      on: p.respondedAt ? toDate(p.respondedAt) : p.sentAt ? toDate(p.sentAt) : p.dueOn,
      at: p.respondedAt ?? p.sentAt,
      upcoming: false,
      actorName: null,
      actor: "system",
      data: {
        kind: "onboarding_pulse",
        audience: p.audience,
        offsetDays: p.offsetDays,
        status: p.status,
      },
    });
  }

  for (const step of capped(checklistSteps(checklist[0]?.state), "onboarding_step", truncated)) {
    items.push({
      id: `onboarding_step:${step.id}`,
      kind: "onboarding_step_done",
      on: step.doneOn,
      at: null,
      upcoming: false,
      actorName: null,
      actor: null,
      data: { kind: "onboarding_step_done", title: step.title },
    });
  }

  items.push(
    ...derivedMilestones(
      {
        id: employee.id,
        hireDate: employee.hire_date,
        exitDate: employee.exit_date,
        probationEndOn: employee.probation_end_on,
        probationMonths,
        contractType: employee.contract_type,
      },
      today,
    ),
  );

  return {
    items: sortTimeline(items, today),
    sources,
    truncated: [...truncated],
    unavailable,
    canEditJob: canEditJobHistory(ctx.access),
    today,
    timezone: ctx.timezone,
  };
}

export async function getEmployeeSnapshot(
  ctx: PeopleContext,
  employeeId: string,
  on: string,
): Promise<EmployeeSnapshot> {
  const today = orgToday(ctx.timezone);
  if (on > today) throw new PeopleError("invalid");
  const { employee } = await loadEmployee(ctx, employeeId);
  const can = new Set(visibleSources(ctx.access, ctx.role));
  const db = ctx.db;
  const org = ctx.orgId;
  const toDate = dateIn(ctx.timezone);
  const unavailable: TimelineSource[] = [];

  const [jobs, reactivated, current] = await Promise.all([
    fetchJobRows(ctx, employeeId),
    rows<{ effective_date: string; changes: Record<string, unknown> | null }>(
      db
        .from("employment_lifecycle_events")
        .select("effective_date, changes")
        .eq("organization_id", org)
        .eq("employee_id", employeeId)
        .eq("event_type", "reactivated"),
      "employment_lifecycle_events",
    ),
    db
      .from("employees")
      .select(JOB_FIELDS.join(", "))
      .eq("organization_id", org)
      .eq("id", employeeId)
      .maybeSingle<Record<JobField, string | null>>(),
  ]);
  if (current.error) failDb(current.error, "employees");

  const spans = reactivated
    .map((r) => {
      const from = (r.changes?.from ?? {}) as Record<string, unknown>;
      return typeof from.exitDate === "string"
        ? { exitDate: from.exitDate, reactivatedOn: r.effective_date }
        : null;
    })
    .filter((s): s is { exitDate: string; reactivatedOn: string } => s !== null);

  const state = jobStateAt(jobs as JobHistoryRow[], on, current.data ?? undefined);
  const names = await nameMaps(ctx, state.manager_id ? [state.manager_id] : []);
  const job = Object.fromEntries(JOB_FIELDS.map((f) => [f, names.display(f, state[f])])) as Record<
    JobField,
    string | null
  >;

  const backfill = jobs.find((r) => r.kind === "baseline" && r.source === "backfill");
  const cutoverOn = backfill ? toDate(backfill.recordedAt) : null;

  const out: EmployeeSnapshot = {
    on,
    status: statusAt(on, { hireDate: employee.hire_date, exitDate: employee.exit_date }, spans),
    seniorityDays: seniorityDays(on, employee.hire_date),
    rehired: spans.length > 0,
    job,
    approximate: cutoverOn !== null && on < cutoverOn,
    cutoverOn,
    unavailable,
  };

  const tasks: Promise<void>[] = [];
  if (can.has("compensation")) {
    tasks.push(
      (async () => {
        const raw = (await fetchCompensationRows(ctx, employeeId)).filter(
          (c) => c.voided_at === null && c.effective_from <= on,
        );
        const latest = raw[0] ? [raw[0]] : [];
        try {
          const [c] = await openCompensations(ctx, latest);
          out.compensation = c
            ? { amount: c.amount, currency: c.currency, period: c.period }
            : null;
          if (c) await auditCompensationView(ctx, employeeId, "snapshot");
        } catch (error) {
          if (!(error instanceof EncryptionUnavailableError)) throw error;
          unavailable.push("compensation");
        }
      })(),
    );
  }
  if (can.has("absence")) {
    tasks.push(
      (async () => {
        const list = await rows<{ type_id: string }>(
          db
            .from("absences")
            .select("type_id")
            .eq("organization_id", org)
            .eq("employee_id", employeeId)
            .is("cancelled_at", null)
            .lte("start_on", on)
            .gte("end_on", on)
            .limit(1),
          "absences",
        );
        if (!list[0]) {
          out.absence = null;
          return;
        }
        const types = await rows<{ key: string | null; name: string | null }>(
          db
            .from("absence_types")
            .select("key, name")
            .eq("organization_id", org)
            .eq("id", list[0].type_id),
          "absence_types",
        );
        out.absence = { typeName: types[0]?.name ?? null, typeKey: types[0]?.key ?? null };
      })(),
    );
  }
  if (can.has("document")) {
    tasks.push(
      (async () => {
        const { count, error } = await db
          .from("document_recipients")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", org)
          .eq("employee_id", employeeId)
          .in("status", ["signed", "signed_offline"])
          .lte("signed_on", on);
        if (error) failDb(error, "document_recipients");
        out.signedDocuments = count ?? 0;
      })(),
    );
  }
  if (can.has("file")) {
    tasks.push(
      (async () => {
        const { count, error } = await db
          .from("employee_files")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", org)
          .eq("employee_id", employeeId)
          .in("source", ["record", "preboarding"])
          .lt("created_at", orgDayStart(ctx.timezone, addDays(on, 1)).toISOString());
        if (error) failDb(error, "employee_files");
        out.files = count ?? 0;
      })(),
    );
  }
  await Promise.all(tasks);
  return out;
}
