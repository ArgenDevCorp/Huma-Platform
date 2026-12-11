/**
 * Zod input schemas of the people server functions (design 2.2). Shared by the server
 * functions (validation) and the client (input types).
 */
import { z } from "zod";
import { templateError } from "@/lib/checklist-templates/model";
import {
  CHECKLIST_KINDS,
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EMERGENCY_RELATIONS,
  EXIT_TYPES,
  GENDERS,
  LANGUAGE_CODES,
  LIFECYCLES,
  OFFBOARDING_EXIT_TYPES,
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
export const uuid = z.guid();
const email = z.string().trim().toLowerCase().email().max(255);
const text = (max: number) => z.string().trim().max(max);

/** Age in years at `on`, like the wizard (365.25-day years). */
export function ageAt(birthDate: string, on: string): number {
  return (Date.parse(on) - Date.parse(birthDate)) / (365.25 * 24 * 3600 * 1000);
}

/** CUIL/CUIT check digit (mod 11, weights 5432765432). `value`: 11 digits, hyphens allowed. */
export function isValidCuil(value: string): boolean {
  const digits = value.replace(/-/g, "");
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  const check = 11 - (sum % 11);
  if (check === 10) return false;
  return (check === 11 ? 0 : check) === Number(digits[10]);
}

/** CBU: 22 digits with the check digits of the 8-digit bank block and the 14-digit account block. */
export function isValidCbu(value: string): boolean {
  if (!/^\d{22}$/.test(value)) return false;
  const block = (digits: string, weights: number[]) => {
    const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
    return (10 - (sum % 10)) % 10 === Number(digits[weights.length]);
  };
  return (
    block(value.slice(0, 8), [7, 1, 3, 9, 7, 1, 3]) &&
    block(value.slice(8), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3])
  );
}

/**
 * CUIL as stored (B10 encryption §1.3): format, check digit, then normalized without hyphens.
 * Validation happens here because the database only sees the encrypted value.
 */
export const cuilSchema = z
  .string()
  .regex(/^\d{2}-?\d{7,8}-?\d$/)
  .refine(isValidCuil, "invalid cuil")
  .transform((v) => v.replace(/-/g, ""));
export const cbuSchema = z
  .string()
  .regex(/^\d{22}$/)
  .refine(isValidCbu, "invalid cbu");

export const employeeIdInput = z.object({ employeeId: uuid });

/** PL-04 "Cancelar ingreso": the reason is required (stored like an exit reason). */
export const cancelHireInput = z.object({
  employeeId: uuid,
  reason: z.string().trim().min(1).max(200),
});
export type CancelHireInput = z.input<typeof cancelHireInput>;

export const hireInput = z
  .object({
    draftId: uuid.optional(),
    employee: z.object({
      firstName: z.string().trim().min(1).max(100),
      lastName: text(100).default(""),
      /** Optional: only what the user typed, never a generated address. */
      workEmail: email.optional(),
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
        cuil: cuilSchema.optional(),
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
  exitType: z.enum(OFFBOARDING_EXIT_TYPES),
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
    // B19: date the job change takes effect (job fields only; ignored for future hires).
    effectiveOn: isoDate,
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
    cuil: cuilSchema.nullable(),
    taxId: nullableText(30),
    bankName: nullableText(80),
    bankAccount: cbuSchema.nullable(),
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

/** B22 "Personas" list: the payroll query with the `all` view and a hire-year filter. */
/**
 * "Historial" was merged into "Todos" (both listed everyone, only the columns differed): old
 * `?view=history` links are aliased by `parsePeopleSearch` (LEGACY_PEOPLE_VIEWS).
 */
export const PEOPLE_VIEWS = ["current", "upcoming", "exits", "all"] as const;
export type PeopleView = (typeof PEOPLE_VIEWS)[number];

const { tab: _tab, ...payrollQueryRest } = payrollQuery;
const peopleQueryShape = {
  ...payrollQueryRest,
  view: z.enum(PEOPLE_VIEWS),
  filters: payrollQuery.filters
    .removeDefault()
    .extend({ joinedYear: z.number().int().min(1900).max(2100).optional() })
    .default({}),
};

export const exportPeopleInput = z.object(peopleQueryShape);
export type ExportPeopleInput = z.input<typeof exportPeopleInput>;
export type PeopleQuery = z.output<typeof exportPeopleInput>;

export const peoplePageInput = z.object({
  ...peopleQueryShape,
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
});
export type PeoplePageInput = z.input<typeof peoplePageInput>;

/** Keys of the wizard form that hold sensitive data (stripped for non records editors). */
export const SENSITIVE_DRAFT_KEYS = ["docType", "docNumber", "cuil", "emergency"] as const;

export const draftPayload = z
  .record(z.string(), z.unknown())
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

/** PL-07: company checklist template of one kind (validated like the database does). */
export const checklistTemplateInput = z.object({ kind: checklistKind });
/** Reset is optimistic like saving: the version that was loaded (0 = none yet). */
export const resetChecklistTemplateInput = z.object({
  kind: checklistKind,
  expectedVersion: z.number().int().min(0),
});
export const saveChecklistTemplateInput = z
  .object({
    kind: checklistKind,
    template: z.object({ phases: z.array(z.unknown()).min(1).max(20) }),
    expectedVersion: z.number().int().min(0),
  })
  .refine((v) => templateError(v.kind, v.template) === null, "invalid template");
