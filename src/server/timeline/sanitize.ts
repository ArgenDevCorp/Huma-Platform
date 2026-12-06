/**
 * Raw row → TimelineItem by whitelist (B19 decision 16). Nothing outside the fixed fields of
 * each kind leaves the server: never `changes` raw, notes, reasons typed by the employee,
 * evidence, IPs, amounts without permission or identity values (Ley 26.743).
 */
import type { JobChange, StageKind, TimelineItem } from "@/lib/timeline/types";
import { STAGE_KINDS } from "@/lib/timeline/types";
import { PROFILE_JOB_KEYS } from "@/lib/timeline/merge";

export const IDENTITY_KEYS = [
  "first_name",
  "last_name",
  "work_email",
  "gender",
  "gender_other",
  "birth_date",
  "identity",
] as const;

export type RawEvent = {
  id: number | string;
  event_type: string;
  effective_date: string;
  from_stage: string | null;
  to_stage: string | null;
  changes: Record<string, unknown> | null;
  actor_user_id: string | null;
  created_at: string;
};

export type Actor = { actorName: string | null; actor: TimelineItem["actor"] };
export type ActorOf = (userId: string | null) => Actor;

function base(id: string, on: string, at: string | null, actor: Actor) {
  return { id, on, at, upcoming: false, ...actor };
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Fields of a profile_updated event: from `fields` (B19 shape) or the keys of from/to. */
function profileFields(changes: Record<string, unknown>): string[] {
  if (Array.isArray(changes.fields)) return changes.fields.filter((f) => typeof f === "string");
  return [...new Set([...Object.keys(obj(changes.from)), ...Object.keys(obj(changes.to))])];
}

/** Non-identity, non-job labels plus one identity flag (identity names never leave). */
export function sanitizeProfile(ev: RawEvent, actorOf: ActorOf): TimelineItem | null {
  const fields = profileFields(obj(ev.changes));
  const identity = fields.some((f) => (IDENTITY_KEYS as readonly string[]).includes(f));
  // Whitelist: besides identity (one flag) and the job keys (job_changed), only hire_date.
  const rest = fields.filter((f) => f === "hire_date");
  if (!identity && rest.length === 0) return null;
  return {
    ...base(`event:${ev.id}`, ev.effective_date, ev.created_at, actorOf(ev.actor_user_id)),
    kind: "profile_updated",
    data: { kind: "profile_updated", fields: rest, identity },
  };
}

/** Pre-B19 job keys of profile_updated (modality, contract type, schedule) as job changes. */
export function legacyProfileJobChanges(ev: RawEvent): JobChange[] {
  const changes = obj(ev.changes);
  const from = obj(changes.from);
  const to = obj(changes.to);
  return PROFILE_JOB_KEYS.filter((k) => k in from || k in to).map((field) => ({
    field,
    from: str(from[field]),
    to: str(to[field]),
  }));
}

/** Pre-B19 position/department/location/manager events as job changes (names resolved). */
export function legacyJobChange(
  ev: RawEvent,
  managerName: (id: string | null) => string | null,
): JobChange | null {
  const changes = obj(ev.changes);
  const from = obj(changes.from);
  const to = obj(changes.to);
  const place = (v: Record<string, unknown>) =>
    [str(v.city), str(v.country)].filter(Boolean).join(", ") || null;
  switch (ev.event_type) {
    case "position_changed":
      return { field: "position", from: str(from.position), to: str(to.position) };
    case "department_changed":
      return { field: "department_id", from: str(from.department), to: str(to.department) };
    case "location_changed":
      return { field: "location_id", from: place(from), to: place(to) };
    case "manager_changed":
      return {
        field: "manager_id",
        from: managerName(str(from.managerId)),
        to: managerName(str(to.managerId)),
      };
  }
  return null;
}

export function sanitizeEvent(
  ev: RawEvent,
  opts: {
    actorOf: ActorOf;
    employeeName: (id: string | null) => string | null;
    sensitiveLabels: boolean;
    exit?: { exitType: string | null; reason: string | null } | null;
  },
): TimelineItem | null {
  const actor = opts.actorOf(ev.actor_user_id);
  const b = base(`event:${ev.id}`, ev.effective_date, ev.created_at, actor);
  if ((STAGE_KINDS as readonly string[]).includes(ev.event_type)) {
    const kind = ev.event_type as StageKind;
    return { ...b, kind, data: { kind, fromStage: ev.from_stage, toStage: ev.to_stage } };
  }
  switch (ev.event_type) {
    case "offboarding_started":
      return {
        ...b,
        kind: "offboarding_started",
        data: {
          kind: "offboarding_started",
          exitDate: ev.effective_date,
          ...(opts.exit ? { exitType: opts.exit.exitType, reason: opts.exit.reason } : {}),
        },
      };
    case "profile_updated":
      return sanitizeProfile(ev, opts.actorOf);
    case "sensitive_updated": {
      const fields = profileFields(obj(ev.changes)).filter(
        (f) => !(IDENTITY_KEYS as readonly string[]).includes(f),
      );
      return {
        ...b,
        kind: "sensitive_updated",
        data: opts.sensitiveLabels
          ? { kind: "sensitive_updated", fields }
          : { kind: "sensitive_updated" },
      };
    }
    case "buddy_changed": {
      const change = obj(obj(ev.changes).buddyEmployeeId);
      return {
        ...b,
        kind: "buddy_changed",
        data: {
          kind: "buddy_changed",
          fromName: opts.employeeName(str(change.from)),
          toName: opts.employeeName(str(change.to)),
        },
      };
    }
  }
  return null;
}

export type RawRecipient = {
  id: string;
  status: string;
  sent_on: string;
  signed_on: string | null;
  declined_at: string | null;
  created_at: string;
  document: { name: string; category: string | null; created_by: string | null } | null;
};

/** sent + signed/declined items of one recipient row (cancelled rows are dropped). */
export function sanitizeRecipient(
  r: RawRecipient,
  actorOf: ActorOf,
  dateOf: (ts: string) => string,
): TimelineItem[] {
  if (r.status === "cancelled" || !r.document) return [];
  const doc = { name: r.document.name, category: r.document.category };
  const out: TimelineItem[] = [
    {
      ...base(`document:${r.id}:sent`, r.sent_on, r.created_at, actorOf(r.document.created_by)),
      kind: "document_sent",
      data: { kind: "document_sent", ...doc },
    },
  ];
  if ((r.status === "signed" || r.status === "signed_offline") && r.signed_on) {
    out.push({
      ...base(`document:${r.id}:signed`, r.signed_on, null, { actorName: null, actor: null }),
      kind: "document_signed",
      data: { kind: "document_signed", ...doc, offline: r.status === "signed_offline" },
    });
  }
  if (r.status === "declined" && r.declined_at) {
    out.push({
      ...base(`document:${r.id}:declined`, dateOf(r.declined_at), r.declined_at, {
        actorName: null,
        actor: null,
      }),
      kind: "document_declined",
      data: { kind: "document_declined", ...doc },
    });
  }
  return out;
}
