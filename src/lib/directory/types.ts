/**
 * Portal company directory and calendar DTOs. The database decides what each field shows
 * (company setting AND, for personal fields, the person's opt-in): null means "not shown".
 */
export const DIRECTORY_FIELDS = [
  "position",
  "leader",
  "department",
  "office",
  "modality",
  "region",
  "work_email",
  "birthday",
  "nationality",
  "languages",
  "whatsapp",
] as const;
export type DirectoryField = (typeof DIRECTORY_FIELDS)[number];

/** Fields that also need the person's own opt-in ("mostrar en el directorio"). */
export const PERSONAL_DIRECTORY_FIELDS = [
  "birthday",
  "nationality",
  "languages",
  "whatsapp",
] as const satisfies readonly DirectoryField[];
export type PersonalDirectoryField = (typeof PERSONAL_DIRECTORY_FIELDS)[number];

export const DEFAULT_DIRECTORY_FIELDS: readonly DirectoryField[] = [
  "position",
  "leader",
  "department",
  "office",
  "work_email",
];

export type WorkModality = "on_site" | "hybrid" | "remote";

export type DirectoryPerson = {
  id: string;
  firstName: string;
  lastName: string;
  position: string | null;
  managerId: string | null;
  managerName: string | null;
  department: string | null;
  office: string | null;
  modality: WorkModality | null;
  country: string | null;
  region: string | null;
  workEmail: string | null;
  /** "MM-DD": never the year. */
  birthday: string | null;
  nationality: string | null;
  languages: string[] | null;
  whatsapp: string | null;
};

export type PortalDirectory = { fields: DirectoryField[]; people: DirectoryPerson[] };

export type DirectoryProfile = {
  fields: DirectoryField[];
  whatsapp: string | null;
  showBirthday: boolean;
  showNationality: boolean;
  showLanguages: boolean;
  showWhatsapp: boolean;
  /** The person's own entry as colleagues see it. */
  entry: DirectoryPerson | null;
};

export type DirectoryProfilePatch = Partial<{
  whatsapp: string | null;
  showBirthday: boolean;
  showNationality: boolean;
  showLanguages: boolean;
  showWhatsapp: boolean;
}>;

export type DirectorySettings = { visibleFields: DirectoryField[]; showAbsences: boolean };

/** HR view of one person's directory contact (records). HR never sets the opt-ins. */
export type DirectoryContact = {
  whatsapp: string | null;
  showBirthday: boolean;
  showNationality: boolean;
  showLanguages: boolean;
  showWhatsapp: boolean;
};

export type CalendarHoliday = {
  date: string;
  kind: "holiday" | "non_working";
  nameEs: string | null;
  nameEn: string | null;
};
export type CalendarBirthday = {
  employeeId: string;
  firstName: string;
  lastName: string;
  date: string;
};
export type CalendarAbsence = {
  employeeId: string;
  firstName: string;
  lastName: string;
  startOn: string;
  endOn: string;
};
export type PortalCalendar = {
  from: string;
  to: string;
  holidays: CalendarHoliday[];
  birthdays: CalendarBirthday[];
  absences: CalendarAbsence[];
  showAbsences: boolean;
  /** Window of absences the server returns (from the first day of last month, a year ahead). */
  absencesFrom: string | null;
  absencesTo: string | null;
};
