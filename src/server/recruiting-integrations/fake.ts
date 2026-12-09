import type {
  AssessmentCatalogItem,
  AssessmentConfig,
  AssessmentConfigResult,
  AssessmentProvider,
  ProviderCallback,
  ProviderConnection,
  ProviderDispatchResult,
  ProviderReconcileResult,
} from "./contract";

export type FakeDispatchScenario =
  | { kind: "reject"; reason: string }
  | { kind: "timeout_after_accept"; unknownLookups: number }
  | { kind: "timeout_before_accept"; unknownLookups: number };

type FakeConnection = {
  scope: ProviderConnection;
  catalog: readonly AssessmentCatalogItem[];
  scenarios?: Readonly<Record<string, FakeDispatchScenario>>;
};

type Attempt =
  | { state: "rejected"; reason: string }
  | { state: "missing"; unknownLookups: number; absenceConfirmed: boolean }
  | {
      state: "accepted";
      externalRequestId: string;
      unknownLookups: number;
      awaitingReconciliation: boolean;
      result?: Extract<ProviderCallback, { state: "completed" | "failed" }>;
    };

type FakeState = {
  connection: FakeConnection;
  attempts: Map<string, Attempt>;
  events: Map<string, ProviderCallback>;
  invitations: number;
};

const uncertain = { kind: "unknown", reason: "simulated_timeout" } as const;

export class FakeAssessmentProvider implements AssessmentProvider {
  private readonly connections = new Map<string, FakeState>();

  constructor(
    connections: readonly FakeConnection[],
    private readonly now: () => Date,
  ) {
    for (const connection of connections) {
      if (this.connections.has(connection.scope.id)) throw new Error("duplicate_fake_connection");
      this.connections.set(connection.scope.id, {
        connection: structuredClone(connection),
        attempts: new Map(),
        events: new Map(),
        invitations: 0,
      });
    }
  }

  private state(connection: ProviderConnection) {
    const state = this.connections.get(connection.id);
    return state?.connection.scope.organizationId === connection.organizationId ? state : undefined;
  }

  async listAssessments(connection: ProviderConnection) {
    return structuredClone(this.state(connection)?.connection.catalog ?? []);
  }

  async validateConfig(
    connection: ProviderConnection,
    assessmentKey: string,
    config: AssessmentConfig,
  ): Promise<AssessmentConfigResult> {
    const state = this.state(connection);
    if (!state) return { valid: false, reason: "connection_unknown" };
    return this.validateCatalogConfig(state, assessmentKey, config);
  }

  private validateCatalogConfig(
    state: FakeState,
    assessmentKey: string,
    config: AssessmentConfig,
  ): AssessmentConfigResult {
    const item = state.connection.catalog.find(({ key }) => key === assessmentKey);
    if (!item) return { valid: false, reason: "assessment_unknown" };
    const valid = Object.entries(config).every(([key, value]) => {
      const values = Object.hasOwn(item.options, key) ? item.options[key] : undefined;
      return values?.includes(value);
    });
    return valid ? { valid: true } : { valid: false, reason: "config_invalid" };
  }

  async dispatch(
    connection: ProviderConnection,
    input: Parameters<AssessmentProvider["dispatch"]>[1],
  ): Promise<ProviderDispatchResult> {
    const state = this.state(connection);
    if (!state) return { kind: "rejected", reason: "connection_unknown" };
    const prior = state.attempts.get(input.attemptId);
    if (prior?.state === "accepted") {
      return prior.awaitingReconciliation
        ? uncertain
        : { kind: "accepted", externalRequestId: prior.externalRequestId };
    }
    if (prior?.state === "rejected") return { kind: "rejected", reason: prior.reason };
    if (prior?.state === "missing" && !prior.absenceConfirmed) return uncertain;

    const config = this.validateCatalogConfig(state, input.assessmentKey, input.config);
    if (!config.valid) return { kind: "rejected", reason: config.reason };
    const item = state.connection.catalog.find(({ key }) => key === input.assessmentKey);
    if (!item?.requiredCandidateFields.every((field) => input.candidate[field]?.trim())) {
      return { kind: "rejected", reason: "candidate_fields_missing" };
    }
    if (
      item.requiredCandidateFields.includes("email") &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.candidate.email ?? "")
    ) {
      return { kind: "rejected", reason: "candidate_email_invalid" };
    }

    const scenario = prior ? undefined : state.connection.scenarios?.[input.attemptId];
    if (scenario?.kind === "reject") {
      state.attempts.set(input.attemptId, {
        state: "rejected",
        reason: scenario.reason,
      });
      return { kind: "rejected", reason: scenario.reason };
    }
    if (scenario?.kind === "timeout_before_accept") {
      state.attempts.set(input.attemptId, {
        state: "missing",
        unknownLookups: scenario.unknownLookups,
        absenceConfirmed: false,
      });
      return uncertain;
    }
    const externalRequestId = `simulated:${input.attemptId}`;
    const awaitingReconciliation = scenario?.kind === "timeout_after_accept";
    state.attempts.set(input.attemptId, {
      state: "accepted",
      externalRequestId,
      unknownLookups: awaitingReconciliation ? scenario.unknownLookups : 0,
      awaitingReconciliation,
    });
    state.invitations++;
    return awaitingReconciliation ? uncertain : { kind: "accepted", externalRequestId };
  }

  async reconcile(
    connection: ProviderConnection,
    attemptId: string,
    externalRequestId?: string,
  ): Promise<ProviderReconcileResult> {
    const attempt = this.state(connection)?.attempts.get(attemptId);
    if (!attempt) return { kind: "unknown", reason: "attempt_not_observed" };
    if (attempt.state === "rejected") return { kind: "rejected", reason: attempt.reason };
    if (
      externalRequestId !== undefined &&
      (attempt.state !== "accepted" || externalRequestId !== attempt.externalRequestId)
    ) {
      return { kind: "unknown", reason: "external_id_mismatch" };
    }
    if (attempt.unknownLookups > 0) {
      attempt.unknownLookups--;
      return uncertain;
    }
    if (attempt.state === "missing") {
      attempt.absenceConfirmed = true;
      return { kind: "confirmedAbsent" };
    }
    attempt.awaitingReconciliation = false;
    const { result } = attempt;
    if (result?.state === "failed") return { kind: "rejected", reason: result.reason };
    if (result?.state === "completed") {
      return {
        kind: "completed",
        externalRequestId: attempt.externalRequestId,
        reportRef: result.reportRef,
      };
    }
    return { kind: "accepted", externalRequestId: attempt.externalRequestId };
  }

  async getReportRef(connection: ProviderConnection, externalRequestId: string) {
    const state = this.state(connection);
    if (!state) return null;
    for (const attempt of state.attempts.values()) {
      if (
        attempt.state === "accepted" &&
        attempt.externalRequestId === externalRequestId &&
        attempt.result?.state === "completed"
      )
        return { reportRef: attempt.result.reportRef };
    }
    return null;
  }

  /** Test controls. Captures the clock once; replay returns the exact same event envelope. */
  emitCallback(
    connection: ProviderConnection,
    attemptId: string,
    eventId: string,
    result: { state: "sent" | "completed" } | { state: "failed"; reason: string },
  ): ProviderCallback {
    const state = this.state(connection);
    const attempt = state?.attempts.get(attemptId);
    if (!state || attempt?.state !== "accepted") throw new Error("fake_attempt_not_accepted");
    if (state.events.has(eventId)) throw new Error("fake_event_id_already_used");
    const envelope = {
      eventId,
      attemptId,
      externalRequestId: attempt.externalRequestId,
      occurredAt: this.now().toISOString(),
    };
    const callback: ProviderCallback =
      result.state === "completed"
        ? {
            ...envelope,
            state: "completed",
            reportRef: `simulated-report:${attemptId}`,
          }
        : result.state === "failed"
          ? { ...envelope, state: "failed", reason: result.reason }
          : { ...envelope, state: "sent" };
    if (callback.state !== "sent" && !attempt.result) attempt.result = callback;
    state.events.set(eventId, callback);
    return structuredClone(callback);
  }

  replayCallback(connection: ProviderConnection, eventId: string): ProviderCallback {
    const event = this.state(connection)?.events.get(eventId);
    if (!event) throw new Error("fake_event_not_found");
    return structuredClone(event);
  }

  counters(connection: ProviderConnection) {
    const invitations = this.state(connection)?.invitations ?? 0;
    return { invitations, credits: invitations };
  }
}
