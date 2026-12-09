import { z } from "zod";
import { createAdminClient } from "@/server/supabase";
import { claimedAssessmentAttemptSchema, processAssessmentAttempt } from "./assessment-worker";
import type { FakeAssessmentProvider } from "./fake";

const settlement = z
  .object({
    status: z.enum(["queued", "sent", "completed", "failed", "cancelled"]),
    dispatch_state: z.enum(["ready", "awaiting_reconciliation", "settled"]),
    changed: z.boolean(),
  })
  .nullable();

/** Runs one sandbox lease with an explicitly supplied simulator instance. */
export async function runAssessmentSandboxStep(
  provider: FakeAssessmentProvider,
  db = createAdminClient(),
) {
  const { data, error } = await db.rpc("recruiting_claim_assessments", { p_limit: 1 });
  if (error) throw new Error("Could not claim an assessment lease");
  const [attempt] = claimedAssessmentAttemptSchema.array().max(1).parse(data);
  if (!attempt) return { kind: "idle" } as const;

  return processAssessmentAttempt(
    {
      provider,
      now: () => new Date(),
      async settle(args) {
        const { data: result, error: settleError } = await db.rpc(
          "recruiting_settle_assessment",
          args,
        );
        if (settleError) throw new Error("Could not settle the assessment lease");
        return settlement.parse(result);
      },
    },
    attempt,
  );
}
