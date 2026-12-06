/** "Solicitudes" block of the record's absences section (B14 T8): pending and resolved. */
import { DateRange, StatusBadge } from "@/components/absence-requests/request-bits";
import { useHrRequests } from "@/lib/absence-requests/hooks";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";

export function RecordRequests({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const list = useHrRequests(orgId, { employeeId });
  const items = list.data?.items ?? [];
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-muted-foreground">
        {t("absenceRequestsHr.record.title")}
      </p>
      {list.isPending ? (
        <p className="text-sm text-muted-foreground">{t("absences.loading")}</p>
      ) : list.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("absenceRequests.loadError")}
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("absenceRequestsHr.record.empty")}</p>
      ) : (
        <ul className="mt-1 divide-y text-sm">
          {items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="font-medium">
                {r.typeKey ? t(`absences.typeKeys.${r.typeKey}`) : r.typeName}
              </span>
              <span className="text-muted-foreground">
                <DateRange startOn={r.startOn} endOn={r.endOn} />
              </span>
              <StatusBadge status={r.status} />
              {r.status === "pending" && (
                <span className="text-xs text-muted-foreground">
                  {r.hrQueue ? t("absenceRequestsHr.filters.hrQueue") : (r.approverName ?? "")}
                </span>
              )}
              {r.decisionVia === "email" && (
                <span className="text-xs text-muted-foreground">
                  {t("absenceRequestsHr.viaEmail")}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
