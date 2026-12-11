/**
 * Absence requests from the portal (B14 decision 29): the company switch, the defaults and the
 * delegations in force. No row = off. `portal_proofs` stays disabled until the legal review.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatDay } from "@/components/absence-requests/request-bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { dateBoundsError } from "@/lib/date-bounds";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  useErrorToast,
  useHrDelegations,
  useHrEndDelegation,
  useHrSetDelegation,
  useHrSettings,
  useSaveRequestSettings,
} from "@/lib/absence-requests/hooks";
import type { AbsenceRequestSettings } from "@/lib/absence-requests/types";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { rosterQueryOptions } from "@/lib/people/queries";

type Toggle = Exclude<keyof AbsenceRequestSettings, "escalationDays" | "hrEmail" | "portalProofs">;
const TOGGLES: Toggle[] = [
  "enabled",
  "allowNegativeBalance",
  "vacationWarnings",
  "employeeCancelApproved",
  "emailActions",
];

export function AbsenceRequestsSection({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const settings = useHrSettings(orgId);
  const save = useSaveRequestSettings(orgId);
  const onError = useErrorToast();
  const [draft, setDraft] = useState<AbsenceRequestSettings | null>(null);

  useEffect(() => {
    if (settings.data) setDraft(settings.data);
  }, [settings.data]);

  if (settings.isPending || !draft) {
    return <p className="text-sm text-muted-foreground">{t("absences.loading")}</p>;
  }
  if (settings.isError) {
    return <p className="text-sm text-destructive">{t("absenceRequests.loadError")}</p>;
  }

  const onSave = async () => {
    try {
      await save.mutateAsync({
        enabled: draft.enabled,
        allowNegativeBalance: draft.allowNegativeBalance,
        vacationWarnings: draft.vacationWarnings,
        employeeCancelApproved: draft.employeeCancelApproved,
        emailActions: draft.emailActions,
        escalationDays: draft.escalationDays,
        hrEmail: draft.hrEmail?.trim() || null,
      });
      toast.success(t("absenceRequestsHr.settings.saved"));
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        {TOGGLES.map((key) => (
          <div key={key} className="flex items-center gap-2">
            <Switch
              id={`absreq-${key}`}
              checked={draft[key]}
              disabled={!canEdit}
              onCheckedChange={(v) => setDraft({ ...draft, [key]: v })}
            />
            <Label htmlFor={`absreq-${key}`}>{t(`absenceRequestsHr.settings.${key}`)}</Label>
          </div>
        ))}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Switch id="absreq-proofs" checked={false} disabled />
            <Label htmlFor="absreq-proofs" className="text-muted-foreground">
              {t("absenceRequestsHr.settings.portalProofs")}
            </Label>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("absenceRequestsHr.settings.portalProofsNote")}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="absreq-escalation">
              {t("absenceRequestsHr.settings.escalationDays")}
            </Label>
            <Input
              id="absreq-escalation"
              type="number"
              min={0}
              max={30}
              className="w-24"
              disabled={!canEdit}
              value={draft.escalationDays}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  escalationDays: Math.max(
                    0,
                    Math.min(30, Math.trunc(Number(e.target.value) || 0)),
                  ),
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="absreq-hr-email">{t("absenceRequestsHr.settings.hrEmail")}</Label>
            <Input
              id="absreq-hr-email"
              type="email"
              maxLength={254}
              disabled={!canEdit}
              value={draft.hrEmail ?? ""}
              onChange={(e) => setDraft({ ...draft, hrEmail: e.target.value })}
            />
          </div>
        </div>
        {canEdit && (
          <div className="flex justify-end">
            <Button onClick={() => void onSave()} disabled={save.isPending}>
              {t("absenceRequestsHr.settings.save")}
            </Button>
          </div>
        )}
      </Card>
      <DelegationsCard orgId={orgId} canEdit={canEdit} />
    </div>
  );
}

function DelegationsCard({ orgId, canEdit }: { orgId: string; canEdit: boolean }) {
  const { t, lang } = useT();
  const list = useHrDelegations(orgId);
  const add = useHrSetDelegation(orgId);
  const end = useHrEndDelegation(orgId);
  const onError = useErrorToast();
  const roster = useQuery({ ...rosterQueryOptions(orgId), enabled: canEdit });
  const people = useMemo(
    () =>
      (roster.data?.rows ?? [])
        .filter((r) => r.stage !== "exited")
        .map((r) => ({ id: r.id, name: r.fullName }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [roster.data],
  );
  const [delegator, setDelegator] = useState("");
  const [delegate, setDelegate] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const select = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

  const onAdd = async () => {
    try {
      await add.mutateAsync({
        delegatorEmployeeId: delegator,
        delegateEmployeeId: delegate,
        startsOn,
        endsOn,
      });
      toast.success(t("absenceRequestsHr.settings.delegationSaved"));
      setDelegator("");
      setDelegate("");
      setStartsOn("");
      setEndsOn("");
    } catch (e) {
      onError(e);
    }
  };

  return (
    <Card className="space-y-3 p-4">
      <p className="text-sm font-semibold">{t("absenceRequestsHr.settings.delegations")}</p>
      {(list.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("absenceRequestsHr.settings.noDelegations")}
        </p>
      ) : (
        <ul className="divide-y text-sm">
          {(list.data ?? []).map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {t("absenceRequestsHr.settings.delegationLine", {
                  delegator: d.delegatorName,
                  delegate: d.delegateName,
                  from: formatDay(d.startsOn, lang),
                  to: formatDay(d.endsOn, lang),
                })}
              </span>
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={end.isPending}
                  onClick={() =>
                    end
                      .mutateAsync(d.id)
                      .then(
                        () => toast.success(t("absenceRequestsHr.settings.delegationEnded")),
                        onError,
                      )
                  }
                >
                  {t("absenceRequestsHr.settings.endDelegation")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="absdel-delegator">{t("absenceRequestsHr.settings.delegator")}</Label>
            <select
              id="absdel-delegator"
              className={select}
              value={delegator}
              onChange={(e) => setDelegator(e.target.value)}
            >
              <option value="" />
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="absdel-delegate">{t("absenceRequestsHr.settings.delegate")}</Label>
            <select
              id="absdel-delegate"
              className={select}
              value={delegate}
              onChange={(e) => setDelegate(e.target.value)}
            >
              <option value="" />
              {people
                .filter((p) => p.id !== delegator)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="absdel-from" required>
              {t("absenceRequests.team.startsOn")}
            </Label>
            <DateInput id="absdel-from" value={startsOn} onChange={setStartsOn} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="absdel-to" required>
              {t("absenceRequests.team.endsOn")}
            </Label>
            <DateInput id="absdel-to" min={startsOn || null} value={endsOn} onChange={setEndsOn} />
          </div>
          <div className="sm:col-span-2">
            <Button
              disabled={
                !delegator ||
                !delegate ||
                dateBoundsError(startsOn) !== null ||
                dateBoundsError(endsOn, { min: startsOn }) !== null ||
                add.isPending
              }
              onClick={() => void onAdd()}
            >
              {t("absenceRequestsHr.settings.addDelegation")}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
