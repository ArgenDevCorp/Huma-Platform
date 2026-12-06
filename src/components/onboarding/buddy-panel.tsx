/**
 * Onboarding buddy of the selected new hire (B13 part B, decisions 6 and 8). The buddy is an
 * active employee with a work mail, distinct from the new hire; assigning (or replacing) mails
 * the buddy their tasks and the company's buddy kit. B20 part D: editors also see the top 5
 * suggested buddies (reason codes only) and the leader is never offered (decision 24).
 */
import { useState } from "react";
import { HeartHandshake } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useBuddyMutations, useBuddyOverview, useBuddySuggestions } from "@/lib/buddy/hooks";
import { useT } from "@/lib/i18n";
import { buddyErrorKey } from "@/lib/buddy/errors";

export function BuddyPanel({
  employeeId,
  managerId,
  canEdit,
  buddyStepCount,
}: {
  employeeId: string;
  /** The new hire's leader: never offered as buddy (B20 decision 24). */
  managerId: string | null;
  canEdit: boolean;
  /** Steps of the checklist assigned to the buddy (shown as a hint). */
  buddyStepCount: number;
}) {
  const { t } = useT();
  const overview = useBuddyOverview();
  const suggestions = useBuddySuggestions(employeeId, canEdit);
  const { assign, end } = useBuddyMutations();
  const [choice, setChoice] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  if (overview.isError) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">{t("onboarding.buddy.loadError")}</Card>
    );
  }
  if (!overview.data) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">{t("onboarding.buddy.loading")}</Card>
    );
  }
  const current = overview.data.buddies.find((b) => b.employeeId === employeeId);
  const candidates = overview.data.candidates.filter(
    (c) => c.id !== employeeId && c.id !== current?.buddyEmployeeId && c.id !== managerId,
  );
  const managerIsBuddy = !!current && !!managerId && current.buddyEmployeeId === managerId;
  const selected = candidates.find((c) => c.id === choice);
  const busy = assign.isPending || end.isPending;

  const onError = (error: unknown) => toast.error(t(buddyErrorKey(error)));

  const assignTo = (buddyEmployeeId: string) =>
    assign.mutate(
      { employeeId, buddyEmployeeId },
      {
        onSuccess: (r) => {
          setChoice("");
          toast.success(
            r.unchanged ? t("onboarding.buddy.unchanged") : t("onboarding.buddy.assigned"),
          );
        },
        onError,
      },
    );

  const submit = () => {
    if (!selected) return;
    if (!selected.hasWorkEmail) {
      toast.error(t("onboarding.buddy.errors.buddy_no_work_email"));
      return;
    }
    assignTo(selected.id);
  };

  const ranked = (suggestions.data ?? []).filter((s) => s.employeeId !== current?.buddyEmployeeId);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-muted">
            <HeartHandshake className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold">{t("onboarding.buddy.title")}</p>
            <p className="break-words text-xs text-muted-foreground">
              {current
                ? t("onboarding.buddy.current", { name: current.buddyName })
                : t("onboarding.buddy.none")}
            </p>
          </div>
        </div>
        {canEdit && current && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmRemove(true)}>
            {t("onboarding.buddy.remove")}
          </Button>
        )}
        <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("onboarding.buddy.removeConfirmTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("onboarding.buddy.removeConfirmBody", { name: current?.buddyName ?? "" })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={busy}
                onClick={() =>
                  end.mutate(employeeId, {
                    onSuccess: () => toast.success(t("onboarding.buddy.removed")),
                    onError,
                  })
                }
              >
                {t("onboarding.buddy.remove")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {managerIsBuddy && (
        <p
          role="status"
          className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          {t("onboarding.buddy.managerIsBuddy")}
        </p>
      )}
      {canEdit && (
        <>
          <div className="space-y-2">
            <div>
              <p className="text-xs font-semibold">{t("onboarding.buddy.suggestions.title")}</p>
              <p className="text-xs text-muted-foreground">
                {t("onboarding.buddy.suggestions.hint")}
              </p>
            </div>
            {suggestions.isError ? (
              <p className="text-xs text-muted-foreground">
                {t("onboarding.buddy.suggestions.loadError")}
              </p>
            ) : !suggestions.data ? (
              <p className="text-xs text-muted-foreground">
                {t("onboarding.buddy.suggestions.loading")}
              </p>
            ) : ranked.length === 0 ? (
              <div className="text-xs text-muted-foreground">
                <p>{t("onboarding.buddy.suggestions.empty")}</p>
                <p>{t("onboarding.buddy.suggestions.emptyHint")}</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {ranked.map((s) => (
                  <li
                    key={s.employeeId}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="break-words text-sm font-medium">
                        {s.name}
                        {s.position && (
                          <span className="font-normal text-muted-foreground"> · {s.position}</span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[s.departmentName, s.locationName].filter(Boolean).join(" · ")}
                        {" · "}
                        {t("onboarding.buddy.suggestions.load", { count: s.load })}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {s.reasons.map((r) => (
                          <Badge
                            key={r}
                            variant={
                              r === "away_first_week" || r.startsWith("load_")
                                ? "outline"
                                : "secondary"
                            }
                            className="text-[11px] font-normal"
                          >
                            {t(`onboarding.buddy.suggestions.reasons.${r}`)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => assignTo(s.employeeId)}
                    >
                      {t("onboarding.buddy.suggestions.assign")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger
                className="w-full sm:w-[300px]"
                aria-label={t("onboarding.buddy.choose")}
              >
                <SelectValue placeholder={t("onboarding.buddy.choose")} />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((c) => (
                  <SelectItem key={c.id} value={c.id} disabled={!c.hasWorkEmail}>
                    {c.position ? `${c.name} · ${c.position}` : c.name}
                    {!c.hasWorkEmail && ` (${t("onboarding.buddy.noWorkEmail")})`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button disabled={!selected || busy} onClick={submit}>
              {current ? t("onboarding.buddy.replace") : t("onboarding.buddy.assign")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("onboarding.buddy.hint", { count: buddyStepCount })}
          </p>
        </>
      )}
    </Card>
  );
}
