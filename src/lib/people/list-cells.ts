/** Text of one "Personas" cell (screen and CSV share it). */
import { formatDate, tenureDays, valueLabel } from "./display";
import type { PeopleColumnKey } from "./list-columns";
import { EXIT_TYPE_LABEL, LIFECYCLE_LABEL, MODALITY_LABEL, formatFileNumber } from "./mapping";
import { deriveLifecycle } from "./model";
import type { RosterRow } from "./types";

type T = (key: string, vars?: Record<string, string | number>) => string;

export function cellText(
  r: RosterRow,
  key: PeopleColumnKey,
  ctx: { t: T; locale: string; today: string },
): string {
  const { t, locale, today } = ctx;
  const dash = "—";
  switch (key) {
    case "fileNumber":
      return formatFileNumber(r.fileNumber);
    case "name":
      return r.fullName;
    case "position":
      return r.position || dash;
    case "department":
      return r.departmentName || dash;
    case "country":
      return r.country || dash;
    case "modality":
      return valueLabel(MODALITY_LABEL[r.modality], t);
    case "hireDate":
      return formatDate(r.hireDate, locale);
    case "birthday":
      return formatDate(r.birthDate, locale);
    case "lead":
      return r.managerName || dash;
    case "workEmail":
      return r.workEmail || dash;
    case "exitDate":
      return formatDate(r.exitDate, locale);
    case "tenure":
      // An upcoming hire has no tenure yet: "0 días" would read as a real value.
      if (!r.hireDate || r.hireDate > today) return dash;
      return t("peopleList.tenureDays", {
        days: tenureDays({ joined: r.hireDate, exitDate: r.exitDate ?? "" }, today),
      });
    case "personalEmail":
      return r.personalEmail || dash;
    case "exitType":
      return r.exitType ? valueLabel(EXIT_TYPE_LABEL[r.exitType], t) : dash;
    case "reason":
      return r.exitReason ? valueLabel(r.exitReason, t) : dash;
    case "rehireable":
      return r.rehireEligible === null
        ? dash
        : r.rehireEligible
          ? t("peopleList.yes")
          : t("peopleList.no");
    case "lifecycle":
      return valueLabel(LIFECYCLE_LABEL[deriveLifecycle(r, today)], t);
  }
}
