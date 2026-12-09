import { z } from "zod";
import type {
  AssessmentCandidate,
  AssessmentConfig,
  AssessmentProvider,
  ProviderConnection,
  ProviderReconcileResult,
} from "./contract";

const uuid = z.string().uuid();
const opaqueRef = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/);
const lease = z.object({
  request_id: uuid,
  organization_id: uuid,
  connection_id: uuid,
  assessment_key: z.string().min(1),
  lease_token: uuid,
  lease_until: z.string().datetime({ offset: true }),
});

export const claimedAssessmentAttemptSchema = z.discriminatedUnion("operation", [
  lease.extend({
    operation: z.literal("dispatch"),
    external_request_id: z.null(),
  }),
  lease.extend({
    operation: z.literal("reconcile"),
    external_request_id: opaqueRef.nullable(),
  }),
]);

export type ClaimedAssessmentAttempt = z.infer<typeof claimedAssessmentAttemptSchema>;

type Settlement =
  | { status: "queued"; dispatchState: "ready" | "awaiting_reconciliation" }
  | { status: "sent"; dispatchState: "settled"; externalRequestId: string }
  | {
      status: "failed";
      dispatchState: "settled";
      externalRequestId: string | null;
    }
  | {
      status: "completed";
      dispatchState: "settled";
      externalRequestId: string;
      reportRef: string;
    };

export type AssessmentSettlementArgs = {
  p_request: string;
  p_connection: string;
  p_lease_token: string;
  p_status: Settlement["status"];
  p_dispatch_state: Settlement["dispatchState"];
  p_external_request_id: string | null;
  p_report_ref: string | null;
  p_retry_after_seconds: number;
};

export type AssessmentSettlement = {
  status: Settlement["status"] | "cancelled";
  dispatch_state: Settlement["dispatchState"];
  changed: boolean;
};

export type AssessmentWorkerDeps = {
  provider: AssessmentProvider;
  now: () => Date;
  /** Sandbox fixture configured by the caller. This worker does not load candidate records. */
  dispatchInput?: Readonly<{
    config: AssessmentConfig;
    candidate: AssessmentCandidate;
  }>;
  /** Compare-and-set by lease. Null means another worker or callback won. */
  settle(input: AssessmentSettlementArgs): Promise<AssessmentSettlement | null>;
};

const retryAfterSeconds = 60;

function waitForProvider(externalRequestId: string | null): Settlement {
  return externalRequestId
    ? { status: "sent", dispatchState: "settled", externalRequestId }
    : { status: "queued", dispatchState: "awaiting_reconciliation" };
}

function normalizeSettlement(
  result: ProviderReconcileResult,
  knownExternalId: string | null,
): Settlement {
  switch (result.kind) {
    case "unknown":
      return waitForProvider(knownExternalId);
    case "confirmedAbsent":
      // An absence after a known acceptance cannot authorize a new dispatch.
      return knownExternalId
        ? waitForProvider(knownExternalId)
        : { status: "queued", dispatchState: "ready" };
    case "rejected":
      return {
        status: "failed",
        dispatchState: "settled",
        externalRequestId: knownExternalId,
      };
    case "accepted":
    case "completed": {
      const { externalRequestId } = result;
      if (
        !opaqueRef.safeParse(externalRequestId).success ||
        (knownExternalId !== null && knownExternalId !== externalRequestId)
      ) {
        return waitForProvider(knownExternalId);
      }
      if (result.kind === "accepted") {
        return { status: "sent", dispatchState: "settled", externalRequestId };
      }
      if (!opaqueRef.safeParse(result.reportRef).success) return waitForProvider(knownExternalId);
      return {
        status: "completed",
        dispatchState: "settled",
        externalRequestId,
        reportRef: result.reportRef,
      };
    }
  }
}

/** Processes one claimed row. The caller owns batching and supplies lease-protected persistence. */
export async function processAssessmentAttempt(
  deps: AssessmentWorkerDeps,
  attempt: ClaimedAssessmentAttempt,
) {
  const expires = new Date(attempt.lease_until).getTime();
  const leaseExpired = () => deps.now().getTime() >= expires;
  if (leaseExpired()) return { kind: "lease_lost" } as const;

  const connection: ProviderConnection = {
    id: attempt.connection_id,
    organizationId: attempt.organization_id,
  };
  let transition: Settlement;
  if (attempt.operation === "dispatch") {
    try {
      const result = await deps.provider.dispatch(connection, {
        ...(deps.dispatchInput ?? { config: {}, candidate: {} }),
        attemptId: attempt.request_id,
        assessmentKey: attempt.assessment_key,
      });
      transition = normalizeSettlement(result, null);
    } catch {
      // Exceptions may follow an accepted remote send, so reconcile before re-dispatch.
      transition = waitForProvider(null);
    }
  } else {
    try {
      const result = await deps.provider.reconcile(
        connection,
        attempt.request_id,
        attempt.external_request_id ?? undefined,
      );
      transition = normalizeSettlement(result, attempt.external_request_id);
    } catch {
      transition = waitForProvider(attempt.external_request_id);
    }
  }
  if (leaseExpired()) return { kind: "lease_lost" } as const;

  const settled = await deps.settle({
    p_request: attempt.request_id,
    p_connection: attempt.connection_id,
    p_lease_token: attempt.lease_token,
    p_status: transition.status,
    p_dispatch_state: transition.dispatchState,
    p_external_request_id: "externalRequestId" in transition ? transition.externalRequestId : null,
    p_report_ref: "reportRef" in transition ? transition.reportRef : null,
    p_retry_after_seconds: retryAfterSeconds,
  });
  return settled
    ? ({ kind: "settled", assessment: settled } as const)
    : ({ kind: "lease_lost" } as const);
}
