import { describe, expect, it, vi } from "vitest";
import {
  claimedAssessmentAttemptSchema,
  processAssessmentAttempt,
  type AssessmentSettlementArgs,
  type AssessmentWorkerDeps,
  type ClaimedAssessmentAttempt,
} from "./assessment-worker";
import { FakeAssessmentProvider } from "./fake";

const request = "10000000-0000-4000-8000-000000000001";
const organization = "20000000-0000-4000-8000-000000000001";
const connection = "30000000-0000-4000-8000-000000000001";
const lease = "40000000-0000-4000-8000-000000000001";
const external = `simulated:${request}`;

const acceptedClaim = claimedAssessmentAttemptSchema.parse({
  request_id: request,
  organization_id: organization,
  connection_id: connection,
  assessment_key: "assessment-demo",
  operation: "dispatch",
  external_request_id: null,
  lease_token: lease,
  lease_until: "2030-01-10T12:01:00Z",
});

const reconcileClaim = (externalRequestId: string | null): ClaimedAssessmentAttempt => ({
  ...acceptedClaim,
  operation: "reconcile",
  external_request_id: externalRequestId,
});

function setup(scenario?: "timeout_after_accept" | "timeout_before_accept") {
  const scope = { id: connection, organizationId: organization };
  const now = () => new Date("2030-01-10T12:00:00Z");
  const provider = new FakeAssessmentProvider(
    [
      {
        scope,
        catalog: [
          {
            key: "assessment-demo",
            label: "Fixture",
            requiredCandidateFields: ["email"],
            options: {},
          },
        ],
        scenarios: scenario ? { [request]: { kind: scenario, unknownLookups: 1 } } : {},
      },
    ],
    now,
  );
  const dispatchInput = {
    config: {},
    candidate: { email: "sample@example.invalid" },
  };
  const settle = vi.fn(async (args: AssessmentSettlementArgs) => ({
    status: args.p_status,
    dispatch_state: args.p_dispatch_state,
    changed: true,
  }));
  const deps = {
    now,
    provider,
    dispatchInput,
    settle,
  } satisfies AssessmentWorkerDeps;
  return { deps, provider, scope, settle };
}

describe("assessment worker", () => {
  it("dispatches using the request as attempt ID, scoped by the held lease", async () => {
    const { deps, settle } = setup();
    const result = await processAssessmentAttempt(deps, acceptedClaim);
    expect(result).toMatchObject({
      kind: "settled",
      assessment: { status: "sent" },
    });
    expect(settle).toHaveBeenCalledWith({
      p_request: request,
      p_connection: connection,
      p_lease_token: lease,
      p_status: "sent",
      p_dispatch_state: "settled",
      p_external_request_id: external,
      p_report_ref: null,
      p_retry_after_seconds: 60,
    });
  });

  it("reconciles an ambiguous acceptance without charging twice", async () => {
    const { deps, provider, scope, settle } = setup("timeout_after_accept");
    const dispatch = vi.spyOn(provider, "dispatch");
    await processAssessmentAttempt(deps, acceptedClaim);
    expect(settle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        p_status: "queued",
        p_dispatch_state: "awaiting_reconciliation",
      }),
    );
    await processAssessmentAttempt(deps, reconcileClaim(null));
    expect(settle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        p_status: "queued",
        p_dispatch_state: "awaiting_reconciliation",
      }),
    );
    await processAssessmentAttempt(deps, reconcileClaim(null));
    expect(settle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        p_status: "sent",
        p_external_request_id: external,
      }),
    );
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(provider.counters(scope)).toEqual({ invitations: 1, credits: 1 });
  });

  it("releases confirmed absence for a future dispatch rather than dispatching in the reconcile lease", async () => {
    const { deps, provider, scope, settle } = setup("timeout_before_accept");
    const dispatch = vi.spyOn(provider, "dispatch");
    await processAssessmentAttempt(deps, acceptedClaim);
    await processAssessmentAttempt(deps, reconcileClaim(null));
    await processAssessmentAttempt(deps, reconcileClaim(null));
    expect(settle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        p_status: "queued",
        p_dispatch_state: "ready",
      }),
    );
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(provider.counters(scope).credits).toBe(0);
  });

  it("polls a sent assessment and completes it with an opaque report reference", async () => {
    const { deps, provider, scope, settle } = setup();
    await processAssessmentAttempt(deps, acceptedClaim);
    provider.emitCallback(scope, request, "result", { state: "completed" });
    await processAssessmentAttempt(deps, reconcileClaim(external));
    expect(settle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        p_status: "completed",
        p_external_request_id: external,
        p_report_ref: `simulated-report:${request}`,
      }),
    );
  });

  it("keeps a sent request settled when the provider gives conflicting identity or absence", async () => {
    const { deps, provider, settle } = setup();
    vi.spyOn(provider, "reconcile")
      .mockResolvedValueOnce({ kind: "confirmedAbsent" })
      .mockResolvedValueOnce({
        kind: "completed",
        externalRequestId: "other",
        reportRef: "report",
      });
    for (let index = 0; index < 2; index++) {
      await processAssessmentAttempt(deps, reconcileClaim(external));
      expect(settle).toHaveBeenLastCalledWith(
        expect.objectContaining({
          p_status: "sent",
          p_dispatch_state: "settled",
          p_external_request_id: external,
          p_report_ref: null,
        }),
      );
    }
  });

  it("treats dispatch exceptions as ambiguous and respects a lost compare-and-set", async () => {
    const { deps, provider } = setup();
    vi.spyOn(provider, "dispatch").mockRejectedValue(new Error("synthetic network failure"));
    const stale = vi.fn<AssessmentWorkerDeps["settle"]>().mockResolvedValue(null);
    await expect(
      processAssessmentAttempt({ ...deps, settle: stale }, acceptedClaim),
    ).resolves.toEqual({ kind: "lease_lost" });
    expect(stale).toHaveBeenCalledWith(
      expect.objectContaining({
        p_dispatch_state: "awaiting_reconciliation",
      }),
    );
  });

  it("avoids persisting an answer if the lease expired during dispatch", async () => {
    const { deps, provider, settle } = setup();
    const now = vi
      .fn<AssessmentWorkerDeps["now"]>()
      .mockReturnValueOnce(new Date("2030-01-10T12:00:00Z"))
      .mockReturnValue(new Date(acceptedClaim.lease_until));
    const dispatch = vi.spyOn(provider, "dispatch");
    await expect(processAssessmentAttempt({ ...deps, now }, acceptedClaim)).resolves.toEqual({
      kind: "lease_lost",
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(settle).not.toHaveBeenCalled();
  });
});
