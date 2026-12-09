import { describe, expect, it } from "vitest";
import { candidate, fakeAssessmentFixtures, north, northDispatch, south } from "./fake-fixtures";

describe("fake assessment provider", () => {
  it("isolates catalogs and validates per-connection configuration", async () => {
    const { provider } = fakeAssessmentFixtures();
    expect((await provider.listAssessments(north)).map(({ key }) => key)).toEqual([
      "assessment-demo",
    ]);
    expect((await provider.listAssessments(south)).map(({ key }) => key)).toEqual([
      "assessment-south",
    ]);
    expect(
      await provider.listAssessments({
        ...north,
        organizationId: south.organizationId,
      }),
    ).toEqual([]);
    expect(await provider.validateConfig(north, "assessment-demo", { locale: "fr" })).toEqual({
      valid: false,
      reason: "config_invalid",
    });
    expect(
      await provider.validateConfig(south, "assessment-south", {
        format: "summary",
      }),
    ).toEqual({
      valid: true,
    });
  });

  it("accepts an attempt and counts concurrent repeats once", async () => {
    const { provider } = fakeAssessmentFixtures();
    const input = northDispatch("success");
    const expected = {
      kind: "accepted",
      externalRequestId: "simulated:success",
    };
    expect(
      await Promise.all([provider.dispatch(north, input), provider.dispatch(north, input)]),
    ).toEqual([expected, expected]);
    expect(await provider.reconcile(north, "success")).toEqual(expected);
    expect(provider.counters(north)).toEqual({ invitations: 1, credits: 1 });
    expect(provider.counters(south)).toEqual({ invitations: 0, credits: 0 });
  });

  it("simulates rejection and failure after a confirmed dispatch", async () => {
    const { provider } = fakeAssessmentFixtures();
    expect(await provider.dispatch(north, northDispatch("rejected"))).toEqual({
      kind: "rejected",
      reason: "simulated_rejection",
    });
    expect(provider.counters(north).credits).toBe(0);
    await provider.dispatch(north, northDispatch("failed"));
    provider.emitCallback(north, "failed", "evt-failed", {
      state: "failed",
      reason: "simulated_failure",
    });
    expect(await provider.reconcile(north, "failed")).toEqual({
      kind: "rejected",
      reason: "simulated_failure",
    });
    expect(await provider.getReportRef(north, "simulated:failed")).toBeNull();
  });

  it("reconciles a timeout after acceptance without a second invitation or credit", async () => {
    const { provider } = fakeAssessmentFixtures();
    const input = northDispatch("charged");
    expect(await provider.dispatch(north, input)).toMatchObject({
      kind: "unknown",
    });
    expect(await provider.reconcile(north, "charged")).toMatchObject({
      kind: "unknown",
    });
    expect(await provider.dispatch(north, input)).toMatchObject({
      kind: "unknown",
    });
    expect(await provider.reconcile(north, "charged")).toEqual({
      kind: "accepted",
      externalRequestId: "simulated:charged",
    });
    expect(provider.counters(north)).toEqual({ invitations: 1, credits: 1 });
  });

  it("allows a safe retry only after confirming absence", async () => {
    const { provider } = fakeAssessmentFixtures();
    const input = northDispatch("uncharged");
    expect(await provider.dispatch(north, input)).toMatchObject({
      kind: "unknown",
    });
    expect(await provider.reconcile(north, "uncharged")).toMatchObject({
      kind: "unknown",
    });
    expect(await provider.dispatch(north, input)).toMatchObject({
      kind: "unknown",
    });
    expect(provider.counters(north).credits).toBe(0);
    expect(await provider.reconcile(north, "uncharged")).toEqual({
      kind: "confirmedAbsent",
    });
    expect(await provider.dispatch(north, input)).toMatchObject({
      kind: "accepted",
    });
    expect(provider.counters(north).credits).toBe(1);
  });

  it("replays identical callbacks and supplies the earlier payload after a late result", async () => {
    const { provider, advance } = fakeAssessmentFixtures();
    await provider.dispatch(north, northDispatch("late"));
    const sent = provider.emitCallback(north, "late", "evt-sent", {
      state: "sent",
    });
    advance(86_400_000);
    const done = provider.emitCallback(north, "late", "evt-completed", {
      state: "completed",
    });
    expect(done).toMatchObject({
      eventId: "evt-completed",
      occurredAt: "2030-01-11T12:00:00.000Z",
      reportRef: "simulated-report:late",
    });
    expect(provider.replayCallback(north, done.eventId)).toEqual(done);
    expect(provider.replayCallback(north, sent.eventId)).toEqual(sent);
    expect(() => provider.replayCallback(south, done.eventId)).toThrow("fake_event_not_found");
    expect(await provider.getReportRef(south, done.externalRequestId)).toBeNull();
    expect(await provider.getReportRef(north, done.externalRequestId)).toEqual({
      reportRef: "simulated-report:late",
    });
    expect(await provider.reconcile(north, "late")).toMatchObject({
      kind: "completed",
    });
  });

  it("rejects missing candidate data before charging according to the catalog", async () => {
    const { provider } = fakeAssessmentFixtures();
    expect(
      await provider.dispatch(north, {
        ...northDispatch("incomplete"),
        candidate: { email: candidate.email },
      }),
    ).toEqual({ kind: "rejected", reason: "candidate_fields_missing" });
    expect(provider.counters(north).credits).toBe(0);
  });
});
