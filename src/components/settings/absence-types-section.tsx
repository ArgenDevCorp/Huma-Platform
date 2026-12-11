/**
 * Absence types (B13, decision 19): create, edit and archive. Visible with absences:view;
 * editing needs absences:edit (enforced by the server).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { useAbsenceTypeMutations, useAbsenceTypes } from "@/lib/absences/hooks";
import type { AbsenceType } from "@/lib/absences/types";
import { peopleErrorCode } from "@/lib/people/types";
import { absenceTypeLabel, TypeDot } from "@/components/absences/shared";

type Draft = {
  id: string | null;
  name: string;
  color: string;
  paid: boolean;
  countsAgainstBalance: boolean;
  requiresProof: boolean;
  countsAsWorked: boolean;
  sortOrder: number;
  selfService: AbsenceType["selfService"];
  minNoticeDays: number;
  minRequestDays: number;
};

function TypeForm({ draft, onDone }: { draft: Draft; onDone: () => void }) {
  const { t } = useT();
  const { upsert } = useAbsenceTypeMutations();
  const [d, setD] = useState(draft);
  const id = d.id ?? "new";
  return (
    <form
      className="grid gap-3 rounded-md border p-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (upsert.isPending) return;
        if (!d.name.trim()) {
          toast.error(t("absences.types.nameRequired"));
          return;
        }
        upsert.mutate(
          {
            id: d.id,
            type: {
              name: d.name.trim(),
              color: d.color,
              paid: d.paid,
              countsAgainstBalance: d.countsAgainstBalance,
              requiresProof: d.requiresProof,
              countsAsWorked: d.countsAsWorked,
              sortOrder: d.sortOrder,
              selfService: d.selfService,
              minNoticeDays: d.selfService === "request" ? d.minNoticeDays : 0,
              minRequestDays: d.selfService === "notice" ? 0 : d.minRequestDays,
            },
          },
          {
            onSuccess: () => {
              toast.success(t("absences.types.saved"));
              onDone();
            },
            onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
          },
        );
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`type-name-${id}`} required>
          {t("absences.types.name")}
        </Label>
        <Input
          id={`type-name-${id}`}
          required
          maxLength={60}
          value={d.name}
          onChange={(e) => setD({ ...d, name: e.target.value })}
        />
      </div>
      <div className="flex gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`type-color-${id}`}>{t("absences.types.color")}</Label>
          <Input
            id={`type-color-${id}`}
            type="color"
            className="h-9 w-16 p-1"
            value={d.color}
            onChange={(e) => setD({ ...d, color: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`type-order-${id}`}>{t("absences.types.sortOrder")}</Label>
          <Input
            id={`type-order-${id}`}
            type="number"
            min={0}
            max={1000}
            className="w-24"
            value={d.sortOrder}
            onChange={(e) =>
              setD({ ...d, sortOrder: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })
            }
          />
        </div>
      </div>
      {(
        [
          ["paid", "absences.types.paid"],
          ["countsAgainstBalance", "absences.types.countsAgainstBalance"],
          ["requiresProof", "absences.types.requiresProof"],
        ] as const
      ).map(([field, key]) => (
        <div key={field} className="flex items-center gap-2">
          <Switch
            id={`type-${field}-${id}`}
            checked={d[field]}
            onCheckedChange={(v) => setD({ ...d, [field]: v })}
          />
          <Label htmlFor={`type-${field}-${id}`}>{t(key)}</Label>
        </div>
      ))}
      <div className="space-y-1 sm:col-span-2">
        <div className="flex items-center gap-2">
          <Switch
            id={`type-worked-${id}`}
            checked={d.countsAsWorked}
            onCheckedChange={(v) => setD({ ...d, countsAsWorked: v })}
          />
          <Label htmlFor={`type-worked-${id}`}>{t("absences.typesExtra.countsAsWorked")}</Label>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("absences.typesExtra.countsAsWorkedHelp")}
        </p>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`type-self-${id}`}>{t("absenceRequestsHr.types.selfService")}</Label>
        <select
          id={`type-self-${id}`}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:w-auto"
          value={d.selfService}
          onChange={(e) => setD({ ...d, selfService: e.target.value as Draft["selfService"] })}
        >
          {(["hr_only", "request", "notice"] as const).map((v) => (
            <option key={v} value={v}>
              {t(`absenceRequestsHr.types.selfServiceOptions.${v}`)}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          {t("absenceRequestsHr.types.selfServiceHelp")}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`type-notice-${id}`}>{t("absenceRequestsHr.types.minNoticeDays")}</Label>
        <Input
          id={`type-notice-${id}`}
          type="number"
          min={0}
          max={365}
          className="w-24"
          disabled={d.selfService !== "request"}
          value={d.minNoticeDays}
          onChange={(e) =>
            setD({
              ...d,
              minNoticeDays: Math.max(0, Math.min(365, Math.trunc(Number(e.target.value) || 0))),
            })
          }
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`type-min-${id}`}>{t("absenceRequestsHr.types.minRequestDays")}</Label>
        <Input
          id={`type-min-${id}`}
          type="number"
          min={0}
          max={60}
          step={0.5}
          className="w-24"
          disabled={d.selfService === "notice"}
          value={d.minRequestDays}
          onChange={(e) =>
            setD({
              ...d,
              minRequestDays: Math.max(
                0,
                Math.min(60, Math.round((Number(e.target.value) || 0) * 2) / 2),
              ),
            })
          }
        />
        <p className="text-xs text-muted-foreground">
          {t("absenceRequestsHr.types.minRequestDaysHelp")}
        </p>
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("absences.form.cancel")}
        </Button>
        <Button type="submit" disabled={upsert.isPending}>
          {t("absences.types.save")}
        </Button>
      </div>
    </form>
  );
}

function toDraft(type: AbsenceType, label: string): Draft {
  return {
    id: type.id,
    name: type.key ? label : type.name,
    color: type.color,
    paid: type.paid,
    countsAgainstBalance: type.countsAgainstBalance,
    requiresProof: type.requiresProof,
    countsAsWorked: type.countsAsWorked,
    sortOrder: type.sortOrder,
    selfService: type.selfService,
    minNoticeDays: type.minNoticeDays,
    minRequestDays: type.minRequestDays,
  };
}

export function AbsenceTypesSection({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const { data, isLoading } = useAbsenceTypes();
  const { archive } = useAbsenceTypeMutations();
  const [editing, setEditing] = useState<string | null>(null);
  const types = data?.types ?? [];

  return (
    <Card className="space-y-3 p-4">
      {isLoading && <p className="text-sm text-muted-foreground">{t("absences.loading")}</p>}
      {!isLoading && types.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("absences.types.empty")}</p>
      )}
      <ul className="divide-y">
        {types.map((type) => {
          const label = absenceTypeLabel(t, type);
          if (editing === type.id) {
            return (
              <li key={type.id} className="py-2">
                <TypeForm draft={toDraft(type, label)} onDone={() => setEditing(null)} />
              </li>
            );
          }
          return (
            <li key={type.id} className="flex flex-wrap items-center gap-3 py-2">
              <TypeDot color={type.color} />
              <span
                className={type.archived ? "text-muted-foreground line-through" : "font-medium"}
              >
                {label}
              </span>
              {type.key && <Badge variant="outline">{t("absences.types.seeded")}</Badge>}
              {type.paid && <Badge variant="secondary">{t("absences.types.paid")}</Badge>}
              {type.countsAgainstBalance && (
                <Badge variant="secondary">{t("absences.types.countsAgainstBalance")}</Badge>
              )}
              {type.requiresProof && (
                <Badge variant="secondary">{t("absences.types.requiresProof")}</Badge>
              )}
              {!type.countsAsWorked && (
                <Badge variant="outline">{t("absences.typesExtra.notWorked")}</Badge>
              )}
              {type.selfService !== "hr_only" && (
                <Badge variant="outline">
                  {t(`absenceRequestsHr.types.selfServiceOptions.${type.selfService}`)}
                </Badge>
              )}
              {type.archived && <Badge variant="outline">{t("absences.types.archived")}</Badge>}
              {canEdit && (
                <span className="ml-auto flex gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={t("absences.types.edit")}
                    title={t("absences.types.edit")}
                    onClick={() => setEditing(type.id)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={archive.isPending}
                    aria-label={
                      type.archived ? t("absences.types.restore") : t("absences.types.archive")
                    }
                    title={
                      type.archived ? t("absences.types.restore") : t("absences.types.archive")
                    }
                    onClick={() =>
                      archive.mutate(
                        { id: type.id, archived: !type.archived },
                        {
                          onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
                        },
                      )
                    }
                  >
                    {type.archived ? (
                      <ArchiveRestore className="h-4 w-4" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {canEdit &&
        (editing === "new" ? (
          <TypeForm
            draft={{
              id: null,
              name: "",
              color: "#94a3b8",
              paid: true,
              countsAgainstBalance: false,
              requiresProof: false,
              countsAsWorked: true,
              sortOrder: 100,
              selfService: "hr_only",
              minNoticeDays: 0,
              minRequestDays: 0,
            }}
            onDone={() => setEditing(null)}
          />
        ) : (
          <Button type="button" variant="outline" onClick={() => setEditing("new")}>
            <Plus className="mr-1 h-4 w-4" aria-hidden />
            {t("absences.types.add")}
          </Button>
        ))}
    </Card>
  );
}
