import { describe, expect, it } from "vitest";
import { surveyQuestions } from "@/lib/surveys/schemas";
import enPulses from "@/locales/en/onboardingPulses";
import esPulses from "@/locales/es/onboardingPulses";
import {
  buildPulseQuestions,
  cleanFirstName,
  PULSE_AUDIENCES,
  PULSE_CATALOG_VERSION,
  PULSE_STAGES,
  pulseStage,
} from "./catalog";

// Mirror of private.pulse_core_ids (SQL is the authority).
function coreIds(audience: string, stage: string, hasBuddy: boolean): string[] {
  if (audience === "new_hire" && stage === "first_week")
    return hasBuddy
      ? ["nh_setup", "nh_welcome", "nh_clarity", "nh_buddy_contact", "nh_help"]
      : ["nh_setup", "nh_welcome", "nh_clarity", "nh_help"];
  if (audience === "new_hire" && stage === "first_month")
    return [
      "nh_resources",
      "nh_expectations",
      "nh_leader_support",
      "nh_belonging",
      "nh_intent_stay",
      "nh_help",
    ];
  if (audience === "new_hire")
    return [
      "nh_autonomy",
      "nh_expectations",
      "nh_leader_support",
      "nh_intent_stay",
      "nh_onboarding_overall",
      "nh_help",
    ];
  if (audience === "buddy" && stage === "first_week")
    return ["bd_contact", "bd_adaptation", "bd_concern"];
  if (audience === "buddy") return ["bd_contact", "bd_adaptation", "bd_autonomy", "bd_concern"];
  return ["mg_autonomy", "mg_on_track", "mg_concern"];
}

const combos = PULSE_AUDIENCES.flatMap((audience) =>
  PULSE_STAGES.flatMap((stage) =>
    [true, false].flatMap((hasBuddy) =>
      ["es", "en"].map((locale) => ({ audience, stage, hasBuddy, locale })),
    ),
  ),
);

describe("pulse catalog", () => {
  it("has a version like YYYY-MM", () => {
    expect(PULSE_CATALOG_VERSION).toMatch(/^[0-9]{4}-[0-9]{2}$/);
  });

  it("maps offsets to stages like private.pulse_stage_for", () => {
    expect(pulseStage(1)).toBe("first_week");
    expect(pulseStage(14)).toBe("first_week");
    expect(pulseStage(15)).toBe("first_month");
    expect(pulseStage(60)).toBe("first_month");
    expect(pulseStage(61)).toBe("third_month");
  });

  it.each(combos)("core present, <= 7, valid for %o", (c) => {
    const qs = buildPulseQuestions({ ...c, subjectFirstName: "Ana" });
    const ids = qs.map((q) => q.id);
    for (const id of coreIds(c.audience, c.stage, c.hasBuddy)) {
      expect(qs.find((q) => q.id === id)?.required).toBe(true);
    }
    expect(qs.length).toBeLessThanOrEqual(7);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of qs) {
      expect(q.text.length).toBeGreaterThan(0);
      expect(q.text.length).toBeLessThanOrEqual(300);
      expect(q.text).not.toMatch(/[\r\n]/);
      expect(q).not.toHaveProperty("dimension");
      expect(q.type).not.toBe("nps");
    }
    expect(surveyQuestions.safeParse(qs).success).toBe(true);
  });

  it("survives a 100-char name and a line break in the middle", () => {
    const long = "A".repeat(50) + "\n" + "B".repeat(49);
    for (const audience of ["buddy", "manager"] as const) {
      for (const stage of PULSE_STAGES) {
        const qs = buildPulseQuestions({
          audience,
          stage,
          locale: "es",
          subjectFirstName: long,
          hasBuddy: true,
        });
        expect(surveyQuestions.safeParse(qs).success).toBe(true);
        expect(qs.every((q) => !/[\r\n]/.test(q.text))).toBe(true);
      }
    }
  });

  it("interpolates without building HTML", () => {
    const qs = buildPulseQuestions({
      audience: "buddy",
      stage: "first_week",
      locale: "es",
      subjectFirstName: "<b>Ana</b>",
      hasBuddy: true,
    });
    expect(qs[0].text).toContain("<b>Ana</b>");
    expect(qs[0].text).not.toContain("{name}");
  });

  it("inserts names literally (no $& / $' replacement patterns)", () => {
    for (const name of ["$&", "$'", "$`", "$$"]) {
      const qs = buildPulseQuestions({
        audience: "buddy",
        stage: "first_week",
        locale: "es",
        subjectFirstName: name,
        hasBuddy: true,
      });
      expect(qs[0].text).toContain(name);
      expect(qs[0].text).not.toContain("{name}");
    }
  });

  it("cleans names", () => {
    expect(cleanFirstName("  Ana \n\t María  ")).toBe("Ana María");
    expect(cleanFirstName("x".repeat(100))).toHaveLength(60);
    expect(cleanFirstName(null)).toBe("");
  });

  it("has es/en parity in the catalog", () => {
    expect(Object.keys(enPulses.catalog).sort()).toEqual(Object.keys(esPulses.catalog).sort());
  });
});
