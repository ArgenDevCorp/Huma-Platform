/**
 * Zod input schemas of the people server functions (design 2.2). Shared by the server
 * functions (validation) and the client (input types).
 */
import { z } from "zod";
import {
  CHECKLIST_KINDS,
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EMERGENCY_RELATIONS,
  EXIT_TYPES,
  GENDERS,
  LANGUAGE_CODES,
  LIFECYCLES,
  WORK_MODALITIES,
  WORK_SCHEDULES,
} from "./types";

function realDate(value: string): boolean {
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(realDate, "invalid date");
export const uuid = z.string().uuid();
const email = z.string().trim().toLowerCase().email().max(255);
const text = (max: number) => z.string().trim().max(max);

/** Age in years at `on`, like the wizard (365.25-day years). */
export function ageAt(birthDate: string, on: string): number {
  return (Date.parse(on) - Date.parse(birthDate)) / (365.25 * 24 * 3600 * 1000);
}

export const employeeIdInput = z.object({ employeeId: uuid });

export const hireInput = z
  .object({
    draftId: uuid.optional(),
    employee: z.object({
      firstName: z.string().trim().min(1).max(100),
      lastName: text(100).default(""),
      workEmail: email,
      position: z.string().trim().min(1).max(120),
      departmentName: z.string().trim().min(1).max(100),
      country: text(100).optional(),
      city: text(100).optional(),
      managerId: uuid.optional(),
      modality: z.enum(WORK_MODALITIES),
      contractType: z.enum(CONTRACT_TYPES),
      workSchedule: z.enum(WORK_SCHEDULES),
      gender: z.enum(GENDERS).optional(),
      genderOther: z.string().trim().min(1).max(60).optional(),
      birthDate: isoDate.optional(),
      hireDate: isoDate,
    }),
    personal: z.object({
      personalEmail: email.optional(),
      phone: text(40).optional(),
      nationality: text(60).optional(),
      residenceCountry: text(60).optional(),
      hasChildren: z.boolean(),
      childrenCount: z.number().int().min(1).max(30).optional(),
      nativeLanguage: z.enum(LANGUAGE_CODES).optional(),
      secondaryLanguages: z.array(z.enum(LANGUAGE_CODES)).max(6).default([]),
      hasUniversity: z.boolean(),
      career: text(120).optional(),
    }),
    sensitive: z
      .object({
        documentType: z.enum(DOCUMENT_TYPES),
        documentNumber: z.string().regex(/^[A-Za-z0-9.-]{5,15}$/),
        cuil: z
          .string()
          .regex(/^\d{2}-?\d{7,8}-?\d$/)
          .optional(),
        emergencyContacts: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(100),
              relation: z.enum(EMERGENCY_RELATIONS),
              phone: z.string().trim().min(1).max(40),
            }),
          )
          .max(5)
          .default([]),
      })
      .optional(),
    startOnboarding: z.boolean(),
  })
  .refine((d) => !d.employee.birthDate || ageAt(d.employee.birthDate, d.employee.hireDate) >= 16, {
    message: "too young",
    path: ["employee", "birthDate"],
  })
  .refine((d) => d.employee.gender === "other" || d.employee.genderOther === undefined, {
    message: "genderOther requires gender other",
    path: ["employee", "genderOther"],
  })
  .refine((d) => d.personal.hasChildren || d.personal.childrenCount === undefined, {
    path: ["personal", "childrenCount"],
  })
  .refine((d) => d.personal.hasUniversity || d.personal.career === undefined, {
    path: ["personal", "career"],
  });
export type HireInput = z.input<typeof hireInput>;

export const startOffboardingInput = z.object({
  employeeId: uuid,
  exitDate: isoDate,
  exitType: z.enum(EXIT_TYPES),
  reason: z.string().trim().min(1).max(200),
  rehireEligible: z.boolean().nullable(),
  personalEmail: z.union([email, z.literal("")]),
  notes: text(2000).optional(),
});
export type StartOffboardingInput = z.input<typeof startOffboardingInput>;

const nullableText = (max: number) => text(max).nullable();

export const employeePatch = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: text(100),
    workEmail: email.nullable(),
    position: nullableText(120),
    departmentName: z.string().trim().min(1).max(100),
    country: nullableText(100),
    city: text(100),
    managerId: uuid.nullable(),
    modality: z.enum(WORK_MODALITIES),
    contractType: z.enum(CONTRACT_TYPES).nullable(),
    workSchedule: z.enum(WORK_SCHEDULES).nullable(),
    gender: z.enum(GENDERS).nullable(),
    genderOther: nullableText(60),
    birthDate: isoDate.nullable(),
    hireDate: isoDate,
  })
  .partial()
  .strict();
export type EmployeePatch = z.input<typeof employeePatch>;

export const personalPatch = z
  .object({
    personalEmail: email.nullable(),
    phone: nullableText(40),
    nationality: nullableText(60),
    residenceCountry: nullableText(60),
    hasChildren: z.boolean(),
    childrenCount: z.number().int().min(1).max(30).nullable(),
    nativeLanguage: z.enum(LANGUAGE_CODES).nullable(),
    secondaryLanguages: z.array(z.enum(LANGUAGE_CODES)).max(6),
    hasUniversity: z.boolean(),
    career: nullableText(120),
  })
  .partial()
  .strict();
export type PersonalPatch = z.input<typeof personalPatch>;

export const sensitivePatch = z
  .object({
    documentType: z.enum(DOCUMENT_TYPES).nullable(),
    documentNumber: z
      .string()
      .regex(/^[A-Za-z0-9.-]{5,15}$/)
      .nullable(),
    cuil: z
      .string()
      .regex(/^\d{2}-?\d{7,8}-?\d$/)
      .nullable(),
    taxId: nullableText(30),
    bankName: nullableText(80),
    bankAccount: z
      .string()
      .regex(/^\d{22}$/)
      .nullable(),
    bankAlias: z
      .string()
      .regex(/^[A-Za-z0-9.-]{6,20}$/)
      .nullable(),
    emergencyContacts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          relation: z.enum(EMERGENCY_RELATIONS),
          phone: z.string().trim().min(1).max(40),
        }),
      )
      .max(5),
  })
  .partial()
  .strict();
export type SensitivePatch = z.input<typeof sensitivePatch>;

const filterText = text(120).optional();

const payrollQuery = {
  tab: z.enum(["current", "upcoming", "exits", "history"]),
  q: text(100).default(""),
  filters: z
    .object({
      departmentName: filterText,
      position: filterText,
      country: filterText,
      reason: filterText,
      modality: z.enum(WORK_MODALITIES).optional(),
      lifecycle: z.enum(LIFECYCLES).optional(),
      exitType: z.enum(EXIT_TYPES).optional(),
    })
    .default({}),
  sort: z
    .object({
      key: z.enum([
        "name",
        "position",
        "department",
        "country",
        "hireDate",
        "exitDate",
        "tenure",
        "fileNumber",
        "modality",
        "birthday",
        "lead",
        "workEmail",
        "personalEmail",
        "exitType",
        "reason",
        "rehireable",
        "lifecycle",
      ]),
      asc: z.boolean(),
    })
    .default({ key: "name", asc: true }),
};

export const payrollPageInput = z.object({
  ...payrollQuery,
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(10),
});
export type PayrollPageInput = z.input<typeof payrollPageInput>;
export type PayrollQuery = z.output<typeof exportPayrollInput>;

export const exportPayrollInput = z.object(payrollQuery);
export type ExportPayrollInput = z.input<typeof exportPayrollInput>;

/** Keys of the wizard form that hold sensitive data (stripped for non records editors). */
export const SENSITIVE_DRAFT_KEYS = ["docType", "docNumber", "cuil", "emergency"] as const;

export const draftPayload = z
  .record(z.unknown())
  .refine((p) => JSON.stringify(p).length <= 32_000, "draft too large");

export const saveDraftInput = z.object({ id: uuid.optional(), payload: draftPayload });
export const draftIdInput = z.object({ id: uuid });

export const checklistKind = z.enum(CHECKLIST_KINDS);
export const checklistState = z
  .object({
    phases: z.array(z.unknown()).max(50),
    hiddenStepIds: z.array(z.number().int()).max(500),
    hiddenPhaseIds: z.array(z.string().max(100)).max(100),
  })
  .refine((s) => JSON.stringify(s).length <= 60_000, "checklist too large");

export const checklistInput = z.object({ employeeId: uuid, kind: checklistKind });
export const checklistsInput = z.object({ kind: checklistKind });
export const saveChecklistInput = z.object({
  employeeId: uuid,
  kind: checklistKind,
  state: checklistState,
  expectedVersion: z.number().int().min(0),
});

export const issuePreboardingLinkInput = z.object({
  employeeId: uuid,
  collectSensitive: z.boolean().optional(),
});
