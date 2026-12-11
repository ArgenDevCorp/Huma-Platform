import { describe, expect, it } from "vitest";
import {
  diffPersonal,
  diffSensitive,
  diffWork,
  editAccess,
  effectiveDateField,
  validateEffectiveOn,
  canEditHireDate,
  maskSecret,
  toEditForms,
  validatePersonal,
  validateSensitive,
  validateWork,
} from "./edit-form";
import { employeePatch, personalPatch, sensitivePatch } from "./schemas";
import type { EmployeeDetail } from "./types";

const detail = {
  employee: {
    id: "00000000-0000-0000-0000-000000000001",
    fileNumber: 1,
    externalRef: null,
    firstName: "Maxi",
    lastName: "Sinco",
    fullName: "Maxi Sinco",
    workEmail: "maxi.sinco@huma.app",
    position: "Dev",
    departmentId: "d",
    departmentName: "IT",
    locationId: null,
    country: "Argentina",
    city: "",
    managerId: null,
    managerName: null,
    modality: "remote",
    contractType: "employee",
    workSchedule: "full_time",
    gender: null,
    genderOther: null,
    birthDate: "1990-01-02",
    hireDate: "2026-12-01",
    exitDate: null,
    stage: "active",
    personalEmail: "maxi@example.com",
    exitType: null,
    exitReason: null,
    rehireEligible: null,
    exitStatus: null,
    hireCancelled: false,
  },
  personal: {
    personalEmail: "maxi@example.com",
    phone: null,
    nationality: "Argentina",
    residenceCountry: null,
    hasChildren: false,
    childrenCount: null,
    nativeLanguage: "es",
    secondaryLanguages: [],
    hasUniversity: true,
    career: "Sistemas",
  },
  sensitive: {
    documentType: "dni",
    documentNumber: "30111222",
    cuil: "20301112223",
    taxId: null,
    bankName: "Banco",
    bankAccount: null,
    bankAlias: null,
    emergencyContacts: [],
  },
  canEditSensitive: true,
} satisfies EmployeeDetail;

const TODAY = "2026-12-05";

describe("editAccess", () => {
  it("records edit opens every section", () => {
    expect(editAccess({ records: "edit", payroll: "none" }, detail)).toEqual({
      work: true,
      personal: true,
      sensitive: true,
    });
  });
  it("payroll edit only opens the work section", () => {
    expect(editAccess({ records: "view", payroll: "edit" }, detail)).toEqual({
      work: true,
      personal: false,
      sensitive: false,
    });
  });
  it("view only is read-only", () => {
    expect(editAccess({ records: "view", payroll: "view" }, detail)).toEqual({
      work: false,
      personal: false,
      sensitive: false,
    });
  });
  it("hides sensitive when encryption is unavailable", () => {
    expect(
      editAccess({ records: "edit", payroll: "edit" }, { ...detail, sensitiveUnavailable: true })
        .sensitive,
    ).toBe(false);
  });
  it("hire date only editable before active", () => {
    expect(canEditHireDate("onboarding")).toBe(true);
    expect(canEditHireDate("active")).toBe(false);
  });
});

describe("diffWork", () => {
  const initial = toEditForms(detail).work;
  it("sends nothing when nothing changed", () => {
    expect(diffWork(initial, { ...initial }, { hireDateEditable: true })).toEqual({});
  });
  it("sends only the changed fields, empty email as null", () => {
    const patch = diffWork(
      initial,
      { ...initial, workEmail: "", position: "Lead " },
      { hireDateEditable: false },
    );
    expect(patch).toEqual({ workEmail: null, position: "Lead" });
    expect(employeePatch.safeParse(patch).success).toBe(true);
  });
  it("lowercases a typed work email", () => {
    expect(
      diffWork(initial, { ...initial, workEmail: "Maxi@Real.com" }, { hireDateEditable: false }),
    ).toEqual({ workEmail: "maxi@real.com" });
  });
  it("ignores hire date when not editable", () => {
    expect(
      diffWork(initial, { ...initial, hireDate: "2026-11-01" }, { hireDateEditable: false }),
    ).toEqual({});
  });
});

describe("diffPersonal", () => {
  const initial = toEditForms(detail).personal;
  it("clears career when university is unset", () => {
    const patch = diffPersonal(initial, { ...initial, hasUniversity: false });
    expect(patch).toEqual({ hasUniversity: false, career: null });
    expect(personalPatch.safeParse(patch).success).toBe(true);
  });
  it("sets children count as a number", () => {
    expect(diffPersonal(initial, { ...initial, hasChildren: true, childrenCount: "2" })).toEqual({
      hasChildren: true,
      childrenCount: 2,
    });
  });
});

describe("diffSensitive", () => {
  const initial = toEditForms(detail).sensitive;
  it("secret fields start empty and empty means keep", () => {
    expect(initial.documentNumber).toBe("");
    expect(diffSensitive(initial, { ...initial })).toEqual({});
  });
  it("sends typed secrets only", () => {
    const patch = diffSensitive(initial, { ...initial, cuil: "20-30111222-3" });
    expect(patch).toEqual({ cuil: "20-30111222-3" });
  });
  it("produces patches the schema accepts", () => {
    const patch = diffSensitive(initial, { ...initial, documentType: "passport", bankName: "" });
    expect(patch).toEqual({ documentType: "passport", bankName: null });
    expect(sensitivePatch.safeParse(patch).success).toBe(true);
  });
  it("masks secrets", () => {
    expect(maskSecret("30111222")).toBe("••••1222");
    expect(maskSecret(null)).toBe("");
  });
});

describe("validation", () => {
  const f = toEditForms(detail);
  it("accepts the current values", () => {
    expect(validateWork(f.work, TODAY)).toEqual({});
    expect(validatePersonal(f.personal)).toEqual({});
    expect(validateSensitive(f.sensitive)).toEqual({});
  });
  it("flags a birth date on or after the hire date", () => {
    expect(
      validateWork({ ...f.work, birthDate: "2020-05-01", hireDate: "2020-05-01" }, TODAY),
    ).toEqual({ birthDate: "birthAfterHire" });
  });
  it("flags bad emails, dates and required fields", () => {
    expect(
      validateWork(
        {
          ...f.work,
          firstName: " ",
          workEmail: "x@",
          birthDate: "2030-01-01",
          hireDate: "2026-02-30",
        },
        TODAY,
      ),
    ).toEqual({
      firstName: "required",
      workEmail: "email",
      birthDate: "futureDate",
      hireDate: "date",
    });
    expect(validatePersonal({ ...f.personal, personalEmail: "nope" })).toEqual({
      personalEmail: "email",
    });
  });
  it("checks CUIL and CBU check digits", () => {
    expect(
      validateSensitive({ ...f.sensitive, cuil: "20-30111222-9", bankAccount: "123" }),
    ).toEqual({ cuil: "cuil", bankAccount: "cbu" });
  });
});

describe("effective date field (B19)", () => {
  const emp = { hireDate: "2020-01-01", exitDate: null };
  it("shows only when a job field changed and the hire date passed", () => {
    expect(effectiveDateField({ firstName: "X" }, emp, "2026-01-01")).toBeNull();
    expect(effectiveDateField({ position: "Lead" }, emp, "2026-01-01")).toEqual({
      min: "2020-01-01",
      max: "2026-01-01",
    });
    expect(
      effectiveDateField(
        { position: "Lead" },
        { hireDate: "2026-02-01", exitDate: null },
        "2026-01-01",
      ),
    ).toBeNull();
  });
  it("caps at the exit date", () => {
    expect(
      effectiveDateField(
        { modality: "remote" },
        { hireDate: "2020-01-01", exitDate: "2025-06-30" },
        "2026-01-01",
      )?.max,
    ).toBe("2025-06-30");
  });
  it("validates the range", () => {
    const b = { min: "2020-01-01", max: "2026-01-01" };
    expect(validateEffectiveOn("2024-05-01", b)).toBeUndefined();
    expect(validateEffectiveOn("2019-12-31", b)).toBe("effectiveRange");
    expect(validateEffectiveOn("2026-01-02", b)).toBe("effectiveRange");
    expect(validateEffectiveOn("", b)).toBe("date");
  });
});
