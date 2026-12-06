import { describe, expect, it } from "vitest";
import { APP_MODULES, type AccessLevel, type ModuleAccess } from "@/lib/people/types";
import { visibleSources } from "./permissions";

function access(levels: Partial<ModuleAccess>): ModuleAccess {
  const base = Object.fromEntries(APP_MODULES.map((m) => [m, "none" as AccessLevel]));
  return { ...base, ...levels } as ModuleAccess;
}

const B14_B20 = ["absence_request", "onboarding_pulse", "onboarding_step"] as const;

describe("visibleSources (B14 part B / B20 sources)", () => {
  it("records:view alone sees none of them", () => {
    const sources = visibleSources(access({ records: "view" }), "member");
    for (const s of B14_B20) expect(sources).not.toContain(s);
  });
  it("absences:view adds only the absence requests", () => {
    const sources = visibleSources(access({ records: "view", absences: "view" }), "member");
    expect(sources).toContain("absence_request");
    expect(sources).not.toContain("onboarding_pulse");
    expect(sources).not.toContain("onboarding_step");
  });
  it("onboarding:view adds pulses and steps, not requests", () => {
    const sources = visibleSources(access({ records: "view", onboarding: "view" }), "member");
    expect(sources).toContain("onboarding_pulse");
    expect(sources).toContain("onboarding_step");
    expect(sources).not.toContain("absence_request");
  });
});
