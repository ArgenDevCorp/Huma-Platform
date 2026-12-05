/**
 * Survey cron step (docs/B5-DESIGN.md §3): close expired campaigns → enqueue due reminders →
 * lifecycle invitations (day 30 after hiring, exit started). Runs before `email.drain`, so what
 * it enqueues leaves in the same tick. Each step catches its own errors; logs carry counts
 * only (never tokens, hashes or employees).
 */
import { newDerivedLink } from "../links";
import { createAdminClient } from "../supabase";

export type SurveyTickDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
};

export const defaultSurveyTickDeps = (): SurveyTickDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  newLink: async () => {
    const link = await newDerivedLink("survey");
    return { nonce: link.nonce, tokenHash: link.tokenHash };
  },
});

export type SurveyTickReport = {
  closed: number | null;
  reminded: number | null;
  lifecycle: number | null;
};

type DueRow = { organization_id: string; campaign_id: string; employee_id: string };

const count = (data: unknown) => (typeof data === "number" && Number.isFinite(data) ? data : 0);

export async function runSurveyTick(deps: SurveyTickDeps, now: Date): Promise<SurveyTickReport> {
  const report: SurveyTickReport = { closed: null, reminded: null, lifecycle: null };
  const pNow = now.toISOString();

  try {
    const { data, error } = await deps.rpc("survey_close_expired", { p_now: pNow });
    if (error) console.error("survey.tick close_failed", error.code);
    else report.closed = count(data);
  } catch {
    console.error("survey.tick close_error");
  }

  try {
    const { data, error } = await deps.rpc("survey_due_reminders", { p_now: pNow, p_limit: 200 });
    if (error) console.error("survey.tick remind_failed", error.code);
    else report.reminded = count(data);
  } catch {
    console.error("survey.tick remind_error");
  }

  try {
    const { data, error } = await deps.rpc("survey_lifecycle_due", { p_now: pNow, p_limit: 100 });
    if (error) {
      console.error("survey.tick lifecycle_due_failed", error.code);
    } else {
      const rows = (Array.isArray(data) ? data : []) as DueRow[];
      if (rows.length === 0) {
        report.lifecycle = 0;
      } else {
        const items = [];
        for (const row of rows) {
          const link = await deps.newLink();
          items.push({
            campaignId: row.campaign_id,
            employeeId: row.employee_id,
            tokenNonce: link.nonce,
            tokenHash: link.tokenHash,
          });
        }
        const issued = await deps.rpc("survey_issue_lifecycle_invites", { p_items: items });
        if (issued.error) console.error("survey.tick lifecycle_issue_failed", issued.error.code);
        else report.lifecycle = count(issued.data);
      }
    }
  } catch {
    // Includes a missing LINK_SIGNING_SECRET: nothing is issued, the next tick retries.
    console.error("survey.tick lifecycle_error");
  }

  console.info(
    `survey.tick closed=${report.closed ?? "err"} reminded=${report.reminded ?? "err"} lifecycle=${report.lifecycle ?? "err"}`,
  );
  return report;
}
