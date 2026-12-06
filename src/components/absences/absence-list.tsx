/** Absences table (module and record tab): type, dates, days, proof and row actions. */
import { useState } from "react";
import { toast } from "sonner";
import { Ban, Download, Paperclip, Pencil } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { useAbsenceAccess, useAbsenceMutations } from "@/lib/absences/hooks";
import type { Absence, AbsenceType } from "@/lib/absences/types";
import { downloadStoredFile } from "@/lib/files/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { absenceTypeLabel, dayCount, formatDateRange, formatDays, TypeDot } from "./shared";

export function AbsenceList({
  absences,
  types,
  showEmployee = true,
  onEdit,
  emptyText,
}: {
  absences: Absence[];
  types: AbsenceType[];
  showEmployee?: boolean;
  onEdit: (absence: Absence) => void;
  /** Shown instead of the default empty text (e.g. when filters hide every row). */
  emptyText?: string;
}) {
  const { t, lang } = useT();
  const { canWrite, canDownloadProof } = useAbsenceAccess();
  const { cancel } = useAbsenceMutations();
  const [cancelling, setCancelling] = useState<Absence | null>(null);
  const typeById = new Map(types.map((ty) => [ty.id, ty]));

  if (absences.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {emptyText ?? t("absences.list.empty")}
      </p>
    );
  }

  const download = async (fileId: string) => {
    try {
      await downloadStoredFile("employee_file", fileId);
    } catch (err) {
      toast.error(t(`people.errors.${peopleErrorCode(err)}`));
    }
  };

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
              {showEmployee && (
                <th className="py-2 pr-3 font-semibold">{t("absences.list.employee")}</th>
              )}
              <th className="py-2 pr-3 font-semibold">{t("absences.list.type")}</th>
              <th className="py-2 pr-3 font-semibold">{t("absences.list.dates")}</th>
              <th className="py-2 pr-3 font-semibold">{t("absences.list.days")}</th>
              <th className="py-2 pr-3 font-semibold">{t("absences.list.proof")}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {absences.map((a) => {
              const type = typeById.get(a.typeId);
              return (
                <tr key={a.id} className={a.cancelled ? "border-b opacity-60" : "border-b"}>
                  {showEmployee && (
                    <td className="py-2 pr-3">
                      <div className="font-medium">{a.employeeName}</div>
                      {a.departmentName && (
                        <div className="text-xs text-muted-foreground">{a.departmentName}</div>
                      )}
                    </td>
                  )}
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-2">
                      <TypeDot color={type?.color ?? null} />
                      {absenceTypeLabel(t, type)}
                    </span>
                    {a.cancelled && (
                      <Badge variant="outline" className="ml-2">
                        {t("absences.list.cancelled")}
                      </Badge>
                    )}
                    {a.requestId && (
                      <Badge variant="secondary" className="ml-2">
                        {t("absenceRequestsHr.record.fromRequest")}
                      </Badge>
                    )}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {formatDateRange(a.startOn, a.endOn, lang)}
                    {a.halfDay !== "none" && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({t("absences.halfDayShort")})
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {t("absences.list.dayCount", {
                      count: dayCount(a),
                      days: formatDays(dayCount(a), lang),
                    })}
                  </td>
                  <td className="py-2 pr-3">
                    {a.proofFileId ? (
                      canDownloadProof ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={t("absences.list.download")}
                          title={t("absences.list.download")}
                          onClick={() => void download(a.proofFileId as string)}
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                      ) : (
                        <span title={t("absences.list.proofRestricted")}>
                          <Paperclip
                            className="h-4 w-4 text-muted-foreground"
                            aria-label={t("absences.list.proofRestricted")}
                          />
                        </span>
                      )
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {t("absences.list.noProof")}
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {canWrite && !a.cancelled && (
                      <>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={t("absences.list.edit")}
                          title={t("absences.list.edit")}
                          onClick={() => onEdit(a)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={t("absences.list.cancel")}
                          title={t("absences.list.cancel")}
                          onClick={() => setCancelling(a)}
                        >
                          <Ban className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <AlertDialog
        open={cancelling !== null}
        onOpenChange={(o) => !o && !cancel.isPending && setCancelling(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("absences.cancelDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelling
                ? t("absences.cancelDialog.bodyFor", {
                    name: cancelling.employeeName,
                    dates: formatDateRange(cancelling.startOn, cancelling.endOn, lang),
                  })
                : t("absences.cancelDialog.body")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("absences.form.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={cancel.isPending}
              onClick={(e) => {
                // Keep the dialog open until the server answers (no double submit, no flicker).
                e.preventDefault();
                if (!cancelling || cancel.isPending) return;
                cancel.mutate(cancelling.id, {
                  onSuccess: () => toast.success(t("absences.cancelDialog.done")),
                  onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
                  onSettled: () => setCancelling(null),
                });
              }}
            >
              {t("absences.cancelDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
