import type { AssessmentCatalogItem, AssessmentProvider } from "./contract";
import { FakeAssessmentProvider } from "./fake";

export const north = { id: "conn-a", organizationId: "org-a" };
export const south = { id: "conn-b", organizationId: "org-b" };

const northCatalog = {
  key: "assessment-demo",
  label: "Evaluación de prueba",
  requiredCandidateFields: ["firstName", "lastName", "email"],
  options: { locale: ["es", "en"] },
} as const satisfies AssessmentCatalogItem;

const southCatalog = {
  key: "assessment-south",
  label: "Fixture assessment",
  requiredCandidateFields: ["email"],
  options: { format: ["summary"] },
} as const satisfies AssessmentCatalogItem;

export const candidate = {
  firstName: "Ficticia",
  lastName: "Prueba",
  email: "candidata@example.invalid",
};

export function northDispatch(attemptId: string): Parameters<AssessmentProvider["dispatch"]>[1] {
  return {
    attemptId,
    assessmentKey: northCatalog.key,
    config: { locale: "es" },
    candidate,
  };
}

export function fakeAssessmentFixtures() {
  let time = Date.parse("2030-01-10T12:00:00Z");
  const provider = new FakeAssessmentProvider(
    [
      {
        scope: north,
        catalog: [northCatalog],
        scenarios: {
          rejected: { kind: "reject", reason: "simulated_rejection" },
          charged: { kind: "timeout_after_accept", unknownLookups: 1 },
          uncharged: { kind: "timeout_before_accept", unknownLookups: 1 },
        },
      },
      { scope: south, catalog: [southCatalog] },
    ],
    () => new Date(time),
  );
  return {
    provider,
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
  };
}
