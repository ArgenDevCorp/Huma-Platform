/** "Ausencias" section of the employee record: this year's balance and the absence history. */
import { useState } from "react";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import {
  useAbsenceAccess,
  useAbsenceTypes,
  useAbsences,
  useVacationBalances,
} from "@/lib/absences/hooks";
import type { Absence } from "@/lib/absences/types";
import { useOrgToday } from "@/lib/people/hooks";
import { useEmployeeRegime } from "@/lib/labor-agreements/hooks";
import { AbsenceDialog } from "./absence-dialog";
import { AbsenceList } from "./absence-list";
import { RecordRequests } from "@/components/absence-requests/record-requests";
import { BalanceTable, type BalanceRow } from "./balances";

/** One line with the person's regime (agreement and province), decision 13. */
function RegimeLine({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const regime = useEmployeeRegime(employeeId);
  if (!regime.data) return null;
  const r = regime.data;
  return (
    <p className="mb-2 text-xs text-muted-foreground">
      {t("absences.ledger.regime", {
        agreement: r.agreement?.name ?? t("absences.ledger.noAgreement"),
        region: r.region.subdivisionName ?? r.region.countryCode,
      })}
    </p>
  );
}

/** History window of the record section (the RPC-side cap is per query, not per person). */
const HISTORY_FROM = "2000-01-01";
const HISTORY_TO = "2100-12-31";

export function RecordAbsences({ employeeId, name }: { employeeId: string; name: string }) {
  const { t } = useT();
  const { canView, canWrite } = useAbsenceAccess();
  const today = useOrgToday();
  const year = Number(today.slice(0, 4));
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<{ open: boolean; absence: Absence | null }>({
    open: false,
    absence: null,
  });
  const types = useAbsenceTypes(canView && open);
  const absences = useAbsences(HISTORY_FROM, HISTORY_TO, employeeId, canView && open);
  const balances = useVacationBalances(year, employeeId, canView && open);
  if (!canView) return null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left"
          aria-expanded={open}
        >
          <span className="text-sm font-bold uppercase tracking-wider">
            {t("absences.record.tab")}
          </span>
          {open ? (
            <ChevronUp className="h-4 w-4" aria-hidden />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden />
          )}
        </button>
        {canWrite && open && (
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => setDialog({ open: true, absence: null })}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("absences.list.new")}
          </Button>
        )}
      </div>
      {open && (
        <div className="mt-3 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {t("absences.ledger.periodsTitle")}
            </p>
            {balances.isLoading ? (
              <p className="text-sm text-muted-foreground">{t("absences.form.balanceLoading")}</p>
            ) : balances.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {t("absences.balances.loadError")}
              </p>
            ) : (
              balances.data && (
                <>
                  <RegimeLine employeeId={employeeId} />
                  <BalanceTable
                    rows={balances.data.balances.flatMap((b): BalanceRow[] =>
                      b.periods.length
                        ? b.periods.map((p) => ({ person: b, period: p }))
                        : [{ person: b, period: null }],
                    )}
                    adjustments={balances.data.adjustments}
                    showEmployee={false}
                    ledgerStartYear={balances.data.ledgerStartYear}
                    ledgerSpan={balances.data.ledgerSpan}
                  />
                </>
              )
            )}
          </div>
          <RecordRequests employeeId={employeeId} />
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {t("absences.record.history")}
            </p>
            {absences.isLoading ? (
              <p className="text-sm text-muted-foreground">{t("absences.loading")}</p>
            ) : absences.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {t("absences.list.loadError")}
              </p>
            ) : (absences.data?.absences.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">{t("absences.record.empty")}</p>
            ) : (
              <AbsenceList
                absences={[...(absences.data?.absences ?? [])].reverse()}
                types={types.data?.types ?? []}
                showEmployee={false}
                onEdit={(absence) => setDialog({ open: true, absence })}
              />
            )}
          </div>
        </div>
      )}
      <AbsenceDialog
        open={dialog.open}
        onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
        absence={dialog.absence}
        employees={[{ id: employeeId, name }]}
        types={types.data?.types ?? []}
        fixedEmployeeId={employeeId}
        defaultDate={today}
      />
    </div>
  );
}
