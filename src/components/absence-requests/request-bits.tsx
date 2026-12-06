/**
 * Small pieces shared by the portal, the HR tab and the public approval page (B14 part B):
 * date range, status badge, balance after and warnings, and the "who else is away" list.
 */
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { RequestPreview, RequestStatus, TeamRow } from "@/lib/absence-requests/types";
import type { HalfDay } from "@/lib/absences/vacation-balance";
import { useT } from "@/lib/i18n";

export function formatDay(iso: string, lang: "es" | "en"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

export function DateRange({ startOn, endOn }: { startOn: string; endOn: string }) {
  const { t, lang } = useT();
  if (startOn === endOn) return <span>{formatDay(startOn, lang)}</span>;
  return (
    <span>
      {t("absenceRequests.range", { from: formatDay(startOn, lang), to: formatDay(endOn, lang) })}
    </span>
  );
}

export function HalfDayNote({ halfDay }: { halfDay: HalfDay }) {
  const { t } = useT();
  if (halfDay === "none") return null;
  return (
    <span className="text-xs text-muted-foreground">{t(`absenceRequests.halfDay.${halfDay}`)}</span>
  );
}

const STATUS_VARIANT: Record<RequestStatus, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "secondary",
  approved: "default",
  rejected: "destructive",
  withdrawn: "outline",
  cancelled: "outline",
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const { t } = useT();
  return <Badge variant={STATUS_VARIANT[status]}>{t(`absenceRequests.status.${status}`)}</Badge>;
}

export function PreviewBlock({ preview }: { preview: RequestPreview | null }) {
  const { t } = useT();
  if (!preview) return null;
  const daysKey = preview.unit === "business" ? "businessDays" : "days";
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
      <p className="font-medium">{t(`absenceRequests.${daysKey}`, { count: preview.days })}</p>
      {preview.availableAfter !== null && (
        <p className={preview.availableAfter < 0 ? "font-semibold text-destructive" : ""}>
          {t("absenceRequests.balance.after")}: {preview.availableAfter}
        </p>
      )}
      {preview.warnings.length > 0 && (
        <ul className="space-y-1">
          {preview.warnings.map((w) => (
            <li key={w} className="flex gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t(`absenceRequests.warnings.${w}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TeamAround({ team }: { team: TeamRow[] }) {
  const { t } = useT();
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{t("absenceRequests.team.whoElse")}</p>
      {team.length === 0 ? (
        <p className="text-muted-foreground">{t("absenceRequests.team.nobodyElse")}</p>
      ) : (
        <ul className="space-y-1">
          {team.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-2">
              <span>{r.name}</span>
              <span className="text-muted-foreground">
                <DateRange startOn={r.startOn} endOn={r.endOn} />
              </span>
              <Badge variant="outline">
                {t(
                  r.status === "pending"
                    ? "absenceRequests.team.teamPending"
                    : "absenceRequests.team.teamAbsent",
                )}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
