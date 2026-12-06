/**
 * Pure logic of the employee edit dialog: form state built from the detail, validation,
 * diffing into the three patches (only changed fields are sent) and permission gating that
 * mirrors the RPCs' `private.require_access` checks.
 */
import {
  cbuSchema,
  cuilSchema,
  isoDate,
  type EmployeePatch,
  type PersonalPatch,
  type SensitivePatch,
} from "./schemas";
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  GENDERS,
  LANGUAGE_CODES,
  WORK_MODALITIES,
  WORK_SCHEDULES,
  type ContractType,
  type DocumentType,
  type EmployeeDetail,
  type Gender,
  type LanguageCode,
  type ModuleAccess,
  type WorkModality,
  type WorkSchedule,
} from "./types";

export type EditSection = "work" | "personal" | "sensitive";

export type EditAccess = {
  /** update_employee: records or payroll edit. */
  work: boolean;
  /** update_employee_personal: records edit. */
  personal: boolean;
  /** update_employee_sensitive: records edit and the sensitive row could be decrypted. */
  sensitive: boolean;
};

export function editAccess(
  access: Pick<ModuleAccess, "records" | "payroll">,
  detail?: Pick<EmployeeDetail, "canEditSensitive" | "sensitiveUnavailable"> | null,
): EditAccess {
  const records = access.records === "edit";
  return {
    work: records || access.payroll === "edit",
    personal: records,
    sensitive: records && detail?.canEditSensitive !== false && !detail?.sensitiveUnavailable,
  };
}

/** Hire date can only change before the person is active (update_employee rule). */
export function canEditHireDate(stage: EmployeeDetail["employee"]["stage"]): boolean {
  return stage === "upcoming_hire" || stage === "onboarding";
}

export type WorkForm = {
  firstName: string;
  lastName: string;
  workEmail: string;
  position: string;
  departmentName: string;
  country: string;
  city: string;
  managerId: string;
  modality: WorkModality;
  contractType: ContractType | "";
  workSchedule: WorkSchedule | "";
  gender: Gender | "";
  genderOther: string;
  birthDate: string;
  hireDate: string;
};

export type PersonalForm = {
  personalEmail: string;
  phone: string;
  nationality: string;
  residenceCountry: string;
  hasChildren: boolean;
  childrenCount: string;
  nativeLanguage: LanguageCode | "";
  hasUniversity: boolean;
  career: string;
};

/**
 * Secret fields start empty (current value shown masked): empty means "keep". Plain fields
 * (document type, bank name) start with the current value.
 */
export type SensitiveForm = {
  documentType: DocumentType | "";
  documentNumber: string;
  cuil: string;
  taxId: string;
  bankName: string;
  bankAccount: string;
  bankAlias: string;
};

export type EditForms = { work: WorkForm; personal: PersonalForm; sensitive: SensitiveForm };

export const SECRET_FIELDS = [
  "documentNumber",
  "cuil",
  "taxId",
  "bankAccount",
  "bankAlias",
] as const;

export function toEditForms(detail: EmployeeDetail): EditForms {
  const e = detail.employee;
  const p = detail.personal;
  const s = detail.sensitive;
  return {
    work: {
      firstName: e.firstName,
      lastName: e.lastName,
      workEmail: e.workEmail ?? "",
      position: e.position ?? "",
      departmentName: e.departmentName,
      country: e.country ?? "",
      city: e.city ?? "",
      managerId: e.managerId ?? "",
      modality: e.modality,
      contractType: e.contractType ?? "",
      workSchedule: e.workSchedule ?? "",
      gender: e.gender ?? "",
      genderOther: e.genderOther ?? "",
      birthDate: e.birthDate ?? "",
      hireDate: e.hireDate,
    },
    personal: {
      personalEmail: p?.personalEmail ?? "",
      phone: p?.phone ?? "",
      nationality: p?.nationality ?? "",
      residenceCountry: p?.residenceCountry ?? "",
      hasChildren: p?.hasChildren ?? false,
      childrenCount: p?.childrenCount != null ? String(p.childrenCount) : "",
      nativeLanguage: p?.nativeLanguage ?? "",
      hasUniversity: p?.hasUniversity ?? false,
      career: p?.career ?? "",
    },
    sensitive: {
      documentType: s?.documentType ?? "",
      documentNumber: "",
      cuil: "",
      taxId: "",
      bankName: s?.bankName ?? "",
      bankAccount: "",
      bankAlias: "",
    },
  };
}

/** "••••1234": enough to recognize the value, never the whole secret. */
export function maskSecret(value: string | null | undefined): string {
  if (!value) return "";
  const tail = value.slice(-4);
  return `••••${value.length > 4 ? tail : ""}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Error codes per field, translated as `employeeEdit.errors.<code>`. */
export type FieldErrors = Partial<Record<string, string>>;

export function validateWork(f: WorkForm, today: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!f.firstName.trim()) errors.firstName = "required";
  if (!f.departmentName.trim()) errors.departmentName = "required";
  if (f.workEmail.trim() && !EMAIL_RE.test(f.workEmail.trim())) errors.workEmail = "email";
  if (!WORK_MODALITIES.includes(f.modality)) errors.modality = "required";
  if (f.contractType && !CONTRACT_TYPES.includes(f.contractType)) errors.contractType = "invalid";
  if (f.workSchedule && !WORK_SCHEDULES.includes(f.workSchedule)) errors.workSchedule = "invalid";
  if (f.gender && !GENDERS.includes(f.gender)) errors.gender = "invalid";
  if (!isoDate.safeParse(f.hireDate).success) errors.hireDate = "date";
  if (f.birthDate) {
    if (!isoDate.safeParse(f.birthDate).success) errors.birthDate = "date";
    else if (f.birthDate > today) errors.birthDate = "futureDate";
    else if (isoDate.safeParse(f.hireDate).success && f.birthDate >= f.hireDate)
      errors.birthDate = "birthAfterHire";
  }
  return errors;
}

export function validatePersonal(f: PersonalForm): FieldErrors {
  const errors: FieldErrors = {};
  if (f.personalEmail.trim() && !EMAIL_RE.test(f.personalEmail.trim()))
    errors.personalEmail = "email";
  if (f.hasChildren && f.childrenCount.trim()) {
    const n = Number(f.childrenCount);
    if (!Number.isInteger(n) || n < 1 || n > 30) errors.childrenCount = "invalid";
  }
  if (f.nativeLanguage && !LANGUAGE_CODES.includes(f.nativeLanguage))
    errors.nativeLanguage = "invalid";
  return errors;
}

export function validateSensitive(f: SensitiveForm): FieldErrors {
  const errors: FieldErrors = {};
  if (f.documentType && !DOCUMENT_TYPES.includes(f.documentType)) errors.documentType = "invalid";
  if (f.documentNumber.trim() && !/^[A-Za-z0-9.-]{5,15}$/.test(f.documentNumber.trim()))
    errors.documentNumber = "invalid";
  if (f.cuil.trim() && !cuilSchema.safeParse(f.cuil.trim()).success) errors.cuil = "cuil";
  if (f.bankAccount.trim() && !cbuSchema.safeParse(f.bankAccount.trim()).success)
    errors.bankAccount = "cbu";
  if (f.bankAlias.trim() && !/^[A-Za-z0-9.-]{6,20}$/.test(f.bankAlias.trim()))
    errors.bankAlias = "invalid";
  if (f.taxId.trim().length > 30) errors.taxId = "invalid";
  return errors;
}

const orNull = (v: string) => (v.trim() === "" ? null : v.trim());

/** Only the work fields that changed. Empty optional text becomes null. */
export function diffWork(
  initial: WorkForm,
  current: WorkForm,
  opts: { hireDateEditable: boolean },
): EmployeePatch {
  const patch: EmployeePatch = {};
  const changed = (k: keyof WorkForm) =>
    (typeof current[k] === "string" ? String(current[k]).trim() : current[k]) !==
    (typeof initial[k] === "string" ? String(initial[k]).trim() : initial[k]);
  if (changed("firstName")) patch.firstName = current.firstName.trim();
  if (changed("lastName")) patch.lastName = current.lastName.trim();
  if (changed("workEmail")) patch.workEmail = orNull(current.workEmail)?.toLowerCase() ?? null;
  if (changed("position")) patch.position = orNull(current.position);
  if (changed("departmentName")) patch.departmentName = current.departmentName.trim();
  if (changed("country")) patch.country = orNull(current.country);
  if (changed("city")) patch.city = current.city.trim();
  if (changed("managerId")) patch.managerId = current.managerId || null;
  if (changed("modality")) patch.modality = current.modality;
  if (changed("contractType")) patch.contractType = current.contractType || null;
  if (changed("workSchedule")) patch.workSchedule = current.workSchedule || null;
  if (changed("gender")) patch.gender = current.gender || null;
  if (changed("genderOther") || (changed("gender") && current.gender === "other"))
    patch.genderOther = current.gender === "other" ? orNull(current.genderOther) : null;
  if (changed("birthDate")) patch.birthDate = current.birthDate || null;
  if (opts.hireDateEditable && changed("hireDate")) patch.hireDate = current.hireDate;
  return patch;
}

export function diffPersonal(initial: PersonalForm, current: PersonalForm): PersonalPatch {
  const patch: PersonalPatch = {};
  const changed = (k: keyof PersonalForm) =>
    (typeof current[k] === "string" ? String(current[k]).trim() : current[k]) !==
    (typeof initial[k] === "string" ? String(initial[k]).trim() : initial[k]);
  if (changed("personalEmail"))
    patch.personalEmail = orNull(current.personalEmail)?.toLowerCase() ?? null;
  if (changed("phone")) patch.phone = orNull(current.phone);
  if (changed("nationality")) patch.nationality = orNull(current.nationality);
  if (changed("residenceCountry")) patch.residenceCountry = orNull(current.residenceCountry);
  if (changed("hasChildren")) patch.hasChildren = current.hasChildren;
  if (changed("childrenCount") || changed("hasChildren")) {
    const n = Number(current.childrenCount);
    const next = current.hasChildren && current.childrenCount.trim() ? Math.trunc(n) : null;
    const prev =
      initial.hasChildren && initial.childrenCount.trim()
        ? Math.trunc(Number(initial.childrenCount))
        : null;
    if (next !== prev) patch.childrenCount = next;
  }
  if (changed("nativeLanguage")) patch.nativeLanguage = current.nativeLanguage || null;
  if (changed("hasUniversity")) patch.hasUniversity = current.hasUniversity;
  if (changed("career") || changed("hasUniversity")) {
    const next = current.hasUniversity ? orNull(current.career) : null;
    const prev = initial.hasUniversity ? orNull(initial.career) : null;
    if (next !== prev) patch.career = next;
  }
  return patch;
}

/**
 * Secret fields are sent only when something was typed (empty = keep the stored value). The
 * server still compares with the decrypted row and skips unchanged values.
 */
export function diffSensitive(initial: SensitiveForm, current: SensitiveForm): SensitivePatch {
  const patch: SensitivePatch = {};
  if (current.documentType !== initial.documentType)
    patch.documentType = current.documentType || null;
  if (current.bankName.trim() !== initial.bankName.trim())
    patch.bankName = orNull(current.bankName);
  for (const k of SECRET_FIELDS) {
    const v = current[k].trim();
    if (v) patch[k] = v;
  }
  return patch;
}

export const isEmptyPatch = (patch: object) => Object.keys(patch).length === 0;

/** Patch keys that change one of the 7 job-history fields (B19). */
const JOB_PATCH_KEYS = [
  "position",
  "departmentName",
  "country",
  "city",
  "managerId",
  "modality",
  "contractType",
  "workSchedule",
] as const;

export function changesJobFields(patch: EmployeePatch): boolean {
  return JOB_PATCH_KEYS.some((k) => k in patch);
}

/**
 * B19 decision 5: the "effective from" field shows only when a job field changed and the hire
 * date already passed (a future hire corrects the hire snapshot). Default and max are
 * least(today, exit date), min the hire date.
 */
export function effectiveDateField(
  patch: EmployeePatch,
  employee: { hireDate: string; exitDate: string | null },
  today: string,
): { min: string; max: string } | null {
  if (!changesJobFields(patch) || employee.hireDate > today) return null;
  const max = employee.exitDate && employee.exitDate < today ? employee.exitDate : today;
  return { min: employee.hireDate, max };
}

export function validateEffectiveOn(
  value: string,
  bounds: { min: string; max: string },
): string | undefined {
  if (!isoDate.safeParse(value).success) return "date";
  if (value < bounds.min || value > bounds.max) return "effectiveRange";
  return undefined;
}
