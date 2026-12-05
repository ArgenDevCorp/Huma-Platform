import { describe, expect, it } from "vitest";
import {
  CONTRACT_TYPE_LABEL,
  DOCUMENT_TYPE_LABEL,
  EMERGENCY_RELATION_LABEL,
  EMPLOYEE_GENDER_LABEL,
  EXIT_TYPE_LABEL,
  LANGUAGE_LABEL,
  LIFECYCLE_LABEL,
  MODALITY_LABEL,
  WIZARD_GENDER_LABEL,
  WORK_SCHEDULE_LABEL,
  formatFileNumber,
  fromLabel,
  parseFileNumber,
} from "./mapping";
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EMERGENCY_RELATIONS,
  EXIT_TYPES,
  GENDERS,
  LANGUAGE_CODES,
  LIFECYCLES,
  WORK_MODALITIES,
  WORK_SCHEDULES,
  isFinalPeopleError,
  peopleErrorCode,
} from "./types";

type Case = [string, readonly string[], Record<string, string>, (s: string) => string | undefined];
const cases: Case[] = [
  ["lifecycle", LIFECYCLES, LIFECYCLE_LABEL, fromLabel.lifecycle],
  ["modality", WORK_MODALITIES, MODALITY_LABEL, fromLabel.modality],
  ["exitType", EXIT_TYPES, EXIT_TYPE_LABEL, fromLabel.exitType],
  ["contractType", CONTRACT_TYPES, CONTRACT_TYPE_LABEL, fromLabel.contractType],
  ["workSchedule", WORK_SCHEDULES, WORK_SCHEDULE_LABEL, fromLabel.workSchedule],
  ["documentType", DOCUMENT_TYPES, DOCUMENT_TYPE_LABEL, fromLabel.documentType],
  ["wizardGender", GENDERS, WIZARD_GENDER_LABEL, fromLabel.wizardGender],
  ["relation", EMERGENCY_RELATIONS, EMERGENCY_RELATION_LABEL, fromLabel.relation],
  ["language", LANGUAGE_CODES, LANGUAGE_LABEL, fromLabel.language],
];

describe("value mapping (design 3.3)", () => {
  it.each(cases)("%s round-trips every DB value", (_name, values, table, back) => {
    const labels = new Set<string>();
    for (const v of values) {
      const label = table[v];
      expect(label, v).toBeTruthy();
      labels.add(label);
      expect(back(label)).toBe(v);
    }
    expect(labels.size).toBe(values.length);
  });

  it("keeps the Spanish values screens compare against", () => {
    expect(LIFECYCLE_LABEL).toEqual({
      active: "Activo",
      leaving: "En proceso de baja",
      exited: "Baja",
      upcoming: "Próximo ingreso",
    });
    expect(MODALITY_LABEL.on_site).toBe("Presencial");
    expect(EXIT_TYPE_LABEL.termination).toBe("Desvinculación");
    expect(CONTRACT_TYPE_LABEL.contractor).toBe("Monotributo – Contractor");
  });

  it("maps Employee.gender only for the three sample-data values", () => {
    expect(EMPLOYEE_GENDER_LABEL).toEqual({
      female: "Mujer",
      male: "Hombre",
      non_binary: "No binario",
    });
    expect(fromLabel.employeeGender("Mujer")).toBe("female");
    expect(fromLabel.employeeGender("Otro")).toBeUndefined();
  });

  it("returns undefined for free text and placeholders", () => {
    expect(fromLabel.modality("—")).toBeUndefined();
    expect(fromLabel.exitType("")).toBeUndefined();
    expect(fromLabel.language("Klingon")).toBeUndefined();
  });
});

describe("file numbers", () => {
  it("formats and parses LG-0000", () => {
    expect(formatFileNumber(1)).toBe("LG-0001");
    expect(formatFileNumber(42)).toBe("LG-0042");
    expect(formatFileNumber(12345)).toBe("LG-12345");
    expect(parseFileNumber("LG-0007")).toBe(7);
    expect(parseFileNumber(formatFileNumber(321))).toBe(321);
    expect(parseFileNumber("E-1042")).toBeNull();
    expect(parseFileNumber("LG-0000")).toBeNull();
  });
});

describe("error codes", () => {
  it("reads the code from the error message", () => {
    expect(peopleErrorCode(new Error("duplicate_email"))).toBe("duplicate_email");
    expect(peopleErrorCode(new Error("FORBIDDEN"))).toBe("forbidden");
    expect(peopleErrorCode(new Error("UNAUTHENTICATED"))).toBe("unauthenticated");
    expect(peopleErrorCode(new Error("boom"))).toBe("failed");
    expect(peopleErrorCode(null)).toBe("failed");
  });
  it("does not retry 4xx", () => {
    expect(isFinalPeopleError(new Error("forbidden"))).toBe(true);
    expect(isFinalPeopleError(new Error("stale_version"))).toBe(true);
    expect(isFinalPeopleError(new Error("failed"))).toBe(false);
  });
});
