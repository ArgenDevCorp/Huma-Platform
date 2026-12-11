/**
 * Team coverage settings (B18, T3): minimum coverage per department and key dates. Visible with
 * absences:view (read only); editing needs absences:edit (enforced by the server).
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import {
  useCoverageBlackoutMutations,
  useCoverageBlackouts,
  useCoverageRuleMutations,
  useCoverageRules,
} from "@/lib/coverage/hooks";
import { daysBetween } from "@/lib/coverage/heatmap";
import type {
  CoverageBlackout,
  CoverageBlackoutMode,
  CoverageDepartmentRow,
} from "@/lib/coverage/types";
import { useOrgToday } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { formatDateRange, NativeSelect } from "@/components/absences/shared";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function useErrorToast() {
  const { t } = useT();
  return (err: unknown) => toast.error(t(`people.errors.${peopleErrorCode(err)}`));
}

function NotePrivacy({ id }: { id: string }) {
  const { t } = useT();
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      {t("coverageSettings.notePrivacy")}
    </p>
  );
}

// ---------------------------------------------------------------- rules
type RuleDraft = {
  departmentId: string;
  minPct: string;
  minCount: string;
  weekdays: number[];
  enabled: boolean;
  note: string;
};

function RuleDialog({
  rows,
  draft,
  onClose,
}: {
  rows: CoverageDepartmentRow[];
  draft: RuleDraft | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const { save } = useCoverageRuleMutations();
  const onError = useErrorToast();
  const [d, setD] = useState<RuleDraft | null>(draft);
  const [error, setError] = useState<string | null>(null);
  // Remounted per draft (key in RulesTable), so the initial state is the draft.
  const current = d;
  const isNew = !!draft && !rows.find((r) => r.departmentId === draft.departmentId)?.rule;
  const options = rows.filter((r) => !r.rule && !r.archived);
  const row = rows.find((r) => r.departmentId === current?.departmentId);
  const minCount = Number(current?.minCount || 0);

  return (
    <Dialog
      open={!!draft}
      onOpenChange={(o) => {
        if (!o) {
          setD(null);
          setError(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[100dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isNew ? t("coverageSettings.rules.add") : t("coverageSettings.rules.edit")}
          </DialogTitle>
          <DialogDescription>{t("coverageSettings.rules.title")}</DialogDescription>
        </DialogHeader>
        {current && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              if (!current.departmentId)
                return setError(t("coverageSettings.rules.pickDepartment"));
              const pct = current.minPct ? Number(current.minPct) : null;
              const count = current.minCount ? Number(current.minCount) : null;
              if (pct === null && count === null)
                return setError(t("coverageSettings.rules.thresholdRequired"));
              if (current.weekdays.length === 0)
                return setError(t("coverageSettings.rules.weekdaysRequired"));
              save.mutate(
                {
                  departmentId: current.departmentId,
                  rule: {
                    minAvailablePct: pct,
                    minAvailableCount: count,
                    weekdays: current.weekdays,
                    enabled: current.enabled,
                    note: current.note.trim() || null,
                  },
                },
                {
                  onSuccess: () => {
                    toast.success(t("coverageSettings.saved"));
                    setD(null);
                    onClose();
                  },
                  onError,
                },
              );
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="cov-rule-dept">{t("coverageSettings.rules.department")}</Label>
              {isNew ? (
                <NativeSelect
                  id="cov-rule-dept"
                  value={current.departmentId}
                  onChange={(e) => setD({ ...current, departmentId: e.target.value })}
                >
                  <option value="">{t("coverageSettings.rules.pickDepartment")}</option>
                  {options.map((o) => (
                    <option key={o.departmentId} value={o.departmentId}>
                      {o.departmentName}
                    </option>
                  ))}
                </NativeSelect>
              ) : (
                <p id="cov-rule-dept" className="text-sm font-medium">
                  {row?.departmentName}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cov-rule-pct">{t("coverageSettings.rules.minPct")}</Label>
                <Input
                  id="cov-rule-pct"
                  type="number"
                  min={1}
                  max={100}
                  value={current.minPct}
                  onChange={(e) => setD({ ...current, minPct: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cov-rule-count">{t("coverageSettings.rules.minCount")}</Label>
                <Input
                  id="cov-rule-count"
                  type="number"
                  min={1}
                  max={1000}
                  value={current.minCount}
                  onChange={(e) => setD({ ...current, minCount: e.target.value })}
                />
              </div>
            </div>
            {row && minCount > row.headcount && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {t("coverageSettings.rules.aboveHeadcount", {
                  department: row.departmentName,
                  headcount: row.headcount,
                  min: minCount,
                })}
              </p>
            )}
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">
                {t("coverageSettings.rules.weekdays")}
              </legend>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((w) => (
                  <label key={w} className="flex items-center gap-1 text-sm">
                    <Checkbox
                      checked={current.weekdays.includes(w)}
                      onCheckedChange={(v) =>
                        setD({
                          ...current,
                          weekdays: v
                            ? [...current.weekdays, w].sort()
                            : current.weekdays.filter((x) => x !== w),
                        })
                      }
                    />
                    {t(`coverageSettings.weekdayShort.${w}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex items-center gap-2">
              <Switch
                id="cov-rule-enabled"
                checked={current.enabled}
                onCheckedChange={(v) => setD({ ...current, enabled: v })}
              />
              <Label htmlFor="cov-rule-enabled">{t("coverageSettings.rules.enabled")}</Label>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cov-rule-note">{t("coverageSettings.rules.note")}</Label>
              <Input
                id="cov-rule-note"
                maxLength={200}
                value={current.note}
                aria-describedby="cov-rule-note-privacy"
                onChange={(e) => setD({ ...current, note: e.target.value })}
              />
              <NotePrivacy id="cov-rule-note-privacy" />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setD(null);
                  onClose();
                }}
              >
                {t("coverageSettings.cancel")}
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {t("coverageSettings.save")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RulesTable({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const rules = useCoverageRules();
  const { remove } = useCoverageRuleMutations();
  const onError = useErrorToast();
  const [draft, setDraft] = useState<RuleDraft | null>(null);
  const [toDelete, setToDelete] = useState<CoverageDepartmentRow | null>(null);
  const rows = rules.data ?? [];
  const withRule = rows.filter((r) => r.rule);

  if (rules.isLoading)
    return <p className="text-sm text-muted-foreground">{t("coverage.loading")}</p>;
  if (rules.isError)
    return (
      <div className="flex items-center gap-2 text-sm text-destructive">
        {t("coverageSettings.loadError")}
        <Button size="sm" variant="outline" onClick={() => rules.refetch()}>
          {t("coverageSettings.retry")}
        </Button>
      </div>
    );

  return (
    <div className="space-y-3">
      <h4 className="font-semibold">{t("coverageSettings.rules.title")}</h4>
      {withRule.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("coverageSettings.rules.empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-2">{t("coverageSettings.rules.department")}</th>
                <th className="py-1 pr-2">{t("coverageSettings.rules.headcount")}</th>
                <th className="py-1 pr-2">{t("coverageSettings.rules.minPct")}</th>
                <th className="py-1 pr-2">{t("coverageSettings.rules.minCount")}</th>
                <th className="py-1 pr-2">{t("coverageSettings.rules.weekdays")}</th>
                <th className="py-1 pr-2">{t("coverageSettings.rules.enabled")}</th>
                <th className="py-1 pr-2">{t("coverageSettings.rules.note")}</th>
                {canEdit && <th className="py-1">{t("coverageSettings.rules.actions")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {withRule.map((r) => {
                const rule = r.rule!;
                const above =
                  rule.minAvailableCount !== null && rule.minAvailableCount > r.headcount;
                return (
                  <tr key={r.departmentId}>
                    <td className="py-2 pr-2 font-medium">
                      {r.departmentName}
                      {r.archived && (
                        <Badge variant="outline" className="ml-2">
                          {t("coverageSettings.archived")}
                        </Badge>
                      )}
                    </td>
                    <td className="py-2 pr-2">{r.headcount}</td>
                    <td className="py-2 pr-2">{rule.minAvailablePct ?? "—"}</td>
                    <td className="py-2 pr-2">
                      {rule.minAvailableCount ?? "—"}
                      {above && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          {t("coverageSettings.rules.aboveHeadcount", {
                            department: r.departmentName,
                            headcount: r.headcount,
                            min: rule.minAvailableCount ?? 0,
                          })}
                        </p>
                      )}
                    </td>
                    <td className="py-2 pr-2">
                      <span className="flex gap-0.5">
                        {WEEKDAYS.map((w) => (
                          <span
                            key={w}
                            className={
                              rule.weekdays.includes(w)
                                ? "rounded bg-primary/15 px-1 text-xs font-semibold"
                                : "px-1 text-xs text-muted-foreground/50"
                            }
                          >
                            {t(`coverageSettings.weekdayShort.${w}`)}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className="py-2 pr-2">{rule.enabled ? "✓" : "—"}</td>
                    <td className="max-w-48 truncate py-2 pr-2 text-muted-foreground">
                      {rule.note}
                    </td>
                    {canEdit && (
                      <td className="py-2">
                        <span className="flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t("coverageSettings.rules.edit")}
                            onClick={() =>
                              setDraft({
                                departmentId: r.departmentId,
                                minPct: rule.minAvailablePct?.toString() ?? "",
                                minCount: rule.minAvailableCount?.toString() ?? "",
                                weekdays: rule.weekdays,
                                enabled: rule.enabled,
                                note: rule.note ?? "",
                              })
                            }
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t("coverageSettings.rules.delete")}
                            onClick={() => setToDelete(r)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canEdit && rows.some((r) => !r.rule && !r.archived) && (
        <Button
          variant="outline"
          onClick={() =>
            setDraft({
              departmentId: "",
              minPct: "80",
              minCount: "",
              weekdays: [1, 2, 3, 4, 5],
              enabled: true,
              note: "",
            })
          }
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden />
          {t("coverageSettings.rules.add")}
        </Button>
      )}
      <RuleDialog
        key={draft ? draft.departmentId || "new" : "closed"}
        rows={rows}
        draft={draft}
        onClose={() => setDraft(null)}
      />
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("coverageSettings.rules.delete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("coverageSettings.rules.deleteConfirm", {
                department: toDelete?.departmentName ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("coverageSettings.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                toDelete &&
                remove.mutate(toDelete.departmentId, {
                  onSuccess: () => toast.success(t("coverageSettings.deleted")),
                  onError,
                })
              }
            >
              {t("coverageSettings.rules.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------- key dates
type BlackoutDraft = {
  id: string | null;
  name: string;
  note: string;
  startOn: string;
  endOn: string;
  mode: CoverageBlackoutMode;
  all: boolean;
  departmentIds: string[];
};

function BlackoutDialog({
  draft,
  departments,
  onClose,
}: {
  draft: BlackoutDraft;
  departments: CoverageDepartmentRow[];
  onClose: () => void;
}) {
  const { t } = useT();
  const { save } = useCoverageBlackoutMutations();
  const onError = useErrorToast();
  const [d, setD] = useState(draft);
  const badRange = !!d.startOn && !!d.endOn && d.endOn < d.startOn;
  const tooLong = !badRange && !!d.startOn && !!d.endOn && daysBetween(d.startOn, d.endOn) > 30;
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[100dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {d.id ? t("coverageSettings.blackouts.edit") : t("coverageSettings.blackouts.add")}
          </DialogTitle>
          <DialogDescription>{t("coverageSettings.blackouts.legalHint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            // Enter while saving must not create the key date twice.
            if (save.isPending) return;
            setError(null);
            if (badRange || tooLong) return;
            if (!d.all && d.departmentIds.length === 0)
              return setError(t("coverageSettings.blackouts.departmentsRequired"));
            save.mutate(
              {
                id: d.id,
                blackout: {
                  name: d.name.trim(),
                  note: d.note.trim() || null,
                  startOn: d.startOn,
                  endOn: d.endOn,
                  mode: d.mode,
                  departmentIds: d.all ? [] : d.departmentIds,
                },
              },
              {
                onSuccess: () => {
                  toast.success(t("coverageSettings.saved"));
                  onClose();
                },
                onError,
              },
            );
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cov-bo-name" required>
              {t("coverageSettings.blackouts.name")}
            </Label>
            <Input
              id="cov-bo-name"
              required
              maxLength={120}
              value={d.name}
              onChange={(e) => setD({ ...d, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cov-bo-from" required>
                {t("coverageSettings.blackouts.from")}
              </Label>
              <Input
                id="cov-bo-from"
                type="date"
                required
                value={d.startOn}
                onChange={(e) => setD({ ...d, startOn: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cov-bo-to" required>
                {t("coverageSettings.blackouts.to")}
              </Label>
              <Input
                id="cov-bo-to"
                type="date"
                required
                min={d.startOn}
                value={d.endOn}
                onChange={(e) => setD({ ...d, endOn: e.target.value })}
              />
            </div>
          </div>
          {(badRange || tooLong) && (
            <p role="alert" className="text-sm text-destructive">
              {badRange
                ? t("coverageSettings.blackouts.badRange")
                : t("coverageSettings.blackouts.tooLong")}
            </p>
          )}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("coverageSettings.blackouts.mode")}</legend>
            {(
              [
                ["warn", "modeWarn", "modeWarnHelp"],
                ["block_requests", "modeBlock", "modeBlockHelp"],
              ] as const
            ).map(([value, label, help]) => (
              <label key={value} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="cov-bo-mode"
                  className="mt-1"
                  checked={d.mode === value}
                  onChange={() => setD({ ...d, mode: value })}
                />
                <span>
                  <span className="font-medium">{t(`coverageSettings.blackouts.${label}`)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t(`coverageSettings.blackouts.${help}`)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("coverageSettings.blackouts.scope")}</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="cov-bo-scope"
                checked={d.all}
                onChange={() => setD({ ...d, all: true })}
              />
              {t("coverageSettings.blackouts.scopeAll")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="cov-bo-scope"
                checked={!d.all}
                onChange={() => setD({ ...d, all: false })}
              />
              {t("coverageSettings.blackouts.scopeDepartments")}
            </label>
            {!d.all && (
              <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
                {departments
                  .filter((x) => !x.archived || d.departmentIds.includes(x.departmentId))
                  .map((x) => (
                    <label key={x.departmentId} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={d.departmentIds.includes(x.departmentId)}
                        onCheckedChange={(v) =>
                          setD({
                            ...d,
                            departmentIds: v
                              ? [...d.departmentIds, x.departmentId]
                              : d.departmentIds.filter((id) => id !== x.departmentId),
                          })
                        }
                      />
                      {x.departmentName}
                    </label>
                  ))}
              </div>
            )}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="cov-bo-note">{t("coverageSettings.blackouts.note")}</Label>
            <Textarea
              id="cov-bo-note"
              rows={2}
              maxLength={500}
              value={d.note}
              aria-describedby="cov-bo-note-privacy"
              onChange={(e) => setD({ ...d, note: e.target.value })}
            />
            <NotePrivacy id="cov-bo-note-privacy" />
          </div>
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
            {t("coverageSettings.blackouts.legalHint")}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("coverageSettings.cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending || badRange || tooLong}>
              {t("coverageSettings.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BlackoutsList({ canEdit }: { canEdit: boolean }) {
  const { t, lang } = useT();
  const today = useOrgToday();
  const blackouts = useCoverageBlackouts();
  const rules = useCoverageRules();
  const { remove } = useCoverageBlackoutMutations();
  const onError = useErrorToast();
  const [draft, setDraft] = useState<BlackoutDraft | null>(null);
  const [toDelete, setToDelete] = useState<CoverageBlackout | null>(null);
  const [showPast, setShowPast] = useState(false);
  const departments = rules.data ?? [];
  const deptName = useMemo(
    () => new Map(departments.map((d) => [d.departmentId, d.departmentName])),
    [departments],
  );
  const all = blackouts.data ?? [];
  const upcoming = all.filter((b) => b.endOn >= today);
  const past = all.filter((b) => b.endOn < today).reverse();

  const item = (b: CoverageBlackout) => (
    <li key={b.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className="font-medium">{b.name}</span>
      <span className="text-muted-foreground">{formatDateRange(b.startOn, b.endOn, lang)}</span>
      <Badge variant={b.mode === "block_requests" ? "destructive" : "secondary"}>
        {b.mode === "block_requests"
          ? t("coverageSettings.blackouts.blocks")
          : t("coverageSettings.blackouts.warns")}
      </Badge>
      <span className="text-xs text-muted-foreground">
        {b.appliesToAll
          ? t("coverageSettings.blackouts.allCompany")
          : b.departmentIds.map((id) => deptName.get(id) ?? "").join(", ")}
      </span>
      {canEdit && (
        <span className="ml-auto flex gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("coverageSettings.blackouts.edit")}
            onClick={() =>
              setDraft({
                id: b.id,
                name: b.name,
                note: b.note ?? "",
                startOn: b.startOn,
                endOn: b.endOn,
                mode: b.mode,
                all: b.appliesToAll,
                departmentIds: b.departmentIds,
              })
            }
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("coverageSettings.blackouts.delete")}
            onClick={() => setToDelete(b)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </span>
      )}
    </li>
  );

  return (
    <div className="space-y-3">
      <h4 className="font-semibold">{t("coverageSettings.blackouts.title")}</h4>
      {blackouts.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("coverage.loading")}</p>
      ) : blackouts.isError ? (
        <div className="flex items-center gap-2 text-sm text-destructive">
          {t("coverageSettings.loadError")}
          <Button size="sm" variant="outline" onClick={() => blackouts.refetch()}>
            {t("coverageSettings.retry")}
          </Button>
        </div>
      ) : all.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("coverageSettings.blackouts.empty")}</p>
      ) : (
        <>
          <ul className="divide-y">{upcoming.map(item)}</ul>
          {past.length > 0 && (
            <div>
              <Button variant="link" className="px-0" onClick={() => setShowPast((v) => !v)}>
                {t("coverageSettings.blackouts.past", { count: past.length })}
              </Button>
              {showPast && <ul className="divide-y opacity-70">{past.map(item)}</ul>}
            </div>
          )}
        </>
      )}
      {canEdit && (
        <Button
          variant="outline"
          onClick={() =>
            setDraft({
              id: null,
              name: "",
              note: "",
              startOn: today,
              endOn: today,
              mode: "warn",
              all: true,
              departmentIds: [],
            })
          }
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden />
          {t("coverageSettings.blackouts.add")}
        </Button>
      )}
      {draft && (
        <BlackoutDialog draft={draft} departments={departments} onClose={() => setDraft(null)} />
      )}
      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("coverageSettings.blackouts.delete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("coverageSettings.blackouts.deleteConfirm", { name: toDelete?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("coverageSettings.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                toDelete &&
                remove.mutate(toDelete.id, {
                  onSuccess: () => toast.success(t("coverageSettings.deleted")),
                  onError,
                })
              }
            >
              {t("coverageSettings.blackouts.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Rules and blackouts in two cards; `blackoutsId` is the anchor of the second one. */
export function CoverageSection({
  canEdit,
  blackoutsId,
}: {
  canEdit: boolean;
  blackoutsId?: string;
}) {
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <RulesTable canEdit={canEdit} />
      </Card>
      <Card id={blackoutsId} className="scroll-mt-24 p-4">
        <BlackoutsList canEdit={canEdit} />
      </Card>
    </div>
  );
}
