/**
 * Lifecycle confirmation (B22 T2, from Nómina): start onboarding, start exit (2 steps with date,
 * type, reason, personal email and rehire), cancel exit, reactivate.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Rocket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RequiredLegend } from "@/components/ui/required-mark";
import { dateBoundsError } from "@/lib/date-bounds";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useT } from "@/lib/i18n";
import { PeopleActionError, usePeopleActions } from "@/lib/people/actions";
import { EXIT_REASONS, formatDate, valueLabel } from "@/lib/people/display";
import { useActiveOrg, useOrgToday } from "@/lib/people/hooks";
import type { LifecycleAction } from "@/lib/people/lifecycle-actions";
import { fromLabel, type ExitTypeLabel } from "@/lib/people/mapping";
import { peopleKeys } from "@/lib/people/queries";
import { peopleErrorCode } from "@/lib/people/types";

export type LifecycleTarget = {
  person: { id: string; name: string; joined: string; personalEmail: string };
  kind: LifecycleAction;
};

type ExitDetails = {
  exitDate: string;
  type: ExitTypeLabel;
  reason: string;
  personalEmail: string;
  rehireable: boolean;
};

const dialogTitleKeys = {
  off: "payroll.dialog.title.off",
  cancel: "payroll.dialog.title.cancel",
  react: "payroll.dialog.title.react",
  onb: "payroll.dialog.title.onb",
} as const;
const dialogQuestionKeys = {
  off: "payroll.dialog.question.off",
  cancel: "payroll.dialog.question.cancel",
  react: "payroll.dialog.question.react",
  onb: "payroll.dialog.question.onb",
} as const;
const toastKeys = {
  off: "payroll.toast.off",
  cancel: "payroll.toast.cancel",
  react: "payroll.toast.react",
  onb: "payroll.toast.onb",
} as const;

const errorCode = (e: unknown) => (e instanceof PeopleActionError ? e.code : peopleErrorCode(e));

export function LifecycleActionDialog({
  target,
  onClose,
}: {
  target: LifecycleTarget | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const today = useOrgToday();
  const actions = usePeopleActions();
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<ExitDetails>({
    exitDate: today,
    type: "Renuncia",
    reason: EXIT_REASONS[0],
    personalEmail: "",
    rehireable: false,
  });
  useEffect(() => {
    if (!target) return;
    setStep(1);
    setOther("");
    setDetails({
      exitDate: today,
      type: "Renuncia",
      reason: EXIT_REASONS[0],
      personalEmail: target.person.personalEmail,
      rehireable: false,
    });
    // Reset only when a new target opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const finish = async (mode?: "onb" | "direct") => {
    if (!target || busy) return;
    const { person, kind } = target;
    const ref = { id: person.id, name: person.name };
    const onboarding = kind === "onb" || mode === "onb";
    if (kind === "off") {
      if (
        dateBoundsError(details.exitDate, { min: person.joined }) !== null ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.personalEmail.trim()) ||
        (details.reason === "Otro" && !other.trim())
      ) {
        toast.error(t("payroll.toast.invalidExit"));
        return;
      }
    }
    setBusy(true);
    try {
      if (kind === "off")
        await actions.startOffboarding(ref, {
          exitDate: details.exitDate,
          exitType: details.type === "Desvinculación" ? "termination" : "resignation",
          reason: details.reason === "Otro" ? other.trim() : details.reason,
          rehireEligible: details.rehireable,
          personalEmail: details.personalEmail.trim(),
        });
      else if (kind === "cancel") await actions.cancelExit(ref);
      else if (onboarding) await actions.startOnboarding(ref);
      else await actions.reactivateToPayroll(ref);
    } catch (e) {
      const code = errorCode(e);
      toast.error(t(`people.errors.${code}`));
      // Someone else changed this person: show the current state.
      if (code === "invalid_transition" || code === "not_found")
        void queryClient.invalidateQueries({ queryKey: peopleKeys.all(orgId) });
      return;
    } finally {
      setBusy(false);
    }
    onClose();
    toast.success(t(toastKeys[kind]));
    if (onboarding) void navigate({ to: "/dashboard/onboarding" });
  };

  const kind = target?.kind;
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(dialogTitleKeys[kind ?? "onb"])}</DialogTitle>
        </DialogHeader>
        <p className="font-semibold">{target?.person.name}</p>
        {target && step === 1 && <p>{t(dialogQuestionKeys[target.kind])}</p>}
        {target && step === 2 && kind === "off" && (
          <div className="space-y-3">
            <RequiredLegend />
            <div>
              <Label htmlFor="exit-date" required>
                {t("payroll.fields.exitDate")}
              </Label>
              <DateInput
                id="exit-date"
                min={target.person.joined}
                value={details.exitDate}
                onChange={(exitDate) => setDetails({ ...details, exitDate })}
                rule={t("payroll.dialog.exitDateRule", {
                  hire: formatDate(target.person.joined, t("payroll.locale")),
                })}
              />
            </div>
            <div>
              <Label htmlFor="exit-type" required>
                {t("payroll.fields.exitType")}
              </Label>
              <Select
                value={details.type}
                onValueChange={(v) => setDetails({ ...details, type: v as ExitTypeLabel })}
              >
                <SelectTrigger id="exit-type" aria-required>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["Renuncia", "Desvinculación"].map((v) => (
                    <SelectItem key={v} value={v}>
                      {valueLabel(v, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="exit-reason" required>
                {t("payroll.fields.reason")}
              </Label>
              <Select
                value={details.reason}
                onValueChange={(v) => setDetails({ ...details, reason: v })}
              >
                <SelectTrigger id="exit-reason" aria-required>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXIT_REASONS.map((v) => (
                    <SelectItem key={v} value={v}>
                      {valueLabel(v, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {details.reason === "Otro" && (
              <div>
                <Label htmlFor="other-reason" required>
                  {t("payroll.dialog.otherReason")}
                </Label>
                <Input
                  id="other-reason"
                  aria-required
                  value={other}
                  maxLength={200}
                  onChange={(e) => setOther(e.target.value)}
                />
              </div>
            )}
            <div>
              <Label htmlFor="personal-email" required>
                {t("payroll.fields.personalEmail")}
              </Label>
              <Input
                id="personal-email"
                aria-required
                type="email"
                value={details.personalEmail}
                onChange={(e) => setDetails({ ...details, personalEmail: e.target.value })}
              />
            </div>
            <Label className="flex items-center gap-2">
              <Checkbox
                checked={details.rehireable}
                onCheckedChange={(v) => setDetails({ ...details, rehireable: v === true })}
              />
              {t("payroll.fields.rehireable")}
            </Label>
          </div>
        )}
        {step === 2 && kind === "react" && (
          <div className="flex flex-col gap-2">
            <Button disabled={busy} onClick={() => void finish("onb")}>
              <Rocket />
              {t("payroll.dialog.startOnboardingProcess")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void finish("direct")}>
              <RotateCcw />
              {t("payroll.dialog.moveToCurrent")}
            </Button>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {kind === "cancel" ? t("payroll.dialog.back") : t("payroll.dialog.cancel")}
          </Button>
          {target && !(kind === "react" && step === 2) && (
            <Button
              disabled={busy}
              onClick={() => {
                if (kind === "onb" || kind === "cancel" || step === 2) void finish();
                else setStep(2);
              }}
            >
              {kind === "off"
                ? step === 1
                  ? t("payroll.dialog.confirm.offStart")
                  : t("payroll.dialog.confirm.offSave")
                : kind === "cancel"
                  ? t("payroll.dialog.confirm.cancel")
                  : kind === "onb"
                    ? t("payroll.dialog.confirm.onb")
                    : t("payroll.dialog.confirm.react")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
