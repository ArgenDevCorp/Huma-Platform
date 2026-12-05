import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  EmployeePersonal,
  EmployeeSensitive,
  LifecycleEvent,
  RosterRow,
} from "@/lib/people/types";
import { PeopleError, failDb } from "./context";

/** Columns of `public.employee_roster` the app reads (lifecycle/search_text stay server-side). */
export const ROSTER_COLUMNS =
  "id, file_number, external_ref, first_name, last_name, full_name, work_email, position, " +
  "department_id, department_name, location_id, country, city, manager_id, manager_name, " +
  "modality, contract_type, work_schedule, gender, gender_other, birth_date, hire_date, " +
  "exit_date, stage, personal_email, exit_type, exit_reason, rehire_eligible, exit_status";

/** PostgREST `max_rows` (supabase/config.toml). */
export const PAGE = 1000;
const HARD_CAP = 20_000;

type Raw = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function toRosterRow(r: Raw): RosterRow {
  return {
    id: String(r.id),
    fileNumber: Number(r.file_number),
    externalRef: s(r.external_ref),
    firstName: String(r.first_name ?? ""),
    lastName: String(r.last_name ?? ""),
    fullName: String(r.full_name ?? ""),
    workEmail: s(r.work_email),
    position: s(r.position),
    departmentId: String(r.department_id),
    departmentName: String(r.department_name ?? ""),
    locationId: s(r.location_id),
    country: s(r.country),
    city: s(r.city),
    managerId: s(r.manager_id),
    managerName: s(r.manager_name),
    modality: r.modality as RosterRow["modality"],
    contractType: (r.contract_type ?? null) as RosterRow["contractType"],
    workSchedule: (r.work_schedule ?? null) as RosterRow["workSchedule"],
    gender: (r.gender ?? null) as RosterRow["gender"],
    genderOther: s(r.gender_other),
    birthDate: s(r.birth_date),
    hireDate: String(r.hire_date),
    exitDate: s(r.exit_date),
    stage: r.stage as RosterRow["stage"],
    personalEmail: s(r.personal_email),
    exitType: (r.exit_type ?? null) as RosterRow["exitType"],
    exitReason: s(r.exit_reason),
    rehireEligible: typeof r.rehire_eligible === "boolean" ? r.rehire_eligible : null,
    exitStatus: (r.exit_status ?? null) as RosterRow["exitStatus"],
  };
}

export function toPersonal(r: Raw): EmployeePersonal {
  return {
    personalEmail: s(r.personal_email),
    phone: s(r.phone),
    nationality: s(r.nationality),
    residenceCountry: s(r.residence_country),
    hasChildren: r.has_children === true,
    childrenCount: typeof r.children_count === "number" ? r.children_count : null,
    nativeLanguage: (r.native_language ?? null) as EmployeePersonal["nativeLanguage"],
    secondaryLanguages: (Array.isArray(r.secondary_languages)
      ? r.secondary_languages
      : []) as EmployeePersonal["secondaryLanguages"],
    hasUniversity: r.has_university === true,
    career: s(r.career),
  };
}

export function toSensitive(r: Raw): EmployeeSensitive {
  return {
    documentType: (r.document_type ?? null) as EmployeeSensitive["documentType"],
    documentNumber: s(r.document_number),
    cuil: s(r.cuil),
    taxId: s(r.tax_id),
    bankName: s(r.bank_name),
    bankAccount: s(r.bank_account),
    bankAlias: s(r.bank_alias),
    emergencyContacts: (Array.isArray(r.emergency_contacts)
      ? r.emergency_contacts
      : []) as EmployeeSensitive["emergencyContacts"],
  };
}

export function toEvent(r: Raw): LifecycleEvent {
  return {
    id: Number(r.id),
    eventType: r.event_type as LifecycleEvent["eventType"],
    effectiveDate: String(r.effective_date),
    fromStage: (r.from_stage ?? null) as LifecycleEvent["fromStage"],
    toStage: (r.to_stage ?? null) as LifecycleEvent["toStage"],
    changes: (r.changes ?? {}) as LifecycleEvent["changes"],
    actorUserId: s(r.actor_user_id),
    createdAt: String(r.created_at),
  };
}

/**
 * Reads every page of a query (PostgREST caps responses at `max_rows`). `page(from, to)`
 * must apply a stable order. Stops on a short page; throws past `cap` rows.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  cap = HARD_CAP,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) failDb(error as Parameters<typeof failDb>[0], "paged read");
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
    if (out.length >= cap) {
      console.error("people: roster hard cap reached", cap);
      throw new PeopleError("failed");
    }
  }
}

/** Every roster row the caller may see (RLS), ordered by file number. */
export async function fetchAllRoster(db: SupabaseClient, orgId: string): Promise<RosterRow[]> {
  const raw = await fetchAllPages<Raw>((from, to) =>
    db
      .from("employee_roster")
      .select(ROSTER_COLUMNS)
      .eq("organization_id", orgId)
      .order("file_number")
      .range(from, to)
      .returns<Raw[]>(),
  );
  return raw.map(toRosterRow);
}
