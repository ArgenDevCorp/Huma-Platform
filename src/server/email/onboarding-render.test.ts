import { describe, expect, it } from "vitest";
import {
  isOnboardingHrContext,
  isOnboardingPulseContext,
  mergeOnboardingHrVars,
  mergeOnboardingPulseVars,
} from "./onboarding-render";

describe("onboarding render vars", () => {
  it("recognizes its kinds only", () => {
    expect(isOnboardingPulseContext({ kind: "onboarding_pulse" })).toBe(true);
    expect(isOnboardingPulseContext({ kind: "onboarding_pulse_reminder" })).toBe(true);
    expect(isOnboardingPulseContext({ kind: "survey_invitation" })).toBe(false);
    expect(isOnboardingHrContext({ kind: "onboarding_digest" })).toBe(true);
    expect(isOnboardingHrContext({ kind: "onboarding_help_requested" })).toBe(true);
    expect(isOnboardingHrContext({ kind: "onboarding_pulse" })).toBe(false);
  });

  it("adds the link and params of a pulse, and drops unknown keys", () => {
    const out = mergeOnboardingPulseVars(
      { kind: "onboarding_pulse", params: { invitationId: "i" }, link: null },
      {
        link: { purpose: "pulse", nonce: "n".repeat(22), expiresAt: "2027-01-20T10:00:00Z" },
        params: { audience: "buddy", stage: "first_week", subjectFirstName: "Ana", answers: "x" },
      },
    );
    expect(out.link).toMatchObject({ purpose: "pulse" });
    const p = out.params as Record<string, unknown>;
    expect(p.subjectFirstName).toBe("Ana");
    expect(p.invitationId).toBe("i");
    expect(p.hasLink).toBe(true);
    expect(p).not.toHaveProperty("answers");
  });

  it("keeps no link when the pulse is no longer usable", () => {
    const out = mergeOnboardingPulseVars({ kind: "onboarding_pulse" }, { link: null, params: {} });
    expect(out.link).toBeNull();
  });

  it("keeps only names, counts and known reasons in HR mails", () => {
    const out = mergeOnboardingHrVars(
      { kind: "onboarding_digest", params: {} },
      {
        params: {
          counts: { checkIn: 2, overdue: 1, noBuddy: -3 },
          items: [
            { name: "Ana Pérez", reason: "check_in", answers: { nh_help: true } },
            { name: "Bruno", reason: "low_leader_support" },
          ],
        },
      },
    );
    const p = out.params as { counts: Record<string, number>; items: unknown[] };
    expect(p.counts).toEqual({ checkIn: 2, overdue: 1, noBuddy: 0 });
    expect(p.items).toEqual([{ name: "Ana Pérez", reason: "check_in" }]);
  });
});
