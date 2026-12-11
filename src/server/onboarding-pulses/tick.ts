/**
 * Onboarding cron step (B20 T4, contract "Cron"). Order: expire → materialize checklists →
 * issue due pulses (catalog + derived link, same `now` for due and issue) → reminders → health
 * process (help requests, signal, escalations, leader alerts, digest) → purges at 03:xx UTC.
 * Runs before `email.drain`, so what it enqueues leaves in the same tick. Each step catches its
 * own errors; logs carry counts and codes only (never tokens, hashes or employee ids).
 */
import { checklistFor } from "@/lib/onboarding-checklist";
import {
  buildPulseQuestions,
  isPulseAudience,
  isPulseStage,
  PULSE_CATALOG_VERSION,
} from "@/lib/onboarding-pulses/catalog";
import { newDerivedLink } from "../links";
import { createAdminClient } from "../supabase";

export type OnboardingTickDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
};

export const defaultOnboardingTickDeps = (): OnboardingTickDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  newLink: async () => {
    const link = await newDerivedLink("pulse");
    return { nonce: link.nonce, tokenHash: link.tokenHash };
  },
});

/** Batch size (contract "CPU": start with 50 and measure `exceededCpu` in staging). */
export const PULSE_BATCH = 50;

export type OnboardingTickReport = {
  expired: number | null;
  materialized: number | null;
  issued: number | null;
  reminded: number | null;
  health: Record<string, number> | null;
  purged: number | null;
};

type Raw = Record<string, unknown>;
const count = (data: unknown) => (typeof data === "number" && Number.isFinite(data) ? data : 0);
const rows = (data: unknown): Raw[] =>
  Array.isArray(data) ? (data.filter((x) => x && typeof x === "object") as Raw[]) : [];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function runOnboardingTick(
  deps: OnboardingTickDeps,
  now: Date,
): Promise<OnboardingTickReport> {
  const report: OnboardingTickReport = {
    expired: null,
    materialized: null,
    issued: null,
    reminded: null,
    health: null,
    purged: null,
  };
  const pNow = now.toISOString();

  try {
    const { data, error } = await deps.rpc("onboarding_pulse_expire", { p_now: pNow });
    if (error) console.error("onboarding.tick expire_failed", error.code);
    else report.expired = count(data);
  } catch {
    console.error("onboarding.tick expire_error");
  }

  try {
    const { data, error } = await deps.rpc("onboarding_materialize_due", {
      p_now: pNow,
      p_limit: PULSE_BATCH,
    });
    if (error) {
      console.error("onboarding.tick materialize_due_failed", error.code);
    } else {
      const items = rows(data).flatMap((r) => {
        const hire = typeof r.hire_date === "string" ? r.hire_date : "";
        if (!DATE.test(hire)) return [];
        return [
          {
            organizationId: r.organization_id,
            employeeId: r.employee_id,
            // PL-07: the company template (null = built-in default in the company language).
            state: {
              phases: checklistFor(hire, r.template, r.locale),
              hiddenStepIds: [],
              hiddenPhaseIds: [],
            },
          },
        ];
      });
      if (items.length === 0) {
        report.materialized = 0;
      } else {
        const res = await deps.rpc("onboarding_materialize_checklists", { p_items: items });
        if (res.error) console.error("onboarding.tick materialize_failed", res.error.code);
        else report.materialized = count(res.data);
      }
    }
  } catch {
    console.error("onboarding.tick materialize_error");
  }

  try {
    const { data, error } = await deps.rpc("onboarding_pulse_due", {
      p_now: pNow,
      p_limit: PULSE_BATCH,
    });
    if (error) {
      console.error("onboarding.tick due_failed", error.code);
    } else {
      const due = rows(data);
      if (due.length === 0) {
        report.issued = 0;
      } else {
        const items = [];
        for (const r of due) {
          if (!isPulseAudience(r.audience) || !isPulseStage(r.stage)) continue;
          const link = await deps.newLink();
          items.push({
            organizationId: r.organization_id,
            employeeId: r.employee_id,
            audience: r.audience,
            offsetDays: r.offset_days,
            respondentEmployeeId: r.respondent_employee_id,
            questions: buildPulseQuestions({
              audience: r.audience,
              stage: r.stage,
              locale: typeof r.locale === "string" ? r.locale : "es",
              subjectFirstName:
                typeof r.subject_first_name === "string" ? r.subject_first_name : "",
              hasBuddy: r.has_buddy === true,
            }),
            catalogVersion: PULSE_CATALOG_VERSION,
            tokenNonce: link.nonce,
            tokenHash: link.tokenHash,
          });
        }
        // Same p_now as onboarding_pulse_due (a simulated --at tick must not drop everything).
        const issued = await deps.rpc("onboarding_pulse_issue", { p_items: items, p_now: pNow });
        if (issued.error) console.error("onboarding.tick issue_failed", issued.error.code);
        else report.issued = count(issued.data);
      }
    }
  } catch {
    // Includes a missing LINK_SIGNING_SECRET: nothing is issued, the next tick retries.
    console.error("onboarding.tick issue_error");
  }

  try {
    const { data, error } = await deps.rpc("onboarding_pulse_due_reminders", {
      p_now: pNow,
      p_limit: PULSE_BATCH,
    });
    if (error) console.error("onboarding.tick remind_failed", error.code);
    else report.reminded = count(data);
  } catch {
    console.error("onboarding.tick remind_error");
  }

  try {
    const { data, error } = await deps.rpc("onboarding_health_process", { p_now: pNow });
    if (error) {
      console.error("onboarding.tick health_failed", error.code);
    } else {
      const o = (data && typeof data === "object" ? data : {}) as Raw;
      report.health = Object.fromEntries(
        ["helped", "evaluated", "escalated", "leaderAlerts", "digests"].map((k) => [
          k,
          count(o[k]),
        ]),
      );
    }
  } catch {
    console.error("onboarding.tick health_error");
  }

  // Retention (24 months): with minute % 15 === 9 the tick that runs is 03:09 UTC.
  if (now.getUTCHours() === 3) {
    let purged = 0;
    let ok = true;
    for (const fn of ["onboarding_pulse_purge", "onboarding_health_purge"]) {
      try {
        const { data, error } = await deps.rpc(fn, { p_now: pNow });
        if (error) {
          ok = false;
          console.error(`onboarding.tick ${fn}_failed`, error.code);
        } else purged += count(data);
      } catch {
        ok = false;
        console.error(`onboarding.tick ${fn}_error`);
      }
    }
    report.purged = ok ? purged : null;
  }

  const h = report.health;
  console.info(
    `onboarding.tick expired=${report.expired ?? "err"} materialized=${report.materialized ?? "err"} issued=${report.issued ?? "err"} reminded=${report.reminded ?? "err"} health=${h ? Object.values(h).join("/") : "err"} purged=${report.purged ?? "-"}`,
  );
  return report;
}
