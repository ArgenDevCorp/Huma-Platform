/**
 * PL-07: the company's onboarding or offboarding checklist template. New checklists start
 * from it (people who already have a checklist keep theirs). Without a company template the
 * built-in one in the company language is shown and used. Edited with the module's edit
 * permission; viewers see it read-only.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2, Users } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  moveItem,
  nextPhaseId,
  nextStepId,
  TEMPLATE_LIMITS,
  templateError,
  type ChecklistKind,
  type ChecklistTemplate,
  type TemplatePhase,
  type TemplateStep,
} from "@/lib/checklist-templates/model";
import { useT } from "@/lib/i18n";
import { resetChecklistTemplateFn, saveChecklistTemplateFn } from "@/lib/people.functions";
import { useActiveOrg } from "@/lib/people/hooks";
import { checklistTemplateQueryOptions, peopleKeys } from "@/lib/people/queries";
import { peopleErrorCode } from "@/lib/people/types";

/** Key-order independent (jsonb returns keys in its own order). */
const canonical = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([key, x]) => [key, canonical(x)]),
        )
      : v;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export function ChecklistTemplateSection({
  kind,
  canEdit,
}: {
  kind: ChecklistKind;
  canEdit: boolean;
}) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const query = useQuery(checklistTemplateQueryOptions(orgId, kind));
  const [draft, setDraft] = useState<ChecklistTemplate | null>(null);
  const [askReset, setAskReset] = useState(false);
  const loadedVersion = useRef<number | null>(null);
  const k = (key: string) => `settings.checklistTemplate.${key}`;

  // Load once per version from the server (a save bumps it; background refetches do not
  // overwrite edits in progress).
  useEffect(() => {
    if (!query.data) return;
    if (loadedVersion.current === query.data.version && draft) return;
    loadedVersion.current = query.data.version;
    setDraft(structuredClone(query.data.template));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data]);

  const dirty = !!draft && !!query.data && !same(draft, query.data.template);
  const error = draft ? templateError(kind, draft) : null;

  const refresh = () =>
    qc.invalidateQueries({ queryKey: peopleKeys.checklistTemplate(orgId, kind) });
  const onError = (e: unknown) => {
    const code = peopleErrorCode(e);
    if (code === "stale_version") {
      toast.error(t(k("stale")));
      loadedVersion.current = null;
      void refresh();
      return;
    }
    toast.error(t(`people.errors.${code}`));
  };
  const save = useMutation({
    mutationFn: (template: ChecklistTemplate) =>
      saveChecklistTemplateFn({
        data: { kind, template, expectedVersion: query.data?.version ?? 0 },
      }),
    onSuccess: async () => {
      loadedVersion.current = null;
      await refresh();
      toast.success(t(k("saved")));
    },
    onError,
  });
  const reset = useMutation({
    mutationFn: () =>
      resetChecklistTemplateFn({ data: { kind, expectedVersion: query.data?.version ?? 0 } }),
    onSuccess: async () => {
      loadedVersion.current = null;
      setAskReset(false);
      await refresh();
      toast.success(t(k("resetDone")));
    },
    onError,
  });
  const busy = save.isPending || reset.isPending;

  const stepCount = useMemo(
    () => (draft ? draft.phases.reduce((n, p) => n + p.steps.length, 0) : 0),
    [draft],
  );

  if (query.isError) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-muted-foreground">{t(k("loadError"))}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t(k("retry"))}
        </Button>
      </Card>
    );
  }
  if (!draft || !query.data) {
    return <p className="text-sm text-muted-foreground">{t(k("loading"))}</p>;
  }

  const update = (fn: (tpl: ChecklistTemplate) => ChecklistTemplate) =>
    setDraft((d) => (d ? fn(structuredClone(d)) : d));
  const setPhase = (i: number, patch: Partial<TemplatePhase>) =>
    update((d) => {
      d.phases[i] = { ...d.phases[i], ...patch };
      return d;
    });
  const setStep = (i: number, j: number, patch: Partial<TemplateStep>) =>
    update((d) => {
      d.phases[i].steps[j] = { ...d.phases[i].steps[j], ...patch };
      return d;
    });
  const anchorLabel = kind === "onboarding" ? t(k("offsetOnboarding")) : t(k("offsetOffboarding"));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary">{query.data.custom ? t(k("custom")) : t(k("default"))}</Badge>
        <span className="text-muted-foreground">{t(k("onlyNew"))}</span>
      </div>

      {draft.phases.map((phase, i) => (
        <Card key={phase.id} className="@container space-y-3 p-4">
          {canEdit ? (
            <div className="flex flex-col gap-2 @xl:flex-row @xl:items-end">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor={`${kind}-phase-${phase.id}`} required>
                  {t(k("phaseTitle"))}
                </Label>
                <Input
                  id={`${kind}-phase-${phase.id}`}
                  value={phase.title}
                  maxLength={TEMPLATE_LIMITS.phaseTitle}
                  onChange={(e) => setPhase(i, { title: e.target.value })}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor={`${kind}-phase-${phase.id}-sub`}>{t(k("phaseSubtitle"))}</Label>
                <Input
                  id={`${kind}-phase-${phase.id}-sub`}
                  value={phase.subtitle}
                  maxLength={TEMPLATE_LIMITS.phaseSubtitle}
                  onChange={(e) => setPhase(i, { subtitle: e.target.value })}
                />
              </div>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t(k("phaseUp"), { name: phase.title })}
                  disabled={i === 0}
                  onClick={() => update((d) => ({ phases: moveItem(d.phases, i, -1) }))}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t(k("phaseDown"), { name: phase.title })}
                  disabled={i === draft.phases.length - 1}
                  onClick={() => update((d) => ({ phases: moveItem(d.phases, i, 1) }))}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t(k("phaseDelete"), { name: phase.title })}
                  disabled={draft.phases.length === 1}
                  onClick={() => update((d) => ({ phases: d.phases.filter((_, x) => x !== i) }))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <h4 className="font-semibold">{phase.title}</h4>
              {phase.subtitle && <p className="text-xs text-muted-foreground">{phase.subtitle}</p>}
            </div>
          )}

          <ul className="space-y-2">
            {phase.steps.length === 0 && (
              <li className="text-sm text-muted-foreground">{t(k("noSteps"))}</li>
            )}
            {phase.steps.map((step, j) =>
              canEdit ? (
                <li
                  key={step.id}
                  className="grid gap-2 rounded-lg border p-3 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_7rem_auto] @2xl:items-end"
                >
                  <div className="space-y-1">
                    <Label htmlFor={`${kind}-step-${step.id}`} required>
                      {t(k("stepTitle"))}
                    </Label>
                    <Input
                      id={`${kind}-step-${step.id}`}
                      value={step.title}
                      maxLength={TEMPLATE_LIMITS.stepTitle}
                      onChange={(e) => setStep(i, j, { title: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${kind}-owner-${step.id}`} required>
                      {t(k("owner"))}
                    </Label>
                    <Input
                      id={`${kind}-owner-${step.id}`}
                      value={step.owner}
                      maxLength={TEMPLATE_LIMITS.owner}
                      required
                      aria-invalid={!step.owner.trim()}
                      onChange={(e) => setStep(i, j, { owner: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${kind}-offset-${step.id}`} required>
                      {t(k("offset"))}
                    </Label>
                    <Input
                      id={`${kind}-offset-${step.id}`}
                      type="number"
                      inputMode="numeric"
                      min={TEMPLATE_LIMITS.minOffset}
                      max={TEMPLATE_LIMITS.maxOffset}
                      step={1}
                      value={Number.isFinite(step.offsetDays) ? step.offsetDays : ""}
                      aria-describedby={`${kind}-offset-help`}
                      onChange={(e) =>
                        setStep(i, j, {
                          offsetDays: e.target.value === "" ? Number.NaN : Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {kind === "onboarding" && (
                      <Label className="mr-1 flex items-center gap-1.5 text-xs font-normal">
                        <Checkbox
                          checked={step.assignee === "buddy"}
                          onCheckedChange={(v) =>
                            update((d) => {
                              // Drop the key when off, so toggling back leaves no diff.
                              const { assignee: _drop, ...rest } = d.phases[i].steps[j];
                              d.phases[i].steps[j] =
                                v === true ? { ...rest, assignee: "buddy" } : rest;
                              return d;
                            })
                          }
                        />
                        {t(k("buddy"))}
                      </Label>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t(k("stepUp"), { name: step.title })}
                      disabled={j === 0}
                      onClick={() =>
                        update((d) => {
                          d.phases[i].steps = moveItem(d.phases[i].steps, j, -1);
                          return d;
                        })
                      }
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t(k("stepDown"), { name: step.title })}
                      disabled={j === phase.steps.length - 1}
                      onClick={() =>
                        update((d) => {
                          d.phases[i].steps = moveItem(d.phases[i].steps, j, 1);
                          return d;
                        })
                      }
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t(k("stepDelete"), { name: step.title })}
                      onClick={() =>
                        update((d) => {
                          d.phases[i].steps = d.phases[i].steps.filter((_, x) => x !== j);
                          return d;
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ) : (
                <li
                  key={step.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <span className="min-w-0 font-medium">{step.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {step.owner && <span>{step.owner}</span>}
                    <span>{t(k("offsetValue"), { day: step.offsetDays })}</span>
                    {step.assignee === "buddy" && (
                      <Badge variant="outline" className="gap-1">
                        <Users className="h-3 w-3" /> {t(k("buddy"))}
                      </Badge>
                    )}
                  </span>
                </li>
              ),
            )}
          </ul>
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={phase.steps.length >= TEMPLATE_LIMITS.stepsPerPhase}
              onClick={() =>
                update((d) => {
                  d.phases[i].steps.push({
                    id: nextStepId(d),
                    title: "",
                    owner: "",
                    offsetDays: 0,
                  });
                  return d;
                })
              }
            >
              <Plus className="h-4 w-4" /> {t(k("addStep"))}
            </Button>
          )}
        </Card>
      ))}

      <p id={`${kind}-offset-help`} className="text-xs text-muted-foreground">
        {anchorLabel}
      </p>

      {canEdit && (
        <div className="space-y-3">
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={draft.phases.length >= TEMPLATE_LIMITS.phases}
            onClick={() =>
              update((d) => {
                d.phases.push({ id: nextPhaseId(d), title: "", subtitle: "", steps: [] });
                return d;
              })
            }
          >
            <Plus className="h-4 w-4" /> {t(k("addPhase"))}
          </Button>
          {error && dirty && (
            <p role="alert" className="text-sm text-destructive">
              {t(k(`errors.${error}`))}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              disabled={!dirty || !!error || busy}
              onClick={() => draft && save.mutate(draft)}
            >
              {t(k("save"))}
            </Button>
            <Button
              variant="outline"
              disabled={!dirty || busy}
              onClick={() => setDraft(structuredClone(query.data.template))}
            >
              {t(k("discard"))}
            </Button>
            {query.data.custom && (
              <Button
                variant="ghost"
                className="gap-1.5"
                disabled={busy}
                onClick={() => setAskReset(true)}
              >
                <RotateCcw className="h-4 w-4" /> {t(k("reset"))}
              </Button>
            )}
            <span className="text-xs text-muted-foreground sm:ml-auto">
              {t(k("summary"), { phases: draft.phases.length, steps: stepCount })}
            </span>
          </div>
        </div>
      )}

      <AlertDialog open={askReset} onOpenChange={(o) => !o && !busy && setAskReset(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(k("resetTitle"))}</AlertDialogTitle>
            <AlertDialogDescription>{t(k("resetBody"))}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t(k("resetCancel"))}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                reset.mutate();
              }}
            >
              {t(k("resetConfirm"))}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
