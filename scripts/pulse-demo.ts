/**
 * Demo onboarding pulses (B20 T9). admin:seed-demo calls `seedPulses` after the roster: answered
 * check-ins for the most recent hires of the demo company, with ok / watch / at_risk cases and
 * fictitious comments (no health data, no real people). Written through the service_role-only
 * `onboarding_pulse_seed`, which refuses any company that is not the demo one, creates the
 * invitations without a token and turns pulses on (without overwriting existing settings).
 *
 * The signal (watch / at_risk) appears after the next cron tick (`bun run cron:tick -- --at
 * <ISO>`): the seed never writes onboarding_risk_state. Mails the cron enqueues afterwards go to
 * the demo's fictitious addresses, which the worker suppresses (`demo_address`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildPulseQuestions,
  PULSE_CATALOG_VERSION,
  pulseStage,
} from "../src/lib/onboarding-pulses/catalog";

export type PulseDemoHire = {
  id: string;
  hireDate: string;
  managerId: string | null;
  firstName: string;
  hasBuddy: boolean;
  buddyId: string | null;
};

type Mood = "ok" | "watch" | "at_risk";

export type PulseSeedRow = {
  employeeId: string;
  respondentEmployeeId: string;
  audience: "new_hire" | "buddy";
  offsetDays: number;
  questions: ReturnType<typeof buildPulseQuestions>;
  answers: Record<string, number | boolean | string>;
  submittedAt: string;
  catalogVersion: string;
};

const COMMENTS: Record<Mood, string[]> = {
  ok: ["Todo muy bien por ahora, el equipo me ayudó mucho.", "Contento con la primera etapa."],
  watch: [
    "Me falta el acceso a una herramienta interna.",
    "Me costó ubicarme con las prioridades.",
  ],
  at_risk: [
    "No tengo claro qué se espera de mí y no consigo reunirme con mi líder.",
    "Todavía no tengo equipo ni accesos para trabajar.",
  ],
};

const MOODS: Mood[] = [
  "ok",
  "ok",
  "watch",
  "at_risk",
  "ok",
  "watch",
  "at_risk",
  "ok",
  "watch",
  "ok",
];

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function newHireAnswers(
  qs: PulseSeedRow["questions"],
  mood: Mood,
  i: number,
): PulseSeedRow["answers"] {
  const out: PulseSeedRow["answers"] = {};
  for (const q of qs) {
    if (q.type === "scale") {
      const base = mood === "ok" ? 4 : mood === "watch" ? 3 : 2;
      // A couple of low answers in watch; low across the board in at_risk.
      out[q.id] =
        mood === "watch" && (q.id === "nh_setup" || q.id === "nh_resources")
          ? 2
          : base + (i % 2 && mood === "ok" ? 1 : 0);
    } else if (q.type === "yes_no") {
      out[q.id] = q.id === "nh_help" ? mood === "at_risk" : mood !== "at_risk";
    } else {
      out[q.id] = COMMENTS[mood][i % COMMENTS[mood].length];
    }
  }
  return out;
}

function buddyAnswers(qs: PulseSeedRow["questions"], mood: Mood): PulseSeedRow["answers"] {
  const out: PulseSeedRow["answers"] = {};
  for (const q of qs) {
    if (q.type === "scale") out[q.id] = mood === "at_risk" ? 2 : 4;
    else if (q.type === "yes_no") out[q.id] = q.id === "bd_concern" ? mood === "at_risk" : true;
  }
  return out;
}

/** Pure: answered pulses (day 7 and, when it already passed, day 30) for up to 12 hires. */
export function buildPulseRows(
  hires: PulseDemoHire[],
  today: string,
  locale: string,
): PulseSeedRow[] {
  const rows: PulseSeedRow[] = [];
  hires.slice(0, 12).forEach((h, i) => {
    const mood = MOODS[i % MOODS.length];
    for (const offset of [7, 30]) {
      const due = addDays(h.hireDate, offset);
      const answeredOn = addDays(due, 1);
      if (answeredOn >= today) continue;
      const stage = pulseStage(offset);
      const qs = buildPulseQuestions({
        audience: "new_hire",
        stage,
        locale,
        hasBuddy: h.hasBuddy,
      });
      rows.push({
        employeeId: h.id,
        respondentEmployeeId: h.id,
        audience: "new_hire",
        offsetDays: offset,
        questions: qs,
        answers: newHireAnswers(qs, mood, i),
        submittedAt: `${answeredOn}T15:00:00Z`,
        catalogVersion: PULSE_CATALOG_VERSION,
      });
      if (h.buddyId && h.buddyId !== h.managerId) {
        const bq = buildPulseQuestions({
          audience: "buddy",
          stage,
          locale,
          subjectFirstName: h.firstName,
          hasBuddy: true,
        });
        rows.push({
          employeeId: h.id,
          respondentEmployeeId: h.buddyId,
          audience: "buddy",
          offsetDays: offset,
          questions: bq,
          answers: buddyAnswers(bq, mood),
          submittedAt: `${answeredOn}T16:00:00Z`,
          catalogVersion: PULSE_CATALOG_VERSION,
        });
      }
    }
  });
  return rows;
}

/** Seeds the demo company's pulses. Returns how many answered pulses were inserted. */
export async function seedPulses(
  db: SupabaseClient,
  orgId: string,
  demoIds: Set<string>,
  today: string,
  locale: string,
): Promise<{ inserted: number; hires: number }> {
  const from = addDays(today, -120);
  const to = addDays(today, -8);
  const { data: people, error } = await db
    .from("employees")
    .select("id, hire_date, manager_id, first_name, stage")
    .eq("organization_id", orgId)
    .in("stage", ["upcoming_hire", "onboarding", "active"])
    .gte("hire_date", from)
    .lte("hire_date", to)
    .order("hire_date", { ascending: false })
    .limit(40);
  if (error) throw new Error(`reading recent hires: ${error.message}`);
  const recent = (people ?? []).filter((p) => demoIds.has(String(p.id)));
  const { data: buddies, error: bErr } = await db
    .from("onboarding_buddies")
    .select("employee_id, buddy_employee_id")
    .eq("organization_id", orgId)
    .is("ended_at", null);
  if (bErr) throw new Error(`reading buddies: ${bErr.message}`);
  const buddyOf = new Map(
    (buddies ?? []).map((b) => [String(b.employee_id), String(b.buddy_employee_id)]),
  );
  const hires: PulseDemoHire[] = recent.map((p) => {
    const buddyId = buddyOf.get(String(p.id)) ?? null;
    const managerId = (p.manager_id as string | null) ?? null;
    return {
      id: String(p.id),
      hireDate: String(p.hire_date),
      managerId,
      firstName: String(p.first_name ?? ""),
      buddyId,
      hasBuddy: buddyId !== null && buddyId !== managerId,
    };
  });
  const rows = buildPulseRows(hires, today, locale);
  if (rows.length === 0) return { inserted: 0, hires: hires.length };
  const { data, error: seedError } = await db.rpc("onboarding_pulse_seed", {
    p_organization_id: orgId,
    p_rows: rows,
  });
  if (seedError) throw new Error(`seeding pulses: ${seedError.message}`);
  return { inserted: typeof data === "number" ? data : 0, hires: hires.length };
}
