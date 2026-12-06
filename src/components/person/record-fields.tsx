/** Record detail fields (B22 T1, from Legajos). */
import { useT } from "@/lib/i18n";
import {
  EMERGENCY_RELATION_LABEL,
  LANGUAGE_LABEL,
  WIZARD_GENDER_LABEL,
} from "@/lib/people/mapping";
import type { EmployeeDetail } from "@/lib/people/types";

export const DASH = "—";

/** Record detail as shown on screen. `null` booleans mean "no data" and render as "—". */
export type RecordDetail = {
  idNumber: string;
  nationality: string;
  gender: string;
  hasChildren: boolean | null;
  childrenCount: number | null;
  residenceCountry: string;
  joinedDate: string;
  birthDate: string;
  phone: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  personalEmail: string;
  hasUniversity: boolean | null;
  career: string | null;
  nativeLanguage: string;
  secondaryLanguages: string[];
};

/**
 * Server detail → display values. Sensitive data (document, emergency contact) only comes
 * back for records editors; otherwise it shows "—".
 */
export function toRecordDetail({
  employee,
  personal,
  sensitive,
}: Pick<EmployeeDetail, "employee" | "personal"> &
  Partial<Pick<EmployeeDetail, "sensitive">>): RecordDetail {
  const contact = sensitive?.emergencyContacts[0];
  const gender = employee.gender
    ? employee.gender === "other" && employee.genderOther
      ? employee.genderOther
      : WIZARD_GENDER_LABEL[employee.gender]
    : DASH;
  return {
    idNumber: sensitive?.documentNumber || DASH,
    nationality: personal?.nationality || DASH,
    gender,
    hasChildren: personal ? personal.hasChildren : null,
    childrenCount: personal?.childrenCount ?? null,
    residenceCountry: personal?.residenceCountry || employee.country || DASH,
    joinedDate: employee.hireDate,
    birthDate: employee.birthDate || DASH,
    phone: personal?.phone || DASH,
    emergencyName: contact?.name || DASH,
    emergencyRelation: contact ? EMERGENCY_RELATION_LABEL[contact.relation] : DASH,
    emergencyPhone: contact?.phone || DASH,
    personalEmail: personal?.personalEmail || DASH,
    hasUniversity: personal ? personal.hasUniversity : null,
    career: personal?.career ?? null,
    nativeLanguage: personal?.nativeLanguage ? LANGUAGE_LABEL[personal.nativeLanguage] : DASH,
    secondaryLanguages: (personal?.secondaryLanguages ?? []).map((l) => LANGUAGE_LABEL[l]),
  };
}

export function DetailField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="text-sm">{value}</p>
    </div>
  );
}

export function RecordDetailFields({
  name,
  d,
  withSensitive = true,
}: {
  name: string;
  d: RecordDetail;
  /** B22: the profile shows sensitive fields only on demand (SensitiveReveal). */
  withSensitive?: boolean;
}) {
  const { t } = useT();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DetailField label={t("records.detail.fullName")} value={name} />
        {withSensitive && <DetailField label={t("records.detail.idNumber")} value={d.idNumber} />}
        <DetailField label={t("records.detail.nationality")} value={d.nationality} />
        <DetailField label={t("records.detail.gender")} value={d.gender} />
        <DetailField
          label={t("records.detail.hasChildren")}
          value={
            d.hasChildren === null
              ? DASH
              : d.hasChildren
                ? d.childrenCount !== null
                  ? t("records.detail.yesCount", { count: String(d.childrenCount) })
                  : t("records.detail.yes")
                : t("records.detail.no")
          }
        />
        <DetailField label={t("records.detail.residenceCountry")} value={d.residenceCountry} />
        <DetailField label={t("records.detail.joinedDate")} value={d.joinedDate} />
        <DetailField label={t("records.detail.birthDate")} value={d.birthDate} />
        <DetailField label={t("records.detail.phone")} value={d.phone} />
        <DetailField
          label={t("records.detail.personalEmail")}
          value={
            d.personalEmail === DASH ? (
              DASH
            ) : (
              <span className="text-primary">{d.personalEmail}</span>
            )
          }
        />
        <DetailField label={t("records.detail.nativeLanguage")} value={d.nativeLanguage} />
        <DetailField
          label={t("records.detail.secondaryLanguages")}
          value={d.secondaryLanguages.length ? d.secondaryLanguages.join(", ") : DASH}
        />
        <DetailField
          label={t("records.detail.university")}
          value={
            d.hasUniversity === null
              ? DASH
              : d.hasUniversity
                ? d.career
                  ? t("records.detail.yesCareer", { career: d.career })
                  : t("records.detail.yes")
                : t("records.detail.no")
          }
        />
      </div>

      {withSensitive && (
        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("records.detail.emergencyContact")}
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <DetailField label={t("records.detail.emergencyName")} value={d.emergencyName} />
            <DetailField
              label={t("records.detail.emergencyRelation")}
              value={d.emergencyRelation}
            />
            <DetailField label={t("records.detail.emergencyPhone")} value={d.emergencyPhone} />
          </div>
        </div>
      )}
    </>
  );
}
