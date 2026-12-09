/** Normalized boundary between the ATS worker and an assessment provider. */
export type ProviderConnection = Readonly<{
  id: string;
  organizationId: string;
  credentialRef?: string;
}>;

export type AssessmentCandidate = Readonly<{
  firstName?: string;
  lastName?: string;
  email?: string;
}>;

export type AssessmentConfig = Readonly<Record<string, string>>;
export type AssessmentCatalogItem = Readonly<{
  key: string;
  label: string;
  requiredCandidateFields: readonly (keyof AssessmentCandidate)[];
  options: Readonly<Record<string, readonly string[]>>;
}>;

export type AssessmentConfigResult =
  | { valid: true }
  | {
      valid: false;
      reason: "connection_unknown" | "assessment_unknown" | "config_invalid";
    };

export type ProviderDispatchResult =
  | { kind: "accepted"; externalRequestId: string }
  | { kind: "rejected"; reason: string }
  | { kind: "unknown"; reason: string };

export type ProviderReconcileResult =
  | ProviderDispatchResult
  | { kind: "completed"; externalRequestId: string; reportRef: string }
  // Distinct from a temporarily missing result. Only return when a retry is safe.
  | { kind: "confirmedAbsent" };

/** A08 authenticates the transport, derives the connection and deduplicates these events. */
export type ProviderCallback = Readonly<{
  eventId: string;
  externalRequestId: string;
  attemptId?: string;
  occurredAt: string;
}> &
  (
    | { state: "sent" }
    | { state: "completed"; reportRef: string }
    | { state: "failed"; reason: string }
  );

export interface AssessmentProvider {
  listAssessments(connection: ProviderConnection): Promise<readonly AssessmentCatalogItem[]>;
  validateConfig(
    connection: ProviderConnection,
    assessmentKey: string,
    config: AssessmentConfig,
  ): Promise<AssessmentConfigResult>;
  dispatch(
    connection: ProviderConnection,
    input: Readonly<{
      /** Stable for the lifetime of an attempt, including uncertain retries. */
      attemptId: string;
      assessmentKey: string;
      config: AssessmentConfig;
      candidate: AssessmentCandidate;
    }>,
  ): Promise<ProviderDispatchResult>;
  reconcile(
    connection: ProviderConnection,
    attemptId: string,
    externalRequestId?: string,
  ): Promise<ProviderReconcileResult>;
  /** Called only after HUMA authorizes access. This reference is opaque, never a public URL. */
  getReportRef(
    connection: ProviderConnection,
    externalRequestId: string,
  ): Promise<{ reportRef: string } | null>;
}
